# Investigation archive for issue 286 and PR 287

See the [case study](../../../../../docs/case-studies/issue-286/README.md)
and [comparison](../../../../../docs/comparison/ranked-open-issues.md).

## Intake and retrieval

- `issues-286.json`, its comments and sub-issue list, `pr.json`, conversation
  comments, inline comments and reviews capture the starting state.
  Empty arrays are successful API responses. `research/prs.json` identifies
  related merged work. Times in this archive are UTC.
- `runs.json` lists the prepared commit's runs. Each numbered file in
  `checks` indexes the downloaded GitHub Actions log by job and step.
  Each triple is the count, first line and last line. The file records a
  SHA-256 digest of the download. To retrieve full runner output use
  `gh run view RUN_ID --repo link-foundation/sensitive-data-sanitizer --log`.
  Runner environments, third-party credentials, personal user paths and
  actual user configurations are excluded from the published evidence.
- `research/ranking` contains the open-issue search results. File names use
  the owner and repository joined with a hyphen. Each row is
  `[number, total_reactions, thumbs_up, title]`. A zero-length array means
  no returned issues for that query. Empty results do not imply perfect
  coverage. Successful queries replace invalid or redirected repository
  names, including Presidio's transfer to data-privacy-stack.
- `research/reports.json` lists the 57 selected sources, reaction breakdowns
  and numbers of replies. Use `gh issue view URL --comments` to revisit
  them. Reproductions use synthetic inputs in the regression suite. Raw
  screenshots and posted secrets are kept out of the public repository.
  Privacy Filter 13's five charts are transcribed as surname controls.
  Presidio 1262's two screenshots show a left offset of 12 and an omitted
  name. The source text places the first name at offset 13. The notebook
  screenshot from detect-secrets
  384 shows a PNG attachment in a Markdown cell. Its synthetic equivalent
  uses a one-pixel PNG alongside a password field.
- `research/meta-*.json` and `research/universal-translator.json` identify
  the upstream snapshots. `language-probe.txt` and `regions.txt` show the
  startup and embedding probes. The three report links point to full
  reproductions, workarounds and proposed upstream changes.

For the issue search use the following command with the repository under
study. Append `redaction in:title` to the query for shared log and
observability repositories. Results can change as issues close or accumulate
reactions. Sort within one repository, without weighting projects by size.

```sh
gh api search/issues --method GET --paginate \
  -f q="repo:$repo is:open is:issue" -f sort=reactions -f order=desc -f per_page=100 \
  --jq '.items[] | [.number,.reactions.total_count,.reactions["+1"],.title]' |
  jq -cs 'sort_by(-.[1],-.[2],.[0])'
```

## Replay

Use the locked dependencies for each revision. The baseline used the
`src` and package manifest from `c594025` with meta-language 0.46.0.
The only file copied from the feature branch into the baseline test directory
was `tests/sanitizer-ranked-issues.test.js`. The new source uses 3.5.1.
Node 26.15.1 produced the two comparison logs. Baseline error payloads
and machine-dependent stack paths were removed. Each failed test name is
retained. Use the source assertions for exact expected spans.

```sh
node --test tests/sanitizer-ranked-issues.test.js
node --test --test-concurrency=1 tests/sanitizer-{mixed-grammar,issue-270,ranked-issues,rules,issue-142-loading}.test.js tests/{grammar-policy,dependency-locks}.test.js
bun test tests/sanitizer-ranked-issues.test.js tests/sanitizer-mixed-grammar.test.js tests/grammar-policy.test.js
deno test --frozen -A tests/sanitizer-mixed-grammar.test.js tests/sanitizer-ranked-issues.test.js
```

`verified.log.txt` contains the 102 focused Node results. Bun 1.5.0 ran 74.
Deno 2.9.8 ran 72, first without type checking and then with checks
after providing temporary Node 22 types for manual node_modules resolution.
The regular Deno command above uses the repository's automatic resolution.

To check the generated ontology using npm 12, allow a remote dependency
only in the isolated importer, with its checked-in integrity lock.

```sh
npm ci --prefix experiments/issue-286 --allow-remote=root --ignore-scripts
node experiments/issue-286/import-ontology.mjs
node experiments/issue-270/check-ontology.mjs experiments/issue-286/node_modules/meta-ontology-kernel
```

The first check compares the shipped edges against the catalog and proves
each in the kernel. The second checks the Links Notation network. Review
the upstream checksums and catalog before regenerating with `--write`.

## Dependency checks

The first two full runs found three missing registrations for the isolated
ontology package. See the log excerpts with original line numbers for
[53236020939](checks/53236020939.txt) and [53236767133](checks/53236767133.txt).
The npm audit matrix, weekly dependency updates and lockfile deprecation
test now cover the importer. All 15 focused checks passed after registration.
See [the replay output](checks/maintenance.log.txt). The live deprecation
check queries both registry dependencies. The kernel itself comes from
a checksum-pinned GitHub release.

```sh
bun test tests/{security-workflow,dependency-updates,deprecated-packages}.test.js
node scripts/check-deprecated-packages.mjs experiments/issue-286/package-lock.json
(cd experiments/issue-286 && AUDIT_DIR=experiments/issue-286 AUDIT_LEVEL=high node ../../scripts/npm-audit-report.mjs)
```
