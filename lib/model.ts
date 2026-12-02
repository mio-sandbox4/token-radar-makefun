// Token Launch Radar — the model. One sealed snapshot in, one ranked board out.
//
// THE IDEA. A protocol that records no token has no price, but its listed peers do. Every protocol
// in the snapshot that already trades carries both a TVL and a market cap, so each category of the
// market states, in its own trades, what a dollar of TVL is worth as a token. This model reads that
// price off the snapshot itself and applies it to the protocols still waiting on a launch:
//
//   peer ratio   = mcap_usd / tvl_usd for every protocol whose token already trades (winsorised)
//   multiple     = the category's median peer ratio, shrunk toward the market-wide median by the
//                  peer count, in log space (ratios shrink geometrically, so one thin category
//                  with one extreme peer cannot price its whole category off a single print)
//   base         = tvl_usd x multiple
//   momentum     = 1 + clamp(change_7d, -40, +60) / 100 x 0.5   (a hot week is worth up to +30%)
//   maturity     = 0.8 + 0.4 x min(age_days, 1460) / 1460       (four tokenless years earn +20%)
//   breadth      = 1 + 0.03 x min(chains - 1, 5)                 (distribution, capped at +15%)
//   implied      = round(base x momentum x maturity x breadth)
//
// A range goes with the point estimate: the same arithmetic at the category's first and third
// quartile peer ratios, shrunk the same way. No protocol name is ever special-cased: one function
// scores every row, and the dashboard recomputes each row from the same figures to prove it.
//
// WHO IS RANKED. Every protocol that records no token (no market cap, no CoinGecko id, no symbol),
// minus the products of tokens that already trade, screened exactly as the snapshot's watchlist
// screens them, at every size: no centralised exchanges, no Bridge / Canonical Bridge / Liquid
// Staking / Liquid Restaking / Restaked BTC categories, no versioned pools of another protocol,
// no name carrying the whole word wrapped, staked or staking, and no name opening with an
// exchange's. WBTC and USDT0 record no token in the snapshot's fields, and they are still not
// launches: they are wrapped forms of assets that already trade, and the screen keeps them out.
// The snapshot's watchlist (the same screen at a $50M floor) is flagged on every row it names.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated in the dashboard so a reader can re-derive every row. */
export interface ModelConstants {
  shrink_peers: number;
  ratio_floor: number;
  ratio_cap: number;
  momentum_weight: number;
  momentum_floor: number;
  momentum_cap: number;
  maturity_base: number;
  maturity_span: number;
  maturity_days: number;
  breadth_step: number;
  breadth_max_extra_chains: number;
}

export const MODEL: ModelConstants = {
  shrink_peers: 6,
  ratio_floor: 0.02,
  ratio_cap: 8,
  momentum_weight: 0.5,
  momentum_floor: -40,
  momentum_cap: 60,
  maturity_base: 0.8,
  maturity_span: 0.4,
  maturity_days: 1460,
  breadth_step: 0.03,
  breadth_max_extra_chains: 5,
};

/** The model's version label: the dashboard names it and the detail view quotes it. */
export const MODEL_VERSION = 'peer-2';

/** How many live-token protocols the dashboard's "already trades" view carries, by market cap. */
export const LIVE_ROWS = 40;

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  peer_count: number;
  peer_multiple: number;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  factors: { momentum: number; maturity: number; breadth: number };
  farm_steps: string[];
}

/** The dashboard's view of one board row: everything the page renders, farm plan included. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  peer_count: number;
  peer_multiple: number;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  momentum: number;
  maturity: number;
  breadth: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the page shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
}

/** One category's peer evidence, for the detail view: how many listed peers priced the multiple. */
export interface CategoryStat {
  category: string;
  peers: number;
  multiple: number;
}

/** Everything the dashboard needs: the board, the live set, the category evidence and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  scanned: number;
  pre_token: number;
  board_size: number;
  watchlist_size: number;
  total_implied_usd: number;
  categories: CategoryStat[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A whole day count from `listedAt` to `asOf`, clamped at zero; null when the date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all: no market cap, no CoinGecko id, no symbol. */
export function recordsNoToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are products of a token that already trades, never launches of their own. */
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** A whole word that marks a wrapped or staked product of an asset that already trades. */
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;

