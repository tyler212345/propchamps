#!/usr/bin/env node
/**
 * build-vs-page.js — /vs/<a>-vs-<b> head-to-head pages + the /vs/ hub.
 *
 *     node tools/build-vs-page.js            # release wave RELEASE_WAVE (below)
 *     node tools/build-vs-page.js --wave 2   # also write the wave-2 CONFIG pages
 *     node tools/pc-build.mjs                # then inject the shared chrome (idempotent)
 *
 * Each run does four things:
 *   1. WRITES every CONFIG page whose `wave` <= the release wave (bespoke prose lives
 *      in CONFIGS below; the data-driven parts come from data/firms.js).
 *   2. REFRESHES every vs/*.html ON DISK — generated and hand-authored alike — by
 *      re-filling the generated blocks between <!--g:NAME--> … <!--/g:NAME--> markers:
 *        g:firms    hero firm cards           (same renderer as /vs/vs.js)
 *        g:matrix   comparison matrix + note  (same ROWS as /vs/vs.js, so crawlers see
 *                                              the numbers; vs.js re-renders it live)
 *        g:rules    plan-by-plan rules table  (TABLES[vsSlug].plans, from plansSummary)
 *        g:payouts  plan-by-plan payout table (same plans)
 *        g:prices   price-by-size table       (TABLES[vsSlug].prices, from plansDetailed)
 *        g:related  every other vs page ON DISK that shares either firm
 *        g:deeper   both firm reviews + their subpages ON DISK + rules explainers
 *      It also fills the pick-card logos/CTAs, resolves conditional links
 *      (<a data-pc-link="/path">…</a> becomes a real link only when /path exists on disk,
 *      otherwise a <span>), points BreadcrumbList item 2 at the /vs/ hub, and rewrites
 *      the FAQPage JSON-LD from the visible FAQ so the two can never drift apart.
 *   3. REBUILDS vs/index.html (the hub): the matrix of all pairs among the live firms,
 *      linking the pairs that exist on disk.
 *   4. WRITES vs/_sitemap.txt (sitemap <url> entries) and vs/_redirects.txt (one
 *      reverse-order 301 per pair) — snippets to paste into sitemap.xml / _redirects
 *      (vs/_* is in .assetsignore, so neither is served).
 *
 * Links are always computed from the files on disk, so a page released in a later wave
 * is linked only once its file exists. To ship a wave: keep the next wave's files out of
 * the tree, run this script, then pc-build.
 *
 * The site chrome (ticker, header, footer, /assets/pc.*) is NOT written here: a new page
 * gets the empty <!-- pc:head -->, <!-- pc:chrome --> and <!-- pc:footer --> marker pairs
 * and tools/pc-build.mjs fills them. When a page is regenerated, the chrome pc-build put
 * into the existing file is carried over, so rebuilt pages stay complete without it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const YEAR = 2026;
const RELEASE_WAVE = 2;          // wave 2 shipped
const PUBLISHED = '2026-09-18';  // schema datePublished (default)
const MODIFIED = '2026-12-29';   // schema dateModified + sitemap <lastmod> (default; a CONFIG's own dateModified wins)
const SITE = 'https://propchamps.net';
// Share cards are cached by image URL, so og:image / twitter:image carry the card's content hash
// (tools/pc-build.mjs writes the same ?v= on every page).
const OG_IMAGE = SITE + '/og-image.jpg?v=' + require('crypto').createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'og-image.jpg'))).digest('hex').slice(0, 8);

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => esc(s).replace(/"/g, '&quot;');
const stripTags = (s) => String(s).replace(/<[^>]+>/g, '');
const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const plain = (s) => decode(stripTags(s)).replace(/\s+/g, ' ').trim();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

/* ---------- data: firms.js + the shared renderers in vs/vs.js ---------- */
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(read('data/firms.js'), sandbox, { filename: 'data/firms.js' });
vm.runInContext(read('vs/vs.js'), sandbox, { filename: 'vs/vs.js' });
const FIRMS = sandbox.window.FIRMS;
const PCVS = sandbox.window.PCVS;
const ORDER = (sandbox.window.FIRM_ORDER || Object.keys(FIRMS)).filter((k) => FIRMS[k] && FIRMS[k].live !== false);

/* firm data slug → slug used in /vs/ URLs, and → /firms/<slug> review URL */
const VS_SLUG = { 'apex-trader': 'apex-trader-funding', 'take-profit': 'take-profit-trader' };
const REVIEW_SLUG = { 'take-profit': 'take-profit-trader' };
const SHORT = { 'apex-trader': 'Apex' };
const vsSlugOf = (k) => VS_SLUG[k] || k;
const reviewPath = (k) => '/firms/' + (REVIEW_SLUG[k] || k);
const shortName = (k) => SHORT[k] || FIRMS[k].name;
const pairSlug = (a, b) => vsSlugOf(a) + '-vs-' + vsSlugOf(b);

/* clean URL → file on disk */
function urlToFile(url) {
  const u = url.replace(/[#?].*$/, '');
  if (u === '/') return 'index.html';
  if (u.endsWith('/')) return u.slice(1) + 'index.html';
  return u.slice(1) + '.html';
}
const urlExists = (url) => exists(urlToFile(url));

function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] + ' ' + d + ', ' + y;
}
/* " | PropChamps" only when it fits (plan rule: base title <= 47 chars) */
const titleTag = (t) => (t.length <= 47 ? t + ' | PropChamps' : t);

/* ============================================================
   DATA-DRIVEN TABLES (both CONFIG pages and hand-authored pages)
   plans:  plansSummary plan names per side → g:rules + g:payouts
   prices: keys into PRICE_SRC ("side:Plan key")         → g:prices
   ============================================================ */
const PRICE_SRC = {
  /* Lucid: list prices with the daily loss limit on (Lucid's default and cheaper build), Dec 29, 2026 (Lucid raised
     Pro, Flex and Daily on Dec 15-16). CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout, so the
     "with CHAMP" row is our arithmetic on the new list prices. */
  'lucid-trading': {
    'Pro': { plan: 'Lucid Pro', field: 'One-Time Price (list)', billing: 'One-time', basis: 'list', sub: 'DLL on' },
    'Flex': { plan: 'Lucid Flex', field: 'One-Time Price (list)', billing: 'One-time', basis: 'list', sub: 'DLL on, 40%' },
    'Daily': { plan: 'Lucid Daily', field: 'One-Time Price (list)', billing: 'One-time', basis: 'list', label: 'Daily (from)', sub: 'cheapest build' },
    'Direct': { plan: 'Lucid Direct', field: 'One-Time Price (list)', billing: 'One-time', basis: 'list' },
  },
  /* Tradeify: the Growth Gauntlet replaced the Growth evaluation for new buyers on Dec 20, 2026; Miami Plan V3
     (permanent, flagged beta) replaced the limited Inter Miami V2. Miami's row is the default soft-DLL build. */
  'tradeify': {
    'Gauntlet': { plan: 'GROWTH GAUNTLET', field: 'One-Time Payment (list)', billing: 'One-time', basis: 'list', label: 'Growth Gauntlet', sub: 'no resets' },
    'Select': { plan: 'SELECT — Evaluation', field: 'One-Time Payment (list)', billing: 'One-time', basis: 'list', sub: '40% default' },
    'Lightning': { plan: 'LIGHTNING', field: 'One-Time Payment (list)', billing: 'One-time', basis: 'list' },
    'Miami': { plan: 'MIAMI PLAN V3', field: 'One-Time Payment (list, default build)', billing: 'One-time', basis: 'list', label: 'Miami Plan V3', sub: 'default build, soft DLL' },
  },
  'alpha-futures': {
    'Zero': { plan: 'Alpha Zero', field: 'Monthly Price (list)', billing: 'Monthly', basis: 'list' },
    'Standard': { plan: 'Alpha Standard', field: 'Monthly Price (list)', billing: 'Monthly', basis: 'list' },
    'Advanced': { plan: 'Alpha Advanced', field: 'Monthly Price (list)', billing: 'Monthly', basis: 'list' },
    'Direct': { plan: 'Alpha Direct (one-time, straight to funded)', field: 'One-Time Price (list)', billing: 'One-time', basis: 'list', label: 'Direct' },
  },
  'my-funded-futures': {
    'Rapid': { plan: 'Funded Futures Rapid', field: 'Price (list, one-time)', billing: 'One-time', basis: 'list' },
    'Rapid EOD': { plan: 'Rapid EOD', field: 'Price (list, one-time)', billing: 'One-time', basis: 'list', sub: 'no DLL' },
    'Pro': { plan: 'Funded Futures Pro', field: 'Price (list, one-time)', billing: 'One-time', basis: 'list' },
    'Builder': { plan: 'Builder Plan (path to Live)', field: 'Price (list, one-time)', billing: 'One-time', basis: 'list', label: 'Builder' },
  },
  /* FundedNext: offer prices are a new futures user's first-purchase prices (Legacy has not been listed for sale since Nov 2026; Direct
     replaced it and was repriced on Dec 18, 2026). The first three values of each One-Time Fee are the offer. */
  'fundednext': {
    'Flex': { plan: 'FLEX', field: 'One-Time Fee', billing: 'One-time', basis: 'offer', sub: 'new user, first purchase' },
    'Rapid': { plan: 'RAPID — Pro Plan', field: 'One-Time Fee', billing: 'One-time', basis: 'offer', label: 'Rapid (Pro or Daily)', sub: 'new user, first purchase' },
    'Direct': { plan: 'DIRECT', field: 'One-Time Fee', billing: 'One-time', basis: 'offer', sub: 'new user, first purchase' },
  },
  /* Take Profit Trader: three plans since Nov 23, 2026, each a monthly Test in 25K / 50K / 150K. */
  'take-profit': {
    'Intraday': { plan: 'INTRADAY', field: 'Monthly Test Price (list)', billing: 'Monthly', basis: 'list', label: 'Intraday Test', sub: '+ $130 activation' },
    'Classic': { plan: 'CLASSIC', field: 'Monthly Test Price (list)', billing: 'Monthly', basis: 'list', label: 'Classic Test', sub: '+ $130 activation' },
    'EOD': { plan: 'EOD', field: 'Monthly Test Price (list)', billing: 'Monthly', basis: 'list', label: 'EOD Test', sub: '+ $130 activation' },
  },
  'apex-trader': {
    'Intraday': { plan: 'Intraday Trail', field: 'Eval Price (list)', billing: 'One-time', basis: 'list', label: 'Intraday Trail · Standard', sub: '+ PA activation fee' },
    'Intraday NA': { plan: 'Intraday Trail', field: 'No-Activation Price (list)', billing: 'One-time', basis: 'list', label: 'Intraday Trail · No activation fee' },
    'EOD': { plan: 'EOD Trail', field: 'Eval Price (list)', billing: 'One-time', basis: 'list', label: 'EOD Trail · Standard', sub: '+ PA activation fee' },
    'EOD NA': { plan: 'EOD Trail', field: 'No-Activation Price (list)', billing: 'One-time', basis: 'list', label: 'EOD Trail · No activation fee' },
  },
  /* Multi-asset (USDC perpetuals, not CME futures); sizes run $500-$100K. The 2-Step and every hard-DLL
     build were withdrawn on Nov 23, 2026, so only Instant and the prebuilt 1-Step cards are priced here.
     CHAMP's rate differs by plan (5% Instant, 10% evaluations): champPct reads each plan's own Promo Code row. */
  'vest-capital': {
    'Instant': { plan: 'Instant', field: 'Price (one-time)', billing: 'One-time', basis: 'list', sub: 'no evaluation' },
    '1-Step': { plan: '1-Step Evaluation', field: 'Price (one-time)', billing: 'One-time', basis: 'list', label: '1-Step', sub: 'prebuilt cards' },
  },
};

const LUCID4 = ['LUCID PRO', 'LUCID FLEX', 'LUCID DAILY', 'LUCID DIRECT'];
const TRADEIFY4 = ['GROWTH GAUNTLET', 'SELECT — DAILY PATH', 'SELECT — FLEX PATH', 'LIGHTNING', 'SELECT 300K', 'MIAMI PLAN V3'];
const ALPHA4 = ['ALPHA ZERO', 'ALPHA STANDARD', 'ALPHA ADVANCED', 'ALPHA DIRECT', 'ALPHA OPS 003 STATIC', 'ALPHA OPS 002 DAILY']; // the two OPS plans are limited releases
const MFF4 = ['FUNDED FUTURES RAPID', 'RAPID EOD', 'FUNDED FUTURES PRO', 'BUILDER PLAN', 'SIGNATURE'];
const FN4 = ['FLEX', 'RAPID — PRO', 'RAPID — DAILY', 'DIRECT'];
const APEX2 = ['INTRADAY TRAIL', 'EOD TRAIL'];
const TPT3 = ['INTRADAY', 'CLASSIC', 'EOD'];
const VEST2 = ['Instant', '1-Step Evaluation']; // for a future Vest Capital pair (no page yet)

const TPT_PRICES = ['Intraday', 'Classic', 'EOD'];
const tpt = (side) => TPT_PRICES.map((k) => side + ':' + k);
const TABLES = {
  'lucid-trading-vs-tradeify': { plans: { a: LUCID4, b: TRADEIFY4 }, prices: ['a:Pro', 'a:Flex', 'a:Daily', 'a:Direct', 'b:Gauntlet', 'b:Select', 'b:Lightning', 'b:Miami'] },
  'lucid-trading-vs-my-funded-futures': { plans: { a: LUCID4, b: MFF4 }, prices: ['a:Pro', 'a:Flex', 'a:Daily', 'a:Direct', 'b:Rapid', 'b:Rapid EOD', 'b:Pro', 'b:Builder'] },
  'lucid-trading-vs-take-profit-trader': { plans: { a: LUCID4, b: TPT3 }, prices: ['a:Pro', 'a:Flex', 'a:Daily', 'a:Direct', ...tpt('b')] },
  'alpha-futures-vs-lucid-trading': { plans: { a: ALPHA4, b: LUCID4 }, prices: ['a:Zero', 'a:Standard', 'a:Advanced', 'a:Direct', 'b:Pro', 'b:Flex', 'b:Daily', 'b:Direct'] },
  'fundednext-vs-lucid-trading': { plans: { a: FN4, b: LUCID4 }, prices: ['a:Flex', 'a:Rapid', 'a:Direct', 'b:Pro', 'b:Flex', 'b:Daily', 'b:Direct'] },
  'alpha-futures-vs-tradeify': { plans: { a: ALPHA4, b: TRADEIFY4 }, prices: ['a:Zero', 'a:Standard', 'a:Advanced', 'a:Direct', 'b:Gauntlet', 'b:Select', 'b:Lightning', 'b:Miami'] },
  'apex-trader-funding-vs-lucid-trading': { plans: { a: APEX2, b: LUCID4 }, prices: ['a:Intraday', 'a:Intraday NA', 'a:EOD', 'a:EOD NA', 'b:Pro', 'b:Flex', 'b:Daily', 'b:Direct'] },
  'apex-trader-funding-vs-alpha-futures': { plans: { a: APEX2, b: ALPHA4 }, prices: ['a:Intraday', 'a:Intraday NA', 'a:EOD', 'a:EOD NA', 'b:Zero', 'b:Standard', 'b:Advanced', 'b:Direct'] },
  'fundednext-vs-my-funded-futures': { plans: { a: FN4, b: MFF4 }, prices: ['a:Flex', 'a:Rapid', 'a:Direct', 'b:Rapid', 'b:Rapid EOD', 'b:Pro', 'b:Builder'] },
  'tradeify-vs-take-profit-trader': { plans: { a: TRADEIFY4, b: TPT3 }, prices: ['a:Gauntlet', 'a:Select', 'a:Lightning', 'a:Miami', ...tpt('b')] },
  'apex-trader-funding-vs-my-funded-futures': { plans: { a: APEX2, b: MFF4 }, prices: ['a:Intraday', 'a:Intraday NA', 'a:EOD', 'a:EOD NA', 'b:Rapid', 'b:Rapid EOD', 'b:Pro', 'b:Builder'] },
  'apex-trader-funding-vs-take-profit-trader': { plans: { a: APEX2, b: TPT3 }, prices: ['a:Intraday', 'a:Intraday NA', 'a:EOD', 'a:EOD NA', ...tpt('b')] },
  'apex-trader-funding-vs-tradeify': { plans: { a: APEX2, b: TRADEIFY4 }, prices: ['a:Intraday', 'a:Intraday NA', 'a:EOD', 'a:EOD NA', 'b:Gauntlet', 'b:Select', 'b:Lightning', 'b:Miami'] },
  'tradeify-vs-my-funded-futures': { plans: { a: TRADEIFY4, b: MFF4 }, prices: ['a:Gauntlet', 'a:Select', 'a:Lightning', 'a:Miami', 'b:Rapid', 'b:Rapid EOD', 'b:Pro', 'b:Builder'] },
  'take-profit-trader-vs-my-funded-futures': { plans: { a: TPT3, b: MFF4 }, prices: [...tpt('a'), 'b:Rapid', 'b:Rapid EOD', 'b:Pro', 'b:Builder'] },
};

/* Payout-table caveats (shown under g:payouts whenever the firm is on the page). Dec 29, 2026 reads. */
const SOURCE_NOTE = {
  'tradeify': "Tradeify's caps, minimums and buffers were read in its help center and plan data on Dec 29, 2026. The Growth Gauntlet (sold since Dec 20, 2026 in place of the Growth evaluation) pays every 3 days with flat caps and closes after its 5th payout; Select Daily caps apply to accounts bought from Sep 1, 2026, and Select 300K's Flex path pays up to $10,000 per payout. Miami Plan V3 pays daily, and 10% of every Miami payout goes to a live fund. Tradeify says payouts are usually processed within 24 hours of approval.",
  'apex-trader': "Apex's payout rules, checked against its help center on Dec 29, 2026: 5 qualifying days per payout, a $500 minimum, a cap that rises over the first payouts and at most 6 payouts per PA. Apex says payouts are reviewed within 2 business days and most arrive within 5-11 business days in total.",
  'take-profit': "Take Profit Trader's PRO buffer equals the max drawdown on the plans sold since Nov 23, 2026; accounts bought earlier keep their legacy buffers. PRO has a daily profit limit ($10,000, or $5,000 on the EOD plan), which isn't a payout cap, and after a PRO account closes you can withdraw 50% of its buffer. TPT's help center, Dec 29, 2026.",
  'fundednext': "FundedNext's Flex, Rapid and Direct accounts conclude after 5 rewards; Rapid's cap rises from the fourth payout. FundedNext says 99.99% of payouts are processed within 24 hours. Since Dec 4, 2026 each withdrawal method has its own limits (crypto $250 to $1,000 a withdrawal, card up to $3,000, bank transfer $1,000 to $50,000) and a processing fee of up to 3.5% applies. Help center, Dec 2026.",
  'vest-capital': "Vest Capital: request a payout any time from an account with no open positions or orders ($1 minimum); Vest says payouts are usually paid within 24 hours into a Payout Balance in your Vest Primary Account, which you withdraw as USDC on Base or Arbitrum One (up to 150,000 USDC per request; no fiat payout is documented). A tax profile is required. Vest's Prop Trading Terms (Dec 28, 2026) say every account, Instant included, is simulated and payouts are compensation from Vest's own funds. US and UK eligibility is unconfirmed, so confirm with Vest before buying. Vest's site, Dec 29, 2026.",
};
/* Price-table caveats (shown under g:prices whenever the firm is on the page). */
const PRICE_NOTE = {
  'lucid-trading': "Lucid's prices are list prices with the daily loss limit on, its default and cheaper build (Lucid's site, Dec 29, 2026; Lucid raised Pro, Flex and Daily on Dec 15-16); switching the DLL off costs more ($138.43 / $224.43 / $331.66 / $441.87 on Pro). The Daily row is its cheapest build (Intraday evaluation and funded); Lucid's default Daily build is $90.29 / $129.14 / $208.86 / $297.44. Every Lucid account is a one-time fee, and resets aren't coupon-discounted.",
  'tradeify': "Tradeify's Growth Gauntlet replaced the Growth evaluation for new buyers on Dec 20, 2026 and has no resets. The Select row is the default 40% consistency build; the 30% option costs $99 / $145 / $229 / $319 and the 50% add-on $135 / $216 / $329 / $459. Select 300K is $525 ($449 with 30% consistency, $629 with 50%). The Miami Plan V3 row is its default soft-DLL build; the no-DLL build costs $191 / $368 / $591. Codes don't apply to resets. Tradeify's site, Dec 29, 2026.",
  'apex-trader': "Apex's prices are its between-sales list prices (Dec 26-27, 2026). Apex runs frequent site-wide sales, and its evaluation prices and activation fees change during them (during its Dec 28-30 sale every Standard evaluation was $202.70). On Tradovate, Intraday Standard is $219 / $269 at 25K / 50K. Standard builds add a one-time PA activation fee when you pass ($79 Intraday or $99 EOD at every size from Dec 21 to 27, 2026), and coupon codes don't cover activation fees or resets, so check the price at checkout. CHAMP's 90% comes from our Oct 27, 2026 checkout on an evaluation; we haven't tested CHAMP on a No-Activation build, so its CHAMP price assumes the same rate.",
  'take-profit': "Take Profit Trader's Test is billed monthly until you pass, plus a one-time $130 activation fee after passing. Its three plans replaced the single Test on Nov 23, 2026; 75K and 100K are no longer sold. Every Test reset is also free at your next monthly renewal. TPT's site, Dec 29, 2026.",
  'fundednext': "FundedNext's offer prices are for a new futures user's first purchase (its Flex offer article says first purchase, though its price table still says first 2). Later purchases cost $84.99 / $159.99 / $289.99 on Flex, $74.99 / $174.99 / $289.99 on Rapid Pro and $149.99 / $309.99 / $399.99 on Direct, which was repriced on Dec 18, 2026 ($249.99 / $516.99 / $666.99 list). Help center, Dec 15-18, 2026.",
  'my-funded-futures': "MFF's prices are one-time list prices from its site, Dec 29, 2026. Rapid also comes in an optional DLL version at $100 / $150 / $250 / $359, and the Rapid EOD row is the default build with no daily loss limit (a version with a $500 / $1,000 soft DLL costs $145 / $200). MFF also sells Signature (5K / 10K / 20K, micros only) at $125 / $233 / $467 on Hyperprop, or $140 / $248 / $482 on Tradovate.",
  'vest-capital': "Vest Capital's prices are one-time fees read on Vest's site on Dec 29, 2026 (unchanged since Nov 30). Its custom 1-Step builder prices every other mix of size ($1K to $100K), target, drawdown and split separately, from $13 to $5,200.",
};
/* Rules-table caveats for firms that aren't CME futures firms (shown under g:rules whenever the firm is on the page). */
const MARKET_NOTE = {
  'vest-capital': "Vest Capital is multi-asset, not a futures firm: every market is a USDC-settled perpetual contract on Vest's own venue (including SP500-PERP and NAS100-PERP, which track the S&P 500 and the Nasdaq 100), crypto trades 24/7 and other markets 24/5, with hourly funding. Its drawdown is a static floor that counts open PnL. The prop program is run by Vest Labs Inc. (Delaware); the exchange and Primary Account by Vest Exchange Inc. (Panama). Rules from Vest's site, Dec 29, 2026.",
};

