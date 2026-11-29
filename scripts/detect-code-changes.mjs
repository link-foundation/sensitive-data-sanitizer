#!/usr/bin/env node

// Detect code changes for CI/CD pipeline
//
// Detects what types of files changed and outputs results for use in
// GitHub Actions workflow conditions.
//
// PRs always evaluate the complete synthetic merge relative to its first
// parent. Earlier jobs may have skipped or validated a different base.
// Pushes use GitHub's before SHA so a multi-commit push is evaluated in full.
// Local runs without event SHAs fall back to the first parent of HEAD.
//
// Paths are compared package-relative: in a multi-language repository
// (package.json in js/) the js/ prefix is stripped first and files belonging
// to other languages are ignored, so the lists below match in both layouts.
//
// Ignored for docs and code/changeset gating; js-changed still covers
// examples/ and experiments/ because examples ship in the npm package and
// both are linted:
// - .changeset/ folder (changeset metadata)
// - docs/case-studies/ folder (research documents)
// - dev/log/ folder (development logs)
// - experiments/ folder (experimental scripts)
// - examples/ folder (example scripts)
//
// Additionally excluded from code changes (don't require changesets):
// - Markdown files in any folder
// - docs/ folder (documentation)
//
// Outputs (written to GITHUB_OUTPUT):
//   js-changed, docs-changed, any-code-changed

import { execFileSync } from 'child_process';
import { appendFileSync } from 'fs';

import { getJsRoot, parseJsRootConfig } from './js-paths.mjs';

const ignoredPathPrefixes = [
  '.changeset/',
  'dev/log/',
  'docs/case-studies/',
  'examples/',
  'experiments/',
];

const workflowPathPrefix = '.github/';

/**
 * Path prefix of the JavaScript package relative to the repository root:
 * `js/` in a multi-language repository, `''` in a single-package one.
 *
 * `git diff --name-only` prints repository-root-relative paths, while the
 * ignore list is package-relative, so this prefix has to be stripped before
 * the two are compared.
 *
 * @returns {string} Prefix ending with `/`, or an empty string.
 */
function getPackagePathPrefix() {
  let jsRoot;
  try {
    jsRoot = getJsRoot({ jsRoot: parseJsRootConfig() });
  } catch {
    // No package.json anywhere: treat the repository root as the package root.
    return '';
  }
  return !jsRoot || jsRoot === '.' ? '' : `${jsRoot.replace(/\/+$/, '')}/`;
}

/**
 * Re-express repository-root-relative paths as package-relative ones.
 *
 * Files belonging to another language's package (`rust/Cargo.toml`) are
 * dropped, since they are not JavaScript code changes. Workflow files are
 * genuinely repository-root-relative and are kept as they are.
 *
 * @param {string[]} changedFiles Repository-root-relative paths.
 * @param {string} prefix Package prefix from {@link getPackagePathPrefix}.
 * @returns {string[]} Package-relative paths plus root-level workflow files.
 */
function toPackagePaths(changedFiles, prefix) {
  if (!prefix) {
    return changedFiles;
  }

  return changedFiles
    .filter(
      (file) => file.startsWith(prefix) || file.startsWith(workflowPathPrefix)
    )
    .map((file) =>
      file.startsWith(prefix) ? file.slice(prefix.length) : file
    );
}

function execGit(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf-8' });
  } catch (error) {
    console.error(`Error executing command: git ${args.join(' ')}`);
    console.error(error.message);
    throw error;
  }
}

function setOutput(name, value) {
  const outputFile = process.env.GITHUB_OUTPUT;
  if (outputFile) {
    appendFileSync(outputFile, `${name}=${value}\n`);
  }
  console.log(`${name}=${value}`);
}

function changedPaths(from, to) {
  // Count both sides of a rename so moving a source file into an excluded
  // directory still triggers the checks for the removed source path.
  return execGit(['diff', '--name-only', '--no-renames', '-z', from, to])
    .split('\0')
    .filter(Boolean);
}

function hasCommit(ref) {
  try {
    execFileSync(
      'git',
      ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`],
      {
        stdio: 'ignore',
      }
    );
    return true;
  } catch (error) {
    if (error.status === 1) {
      return false;
    }
    throw error;
  }
}

function getChangedFiles() {
  const event = process.env.GITHUB_EVENT_NAME;
  const before = process.env.GITHUB_BEFORE_SHA;
  let base = 'HEAD^1';
  if (event === 'pull_request') {
    // The second parent confirms that HEAD is the PR's synthetic merge.
    if (!hasCommit('HEAD^2')) {
      throw new Error(
        'Change detection requires the pull request merge commit'
      );
    }
  } else if (event === 'push' && before) {
    if (!/^[a-f0-9]{40}$/i.test(before)) {
      throw new Error('GITHUB_BEFORE_SHA must contain a Git commit SHA');
    }
    base = before;
  }
  if (hasCommit(base)) {
    console.log(`Comparing ${base} to HEAD (complete change range)`);
    return changedPaths(base, 'HEAD');
  }
  console.log(`Base ${base} is unavailable; checking all tracked paths`);
  return execGit(['ls-tree', '--name-only', '-z', '-r', 'HEAD'])
    .split('\0')
    .filter(Boolean);
}

/**
 * Everything else counts as code, so a file type nobody listed (a shell
 * script, a type declaration, the Dockerfile) still runs the checks.
 *
 * @param {string} filePath package-relative path
 * @returns {boolean}
 */
function isExcludedFromCodeChanges(filePath) {
  if (filePath.endsWith('.md') || filePath.endsWith('/.gitkeep')) {
    return true;
  }

  return filePath.startsWith('docs/') || filePath === '.gitkeep';
}

function detectChanges() {
  console.log('Detecting file changes for CI/CD...\n');

  const changedFiles = getChangedFiles();

  console.log('Changed files:');
  if (changedFiles.length === 0) {
    console.log('  (none)');
  } else {
    changedFiles.forEach((file) => console.log(`  ${file}`));
  }
  console.log('');

  const packageChangedFiles = toPackagePaths(
    changedFiles,
    getPackagePathPrefix()
  );

  const relevantChangedFiles = packageChangedFiles.filter(
    (file) => !ignoredPathPrefixes.some((prefix) => file.startsWith(prefix))
  );

  const jsChanged = packageChangedFiles.some(
    (file) =>
      !/^(?:docs\/case-studies|dev\/log)\//.test(file) &&
      /\.(mjs|cjs|js)$/.test(file)
  );
  setOutput('js-changed', jsChanged ? 'true' : 'false');

  const docsChanged = relevantChangedFiles.some((file) => file.endsWith('.md'));
  setOutput('docs-changed', docsChanged ? 'true' : 'false');

  const codeChangedFiles = relevantChangedFiles.filter(
    (file) => !isExcludedFromCodeChanges(file)
  );

  console.log('\nFiles considered as code changes:');
  if (codeChangedFiles.length === 0) {
    console.log('  (none)');
  } else {
    codeChangedFiles.forEach((file) => console.log(`  ${file}`));
  }
  console.log('');

  const anyCodeChanged = codeChangedFiles.length > 0;
  setOutput('any-code-changed', anyCodeChanged ? 'true' : 'false');

  console.log('\nChange detection completed.');
}

try {
  detectChanges();
} catch (error) {
  console.error(error?.message ?? error);
  process.exit(1);
}
