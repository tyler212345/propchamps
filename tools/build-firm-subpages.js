#!/usr/bin/env node
/**
 * build-firm-subpages.js — generate /firms/<firm>/<page>.html firm subpages
 * (payout rules, account chooser, promo/discount codes) in the /blog/ article layout.
 *
 * After generating, run: node tools/pc-build.mjs (injects the shared chrome; idempotent)
 *
 * HOW IT WORKS
 *   Each page is one entry in CONFIGS: bespoke prose + tables. Every rule number
 *   and price that firms.js holds is READ from data/firms.js at build time (and the
 *   build fails loudly if a field changes shape), so tables stay in sync with the
 *   single source of truth. A few values firms.js does not hold (per-size buffers,
 *   Apex payouts 2-5, Apex PA scaling tiers, Tradeify minimums...) come from the
 *   help-center checks (Nov 30, 2026, re-checked Dec 28-29, 2026) and live in VF
 *   below, each with its source label; where firms.js also holds the value the
 *   build asserts the two agree.
 *
 * DATES (per page — never one shared date)
 *   Every config carries its own `checked` date (ISO). It drives "Last verified",
 *   Article dateModified, article:modified_time and the sitemap <lastmod>, so
 *   re-checking one page never re-dates the others. `published` (default
 *   2026-10-23, the first wave) is the schema datePublished.
 *   Promo-code pages may also carry `stamp: 'YYYY-MM'`, the month named in the
 *   title ({STAMP} -> "Dec 2026") and H1 ({STAMP_LONG} -> "December 2026"). The
 *   stamp must be the checked month or the month after it (a page checked on
 *   Nov 30 may ship as "Dec 2026"; the body still says "checked Nov 30, 2026").
 *   Once the build date is past the stamped month, the stamp falls back to the
 *   year alone and the build prints a RE-CHECK warning, so a stale month never
 *   reaches a title. Payout-rules and chooser pages use "(2026)", never a month.
 *
 * CHAMP FIGURES (owner rule: publish only confirmed figures, each with basis + date)
 *   CHAMP below is the one place a CHAMP figure is written. firms.js promo.discount
 *   must agree with it, or the build fails; Alpha and Vest carry per-plan rates
 *   that are checked against each plan's "Promo Code" row. Firms with no
 *   site-wide figure (MFF, Top One, FundedNext) get "Code CHAMP" wording only,
 *   and the build fails if their pages use deal / discount / % off / save
 *   wording outside the approved dated sentences (MFF_OBS and TO_OBS, only on
 *   that firm's promo page; FN_QUOTE and FN_FLEX, FundedNext's own words). No
 *   other discount code may appear on any page: the BANNED_CODES guard fails
 *   the build if one does. Every page must carry the commission line
 *   (COMMISSION) next to its firm CTAs.
 *
 * WAVES + LINKS
 *   Pages ship in waves (1 = Oct 2026 P0, 2 = Oct 2026 P1, 3 = Dec 2026 promo
 *   pages). Every cross-link to another page (vs pages, blog posts, tools, best
 *   lists, sibling subpages) is emitted only if that page EXISTS ON DISK at build
 *   time (vs/ is scanned for the firm's head-to-heads), so re-run this script
 *   after new pages land.
 *     node tools/build-firm-subpages.js            # build every wave
 *     node tools/build-firm-subpages.js --wave=2   # build waves 1-2 only; later-wave
 *                                                  # subpages are treated as not
 *                                                  # yet published (never linked)
 *   Then: node tools/pc-build.mjs
 *   PC_BUILD_DATE=YYYY-MM-DD overrides "today" for the month-stamp check.
 *
 * WRITES: firms/<firm>/<page>.html for each built config. Sitemap <url> entries
 *   (lastmod = each page's own checked date) are printed to stdout; paste them
 *   into sitemap.xml by hand.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://propchamps.net';
// Share cards are cached by image URL, so og:image / twitter:image carry the card's content hash
// (tools/pc-build.mjs writes the same ?v= on every page).
const OG_IMAGE = SITE + '/og-image.jpg?v=' + require('crypto').createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'og-image.jpg'))).digest('hex').slice(0, 8);
const PUBLISHED_DEFAULT = '2026-10-23';   // schema datePublished for the first two waves
const BUILD_DATE = process.env.PC_BUILD_DATE || new Date().toISOString().slice(0, 10);
const WAVE_ARG = process.argv.find((a) => /^--wave=\d+$/.test(a));
const WAVE = WAVE_ARG ? Number(WAVE_ARG.slice(7)) : Infinity;
/** "Last verified" date of the page being rendered: set per page in render() from c.checked. */
let VERIFIED = '';

/* ---------------- basics ---------------- */
function die(msg) { console.error('build-firm-subpages: ' + msg); process.exit(1); }
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => esc(s).replace(/"/g, '&quot;');
const stripTags = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
function same(a, b, what) { if (JSON.stringify(a) !== JSON.stringify(b)) die(what + ' — firms.js and VF disagree: ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b)); }

/* ---------------- dates + month stamps ---------------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const isoOk = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(String(iso));
/** "2026-11-30" -> "Nov 30, 2026" */
function dLabel(iso) { return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); }
const monthIndex = (iso) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
const STALE = [];
/** Title/H1 stamps for a page: {short:'Dec 2026', long:'December 2026'}, or the year alone once the stamped month is over. */
function stampsFor(c) {
  if (!c.stamp) return null;
  if (!/^\d{4}-\d{2}$/.test(c.stamp)) die(c.url + ': stamp must be YYYY-MM, got ' + c.stamp);
  const s = monthIndex(c.stamp + '-01'), k = monthIndex(c.checked);
  if (s < k || s > k + 1) die(c.url + ': stamp ' + c.stamp + ' must be the checked month or the month after it (checked ' + c.checked + '). Re-check the page and update `checked` first.');
  const y = c.stamp.slice(0, 4);
  if (monthIndex(BUILD_DATE) > s) { STALE.push(c.url + ' (stamped ' + c.stamp + ', checked ' + c.checked + ')'); return { short: y, long: y }; }
  const m = MONTHS[Number(c.stamp.slice(5, 7)) - 1];
  return { short: m.slice(0, 3) + ' ' + y, long: m + ' ' + y };
}

/* ---------------- firms.js ---------------- */
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'data', 'firms.js'), 'utf8'), sandbox);
const FIRMS = sandbox.window.FIRMS;
if (!FIRMS) die('could not load window.FIRMS');
function firm(slug) { const f = FIRMS[slug]; if (!f) die('no firm ' + slug); return f; }
function pd(slug, planName, label) {
  const p = (firm(slug).plansDetailed || []).find((x) => x.name === planName);
  if (!p) die(slug + ': no plansDetailed "' + planName + '"');
  const r = p.rules.find((x) => x[0] === label);
  if (!r) die(slug + ' / ' + planName + ': no rule "' + label + '"');
  return r[1];
}
function ps(slug, planName, label) {
  const p = (firm(slug).plansSummary || []).find((x) => x.name === planName);
  if (!p) die(slug + ': no plansSummary "' + planName + '"');
  const v = p.rules[label];
  if (v == null) die(slug + ' / ' + planName + ': no summary field "' + label + '"');
  return v;
}
const num = (t) => Number(String(t).replace(/[$,]/g, ''));
function fmt(n) {
  const r = Math.round(n * 100) / 100;
  return '$' + (Number.isInteger(r) ? r.toLocaleString('en-US') : r.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}
const TOK = /\$\d[\d,]*(?:\.\d+)?K?|\bNone\b/g;
/** All $ amounts (and "None") in a firms.js string, in order; asserts the count so a reshaped field fails the build. */
function vals(str, n, where) {
  const m = (String(str).match(TOK) || []).map((t) => t.replace(/,+$/, '')).map((t) => (/K$/.test(t) ? fmt(num(t.slice(0, -1)) * 1000) : t));
  if (n != null && m.length !== n) die('expected ' + n + ' values in ' + (where || '') + ' "' + str + '" — got ' + m.length);
  return m;
}
const sizesOf = (s) => String(s).split(/\s*[\/·]\s*/).map((x) => x.trim()).filter(Boolean);
// "Limited Alpha OPS release, open on Dec 29, 2026 (launched Dec 14)" -> "Dec 14"
const launched = (status, what) => (String(status).match(/launched ([A-Z][a-z]{2} \d{1,2})/) || die(what + ' status has no "launched <date>"'))[1];
const sizeNum = (z) => Number(String(z).replace(/K$/i, '')) * 1000;
const pct = (s, where) => { const m = String(s).match(/(\d+)\s*%/); if (!m) die('no % in ' + where + ': ' + s); return Number(m[1]); };
const range = (a) => a[0] + '–' + a[a.length - 1];
const off = (price, p) => fmt(num(price) * (1 - p / 100));
const list3 = (a) => a.join(' / ');
/** The firm's review page and subpage base: the "take-profit" slug lives at /firms/take-profit-trader. */
const FIRM_BASE = { 'take-profit': 'take-profit-trader' };
const baseOf = (slug) => '/firms/' + (FIRM_BASE[slug] || slug);

/* ---------------- CHAMP: the only CHAMP figures we publish (owner rule) ----------------
   Each figure carries its basis and date. firms.js promo.discount must match `fig`; a firm
   that is not listed here must have no figure in firms.js (MFF, Top One, FundedNext).
   `pct` is one rate for every plan; `plans` gives the rate per plansDetailed plan name
   (Alpha and Vest), and each plan's firms.js "Promo Code" row must carry that same rate. */
const CHAMP = {
  'lucid-trading': { fig: '50% off', pct: 50, basis: 'confirmed by our team at Lucid’s checkout on Nov 30, 2026' },
  'apex-trader': { fig: '90% off', pct: 90, basis: 'confirmed by our team at Apex’s checkout on Oct 27, 2026' },
  'tradeify': { fig: '30% off', pct: 30, basis: 'shown by Tradeify’s own checkout price preview on Dec 29, 2026, which priced a Select 50K at $121.80 instead of $174' },
  'take-profit': { fig: '40% off', pct: 40, basis: 'Take Profit Trader’s own price list, loaded through our link on Dec 29, 2026, priced every Test at 60% of list' },
  'alpha-futures': { fig: '40–50% off', basis: 'Alpha’s own checkout price quote, Dec 29, 2026: 50% off Standard, Advanced, Direct and OPS 003, 40% off Zero and OPS 002, with add-ons never discounted',
    plans: { 'Alpha Zero': 40, 'Alpha Standard': 50, 'Alpha Advanced': 50, 'Alpha Direct (one-time, straight to funded)': 50, 'Alpha OPS 003 Static (limited)': 50, 'Alpha OPS 002 Alpha Daily (limited)': 40 } },
  'vest-capital': { fig: '5–10% off', basis: 'Vest’s own checkout, which applied it automatically through our link on Dec 29, 2026: 10% off evaluations and 5% off Instant',
    plans: { 'Instant': 5, '1-Step Evaluation': 10, 'Custom 1-Step (builder)': 10 } },
};
/** The CHAMP rate for one plansDetailed plan (dies if the firm has no figure or the plan has no rate on file). */
function champPct(slug, plan) {
  const c = CHAMP[slug] || die(slug + ': no CHAMP figure on file');
  const v = c.plans ? c.plans[plan] : c.pct;
  if (v == null) die(slug + ': no CHAMP rate on file for plan "' + plan + '"');
  return v;
}
Object.keys(FIRMS).forEach((slug) => {
  const d = String((FIRMS[slug].promo || {}).discount);
  if (FIRMS[slug].promo.code !== 'CHAMP') die(slug + ': promo.code is not CHAMP');
  const c = CHAMP[slug];
  if (c) {
    if (d !== c.fig) die(slug + ': firms.js promo.discount "' + d + '" disagrees with the confirmed CHAMP figure "' + c.fig + '"');
    const plans = FIRMS[slug].plansDetailed || [];
    if (c.plans) Object.keys(c.plans).forEach((n) => { if (!plans.some((p) => p.name === n)) die(slug + ': CHAMP rate on file for plan "' + n + '", which firms.js no longer has'); });
    plans.forEach((p) => {
      const r = p.rules.find((x) => x[0] === 'Promo Code');
      if (!r || !/%/.test(r[1])) return;
      if (pct(r[1], slug + ' ' + p.name + ' Promo Code') !== champPct(slug, p.name)) die(slug + ' / ' + p.name + ': firms.js Promo Code "' + r[1] + '" disagrees with the CHAMP rate on file (' + champPct(slug, p.name) + '%)');
    });
  } else if (/\d/.test(d)) die(slug + ': firms.js promo.discount "' + d + '" is a figure, but no confirmed CHAMP figure is on file in CHAMP (add it there with its basis and date)');
});
/** The one dated MFF checkout observation the owner allows (MFF promo page + MFF review promo section only). */
const MFF_OBS = 'Through our link, MFF fills in code CHAMP for you. On Dec 29, 2026 its checkout showed 50% off (a 50K Rapid went from $209 to $104.50), labelled “Best public discount applied”. MFF applies its best public discount, so the amount can change.';
/** The one dated Top One checkout observation the owner allows (Top One promo page + Top One review promo section only). Filled in from firms.js below. */
let TO_OBS = '';
/** FundedNext's own help-center wording on partner codes (helpfutures.fundednext.com, "Referral Codes, Links & Campaigns"). */
const FN_QUOTE = 'Your code matches the best available official FundedNext discount.';
const FN_SRC = 'https://helpfutures.fundednext.com/en/articles/16927573-referral-codes-links-campaigns';
/** FundedNext's Flex offer article (help 15834431, updated Dec 15, 2026): its offer prices apply with an official or a partner coupon. */
const FN_FLEX = 'FundedNext’s Flex offer article (updated Dec 15, 2026) says its offer price, 47% below list on a new futures user’s first purchase and 40% below list after that, applies with “either an official coupon or a partner coupon”.';
const FN_FLEX_SRC = 'https://helpfutures.fundednext.com/en/articles/15834431';
/** Owner rule 6: the visible commission line next to every firm CTA. */
const COMMISSION = 'PropChamps earns a commission when you buy through our links or with code CHAMP.';
/** Owner rule 1: no discount code but CHAMP, anywhere. Case-sensitive on purpose ("Nov", "Rapid" and "Dec" are fine). */
const BANNED_CODES = /\b(NOFEE\d*|MYALPHA\d*|ALPHA\d{2}|CLUB|FNFLEX|RAPID|FNDIRECT|FNFBOGO|SANTAFN|BOGO\d*|BLACKFRIDAY|CYBERMONDAY|NOV|SAVENOW|VAULT|GEMS|FIFTYOFF|FORTYOFF|CYBER|LAUNCHPAD|MYSTERY|DASH|KPQQCFDP|LUMI|TAKEOFF\d*|PFD|VIBES|DGT|TRADERROB|12467|XMAS|SANTA|HOHOHO|WELCOME|20MT|ACTIVATE\d+|24AUDIT|62THEGODFUNDED|UNCAPPED|DIRECTBOGO|ARCHANA)\b/;
/** Public codes that are also ordinary words or initials ("Dec", "FN", "Daily", "Static"): banned only next to code / coupon / promo. */
const BANNED_CODES_CTX = (() => {
  const w = '(?:[Cc]odes?|CODES?|[Cc]oupons?|COUPONS?|[Pp]romos?|PROMOS?)', c = '(DEC|FN|STATIC|DAILY|FINAL|EDGE|STREAM|LAUNCH|EOD|BUILDER|30M)';
  return new RegExp(w + '(?:\\s+(?:is|was|of))?[\\s:"\'“”‘’(]{1,3}' + c + '(?![A-Za-z0-9_])|(?<![A-Za-z0-9_$])' + c + '["\'”’)]?\\s+' + w + '\\b');
})();

/* ---------------- VF: help-center values firms.js does not hold ----------------
   [READ] = official help-center / site page read directly on Nov 30, 2026 and re-checked against
   the Dec 28-29, 2026 audit (unchanged unless noted) · [IMPLIED] = our arithmetic.
   (Apex and Tradeify blocked our Oct 23 reader; since Nov 30 both help centers render in a
   local browser, so every value below was read first-hand.) */
const VF = {
  lucid: {
    minRequest: '$500',                                        // [READ] all paths
    approvedWithin: '2 business days',                         // [READ]
    intradayWindow: '6:00 PM to 3:45 PM ET',                   // [READ] DLL-on on-demand payouts
    proBuffer: ['$26,100', '$52,100', '$103,100', '$154,600'], // [READ] = size + initial MLL + $100
    dailyMaxSimProfit: ['$6,000', '$8,000', '$10,000', '$12,000'], // [READ]
    liveTarget: ['$2,000', '$4,000', '$6,000', '$9,000'],      // [READ] live bonus target
    liveBonus: ['$1,000', '$2,000', '$3,000', '$4,500'],       // [READ]
  },
  alpha: {
    methods: 'ACH, wire/SWIFT, Wise and Rise',                 // [READ]
    mins: { zero: '$200', standard: '$500', advanced: '$1,000', direct: '$500' }, // [READ]
  },
  apex: { // [READ] Apex help center + product picker, Nov 30, 2026
    minDaily: { intraday: ['$100', '$200', '$250', '$300'], eod: ['$100', '$250', '$300', '$350'] },
    ladder: {
      intraday: [[1000, 1500, 2000, 2500], [1000, 2000, 2500, 3000], [1000, 2500, 3000, 3000], [1000, 2500, 3000, 4000], [1000, 3000, 4000, 4000], [1000, 3000, 4000, 5000]],
      eod: [[1000, 1500, 2000, 2500], [1000, 1500, 2500, 3000], [1000, 2000, 2500, 3000], [1000, 2500, 3000, 3000], [1000, 2500, 4000, 4000], [1000, 3000, 4000, 5000]],
    },
    maxPAs: 20,
    // PA scaling (scaling-levels-pa-explained + daily-loss-limit-explained): [profit at the prior close, max minis, soft DLL]; same for Intraday and EOD PAs
    paTiers: {
      '25K': [['Under $1,000', 1, 500], ['$1,000+', 2, 500], ['$2,000+', 2, 1250]],
      '50K': [['Under $1,500', 2, 1000], ['$1,500+', 3, 1000], ['$3,000+', 4, 2000], ['$6,000+', 4, 3000]],
      '100K': [['Under $2,000', 3, 1750], ['$2,000+', 4, 1750], ['$3,000+', 5, 1750], ['$5,000+', 6, 2500], ['$10,000+', 6, 3500]],
      '150K': [['Under $2,000', 4, 2500], ['$2,000+', 5, 2500], ['$3,000+', 7, 2500], ['$5,000+', 10, 3000], ['$10,000+', 10, 4000]],
    },
    timeline: { review: '2 business days', sent: '3–4 business days', total: '5–11 business days' }, // payout article, revised Dec 8, 2026 (same figures)
    legacy: { sizes: ['25K', '50K', '100K', '150K', '250K', '300K'], caps: ['$1,500', '$2,000', '$2,500', '$2,750', '$3,000', '$3,500'] }, // legacy-pa-payout-parameters
  },
  tradeify: {
    legacyGrowth: { // [READ] help.tradeify.co/11083796, Nov 30, 2026. Growth is no longer sold (replaced by the Growth Gauntlet on Dec 20, 2026); existing accounts keep these rules
      caps: [['$1,000', '$1,500', '$2,000', '$2,500'], ['$1,000', '$3,000', '$4,000', '$5,000']], // payout 1, payout 4+
    },
    selectDaily: { buffer: ['$1,100', '$2,100', '$2,600', '$3,600'], minReq: '$250', capsBefore: ['$600', '$1,000', '$1,500', '$2,500'] }, // [READ] 12853966
    selectFlex: { dayMin: ['$100', '$150', '$200', '$250'], minReq: '$250', capsBefore: ['$1,250', '$3,000', '$4,000', '$5,000'] },  // [READ] 12853966
  },
  topone: {
    eaProfitNeeded: ['$2,000', '$2,500', '$3,500', '$5,000'], // [READ] buffer + $500
    eaIntradayFundedReset: ['$149', '$249', '$449', '$649'],  // [READ]
    preLiveCaps: ['$2,000', '$4,000', '$8,000', '$12,000'],   // [READ]
  },
};

/* ---------------- data pulled from firms.js (fails fast if a field changes shape) ---------------- */
function lucidData() {
  const s = 'lucid-trading';
  const sizes = sizesOf(pd(s, 'Lucid Pro', 'Account Sizes'));
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Lucid ' + plan + ' ' + label);
  const champ = CHAMP[s].pct;
  const half = (a) => a.map((p) => off(p, champ));
  const pro = { price: g('Lucid Pro', 'Price (w/ CHAMP)', 4), target: g('Lucid Pro', 'Profit Target', 4), mll: g('Lucid Pro', 'Max Loss Limit (EOD)', 4), dll: g('Lucid Pro', 'Daily Loss Limit', 4), goal: g('Lucid Pro', 'Payout Profit Target (Funded)', 4), reset: g('Lucid Pro', 'Reset Fee', 4), need500: g('Lucid Pro', 'Balance for a $500 Payout', 4) };
  const pl = g('Lucid Pro', 'One-Time Price (list)', 8); pro.list = pl.slice(0, 4); pro.listOff = pl.slice(4);
  const pc = vals(ps(s, 'LUCID PRO', 'Max Payout'), 8, 'Lucid Pro caps'); pro.cap1 = pc.slice(0, 4); pro.cap2 = pc.slice(4);
  pro.buffer = sizes.map((z, i) => fmt(sizeNum(z) + num(pro.mll[i]) + 100));
  pro.bufferProfit = pro.mll.map((m) => fmt(num(m) + 100));
  same(pro.buffer, VF.lucid.proBuffer, 'Lucid Pro buffer');
  same(pro.need500, pro.buffer.map((b) => fmt(num(b) + 500)), 'Lucid Pro balance for a $500 payout (buffer + $500)');
  pro.profit500 = pro.bufferProfit.map((b) => fmt(num(b) + 500));
  same(pro.price, half(pro.list), 'Lucid Pro CHAMP price (50% of list)');
  if (!/\$500 min/.test(ps(s, 'LUCID PRO', 'Notes'))) die('Lucid Pro $500 min not in firms.js');
  const flex = { price: g('Lucid Flex', 'Price (w/ CHAMP)', 4), target: g('Lucid Flex', 'Profit Target', 4), mll: g('Lucid Flex', 'Max Loss Limit (EOD)', 4), dll: g('Lucid Flex', 'Daily Loss Limit', 4), days: g('Lucid Flex', 'Funded: Min Days of Profit', 4), reset: g('Lucid Flex', 'Reset Fee', 4) };
  const fl = g('Lucid Flex', 'One-Time Price (list)', 8); flex.list = fl.slice(0, 4); flex.listMax = fl.slice(4);
  flex.cap = vals(ps(s, 'LUCID FLEX', 'Max Payout'), 5, 'Lucid Flex caps').slice(0, 4);
  same(flex.price, half(flex.list), 'Lucid Flex CHAMP price (50% of list)');
  const daily = { target: g('Lucid Daily', 'Profit Target', 4), mll: g('Lucid Daily', 'Max Loss Limit', 4), dll: g('Lucid Daily', 'Funded: DLL', 4), price: g('Lucid Daily', 'Price (w/ CHAMP)', 4), reset: g('Lucid Daily', 'Reset Fee', 4) };
  const dl = g('Lucid Daily', 'One-Time Price (list)', 12); daily.list = dl.slice(0, 4); daily.listDefault = dl.slice(4, 8); daily.listMax = dl.slice(8);
  same(daily.price, half(daily.list), 'Lucid Daily CHAMP price (50% of the cheapest build)');
  daily.maxSim = vals(ps(s, 'LUCID DAILY', 'Max Payout'), 5, 'Lucid Daily max sim').slice(1);
  same(daily.maxSim, VF.lucid.dailyMaxSimProfit, 'Lucid Daily max daily sim profit');
  if (!/30% option/.test(pd(s, 'Lucid Daily', 'Consistency (Eval)'))) die('Lucid Daily 30% option missing from firms.js');
  if (!/EOD if you pick it/.test(pd(s, 'Lucid Daily', 'Funded: Drawdown Type'))) die('Lucid Daily EOD funded option missing from firms.js');
  if (!/\$15,000/.test(firm(s).payouts.join(' '))) die('Lucid Daily $15,000 live cap missing from firms.js payouts[]');
  daily.buffer = sizes.map((z, i) => fmt(sizeNum(z) + num(daily.mll[i]) + 100));
  daily.bufferProfit = daily.mll.map((m) => fmt(num(m) + 100));
  const direct = { price: g('Lucid Direct', 'Price (w/ CHAMP)', 4), list: g('Lucid Direct', 'One-Time Price (list)', 4), mll: g('Lucid Direct', 'Max Loss Limit (EOD)', 4), dll: g('Lucid Direct', 'DLL Below Initial Trail', 4) };
  same(direct.price, half(direct.list), 'Lucid Direct CHAMP price (50% of list)');
  const goals = g('Lucid Direct', 'Payout Profit Goal', 8); direct.goal1 = goals.slice(0, 4); direct.goal2 = goals.slice(4);
  const dc = vals(ps(s, 'LUCID DIRECT', 'Max Payout'), 8, 'Lucid Direct caps'); direct.cap1 = dc.slice(0, 4); direct.cap2 = dc.slice(4);
  // page copy says: Flex is cheaper than Pro at every size, and LucidDaily's cheapest build is the lowest Lucid price at every size
  if (!sizes.every((z, i) => num(flex.list[i]) < num(pro.list[i]))) die('Lucid copy says Flex lists below Pro at every size; firms.js prices no longer agree: update the chooser and promo copy');
  if (!sizes.every((z, i) => num(daily.list[i]) < Math.min(num(flex.list[i]), num(pro.list[i]), num(direct.list[i])))) die('Lucid copy says LucidDaily is the cheapest build at every size; firms.js prices no longer agree');
  return { slug: s, sizes, pro, flex, daily, direct, champ, half, maxSize: pd(s, 'Lucid Pro', 'Max Size') };
}
function alphaData() {
  const s = 'alpha-futures';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Alpha ' + plan + ' ' + label);
  // CHAMP rate per plan (CHAMP.plans) and Alpha's own checkout quote ("With CHAMP" row) must agree: list x (1 - rate)
  const withChamp = (plan, list) => { const r = champPct(s, plan); same(g(plan, 'With CHAMP', list.length), list.map((x) => off(x, r)), 'Alpha ' + plan + ' CHAMP quote (' + r + '% off list)'); return r; };
  const ZE = 'Alpha Zero', ST = 'Alpha Standard', AD = 'Alpha Advanced', DIR = 'Alpha Direct (one-time, straight to funded)', O3 = 'Alpha OPS 003 Static (limited)', O2 = 'Alpha OPS 002 Alpha Daily (limited)';
  const zero = { sizes: sizesOf(pd(s, ZE, 'Account Sizes')), price: g(ZE, 'Monthly Price (list)', 3), target: g(ZE, 'Profit Target', 3), mll: g(ZE, 'Max Drawdown (MLL)', 3), dll: g(ZE, 'Daily Loss Guard (DLL)', 3), noDll: g(ZE, 'No-DLL Add-on', 3), evalReset: g(ZE, 'Evaluation Reset Fee', 3), qualReset: g(ZE, 'Qualified Reset Fee', 3), maxSize: pd(s, ZE, 'Max Position Size') };
  const zc = g(ZE, 'Payout Cap', 4); zero.cap = zc.slice(0, 3); zero.min = zc[3]; zero.pct = withChamp(ZE, zero.price);
  const std = { sizes: sizesOf(pd(s, ST, 'Account Sizes')), price: g(ST, 'Monthly Price (list)', 3), target: g(ST, 'Profit Target', 3), mll: g(ST, 'Max Drawdown (MLL)', 3), dll: g(ST, 'Daily Loss Guard (DLL)', 4).slice(1), evalReset: g(ST, 'Evaluation Reset Fee', 3), qualReset: g(ST, 'Qualified Reset Fee', 3), addOn: g(ST, 'No-Consistency Add-on', 3), maxSize: pd(s, ST, 'Max Position Size') };
  const sc = g(ST, 'Payout Cap', 4); std.cap = sc.slice(0, 3); std.min = sc[3]; std.pct = withChamp(ST, std.price);
  if (!/a month/.test(pd(s, ST, 'No-Consistency Add-on')) || !/don’t discount it|don't discount it/.test(pd(s, ST, 'No-Consistency Add-on'))) die('Alpha Standard add-on: firms.js no longer says it bills monthly and is not discounted by codes (the page copy says both)');
  const adv = { sizes: sizesOf(pd(s, AD, 'Account Sizes')), price: g(AD, 'Monthly Price (list)', 3), target: g(AD, 'Profit Target', 3), mll: g(AD, 'Max Drawdown (MLL)', 3), evalReset: g(AD, 'Reset Fee', 3) };
  const ac = g(AD, 'Withdrawal Limit', 2); adv.cap = ac[0]; adv.min = ac[1]; adv.pct = withChamp(AD, adv.price);
  const dir = { sizes: sizesOf(pd(s, DIR, 'Account Sizes')) };
  const gd = (label, n) => g(DIR, label, n);
  dir.price = gd('One-Time Price (list)', 4); dir.goal1 = gd('Profit Target (1st)', 4); dir.goal2 = gd('Profit Target (subsequent)', 4); dir.mll = gd('Max Drawdown (EOD MLL)', 4); dir.dll = gd('Daily Loss Limit', 4);
  const dc = gd('Payout Cap', 5); dir.cap = dc.slice(0, 4); dir.min = dc[4];
  dir.maxSize = pd(s, DIR, 'Max Position Size'); dir.pct = withChamp(DIR, dir.price);
  const ops3 = { sizes: sizesOf(pd(s, O3, 'Account Sizes')), price: g(O3, 'One-Time Price (list)', 3), target: g(O3, 'Profit Target', 3), mll: g(O3, 'Max Drawdown (static MLL)', 3), maxSize: pd(s, O3, 'Max Position Size'), cadence: pd(s, O3, 'Withdrawal Cadence'), status: pd(s, O3, 'Status') };
  const o3c = g(O3, 'Payout Cap', 4); ops3.cap = o3c.slice(0, 3); ops3.min = o3c[3]; ops3.pct = withChamp(O3, ops3.price);
  if (!/No reset/.test(pd(s, O3, 'Reset Fee'))) die('Alpha OPS 003 now has a reset fee: update the page copy ("no reset")');
  const ops2 = { price: g(O2, 'One-Time Price (list)', 1)[0], target: g(O2, 'Profit Target', 1)[0], mll: g(O2, 'Max Drawdown (EOD MLL)', 1)[0], reset: g(O2, 'Reset Fee', 1)[0], days: pd(s, O2, 'Min Trading Days'), consistency: pd(s, O2, 'Consistency'), maxSize: pd(s, O2, 'Max Position Size'), live: pd(s, O2, 'Going Live'), status: pd(s, O2, 'Status') };
  const o2c = g(O2, 'Payout Cap', 2); ops2.cap = o2c[0]; ops2.min = o2c[1]; ops2.pct = withChamp(O2, [ops2.price]);
  const o2f = g(O2, 'Payout Frequency', 2); ops2.buffer = o2f[0]; ops2.between = o2f[1];
  same([zero.min, std.min, adv.min, dir.min], [VF.alpha.mins.zero, VF.alpha.mins.standard, VF.alpha.mins.advanced, VF.alpha.mins.direct], 'Alpha payout minimums');
  if (!/^1\b/.test(pd(s, ZE, 'Min Trading Days (Eval)'))) die('Alpha Zero eval minimum days changed');
  if (!/within 7 days of the breach/.test(pd(s, ZE, 'Qualified Reset Fee'))) die('Alpha qualified-reset 7-day window missing from firms.js');
  const f = firm(s);
  return { slug: s, zero, std, adv, dir, ops3, ops2, total: f.payoutTotal };
}
function apexData() {
  const s = 'apex-trader';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Apex ' + plan + ' ' + label);
  const sizes = sizesOf(pd(s, 'Intraday Trail', 'Account Sizes'));
  const d = { slug: s, sizes, target: g('Intraday Trail', 'Profit Target', 4), dd: g('Intraday Trail', 'Max Drawdown', 4), eodDll: g('EOD Trail', 'Daily Loss Limit', 4) };
  d.price = { intradayStd: g('Intraday Trail', 'Eval Price (list)', 4), intradayTv: g('Intraday Trail', 'Eval Price on Tradovate (list)', 4), intradayNoAct: g('Intraday Trail', 'No-Activation Price (list)', 4), eodStd: g('EOD Trail', 'Eval Price (list)', 4), eodNoAct: g('EOD Trail', 'No-Activation Price (list)', 4) };
  d.pricesDated = pd(s, 'Intraday Trail', 'Prices Dated');
  if (d.pricesDated !== pd(s, 'EOD Trail', 'Prices Dated')) die('Apex Intraday and EOD prices carry different dates');
  same(d.dd, g('EOD Trail', 'Max Drawdown', 4), 'Apex Intraday vs EOD drawdown');
  // PA activation fee, per evaluation type: [the fee at every size in a dated window ("from Dec 21 to 27, 2026"),
  // then the four sizes during the dated sale]. Apex's fee moved several times in December 2026 (higher on Dec 3-19),
  // so the page copy dates the single fee rather than calling it the between-sales fee.
  const fee = (plan, ps1) => {
    const t = pd(s, plan, 'PA Activation Fee (Standard)'), v = vals(t, 5, 'Apex ' + plan + ' PA Activation Fee (Standard)');
    const w = t.match(/at every size from ([A-Z][a-z]{2} \d{1,2} to \d{1,2}, 20\d\d)/);
    if (!w) die('Apex ' + plan + ' PA fee row no longer gives one dated fee at every size ("at every size from Dec 21 to 27, 2026"): the page copy (one fee per type) needs updating');
    if (String(ps(s, ps1, 'Activation Fee')).indexOf(v[0] + ' PA fee') !== 0) die('Apex ' + ps1 + ' summary activation fee disagrees with plansDetailed (' + v[0] + ')');
    return { std: v[0], when: w[1], sale: v.slice(1), saleWhen: (t.match(/during its ([^;]+?) sale/) || die('Apex ' + plan + ' sale dates missing from the PA fee row'))[1] };
  };
  const fi = fee('Intraday Trail', 'INTRADAY TRAIL'), fe = fee('EOD Trail', 'EOD TRAIL');
  d.act = { intraday: fi.std, eod: fe.std, when: fi.when }; d.actSale = { intraday: fi.sale, eod: fe.sale, when: fi.saleWhen };
  if (fi.saleWhen !== fe.saleWhen) die('Apex Intraday and EOD sale dates differ');
  if (fi.when !== fe.when) die('Apex Intraday and EOD activation-fee dates differ');
  const capLine = firm(s).payouts.find((p) => /Max payout is capped/.test(p)) || die('Apex cap line missing from payouts[]');
  const cv = vals(capLine, 9, 'Apex cap line'); d.cap1 = cv.slice(0, 4); d.cap6 = cv.slice(4, 8); d.min = cv[8];
  ['intraday', 'eod'].forEach((k) => { same(VF.apex.ladder[k][0].map(fmt), d.cap1, 'Apex ' + k + ' payout-1 caps'); same(VF.apex.ladder[k][5].map(fmt), d.cap6, 'Apex ' + k + ' payout-6 caps'); });
  if (!/max 6 payouts per PA/.test(capLine)) die('Apex "max 6 payouts per PA" missing');
  const md = vals(firm(s).payouts[0], 8, 'Apex qualifying-day minimums');
  same(md.slice(0, 4), VF.apex.minDaily.intraday, 'Apex Intraday minimum daily profit'); same(md.slice(4), VF.apex.minDaily.eod, 'Apex EOD minimum daily profit');
  // PA scaling tiers: firms.js holds the first and last DLL per size and the 1/2/3/4 -> 2/4/6/10 contract range
  const paDll = g('Intraday Trail', 'Daily Loss Limit (Funded PA)', 8);
  same(paDll, g('EOD Trail', 'Daily Loss Limit (Funded PA)', 8), 'Apex Intraday vs EOD PA DLL');
  same(sizes.map((z) => { const t = VF.apex.paTiers[z]; return [fmt(t[0][2]), fmt(t[t.length - 1][2])]; }).flat(), paDll, 'Apex PA DLL tiers (first/last)');
  const cr = (firm(s).rules.find((r) => /funded PAs scale from/.test(r)) || die('Apex PA contract range missing from rules[]')).match(/from (\d+) \/ (\d+) \/ (\d+) \/ (\d+) up to (\d+) \/ (\d+) \/ (\d+) \/ (\d+) minis/);
  if (!cr) die('Apex PA contract range reshaped');
  same(sizes.map((z) => { const t = VF.apex.paTiers[z]; return [t[0][1], t[t.length - 1][1]]; }).flat(), [cr[1], cr[5], cr[2], cr[6], cr[3], cr[7], cr[4], cr[8]].map(Number), 'Apex PA contract range');
  d.safety = d.dd.map((x) => fmt(num(x) + 100));
  d.champ = champPct(s, 'Intraday Trail');
  d.split = ps(s, 'INTRADAY TRAIL', 'Payout Split');
  d.freq = ps(s, 'INTRADAY TRAIL', 'Payout Frequency');
  d.total = firm(s).payoutTotal;
  if (!/5-11 business days/.test(firm(s).payouts.join(' '))) die('Apex 5-11 business day timeline missing from payouts[]');
  if (!/Up to 20 funded \(PA\) accounts/.test(firm(s).note)) die('Apex 20-PA limit missing from note');
  if (!/only during some promotional periods/.test(firm(s).note)) die('Apex Legacy wording (sold only during some promotional periods) missing from note: update the payout-rules Legacy section');
  d.instant = vals((firm(s).programs.find((p) => /Instant Sim Funded/.test(p)) || die('Apex $50K Instant missing from programs[]')), 2, 'Apex Instant price')[1];
  d.maxPerPa = { intraday: sizes.map((z, i) => fmt(VF.apex.ladder.intraday.reduce((a, r) => a + r[i], 0))), eod: sizes.map((z, i) => fmt(VF.apex.ladder.eod.reduce((a, r) => a + r[i], 0))) };
  return d;
}
function tradeifyData() {
  const s = 'tradeify';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Tradeify ' + plan + ' ' + label);
  const GG = 'GROWTH GAUNTLET', SE = 'SELECT — Evaluation', MI = 'MIAMI PLAN V3';
  const sizes = sizesOf(pd(s, SE, 'Account Sizes'));
  const gs = sizesOf(pd(s, GG, 'Account Sizes')), n5 = gs.length;
  const gaunt = { sizes: gs, price: g(GG, 'One-Time Payment (list)', n5), pack: g(GG, 'Five-Pack Bundle (list)', n5), target: g(GG, 'Profit Target (Eval)', n5), mll: g(GG, 'Max Drawdown', n5), dll: g(GG, 'Daily Loss Limit', n5), cap: g(GG, 'Max Payout', n5), min: g(GG, 'Minimum Payout', n5), freq: pd(s, GG, 'Payout Frequency (Funded)'), accounts: pd(s, GG, 'Max Accounts'), platforms: pd(s, GG, 'Platforms') };
  if (pd(s, GG, 'Consistency (Funded)') !== '40%' || pd(s, GG, 'Consistency (Eval)') !== 'None') die('Tradeify Gauntlet consistency changed (page copy: none in the evaluation, 40% funded)');
  if (!/No resets/.test(pd(s, GG, 'Reset Fee')) || pd(s, GG, 'Min Trading Days') !== 'None') die('Tradeify Gauntlet resets or minimum days changed (page copy: no resets, no minimum days)');
  if (!/Every 3 days, at most 5 payouts/.test(gaunt.freq)) die('Tradeify Gauntlet payout cadence changed (page copy: every 3 days, at most 5 payouts)');
  const sel = { price: g(SE, 'One-Time Payment (list)', 4), price30: g(SE, 'One-Time Payment, 30% option (list)', 4), price50: g(SE, 'One-Time Payment, 50% add-on (list)', 4), target: g(SE, 'Profit Target', 4), mll: g(SE, 'Max Drawdown', 4), reset: g(SE, 'Reset Fee', 4), reset30: g(SE, 'Reset Fee, 30% option', 4), reset50: g(SE, 'Reset Fee, 50% add-on', 4), resetHome: pd(s, SE, 'Reset Fee (homepage)'), minDays: ps(s, 'SELECT — DAILY PATH', 'Min. Trading Days') };
  const daily = { cap: g('SELECT — Daily Path', 'Max Payout', 4), dll: g('SELECT — Daily Path', 'Daily Loss Limit', 4), mll: g('SELECT — Daily Path', 'Max Drawdown', 4), buffer: g('SELECT — Daily Path', 'Payout Buffer', 4), scaling: pd(s, 'SELECT — Daily Path', 'Contract Scaling') };
  same(daily.buffer, VF.tradeify.selectDaily.buffer, 'Tradeify Select Daily buffer');
  const dl = vals(firm(s).payouts.find((p) => /^Select Daily/.test(p)) || die('Tradeify Select Daily payout line missing'), 8, 'Tradeify Select Daily caps');
  same(dl.slice(0, 4), daily.cap, 'Tradeify Select Daily caps (payouts[] vs plansDetailed)'); same(dl.slice(4), VF.tradeify.selectDaily.capsBefore, 'Tradeify Select Daily caps before Sep 1, 2026');
  const flexp = { cap: g('SELECT — Flex Path', 'Max Payout', 4), cap50: g('SELECT — Flex Path', 'Max Payout, 50% add-on', 3), mll: g('SELECT — Flex Path', 'Max Drawdown', 4) };
  const lt = { price: g('LIGHTNING', 'One-Time Payment (list)', 4), dll: g('LIGHTNING', 'Daily Loss Limit', 4), dll6: g('LIGHTNING', 'Daily Loss Limit at +6% Profit', 3), mll: g('LIGHTNING', 'Max Drawdown', 4), min: g('LIGHTNING', 'Minimum Payout', 1)[0], old100: pd(s, 'LIGHTNING', '100K Bought Before Nov 23, 2026') };
  const lg = g('LIGHTNING', 'Payout Profit Goal', 8); lt.goal1 = lg.slice(0, 4); lt.goal2 = lg.slice(4);
  const lc = vals(ps(s, 'LIGHTNING', 'Max Payout'), 9, 'Tradeify Lightning caps'); lt.cap1 = lc.slice(0, 4); lt.cap2 = lc.slice(4, 8);
  if (lc[8] !== lt.min) die('Tradeify Lightning minimum disagrees');
  const k3 = { price: g('SELECT 300K', 'One-Time Payment (list)', 1)[0], price30: g('SELECT 300K', 'One-Time Payment, 30% option (list)', 1)[0], price50: g('SELECT 300K', 'One-Time Payment, 50% add-on (list)', 1)[0], target: g('SELECT 300K', 'Profit Target', 1)[0], mll: g('SELECT 300K', 'Max Drawdown (EOD)', 1)[0], dll: g('SELECT 300K', 'Daily Loss Limit', 1)[0], flex: pd(s, 'SELECT 300K', 'Flex Path'), daily: pd(s, 'SELECT 300K', 'Daily Path'), limits: pd(s, 'SELECT 300K', 'Limits'), contracts: pd(s, 'SELECT 300K', 'Max Contracts') };
  const ms = sizesOf(pd(s, MI, 'Account Sizes')), mp = g(MI, 'One-Time Payment (list, default build)', ms.length * 2);
  const miami = { sizes: ms, soft: mp.slice(0, ms.length), noDll: mp.slice(ms.length), mll: g(MI, 'Max Drawdown (static)', ms.length), min: g(MI, 'Minimum Payout', ms.length), contracts: pd(s, MI, 'Max Contracts'), live: pd(s, MI, 'Going Live'), split: pd(s, MI, 'Profit Split'), caps: pd(s, MI, 'Max Accounts'), chosen: pd(s, MI, 'Chosen at Purchase'), status: pd(s, MI, 'Status') };
  if (pd(s, MI, 'Consistency') !== 'None' || pd(s, MI, 'Payout Frequency') !== 'Daily') die('Tradeify Miami V3 consistency or payout frequency changed (page copy: daily payouts, no consistency rule)');
  const legacy = vals(firm(s).payouts.find((p) => /^Legacy Growth/.test(p)) || die('Tradeify Legacy Growth payout line missing'), 12, 'Tradeify Legacy Growth');
  same([legacy.slice(4, 8), legacy.slice(8)], VF.tradeify.legacyGrowth.caps, 'Tradeify Legacy Growth caps');
  const f = firm(s);
  if (!/Crypto payouts available through Rise on every Tradeify plan/.test(ps(s, GG, 'Notes'))) die('Tradeify Rise/crypto note missing');
  if (/3 for residents/.test(JSON.stringify(f))) die('Tradeify country account cap is back in firms.js: the accounts copy says there is none (KYC instead)');
  return { slug: s, sizes, gaunt, sel, daily, flexp, lt, k3, miami, legacyDays: legacy.slice(0, 4), total: f.payoutTotal, champ: champPct(s, SE) };
}
function topOneData() {
  const s = 'top-one-futures';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Top One ' + plan + ' ' + label);
  const EA = 'Elite Access (1-day pass)', ED = 'Elite Daily (daily payouts)', IN = 'Instant Sim Funded (no eval)', IG = 'Ignite (instant funding)', XZ = 'LaunchPad X-ZERO (limited)';
  const sizes = sizesOf(pd(s, EA, 'Account Sizes'));
  const ea = { fee: g(EA, 'Evaluation Fee', 5)[0], activation: g(EA, 'Activation Fee', 4), checkout: g(EA, 'Checkout Before a Code', 5).slice(0, 4), target: g(EA, 'Profit Target', 4), days: g(EA, 'Payout Frequency', 4), buffer: g(EA, 'Payout Buffer', 5).slice(0, 4), accounts: pd(s, EA, 'Max Accounts') };
  const er = g(EA, 'Reset Fee', 3); ea.evalReset = er[0]; ea.fundedReset = er[1] + '–' + er[2];
  const dd = g(EA, 'Max Drawdown (EOD)', 8); ea.ddEval = dd.slice(0, 4); ea.ddFunded = dd.slice(4);
  ea.dll = g(EA, 'Daily Loss Limit', 5).slice(1);
  const ec = g(EA, 'Max Payout / Request', 5); ea.cap = ec.slice(0, 4); ea.min = ec[4];
  ea.profitNeeded = ea.buffer.map((b) => fmt(num(b) + 500));
  same(ea.profitNeeded, VF.topone.eaProfitNeeded, 'Top One Elite Access profit needed');
  ea.intradayActivation = vals(ps(s, 'ELITE ACCESS', 'Notes'), 8, 'Top One EA notes').slice(4);
  if (!/30 days to/.test(pd(s, EA, 'Time to Pass'))) die('Top One Elite Access 30-day window missing');
  const ed = { price: g(ED, 'Monthly Price (list)', 4), target: g(ED, 'Profit Target', 4), dll: g(ED, 'Daily Loss Limit', 4), accounts: pd(s, ED, 'Max Accounts') };
  if (!/one-time fee/.test(pd(s, ED, 'Structure')) || !/monthly/.test(pd(s, ED, 'Structure'))) die('Top One Elite Daily billing hedge missing from firms.js');
  const edr = g(ED, 'Reset Fee', 8); ed.evalReset = edr.slice(0, 4); ed.fundedReset = edr.slice(4);
  const edd = g(ED, 'Max Drawdown (EOD)', 8); ed.ddEval = edd.slice(0, 4); ed.ddFunded = edd.slice(4);
  const edc = g(ED, 'Max Payout / Request', 9); ed.cap = edc.slice(0, 4); ed.min = edc[4]; ed.buffer = edc.slice(5);
  const ins = { price: g(IN, 'Price (list, one-time)', 4), dd: g(IN, 'Max Drawdown (EOD trailing)', 4), dll: g(IN, 'Daily Loss Limit', 4) };
  const ic = g(IN, 'Max Payout / Request', 8); ins.cap = ic.slice(0, 4); ins.capLegacy = ic.slice(4);
  ins.goal1 = sizes.map((z) => fmt(sizeNum(z) * 0.06));
  const ig = { price: g(IG, 'List Price', 4), dd: g(IG, 'Max Drawdown (Trailing EOD)', 4), dll: g(IG, 'Daily Loss Limit', 4) };
  const igr = g(IG, 'Payout Rules', 5); ig.min = igr[0]; ig.cap = igr.slice(1);
  ig.goal1 = sizes.map((z) => fmt(sizeNum(z) * 0.05));
  const xs = sizesOf(pd(s, XZ, 'Account Sizes'));
  const xz = { sizes: xs, structure: pd(s, XZ, 'Structure'), dll: g(XZ, 'Daily Loss Limit', 2), contracts: pd(s, XZ, 'Max Contracts'), accounts: pd(s, XZ, 'Max Accounts'), split: pd(s, XZ, 'Profit Split') };
  const xp = g(XZ, 'Price (list, one-time)', 4); xz.priceEod = xp.slice(0, 2); xz.priceIntraday = xp.slice(2);
  xz.dd = g(XZ, 'Max Drawdown (trailing)', 4).slice(0, 2);
  xz.days = g(XZ, 'Payout Frequency', 2);
  const xc = g(XZ, 'Max Payout / Request', 10); xz.caps = [xc.slice(0, 3), xc.slice(3, 6)]; xz.min = xc.slice(6, 8); xz.buffer = xc.slice(8, 10);
  xz.left = (xz.structure.match(/\(([\d,]+ of [\d,]+ accounts left on [A-Z][a-z]{2} \d+, \d{4})\)/) || die('Top One X-ZERO remaining-account count missing'))[1];
  if (pd(s, XZ, 'Consistency (Funded)') !== 'None') die('Top One X-ZERO consistency changed (page copy: no consistency rule)');
  if (!/6% \(1st\) → 5% → 4%/.test(firm(s).payouts.join(' '))) die('Top One Instant 6/5/4% target missing');
  if (!/5% profit target per payout/.test(pd(s, IG, 'Payout Rules'))) die('Top One Ignite 5% target missing');
  same(vals(firm(s).payouts.find((p) => /Pre-Live accounts pay/.test(p)) || '', 4, 'Top One Pre-Live caps'), VF.topone.preLiveCaps, 'Top One Pre-Live caps');
  const ptl = firm(s).payouts.find((p) => /^Path to Live/.test(p)) || die('Top One Path to Live line missing from payouts[]');
  const pv = vals(ptl, 6, 'Top One Path to Live'); const live = { l2: pv[0], cash: pv.slice(1, 5), preMin: pv[5] };
  if (!/up to 5 live accounts/.test(ptl) || !/3-week cooling-off/.test(ptl) || !/Rithmic/.test(ptl)) die('Top One Path to Live details changed (page copy: Rithmic, up to 5 live accounts, 3-week cooling-off)');
  if (!/60 purchases per rolling 30 days/.test(firm(s).rules.join(' '))) die('Top One 60-purchase cap missing from rules[] (the page copy relies on it)');
  if (!firm(s).platformsList.includes('DeepCharts')) die('Top One DeepCharts missing from platformsList');
  // TO_OBS: the owner-approved dated observation; its "instead of" prices must still be Top One's list prices
  if (ed.price[0] !== '$178' || ig.price[0] !== '$218') die('Top One Elite Daily 25K / Ignite 25K list prices changed: TO_OBS (Dec 29, 2026 checkout preview) quotes $178 and $218; re-check before publishing it');
  TO_OBS = 'On Dec 29, 2026 Top One’s own checkout preview recognised CHAMP as a partner code and priced it the same as Top One’s holiday sale, which runs through Dec 31, 2026: an Elite Daily 25K came to $97.90 instead of ' + ed.price[0] + ', and an Ignite 25K to $109 instead of ' + ig.price[0] + '. The amount after that may change, so check the total at checkout.';
  return { slug: s, sizes, ea, ed, ins, ig, xz, live, total: firm(s).payoutTotal };
}
function tptData() {
  const s = 'take-profit';
  const PLANS = ['INTRADAY', 'CLASSIC', 'EOD'];
  const sizes = sizesOf(pd(s, 'CLASSIC', 'Account Sizes'));
  const p = {};
  const champ = champPct(s, 'CLASSIC');
  PLANS.forEach((n) => {
    const g = (label, k) => vals(pd(s, n, label), k, 'TPT ' + n + ' ' + label);
    if (JSON.stringify(sizesOf(pd(s, n, 'Account Sizes'))) !== JSON.stringify(sizes)) die('TPT ' + n + ' sizes differ');
    p[n] = { price: g('Monthly Test Price (list)', 3), testReset: g('Test Reset Fee', 3), proReset: g('PRO Reset Fee', 3), target: g('Profit Target', 3), dd: g('Max Drawdown', 3), threshold: g('PRO Withdrawals', 3), dll: n === 'EOD' ? g('Daily Loss Limit', 3) : null, profitLimit: g('PRO Daily Profit Limit', 1)[0], act: g('Activation Fee', 1)[0], drawdown: pd(s, n, 'Drawdown Type') };
    p[n].champ = p[n].price.map((x) => off(x, champ));
    // the CHAMP Test prices TPT's own price list returned (firms.js deal) must be list x (1 - rate)
    if (!p[n].champ.every((x) => firm(s).boxMore.deal.indexOf(x) >= 0)) die('TPT ' + n + ' CHAMP Test prices ' + p[n].champ.join(' / ') + ' (' + champ + '% off list) are not the ones firms.js records from TPT’s price list');
  });
  if (p.INTRADAY.act !== p.CLASSIC.act || p.CLASSIC.act !== p.EOD.act) die('TPT activation fees differ by plan');
  // the old banner figure ("$40 off") must never come back as the CHAMP claim: TPT's price list is 40% off the Test
  if (/\$\s?40\s+off|40\s?\$\s+off/i.test(JSON.stringify(firm(s)))) die('TPT data says "$40 off": CHAMP at TPT is 40% off the Test (TPT’s own price list, Dec 29, 2026), never a flat $40');
  return { slug: s, sizes, p, act: p.CLASSIC.act, champ };
}
function mffData() {
  const s = 'my-funded-futures';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'MFF ' + plan + ' ' + label);
  const RA = 'Funded Futures Rapid', RE = 'Rapid EOD', PR = 'Funded Futures Pro', BU = 'Builder Plan (path to Live)', SG = 'Signature';
  const rapid = { sizes: sizesOf(pd(s, RA, 'Account Sizes')), price: g(RA, 'Price (list, one-time)', 4) };
  const rd = g(RA, 'DLL Version (optional)', 8); rapid.dllPrice = rd.slice(0, 4); rapid.dll = rd.slice(4);
  // MFF_OBS quotes the Dec 29, 2026 checkout: $50K Rapid $209 -> $104.50 (50%)
  if (rapid.price[rapid.sizes.indexOf('50K')] !== '$209' || off('$209', 50) !== '$104.50') die('MFF Rapid 50K list is no longer $209: MFF_OBS (the Dec 29, 2026 checkout observation) no longer matches; re-check before publishing it');
  const eod = { sizes: sizesOf(pd(s, RE, 'Account Sizes')), price: g(RE, 'Price (list, one-time)', 2), dllPrice: g(RE, 'DLL Version (optional)', 4).slice(0, 2) };
  const pro = { sizes: sizesOf(pd(s, PR, 'Account Sizes')), price: g(PR, 'Price (list, one-time)', 3), oneDay: pd(s, PR, 'Pro 50K One-Day'), oneDayPrice: g(PR, 'Pro 50K One-Day', 3)[0] };
  const builder = { sizes: sizesOf(pd(s, BU, 'Account Sizes')), price: g(BU, 'Price (list, one-time)', 4), v50: g(BU, '50K $1,500-MLL Version', 4)[0] };
  const sig = { sizes: sizesOf(pd(s, SG, 'Account Sizes')), price: g(SG, 'Price (list, one-time)', 3), priceTv: g(SG, 'Price on Tradovate (list)', 3), reset: g(SG, 'Reset Fee', 3), resetTv: g(SG, 'Reset Fee on Tradovate', 9).slice(0, 3) };
  const su = g(SG, 'Split Upgrades', 7); sig.up90 = su.slice(0, 3); sig.up95 = su.slice(3, 6); sig.tvExtra = su[6];
  same(sig.priceTv, sig.price.map((x) => fmt(num(x) + num(sig.tvExtra))), 'MFF Signature Tradovate price (Hyperprop + ' + sig.tvExtra + ')');
  // the cheapest 25K list price is computed for the copy (it changed in Dec 2026: Rapid's DLL version undercut Builder), and must be a single plan
  const c25 = [['Rapid with the optional DLL', rapid.dllPrice[rapid.sizes.indexOf('25K')]], ['Rapid', rapid.price[rapid.sizes.indexOf('25K')]], ['Builder', builder.price[builder.sizes.indexOf('25K')]], ['Rapid EOD with the optional DLL', eod.dllPrice[eod.sizes.indexOf('25K')]], ['Rapid EOD', eod.price[eod.sizes.indexOf('25K')]]]
    .map(([n, v]) => [n, v || die('MFF 25K price missing for ' + n)]).sort((a, b) => num(a[1]) - num(b[1]));
  if (num(c25[0][1]) === num(c25[1][1])) die('MFF: two plans tie for the lowest 25K list price (' + c25[0][0] + ', ' + c25[1][0] + '): update the "lowest 25K" copy');
  const low25 = { name: c25[0][0], price: c25[0][1], next: c25[1] };
  same(g(RA, 'Reset Fee', 4), rapid.price, 'MFF Rapid reset = list'); same(g(PR, 'Reset Fee', 3), pro.price, 'MFF Pro reset = list'); same(g(BU, 'Reset Fee', 4), builder.price, 'MFF Builder reset = list');
  return { slug: s, rapid, eod, pro, builder, sig, low25, total: firm(s).payoutTotal };
}
function fnData() {
  const s = 'fundednext';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'FundedNext ' + plan + ' ' + label);
  const three = (a) => ({ offer: a.slice(0, 3), after: a.slice(3, 6), list: a.slice(6, 9) });
  const flex = Object.assign({ sizes: sizesOf(pd(s, 'FLEX', 'Account Sizes')), reset: g('FLEX', 'Reset Fee', 3) }, three(g('FLEX', 'One-Time Fee', 9)));
  const rp = Object.assign({ sizes: sizesOf(pd(s, 'RAPID — Pro Plan', 'Account Sizes')) }, three(g('RAPID — Pro Plan', 'One-Time Fee', 9)));
  const rr = g('RAPID — Pro Plan', 'Reset Fee', 6); rp.reset = rr.slice(0, 3); rp.resetDll = rr.slice(3);
  const rd = Object.assign({ sizes: sizesOf(pd(s, 'RAPID — Daily Plan', 'Account Sizes')), reset: g('RAPID — Daily Plan', 'Reset Fee', 3) }, three(g('RAPID — Daily Plan', 'One-Time Fee', 9)));
  same(rd.list, rp.list, 'FundedNext Rapid Pro vs Daily list'); same(rd.offer, rp.offer, 'FundedNext Rapid Pro vs Daily first-purchase price');
  const direct = Object.assign({ sizes: sizesOf(pd(s, 'DIRECT', 'Account Sizes')) }, three(g('DIRECT', 'One-Time Fee', 9)));
  if (!/repriced Dec 18, 2026/.test(pd(s, 'DIRECT', 'One-Time Fee'))) die('FundedNext Direct repricing date missing from firms.js (the page copy dates it Dec 18, 2026)');
  if (!/first purchase/.test(pd(s, 'FLEX', 'One-Time Fee')) || /first 2 purchases/.test(pd(s, 'FLEX', 'One-Time Fee').replace(/price table still says first 2 purchases/, ''))) die('FundedNext Flex offer wording changed (page copy: a new futures user’s first purchase)');
  if (!/match 'the best available official FundedNext discount'/.test(firm(s).summary)) die('FundedNext help-center partner-code wording missing from firms.js summary');
  if (!/either an official coupon or a partner coupon/.test(firm(s).boxMore.deal)) die('FundedNext Flex-offer partner-coupon wording missing from firms.js deal (FN_FLEX relies on it)');
  return { slug: s, flex, rp, rd, direct, total: firm(s).payoutTotal };
}
function vestData() {
  const s = 'vest-capital';
  const f = firm(s);
  if (f.assetClass !== 'multi-asset') die('Vest Capital must stay assetClass "multi-asset"');
  if (f.promo.referralOnly) die('Vest promo.referralOnly is back: the CHAMP figures no longer apply');
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Vest ' + plan + ' ' + label);
  const ip = champPct(s, 'Instant'), ep = champPct(s, '1-Step Evaluation');
  if (champPct(s, 'Custom 1-Step (builder)') !== ep) die('Vest custom 1-Step CHAMP rate differs from the 1-Step cards: the page copy treats every evaluation alike');
  const inst = { sizes: sizesOf(pd(s, 'Instant', 'Account Sizes')), price: g('Instant', 'Price (one-time)', 8), champ: g('Instant', 'Price with CHAMP (' + ip + '% off)', 8), dd: g('Instant', 'Max Drawdown (static)', 9).slice(0, 8), pct: ip };
  same(inst.champ, inst.price.map((p) => off(p, ip)), 'Vest Instant CHAMP prices (' + ip + '% off)');
  const step = { sizes: sizesOf(pd(s, '1-Step Evaluation', 'Account Sizes')), price: g('1-Step Evaluation', 'Price (one-time)', 4), champ: g('1-Step Evaluation', 'Price with CHAMP (' + ep + '% off)', 4), target: g('1-Step Evaluation', 'Profit Target (10%)', 4), dd: g('1-Step Evaluation', 'Max Drawdown (6%, static)', 4), pct: ep };
  same(step.champ, step.price.map((p) => off(p, ep)), 'Vest 1-Step CHAMP prices (' + ep + '% off)');
  const cr = g('Custom 1-Step (builder)', 'Price range', 2);
  const custom = { sizes: sizesOf(pd(s, 'Custom 1-Step (builder)', 'Account Sizes')), lo: cr[0], hi: cr[1], def: g('Custom 1-Step (builder)', 'Default Build Price', 7), defChamp: g('Custom 1-Step (builder)', 'Default Build with CHAMP (' + ep + '% off)', 8).slice(0, 7) }; // the 8th token is the "$2.5K" size named in the row's note
  same(custom.defChamp, custom.def.map((p) => off(p, ep)), 'Vest custom default-build CHAMP prices (' + ep + '% off)');
  if (!/Vest Labs Inc\./.test(f.warning) || !/Vest Exchange Inc\./.test(f.warning) || !/simulated/.test(f.warning) || !/US and UK eligibility is unconfirmed/.test(f.warning)) die('Vest disclosures missing from firms.js warning');
  if (!/Payout Balance/.test(f.payouts.join(' ')) || !/\$1 minimum/.test(f.payouts.join(' '))) die('Vest payout wording changed (page copy: Request Payout into a Payout Balance, $1 minimum)');
  return { slug: s, inst, step, custom };
}
const LU = lucidData(), AL = alphaData(), AP = apexData(), TR = tradeifyData(), TO = topOneData(), TP = tptData(), MF = mffData(), FN = fnData(), VE = vestData();

/* ---------------- link helpers (existence = on disk at build time) ---------------- */
const BUILD = new Set();
function fileFor(url) {
  const p = url.split('#')[0].replace(/^\//, '');
  if (p === '') return 'index.html';
  if (p.endsWith('/')) return p + 'index.html';
  return p + '.html';
}
/* Release wave of the OTHER new pages in the Oct 2026 SEO plan (P0 = 1, P1/P2 = 2). Only consulted
   with --wave=N: a page from a later wave is treated as unpublished even if its file is already on
   disk, so a wave-1 build never links to it. Pages not listed here count as published if on disk. */
const PLAN_WAVES = {
  '/vs/lucid-trading-vs-tradeify': 1, '/best/best-prop-firms-no-consistency-rule': 1, '/tools/prop-firm-consistency-calculator': 1,
  '/best/best-instant-funding-futures-prop-firms': 2, '/vs/lucid-trading-vs-my-funded-futures': 2, '/vs/lucid-trading-vs-take-profit-trader': 2,
  '/vs/alpha-futures-vs-lucid-trading': 2, '/vs/fundednext-vs-lucid-trading': 2, '/vs/alpha-futures-vs-tradeify': 2,
  '/blog/prop-firm-payout-caps': 2, '/blog/how-many-prop-firm-accounts-can-you-have': 2, '/blog/how-do-prop-firms-make-money': 2,
};
function exists(url) {
  const u = url.split('#')[0];
  if (BUILD.has(u)) return true;
  const own = CONFIGS.find((c) => c.url === u);
  if (own && own.wave > WAVE) return false;                 // a later-wave subpage is not published yet
  if (PLAN_WAVES[u] && PLAN_WAVES[u] > WAVE) return false;  // a later-wave page from another group
  return fs.existsSync(path.join(ROOT, fileFor(u)));
}
/** A whole sentence that is emitted only when its link target exists (so absent pages leave no dangling text). */
const more = (url, html) => (exists(url) ? ' ' + html : '');
/** Anchor if the target page exists on disk, else the plain text. */
function L(url, text) { return exists(url) ? '<a href="' + attr(url) + '">' + text + '</a>' : text; }
/** A source citation (official help-center or terms page): a plain link, never an affiliate CTA. */
const SRC = (url, text) => '<a href="' + attr(url) + '" rel="noopener" target="_blank">' + text + '</a>';
const VS_TOKEN = { 'apex-trader': 'apex-trader-funding', 'take-profit': 'take-profit-trader' };
const VS_NAME = { 'apex-trader-funding': 'Apex Trader Funding', 'lucid-trading': 'Lucid Trading', 'alpha-futures': 'Alpha Futures', 'tradeify': 'Tradeify', 'my-funded-futures': 'My Funded Futures', 'take-profit-trader': 'Take Profit Trader', 'fundednext': 'FundedNext', 'top-one-futures': 'Top One Futures', 'vest-capital': 'Vest Capital' };
function vsPages(slug) {
  const tok = VS_TOKEN[slug] || slug;
  const dir = path.join(ROOT, 'vs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /\.html$/.test(f) && f !== 'index.html' && !f.startsWith('_'))
    .map((f) => f.replace(/\.html$/, '')).filter((v) => v.split('-vs-').includes(tok)).sort()
    .filter((v) => exists('/vs/' + v))
    .map((v) => ['/vs/' + v, v.split('-vs-').map((t) => VS_NAME[t] || t.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())).join(' vs ')]);
}

/* ---------------- HTML components ---------------- */
const slugId = (z) => String(z).toLowerCase().replace(/[^a-z0-9]+/g, '');
/** Table with sizes as columns. rows: [label, cells[] | string (spans all sizes)]. */
function sizeTable(idPrefix, sizes, corner, rows, note) {
  let h = '<div class="table-wrap"><table class="data fs-sz"><thead><tr><th scope="col">' + corner + '</th>' +
    sizes.map((z) => '<th scope="col" id="' + idPrefix + '-' + slugId(z) + '">' + z + '</th>').join('') + '</tr></thead><tbody>';
  rows.forEach(([label, cells]) => {
    if (Array.isArray(cells) && cells.length !== sizes.length) die('sizeTable ' + idPrefix + ' row "' + stripTags(label) + '" has ' + cells.length + ' cells for ' + sizes.length + ' sizes');
    h += '<tr><th scope="row" class="fs-rh">' + label + '</th>' + (Array.isArray(cells)
      ? cells.map((c) => '<td class="' + (stripTags(c).length > 12 ? 'fs-wrap' : 'fs-num') + '">' + c + '</td>').join('')
      : '<td colspan="' + sizes.length + '">' + cells + '</td>') + '</tr>';
  });
  return h + '</tbody></table></div>' + (note ? '<p class="table-note">' + note + '</p>' : '');
}
/** Plain table. head: [..], rows: [[..]]; first cell of each row is a row header. */
function table(head, rows, note, cls) {
  if (head.length <= 3) cls = (cls ? cls + ' ' : '') + 'fs-fluid';
  // text-heavy tables of up to 4 columns stack into labelled cards on phones (CSS .fs-stack)
  if (head.length <= 4 && Math.max.apply(null, rows.map((r) => Math.max.apply(null, r.map((c) => stripTags(c).length)))) > 40) cls = (cls ? cls + ' ' : '') + 'fs-stack';
  return '<div class="table-wrap"><table class="data' + (cls ? ' ' + cls : '') + '"><thead><tr>' + head.map((x) => '<th scope="col">' + x + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map((r) => '<tr>' + r.map((c, i) => (i === 0 ? '<th scope="row" class="fs-rh">' + c + '</th>' : '<td data-label="' + attr(stripTags(head[i] || '')) + '">' + c + '</td>')).join('') + '</tr>').join('') +
    '</tbody></table></div>' + (note ? '<p class="table-note">' + note + '</p>' : '');
}
const P = (s) => '<p>' + s + '</p>';
const UL = (items) => '<ul>' + items.map((x) => '<li>' + x + '</li>').join('') + '</ul>';
const H3 = (s, id) => '<h3' + (id ? ' id="' + id + '"' : '') + '>' + s + '</h3>';
const steps = (items) => '<ol class="fs-steps">' + items.map((x) => '<li>' + x + '</li>').join('') + '</ol>';
const callout = (kind, label, html) => '<div class="callout ' + kind + '"><span class="callout-label">' + label + '</span>' + html + '</div>';
function cards(items) {
  return '<div class="fs-cards">' + items.map((c) => '<div class="fs-card">' + (c.tag ? '<span class="fs-tag">' + c.tag + '</span>' : '') + '<h3>' + c.title + '</h3>' + (c.body ? '<p>' + c.body + '</p>' : '') +
    (c.good ? '<p class="fs-good"><b>Best for:</b> ' + c.good + '</p>' : '') + (c.watch ? '<p class="fs-watch"><b>Watch out:</b> ' + c.watch + '</p>' : '') + '</div>').join('') + '</div>';
}
/** Dated record of what we checked for a promo page. rows: [date, what, result]. */
const checkedTable = (rows, note) => table(['Date', 'What we checked', 'What we saw'], rows, note, 'fs-checked');
/** Firm CTA block: affiliate link (rel=sponsored), copy-code button and the commission line. */
function cta(slug, line) {
  const f = firm(slug);
  return '<div class="fs-cta" data-reveal>' +
    '<img src="' + attr(f.logo) + '" alt="' + attr(f.name + ' logo') + '" width="44" height="44" loading="lazy">' +
    '<div class="fs-cta-copy"><b>' + esc(f.name) + '</b><span>' + line + '</span></div>' +
    '<button type="button" class="fs-code" data-copy="CHAMP" aria-label="Copy code CHAMP">Code <b>CHAMP</b></button>' +
    '<a class="btn-primary" href="' + attr(f.affiliateUrl) + '" target="_blank" rel="sponsored noopener">Visit ' + esc(f.name) + ' →</a>' +
    '<p class="fs-disc">' + COMMISSION + ' It never changes the rules or numbers on this page. ' + L('/methodology', 'How we verify') + '.</p></div>';
}
/** The CHAMP line for CTAs: the confirmed figure with its basis and date, or "Code CHAMP" wording only. */
function champLine(slug) {
  const c = CHAMP[slug];
  if (slug === 'fundednext') return 'Use code CHAMP at checkout. FundedNext’s help center tells partners: “' + FN_QUOTE + '” We haven’t confirmed CHAMP’s total, so check it before you pay.';
  if (slug === 'top-one-futures') return 'Use code CHAMP at checkout. Top One’s checkout shows the price with it before you open an account, so check the total before you pay.';
  if (slug === 'my-funded-futures') return 'Through our link, MFF fills in code CHAMP for you. Check the total at checkout before you pay.';
  if (!c) return 'Use code CHAMP at checkout and check the total before you pay.';
  return 'Code CHAMP: ' + c.fig + ' (' + c.basis + '). Confirm the total before you pay.';
}

/* ================================================================
   PAGE CONFIGS
   ================================================================ */
const lu = LU, al = AL, ap = AP, tr = TR, to = TO, tp = TP, mf = MF, fnx = FN, ve = VE;
/** Sizes where Alpha Standard lists for less than Zero (so Zero is only the lowest ENTRY price, via its 25K). */
const zeroDearer = al.zero.sizes.filter((z, i) => { const j = al.std.sizes.indexOf(z); return j >= 0 && num(al.std.price[j]) < num(al.zero.price[i]); });
const ALL4 = (v) => [v, v, v, v];
const t30 = (a) => a.map((p) => off(p, tr.champ));
// Tradeify's CHAMP basis (CHAMP.tradeify) quotes a 50K Select at $174 -> $121.80: the list price must still be $174
if (tr.sel.price[tr.sizes.indexOf('50K')] !== '$174' || off('$174', tr.champ) !== '$121.80') die('Tradeify CHAMP basis quotes a 50K Select at $174 -> $121.80 (checkout preview, Dec 29, 2026); firms.js no longer agrees: re-check before publishing');
/** The lowest Tradeify prices with CHAMP, computed: the cheapest plan overall and the cheapest 25K (both moved when the Growth Gauntlet launched). */
const TR_LOW = (() => {
  const rows = [];
  const add = (name, sizes, prices) => sizes.forEach((z, i) => rows.push({ name, z, list: prices[i] }));
  add('Growth Gauntlet', tr.gaunt.sizes, tr.gaunt.price); add('Select with the 30% option', tr.sizes, tr.sel.price30); add('Select (40%)', tr.sizes, tr.sel.price); add('Lightning', tr.sizes, tr.lt.price); add('Miami V3 (soft DLL)', tr.miami.sizes, tr.miami.soft);
  const by = (a) => a.slice().sort((x, y) => num(x.list) - num(y.list));
  const all = by(rows), q = by(rows.filter((r) => r.z === '25K'));
  if (num(all[0].list) === num(all[1].list) || num(q[0].list) === num(q[1].list)) die('Tradeify: two plans tie for the lowest list price; update the "lowest prices" copy');
  const d = (r) => 'the ' + r.z + ' ' + r.name + ' (' + r.list + ' list, ' + off(r.list, tr.champ) + ' with CHAMP)';
  return 'the cheapest plan is ' + d(all[0]) + (all[0].z === '25K' ? '' : ', and at 25K ' + d(q[0]) + ' costs less than ' + d(q[1]));
})();
/** Alpha's CHAMP price for one plan's list prices, at that plan's own rate (40% or 50%). */
const aC = (plan) => plan.price.map((p) => off(p, plan.pct));
/** Every Alpha plan and size with its list price, CHAMP rate and CHAMP price (for the promo page). */
const ALPHA_ROWS = (() => {
  const r = [];
  const add = (name, plan, billing) => plan.sizes.forEach((z, i) => r.push({ name, z, billing, list: plan.price[i], pct: plan.pct, champ: off(plan.price[i], plan.pct) }));
  add('Zero', al.zero, 'Monthly'); add('Standard', al.std, 'Monthly'); add('Advanced', al.adv, 'Monthly'); add('Direct', al.dir, 'One-time'); add('OPS 003 Static', al.ops3, 'One-time');
  sizesOf(pd('alpha-futures', 'Alpha OPS 002 Alpha Daily (limited)', 'Account Sizes')).forEach((z) => r.push({ name: 'OPS 002 Alpha Daily', z, billing: 'One-time', list: al.ops2.price, pct: al.ops2.pct, champ: off(al.ops2.price, al.ops2.pct) }));
  return r;
})();
/** The lowest CHAMP prices at Alpha, computed (they moved in Dec 2026: Standard now undercuts Zero at 50K). */
const ALPHA_LOW = (() => {
  const by = (a) => a.slice().sort((x, y) => num(x.champ) - num(y.champ));
  const per = (r) => (r.billing === 'Monthly' ? ' a month' : ' one-time');
  const all = by(ALPHA_ROWS), reg = by(ALPHA_ROWS.filter((r) => !/^OPS/.test(r.name))), at50 = by(ALPHA_ROWS.filter((r) => r.z === '50K' && !/^OPS/.test(r.name)));
  if (num(reg[0].champ) === num(reg[1].champ) || num(at50[0].champ) === num(at50[1].champ)) die('Alpha: two plans tie for the lowest CHAMP price; update the "lowest prices" copy');
  const d = (r) => 'the ' + r.name + ' ' + r.z + ' (' + r.list + ' list, ' + r.champ + per(r) + ' with CHAMP)';
  const lead = /^OPS/.test(all[0].name) ? 'the limited ' + all[0].name + ' ' + all[0].z + ' (' + all[0].list + ' list, ' + all[0].champ + ' with CHAMP), then among the regular plans ' + d(reg[0]) : d(reg[0]);
  return { all: all[0], reg: reg[0], at50: at50[0], sentence: 'the lowest entry price is ' + lead + '. At 50K the lowest is ' + d(at50[0]) + ', against ' + at50[1].champ + ' for the ' + at50[1].name + '.' };
})();
const x90 = (a) => a.map((p) => off(p, ap.champ));
/** Vest CTA line (Prop Terms §6B, Dec 28, 2026): the figure with its basis, the Vest disclosures (simulated perps, eligibility) next to the button, and a plain label that the button is Champ’s referral link that applies the code. */
const VEST_CTA = champLine('vest-capital') + ' Simulated USDC perps, not CME futures; US and UK eligibility unconfirmed. The button is Champ’s referral link and applies CHAMP for you.';
/** The dated Apex sale window the firms.js fee rows record, e.g. "Dec 28–30, 2026". */
const APEX_SALE = ap.actSale.when.replace(/-/g, '–') + ', 2026';
/** Apex all-in cost to a funded PA with CHAMP (our arithmetic): Standard + activation fee vs No-Activation. */
const APEX_ALLIN = (() => {
  const pr = ap.price;
  const plus = (std, fees) => x90(std).map((p, i) => fmt(num(p) + num(Array.isArray(fees) ? fees[i] : fees)));
  const r = { iStd: plus(pr.intradayStd, ap.act.intraday), iStdTv: plus(pr.intradayTv, ap.act.intraday), eStd: plus(pr.eodStd, ap.act.eod), iNa: x90(pr.intradayNoAct), eNa: x90(pr.eodNoAct) };
  const cheaper = (a, b) => a.map((x, i) => (num(x) < num(b[i]) ? 'Standard' : num(x) > num(b[i]) ? 'No-Activation' : 'Same'));
  r.iWin = cheaper(r.iStd, r.iNa); r.eWin = cheaper(r.eStd, r.eNa);
  r.stdWins = ap.sizes.filter((z, i) => r.iWin[i] === 'Standard').map((z) => 'Intraday ' + z).concat(ap.sizes.filter((z, i) => r.eWin[i] === 'Standard').map((z) => 'EOD ' + z));
  r.naWins = r.iWin.concat(r.eWin).filter((w) => w === 'No-Activation').length;
  r.naSummary = r.naWins === 8 ? 'at every size' : r.naWins >= 5 ? 'at most sizes' : r.naWins > 0 ? 'at some sizes' : 'at no size';
  return r;
})();

const CONFIGS = [
/* ---------------------------------------------------------------- Lucid payout rules (P0) */
{
  url: '/firms/lucid-trading/payout-rules', firm: 'lucid-trading', wave: 1, crumb: 'Payout rules', checked: '2026-12-29',
  title: 'Lucid Trading Payout Rules (2026): All 4 Plans by Size',
  metaDesc: 'Lucid’s payout rules for Pro, Flex, Daily and Direct at every size: $500 minimum, 90/10 split, caps, buffers, on-demand payouts and why requests get held.',
  h1: 'Lucid Trading Payout Rules (2026): Pro, Flex, Daily &amp; Direct',
  eyebrow: 'Lucid Trading · Payout rules',
  dek: 'Every Lucid funded account pays 90/10 with a $500 minimum and no fixed payout window. What changes by path is the condition you must meet first, and how much one request can take. Here are the exact numbers for every account size.',
  topNote: () => 'Buying another Lucid account? Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. Prices by size: ' + L('/firms/lucid-trading/promo-code', 'Lucid Trading discount code') + '.',
  answer: () => [
    'Every path pays a <strong>90/10 split</strong> with a <strong>' + VF.lucid.minRequest + ' minimum</strong> and <strong>no fixed payout window</strong>: you can request any day once that path’s conditions are met. Approved funds are sent within ' + VF.lucid.approvedWithin + '.',
    '<strong>LucidPro:</strong> per-cycle profit goal of ' + range(lu.pro.goal) + ', a balance above the buffer (initial max loss + $100) and a 40% consistency rule. A first ' + VF.lucid.minRequest + ' request needs a balance of ' + range(lu.pro.need500) + '. Caps ' + range(lu.pro.cap1) + ' on payout 1, ' + range(lu.pro.cap2) + ' after.',
    '<strong>LucidFlex:</strong> 5 profit days of ' + range(lu.flex.days) + ' per cycle, then withdraw up to 50% of profit, capped at ' + range(lu.flex.cap) + '. No buffer and no funded consistency rule.',
    '<strong>LucidDaily:</strong> request every day from profit above the buffer, with <strong>no per-payout cap</strong> (several requests a session with the DLL on). Reaching the max daily sim profit (' + range(lu.daily.maxSim) + ') puts you in line for live (Lucid’s articles differ on whether it is automatic).',
    '<strong>LucidDirect:</strong> no evaluation. Hit a profit goal (' + range(lu.direct.goal1) + ' for payout 1) with a 20% consistency rule; caps ' + range(lu.direct.cap1) + ' for payouts 1–3, up to ' + lu.direct.cap2[3] + ' for payouts 4–5.',
    '<strong>DLL on</strong> (Lucid’s default and the cheaper build) adds on-demand payouts during the session on funded Pro, Flex and Daily accounts, and on every 50K+ Direct account.',
  ],
  sections: () => [
    { id: 'at-a-glance', label: 'At a glance', html:
      '<h2 id="at-a-glance">Lucid payout rules at a glance</h2>' +
      P('Lucid runs four funded paths. They share the split, the minimum and the payout methods; the rest differs. This table is the quick version. Each path has a full size-by-size table below.') +
      table(['Path', 'When you can request', 'Cap per payout', 'Funded consistency', 'Buffer'], [
        ['<a href="#lucidpro">LucidPro</a>', 'Any day once the cycle profit goal, buffer and 40% rule are met', range(lu.pro.cap1) + ' (1st) → ' + range(lu.pro.cap2) + ' (2nd+)', '40%', 'Initial max loss + $100'],
        ['<a href="#lucidflex">LucidFlex</a>', 'After 5 profit days in the cycle', '50% of profit, up to ' + range(lu.flex.cap), 'None', 'None'],
        ['<a href="#luciddaily">LucidDaily</a>', 'Daily (several times a session with the DLL on)', 'No per-payout cap above the buffer', 'None', 'Initial max loss + $100'],
        ['<a href="#luciddirect">LucidDirect</a>', 'Any day once the profit goal and 20% rule are met', range(lu.direct.cap1) + ' (1–3) → up to ' + lu.direct.cap2[3] + ' (4–5)', '20%', 'Profit goal per payout'],
      ], 'All paths: 90/10 split · ' + VF.lucid.minRequest + ' minimum request · no fixed payout window. Source: Lucid help center (support.lucidtrading.com) and lucidtrading.com, read ' + VERIFIED + '.', 'fs-glance') +
      P('For the full rule set (targets, drawdown, platforms), see our ' + L('/firms/lucid-trading', 'Lucid Trading review') + '. Not sure which path to buy? Read ' + L('/firms/lucid-trading/which-account-is-best', 'which Lucid account is best') + '.') },

    { id: 'what-changed', label: 'What changed', html:
      '<h2 id="what-changed">What changed in Lucid payouts (Oct–Dec 2026)</h2>' +
      P('Lucid changed several payout rules since October, and some of its older help articles still describe the old ones. This is what Lucid’s site and help center said when we checked on ' + VERIFIED + '.') +
      UL([
        '<strong>DLL on or off at purchase</strong> (Lucid’s customization article, Nov 17, 2026): on is the default and the cheaper build, and it unlocks on-demand payouts during the session (' + VF.lucid.intradayWindow + '); off costs more and payouts follow the end-of-day schedule. With the DLL on, a 25K LucidPro has a ' + lu.pro.dll[0] + ' DLL; Lucid’s older evaluation articles still list none.',
        '<strong>LucidDaily drawdown and consistency:</strong> the funded drawdown is intraday by default, or end-of-day if you also pick an end-of-day evaluation (a higher price). The evaluation consistency rule can be 30%, 40% or 50%; 30% needs the end-of-day evaluation and funded drawdown, and 50% isn’t offered with an end-of-day funded drawdown.',
        '<strong>LucidDirect on demand</strong> (Oct 19, 2026): 50K and up can request during the session; 25K follows the end-of-day schedule.',
        '<strong>News violations</strong> (Nov 16, 2026): an account with a news trading violation can’t take on-demand payouts for 30 calendar days.',
        '<strong>Hedging</strong> (Nov 16, 2026): a flagged account is reset to the prior day’s balance and loses on-demand payouts. Repeat offences mean a breach or a ban.',
        '<strong>Payout methods</strong> (Lucid’s payout methods article, updated Dec 18, 2026): Echlon instant bank transfers for international traders are rolling out in stages, and Lucid no longer names the countries. Crypto is no longer listed in that article.',
        '<strong>Live bonus</strong> (Lucid’s live-structure article, Dec 15, 2026): the 20 trading days must be “legitimate trading activity”, and flipping contracts on a significant number of days can lead to a review and the loss of the bonus.',
      ]) },

    { id: 'lucidpro', label: 'LucidPro', html:
      '<h2 id="lucidpro">LucidPro payout rules</h2>' +
      P('LucidPro is the one-day-pass evaluation: there is no consistency rule while you are being evaluated. Once funded, each payout has three conditions: the cycle’s profit goal, a balance above the buffer and a 40% consistency check at the moment you request.') +
      sizeTable('pro', lu.sizes, 'LucidPro', [
        ['Evaluation profit target', lu.pro.target],
        ['Max loss limit (end-of-day)', lu.pro.mll],
        ['Profit goal per payout cycle', lu.pro.goal],
        ['Buffer (balance to stay above)', lu.pro.buffer],
        ['Balance needed for a ' + VF.lucid.minRequest + ' request', lu.pro.need500],
        ['Cap: payout 1', lu.pro.cap1],
        ['Cap: payouts 2 and later', lu.pro.cap2],
        ['Minimum request', VF.lucid.minRequest + ' at every size'],
        ['Daily loss limit (if on; Lucid’s default)', lu.pro.dll],
        ['Consistency', 'None in the evaluation · 40% when funded, checked at payout time'],
      ], 'Buffer = starting balance + initial max loss limit + $100. The “balance needed” row is Lucid’s own payout table: the buffer plus the ' + VF.lucid.minRequest + ' minimum, so a request can’t take the balance back under the buffer. The DLL is chosen at purchase; with it off there is no fixed DLL. Source: Lucid help center and lucidtrading.com, read ' + VERIFIED + '.') +
      UL([
        '<strong>No fixed payout window.</strong> In practice the 40% rule means at least three profitable days, because one day can’t be more than 40% of the total (Lucid’s Pro card now says “3 days to payout”).',
        '<strong>The consistency rule resets after each payout.</strong> Lucid divides your largest day by your account profit at the time you request.',
        '<strong>On-demand payouts:</strong> with the DLL on you can request during the session; trading then pauses for the rest of the day.',
        '<strong>Live:</strong> after payout 5 you join Lucid’s live review pool.',
        '<strong>Legacy accounts:</strong> LucidPro accounts bought or reset before Nov 28, 2025 (3:00 PM EST) keep a 35% consistency rule and are paid 100% of the first $10K.',
      ]) },

    { id: 'lucidflex', label: 'LucidFlex', html:
      '<h2 id="lucidflex">LucidFlex payout rules</h2>' +
      P('LucidFlex drops the buffer and the funded consistency rule. In exchange, every payout waits for five profit days, and you can take at most half of your profit per request.') +
      sizeTable('flex', lu.sizes, 'LucidFlex', [
        ['Evaluation profit target', lu.flex.target],
        ['Max loss limit (end-of-day)', lu.flex.mll],
        ['Daily loss limit (if on; Lucid’s default)', lu.flex.dll],
        ['Profit days needed per payout (5 days, each at least)', lu.flex.days],
        ['Max per request (50% of profit, capped at)', lu.flex.cap],
        ['Minimum request', VF.lucid.minRequest + ' at every size'],
        ['Buffer', 'None. Once you request a payout, the max loss limit locks at the starting balance + $100'],
        ['Consistency', '40% in the evaluation (50% with a paid add-on that lets you pass in as few as 2 days) · none when funded'],
        ['Payouts before live', 'Up to 5, then you join Lucid’s live review pool (Lucid’s Flex article says you are moved live)'],
      ], 'You also need positive net profit in the cycle. The cap does not rise with later payouts. Funded Flex accounts have a scaling plan, and with the DLL on you can request during the session (trading then pauses for the day). Source: Lucid help center, read ' + VERIFIED + '.') +
      callout('tip', 'Worked example · first payout on a 50K LucidFlex',
        '<p>Six trading days in the cycle: +$400, −$200, +$250, +$600, +$150, +$300. Five of them are profit days of at least ' + lu.flex.days[1] + ' (the −$200 day doesn’t count), so the 5-day condition is met. Net profit is <strong>$1,500</strong>.</p>' +
        '<p>50% of $1,500 is <strong>$750</strong>. That is under the 50K cap of ' + lu.flex.cap[1] + ' and over the ' + VF.lucid.minRequest + ' minimum, so $750 is the most you can request. At 90/10, $675 of it is yours. Your max loss limit then locks at $50,100. (Our arithmetic from Lucid’s rules.)</p>') },

    { id: 'luciddaily', label: 'LucidDaily', html:
      '<h2 id="luciddaily">LucidDaily payout rules</h2>' +
      P('LucidDaily is the daily-payout path. Once funded you can request every day, and there is no per-payout cap: you can take the full sim profit above the buffer. The trade-offs are an intraday funded drawdown by default and a strict news rule.') +
      sizeTable('daily', lu.sizes, 'LucidDaily', [
        ['Evaluation profit target', lu.daily.target],
        ['Max loss limit', lu.daily.mll],
        ['Balance needed to request (buffer)', lu.daily.buffer],
        ['Per-payout cap', 'None: the full sim profit above the buffer'],
        ['Max daily sim profit (then in line for live)', lu.daily.maxSim],
        ['Minimum request', VF.lucid.minRequest + ' at every size'],
        ['Daily loss limit (fixed, if on)', lu.daily.dll],
        ['Drawdown', 'Evaluation: end-of-day or intraday · Funded: intraday by default, or end-of-day if you also pick an end-of-day evaluation (costs more)'],
        ['Consistency', '40% in the evaluation (30% option with an end-of-day evaluation and funded drawdown; 50% add-on, not with an end-of-day funded drawdown) · none when funded'],
      ], 'Each request also needs positive net profit since your last payout; with the DLL on you may submit several requests in the same session. On a move to live, sim profit above the buffer is paid up to $15,000 in total across your accounts, and the rest is forfeited. Source: lucidtrading.com and Lucid help center, read ' + VERIFIED + '.') +
      callout('warn', 'News rule', '<p>On a funded LucidDaily account, trading red-folder USD news is a <strong>hard breach</strong>, not just a payout delay. You must be flat from 1 minute before to 1 minute after the release. Pro, Flex and Direct allow trading around news, but a news violation blocks on-demand payouts for 30 days. More in our ' + L('/blog/prop-firm-news-trading-rules', 'news trading rules') + ' guide.</p>') },

    { id: 'luciddirect', label: 'LucidDirect', html:
      '<h2 id="luciddirect">LucidDirect payout rules</h2>' +
      P('LucidDirect skips the evaluation: you start funded. Instead of an evaluation target, each payout has its own profit goal, and the 20% consistency rule is the strictest at Lucid.') +
      sizeTable('direct', lu.sizes, 'LucidDirect', [
        ['Max loss limit (end-of-day)', lu.direct.mll],
        ['Daily loss limit', lu.direct.dll],
        ['Profit goal: payout 1', lu.direct.goal1],
        ['Profit goal: payouts 2 and later', lu.direct.goal2],
        ['Cap: payouts 1–3', lu.direct.cap1],
        ['Cap: payouts 4–5', lu.direct.cap2],
        ['Minimum request', VF.lucid.minRequest + ' at every size'],
        ['Consistency', '20%'],
      ], 'Payout 5 puts you in Lucid’s live review pool. LucidDirect counts toward the 5-funded-accounts-per-household limit shared by every Lucid type. Source: Lucid help center, read ' + VERIFIED + '.') +
      UL([
        '<strong>Minimum days:</strong> Lucid’s help center says there is no fixed payout window, while its Direct card now lists 5 days to payout. The 20% rule means at least five profitable days in practice either way.',
        '<strong>On 25K the first goal is bigger than the cap.</strong> You need ' + lu.direct.goal1[0] + ' of profit for payout 1, and you can withdraw at most ' + lu.direct.cap1[0] + ' of it (our reading of the two tables).',
        '<strong>50K and up always have a DLL,</strong> plus the LucidScale DLL above the initial trail, and they can request on demand during the session.',
      ]) },

    { id: 'first-payout', label: 'First payout at 50K', html:
      '<h2 id="first-payout">Your first payout on a 50K account, path by path</h2>' +
      P('The same 50K account size, four different routes to the first payout. The profit figures are the least you need before Lucid lets you request; they assume your days also pass the consistency rule.') +
      table(['50K path', 'Least profit for a ' + VF.lucid.minRequest + ' request', 'Largest first request', 'Profit for the largest request', 'You keep at 90/10'], [
        ['LucidPro', lu.pro.profit500[1] + ' (balance ' + lu.pro.need500[1] + ')', lu.pro.cap1[1], fmt(num(lu.pro.bufferProfit[1]) + num(lu.pro.cap1[1])), fmt(num(lu.pro.cap1[1]) * 0.9)],
        ['LucidFlex', '$1,000 (50% of it covers the minimum)', lu.flex.cap[1], fmt(num(lu.flex.cap[1]) * 2), fmt(num(lu.flex.cap[1]) * 0.9)],
        ['LucidDaily', fmt(num(lu.daily.bufferProfit[1]) + 500) + ' (buffer + ' + VF.lucid.minRequest + ')', 'No cap: all profit above ' + lu.daily.buffer[1], '—', '90% of what you take'],
        ['LucidDirect', lu.direct.goal1[1] + ' (the payout-1 goal)', lu.direct.cap1[1], lu.direct.goal1[1], fmt(num(lu.direct.cap1[1]) * 0.9)],
      ], 'Our arithmetic from Lucid’s rules, read ' + VERIFIED + '. Pro and Daily: profit must stay above the buffer after the request. Flex: each request is at most 50% of the cycle’s profit and needs 5 profit days of ' + lu.flex.days[1] + '+. Direct: the goal is profit since the start (payout 1) or since the last payout.') },

    { id: 'consistency', label: 'Consistency', html:
      '<h2 id="consistency">How consistency affects your first Lucid payout</h2>' +
      P('Consistency only matters on two funded paths: LucidPro (40%) and LucidDirect (20%). Flex and Daily have no funded consistency rule. Lucid checks it when you request: your largest day divided by your account profit.') +
      callout('tip', 'Worked example · 50K LucidPro',
        '<p>Your best day is $900. At $2,000 of total profit, 900 ÷ 2,000 = 45%. That is over 40%, so the payout waits. At $2,700 of profit, 900 ÷ 2,700 = 33%, which is under the line, and your balance of $52,700 clears the ' + lu.pro.need500[1] + ' Lucid needs for a ' + VF.lucid.minRequest + ' request. The ' + lu.pro.goal[1] + ' cycle goal is met too.</p>' +
        '<p>On LucidDirect’s 20% rule the same $900 day needs about $4,500 of total profit before you are eligible. (Our arithmetic.)</p>') +
      P('Going over the limit doesn’t take profit away. It only delays the request until more good days dilute the big one. The full explanation, firm by firm, is in ' + L('/blog/prop-firm-consistency-rules', 'prop firm consistency rules explained') + (exists('/tools/prop-firm-consistency-calculator') ? ', and you can check your own numbers with the ' + L('/tools/prop-firm-consistency-calculator', 'consistency calculator') : '') + '.' +
        more('/best/best-prop-firms-no-consistency-rule', 'Plans with no consistency rule at any stage are listed in ' + L('/best/best-prop-firms-no-consistency-rule', 'futures prop firms with no consistency rule') + '.')) },

    { id: 'drawdown-dll', label: 'Drawdown & DLL', html:
      '<h2 id="drawdown-dll">Drawdown after a payout, the DLL and on-demand payouts</h2>' +
      UL([
        '<strong>Drawdown type:</strong> end-of-day on Pro, Flex and Direct. LucidDaily lets you choose end-of-day or intraday in the evaluation; a funded Daily account is intraday unless you bought the end-of-day funded option.',
        '<strong>Flex lock:</strong> once you request a LucidFlex payout, the max loss limit locks at the starting balance + $100.',
        '<strong>LucidScale DLL:</strong> on funded LucidPro accounts and LucidDirect 50K+, once your balance is above the initial trail, the daily loss limit becomes 60% of your highest end-of-day profit. LucidDaily keeps its fixed DLL. Lucid’s own pages conflict on whether LucidScale applies to Flex, so check your dashboard.',
        '<strong>On-demand payouts if the DLL is on:</strong> funded Pro, Flex and Daily accounts with the DLL switched on, and every 50K+ Direct account, can request a payout during the session from that session’s profit (' + VF.lucid.intradayWindow + '). On Pro and Flex, trading pauses for the rest of the day after an on-demand request. With the DLL off, requests follow the end-of-day schedule.',
        '<strong>Flat by 4:45 PM EST:</strong> Lucid states it for Pro, Flex and Direct.',
      ]) +
      P('Background: ' + L('/blog/prop-firm-drawdown-explained', 'trailing drawdown explained') + ' and ' + L('/blog/what-is-a-daily-loss-limit', 'what a daily loss limit is') + '.') },

    { id: 'timing', label: 'How long payouts take', html:
      '<h2 id="timing">How long Lucid payouts take</h2>' +
      P('There is no fixed payout day: you request when your path’s conditions are met. Lucid says approved funds are sent within ' + VF.lucid.approvedWithin + '. How fast they reach you depends on the method.') +
      table(['Method', 'Who it’s for', 'What Lucid says'], [
        ['Plaid', 'US traders', 'Instant bank payouts'],
        ['WorkMarket by ADP', 'US and international (bank or PayPal)', 'Funds can arrive as early as the next business day'],
        ['Echlon', 'International traders (staged rollout; Lucid names no countries)', 'Instant bank transfers'],
      ], 'Source: Lucid’s payout methods article (updated Dec 18, 2026), read ' + VERIFIED + '. Crypto, which the article listed until mid-December, is no longer listed in it. We don’t publish unverified “minutes to payout” claims.') },

    { id: 'how-to-request', label: 'How to request', html:
      '<h2 id="how-to-request">How to request a Lucid payout</h2>' +
      steps([
        '<strong>Check your path’s condition.</strong> Pro: cycle profit goal, balance above the buffer, best day under 40%. Flex: 5 profit days and positive net profit in the cycle. Daily: balance above the buffer and positive net profit since the last payout. Direct: the payout’s profit goal and the 20% rule.',
        '<strong>Size the request.</strong> At least ' + VF.lucid.minRequest + ', and no more than the cap for your size and payout number. On Flex, no more than 50% of the cycle’s profit; on Pro and Daily, only profit above the buffer.',
        '<strong>Pick the timing.</strong> With the DLL on you can request during the session from that session’s profit; otherwise the request follows the end-of-day schedule.',
        '<strong>Submit it from your Lucid dashboard.</strong> Approved funds are sent within ' + VF.lucid.approvedWithin + ' via Plaid (US), WorkMarket by ADP (bank or PayPal) or Echlon (international, rolling out).',
      ]) },

    { id: 'denied', label: 'Why payouts get held', html:
      '<h2 id="denied">Why Lucid payouts get held or denied</h2>' +
      P('Almost every held payout comes back to one of the conditions above. Check these before you click request:') +
      UL([
        '<strong>Best day too big:</strong> over 40% of profit on Pro (35% on legacy Pro accounts) or 20% on Direct. Keep trading normal days until it drops under the line.',
        '<strong>Balance not high enough</strong> on Pro or Daily. On 50K a ' + VF.lucid.minRequest + ' request needs a balance of ' + lu.pro.need500[1] + '.',
        '<strong>Fewer than five qualifying profit days</strong> on Flex. Days under ' + lu.flex.days[0] + ' (25K) to ' + lu.flex.days[3] + ' (150K) don’t count, and the cycle must be net positive.',
        '<strong>Wrong amount:</strong> under ' + VF.lucid.minRequest + ', over the cap or over 50% of profit on Flex.',
        '<strong>Profit goal not reached:</strong> the Pro cycle goal or the Direct per-payout goal.',
        '<strong>A rule breach or flag:</strong> red-folder news on a funded LucidDaily account is a hard breach; a news violation elsewhere blocks on-demand payouts for 30 days; hedging resets the account to the prior day’s balance. Microscalping (more than 50% of profit from trades held 5 seconds or less) and HFT are prohibited.',
        '<strong>Account limits:</strong> up to 10 accounts per household in total, of which at most 5 funded, across every Lucid type. If one household member is live, the others may not trade sim accounts.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Every firm’s limits: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
      ]) +
      P('For how this works across the industry, see ' + L('/blog/how-prop-firm-payouts-work', 'how prop firm payouts work') + ' and ' + L('/blog/do-prop-firms-actually-pay', 'do prop firms actually pay') + '.') },

    { id: 'live', label: 'Going live', html:
      '<h2 id="live">When Lucid moves you to a live account</h2>' +
      UL([
        '<strong>Pro, Flex and Direct:</strong> after 5 payouts you join Lucid’s live review pool (Lucid’s Flex article says you are moved live).',
        '<strong>Daily:</strong> reaching the max daily sim profit (' + range(lu.daily.maxSim) + ') puts you in line for live (Lucid’s articles differ on whether it is automatic). On the move, sim profit above the buffer is paid up to $15,000 in total.',
      ]) +
      P('Per Lucid’s live-structure article, live accounts start at a $0 balance with daily payouts, an end-of-day drawdown, no DLL and no consistency rule. Instead of going live you can take a cashout of 50% of your live starting balance (at 90/10), with 24 hours to choose. There is also a repeatable live bonus: reach the live profit target (' + range(VF.lucid.liveTarget) + ') over 20 legitimate trading days to earn ' + range(VF.lucid.liveBonus) + ' (Lucid says flipping contracts on many days can cost you the bonus).') +
      cta('lucid-trading', 'Buying another account? Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. ' + (exists('/firms/lucid-trading/promo-code') ? L('/firms/lucid-trading/promo-code', 'Prices by size') + '.' : 'Confirm the total before you pay.')) },
  ],
  faq: () => [
    { q: 'What are Lucid Trading’s payout rules?', a: 'Every Lucid funded path pays 90/10 with a ' + VF.lucid.minRequest + ' minimum and no fixed payout window. LucidPro needs a per-cycle profit goal, a balance above the buffer and 40% consistency. LucidFlex needs 5 profit days and pays up to 50% of profit. LucidDaily pays daily above the buffer with no per-payout cap. LucidDirect needs a per-payout profit goal and 20% consistency.' },
    { q: 'What is the Lucid Trading minimum payout?', a: VF.lucid.minRequest + ' on every path: Pro, Flex, Daily and Direct. On LucidPro that means a balance of ' + lu.pro.need500.join(' / ') + ' for a first ' + VF.lucid.minRequest + ' request on 25K / 50K / 100K / 150K.' },
    { q: 'Does Lucid Trading have a payout cap?', a: 'Yes on three paths. LucidPro caps payout 1 at ' + range(lu.pro.cap1) + ' and later payouts at ' + range(lu.pro.cap2) + '. LucidFlex pays up to 50% of profit, capped at ' + range(lu.flex.cap) + '. LucidDirect caps payouts 1–3 at ' + range(lu.direct.cap1) + ' and payouts 4–5 at ' + range(lu.direct.cap2) + '. LucidDaily has no per-payout cap above the buffer, but reaching the max daily sim profit (' + range(lu.daily.maxSim) + ') moves you toward live.' },
    { q: 'How long do Lucid Trading payouts take?', a: 'There is no fixed payout window: you can request any day once you meet your path’s conditions. Lucid says approved funds are sent within ' + VF.lucid.approvedWithin + '. WorkMarket funds can arrive as early as the next business day, and Echlon instant bank transfers are rolling out to international traders.' },
    { q: 'What are the LucidFlex payout rules?', a: 'You need 5 profit days in the cycle (' + lu.flex.days.join(' / ') + ' or more for 25K / 50K / 100K / 150K) and positive net profit. You can then withdraw up to 50% of profit, capped at ' + lu.flex.cap.join(' / ') + ', with a ' + VF.lucid.minRequest + ' minimum. There is no buffer and no funded consistency rule, and after 5 payouts you join Lucid’s live review pool (Lucid’s Flex article says you are moved live).' },
    { q: 'What are the LucidPro payout rules?', a: 'Each payout needs the cycle profit goal (' + lu.pro.goal.join(' / ') + '), a balance above the buffer (' + lu.pro.buffer.join(' / ') + ') and a best day under 40% of profit. Payout 1 is capped at ' + lu.pro.cap1.join(' / ') + ' and later payouts at ' + lu.pro.cap2.join(' / ') + '. The minimum is ' + VF.lucid.minRequest + '.' },
    { q: 'Does Lucid Trading have daily payouts?', a: 'Yes. LucidDaily lets you request a payout every day from profit above the buffer, with no per-payout cap. Separately, funded Pro, Flex and Daily accounts with the DLL switched on, and 50K+ Direct accounts, can request on demand during the session from that session’s profit.' },
    { q: 'Can you trade news and still get paid at Lucid?', a: 'On Pro, Flex and Direct you may trade around news, but an account with a news trading violation can’t take on-demand payouts for 30 calendar days. On a funded LucidDaily account, red-folder USD news is a hard breach.' },
    { q: 'What happens to the drawdown after a Lucid payout?', a: 'On LucidFlex the max loss limit locks at the starting balance + $100 once you request a payout. On funded LucidPro and LucidDirect 50K+ accounts, once you are above the initial trail, the LucidScale daily loss limit becomes 60% of your highest end-of-day profit. A funded LucidDaily account is intraday unless you bought the end-of-day funded option.' },
    { q: 'How do you get paid by Lucid Trading?', a: 'Lucid pays through Plaid (US), WorkMarket by ADP (bank or PayPal) and Echlon instant bank transfers for international traders (rolling out in stages). Crypto is no longer listed in Lucid’s payout methods article (updated Dec 18, 2026).' },
    { q: 'What is the Lucid Trading payout split?', a: '90/10 on every path: you keep 90%. LucidPro accounts bought or reset before Nov 28, 2025 are paid 100% of the first $10K and keep a 35% consistency rule.' },
    { q: 'When does Lucid Trading move you to a live account?', a: 'After 5 payouts on Pro, Flex or Direct you join Lucid’s live review pool (Lucid’s Flex article says you are moved live). On Daily, reaching the max daily sim profit puts you in line for live (Lucid’s articles differ on whether it is automatic). Live accounts start at $0 with daily payouts, end-of-day drawdown, no DLL and no consistency rule.' },
  ],
  related: () => [['/firms/lucid-trading', 'Lucid Trading review'], ['/firms/lucid-trading/which-account-is-best', 'Which Lucid account is best?'], ['/firms/lucid-trading/promo-code', 'Lucid Trading discount code'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm'], ['/best/best-prop-firms-fast-payouts', 'Fastest payout prop firms']],
},

/* ---------------------------------------------------------------- Lucid account chooser (P0) */
{
  url: '/firms/lucid-trading/which-account-is-best', firm: 'lucid-trading', wave: 1, crumb: 'Which account is best?', checked: '2026-12-29',
  title: 'Lucid Flex vs Pro vs Daily vs Direct (2026): Which One?',
  metaDesc: 'Pro for a 1-day pass, Flex for no funded consistency, Daily for daily payouts, Direct to skip the eval. All 4 Lucid accounts by size, checked Dec 29, 2026.',
  h1: 'Which Lucid Trading Account Is Best? Flex vs Pro vs Daily vs Direct',
  eyebrow: 'Lucid Trading · Account chooser',
  dek: 'Lucid sells four accounts that look alike on the evaluation and behave very differently once you are funded. This page puts them side by side at every size, with Lucid’s list prices and the price with code CHAMP, and matches each one to the kind of trader it suits.',
  scripts: 'sizes',
  topCta: 'Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. Confirm the total before you pay.',
  answer: () => [
    '<strong>Pick LucidFlex</strong> if you want a low fixed price (' + lu.flex.list[1] + ' list for 50K, ' + lu.flex.price[1] + ' with CHAMP) and no consistency rule once funded. The cost: 5 profit days per payout and payouts of at most 50% of profit, capped at ' + range(lu.flex.cap) + '.',
    '<strong>Pick LucidPro</strong> if you want to pass in one day (no evaluation consistency rule) and bigger caps after payout 1 (' + range(lu.pro.cap2) + '). Once funded you face a 40% rule and a buffer.',
    '<strong>Pick LucidDaily</strong> if you want to request a payout every day with no per-payout cap. It is also the cheapest Lucid evaluation at every size (from ' + lu.daily.list[1] + ' list for 50K, ' + lu.daily.price[1] + ' with CHAMP). The cost: an intraday funded drawdown by default, and red-folder news is a hard breach.',
    '<strong>Pick LucidDirect</strong> if you want to skip the evaluation. It costs more up front (' + range(lu.direct.list) + ' list, ' + range(lu.direct.price) + ' with CHAMP) and pairs a 20% consistency rule with a profit goal before every payout.',
    '<strong>Our default for a first Lucid account:</strong> LucidFlex with the DLL on. It is cheaper than Pro at every size, has no funded consistency rule and no buffer, and its end-of-day drawdown is easier to manage than Daily’s intraday one.',
  ],
  sections: () => {
    const i50 = lu.sizes.indexOf('50K');
    const cell = (arr) => '<td class="' + (arr.some((v) => String(v).length > 12) ? 'fs-wrap' : 'fs-num') + '" data-s="' + attr(JSON.stringify(arr)) + '">' + esc(arr[i50]) + '</td>';
    const txt = (s) => '<td>' + s + '</td>';
    const row = (label, cells) => '<tr><th scope="row" class="fs-rh">' + label + '</th>' + cells.join('') + '</tr>';
    const flexNeed = lu.sizes.map(() => '$1,000 net');
    const dailyNeed = lu.daily.bufferProfit.map((b) => fmt(num(b) + 500));
    const from = (a) => a.map((v) => 'From ' + v);
    const cmp = '<div class="fs-sizes" role="group" aria-label="Account size">' + lu.sizes.map((z, i) => '<button type="button" data-size="' + i + '" aria-pressed="' + (i === i50 ? 'true' : 'false') + '">' + z + '</button>').join('') + '</div>' +
      '<div class="table-wrap"><table class="data fs-sz fs-cmp"><caption class="fs-cap">Showing <b data-size-label>50K</b> accounts</caption><thead><tr><th scope="col"></th><th scope="col">LucidPro</th><th scope="col">LucidFlex</th><th scope="col">LucidDaily</th><th scope="col">LucidDirect</th></tr></thead><tbody>' +
      row('List price (DLL on)', [cell(lu.pro.list), cell(lu.flex.list), cell(from(lu.daily.list)), cell(lu.direct.list)]) +
      row('With CHAMP (50% off)', [cell(lu.pro.price), cell(lu.flex.price), cell(from(lu.daily.price)), cell(lu.direct.price)]) +
      row('Structure', [txt('Evaluation, then funded'), txt('Evaluation, then funded'), txt('Configurable evaluation, then funded'), txt('Straight to funded')]) +
      row('Evaluation profit target', [cell(lu.pro.target), cell(lu.flex.target), cell(lu.daily.target), txt('None')]) +
      row('Max loss limit', [cell(lu.pro.mll), cell(lu.flex.mll), cell(lu.daily.mll), cell(lu.direct.mll)]) +
      row('Drawdown type', [txt('End-of-day'), txt('End-of-day'), txt('EOD or intraday in eval · funded intraday, or EOD with an EOD eval'), txt('End-of-day')]) +
      row('Daily loss limit', [cell(lu.pro.dll.map((d) => d + ' if on (default)')), cell(lu.flex.dll.map((d) => d + ' if on (default)')), cell(lu.daily.dll.map((d) => d + ' if on (default)')), cell(lu.direct.dll)]) +
      row('Evaluation consistency', [txt('None (1-day pass)'), txt('40% (50% add-on)'), txt('40% (30% option, 50% add-on)'), txt('No evaluation')]) +
      row('Funded consistency', [txt('40%'), txt('None'), txt('None'), txt('20%')]) +
      row('Before payout 1 you need', [cell(lu.pro.goal.map((g, i) => g + ' cycle goal + balance above ' + lu.pro.buffer[i])), cell(lu.flex.days.map((d) => '5 profit days of ' + d + '+')), cell(lu.daily.buffer.map((b) => 'Balance above ' + b)), cell(lu.direct.goal1.map((g) => g + ' profit goal'))]) +
      row('Least profit for a first ' + VF.lucid.minRequest + ' request (our arithmetic)', [cell(lu.pro.profit500), cell(flexNeed), cell(dailyNeed), cell(lu.direct.goal1)]) +
      row('Fewest trading days to a first payout request (our arithmetic)', [txt('1 to pass + 3 profit days'), txt('3 to pass (2 with the 50% add-on) + 5 profit days'), txt('3 to pass (2 with 50%, 4 with 30%), then daily above the buffer'), txt('5 profit days (20% rule)')]) +
      row('Cap per payout', [cell(lu.pro.cap1.map((c, i) => c + ' → ' + lu.pro.cap2[i])), cell(lu.flex.cap.map((c) => '50% of profit, up to ' + c)), txt('No per-payout cap'), cell(lu.direct.cap1.map((c, i) => c + ' → ' + lu.direct.cap2[i]))]) +
      row('When you can request', [txt('Any day once eligible'), txt('After every 5 profit days'), txt('Daily'), txt('Any day once eligible')]) +
      row('Route to live', [txt('Live review after payout 5'), txt('Live review after payout 5 (Lucid’s Flex article says moved live)'), txt('In line for live at the max daily sim profit'), txt('Live review after payout 5')]) +
      row('News when funded', [txt('Allowed'), txt('Allowed'), txt('Red-folder news is a hard breach'), txt('Allowed')]) +
      row('Activation fee', [txt('Free'), txt('Free'), txt('Free'), txt('Included in the one-time price')]) +
      row('Reset fee (not discounted by codes)', [cell(lu.pro.reset), cell(lu.flex.reset), cell(from(lu.daily.reset)), txt('n/a (no evaluation)')]) +
      '</tbody></table></div><p class="table-note">List prices: lucidtrading.com, read ' + VERIFIED + ' (Lucid repriced Pro, Flex and Daily on Dec 15-16, 2026), with the DLL on (Lucid’s default and the cheaper build). LucidDaily “from” prices are its cheapest build (intraday evaluation and funded drawdown, 40%). “With CHAMP” is half the list price, rounded to the cent (our arithmetic): our team saw 50% off at Lucid’s checkout on Nov 30, 2026, before the repricing, so Lucid’s checkout total is the final word. Least-profit row: Pro and Daily must stay above the buffer after a ' + VF.lucid.minRequest + ' request; Flex needs 50% of profit to cover the ' + VF.lucid.minRequest + ' minimum; Direct needs the payout-1 goal.</p>';
    return [
      { id: 'quick-pick', label: 'Quick pick', html:
        '<h2 id="quick-pick">The four Lucid accounts in one minute</h2>' +
        cards([
          { tag: 'Our default', title: 'LucidFlex', body: lu.flex.list[1] + ' list for 50K (' + lu.flex.price[1] + ' with CHAMP). Same target and max loss as Pro, no funded consistency rule, no buffer.', good: 'traders who have big days, and anyone on a budget.', watch: '5 profit days per payout, and each payout is at most 50% of profit (' + range(lu.flex.cap) + ' cap).' },
          { tag: 'Fastest pass', title: 'LucidPro', body: 'No consistency rule in the evaluation, so you can pass in one day. Caps step up after payout 1.', good: 'traders who want to pass quickly and withdraw larger amounts per payout.', watch: '40% funded consistency, plus a buffer of the initial max loss + $100 before any payout.' },
          { tag: 'Daily payouts · lowest price', title: 'LucidDaily', body: 'Request every day once funded, with no per-payout cap above the buffer. The evaluation is configurable, and its cheapest build is the lowest Lucid price at every size.', good: 'traders who want to cash out often and don’t trade the news.', watch: 'Intraday funded drawdown by default (end-of-day costs more); red-folder news is a hard breach.' },
          { tag: 'No evaluation', title: 'LucidDirect', body: 'Straight to funded for a one-time ' + range(lu.direct.list) + ' list (' + range(lu.direct.price) + ' with CHAMP).', good: 'traders who would rather pay more than pass an evaluation.', watch: '20% consistency and a profit goal before every payout (' + range(lu.direct.goal1) + ' for the first).' },
        ]) },
      { id: 'compare', label: 'Side by side', html:
        '<h2 id="compare">Lucid Pro vs Flex vs Daily vs Direct, side by side</h2>' +
        P('Pick a size to update the table. Rows that don’t change with size show the same value at every size.') + cmp },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">Lucid prices by size: list and with CHAMP</h2>' +
        sizeTable('price', lu.sizes, 'One-time price', [
          ['LucidPro: list (DLL on)', lu.pro.list], ['LucidPro: with CHAMP', lu.pro.price],
          ['LucidFlex: list (DLL on, 40%)', lu.flex.list], ['LucidFlex: with CHAMP', lu.flex.price],
          ['LucidDaily: list, from', lu.daily.list], ['LucidDaily: with CHAMP, from', lu.daily.price],
          ['LucidDirect: list', lu.direct.list], ['LucidDirect: with CHAMP', lu.direct.price],
          ['Reset: LucidPro', lu.pro.reset], ['Reset: LucidFlex', lu.flex.reset], ['Reset: LucidDaily, from', lu.daily.reset],
        ], 'List prices: lucidtrading.com, read ' + VERIFIED + ' (repriced Dec 15-16, 2026). “With CHAMP” = half the list price, rounded to the cent (our arithmetic from the 50% our team saw at Lucid’s checkout on Nov 30, 2026); resets aren’t discounted by codes. Activation is free on Pro, Flex and Daily; on Direct it is included in the one-time price. If you pass on the first try, the CHAMP price is your full cost to reach a funded account; each failed attempt adds a reset fee.') +
        P('LucidDaily’s cheapest build is the lowest-priced way into a funded Lucid account at every size, and LucidFlex is cheaper than LucidPro at every size. LucidDirect costs ' + lu.direct.price[1] + ' at 50K with CHAMP, but there is nothing to pass and no reset to buy. Every build and size, with what the code covers: ' + L('/firms/lucid-trading/promo-code', 'Lucid Trading discount code') + '.') +
        cta('lucid-trading', 'Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. Confirm the total before you pay.') },
      { id: 'dll-on-off', label: 'DLL on or off', html:
        '<h2 id="dll-on-off">Should you buy with the DLL on or off?</h2>' +
        P('On Pro, Flex and Daily you choose the daily loss limit at purchase. On is Lucid’s default and the cheaper build, and it unlocks on-demand payouts during the session. Off removes the fixed daily limit but costs more, and payouts then follow the end-of-day schedule.') +
        sizeTable('dll', lu.sizes, 'List price', [
          ['LucidPro: DLL on', lu.pro.list], ['LucidPro: DLL off', lu.pro.listOff],
          ['LucidFlex: DLL on, 40%', lu.flex.list], ['LucidFlex: DLL off + 50% add-on', lu.flex.listMax],
          ['LucidDaily: cheapest build (DLL on)', lu.daily.list], ['LucidDaily: Lucid’s default build', lu.daily.listDefault], ['LucidDaily: EOD eval + EOD funded, DLL off', lu.daily.listMax],
          ['DLL amount when on', lu.pro.dll],
        ], 'Lucid’s list prices, read ' + VERIFIED + '. Lucid’s default LucidDaily build is an end-of-day evaluation with an intraday funded drawdown. CHAMP took 50% off at our checkout; we confirmed it on the account price, so check the total if you change Lucid’s default options.') +
        UL([
          '<strong>Keep it on</strong> if you want the lower price and the option to request on demand. On Pro and Flex, trading pauses for the rest of the day after an on-demand request; on Daily you can request several times in a session.',
          '<strong>Switch it off</strong> if a fixed daily limit would stop your style of trading and you are happy to wait for end-of-day payouts. Pro funded accounts may still show the LucidScale limit above the initial trail; Lucid’s pages conflict here, so check your dashboard.',
        ]) },
      { id: 'by-trader', label: 'By trader type', html:
        '<h2 id="by-trader">Which Lucid account fits how you trade?</h2>' +
        table(['If you…', 'Look at', 'Why'], [
          ['are on a tight budget', 'LucidDaily or LucidFlex', 'Daily’s cheapest build is the lowest Lucid price; Flex is cheaper than Pro at every size and has no funded consistency rule.'],
          ['want to pass in one day', 'LucidPro', 'No evaluation consistency rule. Flex and Daily use a 40% evaluation rule (at least three days); the 50% add-on lets you pass in as few as 2 days.'],
          ['want to withdraw every day', 'LucidDaily', 'Daily requests and no per-payout cap above the buffer.'],
          ['trade the news', 'Pro, Flex or Direct', 'A funded LucidDaily account treats red-folder news as a hard breach.'],
          ['make most of your money on a few big days', 'LucidFlex or LucidDaily', 'Neither has a funded consistency rule. Direct’s 20% rule is the strictest.'],
          ['don’t want to take an evaluation', 'LucidDirect', 'Straight to funded, for a higher one-time price.'],
          ['want large single withdrawals', 'LucidDaily or LucidPro', 'Daily has no per-payout cap above the buffer; Pro allows up to ' + lu.pro.cap2[3] + ' from payout 2 on 150K.'],
          ['want an end-of-day drawdown when funded', 'Pro, Flex, Direct, or Daily with the EOD options', 'LucidDaily is intraday when funded unless you buy an end-of-day evaluation and funded drawdown, which costs more.'],
        ]) },
      { id: 'flex-vs-pro', label: 'Flex vs Pro', html:
        '<h2 id="flex-vs-pro">LucidFlex vs LucidPro: the difference that matters</h2>' +
        P('On the evaluation they are close: the same ' + lu.pro.target[1] + ' target and ' + lu.pro.mll[1] + ' end-of-day max loss on 50K. The differences are the evaluation consistency rule (none on Pro, 40% on Flex), the price and everything after you pass.') +
        P('At 50K, <strong>LucidPro</strong> lists at ' + lu.pro.list[1] + ' (' + lu.pro.price[1] + ' with CHAMP). Every payout needs the ' + lu.pro.goal[1] + ' cycle goal, a balance above ' + lu.pro.buffer[1] + ' and a best day under 40% of profit. In return you can take up to ' + lu.pro.cap1[1] + ' on payout 1 and ' + lu.pro.cap2[1] + ' after.') +
        P('<strong>LucidFlex</strong> lists at ' + lu.flex.list[1] + ' (' + lu.flex.price[1] + ' with CHAMP). There is no buffer and no funded consistency rule, but each payout waits for 5 profit days of ' + lu.flex.days[1] + '+ and is limited to 50% of profit, up to ' + lu.flex.cap[1] + '. To take the full ' + lu.flex.cap[1] + ' you need ' + fmt(num(lu.flex.cap[1]) * 2) + ' of profit in the cycle (our arithmetic).') +
        P('In short: Pro suits traders whose days are even and who want bigger withdrawals; Flex suits traders with uneven days who are happy to withdraw half at a time. The full payout mechanics are in our ' + L('/firms/lucid-trading/payout-rules', 'Lucid Trading payout rules') + '.') },
      { id: 'daily-vs-pro', label: 'Daily vs Pro', html:
        '<h2 id="daily-vs-pro">LucidDaily vs LucidPro</h2>' +
        P('Both use the same buffer (' + lu.daily.buffer[1] + ' on 50K). After that they split. <strong>LucidDaily</strong> lets you request every day with no per-payout cap and no funded consistency rule. Its funded drawdown is intraday unless you pay for the end-of-day option, and a red-folder news trade ends the account. <strong>LucidPro</strong> keeps an end-of-day drawdown and allows news, but caps each payout and applies a 40% rule. LucidDaily’s evaluation has a 40% rule (30% or 50% options); Pro’s has none.') },
      { id: 'flex-vs-direct', label: 'Flex vs Direct', html:
        '<h2 id="flex-vs-direct">LucidFlex vs LucidDirect</h2>' +
        P('<strong>LucidDirect</strong> trades money for time: ' + lu.direct.price[1] + ' at 50K with CHAMP versus ' + lu.flex.price[1] + ' for a Flex evaluation, and no evaluation to pass. Once funded it is the stricter account: a ' + lu.direct.goal1[1] + ' profit goal before payout 1, a 20% consistency rule, and a DLL on 50K and up. <strong>LucidFlex</strong> makes you pass first, then has no funded consistency rule and only needs 5 profit days per payout. Both cap payouts at ' + lu.flex.cap[1] + ' on 50K at the start; Direct rises to ' + lu.direct.cap2[1] + ' for payouts 4–5.') },
      { id: 'all-accounts', label: 'Rules for every account', html:
        '<h2 id="all-accounts">Rules that apply to every Lucid account</h2>' +
        UL([
          '<strong>Split and minimum:</strong> 90/10 split, ' + VF.lucid.minRequest + ' minimum request, no fixed payout window.',
          '<strong>Account limits:</strong> up to 10 accounts per household in total, of which at most 5 funded, all Lucid types combined.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Compare: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
          '<strong>Copy trading:</strong> trade copiers are permitted across your own accounts; hedging is not (a flagged account is reset to the prior day’s balance and loses on-demand payouts).',
          '<strong>Prohibited:</strong> microscalping (more than 50% of profit from trades held 5 seconds or less) and HFT. An account with no $1 of net P&amp;L in 30 days is deleted.',
          '<strong>Size:</strong> ' + esc(lu.maxSize) + ' by account size, on every path.',
          '<strong>Session:</strong> Pro, Flex and Direct positions must be flat by 4:45 PM EST.',
          '<strong>Billing:</strong> every Lucid account is a one-time fee with no monthly rebill.',
          '<strong>Lucid Black</strong> is discontinued (legacy accounts only).',
        ]) +
        cta('lucid-trading', 'Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. Confirm the total before you pay.') },
    ];
  },
  faq: () => [
    { q: 'Which Lucid Trading account is best?', a: 'It depends on how you trade. LucidFlex is cheaper than Pro at every size and has no funded consistency rule. LucidPro has a 1-day pass and bigger caps after payout 1. LucidDaily pays daily with no per-payout cap and has the lowest entry price, but its funded drawdown is intraday by default and it bans red-folder news. LucidDirect skips the evaluation for a higher one-time price and a 20% consistency rule.' },
    { q: 'What is the difference between Lucid Flex and Pro?', a: 'Pro has no evaluation consistency rule (you can pass in a day) but a 40% funded rule, a buffer and caps of ' + range(lu.pro.cap1) + ' on payout 1. Flex has a 40% evaluation rule, no funded rule and no buffer, but each payout needs 5 profit days and is limited to 50% of profit, capped at ' + range(lu.flex.cap) + '. Flex is also cheaper at every size.' },
    { q: 'Should I buy a 50K Lucid Flex or a 50K Pro?', a: 'At 50K, Flex lists at ' + lu.flex.list[1] + ' (' + lu.flex.price[1] + ' with CHAMP) and Pro at ' + lu.pro.list[1] + ' (' + lu.pro.price[1] + ' with CHAMP). Flex pays up to 50% of profit per payout (max ' + lu.flex.cap[1] + ') after 5 profit days of ' + lu.flex.days[1] + '+. Pro pays up to ' + lu.pro.cap1[1] + ' then ' + lu.pro.cap2[1] + ' but needs a balance above ' + lu.pro.buffer[1] + ' and a best day under 40% of profit.' },
    { q: 'LucidDaily vs LucidPro: which is better?', a: 'LucidDaily if you want to request every day with no per-payout cap and you don’t trade news: red-folder news is a hard breach, and its funded drawdown is intraday unless you buy the end-of-day option. LucidPro if you want an end-of-day drawdown, news trading and a 1-day pass, and can live with a 40% rule and per-payout caps.' },
    { q: 'LucidFlex vs LucidDirect: which should I choose?', a: 'LucidDirect skips the evaluation but costs more (' + lu.direct.price[1] + ' at 50K with CHAMP vs ' + lu.flex.price[1] + ') and is stricter once funded: a profit goal before every payout and a 20% consistency rule. LucidFlex needs an evaluation, then has no funded consistency rule.' },
    { q: 'Should I buy a Lucid account with the DLL on or off?', a: 'On is Lucid’s default and the cheaper build, and it lets funded Pro, Flex and Daily accounts request payouts on demand during the session. Off removes the fixed daily loss limit but costs more: a 50K LucidPro lists at ' + lu.pro.list[1] + ' with the DLL on and ' + lu.pro.listOff[1] + ' with it off.' },
    { q: 'What is the best Lucid Trading account for beginners?', a: 'No account is best for everyone. For a first account, cost and simple rules usually matter most: LucidFlex is cheaper than Pro at every size, has no funded consistency rule and keeps an end-of-day drawdown. If passing in a single day matters more to you, LucidPro has no evaluation consistency rule.' },
    { q: 'Does Lucid Trading have an activation fee?', a: 'No activation fee on Pro, Flex or Daily. LucidDirect is a single one-time payment that includes activation. Every Lucid account is a one-time fee with no monthly rebill.' },
    { q: 'How many Lucid Trading accounts can you have?', a: 'Up to 10 accounts per household in total, of which at most 5 funded, with every Lucid type counted together.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Other firms: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.') },
    { q: 'Can you trade news on Lucid Trading?', a: 'Yes on Pro, Flex and Direct, but a news violation blocks on-demand payouts for 30 days. On a funded LucidDaily account, trading red-folder USD news is a hard breach; you must be flat from 1 minute before to 1 minute after.' + more('/blog/prop-firm-news-trading-rules', 'See ' + L('/blog/prop-firm-news-trading-rules', 'news trading rules') + ' for every firm.') },
    { q: 'Is Lucid Black still available?', a: 'No. Lucid Black is discontinued; only legacy accounts remain. The current paths are Pro, Flex, Daily and Direct.' },
  ],
  related: () => [['/firms/lucid-trading', 'Lucid Trading review'], ['/firms/lucid-trading/payout-rules', 'Lucid Trading payout rules'], ['/firms/lucid-trading/promo-code', 'Lucid Trading discount code'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/best/best-prop-firms-no-daily-loss-limit', 'Firms with no daily loss limit'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms'], ['/blog/prop-firm-drawdown-explained', 'Trailing drawdown explained']],
},

/* ---------------------------------------------------------------- Alpha payout rules (P0) */
{
  url: '/firms/alpha-futures/payout-rules', firm: 'alpha-futures', wave: 1, crumb: 'Payout rules', checked: '2026-12-29',
  title: 'Alpha Futures Payout Rules (2026): Caps, Minimums, 90%',
  metaDesc: 'Alpha pays 90%, up to 4x a month: 5 winning days of $200+ on Zero, Standard and Advanced, a profit target on Direct, daily on OPS 002. Caps by size.',
  h1: 'Alpha Futures Payout Rules (2026): Zero, Standard, Advanced &amp; Direct',
  eyebrow: 'Alpha Futures · Payout rules',
  dek: 'All four core Alpha plans pay 90% from the first withdrawal, up to four times a month, and two limited releases were also open on Dec 29, 2026. The minimum, the cap and what you must do before each request depend on the plan. Here is each one, by account size, plus how long Alpha says payouts take.',
  topNote: () => 'Buying an Alpha account? Code CHAMP takes 40–50% off, depending on the plan (Alpha’s own checkout price quote, Dec 29, 2026). Prices by plan: ' + L('/firms/alpha-futures/promo-code', 'Alpha Futures promo code') + '.',
  answer: () => [
    'Every plan pays <strong>90% from the first payout</strong> (no tiers), allows <strong>up to 4 withdrawals a month</strong> and has no assigned payout dates.',
    '<strong>Zero, Standard and Advanced:</strong> withdraw up to 50% of your profit per request, after <strong>5 winning days of $200 or more</strong> since your last request.',
    '<strong>Direct:</strong> no winning-day rule. Hit the withdrawal profit target (' + range(al.dir.goal1) + ' first, then ' + range(al.dir.goal2) + ') and stay under 20% consistency.',
    '<strong>Minimums:</strong> ' + al.zero.min + ' Zero · ' + al.std.min + ' Standard · ' + al.adv.min + ' Advanced · ' + al.dir.min + ' Direct. <strong>Caps per request:</strong> ' + range(al.zero.cap) + ' Zero · ' + range(al.std.cap) + ' Standard · ' + al.adv.cap + ' Advanced · ' + range(al.dir.cap) + ' Direct.',
    '<strong>Timing:</strong> Alpha says approved requests are paid in five business days or less (its homepage, ' + VERIFIED + ').',
    '<strong>Qualified consistency:</strong> 40% on Zero and Standard (none on Standard with Alpha’s add-on), none on Advanced, 20% on Direct. Going over pauses payouts; it does not breach the account.',
    '<strong>Limited releases</strong> (open on ' + VERIFIED + '): <strong>OPS 003 Static</strong> pays after 5 winning days of $100+ with no consistency rule, and <strong>OPS 002 Alpha Daily</strong> pays daily above a ' + al.ops2.buffer + ' buffer, up to ' + al.ops2.cap + ' a request.',
  ],
  sections: () => [
    { id: 'at-a-glance', label: 'At a glance', html:
      '<h2 id="at-a-glance">Alpha Futures payout rules at a glance</h2>' +
      table(['Plan', 'Min request', 'Cap per request', 'Before each request', 'Qualified consistency', 'Qualified DLL'], [
        ['<a href="#zero-plan">Zero</a> (' + al.zero.sizes.join(' / ') + ')', al.zero.min, '50% of profit, up to ' + range(al.zero.cap), '5 winning days of $200+', '40%', range(al.zero.dll)],
        ['<a href="#standard-plan">Standard</a> (' + al.std.sizes.join(' / ') + ')', al.std.min, '50% of profit, up to ' + range(al.std.cap), '5 winning days of $200+', '40% (none with the add-on)', range(al.std.dll)],
        ['<a href="#advanced-plan">Advanced</a> (' + al.adv.sizes.join(' / ') + ')', al.adv.min, '50% of profit, up to ' + al.adv.cap, '5 winning days of $200+', 'None', 'None'],
        ['<a href="#direct-plan">Direct</a> (' + al.dir.sizes.join(' / ') + ')', al.dir.min, range(al.dir.cap), 'Withdrawal profit target', '20%', range(al.dir.dll)],
        ['<a href="#ops">OPS 003 Static</a> (' + al.ops3.sizes.join(' / ') + ', limited)', al.ops3.min, '50% of profit, up to ' + range(al.ops3.cap), '5 winning days of $100+', 'None', 'None'],
        ['<a href="#ops">OPS 002 Alpha Daily</a> (50K, limited)', al.ops2.min, al.ops2.cap, 'Daily, above a ' + al.ops2.buffer + ' buffer, with ' + al.ops2.between + ' net profit between requests', 'None', 'None'],
      ], 'All plans: 90% split from payout 1 · up to 4 withdrawals a month on the core plans · paid by ' + VF.alpha.methods + '. Source: help.alpha-futures.com and alpha-futures.com, read ' + VERIFIED + '.', 'fs-glance') +
      P('Alpha calls a funded account a <strong>qualified account</strong>. Alpha’s homepage shows ' + esc(al.total) + ' in approved payouts (firm-published, ' + VERIFIED + '). For the plans themselves, prices and platforms, see our ' + L('/firms/alpha-futures', 'Alpha Futures review') + '.') },

    { id: 'zero-plan', label: 'Zero', html:
      '<h2 id="zero-plan">Alpha Futures Zero plan payout rules</h2>' +
      P('Zero has Alpha’s lowest monthly entry price (' + al.zero.price[0] + ' a month list, for ' + al.zero.sizes[0] + (zeroDearer.length ? '; at ' + zeroDearer.join(' and ') + ' Standard lists for less' : '') + ') and a one-day pass: the minimum is 1 trading day and there is no evaluation consistency rule. Once qualified, a 40% rule applies, plus a daily loss guard unless you buy Alpha’s No-DLL add-on.') +
      sizeTable('zero', al.zero.sizes, 'Zero', [
        ['Monthly price (list)', al.zero.price],
        ['Evaluation profit target', al.zero.target],
        ['Max loss limit (end-of-day)', al.zero.mll],
        ['Daily loss guard (default, eval and qualified)', al.zero.dll],
        ['No-DLL add-on (removes the guard at both stages)', al.zero.noDll.map((x) => '+' + x)],
        ['Minimum request', al.zero.min + ' at every size'],
        ['Max per request (50% of profit, capped at)', al.zero.cap],
        ['Before each request', '5 winning days of $200+ since your last request (not necessarily consecutive)'],
        ['Consistency', 'None in the evaluation · 40% qualified'],
        ['Max position size', esc(al.zero.maxSize)],
        ['Evaluation reset', al.zero.evalReset],
        ['Qualified reset', al.zero.qualReset],
      ], 'Monthly subscription stops when you pass; activation is $0. The No-DLL add-on is for new Zero purchases, isn’t discounted by codes and adds the same amount to the evaluation reset. Qualified 50K and 100K accounts scale up with profit (25K doesn’t). A qualified reset can be used twice per account, only before your first payout request and within 7 days of the breach.') },

    { id: 'standard-plan', label: 'Standard', html:
      '<h2 id="standard-plan">Alpha Futures Standard plan payout rules</h2>' +
      P('Standard is the middle plan: bigger caps than Zero, a two-day minimum in the evaluation and, by default, a consistency rule at both stages (50% in the evaluation, 40% once qualified).') +
      sizeTable('standard', al.std.sizes, 'Standard', [
        ['Monthly price (list)', al.std.price],
        ['No-consistency add-on (qualified stage)', al.std.addOn.map((x) => '+' + x)],
        ['Evaluation profit target', al.std.target],
        ['Max loss limit (end-of-day)', al.std.mll],
        ['Daily loss limit, qualified (none in the evaluation)', al.std.dll],
        ['Minimum request', al.std.min + ' at every size'],
        ['Max per request (50% of profit, capped at)', al.std.cap],
        ['Before each request', '5 winning days of $200+ since your last request'],
        ['Consistency', '50% in the evaluation (2 minimum days) · 40% qualified, or none with the add-on'],
        ['Max position size', esc(al.std.maxSize)],
        ['Evaluation reset', al.std.evalReset],
        ['Qualified reset', al.std.qualReset],
      ], 'Alpha raised Standard’s 50K and 100K prices on Dec 18-19, 2026. The add-on (first seen on Alpha’s pricing cards on Nov 30, 2026) bills monthly with the subscription, isn’t discounted by codes and adds the same amount to the evaluation reset; Alpha’s help center doesn’t describe it yet. Evaluation resets are Alpha’s checkout figures; its help center lists a lower 100K reset. Qualified Standard accounts scale up with profit. Max qualified accounts: 5 (3 if you bought Standard before Jul 27, 2026).') },

    { id: 'advanced-plan', label: 'Advanced', html:
      '<h2 id="advanced-plan">Alpha Futures Advanced plan payout rules</h2>' +
      P('Advanced is the premium plan: no daily loss limit at any stage, no consistency rule once qualified, no news restrictions and up to ' + al.adv.cap + ' per request at every size.') +
      sizeTable('advanced', al.adv.sizes, 'Advanced', [
        ['Monthly price (list)', al.adv.price],
        ['Evaluation profit target', al.adv.target],
        ['Max loss limit (end-of-day)', al.adv.mll],
        ['Daily loss limit', 'None, in the evaluation or qualified'],
        ['Minimum request', al.adv.min + ' at every size'],
        ['Max per request', '50% of profit, up to ' + al.adv.cap + ' at every size'],
        ['Before each request', '5 winning days of $200+ since your last request'],
        ['Consistency', '40% in the evaluation (3 minimum days) · none qualified'],
        ['Evaluation reset', al.adv.evalReset],
        ['Qualified reset', 'Not offered'],
      ], 'No scaling plan: full contract limits from day 1. Activation is $0 on Advanced accounts bought after Jul 8, 2026. Holding any active Advanced qualified account caps your total at 3 qualified accounts.') },

    { id: 'direct-plan', label: 'Direct', html:
      '<h2 id="direct-plan">Alpha Futures Direct plan payout rules</h2>' +
      P('Direct is a one-time, straight-to-funded account. There is no evaluation and no winning-day rule; instead, each withdrawal needs a profit target since the last one, plus a 20% consistency rule.') +
      sizeTable('direct', al.dir.sizes, 'Direct', [
        ['One-time price (list)', al.dir.price],
        ['Max loss limit (end-of-day)', al.dir.mll],
        ['Daily loss limit', al.dir.dll],
        ['Profit target: first withdrawal', al.dir.goal1],
        ['Profit target: each later withdrawal', al.dir.goal2],
        ['Minimum request', al.dir.min + ' at every size'],
        ['Cap per request', al.dir.cap],
        ['Consistency', '20%'],
        ['Max position size', esc(al.dir.maxSize)],
      ], 'Every Alpha source now gives the 50K cap as ' + al.dir.cap[1] + '. No scaling plan. Max 5 Direct accounts. Alpha’s T&amp;C and checkout data list 5 minimum trading days for a Direct account, while its help center and product page mention only the profit target and 20% rule; check your dashboard.') },

    { id: 'ops', label: 'Limited OPS releases', html:
      '<h2 id="ops">Alpha OPS limited releases: OPS 003 Static and OPS 002 Alpha Daily</h2>' +
      P('Alpha sells some accounts as limited “Alpha OPS” releases with their own rules. Two were open when we checked on ' + VERIFIED + ' (OPS 003 launched ' + esc(launched(al.ops3.status, 'OPS 003')) + ', OPS 002 ' + esc(launched(al.ops2.status, 'OPS 002')) + '). Both are one-time payments, and either can close without notice, so check that it is still on sale.') +
      sizeTable('ops3', al.ops3.sizes, 'OPS 003 Static', [
        ['One-time price (list)', al.ops3.price],
        ['Evaluation profit target', al.ops3.target],
        ['Max loss limit (static)', al.ops3.mll.map((m) => m + ', fixed')],
        ['Daily loss guard', 'None'],
        ['Minimum request', al.ops3.min + ' at every size'],
        ['Max per request (50% of profit, capped at)', al.ops3.cap],
        ['Before each request', esc(al.ops3.cadence)],
        ['Consistency', 'None, in the evaluation or qualified'],
        ['Max position size', esc(al.ops3.maxSize)],
        ['Reset', 'None (buy a new account)'],
      ], 'The static max loss is a fixed floor at both stages: it never trails. No news restrictions and no scaling plan; up to 5 accounts. Alpha’s plan data lists a 1-day minimum. Source: alpha-futures.com, read ' + VERIFIED + '.') +
      table(['OPS 002 Alpha Daily (50K)', 'Rule'], [
        ['One-time price (list)', al.ops2.price],
        ['Evaluation profit target', al.ops2.target],
        ['Max loss limit (end-of-day, both stages)', al.ops2.mll],
        ['Daily loss guard', 'None, in the evaluation or qualified'],
        ['Minimum days', esc(al.ops2.days)],
        ['Consistency', esc(al.ops2.consistency)],
        ['Payouts', 'Daily, from profit above a ' + al.ops2.buffer + ' buffer, with ' + al.ops2.between + ' of net profit between requests'],
        ['Minimum / maximum request', al.ops2.min + ' / ' + al.ops2.cap],
        ['Going live', esc(al.ops2.live)],
        ['Max position size and accounts', esc(al.ops2.maxSize) + ' · up to 3 accounts'],
        ['Evaluation reset', al.ops2.reset + ' (Alpha’s help center)'],
      ], 'No news restrictions. Source: alpha-futures.com and Alpha’s help center, read ' + VERIFIED + '.') },

    { id: 'winning-days', label: 'Worked example', html:
      '<h2 id="winning-days">How the 5-winning-day counter and the 50% limit work</h2>' +
      P('On Zero, Standard and Advanced, two things decide each request: the winning-day counter and the 50%-of-profit limit. A “winning day” only counts if it makes $200 or more.') +
      callout('tip', 'Worked example · first withdrawal on a 50K Zero',
        table(['Day', 'P&amp;L', 'Counts?'], [['1', '+$350', 'Yes (1)'], ['2', '−$120', 'No'], ['3', '+$210', 'Yes (2)'], ['4', '+$180', 'No, under $200'], ['5', '+$500', 'Yes (3)'], ['6', '+$260', 'Yes (4)'], ['7', '+$220', 'Yes (5)']], null, 'fs-mini') +
        '<p>Five winning days of $200+ by day 7, and net profit is <strong>$1,600</strong>. The largest day ($500) is 31% of that, under the 40% qualified rule.</p>' +
        '<p>50% of $1,600 is <strong>$800</strong>: under the 50K cap of ' + al.zero.cap[1] + ' and over the ' + al.zero.min + ' minimum. Alpha takes $800 off the account and you receive 90%, $720. The max loss limit does <strong>not</strong> reset when you withdraw, so the $800 comes out of your cushion above the floor. Then the counter starts again from zero. (Our arithmetic from Alpha’s rules.)</p>') },

    { id: 'consistency', label: 'Consistency', html:
      '<h2 id="consistency">Alpha’s consistency rule on qualified accounts</h2>' +
      P('On a qualified account, your largest day must be below 40% (20% on Direct) of your net profit since the last request. The count resets every time you request. If you go over, Alpha pauses payouts until more profit brings the ratio back down. It does not breach the account.') +
      table(['Plan', 'Evaluation', 'Qualified'], [['Zero', 'None (1-day pass)', '40%'], ['Standard', '50%', '40% (none with the add-on)'], ['Advanced', '40%', 'None'], ['Direct', 'No evaluation', '20%']]) +
      P('How these rules compare with other firms: ' + L('/blog/prop-firm-consistency-rules', 'prop firm consistency rules explained') + (exists('/tools/prop-firm-consistency-calculator') ? ' · ' + L('/tools/prop-firm-consistency-calculator', 'consistency calculator') : '') + '.') },

    { id: 'payout-time', label: 'How long payouts take', html:
      '<h2 id="payout-time">How long Alpha payouts take (and what happened in July 2026)</h2>' +
      UL([
        '<strong>Alpha’s stated timing:</strong> “Approved requests are paid in five business days or less” (alpha-futures.com, ' + VERIFIED + '). Alpha’s T&amp;C says within 3 business days, or up to 14 when extra verification is needed. Same-day payouts are a target Alpha named in September, not a current promise.',
        '<strong>July 2026:</strong> Alpha’s platform partner ended their relationship. Per Alpha’s Jul 15 post, it refunded every active Premium account and paid approved Premium payouts in batches, the first 10% on Jul 15.',
        '<strong>September 2026:</strong> Alpha’s Sep 15 update said the remaining Premium queue would be cleared “throughout October” and that regular payouts are paid within five business days of approval. We couldn’t confirm that the Premium queue is fully cleared.',
        '<strong>Methods:</strong> ' + VF.alpha.methods + '.',
      ]) +
      P('More on payout reliability across firms: ' + L('/blog/do-prop-firms-actually-pay', 'do prop firms actually pay') + '.') },

    { id: 'which-plan', label: 'Which plan', html:
      '<h2 id="which-plan">Zero vs Standard vs Advanced vs Direct: which Alpha plan is best?</h2>' +
      cards([
        { tag: 'Lowest entry · 1-day pass', title: 'Zero', good: 'the lowest monthly entry price (' + al.zero.price[0] + ' a month list, for ' + al.zero.sizes[0] + ') and passing in a single day.', watch: 'a daily loss guard at both stages unless you pay for the No-DLL add-on (' + al.zero.noDll.map((x) => '+' + x).join(' / ') + '), the smallest caps (' + range(al.zero.cap) + ') and sizes only up to ' + al.zero.sizes[al.zero.sizes.length - 1] + '.' },
        { tag: 'Bigger caps', title: 'Standard', good: 'caps of ' + range(al.std.cap) + ' per request with no evaluation DLL, and an add-on that removes the qualified consistency rule.', watch: 'consistency at both stages by default (50% then 40%) and a qualified DLL.' },
        { tag: 'Fewest rules', title: 'Advanced', good: 'no DLL ever, no qualified consistency, no news restrictions and ' + al.adv.cap + ' per request.', watch: 'the highest monthly price (' + range(al.adv.price) + ' list), a ' + al.adv.min + ' minimum, 40% evaluation consistency and a 3-account limit.' },
        { tag: 'No evaluation', title: 'Direct', good: 'skipping the evaluation for a one-time ' + range(al.dir.price) + ' list.', watch: 'a profit target before every withdrawal and a 20% consistency rule.' },
      ]) +
      P('The <strong>Zero vs Advanced</strong> question comes down to rules versus price: Advanced removes the DLL and the qualified consistency rule, and lets you trade news, for ' + fmt(num(al.adv.price[0]) - num(al.zero.price[1])) + ' more a month at 50K (' + al.adv.price[0] + ' vs ' + al.zero.price[1] + ' list). While they are open, the limited OPS releases add two different shapes: a small static-drawdown account (OPS 003) and a daily-payout 50K (OPS 002).') },

    { id: 'other-rules', label: 'News & other rules', html:
      '<h2 id="other-rules">News, resets and other rules that affect payouts</h2>' +
      UL([
        '<strong>News:</strong> no restrictions on any evaluation or on Advanced qualified accounts. On Zero, Standard and Direct qualified accounts you may hold positions through news, but no orders may execute within 2 minutes either side of a red-folder event. Profit from a trade inside that window is voided and that payout is denied; repeat violations breach the account. See ' + L('/blog/prop-firm-news-trading-rules', 'news trading rules') + '.',
        '<strong>Daily loss guard:</strong> a soft lock. Positions are flattened and the account is locked until the next session (6 PM ET); the account doesn’t fail.',
        '<strong>Drawdown:</strong> the max loss limit trails the end-of-day balance high and stops at the starting balance, and it doesn’t reset after a withdrawal.',
        '<strong>Session:</strong> all trades must be closed before 4:20 PM ET; Alpha closes open positions itself, so there are no overnight holds.',
        '<strong>Prohibited:</strong> AI, bots and full automation, HFT over 100 trades a day, tick scalping, hedging, VPNs, “all or nothing” max-size trading that uses the daily loss guard as a stop, order-book spamming, account rolling or stacking, several limit orders at the same price, exploiting no-slippage or gapped fills, and group trading (including shared devices). You must trade at least once every 10 trading days.',
        '<strong>Qualified resets</strong> (Zero ' + range(al.zero.qualReset) + ', Standard ' + range(al.std.qualReset) + ') can be used twice per account, only before your first payout request and within 7 days of the breach. Advanced has no qualified reset.',
        '<strong>Max qualified accounts:</strong> Zero 5 · Standard 5 (3 if bought before Jul 27, 2026) · Direct 5 · Advanced 3 · OPS 003 5 · OPS 002 3, and Alpha’s T&amp;C caps every user at 5 in total (Alpha’s pages disagree on some details). One individual per household.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Other firms: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
        '<strong>Copy trading</strong> across accounts in your own name is allowed, and through Alpha’s Tradecopia integration (December 2026) an Alpha account can lead or follow your accounts at other prop firms, at your own risk. Group and reverse trading are not allowed.',
        '<strong>Billing:</strong> monthly evaluations paid in crypto don’t rebill automatically; you pay each month from the dashboard.',
      ]) },

    { id: 'how-to-request', label: 'How to request', html:
      '<h2 id="how-to-request">How to request an Alpha Futures payout</h2>' +
      steps([
        '<strong>Check the trigger.</strong> Zero, Standard, Advanced: 5 winning days of $200+ since your last request. Direct: the withdrawal profit target since your last request.',
        '<strong>Check consistency.</strong> Largest day below 40% (Direct 20%) of net profit since the last request. Advanced qualified accounts, and Standard with the add-on, have no rule.',
        '<strong>Size the request.</strong> At least the plan minimum and no more than the cap; on Zero, Standard and Advanced, no more than 50% of profit.',
        '<strong>Submit it.</strong> You can request up to 4 times a month, on any day. You receive 90% of the amount, paid by ' + VF.alpha.methods + ', and Alpha says approved requests are paid within five business days.',
      ]) },

    { id: 'denied', label: 'Why payouts get held', html:
      '<h2 id="denied">Why Alpha Futures payouts get held or denied</h2>' +
      UL([
        '<strong>Winning days under $200</strong> don’t count toward the five. A +$180 day is a winning day, but not a qualifying one.',
        '<strong>Largest day too big:</strong> 40% or more (20% on Direct) of net profit since your last request pauses payouts.',
        '<strong>Amount outside the limits:</strong> under the minimum, over the cap or over 50% of profit.',
        '<strong>Fifth request in a month:</strong> the limit is 4 withdrawals a month.',
        '<strong>News orders</strong> within 2 minutes of a red-folder event on a qualified Zero, Standard or Direct account: the trade’s profit is voided and that payout is denied.',
        '<strong>Account rules:</strong> more than the account limit, a second person in the household, automation, or group and reverse trading.',
      ]) +
      P('More on how prop firm payouts work across firms: ' + L('/blog/how-prop-firm-payouts-work', 'how prop firm payouts work') + '.') },

    { id: 'live', label: 'Going live', html:
      '<h2 id="live">Alpha’s live stage: Live Program and Alpha Prime</h2>' +
      P('Alpha can move you live after 5 payouts on one qualified account, a large lifetime total or outstanding performance. When you are called live, all your qualified accounts close and live accounts start at a $0 balance with a $1,000–$4,500 end-of-day drawdown. You then choose:') +
      UL([
        '<strong>Live Program:</strong> 80% split and daily uncapped withdrawals. Choosing it gives up your qualified sim profits and the Prime bonus.',
        '<strong>Alpha Prime:</strong> a 60% split plus a conditional monthly bonus for 12 months, built from 50% of your qualified sim profit (up to $75,000). A month’s bonus unlocks only if you withdraw at least your starting drawdown balance that month. It is not a salary.',
        '<strong>Declining live:</strong> a final payout of 50% of the eligible live drawdown balance and a cooldown of at least 3 months.',
      ]) +
      cta('alpha-futures', 'Code CHAMP takes 40–50% off at Alpha, depending on the plan (Alpha’s own checkout price quote, Dec 29, 2026). ' + (exists('/firms/alpha-futures/promo-code') ? L('/firms/alpha-futures/promo-code', 'Prices by plan') + '.' : 'Confirm the total before you pay.')) },
  ],
  faq: () => [
    { q: 'What are Alpha Futures’ payout rules?', a: 'All plans pay 90% from the first payout, up to 4 withdrawals a month. Zero, Standard and Advanced let you withdraw up to 50% of profit after 5 winning days of $200+ since your last request. Direct uses a withdrawal profit target plus a 20% consistency rule instead. Minimums run from ' + al.zero.min + ' (Zero) to ' + al.adv.min + ' (Advanced). The limited OPS 003 Static and OPS 002 Alpha Daily releases have their own rules.' },
    { q: 'Does Alpha Futures have daily payouts?', a: 'Only on OPS 002 Alpha Daily, a limited 50K release that was open on ' + VERIFIED + ': once qualified you can request daily from profit above a ' + al.ops2.buffer + ' buffer, with ' + al.ops2.between + ' of net profit between requests, a ' + al.ops2.min + ' minimum and up to ' + al.ops2.cap + ' a request. The core plans pay up to 4 times a month.' },
    { q: 'How long do Alpha Futures payouts take?', a: 'Alpha says approved requests are paid in five business days or less (alpha-futures.com, ' + VERIFIED + '). Its T&C says within 3 business days, or up to 14 with extra verification. Payouts go by ACH, wire/SWIFT, Wise or Rise.' },
    { q: 'What are the Alpha Futures Zero plan payout rules?', a: 'After 5 winning days of $200+ you can withdraw up to 50% of profit, capped at ' + al.zero.cap.join(' / ') + ' for ' + al.zero.sizes.join(' / ') + ', with a ' + al.zero.min + ' minimum. Qualified Zero accounts have a 40% consistency rule and a daily loss guard of ' + al.zero.dll.join(' / ') + ' (an optional add-on removes it).' },
    { q: 'What are the Alpha Futures Standard plan payout rules?', a: 'The same 5-winning-day and 50%-of-profit rules, with caps of ' + al.std.cap.join(' / ') + ' for ' + al.std.sizes.join(' / ') + ' and a ' + al.std.min + ' minimum. Standard has 40% consistency once qualified (50% in the evaluation), or none with Alpha’s monthly no-consistency add-on, and a qualified DLL of ' + al.std.dll.join(' / ') + '.' },
    { q: 'What are the Alpha Futures Advanced plan payout rules?', a: 'After 5 winning days of $200+ you can withdraw up to 50% of profit, up to ' + al.adv.cap + ' per request at every size, with a ' + al.adv.min + ' minimum. Qualified Advanced accounts have no consistency rule, no daily loss limit and no news restrictions.' },
    { q: 'What is the Alpha Futures max payout?', a: 'Per request: Zero ' + al.zero.cap.join(' / ') + ', Standard ' + al.std.cap.join(' / ') + ', Advanced ' + al.adv.cap + ' at every size, Direct ' + al.dir.cap.join(' / ') + '. Zero, Standard and Advanced are also limited to 50% of profit per request.' },
    { q: 'What is the Alpha Futures minimum payout?', a: al.zero.min + ' on Zero, ' + al.std.min + ' on Standard, ' + al.adv.min + ' on Advanced and ' + al.dir.min + ' on Direct.' },
    { q: 'How often can you withdraw from Alpha Futures?', a: 'Up to 4 times a month, with no assigned payout dates. Each request on Zero, Standard or Advanced needs 5 new winning days of $200+; on Direct it needs a new withdrawal profit target.' },
    { q: 'Does the drawdown reset after an Alpha Futures payout?', a: 'No. Alpha’s max loss limit does not reset when you withdraw, so the amount you take out comes straight off your cushion above the floor. The limit trails your end-of-day high and stops at the starting balance.' },
    { q: 'Does Alpha Futures have a consistency rule?', a: 'Yes, on most plans. Qualified accounts: 40% on Zero and Standard (none on Standard with the add-on), 20% on Direct, none on Advanced. Evaluations: 50% on Standard, 40% on Advanced, none on Zero. Going over pauses payouts but does not breach the account.' },
    { q: 'Which Alpha Futures plan is best?', a: 'Zero for the lowest monthly entry price (' + al.zero.price[0] + ' a month for ' + al.zero.sizes[0] + '; the limited OPS 003 Static ' + al.ops3.sizes[0] + ' is ' + al.ops3.price[0] + ' one-time) and a 1-day pass, Standard for bigger caps, Advanced for the fewest rules (no DLL, no qualified consistency, no news restrictions, ' + al.adv.cap + ' per request) and Direct to skip the evaluation entirely.' },
    { q: 'What happened to Alpha Futures Premium?', a: 'After its platform partner ended their relationship in July 2026, Alpha refunded every active Premium account and paid approved Premium payouts in batches, the first 10% on Jul 15. On Sep 15 it said the remaining queue would be cleared throughout October; we couldn’t confirm it is fully cleared. The current plans are Zero, Standard, Advanced and Direct, plus the limited OPS 003 Static and OPS 002 Alpha Daily releases while they stay open.' },
    { q: 'How many Alpha Futures accounts can you have?', a: 'Qualified accounts: Zero 5, Standard 5 (3 if bought before Jul 27, 2026), Direct 5, Advanced 3, OPS 003 5 and OPS 002 3, and Alpha’s T&C caps every user at 5 in total. Holding any active Advanced qualified account caps you at 3. One individual per household.' },
  ],
  related: () => [['/firms/alpha-futures', 'Alpha Futures review'], ['/firms/alpha-futures/promo-code', 'Alpha Futures promo code'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm'], ['/best/best-prop-firms-fast-payouts', 'Fastest payout prop firms'], ['/best/best-prop-firms-no-daily-loss-limit', 'Firms with no daily loss limit']],
},

/* ---------------------------------------------------------------- Apex payout rules (P0) */
{
  url: '/firms/apex-trader/payout-rules', firm: 'apex-trader', wave: 1, crumb: 'Payout rules', checked: '2026-12-29',
  title: 'Apex Payout Rules (2026): Caps, 50% Rule & Safety Net',
  metaDesc: 'Apex payout rules checked Dec 29, 2026: 5 qualifying days, the 50% rule, $500 minimum, safety net and every payout cap 1-6 by size, Intraday and EOD.',
  h1: 'Apex Trader Funding Payout Rules (2026): Caps, the 50% Rule &amp; the Safety Net',
  eyebrow: 'Apex Trader Funding · Payout rules',
  dek: 'Apex funded accounts (PAs) keep 100% of approved payouts, but each payout has to clear five qualifying days, a 50% consistency rule and a safety net, and each one is capped. Here is how the rules work at every size, read from Apex’s help center.',
  topNote: () => 'Not funded yet? Code CHAMP takes 90% off Apex evaluations (confirmed by our team at Apex’s checkout on Oct 27, 2026). Every price by size: ' + L('/firms/apex-trader/promo-code', 'Apex coupon code') + '.',
  answer: () => [
    '<strong>Split:</strong> funded PAs keep <strong>' + (/100%/.test(ap.split) ? '100%' : esc(ap.split)) + '</strong> of approved payouts (no profit split).',
    '<strong>Before each payout:</strong> 5 qualifying trading days (not necessarily consecutive) at a minimum daily profit of ' + range(VF.apex.minDaily.intraday) + ' (Intraday) or ' + range(VF.apex.minDaily.eod) + ' (EOD).',
    '<strong>50% consistency:</strong> no single day may be 50% or more of the profit since your last payout. Going over isn’t a breach; the payout just waits.',
    '<strong>Safety net:</strong> only profit above the drawdown + $100 can be withdrawn, for the life of the PA, and the minimum request is ' + ap.min + '.',
    '<strong>Caps:</strong> from ' + range(ap.cap1) + ' on payout 1 to ' + range(ap.cap6) + ' on payout 6 (25K–150K). A PA closes after its 6th payout.',
    '<strong>Timing:</strong> Apex says payouts are reviewed within ' + VF.apex.timeline.review + ' and most arrive within ' + VF.apex.timeline.total + ' in total.',
  ],
  sections: () => [
    { id: 'at-a-glance', label: 'At a glance', html:
      '<h2 id="at-a-glance">Apex payout rules at a glance</h2>' +
      table(['Rule', 'Intraday Trail PA', 'EOD Trail PA'], [
        ['Payout split', '100%, no split', '100%, no split'],
        ['How often', esc(ap.freq), esc(ap.freq)],
        ['Qualifying days per payout', '5 days of ' + range(VF.apex.minDaily.intraday) + '+', '5 days of ' + range(VF.apex.minDaily.eod) + '+'],
        ['Consistency', '50% (funded only)', '50% (funded only)'],
        ['Safety net', 'Drawdown + $100', 'Drawdown + $100'],
        ['Minimum request', ap.min, ap.min],
        ['Cap per payout', range(ap.cap1) + ' (1st) → ' + range(ap.cap6) + ' (6th)', range(ap.cap1) + ' (1st) → ' + range(ap.cap6) + ' (6th)'],
        ['Payouts per PA', '6, then the PA closes', '6, then the PA closes'],
        ['Daily loss limit on the PA', 'Tiered and soft, set from the prior close', 'Tiered and soft, set from the prior close'],
        ['Daily loss limit in the evaluation', 'None', range(ap.eodDll)],
      ], 'Source: Apex help center (payout, PA and scaling articles) and apextraderfunding.com, read ' + VERIFIED + '.', 'fs-glance') +
      P('Apex publishes ' + esc(ap.total) + ' paid to traders (its homepage counter, ' + VERIFIED + '). For prices, the evaluation rules and our take on the firm, see our ' + L('/firms/apex-trader', 'Apex Trader Funding review') + '.') },

    { id: 'qualifying-days', label: 'Qualifying days', html:
      '<h2 id="qualifying-days">Five qualifying days: the minimum daily profit by size</h2>' +
      P('Each payout needs five trading days that each clear a minimum profit. They don’t have to be consecutive; a day below the minimum simply doesn’t count toward the five.') +
      sizeTable('qualify', ap.sizes, 'PA type', [
        ['Intraday Trail', VF.apex.minDaily.intraday],
        ['EOD Trail', VF.apex.minDaily.eod],
      ], 'Source: Apex’s “EOD Payouts” and “Intraday Trailing Drawdown Payouts” help articles, read ' + VERIFIED + '.') },

    { id: 'safety-net', label: 'Safety net', html:
      '<h2 id="safety-net">The safety net: how much profit you need first</h2>' +
      P('Apex only lets you withdraw profit above the safety net, which is your drawdown plus $100, for as long as the PA is open. So the profit you need before a request is the safety net plus the amount you want to take out.') +
      sizeTable('net', ap.sizes, 'Account', [
        ['Max drawdown', ap.dd],
        ['Safety net (drawdown + $100)', ap.safety],
        ['Profit needed to withdraw the ' + ap.min + ' minimum', ap.safety.map((s) => fmt(num(s) + num(ap.min)))],
        ['Payout-1 cap', ap.cap1],
        ['Profit needed to withdraw the full payout-1 cap', ap.safety.map((s, i) => fmt(num(s) + num(ap.cap1[i])))],
      ], 'The two “profit needed” rows are our arithmetic from the safety-net rule. On a PA the trailing drawdown stops at the starting balance + $100.') +
      P('How the drawdown itself trails, and when it stops: ' + L('/blog/apex-drawdown-explained', 'Apex drawdown explained') + '.') },

    { id: 'cap-ladder', label: 'Cap ladder', html:
      '<h2 id="cap-ladder">Apex payout caps by payout number</h2>' +
      P('Each payout is capped, and the cap rises over a PA’s six payouts. Intraday and EOD PAs share the first and last caps but step up at slightly different points in between.') +
      H3('Intraday Trail PA', 'ladder-intraday') +
      sizeTable('intraday', ap.sizes, 'Payout', VF.apex.ladder.intraday.map((r, i) => ['Payout ' + (i + 1), r.map(fmt)])) +
      H3('EOD Trail PA', 'ladder-eod') +
      sizeTable('eod', ap.sizes, 'Payout', VF.apex.ladder.eod.map((r, i) => ['Payout ' + (i + 1), r.map(fmt)]),
        'Source: Apex help center, read ' + VERIFIED + '. After payout 6 the PA closes.') +
      H3('The most you can withdraw from one PA', 'max-per-pa') +
      sizeTable('maxpa', ap.sizes, 'Six payouts at the cap', [
        ['Intraday Trail PA', ap.maxPerPa.intraday],
        ['EOD Trail PA', ap.maxPerPa.eod],
      ], 'Our arithmetic: the six caps added up. Reaching it takes at least 30 qualifying days (6 payouts × 5 days).') +
      (exists('/blog/prop-firm-payout-caps') ? P('How Apex’s ladder compares with other firms: ' + L('/blog/prop-firm-payout-caps', 'prop firm payout caps at every futures firm') + '.') : '') },

    { id: 'consistency', label: '50% rule', html:
      '<h2 id="consistency">The Apex 50% consistency rule, with a worked example</h2>' +
      P('On a PA, no single trading day may be 50% or more of the profit made since your last approved payout. It applies only to funded accounts (there is no consistency rule in the evaluation), and going over is not a breach: you simply can’t request until the ratio drops.') +
      callout('tip', 'Worked example · first payout on a 50K Intraday PA',
        '<p>Five days of +$800, +$450, +$1,000, +$600 and +$750. Each clears the ' + VF.apex.minDaily.intraday[1] + ' minimum, so all five qualify. Profit is <strong>$3,600</strong> and the biggest day ($1,000) is 28% of it, under 50%.</p>' +
        '<p>The safety net on 50K is ' + ap.safety[1] + ', so ' + fmt(3600 - num(ap.safety[1])) + ' is withdrawable. That equals the payout-1 cap of ' + ap.cap1[1] + ', so you request ' + ap.cap1[1] + ' and keep all of it.</p>' +
        '<p>Same $3,600, different shape: +$1,800, +$300, +$500, +$400, +$600. The $1,800 day is exactly 50%, so the payout waits until total profit is above $3,600 with no new bigger day. (Our arithmetic from Apex’s rules.)</p>') +
      P('How Apex’s 50% compares with other firms: ' + L('/blog/prop-firm-consistency-rules', 'prop firm consistency rules explained') + (exists('/tools/prop-firm-consistency-calculator') ? ' · ' + L('/tools/prop-firm-consistency-calculator', 'consistency calculator') : '') + '.') },

    { id: 'pa-scaling', label: 'PA contracts & DLL', html:
      '<h2 id="pa-scaling">PA contract limits and the tiered daily loss limit</h2>' +
      P('A funded PA doesn’t start at full size. Apex sets your contract limit and your daily loss limit each day from the PA’s profit at the prior close (4:59 PM ET), and the tiers are the same for Intraday and EOD PAs. The DLL is soft: hitting it liquidates and pauses you for the day; it doesn’t fail the account.') +
      table(['Size', 'Profit at the prior close', 'Max contracts', 'Daily loss limit'], ap.sizes.map((z) => VF.apex.paTiers[z].map((t, i) => [i === 0 ? z : '', t[0], t[1] + (t[1] === 1 ? ' mini' : ' minis'), fmt(t[2])])).flat(),
        'Source: Apex’s “Scaling Levels (PA) Explained” and “Daily Loss Limit Explained” help articles, read ' + VERIFIED + '. Micros count 10 to 1, and an order over the limit is rejected rather than counted as a violation.') +
      P('The fixed ' + range(ap.eodDll) + ' daily loss limit you may know from Apex applies only to EOD Trail evaluations; Intraday Trail evaluations have none.') },

    { id: 'intraday-vs-eod', label: 'Intraday vs EOD', html:
      '<h2 id="intraday-vs-eod">Intraday vs EOD PA: what changes for payouts</h2>' +
      UL([
        '<strong>Same:</strong> 100% split, ' + esc(ap.freq.toLowerCase()) + ', 5 qualifying days, 50% consistency, ' + ap.min + ' minimum, 6 payouts per PA, the same payout-1 and payout-6 caps and the same tiered PA daily loss limit.',
        '<strong>Different minimum daily profit:</strong> from 50K up, EOD days must clear more (' + VF.apex.minDaily.eod.slice(1).join(' / ') + ' vs ' + VF.apex.minDaily.intraday.slice(1).join(' / ') + ' on Intraday).',
        '<strong>Different middle of the ladder:</strong> payouts 2–5 step up at different points (tables above).',
        '<strong>Different drawdown:</strong> an Intraday PA trails your peak during the session; an EOD PA trails your end-of-day balance.',
      ]) },

    { id: 'timing', label: 'How long payouts take', html:
      '<h2 id="timing">How long Apex payouts take</h2>' +
      P('Apex’s published timeline: payouts are reviewed within ' + VF.apex.timeline.review + '; if approved, the money is sent within ' + VF.apex.timeline.sent + '; and most users are paid within ' + VF.apex.timeline.total + ' in total. Apex’s US and international payout-method articles, as captured on Dec 28, 2026 before its site went down for maintenance, describe ACH for US traders and Plane for international traders; confirm in your dashboard.') +
      P('Apex revised that help article on Dec 8, 2026, removed the text left over from its older program and kept the same figures. It is the only timeline Apex publishes. Checked ' + VERIFIED + '.') },

    { id: 'legacy', label: 'Legacy PAs', html:
      '<h2 id="legacy">Current PAs vs legacy PAs</h2>' +
      P('Apex sells its legacy accounts only during some promotional periods, as a monthly subscription in six sizes up to 300K. Its Legacy page listed them at $197–$847 a month with a $99 PA fee on Dec 17, 2026, and Legacy had left Apex’s homepage product picker by Dec 24, 2026. Legacy PAs follow a different payout rule set:') +
      table(['Rule', 'Current Intraday and EOD PAs', 'Legacy PAs'], [
        ['Split', '100%', '100% of the first $25K per account, then 90/10'],
        ['Consistency', '50%', '30% until the 6th payout'],
        ['Before each payout', '5 qualifying days at the minimum daily profit', '8 trading days, 5 of them at $50+ profit'],
        ['Safety net', 'Drawdown + $100, for the life of the PA', 'Drawdown + $100, first 3 payouts only'],
        ['Caps', range(ap.cap1) + ' (1st) → ' + range(ap.cap6) + ' (6th); the PA closes after payout 6', range(VF.apex.legacy.caps) + ' (' + range(VF.apex.legacy.sizes) + ') on the first 5 payouts, none from the 6th'],
      ], 'Source: Apex’s legacy-products page (Dec 17, 2026) and legacy PA payout articles, read ' + VERIFIED + '. Legacy PAs count toward the 20-PA limit.') },

    { id: 'how-to-request', label: 'How to request', html:
      '<h2 id="how-to-request">How to request an Apex payout</h2>' +
      steps([
        '<strong>Count five qualifying days</strong> since your last payout, each at or above the minimum for your size and PA type.',
        '<strong>Check the 50% rule:</strong> your best day must be under 50% of the profit since your last payout.',
        '<strong>Check the safety net:</strong> only profit above the drawdown + $100 is withdrawable.',
        '<strong>Pick the amount:</strong> at least ' + ap.min + ', and no more than the cap for this payout number. On Tradovate, request with no open positions.',
        '<strong>Submit it from your Apex dashboard.</strong> Remember the PA closes after its 6th payout.',
      ]) +
      cta('apex-trader', 'Not funded yet? Code CHAMP takes ' + ap.champ + '% off Apex evaluations (confirmed by our team at checkout on Oct 27, 2026). ' + (exists('/firms/apex-trader/promo-code') ? L('/firms/apex-trader/promo-code', 'See the price for your size') + '.' : 'Confirm the total before you pay.')) },

    { id: 'denied', label: 'Why payouts get held', html:
      '<h2 id="denied">Why Apex payouts get held or denied</h2>' +
      UL([
        '<strong>Fewer than five qualifying days:</strong> days under the minimum daily profit don’t count.',
        '<strong>One day is 50% or more</strong> of the profit since your last payout.',
        '<strong>Not enough above the safety net</strong> to cover the ' + ap.min + ' minimum.',
        '<strong>Asking for more than the cap</strong> for that payout number.',
        '<strong>Inactivity:</strong> a PA needs at least 2 trading days of $50+ net profit in every rolling 30 days. Apex sends notices on days 15 and 20; after that the PA is closed and its payout eligibility forfeited.',
        '<strong>Prohibited trading:</strong> automation or algorithms (copying your own trades across your own PAs is allowed), news-only or straddle strategies, hedging, trading without stop losses and using the trailing threshold as a stop. Positions must be flat by market close.',
        '<strong>Too many accounts:</strong> the limit is ' + VF.apex.maxPAs + ' active PAs across a household, companies and connections, every PA type combined. Evaluations are unlimited, but stockpiling discounted evaluations to cycle through is banned.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Other firms: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
      ]) +
      P('More context: ' + L('/blog/how-prop-firm-payouts-work', 'how prop firm payouts work') + ' and ' + L('/blog/do-prop-firms-actually-pay', 'do prop firms actually pay') + '.') },
  ],
  faq: () => [
    { q: 'What are Apex Trader Funding’s payout rules?', a: 'Funded PAs keep 100% of approved payouts, ' + ap.freq.toLowerCase() + '. Each payout needs 5 qualifying days, a best day under 50% of the profit since the last payout and profit above the safety net (drawdown + $100). The minimum is ' + ap.min + ', each payout is capped and a PA closes after 6 payouts.' },
    { q: 'What is the Apex 50% consistency rule?', a: 'On a funded PA, no single day may be 50% or more of the profit made since your last approved payout. It isn’t a breach; your payout waits until more profit brings the best day under 50%. There is no consistency rule in the Apex evaluation.' },
    { q: 'Is Apex’s consistency rule 30% or 50%?', a: '50% on current Intraday and EOD PAs. The 30% rule belongs to Apex’s legacy PAs, which Apex sells only during some promotional periods.' },
    { q: 'What are the Apex payout rules for a 50K account?', a: 'On a 50K PA: 5 qualifying days of ' + VF.apex.minDaily.intraday[1] + '+ (Intraday) or ' + VF.apex.minDaily.eod[1] + '+ (EOD), a safety net of ' + ap.safety[1] + ', a ' + ap.min + ' minimum and caps from ' + ap.cap1[1] + ' on payout 1 to ' + ap.cap6[1] + ' on payout 6.' },
    { q: 'What is the Apex payout cap?', a: 'Payout 1 is capped at ' + ap.cap1.join(' / ') + ' for 25K / 50K / 100K / 150K, rising to ' + ap.cap6.join(' / ') + ' by payout 6. Added up, one PA can pay at most ' + ap.maxPerPa.intraday.join(' / ') + ' (Intraday) or ' + ap.maxPerPa.eod.join(' / ') + ' (EOD), our arithmetic.' },
    { q: 'How many payouts can you take from an Apex PA?', a: 'Six. After the 6th payout the PA closes. You can hold up to ' + VF.apex.maxPAs + ' active PAs across a household.' },
    { q: 'Does the Apex safety net apply to every payout?', a: 'On current Intraday and EOD PAs, yes: the safety net (drawdown + $100) applies for the life of the PA. On legacy PAs it applies to the first 3 payouts only.' },
    { q: 'What is the Apex minimum payout?', a: ap.min + '. Only profit above the safety net (drawdown + $100) can be withdrawn.' },
    { q: 'Does an Apex PA have a daily loss limit?', a: 'Yes. Every funded PA, Intraday or EOD, uses a tiered soft daily loss limit set from the prior close: from ' + fmt(VF.apex.paTiers['50K'][0][2]) + ' up to ' + fmt(VF.apex.paTiers['50K'][VF.apex.paTiers['50K'].length - 1][2]) + ' on 50K as profit grows. The fixed ' + range(ap.eodDll) + ' limit applies only to EOD Trail evaluations.' },
    { q: 'How do you request a payout from Apex?', a: 'Once you have 5 qualifying days, a best day under 50% and profit above the safety net, request an amount between ' + ap.min + ' and your current cap from your Apex dashboard.' },
    { q: 'Does Apex take a profit split?', a: 'No. Current funded PAs keep 100% of approved payouts, and payouts are capped per request instead. Legacy PAs pay 100% of the first $25K per account, then 90/10.' },
    { q: 'How long do Apex payouts take?', a: 'Apex says payouts are reviewed within ' + VF.apex.timeline.review + ', sent within ' + VF.apex.timeline.sent + ' if approved, and that most users are paid within ' + VF.apex.timeline.total + ' in total (Apex help center, read ' + VERIFIED + '). Apex’s US and international payout-method articles, as captured on Dec 28, 2026 before its site went down for maintenance, describe ACH for US traders and Plane for international traders; confirm in your dashboard.' },
  ],
  related: () => [['/firms/apex-trader', 'Apex Trader Funding review'], ['/firms/apex-trader/promo-code', 'Apex coupon code'], ['/blog/apex-drawdown-explained', 'Apex drawdown explained'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm'], ['/tools/prop-firm-drawdown-calculator', 'Drawdown calculator']],
},

/* ---------------------------------------------------------------- Tradeify payout rules (P1) */
{
  url: '/firms/tradeify/payout-rules', firm: 'tradeify', wave: 2, crumb: 'Payout rules', checked: '2026-12-29',
  title: 'Tradeify Payout Rules 2026: Caps, Minimums & Timing',
  metaDesc: 'Tradeify payout rules for the Growth Gauntlet, Select Daily and Flex, Lightning, Miami V3 and the 300K: caps by size, minimums, buffers and consistency.',
  h1: 'Tradeify Payout Rules (2026): Growth Gauntlet, Select, Lightning &amp; Miami',
  eyebrow: 'Tradeify · Payout rules',
  dek: 'Tradeify sells five funded paths to new buyers, and each one pays out on a different trigger: a 3-day cycle, a daily buffer, winning days, a profit goal or a daily request. Here are the caps, minimums and rules for each path at every size, read from Tradeify’s help center and site.',
  topNote: () => 'Buying a Tradeify account? Code CHAMP takes 30% off every Tradeify plan (Tradeify’s own checkout price preview, Dec 29, 2026). Prices by plan: ' + L('/firms/tradeify/promo-code', 'Tradeify promo code') + '.',
  answer: () => [
    'Every sim-funded Growth Gauntlet, Select and Lightning account pays <strong>90/10</strong>; on Miami V3 you pick the split. All plans are one-time payments with no activation fee, and payouts go through Rise, usually within 24 hours of approval.',
    '<strong>Growth Gauntlet</strong> (launched Dec 20, 2026 in place of Growth): a payout every 3 days once funded, 40% funded consistency, flat caps of ' + range(tr.gaunt.cap) + ' (' + range(tr.gaunt.sizes) + ') and at most 5 payouts, then the account closes.',
    '<strong>Select Daily:</strong> request daily from profit above a buffer (' + range(tr.daily.buffer) + '), capped at ' + range(tr.daily.cap) + ' per payout, with no funded consistency rule.',
    '<strong>Select Flex:</strong> every 5 winning days, up to 50% of profit capped at ' + range(tr.flexp.cap) + ', with no daily loss limit (25K–150K) and no funded consistency rule.',
    '<strong>Lightning</strong> (instant funding): a payout profit goal plus 20% / 25% / 30% consistency, a ' + tr.lt.min + ' minimum, and caps of ' + range(tr.lt.cap1) + ' (payouts 1–3).',
    '<strong>Miami Plan V3:</strong> daily payouts with no consistency rule, minimums of ' + range(tr.miami.min) + ' (' + range(tr.miami.sizes) + '), and 10% of every payout set aside in a live fund.',
    '<strong>Select 300K</strong> is a permanent plan: Flex pays up to $10,000 per payout and Daily up to $4,000 a day.',
  ],
  sections: () => {
    const g4 = (a) => tr.sizes.map((z) => a[tr.gaunt.sizes.indexOf(z)]);
    return [
    { id: 'at-a-glance', label: 'At a glance', html:
      '<h2 id="at-a-glance">Tradeify payout rules at a glance</h2>' +
      table(['Path', 'When you can request', 'Cap per payout', 'Min', 'Funded consistency', 'Daily loss limit'], [
        ['<a href="#gauntlet">Growth Gauntlet</a>', 'Every 3 days, 5 payouts at most', range(tr.gaunt.cap) + ' (flat)', range(tr.gaunt.min), '40%', range(tr.gaunt.dll) + ' (soft)'],
        ['<a href="#select-daily">Select Daily</a>', 'Daily, above a buffer', range(tr.daily.cap), VF.tradeify.selectDaily.minReq, 'None', 'None in the evaluation · ' + range(tr.daily.dll) + ' funded'],
        ['<a href="#select-flex">Select Flex</a>', 'After 5 winning days', '50% of profit, up to ' + range(tr.flexp.cap), VF.tradeify.selectFlex.minReq, 'None', 'None (25K–150K)'],
        ['<a href="#lightning">Lightning</a>', 'Profit goal + consistency (marketed as 5-day payouts)', range(tr.lt.cap1) + ' → ' + range(tr.lt.cap2), tr.lt.min, '20% / 25% / 30%', 'None on 25K · ' + tr.lt.dll.slice(1).join(' / ')],
        ['<a href="#miami">Miami V3</a>', 'Daily', 'No per-payout cap stated', range(tr.miami.min), 'None', 'None or soft, chosen at purchase'],
      ], 'Ranges run ' + range(tr.gaunt.sizes) + ' on the Gauntlet, 25K → 150K on Select and Lightning and ' + range(tr.miami.sizes) + ' on Miami. Sim-funded Gauntlet, Select and Lightning: 90/10 split. Source: help.tradeify.co and tradeify.co, read ' + VERIFIED + '.', 'fs-glance') +
      P('Tradeify publishes ' + esc(tr.total) + ' in verified payouts (its homepage, ' + VERIFIED + '). For prices, platforms and our verdict on the firm, see our ' + L('/firms/tradeify', 'Tradeify review') + '.') },

    { id: 'gauntlet', label: 'Growth Gauntlet', html:
      '<h2 id="gauntlet">Tradeify Growth Gauntlet payout rules</h2>' +
      P('The Growth Gauntlet replaced the Growth evaluation on Dec 20, 2026. It is a one-time evaluation with no minimum days and no consistency rule while you are being evaluated, then a 40% rule once funded. A funded Gauntlet can request every 3 days, each payout has a flat cap, and the account closes after its 5th payout.') +
      sizeTable('gauntlet', tr.gaunt.sizes, 'Growth Gauntlet', [
        ['One-time price (list)', tr.gaunt.price],
        ['Five-pack bundle (list)', tr.gaunt.pack],
        ['Evaluation profit target', tr.gaunt.target],
        ['Max drawdown (end-of-day)', tr.gaunt.mll],
        ['Daily loss limit (soft)', tr.gaunt.dll],
        ['Cap per payout (flat)', tr.gaunt.cap],
        ['Minimum request', tr.gaunt.min],
        ['Payouts per account', '5, then the account closes'],
        ['Consistency', 'None in the evaluation · 40% funded'],
        ['Reset', 'None (buy a new account)'],
      ], 'The DLL pauses trading until 6 PM ET without failing the account; once funded it rises to the drawdown amount when you are up 6%. The funded drawdown locks at the starting balance + $100. ' + esc(tr.gaunt.accounts) + '. Platforms: ' + esc(tr.gaunt.platforms) + '. Source: Tradeify help center and tradeify.co, read ' + VERIFIED + '.') +
      P('Because the caps are flat and the account closes after 5 payouts, one Gauntlet can pay at most ' + tr.gaunt.cap.map((c) => fmt(num(c) * 5)).join(' / ') + ' (' + tr.gaunt.sizes.join(' / ') + ', before the 90/10 split; our arithmetic).') +
      P('<strong>Legacy Growth:</strong> existing Growth accounts keep their old rules: 5 profitable days of ' + range(tr.legacyDays) + '+ per payout, 35% funded consistency and caps rising from ' + range(VF.tradeify.legacyGrowth.caps[0]) + ' on payout 1 to ' + range(VF.tradeify.legacyGrowth.caps[1]) + ' from payout 4 (25K–150K).') },

    { id: 'select-eval', label: 'Select evaluation', html:
      '<h2 id="select-eval">Tradeify Select: the evaluation both paths share</h2>' +
      P('Select is one evaluation with two funded paths. You pick the evaluation consistency rule when you buy (30%, 40% or 50%), pass, then choose <strong>Daily</strong> (daily payouts, with a funded DLL) or <strong>Flex</strong> (5-winning-day payouts, no DLL on 25K–150K). The choice is permanent for that account.') +
      sizeTable('select', tr.sizes, 'Select evaluation', [
        ['One-time price, 40% (default)', tr.sel.price],
        ['One-time price, 30% option', tr.sel.price30],
        ['One-time price, 50% add-on', tr.sel.price50],
        ['Profit target', tr.sel.target],
        ['Max drawdown (end-of-day)', tr.sel.mll],
        ['Daily loss limit', 'None (25K–150K)'],
        ['Minimum days', '3 at 40% · 4 at 30% · 2 with the 50% add-on'],
        ['Reset fee: 40% / 30% / 50% (help center)', tr.sizes.map((z, i) => tr.sel.reset[i] + ' / ' + tr.sel.reset30[i] + ' / ' + tr.sel.reset50[i])],
      ], 'Neither funded Select path has a consistency rule. The 50% add-on lowers the Flex caps (below). Prices: Tradeify help center pricing reference and tradeify.co, read ' + VERIFIED + '. The reset fees are the help center’s; Tradeify’s homepage shows different reset figures, so check the price in your dashboard.') },

    { id: 'select-daily', label: 'Select Daily', html:
      '<h2 id="select-daily">Tradeify Select Daily payout rules</h2>' +
      P('Select Daily is Tradeify’s daily-payout Select account. You keep a buffer in the account and can request from the profit above it every day.') +
      sizeTable('daily', tr.sizes, 'Select Daily', [
        ['Funded max drawdown (end-of-day)', tr.daily.mll],
        ['Funded daily loss limit (soft)', tr.daily.dll],
        ['Buffer (profit to keep in the account)', tr.daily.buffer],
        ['Cap per payout (bought from Sep 1, 2026)', tr.daily.cap],
        ['Cap per payout (bought before Sep 1, 2026)', VF.tradeify.selectDaily.capsBefore],
        ['Also limited to', '2× the profit made since your last payout'],
        ['Minimum request', VF.tradeify.selectDaily.minReq + ' at every size'],
        ['Consistency', 'None when funded'],
      ], 'After the first payout, each cycle needs positive net profit, and only one request can be open at a time. ' + esc(tr.daily.scaling) + '. The Select Daily DLL doesn’t rise with profit. Source: Tradeify help center, read ' + VERIFIED + '.') },

    { id: 'select-flex', label: 'Select Flex', html:
      '<h2 id="select-flex">Tradeify Select Flex payout rules</h2>' +
      P('Select Flex has no daily loss limit on 25K–150K and no balance floor. Each payout waits for five winning days, and you can take up to half of your profit.') +
      sizeTable('flex', tr.sizes, 'Select Flex', [
        ['Funded max drawdown (end-of-day)', tr.flexp.mll],
        ['Daily loss limit', 'None'],
        ['Winning days needed (5, each at least)', VF.tradeify.selectFlex.dayMin],
        ['Max per request (50% of profit, capped at)', tr.flexp.cap],
        ['Cap with the 50% add-on', ['—'].concat(tr.flexp.cap50)],
        ['Minimum request', VF.tradeify.selectFlex.minReq + ' at every size'],
        ['Consistency', 'None when funded'],
      ], 'Caps apply to Flex accounts bought on or after Sep 1, 2026 (before: ' + VF.tradeify.selectFlex.capsBefore.join(' / ') + '). To take the full 50K cap of ' + tr.flexp.cap[1] + ' you need ' + fmt(num(tr.flexp.cap[1]) * 2) + ' of profit (our arithmetic). A breached 50K–150K Select account that never took a payout can be rebought within 30 days (Tradeify’s Funded Reset; price not published).') },

    { id: 'lightning', label: 'Lightning', html:
      '<h2 id="lightning">Tradeify Lightning funded payout rules</h2>' +
      P('Lightning is Tradeify’s instant-funding account: no evaluation. Tradeify markets it as “5 day payouts”, but its help center says there is no minimum day count: you can request from the dashboard once you meet the payout profit goal and the consistency rule.') +
      sizeTable('lightning', tr.sizes, 'Lightning', [
        ['One-time price (list)', tr.lt.price],
        ['Max drawdown (end-of-day)', tr.lt.mll],
        ['Daily loss limit (soft)', tr.lt.dll],
        ['Daily loss limit once up 6%', ['—'].concat(tr.lt.dll6)],
        ['Profit goal: payout 1', tr.lt.goal1],
        ['Profit goal: payouts 2 and later', tr.lt.goal2],
        ['Cap: payouts 1–3', tr.lt.cap1],
        ['Cap: payout 4 and later', tr.lt.cap2],
        ['Minimum request', tr.lt.min + ' at every size'],
        ['Consistency', '20% (payout 1) · 25% (payout 2) · 30% (payout 3+)'],
      ], 'The higher DLL applies from the next session once you are up 6%. 100K figures are for accounts bought from Nov 23, 2026; earlier 100K accounts keep ' + esc(tr.lt.old100) + '. Accounts bought before Sep 12, 2025 stay at 20% consistency. Lightning accounts can’t be reset.') +
      P('Two things to notice (our reading): on 25K the ' + tr.lt.min + ' minimum equals the ' + tr.lt.cap1[0] + ' cap, so every 25K payout is exactly ' + tr.lt.min + '. And payout 1 needs ' + tr.lt.goal1[1] + ' of profit on 50K to withdraw at most ' + tr.lt.cap1[1] + '.') },

    { id: 'miami', label: 'Miami V3', html:
      '<h2 id="miami">Tradeify Miami Plan V3 payout rules</h2>' +
      P('Miami Plan V3 launched on Dec 20, 2026 as a permanent plan (Tradeify flags it beta) in place of the limited Inter Miami drop. You lock in three choices when you buy: ' + esc(tr.miami.chosen.replace(/\s*\(locked once bought\)/, '')) + '.') +
      sizeTable('miami', tr.miami.sizes, 'Miami V3', [
        ['One-time price, soft DLL (default build)', tr.miami.soft],
        ['One-time price, no DLL', tr.miami.noDll],
        ['Max drawdown (static)', tr.miami.mll],
        ['Minimum request', tr.miami.min],
        ['Contracts', esc(tr.miami.contracts)],
        ['Payouts', 'Daily'],
        ['Consistency', 'None'],
      ], 'Default builds: 6% target and 80% split (7% target on 50K). Split: ' + esc(tr.miami.split) + '. Source: tradeify.co, read ' + VERIFIED + '.') +
      UL([
        '<strong>Going live:</strong> ' + esc(tr.miami.live) + '.',
        '<strong>Account caps:</strong> ' + esc(tr.miami.caps) + '.',
        '<strong>Platform:</strong> Tradovate only.',
      ]) },

    { id: 'select-300k', label: 'Select 300K', html:
      '<h2 id="select-300k">Tradeify Select 300K payout rules</h2>' +
      P('The Select 300K is a permanent plan. It lists at ' + tr.k3.price + ' with the default 40% consistency rule (' + tr.k3.price30 + ' with the 30% option, ' + tr.k3.price50 + ' with the 50% add-on; Tradeify’s help center still shows an older price), with a ' + tr.k3.target + ' target, ' + tr.k3.mll + ' end-of-day drawdown and a ' + tr.k3.dll + ' daily loss limit.') +
      UL([
        '<strong>Flex path:</strong> ' + esc(tr.k3.flex) + '.',
        '<strong>Daily path:</strong> ' + esc(tr.k3.daily) + '.',
        '<strong>Limits:</strong> ' + esc(tr.k3.limits) + '. Up to ' + esc(tr.k3.contracts) + ', and no resets.',
      ]) },

    { id: 'which-account', label: 'Which account', html:
      '<h2 id="which-account">Growth Gauntlet vs Select vs Lightning vs Miami: which Tradeify account?</h2>' +
      cards([
        { tag: 'Lowest entry price', title: 'Growth Gauntlet', good: 'the cheapest way in (' + tr.gaunt.price[0] + ' list for ' + tr.gaunt.sizes[0] + ') with no minimum days or evaluation consistency rule.', watch: 'flat caps (' + range(tr.gaunt.cap) + '), 40% funded consistency, no resets and a hard stop after 5 payouts.' },
        { tag: 'Daily payouts', title: 'Select Daily', good: 'withdrawing every day, with no funded consistency rule.', watch: 'a buffer to keep in the account, a funded DLL, and caps of ' + range(tr.daily.cap) + '.' },
        { tag: 'No DLL', title: 'Select Flex', good: 'no daily loss limit (25K–150K) and no funded consistency rule.', watch: '5 winning days per payout and at most 50% of profit per request.' },
        { tag: 'No evaluation', title: 'Lightning', good: 'skipping the evaluation (one-time ' + range(tr.lt.price) + ' list).', watch: 'a ' + tr.lt.min + ' minimum, big first-payout profit goals and 20–30% consistency.' },
        { tag: 'Daily, no consistency', title: 'Miami V3', good: 'daily payouts with no consistency rule and a static drawdown.', watch: 'micros only, a 70–90% split with 10% of every payout held in a live fund, and Tradovate only.' },
      ]) +
      H3('Tradeify Select vs Growth Gauntlet') +
      P('<strong>Growth Gauntlet</strong> has no consistency rule and no minimum days in the evaluation but a soft DLL; <strong>Select</strong> has no DLL in the evaluation (25K–150K) but a 30%, 40% or 50% consistency rule and a 2–4 day minimum. Once funded it flips: the Gauntlet applies 40% consistency and closes after 5 payouts, while neither Select path has a consistency rule and a Select account keeps paying. On price, the Gauntlet lists at ' + g4(tr.gaunt.price).join(' / ') + ' against Select’s ' + tr.sel.price.join(' / ') + ' (25K–150K, 40% default).') +
      H3('Tradeify Select Daily vs Flex') +
      P('<strong>Daily</strong> if you want cash every day and can live with a funded DLL (' + range(tr.daily.dll) + ') and caps of ' + range(tr.daily.cap) + '. <strong>Flex</strong> if you want no DLL and bigger caps (' + range(tr.flexp.cap) + '), and are fine waiting for 5 winning days and taking half your profit at a time.') },

    { id: 'all-accounts', label: 'Rules for every account', html:
      '<h2 id="all-accounts">Rules that apply to every Tradeify funded account</h2>' +
      UL([
        '<strong>Hold time:</strong> to request a payout, more than 50% of your trades and more than 50% of your profit must come from trades held longer than 10 seconds.',
        '<strong>Session:</strong> close all positions by 4:45 PM ET (12:59 PM on holiday half-days); open positions are closed for you without failing the account.',
        '<strong>Drawdown lock:</strong> a funded drawdown locks at the starting balance + $100 once your end-of-day profit reaches the drawdown amount + $100, or as soon as you request a payout.',
        '<strong>Accounts:</strong> up to 5 sim-funded accounts per household in any mix of Legacy Growth, Select, Lightning and Miami (at most 3 funded 300K accounts, and Miami capped by size), plus up to 5 active Growth Gauntlets on top, so 10 in total. Tradeify’s limits article (Dec 21, 2026) no longer lists a per-country cap, but residents of some countries must pass identity verification before a funded account (its KYC policy lists Brazil, China, India, Italy, Mexico, Romania, South Korea, Spain, Taiwan, Thailand, the UAE and the UK).' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Other firms: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
        '<strong>Copy trading and hedging:</strong> copying your own trades across your own accounts in the same direction is allowed; copying between people is not. Hedging is banned in one account, across accounts and against your accounts at other prop firms.',
        '<strong>Activity:</strong> Tradeify’s account articles ask for at least one trade a week.',
        '<strong>Going live:</strong> Tradeify considers you for Elite Live after 3 payouts on one account or 10 in total. Elite Live pays 80/20. Under its Dual Live Program (Dec 20, 2026), Tradeify may first place you on a “Dual Sim” account under the full Elite Live rules and move you to a live account at its discretion.',
      ]) },

    { id: 'timing', label: 'How fast Tradeify pays', html:
      '<h2 id="timing">How fast Tradeify pays</h2>' +
      P('Every sim-funded payout goes through Rise. Tradeify says requests are usually processed within 24 hours of approval once your Rise onboarding is done (up to 72 hours at weekends); its trader agreement says 24–48 hours, and its homepage markets “1 hour payouts”. From Rise you withdraw by bank ACH (1–3 business days) or crypto (usually hours). Source: Tradeify help center and agreement, read ' + VERIFIED + '.') },

    { id: 'how-to-request', label: 'How to request', html:
      '<h2 id="how-to-request">How to request a Tradeify payout</h2>' +
      steps([
        '<strong>Meet your path’s trigger.</strong> Growth Gauntlet: 3 days since your last payout and the 40% rule. Select Daily: profit above the buffer. Select Flex: 5 winning days. Lightning: the payout profit goal and consistency. Miami V3: profit above the minimum, any day.',
        '<strong>Size the request</strong> between the minimum and the cap; on Select Flex no more than 50% of profit, and on Select Daily no more than 2× the profit since your last payout.',
        '<strong>Check the account rules</strong>: the 10-second rule, no hedging and positions closed by 4:45 PM ET.',
        '<strong>Submit it from your Tradeify dashboard</strong> and finish your Rise onboarding, then withdraw from Rise by bank or crypto.',
      ]) },

    { id: 'denied', label: 'Why payouts get held', html:
      '<h2 id="denied">Why Tradeify payouts get held or denied</h2>' +
      UL([
        '<strong>Consistency over the limit:</strong> 40% on a funded Growth Gauntlet (35% on Legacy Growth), or 20–30% on Lightning depending on the payout number.',
        '<strong>Too few qualifying days:</strong> Select Flex winning days below the size threshold don’t count.',
        '<strong>Buffer not cleared</strong> on Select Daily.',
        '<strong>Amount outside the limits:</strong> below the minimum (' + tr.lt.min + ' on Lightning) or above the cap.',
        '<strong>Payout limit reached:</strong> a Growth Gauntlet closes after its 5th payout.',
        '<strong>Short-hold trading:</strong> too many trades, or too much profit, from trades held 10 seconds or less.',
        '<strong>Account rules:</strong> more funded accounts than the household limit, hedging (including against your accounts at other firms), or copying another trader.',
      ]) +
      P('Background: ' + L('/blog/how-prop-firm-payouts-work', 'how prop firm payouts work') + ' · ' + L('/blog/prop-firm-consistency-rules', 'prop firm consistency rules') + '.') +
      cta('tradeify', 'Buying an account? Code CHAMP takes 30% off every Tradeify plan (Tradeify’s own checkout price preview, Dec 29, 2026). ' + (exists('/firms/tradeify/promo-code') ? L('/firms/tradeify/promo-code', 'Prices by plan') + '.' : 'Confirm the total before you pay.')) },
    ];
  },
  faq: () => [
    { q: 'What are Tradeify’s payout rules?', a: 'Growth Gauntlet, Select and Lightning accounts pay 90/10. The Growth Gauntlet pays every 3 days with 40% funded consistency, flat caps and at most 5 payouts; Select Daily pays daily from profit above a buffer; Select Flex pays after 5 winning days, up to 50% of profit; Lightning pays once you hit a profit goal with 20–30% consistency; Miami V3 pays daily with no consistency rule. Each path has its own caps and minimums.' },
    { q: 'What are the Tradeify Select payout rules?', a: 'Select Daily: daily requests from profit above a ' + tr.daily.buffer.join(' / ') + ' buffer, capped at ' + tr.daily.cap.join(' / ') + ', ' + VF.tradeify.selectDaily.minReq + ' minimum. Select Flex: after 5 winning days, up to 50% of profit capped at ' + tr.flexp.cap.join(' / ') + ', ' + VF.tradeify.selectFlex.minReq + ' minimum. Neither has a funded consistency rule. Values run 25K / 50K / 100K / 150K for accounts bought from Sep 1, 2026.' },
    { q: 'What are the Tradeify Growth Gauntlet payout rules?', a: 'Once funded you can request every 3 days with a 40% consistency rule, a flat cap of ' + tr.gaunt.cap.join(' / ') + ' and a minimum of ' + tr.gaunt.min.join(' / ') + ' for ' + tr.gaunt.sizes.join(' / ') + '. The account closes after its 5th payout. The evaluation has no minimum days and no consistency rule.' },
    { q: 'What happened to the Tradeify Growth plan?', a: 'Tradeify stopped selling the Growth evaluation and launched the Growth Gauntlet on Dec 20, 2026. Existing Growth accounts (Legacy Growth) keep their rules: 5 profitable days per payout, 35% funded consistency and caps that rise over the first four payouts.' },
    { q: 'Tradeify Select vs Growth Gauntlet: which is better?', a: 'The Gauntlet has no evaluation consistency rule or minimum days but a soft DLL, then 40% consistency once funded and a hard stop after 5 payouts. Select has a 30%, 40% or 50% evaluation rule and no evaluation DLL on 25K–150K, and no consistency rule once funded, where you choose Daily or Flex payouts. The Gauntlet costs less at every size.' },
    { q: 'Tradeify Select Daily vs Flex: what is the difference?', a: 'Select Daily lets you request every day from profit above a buffer, with a funded DLL and caps of ' + range(tr.daily.cap) + '. Select Flex has no DLL and caps of ' + range(tr.flexp.cap) + ', but needs 5 winning days per payout and pays at most 50% of profit.' },
    { q: 'What are the Tradeify Lightning funded payout rules?', a: 'Lightning has no evaluation. Each payout needs a profit goal (' + tr.lt.goal1.join(' / ') + ' for payout 1) and 20% / 25% / 30% consistency, with a ' + tr.lt.min + ' minimum and caps of ' + tr.lt.cap1.join(' / ') + ' for payouts 1–3. There is no minimum number of days.' },
    { q: 'Which Tradeify account has daily payouts?', a: 'Select Daily and Miami Plan V3. On Select Daily you pass the Select evaluation, choose the Daily path and request every day from profit above the buffer. Miami V3 pays daily with no consistency rule, from minimums of ' + tr.miami.min.join(' / ') + ' (' + tr.miami.sizes.join(' / ') + ').' },
    { q: 'What is the Tradeify max payout on a 50K account?', a: 'Per request on 50K: Growth Gauntlet ' + tr.gaunt.cap[tr.gaunt.sizes.indexOf('50K')] + ' (flat), Select Daily ' + tr.daily.cap[1] + ', Select Flex ' + tr.flexp.cap[1] + ' (50% of profit), and Lightning ' + tr.lt.cap1[1] + ' rising to ' + tr.lt.cap2[1] + '. The largest cap at Tradeify is the Select 300K Flex path, up to $10,000 per payout.' },
    { q: 'What is the Tradeify minimum payout?', a: 'Growth Gauntlet ' + tr.gaunt.min.join(' / ') + ' (' + tr.gaunt.sizes.join(' / ') + '), Select Daily and Select Flex ' + VF.tradeify.selectDaily.minReq + ', Lightning ' + tr.lt.min + ' and Miami V3 ' + tr.miami.min.join(' / ') + ' (' + tr.miami.sizes.join(' / ') + ').' },
    { q: 'How fast does Tradeify pay?', a: 'Tradeify says payouts are usually processed within 24 hours of approval once your Rise onboarding is done (up to 72 hours at weekends). From Rise you withdraw by bank ACH (1–3 business days) or crypto.' },
    { q: 'Does Tradeify pay out in crypto?', a: 'Yes, on every plan. All sim-funded payouts go through Rise, where you can withdraw by bank ACH or crypto.' },
    { q: 'How many Tradeify funded accounts can you have?', a: 'Up to 5 sim-funded accounts per household in any mix of Legacy Growth, Select, Lightning and Miami (at most 3 funded 300K accounts), plus up to 5 active Growth Gauntlets, so 10 in total. Tradeify’s limits article (Dec 21, 2026) no longer lists a per-country cap, but residents of some countries must pass identity verification before a funded account.' },
  ],
  related: () => [['/firms/tradeify', 'Tradeify review'], ['/firms/tradeify/promo-code', 'Tradeify promo code'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm'], ['/best/best-prop-firms-fast-payouts', 'Fastest payout prop firms'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms']],
},

/* ---------------------------------------------------------------- Top One payout rules (P1) */
{
  url: '/firms/top-one-futures/payout-rules', firm: 'top-one-futures', wave: 2, crumb: 'Payout rules', checked: '2026-12-29',
  title: 'Top One Futures Payout Rules 2026: Elite, Instant & Ignite',
  metaDesc: 'Top One Futures payout rules for Elite Access, Elite Daily, Instant Sim, Ignite and X-ZERO: 90/10 split, caps by size, buffers and consistency.',
  h1: 'Top One Futures Payout Rules (2026): Elite Access, Elite Daily, Instant Sim, Ignite &amp; X-ZERO',
  eyebrow: 'Top One Futures · Payout rules',
  dek: 'Top One’s four core paths and its limited LaunchPad X-ZERO release all pay a flat 90% on sim-funded accounts, and every sim-funded withdrawal is capped. What differs is the trigger: profitable days, a daily buffer, winning days or a profit target. Here are the numbers for each path at every size.',
  topNote: () => 'Buying a Top One account? Use code CHAMP at checkout; Top One’s checkout shows the total with it before you open an account. Every plan’s price: ' + L('/firms/top-one-futures/promo-code', 'Top One Futures promo code') + '.',
  answer: () => [
    'Every path pays <strong>90/10</strong> on sim-funded accounts (Pre-Live and Live pay 80/20), every sim-funded withdrawal is capped, and payouts go through Rise only.',
    '<strong>Elite Access:</strong> request after 5 profitable days (' + range(to.ea.days) + '+) with profit above the buffer + $500 (' + range(to.ea.profitNeeded) + '). ' + to.ea.min + ' minimum, ' + range(to.ea.cap) + ' cap.',
    '<strong>Elite Daily:</strong> request every 24 hours from day 1, keeping a ' + range(to.ed.buffer) + ' buffer. ' + to.ed.min + ' minimum, ' + range(to.ed.cap) + ' cap, no funded consistency rule.',
    '<strong>Instant Sim Funded:</strong> no evaluation. Profit target of 6% for payout 1, then 5%, then 4%, with 20% consistency and a ' + range(to.ins.cap) + ' cap.',
    '<strong>Ignite:</strong> no evaluation. 5% profit target per payout, 15% consistency, ' + to.ig.min + ' minimum, ' + range(to.ig.cap) + ' cap.',
    '<strong>LaunchPad X-ZERO</strong> (limited, ' + to.xz.sizes.join(' and ') + '): no evaluation and no consistency rule. Request after 7 winning days with profit above the buffer; caps rise from ' + to.xz.caps[0][0] + ' / ' + to.xz.caps[1][0] + ' on payout 1.',
  ],
  sections: () => [
    { id: 'at-a-glance', label: 'At a glance', html:
      '<h2 id="at-a-glance">Top One Futures payout rules at a glance</h2>' +
      table(['Plan', 'Type', 'When you can request', 'Min', 'Cap per request', 'Funded consistency'], [
        ['<a href="#elite-access">Elite Access</a>', 'One-time eval (' + to.ea.fee + ' per its help center) + activation', 'After 5 profitable days, above buffer + $500', to.ea.min, range(to.ea.cap), '40%'],
        ['<a href="#elite-daily">Elite Daily</a>', 'Evaluation (billing: see below)', 'Every 24 hours from day 1, above the buffer', to.ed.min, range(to.ed.cap), 'None'],
        ['<a href="#instant-sim-funded">Instant Sim Funded</a>', 'One-time, no eval', 'At the 6% → 5% → 4% profit target', 'Not stated', range(to.ins.cap), '20%'],
        ['<a href="#ignite">Ignite</a>', 'One-time, no eval', 'At the 5% profit target (no minimum days)', to.ig.min, range(to.ig.cap), '15%'],
        ['<a href="#x-zero">LaunchPad X-ZERO</a>', 'One-time, no eval (limited)', 'After 7 winning days, above the buffer', to.xz.min.join(' / '), to.xz.caps.map((c) => c[0] + ' → ' + c[c.length - 1]).join(' · '), 'None'],
      ], 'Every path: 90/10 split on sim-funded accounts (X-ZERO offers 100% with an add-on). Ranges run 25K → 150K, and ' + to.xz.sizes.join(' / ') + ' on X-ZERO. Source: help.toponefutures.com and toponefutures.com, read ' + VERIFIED + '.', 'fs-glance') +
      P('From the 2nd payout on the Elite plans, at least 50% of each payout must be new profit made since the previous payout (Top One’s “daily progression rule”). Top One says it has paid ' + esc(to.total) + ' to traders (firm-published). For prices, platforms and our take, see our ' + L('/firms/top-one-futures', 'Top One Futures review') + '.') },

    { id: 'elite-access', label: 'Elite Access', html:
      '<h2 id="elite-access">Top One Elite Access payout rules</h2>' +
      P('Top One’s help center and homepage list Elite Access as a ' + to.ea.fee + ' one-time evaluation at every size, though its checkout showed ' + range(to.ea.checkout) + ' before any code on ' + VERIFIED + '. There is no DLL and no consistency rule while you are evaluated: the minimum is 1 trading day and you have 30 days to reach the target. After passing you pay an activation fee, and the funded account adds a soft DLL and a 40% consistency rule.') +
      sizeTable('access', to.sizes, 'Elite Access', [
        ['Evaluation fee (help center and homepage)', to.ea.fee + ' one-time at every size'],
        ['Evaluation at checkout before any code (' + VERIFIED + ')', to.ea.checkout],
        ['Activation fee (after passing)', to.ea.activation],
        ['Evaluation profit target', to.ea.target],
        ['Max drawdown, evaluation (EOD)', to.ea.ddEval],
        ['Max drawdown, funded (EOD)', to.ea.ddFunded],
        ['Funded daily loss limit (soft)', to.ea.dll],
        ['Profitable days needed (5, each at least)', to.ea.days],
        ['Buffer', to.ea.buffer],
        ['Profit needed to request (buffer + $500)', to.ea.profitNeeded],
        ['Minimum request', to.ea.min + ' at every size'],
        ['Cap per request', to.ea.cap],
        ['Consistency', 'None in the evaluation · 40% funded'],
      ], 'There is no fixed “every 5 days” calendar: the homepage’s “5 Day Payouts” means 5 profitable days. Resets: ' + to.ea.evalReset + ' for the evaluation, ' + to.ea.fundedReset + ' funded. Accounts: ' + esc(to.ea.accounts) + ' (see the purchase cap below). Live: reviewed after 3 payouts.') +
      UL([
        '<strong>Elite Access Intraday</strong> is the same plan with an intraday trailing funded drawdown and a lower activation fee (' + to.ea.intradayActivation.join(' / ') + '); funded resets are ' + VF.topone.eaIntradayFundedReset.join(' / ') + '. Its funded drawdown trails until your first payout request, then locks at the starting balance + $100.',
        '<strong>Elite Access Static</strong> uses a static drawdown in the evaluation, then an end-of-day trailing drawdown once funded, with the same activation fees. Its help articles are still published, but Top One’s checkout had no standalone Static option on ' + VERIFIED + '.',
        '<strong>News:</strong> on funded Elite accounts, no trades 2 minutes before or after high-impact news.',
      ]) },

    { id: 'elite-daily', label: 'Elite Daily', html:
      '<h2 id="elite-daily">Top One Elite Daily payout rules</h2>' +
      P('Elite Daily is an evaluation with a 40% consistency rule. Once funded there is no consistency rule and you can request every 24 hours from day 1, as long as the buffer stays in the account. Billing is unsettled: Top One’s checkout sold Elite Daily as a one-time fee by default on ' + VERIFIED + ', while its help center still describes a monthly subscription.') +
      sizeTable('daily', to.sizes, 'Elite Daily', [
        ['Price (list)', to.ed.price],
        ['Evaluation profit target', to.ed.target],
        ['Max drawdown, evaluation (EOD)', to.ed.ddEval],
        ['Max drawdown, funded (EOD)', to.ed.ddFunded],
        ['Daily loss limit (eval and funded)', to.ed.dll],
        ['Buffer to keep in the account', to.ed.buffer],
        ['Minimum request', to.ed.min + ' at every size'],
        ['Cap per request', to.ed.cap],
        ['Consistency', '40% in the evaluation (3 or more days in practice) · none funded'],
        ['Evaluation reset (follows the current price)', to.ed.evalReset],
        ['Funded reset', to.ed.fundedReset],
      ], 'No activation fee. The funded drawdown locks at the starting balance + $100. Top One’s help center says the evaluation reset follows the current evaluation price; the figures above are its homepage’s on ' + VERIFIED + '. Live review follows 5 payouts. ' + esc(to.ed.accounts) + '.') },

    { id: 'instant-sim-funded', label: 'Instant Sim Funded', html:
      '<h2 id="instant-sim-funded">Top One Instant Sim Funded payout rules</h2>' +
      P('Instant Sim Funded skips the evaluation for a one-time fee. Each payout needs a profit target that shrinks over time (6% of the starting balance for payout 1, then 5%, then 4% of the balance left after each payout) and a 20% consistency rule.') +
      sizeTable('instant', to.sizes, 'Instant Sim', [
        ['One-time price (list)', to.ins.price],
        ['Max drawdown (EOD trailing)', to.ins.dd],
        ['Daily loss limit', to.ins.dll],
        ['Profit target: payout 1 (6%)', to.ins.goal1],
        ['Later profit targets', '5%, then 4%, of the balance left after each payout'],
        ['Cap per request (bought on/after Jul 27, 2026)', to.ins.cap],
        ['Cap per request (earlier accounts)', to.ins.capLegacy],
        ['Consistency', '20% (the trading day ends at 5 PM EST)'],
      ], 'Payout-1 targets in dollars are our arithmetic (6% of the starting balance). No contract scaling, no news rule and no resets. Max 5 accounts at 25K/50K, 3 at 100K/150K, all the same size.') },

    { id: 'ignite', label: 'Ignite', html:
      '<h2 id="ignite">Top One Ignite instant funding payout rules</h2>' +
      P('Ignite is the cheaper instant-funding path. It has the strictest consistency rule we track (15%) and small caps.') +
      sizeTable('ignite', to.sizes, 'Ignite', [
        ['One-time price (list)', to.ig.price],
        ['Max drawdown (EOD trailing)', to.ig.dd],
        ['Daily loss limit (soft)', to.ig.dll],
        ['Profit target: payout 1 (5% of the balance)', to.ig.goal1],
        ['Minimum request', to.ig.min + ' at every size'],
        ['Cap per request', to.ig.cap],
        ['Consistency', '15% · no minimum days'],
      ], 'The 5% target is recalculated on the balance after each payout; dollar figures for payout 1 are our arithmetic. Live: reviewed after 3 payouts. No news rule and no resets.') +
      UL([
        '<strong>Accounts:</strong> up to 10, all the same size; copy trading only between Ignite accounts of the same size.',
        '<strong>Our reading:</strong> on 25K the first target (' + to.ig.goal1[0] + ') is well above the ' + to.ig.cap[0] + ' cap, so most of that profit stays in the account after payout 1.',
      ]) },

    { id: 'x-zero', label: 'LaunchPad X-ZERO', html:
      '<h2 id="x-zero">Top One LaunchPad X-ZERO payout rules</h2>' +
      P('X-ZERO is Top One’s current limited LaunchPad release (LP-05): instant funded with no evaluation, a one-time price in ' + to.xz.sizes.join(' and ') + ', and no consistency rule. Top One’s stock counter showed ' + to.xz.left + '. X-HYPER, the previous release, is sold out and no longer sold to new buyers.') +
      sizeTable('xzero', to.xz.sizes, 'X-ZERO', [
        ['One-time price, EOD drawdown (list)', to.xz.priceEod],
        ['One-time price, intraday drawdown (list)', to.xz.priceIntraday],
        ['Max drawdown (trailing)', to.xz.dd],
        ['Daily loss limit (hard)', to.xz.dll],
        ['Winning days per payout (7, each at least)', to.xz.days],
        ['Buffer', to.xz.buffer],
        ['Minimum request', to.xz.min],
        ['Cap per request, rising with each payout', to.xz.caps.map((c) => c.join(' → '))],
        ['Consistency', 'None'],
        ['Contracts', esc(to.xz.contracts)],
      ], 'The EOD build’s drawdown locks at the starting balance + $100; the cheaper intraday build trails in real time, unrealized profit included, until the first approved payout. Split: ' + esc(to.xz.split) + '. No activation fee and no resets. ' + esc(to.xz.accounts) + '. Source: toponefutures.com and Top One’s help center, read ' + VERIFIED + '.') },

    { id: 'all-accounts', label: 'Rules for every account', html:
      '<h2 id="all-accounts">Rules that apply to every Top One account</h2>' +
      UL([
        '<strong>Session:</strong> trades are closed automatically at 4:10 PM ET (4:00 PM on Fridays), so nothing is held overnight. Ignite’s own article says 4:00 PM ET.',
        '<strong>Trading:</strong> no EAs or bots, and trades must stay open more than 10 seconds.',
        '<strong>Inactivity:</strong> 14 days without a trade is a hard breach.',
        '<strong>Payouts:</strong> Rise only, and you need a verified Rise account. No account can be reset after it has received a payout.',
        '<strong>Purchase cap:</strong> 60 purchases per rolling 30 days across every program (Ignite, Elite, Instant, LaunchPad and so on), resets and free bonus accounts included; the 40 Elite Access and 10 Elite Daily evaluations count inside it. The checkout doesn’t block extra purchases, but accounts over the limit may be closed and their profits forfeited.',
        '<strong>Copy trading:</strong> Top One’s copy-trading policy (Nov 13, 2026) lets you copy between your own accounts, with the lead account at Top One or at another firm, as long as every account is yours.',
        '<strong>Platforms:</strong> ' + esc(firm('top-one-futures').platformsList.join(', ')) + ' (DeepCharts added in December 2026, on the web through Top One’s dxFeed site).',
        '<strong>Path to Live</strong> (Top One’s help center, Dec 24, 2026): Pre-Live and Live accounts pay 80/20 with daily payouts, and Pre-Live payouts have a ' + to.live.preMin + ' minimum. Pre-Live caps withdrawals at ' + VF.topone.preLiveCaps.join(' / ') + ' (25K–150K) before full Live, which is uncapped. New Live accounts run on Rithmic on any platform except NinjaTrader and need CME Level 2 data at ' + to.live.l2 + ' a month (Top One pays the first month and takes it back from your first payout). Instead of going live you can take a Pre-Live cash option of ' + to.live.cash.join(' / ') + '. Up to 5 live accounts; a Pre-Live or Live breach starts a mandatory 3-week cooling-off period.',
      ]) },

    { id: 'which-plan', label: 'Which plan', html:
      '<h2 id="which-plan">Which Top One plan fits? Elite vs Instant vs Ignite</h2>' +
      cards([
        { tag: 'Lowest entry fee', title: 'Elite Access', good: 'a low entry (' + to.ea.fee + ' per Top One’s help center; ' + range(to.ea.checkout) + ' at checkout before a code on ' + VERIFIED + ') and a 1-day minimum with no evaluation DLL or consistency rule.', watch: 'the ' + range(to.ea.activation) + ' activation fee after passing, a funded DLL and 40% funded consistency.' },
        { tag: 'Daily payouts', title: 'Elite Daily', good: 'requests every 24 hours and no funded consistency rule.', watch: 'a 40% evaluation rule and unsettled billing (one-time on Top One’s site, monthly per its help center).' },
        { tag: 'No evaluation', title: 'Instant Sim Funded', good: 'skipping the evaluation with bigger caps (' + range(to.ins.cap) + ') and no news rule.', watch: 'a high one-time price (' + range(to.ins.price) + ' list; only the limited X-ZERO’s end-of-day build costs more) and 20% consistency.' },
        { tag: 'No evaluation, lower price', title: 'Ignite', good: 'the cheaper way to skip the evaluation (' + range(to.ig.price) + ' list).', watch: '15% consistency and ' + range(to.ig.cap) + ' caps.' },
        { tag: 'Limited release', title: 'LaunchPad X-ZERO', good: 'no evaluation and no consistency rule, with a hard DLL and caps that rise with each payout.', watch: 'two sizes only (' + to.xz.sizes.join(' / ') + '), 7 winning days per payout, 1 / 2 minis and a fixed batch of accounts.' },
      ]) +
      H3('Instant Sim Funded vs Ignite') +
      table(['', 'Instant Sim Funded', 'Ignite'], [
        ['Price (25K → 150K, list)', range(to.ins.price), range(to.ig.price)],
        ['Profit target', '6% → 5% → 4%', '5% each payout'],
        ['Consistency', '20%', '15%'],
        ['Cap per request', range(to.ins.cap), range(to.ig.cap)],
        ['Minimum request', 'Not stated', to.ig.min],
        ['Max drawdown', range(to.ins.dd), range(to.ig.dd)],
        ['Daily loss limit', range(to.ins.dll), range(to.ig.dll) + ' (soft)'],
        ['Max accounts', '5 (25K/50K) · 3 (100K/150K)', '10'],
      ]) },

    { id: 'fees', label: 'Activation fees', html:
      '<h2 id="fees">Top One activation fees and one-time prices</h2>' +
      sizeTable('fees', to.sizes, 'Plan', [
        ['Elite Access: evaluation (help center and homepage)', to.ea.fee + ' at every size'],
        ['Elite Access: evaluation at checkout before any code', to.ea.checkout],
        ['Elite Access: activation after passing', to.ea.activation],
        ['Elite Access Intraday: activation', to.ea.intradayActivation],
        ['Elite Daily (no activation fee)', to.ed.price],
        ['Instant Sim Funded: one-time', to.ins.price],
        ['Ignite: one-time', to.ig.price],
        ['LaunchPad X-ZERO: one-time (EOD / intraday drawdown)', to.sizes.map((z) => { const i = to.xz.sizes.indexOf(z); return i < 0 ? '—' : to.xz.priceEod[i] + ' / ' + to.xz.priceIntraday[i]; })],
      ], 'List prices, read ' + VERIFIED + '. Elite Access’s checkout price was ' + range(to.ea.checkout) + ' before any code that day, against the ' + to.ea.fee + ' its help center lists. The optional No-DLL add-on was discontinued on Nov 30, 2026 (accounts bought with it keep it). Use code CHAMP at checkout: Top One’s checkout shows the total with it before you open an account, so check it there.') +
      callout('', 'Limited releases', '<p>Top One sells LaunchPad releases in fixed batches. X-Ultra, X-Daily Spark and X-HYPER are sold out, and X-HYPER is no longer sold to new buyers. The current release, X-ZERO (' + to.xz.sizes.join(' and ') + '), showed ' + to.xz.left + '.</p>') },

    { id: 'how-to-request', label: 'How to request', html:
      '<h2 id="how-to-request">How to request a Top One payout</h2>' +
      steps([
        '<strong>Meet the trigger:</strong> Elite Access, 5 profitable days and profit above the buffer + $500; Elite Daily, profit above the buffer; Instant Sim, the current profit target; Ignite, the 5% target; X-ZERO, 7 winning days and profit above the buffer.',
        '<strong>Check consistency:</strong> 40% (Elite Access), 20% (Instant Sim) or 15% (Ignite). Elite Daily funded and X-ZERO have none.',
        '<strong>From the 2nd Elite payout,</strong> make sure at least half of the amount is new profit since your last payout.',
        '<strong>Request between the minimum and the cap</strong> for your size from your Top One dashboard; the money goes to your verified Rise account.',
      ]) },

    { id: 'denied', label: 'Why payouts get held', html:
      '<h2 id="denied">Why Top One payouts get held or denied</h2>' +
      UL([
        '<strong>Consistency over the limit</strong> for your plan (15% on Ignite is the tightest).',
        '<strong>Profitable days below the size minimum</strong> on Elite Access (' + range(to.ea.days) + ').',
        '<strong>Not enough above the buffer</strong> on Elite Access or Elite Daily.',
        '<strong>Less than 50% new profit</strong> on the 2nd or later Elite payout.',
        '<strong>A news trade</strong> within 2 minutes of high-impact news on a funded Elite account.',
        '<strong>Trading rules:</strong> a bot, a trade held 10 seconds or less, a position left open at the close, or 14 days without a trade.',
        '<strong>Too many purchases:</strong> accounts bought over the 60-per-30-days cap may be closed and their profits forfeited.',
        '<strong>Account rules:</strong> limits are per household and per category, accounts in a category must be the same size, copy trading is allowed only between the same plan type and size, and if anyone in the household is live no sim accounts are allowed.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Other firms: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
      ]) +
      P('More: ' + L('/blog/how-prop-firm-payouts-work', 'how prop firm payouts work') + ' · ' + L('/blog/prop-firm-consistency-rules', 'prop firm consistency rules') + '.') +
      cta('top-one-futures', champLine('top-one-futures')) },
  ],
  faq: () => [
    { q: 'What are Top One Futures’ payout rules?', a: 'Every path pays 90/10 on sim-funded accounts (80/20 once Pre-Live or Live) and caps each sim-funded withdrawal. Elite Access pays after 5 profitable days above a buffer; Elite Daily pays every 24 hours above a buffer; Instant Sim Funded pays at a 6% → 5% → 4% profit target with 20% consistency; Ignite pays at a 5% target with 15% consistency; the limited LaunchPad X-ZERO pays after 7 winning days with no consistency rule.' },
    { q: 'What are the Top One Elite Access payout rules?', a: 'You need 5 profitable days of ' + to.ea.days.join(' / ') + '+ and profit of ' + to.ea.profitNeeded.join(' / ') + ' (the buffer + $500) for 25K / 50K / 100K / 150K, plus 40% funded consistency. The minimum is ' + to.ea.min + ' and the cap is ' + to.ea.cap.join(' / ') + ' per request.' },
    { q: 'What are the Top One Elite Daily payout rules?', a: 'Once funded you can request every 24 hours from day 1, keeping a buffer of ' + to.ed.buffer.join(' / ') + ' in the account. The minimum is ' + to.ed.min + ', the cap is ' + to.ed.cap.join(' / ') + ' per request, and there is no funded consistency rule.' },
    { q: 'What are the Top One Ignite instant funding payout rules?', a: 'Each payout needs a 5% profit target (recalculated after every payout) and 15% consistency, with no minimum days. The minimum request is ' + to.ig.min + ' and the cap is ' + to.ig.cap.join(' / ') + '. Like every Top One account, no bots and trades closed by the session close.' },
    { q: 'What are the Top One X-ZERO payout rules?', a: 'X-ZERO (LaunchPad LP-05, ' + to.xz.sizes.join(' / ') + ') has no evaluation and no consistency rule. Each payout needs 7 winning days of ' + to.xz.days.join(' / ') + ' and profit above a ' + to.xz.buffer.join(' / ') + ' buffer, with minimums of ' + to.xz.min.join(' / ') + '. Caps rise with each payout: ' + to.xz.caps[0].join(' → ') + ' on 25K and ' + to.xz.caps[1].join(' → ') + ' on 50K. Top One showed ' + to.xz.left + '.' },
    { q: 'Instant Sim Funded vs Ignite: what is the difference?', a: 'Both skip the evaluation and pay 90/10. Instant Sim Funded costs more (' + range(to.ins.price) + ' list), has 20% consistency and caps of ' + range(to.ins.cap) + '. Ignite is cheaper (' + range(to.ig.price) + ' list) but has 15% consistency and caps of ' + range(to.ig.cap) + '.' },
    { q: 'Does Top One Futures have a payout cap?', a: 'Yes. Every sim-funded withdrawal is capped: Elite Access ' + range(to.ea.cap) + ', Elite Daily ' + range(to.ed.cap) + ', Instant Sim Funded ' + range(to.ins.cap) + ', Ignite ' + range(to.ig.cap) + ' and X-ZERO ' + to.xz.caps.map((c) => c[0] + ' → ' + c[c.length - 1]).join(' / ') + ' per request. Pre-Live accounts are capped too; full Live accounts are not.' },
    { q: 'What is the Top One Futures activation fee?', a: 'Elite Access has one: ' + to.ea.activation.join(' / ') + ' after you pass the evaluation (' + to.ea.intradayActivation.join(' / ') + ' on Elite Access Intraday). Elite Daily has no activation fee, and Instant Sim Funded, Ignite and X-ZERO are one-time purchases.' },
    { q: 'How does Top One Futures pay you?', a: 'Through Rise only: you need a verified Rise account before your first payout.' },
    { q: 'What is the Top One daily progression rule?', a: 'On the Elite plans, from the 2nd payout on, at least 50% of each payout must be new profit made since your previous payout.' },
    { q: 'How do you get a live account at Top One Futures?', a: 'Elite Access and Ignite accounts are reviewed for live after 3 payouts, and Elite Daily after 5. Top One’s Path to Live article (Dec 24, 2026) allows up to 5 live accounts, runs new Live accounts on Rithmic with CME Level 2 data at ' + to.live.l2 + ' a month, and offers a Pre-Live cash option of ' + to.live.cash.join(' / ') + ' instead. Pre-Live and Live accounts pay 80/20.' },
  ],
  related: () => [['/firms/top-one-futures', 'Top One Futures review'], ['/firms/top-one-futures/promo-code', 'Top One Futures promo code'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms'], ['/blog/instant-funding-vs-evaluation-prop-firms', 'Instant funding vs evaluation'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm']],
},

/* ---------------------------------------------------------------- Alpha promo code (P1; reworked Dec 29, 2026: per-plan CHAMP rates) */
{
  url: '/firms/alpha-futures/promo-code', firm: 'alpha-futures', wave: 2, crumb: 'Promo code', checked: '2026-12-29', stamp: '2026-12',
  title: 'Alpha Futures Promo Code ({STAMP}): CHAMP, 40–50% Off',
  metaDesc: 'Alpha Futures code CHAMP: 50% off Standard, Advanced, Direct and OPS 003, 40% off Zero and OPS 002 (Alpha’s checkout, Dec 29, 2026). Prices by size.',
  h1: 'Alpha Futures Promo Code ({STAMP_LONG}): CHAMP for 40–50% Off',
  eyebrow: 'Alpha Futures · Promo code',
  dek: 'Code CHAMP takes 40–50% off at Alpha Futures, depending on the plan: Alpha’s own checkout price quote showed 50% off Standard, Advanced, Direct and OPS 003 and 40% off Zero and OPS 002 on Dec 29, 2026. Below are Alpha’s list prices for every plan and size (checked Dec 29, 2026), the price with CHAMP, what the code covers and how to apply it.',
  topCta: champLine('alpha-futures'),
  answer: () => {
    const z50 = al.zero.sizes.indexOf('50K'), s50 = al.std.sizes.indexOf('50K'), d50 = al.dir.sizes.indexOf('50K');
    return [
      '<strong>Code: CHAMP.</strong> On Dec 29, 2026 Alpha’s own checkout price quote took <strong>' + al.std.pct + '% off</strong> Standard, Advanced, Direct and OPS 003 and <strong>' + al.zero.pct + '% off</strong> Zero and OPS 002, on the first charge. Add-ons are never discounted.',
      '<strong>Examples:</strong> a 50K Standard lists at ' + al.std.price[s50] + ' a month and came to ' + aC(al.std)[s50] + ' with CHAMP; a 50K Zero went from ' + al.zero.price[z50] + ' to ' + aC(al.zero)[z50] + ', and a 50K Direct from ' + al.dir.price[d50] + ' to ' + aC(al.dir)[d50] + ' one-time.',
      '<strong>Lowest prices with CHAMP:</strong> ' + ALPHA_LOW.sentence,
      '<strong>Activation is $0</strong> on every plan and the monthly subscription stops when you pass, so the evaluation price is the main cost a code reduces.',
      '<strong>Dates to know:</strong> on Zero, Standard, Advanced and Direct these rates match Alpha’s own December promotion, which runs through Dec 31, 2026, so they may change after that (on OPS 002 Alpha’s own offer took 30% on Dec 29, 2026, less than CHAMP’s ' + al.zero.pct + '%). Whether CHAMP repeats on later monthly renewals or applies to resets is not verified; the checkout total is the final word.',
    ];
  },
  sections: () => {
    const rows = ALPHA_ROWS.map((r) => [r.name + ' ' + r.z, r.billing, r.list, r.pct + '%', r.champ]);
    const s50 = al.std.sizes.indexOf('50K');
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The Alpha Futures promo code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with Alpha Futures. Our link opens Alpha’s sign-up page with CHAMP in the address (<span class="term">/signup/CHAMP/</span>), and the referral field on that page is filled in with CHAMP. Alpha also sells through a guest checkout on alpha-futures.com, which has a “Discount Code” field: enter CHAMP there. Alpha sets the rate per plan, and on Dec 29, 2026 its checkout read “CHAMP applied” with ' + al.std.pct + '% off Standard, Advanced, Direct and OPS 003 and ' + al.zero.pct + '% off Zero and OPS 002.') +
        checkedTable([
          ['Oct 27, 2026', 'Our checkout with code CHAMP (plan not recorded)', '40% off the plan price'],
          ['Dec 29, 2026', 'Alpha’s own checkout price quote with CHAMP, every plan and size', al.std.pct + '% off Standard, Advanced, Direct and OPS 003; ' + al.zero.pct + '% off Zero and OPS 002; add-ons not discounted'],
          ['Dec 29, 2026', 'Alpha’s pricing (alpha-futures.com and help.alpha-futures.com)', 'List prices for every plan and size below'],
          ['Dec 28–29, 2026', 'Alpha’s sign-up page, opened through our link', 'The referral field is pre-filled with CHAMP'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">Alpha Futures prices with CHAMP</h2>' +
        P('List prices from Alpha, with the CHAMP price Alpha’s checkout quoted for each plan. Zero, Standard and Advanced bill monthly until you pass; Direct and the two OPS releases are single payments.') +
        table(['Plan', 'Billing', 'List', 'CHAMP rate', 'With CHAMP'], rows,
          '“With CHAMP” is the first-charge price Alpha’s own checkout price quote returned on Dec 29, 2026 (list minus the plan’s rate). We haven’t verified whether CHAMP repeats on later monthly renewals. OPS 003 Static and OPS 002 Alpha Daily are limited releases, open on Dec 29, 2026. List prices: alpha-futures.com and help.alpha-futures.com, read ' + VERIFIED + '.', 'fs-promo') +
        P('<strong>Add-ons are charged at full price.</strong> Standard’s optional no-consistency add-on bills +' + al.std.addOn.join(' / +') + ' a month (' + al.std.sizes.join(' / ') + ') and Zero’s No-DLL add-on costs +' + al.zero.noDll.join(' / +') + ' (' + al.zero.sizes.join(' / ') + '); Alpha’s quote applies no discount to either. So a ' + al.std.sizes[s50] + ' Standard with the add-on comes to ' + fmt(num(aC(al.std)[s50]) + num(al.std.addOn[s50])) + ' for the first month with CHAMP (' + aC(al.std)[s50] + ' + ' + al.std.addOn[s50] + ').') },
      { id: 'what-it-covers', label: 'What it covers', html:
        '<h2 id="what-it-covers">What the code covers (and what we haven’t verified)</h2>' +
        table(['Item', 'CHAMP?', 'Notes'], [
          ['Standard and Advanced evaluations (monthly)', al.std.pct + '% off the first charge', 'Alpha’s checkout quote, Dec 29, 2026. Monthly billing stops when you pass.'],
          ['Zero evaluation (monthly)', al.zero.pct + '% off the first charge', 'Alpha’s checkout quote, Dec 29, 2026.'],
          ['Direct (one-time)', al.dir.pct + '% off', 'Straight to funded; no evaluation.'],
          ['OPS 003 Static (limited)', al.ops3.pct + '% off', esc(al.ops3.status) + '.'],
          ['OPS 002 Alpha Daily (limited)', al.ops2.pct + '% off', esc(al.ops2.status) + '.'],
          ['Add-ons (Standard no-consistency, Zero No-DLL)', 'No', 'Alpha’s quote applies no discount to add-ons, and Alpha’s own FAQ says the same.'],
          ['Activation fee', 'Nothing to discount', '$0 on every plan (Advanced since Jul 8, 2026).'],
          ['Evaluation resets', 'Not verified', 'Zero ' + range(al.zero.evalReset) + ' · Standard ' + range(al.std.evalReset) + ' · Advanced ' + range(al.adv.evalReset) + '. Alpha’s codes page says its promotions cover evaluation fees only.'],
          ['Qualified resets', 'Not verified', 'Zero ' + range(al.zero.qualReset) + ' · Standard ' + range(al.std.qualReset) + '; usable twice, before your first payout request and within 7 days of the breach.'],
          ['Later monthly renewals', 'Not verified', 'Check your billing page after the first month. Monthly plans paid in crypto don’t rebill automatically: you pay each month from your dashboard.'],
        ]) +
        P('Payout rules don’t change with the code you use. The rules for each plan are in ' + L('/firms/alpha-futures/payout-rules', 'Alpha Futures payout rules') + '.') },
      { id: 'how-to-apply', label: 'How to apply', html:
        '<h2 id="how-to-apply">How to use code CHAMP at Alpha Futures</h2>' +
        steps([
          '<strong>Open Alpha Futures through our link.</strong> It goes to Alpha’s sign-up page with CHAMP in the address and in the referral field.',
          '<strong>Choose your plan and size:</strong> Zero (' + al.zero.sizes.join(' / ') + '), Standard (' + al.std.sizes.join(' / ') + '), Advanced (' + al.adv.sizes.join(' / ') + ') or Direct (' + al.dir.sizes.join(' / ') + '), or, while they are open, OPS 003 Static (' + al.ops3.sizes.join(' / ') + ') and OPS 002 Alpha Daily (' + ALPHA_ROWS.filter((r) => /OPS 002/.test(r.name)).map((r) => r.z).join(' / ') + ').',
          '<strong>Enter CHAMP</strong> in the code field at checkout (“Discount Code” on Alpha’s guest checkout) if it isn’t already there, exactly as written, with no spaces.',
          '<strong>Check the total</strong> before you pay: ' + al.std.pct + '% below list on Standard, Advanced, Direct and OPS 003, ' + al.zero.pct + '% below on Zero and OPS 002, with any add-on at full price. If it isn’t, see the fixes below.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">Alpha Futures code not working? Check these</h2>' +
        UL([
          '<strong>Typo or space:</strong> type CHAMP yourself rather than pasting, so no stray spaces come with it.',
          '<strong>The code field doesn’t show CHAMP:</strong> the CHAMP price applies only when CHAMP is the code on your order.',
          '<strong>The total is higher than the table:</strong> an add-on is charged at full price on top of the CHAMP price.',
          '<strong>It’s a reset or renewal:</strong> we haven’t verified that the code applies to those.',
          '<strong>It’s after Dec 31, 2026:</strong> on Zero, Standard, Advanced and Direct the rates above match Alpha’s December promotion and may change; check the total at checkout.',
          '<strong>Coupon-site codes:</strong> auto-generated coupon pages often list codes we can’t verify. We publish only CHAMP, with the figure and the date we checked it.',
          '<strong>Still stuck:</strong> contact Alpha’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
        ]) +
        cta('alpha-futures', champLine('alpha-futures')) },
    ];
  },
  faq: () => [
    { q: 'What is the Alpha Futures promo code?', a: 'CHAMP. On Dec 29, 2026 Alpha’s own checkout price quote took ' + al.std.pct + '% off Standard, Advanced, Direct and OPS 003 and ' + al.zero.pct + '% off Zero and OPS 002. Add-ons are never discounted, so check the total at checkout before you pay.' },
    { q: 'Is there an Alpha Futures discount code?', a: 'Yes: CHAMP takes 40–50% off depending on the plan (Alpha’s checkout quote, Dec 29, 2026). Activation is $0 on every plan, so the evaluation or Direct price is what the code reduces.' },
    { q: 'How much is Alpha Futures with the code?', a: 'First-charge prices in Alpha’s checkout quote on Dec 29, 2026: Zero ' + aC(al.zero).join(' / ') + ' a month (' + al.zero.sizes.join(' / ') + '), Standard ' + aC(al.std).join(' / ') + ' and Advanced ' + aC(al.adv).join(' / ') + ' a month (' + al.std.sizes.join(' / ') + '), Direct ' + aC(al.dir).join(' / ') + ' one-time (' + al.dir.sizes.join(' / ') + '), OPS 003 Static ' + aC(al.ops3).join(' / ') + ' (' + al.ops3.sizes.join(' / ') + ') and OPS 002 Alpha Daily ' + off(al.ops2.price, al.ops2.pct) + '. The checkout total is the final word.' },
    { q: 'Why is CHAMP 50% off some Alpha plans and 40% off others?', a: 'Alpha sets the rate per plan. On Dec 29, 2026 its checkout gave CHAMP ' + al.std.pct + '% on Standard, Advanced, Direct and OPS 003 and ' + al.zero.pct + '% on Zero and OPS 002. On Zero, Standard, Advanced and Direct these match Alpha’s own December promotion (through Dec 31, 2026); on OPS 002 Alpha’s own offer took 30% on Dec 29, 2026, less than CHAMP’s ' + al.zero.pct + '%. The rates may change after that.' },
    { q: 'Does the Alpha Futures code work on add-ons?', a: 'No. Alpha’s checkout quote applies no discount to add-ons: Standard’s no-consistency add-on (+' + al.std.addOn.join(' / +') + ' a month) and Zero’s No-DLL add-on (+' + al.zero.noDll.join(' / +') + ') are charged at full price.' },
    { q: 'Does the Alpha Futures code work on monthly renewals?', a: 'We haven’t verified it. Zero, Standard and Advanced bill monthly until you pass, so check your billing page after the first month. Plans paid in crypto don’t rebill automatically.' },
    { q: 'Does the code work on Alpha Futures resets?', a: 'We haven’t verified that it does, and Alpha’s codes page says its promotions cover evaluation fees only. Evaluation resets are ' + range(al.zero.evalReset) + ' on Zero, ' + range(al.std.evalReset) + ' on Standard and ' + range(al.adv.evalReset) + ' on Advanced.' },
    { q: 'Does Alpha Futures have an activation fee?', a: 'No. Activation is $0 on every plan, including Advanced accounts bought after Jul 8, 2026. The monthly subscription stops when you pass.' },
    { q: 'Is there an Alpha Futures Christmas or holiday code?', a: 'Alpha runs its own December promotion through Dec 31, 2026, at the same rates CHAMP got in Alpha’s checkout on Dec 29 on Zero, Standard, Advanced and Direct. We publish only our own code, CHAMP.' },
    { q: 'Why is my Alpha Futures promo code not working?', a: 'The usual causes are a typo or extra space, a different code in the field, or a code from a coupon site that we can’t verify. Add-ons are charged at full price, and we haven’t verified that codes apply to resets or renewals. Type CHAMP and check the total.' },
    { q: 'Are the Alpha Futures codes on Reddit and coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish its figure only with its basis and the date we checked it.' },
  ],
  related: () => [['/firms/alpha-futures', 'Alpha Futures review'], ['/firms/alpha-futures/payout-rules', 'Alpha Futures payout rules'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- Apex promo code (P1; reworked Dec 29, 2026: between-sales prices, per-type activation fees) */
{
  url: '/firms/apex-trader/promo-code', firm: 'apex-trader', wave: 2, crumb: 'Coupon code', checked: '2026-12-29', stamp: '2026-12',
  title: 'Apex Trader Funding Coupon Code ({STAMP}): CHAMP, 90% Off',
  metaDesc: 'Apex coupon code CHAMP takes 90% off evaluations (confirmed at checkout Oct 27, 2026). Intraday and EOD prices, activation fees and what it won’t cover.',
  h1: 'Apex Trader Funding Coupon Code ({STAMP_LONG}): CHAMP for 90% Off',
  eyebrow: 'Apex Trader Funding · Coupon code',
  dek: 'Code CHAMP takes 90% off an Apex evaluation: our team confirmed it at checkout on Oct 27, 2026. Here is every Intraday and EOD list price (Apex’s between-sales prices from Dec 26–27, 2026, checked Dec 29, 2026), the all-in cost with the activation fee and what the code doesn’t cover. Apex runs frequent site-wide sales, and its prices and activation fees change during them.',
  topCta: 'Code CHAMP: 90% off Apex evaluations (confirmed by our team at checkout on Oct 27, 2026). Not applied to resets or the PA activation fee.',
  answer: () => [
    '<strong>Code: CHAMP</strong>, 90% off the evaluation on Intraday Trail or EOD Trail. Our team confirmed it at checkout on Oct 27, 2026. Apex runs frequent site-wide sales and its own coupon pricing changes with them, so the checkout total is the final word.',
    '<strong>Example:</strong> a 50K Intraday Standard evaluation goes from ' + ap.price.intradayStd[1] + ' list (Apex’s between-sales price, Dec 26–27, 2026) to ' + off(ap.price.intradayStd[1], ap.champ) + '. Every size and build is in the tables below.',
    '<strong>Not covered:</strong> resets and the PA activation fee (Apex’s help center). Apex evaluations have no resets anyway: they are a one-time fee, active for 30 days.',
    '<strong>Activation fee:</strong> Standard builds charge a one-time PA activation fee when you pass: ' + ap.act.intraday + ' (Intraday) or ' + ap.act.eod + ' (EOD) at every size from ' + ap.act.when + '. During its ' + APEX_SALE + ' sale it was ' + ap.actSale.intraday.join(' / ') + ' (Intraday) and ' + ap.actSale.eod.join(' / ') + ' (EOD) by size. No-Activation builds have none.',
    '<strong>Which build is cheaper:</strong> with 90% off both builds, No-Activation costs less all-in ' + APEX_ALLIN.naSummary + ' at Apex’s between-sales prices (our arithmetic, table below; we haven’t tested CHAMP on a No-Activation build). Without a code, Standard plus the activation fee is far cheaper.',
  ],
  sections: () => {
    const sz = ap.sizes;
    const pr = ap.price;
    const A = APEX_ALLIN;
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The Apex Trader Funding coupon code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with Apex. It takes 90% off the evaluation: our team confirmed it at checkout on Oct 27, 2026. We haven’t tested CHAMP on a No-Activation build, a 5-Pack, the Instant account or a Legacy plan, so check the total on those. Apex runs frequent site-wide sales, and its own coupon pricing, list prices and activation fees change with them; the total at checkout is what you pay.') +
        checkedTable([
          ['Oct 27, 2026', 'Our checkout with code CHAMP', '90% off an Apex evaluation'],
          ['Nov 30, 2026', 'Apex’s help center (coupon codes)', 'Codes don’t cover resets or PA activation fees'],
          ['Dec 26–27, 2026', 'Apex’s product picker between sales (apextraderfunding.com)', 'The list prices below, and a PA activation fee of ' + ap.act.intraday + ' (Intraday) or ' + ap.act.eod + ' (EOD) at every size'],
          [APEX_SALE, 'Apex’s site-wide sale', 'Different evaluation prices, and activation fees of ' + ap.actSale.intraday.join(' / ') + ' (Intraday) and ' + ap.actSale.eod.join(' / ') + ' (EOD) by size'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">Apex prices with CHAMP, by size</h2>' +
        H3('Intraday Trail', 'prices-intraday') +
        sizeTable('intraday-price', sz, 'Intraday Trail', [
          ['Standard: list', pr.intradayStd], ['Standard: with CHAMP', x90(pr.intradayStd)],
          ['Standard on Tradovate: list', pr.intradayTv], ['Standard on Tradovate: with CHAMP', x90(pr.intradayTv)],
          ['No-Activation: list', pr.intradayNoAct], ['No-Activation: with CHAMP', x90(pr.intradayNoAct)],
        ]) +
        H3('EOD Trail', 'prices-eod') +
        sizeTable('eod-price', sz, 'EOD Trail', [
          ['Standard: list', pr.eodStd], ['Standard: with CHAMP', x90(pr.eodStd)],
          ['No-Activation: list', pr.eodNoAct], ['No-Activation: with CHAMP', x90(pr.eodNoAct)],
        ], '“With CHAMP” is list minus 90% (our arithmetic). List prices: Apex’s between-sales prices on Dec 26–27, 2026 (Rithmic and WealthCharts; Tradovate shown where it differs), checked ' + VERIFIED + '. Apex runs frequent site-wide sales and its prices change during them, so confirm your build at checkout.') +
        P('Both types share the same targets (' + ap.target.join(' / ') + ') and drawdown (' + ap.dd.join(' / ') + '). EOD Trail evaluations add a daily loss limit of ' + ap.eodDll.join(' / ') + '. If you are unsure which type to buy, read ' + L('/blog/apex-drawdown-explained', 'Apex drawdown explained') + '.') },
      { id: 'all-in', label: 'All-in cost', html:
        '<h2 id="all-in">Standard vs No-Activation: the all-in cost to get funded</h2>' +
        P('A Standard evaluation is cheaper up front, but after you pass you pay a PA activation fee, and coupon codes don’t discount it. The No-Activation build costs more up front and has no PA fee. With 90% off, both builds cost little up front, so the activation fee decides it.') +
        sizeTable('allin', sz, 'With CHAMP + fees', [
          ['Intraday: Standard + ' + ap.act.intraday + ' activation', A.iStd], ['Intraday on Tradovate: Standard + ' + ap.act.intraday + ' activation', A.iStdTv], ['Intraday: No-Activation', A.iNa], ['Intraday: cheaper build', A.iWin],
          ['EOD: Standard + ' + ap.act.eod + ' activation', A.eStd], ['EOD: No-Activation', A.eNa], ['EOD: cheaper build', A.eWin],
        ], 'Our arithmetic from Apex’s between-sales prices and activation fees (Dec 26–27, 2026), assuming 90% off both builds and passing on the first try. During Apex’s ' + APEX_SALE + ' sale the activation fees were ' + ap.actSale.intraday.join(' / ') + ' (Intraday) and ' + ap.actSale.eod.join(' / ') + ' (EOD), so the result moves with each sale. Activation must be paid within 7 days of passing.') +
        P(A.stdWins.length ? 'At the Dec 26–27, 2026 prices and fees, Standard is the cheaper all-in build only at ' + A.stdWins.join(' and ') + '; everywhere else No-Activation wins or ties.' : 'At the Dec 26–27, 2026 prices and fees, No-Activation is the cheaper all-in build at every size.') },
      { id: 'what-it-covers', label: 'What it covers', html:
        '<h2 id="what-it-covers">What the Apex coupon covers</h2>' +
        table(['Item', 'Discounted?', 'Notes'], [
          ['Evaluation, Standard build (Intraday or EOD)', 'Yes, 90%', 'Confirmed by our team at checkout on Oct 27, 2026.'],
          ['Evaluation, No-Activation build (Intraday or EOD)', 'Check the total', 'We haven’t tested CHAMP on one.'],
          ['PA activation fee (Standard build)', 'No', ap.act.intraday + ' (Intraday) or ' + ap.act.eod + ' (EOD) at every size from ' + ap.act.when + '; it changes with Apex’s sale calendar. Apex’s help center: codes don’t apply to it.'],
          ['Resets', 'No', 'Apex evaluations have no resets: a one-time fee, active 30 days.'],
          ['Evaluation 5-Packs', 'Check the total', 'Standard 5-Packs at every size and type; No-Activation 5-Packs at every Intraday size and at EOD 25K and 50K. All five share one 30-day window. We haven’t checked CHAMP on one.'],
          ['$50K Instant Sim Funded (limited time)', 'Check the total', 'Skips the evaluation; ' + ap.instant + ' list, one-time, since about Dec 21, 2026. We haven’t checked CHAMP on one.'],
          ['Legacy accounts (monthly)', 'Check the total', 'Apex sells Legacy only during some promotional periods (its Legacy page listed $197–$847 a month on Dec 17, 2026). We haven’t checked CHAMP on a Legacy plan.'],
        ]) +
        P('The code doesn’t change payout rules. Those are in ' + L('/firms/apex-trader/payout-rules', 'Apex Trader Funding payout rules') + '.') },
      { id: 'how-to-apply', label: 'How to apply', html:
        '<h2 id="how-to-apply">How to use code CHAMP at Apex</h2>' +
        steps([
          '<strong>Open Apex through our link.</strong> It goes to apextraderfunding.com with Champ’s referral.',
          '<strong>Pick the type, build and size:</strong> Intraday or EOD Trail, Standard or No-Activation, 25K to 150K.',
          '<strong>Enter CHAMP</strong> in the coupon field at checkout, exactly as written.',
          '<strong>Check the total</strong> (on a Standard build it should be 10% of the list price) and, for a Standard build, note the PA activation fee you will pay within 7 days of passing.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">Apex coupon not working? Check these</h2>' +
        UL([
          '<strong>It’s a PA activation fee:</strong> Apex’s help center says codes don’t apply to activation fees (or resets).',
          '<strong>The code field doesn’t show CHAMP:</strong> the 90% applies only when CHAMP is the code on your order.',
          '<strong>Typo:</strong> type CHAMP yourself, with no spaces.',
          '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP, with the figure and the date we confirmed it.',
          '<strong>The discount looks different:</strong> Apex’s own coupon pricing changes with its sales, so the percentage you see can differ from the 90% our team saw on Oct 27, 2026. The total at checkout is what you pay. Check our ' + L('/deals', 'promo codes page') + ' for the latest.',
        ]) +
        cta('apex-trader', 'Code CHAMP: 90% off Apex evaluations (confirmed by our team at checkout on Oct 27, 2026). Confirm the total before you pay.') },
    ];
  },
  faq: () => [
    { q: 'What is the Apex Trader Funding coupon code?', a: 'CHAMP. It takes 90% off an Apex evaluation, Intraday or EOD Trail: our team confirmed the 90% at checkout on Oct 27, 2026. Apex’s own coupon pricing changes with its frequent sales, so check the total, especially on a No-Activation build, where we haven’t tested CHAMP.' },
    { q: 'Is the Apex 90% off code real?', a: 'Yes. Our team confirmed CHAMP’s 90% off an Apex evaluation at checkout on Oct 27, 2026. At 90% off, a 50K Intraday Standard at Apex’s between-sales list price of ' + ap.price.intradayStd[1] + ' comes to ' + off(ap.price.intradayStd[1], ap.champ) + ' (our arithmetic). Apex runs frequent sales, so the checkout total is the final word.' },
    { q: 'How much is an Apex 50K account with the code?', a: 'At 90% off Apex’s between-sales list prices (Dec 26–27, 2026; our arithmetic): Intraday Standard ' + off(ap.price.intradayStd[1], ap.champ) + ' (' + off(ap.price.intradayTv[1], ap.champ) + ' on Tradovate), Intraday No-Activation ' + off(ap.price.intradayNoAct[1], ap.champ) + ', EOD Standard ' + off(ap.price.eodStd[1], ap.champ) + ' and EOD No-Activation ' + off(ap.price.eodNoAct[1], ap.champ) + '. Standard builds add a PA activation fee after you pass: ' + ap.act.intraday + ' Intraday or ' + ap.act.eod + ' EOD from ' + ap.act.when + '.' },
    { q: 'Does Apex have an activation fee?', a: 'Standard builds charge a one-time PA activation fee after you pass: ' + ap.act.intraday + ' (Intraday) or ' + ap.act.eod + ' (EOD) at every size from ' + ap.act.when + '; during its ' + APEX_SALE + ' sale it was ' + ap.actSale.intraday.join(' / ') + ' Intraday and ' + ap.actSale.eod.join(' / ') + ' EOD by size. You have 7 days to pay it. No-Activation builds have no PA fee, and coupon codes don’t discount the activation fee.' },
    { q: 'Which is cheaper: Apex Standard or No Activation Fee?', a: 'With 90% off both builds, No-Activation is the cheaper all-in choice ' + APEX_ALLIN.naSummary + ' at Apex’s between-sales prices, because the activation fee isn’t discounted (our arithmetic from Dec 26–27, 2026 prices). Without a code, Standard plus the activation fee is far cheaper.' },
    { q: 'Why do Apex prices keep changing?', a: 'Apex runs frequent site-wide sales, and it changed its evaluation prices or activation fees several times in December 2026. The prices on this page are its between-sales prices from Dec 26–27, 2026; during its ' + APEX_SALE + ' sale the evaluation prices and activation fees were different. Check the total at checkout.' },
    { q: 'Does the Apex coupon work on the activation fee or resets?', a: 'No. Apex’s help center says coupon codes don’t apply to resets or PA activation fees, and Apex evaluations have no resets anyway.' },
    { q: 'Why is my Apex coupon not working?', a: 'Common causes: the item is a PA activation fee (excluded), a different code is in the field, a typo or a coupon-site code we can’t verify. Type CHAMP and compare the total with the prices on this page.' },
    { q: 'Is Apex Trader Funding a monthly subscription?', a: 'No. Apex Intraday and EOD evaluations are a one-time fee, with no rebill, active for 30 days. Legacy accounts, which Apex sells only during some promotional periods, are monthly.' },
    { q: 'How long do you have to pass an Apex evaluation?', a: '30 calendar days from purchase, with no extensions or resets. You can pass in a single day, and after passing you have 7 days to activate the PA.' },
  ],
  related: () => [['/firms/apex-trader', 'Apex Trader Funding review'], ['/firms/apex-trader/payout-rules', 'Apex payout rules'], ['/blog/apex-drawdown-explained', 'Apex drawdown explained'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs']],
},

/* ---------------------------------------------------------------- Lucid discount code (Dec 2026, NEW) */
{
  url: '/firms/lucid-trading/promo-code', firm: 'lucid-trading', wave: 3, crumb: 'Discount code', published: '2026-11-30', checked: '2026-12-29', stamp: '2026-12',
  title: 'Lucid Trading Discount Code ({STAMP}): CHAMP for 50% Off',
  metaDesc: 'Lucid discount code CHAMP took 50% off every account at our Nov 30, 2026 checkout. Pro, Flex, Daily and Direct prices by size, checked Dec 29, 2026.',
  h1: 'Lucid Trading Discount Code ({STAMP_LONG}): CHAMP for 50% Off',
  eyebrow: 'Lucid Trading · Discount code',
  dek: 'Code CHAMP took 50% off every Lucid Trading account when our team checked out on Nov 30, 2026. Lucid raised its Pro, Flex and Daily prices on Dec 15–16, 2026, so here is what 50% does to every current Pro, Flex, Daily and Direct price (checked Dec 29, 2026), how to apply the code and what it doesn’t cover.',
  topCta: 'Code CHAMP: 50% off every Lucid account (confirmed by our team at Lucid’s checkout on Nov 30, 2026). Confirm the total before you pay.',
  answer: () => [
    '<strong>Code: CHAMP</strong>, 50% off every Lucid account: Pro, Flex, Daily and Direct. Our team confirmed it at Lucid’s checkout on Nov 30, 2026. We haven’t re-checked it since Lucid’s Dec 15–16 price rise, and Lucid shows no price with a code before you open an account, so the checkout total is the final word.',
    '<strong>Example:</strong> a 50K LucidFlex with the DLL on (Lucid’s default) lists at ' + lu.flex.list[1] + ' and comes to ' + lu.flex.price[1] + ' with CHAMP. A 50K LucidPro goes from ' + lu.pro.list[1] + ' to ' + lu.pro.price[1] + '.',
    '<strong>One-time fees:</strong> every Lucid account is paid once, with no monthly rebill. Activation is free on Pro, Flex and Daily, and Direct’s one-time price includes it.',
    '<strong>Not covered:</strong> resets. Lucid’s pricing doesn’t apply coupons to reset fees (Pro resets are ' + range(lu.pro.reset) + ').',
    'The cheapest way in is a LucidDaily evaluation with an intraday drawdown and the DLL on: ' + lu.daily.list[0] + ' list at 25K, ' + lu.daily.price[0] + ' with CHAMP.',
  ],
  sections: () => {
    const LD = lu.daily, LP = lu.pro, LF = lu.flex, LR = lu.direct;
    const failOnce = (price, reset) => price.map((p, i) => fmt(num(p) + num(reset[i])));
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The Lucid Trading discount code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with Lucid Trading. When our team checked out on Nov 30, 2026, it took 50% off the account price: half of Lucid’s list price on Pro, Flex, Daily and Direct. Our link opens lucidtrading.com with Champ’s referral; you enter CHAMP in the coupon field at checkout. Lucid raised its Pro, Flex and Daily prices on Dec 15–16, 2026, and we haven’t re-checked CHAMP at checkout since, so check that the total is half the list price before you pay.') +
        checkedTable([
          ['Nov 30, 2026', 'Lucid’s checkout with code CHAMP', '50% off every Lucid account: Pro, Flex, Daily and Direct'],
          ['Dec 15–16, 2026', 'Lucid’s published prices', 'Pro, Flex and Daily list prices and their resets went up; Direct didn’t change'],
          ['Dec 29, 2026', 'Lucid’s published prices (lucidtrading.com)', 'List prices for every path, size and DLL setting below; resets aren’t coupon-discounted'],
          ['Dec 29, 2026', 'Our link, opened in a browser', 'Opens Lucid’s homepage with Champ’s referral'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">Lucid Trading prices with CHAMP, by size</h2>' +
        P('Every Lucid account is a one-time fee. On Pro, Flex and Daily you choose the daily loss limit at purchase: on is Lucid’s default and the cheaper build. LucidDaily is priced by the drawdown and consistency options you pick.') +
        H3('LucidPro and LucidFlex', 'prices-pro-flex') +
        sizeTable('pf', lu.sizes, 'One-time price', [
          ['LucidPro, DLL on: list', LP.list], ['LucidPro, DLL on: with CHAMP', LP.price],
          ['LucidPro, DLL off: list', LP.listOff], ['LucidPro, DLL off: with CHAMP', lu.half(LP.listOff)],
          ['LucidFlex, DLL on (40%): list', LF.list], ['LucidFlex, DLL on: with CHAMP', LF.price],
          ['LucidFlex, DLL off + 50% add-on: list', LF.listMax], ['LucidFlex, DLL off + 50% add-on: with CHAMP', lu.half(LF.listMax)],
        ]) +
        H3('LucidDaily and LucidDirect', 'prices-daily-direct') +
        sizeTable('dd', lu.sizes, 'One-time price', [
          ['LucidDaily, cheapest build: list', LD.list], ['LucidDaily, cheapest build: with CHAMP', LD.price],
          ['LucidDaily, Lucid’s default build: list', LD.listDefault], ['LucidDaily, default build: with CHAMP', lu.half(LD.listDefault)],
          ['LucidDaily, EOD eval + EOD funded, DLL off: list', LD.listMax], ['LucidDaily, EOD eval + EOD funded, DLL off: with CHAMP', lu.half(LD.listMax)],
          ['LucidDirect (straight to funded): list', LR.list], ['LucidDirect: with CHAMP', LR.price],
        ], 'List prices: lucidtrading.com, read ' + VERIFIED + ' (Lucid raised Pro, Flex and Daily on Dec 15–16, 2026; Direct is unchanged). Cheapest LucidDaily build = intraday evaluation and intraday funded drawdown, DLL on, 40% consistency; Lucid’s default = end-of-day evaluation, intraday funded. “With CHAMP” = half the list price rounded to the cent (our arithmetic from the 50% our team saw at Lucid’s checkout on Nov 30, 2026); several halves fall on half a cent, so Lucid’s own rounding decides the last cent. Check the total if you change Lucid’s default options.') +
        P('LucidDaily’s cheapest build is the lowest-priced Lucid account at every size, and LucidFlex is cheaper than LucidPro at every size. Not sure which to buy? See ' + L('/firms/lucid-trading/which-account-is-best', 'which Lucid account is best') + '.') },
      { id: 'cheapest', label: 'Cheapest way in', html:
        '<h2 id="cheapest">The cheapest way into a funded Lucid account</h2>' +
        P('The evaluation price is only part of the cost: if you fail, you pay Lucid’s full reset fee, because codes don’t apply to resets. Here is the price with CHAMP and the cost if you need one reset, with the DLL on.') +
        sizeTable('cheap', lu.sizes, 'With CHAMP · with one reset', [
          ['LucidDaily (cheapest build)', LD.price.map((p, i) => p + ' · ' + failOnce(LD.price, LD.reset)[i])],
          ['LucidFlex', LF.price.map((p, i) => p + ' · ' + failOnce(LF.price, LF.reset)[i])],
          ['LucidPro', LP.price.map((p, i) => p + ' · ' + failOnce(LP.price, LP.reset)[i])],
          ['LucidDirect (no evaluation, no reset)', LR.price],
        ], 'Our arithmetic: the CHAMP price, then the CHAMP price plus one reset at Lucid’s reset fee (Daily: ' + LD.reset.join(' / ') + ' for the cheapest build; Flex: ' + LF.reset.join(' / ') + '; Pro: ' + LP.reset.join(' / ') + ').') },
      { id: 'what-it-covers', label: 'What it covers', html:
        '<h2 id="what-it-covers">What the code covers</h2>' +
        table(['Item', 'Discounted with CHAMP?', 'Notes'], [
          ['Pro, Flex and Daily evaluations', 'Yes, 50%', 'Confirmed at Lucid’s checkout on Nov 30, 2026, before Lucid’s Dec 15–16 price rise; check the total.'],
          ['LucidDirect (one-time, straight to funded)', 'Yes, 50%', 'Same check; Direct’s list price hasn’t changed since.'],
          ['Build options (DLL off, 50% consistency add-on, Daily drawdown setup)', 'Check the total', 'These change the build price; our tables assume the 50% applies to the whole build.'],
          ['Activation', 'Nothing to discount', 'Free on Pro, Flex and Daily; included in Direct’s one-time price.'],
          ['Resets', 'No', 'Lucid’s pricing doesn’t apply coupons to resets: Pro ' + LP.reset.join(' / ') + ', Flex ' + LF.reset.join(' / ') + ', Daily from ' + LD.reset.join(' / ') + '.'],
          ['Monthly renewals', 'None to discount', 'Every Lucid account is a one-time fee.'],
        ]) +
        P('The code never changes the trading or payout rules. Those are in ' + L('/firms/lucid-trading/payout-rules', 'Lucid Trading payout rules') + ' and our ' + L('/firms/lucid-trading', 'Lucid Trading review') + '.') },
      { id: 'how-to-use', label: 'How to use it', html:
        '<h2 id="how-to-use">How to use code CHAMP at Lucid Trading</h2>' +
        steps([
          '<strong>Open Lucid through our link.</strong> It goes to lucidtrading.com with Champ’s referral.',
          '<strong>Pick the path and size,</strong> then the options: DLL on or off (on is the default and cheaper), and for LucidDaily the drawdown setup and consistency option.',
          '<strong>Enter CHAMP</strong> in the coupon field at checkout, in capitals with no spaces.',
          '<strong>Check the total.</strong> It should be half the list price for your build (see the tables above). If it isn’t, see the fixes below before you pay.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">Lucid discount code not working? Check these</h2>' +
        UL([
          '<strong>Typo or space:</strong> type CHAMP yourself rather than pasting it.',
          '<strong>The code field doesn’t show CHAMP:</strong> the 50% applies only when CHAMP is the code on your order.',
          '<strong>The total isn’t half the list price:</strong> check the options you picked (DLL off and add-ons raise the build price) against the tables above.',
          '<strong>It’s a reset:</strong> coupons don’t apply to Lucid resets.',
          '<strong>Coupon-site codes:</strong> many auto-generated coupon pages list codes we can’t verify. We publish only CHAMP, with the figure and the date we confirmed it.',
          '<strong>Still stuck:</strong> contact Lucid’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
        ]) +
        cta('lucid-trading', 'Code CHAMP: 50% off every Lucid account (confirmed by our team at Lucid’s checkout on Nov 30, 2026). Confirm the total before you pay.') },
    ];
  },
  faq: () => [
    { q: 'What is the Lucid Trading discount code?', a: 'CHAMP. It took 50% off every Lucid account (Pro, Flex, Daily and Direct) when our team checked out on Nov 30, 2026. Enter it at checkout and check that the total is half the list price before you pay.' },
    { q: 'Is there a Lucid Trading promo code or coupon code?', a: 'Yes: CHAMP is the code to enter in the coupon field at Lucid’s checkout. It took 50% off at our Nov 30, 2026 check. Resets aren’t discounted.' },
    { q: 'How much is a 50K Lucid account with code CHAMP?', a: 'At 50% off Lucid’s list prices on Dec 29, 2026 with the DLL on (our arithmetic): LucidPro ' + lu.pro.price[1] + ' (list ' + lu.pro.list[1] + '), LucidFlex ' + lu.flex.price[1] + ' (' + lu.flex.list[1] + '), LucidDaily from ' + lu.daily.price[1] + ' (' + lu.daily.list[1] + ') and LucidDirect ' + lu.direct.price[1] + ' (' + lu.direct.list[1] + '). Every Lucid account is a one-time fee.' },
    { q: 'Does the Lucid discount code work on LucidFlex?', a: 'Yes. With the DLL on, LucidFlex comes to ' + lu.flex.price.join(' / ') + ' for 25K / 50K / 100K / 150K with CHAMP, half of the ' + lu.flex.list.join(' / ') + ' list price.' },
    { q: 'Does the code work on Lucid resets?', a: 'No. Lucid’s pricing doesn’t apply coupons to reset fees. With the DLL on, resets are ' + lu.pro.reset.join(' / ') + ' on Pro and ' + lu.flex.reset.join(' / ') + ' on Flex, and LucidDaily resets start at ' + lu.daily.reset.join(' / ') + '.' },
    { q: 'Should I buy a Lucid account with the DLL on or off?', a: 'On is Lucid’s default and the cheaper build, and it lets funded Pro, Flex and Daily accounts request payouts on demand during the session. Off removes the fixed daily loss limit but costs more: a 50K LucidPro lists at ' + lu.pro.list[1] + ' with it on and ' + lu.pro.listOff[1] + ' with it off, so ' + lu.pro.price[1] + ' vs ' + lu.half(lu.pro.listOff)[1] + ' with CHAMP (our arithmetic).' },
    { q: 'Is Lucid Trading a monthly subscription?', a: 'No. Every Lucid account is a one-time fee with no monthly rebill.' },
    { q: 'Does Lucid Trading have an activation fee?', a: 'No activation fee on Pro, Flex or Daily. LucidDirect’s one-time price includes activation.' },
    { q: 'Did Lucid Trading raise its prices?', a: 'Yes. Lucid raised its Pro, Flex and Daily list prices, and their reset fees, on Dec 15–16, 2026; LucidDirect didn’t change. A 50K LucidPro with the DLL on now lists at ' + lu.pro.list[1] + '. CHAMP took 50% off at our Nov 30, 2026 checkout, before the rise, so check the total at checkout.' },
    { q: 'Is there a Lucid Trading Christmas or holiday code?', a: 'Lucid runs its own site sales from time to time. We publish only our own code: CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout.' },
    { q: 'Why is my Lucid discount code not working?', a: 'The usual causes are a typo, a different code in the field, a build with extra options that raise the price or a reset (coupons don’t apply to resets). Type CHAMP and compare the total with the prices on this page.' },
    { q: 'Are the Lucid codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish its figure only with the date we confirmed it at checkout.' },
  ],
  related: () => [['/firms/lucid-trading', 'Lucid Trading review'], ['/firms/lucid-trading/which-account-is-best', 'Which Lucid account is best?'], ['/firms/lucid-trading/payout-rules', 'Lucid Trading payout rules'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs']],
},

/* ---------------------------------------------------------------- Tradeify promo code (Dec 2026; reworked Dec 29, 2026: Growth Gauntlet, Miami V3, checkout preview basis) */
{
  url: '/firms/tradeify/promo-code', firm: 'tradeify', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-12-29', stamp: '2026-12',
  title: 'Tradeify Promo Code ({STAMP}): CHAMP for 30% Off',
  metaDesc: 'Tradeify promo code CHAMP: 30% off every plan in Tradeify’s checkout preview, Dec 29, 2026. Growth Gauntlet, Select, Lightning and Miami prices by size.',
  h1: 'Tradeify Promo Code ({STAMP_LONG}): CHAMP for 30% Off',
  eyebrow: 'Tradeify · Promo code',
  dek: 'Code CHAMP takes 30% off every Tradeify plan: Tradeify’s own checkout price preview showed it on Dec 29, 2026 (a 50K Select went from $174 to $121.80). Below: every Growth Gauntlet, Select, Lightning and Miami price with 30% off (checked Dec 29, 2026), what the code covers and how to apply it.',
  topCta: champLine('tradeify'),
  answer: () => {
    const g50 = tr.gaunt.sizes.indexOf('50K');
    return [
      '<strong>Code: CHAMP</strong>, 30% off every Tradeify plan: the Growth Gauntlet, Select (the 300K included), Lightning and Miami. Tradeify’s own checkout price preview showed it on Dec 29, 2026; that is a preview, not a completed order, so the checkout total is the final word.',
      '<strong>Example:</strong> a 50K Select (40% consistency, the default) lists at ' + tr.sel.price[1] + ' and comes to ' + off(tr.sel.price[1], tr.champ) + ' with CHAMP; a 50K Growth Gauntlet goes from ' + tr.gaunt.price[g50] + ' to ' + off(tr.gaunt.price[g50], tr.champ) + '.',
      '<strong>Lowest prices with CHAMP:</strong> ' + TR_LOW + '.',
      '<strong>One-time payments</strong> on every plan, with no activation fee.',
      '<strong>Not covered:</strong> resets (Tradeify: promo codes don’t apply to reset purchases). Traders Tradeify has moved to Elite-Only Mode get no discounts.',
      '<strong>Tradeify’s own sale:</strong> its December promotion also takes 30%, through Dec 31, 2026, so CHAMP matches it rather than beating it.',
    ];
  },
  sections: () => [
    { id: 'the-code', label: 'The code', html:
      '<h2 id="the-code">The Tradeify promo code: CHAMP</h2>' +
      P('CHAMP is PropChamps’ partner code with Tradeify. On Dec 29, 2026 Tradeify’s own checkout price preview took exactly 30% off every plan we priced with it: the Growth Gauntlet, Select (every consistency option and the 300K), Lightning and the default Miami V3 builds. Tradeify’s help center says promo and affiliate codes work on every account type. Our link opens tradeify.co with Champ’s referral (<span class="term">?ref=CHAMP</span>). Tradeify’s own December promotion also takes 30%, through Dec 31, 2026, so CHAMP matches it rather than beating it.') +
      checkedTable([
        ['Nov 30, 2026', 'Tradeify’s checkout with code CHAMP', '30% off a 25K plan ($219 to $153.30)'],
        ['Dec 29, 2026', 'Tradeify’s checkout price preview with CHAMP, every plan', '30% off: a 50K Select from $174 to $121.80, a 10K Growth Gauntlet from ' + tr.gaunt.price[0] + ' to ' + off(tr.gaunt.price[0], tr.champ)],
        ['Dec 29, 2026', 'Tradeify’s site, pricing data and help center', 'List prices for every plan below; promo codes don’t apply to resets'],
      ]) },
    { id: 'prices', label: 'Prices', html:
      '<h2 id="prices">Tradeify prices with CHAMP, by size</h2>' +
      P('Every Tradeify plan is a one-time payment. Select’s price depends on the evaluation consistency rule you pick: 40% (the default), 30% (cheaper, 4-day minimum) or the 50% add-on (2-day minimum).') +
      H3('Growth Gauntlet', 'prices-gauntlet') +
      sizeTable('gg-price', tr.gaunt.sizes, 'One-time price', [
        ['Growth Gauntlet: list', tr.gaunt.price], ['Growth Gauntlet: with CHAMP', t30(tr.gaunt.price)],
        ['Five-pack bundle: list', tr.gaunt.pack], ['Five-pack bundle: with CHAMP', t30(tr.gaunt.pack)],
      ]) +
      H3('Select and Lightning', 'prices-select') +
      sizeTable('tr-price', tr.sizes, 'One-time price', [
        ['Select, 40% (default): list', tr.sel.price], ['Select, 40%: with CHAMP', t30(tr.sel.price)],
        ['Select, 30% option: list', tr.sel.price30], ['Select, 30%: with CHAMP', t30(tr.sel.price30)],
        ['Select, 50% add-on: list', tr.sel.price50], ['Select, 50%: with CHAMP', t30(tr.sel.price50)],
        ['Lightning (no evaluation): list', tr.lt.price], ['Lightning: with CHAMP', t30(tr.lt.price)],
      ]) +
      H3('Miami Plan V3', 'prices-miami') +
      sizeTable('mi-price', tr.miami.sizes, 'One-time price', [
        ['Soft DLL (default build): list', tr.miami.soft], ['Soft DLL: with CHAMP', t30(tr.miami.soft)],
        ['No DLL (default build): list', tr.miami.noDll], ['No DLL: with CHAMP', t30(tr.miami.noDll)],
      ], '“With CHAMP” is list minus 30%, the rate Tradeify’s own checkout price preview applied on Dec 29, 2026. Miami prices are its default builds (6% target and 80% split; 7% target on 50K); other Miami builds couldn’t be priced in the preview. List prices: tradeify.co and Tradeify’s pricing data, read ' + VERIFIED + '. Tradeify’s help-center pricing reference shows lower Growth Gauntlet figures, which are its December promotional prices, not list.') +
      P('<strong>Select 300K:</strong> ' + tr.k3.price + ' list with the default 40% rule (' + tr.k3.price30 + ' with the 30% option, ' + tr.k3.price50 + ' with the 50% add-on), so ' + off(tr.k3.price, tr.champ) + ' / ' + off(tr.k3.price30, tr.champ) + ' / ' + off(tr.k3.price50, tr.champ) + ' with CHAMP. It has no resets.') },
    { id: 'what-it-covers', label: 'What it covers', html:
      '<h2 id="what-it-covers">What the code covers</h2>' +
      table(['Item', 'Discounted with CHAMP?', 'Notes'], [
        ['Growth Gauntlet, Select and Lightning (every size)', 'Yes, 30%', 'Tradeify’s checkout price preview, Dec 29, 2026.'],
        ['Select 300K (every consistency option)', 'Yes, 30%', 'Same preview.'],
        ['Miami V3, default builds', 'Yes, 30%', 'Same preview; other Miami builds couldn’t be priced in it, so check the total.'],
        ['Five-pack bundles', 'Yes, 30% of the bundle price', 'The preview took CHAMP’s 30% off the five-pack price (a 25K Growth Gauntlet five-pack went from ' + tr.gaunt.pack[1] + ' to ' + off(tr.gaunt.pack[1], tr.champ) + '); Tradeify’s help center says bundles stack with promo codes.'],
        ['Activation', 'Nothing to discount', 'No activation fee on any plan.'],
        ['Resets', 'No', 'Tradeify: promo codes don’t apply to resets. Select ' + tr.sel.reset.join(' / ') + ' (40%, help center); the Growth Gauntlet, Lightning and the 300K have no resets.'],
        ['Elite-Only Mode', 'No', 'Tradeify gives traders in Elite-Only Mode no discounts.'],
      ]) +
      P('The code never changes the payout rules. Those are in ' + L('/firms/tradeify/payout-rules', 'Tradeify payout rules') + ' and our ' + L('/firms/tradeify', 'Tradeify review') + '.') },
    { id: 'how-to-use', label: 'How to use it', html:
      '<h2 id="how-to-use">How to use code CHAMP at Tradeify</h2>' +
      steps([
        '<strong>Open Tradeify through our link.</strong> It goes to tradeify.co with Champ’s referral.',
        '<strong>Pick the plan and size:</strong> Growth Gauntlet (' + range(tr.gaunt.sizes) + '), Select and its consistency option (25K–150K, plus the 300K), Lightning (25K–150K) or Miami V3 (' + range(tr.miami.sizes) + ').',
        '<strong>Make sure CHAMP is in the code field.</strong> Tradeify’s checkout can pre-fill a code of its own, so replace it with CHAMP, in capitals with no spaces.',
        '<strong>Check the total.</strong> It should be 30% below the list price in the tables above. If it isn’t, see the fixes below before you pay.',
      ]) },
    { id: 'not-working', label: 'Not working?', html:
      '<h2 id="not-working">Tradeify promo code not working? Check these</h2>' +
      UL([
        '<strong>The code field doesn’t show CHAMP:</strong> the CHAMP price applies only when CHAMP is the code on your order.',
        '<strong>Typo or space:</strong> type CHAMP yourself rather than pasting it.',
        '<strong>It’s a reset:</strong> Tradeify’s codes don’t apply to resets.',
        '<strong>It’s a non-default Miami build:</strong> those couldn’t be priced with CHAMP in Tradeify’s preview, so check the total.',
        '<strong>Your account is in Elite-Only Mode:</strong> Tradeify gives those traders no discounts.',
        '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP, with the figure and the date we checked it.',
        '<strong>Still stuck:</strong> contact Tradeify’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
      ]) +
      cta('tradeify', champLine('tradeify')) },
  ],
  faq: () => {
    const g50 = tr.gaunt.sizes.indexOf('50K'), m50 = tr.miami.sizes.indexOf('50K');
    return [
      { q: 'What is the Tradeify promo code?', a: 'CHAMP. Tradeify’s own checkout price preview took 30% off every plan with it on Dec 29, 2026 (a 50K Select went from $174 to $121.80). Check the total at checkout before you pay.' },
      { q: 'Is there a Tradeify discount code?', a: 'Yes: CHAMP takes 30% off every Tradeify plan, including the Growth Gauntlet, Select, Lightning and Miami (Tradeify’s checkout price preview, Dec 29, 2026). Promo codes don’t apply to resets.' },
      { q: 'How much is a 50K Tradeify account with code CHAMP?', a: 'At 30% off Tradeify’s list prices: Growth Gauntlet ' + off(tr.gaunt.price[g50], tr.champ) + ' (list ' + tr.gaunt.price[g50] + '), Select ' + off(tr.sel.price[1], tr.champ) + ' (' + tr.sel.price[1] + ', 40% option), Lightning ' + off(tr.lt.price[1], tr.champ) + ' (' + tr.lt.price[1] + ')' + (m50 >= 0 ? ' and Miami V3 ' + off(tr.miami.soft[m50], tr.champ) + ' (' + tr.miami.soft[m50] + ', soft DLL)' : '') + '. All one-time payments.' },
      { q: 'What is the cheapest Tradeify account with CHAMP?', a: TR_LOW.charAt(0).toUpperCase() + TR_LOW.slice(1) + '. All are one-time payments with no activation fee.' },
      { q: 'Do Tradeify promo codes work on resets?', a: 'No. Tradeify’s help center says promo and discount codes don’t apply to reset purchases. The Growth Gauntlet, Lightning and the Select 300K can’t be reset at all.' },
      { q: 'Does Tradeify have an activation fee?', a: 'No. Every Tradeify plan is a one-time payment with no activation fee and no monthly billing.' },
      { q: 'Can I use CHAMP on a Tradeify five-pack bundle?', a: 'Yes. Tradeify’s help center says bundles stack with promo codes, and its checkout preview took CHAMP’s 30% off the five-pack price on Dec 29, 2026: a 25K Growth Gauntlet five-pack went from ' + tr.gaunt.pack[1] + ' to ' + off(tr.gaunt.pack[1], tr.champ) + '.' },
      { q: 'Does Tradeify run its own December sale?', a: 'Yes. Tradeify’s own December promotion also takes 30%, through Dec 31, 2026, so CHAMP matches it rather than beating it. We publish only our own code, CHAMP.' },
      { q: 'Why is my Tradeify promo code not working?', a: 'The usual causes: a different code in the field (Tradeify’s checkout can pre-fill its own), a typo, a reset purchase, a non-default Miami build or an account in Elite-Only Mode. Type CHAMP in the code field and compare the total with the prices on this page.' },
      { q: 'Are the Tradeify codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish its figure only with its basis and the date we checked it.' },
    ];
  },
  related: () => [['/firms/tradeify', 'Tradeify review'], ['/firms/tradeify/payout-rules', 'Tradeify payout rules'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- Take Profit Trader promo code (Dec 2026; reworked Dec 29, 2026: 40% off the Test, from TPT's own price list) */
{
  url: '/firms/take-profit-trader/promo-code', firm: 'take-profit', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-12-29', stamp: '2026-12',
  title: 'Take Profit Trader Promo Code ({STAMP}): CHAMP, 40% Off',
  metaDesc: 'Take Profit Trader code CHAMP: TPT’s own price list priced every Test at 40% off on Dec 29, 2026. Intraday, Classic and EOD prices and the activation fee.',
  h1: 'Take Profit Trader Promo Code ({STAMP_LONG}): CHAMP for 40% Off',
  eyebrow: 'Take Profit Trader · Promo code',
  dek: 'Take Profit Trader’s own price list, loaded through our link on Dec 29, 2026, priced every Test at 40% off list with code CHAMP. Here are the Intraday, Classic and EOD Test prices with and without CHAMP (checked Dec 29, 2026), the activation fee that isn’t part of that price, how to apply the code and what we haven’t been able to confirm.',
  topCta: champLine('take-profit'),
  answer: () => {
    const i50 = tp.sizes.indexOf('50K');
    return [
      '<strong>Code: CHAMP</strong>, ' + tp.champ + '% off the Test. Take Profit Trader’s own price list, loaded through our link on Dec 29, 2026, priced every Test at ' + (100 - tp.champ) + '% of list: a 50K Intraday Test went from ' + tp.p.INTRADAY.price[i50] + ' to ' + tp.p.INTRADAY.champ[i50] + ' a month. We didn’t complete a checkout, so the checkout total is the final word.',
      '<strong>Plans:</strong> since Nov 23, 2026 TPT sells three plans, Intraday, Classic and EOD, each in 25K, 50K and 150K. The Test bills monthly until you pass: Intraday ' + range(tp.p.INTRADAY.price) + ', Classic ' + range(tp.p.CLASSIC.price) + ', EOD ' + range(tp.p.EOD.price) + ' a month (list).',
      '<strong>Activation:</strong> a one-time ' + tp.act + ' PRO activation fee after you pass. It isn’t part of the CHAMP price, and we haven’t confirmed whether CHAMP changes it.',
      '<strong>Not confirmed yet:</strong> whether the ' + tp.champ + '% comes off every monthly renewal or only the first month.',
      'The cheapest way in is a 25K Intraday Test: ' + tp.p.INTRADAY.price[0] + ' a month list, ' + tp.p.INTRADAY.champ[0] + ' with CHAMP.',
    ];
  },
  sections: () => {
    const P3 = tp.p;
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The Take Profit Trader promo code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with Take Profit Trader. Our link opens takeprofittrader.com with Champ’s referral (<span class="term">?referralCode=CHAMP</span>). On Dec 29, 2026 the price list TPT’s homepage loads through that link priced every Test, on every plan and size, at ' + (100 - tp.champ) + '% of list: ' + tp.champ + '% off. Opened with no code or a made-up one, the same price list showed no discount. TPT’s site banner still shows a flat-dollar figure for the code, but the price TPT’s own server returns is ' + tp.champ + '% off, so that is the figure we publish.') +
        checkedTable([
          ['Nov 30, 2026', 'takeprofittrader.com, opened through our link', 'A site banner for code CHAMP'],
          ['Dec 29, 2026', 'TPT’s price list, loaded through our link', 'Every Test at ' + (100 - tp.champ) + '% of list (' + tp.champ + '% off) on all three plans and sizes'],
          ['Dec 29, 2026', 'The same price list with no code or a made-up code', 'No discount'],
          ['Dec 29, 2026', 'TPT’s plans and help center', 'The Test prices, resets and activation fee below'],
          ['Not checked', 'TPT’s checkout with CHAMP', 'Whether the ' + tp.champ + '% repeats each month, and whether it changes the ' + tp.act + ' activation fee'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">Take Profit Trader prices by plan and size</h2>' +
        P('You buy the Test (the evaluation), billed monthly until you pass, then pay a one-time activation fee to start PRO, the funded stage. Targets (' + P3.CLASSIC.target.join(' / ') + ') and drawdowns (' + P3.CLASSIC.dd.join(' / ') + ') are the same on all three plans; the drawdown type and the daily loss limit differ.') +
        sizeTable('tpt-price', tp.sizes, 'Monthly Test', [
          ['Intraday: list', P3.INTRADAY.price], ['Intraday: with CHAMP', P3.INTRADAY.champ],
          ['Classic: list', P3.CLASSIC.price], ['Classic: with CHAMP', P3.CLASSIC.champ],
          ['EOD: list', P3.EOD.price], ['EOD: with CHAMP', P3.EOD.champ],
          ['PRO activation (after passing)', tp.act + ' one-time at every size'],
          ['Test reset: Intraday / Classic / EOD', tp.sizes.map((z, i) => P3.INTRADAY.testReset[i] + ' / ' + P3.CLASSIC.testReset[i] + ' / ' + P3.EOD.testReset[i])],
          ['PRO reset (up to 3): Intraday and Classic', P3.CLASSIC.proReset],
          ['PRO reset (up to 3): EOD', P3.EOD.proReset],
        ], 'List prices: takeprofittrader.com and TPT’s help center, read ' + VERIFIED + '. “With CHAMP”: the monthly Test prices TPT’s own price list returned through our link on Dec 29, 2026 (' + tp.champ + '% off list). TPT also resets a Test free at your next monthly renewal while the subscription stays active. Accounts bought before Nov 23, 2026, including 75K and 100K, keep their legacy rules and prices.') +
        table(['Plan', 'Drawdown', 'Daily loss limit', 'PRO daily profit limit'], [
          ['Intraday', esc(P3.INTRADAY.drawdown), 'None', P3.INTRADAY.profitLimit],
          ['Classic', esc(P3.CLASSIC.drawdown), 'None', P3.CLASSIC.profitLimit],
          ['EOD', esc(P3.EOD.drawdown), P3.EOD.dll.join(' / ') + ' (soft at or above the starting balance, hard below it)', P3.EOD.profitLimit],
        ], 'The PRO daily profit limit is not a payout cap: hitting it closes your positions and pauses trading until the next session.') },
      { id: 'what-it-covers', label: 'What it covers', html:
        '<h2 id="what-it-covers">What the code covers</h2>' +
        table(['Item', 'With CHAMP', 'Notes'], [
          ['Test (monthly evaluation)', tp.champ + '% off', 'TPT’s own price list via our link, Dec 29, 2026, on every plan and size.'],
          ['Later monthly renewals', 'Not confirmed', 'The Test bills monthly until you pass; check your second invoice.'],
          ['PRO activation (' + tp.act + ')', 'Not confirmed', 'One-time, after you pass. It isn’t part of the CHAMP price.'],
          ['Test and PRO resets', 'Not confirmed', 'TPT’s checkout says a code can apply to the first reset only or to all resets. A Test reset is also free at your next monthly renewal.'],
          ['Purchases made with credits', 'No', 'TPT’s checkout says promo codes don’t apply to credit purchases.'],
          ['A second code on the same account', 'No', 'TPT’s checkout says an account bought with a partner code can’t take another promo code.'],
        ]) +
        P('The code never changes the rules. How PRO withdrawals work (a buffer equal to the drawdown, 80/20 in PRO, 90/10 in PRO+) is covered in our ' + L('/firms/take-profit-trader#payout-rules', 'Take Profit Trader review') + '.') },
      { id: 'how-to-use', label: 'How to use it', html:
        '<h2 id="how-to-use">How to use code CHAMP at Take Profit Trader</h2>' +
        steps([
          '<strong>Open Take Profit Trader through our link.</strong> It goes to takeprofittrader.com with Champ’s referral, and the plan cards should show the CHAMP prices.',
          '<strong>Pick the plan and size:</strong> Intraday, Classic or EOD, in 25K, 50K or 150K.',
          '<strong>Enter CHAMP</strong> in the code field at checkout if it isn’t already applied, in capitals with no spaces. Use it on its own: an account bought with a partner code can’t take another code.',
          '<strong>Check the total</strong> for the month (' + (100 - tp.champ) + '% of the list price in the table above), and note the ' + tp.act + ' activation fee you will pay after passing.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">Take Profit Trader code not working? Check these</h2>' +
        UL([
          '<strong>No CHAMP prices on the cards:</strong> open TPT through our link so the referral is attached, then enter CHAMP at checkout.',
          '<strong>The code field doesn’t show CHAMP:</strong> the ' + tp.champ + '% applies only when CHAMP is the code on your order.',
          '<strong>Another code is already on the account:</strong> TPT’s checkout says an account bought with a partner code can’t take another promo code.',
          '<strong>You are paying with credits:</strong> TPT’s promo codes don’t apply to credit purchases.',
          '<strong>Typo or space:</strong> type CHAMP yourself rather than pasting it.',
          '<strong>It’s a renewal, reset or activation fee:</strong> we haven’t confirmed how CHAMP applies to those.',
          '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP, with the figure, its basis and the date we checked it.',
          '<strong>Still stuck:</strong> contact TPT’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
        ]) +
        cta('take-profit', champLine('take-profit')) },
    ];
  },
  faq: () => {
    const i50 = tp.sizes.indexOf('50K');
    return [
      { q: 'What is the Take Profit Trader promo code?', a: 'CHAMP. Take Profit Trader’s own price list, loaded through our link on Dec 29, 2026, priced every Test at ' + tp.champ + '% off list. Check the total at checkout before you pay.' },
      { q: 'How much does code CHAMP take off at Take Profit Trader?', a: tp.champ + '% off the monthly Test, per TPT’s own price list on Dec 29, 2026: Intraday ' + tp.p.INTRADAY.champ.join(' / ') + ', Classic ' + tp.p.CLASSIC.champ.join(' / ') + ' and EOD ' + tp.p.EOD.champ.join(' / ') + ' a month for 25K / 50K / 150K. TPT’s site banner shows a flat-dollar figure, but the price TPT’s server returns is ' + tp.champ + '% off. We haven’t confirmed whether it applies to every renewal.' },
      { q: 'How much is a Take Profit Trader Test?', a: 'Monthly list prices since Nov 23, 2026: Intraday ' + tp.p.INTRADAY.price.join(' / ') + ', Classic ' + tp.p.CLASSIC.price.join(' / ') + ' and EOD ' + tp.p.EOD.price.join(' / ') + ' for 25K / 50K / 150K, plus a one-time ' + tp.act + ' activation fee after you pass.' },
      { q: 'What does it cost to get funded at Take Profit Trader with CHAMP?', a: 'If you pass in the first month and the activation fee is charged in full: a 50K Intraday Test at ' + tp.p.INTRADAY.champ[i50] + ' plus the ' + tp.act + ' activation fee comes to ' + fmt(num(tp.p.INTRADAY.champ[i50]) + num(tp.act)) + ', and a 50K Classic to ' + fmt(num(tp.p.CLASSIC.champ[i50]) + num(tp.act)) + ' (our arithmetic). Each extra month adds another Test payment.' },
      { q: 'Does Take Profit Trader charge an activation fee?', a: 'Yes: a one-time ' + tp.act + ' PRO activation fee after you pass the Test. It isn’t part of the CHAMP price, and we haven’t confirmed whether CHAMP changes it.' },
      { q: 'Is Take Profit Trader a monthly subscription?', a: 'The Test is: it bills monthly until you pass. PRO and PRO+ have no monthly fee.' },
      { q: 'Which Take Profit Trader plan is cheapest?', a: 'Intraday, at ' + tp.p.INTRADAY.price.join(' / ') + ' a month (list) or ' + tp.p.INTRADAY.champ.join(' / ') + ' with CHAMP. It uses an intraday trailing drawdown at every stage; Classic is end-of-day in the Test, and EOD is end-of-day throughout but adds a daily loss limit.' },
      { q: 'Why is my Take Profit Trader code not working?', a: 'Open TPT through our link so the referral and the CHAMP prices show, type CHAMP in the code field and check the total. An account bought with another partner code can’t take CHAMP, codes don’t apply to credit purchases, and we haven’t confirmed how CHAMP applies to renewals, resets or the activation fee.' },
      { q: 'Are the Take Profit Trader codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish its figure only with its basis and date.' },
    ];
  },
  related: () => [['/firms/take-profit-trader', 'Take Profit Trader review'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- My Funded Futures promo code (Dec 2026; reworked Dec 29, 2026: the dated checkout observation, Rapid DLL, Signature on Tradovate) */
{
  url: '/firms/my-funded-futures/promo-code', firm: 'my-funded-futures', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-12-29', stamp: '2026-12',
  title: 'My Funded Futures (MFFU) Promo Code ({STAMP}): CHAMP',
  metaDesc: 'MFFU promo code CHAMP, checked Dec 29, 2026: My Funded Futures Rapid, Rapid EOD, Pro, Builder and Signature prices by size, and what to check.',
  h1: 'My Funded Futures Promo Code ({STAMP_LONG}): CHAMP',
  eyebrow: 'My Funded Futures · Promo code',
  dek: 'Use code CHAMP at My Funded Futures’ checkout: through our link, MFF fills it in for you. Here is what MFF’s checkout showed on Dec 29, 2026, every MFF list price by plan and size (checked Dec 29, 2026), how to apply the code and what to check before you pay.',
  topCta: champLine('my-funded-futures'),
  answer: () => [
    '<strong>Code: CHAMP.</strong> Open MFF through our link and the code is filled in at checkout; you can also type it yourself.',
    MFF_OBS,
    '<strong>One-time plans:</strong> every MFF plan has been a one-time purchase since August 2026, with no activation fee.',
    '<strong>Signature on Tradovate</strong> costs ' + mf.sig.tvExtra + ' more than on Hyperprop, and MFF adds that platform fee after the code, at full price.',
    '<strong>Not verified:</strong> whether a code applies to resets (MFF’s catalog sets most reset fees equal to the list price), and whether returning customers see the same amount.',
    'The lowest list price for a standard 25K account is the ' + mf.low25.name + ' at ' + mf.low25.price + ', then ' + mf.low25.next[0] + ' at ' + mf.low25.next[1] + '.',
  ],
  sections: () => {
    const cols = ['25K', '50K', '100K', '150K'];
    const by = (sizes, prices) => cols.map((z) => { const i = sizes.indexOf(z); return i < 0 ? '—' : prices[i]; });
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The My Funded Futures promo code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with My Funded Futures (MFFU). Our link opens MFF’s checkout with Champ’s referral attached and CHAMP filled in; the checkout starts on a Signature 10K on Tradovate, so pick your own plan. We don’t publish a fixed CHAMP figure for MFF; this is what its checkout showed when we checked:') +
        callout('', 'What MFF’s checkout showed on Dec 29, 2026', '<p>' + MFF_OBS + '</p>') +
        checkedTable([
          ['Dec 29, 2026', 'MFF’s checkout, opened through our link', 'CHAMP filled in for us; the result is in the box above'],
          ['Dec 29, 2026', 'MFF’s plan pages, help center and catalog', 'List prices for every plan and size below; all plans one-time, no activation fee'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">My Funded Futures prices by plan and size</h2>' +
        P('List prices before any code. Every plan is a one-time purchase with no activation fee.') +
        sizeTable('mff-price', cols, 'One-time price (list)', [
          ['Rapid (daily payouts)', by(mf.rapid.sizes, mf.rapid.price)],
          ['Rapid, optional DLL version', by(mf.rapid.sizes, mf.rapid.dllPrice)],
          ['Rapid EOD', by(mf.eod.sizes, mf.eod.price)],
          ['Rapid EOD, DLL version', by(mf.eod.sizes, mf.eod.dllPrice)],
          ['Pro (payouts every 14 days)', by(mf.pro.sizes, mf.pro.price)],
          ['Pro 50K One-Day', by(['50K'], [mf.pro.oneDayPrice])],
          ['Builder (path to a live account)', by(mf.builder.sizes, mf.builder.price)],
          ['Builder 50K, $1,500 max-loss version', by(['50K'], [mf.builder.v50])],
        ], 'Source: MFF’s plan pages and catalog, read ' + VERIFIED + '. Rapid’s optional DLL version adds a ' + mf.rapid.dll.join(' / ') + ' daily loss limit. The Pro 50K One-Day has a $4,000 target and a 1-day minimum. Resets: MFF’s catalog sets Rapid, Rapid EOD, Pro and Builder resets equal to the list price.') +
        H3('Signature (micros only)', 'signature') +
        sizeTable('mff-sig', mf.sig.sizes, 'Signature', [
          ['Hyperprop: one-time (list)', mf.sig.price],
          ['Tradovate: one-time (list)', mf.sig.priceTv],
          ['90/10 split upgrade (Hyperprop)', mf.sig.up90],
          ['95/5 split upgrade (Hyperprop)', mf.sig.up95],
          ['Reset: Hyperprop', mf.sig.reset],
          ['Reset: Tradovate', mf.sig.resetTv],
        ], 'Signature (formerly Studio) is micros only, with a static drawdown, no daily loss limit, no consistency rule and payouts any time. It pays 80/20 in sim unless you buy a split upgrade (sold since Dec 17, 2026). Tradovate adds a ' + mf.sig.tvExtra + ' platform fee, split upgrades included, and MFF adds it after the code, at full price.') +
        P('<strong>Studio Instant:</strong> MFF also sells straight-to-sim-funded 5K and 10K accounts, but only to traders who have passed an MFF evaluation or held a sim-funded account. It isn’t clear whether CHAMP applies to them, so check the total.') },
      { id: 'what-to-check', label: 'What to check', html:
        '<h2 id="what-to-check">What to check at checkout</h2>' +
        table(['Item', 'What we know', 'Notes'], [
          ['Evaluations (Rapid, Rapid EOD, Pro, Builder, Signature)', 'CHAMP is filled in through our link', 'The total MFF shows at checkout is what you pay. MFF applies its best public offer, so the amount can change.'],
          ['Signature on Tradovate', mf.sig.tvExtra + ' platform fee', 'Added after the code, at full price.'],
          ['Studio Instant', 'Not clear', 'Only for traders who passed an MFF evaluation or held a sim-funded account; check the total.'],
          ['Activation', 'No fee', 'None on any MFF plan.'],
          ['Resets', 'Not verified', 'Catalog reset fees equal the list price on Rapid, Rapid EOD, Pro and Builder.'],
          ['Returning customers', 'Not verified', 'MFF may give a returning buyer a different amount; check the total.'],
          ['Renewals', 'None', 'All plans are one-time purchases.'],
          ['Paying in crypto', 'Not accepted', 'MFF stopped taking crypto payments on Dec 11, 2026.'],
        ]) +
        P('The code never changes the rules. How each MFF plan pays out is covered in our ' + L('/firms/my-funded-futures#payout-rules', 'My Funded Futures review') + '.') },
      { id: 'how-to-use', label: 'How to use it', html:
        '<h2 id="how-to-use">How to use code CHAMP at My Funded Futures</h2>' +
        steps([
          '<strong>Open MFF through our link.</strong> It opens MFF’s checkout with Champ’s referral attached and CHAMP filled in.',
          '<strong>Pick the plan, size and platform:</strong> Rapid (with or without the DLL), Rapid EOD, Pro, Builder or Signature (Hyperprop or Tradovate).',
          '<strong>Make sure CHAMP is still in the code field</strong> after you change plans, in capitals with no spaces.',
          '<strong>Check the total</strong> against the list price above before you pay.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">MFF promo code not working? Check these</h2>' +
        UL([
          '<strong>The code field doesn’t show CHAMP:</strong> open MFF through our link and type CHAMP yourself.',
          '<strong>Typo or space:</strong> type CHAMP rather than pasting it.',
          '<strong>The Signature total is ' + mf.sig.tvExtra + ' higher:</strong> that is Tradovate’s platform fee, added after the code.',
          '<strong>It’s a reset or Studio Instant:</strong> we haven’t verified that codes apply to those.',
          '<strong>You have bought from MFF before:</strong> MFF may give a returning buyer a different amount.',
          '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP, with what we saw and when.',
          '<strong>Still stuck:</strong> contact MFF’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
        ]) +
        cta('my-funded-futures', champLine('my-funded-futures')) },
    ];
  },
  faq: () => [
    { q: 'What is the MFFU promo code?', a: 'CHAMP, PropChamps’ partner code at My Funded Futures. Through our link MFF fills it in at checkout; check the total before you pay.' },
    { q: 'How much does code CHAMP take off at My Funded Futures?', a: MFF_OBS + ' We don’t publish a fixed figure for MFF.' },
    { q: 'How much is a My Funded Futures account?', a: 'List prices, one-time: Rapid ' + mf.rapid.price.join(' / ') + ' (25K–150K; DLL version ' + mf.rapid.dllPrice.join(' / ') + '), Rapid EOD ' + mf.eod.price.join(' / ') + ' (25K/50K), Pro ' + mf.pro.price.join(' / ') + ' (50K–150K), Builder ' + mf.builder.price.join(' / ') + ' (25K–150K) and Signature ' + mf.sig.price.join(' / ') + ' (' + mf.sig.sizes.join(' / ') + ' micros, Hyperprop), per MFF on ' + VERIFIED + '.' },
    { q: 'What is the cheapest My Funded Futures account?', a: 'At 25K, the ' + mf.low25.name + ' at ' + mf.low25.price + ' list, then ' + mf.low25.next[0] + ' at ' + mf.low25.next[1] + '. Signature’s smallest account, a ' + mf.sig.sizes[0] + ' micros account, lists at ' + mf.sig.price[0] + ' on Hyperprop.' },
    { q: 'Does MFF Signature cost more on Tradovate?', a: 'Yes, ' + mf.sig.tvExtra + ' more: ' + mf.sig.priceTv.join(' / ') + ' on Tradovate against ' + mf.sig.price.join(' / ') + ' on Hyperprop (' + mf.sig.sizes.join(' / ') + '). MFF adds the platform fee after the code, at full price.' },
    { q: 'Is My Funded Futures monthly or one-time?', a: 'One-time. MFF moved every plan to a one-time purchase in August 2026, with no monthly renewals.' },
    { q: 'Does My Funded Futures charge an activation fee?', a: 'No. There is no activation fee on any MFF plan.' },
    { q: 'Do MFF promo codes work on resets?', a: 'We haven’t verified it. MFF’s catalog sets Rapid, Rapid EOD, Pro and Builder reset fees equal to the list price.' },
    { q: 'Why is my MFF promo code not working?', a: 'Open MFF through our link, make sure CHAMP is in the code field and compare the total with the list prices on this page. On Signature, Tradovate adds a ' + mf.sig.tvExtra + ' fee after the code. The total MFF shows at checkout is what you pay.' },
    { q: 'Are the MFFU codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish only what we saw at checkout and when.' },
  ],
  related: () => [['/firms/my-funded-futures', 'My Funded Futures review'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- Top One promo code (Dec 2026; reworked Dec 29, 2026: the dated checkout-preview observation, X-ZERO) */
{
  url: '/firms/top-one-futures/promo-code', firm: 'top-one-futures', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-12-29', stamp: '2026-12',
  title: 'Top One Futures Promo Code ({STAMP}): Code CHAMP',
  metaDesc: 'Top One Futures promo code CHAMP, checked Dec 29, 2026: Elite Access, Elite Daily, Instant Sim, Ignite and X-ZERO prices by size, plus activation fees.',
  h1: 'Top One Futures Promo Code ({STAMP_LONG}): Code CHAMP',
  eyebrow: 'Top One Futures · Promo code',
  dek: 'Use code CHAMP at Top One Futures’ checkout, which shows the price with it before you open an account. Here is what that preview showed on Dec 29, 2026, Top One’s list prices for every plan and size (checked Dec 29, 2026), the activation fees and what to check before you pay.',
  topCta: champLine('top-one-futures'),
  answer: () => [
    '<strong>Code: CHAMP.</strong> Enter it in the promo box at Top One’s checkout, which shows the total with the code before you open an account.',
    TO_OBS,
    '<strong>Compare the total:</strong> Top One runs its own sales too, and on some plans they can come out lower than CHAMP.',
    '<strong>Lowest entry:</strong> Elite Access. Top One’s help center lists the evaluation at ' + to.ea.fee + ' at every size, though its checkout showed ' + range(to.ea.checkout) + ' before any code on Dec 29, 2026; an activation fee of ' + range(to.ea.activation) + ' follows after you pass.',
    '<strong>Elite Daily</strong> lists at ' + range(to.ed.price) + '. Top One’s checkout sold it as a one-time fee by default on Dec 29, 2026, while its help center still describes monthly billing.',
    '<strong>No evaluation:</strong> Instant Sim Funded (' + range(to.ins.price) + '), Ignite (' + range(to.ig.price) + ') and the limited LaunchPad X-ZERO (' + to.xz.priceIntraday[0] + '–' + to.xz.priceEod[to.xz.priceEod.length - 1] + ') are one-time purchases with no resets.',
  ],
  sections: () => [
    { id: 'the-code', label: 'The code', html:
      '<h2 id="the-code">The Top One Futures promo code: CHAMP</h2>' +
      P('CHAMP is PropChamps’ partner code with Top One Futures. Our link opens toponefutures.com with Champ’s referral attached; you enter CHAMP in the promo box at checkout, which invites partner codes. Top One’s checkout previews the price with a code before you open an account, so you can see the total before you sign up. We don’t publish a fixed CHAMP figure for Top One; this is what the preview showed when we checked:') +
      callout('', 'What Top One’s checkout preview showed on Dec 29, 2026', '<p>' + TO_OBS + '</p>') +
      checkedTable([
        ['Dec 29, 2026', 'Top One’s checkout preview with CHAMP', 'Recognised as a partner code and priced the same as Top One’s holiday sale (examples in the box above)'],
        ['Dec 29, 2026', 'Top One’s site and help center', 'List prices, activation fees and plan rules below'],
        ['Not checked', 'A completed Top One order with CHAMP', 'The preview is Top One’s own price engine, not a finished purchase'],
      ]) },
    { id: 'prices', label: 'Prices', html:
      '<h2 id="prices">Top One Futures prices by plan and size</h2>' +
      sizeTable('to-price', to.sizes, 'List price', [
        ['Elite Access: evaluation (help center and homepage)', to.ea.fee + ' at every size'],
        ['Elite Access: evaluation at checkout before any code', to.ea.checkout],
        ['Elite Access: activation after passing', to.ea.activation],
        ['Elite Access Intraday: activation', to.ea.intradayActivation],
        ['Elite Daily (billing: see note)', to.ed.price],
        ['Elite Daily: evaluation reset (follows the current price)', to.ed.evalReset],
        ['Instant Sim Funded (one-time)', to.ins.price],
        ['Ignite (one-time)', to.ig.price],
        ['LaunchPad X-ZERO (one-time, EOD / intraday drawdown)', to.sizes.map((z) => { const i = to.xz.sizes.indexOf(z); return i < 0 ? '—' : to.xz.priceEod[i] + ' / ' + to.xz.priceIntraday[i]; })],
      ], 'List prices before any code: toponefutures.com and Top One’s help center, read ' + VERIFIED + '. Top One’s help center lists the Elite Access evaluation at ' + to.ea.fee + ', but its checkout showed ' + range(to.ea.checkout) + ' before any code that day (its homepage shows those prices struck through to ' + to.ea.fee + '). Elite Daily: Top One’s checkout sold it as a one-time fee by default that day, while its help center still describes a monthly subscription; its evaluation reset follows the current price (the figures above are its homepage’s). Elite Access resets: ' + to.ea.evalReset + ' for the evaluation, ' + to.ea.fundedReset + ' funded. Instant Sim Funded, Ignite and X-ZERO can’t be reset. The optional No-DLL add-on was discontinued on Nov 30, 2026.') +
      P('Every plan pays 90/10 on sim-funded accounts. X-ZERO is a limited LaunchPad release: Top One showed ' + to.xz.left + '. How each plan pays out is in ' + L('/firms/top-one-futures/payout-rules', 'Top One Futures payout rules') + '.') },
    { id: 'what-to-check', label: 'What to check', html:
      '<h2 id="what-to-check">What to check at checkout</h2>' +
      table(['Item', 'What we know', 'Notes'], [
        ['Evaluation or one-time price', 'Check the total in the preview', 'Top One’s checkout shows the price with CHAMP before you open an account. On Dec 29, 2026 it matched Top One’s holiday sale, which ends Dec 31, 2026.'],
        ['After Dec 31, 2026', 'Not verified', 'What CHAMP does once Top One’s holiday sale ends; check the preview again.'],
        ['Elite Access activation (' + range(to.ea.activation) + ')', 'Not verified', 'Paid after you pass; check whether a code changes it.'],
        ['Elite Daily billing', 'Unsettled', 'One-time by default at Top One’s checkout on Dec 29, 2026; monthly per its help center. Check the checkout before you pay.'],
        ['Resets', 'Not verified', 'Elite Access ' + to.ea.evalReset + ' evaluation reset; none on Instant Sim Funded, Ignite or X-ZERO.'],
        ['Purchase cap', '60 per 30 days', 'Every program counts, resets and bonus accounts included; accounts bought over the limit may be closed and their profits forfeited.'],
      ]) },
    { id: 'which-plan', label: 'Which plan', html:
      '<h2 id="which-plan">Which Top One plan to buy</h2>' +
      cards([
        { tag: 'Lowest entry fee', title: 'Elite Access', good: 'a low entry fee, a 1-day minimum and 30 days to pass, with no evaluation DLL or consistency rule.', watch: 'the ' + range(to.ea.activation) + ' activation fee after passing and 40% funded consistency.' },
        { tag: 'Daily payouts', title: 'Elite Daily', good: 'requests every 24 hours once funded, with no funded consistency rule.', watch: 'a 40% evaluation rule and unsettled billing.' },
        { tag: 'No evaluation', title: 'Instant Sim Funded', good: 'skipping the evaluation, with caps of ' + range(to.ins.cap) + ' per request.', watch: 'a high one-time price (' + range(to.ins.price) + ' list; only the limited X-ZERO’s end-of-day build costs more) and 20% consistency.' },
        { tag: 'No evaluation, lower price', title: 'Ignite', good: 'the cheaper way to skip the evaluation.', watch: '15% consistency and caps of ' + range(to.ig.cap) + '.' },
        { tag: 'Limited release', title: 'LaunchPad X-ZERO', good: 'no evaluation and no consistency rule, in ' + to.xz.sizes.join(' or ') + '.', watch: '7 winning days per payout, 1 / 2 minis and a fixed batch of accounts.' },
      ]) },
    { id: 'how-to-use', label: 'How to use it', html:
      '<h2 id="how-to-use">How to use code CHAMP at Top One Futures</h2>' +
      steps([
        '<strong>Open Top One through our link.</strong> It goes to toponefutures.com with Champ’s referral attached.',
        '<strong>Pick the plan and size:</strong> Elite Access (EOD or Intraday), Elite Daily, Instant Sim Funded, Ignite or the limited LaunchPad X-ZERO.',
        '<strong>Enter CHAMP</strong> in the promo box at checkout, in capitals with no spaces. The preview shows the total before you open an account.',
        '<strong>Check the total and the billing</strong> (one-time or monthly) before you pay.',
      ]) },
    { id: 'not-working', label: 'Not working?', html:
      '<h2 id="not-working">Top One promo code not working? Check these</h2>' +
      UL([
        '<strong>The code field doesn’t show CHAMP:</strong> type it yourself, in capitals with no spaces.',
        '<strong>The total changed after Dec 31, 2026:</strong> CHAMP priced the same as Top One’s holiday sale on Dec 29, and that sale ends Dec 31.',
        '<strong>The plan looks different:</strong> Top One’s sales can change prices and some Elite Access terms on its site; the checkout shows what you are buying.',
        '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP.',
        '<strong>Still stuck:</strong> contact Top One’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
      ]) +
      cta('top-one-futures', champLine('top-one-futures')) },
  ],
  faq: () => [
    { q: 'What is the Top One Futures promo code?', a: 'CHAMP, PropChamps’ partner code at Top One Futures. Top One’s checkout shows the total with it before you open an account. ' + TO_OBS },
    { q: 'Is there a Top One Futures coupon code?', a: 'Use CHAMP, PropChamps’ partner code: enter it in the promo box at Top One’s checkout and check the total in the preview before you pay. Top One runs its own sales too, and on some plans they can come out lower, so compare the total.' },
    { q: 'Do you need an account to see the price with CHAMP at Top One?', a: 'No. Top One’s checkout previews the price with a code before you open an account, so you can check the total first.' },
    { q: 'How much is a Top One Futures account?', a: 'List prices on ' + VERIFIED + ': Elite Access ' + to.ea.fee + ' per Top One’s help center (' + to.ea.checkout.join(' / ') + ' at checkout before any code) plus ' + to.ea.activation.join(' / ') + ' activation after passing; Elite Daily ' + to.ed.price.join(' / ') + '; Instant Sim Funded ' + to.ins.price.join(' / ') + '; Ignite ' + to.ig.price.join(' / ') + ' (25K / 50K / 100K / 150K).' },
    { q: 'Does Top One Futures have an activation fee?', a: 'Elite Access does: ' + to.ea.activation.join(' / ') + ' after you pass (' + to.ea.intradayActivation.join(' / ') + ' on Elite Access Intraday). Elite Daily has none, and Instant Sim Funded, Ignite and X-ZERO are one-time purchases.' },
    { q: 'Is Top One Elite Daily monthly or one-time?', a: 'Top One’s own pages disagree. Its checkout sold Elite Daily as a one-time fee by default on Dec 29, 2026, while its help center still describes a monthly subscription. Check the billing at checkout.' },
    { q: 'What is Top One X-ZERO?', a: 'Top One’s current limited LaunchPad release (LP-05): an instant-funded ' + to.xz.sizes.join(' or ') + ' account with no evaluation and no consistency rule, ' + to.xz.priceEod.join(' / ') + ' one-time with the EOD drawdown or ' + to.xz.priceIntraday.join(' / ') + ' with the intraday drawdown (list). Top One showed ' + to.xz.left + '.' },
    { q: 'Is the Top One No-DLL add-on still available?', a: 'No. Top One discontinued the optional No-DLL add-on on Nov 30, 2026; accounts bought with it keep it.' },
    { q: 'Why is my Top One promo code not working?', a: 'Type CHAMP yourself in the promo box, check that the plan and size are what you meant to buy and compare the total in the preview with the list prices on this page. After Dec 31, 2026 the amount may differ from what we saw on Dec 29.' },
    { q: 'Are the Top One codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code.' },
  ],
  related: () => [['/firms/top-one-futures', 'Top One Futures review'], ['/firms/top-one-futures/payout-rules', 'Top One Futures payout rules'], ['/deals', 'Every firm’s CHAMP code'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- FundedNext promo code (Dec 2026; reworked Dec 29, 2026: Direct repricing, first-purchase offer, FundedNext's own partner-code wording) */
{
  url: '/firms/fundednext/promo-code', firm: 'fundednext', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-12-29', stamp: '2026-12',
  title: 'FundedNext Futures Promo Code ({STAMP}): Code CHAMP',
  metaDesc: 'FundedNext Futures promo code CHAMP: what FundedNext’s help center says partner codes get, plus Flex, Rapid and Direct prices by size (Dec 29, 2026).',
  h1: 'FundedNext Futures Promo Code ({STAMP_LONG}): Code CHAMP',
  eyebrow: 'FundedNext · Promo code',
  dek: 'CHAMP is PropChamps’ partner code at FundedNext. Here is what FundedNext’s own help center says partner codes get, FundedNext Futures’ list and offer prices for Flex, Rapid and Direct (checked Dec 29, 2026; Direct was repriced on Dec 18) and what to check at checkout.',
  topCta: champLine('fundednext'),
  answer: () => [
    '<strong>Code: CHAMP</strong>, PropChamps’ partner code at FundedNext. Enter it at checkout.',
    '<strong>What FundedNext says:</strong> its help center tells partners, “' + FN_QUOTE + '” (' + SRC(FN_SRC, 'Referral Codes, Links &amp; Campaigns') + '). We haven’t confirmed CHAMP’s total at checkout, so check it before you pay.',
    '<strong>Offer prices:</strong> ' + FN_FLEX + ' (' + SRC(FN_FLEX_SRC, 'FundedNext help center') + ')',
    '<strong>One-time fees,</strong> no activation fee. List prices: Flex ' + range(fnx.flex.list) + ', Rapid ' + range(fnx.rp.list) + ', Direct ' + range(fnx.direct.list) + '. On a new futures user’s first purchase FundedNext prices a 50K Flex at ' + fnx.flex.offer[0] + ' (' + fnx.flex.after[0] + ' after that).',
    '<strong>Direct was repriced on Dec 18, 2026:</strong> a 50K Direct is now ' + fnx.direct.offer[0] + ' on a new user’s first purchase and ' + fnx.direct.after[0] + ' after (list ' + fnx.direct.list[0] + ').',
  ],
  sections: () => [
    { id: 'the-code', label: 'The code', html:
      '<h2 id="the-code">The FundedNext Futures promo code: CHAMP</h2>' +
      P('CHAMP is PropChamps’ partner code at FundedNext. Our link opens fundednext.com with Champ’s referral attached; per FundedNext’s help center, a partner link applies the partner’s code for 24 hours, and one partner code works on both its CFD and futures programs. Enter CHAMP at checkout if it isn’t already there.') +
      callout('', 'FundedNext’s help center on partner codes', '<p>“' + FN_QUOTE + '” (' + SRC(FN_SRC, 'helpfutures.fundednext.com, Referral Codes, Links &amp; Campaigns') + '). We haven’t confirmed CHAMP’s total at checkout.</p>') +
      P(FN_FLEX + ' (' + SRC(FN_FLEX_SRC, 'helpfutures.fundednext.com') + ') That is FundedNext’s own wording, not a checkout test of ours.') +
      checkedTable([
        ['Dec 29, 2026', 'FundedNext’s help center (partner codes article)', 'The partner-code wording quoted above'],
        ['Dec 29, 2026', 'FundedNext’s Flex offer article (updated Dec 15, 2026)', 'Its offer prices apply with an official or a partner coupon'],
        ['Dec 29, 2026', 'FundedNext Futures pricing (help center and fundednext.com)', 'List, offer and later prices for Flex, Rapid and Direct below; Direct repriced Dec 18, 2026'],
        ['Not checked', 'FundedNext’s checkout with CHAMP', 'The total CHAMP produces'],
      ]) },
    { id: 'prices', label: 'Prices', html:
      '<h2 id="prices">FundedNext Futures prices by plan and size</h2>' +
      P('Every FundedNext Futures account is a one-time fee with no activation fee. FundedNext publishes three prices for each: the list price, an offer price for a new futures user’s first purchase and the price for later purchases.') +
      H3('Flex (50K–150K)', 'prices-flex') +
      sizeTable('fn-flex', fnx.flex.sizes, 'Flex', [
        ['List', fnx.flex.list], ['Offer price (a new futures user’s first purchase)', fnx.flex.offer], ['Later purchases', fnx.flex.after], ['Reset (challenge only)', fnx.flex.reset],
      ]) +
      H3('Rapid (25K–100K)', 'prices-rapid') +
      sizeTable('fn-rapid', fnx.rp.sizes, 'Rapid', [
        ['List', fnx.rp.list], ['Offer price (a new futures user’s first purchase)', fnx.rp.offer], ['Later purchases: Rapid Pro', fnx.rp.after], ['Later purchases: Rapid Daily', fnx.rd.after],
        ['Reset: Rapid Pro', fnx.rp.reset], ['Reset: Rapid Pro with the DLL add-on', fnx.rp.resetDll], ['Reset: Rapid Daily', fnx.rd.reset],
      ]) +
      H3('Direct (50K–150K, no challenge)', 'prices-direct') +
      sizeTable('fn-direct', fnx.direct.sizes, 'Direct', [
        ['List', fnx.direct.list], ['Offer price (a new user’s first purchase)', fnx.direct.offer], ['Later purchases', fnx.direct.after], ['Reset', 'None (no resets)'],
      ], 'Source: FundedNext’s help center pricing articles and fundednext.com, read ' + VERIFIED + '. FundedNext repriced Direct on Dec 18, 2026. Its Flex offer article (Dec 15, 2026) gives the offer price on a new futures user’s first purchase only, though an older FundedNext price table still says first 2 purchases on Flex. Rapid Pro’s optional DLL add-on lowers its price. These are FundedNext’s published prices; we haven’t confirmed what CHAMP produces at checkout.') +
      P('How each plan pays out is covered in our ' + L('/firms/fundednext#payout-rules', 'FundedNext review') + '.') },
    { id: 'what-to-check', label: 'What to check', html:
      '<h2 id="what-to-check">What to check at checkout</h2>' +
      table(['Item', 'What we know', 'Notes'], [
        ['Challenge or Direct price', 'Enter CHAMP and check the total', 'See FundedNext’s own wording on partner codes above; we haven’t confirmed CHAMP’s total.'],
        ['First purchase vs later', 'Prices differ', 'The offer price applies to a new futures user’s first purchase; later purchases cost more.'],
        ['Activation', 'No fee', 'None on Flex, Rapid or Direct.'],
        ['Resets', 'Not verified', 'Challenge phase only; Direct has no resets.'],
      ]) },
    { id: 'how-to-use', label: 'How to use it', html:
      '<h2 id="how-to-use">How to use code CHAMP at FundedNext</h2>' +
      steps([
        '<strong>Open FundedNext through our link.</strong> It goes to fundednext.com with Champ’s referral attached.',
        '<strong>Choose Futures,</strong> then the plan and size: Flex, Rapid (Pro or Daily) or Direct.',
        '<strong>Make sure CHAMP is in the code field,</strong> in capitals with no spaces.',
        '<strong>Check the total</strong> against the prices above before you pay.',
      ]) },
    { id: 'not-working', label: 'Not working?', html:
      '<h2 id="not-working">FundedNext promo code not working? Check these</h2>' +
      UL([
        '<strong>The code field doesn’t show CHAMP:</strong> type it yourself, in capitals with no spaces.',
        '<strong>The price is higher than you expected:</strong> the offer price applies to a new futures user’s first purchase only.',
        '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP.',
        '<strong>Still stuck:</strong> contact FundedNext’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
      ]) +
      cta('fundednext', champLine('fundednext')) },
  ],
  faq: () => [
    { q: 'What is the FundedNext Futures promo code?', a: 'CHAMP, PropChamps’ partner code at FundedNext. FundedNext’s help center tells partners: “' + FN_QUOTE + '” We haven’t confirmed CHAMP’s total at checkout, so check it before you pay.' },
    { q: 'Does code CHAMP get FundedNext’s offer price?', a: 'FundedNext’s own wording says partner coupons qualify. ' + FN_FLEX + ' We haven’t confirmed CHAMP’s total at checkout.' },
    { q: 'Does a FundedNext forex code work on futures?', a: 'FundedNext’s help center says one partner code works on both its CFD and futures programs, so CHAMP can be used on FundedNext Futures.' },
    { q: 'How much is a FundedNext Futures account?', a: 'List prices: Flex ' + fnx.flex.list.join(' / ') + ' (50K–150K), Rapid ' + fnx.rp.list.join(' / ') + ' (25K–100K) and Direct ' + fnx.direct.list.join(' / ') + ' (50K–150K). FundedNext publishes lower offer prices for a new futures user’s first purchase, for example ' + fnx.flex.offer.join(' / ') + ' on Flex.' },
    { q: 'How much is FundedNext Direct now?', a: 'FundedNext repriced Direct on Dec 18, 2026: ' + fnx.direct.list.join(' / ') + ' list, ' + fnx.direct.offer.join(' / ') + ' on a new user’s first purchase and ' + fnx.direct.after.join(' / ') + ' after (' + fnx.direct.sizes.join(' / ') + ').' },
    { q: 'Is FundedNext Futures one-time or monthly?', a: 'One-time. Every FundedNext Futures account is a single fee with no activation fee and no monthly billing.' },
    { q: 'Why is the FundedNext price higher on my second account?', a: 'FundedNext’s offer price applies to a new futures user’s first purchase only (its Flex offer article, Dec 15, 2026; an older FundedNext price table still says first 2 purchases on Flex). Later purchases use FundedNext’s later-purchase prices.' },
    { q: 'Why is my FundedNext promo code not working?', a: 'Type CHAMP yourself in the code field and compare the total with the prices on this page, keeping in mind that the offer price applies only to a first purchase.' },
  ],
  related: () => [['/firms/fundednext', 'FundedNext review'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- Vest Capital promo code (Dec 2026; reworked Dec 29, 2026: 10% off evaluations, 5% off Instant, auto-applied through Champ's link) */
{
  url: '/firms/vest-capital/promo-code', firm: 'vest-capital', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-12-29', stamp: '2026-12',
  title: 'Vest Capital Promo Code ({STAMP}): CHAMP, 5–10% Off',
  metaDesc: 'Vest Capital code CHAMP: 10% off evaluations, 5% off Instant (Vest’s checkout, Dec 29, 2026). Prices by size, and what you buy: simulated USDC perps.',
  h1: 'Vest Capital Promo Code ({STAMP_LONG}): CHAMP for 5–10% Off',
  eyebrow: 'Vest Capital · Promo code',
  dek: 'Through our link, Vest’s own checkout applied code CHAMP automatically on Dec 29, 2026: 10% off every evaluation and 5% off Instant. Here are Vest Capital’s Instant, 1-Step and custom prices with CHAMP (checked Dec 29, 2026), how the code works and what you should know first. These are simulated accounts on USDC perpetuals that pay out in USDC, and US and UK eligibility is unconfirmed.',
  topCta: VEST_CTA,
  answer: () => {
    const il = ve.inst.sizes.length - 1;
    return [
      '<strong>Code: CHAMP</strong>, ' + ve.step.pct + '% off evaluations and ' + ve.inst.pct + '% off Instant. Through our link, Vest’s own checkout applied it automatically on Dec 29, 2026: a ' + ve.step.sizes[1] + ' 1-Step card went from ' + ve.step.price[1] + ' to ' + ve.step.champ[1] + ', and a ' + ve.inst.sizes[il] + ' Instant account from ' + ve.inst.price[il] + ' to ' + ve.inst.champ[il] + '.',
      '<strong>Limited time:</strong> Vest’s docs say creator codes give double their usual amount on evaluations “for a limited time”, with no end date, so the ' + ve.step.pct + '% may change. The checkout total is the final word.',
      '<strong>What you are buying:</strong> Vest Capital is not a futures prop firm. Every market is a USDC-settled perpetual contract on Vest’s own venue, and Vest’s Prop Trading Terms (updated Dec 28, 2026) say every account, Instant included, is simulated; payouts are compensation from Vest’s own funds.',
      '<strong>Eligibility:</strong> US and UK eligibility is unconfirmed. Vest’s FAQ bars its funded accounts in only eight countries, but its Exchange Terms still bar US and UK persons from the site where your Payout Balance sits. Confirm with Vest in writing before you buy.',
      '<strong>Operators:</strong> the prop program is run by Vest Labs Inc. (Delaware); the exchange and Primary Account by Vest Exchange Inc. (Panama). Payouts are USDC to a crypto wallet only.',
      '<strong>Prices:</strong> Instant from ' + ve.inst.price[0] + ' (a ' + ve.inst.sizes[0] + ' account) to ' + ve.inst.price[il] + ' (' + ve.inst.sizes[il] + '); 1-Step cards ' + range(ve.step.price) + '. One-time fees, no activation fee.',
    ];
  },
  sections: () => [
    { id: 'the-code', label: 'The code', html:
      '<h2 id="the-code">The Vest Capital promo code: CHAMP</h2>' +
      P('CHAMP is Champ’s creator code at Vest. Our link opens Vest with Champ’s referral (<span class="term">/r/champ</span>), and Vest’s checkout then applies CHAMP for you: on Dec 29, 2026 its code field read “CHAMP ' + ve.step.pct + '%” on a 1-Step build and “CHAMP ' + ve.inst.pct + '%” on Instant. If it isn’t shown, type CHAMP in the code box before you buy. Vest’s Prop Trading Terms (updated Dec 28, 2026) let affiliates advertise only amounts Vest has authorized, and require them to disclose their commission and to say clearly, before the click, when a link is a referral link that applies a code. So: every Vest button on this page is Champ’s referral link, it applies CHAMP automatically, and PropChamps is paid when you buy through it.') +
      checkedTable([
        ['Nov 30, 2026', 'Vest’s page with code CHAMP', ve.inst.pct + '% off Instant ($1,000 to $950)'],
        ['Dec 29, 2026', 'Vest’s checkout, opened through our link', 'CHAMP applied automatically: ' + ve.step.pct + '% off every 1-Step card and custom build we priced, ' + ve.inst.pct + '% off all ' + ve.inst.sizes.length + ' Instant sizes'],
        ['Dec 29, 2026', 'Vest’s site, price catalog, FAQ and Prop Trading Terms (updated Dec 28, 2026)', 'The prices, plans and disclosures on this page'],
      ]) },
    { id: 'prices', label: 'Prices', html:
      '<h2 id="prices">Vest Capital prices with CHAMP</h2>' +
      H3('Instant (no evaluation)', 'prices-instant') +
      table(['Account', 'One-time price', 'With CHAMP (' + ve.inst.pct + '% off)', 'Max drawdown (static)'], ve.inst.sizes.map((z, i) => [z, ve.inst.price[i], ve.inst.champ[i], ve.inst.dd[i]]),
        'The fee equals the max drawdown (2% on the ' + ve.inst.sizes[0] + ' account, 4% above). No profit target, no hard daily loss limit, 95% split. Accounts up to $50K need no identity verification; the ' + ve.inst.sizes[ve.inst.sizes.length - 1] + ' account does. “With CHAMP” is the price Vest’s own page showed through our link on Dec 29, 2026.') +
      H3('1-Step evaluation', 'prices-1step') +
      table(['Account', 'One-time price', 'With CHAMP (' + ve.step.pct + '% off)', 'Profit target (10%)', 'Max drawdown (6%, static)'], ve.step.sizes.map((z, i) => [z, ve.step.price[i], ve.step.champ[i], ve.step.target[i], ve.step.dd[i]]),
        'No daily loss limit, no consistency rule, no minimum days and an 80% split. “With CHAMP” is the price Vest’s own page showed through our link on Dec 29, 2026. Prices: Vest’s site and catalog, read ' + VERIFIED + '.') +
      H3('Custom 1-Step builds', 'prices-custom') +
      table(['Account', 'Default build (10% target, 6% drawdown, 80% split)', 'With CHAMP (' + ve.step.pct + '% off)'], ve.custom.sizes.map((z, i) => [z, ve.custom.def[i], ve.custom.defChamp[i]]),
        'Vest’s builder prices every combination of target (5–20%), drawdown (6–8%) and split (70–95%) separately, from ' + ve.custom.lo + ' to ' + ve.custom.hi + '. Vest’s page showed the CHAMP price for every default build except $2.5K, which is our ' + ve.step.pct + '% arithmetic.') +
      P('Vest withdrew its 2-Step evaluation and every plan with a hard daily loss limit on Nov 23, 2026; accounts bought earlier keep their rules.') },
    { id: 'before-you-buy', label: 'Before you buy', html:
      '<h2 id="before-you-buy">What to know before you buy</h2>' +
      UL([
        '<strong>Not CME futures:</strong> every market is a USDC-margined perpetual contract on Vest’s own venue. It runs only on Vest’s web app; NinjaTrader, Tradovate and Rithmic don’t connect to it.',
        '<strong>Simulated:</strong> Vest’s Prop Trading Terms (Dec 28, 2026) say every account, Instant included, is simulated, and payouts are compensation from Vest’s own funds, although its landing page says a funded account goes live.',
        '<strong>US and UK eligibility unconfirmed:</strong> the Prop Terms bar only Cuba, North Korea, Iran, Iraq, Russia, Somalia, Syria and the Philippines, and Vest’s FAQ says a Payout Balance can be withdrawn where trading is blocked, but its Exchange Terms still bar US and UK persons from the site where the Payout Balance sits. Confirm with Vest in writing before you buy.',
        '<strong>Payouts:</strong> request a payout (called Claim before Dec 20, 2026) any time from an account with no open positions or orders, with a $1 minimum. It is usually paid within 24 hours into a Payout Balance inside your Vest Primary Account, and you then withdraw up to 150,000 USDC per request on Base or Arbitrum One. No fiat payout is documented.',
        '<strong>Tax profile:</strong> you need one to receive payouts (W-9 for US persons, W-8BEN or W-8BEN-E otherwise); Vest’s Prop Terms let it hold 30% of a payout without an accepted form.',
        '<strong>Limits:</strong> up to 10 accounts in the Funded Phase, Instant included, with at most $500,000 of starting capital across them, and up to 100 evaluations.',
        '<strong>Drawdown:</strong> static, fixed from your starting capital, and it counts open PnL. If the account value falls below the floor it closes immediately, with no reset.',
        '<strong>Refunds:</strong> only within 3 days, only if you haven’t traded and only for card, Apple Pay or Google Pay purchases.',
      ]) +
      P('Full details, sources and our verdict are in our ' + L('/firms/vest-capital', 'Vest Capital review') + '.') },
    { id: 'how-to-use', label: 'How to use it', html:
      '<h2 id="how-to-use">How to use code CHAMP at Vest Capital</h2>' +
      steps([
        '<strong>Check that you are eligible</strong> where you live (see above).',
        '<strong>Open Vest through our link.</strong> It is Champ’s referral link, and Vest applies CHAMP for you.',
        '<strong>Pick Instant, a 1-Step card or a custom build and the size,</strong> then check that the code field reads CHAMP; if it doesn’t, type CHAMP in capitals with no spaces.',
        '<strong>Check the total</strong> before you pay: ' + ve.step.pct + '% below list on an evaluation, ' + ve.inst.pct + '% below on Instant.',
      ]) },
    { id: 'not-working', label: 'Not working?', html:
      '<h2 id="not-working">Vest promo code not working? Check these</h2>' +
      UL([
        '<strong>The code field doesn’t show CHAMP:</strong> open Vest through our link, or type CHAMP yourself, in capitals with no spaces.',
        '<strong>A different amount on an evaluation:</strong> Vest says the doubled evaluation rate is for a limited time, so it may have changed; the total Vest shows is what you pay.',
        '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP.',
        '<strong>Still stuck:</strong> contact Vest’s support before paying.',
      ]) +
      cta('vest-capital', VEST_CTA) },
  ],
  faq: () => [
    { q: 'What is the Vest Capital promo code?', a: 'CHAMP. Through our link, Vest’s own checkout applied it automatically on Dec 29, 2026: ' + ve.step.pct + '% off every evaluation and ' + ve.inst.pct + '% off Instant. Check the total before you pay.' },
    { q: 'How much is a Vest Capital account with code CHAMP?', a: 'Instant accounts list at ' + ve.inst.price.join(' / ') + ' (' + ve.inst.sizes.join(' / ') + '), or ' + ve.inst.champ.join(' / ') + ' with CHAMP. 1-Step cards list at ' + ve.step.price.join(' / ') + ' (' + ve.step.sizes.join(' / ') + '), or ' + ve.step.champ.join(' / ') + ' with CHAMP (Vest’s page, Dec 29, 2026).' },
    { q: 'Why is CHAMP 10% off evaluations but 5% off Instant?', a: 'Vest sets the rates. Its docs say creator codes give double their usual amount on evaluations “for a limited time”, with no end date, so the evaluation rate may change; on Dec 29, 2026 its checkout took ' + ve.step.pct + '% off evaluations and ' + ve.inst.pct + '% off Instant.' },
    { q: 'Do I need to type the Vest code?', a: 'Usually not. Our link is Champ’s referral link, and Vest’s checkout applies CHAMP for you. If the code field is empty, type CHAMP.' },
    { q: 'Is Vest Capital a futures prop firm?', a: 'No. Every Vest Capital market is a USDC-settled perpetual contract on Vest’s own venue, not a CME futures contract, and Vest’s Prop Trading Terms say every account is simulated.' },
    { q: 'Can US or UK traders use Vest Capital?', a: 'Unconfirmed. Vest’s Prop Trading Terms bar only eight countries and its FAQ says a Payout Balance can be withdrawn where trading is blocked, but its Exchange Terms still bar US and UK persons from the site where the Payout Balance sits. Confirm with Vest in writing before you buy.' },
    { q: 'How does Vest Capital pay out?', a: 'You request a payout any time from an account with no open positions or orders ($1 minimum); it is usually paid within 24 hours into a Payout Balance in your Vest Primary Account, and you withdraw USDC on Base or Arbitrum One. No fiat payout is documented.' },
    { q: 'Does Vest Capital have an activation fee?', a: 'No. Every Vest Capital product is a one-time fee with no activation fee and no subscription.' },
    { q: 'Does PropChamps earn a commission from Vest?', a: 'Yes. PropChamps earns a commission when you buy through our links or with code CHAMP. Our Vest buttons are Champ’s referral link, which applies CHAMP automatically. It never changes the facts on this page.' },
  ],
  related: () => [['/firms/vest-capital', 'Vest Capital review'], ['/deals', 'Every firm’s CHAMP code'], ['/compare', 'Compare every firm']],
},
];
/* ================================================================
   TEMPLATE
   ================================================================ */
const PAGE_CSS = `
.article-byline a{color:var(--lime-text);border-bottom:1px solid var(--border-lime)}
.fs-firmline{display:flex;align-items:center;gap:12px;margin:0 0 20px;font-size:14px;color:var(--text-soft)}
.fs-firmline img{width:38px;height:38px;border-radius:10px;background:var(--bg-elev);border:1px solid var(--border-strong);padding:5px;object-fit:contain}
.fs-firmline b{color:var(--text-strong);font-weight:700}
.fs-firmline a{color:var(--lime-text);border-bottom:1px solid var(--border-lime)}
.takeaways .kt-label{color:var(--pc-gold,#f5c14e)}
.takeaways{border-color:var(--pc-gold-line,rgba(245,193,78,.32));background:linear-gradient(180deg,rgba(245,193,78,.06),rgba(124,92,255,.02))}
.article-body h3[id],.article-body th[id]{scroll-margin-top:calc(var(--pc-header-h,68px) + 96px)}
table.data .fs-rh{font-weight:700;color:var(--text-strong);min-width:150px;text-align:left}
table.data td.fs-num{font-family:var(--font-mono);font-size:13.5px;white-space:nowrap;color:var(--text)}
table.data td.fs-wrap{font-size:14px;line-height:1.5;color:var(--text)}
table.data tbody tr:last-child th{border-bottom:0}
table.data.fs-cmp{min-width:700px;table-layout:fixed}
table.data.fs-cmp th:first-child{width:150px}
table.data.fs-sz th:first-child{position:sticky;left:0;z-index:2;background:var(--bg-base)}
table.data.fs-sz thead th:first-child{background:var(--bg-band);z-index:3}
table.data.fs-mini,table.data.fs-fluid{min-width:0}
table.data.fs-glance{font-size:14px}
table.data.fs-glance thead th{white-space:normal;line-height:1.35}
table.data.fs-glance th,table.data.fs-glance td{padding:12px 12px}
table.data.fs-glance .fs-rh{min-width:104px}
table.data.fs-mini th,table.data.fs-mini td{padding:8px 12px}
.callout table.data{min-width:0;font-size:14px}
.callout .table-wrap{margin:4px 0 12px;background:var(--bg-base)}
.callout p+p{margin-top:10px}
.fs-mark{color:var(--pc-gold,#f5c14e);font-weight:700;font-size:.8em;margin-left:2px;cursor:help}
.fs-muted{color:var(--text-faint);font-size:12.5px}
.fs-cap{caption-side:top;text-align:left;padding:12px 16px;font-family:var(--font-mono);font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--text-faint);border-bottom:1px solid var(--border)}
.fs-cap b{color:var(--lime-text)}
.fs-cmp td{font-size:14px}
.fs-sizes{display:flex;gap:8px;flex-wrap:wrap}
.fs-sizes button{padding:8px 16px;border:1px solid var(--border-strong);border-radius:100px;background:var(--bg-elev);color:var(--text-soft);font-weight:700;font-size:13.5px;font-family:var(--font-mono);transition:all .15s}
.fs-sizes button:hover{color:var(--text-strong);border-color:var(--border-lime)}
.fs-sizes button[aria-pressed="true"]{color:var(--lime-text);border-color:var(--lime);background:rgba(124,92,255,.10);box-shadow:0 0 0 1px var(--lime)}
.fs-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.fs-card{padding:20px 20px 18px;border:1px solid var(--border);border-radius:14px;background:linear-gradient(180deg,var(--bg-card),var(--bg-elev))}
.fs-card .fs-tag{display:inline-block;font-family:var(--font-mono);font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--pc-gold,#f5c14e);margin-bottom:8px}
.article-body .fs-card h3{margin:0 0 8px;font-size:19px}
.article-body .fs-card p{font-size:14.5px;line-height:1.6;color:var(--text-soft);margin:0 0 8px}
.article-body .fs-card p:last-child{margin-bottom:0}
.article-body .fs-card p b{color:var(--text-strong)}
.fs-card .fs-good b{color:var(--positive)}
.fs-card .fs-watch b{color:var(--warning)}
.article-body ol.fs-steps{list-style:none;padding-left:0;counter-reset:fs}
.article-body ol.fs-steps li{counter-increment:fs;position:relative;padding:2px 0 0 46px;margin-bottom:16px}
.article-body ol.fs-steps li::before{content:counter(fs);position:absolute;left:0;top:0;width:30px;height:30px;border-radius:50%;background:var(--lime-soft);border:1px solid var(--border-lime-strong);color:var(--lime-text);font-family:var(--font-mono);font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center}
.fs-cta{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:14px 16px;align-items:center;padding:20px 22px;border:1px solid var(--border-lime);border-radius:16px;background:linear-gradient(135deg,rgba(124,92,255,.10),rgba(124,92,255,.02) 60%,rgba(245,193,78,.04))}
.fs-cta img{width:44px;height:44px;border-radius:11px;background:var(--bg-elev);border:1px solid var(--border-strong);padding:6px;object-fit:contain}
.fs-cta-copy b{display:block;font-size:16px;color:var(--text-strong);letter-spacing:-.01em}
.fs-cta-copy span{display:block;font-size:13.5px;line-height:1.5;color:var(--text-soft)}
.fs-cta-copy span a{color:var(--lime-text);border-bottom:1px solid var(--border-lime)}
.fs-code{display:inline-flex;align-items:center;gap:8px;padding:13px 16px;border:1px dashed var(--pc-gold-line,rgba(245,193,78,.32));border-radius:10px;background:var(--pc-gold-soft,rgba(245,193,78,.11));color:var(--pc-gold,#f5c14e);font-family:var(--font-mono);font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}
.fs-code b{color:var(--pc-gold-2,#ffd77a);font-size:14px}
.fs-code:hover{border-style:solid}
.article-body .fs-cta .btn-primary{border-bottom:0;color:var(--on-accent,#fff);white-space:nowrap}
.article-body .fs-cta .btn-primary:hover{color:var(--on-accent,#fff)}
.article-body p.fs-disc{grid-column:1/-1;font-size:12.5px;line-height:1.55;color:var(--text-faint);margin:0}
.article-body p.fs-champnote{font-size:14.5px;line-height:1.6;color:var(--text-soft);border-left:3px solid var(--pc-gold-line,rgba(245,193,78,.32));padding:4px 0 4px 14px;margin:0 0 28px}
.article-body .takeaways + .fs-cta{margin:0 0 32px}
table.data.fs-checked td:first-child,table.data.fs-checked th:first-child{white-space:nowrap}
.fs-vs{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;max-width:900px;margin:0 auto}
.fs-vs a{display:inline-flex;align-items:center;gap:8px;padding:11px 16px;border:1px solid var(--border-strong);border-radius:100px;background:var(--bg-card);font-size:14px;font-weight:600;color:var(--text);transition:all .15s}
.fs-vs a:hover{border-color:var(--border-lime);color:var(--text-strong)}
.fs-vs a span{color:var(--text-faint)}
@media(max-width:640px){
  .fs-cards{grid-template-columns:1fr}
  .fs-cta{grid-template-columns:auto minmax(0,1fr)}
  .fs-cta .fs-code,.fs-cta .btn-primary{grid-column:1/-1;justify-content:center;width:100%}
  table.data th,table.data td{padding:11px 12px}
  table.data .fs-rh{min-width:128px}
  table.data.fs-sz th:first-child{width:150px}
  table.data.fs-stack{min-width:0}
  table.data.fs-stack thead{display:none}
  table.data.fs-stack tr{display:block;padding:12px 14px;border-bottom:1px solid var(--border)}
  table.data.fs-stack tbody tr:last-child{border-bottom:0}
  table.data.fs-stack th.fs-rh,table.data.fs-stack td{display:block;padding:2px 0;border:0;min-width:0;white-space:normal}
  table.data.fs-stack td::before{content:attr(data-label);display:block;margin-top:8px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--text-faint)}
  table.data.fs-stack td[data-label=""]::before{display:none}
}`;

const SIZE_JS = `
  var sb=[].slice.call(document.querySelectorAll('.fs-sizes button'));
  sb.forEach(function(b){b.addEventListener('click',function(){var i=+b.getAttribute('data-size');
    sb.forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});
    [].forEach.call(document.querySelectorAll('[data-s]'),function(td){try{td.textContent=JSON.parse(td.getAttribute('data-s'))[i];}catch(e){}});
    [].forEach.call(document.querySelectorAll('[data-size-label]'),function(el){el.textContent=b.textContent;});});});`;

/** Visible text of a rendered page (body, minus scripts), for the wording guards. */
const bodyText = (html) => stripTags(html.slice(html.indexOf('<body>'), html.lastIndexOf('</body>')).replace(/<script[\s\S]*?<\/script>/g, ' '));
const NO_FIGURE_WORDS = /\b(deals?|discount(?:ed|s)?|save|saving|savings)\b|%\s*off|active offer/i;
/** Owner-rule checks on a rendered page (they fail the build; see the header). */
function guard(c, html) {
  const f = firm(c.firm);
  const hit = html.match(BANNED_CODES);
  if (hit) die(c.url + ': names a discount code other than CHAMP ("' + hit[0] + '"). Owner rule: only code CHAMP, anywhere.');
  const hitCtx = stripTags(html).match(BANNED_CODES_CTX);
  if (hitCtx) die(c.url + ': names a discount code other than CHAMP ("' + hitCtx[0] + '"). Owner rule: only code CHAMP, anywhere.');
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) die(c.url + ': needs exactly one <h1>');
  const text = bodyText(html);
  if (!text.includes(COMMISSION)) die(c.url + ': missing the commission line next to its CTAs');
  (html.match(/<a [^>]*href="https?:\/\/[^"]+"[^>]*>/g) || []).forEach((a) => {
    const href = a.match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&');
    const isCta = Object.keys(FIRMS).some((s) => FIRMS[s].affiliateUrl === href);
    if (isCta && !(/rel="sponsored noopener"/.test(a) && /target="_blank"/.test(a))) die(c.url + ': firm link without rel="sponsored noopener" target="_blank": ' + a);
    if (!isCta && !/rel="noopener"/.test(a)) die(c.url + ': outbound link that is neither a firm CTA nor a source citation: ' + a);
  });
  if (/CHAMP (?:is|gives|offers|has) (?:the )?(?:best|biggest|lowest|largest)/i.test(text)) die(c.url + ': CHAMP superlative');
  if (!CHAMP[c.firm]) {
    // the owner-approved sentences are the only place a no-figure firm's page may carry discount wording
    const t = [MFF_OBS, TO_OBS, FN_QUOTE, FN_FLEX].reduce((acc, s) => (s ? acc.split(s).join(' ') : acc), text);
    const m = t.match(NO_FIGURE_WORDS);
    if (m) die(c.url + ': "' + m[0] + '" wording for a firm with no confirmed CHAMP figure (owner rule 3): …' + t.slice(Math.max(0, m.index - 60), m.index + 40) + '…');
  }
  if (c.url !== '/firms/my-funded-futures/promo-code' && text.includes(MFF_OBS)) die(c.url + ': the MFF checkout observation (MFF_OBS) may appear only on the MFF promo page');
  if (c.url !== '/firms/top-one-futures/promo-code' && TO_OBS && text.includes(TO_OBS)) die(c.url + ': the Top One checkout observation (TO_OBS) may appear only on the Top One promo page');
  if (c.firm !== 'fundednext' && (text.includes(FN_QUOTE) || text.includes(FN_FLEX))) die(c.url + ': FundedNext’s help-center wording belongs only on FundedNext pages');
  // TPT's banner says "$40 off", but its own price list takes 40% off the Test (Dec 29, 2026): the flat-dollar claim must never return
  if (/\$\s?40\s+off|40\s?\$\s+off/i.test(text)) die(c.url + ': says "$40 off": CHAMP at Take Profit Trader is 40% off the Test (TPT’s own price list, Dec 29, 2026), never a flat $40');
  if (f.assetClass === 'multi-asset') {
    const t = text.replace(/not (?:a )?(?:CME )?futures(?: prop firm| contract)?|Is Vest Capital a futures prop firm\?/gi, ' ');
    if (/futures/i.test(t)) die(c.url + ': calls a multi-asset firm “futures”: …' + t.slice(Math.max(0, t.search(/futures/i) - 60), t.search(/futures/i) + 30) + '…');
  }
}

function render(c) {
  const f = firm(c.firm);
  if (!isoOk(c.checked)) die(c.url + ': every config needs its own `checked` date (YYYY-MM-DD)');
  if (c.published && !isoOk(c.published)) die(c.url + ': bad `published` date');
  const published = c.published || PUBLISHED_DEFAULT;
  VERIFIED = dLabel(c.checked);
  const st = stampsFor(c);
  const fill = (s) => {
    const out = String(s).replace(/\{STAMP_LONG\}/g, st ? st.long : '').replace(/\{STAMP\}/g, st ? st.short : '');
    if (!st && out !== String(s)) die(c.url + ': uses {STAMP} without a `stamp` (only promo-code pages carry a month)');
    return out;
  };
  const title = fill(c.title), h1 = fill(c.h1), metaDesc = fill(c.metaDesc), dek = fill(c.dek);
  const url = SITE + c.url;
  const firmUrl = baseOf(c.firm);
  if (c.url.indexOf(firmUrl + '/') !== 0) die(c.url + ': not under ' + firmUrl + '/');
  if (title.length > 60) die(c.url + ': title is ' + title.length + ' chars (max 60)');
  if (metaDesc.length > 155) die(c.url + ': meta description is ' + metaDesc.length + ' chars (max 155)');
  if (/\b(Oct|October|Nov|November|Dec|December|Jan|January) \d{4}\b/.test(title + ' ' + h1) && !c.stamp) die(c.url + ': a month in the title/H1 needs a per-page `stamp`');
  const sections = c.sections();
  const faq = c.faq();
  const answer = c.answer();
  const intro = c.intro ? c.intro() : '';
  const top = (c.topCta ? cta(c.firm, c.topCta) : '') + (c.topNote ? '<p class="fs-champnote">' + c.topNote() + '</p>' : '');
  const ids = new Set();
  sections.forEach((s) => { if (ids.has(s.id)) die(c.url + ': duplicate section id ' + s.id); ids.add(s.id); });

  // related: generated from what exists on disk
  const seen = new Set([c.url]);
  const related = c.related().filter(([u]) => { const k = u.split('#')[0]; if (seen.has(k) || !exists(u)) return false; seen.add(k); return true; });
  const vs = vsPages(c.firm);
  const bodyHtml = sections.map((s) => s.html).join('\n      ');
  const words = stripTags(answer.join(' ') + ' ' + bodyHtml + ' ' + faq.map((x) => x.q + ' ' + x.a).join(' ')).split(/\s+/).length;
  const readMin = Math.max(4, Math.round(words / 230));

  const crumbs = [['Home', SITE + '/'], ['Firms', SITE + '/firms/'], [f.name, SITE + firmUrl], [c.crumb, url]];
  const schema = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', '@id': url + '#article', headline: stripTags(title), description: metaDesc, image: SITE + '/og-image.jpg', datePublished: published, dateModified: c.checked, inLanguage: 'en',
      author: { '@type': 'Organization', name: 'PropChamps', url: SITE }, publisher: { '@type': 'Organization', name: 'PropChamps', url: SITE, logo: { '@type': 'ImageObject', url: SITE + '/logos/pc-logo.png' } },
      about: { '@type': 'Organization', name: f.name }, mainEntityOfPage: { '@type': 'WebPage', '@id': url } },
    { '@type': 'BreadcrumbList', itemListElement: crumbs.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: x[1] })) },
    { '@type': 'FAQPage', '@id': url + '#faq', mainEntity: faq.map((x) => ({ '@type': 'Question', name: stripTags(x.q), acceptedAnswer: { '@type': 'Answer', text: stripTags(x.a) } })) },
  ] };
  const json = JSON.stringify(schema).replace(/</g, '\\u003c');
  JSON.parse(json);

  const nav = sections.map((s) => '<a class="section-nav-link" href="#' + s.id + '">' + esc(s.label) + '</a>').join('') + '<a class="section-nav-link" href="#faq">FAQ</a>';
  const faqHtml = faq.map((x) => '<details class="faq-item"><summary class="faq-q">' + x.q + '<span class="faq-toggle-icon">+</span></summary><div class="faq-a"><p>' + x.a + '</p></div></details>').join('\n      ');
  const vsHtml = vs.length ? `
<section class="block">
  <div class="container">
    <div class="section-eyebrow">Head-to-head</div>
    <h2 class="section-h2">Compare ${esc(f.name)} with other firms</h2>
    <div class="fs-vs">
      ${vs.map(([u, t]) => '<a href="' + u + '">' + esc(t) + ' <span>→</span></a>').join('\n      ')}
    </div>
  </div>
</section>
` : '';
  const relatedHtml = related.map(([u, t]) => '<a class="more-card" href="' + attr(u) + '"><span>' + esc(t) + '</span><span class="arr">→</span></a>').join('\n      ');
  const ogTitle = title;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#0b0b12">
<title>${esc(title)}</title>
<meta name="description" content="${attr(metaDesc)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${url}">
<meta property="og:site_name" content="PropChamps">
<meta property="og:title" content="${attr(ogTitle)}">
<meta property="og:description" content="${attr(metaDesc)}">
<meta property="og:type" content="article">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="PropChamps — Independent prop firm research">
<meta property="article:modified_time" content="${c.checked}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${OG_IMAGE}">
<meta name="twitter:title" content="${attr(ogTitle)}">
<meta name="twitter:description" content="${attr(metaDesc)}">
<script type="application/ld+json">
${json}
</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/blog/blog.css">
<style>${PAGE_CSS}
</style>
<!-- pc:head --><!-- /pc:head -->
</head>
<body>

<!-- pc:chrome --><!-- /pc:chrome -->

<section class="article-hero">
  <div class="bg-stack"></div>
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><a href="/firms/">Firms</a><span>/</span><a href="${firmUrl}">${esc(f.name)}</a><span>/</span>${esc(c.crumb)}</nav>
    <div class="article-eyebrow">${esc(c.eyebrow)}</div>
    <h1>${h1}</h1>
    <p class="article-dek">${esc(dek)}</p>
    <div class="fs-firmline"><img src="${attr(f.logo)}" alt="${attr(f.name + ' logo')}" width="38" height="38"><span><b>${esc(f.name)}</b> · ${esc(f.type)} · <a href="${firmUrl}">Full review</a></span></div>
    <div class="article-byline"><span><span class="live-dot"></span> <strong>PropChamps Research</strong></span><span class="sep"></span><span>Last verified ${VERIFIED} · <a href="/methodology">How we verify</a></span><span class="sep"></span><span>~${readMin} min read</span></div>
  </div>
</section>

<nav class="section-nav" id="sectionNav" aria-label="On this page">
  <div class="container">
    <span class="section-nav-label">Jump to</span>
    ${nav}
  </div>
</nav>

<section class="block" style="border-top:0">
  <div class="container">
    <div class="article-body">
      <div class="takeaways" data-reveal><span class="kt-label">The short answer</span><ul>${answer.map((x) => '<li>' + x + '</li>').join('')}</ul></div>
      ${top}
      ${intro}
      ${bodyHtml}
    </div>
  </div>
</section>

<section class="block" id="faq">
  <div class="container">
    <div class="section-eyebrow">Common questions</div>
    <h2 class="section-h2">${esc(f.name)}: frequently asked questions</h2>
    <div class="faq-list">
      ${faqHtml}
    </div>
  </div>
</section>

<div class="author-box" data-reveal>
  <img class="ab-logo" src="/logos/pc-mark.png" alt="PropChamps">
  <div>
    <h4>PropChamps Research</h4>
    <p>We track rules, payouts and prices at every ${f.assetClass === 'multi-asset' ? '' : 'futures '}prop firm we cover and check them against each firm’s own site and help center. This page was last verified on ${VERIFIED}. Our own arithmetic and estimates are labelled where they appear. See <a href="/methodology">how we verify</a>.</p>
  </div>
</div>
${vsHtml}
<section class="block">
  <div class="container">
    <div class="section-eyebrow">Keep reading</div>
    <h2 class="section-h2">Related guides</h2>
    <div class="more-grid">
      ${relatedHtml}
    </div>
  </div>
</section>

<!-- pc:footer --><!-- /pc:footer -->

<script>
(function(){
  var links=[].slice.call(document.querySelectorAll('.section-nav-link'));
  var sections=links.map(function(l){return document.getElementById(l.getAttribute('href').slice(1));}).filter(Boolean);
  function onScroll(){var y=window.scrollY+170,cur=sections[0]?sections[0].id:null;sections.forEach(function(s){if(s.offsetTop<=y)cur=s.id;});links.forEach(function(l){l.classList.toggle('active',l.getAttribute('href')==='#'+cur);});}
  window.addEventListener('scroll',onScroll,{passive:true});onScroll();
  var els=document.querySelectorAll('[data-reveal]');
  if('IntersectionObserver' in window){var io=new IntersectionObserver(function(en){en.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}});},{threshold:.08,rootMargin:'0px 0px -40px 0px'});els.forEach(function(el){io.observe(el);});setTimeout(function(){els.forEach(function(el){el.classList.add('in');});},2500);}else{els.forEach(function(el){el.classList.add('in');});}${c.scripts === 'sizes' ? SIZE_JS : ''}
})();
</script>
</body>
</html>
`;
  guard(c, html);
  return html;
}

/* ---------------- run ---------------- */
const todo = CONFIGS.filter((c) => c.wave <= WAVE);
const seenUrls = new Set();
CONFIGS.forEach((c) => { if (seenUrls.has(c.url)) die('duplicate config ' + c.url); seenUrls.add(c.url); });
todo.forEach((c) => BUILD.add(c.url));
// Keep what tools/pc-build.mjs already injected (pc:head / pc:chrome / pc:footer regions and the
// icon ?v= hashes) so a rebuild with unchanged content leaves the file byte-identical and pc-build
// has nothing to redo. pc-build still refreshes those regions whenever the chrome itself changes.
function keepChrome(html, prev) {
  ['head', 'chrome', 'footer'].forEach((k) => {
    const re = new RegExp('<!-- pc:' + k + '\\b[^>]*-->[\\s\\S]*?<!-- /pc:' + k + ' -->');
    const old = prev.match(re);
    if (old && re.test(html)) html = html.replace(re, () => old[0]);
  });
  return html.replace(/href="(\/[^"?]+\.(?:png|ico))"/g, (m, p) => {
    const v = prev.match(new RegExp('href="' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\?v=([0-9a-f]+)"'));
    return v ? 'href="' + p + '?v=' + v[1] + '"' : m;
  });
}
const sitemap = [];
todo.forEach((c) => {
  let html = render(c);
  const file = path.join(ROOT, fileFor(c.url));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (prev) html = keepChrome(html, prev);
  const same = prev === html;
  if (!same) fs.writeFileSync(file, html);
  console.log('  ' + (same ? '= same ' : '✓ ') + fileFor(c.url) + '  (wave ' + c.wave + ' · checked ' + c.checked + ' · title ' + stripTags(html.match(/<title>([^<]*)<\/title>/)[1]).length + ' · meta ' + stripTags(html.match(/<meta name="description" content="([^"]*)"/)[1]).length + ')');
  sitemap.push('  <url>\n    <loc>' + SITE + c.url + '</loc>\n    <lastmod>' + c.checked + '</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>');
});
const held = CONFIGS.filter((c) => c.wave > WAVE && fs.existsSync(path.join(ROOT, fileFor(c.url))));
if (held.length) console.log('\n  ! later-wave pages exist on disk but were not built or linked: ' + held.map((c) => fileFor(c.url)).join(', ') + '\n    (hold them out of a wave-' + WAVE + ' deploy)');
if (STALE.length) console.log('\n  ! RE-CHECK DUE: the stamped month is over, so these titles fell back to the year. Re-check each page, then update its `checked` and `stamp`:\n    ' + STALE.join('\n    '));
console.log('\nsitemap.xml entries (lastmod = each page\'s own checked date):\n' + sitemap.join('\n'));
console.log('\nNext: node tools/pc-build.mjs  (injects the shared chrome/footer/assets into the new pages)');
