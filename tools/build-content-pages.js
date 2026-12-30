#!/usr/bin/env node
/**
 * build-content-pages.js — Pre-render the data-driven utility pages
 * (/deals, /payouts, /audit-log, /compare) plus the generated link blocks and
 * firm counts on /, /guide, /methodology and /join, and the <!--g:ref:…-->
 * referral-only fragments on hand-written pages, from data/firms.js +
 * data/changelog.js.
 *
 * WHY: like the firm pages, these were thin client-side-rendered shells —
 * the content only appeared after JS ran. This bakes each page's content into
 * the static HTML so there's real, crawlable content on first byte. Where a
 * page's own JS still re-renders a block (deals grid, compare firm cards,
 * audit-log entries), the markup here must stay byte-identical to the JS.
 *
 * Companion to tools/build-firm-pages.js — run BOTH after any data change:
 *   node tools/build-firm-pages.js && node tools/build-content-pages.js
 *   After generating, run: node tools/pc-build.mjs (injects the shared chrome; idempotent)
 *
 * LINKS THAT DEPEND ON OTHER PAGES are generated from the files on disk at
 * build time (vs/*.html, best/*.html, tools/*.html, firms/<slug>/*.html, the
 * /vs/ /best/ /tools/ hubs). New pages ship in waves, so a link to a page only
 * appears once its file exists: re-run this script after each wave lands.
 * Internal links are clean URLs (/firms/lucid-trading, never .html).
 *
 * Idempotent — content lives between <!--g:id-->…<!--/g:id--> markers, plus
 * <script type="application/ld+json" id="…"> blocks and the <title>/meta tags
 * of /compare and /deals; nothing else is touched (the <!-- pc:chrome/pc:footer/
 * pc:head --> regions are owned by tools/pc-build.mjs). No colours or legacy
 * chrome in the markup — styling comes from the page CSS / pc.css.
 * data/firms.js + data/changelog.js stay the single source of truth.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const FIRMS_SRC = fs.readFileSync(path.join(ROOT, 'data', 'firms.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(FIRMS_SRC, sandbox);
try { vm.runInContext(fs.readFileSync(path.join(ROOT, 'data', 'changelog.js'), 'utf8'), sandbox); } catch (e) {}
const FIRMS = sandbox.window.FIRMS;
const CHANGELOG = sandbox.window.CHANGELOG || [];
if (!FIRMS) { console.error('Could not load window.FIRMS from data/firms.js'); process.exit(1); }

// slug -> firm page slug (clean URL /firms/<page>). The "take-profit" data slug
// lives at /firms/take-profit-trader. Every firm must be here.
var FIRM_PAGE = { 'lucid-trading': 'lucid-trading', 'tradeify': 'tradeify', 'alpha-futures': 'alpha-futures', 'apex-trader': 'apex-trader', 'my-funded-futures': 'my-funded-futures', 'top-one-futures': 'top-one-futures', 'take-profit': 'take-profit-trader', 'fundednext': 'fundednext', 'vest-capital': 'vest-capital' };
Object.keys(FIRMS).forEach(function (s) { if (!FIRM_PAGE[s]) console.warn('  ! no firm page mapped for slug "' + s + '" — add it to FIRM_PAGE (links will go to /firms/)'); });
function firmUrl(slug) { return FIRM_PAGE[slug] ? '/firms/' + FIRM_PAGE[slug] : '/firms/'; }

// Short display names for link labels and chips.
var SHORT = { 'apex-trader': 'Apex', 'tradeify': 'Tradeify', 'lucid-trading': 'Lucid Trading', 'alpha-futures': 'Alpha Futures', 'take-profit': 'Take Profit Trader', 'top-one-futures': 'Top One Futures', 'my-funded-futures': 'My Funded Futures', 'fundednext': 'FundedNext', 'vest-capital': 'Vest Capital' };
function shortName(f) { return SHORT[f.slug] || f.name; }
// assetClass "multi-asset" (Vest Capital: USDC perpetuals on its own venue) = not a CME-futures firm.
// Futures-only claims ("N futures firms") count FUTURES; multi-asset firms are labelled wherever they appear.
function isMulti(f) { return !!f && f.assetClass === 'multi-asset'; }
// affiliatePending = no PropChamps code/link at the firm yet (firms.js placeholders). Nothing may say a
// CHAMP code or discount works there until the owner swaps the real values in and deletes the flag.
function isPending(f) { return !!f && !!f.affiliatePending; }
// promo.referralOnly = the code is our referral code there and NO discount from it is confirmed (firms.js keeps
// the flag documented; no firm uses it since Nov 30, 2026). Such a firm is treated like any firm without a
// confirmed figure: code wording only, never deal/discount/% off.
function refOnly(f) { return !!(f && f.promo && f.promo.referralOnly); }
function promoCode(f) { return (f.promo && f.promo.code) || 'CHAMP'; }
// CONFIRMED CHAMP FIGURE (owner rule, Nov 30, 2026; figures re-checked Dec 29, 2026): a firm has one only when
// promo.discount holds a number ("50% off", "40–50% off"). "See pricing" = no site-wide figure: the firm gets
// "Code CHAMP" / "Visit <firm>" wording and never "deal", "discount", "% off", "save" or "Active offer" for CHAMP.
function hasFigure(f) { return !!f && !isPending(f) && !refOnly(f) && /\d/.test(String((f.promo && f.promo.discount) || '')); }
// "50% off" / "40–50% off" exactly as the data states it (a range stays a range; a dollar amount never becomes a %)
function figure(f) { return hasFigure(f) ? String(f.promo.discount).replace(/\s+/g, ' ').trim() : ''; }
// How and when each CHAMP figure was checked (owner rule 3: every published figure carries its basis and date).
// One line per firm, slug and text on the same line: tools/pc-build.mjs reads the first date of each line for the
// ticker. A firm with a number in promo.discount but no line here gets a build warning and a generic "on file" line.
var CHAMP_BASIS = {
  'apex-trader': 'owner-confirmed at checkout on Oct 27, 2026',
  'lucid-trading': 'owner-confirmed at checkout on Nov 30, 2026, on Pro, Flex, Daily and Direct',
  'alpha-futures': 'shown in Alpha\'s own checkout price quote on Dec 29, 2026: 50% off Standard, Advanced, Direct and OPS 003, 40% off Zero and OPS 002, and add-ons are never discounted',
  'tradeify': 'shown in Tradeify\'s own checkout price preview, before sign-up, on Dec 29, 2026: Select 50K went from $174 to $121.80',
  'take-profit': 'Take Profit Trader\'s own price list, loaded through our link on Dec 29, 2026: an Intraday 50K Test went from $150 to $90 a month',
  'vest-capital': 'applied automatically by Vest\'s own checkout through our link on Dec 29, 2026: 10% off every evaluation, 5% off Instant'
};
// The same basis in a few words, for cards, chips and table rows ("Owner checkout, Oct 27, 2026"): champVia() adds the
// date from CHAMP_BASIS. compare.html (CONF_ON) and index.html (CHAMP_VIA) carry the same strings in their runtime
// scripts; the build stops if they drift.
var CHAMP_VIA = {
  'apex-trader': 'owner checkout',
  'lucid-trading': 'owner checkout',
  'alpha-futures': 'Alpha checkout quote',
  'tradeify': 'Tradeify checkout preview',
  'take-profit': 'TPT price list via our link',
  'vest-capital': 'Vest checkout via our link'
};
// Firms with no site-wide figure: what we can honestly say instead (no amount, no deal wording). The dated MFF and
// Top One checkout observations live only on their promo-code pages and review promo sections (owner rule 3).
var CHAMP_NONE = {
  'top-one-futures': 'Top One\'s checkout shows the price with CHAMP before you open an account, so you can check the total before you pay. We don\'t publish a site-wide figure for it.',
  'my-funded-futures': 'Through our link, MFF fills in CHAMP for you at checkout. We don\'t publish a site-wide figure for it, so check the total there before you pay.',
  'fundednext': 'We haven\'t confirmed the amount at checkout. <a href="https://helpfutures.fundednext.com/en/articles/16927573-referral-codes-links-campaigns" target="_blank" rel="noopener">FundedNext\'s help center</a> tells partners that a partner code like CHAMP &ldquo;matches the best available official FundedNext discount,&rdquo; and <a href="https://helpfutures.fundednext.com/en/articles/15834431-what-is-fundednext-futures-flex-discount-offer" target="_blank" rel="noopener">its Flex offer article</a> (Dec 15, 2026) says the Flex offer price (47% for a new futures user\'s first purchase, 40% after) applies with &ldquo;either an official coupon or a partner coupon.&rdquo;'
};
// Firms whose link applies CHAMP by itself: Vest's Prop Terms §6B(i) (Dec 28, 2026) need a clear referral and
// commission label next to every button that sends a reader there, before the click.
var REF_NOTE = {
  'vest-capital': 'Champ’s referral link: Vest applies code CHAMP automatically.'
};
/* Firms whose checkout fills in CHAMP itself when opened through our link (Dec 29, 2026 checks). */
var AUTO_FILL = { 'vest-capital': true, 'my-funded-futures': true };
function refNote(f) { return REF_NOTE[f.slug] || ''; }
LIVE_CHECK_BASIS();
function LIVE_CHECK_BASIS() {
  Object.keys(FIRMS).forEach(function (s) {
    var f = FIRMS[s];
    if (f && f.live !== false && hasFigure(f) && !CHAMP_BASIS[s]) console.warn('  ! ' + s + ' has a CHAMP figure (' + f.promo.discount + ') but no CHAMP_BASIS line — add how and when it was confirmed');
  });
}
function champBasis(f) { return CHAMP_BASIS[f.slug] || 'on file in our firm data'; }
// Short date of the basis ("Oct 27, 2026"): the first date in the basis line
function basisDate(f) { var m = champBasis(f).match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}, 20\d\d/); return m ? m[0] : ''; }
// "owner checkout, Oct 27, 2026" / "TPT price list via our link, Dec 29, 2026" ('' without a figure)
function champVia(f) {
  if (!hasFigure(f)) return '';
  var via = CHAMP_VIA[f.slug] || '', d = basisDate(f);
  return via && d ? via + ', ' + d : via || d;
}
function cap1(s) { return String(s).charAt(0).toUpperCase() + String(s).slice(1); }
function numWord(n) { return ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] || String(n); }
// Owner rule 6: one visible line near every block of firm CTAs (&nbsp;: the code never wraps alone)
var COMMISSION = 'PropChamps earns a commission when you buy through our links or with code&nbsp;CHAMP.';
function commissionLine() { return COMMISSION; }
// data-code only when a firm's code isn't CHAMP, so the copy handlers copy the right code
function codeAttr(f) { var c = promoCode(f); return c === 'CHAMP' ? '' : ' data-code="' + escAttr(c) + '"'; }
// vs-page slugs use the firms' search names, which differ from two data slugs
var VS_TO_DATA = { 'apex-trader-funding': 'apex-trader', 'take-profit-trader': 'take-profit' };

// Object.values insertion order, live firms only — matches every page's JS
const LIVE = Object.values(FIRMS).filter(function (f) { return f && f.live !== false; });
const PLAN_COUNT = LIVE.reduce(function (s, f) { return s + (f.plansSummary || []).length; }, 0);
const FUTURES = LIVE.filter(function (f) { return !isMulti(f); });
const MULTI = LIVE.filter(isMulti);
const PENDING = LIVE.filter(isPending);
// Firms with a code but no site-wide CHAMP figure (MFF, Top One, FundedNext on Dec 29, 2026)
const NOFIG = LIVE.filter(function (f) { return !isPending(f) && !hasFigure(f); });
const FIGS = LIVE.filter(hasFigure);
// "My Funded Futures, Top One Futures and FundedNext" (names of firms with no confirmed figure)
function noFigNames() { return joinList(NOFIG.map(function (f) { return esc(shortName(f)); })); }
// editorial rank order, read from the /firms/ hub (RANK_ORDER in its inline JS)
var RANK_ORDER = (function () {
  var m = fs.readFileSync(path.join(ROOT, 'firms', 'index.html'), 'utf8').match(/var RANK_ORDER = \[([^\]]*)\]/);
  return m ? m[1].split(',').map(function (s) { return s.trim().replace(/^'|'$/g, ''); }).filter(function (s) { return FIRMS[s] && FIRMS[s].live !== false; }) : [];
})();
function rankNote() {
  var topFut = RANK_ORDER.filter(function (s) { return !isMulti(FIRMS[s]); })[0];
  if (!topFut || !RANK_ORDER.length) return '';
  var first = FIRMS[RANK_ORDER[0]];
  return isMulti(first)
    ? ': ' + esc(FIRMS[topFut].name) + ' is the top-ranked futures firm, and ' + esc(first.name) + ', #1 overall, is multi-asset (USDC perpetuals, not CME futures)'
    : ': ' + esc(FIRMS[topFut].name) + ' is #1';
}
// "8 futures firms and 1 multi-asset firm" (or "8 futures firms" when there's no multi-asset firm)
function firmMix(n1, nM) { return FUTURES.length + ' futures ' + (FUTURES.length === 1 ? n1 : nM) + (MULTI.length ? ' and ' + MULTI.length + ' multi-asset ' + (MULTI.length === 1 ? n1 : nM) : ''); }

// ---------- dates ----------
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function iso(d) { return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
function fmtDate(s) { var d = new Date(s + 'T12:00:00Z'); return MON[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear(); }
// Newest dated data pass named in the firms.js header ("OCT 23, 2026 VERIFICATION",
// "LAST DATA UPDATE — Oct 5, 2026", …). Drives every "Updated / last checked" date.
const DATA_DATE = (function () {
  // the assignment, not the first mention — the usage notes up top name window.FIRMS too
  var head = FIRMS_SRC.slice(0, FIRMS_SRC.search(/^window\.FIRMS\s*=/m));
  var best = null;
  head.split('\n').filter(function (l) { return /VERIFICATION|DATA UPDATE/i.test(l); }).forEach(function (l) {
    var m = l.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),\s+(20\d\d)/i);
    if (!m) return;
    var d = new Date(Date.UTC(+m[3], MON.map(function (x) { return x.toLowerCase(); }).indexOf(m[1].slice(0, 3).toLowerCase()), +m[2]));
    if (!best || d > best) best = d;
  });
  return best ? iso(best) : iso(new Date());
})();
// Month shown in the /deals title: the month of the newest data pass, so a later
// rebuild can't claim a fresher check than the data has.
const DATA_MONTH = MON[+DATA_DATE.slice(5, 7) - 1] + ' ' + DATA_DATE.slice(0, 4);
// Promo-code pages may carry the month they ship in (owner rule 5: "(Dec 2026)" in the title with body text
// "checked Nov 30, 2026"). Allowed only for the data month itself, or the next month when the newest pass
// ran in the last 3 days of its month; anything else falls back to DATA_MONTH with a warning.
var PROMO_MONTH_SET = 'Dec 2026';
const PROMO_MONTH = (function () {
  var d = new Date(DATA_DATE + 'T12:00:00Z');
  var next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  var nextLabel = MON[next.getUTCMonth()] + ' ' + next.getUTCFullYear();
  var daysLeft = Math.round((next - d) / 86400000);
  if (PROMO_MONTH_SET === DATA_MONTH) return DATA_MONTH;
  if (PROMO_MONTH_SET === nextLabel && daysLeft <= 3) return nextLabel;
  console.warn('  ! PROMO_MONTH_SET "' + PROMO_MONTH_SET + '" doesn\'t match the data pass (' + DATA_DATE + '); using ' + DATA_MONTH);
  return DATA_MONTH;
})();

// When each firm's code + prices were last read on its own site, with a note when part of the
// check was blocked. Firms not listed were read on DATA_DATE (Dec 28-29, 2026 pass: every site loaded
// except Apex's, which was in maintenance during our check).
var FIRM_CHECKED = {
  'apex-trader': { note: 'Apex\'s site was down for maintenance during our Dec 29, 2026 check, so its prices and fees here come from archived copies of its own site, Dec 26-29, 2026.' }
};
function firmChecked(slug) { var c = FIRM_CHECKED[slug] || {}; return { date: c.date || DATA_DATE, note: c.note || '' }; }
// Firms read after the newest futures pass (Vest Capital, Nov 5) — named next to "data as of" dates.
const LATER = LIVE.filter(function (f) { return firmChecked(f.slug).date > DATA_DATE; });
function laterNote() {
  if (!LATER.length) return '';
  return ' (' + LATER.map(function (f) { var d = firmChecked(f.slug).date; return esc(shortName(f)) + ': <time datetime="' + d + '">' + fmtDate(d) + '</time>'; }).join('; ') + ')';
}

