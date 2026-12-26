import { glob, hasMagic } from 'glob';
import path from 'node:path';

// Preserve paths relative to the non-glob prefix even for a single match.
export function artifactSearch(input) {
  const patterns = [];
  const roots = [];
  const ignore = [];
  for (const line of input.split(/\r?\n/)) {
    const pattern = line.trim().split(path.sep).join('/');
    if (!pattern || pattern.startsWith('#')) {
      continue;
    }
    if (pattern.startsWith('!')) {
      ignore.push(pattern.slice(1), `${pattern.slice(1)}/**`);
      continue;
    }
    let root = path.resolve(pattern);
    while (hasMagic(root, { windowsPathsNoEscape: true })) {
      root = path.dirname(root);
    }
    roots.push(root);
    patterns.push(pattern, `${pattern.replace(/\/$/, '')}/**/*`);
  }
  return {
    getSearchPaths: () => roots,
    glob: () =>
      glob(patterns, { absolute: true, follow: true, nodir: true, ignore }),
  };
}
