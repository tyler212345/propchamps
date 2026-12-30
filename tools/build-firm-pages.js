#!/usr/bin/env node
/**
 * build-firm-pages.js — Pre-render the 9 firm review pages and the /firms/ hub
 * from data/firms.js (plus data/changelog.js for the dated "What changed" blocks).
 *
 * CODE CHAMP: THREE STATES (owner rules, Nov 30, 2026; figures re-based Dec 29, 2026)
 *   Only code CHAMP is ever named: no firm's own public, monthly or sale code appears anywhere this script writes.
 *   confirmed   promo.discount names a figure ("50% off", a range like "40–50% off") AND CHAMP_BASIS below says
 *               how and when it was confirmed. The figure is always shown with that basis and date: hero value +
 *               sub-line, hero note, promo section, closing CTA and the hub's "With CHAMP" cell. CTAs read
 *               "Get 50% off" (a range reads "Get up to 50% off"; a scoped figure adds what it covers,
 *               "Get 40% off Tests").
 *   unconfirmed a code but no confirmed figure (promo.discount "See pricing", or the legacy promo.referralOnly
 *               flag): neutral wording only ("Code CHAMP", "CHAMP amount: No fixed figure", "Visit <firm>"),
 *               never deal, discount, % off, save, "Get this deal" or "Active offer".
 *   pending     affiliatePending true: no PropChamps code yet, so no CHAMP claim at all.
 *   Every block of firm CTAs carries COMMISSION ("PropChamps earns a commission ...") once, and every button to
 *   a firm uses its affiliateUrl with rel="sponsored noopener" and target="_blank". The validation at the end
 *   fails the build on a public code name, deal wording on an unconfirmed firm, a missing commission line or an
 *   affiliate link without the sponsored rel.
 *
 * MULTI-ASSET FIRMS (Nov 5, 2026: Vest Capital)
 *   firms.js assetClass "multi-asset" = not a CME-futures firm (Vest: USDC perpetuals on its own venue). It
 *   gets its own review page and a labelled row on /firms/, but is kept out of the "N futures firms" counts.
 *
 * WHY THIS EXISTS
 *   Firm pages used to be 100% client-side rendered: the HTML shipped with
 *   empty containers that an inline <script> filled from window.FIRMS. If
 *   Googlebot can't run that JS (or is slow to), it sees an empty shell and
 *   files the page as a SOFT 404. This script bakes every firm's content into
 *   the static HTML so the page is full of real text on first byte. The inline
 *   JS still runs on top (copy code, plan cards), but it no longer rewrites the
 *   <title>, the H1, the tagline or the hero code/offer values.
 *
 * WHAT IT GENERATES (all between <!--g:id--> … <!--/g:id--> markers)
 *   Firm pages (firms/<slug>.html):
 *     seoHead      <title>, meta description, canonical, og:*, twitter:*, JSON-LD
 *                  (FinancialService, ONE editorial Article about it, BreadcrumbList,
 *                  FAQPage). No Review/Rating markup: PropChamps publishes no numeric
 *                  rating or review count, so there is nothing to mark up.
 *     fxStyle      CSS for the generated blocks (CSS variables only, no colours).
 *     firmH1       the H1 (one per page) · byline (last reviewed, method link)
 *     lastReviewed hero "Last reviewed" value (f.lastAudited, else REVIEWED below)
 *     offerSub     hero sub-line under the CHAMP value (basis and date, or "check the checkout total")
 *     heroNote     under the hero box: the CHAMP sentence, a link to the promo-code subpage, the commission line
 *     jumpNav      "On this page" links
 *     chooser      plan chooser table (generated from plansSummary/plansDetailed)
 *     deep         "What changed" (newest data/changelog.js entries for the firm), payout rules,
 *                  firm-specific rule sections, #promo-code (prices + CTA row + commission line)
 *     faqRelated   visible FAQ (== FAQPage JSON-LD), "Compare <Firm>" (every
 *                  vs/*.html ON DISK that contains the firm) and "Guides for <Firm>
 *                  traders" (blog/best/tools pages ON DISK + firms/<slug>/* subpages,
 *                  including the promo-code page once it exists)
 *     …plus the original blocks: bcCurrent, firmTagline, firmCode, firmOffer,
 *     firmSummary, ctaTitle, ctaText, ctaBtn, heroCta, summaryGrid, plansGrid,
 *     bestForList, watchList, relatedGrid, relatedIntro, rulesH2.
 *   /firms/ hub (firms/index.html): idxHead, idxStyle, idxHero, idxBestFor,
 *     firmsRows (static ranking table), idxTopPick, idxValues, idxChanges (from
 *     data/changelog.js). The editorial ranking order is read from RANK_ORDER in the
 *     page's own inline JS.
 *
 * LINK RULE
 *   Every internal link to a page that may not exist yet (subpages, new /best/
 *   lists, calculators, hubs) goes through exists(): the file must be on disk,
 *   not a redirect source in _redirects and not noindex. Pages ship in waves, so
 *   RE-RUN THIS SCRIPT AFTER EVERY WAVE of new pages (tools/build-firm-subpages.js
 *   creates firms/<page>/promo-code), then run pc-build.
 *
 * USAGE
 *   node tools/build-firm-pages.js        # after any firms.js / changelog.js change or new page
 *   then: node tools/pc-build.mjs         # injects the shared chrome (idempotent)
 *
 * It is IDEMPOTENT: first run inserts the markers, later runs only refresh the
 * content between them. It never touches the <!-- pc:chrome/pc:footer/pc:head -->
 * regions (owned by tools/pc-build.mjs). The build fails (exit 1) if a title is
 * over 60 chars, a meta over 155, an Article headline over 110, a JSON-LD block
 * does not parse, a page does not have exactly one <h1>, a page carries any
 * rating (rating markup, review counts, a "PropChamps rating" line, star glyphs),
 * or a page breaks one of the CHAMP rules above.
 *
 * data/firms.js stays the single source of truth for plan data. Editorial prose
 * below cites the Dec 28-29, 2026 re-check of every firm (see the firms.js header and
 * the dated entries in data/changelog.js).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const FIRMS_JS = path.join(ROOT, 'data', 'firms.js');
const FIRMS_DIR = path.join(ROOT, 'firms');
const SITE = 'https://propchamps.net';
// Share cards are cached by image URL, so og:image / twitter:image carry the card's content hash
// (tools/pc-build.mjs writes the same ?v= on every page).
const OG_IMAGE = SITE + '/og-image.jpg?v=' + require('crypto').createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'og-image.jpg'))).digest('hex').slice(0, 8);
const YEAR = '2026';                          // one constant: titles roll forward from here

// --- load firms.js in a sandbox that only provides `window` ---
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(FIRMS_JS, 'utf8'), sandbox);
const FIRMS = sandbox.window.FIRMS;
const FIRM_ORDER = sandbox.window.FIRM_ORDER || Object.keys(FIRMS || {});
if (!FIRMS) { console.error('Could not load window.FIRMS from data/firms.js'); process.exit(1); }
// data/changelog.js (window.CHANGELOG, newest first): the dated "What changed" blocks on reviews and the hub
var LOG = [];
(function () {
  var file = path.join(ROOT, 'data', 'changelog.js');
  if (!fs.existsSync(file)) return;
  var sb = { window: {} };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sb);
  LOG = (sb.window.CHANGELOG || []).slice();
})();

// slug -> html filename (note: the "take-profit" slug lives in take-profit-trader.html)
const FILE_FOR = {
  'tradeify': 'tradeify.html',
  'lucid-trading': 'lucid-trading.html',
  'alpha-futures': 'alpha-futures.html',
  'apex-trader': 'apex-trader.html',
  'take-profit': 'take-profit-trader.html',
  'top-one-futures': 'top-one-futures.html',
  'my-funded-futures': 'my-funded-futures.html',
  'fundednext': 'fundednext.html',
  'vest-capital': 'vest-capital.html'
};
// slug -> page base name / clean URL path (no .html)
const BASE_FOR = {};
const PATH_FOR = {};
Object.keys(FILE_FOR).forEach(function (s) {
  BASE_FOR[s] = FILE_FOR[s].replace(/\.html$/, '');
  PATH_FOR[s] = '/firms/' + BASE_FOR[s];
});
Object.keys(FIRMS).forEach(function (s) { if (!FILE_FOR[s]) console.warn('  ! no firm page mapped for slug "' + s + '" — add it to FILE_FOR'); });
// slug used in /vs/ filenames
const VS_SLUG = { 'apex-trader': 'apex-trader-funding', 'take-profit': 'take-profit-trader' };
function vsSlug(s) { return VS_SLUG[s] || s; }
// short names for metas and tight UI
const SHORT = {
  'lucid-trading': 'Lucid', 'fundednext': 'FundedNext', 'apex-trader': 'Apex', 'tradeify': 'Tradeify',
  'alpha-futures': 'Alpha', 'my-funded-futures': 'MFF', 'top-one-futures': 'Top One', 'take-profit': 'Take Profit Trader',
  'vest-capital': 'Vest'
};
// tokens that mark a blog/best/tools slug as being about one firm
const FIRM_KEYS = {
  'apex-trader': ['apex'], 'lucid-trading': ['lucid'], 'tradeify': ['tradeify'], 'alpha-futures': ['alpha'],
  'take-profit': ['take-profit', 'tpt'], 'top-one-futures': ['top-one'], 'my-funded-futures': ['my-funded-futures', 'mff', 'mffu'],
  'fundednext': ['fundednext'], 'vest-capital': ['vest']
};
// multi-asset = not a CME-futures firm (labelled, kept out of futures-only counts); pending = no PropChamps code yet
function isMulti(s) { return !!(FIRMS[s] && FIRMS[s].assetClass === 'multi-asset'); }
function pending(f) { return !!(f && f.affiliatePending); }
function promoCode(f) { return (f.promo && f.promo.code) || 'CHAMP'; }
function liveSlugs() { return FIRM_ORDER.filter(function (s) { return FIRMS[s] && FIRMS[s].live !== false; }); }
// hero values while a firm has no code (no firm uses affiliatePending since Nov 5, 2026)
const PENDING_CODE = 'None yet', PENDING_OFFER = 'No discount yet';
// hero values for a code with no confirmed figure: neutral, never deal or discount wording
const UNCONF_OFFER = 'No fixed figure', UNCONF_SUB = 'Check the checkout total';

// CHAMP FIGURES (owner rule, Nov 30, 2026; re-based Dec 29, 2026): publish a figure only with its basis and date.
// A firm shows one only when firms.js promo.discount names it ("50% off", or a range such as "40–50% off" when
// the rate differs by plan), the firm isn't affiliatePending or
// promo.referralOnly, AND it has an entry here. To publish a newly confirmed figure: set promo.discount and
// offerLine in firms.js, add the firm below (how and when it was confirmed), re-run. Remove an entry (or set
// promo.discount back to "See pricing") and every surface returns to the neutral wording.
//   short: hero and hub sub-line · line: one sentence with the figure, how it was confirmed and when
const CHAMP_BASIS = {
  'lucid-trading': { short: 'Checkout, Nov 30, 2026', line: 'Code CHAMP took 50% off every Lucid account (Pro, Flex, Daily and Direct) at our checkout check on Nov 30, 2026, before Lucid’s Dec 15-16, 2026 price change. Resets aren’t coupon-discounted.' },
  'apex-trader': { short: 'Checkout, Oct 27, 2026', line: 'Code CHAMP took 90% off Apex evaluations at our checkout check on Oct 27, 2026. Coupon codes don’t cover resets or PA activation fees (Apex’s help center).' },
  'tradeify': { short: 'Checkout preview, Dec 29, 2026', line: 'Code CHAMP took 30% off every Tradeify plan (Growth Gauntlet, Select and Lightning included) in Tradeify’s own pre-login checkout preview on Dec 29, 2026: Select 50K went from $174 to $121.80. Tradeify’s help center says codes don’t apply to resets.' },
  'take-profit': { short: 'TPT’s price list, Dec 29, 2026', line: 'Take Profit Trader’s own price list, loaded through our link on Dec 29, 2026, priced every Test with code CHAMP at 60% of list, which is 40% off (Intraday 50K: $150 to $90 a month); its site banner still quotes a flat dollar amount. We haven’t confirmed renewals, and the $130 activation fee isn’t part of it.' },
  'alpha-futures': { short: 'Alpha’s checkout quote, Dec 29, 2026', line: 'Code CHAMP took 50% off Standard, Advanced, Direct and OPS 003 and 40% off Zero and OPS 002 in Alpha’s own checkout price quote on Dec 29, 2026. Add-ons are never discounted.' },
  'vest-capital': { short: 'Vest’s checkout, Dec 29, 2026', line: 'Through Champ’s referral link Vest applies code CHAMP automatically: on Dec 29, 2026 its own checkout took 10% off every evaluation (the $50K 1-Step went from $850 to $765) and 5% off Instant (the $25K Instant went from $1,000 to $950).' }
};
// "50% off" or a range ("40–50% off", "5–10% off") when the rate differs by plan
var FIG_RE = /^(\d+(?:\s*[–-]\s*\d+)?%|\$\d[\d,]*) off\b/i;
function champFigure(f) {
  var d = String((f && f.promo && f.promo.discount) || '').trim();
  if (pending(f) || (f.promo && f.promo.referralOnly) || !FIG_RE.test(d)) return '';
  if (!CHAMP_BASIS[f.slug]) { WARN.push(f.slug + ': promo.discount "' + d + '" has no CHAMP_BASIS entry, so no figure is shown'); return ''; }
  return d.match(FIG_RE)[0].replace(/\s*[–-]\s*/, '–');
}
function champRange(f) { return /–/.test(champFigure(f)); }
// the largest % CHAMP takes at a firm (the top end of a range); 0 when there is no % figure
function champMaxPct(f) { var m = champFigure(f).match(/(\d+)%/); return m ? +m[1] : 0; }
// what a figure covers where it isn't every account (the ticker's CHAMP_SCOPE in tools/pc-build.mjs): Apex's coupon
// skips resets and PA activation fees, and TPT's 40% is on Tests, never the $130 activation fee
const CTA_SCOPE = { 'apex-trader': ' evals', 'take-profit': ' Tests' };
// CTA wording: "50% off", "up to 50% off" for a range, "40% off Tests" where the figure covers one product
function ctaFigure(f) { return (champRange(f) ? 'up to ' + champMaxPct(f) + '% off' : champFigure(f)) + (CTA_SCOPE[f.slug] || ''); }
function confirmed(f) { return !!champFigure(f); }
function figureLabel(f) { return champFigure(f).toUpperCase(); }          // "50% OFF" / "40–50% OFF"
function champLine(f) { return confirmed(f) ? CHAMP_BASIS[f.slug].line : ''; }
// meta descriptions end with the figure only where it is confirmed
function metaCode(f) { return confirmed(f) ? ' CHAMP ' + champFigure(f) + '.' : ' Code CHAMP.'; }
// the commission disclosure that sits once with every block of firm CTAs (owner rule; Vest Prop Terms §6B(e))
const COMMISSION = 'PropChamps earns a commission when you buy through our links or with code CHAMP.';
// Firms whose referral link applies CHAMP by itself: the label sits next to EVERY button to the firm, before the
// click (Vest Prop Terms §6B, Dec 28, 2026 version: a referral link that applies a code automatically must be clearly
// identified, with the compensation disclosed, before the user chooses it)
const REF_LABEL = { 'vest-capital': 'Champ’s referral link: Vest applies code CHAMP automatically.' };
function disclose(slug) { return (REF_LABEL[slug] ? REF_LABEL[slug] + ' ' : '') + COMMISSION; }

