# Case study for issue 286

[Issue](https://github.com/link-foundation/sensitive-data-sanitizer/issues/286) ·
[Pull request](https://github.com/link-foundation/sensitive-data-sanitizer/pull/287) ·
[Comparison by report](../../comparison/ranked-open-issues.md) ·
[Evidence and replay](../../../dev/log/issues/286/pulls/287/README.md)

## Sequence and diagnosis

1. The [issue 128 study](../issue-128/README.md) measured examples drawn from
   published test suites and product documentation. Several options, corpora
   and skipped cases made those figures unsuitable for answering a different
   question. Does the sanitizer handle the regressions users report today?
2. [PR 271](https://github.com/link-foundation/sensitive-data-sanitizer/pull/271)
   introduced composable credential, email and phone productions, links between
   productions and concepts, and repeated decoding. Release 2.3.3 at
   `c594025` still used meta-language 0.46.0. The local prefix executor
   recognized a subset of the grammar algebra. It could not run an arbitrary
   recursive grammar supplied by a consumer. The runner treated decoded strings
   as opaque encodings with a uniform depth ceiling.
3. On 2026-12-26 the ontology project released 0.22.0. On 2026-12-30 the
   language project released 3.5.1. We inspected both releases and the
   2027-01-01 universal-translator revision. The source snapshots identify the
   exact commits. All three influenced the design below.
4. On 2027-01-02 at 01:04 UTC issue 286 requested an expanded comparison and
   a grammar-based solution. At 01:50 the prepared PR commit was created.
   Its two runs at 01:51 passed with no solution code. The issue had no child
   issues or discussion. The PR had no conversation, inline review or review
   findings at intake.
5. We searched GitHub issues, retrieved examples and replies, inspected the
   attachments, ran a synthetic replay and compared the same tests on both
   revisions. The 65 tests include controls, subcases and multi-report
   regressions. The starting source failed 31. Five extra failures became
   apparent after checking token format updates, SDK keys, assembly
   references, Kubernetes maps and shell fallbacks. The initial implementation
   push at 02:21 covered 44 reports. A second review of ranked cases added
   13 reports. Two more tests exposed missing given names and Kubernetes
   reference false positives. The final comparison passed all 65.

## Requirements and evidence

| Request                                                                               | Decision and verification                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expand the competition and cover highly rated open cases in tests and docs            | Survey 40 repositories. Map 57 reproducible reports across 20 projects to [the comparison suite](../../../tests/sanitizer-ranked-issues.test.js). Archive both runs.                                                                                                                                                 |
| Parse arbitrary mixed log text with current meta-language                             | Pin 3.5.1, execute native recursive searches with captures, and scan built-in host transitions even in incomplete logs. [Mixed tests](../../../tests/sanitizer-mixed-grammar.test.js) exercise arbitrary prefixes, UTF-16 positions, escaped syntax and both engines.                                                |
| Use meta-ontology to infer the meaning of parsed text                                 | Consume the 0.22.0 catalog and kernel as a locked build dependency. Derive the shipped hierarchy, traverse parents with cycle detection and verify the exported relationships and grammar network with the kernel.                                                                                                   |
| Adopt readable Links Notation                                                         | Use the [translator's parsed rules](https://github.com/link-foundation/universal-translator/blob/e948e157e9113407e99c2aa8aca24317e142b77c/docs/api.md#rules-on-meta-nodes) as the model for grouped productions. Parse the policy with links-notation. Preserve the flat exported links for kernel interoperability. |
| Reduce hardcoding and migrate beyond regex and PEG                                    | Replace four recognition regexes and one RegExp construction in segmented credential detection. Use grammar terminals and the general native runtime with trusted semantic programs. [ESLint tests](../../../tests/grammar-policy.test.js) cover dependencies, expressions, lists, duplication and replacements.     |
| Allow repeated Markdown, JSON, JavaScript and other hosts                             | Carry a source envelope through a work list. Verify a Markdown link inside JavaScript inside JSON inside Markdown, eleven string layers, malformed hosts, custom grammars and fail-closed limits.                                                                                                                    |
| Preserve investigation data, identify causes, compare alternatives and enable tracing | Archive source metadata, rankings, workflow step logs and before and after measurements. Opt-in `mixed-grammar` diagnostics contain only encoding, depth and length.                                                                                                                                                 |
| Report upstream gaps and fix all affected paths in one PR                             | File the three reports below. Share the projection scanner across synchronous and asynchronous detectors, the credentials entry and structured value scans. Check lockfiles, startup, grammar regressions and both JSON modes.                                                                                       |

## Why the reports failed

**Detection boundaries.** A word-boundary heuristic cannot decide whether a
token is a template, a credential or part of a human name. The dollar-value
filter suppressed a literal YAML password. The surrounding grammar of
Pure-FTPd, BIND and cloud environment fallbacks was absent. Prefix-only
GitHub detection could end inside a dotted token. The new grammars require
the appropriate context or token structure and carry provider-specific IDs.
We retain the unambiguous uppercase substitution control. The lowercase
YAML case is deliberately conservative and can also mask a variable
reference. The LaunchDarkly test distinguishes a server key from the mobile
prefix.

**Names and dates.** A suffix recognizer read the end of Wisconsin as a
Slavic surname ending. The adjacent capitalized word completed a false
person match. Propagation then repeated it. We reject a judicial title
followed by Court at the recognition step. A Japanese surname expression
consumed a particle that belongs to the sentence. A following birth
production now marks that boundary. Separate label and sign-off productions
cover missing contexts. The French screenshot in Presidio 1262 shows a
span starting one character early and a dropped annotation. The replay
requires an intact space. Five charts in Privacy Filter 13 show sensitivity
to the preceding surname. We test every listed surname against the same
synthetic password. No demographic inference or model score is needed.
Portuguese recognition uses check digits, including the base-36 citizen
card version. We checked the arithmetic against
[python-stdnum](https://github.com/arthurdejong/python-stdnum/blob/master/stdnum/pt/cc.py).
The weaker Italian shapes require labels.

The repeated name examples in redact-pii 36 exposed gaps in the English
given-name gazetteer. The existing surname production already supports
mixed capitalization. The vocabulary now lives in a data file. Additional
controls check a precise caller-supplied replacement, separate phone spans,
and a declared locality alongside the built-in street and ZIP recognizers.

**Object traversal.** Matching a fixed number of path segments misses fields
behind additional objects or arrays. A greedy globstar can retry at the last
wildcard without recursively enumerating every possible partition. Restrict
it to `sensitiveFields` to avoid granting wider disclosure rights. Serialized
payloads retain their original input object. Kubernetes also needs document
scope. The existing YAML dependency supplies source ranges without expanding
aliases. Structured JSON and JSONL retain the Secret kind on each applicable
leaf before batching, so a ConfigMap in the next record cannot inherit it.
The generic credential detector also treated Helm's `existingSecret` and
an Ingress authentication annotation as actual secrets. Only bare resource
names in these specific YAML fields bypass that guess. Independent Secret
map and typed credential findings still apply. A reviewed sealed value uses
an exact exemption. Blanket exemption by field
name would expose plaintext.

**Mixed languages.** A join divides a value across source spans. Independent
literal detection loses the boundary, and decoding only once misses escaped
punctuation. We tested the upstream region API. The Markdown probe included
the closing tilde fence, and JSON and JavaScript were unsupported hosts.
[CommonMark fences](https://spec.commonmark.org/0.31.2/#fenced-code-blocks),
[punctuation escapes](https://spec.commonmark.org/0.31.2/#backslash-escapes)
and [RFC 8259 string escaping](https://www.rfc-editor.org/rfc/rfc8259#section-7)
informed the local productions. Retaining the surface scan also protects
values when an enclosing document is malformed.

The work list re-enters the same scanner on each transformation. There is
no fixed order or grammar-specific limit on host repetition. Finite inputs
still have resource limits. A root permits 128 nested views and the larger
of 4,096 decoded units or four times its length. Opaque encodings retain
their eight-layer ceiling. Oversized mixed projections and exhausted work
budgets emit `encoded-limit`. Existing codec-specific limits still apply.
Arbitrary computation belongs in trusted semantic callbacks on native grammar
captures. This permits stateful checks beyond a fixed PEG, with the ordinary
responsibility to terminate. The sanitizer never executes text supplied for
redaction. It cannot infer every possible language or evaluate dynamic
expressions. Callers can supply additional grammars through
[the detector API](../../API.md#recursive-grammar-detectors).

## Dependency choices and upstream reports

- [meta-language 286](https://github.com/link-foundation/meta-language/issues/286)
  records the synchronous loading failure. The package root initializes WASM
  with top-level await. Requiring the synchronous grammar module relative to
  the resolved package entry retains CommonJS startup. Pinning the release
  and checking startup protects against layout drift.
- [meta-language 287](https://github.com/link-foundation/meta-language/issues/287)
  gives the region probe, workaround and proposed source-range changes.
  The prefix adapter is appropriate for small, deterministic terminals on
  long records. The native `compileGrammar().findAll()` executor handles
  user grammars, references, captures and caller-selected limits.
- [meta-ontology 37](https://github.com/link-foundation/meta-ontology/issues/37)
  describes registry and install constraints. The kernel is distributed as
  a release tarball. npm 12 rejects remote dependencies under the default
  consumer policy. The [isolated importer](../../../experiments/issue-286/import-ontology.mjs)
  locks that tarball and checks each catalog edge with the WASM kernel.
  The offline runtime uses eight checked-in relations. It needs neither a
  network fetch nor an installation policy change. The graph walk visits
  each reachable parent once. Unknown concepts fail configuration.

The [grammar policy](../../../eslint-rules/grammar-policy.js) applies to
`src` and `bin`. A fingerprint permits one existing token sequence in
its original file. It catches new regex literals, constructors, common
string-based matching calls, PEG imports and collections of more than ten
literal strings. It cannot detect all dynamically constructed expressions.
Run `node experiments/issue-286/inventory.mjs` to review inventory changes.
Remove retired entries and review any generated catalog changes individually.
A global ban without a baseline would require rewriting existing public
pattern detectors and vendor compatibility rules in the same change.
