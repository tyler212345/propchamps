/**
 * ============================================================
 * PROPCHAMPS — CENTRAL FIRM DATA
 * ============================================================
 *
 * Single source of truth for all prop firm data on PropChamps.
 * When firm rules, promo codes, payouts, or affiliate links
 * change, update them HERE — every page (index, compare, deals)
 * reflects the change automatically.
 *
 * USAGE:
 *   <script src="/data/firms.js"></script>
 *   Then access: window.FIRMS["tradeify"].name
 *
 * SCHEMA (per firm):
 *   slug              — unique key (also the keys of window.FIRMS)
 *   name              — display name (e.g., "Tradeify")
 *   initials          — 2-letter fallback if logo missing (e.g., "TR")
 *   logo              — image path (e.g., "/logos/tradify.png")
 *   logoText          — text fallback for logo (e.g., "TR")
 *   affiliateUrl      — full affiliate link (with CHAMP code where applicable)
 *   type              — short category line (e.g., "Growth · Select · Lightning")
 *   tagline           — marketing tagline for deals page
 *   badge             — "hot" | "new" | null — corner badge on deals card
 *   featured          — true/false — feature on deals page
 *   live              — true/false — set false to hide a firm without removing it
 *   tags              — array of marketing tags for deals filtering
 *   filters           — array of filter keys for compare page
 *   promo             — { code, discount }
 *   offerLine         — bold deals page offer headline (e.g., "50% OFF")
 *   offerSub          — deals page offer subtext
 *   summary           — full paragraph for deals page summary
 *   highlights        — short bullets for compare card
 *   bestFor           — short bullets for compare matrix "Best For"
 *   stats             — array of [label, value] pairs for deals card
 *   boxPreviews       — { deal, programs, rules, payouts } — short preview text
 *   boxMore           — { deal, programs, rules, payouts } — longer expanded text
 *   programs          — array of program description lines (deals page)
 *   rules             — array of rule lines (deals page)
 *   payouts           — array of payout lines (deals page)
 *   platforms         — array of platform lines (deals page)
 *   warning           — caution copy or null
 *   plansDetailed     — array of detailed plans for index modal
 *                       each plan: { name, featured?, rules: [[label, value], ...] }
 *   plansSummary      — array of compact plans for compare matrix
 *                       each plan: { name, featured?, rules: { label: value, ... } }
 *   note              — footer note shown below plans
 *   assetClass        — OPTIONAL. Absent = futures firm. "multi-asset" = not a CME-futures firm (Vest Capital:
 *                       USDC perpetuals on its own venue). Renderers use it to label the firm and to keep it out
 *                       of futures-only claims ("all N futures firms", futures payout totals, vs-page pairs).
 *   affiliatePending  — OPTIONAL. true = PropChamps has no referral link/code for this firm yet: affiliateUrl is
 *                       the firm's plain landing page and promo/offerLine are placeholders. Renderers must not
 *                       say a CHAMP discount or code works there while this is true.
 *   promo.referralOnly — OPTIONAL. true = CHAMP is only our referral code at the firm and no discount from it is
 *                       confirmed; renderers then use neutral wording. No firm uses it since Nov 30, 2026.
 *
 * EDIT NOTES:
 *   • Always escape apostrophes in single-quoted strings, or use double quotes.
 *   • plansDetailed and plansSummary serve TWO different views:
 *       - plansDetailed: index.html modal — 15+ rule fields per plan
 *       - plansSummary:  compare.html matrix — 11 standardized fields
 *     If you only update one, the other view will be stale.
 *   • To hide a firm without removing it: set live: false.
 *   • To remove a firm entirely: delete its entry AND remove from FIRM_ORDER.
 *
 * DEC 29, 2026 VERIFICATION (full 9-firm re-check, Dec 28-29, 2026, against each firm's live site, help center,
 *   terms, checkout price previews and public pricing data, followed by an independent skeptic pass). Applied only
 *   what the skeptic pass confirmed (plus the facts it added); uncertain items are hedged or left as they were;
 *   refuted items were not applied. lastAudited is 2026-12-29 on all 9 firms. Supersedes the Nov 30 CHAMP figures
 *   for Alpha, Tradeify (basis), Take Profit Trader and Vest.
 *   CHAMP figures (owner rule: publish only these, each with its basis and date): Lucid 50% off every account
 *     (owner checkout, Nov 30; unchanged) · Apex 90% off evaluations (owner checkout Oct 27; unchanged; coupons
 *     don't cover resets or PA activation fees) · Alpha 50% off Standard, Advanced, Direct and OPS 003, 40% off
 *     Zero and OPS 002 (Alpha's own checkout price quote, Dec 29; add-ons never discounted) · Tradeify 30% off
 *     every plan (Tradeify's pre-login checkout preview, Dec 29: Select 50K $174 -> $121.80) · Take Profit Trader
 *     40% off Test accounts (TPT's own price catalog through Champ's link priced every Test at 60% of list,
 *     Dec 29; its banner still shows a flat $40; whether it touches the activation fee is unconfirmed) · Vest 10% off
 *     evaluations, 5% off Instant (Vest's own checkout, CHAMP applied automatically through Champ's link,
 *     Dec 29). MFF, Top One and FundedNext still have no site-wide figure: discount "See pricing", offerLine
 *     "Use Code CHAMP"; their dated observations live only on their promo-code pages. No other public or sale
 *     code is named anywhere in this file.
 *   Tradeify: Growth retired for new buyers (now Legacy Growth) -> GROWTH GAUNTLET (10K-150K, 40% funded
 *     consistency, no resets, 5-packs); Inter Miami V2 -> MIAMI PLAN V3 (10K/25K/50K, static drawdown, daily
 *     payouts); Select 300K builds; Lightning DLL rise at +6%; account limits, KYC country list, Tradeify Terminal,
 *     Dual Live Program; $500M+.
 *   Lucid: Pro, Flex and Daily repriced Dec 15-16 (Direct unchanged); resets; payout methods (Dec 18 article);
 *     total-10-accounts cap. Payout total still under review.
 *   Alpha: Standard $149 / $249 / $349 + resets; Zero no-DLL add-on; OPS 003 Static and OPS 002 Daily (limited)
 *     added as plans; prohibited list; $120M.
 *   Apex: list = Apex's between-sales prices (Dec 26-27): Intraday $197 / $249 / $990 / $1,490 (Tradovate
 *     $219 / $269), No-Activation Intraday $690 / $890 / $1,290 / $1,890 and EOD $890 / $1,090 / $1,590 / $2,590;
 *     PA activation fee $79 Intraday / $99 EOD at every size from Dec 21 to 27 (it moves with Apex's sales); $50K
 *     Instant $1,790; Legacy sold only during some promotional periods; 5-Pack coverage; $937M+.
 *   Take Profit Trader: rules and prices unchanged; CHAMP corrected from a flat $40 to "40% off"; free Test reset at renewal,
 *     holiday-close liquidation, limit up/down, 50% of buffer after closure, payout methods; no payout total
 *     published by TPT (payoutTotal emptied, estimates dropped).
 *   Top One: LaunchPad X-ZERO added as a plan (X-HYPER no longer sold); DeepCharts; 60-purchase cap per 30 days;
 *     Elite Daily eval resets follow the current price and checkout sells it one-time by default; Elite Access
 *     checkout price before a code; November sale terms ended; Path to Live additions.
 *   MFF: Rapid DLL version ($100 / $150 / $250 / $359); Rapid 50K funded 4 minis (Dec 8); Signature on Tradovate
 *     + split upgrades; Pro buffer must be cleared; Pro 50K One-Day $379; Builder live DLL; Studio Instant (for
 *     past passers only, not a plan here); Blue Row Desk (Dec 23); Rapid Reserve (Dec 14); no crypto payments.
 *   FundedNext: Direct repriced Dec 18; first-purchase offer for new users only; FNL:006 expired; straddle ban;
 *     withdrawal method caps + up to 3.5% fee; inactivity pause Dec 22 - Jan 4; $453M+.
 *   Vest: payout flow (Request Payout, Payout Balance, $1 minimum, 150,000 USDC per request, tax profile); Prop
 *     Terms Dec 28 (Iraq, Somalia); $500K funded-capital cap and 100 evaluations; market names and counts;
 *     weekend 1x stock caps; resolved FAQ-vs-docs conflicts.
 *   Plan names changed: Tradeify GROWTH -> GROWTH GAUNTLET, INTER MIAMI V2 -> MIAMI PLAN V3; Alpha + ALPHA OPS 003
 *     STATIC and ALPHA OPS 002 DAILY; Top One + X-ZERO (LaunchPad). Builders that name plans need the same change.
 *
 * NOV 30, 2026 VERIFICATION (full 9-firm re-check against each firm's live site, help center, terms and public
 *   pricing data, followed by an independent skeptic pass on every finding). Applied only what the skeptic pass
 *   confirmed (plus the facts it added); uncertain items are hedged or left as they were; refuted items were not
 *   applied. lastAudited is 2026-11-30 on all 9 firms.
 *   CHAMP figures (owner rule: publish only these, each with its basis and date): Lucid 50% off every account
 *     (owner checkout, Nov 30) · Apex 90% off evaluations (owner checkout Oct 27; Apex's own pricing showed 90%
 *     coupon pricing on Nov 30; coupons don't cover resets or PA activation fees) · Tradeify 30% off (checkout
 *     test Nov 30: 25K plan $219 -> $153.30) · Take Profit Trader a flat-dollar figure (TPT's own site banner via
 *     Champ's link, Nov 30; superseded Dec 29 by 40% off Tests) · Alpha 40% (owner checkout Oct 27; superseded
 *     Dec 29 by 40-50% by plan) · Vest 5% (Vest's page, Nov 30: $1,000 -> $950; superseded Dec 29 by 10% / 5%). MFF, Top One and FundedNext have no confirmed figure: discount
 *     "See pricing", offerLine "Use Code CHAMP". No other public or sale code is named anywhere in this file.
 *   Lucid: list prices stored (DLL on = Lucid's default and cheaper build); "Price (w/ CHAMP)" = 50% of list;
 *     DLL on/off choice ($600 on 25K when on); Daily 30% option + EOD funded option; LucidScale on Pro funded and
 *     Direct 50K+ (Flex unsettled); resets $81-$255 on Pro (not coupon-discounted); payout total left under review.
 *   Tradeify: Select 50K $174 / reset $119; 30% Select option; 50% add-on $216; Select 300K permanent (new plan);
 *     Lightning 100K $2,250 DLL / $3,500 drawdown from Nov 23; 8 platforms; $400M+; Inter Miami V2 in the note.
 *   Alpha: Zero 50K $169/mo + $149 reset; Standard no-consistency add-on; position sizes + scaling; soft DLL;
 *     4:20 PM ET close; $110M; Alpha-stated payout time; payout-count estimate dropped (contradicted).
 *   Apex: EOD 50K $599; $69 PA activation (Nov 30 sale price); tiered funded DLL on both PA types; PA contracts;
 *     NinjaTrader license; inactivity + 7-day activation; $919M+; $50K Instant, 5-Packs and Legacy in the note.
 *   Take Profit Trader: the single Test became Intraday / Classic / EOD plans (25K / 50K / 150K) on Nov 23; EOD
 *     plan DLL; 25K drawdown $1,000; 150K 12 minis; PRO daily profit limit; PRO resets; legacy accounts noted.
 *   Top One: Elite Daily 150K DLL $1,750; No-DLL add-on discontinued; Elite Access Intraday activation $90-$233;
 *     Static variant; 30-day pass window; Hyperprop; firm-wide trading rules; Pre-Live/Live 80/20.
 *   MFF: Signature (formerly Studio) added as a plan; Rapid EOD $162 / $275 + DLL version; Pro redesign (Nov 23);
 *     Builder 50K $1,500-MLL version; catalog reset fees; 8 platforms; 7-day inactivity; $300M+; max $150K.
 *   FundedNext: Legacy retired (removed); Direct added as a plan (50K-150K); Rapid list/offer prices and payout
 *     ladder; reset fees; 3:10 PM CT close; inactivity; $430M+.
 *   Vest: CHAMP 5% off (promo.referralOnly deleted); 2-Step and hard daily loss limits withdrawn Nov 23; 1-Step
 *     cards $90-$850; $1K, $2.5K and $100K sizes; prop operator Vest Labs Inc. (Delaware); news leverage limits.
 *   Plan names changed: FundedNext LEGACY removed (DIRECT added), TPT EVALUATION -> CLASSIC / INTRADAY / EOD, Vest
 *     2-Step removed, Tradeify SELECT 300K and MFF SIGNATURE added. Builders that name plans need the same change.
 *
 * NOV 5, 2026 — Vest Capital added as the 9th firm (slug "vest-capital"): multi-asset USDC perpetuals on Vest's own
 *   venue, NOT CME futures (assetClass "multi-asset"). Built only from the Nov 5 read of Vest's live site, docs, terms
 *   and public price catalog (vest-facts.md + the full 1-Step price grid). US eligibility unconfirmed (Prop Terms
 *   allow US residents, Exchange Terms bar US persons). No published payout total. Later that day the owner
 *   supplied Champ's referral link (/r/champ) and code CHAMP: affiliatePending removed, promo.referralOnly set
 *   because no discount from the code was confirmed then (Vest Prop Terms §6B: advertise only authorized discounts
 *   and disclose the commission). Nov 30, 2026: Vest's own page applied 5% off to code CHAMP, so referralOnly was
 *   deleted and promo.discount set to "5% off"; keep the commission disclosure next to every Vest CTA.
 * OCT 27, 2026 — no "rating" / "reviewCount" fields: PropChamps publishes no star ratings or review counts. Do not re-add.
 *
 * OCT 23, 2026 VERIFICATION (targeted payout/limits/consistency check vs official help centers; full fact
 *   sheet with per-value source URLs lives in the SEO run's verified-facts.md). Read directly:
 *   support.lucidtrading.com, help.alpha-futures.com + alpha-futures.com, help.toponefutures.com +
 *   toponefutures.com, help.myfundedfutures.com, helpfutures.fundednext.com, takeprofittraderhelp.zendesk.com
 *   + takeprofittrader.com, tradeify.co (homepage plan data + /funded-trader-agreement). BLOCKED (Cloudflare
 *   challenge, not bypassed): help.tradeify.co, apextraderfunding.com + support.apextraderfunding.com,
 *   lucidtrading.com — Tradeify/Apex payout details below come from search-index excerpts of those pages.
 *   Changed: Tradeify Lightning payouts = every 5 days as marketed (no fixed min days; profit goal + 20/25/30%
 *     consistency), NOT instant/on-demand; Lightning split 90/10; Growth resets $169/$229 on 100K/150K.
 *   Lucid Flex & Daily eval consistency now 40% (50% = paid add-on); Pro/Direct have NO fixed payout window
 *     ("3 days"/"5 days" were implied by 40%/20% consistency); Pro 25K has no DLL; funded limit is 5 per
 *     household across ALL Lucid types; Pro legacy 100%-of-first-$10K note.
 *   Alpha max accounts = Zero 5 / Standard 5 / Direct 5 / Advanced 3 qualified (old "3 per household · $450K"
 *     removed); $79-$289 resets are EVALUATION resets (qualified resets $399-$999); Direct has no winning-day
 *     rule; payout minimums added; Alpha's own public promo changed; firm-published total $70M+.
 *   Top One Elite Access eval = $39 flat (the "$39 flat entry" note was RIGHT; $139-$359 is the activation fee,
 *     the old "$139/$218/$259/$359 list" was wrong); Elite Access has a funded DLL; payouts after 5 profitable
 *     days (not "every 5 days"); Instant Sim 2.0 caps $1,000-$3,000; Elite Daily eval resets $66-$215; X-Ultra
 *     closed to new purchases; total $30M+; news rules added.
 *   MFF Pro max contracts 3/6/9; Builder 150K cap $4,500; Rapid has no stated per-payout cap ("scale up to
 *     $100K" removed); Builder live has a DLL. FundedNext current offer prices + $250 min withdrawal on all
 *     Rapid sizes. TPT: one 14-platform list everywhere (from its knowledge base). Apex: unchanged (blocked).
 *   Still owner/checkout-gated: every CHAMP figure, TPT's CHAMP amount, Lucid's public code vs CHAMP, Apex activation fees.
 *
 * LAST DATA UPDATE — Oct 5, 2026 (full 8-firm re-audit vs each firm's live site + help center)
 *   Pricing now stored as LIST price + "CHAMP applies the discount" (durable vs stale promo nets):
 *     converted Apex, Tradeify, MFF to list; Alpha/TPT/TopOne already list; Lucid/FundedNext kept current
 *     (net matched site). Payout TOTALS refreshed to each firm's published figure (Tradeify $350M+, Apex
 *     $800M+, MFF $250M+, FundedNext $380M+, TopOne $29M+); payout count/avg/largest/median are UNVERIFIED
 *     estimates (firms don't publish them) — do not treat as sourced. Key fixes: MFF Builder now 25K-150K
 *     one-time + per-size soft-pause DLL; MFF Rapid-EOD phantom 100K/150K removed; platforms corrected
 *     (Alpha +TradingView/"DeepChart"; Apex 3 platforms, TV via Tradovate; TPT Rithmic→R-Trader +MotiveWave;
 *     Lucid +6 (CQG/Rithmic); TopOne +BlackArrow/WealthCharts; MFF +Hyperprop −DeepChart). Tradeify Lightning
 *     payouts = instant + Select Daily/Flex caps re-tiered; FundedNext Rapid-Pro consistency is funded-only +
 *     Rapid min-withdrawal $250; Alpha $450K cap = 3 accts/household (any mix) + Advanced reset $189/$319/$449.
 *     Added per-firm news policies (Lucid/TPT/TopOne/Alpha) + new offerings (Apex legacy $300K & 20 accts,
 *     Tradeify Select 300K + 50% add-on, FundedNext Rapid-Pro DLL option). OWNER/DEFERRED: Lucid runs its own
 *     public code (CHAMP = affiliate) — confirm displayed code; exact CHAMP %s still checkout-gated; Lucid
 *     advertises $700M+/500K traders (our stats left, under review); TopOne X-Ultra full spec; Apex funded
 *     activation-fee amounts.
 * PRIOR DATA UPDATE — Sept 18, 2026 (accuracy audit vs each firm's live help center — verified fixes applied)
 *   Sept audit highlights: Apex 4.0 (100% split, no split · payouts capped 6-ladder · max alloc $150K) ·
 *     "No cap" corrected to real per-payout caps on Apex/Tradeify/Lucid/TopOne · MFF + TopOne Instant now
 *     one-time (not monthly) · TopOne Instant EOD-trailing + $28M payouts · MFF Rapid EOD 25K/50K + funded
 *     no-news · Alpha Standard is CURRENT (add TradingView; Advanced reset $189/$319/$449) · Tradeify
 *     Lightning 20/25/30 consistency + instant payouts + Select caps re-tiered · TPT min 3 days + a CHAMP
 *     figure (since superseded; see the Dec 29 block) · FundedNext Rapid price drop. Deferred to ops-sheet confirm: all exact CHAMP %s, a few checkout-
 *     gated prices/reset fees, TopOne S2F Sim Pro full spec, Lucid Direct pricing.
 * PRIOR DATA UPDATE — June 08, 2026 (full plan-rules refresh from ops sheet)
 *   Alpha:      Zero (one-day pass · flat 90% · $0 activation) · Advanced (90% day-1 · $149 activation [SUPERSEDED: $0 for accounts bought after Jul 8, 2026] · no news restrictions) · Standard (CURRENT — back on the site; a short-lived "Premium" replaced it then was dropped)
 *   Tradeify:   one-time payments + Tradesea/Rithmic (effective 03/31/26)
 *   Lucid:      Pro · Black (legacy) · Flex · Direct
 *   MyFunded:   Rapid Live $10K-session transition (effective 04/16/26)
 *   TakeProfit: DLL removed across all sizes
 *   TopOne:     1-Step Elite · Instant Sim · S2F · Ignite (live values only)
 *   Apex:       no changes from previous data
 * ============================================================
 */

