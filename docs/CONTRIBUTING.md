# Contributing to sensitive-data-sanitizer

## Development Workflow

Use Node.js 26.15.1 with npm 12.2.3 for development and release tooling.
Changesets 3 requires a supported Node.js 22.11, 24, or 26+ runtime.

The library and CLI support all active and maintenance Node.js LTS lines. CI
resolves their latest patches from the official release schedule and download
index for code changes in ready pull requests, every push to main, and manual
and weekly checks. Every main revision also runs lint, syntax, size, session
publication, and documentation checks. Drafts run fast checks for their changes.
Mark a draft ready to start the full checks for that revision. In **Checks and
release**, the default manual mode, **check**, runs validation without publishing.
Scheduled runs test Node.js on Ubuntu, macOS and Windows. Changes to the LTS
lineup require no workflow edits. If you use an older LTS line for development, the reviewed npm
requires Node.js 22.22.2+ on 22.x or 24.15.0+ on 24.x.

1. **Fork the repository** and clone your fork
2. **Create a feature branch**: `git checkout -b feature/my-feature`
3. **Install dependencies**: `bun install` (or `npm install`)
4. **Make your changes**
5. **Run local checks**: `bun run check`
6. **Create a changeset**: `bun run changeset`
7. **Commit and push** (pre-commit hooks will run automatically)
8. **Create a Pull Request**

## Code Standards

### File Size Limits

**Maximum 1500 lines per file** (enforced via ESLint `max-lines` rule and CI `check-file-line-limits` job).

This benefits both AI and human developers by ensuring files remain readable and maintainable.

### Formatting and Linting

All code must pass:

```bash
# Check formatting
bun run format:check

# Check linting
bun run lint

# Run all checks
bun run check
```

Python helpers in `scripts/`, `examples/`, and `experiments/` also pass pinned
Ruff lint and formatting checks. Use the Python release in `.python-version`; importing optional
benchmark or example dependencies is not required for these static checks:

```bash
pipx run --spec ruff==0.17.8 ruff check .
pipx run --spec ruff==0.17.8 ruff format --check .
# Apply formatting locally
pipx run --spec ruff==0.17.8 ruff format .
```

Immutable downloaded evidence under `dev/log/` and `docs/case-studies/` is
excluded. CodeQL additionally scans shipped Python helpers and examples.
The preview container smoke check accepts `CI_SCRIPTS_DEBUG=1` to report tool
locations while keeping credentials out of logs.

