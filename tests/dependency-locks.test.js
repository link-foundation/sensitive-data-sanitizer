import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'test-anywhere';
import semver from 'semver';

const read = (path) => readFileSync(path, 'utf8');

describe('runtime dependency locks', () => {
  it('keeps Deno workspace dependency ranges synchronized with package.json', () => {
    const lock = JSON.parse(read('deno.lock'));
    const pkg = JSON.parse(read('package.json'));
    const expected = Object.entries({
      ...pkg.dependencies,
      ...pkg.devDependencies,
    })
      .map(
        ([name, range]) =>
          `npm:${name}@${range.replace(/^\^(0\.[1-9]\d*\.\d+)/, '~$1')}`
      )
      .sort();
    expect([...lock.workspace.packageJson.dependencies].sort()).toEqual(
      expected
    );
    for (const dependency of expected) {
      expect(typeof lock.specifiers[dependency]).toBe('string');
    }
  });

  it('keeps required npm packages compatible with their Node.js install runtimes', () => {
    const { engines } = JSON.parse(read('package.json'));
    const { packages } = JSON.parse(read('package-lock.json'));
    const installNode = read('.nvmrc').trim();
    const minimums = engines.node
      .split('||')
      .map((range) => semver.minVersion(range));
    const incompatible = [];
    for (const [path, dependency] of Object.entries(packages)) {
      if (dependency.optional || !dependency.engines?.node) {
        continue;
      }
      // Dev-only packages install on the toolchain selected by .nvmrc. The
      // runtime matrix also checks strict consumer installs from the tarball.
      const installVersions = dependency.dev ? [installNode] : minimums;
      for (const version of installVersions) {
        if (!semver.satisfies(version, dependency.engines.node)) {
          incompatible.push(
            `${path || 'root'} requires ${dependency.engines.node}; project supports Node.js ${version}`
          );
        }
      }
    }
    expect(incompatible).toEqual([]);
  });
});