/** An exchange's name at the head of a protocol's name marks the exchange's own product. */
const EXCHANGE_HEAD = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/**
 * Whether the board may rank a protocol: it records no token and is not a product of one that
 * trades. The snapshot's watchlist applies this same screen above its floor; the radar applies
 * it at every size, because a $6M wrapped product is no more a launch than a $6B one.
 */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name) || PRODUCT_WORD.test(p.name) || EXCHANGE_HEAD.test(p.name)) return false;
  return true;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The middle of a sorted list of ratios. */
function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A quartile of a sorted list of ratios, by nearest rank. */
function quartile(sorted: number[], q: number): number {
  return sorted[clamp(Math.round(q * (sorted.length - 1)), 0, sorted.length - 1)]!;
}

/** One protocol's peer ratio, winsorised so a single wild print cannot price a category. */
function peerRatio(p: SnapshotProtocol, model: ModelConstants): number {
  return clamp(p.mcap_usd! / p.tvl_usd, model.ratio_floor, model.ratio_cap);
}

/** The peer evidence: every category's shrunk multiple and range, from the protocols that trade. */
export interface PeerTable {
  global: { multiple: number; low: number; high: number; peers: number };
  byCategory: Map<string, { multiple: number; low: number; high: number; peers: number }>;
}

/**
 * Build the peer table from the snapshot's listed protocols. A category's multiple is its median
 * peer ratio pulled toward the market-wide median by shrink_peers phantom peers, in log space:
 * six or more real peers speak mostly for themselves, two peers borrow most of the market's
 * evidence, one extreme peer (an oracle token filed as a curator, a prediction market priced at
 * 400x its TVL) is damped to a nudge, and a category with no listed peer at all is priced at the
 * market median outright.
 */
export function peerTable(snapshot: Snapshot, model: ModelConstants = MODEL): PeerTable {
  const listed = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const all = listed.map((p) => peerRatio(p, model)).sort((a, b) => a - b);
  const global = { multiple: median(all), low: quartile(all, 0.25), high: quartile(all, 0.75), peers: all.length };
  const groups = new Map<string, number[]>();
  for (const p of listed) {
    const key = p.category ?? '';
    const list = groups.get(key) ?? [];
    list.push(peerRatio(p, model));
    groups.set(key, list);
  }
  const shrink = (own: number, n: number, globalValue: number): number =>
    n === 0 ? globalValue : Math.exp((n * Math.log(own) + model.shrink_peers * Math.log(globalValue)) / (n + model.shrink_peers));
  const byCategory = new Map<string, { multiple: number; low: number; high: number; peers: number }>();
  for (const [key, ratios] of groups) {
    const sorted = [...ratios].sort((a, b) => a - b);
    byCategory.set(key, {
      multiple: shrink(median(sorted), sorted.length, global.multiple),
      low: shrink(quartile(sorted, 0.25), sorted.length, global.low),
      high: shrink(quartile(sorted, 0.75), sorted.length, global.high),
      peers: sorted.length,
    });
  }
  return { global, byCategory };
}

/** The peer evidence one protocol is priced on: its category's row, or the market's when it has none. */
function evidenceFor(table: PeerTable, p: SnapshotProtocol): { multiple: number; low: number; high: number; peers: number } {
  return table.byCategory.get(p.category ?? '') ?? table.global;
}

