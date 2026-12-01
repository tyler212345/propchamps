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
 *   Nov 30, 2026 help-center check and live in VF below, each with its source
 *   label; where firms.js also holds the value the build asserts the two agree.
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
 *   must agree with it, or the build fails. Firms with no confirmed figure (MFF,
 *   Top One, FundedNext) get "Code CHAMP" wording only, and the build fails if
 *   their pages use deal / discount / % off / save wording outside the two
 *   approved sentences (MFF_OBS, FN_QUOTE). No other discount code may appear on
 *   any page: the BANNED_CODES guard fails the build if one does. Every page must
 *   carry the commission line (COMMISSION) next to its firm CTAs.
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
   that is not listed here must have no figure in firms.js (MFF, Top One, FundedNext). */
const CHAMP = {
  'lucid-trading': { fig: '50% off', pct: 50, basis: 'confirmed by our team at Lucid’s checkout on Nov 30, 2026' },
  'apex-trader': { fig: '90% off', pct: 90, basis: 'confirmed by our team at checkout on Oct 27, 2026; Apex’s own pricing showed 90% coupon pricing on Nov 30, 2026' },
  'tradeify': { fig: '30% off', pct: 30, basis: 'tested at Tradeify’s checkout on Nov 30, 2026, when a 25K plan went from $219 to $153.30' },
  'take-profit': { fig: '$40 off', usd: 40, basis: 'Take Profit Trader’s own site banner, opened through our link on Nov 30, 2026, read “GET 40$ OFF Using Code: CHAMP”' },
  'alpha-futures': { fig: '40% off', pct: 40, basis: 'confirmed by our team at checkout on Oct 27, 2026' },
  'vest-capital': { fig: '5% off', pct: 5, basis: 'Vest’s own page applied it to code CHAMP on Nov 30, 2026 ($1,000 to $950, $2,000 to $1,900)' },
};
Object.keys(FIRMS).forEach((slug) => {
  const d = String((FIRMS[slug].promo || {}).discount);
  if (FIRMS[slug].promo.code !== 'CHAMP') die(slug + ': promo.code is not CHAMP');
  if (CHAMP[slug]) { if (d !== CHAMP[slug].fig) die(slug + ': firms.js promo.discount "' + d + '" disagrees with the confirmed CHAMP figure "' + CHAMP[slug].fig + '"'); }
  else if (/\d/.test(d)) die(slug + ': firms.js promo.discount "' + d + '" is a figure, but no confirmed CHAMP figure is on file in CHAMP (add it there with its basis and date)');
});
/** The one dated MFF checkout observation the owner allows (MFF promo page + MFF review promo section only). */
const MFF_OBS = 'At our Nov 30, 2026 checkout test, entering CHAMP took the $50K Rapid from $209 to $104.50 (50% off); MFF applies its best available discount at checkout, so the amount can change.';
/** FundedNext's own help-center wording on partner codes (helpfutures.fundednext.com, "Referral Codes, Links & Campaigns"). */
const FN_QUOTE = 'Your code matches the best available official FundedNext discount.';
const FN_SRC = 'https://helpfutures.fundednext.com/en/articles/16927573-referral-codes-links-campaigns';
/** Owner rule 6: the visible commission line next to every firm CTA. */
const COMMISSION = 'PropChamps earns a commission when you buy through our links or with code CHAMP.';
/** Owner rule 1: no discount code but CHAMP, anywhere. Case-sensitive on purpose ("Nov" and "Rapid" are fine). */
const BANNED_CODES = /\b(NOFEE\d*|MYALPHA\d*|ALPHA\d{2}|CLUB|FNFLEX|RAPID|FNDIRECT|BOGO\d*|BLACKFRIDAY|NOV|SAVENOW|VAULT|GEMS|FIFTYOFF|FORTYOFF|CYBER|LAUNCHPAD|MYSTERY|DASH|KPQQCFDP|LUMI|TAKEOFF\d*|PFD|VIBES|DGT|TRADERROB|12467)\b/;