// Review dates. f.lastAudited (firms.js) wins when present; every firm was re-checked on Dec 28-29, 2026.
const REVIEWED = { 'default': '2026-12-29' };
// First publication (git history of firms/<page>.html)
const PUBLISHED = { 'default': '2026-05-28', 'fundednext': '2026-08-17', 'vest-capital': '2026-11-05' };
function reviewedISO(slug, f) { return f.lastAudited || REVIEWED[slug] || REVIEWED['default']; }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function longDate(iso) { var p = iso.split('-'); return MONTHS[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
function shortDate(iso) { var p = iso.split('-'); return MONTHS[+p[1] - 1].slice(0, 3) + ' ' + (+p[2]) + ', ' + p[0]; }

// ---------------------------------------------------------------------------
// Disk-aware links: a page is linked only when it exists, is not a redirect
// source and is not noindex.
// ---------------------------------------------------------------------------
const REDIRECT_SOURCES = new Set();
(function () {
  var f = path.join(ROOT, '_redirects');
  if (!fs.existsSync(f)) return;
  fs.readFileSync(f, 'utf8').split('\n').forEach(function (line) {
    line = line.trim();
    if (!line || line[0] === '#') return;
    var src = line.split(/\s+/)[0];
    REDIRECT_SOURCES.add(src.replace(/\/$/, '') || '/');
  });
})();
function fileForUrl(u) {
  var clean = u.split('#')[0].split('?')[0];
  if (clean === '/') return 'index.html';
  var rel = clean.replace(/^\//, '');
  var cands = /\/$/.test(rel) ? [rel + 'index.html'] : [rel + '.html', rel + '/index.html'];
  for (var i = 0; i < cands.length; i++) if (fs.existsSync(path.join(ROOT, cands[i]))) return cands[i];
  return null;
}
// Pages the SEO plan merges into another URL (301 pending in _redirects). Never link
// them, so the review pages don't depend on the redirect landing first.
//   /blog/fastest-payout-prop-firms -> /best/best-prop-firms-fast-payouts
const MERGED = new Set(['/blog/fastest-payout-prop-firms']);
const _existsCache = {};
function exists(u) {
  if (u in _existsCache) return _existsCache[u];
  var rel = fileForUrl(u), ok = false;
  if (MERGED.has(u.split('#')[0].replace(/\/$/, ''))) rel = null;
  if (rel) {
    var key = u.split('#')[0].replace(/\/$/, '') || '/';
    if (!REDIRECT_SOURCES.has(key) && !REDIRECT_SOURCES.has(key + '.html')) {
      var head = fs.readFileSync(path.join(ROOT, rel), 'utf8').slice(0, 6000);
      ok = !/<meta name="robots" content="[^"]*noindex/i.test(head);
    }
  }
  _existsCache[u] = ok;
  return ok;
}
function L(u, text) { return exists(u) ? '<a href="' + u + '">' + text + '</a>' : text; }   // link or plain text
function IF(u, html) { return exists(u) ? html : ''; }                                          // whole fragment only if the page exists
function decode(s) {
  return String(s).replace(/&nbsp;/g, ' ').replace(/&rsquo;|&#8217;/g, '’').replace(/&lsquo;/g, '‘')
    .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&middot;/g, '·').replace(/&rarr;/g, '→')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function plain(html) { return decode(String(html).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(); }
function readH1(rel) {
  try {
    var m = fs.readFileSync(path.join(ROOT, rel), 'utf8').match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    return m ? plain(m[1]).replace(/\.$/, '') : '';
  } catch (e) { return ''; }
}

// ---------------------------------------------------------------------------
// HTML helpers
// ---------------------------------------------------------------------------
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escAttr(s) { return esc(s).replace(/"/g, '&quot;'); }
function amp(s) { return String(s == null ? '' : s).replace(/&(?![a-z#0-9]+;)/gi, '&amp;'); } // firms.js strings -> HTML text
function money(s) { return String(s || '').match(/\$[\d,]+(?:\.\d+)?K?/g) || []; }
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s(\/—-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); })
    .replace(/\bEod\b/g, 'EOD').replace(/\bPro\+/g, 'PRO+').replace(/\b(\d+)k\b/g, '$1K');
}
function table(head, rows, opts) {
  opts = opts || {};
  var stack = opts.stack === true || (opts.stack !== false && !opts.cls && head.length <= 4);   // text tables stack into cards on phones
  var h = '<div class="table-wrap' + (stack ? ' fx-stack-wrap' : '') + '"><table class="data' + (opts.cls ? ' ' + opts.cls : '') + (stack ? ' fx-stack' : '') + '">';
  if (opts.caption) h += '<caption class="fx-vh">' + opts.caption + '</caption>';
  h += '<thead><tr>' + head.map(function (c, i) {
    var id = opts.colIds && opts.colIds[i] ? ' id="' + opts.colIds[i] + '"' : '';
    return '<th scope="col"' + id + '>' + c + '</th>';
  }).join('') + '</tr></thead><tbody>';
  h += rows.map(function (r) {
    return '<tr>' + r.map(function (c, i) {
      return i === 0 && opts.rowHeads !== false ? '<th scope="row">' + c + '</th>' : '<td' + (stack ? ' data-label="' + escAttr(plain(head[i])) + '"' : '') + '>' + c + '</td>';
    }).join('') + '</tr>';
  }).join('');
  return h + '</tbody></table></div>';
}
function note(html) { return '<p class="fx-note">' + html + '</p>'; }
function prose(parts) { return '<div class="fx-prose">' + parts.join('') + '</div>'; }
function p(html) { return '<p>' + html + '</p>'; }
function ul(items) { return '<ul>' + items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>'; }
function h3(html) { return '<h3 class="fx-h3">' + html + '</h3>'; }
function jsonLd(obj) { return '<script type="application/ld+json">\n' + JSON.stringify(obj).replace(/</g, '\\u003c') + '\n</script>'; }

// --- firms.js accessors (warn loudly instead of printing stale text) ---
var WARN = [];
function S(f, i, key) {
  var pl = (f.plansSummary || [])[i];
  var v = pl && pl.rules && pl.rules[key];
  if (v == null) { WARN.push(f.slug + ': plansSummary[' + i + '] has no "' + key + '"'); return '—'; }
  return v;
}
function DP(f, planRe, labelRe) {
  var pl = (f.plansDetailed || []).filter(function (x) { return planRe.test(x.name); })[0];
  var row = pl && (pl.rules || []).filter(function (r) { return labelRe.test(r[0]); })[0];
  if (!row) { WARN.push(f.slug + ': plansDetailed ' + planRe + ' has no ' + labelRe); return '—'; }
  return row[1];
}
// plan attributes derived from plansSummary (used for guide relevance + /firms/ best-for table)
//   noDll / noCons    : no DLL / no consistency rule at SOME stage of some plan
//   noDllAll / noConsAll : none at ANY stage of some plan
// Plans that exist but are not in plansSummary yet (firms.js note only):
const EXTRA_ATTRS = {
  'fundednext': { instant: true },     // FundedNext Direct (50K-150K); also derived from plansSummary since Nov 30, 2026
  'vest-capital': { instant: true },   // Vest Instant ($500-$100K); also derived from plansSummary, pinned so a reword can't drop it
  'apex-trader': { instant: true },    // Apex's limited-time $50K Instant Sim Funded (not in plansSummary; /best/ instant list ranks it)
  'lucid-trading': { noDllAll: true }  // Lucid's DLL is on by default but can be switched off for both phases (costs more)
};
// qualifier after a firm's name in the /firms/ "best for" lines, where its plan only qualifies with a condition
const BF_QUAL = {
  noDllAll: { 'lucid-trading': ' (with the DLL switched off, which costs more)' },
  instant: { 'apex-trader': ' ($50K Instant, limited time)' },
  daily: { 'alpha-futures': ' (OPS 002, a limited release)' },
  noConsAll: { 'top-one-futures': ' (X-ZERO, a limited release)' }
};
function attrs(f) {
  var a = { noDll: false, noDllAll: false, daily: false, instant: false, noCons: false, noConsAll: false };
  (f.plansSummary || []).forEach(function (pl) {
    var r = pl.rules || {};
    var dll = String(r['Daily Loss Limit'] || '').trim(), cons = String(r['Consistency Rule'] || '').trim();
    if (/^(none|removed)/i.test(dll)) a.noDll = true;
    if (/^none( at any (stage|size))?$|^none \(eval & qualified\)$|^none \(\d+K\s*[-–]\s*\d+K\)$|^removed across all sizes$/i.test(dll)) a.noDllAll = true;
    if (/daily/i.test(r['Payout Frequency'] || '')) a.daily = true;
    if (/straight|instant/i.test((r['Profit Target'] || '') + ' ' + (r['Min. Trading Days'] || ''))) a.instant = true;
    if (/none|only/i.test(cons) || /^\d+% funded$/i.test(cons)) a.noCons = true;
    if (/^none$/i.test(cons)) a.noConsAll = true;
  });
  Object.assign(a, EXTRA_ATTRS[f.slug] || {});
  return a;
}

// ---------------------------------------------------------------------------
// Generated link blocks (scan the disk at build time)
// ---------------------------------------------------------------------------
function listHtml(dir) {
  var abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs).filter(function (n) { return /\.html$/.test(n) && n !== 'index.html' && n[0] !== '_'; }).sort();
}
function vsPagesFor(slug) {
  var me = vsSlug(slug), out = [];
  listHtml('vs').forEach(function (file) {
    var name = file.replace(/\.html$/, ''), url = '/vs/' + name;
    FIRM_ORDER.forEach(function (o) {
      if (o === slug || !FIRMS[o] || FIRMS[o].live === false) return;
      var other = vsSlug(o);
      if (name === me + '-vs-' + other || name === other + '-vs-' + me) {
        if (exists(url)) out.push({ url: url, other: o, first: name.indexOf(me + '-vs-') === 0 ? slug : o });
      }
    });
  });
  return out;
}
function subpagesFor(slug) {
  var base = BASE_FOR[slug], dir = path.join(FIRMS_DIR, base), out = [];
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return out;
  var name = FIRMS[slug].name;
  var LABEL = {
    'payout-rules': [name + ' payout rules', 'Payout rules'],
    'promo-code': [name + ' promo code', 'Promo code'],
    'which-account-is-best': ['Which ' + name + ' account is best?', 'Account guide']
  };
  fs.readdirSync(dir).sort().forEach(function (n) {
    var sub = n.replace(/\.html$/, '');
    if (n[0] === '_' || sub === 'index') return;
    var url = '/firms/' + base + '/' + sub;
    if (!exists(url)) return;
    var rel = fileForUrl(url);
    var lab = LABEL[sub] || [readH1(rel) || titleCase(sub.replace(/-/g, ' ')), 'Guide'];
    out.push({ url: url, sub: sub, title: lab[0], kind: lab[1], h1: readH1(rel) });
  });
  var ORDER = ['payout-rules', 'which-account-is-best', 'promo-code'];
  return out.sort(function (a, b) { return (ORDER.indexOf(a.sub) + 1 || 9) - (ORDER.indexOf(b.sub) + 1 || 9); });
}
function sub(slug, name) { return '/firms/' + BASE_FOR[slug] + '/' + name; }
function tokens(name) { return '-' + name + '-'; }
function firmOfSlug(name) {
  var hit = null;
  Object.keys(FIRM_KEYS).forEach(function (s) {
    FIRM_KEYS[s].forEach(function (k) { if (tokens(name).indexOf('-' + k + '-') >= 0) hit = s; });
  });
  return hit;
}
// topic of a guide slug: first match wins (calculator before drawdown etc.)
const TOPICS = [
  ['calculator', /calculator/, 72],
  ['consistency', /consistency/, 90],
  ['drawdown', /drawdown/, 85],
  ['dll', /daily-loss-limit/, 80],
  ['news', /news/, 78],
  ['payout', /payout/, 75],
  ['instant', /instant-funding/, 70],
  ['accounts', /how-many|max-accounts/, 68],
  ['cost', /cost|cheapest/, 60],
  ['pass', /how-to-pass|evaluation/, 55],
  ['beginner', /beginner/, 50],
  ['platforms', /platform/, 45],
  ['legit', /worth-it|actually-pay|legit/, 42],
  ['rules', /rule/, 40]
];
function topicOf(name) { for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i][1].test(name)) return TOPICS[i]; return ['other', /x/, 30]; }
// true when the /best/ page carries a ranked card for this firm (e.g. Apex on the fast-payouts list)
function rankedOn(url, slug) {
  try { return new RegExp('class="rank-card[^"]*" data-firm="' + slug + '"').test(fs.readFileSync(path.join(ROOT, fileForUrl(url)), 'utf8')); } catch (e) { return false; }
}
function guidesFor(slug, f) {
  var a = attrs(f), list = [];
  [['blog', 'Guide'], ['best', 'Ranked list'], ['tools', 'Free tool']].forEach(function (d) {
    listHtml(d[0]).forEach(function (file) {
      var name = file.replace(/\.html$/, ''), url = '/' + d[0] + '/' + name;
      if (!exists(url)) return;
      var owner = firmOfSlug(name);
      if (owner && owner !== slug) return;                       // about another firm
      // a multi-asset firm links only the /best/ lists that feature it, skips futures-only guides,
      // and puts pages that cover it first
      var mentions = false;
      if (isMulti(slug) && owner !== slug) {
        mentions = fs.readFileSync(path.join(ROOT, fileForUrl(url)), 'utf8').indexOf('href="' + PATH_FOR[slug] + '"') >= 0;
        if (d[0] === 'best' ? !mentions : /futures|tradovate|ninjatrader/.test(name)) return;
      }
      // /best/ lists only where the firm actually has a qualifying plan, or is one of the list's ranked picks
      if (d[0] === 'best' && !rankedOn(url, slug)) {
        if (/no-daily-loss|no-dll/.test(name) && !a.noDll) return;
        if (/fast-payout|daily-payout/.test(name) && !a.daily) return;
        if (/instant/.test(name) && !a.instant) return;
        if (/no-consistency/.test(name) && !a.noCons) return;
      }
      var t = topicOf(name);
      list.push({ url: url, kind: d[1], title: readH1(fileForUrl(url)) || titleCase(name.replace(/-/g, ' ')),
        topic: t[0], score: owner ? 100 : t[2] + (mentions ? 20 : 0), own: !!owner });
    });
  });
  // a firm-specific guide replaces the generic one on the same topic (Apex drawdown)
  var ownTopics = list.filter(function (g) { return g.own; }).map(function (g) { return g.topic; });
  list = list.filter(function (g) { return g.own || ownTopics.indexOf(g.topic) < 0; });
  list.forEach(function (g) { if (g.kind === 'Free tool') g.score += 10; });
  list.sort(function (x, y) { return y.score - x.score || x.url.localeCompare(y.url); });
  // at most 2 links per topic so one subject can't crowd out the rest
  var perTopic = {}, out = [];
  list.forEach(function (g) {
    var k = g.own ? 'own:' + g.url : g.topic;
    perTopic[k] = (perTopic[k] || 0) + 1;
    if (perTopic[k] <= 2 && out.length < 10) out.push(g);
  });
  return out;
}
function linkCard(url, kind, title, extraCls, img) {
  return '<a class="fx-link' + (extraCls ? ' ' + extraCls : '') + '" href="' + url + '">' +
    (img ? '<img src="' + img + '" alt="" loading="lazy">' : '') +
    '<span><span class="fx-link-kind">' + kind + '</span><span class="fx-link-title">' + amp(title) + '</span></span></a>';
}
function relatedBlock(slug, f) {
  var vs = vsPagesFor(slug), subs = subpagesFor(slug), guides = guidesFor(slug, f), out = '';
  var cmp = vs.map(function (v) {
    var a = v.first === slug ? f : FIRMS[v.other], b = v.first === slug ? FIRMS[v.other] : f;
    return linkCard(v.url, 'Head-to-head', a.name + ' vs ' + b.name, 'fx-vs', FIRMS[v.other].logo);
  });
  if (exists('/vs/')) cmp.push(linkCard('/vs/', 'Every comparison', 'All prop firm head-to-heads'));
  cmp.push(linkCard('/compare', 'All ' + liveSlugs().length + ' firms', 'Compare every plan side by side'));
  out += '<h3 class="fx-h3" id="compare-' + slug + '">Compare ' + amp(f.name) + '</h3><div class="fx-links">' + cmp.join('') + '</div>';
  var g = subs.map(function (s) { return linkCard(s.url, s.kind, s.title); })
    .concat(guides.map(function (x) { return linkCard(x.url, x.kind, x.title); }));
  if (g.length) out += '<h3 class="fx-h3">Guides for ' + amp(f.name) + (/trader$/i.test(f.name) ? ' accounts' : ' traders') + '</h3><div class="fx-links">' + g.join('') + '</div>';
  return out;
}

// ---------------------------------------------------------------------------
// Shared page links used inside the editorial copy (all exists()-checked)
// ---------------------------------------------------------------------------
const U = {
  news: '/blog/prop-firm-news-trading-rules', cons: '/blog/prop-firm-consistency-rules',
  consCalc: '/tools/prop-firm-consistency-calculator', dd: '/blog/prop-firm-drawdown-explained',
  ddCalc: '/tools/prop-firm-drawdown-calculator', dll: '/blog/what-is-a-daily-loss-limit',
  accounts: '/blog/how-many-prop-firm-accounts-can-you-have', payoutsWork: '/blog/how-prop-firm-payouts-work',
  caps: '/blog/prop-firm-payout-caps', cost: '/blog/how-much-do-prop-firm-challenges-cost',
  apexDd: '/blog/apex-drawdown-explained', instantBest: '/best/best-instant-funding-futures-prop-firms',
  noConsBest: '/best/best-prop-firms-no-consistency-rule', noDllBest: '/best/best-prop-firms-no-daily-loss-limit',
  fastBest: '/best/best-prop-firms-fast-payouts', payouts: '/payouts', audit: '/audit-log',
  method: '/methodology', deals: '/deals', compare: '/compare', worth: '/blog/are-futures-prop-firms-worth-it',
  makeMoney: '/blog/how-do-prop-firms-make-money', firms: '/firms/'
};
function consLinks() {
  return [L(U.cons, 'how consistency rules work'), IF(U.consCalc, ' · <a href="' + U.consCalc + '">consistency calculator</a>')].join('');
}
// FAQ pointers to the pages that own these queries (cannibalisation map): the firm FAQ
// gives the one-line answer, the guide owns the topic.
function accountsLink() { return IF(U.accounts, ' See <a href="' + U.accounts + '">account limits at every firm</a>.'); }
function newsLink() { return exists(U.news) ? ' See our <a href="' + U.news + '">news trading rules</a>.' : ''; }
// Owner rule: only code CHAMP. The tip never names, recommends or compares a firm's own public code.
function codeTips(f) {
  // Vest and MFF fill in CHAMP themselves when opened through our link (Dec 29, 2026 checks); typing it is the fallback
  if (f && (f.slug === 'vest-capital' || f.slug === 'my-funded-futures')) return '<strong>Code not working?</strong> Start from our link: it fills in CHAMP for you. If the code box is empty, type CHAMP in capitals with no spaces. ' +
    'Firms also run their own sales, so check the total on the checkout page before you pay. ' + L(U.deals, 'Every code we list') + '.';
  return '<strong>Code not working?</strong> Type CHAMP in capitals with no spaces and start from our link so the referral is attached. ' +
    'Firms also run their own sales, so check the total on the checkout page before you pay. ' + L(U.deals, 'Every code we list') + '.';
}
// a citation link to a firm's own page (evidence, not a CTA: no affiliate link, no sponsored rel)
function cite(u, t) { return '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>'; }
// a changelog source: linked when it is a help-center, docs or terms page; a firm's sales page (homepage, plan page)
// is named as text instead, so the only buttons and links into a firm's store are the affiliate CTAs
function sourceRef(u) {
  return /help|support|docs\.|zendesk|terms|privacy|faq|articles/i.test(u) ? cite(u, 'Source') : 'Source: ' + esc(u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) + '.';
}
// dollar values from a firms.js string: vals(s) all, vals(s, 4) the first four
function vals(s, n) { var m = money(s); return n ? m.slice(0, n) : m; }
function usdNum(s) { var m = String(s).match(/\$([\d,.]+)(K?)/); return m ? parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1) : 0; }
function usd(n) { n = Math.round(n * 100) / 100; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
function andList(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : (a[0] || ''); }   // no Oxford comma

// The firm's promo-code subpage (tools/build-firm-subpages.js) once it is on disk. The review's promo section
// becomes "<Firm> prices" then, so the subpage owns the "<firm> promo code" query.
function promoUrl(slug) { return sub(slug, 'promo-code'); }
function promoLink(slug, f, text) { return IF(promoUrl(slug), '<a href="' + promoUrl(slug) + '">' + (text || amp(f.name) + ' promo code') + '</a>'); }
function promoHead(slug, f) {
  var has = exists(promoUrl(slug));
  return { nav: has ? 'Prices' : 'Promo code', h2: has ? amp(f.name) + ' prices' : amp(f.name) + ' promo code and prices' };
}
// MFF has no site-wide CHAMP figure, but its promo section reports one dated checkout observation, so "we haven't
// confirmed the amount" would contradict that line (owner rule 3: the observation appears only there and on its promo page)
const MFF_NOFIG = 'We don’t publish a fixed CHAMP figure for My Funded Futures: through our link MFF fills in code CHAMP at checkout, and the price it gives can change, so check the total before you pay.';
// Top One: no site-wide figure either, but its checkout shows the price with CHAMP before you open an account
// (Dec 29, 2026), so "we haven't confirmed" / "can't see it without an account" would be wrong
const TOP1_NOFIG = 'We don’t publish a fixed CHAMP figure for Top One Futures: its checkout shows the price with the code before you open an account, and the amount can change with Top One’s own sales, so check the total there before you pay.';
const NOFIG_LINE = { 'my-funded-futures': MFF_NOFIG, 'top-one-futures': TOP1_NOFIG };
// opening answer of every promo section: the confirmed figure with its basis and date, or neutral wording
function promoAnswer(slug, f, tail) {
  if (pending(f)) return 'PropChamps doesn’t have a code for ' + amp(f.name) + ' yet, so you pay the list price.' + (tail ? ' ' + tail : '');
  return (confirmed(f) ? champLine(f) : 'Use code ' + esc(promoCode(f)) + ' at checkout. ' + (NOFIG_LINE[slug] || 'We haven’t confirmed the amount it takes off, so check the total on the checkout page before you pay.')) +
    (tail ? ' ' + tail : '');
}
// CTA row inside a section: the affiliate button, a copy button and the commission line (owner rules 2 and 6)
function ctaRow(slug, f) {
  if (pending(f)) return '';
  var label = confirmed(f) ? 'Get ' + esc(ctaFigure(f)) + ' at ' + esc(SHORT[slug] || f.name) : 'Visit ' + esc(f.name);
  return '<div class="fx-cta-row"><a class="btn-primary" href="' + escAttr(f.affiliateUrl) + '" target="_blank" rel="sponsored noopener">' + label + ' ' + ARROW + '</a>' +
    '<a class="btn-text js-copy-champ" href="#">Copy code ' + esc(promoCode(f)) + '</a></div><p class="fx-disclose">' + disclose(slug) + '</p>';
}
// the close of every promo section: code tips, the promo-code subpage, the CTA row
function promoFoot(slug, f) {
  return prose([p(codeTips(f) + (exists(promoUrl(slug)) ? ' Code CHAMP plan by plan: ' + promoLink(slug, f) + '.' : ''))]) + ctaRow(slug, f);
}
// "What changed": every data/changelog.js entry on the newest date logged for the firm (max 7, none superseded).
// Promo entries are left out for a firm without a confirmed CHAMP figure (they would name old percentages);
// /audit-log keeps every entry.
function changesSection(slug, f) {
  var mine = LOG.filter(function (e) { return e.firm === slug && !e.superseded && (confirmed(f) || e.category !== 'promo'); });
  if (!mine.length) return null;
  var d = mine[0].date, list = mine.filter(function (e) { return e.date === d; }).slice(0, 7);
  function t(s) { return amp(String(s || '').trim().replace(/\.$/, '')); }
  return {
    id: 'changes', nav: 'What changed', eyebrow: 'Changes', h2: 'What changed at ' + amp(f.name),
    answer: 'We re-checked ' + amp(f.name) + ' against its own site and help center on ' + longDate(d) + ' and logged ' +
      (list.length === 1 ? 'this change' : 'these ' + list.length + ' changes') + '. Each one is dated and sourced in our ' + L(U.audit, 'audit log') + '.',
    body: prose([ul(list.map(function (e) {
      return '<strong>' + t(e.headline) + '.</strong>' + (e.correction ? ' <em>A correction to our own data.</em>' : '') +
        (e.was ? ' Before: ' + t(e.was) + '.' : '') + ' Now: ' + t(e.is) + '.' + (e.note ? ' ' + t(e.note) + '.' : '') +
        (e.source ? ' ' + sourceRef(e.source) : '');
    }))])
  };
}

// ---------------------------------------------------------------------------
// EDITORIAL CONTENT per firm. Numbers come from data/firms.js (tables) or the
// Dec 28-29, 2026 re-check recorded in the firms.js header and data/changelog.js
// (prose). Estimates (payout counts/averages/medians) are never stated here.
// CHAMP wording always goes through champLine()/promoAnswer()/ctaRow(), never a hard-coded figure.
// The "What changed" section is added by the build loop from data/changelog.js (changesAt sets its position).
// ---------------------------------------------------------------------------
const CONTENT = {};

/* ============================== LUCID ============================== */
CONTENT['lucid-trading'] = function (f) {
  var slug = 'lucid-trading', which = sub(slug, 'which-account-is-best');
  var proAll = vals(DP(f, /^Lucid Pro/, /^One-Time Price/)), pro = proAll.slice(0, 4), proOff = proAll.slice(4, 8);
  var flex = vals(DP(f, /^Lucid Flex/, /^One-Time Price/), 4);
  var dailyAll = vals(DP(f, /^Lucid Daily/, /^One-Time Price/)), daily = dailyAll.slice(0, 4), dailyDef = dailyAll.slice(4, 8);
  var direct = vals(DP(f, /^Lucid Direct/, /^One-Time Price/), 4);
  var proC = vals(DP(f, /^Lucid Pro/, /^Price \(w\/ CHAMP\)/)), flexC = vals(DP(f, /^Lucid Flex/, /^Price \(w\/ CHAMP\)/));
  var dailyC = vals(DP(f, /^Lucid Daily/, /^Price \(w\/ CHAMP\)/)), directC = vals(DP(f, /^Lucid Direct/, /^Price \(w\/ CHAMP\)/));
  [pro, proOff, flex, daily, dailyDef, direct, proC, flexC, dailyC, directC].forEach(function (a, k) {
    if (a.length !== 4) WARN.push('lucid-trading: price list ' + k + ' has ' + a.length + ' values, not 4');
  });
  var champ = confirmed(f);
  var vsLinks = [['/vs/apex-trader-funding-vs-lucid-trading', 'Lucid vs Apex'], ['/vs/lucid-trading-vs-tradeify', 'Lucid vs Tradeify']]
    .filter(function (x) { return exists(x[0]); }).map(function (x) { return '<a href="' + x[0] + '">' + x[1] + '</a>'; });
  var ph = promoHead(slug, f);
  return {
    title: 'Lucid Trading Review ' + YEAR + ': Is It Legit? Rules & Prices',
    meta: 'Is Lucid Trading legit? We re-checked Pro, Flex, Daily & Direct on Dec 29, 2026: 90/10 split, $500 min payout, DLL on/off prices.' + metaCode(f),
    h1: ['Lucid Trading', 'Review (' + YEAR + ')', ': Is It Legit? Pro, Flex, Daily &amp; Direct'],
    source: 'Lucid’s help center and site',
    changesAt: 1,
    chooser: {
      // 'which lucid account is best' belongs to the subpage once it exists
      h2: exists(which) ? 'Lucid Trading plans at a glance' : 'Which Lucid account? Pro vs Flex vs Daily vs Direct',
      intro: 'All four paths are one-time fees and pay a 90/10 split with a $500 minimum payout. They differ in the evaluation, the consistency rule and how often you can get paid.' +
        IF(which, ' Full guide: <a href="' + which + '">which Lucid account is best</a>.'),
      plans: [
        { i: 0, id: 'lucid-pro', label: 'Lucid Pro', price: pro.join(' / ') },
        { i: 1, id: 'lucid-flex', label: 'Lucid Flex', price: flex.join(' / ') },
        { i: 2, id: 'lucid-daily', label: 'Lucid Daily', price: 'From ' + daily.join(' / ') },
        { i: 3, id: 'lucid-direct', label: 'Lucid Direct', price: direct.join(' / ') }
      ],
      priceLabel: 'One-time list price (DLL on)',
      priceNote: 'Lucid’s list prices with the daily loss limit on (its default and cheaper build), read on its site on Dec 29, 2026; Lucid repriced Pro, Flex and Daily on Dec 15-16, 2026. Daily is priced by the options you pick; the row shows the cheapest build.' +
        (champ ? ' ' + champLine(f) + ' At 50% off, Pro 50K would come to ' + proC[1] + ' (our arithmetic on the new list price).' : ''),
      picks: [
        ['lucid-pro', 'Pick Pro if', 'you want a 1-day pass (no consistency rule in the evaluation) and payout caps that rise after your first payout.'],
        ['lucid-flex', 'Pick Flex if', 'you want a lower price than Pro, no consistency rule once funded and a payout after 5 profit days, with no buffer to build first.'],
        ['lucid-daily', 'Pick Daily if', 'you want to request payouts every day with no per-payout cap and can stay flat through red-folder news. You build the evaluation yourself, including a 30% consistency option and an end-of-day funded drawdown.'],
        ['lucid-direct', 'Pick Direct if', 'you would rather pay once to skip the evaluation and can live with a 20% consistency rule.']
      ]
    },
    sections: [
      {
        id: 'legit', nav: 'Is it legit?', eyebrow: 'Trust', h2: 'Is Lucid Trading legit?',
        answer: 'Lucid Trading publishes its full rulebook in a public help center, and that is what we check it against: four account paths, a 90/10 split and a $500 minimum payout on every path, with approved payouts sent within 2 business days. We re-read it on Dec 29, 2026. We have not verified a Lucid payout total, so we don’t quote one.',
        body: prose([
          h3('What we can verify'),
          ul([
            'Payout terms: 90/10 on every path, a $500 minimum and funds sent within 2 business days of approval. Lucid’s payout-methods article (updated Dec 18, 2026) lists Plaid (instant, US), WorkMarket by ADP (US and international, bank or PayPal) and Echlon instant bank transfers for international traders (a staged rollout). Crypto is no longer listed there.',
            'Pricing: every Lucid account is a one-time fee with no monthly rebilling, and activation is free on Pro, Flex and Daily.',
            'A route past the simulated stage: after 5 payouts on Pro, Flex or Direct (or Daily’s max daily sim profit) you enter Lucid’s live review, and Lucid offers a cashout instead of going live: 50% of the live starting balance, paid at 90/10.'
          ]),
          h3('What to know before you buy'),
          ul([
            'Funded accounts are simulated, as at most futures prop firms, and the move to a live account is at Lucid’s discretion.',
            'Rule breaks cost money: a news violation blocks on-demand payouts for 30 days, an account flagged for hedging is reset to the prior day’s balance; microscalping (over 50% of profit from trades held 5 seconds or less) and HFT are prohibited.',
            'An account with no $1 of net P&amp;L in 30 days is deleted, and Lucid keeps a list of restricted countries in its help center.',
            'Lucid’s own pages don’t always agree: they conflict on whether the LucidScale DLL applies to Flex, and its funded overviews say there are no payout caps while its payout articles list them (we follow the payout articles).'
          ]),
          h3('What we haven’t verified'),
          p('A payout total. The figures on Lucid’s homepage are its own marketing claims, so we don’t treat them as a verified total. We track what we can verify on our ' + L(U.payouts, 'payout tracker') + ' and log every rule change in the ' + L(U.audit, 'audit log') + '.' +
            (vsLinks.length ? ' Compare it head to head: ' + vsLinks.join(' · ') + '.' : ''))
        ])
      },
      {
        id: 'payouts', nav: 'Payout rules', eyebrow: 'Payouts', h2: 'Payout rules at a glance',
        answer: 'Every Lucid path pays 90/10 with a $500 minimum, and none has a fixed payout window: you request as soon as the path’s conditions are met, and Lucid sends approved funds within 2 business days. With the DLL on, funded accounts can also request on demand during the session.',
        body: table(['Path', 'When you can request', 'Cap per payout'], [
          ['Pro', 'Profit goal for the cycle ($250 / $500 / $750 / $1,000), the 40% consistency rule and a balance above the buffer: a $500 request needs $26,600 / $52,600 / $103,600 / $155,100', '$1,000 / $2,000 / $2,500 / $3,000 on the 1st, then $1,500 / $2,500 / $3,000 / $3,500'],
          ['Flex', '5 profit days of $100 / $150 / $200 / $250 in the cycle; no buffer. The drawdown locks at start + $100 once you request', '50% of profit, up to $1,000 / $2,000 / $2,500 / $3,000'],
          ['Daily', 'Any day, from profit above the buffer ($26,100 / $52,100 / $103,100 / $154,600), with positive net profit since the last payout; several requests per session with the DLL on', 'No per-payout cap. Reaching the max daily sim profit ($6K / $8K / $10K / $12K) moves you to live review'],
          ['Direct', 'Profit goal since the last payout ($1,500 / $3,000 / $6,000 / $9,000 first, then $1,250 / $2,500 / $3,500 / $4,500) plus 20% consistency', '$1,000 / $2,000 / $2,500 / $3,000 (payouts 1-3), then $1,000 / $2,500 / $3,000 / $3,500']
        ], { caption: 'Lucid payout rules by path, 25K / 50K / 100K / 150K' }) +
          note('Sizes 25K / 50K / 100K / 150K, from Lucid’s help center and site, Dec 29, 2026. With the DLL on, funded accounts can request on demand from 6:00 PM to 3:45 PM ET (trading pauses for the day after an intraday request on Pro and Flex); with it off, payouts follow the end-of-day schedule. After payout 5 on Pro, Flex or Direct you move to Lucid’s live review; a move to live from Daily pays sim profit above the buffer up to $15,000 in total. ' +
            IF(sub(slug, 'payout-rules'), 'Full detail: <a href="' + sub(slug, 'payout-rules') + '">Lucid Trading payout rules</a>.'))
      },
      {
        id: 'consistency', nav: 'Consistency', eyebrow: 'Consistency', h2: 'Lucid consistency rule',
        answer: 'It depends on the path. Pro has no consistency rule in the evaluation and 40% once funded. Flex uses 40% in the evaluation (50% with a paid add-on) and none once funded. Daily lets you pick 30%, 40% or 50% for the evaluation and has none once funded. Direct uses 20%.',
        body: prose([
          p('Lucid checks the rule at payout time: your largest day divided by the account’s profit. On Pro it resets after each payout. In our arithmetic, an $800 best day on Pro means you need at least $2,000 of cycle profit before you can request ($800 ÷ 40%), and on Direct a $500 best day needs $2,500 ($500 ÷ 20%).'),
          p('On Daily, the 30% option is cheaper but only comes with an end-of-day evaluation and an end-of-day funded drawdown, and the 50% add-on isn’t available with an end-of-day funded drawdown. Pro accounts bought or reset before 11/28/2025 keep the older terms: 35% consistency and 100% of the first $10K. Because the rule is checked when you request a payout, going over it delays that payout until more profitable days bring the ratio down (our reading of Lucid’s rule).'),
          p('More: ' + consLinks() + '.')
        ])
      },
      {
        id: 'drawdown', nav: 'Drawdown & DLL', eyebrow: 'Drawdown', h2: 'Drawdown and the daily loss limit',
        answer: 'Pro, Flex and Direct use an end-of-day (EOD) drawdown. Daily lets you pick EOD or intraday for the evaluation; a funded Daily account is intraday by default, and with an EOD evaluation you can pick an EOD funded drawdown for a higher price. On Pro, Flex and Daily the daily loss limit is a choice at purchase, and on is Lucid’s default and the cheaper build. Direct has a fixed one.',
        body: table(['Path', 'Max drawdown', 'Drawdown type', 'Daily loss limit'], [0, 1, 2, 3].map(function (i) {
          return [titleCase(f.plansSummary[i].name), amp(S(f, i, 'Max Drawdown')), amp(S(f, i, 'Drawdown Type')), amp(S(f, i, 'Daily Loss Limit'))];
        }), { caption: 'Lucid drawdown and DLL by path' }) +
          prose([p('With the DLL on ($600 / $1,200 / $1,800 / $2,700 on Pro, Flex and Daily, Pro 25K included), funded accounts can request payouts on demand. Switching it off costs more (Pro 25K-150K: ' + proOff.join(' / ') + ' list instead of ' + pro.join(' / ') + ') and moves payouts to the end-of-day schedule. Above the initial trail, Pro funded accounts and Direct 50K+ switch to the LucidScale DLL, which Lucid sets at 60% of your peak end-of-day balance; Daily keeps its fixed DLL, and Lucid’s own pages conflict on whether LucidScale applies to Flex. ' +
            L(U.dll, 'What a daily loss limit is') + ' · ' + L(U.dd, 'EOD vs intraday drawdown') + IF(U.ddCalc, ' · <a href="' + U.ddCalc + '">drawdown calculator</a>') + '.')])
      },
      {
        id: 'news', nav: 'News', eyebrow: 'News & hours', h2: 'Lucid news trading and session hours',
        answer: 'Pro, Flex and Direct let you trade through news (you carry the slippage risk). LucidDaily does not: trading red-folder USD news on a funded Daily account is a hard breach, so be flat from 1 minute before to 1 minute after. Since Nov 16, 2026, a news violation also blocks on-demand payouts for 30 days.',
        body: prose([p('Pro, Flex and Direct positions must be flat by 4:45 PM EST. Compare other firms in our ' + L(U.news, 'news trading rules by firm') + '.')])
      },
      {
        id: 'accounts', nav: 'Accounts', eyebrow: 'Limits', h2: 'How many Lucid accounts can you have?',
        answer: 'Up to 10 Lucid accounts per household in total, evaluations and funded together, of which at most 5 can be funded, with every Lucid funded type counted together (for example 3 Direct + 2 Pro). Up to 5 accounts can be live.',
        body: prose([p('Automated trading systems and trade copiers are permitted across your own accounts. Hedging, microscalping and HFT are prohibited. If one household member is live, the others may not trade sim accounts. ' + IF(U.accounts, '<a href="' + U.accounts + '">Account limits at every firm</a>.'))])
      },
      {
        id: 'promo-code', nav: ph.nav, eyebrow: 'Prices & code', h2: ph.h2,
        answer: promoAnswer(slug, f, 'Lucid’s list prices' + (champ ? ' and what they come to with the code:' : ':')),
        body: table(['Path', '25K', '50K', '100K', '150K'], [
          ['Pro · list (DLL on)'].concat(pro)
        ].concat(champ ? [['Pro · with CHAMP'].concat(proC)] : [], [
          ['Flex · list (DLL on)'].concat(flex)
        ], champ ? [['Flex · with CHAMP'].concat(flexC)] : [], [
          ['Daily · list, from'].concat(daily)
        ], champ ? [['Daily · with CHAMP, from'].concat(dailyC)] : [], [
          ['Direct · list (one-time)'].concat(direct)
        ], champ ? [['Direct · with CHAMP'].concat(directC)] : []), { caption: 'Lucid list prices' + (champ ? ' and prices with CHAMP' : '') }) +
          table(['Path', 'Reset fee (25K / 50K / 100K / 150K)'], [
            ['Pro', amp(S(f, 0, 'Reset Fee')).replace(/ · /g, ' / ') + ' with the DLL on'],
            ['Flex', amp(S(f, 1, 'Reset Fee')).replace(/ · /g, ' / ') + ' (DLL on, 40%)'],
            ['Daily', amp(S(f, 2, 'Reset Fee')).replace(/ · /g, ' / ') + ' (cheapest build)'],
            ['Direct', 'None (straight to funded)']
          ], { caption: 'Lucid reset fees' }) +
          note('Lucid’s list prices with the DLL on, read on its site on Dec 29, 2026 (repriced Dec 15-16, 2026)' + (champ ? '; “with CHAMP” is our arithmetic at 50% off on those prices, rounded to the cent (our checkout check was on Nov 30, before the repricing, so confirm the total at checkout)' : '') + '. Daily rows are the cheapest build (intraday evaluation and funded, DLL on, 40% consistency); Lucid’s default Daily build is ' + dailyDef.join(' / ') + ' list. Turning the DLL off or adding the 50% consistency option costs more. Activation is free on Pro, Flex and Daily; Direct is one payment.') +
          promoFoot(slug, f)
      }
    ],
    faq: [
      { q: 'Is Lucid Trading legit?', a: 'Lucid publishes its full rulebook in a public help center, which is what we check it against: four account paths, a 90/10 split and a $500 minimum payout, with approved payouts sent within 2 business days. Its funded accounts are simulated and rule breaks such as hedging or news violations carry penalties. We haven’t verified a Lucid payout total, so we don’t quote one. More in <a href="#legit">Is Lucid Trading legit?</a> above.' },
      { q: 'Which Lucid account is best?', a: 'It depends on how you trade. Pro suits a fast pass with rising payout caps, Flex suits traders who want no consistency rule once funded, Daily suits daily payout requests if you avoid news and Direct skips the evaluation for a higher one-time price. ' + (exists(which) ? '<a href="' + which + '">Which Lucid account is best</a> compares them in depth.' : 'The plan table above compares them side by side.') },
      { q: 'Does Lucid Trading have a daily loss limit?', a: 'On Pro, Flex and Daily it is your choice at purchase: the DLL is on by default ($600 / $1,200 / $1,800 / $2,700, Pro 25K included), and on is the cheaper build and unlocks on-demand payouts; switching it off costs more. Direct has a fixed DLL of $1,200 / $2,100 / $3,000 on 50K-150K and none on 25K. Above the initial trail, Pro funded accounts and Direct 50K+ use the LucidScale DLL.' },
      { q: 'Should I buy Lucid with the DLL on or off?', a: 'On costs less and lets funded accounts request payouts on demand during the session. Off removes the daily limit but costs more (Pro 50K is ' + proOff[1] + ' list instead of ' + pro[1] + ') and moves payouts to the end-of-day schedule. If you rarely lose more than the limit in a day, on is the cheaper choice (our reading of Lucid’s pricing).' },
      { q: 'Does Lucid allow news trading?', a: 'Yes on Pro, Flex and Direct. LucidDaily is the exception: trading red-folder USD news on a funded Daily account is a hard breach, so be flat from 1 minute before to 1 minute after. A news violation also blocks on-demand payouts for 30 days. See our ' + L(U.news, 'news trading rules') + '.' },
      { q: 'Does Lucid charge a monthly or activation fee?', a: 'Neither. Every Lucid account is a one-time fee with no monthly rebilling, and activation is free on Pro, Flex and Daily. Direct is one payment that puts you straight into a funded account.' },
      { q: 'Is there a Lucid Trading promo code?', a: champ
        ? 'Yes: ' + champLine(f) + ' At 50% off, Pro 50K would come to ' + proC[1] + ' against today’s ' + pro[1] + ' list price (our arithmetic). ' + (exists(promoUrl(slug)) ? 'Every plan and size: ' + promoLink(slug, f) + '.' : 'The prices above show every plan and size.')
        : 'Use code CHAMP at checkout; we haven’t confirmed the amount it takes off, so check the total before you pay.' },
      { q: 'How many Lucid accounts can I have?', a: 'Up to 10 Lucid accounts per household in total (evaluations and funded together), of which at most 5 can be funded, with all Lucid funded types counted together. Up to 5 can be live. Trade copiers are allowed across your own accounts.' + accountsLink() },
      { q: 'Is Lucid Black still available?', a: 'No. Lucid Black is discontinued; only existing legacy accounts still run on it. New accounts are Pro, Flex, Daily or Direct.' },
      { q: 'What is LucidMaxx?', a: 'An invite-only program: only traders who have earned LucidMaxx status can buy it. It is now a 2-step program (an evaluation with 40% consistency, then pre-live, then live), and Lucid retired its old tiered LucidMaxx pricing on Oct 4, 2026.' }
    ]
  };
};

/* ============================== ALPHA ============================== */
CONTENT['alpha-futures'] = function (f) {
  var slug = 'alpha-futures', ph = promoHead(slug, f);
  var zero = DP(f, /^Alpha Zero/, /Monthly Price/), std = DP(f, /^Alpha Standard/, /Monthly Price/);
  var adv = DP(f, /^Alpha Advanced/, /Monthly Price/), dir = DP(f, /^Alpha Direct/, /One-Time Price/);
  // limited Alpha OPS releases (open on Dec 29, 2026): one-time fees
  var ops3 = DP(f, /^Alpha OPS 003/, /One-Time Price/), ops2 = DP(f, /^Alpha OPS 002/, /One-Time Price/);
  // "With CHAMP": the first charge in Alpha's own checkout price quote (Dec 29, 2026)
  function wc(re) { return vals(DP(f, re, /^With CHAMP/)); }
  var champ = confirmed(f), zeroC = wc(/^Alpha Zero/), stdC = wc(/^Alpha Standard/), advC = wc(/^Alpha Advanced/), dirC = wc(/^Alpha Direct/);
  var ops3C = wc(/^Alpha OPS 003/), ops2C = wc(/^Alpha OPS 002/);
  [[zeroC, 3], [stdC, 3], [advC, 3], [dirC, 4], [ops3C, 3], [ops2C, 1]].forEach(function (x, k) {
    if (x[0].length !== x[1]) WARN.push('alpha-futures: With CHAMP row ' + k + ' has ' + x[0].length + ' values, not ' + x[1]);
  });
  return {
    title: 'Alpha Futures Review ' + YEAR + ': Rules, Payouts & Prices',
    meta: 'Alpha Futures rules checked Dec 29, 2026: 90% split on every plan, 1-day Zero pass, no DLL on Advanced, up to 4 payouts a month.' + metaCode(f),
    h1: ['Alpha Futures', 'Review (' + YEAR + ')', ': Zero, Standard, Advanced &amp; Direct'],
    source: 'Alpha’s help center and site',
    chooser: {
      // 'alpha zero vs advanced' belongs to the payout-rules subpage once it exists
      h2: exists(sub(slug, 'payout-rules')) ? 'Alpha Futures plans at a glance' : 'Alpha Futures plans compared: Zero vs Standard vs Advanced vs Direct',
      intro: 'Every plan pays 90% from the first payout. Zero, Standard and Advanced are monthly evaluations; Direct is one payment straight to a funded account. Two limited Alpha OPS releases were also open on Dec 29, 2026, both one-time fees: OPS 003 Static (5K-15K, micros, a fixed drawdown) and OPS 002 Alpha Daily (50K, daily payouts).',
      plans: [
        { i: 0, id: 'zero-plan', label: 'Alpha Zero', price: zero + ' a month' },
        { i: 1, id: 'standard-plan', label: 'Alpha Standard', price: std + ' a month' },
        { i: 2, id: 'advanced-plan', label: 'Alpha Advanced', price: adv + ' a month' },
        { i: 3, id: 'direct-plan', label: 'Alpha Direct', price: dir + ' one-time' },
        { i: 4, id: 'ops-003-plan', label: 'OPS 003 Static (limited)', price: ops3 + ' one-time' },
        { i: 5, id: 'ops-002-plan', label: 'OPS 002 Daily (limited)', price: ops2 + ' one-time' }
      ],
      priceLabel: 'List price',
      priceNote: 'List prices on Alpha’s site, checkout and help center, Dec 29, 2026 (Standard rose to ' + std + ' on Dec 18-19, 2026). Monthly billing stops when you pass. Optional add-ons: Standard’s no-consistency add-on (+$70 / +$90 / +$110 a month) and Zero’s No-DLL add-on (+$30 / +$50 / +$70); codes don’t discount either. The OPS releases are limited and can close at any time.' + (champ ? ' ' + champLine(f) : ''),
      picks: [
        ['zero-plan', 'Pick Zero if', 'you want a possible 1-day pass at 25K-100K and can accept a soft daily loss limit (a paid add-on removes it) and the smallest payout caps.'],
        ['standard-plan', 'Pick Standard if', 'you want bigger payout caps ($3,000-$5,000) at a mid price; the evaluation has a 50% consistency rule and 2 minimum days, and an optional add-on removes the qualified consistency rule.'],
        ['advanced-plan', 'Pick Advanced if', 'you want no daily loss limit at any stage, no news restrictions and $15,000 per request; it has the highest monthly price.'],
        ['direct-plan', 'Pick Direct if', 'you want to skip the evaluation with one payment and can work to a 20% consistency rule and a profit target before each withdrawal.'],
        ['ops-003-plan', 'Pick OPS 003 Static if', 'you trade micros on a small account and want a fixed drawdown floor with no consistency rule and no daily loss limit, while this limited release is open.'],
        ['ops-002-plan', 'Pick OPS 002 Daily if', 'you want daily payout requests on a 50K with no daily loss limit, while this limited release is open.']
      ]
    },
    sections: [
      {
        id: 'payouts', nav: 'Payout rules', eyebrow: 'Payouts', h2: 'Payout rules at a glance',
        answer: 'Alpha pays 90% on every plan and says approved requests are paid within five business days. On Zero, Standard and Advanced you can withdraw up to 50% of your profit after 5 winning days of $200 or more since your last request, up to 4 times a month. Direct uses a profit target plus a 20% consistency rule instead, and the limited OPS 002 Alpha Daily pays daily.',
        body: table(['Plan', 'When you can request', 'Minimum', 'Cap per request'], [
          ['Zero', '5 winning days of $200+ since the last request; up to 50% of profit', '$200', '$1,000 / $1,500 / $2,500 (25K-100K)'],
          ['Standard', 'Same 5-winning-day, 50%-of-profit rule', '$500', '$3,000 / $4,000 / $5,000 (50K-150K)'],
          ['Advanced', 'Same 5-winning-day, 50%-of-profit rule', '$1,000', '$15,000 at every size'],
          ['Direct', 'Profit target since the last withdrawal ($1,500 / $3,000 / $6,000 / $9,000 first, then $1,000 / $2,000 / $4,000 / $6,000) and 20% consistency; no winning-day rule', '$500', '$1,000 / $2,000 / $2,500 / $3,000 (25K-150K)'],
          ['OPS 003 Static (limited)', '5 winning days of $100+ since the last request; up to 50% of profit', '$200', '$2,000 / $2,500 / $3,000 (5K-15K)'],
          ['OPS 002 Daily (limited)', 'Daily, from profit above a $1,850 buffer, with $500 net profit between requests', '$500', '$15,000 (50K)']
        ], { caption: 'Alpha Futures payout rules by plan' }) +
          note('From Alpha’s help center and plan pages, Dec 29, 2026. The trader receives 90% of each request, and the max loss limit does not reset when you withdraw. On Zero and Standard qualified accounts your largest day must stay below 40% of net profit since the last request (20% on Direct; Advanced, OPS 003, OPS 002 and Standard with the add-on have no qualified consistency rule); going over pauses payouts but does not breach the account. On OPS 002, $8,000 of daily sim profit moves you to live automatically. Methods: ACH, wire/SWIFT, Wise, Rise. ' +
            IF(sub(slug, 'payout-rules'), 'Full detail: <a href="' + sub(slug, 'payout-rules') + '">Alpha Futures payout rules</a>.'))
      },
      {
        id: 'fees', nav: 'Fees', eyebrow: 'Fees', h2: 'Alpha Futures activation and reset fees',
        answer: 'Alpha charges no activation fee on any plan (Advanced has been $0 since Jul 8, 2026). The monthly subscription stops when you pass, and qualified accounts carry no monthly fee.',
        body: table(['Plan', 'Evaluation reset', 'Qualified reset'], [
          ['Zero (25K-100K)', vals(DP(f, /^Alpha Zero/, /^Evaluation Reset/)).join(' / '), vals(DP(f, /^Alpha Zero/, /^Qualified Reset/)).join(' / ')],
          ['Standard (50K-150K)', vals(DP(f, /^Alpha Standard/, /^Evaluation Reset/)).join(' / '), vals(DP(f, /^Alpha Standard/, /^Qualified Reset/)).join(' / ')],
          ['Advanced (50K-150K)', vals(DP(f, /^Alpha Advanced/, /^Reset Fee/)).join(' / '), 'None'],
          ['Direct (25K-150K)', 'N/A (one-time, no evaluation)', 'N/A'],
          ['OPS 003 Static (5K-15K)', 'No reset', 'No reset'],
          ['OPS 002 Daily (50K)', '$299 (Alpha’s help center)', 'Not stated']
        ], { caption: 'Alpha Futures reset fees' }) +
          note('A qualified reset can be used twice per account, only before your first payout request and only within 7 days of the breach. Add-ons add the same amount to the evaluation reset (Standard’s no-consistency add-on +$70 / +$90 / +$110, Zero’s No-DLL add-on +$30 / +$50 / +$70). Alpha’s help center lists a lower Standard 100K reset than its checkout; the table shows the checkout figure. From Alpha’s checkout, help center and pricing cards, Dec 29, 2026.')
      },
      {
        id: 'rules', nav: 'Trading rules', eyebrow: 'Rules', h2: 'Alpha Futures trading rules',
        answer: 'Alpha’s daily loss limit (the Daily Loss Guard) is a soft lock, not a breach, and the max loss limit trails your end-of-day high until it reaches the starting balance. Every trade must be closed before 4:20 PM ET, and AI, bots and full automation are banned on every account.',
        body: table(['Plan', 'Max position', 'Scaling once qualified'], [
          ['Zero', amp(DP(f, /^Alpha Zero/, /^Max Position/)), amp(DP(f, /^Alpha Zero/, /^Scaling Plan/))],
          ['Standard', amp(DP(f, /^Alpha Standard/, /^Max Position/)), amp(DP(f, /^Alpha Standard/, /^Scaling Plan/))],
          ['Advanced', amp(DP(f, /^Alpha Advanced/, /^Max Position/)), 'None: full contracts from day 1'],
          ['Direct', amp(DP(f, /^Alpha Direct/, /^Max Position/)), 'None'],
          ['OPS 003 Static', amp(DP(f, /^Alpha OPS 003/, /^Max Position/)), 'None'],
          ['OPS 002 Daily', amp(DP(f, /^Alpha OPS 002/, /^Max Position/)), 'None']
        ], { caption: 'Alpha Futures position limits and scaling' }) +
          prose([ul([
            '<strong>Daily Loss Guard:</strong> hitting it flattens your positions and locks the account until the next session at 6 PM ET; the account doesn’t fail. Advanced, OPS 003 and OPS 002 have none, and on new Zero purchases a No-DLL add-on (+$30 / +$50 / +$70) removes it from the evaluation and the qualified account.',
            '<strong>Max loss limit:</strong> trails the end-of-day balance high and stops at the starting balance (a 50K Zero locks at $50,000 once the end-of-day balance reaches $52,000); OPS 003 Static uses a fixed floor instead. Intraday equity that touches it still ends the account.',
            '<strong>Banned:</strong> AI, bots and full automation (semi-automation is fine if you place the trades), HFT above 100 trades a day, tick scalping, hedging (including long NQ against short MNQ), “all or nothing” max-size trading that uses the daily limit as a stop, order-book spamming, several limit orders at the same price, exploiting fills in gapped or illiquid markets, account rolling or stacking, group trading (including shared devices), VPNs and trading within 2% of a CME price limit.',
            '<strong>Activity:</strong> trade at least once every 10 trading days.',
            '<strong>Countries:</strong> Alpha restricts several countries, including China, Turkey, the Philippines, Nigeria, Pakistan, Vietnam and Malaysia; the US is not restricted.'
          ])])
      },
      {
        id: 'news', nav: 'News', eyebrow: 'News', h2: 'Can you trade news on Alpha Futures?',
        answer: 'Yes in every evaluation and on Advanced qualified accounts, with no restrictions. On Zero, Standard and Direct qualified accounts you can hold positions through news, but no order may execute within 2 minutes either side of a red-folder event.',
        body: prose([p('Profit from trades inside that 4-minute window is voided and that payout is denied, so you wait for the next eligible date; repeat violations breach the account. For red-folder speeches the window applies to the listed start time only. Compare firms: ' + L(U.news, 'news trading rules by firm') + '.')])
      },
      {
        id: 'accounts', nav: 'Accounts', eyebrow: 'Limits', h2: 'How many Alpha Futures accounts can you have?',
        answer: 'Qualified-account limits are per plan: Zero 5, Standard 5 (3 if bought before Jul 27, 2026), Direct 5 and Advanced 3, plus OPS 003 5 and OPS 002 3 while those releases are open. Holding any active Advanced qualified account caps your total at 3, and Alpha’s terms cap every user at 5 qualified accounts in total.',
        body: prose([p('Alpha’s own pages conflict on the details (its terms say an active Standard or Advanced account limits you to 3; its help center says only Advanced), so check before you scale up. Alpha allows one username per person and one individual per household. Copying your own trades across accounts in your own name is allowed, including with the Tradecopia copier (an Alpha account can lead or follow your other prop accounts, at your own risk); group and reverse trading are prohibited. ' + IF(U.accounts, '<a href="' + U.accounts + '">Account limits at every firm</a>.'))])
      },
      {
        // '<firm> promo code' belongs to /firms/alpha-futures/promo-code once it exists
        id: 'promo-code', nav: ph.nav, eyebrow: 'Prices & code', h2: ph.h2,
        answer: promoAnswer(slug, f, champ ? 'List prices and the first charge with the code:' : 'List prices before the code:'),
        body: table(['Plan', '25K', '50K', '100K', '150K'], [
          ['Zero (monthly)'].concat(zero.split(' / '), ['—'])
        ].concat(champ ? [['Zero · with CHAMP (40%)'].concat(zeroC, ['—'])] : [], [
          ['Standard (monthly)', '—'].concat(std.split(' / '))
        ], champ ? [['Standard · with CHAMP (50%)', '—'].concat(stdC)] : [], [
          ['Advanced (monthly)', '—'].concat(adv.split(' / '))
        ], champ ? [['Advanced · with CHAMP (50%)', '—'].concat(advC)] : [], [
          ['Direct (one-time)'].concat(dir.split(' / '))
        ], champ ? [['Direct · with CHAMP (50%)'].concat(dirC)] : [], [
          ['OPS 002 Daily (one-time, limited)', '—', ops2, '—', '—']
        ], champ ? [['OPS 002 · with CHAMP (40%)', '—', ops2C[0] || '—', '—', '—']] : []), { caption: 'Alpha Futures list prices' + (champ ? ' and prices with CHAMP' : '') }) +
          note('List prices on Alpha’s site and checkout, Dec 29, 2026' + (champ ? '; “with CHAMP” is the first charge in Alpha’s own checkout price quote that day' : '') + '. OPS 003 Static (limited) is ' + ops3 + ' one-time for 5K / 10K / 15K' + (champ ? ' (' + ops3C.join(' / ') + ' with CHAMP)' : '') + '. Add-ons are never discounted: Standard’s no-consistency add-on is +$70 / +$90 / +$110 a month and Zero’s No-DLL add-on +$30 / +$50 / +$70. On Zero, Standard, Advanced and Direct, Alpha’s own December promotion (through Dec 31, 2026) priced its plans the same as the code on Dec 29, 2026; on OPS 002 Alpha’s own offer took 30%, less than CHAMP’s 40%. The rate may change after December, so check the total at checkout.') +
          promoFoot(slug, f)
      }
    ],
    faq: [
      { q: 'Does Alpha Futures have an activation fee?', a: 'No. Activation is $0 on every Alpha plan; Advanced accounts bought after Jul 8, 2026 no longer pay the old activation fee. You pay the monthly evaluation fee (or Direct’s one-time price), and billing stops when you pass.' },
      { q: 'Is Alpha Futures a monthly subscription?', a: 'Zero, Standard and Advanced are billed monthly while you are in the evaluation (Zero ' + zero + ' list for 25K-100K); billing stops when you pass, and qualified accounts have no monthly fee. Direct is one payment (' + dir + ' list for 25K-150K), and so are the limited OPS releases (OPS 003 Static ' + ops3 + ', OPS 002 Alpha Daily ' + ops2 + ').' },
      { q: 'How fast does Alpha Futures pay?', a: 'Alpha says approved requests are paid within five business days or less. You can request up to 4 times a month: after 5 winning days of $200+ on Zero, Standard and Advanced, or once Direct’s profit target and 20% consistency rule are met. The limited OPS 002 Alpha Daily allows daily requests.' },
      { q: 'Does Alpha Futures use Tradovate?', a: 'Tradovate is not on Alpha’s platform list. Alpha supports ' + andList(f.platformsList) + '.' },
      { q: 'Can you trade news on Alpha Futures?', a: 'Yes in every evaluation and on Advanced qualified accounts. On Zero, Standard and Direct qualified accounts you may hold through news, but no order may execute within 2 minutes either side of a red-folder event; profit from trades in that window is voided.' + newsLink() },
      { q: 'How many Alpha Futures accounts can I have?', a: 'Zero 5, Standard 5 (3 if bought before Jul 27, 2026), Direct 5 and Advanced 3 qualified accounts (OPS 003 5 and OPS 002 3 while open), with 5 in total per user under Alpha’s terms. Any active Advanced qualified account caps you at 3, and Alpha allows one individual per household.' + accountsLink() },
      { q: 'Is there an Alpha Futures promo code?', a: confirmed(f) ? 'Yes: ' + champLine(f) + ' ' + (exists(promoUrl(slug)) ? 'Prices by plan: ' + promoLink(slug, f) + '.' : 'The list prices above are before the code.') : 'Use code CHAMP at checkout and check the total before you pay.' },
      // 'alpha payout cap / how much can I withdraw' belongs to /firms/alpha-futures/payout-rules (summary table above links it)
      { q: 'Is Alpha Futures shutting down?', a: 'We found no sign of it: all four core plans (Zero, Standard, Advanced and Direct) plus two limited Alpha OPS releases were on sale on Alpha’s site at our Dec 29, 2026 check, and Alpha publishes ' + f.payoutTotal + ' in approved payouts (its homepage, Dec 29, 2026).' },
      { q: 'Is Alpha Futures the same as Alpha Capital?', a: 'No. They are separate companies and brands: Alpha Futures does futures and Alpha Capital does forex, although both belong to the Alpha Group.' }
    ]
  };
};

/* ============================== APEX ============================== */
CONTENT['apex-trader'] = function (f) {
  var slug = 'apex-trader', ph = promoHead(slug, f);
  var stdI = vals(DP(f, /^Intraday/, /^Eval Price/)), nafI = vals(DP(f, /^Intraday/, /^No-Activation/));
  var stdE = vals(DP(f, /^EOD/, /^Eval Price/)), nafE = vals(DP(f, /^EOD/, /^No-Activation/));
  var stdT = vals(DP(f, /^Intraday/, /^Eval Price on Tradovate/));
  // PA activation fee on Standard builds, per type: the first value of each row is the fee at every size in a dated
  // window (Dec 21-27, 2026: Intraday $79, EOD $99; it was higher earlier in December); the rest of the row is the
  // fee by size during Apex's Dec 28-30 sale
  var actRowI = DP(f, /^Intraday/, /^PA Activation Fee/), actRowE = DP(f, /^EOD/, /^PA Activation Fee/);
  var actI = vals(actRowI)[0] || '—', actE = vals(actRowE)[0] || '—';
  var saleI = vals(actRowI).slice(1), saleE = vals(actRowE).slice(1);
  function span(a) { var n = a.map(usdNum).sort(function (x, y) { return x - y; }); return n.length ? usd(n[0]) + '-' + usd(n[n.length - 1]) : '—'; }
  [stdI, nafI, stdE, nafE, stdT].forEach(function (a, k) { if (a.length !== 4) WARN.push('apex-trader: price row ' + k + ' has ' + a.length + ' values, not 4'); });
  if (!/at every size/.test(actRowI) || !/at every size/.test(actRowE)) WARN.push('apex-trader: a PA activation fee row no longer says "at every size": reword the activation copy');
  // the dated window for that fee, e.g. "Dec 21 to 27, 2026"
  var actWhen = (String(actRowI).match(/at every size from ([A-Z][a-z]{2} \d{1,2} to \d{1,2}, 20\d\d)/) || [])[1];
  if (!actWhen || String(actRowE).indexOf('at every size from ' + actWhen) < 0) { WARN.push('apex-trader: the PA activation fee rows don\'t share one "at every size from <date> to <date>, <year>" window'); actWhen = actWhen || 'December 2026'; }
  var champ = confirmed(f), pctOff = champ ? champMaxPct(f) / 100 : 0;
  // our arithmetic: evaluation after CHAMP plus the one-time activation fee (Standard) or nothing (No-Activation)
  function allIn(list, fee) { return list.map(function (x) { return usd(usdNum(x) * (1 - pctOff) + (fee ? usdNum(fee) : 0)); }); }
  var dllPa = DP(f, /^Intraday/, /^Daily Loss Limit \(Funded PA\)/).replace(/^Tiered and soft, set from the prior close: /, '');
  return {
    title: 'Apex Trader Funding Review ' + YEAR + ': Rules, Payouts & Costs',
    meta: 'Apex Trader Funding checked Dec 29, 2026: Intraday vs EOD Trail, 1-day pass, tiered funded DLL, payout caps, the 50% rule and what each build costs.',
    h1: ['Apex Trader Funding', 'Review (' + YEAR + ')', ': Rules, Payouts &amp; Costs'],
    source: 'Apex’s site and help center',
    chooser: {
      h2: 'Intraday Trail vs EOD Trail',
      intro: 'Both Apex evaluations share the same targets, drawdown and 1-day pass. The difference is how the drawdown trails and whether the evaluation has a daily loss limit; once funded, both use the same tiered daily loss limit. ' + L(U.apexDd, 'Apex drawdown explained') + '.',
      plans: [
        { i: 0, id: 'intraday-trail', label: 'Intraday Trail', price: 'Standard ' + stdI.join(' / ') + '<br>No-Activation ' + nafI.join(' / ') },
        { i: 1, id: 'eod-trail', label: 'EOD Trail', price: 'Standard ' + stdE.join(' / ') + '<br>No-Activation ' + nafE.join(' / ') }
      ],
      priceLabel: 'List eval price',
      priceNote: 'Apex’s list prices between its sales, read on its site on Dec 26-27, 2026 (one-time, no rebill; Intraday Standard is ' + stdT.join(' / ') + ' on Tradovate). Standard builds add a one-time PA activation fee when you pass: ' + actI + ' on Intraday and ' + actE + ' on EOD at every size from ' + actWhen + '. Apex runs frequent site-wide sales that change both its prices and its activation fees (during its Dec 28-30, 2026 sale the fee ran ' + span(saleI) + ' on Intraday and ' + span(saleE) + ' on EOD, by size), so check both at checkout.' + (champ ? ' ' + champLine(f) : ''),
      picks: [
        ['intraday-trail', 'Pick Intraday Trail if', 'you want no daily loss limit in the evaluation and can manage a drawdown that trails your intraday peak.'],
        ['eod-trail', 'Pick EOD Trail if', 'you want the drawdown to update only at the end of the day, in exchange for an evaluation daily loss limit of $500 / $1,000 / $1,500 / $2,000.']
      ]
    },
    sections: [
      {
        id: 'verdict', nav: 'Verdict', eyebrow: 'Verdict', h2: 'Who Apex suits, and who should skip it',
        answer: 'Apex suits traders who want a cheap, one-time evaluation they can pass in a day and room to scale across many funded accounts. It suits you less if you want uncapped payouts or rely on automation: every payout is capped, a funded account closes after 6 payouts and bots are banned.',
        body: '<div class="fx-cols">' +
          '<div class="fx-col"><h3 class="fx-h3">It suits you if</h3>' + prose([ul([
            'you want a one-time fee with no rebill and a 1-day pass',
            'you want to keep 100% of approved payouts on funded accounts (PAs)',
            'you plan to run several funded accounts: up to 20 PAs per household',
            'you trade on Rithmic, Tradovate or WealthCharts, or want the included NinjaTrader license'
          ])]) + '</div>' +
          '<div class="fx-col"><h3 class="fx-h3">Look elsewhere if</h3>' + prose([ul([
            'you want uncapped payouts: caps rise over the first 6 payouts, then the PA closes',
            'you can’t work to a 50% consistency rule once funded',
            'you rely on bots, algorithms or news-only strategies (all banned)',
            'you trade rarely: a PA needs 2 trading days of $50+ profit in every rolling 30 days'
          ])]) + '</div></div>' +
          note('Editorial judgement from the facts on this page; PropChamps gives firms no scores.')
      },
      {
        id: 'payouts', nav: 'Payout rules', eyebrow: 'Payouts', h2: 'Payout rules at a glance',
        answer: 'Apex funded accounts (PAs) keep 100% of approved payouts. You can request after 5 qualifying trading days, with a $500 minimum, a 50% consistency rule and a cap per payout that rises over a maximum of 6 payouts per PA.',
        body: table(['Rule', 'Apex PA (25K / 50K / 100K / 150K)'], [
          ['Split', '100%, no split'],
          ['When', '5 qualifying trading days per payout, not necessarily consecutive (minimum daily profit: Intraday $100 / $200 / $250 / $300; EOD $100 / $250 / $300 / $350), up to weekly'],
          ['Consistency', 'No single day may be 50% or more of the profit since the last payout; going over is not a breach'],
          ['Minimum', '$500, from profit above the safety net (drawdown + $100, for the life of the PA)'],
          ['Cap', '1st payout $1,000 / $1,500 / $2,000 / $2,500, rising to $1,000 / $3,000 / $4,000 / $5,000 by the 6th'],
          ['Payout count', 'Maximum 6 payouts per PA, then the PA closes'],
          ['Timing', 'Apex says requests are reviewed within 2 business days and most payouts arrive within 5-11 business days in total']
        ], { caption: 'Apex Trader Funding payout rules' }) +
          note('From Apex’s help center (rules re-checked against its Dec 17-29, 2026 versions). Apex lists different caps for payouts 2-5 on its Intraday and EOD pages, so we only show the first and sixth. ' +
            IF(sub(slug, 'payout-rules'), 'Full detail: <a href="' + sub(slug, 'payout-rules') + '">Apex payout rules</a>.'))
      },
      {
        id: 'funded', nav: 'Funded rules', eyebrow: 'Funded accounts', h2: 'Apex funded account rules: DLL, contracts and activity',
        answer: 'Both PA types (Intraday and EOD) use the same tiered, soft daily loss limit set from the prior close: hitting it pauses your day rather than failing the account. Contracts scale up with your balance, and a PA has to show some profit every 30 days to stay open.',
        body: table(['Rule', 'Funded PA (25K / 50K / 100K / 150K)'], [
          ['Daily loss limit', 'Tiered and soft, set from the prior close: ' + amp(dllPa)],
          ['Contracts', 'Start at 1 / 2 / 3 / 4 minis and rise to 2 / 4 / 6 / 10 with the prior close (evaluations allow 4 / 6 / 8 / 12)'],
          ['Activation', 'Pay within 7 days of passing; one-time on Standard builds, ' + actI + ' (Intraday) or ' + actE + ' (EOD) at every size from ' + actWhen + ', changing with Apex’s sale calendar; free on No-Activation builds'],
          ['Activity', 'At least 2 trading days of $50+ net profit in every rolling 30 days, or the PA is closed'],
          ['Copy trading', 'Allowed across your own PAs in the same direction; never with other traders']
        ], { caption: 'Apex funded account rules' }) +
          note('From Apex’s help center and user agreement (re-checked against its Dec 17-29, 2026 versions). Evaluations on Rithmic and WealthCharts stop trailing at the profit-target balance; Tradovate evaluations keep trailing.')
      },
      {
        // '<firm> coupon code' belongs to /firms/apex-trader/promo-code once it exists
        id: 'promo-code', nav: ph.nav, eyebrow: 'Prices & code',
        h2: exists(promoUrl(slug)) ? 'Apex evaluation prices and costs' : 'Apex prices and code CHAMP',
        answer: promoAnswer(slug, f, 'Apex evaluations are a one-time fee with no rebill, active for 30 days and with no resets. Each type comes as a Standard build (lower price, activation fee when you pass) or a No-Activation build (higher price, $0 to activate).'),
        body: table(['Build', '25K', '50K', '100K', '150K'], [
          ['Intraday Trail · Standard'].concat(stdI),
          ['Intraday Trail · No-Activation'].concat(nafI),
          ['EOD Trail · Standard'].concat(stdE),
          ['EOD Trail · No-Activation'].concat(nafE)
        ], { caption: 'Apex list evaluation prices' }) +
          (champ ? h3('Cost to get funded with code CHAMP (our arithmetic)') + table(['Build', '25K', '50K', '100K', '150K'], [
            ['Intraday · Standard + ' + actI + ' activation'].concat(allIn(stdI, actI)),
            ['Intraday · No-Activation'].concat(allIn(nafI)),
            ['EOD · Standard + ' + actE + ' activation'].concat(allIn(stdE, actE)),
            ['EOD · No-Activation'].concat(allIn(nafE))
          ], { caption: 'Apex cost to get funded with code CHAMP' }) +
            note('Our arithmetic: ' + champFigure(f) + ' the between-sales list price, assuming the rate we saw at checkout on Oct 27, 2026 applies to every build, plus the one-time activation fee as it stood from ' + actWhen + ' (' + actI + ' Intraday and ' + actE + ' EOD on Standard builds, free on No-Activation). Coupon codes don’t cover the activation fee, and Apex changes both its prices and the fee during its sales, so check the total at checkout.') : '') +
          note('Apex’s list prices between its sales, read on its site on Dec 26-27, 2026 (Rithmic and WealthCharts; Intraday Standard is ' + stdT.join(' / ') + ' on Tradovate). Apex runs frequent site-wide sales that change these prices.') +
          promoFoot(slug, f)
      },
      {
        id: 'limited', nav: 'Instant & Legacy', eyebrow: 'Limited time', h2: 'Apex’s limited-time products: $50K Instant, 5-Packs and Legacy',
        answer: 'In December 2026 Apex was also selling a $50K Instant Sim Funded account that skips the evaluation and evaluation 5-Packs, and its monthly Legacy accounts come back only during some promotions. Each has its own rules.',
        body: prose([ul([
          '<strong>$50K Instant Sim Funded:</strong> $1,790 list since about Dec 21, 2026 (it was $1,970), one-time, no evaluation. A $1,500 intraday trailing drawdown, a $1,000 daily loss limit that closes the account (unlike the soft DLL on PAs), 55% consistency between payouts.',
          '<strong>5-Packs:</strong> Standard builds come in packs of five at every size and type, No-Activation builds at every Intraday size and at EOD 25K and 50K. All five accounts in a pack share one 30-day window from purchase.',
          '<strong>Legacy accounts:</strong> a monthly subscription that Apex sells only during some promotions. Its Legacy page listed $197-$847 a month by size and platform, with a $99 PA fee, on Dec 17, 2026, and Legacy had left the homepage picker by Dec 24. Their own rules: 30% consistency, 100% of the first $25K then 90/10, payout caps on the first 5 payouts. They count toward the 20-PA limit, and Apex’s Legacy PA rules still bar trade-copying software.'
        ]), p('Apex calls these limited-time offers, so check they are still on sale before you plan around one.')])
      },
      {
        id: 'news', nav: 'News & accounts', eyebrow: 'News & limits', h2: 'Apex news rules and account limits',
        answer: 'You can trade through news with your normal strategy, but news-only or straddle strategies are prohibited, and positions must be flat by market close. Apex allows up to 20 active PAs per household, with every PA type counted together.',
        body: prose([
          p('Evaluations are unlimited. Apex also bans automation or algorithms (copying your own trades across your own PAs is allowed), hedging, trading without stop losses, using the trailing threshold as a stop and stockpiling discounted evaluations to cycle through.'),
          p(L(U.news, 'News trading rules by firm') + IF(U.accounts, ' · <a href="' + U.accounts + '">account limits at every firm</a>') + '.')
        ])
      }
    ],
    faq: [
      { q: 'Is Apex Trader Funding legit?', a: 'Apex publishes its rules in a public help center, which is what we check it against, and its homepage counter showed ' + f.payoutTotal + ' in total compensation since 2022 on Dec 29, 2026 (a firm-published figure we haven’t audited). Payouts are capped per request and a funded account closes after 6 payouts; Apex says most payouts arrive within 5-11 business days.' },
      { q: 'Is Apex Trader Funding a monthly subscription?', a: 'No. Apex evaluations are a one-time fee with no rebill. Each evaluation is active for 30 days, and there are no resets. The limited-time Legacy accounts are the exception: they bill monthly.' },
      { q: 'Does Apex have an activation fee?', a: 'On the Standard build, yes: a one-time PA activation fee when you pass. From ' + actWhen + ' it was ' + actI + ' on Intraday and ' + actE + ' on EOD at every size; during its Dec 28-30 sale it ran ' + span(saleI) + ' on Intraday and ' + span(saleE) + ' on EOD, by size. The No-Activation build costs more up front and skips it. Coupon codes don’t apply to activation fees.' },
      { q: 'What is the difference between Apex Intraday Trail and EOD Trail?', a: 'Both have the same targets ($1,500-$9,000), drawdown ($1,000-$4,000) and 1-day pass. Intraday Trail has no daily loss limit in the evaluation but trails your intraday peak; EOD Trail only updates the drawdown at the end of the day and has a $500-$2,000 daily loss limit in the evaluation. Once funded, both use the same tiered daily loss limit.' + (exists(U.apexDd) ? ' More in <a href="' + U.apexDd + '">Apex drawdown explained</a>.' : '') },
      { q: 'Does Apex have a consistency rule?', a: 'Only on funded PAs, not in the evaluations: no single trading day may be 50% or more of the profit since your last payout. Going over is not a breach; it delays your payout until more profitable days bring that day under 50% (per Apex’s help center, December 2026).' + (exists(U.cons) ? ' See <a href="' + U.cons + '">how consistency rules work</a>.' : '') },
      { q: 'Can you trade news on Apex?', a: 'Yes, with your normal strategy. News-only or straddle strategies, hedging and automation are prohibited, and you must be flat by market close.' + newsLink() },
      { q: 'How many Apex accounts can you have?', a: 'Up to 20 active PAs per household, with every PA type (Legacy included) counted together. Evaluations are unlimited, and copying your own trades across your own PAs is allowed.' + accountsLink() },
      { q: 'Does Apex have instant funding?', a: 'For a limited time: a $50K Instant Sim Funded account, $1,790 list on Apex’s site since about Dec 21, 2026, with a $1,500 intraday trailing drawdown and a $1,000 daily loss limit that closes the account.' },
      { q: 'What are Apex legacy accounts?', a: 'Older-style monthly accounts that Apex sells only during some promotions, in 6 sizes up to $300K, with 30% consistency, 100% of the first $25K then 90/10 and caps on the first 5 payouts. Apex’s Legacy page listed them on Dec 17, 2026; they had left its homepage picker by Dec 24, 2026.' },
      { q: 'Does Apex support TradingView?', a: 'Yes, through Tradovate. Apex runs on ' + andList(f.platformsList.filter(function (x) { return x !== 'NinjaTrader'; })) + ', and every account includes a NinjaTrader license.' }
    ]
  };
};

/* ============================== TRADEIFY ============================== */
CONTENT['tradeify'] = function (f) {
  var slug = 'tradeify', ph = promoHead(slug, f);
  // Growth Gauntlet (10K-150K, since Dec 20, 2026) replaced the Growth evaluation; existing accounts run as Legacy Growth
  var gaunt = vals(DP(f, /^GROWTH GAUNTLET/, /^One-Time Payment/)), pack = vals(DP(f, /^GROWTH GAUNTLET/, /^Five-Pack/));
  var sel = vals(DP(f, /^SELECT — Evaluation/, /^One-Time Payment \(list\)/), 4), sel30 = vals(DP(f, /^SELECT — Evaluation/, /^One-Time Payment, 30%/), 4);
  var sel50 = vals(DP(f, /^SELECT — Evaluation/, /^One-Time Payment, 50%/), 4), selR = vals(DP(f, /^SELECT — Evaluation/, /^Reset Fee$/), 4);
  var selR30 = vals(DP(f, /^SELECT — Evaluation/, /^Reset Fee, 30%/), 4), selR50 = vals(DP(f, /^SELECT — Evaluation/, /^Reset Fee, 50%/), 4);
  var light = vals(DP(f, /^LIGHTNING/, /One-Time Payment/), 4);
  var s300 = vals(DP(f, /^SELECT 300K/, /^One-Time Payment \(list\)/))[0] || '—';
  var s300a = vals(DP(f, /^SELECT 300K/, /^One-Time Payment, 30%/))[0] || '—', s300b = vals(DP(f, /^SELECT 300K/, /^One-Time Payment, 50%/))[0] || '—';
  // Miami Plan V3 default builds: soft DLL then no DLL (10K / 25K / 50K)
  var miami = vals(DP(f, /^MIAMI PLAN/, /^One-Time Payment/)), mSoft = miami.slice(0, 3), mNone = miami.slice(3, 6);
  [sel, sel30, sel50, selR, selR30, selR50, light].forEach(function (a, k) { if (a.length !== 4) WARN.push('tradeify: price row ' + k + ' has ' + a.length + ' values, not 4'); });
  [[gaunt, 5, 'Gauntlet'], [pack, 5, 'Gauntlet five-pack'], [mSoft, 3, 'Miami soft DLL'], [mNone, 3, 'Miami no DLL']].forEach(function (x) {
    if (x[0].length !== x[1]) WARN.push('tradeify: ' + x[2] + ' row has ' + x[0].length + ' values, not ' + x[1]);
  });
  var champ = confirmed(f), pctOff = champ ? champMaxPct(f) / 100 : 0;
  function withC(a) { return a.map(function (x) { return usd(usdNum(x) * (1 - pctOff)); }); }
  return {
    title: 'Tradeify Review ' + YEAR + ': Gauntlet vs Select vs Lightning Rules',
    meta: 'Tradeify Growth Gauntlet, Select, Lightning & Miami V3 checked Dec 29, 2026: one-time fees, no activation fee, daily Select payouts.' + metaCode(f),
    h1: ['Tradeify', 'Review (' + YEAR + ')', ': Growth Gauntlet, Select &amp; Lightning'],
    source: 'Tradeify’s site, help center and trader agreement',
    chooser: {
      // 'tradeify select vs growth' belongs to the payout-rules subpage once it exists
      h2: exists(sub(slug, 'payout-rules')) ? 'Tradeify plans at a glance' : 'Tradeify plans compared: Growth Gauntlet vs Select vs Lightning',
      intro: 'Every Tradeify plan is a one-time payment with no activation fee. Sim-funded Growth Gauntlet, Select and Lightning accounts pay 90/10, and Miami Plan V3 lets you pick your split. Select gives you a second choice after the evaluation: the Daily path or the Flex path. Select 300K and Miami Plan V3 (which Tradeify flags as beta) are permanent plans.',
      plans: [
        { i: 0, id: 'growth-gauntlet', label: 'Growth Gauntlet', price: gaunt.join(' / ') + ' (10K-150K)' },
        { i: 1, id: 'select-daily', label: 'Select · Daily path', price: sel.join(' / ') },
        { i: 2, id: 'select-flex', label: 'Select · Flex path', price: sel.join(' / ') },
        { i: 3, id: 'lightning', label: 'Lightning', price: light.join(' / ') },
        { i: 4, id: 'select-300k', label: 'Select 300K', price: s300 },
        { i: 5, id: 'miami-v3', label: 'Miami Plan V3', price: 'Soft DLL ' + mSoft.join(' / ') + '<br>No DLL ' + mNone.join(' / ') }
      ],
      priceLabel: 'One-time list price',
      priceNote: 'List prices from Tradeify’s site, checkout and help center, Dec 29, 2026. The Growth Gauntlet replaced the Growth evaluation on Dec 20, 2026; existing Growth accounts continue as Legacy Growth under their old rules. Select is shown at the default 40% consistency; the 30% option is ' + sel30.join(' / ') + ' and the 50% add-on ' + sel50.join(' / ') + ' (Select 300K: ' + s300a + ' and ' + s300b + '). Both Select paths start from the same Select evaluation. Miami Plan V3 is priced by the target, split and DLL you pick; the row shows the default build.' + (champ ? ' ' + champLine(f) : ''),
      picks: [
        ['growth-gauntlet', 'Pick the Growth Gauntlet if', 'you want no minimum days and no consistency rule in the evaluation, from a 10K size up, and can live with flat payout caps, 40% funded consistency, no resets and an account that closes after its 5th payout.'],
        ['select-daily', 'Pick Select Daily if', 'you want daily payouts and no funded consistency rule; caps are smaller ($600-$2,500) and the funded account has a soft DLL.'],
        ['select-flex', 'Pick Select Flex if', 'you want no daily loss limit at any stage (25K-150K) and larger caps, paid after every 5 winning days.'],
        ['lightning', 'Pick Lightning if', 'you want to skip the evaluation and can work to a 20% / 25% / 30% consistency rule and a $1,000 minimum request.'],
        ['select-300k', 'Pick Select 300K if', 'you want one large account: a $14,000 target, $8,000 drawdown, $4,000 daily loss limit and Flex payouts of up to $10,000. Tradeify checks your identity before you buy.'],
        ['miami-v3', 'Pick Miami Plan V3 if', 'you trade micros and want a static drawdown, no consistency rule, daily payouts and your own choice of target, split and DLL. 10% of every payout goes to a live fund, and it runs on Tradovate only.']
      ]
    },
    sections: [
      {
        id: 'payouts', nav: 'Payout rules', eyebrow: 'Payouts', h2: 'Payout rules at a glance',
        answer: 'Select Daily and Miami Plan V3 pay daily. The Growth Gauntlet pays every 3 days once funded, up to 5 payouts before the account closes, and Select Flex after every 5 winning days. Lightning has no minimum day count: you request once the profit goal and the consistency rule are met (Tradeify markets it as 5-day payouts). Sim-funded Gauntlet, Select and Lightning accounts pay 90/10.',
        body: table(['Plan', 'When you can request', 'Minimum', 'Cap per payout'], [
          ['Growth Gauntlet (10K-150K)', 'Every 3 days once funded, with a 40% funded consistency rule; at most 5 payouts, then the account closes', '$100 / $250 / $500 / $1,000 / $1,500', '$500 / $1,000 / $1,500 / $2,000 / $2,500, flat'],
          ['Select Daily', 'Any day, from profit above a buffer of $1,100 / $2,100 / $2,600 / $3,600', '$250', '$600 / $1,250 / $1,750 / $2,500, and at most 2x the profit since the last payout'],
          ['Select Flex', 'Every 5 winning days of $100 / $150 / $200 / $250; no balance floor', '$250', '50% of profit, up to $1,250 / $2,500 / $3,500 / $4,500 ($2,000 / $3,000 / $4,000 on 50K-150K with the 50% add-on)'],
          ['Lightning', 'Profit goal ($1,500 / $3,000 / $6,000 / $9,000 first, then $1,000 / $2,000 / $3,500 / $4,500) and 20% / 25% / 30% consistency for payouts 1 / 2 / 3+', '$1,000', '$1,000 / $2,000 / $2,500 / $3,000 (payouts 1-3), then $1,000 / $2,500 / $3,000 / $3,500'],
          ['Select 300K', 'Flex: winning days of $750; Daily: profit above a $6,100 buffer', '—', 'Flex: 50% of profit up to $10,000; Daily: up to $4,000 a day'],
          ['Miami Plan V3 (10K-50K)', 'Daily, with no consistency rule', '$200 / $400 / $600', 'No cap stated; 10% of every payout goes to a live fund']
        ], { caption: 'Tradeify payout rules by plan' }) +
          note('Sizes 25K / 50K / 100K / 150K unless the row says otherwise, from Tradeify’s help center and site, Dec 29, 2026. Legacy Growth accounts (no longer sold) keep their old rules: 5 trading days above $100 / $150 / $200 / $250 per payout, 35% funded consistency and caps from $1,000 / $1,500 / $2,000 / $2,500 rising to $1,000 / $3,000 / $4,000 / $5,000. Select Daily caps apply to accounts bought from Sep 1, 2026 (earlier accounts: $600 / $1,000 / $1,500 / $2,500). At least 50% of account profit must come from trades held longer than 10 seconds, and more than half your trades must be held that long. Payouts go through Rise (bank ACH or crypto), and Tradeify says they are usually processed within 24 hours of approval. ' +
            IF(sub(slug, 'payout-rules'), 'Full detail: <a href="' + sub(slug, 'payout-rules') + '">Tradeify payout rules</a>.'))
      },
      {
        id: 'rules', nav: 'Drawdown & DLL', eyebrow: 'Rules', h2: 'Tradeify drawdown, daily loss limit and session rules',
        answer: 'The Growth Gauntlet, Select and Lightning use an end-of-day (EOD) drawdown; Miami Plan V3 uses a static one. The daily loss limit is a soft pause, not a breach: the Gauntlet and Lightning have one at every size except Lightning 25K, Select has none in the evaluation (25K-150K) and only the Select Daily funded path adds one, and on Miami you pick none or soft at purchase.',
        body: table(['Plan', 'Max drawdown', 'Daily loss limit', 'Consistency'], [0, 1, 2, 3, 4, 5].map(function (i) {
          return [titleCase(f.plansSummary[i].name), amp(S(f, i, 'Max Drawdown')), amp(S(f, i, 'Daily Loss Limit')), amp(S(f, i, 'Consistency Rule'))];
        }), { caption: 'Tradeify drawdown, DLL and consistency by plan' }) +
          prose([ul([
            '<strong>Drawdown lock:</strong> a funded EOD drawdown locks at start + $100 once your end-of-day balance passes the drawdown + $100, or as soon as you request a payout. Evaluations never lock.',
            '<strong>Soft DLL:</strong> hitting it pauses trading until 6 PM ET and the account doesn’t fail. On Lightning, Legacy Growth and funded Gauntlet accounts it rises to the drawdown amount once you are up 6% (not on Select Daily or in the Gauntlet evaluation).',
            '<strong>Lightning 100K:</strong> accounts bought from Nov 23, 2026 have a $2,250 DLL and a $3,500 drawdown (earlier ones: $2,500 and $4,000).',
            '<strong>Session:</strong> close every position by 4:45 PM ET (open positions are closed for you without failing the account). News trading is allowed.',
            '<strong>Hedging:</strong> banned in one account, across your accounts and against your accounts at other prop firms. Copying your own trades in the same direction is allowed.',
            '<strong>Select funded scaling:</strong> starts at 1 / 2 / 3 / 3 minis and rises to 2 / 4 / 8 / 12 with end-of-day profit.'
          ]), p(L(U.dll, 'What a daily loss limit is') + ' · ' + L(U.dd, 'EOD vs intraday drawdown') + '.')])
      },
      {
        id: 'other', nav: 'Miami & live', eyebrow: 'Other programs', h2: 'Miami Plan V3, the Elite live program and Tradeify’s own numbers',
        answer: 'Tradeify also sells Miami Plan V3, a micros-only plan you configure at purchase, and it moves its best sim traders into a mandatory Elite live program. It publishes pass and payout rates for its evaluations.',
        body: prose([ul([
          '<strong>Miami Plan V3</strong> (permanent and flagged beta, since Dec 20, 2026, in place of the limited Inter Miami V2): 10K / 25K / 50K, micros only (10 / 20 / 30), a static $500 / $1,000 / $1,500 drawdown, no consistency rule or minimum days and daily payouts ($200 / $400 / $600 minimum). You lock in the profit target (5%, 6% or 7%), your split (70%, 80% or 90%) and the DLL (none or soft) at purchase; the default build lists at ' + mSoft.join(' / ') + ' with the soft DLL or ' + mNone.join(' / ') + ' without. 10% of every payout goes to a live fund (capped at $5,000, with no Tradeify top-up), and you go live at $20,000 of gross payouts on one Miami account or $50,000 across all of them. Tradovate only.',
          '<strong>Elite live:</strong> Tradeify’s help center, homepage and trader agreement say you can be considered after 3 payouts on one account or 10 in total. Once selected the move is mandatory: every sim and evaluation account closes, and live starts at a $0 balance with an 80/20 split, an EOD drawdown, no DLL and daily payouts. Under its Dual Live Program (Dec 20, 2026), Tradeify may first put you on a Dual Sim account under full Elite Live rules and move you to a Dual Live account at its discretion. Traders Tradeify moves to Elite-Only Mode get no discounts.',
          '<strong>Tradeify’s published numbers</strong> (Aug 2025-Jul 2026): 17.2% of evaluation accounts passed, and 28.5% of funded participants received a payout.'
        ])])
      },
      {
        id: 'accounts', nav: 'Accounts', eyebrow: 'Limits', h2: 'How many Tradeify accounts can you have?',
        answer: 'Up to 5 sim-funded accounts per household in any mix of Legacy Growth, Select, Lightning and Miami (at most 3 funded Select 300K; Miami at most 5 × 10K, 3 × 25K or 2 × 50K), plus up to 5 active Growth Gauntlets on top, so 10 in total.',
        body: prose([p('Gauntlet evaluations are capped at 15 a month and Miami purchases at 15 a month. Tradeify’s limits article (Dec 21, 2026) says Select evaluations aren’t capped, though its pricing reference says 15 per 30 days. Residents of some countries must pass identity verification (KYC) before a funded account: Tradeify’s KYC policy lists Brazil, China, India, Italy, Mexico, Romania, South Korea, Spain, Taiwan, Thailand, the UAE and the UK. Holding an Elite Live account means no other accounts, for you or anyone in your household. Copying your own trades across your own accounts is allowed in the same direction; copying between people is prohibited. ' + IF(U.accounts, '<a href="' + U.accounts + '">Account limits at every firm</a>.'))])
      },
      {
        id: 'promo-code', nav: ph.nav, eyebrow: 'Prices & code', h2: ph.h2,
        answer: promoAnswer(slug, f, 'Every Tradeify plan is a one-time payment with no activation fee; these are the list prices and reset fees' + (champ ? ', with our arithmetic at the code’s 30%:' : ' before any code.')),
        body: table(['Plan', '10K', '25K', '50K', '100K', '150K'], [
          ['Growth Gauntlet (no resets)'].concat(gaunt),
          ['Gauntlet five-pack'].concat(pack)
        ].concat(champ ? [['Gauntlet · with CHAMP'].concat(withC(gaunt))] : [], [
          ['Select (40%, default)', '—'].concat(sel)
        ], champ ? [['Select · with CHAMP', '—'].concat(withC(sel))] : [], [
          ['Select reset (40%)', '—'].concat(selR),
          ['Select, 30% option', '—'].concat(sel30),
          ['Select reset (30%)', '—'].concat(selR30),
          ['Select, 50% add-on', '—'].concat(sel50),
          ['Select reset (50%)', '—'].concat(selR50),
          ['Lightning (no evaluation, no resets)', '—'].concat(light)
        ], champ ? [['Lightning · with CHAMP', '—'].concat(withC(light))] : [], [
          ['Miami V3 default, soft DLL'].concat(mSoft, ['—', '—']),
          ['Miami V3 default, no DLL'].concat(mNone, ['—', '—'])
        ]), { caption: 'Tradeify list prices and reset fees' + (champ ? ', with code CHAMP' : '') }) +
          note('List prices and reset fees from Tradeify’s site and help center, Dec 29, 2026' + (champ ? '; “with CHAMP” is our arithmetic at 30% off, which Tradeify’s own checkout preview matched for Select 50K that day' : '') + '. Select resets are the help center’s figures; Tradeify’s homepage shows slightly different ones, so check your dashboard. Select 300K is ' + s300 + ' (' + s300a + ' with 30% consistency, ' + s300b + ' with the 50% add-on), with no resets. Five-packs cover the Gauntlet at every size and Select 25K and 50K, and Tradeify’s help center says they stack with codes. Codes don’t apply to resets. Tradeify’s own December promotion also takes 30%, through Dec 31, 2026.') +
          promoFoot(slug, f)
      }
    ],
    faq: [
      { q: 'Is Tradeify a one-time fee?', a: 'Yes. Since 03/31/26 every Tradeify plan is a one-time payment, and that holds for the Growth Gauntlet, Select, Lightning and Miami Plan V3; monthly subscriptions were removed.' },
      { q: 'What is the Tradeify Growth Gauntlet?', a: 'Tradeify’s replacement for the Growth evaluation since Dec 20, 2026: 10K to 150K for ' + gaunt[0] + ' to ' + gaunt[gaunt.length - 1] + ' one-time, no minimum days and no evaluation consistency, then a 40% consistency rule once funded, a payout every 3 days with flat caps and at most 5 payouts before the account closes. There are no resets. Existing Growth accounts continue as Legacy Growth.' },
      { q: 'Does Tradeify have an activation fee?', a: 'No. There is no activation fee on any Tradeify plan.' },
      { q: 'Does Tradeify have a daily loss limit?', a: 'The Growth Gauntlet does (' + DP(f, /^GROWTH GAUNTLET/, /Daily Loss Limit/).replace(/ \(.*$/, '') + ' on 10K-150K, soft). Select has none in the evaluation at 25K-150K; the Select Daily funded path adds one ($500 / $1,000 / $1,250 / $1,750), while Select Flex has none at any stage on 25K-150K. Lightning has none on 25K and $1,250 / $2,250 / $3,000 on 50K-150K (100K accounts bought from Nov 23, 2026). Select 300K has a $4,000 DLL, and on Miami Plan V3 you choose none or a soft DLL at purchase. Every Tradeify DLL is a soft pause, not a breach.' },
      // 'tradeify payout frequency / payout rules' belongs to /firms/tradeify/payout-rules (summary table above links it)
      { q: 'Does Tradeify pay out in crypto?', a: 'Yes. Every sim-funded payout goes through Rise, where you can withdraw by bank ACH or in crypto, on any Tradeify plan.' },
      { q: 'What platforms does Tradeify support?', a: 'Tradovate (with NinjaTrader and TradingView), Rithmic (Tradesea, Quantower, Sierra Chart and R|Trader), WealthCharts and Tradeify Terminal, all at the same price. The Growth Gauntlet runs on Tradovate (Tradeify’s homepage also lists Tradeify Terminal for it), and Miami Plan V3 on Tradovate only.' },
      { q: 'How many Tradeify accounts can I have?', a: 'Up to 5 sim-funded accounts per household in any mix of Legacy Growth, Select, Lightning and Miami, plus up to 5 active Growth Gauntlets on top, so 10 in total. Residents of some countries must pass identity verification before a funded account.' + accountsLink() },
      { q: 'Is there a Tradeify promo code?', a: champ ? 'Yes: ' + champLine(f) : 'Use code CHAMP at checkout and check the total before you pay.' },
      { q: 'Is Tradeify the same as TradeDay?', a: 'No. They are different futures prop firms with similar names. This review covers Tradeify (tradeify.co).' }
    ]
  };
};

/* ============================== TAKE PROFIT TRADER ============================== */
CONTENT['take-profit'] = function (f) {
  var slug = 'take-profit', ph = promoHead(slug, f);
  function d(plan, re) { return DP(f, plan, re); }
  var sizes = d(/^CLASSIC/, /^Account Sizes/).split(' / ');
  var targets = vals(d(/^CLASSIC/, /^Profit Target/)), dds = vals(d(/^CLASSIC/, /^Max Drawdown/));
  var contracts = d(/^CLASSIC/, /^Max Contracts/).replace(/ minis.*$/, '').split(' / ');
  var buffers = vals(d(/^CLASSIC/, /^PRO Withdrawals/));
  var price = { I: vals(d(/^INTRADAY/, /^Monthly Test Price/)), C: vals(d(/^CLASSIC/, /^Monthly Test Price/)), E: vals(d(/^EOD/, /^Monthly Test Price/)) };
  var reset = { I: vals(d(/^INTRADAY/, /^Test Reset/)), C: vals(d(/^CLASSIC/, /^Test Reset/)), E: vals(d(/^EOD/, /^Test Reset/)) };
  var proReset = vals(d(/^CLASSIC/, /^PRO Reset/)), proResetE = vals(d(/^EOD/, /^PRO Reset/)), dllE = vals(d(/^EOD/, /^Daily Loss Limit/));
  [targets, dds, contracts, buffers, price.I, price.C, price.E, reset.I, reset.C, reset.E, proReset, proResetE, dllE].forEach(function (a, k) {
    if (a.length !== sizes.length) WARN.push('take-profit: size table column ' + k + ' has ' + a.length + ' values for ' + sizes.length + ' sizes');
  });
  var rows = sizes.map(function (s, i) {
    return [s, targets[i] || '—', dds[i] || '—', (contracts[i] || '—') + ' minis', [price.I[i], price.C[i], price.E[i]].join(' / '), [reset.I[i], reset.C[i], reset.E[i]].join(' / '), buffers[i] || '—'];
  });
  function m(arr) { return arr.join(' / '); }
  // with CHAMP: TPT's own price list through our link (Dec 29, 2026) priced every Test at 60% of list
  var champ = confirmed(f), pctOff = champ ? champMaxPct(f) / 100 : 0;
  function withC(a) { return a.map(function (x) { return usd(usdNum(x) * (1 - pctOff)); }); }
  return {
    title: 'Take Profit Trader Review ' + YEAR + ': Intraday, Classic & EOD',
    meta: 'Take Profit Trader’s 3 plans since Nov 23, 2026: Intraday, Classic & EOD, Test to PRO to PRO+, day-one PRO payouts at 80/20.' + metaCode(f),
    h1: ['Take Profit Trader', 'Review (' + YEAR + ')', ': Intraday, Classic &amp; EOD'],
    source: 'Take Profit Trader’s knowledge base and site',
    chooser: {
      h2: 'Intraday vs Classic vs EOD: which Take Profit Trader plan?',
      intro: 'Since Nov 23, 2026 Take Profit Trader sells three plans, each in ' + andList(sizes) + ' with the same targets, drawdowns and contract limits. They differ in how the drawdown trails at each stage and whether there is a daily loss limit. Accounts bought earlier keep their legacy rules.',
      plans: [
        { i: 1, id: 'intraday', label: 'Intraday', price: m(price.I) + ' a month' },
        { i: 0, id: 'classic', label: 'Classic', price: m(price.C) + ' a month' },
        { i: 2, id: 'eod', label: 'EOD', price: m(price.E) + ' a month' }
      ],
      priceLabel: 'Monthly Test price (list)',
      priceNote: 'List prices from Take Profit Trader’s plan pages, Dec 29, 2026, plus a one-time $130 activation fee when you pass.' + (champ ? ' ' + champLine(f) : ''),
      picks: [
        ['intraday', 'Pick Intraday if', 'you want the cheapest Test and no daily loss limit, and can trade an intraday trailing drawdown at every stage.'],
        ['classic', 'Pick Classic if', 'you want an end-of-day drawdown while you pass the Test and no daily loss limit, and can handle PRO switching to an intraday trailing drawdown.'],
        ['eod', 'Pick EOD if', 'you want an end-of-day drawdown at every stage and accept a daily loss limit of ' + m(dllE) + ' and a $5,000 PRO daily profit limit.']
      ]
    },
    sections: [
      {
        id: 'sizes', nav: 'Rules by size', eyebrow: 'Account sizes', h2: 'Take Profit Trader rules by size (' + sizes[0] + '-' + sizes[sizes.length - 1] + ')',
        answer: 'Every plan shares the same profit target, max drawdown and contract limit at each size, a 50% consistency rule in the Test and a 3-day minimum to pass. Only the price, the reset fee and the drawdown style change between plans.',
        body: table(['Size', 'Profit target', 'Max drawdown', 'Max contracts', 'Monthly Test (Intraday / Classic / EOD)', 'Test reset (Intraday / Classic / EOD)', 'PRO balance to withdraw'], rows, { caption: 'Take Profit Trader rules by account size', stack: true }) +
          note('From Take Profit Trader’s plan pages and knowledge base, Dec 29, 2026. A failed Test is also reset free at your next monthly renewal if the subscription stays active. PRO withdrawals start once your balance clears a buffer equal to the max drawdown (last column). 75K and 100K accounts are no longer sold; legacy accounts bought before Nov 23, 2026 keep their sizes and rules (a $1,500 drawdown at 25K and 15 minis at 150K).')
      },
      {
        id: 'stages', nav: 'Test → PRO → PRO+', eyebrow: 'The ladder', h2: 'Test → PRO → PRO+: how the stages differ',
        answer: 'You pass the Test (an evaluation billed monthly), move to PRO (a simulated funded account paying 80/20 with withdrawals from day one), and can be promoted to PRO+ (a live account paying 90/10).',
        body: table(['Stage', 'What it is', 'Split', 'Consistency', 'News'], [
          ['Test', 'Evaluation, billed monthly until you pass', '—', '50%: best day below 50% of net profit', 'No restriction'],
          ['PRO', 'Simulated funded account; $130 one-time activation', '80/20', 'None', 'Flat 1 minute before to 1 minute after FOMC, NFP and CPI'],
          ['PRO+', 'Live-market account (holistic review, no fixed threshold)', '90/10', 'None', 'Same as PRO']
        ], { caption: 'Take Profit Trader stages', stack: true }) +
          note('TPT can also place traders in PRO+ Development: a live account with fewer contracts, a daily loss limit and a smaller trailing drawdown.')
      },
      {
        id: 'drawdown', nav: 'Drawdown & DLL', eyebrow: 'Drawdown', h2: 'Is Take Profit Trader EOD or intraday drawdown?',
        answer: 'It depends on the plan. Intraday trails intraday at every stage. Classic trails end-of-day in the Test, intraday in PRO and end-of-day in PRO+. EOD trails end-of-day at every stage and is the only plan with a daily loss limit.',
        body: table(['Plan', 'Drawdown by stage', 'Daily loss limit'], [
          ['Intraday', amp(d(/^INTRADAY/, /^Drawdown Type/)), 'None'],
          ['Classic', amp(d(/^CLASSIC/, /^Drawdown Type/)), 'None'],
          ['EOD', amp(d(/^EOD/, /^Drawdown Type/)), m(dllE) + ' at Test, PRO and PRO+']
        ], { caption: 'Take Profit Trader drawdown and DLL by plan' }) +
          prose([p('On the EOD plan the daily loss limit is soft while your balance is at or above the starting balance and a hard breach below it, and profit made earlier in the session adds room before you hit it. On Classic the switch from end-of-day to intraday is the biggest rule change between stages, so size down in your first PRO days. ' +
            L(U.dd, 'EOD vs intraday drawdown explained') + IF(U.ddCalc, ' · <a href="' + U.ddCalc + '">drawdown calculator</a>') + '.')])
      },
      {
        id: 'pro-rules', nav: 'PRO rules', eyebrow: 'PRO account', h2: 'Take Profit Trader PRO account rules',
        answer: 'A PRO account pays 80/20 and lets you withdraw from day one once your balance clears a buffer equal to the max drawdown. There are no minimum profit days, no consistency rule and no maximum withdrawal, but there is a daily profit limit.',
        body: prose([
          ul([
            'Balance needed before withdrawing: ' + m(buffers) + ' (' + m(sizes) + ').',
            'Daily profit limit: $10,000 on Intraday and Classic, $5,000 on EOD. Hitting it closes your positions until the next session; TPT says it is not a withdrawal cap.',
            'Trade at least one day per calendar month; no bots or algos; no counter positions across your accounts (for example ES against MES).',
            'Positions close automatically at 4:55 PM ET; nothing can be held into the next trading day. If a product closes early or you miss a holiday-adjusted close, the account is liquidated, so check holiday hours.',
            'Exit before a CME price limit (limit up or limit down) is reached: if the limit is hit while you hold, you lose the PRO or PRO+ account.',
            'News: flat from 1 minute before to 1 minute after FOMC, NFP and CPI.',
            'Up to 3 PRO resets per account: ' + m(proReset) + ' (EOD ' + m(proResetE) + ').',
            'Commissions: $4.50 per round trip on minis and $1.50 on micros in the Test and PRO.'
          ]),
          h3('PRO+ rules'),
          p('PRO+ is a live account paying 90/10 with no buffer and no payout cap, and $5,000 of your PRO profit stays frozen while PRO+ is active. Commissions are charged at broker rates.')
        ])
      },
      {
        id: 'payout-rules', nav: 'Payout rules', eyebrow: 'Payouts', h2: 'Take Profit Trader payout rules',
        answer: 'On PRO you can withdraw from day one once your balance clears the buffer, with no cap, no minimum days and no consistency rule. TPT says payouts are typically processed within one business day.',
        body: table(['Rule', 'PRO (sim funded)', 'PRO+ (live)'], [
          ['Split', '80/20', '90/10'],
          ['First withdrawal', 'Day one, once the balance clears the buffer', 'Day-one payouts'],
          ['Buffer', 'Equal to the max drawdown (' + m(buffers) + ' balance)', 'None'],
          ['Minimum days / consistency', 'None / none', 'None / none'],
          ['Maximum per withdrawal', 'No maximum (daily profit limit $10,000, or $5,000 on EOD)', 'No payout cap'],
          ['Speed', 'Account-to-wallet transfers on Tradovate PRO are automated (5-10 seconds); Rithmic PRO withdrawals are manual. Then Plaid (US), PayPal or Wise (Routable for some international traders; company and LLC payouts go through Wise, or PayPal for an LLC account)', 'Manual withdrawals, same methods'],
          ['Fees', '$50 on wallet withdrawals of $250 or less', '—'],
          ['After the account closes', '50% of the buffer zone can still be withdrawn', '—']
        ], { caption: 'Take Profit Trader payout rules' }) +
          note('From TPT’s knowledge base, Dec 29, 2026. ' + IF(sub('take-profit', 'payout-rules'), 'Full detail: <a href="' + sub('take-profit', 'payout-rules') + '">Take Profit Trader payout rules</a> · ') + L(U.payoutsWork, 'How prop firm payouts work') + IF(U.caps, ' · <a href="' + U.caps + '">payout caps at every firm</a>') + '.')
      },
      {
        id: 'accounts', nav: 'Accounts', eyebrow: 'Limits', h2: 'How many Take Profit Trader accounts can you have?',
        answer: 'Up to 5 active funded accounts per person, PRO and PRO+ combined. Tests are unlimited, with at most 10 passed-test activations per 30 days.',
        body: prose([p('Trade copiers are allowed on your own accounts with approved copiers only: Tradesyncer, TradeCopia, Affordable Indicators, Replikanto Compliance Edition, Echo Trader (added Dec 8, 2026), or a platform’s built-in copier. ' + IF(U.accounts, '<a href="' + U.accounts + '">Account limits at every firm</a>.'))])
      },
      {
        id: 'promo-code', nav: ph.nav, eyebrow: 'Prices & code', h2: ph.h2,
        answer: promoAnswer(slug, f, 'The Test is billed monthly (Intraday ' + m(price.I) + ', Classic ' + m(price.C) + ', EOD ' + m(price.E) + ' list for ' + m(sizes) + '), and moving to PRO costs a one-time $130 activation fee.'),
        body: (champ ? table(['Plan'].concat(sizes), [
          ['Intraday · list a month'].concat(price.I), ['Intraday · with CHAMP'].concat(withC(price.I)),
          ['Classic · list a month'].concat(price.C), ['Classic · with CHAMP'].concat(withC(price.C)),
          ['EOD · list a month'].concat(price.E), ['EOD · with CHAMP'].concat(withC(price.E))
        ], { caption: 'Take Profit Trader monthly Test prices with code CHAMP' }) : '') +
          note('List prices from Take Profit Trader’s plan pages, Dec 29, 2026' + (champ ? '; “with CHAMP” is the Test price in TPT’s own price list loaded through our link that day (we haven’t confirmed renewals, and the $130 activation fee isn’t part of it)' : '') + '. An account bought with a partner code such as CHAMP can’t take another promo code later, and codes can’t be used on purchases made with TPT credit. TPT also runs its own promotions, and one of them adds a $130 activation credit that we haven’t confirmed for CHAMP, so compare the total before you pay.') + promoFoot(slug, f)
      }
    ],
    faq: [
      { q: 'Is Take Profit Trader a monthly subscription?', a: 'Yes. The Test is billed monthly (Intraday ' + m(price.I) + ', Classic ' + m(price.C) + ' and EOD ' + m(price.E) + ' list for ' + m(sizes) + ') and billing stops when you pass. Moving to PRO costs a one-time $130 activation fee.' },
      { q: 'What are the Intraday, Classic and EOD plans?', a: 'The three plans Take Profit Trader has sold since Nov 23, 2026. They share targets, drawdowns and contract limits; Intraday trails intraday at every stage and is the cheapest; Classic trails end-of-day in the Test and intraday in PRO; EOD trails end-of-day at every stage and has a daily loss limit.' },
      { q: 'Does Take Profit Trader have a consistency rule?', a: 'Only in the Test: your best day must be below 50% of net profit. PRO and PRO+ have no consistency rule.' },
      { q: 'Does Take Profit Trader have a daily loss limit?', a: 'Not on the Intraday and Classic plans, where the max drawdown is the only loss limit. The EOD plan has one: ' + m(dllE) + ' at Test, PRO and PRO+, soft at or above the starting balance and a hard breach below it.' },
      { q: 'How fast are Take Profit Trader payouts?', a: 'On PRO you can withdraw from day one once your balance clears the buffer, and TPT says payouts are typically processed within one business day. Account-to-wallet transfers on Tradovate PRO are automated and take seconds; Rithmic PRO and PRO+ withdrawals are manual.' },
      { q: 'How many Take Profit Trader accounts can I have?', a: 'Up to 5 active funded accounts per person (PRO and PRO+ combined). Tests are unlimited, with at most 10 passed-test activations per 30 days.' + accountsLink() },
      { q: 'Can you trade news at Take Profit Trader?', a: 'In the Test, yes. On PRO and PRO+ you must be flat from 1 minute before to 1 minute after FOMC, NFP and CPI.' + newsLink() },
      { q: 'How many days does it take to pass Take Profit Trader?', a: 'At least 3 trading days on every plan, and your best day must stay below 50% of net profit.' },
      { q: 'What happened to the 75K and 100K accounts?', a: 'Take Profit Trader stopped selling them on Nov 23, 2026. Existing legacy 75K and 100K accounts can still be traded and reset under their original rules.' },
      { q: 'What platforms does Take Profit Trader support?', a: 'Fourteen: ' + andList(S(f, 0, 'Platforms').split(' · ')) + '.' }
    ]
  };
};

/* ============================== TOP ONE ============================== */
CONTENT['top-one-futures'] = function (f) {
  var slug = 'top-one-futures', ph = promoHead(slug, f);
  var eaEval = vals(DP(f, /^Elite Access/, /Evaluation Fee/))[0] || '—';
  var eaAct = S(f, 0, 'Activation Fee').replace(/ · /g, ' / ');
  // Top One's checkout showed these evaluation prices before any code (Dec 29, 2026); its help center says $39
  var eaCheckout = vals(DP(f, /^Elite Access/, /^Checkout Before a Code/), 4).join(' / ') || '—';
  var xz = DP(f, /^LaunchPad X-ZERO/, /^Price/);
  return {
    title: 'Top One Futures Review ' + YEAR + ': Elite Access, Ignite & Instant',
    meta: 'Top One Futures checked Dec 29, 2026: Elite Access, Elite Daily, Instant Sim, Ignite & X-ZERO rules, 90% sim split, 15-40% consistency.' + metaCode(f),
    h1: ['Top One Futures', 'Review (' + YEAR + ')', ': Elite Access, Elite Daily, Instant &amp; Ignite'],
    source: 'Top One’s help center and site',
    chooser: {
      h2: 'Top One Futures plans compared',
      intro: 'All five paths pay a flat 90% split on sim-funded accounts (80/20 once you reach Pre-Live or Live). Elite Access and Elite Daily are evaluations; Instant Sim Funded, Ignite and the limited LaunchPad X-ZERO start you funded with no evaluation.',
      plans: [
        { i: 0, id: 'elite-access', label: 'Elite Access', price: eaEval + ' eval, then ' + eaAct + ' activation' },
        { i: 1, id: 'elite-daily', label: 'Elite Daily', price: DP(f, /^Elite Daily/, /Monthly Price/) },
        { i: 2, id: 'instant-sim-funded', label: 'Instant Sim Funded', price: DP(f, /^Instant Sim/, /^Price/) + ' one-time' },
        { i: 3, id: 'ignite', label: 'Ignite', price: DP(f, /^Ignite/, /List Price/) + ' one-time' },
        { i: 4, id: 'x-zero', label: 'X-ZERO (limited)', price: xz + ' one-time (25K / 50K)' }
      ],
      priceLabel: 'List price',
      priceNote: 'List prices before any code, from Top One’s site and help center, Dec 29, 2026. Top One’s help center and homepage list Elite Access as a ' + eaEval + ' one-time evaluation at every size, while its checkout showed ' + eaCheckout + ' before any code on Dec 29, 2026; the activation fee is paid after you pass. Top One’s checkout sold Elite Daily as a one-time fee by default that day, while its help center still describes monthly billing. X-ZERO is a limited LaunchPad release (1,246 of 1,500 accounts left on Dec 29, 2026).',
      picks: [
        ['elite-access', 'Pick Elite Access if', 'you want a low one-time evaluation fee, a 1-day minimum (with 30 days to pass) and no DLL or consistency rule in the evaluation; funded accounts add a soft DLL and 40% consistency.'],
        ['elite-daily', 'Pick Elite Daily if', 'you want daily payouts and no consistency rule once funded; its 40% evaluation rule means 3 or more trading days in practice.'],
        ['instant-sim-funded', 'Pick Instant Sim Funded if', 'you want to skip the evaluation with higher payout caps than Ignite, and can work to a 6% first profit target and 20% consistency.'],
        ['ignite', 'Pick Ignite if', 'you want the cheapest instant-funding path and up to 10 same-size accounts, with a 15% consistency rule and a daily loss limit.'],
        ['x-zero', 'Pick X-ZERO if', 'you want to start funded with no consistency rule at all and can trade a hard daily loss limit, 1 or 2 minis with no scaling and 7 winning days per payout, while this limited release lasts.']
      ]
    },
    sections: [
      {
        id: 'payouts', nav: 'Payout rules', eyebrow: 'Payouts', h2: 'Payout rules at a glance',
        answer: 'Every Top One path pays 90/10 on sim-funded accounts, and every sim-funded withdrawal is capped until you go live. Elite Daily pays daily from day one; Elite Access pays after 5 profitable days; Instant Sim Funded and Ignite pay when a profit target and the consistency rule are met. Payouts go through Rise only.',
        body: table(['Plan', 'When you can request', 'Minimum', 'Cap per request'], [
          ['Elite Access', '5 profitable days of $200 / $250 / $300 / $350 and a balance above the buffer ($1,500 / $2,000 / $3,000 / $4,500) plus $500', '$500', '$1,000 / $1,500 / $2,000 / $2,500'],
          ['Elite Daily', 'Daily from day one; $1,500 / $2,500 / $3,500 / $4,500 must stay in the account', '$500', '$750 / $1,000 / $1,500 / $2,250'],
          ['Instant Sim Funded', 'Profit target of 6% of the starting balance for the 1st payout, then 5%, then 4%, plus 20% consistency', 'Not stated', '$1,000 / $2,000 / $2,500 / $3,000 (accounts bought on or after Jul 27, 2026)'],
          ['Ignite', '5% profit target per payout plus 15% consistency; no minimum days', '$250', '$500 / $1,000 / $1,500 / $2,000'],
          ['X-ZERO (limited, 25K / 50K)', '7 winning days of $125 / $250 and a balance above a $1,000 / $1,500 buffer; no consistency rule', '$250 / $500', '25K $750, then $1,000, then $1,250; 50K $1,500, then $2,000, then $2,500']
        ], { caption: 'Top One Futures payout rules by plan' }) +
          note('Sizes 25K / 50K / 100K / 150K unless the row says otherwise, from Top One’s help center, Dec 29, 2026. On the Elite plans, from the 2nd payout at least 50% of each payout must be new profit since the last one. Top One considers you for live after 5 payouts on Elite Daily and 3 on the other plans; Pre-Live accounts pay 80/20 with withdrawal caps of $2,000 / $4,000 / $8,000 / $12,000 before full Live. ' +
            IF(sub(slug, 'payout-rules'), 'Full detail: <a href="' + sub(slug, 'payout-rules') + '">Top One Futures payout rules</a>.')) +
          prose([h3('Path to Live (Top One’s help center, Dec 24, 2026)'), ul([
            'New Live accounts run on Rithmic, on any platform except NinjaTrader, and need CME Level 2 data at $175 a month (Top One pays the first month and takes it back from your first payout).',
            'Instead of going live you can take a Pre-Live cash option of $500 / $1,000 / $1,500 / $2,000. Pre-Live payouts are daily with a $200 minimum, and you can hold up to 5 live accounts.',
            'A Pre-Live or Live breach starts a mandatory 3-week cooling-off period.'
          ])])
      },
      {
        id: 'fees', nav: 'Fees', eyebrow: 'Fees', h2: 'Activation fees, resets and the Elite Access evaluation fee',
        answer: 'Top One’s help center lists Elite Access at ' + eaEval + ' one-time at every size (its checkout showed ' + eaCheckout + ' before any code on Dec 29, 2026); after you pass you pay an activation fee of ' + eaAct + '. Elite Daily has no activation fee, and Instant Sim Funded, Ignite and X-ZERO are single one-time payments with no resets.',
        body: prose([ul([
          'Elite Access Intraday (an intraday-trailing funded drawdown that locks at start + $100 at your first payout request): activation $90 / $123 / $168 / $233 and funded resets of $149 / $249 / $449 / $649.',
          'Elite Access Static: a static evaluation drawdown, then an end-of-day trailing drawdown once funded, with the regular Elite Access activation and reset fees. Its help articles are still published, but Top One’s checkout had no standalone Static option on Dec 29, 2026.',
          'Elite Access resets: $35 for the evaluation; $299-$1,349 for funded accounts.',
          'Elite Daily: Top One’s checkout and help center disagree on billing (one-time by default at checkout on Dec 29, 2026, monthly per its help center). Funded resets are $299 / $499 / $849 / $1,250, and an evaluation reset follows the current evaluation price ($93 / $115 / $214 / $297 on Top One’s homepage, Dec 29, 2026).',
          'No resets on Instant Sim Funded, Ignite or X-ZERO, and no account can be reset after it has taken a payout. X-ZERO has no activation fee.',
          'Top One stopped selling its No-DLL add-on on Nov 30, 2026; accounts bought with it keep it.'
        ])])
      },
      {
        id: 'rules', nav: 'Trading rules', eyebrow: 'Rules', h2: 'Top One trading rules for every account',
        answer: 'Every Top One account closes trades at 4:10 PM ET (4:00 PM on Friday), so you can’t hold overnight. Bots and EAs are banned, trades must stay open for more than 10 seconds and 14 days without a trade is a hard breach.',
        body: prose([ul([
          'Ignite’s own overview says 4:00 PM ET every day, earlier than the firm-wide 4:10 PM.',
          'Trading from a restricted country is a hard breach; Top One’s list includes the Philippines, Indonesia, Pakistan, Turkey, Ukraine, Vietnam and Russia.',
          'Top One has a strict no-refund policy.',
          'Purchase cap: 60 purchases per rolling 30 days across every program, resets and free promotional accounts included. The checkout doesn’t stop you buying more, but accounts over the limit may be closed and their profits forfeited.',
          'Payouts go only through Rise, and you need a verified Rise account.'
        ])])
      },
      {
        id: 'news', nav: 'News & accounts', eyebrow: 'News & limits', h2: 'Top One news rules and account limits',
        answer: 'Funded Elite Access and Elite Daily accounts may not trade 2 minutes before or after high-impact news; Instant Sim Funded and Ignite have no news rule. Account limits are per household and per category.',
        body: table(['Category', 'Account limit'], [
          ['Elite Access (incl. its Intraday variant)', '10 funded, same size; up to 40 evaluations per rolling 30 days'],
          ['Elite Daily', '5, evaluation and funded combined; up to 10 evaluations per rolling 30 days'],
          ['Instant Sim Funded', '5 on 25K / 50K, or 3 on 100K / 150K'],
          ['Ignite', '10, same size'],
          ['X-ZERO (limited release)', '3 LaunchPad accounts, all the same size']
        ], { caption: 'Top One account limits' }) +
          note('Every purchase counts toward Top One’s cap of 60 per rolling 30 days (resets included). Top One’s articles conflict on whether Elite Daily sizes can be mixed. Copy trading is allowed only between accounts of the same plan type and size, never with another person. If anyone in the household is live, no sim accounts are allowed. ' + L(U.news, 'News rules by firm') + '.')
      },
      {
        id: 'promo-code', nav: ph.nav, eyebrow: 'Prices & code', h2: ph.h2,
        answer: promoAnswer(slug, f),
        body: prose([
          p('What we saw on Dec 29, 2026: Top One’s own checkout preview, which loads before you open an account, recognised CHAMP as a partner code and priced it the same as Top One’s own holiday sale, which runs through Dec 31, 2026 (the Elite Access evaluation came to $39 at every size, from ' + eaCheckout + ' before a code, and Ignite to half its list price).'),
          p('The amount may change once that sale ends, and some of Top One’s other promotions previewed lower prices on some plans, so compare the total at checkout before you pay. While the sale runs, Top One also raises the Elite Access account cap from 10 to 20. The tables on this page show Top One’s standard terms from its help center.')
        ]) + promoFoot(slug, f)
      }
    ],
    faq: [
      { q: 'Does Top One Futures have an activation fee?', a: 'Only on Elite Access: ' + eaAct + ' after you pass the evaluation (Elite Access Intraday: $90 / $123 / $168 / $233). Elite Daily has no activation fee, and Instant Sim Funded, Ignite and X-ZERO are one-time purchases.' },
      { q: 'Is Top One Elite Daily monthly or one-time?', a: 'Top One’s own pages disagree. Its checkout sold Elite Daily as a one-time fee by default (' + DP(f, /^Elite Daily/, /Monthly Price/) + ' list) on Dec 29, 2026, while its help center still describes a monthly subscription, so check the billing line at checkout.' },
      { q: 'Does Top One Futures use Tradovate?', a: 'Yes. Top One runs on Tradovate, NinjaTrader, BlackArrow, WealthCharts, Hyperprop and DeepCharts, with TradingView through Tradovate.' },
      { q: 'Does Top One Futures have a consistency rule?', a: 'Yes, at different stages: Elite Access 40% once funded (none in the evaluation), Elite Daily 40% in the evaluation (none once funded), Instant Sim Funded 20% and Ignite 15%. The limited X-ZERO has none.' },
      { q: 'Does Top One Futures have a daily loss limit?', a: 'Elite Access has none in the evaluation but a soft DLL once funded ($500 / $1,000 / $1,250 / $1,750). Elite Daily ($500 / $1,000 / $1,250 / $1,750), Instant Sim Funded ($625-$3,000) and Ignite ($500-$3,000) all have one, and X-ZERO has a hard $750 / $1,500 DLL. Top One stopped selling its No-DLL add-on on Nov 30, 2026.' },
      { q: 'How many Top One Futures accounts can I have?', a: 'Limits are per household and per category: Elite Access 10, Elite Daily 5 (evaluation and funded combined), Instant Sim Funded 5 on 25K/50K or 3 on 100K/150K, Ignite 10 and X-ZERO 3, inside a cap of 60 purchases per rolling 30 days.' + accountsLink() },
      { q: 'Can you trade news on Top One Futures?', a: 'Not around high-impact news on funded Elite Access and Elite Daily accounts (no trades 2 minutes before or after). Instant Sim Funded and Ignite have no news rule.' + newsLink() },
      { q: 'What is Top One’s LaunchPad?', a: 'Limited releases sold in small batches. X-Ultra, X-Daily Spark and X-HYPER are no longer sold; the current release, X-ZERO (25K / 50K, instant funded, no consistency rule, ' + xz + ' one-time), showed 1,246 of 1,500 accounts left on Dec 29, 2026.' },
      { q: 'Is there a Top One Futures promo code?', a: 'Yes: code CHAMP. Top One’s checkout shows the price with it before you open an account. On Dec 29, 2026 it priced CHAMP the same as Top One’s own holiday sale, which runs through Dec 31, so check the total there before you pay.' },
      { q: 'Is Top One Futures the same as Top One Trader?', a: 'No. Top One Futures, LLC and Top One Trader Ltd are separate companies that cross-promote each other. This review covers Top One Futures (toponefutures.com).' }
    ]
  };
};

/* ============================== MY FUNDED FUTURES ============================== */
CONTENT['my-funded-futures'] = function (f) {
  var slug = 'my-funded-futures', ph = promoHead(slug, f);
  var rapid = DP(f, /^Funded Futures Rapid/, /^Price/), eod = DP(f, /^Rapid EOD/, /^Price/), pro = DP(f, /^Funded Futures Pro/, /^Price/);
  var builder = DP(f, /^Builder/, /^Price/), sig = vals(DP(f, /^Signature/, /^Price/), 3), sigReset = vals(DP(f, /^Signature/, /^Reset Fee/), 3);
  var eodDll = vals(DP(f, /^Rapid EOD/, /^DLL Version/), 2), rapidDll = vals(DP(f, /^Funded Futures Rapid/, /^DLL Version/), 4);
  // Signature is sold on Hyperprop and on Tradovate ($15 more) since Dec 2026
  var sigT = vals(DP(f, /^Signature/, /^Price on Tradovate/), 3), sigResetT = vals(DP(f, /^Signature/, /^Reset Fee on Tradovate/), 3);
  [[rapidDll, 4], [sig, 3], [sigT, 3], [sigReset, 3], [sigResetT, 3], [eodDll, 2]].forEach(function (x, k) {
    if (x[0].length !== x[1]) WARN.push('my-funded-futures: price list ' + k + ' has ' + x[0].length + ' values, not ' + x[1]);
  });
  return {
    title: 'My Funded Futures (MFFU) Review ' + YEAR + ': All 5 Plans Compared',
    meta: 'My Funded Futures Rapid, Pro, Builder & Signature checked Dec 29, 2026: one-time fees, no activation fee, no DLL by default on Rapid & Pro.' + metaCode(f),
    h1: ['My Funded Futures (MFFU)', 'Review (' + YEAR + ')', ': Rapid, Pro, Builder &amp; Signature'],
    // firms.js tagline says "No activation fee" only; the DLL qualifier matters (Builder has a soft daily pause)
    tagline: 'Rapid · Rapid EOD · Pro · Builder · Signature — no activation fee, no DLL by default on Rapid, Rapid EOD & Pro',
    source: 'MFF’s help center and plan pages',
    chooser: {
      h2: 'Rapid vs Rapid EOD vs Pro vs Builder vs Signature',
      intro: 'Every MFF plan is a one-time purchase (no monthly renewals since Aug 2026) with no activation fee. Rapid, Rapid EOD and Pro have no daily loss limit by default; Rapid and Rapid EOD also come in a cheaper version with one.',
      plans: [
        { i: 0, id: 'rapid', label: 'Rapid', price: rapid + '<br>DLL version ' + rapidDll.join(' / ') },
        { i: 1, id: 'rapid-eod', label: 'Rapid EOD', price: eod + ' (25K / 50K)' },
        { i: 2, id: 'pro', label: 'Pro', price: pro + ' (50K-150K)' },
        { i: 3, id: 'builder', label: 'Builder', price: builder },
        { i: 4, id: 'signature', label: 'Signature', price: sig.join(' / ') + ' on Hyperprop, ' + sigT.join(' / ') + ' on Tradovate (5K-20K)' }
      ],
      priceLabel: 'One-time list price',
      priceNote: 'List prices from MFF’s plan pages and checkout, Dec 29, 2026. Rapid’s optional DLL version (a $500 / $1,000 / $1,750 / $2,500 daily loss limit; MFF doesn’t say whether it pauses or breaches the account) costs ' + rapidDll.join(' / ') + ', and Rapid EOD’s ' + eodDll.join(' / ') + '. Since Dec 17, 2026 Signature buyers can upgrade the split at checkout (90/10 or 95/5, for more). Pro 50K One-Day costs $379.',
      picks: [
        ['rapid', 'Pick Rapid if', 'you want daily payouts at 90/10 with no daily loss limit by default (a cheaper DLL version exists), and can trade a funded drawdown that trails intraday until it locks.'],
        ['rapid-eod', 'Pick Rapid EOD if', 'you want daily payouts but an end-of-day drawdown in the funded stage too; 25K/50K only, 4-day minimum, with a cheaper optional DLL version.'],
        ['pro', 'Pick Pro if', 'you want no DLL and no funded consistency rule, and are fine with payouts every 14 days at 80/20 and a $1,000 minimum. Since Nov 23, 2026 you can hold one sim-funded Pro per size.'],
        ['builder', 'Pick Builder if', 'you want a 1-day pass and a defined route to a real Live account after 5 sim payouts; it has a soft DLL and caps per cycle.'],
        ['signature', 'Pick Signature if', 'you want a small micros-only account with a static drawdown, no DLL or consistency rule and payouts any time. It runs on Hyperprop or Tradovate, one account at a time.']
      ]
    },
    sections: [
      {
        id: 'payout-rules', nav: 'Payout rules', eyebrow: 'Payouts', h2: 'My Funded Futures payout rules',
        answer: 'Rapid and Rapid EOD pay daily at 90/10 with a $500 minimum once you clear the buffer. Pro pays every 14 calendar days at 80/20 with a $1,000 minimum. Builder pays at 80/20 from 48 hours after your first trade, with a cap per cycle and a route to Live after 5 payouts. Signature pays any time at 80/20.',
        body: table(['Plan', 'How often', 'Before the first payout', 'Minimum', 'Cap', 'Split'], [
          ['Rapid', 'Daily; first payout 24 hours after the first funded trade', '$1,100 / $2,100 / $3,100 / $4,600 of realized profit (buffer)', '$500', 'No per-payout cap stated. A $10,000 net-profit session moves you to Live automatically (profit above $10K that day is forfeited)', '90/10'],
          ['Rapid EOD', 'Daily', '$1,100 / $2,100 buffer; after that $250 / $500 of net profit since the last payout', '$500', 'No cap per payout', '90/10'],
          ['Pro', 'Every 14 calendar days from the first trade', '$2,100 / $3,100 / $4,600 buffer, which must be cleared before any payout', '$1,000', '$100,000 in sim payouts per user; on a move to live up to $5,000 goes into a Reserve and the rest above the cap is forfeited', '80/20'],
          ['Builder', 'First request 48 hours after the first trade; each cycle needs 2 trading days and 50% consistency', '$1,100 / $2,100 / $3,100 / $4,600 buffer', '$250 / $500 / $1,000 / $1,500', '$1,000 / $2,000 / $3,000 / $4,500 per cycle', '80/20'],
          ['Signature', 'Any time, after closing positions', 'No buffer', '$100 / $250 / $250', 'Sim daily profit cap of $2,500 / $5,000 / $10,000 (profit above it is forfeited)', '80/20 (90/10 or 95/5 with a checkout upgrade; 90/10 live)']
        ], { caption: 'My Funded Futures payout rules by plan', stack: true }) +
          note('Sizes 25K / 50K / 100K / 150K (Rapid EOD 25K / 50K; Pro 50K-150K; Signature 5K / 10K / 20K), from MFF’s help center and plan pages, Dec 29, 2026. MFF says most payouts are approved instantly, with manual reviews taking 6-12 business hours. A per-payout cap that MFF does not state on Rapid is not the same as a confirmed unlimited payout. ' +
            IF(sub(slug, 'payout-rules'), 'Full detail: <a href="' + sub(slug, 'payout-rules') + '">My Funded Futures payout rules</a>.')) +
          prose([
            h3('How MFF moves you to a live account'),
            ul([
              '<strong>Rapid:</strong> a $10,000 net-profit session moves you to Live automatically. On Rapid accounts bought from Dec 14, 2026, buffer funds can’t be withdrawn on the move to live with fewer than 30 trading days (100% with 30 or more).',
              '<strong>Pro:</strong> 3 consecutive payouts on the same account, reaching the $100K cap or $20K of profit triggers a Live review. Pro live starts at $0 with an end-of-day trailing drawdown and no DLL.',
              '<strong>Builder:</strong> 5 approved sim payouts unlock a real Live account at Blue Row Capital: daily payouts, 80/20, an end-of-day drawdown, a live DLL of $600 / $1,000 / $1,750 / $2,500 and no consistency rule.',
              '<strong>Signature:</strong> 5 approved payouts or $5,000 requested.',
              '<strong>Blue Row Desk (from Dec 23, 2026):</strong> sim-funded accounts bought on or after Dec 23 get an invitation at the 10th payout, with Reserve caps of $1,000 / $2,000 / $3,000 / $4,500 for up to two accounts. Accepting means going live at Blue Row Capital (90/10, no DLL); declining pays 50% of the Reserve. Either way every sim-funded account closes (unpaid profit outside the Reserve is forfeited), and from then on you can buy only Eval to Live plans, permanently (MFF’s terms, section 30). MFF hasn’t said how the Desk fits with each plan’s own live trigger.',
              '<strong>Reserve:</strong> when you move live, up to $5,000 of sim profit is held in a Reserve and paid as a bonus later.',
              '<strong>Live accounts:</strong> they can’t be refused, and they pay CME professional data, commissions and platform fees from the balance.'
            ])
          ])
      },
      {
        id: 'drawdown', nav: 'Drawdown', eyebrow: 'Drawdown', h2: 'MFF drawdown: Rapid switches to intraday once funded',
        answer: 'Rapid uses an end-of-day drawdown in the evaluation, then an intraday trailing drawdown once funded: the funded account starts at $0 and the trail locks at +$100 or at your first payout. Rapid EOD keeps an end-of-day drawdown when funded. Pro and Builder trail end-of-day (Pro’s funded drawdown turns static at start + $100 after the first payout), and Signature’s drawdown never moves.',
        body: table(['Plan', 'Max drawdown', 'Drawdown type', 'Daily loss limit', 'Consistency'], [0, 1, 2, 3, 4].map(function (i) {
          return [titleCase(f.plansSummary[i].name.replace(/^FUNDED FUTURES /, '')), amp(S(f, i, 'Max Drawdown')), amp(S(f, i, 'Drawdown Type')), amp(S(f, i, 'Daily Loss Limit')), amp(S(f, i, 'Consistency Rule'))];
        }), { caption: 'MFF drawdown, DLL and consistency by plan', stack: true }) +
          note(L(U.dd, 'EOD vs intraday drawdown explained') + IF(U.ddCalc, ' · <a href="' + U.ddCalc + '">drawdown calculator</a>') + ' · ' + consLinks() + '.')
      },
      {
        id: 'news', nav: 'News & rules', eyebrow: 'News & rules', h2: 'MFF Tier-1 news rule and trading rules',
        answer: 'Tier-1 news (FOMC, NFP and CPI, plus EIA and agricultural reports for those markets) is prohibited on funded Rapid, Rapid EOD and Pro accounts from 2 minutes before to 2 minutes after. It is allowed in every evaluation and on Builder and Signature.',
        body: prose([ul([
          'Open positions are closed automatically at 4:10 PM ET, so there are no overnight holds.',
          'Every one-time account, sim-funded ones included, can be closed after 7 calendar days without a trade, and a closed sim-funded account forfeits its profit.',
          'High-frequency trading and hedging of any kind (for example NQ against MNQ) are banned. Automation is allowed if it doesn’t exploit sim fills.',
          'Rapid 50K sim-funded accounts bought from Dec 8, 2026 are capped at 4 minis (the evaluation stays at 5).'
        ]), p('Compare firms: ' + L(U.news, 'news trading rules by firm') + '.')])
      },
      {
        id: 'accounts', nav: 'Accounts', eyebrow: 'Limits', h2: 'How many MFF accounts can you have?',
        answer: 'No current MFF page states an evaluation cap. For Rapid, MFF’s help center allows 3 sim-funded accounts without a DLL and 5 with the DLL version from Dec 8, 2026, while its Rapid plan page still shows the older rule (5 if all are 25K or 50K, 3 if any is 100K or 150K). Pro allows one sim-funded account per size (since Nov 23, 2026), Builder 1 per user (2 on 25K), Rapid EOD 3 and Signature 1.',
        body: prose([p('Copy trading is allowed across all of your own accounts (Tradesyncer, Tradovate group trading or an external copier); copying other traders is not. Traders who have passed an MFF evaluation or held a sim-funded account (within 12 months, per MFF’s plan page) can also buy Studio Instant, a straight-to-sim-funded 5K or 10K account with a static intraday loss limit of $200 / $400 (open P&amp;L counts), 4 / 8 micros and an 80/20 split. ' + IF(U.accounts, '<a href="' + U.accounts + '">Account limits at every firm</a>.'))])
      },
      {
        id: 'promo-code', nav: ph.nav, eyebrow: 'Prices & code', h2: ph.h2,
        // owner rule: the dated Dec 29 observation appears ONLY here and on MFF's promo-code page, never as a CHAMP figure;
        // tools/pc-build.mjs allows it only in a clause that carries its date
        answer: promoAnswer(slug, f, 'Every MFF plan is a one-time purchase with no activation fee; these are list prices before any code.'),
        body: table(['Plan', 'List price', 'Reset fee'], [
          ['Rapid (25K-150K)', rapid + ' (DLL version ' + rapidDll.join(' / ') + ')', DP(f, /^Funded Futures Rapid/, /Reset Fee/).replace(/ \(.*$/, '')],
          ['Rapid EOD (25K / 50K)', eod + ' (DLL version ' + eodDll.join(' / ') + ')', DP(f, /^Rapid EOD/, /Reset Fee/)],
          ['Pro (50K-150K)', pro + ' (Pro 50K One-Day $379)', DP(f, /^Funded Futures Pro/, /Reset Fee/).replace(/ \(.*$/, '')],
          ['Builder (25K-150K)', builder + ' (50K $1,500-drawdown version $125)', DP(f, /^Builder/, /Reset Fee/).replace(/ \(.*$/, '')],
          ['Signature (5K-20K)', sig.join(' / ') + ' on Hyperprop, ' + sigT.join(' / ') + ' on Tradovate', sigReset.join(' / ') + ' on Hyperprop, ' + sigResetT.join(' / ') + ' on Tradovate']
        ], { caption: 'My Funded Futures list prices and reset fees' }) +
          note('List prices from MFF’s plan pages and checkout, Dec 29, 2026. Reset fees are from MFF’s own price catalog, which isn’t shown on a public page, so confirm them in your dashboard. MFF stopped taking crypto payments on Dec 11, 2026.') +
          prose([
            p('What we saw on Dec 29, 2026: through our link MFF filled in CHAMP automatically, and its checkout showed 50% off, labelled “Best public discount applied” (the $50K Rapid went from $209 to $104.50).'),
            p('MFF applies its best public discount, so the amount can change. MFF ties that rate to a new-customer offer, so returning buyers may see less, and the $15 Tradovate platform fee on Signature isn’t discounted. Check the total before you pay.')
          ]) +
          promoFoot(slug, f)
      }
    ],
    faq: [
      { q: 'Is My Funded Futures a monthly fee?', a: 'No. Since August 2026 every MFF plan is a one-time purchase with no monthly renewal.' },
      { q: 'Does My Funded Futures have a daily loss limit?', a: 'Not by default on Rapid, Rapid EOD and Pro, and never on Signature. Rapid and Rapid EOD sell optional DLL versions at a lower price (Rapid $500 / $1,000 / $1,750 / $2,500; Rapid EOD a $500 / $1,000 soft pause), Builder has a soft daily pause of $600 / $1,000 / $1,750 / $2,500, and Builder’s real Live account has a DLL.' },
      { q: 'Does My Funded Futures charge an activation fee?', a: 'No. Activation is $0 on every plan.' },
      { q: 'Does MFF have a consistency rule?', a: 'Only in the evaluation on Rapid (50%), Rapid EOD (30%) and Pro (50%), with none once funded. Builder is the reverse: no evaluation consistency, and 50% at the payout stage. Signature has none at any stage.' },
      { q: 'What is MFF Signature?', a: 'MFF’s permanent small-account plan, formerly called Studio: 5K / 10K / 20K, micros only, a static drawdown that never moves, no DLL or consistency rule and payouts any time at 80/20 (90/10 or 95/5 with a checkout upgrade since Dec 17, 2026). It runs on Hyperprop or Tradovate ($15 more), and you can hold one Signature account at a time.' },
      { q: 'Does MFF move you to a live account?', a: 'Yes: a $10,000 net-profit session on Rapid moves you Live automatically; Pro gets a Live review after 3 consecutive payouts, the $100K cap or $20K of profit; Builder gives a real Live account at Blue Row Capital after 5 approved sim payouts; Signature after 5 payouts or $5,000 requested. Up to $5,000 of sim profit goes into a Reserve paid later as a bonus. Sim-funded accounts bought from Dec 23, 2026 get a Blue Row Desk invitation at the 10th payout; after it every sim-funded account closes and only Eval to Live plans can be bought, whether you accept or decline. Live accounts can’t be refused.' },
      { q: 'How many MFF accounts can I have?', a: 'No current MFF page states an evaluation cap. For Rapid, MFF’s help center allows 3 sim-funded accounts without a DLL and 5 with the DLL version (its Rapid plan page still shows 5 if all are 25K/50K, 3 if any is 100K/150K). Pro allows one sim-funded account per size, Builder 1 per user (2 on 25K), Rapid EOD 3 and Signature 1. Copy trading across your own accounts is allowed.' + accountsLink() },
      { q: 'Can MFF close an inactive account?', a: 'Yes. Any one-time account, sim-funded ones included, can be closed after 7 calendar days without a trade, and a closed sim-funded account forfeits its profit.' },
      { q: 'How fast are My Funded Futures payouts?', a: 'MFF says most payouts are approved instantly, with manual reviews taking 6-12 business hours. Rapid can pay daily, with the first payout 24 hours after your first funded trade.' },
      { q: 'What happened to MFF Flex?', a: 'MFF retired the Flex plan. The current lineup is Rapid, Rapid EOD, Pro, Builder and Signature.' }
    ]
  };
};

/* ============================== FUNDEDNEXT ============================== */
CONTENT['fundednext'] = function (f) {
  var slug = 'fundednext', ph = promoHead(slug, f);
  var FN_HELP = 'https://helpfutures.fundednext.com/en/articles/16927573-referral-codes-links-campaigns';
  var FN_FLEX = 'https://helpfutures.fundednext.com/en/articles/15834431-what-is-fundednext-futures-flex-discount-offer';
  // One-Time Fee strings: offer prices, then later-purchase prices, then list (9 values each since Dec 18, 2026)
  var flexV = vals(DP(f, /^FLEX/, /One-Time Fee/)), proV = vals(DP(f, /^RAPID — Pro/, /One-Time Fee/));
  var dayV = vals(DP(f, /^RAPID — Daily/, /One-Time Fee/)), dirV = vals(DP(f, /^DIRECT/, /One-Time Fee/));
  var P = {
    flex: { offer: flexV.slice(0, 3), after: flexV.slice(3, 6), list: flexV.slice(6, 9) },
    pro: { offer: proV.slice(0, 3), after: proV.slice(3, 6), list: proV.slice(6, 9) },
    day: { offer: dayV.slice(0, 3), after: dayV.slice(3, 6), list: dayV.slice(6, 9) },
    dir: { offer: dirV.slice(0, 3), after: dirV.slice(3, 6), list: dirV.slice(6, 9) }
  };
  Object.keys(P).forEach(function (k) { ['offer', 'after', 'list'].forEach(function (t) { if (P[k][t].length !== 3) WARN.push('fundednext: ' + k + ' ' + t + ' price has ' + P[k][t].length + ' values, not 3'); }); });
  [flexV, proV, dayV, dirV].forEach(function (a, k) { if (a.length !== 9) WARN.push('fundednext: One-Time Fee row ' + k + ' has ' + a.length + ' values, not 9'); });
  function j(a) { return a.join(' / '); }
  return {
    title: 'FundedNext Futures Review ' + YEAR + ': Flex vs Rapid vs Direct',
    meta: 'FundedNext Futures (not CFD) Flex, Rapid & Direct checked Dec 29, 2026: up to 95% split, EOD drawdown, no DLL on Flex, 1-day Rapid pass, news allowed.',
    h1: ['FundedNext Futures', 'Review (' + YEAR + ')', ': Flex, Rapid &amp; Direct'],
    tagline: 'Flex · Rapid (Pro / Daily) · Direct (futures accounts only)',
    source: 'FundedNext’s futures help center',
    chooser: {
      h2: 'Flex vs Rapid vs Direct: which FundedNext Futures account?',
      intro: 'Every FundedNext Futures account is a one-time fee with no activation fee, an end-of-day trailing max loss and news trading allowed. Rapid comes in two funded versions, Pro and Daily, and Direct skips the challenge.',
      plans: [
        { i: 0, id: 'flex', label: 'Flex', price: j(P.flex.offer) + ' (a new futures user’s first purchase)' },
        { i: 1, id: 'rapid-pro', label: 'Rapid Pro', price: j(P.pro.offer) + ' (a new futures user’s first purchase)' },
        { i: 2, id: 'rapid-daily', label: 'Rapid Daily', price: j(P.day.offer) + ' (a new futures user’s first purchase)' },
        { i: 3, id: 'direct', label: 'Direct', price: j(P.dir.offer) + ' (a new user’s first purchase)' }
      ],
      priceLabel: 'Offer price',
      priceNote: 'FundedNext’s offer prices for a new user’s first purchase, from its futures help center (Dec 15-18, 2026; Direct was repriced on Dec 18); later purchases cost more (see the prices below). FundedNext’s own price table still says Flex’s offer covers the first 2 purchases, while its Dec 15 offer article says the first. List prices: Flex ' + j(P.flex.list) + ', Rapid ' + j(P.pro.list) + ', Direct ' + j(P.dir.list) + '.',
      picks: [
        ['flex', 'Pick Flex if', 'you want the highest split (95%) and no daily loss limit; payouts need 5 benchmark days, and the account ends after 5 rewards.'],
        ['rapid-pro', 'Pick Rapid Pro if', 'you want a 1-day pass with no challenge consistency and no DLL by default; rewards every 3 days with 40% funded consistency.'],
        ['rapid-daily', 'Pick Rapid Daily if', 'you want daily rewards and no consistency rule at any stage, and can trade under a daily loss limit.'],
        ['direct', 'Pick Direct if', 'you want to skip the challenge and its profit target, and can work to a 20% perpetual consistency rule, a soft DLL and a buffer before each withdrawal.']
      ]
    },
    sections: [
      {
        id: 'payout-rules', nav: 'Payout rules', eyebrow: 'Payouts', h2: 'FundedNext Futures payout rules',
        answer: 'Flex pays 95% after 5 benchmark days, Rapid Pro 90% every 3 days, Rapid Daily 90% daily and Direct 90% once its buffer and consistency rule are met. Rewards are requested at the end of the day, and every account concludes after 5 rewards.',
        body: table(['Account', 'When you can request', 'Per withdrawal', 'Split', 'Ends after'], [
          ['Flex (50K-150K)', '5 benchmark days ($200 / $200 / $250) and $500 of cycle profit; no buffer', '50% of profit, up to $1,500 / $2,500 / $4,000; $250 minimum', '95%', '5 rewards'],
          ['Rapid Pro (25K-100K)', 'Every 3 days, with $500 of cycle profit and 40% consistency', '$600 / $1,000 / $2,000 (withdrawals 1-3), then $850 / $1,250 / $2,500 (4-5); $250 minimum', '90%', '5 rewards'],
          ['Rapid Daily (25K-100K)', 'Daily, once the end-of-day balance reaches the buffer ($26,100 / $52,100 / $102,600) plus $500 of cycle profit; no minimum days', 'Same as Rapid Pro', '90%', '5 rewards'],
          ['Direct (50K-150K)', 'End of day, once the balance clears the buffer ($2,100 / $3,600 / $5,100) and the 20% perpetual rule is met (at least 5 trading days per withdrawal in practice)', '$800 / $1,500 / $2,000 minimum, $1,200 / $2,000 / $2,500 maximum', '90%', '5 rewards']
        ], { caption: 'FundedNext Futures payout rules by account', stack: true }) +
          note('From FundedNext’s futures help center, Dec 2026. Withdrawal methods have their own limits since Dec 4, 2026: USDT or USDC $250-$1,000 per withdrawal, RiseWorks $250 minimum with no maximum, card $250-$3,000, bank transfer $1,000-$50,000 (not in every country) and FNmarkets $250 minimum. A processing fee of up to 3.5% applies, and crypto is capped at $200 in some countries. The crypto cap sits below the largest Flex and Direct withdrawals, so those need another method (our reading). Placing a trade on a day removes that day’s transfer option. FundedNext says 99.99% of payouts are processed within 24 hours. After 15 rewards you can be considered for FundedNext’s live review pool, at its discretion. ' +
            IF(sub(slug, 'payout-rules'), 'Full detail: <a href="' + sub(slug, 'payout-rules') + '">FundedNext payout rules</a>. ') + IF(U.instantBest, '<a href="' + U.instantBest + '">Instant funding firms compared</a>.'))
      },
      {
        id: 'consistency', nav: 'Consistency & DLL', eyebrow: 'Consistency', h2: 'FundedNext Futures consistency rule and daily loss limit',
        answer: 'Flex has a 40% consistency rule in the challenge and none once funded. Rapid Pro is the reverse: none in the challenge and 40% once funded. Rapid Daily has no consistency rule at any stage, and Direct uses a 20% perpetual rule: your all-time best day against the current cycle’s profit.',
        body: table(['Account', 'Max loss (EOD)', 'Daily loss limit', 'Consistency'], [0, 1, 2, 3].map(function (i) {
          return [titleCase(f.plansSummary[i].name), amp(S(f, i, 'Max Drawdown')), amp(S(f, i, 'Daily Loss Limit')), amp(S(f, i, 'Consistency Rule'))];
        }), { caption: 'FundedNext Futures drawdown, DLL and consistency' }) +
          note('The max loss trails end of day (updated at 5 PM CT) and stops at the starting balance + $100; the first withdrawal locks it there. The DLLs are soft: trading stops for the day. Rapid Pro’s optional DLL add-on ($500 / $1,000 / $1,250) takes $20 / $40 / $50 off the price. More: ' + consLinks() + ' · ' + L(U.dll, 'daily loss limits explained') + '.')
      },
      {
        id: 'rules', nav: 'Trading rules', eyebrow: 'Rules', h2: 'FundedNext Futures trading hours and rules',
        answer: 'There is no overnight or weekend holding: every position must be closed by 3:10 PM CT, and anything still open is closed for you. News trading is allowed on every account type, but since Dec 18, 2026 FundedNext bans straddle orders (buy and sell stops or limits placed on both sides of price, for example before NFP).',
        body: prose([ul([
          '<strong>Inactivity:</strong> 30 consecutive days without a trade breaches a challenge or funded account; Direct breaches after 7 calendar days. FundedNext has paused the rule for every futures account from Dec 22, 2026 to Jan 4, 2027 (counting resumes Jan 5).',
          '<strong>Micro-scalping</strong> (profitable trades closed within 10 seconds): a warning at 30% of the cycle’s profit; at 40% or more, challenge progress is put on hold, and on a funded account that profit is deducted (the account isn’t ended).',
          '<strong>Prohibited:</strong> HFT, grid trading, hedging with correlated instruments, latency arbitrage, trading within 2% of a CME price limit, straddle orders, wash trading, spoofing or layering, exploiting simulated execution, tick scalping, coordinated hedging and account rolling.',
          '<strong>Labs:</strong> the limited Futures-FNL:006 account has expired and is no longer sold; existing holders keep its rules.'
        ])])
      },
      {
        id: 'accounts', nav: 'Accounts', eyebrow: 'Limits', h2: 'How many FundedNext Futures accounts can you have?',
        answer: 'Up to 5 active funded accounts per user and per household (same address or IP), with at most 10 issued per calendar month. Challenges can total up to $750K of combined allocation.',
        body: prose([p('Copying your own trades between your own FundedNext accounts, and to your own accounts at other firms (same name, verified), is allowed; signal services and group trading are not. ' + IF(U.accounts, '<a href="' + U.accounts + '">Account limits at every firm</a>.'))])
      },
      {
        id: 'promo-code', nav: ph.nav, eyebrow: 'Prices & code', h2: ph.h2,
        answer: confirmed(f) ? promoAnswer(slug, f) : 'Use code CHAMP at checkout. FundedNext’s help center says a partner code like CHAMP “matches the best available official FundedNext discount” (' + cite(FN_HELP, 'Referral Codes, Links &amp; Campaigns') + '), and FundedNext’s Flex offer article says its offer (47% on a new futures user’s first purchase, 40% after) applies with either an official or a partner coupon (' + cite(FN_FLEX, 'Flex offer') + '). Those are FundedNext’s own statements, not our test: we haven’t confirmed the amount at checkout ourselves, so check the total before you pay.',
        body: table(['Account', 'First purchase', 'Later purchases', 'List', 'Challenge reset'], [
          ['Flex (50K / 100K / 150K)', j(P.flex.offer) + ' (new futures users)', j(P.flex.after), j(P.flex.list), amp(S(f, 0, 'Reset Fee')).replace(/ · /g, ' / ').replace(/ \(.*$/, '')],
          ['Rapid Pro (25K / 50K / 100K)', j(P.pro.offer) + ' (new futures users)', j(P.pro.after), j(P.pro.list), amp(S(f, 1, 'Reset Fee')).replace(/ · /g, ' / ')],
          ['Rapid Daily (25K / 50K / 100K)', j(P.day.offer) + ' (new futures users)', j(P.day.after), j(P.day.list), amp(S(f, 2, 'Reset Fee')).replace(/ · /g, ' / ')],
          ['Direct (50K / 100K / 150K)', j(P.dir.offer) + ' (new users)', j(P.dir.after), j(P.dir.list), 'No resets']
        ], { caption: 'FundedNext Futures prices', stack: true }) +
          note('From FundedNext’s futures help center, Dec 15-18, 2026 (Direct repriced on Dec 18). FundedNext’s price table still labels Flex’s offer column for the first 2 purchases, while its Dec 15 offer article says a new user’s first purchase. Rapid Pro’s DLL add-on takes $20 / $40 / $50 off; with it the reset is $52.99 / $132.99 / $237.99. Resets apply in the challenge only.') +
          promoFoot(slug, f)
      }
    ],
    faq: [
      { q: 'Does FundedNext Futures use Tradovate?', a: 'Yes. FundedNext Futures runs on NinjaTrader, Tradovate and TradingView.' },
      { q: 'Does FundedNext Futures allow news trading?', a: 'Yes. News trading is allowed on every FundedNext Futures account type, but since Dec 18, 2026 FundedNext bans straddle orders: buy and sell stops or limits placed on both sides of price, for example before NFP.' + newsLink() },
      { q: 'Does FundedNext Futures have a daily loss limit?', a: 'Not on Flex, and on Rapid Pro only if you buy the optional DLL add-on ($500 / $1,000 / $1,250), which lowers the price. Rapid Daily has one ($500 / $1,000 / $1,250) and Direct has one ($1,000 / $2,000 / $3,000); both are soft and stop trading for the day.' },
      { q: 'Does FundedNext Futures have an activation fee?', a: 'No. Each account is a one-time fee with no activation fee.' },
      { q: 'Can you hold FundedNext Futures positions overnight?', a: 'No. Every position must be closed by 3:10 PM CT and anything still open is closed for you; trading reopens at 5:00 PM CT.' },
      { q: 'Is FundedNext Futures the same as FundedNext’s CFD program?', a: 'Same company, different product with its own rules. This review covers only the futures accounts. FundedNext’s published ' + f.payoutTotal + ' payout total covers all of its programs, not futures alone.' },
      { q: 'How many FundedNext Futures accounts can I have?', a: 'Up to 5 active funded accounts per user and per household (same address or IP), with at most 10 issued per calendar month. Challenges can total up to $750K of combined allocation.' + accountsLink() },
      { q: 'Does FundedNext Futures have instant funding?', a: 'Yes: Direct, in 50K / 100K / 150K, with no challenge or profit target. You clear a buffer and a 20% perpetual consistency rule, then withdraw at a 90% share. Its first-purchase price for new users was ' + j(P.dir.offer) + ' on Dec 29, 2026 (list ' + j(P.dir.list) + ', repriced Dec 18, 2026).' },
      { q: 'Which FundedNext Futures account has no consistency rule?', a: 'Rapid Daily: it has no consistency rule in the challenge or once funded. Flex drops its rule once funded, Rapid Pro only applies one once funded and Direct uses a 20% perpetual rule.' },
      { q: 'What happened to FundedNext Futures Legacy?', a: 'FundedNext no longer lists Legacy: it’s gone from its plan picker and price table, and its page redirects (Dec 29, 2026). Existing Legacy accounts keep their rules.' },
      { q: 'Is there a FundedNext promo code?', a: 'Use code CHAMP at checkout. FundedNext’s help center says partner codes like CHAMP match its best available official discount, and its Flex offer article says the Flex offer applies with an official or a partner coupon. We haven’t confirmed the amount at checkout ourselves, so check the total before you pay.' }
    ]
  };
};

/* ============================== VEST CAPITAL (multi-asset) ============================== */
// NOT a futures firm: every market is a USDC perpetual on Vest's own venue (firms.js assetClass "multi-asset").
// Plan tables read firms.js; prose cites the Dec 28-29, 2026 re-read of Vest's site, FAQ, docs, Prop Terms (Dec 28
// version) + Exchange Terms, public price catalog, quote responses and market list (the verified Vest fact sheet).
// Where Vest's own pages disagree we say so. Page rules: never call Vest US-friendly or UK-friendly; never state its
// "goes live" marketing as fact (its terms say every account is simulated); never promote its purchase-linked
// competition prize draws; never call CHAMP exclusive (other creator codes get the same rate); CHAMP copy goes through
// champLine()/promoAnswer() (10% off evaluations, 5% off Instant, Vest's checkout through Champ's link, Dec 29, 2026),
// and the referral label + commission line sit next to every button (REF_LABEL; Prop Terms §6B, Dec 28 version).
CONTENT['vest-capital'] = function (f) {
  var slug = 'vest-capital';
  var V = 'Vest’s site, Dec 29, 2026';
  function inst(re) { return DP(f, /^Instant/, re); }
  function one(re) { return DP(f, /^1-Step/, re); }
  function cus(re) { return DP(f, /^Custom 1-Step/, re); }
  function pct(a, b) { return usdNum(b) ? +(usdNum(a) / usdNum(b) * 100).toFixed(1) + '%' : '—'; }
  function range(arr) { return arr[0] + '-' + arr[arr.length - 1]; }
  function split(i) { return (String(S(f, i, 'Payout Split')).match(/^\d+%/) || ['—'])[0]; }
  function col(h, items) { return '<div class="fx-col"><h3 class="fx-h3">' + h + '</h3>' + prose([ul(items)]) + '</div>'; }
  var D = 'https://docs.vestmarkets.com/';

  // plan data (firms.js plansDetailed)
  var instSizes = inst(/^Account Sizes/).split(' / '), instPrice = inst(/^Price \(one-time\)/).split(' / ');
  var instChamp = inst(/^Price with CHAMP/).split(' / '), instDd = vals(inst(/^Max Drawdown/).replace(/\s*\(.*$/, ''));
  var oneSizes = one(/^Account Sizes/).split(' / '), oneTiers = one(/^Tiers/).split(' / ');
  var oneTarget = vals(one(/^Profit Target/)), oneDd = vals(one(/^Max Drawdown/)), onePrice = one(/^Price/).split(' / ');
  var cusSizes = cus(/^Account Sizes/).split(' / '), cusDefault = vals(cus(/^Default Build/));
  var cusSplit = cus(/^Profit Split/).replace(/\s*\(.*$/, '').match(/\d+%/g) || [];
  var cusLo = vals(cus(/^Cheapest/))[0] || '—', cusHi = vals(cus(/^Most Expensive/))[0] || '—';
  // CHAMP prices Vest's own page showed through Champ's link (Dec 29, 2026); the builder's $2.5K is our arithmetic
  var oneChamp = one(/^Price with CHAMP/).split(' / '), cusChamp = vals(cus(/^Default Build with CHAMP/).replace(/\s*\(.*$/, ''));
  function off(a, b) { return usdNum(b) ? Math.round((1 - usdNum(a) / usdNum(b)) * 100) + '% off' : ''; }
  [[instDd, instSizes], [instPrice, instSizes], [instChamp, instSizes], [oneTiers, oneSizes], [oneTarget, oneSizes], [oneDd, oneSizes], [onePrice, oneSizes],
    [oneChamp, oneSizes], [cusDefault, cusSizes], [cusChamp, cusSizes]].forEach(function (x, k) {
    if (x[0].length !== x[1].length) WARN.push('vest-capital: table column ' + k + ' has ' + x[0].length + ' values for ' + x[1].length + ' sizes');
  });
  var last = instSizes.length - 1;
  var instPctShort = pct(instDd[0], instSizes[0]) + ' on ' + instSizes[0] + ', ' + pct(instDd[1], instSizes[1]) + ' above';
  var instPctLong = pct(instDd[1], instSizes[1]) + ' of the account (' + pct(instDd[0], instSizes[0]) + ' on ' + instSizes[0] + ')';
  var onePct = pct(oneDd[0], oneSizes[0]), oneTgtPct = pct(oneTarget[0], oneSizes[0]);
  var floorLeft = usd(usdNum(instSizes[last]) - usdNum(instDd[last]));
  var champ = confirmed(f), instOff = off(instChamp[last], instPrice[last]), oneOff = off(oneChamp[oneChamp.length - 1], onePrice[onePrice.length - 1]);

  // Custom 1-Step builder price range per size: Vest's public price catalog (48 combinations per size, 336 in all),
  // Dec 29, 2026 (unchanged since Nov 30)
  var CUSTOM_RANGE = { '$1K': ['$13', '$65'], '$2.5K': ['$30', '$150'], '$5K': ['$55', '$260'], '$10K': ['$110', '$510'], '$25K': ['$270', '$1,260'], '$50K': ['$530', '$2,480'], '$100K': ['$1,110', '$5,200'] };
  // funded max leverage (Vest's market list, Dec 29, 2026; Vest's own symbol names) + the Temporary Leverage Limit cap
  var LEVERAGE = [
    ['FX perps (EUR, GBP, JPY, AUD, CAD, CHF, NZD)', '100x (since Nov 16, 2026)', '5x'],
    ['SP500-PERP (tracks the S&amp;P 500)', '75x', '5x'],
    ['NAS100-, RUS2000- and DJ30-PERP', '50x', '5x'],
    ['GOLD-PERP', '25x', '3x'],
    ['SILVER-PERP', '15x', '3x'],
    ['WTI-PERP (crude oil)', '10x', '—'],
    ['BRENT-, COPPER-, NATGAS- and PLATINUM-PERP', '5x', '—'],
    ['BTC', '25x', '— (24/7)'],
    ['ETH', '15x', '— (24/7)'],
    ['SOL', '10x', '— (24/7)'],
    ['HYPE and ZEC (ZEC listed Dec 17, 2026)', '5x', '— (24/7)'],
    ['NVDA', '25x', '1x at weekends and around its own earnings'],
    ['INTC, MU, SNDK, SPCX and TSLA', '10x', '1x at weekends and around their own earnings'],
    ['All other stocks and ETFs', '5x', '1x around their own earnings']
  ];

  return {
    title: 'Vest Capital Review ' + YEAR + ' (Vest Markets): Is It Legit?',
    meta: 'Vest Capital review, Dec 29, 2026: ' + instPrice[0] + ' to ' + instPrice[last] + ' instant accounts, USDC perps (not CME futures), 24h USDC payouts (Vest-stated), US/UK unconfirmed.',
    h1: ['Vest Capital (Vest Markets)', 'Review (' + YEAR + ')', ': Instant &amp; <span class="fx-nw">1-Step</span>'],
    tagline: 'Multi-asset USDC perpetuals, not CME futures · Instant · 1-Step',
    eyebrow: 'Multi-asset prop program review',
    source: 'Vest’s site, docs and terms',
    ctaTitle: 'Considering Vest Capital?',
    ctaNote: 'Read the US and UK eligibility and simulated-account notes above first.',
    changesAt: 0,
    alert: {
      label: 'Before you buy',
      title: 'Read this first · ' + V,
      items: [
        '<strong>Not CME futures.</strong> Every market is a USDC-settled perpetual contract on Vest’s own venue, including SP500-PERP and NAS100-PERP, which track the S&amp;P 500 and the Nasdaq 100. Crypto trades 24/7, everything else 24/5, with funding paid hourly. <a href="#markets">Markets</a>',
        '<strong>Simulated accounts.</strong> Vest’s Prop Trading Terms (updated Dec 28, 2026) say every account, Instant included, is simulated, and payouts are compensation from Vest’s own funds, although its landing page says a funded account “goes live”. <a href="#simulated">What the terms say</a>',
        '<strong>US and UK eligibility unconfirmed.</strong> The Prop Terms don’t list the US or the UK as prohibited, and Vest’s FAQ says a Payout Balance can be withdrawn where trading is blocked, but its Exchange Terms still bar US and UK persons from the site where that balance sits. US and UK traders: confirm with Vest before buying. <a href="#eligibility">Details</a>',
        '<strong>Two companies.</strong> The prop program is run by Vest Labs Inc., a Delaware corporation (Delaware law, arbitration in Wilmington). Your Primary Account sits with Vest Exchange Inc., a Panama company. <a href="#track-record">Operator and record</a>',
        '<strong>Crypto payouts.</strong> Request a payout any time from an account with no open positions or orders; Vest says it is usually paid within 24 hours into a Payout Balance in your Vest Primary Account, and you then withdraw USDC on Base or Arbitrum One. No fiat payout is documented. <a href="#payouts">Payout rules</a>'
      ].concat(pending(f) ? [] : ['<strong>Our link and code.</strong> What CHAMP takes off and when we checked it: <a href="#promo-code">Promo code</a>.'])
    },
    chooser: {
      h2: 'Vest Capital plans compared: Instant vs 1-Step',
      intro: 'Since Nov 23, 2026 there are two ways in, each a one-time fee with no subscription and no activation fee. Instant skips the evaluation; the 1-Step is an evaluation (prebuilt cards or a custom build) that creates a Live account of the same size when you pass (held until you have room under the 10-account / $500,000 funded limit). Every market is a USDC perpetual on Vest’s own venue, not a CME future.',
      custom: table(['Rule', 'Instant', '1-Step cards', 'Custom 1-Step (builder)'], [
        ['Sizes', inst(/^Account Sizes/), one(/^Account Sizes/), cus(/^Account Sizes/)],
        ['One-time price', inst(/^Price \(one-time\)/), one(/^Price/), cusLo + ' to ' + cusHi + ' (default build ' + cusDefault.join(' / ') + ')'],
        ['Profit target', 'None', oneTgtPct + ': ' + oneTarget.join(' / '), amp(cus(/^Profit Target/))],
        ['Max drawdown (static, counts open PnL)', instDd.join(' / ') + ' (' + instPctShort + ')', oneDd.join(' / ') + ' (' + onePct + ')', amp(cus(/^Max Drawdown/))],
        ['Daily loss limit', 'None', 'None', 'None'],
        ['Consistency', amp(S(f, 0, 'Consistency Rule')), amp(S(f, 1, 'Consistency Rule')), 'None'],
        ['Minimum days', amp(inst(/^Min/)), amp(one(/^Min/)), 'None'],
        ['Split', split(0), split(1), cusSplit.join(' / ')],
        ['Payouts', amp(inst(/^Payouts/)), amp(one(/^Payouts/)), 'Request any time once Live, with no open positions']
      ], { cls: 'fx-chooser', colIds: [null, 'instant', 'one-step', 'custom'], caption: 'Vest Capital plans compared' }) +
        note('From ' + V + ' and its public price catalog. Vest shows the prebuilt 1-Step cards to some visitors only; the same builds cost the same in its custom builder. The 2-Step and every plan with a hard daily loss limit were withdrawn on Nov 23, 2026; accounts bought earlier keep their rules, and Vest lists them as coming soon in “Vest Experimental”. Accounts up to $50K need no identity verification; the $100K accounts do.'),
      picks: [
        ['instant', 'Pick Instant if', 'you want to skip the evaluation and keep ' + split(0) + ', and can trade inside a tight static floor that counts open losses: ' + instPctLong + '. The fee equals that drawdown.'],
        ['one-step', 'Pick the 1-Step cards if', 'you want a wider ' + onePct + ' drawdown and a single ' + oneTgtPct + ' target with no time limit, at ' + range(onePrice) + ' for ' + range(oneSizes) + '.'],
        ['custom', 'Build a custom 1-Step if', 'you want to set the target, drawdown and split yourself, from ' + cusSizes[0] + ' to ' + cusSizes[cusSizes.length - 1] + '; prices run from ' + cusLo + ' to ' + cusHi + '.']
      ]
    },
    sections: [
      {
        id: 'markets', nav: 'Not futures', eyebrow: 'Markets', h2: 'What Vest Capital trades: USDC perpetuals, not CME futures',
        answer: 'Vest Capital is the funded-account program of Vest Markets, and it is not a futures prop firm. Every market is a USDC-margined perpetual contract on Vest’s own venue: no expiry, funding paid hourly and cross margin only. That includes SP500-PERP and NAS100-PERP, which track the S&amp;P 500 and the Nasdaq 100 but are Vest’s own contracts, not CME futures.',
        body: table(['Market group', 'Perps trading', 'Trading hours'], [
          ['Single stocks', '30', '24/5'],
          ['ETFs (EWY, IWM, QQQ, SMH and SPY)', '5', '24/5'],
          ['Indices (SP500-, NAS100-, RUS2000- and DJ30-PERP)', '4', '24/5'],
          ['Commodities (GOLD-, SILVER-, WTI-PERP and four more)', '7', '24/5'],
          ['FX (EUR, GBP, JPY, AUD, CAD, CHF, NZD)', '7', '24/5'],
          ['Crypto (BTC, ETH, SOL, HYPE and ZEC)', '5', '24/7']
        ], { caption: 'Vest perpetual markets by group, Dec 29, 2026' }) +
          note('Vest’s market list showed 58 USDC perps trading on Dec 29, 2026; its landing page says “50+ Markets”. Vest lists and delists markets often: ZEC was listed on Dec 17, 2026, and SKHY (SK hynix) went reduce-only on Dec 18 and was removed on Dec 24.') +
          prose([
            h3('What changes if you trade futures today'),
            ul([
              '<strong>No CME contracts or futures platforms.</strong> You trade in Vest’s own web app, with TradingView charts and Market, Limit and Scale orders. Vest’s FAQ and docs list no NinjaTrader, Tradovate, Rithmic or MT4/MT5 connection, and API trading is not allowed on funded accounts.',
              '<strong>Sizes are not contracts.</strong> You size an order in USDC or in the market’s own units, so a futures contract count doesn’t carry over one-for-one.',
              '<strong>Funding every hour.</strong> Perps have no expiry or rollover, but funding payments settle hourly on top of trading fees.',
              '<strong>Weekend closes.</strong> Index and commodity perps close from Friday 5:00 PM to Sunday 6:00 PM ET, single stocks from Friday 8:00 PM to Sunday 8:00 PM ET, and FX is locked over the weekend; crypto trades 24/7. Leverage is cut from Friday 4:10 PM ET (see <a href="#trading-rules">trading rules</a>).',
              '<strong>Sign-up</strong> is by email, Google or a crypto wallet, with no username or password.'
            ])
          ])
      },
      {
        id: 'prices', nav: 'Prices', eyebrow: 'Prices', h2: 'Vest Capital prices for every plan and size',
        answer: 'Every Vest Capital product is a one-time fee: no subscription, no activation fee and no resets (a breached account is replaced by buying a new one). Instant costs exactly its max drawdown, ' + range(instPrice) + '. The 1-Step cards cost ' + range(onePrice) + ', and a custom 1-Step runs from ' + cusLo + ' to ' + cusHi + '.',
        body: h3('Instant: no evaluation, ' + split(0) + ' split, no daily loss limit') +
          table(['Account', 'Max drawdown (static)', 'Drawdown %', 'One-time price'].concat(champ ? ['With CHAMP (' + instOff + ')'] : []), instSizes.map(function (s, i) {
            return [s, instDd[i] || '—', pct(instDd[i], s), instPrice[i] || '—'].concat(champ ? [instChamp[i] || '—'] : []);
          }), { caption: 'Vest Capital Instant prices', stack: true }) +
          (champ ? note('“With CHAMP” prices are the ones Vest’s own page showed through our link on Dec 29, 2026, not our arithmetic. The $100K account needs identity verification.') : '') +
          h3('1-Step evaluation cards: ' + oneTgtPct + ' target, ' + onePct + ' static drawdown, ' + split(1) + ' split') +
          table(['Tier', 'Account', 'Profit target', 'Max drawdown', 'Price'].concat(champ ? ['With CHAMP (' + oneOff + ')'] : []), oneTiers.map(function (t, i) {
            return [t, oneSizes[i], oneTarget[i], oneDd[i], onePrice[i]].concat(champ ? [oneChamp[i] || '—'] : []);
          }), { caption: 'Vest Capital 1-Step prices', stack: true }) +
          h3('Custom 1-Step builder') +
          table(['Option', 'Choices'], [
            ['Account', amp(cus(/^Account Sizes/))], ['Profit target', amp(cus(/^Profit Target/))], ['Max drawdown (static)', amp(cus(/^Max Drawdown/))],
            ['Daily loss limit', amp(cus(/^Daily Loss/))], ['Profit split', amp(cus(/^Profit Split/))], ['Price', amp(cus(/^Price range/))]
          ], { caption: 'Vest Capital custom 1-Step options' }) +
          table(['Account', 'Default build'].concat(champ ? ['Default build with CHAMP (' + oneOff + ')'] : []).concat(['Cheapest combination', 'Most expensive combination']), cusSizes.map(function (s, i) {
            var r = CUSTOM_RANGE[s] || ['—', '—'];
            return [s, cusDefault[i] || '—'].concat(champ ? [cusChamp[i] || '—'] : []).concat([r[0], r[1]]);
          }), { caption: 'Vest Capital custom 1-Step price range by size' }) +
          note('Every combination is priced separately (48 per size, 336 in all). At every size the cheapest is a 20% target, 6% drawdown and 70% split; the most expensive is a 5% target, 8% drawdown and 95% split. Our reading of the catalog: a lower target, a larger drawdown and a higher split each cost more. Prices from Vest’s site and public price catalog, Dec 29, 2026 (unchanged since Nov 30).' +
            (champ ? ' The default build with CHAMP is what Vest’s page showed through our link on Dec 29, 2026, except the $2.5K, which is our arithmetic at the same rate.' : '')) +
          prose([
            h3('How you pay'),
            ul([
              'Vest’s FAQ lists card, Apple Pay or Google Pay, crypto and your Payout Balance. Its checkout settings named TailoredPay as the default provider on Dec 29, 2026, with Stripe for the $500 Instant. We didn’t complete a purchase, so confirm the provider and any fees there.',
              'You can’t pay with funds deposited to your Primary Account, but funded profits and affiliate commission (your Payout Balance) can buy new accounts.',
              'Refunds only within 3 days and only if you haven’t traded: see <a href="#accounts">limits and refunds</a>.'
            ])
          ])
      },
      {
        id: 'drawdown', nav: 'Drawdown', eyebrow: 'Loss limits', h2: 'Vest Capital drawdown and daily loss limit',
        answer: 'The max drawdown is static: a fixed floor set from your starting capital that never trails, checked intraday against account value including open losses. It is ' + instPctLong + ' on Instant, ' + onePct + ' on the 1-Step cards and 6%, 7% or 8% in the builder. No plan on sale since Nov 23, 2026 has a hard daily loss limit; accounts bought earlier keep theirs.',
        body: table(['Plan', 'Max drawdown (static)', 'Daily loss limit'], [
          ['Instant', instDd.join(' / ') + ' (' + instPctShort + ')', 'None'],
          ['1-Step cards', oneDd.join(' / ') + ' (' + onePct + ')', 'None'],
          ['Custom 1-Step', amp(cus(/^Max Drawdown/)), 'None'],
          ['Accounts bought before Nov 23, 2026', 'As bought', '3% or 4% if bought with one (resets 8:00 PM ET)']
        ], { caption: 'Vest Capital drawdown and daily loss limit by plan' }) +
          prose([
            h3('What ends an account'),
            p('A breach closes the account immediately and permanently: no warning, no grace period, no reset and no retry. You buy a new account instead. The drawdown applies in the evaluation and once Live, overnight and over weekends. Trading fees apply in the evaluation the same as once funded, and they count toward your drawdown.'),
            h3('Personal Limits'),
            p('Since Nov 23, 2026 you can set your own daily loss limit and daily profit target on any funded account, reset at 6:00 PM ET. Hitting one closes your positions on open markets and cancels opening orders, but the account stays open.'),
            h3('Fine print'),
            ul([
              '<strong>The floor itself.</strong> Vest’s FAQ and docs now agree that an account closes when its value falls below the floor; equality alone doesn’t breach. We’d still treat the floor as the limit.',
              '<strong>Older daily limits.</strong> On accounts that still have one, the limit is set from the 8:00 PM ET reset balance and checked against equity, open PnL included (Vest’s FAQ and docs agree).'
            ]),
            h3('Instant: the fee is the whole loss allowance'),
            p('On Instant the fee equals the drawdown, so ' + instPrice[last] + ' buys a ' + instSizes[last] + ' account that closes at ' + floorLeft + ' of account value, open losses included, with leverage of up to 100x on FX perps and 75x on SP500-PERP. Payouts don’t move the floor: only profit above starting capital can be paid out, so each payout brings your balance back toward it (our reading of Vest’s docs).'),
            p(L(U.dd, 'Drawdown types explained') + ' · ' + L(U.dll, 'what a daily loss limit is') + '.')
          ])
      },
      {
        id: 'trading-rules', nav: 'Leverage & rules', eyebrow: 'Trading rules', h2: 'Leverage, news, weekend and trading rules',
        answer: 'There is no consistency rule, no minimum number of trading days and no time limit. News trading, scalping and HFT-style trading are allowed, and you can hold overnight and over weekends. But Vest cuts leverage around major news releases and at weekends, and you can’t trade through an API on any funded account.',
        body: table(['Market', 'Funded max leverage', 'Temporary cap (weekends and news)'], LEVERAGE, { caption: 'Vest Capital funded leverage by market, Dec 29, 2026' }) +
          note('Max leverage from Vest’s market list, Dec 29, 2026. Vest’s docs say funded accounts support up to 100x, market-dependent, and its FAQ says the limit is shown in the order form, while every plan in its price catalog still carries a 5x max-leverage field; Vest doesn’t say which governs.') +
          prose([
            h3('Temporary Leverage Limits'),
            ul([
              'From Friday 4:10 PM ET until the weekend reopen, the index perps (SP500, NAS100, RUS2000 and DJ30) and all 7 FX perps drop to 5x, GOLD and SILVER to 3x, and the INTC, MU, NVDA, SNDK, SPCX and TSLA perps to 1x. Before holidays the cut starts earlier: Dec 24 at 12:10 PM ET and Dec 31 at 4:10 PM ET in 2026.',
              'The same cuts apply from 5 minutes before to 1 minute after NFP, CPI, PPI and FOMC releases and NVIDIA earnings, and a single stock is capped at 1x around its own earnings.',
              'Positions more than 2% above the reduced cap are cut down to it. If your account is more than 1% in drawdown, those positions are closed in full instead. Nothing is reduced if your account can cover the margin the new limits require.'
            ]),
            h3('Fees')
          ]) +
          table(['Market', 'Maker', 'Taker'], [
            ['Index and commodity perps', '0', '0.25 bp (0.0025%)'],
            ['FX perps', '0', '0.15 bp (0.0015%)'],
            ['Crypto, stocks and ETFs', '0', '1 bp (0.01%)']
          ], { caption: 'Vest trading fees, Dec 29, 2026' }) +
          note('From Vest’s market list, Dec 29, 2026. Funding payments come on top.') +
          prose([
            h3('What is banned, and what isn’t'),
            ul([
              'API trading on any funded account: evaluation or Live, Instant included.',
              'Self-matching (trading against yourself), which Vest’s docs say leads to a ban, and collusion with other traders. Opposite positions across your own accounts are allowed (Prop Terms §5 and Vest’s FAQ).',
              'Under the Prop Terms: manipulating prices, funding rates or oracles; wash trading, spoofing and layering; front-running Vest’s hedges; multiple identities; exploiting latency, errors or payout calculations; and using a VPN to get around restrictions.'
            ]),
            p('There is no per-trade position-size cap beyond the loss limits and margin. Multi-Account Trading can place one order across up to 10 of your own Vest accounts (Copy or Proportional sizing); it needs a completed profile and is off by default.')
          ])
      },
      {
        id: 'payouts', nav: 'Payouts', eyebrow: 'Payouts', h2: 'Vest Capital payout rules: paid in USDC',
        answer: 'Request a payout from an Instant or Live account any time, as often as you like, with no cap on the amount, as long as the account has no open positions or orders. Vest says payouts are usually paid within 24 hours into a Payout Balance inside your Vest Primary Account; you then withdraw it as USDC on Base or Arbitrum One. Vest documents no bank or fiat payout for traders.',
        body: table(['Rule', 'Vest Capital'], [
          ['Split', split(0) + ' on Instant; ' + split(1) + ' on the 1-Step cards; ' + cusSplit.join(' / ') + ' in the builder. Fixed at purchase, with no further fees or deductions'],
          ['When', 'Any time from an account with no open positions or orders: no minimum days, no payout buffer, no consistency rule. Evaluation profits are not paid; passing creates a Live account of the same size'],
          ['Minimum request', '$1, per Vest’s FAQ and docs (its landing page still says “No payout minimum”)'],
          ['Processing', 'Usually paid within 24 hours (Vest-stated); larger amounts can go to manual review, and a request can’t be cancelled. Vest renamed “Claim” to “Request Payout” on Dec 20, 2026'],
          ['Where it goes', 'A Payout Balance inside your Vest Primary Account, separate from the Trading Balance. From it you can withdraw USDC, move it to the Trading Balance where trading is allowed, or buy new accounts'],
          ['Withdrawals', '1 to 150,000 USDC per request from the Payout Balance, on Base or Arbitrum One whatever your sign-up type (other chains apply only to Trading Balance withdrawals from wallet sign-ups); 24-hour processing and no withdrawal fee. Vest no longer states the $50,000 rolling limit it published before'],
          ['Tax profile', 'Required to receive payouts: a W-9 for US persons, a W-8BEN or W-8BEN-E otherwise. Vest’s Prop Terms let it hold 30% of a payout until a form is accepted']
        ], { caption: 'Vest Capital payout rules', stack: true }) +
          note('From ' + V + ', its FAQ, docs and Prop Trading Terms. The 24 hours is Vest’s stated time, not a PropChamps measurement. Vest’s landing FAQ still says payouts go to the Primary Account, while its docs name the Payout Balance inside it. Vest publishes no payout total, and the third-party payout trackers we found are run by Vest affiliates, so we don’t quote them. ' + L(U.payoutsWork, 'How prop firm payouts work') + '.')
      },
      {
        id: 'eligibility', nav: 'US & UK eligibility', eyebrow: 'Eligibility', h2: 'Can US or UK traders use Vest Capital? Unconfirmed',
        answer: 'Unconfirmed, and we won’t say US or UK traders can use it until Vest confirms that in writing. Vest’s Prop Trading Terms don’t list either as a prohibited jurisdiction, and its FAQ says Vest Capital accounts are barred in only eight countries and that a Payout Balance can be withdrawn where trading is blocked. But its Exchange Terms still bar US and UK persons from the site where the Payout Balance sits. If you are in the US or the UK, ask Vest support to confirm in writing that you can complete verification, receive a payout and withdraw it before you buy.',
        body: table(['Source', 'What it says'], [
          ['Prop Trading Terms (updated Dec 28, 2026)', 'Vest Labs Inc., a Delaware corporation, runs the program. Prohibited jurisdictions: Cuba, North Korea, Iran, Iraq, Russia, Somalia, Syria and the Philippines (Iraq and Somalia were added on Dec 28). The US and the UK are not listed.'],
          ['Vest FAQ (Dec 29, 2026)', 'Trading on the Primary Account is barred for US and UK residents. Vest Capital accounts are barred only in the same eight countries, and a Payout Balance can still be withdrawn where trading is blocked.'],
          ['Exchange Terms §1 (updated Oct 6, 2026)', 'Vest Exchange Inc., a Panama company. Prohibited jurisdictions add the United Kingdom and the United States, including Puerto Rico, American Samoa, Guam, the Northern Mariana Islands and the US Virgin Islands. These terms govern the exchange site and the Primary Account, where the Payout Balance sits.'],
          ['Privacy policy §11 (Oct 14, 2026)', 'Defers to any US restrictions under the Exchange Terms.'],
          ['Vest Capital page from a US IP address (Dec 29, 2026)', 'Showed every plan with live Buy Now buttons and no regional notice. We didn’t complete a purchase.']
        ], { caption: 'What Vest’s documents say about US and UK residents', stack: true }) +
          prose([
            h3('Other requirements'),
            ul([
              'You must be 18 or older and of legal age where you live.',
              'Accounts up to $50,000 can be bought and traded without identity verification; the $100K accounts, and some higher account limits, need a completed profile. Vest can ask for identity, residence and payment details and further verification at any time, and it names no verification provider.',
              'Receiving a payout needs a tax profile (W-9 or W-8; see <a href="#payouts">payout rules</a>).',
              'One registration profile per person; using several identities, or a VPN to get around restrictions, is banned.'
            ])
          ])
      },
      {
        id: 'simulated', nav: 'Simulated?', eyebrow: 'Account type', h2: 'Is Vest Capital real capital? What the terms say',
        answer: 'No, by Vest’s own binding terms. The Prop Trading Terms (updated Dec 28, 2026) say every account, Instant included, is simulated: no real trading capital, margin or collateral is credited to you, and your fee buys access to a service. Payouts are compensation from Vest’s general corporate funds. Its marketing reads differently (its landing FAQ says a funded account “goes live” once you pass), so we go by the terms.',
        body: prose([
          p('The program’s legal footer says the same in other words: it uses virtual accounts to collect trade ideas, traders don’t trade live capital and Vest may record a hypothetical result, or trade and hedge for its own account, on Vest Exchange, an affiliated venue or third-party venues.'),
          p('That model is common: most futures prop firms’ funded accounts are simulated too, and payouts come from the firm. ' + L(U.makeMoney, 'How prop firms make money') + '. What sets Vest apart is that its marketing language doesn’t match its own terms.'),
          h3('Conflicts of interest the terms disclose'),
          ul([
            'Vest runs the simulator, so it controls fills, slippage, latency and the price impact of your own trades.',
            'It may trade or hedge your ideas on its own affiliated exchange, and it keeps third-party rebates.',
            'It promises not to worsen a trader’s fills selectively just because the trader is profitable.',
            'The terms say they can change at any time, while also promising reasonable advance notice of material changes.'
          ])
        ])
      },
      {
        id: 'track-record', nav: 'Track record', eyebrow: 'Operator & record', h2: 'Who runs Vest Capital, and its 2026 record',
        answer: 'Since Nov 23, 2026 the prop program is provided by Vest Labs Inc., a Delaware corporation, under Delaware law, with AAA arbitration in Wilmington, Delaware, or remotely (Prop Terms updated Dec 28, 2026). Your Primary Account, where payouts land, is with Vest Exchange Inc., a Panama company, under its Exchange Terms. Vest claims no regulator or license. Independent press (The Block) confirms Jane Street’s seed investment; Coinbase, which Vest headlines, is not independently confirmed.',
        body: table(['Backer or claim', 'What we could confirm'], [
          ['Jane Street', 'Confirmed: an undisclosed seed round on Jan 29, 2023, with QCP, Big Brain Holdings, Infinity Ventures Crypto, Pear VC and others (The Block). Coinbase was not named.'],
          ['$13M round', 'Led by Portal Ventures and closed in July, with angels from Citadel Securities, BlackRock and KKR (Fortune, Oct 7, 2026). Coinbase was not named.'],
          ['Selini Capital', 'Named in a $5M seed announcement in March 2025, which was a paid press release.'],
          ['Coinbase / Coinbase Ventures', 'Claimed only by Vest (its site, docs and its own paid release). Not independently confirmed.']
        ], { caption: 'Vest backers: claimed vs confirmed', stack: true }) +
          prose([
            p('Fortune describes a New York-based team of 22 led by co-founders Justin Ma (CEO), Rikuya Takatsu and Maximilian Tsiang. Vest told Fortune it has about 27,000 traders; that figure is company-reported and unaudited.'),
            h3('2026 incidents (from Vest’s own incident reports)'),
            ul([
              '<strong>Apr 15, 2026:</strong> a pricing bug hit about 10% of active accounts; about 90 orders were wrongly liquidated, and the platform was rolled back in full to a snapshot.',
              '<strong>Jun 8, 2026:</strong> an SP500-PERP pricing anomaly triggered liquidations, which Vest compensated.',
              '<strong>Jun 30, 2026:</strong> EWY was mispriced, and PnL on about 20 accounts was adjusted.'
            ]),
            p('Vest’s docs say all three happened on its old platform, trade.vestmarkets.com, which it retired between Dec 1 and Dec 14, 2026.'),
            h3('Regulatory flags and legal terms'),
            ul([
              'The Philippine SEC advisory list, as compiled by OpenSanctions, names “VEST TRADING PLATFORM; VEST EXCHANGE; VEST MARKET; VEST” (first seen Apr 20, 2026). The Philippines is on the Prop Terms’ prohibited list.',
              'No license is claimed; the Prop Terms say the services are not intended to be swaps or similar regulated instruments.',
              'Disputes under the Prop Terms go to AAA arbitration in Wilmington, Delaware, or remotely, under Delaware law, and Vest’s liability is capped at the greater of the fees you paid or US$100. The Exchange Terms, which cover the Primary Account, use Panama law and arbitration.'
            ]),
            h3('Independent reviews'),
            p('Most third-party coverage we found comes from Vest affiliates. We found no meaningful independent review base on Trustpilot or Reddit and no pattern of denied payouts, so we can’t vouch for its payout record either way.')
          ])
      },
      {
        id: 'accounts', nav: 'Limits & refunds', eyebrow: 'Limits', h2: 'How many Vest Capital accounts can you have?',
        answer: 'Up to 10 accounts in the Funded Phase at once, Instant accounts included, with at most $500,000 of starting capital across them, and up to 100 evaluation accounts per profile. If you pass while at a limit, the pass is held and you claim the funded account once you have room. Refunds are possible only within 3 days of purchase, only if you haven’t placed a trade and only for card, Apple Pay or Google Pay purchases; a failed evaluation is not refundable.',
        body: prose([ul([
          'Vest’s FAQ, docs, Prop Terms (§2) and account-limit settings agree on 10 funded accounts, $500,000 of total starting capital and 100 evaluations. One checkout buys at most 10 accounts.',
          'At the largest size the $500,000 cap allows ' + Math.floor(500000 / usdNum(instSizes[last])) + ' ' + instSizes[last] + ' accounts (our arithmetic). No publicly sold account is above ' + instSizes[last] + ', there is no scaling plan, and we found no inactivity rule.',
          'Purchases made with crypto or with your Payout Balance are final. A batch purchase counts as one purchase, so trading any account in it ends the refund for all of them. Refunds go back to the original card, Apple Pay or Google Pay.'
        ])])
      },
      {
        // the promo-code subpage owns "vest capital promo code" once it exists
        id: 'promo-code', nav: exists(promoUrl(slug)) ? 'Code CHAMP' : 'Promo code', eyebrow: 'Prices & code', h2: exists(promoUrl(slug)) ? 'Code CHAMP at Vest Capital' : 'Vest Capital promo code',
        answer: promoAnswer(slug, f, champ ? 'If the code isn’t shown at checkout, type it in.' : ''),
        body: prose([p(champ
          ? 'We list only what Vest’s own checkout applied to the code through our link on Dec 29, 2026 (the plan-by-plan prices are in <a href="#prices">Prices</a>). Vest calls the doubled evaluation rate a limited-time offer and gives no end date, so it can change. The rate isn’t exclusive to CHAMP, and Vest sets its own prices and promotions, so check the checkout total before you pay.'
          : 'Vest’s custom-account builder has an “Add Code” field; we list a code only once we have one.')]) +
          promoFoot(slug, f)
      },
      {
        id: 'verdict', nav: 'Verdict', eyebrow: 'Verdict', h2: 'Our verdict on Vest Capital',
        answer: 'Vest Capital is a low-cost, low-friction way to trade a funded-style account across crypto, stocks, FX, indices and commodities: one-time fees from ' + instPrice[0] + ', no consistency rule, no minimum days and payouts whenever you want, paid in USDC. Weigh that against what it is not: a futures firm, a real-capital account under its own terms, or a confirmed option for US and UK traders. It is also a young operator with three pricing incidents in 2026.',
        body: '<div class="fx-cols">' +
          col('It suits you if', [
            'you trade crypto, single stocks, FX or commodities as well as index perps and want one rule set for all of them',
            'you want very small, cheap accounts: a ' + instSizes[0] + ' Instant for ' + instPrice[0] + ', or a custom 1-Step from ' + cusLo,
            'you dislike consistency rules, minimum days and payout buffers, and want to take profit out whenever you choose',
            'you already use a self-custody crypto wallet and are happy to be paid in USDC',
            'you live outside the US and the UK (or Vest has confirmed your eligibility in writing)'
          ]) +
          col('Look elsewhere if', [
            'you want CME futures on NinjaTrader, Tradovate or Rithmic: ' + L(U.firms, 'see the futures firms we rank'),
            'you are in the US or the UK and Vest hasn’t confirmed in writing that you can receive and withdraw payouts',
            'you need bank or fiat payouts, or accounts above ' + instSizes[last],
            'you hold through big intraday swings: the floor counts open losses and sits only ' + instPctLong + ' below your starting balance on Instant',
            'you run API or automated strategies on funded accounts',
            'you want a long, independently verified payout record'
          ]) + '</div>' +
          note('Editorial judgement from the facts on this page; PropChamps gives firms no scores.')
      },
      {
        id: 'sources', nav: 'Sources', eyebrow: 'Sources', h2: 'Sources and date checked',
        answer: 'Checked Dec 29, 2026. We read Vest’s live site, FAQ, docs, Prop Trading Terms and Exchange Terms, plus its public price catalog, market list and price quotes (the same read-only requests its site makes), and opened its page through our link to see the CHAMP prices. We didn’t buy an account, sign in or connect a wallet.',
        body: prose([ul([
          cite('https://next.vestmarkets.com/vest-capital', 'Vest Capital landing page, plan cards and custom-account builder'),
          cite('https://next.vestmarkets.com/faq', 'Vest FAQ'),
          cite('https://next.vestmarkets.com/prop-terms-of-service', 'Prop Trading Terms') + ', last updated Dec 28, 2026',
          cite('https://next.vestmarkets.com/terms-of-service', 'Exchange Terms') + ', last updated Oct 6, 2026',
          cite('https://next.vestmarkets.com/privacy-policy', 'Privacy policy') + ', Oct 14, 2026',
          'Vest docs: ' + [
            cite(D + 'vest-capital/overview', 'Vest Capital overview'), cite(D + 'vest-capital/account-tiers', 'account tiers'),
            cite(D + 'vest-capital/loss-limits', 'loss limits'), cite(D + 'trading/cross-margin-and-leverage', 'cross margin and leverage'),
            cite(D + 'trading/temporary-leverage-limits-tll', 'temporary leverage limits'), cite(D + 'platform/withdrawals', 'withdrawals'),
            cite(D + 'platform/exchange-notices', 'exchange notices'), cite(D + 'resources/resources/incident-reports', 'incident reports'),
            cite(D + 'welcome/about-vest-markets', 'about Vest Markets')
          ].join(', '),
          'Press: The Block (Jan 29, 2023) on the seed round; Fortune (Oct 7, 2026) on the $13M round',
          'OpenSanctions’ dataset of Philippine SEC advisories'
        ])]) +
          note('Vest’s own pages often disagree with each other, and its docs lag the live product. We say where they conflict and date every number; re-check before you buy. ' + L(U.method, 'How we review firms') + '.')
      }
    ],
    faq: [
      { q: 'Is Vest Capital a futures prop firm?', a: 'No. Every Vest Capital market is a USDC-settled perpetual contract on Vest’s own venue: crypto trades 24/7, and stocks, ETFs, indices, FX and commodities 24/5, with funding paid hourly. Its SP500-PERP and NAS100-PERP markets are perps that track the S&amp;P 500 and the Nasdaq 100, not CME contracts, and it runs only on Vest’s web app (no NinjaTrader, Tradovate or Rithmic).' },
      { q: 'Is Vest Capital the same as Vest Markets?', a: 'Vest Capital is the funded-account program of Vest Markets, so most traders and sites use the two names for the same thing. This review covers the prop program.' },
      { q: 'Can US residents use Vest Capital?', a: 'Unconfirmed. Vest’s Prop Trading Terms don’t list the US as prohibited, and its FAQ says a Payout Balance can be withdrawn where trading is blocked, but its Exchange Terms still bar US persons from the site where the Payout Balance sits. If you are in the US, get written confirmation from Vest that you can verify, receive a payout and withdraw before you buy.' },
      { q: 'Can UK traders use Vest Capital?', a: 'Unconfirmed, for the same reason: the Exchange Terms that govern the Primary Account, where payouts land, bar the United Kingdom, while the Prop Trading Terms don’t list it. Get written confirmation from Vest before you buy.' },
      { q: 'Is Vest Capital real capital or simulated?', a: 'Simulated, according to Vest’s own Prop Trading Terms: every account, Instant included, is simulated, and payouts are compensation from Vest’s corporate funds. Vest’s marketing says a funded account “goes live”; we go by the binding terms.' },
      { q: 'How do Vest Capital payouts work?', a: 'Request a payout any time from an account with no open positions or orders, as often as you like, with no cap and a $1 minimum. Your share (' + split(0) + ' on Instant, ' + split(1) + ' on the 1-Step cards, ' + range(cusSplit) + ' in the builder) lands in a Payout Balance in your Vest Primary Account, usually within 24 hours (Vest-stated), and you withdraw it as USDC on Base or Arbitrum One, 1 to 150,000 USDC per request. No bank or fiat payout is documented.' },
      { q: 'How much does Vest Capital cost?', a: 'One-time fees with no subscription or activation fee (' + V + '): Instant ' + instPrice.join(' / ') + ' for ' + instSizes.join(' / ') + '; 1-Step cards ' + onePrice.join(' / ') + ' for ' + oneSizes.join(' / ') + '; and a custom 1-Step from ' + cusLo + ' to ' + cusHi + '.' },
      { q: 'Does Vest Capital have a daily loss limit?', a: 'No plan on sale has one: Vest withdrew every plan with a hard daily loss limit on Nov 23, 2026, and accounts bought earlier keep theirs. You can set optional Personal Limits yourself, which close your positions but never the account.' },
      { q: 'Does Vest Capital have a consistency rule?', a: 'No. There is no consistency rule, no minimum number of trading days and no time limit on any Vest Capital plan.' },
      { q: 'How many Vest Capital accounts can I have?', a: 'Up to 10 accounts in the Funded Phase at once (Instant accounts count), with at most $500,000 of total starting capital across them, and up to 100 evaluation accounts per profile. Vest’s FAQ, docs and terms agree. If you pass while at a limit, the pass is held until you have room.' },
      { q: 'Who runs Vest Capital, and is it legit?', a: 'Vest Capital is the prop program of Vest Markets. Since Nov 23, 2026 it is provided by Vest Labs Inc., a Delaware corporation, with arbitration in Delaware; the Primary Account where payouts land is run by Vest Exchange Inc., a Panama company. Jane Street’s seed investment is confirmed by independent press, and Vest claims no license. In 2026 it reported three pricing incidents on its old platform, including a full rollback on Apr 15, and a Philippine SEC advisory names Vest. We have not verified its payout record independently.' },
      { q: 'Is there a Vest Capital promo code?', a: pending(f) ? 'Not from PropChamps yet.' : 'Yes: code ' + esc(promoCode(f)) + '. ' + (champ ? champLine(f) + ' Vest calls the evaluation rate a limited-time offer with no end date. ' : '') + 'PropChamps earns a commission when you use the code or the link.' },
      { q: 'Can I get a refund from Vest Capital?', a: 'Only within 3 days of purchase, only if you haven’t placed a trade and only for card, Apple Pay or Google Pay purchases. Crypto and Payout Balance purchases are final, and a failed evaluation is not refundable.' }
    ]
  };
};

// ---------------------------------------------------------------------------
// Renderers for the generated firm-page regions
// ---------------------------------------------------------------------------
const FX_STYLE = [
  '<style>',
  '/* generated by tools/build-firm-pages.js — CSS variables only */',
  '.hero h1#firmTitle{font-size:clamp(30px,4.4vw,50px);line-height:1.06;letter-spacing:-.035em}',
  '.fx-byline{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:16px;font-family:var(--font-mono);font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--text-faint)}',
  '.fx-byline b{color:var(--text);font-weight:600}',
  '.fx-byline a{color:var(--lime-text);border-bottom:1px solid var(--border-lime)}',
  '.fx-nw{white-space:nowrap}',
  '.fx-vh{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}',
  '.fx-jump{padding-bottom:40px;position:relative;z-index:1}',
  '.fx-jump-inner{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
  '.fx-jump-label{font-family:var(--font-mono);font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--text-faint);margin-right:4px}',
  '.fx-jump a{font-size:13px;font-weight:600;color:var(--text-soft);background:var(--bg-card);border:1px solid var(--border);padding:7px 12px;border-radius:999px;transition:color .15s,border-color .15s}',
  '.fx-jump a:hover{color:var(--text-strong);border-color:var(--border-lime)}',
  '.fx-sec,.fx-sec [id]{scroll-margin-top:calc(var(--pc-header-h,64px) + 16px)}',
  '.fx-answer{font-size:17px;color:var(--text);line-height:1.6;max-width:820px;margin:0 0 24px;padding:16px 20px;border-left:3px solid var(--lime);background:var(--lime-soft);border-radius:0 12px 12px 0}',
  '.fx-prose{max-width:820px}',
  '.fx-prose p{font-size:16px;color:var(--text-soft);line-height:1.65;margin:0 0 14px}',
  '.fx-prose ul{margin:0 0 16px;padding-left:20px;color:var(--text-soft);font-size:15.5px}',
  '.fx-prose li{margin:6px 0;line-height:1.6}',
  '.fx-prose strong,.fx-answer strong{color:var(--text-strong)}',
  '.fx-prose a,.fx-note a,.fx-answer a,table.data a,.faq-a a{color:var(--lime-text);border-bottom:1px solid var(--border-lime)}',
  '.fx-h3{font-family:var(--font-display);font-weight:700;font-size:19px;color:var(--text-strong);letter-spacing:-.02em;margin:30px 0 12px}',
  '.table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--border);border-radius:14px;background:var(--bg-card);margin:0 0 12px}',
  'table.data{width:100%;border-collapse:collapse;font-size:14px;min-width:620px}',
  'table.data th,table.data td{text-align:left;padding:12px 14px;border-bottom:1px solid var(--border);vertical-align:top;line-height:1.5}',
  'table.data thead th{background:var(--bg-band);font-family:var(--font-mono);font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--text-faint)}',
  'table.data thead th[id]{color:var(--lime-text)}',
  'table.data tbody th{font-family:var(--font-mono);font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--text-soft);min-width:120px}',
  'table.data td{color:var(--text);font-variant-numeric:tabular-nums}',
  'table.data tbody tr:last-child td,table.data tbody tr:last-child th{border-bottom:0}',
  'table.data.fx-chooser tbody th{position:sticky;left:0;background:var(--bg-card);z-index:1}',
  'table.data.fx-chooser thead th:first-child{position:sticky;left:0;z-index:2}',
  '.fx-note{font-size:12.5px;line-height:1.65;color:var(--text-faint);font-family:var(--font-mono);margin:10px 0 0;max-width:900px}',
  '.fx-picks{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-top:22px}',
  '.fx-pick{background:var(--bg-card);border:1px solid var(--border);border-radius:14px;padding:18px 18px 16px}',
  '.fx-pick h3{font-family:var(--font-display);font-size:16px;font-weight:700;color:var(--text-strong);letter-spacing:-.015em;margin-bottom:6px}',
  '.fx-pick h3 a{color:inherit}',
  '.fx-pick p{font-size:14px;color:var(--text-soft);line-height:1.55}',
  '.faq-list{display:flex;flex-direction:column;gap:10px;max-width:860px}',
  '.faq-item{background:var(--bg-card);border:1px solid var(--border);border-radius:14px;overflow:hidden;transition:border-color .18s}',
  '.faq-item:hover,.faq-item[open]{border-color:var(--border-lime)}',
  '.faq-q{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:18px 22px;cursor:pointer;font-family:var(--font-display);font-size:16.5px;font-weight:700;color:var(--text-strong);letter-spacing:-.015em;line-height:1.35;list-style:none}',
  '.faq-q::-webkit-details-marker{display:none}',
  '.faq-toggle-icon{flex-shrink:0;width:24px;height:24px;border-radius:50%;background:var(--bg-elev);border:1px solid var(--border-strong);display:flex;align-items:center;justify-content:center;color:var(--text-soft);font-weight:700;font-size:14px;line-height:1;transition:transform .2s}',
  '.faq-item[open] .faq-toggle-icon{transform:rotate(45deg);color:var(--lime-text);border-color:var(--border-lime)}',
  '.faq-a{padding:0 22px 20px;font-size:15px;color:var(--text-soft);line-height:1.65}',
  '.fx-links{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}',
  '.fx-link{display:flex;align-items:center;gap:12px;background:var(--bg-card);border:1px solid var(--border);border-radius:14px;padding:15px 18px;transition:border-color .18s,transform .18s}',
  '.fx-link:hover{border-color:var(--border-lime);transform:translateY(-2px)}',
  '.fx-link>span{display:flex;flex-direction:column;gap:3px;min-width:0}',
  '.fx-link img{width:38px;height:38px;flex-shrink:0;border-radius:9px;background:var(--bg-elev);border:1px solid var(--border);object-fit:contain;padding:5px}',
  '.fx-link-kind{font-family:var(--font-mono);font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--lime-text)}',
  '.fx-link-title{font-family:var(--font-display);font-size:15px;font-weight:700;color:var(--text-strong);line-height:1.35;letter-spacing:-.01em}',
  '.fx-alert{padding-bottom:28px;position:relative;z-index:1}',
  '.fx-alert-box{max-width:980px;background:var(--bg-card);border:1px solid var(--border-strong);border-left:3px solid var(--warning);border-radius:0 14px 14px 0;padding:18px 22px}',
  '.fx-alert-title{font-family:var(--font-mono);font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--warning);margin-bottom:12px}',
  '.fx-alert ul{list-style:none;display:grid;gap:10px}',
  '.fx-alert li{font-size:15px;line-height:1.55;color:var(--text-soft)}',
  '.fx-alert li strong{color:var(--text-strong)}',
  '.fx-alert li a{color:var(--lime-text);border-bottom:1px solid var(--border-lime);white-space:nowrap}',
  '.fx-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;max-width:980px;margin-bottom:4px}',
  '.fx-col{background:var(--bg-card);border:1px solid var(--border);border-radius:14px;padding:4px 20px 6px}',
  '.fx-col .fx-h3{margin:16px 0 8px;font-size:17px}',
  '.hero-stat-sub{font-family:var(--font-mono);font-size:10.5px;letter-spacing:.03em;line-height:1.35;color:var(--text-faint);margin-top:4px}',
  '.fx-hero-note{margin-top:16px;max-width:900px}',
  '.fx-cta-ref{flex-basis:100%;max-width:300px}',
  '.fx-hero-note p{font-size:14px;color:var(--text-soft);line-height:1.55;margin:0 0 6px}',
  '.fx-hero-note a{color:var(--lime-text);border-bottom:1px solid var(--border-lime)}',
  '.fx-disclose{font-family:var(--font-mono);font-size:11.5px;letter-spacing:.02em;line-height:1.55;color:var(--text-faint);margin:0}',
  '.fx-cta-row{display:flex;flex-wrap:wrap;gap:10px;margin:22px 0 10px}',
  '@media(max-width:600px){.fx-cta-row{flex-direction:column;align-items:stretch}.fx-cta-row .btn-primary,.fx-cta-row .btn-text{justify-content:center}}',
  '@media(max-width:640px){.fx-stack-wrap{overflow:visible}table.data.fx-stack{min-width:0}table.data.fx-stack thead{display:none}table.data.fx-stack tr{display:block;padding:14px 16px;border-bottom:1px solid var(--border)}table.data.fx-stack tbody tr:last-child{border-bottom:0}table.data.fx-stack th,table.data.fx-stack td{display:block;border:0;padding:3px 0}table.data.fx-stack tbody th{color:var(--text-strong);font-size:12px;margin-bottom:4px}table.data.fx-stack td::before{content:attr(data-label);display:block;font-family:var(--font-mono);font-size:10px;letter-spacing:.05em;text-transform:uppercase;color:var(--text-faint);margin-top:6px}}',
  '@media(max-width:600px){.fx-answer{font-size:16px;padding:14px 16px}.fx-jump{padding-bottom:28px}.fx-jump a{font-size:12.5px;padding:6px 10px}.faq-q{padding:16px 18px;font-size:15.5px}.faq-a{padding:0 18px 18px}.fx-alert-box{padding:16px}.fx-alert li{font-size:14.5px}}',
  '</style>'
].join('\n');

function jumpNav(items) {
  return '\n  <nav class="container fx-jump" aria-label="On this page"><div class="fx-jump-inner"><span class="fx-jump-label">On this page</span>' +
    items.map(function (x) { return '<a href="#' + x[0] + '">' + x[1] + '</a>'; }).join('') + '</div></nav>\n';
}
function sectionHtml(s) {
  return '\n  <section class="block fx-sec" id="' + s.id + '">\n    <div class="container">\n' +
    (s.eyebrow ? '      <div class="section-eyebrow">' + s.eyebrow + '</div>\n' : '') +
    '      <h2 class="section-h2">' + s.h2 + '</h2>\n' +
    (s.answer ? '      <p class="fx-answer">' + s.answer + '</p>\n' : '') +
    (s.intro ? '      <p class="section-intro">' + s.intro + '</p>\n' : '') +
    '      ' + (s.body || '') + '\n    </div>\n  </section>\n';
}
const CHOOSER_ROWS = [
  ['Sizes', 'Account Sizes'], ['Profit target', 'Profit Target'], ['Max drawdown', 'Max Drawdown'], ['Drawdown type', 'Drawdown Type'],
  ['Daily loss limit', 'Daily Loss Limit'], ['Minimum days', 'Min. Trading Days'], ['Consistency', 'Consistency Rule'],
  ['Split', 'Payout Split'], ['Payout timing', 'Payout Frequency']
];
function chooserHtml(f, c) {
  var body;
  if (c.custom) body = c.custom;
  else {
    var head = ['Rule'].concat(c.plans.map(function (x) { return x.label; }));
    var ids = [null].concat(c.plans.map(function (x) { return x.id; }));
    var rows = CHOOSER_ROWS.map(function (r) {
      return [r[0]].concat(c.plans.map(function (x) { return amp(S(f, x.i, r[1])); }));
    });
    rows.push([c.priceLabel || 'Price'].concat(c.plans.map(function (x) { return amp(x.price); })));
    body = table(head, rows, { cls: 'fx-chooser', colIds: ids, caption: plain(c.h2) }) + (c.priceNote ? note(c.priceNote) : '');
  }
  if (c.picks) {
    body += '<div class="fx-picks">' + c.picks.map(function (pk) {
      return '<div class="fx-pick"><h3><a href="#' + pk[0] + '">' + pk[1] + '</a></h3><p>' + pk[2] + '</p></div>';
    }).join('') + '</div>';
  }
  return sectionHtml({ id: c.id || 'plans', eyebrow: c.eyebrow || 'Choose a plan', h2: c.h2, intro: c.intro, body: body });
}
function faqSection(f, faq) {
  var items = faq.map(function (x, i) {
    return '<details class="faq-item"' + (i === 0 ? ' open' : '') + '><summary class="faq-q">' + x.q +
      '<span class="faq-toggle-icon" aria-hidden="true">+</span></summary><div class="faq-a">' + x.a + '</div></details>';
  }).join('');
  return sectionHtml({ id: 'faq', eyebrow: 'FAQ', h2: amp(f.name) + ' FAQ', body: '<div class="faq-list">' + items + '</div>' });
}
// firm homepage when the affiliate link lives on another host (Alpha signs up on app.alpha-futures.com).
// Vest: pinned so the provider URL doesn't change when the owner's referral link replaces the landing page.
const FIRM_SITE = { 'alpha-futures': 'https://alpha-futures.com/', 'vest-capital': 'https://next.vestmarkets.com/' };
// "Read this first" disclosure box under the hero (CONTENT[slug].alert; only firms that need one)
function alertHtml(a) {
  return '\n  <aside class="container fx-alert" aria-label="' + escAttr(a.label) + '"><div class="fx-alert-box"><div class="fx-alert-title">' + a.title + '</div><ul>' +
    a.items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div></aside>\n';
}
const ARROW = '<svg width="14" height="14" viewbox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg>';
// closing-CTA sentence: the confirmed CHAMP figure with its basis, neutral wording without one, no code claim while
// affiliatePending. The commission line closes it once (ctaNote never repeats it).
function ctaText(f, c) {
  var t = pending(f)
    ? 'We don’t have a PropChamps code for ' + esc(f.name) + ' yet, so you pay the list price. Confirm the total on its checkout page before you pay.'
    : 'Use code <strong style="color:var(--pc-gold)">' + esc(promoCode(f)) + '</strong> at checkout. ' +
      (confirmed(f) ? champLine(f) + ' Confirm the final price on the checkout page before you pay.'
        : NOFIG_LINE[f.slug] ? NOFIG_LINE[f.slug]
        : 'We haven’t confirmed the amount it takes off at ' + esc(f.name) + ', so confirm the final price on the checkout page before you pay.');
  var n = c.ctaNote || '';
  return t + (n ? ' ' + n : '') + (pending(f) ? '' : ' ' + (REF_LABEL[f.slug] ? 'The button below is ' + REF_LABEL[f.slug] + ' ' + COMMISSION : COMMISSION));
}
// the note under the hero box: CHAMP sentence + promo-code subpage link + the commission line
function heroNote(slug, f) {
  if (pending(f)) return '';
  var conf = confirmed(f);
  var link = exists(promoUrl(slug)) ? ' ' + promoLink(slug, f, conf ? 'Prices with CHAMP, plan by plan' : 'How code CHAMP works at ' + amp(f.name)) + '.' : '';
  return '<div class="fx-hero-note"><p>' + (conf ? champLine(f) : NOFIG_LINE[slug] ? 'Enter code CHAMP at checkout. ' + NOFIG_LINE[slug] : 'Enter code CHAMP at checkout. We haven’t confirmed the amount it takes off at ' + amp(f.name) + ', so check the total before you pay.') + link + '</p>' +
    (REF_LABEL[slug] ? '' : '<p class="fx-disclose">' + COMMISSION + '</p>') + '</div>';
}
// "Other firms we cover" intro: label multi-asset firms and never say CHAMP works where we have no code
function relatedIntro(slug) {
  var others = liveSlugs().filter(function (s) { return s !== slug; });
  var multi = others.filter(isMulti), pend = others.filter(function (s) { return pending(FIRMS[s]); });
  function names(list) { return andList(list.map(function (s) { return amp(FIRMS[s].name); })); }
  // on a multi-asset firm's own page the others are not "other futures firms": that firm isn't one
  var lead = multi.length
    ? 'The other firms we track: ' + (others.length - multi.length) + ' futures firms and ' + names(multi) + ' (multi-asset perpetuals, not CME futures).'
    : isMulti(slug) ? 'The ' + others.length + ' futures firms we track.' : 'The other futures firms we track.';
  return lead + ' Each review shows our code CHAMP' + (pend.length ? ' (except ' + names(pend) + ', where we have no code yet)' : '') +
    ' and, where we have confirmed it, what the code takes off and when we checked.';
}
// the site-wide Organization node (its full definition lives in the homepage JSON-LD)
const PC_ORG = { '@type': 'Organization', '@id': SITE + '/#organization', name: 'PropChamps', url: SITE,
  logo: { '@type': 'ImageObject', url: SITE + '/logos/pc-logo.png' } };
function seoHead(slug, f, c, faq) {
  var url = SITE + PATH_FOR[slug], iso = reviewedISO(slug, f);
  var title = c.title, meta = c.meta;
  var firmNode = {
    '@type': ['FinancialService', 'Service'], '@id': url + '#firm', name: f.name, url: url,
    image: SITE + f.logo,
    description: f.name + ' — ' + (f.type || '') + '. Independent review covering rules, payouts, drawdown, account limits and ' + (pending(f) ? 'pricing.' : 'pricing, plus code CHAMP.'),
    serviceType: isMulti(slug) ? 'Multi-asset prop trading program (simulated accounts, USDC perpetual contracts)' : 'Futures prop trading firm',
    provider: { '@type': 'Organization', name: f.name, url: FIRM_SITE[slug] || (f.affiliateUrl || '').replace(/^(https?:\/\/[^\/]+).*$/, '$1/') }
  };
  // no areaServed: f.country is where a firm is based, not where it serves, and no firm here publishes a clean
  // eligibility list we could map (Vest's US and UK eligibility is unconfirmed)
  var graph = [
    firmNode,
    // an editorial Article, not a schema.org Review: Google requires reviewRating on a
    // Review and we publish no rating, so a Review node would be an invalid item
    {
      '@type': 'Article', '@id': url + '#article', url: url, mainEntityOfPage: url,
      headline: plain(h1Html(slug, f, c)),
      description: 'PropChamps editorial review of ' + f.name + ' (' + (f.type || '') + '): rules, payouts, drawdown, account limits and pricing, checked against ' + plain(c.source || 'the firm’s help center') + '.',
      image: SITE + '/og-image.jpg',
      author: PC_ORG, publisher: PC_ORG,
      datePublished: PUBLISHED[slug] || PUBLISHED['default'], dateModified: iso,
      about: { '@id': url + '#firm' }
    },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Firms', item: SITE + '/firms/' },
      { '@type': 'ListItem', position: 3, name: f.name, item: url }
    ] },
    { '@type': 'FAQPage', '@id': url + '#faq', mainEntity: faq.map(function (x) {
      return { '@type': 'Question', name: plain(x.q), acceptedAnswer: { '@type': 'Answer', text: plain(x.a) } };
    }) }
  ];
  return '\n<title>' + esc(title) + '</title>\n' +
    '<meta name="description" content="' + escAttr(meta) + '">\n' +
    '<link rel="canonical" href="' + url + '">\n' +
    '<meta property="og:site_name" content="PropChamps">\n' +
    '<meta property="og:title" content="' + escAttr(title) + '">\n' +
    '<meta property="og:description" content="' + escAttr(meta) + '">\n' +
    '<meta property="og:type" content="article">\n' +
    '<meta property="og:url" content="' + url + '">\n' +
    '<meta property="og:image" content="' + OG_IMAGE + '">\n' +
    '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n' +
    '<meta property="og:image:alt" content="PropChamps — Independent prop firm research">\n' +
    '<meta property="article:modified_time" content="' + iso + '">\n' +
    '<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="twitter:title" content="' + escAttr(title) + '">\n' +
    '<meta name="twitter:description" content="' + escAttr(meta) + '">\n' +
    '<meta name="twitter:image" content="' + OG_IMAGE + '">\n' +
    jsonLd({ '@context': 'https://schema.org', '@graph': graph }) + '\n';
}
function h1Html(slug, f, c) {
  var iso = reviewedISO(slug, f);
  return '<h1 id="firmTitle">' + c.h1[0] + ' <span class="accent">' + c.h1[1] + '</span>' + c.h1[2] + '</h1>';
}
function bylineHtml(slug, f, c) {
  var iso = reviewedISO(slug, f);
  return '<div class="fx-byline"><span>Reviewed <b><time datetime="' + iso + '">' + shortDate(iso) + '</time></b> against ' + c.source + (c.sourceNote ? ' (' + c.sourceNote + ')' : '') + '</span>' +
    (exists(U.method) ? '<a href="' + U.method + '">How we review firms</a>' : '') + '</div>';
}

// ---------------------------------------------------------------------------
// The original block renderers (static mirror of the inline page JS)
// ---------------------------------------------------------------------------
function render(slug, f) {
  var out = {}, pend = pending(f), code = promoCode(f), conf = confirmed(f);
  out.bcCurrent = esc(f.name);
  out.firmCode = esc(pend ? PENDING_CODE : code);
  // hero CHAMP value: the confirmed figure ("50% OFF") with its basis and date underneath, else neutral wording
  out.firmOffer = esc(pend ? PENDING_OFFER : conf ? figureLabel(f) : UNCONF_OFFER);
  out.offerSub = '<div class="hero-stat-sub">' + esc(pend ? 'List price at checkout' : conf ? CHAMP_BASIS[slug].short : UNCONF_SUB) + '</div>';
  // hero stat labels (static template text, swapped in place by the build loop)
  out.codeLabel = conf || pend ? 'Discount code' : 'Code';
  out.offerLabel = conf || pend ? 'CHAMP discount' : 'CHAMP amount';
  out.firmSummary = esc(f.summary || '');
  out.ctaTitle = esc('Ready to get funded with ' + f.name + '?');
  out.logo = f.logo || '';
  out.logoAlt = esc(f.name + ' logo');
  out.affiliate = f.affiliateUrl || '#';
  // no referral yet = a plain link to the firm, not a sponsored one
  out.affiliateRel = pend ? 'nofollow noopener' : 'sponsored noopener';
  // "Get 50% off" ("Get up to 50% off" for a range, "Get 40% off Tests" for a scoped figure) only where the figure
  // is confirmed; "Visit <firm>" otherwise.
  // The copy button stays.
  out.heroCta = '\n          <a class="btn-primary" id="firmAffiliate" href="' + escAttr(out.affiliate) + '" target="_blank" rel="' + out.affiliateRel + '">' +
    (conf ? 'Get ' + esc(ctaFigure(f)) : 'Visit ' + esc(f.name)) + '\n            ' + ARROW + '\n          </a>\n          ' +
    (pend ? '<a class="btn-text" href="#plans">Compare plans</a>'
      : code === 'CHAMP' ? '<a class="btn-text js-copy-champ" href="#">Copy code</a>'
      : '<a class="btn-text" href="#" data-copy="' + escAttr(code) + '">Copy code</a>') +
    // REF_LABEL firms carry the label inside the CTA group, right under the button (heroNote then skips its own)
    (REF_LABEL[slug] && !pend ? '\n          <p class="fx-disclose fx-cta-ref">' + disclose(slug) + '</p>' : '') + '\n        ';
  out.heroNote = heroNote(slug, f);
  out.ctaBtn = conf ? 'Get ' + esc(ctaFigure(f)) + ' at ' + esc(SHORT[slug] || f.name) : 'Visit ' + esc(f.name);
  var stats = (f.stats || []).slice();
  if (stats.length === 0 && f.boxPreviews) {
    Object.keys(f.boxPreviews).forEach(function (k) { stats.push([k.charAt(0).toUpperCase() + k.slice(1), f.boxPreviews[k]]); });
  }
  out.summaryGrid = stats.slice(0, 6).map(function (s) {
    // non-breaking hyphen keeps "1-Step" (Vest's plan name) from splitting at the hyphen
    return '<div class="summary-card"><div class="summary-card-label">' + s[0] + '</div><div class="summary-card-value">' + String(s[1]).replace(/\b(\d)-(Step)\b/g, '$1&#8209;$2') + '</div></div>';
  }).join('');
  // every plan gets a card (Tradeify and MFF have five)
  var plans = f.plansSummary || f.plansDetailed || [];
  out.plansGrid = plans.map(function (pl) {
    var feat = pl.featured ? ' featured' : '';
    var rules = '';
    if (Array.isArray(pl.rules)) {
      rules = pl.rules.slice(0, 20).map(function (r) { return '<div class="plan-rule"><span class="plan-rule-label">' + r[0] + '</span><span class="plan-rule-value">' + r[1] + '</span></div>'; }).join('');
    } else if (pl.rules && typeof pl.rules === 'object') {
      rules = Object.keys(pl.rules).slice(0, 20).map(function (k) { return '<div class="plan-rule"><span class="plan-rule-label">' + k + '</span><span class="plan-rule-value">' + pl.rules[k] + '</span></div>'; }).join('');
    }
    return '<div class="plan-card' + feat + '"><h3 class="plan-name">' + pl.name + '</h3><div class="plan-rules">' + rules + '</div></div>';
  }).join('');
  out.bestForList = (f.bestFor || f.highlights || []).slice(0, 5).map(function (b) { return '<li>' + b + '</li>'; }).join('');
  var cautions = [];
  if (f.warning) cautions.push(f.warning);
  if (f.note) cautions.push(f.note);
  if (cautions.length === 0) cautions = ['Read full rules at the firm before funding — terms can change weekly.', 'Trading futures involves substantial risk of loss.'];
  out.watchList = cautions.map(function (c) { return '<li>' + c + '</li>'; }).join('');
  var related = Object.values(FIRMS).filter(function (o) { return o && o.live !== false && o.slug !== slug; });
  out.relatedGrid = related.map(function (o) {
    var page = PATH_FOR[o.slug] || '#';
    return '<a class="related-card" href="' + page + '"><div class="related-logo"><img src="' + o.logo +
      '" alt=""></div><div><div class="related-name">' + o.name + '</div><div class="related-meta">' + (o.type || '') + '</div></div></a>';
  }).join('');
  return out;
}

// ---------------------------------------------------------------------------
// Idempotent injection helpers
// ---------------------------------------------------------------------------
var TAG = {
  bcCurrent: 'span', firmTagline: 'p', firmCode: 'div', firmOffer: 'div',
  firmSummary: 'p', ctaTitle: 'h3',
  summaryGrid: 'div', plansGrid: 'div', bestForList: 'ul', watchList: 'ul', relatedGrid: 'div'
};
// All dynamic content is spliced in via FUNCTION replacers: firm data is full of
// "$1,500" and in a replacement STRING $1/$2 are capture-group backreferences.
function dollar(s) { return String(s).replace(/\$/g, '$$$$'); }
function hasRegion(html, id) { return html.indexOf('<!--g:' + id + '-->') >= 0 && html.indexOf('<!--/g:' + id + '-->') >= 0; }
function setRegion(html, id, content) {
  var marker = new RegExp('(<!--g:' + id + '-->)[\\s\\S]*?(<!--/g:' + id + '-->)');
  return html.replace(marker, function (m, g1, g2) { return g1 + content + g2; });
}
function injectInner(html, id, content) {
  if (hasRegion(html, id)) return setRegion(html, id, content);
  var tag = TAG[id];
  var first = new RegExp('(<' + tag + '\\b[^>]*\\bid="' + id + '"[^>]*>)[\\s\\S]*?(</' + tag + '>)');
  return html.replace(first, function (m, g1, g2) { return g1 + '<!--g:' + id + '-->' + content + '<!--/g:' + id + '-->' + g2; });
}
// Insert an empty region before/after an anchor (first run only), then fill it.
function ensureRegion(html, id, anchorRe, where, content, label) {
  if (!hasRegion(html, id)) {
    var m = anchorRe.exec(html);
    if (!m) { throw new Error('anchor for region "' + id + '" not found in ' + label); }
    var at = where === 'after' ? m.index + m[0].length : m.index;
    html = html.slice(0, at) + '<!--g:' + id + '--><!--/g:' + id + '-->' + html.slice(at);
  }
  return setRegion(html, id, content);
}
// Replace a span [startRe .. endRe) with a region (first run only), then fill it.
function ensureSpanRegion(html, id, startRe, endRe, content, label) {
  if (!hasRegion(html, id)) {
    var a = startRe.exec(html);
    if (!a) throw new Error('start anchor for "' + id + '" not found in ' + label);
    endRe.lastIndex = 0;
    var rest = html.slice(a.index);
    var b = endRe.exec(rest);
    if (!b) throw new Error('end anchor for "' + id + '" not found in ' + label);
    html = html.slice(0, a.index) + '<!--g:' + id + '--><!--/g:' + id + '-->' + rest.slice(b.index);
  }
  return setRegion(html, id, content);
}
function setImg(html, logo, alt) {
  return html.replace(/<img\b[^>]*\bid="firmLogo"[^>]*>/, function (tag) {
    return tag.replace(/\ssrc="[^"]*"/, ' src="' + dollar(logo) + '"').replace(/\salt="[^"]*"/, ' alt="' + dollar(alt) + '"');
  });
}
function setAffiliate(html, id, url, rel) {
  rel = rel || 'sponsored noopener';
  return html.replace(new RegExp('<a\\b[^>]*\\bid="' + id + '"[^>]*>'), function (tag) {
    tag = tag.replace(/\shref="[^"]*"/, ' href="' + dollar(escAttr(url)) + '"');
    if (/\srel="[^"]*"/.test(tag)) tag = tag.replace(/\srel="[^"]*"/, ' rel="' + rel + '"');
    else tag = tag.replace(/>$/, ' rel="' + rel + '">');
    return tag;
  });
}
function patchInlineJs(html) {
  // Old fallback nuked <main> to "Firm not found" when firms.js was missing.
  html = html.replace(/if\(!f\)\{document\.querySelector\('main'\)\.innerHTML='[^;]*';return;\}/,
    "if(!f){return;}/* firms.js missing — keep the pre-rendered static content */");
  // The static <title>, H1 and tagline are generated here; stop the JS rewriting them.
  html = html.replace(/\n\s*document\.title=f\.name\+[^;]*;/, '');
  html = html.replace(/\n\s*document\.getElementById\('firmTitle'\)\.innerHTML=[^;]*;/, '');
  html = html.replace(/\n\s*document\.getElementById\('firmTagline'\)\.textContent=[^;]*;/, '');
  // ...and the closing-CTA title (pre-rendered, can differ per firm)
  html = html.replace(/\n\s*document\.getElementById\('ctaTitle'\)\.textContent=[^;]*;/, '');
  // The hero code and CHAMP value follow the CHAMP-figure rules (confirmed figure + basis, or neutral wording):
  // pre-rendered only, never rewritten from offerLine at runtime.
  html = html.replace(/\n[ \t]*document\.getElementById\('firmCode'\)\.textContent=[^\n]*/, '');
  html = html.replace(/\n[ \t]*document\.getElementById\('firmOffer'\)\.textContent=[^\n]*/, '');
  // The old referral-only plan-row note is gone: plan rows show firms.js values as they are.
  html = html.replace(/\n[ \t]*\/\* a referral-only code's plan rows say so[^\n]*\n[ \t]*function rv\(k,v\)\{[^\n]*/, '');
  html = html.split('rv(r[0],r[1])').join('r[1]').split('rv(k,p.rules[k])').join('p.rules[k]');
  // Every plan gets a card, like the static pre-render (Tradeify and MFF have five).
  html = html.replace('plans.slice(0,4).map(function(p){', 'plans.map(function(p){');
  // Related-firm links: clean URLs, generated from FILE_FOR so every firm is mapped.
  var map = 'var pageMap={' + Object.keys(FILE_FOR).map(function (s) { return "'" + s + "':'" + BASE_FOR[s] + "'"; }).join(',') + '};';
  html = html.replace(/var pageMap=\{[^}]*\};/, function () { return map; });
  // Show every other live firm so hydration matches the static pre-render.
  html = html.replace(/allFirms\.slice\(0,\s*\d+\)\.map\(/, 'allFirms.map(');
  return html;
}
function patchTemplateCopy(html, f) {
  // Claims the template made that the data can't support.
  html = html.replace('Rule snapshots across the firm\'s active plans. Featured plan is what most traders pick first.',
    'The full rule sheet for every plan, from our firm data. The highlighted card is our featured plan.');
  html = html.replace('Use code <strong style="color:var(--pc-gold)">CHAMP</strong> at checkout for the latest verified discount on this firm.',
    'Use code <strong style="color:var(--pc-gold)">CHAMP</strong> at checkout, and confirm the final price on the firm’s checkout page before you pay.');
  html = html.replace('Seven other firms tracked, audited weekly, and discounted with the same CHAMP code.',
    'The other futures firms we track.');
  // ...now generated: it labels multi-asset firms and drops the CHAMP claim where we have no code
  if (!hasRegion(html, 'relatedIntro')) {
    html = html.replace(/(<h2 class="section-h2">Other firms we cover<\/h2>\s*<p class="section-intro">)([^<]*)(<\/p>)/,
      function (m, a, b, z) { return a + '<!--g:relatedIntro--><!--/g:relatedIntro-->' + z; });
  }
  html = setRegion(html, 'relatedIntro', relatedIntro(f.slug));
  html = html.replace('<h2 class="section-h2">Available programs</h2>', '<h2 class="section-h2"><!--g:rulesH2--><!--/g:rulesH2--></h2>');
  html = setRegion(html, 'rulesH2', amp(f.name) + ' rules by plan');
  return html;
}

// ---------------------------------------------------------------------------
// Build the firm pages (every slug in FILE_FOR with editorial CONTENT)
// ---------------------------------------------------------------------------
var built = 0, skipped = 0, REPORT = [];
Object.keys(FILE_FOR).forEach(function (slug) {
  var f = FIRMS[slug];
  if (!f) { console.log('  SKIP (no data): ' + slug); skipped++; return; }
  if (!CONTENT[slug]) { console.log('  SKIP (no editorial content): ' + slug); skipped++; return; }
  var file = path.join(FIRMS_DIR, FILE_FOR[slug]);
  var label = FILE_FOR[slug];
  var before = fs.readFileSync(file, 'utf8');
  var c = CONTENT[slug](f);
  // "What changed" from data/changelog.js, placed at c.changesAt (default: first deep section)
  var ch = changesSection(slug, f);
  if (ch) c.sections.splice(Math.min(c.changesAt || 0, c.sections.length), 0, ch);
  var r = render(slug, f);
  var html = before;

  // head
  if (!hasRegion(html, 'seoHead')) {
    // first run: move the old <title> … JSON-LD block into the region, keep the robots meta outside it
    var a = html.indexOf('<title>'), b = html.indexOf('</script>', html.indexOf('application/ld+json')) + '</script>'.length;
    if (a < 0 || b < 9) throw new Error('head block not found in ' + label);
    var robots = (html.slice(a, b).match(/<meta name="robots"[^>]*>/) || ['<meta name="robots" content="index, follow">'])[0];
    html = html.slice(0, a) + '<!--g:seoHead--><!--/g:seoHead-->\n' + robots + html.slice(b);
  }
  html = setRegion(html, 'seoHead', seoHead(slug, f, c, c.faq));
  html = ensureRegion(html, 'fxStyle', /<!-- pc:head -->/, 'before', FX_STYLE + '\n', label);

  // hero
  if (!hasRegion(html, 'firmH1')) {
    html = html.replace(/<h1 id="firmTitle">[\s\S]*?<\/h1>/, '<!--g:firmH1--><!--/g:firmH1-->');
  }
  html = setRegion(html, 'firmH1', h1Html(slug, f, c));
  html = html.replace(/(<div class="hero-eyebrow" id="firmEyebrow">)[^<]*(<\/div>)/, function (m, a, z) { return a + esc(c.eyebrow || 'Futures prop firm review') + z; });
  html = injectInner(html, 'firmTagline', esc(c.tagline || f.tagline || f.type || ''));
  html = ensureRegion(html, 'byline', /(<p class="hero-tagline"[^>]*>[\s\S]*?<\/p>)/, 'after', bylineHtml(slug, f, c), label);
  if (!hasRegion(html, 'lastReviewed')) {
    html = html.replace(/(<div class="hero-stat-label">Last reviewed<\/div>\s*<div class="hero-stat-value"[^>]*>)[^<]*(<\/div>)/,
      function (m, g1, g2) { return g1 + '<!--g:lastReviewed--><!--/g:lastReviewed-->' + g2; });
  }
  var iso = reviewedISO(slug, f);
  html = setRegion(html, 'lastReviewed', '<time datetime="' + iso + '">' + longDate(iso) + '</time>');
  // hero stat labels follow the CHAMP state ("Discount code" / "CHAMP discount" only with a confirmed figure):
  // a targeted swap like the eyebrow above (template text outside any region)
  html = html.replace(/(<div class="hero-stat-label">)(?:Discount code|Referral code|Code)(<\/div>\s*<div class="hero-stat-value[^"]*" id="firmCode">)/,
    function (m, a, z) { return a + r.codeLabel + z; });
  html = html.replace(/(<div class="hero-stat-label">)(?:Active offer|Discount|CHAMP discount|CHAMP amount)(<\/div>\s*<div class="hero-stat-value[^"]*" id="firmOffer">)/,
    function (m, a, z) { return a + r.offerLabel + z; });

  // jump nav + chooser + deep sections + faq/related
  var nav = [[c.chooser.id || 'plans', c.chooser.nav || 'Plans']].concat(c.sections.map(function (s) { return [s.id, s.nav]; }), [['faq', 'FAQ'], ['compare', 'Compare']]);
  html = ensureRegion(html, 'jumpNav', /\n\s*<section class="block">\s*<div class="container">\s*<div class="section-eyebrow">At a glance<\/div>/, 'before', jumpNav(nav), label);
  // "Read this first" disclosures directly under the hero (Vest: not futures, simulated, US/UK unconfirmed, operators, USDC)
  if (c.alert) html = ensureRegion(html, 'alert', /<!--g:jumpNav-->/, 'before', alertHtml(c.alert), label);
  else if (hasRegion(html, 'alert')) html = setRegion(html, 'alert', '');
  html = ensureRegion(html, 'chooser', /\n\s*<section class="block">\s*<div class="container">\s*<div class="section-eyebrow">Plans<\/div>/, 'before', chooserHtml(f, c.chooser), label);
  html = ensureRegion(html, 'deep', /\n\s*<section class="block">\s*<div class="container">\s*<div class="section-eyebrow">Trader profile<\/div>/, 'before', c.sections.map(sectionHtml).join(''), label);
  var rel = sectionHtml({ id: 'compare', eyebrow: 'Compare & learn', h2: 'Compare ' + amp(f.name) + ' and keep reading', body: relatedBlock(slug, f) });
  html = ensureRegion(html, 'faqRelated', /\n\s*<section class="block">\s*<div class="container">\s*<div class="cta-final">/, 'before', faqSection(f, c.faq) + rel, label);

  // original blocks
  html = injectInner(html, 'bcCurrent', r.bcCurrent);
  html = injectInner(html, 'firmCode', r.firmCode);
  html = injectInner(html, 'firmOffer', r.firmOffer);
  // hero sub-line under the CHAMP value: basis and date of the figure, or "check the checkout total"
  html = ensureRegion(html, 'offerSub', /<div class="hero-stat-value[^"]*" id="firmOffer">[\s\S]*?<\/div>/, 'after', r.offerSub, label);
  html = injectInner(html, 'firmSummary', r.firmSummary);
  html = injectInner(html, 'ctaTitle', c.ctaTitle ? esc(c.ctaTitle) : r.ctaTitle);
  html = injectInner(html, 'summaryGrid', r.summaryGrid);
  html = injectInner(html, 'plansGrid', r.plansGrid);
  html = injectInner(html, 'bestForList', r.bestForList);
  html = injectInner(html, 'watchList', r.watchList);
  html = injectInner(html, 'relatedGrid', r.relatedGrid);
  html = setImg(html, r.logo, r.logoAlt);
  // hero + closing CTAs: label, rel and copy button follow f.promo / f.affiliatePending
  if (!hasRegion(html, 'heroCta')) html = html.replace(/(<div class="hero-cta-group">)([\s\S]*?)(<\/div>)/, function (m, a, b, z) { return a + '<!--g:heroCta--><!--/g:heroCta-->' + z; });
  html = setRegion(html, 'heroCta', r.heroCta);
  // under the hero box (after .hero-deal closes): CHAMP sentence, promo-code link, commission line
  html = ensureRegion(html, 'heroNote', /<!--\/g:heroCta--><\/div>\s*<\/div>/, 'after', r.heroNote, label);
  if (!hasRegion(html, 'ctaText')) html = html.replace(/(<div class="cta-final">[\s\S]*?<p>)([\s\S]*?)(<\/p>)/, function (m, a, b, z) { return a + '<!--g:ctaText--><!--/g:ctaText-->' + z; });
  html = setRegion(html, 'ctaText', ctaText(f, c));
  if (!hasRegion(html, 'ctaBtn')) html = html.replace(/(<a class="btn-primary" id="ctaAffiliate"[^>]*>)([^<]*?)(\s*<svg)/, function (m, a, b, z) { return a + '<!--g:ctaBtn--><!--/g:ctaBtn-->' + z; });
  html = setRegion(html, 'ctaBtn', r.ctaBtn);
  html = setAffiliate(html, 'firmAffiliate', r.affiliate, r.affiliateRel);
  html = setAffiliate(html, 'ctaAffiliate', r.affiliate, r.affiliateRel);
  ['heroCta', 'heroNote', 'offerSub', 'ctaText', 'ctaBtn'].forEach(function (id) { if (!hasRegion(html, id)) throw new Error('region "' + id + '" could not be placed in ' + label); });
  html = patchTemplateCopy(html, f);
  html = patchInlineJs(html);
  // any leftover internal /firms/<page>.html link -> clean URL
  html = html.replace(/href="\/firms\/([a-z0-9-]+)\.html"/g, 'href="/firms/$1"');

  REPORT.push({ file: 'firms/' + label, slug: slug, title: c.title, meta: c.meta, vs: vsPagesFor(slug).map(function (v) { return v.url; }), subs: subpagesFor(slug).map(function (s) { return s.url; }), guides: guidesFor(slug, f).map(function (g) { return g.url; }) });
  if (html !== before) { fs.writeFileSync(file, html); console.log('  ✓ ' + label + '  (' + Math.round(html.length / 1024) + 'kb)'); built++; }
  else console.log('  · unchanged ' + label);
});

// ---------------------------------------------------------------------------
// /firms/ hub
// ---------------------------------------------------------------------------
(function buildIndex() {
  var file = path.join(FIRMS_DIR, 'index.html'), label = 'index.html';
  var before = fs.readFileSync(file, 'utf8'), html = before;
  var mo = html.match(/var RANK_ORDER = \[([^\]]*)\]/);
  var RANK = mo ? mo[1].split(',').map(function (s) { return s.trim().replace(/^'|'$/g, ''); }).filter(function (s) { return FIRMS[s]; }) : FIRM_ORDER.slice();
  var labels = {};
  var ml = html.match(/var RANK_LABELS = \{([\s\S]*?)\};/);
  if (ml) ml[1].replace(/'([a-z-]+)'\s*:\s*(?:"([^"]*)"|'([^']*)')/g, function (m, k, v1, v2) { labels[k] = v1 || v2; return m; });
  var live = RANK.filter(function (s) { return FIRMS[s].live !== false; });
  var n = live.length;
  // multi-asset firms (Vest Capital) share the ranking table, labelled, but stay out of the "futures" counts
  var fut = live.filter(function (s) { return !isMulti(s); }), multi = live.filter(isMulti), nFut = fut.length;
  var multiNames = multi.map(function (s) { return FIRMS[s].name; }).join(' & ');
  var plansCount = live.reduce(function (t, s) { return t + (FIRMS[s].plansSummary || []).length; }, 0);
  // date of the main futures audit: a newer one-firm check must not imply every firm was re-read that day
  var lastIso = (fut.length ? fut : live).map(function (s) { return reviewedISO(s, FIRMS[s]); }).sort().pop();
  // with a multi-asset firm in the ranking the page covers both, so the title counts all n
  var title = multi.length
    ? 'Best Futures & Multi-Asset Prop Firms (' + YEAR + '): All ' + n + ' Ranked'
    : 'Best Futures Prop Firms (' + YEAR + '): All ' + nFut + ' Ranked & Compared';
  var META_NAME = { 'take-profit': 'TPT' };     // the hub meta has room for the short name only
  function metaName(s) { return META_NAME[s] || SHORT[s] || FIRMS[s].name; }
  var names = fut.map(function (s) { return SHORT[s] || FIRMS[s].name; });
  // why a multi-asset firm sits at #1 (editorial call, Nov 5, 2026); every claim here is on its review page.
  // Not "price" in general: like for like at 50K, futures firms with code CHAMP cost less (see /best/cheapest-...).
  var TOP_WHY = {
    'vest-capital': 'leads on flexibility and entry price: no consistency rule, accounts from $10 and payouts any time, usually paid within 24 hours (Vest&#8209;stated). It trades USDC perpetuals, not CME futures, and US and UK eligibility is unconfirmed, so read its review first.'
  };
  var topMulti = multi.length && isMulti(live[0]) && TOP_WHY[live[0]] ? live[0] : null;
  var meta = topMulti
    ? n + ' prop firms ranked on rules, payouts and price: multi-asset ' + FIRMS[topMulti].name + ' at #1, then ' + andList(live.slice(1).map(metaName)) + '.'
    : multi.length
      ? n + ' prop firms ranked: ' + andList(live.map(function (s) { return isMulti(s) ? FIRMS[s].name + ' (multi-asset)' : metaName(s); })) + '. Rules and payouts compared.'
      : 'Every futures prop firm we audit, ranked: ' + andList(names) + ', with best-for picks and code CHAMP.';
  if (decode(meta).length > 155) meta = n + ' prop firms ranked on rules, payouts and price, each checked against its own site and dated.';
  var url = SITE + '/firms/';

  // head
  var graph = [
    { '@type': 'ItemList', '@id': url + '#firmlist', name: (multi.length ? 'PropChamps prop firm ranking — ' : 'Best futures prop firms ranked — ') + YEAR,
      description: topMulti
        ? 'PropChamps editorial ranking of ' + n + ' prop trading firms: ' + FIRMS[topMulti].name + ' at #1, a multi-asset program that trades USDC perpetuals, not CME futures, then the ' + nFut + ' futures prop firms we audit.'
        : 'PropChamps editorial ranking of the ' + nFut + ' futures prop trading firms we audit' +
          (multi.length ? ', plus ' + multiNames + ', a multi-asset program that trades USDC perpetuals, not CME futures.' : '.'), numberOfItems: n,
      itemListOrder: 'https://schema.org/ItemListOrderAscending',
      itemListElement: live.map(function (s, i) { return { '@type': 'ListItem', position: i + 1, url: SITE + PATH_FOR[s], name: FIRMS[s].name }; }) },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Firms', item: url }] }
  ];
  var head = '\n<title>' + esc(title) + '</title>\n<meta name="description" content="' + escAttr(meta) + '">\n' +
    '<link rel="canonical" href="' + url + '">\n<meta property="og:site_name" content="PropChamps">\n' +
    '<meta property="og:title" content="' + escAttr(title) + '">\n<meta property="og:description" content="' + escAttr(meta) + '">\n' +
    '<meta property="og:type" content="website">\n<meta property="og:url" content="' + url + '">\n' +
    '<meta property="og:image" content="' + OG_IMAGE + '">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n' +
    '<meta property="og:image:alt" content="PropChamps — Independent prop firm research">\n' +
    '<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="' + escAttr(title) + '">\n' +
    '<meta name="twitter:description" content="' + escAttr(meta) + '">\n<meta name="twitter:image" content="' + OG_IMAGE + '">\n' +
    jsonLd({ '@context': 'https://schema.org', '@graph': graph }) + '\n';
  if (!hasRegion(html, 'idxHead')) {
    var a = html.indexOf('<title>'), b = html.indexOf('</script>', html.indexOf('application/ld+json')) + '</script>'.length;
    var robots = (html.slice(a, b).match(/<meta name="robots"[^>]*>/) || ['<meta name="robots" content="index, follow">'])[0];
    html = html.slice(0, a) + '<!--g:idxHead--><!--/g:idxHead-->\n' + robots + html.slice(b);
  }
  html = setRegion(html, 'idxHead', head);
  html = ensureRegion(html, 'idxStyle', /<!-- pc:head -->/, 'before', [
    '<style>',
    '/* generated by tools/build-firm-pages.js */',
    '.hero h1{font-size:clamp(36px,4.3vw,56px);line-height:1.0}',
    '.hero h1 .nowrap{white-space:nowrap}',
    '@media(max-width:800px){.hero h1{font-size:clamp(31px,8.2vw,42px)}}',
    '.idx-method{font-size:14.5px;color:var(--text-soft);line-height:1.6;max-width:640px;margin:-6px 0 26px}',
    '.idx-method a{color:var(--lime-text);border-bottom:1px solid var(--border-lime)}',
    '.bf-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--border);border-radius:18px;background:var(--bg-card)}',
    'table.bf-table{width:100%;border-collapse:collapse;font-size:14.5px;min-width:620px}',
    'table.bf-table th,table.bf-table td{text-align:left;padding:14px 18px;border-bottom:1px solid var(--border);vertical-align:top;line-height:1.5}',
    'table.bf-table thead th{background:var(--bg-band);font-family:var(--font-mono);font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--text-faint)}',
    'table.bf-table tbody tr:last-child td,table.bf-table tbody tr:last-child th{border-bottom:0}',
    'table.bf-table tbody th{font-family:var(--font-display);font-size:15.5px;font-weight:700;color:var(--text-strong);white-space:nowrap}',
    'table.bf-table td{color:var(--text-soft)}',
    'table.bf-table td a{color:var(--lime-text);font-weight:600;border-bottom:1px solid var(--border-lime);white-space:nowrap}',
    '.bf-firms{margin-top:6px;font-size:13px;color:var(--text-faint)}',
    '.bf-firms a,table.bf-table td .bf-firms a{color:var(--text);font-weight:500;border-bottom:1px solid var(--border);white-space:normal}',
    '.idx-note{font-family:var(--font-mono);font-size:12px;line-height:1.6;color:var(--text-faint);margin-top:12px}',
    '@media(max-width:640px){table.bf-table{min-width:0}table.bf-table thead{display:none}table.bf-table tr{display:block;padding:16px 18px;border-bottom:1px solid var(--border)}table.bf-table tbody tr:last-child{border-bottom:0}table.bf-table th,table.bf-table td{display:block;border:0;padding:2px 0}table.bf-table td a{display:inline-block;margin-top:6px}}',
    '.t-firm-type{font-family:var(--font-mono);font-size:10px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--warning);margin-top:4px;line-height:1.3;text-wrap:balance}',
    // same breakpoint as the page's card layout: every deal cell is labelled "With CHAMP", never "Active deal"
    '@media(max-width:1100px){.firms-table .col-deal[data-label]::before{content:attr(data-label)}}',
    '</style>'].join('\n') + '\n', label);

  // hero
  var heroHtml = '<!-- Hero -->\n<section class="hero">\n  <div class="bg-stack"></div>\n  <div class="container hero-grid">\n   <div class="hero-main">\n\n' +
    '    <div class="pc-eyebrow">Firm rankings · ' + YEAR + '</div>\n' +
    '    <h1>' + (multi.length ? 'Best Futures &amp; <span class="nowrap">Multi-Asset</span> Prop Firms (' + YEAR + '): <span class="accent-word">All ' + n : 'Best Futures Prop Firms (' + YEAR + '): <span class="accent-word">All ' + nFut) + ' Ranked &amp; Compared</span></h1>\n\n' +
    '    <p class="hero-sub">' + (topMulti
      ? n + ' prop firms, ranked: ' + nFut + ' futures firms and ' + (multi.length === 1 ? 'one multi-asset firm' : multi.length + ' multi-asset firms') + '. Our #1, ' + FIRMS[topMulti].name + ', ' + TOP_WHY[topMulti]
      : nFut + ' futures prop firms, ranked on rule transparency, payout record and price.' +
        (multi.length ? ' ' + multiNames + ' sits at #' + (live.indexOf(multi[0]) + 1) + ', labelled multi-asset: it trades USDC perpetuals, not CME futures.' : '')) +
    ' Click any firm for the full review: rules, plans, payout rules and what changed.</p>\n' +
    '    <p class="idx-method">How we rank: we check each firm’s plans against its own help center and rulebook, label which numbers are firm-published and which are our estimates and never take payment for placement. ' + L(U.method, 'Read our methodology') + '.</p>\n\n' +
    '    <div class="hero-cta-row">\n      <a class="btn-primary" href="/compare">\n        Compare all ' + n + ' firms\n        <svg width="16" height="16" viewbox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">\n          <path d="M3 8h10M9 4l4 4-4 4"/>\n        </svg>\n      </a>\n      <a class="btn-text" href="#best-for">Best firm for…</a>\n    </div>\n   </div>\n\n' +
    '    <div class="hero-trust">\n' +
    '      <div class="hero-trust-item"><strong><span class="check">✓</span>' + n + '</strong><span>Firms tracked</span></div>\n' +
    '      <div class="hero-trust-item"><strong>' + plansCount + '</strong><span>Plans compared</span></div>\n' +
    '      <div class="hero-trust-item"><strong>' + shortDate(lastIso).replace(/, \d{4}$/, '') + '</strong><span>Last verified</span></div>\n' +
    '      <div class="hero-trust-item"><strong>$0</strong><span>Paid placements</span></div>\n' +
    '    </div>\n\n  </div>\n</section>\n\n';
  html = ensureSpanRegion(html, 'idxHero', /<!-- Hero -->/, /<!-- Featured firms grid -->/, heroHtml, label);

  // best-for jump table (every /best/ page on disk)
  // [slug pattern, label, what it means, plan attribute, lead-in for the matching firms]
  var BEST_LABELS = [
    [/beginner/, 'Beginners', 'Simple rules and a forgiving first account.', null, ''],
    [/fast-payout|daily-payout/, 'Fast payouts', 'How soon and how often you can get paid.', 'daily', 'Daily-payout plans at'],
    [/no-daily-loss|no-dll/, 'No daily loss limit', 'Only the max drawdown can end your day.', 'noDllAll', 'No DLL at any stage on a plan at'],
    [/no-consistency/, 'No consistency rule', 'No cap on how much of your profit one day can be.', 'noConsAll', 'No rule at any stage on a plan at'],
    [/instant/, 'Instant funding', 'Skip the evaluation and start on a funded account.', 'instant', 'Straight-to-funded plans at'],
    [/cheapest|cost/, 'Lowest price', 'The cheapest way in, with code CHAMP where its amount is confirmed.', null, '']
  ];
  var bestRows = listHtml('best').filter(function (n2) { return exists('/best/' + n2.replace(/\.html$/, '')); }).map(function (file2) {
    var nm = file2.replace(/\.html$/, ''), u2 = '/best/' + nm;
    var hit = BEST_LABELS.filter(function (x) { return x[0].test(nm); })[0];
    var lab = hit ? hit[1] : (readH1(fileForUrl(u2)) || titleCase(nm.replace(/-/g, ' ')));
    var what = hit ? hit[2] : '';
    var firms = hit && hit[3] ? live.filter(function (s) { return attrs(FIRMS[s])[hit[3]]; }).map(function (s) { return '<a href="' + PATH_FOR[s] + '">' + (SHORT[s] || FIRMS[s].name) + '</a>' + (isMulti(s) ? ' (multi-asset)' : '') + ((BF_QUAL[hit[3]] || {})[s] || ''); }).join(', ') : '';
    return { order: hit ? BEST_LABELS.indexOf(hit) : 99, row: [lab, what + (firms ? '<div class="bf-firms">' + hit[4] + ': ' + firms + '</div>' : ''), '<a href="' + u2 + '">See the list →</a>'] };
  }).sort(function (x, y) { return x.order - y.order; });
  var bestHtml = '\n<section class="block" id="best-for">\n  <div class="container">\n    <div class="section-head">\n      <div class="lhs">\n' +
    '        <div class="section-eyebrow">Best for …</div>\n        <h2>The best prop firm for you.</h2>\n' +
    '        <p>Jump straight to the ranked list for what matters most to you. Matching firms are worked out from each firm’s current plan rules.</p>\n      </div>\n    </div>\n' +
    '    <div class="bf-wrap"><table class="bf-table"><thead><tr><th scope="col">Best for</th><th scope="col">What it means</th><th scope="col">Ranked list</th></tr></thead><tbody>' +
    bestRows.map(function (x) { return '<tr><th scope="row">' + x.row[0] + '</th><td>' + x.row[1] + '</td><td>' + x.row[2] + '</td></tr>'; }).join('') +
    '</tbody></table></div>\n  </div>\n</section>\n\n';
  html = ensureRegion(html, 'idxBestFor', /<!-- Featured firms grid -->/, 'before', bestHtml, label);

  // static ranking rows (same markup as the inline JS, honest labels)
  // country = where the firm is based (Vest: PA = Vest Exchange Inc., which runs the Primary Account; the prop
  // program itself is Vest Labs Inc., Delaware), never a claim about who can trade there
  var FLAGS = { US: '🇺🇸', GB: '🇬🇧', CA: '🇨🇦', AE: '🇦🇪', PA: '🇵🇦' };
  // largest account size across plansSummary (firms.js maxAllocation mixes per-account and multi-account totals)
  function largestSize(f) {
    var mx = 0;
    (f.plansSummary || []).forEach(function (pl) {
      (String((pl.rules || {})['Account Sizes'] || '').match(/\d+(?=K)/g) || []).forEach(function (k) { mx = Math.max(mx, +k); });
    });
    return mx ? '$' + mx + 'K' : (f.maxAllocation || '—');
  }
  // a larger account the firm sells outside plansSummary (Apex Legacy: sold only during some of Apex's promotions, Dec 2026)
  var LARGEST_NOTE = { 'apex-trader': '$300K Legacy, only in some Apex sales' };
  // how each published total is labelled (a firm with no published total, e.g. Vest and Take Profit Trader at our
  // Dec 29, 2026 check, reads "Not published" in payoutsCell)
  var TOTAL_SUB = { 'fundednext': 'Firm-published, all programs' };
  function payoutsCell(s, f) {
    if (s === 'lucid-trading') return '<div class="t-value">Under review</div><div class="t-value-sub">Not yet verified</div>';
    // no firm-published total (Vest): say so, never show a placeholder or an estimate
    if (!f.payoutTotal) return '<div class="t-value">Not published</div><div class="t-value-sub">No firm total</div>';
    return '<div class="t-value">' + f.payoutTotal + '</div><div class="t-value-sub">' + (TOTAL_SUB[s] || 'Firm-published') + '</div>';
  }
  // "With CHAMP" cell: the confirmed figure with its basis and date, else neutral wording (never a deal claim)
  function dealCell(s, f) {
    if (pending(f)) return '<div class="t-deal"><div class="t-deal-headline">No code yet</div><div class="t-value-sub">List price at checkout</div></div>';
    var code = promoCode(f), conf = confirmed(f);
    return '<div class="t-deal"><div><div class="t-deal-headline">' + (conf ? figureLabel(f) : UNCONF_OFFER) + '</div><div class="t-value-sub">' + esc(conf ? CHAMP_BASIS[s].short : UNCONF_SUB) + '</div></div>' +
      '<button type="button" class="t-deal-chip js-copy-champ" data-copy="' + escAttr(code) + '" aria-label="Copy code ' + escAttr(code) + '">' + esc(code) + '<span class="copy-hint">· COPY</span></button></div>';
  }
  var rows = live.map(function (s, i) {
    var f = FIRMS[s], page = PATH_FOR[s], flag = FLAGS[f.country] || '', pl = (f.platformsList || []).slice();
    var pills = pl.slice(0, 3).map(function (x) { return '<span class="t-platform">' + x + '</span>'; }).join('') + (pl.length > 3 ? '<span class="t-platform more">+' + (pl.length - 3) + '</span>' : '');
    return '<tr data-href="' + page + '">' +
      '<td class="col-rank"><div class="t-rank"><span class="t-rank-num">' + (i + 1) + '</span><span class="t-rank-label">' + (labels[s] || '') + '</span></div></td>' +
      '<td class="col-firm"><div class="t-firm"><div class="t-firm-logo"><img src="' + f.logo + '" alt="' + escAttr(f.name) + '"></div><div class="t-firm-info"><div class="t-firm-name"><a href="' + page + '">' + f.name + '</a>' + (flag ? '<span class="t-firm-flag" title="' + f.country + '">' + flag + '</span>' : '') + '</div>' +
      (isMulti(s) ? '<div class="t-firm-type">USDC perps · not CME futures</div>' : '') + '</div></div></td>' +
      '<td class="col-platforms"><div class="t-platforms">' + pills + '</div></td>' +
      '<td class="col-alloc"><div class="t-value">' + largestSize(f) + '</div><div class="t-value-sub">Largest account' + (LARGEST_NOTE[f.slug] ? ' (' + LARGEST_NOTE[f.slug] + ')' : '') + '</div></td>' +
      '<td class="col-payouts">' + payoutsCell(s, f) + '</td>' +
      // phone cards label every deal cell "With CHAMP" (idxStyle), not the template's "Active deal"
      '<td class="col-deal" data-label="With CHAMP">' + dealCell(s, f) + '</td>' +
      '<td class="col-action"><a class="t-action" href="' + page + '" aria-label="Read the ' + escAttr(f.name) + ' review">→</a></td></tr>';
  }).join('');
  if (!hasRegion(html, 'firmsRows')) html = html.replace('<tbody id="firmsTableBody"></tbody>', '<tbody id="firmsTableBody"><!--g:firmsRows--><!--/g:firmsRows--></tbody>');
  html = setRegion(html, 'firmsRows', rows);
  html = html.replace('<th class="col-payouts">Payouts tracked</th>', '<th class="col-payouts">Total payouts</th>');
  html = html.replace(/<th class="col-deal">[^<]*<\/th>/, '<th class="col-deal">With CHAMP</th>');
  html = html.replace(/<h2>(?:This week&rsquo;s ranking\.|All \d+ firms, ranked\.)<\/h2>/, function () { return '<h2>All ' + n + ' firms, ranked.</h2>'; });
  html = html.replace(/<div class="rhs">\d+ of \d+ shown<\/div>/, function () { return '<div class="rhs">' + n + ' of ' + n + ' shown</div>'; });
  var rankIntro = topMulti
    ? 'Our editorial ranking weighs rule transparency, payout reliability, discount value and program flexibility. Payout totals are the firms’ own published figures. ' + FIRMS[topMulti].name +
      ' is our #1 pick for program flexibility and entry price. It trades USDC perpetuals, not CME futures. ' +
      andList(['Its payout record isn’t independently verified yet'].concat(FIRMS[topMulti].payoutTotal ? [] : ['it publishes no payout total'], pending(FIRMS[topMulti]) ? ['we have no code for it yet'] : [])) + '.'
    : 'Our editorial ranking: rule transparency, payout record and the value of code CHAMP where its amount is confirmed. Payout totals are the firms’ own published figures.' +
      (multi.length ? ' ' + multiNames + ' trades USDC perpetuals, not CME futures; it sits at #' + (live.indexOf(multi[0]) + 1) + ' with a Multi-asset label.' : '');
  // the table carries code CHAMP for every firm: the commission line sits right above it
  rankIntro += ' The “With CHAMP” column shows a figure only where we confirmed it, with the date. ' + COMMISSION;
  html = html.replace(/<p>(?:Ranked by current rule transparency, payout consistency, and active discount value\. Updated weekly\.|Our editorial ranking[^<]*)<\/p>/, function () { return '<p>' + rankIntro + '</p>'; });

  // top pick: the largest CHAMP percentage among firms with a confirmed figure (dollar amounts can't be compared;
  // a range like "40–50% off" counts at its top figure)
  var top = live.filter(confirmedSlug).sort(function (x, y) { return champMaxPct(FIRMS[y]) - champMaxPct(FIRMS[x]); })[0];
  function confirmedSlug(s) { return confirmed(FIRMS[s]) && /%/.test(champFigure(FIRMS[s])); }
  var topHtml = '';
  if (top) {
    var tf = FIRMS[top];
    var topPoints = top === 'apex-trader' ? [
      '50K list evaluation: ' + vals(DP(tf, /^Intraday/, /^Eval Price/))[1] + ' Intraday Standard, ' + vals(DP(tf, /^EOD/, /^Eval Price/))[1] + ' EOD Standard (Apex’s list prices between its sales, Dec 26-27, 2026; prices and fees change during its sales)',
      'One-time fee, no rebill, evaluation active 30 days, no resets',
      'Drawdown $1,000-$4,000 · EOD Trail evaluation DLL $500-$2,000 · 1-day pass',
      '100% of payouts after 5 qualifying days, up to 6 per PA · up to 20 PAs'
    ] : (tf.highlights || []);
    topHtml = '<!-- Top Pick featured card -->\n<section class="block">\n  <div class="container">\n    <div class="section-head">\n      <div class="lhs">\n' +
      '        <div class="section-eyebrow">Largest CHAMP discount we track</div>\n        <h2>The largest confirmed CHAMP discount.</h2>\n' +
      '        <p>' + champLine(tf) + '</p>\n      </div>\n' +
      '      <div class="rhs">Data as of ' + shortDate(reviewedISO(top, tf)) + '</div>\n    </div>\n\n' +
      '    <article class="top-pick-card">\n      <div class="top-pick-left">\n        <div class="top-pick-badge">Largest we track · ' + figureLabel(tf) + '</div>\n' +
      '        <div class="top-pick-head">\n          <div class="top-pick-logo"><img src="' + tf.logo + '" alt="' + escAttr(tf.name) + '"></div>\n' +
      '          <div>\n            <div class="top-pick-name">' + tf.name + '</div>\n            <div class="top-pick-sub">' + (tf.type || '') + '</div>\n          </div>\n        </div>\n' +
      '        <p class="top-pick-blurb">' + esc(tf.offerSub || '') + '</p>\n' +
      '        <ul class="top-pick-points">\n' + topPoints.map(function (x) { return '          <li class="top-pick-point">' + x + '</li>\n'; }).join('') + '        </ul>\n      </div>\n' +
      '      <div class="top-pick-right">\n        <div class="top-pick-deal">\n          <div class="deal-label">With code CHAMP</div>\n          <div class="deal-big">' + figureLabel(tf) + '</div>\n' +
      '          <div class="deal-code js-copy-champ" title="Click to copy">Code: CHAMP <span class="copy-hint">click to copy</span></div>\n' +
      '          <div class="deal-detail">' + esc(CHAMP_BASIS[top].short) + ' · confirm the final price at checkout.</div>\n        </div>\n' +
      '        <div class="top-pick-actions">\n          <a class="btn-primary" href="/deals">\n            See every code\n            <svg width="16" height="16" viewbox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">\n              <path d="M3 8h10M9 4l4 4-4 4"/>\n            </svg>\n          </a>\n' +
      '          <a class="btn-text" href="' + PATH_FOR[top] + '">Read full review</a>\n        </div>\n      </div>\n    </article>\n  </div>\n</section>\n\n';
  } else topHtml = '<!-- Top Pick featured card -->\n';
  html = ensureSpanRegion(html, 'idxTopPick', /<!-- Top Pick featured card -->/, /<!-- Value props -->/, topHtml, label);

  // value props: process claims the site can stand behind (mirrors /methodology). The old template promised
  // weekly audits, a 72h/38h publish time and "100% codes verified every Monday", none of which our data supports.
  // a pending firm's placeholder code (firms.js) is not a code that works: don't count it
  var champFirms = live.filter(function (s) { return !pending(FIRMS[s]) && ((FIRMS[s].promo || {}).code || '').toUpperCase() === 'CHAMP'; }).length;
  var confFirms = live.filter(function (s) { return confirmed(FIRMS[s]); });
  var unconfNames = live.filter(function (s) { return !pending(FIRMS[s]) && !confirmed(FIRMS[s]); }).map(function (s) { return FIRMS[s].name; });
  var pendNames = live.filter(function (s) { return pending(FIRMS[s]); }).map(function (s) { return FIRMS[s].name; });
  function valueCard(num, eyebrow, h, body, stat, statLabel) {
    return '      <div class="value-card">\n        <div class="value-head">\n          <div class="value-numeral">' + num + '</div>\n          <div class="value-eyebrow">' + eyebrow + '</div>\n        </div>\n' +
      '        <h3>' + h + '</h3>\n        <p>' + body + '</p>\n        <div class="value-stat">\n          <strong>' + stat + '</strong>\n          <span>' + statLabel + '</span>\n        </div>\n      </div>\n';
  }
  var valuesHtml = '<!-- Value props -->\n<section class="block tinted">\n  <div class="container">\n    <div class="section-head">\n      <div class="lhs">\n' +
    '        <div class="section-eyebrow">Why traders trust us</div>\n        <h2>Independent. Dated. Sourced.</h2>\n' +
    '        <p>Prop firms change rules quietly. We check each firm against its own site and help center in dated passes, log every correction and say so when a firm’s own pages disagree.</p>\n      </div>\n    </div>\n\n    <div class="values-grid">\n\n' +
    valueCard('01', 'Dated audits', 'Every rule change is dated.',
      'Each pass reads the firm’s own help center and site. When something shifts (payout cadence, drawdown method, news restrictions) we correct our data and log the change, with its date and source, in the ' + L(U.audit, 'audit log') + '.',
      shortDate(lastIso).replace(/, \d{4}$/, ''), 'Latest check of every firm') + '\n' +
    valueCard('02', 'Editorial independence', 'No paid placements.',
      'Our ranking is editorial: we weigh rule transparency, payout reliability, discount value and program flexibility. Affiliate links pay our bills; firms cannot pay to move up.',
      '$0', 'Ranking fees accepted from firms') + '\n' +
    valueCard('03', 'One code', champFirms === n ? 'One code at every firm we cover.' : 'One code at ' + champFirms + ' of our ' + n + ' firms.',
      'CHAMP is our affiliate code, and it is the only code we list. We publish what it takes off only once we have confirmed it, with how and when' +
      (unconfNames.length ? '; at ' + andList(unconfNames) + ' we don’t publish a fixed figure' : '') + '. Firms run their own sales too, so the final price is always the one at checkout.' +
      (pendNames.length ? ' We have no code for ' + andList(pendNames) + ' yet.' : ''),
      confFirms.length + ' / ' + n, 'CHAMP amounts confirmed') +
    '\n    </div>\n  </div>\n</section>\n\n\n\n';
  html = ensureSpanRegion(html, 'idxValues', /<!-- Value props -->/, /<!-- Newsletter band -->/, valuesHtml, label);
  // newsletter: say what the email actually is (no "exclusive codes", no "before anyone else", no subscriber count)
  html = html.replace('No spam. ~800 subscribers. We don\'t share your email.', 'No spam. We don\'t share your email.');
  html = html.replace('<h2>Get the best deals <span class="accent">every Monday.</span></h2>', '<h2>Rule changes and CHAMP rates, <span class="accent">every Monday.</span></h2>');
  html = html.replace('<p>Exclusive codes and early access to new discounts — plus every rule change and payout shift we catch — in one email a week, straight from the audit. No spam, unsubscribe anytime.</p>',
    '<p>Every CHAMP rate we confirm and every rule or payout change we catch, dated and sourced, in one email a week from the audit log. No spam, unsubscribe anytime.</p>');
  html = html.replace(/(<button type="submit" id="newsletterBtn">)Get the deals/, '$1Subscribe');

  // what changed at the latest check: one data/changelog.js entry per firm from the newest date (rule changes
  // first; CHAMP entries only for firms with a confirmed figure)
  var latest = LOG.length ? LOG[0].date : null;
  var TAGN = { rule: 'Rule change', promo: 'Pricing', feature: 'New', 'account-size': 'Account sizes', platform: 'Platforms', payout: 'Payouts' };
  var TAGC = { rule: 'rule', promo: 'promo', feature: 'feature', 'account-size': 'feature', platform: 'feature', payout: 'rule' };
  var picks = latest ? live.map(function (s) {
    var mine = LOG.filter(function (e) { return e.firm === s && e.date === latest && !e.superseded; });
    return mine.filter(function (e) { return e.category !== 'promo'; })[0] || (confirmed(FIRMS[s]) ? mine[0] : null);
  }).filter(Boolean) : [];
  function t(s) { return amp(String(s || '').trim().replace(/\.$/, '')); }
  var changesHtml = '<!-- Recently updated changelog -->\n<section class="block">\n  <div class="container">\n    <div class="section-head">\n      <div class="lhs">\n' +
    '        <div class="section-eyebrow">Latest verification</div>\n        <h2>What changed at our ' + (latest ? shortDate(latest) : '') + ' check.</h2>\n' +
    '        <p>' + (latest ? 'On ' + longDate(latest) + ' we re-read every firm’s site and help center. One change per firm is below; the audit log has every change, dated and sourced.' : 'Every change we log is dated and sourced in the audit log.') + '</p>\n      </div>\n' +
    '      <div class="rhs">' + L(U.audit, 'Full audit log') + '</div>\n    </div>\n\n    <div class="updates-grid">\n' +
    picks.map(function (e) {
      var f = FIRMS[e.firm];
      return '      <article class="update-card">\n        <div class="update-card-head">\n          <span class="update-date">' + shortDate(e.date) + '</span>\n          <span class="update-tag ' + (TAGC[e.category] || 'rule') + '">' + (TAGN[e.category] || 'Change') + '</span>\n        </div>\n' +
        '        <div class="update-firm">\n          <div class="update-firm-logo"><img src="' + f.logo + '" alt=""></div>\n          <span class="update-firm-name">' + f.name + '</span>\n        </div>\n' +
        '        <div class="update-title">' + t(e.headline) + '</div>\n        <p class="update-detail">' + t(e.is) + '.' + (String(e.is || '').length < 60 && e.note ? ' ' + t(e.note) + '.' : '') + '</p>\n        <a class="update-link" href="' + PATH_FOR[e.firm] + '#changes">Read the review</a>\n      </article>\n';
    }).join('') + '    </div>\n  </div>\n</section>\n\n';
  html = ensureSpanRegion(html, 'idxChanges', /<!-- Recently updated changelog -->/, /<!-- pc:footer/, changesHtml, label);

  // inline JS: keep the static rows; mirror the honest labels if it ever re-renders
  html = html.replace(/(?:if \(!body\.querySelector\('tr\[data-href\]'\)\) )*body\.innerHTML = html;/, "if (!body.querySelector('tr[data-href]')) body.innerHTML = html;");
  html = html.replace("if (/90%\\s*OFF/i.test(line)) return '90% off + $0 activation';\n", '');
  html = html.replace(/'<tr data-href="\/firms\/'\+page\+'">'/, "'<tr data-href=\"/firms/'+page+'\">'");
  html = html.replace(/href="\/firms\/([a-z0-9-]+)\.html"/g, 'href="/firms/$1"');

  REPORT.push({ file: 'firms/index.html', title: title, meta: meta, best: bestRows.map(function (x) { return x.row[2].match(/href="([^"]+)"/)[1]; }) });
  if (html !== before) { fs.writeFileSync(file, html); console.log('  ✓ index.html  (' + Math.round(html.length / 1024) + 'kb)'); built++; }
  else console.log('  · unchanged index.html');
})();

// ---------------------------------------------------------------------------
// Validation: fail the build on SEO-contract violations
// ---------------------------------------------------------------------------
var problems = [];
// Firms' own public, monthly or sale codes (owner rule: only CHAMP is ever named). Plan names and words that
// share a spelling (MFF "Rapid", FundedNext "RAPID — PRO" and its "FN" initials, the month "Dec", Top One's
// "LaunchPad") are matched only as "code X" / "X code". Dec 29, 2026: the codes seen in the Dec 28-29 audit added.
var BANNED_CODES = /\b(NOFEE40|NOFEE50|MYALPHA40|MYALPHA50|ALPHA40|ALPHA50|BOGO40|BOGO50|BLACKFRIDAY|SAVENOW|VAULT|GEMS|FNFLEX|FNDIRECT|FNFBOGO|SANTAFN|DIRECTBOGO|FORTYOFF|FIFTYOFF|MYSTERY|XMAS|SANTA|HOHOHO|24AUDIT)\b|\bcode (?:CLUB|RAPID|NOV|DEC|FN|CYBER|LAUNCHPAD|30M|DASH|LUMI|DGT)\b|\b(?:CLUB|RAPID|NOV|DEC|FN|CYBER|LAUNCHPAD|30M|DASH|LUMI|DGT) code\b/;
REPORT.forEach(function (r) {
  var html = fs.readFileSync(path.join(ROOT, r.file), 'utf8');
  var t = plain((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
  var d = decode((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  if (t.length > 60) problems.push(r.file + ': title ' + t.length + ' chars');
  if (d.length > 155) problems.push(r.file + ': meta ' + d.length + ' chars');
  var h1s = html.match(/<h1\b/g) || [];
  if (h1s.length !== 1) problems.push(r.file + ': ' + h1s.length + ' <h1>');
  var blocks = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [];
  blocks.forEach(function (bk) {
    var ld;
    try { ld = JSON.parse(bk.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')); } catch (e) { problems.push(r.file + ': JSON-LD does not parse (' + e.message + ')'); return; }
    (ld['@graph'] || [ld]).forEach(function (nd) {
      if (nd['@type'] === 'Article' && String(nd.headline || '').length > 110) problems.push(r.file + ': Article headline ' + nd.headline.length + ' chars');
    });
  });
  // PropChamps publishes no numeric rating or review count: none may reach a page
  [/aggregateRating/, /reviewRating/, /ratingValue/, /reviewCount/, /"@type":\s*"(Review|Rating|AggregateRating)"/, /PropChamps rating/i, /our rating/i, /\b\d\.\d\s*\/\s*5\b/, /[★☆]/].forEach(function (re) {
    if (re.test(html)) problems.push(r.file + ': rating still present (' + re.source + ')');
  });
  if (/href="\/firms\/[a-z0-9-]+\.html"/.test(html)) problems.push(r.file + ': .html firm link');
  // CHAMP rules (the page body outside the shared chrome, which tools/pc-build.mjs owns)
  var body = html.replace(/<!-- pc:chrome[\s\S]*?<!-- \/pc:chrome -->/, '').replace(/<!-- pc:footer[\s\S]*?<!-- \/pc:footer -->/, '');
  var bad = body.match(BANNED_CODES);
  if (bad) problems.push(r.file + ': names a public code (' + bad[0] + ')');
  if (r.slug) {
    var f = FIRMS[r.slug];
    // every button to the firm: its affiliateUrl, rel="sponsored noopener", target="_blank"
    var aff = escAttr(f.affiliateUrl || '#');
    (body.match(/<a\b[^>]*>/g) || []).forEach(function (tag) {
      if (tag.indexOf('href="' + aff + '"') < 0) return;
      if (!/\brel="sponsored noopener"/.test(tag) && !pending(f)) problems.push(r.file + ': affiliate link without rel="sponsored noopener"');
      if (!/\btarget="_blank"/.test(tag)) problems.push(r.file + ': affiliate link without target="_blank"');
    });
    if (!pending(f) && body.indexOf(COMMISSION) < 0) problems.push(r.file + ': commission line missing');
    var gen = (body.match(/<!--g:(?:heroCta|heroNote|offerSub|firmOffer|ctaText|ctaBtn|deep|chooser|faqRelated|seoHead)-->[\s\S]*?<!--\/g:/g) || []).join(' ');
    gen = gen + ' ' + (body.match(/<div class="hero-stat-label">[^<]*<\/div>/g) || []).join(' ');
    if (!confirmed(f)) {
      // a firm without a confirmed figure: no deal or discount wording for CHAMP
      [/Get this deal/i, /Active offer/i, /CHAMP discount/i, /Discount code/i, /deal at the firm/i, /CHAMP \d+% off/i, /\d+% off with CHAMP/i].forEach(function (re) {
        if (re.test(gen)) problems.push(r.file + ': deal wording for an unconfirmed CHAMP amount (' + re.source + ')');
      });
    }
    // TPT's own price list priced CHAMP at 40% off the Test on Dec 29, 2026; its banner's flat-dollar text is not the price
    if (r.slug === 'take-profit' && /\$\s?40 off\b|\b40\$ off\b/i.test(body)) problems.push(r.file + ': TPT CHAMP is 40% off the Test (TPT’s price list, Dec 29, 2026), never a flat $40 off');
  }
  r.titleLen = t.length; r.metaLen = d.length;
});
WARN.forEach(function (w) { console.warn('  ! ' + w); });
REPORT.forEach(function (r) { console.log('  ' + r.file + '  title ' + r.titleLen + ' · meta ' + r.metaLen + (r.vs ? ' · vs ' + r.vs.length + ' · subpages ' + r.subs.length + ' · guides ' + r.guides.length : ' · best-for ' + (r.best || []).length)); });
if (problems.length) { console.error('\nFAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('\nDone. ' + built + ' built, ' + skipped + ' skipped.');