/* Known-stale plansSummary values, corrected to the Oct 23, 2026 help-center reading
   (verified-facts.md). Applied only while firms.js still holds the stale string, so a
   firms.js fix makes the entry a no-op; delete an entry once firms.js matches. */
const SUMMARY_FIX = {
  // (empty: firms.js now matches every Oct 23 reading)
};
function fixedRule(k, p, key) {
  const fx = SUMMARY_FIX[k + '|' + p.name + '|' + key];
  const v = p.rules[key];
  return fx && v === fx[0] ? fx[1] : v;
}

/* ---------- small data helpers ---------- */
function summaryPlan(k, name) {
  const p = (FIRMS[k].plansSummary || []).find((x) => x.name === name);
  if (!p) throw new Error(`plansSummary "${name}" not found for ${k}`);
  return p;
}
function detailedPlan(k, name) {
  const p = (FIRMS[k].plansDetailed || []).find((x) => x.name.trim() === name);
  if (!p) throw new Error(`plansDetailed "${name}" not found for ${k}`);
  return p;
}
const detailedField = (p, label) => { const r = p.rules.find((x) => x[0] === label); return r ? r[1] : ''; };
const splitList = (s) => String(s || '').replace(/\([^)]*\)/g, '').split(/\s*[\/·]\s*/).map((x) => x.trim()).filter(Boolean);
function dollars(s, after) {
  let t = String(s || '');
  if (after) { const i = t.toLowerCase().indexOf(after); t = i >= 0 ? t.slice(i + after.length) : ''; }
  t = t.replace(/\([^)]*\)/g, '');
  return (t.match(/\$[\d,]+(?:\.\d{2})?/g) || []);
}
/* firms.js promo.referralOnly (unused since Nov 30, 2026): CHAMP is only our referral code at the firm, so its
   prices get no "with CHAMP" row. Kept so a future referral-only firm renders neutrally. */
const refOnly = (f) => !!(f && f.promo && f.promo.referralOnly);
const money = (n) => '$' + (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const num = (s) => Number(String(s).replace(/[$,]/g, ''));
/* The CHAMP rate for one price row, or null (no "with CHAMP" row). Only firms with a site-wide figure get one.
   A plan's own Promo Code row ("CHAMP (40% off)") wins, because Alpha's and Vest's rates differ by plan; a range
   ("40–50% off") with no per-plan rate gets no row. */
function champPct(k, src) {
  const F = FIRMS[k];
  if (!PCVS.champFigure(F)) return null;
  if (src && src.plan && !src.summary) {
    const p = (F.plansDetailed || []).find((x) => x.name.trim() === src.plan);
    const m = p && String(detailedField(p, 'Promo Code')).match(/(\d+(?:\.\d+)?)\s*%\s*off/i);
    if (m) return Number(m[1]);
  }
  const d = String((F.promo && F.promo.discount) || '');
  const m = d.match(/(\d+)\s*%/);
  return /up to|\d\s*%?\s*[–-]\s*\d/i.test(d) || !m ? null : Number(m[1]);
}
const SIZE_ORDER = ['0.5K', '1K', '2.5K', '5K', '10K', '20K', '25K', '50K', '75K', '100K', '150K', '300K'];
/* "$5K" → "5K", "$500" → "0.5K", "$2.5K" → "2.5K", "25K" unchanged (Vest Capital writes its sizes with a $). */
const sizeKey = (s) => String(s).replace(/^\$/, '').replace(/^(\d+)$/, (m, n) => Number(n) / 1000 + 'K');

/* ---------- table renderers ---------- */
function planCell(k, name, sizes) {
  return `<td class="firm-c"><span class="pl-firm">${esc(FIRMS[k].name)}</span><b>${esc(PCVS.planLabel(name))}</b>${sizes ? `<span class="sub">${esc(sizes)}</span>` : ''}</td>`;
}
const val = (k, p, key) => esc(fixedRule(k, p, key) || '—');

function rulesTable(spec, ak, bk) {
  const rows = [...spec.a.map((n) => [ak, n]), ...spec.b.map((n) => [bk, n])];
  let body = '';
  rows.forEach(([k, n], i) => {
    const p = summaryPlan(k, n);
    const brk = i > 0 && rows[i - 1][0] !== k ? ' class="firm-break"' : '';
    body += `<tr${brk}>${planCell(k, n, p.rules['Account Sizes'])}<td>${val(k, p, 'Profit Target')}</td><td>${val(k, p, 'Max Drawdown')}<span class="sub">${val(k, p, 'Drawdown Type')}</span></td><td>${val(k, p, 'Daily Loss Limit')}</td><td>${val(k, p, 'Consistency Rule')}</td><td>${val(k, p, 'Min. Trading Days')}</td></tr>`;
  });
  const notes = [ak, bk].filter((k) => MARKET_NOTE[k]).map((k) => `<p class="table-note">${esc(MARKET_NOTE[k])}</p>`).join('');
  return `<div class="table-wrap"><table class="data"><thead><tr><th scope="col">Plan · sizes</th><th scope="col">Profit target</th><th scope="col">Max drawdown</th><th scope="col">Daily loss limit</th><th scope="col">Consistency</th><th scope="col">Min. days</th></tr></thead><tbody>${body}</tbody></table></div>` +
    `<p class="table-note">Values by account size, smallest to largest, from each firm's plan rules in our ${fmtDate(MODIFIED).replace(/ \d+,/, '')} data. "Funded" (or "qualified") means the sim-funded stage after you pass.</p>` + notes;
}

function payoutsTable(spec, ak, bk) {
  const rows = [...spec.a.map((n) => [ak, n]), ...spec.b.map((n) => [bk, n])];
  let body = '';
  rows.forEach(([k, n], i) => {
    const p = summaryPlan(k, n);
    const brk = i > 0 && rows[i - 1][0] !== k ? ' class="firm-break"' : '';
    body += `<tr${brk}>${planCell(k, n, p.rules['Account Sizes'])}<td>${val(k, p, 'Payout Split')}</td><td>${val(k, p, 'Payout Frequency')}</td><td>${val(k, p, 'Max Payout')}</td></tr>`;
  });
  const notes = [ak, bk].filter((k) => SOURCE_NOTE[k]).map((k) => `<p class="table-note">${esc(SOURCE_NOTE[k])}</p>`).join('');
  return `<div class="table-wrap"><table class="data"><thead><tr><th scope="col">Plan · sizes</th><th scope="col">Split (trader / firm)</th><th scope="col">When you can request</th><th scope="col">Max per payout</th></tr></thead><tbody>${body}</tbody></table></div>` +
    `<p class="table-note">"Max per payout" is the most one request can withdraw in the sim-funded stage, by account size. Caps, buffers and minimums change often; confirm in your dashboard before you plan around them.</p>` + notes;
}

function priceRows(keys, ak, bk) {
  return keys.map((key) => {
    const [side, pk] = key.split(':');
    const k = side === 'a' ? ak : bk;
    const src = (PRICE_SRC[k] || {})[pk];
    if (!src) throw new Error(`PRICE_SRC ${k} "${pk}" missing`);
    let sizes, prices;
    if (src.summary) {
      const p = summaryPlan(k, src.plan);
      sizes = splitList(p.rules['Account Sizes']);
      prices = dollars(p.rules[src.field], src.after);
    } else {
      const p = detailedPlan(k, src.plan);
      sizes = splitList(detailedField(p, 'Account Sizes'));
      prices = dollars(detailedField(p, src.field), src.after);
    }
    sizes = sizes.map(sizeKey);
    prices = prices.slice(0, sizes.length);
    if (prices.length !== sizes.length) throw new Error(`price/size mismatch for ${k} ${pk}: ${sizes} vs ${prices}`);
    const bySize = {}; sizes.forEach((s, i) => { bySize[s] = prices[i]; });
    return { k, src, label: src.label || pk, bySize };
  });
}

/* A qualifier on a firm's "With CHAMP" row label when its rate isn't confirmed on every build in the table. */
const CHAMP_ROW_IF = { 'apex-trader': 'if the rate from our Oct 27, 2026 checkout applies' };
/* The price-table note for one firm: its confirmed CHAMP figure with basis and date, or neutral wording. */
function champNote(k, unconfirmed) {
  const F = FIRMS[k], code = (F.promo && F.promo.code) || 'CHAMP';
  if (F.affiliatePending) return `${F.name}: we don't have a PropChamps code for it yet, so these are its list prices`;
  const fig = PCVS.champFigure(F);
  const basis = PCVS.CHAMP_BASIS[k];
  const split = PCVS.CHAMP_SPLIT[k];
  if (k === 'fundednext') return `${F.name}: these are its offer prices; its help center says a partner code like ${code} matches "the best available official FundedNext discount", but we haven't confirmed ${code}'s price there at checkout`;
  if (k === 'my-funded-futures' && !fig) return `${F.name}: through our link MFF fills in code ${code} at checkout; we don't publish a figure for it here, so these are its list prices`;
  if (!fig || unconfirmed.has(k)) return `${F.name}: use code ${code} at checkout; we don't publish a figure for it here, so these are its list prices`;
  if (/^\$/.test(fig)) return `${F.name}: code ${code} takes ${fig} (${basis}); we haven't confirmed whether it applies to every monthly renewal, so no "with ${code}" row is shown`;
  if (k === 'take-profit') return `${F.name}: code ${code} takes ${fig} the monthly Test (${basis}); the $130 activation fee isn't part of that price, and we haven't confirmed whether the 40% repeats on renewals`;
  const why = [split, basis].filter(Boolean).join('; ');
  return `${F.name}: code ${code} takes ${fig}${why ? ' (' + why + ')' : ''}`;
}

function pricesTable(keys, ak, bk, opts) {
  const rows = priceRows(keys, ak, bk);
  const sizes = SIZE_ORDER.filter((s) => rows.some((r) => r.bySize[s]));
  const unconfirmed = new Set((opts && opts.champUnconfirmed) || []);
  const BASIS = { list: 'List price', offer: 'Offer price' };
  let body = '';
  rows.forEach((r, i) => {
    const brk = i > 0 && rows[i - 1].k !== r.k ? ' class="firm-break"' : '';
    const bill = esc(r.src.billing) + `<span class="sub">${esc(BASIS[r.src.basis])}${r.src.sub ? ' · ' + esc(r.src.sub) : ''}</span>`;
    body += `<tr${brk}><td class="firm-c"><span class="pl-firm">${esc(FIRMS[r.k].name)}</span><b>${esc(r.label)}</b></td><td>${bill}</td>` +
      sizes.map((s) => `<td class="num">${r.bySize[s] ? esc(r.bySize[s]) : '<span class="faint">—</span>'}</td>`).join('') + '</tr>';
    const pct = r.src.basis !== 'list' || unconfirmed.has(r.k) || FIRMS[r.k].affiliatePending || refOnly(FIRMS[r.k]) ? null : champPct(r.k, r.src);
    if (pct) {
      body += `<tr class="champ"><td class="firm-c">With CHAMP (−${pct}%${CHAMP_ROW_IF[r.k] ? ', ' + esc(CHAMP_ROW_IF[r.k]) : ''})</td><td>Our math</td>` +
        sizes.map((s) => `<td class="num">${r.bySize[s] ? esc(money(Math.round(num(r.bySize[s]) * (100 - pct)) / 100)) : '<span class="faint">—</span>'}</td>`).join('') + '</tr>';
    }
  });
  const discounts = [ak, bk].map((k) => champNote(k, unconfirmed));
  const champRows = /<tr class="champ">/.test(body);
  const priceNotes = [ak, bk].filter((k) => PRICE_NOTE[k]).map((k) => `<p class="table-note">${esc(PRICE_NOTE[k])}</p>`).join('');
  return `<div class="table-wrap"><table class="data"><thead><tr><th scope="col">Plan</th><th scope="col">Billing</th>${sizes.map((s) => `<th scope="col">${s}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>` +
    `<p class="table-note">${esc(discounts.join('. '))}. ${champRows ? '"With CHAMP" rows are our arithmetic on the rate in each row; the' : 'The'} checkout price is what counts.</p>` + priceNotes;
}

/* ---------- link blocks (computed from the files on disk) ---------- */
function diskPages() {
  const dir = path.join(ROOT, 'vs');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.html') && f !== 'index.html').sort().map((f) => {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const m = html.match(/window\.PROPCHAMPS_VS\s*=\s*\[\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\]/);
    if (!m) return null;
    const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
    const meta = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
    const mod = (html.match(/"dateModified":"(\d{4}-\d{2}-\d{2})"/) || [])[1] || MODIFIED;
    return { file: 'vs/' + f, vsSlug: f.replace(/\.html$/, ''), pair: [m[1], m[2]], h1: plain(h1), meta: decode(meta), dateModified: mod };
  }).filter(Boolean);
}

function card(href, label) {
  return `<a class="more-card" href="${attr(href)}"><span>${esc(label)}</span><span class="arr">→</span></a>`;
}

function relatedHTML(vsSlug, ak, bk, disk) {
  const idx = (k) => ORDER.indexOf(k);
  const other = (p, k) => (p.pair[0] === k ? p.pair[1] : p.pair[0]);
  const seen = new Set([vsSlug]);
  const out = [];
  for (const k of [ak, bk]) {
    disk.filter((p) => !seen.has(p.vsSlug) && p.pair.includes(k))
      .sort((x, y) => idx(other(x, k)) - idx(other(y, k)))
      .forEach((p) => { seen.add(p.vsSlug); out.push(card('/vs/' + p.vsSlug, shortName(p.pair[0]) + ' vs ' + shortName(p.pair[1]))); });
  }
  if (exists('vs/index.html')) out.push(card('/vs/', 'All prop firm comparisons'));
  out.push(card('/compare', `Compare all ${ORDER.length} firms side by side`));
  return '\n' + out.map((x) => '      ' + x).join('\n') + '\n    ';
}

const SUBPAGES = [
  ['payout-rules', (n) => `${n} payout rules`],
  ['which-account-is-best', (n) => `Which ${n} account is best?`],
  ['promo-code', (n) => `${n} promo code`],
];
function subpages(k) {
  const dir = path.join(ROOT, 'firms', REVIEW_SLUG[k] || k);
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.html') && f !== 'index.html');
  const rank = (f) => { const i = SUBPAGES.findIndex((s) => s[0] + '.html' === f); return i < 0 ? 99 : i; };
  return files.sort((x, y) => rank(x) - rank(y) || x.localeCompare(y)).map((f) => {
    const slug = f.replace(/\.html$/, '');
    const known = SUBPAGES.find((s) => s[0] === slug);
    let label = known ? known[1](FIRMS[k].name) : '';
    if (!label) label = plain((fs.readFileSync(path.join(dir, f), 'utf8').match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || slug.replace(/-/g, ' '));
    return [reviewPath(k) + '/' + slug, label];
  });
}

const GUIDES = [
  ['/blog/apex-drawdown-explained', 'Apex trailing drawdown explained', (ks) => ks.includes('apex-trader')],
  ['/blog/prop-firm-drawdown-explained', 'Trailing drawdown: EOD vs intraday'],
  ['/blog/prop-firm-consistency-rules', 'Consistency rules at every firm'],
  ['/tools/prop-firm-consistency-calculator', 'Consistency rule calculator'],
  ['/blog/prop-firm-payout-caps', 'Payout caps at every futures firm'],
  ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'],
  ['/blog/prop-firm-news-trading-rules', 'News trading rules by firm'],
  ['/blog/how-many-prop-firm-accounts-can-you-have', 'How many accounts you can run'],
  ['/blog/what-is-a-daily-loss-limit', 'Daily loss limits explained'],
];
function deeperHTML(ak, bk) {
  const out = [];
  for (const k of [ak, bk]) {
    out.push(card(reviewPath(k), FIRMS[k].name + ' review'));
    subpages(k).forEach(([href, label]) => out.push(card(href, label)));
  }
  GUIDES.filter((g) => (!g[2] || g[2]([ak, bk])) && urlExists(g[0])).slice(0, 7).forEach((g) => out.push(card(g[0], g[1])));
  return '\n' + out.map((x) => '      ' + x).join('\n') + '\n    ';
}

/* ---------- fill pass ---------- */
function setBlock(html, name, content, file) {
  const re = new RegExp(`<!--g:${name}-->[\\s\\S]*?<!--/g:${name}-->`, 'g');
  if (!re.test(html)) return html;
  if (content == null) { console.warn(`  ! ${file}: <!--g:${name}--> has no spec — left empty`); content = ''; }
  return html.replace(re, () => `<!--g:${name}-->${content}<!--/g:${name}-->`);
}

function ensureMarkers(html) {
  html = html.replace(/<div class="vs-firms" id="vsFirms"><\/div>/, '<div class="vs-firms" id="vsFirms"><!--g:firms--><!--/g:firms--></div>');
  html = html.replace(/<div id="vsMatrix"><\/div>\s*<div class="matrix-note" id="vsMatrixNote"><\/div>/, '<!--g:matrix--><!--/g:matrix-->');
  return html;
}

function syncSchema(html) {
  const faqs = [];
  const re = /<details class="faq-item"><summary class="faq-q">([\s\S]*?)<span class="faq-toggle-icon">\+<\/span><\/summary>\s*<div class="faq-a">([\s\S]*?)<\/div>\s*<\/details>/g;
  let m;
  while ((m = re.exec(html))) faqs.push({ '@type': 'Question', name: plain(m[1]), acceptedAnswer: { '@type': 'Answer', text: plain(m[2]) } });
  return html.replace(/(<script type="application\/ld\+json">\s*)([\s\S]*?)(\s*<\/script>)/, (all, open, json, close) => {
    const data = JSON.parse(json);
    for (const g of data['@graph'] || []) {
      if (g['@type'] === 'FAQPage' && faqs.length) g.mainEntity = faqs;
      if (g['@type'] === 'BreadcrumbList' && exists('vs/index.html') && g.itemListElement[1]) {
        g.itemListElement[1] = { '@type': 'ListItem', position: 2, name: 'Comparisons', item: SITE + '/vs/' };
      }
    }
    return open + JSON.stringify(data) + close;
  });
}

/* Owner rule: a short commission line next to the firm CTAs (hero cards and pick cards). Removed and
   re-inserted on every run, so it is idempotent and the wording lives in one place (PCVS.DISCLOSURE). */
const DISCLOSURE_HTML = `<p class="vs-disclosure">${esc(PCVS.DISCLOSURE)} <a href="/methodology#disclosure">How we're paid</a></p>`;
function ensureDisclosure(html) {
  html = html.replace(/\n?[ \t]*<p class="vs-disclosure">[\s\S]*?<\/p>/g, '');
  html = html.replace(/(<div class="vs-firms" id="vsFirms"><!--g:firms-->[\s\S]*?<!--\/g:firms--><\/div>)/, `$1\n    ${DISCLOSURE_HTML}`);
  html = html.replace(/(<section class="block" id="pick">[\s\S]*?<div class="pick-grid">[\s\S]*?)(\n  <\/div>\n<\/section>)/, `$1\n    ${DISCLOSURE_HTML}$2`);
  return html;
}

function condLinks(html) {
  return html.replace(/<(a|span)( href="[^"]*")? data-pc-link="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g, (all, tag, href, url, rest, text) =>
    urlExists(url) ? `<a href="${url}" data-pc-link="${url}"${rest}>${text}</a>` : `<span data-pc-link="${url}"${rest}>${text}</span>`);
}

function fillPage(html, file, disk) {
  const m = html.match(/window\.PROPCHAMPS_VS\s*=\s*\[\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\]/);
  if (!m) return html;
  const [ak, bk] = [m[1], m[2]];
  const A = FIRMS[ak], B = FIRMS[bk];
  if (!A || !B) throw new Error(`${file}: unknown firm in PROPCHAMPS_VS`);
  const vsSlug = path.basename(file, '.html');
  const spec = TABLES[vsSlug] || {};
  html = ensureMarkers(html);
  html = setBlock(html, 'firms', PCVS.firmsHTML(A, B), file);
  html = setBlock(html, 'matrix', `<div id="vsMatrix">${PCVS.matrixHTML(A, B)}</div><div class="matrix-note" id="vsMatrixNote">${esc(PCVS.noteText(A, B))}</div>`, file);
  html = setBlock(html, 'rules', spec.plans ? rulesTable(spec.plans, ak, bk) : null, file);
  html = setBlock(html, 'payouts', spec.plans ? payoutsTable(spec.plans, ak, bk) : null, file);
  html = setBlock(html, 'prices', spec.prices ? pricesTable(spec.prices, ak, bk, spec) : null, file);
  html = setBlock(html, 'related', relatedHTML(vsSlug, ak, bk, disk), file);
  html = setBlock(html, 'deeper', deeperHTML(ak, bk), file);
  html = html.replace(/<img data-vs-logo="(a|b)"[^>]*>/g, (all, s) => { const F = s === 'a' ? A : B; return `<img data-vs-logo="${s}" src="${attr(F.logo)}" alt="${attr(F.name)} logo" width="38" height="38">`; });
  html = html.replace(/<a class="vs-cta" data-vs-cta="(a|b)"[^>]*>[\s\S]*?<\/a>/g, (all, s) => PCVS.ctaHTML(s, s === 'a' ? A : B));
  html = ensureDisclosure(html);
  html = condLinks(html);
  html = syncSchema(html);
  return html;
}

/* Keep what pc-build injected into an existing file (head assets, chrome, footer, icon versions). */
function carryChrome(html, old) {
  if (!old) return html;
  for (const [open, close] of [['<!-- pc:head', '<!-- /pc:head -->'], ['<!-- pc:chrome', '<!-- /pc:chrome -->'], ['<!-- pc:footer', '<!-- /pc:footer -->']]) {
    const a = old.indexOf(open), b = old.indexOf(close);
    const x = html.indexOf(open), y = html.indexOf(close);
    if (a < 0 || b < 0 || x < 0 || y < 0) continue;
    html = html.slice(0, x) + old.slice(a, b + close.length) + html.slice(y + close.length);
  }
  const v = old.match(/favicon-32x32\.png\?v=([0-9a-f]+)/);
  if (v) html = html.replace(/(\/(?:favicon-16x16|favicon-32x32|favicon-48x48|apple-touch-icon|icon-192|icon-512)\.png)(?=")/g, `$1?v=${v[1]}`);
  return html;
}

/* ============================================================
   PAGE TEMPLATE
   ============================================================ */
const HEAD_ICONS = `<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#0b0b12">`;
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">`;

function metaTags({ title, desc, ogTitle, ogDesc, url, type }) {
  return `<title>${esc(titleTag(title))}</title>
<meta name="description" content="${attr(desc)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${url}">
<meta property="og:site_name" content="PropChamps">
<meta property="og:title" content="${attr(ogTitle || title)}">
<meta property="og:description" content="${attr(ogDesc || desc)}">
<meta property="og:type" content="${type || 'article'}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="PropChamps — Independent prop firm research">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${OG_IMAGE}">
<meta name="twitter:title" content="${attr(ogTitle || title)}">
<meta name="twitter:description" content="${attr(ogDesc || desc)}">`;
}

function page(c) {
  const A = FIRMS[c.a], B = FIRMS[c.b];
  const nameA = c.nameA || A.name, nameB = c.nameB || B.name;
  const url = `${SITE}/vs/${c.vsSlug}`;
  const published = c.datePublished || PUBLISHED;
  const modified = c.dateModified || MODIFIED;
  const schema = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', '@id': url + '#article', headline: c.title, description: c.metaDesc, image: SITE + '/og-image.jpg', datePublished: published, dateModified: modified, inLanguage: 'en', author: { '@type': 'Organization', name: 'PropChamps', url: SITE }, publisher: { '@type': 'Organization', name: 'PropChamps', url: SITE, logo: { '@type': 'ImageObject', url: SITE + '/logos/pc-logo.png' } }, about: [{ '@type': 'Organization', name: A.name }, { '@type': 'Organization', name: B.name }], mainEntityOfPage: { '@type': 'WebPage', '@id': url } },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Comparisons', item: SITE + '/vs/' }, { '@type': 'ListItem', position: 3, name: nameA + ' vs ' + nameB }] },
    { '@type': 'FAQPage', '@id': url + '#faq', mainEntity: [] },
  ] };
  const bullets = (arr) => arr.map((x) => `<li>${x}</li>`).join('');
  const nav = [['verdict', 'The verdict'], ['comparison', 'Side by side'], ['plans', 'Plan by plan'], ['price', 'Price'], ['payouts', 'Payouts'],
    ...(c.extra || []).map((x) => [x.id, x.nav]), ['pick', 'Which to pick'], ['faq', 'FAQ']];
  const block = (id, eyebrow, h2, inner, cls) => `<section class="block${cls ? ' ' + cls : ''}" id="${id}">
  <div class="container">
    <div class="section-eyebrow">${eyebrow}</div>
    <h2 class="section-h2">${h2}</h2>
${inner}
  </div>
</section>`;
  const prose = (html) => (html ? `    <div class="block-prose">${html}</div>\n` : '');
  const after = (html) => (html ? `    <div class="block-prose after-table">${html}</div>\n` : '');
  const keyDiffs = c.keyDiffs ? `\n      <ul class="keydiffs">${c.keyDiffs.map(([k, v]) => `<li><b>${k}</b><span>${v}</span></li>`).join('')}</ul>` : '';
  const matchups = c.plans.matchups ? `    <div class="matchups">\n${c.plans.matchups.map((x) => `      <div class="matchup"><h3>${x.t}</h3><p class="matchup-tag">${x.tag}</p><p>${x.d}</p></div>`).join('\n')}\n    </div>\n` : '';
  const faqHtml = c.faq.map((f) => `      <details class="faq-item"><summary class="faq-q">${esc(f.q)} <span class="faq-toggle-icon">+</span></summary>\n        <div class="faq-a">${f.a}</div>\n      </details>`).join('\n');
  const extra = (c.extra || []).map((x) => block(x.id, x.eyebrow, x.h2, prose(x.html))).join('\n\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${HEAD_ICONS}
${metaTags({ title: c.title, desc: c.metaDesc, ogDesc: c.ogDesc, url })}
<script type="application/ld+json">
${JSON.stringify(schema)}
</script>
${FONTS}
<link rel="stylesheet" href="/vs/vs.css">
<!-- pc:head --><!-- /pc:head -->
</head>
<body>
<!-- pc:chrome --><!-- /pc:chrome -->

<section class="hero">
  <div class="bg-stack"></div>
  <div class="container">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><a data-pc-link="/vs/">Comparisons</a><span aria-hidden="true">/</span><span>${esc(shortName(c.a))} vs ${esc(shortName(c.b))}</span></nav>
    <div class="hero-eyebrow">Head-to-head · ${YEAR}</div>
    <h1>${esc(nameA)} <span class="vs">vs</span> ${esc(nameB)}</h1>
    <p class="hero-sub">${esc(c.heroSub)}</p>
    <p class="hero-meta">Updated ${fmtDate(modified)} · <a href="/methodology">How we audit</a> · <a href="/audit-log">Rule changes</a></p>
    <div class="vs-firms" id="vsFirms"><!--g:firms--><!--/g:firms--></div>
  </div>
</section>

<nav class="section-nav" id="sectionNav" aria-label="On this page">
  <div class="container">
    <span class="section-nav-label">Jump to</span>
${nav.map(([id, label]) => `    <a class="section-nav-link" href="#${id}">${esc(label)}</a>`).join('\n')}
  </div>
</nav>

<section class="block verdict" id="verdict">
  <div class="container">
    <div class="verdict-wrap">
      <div class="section-eyebrow">The bottom line</div>
      <h2 class="section-h2">The short version.</h2>
${c.verdict.map((p) => `      <p>${p}</p>`).join('\n')}
      <div class="verdict-callout">
        <div class="verdict-callout-label">In one line</div>
        <p>${c.callout}</p>
      </div>${keyDiffs}
    </div>
  </div>
</section>

${block('comparison', 'Side by side', `${esc(nameA)} vs ${esc(nameB)}, compared.`, `    <p class="section-intro">${c.matrixIntro || "Each firm's headline plan, row by row. Highlighted rows are where the two differ; the plan-by-plan tables below cover every account type."}</p>
    <div class="matrix-wrap"><!--g:matrix--><!--/g:matrix--></div>`)}

${block('plans', 'Plan by plan', c.plans.h2, prose(c.plans.intro) + matchups + `    <!--g:rules--><!--/g:rules-->\n` + after(c.plans.after))}

${block('price', 'Cost', c.prices.h2, prose(c.prices.intro) + `    <!--g:prices--><!--/g:prices-->\n` + after(c.prices.after))}

${block('payouts', 'Getting paid', c.payouts.h2, prose(c.payouts.intro) + `    <!--g:payouts--><!--/g:payouts-->\n` + after(c.payouts.after))}
${extra ? '\n' + extra + '\n' : ''}
<section class="block" id="pick">
  <div class="container">
    <div class="section-eyebrow">Make the call</div>
    <h2 class="section-h2">Which one should you pick?</h2>
    <p class="section-intro">${c.pickIntro}</p>
    <div class="pick-grid">
      <div class="pick-card">
        <div class="pick-card-head"><img data-vs-logo="a" src="" alt=""><div><h3 data-vs-name="a">${esc(A.name)}</h3><div class="pick-tag">${esc(c.pickA.tag)}</div></div></div>
        <ul class="pick-list">${bullets(c.pickA.bullets)}</ul>
        <a class="vs-cta" data-vs-cta="a" href="#">Visit ${esc(A.name)}</a>
      </div>
      <div class="pick-card">
        <div class="pick-card-head"><img data-vs-logo="b" src="" alt=""><div><h3 data-vs-name="b">${esc(B.name)}</h3><div class="pick-tag">${esc(c.pickB.tag)}</div></div></div>
        <ul class="pick-list">${bullets(c.pickB.bullets)}</ul>
        <a class="vs-cta" data-vs-cta="b" href="#">Visit ${esc(B.name)}</a>
      </div>
    </div>
  </div>
</section>

<section class="block" id="faq">
  <div class="container">
    <div class="section-eyebrow">Frequently asked</div>
    <h2 class="section-h2">${esc(nameA)} vs ${esc(nameB)}: quick answers.</h2>
    <div class="faq-list">
${faqHtml}
    </div>
  </div>
</section>

<section class="block" id="more">
  <div class="container">
    <div class="section-eyebrow">Keep comparing</div>
    <h2 class="section-h2">More head-to-heads.</h2>
    <div class="more-grid"><!--g:related--><!--/g:related--></div>
  </div>
</section>

<section class="block" id="deeper">
  <div class="container">
    <div class="section-eyebrow">Go deeper</div>
    <h2 class="section-h2">Reviews, rules and guides.</h2>
    <div class="deeper-grid"><!--g:deeper--><!--/g:deeper--></div>
  </div>
</section>

<section class="cta-band">
  <div class="container">
    <div class="cta-card">
      <h2>Read the full reviews.</h2>
      <p>Check each firm's full rulebook and current pricing before you buy, or line them up against the rest of the field.</p>
      <div class="cta-row">
        <a class="btn-primary" href="${reviewPath(c.a)}">${esc(A.name)} review</a>
        <a class="btn-ghost" href="${reviewPath(c.b)}">${esc(B.name)} review</a>
      </div>
    </div>
  </div>
</section>

<!-- pc:footer --><!-- /pc:footer -->

<script>window.PROPCHAMPS_VS = ["${c.a}","${c.b}"];</script>
<script src="/data/firms.js"></script>
<script src="/vs/vs.js"></script>
</body>
</html>
`;
}

/* ============================================================
   HUB — vs/index.html
   ============================================================ */
function hubPage(disk) {
  const url = SITE + '/vs/';
  const byPair = new Map();
  for (const p of disk) { byPair.set(p.pair[0] + '|' + p.pair[1], p); byPair.set(p.pair[1] + '|' + p.pair[0], p); }
  const total = (ORDER.length * (ORDER.length - 1)) / 2;
  const built = disk.filter((p) => ORDER.includes(p.pair[0]) && ORDER.includes(p.pair[1])).length;
  /* Counts come from the files on disk, so the title and meta stay true as pairs ship (title <= 60, meta <= 155). */
  const longTitle = `Futures Prop Firm Comparisons: ${disk.length} Head-to-Heads Side by Side`;
  const title = longTitle.length <= 60 ? longTitle : `Futures Prop Firm Comparisons: ${disk.length} Head-to-Heads`;
  const desc = `Apex vs Lucid, Tradeify vs Take Profit Trader, FundedNext vs MFF and ${Math.max(0, disk.length - 3)} more: plans, prices, drawdown and payout caps side by side, with our pick.`;
  /* Multi-asset firms (firms.js assetClass) sit in the matrix too, but are labelled as not CME futures. */
  const multi = ORDER.filter((k) => FIRMS[k].assetClass === 'multi-asset');
  const futuresN = ORDER.length - multi.length;
  const multiNames = multi.map((k) => FIRMS[k].name).join(' and ');
  const auditSet = multi.length
    ? `the ${ORDER.length} prop firms we audit: ${futuresN} futures firms and ${multiNames}, ${multi.length === 1 ? 'a multi-asset firm whose accounts trade' : 'multi-asset firms whose accounts trade'} perpetual contracts, not CME futures`
    : `the ${ORDER.length} futures prop firms we audit`;
  const multiIntro = multi.length ? ` ${multiNames} ${multi.length === 1 ? 'is' : 'are'} multi-asset (perpetual contracts, not CME futures), so a pair with ${multi.length === 1 ? 'it' : 'one'} compares different markets.` : '';
  const multiChip = (k) => (FIRMS[k].assetClass === 'multi-asset' ? '<span class="vs-chip">Multi-asset · not CME futures</span>' : '');
  const noPairText = (k) => (FIRMS[k].assetClass === 'multi-asset'
    ? `${FIRMS[k].name} trades perpetual contracts, not CME futures, so we haven't paired it with a futures firm yet. Read the full review, or line it up against every firm on the comparison chart.`
    : `Read the full ${FIRMS[k].name} review, or line it up against every firm on the comparison chart.`);
  const head = ORDER.map((k) => `<th scope="col">${esc(shortName(k))}</th>`).join('');
  const rows = ORDER.map((r) => `<tr><th scope="row">${esc(shortName(r))}</th>` + ORDER.map((c) => {
    if (r === c) return '<td class="self" aria-label="same firm"></td>';
    const p = byPair.get(r + '|' + c);
    return p ? `<td><a href="/vs/${p.vsSlug}" aria-label="${attr(shortName(p.pair[0]) + ' vs ' + shortName(p.pair[1]))}">Compare</a></td>` : '<td class="none" aria-label="not covered yet">·</td>';
  }).join('') + '</tr>').join('\n');
  const groups = ORDER.map((k) => {
    const mine = disk.filter((p) => p.pair.includes(k)).sort((x, y) => ORDER.indexOf(x.pair[0] === k ? x.pair[1] : x.pair[0]) - ORDER.indexOf(y.pair[0] === k ? y.pair[1] : y.pair[0]));
    const blurb = (m) => m.replace(/\s+(?:Rules and our pick|Our pick|Side by side|Compared)\.$/, '');
    const cards = mine.map((p) => `        <a class="hub-card" href="/vs/${p.vsSlug}"><b>${esc(p.h1)}</b><span>${esc(blurb(p.meta))}</span><span class="hub-upd">Updated ${fmtDate(p.dateModified)}</span></a>`);
    if (!mine.length) cards.push(`        <a class="hub-card muted" href="${reviewPath(k)}"><b>No head-to-head yet</b><span>${esc(noPairText(k))}</span></a>`);
    return `    <div class="hub-group" id="${vsSlugOf(k)}">
      <h3><img src="${attr(FIRMS[k].logo)}" alt="" width="32" height="32"><a href="${reviewPath(k)}">${esc(FIRMS[k].name)}</a> ${multiChip(k)}<small>${mine.length} comparison${mine.length === 1 ? '' : 's'}</small></h3>
      <div class="hub-cards">
${cards.join('\n')}
      </div>
    </div>`;
  }).join('\n');
  const schema = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': url + '#page', url, name: title, description: desc, inLanguage: 'en', isPartOf: { '@type': 'WebSite', name: 'PropChamps', url: SITE }, dateModified: disk.reduce((m, p) => (p.dateModified > m ? p.dateModified : m), MODIFIED),
      mainEntity: { '@type': 'ItemList', numberOfItems: disk.length, itemListElement: disk.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.h1, url: `${SITE}/vs/${p.vsSlug}` })) } },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Comparisons' }] },
  ] };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${HEAD_ICONS}
