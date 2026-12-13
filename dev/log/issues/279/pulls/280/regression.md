# Reproduction of the merge regression

The first post-merge Checks and release run failed in Lint and Format Check, then propagated the failure through Pipeline Status. The matching Security and Example app runs succeeded. In the failed log from run `49161324272`, lines 68–72 identify `tests/dependency-locks.test.js:20` and the specific difference, `npm:playwright@1.65.1` in the lock and `npm:playwright@1.65.2` in the manifest. The same test failed on the original Dependabot commit. Both preview jobs also remained on the 1.65.1 image digest, independently reproduced by the workflow regression test. [Main failure](https://github.com/link-foundation/sensitive-data-sanitizer/actions/runs/49161324272/job/151230713585) · [Dependabot failure](https://github.com/link-foundation/sensitive-data-sanitizer/actions/runs/48198802326/job/147945542886) · [Automerged change](https://github.com/link-foundation/sensitive-data-sanitizer/pull/273/files)

```sh
npm ci
node --test tests/dependency-locks.test.js tests/universal-app.test.js tests/workflow-reliability.test.js
```

At the baseline, the Deno assertion and the preview digest assertions fail. Commit `33afd7b` first regenerates the Deno lock and both image references at 1.65.2. The same focused assertions passed after the repair. The dependency sweep then advances all Playwright references to 1.66.0 and both preview images to the published Ubuntu 26.04 variant. The release workflow's fast tests now include the universal app assertions, so a future npm-only bump surfaces lock and image drift together. [Microsoft Container Registry](https://mcr.microsoft.com/v2/playwright/manifests/v1.66.0-resolute)

The first full run after adding the native-only dispatch caught two workflow checks. `preview-tools.test.js` still expected the read-only preview job to have no condition, and `pipeline-requirements.test.js` caught a matrix expression in the name of the desktop job, which is now conditional. The preview test checks the default and native-only guard. The desktop job uses a static name so GitHub can render it before resolving the matrix. Both tests run in the fast release gate. [First full matrix](https://github.com/link-foundation/sensitive-data-sanitizer/actions/runs/49165276621)
