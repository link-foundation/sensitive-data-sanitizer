import { describe, expect, it } from 'test-anywhere';
import { validatePackReport } from '../scripts/check-npm-tarball-size.mjs';

describe('npm tarball budget', () => {
  const report = [
    {
      name: 'example',
      size: 12,
      files: [
        { path: 'small.js', size: 2 },
        { path: 'large.js', size: 10 },
      ],
    },
  ];

  it('accepts a tarball exactly at the compressed byte limit', () => {
    expect(validatePackReport(report, 12)).toEqual(report);
  });

  it('accepts the name-keyed npm 12 report', () => {
    expect(validatePackReport({ example: report[0] }, 12)).toEqual(report);
  });

  it('reports the compressed overage and largest entries', () => {
    expect(() => validatePackReport(report, 11)).toThrow(
      /12 compressed bytes exceeds budget 11.*large\.js.*small\.js/
    );
  });

  it('fails without a usable npm pack report', () => {
    expect(() => validatePackReport([])).toThrow(/no package reports/);
  });
});
