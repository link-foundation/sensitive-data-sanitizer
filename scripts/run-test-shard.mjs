#!/usr/bin/env node
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function selectTests(files, shard) {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(shard);
  if (!match || Number(match[1]) > Number(match[2])) {
    throw new Error(
      'Expected a test shard index/count, with 1 <= index <= count'
    );
  }
  const [, index, count] = match.map(Number);
  // Seed the six macOS Intel shards with these slow files before assigning
  // the rest, so new tests cannot move the slowest files onto the same job.
  // See the issue 243 CI logs for the Node.js shard that hit its deadline.
  const expensive = [
    'sanitizer-issue-172-async-engine.test.js',
    'sanitizer-issue-172-file.test.js',
    'sanitizer-issue-172-sync-engine.test.js',
    'sanitizer-issue-170.test.js',
    'sanitizer-issue-220.test.js',
    'sanitizer-issue-36.test.js',
    'sanitizer-jsonl-stream.test.js',
    'pr-guards.test.js',
    'release-api-integrity.test.js',
    'release-preflight.test.js',
    'run-with-budget-warning.test.js',
    'sanitizer-issue-172.test.js',
    'sanitizer-issue-50.test.js',
    'detect-code-changes.test.js',
    'sanitizer-issue-128-evidence.test.js',
  ];
  const tests = files.filter((file) => file.endsWith('.test.js')).sort();
  const ordered = [
    ...expensive.filter((file) => tests.includes(file)),
    ...tests.filter((file) => !expensive.includes(file)),
  ];
  return ordered
    .filter((_, position) => position % count === index - 1)
    .sort()
    .map((file) => `tests/${file}`);
}

export function testCommand(
  runtime,
  files,
  nodeMajor = Number.parseInt(process.versions.node, 10)
) {
  // Node 22 applies this flag to the whole file, including its long tests.
  const nodeTimeout = nodeMajor === 22 ? 90000 : 30000;
  const options = {
    node: ['--test', `--test-timeout=${nodeTimeout}`],
    bun: ['test', '--timeout', '30000'],
    deno: ['test', '-A', '--parallel'],
  };
  if (!Object.hasOwn(options, runtime) || files.length === 0) {
    throw new Error('Expected node, bun or deno and a nonempty test shard');
  }
  return [runtime, [...options[runtime], ...files]];
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [runtime, shard] = process.argv.slice(2);
  const files = selectTests(readdirSync('tests'), shard);
  const [command, args] = testCommand(runtime, files);
  console.log(`Running ${runtime} shard ${shard}: ${files.length} test files`);
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) {
    console.error(result.error.message);
  }
  process.exitCode = result.status ?? 1;
}
