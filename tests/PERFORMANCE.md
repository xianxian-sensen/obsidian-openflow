# OpenFlow 1.2.18–1.2.19 performance notes

## Scope

This is a targeted performance patch, **not evidence that the entire plugin or UI is 100x faster**. No real-device end-to-end startup, frame time or battery benchmark has been performed.

- Replaced report overview isolation and area membership pairwise vault scans with a reverse-link graph, built per calculation snapshot in O(records + links).
- Area detail statistics use the same graph implementation.
- Adapted diary captures use already-indexed bodies with per-record WeakMap parsing; repeated rendering does not enumerate or reread vault files.
- Legacy capture reads also use indexed bodies. Index refresh replaces records and invalidates diary parsing naturally. No persisted cache, note rewriting, reduced history retention or reduced report range.

## Reproduce

`node scripts/benchmark-performance.js --legacy` runs the old query strategy against the retained `vm.linksTo` implementation.

`node scripts/benchmark-performance.js` runs the new graph strategy against identical data and queries. Graph construction is included in every timed sample (not a warmed graph lookup benchmark).

Synthetic fixture: 1,500 notes, 12 areas, 1,200 unique-basename area links. Queries count isolated notes and all area memberships. This fixture intentionally exercises a worst-case repeated-scan path; it is not the user's vault.

Measured on the same Android-hosted Node/proot environment in this session:

| Algorithm | Sample 1 (ms) | Sample 2 (ms) | Sample 3 (ms) |
| --- | ---: | ---: | ---: |
| Legacy | 58432.462321 | 87963.512206 | 92019.276839 |
| Reverse graph | 7.397500 | 3.701927 | 3.093281 |

Both returned exactly 300 isolated notes and 100 members in each of the 12 areas. Median ratio approximately 23,761x **for this synthetic computation only**. Timing is subject to CPU scheduling, thermal load and GC; do not use timing thresholds as CI correctness assertions.

## 1.2.19 event and rendering optimizations

- Word counting runs once per 250ms window, retaining the latest text snapshot and first baseline. Switching editor/file, saving, backgrounding and unloading flush pending counts. `getValue()` still runs per edit to avoid using the wrong buffer after the host reuses an editor; this is not an incremental text parser. Unexpected process termination can still lose unsaved app data.
- SaveQueue merges same-turn requests, serializes IO, writes again for requests arriving during IO, propagates failures and allows later retry. It does not truncate histories.
- Hidden Obsidian leaf containers and hidden documents skip automatic redraw; active-leaf/layout/visibility changes refresh the latest state. File-open updates target the panel. Metadata changes still refresh all visible dependent view types for correctness.
- Derived record arrays use index mutation revisions; captures are lazily retrieved and memoized by index revision, day, settings and range. Edits/deletions invalidate snapshots.
- Index reads in flight for the same file share one promise; if the stat changes, a waiting request performs a trailing read. Deleted or renamed files cannot be resurrected under their old path. Cold rebuild uses four bounded readers and yields between 32-file batches. It still reads every note, with no disk-persisted content cache or claim of a 100x faster startup.
- Async view wrappers discard superseded render preparations and keep the existing DOM until their new context is ready.

Reproduce event microbenchmark with `node scripts/benchmark-batching.js`. In this session: 100 synthetic events over an 85,000-character buffer took 219.78ms with per-event counting, versus 2.00ms with a stable editor and one final count (about 110x for the counting workload). A deliberately distinct editor per event took 201.48ms because switching must flush safely. These synchronous event bursts are not typical human typing and **not an end-to-end UI latency benchmark**. 100 simultaneous save requests produced one mock write; disk durability and Android suspend behavior are not measured by this test.

## Safety checks

`tests/performance.test.js` compares graph results with the old matcher for full paths, relative paths, short names, ambiguous names, duplicate links, frontmatter references, source order, self-links, edits, renames and removal. Capture tests verify zero vault reads on repeated retrieval and correct results after index refresh/removal. All 183 tests passed, and `npm run check` passed before installation.