${metaTags({ title, desc, url, type: 'website' })}
<script type="application/ld+json">
${JSON.stringify(schema)}
</script>
${FONTS}
<link rel="stylesheet" href="/vs/vs.css">
<!-- pc:head --><!-- /pc:head -->
</head>
<body>
<!-- pc:chrome --><!-- /pc:chrome -->

<section class="hero">
  <div class="bg-stack"></div>
  <div class="container">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><span>Comparisons</span></nav>
    <div class="hero-eyebrow">Head-to-heads · ${YEAR}</div>
    <h1>Futures prop firm comparisons</h1>
    <p class="hero-sub">Every head-to-head we publish between ${esc(auditSet)}. Each one compares the plans, prices, payout rules and caps side by side, with the numbers taken from our firm database.</p>
    <div class="hub-stats"><span class="hub-stat"><b>${built}</b> of ${total} pairs covered</span><span class="hub-stat"><b>${ORDER.length}</b> firms audited</span><span class="hub-stat">Updated <b>${fmtDate(MODIFIED)}</b></span></div>
  </div>
</section>

<section class="block" id="matrix">
  <div class="container">
    <div class="section-eyebrow">Find a matchup</div>
    <h2 class="section-h2">Every pair, at a glance.</h2>
    <p class="section-intro">Pick a firm on the left and a rival along the top. Pairs we haven't written up yet are marked with a dot; you can still <a href="/compare" style="color:var(--lime-text);border-bottom:1px solid var(--border-lime)">compare any two firms</a> on the comparison chart.${esc(multiIntro)}</p>
    <div class="table-wrap"><table class="pairs"><thead><tr><th scope="col"><span class="faint">Firm</span></th>${head}</tr></thead><tbody>
${rows}
</tbody></table></div>
  </div>
</section>

<section class="block" id="by-firm">
  <div class="container">
    <div class="section-eyebrow">By firm</div>
    <h2 class="section-h2">Comparisons by firm.</h2>
${groups}
  </div>
</section>

<section class="cta-band">
  <div class="container">
    <div class="cta-card">
      <h2>Comparing more than two?</h2>
      <p>The comparison chart lines up every plan at every firm we cover, or start with the ranked list of firms.</p>
      <div class="cta-row">
        <a class="btn-primary" href="/compare">Open the comparison chart</a>
        <a class="btn-ghost" href="/firms/">See every firm</a>
      </div>
    </div>
  </div>
</section>