/** The three adjustment factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  table: PeerTable,
  model: ModelConstants = MODEL,
): { implied: number; low: number; high: number; age: number | null; peers: number; multiple: number; momentum: number; maturity: number; breadth: number } {
  const ev = evidenceFor(table, p);
  const age = ageDays(asOf, p.listed_at);
  const growth = p.change_7d === null ? 0 : clamp(p.change_7d, model.momentum_floor, model.momentum_cap);
  const momentum = 1 + (growth / 100) * model.momentum_weight;
  const maturity = age === null ? 1 : model.maturity_base + (Math.min(age, model.maturity_days) / model.maturity_days) * model.maturity_span;
  const breadth = 1 + model.breadth_step * Math.min(Math.max(p.chains.length - 1, 0), model.breadth_max_extra_chains);
  const adjust = momentum * maturity * breadth;
  const implied = Math.max(1, Math.round(p.tvl_usd * ev.multiple * adjust));
  const low = Math.min(implied, Math.max(1, Math.round(p.tvl_usd * ev.low * adjust)));
  const high = Math.max(implied, Math.round(p.tvl_usd * ev.high * adjust));
  return { implied, low, high, age, peers: ev.peers, multiple: ev.multiple, momentum, maturity, breadth };
}

/** The protocols the board ranks, strongest first, with ranks 1..n and every watchlist slug covered. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const table = peerTable(snapshot, model);
  const watch = new Set(snapshot.watchlist);
  const chosen = snapshot.protocols.filter((p) => isLaunchCandidate(p) || watch.has(p.slug));
  const scored = chosen.map((p) => ({ p, v: impliedValue(p, snapshot.as_of, table, model) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    watchlist: watch.has(s.p.slug),
    age_days: s.v.age,
    peer_count: s.v.peers,
    peer_multiple: round4(s.v.multiple),
    implied_value_usd: s.v.implied,
    implied_low_usd: s.v.low,
    implied_high_usd: s.v.high,
    factors: { momentum: round4(s.v.momentum), maturity: round4(s.v.maturity), breadth: round4(s.v.breadth) },
    farm_steps: farmPlan(s.p, s.v.age),
  }));
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Gas for one on-chain action, by the chain it happens on: mainnet is dear, rollups and Solana are not. */
function gasFor(chain: string): { label: string; usd: number } {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return { label: 'about $9 of ETH for gas', usd: 9 };
  if (c === 'solana') return { label: 'under $0.10 of SOL for fees', usd: 0.1 };
  if (['arbitrum', 'base', 'optimism', 'zksync era', 'linea', 'scroll', 'mantle', 'blast', 'mode', 'ink', 'taiko', 'bob', 'sonic', 'berachain'].includes(c)) {
    return { label: 'about $0.30 of gas on the rollup', usd: 0.3 };
  }
  if (c === 'binance' || c === 'bsc') return { label: 'about $0.30 of BNB for gas', usd: 0.3 };
  if (['tron', 'polygon', 'avalanche', 'fantom', 'cronos', 'celo', 'near', 'sui', 'aptos'].includes(c)) return { label: 'about $0.60 of gas', usd: 0.6 };
  return { label: 'about $1 of gas', usd: 1 };
}

/** Which wallet a chain asks for: a Solana wallet, an EVM wallet, or a chain-native one. */
function walletFor(chain: string): string {
  if (chain === 'Solana') return 'a fresh Solana wallet';
  if (['Ethereum', 'Arbitrum', 'Base', 'Optimism', 'Binance', 'Polygon', 'Avalanche', 'zkSync Era', 'Linea', 'Scroll', 'Mantle', 'Fantom', 'Cronos', 'Celo', 'Blast', 'Mode', 'Ink', 'Taiko', 'BOB', 'Sonic', 'Berachain', 'Monad', 'Plume Mainnet', 'Robinhood Chain', 'Hyperliquid L1'].includes(chain)) {
    return 'a fresh EVM wallet';
  }
  return `a fresh wallet for ${chain}`;
}