// How each payoutTotal may be labelled. Only totals re-read on the firm's own site are "firm-published"
// (all read Dec 29, 2026). FundedNext's figure covers all of its programs (not futures-only). Apex's site was in
// maintenance during our Dec 29 check, so its counter was read on an archived copy of its homepage captured that
// morning ("archived"). Take Profit Trader and Vest Capital publish no total ("none": TPT's own pages say only
// "millions of dollars in payouts"). Lucid's total is under review and never displayed: the figure on file is out of
// date, and Lucid's homepage claim ("claim", read Dec 29, 2026; $700M+ until mid-December) is "earned by traders",
// not a payout total, so it isn't ranked next to the payout totals.
var TOTAL_STATUS = {
  'apex-trader': { kind: 'published', checked: '2026-12-29', archived: true },
  'fundednext': { kind: 'published', checked: '2026-12-29', allPrograms: true },
  'tradeify': { kind: 'published', checked: '2026-12-29' },
  'my-funded-futures': { kind: 'published', checked: '2026-12-29' },
  'alpha-futures': { kind: 'published', checked: '2026-12-29' },
  'top-one-futures': { kind: 'published', checked: '2026-12-29' },
  'take-profit': { kind: 'none', checked: '2026-12-29' },
  'lucid-trading': { kind: 'review', claim: '$1B+ earned by traders', checked: '2026-12-29' },
  'vest-capital': { kind: 'none', checked: '2026-12-29' }
};
function totalStatus(slug) { return TOTAL_STATUS[slug] || { kind: 'unconfirmed' }; }
// payoutMedianTime is a PropChamps estimate, except where the firm states the time itself (each read on the
// firm's own site or help center in the Dec 28-29, 2026 pass). Firms measure it differently: Apex from request to
// receipt, Alpha, Tradeify and Vest from approval or request to paid, Lucid to disbursement, Take Profit Trader to
// processed, MFF its manual-review time (75%+ are auto-approved) and Top One its homepage average.
var STATED_TIME = { 'apex-trader': 'Apex-stated', 'alpha-futures': 'Alpha-stated', 'tradeify': 'Tradeify-stated', 'fundednext': 'FundedNext-stated', 'vest-capital': 'Vest-stated', 'lucid-trading': 'Lucid-stated', 'take-profit': 'TPT-stated', 'my-funded-futures': 'MFF-stated, manual review', 'top-one-futures': 'Top One-stated average' };
// Payout FAQ line for each multi-asset firm (Vest: Dec 29, 2026 read; "Request Payout" since Dec 20, 2026)
var PAYOUT_NOTE = { 'vest-capital': 'Vest Capital, the one multi-asset firm we track (USDC perpetuals, not CME futures), lets you request a payout any time on every plan, from an account with no open positions or orders ($1 minimum). Vest says payouts are usually paid within 24 hours into a Payout Balance inside your Vest Primary Account; you then withdraw USDC on Base or Arbitrum One to a crypto wallet, a second step with its own processing time.' };

