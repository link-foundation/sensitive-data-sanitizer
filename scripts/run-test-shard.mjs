#!/usr/bin/env node
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const issue172EngineFiles = [
  'sanitizer-issue-172-async-engine.test.js',
  'sanitizer-issue-172-file.test.js',
  'sanitizer-issue-172-sync-engine.test.js',
];
const standaloneMacNodeFiles = [
  ...issue172EngineFiles,
  'sanitizer-issue-172.test.js',
  'sanitizer-jsonl-stream.test.js',
  'sanitizer-cli.test.js',
];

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
    ...issue172EngineFiles,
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

export function testBatches(
  runtime,
  files,
  platform = process.platform,
  arch = process.arch
) {
  if (runtime !== 'node' || platform !== 'darwin' || arch !== 'x64') {
    return [files];
  }
  // Large-input scans and the CLI subprocess suite have reached the Node 22
  // file limit when other tests shared the macOS Intel job. Run these files
  // alone within the shard and leave the other files in one parallel batch.
  const standalone = new Set(
    standaloneMacNodeFiles.map((file) => `tests/${file}`)
  );
  const batches = files
    .filter((file) => standalone.has(file))
    .map((file) => [file]);
  const remaining = files.filter((file) => !standalone.has(file));
  if (remaining.length || !batches.length) {
    batches.push(remaining);
  }
  return batches;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [runtime, shard] = process.argv.slice(2);
  const files = selectTests(readdirSync('tests'), shard);
  const batches = testBatches(runtime, files);
  console.log(
    `Running ${runtime} shard ${shard}: ${files.length} test files in ${batches.length} invocation(s)`
  );
  for (const batch of batches) {
    const [command, args] = testCommand(runtime, batch);
    const result = spawnSync(command, args, { stdio: 'inherit' });
    if (result.error) {
      console.error(result.error.message);
    }
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
    }
  }
}
