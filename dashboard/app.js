// Token Launch Radar — the page. It reads window.RADAR (data.js, written beside dashboard/ by the
// entry program from the same board.json the gate checks) and renders three views: the ranked
// board, the live-token context table, and the method. A row opens a detail drawer with the
// model's arithmetic for that protocol and its farm plan. No network: every byte is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var state = { tab: 'board', q: '', category: 'all', chain: 'all', watch: false, sort: 'implied', dir: -1, selected: null };

  var usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unrecorded';
    if (days >= 365) return (days / 365).toFixed(1) + ' yrs';
    return Math.max(0, Math.round(days)) + ' days';
  }
  function fmtMult(n) { return 'x' + Number(n).toFixed(3); }

  // The model, mirrored: the drawer recomputes a row from the snapshot figures the page carries
  // (TVL, seven-day change, age, chain count and the category's peer multiple) and shows the
  // result next to the figure board.json carries, so a reader can see the two agree.
  function impliedOf(row) {
    var m = DATA.model;
    var growth = row.change_7d === null || row.change_7d === undefined ? 0 : Math.min(m.momentum_cap, Math.max(m.momentum_floor, row.change_7d));
    var momentum = 1 + (growth / 100) * m.momentum_weight;
    var maturity = row.age_days === null || row.age_days === undefined ? 1
      : m.maturity_base + (Math.min(row.age_days, m.maturity_days) / m.maturity_days) * m.maturity_span;
    var breadth = 1 + m.breadth_step * Math.min(Math.max((row.chains || []).length - 1, 0), m.breadth_max_extra_chains);
    return {
      value: Math.max(1, Math.round(row.tvl_usd * row.peer_multiple * momentum * maturity * breadth)),
      momentum: momentum, maturity: maturity, breadth: breadth
    };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) node.setAttribute(k, attrs[k]);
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

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('q')) state.q = params.get('q');
    if (params.get('cat')) state.category = params.get('cat');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('w') === '1') state.watch = true;
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.tab !== 'board') params.set('tab', state.tab);
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('cat', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watch) params.set('w', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else if (key === 'mult') { av = a.peer_multiple; bv = b.peer_multiple; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'mark' }),
        el('span', { class: 'brand-name' }, 'Token ', el('em', { text: 'Launch' }), ' Radar')),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'Model ', el('b', { text: DATA.model_version })),
        el('span', { text: 'One sealed DefiLlama snapshot, no live feed' })));
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', null, DATA.board_size + ' protocols that record no token, ', el('span', { class: 'hl', text: 'priced by the peers that already trade' })),
        el('p', { text: 'Every listed protocol in the snapshot states what a dollar of TVL is worth as a token in its category. This radar reads that price off the market itself, applies it to the protocols still waiting on a launch, and writes the farm plan for each. The watchlist is the floor, not the ceiling: the board ranks every launch candidate the screen admits, at every size.' })),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Protocols scanned' }), el('b', { text: String(DATA.scanned) })),
        el('div', { class: 'fact' }, el('span', { text: 'Record no token' }), el('b', { text: String(DATA.pre_token) })),
        el('div', { class: 'fact' }, el('span', { text: 'Ranked on the board' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }))));
  }

  function tabButton(id, label) {
    return el('button', { type: 'button', 'aria-pressed': state.tab === id ? 'true' : 'false', text: label,
      onclick: function () { state.tab = id; writeHash(); render(); } });
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Uncategorised'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.flatMap(function (r) { return r.chains || []; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var cat = el('select', { id: 'cat', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); }));
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    var chain = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); }));
    chain.addEventListener('change', function () { state.chain = chain.value; writeHash(); render(); });
    var watch = el('input', { type: 'checkbox', id: 'w', checked: state.watch ? 'checked' : null });
    watch.addEventListener('change', function () { state.watch = watch.checked; writeHash(); render(); });
    var count = state.tab === 'board' ? visibleRows().length + ' of ' + DATA.board_size + ' rows shown'
      : state.tab === 'live' ? DATA.live.length + ' live-token protocols'
      : 'How every figure on this page is derived';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('span', { class: 'lab', text: 'View' }),
        el('div', { class: 'tabs' }, tabButton('board', 'Board'), tabButton('live', 'Already trades'), tabButton('method', 'Method'))),
      state.tab === 'board' ? el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search) : null,
      state.tab === 'board' ? el('div', { class: 'field' }, el('label', { for: 'cat', text: 'Category' }), cat) : null,
      state.tab === 'board' ? el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain) : null,
      state.tab === 'board' ? el('label', { class: 'toggle' }, watch, ' Watchlist only') : null,
      el('span', { class: 'count', text: count }));
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () {
          if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
          render();
        } },
        label + (state.sort === key ? (state.dir < 0 ? ' ↓' : ' ↑') : '')));
  }

  function boardTable() {
    var list = sortedRows(visibleRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { class: 'sub', text: 'Clear the search or widen the category and chain filters to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () {
          state.q = ''; state.category = 'all'; state.chain = 'all'; state.watch = false; writeHash(); render();
        } })));
    }
    var max = Math.max.apply(null, list.map(function (r) { return r.implied_value_usd; }).concat([1]));
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', { 'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
          onclick: function () { openDetail(r.slug); },
          onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
        el('td', { class: 'rank', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          r.watchlist ? el('span', { class: 'star', text: '★ watchlist' }) : null,
          el('span', { class: 'sub', text: (r.category || 'Uncategorised') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'chain unrecorded') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtMult(r.peer_multiple) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('div', null,
            el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
            el('span', { class: 'range', text: fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd) })))),
        el('td', null, el('span', { class: 'status pre', text: 'no token recorded' })));
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel', id: 'board' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { text: 'Pre-token protocols ranked by implied value. The range is the same model at the category\'s first and third quartile peer multiples. Select a row for its arithmetic and farm plan.' }),
        el('thead', null, el('tr', null,
          sortHeader('implied', '#'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'),
          sortHeader('growth', '7d'), sortHeader('age', 'Age'), sortHeader('mult', 'Peer ×'),
          sortHeader('implied', 'Implied value'), el('th', { scope: 'col', text: 'Token' }))),
        tbody)));
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', { style: 'cursor:default' },
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Uncategorised') + (r.symbol ? ' · $' + r.symbol : '') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: fmtMult(r.mcap_usd / r.tvl_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { text: 'Already trades: the largest listed protocols in the snapshot, at the market\'s own values. They are never ranked on the board; their market cap to TVL ratios are the peer evidence the board\'s multiples come from.' }),
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }),
          el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }),
          el('th', { scope: 'col', text: 'Mcap / TVL' }), el('th', { scope: 'col', text: 'Token' }))),
        tbody)));
  }

  function methodPanel() {
    var m = DATA.model;
    var formula =
      'peer ratio (one listed protocol)  = winsorise(mcap_usd / tvl_usd, ' + m.ratio_floor + ', ' + m.ratio_cap + ')\n' +
      'category multiple                 = exp( (n x ln category median + ' + m.shrink_peers + ' x ln market median) / (n + ' + m.shrink_peers + ') )\n' +
      'implied value                     = tvl_usd x category multiple x momentum x maturity x breadth\n' +
      'momentum                          = 1 + clamp(change_7d, ' + m.momentum_floor + ', ' + m.momentum_cap + ') / 100 x ' + m.momentum_weight + '\n' +
      'maturity                          = ' + m.maturity_base + ' + ' + m.maturity_span + ' x min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + '   (age unrecorded: x1)\n' +
      'breadth                           = 1 + ' + m.breadth_step + ' x min(chains - 1, ' + m.breadth_max_extra_chains + ')';
    var catRows = el('tbody');
    DATA.categories.slice(0, 18).forEach(function (c) {
      catRows.appendChild(el('tr', { style: 'cursor:default' },
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.peers) }),
        el('td', { class: 'num', text: fmtMult(c.multiple) })));
    });
    return el('section', { class: 'panel method' },
      el('h2', { text: 'The method: peer multiples, read off the snapshot itself' }),
      el('p', null, 'A protocol that records no token has no price, but its listed peers do. Every protocol in the snapshot whose token already trades carries both a TVL and a market cap, so ',
        el('b', { text: 'each category of the market states what a dollar of TVL is worth as a token' }),
        '. The model takes the median of that ratio inside the protocol\'s own category and shrinks it toward the market-wide median by the peer count, in log space, so ratios shrink geometrically: a category with twenty listed peers speaks for itself, a category with two borrows the market\'s evidence, one extreme peer is damped to a nudge, and a category with none is priced at the market median outright. Peer ratios are winsorised so one wild print cannot price a whole category.'),
      el('div', { class: 'formula', text: formula }),
      el('p', null, 'Three adjustments follow, each from the snapshot\'s own figures. ',
        el('b', { text: 'Momentum' }), ' reads the seven-day TVL change: growth is evidence a launch would be priced into demand, capped so one hot week cannot dominate. ',
        el('b', { text: 'Maturity' }), ' reads how long the protocol has run with no token, the listed_at record: a four-year tokenless track record earns up to +20%, because it has survived cycles its younger peers have not. ',
        el('b', { text: 'Breadth' }), ' counts the chains it runs on, up to +15%: distribution is the thing a new token most needs.'),
      el('h3', { text: 'Who is ranked, and who is not' }),
      el('p', { text: 'The board ranks every protocol that records no token — no market cap, no CoinGecko id, no symbol — after one screen, the same screen the snapshot\'s watchlist applies above its $50M floor, applied here at every size: no centralised exchanges, no Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking or Restaked BTC categories, no versioned pools of another protocol, no name carrying the whole word wrapped, staked or staking, and no name opening with an exchange\'s. WBTC and USDT0 record no token in the snapshot\'s fields and are still not launches: they are wrapped forms of assets that already trade, and the screen keeps them off the board. Protocols whose token already trades are never ranked; they appear under Already trades at the market\'s own values.' }),
      el('h3', { text: 'The peer evidence, by category' }),
      el('p', { text: 'The shrunk multiples the board actually used. Thin categories sit close to the market median by construction; that is the shrinkage doing its work, and the detail view shows each row\'s own peer count so a reader can discount a thin price themselves.' }),
      el('table', null,
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Listed peers' }), el('th', { scope: 'col', text: 'Multiple used' }))),
        catRows),
      el('h3', { text: 'What this page does not claim' }),
      el('p', { text: 'Implied value is this entry\'s model, not a price, a prediction or a promise: it says what a token would be worth if the protocol\'s record stayed as it is and the market priced it like its listed peers. It does not say a token will be issued, or when. The snapshot is DefiLlama\'s record, not proof: a protocol here records no token, which is not the same as having none. Farm plans are starting points sized from the protocol\'s own figures; check the protocol\'s own pages before acting, and never pay a fee to claim an airdrop.' }));
  }

  function splitStep(s) {
    var at = s.indexOf(' Cost: ');
    if (at < 0) return { act: s, cost: null, time: null };
    var tail = s.slice(at + 7);
    var tAt = tail.lastIndexOf(' Time: ');
    return {
      act: s.slice(0, at),
      cost: tAt >= 0 ? tail.slice(0, tAt) : tail,
      time: tAt >= 0 ? tail.slice(tAt + 7).replace(/\.$/, '') : null
    };
  }

  var drawerHost = el('div');
  function closeDetail() {
    state.selected = null;
    writeHash();
    drawerHost.textContent = '';
    render();
  }
  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    render();
  }
  function detailDrawer(row) {
    var check = impliedOf(row);
    var agree = Math.abs(check.value - row.implied_value_usd) <= Math.max(2, row.implied_value_usd * 0.001);
    var steps = row.farm_steps.map(function (s) {
      var parts = splitStep(s);
      return el('li', null,
        el('span', { class: 'act', text: parts.act }),
        el('span', { class: 'chips' },
          parts.cost ? el('span', { class: 'chip cost', text: 'Cost: ' + parts.cost }) : null,
          parts.time ? el('span', { class: 'chip', text: 'Time: ' + parts.time }) : null));
    });
    return el('div', null,
      el('div', { class: 'scrim', onclick: closeDetail }),
      el('aside', { class: 'drawer', 'aria-label': 'Protocol detail' },
        el('div', { class: 'drawer-head' },
          el('div', null,
            el('span', { class: 'sub', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · on the watchlist' : ' · below the watchlist floor') }),
            el('h2', { text: row.name }),
            el('span', { class: 'sub', text: (row.category || 'Uncategorised') + ' · ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'chain unrecorded') })),
          el('button', { class: 'close', type: 'button', text: 'Close', onclick: closeDetail })),
        el('h3', { text: 'The record' }),
        el('div', { class: 'kv' },
          el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
          el('div', null, el('span', { text: 'Seven-day change' }), el('b', { text: fmtPct(row.change_7d) })),
          el('div', null, el('span', { text: 'Age with no token' }), el('b', { text: fmtAge(row.age_days) })),
          el('div', null, el('span', { text: 'First tracked' }), el('b', { text: row.listed_at || 'unrecorded' }))),
        el('h3', { text: 'Implied value — the arithmetic' }),
        el('table', { class: 'eq' }, el('tbody', null,
          el('tr', null, el('td', { text: 'TVL' }), el('td', { text: fmtUsd(row.tvl_usd) })),
          el('tr', null, el('td', { text: 'Peer multiple (' + (row.category || 'market') + ', ' + row.peer_count + ' listed peer' + (row.peer_count === 1 ? '' : 's') + ')' }), el('td', { text: fmtMult(row.peer_multiple) })),
          el('tr', null, el('td', { text: 'Momentum (7d ' + fmtPct(row.change_7d) + ')' }), el('td', { text: 'x' + check.momentum.toFixed(3) })),
          el('tr', null, el('td', { text: 'Maturity (' + fmtAge(row.age_days) + ' tokenless)' }), el('td', { text: 'x' + check.maturity.toFixed(3) })),
          el('tr', null, el('td', { text: 'Breadth (' + (row.chains ? row.chains.length : 0) + ' chains)' }), el('td', { text: 'x' + check.breadth.toFixed(3) })),
          el('tr', { class: 'total' }, el('td', { text: 'Implied value' }), el('td', { text: fmtUsd(row.implied_value_usd) })),
          el('tr', null, el('td', { text: 'Range at quartile peer multiples' }), el('td', { text: fmtUsd(row.implied_low_usd) + ' – ' + fmtUsd(row.implied_high_usd) })))),
        el('p', { class: 'note', text: 'This page recomputes the row from the same figures as ' + fmtUsd(check.value) + (agree ? ', the figure the board carries.' : '.') + ' Model ' + DATA.model_version + ': one function scores every protocol, and no name is special-cased. An estimate of what a launch would be worth if the record stayed as it is — not a price, and not a promise that a token comes.' }),
        el('h3', { text: 'Farm plan' }),
        el('ol', { class: 'steps' }, steps),
        el('p', { class: 'note', text: 'Sized from this protocol\'s own record: the ticket from its TVL, the gas from its main chain, the seasoning from its age, and the caution from its seven-day move. Records no token in the snapshot of ' + DATA.as_of + '; check the protocol\'s own pages before acting.' })));
  }

  function foot() {
    return el('footer', { class: 'foot', text: 'Source: ' + DATA.source + '. The board, its data file and this page were written by one program from that snapshot; the program runs offline and writes the same bytes every run. Implied values are the model\'s claims, never make.fun\'s.' });
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    if (state.tab === 'board') shell.appendChild(boardTable());
    else if (state.tab === 'live') shell.appendChild(liveTable());
    else shell.appendChild(methodPanel());
    shell.appendChild(foot());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    drawerHost.textContent = '';
    if (state.selected) {
      var row = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
      if (row) drawerHost.appendChild(detailDrawer(row));
    }
    if (!drawerHost.isConnected) app.appendChild(drawerHost);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.selected) closeDetail();
  });
})();
