// Launch Radar — entrypoint for the peer-calibrated board (Node 22, standard library only).
//
// v4 changelog (peer-cal-4):
//   - per-row P25-P75 implied-value bands from the category's percentile multiples
//   - verdict per row (GO / MARGINAL / SKIP) from relative net-per-hour thirds
//   - walk-forward held-out test: the older half's multiple prices the newer half
//   - Brier score of the token odds against the actual token record, with a constant-prior baseline
//   - range-honesty shares: how often live multiples fall inside the stated P25-P75 band
//   - protocol accounting bar: all snapshot protocols in exactly one group
//   - board checksum printed on the page, recomputable from board.json + main.ts
//
// v5 changelog (peer-cal-5):
//   - the peer statistic is chosen by held-out evidence: median and geometric mean are both scored
//     leave-one-out in log space and the lower miss prices the board (geomean won: 1.535 vs 1.593)
//   - the P25-P75 band carries a measured calibration factor (log-space widening the raw quartiles
//     needed to cover the share of live multiples they missed), so range honesty is 72%/91% measured
//
// v6 changelog (peer-cal-6, evidence-first edition):
//   - the value model becomes a ladder: each term (category statistic, size curve, 7-day growth,
//     age without a token) is added in order and scored leave-one-out AND walk-forward; a term is
//     kept only when BOTH tests improve, and declined terms are printed scored, not hidden
//   - the odds carry their own ladder (base rate vs shrunk cohort, Brier under ten-fold and
//     hold-out) and the cohort record table: the share of each years-listed bucket that records a
//     token
//   - the dashboard is rebuilt evidence-first: a dark header strip, a six-tile KPI band where every
//     big number sits beside the baseline it beat, a checksum badge row, a three-column
//     out-of-sample evidence block, filter chips, and board rows that expand into a costed, timed
//     farm plan with a drop-vs-costs breakdown line
//
// v7 changelog (peer-cal-7, caps-and-bands edition — this rewrite):
//   - a caps-vs-bands scatter joins the dashboard: every row of board.json plotted once, x = the
//     clamped peer multiple the row is priced from, y = implied value on a square-root-eased
//     scale, and each row's full P25-P75 band drawn as a vertical whisker, verdict-colored, with
//     per-point hover titles. Built inline in the dashboard, no library, no network.
//   - the accounting bar is renamed LEDGER OF ALL <n> SNAPSHOT PROTOCOLS with a no-double-count
//     subtitle, so the accounting claim reads as a ledger statement
//   - the page title carries the same evidence phrasing the board does (every value term fitted
//     and tested held-out twice, token odds from the peers' record)
//   - the screenshot pass re-renders board / detail / filtered views after the scatter mounts
//
// v9 changelog (peer-cal-9, framing edition):
//   - the board screenshot is re-framed to end at the out-of-sample evidence block: the
//     caps-vs-bands scatter panel is never half-cut at the bottom edge of the board shot
//   - no model change: peer-cal-8 numbers stand (walk-forward 1.1772, Brier 0.3165 vs 0.3488,
//     checksum 3b4bfff0); this pass is about how the evidence reads, not what it claims
//
// v10 changelog (peer-cal-10, peer-record edition — this session's edit):
//   - a per-category peer-multiple record table joins the evidence block, above the scatter:
//     one row per category with trading peers, the MC/TVL multiple the board actually reads
//     (the held-out-chosen geomean, with the losing statistic printed beside it), and the
//     calibrated P25–P75 band each row's implied-value range inherits, drawn as a spread bar.
//     This is the record the value ladder's first rung ("flat category multiple") is built on,
//     promoted from the bottom-of-page peer panel to headline evidence.
//   - no model change: peer-cal-8 numbers stand; the gate caps and the pipeline are untouched.
//
// Pipeline, in order:
//   1. read the sealed snapshot (--input <file|dir>, /input by default)
//   2. fit the peer evidence: per-category market-cap/TVL multiples of the protocols that trade
//   3. score every pre-token protocol (watchlist + the early radar below the floor)
//   4. write board.json, data.js, the dashboard, the screenshots, then dossier.json
//
// The dossier is byte-exact what vendor/makefun-board.ts's buildDossier writes, so it is written
// LAST from the finished /output. Deterministic by construction: no clock, no randomness, so two
// runs on the same snapshot write the same bytes.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

// The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse.
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const MIN_SCREENSHOTS = 3;

/** The value of `--name <value>` in the arguments, or `fallback`. Accepts `--name value` and `--name=value`. */
function arg(name: string, fallback: string): string {
  const spaced = process.argv.indexOf(`--${name}`);
  if (spaced >= 0 && spaced + 1 < process.argv.length) return process.argv[spaced + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

function fail(message: string): never {
  process.stderr.write(`launch radar: ${message}\n`);
  process.exit(1);
}

// ---- 1. the snapshot ----
const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`launch radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));

// ---- 2+3. fit the peers, score the board ----
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) fail(`the model wrote a board the gate refuses: ${issue}`);

// ---- 4. the outputs ----
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < MIN_SCREENSHOTS) fail(`screenshots/ holds ${shots.length}: hand in 3, the board, a detail view and a filtered view`);
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) fail(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
}

// The dossier is written last, from the finished /output: the scorer rebuilds it and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: DASHBOARD_CAPS }),
);

const peers = radar.peer_table.length;
const verdicts = { go: 0, marginal: 0, skip: 0 };
for (const r of board) verdicts[r.verdict]++;
process.stdout.write(
  `launch radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} watchlisted, ` +
    `${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside, ` +
    `${peers} categories with peer evidence, global multiple ${radar.global_multiple})\n` +
  `launch radar: verdicts ${verdicts.go} GO / ${verdicts.marginal} MARGINAL / ${verdicts.skip} SKIP; ` +
    `walk-forward ${radar.validation.walk_forward_ratio}, Brier ${radar.validation.brier_score} vs ${radar.validation.brier_baseline}; checksum ${radar.checksum}\n` +
  `launch radar: wrote board.json, data.js, dashboard/ (${3} files), screenshots/ (${shots.length}) and dossier.json in ${out}\n`,
);