/* ---------------- VF: Nov 30, 2026 help-center check ----------------
   [READ] = official help-center / site page read directly Nov 30, 2026 · [IMPLIED] = our arithmetic.
   (Apex and Tradeify blocked our Oct 23 reader; on Nov 30 both help centers rendered in a
   local browser, every value below was read first-hand and the old "excerpt" caveats are gone.) */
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
    timeline: { review: '2 business days', sent: '3–4 business days', total: '5–11 business days' }, // payout article (partly legacy-era text)
    legacy: { sizes: ['25K', '50K', '100K', '150K', '250K', '300K'], caps: ['$1,500', '$2,000', '$2,500', '$2,750', '$3,000', '$3,500'] }, // legacy-pa-payout-parameters
  },
  tradeify: {
    growth: { // [READ] help.tradeify.co/11083796 (accounts bought on/after Sep 12, 2025)
      dayMin: ['$100', '$150', '$200', '$250'], balance: ['$26,500', '$53,000', '$104,500', '$156,500'],
      minReq: ['$250', '$500', '$1,000', '$1,500'],
      caps: [['$1,000', '$1,500', '$2,000', '$2,500'], ['$1,000', '$2,000', '$2,500', '$3,000'], ['$1,000', '$2,500', '$3,000', '$4,000'], ['$1,000', '$3,000', '$4,000', '$5,000']],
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
  const zero = { sizes: sizesOf(pd(s, 'Alpha Zero', 'Account Sizes')), price: g('Alpha Zero', 'Monthly Price (list)', 3), target: g('Alpha Zero', 'Profit Target', 3), mll: g('Alpha Zero', 'Max Drawdown (MLL)', 3), dll: g('Alpha Zero', 'Daily Loss Guard (DLL)', 3), evalReset: g('Alpha Zero', 'Evaluation Reset Fee', 3), qualReset: g('Alpha Zero', 'Qualified Reset Fee', 3), maxSize: pd(s, 'Alpha Zero', 'Max Position Size') };
  const zc = g('Alpha Zero', 'Payout Cap', 4); zero.cap = zc.slice(0, 3); zero.min = zc[3];
  const std = { sizes: sizesOf(pd(s, 'Alpha Standard', 'Account Sizes')), price: g('Alpha Standard', 'Monthly Price (list)', 3), target: g('Alpha Standard', 'Profit Target', 3), mll: g('Alpha Standard', 'Max Drawdown (MLL)', 3), dll: g('Alpha Standard', 'Daily Loss Guard (DLL)', 4).slice(1), evalReset: g('Alpha Standard', 'Evaluation Reset Fee', 3), qualReset: g('Alpha Standard', 'Qualified Reset Fee', 3), addOn: g('Alpha Standard', 'No-Consistency Add-on', 3), maxSize: pd(s, 'Alpha Standard', 'Max Position Size') };
  const sc = g('Alpha Standard', 'Payout Cap', 4); std.cap = sc.slice(0, 3); std.min = sc[3];
  const adv = { sizes: sizesOf(pd(s, 'Alpha Advanced', 'Account Sizes')), price: g('Alpha Advanced', 'Monthly Price (list)', 3), target: g('Alpha Advanced', 'Profit Target', 3), mll: g('Alpha Advanced', 'Max Drawdown (MLL)', 3), evalReset: g('Alpha Advanced', 'Reset Fee', 3) };
  const ac = g('Alpha Advanced', 'Withdrawal Limit', 2); adv.cap = ac[0]; adv.min = ac[1];
  const DIR = 'Alpha Direct (one-time, straight to funded)';
  const dir = { sizes: sizesOf(pd(s, DIR, 'Account Sizes')) };
  const gd = (label, n) => g(DIR, label, n);
  dir.price = gd('One-Time Price (list)', 4); dir.goal1 = gd('Profit Target (1st)', 4); dir.goal2 = gd('Profit Target (subsequent)', 4); dir.mll = gd('Max Drawdown (EOD MLL)', 4); dir.dll = gd('Daily Loss Limit', 4);
  const dc = gd('Payout Cap', 5); dir.cap = dc.slice(0, 4); dir.min = dc[4];
  dir.maxSize = pd(s, DIR, 'Max Position Size');
  same([zero.min, std.min, adv.min, dir.min], [VF.alpha.mins.zero, VF.alpha.mins.standard, VF.alpha.mins.advanced, VF.alpha.mins.direct], 'Alpha payout minimums');
  if (!/^1\b/.test(pd(s, 'Alpha Zero', 'Min Trading Days (Eval)'))) die('Alpha Zero eval minimum days changed');
  const f = firm(s);
  if (pct(f.promo.discount, 'Alpha promo') !== CHAMP[s].pct) die('Alpha CHAMP % disagrees');
  return { slug: s, zero, std, adv, dir, champ: CHAMP[s].pct, total: f.payoutTotal };
}
function apexData() {
  const s = 'apex-trader';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Apex ' + plan + ' ' + label);
  const sizes = sizesOf(pd(s, 'Intraday Trail', 'Account Sizes'));
  const d = { slug: s, sizes, target: g('Intraday Trail', 'Profit Target', 4), dd: g('Intraday Trail', 'Max Drawdown', 4), eodDll: g('EOD Trail', 'Daily Loss Limit', 4) };
  d.price = { intradayStd: g('Intraday Trail', 'Eval Price (list)', 4), intradayNoAct: g('Intraday Trail', 'No-Activation Price (list)', 4), eodStd: g('EOD Trail', 'Eval Price (list)', 4), eodNoAct: g('EOD Trail', 'No-Activation Price (list)', 4) };
  same(d.dd, g('EOD Trail', 'Max Drawdown', 4), 'Apex Intraday vs EOD drawdown');
  const ia = g('Intraday Trail', 'PA Activation Fee (Standard)', 5), ea = g('EOD Trail', 'PA Activation Fee (Standard)', 5);
  if (ia[0] !== ea[0]) die('Apex Intraday and EOD PA activation fees differ: ' + ia[0] + ' vs ' + ea[0]);
  d.act = ia[0]; d.actOld = { intraday: ia.slice(1), eod: ea.slice(1) };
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
  d.champ = CHAMP[s].pct;
  if (pct(firm(s).promo.discount, 'Apex promo') !== d.champ) die('Apex CHAMP % disagrees');
  d.split = ps(s, 'INTRADAY TRAIL', 'Payout Split');
  d.freq = ps(s, 'INTRADAY TRAIL', 'Payout Frequency');
  d.total = firm(s).payoutTotal;
  if (!/5-11 business days/.test(firm(s).payouts.join(' '))) die('Apex 5-11 business day timeline missing from payouts[]');
  if (!/Up to 20 funded \(PA\) accounts/.test(firm(s).note)) die('Apex 20-PA limit missing from note');
  d.maxPerPa = { intraday: sizes.map((z, i) => fmt(VF.apex.ladder.intraday.reduce((a, r) => a + r[i], 0))), eod: sizes.map((z, i) => fmt(VF.apex.ladder.eod.reduce((a, r) => a + r[i], 0))) };
  return d;
}
function tradeifyData() {
  const s = 'tradeify';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Tradeify ' + plan + ' ' + label);
  const sizes = sizesOf(pd(s, 'GROWTH', 'Account Sizes'));
  const growth = { price: g('GROWTH', 'One-Time Payment (list)', 4), target: g('GROWTH', 'Profit Target (Eval)', 4), mll: g('GROWTH', 'Max Drawdown', 4), dll: g('GROWTH', 'Daily Loss Limit', 4), reset: g('GROWTH', 'Reset Fee', 4) };
  const gc = vals(ps(s, 'GROWTH', 'Max Payout'), 8, 'Tradeify Growth caps');
  same(gc.slice(0, 4), VF.tradeify.growth.caps[0], 'Tradeify Growth payout-1 caps'); same(gc.slice(4), VF.tradeify.growth.caps[3], 'Tradeify Growth payout-4+ caps');
  const SE = 'SELECT — Evaluation';
  const sel = { price: g(SE, 'One-Time Payment (list)', 4), price30: g(SE, 'One-Time Payment, 30% option (list)', 4), price50: g(SE, 'One-Time Payment, 50% add-on (list)', 4), target: g(SE, 'Profit Target', 4), mll: g(SE, 'Max Drawdown', 4), reset: g(SE, 'Reset Fee', 4), reset30: g(SE, 'Reset Fee, 30% option', 4), reset50: g(SE, 'Reset Fee, 50% add-on', 4), minDays: ps(s, 'SELECT — DAILY PATH', 'Min. Trading Days') };
  const daily = { cap: g('SELECT — Daily Path', 'Max Payout', 4), dll: g('SELECT — Daily Path', 'Daily Loss Limit', 4), mll: g('SELECT — Daily Path', 'Max Drawdown', 4), buffer: g('SELECT — Daily Path', 'Payout Buffer', 4), scaling: pd(s, 'SELECT — Daily Path', 'Contract Scaling') };
  same(daily.buffer, VF.tradeify.selectDaily.buffer, 'Tradeify Select Daily buffer');
  const flexp = { cap: g('SELECT — Flex Path', 'Max Payout', 4), cap50: g('SELECT — Flex Path', 'Max Payout, 50% add-on', 3), mll: g('SELECT — Flex Path', 'Max Drawdown', 4) };
  const lt = { price: g('LIGHTNING', 'One-Time Payment (list)', 4), dll: g('LIGHTNING', 'Daily Loss Limit', 4), mll: g('LIGHTNING', 'Max Drawdown', 4), min: g('LIGHTNING', 'Minimum Payout', 1)[0], old100: pd(s, 'LIGHTNING', '100K Bought Before Nov 23, 2026') };
  const lg = g('LIGHTNING', 'Payout Profit Goal', 8); lt.goal1 = lg.slice(0, 4); lt.goal2 = lg.slice(4);
  const lc = vals(ps(s, 'LIGHTNING', 'Max Payout'), 9, 'Tradeify Lightning caps'); lt.cap1 = lc.slice(0, 4); lt.cap2 = lc.slice(4, 8);
  if (lc[8] !== lt.min) die('Tradeify Lightning minimum disagrees');
  const k3 = { price: g('SELECT 300K', 'One-Time Payment (list)', 2), target: g('SELECT 300K', 'Profit Target', 1)[0], mll: g('SELECT 300K', 'Max Drawdown (EOD)', 1)[0], dll: g('SELECT 300K', 'Daily Loss Limit', 1)[0], flex: pd(s, 'SELECT 300K', 'Flex Path'), daily: pd(s, 'SELECT 300K', 'Daily Path'), limits: pd(s, 'SELECT 300K', 'Limits'), contracts: pd(s, 'SELECT 300K', 'Max Contracts') };
  const f = firm(s);
  if (!/Crypto payouts available through Rise/.test(ps(s, 'GROWTH', 'Notes'))) die('Tradeify Rise/crypto note missing');
  if (pct(f.promo.discount, 'Tradeify promo') !== CHAMP[s].pct) die('Tradeify CHAMP % disagrees');
  return { slug: s, sizes, growth, sel, daily, flexp, lt, k3, total: f.payoutTotal, growthMinDays: ps(s, 'GROWTH', 'Min. Trading Days'), champ: CHAMP[s].pct };
}
function topOneData() {
  const s = 'top-one-futures';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Top One ' + plan + ' ' + label);
  const EA = 'Elite Access (1-day pass)', ED = 'Elite Daily (daily payouts)', IN = 'Instant Sim Funded (no eval)', IG = 'Ignite (instant funding)';
  const sizes = sizesOf(pd(s, EA, 'Account Sizes'));
  const ea = { fee: g(EA, 'Evaluation Fee', 5)[0], activation: g(EA, 'Activation Fee', 4), target: g(EA, 'Profit Target', 4), days: g(EA, 'Payout Frequency', 4), buffer: g(EA, 'Payout Buffer', 5).slice(0, 4) };
  const er = g(EA, 'Reset Fee', 3); ea.evalReset = er[0]; ea.fundedReset = er[1] + '–' + er[2];
  const dd = g(EA, 'Max Drawdown (EOD)', 8); ea.ddEval = dd.slice(0, 4); ea.ddFunded = dd.slice(4);
  ea.dll = g(EA, 'Daily Loss Limit', 5).slice(1);
  const ec = g(EA, 'Max Payout / Request', 5); ea.cap = ec.slice(0, 4); ea.min = ec[4];
  ea.profitNeeded = ea.buffer.map((b) => fmt(num(b) + 500));
  same(ea.profitNeeded, VF.topone.eaProfitNeeded, 'Top One Elite Access profit needed');
  ea.intradayActivation = vals(ps(s, 'ELITE ACCESS', 'Notes'), 8, 'Top One EA notes').slice(4);
  if (!/30 days to/.test(pd(s, EA, 'Time to Pass'))) die('Top One Elite Access 30-day window missing');
  const ed = { price: g(ED, 'Monthly Price (list)', 4), target: g(ED, 'Profit Target', 4), dll: g(ED, 'Daily Loss Limit', 4) };
  if (!/one-time fee/.test(pd(s, ED, 'Structure')) || !/monthly/.test(pd(s, ED, 'Structure'))) die('Top One Elite Daily billing hedge missing from firms.js');
  const edd = g(ED, 'Max Drawdown (EOD)', 8); ed.ddEval = edd.slice(0, 4); ed.ddFunded = edd.slice(4);
  const edc = g(ED, 'Max Payout / Request', 9); ed.cap = edc.slice(0, 4); ed.min = edc[4]; ed.buffer = edc.slice(5);
  const ins = { price: g(IN, 'Price (list, one-time)', 4), dd: g(IN, 'Max Drawdown (EOD trailing)', 4), dll: g(IN, 'Daily Loss Limit', 4) };
  const ic = g(IN, 'Max Payout / Request', 8); ins.cap = ic.slice(0, 4); ins.capLegacy = ic.slice(4);
  ins.goal1 = sizes.map((z) => fmt(sizeNum(z) * 0.06));
  const ig = { price: g(IG, 'List Price', 4), dd: g(IG, 'Max Drawdown (Trailing EOD)', 4), dll: g(IG, 'Daily Loss Limit', 4) };
  const igr = g(IG, 'Payout Rules', 5); ig.min = igr[0]; ig.cap = igr.slice(1);
  ig.goal1 = sizes.map((z) => fmt(sizeNum(z) * 0.05));
  if (!/6% \(1st\) → 5% → 4%/.test(firm(s).payouts.join(' '))) die('Top One Instant 6/5/4% target missing');
  if (!/5% profit target per payout/.test(pd(s, IG, 'Payout Rules'))) die('Top One Ignite 5% target missing');
  same(vals(firm(s).payouts.find((p) => /Pre-Live/.test(p)) || '', 4, 'Top One Pre-Live caps'), VF.topone.preLiveCaps, 'Top One Pre-Live caps');
  return { slug: s, sizes, ea, ed, ins, ig, total: firm(s).payoutTotal };
}
function tptData() {
  const s = 'take-profit';
  const PLANS = ['INTRADAY', 'CLASSIC', 'EOD'];
  const sizes = sizesOf(pd(s, 'CLASSIC', 'Account Sizes'));
  const p = {};
  PLANS.forEach((n) => {
    const g = (label, k) => vals(pd(s, n, label), k, 'TPT ' + n + ' ' + label);
    if (JSON.stringify(sizesOf(pd(s, n, 'Account Sizes'))) !== JSON.stringify(sizes)) die('TPT ' + n + ' sizes differ');
    p[n] = { price: g('Monthly Test Price (list)', 3), testReset: g('Test Reset Fee', 3), proReset: g('PRO Reset Fee', 3), target: g('Profit Target', 3), dd: g('Max Drawdown', 3), threshold: g('PRO Withdrawals', 3), dll: n === 'EOD' ? g('Daily Loss Limit', 3) : null, profitLimit: g('PRO Daily Profit Limit', 1)[0], act: g('Activation Fee', 1)[0], drawdown: pd(s, n, 'Drawdown Type') };
  });
  if (p.INTRADAY.act !== p.CLASSIC.act || p.CLASSIC.act !== p.EOD.act) die('TPT activation fees differ by plan');
  if (/40\s*%/.test(JSON.stringify(firm(s)))) die('TPT data shows "40%": CHAMP at TPT is "$40 off", never a percentage');
  return { slug: s, sizes, p, act: p.CLASSIC.act };
}
function mffData() {
  const s = 'my-funded-futures';
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'MFF ' + plan + ' ' + label);
  const RA = 'Funded Futures Rapid', RE = 'Rapid EOD', PR = 'Funded Futures Pro', BU = 'Builder Plan (path to Live)', SG = 'Signature';
  const rapid = { sizes: sizesOf(pd(s, RA, 'Account Sizes')), price: g(RA, 'Price (list, one-time)', 4) };
  if (rapid.price[rapid.sizes.indexOf('50K')] !== '$209') die('MFF Rapid 50K list is no longer $209: MFF_OBS (the Nov 30 checkout observation) no longer matches; re-check before publishing it');
  const eod = { sizes: sizesOf(pd(s, RE, 'Account Sizes')), price: g(RE, 'Price (list, one-time)', 2), dllPrice: g(RE, 'DLL Version (optional)', 4).slice(0, 2) };
  const pro = { sizes: sizesOf(pd(s, PR, 'Account Sizes')), price: g(PR, 'Price (list, one-time)', 3), oneDay: pd(s, PR, 'Pro 50K One-Day') };
  const builder = { sizes: sizesOf(pd(s, BU, 'Account Sizes')), price: g(BU, 'Price (list, one-time)', 4), v50: g(BU, '50K $1,500-MLL Version', 4)[0] };
  const sp = g(SG, 'Price (list, one-time)', 6);
  const sig = { sizes: sizesOf(pd(s, SG, 'Account Sizes')), price: sp.slice(0, 3), priceHelp: sp.slice(3), reset: g(SG, 'Reset Fee', 3) };
  const at25 = [rapid.price[rapid.sizes.indexOf('25K')], eod.price[eod.sizes.indexOf('25K')], eod.dllPrice[eod.sizes.indexOf('25K')]].map(num);
  if (!(num(builder.price[builder.sizes.indexOf('25K')]) < Math.min.apply(null, at25))) die('MFF copy says Builder 25K is the lowest 25K list price; firms.js no longer agrees');
  same(g(RA, 'Reset Fee', 4), rapid.price, 'MFF Rapid reset = list'); same(g(PR, 'Reset Fee', 3), pro.price, 'MFF Pro reset = list'); same(g(BU, 'Reset Fee', 4), builder.price, 'MFF Builder reset = list');
  return { slug: s, rapid, eod, pro, builder, sig, total: firm(s).payoutTotal };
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
  const dv = g('DIRECT', 'One-Time Fee', 10);
  const direct = { sizes: sizesOf(pd(s, 'DIRECT', 'Account Sizes')), offer: dv.slice(0, 3), alt50: dv[3], after: dv.slice(4, 7), list: dv.slice(7, 10) };
  if (!/match 'the best available official FundedNext discount'/.test(firm(s).summary)) die('FundedNext help-center partner-code wording missing from firms.js summary');
  return { slug: s, flex, rp, rd, direct, total: firm(s).payoutTotal };
}
function vestData() {
  const s = 'vest-capital';
  const f = firm(s);
  if (f.assetClass !== 'multi-asset') die('Vest Capital must stay assetClass "multi-asset"');
  if (f.promo.referralOnly) die('Vest promo.referralOnly is back: the 5% CHAMP figure no longer applies');
  const g = (plan, label, n) => vals(pd(s, plan, label), n, 'Vest ' + plan + ' ' + label);
  const inst = { sizes: sizesOf(pd(s, 'Instant', 'Account Sizes')), price: g('Instant', 'Price (one-time)', 8), champ: g('Instant', 'Price with CHAMP (5% off)', 8), dd: g('Instant', 'Max Drawdown (static)', 9).slice(0, 8) };
  same(inst.champ, inst.price.map((p) => off(p, CHAMP[s].pct)), 'Vest Instant CHAMP prices (5% off)');
  const step = { sizes: sizesOf(pd(s, '1-Step Evaluation', 'Account Sizes')), price: g('1-Step Evaluation', 'Price (one-time)', 4), target: g('1-Step Evaluation', 'Profit Target (10%)', 4), dd: g('1-Step Evaluation', 'Max Drawdown (6%, static)', 4) };
  const cr = g('Custom 1-Step (builder)', 'Price range', 2);
  const custom = { sizes: sizesOf(pd(s, 'Custom 1-Step (builder)', 'Account Sizes')), lo: cr[0], hi: cr[1], def: g('Custom 1-Step (builder)', 'Default Build Price', 7) };
  if (!/Vest Labs Inc\./.test(f.warning) || !/Vest Exchange Inc\./.test(f.warning) || !/simulated/.test(f.warning) || !/US and UK eligibility is unconfirmed/.test(f.warning)) die('Vest disclosures missing from firms.js warning');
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
  if (!c) return 'Use code CHAMP at checkout. We couldn’t confirm the amount it takes off without opening an account, so check the total before you pay.';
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
const a40 = (a) => a.map((p) => off(p, al.champ));
const x90 = (a) => a.map((p) => off(p, ap.champ));
/** Apex all-in cost to a funded PA with CHAMP (our arithmetic): Standard + activation fee vs No-Activation. */
const APEX_ALLIN = (() => {
  const pr = ap.price;
  const plus = (std, fees) => x90(std).map((p, i) => fmt(num(p) + num(Array.isArray(fees) ? fees[i] : fees)));
  const r = { iStd: plus(pr.intradayStd, ap.act), eStd: plus(pr.eodStd, ap.act), iNa: x90(pr.intradayNoAct), eNa: x90(pr.eodNoAct), iOld: plus(pr.intradayStd, ap.actOld.intraday), eOld: plus(pr.eodStd, ap.actOld.eod) };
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
  url: '/firms/lucid-trading/payout-rules', firm: 'lucid-trading', wave: 1, crumb: 'Payout rules', checked: '2026-11-30',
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
      '<h2 id="what-changed">What changed in Lucid payouts (Oct–Nov 2026)</h2>' +
      P('Lucid changed several payout rules this autumn, and some of its older help articles still describe the old ones. This is what Lucid’s site and help center said when we checked on ' + VERIFIED + '.') +
      UL([
        '<strong>DLL on or off at purchase</strong> (Lucid’s customization article, Nov 17, 2026): on is the default and the cheaper build, and it unlocks on-demand payouts during the session (' + VF.lucid.intradayWindow + '); off costs more and payouts follow the end-of-day schedule. With the DLL on, a 25K LucidPro has a ' + lu.pro.dll[0] + ' DLL; Lucid’s older evaluation articles still list none.',
        '<strong>LucidDaily drawdown and consistency:</strong> the funded drawdown is intraday by default, or end-of-day if you also pick an end-of-day evaluation (a higher price). The evaluation consistency rule can be 30%, 40% or 50%; 30% needs the end-of-day evaluation and funded drawdown, and 50% isn’t offered with an end-of-day funded drawdown.',
        '<strong>LucidDirect on demand</strong> (Oct 19, 2026): 50K and up can request during the session; 25K follows the end-of-day schedule.',
        '<strong>News violations</strong> (Nov 16, 2026): an account with a news trading violation can’t take on-demand payouts for 30 calendar days.',
        '<strong>Hedging</strong> (Nov 16, 2026): a flagged account is reset to the prior day’s balance and loses on-demand payouts. Repeat offences mean a breach or a ban.',
        '<strong>Echlon</strong> (payout methods article, Nov 16, 2026): instant bank transfers for international traders, starting with the UK, Germany and Spain.',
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
        ['Echlon', 'International: UK, Germany and Spain first', 'Instant bank transfers, rolling out'],
        ['Crypto', 'International traders', 'BTC, ETH, LTC, USDT or USDC'],
      ], 'Source: Lucid’s payout methods article (updated Nov 16, 2026), read ' + VERIFIED + '. We don’t publish unverified “minutes to payout” claims.') },

    { id: 'how-to-request', label: 'How to request', html:
      '<h2 id="how-to-request">How to request a Lucid payout</h2>' +
      steps([
        '<strong>Check your path’s condition.</strong> Pro: cycle profit goal, balance above the buffer, best day under 40%. Flex: 5 profit days and positive net profit in the cycle. Daily: balance above the buffer and positive net profit since the last payout. Direct: the payout’s profit goal and the 20% rule.',
        '<strong>Size the request.</strong> At least ' + VF.lucid.minRequest + ', and no more than the cap for your size and payout number. On Flex, no more than 50% of the cycle’s profit; on Pro and Daily, only profit above the buffer.',
        '<strong>Pick the timing.</strong> With the DLL on you can request during the session from that session’s profit; otherwise the request follows the end-of-day schedule.',
        '<strong>Submit it from your Lucid dashboard.</strong> Approved funds are sent within ' + VF.lucid.approvedWithin + ' via Plaid (US), WorkMarket by ADP (bank or PayPal), Echlon (UK, Germany and Spain) or crypto.',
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
      P('Per Lucid’s live-structure article, live accounts start at a $0 balance with daily payouts, an end-of-day drawdown, no DLL and no consistency rule. Instead of going live you can take a cashout of 50% of your live starting balance (at 90/10), with 24 hours to choose. There is also a repeatable live bonus: reach the live profit target (' + range(VF.lucid.liveTarget) + ') and 20 trading days to earn ' + range(VF.lucid.liveBonus) + '.') +
      cta('lucid-trading', 'Buying another account? Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout. ' + (exists('/firms/lucid-trading/promo-code') ? L('/firms/lucid-trading/promo-code', 'Prices by size') + '.' : 'Confirm the total before you pay.')) },
  ],
  faq: () => [
    { q: 'What are Lucid Trading’s payout rules?', a: 'Every Lucid funded path pays 90/10 with a ' + VF.lucid.minRequest + ' minimum and no fixed payout window. LucidPro needs a per-cycle profit goal, a balance above the buffer and 40% consistency. LucidFlex needs 5 profit days and pays up to 50% of profit. LucidDaily pays daily above the buffer with no per-payout cap. LucidDirect needs a per-payout profit goal and 20% consistency.' },
    { q: 'What is the Lucid Trading minimum payout?', a: VF.lucid.minRequest + ' on every path: Pro, Flex, Daily and Direct. On LucidPro that means a balance of ' + lu.pro.need500.join(' / ') + ' for a first ' + VF.lucid.minRequest + ' request on 25K / 50K / 100K / 150K.' },
    { q: 'Does Lucid Trading have a payout cap?', a: 'Yes on three paths. LucidPro caps payout 1 at ' + range(lu.pro.cap1) + ' and later payouts at ' + range(lu.pro.cap2) + '. LucidFlex pays up to 50% of profit, capped at ' + range(lu.flex.cap) + '. LucidDirect caps payouts 1–3 at ' + range(lu.direct.cap1) + ' and payouts 4–5 at ' + range(lu.direct.cap2) + '. LucidDaily has no per-payout cap above the buffer, but reaching the max daily sim profit (' + range(lu.daily.maxSim) + ') moves you toward live.' },
    { q: 'How long do Lucid Trading payouts take?', a: 'There is no fixed payout window: you can request any day once you meet your path’s conditions. Lucid says approved funds are sent within ' + VF.lucid.approvedWithin + '. WorkMarket funds can arrive as early as the next business day, and Echlon sends instant bank transfers in the UK, Germany and Spain.' },
    { q: 'What are the LucidFlex payout rules?', a: 'You need 5 profit days in the cycle (' + lu.flex.days.join(' / ') + ' or more for 25K / 50K / 100K / 150K) and positive net profit. You can then withdraw up to 50% of profit, capped at ' + lu.flex.cap.join(' / ') + ', with a ' + VF.lucid.minRequest + ' minimum. There is no buffer and no funded consistency rule, and after 5 payouts you join Lucid’s live review pool (Lucid’s Flex article says you are moved live).' },
    { q: 'What are the LucidPro payout rules?', a: 'Each payout needs the cycle profit goal (' + lu.pro.goal.join(' / ') + '), a balance above the buffer (' + lu.pro.buffer.join(' / ') + ') and a best day under 40% of profit. Payout 1 is capped at ' + lu.pro.cap1.join(' / ') + ' and later payouts at ' + lu.pro.cap2.join(' / ') + '. The minimum is ' + VF.lucid.minRequest + '.' },
    { q: 'Does Lucid Trading have daily payouts?', a: 'Yes. LucidDaily lets you request a payout every day from profit above the buffer, with no per-payout cap. Separately, funded Pro, Flex and Daily accounts with the DLL switched on, and 50K+ Direct accounts, can request on demand during the session from that session’s profit.' },
    { q: 'Can you trade news and still get paid at Lucid?', a: 'On Pro, Flex and Direct you may trade around news, but an account with a news trading violation can’t take on-demand payouts for 30 calendar days. On a funded LucidDaily account, red-folder USD news is a hard breach.' },
    { q: 'What happens to the drawdown after a Lucid payout?', a: 'On LucidFlex the max loss limit locks at the starting balance + $100 once you request a payout. On funded LucidPro and LucidDirect 50K+ accounts, once you are above the initial trail, the LucidScale daily loss limit becomes 60% of your highest end-of-day profit. A funded LucidDaily account is intraday unless you bought the end-of-day funded option.' },
    { q: 'How do you get paid by Lucid Trading?', a: 'Lucid pays through Plaid (US), WorkMarket by ADP (bank or PayPal), Echlon instant bank transfers (UK, Germany and Spain, rolling out) and crypto (BTC, ETH, LTC, USDT or USDC).' },
    { q: 'What is the Lucid Trading payout split?', a: '90/10 on every path: you keep 90%. LucidPro accounts bought or reset before Nov 28, 2025 are paid 100% of the first $10K and keep a 35% consistency rule.' },
    { q: 'When does Lucid Trading move you to a live account?', a: 'After 5 payouts on Pro, Flex or Direct you join Lucid’s live review pool (Lucid’s Flex article says you are moved live). On Daily, reaching the max daily sim profit puts you in line for live (Lucid’s articles differ on whether it is automatic). Live accounts start at $0 with daily payouts, end-of-day drawdown, no DLL and no consistency rule.' },
  ],
  related: () => [['/firms/lucid-trading', 'Lucid Trading review'], ['/firms/lucid-trading/which-account-is-best', 'Which Lucid account is best?'], ['/firms/lucid-trading/promo-code', 'Lucid Trading discount code'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm'], ['/best/best-prop-firms-fast-payouts', 'Fastest payout prop firms']],
},

/* ---------------------------------------------------------------- Lucid account chooser (P0) */
{
  url: '/firms/lucid-trading/which-account-is-best', firm: 'lucid-trading', wave: 1, crumb: 'Which account is best?', checked: '2026-11-30',
  title: 'Lucid Flex vs Pro vs Daily vs Direct (2026): Which One?',
  metaDesc: 'Pro for a 1-day pass, Flex for no funded consistency, Daily for daily payouts, Direct to skip the eval. All 4 Lucid accounts by size, checked Nov 30, 2026.',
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
      '</tbody></table></div><p class="table-note">List prices: lucidtrading.com, read ' + VERIFIED + ', with the DLL on (Lucid’s default and the cheaper build). LucidDaily “from” prices are its cheapest build (intraday evaluation and funded drawdown, 40%). “With CHAMP” is half the list price: our team saw 50% off at Lucid’s checkout on Nov 30, 2026. Least-profit row: Pro and Daily must stay above the buffer after a ' + VF.lucid.minRequest + ' request; Flex needs 50% of profit to cover the ' + VF.lucid.minRequest + ' minimum; Direct needs the payout-1 goal.</p>';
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
        ], 'List prices: lucidtrading.com, read ' + VERIFIED + '. “With CHAMP” = 50% off, what our team saw at Lucid’s checkout on Nov 30, 2026; resets aren’t discounted by codes. Activation is free on Pro, Flex and Daily; on Direct it is included in the one-time price. If you pass on the first try, the CHAMP price is your full cost to reach a funded account; each failed attempt adds a reset fee.') +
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
  url: '/firms/alpha-futures/payout-rules', firm: 'alpha-futures', wave: 1, crumb: 'Payout rules', checked: '2026-11-30',
  title: 'Alpha Futures Payout Rules (2026): Caps, Minimums, 90%',
  metaDesc: 'Alpha pays 90%, up to 4x a month: 5 winning days of $200+ on Zero, Standard and Advanced, a profit target on Direct. Caps $1,000–$15,000 per request.',
  h1: 'Alpha Futures Payout Rules (2026): Zero, Standard, Advanced &amp; Direct',
  eyebrow: 'Alpha Futures · Payout rules',
  dek: 'All four Alpha plans pay 90% from the first withdrawal, up to four times a month. The minimum, the cap and what you must do before each request depend on the plan. Here is each one, by account size, plus how long Alpha says payouts take.',
  topNote: () => 'Buying an Alpha account? Code CHAMP takes 40% off (owner-confirmed at checkout Oct 27, 2026). Prices by plan: ' + L('/firms/alpha-futures/promo-code', 'Alpha Futures promo code') + '.',
  answer: () => [
    'Every plan pays <strong>90% from the first payout</strong> (no tiers), allows <strong>up to 4 withdrawals a month</strong> and has no assigned payout dates.',
    '<strong>Zero, Standard and Advanced:</strong> withdraw up to 50% of your profit per request, after <strong>5 winning days of $200 or more</strong> since your last request.',
    '<strong>Direct:</strong> no winning-day rule. Hit the withdrawal profit target (' + range(al.dir.goal1) + ' first, then ' + range(al.dir.goal2) + ') and stay under 20% consistency.',
    '<strong>Minimums:</strong> ' + al.zero.min + ' Zero · ' + al.std.min + ' Standard · ' + al.adv.min + ' Advanced · ' + al.dir.min + ' Direct. <strong>Caps per request:</strong> ' + range(al.zero.cap) + ' Zero · ' + range(al.std.cap) + ' Standard · ' + al.adv.cap + ' Advanced · ' + range(al.dir.cap) + ' Direct.',
    '<strong>Timing:</strong> Alpha says approved requests are paid in five business days or less (its homepage, ' + VERIFIED + ').',
    '<strong>Qualified consistency:</strong> 40% on Zero and Standard (none on Standard with Alpha’s new add-on), none on Advanced, 20% on Direct. Going over pauses payouts; it does not breach the account.',
  ],
  sections: () => [
    { id: 'at-a-glance', label: 'At a glance', html:
      '<h2 id="at-a-glance">Alpha Futures payout rules at a glance</h2>' +
      table(['Plan', 'Min request', 'Cap per request', 'Before each request', 'Qualified consistency', 'Qualified DLL'], [
        ['<a href="#zero-plan">Zero</a> (' + al.zero.sizes.join(' / ') + ')', al.zero.min, '50% of profit, up to ' + range(al.zero.cap), '5 winning days of $200+', '40%', range(al.zero.dll)],
        ['<a href="#standard-plan">Standard</a> (' + al.std.sizes.join(' / ') + ')', al.std.min, '50% of profit, up to ' + range(al.std.cap), '5 winning days of $200+', '40% (none with the add-on)', range(al.std.dll)],
        ['<a href="#advanced-plan">Advanced</a> (' + al.adv.sizes.join(' / ') + ')', al.adv.min, '50% of profit, up to ' + al.adv.cap, '5 winning days of $200+', 'None', 'None'],
        ['<a href="#direct-plan">Direct</a> (' + al.dir.sizes.join(' / ') + ')', al.dir.min, range(al.dir.cap), 'Withdrawal profit target', '20%', range(al.dir.dll)],
      ], 'All plans: 90% split from payout 1 · up to 4 withdrawals a month · paid by ' + VF.alpha.methods + '. Source: help.alpha-futures.com and alpha-futures.com, read ' + VERIFIED + '.', 'fs-glance') +
      P('Alpha calls a funded account a <strong>qualified account</strong>. Alpha’s homepage shows ' + esc(al.total) + ' in approved payouts (firm-published, ' + VERIFIED + '). For the plans themselves, prices and platforms, see our ' + L('/firms/alpha-futures', 'Alpha Futures review') + '.') },

    { id: 'zero-plan', label: 'Zero', html:
      '<h2 id="zero-plan">Alpha Futures Zero plan payout rules</h2>' +
      P('Zero has Alpha’s lowest entry price (' + al.zero.price[0] + ' a month list, for ' + al.zero.sizes[0] + (zeroDearer.length ? '; at ' + zeroDearer.join(' and ') + ' Standard lists for less' : '') + ') and a one-day pass: the minimum is 1 trading day and there is no evaluation consistency rule. Once qualified, a 40% rule and a daily loss guard apply.') +
      sizeTable('zero', al.zero.sizes, 'Zero', [
        ['Monthly price (list)', al.zero.price],
        ['Evaluation profit target', al.zero.target],
        ['Max loss limit (end-of-day)', al.zero.mll],
        ['Daily loss guard (eval and qualified)', al.zero.dll],
        ['Minimum request', al.zero.min + ' at every size'],
        ['Max per request (50% of profit, capped at)', al.zero.cap],
        ['Before each request', '5 winning days of $200+ since your last request (not necessarily consecutive)'],
        ['Consistency', 'None in the evaluation · 40% qualified'],
        ['Max position size', esc(al.zero.maxSize)],
        ['Evaluation reset', al.zero.evalReset],
        ['Qualified reset', al.zero.qualReset],
      ], 'Monthly subscription stops when you pass; activation is $0. Qualified 50K and 100K accounts scale up with profit (25K doesn’t). A qualified reset can be used twice per account, only before your first payout request.') },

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
      ], 'The add-on appeared on Alpha’s Standard pricing cards on ' + VERIFIED + ' and adds the same amount to the evaluation reset; Alpha’s help center doesn’t describe it yet, so confirm how it bills at checkout. Qualified Standard accounts scale up with profit. Max qualified accounts: 5 (3 if you bought Standard before Jul 27, 2026).') },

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
      ], 'Every Alpha source now gives the 50K cap as ' + al.dir.cap[1] + '. No scaling plan. Max 5 Direct accounts. Alpha’s T&amp;C lists 5 minimum trading days for a Direct account, while its help center and product page mention only the profit target and 20% rule; check your dashboard.') },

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
        { tag: 'Lowest entry · 1-day pass', title: 'Zero', good: 'the lowest entry price (' + al.zero.price[0] + ' a month list, for ' + al.zero.sizes[0] + ') and passing in a single day.', watch: 'a daily loss guard at both stages, the smallest caps (' + range(al.zero.cap) + ') and sizes only up to ' + al.zero.sizes[al.zero.sizes.length - 1] + '.' },
        { tag: 'Bigger caps', title: 'Standard', good: 'caps of ' + range(al.std.cap) + ' per request with no evaluation DLL, and an add-on that removes the qualified consistency rule.', watch: 'consistency at both stages by default (50% then 40%) and a qualified DLL.' },
        { tag: 'Fewest rules', title: 'Advanced', good: 'no DLL ever, no qualified consistency, no news restrictions and ' + al.adv.cap + ' per request.', watch: 'the highest monthly price (' + range(al.adv.price) + ' list), a ' + al.adv.min + ' minimum, 40% evaluation consistency and a 3-account limit.' },
        { tag: 'No evaluation', title: 'Direct', good: 'skipping the evaluation for a one-time ' + range(al.dir.price) + ' list.', watch: 'a profit target before every withdrawal and a 20% consistency rule.' },
      ]) +
      P('The <strong>Zero vs Advanced</strong> question comes down to rules versus price: Advanced removes the DLL and the qualified consistency rule, and lets you trade news, for ' + fmt(num(al.adv.price[0]) - num(al.zero.price[1])) + ' more a month at 50K (' + al.adv.price[0] + ' vs ' + al.zero.price[1] + ' list).') },

    { id: 'other-rules', label: 'News & other rules', html:
      '<h2 id="other-rules">News, resets and other rules that affect payouts</h2>' +
      UL([
        '<strong>News:</strong> no restrictions on any evaluation or on Advanced qualified accounts. On Zero, Standard and Direct qualified accounts you may hold positions through news, but no orders may execute within 2 minutes either side of a red-folder event. Profit from a trade inside that window is voided and that payout is denied; repeat violations breach the account. See ' + L('/blog/prop-firm-news-trading-rules', 'news trading rules') + '.',
        '<strong>Daily loss guard:</strong> a soft lock. Positions are flattened and the account is locked until the next session (6 PM ET); the account doesn’t fail.',
        '<strong>Drawdown:</strong> the max loss limit trails the end-of-day balance high and stops at the starting balance, and it doesn’t reset after a withdrawal.',
        '<strong>Session:</strong> all trades must be closed before 4:20 PM ET; Alpha closes open positions itself, so there are no overnight holds.',
        '<strong>Prohibited:</strong> AI, bots and full automation, HFT over 100 trades a day, tick scalping, hedging and VPNs. You must trade at least once every 10 trading days.',
        '<strong>Qualified resets</strong> (Zero ' + range(al.zero.qualReset) + ', Standard ' + range(al.std.qualReset) + ') can be used twice per account, only before your first payout request. Advanced has no qualified reset.',
        '<strong>Max qualified accounts:</strong> Zero 5 · Standard 5 (3 if bought before Jul 27, 2026) · Direct 5 · Advanced 3, and Alpha’s T&amp;C caps every user at 5 in total (Alpha’s pages disagree on some details). One individual per household.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Other firms: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
        '<strong>Copy trading</strong> across accounts in your own name is allowed. Group and reverse trading are not.',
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
      cta('alpha-futures', 'Code CHAMP takes ' + al.champ + '% off at Alpha (confirmed by our team at checkout on Oct 27, 2026). ' + (exists('/firms/alpha-futures/promo-code') ? L('/firms/alpha-futures/promo-code', 'Prices by plan') + '.' : 'Confirm the total before you pay.')) },
  ],
  faq: () => [
    { q: 'What are Alpha Futures’ payout rules?', a: 'All plans pay 90% from the first payout, up to 4 withdrawals a month. Zero, Standard and Advanced let you withdraw up to 50% of profit after 5 winning days of $200+ since your last request. Direct uses a withdrawal profit target plus a 20% consistency rule instead. Minimums run from ' + al.zero.min + ' (Zero) to ' + al.adv.min + ' (Advanced).' },
    { q: 'How long do Alpha Futures payouts take?', a: 'Alpha says approved requests are paid in five business days or less (alpha-futures.com, ' + VERIFIED + '). Its T&C says within 3 business days, or up to 14 with extra verification. Payouts go by ACH, wire/SWIFT, Wise or Rise.' },
    { q: 'What are the Alpha Futures Zero plan payout rules?', a: 'After 5 winning days of $200+ you can withdraw up to 50% of profit, capped at ' + al.zero.cap.join(' / ') + ' for ' + al.zero.sizes.join(' / ') + ', with a ' + al.zero.min + ' minimum. Qualified Zero accounts have a 40% consistency rule and a daily loss guard of ' + al.zero.dll.join(' / ') + '.' },
    { q: 'What are the Alpha Futures Standard plan payout rules?', a: 'The same 5-winning-day and 50%-of-profit rules, with caps of ' + al.std.cap.join(' / ') + ' for ' + al.std.sizes.join(' / ') + ' and a ' + al.std.min + ' minimum. Standard has 40% consistency once qualified (50% in the evaluation), or none with Alpha’s new no-consistency add-on, and a qualified DLL of ' + al.std.dll.join(' / ') + '.' },
    { q: 'What are the Alpha Futures Advanced plan payout rules?', a: 'After 5 winning days of $200+ you can withdraw up to 50% of profit, up to ' + al.adv.cap + ' per request at every size, with a ' + al.adv.min + ' minimum. Qualified Advanced accounts have no consistency rule, no daily loss limit and no news restrictions.' },
    { q: 'What is the Alpha Futures max payout?', a: 'Per request: Zero ' + al.zero.cap.join(' / ') + ', Standard ' + al.std.cap.join(' / ') + ', Advanced ' + al.adv.cap + ' at every size, Direct ' + al.dir.cap.join(' / ') + '. Zero, Standard and Advanced are also limited to 50% of profit per request.' },
    { q: 'What is the Alpha Futures minimum payout?', a: al.zero.min + ' on Zero, ' + al.std.min + ' on Standard, ' + al.adv.min + ' on Advanced and ' + al.dir.min + ' on Direct.' },
    { q: 'How often can you withdraw from Alpha Futures?', a: 'Up to 4 times a month, with no assigned payout dates. Each request on Zero, Standard or Advanced needs 5 new winning days of $200+; on Direct it needs a new withdrawal profit target.' },
    { q: 'Does the drawdown reset after an Alpha Futures payout?', a: 'No. Alpha’s max loss limit does not reset when you withdraw, so the amount you take out comes straight off your cushion above the floor. The limit trails your end-of-day high and stops at the starting balance.' },
    { q: 'Does Alpha Futures have a consistency rule?', a: 'Yes, on most plans. Qualified accounts: 40% on Zero and Standard (none on Standard with the add-on), 20% on Direct, none on Advanced. Evaluations: 50% on Standard, 40% on Advanced, none on Zero. Going over pauses payouts but does not breach the account.' },
    { q: 'Which Alpha Futures plan is best?', a: 'Zero for the lowest entry price (' + al.zero.price[0] + ' for ' + al.zero.sizes[0] + ') and a 1-day pass, Standard for bigger caps, Advanced for the fewest rules (no DLL, no qualified consistency, no news restrictions, ' + al.adv.cap + ' per request) and Direct to skip the evaluation entirely.' },
    { q: 'What happened to Alpha Futures Premium?', a: 'After its platform partner ended their relationship in July 2026, Alpha refunded every active Premium account and paid approved Premium payouts in batches, the first 10% on Jul 15. On Sep 15 it said the remaining queue would be cleared throughout October; we couldn’t confirm it is fully cleared. The current plans are Zero, Standard, Advanced and Direct.' },
    { q: 'How many Alpha Futures accounts can you have?', a: 'Qualified accounts: Zero 5, Standard 5 (3 if bought before Jul 27, 2026), Direct 5 and Advanced 3, and Alpha’s T&C caps every user at 5 in total. Holding any active Advanced qualified account caps you at 3. One individual per household.' },
  ],
  related: () => [['/firms/alpha-futures', 'Alpha Futures review'], ['/firms/alpha-futures/promo-code', 'Alpha Futures promo code'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm'], ['/best/best-prop-firms-fast-payouts', 'Fastest payout prop firms'], ['/best/best-prop-firms-no-daily-loss-limit', 'Firms with no daily loss limit']],
},

/* ---------------------------------------------------------------- Apex payout rules (P0) */
{
  url: '/firms/apex-trader/payout-rules', firm: 'apex-trader', wave: 1, crumb: 'Payout rules', checked: '2026-11-30',
  title: 'Apex Payout Rules (2026): Caps, 50% Rule & Safety Net',
  metaDesc: 'Apex payout rules checked Nov 30, 2026: 5 qualifying days, the 50% rule, $500 minimum, safety net and every payout cap 1-6 by size, Intraday and EOD.',
  h1: 'Apex Trader Funding Payout Rules (2026): Caps, the 50% Rule &amp; the Safety Net',
  eyebrow: 'Apex Trader Funding · Payout rules',
  dek: 'Apex funded accounts (PAs) keep 100% of approved payouts, but each payout has to clear five qualifying days, a 50% consistency rule and a safety net, and each one is capped. Here is how the rules work at every size, read from Apex’s help center.',
  topNote: () => 'Not funded yet? Code CHAMP takes 90% off Apex evaluations (confirmed at checkout Oct 27, 2026). Every price by size: ' + L('/firms/apex-trader/promo-code', 'Apex coupon code') + '.',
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
      P('Apex’s published timeline: payouts are reviewed within ' + VF.apex.timeline.review + '; if approved, the money is sent within ' + VF.apex.timeline.sent + '; and most users are paid within ' + VF.apex.timeline.total + ' in total. US traders are paid by ACH and international traders through Plane.') +
      P('That help article still carries some text from Apex’s older program, so the timeline may be conservative, but it is the only figure Apex publishes. Read ' + VERIFIED + '.') },

    { id: 'legacy', label: 'Legacy PAs', html:
      '<h2 id="legacy">Current PAs vs legacy PAs</h2>' +
      P('Apex brings back its legacy accounts during sale periods, and on ' + VERIFIED + ' they were on sale again for a limited time as a monthly subscription in six sizes up to 300K. Legacy PAs follow a different payout rule set:') +
      table(['Rule', 'Current Intraday and EOD PAs', 'Legacy PAs'], [
        ['Split', '100%', '100% of the first $25K per account, then 90/10'],
        ['Consistency', '50%', '30% until the 6th payout'],
        ['Before each payout', '5 qualifying days at the minimum daily profit', '8 trading days, 5 of them at $50+ profit'],
        ['Safety net', 'Drawdown + $100, for the life of the PA', 'Drawdown + $100, first 3 payouts only'],
        ['Caps', range(ap.cap1) + ' (1st) → ' + range(ap.cap6) + ' (6th); the PA closes after payout 6', range(VF.apex.legacy.caps) + ' (' + range(VF.apex.legacy.sizes) + ') on the first 5 payouts, none from the 6th'],
      ], 'Source: Apex’s legacy-products page and legacy PA payout articles, read ' + VERIFIED + '. Legacy PAs count toward the 20-PA limit.') },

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
    { q: 'Is Apex’s consistency rule 30% or 50%?', a: '50% on current Intraday and EOD PAs. The 30% rule belongs to Apex’s legacy PAs, which Apex sells again during some sale periods.' },
    { q: 'What are the Apex payout rules for a 50K account?', a: 'On a 50K PA: 5 qualifying days of ' + VF.apex.minDaily.intraday[1] + '+ (Intraday) or ' + VF.apex.minDaily.eod[1] + '+ (EOD), a safety net of ' + ap.safety[1] + ', a ' + ap.min + ' minimum and caps from ' + ap.cap1[1] + ' on payout 1 to ' + ap.cap6[1] + ' on payout 6.' },
    { q: 'What is the Apex payout cap?', a: 'Payout 1 is capped at ' + ap.cap1.join(' / ') + ' for 25K / 50K / 100K / 150K, rising to ' + ap.cap6.join(' / ') + ' by payout 6. Added up, one PA can pay at most ' + ap.maxPerPa.intraday.join(' / ') + ' (Intraday) or ' + ap.maxPerPa.eod.join(' / ') + ' (EOD), our arithmetic.' },
    { q: 'How many payouts can you take from an Apex PA?', a: 'Six. After the 6th payout the PA closes. You can hold up to ' + VF.apex.maxPAs + ' active PAs across a household.' },
    { q: 'Does the Apex safety net apply to every payout?', a: 'On current Intraday and EOD PAs, yes: the safety net (drawdown + $100) applies for the life of the PA. On legacy PAs it applies to the first 3 payouts only.' },
    { q: 'What is the Apex minimum payout?', a: ap.min + '. Only profit above the safety net (drawdown + $100) can be withdrawn.' },
    { q: 'Does an Apex PA have a daily loss limit?', a: 'Yes. Every funded PA, Intraday or EOD, uses a tiered soft daily loss limit set from the prior close: from ' + fmt(VF.apex.paTiers['50K'][0][2]) + ' up to ' + fmt(VF.apex.paTiers['50K'][VF.apex.paTiers['50K'].length - 1][2]) + ' on 50K as profit grows. The fixed ' + range(ap.eodDll) + ' limit applies only to EOD Trail evaluations.' },
    { q: 'How do you request a payout from Apex?', a: 'Once you have 5 qualifying days, a best day under 50% and profit above the safety net, request an amount between ' + ap.min + ' and your current cap from your Apex dashboard.' },
    { q: 'Does Apex take a profit split?', a: 'No. Current funded PAs keep 100% of approved payouts, and payouts are capped per request instead. Legacy PAs pay 100% of the first $25K per account, then 90/10.' },
    { q: 'How long do Apex payouts take?', a: 'Apex says payouts are reviewed within ' + VF.apex.timeline.review + ', sent within ' + VF.apex.timeline.sent + ' if approved, and that most users are paid within ' + VF.apex.timeline.total + ' in total (Apex help center, read ' + VERIFIED + '). US traders are paid by ACH, international traders through Plane.' },
  ],
  related: () => [['/firms/apex-trader', 'Apex Trader Funding review'], ['/firms/apex-trader/promo-code', 'Apex coupon code'], ['/blog/apex-drawdown-explained', 'Apex drawdown explained'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm'], ['/tools/prop-firm-drawdown-calculator', 'Drawdown calculator']],
},

/* ---------------------------------------------------------------- Tradeify payout rules (P1) */
{
  url: '/firms/tradeify/payout-rules', firm: 'tradeify', wave: 2, crumb: 'Payout rules', checked: '2026-11-30',
  title: 'Tradeify Payout Rules 2026: Caps, Minimums & Timing',
  metaDesc: 'Tradeify payout rules for Growth, Select Daily, Select Flex, Lightning and the 300K: caps by size, minimums, buffers, consistency and how fast Rise pays.',
  h1: 'Tradeify Payout Rules (2026): Growth, Select Daily, Select Flex &amp; Lightning',
  eyebrow: 'Tradeify · Payout rules',
  dek: 'Tradeify has four funded paths, and each one pays out on a different trigger: profitable days, a daily buffer, winning days, or a profit goal. Here are the caps, minimums and rules for each path at every size, read from Tradeify’s help center.',
  topNote: () => 'Buying a Tradeify account? Code CHAMP took 30% off at Tradeify’s checkout on Nov 30, 2026. Prices by plan: ' + L('/firms/tradeify/promo-code', 'Tradeify promo code') + '.',
  answer: () => [
    'Every sim-funded Growth, Select and Lightning account pays <strong>90/10</strong>. All plans are one-time payments with no activation fee, and payouts go through Rise, usually within 24 hours of approval.',
    '<strong>Growth:</strong> payouts after 5 profitable days, 35% funded consistency, caps rising from ' + range(VF.tradeify.growth.caps[0]) + ' on payout 1 to ' + range(VF.tradeify.growth.caps[3]) + ' from payout 4.',
    '<strong>Select Daily:</strong> request daily from profit above a buffer (' + range(tr.daily.buffer) + '), capped at ' + range(tr.daily.cap) + ' per payout, with no funded consistency rule.',
    '<strong>Select Flex:</strong> every 5 winning days, up to 50% of profit capped at ' + range(tr.flexp.cap) + ', with no daily loss limit (25K–150K) and no funded consistency rule.',
    '<strong>Lightning</strong> (instant funding): a payout profit goal plus 20% / 25% / 30% consistency, a ' + tr.lt.min + ' minimum, and caps of ' + range(tr.lt.cap1) + ' (payouts 1–3).',
    '<strong>Select 300K</strong> is now a permanent plan: Flex pays up to $10,000 per payout and Daily up to $4,000 a day.',
  ],
  sections: () => [
    { id: 'at-a-glance', label: 'At a glance', html:
      '<h2 id="at-a-glance">Tradeify payout rules at a glance</h2>' +
      table(['Path', 'When you can request', 'Cap per payout', 'Min', 'Funded consistency', 'Daily loss limit'], [
        ['<a href="#growth">Growth</a>', 'After 5 profitable days', range(VF.tradeify.growth.caps[0]) + ' → ' + range(VF.tradeify.growth.caps[3]), range(VF.tradeify.growth.minReq), '35%', range(tr.growth.dll) + ' (soft)'],
        ['<a href="#select-daily">Select Daily</a>', 'Daily, above a buffer', range(tr.daily.cap), VF.tradeify.selectDaily.minReq, 'None', 'None in the evaluation · ' + range(tr.daily.dll) + ' funded'],
        ['<a href="#select-flex">Select Flex</a>', 'After 5 winning days', '50% of profit, up to ' + range(tr.flexp.cap), VF.tradeify.selectFlex.minReq, 'None', 'None (25K–150K)'],
        ['<a href="#lightning">Lightning</a>', 'Profit goal + consistency (marketed as 5-day payouts)', range(tr.lt.cap1) + ' → ' + range(tr.lt.cap2), tr.lt.min, '20% / 25% / 30%', 'None on 25K · ' + tr.lt.dll.slice(1).join(' / ')],
      ], 'Sim-funded Growth, Select and Lightning: 90/10 split. Ranges run 25K → 150K. Source: help.tradeify.co and tradeify.co, read ' + VERIFIED + '.', 'fs-glance') +
      P('Tradeify publishes ' + esc(tr.total) + ' in verified payouts (its homepage, ' + VERIFIED + '). For prices, platforms and our verdict on the firm, see our ' + L('/firms/tradeify', 'Tradeify review') + '.') },

    { id: 'growth', label: 'Growth', html:
      '<h2 id="growth">Tradeify Growth payout rules</h2>' +
      P('Growth is the evaluation with no consistency rule while you are being evaluated (minimum ' + esc(tr.growthMinDays) + ' day) and a 35% rule once funded. Payouts need five profitable days and a minimum balance, and the cap grows over your first four payouts.') +
      sizeTable('growth', tr.sizes, 'Growth', [
        ['One-time price (list)', tr.growth.price],
        ['Evaluation profit target', tr.growth.target],
        ['Max drawdown (end-of-day)', tr.growth.mll],
        ['Daily loss limit (soft)', tr.growth.dll],
        ['Profitable days needed (5, each over)', VF.tradeify.growth.dayMin],
        ['Balance needed to request', VF.tradeify.growth.balance],
        ['Minimum request', VF.tradeify.growth.minReq],
        ['Cap: payout 1', VF.tradeify.growth.caps[0]],
        ['Cap: payout 2', VF.tradeify.growth.caps[1]],
        ['Cap: payout 3', VF.tradeify.growth.caps[2]],
        ['Cap: payout 4 and later', VF.tradeify.growth.caps[3]],
        ['Consistency', 'None in the evaluation · 35% funded (at or below the limit passes)'],
        ['Reset fee', tr.growth.reset],
      ], 'The profitable-day count resets after each payout. Balances and caps apply to accounts bought on or after Sep 12, 2025. The DLL pauses trading until 6 PM ET without failing the account, and rises to the drawdown amount once you are up 6%. Source: Tradeify help center, read ' + VERIFIED + '.') +
      P('On 25K the cap stays at ' + VF.tradeify.growth.caps[0][0] + ' for every payout; the ladder only matters from 50K up (our reading of the table).') },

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
        ['Reset fee: 40% / 30% / 50%', tr.sizes.map((z, i) => tr.sel.reset[i] + ' / ' + tr.sel.reset30[i] + ' / ' + tr.sel.reset50[i])],
      ], 'Neither funded Select path has a consistency rule. The 50% add-on lowers the Flex caps (below). Prices: Tradeify help center pricing reference, read ' + VERIFIED + '.') },

    { id: 'select-daily', label: 'Select Daily', html:
      '<h2 id="select-daily">Tradeify Select Daily payout rules</h2>' +
      P('Select Daily is Tradeify’s daily-payout account. You keep a buffer in the account and can request from the profit above it every day.') +
      sizeTable('daily', tr.sizes, 'Select Daily', [
        ['Funded max drawdown (end-of-day)', tr.daily.mll],
        ['Funded daily loss limit (soft)', tr.daily.dll],
        ['Buffer (profit to keep in the account)', tr.daily.buffer],
        ['Cap per payout (bought from Sep 1, 2026)', tr.daily.cap],
        ['Cap per payout (bought before Sep 1, 2026)', VF.tradeify.selectDaily.capsBefore],
        ['Also limited to', '2× the profit made since your last payout'],
        ['Minimum request', VF.tradeify.selectDaily.minReq + ' at every size'],
        ['Consistency', 'None when funded'],
      ], 'After the first payout, each cycle needs positive net profit, and only one request can be open at a time. ' + esc(tr.daily.scaling) + '. Source: Tradeify help center, read ' + VERIFIED + '.') },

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
        ['Profit goal: payout 1', tr.lt.goal1],
        ['Profit goal: payouts 2 and later', tr.lt.goal2],
        ['Cap: payouts 1–3', tr.lt.cap1],
        ['Cap: payout 4 and later', tr.lt.cap2],
        ['Minimum request', tr.lt.min + ' at every size'],
        ['Consistency', '20% (payout 1) · 25% (payout 2) · 30% (payout 3+)'],
      ], '100K figures are for accounts bought from Nov 23, 2026; earlier 100K accounts keep ' + esc(tr.lt.old100) + '. Accounts bought before Sep 12, 2025 stay at 20% consistency. Lightning accounts can’t be reset.') +
      P('Two things to notice (our reading): on 25K the ' + tr.lt.min + ' minimum equals the ' + tr.lt.cap1[0] + ' cap, so every 25K payout is exactly ' + tr.lt.min + '. And payout 1 needs ' + tr.lt.goal1[1] + ' of profit on 50K to withdraw at most ' + tr.lt.cap1[1] + '.') },

    { id: 'select-300k', label: 'Select 300K', html:
      '<h2 id="select-300k">Tradeify Select 300K payout rules</h2>' +
      P('The Select 300K is no longer a limited release: Tradeify made it a permanent plan. It lists at ' + tr.k3.price[0] + ' in Tradeify’s help center (its homepage card showed ' + tr.k3.price[1] + ' on ' + VERIFIED + '), with a ' + tr.k3.target + ' target, ' + tr.k3.mll + ' end-of-day drawdown, a ' + tr.k3.dll + ' daily loss limit and 40% consistency only.') +
      UL([
        '<strong>Flex path:</strong> ' + esc(tr.k3.flex) + '.',
        '<strong>Daily path:</strong> ' + esc(tr.k3.daily) + '.',
        '<strong>Limits:</strong> ' + esc(tr.k3.limits) + '. Up to ' + esc(tr.k3.contracts) + ', and no resets.',
      ]) },

    { id: 'which-account', label: 'Which account', html:
      '<h2 id="which-account">Growth vs Select vs Lightning: which Tradeify account?</h2>' +
      cards([
        { tag: 'No eval consistency', title: 'Growth', good: 'passing on your own schedule, then a cap that grows to ' + VF.tradeify.growth.caps[3][1] + ' on 50K.', watch: 'a soft daily loss limit (' + range(tr.growth.dll) + ') and 35% funded consistency.' },
        { tag: 'Daily payouts', title: 'Select Daily', good: 'withdrawing every day, with no funded consistency rule.', watch: 'a buffer to keep in the account, a funded DLL, and smaller caps (' + range(tr.daily.cap) + ').' },
        { tag: 'No DLL', title: 'Select Flex', good: 'no daily loss limit (25K–150K) and no funded consistency rule.', watch: '5 winning days per payout and at most 50% of profit per request.' },
        { tag: 'No evaluation', title: 'Lightning', good: 'skipping the evaluation (one-time ' + range(tr.lt.price) + ' list).', watch: 'a ' + tr.lt.min + ' minimum, big first-payout profit goals and 20–30% consistency.' },
      ]) +
      H3('Tradeify Select vs Growth') +
      P('<strong>Growth</strong> has no consistency rule in the evaluation but a soft DLL; <strong>Select</strong> has no DLL in the evaluation (25K–150K) but a 30%, 40% or 50% consistency rule and a 2–4 day minimum. Once funded it flips: Growth applies 35% consistency, while neither Select path has a consistency rule. On price, Select (40% default) lists at ' + tr.sel.price.join(' / ') + ' against Growth’s ' + tr.growth.price.join(' / ') + ' (25K–150K).') +
      H3('Tradeify Select Daily vs Flex') +
      P('<strong>Daily</strong> if you want cash every day and can live with a funded DLL (' + range(tr.daily.dll) + ') and caps of ' + range(tr.daily.cap) + '. <strong>Flex</strong> if you want no DLL and bigger caps (' + range(tr.flexp.cap) + '), and are fine waiting for 5 winning days and taking half your profit at a time.') },

    { id: 'all-accounts', label: 'Rules for every account', html:
      '<h2 id="all-accounts">Rules that apply to every Tradeify funded account</h2>' +
      UL([
        '<strong>Hold time:</strong> to request a payout, more than 50% of your trades and more than 50% of your profit must come from trades held longer than 10 seconds.',
        '<strong>Session:</strong> close all positions by 4:45 PM ET (12:59 PM on holiday half-days); open positions are closed for you without failing the account.',
        '<strong>Drawdown lock:</strong> a funded drawdown locks at the starting balance + $100 once your end-of-day profit reaches the drawdown amount + $100, or as soon as you request a payout.',
        '<strong>Accounts:</strong> up to 5 sim-funded accounts in any mix, per person and per household (3 for residents of Spain, Italy, Brazil and Colombia), with at most 3 funded 300K accounts.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Other firms: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
        '<strong>Copy trading and hedging:</strong> copying your own trades across your own accounts in the same direction is allowed; copying between people is not. Hedging is banned in one account, across accounts and against your accounts at other prop firms.',
        '<strong>Activity:</strong> Tradeify’s account articles ask for at least one trade a week.',
        '<strong>Going live:</strong> Tradeify considers you for Elite Live after 3 payouts on one account or 10 in total (its homepage says 5 approved payouts). Elite Live pays 80/20.',
      ]) },

    { id: 'timing', label: 'How fast Tradeify pays', html:
      '<h2 id="timing">How fast Tradeify pays</h2>' +
      P('Every sim-funded payout goes through Rise. Tradeify says requests are usually processed within 24 hours of approval once your Rise onboarding is done (up to 72 hours at weekends); its trader agreement says 24–48 hours, and its homepage markets “1 hour payouts”. From Rise you withdraw by bank ACH (1–3 business days) or crypto (usually hours). Source: Tradeify help center and agreement, read ' + VERIFIED + '.') },

    { id: 'how-to-request', label: 'How to request', html:
      '<h2 id="how-to-request">How to request a Tradeify payout</h2>' +
      steps([
        '<strong>Meet your path’s trigger.</strong> Growth: 5 profitable days and the balance threshold. Select Daily: profit above the buffer. Select Flex: 5 winning days. Lightning: the payout profit goal and consistency.',
        '<strong>Size the request</strong> between the minimum and the cap; on Select Flex no more than 50% of profit, and on Select Daily no more than 2× the profit since your last payout.',
        '<strong>Check the account rules</strong>: the 10-second rule, no hedging and positions closed by 4:45 PM ET.',
        '<strong>Submit it from your Tradeify dashboard</strong> and finish your Rise onboarding, then withdraw from Rise by bank or crypto.',
      ]) },

    { id: 'denied', label: 'Why payouts get held', html:
      '<h2 id="denied">Why Tradeify payouts get held or denied</h2>' +
      UL([
        '<strong>Consistency over the limit:</strong> 35% on funded Growth, or 20–30% on Lightning depending on the payout number.',
        '<strong>Too few qualifying days:</strong> Growth and Flex days below the size threshold don’t count.',
        '<strong>Balance or buffer not cleared</strong> on Growth or Select Daily.',
        '<strong>Amount outside the limits:</strong> below the minimum (' + tr.lt.min + ' on Lightning) or above the cap.',
        '<strong>Short-hold trading:</strong> too many trades, or too much profit, from trades held 10 seconds or less.',
        '<strong>Account rules:</strong> more than 5 funded accounts in a household, hedging (including against your accounts at other firms), or copying another trader.',
      ]) +
      P('Background: ' + L('/blog/how-prop-firm-payouts-work', 'how prop firm payouts work') + ' · ' + L('/blog/prop-firm-consistency-rules', 'prop firm consistency rules') + '.') +
      cta('tradeify', 'Buying an account? Code CHAMP took ' + tr.champ + '% off at Tradeify’s checkout on Nov 30, 2026. ' + (exists('/firms/tradeify/promo-code') ? L('/firms/tradeify/promo-code', 'Prices by plan') + '.' : 'Confirm the total before you pay.')) },
  ],
  faq: () => [
    { q: 'What are Tradeify’s payout rules?', a: 'Every sim-funded path pays 90/10. Growth pays after 5 profitable days with 35% funded consistency; Select Daily pays daily from profit above a buffer; Select Flex pays after 5 winning days, up to 50% of profit; Lightning pays once you hit a profit goal with 20–30% consistency. Each path has its own caps and minimums.' },
    { q: 'What are the Tradeify Select payout rules?', a: 'Select Daily: daily requests from profit above a ' + tr.daily.buffer.join(' / ') + ' buffer, capped at ' + tr.daily.cap.join(' / ') + ', ' + VF.tradeify.selectDaily.minReq + ' minimum. Select Flex: after 5 winning days, up to 50% of profit capped at ' + tr.flexp.cap.join(' / ') + ', ' + VF.tradeify.selectFlex.minReq + ' minimum. Neither has a funded consistency rule. Values run 25K / 50K / 100K / 150K for accounts bought from Sep 1, 2026.' },
    { q: 'What are the Tradeify Growth payout rules?', a: 'You need 5 profitable days (over ' + VF.tradeify.growth.dayMin.join(' / ') + ') and a minimum balance, with a 35% funded consistency rule. Payout 1 is capped at ' + VF.tradeify.growth.caps[0].join(' / ') + ' and payout 4 onward at ' + VF.tradeify.growth.caps[3].join(' / ') + ' for 25K / 50K / 100K / 150K.' },
    { q: 'Tradeify Select vs Growth: which is better?', a: 'Growth has no evaluation consistency rule but a soft DLL, and 35% consistency once funded. Select has a 30%, 40% or 50% evaluation rule and no evaluation DLL on 25K–150K, and no consistency rule once funded, where you choose Daily or Flex payouts.' },
    { q: 'Tradeify Select Daily vs Flex: what is the difference?', a: 'Select Daily lets you request every day from profit above a buffer, with a funded DLL and caps of ' + range(tr.daily.cap) + '. Select Flex has no DLL and caps of ' + range(tr.flexp.cap) + ', but needs 5 winning days per payout and pays at most 50% of profit.' },
    { q: 'What are the Tradeify Lightning funded payout rules?', a: 'Lightning has no evaluation. Each payout needs a profit goal (' + tr.lt.goal1.join(' / ') + ' for payout 1) and 20% / 25% / 30% consistency, with a ' + tr.lt.min + ' minimum and caps of ' + tr.lt.cap1.join(' / ') + ' for payouts 1–3. There is no minimum number of days.' },
    { q: 'Which Tradeify account has daily payouts?', a: 'Select Daily. You pass the Select evaluation, choose the Daily path, and can then request every day from profit above the buffer.' },
    { q: 'What is the Tradeify max payout on a 50K account?', a: 'Per request on 50K: Growth ' + VF.tradeify.growth.caps[0][1] + ' rising to ' + VF.tradeify.growth.caps[3][1] + ', Select Daily ' + tr.daily.cap[1] + ', Select Flex ' + tr.flexp.cap[1] + ' (50% of profit), and Lightning ' + tr.lt.cap1[1] + ' rising to ' + tr.lt.cap2[1] + '. The largest cap at Tradeify is the Select 300K Flex path, up to $10,000 per payout.' },
    { q: 'What is the Tradeify minimum payout?', a: 'Growth ' + VF.tradeify.growth.minReq.join(' / ') + ' by size, Select Daily and Select Flex ' + VF.tradeify.selectDaily.minReq + ', and Lightning ' + tr.lt.min + '.' },
    { q: 'How fast does Tradeify pay?', a: 'Tradeify says payouts are usually processed within 24 hours of approval once your Rise onboarding is done (up to 72 hours at weekends). From Rise you withdraw by bank ACH (1–3 business days) or crypto.' },
    { q: 'Does Tradeify pay out in crypto?', a: 'Yes, on every plan. All sim-funded payouts go through Rise, where you can withdraw by bank ACH or crypto.' },
    { q: 'How many Tradeify funded accounts can you have?', a: 'Up to 5 sim-funded accounts in any mix of Growth, Select and Lightning, per person and per household (3 for residents of Spain, Italy, Brazil and Colombia), with at most 3 funded 300K accounts.' },
  ],
  related: () => [['/firms/tradeify', 'Tradeify review'], ['/firms/tradeify/promo-code', 'Tradeify promo code'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm'], ['/best/best-prop-firms-fast-payouts', 'Fastest payout prop firms'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms']],
},