<!-- pc:footer --><!-- /pc:footer -->
</body>
</html>
`;
}

/* ============================================================
   CONFIGS — generated pages (bespoke prose; numbers from data/firms.js)
   Prose may use <a data-pc-link="/path">…</a> for links to pages that may not exist yet.
   ============================================================ */
const CONFIGS = [
  /* ---------------- WAVE 1 (P0) ---------------- */
  {
    vsSlug: 'lucid-trading-vs-tradeify', a: 'lucid-trading', b: 'tradeify', wave: 1, datePublished: '2026-10-23', dateModified: '2026-12-29',
    title: 'Lucid Trading vs Tradeify (2026): Which Futures Firm Wins?',
    metaDesc: 'Lucid Pro, Flex, Daily & Direct vs Tradeify Growth Gauntlet, Select, Lightning & Miami: daily loss limits, consistency, payout caps and prices.',
    ogDesc: 'Plan by plan: Lucid Pro, Flex, Daily and Direct vs Tradeify Growth Gauntlet, Select, Lightning and Miami Plan V3.',
    heroSub: 'Both pay 90/10 on sim-funded accounts, both sell one-time plans and each has a daily-payout plan and a no-evaluation plan. The differences are in the daily loss limit, the consistency rules, the payout caps and the price.',
    verdict: [
      `<strong>Lucid Trading</strong> is the more configurable of the two. On Pro, Flex and Daily you choose at purchase whether the daily loss limit is on (Lucid's default and cheaper build, with on-demand payouts once funded) or off (a higher price). The Pro evaluation has no consistency rule, so it can be passed in a day, and LucidDaily lets you request a payout every day with no per-payout cap above the buffer. The trade-offs: funded Pro accounts check 40% consistency, LucidDaily's funded drawdown is intraday unless you pay for the end-of-day option, red-folder news is a hard breach on LucidDaily, and you can hold at most 5 funded accounts per household across every Lucid type (and 10 Lucid accounts in all).`,
      `<strong>Tradeify</strong> is the simpler buy. Every plan is a one-time payment with no activation fee, and the Select evaluation has no daily loss limit on 25K to 150K. Once you pass Select you choose Daily payouts (capped at $600 to $2,500 per payout) or Flex (no DLL on 25K to 150K, 50% of profit up to $1,250 to $4,500 every 5 winning days). The Growth Gauntlet, which replaced the Growth evaluation on Dec 20, 2026, has no evaluation consistency rule or minimum days, but it has a soft DLL, a 40% funded rule, flat payout caps and closes after its 5th payout. Tradeify publishes a $500M+ payout total (its homepage, Dec 29, 2026); we haven't verified Lucid's figure.`,
    ],
    callout: 'Want a <strong>choice over the daily loss limit</strong> and <strong>daily payouts with no per-payout cap</strong>? Lucid. Want a <strong>no-DLL evaluation</strong> and a <strong>funded path with no DLL</strong>? Tradeify Select.',
    keyDiffs: [
      ['Daily loss limit', 'Lucid: on by default on Pro, Flex and Daily ($600 to $2,700), or off for a higher price; Direct has one from 50K. Tradeify: the Growth Gauntlet has a soft DLL at every size; Select has none in the evaluation or on the Flex path (25K to 150K); on Miami Plan V3 you choose none or soft.'],
      ['Consistency', 'Lucid Pro and the Tradeify Growth Gauntlet: none in the evaluation, 40% funded. Lucid Flex and Tradeify Select: 40% in the evaluation by default, none funded.'],
      ['Daily payouts', 'LucidDaily: no per-payout cap above the buffer. Tradeify Select Daily: $600 to $2,500 per payout. Tradeify Miami Plan V3 also pays daily (micros only; 10% of each payout goes to a live fund).'],
      ['No evaluation', 'Lucid Direct and Tradeify Lightning: the same first-payout profit goals and the same caps for payouts 1-3.'],
      ['Price at 50K', 'Lucid Pro: $181.43 list (Dec 29, 2026), $90.72 with CHAMP (50% off at our Nov 30, 2026 checkout; our math). Tradeify Growth Gauntlet: $136 list, $95.20 with CHAMP (30% off in Tradeify\'s Dec 29, 2026 checkout preview; our math).'],
      ['Platforms', 'Lucid: Tradovate, NinjaTrader, TradingView, TradeSea, MotiveWave, Quantower and six more CQG and Rithmic platforms. Tradeify: Tradovate (with NinjaTrader and TradingView), Rithmic (Tradesea, Quantower, Sierra Chart and R|Trader), WealthCharts and Tradeify Terminal; the Gauntlet runs on Tradovate (Tradeify\'s homepage also lists Tradeify Terminal for it) and Miami on Tradovate only.'],
    ],
    plans: {
      h2: 'Plan by plan: which Lucid account matches which Tradeify account?',
      intro: '<p>Each firm sells four main ways in, and they pair up neatly. Tradeify also sells a permanent Select 300K and Miami Plan V3 (10K to 50K, micros only, daily payouts, with the target, split and DLL chosen at purchase). The cards match the core plans; the tables below give every plan\'s rules and payouts by size.</p>',
      matchups: [
        { t: 'Lucid Pro <span class="v">vs</span> Tradeify Growth Gauntlet', tag: '1-day-pass evaluations', d: 'Neither checks consistency in the evaluation or sets a minimum day count. Pro\'s DLL is on by default ($600 to $2,700) and can be switched off for a higher price; the Gauntlet has a soft DLL at every size ($300 to $3,750). Once funded, both check 40% consistency. Pro\'s 25K target is lower ($1,250 vs $1,500); the Gauntlet also comes in 10K and gives more drawdown at 100K and 150K ($3,500 and $5,000 vs $3,000 and $4,500). The Gauntlet pays every 3 days with flat caps ($500 to $2,500), closes after its 5th payout and has no resets.' },
        { t: 'Lucid Flex <span class="v">vs</span> Tradeify Select Flex', tag: 'No consistency rule once funded', d: 'Both evaluations check 40% consistency by default and neither checks it once funded; Lucid sells a 50% add-on, and Tradeify a 50% add-on and a cheaper 30% option. Lucid Flex pays 50% of profit, up to $1,000 to $3,000, after 5 profit days, for up to 5 payouts, then you join Lucid’s live review pool (Lucid’s Flex article says you are moved live). Select Flex has no DLL in the evaluation or when funded on 25K to 150K and caps each payout at $1,250 to $4,500.' },
        { t: 'LucidDaily <span class="v">vs</span> Tradeify Select Daily', tag: 'Daily payouts', d: 'LucidDaily lets you request daily once your profit clears the buffer, with no per-payout cap; reaching the max daily sim profit ($6K to $12K) puts you in line for live (Lucid’s articles differ on whether it is automatic). Its funded drawdown is intraday by default (end-of-day costs more and needs an end-of-day evaluation). Select Daily caps each payout at $600 to $2,500, adds a funded DLL ($500 to $1,750) and keeps end-of-day drawdown.' },
        { t: 'Lucid Direct <span class="v">vs</span> Tradeify Lightning', tag: 'No evaluation', d: 'Almost the same design: a $1,500 / $3,000 / $6,000 / $9,000 profit goal before the first payout, 20% consistency to start (Lightning rises to 25%, then 30%) and the same caps for payouts 1-3. Lightning\'s minimum request is $1,000 against Lucid\'s $500. Drawdown matches from 25K to 100K (Lightning 100K accounts bought from Nov 23, 2026 have $3,500), and Lightning gives a little more at 150K ($5,250 vs $5,000).' },
      ],
    },
    prices: {
      h2: 'Lucid Trading vs Tradeify price',
      intro: '<p><strong>Both firms charge one time, with no activation fee on Tradeify\'s plans or on Lucid\'s evaluations.</strong> The prices below are list prices read on each firm\'s site on Dec 29, 2026: Lucid\'s with the daily loss limit on (its default and cheaper build; Lucid raised Pro, Flex and Daily on Dec 15-16), Tradeify\'s Select at the default 40% consistency. Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout and 30% off every Tradeify plan in Tradeify\'s own checkout price preview on Dec 29, 2026; the "with CHAMP" rows are our arithmetic on those rates.</p>',
      after: '<p>At 50K, Lucid Flex is $64.22 and Lucid Pro $90.72 with CHAMP, against $95.20 for the Tradeify Growth Gauntlet and $121.80 for Select (our math). Resets aren\'t discounted by codes at either firm, and the Gauntlet has none (you buy a new account): Select resets cost $75 to $239 in Tradeify\'s help center (its homepage shows slightly different figures), against $82 to $263 on Lucid Pro and $54 to $232 on Flex. Compare the totals on the <a href="/deals">deals page</a>.</p>',
    },
    payouts: {
      h2: 'Lucid vs Tradeify payout rules and caps',
      intro: '<p><strong>Which pays out faster?</strong> On paper, the daily plans: LucidDaily, Tradeify Select Daily and Tradeify Miami Plan V3 all let you request every day. Lucid\'s other plans have no fixed payout window (you request once the profit goal, profit days or consistency rule is met), and with the DLL on, funded Pro accounts can request on demand. Tradeify\'s Growth Gauntlet pays every 3 days, Select Flex after 5 winning days, and Lightning has no minimum day count (it\'s marketed as 5-day payouts). Lucid says approved funds go out within 2 business days; Tradeify says payouts are usually processed within 24 hours of approval. Both firms pay the trader 90% on their main plans (on Miami you choose 70%, 80% or 90%).</p>',
      after: '<p>Lucid Pro\'s cap goes up after the first payout, while the Tradeify Growth Gauntlet\'s caps are flat ($500 to $2,500) and the account closes after its 5th payout. Tradeify\'s biggest cap is on the Select 300K Flex path, up to $10,000 per payout. LucidDaily has no per-payout cap above the buffer, but reaching the max daily sim profit puts the account in line for live.</p>',
    },
    extra: [{ id: 'limits', nav: 'Accounts & platforms', eyebrow: 'Fine print', h2: 'Account limits, copy trading and platforms', html: '<p><strong>How many accounts?</strong> Lucid allows up to 5 funded accounts per household, counting every Lucid type together (for example 3 Direct and 2 Pro), and no more than 10 accounts in total across evaluations and funded accounts; it permits trade copiers. Tradeify allows 5 sim-funded accounts per household in any mix (at most 3 Select 300K), plus up to 5 active Growth Gauntlets, so 10 in total; residents of some countries must pass identity verification before they get a funded account. Copying your own trades across your own Tradeify accounts in the same direction is allowed, and copying between people isn\'t.</p><p><strong>Platforms.</strong> Lucid runs on Tradovate, NinjaTrader, TradingView, TradeSea, MotiveWave and Quantower, plus six more CQG and Rithmic platforms. Tradeify runs on Tradovate (with NinjaTrader and TradingView), Rithmic (Tradesea, Quantower, Sierra Chart and R|Trader), WealthCharts and Tradeify Terminal; the Gauntlet runs on Tradovate (Tradeify\'s homepage also lists Tradeify Terminal for it) and Miami Plan V3 on Tradovate only.</p><p><strong>Trading rules worth knowing.</strong> Lucid requires Pro, Flex and Direct positions flat by 4:45 PM EST, bans hedging and microscalping and LucidDaily treats red-folder news as a hard breach on funded accounts. Tradeify closes positions at 4:45 PM ET and bans hedging, including against your accounts at other firms; on funded accounts, more than half of your trades and profit must come from trades held longer than 10 seconds, and you must trade at least once a week.</p>' }],
    pickIntro: 'Both pay 90/10 and both have daily-payout and no-evaluation plans. The choice comes down to the daily loss limit, the caps and the price.',
    pickA: { tag: 'Pick for flexibility + daily payouts', bullets: ['You want to choose whether the daily loss limit is on (Pro, Flex, Daily)', 'You want daily payouts with no per-payout cap above the buffer (LucidDaily)', 'You trade on MotiveWave, Bookmap, ATAS or another platform Tradeify doesn\'t list', 'You want a lower 25K target ($1,250 on Pro)'] },
    pickB: { tag: 'Pick for a no-DLL eval + one simple price', bullets: ['You want an evaluation with no daily loss limit (Select, 25K to 150K)', 'You want a funded path with no DLL (Select Flex)', 'You want a 300K account (Select 300K)', 'You want a published payout record ($500M+, Dec 29, 2026)'] },
    faq: [
      { q: 'Is Lucid Trading or Tradeify better?', a: 'It depends on the plan. For a 1-day-pass evaluation, <strong>Lucid Pro</strong> lets you switch the DLL off and has a lower 25K target, while the <strong>Tradeify Growth Gauntlet</strong> is cheaper and comes in 10K, but has flat payout caps and closes after 5 payouts; both check 40% consistency once funded. For daily payouts, LucidDaily has no per-payout cap above the buffer; Tradeify Select Daily caps each payout at $600 to $2,500 but keeps end-of-day drawdown. For no-evaluation accounts, Lucid Direct and Tradeify Lightning are close to identical.' },
      { q: 'Which is cheaper, Lucid or Tradeify?', a: 'It depends on the plan. CHAMP took <strong>50% off</strong> every Lucid account at our Nov 30, 2026 checkout, which puts a 50K Lucid Pro at <strong>$90.72</strong> and Flex at $64.22 on Lucid\'s Dec 29, 2026 list prices (our math). At Tradeify, CHAMP took <strong>30% off</strong> every plan in Tradeify\'s own checkout price preview on Dec 29, 2026, which puts a 50K Growth Gauntlet at <strong>$95.20</strong> on its $136 list price and a 10K Gauntlet at $32.20. Lucid Flex and Daily are cheaper than the Gauntlet at 25K to 150K. All are one-time, with no activation fee on these plans. Compare the totals at checkout or on the <a href="/deals">deals page</a>.' },
      { q: 'Which pays out faster, Lucid or Tradeify?', a: 'Both have daily-payout plans: <strong>LucidDaily</strong>, and <strong>Tradeify Select Daily</strong> and Miami Plan V3. On their other plans, Lucid has no fixed payout window (you request once you\'re eligible), while Tradeify\'s Growth Gauntlet pays every 3 days and Select Flex after 5 winning days. Lucid says approved funds go out within 2 business days; Tradeify says payouts are usually processed within 24 hours of approval.' },
      { q: 'Does Lucid or Tradeify have a daily loss limit?', a: 'Lucid\'s DLL is <strong>on by default</strong> on Pro, Flex and Daily ($600 to $2,700) and can be switched off at purchase for a higher price; Direct has one from 50K up. At Tradeify, the Growth Gauntlet has a soft DLL at every size, the Select evaluation and the Select Flex path have none on 25K to 150K, Select Daily (funded), Select 300K and Lightning (50K and up) have one, and Miami Plan V3 lets you choose none or soft. More in <a href="/blog/what-is-a-daily-loss-limit">daily loss limits explained</a>.' },
      { q: 'Lucid Flex vs the Tradeify Growth Gauntlet: which is better?', a: 'They suit different traders. <strong>Lucid Flex</strong> checks 40% consistency in the evaluation and none once funded, and pays 50% of profit (up to $1,000 to $3,000) after 5 profit days. The <strong>Tradeify Growth Gauntlet</strong> has no consistency rule in the evaluation but 40% once funded, a soft DLL at every size, a payout every 3 days with flat caps of $500 to $2,500, and it closes after its 5th payout. Tradeify\'s old Growth evaluation is no longer sold (Legacy Growth, existing accounts only).' },
      { q: 'Tradeify vs Lucid vs Apex: which should I pick?', a: 'Apex Trader Funding pays 100% of each approved payout after 5 qualifying days, and CHAMP took 90% off its evaluations at our Oct 27, 2026 checkout (not activation fees or resets), but it closes a funded account after 6 payouts and checks 50% consistency. Compare it directly in <a href="/vs/apex-trader-funding-vs-lucid-trading">Apex vs Lucid Trading</a> and <a href="/vs/apex-trader-funding-vs-tradeify">Apex vs Tradeify</a>.' },
    ],
  },

  /* ---------------- existing generated pages (wave 1 upgrades) ---------------- */
  {
    vsSlug: 'apex-trader-funding-vs-lucid-trading', a: 'apex-trader', b: 'lucid-trading', wave: 1, dateModified: '2026-12-29',
    title: 'Apex vs Lucid Trading (2026): Price, Drawdown, Payouts',
    metaDesc: 'Apex: one-time evals, 100% payouts after 5 qualifying days, 6 per account. Lucid: 90/10, EOD drawdown, a DLL you can switch off and daily payouts.',
    ogDesc: 'Price, drawdown, payout caps and plans compared head-to-head.',
    heroSub: 'Apex keeps none of your approved payouts and sells one-time evaluations; Lucid pays 90/10 across four one-time plan types, with a daily loss limit you can switch off and a daily-payout plan. Here\'s how they compare, plan by plan.',
    verdict: [
      `<strong>Apex Trader Funding</strong> sells one-time evaluations with no rebill, and code CHAMP took 90% off them at our Oct 27, 2026 checkout (codes don't cover the PA activation fee or resets). Apex runs frequent site-wide sales, and its prices and activation fees change during them. Funded accounts (PAs) keep 100% of each approved payout, after 5 qualifying days per payout, with a 50% consistency rule and a per-payout cap that rises over a maximum of 6 payouts. You choose Intraday Trail (no DLL in the evaluation) or EOD Trail (end-of-day drawdown with a $500 to $2,000 evaluation DLL); both pass in a day, and every PA uses a tiered, soft DLL once funded.`,
      `<strong>Lucid Trading</strong> pays 90/10 but gives you more ways to get paid: Pro and Direct on request once you're eligible (no fixed window), Flex after 5 profit days and LucidDaily every day with no per-payout cap above the buffer. Pro, Flex and Direct use end-of-day drawdown, the DLL on Pro, Flex and Daily is on by default and can be switched off for a higher price, and the evaluations have free activation. CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. Where Apex closes a PA after 6 payouts, payout 5 puts Lucid Pro and Direct accounts in the live review pool.`,
    ],
    callout: 'Want <strong>100% payouts</strong>, and fine with 50% consistency and a 6-payout limit? Apex. Want <strong>end-of-day drawdown, a choice over the DLL and daily payouts</strong>? Lucid.',
    keyDiffs: [
      ['Split', 'Apex: 100% of each approved payout. Lucid: 90/10 on every plan.'],
      ['Payout timing', 'Apex: after 5 qualifying days per payout, up to weekly. Lucid: on request (Pro, Direct), after 5 profit days (Flex) or daily (LucidDaily).'],
      ['Funded consistency', 'Apex: 50%. Lucid: Pro 40%, Direct 20%, Flex and Daily none.'],
      ['Drawdown', 'Apex: Intraday Trail or EOD Trail, $1,000 to $4,000. Lucid: end-of-day on Pro, Flex and Direct ($1,000 to $4,500 on Pro).'],
      ['Payouts per account', 'Apex: up to 6 per PA, then it closes. Lucid: payout 5 puts Pro and Direct accounts in the live review pool.'],
      ['Price at 50K', 'Apex Intraday Trail: $249 list between its sales (Dec 26-27, 2026), $24.90 with CHAMP (90% off at our Oct 27, 2026 checkout; our math), plus a $79 PA activation fee (Dec 21-27, 2026). Lucid Pro: $181.43 list (Dec 29, 2026), $90.72 with CHAMP (50% off at our Nov 30, 2026 checkout; our math).'],
    ],
    plans: {
      h2: 'Plan by plan: Apex Intraday and EOD Trail vs Lucid',
      intro: '<p>Apex sells one evaluation in two drawdown styles, each as a Standard build (plus a funded activation fee after you pass) or a No-Activation-Fee build. It also sells a limited-time $50K Instant account ($1,790 list in late December 2026). Lucid sells four plan types. These are the matchups that matter.</p>',
      matchups: [
        { t: 'Apex <span class="v">vs</span> Lucid Pro', tag: '1-day-pass evaluations', d: 'The same 50K target ($3,000) and drawdown ($2,000), and neither checks consistency in the evaluation. Apex\'s 25K target is higher ($1,500 vs $1,250) and its 150K drawdown lower ($4,000 vs $4,500). Funded, Apex checks 50% consistency and pays 100%; Lucid Pro checks 40% and pays 90/10. First-payout caps: Apex $1,000 / $1,500 / $2,000 / $2,500, Lucid Pro $1,000 / $2,000 / $2,500 / $3,000.' },
        { t: 'Intraday or EOD Trail <span class="v">vs</span> Lucid\'s DLL choice', tag: 'The daily loss limit', d: 'Apex makes you choose up front: Intraday Trail has no DLL in the evaluation but trails your intraday high; EOD Trail only moves at the close but adds a $500 to $2,000 evaluation DLL. Once funded, both Apex PA types use a tiered, soft DLL set from the prior close. Lucid Pro trails end-of-day and lets you switch its DLL off at purchase (on is the default and cheaper build); above the initial trail, the funded DLL scales to 60% of your highest end-of-day profit (LucidScale).' },
        { t: 'Apex <span class="v">vs</span> LucidDaily', tag: 'Daily payouts', d: 'Apex pays after 5 qualifying days per payout, up to weekly. LucidDaily lets you request every day once your profit clears the buffer, with no per-payout cap; its funded drawdown is intraday by default, and red-folder news is a hard breach there.' },
        { t: 'Apex Instant <span class="v">vs</span> Lucid Direct', tag: 'No evaluation', d: 'Lucid Direct starts funded for a one-time price ($329 to $836 list, $164.50 to $418 with CHAMP at our Nov 30, 2026 checkout), with 20% consistency and capped payouts. Apex\'s only no-evaluation account is a limited-time $50K Instant Sim Funded ($1,790 list since about Dec 21, 2026), with a $1,500 intraday trailing drawdown, a $1,000 DLL that closes the account and 55% consistency.' },
      ],
    },
    prices: {
      h2: 'Apex vs Lucid Trading price',
      intro: '<p><strong>Both charge one time.</strong> Apex\'s evaluation is a one-time fee with no rebill, and code CHAMP took 90% off it at our Oct 27, 2026 checkout. The Standard build adds a funded (PA) activation fee after you pass ($79 Intraday or $99 EOD at every size from Dec 21 to 27, 2026; the fee changes with Apex\'s sale calendar), which codes don\'t cover; the No-Activation build has no activation fee and costs more up front. Apex\'s prices below are its between-sales list prices from Dec 26-27, 2026. Apex runs frequent site-wide sales, and its prices and activation fees change during them, so check the price at checkout. Lucid\'s prices are its Dec 29, 2026 list prices with the DLL on, and CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout, with free activation on the evaluations.</p>',
      after: '<p>At 50K, 90% off makes Apex\'s Intraday Trail $24.90 (Standard, plus the $79 activation fee: $103.90 in all) or $89 (No-Activation), against $90.72 for Lucid Pro and $64.22 for Lucid Flex with CHAMP (our math on Apex\'s between-sales prices). Apex evaluations have no resets (an evaluation stays active for 30 days); Lucid Pro resets cost $82 to $263 and aren\'t discounted by codes.</p>',
    },
    payouts: {
      h2: 'Apex vs Lucid payout rules and caps',
      intro: '<p><strong>Which pays out faster?</strong> LucidDaily, if you mean frequency: you can request every day. Apex pays after 5 qualifying days per payout, up to weekly, and says most payouts arrive within 5 to 11 business days in total. Lucid Pro and Direct have no fixed window; you request once you\'re eligible, and Lucid sends approved funds within 2 business days. Apex pays you 100% of an approved payout; Lucid pays 90%.</p>',
      after: '<p>Apex\'s cap rises over the life of a PA, from $1,000 to $2,500 on the first payout to $1,000 to $5,000 by the sixth, and the PA closes after 6 payouts. Lucid Pro\'s cap rises after the first payout (to $1,500 to $3,500), and Lucid Direct\'s after the third.</p>',
    },
    pickIntro: 'It comes down to Apex\'s 100% payout and one-time evaluation price versus Lucid\'s end-of-day drawdown, DLL choice and payout frequency.',
    pickA: { tag: 'Pick for the 100% payout', bullets: ['You want 100% of each approved payout', 'You want to pay once, at 90% off with CHAMP (Oct 27, 2026 checkout)', 'You want to choose Intraday or EOD trailing drawdown', 'You run many accounts (up to 20 PAs)'] },
    pickB: { tag: 'Pick for flexibility + daily payouts', bullets: ['You want daily payouts (LucidDaily)', 'You want to choose whether the daily loss limit is on', 'You want end-of-day drawdown at every stage (Pro, Flex, Direct)', 'You want a permanent straight-to-funded option (Direct)'] },
    faq: [
      { q: 'Which is cheaper, Apex or Lucid?', a: 'It is close, and it depends on Apex\'s sale calendar. Code CHAMP took 90% off Apex evaluations at our Oct 27, 2026 checkout, which makes a 50K Intraday Trail ($249 list between its sales, Dec 26-27, 2026) <strong>$24.90</strong> by our math, plus a $79 PA activation fee when you pass ($103.90 in total), or $89 on the No-Activation build with no activation fee. Lucid Pro 50K is $181.43 list, or <strong>$90.72</strong> with CHAMP (50% off at our Nov 30, 2026 checkout; our math), with free activation, and Lucid Flex 50K is $64.22. Apex runs frequent site-wide sales, and its prices and activation fees change during them. Confirm both on the <a href="/deals">deals page</a>.' },
      { q: 'Which lets you keep more of your profit?', a: 'Apex pays <strong>100%</strong> of each approved payout; Lucid pays <strong>90%</strong>. But Apex caps each payout on a rising ladder, closes a PA after 6 payouts and checks 50% consistency, while Lucid\'s caps and rules vary by plan and LucidDaily has no per-payout cap above the buffer.' },
      { q: 'Which pays out faster, Apex or Lucid?', a: '<strong>LucidDaily</strong> lets you request every day. Apex pays after 5 qualifying days per payout and says most payouts arrive within 5 to 11 business days in total. Lucid Pro and Direct have no fixed window, and Lucid sends approved funds within 2 business days.' },
      { q: 'How do their drawdowns differ?', a: 'Apex makes you pick <strong>Intraday Trail</strong> (no DLL in the evaluation) or <strong>EOD Trail</strong> (with a $500 to $2,000 evaluation DLL), $1,000 to $4,000 by size; funded PAs of both types use a tiered, soft DLL. Lucid trails end-of-day on Pro, Flex and Direct; LucidDaily lets you choose in the evaluation and trails intraday once funded unless you pay for the end-of-day option. More: <a href="/blog/apex-drawdown-explained">Apex trailing drawdown explained</a>.' },
      { q: 'Can you trade news on Apex or Lucid?', a: 'Apex allows trading through news with your normal strategy, but not news-only or straddle strategies or hedging, and positions must be flat by the close. Lucid allows news on Pro, Flex and Direct, though a news violation blocks on-demand payouts for 30 days; LucidDaily makes red-folder news a hard breach once funded. See <a href="/blog/prop-firm-news-trading-rules">news trading rules by firm</a>.' },
      { q: 'Apex vs Lucid vs Tradeify: which should I pick?', a: 'Tradeify sits between them: one-time pricing with no activation fee, 90/10 like Lucid on its main plans, a Select evaluation with no DLL on 25K to 150K, the Growth Gauntlet from 10K, and daily payouts on Select Daily (capped at $600 to $2,500) and Miami Plan V3. Compare them in <a data-pc-link="/vs/lucid-trading-vs-tradeify">Lucid Trading vs Tradeify</a> and <a href="/vs/apex-trader-funding-vs-tradeify">Apex vs Tradeify</a>.' },
      { q: 'Which Lucid account is closest to Apex?', a: '<strong>Lucid Pro</strong>: a 1-day-pass evaluation with no evaluation consistency rule, 40% once funded. If you would rather skip the evaluation, Lucid Direct; for daily payouts, LucidDaily. The <a href="/firms/lucid-trading">Lucid Trading review</a> covers all four, and <a data-pc-link="/firms/lucid-trading/which-account-is-best">which Lucid account is best</a> compares them by size.' },
    ],
  },
  {
    vsSlug: 'apex-trader-funding-vs-alpha-futures', a: 'apex-trader', b: 'alpha-futures', wave: 1, dateModified: '2026-12-29',
    title: 'Apex vs Alpha Futures (2026): One-Time vs Monthly Compared',
    metaDesc: 'Apex: one-time eval, 100% payouts after 5 qualifying days. Alpha: monthly Zero, Standard & Advanced, 90% split, no DLL on Advanced, one-time Direct.',
    ogDesc: 'One-time vs monthly, 100% vs 90%, 6 payouts per account vs up to 4 withdrawals a month.',
    heroSub: 'Apex sells a one-time evaluation and pays you 100% of each approved payout; Alpha bills monthly, pays 90% and lets Advanced accounts withdraw up to $15,000 at a time with no daily loss limit. Here\'s how they stack up.',
    verdict: [
      `<strong>Apex Trader Funding</strong> wins on entry price: code CHAMP took 90% off its evaluation at our Oct 27, 2026 checkout, and the evaluation is a one-time fee with no rebill (the Standard build adds a PA activation fee when you pass, $79 Intraday or $99 EOD from Dec 21 to 27, 2026, which codes don't cover; Apex's prices and fees change during its frequent sales). Funded PAs keep 100% of each approved payout, after 5 qualifying days per payout, with a 50% consistency rule and a cap that rises from $1,000 to $2,500 on the first payout to $1,000 to $5,000 by the sixth, after which the PA closes. You choose Intraday Trail (no DLL in the evaluation) or EOD Trail ($500 to $2,000 evaluation DLL); both pass in a day.`,
      `<strong>Alpha Futures</strong> bills Zero, Standard and Advanced monthly until you pass ($0 activation), and Direct once. It pays 90% from the first withdrawal, up to 4 times a month, each after 5 winning days of $200+ and up to 50% of profit, capped at $1,000 to $2,500 (Zero), $3,000 to $5,000 (Standard) or $15,000 per request (Advanced). Advanced has no daily loss limit at any stage and no news restrictions; Zero needs just 1 evaluation day, and the limited OPS 002 Alpha Daily (50K) pays daily. With code CHAMP, Alpha's own checkout price quote took 50% off Standard, Advanced and Direct and 40% off Zero on Dec 29, 2026 (add-ons aren't discounted), and Alpha says approved payouts are paid within five business days.`,
    ],
    callout: 'Want the <strong>cheapest one-time entry</strong> and 100% payouts? Apex. Want <strong>large withdrawals with no DLL or news limits</strong>? Alpha Advanced.',
    keyDiffs: [
      ['Billing', 'Apex: one-time, no rebill (an evaluation stays active for 30 days). Alpha: monthly until you pass; Direct is one-time.'],
      ['Split', 'Apex: 100% of each approved payout. Alpha: 90% from the first withdrawal.'],
      ['Payout timing', 'Apex: after 5 qualifying days per payout, up to 6 payouts per PA. Alpha: up to 4 withdrawals a month (daily on the limited OPS 002 Alpha Daily).'],
      ['Biggest withdrawal', 'Apex: up to $5,000 (150K, sixth payout). Alpha Advanced: $15,000 per request.'],
      ['Daily loss limit', 'Apex Intraday Trail: none in the evaluation; EOD Trail $500 to $2,000; both PA types a tiered, soft DLL once funded. Alpha Advanced: none; Zero $500 to $2,000 (a soft lock; an optional add-on removes it).'],
      ['Code CHAMP', 'Apex: 90% off evaluations (our Oct 27, 2026 checkout). Alpha: 50% off Standard, Advanced and Direct and 40% off Zero (Alpha\'s checkout price quote, Dec 29, 2026; add-ons not discounted).'],
    ],
    plans: {
      h2: 'Plan by plan: Apex vs Alpha Zero, Standard, Advanced and Direct',
      intro: '<p>Apex sells one evaluation in two drawdown styles; Alpha sells four plans. Here\'s how they line up.</p>',
      matchups: [
        { t: 'Apex <span class="v">vs</span> Alpha Zero', tag: 'One-day passes', d: 'Neither checks consistency in the evaluation, and from 25K to 100K both use the same targets ($1,500 / $3,000 / $6,000) and drawdowns ($1,000 / $2,000 / $3,000). Funded, Apex checks 50% and Zero 40%. Zero has a soft-lock DLL at both stages ($500 to $2,000); Apex Intraday Trail has none in the evaluation. First-withdrawal caps: Apex $1,000 / $1,500 / $2,000, Zero $1,000 / $1,500 / $2,500.' },
        { t: 'Apex <span class="v">vs</span> Alpha Advanced', tag: 'No daily loss limit', d: 'Advanced has no DLL at either stage and no news restrictions, checks 40% in the evaluation and none once qualified, and allows $15,000 per request. It needs at least 3 evaluation days, higher targets ($4,000 / $8,000 / $12,000) and costs $209 to $489 a month. Apex\'s closest is Intraday Trail: no DLL in the evaluation, but a tiered DLL once funded.' },
        { t: 'Apex EOD Trail <span class="v">vs</span> Alpha Standard', tag: 'End-of-day drawdown', d: 'Both trail end-of-day. EOD Trail has a DLL in the evaluation ($500 to $2,000) and no evaluation consistency rule; Standard has no DLL until qualified ($1,000 to $3,000) but checks 50% in the evaluation and needs 2 days. Standard caps each withdrawal at $3,000 / $4,000 / $5,000 (50K to 150K) from the first, and an optional add-on (+$70 to $110 a month, not discounted by codes) removes its 40% qualified consistency rule; Apex\'s caps start lower and rise over 6 payouts.' },
        { t: 'Apex <span class="v">vs</span> Alpha Direct', tag: 'No evaluation', d: 'Alpha Direct is one-time, $349 to $859 list ($174.50 to $429.50 with CHAMP\'s 50% in Alpha\'s Dec 29, 2026 checkout quote), with 20% consistency and caps of $1,000 to $3,000. Apex\'s only no-evaluation account is a limited-time $50K Instant Sim Funded ($1,790 list since about Dec 21, 2026, with a $1,000 DLL that closes the account).' },
      ],
    },
    prices: {
      h2: 'Apex vs Alpha Futures price: one-time vs monthly',
      intro: '<p><strong>Apex charges once; Alpha charges monthly until you pass.</strong> Code CHAMP took 90% off Apex\'s evaluation at our Oct 27, 2026 checkout; Alpha\'s own checkout price quote took 50% off Standard, Advanced and Direct and 40% off Zero with CHAMP on Dec 29, 2026 (add-ons aren\'t discounted). Both are worked out under the list prices. Apex\'s prices are its between-sales list prices (Dec 26-27, 2026); it runs frequent site-wide sales, and its prices and activation fees change during them. Apex\'s Standard build adds a funded activation fee after you pass ($79 Intraday or $99 EOD at every size from Dec 21 to 27, 2026), which codes don\'t cover; Alpha\'s activation is $0 on every plan.</p>',
      after: '<p>At 50K, Apex Intraday Trail works out to $24.90 (Standard, plus the $79 activation fee) or $89 (No-Activation) after 90% off. Alpha Standard is $74.50 for the first month after 50% off its $149 list price, and Alpha Zero $101.40 after 40% off its $169; each further month in the evaluation bills again, and we haven\'t confirmed whether CHAMP repeats on renewals (our math). Alpha\'s evaluation resets cost $79 to $249 on Zero and $129 to $299 on Standard; Apex evaluations have no resets.</p>',
    },
    payouts: {
      h2: 'Payouts: 100% after 5 qualifying days vs 90% up to 4x a month',
      intro: '<p><strong>Which pays more?</strong> Per payout, Apex: 100% of each approved amount, against Alpha\'s 90%. Per month, it depends on caps and timing. Apex pays after 5 qualifying days per payout, with a cap that starts at $1,000 to $2,500 and rises over a maximum of 6 payouts per PA. Alpha allows up to 4 withdrawals a month, each after 5 winning days of $200+ and up to 50% of profit, with a cap set by plan: $1,000 to $2,500 (Zero), $3,000 to $5,000 (Standard) or $15,000 (Advanced); the limited OPS 002 Alpha Daily (50K) pays daily above a $1,850 buffer. Apex says most payouts arrive within 5 to 11 business days; Alpha says approved requests are paid in five business days or less.</p>',
      after: '<p>Minimums: Apex $500; Alpha $200 on Zero, $500 on Standard and Direct and $1,000 on Advanced. Alpha\'s max loss limit doesn\'t reset when you withdraw.</p>',
    },
    pickIntro: 'It comes down to price and a 100% payout (Apex) versus large withdrawals with fewer rules (Alpha Advanced).',
    pickA: { tag: 'Pick for price + 100% payout', bullets: ['You want 90% off the evaluation with CHAMP (Oct 27, 2026 checkout)', 'You want to pay once, with no monthly rebill', 'You want 100% of each approved payout', 'You want to choose Intraday or EOD trailing drawdown'] },
    pickB: { tag: 'Pick for rule freedom + big withdrawals', bullets: ['You want to trade news (Advanced has no news restrictions)', 'You want no daily loss limit at any stage (Advanced)', 'You want up to $15,000 per withdrawal (Advanced)', 'You want a no-evaluation option (Direct)'] },
    faq: [
      { q: 'Which is cheaper with code CHAMP, Apex or Alpha?', a: 'Up front, <strong>Apex</strong>: CHAMP took 90% off its evaluation at our Oct 27, 2026 checkout, which makes a 50K Intraday Trail (Standard) $24.90, plus a $79 activation fee after you pass ($103.90 in all), or $89 on the No-Activation build (our math on Apex\'s between-sales prices). Alpha bills monthly: with CHAMP, Alpha\'s Dec 29, 2026 checkout quote put a 50K Standard at $74.50 and a 50K Zero at $101.40 for the first month, and each further month in the evaluation bills again. If you pass in the first month, Alpha Standard can cost less in total. Check both on the <a href="/deals">deals page</a>.' },
      { q: 'Is Apex or Alpha one-time or monthly?', a: 'Apex is <strong>one-time</strong>: no rebill, and the evaluation stays active for 30 days. Alpha Zero, Standard and Advanced are <strong>monthly</strong> until you pass (no monthly fee once qualified); Alpha Direct is one-time.' },
      { q: 'Which pays more of your profit?', a: 'Apex pays <strong>100%</strong> of each approved payout but caps it on a ladder and closes the PA after 6 payouts. Alpha pays <strong>90%</strong>, up to 4 times a month, with per-plan caps up to $15,000 on Advanced. Which nets more depends on how much and how often you withdraw.' },
      { q: 'Which is better for news trading?', a: '<strong>Alpha Advanced</strong>, which has no news restrictions. Apex allows trading through news with your normal strategy, but not news-only or straddle strategies or hedging. On Alpha Zero, Standard and Direct qualified accounts you can hold through news, but no orders may execute within 2 minutes of a red-folder event; profit from trades in that window is voided and that payout denied.' },
      { q: 'How do the drawdowns compare?', a: 'Apex offers <strong>Intraday Trail</strong> (no DLL in the evaluation) or <strong>EOD Trail</strong> (with a DLL), $1,000 to $4,000 by size, and both PA types use a tiered DLL once funded. Alpha uses an end-of-day trailing max loss limit on every plan that stops trailing at the starting balance; Advanced has no DLL at all. More: <a href="/blog/apex-drawdown-explained">Apex trailing drawdown explained</a>.' },
      { q: 'How many accounts can you run at Apex and Alpha?', a: 'Apex: up to 20 funded PAs across a household, with unlimited evaluations. Alpha: 5 qualified accounts on Zero, Standard or Direct, or 3 if you hold any Advanced account (Alpha\'s own pages conflict on some details, so check before you scale), with one individual per household; Alpha\'s terms cap every user at 5 qualified accounts in total.' },
    ],
  },
  {
    vsSlug: 'fundednext-vs-my-funded-futures', a: 'fundednext', b: 'my-funded-futures', wave: 1, nameA: 'FundedNext Futures', dateModified: '2026-12-29',
    title: 'FundedNext vs My Funded Futures (2026): Split vs Speed',
    metaDesc: 'FundedNext Flex pays 95% with no DLL; MFF Rapid pays daily at 90/10 with no stated cap. Both one-time, no activation fee. Prices, caps and our pick.',
    ogDesc: 'Reward share, payout speed, payout caps and drawdown compared head-to-head.',
    heroSub: 'Both are one-time, multi-plan futures firms with no activation fee. FundedNext\'s Flex pays a 95% split; My Funded Futures counters with daily payouts on Rapid and a ladder to a real live account. Here\'s how they compare.',
    verdict: [
      `<strong>FundedNext Futures</strong> has the standout split: Flex pays <strong>95%</strong>, the highest among the futures firms we track after Apex's 100%, with no daily loss limit and no buffer, but caps each withdrawal at 50% of profit ($1,500 / $2,500 / $4,000) and concludes after 5 rewards. Flex, Rapid and Direct all trail end-of-day, news trading is allowed on all of them (straddle orders have been banned since Dec 18, 2026), and Rapid Daily has no consistency rule at either stage. Direct (50K to 150K) skips the challenge. The $453M+ FundedNext publishes (Dec 29, 2026) covers all of its programs, not just futures.`,
      `<strong>My Funded Futures</strong> is built around speed and a path to the real thing. Rapid pays daily at 90/10 once you clear the buffer, with no stated per-payout cap, but switches to intraday trailing drawdown once funded (it stops trailing at +$100 or at the first payout). Builder's five approved sim payouts unlock a real live account at Blue Row Capital, and Signature (5K to 20K, micros only) pays any time with a static drawdown. There's no daily loss limit on Rapid, Rapid EOD or Pro by default (Rapid and Rapid EOD also come in cheaper DLL versions, and Builder has a soft pause), and MFF bans Tier-1 news on funded Rapid, Rapid EOD and Pro accounts.`,
    ],
    callout: 'Want the <strong>highest split</strong> (95% on Flex) and news trading? FundedNext. Want <strong>daily payouts with no stated cap</strong> and a ladder to a real live account? My Funded Futures.',
    keyDiffs: [
      ['Split', 'FundedNext: Flex 95%, Rapid and Direct 90%. MFF: 90/10 on Rapid and Rapid EOD, 80/20 on Pro, Builder and Signature (Signature buyers can pay for 90/10 or 95/5 at checkout since Dec 17, 2026).'],
      ['Daily payouts', 'FundedNext Rapid Daily: $600 to $2,000 per payout for payouts 1-3, then $850 to $2,500. MFF Rapid and Rapid EOD: no stated cap.'],
      ['Funded drawdown', 'FundedNext: end-of-day on Flex, Rapid and Direct. MFF Rapid: intraday until it locks at +$100; Rapid EOD, Pro and Builder end-of-day; Signature static.'],
      ['News', 'FundedNext: allowed on every account, but straddle orders are banned (since Dec 18, 2026). MFF: no Tier-1 news on funded Rapid, Rapid EOD and Pro accounts.'],
      ['Account life', 'FundedNext Flex, Rapid and Direct conclude after 5 rewards. MFF Builder leads to a live account after 5 payouts; on MFF accounts bought from Dec 23, 2026, the 10th payout brings a Blue Row Desk invitation that closes every sim-funded account.'],
      ['Sizes', 'FundedNext: 50K to 150K (Flex, Direct) or 25K to 100K (Rapid). MFF: up to 150K on Rapid, Pro and Builder, plus 5K to 20K on Signature.'],
    ],
    plans: {
      h2: 'Plan by plan: FundedNext Flex, Rapid and Direct vs MFF',
      intro: '<p>FundedNext Futures sells Flex, two Rapid versions and Direct (Legacy is no longer listed for sale); MFF sells Rapid, Rapid EOD, Pro, Builder and Signature. These are the closest matches.</p>',
      matchups: [
        { t: 'FundedNext Rapid Daily <span class="v">vs</span> MFF Rapid', tag: 'Daily payouts', d: 'Rapid Daily passes in a day with no consistency rule at either stage and trails end-of-day, but has a soft DLL ($500 / $1,000 / $1,250) and caps payouts at $600 / $1,000 / $2,000 for the first three, then $850 / $1,250 / $2,500; it concludes after 5 rewards. MFF Rapid needs 2 days and 50% consistency to pass, then has no funded consistency, no DLL (unless you buy the cheaper DLL version) and no stated cap, with daily payouts once the buffer is cleared, but its funded drawdown trails intraday.' },
        { t: 'FundedNext Flex <span class="v">vs</span> MFF Rapid EOD', tag: 'End-of-day, no DLL', d: 'Both trail end-of-day when funded and neither has a DLL by default. Flex pays 95% (50% of profit up to $1,500 to $4,000, after 5 benchmark days) and covers 50K to 150K. Rapid EOD pays 90/10 daily with no cap per payout, but only at 25K and 50K, after a 4-day, 30%-consistency evaluation.' },
        { t: 'FundedNext Rapid Pro <span class="v">vs</span> MFF Builder', tag: 'One-day passes', d: 'Neither checks consistency in the evaluation. Rapid Pro checks 40% once funded, pays 90% every 3 days, caps at $600 to $2,500 and has no DLL unless you buy the add-on. Builder checks 50% at the payout stage, pays 80/20 with a first request 48 hours after your first trade, caps each cycle at $1,000 to $4,500 and has a soft-pause DLL; 5 approved payouts unlock a live account.' },
        { t: 'FundedNext Direct <span class="v">vs</span> MFF Pro', tag: 'Different jobs', d: 'FundedNext Direct skips the challenge (50K to 150K): a 20% perpetual consistency rule, a soft DLL ($1,000 to $3,000) and withdrawals capped at $1,200 / $2,000 / $2,500 (minimums $800 / $1,500 / $2,000), at a 90% share, concluding after 5 rewards. MFF\'s only straight-to-funded accounts (Studio Instant, 5K and 10K) are sold only to traders who have already passed an MFF evaluation or held a sim-funded account. MFF Pro is its slow, high-ceiling option: payouts every 14 calendar days, a $1,000 minimum, 80/20, no funded consistency rule and up to $100K in sim payouts per user.' },
      ],
    },
    prices: {
      h2: 'FundedNext vs My Funded Futures price',
      intro: '<p><strong>Both charge one time, with no activation fee.</strong> FundedNext\'s prices below are its offer prices for a new futures user\'s first purchase (since Dec 15, 2026; its price table still says Flex\'s covers the first 2), and later purchases cost more. FundedNext\'s help center says a partner code like CHAMP matches "the best available official FundedNext discount", but we haven\'t confirmed CHAMP\'s price there at checkout. MFF\'s are its list prices (Dec 29, 2026); through our link MFF fills in code CHAMP at checkout, and the checkout total is what counts.</p>',
      after: '<p>At 50K, FundedNext Flex is $74.99 at its offer price and Rapid $149.99; MFF Builder lists at $153 and Rapid at $209 ($150 for the version with a daily loss limit). FundedNext Rapid Pro is $40 cheaper at 50K with the optional DLL add-on. If you fail, FundedNext resets cost $82.99 to $284.99 on Flex and $72.99 to $287.99 on Rapid (Direct has none); MFF\'s price catalog lists Rapid resets at $145 to $463, the same as list.</p>',
    },
    payouts: {
      h2: 'FundedNext vs MFF payout rules and caps',
      intro: '<p><strong>Which pays out faster?</strong> Both have daily plans: FundedNext Rapid Daily, and MFF Rapid and Rapid EOD. MFF\'s first Rapid payout can come 24 hours after your first funded trade, and MFF says 75%+ of payouts are auto-approved (manual reviews take 6 to 12 business hours). FundedNext says 99.99% of payouts are processed within 24 hours. MFF Pro is the slow plan, paying every 14 calendar days.</p>',
      after: '<p>FundedNext\'s minimum withdrawal is $250 on Flex and Rapid and $800 / $1,500 / $2,000 on Direct; MFF\'s is $500 on Rapid and Rapid EOD, $1,000 on Pro, $250 to $1,500 on Builder and $100 to $250 on Signature. Since Dec 4, 2026 each FundedNext withdrawal method has its own limits (crypto $250 to $1,000 a withdrawal, bank transfer $1,000 to $50,000) and a processing fee of up to 3.5% applies. On MFF Rapid, a $10,000 net-profit session moves you to Live automatically, and profit above $10K that day is forfeited.</p>',
    },
    extra: [{ id: 'news', nav: 'News & limits', eyebrow: 'Fine print', h2: 'News trading and account limits', html: '<p><strong>News.</strong> FundedNext allows news trading on every futures account (all positions must be closed by 3:10 PM CT), but since Dec 18, 2026 it bans straddle orders (buy and sell stop or limit orders on opposite sides of price, as around NFP). MFF bans Tier-1 news (FOMC, NFP, CPI and similar) on funded Rapid, Rapid EOD and Pro accounts from 2 minutes before to 2 minutes after; it\'s allowed in every evaluation and on Builder. See <a href="/blog/prop-firm-news-trading-rules">news trading rules by firm</a>.</p><p><strong>Accounts.</strong> FundedNext: up to 5 active funded accounts per user and per household, with at most 10 issued per calendar month. MFF: no current MFF page states an evaluation cap. For Rapid, MFF\'s help center allows 3 sim-funded accounts without a DLL and 5 with one (from Dec 8, 2026), while its Rapid plan page still shows 5 if all are 25K or 50K and 3 if any is 100K or 150K; Rapid EOD 3, one sim-funded Pro per size (since Nov 23, 2026), 1 Builder (2 at 25K) and 1 Signature. Both allow copying trades across your own accounts.</p>' }],
    pickIntro: 'Both are one-time, multi-plan firms. The split is reward share and news freedom (FundedNext) versus payout speed and the live-account ladder (MFF).',
    pickA: { tag: 'Pick for the highest split', bullets: ['You want a 95% split (Flex)', 'You want end-of-day drawdown on every plan', 'You trade news (without straddle orders)', 'You want to skip the challenge (Direct)'] },
    pickB: { tag: 'Pick for speed + a real account', bullets: ['You want daily payouts with no stated per-payout cap (Rapid)', 'You want sizes up to 150K on most plans', 'You want a ladder to a real live account (Builder)', 'You want no daily loss limit on Rapid, Rapid EOD or Pro'] },
    faq: [
      { q: 'Which pays a bigger share of your profit?', a: '<strong>FundedNext</strong>: Flex pays <strong>95%</strong>, Rapid and Direct 90%. My Funded Futures pays 90/10 on Rapid and Rapid EOD and 80/20 on Pro, Builder and Signature; since Dec 17, 2026 Signature buyers can pay more at checkout for 90/10 or 95/5.' },
      { q: 'Which pays out faster?', a: 'Both have daily plans (FundedNext Rapid Daily; MFF Rapid and Rapid EOD). MFF says 75%+ of payouts are auto-approved, and Rapid\'s first can come 24 hours after your first funded trade; FundedNext says 99.99% are processed within 24 hours. FundedNext Flex pays on a 5-benchmark-day cycle.' },
      { q: 'Are both one-time payments?', a: 'Yes. FundedNext Futures charges a one-time fee, and MFF has been one-time on every plan since August 2026. Neither charges an activation fee. FundedNext\'s offer prices are for a new futures user\'s first purchase, so later purchases cost more.' },
      { q: 'How do their drawdowns differ?', a: 'FundedNext trails <strong>end-of-day</strong> on Flex, Rapid and Direct, locking at the starting balance + $100. MFF Rapid trails end-of-day in the evaluation, then <strong>intraday once funded</strong> until the max-loss level reaches +$100 or you take a payout, where it stops. MFF Rapid EOD, Pro and Builder stay end-of-day, and Signature\'s drawdown is static.' },
      { q: 'Can you trade news on FundedNext or MFF?', a: 'FundedNext: yes, on every futures account, though straddle orders (buy and sell stops on opposite sides of price) have been banned since Dec 18, 2026. MFF: not Tier-1 news on funded Rapid, Rapid EOD or Pro accounts (2 minutes either side); yes in evaluations and on Builder. See <a href="/blog/prop-firm-news-trading-rules">news trading rules by firm</a>.' },
      { q: 'Does either have a consistency rule once funded?', a: 'FundedNext: Rapid Pro checks 40% once funded and Direct a 20% perpetual rule; Flex and Rapid Daily have none once funded. MFF: none on Rapid, Rapid EOD, Pro or Signature; Builder checks 50% at the payout stage.' },
      { q: 'Which has the higher payout cap?', a: 'MFF. Rapid has no stated per-payout cap, Rapid EOD has no cap per payout and Pro allows up to $100K in sim payouts per user. FundedNext caps Flex at 50% of profit up to $4,000, Rapid at $2,000 for the first three payouts and $2,500 after, and Direct at $2,500.' },
    ],
  },

  /* ---------------- WAVE 2 (P1 / P2) ---------------- */
  {
    vsSlug: 'lucid-trading-vs-my-funded-futures', a: 'lucid-trading', b: 'my-funded-futures', wave: 2, datePublished: '2026-10-23', dateModified: '2026-12-29',
    title: 'Lucid Trading vs My Funded Futures (MFFU): 2026 Compared',
    metaDesc: 'Lucid Pro, Flex, Daily & Direct vs MFF Rapid, Pro, Builder & Signature: EOD vs intraday drawdown, daily payouts, payout caps, splits and the path to live.',
    ogDesc: 'Drawdown once funded, daily payouts, payout caps and the path to a live account, side by side.',
    heroSub: 'Both have daily payouts and neither charges an activation fee on its evaluations. The real differences are what the drawdown does once you\'re funded, the split and how each firm moves you to a live account.',
    verdict: [
      `<strong>Lucid Trading</strong> keeps end-of-day drawdown on Pro, Flex and Direct after you're funded and pays 90/10 on every path. On Pro, Flex and Daily the daily loss limit is on by default and can be switched off for a higher price. Pro's evaluation has no consistency rule, so it can be passed in a day, but funded Pro accounts check 40% consistency and cap each payout at $1,000 to $3,500. LucidDaily pays daily with no per-payout cap above the buffer, though its funded drawdown is intraday by default. Lucid also sells Direct, a straight-to-funded account open to anyone; MFF's only straight-to-funded accounts (Studio Instant, 5K and 10K) are only for traders who have passed an MFF evaluation or held a sim-funded account (within the last 12 months, per MFF's plan page). CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout.`,
      `<strong>My Funded Futures</strong> (MFFU) is built around fast payouts and a route to real money. Rapid pays daily at 90/10 with no stated per-payout cap, but its drawdown switches to intraday trailing once funded (it stops trailing when the max-loss level reaches +$100, or at the first payout). Rapid EOD keeps end-of-day drawdown at 25K and 50K. Pro and Builder pay 80/20, and Builder's five approved sim payouts unlock a real live account at Blue Row Capital. Signature (5K to 20K, micros only) pays any time with a static drawdown. Rapid, Rapid EOD and Pro have no daily loss limit by default (Rapid and Rapid EOD also come in cheaper DLL versions); Builder has a soft pause. Every plan is one-time with no activation fee.`,
    ],
    callout: 'Want <strong>end-of-day drawdown that stays end-of-day</strong> once funded and 90/10 everywhere? Lucid. Want <strong>daily payouts with no stated cap</strong> and a ladder to a real live account? My Funded Futures.',
    keyDiffs: [
      ['Funded drawdown', 'Lucid Pro, Flex and Direct: end-of-day throughout; LucidDaily intraday by default. MFF Rapid: intraday until it locks at +$100; Rapid EOD, Pro and Builder end-of-day; Signature static.'],
      ['Split', 'Lucid: 90/10 on every plan. MFF: 90/10 on Rapid and Rapid EOD, 80/20 on Pro, Builder and Signature (Signature buyers can pay for 90/10 or 95/5 at checkout since Dec 17, 2026).'],
      ['Daily payouts', 'LucidDaily: no per-payout cap above the buffer. MFF Rapid and Rapid EOD: no stated cap, $500 minimum.'],
      ['Daily loss limit', 'Lucid: on by default on Pro, Flex and Daily, or off for a higher price. MFF: none by default on Rapid, Rapid EOD and Pro (Rapid and Rapid EOD sell cheaper DLL versions); a soft pause on Builder ($600 to $2,500).'],
      ['No evaluation', 'Lucid Direct starts funded. MFF\'s straight-to-funded Studio Instant (5K and 10K) is sold only to traders who have passed an MFF evaluation or held a sim-funded account.'],
      ['Accounts', 'Lucid: 5 funded per household, all types combined, and 10 accounts in total. MFF: no stated evaluation cap; on Rapid, 3 sim-funded without a DLL and 5 with one per its help center (its plan page still shows 5 if all are 25K/50K, 3 if any is 100K/150K), and one sim-funded Pro per size.'],
    ],
    plans: {
      h2: 'Plan by plan: Lucid Pro, Flex, Daily and Direct vs MFF',
      intro: '<p>Lucid sells four plans and MFF five. Three pair up; Lucid Direct has no MFF counterpart for a new trader, and MFF\'s small Signature accounts have no Lucid one.</p>',
      matchups: [
        { t: 'Lucid Pro <span class="v">vs</span> MFF Rapid', tag: 'The core evaluations', d: 'The same drawdown at every size ($1,000 to $4,500) and the same targets from 50K up. Pro has no consistency rule in the evaluation (1-day pass); Rapid needs 2 days and checks 50%. Once funded it flips: Pro checks 40% and caps each payout at $1,000 to $3,500, while Rapid has no funded consistency rule (and no DLL unless you buy the cheaper DLL version), pays daily once you clear the buffer ($1,100 to $4,600) and doesn\'t state a per-payout cap. Rapid\'s drawdown turns intraday when funded; Pro\'s stays end-of-day.' },
        { t: 'LucidDaily <span class="v">vs</span> MFF Rapid EOD', tag: 'Daily payouts', d: 'Both pay daily. Rapid EOD (25K and 50K only) keeps end-of-day drawdown when funded, has no cap per payout and, after the first payout, needs $250 or $500 of net profit between payouts; its evaluation takes at least 4 days with 30% consistency. LucidDaily covers 25K to 150K with no per-payout cap above the buffer, but its funded drawdown is intraday by default and hitting the max daily sim profit puts you in line for live.' },
        { t: 'Lucid Flex <span class="v">vs</span> MFF Builder', tag: 'The cheapest ways in', d: 'Builder passes in a day with no evaluation consistency, then checks 50% at the payout stage, allows a first request 48 hours after your first trade and caps each cycle at $1,000 to $4,500, at 80/20. Lucid Flex checks 40% in the evaluation and none funded, and pays 50% of profit (up to $1,000 to $3,000) after 5 profit days, at 90/10. Builder has a soft-pause DLL ($600 to $2,500); Flex\'s DLL is on by default and can be switched off for a higher price.' },
        { t: 'Lucid Direct <span class="v">vs</span> MFF Pro', tag: 'Different jobs', d: 'Lucid Direct skips the evaluation; MFF sells straight-to-funded accounts (Studio Instant) only to traders who have passed an MFF evaluation or held a sim-funded account (within the last 12 months, per MFF\'s plan page). MFF Pro is its slow, high-ceiling option: payouts every 14 calendar days, a $1,000 minimum, 80/20, no funded consistency rule and up to $100K in sim payouts per user. Since Nov 23, 2026 you can hold one sim-funded Pro per size, and its max loss turns static after the first payout.' },
      ],
    },
    prices: {
      h2: 'Lucid Trading vs My Funded Futures price',
      intro: '<p><strong>Both are one-time, with no activation fee on the evaluations.</strong> Lucid\'s prices below are its Dec 29, 2026 list prices with the DLL on (Lucid raised Pro, Flex and Daily on Dec 15-16), and code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. MFF\'s are its Dec 29, 2026 list prices; through our link MFF fills in code CHAMP at checkout, and the checkout total is what counts.</p>',
      after: '<p>At 50K, Lucid Flex is $64.22 and Lucid Pro $90.72 with CHAMP (our math); MFF Builder lists at $153 and Rapid at $209 ($150 for the version with a daily loss limit). Resets: Lucid Pro $82 to $263 and Flex $54 to $232 (codes don\'t discount them); MFF\'s price catalog lists Rapid resets at $145 to $463, the same as list.</p>',
    },
    payouts: {
      h2: 'Lucid vs MFF payout rules and caps',
      intro: '<p><strong>Which pays out faster?</strong> Both have daily plans: LucidDaily, and MFF Rapid and Rapid EOD. MFF\'s first Rapid payout can come 24 hours after your first funded trade once the buffer is cleared, and MFF says 75%+ of payouts are auto-approved, with manual reviews taking 6 to 12 business hours. Lucid sends approved funds within 2 business days. MFF Pro is the slow one, paying every 14 calendar days.</p>',
      after: '<p>"No stated cap" on MFF Rapid means MFF\'s help center doesn\'t list a per-payout cap, which isn\'t quite a guarantee of none; Rapid EOD\'s page does say "no cap". A $10,000 net-profit session on Rapid moves you to Live automatically, and profit above $10K that day is forfeited.</p>',
    },
    extra: [
      { id: 'live', nav: 'Path to live', eyebrow: 'After the sim', h2: 'Path to a live account', html: '<p><strong>Lucid.</strong> After 5 payouts on Pro, Flex or Direct you join Lucid’s live review pool (Lucid’s Flex article says you are moved live); on LucidDaily, reaching the max daily sim profit ($6,000 to $12,000 by size) puts you in line for live (Lucid’s articles differ on whether it is automatic). Lucid Live accounts pay daily with end-of-day drawdown, no DLL and no consistency rule, and you can choose a cashout of 50% of the live starting balance instead (you have 24 hours to decide).</p><p><strong>My Funded Futures.</strong> Rapid moves you to Live after a $10,000 net-profit session (or a risk-team review); Pro triggers a Live review after 3 consecutive payouts, the $100K cap or $20,000 profit; Builder unlocks a real Live account at Blue Row Capital after 5 approved sim payouts; Signature after 5 approved payouts or $5,000 requested. On moving live, up to $5,000 of sim profit is held in a Reserve and paid later, and MFF\'s live accounts can\'t be refused. On sim-funded accounts bought from Dec 23, 2026, the 10th payout brings a Blue Row Desk invitation: accept and you go live at Blue Row Capital, decline and you get 50% of the Reserve; either way every sim-funded account closes, and from then on you can buy only MFF\'s Eval to Live plans.</p>' },
      { id: 'news', nav: 'News & limits', eyebrow: 'Fine print', h2: 'News trading and account limits', html: '<p><strong>News.</strong> Lucid Pro, Flex and Direct allow trading around news; LucidDaily makes red-folder news a hard breach on funded accounts (be flat from 1 minute before to 1 minute after). MFF bans Tier-1 news (FOMC, NFP, CPI and similar) on funded Rapid, Rapid EOD and Pro accounts from 2 minutes before to 2 minutes after; it\'s allowed in every evaluation and on Builder. See <a href="/blog/prop-firm-news-trading-rules">news trading rules by firm</a>.</p><p><strong>Accounts.</strong> Lucid: up to 5 funded accounts per household across all Lucid types, and no more than 10 accounts in total across evaluations and funded accounts. MFF: no current MFF page states an evaluation cap. For Rapid, MFF\'s help center allows 3 sim-funded accounts without a DLL and 5 with one (from Dec 8, 2026), while its Rapid plan page still shows 5 if they\'re all 25K or 50K and 3 if any is 100K or 150K; Rapid EOD 3, one sim-funded Pro per size, 1 Builder (2 at 25K) and 1 Signature. Both allow copying trades across your own accounts.</p>' },
    ],
    pickIntro: 'Both have daily payouts and no activation fee. Decide on the drawdown you want once funded, the split and how you want to get to a live account.',
    pickA: { tag: 'Pick for EOD drawdown + 90/10', bullets: ['You want end-of-day drawdown that stays end-of-day once funded (Pro, Flex, Direct)', 'You want 90/10 on every plan', 'You want a straight-to-funded option (Lucid Direct)', 'You want to choose whether the daily loss limit is on'] },
    pickB: { tag: 'Pick for daily payouts + a real live account', bullets: ['You want daily payouts with no stated per-payout cap (Rapid)', 'You want a small micros-only account with a static drawdown (Signature)', 'You want a ladder to a real live account (Builder, then Blue Row Capital)', 'You want no daily loss limit on Rapid, Rapid EOD or Pro'] },
    faq: [
      { q: 'Is Lucid Trading or MFFU better?', a: 'For drawdown and split, <strong>Lucid</strong>: Pro, Flex and Direct stay end-of-day once funded, and every plan pays 90/10. For payout speed and a path to real money, <strong>My Funded Futures</strong>: Rapid pays daily with no stated per-payout cap, and Builder leads to a live account at Blue Row Capital. MFF Rapid\'s catch is intraday trailing drawdown once funded.' },
      { q: 'Which is cheaper, Lucid or My Funded Futures?', a: 'At 50K, Lucid Flex is <strong>$64.22</strong> and Lucid Pro $90.72 with CHAMP (50% off at our Nov 30, 2026 checkout; our math on Lucid\'s Dec 29, 2026 list prices). MFF lists Builder at <strong>$153</strong> and Rapid at $209 ($150 with a daily loss limit); through our link MFF fills in code CHAMP at checkout. Neither charges an activation fee on its evaluations, so the checkout price decides it.' },
      { q: 'Do Lucid and MFF both have daily payouts?', a: 'Yes. <strong>LucidDaily</strong> pays daily with no per-payout cap above the buffer. <strong>MFF Rapid</strong> and <strong>Rapid EOD</strong> pay daily with a $500 minimum and no stated cap; Rapid\'s first payout can come 24 hours after your first funded trade.' },
      { q: 'Does My Funded Futures switch to intraday drawdown?', a: 'On Rapid, yes. Rapid uses end-of-day drawdown in the evaluation, then trails intraday once funded until the max-loss level reaches +$100 or you take your first payout, where it stops. Rapid EOD, Pro and Builder stay end-of-day. At Lucid, Pro, Flex and Direct are end-of-day throughout, and LucidDaily is intraday once funded unless you pay for the end-of-day option. See <a href="/blog/prop-firm-drawdown-explained">EOD vs intraday drawdown</a>.' },
      { q: 'Lucid vs MFFU: which has the bigger payout cap?', a: 'Neither firm caps every plan. MFF Rapid has no stated per-payout cap (Rapid EOD\'s page says "no cap"), and LucidDaily has no per-payout cap above the buffer; a $10K day on Rapid, or the max daily sim profit on LucidDaily, moves you live. MFF Pro is capped at $100K in total sim payouts per user. On the capped plans, Lucid limits Pro to $1,000 to $3,500 per payout, Flex to 50% of profit up to $3,000 and Direct to $3,500, and MFF Builder caps each cycle at $1,000 to $4,500.' },
      { q: 'How many accounts can you run at Lucid and MFF?', a: 'Lucid: up to 5 funded accounts per household (all types combined), with no more than 10 accounts in total across evaluations and funded accounts. MFF states no evaluation cap; on Rapid its help center allows 3 sim-funded accounts without a DLL and 5 with one (its plan page still shows 5 if all are 25K or 50K, 3 if any is 100K or 150K), with one sim-funded Pro per size. Both allow copying trades across your own accounts.' },
    ],
  },
  {
    vsSlug: 'lucid-trading-vs-take-profit-trader', a: 'lucid-trading', b: 'take-profit', wave: 2, datePublished: '2026-10-23', dateModified: '2026-12-29',
    title: 'Lucid Trading vs Take Profit Trader (2026): Which Is Better?',
    metaDesc: 'Lucid: 90/10, one-time plans, EOD drawdown, free eval activation. Take Profit Trader: a monthly Test in 3 plans, day-one PRO payouts with no cap at 80/20.',
    ogDesc: 'No payout cap and three Test plans (TPT) vs a 90/10 split, plan choice and one-time pricing (Lucid).',
    heroSub: 'Take Profit Trader has no maximum withdrawal on PRO and, on its Intraday and Classic plans, no daily loss limit; Lucid has four one-time plan types, a 90/10 split and free activation on its evaluations. Here\'s how the evaluations, payouts and costs compare.',
    verdict: [
      `<strong>Lucid Trading</strong> gives you more choice: four one-time paths (Pro, Flex, Daily and Direct), end-of-day drawdown on Pro, Flex and Direct, a daily loss limit you can switch off on Pro, Flex and Daily, a 90/10 split from the first payout and free activation on its evaluations. Its payouts are capped on Pro, Flex and Direct ($1,000 to $3,500 per payout depending on plan, size and payout number); LucidDaily has no per-payout cap above the buffer. CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout.`,
      `<strong>Take Profit Trader</strong> has one ladder (Test, then PRO, then PRO+) sold as three plans since Nov 23, 2026: Intraday (intraday trailing at every stage), Classic (end-of-day Test, intraday PRO, end-of-day PRO+) and EOD (end-of-day throughout, plus a $500 / $1,000 / $2,500 daily loss limit). PRO lets you withdraw from day one once your balance clears a buffer equal to the max drawdown, with no funded consistency rule and no maximum withdrawal, at 80/20; PRO+ is a live account at 90/10. The catches: the Test is billed monthly ($110 to $499 by plan and size) until you pass, there's a one-time $130 activation fee, and PRO and PRO+ must be flat around FOMC, NFP and CPI.`,
    ],
    callout: 'Want <strong>no payout cap</strong>, and fine with monthly billing? Take Profit Trader. Want <strong>90/10 from your first payout</strong>, one-time pricing and free activation? Lucid.',
    keyDiffs: [
      ['Daily loss limit', 'TPT: none on the Intraday and Classic plans; the EOD plan has $500 / $1,000 / $2,500 at every stage. Lucid: on by default on Pro, Flex and Daily, or off for a higher price; Direct has one from 50K.'],
      ['Payout cap', 'TPT PRO: none. Lucid: $1,000 to $3,500 per payout on Pro and Direct, 50% of profit up to $3,000 on Flex, none above the buffer on Daily.'],
      ['Split', 'Lucid: 90/10 on every plan. TPT: 80/20 on PRO, 90/10 on PRO+ (live).'],
      ['Billing', 'TPT: a monthly Test until you pass, plus a one-time $130 activation fee. Lucid: one-time, with free activation on the evaluations.'],
      ['Funded drawdown', 'TPT PRO: intraday on the Intraday and Classic plans, end-of-day on EOD. Lucid Pro, Flex and Direct: end-of-day; Daily intraday by default.'],
      ['Minimum days', 'TPT Test: at least 3 trading days. Lucid Pro: 1-day pass.'],
    ],
    plans: {
      h2: 'Plan by plan: Lucid\'s four paths vs TPT\'s three plans',
      intro: '<p>Since Nov 23, 2026, Take Profit Trader has sold its Test in three plans (Intraday, Classic and EOD) and three sizes (25K, 50K and 150K); 75K and 100K are no longer sold. Lucid sells four plan types in four sizes. These are the closest matches.</p>',
      matchups: [
        { t: 'Lucid Pro <span class="v">vs</span> TPT Classic', tag: 'Evaluation to first payout', d: 'Pro has no consistency rule in the evaluation and can pass in a day; the TPT Test checks 50% consistency and needs at least 3 trading days. Drawdowns match at every size TPT sells ($1,000 / $2,000 / $4,500 at 25K / 50K / 150K). Once funded, Pro checks 40% consistency and caps each payout; TPT PRO checks none and has no maximum, though its drawdown trails intraday on Classic.' },
        { t: 'LucidDaily <span class="v">vs</span> TPT PRO', tag: 'Daily payouts', d: 'Both let you request daily. LucidDaily has no per-payout cap above its buffer but puts you in line for live at the max daily sim profit ($6K to $12K); TPT PRO has no maximum withdrawal at all, pays 80/20, has a daily profit limit ($10,000, or $5,000 on the EOD plan) and charges $50 on wallet withdrawals of $250 or less. LucidDaily trails intraday once funded by default; TPT PRO trails intraday on Intraday and Classic and end-of-day on EOD.' },
        { t: 'Lucid Flex <span class="v">vs</span> TPT EOD', tag: 'End-of-day with a DLL', d: 'Both trail end-of-day and both have a DLL: Lucid Flex\'s is on by default ($600 to $2,700) and can be switched off for a higher price; TPT EOD\'s ($500 / $1,000 / $2,500) applies at every stage, as a soft stop at or above your starting balance and a hard breach below it. Flex checks 40% consistency in the evaluation and none funded, like TPT (50% on the Test, none on PRO). Flex pays 50% of profit, up to $1,000 to $3,000, after 5 profit days, at 90/10; TPT PRO pays any amount above the buffer at 80/20.' },
        { t: 'Lucid Direct', tag: 'No evaluation', d: 'Lucid Direct starts funded, at a one-time price ($329 to $836 list, $164.50 to $418 with CHAMP at our Nov 30, 2026 checkout), with 20% consistency and capped payouts. Take Profit Trader has no straight-to-funded plan.' },
      ],
    },
    prices: {
      h2: 'Lucid Trading vs Take Profit Trader price',
      intro: '<p><strong>Take Profit Trader bills the Test monthly until you pass</strong> (list, 25K / 50K / 150K: Intraday $110 / $150 / $360, Classic $150 / $170 / $465, EOD $160 / $209 / $499), plus a one-time $130 activation fee after passing. With code CHAMP, Take Profit Trader\'s own price list, loaded through our link on Dec 29, 2026, priced every Test at 40% off list (its site banner still shows a flat $40 figure); we haven\'t confirmed whether the 40% repeats on monthly renewals or touches the activation fee. Lucid\'s prices below are its Dec 29, 2026 list prices with the DLL on, and CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout.</p>',
      after: '<p>Because TPT is monthly, the cost depends on how long you take. A 50K Intraday Test is $150 a month list ($90 at TPT\'s 40%-off CHAMP price), plus the $130 activation fee once you pass, so $220 if you pass in the first month; Lucid Pro 50K is $90.72 one-time with CHAMP (our math), with free activation. TPT Test resets run $59 to $269 depending on plan and size, and every Test reset is also free at your next monthly renewal; Lucid Pro resets cost $82 to $263, and codes don\'t discount them.</p>',
    },
    payouts: {
      h2: 'Lucid vs Take Profit Trader payout rules',
      intro: '<p><strong>Which pays out faster?</strong> Take Profit Trader PRO lets you withdraw from day one once the buffer is cleared, with no profit-day minimum and no cap, and TPT says payouts are typically processed within one business day (by Plaid, Routable, PayPal or Wise). LucidDaily also pays daily; Lucid\'s other plans pay on request once you\'re eligible, and approved funds are sent within 2 business days.</p>',
      after: '<p>The buffer on TPT PRO equals the max drawdown, so on the plans sold since Nov 23, 2026 your balance must reach $26,000 / $52,000 / $154,500 before anything is withdrawable (accounts bought earlier keep their legacy buffers).</p>',
    },
    extra: [
      { id: 'live', nav: 'Path to live', eyebrow: 'After the sim', h2: 'Path to a live account', html: '<p><strong>Take Profit Trader.</strong> PRO+ is a live-market account paying 90/10 with no buffer and no payout cap, and $5,000 of your PRO profit stays frozen while it\'s active. TPT can also place traders in PRO+ Development, a live account with fewer contracts, a daily loss limit and a smaller drawdown.</p><p><strong>Lucid.</strong> After 5 payouts on Pro, Flex or Direct you join Lucid’s live review pool (Lucid’s Flex article says you are moved live), and on LucidDaily the max daily sim profit puts you in line for live (Lucid’s articles differ on whether it is automatic). Lucid Live accounts pay daily with end-of-day drawdown, no DLL and no consistency rule.</p>' },
      { id: 'news', nav: 'News & limits', eyebrow: 'Fine print', h2: 'News, trading hours and account limits', html: '<p><strong>News.</strong> The TPT Test is unrestricted; PRO and PRO+ must be flat from 1 minute before to 1 minute after FOMC, NFP and CPI. Lucid Pro, Flex and Direct allow trading around news; LucidDaily makes red-folder news a hard breach on funded accounts. Lucid requires Pro, Flex and Direct positions flat by 4:45 PM EST; TPT auto-closes positions at 4:55 PM ET.</p><p><strong>Accounts.</strong> TPT allows up to 5 active funded accounts per person (PRO and PRO+ combined), unlimited tests and up to 10 passed-test activations per 30 days; approved trade copiers (Echo Trader was added on Dec 8, 2026) can be used across your own accounts, and PRO and PRO+ must trade at least one day per calendar month. Lucid allows up to 5 funded accounts per household across all its plan types and no more than 10 accounts in total, and permits trade copiers.</p>' },
    ],
    pickIntro: 'Take Profit Trader trades a lower funded split and monthly billing for no payout cap. Lucid trades caps for a 90/10 split, plan choice and one-time pricing.',
    pickA: { tag: 'Pick for 90/10 + plan choice', bullets: ['You want 90/10 from your first payout', 'You want a 1-day-pass evaluation (Pro) or no evaluation at all (Direct)', 'You want to pay once, with free activation on the evaluation', 'You want end-of-day drawdown once funded (Pro, Flex, Direct)'] },
    pickB: { tag: 'Pick for no payout cap', bullets: ['You want day-one withdrawals with no maximum (PRO)', 'You want no daily loss limit at any stage (Intraday or Classic plan)', 'You want end-of-day drawdown at every stage (EOD plan)', 'You want a live account at 90/10 (PRO+)'] },
    faq: [
      { q: 'Is Take Profit Trader or Lucid better?', a: 'If payout caps are what bother you, <strong>Take Profit Trader</strong>: PRO has no maximum withdrawal, and its Intraday and Classic plans have no DLL, though PRO pays 80/20 and the Test bills monthly. If you would rather keep 90% from the first payout, pick from four plan types and pay once with free activation, <strong>Lucid</strong>.' },
      { q: 'Which is cheaper, Take Profit Trader or Lucid?', a: 'Lucid, on these numbers. Lucid Pro 50K is <strong>$90.72</strong> one-time with CHAMP (50% off at our Nov 30, 2026 checkout; our math on Lucid\'s Dec 29, 2026 list price), with free activation. TPT\'s cheapest 50K Test (Intraday) lists at <strong>$150 a month</strong>; with code CHAMP, TPT\'s own price list via our link showed $90 a month on Dec 29, 2026 (40% off), and the one-time $130 activation fee comes on top once you pass. Even if you pass TPT in the first month, that comes to $220, more than Lucid Pro.' },
      { q: 'Does Take Profit Trader have a daily loss limit?', a: 'On the EOD plan, yes: $500 / $1,000 / $2,500 (25K / 50K / 150K) at the Test, PRO and PRO+, a soft stop at or above your starting balance and a hard breach below it. The Intraday and Classic plans have none at any stage. Lucid\'s DLL is on by default on Pro, Flex and Daily (and can be switched off for a higher price), and Direct has one from 50K.' },
      { q: 'Is there a payout cap at Take Profit Trader?', a: 'Not on PRO: once your balance clears the buffer (equal to the max drawdown) you can withdraw any amount, from day one, though PRO has a daily profit limit ($10,000, or $5,000 on the EOD plan). Lucid caps Pro and Direct at $1,000 to $3,500 per payout and Flex at 50% of profit up to $3,000; LucidDaily has no per-payout cap above the buffer.' },
      { q: 'Take Profit Trader vs Lucid Flex: which is better?', a: '<strong>Lucid Flex</strong> checks 40% consistency in the evaluation (50% with an add-on) and none funded, then pays 50% of profit (up to $1,000 to $3,000) after 5 profit days, at 90/10. <strong>TPT</strong> checks 50% on the Test and none on PRO, then pays any amount above the buffer at 80/20. Flex suits traders who want the higher split; TPT suits traders who want no cap.' },
      { q: 'Can you trade news on Take Profit Trader or Lucid?', a: 'On TPT, during the Test yes; on PRO and PRO+ you must be flat from 1 minute before to 1 minute after FOMC, NFP and CPI. On Lucid Pro, Flex and Direct yes; on LucidDaily, red-folder news is a hard breach once funded. See <a href="/blog/prop-firm-news-trading-rules">news trading rules by firm</a>.' },
    ],
  },
  {
    vsSlug: 'alpha-futures-vs-lucid-trading', a: 'alpha-futures', b: 'lucid-trading', wave: 2, datePublished: '2026-10-23', dateModified: '2026-12-29',
    title: 'Alpha Futures vs Lucid Trading (2026): Which Is Better?',
    metaDesc: 'Alpha Zero, Standard, Advanced & Direct vs Lucid Pro, Flex, Daily & Direct: one-day passes, monthly vs one-time pricing, payout caps and account limits.',
    ogDesc: 'One-day passes, monthly vs one-time pricing, payout caps and account limits compared.',
    heroSub: 'Both have a one-day evaluation, a straight-to-funded plan and a 90% split. Alpha bills its core evaluations monthly and allows up to four withdrawals a month; Lucid charges once and pays on request or daily, with free activation.',
    verdict: [
      `<strong>Alpha Futures</strong> has the widest spread of payout caps. Zero needs just 1 evaluation day (no evaluation consistency rule) and caps each withdrawal at $1,000 to $2,500; Standard caps at $3,000 to $5,000; Advanced allows up to $15,000 per request, with no daily loss limit at any stage and no news restrictions. Zero, Standard and Advanced withdraw up to 50% of profit, up to 4 times a month, after 5 winning days of $200 or more. Evaluations are monthly subscriptions that stop when you pass, with $0 activation. With code CHAMP, Alpha's own checkout price quote took 50% off Standard, Advanced and Direct and 40% off Zero on Dec 29, 2026 (add-ons aren't discounted). Two limited OPS releases were also open that day: OPS 003 Static (5K to 15K, no consistency rule) and OPS 002 Alpha Daily (50K, daily payouts).`,
      `<strong>Lucid Trading</strong> pays 90/10 on every path and doesn't count winning days on Pro or Direct: you request once the profit goal and consistency rule are met (Pro also needs your balance above a buffer). LucidDaily pays daily with no per-payout cap above the buffer. Every Lucid account is a one-time fee, the evaluations have free activation, and CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. Its caps top out at $3,500 per payout on Pro and Direct.`,
    ],
    callout: 'Want <strong>large single withdrawals</strong> ($15,000 on Advanced) and no DLL or news limits? Alpha Advanced. Want <strong>daily payouts</strong> or no winning-day rule, with one-time pricing? Lucid.',
    keyDiffs: [
      ['Billing', 'Alpha Zero, Standard and Advanced: monthly until you pass ($0 activation); Direct one-time. Lucid: one-time on every plan, with free activation on the evaluations.'],
      ['One-day pass', 'Alpha Zero (25K to 100K) and Lucid Pro (25K to 150K); neither has an evaluation consistency rule.'],
      ['Payout timing', 'Alpha: up to 4 withdrawals a month after 5 winning days of $200+ (Direct uses a profit target; the limited OPS 002 pays daily). Lucid: on request once eligible; LucidDaily daily.'],
      ['Biggest withdrawal', 'Alpha Advanced: $15,000 per request. Lucid: $3,500 (Pro and Direct, 150K); LucidDaily no per-payout cap above the buffer.'],
      ['Daily loss limit', 'Alpha Advanced: none at any stage; Zero $500 to $2,000 at both stages (an optional add-on removes it). Lucid: on by default on Pro, Flex and Daily, or off for a higher price.'],
      ['Accounts', 'Alpha: 5 qualified on Zero, Standard or Direct, 3 if you hold any Advanced (Alpha\'s own pages conflict on some details, so check before you scale); one person per household. Lucid: 5 funded per household and 10 accounts in total.'],
    ],
    plans: {
      h2: 'Plan by plan: Alpha Zero, Standard, Advanced and Direct vs Lucid',
      intro: '<p>Both firms sell four core plans (Alpha also had two limited OPS releases open on Dec 29, 2026). Three pair up closely; Alpha Standard and LucidDaily have no direct counterpart.</p>',
      matchups: [
        { t: 'Alpha Zero <span class="v">vs</span> Lucid Pro', tag: 'One-day passes', d: 'Neither checks consistency in the evaluation. Zero has a soft-lock DLL at both stages ($500 to $2,000) and covers 25K to 100K; Pro\'s DLL is on by default (off costs more) and it goes to 150K. Funded, both check 40% consistency. Zero caps each withdrawal at $1,000 to $2,500 ($200 minimum) after 5 winning days of $200+; Pro caps at $1,000 to $3,000 for the first payout and $1,500 to $3,500 after, with a $500 minimum and a per-cycle profit goal instead of winning days.' },
        { t: 'Alpha Advanced <span class="v">vs</span> Lucid Flex', tag: 'No consistency rule once funded', d: 'Both check 40% in the evaluation and none funded. Advanced has no DLL at all, no news restrictions and a $15,000 cap per request ($1,000 minimum), but needs at least 3 evaluation days and costs $209 to $489 a month. Lucid Flex\'s DLL is on by default (off costs more), and it pays 50% of profit, up to $1,000 to $3,000, after 5 profit days.' },
        { t: 'Alpha Direct <span class="v">vs</span> Lucid Direct', tag: 'No evaluation', d: 'Both start funded with 20% consistency, the same first profit target ($1,500 / $3,000 / $6,000 / $9,000) and the same early caps ($1,000 / $2,000 / $2,500 / $3,000). Alpha Direct lists at $349 to $859 and Lucid Direct at $329 to $836; with CHAMP\'s 50% at both (Alpha\'s checkout price quote, Dec 29, 2026; our Nov 30, 2026 checkout at Lucid) they work out at $174.50 to $429.50 and $164.50 to $418, with Lucid cheaper at 25K, 50K and 150K and Alpha at 100K (our math). Lucid\'s caps rise for payouts 4 and 5; Alpha\'s later profit targets are lower at 25K and 50K but higher at 100K and 150K.' },
        { t: 'Alpha Standard and LucidDaily', tag: 'No direct match', d: 'Alpha Standard (50K to 150K) checks 50% in the evaluation and 40% qualified (an optional add-on, +$70 to $110 a month and not discounted by codes, removes the qualified rule), adds a DLL only once qualified ($1,000 to $3,000) and caps withdrawals at $3,000 to $5,000. LucidDaily is Lucid\'s daily-payout plan; Alpha\'s core plans allow up to 4 withdrawals a month, and its only daily-payout plan is the limited OPS 002 Alpha Daily (50K, $329 one-time list, daily payouts above a $1,850 buffer, at most 3 accounts).' },
      ],
    },
    prices: {
      h2: 'Alpha Futures vs Lucid Trading price',
      intro: '<p><strong>Alpha\'s evaluations are monthly; Lucid\'s accounts are one-time.</strong> Alpha Zero, Standard and Advanced bill monthly until you pass (qualified accounts have no monthly fee, and activation is $0); Direct is one-time. Both sets of prices below are list, with CHAMP worked out underneath: at Alpha, 50% off Standard, Advanced and Direct and 40% off Zero (Alpha\'s own checkout price quote, Dec 29, 2026; add-ons aren\'t discounted), and 50% off every Lucid account (our Nov 30, 2026 checkout). Lucid\'s are its Dec 29, 2026 list prices with the DLL on, its default and cheaper build.</p>',
      after: '<p>At 50K, one month of Alpha Standard is $74.50 after CHAMP and Alpha Zero $101.40, against $90.72 for Lucid Pro and $64.22 for Lucid Flex one-time (our math). Alpha Standard costs less than Lucid Pro if you pass in the first month, but each further month bills again, and we haven\'t confirmed whether CHAMP repeats on renewals. If you fail, Alpha Zero\'s evaluation resets cost $79 to $249 and Standard\'s $129 to $299, against $82 to $263 for Lucid Pro (codes don\'t discount Lucid\'s resets).</p>',
    },
    payouts: {
      h2: 'Alpha vs Lucid payout rules and caps',
      intro: '<p><strong>Which pays out faster?</strong> Lucid, if you mean how often you can ask. LucidDaily pays daily, and Pro, Flex and Direct have no fixed payout window. Alpha allows up to 4 withdrawals a month with no assigned payout dates (the limited OPS 002 Alpha Daily pays daily); on Zero, Standard and Advanced each one needs 5 winning days of $200+ since the last. Alpha says approved requests are paid in five business days or less; Lucid sends approved funds within 2 business days. Both pay the trader 90%: Alpha deducts the full request from the account and pays you 90% of it.</p>',
      after: '<p>Alpha\'s max loss limit doesn\'t reset when you withdraw. Alpha pays by ACH, wire, SWIFT, Wise or Rise; Lucid by Plaid (US), WorkMarket by ADP (US and international, bank or PayPal) or Echlon instant bank transfers for international traders (a staged rollout); Lucid no longer lists crypto (its payout methods article, Dec 18, 2026).</p>',
    },
    extra: [{ id: 'limits', nav: 'News & limits', eyebrow: 'Fine print', h2: 'News rules, account limits and copy trading', html: '<p><strong>News.</strong> Alpha has no news restrictions in any evaluation or on Advanced qualified accounts. On Zero, Standard and Direct qualified accounts you may hold positions through news, but no orders may execute within 2 minutes either side of a red-folder event; profit from trades in that window is voided and that payout denied, a first violation is a warning and later ones breach. Lucid Pro, Flex and Direct allow trading around news; LucidDaily makes red-folder news a hard breach on funded accounts.</p><p><strong>Accounts.</strong> Alpha allows 5 qualified accounts on Zero, Standard (3 if bought before Jul 27, 2026) or Direct, but any active Advanced account caps you at 3 (Alpha\'s own pages conflict on some details, so check before you scale), and only one individual per household. Lucid allows up to 5 funded accounts per household across every Lucid type and no more than 10 accounts in total. Both allow copying trades across your own accounts, and through Alpha\'s Tradecopia integration an Alpha account can lead or follow your accounts at other prop firms; Alpha prohibits AI, bots, group and reverse trading, while Lucid permits trade copiers.</p>' }],
    pickIntro: 'Both have a one-day pass and a no-evaluation plan. Alpha is about fewer, larger withdrawals; Lucid is about payout frequency and one-time pricing.',
    pickA: { tag: 'Pick for big withdrawals', bullets: ['You want up to $15,000 per withdrawal (Advanced)', 'You want no DLL and no news restrictions (Advanced)', 'You want caps of $3,000 to $5,000 from your first withdrawal (Standard)', 'You want the option to drop the qualified consistency rule (Standard add-on)'] },
    pickB: { tag: 'Pick for payout frequency', bullets: ['You want daily payouts (LucidDaily)', 'You want to request without counting winning days (Pro, Direct)', 'You want to pay once, with free activation on the evaluation', 'You want a 150K one-day-pass evaluation (Pro)'] },
    faq: [
      { q: 'Is Alpha Futures or Lucid Trading better?', a: 'For big, infrequent withdrawals, <strong>Alpha Advanced</strong> ($15,000 per request, no DLL, no news restrictions). For frequent payouts, <strong>Lucid</strong>: LucidDaily pays daily and Pro and Direct have no fixed window. On the one-day passes, Alpha Zero and Lucid Pro are close; Pro goes up to 150K and lets you switch the DLL off.' },
      { q: 'Which is cheaper, Alpha Futures or Lucid?', a: 'It depends on the plan and how fast you pass. With code CHAMP, Alpha\'s Dec 29, 2026 checkout quote put a 50K Alpha Standard at <strong>$74.50</strong> and a 50K Zero at $101.40 for the first month (50% and 40% off their $149 and $169 list prices), and each further month in the evaluation bills again. Lucid Pro 50K is $181.43 one-time list, or <strong>$90.72</strong> with CHAMP (50% off at our Nov 30, 2026 checkout; our math), and Lucid Flex 50K $64.22. On the no-evaluation plans, Alpha Direct 50K works out to $259.50 with CHAMP and Lucid Direct 50K to $257.50 (our math).' },
      { q: 'Do Alpha Futures and Lucid both have a one-day pass?', a: 'Yes. <strong>Alpha Zero</strong> has a 1-day evaluation minimum and no evaluation consistency rule (25K to 100K). <strong>Lucid Pro</strong> also has no evaluation consistency rule (25K to 150K). Both then check 40% consistency once funded.' },
      { q: 'Which allows bigger withdrawals, Alpha or Lucid?', a: 'Alpha Advanced, at up to <strong>$15,000 per request</strong> ($1,000 minimum). Lucid caps Pro and Direct at $3,500 per payout on 150K; LucidDaily has no per-payout cap above the buffer, but hitting the max daily sim profit ($6K to $12K) moves the account live.' },
      { q: 'How many accounts can you have at Alpha and Lucid?', a: 'Alpha: 5 qualified accounts on Zero, Standard or Direct, or 3 if you hold any Advanced account (Alpha\'s own pages conflict on some details, so check before you scale), with one individual per household. Lucid: up to 5 funded accounts per household (all types combined), with no more than 10 accounts in total across evaluations and funded accounts.' },
      { q: 'Is Alpha Futures monthly?', a: 'Zero, Standard and Advanced are monthly subscriptions that stop once you pass; qualified accounts carry no monthly fee and activation is $0. Alpha Direct is a one-time payment, and so are the limited OPS 003 Static and OPS 002 Alpha Daily releases.' },
    ],
  },
  {
    vsSlug: 'fundednext-vs-lucid-trading', a: 'fundednext', b: 'lucid-trading', wave: 2, datePublished: '2026-10-23', dateModified: '2026-12-29', nameA: 'FundedNext Futures',
    title: 'FundedNext Futures vs Lucid Trading (2026): Flex vs Flex',
    metaDesc: 'FundedNext Flex (95% split, no DLL) vs Lucid Flex (90/10, DLL on by default), plus Rapid Daily vs LucidDaily and Direct vs Direct: rules, caps and prices.',
    ogDesc: 'FundedNext Flex vs Lucid Flex, Rapid Daily vs LucidDaily and Direct vs Direct, side by side.',
    heroSub: 'Both firms sell a plan called Flex, a daily-payout plan and a no-evaluation Direct account. FundedNext\'s Flex pays 95% with no daily loss limit; Lucid\'s pays 90/10 with a DLL that\'s on by default. Here\'s how the matching plans compare.',
    verdict: [
      `<strong>FundedNext Futures</strong> pays the higher split on Flex (95%) with no daily loss limit and no buffer, but caps each withdrawal at 50% of profit ($1,500 / $2,500 / $4,000 on 50K to 150K) and concludes the account after 5 rewards. Flex, Rapid and Direct all use end-of-day drawdown, news trading is allowed on all of them (straddle orders have been banned since Dec 18, 2026), and fees are one-time. Rapid Daily has no consistency rule at either stage. Its $453M+ payout total (Dec 29, 2026) covers all FundedNext programs, not just futures.`,
      `<strong>Lucid Trading</strong>'s Flex pays 90/10, has a DLL that's on by default (off costs more) and pays 50% of profit (up to $1,000 to $3,000) after 5 profit days, for up to 5 payouts, then you join Lucid’s live review pool (Lucid’s Flex article says you are moved live). LucidDaily pays daily with no per-payout cap above the buffer, where FundedNext Rapid Daily caps each payout at $600 to $2,500. Lucid also covers 25K and 150K on every plan, its Pro plan passes in a day and CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout.`,
    ],
    callout: 'Want the <strong>highest split</strong> (95%) and no DLL? FundedNext Flex. Want <strong>daily payouts with no per-payout cap</strong>, or a 25K or 150K account on any plan? Lucid.',
    keyDiffs: [
      ['Split', 'FundedNext: Flex 95%, Rapid and Direct 90%. Lucid: 90/10 everywhere.'],
      ['Flex caps', 'FundedNext: 50% of profit up to $1,500 / $2,500 / $4,000 (50K to 150K). Lucid: 50% up to $1,000 / $2,000 / $2,500 / $3,000 (25K to 150K).'],
      ['Daily payouts', 'FundedNext Rapid Daily: $600 to $2,000 per payout for payouts 1-3, then $850 to $2,500, with no consistency rule at all. LucidDaily: no per-payout cap above the buffer.'],
      ['Daily loss limit', 'FundedNext: none on Flex or on Rapid Pro without the add-on; Rapid Daily $500 to $1,250; Direct $1,000 to $3,000. Lucid: on by default on Pro, Flex and Daily, or off for a higher price.'],
      ['Account life', 'FundedNext Flex, Rapid and Direct conclude after 5 rewards. Lucid: payout 5 leads toward a live account.'],
      ['News', 'FundedNext: allowed on every account, but straddle orders are banned (since Dec 18, 2026). LucidDaily: red-folder news is a hard breach once funded.'],
    ],
    plans: {
      h2: 'Plan by plan: FundedNext Flex, Rapid and Direct vs Lucid',
      intro: '<p>FundedNext Futures sells Flex (50K to 150K), Rapid in Pro and Daily versions (25K to 100K) and Direct (50K to 150K, no challenge); Legacy is no longer listed for sale. Lucid sells Pro, Flex, Daily and Direct at 25K to 150K.</p>',
      matchups: [
        { t: 'FundedNext Flex <span class="v">vs</span> Lucid Flex', tag: 'Flex vs Flex', d: 'Both check 40% consistency in the evaluation and none funded, and both pay out 50% of profit per withdrawal after 5 qualifying days. FundedNext pays 95%, has no DLL and asks for lower targets ($2,500 / $5,000 / $8,000 vs $3,000 / $6,000 / $9,000) with tighter drawdown ($1,500 / $2,500 / $4,000 vs $2,000 / $3,000 / $4,500). Its cap is lower at 50K ($1,500 vs $2,000) and higher at 150K ($4,000 vs $3,000). FundedNext Flex concludes after 5 rewards; after 5 payouts Lucid Flex puts you in Lucid’s live review pool.' },
        { t: 'FundedNext Rapid Daily <span class="v">vs</span> LucidDaily', tag: 'Daily payouts', d: 'Rapid Daily passes in a day with no consistency rule at either stage and keeps end-of-day drawdown, but has a soft DLL ($500 / $1,000 / $1,250) and caps each payout at $600 / $1,000 / $2,000 for the first three, then $850 / $1,250 / $2,500 ($250 minimum); it concludes after 5 rewards. LucidDaily\'s funded drawdown is intraday by default and its DLL is on by default, with no per-payout cap above the buffer ($500 minimum).' },
        { t: 'FundedNext Rapid Pro <span class="v">vs</span> Lucid Pro', tag: '1-day passes, 40% funded', d: 'Neither checks consistency in the evaluation; both check 40% once funded. Rapid Pro has no DLL unless you buy the add-on (which lowers the price), pays every 3 days, caps each payout at $600 to $2,500 and concludes after 5 rewards. Lucid Pro\'s DLL is on by default, it caps payouts at $1,000 to $3,500, and payout 5 puts you in the live review pool.' },
        { t: 'FundedNext Direct <span class="v">vs</span> Lucid Direct', tag: 'No challenge', d: 'Both skip the evaluation and both check 20% consistency. FundedNext Direct (50K to 150K) has a soft DLL ($1,000 / $2,000 / $3,000), a buffer of $2,100 / $3,600 / $5,100 and withdrawals capped at $1,200 / $2,000 / $2,500, paid at 90% and concluding after 5 rewards. Lucid Direct (25K to 150K) has a DLL from 50K, caps payouts at $1,000 to $3,500 and pays 90/10.' },
      ],
    },
    prices: {
      h2: 'FundedNext Futures vs Lucid Trading price',
      intro: '<p><strong>Both charge one time, with no activation fee on FundedNext\'s accounts or on Lucid\'s evaluations.</strong> FundedNext\'s prices below are its offer prices for a new futures user\'s first purchase (since Dec 15, 2026; its price table still says Flex\'s covers the first 2), and later purchases cost more. Its help center says a partner code like CHAMP matches "the best available official FundedNext discount", but we haven\'t confirmed CHAMP\'s price there at checkout. Lucid\'s are its Dec 29, 2026 list prices with the DLL on, and CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout.</p>',
      after: '<p>At 50K, FundedNext Flex is $74.99 at its offer price, against $64.22 for Lucid Flex with CHAMP (our math). FundedNext Rapid is $149.99 at 50K on a first purchase, or $40 less with the optional DLL add-on, and Direct 50K is $129.99 on a new user\'s first purchase ($149.99 after; FundedNext repriced Direct on Dec 18, 2026), against $257.50 for Lucid Direct with CHAMP.</p>',
    },
    payouts: {
      h2: 'FundedNext vs Lucid payout rules and caps',
      intro: '<p><strong>Which pays out faster?</strong> Both have a daily plan: FundedNext Rapid Daily and LucidDaily. FundedNext says 99.99% of payouts are processed within 24 hours, and Rapid Pro pays every 3 days; Lucid sends approved funds within 2 business days. FundedNext rewards are requested at the end of the day, and placing a trade that day removes the transfer option.</p>',
      after: '<p>Minimums differ: FundedNext\'s minimum withdrawal is $250 on Flex and Rapid and $800 / $1,500 / $2,000 on Direct; Lucid\'s is $500. Since Dec 4, 2026 each FundedNext withdrawal method has its own limits (crypto $250 to $1,000 a withdrawal, bank transfer $1,000 to $50,000) and a processing fee of up to 3.5% applies, so a large Flex or Direct withdrawal may need bank transfer or RiseWorks.</p>',
    },
    extra: [{ id: 'limits', nav: 'News & limits', eyebrow: 'Fine print', h2: 'News trading, account limits and copy trading', html: '<p><strong>News.</strong> FundedNext allows news trading on every futures account, and all positions must be closed by 3:10 PM CT; since Dec 18, 2026 it bans straddle orders (buy and sell stop or limit orders on opposite sides of price). Lucid allows it on Pro, Flex and Direct; on LucidDaily, red-folder news is a hard breach once funded.</p><p><strong>Accounts.</strong> FundedNext: up to 5 active funded accounts per user and per household, no more than 10 issued per calendar month, and challenges up to $750K of combined allocation. Lucid: up to 5 funded accounts per household across every Lucid type, with no more than 10 accounts in total. Both allow copying trades across your own accounts; FundedNext also allows copying to your own accounts at other firms, but not signal services or group trading.</p><p><strong>About FundedNext\'s total.</strong> The $453M+ it publishes (Dec 29, 2026) covers all FundedNext programs, including its non-futures accounts, so it isn\'t a futures-only figure.</p>' }],
    pickIntro: 'Both sell a Flex plan, a daily plan and a Direct account. FundedNext wins on split and no DLL; Lucid wins on daily-payout caps and size range.',
    pickA: { tag: 'Pick for the 95% split', bullets: ['You want a 95% split (Flex)', 'You want no daily loss limit (Flex, or Rapid Pro without the add-on)', 'You want a daily-payout plan with no consistency rule at all (Rapid Daily)', 'You trade news (without straddle orders)'] },
    pickB: { tag: 'Pick for daily payouts + size range', bullets: ['You want daily payouts with no per-payout cap above the buffer (LucidDaily)', 'You want 25K to 150K on every plan', 'You want a higher Flex cap at 50K ($2,000)', 'You want your fifth payout to lead toward a live account'] },
    faq: [
      { q: 'Is FundedNext or Lucid better?', a: 'For the split and no daily loss limit, <strong>FundedNext Flex</strong> (95%, no DLL). For daily payouts, <strong>LucidDaily</strong> has no per-payout cap above the buffer, where FundedNext Rapid Daily caps at $600 to $2,500 but has no consistency rule at either stage. FundedNext\'s Flex, Rapid and Direct accounts conclude after 5 rewards.' },
      { q: 'FundedNext Flex vs Lucid Flex: which is better?', a: 'FundedNext Flex pays <strong>95%</strong> with no DLL and lower targets, but tighter drawdown and a $1,500 cap at 50K. Lucid Flex pays <strong>90/10</strong> with a DLL that\'s on by default and a $2,000 cap at 50K, and comes in 25K. Both check 40% consistency in the evaluation and none once funded, and both pay 50% of profit per withdrawal.' },
      { q: 'Which is cheaper, FundedNext or Lucid?', a: 'At 50K, Lucid Flex is <strong>$64.22</strong> with CHAMP (50% off at our Nov 30, 2026 checkout; our math on Lucid\'s Dec 29, 2026 list price), and FundedNext Flex is <strong>$74.99</strong> at its offer price (a new futures user\'s first purchase). Neither has an activation fee. FundedNext\'s help center says a partner code like CHAMP matches its best official discount; check both at checkout, since FundedNext\'s offer prices change.' },
      { q: 'Does FundedNext Futures have a daily loss limit?', a: 'Not on Flex, or on Rapid Pro unless you buy the optional DLL add-on (which lowers the price). Rapid Daily has one ($500 / $1,000 / $1,250) and so does Direct ($1,000 / $2,000 / $3,000, a soft stop). Lucid\'s DLL is on by default on Pro, Flex and Daily.' },
      { q: 'Is FundedNext\'s $453M+ payout total for futures only?', a: 'No. FundedNext\'s published total covers all of its programs, not just FundedNext Futures, so it isn\'t a like-for-like figure for a futures comparison. We haven\'t verified a published total for Lucid yet.' },
      { q: 'Can you trade news on FundedNext or Lucid?', a: 'FundedNext: yes, on every futures account (all positions closed by 3:10 PM CT), though straddle orders have been banned since Dec 18, 2026. Lucid: yes on Pro, Flex and Direct; not on LucidDaily once funded, where red-folder news is a hard breach.' },
    ],
  },
  {
    vsSlug: 'alpha-futures-vs-tradeify', a: 'alpha-futures', b: 'tradeify', wave: 2, datePublished: '2026-10-23', dateModified: '2026-12-29',
    title: 'Alpha Futures vs Tradeify (2026): Monthly vs One-Time',
    metaDesc: 'Alpha bills evals monthly; Tradeify is one-time with no activation fee. Zero, Standard, Advanced & Direct vs Growth Gauntlet, Select & Lightning.',
    ogDesc: 'Monthly vs one-time pricing, $15K withdrawals vs daily payouts, plan by plan.',
    heroSub: 'Alpha\'s evaluations are monthly subscriptions; Tradeify\'s plans are one-time payments. Past the billing, the big differences are Alpha Advanced\'s $15,000 withdrawals and Tradeify Select\'s daily payouts.',
    verdict: [
      `<strong>Alpha Futures</strong> is built around fewer, larger withdrawals: up to 4 a month, each after 5 winning days of $200 or more, capped at $1,000 to $2,500 on Zero, $3,000 to $5,000 on Standard and $15,000 per request on Advanced. Advanced has no daily loss limit at any stage and no news restrictions, and Zero needs just 1 evaluation day. Evaluations are monthly until you pass, with $0 activation; Direct is a one-time, straight-to-funded plan, and the limited OPS 002 Alpha Daily pays daily. Alpha publishes $120M in approved payouts (its homepage, Dec 29, 2026) and says approved payouts are paid within five business days.`,
      `<strong>Tradeify</strong> charges once and never an activation fee. Its Select evaluation has no daily loss limit on 25K to 150K; after passing you choose Daily payouts (capped at $600 to $2,500) or Flex (no DLL, 50% of profit up to $1,250 to $4,500 every 5 winning days). The Growth Gauntlet (since Dec 20, 2026, in place of the Growth evaluation) has no evaluation consistency rule or minimum days, but a soft DLL, a 40% funded rule, flat caps and a 5-payout limit; Lightning skips the evaluation, Miami Plan V3 pays daily on micros-only 10K to 50K accounts, and a permanent Select 300K pays up to $10,000 per Flex payout. Tradeify publishes a $500M+ payout total (its homepage, Dec 29, 2026).`,
    ],
    callout: 'Want <strong>$15,000 withdrawals with no DLL or news limits</strong>? Alpha Advanced. Want <strong>daily payouts</strong> and one-time pricing with no activation fee? Tradeify Select.',
    keyDiffs: [
      ['Billing', 'Alpha Zero, Standard and Advanced: monthly until you pass; Direct one-time. Tradeify: one-time on every plan since 03/31/26.'],
      ['Payout timing', 'Alpha: up to 4 withdrawals a month (daily on the limited OPS 002 Alpha Daily). Tradeify: Select Daily and Miami Plan V3 daily; the Growth Gauntlet every 3 days; Select Flex after 5 winning days; Lightning once its profit goal and consistency rule are met.'],
      ['Biggest withdrawal', 'Alpha Advanced: $15,000 per request. Tradeify: up to $10,000 per payout on the Select 300K Flex path; $4,500 on Select Flex 150K.'],
      ['No DLL', 'Alpha: Advanced (evaluation and qualified), Standard (evaluation only) and Zero with its optional add-on. Tradeify: the Select evaluation and Select Flex (25K to 150K); Lightning at 25K; Miami Plan V3 if you buy the no-DLL build.'],
      ['One-day pass', 'Alpha Zero (1-day minimum) and the Tradeify Growth Gauntlet (no minimum days); no evaluation consistency rule on either.'],
      ['Accounts', 'Alpha: 5 qualified, or 3 if you hold any Advanced (Alpha\'s own pages conflict on some details, so check before you scale); one person per household. Tradeify: 5 sim-funded per household in any mix, plus up to 5 active Growth Gauntlets (10 in total).'],
    ],
    plans: {
      h2: 'Plan by plan: Alpha Zero, Standard, Advanced and Direct vs Tradeify',
      intro: '<p>Both firms sell four main ways in, and each has a close counterpart on the other side. Tradeify also sells a permanent Select 300K and Miami Plan V3, and Alpha had two limited OPS releases open on Dec 29, 2026.</p>',
      matchups: [
        { t: 'Alpha Zero <span class="v">vs</span> Tradeify Growth Gauntlet', tag: 'One-day evaluations', d: 'Neither checks consistency in the evaluation, and both have a soft DLL (Zero $500 to $2,000, which an optional add-on removes; the Gauntlet $300 to $3,750). Funded, both check 40%. Zero covers 25K to 100K and caps withdrawals at $1,000 to $2,500, up to 4 a month; the Gauntlet covers 10K to 150K, pays every 3 days with flat caps of $500 to $2,500 and closes after its 5th payout.' },
        { t: 'Alpha Advanced <span class="v">vs</span> Tradeify Select Flex', tag: 'No daily loss limit', d: 'Both check 40% in the evaluation by default and none funded. Advanced has no DLL at either stage and no news restrictions, and allows $15,000 per request up to 4 times a month. Select\'s evaluation has no DLL on 25K to 150K and neither does the Flex path, which caps each payout at $1,250 to $4,500 every 5 winning days. Advanced costs $209 to $489 a month; Select is $99 to $459 once, depending on the consistency option you choose.' },
        { t: 'Alpha Standard <span class="v">vs</span> Tradeify Select Daily', tag: 'Frequency vs size', d: 'Standard checks 50% in the evaluation and 40% qualified (an optional add-on, +$70 to $110 a month and not discounted by codes, removes the qualified rule), and caps withdrawals at $3,000 to $5,000, up to 4 times a month. Select Daily checks 40% in the evaluation by default and none funded, and pays daily, capped at $600 to $2,500. Both add a DLL only once funded (Standard $1,000 to $3,000; Select Daily $500 to $1,750).' },
        { t: 'Alpha Direct <span class="v">vs</span> Tradeify Lightning', tag: 'No evaluation', d: 'The same first profit goal ($1,500 / $3,000 / $6,000 / $9,000), 20% consistency to start (Lightning rises to 25%, then 30%) and the same early caps ($1,000 / $2,000 / $2,500 / $3,000). Alpha Direct\'s minimum is $500 against Lightning\'s $1,000, and it can pay up to 4 times a month; Lightning has no minimum day count. Lightning lists lower at every size ($345 to $796 vs $349 to $859), but with CHAMP (50% off Alpha Direct in Alpha\'s checkout price quote and 30% off at Tradeify in its checkout price preview, both Dec 29, 2026) Alpha Direct works out cheaper at every size (our math).' },
      ],
    },
    prices: {
      h2: 'Alpha Futures vs Tradeify price: monthly vs one-time',
      intro: '<p><strong>Alpha bills monthly; Tradeify bills once.</strong> Alpha Zero, Standard and Advanced charge each month until you pass (the subscription stops then, and activation is $0); Direct is one-time. Tradeify has been one-time on every plan since 03/31/26, with no activation fee. Both sets of prices below are list, with CHAMP worked out underneath: at Alpha, 50% off Standard, Advanced and Direct and 40% off Zero (Alpha\'s own checkout price quote, Dec 29, 2026; add-ons aren\'t discounted), and 30% off every Tradeify plan (Tradeify\'s own checkout price preview, Dec 29, 2026).</p>',
      after: '<p>At 50K, one month of Alpha Standard is $74.50 after CHAMP and Alpha Zero $101.40, against $95.20 one-time for the Tradeify Growth Gauntlet and $121.80 for Select (our math). Each further month in an Alpha evaluation bills again, and we haven\'t confirmed whether CHAMP repeats on renewals. If you fail, Alpha Zero\'s evaluation resets cost $79 to $249 and Standard\'s $129 to $299; the Gauntlet has no resets (you buy a new account), Select resets cost $75 to $239 in Tradeify\'s help center, and codes don\'t apply to Tradeify\'s resets.</p>',
    },
    payouts: {
      h2: 'Alpha vs Tradeify payout rules and caps',
      intro: '<p><strong>Which pays out faster?</strong> Tradeify Select Daily and Miami Plan V3 let you request every day; the Growth Gauntlet pays every 3 days, Select Flex after 5 winning days, and Lightning has no minimum day count. Alpha allows up to 4 withdrawals a month with no assigned dates, each after 5 winning days of $200+ on Zero, Standard and Advanced (Direct uses a profit target instead; the limited OPS 002 Alpha Daily pays daily). Alpha says approved requests are paid in five business days or less; Tradeify says payouts are usually processed within 24 hours of approval. Both pay the trader 90% on their main plans (on Miami you choose 70%, 80% or 90%).</p>',
      after: '<p>On Zero, Standard and Advanced, each Alpha withdrawal is up to 50% of profit, and the max loss limit doesn\'t reset when you withdraw. Tradeify Select Flex also pays out 50% of profit per request.</p>',
    },
    extra: [{ id: 'limits', nav: 'News & limits', eyebrow: 'Fine print', h2: 'News rules, account limits and copy trading', html: '<p><strong>News.</strong> Alpha has no news restrictions in any evaluation or on Advanced qualified accounts; on Zero, Standard and Direct qualified accounts, no orders may execute within 2 minutes either side of a red-folder event (you may hold through it), and profit from trades in that window is voided. Tradeify allows news trading, per its help center.</p><p><strong>Accounts.</strong> Alpha: 5 qualified accounts on Zero, Standard (3 if bought before Jul 27, 2026) or Direct, but any active Advanced caps you at 3 (Alpha\'s own pages conflict on some details, so check before you scale), and only one individual per household. Tradeify: 5 sim-funded accounts per household in any mix (at most 3 Select 300K), plus up to 5 active Growth Gauntlets, so 10 in total; residents of some countries must pass identity verification before they get a funded account. Both allow copying trades across your own accounts, and through Alpha\'s Tradecopia integration an Alpha account can lead or follow your accounts at other prop firms; Tradeify bars opposing positions and copying between people, and Alpha bars AI, bots, group and reverse trading.</p><p><strong>Trading rules.</strong> On Tradeify funded accounts, more than half of your trades and profit must come from trades held longer than 10 seconds, and you must trade at least once a week. Positions close at 4:45 PM ET at Tradeify and must be closed before 4:20 PM ET at Alpha.</p>' }],
    pickIntro: 'Alpha suits traders who withdraw less often but in larger amounts. Tradeify suits traders who want daily payouts and one up-front price.',
    pickA: { tag: 'Pick for large withdrawals', bullets: ['You want up to $15,000 per withdrawal (Advanced)', 'You want no DLL and no news restrictions (Advanced)', 'You want caps of $3,000 to $5,000 from your first withdrawal (Standard)', 'You want a no-evaluation plan with a $500 minimum payout (Direct)'] },
    pickB: { tag: 'Pick for daily payouts + one-time pricing', bullets: ['You want daily payouts (Select Daily)', 'You want to pay once, with no activation fee', 'You want an evaluation from 10K with no minimum days (Growth Gauntlet)', 'You want a funded path with no DLL (Select Flex)'] },
    faq: [
      { q: 'Is Alpha Futures or Tradeify better?', a: 'For large, infrequent withdrawals, <strong>Alpha Advanced</strong>: up to $15,000 per request with no DLL or news restrictions. For frequent payouts and one up-front price, <strong>Tradeify</strong>: Select Daily pays daily and every plan is one-time. Their one-day-pass and no-evaluation plans (Zero vs the Growth Gauntlet, Direct vs Lightning) are close.' },
      { q: 'Is Alpha Futures monthly or one-time?', a: 'Alpha Zero, Standard and Advanced are <strong>monthly subscriptions</strong> that stop once you pass; qualified accounts have no monthly fee and activation is $0. Alpha Direct is one-time. Tradeify is <strong>one-time on every plan</strong> (since 03/31/26).' },
      { q: 'Which is cheaper, Alpha Futures or Tradeify?', a: 'For a fast pass, close. With code CHAMP, Alpha\'s Dec 29, 2026 checkout quote put a 50K Alpha Standard at <strong>$74.50</strong> and a 50K Zero at $101.40 for the first month; Tradeify\'s own checkout price preview the same day took 30% off, which puts the 50K Growth Gauntlet at <strong>$95.20</strong> one-time on its $136 list price (our math). Each further month in an Alpha evaluation bills again, so a slow pass costs more at Alpha.' },
      { q: 'Which has no daily loss limit, Alpha or Tradeify?', a: 'Alpha Advanced has none at either stage, and Alpha Standard has none in the evaluation. Tradeify\'s Select evaluation and Select Flex path have none on 25K to 150K, and Lightning has none at 25K. Alpha Zero (unless you buy its no-DLL add-on), the Tradeify Growth Gauntlet, Select Daily (funded), Select 300K and Lightning from 50K all have one; on Tradeify Miami Plan V3 you choose none or soft at purchase.' },
      { q: 'Which allows bigger payouts, Alpha or Tradeify?', a: 'Alpha Advanced, at up to <strong>$15,000 per request</strong>. Tradeify\'s largest is up to $10,000 per payout on the Select 300K Flex path; on 25K to 150K, Select Flex tops out at $4,500, and Select Daily and the Growth Gauntlet at $2,500.' },
      { q: 'How many accounts can you have at Alpha and Tradeify?', a: 'Alpha: 5 qualified accounts on Zero, Standard or Direct, or 3 if you hold any Advanced (Alpha\'s own pages conflict on some details, so check before you scale), with one individual per household. Tradeify: 5 sim-funded accounts per household in any mix of plans, plus up to 5 active Growth Gauntlets, so 10 in total; Tradeify\'s KYC policy requires identity verification before funding for residents of some countries.' },
    ],
  },
];

