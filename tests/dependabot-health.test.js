import { describe, it, expect } from 'test-anywhere';
import { checkDependabotHealth } from '../scripts/check-dependabot-health.mjs';

const now = Date.parse('2026-11-29T12:00:00Z');
const repository = 'test/project';
const fresh = {
  state: 'open',
  user: { login: 'dependabot[bot]' },
  body: null,
  created_at: '2026-11-15T12:00:00Z',
};
const banner = 'Dependabot is rebasing this PR\n';

describe('Dependabot health', () => {
  it('reads every page and reports stale bot requests and repeated rebase banners', async () => {
    const requests = [];
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      ...fresh,
      number: index + 1,
      user: { login: 'contributor' },
      body: banner.repeat(4),
    }));
    const lastPage = [
      { ...fresh, number: 101, body: banner.repeat(2) },
      { ...fresh, number: 102, body: banner.repeat(3) },
      { ...fresh, number: 103, created_at: '2026-11-13T12:00:00Z' },
    ];
    const result = await checkDependabotHealth({
      request: async (method, path) => {
        requests.push(`${method} ${path}`);
        return path.endsWith('page=1') ? firstPage : lastPage;
      },
      now,
      repository,
    });
    expect(requests).toEqual(
      [1, 2].map(
        (page) =>
          `GET /repos/test/project/pulls?state=open&per_page=100&page=${page}`
      )
    );
    expect(result).toEqual({
      count: 3,
      stuck: [
        { number: 102, reasons: ['3 unfinished rebase banners (limit 2)'] },
        { number: 103, reasons: ['open for 16.0 days (limit 14)'] },
      ],
    });
  });

  it('propagates invalid GitHub responses as a failed scan', async () => {
    const message = await checkDependabotHealth({
      request: async () => ({}),
      repository,
      now,
    }).then(undefined, (error) => error.message);
    expect(message).toBe('GitHub did not return a list of open pull requests');
  });
});