/** How much capital one farm position needs, from the protocol's own TVL: bigger ponds, bigger tickets. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 500;
  if (p.tvl_usd >= 250_000_000) return 250;
  if (p.tvl_usd >= 50_000_000) return 150;
  if (p.tvl_usd >= 10_000_000) return 75;
  return 40;
}

/** How long a position should season, from the protocol's age: young protocols count activity longer. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 540) return 45;
  return 30;
}

/** The category playbook: the two moves that put a wallet on a protocol's books, in a farmer's words. */
function playbook(p: SnapshotProtocol, capital: number, chain: string): { open: string; second: string; weekly: string } {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('uncollateralized')) {
    return {
      open: `Supply $${capital} of USDC to ${n} on ${chain} as lending collateral`,
      second: `Borrow about 30% of the position's value in a second asset and repay it a week later, so both sides of the market record the wallet`,
      weekly: 'top the collateral up or repay a slice of the borrow',
    };
  }
  if (c.includes('cdp')) {
    return {
      open: `Open a vault on ${n} on ${chain} with $${capital} of collateral and mint its stablecoin against it`,
      second: `Swap half the minted stablecoin back through the protocol's own market and hold both sides for the season`,
      weekly: 'check the collateral ratio and add collateral if it drifts',
    };
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('collateral management')) {
    return {
      open: `Deposit $${capital} of USDC into a ${n} curated vault on ${chain}`,
      second: `Split a second $${Math.max(25, Math.round(capital / 2))} into a different ${n} vault, so the wallet shows in two strategies, not one`,
      weekly: 'move a small slice between vaults or add to the stronger one',
    };
  }
  if (c.includes('dex')) {
    return {
      open: `Provide $${capital} of liquidity to ${n}'s busiest stable or ETH pool on ${chain}`,
      second: `Route ten small swaps through ${n} over the first week, in both directions, at sizes a real user would trade`,
      weekly: 'make two or three swaps and rebalance the pool position once',
    };
  }
  if (c.includes('derivative') || c.includes('perpetual')) {
    return {
      open: `Deposit $${capital} of USDC as margin on ${n} and open one small position, hedged on a second venue`,
      second: `Trade a few small contracts each week rather than one large one, and keep the hedge matched`,
      weekly: 'roll the hedge and trade a small contract',
    };
  }
  if (c.includes('option')) {
    return {
      open: `Deposit $${capital} of USDC into a ${n} options vault on ${chain}`,
      second: `Buy one small short-dated option through ${n} so the wallet appears as a trader as well as a depositor`,
      weekly: 'let the vault epoch roll and check the position once',
    };
  }
  if (c.includes('bridge')) {
    return {
      open: `Bridge $${capital} of USDC from Ethereum to ${chain} through ${n}`,
      second: `Bridge a smaller amount back a week later and put the bridged funds to work in one app on the far side`,
      weekly: 'bridge a small amount in one direction',
    };
  }
  if (c.includes('staking') || c.includes('restak')) {
    return {
      open: `Stake $${capital} of the chain's staking asset through ${n} on ${chain} and keep the receipt token in the wallet`,
      second: `Use the receipt in one of the protocol's own partner markets, so the position counts twice without leaving the ecosystem`,
      weekly: 'claim and restake the rewards once',
    };
  }
  if (c.includes('rwa')) {
    return {
      open: `Subscribe $${capital} to ${n}'s yield-bearing asset on ${chain} and hold it in the farming wallet`,
      second: `Add a second, smaller subscription a month later so the wallet shows a pattern, not a single print`,
      weekly: 'check the position and its accrued yield once',
    };
  }
  if (c.includes('prediction')) {
    return {
      open: `Fund ${n} with $${capital} and take a position in its most liquid market`,
      second: `Trade two or three further markets over the first fortnight, on both sides where the book allows`,
      weekly: 'trade one market and settle any finished positions',
    };
  }
  if (c.includes('stable') || c.includes('basis') || c.includes('synthetic') || c.includes('reserve')) {
    return {
      open: `Mint or deposit $${capital} of ${n}'s stable asset on ${chain} and hold it`,
      second: `Provide the stable asset to its main liquidity pool paired with USDC, so the wallet earns the trading side too`,
      weekly: 'rebalance the pool position and check the peg once',
    };
  }
  if (c.includes('insurance')) {
    return {
      open: `Buy $${capital} of cover from ${n} on ${chain} for a position you actually hold`,
      second: `Stake a smaller amount on the underwriting side once the first policy is live, if the protocol offers it`,
      weekly: 'check the policy and the pool once',
    };
  }
  if (c.includes('launchpad')) {
    return {
      open: `Register the wallet on ${n} and complete its identity or allowlist steps before any sale opens`,
      second: `Take a small allocation, $${Math.max(25, Math.round(capital / 2))} at most, in the next launch rather than the largest one`,
      weekly: 'check the launch calendar and keep the allowlist status current',
    };
  }
  if (c.includes('chain')) {
    return {
      open: `Bridge $${capital} of working capital onto ${chain} and make it the wallet's home chain for the season`,
      second: `Use two or three native apps on ${chain} in the first week: a swap, a lend and a bridge out and back`,
      weekly: 'make a handful of ordinary transactions on the chain',
    };
  }
  if (c.includes('privacy')) {
    return {
      open: `Deposit $${capital} into ${n} on ${chain} through its own interface`,
      second: `Make one shielded transfer to a second wallet you control and withdraw part of the position a week later`,
      weekly: 'make one shielded transfer',
    };
  }
  return {
    open: `Deposit $${capital} of USDC into ${n} on ${chain} and keep the position open`,
    second: `Repeat the deposit at half size a fortnight later, so the wallet's history is a pattern of use, not one transaction`,
    weekly: 'make one small deposit, withdrawal or claim',
  };
}