/* ---------------------------------------------------------------- Top One payout rules (P1) */
{
  url: '/firms/top-one-futures/payout-rules', firm: 'top-one-futures', wave: 2, crumb: 'Payout rules', checked: '2026-11-30',
  title: 'Top One Futures Payout Rules 2026: Elite, Instant & Ignite',
  metaDesc: 'Top One Futures payout rules for Elite Access, Elite Daily, Instant Sim Funded and Ignite: 90/10 split, caps by size, buffers, consistency and minimums.',
  h1: 'Top One Futures Payout Rules (2026): Elite Access, Elite Daily, Instant Sim &amp; Ignite',
  eyebrow: 'Top One Futures · Payout rules',
  dek: 'Top One’s four paths all pay a flat 90% on sim-funded accounts, and every sim-funded withdrawal is capped. What differs is the trigger: profitable days, a daily buffer, or a profit target. Here are the numbers for each path at every size.',
  topNote: () => 'Buying a Top One account? Use code CHAMP at checkout and check the total. Every plan’s price: ' + L('/firms/top-one-futures/promo-code', 'Top One Futures promo code') + '.',
  answer: () => [
    'All four paths pay <strong>90/10</strong> on sim-funded accounts (Pre-Live and Live pay 80/20), every sim-funded withdrawal is capped, and payouts go through Rise only.',
    '<strong>Elite Access:</strong> request after 5 profitable days (' + range(to.ea.days) + '+) with profit above the buffer + $500 (' + range(to.ea.profitNeeded) + '). ' + to.ea.min + ' minimum, ' + range(to.ea.cap) + ' cap.',
    '<strong>Elite Daily:</strong> request every 24 hours from day 1, keeping a ' + range(to.ed.buffer) + ' buffer. ' + to.ed.min + ' minimum, ' + range(to.ed.cap) + ' cap, no funded consistency rule.',
    '<strong>Instant Sim Funded:</strong> no evaluation. Profit target of 6% for payout 1, then 5%, then 4%, with 20% consistency and a ' + range(to.ins.cap) + ' cap.',
    '<strong>Ignite:</strong> no evaluation. 5% profit target per payout, 15% consistency, ' + to.ig.min + ' minimum, ' + range(to.ig.cap) + ' cap.',
  ],
  sections: () => [
    { id: 'at-a-glance', label: 'At a glance', html:
      '<h2 id="at-a-glance">Top One Futures payout rules at a glance</h2>' +
      table(['Plan', 'Type', 'When you can request', 'Min', 'Cap per request', 'Funded consistency'], [
        ['<a href="#elite-access">Elite Access</a>', 'One-time ' + to.ea.fee + ' eval + activation', 'After 5 profitable days, above buffer + $500', to.ea.min, range(to.ea.cap), '40%'],
        ['<a href="#elite-daily">Elite Daily</a>', 'Evaluation (billing: see below)', 'Every 24 hours from day 1, above the buffer', to.ed.min, range(to.ed.cap), 'None'],
        ['<a href="#instant-sim-funded">Instant Sim Funded</a>', 'One-time, no eval', 'At the 6% → 5% → 4% profit target', 'Not stated', range(to.ins.cap), '20%'],
        ['<a href="#ignite">Ignite</a>', 'One-time, no eval', 'At the 5% profit target (no minimum days)', to.ig.min, range(to.ig.cap), '15%'],
      ], 'All four paths: 90/10 split on sim-funded accounts. Ranges run 25K → 150K. Source: help.toponefutures.com and toponefutures.com, read ' + VERIFIED + '.', 'fs-glance') +
      P('From the 2nd payout on the Elite plans, at least 50% of each payout must be new profit made since the previous payout (Top One’s “daily progression rule”). Top One says it has paid ' + esc(to.total) + ' to traders (firm-published). For prices, platforms and our take, see our ' + L('/firms/top-one-futures', 'Top One Futures review') + '.') },

    { id: 'elite-access', label: 'Elite Access', html:
      '<h2 id="elite-access">Top One Elite Access payout rules</h2>' +
      P('Elite Access is a ' + to.ea.fee + ' one-time evaluation at every size, with no DLL and no consistency rule while you are evaluated: the minimum is 1 trading day and you have 30 days to reach the target. After passing you pay an activation fee, and the funded account adds a soft DLL and a 40% consistency rule.') +
      sizeTable('access', to.sizes, 'Elite Access', [
        ['Evaluation fee', to.ea.fee + ' one-time at every size'],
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
      ], 'There is no fixed “every 5 days” calendar: the homepage’s “5 Day Payouts” means 5 profitable days. Resets: ' + to.ea.evalReset + ' for the evaluation, ' + to.ea.fundedReset + ' funded. Live: reviewed after 3 payouts, and only one account moves live.') +
      UL([
        '<strong>Elite Access Intraday</strong> is the same plan with an intraday trailing funded drawdown and a lower activation fee (' + to.ea.intradayActivation.join(' / ') + '); funded resets are ' + VF.topone.eaIntradayFundedReset.join(' / ') + '. Its funded drawdown trails until your first payout request, then locks at the starting balance + $100.',
        '<strong>Elite Access Static</strong> uses a static drawdown in the evaluation, then an end-of-day trailing drawdown once funded, with the same activation fees.',
        '<strong>News:</strong> on funded Elite accounts, no trades 2 minutes before or after high-impact news.',
      ]) },

    { id: 'elite-daily', label: 'Elite Daily', html:
      '<h2 id="elite-daily">Top One Elite Daily payout rules</h2>' +
      P('Elite Daily is an evaluation with a 40% consistency rule. Once funded there is no consistency rule and you can request every 24 hours from day 1, as long as the buffer stays in the account. Billing is unsettled: Top One’s site sold Elite Daily as a one-time fee on ' + VERIFIED + ', while its help center still describes a monthly subscription.') +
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
      ], 'No activation fee. The funded drawdown locks at the starting balance + $100. Live review follows 5 payouts. Max 5 accounts per household, evaluation and funded combined.') },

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

    { id: 'all-accounts', label: 'Rules for every account', html:
      '<h2 id="all-accounts">Rules that apply to every Top One account</h2>' +
      UL([
        '<strong>Session:</strong> trades are closed automatically at 4:10 PM ET (4:00 PM on Fridays), so nothing is held overnight. Ignite’s own article says 4:00 PM ET.',
        '<strong>Trading:</strong> no EAs or bots, and trades must stay open more than 10 seconds.',
        '<strong>Inactivity:</strong> 14 days without a trade is a hard breach.',
        '<strong>Payouts:</strong> Rise only, and you need a verified Rise account. No account can be reset after it has received a payout.',
        '<strong>Live:</strong> Pre-Live and Live accounts pay 80/20 with daily payouts. Pre-Live caps withdrawals at ' + VF.topone.preLiveCaps.join(' / ') + ' (25K–150K) before full Live, which is uncapped.',
      ]) },

    { id: 'which-plan', label: 'Which plan', html:
      '<h2 id="which-plan">Which Top One plan fits? Elite vs Instant vs Ignite</h2>' +
      cards([
        { tag: 'Lowest entry fee', title: 'Elite Access', good: 'a ' + to.ea.fee + ' entry and a 1-day minimum with no evaluation DLL or consistency rule.', watch: 'the ' + range(to.ea.activation) + ' activation fee after passing, a funded DLL and 40% funded consistency.' },
        { tag: 'Daily payouts', title: 'Elite Daily', good: 'requests every 24 hours and no funded consistency rule.', watch: 'a 40% evaluation rule and unsettled billing (one-time on Top One’s site, monthly per its help center).' },
        { tag: 'No evaluation', title: 'Instant Sim Funded', good: 'skipping the evaluation with bigger caps (' + range(to.ins.cap) + ') and no news rule.', watch: 'the highest one-time price (' + range(to.ins.price) + ' list) and 20% consistency.' },
        { tag: 'No evaluation, lower price', title: 'Ignite', good: 'the cheaper way to skip the evaluation (' + range(to.ig.price) + ' list).', watch: '15% consistency and ' + range(to.ig.cap) + ' caps.' },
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
        ['Elite Access: evaluation', to.ea.fee + ' at every size'],
        ['Elite Access: activation after passing', to.ea.activation],
        ['Elite Access Intraday: activation', to.ea.intradayActivation],
        ['Elite Daily (no activation fee)', to.ed.price],
        ['Instant Sim Funded: one-time', to.ins.price],
        ['Ignite: one-time', to.ig.price],
      ], 'List prices, read ' + VERIFIED + '. The optional No-DLL add-on was discontinued on Nov 30, 2026 (accounts bought with it keep it). Use code CHAMP at checkout; we couldn’t confirm the amount it takes off without opening an account, so check the total.') +
      callout('', 'LaunchPad', '<p>Top One’s limited LaunchPad releases sell out quickly: X-Ultra and X-Daily Spark are sold out, and the current release, X-HYPER (50K–150K), showed 0 of 1,500 accounts left on ' + VERIFIED + '.</p>') },

    { id: 'how-to-request', label: 'How to request', html:
      '<h2 id="how-to-request">How to request a Top One payout</h2>' +
      steps([
        '<strong>Meet the trigger:</strong> Elite Access, 5 profitable days and profit above the buffer + $500; Elite Daily, profit above the buffer; Instant Sim, the current profit target; Ignite, the 5% target.',
        '<strong>Check consistency:</strong> 40% (Elite Access), 20% (Instant Sim) or 15% (Ignite). Elite Daily funded has none.',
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
        '<strong>Account rules:</strong> limits are per household and per category, accounts in a category must be the same size, copy trading is allowed only between the same plan type and size, and if anyone in the household is live no sim accounts are allowed.' + more('/blog/how-many-prop-firm-accounts-can-you-have', 'Other firms: ' + L('/blog/how-many-prop-firm-accounts-can-you-have', 'how many prop firm accounts you can have') + '.'),
      ]) +
      P('More: ' + L('/blog/how-prop-firm-payouts-work', 'how prop firm payouts work') + ' · ' + L('/blog/prop-firm-consistency-rules', 'prop firm consistency rules') + '.') +
      cta('top-one-futures', champLine('top-one-futures')) },
  ],
  faq: () => [
    { q: 'What are Top One Futures’ payout rules?', a: 'All four paths pay 90/10 on sim-funded accounts (80/20 once Pre-Live or Live) and cap each sim-funded withdrawal. Elite Access pays after 5 profitable days above a buffer; Elite Daily pays every 24 hours above a buffer; Instant Sim Funded pays at a 6% → 5% → 4% profit target with 20% consistency; Ignite pays at a 5% target with 15% consistency.' },
    { q: 'What are the Top One Elite Access payout rules?', a: 'You need 5 profitable days of ' + to.ea.days.join(' / ') + '+ and profit of ' + to.ea.profitNeeded.join(' / ') + ' (the buffer + $500) for 25K / 50K / 100K / 150K, plus 40% funded consistency. The minimum is ' + to.ea.min + ' and the cap is ' + to.ea.cap.join(' / ') + ' per request.' },
    { q: 'What are the Top One Elite Daily payout rules?', a: 'Once funded you can request every 24 hours from day 1, keeping a buffer of ' + to.ed.buffer.join(' / ') + ' in the account. The minimum is ' + to.ed.min + ', the cap is ' + to.ed.cap.join(' / ') + ' per request, and there is no funded consistency rule.' },
    { q: 'What are the Top One Ignite instant funding payout rules?', a: 'Each payout needs a 5% profit target (recalculated after every payout) and 15% consistency, with no minimum days. The minimum request is ' + to.ig.min + ' and the cap is ' + to.ig.cap.join(' / ') + '. Like every Top One account, no bots and trades closed by the session close.' },
    { q: 'Instant Sim Funded vs Ignite: what is the difference?', a: 'Both skip the evaluation and pay 90/10. Instant Sim Funded costs more (' + range(to.ins.price) + ' list), has 20% consistency and caps of ' + range(to.ins.cap) + '. Ignite is cheaper (' + range(to.ig.price) + ' list) but has 15% consistency and caps of ' + range(to.ig.cap) + '.' },
    { q: 'Does Top One Futures have a payout cap?', a: 'Yes. Every sim-funded withdrawal is capped: Elite Access ' + range(to.ea.cap) + ', Elite Daily ' + range(to.ed.cap) + ', Instant Sim Funded ' + range(to.ins.cap) + ' and Ignite ' + range(to.ig.cap) + ' per request. Pre-Live accounts are capped too; full Live accounts are not.' },
    { q: 'What is the Top One Futures activation fee?', a: 'Elite Access has one: ' + to.ea.activation.join(' / ') + ' after you pass the ' + to.ea.fee + ' evaluation (' + to.ea.intradayActivation.join(' / ') + ' on Elite Access Intraday). Elite Daily has no activation fee, and Instant Sim Funded and Ignite are one-time purchases.' },
    { q: 'How does Top One Futures pay you?', a: 'Through Rise only: you need a verified Rise account before your first payout.' },
    { q: 'What is the Top One daily progression rule?', a: 'On the Elite plans, from the 2nd payout on, at least 50% of each payout must be new profit made since your previous payout.' },
    { q: 'How do you get a live account at Top One Futures?', a: 'Elite Access accounts are reviewed for live after 3 payouts, and only one account moves live. Elite Daily is considered after 5 payouts, and Ignite is reviewed after 3. Pre-Live and Live accounts pay 80/20.' },
  ],
  related: () => [['/firms/top-one-futures', 'Top One Futures review'], ['/firms/top-one-futures/promo-code', 'Top One Futures promo code'], ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-consistency-rules', 'Consistency rules by firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms'], ['/blog/instant-funding-vs-evaluation-prop-firms', 'Instant funding vs evaluation'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm']],
},

