# Verification

| Check | Result |
| --- | --- |
| Baseline then repair | Existing lock and preview-image regressions failed on baseline and passed on the first repair and latest update. See [regression.md](regression.md). |
| Node 26.15.0 | Full local test run with two workers completed with 4,720 passing, 3 skipped and 0 failed. The skipped tests retain the repository's existing runtime or platform guards. |
| Bun 1.4.5 | The full local suite on `a8d7e26` completed with 4,722 passing, 1 Node-only test skipped and 0 failed. |
| Deno 2.9.9 | The full local suite completed with 4,664 passing and 0 failed. The refreshed lock was also installed frozen and exercised with the focused dependency and workflow checks. |
| Lint and formatting | `npm run check` passed ESLint, Prettier and the repository duplication threshold. Ruff lint and format passed, as did 12 Python unit tests. |
| npm lock security | Clean root, example and artifact installs succeeded. `npm audit` reported zero advisories in all three audited trees. `deno audit --frozen-lockfile` also found no known vulnerabilities. |
| Python | Python 3.14.11 installed the full benchmark hash lock and built the pinned Presidio source. Both lock inputs resolve to the same graph. `uv pip check` passed, and the offline smoke loaded the spaCy English model and ran Presidio, Scrubadub and detect-secrets. `pip-audit` reported zero issues in the benchmark and resolved build backend. |
| Web | Vite produced the production bundle. Playwright loaded it in a real browser and verified that changing inputs to 7 and 4 returned 11 and 28. |
| Desktop and artifact transport | Desktop ASAR packed/unpacked reads and temporary cleanup passed. The artifact probe passed real ZIP64 roundtrip and archive validation. Both probes treat Node deprecations as errors. |
| Native builds | Capacitor 9.2.0 generated and synced both native projects locally. The credential-free dispatch on `f7bd8df` passed [Android debug compilation](https://github.com/link-foundation/sensitive-data-sanitizer/actions/runs/49168609823/job/151253889556) and [iOS simulator compilation on Xcode 27.2](https://github.com/link-foundation/sensitive-data-sanitizer/actions/runs/49168609823/job/151253889737). Publishing jobs were skipped. Signed store bundles require the respective signing setup. |
| Integration with PR 278 | After merging main at `2869945`, 80 focused tests passed, including the incoming document and JSON regressions and strict-install checks. npm accepted the frozen root tree and Deno accepted its lock with `--frozen --lockfile-only`. |
| Default-branch recovery | The lint, test and preflight checks passed on `2869945`. Its automatic release added the 2.3.1 metadata commit `9dbd0d2`. This branch includes that commit and keeps the dependency-update changeset. After the merge, 54 targeted tests, the package-manager check and `npm ci --dry-run` passed. [Main checks and release](https://github.com/link-foundation/sensitive-data-sanitizer/actions/runs/49168221239) |
| GitHub Actions | All 90 applicable checks passed on `f7bd8df`, before the metadata-only merge. Follow [the checks on PR 280](https://github.com/link-foundation/sensitive-data-sanitizer/pull/280/checks) for the current SHA. |

The old npm policy message about an environment npmrc setting predates the update. Python still emits two invalid-escape warnings from Scrubadub's exact TextBlob pin. [Existing report](https://github.com/LeapBeyond/scrubadub/issues/157)
