# Changelog

## 2.4.1

### Patch Changes

- a158783: Update command-stream to 4.1.2 so fresh npm installs no longer pull in semver 7.7.4 through Peggy.

## 2.4.0

### Minor Changes

- 1b6f876: Recognize sensitive spans in mixed-language logs, support recursive JSON field paths and classify grammar captures using the meta-ontology redaction catalog.

## 2.3.3

### Patch Changes

- 6d9b3a4: Refresh runtime and development dependencies, update the bundled scanner rules and support offline detection with Betterleaks 2.

## 2.3.2

### Patch Changes

- 17eb762: Refresh sanitizer and example dependencies. Use the Lino object codec's JSON-style handling of undefined values while keeping existing `.lino` reports and restore maps readable on supported Node.js releases.

## 2.3.1

### Patch Changes

- Restore strict locked npm installs on supported Node.js releases. Detect standalone Russian mobile numbers in documents, preserve ordinary Russian résumé headings, and keep large JSON log records and credential lookups in source readable.

  Recognize quoted mailboxes, mailbox IP address literals, and telephone URI extensions. Use composable grammars for mailbox, telephone URI, native provider credential, and compact JOSE detection, and inspect deeper combinations of supported encodings with a shared work limit.

## 2.3.0

### Minor Changes

- 0c50c08: Support custom placeholder labels in restore maps and expose strict UTF-8
  decoding for publication callers. Redact encoding-limit spans in full while
  preserving value-free finding metadata. Fix transformed CommonJS loading,
  document detection regressions, and refresh the runtime dependencies.

## 2.2.1

### Patch Changes

- 2102fe6: Preserve sentence punctuation in document name spans, keep placeholder indexes out
  of automatic date, age, and number matching, and keep credential placeholders
  from making the generic API-key rule misread adjacent JSON keys. Reuse matching
  expressions and anchors across compiled lists of caller-known values.

## 2.2.0

### Minor Changes

- Add opt-in bounded streaming that redacts oversized records and continues. Improve Russian resume detection and preserve existing placeholders and shortcut labels. Verify custom replacement of opaque encoded spans, recover when a configured credential collides with the redaction marker, and report payload-free residual error details.

  Restore Node.js 22 and 24 compatibility for the sanitizer library and CLI. Test every supported Node.js LTS line on Ubuntu, macOS and Windows using the official release schedule.

  Preserve dependency compatibility with supported Node.js versions, reduce credential scanning work on large multiline inputs, and verify each main revision across the supported runtimes.

  Match the Latin spellings of inflected Cyrillic known names, including surname plurals and feminine variants. Add the `opaqueTokens: 'skip'` option for known person identifier matching in files containing base64-like and hex tokens.

## 2.1.0

### Minor Changes

- 95821ea: Match regular noun-type family plurals for standalone Cyrillic surnames, such
  as `Рабиновичей` and `Ковальчуками`. Standalone Cyrillic surnames now require
  capitalization in prose. Set `properCase: false` on an entry or in `compileKnown`
  to retain lowercase prose matches.

  Preserve common capitalized Russian numerals and imperatives at sentence start,
  and keep placeholder sequence numbers out of strict age findings.

## 2.0.0

### Major Changes

- a8a22ea: Refresh the sanitizer and CLI dependency graphs and require Node.js 26.13.1 or later for the current Links Notation object codec. Bun and Deno remain supported.

## 1.0.0

### Major Changes

- 50b2257: Default CLI scan and history reports and newly written restore maps to native Links Notation. Use `--format json` for existing JSON report consumers and `--map-format json` or a `.json` map path to keep emitting JSON. Continue reading existing JSON policies and restore maps, including older Links Notation maps carrying a JSON reference.

  Add localized CLI help and diagnostics in English, Russian, Chinese and Hindi. Add staged Git scanning and pre-commit hooks that read index content, gitignore-aware worktree scans, keyed scan baselines, bounded ZIP/TAR/GZIP scanning, and private CSV, JUnit and report-file output.

  Support revision and UTC date bounds for local Git history audits. Default rewrite manifests to `manifest.lino` with `--format json` available for JSON consumers.

## 0.24.0

### Minor Changes