/* ---------------------------------------------------------------- Alpha promo code (P1; reworked Nov 30, 2026) */
{
  url: '/firms/alpha-futures/promo-code', firm: 'alpha-futures', wave: 2, crumb: 'Promo code', checked: '2026-11-30', stamp: '2026-12',
  title: 'Alpha Futures Promo Code ({STAMP}): CHAMP for 40% Off',
  metaDesc: 'Alpha Futures promo code CHAMP takes 40% off (owner-confirmed at checkout Oct 27, 2026). Zero, Standard, Advanced and Direct prices by size.',
  h1: 'Alpha Futures Promo Code ({STAMP_LONG}): CHAMP for 40% Off',
  eyebrow: 'Alpha Futures · Promo code',
  dek: 'Code CHAMP takes 40% off at Alpha Futures: our team confirmed it at checkout on Oct 27, 2026. Below are Alpha’s list prices for every plan and size (checked Nov 30, 2026), the price with 40% off, what the code covers and how to apply it.',
  topCta: 'Code CHAMP: 40% off at Alpha (confirmed by our team at checkout on Oct 27, 2026). Confirm the total before you pay.',
  answer: () => [
    '<strong>Code: CHAMP</strong>, 40% off at checkout (owner-confirmed Oct 27, 2026). We haven’t re-checked it on each plan, so confirm the total; the checkout total is the final word.',
    '<strong>Example:</strong> a 50K Zero lists at ' + al.zero.price[1] + ' a month and comes to ' + off(al.zero.price[1], al.champ) + ' with 40% off. A 50K Direct goes from ' + al.dir.price[1] + ' to ' + off(al.dir.price[1], al.champ) + ' one-time.',
    '<strong>Activation is $0</strong> on every plan and the monthly subscription stops when you pass, so the evaluation price is the main cost a code reduces.',
    '<strong>Not verified:</strong> whether the 40% repeats on later monthly renewals, and whether it applies to resets or Standard’s new no-consistency add-on.',
    'The cheapest way in is a Zero 25K: ' + al.zero.price[0] + ' list, ' + off(al.zero.price[0], al.champ) + ' with 40% off.',
  ],
  sections: () => {
    const rows = [];
    const add = (plan, sizes, prices, billing) => sizes.forEach((z, i) => rows.push([plan + ' ' + z, billing, prices[i], off(prices[i], al.champ)]));
    add('Zero', al.zero.sizes, al.zero.price, 'Monthly');
    add('Standard', al.std.sizes, al.std.price, 'Monthly');
    add('Advanced', al.adv.sizes, al.adv.price, 'Monthly');
    add('Direct', al.dir.sizes, al.dir.price, 'One-time');
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The Alpha Futures promo code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with Alpha Futures. Enter it at checkout and it takes 40% off the plan price. Our link opens Alpha’s sign-up page with CHAMP in the address (<span class="term">/signup/CHAMP/</span>), and the referral field on that page is filled in with CHAMP. Check that the 40% shows in the total before you pay.') +
        checkedTable([
          ['Oct 27, 2026', 'Our checkout with code CHAMP', '40% off the plan price'],
          ['Nov 30, 2026', 'Alpha’s pricing (alpha-futures.com and help.alpha-futures.com)', 'List prices for every plan and size below; Zero 50K is now ' + al.zero.price[1] + ' a month'],
          ['Nov 30, 2026', 'Alpha’s sign-up page, opened through our link', 'The referral field is pre-filled with CHAMP'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">Alpha Futures prices with CHAMP</h2>' +
        P('List prices from Alpha, with 40% taken off. Zero, Standard and Advanced bill monthly until you pass; Direct is a single payment.') +
        table(['Plan', 'Billing', 'List', 'With CHAMP (40% off)'], rows,
          '“With CHAMP” is our arithmetic: list price minus 40%, the rate our team saw at checkout on Oct 27, 2026. We haven’t verified whether the discount repeats on later monthly renewals. List prices: alpha-futures.com and help.alpha-futures.com, read ' + VERIFIED + '.', 'fs-promo') +
        P('Standard now offers an optional add-on that removes the qualified consistency rule for +' + al.std.addOn.join(' / +') + ' (50K / 100K / 150K, on Alpha’s pricing cards ' + VERIFIED + '). We haven’t verified whether CHAMP applies to it.') },
      { id: 'what-it-covers', label: 'What it covers', html:
        '<h2 id="what-it-covers">What the code covers (and what we haven’t verified)</h2>' +
        table(['Item', 'Discount?', 'Notes'], [
          ['Zero, Standard, Advanced evaluation', '40% (our arithmetic)', 'Our team saw 40% at checkout on Oct 27, 2026; we haven’t re-checked each plan, so confirm the total. Monthly billing stops when you pass.'],
          ['Direct (one-time)', '40% (our arithmetic)', 'Straight to funded; no evaluation. Confirm the total at checkout.'],
          ['Activation fee', 'Nothing to discount', '$0 on every plan (Advanced since Jul 8, 2026).'],
          ['Standard no-consistency add-on', 'Not verified', '+' + al.std.addOn.join(' / +') + ' on Alpha’s pricing cards.'],
          ['Evaluation resets', 'Not verified', 'Zero ' + range(al.zero.evalReset) + ' · Standard ' + range(al.std.evalReset) + ' · Advanced ' + range(al.adv.evalReset) + '.'],
          ['Qualified resets', 'Not verified', 'Zero ' + range(al.zero.qualReset) + ' · Standard ' + range(al.std.qualReset) + '; usable twice, before your first payout request.'],
          ['Later monthly renewals', 'Not verified', 'Check your billing page after the first month.'],
        ]) +
        P('Payout rules don’t change with the code you use. The rules for each plan are in ' + L('/firms/alpha-futures/payout-rules', 'Alpha Futures payout rules') + '.') },
      { id: 'how-to-apply', label: 'How to apply', html:
        '<h2 id="how-to-apply">How to use code CHAMP at Alpha Futures</h2>' +
        steps([
          '<strong>Open Alpha Futures through our link.</strong> It goes to Alpha’s sign-up page with CHAMP in the address and in the referral field.',
          '<strong>Choose your plan and size:</strong> Zero (' + al.zero.sizes.join(' / ') + '), Standard (' + al.std.sizes.join(' / ') + '), Advanced (' + al.adv.sizes.join(' / ') + ') or Direct (' + al.dir.sizes.join(' / ') + ').',
          '<strong>Enter CHAMP</strong> in the promo field at checkout if it isn’t already there, exactly as written, with no spaces.',
          '<strong>Check the total</strong> before you pay. It should be 40% below the list price for your plan; if it isn’t, see the fixes below.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">Alpha Futures code not working? Check these</h2>' +
        UL([
          '<strong>Typo or space:</strong> type CHAMP yourself rather than pasting, so no stray spaces come with it.',
          '<strong>The code field doesn’t show CHAMP:</strong> the 40% applies only when CHAMP is the code on your order.',
          '<strong>It’s a reset, add-on or renewal:</strong> we haven’t verified that the code applies to those.',
          '<strong>Coupon-site codes:</strong> auto-generated coupon pages often list codes we can’t verify. We publish only CHAMP, with the figure and the date we confirmed it.',
          '<strong>Still stuck:</strong> contact Alpha’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
        ]) +
        cta('alpha-futures', 'Code CHAMP: 40% off at Alpha (confirmed by our team at checkout on Oct 27, 2026). Confirm the total before you pay.') },
    ];
  },
  faq: () => [
    { q: 'What is the Alpha Futures promo code?', a: 'CHAMP. It takes 40% off; our team confirmed the 40% at checkout on Oct 27, 2026. We haven’t re-checked it on each plan, so check the total at checkout before you pay.' },
    { q: 'Is there an Alpha Futures discount code?', a: 'Yes: CHAMP takes 40% off at checkout (owner-confirmed Oct 27, 2026). Activation is $0 on every plan, so the evaluation or Direct price is what the code reduces.' },
    { q: 'How much is Alpha Futures with the code?', a: 'At 40% off Alpha’s list prices (our arithmetic; the checkout total is the final word): Zero ' + a40(al.zero.price).join(' / ') + ' a month (' + al.zero.sizes.join(' / ') + '), Standard ' + a40(al.std.price).join(' / ') + ', Advanced ' + a40(al.adv.price).join(' / ') + ', and Direct ' + a40(al.dir.price).join(' / ') + ' one-time.' },
    { q: 'Does the Alpha Futures code work on monthly renewals?', a: 'We haven’t verified it. Zero, Standard and Advanced bill monthly until you pass, so check your billing page after the first month.' },
    { q: 'Does the code work on Alpha Futures resets?', a: 'We haven’t verified that it does. Evaluation resets are ' + range(al.zero.evalReset) + ' on Zero, ' + range(al.std.evalReset) + ' on Standard and ' + range(al.adv.evalReset) + ' on Advanced.' },
    { q: 'Does Alpha Futures have an activation fee?', a: 'No. Activation is $0 on every plan, including Advanced accounts bought after Jul 8, 2026. The monthly subscription stops when you pass.' },
    { q: 'Is there an Alpha Futures Black Friday code?', a: 'Alpha ran its own Black Friday offers, which ended on Nov 30, 2026. We publish only our own code: CHAMP takes 40% off (owner-confirmed at checkout Oct 27, 2026).' },
    { q: 'Why is my Alpha Futures promo code not working?', a: 'The usual causes are a typo or extra space, a different code in the field or a code from a coupon site that we can’t verify. We haven’t verified that codes apply to resets, add-ons or renewals. Type CHAMP and check the total.' },
    { q: 'Are the Alpha Futures codes on Reddit and coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish its figure only with the date we confirmed it at checkout.' },
  ],
  related: () => [['/firms/alpha-futures', 'Alpha Futures review'], ['/firms/alpha-futures/payout-rules', 'Alpha Futures payout rules'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- Apex promo code (P1; reworked Nov 30, 2026) */
{
  url: '/firms/apex-trader/promo-code', firm: 'apex-trader', wave: 2, crumb: 'Coupon code', checked: '2026-11-30', stamp: '2026-12',
  title: 'Apex Trader Funding Coupon Code ({STAMP}): CHAMP, 90% Off',
  metaDesc: 'Apex coupon code CHAMP takes 90% off evaluations (confirmed at checkout Oct 27, 2026). Intraday and EOD prices, the activation fee and what it won’t cover.',
  h1: 'Apex Trader Funding Coupon Code ({STAMP_LONG}): CHAMP for 90% Off',
  eyebrow: 'Apex Trader Funding · Coupon code',
  dek: 'Code CHAMP takes 90% off an Apex evaluation: our team confirmed it at checkout on Oct 27, 2026, and Apex’s own pricing showed 90% coupon pricing on Nov 30, 2026. Here is every Intraday and EOD price, the all-in cost with the activation fee and what the code doesn’t cover.',
  topCta: 'Code CHAMP: 90% off Apex evaluations (confirmed by our team at checkout on Oct 27, 2026). Not applied to resets or the PA activation fee.',
  answer: () => [
    '<strong>Code: CHAMP</strong>, 90% off the evaluation on Intraday Trail or EOD Trail, at every size. Our team confirmed it at checkout on Oct 27, 2026, and Apex’s own pricing showed 90% coupon pricing on Nov 30, 2026. Apex runs rolling sales, so the checkout total is the final word.',
    '<strong>Example:</strong> a 50K Intraday Standard evaluation goes from ' + ap.price.intradayStd[1] + ' list to ' + off(ap.price.intradayStd[1], ap.champ) + '. Every size and build is in the tables below.',
    '<strong>Not covered:</strong> resets and the PA activation fee (Apex’s help center). Apex evaluations have no resets anyway: they are a one-time fee, active for 30 days.',
    '<strong>Activation fee:</strong> Standard builds charge a one-time PA activation fee when you pass: ' + ap.act + ' at every size on Apex’s site on Nov 30, 2026 (' + ap.actOld.intraday[0] + '–' + ap.actOld.eod[3] + ' in its October and November pricing). No-Activation builds have none.',
    '<strong>Which build is cheaper:</strong> with 90% off, the No-Activation build costs less all-in ' + APEX_ALLIN.naSummary + ' (our arithmetic, table below). Without a code, Standard plus the activation fee is far cheaper.',
  ],
  sections: () => {
    const sz = ap.sizes;
    const pr = ap.price;
    const A = APEX_ALLIN;
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The Apex Trader Funding coupon code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with Apex. It takes 90% off the evaluation: our team confirmed it at checkout on Oct 27, 2026, and Apex’s picker showed 90% coupon pricing on Standard and No-Activation builds on Nov 30, 2026. Check the total on a No-Activation build; we haven’t tested CHAMP on one. Apex runs rolling sales, so the percentage you see can change; the total at checkout is what you pay.') +
        checkedTable([
          ['Oct 27, 2026', 'Our checkout with code CHAMP', '90% off an Apex evaluation'],
          ['Nov 30, 2026', 'Apex’s product picker (apextraderfunding.com)', 'List prices for every Intraday and EOD build, 90% coupon pricing on each and a ' + ap.act + ' PA activation fee at every size'],
          ['Nov 30, 2026', 'Apex’s help center (coupon codes)', 'Codes don’t cover resets or PA activation fees'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">Apex prices with CHAMP, by size</h2>' +
        H3('Intraday Trail', 'prices-intraday') +
        sizeTable('intraday-price', sz, 'Intraday Trail', [
          ['Standard: list', pr.intradayStd], ['Standard: with CHAMP', x90(pr.intradayStd)],
          ['No-Activation: list', pr.intradayNoAct], ['No-Activation: with CHAMP', x90(pr.intradayNoAct)],
        ]) +
        H3('EOD Trail', 'prices-eod') +
        sizeTable('eod-price', sz, 'EOD Trail', [
          ['Standard: list', pr.eodStd], ['Standard: with CHAMP', x90(pr.eodStd)],
          ['No-Activation: list', pr.eodNoAct], ['No-Activation: with CHAMP', x90(pr.eodNoAct)],
        ], '“With CHAMP” is list minus 90%; Apex’s own picker showed the same coupon prices on Nov 30, 2026. List prices: apextraderfunding.com, read ' + VERIFIED + '. Apex moves its No-Activation prices between sales (its 25K Intraday No-Activation price is above its 50K one at the moment), so confirm your build at checkout.') +
        P('Both types share the same targets (' + ap.target.join(' / ') + ') and drawdown (' + ap.dd.join(' / ') + '). EOD Trail evaluations add a daily loss limit of ' + ap.eodDll.join(' / ') + '. If you are unsure which type to buy, read ' + L('/blog/apex-drawdown-explained', 'Apex drawdown explained') + '.') },
      { id: 'all-in', label: 'All-in cost', html:
        '<h2 id="all-in">Standard vs No-Activation: the all-in cost to get funded</h2>' +
        P('A Standard evaluation is cheaper up front, but after you pass you pay a PA activation fee, and coupon codes don’t discount it. The No-Activation build costs more up front and has no PA fee. With 90% off, both builds cost little up front, so the activation fee decides it.') +
        sizeTable('allin', sz, 'With CHAMP + fees', [
          ['Intraday: Standard + ' + ap.act + ' activation', A.iStd], ['Intraday: No-Activation', A.iNa], ['Intraday: cheaper build', A.iWin],
          ['EOD: Standard + ' + ap.act + ' activation', A.eStd], ['EOD: No-Activation', A.eNa], ['EOD: cheaper build', A.eWin],
          ['Intraday: Standard at Oct/Nov activation fees', A.iOld], ['EOD: Standard at Oct/Nov activation fees', A.eOld],
        ], 'Our arithmetic from Apex’s Nov 30, 2026 prices, assuming 90% off both builds and passing on the first try. Apex says discounted activation fees end with the promotion; its October and November pricing showed ' + ap.actOld.intraday.join(' / ') + ' (Intraday) and ' + ap.actOld.eod.join(' / ') + ' (EOD). Activation must be paid within 7 days of passing.') +
        P(A.stdWins.length ? 'At ' + ap.act + ', Standard is still the cheaper all-in build only at ' + A.stdWins.join(' and ') + '; everywhere else No-Activation wins or ties.' : 'At ' + ap.act + ', No-Activation is the cheaper all-in build at every size.') },
      { id: 'what-it-covers', label: 'What it covers', html:
        '<h2 id="what-it-covers">What the Apex coupon covers</h2>' +
        table(['Item', 'Discounted?', 'Notes'], [
          ['Evaluation, Standard build (Intraday or EOD)', 'Yes, 90%', 'Confirmed at checkout Oct 27, 2026; Apex’s picker showed 90% coupon prices on every build on Nov 30.'],
          ['Evaluation, No-Activation build (Intraday or EOD)', 'Check the total', 'Apex’s picker showed 90% coupon pricing on No-Activation builds on Nov 30, 2026; we haven’t tested CHAMP on one.'],
          ['PA activation fee (Standard build)', 'No', ap.act + ' at every size on Nov 30, 2026. Apex’s help center: codes don’t apply to it.'],
          ['Resets', 'No', 'Apex evaluations have no resets: a one-time fee, active 30 days.'],
          ['Evaluation 5-Packs', 'Check the total', 'Apex’s picker showed 90% coupon pricing on 5-Packs on Nov 30; we haven’t checked CHAMP on one.'],
          ['$50K Instant Sim Funded (limited time)', 'Check the total', 'Skips the evaluation; $1,970 list. Apex’s picker showed 90% coupon pricing on it on Nov 30; we haven’t checked CHAMP on one.'],
          ['Legacy accounts (monthly, on sale for a limited time)', 'Check the total', 'Apex’s picker showed 90% off the first month on Nov 30; we haven’t checked CHAMP on a Legacy plan.'],
        ]) +
        P('The code doesn’t change payout rules. Those are in ' + L('/firms/apex-trader/payout-rules', 'Apex Trader Funding payout rules') + '.') },
      { id: 'how-to-apply', label: 'How to apply', html:
        '<h2 id="how-to-apply">How to use code CHAMP at Apex</h2>' +
        steps([
          '<strong>Open Apex through our link.</strong> It goes to apextraderfunding.com with Champ’s referral.',
          '<strong>Pick the type, build and size:</strong> Intraday or EOD Trail, Standard or No-Activation, 25K to 150K.',
          '<strong>Enter CHAMP</strong> in the coupon field at checkout, exactly as written.',
          '<strong>Check the total</strong> (it should be 10% of the list price) and, for a Standard build, note the PA activation fee you will pay within 7 days of passing.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">Apex coupon not working? Check these</h2>' +
        UL([
          '<strong>It’s a PA activation fee:</strong> Apex’s help center says codes don’t apply to activation fees (or resets).',
          '<strong>The code field doesn’t show CHAMP:</strong> the 90% applies only when CHAMP is the code on your order.',
          '<strong>Typo:</strong> type CHAMP yourself, with no spaces.',
          '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP, with the figure and the date we confirmed it.',
          '<strong>The discount looks different:</strong> Apex’s sale levels change, so the percentage you see can differ from month to month. The total at checkout is what you pay. Check our ' + L('/deals', 'promo codes page') + ' for the latest.',
        ]) +
        cta('apex-trader', 'Code CHAMP: 90% off Apex evaluations (confirmed by our team at checkout on Oct 27, 2026). Confirm the total before you pay.') },
    ];
  },
  faq: () => [
    { q: 'What is the Apex Trader Funding coupon code?', a: 'CHAMP. It takes 90% off an Apex evaluation, Intraday or EOD Trail: our team confirmed the 90% at checkout on Oct 27, 2026, and Apex’s picker showed 90% coupon pricing on Standard and No-Activation builds on Nov 30, 2026. Check the total on a No-Activation build; we haven’t tested CHAMP on one.' },
    { q: 'Is the Apex 90% off code real?', a: 'Yes. Our team confirmed CHAMP’s 90% off an Apex evaluation at checkout on Oct 27, 2026, and Apex’s own pricing showed 90% coupon pricing on every Intraday and EOD build on Nov 30, 2026 (a 50K Intraday Standard at ' + off(ap.price.intradayStd[1], ap.champ) + '). Apex runs rolling sales, so the checkout total is the final word.' },
    { q: 'How much is an Apex 50K account with the code?', a: 'At 90% off Apex’s Nov 30, 2026 list prices: Intraday Standard ' + off(ap.price.intradayStd[1], ap.champ) + ', Intraday No-Activation ' + off(ap.price.intradayNoAct[1], ap.champ) + ', EOD Standard ' + off(ap.price.eodStd[1], ap.champ) + ' and EOD No-Activation ' + off(ap.price.eodNoAct[1], ap.champ) + '. Standard builds add a ' + ap.act + ' PA activation fee after you pass (Nov 30 price).' },
    { q: 'Does Apex have an activation fee?', a: 'Standard builds charge a one-time PA activation fee after you pass: ' + ap.act + ' at every size on Apex’s site on Nov 30, 2026 (' + ap.actOld.intraday[0] + '–' + ap.actOld.eod[3] + ' in its October and November pricing). You have 7 days to pay it. No-Activation builds have no PA fee, and coupon codes don’t discount the activation fee.' },
    { q: 'Which is cheaper: Apex Standard or No Activation Fee?', a: 'With 90% off, the No-Activation build is the cheaper all-in choice ' + APEX_ALLIN.naSummary + ', because the activation fee isn’t discounted (our arithmetic from Nov 30, 2026 prices). Without a code, Standard plus the activation fee is far cheaper.' },
    { q: 'Does the Apex coupon work on the activation fee or resets?', a: 'No. Apex’s help center says coupon codes don’t apply to resets or PA activation fees, and Apex evaluations have no resets anyway.' },
    { q: 'Why is my Apex coupon not working?', a: 'Common causes: the item is a PA activation fee (excluded), a different code is in the field, a typo or a coupon-site code we can’t verify. Type CHAMP and compare the total with the prices on this page.' },
    { q: 'Is Apex Trader Funding a monthly subscription?', a: 'No. Apex Intraday and EOD evaluations are a one-time fee, with no rebill, active for 30 days. Legacy accounts, which Apex sells during some sale periods, are monthly.' },
    { q: 'How long do you have to pass an Apex evaluation?', a: '30 calendar days from purchase, with no extensions or resets. You can pass in a single day, and after passing you have 7 days to activate the PA.' },
  ],
  related: () => [['/firms/apex-trader', 'Apex Trader Funding review'], ['/firms/apex-trader/payout-rules', 'Apex payout rules'], ['/blog/apex-drawdown-explained', 'Apex drawdown explained'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs']],
},

/* ---------------------------------------------------------------- Lucid discount code (Dec 2026, NEW) */
{
  url: '/firms/lucid-trading/promo-code', firm: 'lucid-trading', wave: 3, crumb: 'Discount code', published: '2026-11-30', checked: '2026-11-30', stamp: '2026-12',
  title: 'Lucid Trading Discount Code ({STAMP}): CHAMP for 50% Off',
  metaDesc: 'Lucid Trading discount code CHAMP took 50% off every account at our Nov 30, 2026 checkout. Pro, Flex, Daily and Direct prices by size, and what it skips.',
  h1: 'Lucid Trading Discount Code ({STAMP_LONG}): CHAMP for 50% Off',
  eyebrow: 'Lucid Trading · Discount code',
  dek: 'Code CHAMP took 50% off every Lucid Trading account when our team checked out on Nov 30, 2026. Here is what that does to every Pro, Flex, Daily and Direct price, how to apply the code and what it doesn’t cover.',
  topCta: 'Code CHAMP: 50% off every Lucid account (confirmed by our team at Lucid’s checkout on Nov 30, 2026). Confirm the total before you pay.',
  answer: () => [
    '<strong>Code: CHAMP</strong>, 50% off every Lucid account: Pro, Flex, Daily and Direct. Our team confirmed it at Lucid’s checkout on Nov 30, 2026; the checkout total is the final word.',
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
        P('CHAMP is PropChamps’ partner code with Lucid Trading. When our team checked out on Nov 30, 2026, it took 50% off the account price: half of Lucid’s list price on Pro, Flex, Daily and Direct. Our link opens lucidtrading.com with Champ’s referral; you enter CHAMP in the coupon field at checkout.') +
        checkedTable([
          ['Nov 30, 2026', 'Lucid’s checkout with code CHAMP', '50% off every Lucid account: Pro, Flex, Daily and Direct'],
          ['Nov 30, 2026', 'Lucid’s published prices (lucidtrading.com)', 'List prices for every path, size and DLL setting below; resets aren’t coupon-discounted'],
          ['Nov 30, 2026', 'lucidtrading.com', 'No Black Friday or Cyber Monday sale on Lucid’s own site'],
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
        ], 'List prices: lucidtrading.com, read ' + VERIFIED + '. Cheapest LucidDaily build = intraday evaluation and intraday funded drawdown, DLL on, 40% consistency; Lucid’s default = end-of-day evaluation, intraday funded. “With CHAMP” = half the list price: our team saw 50% off at Lucid’s checkout on Nov 30, 2026. Rows for optional builds are our arithmetic, so check the total if you change Lucid’s default options.') +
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
          ['Pro, Flex and Daily evaluations', 'Yes, 50%', 'Confirmed at Lucid’s checkout on Nov 30, 2026.'],
          ['LucidDirect (one-time, straight to funded)', 'Yes, 50%', 'Same check.'],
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
    { q: 'How much is a 50K Lucid account with code CHAMP?', a: 'At 50% off Lucid’s Nov 30, 2026 list prices with the DLL on: LucidPro ' + lu.pro.price[1] + ' (list ' + lu.pro.list[1] + '), LucidFlex ' + lu.flex.price[1] + ' (' + lu.flex.list[1] + '), LucidDaily from ' + lu.daily.price[1] + ' (' + lu.daily.list[1] + ') and LucidDirect ' + lu.direct.price[1] + ' (' + lu.direct.list[1] + '). Every Lucid account is a one-time fee.' },
    { q: 'Does the Lucid discount code work on LucidFlex?', a: 'Yes. With the DLL on, LucidFlex comes to ' + lu.flex.price.join(' / ') + ' for 25K / 50K / 100K / 150K with CHAMP, half of the ' + lu.flex.list.join(' / ') + ' list price.' },
    { q: 'Does the code work on Lucid resets?', a: 'No. Lucid’s pricing doesn’t apply coupons to reset fees. With the DLL on, resets are ' + lu.pro.reset.join(' / ') + ' on Pro and ' + lu.flex.reset.join(' / ') + ' on Flex, and LucidDaily resets start at ' + lu.daily.reset.join(' / ') + '.' },
    { q: 'Should I buy a Lucid account with the DLL on or off?', a: 'On is Lucid’s default and the cheaper build, and it lets funded Pro, Flex and Daily accounts request payouts on demand during the session. Off removes the fixed daily loss limit but costs more: a 50K LucidPro lists at ' + lu.pro.list[1] + ' with it on and ' + lu.pro.listOff[1] + ' with it off, so ' + lu.pro.price[1] + ' vs ' + lu.half(lu.pro.listOff)[1] + ' with CHAMP (our arithmetic).' },
    { q: 'Is Lucid Trading a monthly subscription?', a: 'No. Every Lucid account is a one-time fee with no monthly rebill.' },
    { q: 'Does Lucid Trading have an activation fee?', a: 'No activation fee on Pro, Flex or Daily. LucidDirect’s one-time price includes activation.' },
    { q: 'Is there a Lucid Trading Black Friday code?', a: 'Lucid’s site showed no Black Friday or Cyber Monday sale when we checked it on Nov 30, 2026. That day, CHAMP took 50% off every Lucid account at checkout.' },
    { q: 'Why is my Lucid discount code not working?', a: 'The usual causes are a typo, a different code in the field, a build with extra options that raise the price or a reset (coupons don’t apply to resets). Type CHAMP and compare the total with the prices on this page.' },
    { q: 'Are the Lucid codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish its figure only with the date we confirmed it at checkout.' },
  ],
  related: () => [['/firms/lucid-trading', 'Lucid Trading review'], ['/firms/lucid-trading/which-account-is-best', 'Which Lucid account is best?'], ['/firms/lucid-trading/payout-rules', 'Lucid Trading payout rules'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs']],
},

/* ---------------------------------------------------------------- Tradeify promo code (Dec 2026, NEW) */
{
  url: '/firms/tradeify/promo-code', firm: 'tradeify', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-11-30', stamp: '2026-12',
  title: 'Tradeify Promo Code ({STAMP}): CHAMP for 30% Off',
  metaDesc: 'Tradeify promo code CHAMP took 30% off at checkout on Nov 30, 2026. Growth, Select and Lightning prices by size, and what the code doesn’t cover.',
  h1: 'Tradeify Promo Code ({STAMP_LONG}): CHAMP for 30% Off',
  eyebrow: 'Tradeify · Promo code',
  dek: 'Code CHAMP took 30% off at Tradeify’s checkout when we tested it on Nov 30, 2026 (a 25K plan went from $219 to $153.30). Below: every Growth, Select and Lightning price with 30% off, what the code covers and how to apply it.',
  topCta: 'Code CHAMP: 30% off (tested at Tradeify’s checkout on Nov 30, 2026). Confirm the total before you pay.',
  answer: () => [
    '<strong>Code: CHAMP</strong>, 30% off. We tested it at Tradeify’s checkout on Nov 30, 2026, when a 25K plan went from $219 to $153.30. The checkout total is the final word.',
    '<strong>Example:</strong> a 50K Select (40% consistency, the default) lists at ' + tr.sel.price[1] + ' and comes to ' + off(tr.sel.price[1], tr.champ) + ' with 30% off; a 50K Growth goes from ' + tr.growth.price[1] + ' to ' + off(tr.growth.price[1], tr.champ) + '.',
    '<strong>One-time payments</strong> on every plan, with no activation fee.',
    '<strong>Not covered:</strong> resets (Tradeify: promo codes don’t apply to reset purchases). Traders Tradeify has moved to Elite-Only Mode get no discounts.',
    (() => { const c = [['a 25K Growth', tr.growth.price[0]], ['a 25K Select with the 30% option', tr.sel.price30[0]], ['a 25K Select (40%)', tr.sel.price[0]]]; const lo = Math.min.apply(null, c.map((x) => num(x[1]))); const w = c.filter((x) => num(x[1]) === lo).map((x) => x[0]); return 'The cheapest way in is ' + w.join(' or ') + ': ' + fmt(lo) + ' list, ' + off(lo, tr.champ) + ' with 30% off.'; })(),
  ],
  sections: () => [
    { id: 'the-code', label: 'The code', html:
      '<h2 id="the-code">The Tradeify promo code: CHAMP</h2>' +
      P('CHAMP is PropChamps’ partner code with Tradeify. In our Nov 30, 2026 checkout test it took 30% off the plan price. Tradeify’s help center says promo and affiliate codes work on every account type. Our link opens tradeify.co with Champ’s referral (<span class="term">?ref=CHAMP</span>).') +
      checkedTable([
        ['Nov 30, 2026', 'Tradeify’s checkout with code CHAMP', '30% off: a 25K plan went from $219 to $153.30'],
        ['Nov 30, 2026', 'Tradeify’s help center pricing reference and tradeify.co', 'List prices and reset fees for every plan below; promo codes don’t apply to resets'],
      ]) },
    { id: 'prices', label: 'Prices', html:
      '<h2 id="prices">Tradeify prices with CHAMP, by size</h2>' +
      P('Every Tradeify plan is a one-time payment. Select’s price depends on the evaluation consistency rule you pick: 40% (the default), 30% (cheaper, 4-day minimum) or the 50% add-on (2-day minimum).') +
      sizeTable('tr-price', tr.sizes, 'One-time price', [
        ['Growth: list', tr.growth.price], ['Growth: with CHAMP', t30(tr.growth.price)],
        ['Select, 40% (default): list', tr.sel.price], ['Select, 40%: with CHAMP', t30(tr.sel.price)],
        ['Select, 30% option: list', tr.sel.price30], ['Select, 30%: with CHAMP', t30(tr.sel.price30)],
        ['Select, 50% add-on: list', tr.sel.price50], ['Select, 50%: with CHAMP', t30(tr.sel.price50)],
        ['Lightning (no evaluation): list', tr.lt.price], ['Lightning: with CHAMP', t30(tr.lt.price)],
      ], '“With CHAMP” is our arithmetic: list minus 30%, the rate we saw at Tradeify’s checkout on Nov 30, 2026. List prices: Tradeify help center and tradeify.co, read ' + VERIFIED + '.') +
      P('<strong>Select 300K:</strong> ' + tr.k3.price[0] + ' list in Tradeify’s help center (its homepage card showed ' + tr.k3.price[1] + ' on ' + VERIFIED + '), so check the 300K total at checkout. It has no resets.') },
    { id: 'what-it-covers', label: 'What it covers', html:
      '<h2 id="what-it-covers">What the code covers</h2>' +
      table(['Item', 'Discounted with CHAMP?', 'Notes'], [
        ['Growth, Select and Lightning', '30% (our arithmetic)', 'Our Nov 30, 2026 checkout test was on a 25K plan ($219 to $153.30); Tradeify’s help center says codes work on every account type. Check the total.'],
        ['Select 300K', 'Check the total', 'Tradeify’s help center and homepage show different list prices.'],
        ['Activation', 'Nothing to discount', 'No activation fee on any plan.'],
        ['Resets', 'No', 'Tradeify: promo codes don’t apply to resets. Growth ' + tr.growth.reset.join(' / ') + '; Select ' + tr.sel.reset.join(' / ') + ' (40%); Lightning and 300K have no resets.'],
        ['5-account bundle', 'Not verified', 'Tradeify takes 5% off five identical Growth or Select 25K/50K accounts in one checkout and says it stacks with active promo codes; we haven’t tested it with CHAMP.'],
        ['Elite-Only Mode', 'No', 'Tradeify gives traders in Elite-Only Mode no discounts.'],
      ]) +
      P('The code never changes the payout rules. Those are in ' + L('/firms/tradeify/payout-rules', 'Tradeify payout rules') + ' and our ' + L('/firms/tradeify', 'Tradeify review') + '.') },
    { id: 'how-to-use', label: 'How to use it', html:
      '<h2 id="how-to-use">How to use code CHAMP at Tradeify</h2>' +
      steps([
        '<strong>Open Tradeify through our link.</strong> It goes to tradeify.co with Champ’s referral.',
        '<strong>Pick the plan and size:</strong> Growth, Select (and its consistency option) or Lightning, 25K to 150K.',
        '<strong>Make sure CHAMP is in the code field.</strong> Tradeify’s page can pre-fill a code of its own, so type CHAMP in the field, in capitals with no spaces.',
        '<strong>Check the total.</strong> It should be 30% below the list price in the table above. If it isn’t, see the fixes below before you pay.',
      ]) },
    { id: 'not-working', label: 'Not working?', html:
      '<h2 id="not-working">Tradeify promo code not working? Check these</h2>' +
      UL([
        '<strong>The code field doesn’t show CHAMP:</strong> the 30% applies only when CHAMP is the code on your order.',
        '<strong>Typo or space:</strong> type CHAMP yourself rather than pasting it.',
        '<strong>It’s a reset:</strong> Tradeify’s codes don’t apply to resets.',
        '<strong>Your account is in Elite-Only Mode:</strong> Tradeify gives those traders no discounts.',
        '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP, with the figure and the date we confirmed it.',
        '<strong>Still stuck:</strong> contact Tradeify’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
      ]) +
      cta('tradeify', 'Code CHAMP: 30% off (tested at Tradeify’s checkout on Nov 30, 2026, a 25K plan from $219 to $153.30). Confirm the total before you pay.') },
  ],
  faq: () => [
    { q: 'What is the Tradeify promo code?', a: 'CHAMP. It took 30% off at Tradeify’s checkout when we tested it on Nov 30, 2026 (a 25K plan went from $219 to $153.30). Check the total at checkout before you pay.' },
    { q: 'Is there a Tradeify discount code?', a: 'Yes: CHAMP took 30% off a 25K plan ($219 to $153.30) at our Nov 30, 2026 checkout test; Tradeify’s help center says promo codes work on every account type, and they don’t apply to resets.' },
    { q: 'How much is a 50K Tradeify account with code CHAMP?', a: 'At 30% off Tradeify’s list prices (our arithmetic): Growth ' + off(tr.growth.price[1], tr.champ) + ' (list ' + tr.growth.price[1] + '), Select ' + off(tr.sel.price[1], tr.champ) + ' (' + tr.sel.price[1] + ', 40% option) and Lightning ' + off(tr.lt.price[1], tr.champ) + ' (' + tr.lt.price[1] + '). All one-time payments.' },
    { q: 'Do Tradeify promo codes work on resets?', a: 'No. Tradeify’s help center says promo and discount codes don’t apply to reset purchases. Lightning and the Select 300K can’t be reset at all.' },
    { q: 'Does Tradeify have an activation fee?', a: 'No. Every Tradeify plan is a one-time payment with no activation fee and no monthly billing.' },
    { q: 'Can I stack CHAMP with Tradeify’s 5-account bundle?', a: 'Tradeify says its 5% bundle on five identical Growth or Select 25K/50K accounts stacks with active promo codes. We haven’t tested it with CHAMP, so check the total.' },
    { q: 'Why is my Tradeify promo code not working?', a: 'The usual causes: a different code in the field (Tradeify’s page can pre-fill its own), a typo, a reset purchase or an account in Elite-Only Mode. Type CHAMP in the code field and compare the total with the prices on this page.' },
    { q: 'Are the Tradeify codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish its figure only with the date we confirmed it at checkout.' },
  ],
  related: () => [['/firms/tradeify', 'Tradeify review'], ['/firms/tradeify/payout-rules', 'Tradeify payout rules'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- Take Profit Trader promo code (Dec 2026, NEW) */
{
  url: '/firms/take-profit-trader/promo-code', firm: 'take-profit', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-11-30', stamp: '2026-12',
  title: 'Take Profit Trader Promo Code ({STAMP}): CHAMP, $40 Off',
  metaDesc: 'Take Profit Trader promo code CHAMP: TPT’s own banner showed $40 off on Nov 30, 2026. Intraday, Classic and EOD Test prices and the $130 activation fee.',
  h1: 'Take Profit Trader Promo Code ({STAMP_LONG}): CHAMP for $40 Off',
  eyebrow: 'Take Profit Trader · Promo code',
  dek: 'Take Profit Trader’s own site banner, opened through our link on Nov 30, 2026, read “GET 40$ OFF Using Code: CHAMP”. Here are the new Intraday, Classic and EOD Test prices, the activation fee, how to apply the code and what we haven’t been able to confirm.',
  topCta: 'Code CHAMP: $40 off (Take Profit Trader’s own site banner, Nov 30, 2026). Confirm the total before you pay.',
  answer: () => [
    '<strong>Code: CHAMP.</strong> Take Profit Trader’s own site banner, opened through our link on Nov 30, 2026, read “GET 40$ OFF Using Code: CHAMP”. The checkout total is the final word.',
    '<strong>Plans:</strong> since Nov 23, 2026 TPT sells three plans, Intraday, Classic and EOD, each in 25K, 50K and 150K. The Test bills monthly until you pass: Intraday ' + range(tp.p.INTRADAY.price) + ', Classic ' + range(tp.p.CLASSIC.price) + ', EOD ' + range(tp.p.EOD.price) + ' a month (list).',
    '<strong>Activation:</strong> a one-time ' + tp.act + ' PRO activation fee after you pass.',
    '<strong>Not confirmed yet:</strong> whether the $40 comes off every monthly renewal or only the first month, and whether CHAMP changes the ' + tp.act + ' activation fee.',
    'The cheapest way in is a 25K Intraday Test: ' + tp.p.INTRADAY.price[0] + ' a month list.',
  ],
  sections: () => {
    const P3 = tp.p;
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The Take Profit Trader promo code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with Take Profit Trader. Our link opens takeprofittrader.com with Champ’s referral (<span class="term">?referralCode=CHAMP</span>), and on Nov 30, 2026 the page showed TPT’s own banner for the code. We publish the amount the banner states: $40 off.') +
        checkedTable([
          ['Nov 30, 2026', 'takeprofittrader.com, opened through our link', 'Banner: “GET 40$ OFF Using Code: CHAMP”'],
          ['Nov 30, 2026', 'TPT’s plans and help center', 'Three plans since Nov 23, 2026, with the Test prices, resets and activation fee below'],
          ['Not checked', 'TPT’s checkout with CHAMP', 'Whether the $40 repeats each month, and whether it changes the ' + tp.act + ' activation fee'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">Take Profit Trader prices by plan and size</h2>' +
        P('You buy the Test (the evaluation), billed monthly until you pass, then pay a one-time activation fee to start PRO, the funded stage. Targets (' + P3.CLASSIC.target.join(' / ') + ') and drawdowns (' + P3.CLASSIC.dd.join(' / ') + ') are the same on all three plans; the drawdown type and the daily loss limit differ.') +
        sizeTable('tpt-price', tp.sizes, 'Test (list)', [
          ['Intraday: monthly Test', P3.INTRADAY.price],
          ['Classic: monthly Test', P3.CLASSIC.price],
          ['EOD: monthly Test', P3.EOD.price],
          ['PRO activation (after passing)', tp.act + ' one-time at every size'],
          ['Test reset: Intraday / Classic / EOD', tp.sizes.map((z, i) => P3.INTRADAY.testReset[i] + ' / ' + P3.CLASSIC.testReset[i] + ' / ' + P3.EOD.testReset[i])],
          ['PRO reset (up to 3): Intraday and Classic', P3.CLASSIC.proReset],
          ['PRO reset (up to 3): EOD', P3.EOD.proReset],
        ], 'List prices: takeprofittrader.com and TPT’s help center, read ' + VERIFIED + '. The code field at checkout shows what CHAMP takes off your build. Accounts bought before Nov 23, 2026, including 75K and 100K, keep their legacy rules and prices.') +
        table(['Plan', 'Drawdown', 'Daily loss limit', 'PRO daily profit limit'], [
          ['Intraday', esc(P3.INTRADAY.drawdown), 'None', P3.INTRADAY.profitLimit],
          ['Classic', esc(P3.CLASSIC.drawdown), 'None', P3.CLASSIC.profitLimit],
          ['EOD', esc(P3.EOD.drawdown), P3.EOD.dll.join(' / ') + ' (soft at or above the starting balance, hard below it)', P3.EOD.profitLimit],
        ], 'The PRO daily profit limit is not a payout cap: hitting it closes your positions and pauses trading until the next session.') },
      { id: 'what-it-covers', label: 'What it covers', html:
        '<h2 id="what-it-covers">What the code covers</h2>' +
        table(['Item', 'With CHAMP', 'Notes'], [
          ['Test (monthly evaluation)', '$40 off', 'Per TPT’s own banner via our link, Nov 30, 2026.'],
          ['Later monthly renewals', 'Not confirmed', 'The Test bills monthly until you pass; check your second invoice.'],
          ['PRO activation (' + tp.act + ')', 'Not confirmed', 'One-time, after you pass.'],
          ['Test and PRO resets', 'Not confirmed', 'See the reset rows in the price table.'],
        ]) +
        P('The code never changes the rules. How PRO withdrawals work (a buffer equal to the drawdown, 80/20 in PRO, 90/10 in PRO+) is covered in our ' + L('/firms/take-profit-trader#payout-rules', 'Take Profit Trader review') + '.') },
      { id: 'how-to-use', label: 'How to use it', html:
        '<h2 id="how-to-use">How to use code CHAMP at Take Profit Trader</h2>' +
        steps([
          '<strong>Open Take Profit Trader through our link.</strong> It goes to takeprofittrader.com with Champ’s referral, and the page should show the CHAMP banner.',
          '<strong>Pick the plan and size:</strong> Intraday, Classic or EOD, in 25K, 50K or 150K.',
          '<strong>Enter CHAMP</strong> in the code field at checkout if it isn’t already applied, in capitals with no spaces.',
          '<strong>Check the total</strong> for the month, and note the ' + tp.act + ' activation fee you will pay after passing.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">Take Profit Trader code not working? Check these</h2>' +
        UL([
          '<strong>No banner:</strong> open TPT through our link so the referral is attached, then enter CHAMP at checkout.',
          '<strong>The code field doesn’t show CHAMP:</strong> the $40 applies only when CHAMP is the code on your order.',
          '<strong>Typo or space:</strong> type CHAMP yourself rather than pasting it.',
          '<strong>It’s a renewal, reset or activation fee:</strong> we haven’t confirmed how CHAMP applies to those.',
          '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP, with the figure and the date we saw it.',
          '<strong>Still stuck:</strong> contact TPT’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
        ]) +
        cta('take-profit', 'Code CHAMP: $40 off (Take Profit Trader’s own site banner, Nov 30, 2026). Confirm the total before you pay.') },
    ];
  },
  faq: () => [
    { q: 'What is the Take Profit Trader promo code?', a: 'CHAMP. Take Profit Trader’s own site banner, opened through our link on Nov 30, 2026, read “GET 40$ OFF Using Code: CHAMP”. Check the total at checkout before you pay.' },
    { q: 'How much does code CHAMP take off at Take Profit Trader?', a: '$40, per TPT’s own banner on Nov 30, 2026. We haven’t confirmed at checkout whether it applies only to the first month of the Test or to every renewal.' },
    { q: 'How much is a Take Profit Trader Test?', a: 'Monthly list prices since Nov 23, 2026: Intraday ' + tp.p.INTRADAY.price.join(' / ') + ', Classic ' + tp.p.CLASSIC.price.join(' / ') + ' and EOD ' + tp.p.EOD.price.join(' / ') + ' for 25K / 50K / 150K, plus a one-time ' + tp.act + ' activation fee after you pass.' },
    { q: 'Does Take Profit Trader charge an activation fee?', a: 'Yes: a one-time ' + tp.act + ' PRO activation fee after you pass the Test. We haven’t confirmed whether CHAMP changes it.' },
    { q: 'Is Take Profit Trader a monthly subscription?', a: 'The Test is: it bills monthly until you pass. PRO and PRO+ have no monthly fee.' },
    { q: 'Which Take Profit Trader plan is cheapest?', a: 'Intraday, at ' + tp.p.INTRADAY.price.join(' / ') + ' a month (list). It uses an intraday trailing drawdown at every stage; Classic is end-of-day in the Test, and EOD is end-of-day throughout but adds a daily loss limit.' },
    { q: 'Why is my Take Profit Trader code not working?', a: 'Open TPT through our link so the referral and banner show, type CHAMP in the code field and check the total. We haven’t confirmed how CHAMP applies to renewals, resets or the activation fee.' },
    { q: 'Are the Take Profit Trader codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish its figure only with its source and date.' },
  ],
  related: () => [['/firms/take-profit-trader', 'Take Profit Trader review'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- My Funded Futures promo code (Dec 2026, NEW) */
{
  url: '/firms/my-funded-futures/promo-code', firm: 'my-funded-futures', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-11-30', stamp: '2026-12',
  title: 'My Funded Futures (MFFU) Promo Code ({STAMP}): CHAMP',
  metaDesc: 'MFFU promo code CHAMP, checked Nov 30, 2026: My Funded Futures Rapid, Rapid EOD, Pro, Builder and Signature prices by size, and what to check.',
  h1: 'My Funded Futures Promo Code ({STAMP_LONG}): CHAMP',
  eyebrow: 'My Funded Futures · Promo code',
  dek: 'Use code CHAMP at My Funded Futures’ checkout. Here is what we saw when we tested it on Nov 30, 2026, every MFF list price by plan and size, how to apply the code and what to check before you pay.',
  topCta: 'Use code CHAMP at My Funded Futures’ checkout and check the total before you pay.',
  answer: () => [
    '<strong>Code: CHAMP.</strong> Enter it at My Funded Futures’ checkout.',
    MFF_OBS,
    '<strong>One-time plans:</strong> every MFF plan has been a one-time purchase since August 2026, with no activation fee.',
    '<strong>Not verified:</strong> whether a code applies to resets. MFF’s catalog sets most reset fees equal to the list price.',
    'The lowest list price for a standard 25K account is the Builder 25K at ' + mf.builder.price[0] + '.',
  ],
  sections: () => {
    const cols = ['25K', '50K', '100K', '150K'];
    const by = (sizes, prices) => cols.map((z) => { const i = sizes.indexOf(z); return i < 0 ? '—' : prices[i]; });
    return [
      { id: 'the-code', label: 'The code', html:
        '<h2 id="the-code">The My Funded Futures promo code: CHAMP</h2>' +
        P('CHAMP is PropChamps’ partner code with My Funded Futures (MFFU). Our link opens MFF’s challenge page with Champ’s referral attached. We don’t publish a fixed CHAMP figure for MFF; this is the one checkout test we ran:') +
        callout('', 'Our Nov 30, 2026 checkout test', '<p>' + MFF_OBS + '</p>') +
        checkedTable([
          ['Nov 30, 2026', 'MFF’s plan pages, help center and catalog', 'List prices for every plan and size below; all plans one-time, no activation fee'],
        ]) },
      { id: 'prices', label: 'Prices', html:
        '<h2 id="prices">My Funded Futures prices by plan and size</h2>' +
        P('List prices before any code. Every plan is a one-time purchase with no activation fee.') +
        sizeTable('mff-price', cols, 'One-time price (list)', [
          ['Rapid (daily payouts)', by(mf.rapid.sizes, mf.rapid.price)],
          ['Rapid EOD', by(mf.eod.sizes, mf.eod.price)],
          ['Rapid EOD, DLL version', by(mf.eod.sizes, mf.eod.dllPrice)],
          ['Pro (payouts every 14 days)', by(mf.pro.sizes, mf.pro.price)],
          ['Builder (path to a live account)', by(mf.builder.sizes, mf.builder.price)],
          ['Builder 50K, $1,500 max-loss version', by(['50K'], [mf.builder.v50])],
        ], 'Source: MFF’s plan pages and catalog, read ' + VERIFIED + '. Resets: MFF’s catalog sets Rapid, Rapid EOD, Pro and Builder resets equal to the list price. A Pro 50K One-Day version exists, but its price isn’t settled (MFF’s catalog lists $379 while its help center calls it a free add-on).') +
        H3('Signature (micros only)', 'signature') +
        sizeTable('mff-sig', mf.sig.sizes, 'Signature', [
          ['One-time price (MFF’s plan page)', mf.sig.price],
          ['Price in MFF’s Signature help article', mf.sig.priceHelp],
          ['Reset (MFF’s catalog)', mf.sig.reset],
        ], 'Signature (formerly Studio) is micros only, with a static drawdown, no daily loss limit, no consistency rule and payouts any time. MFF’s own pages disagree on its price, so check it at checkout.') },
      { id: 'what-to-check', label: 'What to check', html:
        '<h2 id="what-to-check">What to check at checkout</h2>' +
        table(['Item', 'What we know', 'Notes'], [
          ['Evaluations (Rapid, Rapid EOD, Pro, Builder, Signature)', 'Enter CHAMP and check the total', 'The total MFF shows at checkout is what you pay; it can change.'],
          ['Activation', 'No fee', 'None on any MFF plan.'],
          ['Resets', 'Not verified', 'Catalog reset fees equal the list price on Rapid, Rapid EOD, Pro and Builder.'],
          ['Renewals', 'None', 'All plans are one-time purchases.'],
        ]) +
        P('The code never changes the rules. How each MFF plan pays out is covered in our ' + L('/firms/my-funded-futures#payout-rules', 'My Funded Futures review') + '.') },
      { id: 'how-to-use', label: 'How to use it', html:
        '<h2 id="how-to-use">How to use code CHAMP at My Funded Futures</h2>' +
        steps([
          '<strong>Open MFF through our link.</strong> It goes to MFF’s challenge page with Champ’s referral attached.',
          '<strong>Pick the plan and size:</strong> Rapid, Rapid EOD, Pro, Builder or Signature.',
          '<strong>Make sure CHAMP is in the code field,</strong> in capitals with no spaces.',
          '<strong>Check the total</strong> against the list price above before you pay.',
        ]) },
      { id: 'not-working', label: 'Not working?', html:
        '<h2 id="not-working">MFF promo code not working? Check these</h2>' +
        UL([
          '<strong>The code field doesn’t show CHAMP:</strong> open MFF through our link and type CHAMP yourself.',
          '<strong>Typo or space:</strong> type CHAMP rather than pasting it.',
          '<strong>It’s a reset:</strong> we haven’t verified that codes apply to resets.',
          '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP, with what we saw and when.',
          '<strong>Still stuck:</strong> contact MFF’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
        ]) +
        cta('my-funded-futures', 'Use code CHAMP at checkout and check the total before you pay.') },
    ];
  },
  faq: () => [
    { q: 'What is the MFFU promo code?', a: 'CHAMP, PropChamps’ partner code at My Funded Futures. Enter it at checkout and check the total before you pay.' },
    { q: 'How much does code CHAMP take off at My Funded Futures?', a: MFF_OBS + ' We don’t publish a fixed figure for MFF.' },
    { q: 'How much is a My Funded Futures account?', a: 'List prices, one-time: Rapid ' + mf.rapid.price.join(' / ') + ' (25K–150K), Rapid EOD ' + mf.eod.price.join(' / ') + ' (25K/50K), Pro ' + mf.pro.price.join(' / ') + ' (50K–150K) and Builder ' + mf.builder.price.join(' / ') + ' (25K–150K), per MFF on ' + VERIFIED + '.' },
    { q: 'Is My Funded Futures monthly or one-time?', a: 'One-time. MFF moved every plan to a one-time purchase in August 2026, with no monthly renewals.' },
    { q: 'Does My Funded Futures charge an activation fee?', a: 'No. There is no activation fee on any MFF plan.' },
    { q: 'Do MFF promo codes work on resets?', a: 'We haven’t verified it. MFF’s catalog sets Rapid, Rapid EOD, Pro and Builder reset fees equal to the list price.' },
    { q: 'Why is my MFF promo code not working?', a: 'Open MFF through our link, type CHAMP in the code field and compare the total with the list prices on this page. The total MFF shows at checkout is what you pay.' },
    { q: 'Are the MFFU codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code, and we publish only what we saw at checkout and when.' },
  ],
  related: () => [['/firms/my-funded-futures', 'My Funded Futures review'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/blog/how-much-do-prop-firm-challenges-cost', 'How much a challenge costs'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- Top One promo code (Dec 2026, NEW) */
{
  url: '/firms/top-one-futures/promo-code', firm: 'top-one-futures', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-11-30', stamp: '2026-12',
  title: 'Top One Futures Promo Code ({STAMP}): Code CHAMP',
  metaDesc: 'Top One Futures promo code CHAMP, checked Nov 30, 2026: Elite Access, Elite Daily, Instant Sim Funded and Ignite prices by size, plus activation fees.',
  h1: 'Top One Futures Promo Code ({STAMP_LONG}): Code CHAMP',
  eyebrow: 'Top One Futures · Promo code',
  dek: 'Use code CHAMP at Top One Futures’ checkout. We couldn’t confirm the amount it takes off without opening an account, so this page gives Top One’s list prices for every plan and size (checked Nov 30, 2026), the activation fees and what to check before you pay.',
  topCta: champLine('top-one-futures'),
  answer: () => [
    '<strong>Code: CHAMP.</strong> Use it at Top One’s checkout. We couldn’t confirm the amount it takes off without opening an account, so check the total before you pay.',
    '<strong>Lowest entry:</strong> Elite Access, a ' + to.ea.fee + ' one-time evaluation at every size, then an activation fee of ' + range(to.ea.activation) + ' after you pass.',
    '<strong>Elite Daily</strong> lists at ' + range(to.ed.price) + '. Top One’s site sold it as a one-time fee on ' + 'Nov 30, 2026' + ', while its help center still describes monthly billing.',
    '<strong>No evaluation:</strong> Instant Sim Funded (' + range(to.ins.price) + ') and Ignite (' + range(to.ig.price) + ') are one-time purchases with no resets.',
    '<strong>Sales change terms:</strong> Top One runs its own sales, which can change prices and some Elite Access terms on its site, so confirm the plan and total at checkout.',
  ],
  sections: () => [
    { id: 'the-code', label: 'The code', html:
      '<h2 id="the-code">The Top One Futures promo code: CHAMP</h2>' +
      P('CHAMP is PropChamps’ partner code with Top One Futures. Our link opens toponefutures.com with Champ’s referral attached; you enter CHAMP at checkout. Top One shows the effect of a code only at checkout, so we don’t publish an amount for it.') +
      checkedTable([
        ['Nov 30, 2026', 'Top One’s site and help center', 'List prices, activation fees and plan rules below'],
        ['Not checked', 'Top One’s checkout with CHAMP', 'The amount CHAMP takes off (it shows only after you open an account)'],
      ]) },
    { id: 'prices', label: 'Prices', html:
      '<h2 id="prices">Top One Futures prices by plan and size</h2>' +
      sizeTable('to-price', to.sizes, 'List price', [
        ['Elite Access: evaluation (one-time)', to.ea.fee + ' at every size'],
        ['Elite Access: activation after passing', to.ea.activation],
        ['Elite Access Intraday: activation', to.ea.intradayActivation],
        ['Elite Daily (billing: see note)', to.ed.price],
        ['Instant Sim Funded (one-time)', to.ins.price],
        ['Ignite (one-time)', to.ig.price],
      ], 'List prices before any code: toponefutures.com and Top One’s help center, read ' + VERIFIED + '. Elite Daily: Top One’s site sold it as a one-time fee that day, while its help center still describes a monthly subscription. Elite Access resets: ' + to.ea.evalReset + ' for the evaluation, ' + to.ea.fundedReset + ' funded. Instant Sim Funded and Ignite can’t be reset. The optional No-DLL add-on was discontinued on Nov 30, 2026.') +
      P('All four plans pay 90/10 on sim-funded accounts. How each one pays out is in ' + L('/firms/top-one-futures/payout-rules', 'Top One Futures payout rules') + '.') },
    { id: 'what-to-check', label: 'What to check', html:
      '<h2 id="what-to-check">What to check at checkout</h2>' +
      table(['Item', 'What we know', 'Notes'], [
        ['Evaluation or one-time price', 'Enter CHAMP and check the total', 'We couldn’t confirm the amount without opening an account.'],
        ['Elite Access activation (' + range(to.ea.activation) + ')', 'Not verified', 'Paid after you pass; check whether a code changes it.'],
        ['Elite Daily billing', 'Unsettled', 'One-time on Top One’s site on Nov 30, 2026; monthly per its help center. Check the checkout before you pay.'],
        ['Resets', 'Not verified', 'Elite Access ' + to.ea.evalReset + ' evaluation reset; none on Instant Sim Funded or Ignite.'],
      ]) },
    { id: 'which-plan', label: 'Which plan', html:
      '<h2 id="which-plan">Which Top One plan to buy</h2>' +
      cards([
        { tag: 'Lowest entry fee', title: 'Elite Access', good: 'a ' + to.ea.fee + ' entry, a 1-day minimum and 30 days to pass, with no evaluation DLL or consistency rule.', watch: 'the ' + range(to.ea.activation) + ' activation fee after passing and 40% funded consistency.' },
        { tag: 'Daily payouts', title: 'Elite Daily', good: 'requests every 24 hours once funded, with no funded consistency rule.', watch: 'a 40% evaluation rule and unsettled billing.' },
        { tag: 'No evaluation', title: 'Instant Sim Funded', good: 'skipping the evaluation, with caps of ' + range(to.ins.cap) + ' per request.', watch: 'the highest one-time price and 20% consistency.' },
        { tag: 'No evaluation, lower price', title: 'Ignite', good: 'the cheaper way to skip the evaluation.', watch: '15% consistency and caps of ' + range(to.ig.cap) + '.' },
      ]) },
    { id: 'how-to-use', label: 'How to use it', html:
      '<h2 id="how-to-use">How to use code CHAMP at Top One Futures</h2>' +
      steps([
        '<strong>Open Top One through our link.</strong> It goes to toponefutures.com with Champ’s referral attached.',
        '<strong>Pick the plan and size:</strong> Elite Access (and its Intraday or Static variant), Elite Daily, Instant Sim Funded or Ignite.',
        '<strong>Enter CHAMP</strong> in the code field at checkout, in capitals with no spaces.',
        '<strong>Check the total and the billing</strong> (one-time or monthly) before you pay.',
      ]) },
    { id: 'not-working', label: 'Not working?', html:
      '<h2 id="not-working">Top One promo code not working? Check these</h2>' +
      UL([
        '<strong>The code field doesn’t show CHAMP:</strong> type it yourself, in capitals with no spaces.',
        '<strong>The plan looks different:</strong> Top One’s sales can change prices and some Elite Access terms on its site; the checkout shows what you are buying.',
        '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP.',
        '<strong>Still stuck:</strong> contact Top One’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
      ]) +
      cta('top-one-futures', champLine('top-one-futures')) },
  ],
  faq: () => [
    { q: 'What is the Top One Futures promo code?', a: 'CHAMP, PropChamps’ partner code at Top One Futures. Use it at checkout; we couldn’t confirm the amount it takes off without opening an account, so check the total before you pay.' },
    { q: 'Is there a Top One Futures coupon code?', a: 'Use CHAMP, PropChamps’ partner code: enter it in the code field at Top One’s checkout and check the total. We couldn’t confirm what it takes off without opening an account.' },
    { q: 'How much is a Top One Futures account?', a: 'List prices on ' + VERIFIED + ': Elite Access ' + to.ea.fee + ' plus ' + to.ea.activation.join(' / ') + ' activation after passing; Elite Daily ' + to.ed.price.join(' / ') + '; Instant Sim Funded ' + to.ins.price.join(' / ') + '; Ignite ' + to.ig.price.join(' / ') + ' (25K / 50K / 100K / 150K).' },
    { q: 'Does Top One Futures have an activation fee?', a: 'Elite Access does: ' + to.ea.activation.join(' / ') + ' after you pass (' + to.ea.intradayActivation.join(' / ') + ' on Elite Access Intraday). Elite Daily has none, and Instant Sim Funded and Ignite are one-time purchases.' },
    { q: 'Is Top One Elite Daily monthly or one-time?', a: 'Top One’s own pages disagree. Its site sold Elite Daily as a one-time fee on Nov 30, 2026, while its help center still describes a monthly subscription. Check the billing at checkout.' },
    { q: 'Is the Top One No-DLL add-on still available?', a: 'No. Top One discontinued the optional No-DLL add-on on Nov 30, 2026; accounts bought with it keep it.' },
    { q: 'Why is my Top One promo code not working?', a: 'Type CHAMP yourself in the code field, check that the plan and size are what you meant to buy and compare the total with the list prices on this page.' },
    { q: 'Are the Top One codes on coupon sites real?', a: 'Many auto-generated coupon pages list codes we can’t verify. CHAMP is PropChamps’ own code.' },
  ],
  related: () => [['/firms/top-one-futures', 'Top One Futures review'], ['/firms/top-one-futures/payout-rules', 'Top One Futures payout rules'], ['/deals', 'Every firm’s CHAMP code'], ['/best/best-instant-funding-futures-prop-firms', 'Best instant-funding firms'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- FundedNext promo code (Dec 2026, NEW) */
{
  url: '/firms/fundednext/promo-code', firm: 'fundednext', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-11-30', stamp: '2026-12',
  title: 'FundedNext Futures Promo Code ({STAMP}): Code CHAMP',
  metaDesc: 'FundedNext Futures promo code CHAMP: what FundedNext’s help center says partner codes get, plus Flex, Rapid and Direct prices by size (Nov 30, 2026).',
  h1: 'FundedNext Futures Promo Code ({STAMP_LONG}): Code CHAMP',
  eyebrow: 'FundedNext · Promo code',
  dek: 'CHAMP is PropChamps’ partner code at FundedNext. Here is what FundedNext’s own help center says partner codes get, FundedNext Futures’ list and first-purchase prices for Flex, Rapid and Direct and what to check at checkout.',
  topCta: champLine('fundednext'),
  answer: () => [
    '<strong>Code: CHAMP</strong>, PropChamps’ partner code at FundedNext. Enter it at checkout.',
    '<strong>What FundedNext says:</strong> its help center tells partners, “' + FN_QUOTE + '” (' + SRC(FN_SRC, 'Referral Codes, Links &amp; Campaigns') + '). We haven’t confirmed CHAMP’s total at checkout, so check it before you pay.',
    '<strong>One-time fees,</strong> no activation fee. List prices: Flex ' + range(fnx.flex.list) + ', Rapid ' + range(fnx.rp.list) + ', Direct ' + range(fnx.direct.list) + '.',
    '<strong>First-purchase prices:</strong> FundedNext publishes lower prices for a first purchase (Flex: your first two), such as ' + fnx.flex.offer[0] + ' for a 50K Flex. Later purchases cost more.',
  ],
  sections: () => [
    { id: 'the-code', label: 'The code', html:
      '<h2 id="the-code">The FundedNext Futures promo code: CHAMP</h2>' +
      P('CHAMP is PropChamps’ partner code at FundedNext. Our link opens fundednext.com with Champ’s referral attached; per FundedNext’s help center, a partner link applies the partner’s code for 24 hours, and one partner code works on both its CFD and futures programs. Enter CHAMP at checkout if it isn’t already there.') +
      callout('', 'FundedNext’s help center on partner codes', '<p>“' + FN_QUOTE + '” (' + SRC(FN_SRC, 'helpfutures.fundednext.com, Referral Codes, Links &amp; Campaigns') + '). We haven’t confirmed CHAMP’s total at checkout.</p>') +
      checkedTable([
        ['Nov 30, 2026', 'FundedNext’s help center (partner codes article)', 'The partner-code wording quoted above'],
        ['Nov 30, 2026', 'FundedNext Futures pricing in its help center (articles dated Nov 24–25, 2026)', 'List, first-purchase and later prices for Flex, Rapid and Direct below'],
        ['Not checked', 'FundedNext’s checkout with CHAMP', 'The total CHAMP produces'],
      ]) },
    { id: 'prices', label: 'Prices', html:
      '<h2 id="prices">FundedNext Futures prices by plan and size</h2>' +
      P('Every FundedNext Futures account is a one-time fee with no activation fee. FundedNext publishes three prices for each: the list price, a first-purchase price and the price for later purchases.') +
      H3('Flex (50K–150K)', 'prices-flex') +
      sizeTable('fn-flex', fnx.flex.sizes, 'Flex', [
        ['List', fnx.flex.list], ['First-purchase price (your first 2)', fnx.flex.offer], ['Later purchases', fnx.flex.after], ['Reset (challenge only)', fnx.flex.reset],
      ]) +
      H3('Rapid (25K–100K)', 'prices-rapid') +
      sizeTable('fn-rapid', fnx.rp.sizes, 'Rapid', [
        ['List', fnx.rp.list], ['First-purchase price (new futures users)', fnx.rp.offer], ['Later purchases: Rapid Pro', fnx.rp.after], ['Later purchases: Rapid Daily', fnx.rd.after],
        ['Reset: Rapid Pro', fnx.rp.reset], ['Reset: Rapid Pro with the DLL add-on', fnx.rp.resetDll], ['Reset: Rapid Daily', fnx.rd.reset],
      ]) +
      H3('Direct (50K–150K, no challenge)', 'prices-direct') +
      sizeTable('fn-direct', fnx.direct.sizes, 'Direct', [
        ['List', fnx.direct.list], ['First-purchase price', fnx.direct.offer], ['Later purchases', fnx.direct.after], ['Reset', 'None (no resets)'],
      ], 'Source: FundedNext’s help center pricing articles, read ' + VERIFIED + '. Two FundedNext articles give the 50K Direct first-purchase price as ' + fnx.direct.alt50 + ' instead of ' + fnx.direct.offer[0] + '. Rapid Pro’s optional DLL add-on lowers its price. These are FundedNext’s published prices; we haven’t confirmed what CHAMP produces at checkout.') +
      P('How each plan pays out is covered in our ' + L('/firms/fundednext#payout-rules', 'FundedNext review') + '.') },
    { id: 'what-to-check', label: 'What to check', html:
      '<h2 id="what-to-check">What to check at checkout</h2>' +
      table(['Item', 'What we know', 'Notes'], [
        ['Challenge or Direct price', 'Enter CHAMP and check the total', 'See FundedNext’s help-center wording on partner codes above; we haven’t confirmed CHAMP’s total.'],
        ['First purchase vs later', 'Prices differ', 'Flex: first 2 purchases; Rapid: a new futures user’s first purchase; Direct: first purchase.'],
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
        '<strong>The price is higher than you expected:</strong> first-purchase prices apply only to your first purchase (your first two on Flex).',
        '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP.',
        '<strong>Still stuck:</strong> contact FundedNext’s support before paying, and check our ' + L('/deals', 'promo codes page') + ' for the current status.',
      ]) +
      cta('fundednext', champLine('fundednext')) },
  ],
  faq: () => [
    { q: 'What is the FundedNext Futures promo code?', a: 'CHAMP, PropChamps’ partner code at FundedNext. FundedNext’s help center tells partners: “' + FN_QUOTE + '” We haven’t confirmed CHAMP’s total at checkout, so check it before you pay.' },
    { q: 'Does a FundedNext forex code work on futures?', a: 'FundedNext’s help center says one partner code works on both its CFD and futures programs, so CHAMP can be used on FundedNext Futures.' },
    { q: 'How much is a FundedNext Futures account?', a: 'List prices: Flex ' + fnx.flex.list.join(' / ') + ' (50K–150K), Rapid ' + fnx.rp.list.join(' / ') + ' (25K–100K) and Direct ' + fnx.direct.list.join(' / ') + ' (50K–150K). FundedNext publishes lower first-purchase prices, for example ' + fnx.flex.offer.join(' / ') + ' on Flex.' },
    { q: 'Is FundedNext Futures one-time or monthly?', a: 'One-time. Every FundedNext Futures account is a single fee with no activation fee and no monthly billing.' },
    { q: 'Why is the FundedNext price higher on my second account?', a: 'FundedNext’s lower prices apply to a first purchase only (your first two on Flex, a new futures user’s first on Rapid). Later purchases use FundedNext’s later-purchase prices.' },
    { q: 'Why is my FundedNext promo code not working?', a: 'Type CHAMP yourself in the code field and compare the total with the prices on this page, keeping in mind that first-purchase prices apply only once.' },
  ],
  related: () => [['/firms/fundednext', 'FundedNext review'], ['/deals', 'Every firm’s CHAMP code'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges'], ['/compare', 'Compare every firm']],
},

/* ---------------------------------------------------------------- Vest Capital promo code (Dec 2026, NEW) */
{
  url: '/firms/vest-capital/promo-code', firm: 'vest-capital', wave: 3, crumb: 'Promo code', published: '2026-11-30', checked: '2026-11-30', stamp: '2026-12',
  title: 'Vest Capital Promo Code ({STAMP}): CHAMP for 5% Off',
  metaDesc: 'Vest Capital promo code CHAMP took 5% off on Vest’s page on Nov 30, 2026. Instant and 1-Step prices, plus what you are buying: simulated USDC perps.',
  h1: 'Vest Capital Promo Code ({STAMP_LONG}): CHAMP for 5% Off',
  eyebrow: 'Vest Capital · Promo code',
  dek: 'Vest’s own page applied 5% off with code CHAMP on Nov 30, 2026. Here are Vest Capital’s Instant and 1-Step prices, how to apply the code and what you should know first. These are simulated accounts on USDC perpetuals that pay out in USDC, and US and UK eligibility is unconfirmed.',
  topCta: 'Code CHAMP: 5% off (Vest’s own page applied it on Nov 30, 2026: $1,000 to $950, $2,000 to $1,900). Confirm the total before you pay.',
  answer: () => [
    '<strong>Code: CHAMP</strong>, 5% off. Vest’s own page applied it on Nov 30, 2026: a $1,000 Instant account came to $950 and a $2,000 one to $1,900. The checkout total is the final word.',
    '<strong>What you are buying:</strong> Vest Capital is not a futures prop firm. Every market is a USDC-settled perpetual contract on Vest’s own venue, and Vest’s Prop Trading Terms say every account, Instant included, is simulated; payouts are compensation from Vest’s own funds.',
    '<strong>Eligibility:</strong> US and UK eligibility is unconfirmed. Vest’s Exchange Terms bar both, and claimed profit lands in the Primary Account those terms govern. Confirm with Vest before you buy.',
    '<strong>Operators:</strong> the prop program is run by Vest Labs Inc. (Delaware); the exchange and Primary Account by Vest Exchange Inc. (Panama). Payouts are USDC to a crypto wallet only.',
    '<strong>Prices:</strong> Instant from ' + ve.inst.price[0] + ' (a ' + ve.inst.sizes[0] + ' account) to ' + ve.inst.price[ve.inst.price.length - 1] + ' (' + ve.inst.sizes[ve.inst.sizes.length - 1] + '); 1-Step cards ' + range(ve.step.price) + '. One-time fees, no activation fee.',
  ],
  sections: () => [
    { id: 'the-code', label: 'The code', html:
      '<h2 id="the-code">The Vest Capital promo code: CHAMP</h2>' +
      P('CHAMP is Champ’s creator code at Vest. Our link opens Vest with Champ’s referral (<span class="term">/r/champ</span>); you enter CHAMP in the code box before you buy. Vest’s Prop Trading Terms ask affiliates to advertise only discounts Vest has authorized and to disclose their commission, so here is what we saw and where.') +
      checkedTable([
        ['Nov 30, 2026', 'Vest’s page with code CHAMP', '5% off: $1,000 to $950 and $2,000 to $1,900 (Instant prices)'],
        ['Nov 30, 2026', 'Vest’s site, price catalog and Prop Trading Terms (updated Nov 23, 2026)', 'The prices, plans and disclosures on this page'],
      ]) },
    { id: 'prices', label: 'Prices', html:
      '<h2 id="prices">Vest Capital prices</h2>' +
      H3('Instant (no evaluation)', 'prices-instant') +
      table(['Account', 'One-time price', 'With CHAMP (5% off)', 'Max drawdown (static)'], ve.inst.sizes.map((z, i) => [z, ve.inst.price[i], ve.inst.champ[i], ve.inst.dd[i]]),
        'The fee equals the max drawdown (2% on the ' + ve.inst.sizes[0] + ' account, 4% above). No profit target, no hard daily loss limit, 95% split. The ' + ve.inst.sizes[ve.inst.sizes.length - 1] + ' account needs identity verification. “With CHAMP” is list minus 5%, matching what Vest’s page showed on Nov 30, 2026.') +
      H3('1-Step evaluation', 'prices-1step') +
      table(['Account', 'One-time price', 'Profit target (10%)', 'Max drawdown (6%, static)'], ve.step.sizes.map((z, i) => [z, ve.step.price[i], ve.step.target[i], ve.step.dd[i]]),
        'No daily loss limit, no consistency rule, no minimum days and an 80% split. Vest’s builder also prices custom 1-Step accounts from ' + ve.custom.sizes[0] + ' to ' + ve.custom.sizes[ve.custom.sizes.length - 1] + ', from ' + ve.custom.lo + ' to ' + ve.custom.hi + ' depending on the target, drawdown and split. We confirmed the 5% on Instant prices; check the 1-Step or custom total Vest shows before you pay. Prices: Vest’s site and catalog, read ' + VERIFIED + '.') +
      P('Vest withdrew its 2-Step evaluation and every plan with a hard daily loss limit on Nov 23, 2026; accounts bought earlier keep their rules.') },
    { id: 'before-you-buy', label: 'Before you buy', html:
      '<h2 id="before-you-buy">What to know before you buy</h2>' +
      UL([
        '<strong>Not CME futures:</strong> every market is a USDC-margined perpetual contract on Vest’s own venue. It runs only on Vest’s web app; NinjaTrader, Tradovate and Rithmic don’t connect to it.',
        '<strong>Simulated:</strong> Vest’s Prop Trading Terms say every account, Instant included, is simulated, and payouts are compensation from Vest’s own funds, although its marketing calls it real capital.',
        '<strong>US and UK eligibility unconfirmed:</strong> the Prop Terms don’t bar either, but the Exchange Terms bar both, and Vest’s site geo-blocks the Primary Account for US IP addresses. Confirm with Vest in writing before you buy.',
        '<strong>Payouts:</strong> claim any time, processed in 24 hours, into your Vest Primary Account; you then withdraw USDC to a crypto wallet. No fiat payout is documented.',
        '<strong>Drawdown:</strong> static, fixed from your starting capital, and it counts open PnL. A breach closes the account immediately, with no reset.',
        '<strong>Refunds:</strong> only within 3 days, only if you haven’t traded and only for card, Apple Pay or Google Pay purchases.',
      ]) +
      P('Full details, sources and our verdict are in our ' + L('/firms/vest-capital', 'Vest Capital review') + '.') },
    { id: 'how-to-use', label: 'How to use it', html:
      '<h2 id="how-to-use">How to use code CHAMP at Vest Capital</h2>' +
      steps([
        '<strong>Check that you are eligible</strong> where you live (see above).',
        '<strong>Open Vest through our link.</strong> It goes to Vest with Champ’s referral.',
        '<strong>Pick Instant or 1-Step and the size,</strong> then enter CHAMP in the code box, in capitals with no spaces.',
        '<strong>Check the total</strong> before you pay: an Instant account should show 5% off the list price.',
      ]) },
    { id: 'not-working', label: 'Not working?', html:
      '<h2 id="not-working">Vest promo code not working? Check these</h2>' +
      UL([
        '<strong>The code box doesn’t show CHAMP:</strong> type it yourself, in capitals with no spaces.',
        '<strong>A different amount on a 1-Step or custom build:</strong> we confirmed the 5% on Instant prices; the total Vest shows is what you pay.',
        '<strong>Coupon-site codes:</strong> many auto-generated pages list codes we can’t verify. We publish only CHAMP.',
        '<strong>Still stuck:</strong> contact Vest’s support before paying.',
      ]) +
      cta('vest-capital', 'Code CHAMP: 5% off (Vest’s own page, Nov 30, 2026). Simulated USDC perps, not CME futures; US and UK eligibility unconfirmed.') },
  ],
  faq: () => [
    { q: 'What is the Vest Capital promo code?', a: 'CHAMP. Vest’s own page applied 5% off with it on Nov 30, 2026: a $1,000 Instant account came to $950 and a $2,000 one to $1,900. Check the total before you pay.' },
    { q: 'How much is a Vest Capital account with code CHAMP?', a: 'Instant accounts list at ' + ve.inst.price.join(' / ') + ' (' + ve.inst.sizes.join(' / ') + '), or ' + ve.inst.champ.join(' / ') + ' with 5% off. 1-Step cards list at ' + ve.step.price.join(' / ') + ' (' + ve.step.sizes.join(' / ') + '); check that total at checkout.' },
    { q: 'Is Vest Capital a futures prop firm?', a: 'No. Every Vest Capital market is a USDC-settled perpetual contract on Vest’s own venue, not a CME futures contract, and Vest’s Prop Trading Terms say every account is simulated.' },
    { q: 'Can US or UK traders use Vest Capital?', a: 'Unconfirmed. Vest’s Prop Trading Terms don’t bar either, but its Exchange Terms bar both, and claimed profit lands in the Primary Account those terms govern. Confirm with Vest in writing before you buy.' },
    { q: 'How does Vest Capital pay out?', a: 'You claim profit any time; claims are processed in 24 hours into your Vest Primary Account, and you withdraw USDC to a crypto wallet. No fiat payout is documented.' },
    { q: 'Does Vest Capital have an activation fee?', a: 'No. Every Vest Capital product is a one-time fee with no activation fee and no subscription.' },
    { q: 'Does PropChamps earn a commission from Vest?', a: 'Yes. PropChamps earns a commission when you buy through our links or with code CHAMP. It never changes the facts on this page.' },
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
    const t = text.split(MFF_OBS).join(' ').split(FN_QUOTE).join(' ');
    const m = t.match(NO_FIGURE_WORDS);
    if (m) die(c.url + ': "' + m[0] + '" wording for a firm with no confirmed CHAMP figure (owner rule 3): …' + t.slice(Math.max(0, m.index - 60), m.index + 40) + '…');
  }
  if (c.firm !== 'my-funded-futures' && text.includes(MFF_OBS)) die(c.url + ': the MFF checkout observation may appear only on the MFF promo page');
  if (c.firm === 'take-profit' && /\b40\s*%/.test(text)) die(c.url + ': Take Profit Trader’s CHAMP figure is $40 off, never a percentage');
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
