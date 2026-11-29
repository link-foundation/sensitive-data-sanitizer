#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, githubApi } from './github-api.mjs';

const banner = 'Dependabot is rebasing this PR';
const day = 24 * 60 * 60 * 1000;

export async function checkDependabotHealth({
  request,
  repository,
  now = Date.now(),
}) {
  let count = 0;
  const stuck = [];
  for (let page = 1; ; page++) {
    const pulls = await request(
      'GET',
      `/repos/${repository}/pulls?state=open&per_page=100&page=${page}`
    );
    if (!Array.isArray(pulls)) {
      throw new Error('GitHub did not return a list of open pull requests');
    }
    for (const pull of pulls) {
      if (pull.state !== 'open' || pull.user?.login !== 'dependabot[bot]') {
        continue;
      }
      count++;
      const age = (now - Date.parse(pull.created_at)) / day;
      if (!Number.isFinite(age) || !Number.isSafeInteger(pull.number)) {
        throw new Error('GitHub returned invalid Dependabot pull request data');
      }
      const banners = (pull.body ?? '').split(banner).length - 1;
      const reasons = [];
      if (age > 14) {
        reasons.push(`open for ${age.toFixed(1)} days (limit 14)`);
      }
      if (banners > 2) {
        reasons.push(`${banners} unfinished rebase banners (limit 2)`);
      }
      if (reasons.length) {
        stuck.push({ number: pull.number, reasons });
      }
    }
    if (pulls.length < 100) {
      return { count, stuck };
    }
  }
}

async function main() {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_STEP_SUMMARY, GH_TOKEN } =
    process.env;
  if (!GH_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(GITHUB_REPOSITORY ?? '')) {
    throw new Error('Set GH_TOKEN and GITHUB_REPOSITORY to scan open requests');
  }
  const { count, stuck } = await checkDependabotHealth({
    request: githubApi({ token: GH_TOKEN, apiUrl: GITHUB_API_URL }),
    repository: GITHUB_REPOSITORY,
  });
  const lines = [
    `Dependabot health found ${stuck.length} stuck out of ${count} open pull requests.`,
  ];
  console.log(lines[0]);
  for (const { number, reasons } of stuck) {
    const url = `https://github.com/${GITHUB_REPOSITORY}/pull/${number}`;
    const detail = `${url} (${reasons.join(', ')}). Review its checks or close the obsolete update.`;
    lines.push(`- ${detail}`);
    console.error(`::error title=Stuck Dependabot pull request::${detail}`);
  }
  if (GITHUB_STEP_SUMMARY) {
    appendFileSync(GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  }
  return Number(stuck.length > 0);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    process.exitCode = await main();
  } catch (error) {
    const message = describe(error)
      .replaceAll('%', '%25')
      .replaceAll('\r', '%0D')
      .replaceAll('\n', '%0A');
    console.error(`::error title=Dependabot health scan failed::${message}`);
    process.exitCode = 1;
  }
}