window.FIRMS = {
  "tradeify": {
    "slug": "tradeify",
    "lastAudited": "2026-12-29",
    "country": "US",
    "maxAllocation": "$300K",
    "platformsList": ["Tradovate","NinjaTrader","TradingView","Tradesea","Quantower","Sierra Chart","R|Trader","WealthCharts","Tradeify Terminal"],
    "payoutTotal": "$500M+",
    "payoutCount": "1,500+",
    "payoutAvg": "$3,000",
    "payoutLargest": "$22K",
    "payoutMedianTime": "24 hours",
    "name": "Tradeify",
    "initials": "TR",
    "logo": "/logos/tradify.png",
    "logoText": "TR",
    "affiliateUrl": "https://tradeify.co/?ref=CHAMP",
    "type": "Gauntlet · Select · Lightning · Miami",
    "tagline": "Growth Gauntlet · Select · Lightning · 30% off with CHAMP",
    "badge": "new",
    "featured": false,
    "live": true,
    "tags": ["discount", "fast-payout"],
    "filters": ["evaluation", "fast-payout", "nodll"],
    "promo": {
      "code": "CHAMP",
      "discount": "30% off"
    },
    "offerLine": "30% OFF",
    "offerSub": "Code CHAMP took 30% off every plan in Tradeify's own checkout price preview on Dec 29, 2026 (Select 50K, $174 to $121.80)",
    "summary": "Tradeify sells four paths, all one-time payments with no activation fee: the Growth Gauntlet (launched Dec 20, 2026 in place of the Growth evaluation: 10K-150K from $46 list, no minimum days, 40% funded consistency, a payout every 3 days and at most 5 payouts), Select (evaluation with a 30%, 40% or 50% consistency build, then a Daily or Flex funded path; 25K-150K plus a permanent 300K), Lightning (straight to funded, no evaluation) and Miami Plan V3 (10K-50K, micros only, static drawdown, with the target, split and DLL chosen at purchase). The old Growth evaluation is now Legacy Growth, for existing accounts only. Sim-funded Gauntlet, Select and Lightning pay 90/10. Code CHAMP took 30% off every plan in Tradeify's own checkout price preview on Dec 29, 2026 (Select 50K went from $174 to $121.80); codes don't apply to resets. Platforms: Tradovate (with NinjaTrader and TradingView), Rithmic (Tradesea, Quantower, Sierra Chart and R|Trader), WealthCharts and Tradeify Terminal.",
    "highlights": ["30% Off With CHAMP", "Daily Payout Option", "No DLL on Select Flex (25K-150K)"],
    "bestFor": ["Daily Payouts", "No DLL on Flex", "Path Flexibility"],
    "stats": [
      ["CHAMP Discount", "30% Off"],
      ["Paths", "4: Gauntlet · Select · Lightning · Miami"],
      ["Platforms", "Tradovate · Rithmic · WealthCharts · Terminal"]
    ],
    "boxPreviews": {
      "deal": "CHAMP = 30% off every plan (Tradeify's checkout price preview, Dec 29, 2026) · one-time payments",
      "programs": "Growth Gauntlet (10K-150K), Select (Daily or Flex, 25K-300K), Lightning and Miami Plan V3",
      "rules": "Gauntlet has no minimum days · Select Flex has no DLL on 25K-150K · Lightning skips the evaluation · Miami's drawdown is static",
      "payouts": "Daily (Select Daily, Miami) · every 3 days, up to 5 payouts (Gauntlet) · every 5 winning days (Select Flex) · profit goal + consistency (Lightning)"
    },
    "boxMore": {
      "deal": "Use code CHAMP at checkout: Tradeify's own checkout price preview took exactly 30% off every plan on Dec 29, 2026 (Select 50K, $174 to $121.80; a preview, not a completed order). Tradeify's own December promotion also takes 30% (through Dec 31, 2026), so CHAMP matches it rather than beating it. Every plan is a one-time payment with no activation fee. Promo codes don't apply to resets, and traders Tradeify moves to Elite-Only Mode get no discounts. Five identical accounts bought in one checkout get bundle pricing on the Growth Gauntlet (every size) and Select 25K/50K, and Tradeify's help center says bundles stack with promo codes: the preview took CHAMP's 30% off the bundle price too (Gauntlet 25K five-pack $421 to $294.70). Always confirm the checkout total.",
      "programs": "GROWTH GAUNTLET — One-time payment · 10K-150K · launched Dec 20, 2026 in place of the Growth evaluation · no minimum days · no eval consistency, 40% funded · a payout every 3 days, at most 5 payouts, then the account closes · no resets\nSELECT — One-time payment · 25K-150K · pick 30%, 40% (default) or 50% evaluation consistency at purchase · then a Daily or Flex funded path\nSELECT 300K — One-time payment · permanent plan · $14K target · $8K EOD drawdown · $4K DLL · 40% default with 30% and 50% builds · KYC before purchase\nLIGHTNING — One-time payment · 25K-150K · straight to funded (no eval) · 20% / 25% / 30% consistency (P1 / P2 / P3+)\nMIAMI PLAN V3 — permanent plan (flagged beta) · 10K / 25K / 50K · micros only · static drawdown · choose a 5%, 6% or 7% target, a 70%, 80% or 90% split and no DLL or a soft DLL at purchase · 10% of every payout goes to a live fund\nLEGACY GROWTH — no longer sold; existing Growth accounts keep their rules",
      "rules": "Growth Gauntlet (10K-150K): Profit target $1,000 / $1,500 / $3,000 / $6,000 / $9,000 · EOD drawdown $600 / $1,000 / $2,000 / $3,500 / $5,000 · soft DLL $300 / $600 / $1,250 / $2,500 / $3,750 · no minimum days · no resets\nSelect Eval (25K-150K): Profit target $1,500 / $3,000 / $6,000 / $9,000 · Drawdown $1,000 / $2,000 / $3,000 / $4,500 · No DLL · 40% consistency (3-day minimum), 30% option (4 days) or 50% add-on (2 days)\nSelect 300K: $14,000 target · $8,000 drawdown · $4,000 DLL · 40% consistency by default (30% and 50% builds) · no resets\nLightning (25K-150K): 20% / 25% / 30% consistency · soft DLL none on 25K then $1,250 / $2,250 / $3,000, rising to $2,000 / $3,500 / $5,250 at +6% profit · drawdown $1,000 / $2,000 / $3,500 / $5,250 (100K bought from Nov 23, 2026)\nMiami Plan V3 (10K-50K): static drawdown $500 / $1,000 / $1,500 · micros only (10 / 20 / 30) · no consistency rule or minimum days\nAll plans: close by 4:45 PM ET · no hedging, including against your accounts at other prop firms · news trading allowed",
      "payouts": "Growth Gauntlet: a payout every 3 days once funded · 40% funded consistency · flat caps $500 / $1,000 / $1,500 / $2,000 / $2,500 · the account closes after its 5th payout\nSelect Daily path: daily payouts · max payout $600 / $1,250 / $1,750 / $2,500 (25K-150K, bought from Sep 1, 2026)\nSelect Flex path: every 5 winning days · max payout $1,250 / $2,500 / $3,500 / $4,500 (50% add-on: $2,000 / $3,000 / $4,000 on 50K-150K) · 300K up to $10,000 · no DLL on 25K-150K\nLightning: no minimum day count (profit goal + consistency, marketed as 5-day payouts) · $1,000 min · 5 max accounts\nMiami Plan V3: daily payouts · minimum $200 / $400 / $600 · no consistency rule\nPaid through Rise (bank or crypto), usually within 24 hours of approval"
    },
    "programs": [
      "Growth Gauntlet — 10K-150K eval from $46 list (launched Dec 20, 2026; replaces Growth): no minimum days, 40% funded consistency, a payout every 3 days, at most 5 payouts",
      "Select — eval with a 30%, 40% or 50% consistency option, then choose Daily or Flex funding path (25K-150K)",
      "Select 300K — permanent 300K eval ($14K target, $8K drawdown, $4K DLL; 40% default with 30% and 50% builds); Flex pays up to $10K per payout",
      "Lightning — 25K-150K instant funding (no eval), 20% / 25% / 30% consistency, no minimum day count",
      "Miami Plan V3 — permanent 10K-50K plan (flagged beta), micros only, static drawdown, target, split and DLL chosen at purchase; replaced the limited Inter Miami V2",
      "Legacy Growth — the old Growth evaluation, no longer sold; existing accounts keep their rules",
      "Tradeify Elite — 3 approved payouts on one account (or 10 in total) moves you to Elite Live at 80/20; under the Dual Live Program, Tradeify may start you on a Dual Sim account with Elite Live rules first"
    ],
    "rules": [
      "Pricing (list, one-time · code CHAMP took 30% off every plan in Tradeify's checkout price preview on Dec 29, 2026): Growth Gauntlet $46 / $89 / $136 / $243 / $384 (10K-150K); Select $109 / $174 / $265 / $369 (40%, the default), $99 / $145 / $229 / $319 (30% option), $135 / $216 / $329 / $459 (50% add-on); Select 300K $525 (40%), $449 (30%) or $629 (50%); Lightning $345 / $492 / $660 / $796; Miami Plan V3 default builds $113 / $219 / $354 (soft DLL) or $191 / $368 / $591 (no DLL)",
      "Growth Gauntlet, Select 300K and Lightning have no resets; Legacy Growth resets stay $60 / $95 / $169 / $229 for existing accounts",
      "Select reset fees (Tradeify's help center): $75 / $119 / $169 / $239 (40%), $69 / $105 / $164 / $225 (30% option), $90 / $152 / $230 / $319 (50% add-on); Tradeify's homepage shows $73 / $119 / $179 / $253, $67 / $99 / $157 / $219 and $92 / $149 / $227 / $319, so check the reset price in your dashboard",
      "Activation fee: None on all plans; promo codes don't apply to resets",
      "Consistent Trader Reward Pool (Select): consistency below 40% and never more than 75% of max drawdown unlocks a 1.5x larger live reward pool",
      "Close all positions by 4:45 PM ET (they are auto-closed without failing the account); hedging is banned in one account, across accounts and against your accounts at other prop firms; news trading is allowed",
      "Up to 5 sim-funded accounts per household in any mix of Legacy Growth, Select, Lightning and Miami (at most 3 Select 300K; Miami at most 5 × 10K, 3 × 25K and 2 × 50K), plus up to 5 active Growth Gauntlets, so 10 in total; Gauntlet evaluations are capped at 15 a month",
      "Residents of some countries must pass identity verification (KYC) before a funded account: Tradeify's KYC policy lists Brazil, China, India, Italy, Mexico, Romania, South Korea, Spain, Taiwan, Thailand, the UAE and the UK"
    ],
    "payouts": [
      "Growth Gauntlet: a payout every 3 days once funded, 40% funded consistency, flat caps $500 / $1,000 / $1,500 / $2,000 / $2,500 and minimums $100 / $250 / $500 / $1,000 / $1,500 (10K-150K); the account closes after its 5th payout",
      "Select Daily: daily payouts, max $600 / $1,250 / $1,750 / $2,500 (25K-150K, bought from Sep 1, 2026; earlier $600 / $1,000 / $1,500 / $2,500)",
      "Select Flex: every 5 winning days, 50% of profit up to $1,250 / $2,500 / $3,500 / $4,500 (25K-150K; 50% add-on accounts $2,000 / $3,000 / $4,000 on 50K-150K); Select 300K Flex up to $10,000",
      "Lightning: no minimum trading-day count; request once the payout profit goal and 20 / 25 / 30% consistency are met (marketed as 5-day payouts), $1,000 minimum, 5 max accounts",
      "Miami Plan V3: daily payouts, minimum $200 / $400 / $600, no consistency rule; 10% of every payout goes to a live fund, and you go live at $20,000 gross payouts on one Miami account or $50,000 across all of them",
      "Legacy Growth (existing accounts only): 5 trading days above $100 / $150 / $200 / $250 per payout, 35% funded consistency, caps $1,000 / $1,500 / $2,000 / $2,500 (1st) up to $1,000 / $3,000 / $4,000 / $5,000 (4th+)",
      "Payouts go through Rise (bank ACH or crypto); Tradeify says they're usually processed within 24 hours of approval"
    ],
    "platforms": ["Tradovate (with NinjaTrader and TradingView)", "Rithmic: Tradesea · Quantower · Sierra Chart (paid) · R|Trader", "WealthCharts", "Tradeify Terminal (Select and Lightning; its homepage also lists it for the Gauntlet)"],
    "warning": "Tradeify changed its lineup on Dec 20, 2026: the Growth Gauntlet replaced the Growth evaluation (Growth is now Legacy Growth, for existing accounts only) and the permanent Miami Plan V3 replaced the limited Inter Miami V2. Select 300K now lists at $525, with $449 (30%) and $629 (50%) builds. Always confirm current checkout pricing before purchasing.",
    "plansDetailed": [
      {
        "name": "GROWTH GAUNTLET",
        "featured": true,
        "rules": [
          ["Account Sizes", "10K / 25K / 50K / 100K / 150K"],
          ["One-Time Payment (list)", "$46 / $89 / $136 / $243 / $384"],
          ["Five-Pack Bundle (list)", "$217 / $421 / $644 / $1,154 / $1,826"],
          ["Profit Target (Eval)", "$1,000 / $1,500 / $3,000 / $6,000 / $9,000"],
          ["Max Drawdown", "$600 / $1,000 / $2,000 / $3,500 / $5,000 (EOD trailing)"],
          ["Funded Drawdown Lock", "Locks at the starting balance + $100 once funded"],
          ["Daily Loss Limit", "$300 / $600 / $1,250 / $2,500 / $3,750 (soft: pauses trading until 6 PM ET; once funded it rises to the drawdown amount at +6%)"],
          ["Min Trading Days", "None"],
          ["Consistency (Eval)", "None"],
          ["Consistency (Funded)", "40%"],
          ["Payout Frequency (Funded)", "Every 3 days, at most 5 payouts, then the account closes"],
          ["Max Payout", "$500 / $1,000 / $1,500 / $2,000 / $2,500 per payout (flat)"],
          ["Minimum Payout", "$100 / $250 / $500 / $1,000 / $1,500"],
          ["Reset Fee", "No resets (buy a new account)"],
          ["Activation Fee", "None"],
          ["Max Contracts", "5 on 10K (Tradeify's plan data doesn't say minis or micros) / 1 mini / 4 minis / 8 minis / 12 minis"],
          ["Max Accounts", "Up to 5 active Gauntlets on top of 5 other funded accounts · up to 15 Gauntlet evaluations a month"],
          ["Platforms", "Tradovate (Tradeify's homepage also lists Tradeify Terminal; its Gauntlet FAQ says Tradovate only)"],
          ["Promo Code", "CHAMP (30% off)"]
        ]
      },
      {
        "name": "SELECT — Evaluation",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["One-Time Payment (list)", "$109 / $174 / $265 / $369 (40% consistency, the default)"],
          ["One-Time Payment, 30% option (list)", "$99 / $145 / $229 / $319 (30% consistency option)"],
          ["One-Time Payment, 50% add-on (list)", "$135 / $216 / $329 / $459 (50% consistency add-on)"],
          ["Profit Target", "$1,500 / $3,000 / $6,000 / $9,000"],
          ["Max Drawdown", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Daily Loss Limit", "None"],
          ["Consistency", "40% (default) · 30% option · 50% add-on"],
          ["Min Trading Days", "3 at 40% · 4 at 30% · 2 with the 50% add-on"],
          ["Reset Fee", "$75 / $119 / $169 / $239 (40% option)"],
          ["Reset Fee, 30% option", "$69 / $105 / $164 / $225"],
          ["Reset Fee, 50% add-on", "$90 / $152 / $230 / $319"],
          ["Reset Fee (homepage)", "Tradeify's homepage shows $73 / $119 / $179 / $253 (40%), $67 / $99 / $157 / $219 (30%) and $92 / $149 / $227 / $319 (50%); the reset figures above are its help center's, so check the price in your dashboard"],
          ["Activation Fee", "None"],
          ["Max Contracts", "1 mini (10 micros) / 4 minis (40 micros) / 8 minis (80 micros) / 12 minis (120 micros)"],
          ["After Eval", "Choose Daily or Flex funding path (permanent for that account)"],
          ["Promo Code", "CHAMP (30% off)"]
        ]
      },
      {
        "name": "SELECT — Daily Path",
        "rules": [
          ["Payout Frequency", "Daily"],
          ["Max Payout", "$600 / $1,250 / $1,750 / $2,500 (25K-150K, bought from Sep 1, 2026)"],
          ["Daily Loss Limit", "$500 / $1,000 / $1,250 / $1,750"],
          ["Max Drawdown", "$1,000 / $2,000 / $2,500 / $3,500"],
          ["Consistency (Funded)", "None"],
          ["Payout Buffer", "$1,100 / $2,100 / $2,600 / $3,600"],
          ["Contract Scaling", "Starts at 1 / 2 / 3 / 3 minis and rises to 2 / 4 / 8 / 12 minis with EOD profit"]
        ]
      },
      {
        "name": "SELECT — Flex Path",
        "rules": [
          ["Payout Frequency", "Every 5 winning days"],
          ["Max Payout", "$1,250 / $2,500 / $3,500 / $4,500 (25K-150K)"],
          ["Max Payout, 50% add-on", "$2,000 / $3,000 / $4,000 (50K-150K)"],
          ["Daily Loss Limit", "None"],
          ["Max Drawdown", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Consistency (Funded)", "None"],
          ["Contract Scaling", "Starts at 1 / 2 / 3 / 3 minis and rises to 2 / 4 / 8 / 12 minis with EOD profit"]
        ]
      },
      {
        "name": "LIGHTNING",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["One-Time Payment (list)", "$345 / $492 / $660 / $796"],
          ["Daily Loss Limit", "None (25K) / $1,250 / $2,250 / $3,000"],
          ["Daily Loss Limit at +6% Profit", "Rises to $2,000 / $3,500 / $5,250 on 50K / 100K / 150K from the next session"],
          ["Max Drawdown", "$1,000 / $2,000 / $3,500 / $5,250"],
          ["100K Bought Before Nov 23, 2026", "DLL $2,500 · drawdown $4,000"],
          ["Consistency", "20% / 25% / 30% (P1 / P2 / P3+)"],
          ["Payout Frequency", "No minimum day count · request once the profit goal and consistency are met (marketed as 5 days)"],
          ["Payout Profit Goal", "$1,500 / $3,000 / $6,000 / $9,000 (1st) → $1,000 / $2,000 / $3,500 / $4,500 (2nd+)"],
          ["Minimum Payout", "$1,000"],
          ["Profit Split", "90% / 10%"],
          ["Max Accounts", "5 funded in any mix of plans"],
          ["Max Contracts", "1 mini (10 micros) / 4 minis (40 micros) / 8 minis (80 micros) / 12 minis (120 micros)"],
          ["Reset Fee", "No resets (buy a new account)"],
          ["Platforms", "Tradovate (NinjaTrader, TradingView) · Rithmic (Tradesea, Quantower, Sierra Chart, R|Trader) · WealthCharts · Tradeify Terminal"],
          ["Promo Code", "CHAMP (30% off)"]
        ]
      },
      {
        "name": "SELECT 300K",
        "rules": [
          ["Account Sizes", "300K"],
          ["One-Time Payment (list)", "$525 (40% consistency, the default)"],
          ["One-Time Payment, 30% option (list)", "$449 (30% consistency option)"],
          ["One-Time Payment, 50% add-on (list)", "$629 (50% consistency add-on)"],
          ["Profit Target", "$14,000"],
          ["Max Drawdown (EOD)", "$8,000"],
          ["Daily Loss Limit", "$4,000"],
          ["Consistency", "40% (default) · 30% option · 50% add-on"],
          ["Min Trading Days", "3"],
          ["Max Contracts", "16 minis (160 micros)"],
          ["Reset Fee", "No resets"],
          ["Flex Path", "$8,000 drawdown · $4,000 DLL · $750 winning days · 50% of profit up to $10,000 per payout"],
          ["Daily Path", "$6,000 drawdown · $3,000 DLL · $6,100 buffer · up to $4,000 per day"],
          ["Limits", "KYC before purchase · max 5 purchases per rolling 30 days · max 3 funded 300K accounts"],
          ["Platforms", "Tradovate · Rithmic · WealthCharts · Tradeify Terminal"],
          ["Promo Code", "CHAMP (30% off)"]
        ]
      },
      {
        "name": "MIAMI PLAN V3",
        "rules": [
          ["Account Sizes", "10K / 25K / 50K"],
          ["Status", "Permanent plan (Tradeify flags it beta), launched Dec 20, 2026 in place of the limited Inter Miami V2"],
          ["Chosen at Purchase", "Profit target 5%, 6% or 7% · your split 70%, 80% or 90% · DLL none or soft (locked once bought)"],
          ["One-Time Payment (list, default build)", "Soft DLL $113 / $219 / $354 · no DLL $191 / $368 / $591 (6% target and 80% split; 7% target on 50K)"],
          ["Profit Target", "$600 / $1,500 / $3,500 on the default build (5% to 7% of the account, your choice)"],
          ["Max Drawdown (static)", "$500 / $1,000 / $1,500"],
          ["Daily Loss Limit", "None or soft, chosen at purchase"],
          ["Max Contracts", "Micros only: 10 / 20 / 30"],
          ["Consistency", "None"],
          ["Min Trading Days", "None"],
          ["Payout Frequency", "Daily"],
          ["Minimum Payout", "$200 / $400 / $600"],
          ["Profit Split", "70%, 80% or 90% to you · 10% of every payout to a live fund · Tradeify keeps the rest"],
          ["Going Live", "At $20,000 gross payouts on one Miami account or $50,000 across all of them; the live fund is capped at $5,000, with no Tradeify top-up"],
          ["Max Accounts", "Funded caps by size: 5 × 10K, 3 × 25K, 2 × 50K (inside the 5 funded) · up to 15 Miami purchases a month"],
          ["Activation Fee", "None"],
          ["Platforms", "Tradovate only"],
          ["Promo Code", "CHAMP (30% off the default builds in Tradeify's checkout preview)"]
        ]
      },
      {
        "name": "Consistent Trader Reward Pool (Select)",
        "rules": [
          ["Eligibility", "Disciplined performance during SIM funded phase"],
          ["Requirement 1", "Consistency score below 40%"],
          ["Requirement 2", "Never exceeded 75% of max drawdown"],
          ["Reward", "A 1.5x larger live reward pool (pools run $2K-$15K per live account, paid 80/20)"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "GROWTH GAUNTLET",
        "featured": true,
        "rules": {
          "Account Sizes": "10K · 25K · 50K · 100K · 150K",
          "Profit Target": "$1,000 · $1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$600 · $1,000 · $2,000 · $3,500 · $5,000",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "$300 · $600 · $1,250 · $2,500 · $3,750 (soft)",
          "Min. Trading Days": "None",
          "Consistency Rule": "None eval · 40% funded",
          "Payout Split": "90% Trader 10% Tradeify",
          "Payout Frequency": "Every 3 days (funded), at most 5 payouts",
          "Max Payout": "Flat: $500 · $1,000 · $1,500 · $2,000 · $2,500 per payout; min $100 · $250 · $500 · $1,000 · $1,500",
          "Activation Fee": "None (one-time payment)",
          "Reset Fee": "No resets (buy a new account)",
          "Platforms": "Tradovate (Tradeify Terminal also listed on its homepage)",
          "Promo Code": "CHAMP (30% off)",
          "Notes": "Crypto payouts available through Rise on every Tradeify plan, bank ACH too (usually processed within 24 hours) · funded drawdown locks at start + $100 · funded DLL rises to the drawdown amount at +6% · the account closes after its 5th payout · up to 5 active Gauntlets on top of 5 other funded accounts · replaced the Growth evaluation on Dec 20, 2026"
        }
      },
      {
        "name": "SELECT — DAILY PATH",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $2,500 · $3,500",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "None eval · $500 · $1,000 · $1,250 · $1,750 funded (soft)",
          "Min. Trading Days": "3",
          "Consistency Rule": "40% eval (3-day min; 30% option 4 days; 50% add-on 2 days) · none funded",
          "Payout Split": "90% Trader 10% Tradeify",
          "Payout Frequency": "Daily",
          "Max Payout": "$600 · $1,250 · $1,750 · $2,500",
          "Activation Fee": "None (one-time payment)",
          "Reset Fee": "$75 · $119 · $169 · $239",
          "Platforms": "Tradovate · NinjaTrader · TradingView · Tradesea · Quantower · Sierra Chart · R|Trader · WealthCharts · Tradeify Terminal",
          "Promo Code": "CHAMP (30% off)",
          "Notes": "Buffer $1,100 · $2,100 · $2,600 · $3,600 · caps apply to accounts bought from Sep 1, 2026 · Select 50K lists at $174 · resets are the help center's figures (Tradeify's homepage shows $73 · $119 · $179 · $253)"
        }
      },
      {
        "name": "SELECT — FLEX PATH",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "None (25K-150K)",
          "Min. Trading Days": "3",
          "Consistency Rule": "40% eval (3-day min; 30% option 4 days; 50% add-on 2 days) · none funded",
          "Payout Split": "90% Trader 10% Tradeify",
          "Payout Frequency": "Every 5 winning days",
          "Max Payout": "$1,250 · $2,500 · $3,500 · $4,500",
          "Activation Fee": "None (one-time payment)",
          "Reset Fee": "$75 · $119 · $169 · $239",
          "Platforms": "Tradovate · NinjaTrader · TradingView · Tradesea · Quantower · Sierra Chart · R|Trader · WealthCharts · Tradeify Terminal",
          "Promo Code": "CHAMP (30% off)",
          "Notes": "50% of profit per payout · 50% add-on accounts cap at $2,000 · $3,000 · $4,000 (50K-150K) · resets are the help center's figures (Tradeify's homepage shows $73 · $119 · $179 · $253)"
        }
      },
      {
        "name": "LIGHTNING",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "Straight To Funded",
          "Max Drawdown": "$1,000 · $2,000 · $3,500 · $5,250",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "None (25K) · $1,250 · $2,250 · $3,000",
          "Min. Trading Days": "Instant Funded",
          "Consistency Rule": "20% / 25% / 30% (P1 / P2 / P3+)",
          "Payout Split": "90% Trader 10% Tradeify",
          "Payout Frequency": "No min days: profit goal + consistency (marketed as 5 days)",
          "Max Payout": "Capped: $1,000·$2,000·$2,500·$3,000 (payouts 1-3) → $1,000·$2,500·$3,000·$3,500 (4+) · min $1,000",
          "Activation Fee": "None (one-time payment)",
          "Reset Fee": "No resets (buy a new account)",
          "Platforms": "Tradovate · NinjaTrader · TradingView · Tradesea · Quantower · Sierra Chart · R|Trader · WealthCharts · Tradeify Terminal",
          "Promo Code": "CHAMP (30% off)",
          "Notes": "DLL rises to $2,000 · $3,500 · $5,250 (50K-150K) at +6% profit · 100K accounts bought from Nov 23, 2026: $2,250 DLL and $3,500 drawdown (earlier 100K accounts: $2,500 and $4,000)"
        }
      },
      {
        "name": "SELECT 300K",
        "featured": false,
        "rules": {
          "Account Sizes": "300K",
          "Profit Target": "$14,000",
          "Max Drawdown": "$8,000",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "$4,000 eval and Flex · $3,000 Daily",
          "Min. Trading Days": "3",
          "Consistency Rule": "40% eval (30% and 50% builds too) · none funded",
          "Payout Split": "90% Trader 10% Tradeify",
          "Payout Frequency": "Daily (Daily path) or every 5 winning days (Flex)",
          "Max Payout": "Flex 50% of profit up to $10,000 · Daily up to $4,000 per day",
          "Activation Fee": "None (one-time $525 list at 40%; $449 at 30%, $629 at 50%)",
          "Reset Fee": "No resets",
          "Platforms": "Tradovate · Rithmic · WealthCharts · Tradeify Terminal",
          "Promo Code": "CHAMP (30% off)",
          "Notes": "Permanent plan · KYC before purchase · max 5 purchases per 30 days · max 3 funded 300K accounts · Daily path: $6,000 drawdown and $6,100 buffer"
        }
      },
      {
        "name": "MIAMI PLAN V3",
        "featured": false,
        "rules": {
          "Account Sizes": "10K · 25K · 50K",
          "Profit Target": "$600 · $1,500 · $3,500 (default build; target chosen at purchase)",
          "Max Drawdown": "$500 · $1,000 · $1,500",
          "Drawdown Type": "Static",
          "Daily Loss Limit": "None or soft (chosen at purchase)",
          "Min. Trading Days": "None",
          "Consistency Rule": "None",
          "Payout Split": "70% / 80% / 90% Trader (chosen at purchase) · 10% to a live fund",
          "Payout Frequency": "Daily",
          "Max Payout": "Min $200 · $400 · $600 per payout",
          "Activation Fee": "None (one-time payment)",
          "Reset Fee": "None listed",
          "Platforms": "Tradovate",
          "Promo Code": "CHAMP (30% off)",
          "Notes": "Default builds list at $113 · $219 · $354 (soft DLL) or $191 · $368 · $591 (no DLL) · micros only (10 · 20 · 30) · live at $20,000 gross payouts on one account or $50,000 in total · funded caps 5 × 10K, 3 × 25K, 2 × 50K · flagged beta"
        }
      }
    ],
    "note": "Tradeify sells the Growth Gauntlet, Select, Lightning and Miami Plan V3 as one-time payments (no subscriptions since 03/31/26, no activation fees). The Growth Gauntlet (launched Dec 20, 2026) replaced the Growth evaluation for new buyers: 10K-150K, no minimum days, no evaluation consistency, 40% funded consistency, flat payout caps, a payout every 3 days and at most 5 payouts before the account closes; existing Growth accounts continue as Legacy Growth under their old rules. Select's evaluation consistency is chosen at purchase: 40% (default, 3-day minimum), 30% (cheaper, 4-day minimum) or a 50% add-on (2-day minimum, lower Flex caps); after passing you pick Daily payouts or the Flex path, which has no DLL on 25K-150K. Select 300K is a permanent plan at $525 list (40%), with $449 (30%) and $629 (50%) builds; Tradeify's help center still shows the older $570. Lightning 100K accounts bought from Nov 23, 2026 have a $2,250 DLL and $3,500 drawdown. Miami Plan V3 (permanent, flagged beta) replaced the limited Inter Miami V2: 10K / 25K / 50K, micros only, static $500 / $1,000 / $1,500 drawdown, no consistency rule or minimum days, daily payouts, with the profit target (5%, 6% or 7%), your split (70%, 80% or 90%, plus 10% of every payout to a live fund) and the DLL (none or soft) chosen at purchase; Tradovate only. A breached Select funded 50K-150K account that never took a payout can be rebought within 30 days (Funded Reset; price not published). Up to 5 simulated funded accounts per household in any mix (at most 3 Select 300K; Miami at most 5 × 10K, 3 × 25K and 2 × 50K), plus up to 5 active Gauntlets, so 10 in total; copying your own trades across your own accounts in the same direction is allowed, copying between people is not. Funded drawdowns lock at start + $100 and the DLL is a soft pause, not a breach; on Lightning, Legacy Growth and funded Gauntlets the DLL rises to the drawdown amount at +6% profit. Sim-funded Gauntlet, Select and Lightning pay 90/10; Elite Live accounts (3 approved payouts on one account or 10 in total) pay 80/20, and under Tradeify's Dual Live Program eligible traders may start on a Dual Sim account with Elite Live rules. Tradeify publishes trader statistics for Aug 2025-Jul 2026: 17.2% of evaluation accounts passed and 28.5% of funded participants received a payout. Code CHAMP took 30% off every plan in Tradeify's checkout price preview on Dec 29, 2026; codes don't apply to resets. Always confirm current checkout pricing."
  },
  "lucid-trading": {
    "slug": "lucid-trading",
    "lastAudited": "2026-12-29",
    "country": "US",
    "maxAllocation": "$150K",
    "platformsList": ["Tradovate","NinjaTrader","TradingView","TradeSea","MotiveWave","Quantower","Sierra Chart","Jigsaw","Bookmap","ATAS","R|Trader Pro","MultiCharts"],
    "payoutTotal": "$2M+",
    "payoutCount": "800+",
    "payoutAvg": "$2,500",
    "payoutLargest": "$18K",
    "payoutMedianTime": "≤2 business days",
    "name": "Lucid Trading",
    "initials": "LU",
    "logo": "/logos/lucid.png",
    "logoText": "LU",
    "affiliateUrl": "https://lucidtrading.com/ref/TheTradingChamp/",
    "type": "Pro · Flex · Daily · Direct",
    "tagline": "Pro · Flex · Daily · Direct · 50% off with CHAMP",
    "badge": "hot",
    "featured": true,
    "live": true,
    "tags": ["discount", "fast-payout", "instant"],
    "filters": ["evaluation", "beginner", "fast-payout", "nodll"],
    "promo": {
      "code": "CHAMP",
      "discount": "50% off"
    },
    "offerLine": "50% OFF",
    "offerSub": "CHAMP takes 50% off every Lucid account: Pro, Flex, Daily and Direct (confirmed at checkout Nov 30, 2026)",
    "summary": "Lucid runs four futures account paths, all one-time fees with no monthly billing: Pro (full ladder, 1-day pass, payouts on request with no fixed window), Flex (no funded consistency, scaling plan), Daily (configurable evaluation with daily payouts) and Direct (straight to funded, no evaluation). All pay a 90/10 split. On Pro, Flex and Daily the daily loss limit is chosen at purchase: on is Lucid's default and the cheaper build, and it unlocks on-demand intraday payouts. Activation is free on Pro, Flex and Daily. Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout check; resets aren't coupon-discounted. Platforms: Tradovate, NinjaTrader, TradingView, TradeSea, MotiveWave, Quantower and 6 more (CQG and Rithmic).",
    "highlights": ["50% Off With CHAMP", "1-Day Pro Pass", "Daily Payout Option"],
    "bestFor": ["Fast Pass", "Daily Payouts", "Path Flexibility"],
    "stats": [
      ["CHAMP Discount", "50% Off"],
      ["Paths", "4 · Pro / Flex / Daily / Direct"],
      ["Fast Pass", "1-day on Pro"]
    ],
    "boxPreviews": {
      "deal": "CHAMP = 50% off every Lucid account (confirmed at checkout Nov 30, 2026)",
      "programs": "PRO, FLEX, DAILY, DIRECT",
      "rules": "EOD drawdown (Daily: EOD or Intraday) · DLL on by default on Pro/Flex/Daily · Direct skips the eval",
      "payouts": "Pro on request (no fixed window) · Daily daily payouts · Flex after 5 profit days · Direct on request (20% consistency)"
    },
    "boxMore": {
      "deal": "Use code CHAMP at checkout: it took 50% off every Lucid account (Pro, Flex, Daily and Direct) at our Nov 30, 2026 checkout check (Lucid shows no public price preview, so the figure can't be re-checked without an account). Lucid raised its Pro, Flex and Daily prices on Dec 15-16, 2026. Its list prices with the DLL on (its default), read Dec 29, 2026: Pro $117.43 / $181.43 / $280.16 / $375.96, Flex $77.43 / $128.43 / $221.46 / $332.69, Direct $329 / $515 / $700 / $836 (25K-150K); Daily is priced by the options you pick, from $74.86 / $99.71 / $162.74 / $235.87. Every Lucid account is a one-time fee. Resets aren't coupon-discounted. Check the total at checkout.",
      "programs": "LUCID PRO\nProfit Target: $1,250 / $3,000 / $6,000 / $9,000 (25K-150K)\nMax Loss (EOD): $1,000 / $2,000 / $3,000 / $4,500\nDLL: $600 / $1,200 / $1,800 / $2,700 when on (Lucid's default; off costs more)\n\nLUCID FLEX\nSame targets/drawdowns as Pro · 40% eval consistency (50% add-on), none funded · scaling plan\n\nLUCID DAILY\nSame targets/drawdowns · configurable eval (EOD or Intraday drawdown, EOD or Intraday funded, DLL on/off, 30%, 40% or 50% consistency) · daily payouts when funded\n\nLUCID DIRECT (straight to funded)\nMax Loss (EOD): $1,000 / $2,000 / $3,500 / $5,000 · DLL: None / $1,200 / $2,100 / $3,000 · Consistency 20% · counts toward the 5-funded household limit",
      "rules": "PRO: no eval consistency · pass in 1 day · 40% funded consistency · Activation FREE · LucidScale DLL 60% of peak EOD above initial trail (funded)\nFLEX: 40% eval consistency (50% add-on) · no funded consistency · scaling plan · MLL locks at start + $100 once you request a payout · Activation FREE\nDAILY: 40% eval consistency (30% option with EOD eval and EOD funded; 50% add-on) · no funded consistency · fixed DLL if on · red-folder news is a hard breach · Activation FREE\nDIRECT: Consistency 20% · straight to funded · no fixed payout window\nALL: max 5 funded accounts per household across every Lucid type · no more than 10 accounts in total, evaluations included · hedging, microscalping and HFT are prohibited",
      "payouts": "PRO: no fixed payout window · per-cycle profit goal $250 / $500 / $750 / $1,000 · 40% consistency · a $500 request needs a balance of $26,600 / $52,600 / $103,600 / $155,100 · 5 payouts to live\nFLEX: after 5 profit days of $100 / $150 / $200 / $250 · 50% of profit up to $1,000 / $2,000 / $2,500 / $3,000 · no buffer · 5 payouts to live\nDAILY: daily payout requests (several per session with the DLL on) · positive net profit since the last payout · no per-payout cap above the buffer\nDIRECT: no fixed window · profit goal + 20% consistency · 90/10 split\nDLL on: on-demand intraday payouts (6:00 PM-3:45 PM ET)"
    },
    "programs": [
      "Lucid Pro — full 25K-150K ladder, 1-day pass, payouts on request (no fixed window)",
      "Lucid Flex — DLL on by default, no funded consistency, scaling plan",
      "Lucid Daily — configurable eval (EOD/Intraday drawdown, DLL on/off, 30/40/50% consistency), daily payouts",
      "Lucid Direct — straight to funded, no evaluation"
    ],
    "rules": [
      "Pricing (one-time, Lucid's list with the DLL on, Dec 29, 2026, after its Dec 15-16 price rise · code CHAMP took 50% off at our Nov 30, 2026 checkout): Pro $117.43 / $181.43 / $280.16 / $375.96, Flex $77.43 / $128.43 / $221.46 / $332.69, Direct $329 / $515 / $700 / $836 (25K-150K). Daily from $74.86 / $99.71 / $162.74 / $235.87 (Intraday eval and funded); Lucid's default Daily build (EOD eval, Intraday funded) is $90.29 / $129.14 / $208.86 / $297.44. Turning the DLL off or adding the 50% consistency option costs more.",
      "Drawdown: end-of-day (EOD) on Pro, Flex and Direct; Daily lets you pick EOD or Intraday in the eval and, with an EOD eval, EOD or Intraday once funded (Intraday is the default)",
      "Daily loss limit: on by default on Pro, Flex and Daily ($600 / $1,200 / $1,800 / $2,700); on is the cheaper build and unlocks on-demand payouts, off costs more. Pro funded accounts and Direct 50K+ add the LucidScale DLL above the initial trail (60% of peak EOD balance); Daily keeps its fixed DLL; Lucid's own pages conflict on Flex",
      "Max size: 2 / 4 / 6 / 10 minis (20 / 40 / 60 / 100 micros) by account size across all paths",
      "Reset fees (not coupon-discounted; Dec 29, 2026): Pro $82 / $127 / $196 / $263 ($96 / $157 / $232 / $309 with the DLL off) · Flex $54 / $89 / $155 / $232 (DLL on, 40%) · Daily from $52 / $69 / $113 / $165 (Intraday build; EOD build $63 / $90 / $146 / $208) · builds with add-ons reset higher · Direct straight to funded",
      "News: LucidDaily PROHIBITS trading red-folder news (hard breach); Pro, Flex and Direct permit trading around news (trader assumes slippage), but a news violation blocks on-demand payouts for 30 days; Pro, Flex and Direct positions must be flat by 4:45 PM EST",
      "Prohibited: hedging (the account is reset to the prior day's balance and loses on-demand payouts), microscalping (over 50% of profit from trades held 5 seconds or less) and HFT; accounts with no $1 of net P&L in 30 days are deleted"
    ],
    "payouts": [
      "Pro: no fixed payout window — per-cycle profit goal $250 / $500 / $750 / $1,000, 40% consistency, balance above the buffer (initial MLL + $100); a first $500 request needs $26,600 / $52,600 / $103,600 / $155,100; $500 minimum; 5 payouts to live",
      "Flex: 5 profit days of $100 / $150 / $200 / $250 per cycle, $500 minimum, 50% of profit up to $1,000 / $2,000 / $2,500 / $3,000, no buffer, scaling plan; the MLL locks at start + $100 once you request; 5 payouts to live",
      "Daily: daily payout requests (several per session with the DLL on) once there is profit above the buffer and positive net profit since the last payout; no per-payout cap; $500 minimum; on a move to live, sim profit above the buffer is paid up to $15,000 in total",
      "Direct: no fixed payout window — profit goal + 20% consistency, $500 minimum; counts toward the 5-funded household limit",
      "Methods (Lucid's payout methods article, updated Dec 18, 2026): Plaid (instant, US), WorkMarket by ADP (US and international, bank or PayPal) and Echlon instant bank transfers for international traders (staged rollout); crypto is no longer listed; funds go out within 2 business days of approval"
    ],
    "platforms": [
      "Tradovate · NinjaTrader · TradingView (CQG)",
      "TradeSea · MotiveWave · Quantower · Sierra Chart · Jigsaw · Bookmap · ATAS · R|Trader Pro · MultiCharts (Rithmic)"
    ],
    "warning": "Prices shown are Lucid's list prices with the DLL on (Dec 29, 2026; Lucid raised Pro, Flex and Daily prices on Dec 15-16). Code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout; the with-CHAMP prices are our 50% arithmetic on the new list prices, so check the total at checkout. Resets aren't coupon-discounted. Lucid Black is discontinued (legacy accounts only).",
    "plansDetailed": [
      {
        "name": "Lucid Pro",
        "featured": true,
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Price (w/ CHAMP)", "$58.72 / $90.72 / $140.08 / $187.98"],
          ["One-Time Price (list)", "$117.43 / $181.43 / $280.16 / $375.96 (DLL on) · $138.43 / $224.43 / $331.66 / $441.87 (DLL off)"],
          ["CHAMP Price Basis", "50% off the DLL-on list price: CHAMP took 50% off every Lucid account at our checkout on Nov 30, 2026; the prices are our arithmetic on Lucid's Dec 2026 list prices"],
          ["Profit Target", "$1,250 / $3,000 / $6,000 / $9,000"],
          ["Max Loss Limit (EOD)", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Daily Loss Limit", "$600 / $1,200 / $1,800 / $2,700 (on by default; switch it off at purchase for a higher price)"],
          ["Consistency", "40% (funded)"],
          ["Max Size", "2 / 4 / 6 / 10 minis (20 / 40 / 60 / 100 micros)"],
          ["Funded: DLL Below Initial Trail", "$600 / $1,200 / $1,800 / $2,700 (if the DLL is on)"],
          ["Funded: LucidScale DLL Above Trail", "60% of Peak EOD Balance"],
          ["Payout Profit Target (Funded)", "$250 / $500 / $750 / $1,000"],
          ["Days to Payout", "No fixed window (40% consistency ⇒ 3+ profit days)"],
          ["Balance for a $500 Payout", "$26,600 / $52,600 / $103,600 / $155,100"],
          ["On-Demand Payouts", "Tied to the DLL (Lucid's card switches both together): with the DLL on, intraday requests 6:00 PM-3:45 PM ET (trading pauses after a request)"],
          ["Payouts to Live", "5"],
          ["Activation Fee", "FREE"],
          ["Reset Fee", "$82 / $127 / $196 / $263 (DLL on; not coupon-discounted)"],
          ["Platforms", "Tradovate · NinjaTrader · TradingView · TradeSea · MotiveWave · Quantower +6 (CQG & Rithmic)"],
          ["Promo Code", "CHAMP (50% off)"]
        ]
      },
      {
        "name": "Lucid Flex",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Price (w/ CHAMP)", "$38.72 / $64.22 / $110.73 / $166.35"],
          ["One-Time Price (list)", "$77.43 / $128.43 / $221.46 / $332.69 (DLL on, 40%) · up to $112.43 / $199.43 / $317.24 / $434.66 (DLL off, 50% add-on)"],
          ["CHAMP Price Basis", "50% off the default build's list price (DLL on, 40% consistency)"],
          ["Profit Target", "$1,250 / $3,000 / $6,000 / $9,000"],
          ["Max Loss Limit (EOD)", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Daily Loss Limit", "$600 / $1,200 / $1,800 / $2,700 (on by default; off costs more)"],
          ["Consistency (Eval)", "40% (50% with paid add-on)"],
          ["Consistency (Funded)", "None"],
          ["Max Size", "2 / 4 / 6 / 10 minis (20 / 40 / 60 / 100 micros)"],
          ["Funded: Min Days of Profit", "5 of $100 / $150 / $200 / $250"],
          ["Days to Payout", "5 profit days (no fixed window)"],
          ["Scaling Plan", "Yes"],
          ["Payouts to Live", "5"],
          ["Activation Fee", "FREE"],
          ["Reset Fee", "$54 / $89 / $155 / $232 (DLL on, 40%; not coupon-discounted)"],
          ["Platforms", "Tradovate · NinjaTrader · TradingView · TradeSea · MotiveWave · Quantower +6 (CQG & Rithmic)"],
          ["Promo Code", "CHAMP (50% off)"]
        ]
      },
      {
        "name": "Lucid Daily",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Price (w/ CHAMP)", "From $37.43 / $49.86 / $81.37 / $117.94"],
          ["One-Time Price (list)", "From $74.86 / $99.71 / $162.74 / $235.87 (Intraday eval and funded, DLL on, 40%) · default build $90.29 / $129.14 / $208.86 / $297.44 (EOD eval, Intraday funded) · up to $233.29 / $343.14 / $517.86 / $723.86 (EOD eval and funded, DLL off)"],
          ["CHAMP Price Basis", "50% off the cheapest build's list price"],
          ["Profit Target", "$1,250 / $3,000 / $6,000 / $9,000"],
          ["Max Loss Limit", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Drawdown (Eval)", "Choose EOD or Intraday"],
          ["Daily Loss Limit", "Optional (on by default; off costs more)"],
          ["Consistency (Eval)", "40% standard · 30% option (EOD eval and EOD funded only; cheaper) · 50% add-on (not with EOD funded)"],
          ["Consistency (Funded)", "None"],
          ["Max Size", "2 / 4 / 6 / 10 minis (20 / 40 / 60 / 100 micros)"],
          ["Funded: Drawdown Type", "Intraday by default · EOD if you pick it with an EOD eval (higher price)"],
          ["Funded: DLL", "$600 / $1,200 / $1,800 / $2,700 (fixed, only if the DLL is on)"],
          ["Payouts", "Daily (several per session with the DLL on) · needs positive net profit since the last payout"],
          ["Reset Fee", "From $52 / $69 / $113 / $165 (cheapest build)"],
          ["Activation Fee", "FREE"],
          ["Platforms", "Tradovate · NinjaTrader · TradingView · TradeSea · MotiveWave · Quantower +6 (CQG & Rithmic)"],
          ["Promo Code", "CHAMP (50% off)"]
        ]
      },
      {
        "name": "Lucid Direct",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Price (w/ CHAMP)", "$164.50 / $257.50 / $350 / $418"],
          ["One-Time Price (list)", "$329 / $515 / $700 / $836"],
          ["CHAMP Price Basis", "50% off list"],
          ["Structure", "Straight to funded — no evaluation"],
          ["Max Loss Limit (EOD)", "$1,000 / $2,000 / $3,500 / $5,000"],
          ["DLL Below Initial Trail", "None / $1,200 / $2,100 / $3,000"],
          ["LucidScale DLL Above Trail", "None (25K) / 60% of Peak EOD Balance"],
          ["Consistency", "20%"],
          ["Max Size", "2 / 4 / 6 / 10 minis (20 / 40 / 60 / 100 micros)"],
          ["Min Days to Payout", "No fixed minimum (20% consistency ⇒ 5+ profit days)"],
          ["Payout Profit Goal", "$1,500 / $3,000 / $6,000 / $9,000 (1st) → $1,250 / $2,500 / $3,500 / $4,500 (2nd+)"],
          ["On-Demand Payouts", "50K+ only (25K uses the end-of-day schedule)"],
          ["Max Accounts", "5 funded per household (shared across all Lucid types)"],
          ["Activation Fee", "Included in one-time payment"],
          ["Reset Fee", "None (straight to funded)"],
          ["Platforms", "Tradovate · NinjaTrader · TradingView · TradeSea · MotiveWave · Quantower +6 (CQG & Rithmic)"],
          ["Promo Code", "CHAMP (50% off)"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "LUCID PRO",
        "featured": true,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,250 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "$600 · $1,200 · $1,800 · $2,700 (on by default; off costs more)",
          "Min. Trading Days": "1-day pass · no fixed payout window",
          "Consistency Rule": "None eval · 40% funded",
          "Payout Split": "90% Trader / 10% Lucid",
          "Payout Frequency": "On request once eligible (3+ profit days in practice; on demand with the DLL on)",
          "Max Payout": "Capped in sim-funded: $1,000·$2,000·$2,500·$3,000 (1st) → $1,500·$2,500·$3,000·$3,500 (2nd+)",
          "Activation Fee": "FREE · one-time $117.43 · $181.43 · $280.16 · $375.96 list (DLL on)",
          "Reset Fee": "$82 · $127 · $196 · $263",
          "Platforms": "Tradovate · NinjaTrader · TradingView · TradeSea · MotiveWave · Quantower +6 (CQG & Rithmic)",
          "Promo Code": "CHAMP (50% off)",
          "Notes": "LucidScale DLL 60% of peak EOD above trail · buffer = initial MLL + $100 · $500 min (a $500 request needs $26,600 · $52,600 · $103,600 · $155,100) · 5 payouts to live · accounts bought/reset before 11/28/2025 keep 100% of first $10K + 35% consistency · w/ CHAMP $58.72 · $90.72 · $140.08 · $187.98 (our 50% arithmetic)"
        }
      },
      {
        "name": "LUCID FLEX",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,250 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "$600 · $1,200 · $1,800 · $2,700 (on by default; off costs more)",
          "Min. Trading Days": "5 profit days · 5 to payout",
          "Consistency Rule": "40% eval (50% add-on) · none funded",
          "Payout Split": "90% Trader / 10% Lucid",
          "Payout Frequency": "After 5 profit days (no fixed window)",
          "Max Payout": "50% of cycle, capped $1,000·$2,000·$2,500·$3,000 · min $500 · no buffer",
          "Activation Fee": "FREE · one-time $77.43 · $128.43 · $221.46 · $332.69 list (DLL on, 40%)",
          "Reset Fee": "$54 · $89 · $155 · $232",
          "Platforms": "Tradovate · NinjaTrader · TradingView · TradeSea · MotiveWave · Quantower +6 (CQG & Rithmic)",
          "Promo Code": "CHAMP (50% off)",
          "Notes": "Scaling plan · min days of profit 5 of $100/$150/$200/$250 · MLL locks at start + $100 once you request · 5 payouts to live · w/ CHAMP $38.72 · $64.22 · $110.73 · $166.35 (our 50% arithmetic)"
        }
      },
      {
        "name": "LUCID DAILY",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,250 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD or Intraday eval · Intraday funded (EOD option)",
          "Daily Loss Limit": "$600 · $1,200 · $1,800 · $2,700 if on (default; fixed, same in funded)",
          "Min. Trading Days": "No fixed minimum (40% consistency ⇒ 3+ days; Lucid markets 2-4)",
          "Consistency Rule": "40% eval (30% or 50% options) · none funded",
          "Payout Split": "90% Trader / 10% Lucid",
          "Payout Frequency": "Daily",
          "Max Payout": "No per-payout cap above buffer · $500 min · max daily sim profit $6K·$8K·$10K·$12K (then in line for live)",
          "Activation Fee": "FREE · one-time from $74.86 · $99.71 · $162.74 · $235.87 list",
          "Reset Fee": "From $52 · $69 · $113 · $165",
          "Platforms": "Tradovate · NinjaTrader · TradingView · TradeSea · MotiveWave · Quantower +6 (CQG & Rithmic)",
          "Promo Code": "CHAMP (50% off)",
          "Notes": "Configurable eval (EOD/Intraday drawdown, DLL on/off, 30/40/50% consistency) · red-folder news is a hard breach · on a move to live, sim profit above the buffer is paid up to $15,000 in total · w/ CHAMP from $37.43 · $49.86 · $81.37 · $117.94 (our 50% arithmetic)"
        }
      },
      {
        "name": "LUCID DIRECT",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "Straight to funded",
          "Max Drawdown": "$1,000 · $2,000 · $3,500 · $5,000",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "None · $1,200 · $2,100 · $3,000",
          "Min. Trading Days": "No fixed min (20% consistency ⇒ 5+ profit days)",
          "Consistency Rule": "20%",
          "Payout Split": "90% Trader / 10% Lucid",
          "Payout Frequency": "On request once eligible (5+ profit days in practice)",
          "Max Payout": "Capped: $1,000·$2,000·$2,500·$3,000 (payouts 1-3) → $1,000·$2,500·$3,000·$3,500 (4-5)",
          "Activation Fee": "Included · one-time $329 · $515 · $700 · $836 list",
          "Reset Fee": "N/A (straight to funded)",
          "Platforms": "Tradovate · NinjaTrader · TradingView · TradeSea · MotiveWave · Quantower +6 (CQG & Rithmic)",
          "Promo Code": "CHAMP (50% off)",
          "Notes": "Straight to funded (no eval) · payout profit goal $1,500·$3,000·$6,000·$9,000 (1st) then $1,250·$2,500·$3,500·$4,500 · $500 min · LucidScale DLL 60% peak EOD above trail (50K+) · on-demand payouts on 50K+ · counts toward the 5-funded household limit · w/ CHAMP $164.50 · $257.50 · $350 · $418"
        }
      }
    ],
    "note": "Lucid Trading offers four futures paths, each a one-time fee: Pro (1-day pass, payouts on request with no fixed window), Flex (scaling plan, no funded consistency), Daily (configurable evaluation with daily payouts) and Direct (straight to funded, no eval). On Pro, Flex and Daily the daily loss limit is chosen at purchase: on is Lucid's default and the cheaper build, and it unlocks on-demand intraday payouts; off costs more. Daily's evaluation drawdown can be EOD or Intraday and its funded drawdown Intraday or (with an EOD evaluation) EOD; its consistency rule can be 30%, 40% or 50%. Limits: up to 5 funded accounts per household (all Lucid funded types combined) and no more than 10 accounts in total across evaluations and funded accounts; trade copiers are permitted. All pay 90/10; Pro funded accounts and Direct 50K+ add the LucidScale DLL above the initial trail (60% of peak EOD balance). After 5 payouts (or Daily's max daily profit) you enter Lucid's live review pool, and Lucid offers a cashout instead of going live (50% of the live starting balance at 90/10). Lucid Black is discontinued (legacy accounts only). LucidMaxx is an invite-only program that invited traders can buy. Prices are Lucid's list prices from its site on Dec 29, 2026 (Pro, Flex and Daily went up on Dec 15-16); code CHAMP took 50% off every Lucid account at our Nov 30, 2026 checkout, and resets aren't coupon-discounted."
  },
  "alpha-futures": {
    "slug": "alpha-futures",
    "lastAudited": "2026-12-29",
    "country": "GB",
    "maxAllocation": "$150K",
    "platformsList": ["AlphaTrader","TradingView","WealthCharts","Quantower","DeepChart"],
    "payoutTotal": "$120M",
    "payoutCount": "—",
    "payoutAvg": "$3,300",
    "payoutLargest": "$28K",
    "payoutMedianTime": "≤5 business days",
    "name": "Alpha Futures",
    "initials": "AF",
    "logo": "/logos/alpha.png",
    "logoText": "AF",
    "affiliateUrl": "https://app.alpha-futures.com/signup/CHAMP/",
    "type": "Zero · Standard · Advanced · Direct · OPS",
    "tagline": "Zero · Standard · Advanced · Direct · 40–50% off with CHAMP",
    "badge": "new",
    "featured": false,
    "live": true,
    "tags": ["discount", "evaluation"],
    "filters": ["evaluation", "highest-discount"],
    "promo": {
      "code": "CHAMP",
      "discount": "40–50% off"
    },
    "offerLine": "UP TO 50% OFF",
    "offerSub": "Code CHAMP takes 50% off Standard, Advanced, Direct and OPS 003 and 40% off Zero and OPS 002, per Alpha's own checkout price quote on Dec 29, 2026. Add-ons are never discounted.",
    "summary": "Alpha Futures runs four core paths plus limited OPS releases. Zero is the cheap one-day eval pass (flat 90% split, $0 activation, monthly $89 / $169 / $279 list, with an optional add-on that removes its Daily Loss Guard). Standard (50K-150K) went up to $149 / $249 / $349 a month on Dec 18-19, 2026, so a 50K Standard now lists below a 50K Zero; an optional add-on removes its qualified consistency rule. Advanced is the premium eval: 90% from day one, no daily loss limit ever, no news restrictions and $15,000 per-request withdrawals (monthly $209 / $349 / $489). Direct is a one-time, straight-to-funded option (25K-150K, $349-$859) with a 20% consistency rule. Two limited OPS plans were open on Dec 29, 2026: OPS 003 Static (5K-15K, static drawdown, no consistency rule) and OPS 002 Alpha Daily (50K, daily payouts). All pay 90%, and Alpha says approved payouts are paid within five business days. Code CHAMP takes 50% off Standard, Advanced, Direct and OPS 003 and 40% off Zero and OPS 002 (Alpha's own checkout price quote, Dec 29, 2026); add-ons are never discounted. UK-based; runs on AlphaTrader, TradingView, WealthCharts, Quantower and DeepChart.",
    "highlights": ["40–50% Off With CHAMP", "Zero One-Day Pass", "Advanced 90% + No DLL"],
    "bestFor": ["One-Day Pass (Zero)", "Instant Funding (Direct)", "No DLL (Advanced)"],
    "stats": [
      ["CHAMP Discount", "40–50% Off"],
      ["Plans", "Zero · Standard · Advanced · Direct · OPS"],
      ["Top Split", "90%"]
    ],
    "boxPreviews": {
      "deal": "Code CHAMP = 50% off Standard, Advanced, Direct and OPS 003 · 40% off Zero and OPS 002 (Alpha's checkout quote, Dec 29, 2026)",
      "programs": "Zero (1-day pass) · Standard (value) · Advanced (premium, no DLL) · Direct (one-time, straight to funded) · limited OPS 003 Static and OPS 002 Daily",
      "rules": "Zero/Standard/Advanced are monthly evals · Direct is one-time straight-to-funded · Advanced has no DLL and no news restrictions",
      "payouts": "90% split on every plan · withdraw 50% of profits up to 4x/month · Advanced allows $15,000 per request · OPS 002 pays daily"
    },
    "boxMore": {
      "deal": "Code CHAMP takes 50% off Standard, Advanced, Direct and OPS 003 and 40% off Zero and OPS 002, per Alpha's own checkout price quote on Dec 29, 2026 (its checkout reads \"CHAMP applied\"). Add-ons are never discounted, and whether CHAMP also covers monthly rebills and resets isn't confirmed. On Zero, Standard, Advanced and Direct, Alpha's own December promotion takes the same percentages through Dec 31, 2026, so CHAMP matches it there (on OPS 002 Alpha's own offer took 30% on Dec 29, 2026, less than CHAMP's 40%), and the rates may change after that. Always confirm the checkout total. List pricing:\\n\\nZERO: $89 / $169 / $279 a month (25K-100K; No-DLL add-on +$30 / +$50 / +$70)\\nSTANDARD: $149 / $249 / $349 a month (50K-150K; no-consistency add-on +$70 / +$90 / +$110 a month)\\nADVANCED: $209 / $349 / $489 a month (50K-150K)\\nDIRECT (one-time): $349 / $519 / $689 / $859 (25K-150K)\\nOPS 003 STATIC (one-time, limited): $70 / $110 / $190 (5K-15K)\\nOPS 002 ALPHA DAILY (one-time, limited): $329 (50K)\\n\\nZero and Standard carry no activation fee. Always verify current checkout pricing.",
      "programs": "ALPHA ZERO — 25K/50K/100K · one-day eval pass · flat 90% split · $0 activation · monthly $89 / $169 / $279 · optional add-on removes the Daily Loss Guard\\nALPHA STANDARD — 50K/100K/150K · monthly $149 / $249 / $349 (from Dec 18-19, 2026) · $0 activation · optional add-on removes the qualified consistency rule\\nALPHA ADVANCED — 50K/100K/150K · 90% from day 1 · no DLL ever · no news restrictions · monthly $209 / $349 / $489\\nALPHA DIRECT — 25K/50K/100K/150K · one-time $349 / $519 / $689 / $859 · straight to funded · 20% consistency\\nOPS 003 STATIC (limited, open Dec 29, 2026) — 5K/10K/15K · one-time $70 / $110 / $190 · static drawdown · no DLL, no consistency rule, no news rule\\nOPS 002 ALPHA DAILY (limited, open Dec 29, 2026) — 50K · one-time $329 · daily payouts above a $1,850 buffer",
      "rules": "ZERO: 1 minimum eval day (one-day pass) · 5 qualified days to first payout · no eval consistency · 40% qualified consistency · Daily Loss Guard $500 / $1,000 / $2,000 unless you buy the No-DLL add-on · eval reset $79 / $149 / $249 · qualified reset $399 / $499 / $799\\nSTANDARD: 2 eval days · 5 qualified days · 50% eval / 40% qualified consistency (none with the add-on) · DLL none eval, $1,000 / $2,000 / $3,000 qualified · eval reset $129 / $219 / $299 (Alpha's help center lists $209 on 100K) · qualified reset $599 / $799 / $999\\nADVANCED: 3 eval days · 5 qualified days · 40% eval consistency · none qualified · no DLL either stage · no news restrictions · no scaling (full contracts day 1)\\nDIRECT: straight to funded (no eval) · 20% consistency · DLL $500 / $1,000 / $2,000 / $3,000 · no scaling\\nOPS 003 STATIC: static $200 / $400 / $600 MLL in eval and qualified · no DLL · no consistency rule · no reset · 5 / 10 / 15 micros\\nOPS 002 ALPHA DAILY: $4,000 target · $1,750 EOD MLL · no DLL · 3 eval days, 1 qualified · 40% eval consistency, none qualified\\nALL: the DLL is a soft lock until the next session · the MLL stops trailing at the starting balance (OPS 003's floor is static) · trades closed by 4:20 PM ET",
      "payouts": "ZERO: 90% flat · withdraw up to 50% of profits, up to 4x/month · payout cap $1,000 / $1,500 / $2,500 (25K-100K) · $200 min · 5 winning days of $200+ before each request\\nSTANDARD: payout cap $3,000 / $4,000 / $5,000 (50K-150K) · $500 min · up to 4x/month\\nADVANCED: 90% from day 1 · request every 5 winning trading days of $200+ · withdraw up to $15,000 per request ($1,000 min), up to 4x/month\\nDIRECT: payout cap $1,000 / $2,000 / $2,500 / $3,000 (25K-150K) · $500 min · no winning-day rule — withdrawal profit target + 20% consistency\\nOPS 003 STATIC: every 5 winning days of $100+ · up to 50% of profit · $200 min · max $2,000 / $2,500 / $3,000\\nOPS 002 ALPHA DAILY: daily requests above a $1,850 buffer with $500 net profit between requests · $500 min · $15,000 max\\nAlpha says approved requests are paid within five business days\\nMax qualified accounts: Zero 5 · Standard 5 (3 if bought before Jul 27, 2026) · Direct 5 · Advanced 3 (holding any active Advanced caps you at 3) · OPS 003 5 · OPS 002 3 · 5 in total per Alpha's T&C · one individual per household"
    },
    "programs": [
      "Alpha Zero — 25K-100K · one-day eval pass · flat 90% split · $0 activation · monthly $89 / $169 / $279 · optional No-DLL add-on",
      "Alpha Standard — 50K-150K · monthly $149 / $249 / $349 (from Dec 18-19, 2026) · $0 activation · optional no-consistency add-on for the qualified stage",
      "Alpha Advanced — 50K-150K · 90% from day 1 · no DLL · no news restrictions · monthly $209 / $349 / $489",
      "Alpha Direct — 25K-150K · one-time $349 / $519 / $689 / $859 · straight to funded · 20% consistency",
      "OPS 003 Static — limited release (open Dec 29, 2026) · 5K-15K · one-time $70 / $110 / $190 · static drawdown · no DLL or consistency rule",
      "OPS 002 Alpha Daily — limited release (open Dec 29, 2026) · 50K · one-time $329 · daily payouts once qualified"
    ],
    "rules": [
      "Code CHAMP takes 50% off Standard, Advanced, Direct and OPS 003 and 40% off Zero and OPS 002 (Alpha's own checkout price quote, Dec 29, 2026); add-ons are never discounted",
      "Zero: 1 minimum eval day (one-day pass possible), no eval consistency, $0 activation, flat 90% split; qualified scaling on 50K and 100K; an optional No-DLL add-on (+$30 / +$50 / +$70, new purchases) removes the Daily Loss Guard on the eval and the qualified account",
      "Standard: $149 / $249 / $349 a month from Dec 18-19, 2026 (eval resets $129 / $219 / $299), 2 eval days, 50% eval / 40% qualified consistency (an optional add-on of +$70 / +$90 / +$110 a month removes the qualified rule), DLL $1,000 / $2,000 / $3,000 in the funded stage, qualified scaling, $0 activation",
      "Advanced: no DLL on eval or qualified, no qualified consistency, no news restrictions, no scaling (full contracts day 1)",
      "Direct: one-time payment, straight to funded, 20% consistency, no scaling; Alpha's terms and checkout data list 5 minimum trading days, while its help center and product page don't state one",
      "OPS 003 Static and OPS 002 Alpha Daily are limited Alpha OPS releases, open on Dec 29, 2026 (OPS 001 is sold out)",
      "Daily Loss Guard: a soft lock (positions flattened and the account locked until 6 PM ET), not a breach; the MLL trails the end-of-day high and stops at the starting balance (OPS 003 Static uses a fixed floor instead)",
      "All trades must be closed before 4:20 PM ET; banned: AI, bots and full automation, HFT over 100 trades a day, tick scalping, hedging, 'all or nothing' max-leverage trading that uses the DLL as a stop, order-book spamming, account rolling or stacking, multiple limit orders at the same price, exploiting fills in gapped or illiquid markets, group trading (including shared devices) and VPNs; trade at least once every 10 trading days",
      "News: trades inside the 4-minute window around red-folder events have their profit voided and that payout denied; repeat violations breach the account",
      "Max qualified accounts: Zero 5, Standard 5 (3 if bought before Jul 27, 2026), Direct 5, Advanced 3 — any active Advanced qualified account caps you at 3; OPS 003 5, OPS 002 3; Alpha's T&C caps every user at 5 in total, and its pages conflict on the details; one individual per household",
      "Withdrawals (Zero/Standard/Advanced): up to 50% of profits, up to 4x per month, after every 5 winning days of $200+; Direct uses withdrawal profit targets + 20% consistency instead"
    ],
    "payouts": [
      "Zero: 90% flat · payout cap $1,000 / $1,500 / $2,500 (25K-100K) · $200 min · up to 4x/month",
      "Standard: payout cap $3,000 / $4,000 / $5,000 (50K-150K) · $500 min · up to 4x/month",
      "Advanced: 90% from day 1 · withdraw up to $15,000 per request ($1,000 min) · every 5 winning days of $200+",
      "Direct: payout cap $1,000 / $2,000 / $2,500 / $3,000 (25K-150K) · $500 min · withdrawal profit target $1,500 / $3,000 / $6,000 / $9,000 (1st) then $1,000 / $2,000 / $4,000 / $6,000 + 20% consistency",
      "OPS 003 Static: every 5 winning days of $100+ · up to 50% of profit · $200 min · max $2,000 / $2,500 / $3,000 per request",
      "OPS 002 Alpha Daily: daily requests above a $1,850 buffer, with $500 net profit between requests · $500 min · $15,000 max · $8,000 of daily sim profit moves you to live automatically",
      "Alpha says approved requests are paid in five business days or less"
    ],
    "platforms": ["AlphaTrader", "TradingView", "WealthCharts", "Quantower", "DeepChart"],
    "warning": "Alpha raised Standard to $149 / $249 / $349 a month on Dec 18-19, 2026 (eval resets $129 / $219 / $299), and OPS 002 Alpha Daily and OPS 003 Static are limited releases that were open on Dec 29, 2026. Pricing shown is list; code CHAMP takes 50% off Standard, Advanced, Direct and OPS 003 and 40% off Zero and OPS 002 at checkout. Always confirm the current checkout price before purchasing.",
    "plansDetailed": [
      {
        "name": "Alpha Zero",
        "featured": true,
        "rules": [
          ["Account Sizes", "25K / 50K / 100K"],
          ["Monthly Price (list)", "$89 / $169 / $279"],
          ["With CHAMP", "40% off at checkout: $53.40 / $101.40 / $167.40 for the first charge (Alpha's checkout quote, Dec 29, 2026)"],
          ["Activation Fee", "$0 (all sizes)"],
          ["Profit Target", "$1,500 / $3,000 / $6,000"],
          ["Max Drawdown (MLL)", "$1,000 / $2,000 / $3,000"],
          ["Daily Loss Guard (DLL)", "$500 / $1,000 / $2,000 (soft: locks the account until the next session)"],
          ["No-DLL Add-on", "+$30 / +$50 / +$70: removes the Daily Loss Guard on the eval and the qualified account (new Zero purchases; codes don't discount it, and the same amount is added to the eval reset)"],
          ["Min Trading Days (Eval)", "1 (one-day pass possible)"],
          ["Min Trading Days (Qualified)", "5"],
          ["Consistency (Eval)", "None"],
          ["Consistency (Qualified)", "40%"],
          ["Evaluation Reset Fee", "$79 / $149 / $249"],
          ["Qualified Reset Fee", "$399 / $499 / $799 (max 2, only before a first payout request and within 7 days of the breach)"],
          ["Max Position Size", "1 / 3 / 6 minis (10 / 30 / 60 micros)"],
          ["Scaling Plan (Qualified)", "None on 25K · 50K 1 to 3 minis · 100K 2 to 6 minis, rising with profit"],
          ["Profit Split", "90% flat"],
          ["Payout Cap", "$1,000 / $1,500 / $2,500 ($200 min)"],
          ["Withdrawal Cadence", "Up to 50% of profits · up to 4x per month · every 5 winning days of $200+"],
          ["Max Accounts", "5 qualified"],
          ["Platforms", "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart"],
          ["Promo Code", "CHAMP (40% off)"]
        ]
      },
      {
        "name": "Alpha Standard",
        "rules": [
          ["Account Sizes", "50K / 100K / 150K"],
          ["Monthly Price (list)", "$149 / $249 / $349"],
          ["With CHAMP", "50% off at checkout: $74.50 / $124.50 / $174.50 for the first charge (Alpha's checkout quote, Dec 29, 2026; the add-on isn't discounted)"],
          ["No-Consistency Add-on", "+$70 / +$90 / +$110 a month: removes the qualified consistency rule; codes don't discount it, and the same amount is added to the eval reset"],
          ["Activation Fee", "$0 (all sizes)"],
          ["Profit Target", "$3,000 / $6,000 / $9,000"],
          ["Max Drawdown (MLL)", "$2,000 / $3,000 / $4,500"],
          ["Daily Loss Guard (DLL)", "None (Eval) · $1,000 / $2,000 / $3,000 (Qualified, soft lock)"],
          ["Min Trading Days (Eval)", "2"],
          ["Min Trading Days (Qualified)", "5"],
          ["Consistency (Eval)", "50%"],
          ["Consistency (Qualified)", "40% (none with the add-on)"],
          ["Evaluation Reset Fee", "$129 / $219 / $299"],
          ["Evaluation Reset Fee, help center", "Alpha's help center lists a lower 100K reset than its checkout; the checkout figure is shown above"],
          ["Qualified Reset Fee", "$599 / $799 / $999 (max 2, only before a first payout request and within 7 days of the breach)"],
          ["Max Position Size", "5 / 10 / 15 minis"],
          ["Scaling Plan (Qualified)", "50K 2 to 5 minis · 100K 3 to 10 · 150K 3 to 15, rising with profit"],
          ["Profit Split", "90%"],
          ["Payout Cap", "$3,000 / $4,000 / $5,000 ($500 min)"],
          ["Max Accounts", "5 qualified (3 if bought before Jul 27, 2026)"],
          ["Platforms", "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart"],
          ["Promo Code", "CHAMP (50% off)"]
        ]
      },
      {
        "name": "Alpha Advanced",
        "rules": [
          ["Account Sizes", "50K / 100K / 150K"],
          ["Monthly Price (list)", "$209 / $349 / $489"],
          ["With CHAMP", "50% off at checkout: $104.50 / $174.50 / $244.50 for the first charge (Alpha's checkout quote, Dec 29, 2026)"],
          ["Activation Fee", "None"],
          ["Profit Target", "$4,000 / $8,000 / $12,000"],
          ["Max Drawdown (MLL)", "$1,750 / $3,500 / $5,250"],
          ["Daily Loss Guard (DLL)", "None (Eval & Qualified)"],
          ["Min Trading Days (Eval)", "3"],
          ["Min Trading Days (Qualified)", "5"],
          ["Consistency (Eval)", "40%"],
          ["Consistency (Qualified)", "None"],
          ["Reset Fee", "$189 / $319 / $449 (eval) · none in qualified"],
          ["Max Position Size", "5 / 10 / 15 minis"],
          ["Profit Split", "90% from day 1 (not tiered)"],
          ["Withdrawal Limit", "Up to $15,000 per request ($1,000 min)"],
          ["Payout Frequency", "Every 5 winning trading days of $200+ profit"],
          ["Max Accounts", "3 qualified (any active Advanced caps your total at 3)"],
          ["Hold Through News", "Yes — NO restrictions (Eval & Qualified)"],
          ["Scaling Plan", "None — full contract limits from day 1"],
          ["Platforms", "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart"],
          ["Promo Code", "CHAMP (50% off)"]
        ]
      },
      {
        "name": "Alpha Direct (one-time, straight to funded)",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["One-Time Price (list)", "$349 / $519 / $689 / $859"],
          ["With CHAMP", "50% off at checkout: $174.50 / $259.50 / $344.50 / $429.50 (Alpha's checkout quote, Dec 29, 2026)"],
          ["Structure", "Straight to funded — no evaluation"],
          ["Profit Target (1st)", "$1,500 / $3,000 / $6,000 / $9,000"],
          ["Profit Target (subsequent)", "$1,000 / $2,000 / $4,000 / $6,000"],
          ["Max Drawdown (EOD MLL)", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Daily Loss Limit", "$500 / $1,000 / $2,000 / $3,000"],
          ["Consistency", "20%"],
          ["Min Trading Days", "Not stated in Alpha's help center or on its product page; its terms and checkout data list 5"],
          ["Payout Cap", "$1,000 / $2,000 / $2,500 / $3,000 ($500 min)"],
          ["Withdrawal Cadence", "Up to 4x per month once the withdrawal profit target + 20% consistency are met (no winning-day rule)"],
          ["Max Position Size", "2 / 4 / 8 / 10 minis"],
          ["Max Accounts", "5 qualified"],
          ["Profit Split", "90%"],
          ["Scaling Plan", "None"],
          ["Platforms", "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart"],
          ["Promo Code", "CHAMP (50% off)"]
        ]
      },
      {
        "name": "Alpha OPS 003 Static (limited)",
        "rules": [
          ["Account Sizes", "5K / 10K / 15K"],
          ["Status", "Limited Alpha OPS release, open on Dec 29, 2026 (launched Dec 14)"],
          ["One-Time Price (list)", "$70 / $110 / $190"],
          ["With CHAMP", "50% off at checkout: $35 / $55 / $95 (Alpha's checkout quote, Dec 29, 2026)"],
          ["Profit Target", "$400 / $800 / $1,200"],
          ["Max Drawdown (static MLL)", "$200 / $400 / $600 (fixed floor in eval and qualified, no trailing)"],
          ["Daily Loss Guard (DLL)", "None"],
          ["Min Trading Days", "1 (Alpha's plan data)"],
          ["Consistency", "None (eval or qualified)"],
          ["News", "No restrictions"],
          ["Reset Fee", "No reset"],
          ["Max Position Size", "5 / 10 / 15 micros"],
          ["Scaling Plan", "None"],
          ["Profit Split", "90%"],
          ["Payout Cap", "$2,000 / $2,500 / $3,000 ($200 min)"],
          ["Withdrawal Cadence", "Every 5 winning days of $100+ · up to 50% of profit"],
          ["Max Accounts", "5"],
          ["Platforms", "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart"],
          ["Promo Code", "CHAMP (50% off)"]
        ]
      },
      {
        "name": "Alpha OPS 002 Alpha Daily (limited)",
        "rules": [
          ["Account Sizes", "50K"],
          ["Status", "Limited Alpha OPS release, open on Dec 29, 2026 (launched Dec 8)"],
          ["One-Time Price (list)", "$329"],
          ["With CHAMP", "40% off at checkout: $197.40 (Alpha's checkout quote, Dec 29, 2026)"],
          ["Activation Fee", "$0"],
          ["Profit Target", "$4,000"],
          ["Max Drawdown (EOD MLL)", "$1,750 (eval and qualified)"],
          ["Daily Loss Guard (DLL)", "None (Eval & Qualified)"],
          ["Min Trading Days", "3 eval · 1 qualified"],
          ["Consistency", "40% eval · none qualified"],
          ["News", "No restrictions"],
          ["Reset Fee", "$299 (Alpha's help center)"],
          ["Max Position Size", "3 minis (30 micros)"],
          ["Profit Split", "90%"],
          ["Payout Frequency", "Daily, above a $1,850 buffer, with $500 net profit between requests"],
          ["Payout Cap", "$15,000 per request ($500 min)"],
          ["Going Live", "$8,000 of daily sim profit moves you to live automatically"],
          ["Max Accounts", "3"],
          ["Platforms", "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart"],
          ["Promo Code", "CHAMP (40% off)"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "ALPHA ZERO",
        "featured": true,
        "rules": {
          "Account Sizes": "25K · 50K · 100K",
          "Profit Target": "$1,500 · $3,000 · $6,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000",
          "Drawdown Type": "EOD (stops trailing at the starting balance)",
          "Daily Loss Limit": "$500 · $1,000 · $2,000 (soft lock; an optional add-on takes it away)",
          "Min. Trading Days": "1 eval (one-day pass) · 5 qualified",
          "Consistency Rule": "None eval · 40% qualified",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "4x a month (5 winning days)",
          "Max Payout": "$1,000 · $1,500 · $2,500 ($200 min)",
          "Activation Fee": "$0 · monthly $89 / $169 / $279 (list)",
          "Reset Fee": "$79 · $149 · $249 (eval) · $399 · $499 · $799 (qualified)",
          "Platforms": "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart",
          "Promo Code": "CHAMP (40% off)",
          "Notes": "One-day eval pass · qualified scaling on 50K and 100K · optional add-on (+$30 · +$50 · +$70) removes the Daily Loss Guard · list prices shown, CHAMP takes 40% off (Alpha's checkout quote, Dec 29, 2026)"
        }
      },
      {
        "name": "ALPHA STANDARD",
        "featured": false,
        "rules": {
          "Account Sizes": "50K · 100K · 150K",
          "Profit Target": "$3,000 · $6,000 · $9,000",
          "Max Drawdown": "$2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD (stops trailing at the starting balance)",
          "Daily Loss Limit": "None eval · $1,000 · $2,000 · $3,000 qualified (soft lock)",
          "Min. Trading Days": "2 eval · 5 qualified",
          "Consistency Rule": "50% eval · 40% qualified (none with the add-on)",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "4x a month (5 winning days)",
          "Max Payout": "$3,000 · $4,000 · $5,000 ($500 min)",
          "Activation Fee": "$0 · monthly $149 / $249 / $349 (list)",
          "Reset Fee": "$129 · $219 · $299 (eval) · $599 · $799 · $999 (qualified)",
          "Platforms": "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart",
          "Promo Code": "CHAMP (50% off)",
          "Notes": "Optional no-consistency add-on +$70 · +$90 · +$110 a month for the qualified stage (not discounted by codes) · qualified scaling · price rose Dec 18-19, 2026 · CHAMP takes 50% off (Alpha's checkout quote, Dec 29, 2026)"
        }
      },
      {
        "name": "ALPHA ADVANCED",
        "featured": false,
        "rules": {
          "Account Sizes": "50K · 100K · 150K",
          "Profit Target": "$4,000 · $8,000 · $12,000",
          "Max Drawdown": "$1,750 · $3,500 · $5,250",
          "Drawdown Type": "EOD (stops trailing at the starting balance)",
          "Daily Loss Limit": "None (Eval & Qualified)",
          "Min. Trading Days": "3 eval · 5 qualified",
          "Consistency Rule": "40% eval · none qualified",
          "Payout Split": "90% from day 1",
          "Payout Frequency": "4x a month (5 winning days)",
          "Max Payout": "$15,000 per request ($1,000 min)",
          "Activation Fee": "None · monthly $209 / $349 / $489 (list)",
          "Reset Fee": "$189 · $319 · $449 (eval) · none in qualified",
          "Platforms": "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart",
          "Promo Code": "CHAMP (50% off)",
          "Notes": "No DLL, no news restrictions, no scaling · $15K per-request withdrawals · max position 5 / 10 / 15 minis"
        }
      },
      {
        "name": "ALPHA DIRECT",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000 (then $1,000 · $2,000 · $4,000 · $6,000)",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD (stops trailing at the starting balance)",
          "Daily Loss Limit": "$500 · $1,000 · $2,000 · $3,000 (soft lock)",
          "Min. Trading Days": "Straight to funded (no eval)",
          "Consistency Rule": "20%",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "Up to 4x a month (profit target + 20% consistency; no winning-day rule)",
          "Max Payout": "$1,000 · $2,000 · $2,500 · $3,000 ($500 min)",
          "Activation Fee": "None (one-time payment)",
          "Reset Fee": "N/A (one-time)",
          "Platforms": "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart",
          "Promo Code": "CHAMP (50% off)",
          "Notes": "One-time $349 / $519 / $689 / $859 (list) · straight to funded · max position 2 / 4 / 8 / 10 minis · Alpha's terms and checkout data list 5 minimum trading days (its help center doesn't state one)"
        }
      },
      {
        "name": "ALPHA OPS 003 STATIC",
        "featured": false,
        "rules": {
          "Account Sizes": "5K · 10K · 15K",
          "Profit Target": "$400 · $800 · $1,200",
          "Max Drawdown": "$200 · $400 · $600",
          "Drawdown Type": "Static (eval and qualified)",
          "Daily Loss Limit": "None (Eval & Qualified)",
          "Min. Trading Days": "1 (Alpha's plan data)",
          "Consistency Rule": "None (Eval & Qualified)",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "Every 5 winning days of $100+",
          "Max Payout": "$2,000 · $2,500 · $3,000 ($200 min · up to 50% of profit)",
          "Activation Fee": "Not stated · one-time $70 / $110 / $190 (list)",
          "Reset Fee": "No reset",
          "Platforms": "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart",
          "Promo Code": "CHAMP (50% off)",
          "Notes": "Limited Alpha OPS release, open on Dec 29, 2026 · max position 5 / 10 / 15 micros · no news restrictions · no scaling · up to 5 accounts"
        }
      },
      {
        "name": "ALPHA OPS 002 DAILY",
        "featured": false,
        "rules": {
          "Account Sizes": "50K",
          "Profit Target": "$4,000",
          "Max Drawdown": "$1,750",
          "Drawdown Type": "EOD (stops trailing at the starting balance)",
          "Daily Loss Limit": "None (Eval & Qualified)",
          "Min. Trading Days": "3 eval · 1 qualified",
          "Consistency Rule": "40% eval · none qualified",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "Daily (above a $1,850 buffer, $500 net profit between requests)",
          "Max Payout": "$15,000 per request ($500 min)",
          "Activation Fee": "$0 · one-time $329 (list)",
          "Reset Fee": "$299 (eval, Alpha's help center)",
          "Platforms": "AlphaTrader · TradingView · WealthCharts · Quantower · DeepChart",
          "Promo Code": "CHAMP (40% off)",
          "Notes": "Limited Alpha OPS release (OPS 002 Alpha Daily), open on Dec 29, 2026 · max 3 minis (30 micros) · no news restrictions · max 3 accounts · $8,000 of daily sim profit moves you to live automatically"
        }
      }
    ],
    "note": "Alpha Futures runs four core plans: Zero (one-day eval pass, flat 90% split, $0 activation, monthly $89 / $169 / $279 list, with an optional add-on that removes the Daily Loss Guard), Standard (50K-150K, monthly $149 / $249 / $349 since Dec 18-19, 2026, with an optional add-on that removes the qualified consistency rule), Advanced (premium eval: 90% from day 1, no DLL ever, no news restrictions, $15,000 per-request withdrawals, monthly $209-$489) and Direct (one-time straight-to-funded, 25K-150K, $349-$859, 20% consistency). It also sells limited OPS releases: OPS 003 Static (5K / 10K / 15K, one-time $70 / $110 / $190, static drawdown, no DLL or consistency rule) and OPS 002 Alpha Daily (50K, one-time $329, daily payouts), both open on Dec 29, 2026; OPS 001 is sold out. Code CHAMP takes 50% off Standard, Advanced, Direct and OPS 003 and 40% off Zero and OPS 002 (Alpha's own checkout price quote, Dec 29, 2026); add-ons are never discounted. The Daily Loss Guard is a soft lock until the next session, the MLL stops trailing at the starting balance (OPS 003's floor is static) and all trades must be closed before 4:20 PM ET. Max qualified accounts: Zero 5, Standard 5 (3 if bought before Jul 27, 2026), Direct 5, Advanced 3 (an active Advanced account caps you at 3), OPS 003 5, OPS 002 3; Alpha's T&C caps every user at 5 qualified accounts in total; one individual per household; copying your own trades across your own accounts is allowed, and through Alpha's Tradecopia integration an Alpha account can lead or follow your accounts at other prop firms, while group, reverse and automated trading (including AI and bots) are not allowed. Zero, Standard and Advanced withdraw up to 50% of profits, up to 4x per month, after every 5 winning days of $200+; Direct uses withdrawal profit targets plus a 20% consistency rule. Alpha says approved payouts are paid within five business days. Monthly evaluations paid in crypto don't rebill automatically. Alpha restricts several countries (including China, Turkey, the Philippines, Nigeria, Pakistan, Vietnam and Malaysia); the US is not restricted. Pricing shown is list — always verify the current checkout price."
  },
  "apex-trader": {
    "slug": "apex-trader",
    "lastAudited": "2026-12-29",
    "country": "US",
    "maxAllocation": "$300K",
    "platformsList": ["Rithmic","Tradovate","WealthCharts","NinjaTrader"],
    "payoutTotal": "$937M+",
    "payoutCount": "150K+",
    "payoutAvg": "$2,000",
    "payoutLargest": "$58K",
    "payoutMedianTime": "5-11 business days",
    "name": "Apex Trader Funding",
    "initials": "AP",
    "logo": "/logos/apex.png",
    "logoText": "AP",
    "affiliateUrl": "https://apextraderfunding.com/member/aff/go/thetradingchamp",
    "type": "Intraday Trail · EOD Trail",
    "tagline": "Intraday Trail · EOD Trail · 90% off with CHAMP",
    "badge": "popular",
    "featured": false,
    "live": true,
    "tags": ["discount", "fast-payout"],
    "filters": ["evaluation", "fast-payout"],
    "promo": {
      "code": "CHAMP",
      "discount": "90% off"
    },
    "offerLine": "90% OFF",
    "offerSub": "CHAMP takes 90% off Intraday or EOD Trail evaluations (owner-confirmed at checkout Oct 27, 2026). Coupon codes don't cover resets or PA activation fees; a No-Activation-Fee build skips the activation fee.",
    "summary": "Apex runs two evaluation types, and code CHAMP takes 90% off the evaluation (owner-confirmed at checkout Oct 27, 2026). Intraday Trail has a trailing drawdown and no daily loss limit in the evaluation; EOD Trail has an end-of-day drawdown with a daily loss limit. Both pass in a single day, cover 25K-150K and run on Rithmic, Tradovate and WealthCharts, with a NinjaTrader license included (TradingView via Tradovate). Each comes in a Standard build (lowest eval price, plus a one-time activation fee when you pass) or a No-Activation-Fee build. Apex runs frequent site-wide sales, and its prices and activation fees change during them. Funded (PA) accounts keep 100% of payouts and use a tiered daily loss limit. One-time fee, no rebill, eval active 30 days.",
    "highlights": ["90% Off Eval", "1-Day Pass", "Intraday or EOD Trail"],
    "bestFor": ["90% Off Evaluations", "Fast Pass", "Multi-Account Scaling"],
    "stats": [
      ["CHAMP Discount", "90% Off"],
      ["Types", "Intraday / EOD Trail"],
      ["Pass In", "1 Day"]
    ],
    "boxPreviews": {
      "deal": "CHAMP = 90% off the eval (Intraday or EOD Trail)",
      "programs": "Intraday Trail (no eval DLL) · EOD Trail (eval DLL) · tiered DLL once funded",
      "rules": "1 day to pass · 50% funded consistency · one-time fee, no rebill",
      "payouts": "After 5 qualifying days · 100% (no split)"
    },
    "boxMore": {
      "deal": "CHAMP takes 90% off the eval (owner-confirmed at checkout Oct 27, 2026). Coupon codes don't cover resets or PA activation fees (Apex help center). List eval pricing, from Apex's between-sales prices on Dec 26-27, 2026:\\n\\nINTRADAY TRAIL (Standard): $197 / $249 / $990 / $1,490 (25K-150K; $219 / $269 / $990 / $1,490 on Tradovate)\\nINTRADAY TRAIL (No Activation Fee): $690 / $890 / $1,290 / $1,890\\nEOD TRAIL (Standard): $490 / $599 / $1,190 / $2,190\\nEOD TRAIL (No Activation Fee): $890 / $1,090 / $1,590 / $2,590\\n\\nStandard builds add a one-time PA activation fee when you pass: $79 (Intraday) or $99 (EOD) at every size from Dec 21 to 27, 2026. Apex runs frequent site-wide sales, and its eval prices and activation fees change with them (Dec 28-30, 2026: every Standard eval $202.70, activation fees $59-$149 Intraday and $79-$189 EOD). One-time fee, no rebill, eval active for 30 days, no resets. Always verify current checkout pricing.",
      "programs": "INTRADAY TRAIL — trailing drawdown, NO daily loss limit in the evaluation\\nEOD TRAIL — end-of-day drawdown WITH an evaluation daily loss limit ($500 / $1,000 / $1,500 / $2,000)\\nFUNDED (PA) — both types use a tiered, soft daily loss limit\\n\\nEach comes as Standard (lowest eval price, plus a PA activation fee) or No Activation Fee (higher eval, no PA fee).",
      "rules": "Min days to pass = 1\\nEval max contracts: 4 / 6 / 8 / 12 minis (25K-150K) · funded PAs scale up to 2 / 4 / 6 / 10 minis\\nProfit target: $1,500 / $3,000 / $6,000 / $9,000\\nMax drawdown: $1,000 / $2,000 / $3,000 / $4,000\\nEOD eval daily loss limit: $500 / $1,000 / $1,500 / $2,000 (Intraday eval has none)\\nFunded consistency: 50%\\nPA inactivity: 2 trading days of $50+ net profit in every rolling 30 days",
      "payouts": "Payouts: after 5 qualifying days at the minimum daily profit (up to weekly)\\nPayout split: 100% — no split (funded PAs keep 100%)\\nCaps rise over the first 6 payouts · $500 minimum\\nApex says most payouts arrive within 5-11 business days in total"
    },
    "programs": [
      "Intraday Trail — trailing drawdown, no daily loss limit in the evaluation (25K-150K)",
      "EOD Trail — end-of-day drawdown with an evaluation daily loss limit (25K-150K)",
      "$50K Instant Sim Funded — limited-time, skips the evaluation ($1,790 list, one-time, since about Dec 21, 2026)"
    ],
    "rules": [
      "Pricing (list eval, Apex's between-sales prices on Dec 26-27, 2026 · CHAMP takes 90% off the evaluation at checkout): Intraday Standard $197 / $249 / $990 / $1,490 ($219 / $269 / $990 / $1,490 on Tradovate) · Intraday No-Activation $690 / $890 / $1,290 / $1,890 · EOD Standard $490 / $599 / $1,190 / $2,190 · EOD No-Activation $890 / $1,090 / $1,590 / $2,590 (25K-150K); Apex runs frequent site-wide sales and its prices change during them (Dec 28-30, 2026: every Standard evaluation $202.70)",
      "One-time fee, no rebill, evaluation active for 30 days, no resets",
      "Eval max contracts: 4 / 6 / 8 / 12 minis by account size · funded PAs scale from 1 / 2 / 3 / 4 up to 2 / 4 / 6 / 10 minis with the prior close",
      "Daily loss limit: EOD Trail evaluations $500 / $1,000 / $1,500 / $2,000; Intraday Trail evaluations have none; every funded PA (Intraday or EOD) uses a tiered, soft DLL set from the prior close",
      "Banned: automation or algorithms (copying your own trades across your own PAs is allowed), news-only or straddle strategies, hedging, trading without stop losses, using the trailing threshold as a stop and stockpiling discounted evaluations to cycle through; positions must be flat by market close",
      "Standard builds charge a one-time PA activation fee when you pass: $79 (Intraday) or $99 (EOD) at every size from Dec 21 to 27, 2026; during its Dec 28-30 sale it was Intraday $59 / $79 / $109 / $149 and EOD $79 / $139 / $159 / $189; No-Activation builds have none; coupon codes don't cover activation fees or resets",
      "PA activation must be paid within 7 days of passing; a PA needs 2 trading days of $50+ net profit in every rolling 30 days or it is closed"
    ],
    "payouts": [
      "Payouts: after 5 qualifying trading days at the minimum daily profit (Intraday $100 / $200 / $250 / $300, EOD $100 / $250 / $300 / $350), up to weekly",
      "Payout split: 100% — no split (funded PAs keep 100% of the approved amount)",
      "Max payout is capped per request and rises over the first payouts (25K-150K: $1,000 / $1,500 / $2,000 / $2,500 first, up to $1,000 / $3,000 / $4,000 / $5,000 by the 6th); max 6 payouts per PA, min $500",
      "Funded consistency rule: 50%; safety net = drawdown + $100 for the PA's lifetime",
      "Apex's published timeline: reviewed within 2 business days, with most payouts arriving within 5-11 business days in total"
    ],
    "platforms": [
      "Rithmic",
      "Tradovate",
      "WealthCharts",
      "NinjaTrader license included",
      "TradingView compatible"
    ],
    "warning": "Apex runs frequent site-wide sales, and its evaluation prices, No-Activation prices and PA activation fees change during them (during its Dec 28-30, 2026 sale every Standard evaluation was $202.70, while most EOD activation fees went up). Prices shown are its between-sales prices from Dec 26-27, 2026. Coupon codes don't cover resets or PA activation fees. Always verify the current checkout price before purchase.",
    "plansDetailed": [
      {
        "name": "Intraday Trail",
        "featured": true,
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Eval Price (list)", "$197 / $249 / $990 / $1,490"],
          ["Eval Price on Tradovate (list)", "$219 / $269 / $990 / $1,490"],
          ["No-Activation Price (list)", "$690 / $890 / $1,290 / $1,890"],
          ["PA Activation Fee (Standard)", "$79 one-time at every size from Dec 21 to 27, 2026; $59 / $79 / $109 / $149 during its Dec 28-30 sale"],
          ["Prices Dated", "Apex's between-sales prices, Dec 26-27, 2026 (its prices and activation fees change during its frequent sales)"],
          ["Min Days to Pass", "1"],
          ["Max Contracts (Eval)", "4 / 6 / 8 / 12 minis (40 / 60 / 80 / 120 micros)"],
          ["Max Contracts (Funded PA)", "2 / 4 / 6 / 10 minis at the top scaling tier"],
          ["Profit Target", "$1,500 / $3,000 / $6,000 / $9,000"],
          ["Max Drawdown", "$1,000 / $2,000 / $3,000 / $4,000"],
          ["Drawdown Type", "Intraday Trail"],
          ["Daily Loss Limit", "None"],
          ["Daily Loss Limit (Funded PA)", "Tiered and soft, set from the prior close: 25K $500 to $1,250 · 50K $1,000 to $3,000 · 100K $1,750 to $3,500 · 150K $2,500 to $4,000"],
          ["Funded Consistency", "50%"],
          ["Payout Frequency", "After 5 qualifying days (up to weekly)"],
          ["Payout Split", "100% — no split (funded PAs keep 100%)"],
          ["Reset Fee", "N/A (one-time, no rebill)"],
          ["Platforms", "Rithmic · Tradovate · WealthCharts (NinjaTrader license included)"],
          ["Promo Code", "CHAMP (90% off)"]
        ]
      },
      {
        "name": "EOD Trail",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Eval Price (list)", "$490 / $599 / $1,190 / $2,190"],
          ["No-Activation Price (list)", "$890 / $1,090 / $1,590 / $2,590"],
          ["PA Activation Fee (Standard)", "$99 one-time at every size from Dec 21 to 27, 2026; $79 / $139 / $159 / $189 during its Dec 28-30 sale"],
          ["Prices Dated", "Apex's between-sales prices, Dec 26-27, 2026 (its prices and activation fees change during its frequent sales)"],
          ["Min Days to Pass", "1"],
          ["Max Contracts (Eval)", "4 / 6 / 8 / 12 minis (40 / 60 / 80 / 120 micros)"],
          ["Max Contracts (Funded PA)", "2 / 4 / 6 / 10 minis at the top scaling tier"],
          ["Profit Target", "$1,500 / $3,000 / $6,000 / $9,000"],
          ["Max Drawdown", "$1,000 / $2,000 / $3,000 / $4,000"],
          ["Drawdown Type", "End of Day"],
          ["Daily Loss Limit", "$500 / $1,000 / $1,500 / $2,000"],
          ["Daily Loss Limit (Funded PA)", "Tiered and soft, set from the prior close: 25K $500 to $1,250 · 50K $1,000 to $3,000 · 100K $1,750 to $3,500 · 150K $2,500 to $4,000"],
          ["Funded Consistency", "50%"],
          ["Payout Frequency", "After 5 qualifying days (up to weekly)"],
          ["Payout Split", "100% — no split (funded PAs keep 100%)"],
          ["Reset Fee", "N/A (one-time, no rebill)"],
          ["Platforms", "Rithmic · Tradovate · WealthCharts (NinjaTrader license included)"],
          ["Promo Code", "CHAMP (90% off)"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "INTRADAY TRAIL",
        "featured": true,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,000",
          "Drawdown Type": "Intraday Trail",
          "Daily Loss Limit": "None in eval · tiered soft DLL once funded",
          "Min. Trading Days": "1 day to pass",
          "Consistency Rule": "50% funded",
          "Payout Split": "100% — no split",
          "Payout Frequency": "After 5 qualifying days (up to weekly)",
          "Max Payout": "Capped per payout: $1,000·$1,500·$2,000·$2,500 (1st) → up to $5,000 by 6th · max 6 · min $500",
          "Activation Fee": "$79 PA fee on Standard (every size, Dec 21-27, 2026) · none on No-Activation",
          "Reset Fee": "N/A (one-time, no rebill)",
          "Platforms": "Rithmic · Tradovate · WealthCharts (NinjaTrader license included)",
          "Promo Code": "CHAMP (90% off)",
          "Notes": "List eval between sales (Dec 26-27, 2026) — Standard $197 · $249 · $990 · $1,490 (Tradovate $219 · $269 on 25K · 50K) · No-Activation $690 · $890 · $1,290 · $1,890 · prices and activation fees change during Apex's sales · CHAMP takes 90% off the eval (not activation fees or resets)"
        }
      },
      {
        "name": "EOD TRAIL",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,000",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "$500 · $1,000 · $1,500 · $2,000 eval · tiered soft DLL once funded",
          "Min. Trading Days": "1 day to pass",
          "Consistency Rule": "50% funded",
          "Payout Split": "100% — no split",
          "Payout Frequency": "After 5 qualifying days (up to weekly)",
          "Max Payout": "Capped per payout: $1,000·$1,500·$2,000·$2,500 (1st) → up to $5,000 by 6th · max 6 · min $500",
          "Activation Fee": "$99 PA fee on Standard (every size, Dec 21-27, 2026) · none on No-Activation",
          "Reset Fee": "N/A (one-time, no rebill)",
          "Platforms": "Rithmic · Tradovate · WealthCharts (NinjaTrader license included)",
          "Promo Code": "CHAMP (90% off)",
          "Notes": "List eval between sales (Dec 26-27, 2026) — Standard $490 · $599 · $1,190 · $2,190 · No-Activation $890 · $1,090 · $1,590 · $2,590 · prices and activation fees change during Apex's sales · CHAMP takes 90% off the eval (not activation fees or resets)"
        }
      }
    ],
    "note": "Apex Trader Funding runs two evaluation types: Intraday Trail (trailing drawdown, no daily loss limit in the evaluation) and EOD Trail (end-of-day drawdown with a $500 / $1,000 / $1,500 / $2,000 evaluation daily loss limit across 25K-150K). Both pass in one day and target $1,500 / $3,000 / $6,000 / $9,000, with drawdown capped at $1,000 / $2,000 / $3,000 / $4,000; evaluations on Rithmic and WealthCharts stop trailing at the profit-target balance, while Tradovate evaluations keep trailing. CHAMP takes 90% off the eval (owner-confirmed at checkout Oct 27, 2026); coupon codes don't cover resets or PA activation fees. Each type comes as Standard (lowest eval price, plus a one-time PA activation fee: $79 Intraday or $99 EOD at every size from Dec 21 to 27, 2026) or No Activation Fee (higher eval, no PA fee); Apex runs frequent site-wide sales, and its prices and activation fees change during them. Funded accounts keep 100% (no split) and use a tiered, soft daily loss limit; payouts come after 5 qualifying days (capped per request, max 6 payouts per PA) with a 50% consistency rule. Up to 20 funded (PA) accounts; copying your own trades across your own PAs is allowed. Limited-time products in December 2026: a $50K Instant Sim Funded account ($1,790 list since about Dec 21, skips the evaluation, $1,500 intraday trailing drawdown, a $1,000 DLL that closes the account, 55% consistency), evaluation 5-Packs (Standard at every size and type, No-Activation at every Intraday size and EOD 25K and 50K; all five share one 30-day window) and monthly Legacy accounts in 6 sizes up to $300K (30% consistency, 100% of the first $25K then 90/10), which Apex sells only during some promotional periods: its Legacy page listed $197-$847 a month with a $99 PA fee on Dec 17, 2026, and Legacy had left its homepage picker by Dec 24. One-time fee, no rebill — always verify current checkout pricing. Code CHAMP."
  },
  "take-profit": {
    "slug": "take-profit",
    "lastAudited": "2026-12-29",
    "country": "US",
    "maxAllocation": "$150K",
    "platformsList": ["NinjaTrader","TradingView","Tradovate","Quantower","R|Trader","MotiveWave","Bookmap","ATAS","MultiCharts","Trade Navigator","VolFix","Investor R/T","Finamark","Jigsaw Trader"],
    "payoutTotal": "",
    "payoutCount": "—",
    "payoutAvg": "—",
    "payoutLargest": "—",
    "payoutMedianTime": "1 business day",
    "name": "Take Profit Trader",
    "initials": "TP",
    "logo": "/logos/takeprofit.png",
    "logoText": "TP",
    "affiliateUrl": "https://takeprofittrader.com/?referralCode=CHAMP",
    "type": "Intraday · Classic · EOD · Test → PRO → PRO+",
    "tagline": "Intraday · Classic · EOD plans · 40% off Tests with CHAMP",
    "badge": null,
    "featured": false,
    "live": true,
    "tags": ["discount", "evaluation"],
    "filters": ["evaluation", "nodll"],
    "promo": {
      "code": "CHAMP",
      "discount": "40% off"
    },
    "offerLine": "40% OFF",
    "offerSub": "Intraday · Classic · EOD: Take Profit Trader's own price list, loaded through our link on Dec 29, 2026, priced every Test at 40% off list with code CHAMP (the $130 activation fee isn't part of that price)",
    "summary": "Take Profit Trader has sold three plans since Nov 23, 2026, each in 25K, 50K and 150K: Intraday (the cheapest, with an intraday trailing drawdown at every stage), Classic (end-of-day in the Test, intraday in PRO, end-of-day in PRO+) and EOD (end-of-day at every stage plus a daily loss limit). You buy the Test evaluation (monthly, 50% consistency, 3-day minimum) and pass into PRO, a simulated funded account paying 80/20 with withdrawals from day one; from there you can be invited to PRO+, a live account paying 90/10. Intraday and Classic have no daily loss limit; EOD has a $500 / $1,000 / $2,500 limit. Code CHAMP: Take Profit Trader's own price list, loaded through our link on Dec 29, 2026, priced every Test at 40% off list (Intraday 50K $150 to $90 a month).",
    "highlights": ["40% Off Tests With CHAMP", "Day-One PRO Payouts", "No DLL on Intraday & Classic"],
    "bestFor": ["No DLL (Intraday & Classic)", "Day-One Payouts", "Simple Ladder"],
    "stats": [
      ["CHAMP Discount", "40% Off Tests"],
      ["Plans", "Intraday · Classic · EOD"],
      ["DLL", "None on Intraday & Classic"]
    ],
    "boxPreviews": {
      "deal": "Code CHAMP = 40% off the Test (TPT's price list via our link, Dec 29, 2026)",
      "programs": "Intraday · Classic · EOD plans · 25K, 50K, 150K",
      "rules": "No DLL on Intraday & Classic · the EOD plan has a DLL · 50% Test consistency",
      "payouts": "PRO (sim) 80/20 · PRO+ (live) 90/10 · day-one payouts"
    },
    "boxMore": {
      "deal": "Apply code CHAMP at checkout: Take Profit Trader's own price list, loaded through our link on Dec 29, 2026, priced every Test at 40% off list (Intraday $66 / $90 / $216, Classic $90 / $102 / $279, EOD $96 / $125.40 / $299.40 a month for 25K / 50K / 150K). TPT's site banner still shows a flat $40 figure, but the price TPT's own server returns is 40% off. The Test is billed monthly until you pass, plus a one-time $130 PRO activation fee; we haven't confirmed whether the 40% repeats on renewals or whether anything comes off the activation fee. TPT's checkout says an account bought with a partner code can't take another promo code, and promo codes don't apply to credit purchases. Always confirm the checkout total.",
      "programs": "Three plans since Nov 23, 2026, each in 25K, 50K and 150K:\nINTRADAY — lowest price · intraday trailing drawdown in Test, PRO and PRO+\nCLASSIC — EOD in the Test, intraday in PRO, EOD in PRO+\nEOD — EOD at every stage plus a daily loss limit\nAccounts bought before Nov 23, 2026 (including 75K and 100K) keep their legacy rules.",
      "rules": "Profit Target: $1,500 / $3,000 / $9,000 (25K / 50K / 150K)\nDrawdown: $1,000 / $2,000 / $4,500\nMax Size: 3 / 6 / 12 minis (30 / 60 / 120 micros)\nDaily loss limit: none on Intraday and Classic · EOD $500 / $1,000 / $2,500 (soft at or above the starting balance, hard below it)\nPRO daily profit limit: $10,000 (Intraday, Classic) or $5,000 (EOD)",
      "payouts": "TEST: simulated, no withdrawals\nPRO (sim funded): withdraw from day one once the balance clears the buffer, 80/20, no cap\nPRO+ (live market): day-one payouts, 90/10, no buffer, no payout cap\nPayouts typically processed within one business day via Plaid, Routable, PayPal or Wise"
    },
    "programs": [
      "Intraday — 25K / 50K / 150K, cheapest Test, intraday trailing drawdown at every stage, no DLL",
      "Classic — 25K / 50K / 150K, EOD Test → intraday PRO → EOD PRO+, no DLL",
      "EOD — 25K / 50K / 150K, EOD drawdown at every stage plus a $500 / $1,000 / $2,500 daily loss limit"
    ],
    "rules": [
      "Pricing (monthly Test, list): Intraday $110 / $150 / $360, Classic $150 / $170 / $465, EOD $160 / $209 / $499 (25K / 50K / 150K), plus a one-time $130 PRO activation fee",
      "Daily loss limit: none on Intraday and Classic; EOD $500 / $1,000 / $2,500 at Test, PRO and PRO+ (soft if the balance is at or above the starting balance, hard below it)",
      "Drawdown: $1,000 / $2,000 / $4,500 on every plan; max position 3 / 6 / 12 minis",
      "Test resets: Intraday $59 / $89 / $199, Classic $79 / $99 / $249, EOD $89 / $109 / $269, and every Test reset is also free at your next monthly renewal; up to 3 PRO resets per account ($449 / $649 / $1,499, EOD $579 / $759 / $1,699)",
      "PRO and PRO+ must trade at least one day per calendar month; no bots or algos; no counter positions across accounts; positions auto-close at 4:55 PM ET, and missing an early or holiday-adjusted close means liquidation; PRO and PRO+ must exit before a CME price limit (limit up/down) is hit, or the account is lost",
      "Commissions: $4.50 per round trip on minis and $1.50 on micros in Test and PRO; broker rates in PRO+"
    ],
    "payouts": [
      "TEST evaluation: simulated, no withdrawals",
      "PRO (sim funded): 80/20, withdraw from day one once the balance clears a buffer equal to the max drawdown; no minimum profit days, no funded consistency, no maximum; daily profit limit $10,000 (Intraday, Classic) or $5,000 (EOD); after a PRO account is closed you can withdraw 50% of its buffer",
      "PRO+ (live market): 90/10, day-one payouts, no buffer, no payout cap; $5,000 of PRO profit stays frozen while PRO+ is active",
      "Payouts typically processed within one business day via Plaid, PayPal or Wise (Routable for some international traders; LLC or company payouts go through Wise, or PayPal for an LLC account); wallet withdrawals of $250 or less carry a $50 fee"
    ],
    "platforms": ["NinjaTrader · TradingView · Tradovate (CQG)", "Quantower · R|Trader · MotiveWave · Bookmap · ATAS · MultiCharts (Rithmic)", "Trade Navigator · VolFix · Investor R/T · Finamark · Jigsaw Trader (Rithmic)"],
    "warning": "Take Profit Trader replaced its single evaluation with three plans on Nov 23, 2026: 75K and 100K are no longer sold, 25K drawdown is $1,000, 150K is capped at 12 minis and the EOD plan has a daily loss limit. Accounts bought earlier keep their legacy rules. Always confirm the plan and checkout price.",
    "plansDetailed": [
      {
        "name": "CLASSIC",
        "featured": true,
        "rules": [
          ["Account Sizes", "25K / 50K / 150K"],
          ["Monthly Test Price (list)", "$150 / $170 / $465"],
          ["Activation Fee", "$130 one-time after passing"],
          ["Profit Target", "$1,500 / $3,000 / $9,000"],
          ["Max Drawdown", "$1,000 / $2,000 / $4,500"],
          ["Drawdown Type", "EOD in the Test · intraday in PRO (stops at the starting balance) · EOD in PRO+"],
          ["Daily Loss Limit", "None (Test, PRO and PRO+)"],
          ["Consistency", "50% (Test only)"],
          ["Min Trading Days", "3"],
          ["Max Contracts", "3 / 6 / 12 minis (30 / 60 / 120 micros)"],
          ["Test Reset Fee", "$79 / $99 / $249"],
          ["PRO Reset Fee", "$449 / $649 / $1,499 (up to 3)"],
          ["PRO Withdrawals", "From day one above $26,000 / $52,000 / $154,500 · 80/20 · no cap"],
          ["PRO Daily Profit Limit", "$10,000 (not a payout cap)"],
          ["PRO+ (live)", "90/10 · day-one payouts · no buffer · no payout cap"],
          ["Platforms", "14: TradingView · NinjaTrader · Tradovate (CQG) + 11 Rithmic platforms"],
          ["Promo Code", "CHAMP (40% off the Test)"]
        ]
      },
      {
        "name": "INTRADAY",
        "rules": [
          ["Account Sizes", "25K / 50K / 150K"],
          ["Monthly Test Price (list)", "$110 / $150 / $360"],
          ["Activation Fee", "$130 one-time after passing"],
          ["Profit Target", "$1,500 / $3,000 / $9,000"],
          ["Max Drawdown", "$1,000 / $2,000 / $4,500"],
          ["Drawdown Type", "Intraday trailing in Test, PRO and PRO+ (stops at the starting balance)"],
          ["Daily Loss Limit", "None (Test, PRO and PRO+)"],
          ["Consistency", "50% (Test only)"],
          ["Min Trading Days", "3"],
          ["Max Contracts", "3 / 6 / 12 minis (30 / 60 / 120 micros)"],
          ["Test Reset Fee", "$59 / $89 / $199"],
          ["PRO Reset Fee", "$449 / $649 / $1,499 (up to 3)"],
          ["PRO Withdrawals", "From day one above $26,000 / $52,000 / $154,500 · 80/20 · no cap"],
          ["PRO Daily Profit Limit", "$10,000 (not a payout cap)"],
          ["PRO+ (live)", "90/10 · day-one payouts · no buffer · no payout cap"],
          ["Platforms", "14: TradingView · NinjaTrader · Tradovate (CQG) + 11 Rithmic platforms"],
          ["Promo Code", "CHAMP (40% off the Test)"]
        ]
      },
      {
        "name": "EOD",
        "rules": [
          ["Account Sizes", "25K / 50K / 150K"],
          ["Monthly Test Price (list)", "$160 / $209 / $499"],
          ["Activation Fee", "$130 one-time after passing"],
          ["Profit Target", "$1,500 / $3,000 / $9,000"],
          ["Max Drawdown", "$1,000 / $2,000 / $4,500"],
          ["Drawdown Type", "EOD trailing in Test, PRO and PRO+"],
          ["Daily Loss Limit", "$500 / $1,000 / $2,500 at Test, PRO and PRO+ (soft at or above the starting balance, hard below it; profit earlier in the session adds room)"],
          ["Consistency", "50% (Test only)"],
          ["Min Trading Days", "3"],
          ["Max Contracts", "3 / 6 / 12 minis (30 / 60 / 120 micros)"],
          ["Test Reset Fee", "$89 / $109 / $269"],
          ["PRO Reset Fee", "$579 / $759 / $1,699 (up to 3)"],
          ["PRO Withdrawals", "From day one above $26,000 / $52,000 / $154,500 · 80/20 · no cap"],
          ["PRO Daily Profit Limit", "$5,000 (not a payout cap)"],
          ["PRO+ (live)", "90/10 · day-one payouts · no buffer · no payout cap · the same DLL"],
          ["Platforms", "14: TradingView · NinjaTrader · Tradovate (CQG) + 11 Rithmic platforms"],
          ["Promo Code", "CHAMP (40% off the Test)"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "CLASSIC",
        "featured": true,
        "rules": {
          "Account Sizes": "25K · 50K · 150K",
          "Profit Target": "$1,500 · $3,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $4,500",
          "Drawdown Type": "EOD Test · intraday PRO · EOD PRO+",
          "Daily Loss Limit": "None at any stage",
          "Min. Trading Days": "3 Trading Days",
          "Consistency Rule": "50% (Test only)",
          "News Rule": "Test: none · PRO & PRO+: flat around high-impact news",
          "Payout Split": "PRO 80/20 · PRO+ 90/10",
          "Payout Frequency": "Daily",
          "Max Payout": "No cap · PRO buffer = max drawdown (withdraw above $26,000 · $52,000 · $154,500)",
          "Activation Fee": "$130 one-time · monthly $150 · $170 · $465",
          "Reset Fee": "$79 · $99 · $249",
          "Platforms": "TradingView · NinjaTrader · Tradovate · Bookmap · MultiCharts · MotiveWave · Trade Navigator · R|Trader · VolFix · ATAS · Investor R/T · Quantower · Finamark · Jigsaw Trader",
          "Promo Code": "CHAMP (40% off the Test)",
          "Notes": "Built on TPT's pre-Nov 23 plan · PRO daily profit limit $10,000 (not a payout cap) · up to 3 PRO resets $449 · $649 · $1,499"
        }
      },
      {
        "name": "INTRADAY",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 150K",
          "Profit Target": "$1,500 · $3,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $4,500",
          "Drawdown Type": "Intraday at every stage",
          "Daily Loss Limit": "None at any stage",
          "Min. Trading Days": "3 Trading Days",
          "Consistency Rule": "50% (Test only)",
          "News Rule": "Test: none · PRO & PRO+: flat around high-impact news",
          "Payout Split": "PRO 80/20 · PRO+ 90/10",
          "Payout Frequency": "Daily",
          "Max Payout": "No cap · PRO buffer = max drawdown (withdraw above $26,000 · $52,000 · $154,500)",
          "Activation Fee": "$130 one-time · monthly $110 · $150 · $360",
          "Reset Fee": "$59 · $89 · $199",
          "Platforms": "TradingView · NinjaTrader · Tradovate · Bookmap · MultiCharts · MotiveWave · Trade Navigator · R|Trader · VolFix · ATAS · Investor R/T · Quantower · Finamark · Jigsaw Trader",
          "Promo Code": "CHAMP (40% off the Test)",
          "Notes": "Cheapest Test at every size · PRO daily profit limit $10,000 · up to 3 PRO resets $449 · $649 · $1,499"
        }
      },
      {
        "name": "EOD",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 150K",
          "Profit Target": "$1,500 · $3,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $4,500",
          "Drawdown Type": "EOD at every stage",
          "Daily Loss Limit": "$500 · $1,000 · $2,500 (Test, PRO and PRO+)",
          "Min. Trading Days": "3 Trading Days",
          "Consistency Rule": "50% (Test only)",
          "News Rule": "Test: none · PRO & PRO+: flat around high-impact news",
          "Payout Split": "PRO 80/20 · PRO+ 90/10",
          "Payout Frequency": "Daily",
          "Max Payout": "No cap · PRO buffer = max drawdown (withdraw above $26,000 · $52,000 · $154,500)",
          "Activation Fee": "$130 one-time · monthly $160 · $209 · $499",
          "Reset Fee": "$89 · $109 · $269",
          "Platforms": "TradingView · NinjaTrader · Tradovate · Bookmap · MultiCharts · MotiveWave · Trade Navigator · R|Trader · VolFix · ATAS · Investor R/T · Quantower · Finamark · Jigsaw Trader",
          "Promo Code": "CHAMP (40% off the Test)",
          "Notes": "DLL is soft at or above the starting balance and hard below it · PRO daily profit limit $5,000 · up to 3 PRO resets $579 · $759 · $1,699"
        }
      }
    ],
    "note": "Take Profit Trader has sold three plans since Nov 23, 2026, each in 25K, 50K and 150K: Intraday (lowest Test price; intraday trailing drawdown at every stage), Classic (EOD in the Test, intraday in PRO, EOD in PRO+) and EOD (EOD at every stage plus a $500 / $1,000 / $2,500 daily loss limit). Targets are $1,500 / $3,000 / $9,000, drawdowns $1,000 / $2,000 / $4,500 and max contracts 3 / 6 / 12 minis on every plan. The Test is a monthly subscription (Intraday $110 / $150 / $360, Classic $150 / $170 / $465, EOD $160 / $209 / $499) with a 50% consistency rule and a 3-day minimum, plus a one-time $130 activation fee after passing. PRO pays 80/20 with withdrawals from day one once the balance clears a buffer equal to the max drawdown (no minimum profit days, no funded consistency, no maximum; daily profit limit $10,000, or $5,000 on EOD); PRO+ is a live account paying 90/10 with no buffer, and $5,000 of PRO profit stays frozen while it's active. TPT can also place traders in PRO+ Development, a live account with fewer contracts, a daily loss limit and a smaller drawdown. Accounts bought before Nov 23, 2026 keep their legacy rules (25K-150K including 75K and 100K, a $1,500 drawdown at 25K and 15 minis at 150K). News: the Test is unrestricted; PRO and PRO+ must be flat 1 minute before to 1 minute after FOMC, NFP and CPI. PRO and PRO+ must trade at least one day per calendar month, and positions auto-close at 4:55 PM ET (missing an early or holiday-adjusted close means liquidation, and a PRO or PRO+ account is lost if a CME price limit is hit while you hold). Up to 5 active funded accounts per person (PRO + PRO+ combined; tests unlimited; max 10 passed-test activations per 30 days); approved trade copiers (Echo Trader was added on Dec 8, 2026) may be used across your own accounts only. Every Test reset is also free at the next monthly renewal, and after a PRO account closes you can withdraw 50% of its buffer. Take Profit Trader publishes no payout total on its own site. Code CHAMP: Take Profit Trader's own price list, loaded through our link on Dec 29, 2026, priced every Test at 40% off list; we haven't confirmed whether it repeats on renewals or touches the $130 activation fee."
  },
  "top-one-futures": {
    "slug": "top-one-futures",
    "lastAudited": "2026-12-29",
    "country": "US",
    "maxAllocation": "$150K",
    "platformsList": ["Tradovate","NinjaTrader","TradingView","BlackArrow","WealthCharts","Hyperprop","DeepCharts"],
    "payoutTotal": "$30M+",
    "payoutCount": "—",
    "payoutAvg": "~$1,500",
    "payoutLargest": "$31K",
    "payoutMedianTime": "<12 hours",
    "name": "Top One Futures",
    "initials": "TO",
    "logo": "/logos/topone.png",
    "logoText": "TO",
    "affiliateUrl": "https://toponefutures.com/?linkId=lp_707970&sourceId=thetradingchamp&tenantId=toponefutures",
    "type": "Elite Access · Elite Daily · Instant Sim · Ignite · X-ZERO",
    "tagline": "Elite Access · Elite Daily · Instant Sim Funded · Ignite · LaunchPad X-ZERO",
    "badge": "hot",
    "featured": false,
    "live": true,
    "tags": ["instant", "evaluation"],
    "filters": ["evaluation", "instant"],
    "promo": {
      "code": "CHAMP",
      "discount": "See pricing"
    },
    "offerLine": "Use Code CHAMP",
    "offerSub": "Elite Access · Elite Daily · Instant Sim · Ignite · LaunchPad X-ZERO (limited)",
    "summary": "Top One Futures runs four core paths plus a limited LaunchPad release, all paying a flat 90% split on sim-funded accounts (80/20 once live). Elite Access is the cheap one-time eval ($39 evaluation per Top One's help center and homepage, though its checkout showed $139-$359 before any code on Dec 29, 2026; minimum 1 day with 30 days to pass, no daily loss limit in the eval, payouts after 5 profitable days) and also comes in Intraday and Static variants. Elite Daily is an evaluation with daily payouts; Top One's checkout sold it as a one-time fee by default on Dec 29, 2026, while its help center still describes monthly billing. Instant Sim Funded skips the evaluation for a one-time fee (20% consistency, EOD-trailing drawdown). Ignite is one-time instant funding (15% consistency, up to 10 copy-trade accounts). LaunchPad X-ZERO (25K/50K, limited release) is instant funded with no consistency rule. Use code CHAMP at checkout; Top One's checkout shows the price with it before you open an account. Runs on Tradovate, NinjaTrader, BlackArrow, WealthCharts, Hyperprop and DeepCharts (TradingView via Tradovate).",
    "highlights": ["Flat 90% Split (Sim)", "1-Day Pass or Instant", "5 Funding Paths"],
    "bestFor": ["Low-Cost Evaluation", "Path Variety", "Instant Options"],
    "stats": [
      ["Code", "CHAMP"],
      ["Plans", "Elite Access · Elite Daily · Instant · Ignite · X-ZERO"],
      ["Split", "90% (sim funded)"]
    ],
    "boxPreviews": {
      "deal": "Code CHAMP at checkout",
      "programs": "Elite Access (1-day pass) · Elite Daily (daily payouts) · Instant Sim Funded · Ignite (instant) · LaunchPad X-ZERO (limited)",
      "rules": "No eval DLL on Elite Access · Instant Sim 20% consistency · Ignite 15% consistency · flat 90% sim split",
      "payouts": "Daily (Elite Daily) · after 5 profitable days (Elite Access) · profit target + consistency (Instant Sim / Ignite) · 90% to trader"
    },
    "boxMore": {
      "deal": "Use code CHAMP at checkout; Top One's checkout shows the price with it before you open an account, so compare the final total there. List pricing:\\n\\nELITE ACCESS (one-time): $39 evaluation (all sizes, per Top One's help center and homepage; its checkout showed $139 / $189 / $259 / $359 before any code on Dec 29, 2026) + activation $139 / $189 / $259 / $359 after passing (25K-150K)\\nELITE DAILY: $178 / $218 / $398 / $549 (sold one-time by default at checkout on Dec 29, 2026; its help center still says monthly)\\nINSTANT SIM FUNDED (one-time): $419 / $679 / $821 / $939\\nIGNITE (one-time): $218 / $398 / $563 / $799\\nX-ZERO (LaunchPad, one-time, limited): $623 / $997 with the EOD drawdown or $405 / $648 with the intraday drawdown (25K / 50K)\\n\\nTop One runs its own holiday sale through Dec 31, 2026, and a January promotion is already set up in its checkout, so prices and some Elite Access terms change. Always verify the current checkout price.",
      "programs": "ELITE ACCESS — one-time eval ($39 per Top One's help center) · minimum 1 day, 30 days to pass · EOD drawdown · no eval DLL · payouts after 5 profitable days · 90% split · 25K-150K · Intraday and Static variants\\nELITE DAILY — evaluation · EOD drawdown · daily payouts · 40% eval consistency · 90% split · 25K-150K\\nINSTANT SIM FUNDED — one-time · skip the eval, start funded · trailing drawdown · 20% consistency · 5-day payouts · 25K-150K\\nIGNITE — one-time · instant funding · trailing EOD drawdown · 15% consistency · 10 copy-trade accounts · 25K-150K\\nX-ZERO (LaunchPad) — limited release · one-time · instant funded, no evaluation · trailing drawdown · no consistency rule · hard DLL · 25K / 50K",
      "rules": "ELITE ACCESS: minimum 1 day, 30 days to reach the target · no eval consistency · no eval DLL · funded DLL $500 / $1,000 / $1,250 / $1,750 · 40% funded consistency · eval reset $35 · activation $139 / $189 / $259 / $359\\nELITE DAILY: 40% eval consistency (3+ days in practice) · none funded · no activation fee · DLL $500 / $1,000 / $1,250 / $1,750\\nINSTANT SIM FUNDED: 20% consistency · no eval · DLL $625 / $1,250 / $2,500 / $3,000 · max 5 accounts (3 on 100K-150K) · no resets\\nIGNITE: 15% consistency · no eval · DLL $500 / $1,000 / $2,000 / $3,000 · max 10 accounts · no resets\\nX-ZERO (LaunchPad): no consistency · no eval · hard DLL $750 / $1,500 · max 1 / 2 minis · up to 3 accounts · no resets\\nALL ACCOUNTS: 60 purchases per rolling 30 days across every program (resets and free buy-one-get-one accounts count) · trades auto-close at 4:10 PM ET (4:00 PM Friday) · no bots · trades held over 10 seconds · 14 days without trading is a hard breach\\nNEWS: Elite Daily & Elite Access funded — no trades 2 min before/after high-impact news; Instant Sim & Ignite — no news rule",
      "payouts": "ELITE ACCESS: after 5 profitable days ($200 / $250 / $300 / $350) · buffer + $500 · $500 min · 90% split\\nELITE DAILY: daily · buffer $1,500 / $2,500 / $3,500 / $4,500 · $500 min · 90% split\\nINSTANT SIM FUNDED: profit target 6% → 5% → 4% + 20% consistency · 90% split\\nIGNITE: 5% profit target per payout + 15% consistency · $250 min · 90% split · copy trading only between Ignite accounts of the same size\\nAll sim-funded paths pay a flat 90% to the trader; after the 1st payout, 50% of each Elite payout must be new profit. Payouts go through Rise only. Pre-Live and Live accounts pay 80/20.\\nX-ZERO (LaunchPad): after 7 winning days ($125 / $250) · buffer $1,000 / $1,500 · $250 / $500 min · 90% split (100% with an add-on)"
    },
    "programs": [
      "Elite Access — one-time eval ($39 per Top One's help center), minimum 1 day (30 days to pass), no eval DLL, payouts after 5 profitable days, 90% split; Intraday and Static variants",
      "Elite Daily — evaluation with daily payouts, 90% split",
      "Instant Sim Funded — skip the eval, one-time fee, 20% consistency, 90% split",
      "Ignite — one-time instant funding, 15% consistency, 10 copy-trade accounts, 90% split",
      "LaunchPad X-ZERO — limited release (LP-05), 25K / 50K, instant funded with no evaluation, no consistency rule, 90% split (100% with an add-on)"
    ],
    "rules": [
      "Every path pays a flat 90% split on sim-funded accounts (LaunchPad X-ZERO offers 100% with an add-on); Pre-Live and Live accounts pay 80/20",
      "Elite Access: $39 one-time eval, minimum 1 day with 30 days to reach the 6% target, no daily loss limit or consistency in the eval, funded DLL $500 / $1,000 / $1,250 / $1,750 and 40% funded consistency, $35 eval reset, activation $139 / $189 / $259 / $359 after passing; up to 40 evaluations per rolling 30 days (Top One's help center lists the evaluation at $39, but its checkout showed $139 / $189 / $259 / $359 before any code on Dec 29, 2026)",
      "Elite Access variants: Intraday (intraday-trailing funded drawdown, activation $90 / $123 / $168 / $233) and Static (static evaluation drawdown, then EOD trailing once funded; its help articles are still published, but Top One's checkout had no standalone Static option on Dec 29, 2026)",
      "Elite Daily: 40% eval consistency (3+ trading days in practice), no funded consistency, no activation fee, DLL $500 / $1,000 / $1,250 / $1,750; Top One's checkout sold it as a one-time fee by default on Dec 29, 2026, while its help center still describes monthly billing; evaluation resets follow the current evaluation price",
      "Instant Sim Funded: no evaluation, 20% consistency, trailing drawdown, max 5 accounts (3 on 100K-150K), no resets",
      "Ignite: no evaluation, 15% consistency, trailing EOD drawdown, up to 10 accounts (same size), copy trading only between Ignite accounts of the same size, no resets",
      "All accounts: trades auto-close at 4:10 PM ET (4:00 PM Friday) with no overnight holds; no bots or EAs; trades must stay open more than 10 seconds; 14 days without trading is a hard breach",
      "News: Elite Daily and Elite Access funded accounts may not trade 2 minutes before or after high-impact news; Instant Sim Funded and Ignite have no news rule",
      "LaunchPad X-ZERO (limited): hard DLL $750 / $1,500; trailing drawdown $1,250 / $2,500 (the EOD build locks at $25,100 / $50,100, while the cheaper intraday build trails in real time, unrealized profit included, until the first approved payout); max 1 / 2 minis with no scaling; up to 3 LaunchPad accounts, all the same size; no activation fee and no resets",
      "Purchase cap: 60 purchases per rolling 30 days across every program (Ignite, Elite, Instant, LaunchPad and so on), resets and free buy-one-get-one accounts included; the checkout doesn't block extra purchases, but accounts over the limit may be closed and their profits forfeited",
      "The optional No-DLL add-on was discontinued on Nov 30, 2026 (accounts bought with it keep it)"
    ],
    "payouts": [
      "Elite Access: on request after 5 profitable days ($200 / $250 / $300 / $350), balance above buffer + $500, $500 min, max $1,000 / $1,500 / $2,000 / $2,500",
      "Elite Daily: daily, $500 min, max $750 / $1,000 / $1,500 / $2,250 per request",
      "Instant Sim Funded: profit target 6% (1st) → 5% → 4% plus 20% consistency; max $1,000 / $2,000 / $2,500 / $3,000 (2.0 accounts)",
      "Ignite: 5% profit target per payout plus 15% consistency, no minimum days, $250 min, max $500 / $1,000 / $1,500 / $2,000",
      "Payouts go through Rise only (a verified Rise account is required); Pre-Live accounts pay 80/20 with $2,000 / $4,000 / $8,000 / $12,000 withdrawal caps before full Live",
      "LaunchPad X-ZERO: after 7 winning days of $125 / $250, balance above a $1,000 / $1,500 buffer, min $250 / $500, caps $750 → $1,000 → $1,250 (25K) and $1,500 → $2,000 → $2,500 (50K); no consistency rule",
      "Path to Live (Top One help center, Dec 24, 2026): new Live accounts run on Rithmic on any platform except NinjaTrader, and CME Level 2 data is required at $175 a month (Top One pays the first month and takes it back from your first payout); instead of going live you can take a Pre-Live cash option of $500 / $1,000 / $1,500 / $2,000; Pre-Live payouts are daily with a $200 minimum; up to 5 live accounts; a Pre-Live or Live breach starts a mandatory 3-week cooling-off period"
    ],
    "platforms": ["Tradovate", "NinjaTrader", "TradingView", "BlackArrow", "WealthCharts", "Hyperprop", "DeepCharts"],
    "warning": "Top One changes pricing and promos frequently (its own holiday sale runs through Dec 31, 2026). Prices shown are list; Top One's help center lists the Elite Access evaluation at $39, but its checkout showed $139-$359 before any code on Dec 29, 2026. Use code CHAMP at checkout and confirm the total, plan availability and billing (Top One's checkout sold Elite Daily one-time by default on Dec 29, 2026, while its help center still describes monthly billing).",
    "plansDetailed": [
      {
        "name": "Elite Access (1-day pass)",
        "featured": true,
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Structure", "One-time payment · evaluation"],
          ["Evaluation Fee", "$39 one-time (all sizes) · activation $139 / $189 / $259 / $359 after passing"],
          ["Checkout Before a Code", "Top One's checkout showed $139 / $189 / $259 / $359 for the evaluation with no code on Dec 29, 2026 (its homepage shows them struck through to $39)"],
          ["Time to Pass", "Minimum 1 trading day · 30 days to reach the target"],
          ["Profit Target", "$1,500 / $3,000 / $6,000 / $9,000"],
          ["Max Drawdown (EOD)", "$1,000 / $2,000 / $3,000 / $4,000 eval · $1,000 / $2,000 / $3,000 / $3,500 funded"],
          ["Daily Loss Limit", "None (eval) · $500 / $1,000 / $1,250 / $1,750 funded (soft)"],
          ["Consistency (Eval)", "None"],
          ["Consistency (Funded)", "40%"],
          ["Reset Fee", "$35 eval (all sizes) · $299-$1,349 funded"],
          ["Activation Fee", "$139 / $189 / $259 / $359 (after passing)"],
          ["Max Contracts", "1 / 3 / 5 / 7 mini"],
          ["Max Accounts", "10 funded (same size; shared with Elite Access Intraday) · up to 40 evaluations per rolling 30 days, inside a firm-wide cap of 60 purchases"],
          ["Payout Frequency", "On request after 5 profitable days ($200 / $250 / $300 / $350)"],
          ["Payout Buffer", "$1,500 / $2,000 / $3,000 / $4,500 (request needs buffer + $500)"],
          ["Max Payout / Request", "$1,000 / $1,500 / $2,000 / $2,500 ($500 min)"],
          ["Variants", "Intraday (intraday-trailing funded drawdown, its own activation fees) · Static (static evaluation drawdown, EOD trailing once funded; no standalone Static option at checkout on Dec 29, 2026)"],
          ["Profit Split", "90% to trader (80/20 once live)"],
          ["Platforms", "Tradovate · NinjaTrader · TradingView · BlackArrow · WealthCharts · Hyperprop · DeepCharts"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "Elite Daily (daily payouts)",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Structure", "Evaluation · sold as a one-time fee by default at Top One's checkout on Dec 29, 2026 (its help center still says monthly)"],
          ["Monthly Price (list)", "$178 / $218 / $398 / $549"],
          ["Profit Target", "$1,500 / $3,000 / $6,000 / $9,000"],
          ["Max Drawdown (EOD)", "$1,000 / $2,000 / $3,000 / $4,500 eval · $1,000 / $2,000 / $2,500 / $3,500 funded"],
          ["Daily Loss Limit", "$500 / $1,000 / $1,250 / $1,750"],
          ["Consistency (Eval)", "40% (3+ trading days in practice)"],
          ["Consistency (Funded)", "None"],
          ["Activation Fee", "None"],
          ["Max Contracts", "1 / 3 / 5 / 7 mini"],
          ["Max Accounts", "5 per household (evaluation + funded combined) · up to 10 evaluations per rolling 30 days, inside a firm-wide cap of 60 purchases"],
          ["Payout Frequency", "Daily"],
          ["Max Payout / Request", "$750 / $1,000 / $1,500 / $2,250 ($500 min) · buffer $1,500 / $2,500 / $3,500 / $4,500"],
          ["Reset Fee", "Evaluation: follows the current evaluation price ($93 / $115 / $214 / $297 on Top One's homepage, Dec 29, 2026) · funded $299 / $499 / $849 / $1,250"],
          ["Profit Split", "90% to trader (80/20 once live)"],
          ["Platforms", "Tradovate · NinjaTrader · TradingView · BlackArrow · WealthCharts · Hyperprop · DeepCharts"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "Instant Sim Funded (no eval)",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Structure", "One-time · straight to funded (Instant 2.0)"],
          ["Price (list, one-time)", "$419 / $679 / $821 / $939"],
          ["Profit Target", "Instant funded — no eval target"],
          ["Max Drawdown (EOD trailing)", "$1,000 / $2,000 / $4,000 / $5,250"],
          ["Daily Loss Limit", "$625 / $1,250 / $2,500 / $3,000"],
          ["Consistency (Funded)", "20%"],
          ["Max Contracts", "1 / 3 / 5 / 7 mini"],
          ["Max Accounts", "5 (25K-50K) · 3 (100K-150K) · all the same size"],
          ["Payout Frequency", "When the profit target (6% → 5% → 4%) and 20% consistency are met (marketed as 5-day payouts)"],
          ["Max Payout / Request", "$1,000 / $2,000 / $2,500 / $3,000 (bought on/after Jul 27, 2026; earlier $1,500 / $2,500 / $3,000 / $3,500)"],
          ["Reset Fee", "No resets (buy a new account)"],
          ["Profit Split", "90% to trader (80/20 once live)"],
          ["Platforms", "Tradovate · NinjaTrader · TradingView · BlackArrow · WealthCharts · Hyperprop · DeepCharts"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "Ignite (instant funding)",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Structure", "One-time payment · straight to funded"],
          ["List Price", "$218 / $398 / $563 / $799"],
          ["Max Drawdown (Trailing EOD)", "$1,000 / $2,000 / $4,000 / $6,000"],
          ["Daily Loss Limit", "$500 / $1,000 / $2,000 / $3,000"],
          ["Consistency", "15%"],
          ["Max Contracts", "1 / 3 / 5 / 7 mini"],
          ["Max Accounts", "10 (same size)"],
          ["Copy-Trade Accounts", "10 (Ignite-to-Ignite, same size only)"],
          ["Payout Rules", "5% profit target per payout + 15% consistency · no min days · $250 min · max $500 / $1,000 / $1,500 / $2,000"],
          ["Reset Fee", "No resets (buy a new account)"],
          ["Profit Split", "90% to trader (80/20 once live)"],
          ["Platforms", "Tradovate · NinjaTrader · TradingView · BlackArrow · WealthCharts · Hyperprop · DeepCharts"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "LaunchPad X-ZERO (limited)",
        "rules": [
          ["Account Sizes", "25K / 50K"],
          ["Structure", "One-time · instant funded, no evaluation · LaunchPad LP-05 limited release (1,246 of 1,500 accounts left on Dec 29, 2026)"],
          ["Price (list, one-time)", "$623 / $997 with the EOD drawdown · $405 / $648 with the intraday drawdown"],
          ["Profit Target", "Instant funded — no eval target"],
          ["Max Drawdown (trailing)", "$1,250 / $2,500 (EOD build locks at $25,100 / $50,100; the intraday build trails in real time, unrealized profit included, until the first approved payout)"],
          ["Daily Loss Limit", "$750 / $1,500 (hard)"],
          ["Consistency (Funded)", "None"],
          ["Max Contracts", "1 / 2 mini (10 / 20 micros), no scaling"],
          ["Max Accounts", "3 LaunchPad accounts, all the same size"],
          ["Payout Frequency", "After 7 winning days ($125 / $250 a day)"],
          ["Max Payout / Request", "25K $750 → $1,000 → $1,250 · 50K $1,500 → $2,000 → $2,500 · min $250 / $500 · buffer $1,000 / $1,500"],
          ["Activation Fee", "None"],
          ["Reset Fee", "No resets (buy a new account)"],
          ["Profit Split", "90% to trader (100% with an add-on)"],
          ["Platforms", "Top One's platform picker at checkout (not listed separately for X-ZERO)"],
          ["Promo Code", "CHAMP"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "ELITE ACCESS",
        "featured": true,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,000",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "None eval · $500 · $1,000 · $1,250 · $1,750 funded",
          "Min. Trading Days": "1 day minimum (30 days to pass) · 5 profitable days per payout",
          "Consistency Rule": "None eval · 40% funded",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "After 5 profitable days ($200-$350/day), on request",
          "Max Payout": "Capped per request: $1,000 · $1,500 · $2,000 · $2,500 (by size) · $500 min · buffer $1,500 · $2,000 · $3,000 · $4,500",
          "Activation Fee": "$139 · $189 · $259 · $359",
          "Reset Fee": "$35 eval (all sizes) · $299-$1,349 funded",
          "Platforms": "Tradovate · NinjaTrader · TradingView · BlackArrow · WealthCharts · Hyperprop · DeepCharts",
          "Promo Code": "CHAMP",
          "Notes": "$39 flat one-time eval (any size, per Top One's help center) · $35 reset · activation-on-pass $139–$359 · Elite ACCESS Intraday variant: intraday-trailing funded drawdown, activation $90 · $123 · $168 · $233 · Static variant: static evaluation drawdown (no standalone Static option at checkout on Dec 29, 2026)"
        }
      },
      {
        "name": "ELITE DAILY",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD",
          "Daily Loss Limit": "$500 · $1,000 · $1,250 · $1,750",
          "Min. Trading Days": "No stated minimum · 40% consistency ⇒ 3+ days in practice",
          "Consistency Rule": "40% eval · none funded",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "Daily",
          "Max Payout": "Capped per request: $750 · $1,000 · $1,500 · $2,250 · $500 min · buffer $1,500 · $2,500 · $3,500 · $4,500",
          "Activation Fee": "None · $178 / $218 / $398 / $549 (list; one-time by default at Top One's checkout on Dec 29, 2026, monthly per its help center)",
          "Reset Fee": "eval follows the current price ($93 · $115 · $214 · $297 on Dec 29, 2026) · funded $299 · $499 · $849 · $1,250",
          "Platforms": "Tradovate · NinjaTrader · TradingView · BlackArrow · WealthCharts · Hyperprop · DeepCharts",
          "Promo Code": "CHAMP",
          "Notes": "Daily payouts from day 1 · funded drawdown $1,000 · $2,000 · $2,500 · $3,500 · max 5 accounts per household (eval + funded) · Top One's checkout and help center disagree on monthly vs one-time billing"
        }
      },
      {
        "name": "INSTANT SIM FUNDED",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "Instant funded (no eval)",
          "Max Drawdown": "$1,000 · $2,000 · $4,000 · $5,250",
          "Drawdown Type": "EOD trailing",
          "Daily Loss Limit": "$625 · $1,250 · $2,500 · $3,000",
          "Min. Trading Days": "None — start funded",
          "Consistency Rule": "20% funded",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "5-day payouts (marketed) · profit target 6% → 5% → 4% + 20% consistency",
          "Max Payout": "Capped per request: $1,000 · $2,000 · $2,500 · $3,000 (Instant 2.0, bought on/after Jul 27, 2026)",
          "Activation Fee": "One-time $419 / $679 / $821 / $939 (list)",
          "Reset Fee": "No resets (buy a new account)",
          "Platforms": "Tradovate · NinjaTrader · TradingView · BlackArrow · WealthCharts · Hyperprop · DeepCharts",
          "Promo Code": "CHAMP",
          "Notes": "Skip the eval · Instant 2.0 (one-time) · max 5 accounts (3 on 100K-150K)"
        }
      },
      {
        "name": "IGNITE",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "Instant funded (no eval)",
          "Max Drawdown": "$1,000 · $2,000 · $4,000 · $6,000",
          "Drawdown Type": "Trailing EOD",
          "Daily Loss Limit": "$500 · $1,000 · $2,000 · $3,000",
          "Min. Trading Days": "None — instant funded",
          "Consistency Rule": "15%",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "On request once the 5% profit target + 15% consistency are met (no min days)",
          "Max Payout": "Capped per request: $500 · $1,000 · $1,500 · $2,000 (by size) · $250 min",
          "Activation Fee": "One-time $218 / $398 / $563 / $799 (list)",
          "Reset Fee": "No resets (buy a new account)",
          "Platforms": "Tradovate · NinjaTrader · TradingView · BlackArrow · WealthCharts · Hyperprop · DeepCharts",
          "Promo Code": "CHAMP",
          "Notes": "Up to 10 accounts (same size) · copy trading only between Ignite accounts of the same size · the No-DLL add-on was discontinued Nov 30, 2026"
        }
      },
      {
        "name": "X-ZERO",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K",
          "Profit Target": "Instant funded (no eval)",
          "Max Drawdown": "$1,250 · $2,500",
          "Drawdown Type": "EOD trailing (intraday trailing on the cheaper build)",
          "Daily Loss Limit": "$750 · $1,500 (hard)",
          "Min. Trading Days": "None — start funded · 7 winning days per payout",
          "Consistency Rule": "None",
          "Payout Split": "90% / 10% (100% with an add-on)",
          "Payout Frequency": "After 7 winning days ($125 · $250 a day)",
          "Max Payout": "Capped per request: 25K $750 → $1,250 · 50K $1,500 → $2,500 · min $250 · $500 · buffer $1,000 · $1,500",
          "Activation Fee": "One-time $623 / $997 (EOD build) or $405 / $648 (intraday build), list",
          "Reset Fee": "No resets (buy a new account)",
          "Platforms": "Top One's platform picker at checkout (not listed separately for X-ZERO)",
          "Promo Code": "CHAMP",
          "Notes": "LaunchPad LP-05 limited release: 1,246 of 1,500 accounts left on Dec 29, 2026 · the intraday build trails in real time, unrealized profit included, until the first approved payout · max 1 · 2 minis, no scaling · up to 3 LaunchPad accounts, all the same size"
        }
      }
    ],
    "note": "Top One Futures runs four core paths plus limited LaunchPad releases, all paying a flat 90% split on sim-funded accounts (Pre-Live and Live accounts pay 80/20): Elite Access (one-time $39 evaluation per Top One's help center, minimum 1 day with 30 days to pass, no daily loss limit in the eval but a $500–$1,750 funded DLL, payouts after 5 profitable days; Intraday and Static variants), Elite Daily (evaluation with daily payouts, 40% eval consistency), Instant Sim Funded (skip the eval for a one-time fee, 20% consistency, EOD-trailing drawdown) and Ignite (one-time instant funding, 15% consistency, 10 copy-trade accounts). Top One's checkout sold Elite Daily as a one-time fee by default on Dec 29, 2026, while its help center still describes a monthly subscription; Elite Daily evaluation resets now follow the current evaluation price. LaunchPad: X-Ultra and X-Daily Spark are sold out and LP-04 X-HYPER is no longer sold; the current release, LP-05 X-ZERO (25K/50K, instant funded, no consistency rule, hard DLL $750 / $1,500, up to 3 accounts of one size), had 1,246 of 1,500 accounts left on Dec 29, 2026. Account limits are per household and per category (Elite Access 10, Elite Daily 5, Instant 5 or 3, Ignite 10), all accounts in a category the same size, inside a firm-wide cap of 60 purchases per rolling 30 days (resets and free buy-one-get-one accounts count). Copy trading only between accounts of the same type and size and never with another person; the master account can sit at Top One or another firm as long as every account is yours. The No-DLL add-on was discontinued on Nov 30, 2026 (earlier buyers keep it). Every account closes trades at 4:10 PM ET (4:00 PM Friday), bans bots and needs trades held over 10 seconds; 14 days without trading is a hard breach. Payouts go through Rise only. New Live accounts run on Rithmic with CME Level 2 data at $175 a month, and a Pre-Live or Live breach starts a 3-week cooling-off period. Top One's November sale terms have ended; its own holiday sale runs through Dec 31, 2026 (while it runs, the Elite Access cap rises from 10 to 20 accounts), and a January promotion is already set up in its checkout for Jan 1-31. Prices shown are list. Use code CHAMP at checkout, where Top One shows the price with it before you open an account. Runs on Tradovate, NinjaTrader, BlackArrow, WealthCharts, Hyperprop and DeepCharts (TradingView via Tradovate)."
  },
  "my-funded-futures": {
    "slug": "my-funded-futures",
    "lastAudited": "2026-12-29",
    "country": "US",
    "maxAllocation": "$150K",
    "platformsList": ["NinjaTrader","Tradovate","TradingView","Quantower","Hyperprop","Volumetrica","DeepChart","ATAS"],
    "payoutTotal": "$300M+",
    "payoutCount": "25,000+",
    "payoutAvg": "$3,200",
    "payoutLargest": "$42K",
    "payoutMedianTime": "6–12 business hours",
    "name": "My Funded Futures",
    "initials": "MF",
    "logo": "/logos/myfunded.png",
    "logoText": "MF",
    "affiliateUrl": "https://www.myfundedfutures.com/challenge?ref=5148&code=champ",
    "type": "Rapid · Rapid EOD · Pro · Builder · Signature",
    "tagline": "Rapid · Rapid EOD · Pro · Builder · Signature — No activation fee",
    "badge": "new",
    "featured": false,
    "live": true,
    "tags": ["fast-payout", "no-dll", "evaluation"],
    "filters": ["evaluation", "beginner", "fast-payout", "nodll"],
    "promo": {
      "code": "CHAMP",
      "discount": "See pricing"
    },
    "offerLine": "Use Code CHAMP",
    "offerSub": "Rapid · Rapid EOD · Pro · Builder · Signature — no DLL by default on Rapid, Rapid EOD and Pro, no activation fee",
    "summary": "My Funded Futures runs five plans, all one-time purchases with no activation fee: Rapid (daily payouts, 90/10, intraday trailing once funded; an optional DLL version costs less), Rapid EOD (25K/50K, daily payouts with end-of-day drawdown in funded; an optional DLL version costs less), Pro (payouts every 14 days, 80/20, redesigned on Nov 23, 2026 with one sim-funded Pro per size), Builder (25K-150K eval, 48-hour payouts and a five-payout ladder to a real Live account at Blue Row Capital) and Signature (formerly Studio: 5K-20K micros-only accounts with a static drawdown and payouts any time, on Hyperprop or Tradovate). Rapid, Rapid EOD and Pro have no daily loss limit by default (Builder has a soft daily pause). Traders who have passed an MFF evaluation or held a sim-funded account (within the last 12 months, per MFF's plan page) can also buy Studio Instant, a straight-to-sim-funded 5K or 10K account. Every one-time account can be closed after 7 days without a trade. Through our link MFF fills in code CHAMP at checkout.",
    "highlights": ["No DLL on Rapid & Pro", "No Activation Fee", "Daily Payouts (Rapid)"],
    "bestFor": ["No DLL on Rapid & Pro", "No Activation Fee", "Frequent Payouts"],
    "stats": [
      ["Code", "CHAMP"],
      ["Plans", "Rapid · Rapid EOD · Pro · Builder · Signature"],
      ["DLL", "None by default (Builder: soft pause)"]
    ],
    "boxPreviews": {
      "deal": "Use code CHAMP at checkout · one-time plans, no activation fee",
      "programs": "Rapid (daily) · Rapid EOD (daily, EOD drawdown) · Pro (every 14 days) · Builder (path to live) · Signature (micros, static drawdown)",
      "rules": "No DLL by default on Rapid, Rapid EOD & Pro · no activation fee · 7-day inactivity rule on every plan",
      "payouts": "Daily (Rapid / Rapid EOD) · every 14 days (Pro) · every 48h (Builder sim) · any time (Signature)"
    },
    "boxMore": {
      "deal": "Use code CHAMP at checkout (through our link MFF fills it in automatically). All plans are one-time purchases (no monthly renewals since Aug 2026) with no activation fee. List one-time pricing, Dec 29, 2026: Rapid $145 / $209 / $356 / $463 (25K-150K; DLL version $100 / $150 / $250 / $359) · Rapid EOD $162 / $275 (25K/50K; DLL version $145 / $200) · Pro $265 / $401 / $557 (50K-150K; Pro 50K One-Day $379) · Builder $105 / $153 / $282 / $398 (25K-150K; 50K $1,500-MLL version $125) · Signature $125 / $233 / $467 on Hyperprop, $140 / $248 / $482 on Tradovate (5K / 10K / 20K). MFF stopped taking crypto payments on Dec 11, 2026. Always verify current checkout pricing.",
      "programs": "RAPID — daily payouts · 25K-150K · 90/10 · EOD in eval, intraday trailing once funded (locks after a $100 buffer) · 2-day pass · 50% eval consistency · optional DLL version\\nRAPID EOD — 25K/50K · daily payouts but EOD drawdown in funded (no intraday trail) · 90/10 · 4-day pass · 30% eval consistency · optional DLL version\\nPRO — payouts every 14 days · 50K-150K · 80/20 · up to $100K in sim payouts per user · one sim-funded Pro per size since Nov 23, 2026 · no Tier-1 news · 2-day pass\\nBUILDER — 25K-150K eval · EOD trailing · 48-hour payouts · 80/20 · five-payout ladder to a real Live account at Blue Row Capital\\nSIGNATURE — 5K / 10K / 20K · micros only · static drawdown · no DLL · no consistency · payouts any time · Hyperprop or Tradovate · formerly Studio\\nSTUDIO INSTANT — straight to sim funded · 5K / 10K · only for traders who have passed an MFF evaluation or held a sim-funded account",
      "rules": "Rapid / Rapid EOD / Pro: NO DLL by default (Rapid and Rapid EOD sell optional DLL versions; Builder carries a per-size soft pause: $600 / $1,000 / $1,750 / $2,500), NO activation fee\\nRAPID: 2 min days · 50% eval consistency · min payout $500 · contracts 3 / 5 / 8 / 10 minis (50K sim-funded accounts bought from Dec 8, 2026: 4) · DLL version $500 / $1,000 / $1,750 / $2,500\\nRAPID EOD: 4 min days · 30% eval consistency · min payout $500 · contracts 2 / 3 minis\\nPRO: 2 min days · 50% eval consistency · max contracts 3 / 6 / 9 mini · no Tier-1 news when funded · min payout $1,000\\nBUILDER: 1-day pass · no eval consistency · 50% consistency at payout stage · min 2 qualifying days per cycle · news unrestricted · contracts 2 / 4 / 6 / 9 minis\\nSIGNATURE: static drawdown · no DLL · no consistency · micros only (5 / 10 / 20) · news allowed · 90/10 or 95/5 split upgrades at checkout\\nALL PLANS: 7 days without a trade can close the account (sim-funded profits forfeited) · positions auto-close at 4:10 PM ET · no HFT · no hedging\\nACCOUNTS: no current MFF page states an evaluation cap · Rapid sim funded since Dec 8, 2026: 3 non-DLL plans and 5 DLL plans per MFF's help center (its Rapid plan page still shows 5 if all 25K/50K, 3 if any 100K/150K) · Pro 1 per size · Builder 1 sim-funded (2 on 25K) · Rapid EOD 3 · Signature 1 · copy trading allowed across your own accounts",
      "payouts": "RAPID / RAPID EOD: daily · first payout 24h after first trade once the buffer ($1,100 / $2,100 / $3,100 / $4,600) is cleared · min payout $500 · no per-payout cap stated (Rapid EOD: explicitly none) · $10K net profit in one day on Rapid auto-moves you Live (excess that day forfeited)\\nPRO: every 14 calendar days from first trade · buffer $2,100 / $3,100 / $4,600 (must be cleared before any payout) · min payout $1,000 · $100K sim payout cap per user · 3 consecutive payouts, the $100K cap or $20K profit triggers a Live review\\nBUILDER (sim): first request 48h after first trade · buffer $1,100 / $2,100 / $3,100 / $4,600 · min payout $250 / $500 / $1,000 / $1,500 · max $1,000 / $2,000 / $3,000 / $4,500 per cycle · 5 approved payouts unlocks a real Live account at Blue Row Capital (daily payouts, 80/20, EOD trailing, live DLL $600 / $1,000 / $1,750 / $2,500, no consistency)\\nSIGNATURE: any time, no buffer · min $100 / $250 / $250 · sim daily profit cap $2,500 / $5,000 / $10,000 · 80/20 (90/10 or 95/5 with a checkout upgrade; 90/10 live)\\nMoving live: up to $5,000 of sim profit is held in a Reserve and paid as a bonus later · Rapid accounts bought from Dec 14, 2026 can't withdraw buffer funds on moving live with fewer than 30 trading days (100% with 30 or more)\\nBLUE ROW DESK: sim-funded accounts bought from Dec 23, 2026 get an invitation at the 10th payout; after it every sim-funded account closes and only Eval to Live plans can be bought, permanently"
    },
    "programs": [
      "Funded Futures Rapid — daily payouts · 25K-150K · 90/10 · intraday trailing once funded · no DLL by default (optional DLL version) · no activation fee",
      "Rapid EOD — 25K/50K · daily payouts with end-of-day drawdown in funded · 90/10 · no DLL by default (optional DLL version)",
      "Funded Futures Pro — payouts every 14 days · 50K-150K · 80/20 · up to $100K in sim payouts per user · one sim-funded Pro per size",
      "Builder — 25K-150K eval · 48-hour payouts · 80/20 · five-payout ladder to a real Live account",
      "Signature — 5K / 10K / 20K · micros only · static drawdown · no DLL or consistency rule · payouts any time · Hyperprop or Tradovate",
      "Studio Instant — straight to sim funded (5K / 10K), sold only to traders who have passed an MFF evaluation or held a sim-funded account"
    ],
    "rules": [
      "All plans: NO activation fee; no daily loss limit by default on Rapid, Rapid EOD and Pro (Rapid's optional DLL version, $100 / $150 / $250 / $359 since early December 2026, carries a $500 / $1,000 / $1,750 / $2,500 DLL; Rapid EOD's optional DLL version has a $500 / $1,000 soft pause; Builder carries a per-size soft pause: $600 / $1,000 / $1,750 / $2,500)",
      "Rapid: EOD drawdown in eval, intraday trailing once funded (locks permanently after a $100 buffer or at the first payout), 2-day pass, 50% eval consistency; funded accounts may not trade Tier-1 news; Rapid 50K sim-funded accounts bought from Dec 8, 2026 are capped at 4 minis (the evaluation stays at 5)",
      "Rapid EOD: 25K/50K only, daily payouts but EOD drawdown in the funded stage too, 4-day pass, 30% eval consistency; funded accounts may not trade Tier-1 news",
      "Pro: EOD trailing, 80/20, payouts every 14 days up to $100K in sim payouts per user, no Tier-1 news trading; since Nov 23, 2026 one sim-funded Pro per size, and the funded MLL moves to start + $100 and stays static after the first payout",
      "Builder: 25K-150K, EOD trailing, 48-hour payouts, five approved sim payouts unlock a real Live account at Blue Row Capital; a 50K version with a $1,500 MLL costs $125",
      "Signature: 5K / 10K / 20K, micros only, static drawdown, no DLL, no consistency rule, payouts any time; 1 Signature account at a time; sold on Hyperprop or on Tradovate ($15 more), with optional 90/10 or 95/5 split upgrades at checkout since Dec 17, 2026",
      "Funded consistency: none on Rapid, Rapid EOD, Pro and Signature; 50% at Builder's payout stage",
      "Every one-time account can be closed after 7 calendar days without a trade (sim-funded profits are forfeited); positions auto-close at 4:10 PM ET; HFT and hedging of any kind are banned",
      "Studio Instant: straight-to-sim-funded 5K ($195 Hyperprop / $210 Tradovate) and 10K ($395 / $410), static intraday MLL $200 / $400 (open P&L counts), 4 / 8 micros, daily cap $2,000 / $4,000, $50 minimum payout, 80/20; only for traders who passed an MFF evaluation or held a sim-funded account (MFF's plan page says within 12 months)",
      "Live accounts can't be refused, and they pay CME professional data, commissions and platform fees from the balance; MFF stopped accepting crypto payments on Dec 11, 2026"
    ],
    "payouts": [
      "Rapid / Rapid EOD: daily once the buffer is cleared ($1,100 / $2,100 / $3,100 / $4,600), min payout $500, no per-payout cap stated",
      "Pro: every 14 calendar days from first trade, min payout $1,000, $100K sim payout cap per user (on moving live up to $5,000 goes into a Reserve; the rest above the cap is forfeited)",
      "Builder (sim): first request 48h after first trade, min $250 / $500 / $1,000 / $1,500, max $1,000 / $2,000 / $3,000 / $4,500 per cycle; 5 payouts → real Live account",
      "Signature: payouts any time with no buffer, minimum $100 / $250 / $250, sim daily profit cap $2,500 / $5,000 / $10,000, 80/20 (90/10 once live)",
      "Live triggers: Rapid — $10K net profit in one day (automatic) or risk-team review; Pro — 3 consecutive payouts, reaching the $100K cap or $20K profit (review); Builder — 5 approved payouts; Signature — 5 approved payouts or $5,000 requested",
      "Blue Row Desk (from Dec 23, 2026): sim-funded accounts bought on or after Dec 23 get an invitation at the 10th payout, with Reserve caps of $1,000 / $2,000 / $3,000 / $4,500 for up to two accounts; accepting means going live at Blue Row Capital (90/10, no DLL), declining pays 50% of the Reserve; either way every sim-funded account closes (unpaid profit outside the Reserve is forfeited) and from then on only Eval to Live plans can be bought, permanently (MFF Terms §30)",
      "Rapid Reserve (accounts bought from Dec 14, 2026): buffer funds can't be withdrawn on moving live with fewer than 30 trading days, and 100% can with 30 or more"
    ],
    "platforms": ["NinjaTrader", "Tradovate", "TradingView", "Quantower", "Hyperprop", "Volumetrica", "DeepChart", "ATAS"],
    "warning": "MFF keeps changing its plans: in December 2026 it added a cheaper Rapid DLL version, capped new Rapid 50K sim-funded accounts at 4 minis, put Signature on Tradovate and added Blue Row Desk, which after the 10th payout closes every sim-funded account and limits you to Eval to Live plans for good. Live accounts can't be refused. All plans are one-time purchases, and any account can be closed after 7 days without a trade. Always confirm current plan availability and checkout pricing.",
    "plansDetailed": [
      {
        "name": "Funded Futures Rapid",
        "featured": true,
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Price (list, one-time)", "$145 / $209 / $356 / $463"],
          ["DLL Version (optional)", "$100 / $150 / $250 / $359 one-time · DLL $500 / $1,000 / $1,750 / $2,500 in eval and sim funded (MFF doesn't say whether it is a soft pause or a breach)"],
          ["Profit Target", "$1,500 / $3,000 / $6,000 / $9,000"],
          ["Max Drawdown", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Drawdown Type", "EOD (Eval) → Intraday Trailing (Funded), locks after $100 buffer or at the first payout"],
          ["Daily Loss Limit", "None by default (optional DLL version)"],
          ["Min Trading Days", "2"],
          ["Consistency (Eval)", "50%"],
          ["Consistency (Funded)", "None"],
          ["Max Contracts", "3 / 5 / 8 / 10 minis (30 / 50 / 80 / 100 micros) · Rapid 50K sim-funded accounts bought from Dec 8, 2026: 4 minis (40 micros)"],
          ["Profit Split", "90% / 10%"],
          ["Payout Frequency", "Daily"],
          ["Minimum Payout", "$500"],
          ["Activation Fee", "$0"],
          ["Reset Fee", "$145 / $209 / $356 / $463 (MFF's catalog sets resets equal to list)"],
          ["Platforms", "NinjaTrader · Tradovate · TradingView · Quantower · Hyperprop · Volumetrica · DeepChart · ATAS"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "Rapid EOD",
        "rules": [
          ["Account Sizes", "25K / 50K"],
          ["Price (list, one-time)", "$162 / $275"],
          ["DLL Version (optional)", "$145 / $200 one-time · $500 / $1,000 soft-pause DLL in eval and funded (resets 6 PM ET)"],
          ["Profit Target", "$1,500 / $3,000"],
          ["Max Drawdown", "$1,000 / $2,000"],
          ["Drawdown Type", "End-of-Day (Eval & Funded) — no intraday trail"],
          ["Daily Loss Limit", "None by default"],
          ["Min Trading Days", "4"],
          ["Consistency (Eval)", "30%"],
          ["Consistency (Funded)", "None"],
          ["Max Contracts", "2 / 3 minis (20 / 30 micros)"],
          ["Profit Split", "90% / 10%"],
          ["Payout Frequency", "Daily"],
          ["Minimum Payout", "$500"],
          ["Activation Fee", "$0"],
          ["Reset Fee", "$162 / $275 (DLL version $145 / $200)"],
          ["Platforms", "NinjaTrader · Tradovate · TradingView · Quantower · Hyperprop · Volumetrica · DeepChart · ATAS"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "Funded Futures Pro",
        "rules": [
          ["Account Sizes", "50K / 100K / 150K"],
          ["Price (list, one-time)", "$265 / $401 / $557"],
          ["Profit Target", "$3,000 / $6,000 / $9,000"],
          ["Max Drawdown", "$2,000 / $3,000 / $4,500"],
          ["Drawdown Type", "End-of-Day trailing · funded MLL moves to start + $100 and stays static after the first payout"],
          ["Daily Loss Limit", "None"],
          ["Max Contracts", "3 / 6 / 9 mini (eval) · funded 3 / 6 / 9 minis or the same number of micros"],
          ["Min Trading Days", "2"],
          ["Consistency (Eval)", "50%"],
          ["Consistency (Funded)", "None"],
          ["Profit Split", "80% / 20%"],
          ["Payout Frequency", "Every 14 calendar days from the first trade"],
          ["Minimum Payout", "$1,000"],
          ["Max Payout / Cycle", "$100,000 (sim payout cap per user; on moving live up to $5,000 goes into a Reserve, the rest above the cap is forfeited)"],
          ["Payout Buffer", "$2,100 / $3,100 / $4,600 (must be cleared before any payout)"],
          ["News Restriction", "No Tier-1 news trading · must trade every 7 days"],
          ["Max Accounts", "1 sim-funded Pro per size (since Nov 23, 2026)"],
          ["Live Transition", "3 consecutive payouts, reaching the $100K cap or $20K profit → risk-team review · live starts at $0 with no DLL"],
          ["Pro 50K One-Day", "$379 list · $4,000 target · $2,000 EOD MLL · no eval consistency · 1-day minimum"],
          ["Activation Fee", "$0"],
          ["Reset Fee", "$265 / $401 / $557 (MFF's catalog sets resets equal to list)"],
          ["Platforms", "NinjaTrader · Tradovate · TradingView · Quantower · Hyperprop · Volumetrica · DeepChart · ATAS"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "Builder Plan (path to Live)",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K / 150K"],
          ["Price (list, one-time)", "$105 / $153 / $282 / $398"],
          ["50K $1,500-MLL Version", "$125 · MLL $1,500 (floor $48,500) · buffer $1,600 · otherwise the same rules"],
          ["Profit Target", "$1,500 / $3,000 / $6,000 / $9,000"],
          ["Max Drawdown (EOD trailing)", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Daily Loss Limit (soft pause)", "$600 / $1,000 / $1,750 / $2,500"],
          ["Min Days to Pass", "1"],
          ["Consistency (Eval)", "None"],
          ["Consistency (Payout stage)", "50%"],
          ["Max Contracts", "2 / 4 / 6 / 9 minis (20 / 40 / 60 / 90 micros)"],
          ["Profit Split", "80% / 20%"],
          ["Payout Frequency (Sim)", "First request 48h after first trade · 2 trading days + net profit per cycle"],
          ["Payout Buffer", "$1,100 / $2,100 / $3,100 / $4,600"],
          ["Minimum Payout", "$250 / $500 / $1,000 / $1,500"],
          ["Max Payout / Cycle", "$1,000 / $2,000 / $3,000 / $4,500"],
          ["Max Sim-Funded Accounts", "1 per user (2 on 25K)"],
          ["Activation Fee", "$0 (one-time, no renewal)"],
          ["Reset Fee", "$105 / $153 / $282 / $398 (MFF's catalog sets resets equal to list)"],
          ["Path to Live", "5 approved sim payouts → real Live account at Blue Row Capital (daily payouts, 80/20, EOD trailing, live DLL $600 / $1,000 / $1,750 / $2,500, no consistency)"],
          ["Platforms", "NinjaTrader · Tradovate · TradingView · Quantower · Hyperprop · Volumetrica · DeepChart · ATAS"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "Signature",
        "rules": [
          ["Account Sizes", "5K / 10K / 20K"],
          ["Price (list, one-time)", "$125 / $233 / $467 on Hyperprop (MFF's plan page and checkout)"],
          ["Price on Tradovate (list)", "$140 / $248 / $482 (Tradovate adds a platform fee)"],
          ["Split Upgrades", "90/10 $141 / $262 / $525 · 95/5 $148 / $277 / $555 (Hyperprop; Tradovate $15 more), since Dec 17, 2026"],
          ["Profit Target", "$500 / $1,000 / $2,000"],
          ["Max Drawdown (static)", "$250 / $500 / $1,000 (never moves)"],
          ["Daily Loss Limit", "None"],
          ["Min Trading Days", "1 (plan page; the help article says none)"],
          ["Consistency", "None (eval or funded)"],
          ["Max Contracts", "Micros only: 5 / 10 / 20"],
          ["Profit Split", "80% / 20% sim by default (90/10 or 95/5 with a checkout upgrade) · 90% / 10% live"],
          ["Payouts", "Any time after closing positions · no buffer · min $100 / $250 / $250"],
          ["Sim Daily Profit Cap", "$2,500 / $5,000 / $10,000 (profit above it is forfeited)"],
          ["Path to Live", "5 approved payouts or $5,000 requested"],
          ["Max Accounts", "1 Signature account at a time (eval or funded)"],
          ["Activation Fee", "$0"],
          ["Reset Fee", "$75 / $140 / $280 on Hyperprop (MFF's catalog)"],
          ["Reset Fee on Tradovate", "$90 / $155 / $295 (upgraded splits: 90/10 $85 / $157 / $315, 95/5 $89 / $166 / $333 on Hyperprop)"],
          ["Platforms", "Hyperprop · Tradovate (Quantower not available)"],
          ["Promo Code", "CHAMP"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "FUNDED FUTURES RAPID",
        "featured": true,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD (eval) · intraday trailing (funded)",
          "Daily Loss Limit": "None by default (optional DLL version: $500 · $1,000 · $1,750 · $2,500)",
          "Min. Trading Days": "2 days to pass",
          "Consistency Rule": "50% eval · none funded",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "Daily",
          "Max Payout": "No per-payout cap stated · buffer $1,100 · $2,100 · $3,100 · $4,600 · $10K day → auto Live",
          "Activation Fee": "FREE · one-time (list $145 · $209 · $356 · $463; DLL version $100 · $150 · $250 · $359)",
          "Reset Fee": "$145 · $209 · $356 · $463",
          "Platforms": "NinjaTrader · Tradovate · TradingView · Quantower · Hyperprop · Volumetrica · DeepChart · ATAS",
          "Promo Code": "CHAMP",
          "Notes": "Funded starts at $0 · intraday trail stops once the max-loss level reaches +$100, or at the first payout · first payout 24h after first trade · min payout $500 · contracts 3 · 5 · 8 · 10 minis (50K sim funded 4 since Dec 8, 2026) · DLL version since Dec 2026"
        }
      },
      {
        "name": "RAPID EOD",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K",
          "Profit Target": "$1,500 · $3,000",
          "Max Drawdown": "$1,000 · $2,000",
          "Drawdown Type": "EOD (eval & funded)",
          "Daily Loss Limit": "None by default (optional DLL version: $500 · $1,000 soft pause)",
          "Min. Trading Days": "4 days to pass",
          "Consistency Rule": "30% eval · none funded",
          "Payout Split": "90% / 10%",
          "Payout Frequency": "Daily",
          "Max Payout": "No cap per payout · buffer $1,100 · $2,100, then $250 · $500 net profit since last payout",
          "Activation Fee": "FREE · one-time (list $162 · $275; DLL version $145 · $200)",
          "Reset Fee": "$162 · $275 (DLL version $145 · $200)",
          "Platforms": "NinjaTrader · Tradovate · TradingView · Quantower · Hyperprop · Volumetrica · DeepChart · ATAS",
          "Promo Code": "CHAMP",
          "Notes": "25K/50K only · daily payouts but EOD drawdown in funded (no intraday trail) · no Tier-1 news when funded · min payout $500 · repriced Nov 10, 2026"
        }
      },
      {
        "name": "FUNDED FUTURES PRO",
        "featured": false,
        "rules": {
          "Account Sizes": "50K · 100K · 150K",
          "Profit Target": "$3,000 · $6,000 · $9,000",
          "Max Drawdown": "$2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD trailing (static at start + $100 after the first payout)",
          "Daily Loss Limit": "None",
          "Min. Trading Days": "2 days to pass",
          "Consistency Rule": "50% eval · none funded",
          "Payout Split": "80% / 20%",
          "Payout Frequency": "Every 14 calendar days (min $1,000)",
          "Max Payout": "$100K in sim payouts per user",
          "Activation Fee": "FREE · one-time (list $265 · $401 · $557)",
          "Reset Fee": "$265 · $401 · $557",
          "Platforms": "NinjaTrader · Tradovate · TradingView · Quantower · Hyperprop · Volumetrica · DeepChart · ATAS",
          "Promo Code": "CHAMP",
          "Notes": "One sim-funded Pro per size (since Nov 23, 2026) · no Tier-1 news when funded · max contracts 3/6/9 mini · buffer $2,100/$3,100/$4,600 (cleared before any payout) · $100K sim payout cap per user · 3 payouts, the $100K cap or $20K profit → Live review · trade every 7 days · Pro 50K One-Day: $379, $4,000 target, 1-day minimum"
        }
      },
      {
        "name": "BUILDER PLAN",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K · 150K",
          "Profit Target": "$1,500 · $3,000 · $6,000 · $9,000",
          "Max Drawdown": "$1,000 · $2,000 · $3,000 · $4,500",
          "Drawdown Type": "EOD trailing",
          "Daily Loss Limit": "$600 · $1,000 · $1,750 · $2,500 (soft pause)",
          "Min. Trading Days": "1 day to pass",
          "Consistency Rule": "None eval · 50% at payout",
          "Payout Split": "80% / 20%",
          "Payout Frequency": "2 trading days per cycle (first request 48h after first trade)",
          "Max Payout": "$1,000 · $2,000 · $3,000 · $4,500 per cycle",
          "Activation Fee": "FREE · one-time (list $105 · $153 · $282 · $398)",
          "Reset Fee": "$105 · $153 · $282 · $398",
          "Platforms": "NinjaTrader · Tradovate · TradingView · Quantower · Hyperprop · Volumetrica · DeepChart · ATAS",
          "Promo Code": "CHAMP",
          "Notes": "5 sim payouts → real Live account at Blue Row Capital · min payout $250 / $500 / $1,000 / $1,500 · 1 sim-funded Builder per user (2 on 25K) · 50K $1,500-MLL version $125"
        }
      },
      {
        "name": "SIGNATURE",
        "featured": false,
        "rules": {
          "Account Sizes": "5K · 10K · 20K",
          "Profit Target": "$500 · $1,000 · $2,000",
          "Max Drawdown": "$250 · $500 · $1,000",
          "Drawdown Type": "Static",
          "Daily Loss Limit": "None",
          "Min. Trading Days": "1",
          "Consistency Rule": "None",
          "Payout Split": "80% / 20% (90/10 or 95/5 upgrade at checkout; 90% / 10% live)",
          "Payout Frequency": "Any time (no buffer)",
          "Max Payout": "Sim daily profit cap $2,500 · $5,000 · $10,000 · min $100 · $250 · $250",
          "Activation Fee": "FREE · one-time (list $125 · $233 · $467)",
          "Reset Fee": "$75 · $140 · $280 on Hyperprop (MFF's catalog)",
          "Platforms": "Hyperprop · Tradovate",
          "Promo Code": "CHAMP",
          "Notes": "Formerly Studio · micros only (5 · 10 · 20) · 1 Signature account at a time · Tradovate list $140 · $248 · $482 · 90/10 and 95/5 split upgrades since Dec 17, 2026"
        }
      }
    ],
    "note": "My Funded Futures runs five plans, all one-time purchases (no monthly renewals since Aug 2026) with no activation fee: Rapid (daily payouts, 90/10, EOD drawdown in eval then intraday trailing once funded — locks after a $100 buffer or at the first payout; optional DLL version), Rapid EOD (25K/50K — daily payouts but end-of-day drawdown in the funded stage too, 4-day pass, 30% eval consistency; repriced to $162 / $275 on Nov 10, 2026, with an optional DLL version at $145 / $200), Pro (payouts every 14 days, 80/20, up to $100K in sim payouts per user, no Tier-1 news trading; redesigned on Nov 23, 2026 with one sim-funded Pro per size and a static MLL after the first payout), Builder (25K-150K eval, 48-hour sim payouts and a five-payout ladder to a real Live account at Blue Row Capital) and Signature (formerly Studio: 5K / 10K / 20K, micros only, static drawdown, no DLL or consistency rule, payouts any time, 1 account at a time). Rapid, Rapid EOD and Pro carry no daily loss limit by default (Builder has a per-size soft pause, $600–$2,500). Account limits: no current MFF page states an evaluation cap; for Rapid, MFF's help center allows 3 sim-funded non-DLL plans and 5 DLL plans from Dec 8, 2026, while its Rapid plan page still shows 5 if all are 25K/50K and 3 if any is 100K/150K; Pro 1 per size, Builder 1 sim-funded account per user (2 on 25K), Rapid EOD 3 and Signature 1; copy trading is allowed across your own accounts (Tradesyncer, Tradovate group trading), copying other traders is not. Every one-time account can be closed after 7 days without a trade (sim-funded profits are forfeited); positions auto-close at 4:10 PM ET; HFT and hedging are banned. On moving live, up to $5,000 of sim profit is held in a Reserve and paid as a bonus later; live accounts can't be refused. December 2026 changes: Rapid gained an optional DLL version ($100 / $150 / $250 / $359), Rapid 50K sim-funded accounts bought from Dec 8 are capped at 4 minis, Signature is sold on Tradovate too with 90/10 and 95/5 split upgrades, Pro buffers must be cleared before any payout, crypto payments stopped on Dec 11, and Blue Row Desk (from Dec 23) invites sim-funded traders at the 10th payout, after which every sim-funded account closes and only Eval to Live plans can be bought. Studio Instant sells straight-to-sim-funded 5K and 10K accounts, but only to traders who have passed an MFF evaluation or held a sim-funded account. MyFunded Perpetuals is a separate company and isn't covered here. Use code CHAMP at checkout; through our link MFF fills it in automatically."
  },
  "fundednext": {
    "slug": "fundednext",
    "lastAudited": "2026-12-29",
    "country": "AE",
    "maxAllocation": "$150K",
    "platformsList": ["NinjaTrader","Tradovate","TradingView"],
    "payoutTotal": "$453M+",
    "payoutCount": "—",
    "payoutAvg": "—",
    "payoutLargest": "—",
    "payoutMedianTime": "24 hours",
    "name": "FundedNext",
    "initials": "FN",
    "logo": "/logos/fundednext.png",
    "logoText": "FN",
    "affiliateUrl": "https://fundednext.com/?fpr=CHAMP",
    "type": "Flex · Rapid · Direct",
    "tagline": "Flex · Rapid (Pro / Daily) · Direct",
    "badge": "new",
    "featured": true,
    "live": true,
    "tags": ["fast-payout","no-dll","high-split"],
    "filters": ["evaluation","fast-payout","nodll"],
    "promo": { "code": "CHAMP", "discount": "See pricing" },
    "offerLine": "Use Code CHAMP",
    "offerSub": "Flex · Rapid (Pro / Daily) · Direct",
    "summary": "FundedNext brings its track record ($453M+ paid across all of its programs) to futures with three core account types, all one-time fees with no activation fee. Flex pays a 95% reward share with no daily loss limit; Rapid passes in a single day with a Pro option (no DLL by default, rewards every 3 days) or a Daily option (daily rewards, no consistency rule); Direct (50K / 100K / 150K) skips the challenge. All three use end-of-day trailing drawdown, allow news trading (straddle orders have been banned since Dec 18, 2026) and run on NinjaTrader, Tradovate and TradingView; positions must be closed by 3:10 PM CT. Use code CHAMP at checkout: FundedNext's help center says partner codes like CHAMP match 'the best available official FundedNext discount'.",
    "highlights": ["Up to 95% Split", "1-Day Pass (Rapid)", "No DLL on Flex"],
    "bestFor": ["High Profit Split", "Fast Funding", "News Trading"],
    "stats": [
      ["Account Types", "3 · Flex / Rapid / Direct"],
      ["Top Split", "95% (Flex)"],
      ["Code", "CHAMP"]
    ],
    "boxPreviews": {
      "deal": "Code CHAMP at checkout · one-time fee",
      "programs": "Flex, Rapid (Pro or Daily), Direct (no challenge)",
      "rules": "EOD trailing max loss · no DLL on Flex or Rapid Pro (by default) · 40% consistency (challenge: Flex · funded: Rapid Pro) · Direct 20%",
      "payouts": "Flex 95% split · Rapid and Direct 90% · payouts within 24h"
    },
    "boxMore": {
      "deal": "Use code CHAMP at checkout. FundedNext's help center (helpfutures.fundednext.com, Referral Codes, Links & Campaigns) says partner codes like CHAMP match 'the best available official FundedNext discount'; we haven't confirmed CHAMP's amount at checkout. FundedNext's Flex offer article (Dec 15, 2026) says its offer prices apply with either an official coupon or a partner coupon. FundedNext Futures charges a one-time fee with no activation fee. Its offer prices for a new futures user's first purchase, per its help center on Dec 29, 2026: Flex 50K $74.99, Rapid 25K $64.99 and Direct 50K $129.99; later purchases cost more. Reward share up to 95% on Flex.",
      "programs": "FLEX — 50K-150K · one-time fee · challenge, then funded · 5 benchmark days before every withdrawal · 95% split\nRAPID — 25K-100K · 1-day pass · choose Pro (no DLL by default, rewards every 3 days) or Daily (daily rewards, no consistency rule)\nDIRECT — 50K / 100K / 150K · no challenge · 20% perpetual consistency · 90% split",
      "rules": "Flex challenge (50K-150K): Profit target $2,500 / $5,000 / $8,000 · EOD max loss $1,500 / $2,500 / $4,000 · no DLL · 40% consistency\nRapid challenge (25K-100K): 1 day to pass · Profit target $1,500 / $3,000 / $5,000 · EOD max loss $1,000 / $2,000 / $2,500 · Pro no DLL (optional add-on) / Daily has DLL\nDirect (50K-150K): no challenge · EOD max loss $2,000 / $3,500 / $5,000 · soft DLL $1,000 / $2,000 / $3,000 · 20% consistency\nAll: flat by 3:10 PM CT · 30 days without a trade breaches an account (Direct 7; paused Dec 22, 2026 to Jan 4, 2027) · micro-scalping profit can be deducted · straddle orders banned since Dec 18, 2026",
      "payouts": "Flex funded: 5 benchmark days · $500 min cycle profit · 95% split · withdraw 50% of profit up to $1,500 / $2,500 / $4,000\nRapid funded: 90% split · Pro rewards every 3 days / Daily rewards daily · max $600 / $1,000 / $2,000 (withdrawals 1-3) then $850 / $1,250 / $2,500 (4-5)\nDirect: 90% split · buffer $2,100 / $3,600 / $5,100 · withdrawals $800-$1,200 (50K), $1,500-$2,000 (100K), $2,000-$2,500 (150K)\nFlex, Rapid and Direct accounts conclude after 5 rewards\nWithdrawal methods since Dec 4, 2026: USDT / USDC $250-$1,000 · RiseWorks $250 min, no max · card $250-$3,000 · bank transfer $1,000-$50,000 · FNmarkets $250 min · processing fee of up to 3.5%"
    },
    "programs": [
      "Flex — challenge, then a funded account with 5 benchmark days before every withdrawal, 95% reward share (50K-150K)",
      "Rapid — 1-day pass, choose Pro (no DLL by default) or Daily (daily payouts), 90% share (25K-100K)",
      "Direct — no challenge, 20% perpetual consistency, 90% share (50K-150K)"
    ],
    "rules": [
      "Pricing (list, one-time · FundedNext help center, Dec 15-18, 2026): Flex $141.99 / $273.99 / $490.99 (50K-150K; offer $74.99 / $144.99 / $259.99 on a new futures user's first purchase, then $84.99 / $159.99 / $289.99); Rapid $125.99 / $299.99 / $483.99 (25K-100K; offer $64.99 / $149.99 / $249.99 on a new futures user's first purchase, then $74.99 / $174.99 / $289.99 for Pro or $74.99 / $179.99 / $289.99 for Daily); Direct $249.99 / $516.99 / $666.99 since Dec 18, 2026 (50K-150K; offer $129.99 / $269.99 / $349.99 for new users, then $149.99 / $309.99 / $399.99)",
      "Reset fees (challenge phase only): Flex $82.99 / $157.99 / $284.99; Rapid Pro $72.99 / $172.99 / $287.99 ($52.99 / $132.99 / $237.99 with the DLL add-on); Rapid Daily $72.99 / $177.99 / $287.99; Direct has no reset",
      "Drawdown: end-of-day trailing max loss on Flex, Rapid and Direct, locking at the starting balance + $100",
      "Daily loss limit: none on Flex; none on Rapid Pro unless you buy the DLL add-on ($500 / $1,000 / $1,250, which lowers the price); Rapid Daily $500 / $1,000 / $1,250; Direct $1,000 / $2,000 / $3,000 (soft)",
      "Consistency: 40% during the challenge on Flex; Rapid Pro's 40% applies in the funded stage only; Rapid Daily has none; Direct uses a 20% perpetual rule",
      "News trading: allowed on all account types, but straddle orders (buy and sell stops or limits placed on both sides of price, for example before NFP) are banned since Dec 18, 2026; all positions must be closed by 3:10 PM CT (no overnight or weekend holds)",
      "Inactivity: 30 days without a trade breaches an account (Direct: 7 days), paused for every futures account from Dec 22, 2026 to Jan 4, 2027 (counting resumes Jan 5); profit from micro-scalping (trades closed within 10 seconds) can be deducted",
      "Prohibited: HFT, grid trading, hedging with correlated instruments, latency arbitrage, trading within 2% of a CME price limit, straddle orders, wash trading, spoofing or layering, exploiting simulated execution, tick scalping, coordinated hedging and account rolling"
    ],
    "payouts": [
      "Flex: 95% reward share, 5 benchmark days, $500 minimum cycle profit, $250 minimum withdrawal",
      "Rapid Pro: 90% share, rewards every 3 days; Rapid Daily: 90% share, daily rewards; both cap withdrawals at $600 / $1,000 / $2,000 (1-3) then $850 / $1,250 / $2,500 (4-5), $250 minimum",
      "Direct: 90% share, withdrawals of $800 / $1,500 / $2,000 minimum and $1,200 / $2,000 / $2,500 maximum (50K-150K); the 20% best-day rule means at least 5 trading days per withdrawal in practice",
      "Flex, Rapid and Direct accounts conclude after 5 rewards; 15 rewards can put you in FundedNext's live review pool",
      "Processing: FundedNext says 99.99% of payouts are processed within 24 hours (4-hour average)",
      "Withdrawal methods (since Dec 4, 2026): USDT or USDC $250-$1,000 per withdrawal, RiseWorks $250 minimum with no maximum, card $250-$3,000, bank transfer $1,000-$50,000 (not in every country), FNmarkets $250 minimum; a processing fee of up to 3.5% applies, and crypto is capped at $200 in some countries"
    ],
    "platforms": ["NinjaTrader · Tradovate · TradingView"],
    "warning": "FundedNext's offer prices are for a new futures user's first purchase (its own price table still labels Flex's as the first 2 purchases), so later purchases cost more. Direct was repriced on Dec 18, 2026. Since Dec 4, 2026 withdrawals carry a processing fee of up to 3.5% and per-method caps (crypto $1,000 a withdrawal). Legacy is no longer listed for sale. The $453M+ payout figure reflects FundedNext's published total across all of its programs, not futures alone.",
    "plansDetailed": [
      {
        "name": "FLEX",
        "featured": true,
        "rules": [
          ["Account Sizes", "50K / 100K / 150K"],
          ["One-Time Fee", "$74.99 / $144.99 / $259.99 (offer, a new futures user's first purchase per FundedNext's Dec 15 offer article, though its price table still says first 2 purchases; $84.99 / $159.99 / $289.99 after; list $141.99 / $273.99 / $490.99)"],
          ["Profit Target", "$2,500 / $5,000 / $8,000"],
          ["Max Loss Limit (EOD)", "$1,500 / $2,500 / $4,000 (locks at $50,100 / $100,100 / $150,100)"],
          ["Daily Loss Limit", "None"],
          ["Buffer Required", "None"],
          ["Consistency (Challenge)", "40%"],
          ["News Trading", "Allowed"],
          ["Max Contracts", "3 mini (30 micro) / 5 mini (50 micro) / 8 mini (80 micro)"],
          ["Benchmark Days (Funded)", "5"],
          ["Daily Benchmark (Funded)", "$200 / $200 / $250"],
          ["Min Cycle Profit", "$500"],
          ["Consistency (Funded)", "None"],
          ["Max Withdrawal", "50% of profit up to $1,500 / $2,500 / $4,000 ($250 min; account concludes after 5 rewards)"],
          ["Reset Fee", "$82.99 / $157.99 / $284.99 (challenge only)"],
          ["Reward Share", "95%"],
          ["Platforms", "NinjaTrader · Tradovate · TradingView"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "RAPID — Pro Plan",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K"],
          ["One-Time Fee", "$64.99 / $149.99 / $249.99 (offer, a new futures user's first purchase; $74.99 / $174.99 / $289.99 after; list $125.99 / $299.99 / $483.99)"],
          ["Days to Pass", "1"],
          ["Profit Target", "$1,500 / $3,000 / $5,000"],
          ["Max Loss Limit (EOD)", "$1,000 / $2,000 / $2,500 (locks at $25,100 / $50,100 / $100,100)"],
          ["Daily Loss Limit", "None (optional add-on: $500 / $1,000 / $1,250, takes $20 / $40 / $50 off the price)"],
          ["Consistency (Challenge)", "None"],
          ["News Trading", "Allowed"],
          ["Max Contracts", "2 mini (20 micro) / 4 mini (40 micro) / 6 mini (60 micro)"],
          ["Rewards (Funded)", "Every 3 days ($500 profit in the cycle + 40% consistency)"],
          ["Min Withdrawal", "$250 (all sizes)"],
          ["Max Withdrawal", "$600 / $1,000 / $2,000 (withdrawals 1-3) · $850 / $1,250 / $2,500 (4-5)"],
          ["Reward Share", "90%"],
          ["Consistency (Funded)", "40%"],
          ["Reset Fee", "$72.99 / $172.99 / $287.99 ($52.99 / $132.99 / $237.99 with the DLL add-on)"],
          ["Platforms", "NinjaTrader · Tradovate · TradingView"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "RAPID — Daily Plan",
        "rules": [
          ["Account Sizes", "25K / 50K / 100K"],
          ["One-Time Fee", "$64.99 / $149.99 / $249.99 (offer, a new futures user's first purchase; $74.99 / $179.99 / $289.99 after; list $125.99 / $299.99 / $483.99)"],
          ["Days to Pass", "1"],
          ["Profit Target", "$1,500 / $3,000 / $5,000"],
          ["Max Loss Limit (EOD)", "$1,000 / $2,000 / $2,500 (locks at $25,100 / $50,100 / $100,100)"],
          ["Daily Loss Limit", "$500 / $1,000 / $1,250 (soft: trading stops for the day)"],
          ["Consistency (Challenge)", "None"],
          ["News Trading", "Allowed"],
          ["Max Contracts", "2 mini (20 micro) / 4 mini (40 micro) / 6 mini (60 micro)"],
          ["Rewards (Funded)", "Daily (EOD balance at buffer $26,100 / $52,100 / $102,600 + $500 profit in the cycle)"],
          ["Min Withdrawal", "$250 (all sizes)"],
          ["Max Withdrawal", "$600 / $1,000 / $2,000 (withdrawals 1-3) · $850 / $1,250 / $2,500 (4-5)"],
          ["Reward Share", "90%"],
          ["Consistency (Funded)", "None"],
          ["Reset Fee", "$72.99 / $177.99 / $287.99"],
          ["Platforms", "NinjaTrader · Tradovate · TradingView"],
          ["Promo Code", "CHAMP"]
        ]
      },
      {
        "name": "DIRECT",
        "rules": [
          ["Account Sizes", "50K / 100K / 150K"],
          ["One-Time Fee", "$129.99 / $269.99 / $349.99 (offer, a new user's first purchase; $149.99 / $309.99 / $399.99 after; list $249.99 / $516.99 / $666.99; repriced Dec 18, 2026)"],
          ["Structure", "No challenge · straight to a FundedNext account"],
          ["Max Loss Limit (EOD)", "$2,000 / $3,500 / $5,000 (locks at $50,100 / $100,100 / $150,100)"],
          ["Daily Loss Limit", "$1,000 / $2,000 / $3,000 (soft: trading stops for the day)"],
          ["Consistency", "20% perpetual (your all-time best day vs the current cycle's profit)"],
          ["Buffer", "$2,100 / $3,600 / $5,100"],
          ["News Trading", "Allowed"],
          ["Max Contracts", "3 mini (30 micro) / 6 mini (60 micro) / 8 mini (80 micro)"],
          ["Min Withdrawal", "$800 / $1,500 / $2,000"],
          ["Max Withdrawal", "$1,200 / $2,000 / $2,500 (account concludes after 5 rewards)"],
          ["Reward Share", "90%"],
          ["Reset Fee", "None (no resets)"],
          ["Inactivity", "7 calendar days without a trade breaches the account (paused Dec 22, 2026 to Jan 4, 2027)"],
          ["Platforms", "NinjaTrader · Tradovate · TradingView"],
          ["Promo Code", "CHAMP"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "FLEX",
        "featured": true,
        "rules": {
          "Account Sizes": "50K · 100K · 150K",
          "Profit Target": "$2,500 · $5,000 · $8,000",
          "Max Drawdown": "$1,500 · $2,500 · $4,000",
          "Drawdown Type": "EOD trailing (locks at start + $100)",
          "Daily Loss Limit": "None",
          "Min. Trading Days": "None eval · 5 benchmark funded",
          "Consistency Rule": "40% eval · none funded",
          "Payout Split": "95% Trader",
          "Payout Frequency": "After 5-day benchmark cycle",
          "Max Payout": "50% of profit · $1,500 · $2,500 · $4,000",
          "Activation Fee": "None (one-time fee)",
          "Reset Fee": "$82.99 · $157.99 · $284.99 (challenge only)",
          "Platforms": "NinjaTrader · Tradovate · TradingView",
          "Promo Code": "CHAMP",
          "Notes": "No daily loss limit · news trading allowed (no straddle orders) · concludes after 5 rewards · offer price on a new futures user's first purchase $74.99 · $144.99 · $259.99"
        }
      },
      {
        "name": "RAPID — PRO",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K",
          "Profit Target": "$1,500 · $3,000 · $5,000",
          "Max Drawdown": "$1,000 · $2,000 · $2,500",
          "Drawdown Type": "EOD trailing (locks at start + $100)",
          "Daily Loss Limit": "None (optional add-on: $500 · $1,000 · $1,250)",
          "Min. Trading Days": "1 (pass in a day)",
          "Consistency Rule": "None eval · 40% funded",
          "Payout Split": "90% Trader",
          "Payout Frequency": "Every 3 days",
          "Max Payout": "$600 · $1,000 · $2,000 (1-3) → $850 · $1,250 · $2,500 (4-5)",
          "Activation Fee": "None (one-time fee)",
          "Reset Fee": "$72.99 · $172.99 · $287.99",
          "Platforms": "NinjaTrader · Tradovate · TradingView",
          "Promo Code": "CHAMP",
          "Notes": "1-day pass · the DLL add-on takes $20 · $40 · $50 off the price · $250 min withdrawal · concludes after 5 rewards · offer price on a new futures user's first purchase $64.99 · $149.99 · $249.99"
        }
      },
      {
        "name": "RAPID — DAILY",
        "featured": false,
        "rules": {
          "Account Sizes": "25K · 50K · 100K",
          "Profit Target": "$1,500 · $3,000 · $5,000",
          "Max Drawdown": "$1,000 · $2,000 · $2,500",
          "Drawdown Type": "EOD trailing (locks at start + $100)",
          "Daily Loss Limit": "$500 · $1,000 · $1,250 (soft)",
          "Min. Trading Days": "1 (pass in a day)",
          "Consistency Rule": "None",
          "Payout Split": "90% Trader",
          "Payout Frequency": "Daily",
          "Max Payout": "$600 · $1,000 · $2,000 (1-3) → $850 · $1,250 · $2,500 (4-5)",
          "Activation Fee": "None (one-time fee)",
          "Reset Fee": "$72.99 · $177.99 · $287.99",
          "Platforms": "NinjaTrader · Tradovate · TradingView",
          "Promo Code": "CHAMP",
          "Notes": "Daily payouts · the DLL is a soft daily stop · no consistency rule at any stage · concludes after 5 rewards"
        }
      },
      {
        "name": "DIRECT",
        "featured": false,
        "rules": {
          "Account Sizes": "50K · 100K · 150K",
          "Profit Target": "No challenge (straight to funded)",
          "Max Drawdown": "$2,000 · $3,500 · $5,000",
          "Drawdown Type": "EOD trailing (locks at start + $100)",
          "Daily Loss Limit": "$1,000 · $2,000 · $3,000 (soft)",
          "Min. Trading Days": "None — no challenge",
          "Consistency Rule": "20% perpetual",
          "Payout Split": "90% Trader",
          "Payout Frequency": "End of day once the buffer and 20% consistency are met (at least 5 trading days in practice)",
          "Max Payout": "$1,200 · $2,000 · $2,500 (min $800 · $1,500 · $2,000)",
          "Activation Fee": "None (one-time $249.99 · $516.99 · $666.99 list)",
          "Reset Fee": "No resets",
          "Platforms": "NinjaTrader · Tradovate · TradingView",
          "Promo Code": "CHAMP",
          "Notes": "Buffer $2,100 · $3,600 · $5,100 · 7-day inactivity rule · concludes after 5 rewards · first-purchase offer for new users $129.99 · $269.99 · $349.99 (repriced Dec 18, 2026)"
        }
      }
    ],
    "note": "FundedNext Futures sells Flex (50K-150K, 95% split), Rapid (25K-100K, 1-day pass, Pro or Daily) and Direct (50K-150K, no challenge, 20% perpetual consistency). Legacy is no longer listed for sale (existing accounts keep their rules), and the limited Labs futures account FNL:006 has expired (FundedNext lists it as not eligible for purchase). Flex, Rapid and Direct use end-of-day trailing drawdown and allow news trading, though straddle orders have been banned since Dec 18, 2026; positions must be closed by 3:10 PM CT. Platforms: NinjaTrader, Tradovate, TradingView. Limits: up to 5 active FundedNext (funded) accounts per user and per household, max 10 issued per calendar month; challenges up to $750K combined allocation. Copying your own trades between your own accounts (even across firms) is allowed; signal services and group trading are not. Offer prices are for a new futures user's first purchase (FundedNext's Flex offer article says first purchase, while its price table still says first 2), and one offer now runs across every futures plan. Direct was repriced on Dec 18, 2026: $249.99 / $516.99 / $666.99 list, $129.99 / $269.99 / $349.99 on a new user's first purchase, $149.99 / $309.99 / $399.99 after. Since Dec 4, 2026 each withdrawal method has its own limits (crypto $250-$1,000, card up to $3,000, bank transfer $1,000-$50,000) and a processing fee of up to 3.5% applies. Inactivity breaches are paused for every futures account from Dec 22, 2026 to Jan 4, 2027. Use code CHAMP at checkout; FundedNext's help center says partner codes match its best official discount."
  },
  /* VEST CAPITAL — added Nov 5, 2026, re-checked Nov 30 and Dec 29, 2026. NOT a futures firm: every market is a USDC-settled
     perpetual on Vest's own venue. Values below are from Vest's site, docs, Prop + Exchange Terms and public price
     catalog (read Dec 29, 2026); where Vest's own pages disagree we say so or leave the value out. Never call it
     US-friendly. Do NOT add Vest's trading competitions as a deal (purchase-linked prize draws). */
  "vest-capital": {
    "slug": "vest-capital",
    "lastAudited": "2026-12-29",
    "assetClass": "multi-asset",
    "country": "PA",
    "maxAllocation": "$100K",
    "platformsList": ["Vest web app"],
    "payoutTotal": "",
    "payoutCount": "—",
    "payoutAvg": "—",
    "payoutLargest": "—",
    "payoutMedianTime": "24 hours",
    "name": "Vest Capital",
    "initials": "VC",
    "logo": "/logos/vest.png",
    "logoText": "VC",
    // Champ's Vest referral link + code CHAMP (owner, Nov 5, 2026). Vest's Prop Terms §6B (Dec 28, 2026 version):
    // advertise only discounts Vest has authorized, never call a generally available offer exclusive, and disclose
    // that we earn a commission (keep the commission line next to every Vest CTA). Since /r/champ now applies
    // CHAMP automatically, §6B(i) also needs every Vest button clearly labelled as Champ's referral link before
    // the click.
    "affiliateUrl": "https://next.vestmarkets.com/r/champ",
    "type": "Multi-asset · USDC perpetuals, not CME futures",
    "tagline": "Instant · 1-Step · crypto, stock, index, FX and commodity perps",
    "badge": "new",
    "featured": false,
    "live": true,
    "tags": ["multi-asset", "instant", "no-dll"],
    "filters": ["evaluation", "instant", "nodll", "fast-payout", "multi-asset"],
    // CHAMP discount: Vest's own checkout, opened through Champ's link, applied CHAMP automatically on Dec 29, 2026:
    // 10% off every evaluation (1-Step cards $90 -> $81 ... $850 -> $765, Customizer $1,790 -> $1,611) and 5% off
    // Instant ($1,000 -> $950), so promo.discount is "5–10% off" and offerLine "UP TO 10% OFF". Vest calls the doubled
    // evaluation rate limited-time with no end date: re-check before each refresh. Plan "Promo Code" rows carry the
    // per-plan rate (Instant 5%, 1-Step and Custom 10%). Never call it exclusive or the best price.
    "promo": {
      "code": "CHAMP",
      "discount": "5–10% off"
    },
    "offerLine": "UP TO 10% OFF",
    "offerSub": "Instant · 1-Step: multi-asset USDC perps, not CME futures",
    "summary": "Vest Capital is the funded-account program of Vest Markets, and it is not a futures firm: every market is a USDC-settled perpetual contract on Vest's own venue, including SP500-PERP and NAS100-PERP, which track the S&P 500 and the Nasdaq 100. Crypto trades 24/7, stocks, ETFs, indices, FX and commodities 24/5, with hourly funding. Since Nov 23, 2026 there are two ways in: Instant accounts from $10 for a $500 account to $4,000 for $100K (no evaluation, 95% split, a static drawdown equal to the fee) and a 1-Step evaluation (prebuilt $5K-$50K cards with a 10% target, 6% static drawdown and 80% split, or a custom build from $1K to $100K). No plan on sale has a hard daily loss limit, and the 2-Step was withdrawn. No consistency rule and no minimum days. Payouts can be requested any time from an account with no open positions or orders ($1 minimum), are usually paid within 24 hours into a Payout Balance and are withdrawn as USDC on Base or Arbitrum One. Vest's Prop Trading Terms say every account, Instant included, is simulated, and payouts are compensation from Vest's own funds. The prop program is run by Vest Labs Inc., a Delaware corporation; payouts land in a Payout Balance inside a Primary Account run by Vest Exchange Inc., a Panama company, and US and UK eligibility is unconfirmed. Through Champ's link Vest applies code CHAMP automatically: on Dec 29, 2026 its own checkout took 10% off evaluations and 5% off Instant. Prices and rules from Vest's site, Dec 29, 2026.",
    "highlights": ["No Consistency Rule", "On-Demand Payouts", "Instant From $10"],
    "bestFor": ["Multi-Asset Perps Traders", "No Consistency Rule", "On-Demand USDC Payouts", "Small Starter Accounts"],
    "stats": [
      ["Markets", "USDC perps, not CME futures"],
      ["Paths", "Instant · 1-Step"],
      ["Payouts", "On demand, in USDC"],
      ["US eligibility", "Unconfirmed"]
    ],
    "boxPreviews": {
      "deal": "Code CHAMP = 10% off evaluations, 5% off Instant (Vest's checkout, Dec 29, 2026) · one-time fees from $10",
      "programs": "Instant and 1-Step (prebuilt cards or a custom build)",
      "rules": "Static drawdown incl. open PnL · no hard daily loss limit on any plan on sale · no consistency rule",
      "payouts": "Request any time · usually paid in 24h · USDC on Base or Arbitrum One"
    },
    "boxMore": {
      "deal": "Through Champ's referral link Vest applies code CHAMP automatically (type it at checkout if it isn't shown). On Dec 29, 2026 Vest's own checkout took 10% off every evaluation (1-Step cards $90 / $180 / $430 / $850 to $81 / $162 / $387 / $765) and 5% off Instant ($1,000 to $950). Vest calls the doubled evaluation rate a limited-time offer with no end date, so it can change. Every Vest Capital product is a one-time fee: no subscription and no activation fee. PropChamps earns a commission when you buy through our links or with code CHAMP. Confirm the checkout total before you pay.",
      "programs": "INSTANT — $500 / $1K / $2.5K / $5K / $10K / $25K / $50K / $100K · $10 / $40 / $100 / $200 / $400 / $1,000 / $2,000 / $4,000 · no evaluation · fee equals the max drawdown · no daily loss limit · 95% split · $100K needs identity verification\n1-STEP EVALUATION — $5K / $10K / $25K / $50K cards · $90 / $180 / $430 / $850 · 10% target · 6% static drawdown · no daily loss limit · 80% split (Vest shows the card row to some visitors; the same builds cost the same in its Customizer)\nCUSTOM 1-STEP (builder) — $1K to $100K · target 5-20% · drawdown 6-8% · split 70-95% · no daily-limit option · $13 to $5,200\n2-STEP — withdrawn from sale on Nov 23, 2026; Vest says it returns in limited numbers through Vest Experimental",
      "rules": "Drawdown: static, fixed from starting capital, measured on account value including open PnL (2% on the $500 Instant, 4% on other Instants, 6% to 8% on evaluations)\nDaily loss limit: none on any plan on sale since Nov 23, 2026 (older accounts keep theirs); an optional personal limit you set yourself pauses trading without closing the account\nNo consistency rule, no minimum days, no time limit · leverage is cut around major news releases and at weekends (six single-stock perps drop to 1x over the weekend) · no API trading on funded accounts · a breach closes the account with no reset · up to 10 funded accounts and $500,000 of starting capital in all, and up to 100 evaluations",
      "payouts": "Request Payout any time from an account with no open positions or orders · $1 minimum, no cap · usually paid within 24 hours (larger amounts can go to manual review; a request can't be cancelled) · payouts land in a Payout Balance inside your Vest Primary Account, separate from the Trading Balance · withdraw 1 to 150,000 USDC per request on Base or Arbitrum One, 24-hour processing, no withdrawal fee · a tax profile (W-9 or W-8) is required · no fiat payout documented"
    },
    "programs": [
      "Instant — no evaluation, live at purchase, $500-$100K, fee equals the max drawdown, 95% split",
      "1-Step Evaluation — prebuilt $5K-$50K cards: 10% target, 6% static drawdown, no daily loss limit, 80% split",
      "Custom 1-Step — builder, $1K-$100K: target 5-20%, drawdown 6-8%, split 70-95%, $13 to $5,200"
    ],
    "rules": [
      "Markets: USDC-margined perpetual contracts on Vest's own venue, not CME futures (58 on Dec 29, 2026: 30 single stocks, 5 ETFs, 4 indices, 7 commodities, 7 FX pairs and 5 crypto). Crypto trades 24/7; stocks, ETFs, indices (SP500-PERP, NAS100-PERP, RUS2000-PERP and DJ30-PERP), FX and commodities (GOLD-PERP, SILVER-PERP, WTI-PERP and others) trade 24/5; funding is paid hourly",
      "Pricing (one-time, Vest's site, Dec 29, 2026, unchanged since Nov 30): Instant $10 / $40 / $100 / $200 / $400 / $1,000 / $2,000 / $4,000 ($500-$100K); 1-Step cards $90 / $180 / $430 / $850 ($5K-$50K); custom 1-Step $13 to $5,200. Through Champ's link Vest applied code CHAMP automatically on Dec 29, 2026: 10% off evaluations, 5% off Instant",
      "Drawdown: static, fixed from starting capital and measured on account value including open PnL: 2% on the $500 Instant, 4% on the other Instants, 6% on the 1-Step cards, 6% / 7% / 8% in the builder",
      "Daily loss limit: no hard-breach daily loss limit on any plan on sale since Nov 23, 2026 (accounts bought earlier keep theirs); optional personal limits you set yourself close positions without closing the account",
      "No consistency rule, no minimum trading days and no time limit; news trading and scalping are allowed, but leverage is cut around major releases (NFP, CPI, PPI, FOMC and NVIDIA earnings, with each single stock at 1x around its own earnings) and from Friday 4:10 PM ET until the weekend reopen, when INTC, MU, NVDA, SNDK, SPCX and TSLA perps are capped at 1x; no API trading on any funded account",
      "A breach closes the account immediately and permanently, with no reset; up to 10 accounts in the Funded Phase at once (Instant included) with at most $500,000 of total starting capital across them, and up to 100 evaluations per profile; opposite positions across your own accounts are allowed, but self-matching is banned",
      "Multi-Account Trading places one order across up to 10 of your own Vest accounts (Copy or Proportional sizing); it needs a completed profile and is off by default",
      "Trading fees apply in the evaluation the same as once funded and count toward the max drawdown; accounts up to $50,000 can be bought and traded without identity verification, while $100K accounts need a completed profile",
      "Refunds only within 3 days, only if no trade was placed and only for card, Apple Pay or Google Pay purchases (crypto and Vest-balance purchases are final); checkout runs through TailoredPay by default"
    ],
    "payouts": [
      "Request a payout (called Claim before Dec 20, 2026) any time from an account with no open positions or orders: $1 minimum, no cap on the amount, usually paid within 24 hours (larger amounts can go to manual review), and a request can't be cancelled",
      "Payouts land in a Payout Balance inside your Vest Primary Account, separate from the Trading Balance; from it you withdraw 1 to 150,000 USDC per request on Base or Arbitrum One (24-hour processing, no withdrawal fee), move it to the Trading Balance or buy accounts. No fiat payout is documented",
      "Split fixed at purchase: 95% on Instant, 80% on the 1-Step cards, 70% to 95% in the builder",
      "Paid as compensation from Vest's own corporate funds; Vest's Prop Trading Terms say every account is simulated",
      "A tax profile is required to receive payouts (W-9 for US persons, W-8BEN or W-8BEN-E otherwise); Vest's Prop Terms let it hold 30% of a payout without an accepted form",
      "US residents: unconfirmed. Vest's FAQ says Vest Capital accounts are barred only in eight countries and that a Payout Balance can be withdrawn where trading is blocked, but its Exchange Terms still bar US persons from the site where the Payout Balance sits"
    ],
    "platforms": ["Vest web app (TradingView charts)"],
    "warning": "Not CME futures: every Vest market is a USDC perpetual contract on Vest's own venue. Vest's Prop Trading Terms (updated Dec 28, 2026) say every account, Instant included, is simulated and that payouts are compensation from Vest's own funds, although its landing page says a funded account goes live. US and UK eligibility is unconfirmed: the Prop Terms bar only Cuba, North Korea, Iran, Iraq, Russia, Somalia, Syria and the Philippines, and Vest's FAQ says a Payout Balance can be withdrawn where trading is blocked, but its Exchange Terms still bar US and UK persons from the site where the Payout Balance sits, and Vest hasn't confirmed eligibility for individuals in writing. US and UK traders should confirm with Vest before buying. The prop program is run by Vest Labs Inc., a Delaware corporation (arbitration in Delaware); the exchange and Primary Account are run by Vest Exchange Inc., a Panama company. Payouts are USDC to a crypto wallet only.",
    "plansDetailed": [
      {
        "name": "Instant",
        "rules": [
          ["Account Sizes", "$500 / $1K / $2.5K / $5K / $10K / $25K / $50K / $100K"],
          ["Price (one-time)", "$10 / $40 / $100 / $200 / $400 / $1,000 / $2,000 / $4,000"],
          ["Price with CHAMP (5% off)", "$9.50 / $38 / $95 / $190 / $380 / $950 / $1,900 / $3,800"],
          ["Structure", "No evaluation · live at purchase"],
          ["Profit Target", "None"],
          ["Max Drawdown (static)", "$10 / $40 / $100 / $200 / $400 / $1,000 / $2,000 / $4,000 (2% on $500, 4% above; equals the fee)"],
          ["Daily Loss Limit", "None"],
          ["Consistency", "None"],
          ["Min. Trading Days", "None"],
          ["Profit Split", "95%"],
          ["Payouts", "Request any time with no open positions · usually paid in 24h · USDC"],
          ["Activation Fee", "None"],
          ["Verification", "Accounts up to $50K need no identity verification; the $100K account does"],
          ["Platform", "Vest web app (TradingView charts) · no API on funded accounts"],
          ["Promo Code", "CHAMP (5% off)"],
          ["Source", "Vest's site and price catalog, Dec 29, 2026 (CHAMP prices shown by Vest's page through Champ's link)"]
        ]
      },
      {
        "name": "1-Step Evaluation",
        "featured": true,
        "rules": [
          ["Account Sizes", "$5K / $10K / $25K / $50K"],
          ["Price (one-time)", "$90 / $180 / $430 / $850"],
          ["Price with CHAMP (10% off)", "$81 / $162 / $387 / $765"],
          ["Tiers", "Silver / Gold / Platinum / Emerald"],
          ["Profit Target (10%)", "$500 / $1,000 / $2,500 / $5,000"],
          ["Max Drawdown (6%, static)", "$300 / $600 / $1,500 / $3,000"],
          ["Daily Loss Limit", "None (the 3% option was withdrawn on Nov 23, 2026)"],
          ["Consistency", "None"],
          ["Min. Trading Days", "None · no time limit"],
          ["After Passing", "A Live account of the same size with the same rules; created at once unless you are at the 10-account or $500,000 funded limit, in which case the pass is held and you claim it when you have room"],
          ["Profit Split", "80%"],
          ["Payouts", "Request any time once Live, with no open positions · usually paid in 24h · USDC"],
          ["Activation Fee", "None"],
          ["Promo Code", "CHAMP (10% off)"],
          ["Source", "Vest's site, Dec 29, 2026 (CHAMP prices shown by Vest's page through Champ's link)"]
        ]
      },
      {
        "name": "Custom 1-Step (builder)",
        "rules": [
          ["Account Sizes", "$1K / $2.5K / $5K / $10K / $25K / $50K / $100K"],
          ["Price range", "$13 to $5,200 (every combination has its own price)"],
          ["Default Build Price", "$22 / $55 / $90 / $180 / $430 / $850 / $1,790 (10% target, 6% drawdown, 80% split)"],
          ["Default Build with CHAMP (10% off)", "$19.80 / $49.50 / $81 / $162 / $387 / $765 / $1,611 (Vest's page showed every size but $2.5K, which is our 10% arithmetic)"],
          ["Profit Target", "5% / 10% / 15% / 20% (default 10%)"],
          ["Max Drawdown (static)", "6% / 7% / 8% (default 6%)"],
          ["Daily Loss Limit", "None (no daily-limit option since Nov 23, 2026)"],
          ["Profit Split", "70% / 80% / 90% / 95% (default 80%)"],
          ["Cost Drivers (our reading of the grid)", "A lower target, a larger drawdown and a higher split each cost more"],
          ["Cheapest", "$13: $1K, 20% target, 6% drawdown, 70% split"],
          ["Most Expensive", "$5,200: $100K, 5% target, 8% drawdown, 95% split"],
          ["Promo Code", "CHAMP (10% off)"],
          ["Source", "Vest's site and public price catalog, Dec 29, 2026"]
        ]
      }
    ],
    "plansSummary": [
      {
        "name": "Instant",
        "featured": false,
        "rules": {
          "Account Sizes": "0.5K · 1K · 2.5K · 5K · 10K · 25K · 50K · 100K",
          "Profit Target": "None — instant funded (no evaluation)",
          "Max Drawdown": "$10 · $40 · $100 · $200 · $400 · $1,000 · $2,000 · $4,000",
          "Drawdown Type": "Static (fixed floor, counts open PnL)",
          "Daily Loss Limit": "None",
          "Min. Trading Days": "None — instant funded",
          "Consistency Rule": "None",
          "Payout Split": "95% Trader / 5% Vest",
          "Payout Frequency": "Daily or on demand (request any time with no open positions; Vest says payouts are usually paid within 24h)",
          "Max Payout": "No cap on payout size or count ($1 minimum request)",
          "Activation Fee": "None · one-time $10 to $4,000 (fee equals the max drawdown)",
          "Reset Fee": "No resets (buy a new account)",
          "Platforms": "Vest web app (TradingView charts)",
          "Promo Code": "CHAMP (5% off)",
          "Notes": "USDC perpetuals, not CME futures · fee equals the max drawdown (2% on $500, 4% above) · $100K needs identity verification · simulated per Vest's Prop Terms · Vest's site, Dec 29, 2026"
        }
      },
      {
        "name": "1-Step Evaluation",
        "featured": true,
        "rules": {
          "Account Sizes": "5K · 10K · 25K · 50K",
          "Profit Target": "$500 · $1,000 · $2,500 · $5,000",
          "Max Drawdown": "$300 · $600 · $1,500 · $3,000",
          "Drawdown Type": "Static (fixed floor, counts open PnL)",
          "Daily Loss Limit": "None",
          "Min. Trading Days": "None (no minimum days, no time limit)",
          "Consistency Rule": "None",
          "Payout Split": "80% Trader / 20% Vest",
          "Payout Frequency": "Daily or on demand (request any time once Live with no open positions; Vest says payouts are usually paid within 24h)",
          "Max Payout": "No cap on payout size or count ($1 minimum request)",
          "Activation Fee": "None · one-time $90 / $180 / $430 / $850",
          "Reset Fee": "No resets (buy a new account)",
          "Platforms": "Vest web app (TradingView charts)",
          "Promo Code": "CHAMP (10% off)",
          "Notes": "10% target · 6% static drawdown · passing creates a Live account of the same size (held until you have room under the 10-account / $500,000 funded limit) · custom builder: $1K-$100K, target 5-20%, drawdown 6-8%, split 70-95%, $13 to $5,200 · Vest's site, Dec 29, 2026"
        }
      }
    ],
    "note": "Vest Capital sells two paths since Nov 23, 2026: Instant ($500 / $1K / $2.5K / $5K / $10K / $25K / $50K / $100K for $10 / $40 / $100 / $200 / $400 / $1,000 / $2,000 / $4,000, where the fee equals the max drawdown: 2% on $500, 4% above; no daily loss limit, no target, 95% split; $100K needs identity verification) and the 1-Step evaluation (prebuilt $5K-$50K cards at $90 / $180 / $430 / $850 with a 10% target, 6% static drawdown, no daily loss limit and 80% split). Vest's Customizer prices a custom 1-Step from $1K to $100K: target 5-20%, drawdown 6-8%, split 70-95%, from $13 to $5,200, each combination priced separately; no publicly sold account is above $100K. The 2-Step and every plan with a hard daily loss limit were withdrawn on Nov 23, 2026 (accounts bought earlier keep their rules); Vest says limited numbers will return through Vest Experimental. Drawdown is static from starting capital and counts open PnL; the account closes if its value falls below the floor, with no reset; optional personal limits you set yourself pause trading without closing the account. Leverage is cut around major news releases and from Friday 4:10 PM ET to the weekend reopen. No API trading on funded accounts; up to 10 accounts in the Funded Phase with at most $500,000 of starting capital across them, and up to 100 evaluations. Since Dec 20, 2026 payouts are requested (formerly claimed) from an account with no open positions, with a $1 minimum, and land in a Payout Balance that you withdraw as USDC on Base or Arbitrum One (up to 150,000 USDC per request); a tax profile is required. Refunds only within 3 days and only if no trade was placed (crypto and Vest-balance purchases are final). Vest's own pages still disagree on a few points (the catalog's 5x leverage field vs per-market caps up to 100x, its landing page's no payout minimum vs the $1 minimum, and whether 2FA is needed before the first withdrawal), so confirm in your dashboard. Through Champ's referral link Vest applies code CHAMP automatically: on Dec 29, 2026 its own checkout took 10% off evaluations and 5% off Instant; PropChamps earns a commission when you buy through our links or with code CHAMP. Prices and rules from Vest's site, Dec 29, 2026."
  }
};

/**
 * Canonical firm display order. Pages iterate this for consistent ordering.
 */
window.FIRM_ORDER = [
  "tradeify",
  "lucid-trading",
  "fundednext",
  "alpha-futures",
  "apex-trader",
  "take-profit",
  "top-one-futures",
  "my-funded-futures",
  "vest-capital"
];

/**
 * Helper: array of firm objects in canonical order.
 * Filters firms with live === false unless includeHidden is true.
 */
window.getFirms = function(includeHidden) {
  return window.FIRM_ORDER
    .map(function(slug) { return window.FIRMS[slug]; })
    .filter(function(f) { return f && (includeHidden || f.live !== false); });
};

/**
 * Helper: get a firm by slug.
 */
window.getFirm = function(slug) {
  return window.FIRMS[slug];
};