- Find listed `knownPersonal` names in more shapes with `knownOnly: true`. Match parts separated by table, CSV, quote, Markdown and dash punctuation (`Пряжкина, Велимира`, `| Пряжкина | Велимира |`, `**Пряжкина** Велимира`) and replace each separated part on its own, so cells, quotes and SQL values stay. Require an upper-case letter for an initial, so `Он же в офисе.` no longer matches `Же Варлаам`, and match initials before the surname (`Е. О. Тютюнник`, `В.О. Пряжкина`) and plural surnames (`Пряжкины`, `Ольховецких`). Match a name split over the name fields of one record in JSON, JSONL, YAML, CSV/TSV, Markdown tables, XML, SQL, `.env`/INI and query strings, in text and in `structured` input. Find listed names behind URL percent-encoding, HTML character references, literal escapes, invisible format characters, stress marks and look-alike letters of another script, and replace them as the same person; `decode: false` keeps the encodings as they are.

  Join Markdown name records with `knownOnly: true`: consecutive list items that each hold one name field (`- **Фамилия:** Пряжкина`, `- **Имя:** Велимира`) and key/value table rows (`| Фамилия | Пряжкина |`) form one record, and bold, italic and code markers around a key or value stay outside the finding, so `Фамилия: **Пряжкина**` becomes `Фамилия: **[REDACTED]**`. Make `knownOnly` matching about 4× faster on short texts and faster on large ones: an anchor trie finds candidate positions, word starts are checked only there, and the decoded view is skipped when it cannot change a match. Give the large-input tests (the 8 MiB long runs, the 10 MiB bounded worker file and the 7 MB JSONL record) their own 90 s per-test bound so a slow CI runner does not block a release.

  Find listed short Russian given names in every case with `knownOnly: true`: `Ян`, `Ким`, `Ева`, `Ия`, `Лев`, `Ной` and `Любовь` now match beside the listed surname or its initial (`Сурдину Яну`, `с Гусевым Кимом`, `Шмелёвой Еве`, `Пыжикову Льву`, `Рябинцевой Любви`, `Яну С.`), and fake mode replaces them as the same person. A surname with `ё` (`Шмелёва`, `Фомичёв`) and a short given name that ends like a surname (`Ева`, `Лев`) now get the right roles. An initial without a period must end its word, so `Марк Ф2`, `Марк Ф-2`, `Марк Фб` and `if I mark F2C` no longer match `Фомичёв Марк`, while `Марк Ф`, `Марк Ф,` and `Марк Ф.` still do. Keep a single hung install from blocking a release:

  - Retry every `npm ci` once under its own budget (`BUDGET_ATTEMPTS` in `scripts/run-with-budget-warning.sh`), and give `Setup Bun` and both `Setup Deno` attempts a two-minute step timeout.
  - Let `Rerun unacquired jobs` also rerun a cancelled, timed-out or failed run whose only bad jobs stalled in their setup before any test step ran, confirmed by a timeout annotation, so a run that someone cancelled stays cancelled.

  Use secretlint 14, which builds the recommended rules into `@secretlint/core`, so the deprecated `@secretlint/secretlint-rule-preset-recommend` package is no longer installed and secret detection uses `@secretlint/core/builtin`. Harden CI against false results:

  - Give every networked install a step budget and count composite actions and quoted wrapper paths in the job budgets.
  - Install the reviewed npm into the Node installation, so nested npm scripts on Windows use it too, with one install where the runner allows it.
  - Run the lockfile-pinned secretlint after `npm ci`, and scan compressed and git-ignored tracked evidence for secrets.
  - Check locked npm packages for deprecations on the live registry.
  - Fail the CodeQL gate on tool warnings and errors, escape SARIF text in logs, and name the file and line of each finding.
  - Install a pinned, checksum-verified lychee, fail on missing or empty link reports, parse only the lychee Errors section one record per line, and save the link cache only from `main`.
  - Run JavaScript checks when only `examples/` or `experiments/` change, apply the line limit to shell scripts and Git hooks, run ShellCheck from a private venv, and keep the zizmor self-repository exception equal to its users.
  - Fail `prepare` when Husky reports an error.
  - Start budget annotations on a new line after unterminated command output.
  - Report lint warnings anywhere in a changed file, and every warning when the lint configuration changes.
  - Assert the shape of action pins in tests, so Dependabot bumps keep them green.
  - Split the Ubuntu Bun test suite into two shards, and fail the lychee download fixtures only where a test needs the retry.
  - Explain the expected error annotations of the simulated Buildx registry outage with a notice.
  - Bound and retry each registry request of the reviewed npm install, with an http log under tracing.
  - Measure the issue-32 document-guard probe as growth on the same machine after warm-up, instead of an absolute CPU limit.
  - Fail the secrets scan on zip, plain tar and other unsupported archives nested in gzip evidence.
  - Fit the lychee, preview GitHub CLI and reviewed npm download retries inside their step budgets.
  - Keep budget annotations on their own line when the command writes during relaying, and detect local actions written with extra spaces.
  - Average the issue-32 small-input probe over several calls and compare wall-clock growth too, so coarse Windows CPU clocks cannot fail it.
  - Split the 8 MiB issue-172 tests into three files that run in separate shards, and give the reviewed npm install a 90s budget, so slow macOS Intel runners stay below the budget warnings.
  - Retry a failed Deno download once, compare the issue-51 dense-token throughput as growth on the same machine instead of against an 8-second limit, and give the reviewed npm install a 120s budget after a 59s Windows install.

  Add bounded streaming restoration of personal placeholders in live provider replies. Include a JSON and SSE adapter example with session isolation, plus opt-in loopback detector examples for OpenAI Privacy Filter and OpenAI-compatible local models.

## 0.23.0

### Minor Changes

- c6c94b2: Add `identifiers` and `transliterate` flags for known values, settable per entry or as `compileKnown` defaults, to find listed names inside code identifiers and in common Latin spellings of Cyrillic words. Match name parts split by one line break with an optional comment or quote prefix. Report a listed part nested in a listed full name once, require the surname or its own entry for a given name with a patronymic, and match a given name with the surname initial. Compile and run only the known-value expressions whose literal anchors occur in the text, and add `compileKnown(..., { warm: true })`, so the first call with 2,500 entries takes about 1 ms instead of 8 s.

## 0.22.5

### Patch Changes

- 8ee08c3: Preserve Authorization placeholders and trailing literal backticks in Markdown code spans with longer delimiters. Keep embedded backticks and literal credential suffixes sensitive. Stabilize JavaScriptCore lookbehind regression checks with warm-up and median sampling while retaining detection of quadratic growth on noisy CI runners.

## 0.22.4

### Patch Changes