/* ============================================================
   RUN
   ============================================================ */
function main() {
  const argWave = process.argv.indexOf('--wave');
  const wave = argWave > 0 ? Number(process.argv[argWave + 1]) : RELEASE_WAVE;
  // 1) generated pages (written raw here, then filled below; the report compares the final file with
  //    what was on disk before the run, so an unchanged rebuild prints "= same")
  const generated = new Map(); // relative file -> content before this run
  for (const c of CONFIGS) {
    if ((c.wave || 1) > wave) { console.log(`· skip   vs/${c.vsSlug}.html (wave ${c.wave})`); continue; }
    const out = path.join(ROOT, 'vs', c.vsSlug + '.html');
    const old = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
    generated.set(`vs/${c.vsSlug}.html`, old);
    fs.writeFileSync(out, carryChrome(page(c), old));
  }
  // 2) hub first (so the per-page breadcrumbs/related blocks can link it), then refresh every page on disk
  let disk = diskPages();
  const hubFile = path.join(ROOT, 'vs', 'index.html');
  const hubOld = fs.existsSync(hubFile) ? fs.readFileSync(hubFile, 'utf8') : null;
  fs.writeFileSync(hubFile, carryChrome(hubPage(disk), hubOld));
  for (const p of disk) {
    const file = path.join(ROOT, p.file);
    const before = fs.readFileSync(file, 'utf8');
    const after = fillPage(before, p.file, disk);
    if (after !== before) fs.writeFileSync(file, after);
    const orig = generated.has(p.file) ? generated.get(p.file) : before;
    console.log(after === orig ? `= same   ${p.file}` : `✓ ${generated.has(p.file) ? 'write' : 'fill '}  ${p.file}`);
  }
  disk = diskPages();
  const hubNew = carryChrome(hubPage(disk), hubOld);
  fs.writeFileSync(hubFile, hubNew);
  console.log(`${hubNew === hubOld ? '= same' : '✓ hub '}   vs/index.html (${disk.length} pages)`);
  // 3) snippets for sitemap.xml and _redirects
  let sitemap = `  <url>\n    <loc>${SITE}/vs/</loc>\n    <lastmod>${MODIFIED}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>\n`;
  let redirects = '# Reverse-order head-to-head URLs → the one canonical page per pair (paste into /_redirects)\n';
  for (const p of disk) {
    sitemap += `  <url>\n    <loc>${SITE}/vs/${p.vsSlug}</loc>\n    <lastmod>${p.dateModified}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>\n`;
    redirects += `/vs/${pairSlug(p.pair[1], p.pair[0])}  /vs/${p.vsSlug}  301\n`;
  }
  fs.writeFileSync(path.join(ROOT, 'vs', '_sitemap.txt'), sitemap);
  fs.writeFileSync(path.join(ROOT, 'vs', '_redirects.txt'), redirects);
  console.log(`\nSnippets: vs/_sitemap.txt (${disk.length + 1} urls), vs/_redirects.txt (${disk.length} reverse-order 301s)`);
  console.log('Next: node tools/pc-build.mjs  (injects the shared chrome into new pages)');
}

module.exports = { page, fillPage, carryChrome, diskPages, FIRMS, TABLES, PRICE_SRC, titleTag };
if (require.main === module) main();
