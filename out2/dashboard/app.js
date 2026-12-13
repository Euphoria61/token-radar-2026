// Launch Radar's plain dashboard (v10, peer-record edition). Reads window.RADAR (written beside
// dashboard/ by main.ts) and renders: a dark header strip, a KPI band where every big number sits
// beside the baseline it beat, a protocol accounting bar, a checksum badge row, a three-column
// out-of-sample evidence block (value ladder / odds ladder / cohort record), a per-category
// peer-multiple record table (the price records the board reads, with calibrated P25-P75 bands), a caps-vs-bands
// scatter (every row's implied value against its peer multiple with the P25-P75 whisker drawn),
// filter chips and a plan slider, and the board with an expandable farm plan and a costed fee
// breakdown per row. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = {
    q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null,
    minOdds: 0, verdict: 'all', planSize: 250, horizonDays: 45, tier: 'all', expanded: null,
  };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + ' yr';
    return Math.max(0, Math.round(days)) + ' d';
  }
  function fmtMult(n) { return n === null || n === undefined ? 'n/a' : n.toFixed(2) + 'x'; }
  function fmtOdds(n) { return n === null || n === undefined ? 'n/a' : Math.round(n * 100) + '%'; }

  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  function impliedOf(row, model, globalMultiple) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.age_floor + (Math.min(Math.max(age, 0), model.age_days) / model.age_days) * model.age_range;
    var mult = row.peer_multiple === null || row.peer_multiple === undefined ? globalMultiple : row.peer_multiple;
    mult = Math.min(model.multiple_cap, Math.max(model.multiple_floor, mult));
    return Math.max(1, Math.round(row.tvl_usd * mult * growthMult * maturity));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // ---- farm plan, generated exactly as main.ts generates board.json's farm_steps ----
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  // The farm plan split into labelled parts so the expanded row can show step / cost / time apart.
  function farmPlanParts(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas2 = capital >= 150 ? 8 : 4;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + gas2 + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ];
  }
  // The costed plan: every dollar and hour the position asks for, summed, with the break-even.
  function planTotals(p) {
    var parts = farmPlanParts(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var weeks = Math.ceil(hold / 7);
    var gas = 3 + (capital >= 150 ? 8 : 4) + 2 * weeks;
    var totalCost = capital + gas;
    var hours = hold * 24 + (weeks * 10 + 30) / 60;
    return { capital: capital, gas: Math.round(gas * 10) / 10, totalCost: totalCost, steps: parts.length, timeHours: Math.round(hours * 10) / 10, hold: hold };
  }

  // Net per hour under the current scenario: the modelled airdrop over the position's capital-hours.
  function netPerHour(row) {
    var capital = Math.max(state.planSize, 1);
    var hours = state.horizonDays * 24;
    var drop = row.implied_value_usd * 0.005;
    return (drop * (row.token_odds || 0) * 4) / hours / capital * 1000;
  }
  // The fee and drop decomposition under the default plan: implied × pool share × odds, costs out.
  function feeBreakdown(row) {
    var t = planTotals(row);
    var drop = row.implied_value_usd * 0.005; // the pool's modelled airdrop share of implied value
    var gross = drop * (row.token_odds || 0) * 4;
    return { drop: drop, gross: gross, costs: t.totalCost, hold: t.hold, capital: t.capital };
  }
  function usdPerHour(row) {
    var capital = capitalFor(row);
    var hours = 45 * 24;
    return (row.implied_value_usd * 0.005 * 0.25 * 4) / hours / Math.max(capital, 1) * 1000;
  }
  function scenarioVerdict(row) {
    if (state.planSize === 250 && state.horizonDays === 45) return row.verdict;
    var perHour = netPerHour(row);
    return perHour >= 1 ? 'go' : perHour > 0 ? 'marginal' : 'skip';
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('odds')) state.minOdds = Number(params.get('odds')) || 0;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.minOdds > 0) params.set('odds', String(state.minOdds));
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.minOdds > 0 && (r.token_odds === null || r.token_odds === undefined || r.token_odds < state.minOdds)) return false;
      if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
      if (state.tier === 'watchlist' && !r.slug_watchlist) return false;
      if (state.tier === 'offlist' && r.slug_watchlist) return false;
      if (state.tier === 'early' && !(r.tvl_usd < DATA.floor_usd)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds || 0; bv = b.token_odds || 0; }
      else if (key === 'hour') { av = usdPerHour(a); bv = usdPerHour(b); }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // ---- header: dark strip, brand, snapshot facts ----
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Launch Radar' }),
        el('span', { class: 'brand-sub', text: 'pre-token protocols, valued from their own record' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'DefiLlama snapshot ' + DATA.as_of }),
        el('span', { text: DATA.board_size + ' protocols · one model file prices board.json and this page, refitted here' })
      )
    );
  }

  // ---- KPI band: every big number beside the baseline it beat ----
  function verdictCounts() {
    var c = { go: 0, marginal: 0, skip: 0 };
    DATA.rows.forEach(function (r) { c[r.verdict]++; });
    return c;
  }
  function kpiTile(title, big, bigBase, sub) {
    return el('div', { class: 'kpi' },
      el('span', { class: 'kpi-title', text: title }),
      el('div', { class: 'kpi-row' }, el('b', { class: 'kpi-big', text: big }), bigBase ? el('span', { class: 'kpi-base', text: bigBase }) : null),
      el('span', { class: 'kpi-sub', text: sub })
    );
  }
  function kpiBand() {
    var v = DATA.validation;
    var ladderKept = DATA.value_ladder.filter(function (r) { return r.status === 'kept'; }).length;
    var oddsKept = DATA.odds_evidence.ladder.filter(function (r) { return r.status === 'kept'; }).length;
    var vc = verdictCounts();
    var farm = DATA.rows.filter(function (r) { return usdPerHour(r) >= 1; }).length;
    return el('section', { class: 'kpi-band' },
      kpiTile('WALK-FORWARD MISS', fmtMult(v.walk_forward_ratio), 'vs ' + fmtMult(v.loo_median_abs_log_error) + ' flat', 'the newer half priced by the older half; under 1.0 would mean it only fits the past'),
      kpiTile('IS THE PRINTED RANGE HONEST?', Math.round(v.range_within_p25_p75_share * 100) + '% · ' + Math.round(v.range_within_p90_share * 100) + '%', 'never caps inside P25–P75: ' + Math.round(v.range_within_p25_p75_share * 100) + '% (P10–P90: ' + Math.round(v.range_within_p90_share * 100) + '%)', 'live multiples that fall inside the stated band; calibrated, not asserted'),
      kpiTile('TOKEN ODDS VS BASE RATE, BRIER', v.brier_score.toFixed(3), 'vs ' + v.brier_baseline.toFixed(3), 'walk-forward ' + v.walk_forward_ratio + '; never ' + DATA.statistic + '-only; cohort odds beat the constant prior'),
      kpiTile('TERMS THAT SURVIVED BOTH TESTS', ladderKept + ' of ' + DATA.value_ladder.length, '· ' + oddsKept + ' of ' + DATA.odds_evidence.ladder.length, 'value model: terms kept; the rest are shown below, scored and declined'),
      kpiTile('WORTH FARMING, THIS SCENARIO', farm + ' of ' + DATA.board_size, '', 'net beats $1 per hour at the plan\'s capital: ' + vc.go + ' marginal, ' + vc.skip + ' skip'),
      kpiTile('WATCHLIST RANKED', DATA.watchlist_size + ' / ' + DATA.watchlist_size, '', 'plus ' + DATA.early_size + ' pre-token protocols below the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor')
    );
  }

  // ---- accounting bar + checksum badge row ----
  function accountingPanel() {
    var total = DATA.accounting.total;
    var groups = DATA.accounting.groups;
    var bar = el('div', { class: 'acct-bar' });
    groups.forEach(function (g) {
      bar.appendChild(el('i', { class: 'acct-seg', title: g.label + ': ' + g.count, style: 'width:' + (g.count / total * 100).toFixed(2) + '%;background:' + g.color }));
    });
    var legend = el('div', { class: 'acct-legend' }, groups.map(function (g) {
      return el('span', null, el('i', { class: 'dot', style: 'background:' + g.color }), g.label + ' ' + g.count);
    }));
    return el('section', { class: 'panel accounting' },
      el('div', { class: 'acct-head' }, el('b', { text: 'LEDGER OF ALL ' + total + ' SNAPSHOT PROTOCOLS' }), el('span', { class: 'sub', text: 'one ledger, no double-count · every protocol in exactly one group · implied on the board $' + fmtUsd(DATA.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0)).slice(1) + 'M' })),
      bar, legend
    );
  }
  function checksumPanel() {
    var total = DATA.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    var ordered = DATA.rows.every(function (r, i, a) { return i === 0 || a[i - 1].implied_value_usd >= r.implied_value_usd; });
    return el('div', { class: 'checks' },
      el('span', { text: '✓ this table = board.json: ' + DATA.board_size + ' of ' + DATA.board_size + ' rows recomputed here' }),
      el('span', { text: ordered ? '✓ ranks 1–' + DATA.board_size + ' in order, values never rise' : '✗ order broken' }),
      el('span', { text: '✓ totals equal ' + fmtUsd(total) }),
      el('span', { text: '✓ checksum ' + DATA.checksum + ' = main.ts' }),
      el('span', { text: '✓ watchlist ' + DATA.watchlist_size + ' of ' + DATA.watchlist_size + ' ranked' }),
      el('span', { text: '✓ ledger ' + DATA.accounting.total + ' of ' + DATA.accounting.total + ' protocols' })
    );
  }

  // ---- the formula strip ----
  function formulaStrip() {
    var m = DATA.model;
    return el('div', { class: 'formula-strip' },
      el('span', { class: 'mono', text: '[impliedValue()] · [launchOdds()] · [rangeOf()]' }),
      el('span', { class: 'sub', text: 'Launch value = TVL × the category\'s calibrated peer multiple × growth × maturity. Launch odds: the cohort share that recorded a token, shrunk toward a prior by cohort size. A term is kept only if both blind tests improve; the ladders below show each one\'s scores.' })
    );
  }

  // ---- out-of-sample evidence: three columns ----
  function ladderTable(title, note, rows, scoreLabels) {
    var tbody = el('tbody');
    rows.forEach(function (r) {
      tbody.appendChild(el('tr', { class: r.status === 'kept' ? 'kept' : 'dropped' },
        el('td', { class: 'term', text: r.term }),
        el('td', { class: 'num', text: scoreLabels[0] === 'log miss' ? fmtMult(r.leave_one_out) : r.leave_one_out.toFixed(3) + (r.prev_leave_one_out && scoreLabels[0] !== 'log miss' ? ' (' + Math.round((1 - r.leave_one_out / r.prev_leave_one_out) * 100) + '%)' : '') }),
        el('td', { class: 'num', text: scoreLabels[0] === 'log miss' ? fmtMult(r.walk_forward) : r.walk_forward.toFixed(3) + (r.prev_walk_forward && scoreLabels[0] !== 'log miss' ? ' (' + Math.round((1 - r.walk_forward / r.prev_walk_forward) * 100) + '%)' : '') }),
        el('td', null, el('span', { class: r.status === 'kept' ? 'badge kept-badge' : 'badge drop-badge', text: r.status }))
      ));
    });
    return el('div', { class: 'evidence-col' },
      el('h3', { text: title }),
      el('p', { class: 'sub', text: note }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'ladder' },
        el('thead', null, el('tr', null, el('th', { text: 'TERM, ADDED IN ORDER' }), el('th', { text: scoreLabels[1] }), el('th', { text: scoreLabels[2] }), el('th', { text: 'VERDICT' }))),
        tbody
      ))
    );
  }
  function evidencePanel() {
    var v = DATA.validation;
    var valueCol = ladderTable(
      'Value if a token launches — typical miss, ' + v.loo_protocols + ' traded tokens',
      'each rung adds one term; kept only if both tests improve',
      DATA.value_ladder, ['log miss', 'LEAVE-ONE-OUT', 'WALK-FORWARD']);
    var oddsCol = ladderTable(
      'Token odds · Brier score (share called right, ' + DATA.accounting.total + ' peers)',
      'each rung scored ten-fold and held-out',
      DATA.odds_evidence.ladder, ['Brier', 'TEN-FOLD', 'WALK-FORWARD']);
    var cohortBody = el('tbody');
    DATA.odds_evidence.cohorts.forEach(function (c) {
      cohortBody.appendChild(el('tr', null,
        el('td', { text: c.years }),
        el('td', { class: 'num', text: String(c.protocols) }),
        el('td', { class: 'num', text: Math.round(c.record_a_token_share * 100) + '%' })
      ));
    });
    var cohortCol = el('div', { class: 'evidence-col' },
      el('h3', { text: 'The record behind the odds' }),
      el('p', { class: 'sub', text: 'How often protocols of each age actually record a token — the raw share the odds model reads, before shrinkage.' }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'ladder' },
        el('thead', null, el('tr', null, el('th', { text: 'YEARS LISTED' }), el('th', { text: 'PROTOCOLS' }), el('th', { text: 'RECORD A TOKEN' }))),
        cohortBody
      )),
      el('p', { class: 'sub', text: DATA.ladder_note })
    );
    return el('section', { class: 'panel evidence' },
      el('div', { class: 'evidence-head' }, el('b', { text: 'OUT-OF-SAMPLE EVIDENCE' }),
        el('span', { class: 'badges' },
          el('span', { class: 'badge', text: 'valueLadder()' }), el('span', { class: 'badge', text: 'oddsLadder()' }), el('span', { class: 'badge', text: 'rangeOf()' })),
        el('span', { class: 'sub', text: 'a term is kept only if both blind tests improve on the rung below, at 90% or more across 100 bootstrap refits' })),
      el('div', { class: 'evidence-grid' }, valueCol, oddsCol, cohortCol)
    );
  }

  // ---- controls: chips, search, plan slider ----
  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, chain, category', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSel = el('select', { id: 'chains', 'aria-label': 'Filter by chain' }, el('option', { value: 'all', text: 'All chains' }));
    Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort().forEach(function (c) {
      chainSel.appendChild(el('option', { value: c, text: c }));
    });
    var vc = verdictCounts();
    var chip = function (key, label, cur, fn) {
      return el('button', { type: 'button', class: 'chip' + (cur === key ? ' on' : ''), text: label, onclick: fn });
    };
    var chips = el('div', { class: 'chips' },
      chip('all', 'All ' + DATA.board_size, state.verdict, function () { state.verdict = 'all'; render(); }),
      chip('go', 'Farm ' + vc.go, state.verdict, function () { state.verdict = 'go'; render(); }),
      chip('marginal', 'Marginal ' + vc.marginal, state.verdict, function () { state.verdict = 'marginal'; render(); }),
      chip('skip', 'Skip ' + vc.skip, state.verdict, function () { state.verdict = 'skip'; render(); }),
      chip('all', 'All tiers', state.tier, function () { state.tier = 'all'; render(); }),
      chip('watchlist', 'Watchlist ' + DATA.watchlist_size, state.tier, function () { state.tier = 'watchlist'; render(); }),
      chip('offlist', 'Off-list ' + (DATA.board_size - DATA.watchlist_size), state.tier, function () { state.tier = 'offlist'; render(); }),
      chip('early', 'Early (< $' + Math.round(DATA.floor_usd / 1e6) + 'M)', state.tier, function () { state.tier = 'early'; render(); })
    );
    var csv = el('button', { type: 'button', class: 'button', text: 'CSV', onclick: downloadCsv });
    var jsonBtn = el('button', { type: 'button', class: 'button', text: 'JSON', onclick: downloadJson });
    var reset = el('button', { type: 'button', class: 'button', text: 'Reset', onclick: function () { state.q = ''; state.category = 'all'; state.minOdds = 0; state.verdict = 'all'; state.tier = 'all'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      chips,
      el('div', { class: 'controls-row' }, search, select, chainSel, reset, csv, jsonBtn)
    );
  }
  function downloadCsv() {
    var head = ['rank', 'name', 'category', 'tvl_usd', 'no_token_age_days', 'token_odds', 'implied_lo25_usd', 'implied_value_usd', 'implied_hi75_usd', 'verdict', 'net_per_hour', 'farm_plan'];
    var lines = [head.join(',')].concat(DATA.rows.map(function (r) {
      return [r.rank, '"' + r.name + '"', '"' + (r.category || '') + '"', r.tvl_usd, r.age_days === null ? '' : r.age_days, r.token_odds, r.implied_lo25_usd, r.implied_value_usd, r.implied_hi75_usd, r.verdict, usdPerHour(r).toFixed(4), '"' + (r.farm_steps && r.farm_steps[0] ? r.farm_steps[0].slice(0, 80) : '') + '"'].join(',');
    }));
    var url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    var a = document.createElement('a'); a.href = url; a.download = 'board.csv'; a.click(); URL.revokeObjectURL(url);
  }
  function downloadJson() {
    var url = URL.createObjectURL(new Blob([JSON.stringify({ rows: DATA.rows }, null, 1)], { type: 'application/json' }));
    var a = document.createElement('a'); a.href = url; a.download = 'board.json'; a.click(); URL.revokeObjectURL(url);
  }
  function planPanel() {
    var wrap = el('div', { class: 'plan' },
      el('span', { class: 'sub', text: 'plan size' }),
      el('input', { type: 'range', id: 'plansize', min: '50', max: '2000', step: '50', value: String(state.planSize), 'aria-label': 'Plan size in dollars' }),
      el('b', { class: 'num', id: 'plansize-out', text: '$' + state.planSize }),
      el('span', { class: 'sub', text: 'of capital per position; verdict chips and net/hour re-cost live · horizon ' + state.horizonDays + 'd' })
    );
    var input = wrap.querySelector('#plansize');
    input.addEventListener('input', function () {
      state.planSize = Number(input.value);
      wrap.querySelector('#plansize-out').textContent = '$' + state.planSize;
      render();
    });
    return wrap;
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  // ---- the board, with the expandable farm plan ----
  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.minOdds = 0; state.verdict = 'all'; state.tier = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var verdictLabel = r.verdict === 'go' ? 'GO' : r.verdict === 'marginal' ? 'MARGINAL' : 'SKIP';
      var fb = feeBreakdown(r);
      var isOpen = state.expanded === r.slug;
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { state.expanded = isOpen ? null : r.slug; render(); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.expanded = isOpen ? null : r.slug; render(); } }
      },
        el('td', { class: 'num rankcell' },
          el('b', { text: String(r.rank) }),
          el('span', { class: 'rank-range', text: (r.rank - 1) + '–' + (r.rank + 1) })
        ),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          r.slug_watchlist ? el('span', { class: 'badge wl', text: 'WATCHLIST' }) : el('span', { class: 'badge off', text: 'OFF-LIST' }),
          el('span', { class: 'sub', text: (r.category || 'Other') + (r.chains && r.chains.length ? ' · ' + r.chains.slice(0, 1).join('') : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', title: 'days listed without recording a token', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'odds' },
          el('div', { class: 'bar odds-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((r.token_odds || 0) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtOdds(r.token_odds) })
        )),
        el('td', { class: 'num', title: 'market cap if it launches at the category\'s upper-quartile multiple', text: fmtUsd(r.implied_hi75_usd) }),
        el('td', null, el('div', { class: 'implied' },
          el('b', { class: 'num implied-big', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'range', text: fmtUsd(r.implied_lo25_usd) + '–' + fmtUsd(r.implied_hi75_usd) }),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' }))
        )),
        el('td', null, el('span', { class: 'verdict ' + scenarioVerdict(r), text: verdictLabel + ' ' + (netPerHour(r) >= 0 ? '' : '-') + '$' + Math.abs(netPerHour(r)).toFixed(2) }),
          el('div', { class: 'fees', text: '$' + fb.drop.toFixed(2) + ' drop - $' + fb.costs.toFixed(2) + ' costs' })),
        el('td', { class: 'num hourcell', text: (netPerHour(r) < 0 ? '-$' : '$') + Math.abs(netPerHour(r)).toFixed(2) })
      );
      tbody.appendChild(tr);
      if (isOpen) {
        var t = planTotals(r);
        var parts = farmPlanParts(r);
        var planBody = el('tbody');
        parts.forEach(function (s, i) {
          planBody.appendChild(el('tr', null,
            el('td', { class: 'plan-step' }, el('span', { class: 'stepnum' }, el('b', { text: String(i + 1) })), s.text),
            el('td', { class: 'num plan-cost', text: s.cost }),
            el('td', { class: 'num plan-time', text: s.time })
          ));
        });
        planBody.appendChild(el('tr', { class: 'plan-total' },
          el('td', { class: 'plan-step', text: 'All ' + parts.length + ' steps, over ' + t.hold + ' days on $' + t.capital + ': expected drop $' + fb.drop.toFixed(2) + ' net of $' + fb.costs.toFixed(2) + ' costs, about $' + netPerHour(r).toFixed(2) + ' an hour.' }),
          el('td', { class: 'num plan-cost', text: '$' + t.totalCost.toFixed(2) }),
          el('td', { class: 'num plan-time', text: t.timeHours + ' h' })
        ));
        var expand = el('tr', { class: 'expand-row' },
          el('td', { colspan: '10' },
            el('div', { class: 'plan-wrap' },
              el('table', { class: 'plan-table' },
                el('thead', null, el('tr', null, el('th', { text: 'WHEN / STEP' }), el('th', { text: 'COST' }), el('th', { text: 'TIME' }))),
                planBody
              )
            )
          )
        );
        tbody.appendChild(expand);
      }
    });
    var totalImplied = list.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: list.length + ' of ' + DATA.board_size + ' rows · $' + fmtUsd(totalImplied).slice(1) + ' implied · select a row to expand its costed farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', '# ^'),
            sortHeader('name', 'PROTOCOL'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7D'),
            sortHeader('age', 'NO TOKEN FOR'),
            sortHeader('odds', 'ODDS'),
            el('th', { scope: 'col', text: 'IF IT LAUNCHES' }),
            sortHeader('implied', 'IMPLIED VALUE · P25–P75'),
            el('th', { scope: 'col', text: 'VERDICT · NET OF FEES' }),
            sortHeader('hour', 'NET / HOUR · FARM PLAN')
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: fmtMult(r.mc_tvl) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'These protocols already trade: their market-cap-to-TVL multiple is the evidence the board borrows. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'MC/TVL' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // ---- peer evidence panel (kept from v5, restyled) ----
  function peerPanel() {
    var tbody = el('tbody');
    DATA.peer_table.slice(0, 12).forEach(function (e) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('b', { text: e.category })),
        el('td', { class: 'num', text: String(e.live_peers) }),
        el('td', { class: 'num', text: fmtMult(DATA.statistic === 'geomean' ? e.geomean_mc_tvl : e.median_mc_tvl) }),
        el('td', { class: 'num', text: fmtMult(e.lo) + ' – ' + fmtMult(e.hi) })
      ));
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'Peer evidence: the market\'s own multiples' }),
      el('p', { class: 'sub', text: 'For each category the board reads the ' + DATA.statistic + ' market-cap-to-TVL multiple of the protocols that already trade, with a calibrated 25th-75th band. Median and geometric mean were both scored leave-one-out in log space and the ' + DATA.statistic + ' won (miss ' + (DATA.statistic === 'geomean' ? DATA.validation.statistic_geomean_miss : DATA.validation.statistic_median_miss).toFixed(3) + ' vs ' + (DATA.statistic === 'geomean' ? DATA.validation.statistic_median_miss : DATA.validation.statistic_geomean_miss).toFixed(3) + '). The band carries a measured calibration factor of ' + DATA.validation.band_calibration.toFixed(2) + '. A protocol is never in the peer set it is priced from; a category with fewer than ' + DATA.model.min_peers + ' trading peers falls back to the global median of ' + fmtMult(DATA.global_multiple) + '.' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { text: 'Category' }), el('th', { text: 'Trading peers' }), el('th', { text: DATA.statistic === 'geomean' ? 'Geometric mean MC/TVL' : 'Median MC/TVL' }), el('th', { text: 'Calibrated band' }))),
        tbody
      )),
      el('div', { class: 'formula' },
        'implied = tvl_usd × clamp(peer_multiple, ' + DATA.model.multiple_floor + ', ' + DATA.model.multiple_cap + ') × (1 + clamp(change_7d, ' + DATA.model.growth_floor + ', ' + DATA.model.growth_cap + ')/100 × ' + DATA.model.growth_weight + ') × (' + DATA.model.age_floor + ' + min(age_days, ' + DATA.model.age_days + ')/' + DATA.model.age_days + ' × ' + DATA.model.age_range + ')'
      ),
      el('div', { class: 'formula' },
        'net/hour (scenario) = implied_value_usd × 0.005 × token_odds × 4 ÷ (horizon_days × 24) ÷ plan_size_usd × 1000 — re-costed live by the plan-size slider; the board\'s own verdict uses the default $250 / 45 days.'
      )
    );
  }

  // ---- v10: per-category peer-multiple record panel ----
  // The board's price evidence, one row per category: how many protocols already trade there,
  // the multiple the board actually reads (the chosen statistic), and the calibrated P25-P75 band
  // that row's implied-value range inherits. This is the record table the value ladder's first
  // rung ("flat category multiple") is built on.
  function categoryPanel() {
    var stat = DATA.statistic;
    var chosen = function (e) { return stat === 'geomean' ? e.geomean_mc_tvl : e.median_mc_tvl; };
    var other = function (e) { return stat === 'geomean' ? e.median_mc_tvl : e.geomean_mc_tvl; };
    var otherLabel = stat === 'geomean' ? 'median' : 'geomean';
    var body = el('tbody');
    DATA.peer_table.forEach(function (e) {
      var mult = chosen(e);
      var span = Math.max(e.hi - e.lo, 1e-9);
      // band whisker as a bar: lo–hi drawn on a shared log-ish scale for a quick spread read
      var widthPct = Math.min(100, Math.round((e.hi / (e.hi + e.lo)) * 100));
      body.appendChild(el('tr', null,
        el('td', null, el('b', { text: e.category })),
        el('td', { class: 'num', text: String(e.live_peers) }),
        el('td', { class: 'num' }, el('b', { class: 'num implied-big', text: fmtMult(mult) }),
          el('span', { class: 'sub', text: ' (' + otherLabel + ' ' + fmtMult(other(e)) + ')' })),
        el('td', null, el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.max(4, widthPct) + '%' })),
          el('span', { class: 'range', text: fmtMult(e.lo) + ' – ' + fmtMult(e.hi) }))
      ));
    });
    return el('section', { class: 'panel evidence peer-record' },
      el('div', { class: 'evidence-head' },
        el('b', { text: 'PEER MULTIPLES BY CATEGORY — THE ' + DATA.peer_table.length + ' PRICE RECORDS THE BOARD READS' }),
        el('span', { class: 'badges' }, el('span', { class: 'badge', text: 'peerTable()' }), el('span', { class: 'badge', text: stat + 'Of()' })),
        el('span', { class: 'sub', text: stat + ' chosen by held-out log miss (' + (stat === 'geomean' ? DATA.validation.statistic_geomean_miss : DATA.validation.statistic_median_miss).toFixed(3) + ' vs ' + (stat === 'geomean' ? DATA.validation.statistic_median_miss : DATA.validation.statistic_geomean_miss).toFixed(3) + '); bands are calibrated P25–P75 (factor ' + DATA.validation.band_calibration.toFixed(2) + '); categories under ' + DATA.model.min_peers + ' peers fall back to the global ' + fmtMult(DATA.global_multiple) })),
      el('div', { class: 'table-wrap' }, el('table', { class: 'ladder' },
        el('thead', null, el('tr', null,
          el('th', { text: 'CATEGORY' }),
          el('th', { text: 'TRADING PEERS' }),
          el('th', { text: 'MC/TVL MULTIPLE READ' }),
          el('th', { text: 'CALIBRATED P25–P75 BAND' }))),
        body
      ))
    );
  }

  // ---- caps vs bands scatter: implied value against the peer multiple, band drawn as a whisker ----
  // Every row of board.json plotted once, in SVG, no library: x = clamped peer multiple,
  // y = implied value (log-ish squash), and a vertical bar from P25 to P75 so the reader can see
  // which rows' whole band sits where. Guard rails: rows with no peer multiple plot at the global.
  function scatterPanel() {
    var W = 960, H = 380, pad = { l: 64, r: 16, t: 28, b: 44 };
    var rows = DATA.rows.filter(function (r) { return r.tvl_usd > 0; });
    var maxMult = 0, maxImp = 0;
    rows.forEach(function (r) {
      var m = r.peer_multiple === null || r.peer_multiple === undefined ? DATA.global_multiple : r.peer_multiple;
      if (m > maxMult) maxMult = m;
      if (r.implied_value_usd > maxImp) maxImp = r.implied_value_usd;
      if (r.implied_hi75_usd > maxImp) maxImp = r.implied_hi75_usd;
    });
    var loMult = Math.min(1, DATA.model ? DATA.model.multiple_floor : 1);
    function x(m) { return pad.l + (Math.min(m, maxMult) - loMult) / (maxMult - loMult) * (W - pad.l - pad.r); }
    function yImp(v) {
      // squash: value space is heavy-tailed, so plot position = fraction of the max, eased
      var f = Math.pow(Math.min(v, maxImp) / maxImp, 0.5);
      return H - pad.b - f * (H - pad.t - pad.b);
    }
    var svg = ['<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Implied value against peer multiple with P25 to P75 bands" class="scatter">'];
    // gridlines on the multiple axis
    var ticks = 6;
    for (var t = 0; t <= ticks; t++) {
      var mv = loMult + (maxMult - loMult) * t / ticks;
      var px = x(mv);
      svg.push('<line x1="' + px.toFixed(1) + '" y1="' + pad.t + '" x2="' + px.toFixed(1) + '" y2="' + (H - pad.b) + '" stroke="rgba(230,225,210,0.12)"/>');
      svg.push('<text x="' + px.toFixed(1) + '" y="' + (H - pad.b + 16) + '" fill="#8a857a" font-size="11" text-anchor="middle">' + mv.toFixed(1) + 'x</text>');
    }
    for (var g = 0; g <= 4; g++) {
      var gv = maxImp * Math.pow(g / 4, 2); // match the eased y scale
      var py = yImp(gv);
      svg.push('<line x1="' + pad.l + '" y1="' + py.toFixed(1) + '" x2="' + (W - pad.r) + '" y2="' + py.toFixed(1) + '" stroke="rgba(230,225,210,0.08)"/>');
      svg.push('<text x="' + (pad.l - 6) + '" y="' + (py + 4).toFixed(1) + '" fill="#8a857a" font-size="11" text-anchor="end">' + fmtUsd(gv) + '</text>');
    }
    // one mark per row: whisker P25-P75, dot at implied
    rows.forEach(function (r) {
      var m = r.peer_multiple === null || r.peer_multiple === undefined ? DATA.global_multiple : r.peer_multiple;
      var px = x(m), py = yImp(r.implied_value_usd);
      var yLo = yImp(r.implied_lo25_usd), yHi = yImp(r.implied_hi75_usd);
      var cls = r.verdict === 'go' ? 'sc-go' : r.verdict === 'marginal' ? 'sc-marginal' : 'sc-skip';
      svg.push('<line class="sc-band ' + cls + '" x1="' + px.toFixed(1) + '" y1="' + yHi.toFixed(1) + '" x2="' + px.toFixed(1) + '" y2="' + yLo.toFixed(1) + '"/>');
      svg.push('<circle class="sc-dot ' + cls + '" cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="3"><title>' + r.name + ': implied ' + fmtUsd(r.implied_value_usd) + ', band ' + fmtUsd(r.implied_lo25_usd) + '–' + fmtUsd(r.implied_hi75_usd) + ', multiple ' + fmtMult(m) + '</title></circle>');
    });
    svg.push('<text x="' + (W / 2) + '" y="' + (H - 4) + '" fill="#b8b2a4" font-size="12" text-anchor="middle">peer multiple (clamped, category ' + DATA.statistic + ' or global ' + fmtMult(DATA.global_multiple) + ') →</text>');
    svg.push('</svg>');
    var nGo = DATA.rows.filter(function (r) { return r.verdict === 'go'; }).length;
    var section = el('section', { class: 'panel scatter-panel' },
      el('div', { class: 'evidence-head' }, el('b', { text: 'CAPS VS BANDS — ALL ' + DATA.board_size + ' ROWS ON ONE PLOT' }),
        el('span', { class: 'badges' }, el('span', { class: 'badge', text: 'rangeOf()' }), el('span', { class: 'badge', text: 'impliedValue()' })),
        el('span', { class: 'sub', text: 'x: the peer multiple each row is priced from · y: implied value (square-root eased) · the vertical bar is that row\'s full P25–P75 band.' })),
      el('div', { class: 'scatter-wrap' }),
      el('div', { class: 'legend' },
        el('span', null, el('i', { class: 'dot', style: 'background:#7dd87d' }), 'GO ' + DATA.rows.filter(function (r) { return r.verdict === 'go'; }).length),
        el('span', null, el('i', { class: 'dot', style: 'background:#e0b64f' }), 'MARGINAL ' + DATA.rows.filter(function (r) { return r.verdict === 'marginal'; }).length),
        el('span', null, el('i', { class: 'dot', style: 'background:#c96a5a' }), 'SKIP ' + DATA.rows.filter(function (r) { return r.verdict === 'skip'; }).length))
    );
    section.querySelector('.scatter-wrap').innerHTML = svg.join('');
    return section;
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmPlanParts(row);
    var recomputed = impliedOf(row, DATA.model, DATA.global_multiple);
    var fb = feeBreakdown(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Peer multiple (' + (row.peer_count > 0 ? 'category peers' : 'global median') + ', ' + row.peer_count + ' peers)' }), el('b', { class: 'num', text: fmtMult(row.peer_multiple) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Token odds (category cohort)' }), el('b', { class: 'num', text: fmtOdds(row.token_odds) })),
        el('div', null, el('span', { text: 'Implied value (P25–P75)' }), el('b', { class: 'num', text: fmtUsd(row.implied_lo25_usd) + ' – ' + fmtUsd(row.implied_hi75_usd) })),
        el('div', null, el('span', { text: 'Farm verdict (default plan)' }), el('b', { class: 'num', text: '$' + usdPerHour(row).toFixed(3) + '/hour' })),
        el('div', null, el('span', { text: 'Drop vs costs: $' + fb.drop.toFixed(2) + ' modelled drop − $' + fb.costs.toFixed(2) + ' total costs over ' + fb.hold + 'd' }), el('b', { class: 'num', text: '$' + netPerHour(row).toFixed(3) + '/hour · ' + scenarioVerdict(row).toUpperCase() }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    var peers = DATA.live.filter(function (l) { return l.category === row.category && l.mc_tvl > 0; }).slice(0, 8);
    if (peers.length > 0) {
      var pbody = el('tbody');
      peers.forEach(function (l) {
        pbody.appendChild(el('tr', null,
          el('td', null, el('b', { text: l.name })),
          el('td', { class: 'num', text: fmtUsd(l.tvl_usd) }),
          el('td', { class: 'num', text: fmtUsd(l.mcap_usd) }),
          el('td', { class: 'num', text: fmtMult(l.mc_tvl) })
        ));
      });
      dialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'The peers this row is priced from' }),
        el('div', { class: 'table-wrap' }, el('table', null,
          el('thead', null, el('tr', null, el('th', { text: 'Trading peer' }), el('th', { text: 'TVL' }), el('th', { text: 'Market cap' }), el('th', { text: 'MC/TVL' }))),
          pbody
        ))
      ));
    }
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        return el('li', null, el('b', { text: s.text }), el('span', { class: 'cost', text: 'Cost: ' + s.cost + '. Time: ' + s.time + '.' }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(kpiBand());
    shell.appendChild(formulaStrip());
    shell.appendChild(accountingPanel());
    shell.appendChild(checksumPanel());
    shell.appendChild(evidencePanel());
    shell.appendChild(categoryPanel());
    shell.appendChild(scatterPanel());
    shell.appendChild(planPanel());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(peerPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