Security CI also audits every tracked `requirements*.txt` file, including the
benchmark dependencies. It uses `uv==0.14.0` to resolve wheel metadata for
unlocked manifests without executing build hooks. For the benchmark, it checks
the lock against direct requirements and installed packages, then audits the environment with `pip-audit==2.10.1`,
including the hash-pinned Presidio source. The [Python 3.14 research lock](../dev/log/issues/102/pulls/103/research/requirements-python314.txt)
has its own install, smoke test and audit. Its header regenerates current versions
of the six packages from Dependabot PR #283. Keep it separate because spaCy
requires srsly below 3 and Scrubadub pins TextBlob 0.15.3. The benchmark smoke check installs the pinned
model in the same environment and exercises the offline scanners. New Python
manifest formats require an explicit audit mapping. To reproduce, install the
[locked benchmark graph](../experiments/benchmark/README.md) and run the following
with both tools on PATH before installing the spaCy model. The research build uses
[the srsly 3.0.1 patch for ujson 6](https://github.com/explosion/srsly/pull/132)
to avoid CVE-2026-145573.

```sh
lock=dev/log/issues/102/pulls/103/research/requirements-python314.txt
research=$(mktemp -d)
uv venv --python "$(cat experiments/benchmark/.python-version)" "$research"
uv pip install --python "$research/bin/python" --require-hashes --build-constraint "$lock" -r "$lock"
uv pip check --python "$research/bin/python"
RESEARCH_SITE_PACKAGES=$("$research/bin/python" -c 'import sysconfig; print(sysconfig.get_path("purelib"))')
export RESEARCH_SITE_PACKAGES
"$UV_PYTHON" scripts/audit-python-dependencies.py
```

The pre-commit hook runs automatically, but you can also manually format and fix:

```bash
# Auto-fix formatting
bun run format

# Auto-fix lint issues
bun run lint:fix
```

### Testing Requirements

Tests should:

- Cover critical paths
- Work across all runtimes (Node.js, Bun, Deno)
- Use the [test-anywhere](https://github.com/link-foundation/test-anywhere) framework

```bash
# Run tests
bun test --timeout 30000
npm test
deno test -A --parallel --frozen
npm run check:secrets
```

Deno needs environment permission for the required Secretlint dependency. Run runtime suites sequentially because Deno manages the shared npm directory automatically; restore `npm ci` before returning to Node/Bun tooling.

## Version Management with Changesets

This project uses [Changesets](https://github.com/changesets/changesets) to manage versions and changelogs. This eliminates merge conflicts that occur when multiple PRs bump the version in `package.json`.

### Adding a Changeset

When you make changes that affect users, add a changeset:

```bash
bun run changeset
# or
npm run changeset
```

This will prompt you to:

1. Select the type of change (patch/minor/major)
2. Provide a summary of the changes

The changeset will be saved as a markdown file in `.changeset/` and should be committed with your PR.

### Changeset Guidelines

| Type      | When to Use                          | Examples                                            |
| --------- | ------------------------------------ | --------------------------------------------------- |
| **Patch** | Bug fixes, internal changes          | Fix typo, update dependency, refactor internal code |
| **Minor** | New features, non-breaking additions | Add new function, new optional parameter            |
| **Major** | Breaking changes                     | Remove function, change API signature               |

Example changeset summary:

```markdown
Add support for custom configuration via config file
```

### What Changes Need Changesets?

**Required** for:

- Bug fixes
- New features
- Breaking changes
- Public API changes

**Not required** for:

- Documentation-only changes (in `./docs` folder)
- Changes to markdown files
- CI/CD workflow updates (unless they affect users)

### PR guard comparison and local validation

Version and changeset guards compare the PR head with its merge base. CI passes
`GITHUB_BASE_SHA` and `GITHUB_HEAD_SHA`; local runs default to `origin/main` and
`HEAD`. Fetch the base before running the guards. Missing refs, Git failures,
and invalid package metadata fail validation.

The changeset guard counts added fragments only. Markdown, `docs/`, `examples/`,
`experiments/`, `dev/log/`, and changeset metadata are exempt. In multi-language
repositories, unrelated language roots are exempt; shared workflows still
require a fragment. For local directory validation without Git comparison, use
`ALLOW_LOCAL_CHANGESET_SCAN=true node scripts/validate-changeset.mjs`. This
explicit mode is forbidden in CI. Set `DEBUG=1` to print comparison details.

Automated release PRs are exempt only when their author matches the release
actor, both repositories match `GITHUB_REPOSITORY`, and their branch uses a
release prefix. The default author is `github-actions[bot]`. When a dedicated
release token creates PRs as another account, configure repository variable
`RELEASE_PR_ACTOR` to that account's exact login. A branch name alone never
grants an exemption.

## Release Process

The release process is fully automated:

1. **PR with changeset merged** - The changeset is added to `.changeset/`
2. **CI detects changesets** - On push to main, CI checks for pending changesets
3. **Version bump** - Package version is updated based on changeset type
4. **Changelog update** - `CHANGELOG.md` is updated automatically
5. **npm publish** - Package is published via OIDC trusted publishing
6. **GitHub Release** - A release is created with formatted notes

### Multiple Changesets

If multiple PRs are merged before a release:

- All changesets are merged into one
- The highest version bump type wins (major > minor > patch)
- All descriptions are preserved in chronological order

## Pull Request Guidelines

### PR Title

Use a clear, descriptive title that summarizes the change:

```
feat: Add support for custom configuration
fix: Resolve race condition in async handler
docs: Update API documentation for v2
```

### PR Description

Include:

- **What** - Describe the change
- **Why** - Explain the motivation
- **Testing** - How the change was tested

### CI Checks

All PRs must pass:

- [ ] Test compilation (syntax check)
- [ ] Lint, format, and secrets scan
- [ ] File line limits check
- [ ] Changeset validation (for code changes)
- [ ] Documentation validation (when docs change)
- [ ] Tests on all platforms (Ubuntu, macOS, Windows)
- [ ] Tests on all runtimes (Node.js, Bun, Deno)

### Fresh Merge Simulation

The CI workflow automatically:

1. Merges the latest `main` into your PR branch
2. Runs checks against the merged state

If this fails with merge conflicts, you need to:

```bash
git fetch origin main
git merge origin/main
# Resolve conflicts
git push
```

## Questions?

If you have questions about contributing, feel free to open an issue for discussion.

### CI audit and release diagnostics

CI checks every tracked JavaScript file recursively and rejects lint warnings.
Runtime-specific fixtures must register an explicit skip with a reason through
`tests/helpers/skip.js`; returning before assertions misreports coverage.
All committed npm locks must be free of deprecated packages and every dependency
install script needs a reviewed decision in the owning manifest. Deno keeps its
own install-script policy. CI uses `npm ci` and precompiles the frozen Deno graph.

Release helpers load `command-stream` and `lino-arguments` from the committed lock.
Versioning updates version metadata without reinstalling dependencies. Each release
push attests the metadata diff and validated parent. A permanent repository-rule
refusal fails with instructions to configure the rule; explicit changeset PR mode
remains available. Internal GitHub push failures receive three bounded attempts.
Publication keeps the validated checkout and only fetches to verify that it landed.
It accepts a version-only child of that checkout after checking its manifest and
lock against the validated graph. If main contains new source changes, rerun CI
on that main revision before publishing; do not pull untested changes into a release.
Set `CI_SCRIPTS_DEBUG=1` for push classification details and
`PIPELINE_STATUS_VERBOSE=1` for terminal-gate diagnostics; both default off.

Security requires valid, clean CodeQL SARIF and audits all three npm locks. The
weekly audit also flags fixable moderate advisories. Missing dependency-graph
configuration is explained on PRs and fails default-branch preflight. Historical
research under `dev/log/` and `docs/case-studies/` is preserved as evidence.
Audit execution errors, interrupted processes, and malformed advisory evidence
fail the audit even if stdout resembles a successful JSON report.
See `dev/log/issues/92/pulls/93/ANALYSIS.md` for the audit and reproduction cases.