// ---------- shared, idempotent injection ----------
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escAttr(s) { return esc(s).replace(/"/g, '&quot;'); }
function decode(s) { return String(s).replace(/&nbsp;/g, ' ').replace(/&ldquo;/g, '\u201c').replace(/&rdquo;/g, '\u201d').replace(/&lsquo;/g, '\u2018').replace(/&rsquo;/g, '\u2019').replace(/&rarr;/g, '→').replace(/&mdash;/g, '—').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
function stripTags(s) { return decode(String(s).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(); }
var TAG = {
  dealsGrid: 'div',
  entries: 'div', statTotal: 'strong', statFirms: 'strong', statSuperseded: 'strong', statLast: 'strong', resultsCount: 'strong',
  firmsGrouped: 'div', visibleFirms: 'strong', visiblePlans: 'strong'
};
function injectInner(html, id, content) {
  // function replacers insert literally — firm data is full of "$1,500", which
  // would otherwise be read as $1/$2 backreferences in a replacement string.
  var open = '<!--g:' + id + '-->', close = '<!--/g:' + id + '-->';
  var marker = new RegExp('(<!--g:' + id + '-->)[\\s\\S]*?(<!--/g:' + id + '-->)');
  if (marker.test(html)) return html.replace(marker, function (m, g1, g2) { return g1 + content + g2; });
  var tag = TAG[id];
  if (!tag) { console.warn('  ! marker <!--g:' + id + '--> not found'); return html; }
  var first = new RegExp('(<' + tag + '\\b[^>]*\\bid="' + id + '"[^>]*>)[\\s\\S]*?(</' + tag + '>)');
  return html.replace(first, function (m, g1, g2) { return g1 + open + content + close + g2; });
}
// Replace a whole JSON-LD block identified by its id attribute.
function setLd(html, id, obj) {
  var re = new RegExp('(<script type="application/ld\\+json" id="' + id + '">)[\\s\\S]*?(</script>)');
  if (!re.test(html)) { console.warn('  ! JSON-LD block #' + id + ' not found'); return html; }
  var json = JSON.stringify(obj).replace(/</g, '\\u003c');
  return html.replace(re, function (m, a, b) { return a + json + b; });
}
// Keep <title>, og:title and twitter:title (and optionally the descriptions) in step.
function setHead(html, o) {
  if (o.title) {
    html = html.replace(/<title>[^<]*<\/title>/, function () { return '<title>' + esc(o.title) + '</title>'; });
    html = html.replace(/(<meta property="og:title" content=")[^"]*(")/, function (m, a, b) { return a + escAttr(o.title) + b; });
    html = html.replace(/(<meta name="twitter:title" content=")[^"]*(")/, function (m, a, b) { return a + escAttr(o.title) + b; });
  }
  if (o.desc) {
    html = html.replace(/(<meta name="description" content=")[^"]*(")/, function (m, a, b) { return a + escAttr(o.desc) + b; });
    html = html.replace(/(<meta property="og:description" content=")[^"]*(")/, function (m, a, b) { return a + escAttr(o.desc) + b; });
    html = html.replace(/(<meta name="twitter:description" content=")[^"]*(")/, function (m, a, b) { return a + escAttr(o.desc) + b; });
  }
  return html;
}
function writeChanged(file, before, html, label) {
  if (html !== before) { fs.writeFileSync(file, html); console.log('  ✓ ' + label); return 1; }
  console.log('  · unchanged ' + label); return 0;
}
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }

// ---------- disk-aware link helpers ----------
// '/firms/lucid-trading/payout-rules' -> 'firms/lucid-trading/payout-rules.html' (or …/index.html) if on disk
function fileFor(url) {
  var p = url.replace(/[#?].*$/, '').replace(/^\//, '').replace(/\/$/, '');
  if (!p) return 'index.html';
  var c = [p + '.html', p + '/index.html'];
  for (var i = 0; i < c.length; i++) { var f = path.join(ROOT, c[i]); if (fs.existsSync(f) && fs.statSync(f).isFile()) return c[i]; }
  return null;
}
function exists(url) { return !!fileFor(url); }
function titleOf(url) {
  var f = fileFor(url); if (!f) return '';
  var m = read(f).match(/<title>([^<]*)<\/title>/);
  return m ? decode(m[1]).trim() : '';
}
// "Best Prop Firms for Fast Payouts (2026) | PropChamps" -> "Best Prop Firms for Fast Payouts"; drops parentheticals and a trailing year
function shortTitle(t) {
  return String(t || '').split(' | ')[0].replace(/\s*\([^)]*\)/g, '').split(/\s[—–]\s|:\s/)[0].replace(/\s+(?:19|20)\d\d$/, '').replace(/\s+/g, ' ').trim();
}
function prettySlug(s) { return s.replace(/-/g, ' ').replace(/^\w/, function (c) { return c.toUpperCase(); }); }
function listPages(dir, re) {
  var d = path.join(ROOT, dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(function (f) { return re.test(f) && f !== 'index.html' && f[0] !== '_'; }).sort()
    .map(function (f) { var url = '/' + dir + '/' + f.replace(/\.html$/, ''); return { url: url, title: shortTitle(titleOf(url)) || prettySlug(f.replace(/\.html$/, '')) }; });
}
// Every head-to-head on disk: /vs/<a>-vs-<b>
function vsPages() {
  var dir = path.join(ROOT, 'vs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(function (f) { return /^[a-z0-9-]+-vs-[a-z0-9-]+\.html$/.test(f); }).map(function (f) {
    var slug = f.replace(/\.html$/, ''), parts = slug.split('-vs-');
    var a = FIRMS[VS_TO_DATA[parts[0]] || parts[0]], b = FIRMS[VS_TO_DATA[parts[1]] || parts[1]];
    if (!a || !b) return null;
    return { url: '/vs/' + slug, a: a, b: b, label: shortName(a) + ' vs ' + shortName(b) };
  }).filter(Boolean).sort(function (x, y) { return x.label.localeCompare(y.label); });
}
// Firm subpages on disk: firms/<page>/<sub>.html
function firmSubpages() {
  var out = [];
  LIVE.forEach(function (f) {
    var page = FIRM_PAGE[f.slug]; if (!page) return;
    var d = path.join(ROOT, 'firms', page);
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) return;
    fs.readdirSync(d).filter(function (x) { return /\.html$/.test(x) && x !== 'index.html'; }).sort().forEach(function (x) {
      var url = '/firms/' + page + '/' + x.replace(/\.html$/, '');
      out.push({ url: url, firm: f, title: shortTitle(titleOf(url)) || (f.name + ' ' + prettySlug(x.replace(/\.html$/, '')).toLowerCase()) });
    });
  });
  return out;
}
function firmFileHasId(slug, id) { var f = fileFor(firmUrl(slug)); return !!f && read(f).indexOf('id="' + id + '"') !== -1; }
// Owner page for "<firm> payout rules": the subpage, else the review's #payout-rules section, else the review.
function payoutRulesLink(f) {
  var base = firmUrl(f.slug);
  if (exists(base + '/payout-rules')) return { url: base + '/payout-rules', label: shortName(f) + ' payout rules' };
  if (firmFileHasId(f.slug, 'payout-rules')) return { url: base + '#payout-rules', label: shortName(f) + ' payout rules' };
  return { url: base, label: shortName(f) + ' review' };
}
// Owner page for "<firm> promo code" (cannibalisation map): the promo subpage when it
// exists, else the review's #promo-code section.
function promoLink(f) {
  var base = firmUrl(f.slug);
  if (exists(base + '/promo-code')) return { url: base + '/promo-code', label: 'Full ' + shortName(f) + ' promo code guide' };
  if (firmFileHasId(f.slug, 'promo-code')) return { url: base + '#promo-code', label: shortName(f) + ' promo code details' };
  return null;
}
function smLogo(f) {
  var sm = String(f.logo || '').replace(/^\/logos\//, '/logos/sm/');
  return fs.existsSync(path.join(ROOT, sm.replace(/^\//, ''))) ? sm : f.logo;
}
// Filter a list of [url, label] to the ones whose page exists.
function onDisk(list) { return list.filter(function (x) { return exists(x[0]); }); }

// ---------- data helpers ----------
var ACRONYM = { EOD: 1, DLL: 1, 'PRO+': 1, MFF: 1, OPS: 1 };
function prettyPlan(name) {
  return String(name).split(/(\s+)/).map(function (w) {
    if (/^\s+$/.test(w) || ACRONYM[w]) return w;
    return (/^[A-Z][A-Z+]{2,}$/.test(w)) ? w.charAt(0) + w.slice(1).toLowerCase() : w;
  }).join('');
}
function planLabel(f, p) {
  return prettyPlan(String(p.name).replace(/^(LUCID|ALPHA|FUNDED FUTURES)\s+/i, ''));
}
function rule(p, k) { return (p.rules && p.rules[k]) || ''; }
// Trader share(s) in a split string: "90% Trader 10% Tradeify" -> [90]; "PRO 80/20 · PRO+ 90/10" -> [80, 90]
function splitPcts(s) { var out = []; String(s || '').replace(/(\d{2,3})\s*(?:%|\/\s*\d)/g, function (m, n) { n = +n; if (n >= 50 && n <= 100) out.push(n); return m; }); return out; }
function firmSplitRange(f) {
  var all = []; (f.plansSummary || []).forEach(function (p) { all = all.concat(splitPcts(rule(p, 'Payout Split'))); });
  if (!all.length) return '—';
  var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
  return lo === hi ? lo + '%' : lo + '–' + hi + '%';
}
// "95% Instant · 80% 1-Step, 2-Step": the trader's share per plan (used for multi-asset firms)
function splitByPlan(f) {
  var groups = {}, order = [];
  (f.plansSummary || []).forEach(function (p) {
    var n = splitPcts(rule(p, 'Payout Split'))[0]; if (!n) return;
    if (!groups[n]) { groups[n] = []; order.push(n); }
    groups[n].push(planLabel(f, p, 'payout').replace(/\s+Evaluation\b/i, ''));
  });
  return order.map(function (n) { return n + '% ' + groups[n].join(', '); }).join(' · ');
}
// Percentage range of a figure: "90% off" -> {lo:90, hi:90}; "40–50% off" -> {lo:40, hi:50}; null without one
function pctRange(f) {
  if (!hasFigure(f)) return null;
  var d = String(f.promo.discount);
  var m = d.match(/(\d+(?:\.\d+)?)\s*%?\s*(?:–|-|to)\s*(\d+(?:\.\d+)?)\s*%/) || d.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  var lo = +m[1], hi = m[2] ? +m[2] : lo;
  return { lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
}
// Largest percentage (0 when the figure is a dollar amount or there's none): only for sorting and "up to N%" maxima
function discountPct(f) { var r = pctRange(f); return r ? r.hi : 0; }
// Dollar figure ($40 off -> 40), 0 otherwise
function discountUsd(f) { if (!hasFigure(f) || pctRange(f)) return 0; var m = String(f.promo.discount).match(/\$\s*(\d+(?:\.\d+)?)/); return m ? +m[1] : 0; }
// "90% off" / "40–50% off" / "Not published" (never "Shown at checkout", which implied a discount)
function discountLabel(f) { return hasFigure(f) ? figure(f) : 'Not published'; }
// "90%", "40–50%" or "$40" (the big number on cards), '' when there's no figure
function figureBig(f) { var r = pctRange(f), u = discountUsd(f); return r ? (r.lo === r.hi ? r.hi + '%' : r.lo + '–' + r.hi + '%') : u ? '$' + u : ''; }
// Sort: percentages first (biggest top figure first; a flat figure before a range with the same top), then dollar
// figures, then firms with no figure
function figureRank(f) { var r = pctRange(f), u = discountUsd(f); return r ? 1000 + r.hi + r.lo / 1000 : u ? 500 + u / 1000 : 0; }
function isDaily(freq) { return /^daily\b/i.test(String(freq || '').trim()); }
function dailyPlans() {
  var out = [];
  LIVE.forEach(function (f) { (f.plansSummary || []).forEach(function (p) { if (isDaily(rule(p, 'Payout Frequency'))) out.push({ f: f, p: p }); }); });
  return out;
}
function joinList(arr) { if (arr.length < 2) return arr.join(''); return arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1]; }
function parseAmount(s) { if (!s) return 0; var clean = ('' + s).replace(/[$,+~]/g, '').toUpperCase(); var n = parseFloat(clean); if (isNaN(n)) return 0; if (/K\b/.test(clean)) n *= 1e3; else if (/M\b/.test(clean)) n *= 1e6; else if (/B\b/.test(clean)) n *= 1e9; return n; }
function parseTimeMinutes(s) { if (!s) return 9999; var l = ('' + s).toLowerCase(); if (/instant/.test(l)) return 0;
  // "≤5 business days" / "5-11 business days": the upper bound, in calendar minutes (5 business days ≈ 7 days)
  var b = l.match(/(\d+)(?:\s*[-–]\s*(\d+))?\s*business\s*days?/); if (b) return +(b[2] || b[1]) * 60 * 24 * 7 / 5;
  // "6–12 business hours": the upper bound as a share of an 8-hour business day, on the same calendar scale
  var bh = l.match(/(\d+)(?:\s*[-–]\s*(\d+))?\s*business\s*hours?/); if (bh) return +(bh[2] || bh[1]) / 8 * 60 * 24 * 7 / 5; var m = l.match(/(\d+\.?\d*)\s*(hour|hr|h|day|d|min|m|week|w)/); if (!m) return 9999; var n = parseFloat(m[1]), unit = m[2]; if (unit.startsWith('min') || unit === 'm') return n; if (unit.startsWith('h')) return n * 60; if (unit.startsWith('d')) return n * 60 * 24; if (unit.startsWith('w')) return n * 60 * 24 * 7; return 9999; }

// FAQ: visible <details> markup + the matching FAQPage entities (answer text = visible text).
function faqHtml(items) {
  return items.map(function (it) {
    return '<details class="faq-item"><summary class="faq-q">' + esc(it.q) + ' <span class="faq-toggle-icon">+</span></summary><div class="faq-a">' + it.a + '</div></details>';
  }).join('');
}
function faqLd(id, items) {
  return { '@type': 'FAQPage', '@id': id, 'mainEntity': items.map(function (it) { return { '@type': 'Question', 'name': it.q, 'acceptedAnswer': { '@type': 'Answer', 'text': stripTags(it.a) } }; }) };
}
var SITE = 'https://propchamps.net';
function crumbs(name, url) { return { '@type': 'BreadcrumbList', 'itemListElement': [{ '@type': 'ListItem', 'position': 1, 'name': 'Home', 'item': SITE + '/' }, { '@type': 'ListItem', 'position': 2, 'name': name, 'item': SITE + url }] }; }

// ============================ /deals ============================
// "90% OFF" / "UP TO 50% OFF" / "$40 OFF" from offerLine (an "UP TO" stays with its figure); "Use Code CHAMP" -> CHAMP.
// Byte-identical to deals.html's parseOffer.
function parseOffer(f) {
  var line = (f.offerLine || '').trim();
  var m = line.match(/((?:UP TO\s+)?\$?\d+%?|FREE)\s*OFF/i);
  if (m) { return { big: m[1].toUpperCase() + ' OFF', rest: line.replace(m[0], '').replace(/^\s*[\(]|[\)]\s*$/g, '').trim() }; }
  if (/code\s+champ/i.test(line)) { return { big: 'CHAMP', rest: line.replace(/Use\s*Code\s*CHAMP/i, '').trim() }; }
  return { big: line || 'CHAMP', rest: '' };
}
// The search each firm's section answers (the phrasing autocomplete shows most).
var DEAL_QUERY = { 'apex-trader': 'Apex Trader Funding coupon code', 'tradeify': 'Tradeify promo code', 'lucid-trading': 'Lucid Trading discount code', 'alpha-futures': 'Alpha Futures discount code', 'take-profit': 'Take Profit Trader promo code', 'top-one-futures': 'Top One Futures promo code', 'my-funded-futures': 'My Funded Futures promo code', 'fundednext': 'FundedNext Futures promo code', 'vest-capital': 'Vest Capital promo code' };
// What a figure covers, after "Code CHAMP takes 90% off" (firms.js summaries, Dec 29, 2026). Alpha and Vest have
// none: their basis line says which plans get which rate.
var TAKES_WHAT = { 'apex-trader': ' the evaluation', 'lucid-trading': ' every account', 'tradeify': ' every plan', 'take-profit': ' every Test' };
// Firm-specific copy, from data/firms.js (Dec 29, 2026 verification). No CHAMP amount here: dealSection
// adds the code line from firms.js + CHAMP_BASIS / CHAMP_NONE, so a code change is one data edit. Owner rule:
// no other firm's code, public promo or sale is named or recommended anywhere in this copy.
var DEAL_COPY = {
  'apex-trader': {
    body: 'Every Apex evaluation comes in two builds: <strong>Standard</strong> (lowest evaluation price, plus a one-time PA activation fee when you pass) or <strong>No-Activation-Fee</strong> (higher evaluation price, $0 activation). The evaluation is a <strong>one-time fee</strong> with no rebill, active for 30 days. Per Apex\'s help center, coupon codes don\'t cover resets or PA activation fees. From Dec 21 to 27, 2026 Apex charged a $79 activation fee on Intraday Trail and $99 on EOD Trail at every size. Apex runs frequent site-wide sales, and its evaluation prices and activation fees change with them (during its Dec 28-30, 2026 sale most EOD activation fees went up), so check both on the day you buy. The table shows Apex\'s between-sales list prices from Dec 26-27, 2026.',
    fix: 'CHAMP comes off the evaluation, not the PA activation fee. If you want $0 activation, pick the No-Activation-Fee build before you enter the code.'
  },
  'lucid-trading': {
    body: 'Lucid runs four paths: <strong>Pro</strong>, <strong>Flex</strong>, <strong>Daily</strong> (priced by the options you pick) and <strong>Direct</strong> (straight to funded). Every Lucid account is a <strong>one-time fee</strong>, and activation is free on Pro, Flex and Daily. The daily loss limit is a choice at purchase: on is Lucid\'s default and the cheaper build. Lucid raised its Pro, Flex and Daily prices on Dec 15-16, 2026. Resets aren\'t coupon-discounted. The table shows Lucid\'s list prices with the DLL on (Dec 29, 2026) and the same prices at 50% off, which is our arithmetic, so check the total at checkout.',
    fix: 'Daily\'s price changes with the drawdown, DLL and consistency options you pick, so re-check the total after changing them.'
  },
  'alpha-futures': {
    body: 'Zero, Standard and Advanced bill <strong>monthly</strong> until you pass; Direct and the limited <strong>OPS 003 Static</strong> and <strong>OPS 002 Alpha Daily</strong> releases are <strong>one-time</strong> payments. Activation is <strong>$0 on every plan</strong>. Standard went up to $149 / $249 / $349 a month on Dec 18-19, 2026, so a 50K Standard now lists below a 50K Zero ($169). Zero has an optional add-on that removes its Daily Loss Guard, and Standard one that removes the qualified consistency rule. The table shows Alpha\'s list prices and its own checkout quote with CHAMP for the first charge (Dec 29, 2026).',
    fix: 'Add-ons are never discounted, and we haven\'t confirmed whether CHAMP also applies to monthly renewals or resets, so check each line at checkout.'
  },
  'tradeify': {
    body: 'Tradeify sells four paths as <strong>one-time payments</strong> with <strong>no activation fee</strong>: the <strong>Growth Gauntlet</strong> (launched Dec 20, 2026 in place of the Growth evaluation: 10K-150K, a payout every 3 days and at most 5 payouts), <strong>Select</strong> (a 30%, 40% or 50% consistency build, then a Daily or Flex funded path, plus a permanent 300K tier), <strong>Lightning</strong> (straight to funded) and <strong>Miami Plan V3</strong> (10K-50K, micros only, with the target, split and DLL chosen at purchase). Tradeify\'s help center says promo codes don\'t apply to resets, and traders it moves to Elite-Only Mode get no discounts.',
    fix: 'Make sure the cart shows the plan and consistency build you want before you enter CHAMP.'
  },
  'take-profit': {
    body: 'Since Nov 23, 2026 Take Profit Trader sells three plans, each in 25K, 50K and 150K: <strong>Intraday</strong> (the cheapest, intraday trailing drawdown at every stage), <strong>Classic</strong> (end-of-day in the Test, intraday in PRO) and <strong>EOD</strong> (end-of-day at every stage plus a daily loss limit). You buy the Test, which bills <strong>monthly</strong> until you pass, then pay a one-time <strong>$130 PRO activation fee</strong>. Intraday and Classic have no daily loss limit; EOD has a $500 / $1,000 / $2,500 limit.',
    fix: 'TPT\'s site banner can show a flat dollar figure that doesn\'t match its own price list, so go by the total at checkout. We haven\'t confirmed whether the 40% repeats on monthly renewals or touches the $130 PRO activation, which is charged later, when you pass.'
  },
  'top-one-futures': {
    body: 'Top One sells five paths. <strong>Elite Access</strong> is a one-time evaluation that Top One\'s help center and homepage list at $39 at every size, followed by a $139 / $189 / $259 / $359 activation fee after you pass; on Dec 29, 2026 its checkout showed $139 / $189 / $259 / $359 for the evaluation before any code was entered, so check the total. <strong>Elite Daily</strong> pays daily; on Dec 29, 2026 Top One\'s checkout sold it as a one-time fee by default while its help center still described monthly billing. <strong>Instant Sim Funded</strong>, <strong>Ignite</strong> and the limited <strong>LaunchPad X-ZERO</strong> skip the evaluation for a one-time fee.',
    fix: 'Elite Access is priced in two steps (the evaluation now, activation after you pass), so check which line the code applies to before you pay.'
  },
  'my-funded-futures': {
    body: 'Every MFF plan is a <strong>one-time purchase</strong> with <strong>no activation fee</strong>: Rapid, Rapid EOD, Pro, Builder and Signature (formerly Studio). Rapid, Rapid EOD and Pro have no daily loss limit by default; since December 2026 Rapid and Rapid EOD also come in a lower-priced version with a daily loss limit, and Builder has a soft daily pause. Signature is sold on Hyperprop or, for a platform fee, on Tradovate. Since Dec 23, 2026 MFF\'s Blue Row Desk invites sim-funded traders at their 10th payout; after that, every sim-funded account closes and only Eval to Live plans can be bought.',
    fix: 'Check that the cart shows the plan, size and platform you picked before you pay.'
  },
  'fundednext': {
    body: 'FundedNext Futures charges a <strong>one-time fee</strong> with <strong>no activation fee</strong> on Flex, Rapid and Direct; Legacy is no longer listed for sale. Its offer prices apply to a new futures user\'s first purchase (its Flex offer article says first purchase, while its price table still says the first 2), so later purchases cost more. Direct was repriced on Dec 18, 2026. The table shows the offer, later and list prices from its help center (articles dated Dec 15-18, 2026).',
    fix: 'Offer prices depend on whether it\'s your first futures purchase, so compare the checkout total with the table above.'
  },
  // Facts only from the Dec 29, 2026 Vest read. Keep every disclosure: not futures, simulated, US and UK
  // eligibility unconfirmed, the two operators, USDC-only payouts, refund terms.
  'vest-capital': {
    body: 'Vest Capital is <strong>multi-asset, not a futures firm</strong>: every market is a USDC-settled perpetual contract on Vest\'s own venue, including SP500-PERP and NAS100-PERP, which track the S&amp;P 500 and the Nasdaq 100. Since Nov 23, 2026 it sells <strong>Instant</strong> accounts ($500 to $100K, no evaluation) and a <strong>1-Step</strong> evaluation (prebuilt $5K-$50K cards or a custom build from $1K to $100K); the 2-Step was withdrawn. Every product is a one-time fee with no activation fee. Vest\'s Prop Trading Terms (updated Dec 28, 2026) say every account, Instant included, is <strong>simulated</strong>, and payouts are compensation from Vest\'s own funds. You can request a payout any time from an account with no open positions; Vest says payouts are usually paid within 24 hours into a Payout Balance inside your Vest Primary Account, which you then withdraw as USDC on Base or Arbitrum One to a crypto wallet, and no fiat payout is documented. <strong>US and UK eligibility is unconfirmed</strong>: the Prop Terms don\'t list either as prohibited, but Vest\'s Exchange Terms bar US and UK persons from the site where the Payout Balance sits, and Vest hasn\'t confirmed eligibility in writing. The prop program is run by Vest Labs Inc., a Delaware corporation; the exchange and the Primary Account are run by Vest Exchange Inc., a Panama company. Refunds are possible only within 3 days of purchase and only if you haven\'t placed a trade (crypto and Vest-balance purchases are final).',
    fix: 'Vest calls the 10% evaluation rate a limited-time offer with no end date, and its custom 1-Step builder prices every combination separately, so check the total for the exact options you picked.'
  }
};
// The CHAMP rate a price row carries: "(5% off)" in its label or "40% off at checkout: …" at the start of its value
// (Vest and Alpha price plans at different rates), else the firm's figure
function rowPct(f, l, v) {
  var m = String(l).match(/\((\d+(?:\.\d+)?%\s*off)\)/i) || String(v).match(/^(\d+(?:\.\d+)?%\s*off)\b/i);
  return m ? m[1].replace(/\s+/g, ' ') : discountLabel(f);
}
function priceLabel(f, l, v) {
  if (/w\/\s*CHAMP|with CHAMP/i.test(l)) return 'With CHAMP (' + rowPct(f, l, v) + ')';
  if (/no-activation/i.test(l)) return 'No-Activation-Fee build (list)';
  if (/tradovate/i.test(l)) return (/^eval/i.test(l) ? 'Evaluation on Tradovate' : 'On Tradovate') + ' (list)';
  if (/^dll version/i.test(l)) return 'With a daily loss limit (list)';
  if (/^checkout before a code$/i.test(l)) return 'Checkout before a code';
  if (/^price range$/i.test(l)) return 'Custom builder range';
  if (/default build/i.test(l)) return 'Default build (list)';
  // Tradeify Select's consistency builds: "One-Time Payment, 30% option (list)"
  var opt = String(l).match(/,\s*(\d+% (?:option|add-on))/i);
  if (opt) return 'One-time, ' + opt[1] + ' (list)';
  // Top One: Elite Daily's site and help center disagree on monthly vs one-time billing, and Elite Access's $39 is
  // its help center's and homepage's figure, not its checkout's (Dec 29, 2026)
  if (f.slug === 'top-one-futures' && /monthly/i.test(l)) return 'List price';
  if (f.slug === 'top-one-futures' && /^evaluation fee$/i.test(l)) return 'Evaluation (help center)';
  if (/monthly/i.test(l)) return 'Monthly (list)';
  if (/^eval(uation)?\s+(price|fee)/i.test(l)) return 'Evaluation (list)';
  if (/one-time fee/i.test(l)) return 'One-time (offer price)';
  if (/one-time|payment/i.test(l)) return 'One-time (list)';
  if (/list price|^price\b/i.test(l)) return 'One-time (list)';
  return l;
}
function priceRows(f) {
  var rows = [];
  (f.plansDetailed || []).forEach(function (p) {
    var sizes = ((p.rules || []).find(function (r) { return /^account sizes$/i.test(r[0]); }) || [])[1] || '';
    // list prices first, the with-CHAMP rows after; "CHAMP Price Basis" is an explanation and "Prices Dated" a date,
    // not prices
    var pr = (p.rules || []).filter(function (r) { return /price|payment|one-time fee|evaluation fee|with champ|w\/\s*champ|^checkout before a code$|^dll version/i.test(r[0]) && !/reset|activation fee|basis|dated/i.test(r[0]); });
    pr = pr.filter(function (r) { return !/champ/i.test(r[0]); }).concat(pr.filter(function (r) { return /champ/i.test(r[0]); }));
    pr.forEach(function (r, i) {
      var v = String(r[1]).replace(/\s*·\s*site shows .*$/i, '');
      if (/champ/i.test(r[0])) v = v.replace(/^\d+(?:\.\d+)?%\s*off at checkout:\s*/i, '');
      rows.push({ plan: i === 0 ? prettyPlan(p.name) : '', sizes: i === 0 ? sizes : '', label: priceLabel(f, r[0], r[1]), value: v });
    });
  });
  if (!rows.length) { // a firm with no price rows in plansDetailed: monthly list prices in plansSummary's Activation Fee field
    (f.plansSummary || []).forEach(function (p) {
      var m = rule(p, 'Activation Fee').match(/monthly\s+([^()]+?)\s*(?:\(|$)/i);
      if (m) rows.push({ plan: planLabel(f, p), sizes: rule(p, 'Account Sizes'), label: 'Monthly (list)', value: m[1].trim() });
    });
  }
  return rows;
}
// The code line every firm section opens with: the confirmed figure with its basis and date, or the code alone
function champLine(f) {
  var code = esc(promoCode(f)), name = esc(shortName(f));
  if (isPending(f)) return 'We don\'t have a PropChamps code at ' + name + ' yet, so the prices below are its list prices. ';
  if (hasFigure(f)) return '<strong>Code ' + code + ' takes ' + esc(figure(f)) + (TAKES_WHAT[f.slug] || '') + '</strong> (' + esc(champBasis(f)) + '). ';
  return '<strong>Use code ' + code + ' at checkout.</strong> ' + (CHAMP_NONE[f.slug] || 'We don\'t publish a figure for it, so check the total at checkout.') + ' ';
}
// Affiliate CTA: deal wording only where a figure is confirmed (owner rule 3); "Visit <firm>" otherwise
function goLabel(f) { return hasFigure(f) ? 'Open ' + esc(shortName(f)) + ' with ' + esc(promoCode(f)) : 'Visit ' + esc(shortName(f)); }
function dealSection(f) {
  var copy = DEAL_COPY[f.slug] || { body: esc(f.summary || ''), fix: '' };
  var chk = firmChecked(f.slug);
  var promo = promoLink(f);
  var rows = priceRows(f);
  var table = rows.length ? '<div class="fd-table-wrap"><table class="fd-table"><thead><tr><th scope="col">Plan</th><th scope="col">Sizes</th><th scope="col">Price</th></tr></thead><tbody>' +
    rows.map(function (r) {
      return '<tr' + (r.plan ? '' : ' class="fd-cont"') + '><th scope="row">' + esc(r.plan) + '</th><td data-label="Sizes">' + esc(r.sizes) + '</td><td data-label="' + escAttr(r.label) + '"><span class="fd-price-label">' + esc(r.label) + '</span>' + esc(r.value) + '</td></tr>';
    }).join('') + '</tbody></table></div>' : '';
  var code = promoCode(f), pending = isPending(f), fig = hasFigure(f), name = esc(shortName(f));
  var offBox = pending ? '<b>No code</b><span>list prices</span>'
    : fig ? '<b>' + esc(figureBig(f)) + '</b><span>off with ' + esc(code) + '</span>'
    : '<b>' + esc(code) + '</b><span>code at checkout</span>';
  var codeCell = pending ? 'None yet' : '<button type="button" class="fd-code js-copy-champ"' + codeAttr(f) + ' aria-label="Copy code ' + escAttr(code) + '">' + esc(code) + '</button>';
  var fix = pending
    ? '<div class="fd-fix"><strong>No code yet.</strong> We don\'t have a PropChamps code at ' + name + ', and we haven\'t tested the codes other sites post for it, so pay the price shown at checkout and compare it with the table above. ' + copy.fix + ' Questions? Email <a href="mailto:hello@propchamps.net">hello@propchamps.net</a>.</div>'
    : AUTO_FILL[f.slug]
    ? '<div class="fd-fix"><strong>Code not working?</strong> Open ' + name + ' through our link: it fills in ' + esc(code) + ' for you. If the code box is empty, type ' + esc(code) + ' in capitals with no spaces, then check the total before you pay. ' + copy.fix + ' Still stuck? Email <a href="mailto:hello@propchamps.net">hello@propchamps.net</a> and we\'ll re-check it.</div>'
    : '<div class="fd-fix"><strong>Code not working?</strong> Open ' + name + ' through our link so the referral is attached, then type ' + esc(code) + ' in capitals with no spaces in the code box and check the total before you pay. ' + copy.fix + ' Still stuck? Email <a href="mailto:hello@propchamps.net">hello@propchamps.net</a> and we\'ll re-check it.</div>';
  var go = pending
    ? '<a class="fd-go" href="' + escAttr(f.affiliateUrl || firmUrl(f.slug)) + '" target="_blank" rel="noopener">Visit ' + name + ' <span aria-hidden="true">→</span></a>'
    : '<a class="fd-go" href="' + escAttr(f.affiliateUrl || firmUrl(f.slug)) + '" target="_blank" rel="sponsored noopener">' + goLabel(f) + ' <span aria-hidden="true">→</span></a>';
  return '<section class="fd' + (isMulti(f) ? ' fd-multi' : '') + '" id="code-' + f.slug + '" aria-labelledby="code-' + f.slug + '-h">' +
    '<div class="fd-head"><div class="fd-logo"><img src="' + smLogo(f) + '" alt="" width="44" height="44" loading="lazy"></div>' +
    '<div class="fd-titles"><h2 id="code-' + f.slug + '-h">' + esc(DEAL_QUERY[f.slug] || f.name + ' promo code') + '</h2><div class="fd-sub">' + (isMulti(f) ? '<span class="fd-asset">Multi-asset</span>' + esc(String(f.type || '').replace(/^multi-asset\s*·\s*/i, '')) : esc(f.type || '')) + '</div></div>' +
    '<div class="fd-off' + (fig ? ' gold' : '') + '">' + offBox + '</div></div>' +
    '<dl class="fd-facts">' +
      '<div><dt>Code</dt><dd>' + codeCell + '</dd></div>' +
      '<div><dt>CHAMP figure</dt><dd>' + (pending ? 'None' : esc(discountLabel(f))) + '</dd></div>' +
      '<div><dt>Last checked</dt><dd><time datetime="' + chk.date + '">' + fmtDate(chk.date) + '</time></dd></div>' +
    '</dl>' +
    '<p class="fd-body">' + champLine(f) + copy.body + '</p>' + table +
    (chk.note ? '<p class="fd-note">' + esc(chk.note) + '</p>' : '') +
    fix +
    '<div class="fd-links">' + go +
      (promo ? '<a class="fd-link" href="' + promo.url + '">' + esc(promo.label) + ' →</a>' : '') +
      '<a class="fd-link" href="' + firmUrl(f.slug) + '">' + esc(f.name) + ' review →</a></div>' +
    // a firm whose terms need a referral label (Vest) gets it in the same line, right under its button
    (pending ? '' : '<p class="fd-disc">' + (refNote(f) ? '<span class="fd-ref">' + esc(refNote(f)) + '</span> ' : '') + COMMISSION + '</p>') +
    '</section>';
}
// One deal card. Byte-identical to the deals.html JS renderer (it re-renders the grid).
function dealCard(f) {
  var pending = isPending(f), fig = hasFigure(f);
  var code = f.promo && f.promo.code || 'CHAMP';
  // no confirmed figure: the big line is the code itself, never a deal
  var offer = pending ? { big: 'List price', rest: '' } : fig ? parseOffer(f) : { big: code, rest: '' };
  var when = fig ? cap1(champVia(f)) : '';
  var tags = (f.tags || f.filters || []).slice(0, 3).map(function (t) { return '<span class="deal-card-tag">' + t.replace(/-/g, ' ') + '</span>'; }).join('');
  var chip = pending ? '<span class="deal-code-chip deal-code-none">NO CODE YET</span>'
    : '<span class="deal-code-chip js-copy-champ"' + (code !== 'CHAMP' ? ' data-code="' + code + '"' : '') + '>' + code + ' · COPY</span>';
  return '<article class="deal-card" data-slug="' + f.slug + '">' +
    '<div class="deal-card-head"><div class="deal-card-logo"><img src="' + f.logo + '" alt="' + f.name + '"></div>' +
    '<div><div class="deal-card-firm">' + f.name + '</div><div class="deal-card-tagline">' + (f.tagline || f.type || '') + '</div></div></div>' +
    // "% OFF"/"$ OFF" offers render gold, exactly like the page JS (/OFF$/i)
    '<div class="deal-card-offer"><span class="accent' + (/OFF$/i.test(offer.big) ? ' gold' : '') + '">' + offer.big + '</span>' +
      (pending ? '' : '<small class="deal-card-ref">' + (fig ? (when || 'With code ' + code) : 'Code only · total shows at checkout') + '</small>') + '</div>' +
    (offer.rest || f.offerSub ? '<div class="deal-card-offersub">' + (offer.rest || f.offerSub || '') + '</div>' : '') +
    (tags ? '<div class="deal-card-tags">' + tags + '</div>' : '') +
    '<div class="deal-card-foot">' + chip +
    '<span class="deal-view-hint">View accounts &amp; rules</span></div>' +
    '</article>';
}
// FAQ on /deals (visible + FAQPage, same text)
function dealsFaq() {
  var figs = LIVE.filter(hasFigure).sort(function (a, b) { return figureRank(b) - figureRank(a); });
  var has = function (slug) { return NOFIG.some(function (f) { return f.slug === slug; }); };
  var items = [];
  if (figs.length) items.push({ q: 'Which firms have a published CHAMP discount?', a: 'As of ' + fmtDate(DATA_DATE) + ': ' + figs.map(function (f) { return esc(f.name) + (isMulti(f) ? ' (multi-asset, not futures)' : '') + ', ' + esc(figure(f)) + (TAKES_WHAT[f.slug] || '') + (champVia(f) ? ' (' + esc(champVia(f)) + ')' : ''); }).join('; ') + '. Each firm\'s section above says how and when its figure was checked.' + (NOFIG.length ? ' At ' + noFigNames() + ' we don\'t publish a figure, so we show the code without one.' : '') });
  items.push({ q: 'Does code CHAMP cover resets and activation fees?', a: 'Not at every firm. Per Apex\'s help center, its coupon codes don\'t cover resets or PA activation fees. Lucid\'s resets aren\'t coupon-discounted, and Tradeify\'s help center says promo codes don\'t apply to resets. Alpha never discounts add-ons, and we haven\'t confirmed whether CHAMP covers its resets or monthly renewals. At Take Profit Trader we haven\'t confirmed whether CHAMP touches the $130 PRO activation fee. Alpha, MFF, Tradeify, FundedNext and Vest Capital charge no activation fee, and Lucid charges none on Pro, Flex and Daily.' });
  if (NOFIG.length) {
    var seen = NOFIG.filter(function (f) { return f.slug === 'my-funded-futures' || f.slug === 'top-one-futures'; });
    var seenLinks = seen.map(function (f) { var l = promoLink(f); return l ? '<a href="' + l.url + '">' + esc(shortName(f)) + '</a>' : esc(shortName(f)); });
    items.push({ q: 'Why don\'t some firms show a figure?', a: 'We publish a CHAMP figure only once we\'ve seen it at checkout, in the firm\'s own checkout preview or in its own price list, and we date it. At ' + noFigNames() + ' we don\'t publish one, so we list the code without a number: enter CHAMP at checkout and the total shows there before you pay.' +
      // per firm: what its own checkout showed for CHAMP on our last check (no figure, no code names)
      (seen.length ? seen.map(function (f) {
        return f.slug === 'top-one-futures'
          ? ' At ' + esc(shortName(f)) + ', its checkout preview priced CHAMP the same as Top One\'s own holiday sale (through Dec 31, 2026) on Dec 29, 2026; some of its other promotions previewed lower prices on some plans.'
          : ' At ' + esc(shortName(f)) + ', CHAMP priced the same as MFF\'s own public offers on our last check (Dec 29, 2026), and those change often.';
      }).join('') + ' The ' + joinList(seenLinks) + ' promo-code page' + (seen.length === 1 ? ' gives' : 's give') + ' the dated details.' : '') +
      (has('fundednext') ? ' For FundedNext, its help center tells partners that a partner code like CHAMP &ldquo;matches the best available official FundedNext discount.&rdquo;' : '') });
  }
  items.push({ q: 'Does PropChamps earn money from code CHAMP?', a: 'Yes. ' + COMMISSION + ' CHAMP is The Trading Champ\'s code. The commission never changes our rankings; <a href="/methodology#disclosure">how we make money</a> explains the arrangement.' });
  return items;
}
// /deals meta description: every confirmed figure, then the code-only firms, within 155 characters
function dealsDesc() {
  var figs = LIVE.filter(hasFigure).sort(function (a, b) { return figureRank(b) - figureRank(a); });
  var nm = function (f) { return (isMulti(f) ? 'multi-asset ' : '') + shortName(f).replace(/^Lucid Trading$/, 'Lucid').replace(/^Alpha Futures$/, 'Alpha').replace(/^Vest Capital$/, 'Vest'); };
  var parts = figs.map(function (f, i) { return nm(f) + ' ' + (i === 0 || discountUsd(f) ? figure(f) : figureBig(f)); });
  var rest = NOFIG.map(function (f) { return f.slug === 'my-funded-futures' ? 'MFF' : shortName(f); });
  var tries = [
    'Code CHAMP: ' + parts.join(', ') + (rest.length ? ', plus ' + joinList(rest) : '') + '. Checked ' + fmtDate(DATA_DATE).replace(/, \d{4}$/, '') + '.',
    'Code CHAMP: ' + parts.join(', ') + (rest.length ? ', plus ' + joinList(rest) : '') + '.',
    'Code CHAMP: ' + parts.join(', ') + '. Checked ' + fmtDate(DATA_DATE).replace(/, \d{4}$/, '') + '.'
  ];
  for (var i = 0; i < tries.length; i++) if (tries[i].length <= 155) return tries[i];
  console.warn('  ! /deals description over 155 chars'); return tries[tries.length - 1].slice(0, 155);
}
function buildDeals() {
  var file = path.join(ROOT, 'deals.html'); var before = read('deals.html'); var html = before;
  html = injectInner(html, 'dealsGrid', LIVE.map(dealCard).join(''));

  // Per-firm sections: largest confirmed figure first (percentages, then dollar amounts), code-only firms after,
  // firms with no code yet last
  var order = LIVE.slice().sort(function (a, b) { return isPending(a) - isPending(b) || figureRank(b) - figureRank(a) || shortName(a).localeCompare(shortName(b)); });
  var jump = '<nav class="fd-jump" aria-label="Jump to a firm">' + order.map(function (f) {
    return '<a href="#code-' + f.slug + '"><img src="' + smLogo(f) + '" alt="" width="22" height="22" loading="lazy">' + esc(shortName(f)) + '<span>' + (isPending(f) ? 'no code yet' : hasFigure(f) ? esc(figureBig(f)) : 'code ' + esc(promoCode(f))) + '</span></a>';
  }).join('') + '</nav>';
  html = injectInner(html, 'dealsByFirm', jump + order.map(dealSection).join(''));
  html = injectInner(html, 'dealsByFirmH2', 'Code CHAMP at each firm.');
  html = injectInner(html, 'dealsByFirmRef', NOFIG.length ? ' (we don\'t publish one for ' + noFigNames() + ')' : '');
  html = injectInner(html, 'dealsByFirmOrder', 'Largest figure first' + (NOFIG.length ? ' · code-only firms last' : ''));
  html = injectInner(html, 'dealsAllJump', 'All codes at a glance');
  html = injectInner(html, 'dealsAllEyebrow', 'All codes at a glance');
  var coded = LIVE.filter(function (f) { return !isPending(f); });
  var codes = coded.map(promoCode).filter(function (c, i, a) { return a.indexOf(c) === i; });
  html = injectInner(html, 'dealsCodeLine', (codes.length === 1 ? 'One code, ' + esc(codes[0]) + ', is set up at ' : 'Our codes are set up at ') +
    (PENDING.length ? coded.length + ' of the ' + LIVE.length + ' firms we cover; we don\'t have one at ' + joinList(PENDING.map(function (f) { return esc(shortName(f)); })) + ' yet.' : 'every firm we cover.'));
  html = injectInner(html, 'dealsCount', String(coded.length));
  html = injectInner(html, 'dealsShown', String(LIVE.length));
  html = injectInner(html, 'dealsChecked', fmtDate(DATA_DATE).replace(/, \d{4}$/, ''));

  // Featured Apex card points, from the Apex plan data. Apex's PA activation fee differs by evaluation type
  // ($79 Intraday / $99 EOD at every size from Dec 21 to 27, 2026) and changes with its sales, so each type's fee is
  // read from its own row.
  var apex = FIRMS['apex-trader'];
  if (apex) {
    var pd = function (name) { return (apex.plansDetailed || []).find(function (p) { return new RegExp(name, 'i').test(p.name); }); };
    var get = function (p, re) { var r = p && (p.rules || []).find(function (x) { return re.test(x[0]); }); return r ? String(r[1]) : ''; };
    var at = function (s, i) { return String(s).split(/\s*\/\s*/)[i] || ''; };
    var intra = pd('intraday'), eod = pd('eod');
    var sizes = get(intra, /^account sizes$/i).split(/\s*\/\s*/); var i50 = sizes.indexOf('50K');
    var dated = (get(intra, /^prices dated$/i).match(/[A-Z][a-z]{2} \d{1,2}(?:-\d{1,2})?, 20\d\d/) || [])[0] || '';
    var tvo = at(get(intra, /^eval price on tradovate/i), i50);
    var pts = [];
    if (i50 > -1) pts.push('50K list price' + (dated ? ' between Apex\'s sales (' + dated + ')' : '') + ': ' + at(get(intra, /^eval price/i), i50) + ' Intraday Trail' + (tvo && tvo !== at(get(intra, /^eval price/i), i50) ? ' (' + tvo + ' on Tradovate)' : '') + ' or ' + at(get(eod, /^eval price/i), i50) + ' EOD Trail (Standard builds); ' + at(get(intra, /no-activation/i), i50) + ' / ' + at(get(eod, /no-activation/i), i50) + ' for the No-Activation-Fee builds.' + (hasFigure(apex) ? ' CHAMP takes ' + figure(apex) + ' the evaluation at checkout.' : ''));
    if (apex.rules && apex.rules[1]) pts.push(apex.rules[1].replace(/,\s*/g, ', ') + '.');
    // "$79 one-time at every size from Dec 21 to 27, 2026; …during its sale"
    var feeOf = function (p) { var m = get(p, /^pa activation fee/i).match(/^(\$\d[\d,]*) one-time at every size from ([A-Z][a-z]{2} \d{1,2} to \d{1,2}, 20\d\d)/); return m ? { fee: m[1], when: m[2] } : null; };
    var fi = feeOf(intra), fe = feeOf(eod);
    if (fi && fe) pts.push('Standard builds add a one-time PA activation fee when you pass: ' + (fi.fee === fe.fee ? fi.fee + ' on both types' : fi.fee + ' on Intraday Trail and ' + fe.fee + ' on EOD Trail') + ' at every size from ' + fi.when + (fe.when !== fi.when ? ' (EOD: ' + fe.when + ')' : '') + '. The fee changes with Apex\'s sale calendar, and coupon codes don\'t cover it.');
    else console.warn('  ! Apex PA activation fee rows aren\'t in the "$N one-time at every size from <Mon> <d> to <d>, <yyyy>" form; featured fee point skipped');
    if (i50 > -1) pts.push('Daily loss limit on 50K: ' + at(get(eod, /^daily loss limit$/i), i50) + ' on EOD Trail and ' + get(intra, /^daily loss limit$/i).toLowerCase() + ' on Intraday Trail during the evaluation; funded PAs on both use a tiered, soft limit.');
    pts.push('Funded: ' + (get(eod, /^payout split$/i).split(/\s*[—(]/)[0].trim() || '100%') + ' payouts ' + get(eod, /^payout frequency$/i).replace(/^after/i, 'after') + '.');
    html = injectInner(html, 'dealsFeatured', pts.map(function (t) { return '<li class="featured-point">' + esc(t) + '</li>'; }).join(''));
  }

  var maxOff = Math.max.apply(null, LIVE.map(discountPct));
  html = injectInner(html, 'dealsMax', maxOff + '%');
  var title = 'Futures Prop Firm Promo Codes (' + PROMO_MONTH + '): Up to ' + maxOff + '% Off';
  if (title.length > 60) console.warn('  ! /deals title ' + title.length + ' chars (limit 60)');
  var desc = dealsDesc();
  html = setHead(html, { title: title, desc: desc });
  var faqs = dealsFaq();
  html = injectInner(html, 'dealsFaq', faqHtml(faqs));
  var listed = order.filter(function (f) { return !isPending(f); });
  html = setLd(html, 'ldDeals', { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': SITE + '/deals#webpage', 'name': title, 'url': SITE + '/deals', 'description': desc, 'dateModified': DATA_DATE, 'isPartOf': { '@type': 'WebSite', 'name': 'PropChamps', 'url': SITE + '/' } },
    // a list that includes a multi-asset firm isn't a futures list
    { '@type': 'ItemList', 'name': listed.some(isMulti) ? 'Prop firm promo codes' : 'Futures prop firm promo codes', 'itemListElement': listed.map(function (f, i) { return { '@type': 'ListItem', 'position': i + 1, 'name': DEAL_QUERY[f.slug] || f.name, 'url': SITE + '/deals#code-' + f.slug }; }) },
    crumbs('Deals', '/deals'),
    faqLd(SITE + '/deals#faq', faqs)
  ] });
  return writeChanged(file, before, html, 'deals.html (' + LIVE.length + ' deal cards + firm sections)');
}

// ============================ /payouts ============================
// "Read on its site Dec 29, 2026" for a payout-total status
function totalRead(st) { return st.checked ? fmtDate(st.checked) : ''; }
function buildPayouts() {
  var file = path.join(ROOT, 'payouts.html'); var before = read('payouts.html'); var html = before;
  var FLAGS = { US: '🇺🇸', GB: '🇬🇧', CA: '🇨🇦', AE: '🇦🇪' };
  var firms = LIVE.slice();
  firms.forEach(function (f) { var st = totalStatus(f.slug); f._tot = st.kind === 'none' ? -2 : st.kind === 'review' ? -1 : parseAmount(f.payoutTotal); f._t = parseTimeMinutes(f.payoutMedianTime); });
  firms.sort(function (a, b) { return b._tot - a._tot; });
  var published = firms.filter(function (f) { return totalStatus(f.slug).kind === 'published'; });
  var top = published[0];
  var stated = firms.filter(function (f) { return STATED_TIME[f.slug]; });
  var statedNames = joinList(stated.map(function (f) { return esc(shortName(f)); }));

  // --- stats strip ---
  // Daily-payout counts are futures-only (the FAQ below uses the same numbers); a multi-asset firm is noted apart
  var daily = dailyPlans();
  var dailyFut = daily.filter(function (d) { return !isMulti(d.f); });
  var futPlans = FUTURES.reduce(function (s, f) { return s + (f.plansSummary || []).length; }, 0);
  var dailyFirms = {}; dailyFut.forEach(function (d) { dailyFirms[d.f.slug] = 1; });
  var multiDaily = MULTI.filter(function (f) { return daily.some(function (d) { return d.f === f; }); });
  var splitMax = 0, splitMaxFirm = null;
  LIVE.forEach(function (f) { (f.plansSummary || []).forEach(function (p) { splitPcts(rule(p, 'Payout Split')).forEach(function (n) { if (n > splitMax) { splitMax = n; splitMaxFirm = f; } }); }); });
  // fastest payout time a futures firm states itself (our estimates don't compete with firm statements). A marketing
  // average (Top One's homepage "< 12 Hour average") isn't the same measure as a processing-time statement, and
  // FundedNext publishes a 4-hour average of its own, so averages stay out of this card.
  var statedFut = stated.filter(function (f) { return !isMulti(f) && f._t < 9999 && !/average/i.test(STATED_TIME[f.slug]); });
  var fastest = statedFut.reduce(function (min, f) { return !min || f._t < min._t ? f : min; }, null);
  var stats = [
    ['Biggest published total', esc(top.payoutTotal), esc(top.name) + ' · of the ' + LIVE.length + ' firms we track · read ' + esc(fmtDate(totalStatus(top.slug).checked).replace(/, \d{4}$/, '')) + (totalStatus(top.slug).archived ? ' on an archived copy' : ''), true],
    ['Futures plans with daily payouts', dailyFut.length + '<small> of ' + futPlans + '</small>', 'Across ' + Object.keys(dailyFirms).length + ' of ' + FUTURES.length + ' futures firms' + (multiDaily.length ? ' · ' + esc(multiDaily.map(shortName).join(', ')) + ': payouts any time' : ''), false],
    ['Highest payout split', splitMax + '%', esc(splitMaxFirm ? splitMaxFirm.name : '') + (splitMax === 100 ? ' (no split)' : ''), false],
    fastest ? ['Fastest stated payout time', esc(fastest.payoutMedianTime), esc(fastest.name) + ' · <span class="est-tag">' + esc(STATED_TIME[fastest.slug]) + '</span>', false] : null
  ].filter(Boolean);
  html = injectInner(html, 'payoutsStats', stats.map(function (s) {
    return '<div class="stat-card"><div class="stat-card-label">' + s[0] + '</div><div class="stat-card-value' + (s[3] ? ' lime' : '') + '">' + s[1] + '</div><div class="stat-card-sub">' + s[2] + '</div></div>';
  }).join(''));
  html = injectInner(html, 'payoutsUpdated', '<time datetime="' + DATA_DATE + '">' + fmtDate(DATA_DATE) + '</time>');

  // --- rules + published totals table ---
  function totalCell(f) {
    var st = totalStatus(f.slug);
    if (st.kind === 'review') return '<div class="p-value p-muted">Under review</div><div class="p-badge p-badge-warn">Not ranked · see note</div>';
    if (st.kind === 'none') return '<div class="p-value p-muted">Not published</div><div class="p-badge p-badge-none">No firm total</div>';
    if (st.kind === 'notfound') return '<div class="p-value">' + esc(f.payoutTotal || '—') + '</div><div class="p-badge p-badge-warn">Reported · not on its site ' + fmtDate(st.checked).replace(/, \d{4}$/, '') + '</div>';
    if (st.kind === 'unconfirmed') return '<div class="p-value">' + esc(f.payoutTotal || '—') + '</div><div class="p-badge p-badge-warn">Reported · not re-checked</div>';
    return '<div class="p-value lime">' + esc(f.payoutTotal || '—') + (st.allPrograms ? '<sup class="p-fn">*</sup>' : '') + (st.archived ? '<sup class="p-fn">†</sup>' : '') + '</div><div class="p-badge">Firm-published · ' + fmtDate(st.checked).replace(/, \d{4}$/, '') + '</div>';
  }
  var rows = firms.map(function (f) {
    var flag = FLAGS[f.country] || '';
    var link = payoutRulesLink(f);
    var cad = (f.plansSummary || []).map(function (p) { return '<li><b>' + esc(planLabel(f, p)) + '</b><span>' + esc(rule(p, 'Payout Frequency') || '—') + '</span></li>'; }).join('');
    return '<tr data-href="' + firmUrl(f.slug) + '">' +
      '<td class="col-firm"><div class="p-firm"><div class="p-firm-logo"><img src="' + f.logo + '" alt="' + escAttr(f.name) + '"></div>' +
      '<div><a class="p-firm-name" href="' + firmUrl(f.slug) + '">' + esc(f.name) + (flag ? '<span class="p-firm-flag">' + flag + '</span>' : '') + '</a>' +
      '<div class="p-firm-type">' + esc(f.type || '') + '</div></div></div></td>' +
      '<td class="col-total">' + totalCell(f) + '</td>' +
      '<td class="col-cadence"><ul class="p-cadence">' + cad + '</ul></td>' +
      // multi-asset: one line per split group ("95% Instant" / "80% 1-Step"), kept on phones (.p-split-plans),
      // with non-breaking hyphens so "1-Step" never splits at its hyphen
      '<td class="col-split"><div class="p-value">' + firmSplitRange(f) + '</div>' + (isMulti(f)
        ? '<div class="p-value-sub p-split-plans">' + splitByPlan(f).split(' · ').map(function (g) { return '<span>' + esc(g).replace(/(\d)-(Step)\b/g, '$1&#8209;$2') + '</span>'; }).join('') + '</div>'
        : '<div class="p-value-sub">To the trader</div>') + '</td>' +
      '<td class="col-rules"><a class="p-rules-link" href="' + link.url + '">' + esc(link.label) + ' <span aria-hidden="true">→</span></a></td></tr>';
  }).join('');
  html = injectInner(html, 'payoutsTableBody', rows);

  // footnotes under the table, from TOTAL_STATUS
  var fn = [];
  published.filter(function (f) { return totalStatus(f.slug).allPrograms; }).forEach(function (f) { fn.push('<b>*</b> ' + esc(f.name) + '\'s total covers all of its programs, not just futures.'); });
  published.filter(function (f) { return totalStatus(f.slug).archived; }).forEach(function (f) { fn.push('<b>†</b> ' + esc(f.name) + '\'s site was down for maintenance during our ' + fmtDate(totalStatus(f.slug).checked) + ' check, so we read its counter on an archived copy of its homepage captured that morning.'); });
  firms.forEach(function (f) {
    var st = totalStatus(f.slug);
    if (st.kind === 'notfound') fn.push(esc(f.name) + '\'s ' + esc(f.payoutTotal) + ' is an older report: we couldn\'t find a payout total on its own site at our ' + fmtDate(st.checked) + ' check, so it isn\'t marked firm-published.');
    if (st.kind === 'unconfirmed') fn.push(esc(f.name) + '\'s figure hasn\'t been re-read on its site since we added it.');
    if (st.kind === 'review') fn.push(esc(f.name) + '\'s total is under review' + (st.claim ? ': its homepage says &ldquo;' + esc(st.claim) + '&rdquo; (read ' + fmtDate(st.checked) + '), which the firm doesn\'t present as a payout total, so we don\'t rank it next to the totals above.' : ', so we don\'t show it.'));
    if (st.kind === 'none') fn.push(esc(f.name) + (isMulti(f) ? ', the one multi-asset firm here (USDC perpetuals, not CME futures),' : '') + ' publishes no total.');
  });
  fn.push('Splits are the trader\'s share across the firm\'s plans.');
  html = injectInner(html, 'payoutsFootnotes', fn.join(' '));

  // --- estimates table ---
  var minTime = Math.min.apply(null, firms.map(function (f) { return f._t; }));
  var maxTime = Math.max.apply(null, firms.filter(function (f) { return f._t < 9999; }).map(function (f) { return f._t; }));
  function timeBarPct(t) { if (t >= 9999) return 0; if (maxTime === minTime) return 50; return Math.max(8, Math.round(100 * (1 - (t - minTime) / (maxTime - minTime)))); }
  function timeBarClass(t) { var oneDay = 60 * 24; if (t <= 6 * 60) return 'time-fill-fast'; if (t <= oneDay) return 'time-fill-medium'; if (t <= 3 * oneDay) return 'time-fill-slow'; return 'time-fill-slowest'; }
  // A firm whose total is under review keeps its count / average / largest estimates out of the table too: they
  // were worked out from the same out-of-date total (Lucid's: 800+ payouts next to a $1B+ homepage claim).
  var est = firms.map(function (f) {
    var review = totalStatus(f.slug).kind === 'review';
    var has = function (x) { return x && x !== '—'; };
    var v = function (x) { return has(x) ? esc(x) : '<span class="p-muted">Not estimated</span>'; };
    var sub = function (x) { return has(x) ? '<div class="p-value-sub">est.</div>' : ''; };
    var ev = function (x) { return review ? '<span class="p-muted">Under review</span>' : v(x); };
    var es = function (x) { return review ? '' : sub(x); };
    var timeTag = STATED_TIME[f.slug] ? esc(STATED_TIME[f.slug]) : 'est.';
    return '<tr data-href="' + firmUrl(f.slug) + '">' +
      '<td class="col-firm"><div class="p-firm"><div class="p-firm-logo"><img src="' + f.logo + '" alt="' + escAttr(f.name) + '"></div><div><a class="p-firm-name" href="' + firmUrl(f.slug) + '">' + esc(f.name) + '</a></div></div></td>' +
      '<td class="col-count"><div class="p-value">' + ev(f.payoutCount) + '</div>' + es(f.payoutCount) + '</td>' +
      '<td class="col-avg"><div class="p-value">' + ev(f.payoutAvg) + '</div>' + es(f.payoutAvg) + '</td>' +
      '<td class="col-largest"><div class="p-value">' + ev(f.payoutLargest) + '</div>' + es(f.payoutLargest) + '</td>' +
      // a firm-stated time isn't our estimate: its phone card gets its own label (payouts.html CSS)
      '<td class="col-time"' + (STATED_TIME[f.slug] ? ' data-label="Stated payout time"' : '') + '><div class="time-bar"><div class="time-bar-label"><span>' + v(f.payoutMedianTime) + '</span><em>' + timeTag + '</em></div>' +
      '<div class="time-bar-rail"><div class="time-bar-fill ' + timeBarClass(f._t) + '" style="width:' + timeBarPct(f._t) + '%"></div></div>' +
      '<div class="time-bar-scale"><span>Fast</span><span>Slow</span></div></div></td></tr>';
  }).join('');
  html = injectInner(html, 'payoutsEstBody', est);

  // --- "Which prop firm pays the most?" ---
  // every "most" claim is scoped to the firms we track, with the date each total was read
  var sameDate = published.every(function (f) { return totalStatus(f.slug).checked === totalStatus(top.slug).checked; });
  var rest = published.slice(1).map(function (f) { var st = totalStatus(f.slug); return esc(f.name) + ' (' + esc(f.payoutTotal) + (st.allPrograms ? ', across all of ' + esc(shortName(f)) + '\'s programs, not just futures' : '') + (sameDate ? '' : ', read ' + totalRead(st)) + ')'; });
  var notfound = firms.filter(function (f) { return totalStatus(f.slug).kind === 'notfound'; });
  var unconf = firms.filter(function (f) { return totalStatus(f.slug).kind === 'unconfirmed'; });
  var review = firms.filter(function (f) { return totalStatus(f.slug).kind === 'review'; });
  var noTotal = firms.filter(function (f) { return totalStatus(f.slug).kind === 'none'; });
  // Group plans by the split of their first funded stage (TPT: PRO 80/20; its live PRO+ pays 90/10)
  // A plan whose split is the trader's choice at purchase (Tradeify's Miami Plan V3: 70%, 80% or 90%) is named apart
  var splitGroups = {}, chosen = []; LIVE.forEach(function (f) { (f.plansSummary || []).forEach(function (p) { var raw = rule(p, 'Payout Split'), n = splitPcts(raw)[0]; if (/chosen at purchase|your choice/i.test(raw)) { chosen.push({ name: shortName(f) + ' ' + planLabel(f, p), pcts: splitPcts(raw) }); return; } if (n) (splitGroups[n] = splitGroups[n] || []).push(shortName(f) + ' ' + planLabel(f, p)); }); });
  var pcts = Object.keys(splitGroups).map(Number).sort(function (a, b) { return b - a; });
  var common = pcts.slice().sort(function (a, b) { return splitGroups[b].length - splitGroups[a].length; })[0];
  var splitText = pcts.filter(function (n) { return n !== common; }).map(function (n) { return n + '% on ' + joinList(splitGroups[n].map(esc)); });
  var archived = published.filter(function (f) { return totalStatus(f.slug).archived; });
  var mostAnswer = 'Of the ' + LIVE.length + ' firms we track, by the payout totals the firms publish themselves, <strong>' + esc(top.name) + '</strong> has paid out the most: ' + esc(top.payoutTotal) + (sameDate ? '' : ' (read ' + totalRead(totalStatus(top.slug)) + ')') + '. ' +
    (rest.length ? 'Next come ' + joinList(rest) + '. ' : '') +
    (sameDate ? 'We read each of these on the firm\'s own site on ' + totalRead(totalStatus(top.slug)) + (archived.length ? ' (' + joinList(archived.map(function (f) { return esc(shortName(f)) + '\'s'; })) + ' on an archived copy of its homepage, because its site was down for maintenance during our check)' : '') + '. ' : '') +
    (notfound.length ? joinList(notfound.map(function (f) { return esc(f.name) + '\'s ' + esc(f.payoutTotal); })) + (notfound.length === 1 ? ' is an older report we couldn\'t find on its site at that check. ' : ' are older reports we couldn\'t find on the firms\' sites at that check. ') : '') +
    (unconf.length ? joinList(unconf.map(function (f) { return esc(f.name); })) + ' report' + (unconf.length === 1 ? 's ' : ' ') + joinList(unconf.map(function (f) { return esc(f.payoutTotal); })) + ', which we haven\'t re-checked yet. ' : '') +
    review.map(function (f) { var st = totalStatus(f.slug); return st.claim ? esc(f.name) + '\'s homepage says &ldquo;' + esc(st.claim) + '&rdquo; (read ' + totalRead(st) + '), a bigger number, but the firm doesn\'t present it as a payout total, so we keep its total under review and don\'t rank it. ' : esc(f.name) + '\'s total is under review. '; }).join('') +
    (noTotal.length ? joinList(noTotal.map(function (f) { return esc(f.name); })) + (noTotal.length === 1 ? ' doesn\'t' : ' don\'t') + ' publish a payout total. ' : '') +
    'We don\'t track every prop firm, so a firm outside this list may have paid more.';
  // one group per split, separated by semicolons so the firm lists inside each group stay readable
  var splitAnswer = 'Per payout, the split decides how much of each withdrawal you keep. ' + splitGroups[common].length + ' of the ' + PLAN_COUNT + ' plans we track pay the trader ' + common + '%. The exceptions: ' + splitText.join('; ') + '.' +
    chosen.map(function (c) { return ' On ' + esc(c.name) + ' you choose ' + joinList(c.pcts.map(function (n) { return n + '%'; })).replace(/ and /, ' or ') + ' at purchase.'; }).join('');
  html = injectInner(html, 'payoutsMost', '<p>' + mostAnswer + '</p><p>' + splitAnswer + '</p>');

  // --- FAQ + JSON-LD ---
  var dailyNames = dailyFut.map(function (d) { return esc(shortName(d.f) + ' ' + planLabel(d.f, d.p)); });
  var allStated = stated.length === firms.length;
  var statedNote = allStated ? '; payout times are each firm\'s own stated figure, which we mark firm-stated' : stated.length ? '; payout times are our estimates too, except where a firm states its own (' + statedNames + '), which we mark firm-stated' : '';
  var faqs = [
    { q: 'Which prop firm pays out the most?', a: mostAnswer + ' A big total mostly reflects a firm\'s size and age, so read it next to the payout rules, not instead of them.' },
    { q: 'Can you trust prop firm payout claims?', a: 'Treat them as the firm\'s own claim. The totals marked firm-published are each firm\'s own figure, recorded with the date we read it on its site; we can\'t audit them. Payout counts, averages and largest payouts are PropChamps estimates, because firms don\'t publish those numbers' + statedNote + '. <a href="/methodology#estimates">How we label every number</a> is on our methodology page' + (exists('/blog/do-prop-firms-actually-pay') ? ', <a href="/blog/do-prop-firms-actually-pay">do prop firms actually pay</a> covers how payouts get denied,' : '') + ' and <a href="/blog/are-futures-prop-firms-worth-it">are futures prop firms legit</a> covers the bigger question.' },
    { q: 'How often can you request a payout from a futures prop firm?', a: 'It depends on the plan more than the firm. ' + dailyFut.length + ' of the ' + futPlans + ' futures plans we track allow daily requests: ' + joinList(dailyNames) + '. Others run on a cycle: every 3 days (FundedNext Rapid Pro and Tradeify\'s Growth Gauntlet), after 5 qualifying days (Apex, up to weekly), up to 4 times a month (Alpha\'s Zero, Standard, Advanced and Direct) or every 14 calendar days (MFF Pro). The cadence column above lists every plan.' +
      MULTI.map(function (f) { return PAYOUT_NOTE[f.slug] ? ' ' + PAYOUT_NOTE[f.slug] : ''; }).join('') }
  ];
  html = injectInner(html, 'payoutsFaq', faqHtml(faqs));
  // meta description: the published totals, biggest first, within 155 characters
  var nm = function (f) { return f.slug === 'my-funded-futures' ? 'MFF' : f.slug === 'alpha-futures' ? 'Alpha' : f.slug === 'top-one-futures' ? 'Top One' : shortName(f); };
  var tot = function (list) { return list.map(function (f) { return nm(f) + ' ' + f.payoutTotal + (totalStatus(f.slug).allPrograms ? ' (all programs)' : ''); }).join(', '); };
  var readOn = fmtDate(totalStatus(top.slug).checked);
  var descTries = [];
  for (var k = published.length; k >= 3; k--) {
    descTries.push('Payout totals each firm publishes, read ' + readOn + ': ' + tot(published.slice(0, k)) + '. Plus payout cadence and split.');
    descTries.push('Payout totals each firm publishes, read ' + readOn + ': ' + tot(published.slice(0, k)) + '.');
  }
  var desc = descTries.filter(function (d) { return d.length <= 155; })[0] || descTries[descTries.length - 1];
  if (desc.length > 155) console.warn('  ! /payouts description over 155 chars');
  html = setHead(html, { desc: desc });
  html = setLd(html, 'ldPayouts', { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', '@id': SITE + '/payouts#webpage', 'name': decode((html.match(/<title>([^<]*)<\/title>/) || [])[1] || ''), 'url': SITE + '/payouts', 'description': desc, 'dateModified': DATA_DATE, 'isPartOf': { '@type': 'WebSite', 'name': 'PropChamps', 'url': SITE + '/' } },
    { '@type': 'Dataset', 'name': 'Futures prop firm payout tracker', 'description': 'Firm-published payout totals, payout cadence by plan and payout split for ' + firmMix('prop firm', 'prop firms').replace(/ prop firm(s?)$/, ' firm$1') + ', plus PropChamps estimates (clearly labelled) of payout counts, averages and largest payouts, and payout times (firm-stated where the firm publishes one).', 'url': SITE + '/payouts', 'dateModified': DATA_DATE, 'creator': { '@type': 'Organization', 'name': 'PropChamps', 'url': SITE }, 'isAccessibleForFree': true, 'measurementTechnique': 'Totals are each firm\'s own published figure, dated when read on its site (' + [notfound.length ? (notfound.length === 1 ? 'one older reported total wasn\'t found on the firm\'s site and is marked' : notfound.length + ' older reported totals weren\'t found on the firms\' sites and are marked') : '', unconf.length ? (unconf.length === 1 ? 'one total is' : unconf.length + ' totals are') + ' marked not re-checked' : '', review.length ? (review.length === 1 ? 'one is' : review.length + ' are') + ' withheld while under review' : '', noTotal.length ? (noTotal.length === 1 ? 'one firm publishes' : noTotal.length + ' firms publish') + ' none' : '', archived.length ? (archived.length === 1 ? 'one was read on an archived copy of the firm\'s homepage while its site was down' : archived.length + ' were read on archived copies of the firms\' homepages while their sites were down') : ''].filter(Boolean).join(', ') + '); cadence and split come from each firm\'s help center or site; counts, averages and largest payouts are PropChamps estimates; ' + (allStated ? 'payout times are each firm\'s own stated time.' : 'payout times are PropChamps estimates except ' + stated.length + ' that are the firm\'s own stated time.') },
    crumbs('Payouts', '/payouts'),
    faqLd(SITE + '/payouts#faq', faqs)
  ] });

  var links = onDisk([
    ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work', 'Splits, minimum days, caps and the request process, firm by firm.'],
    ['/best/best-prop-firms-fast-payouts', 'Fastest payout prop firms', 'Ranked on payout access and speed, with every daily-payout plan.'],
    ['/blog/do-prop-firms-actually-pay', 'Do prop firms actually pay?', 'Why payouts get denied, and how to avoid it.'],
    ['/blog/prop-firm-payout-caps', 'Payout caps at every firm', 'The most you can withdraw per request, plan by plan.']
  ]).concat(firms.map(function (f) { var l = payoutRulesLink(f); return /payout-rules/.test(l.url) ? [l.url, l.label, 'Caps, minimums and timing for every ' + shortName(f) + ' plan.'] : null; }).filter(Boolean));
  html = injectInner(html, 'payoutsLinks', links.map(function (l) { return '<a class="pl-card" href="' + l[0] + '"><b>' + esc(l[1]) + '</b><span>' + esc(l[2]) + '</span><i aria-hidden="true">→</i></a>'; }).join(''));
  // "Apex, Alpha, Tradeify, FundedNext and Vest Capital": firms whose payout time is their own statement (methodology note)
  html = injectInner(html, 'payoutsStated', allStated ? 'Payout times are each firm\'s own stated figure, marked firm-stated.' : 'Payout times are estimates too, except the ones ' + statedNames + ' state themselves, which are marked firm-stated.');
  return writeChanged(file, before, html, 'payouts.html (' + firms.length + ' rows)');
}

// ============================ /audit-log ============================
// entryHtml/entryId/dateParts/relTime/catLabel must stay byte-identical to the page JS.
function slugify(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
function entryId(e) { return 'chg-' + e.date + '-' + e.firm + '-' + slugify(e.headline).slice(0, 32).replace(/-+$/, ''); }
function relTime(isoS) { var d = new Date(isoS); var diff = (Date.now() - d.getTime()) / 86400000; if (diff < 1) return 'Today'; if (diff < 2) return 'Yesterday'; if (diff < 7) return Math.floor(diff) + 'd ago'; if (diff < 30) return Math.floor(diff / 7) + 'w ago'; if (diff < 365) return Math.floor(diff / 30) + 'mo ago'; return Math.floor(diff / 365) + 'y ago'; }
function dateParts(isoS) { var d = new Date(isoS + 'T12:00:00'); return { day: String(d.getDate()).padStart(2, '0'), month: d.toLocaleString('en-US', { month: 'short' }).toUpperCase(), year: d.getFullYear() }; }
function fmtShort(isoS) { return new Date(isoS + 'T12:00:00').toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
function catLabel(c) { return { rule: 'Rule change', payout: 'Payout', promo: 'Promo', feature: 'New feature', platform: 'Platform', 'account-size': 'Account size' }[c] || c; }
function entryHtml(e) {
  var dp = dateParts(e.date);
  var wasCell = e.was ? '<div class="al-diff-cell was"><div class="al-diff-label">Was</div><div class="al-diff-text">' + e.was + '</div></div>' : '';
  var isCell = '<div class="al-diff-cell is"><div class="al-diff-label">' + (e.superseded ? 'Logged as' : 'Now') + '</div><div class="al-diff-text">' + e.is + '</div></div>';
  var diffBlock = e.was ? '<div class="al-diff">' + wasCell + isCell + '</div>' : '<div class="al-diff" style="grid-template-columns:1fr">' + isCell + '</div>';
  var note = e.note ? '<p class="al-note">' + e.note + '</p>' : '';
  var sup = e.superseded ? '<div class="al-superseded"><span class="al-sup-label">Superseded ' + fmtShort(e.superseded.date) + ' →</span> ' + e.superseded.note + '</div>' : '';
  var tags = '<span class="al-tag" data-cat="' + e.category + '">' + catLabel(e.category) + '</span>' + (e.correction ? '<span class="al-tag al-tag-fix">Our correction</span>' : '') + (e.superseded ? '<span class="al-tag al-tag-old">Superseded</span>' : '');
  var actions = '<div class="al-actions">' + (e.firmPage ? '<a href="/firms/' + e.firmPage + '">Read review →</a>' : '') + (e.source ? '<a href="' + (e.source.startsWith('http') ? e.source : 'https://' + e.source) + '" target="_blank" rel="noopener">Source ↗</a>' : '') + '</div>';
  return '<article class="al-entry' + (e.superseded ? ' is-superseded' : '') + '" id="' + entryId(e) + '" data-cat="' + e.category + '">' +
    '<div class="al-entry-aside"><div class="al-date"><span class="al-date-day">' + dp.day + '</span><span class="al-date-month">' + dp.month + ' ' + dp.year + '</span><span class="al-date-rel">' + relTime(e.date) + '</span></div>' +
    '<div class="al-firm"><div class="al-firm-logo"><img src="' + e.logo + '" alt=""></div><span class="al-firm-name">' + e.firmName + '</span></div></div>' +
    '<div class="al-entry-body"><div class="al-tags">' + tags + '</div>' +
    '<h3 class="al-headline">' + e.headline + '</h3>' + diffBlock + note + sup + actions + '</div></article>';
}
function buildAuditLog() {
  var file = path.join(ROOT, 'audit-log.html'); var before = read('audit-log.html'); var html = before;
  if (!CHANGELOG.length) return writeChanged(file, before, html, 'audit-log.html (no changelog)');
  var data = CHANGELOG.slice().sort(function (a, b) { return b.date.localeCompare(a.date); });
  var firmsUnique = {}; data.forEach(function (e) { firmsUnique[e.firm] = e.firmName; });
  var firmsList = Object.keys(firmsUnique);
  html = injectInner(html, 'entries', data.map(entryHtml).join(''));
  html = injectInner(html, 'statTotal', String(data.length));
  html = injectInner(html, 'statFirms', String(firmsList.length));
  html = injectInner(html, 'statLast', esc(relTime(data[0].date)));
  html = injectInner(html, 'statSuperseded', String(data.filter(function (e) { return e.superseded; }).length));
  html = injectInner(html, 'resultsCount', String(data.length));
  // "Latest changes": every entry logged on the newest date
  var newest = data[0].date;
  var latest = data.filter(function (e) { return e.date === newest; });
  html = injectInner(html, 'latestChanges',
    '<h2 class="al-latest-h">Latest changes <span>· <time datetime="' + newest + '">' + fmtDate(newest) + '</time></span></h2>' +
    '<p class="al-latest-sub">' + latest.length + ' change' + (latest.length === 1 ? '' : 's') + ' logged on our most recent pass' + (latest.some(function (e) { return e.correction; }) ? ', including corrections to our own data' : '') + '. Older entries that this pass contradicted are marked superseded below.</p>' +
    '<ul class="al-latest-list">' + latest.map(function (e) {
      return '<li><a href="#' + entryId(e) + '"><img src="' + e.logo + '" alt="" width="28" height="28" loading="lazy"><span class="al-latest-firm">' + e.firmName + '</span><span class="al-latest-text">' + e.headline + '</span><i aria-hidden="true">→</i></a></li>';
    }).join('') + '</ul>');
  // the page's JSON-LD dateModified follows the newest logged change
  html = html.replace(/("@id":"https:\/\/propchamps\.net\/audit-log#webpage"[^<]*?"dateModified":")[^"]*(")/, function (m, a, b) { return a + newest + b; });
  return writeChanged(file, before, html, 'audit-log.html (' + data.length + ' entries, ' + latest.length + ' latest)');
}

// ============================ /compare ============================
// Static chart columns. Sizes sit under the plan name and the drawdown type under the
// max drawdown, so all 27 plans fit one readable table.
var CHART_COLS = [['Profit Target', 'Profit target'], ['Max Drawdown', 'Max drawdown', 'Drawdown Type'], ['Daily Loss Limit', 'Daily loss limit'], ['Consistency Rule', 'Consistency'], ['Payout Split', 'Split'], ['Payout Frequency', 'Payouts'], ['Activation Fee', 'Activation / price']];
// "90% Trader 10% Tradeify" -> "90%"; "100% — no split (…)" -> "100% (no split)"; multi-stage splits stay as written
function cleanSplit(raw) {
  var p = splitPcts(raw);
  if (p.length !== 1) return raw;
  if (/no split/i.test(raw)) return p[0] + '% (no split)';
  if (/from day 1/i.test(raw)) return p[0] + '% from day 1';
  return p[0] + '%';
}
function chartCell(p, c, f) {
  var v = rule(p, c[0]) || '—';
  if (c[0] === 'Payout Split') v = cleanSplit(v);
  var sub = c[2] ? rule(p, c[2]) : '';
  return '<td data-label="' + c[1] + '">' + esc(v) + (sub ? '<span class="cc-sub-val">' + esc(sub) + '</span>' : '') + '</td>';
}
// Smallest size and its list price for a plan, from the plan data: firstPrice('apex-trader', /intraday/, /^eval price/)
// -> { size: '25K', price: '$197' } ({} when the rows are missing)
function firstPrice(slug, planRe, rowRe) {
  var a = FIRMS[slug], p = a && (a.plansDetailed || []).find(function (x) { return planRe.test(x.name); });
  var r = p && (p.rules || []).find(function (x) { return rowRe.test(x[0]); });
  var sz = p && (p.rules || []).find(function (x) { return /^account sizes$/i.test(x[0]); });
  return r ? { size: sz ? String(sz[1]).split(/\s*\/\s*/)[0] : '', price: String(r[1]).split(/\s*\/\s*/)[0].replace(/\s.*$/, '') } : {};
}
// Apex 25K Intraday Trail list price ("$197")
function apex25() { return firstPrice('apex-trader', /intraday/i, /^eval price/i).price || ''; }
// The runtime maps in compare.html (and index.html) that must match this file: CONF_ON = champVia() for every firm
// with a figure, REF_NOTE = REF_NOTE. They're parsed as JSON after swapping quotes, so values never hold a ' or ".
function readMap(html, name, file) {
  var m = html.match(new RegExp('var ' + name + '=(\\{[^}]*\\});'));
  if (!m) { console.error(file + ': ' + name + ' map not found'); process.exit(1); }
  return JSON.parse(m[1].replace(/'/g, '"'));
}
function checkMaps(html, file, confName) {
  var conf = readMap(html, confName, file), ref = readMap(html, 'REF_NOTE', file);
  LIVE.forEach(function (f) {
    var want = hasFigure(f) ? champVia(f) : '';
    if ((conf[f.slug] || '') !== want) { console.error(file + ' ' + confName + '[' + f.slug + '] is "' + (conf[f.slug] || '') + '", CHAMP_VIA + CHAMP_BASIS say "' + want + '": keep them in step'); process.exit(1); }
    if ((ref[f.slug] || '') !== refNote(f)) { console.error(file + ' REF_NOTE[' + f.slug + '] is "' + (ref[f.slug] || '') + '", REF_NOTE here says "' + refNote(f) + '": keep them in step'); process.exit(1); }
  });
}
function buildCompare() {
  var file = path.join(ROOT, 'compare.html'); var before = read('compare.html'); var html = before;
  var totalPlans = 0;
  // compare.html's runtime CONF_ON map must give the same basis and date as CHAMP_VIA + CHAMP_BASIS (owner rule 3),
  // and its REF_NOTE map the same referral labels
  checkMaps(html, 'compare.html', 'CONF_ON');
  var groups = LIVE.map(function (f) {
    var plans = (f.plansSummary || []);
    totalPlans += plans.length;
    var n = plans.length;
    var firmPage = FIRM_PAGE[f.slug] || '';
    // byte-identical to compare.html's renderFirms()
    var promoLine = '';
    var code = f.promo && f.promo.code || 'CHAMP';
    var copyChip = '<span class="fg-promo-code js-copy-champ"' + (code !== 'CHAMP' ? ' data-code="' + code + '"' : '') + '>' + code + ' · COPY</span>';
    // a multi-asset firm keeps its disclosures next to its code and link
    var multiNote = isMulti(f) ? '<div class="fg-promo-disc">Accounts are simulated; payouts are USDC to a crypto wallet; US and UK eligibility is unconfirmed.</div>' : '';
    if (f.affiliatePending) {
      promoLine = '<div class="fg-promo-row"><div><div class="fg-promo-label">Code</div><div class="fg-promo-value">No code yet · list prices</div></div></div>';
    } else if (hasFigure(f)) {
      // a CHAMP figure (owner rule 3): the figure from offerLine, with how and when it was checked
      promoLine = '<div class="fg-promo-row"><div><div class="fg-promo-label">With code ' + code + (champVia(f) ? ' · ' + champVia(f) : '') + '</div><div class="fg-promo-value">' + f.offerLine + '</div>' + multiNote + '</div>' +
        copyChip + '</div>';
    } else {
      // no figure: the code only, never a deal
      promoLine = '<div class="fg-promo-row"><div><div class="fg-promo-label">Code</div><div class="fg-promo-value">' + code + ' at checkout</div>' + multiNote + '</div>' +
        copyChip + '</div>';
    }
    // the firm's affiliate link (owner rule 2) with the commission line right under it on every card (owner rule 7),
    // led by the referral label for a firm whose terms need one (Vest)
    var goLink = f.affiliateUrl ? '<a class="fg-go" href="' + f.affiliateUrl + '" target="_blank" rel="' + (f.affiliatePending ? 'noopener' : 'sponsored noopener') + '">Visit ' + f.name + ' <span aria-hidden="true">↗</span></a>' : '';
    var refLine = goLink && !f.affiliatePending ? '<div class="fg-promo-disc fg-ref">' + (REF_NOTE[f.slug] ? REF_NOTE[f.slug] + ' ' : '') + 'PropChamps earns a commission when you buy through our links or with code&nbsp;CHAMP.</div>' : '';
    var planChips = plans.map(function (p, i) {
      var key = f.slug + '__' + i;
      var sizes = (p.rules && p.rules['Account Sizes']) || '';
      var feat = p.featured ? ' featured' : '';
      return '<button type="button" class="plan-chip' + feat + '" data-key="' + key + '">' +
        '<span class="plan-chip-name">' + p.name + '</span>' +
        (sizes ? '<span class="plan-chip-meta">' + sizes + '</span>' : '') + '</button>';
    }).join('');
    return '<article class="firm-group" data-firm="' + f.slug + '">' +
      '<div class="fg-head"><div class="fg-firm"><div class="fg-logo"><img src="' + f.logo + '" alt=""></div>' +
      '<div><div class="fg-name">' + f.name + '</div><div class="fg-sub">' + (f.type || f.tagline || '') + '</div></div></div>' +
      '<div class="fg-count"><strong>' + n + '</strong> ' + (n === 1 ? 'plan' : 'plans') + '</div></div>' +
      promoLine + goLink + refLine +
      '<div class="fg-plans-label">Choose plan(s) to compare</div>' +
      '<div class="fg-plans">' + planChips + '</div>' +
      '<div class="fg-actions"><button type="button" class="fg-bulk" data-firm="' + f.slug + '"><span>' + (n === 1 ? 'Compare this plan' : 'Compare all ' + n + ' plans') + '</span></button>' +
      '<a class="fg-review" href="/firms/' + firmPage + '">Read review</a></div></article>';
  }).join('');
  html = injectInner(html, 'firmsGrouped', groups);
  html = injectInner(html, 'visibleFirms', String(LIVE.length));
  html = injectInner(html, 'visiblePlans', String(totalPlans));

  // Static, crawlable chart: every plan's core rules, grouped by firm
  var chart = '<div class="cc-wrap" role="region" aria-label="Futures prop firm comparison chart" tabindex="0"><table class="cc-table">' +
    '<thead><tr><th scope="col" class="cc-plan-col">Plan</th>' + CHART_COLS.map(function (c) { return '<th scope="col">' + c[1] + '</th>'; }).join('') + '</tr></thead>' +
    LIVE.map(function (f) {
      var plans = f.plansSummary || [];
      return '<tbody class="cc-group"><tr class="cc-firm"><th colspan="' + (CHART_COLS.length + 1) + '" scope="colgroup">' +
        '<a href="' + firmUrl(f.slug) + '"><img src="' + smLogo(f) + '" alt="" width="26" height="26" loading="lazy">' + esc(f.name) + '</a>' +
        '<span class="cc-firm-meta">' + (isMulti(f) ? '<span class="cc-asset">Multi-asset · USDC perps, not CME futures</span>' : '') + plans.length + ' plan' + (plans.length === 1 ? '' : 's') + ' · ' + esc(isPending(f) ? 'list prices, no code yet' : hasFigure(f) ? promoCode(f) + ': ' + figure(f) + (TAKES_WHAT[f.slug] || '') + (champVia(f) ? ' (' + champVia(f) + ')' : '') : 'code ' + promoCode(f) + ' at checkout') + '</span></th></tr>' +
        plans.map(function (p) {
          return '<tr><th scope="row" class="cc-plan">' + esc(planLabel(f, p)) + '<span class="cc-sizes">' + esc(rule(p, 'Account Sizes')) + '</span></th>' + CHART_COLS.map(function (c) { return chartCell(p, c, f); }).join('') + '</tr>';
        }).join('') + '</tbody>';
    }).join('') + '</table></div>';
  html = injectInner(html, 'compareChart', chart);
  // the chart intro names the firms with no published CHAMP figure
  html = injectInner(html, 'compareChartRef', NOFIG.length ? '; at ' + noFigNames() + ' we don\'t publish one, so their rows show the code only' : '');
  html = injectInner(html, 'compareChartMeta', totalPlans + ' plans from ' + LIVE.length + ' firms · data as of <time datetime="' + DATA_DATE + '">' + fmtDate(DATA_DATE) + '</time>' + laterNote());
  // "8 firms + 1 multi-asset": the page is a futures comparison with any multi-asset firm counted separately
  var firmCount = FUTURES.length + (MULTI.length ? ' firms + ' + MULTI.length + ' multi-asset' : ' firms');
  html = injectInner(html, 'compareH1', 'Futures prop firm comparison: <span class="accent-word">' + firmCount + ', ' + totalPlans + ' plans.</span>');

  // Head-to-heads on disk + the hub when it exists
  var vs = vsPages();
  html = injectInner(html, 'compareVs', '<div class="vs-promo-grid">' + vs.map(function (v) {
    return '<a class="vs-promo-card" href="' + v.url + '"><span class="vs-logos"><img src="' + smLogo(v.a) + '" alt="" width="26" height="26" loading="lazy"><img src="' + smLogo(v.b) + '" alt="" width="26" height="26" loading="lazy"></span><span class="vs-label">' + esc(v.label) + '</span><span class="arr">&rarr;</span></a>';
  }).join('') + '</div>' + (exists('/vs/') ? '<a class="vs-hub-link" href="/vs/">Every head-to-head comparison <span aria-hidden="true">→</span></a>' : ''));

  var ex = function (u) { return exists(u); };
  var faqs = [
    { q: 'Which futures prop firm is best overall?', a: 'No single firm is best for every trader, because the rules that matter most pull in different directions: drawdown type, daily loss limit, consistency rule and payout cadence. Our <a href="/firms/">ranked list of all ' + LIVE.length + ' firms we cover</a> (' + firmMix('firm', 'firms') + ') orders them by our published criteria' + rankNote() + '. The chart above shows every plan\'s rules side by side.' },
    { q: 'Which futures prop firm is cheapest?', a: (function () {
      var tg = firstPrice('tradeify', /gauntlet/i, /^one-time payment \(list\)$/i), tr = FIRMS['tradeify'], ap = FIRMS['apex-trader'];
      var off = function (f) { return hasFigure(f) ? ', before CHAMP\'s ' + esc(figure(f)) + (TAKES_WHAT[f.slug] || '') + (champVia(f) ? ' (' + esc(champVia(f)) + ')' : '') : ''; };
      return 'It depends on the account size, on what code CHAMP takes off at each firm and, at some firms, on the sale running that week. Two examples from our ' + fmtDate(DATA_DATE) + ' data: Tradeify\'s Growth Gauntlet ' + esc(tg.size || '') + ' lists at ' + esc(tg.price || '') + ' one-time' + off(tr) + ', and Apex\'s 25K Intraday Trail evaluation lists at ' + esc(apex25()) + ' between Apex\'s sales' + off(ap) + '; Apex\'s prices and activation fees change during its frequent sales. Top One\'s help center lists its Elite Access evaluation at $39 at every size, but its checkout showed $139 to $359 for it before any code was entered on ' + fmtDate(DATA_DATE) + ', so check the total there. ' + (ex('/best/cheapest-prop-firm-challenges') ? 'Our <a href="/best/cheapest-prop-firm-challenges">cheapest prop firm challenges</a> list works out the cost per size.' : 'The deals page lists every firm\'s code.');
    })() },
    { q: 'Where does this comparison data come from?', a: 'From each firm\'s own help center, website, terms and public pricing data, read in dated passes; the latest, on ' + fmtDate(DATA_DATE) + ', covered all ' + LIVE.length + ' firms' + (LATER.length ? ', and ' + joinList(LATER.map(function (f) { return esc(shortName(f)) + ' was read on ' + fmtDate(firmChecked(f.slug).date); })) : '') + '. Prices are list prices unless a row says otherwise. Code CHAMP is set up at every firm' + (PENDING.length ? ' except ' + joinList(PENDING.map(function (f) { return esc(shortName(f)); })) : '') + '; each firm\'s header row shows what it takes off where we publish a figure, with how and when it was checked' + (NOFIG.length ? ', and at ' + noFigNames() + ' we don\'t publish one' : '') + '. Where a firm blocks our check, we say so.' + LIVE.map(function (f) { return firmChecked(f.slug).note ? ' ' + esc(firmChecked(f.slug).note) : ''; }).join('') + ' <a href="/methodology">How we audit</a> explains the labels, and the <a href="/audit-log">audit log</a> shows what changed.' }
  ];
  html = injectInner(html, 'compareFaq', faqHtml(faqs));

  var title = MULTI.length ? 'Futures Prop Firm Comparison: ' + FUTURES.length + ' Firms + ' + MULTI.length + ' Multi-Asset' : 'Futures Prop Firm Comparison: ' + LIVE.length + ' Firms, ' + totalPlans + ' Plans Compared';
  if (title.length > 60) console.warn('  ! compare title ' + title.length + ' chars (limit 60)');
  html = setHead(html, { title: title });
  var desc = decode((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  html = setLd(html, 'ldCompare', { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', '@id': SITE + '/compare#webpage', 'name': title, 'url': SITE + '/compare', 'description': desc, 'dateModified': DATA_DATE, 'isPartOf': { '@type': 'WebSite', 'name': 'PropChamps', 'url': SITE + '/' } },
    crumbs('Compare', '/compare'),
    faqLd(SITE + '/compare#faq', faqs)
  ] });
  return writeChanged(file, before, html, 'compare.html (' + LIVE.length + ' firms, ' + totalPlans + ' plans, ' + vs.length + ' head-to-heads)');
}

// ============================ /guide ============================
// "Deep dive →" links to the page that owns each topic (only pages on disk).
var DEEP_DIVES = {
  'dd-basics': [['/blog/are-futures-prop-firms-worth-it', 'Are futures prop firms legit and worth it?'], ['/blog/how-do-prop-firms-make-money', 'How do prop firms make money?']],
  'dd-how': [['/blog/how-to-pass-a-prop-firm-evaluation', 'How to pass a futures prop firm evaluation']],
  'dd-paths': [['/best/best-instant-funding-futures-prop-firms', 'Best instant funding prop firms'], ['/blog/instant-funding-vs-evaluation-prop-firms', 'Instant funding vs evaluation, explained']],
  'dd-rule-drawdown': [['/blog/prop-firm-drawdown-explained', 'Trailing drawdown explained'], ['/tools/prop-firm-drawdown-calculator', 'Drawdown calculator']],
  'dd-rule-dll': [['/blog/what-is-a-daily-loss-limit', 'What is a daily loss limit?'], ['/best/best-prop-firms-no-daily-loss-limit', 'Firms with no daily loss limit']],
  'dd-rule-target': [['/blog/how-to-pass-a-prop-firm-evaluation', 'How to hit the profit target']],
  'dd-rule-consistency': [['/blog/prop-firm-consistency-rules', 'Consistency rules at every firm'], ['/tools/prop-firm-consistency-calculator', 'Consistency calculator'], ['/best/best-prop-firms-no-consistency-rule', 'Firms with no consistency rule']],
  'dd-rule-days': [['/best/best-prop-firms-fast-payouts', 'Fastest payout prop firms']],
  'dd-rule-news': [['/blog/prop-firm-news-trading-rules', 'News trading rules by firm']],
  'dd-payouts': [['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'], ['/blog/prop-firm-payout-caps', 'Payout caps at every firm']],
  'dd-costs': [['/blog/how-much-do-prop-firm-challenges-cost', 'How much a prop firm challenge costs'], ['/best/cheapest-prop-firm-challenges', 'Cheapest prop firm challenges']],
  'dd-choosing': [['/best/best-prop-firm-for-beginners', 'Best futures prop firm for beginners']],
  'dd-mistakes': [['/blog/what-happens-when-you-break-a-prop-firm-rule', 'What happens when you break a prop firm rule']]
};
function deepDive(list) {
  var l = onDisk(list);
  if (!l.length) return '';
  return '<span class="dd-label">Deep dive</span>' + l.map(function (x) { return '<a href="' + x[0] + '">' + esc(x[1]) + ' <span aria-hidden="true">→</span></a>'; }).join('');
}
function buildGuide() {
  var file = path.join(ROOT, 'guide.html'); var before = read('guide.html'); var html = before;
  Object.keys(DEEP_DIVES).forEach(function (id) { html = injectInner(html, id, deepDive(DEEP_DIVES[id])); });
  html = injectInner(html, 'guideFirms', String(LIVE.length));
  html = injectInner(html, 'guidePlans', String(PLAN_COUNT));
  // "Seven of the eight futures firms we cover offer" (at least one daily-payout plan), from the plan data
  var dailyFirms = FUTURES.filter(function (f) { return (f.plansSummary || []).some(function (p) { return isDaily(rule(p, 'Payout Frequency')); }); }).length;
  html = injectInner(html, 'guideDaily', dailyFirms === FUTURES.length ? 'All ' + numWord(FUTURES.length) + ' futures firms we cover offer' : cap1(numWord(dailyFirms)) + ' of the ' + numWord(FUTURES.length) + ' futures firms we cover ' + (dailyFirms === 1 ? 'offers' : 'offer'));
  return writeChanged(file, before, html, 'guide.html (deep-dive links, firm counts)');
}

// ============================ /methodology ============================
function buildMethodology() {
  var file = path.join(ROOT, 'methodology.html'); var before = read('methodology.html'); var html = before;
  html = injectInner(html, 'methodFirms', String(LIVE.length));
  html = injectInner(html, 'methodPlans', String(PLAN_COUNT));
  html = injectInner(html, 'methodFirms2', String(LIVE.length));
  html = injectInner(html, 'methodPlans2', String(PLAN_COUNT));
  html = injectInner(html, 'methodChecked', fmtDate(DATA_DATE).replace(/, \d{4}$/, ''));
  var firms = LIVE.slice().sort(function (a, b) { return parseAmount(b.payoutTotal) - parseAmount(a.payoutTotal); });
  html = injectInner(html, 'methodFirmsLabel', MULTI.length ? 'Firms (' + FUTURES.length + ' futures, ' + MULTI.length + ' multi-asset)' : 'Futures firms');
  html = injectInner(html, 'methodTotals', firms.map(function (f) {
    var st = totalStatus(f.slug), val, lab;
    if (st.kind === 'review') { val = '<span class="mt-muted">Not shown</span>'; lab = '<span class="mt-badge warn">Under review</span> ' + (st.claim ? 'The figure on file is out of date. The firm\'s homepage says &ldquo;' + esc(st.claim) + '&rdquo; (read ' + fmtDate(st.checked) + '), which it doesn\'t present as a payout total, so we don\'t show a total or rank it.' : 'The figure on file doesn\'t match what the firm advertises, so we don\'t show it.'); }
    else if (st.kind === 'none') { val = '<span class="mt-muted">None</span>'; lab = '<span class="mt-badge none">Not published</span> The firm publishes no payout total' + (st.checked ? ' (checked ' + fmtDate(st.checked) + ')' : '') + ', so we show none.'; }
    else if (st.kind === 'notfound') { val = esc(f.payoutTotal); lab = '<span class="mt-badge warn">Reported</span> An older report; we couldn\'t find a payout total on the firm\'s own site at our ' + fmtDate(st.checked) + ' check.'; }
    else if (st.kind === 'unconfirmed') { val = esc(f.payoutTotal); lab = '<span class="mt-badge warn">Reported</span> Not re-read on the firm\'s site since we added it.'; }
    else { val = esc(f.payoutTotal); lab = '<span class="mt-badge">Firm-published</span> ' + (st.archived ? 'Read on an archived copy of the firm\'s homepage captured ' + fmtDate(st.checked) + ', while its site was down for maintenance.' : 'Read on the firm\'s site, ' + fmtDate(st.checked) + '.') + (st.allPrograms ? ' Covers all of the firm\'s programs, not futures only.' : ''); }
    return '<tr><th scope="row"><img src="' + smLogo(f) + '" alt="" width="22" height="22" loading="lazy">' + esc(f.name) + '</th><td class="mt-val">' + val + '</td><td>' + lab + '</td></tr>';
  }).join(''));
  // CHAMP wording that depends on which firms have a published figure (owner rule 3) and which state payout times
  var statedFirms = LIVE.filter(function (f) { return STATED_TIME[f.slug]; });
  html = injectInner(html, 'methodNoFig', NOFIG.length ? ', and at ' + noFigNames() + ' we don\'t publish one' : '');
  html = injectInner(html, 'methodNoFig2', NOFIG.length ? ' At ' + noFigNames() + ' we don\'t publish a figure, so we show the code without one.' : '');
  html = injectInner(html, 'methodFigs', 'at ' + FIGS.length + ' of the ' + LIVE.length + ' firms we cover we publish what it takes off, with how and when it was checked (each figure is dated on the <a href="/deals">deals page</a>)' + (NOFIG.length ? ', and at the other ' + NOFIG.length + ' we don\'t publish a figure' : ''));
  html = injectInner(html, 'methodFigs2', FIGS.length + ' of the ' + LIVE.length);
  html = injectInner(html, 'methodFigs3', FIGS.length + ' of the ' + LIVE.length);
  html = injectInner(html, 'methodStated', joinList(statedFirms.map(function (f) { return esc(shortName(f)); })));
  html = injectInner(html, 'methodStated2', joinList(statedFirms.map(function (f) { return esc(shortName(f)); })));
  html = syncFaqLd(html, 'methodology.html');
  return writeChanged(file, before, html, 'methodology.html (totals table, CHAMP wording)');
}

// ============================ / (homepage) ============================
function buildHome() {
  var file = path.join(ROOT, 'index.html'); var before = read('index.html'); var html = before;
  // the homepage's runtime CHAMP_VIA and REF_NOTE maps must match CHAMP_VIA + CHAMP_BASIS and REF_NOTE here
  checkMaps(html, 'index.html', 'CHAMP_VIA');
  // /favorites prints the same basis and date under each figure (its runtime CHAMP_ON map)
  var favOn = readMap(read('favorites.html'), 'CHAMP_ON', 'favorites.html');
  LIVE.forEach(function (f) {
    if ((favOn[f.slug] || '') !== champVia(f)) { console.error('favorites.html CHAMP_ON[' + f.slug + '] is "' + (favOn[f.slug] || '') + '", CHAMP_VIA + CHAMP_BASIS say "' + champVia(f) + '": keep them in step'); process.exit(1); }
  });
  html = injectInner(html, 'hpPlans', String(PLAN_COUNT));
  html = injectInner(html, 'hpFirms', String(LIVE.length));
  html = injectInner(html, 'hpFirms2', String(LIVE.length));
  var vs = vsPages();
  html = injectInner(html, 'hpVs', vs.map(function (v) { return '<a href="' + v.url + '">' + esc(v.label) + '</a>'; }).join('') + (exists('/vs/') ? '<a class="hp-vs-all" href="/vs/">All comparisons →</a>' : ''));

  // "Go deeper" columns — every link is a page on disk
  var rulesCol = onDisk([
    ['/blog/how-prop-firm-payouts-work', 'How prop firm payouts work'],
    ['/blog/what-is-a-daily-loss-limit', 'What is a daily loss limit?'],
    ['/blog/prop-firm-consistency-rules', 'Consistency rules, firm by firm'],
    ['/blog/prop-firm-news-trading-rules', 'News trading rules by firm'],
    ['/blog/how-much-do-prop-firm-challenges-cost', 'What a challenge really costs']
  ]);
  var bestCol = listPages('best', /\.html$/).map(function (p) { return [p.url, p.title]; });
  if (exists('/best/')) bestCol.push(['/best/', 'All best-of lists']);
  var toolsCol = listPages('tools', /\.html$/).map(function (p) { return [p.url, p.title]; });
  if (exists('/tools/')) toolsCol.push(['/tools/', 'All tools']);
  var subs = firmSubpages().map(function (s) { return [s.url, s.title]; });
  var cols = [
    ['Rules explained', rulesCol, '/blog/', 'All guides'],
    ['Best-of lists', bestCol, '', ''],
    ['Firm deep dives', subs, '', ''],
    ['Free tools', toolsCol, '', '']
  ].filter(function (c) { return c[1].length; });
  html = injectInner(html, 'hpExplore', cols.map(function (c) {
    return '<div class="hp-ex-col"><h3>' + c[0] + '</h3><ul>' + c[1].map(function (l) { return '<li><a href="' + l[0] + '">' + esc(l[1]) + '</a></li>'; }).join('') +
      (c[2] ? '<li><a class="hp-ex-all" href="' + c[2] + '">' + c[3] + ' →</a></li>' : '') + '</ul></div>';
  }).join(''));
  return writeChanged(file, before, html, 'index.html (' + vs.length + ' head-to-heads, ' + cols.length + ' link columns)');
}

// ============================ /join ============================
function buildJoin() {
  var file = path.join(ROOT, 'join.html'); var before = read('join.html'); var html = before;
  html = injectInner(html, 'joinFirms', String(LIVE.length));
  html = injectInner(html, 'joinFirmsLabel', MULTI.length ? 'Prop firms tracked (' + FUTURES.length + ' futures, ' + MULTI.length + ' multi-asset)' : 'Futures prop firms tracked');
  html = injectInner(html, 'joinPlans', String(PLAN_COUNT));
  return writeChanged(file, before, html, 'join.html (firm counts)');
}

// ============================ referral-only fragments on hand-written pages ============================
// Hand-written pages (/methodology, /best/*, /blog/*) state a firm's referral-only status in a few sentences and
// "Code CHAMP" cells. Each sits between <!--g:ref:SLUG:KEY--> markers and is rebuilt here from firms.js, so
// deleting promo.referralOnly (and setting promo.discount) flips them with no page edit:
//   sentence  " At <firm>, CHAMP is our referral code and no discount from it is confirmed."  ('' otherwise)
//   clause    "; at <firm>, CHAMP is …" (ends a sentence before its full stop)            ('' otherwise)
//   cell      the code's table cell, the same text best.js writes into [data-promo] cells
// An FAQ answer holding one is copied into the page's FAQPage JSON-LD, so the two stay equal.
function refIs(f) { return esc(shortName(f)) + ', ' + esc(promoCode(f)) + ' is our referral code and no discount from it is confirmed'; }
var REF_TEXT = {
  sentence: function (f) { return refOnly(f) ? ' At ' + refIs(f) + '.' : ''; },
  clause: function (f) { return refOnly(f) ? '; at ' + refIs(f) : ''; },
  cell: function (f) { return isPending(f) ? 'No PropChamps code yet' : refOnly(f) ? 'Referral code; no discount confirmed' : esc((f.promo && f.promo.discount) || 'At checkout'); }
};
function refFragments(html, file) {
  html = html.replace(/<!--g:ref:([a-z0-9-]+):([a-z]+)-->[\s\S]*?<!--\/g:ref:\1:\2-->/g, function (m, slug, key) {
    var f = FIRMS[slug];
    if (!f || !REF_TEXT[key]) { console.warn('  ! ' + file + ': <!--g:ref:' + slug + ':' + key + '--> has no firm or text — left as is'); return m; }
    return '<!--g:ref:' + slug + ':' + key + '-->' + (f.live === false ? '' : REF_TEXT[key](f)) + '<!--/g:ref:' + slug + ':' + key + '-->';
  });
  return syncFaqLd(html, file, '<!--g:ref:');
}
// FAQPage JSON-LD answer text = the visible answer, for every hand-written FAQ answer that holds a generated
// fragment (<!--g:…-->, or only <!--g:ref:…--> when `marker` is given), so the two stay equal.
function syncFaqLd(html, file, marker) {
  var faq = /<summary class="faq-q">([\s\S]*?)<span class="faq-toggle-icon">[^<]*<\/span><\/summary>\s*<div class="faq-a">([\s\S]*?)<\/div>/g, m;
  while ((m = faq.exec(html))) {
    if (m[2].indexOf(marker || '<!--g:') < 0) continue;
    var q = JSON.stringify(stripTags(m[1])), a = JSON.stringify(stripTags(m[2]));
    var ld = new RegExp('("name":' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ',"acceptedAnswer":\\{"@type":"Answer","text":)"(?:[^"\\\\]|\\\\.)*"');
    if (!ld.test(html)) { console.warn('  ! ' + file + ': no FAQPage JSON-LD answer for ' + q); continue; }
    html = html.replace(ld, function (x, head) { return head + a; });
  }
  return html;
}
function buildRefFragments() {
  var n = 0;
  ['.', 'best', 'blog'].forEach(function (dir) {
    fs.readdirSync(path.join(ROOT, dir)).filter(function (x) { return /\.html$/.test(x); }).forEach(function (x) {
      var rel = dir === '.' ? x : dir + '/' + x, before = read(rel);
      if (before.indexOf('<!--g:ref:') < 0) return;
      n += writeChanged(path.join(ROOT, rel), before, refFragments(before, rel), rel + ' (referral-only fragments)');
    });
  });
  return n;
}

var n = 0;
n += buildDeals();
n += buildPayouts();
n += buildAuditLog();
n += buildCompare();
n += buildGuide();
n += buildMethodology();
n += buildHome();
n += buildJoin();
n += buildRefFragments();
console.log('\nDone. ' + n + ' page(s) built · data as of ' + DATA_DATE + ' · ' + LIVE.length + ' firms / ' + PLAN_COUNT + ' plans.');