/** A step as one string: the action, then its cost and its time, inside the gate's 20..600 characters. */
function stepText(text: string, cost: string, time: string): string {
  let s = `${text.replace(/\.\s*$/, '')}. Cost: ${cost}. Time: ${time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Keep the position open and check the protocol's own page before acting again.`;
  return s;
}

/**
 * A protocol's farm plan: six steps derived from its own record — the category playbook for the
 * moves, the primary chain for the wallet and the gas, the TVL for the ticket size, the age for
 * the seasoning, and its seven-day move for one honest caution. No name is special-cased.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const book = playbook(p, capital, chain);
  const steps: string[] = [];
  steps.push(stepText(
    `Set up ${walletFor(chain)} that holds only farming funds, back its keys up offline, and fund it with enough ${chain} gas for a season of small transactions`,
    gas.label,
    '10 minutes',
  ));
  steps.push(stepText(book.open, `$${capital} of capital plus ${gas.label}`, '15 minutes to set up'));
  steps.push(stepText(book.second, `$${Math.max(25, Math.round(capital / 2))} of working capital plus ${gas.label}`, '15 minutes, a week after the first step'));
  steps.push(stepText(
    `Every week, ${book.weekly}; steady ordinary use is what points and snapshot systems record`,
    `${gas.label} a week`,
    `10 minutes a week for ${Math.max(4, Math.round(hold / 7))} weeks`,
  ));
  const trend = p.change_7d === null
    ? 'The snapshot records no seven-day move for it, so size the position by its TVL alone and re-check after a month.'
    : p.change_7d <= -10
      ? `Its TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in the snapshot's week: enter at half size first and add only if the outflow stops.`
      : p.change_7d >= 15
        ? `Its TVL rose ${p.change_7d.toFixed(1)}% in the snapshot's week: the crowd is arriving, so keep the ticket at plan size rather than chasing it larger.`
        : `Its TVL moved ${p.change_7d >= 0 ? '+' : ''}${p.change_7d.toFixed(1)}% in the snapshot's week: no strong signal either way, so farm it at plan size.`;
  steps.push(stepText(
    `Hold the position for at least ${hold} days so the activity spans more than one snapshot. ${trend}`,
    `the $${capital} stays in the position; withdrawing early forfeits the season`,
    `${hold} days`,
  ));
  steps.push(stepText(
    `When a launch or points claim opens, claim only through the link on ${p.name}'s own site or verified account, and keep a log of the wallet, dates and transaction hashes to unwind or repeat the position`,
    'nothing to check the log; a real claim never charges a fee, so any page that asks one is a scam',
    '10 minutes to claim, 5 minutes a week of logging',
  ));
  return steps;
}

/** The live-token protocols, by market cap: already trading, so they are context, never ranked rows. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd! || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      symbol: p.symbol,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      change_7d: p.change_7d,
    }));
}

/** A board row's form for data.js: everything the page renders, the farm plan included verbatim. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    peer_count: row.peer_count,
    peer_multiple: row.peer_multiple,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    momentum: row.factors.momentum,
    maturity: row.factors.maturity,
    breadth: row.factors.breadth,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const table = peerTable(snapshot, model);
  const categories: CategoryStat[] = [...table.byCategory.entries()]
    .map(([category, ev]) => ({ category: category === '' ? 'Uncategorised' : category, peers: ev.peers, multiple: round4(ev.multiple) }))
    .sort((a, b) => b.peers - a.peers || (a.category < b.category ? -1 : 1));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    scanned: snapshot.protocols.length,
    pre_token: snapshot.protocols.filter(recordsNoToken).length,
    board_size: board.length,
    watchlist_size: snapshot.watchlist.length,
    total_implied_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    categories,
    rows: board.map(radarRow),
    live: liveRows(snapshot),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, values and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set<string>();
  for (const r of board) {
    if (slugs.has(r.slug)) return `slug ${r.slug} appears twice`;
    slugs.add(r.slug);
  }
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const r of board) if (!known.has(r.slug)) return `slug ${r.slug} is not one of the snapshot's protocols`;
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `rank ${byRank[i]!.rank} outvalues rank ${byRank[i - 1]!.rank}`;
  }
  if (board.length >= 2 && byRank[0]!.implied_value_usd === byRank[byRank.length - 1]!.implied_value_usd) {
    return 'every row carries the same implied value: a board that ranks nothing by value is not a ranking';
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters once trimmed`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
