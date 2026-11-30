import { describe, it, expect } from 'test-anywhere';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pinnedUses } from './helpers/action-pins.js';

const workflowPath = '.github/workflows/security.yml';
const workflow = existsSync(workflowPath)
  ? readFileSync(workflowPath, 'utf8').replaceAll('\r\n', '\n')
  : '';

function getJobBlock(jobName) {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => line === `  ${jobName}:`);

  if (start === -1) {
    return '';
  }

  const end = lines.findIndex(
    (line, index) => index > start && /^ {2}[a-zA-Z0-9_-]+:\s*$/.test(line)
  );

  return lines.slice(start, end === -1 ? lines.length : end).join('\n');
}

function listPackageLocks(directory = '.') {
  const locks = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') {
      continue;
    }

    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      locks.push(...listPackageLocks(path));
    } else if (entry.name === 'package-lock.json') {
      locks.push(relative('.', path).replaceAll('\\', '/'));
    }
  }

  return locks.sort();
}

describe('security workflow', () => {
  it('runs on main pushes, pull requests, weekly schedules, and manual dispatches', () => {
    expect(existsSync(workflowPath)).toBe(true);
    expect(workflow).toContain('  push:\n    branches: [main]');
    expect(workflow).toContain('  pull_request:');
    expect(workflow).toContain("    - cron: '0 6 * * 1'");
    expect(workflow).toContain('  workflow_dispatch:');
  });

  it('analyzes JavaScript, GitHub Actions, and shipped Python helpers with CodeQL', () => {
    const codeql = getJobBlock('codeql');

    expect(codeql).toContain('    timeout-minutes: 30');
    expect(codeql).toContain(
      "      group: check-${{ github.workflow }}-${{ github.ref }}-codeql-${{ matrix.language }}-${{ (github.event_name == 'pull_request' && github.event.action == 'synchronize' && 'latest') || github.run_id }}"
    );
    expect(codeql).toContain(
      '        language: [javascript-typescript, actions, python]'
    );
    expect(codeql).toContain('      actions: read');
    expect(codeql).toContain('      security-events: write');
    expect(codeql).toMatch(pinnedUses('actions/checkout'));
    expect(codeql).toMatch(pinnedUses('github/codeql-action/init'));
    expect(codeql).toContain('          tools: linked');
    expect(codeql).toContain('languages: ${{ matrix.language }}');
    expect(codeql).toMatch(pinnedUses('github/codeql-action/autobuild'));
    expect(codeql).toMatch(pinnedUses('github/codeql-action/analyze'));
  });

  it('uses the pinned, CodeQL-supported Python runtime for Python extraction', () => {
    const codeql = getJobBlock('codeql');
    const pythonSetup = codeql.slice(
      codeql.indexOf('      - name: Set up Python for CodeQL'),
      codeql.indexOf('      - name: Initialize CodeQL')
    );

    expect(pythonSetup).toContain("if: matrix.language == 'python'");
    expect(pythonSetup).toMatch(pinnedUses('actions/setup-python'));
    expect(pythonSetup).toContain(
      'python-version-file: experiments/benchmark/.python-version'
    );
    expect(codeql).toContain("LGTM_PYTHON_SETUP_VERSION: '3'");
    expect(codeql).toContain(
      'CODEQL_EXTRACTOR_PYTHON_OPTION_PYTHON_EXECUTABLE_NAME: python3'
    );
  });

  it('rejects high-severity dependency changes only on pull requests', () => {
    const dependencyReview = getJobBlock('dependency-review');

    expect(dependencyReview).toContain(
      "    if: github.event_name == 'pull_request'"
    );
    expect(dependencyReview).toContain('needs: [dependency-graph]');
    expect(dependencyReview).toContain(
      "needs.dependency-graph.outputs.enabled == 'true'"
    );
    expect(dependencyReview).toContain('    timeout-minutes: 10');
    expect(dependencyReview).toContain(
      "cancel-in-progress: ${{ github.event_name == 'pull_request' && github.event.action == 'synchronize' }}"
    );
    expect(dependencyReview).toContain('      pull-requests: write');
    expect(dependencyReview).toMatch(
      pinnedUses('actions/dependency-review-action')
    );
    expect(dependencyReview).toContain('          fail-on-severity: high');
    expect(dependencyReview).toContain(
      '          comment-summary-in-pr: on-failure'
    );
  });

  it('probes the graph on every event, requiring it outside PRs', () => {
    const graph = getJobBlock('dependency-graph');
    expect(graph).toContain('scripts/check-dependency-graph.sh');
    expect(graph).toContain(
      "REQUIRE_GRAPH: ${{ github.event_name != 'pull_request' && '1' || '0' }}"
    );
    expect(graph).toContain(
      'BASE_SHA: ${{ github.event.pull_request.base.sha || github.event.before || github.sha }}'
    );
    expect(getJobBlock('pipeline-status')).toContain(
      '      - dependency-graph'
    );
  });

  it('fails closed on high-severity advisories in every npm lock', () => {
    const audit = getJobBlock('npm-audit');
    const directoryList = audit.match(/directory:\s*\[([^\]]+)\]/)?.[1] ?? '';
    const auditedLocks = directoryList
      .split(',')
      .map((directory) => directory.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean)
      .map((directory) =>
        directory === '.'
          ? 'package-lock.json'
          : `${directory}/package-lock.json`
      )
      .sort();

    expect(auditedLocks).toEqual(listPackageLocks());
    expect(audit).toContain('    timeout-minutes: 10');
    expect(audit).toContain('uses: ./.github/actions/setup-node');
    expect(audit).toContain('working-directory: ${{ matrix.directory }}');
    expect(audit).toContain(
      'run: node "$GITHUB_WORKSPACE/scripts/npm-audit-report.mjs"'
    );
    expect(audit).toContain('AUDIT_DIR: ${{ matrix.directory }}');
    expect(audit).toContain('AUDIT_LEVEL: high');
  });

  it('audits the hash-locked benchmark install alongside Python build dependencies', () => {
    const audit = getJobBlock('python-audit');
    expect(audit).toContain('pipx install uv==0.13.10');
    expect(audit).toContain('pipx install pip-audit==2.10.1');
    expect(audit).toContain('--require-hashes --build-constraint');
    expect(audit).toContain(
      '"$RUNNER_TEMP/benchmark/bin/python" scripts/audit-python-dependencies.py'
    );
    expect(getJobBlock('pipeline-status')).toContain('      - python-audit');
  });

  // `--audit-level=high` alone exits 0 on a moderate advisory and
  // says nothing, so the scheduled run was green while four were open.
  it('reports advisories below the gate and fails fixable ones weekly', () => {
    const audit = getJobBlock('npm-audit');
    expect(audit).not.toContain('--audit-level=high');
    expect(audit).toContain(
      "AUDIT_FIXABLE_LEVEL: ${{ github.event_name == 'schedule' && 'moderate' || '' }}"
    );
    expect(workflow).toMatch(/^ {2}schedule:\n {4}- cron: '0 6 \* \* 1'$/m);
  });
});

it('excludes historical experiments while scanning shipped examples', () => {
  expect(workflow).toContain('config-file: ./.github/codeql/codeql-config.yml');
  const config = readFileSync('.github/codeql/codeql-config.yml', 'utf8');
  expect(config).toContain('paths-ignore:');
  expect(config).toMatch(/- experiments\b/);
  expect(config).not.toMatch(/- examples\b/);
});
