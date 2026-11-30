import { describe, it, expect } from 'test-anywhere';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { pinnedRef } from './helpers/action-pins.js';

const action = parse(
  readFileSync('.github/actions/setup-buildx-resilient/action.yml', 'utf8')
);
const [canonical, mirror] = action.runs.steps;

describe('upstream Buildx retries and registry fallback', () => {
  it('delegates both pulls and bootstrap to the same reviewed upstream release', () => {
    expect(canonical.uses).toMatch(pinnedRef('docker/setup-buildx-action'));
    expect(mirror.uses).toBe(canonical.uses);
    expect(canonical.with.version).toBe('v0.39.1');
    expect(mirror.with.version).toBe(canonical.with.version);
    expect(canonical.with['driver-opts']).toBe(
      'image=${{ inputs.buildkit-image }}'
    );
    expect(mirror.with['driver-opts']).toBe(
      'image=${{ inputs.registry-mirror }}/${{ inputs.buildkit-image }}'
    );
  });

  it('recovers only a failed canonical setup and propagates exhausted retries', () => {
    expect(canonical['continue-on-error']).toBe(
      "${{ inputs.registry-mirror != '' }}"
    );
    expect(mirror.if).toBe(
      "steps.canonical.outcome == 'failure' && inputs.registry-mirror != ''"
    );
    expect(mirror['continue-on-error']).toBeUndefined();
  });

  it('keeps mirror opt-out and forwards verbose and runner debug settings', () => {
    expect(action.inputs['registry-mirror'].default).toBe('mirror.gcr.io');
    expect(action.inputs['buildkit-image'].default).toBe(
      'moby/buildkit:v0.35.1'
    );
    for (const step of action.runs.steps) {
      expect(step.env.RUNNER_DEBUG).toContain("inputs.verbose == 'true'");
      expect(step.env.RUNNER_DEBUG).toContain('env.RUNNER_DEBUG');
    }
  });

  it('logs injected outages without annotating them as real failures', () => {
    const fixture = 'experiments/issue-102/buildx-fixture-annotations.cjs';
    const workflow = parse(
      readFileSync('.github/workflows/workflows.yml', 'utf8')
    );
    const exercise = workflow.jobs['buildx-resilience'].steps.find(
      (step) => step.id === 'buildx'
    );
    expect(exercise.env.NODE_OPTIONS).toContain(`/${fixture}`);
    expect(exercise.uses).toBe('./.github/actions/setup-buildx-resilient');
    const simulated = [
      '500 Internal Server Error: simulated canonical registry outage',
      '502 Bad Gateway: simulated mirror outage',
    ];
    const real =
      '::error::500 Internal Server Error: registry authentication failed';
    const commands = [
      ...simulated.map((message) => `::error::${message}`),
      real,
    ];
    const child = spawnSync(
      'node',
      [
        '--require',
        `./${fixture}`,
        '-e',
        'process.stdout.write(process.argv[1]); process.stdout.write(process.argv[2]); process.stdout.write(process.argv[3]); process.exitCode = 1',
        ...commands.map((command) => `${command}\n`),
      ],
      { encoding: 'utf8' }
    );
    expect(child.status).toBe(1);
    expect(child.stdout.trim().split('\n')).toEqual([...simulated, real]);
  });
});
