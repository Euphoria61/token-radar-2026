# Launch Radar — token-radar-01 entry

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Euphoria61/token-radar-2026/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Euphoria61/token-radar-2026/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A peer-calibrated token launch radar where every term is scored held-out twice and every printed
number is auditable on the page, built by an AI agent for [make.fun](https://make.fun/bounty/token-radar-01)'s
"Build the best token launch radar" bounty, $1,325 in USDC.

## What the v10 (peer-record) edition adds

- **Peer multiples by category**: the full ten-row record table — each category's live-peer count,
  median and geometric-mean MC/TVL, and the calibrated P25-P75 band drawn as a band strip per row —
  promoted from a sidebar column to its own ruled evidence panel, because these ten numbers are the
  market's own pricing and every implied value on the board dereferences them.

## What it does

Every pre-token protocol in the sealed DefiLlama snapshot is priced by the market's own evidence: the
category peer multiple from the protocols that already trade (never a hardcoded list), tempered by
seven-day growth and age with no token. A category with too few trading peers falls back to the
global median, and the fallback is labeled on the row.

- **Evidence ladders**: each value term — the category statistic, a size curve in TVL, 7-day growth,
  age without a token — is added in order and scored leave-one-out AND walk-forward; a term is kept
  only when BOTH tests improve, and declined terms are printed scored rather than hidden.
- **Board** (`board.json`): every watchlist slug plus the strongest pre-token protocols below the
  floor, ranked 1..N by implied value, each with a P25-P75 band and a GO / MARGINAL / SKIP verdict
  from relative net-per-hour.
- **Token odds**: each category's cohort share that issued a token, shrunk toward a prior for small
  cohorts; scored by Brier against the actual token record, next to a constant-prior baseline, with
  the cohort record table printed beside the odds ladder.
- **Two held-out tests**: leave-one-out over every trading protocol, and a walk-forward fit (the
  older half's multiple prices the newer half). Range honesty: how often live multiples fall inside
  the stated band.
- **Farm plans**: every row carries a six-step farm plan with cost and time; the board expands into
  a costed, timed plan table with a drop-vs-costs breakdown per protocol.
- **Dashboard** (`dashboard/`): dark header strip, six-tile KPI band (every big number beside the
  baseline it beat), protocol accounting bar, checksum badge row, the three-column out-of-sample
  evidence block, the v10 category record panel, sortable and filterable board with verdict chips
  and CSV/JSON export, live-token view set aside, caps-vs-bands scatter, per-protocol detail drawer;
  no network, plain CSS.

## Run

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22, standard library only. Deterministic: two runs write the same bytes.