- Sanitizing text that holds a long letter run and any character above U+00FF, such as an emoji, `—` or a `xx-…789` mask, no longer fails with `ERR_SANITIZATION` (#172). With the `u` flag, V8 compiled the `\p{L}`/`[^\s]` loops of the credential-key, camelCase-key, e-mail, mail display-name, URL, document-link, token and projection expressions as loops with one backtracking entry per character on such strings, so a 4 MiB run overflowed its regular-expression stack. Those loops now list the BMP members of their class and allow at most 256 astral members per run. They match the same text and stay flat on runs of any length. A long value after a credential keyword (`password=` or `api_key: ` followed by 1 MiB) is now scanned in about 1 s rather than 13 s (#173), because the vendored Gitleaks rules scan a view in which the inside of each long base64 run is replaced by a fixed filler, with offsets mapped back. Set `SENSITIVE_DATA_SANITIZER_DEBUG=1` to print the stack of an unexpected internal failure to stderr.

  Streaming no longer turns quadratic after a line that only looks like the start of a netrc entry, such as `default = ["macro"]`, `default LocaleContext …` or `machine learning is fun` (#176). The stream tracks the `machine <name>` or `default`, `login <user>`, `password <value>` token sequence and releases held text as soon as a token breaks it, so each token costs constant time. Under Node.js, `sanitizeFileToFile` on 8,000 log lines after `default = ["macro"]` took 6.5 s and now takes 0.44 s, the same as without that line. Genuine multi-line entries are still held and redacted, including an entry whose `default` or `machine` keyword ends a line of other text. In a Markdown code span, an `Authorization:` value now ends at the span's closing backtick (#177): `` `Authorization: token <value>` ``, `` `Authorization: Bearer $TOKEN` `` and `` `Authorization: Bearer ${TOKEN}` `` stay readable, and a real credential is masked as `` `Authorization: token [REDACTED]` `` with its closing backtick kept.

  Preserve NUL separators and subsequent log fields when redacting credentials with `--allow-binary`, including whole-input and streaming paths. Contextual credential values also stop at NUL. Uniformly NUL-interleaved text remains detectable without joining ordinary NUL-delimited fields to a credential.

## 0.22.3

### Patch Changes

- e0864bb: Sanitizing text with one long single-line letter run, such as a base64 blob embedded in a JSONL log, no longer fails with `ERR_SANITIZATION` on Node.js (#170). The camelCase credential key scan (`clientSecret: …`) matches the words before the credential word with one character class, which accepts the same keys without a backtracking entry per capital letter, so an 8 MiB or longer `AAAA…`/`AbAb…` run no longer overflows V8's regular-expression stack. Separated credential keys (`spring.datasource.password`, `DB_PASSWORD_FILE`) and obfuscated e-mail addresses (`jane.roe (at) example (dot) org`) accept at most 16 separated words or dotted parts on each side, so `A_A_…` and `a.a.a.…` runs no longer overflow either, and a `a-a-a-…` line no longer takes quadratic time (256 KiB took about 100 seconds; it now takes about 40 ms). Wrapped base64 runs (`base64 -w`, PEM bodies) and percent-encoded runs (`%41%41…`) are matched line by line and escape by escape, and `U+0041 U+0042 …` and CSS `\41 \42 …` escape runs unit by unit, with the same results, so long runs of those no longer overflow the stack either. A WordPress `define('AUTH_KEY', '…')` value repeats a group only per escape, so a long value is found instead of failing.

## 0.22.2

### Patch Changes

- e1056c9: Re-sanitizing text that already holds masked credentials (`ghp…b4N`, `Bearer 012…567`) costs close to plain text again (#168). The detection view keeps the `hive-mask` ellipsis instead of turning it into `...`, so a masked log no longer scans the original and the normalized text separately; plain ASCII runs are copied into the view in bulk; a clean result is not inspected a second time; and open-ended credential spans are bounded by findings at the same start instead of by every other finding. 6000 lines with a masked GitHub token went from about 300 KB/s to 1.5–2.9 MB/s, and masked bearer headers from about 46 KB/s to 0.6–0.9 MB/s.

## 0.22.1

### Patch Changes

- Recover complete unpadded wrapped base64 text before following prose so encoded JSON retains its structure, fields and wrapping during sanitization.

  Label the diagnosis and community acronyms `СПИД`, `СДВГ`, `ПТСР`, `PTSD` and `ЛГБТ`/`LGBTQ+` in any letter case and redact a hyphenated compound around a special-category term (`вич-инфекция`, `женщина-врач`) as one attribute. Public findings now report one personal finding per span and type (#164). Structured JSON sanitization inspects each distinct key and string value once per call, and pattern scans no longer clone their expressions, cutting a 32-field log record from about 73 ms to about 15–18 ms (#165).

## 0.22.0

### Minor Changes

- dd1abdf: Fix strict personal-attribute coverage and type precedence, reuse vocabulary compilation, keep reviewed public technology names readable, and make placeholder prechecks linear and reusable. Recognize redacted PEM bodies next to end markers without repeatedly failing publication verification.

  Add explicitly enabled, bounded read-only checks for twelve credential providers and an isolated local Betterleaks detector with live validation disabled. Add documentation navigation, workflow guidance and an evidence-based parity audit with explicit outstanding requirements.

## 0.21.8

### Patch Changes

- bf828bc: Preserve unquoted JavaScript `new` constructor assignments under credential names while continuing to mask literal credentials and exact known secrets.

## 0.21.7

### Patch Changes

- 33a1157: Expose PRIVATE_KEY for native PEM and PuTTY private-key findings so per-type redaction overrides apply under a global hive-mask transformation. PEM markers and surrounding log text remain readable.

## 0.21.6

### Patch Changes

- cbd6b3b: Preserve complete credential placeholders and public configuration values before Markdown backticks, including the exact `HIVE_MIND_CLAUDE_AUTH_AUTHORITY=conventional` opt-out. Keep masking actual HTML/script and keyword-prefixed credentials, with exact known secrets taking priority.

## 0.21.5

### Patch Changes

- e61a218: Preserve Authorization and Proxy-Authorization scheme words when overlapping credential heuristics match exactly the scheme before a separate payload. Continue masking payloads, bare credentials, and exact known secrets.

## 0.21.4

### Patch Changes

- 7454024: Preserve canonical short base64/base64url Hive masks and escaped JSON log structure through verified sanitization. Reinspect bounded escaped JSON views with the configured exemption policy and detectors, while retaining exact known-secret detection and fail-closed handling at inspection limits.

## 0.21.3

### Patch Changes

- ee1ec36: Preserve harmless wrapped base64 binary within a bounded complete inspection, while retaining embedded credential detection and fail-closed handling of uninspected oversized payloads. Add regression coverage for complete JSON re-encoding after surrounding prose through sync, async and streaming sanitization.

## 0.21.2

### Patch Changes

- b5bc2e1: Preserve prose after an existing credential mask on repeated plaintext and encoded sanitization passes, while continuing to detect later credentials and exact known secrets.

## 0.21.1

### Patch Changes

- e0e05a4: Cover 34 missing strict personal-attribute terms, preserve their typed placeholders over generic prose names, cache caller vocabulary and cue sets, avoid unnecessary placeholder scans and JSON parsing, and preserve exact public technology names in Cyrillic prose.

## 0.21.0

### Minor Changes

- d1d7a22: Resolve the sanitizer requests of issues 130–141. Placeholder mode accepts `transformation.existing: 'keep'` for a second pass over sanitized text, types whole JSON values (`Sensitive-1`, `Age-1`), and keeps pronouns, cue words and sentence-initial greetings and verbs readable beside `Person-n`; compact organization and location spans become one typed token. `reservedPlaceholderTypes()` and `isPlaceholderToken()` expose the namespace. `strict` covers more nationality, religion, health, sexuality, conviction and trade-union wording, and `vocabulary.personalAttributes` adds caller stems. A credentials-only entry (`@link-foundation/sensitive-data-sanitizer/credentials`) starts about three times faster, and both entries support `require`. Credential context stays readable and masks stay stable; configuration settings are kept and an `exempt(finding, text)` hook can keep findings by policy. New detections cover CI credential markers, XML attributes, hash rockets, markup values and plural credential flags. Wrapped base64 and hex keep their layout; candidates are bounded per 64 KiB window; `knownSecrets` also match their hex and base64 spellings. Environment secret discovery selects `PGPASSWORD`-style names and cookies, skips more configuration names, and accepts `minLength`.

## 0.20.0

### Minor Changes

- befe673: Match the strongest features of competing secret and PII tools. Add national, tax, bank and device identifiers from Presidio, OpenRedaction, DataFog and Google; 203 vendored Betterleaks rules; offline CRC32 checks for GitHub and npm tokens (`tokenChecksum`, `tokenWithChecksum`); escape-run, HTML-tag and UTF-16 decoding; `allowList`, `inlineAllow` and `minConfidenceByType`; mask tuning and deterministic `encrypt` with `decrypt`; `createPatternDetector`, `createIdentifierDetector`, `identifierChecks` and the read-only `nationalRules` table; SARIF output (`toSarif`, `scan --format sarif`), multi-path `scan` and pre-commit hooks. Detect an IPv4 address followed by a full stop. Add a competitor comparison with measured results on 853 competitor test cases.

## 0.19.3

### Patch Changes

- 6bdaf11: Recognize additional inflected special-category attributes and unfamiliar values after explicit category cues in strict mode. Require personal context for ambiguous English attributes so operational logs and JSON statuses stay intact.

## 0.19.2

### Patch Changes

- 4afc88d: Read `Mr`, `Ms` and `Dr` as person cues only when capitalized, so lowercase `ms` (milliseconds) and `dr` before a capitalized log word stay. Treat compound JSON keys ending in a personal field, such as `recruiterDisplayName`, `authorFullName` and `resumePdfOriginalFileName`, as person fields.

## 0.19.1

### Patch Changes

- Redact complete obfuscated email addresses and military IDs with capitalized
  proper-name detection, recognize lowercase employers after employment cues and
  unknown Cyrillic names before colons, and preserve work and skill durations in
  strict mode while keeping ages sensitive.

  Detect bare Yandex Cloud credentials, Latin names and filenames in explicit personal JSON fields, numeric ages and birth years, and single Latin names after English person cues while preserving workflow headings.

## 0.19.0

### Minor Changes

- 54c8095: Add synchronous custom detectors, rule/type controls, configurable document vocabulary, structured field selectors, verified callback transforms and reusable compiled known values. Expand document coverage and add opt-in strict stored-log rules plus a separately loaded offline Russian/English recognizer.

## 0.18.0

### Minor Changes

- f0016ea: Add opt-in structural proper-name redaction with per-string activation and
  configurable Unicode scripts. Broaden dated document employers, group and school
  cues, comma-separated mobiles and short share links; preserve operational paths
  and technology controls. Normalize caller-sensitive fields like built-in names.

## 0.17.1

### Patch Changes

- 8029dd8: Refresh dependencies and supported development tooling, and repair upgrade regressions in workflow validation, formatting and reproducible example installs.

## 0.17.0

### Minor Changes

- Add synchronous sensitiveFields schema redaction and consistent document field aliases. Protect percent-encoded URL contacts, personal paths, opaque share links, CV employers and contextual company names; preserve multiline empty attributes and redact escaped fragments without losing structured records.

  Install and verify a checksum-pinned GitHub CLI in the preview screenshot container, and exercise the same publishing tools on pull requests before generated images reach main.

  Check maintained Python helpers with Ruff and CodeQL, and audit every tracked Python requirements file, including transitive benchmark dependencies, without installing NLP packages.

## 0.16.2

### Patch Changes

- Make CI security and validation gates fail on incomplete evidence, recover transient release push failures, preserve validated release dependencies, and prevent quadratic scanning of PuTTY headers, travel identifiers and postal-address whitespace.

  Preserve durations, stack frames, empty document fields and local bind addresses; protect personal URL paths and additional document forms. Reduce repeated label-pattern construction and document structured JSON per-call costs.

## 0.16.1

### Patch Changes

- 4dfe2b7: Scan standalone and embedded JSON string values with their own line boundaries. Extend the documents profile's contact, identity, name, attribute, employer, school and residence rules, and preserve ordinary relative URLs, operational timestamps and context-free SHA-1-shaped values consistently.

## 0.16.0

### Minor Changes

- 75fd2d9: Match a reused restore map PERSON entry like an explicit `knownPersonal` value, so a bare or lower-case part no longer merges people or fails with `ERR_RESIDUAL`, keep parts listed as their own values in an optional `standalone` entry field, cover the adjacent given name or patronymic when a bare part matches, and read labelled CV experience lines (`Опыт: Менеджер, Ромашка (2018 – 2020)`), titles of up to nine words and the `по н.в.` open range in the `documents` profile.

## 0.15.0

### Minor Changes

- 7e977ac: Match known Russian names in all six cases and both word orders, with `ё`/`е` variants, initials and surname-plus-given forms. Give all case forms of one known person, organization, school or location one declined fake identity with natural names and an optional `pools` override. Keep `@handle/email` and `Name-99` organization spans whole so placeholders stay restorable and are never glued to digits. Detect employers in CV experience lines of the `documents` profile.

## 0.14.0

### Minor Changes

- d5b2aac: Add known-only reversible sanitization, Unicode known-value boundaries and bounded Russian entity case matching. Correct placeholder namespace collisions, Russian document entities and fake-name roles, and credential prose false positives. Report irreversible replacements in placeholder results.

## 0.13.0

### Minor Changes

- 818f198: Add reversible typed placeholders with private JSON and Links Notation maps, map reuse and restoration, a no-map anonymization mode, and opt-in multilingual document entity detection for employers, schools, cities and regions.

## 0.12.2

### Patch Changes

- 704c4b7: Preserve Authorization placeholders, matching brackets and control-byte boundaries. Bound repeated WASM input copies when scanning dense credentials by continuing with the existing RE2JS engine.

## 0.12.1

### Patch Changes

- e54098b: Bound Authorization values at the scheme and credential token, preserve authentication environment configuration, and support NUL log bytes with explicit opt-in. Reset file-worker deadlines on verified progress, expose the worker timeout in the CLI, and speed up ordinary and escaped-JSON logs without removing detection rules.

## 0.12.0

### Minor Changes

- Keep credential label values inside their JSON string and logical line, treat
  prose such as "token for ES." as text, redact credential values covering escaped
  JSON runs as a whole, and redact values found again after redaction in bounded
  fixed-point rounds before failing closed with ERR_RESIDUAL.

  Detect passport MRZ fragments, country document formats, travel identifiers,
  contextual birth dates, national identifiers and national messenger phones.
  Add fixed identity masks and audited specimen/synthetic identity exemptions.
  Support batched JSON/JSONL sanitization with explicit structural fields and
  bounded, audited fallback for oversized encoded runs. Protect netrc, NuGet,
  WordPress and PuTTY v3 credentials across text and streamed records.

  Bound escaped label values and propagation seeds, preserve ordinary session keys and CI service paths, retain Unicode surrogate escapes, and add two-pass atomic publication with encoding record/offset diagnostics.

  Format changesets with Prettier so the release job no longer needs Deno, and autostash merged changesets when a release re-run rebases onto an advanced main.

  Make version and changeset validation fail on unavailable Git comparisons, verify npm trusted publishing with a package-specific OIDC exchange, repair release badge detection and commit quoting, and recover missing GitHub releases without another version bump. Correct process survivor reporting, remove a busy-looping test fixture, pin CI scanners and hosted runner images, and exclude experimental and example code from CodeQL.

  Introduce an offline sensitive-text library and CLI with required Secretlint and 221 bundled Gitleaks RE2 rules, complete contextual credential spans, default multilingual names/PII, checksum/format validators, Unicode/encoded detection and external scanner adapters. Publish under the repository's package name and require Node.js 22.

  Add bounded streaming/workers, typed cloud catalog labels and confidence, keyed transformations, encoding preservation, opt-in public verification/local GitHub auth, outbound/Sentry helpers and an ESLint publication guard. Explicit private values and credential findings override public exemptions. Atomic publication and full-redaction verification block incomplete results; prose boundaries handle long whitespace in linear time.

  Provide fresh-clone Git-history preview/rewrite with private plans and a required clean post-rewrite audit. Move template arithmetic, its CLI and historical documents to explicit legacy entries while preserving their behavior.

  Fix session false positives and identity spans, propagate confirmed travel references and names, generate deterministic realistic fake values with valid dates and checksums, and process large JSONL sessions with bounded ordered workers.

  Require Node.js 22.13 or later for the supported Faker runtime.

  Protect structural document names and cross-script identities across bounded
  streams, fail closed on late confirmations, and add a publication profile used
  by CLI redact. Restore formatted SNILS and personal INN coverage, preserve JSON
  escape boundaries, reduce code/place/booking false positives, and keep fake
  phones in plausible or fictional ranges. Handle disabled Pages deployments and
  separate bounded regex timing from child-process startup in cross-runtime CI.

  Require plausible name and place label values, confine inferred JSON propagation
  to string values, and preserve coding-session tokens and metadata. Align decoded
  public-name policy and credential quote boundaries, canonicalize two-pass
  confirmations, and detect national tel URIs, fax, and Vietnamese phone labels.

  Support shared tool-log sanitization with credentials-only policy, automatic environment-value discovery and GitHub CLI config credentials. Preserve invalid log bytes losslessly, accept long text records within the total input limit, remove quadratic scanning and retain benign auth metadata, dependency names, local addresses and credential references. Raise the whole-text default to 32 MiB for image-bearing rollout lines.

  Retry transient HTTP link failures with bounded backoff and authenticated GitHub contents fallback, and pin the Bun CI runtime to the supported 1.x line. Refresh vulnerable development dependencies so pipeline security checks can pass.

## 0.11.31

### Patch Changes

- Fix every open CI correctness and resilience issue in the pipeline: scope the
  Docker buildx cache, retry transient fetch and download failures, make the
  budget wrapper escalate to SIGKILL, add a terminal status gate to every
  workflow with supersede detection, verify the husky install, make the jscpd
  gate analyse real files, guard the package manager declaration, turn on
  command-stream errexit, gate staged formatting before release commits, add
  release-preflight credential checks, and sweep zizmor/actionlint/persisted
  credentials/link-recheck fixes across the workflows.

  Allow protected releases to use the built-in GitHub Actions token after
  metadata-only attestation, wait through npm registry propagation without
  republishing, and skip deleted changesets during staged formatting checks.

  Make protected-branch release fallbacks wait for real pull-request checks with
  a dedicated automation token, and pin every Linux CI job to Ubuntu 24.04.

  Harden CI verdicts, Docker manifest publication, timeout cleanup, broken-link
  rechecks, and contributor-authored workflow logs, and refresh vulnerable
  transitive development dependencies.

## 0.11.30

### Patch Changes

- 8b129f9: Recognise npm's E409 "Cannot publish over previously staged version" wording as an already-published conflict in `publish-retry`, so a release that reached the registry verifies instead of failing the job.

## 0.11.29

### Patch Changes

- 0cd60b8: Bound the use-m CDN fetch with a per-attempt deadline and a retry, and report a load failure from the script that needs it.

  `loadUse()` fetched `https://unpkg.com/use-m/use.js` with a bare `fetch()`, so a CDN blip surfaced as `TypeError: fetch failed` — a message naming neither the CDN nor the URL — and a connection that was accepted but never answered was bounded only by undici's 300 s `headersTimeout`. Each attempt now carries a 15 s deadline enforced by an `AbortController`, a failed attempt is retried up to three times with exponential backoff (51 s worst case), and the final error names the URL, the attempt count and the underlying reason, keeping the original failure as its `cause`.

  The seven release scripts that loaded these modules at module scope now go through `scripts/bootstrap-dependencies.mjs`, which prints a GitHub `::error::` annotation and writes the fallback outputs the workflow reads — `published=false` for `publish-to-npm.mjs`, `version_committed=false` for `version-and-commit.mjs` — so a CDN outage no longer leaves a job with an empty `GITHUB_OUTPUT` and a loader stack.

## 0.11.28

### Patch Changes

- Configure the release and merge-simulation commit author as `41898282+github-actions[bot]@users.noreply.github.com` in `scripts/version-and-commit.mjs` and `scripts/simulate-fresh-merge.sh`, so those commits are attributed to the `github-actions[bot]` account and no longer require an extra approval under rulesets with `require_extra_approval_for_unattributed_changes`.

  Add a scheduled fail-closed high-severity audit for every committed npm lock.

  Ignore successful redirects when checking Lychee reports for broken links.

  Lint the workflows themselves: a new `workflows` check runs `actionlint` (from the Docker image that bundles shellcheck) and `zizmor`, and the findings they reported are fixed — the manifest digest list is built as an array, the packaging retry logs its attempt number, the npm wait passes the release version through the environment, and third-party actions are pinned to commit hashes.

  Fail the web archive check on lychee errors that have no http(s) URL

  `scripts/check-web-archive.mjs` only extracted `http(s)` links from the lychee
  report, so errors such as a missing local file or an unresolvable root-relative
  link were silently dropped. When those were the only errors the script printed
  "No broken URLs found" and set `all_archived=true`, masking a failing lychee
  run. The parser now matches the status marker instead of the URL and splits the
  results into archivable URLs and links the Wayback Machine cannot answer; the
  latter are annotated as errors and force `all_archived=false` with exit code 1.
  Adds regression tests over a captured lychee report fixture.

  Compare change detection paths package-relative so the ignore list (`examples/`, `.changeset/`, `experiments/`, `dev/log/`, `docs/case-studies/`) also matches in the multi-language layout, and stop reporting other languages' files as JavaScript code changes.

  Publish Docker images for both amd64 and arm64 using native runners and a multi-architecture manifest.

  Suppress the reviewed DEP0005 warning from the Docker manifest artifact download step.

  Land the release version bump through a pull request when a repository ruleset declines the direct push to `main`, and stop reporting a GH013 rule violation as a lost push race.

  Give long CI steps their own execution budget so an overrun reports `failure` instead of `cancelled`.

  Fail broken-link checks until archived replacements are applied to dead links.

  Load `command-stream` and `lino-arguments` through a shared use-m interop shim so the release scripts work on Node 24.

  Node 22.12+ adds a synthetic `module.exports` named export to CommonJS namespaces whose names cannot be inferred, which stops use-m from unwrapping the callable default. Destructuring `$` off the result therefore yields `undefined` and every release script fails with `TypeError: $ is not a function` on the Node 24 runners the workflows request. `scripts/use-module.mjs` normalises the namespace, reports the HTTP status when `use.js` cannot be fetched, names the observed keys when no callable export is found, and traces the resolved shape under `CI_SCRIPTS_DEBUG=1`.

  Report why `scripts/wait-for-npm.mjs` could not confirm a release. The check
  queries the npm registry over HTTP and returns `{ available, status, httpStatus,
url, error }`, so an HTTP 404 ("not published") is distinguished from an
  unanswered probe (5xx, rate limit, proxy, DNS). Every attempt logs its outcome,
  and an unanswered probe no longer claims the version "did not become available
  on npm" — it says the publish status is unknown and points at the registry URL
  to check. The step also exposes an `npm_check_status` output.

## 0.11.27

### Patch Changes

- 53519f1: Report release pipeline timeout cancellations as visible failures on the default branch.

## 0.11.26

### Patch Changes

- 328d858: Add CodeQL analysis for JavaScript and GitHub Actions plus high-severity dependency review for pull requests.

## 0.11.25

### Patch Changes

- 8af8547: Require successful lint and test quality gates before manual releases can publish.

## 0.11.24

### Patch Changes

- dd8a969: Reject unsupported keys in generated workflow concurrency blocks.

## 0.11.23

### Patch Changes

- e73716a: Harden workflow inputs, checkout configuration, and deployment concurrency.

## 0.11.22

### Patch Changes

- d0b42fa: Keep excluded-directory changes from activating change-gated CI jobs on pull
  requests and direct pushes.

## 0.11.21

### Patch Changes

- 5bf9619: Quote the fresh merge base ref to prevent shell word splitting.

## 0.11.20

### Patch Changes

- dfd681f: Report ESLint warnings only on lines changed relative to the base branch, so unchanged findings such as `local/no-changelog-comments` stop repeating on every run. Errors are still reported for all files.

## 0.11.19

### Patch Changes

- 8608672: Split publish and verification failure domains in `publish-to-npm.mjs`: verification now polls the npm registry with exponential backoff, and a verification miss no longer re-runs `changeset publish`.

## 0.11.18

### Patch Changes

- 6b3289a: Build the Dockerfile on pull requests via a new `docker-build` job, so a broken image fails the pull request instead of only surfacing after the package is published. The build uses `push: false` with `load: true` (works for fork pull requests, which have no registry credentials) and the GHA layer cache. Repositories without a Dockerfile skip the job automatically.

## 0.11.17

### Patch Changes

- ebaa52a: Add a least-privilege top-level `permissions: contents: read` block to `release.yml` and `links.yml` so jobs no longer inherit the repository default `GITHUB_TOKEN` scope, with write access escalated only on the publishing jobs.

## 0.11.16

### Patch Changes

- 1349837: Suppress the Git default-branch hint during release workflow checkout.

## 0.11.15

### Patch Changes

- f04c820: Quiet release logs by checking npm package versions through the registry HTTP API and removing deprecated setup-node `always-auth` config before publish-job npm commands run.

## 0.11.14

### Patch Changes

- 63b31c3: Harden generated preview-image pushes against main branch non-fast-forward races.

## 0.11.13

### Patch Changes

- Add a warning-level ESLint rule for changelog-style comments and strings.

  Detect code changes from real merge commits pushed to main with the first-parent
  merge diff while preserving pull request synthetic merge behavior.

## 0.11.12

### Patch Changes

- 89fb151: Ignore stray Markdown files when checking for pending changesets.

## 0.11.11

### Patch Changes

- d2e3932: Require exact changelog version headers when extracting GitHub release notes.
- e7356e9: Fail release-time changeset merging when any pending changeset is malformed.

## 0.11.10

### Patch Changes

- 9915756: Auto-detect single-language versus `js/` monorepo layouts when naming GitHub
  releases, namespace multi-language JavaScript tags as `js_v<version>`, and
  normalize prefixed tags before linking npm version badges.

## 0.11.9

### Patch Changes

- 49a8205: Add a post-publish smoke test that installs the just-published npm package in a clean project and verifies its entry points.

## 0.11.8

### Patch Changes

- 391530e: Skip the slow CI test matrix for pull requests that only touch non-code files.

## 0.11.7

### Patch Changes

- 674f9ce: Fix npm release path for brand-new packages (issue #77):
  - `publish-to-npm.mjs` now classifies authentication / registry-configuration
    failures (404/401/403, `access token expired`, `ENEEDAUTH`, etc.) as
    non-retryable and fails fast with actionable guidance instead of retrying
    `MAX_RETRIES` times and hiding the real cause behind a generic error.
  - The `release` and `instant-release` publish steps now pass an optional
    `NODE_AUTH_TOKEN` sourced from `secrets.NPM_TOKEN`, providing a first-publish
    bootstrap path. OIDC trusted publishing remains the steady-state mechanism;
    the token is only needed for the very first release of a new package.

## 0.11.6

### Patch Changes

- 8ca3e32: Harden the `publish-dockerhub` buildx boot against transient Docker Hub registry outages. A new reusable `setup-buildx-resilient` composite action pre-pulls the pinned `moby/buildkit` image with retries and a `mirror.gcr.io` pull-through fallback, then boots buildx with the driver image pinned to the locally cached copy so a `registry-1.docker.io` blip no longer fails the publish job (issue #75).

## 0.11.5

### Patch Changes

- 312a2fe: Add a `concurrency` block to the Broken Link Checker workflow (`links.yml`) so redundant runs are cancelled on new commits, consistent with the other workflows in the template.

## 0.11.4

### Patch Changes

- 35696cc: Cap generated GitHub release notes before creating releases so oversized changelog
  entries link to the full tagged changelog instead of failing GitHub API
  validation.

## 0.11.3

### Patch Changes

- a8e4030: Run the preview screenshot regeneration workflow inside the official Playwright container to avoid stalled Chromium downloads in CI, and keep the desktop packaging job on Node 20 while verifying package output before artifact upload.

## 0.11.2

### Patch Changes

- aeec4cb: Enforce the 1500-line architecture limit across all JavaScript (`.js`, `.mjs`, `.cjs`) and Markdown (`.md`) files in the `check-file-line-limits` CI gate, lower the documentation limit from 2500 to 1500, and exempt case-study generated-data files explicitly.

## 0.11.1

### Patch Changes

- 8cd0d70: Correct CI workflow concurrency and preview failure artifact handling in the template.

## 0.11.0

### Minor Changes

- e7025ed: Add a release-time `preview-regen` job to `example-app.yml` and a
  `scripts/update-preview-images.mjs` driver that boot the universal example app
  in a headless Chromium via `browser-commander` + Playwright, capture a
  locale × theme matrix of screenshots into `docs/screenshots/example-app/`, and
  commit any drift back to `main` with `[skip ci]`. Adds the matching
  `npm run example:web:preview-images` script.

## 0.10.2

### Patch Changes

- f044604: Document the one-time **Settings → Pages → Source = GitHub Actions** prerequisite for the example app deployment, and note it in a comment above the `pages-deploy` job.

## 0.10.1

### Patch Changes

- ede9f84: Publish the template as the real link-foundation example package and add the globally installable CLI entry point.

## 0.10.0

### Minor Changes

- 5a81a7f: Add a universal React example app with GitHub Pages, Electron desktop, and Capacitor mobile build paths.

## 0.9.0

### Minor Changes

- f23283c: Add an optional Docker Hub publishing path that waits for the exact npm
  package version before tagging Docker images.

## 0.8.6

### Patch Changes

- acccf75: Format GitHub release names as human-readable `[Language] x.y.z` titles while keeping prefixed tag names unchanged.

## 0.8.5

### Patch Changes

- Fail GitHub release creation on unexpected gh api errors and clearly skip releases that already exist.

  Enforce npm and Node.js minimum versions for trusted publishing setup and resolve a supported npm 11 tarball for fallback installs.

## 0.8.4

### Patch Changes

- 031f7cd: Add explicit CI job timeouts and per-test runner timeout limits.

## 0.8.3

### Patch Changes

- bdaa4b7: Derive release script package names from package.json instead of template placeholders.

## 0.8.2

### Patch Changes

- d179bb7: Add warning annotations for files approaching the CI file line limit.

## 0.8.1

### Patch Changes

- f0c69af: Normalize language-prefixed release tags before building npm shields.io badge URLs.

## 0.8.0

### Minor Changes

- 3e45a9c: Add `--tag-prefix` option to release scripts for multi-language repos

  The `create-github-release.mjs` and `format-github-release.mjs` scripts now accept a `--tag-prefix` CLI parameter (defaulting to `v`) that allows users to customize the git tag prefix. This enables use in multi-language repositories where different language packages need distinct tag prefixes (e.g., `js-v1.0.0` vs `rust-v1.0.0`).

## 0.7.3

### Patch Changes

- ae2cc9a: Add self-healing release mechanism that checks npm registry for unpublished versions

## 0.7.2

### Patch Changes

- 9126e16: fix: npm upgrade fallbacks and Node.js 24.x upgrade for CI/CD
  - Upgrade Node.js from 20.x to 24.x in all workflow files (avoids broken npm in Node.js 22.22.2)
  - Add 4-strategy fallback chain to setup-npm.mjs (standard, curl tarball, npx, corepack)
  - Update GitHub Actions to latest versions (checkout v6, setup-node v6, create-pull-request v8)
  - Add case study documentation for issue #33

## 0.7.1

### Patch Changes

- 6916409: Use per-commit diff instead of full-PR diff for CI change detection

## 0.7.0

### Minor Changes

- 983789a: Add CI/CD best practices from hive-mind: fast-fail job ordering, test compilation, file line limits check, secrets detection, documentation validation, extracted fresh merge simulation script, and proper cancellation propagation

## 0.6.0

### Minor Changes

- 8961862: Add automated broken link checker with Web Archive fallback suggestions
  - Add `.github/workflows/links.yml` with lychee-action for link checking in Markdown and HTML files
  - Add `scripts/check-web-archive.mjs` to check broken links against the Wayback Machine API
  - Add `.lycheeignore` for excluding known false-positive URLs (localhost, example.com, etc.)
  - Update `README.md` to document the broken link checker feature
  - Scheduled weekly check (Mondays at 09:00 UTC) to catch links that break over time
  - On PRs, broken links with no Web Archive fallback will fail the check
  - For broken links that have archived versions, provides actionable replacement suggestions
  - On scheduled runs, automatically creates a GitHub Issue with the full broken links report

  Fixes #27

## 0.5.1

### Patch Changes

- e398190: Add comprehensive best practices comparison and improve CI concurrency
  - Add DETAILED-COMPARISON.md with side-by-side analysis of ALL scripts, workflows, and configurations
  - Implement cancel-in-progress for main branch concurrency (hive-mind Issue #1274 fix)
  - Fix max-lines documentation (1500, not 1000)
  - Reference detailed comparison from BEST-PRACTICES.md

## 0.5.0

### Minor Changes

- 66211b5: Add fresh merge simulation to CI/CD to prevent stale merge preview issues
  - Add "Simulate fresh merge with base branch" step to lint and test jobs
  - This ensures PR CI validates the actual merge result, not a stale snapshot
  - Prevents CI failures on main branch after merging PRs that sat open for days
  - Add case study documentation for issue #23 with root cause analysis
  - Add ignore patterns for case study data files in ESLint and Prettier

  See docs/case-studies/issue-23 for detailed analysis of the stale merge preview problem.

  Fixes #23

## 0.4.0

### Minor Changes

- e6c2691: Add multi-language repository support for CI/CD scripts
  - Add `scripts/js-paths.mjs` utility for automatic JavaScript package root detection
  - Support both `./package.json` (single-language) and `./js/package.json` (multi-language repos)
  - Add `--legacy-peer-deps` flag to npm install commands in release scripts to fix ERESOLVE errors
  - Save and restore working directory after `cd` commands to fix `command-stream` library's `process.chdir()` behavior
  - Add case study documentation with root cause analysis in `docs/case-studies/issue-21/`

## 0.3.0

### Minor Changes

- 80d9c84: Add CI check to prevent manual version modification in package.json
  - Added `check-version.mjs` script that detects manual version changes in PRs
  - Added `check-changesets.mjs` script to check for pending changesets (converted from inline shell)
  - Added `version-check` job to release.yml workflow
  - Automated release PRs (changeset-release/_ and changeset-manual-release-_) are automatically skipped

## 0.2.2

### Patch Changes

- 9a12139: Fix CI/CD check differences between pull request and push events

  Changes:
  - Add `detect-changes` job with cross-platform `detect-code-changes.mjs` script
  - Make lint job independent of changeset-check (runs based on file changes only)
  - Allow docs-only PRs without changeset requirement
  - Handle changeset-check 'skipped' state in dependent jobs
  - Exclude `.changeset/`, `docs/`, `experiments/`, `examples/` folders and markdown files from code changes detection

## 0.2.1

### Patch Changes

- 55aef41: Make Bun the primary runtime choice throughout the template
  - Update all shebangs from `#!/usr/bin/env node` to `#!/usr/bin/env bun` in scripts, experiments, and case studies
  - Update README.md to prioritize Bun in all sections (features, development, runtime support, package managers, scripts reference)
  - Update examples to list Bun first
  - Bun now described as "Primary runtime with highest performance" and "Primary choice" for package management
  - Maintains full compatibility with Node.js and Deno

## 0.2.0

### Minor Changes

- d3f7fcd: Improve changeset CI/CD robustness for concurrent PRs
  - Update validate-changeset.mjs to only check changesets ADDED by the current PR (not pre-existing ones)
  - Add merge-changesets.mjs script to combine multiple pending changesets during release
  - Merged changesets use highest version bump type (major > minor > patch) and combine descriptions chronologically
  - Update release workflow to pass SHA environment variables and add merge step
  - Add comprehensive case study documentation for the CI/CD improvement
  - This prevents PR failures when multiple PRs merge before a release cycle completes

## 0.1.4

### Patch Changes

- e9703b9: Add ESLint complexity rules with reasonable thresholds

## 0.1.3

### Patch Changes

- 0198aaa: Add case study documentation comparing best practices from effect-template

  This changeset adds comprehensive documentation analyzing best practices from
  ProverCoderAI/effect-template repository, identifying gaps in our current setup,
  and providing prioritized recommendations for improvements.

  Key findings include missing best practices like code duplication detection (jscpd),
  ESLint complexity rules, VS Code settings, and test coverage thresholds.

## 0.1.2

### Patch Changes

- 2ea9b78: Enforce strict no-unused-vars ESLint rule without exceptions. All unused variables, arguments, and caught errors must now be removed or used. The `_` prefix no longer suppresses unused variable warnings.

## 0.1.1

### Patch Changes

- 042e877: Fix GitHub release formatting to support Major/Minor/Patch changes

  The release formatting script now correctly handles all changeset types (Major, Minor, Patch) instead of only Patch changes. This ensures that:
  - Section headers are removed from release notes
  - PR detection works for all release types
  - NPM badges are added correctly

## 0.1.0

### Minor Changes

- 65d76dc: Initial template setup with complete AI-driven development pipeline

  Features:
  - Multi-runtime support for Node.js, Bun, and Deno
  - Universal testing with test-anywhere framework
  - Automated release workflow with changesets
  - GitHub Actions CI/CD pipeline with 9 test combinations
  - Code quality tools: ESLint + Prettier with Husky pre-commit hooks
  - Package manager agnostic design

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
