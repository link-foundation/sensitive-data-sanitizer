# Ranked open redaction reports

On 2027-01-02 we surveyed 40 public repositories and retained 1,515 issue
records. The [ranking snapshots](../../dev/log/issues/286/pulls/287/research/ranking)
store issue number, total reactions, thumbs up and title, in that order.
For each repository we sorted open issues by total reactions, then thumbs up,
then ascending issue number. For shared observability projects we searched
redaction titles. We read reports and replies for reproducible text cases,
including ties with zero votes. We excluded distribution, model training,
deployment, live account checks and requests without a reproducible input or
format. Repository-wide requests such as Azure support are represented by
concrete formats. The [case study](../case-studies/issue-286/README.md)
explains the scope and trade-offs.

The [executable comparisons](../../tests/sanitizer-ranked-issues.test.js)
cover 57 reports from 20 projects. They include new comparisons with
Veil, Titus, PasteGuard, OpenTelemetry, fast-redact, git-secrets, Secretlint
and Privacy Filter alongside the [fixture study](measured-results.md).
Run the same file against each revision with
`node --test tests/sanitizer-ranked-issues.test.js`. The suite groups some
related reports and exercises multiple variants of others.

| Sanitizer source                                                                           | Passing tests | Failing tests | Skipped |
| ------------------------------------------------------------------------------------------ | ------------: | ------------: | ------: |
| [c594025](../../dev/log/issues/286/pulls/287/checks/baseline.log.txt)                      |            34 |            31 |       0 |
| [Issue 286 implementation](../../dev/log/issues/286/pulls/287/checks/ranked-final.log.txt) |            65 |             0 |       0 |

These are paired runs of **this sanitizer**. A pass means our output meets
the expectation illustrated by the report, including specified surrounding
text and controls. We have no head-to-head accuracy score for the latest
release of each competitor. Upstream implementations can change while their
issues remain open. The historical tables retain their original methodology.

## What each comparison measures

Each issue number below identifies the report in the
[linked source index](../../dev/log/issues/286/pulls/287/research/reports.json).
Tests use synthetic credentials, including when the original report shows
a real configuration. Default options apply unless the row specifies a policy.

| Project and reports                                       | Reproduction and expected result                                                                                                                                                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| fast-redact 5, 65, 27, 52                                 | Select root and descendant authorization and first names with `**`. Combine two `*` array segments and keep last-four metadata. Preserve distinct source values in nested arrays.                                                                            |
| pinojs/redact 24, 25, 33, 36                              | Select `**.samples.*.runId` in objects and arrays. Overlapping paths on a serialized payload leave the caller's object intact. Read-only own values are sanitized. Prototype getters and symbol state stay outside JSON.                                     |
| OpenTelemetry Collector 52050, 53356, 53778, 54696, 55128 | Inspect OpenSearch and Elasticsearch JSON attributes, span links, nested maps and slices with declared paths, and base64 byte values. Mask the password parameter and retain the rest of a URL.                                                              |
| DataFog 158                                               | JSON tab and group IDs with nine and ten digits remain numbers.                                                                                                                                                                                              |
| PasteGuard 283                                            | A restoration cursor joins a split surrogate pair and never emits a lone half, including in tool-call JSON.                                                                                                                                                  |
| Veil 4, 7                                                 | Mask PEM bodies at four boundaries. A seeded username cannot shrink a wider email match.                                                                                                                                                                     |
| Presidio 1063, 1262, 2392, 2616                           | Keep uppercase headings and short biomarker codes. Preserve the space before a French name. Check Portuguese NIF and citizen card digits. Recognize labeled Italian health cards, both INPS forms, INAIL PAT and identity cards.                             |
| Phileas 76                                                | Court names, including Wisconsin Supreme Court, must survive without propagated redactions elsewhere.                                                                                                                                                        |
| Privacy Filter 11, 13                                     | Japanese birth dates in three contexts, a Western control, the Japanese topic particle and password detection across all five surname charts.                                                                                                                |
| scrubadub 5, 7                                            | Keep meeting dates and recognize a first name directly after a sign-off comma.                                                                                                                                                                               |
| redact-pii 34, 36, 39, 40, 44, 70, 71, 72                 | With public knowledge off and a caller transformation, a private IP or name becomes the requested marker. Check complete names, decimal fractions, UUIDs, phone spans, street and ZIP with a declared locality, and JSON quoting with a sensitive URL field. |
| git-secrets 194, Gitleaks 539                             | Mask Azure storage keys and GCP API keys. These tests cover offline detection of example provider formats.                                                                                                                                                   |
| Gitleaks 1052, 1073, 1728, 1833                           | Keep public assembly identifiers while masking private assignments. Exercise the caller's exact position and value exemption for reviewed sealed ciphertext. Keep adjacent plaintext protected. Include terminal percent signs in password spans.            |
| Betterleaks 107, 221, 290, 503                            | Mask the full numeric-ID GitHub installation token and both Power Automate signature URL forms. Distinguish server and mobile SDK keys. Preserve BOM and endianness in UTF-16.                                                                               |
| TruffleHog 849, 4908                                      | Detect Kubernetes Secret data and stringData, even short values, and Adobe IMS-shaped compact tokens. Keep ConfigMaps independent.                                                                                                                           |
| Titus 403, 430                                            | Detect standalone access IDs and classify AWS fallback secrets in JavaScript, Python and shell syntax.                                                                                                                                                       |
| detect-secrets 384, 458, 595, 868, 896                    | Scan eight YAML fields independently. Map a block scalar credential to the actual source line. Keep Kubernetes references and notebook images, mask adjacent passwords and scan rows with up to 1,000 spaces.                                                |
| ripsecrets 38, 118                                        | Recognize BIND quoted secrets and three Pure-FTPd whitespace password directives.                                                                                                                                                                            |
| whispers 108                                              | Treat a lowercase dollar-prefixed YAML password as literal while preserving an uppercase substitution.                                                                                                                                                       |
| Secretlint 19                                             | Rescan base64 text inside JSON and protect the original encoded value.                                                                                                                                                                                       |

The encrypted-value comparison requires the caller to recognize an approved
ciphertext. An untrusted `SealedSecret` label alone cannot establish that a
password is encrypted. The SDK and credential cases inspect spelling and
context without attempting live authentication. For deeper context, see
[recursive grammar detectors](../API.md#recursive-grammar-detectors).
