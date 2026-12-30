/*
  PropChamps audit log — every rule, payout, and program change we've
  flagged at the firms we cover. Newest entry first.

  Consumed by /audit-log (full history with dynamic filters). The static
  HTML is pre-rendered by tools/build-content-pages.js, including the
  "Latest changes" summary, which lists every entry on the newest date.
  Re-run `node tools/build-content-pages.js` after adding an entry.

  Entry fields:
    date       ISO YYYY-MM-DD (the date we logged it)
    firm       firm slug — must match the slug key in data/firms.js
    firmName   display name
    logo       logo path
    category   one of: rule | promo | feature | payout | platform | account-size
    headline   one-line summary (sentence case, no period)
    was        previous state (short string; empty for "feature" / "new" entries)
    is         current state
    note       optional follow-up detail
    source     optional URL we sourced the change from
    firmPage   firm review slug for the "read review" link (clean URL, no .html)
    correction optional true: the entry corrects PropChamps' own data rather
               than reporting a change the firm made
    superseded optional { date, note }: a later audit contradicted this entry.
               The entry stays (it's a record) but renders as superseded,
               with the note explaining what's true now.
*/
window.CHANGELOG = [
  {
    date: '2026-12-29', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'rule',
    headline: 'Lucid raises Pro, Flex and Daily prices',
    was: 'Pro $116 / $180 / $272 / $365, Flex $76 / $127 / $215 / $323, Daily from $72 / $94 / $158 / $229 (DLL on)',
    is: 'Pro $117.43 / $181.43 / $280.16 / $375.96, Flex $77.43 / $128.43 / $221.46 / $332.69, Daily from $74.86 / $99.71 / $162.74 / $235.87 (DLL on), from Dec 15-16, 2026',
    note: 'Direct is unchanged. Resets rose too (Pro $82 / $127 / $196 / $263 with the DLL on) and still aren\'t coupon-discounted. CHAMP\'s 50% (owner-confirmed at checkout on Nov 30, 2026) now works out to $58.72 on Pro 25K; we haven\'t re-checked it at checkout since the increase.',
    source: 'https://lucidtrading.com/',
    firmPage: 'lucid-trading'
  },
  {
    date: '2026-12-29', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'payout',
    headline: 'Lucid\'s payout methods article no longer lists crypto',
    was: 'Plaid, WorkMarket by ADP, Echlon (UK, Germany and Spain) and crypto (BTC, ETH, LTC, USDT or USDC)',
    is: 'Plaid (instant, US), WorkMarket by ADP (US and international, bank or PayPal) and Echlon instant bank transfers for international traders (staged rollout)',
    note: 'The article was updated on Dec 18, 2026; it no longer names Echlon\'s countries or a crypto option.',
    source: 'https://support.lucidtrading.com/en/articles/12890325-payout-methods',
    firmPage: 'lucid-trading'
  },
  {
    date: '2026-12-29', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'promo',
    headline: 'Code CHAMP re-checked: still 30% off every Tradeify plan',
    was: '30% off, tested at Tradeify\'s checkout on Nov 30, 2026 (a 25K plan went from $219 to $153.30)',
    is: '30% off every plan, including the Growth Gauntlet, Select and Lightning, in Tradeify\'s own pre-login checkout price preview on Dec 29, 2026 (Select 50K $174 to $121.80)',
    note: 'A price preview, not a completed order. Tradeify\'s own December promotion also takes 30% through Dec 31, 2026, so CHAMP matches it rather than beating it. Promo codes don\'t apply to resets.',
    source: 'https://tradeify.co/',
    firmPage: 'tradeify'
  },
  {
    date: '2026-12-29', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'account-size',
    headline: 'Tradeify replaces its Growth evaluation with the Growth Gauntlet',
    was: 'Growth evaluation, 25K-150K',
    is: 'Growth Gauntlet, 10K-150K from $46 list (launched Dec 20, 2026): no minimum days, 40% funded consistency, a payout every 3 days and at most 5 payouts, no resets',
    note: 'The old Growth plan is now Legacy Growth, for existing accounts only. Gauntlet 5-packs get bundle pricing at every size.',
    source: 'https://intercom.help/tradeify/en/articles/19156708-meet-the-growth-gauntlet-and-miami-plan-v3',
    firmPage: 'tradeify'
  },
  {
    date: '2026-12-29', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'feature',
    headline: 'Tradeify replaces Inter Miami V2 with Miami Plan V3',
    was: 'Limited Inter Miami V2 drop (10K / 25K / 50K)',
    is: 'Miami Plan V3, a permanent plan flagged beta: 10K / 25K / 50K, micros only, static $500 / $1,000 / $1,500 drawdown, with the target, split and DLL chosen at purchase and daily payouts',
    note: 'Default builds list at $113 / $219 / $354 with a soft DLL or $191 / $368 / $591 with none. Tradovate only; at most 5 × 10K, 3 × 25K and 2 × 50K funded Miami accounts.',
    source: 'https://intercom.help/tradeify/en/articles/19156355-miami-plan-v3-customize-your-account',
    firmPage: 'tradeify'
  },
  {
    date: '2026-12-29', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'rule',
    headline: 'Tradeify Select 300K adds 30% and 50% consistency builds',
    was: '$525 on Tradeify\'s homepage ($570 in its help center), 40% consistency only',
    is: '$525 (40%, the default), $449 (30% build) or $629 (50% build)',
    note: 'Tradeify\'s plan data and checkout preview agree on all three prices.',
    source: 'https://intercom.help/tradeify/en/articles/14369021-tradeify-pricing-reference',
    firmPage: 'tradeify'
  },
  {
    date: '2026-12-29', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'rule',
    headline: 'Tradeify allows 5 funded accounts plus 5 Growth Gauntlets',
    was: 'Up to 5 sim-funded accounts per household',
    is: 'Up to 5 sim-funded accounts in any mix of Legacy Growth, Select, Lightning and Miami, plus up to 5 active Growth Gauntlets, so 10 in total',
    note: 'Select 300K is capped at 3 and Miami at 5 / 3 / 2 by size. The earlier per-country cap no longer appears in any Tradeify source. Tradeify also added a Dual Live Program, and its payout total now reads $500M+.',
    source: 'https://intercom.help/tradeify/en/articles/10468251-how-many-simulated-funded-accounts-can-i-have-at-once',
    firmPage: 'tradeify'
  },
  {
    date: '2026-12-29', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'platform',
    headline: 'Tradeify Terminal is now a selectable platform',
    was: 'Tradovate, Rithmic and WealthCharts',
    is: 'Adds Tradeify Terminal for Select and Lightning (its homepage also shows it for the Growth Gauntlet, whose FAQ still says Tradovate only)',
    note: 'Tradeify\'s supported-platforms help article doesn\'t list it yet; its homepage platform picker does.',
    source: 'https://tradeify.co/',
    firmPage: 'tradeify'
  },
  {
    date: '2026-12-29', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'promo',
    headline: 'Code CHAMP takes 50% off most Alpha plans and 40% off Zero',
    was: '40% off any plan (owner checkout, Oct 27, 2026)',
    is: '50% off Standard, Advanced, Direct and OPS 003; 40% off Zero and OPS 002 (Alpha\'s own checkout price quote, Dec 29, 2026)',
    note: 'Add-ons are never discounted. Example: Standard 50K $149 a month becomes $74.50 with CHAMP. On Zero, Standard, Advanced and Direct, Alpha\'s own December promotion takes the same percentages through Dec 31, 2026; on OPS 002 Alpha\'s own offer took 30%, less than CHAMP\'s 40%.',
    source: 'https://alpha-futures.com/',
    firmPage: 'alpha-futures'
  },
  {
    date: '2026-12-29', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'rule',
    headline: 'Alpha Standard rises to $149 / $249 / $349 a month',
    was: '$129 / $239 / $349 a month, evaluation resets $109 / $199 / $289',
    is: '$149 / $249 / $349 a month, evaluation resets $129 / $219 / $299 (from about Dec 18-19, 2026)',
    note: 'Alpha\'s help center gives the 100K reset as $209, so Alpha\'s own pages disagree on that one. The optional no-consistency add-on bills monthly and isn\'t discounted by codes.',
    source: 'https://help.alpha-futures.com/en/articles/11632512-standard-account-overview',
    firmPage: 'alpha-futures'
  },
  {
    date: '2026-12-29', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'feature',
    headline: 'Alpha opens two limited OPS plans, one with daily payouts',
    was: '',
    is: 'OPS 003 Static (5K / 10K / 15K, static drawdown) and OPS 002 Alpha Daily (50K, daily payouts), on sale while Alpha keeps them open',
    note: 'OPS 001 is sold out. Alpha also published a payout total of $120M (was $110M) and added Tradecopia as a supported copier.',
    source: 'https://help.alpha-futures.com/en/articles/19007898-static-account-overview',
    firmPage: 'alpha-futures'
  },
  {
    date: '2026-12-29', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'feature',
    headline: 'Alpha Zero adds an optional no-DLL add-on',
    was: 'Daily Loss Guard on every Zero account',
    is: 'Optional No-DLL add-on: +$30 / +$50 / +$70 (25K / 50K / 100K)',
    note: 'Codes don\'t discount add-ons.',
    source: 'https://alpha-futures.com/product/zero',
    firmPage: 'alpha-futures'
  },
  {
    date: '2026-12-29', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'rule',
    headline: 'Apex PA activation fee was $79 Intraday and $99 EOD from Dec 21 to 27',
    was: '$69 at every size and type on Apex\'s site, Nov 30, 2026 (a sale price)',
    is: '$79 (Intraday) or $99 (EOD) one-time at every size from Dec 21 to 27, 2026; No-Activation builds pay none',
    note: 'Apex\'s activation fee moves with its sale calendar: it was higher on Dec 3-19, 2026 ($109-$155 Intraday, $149 EOD), and during its Dec 28-30, 2026 sale it was $59 / $79 / $109 / $149 (Intraday) and $79 / $139 / $159 / $189 (EOD). Coupon codes don\'t cover activation fees or resets.',
    source: 'https://apextraderfunding.com/',
    firmPage: 'apex-trader'
  },
  {
    date: '2026-12-29', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'rule', correction: true,
    headline: 'We now show Apex\'s between-sales list prices',
    was: 'Intraday Standard $167 / $249 / $790 / $1,190; No-Activation Intraday $690 / $490 / $590 / $1,890 and EOD $1,090 / $1,190 / $1,590 / $2,490 (Nov 30, 2026)',
    is: 'Intraday Standard $197 / $249 / $990 / $1,490 ($219 / $269 / $990 / $1,490 on Tradovate); No-Activation Intraday $690 / $890 / $1,290 / $1,890 and EOD $890 / $1,090 / $1,590 / $2,590; EOD Standard unchanged at $490 / $599 / $1,190 / $2,190 (Apex\'s prices on Dec 26-27, 2026)',
    note: 'Apex\'s prices move with its frequent site-wide sales (during its Dec 28-30 sale every Standard evaluation was $202.70), so we list its prices between sales. Legacy accounts are sold only during some promotional periods; Apex\'s Legacy page listed $197-$847 a month on Dec 17, 2026. Apex\'s payout total now reads $937M+.',
    source: 'https://apextraderfunding.com/',
    firmPage: 'apex-trader'
  },
  {
    date: '2026-12-29', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'feature',
    headline: 'Apex $50K Instant Sim Funded now lists at $1,790',
    was: '$1,970 list one-time',
    is: '$1,790 list one-time, from about Dec 21, 2026',
    note: 'Its rules are unchanged: $1,500 intraday trailing drawdown, a $1,000 daily loss limit that closes the account and 55% consistency.',
    source: 'https://apextraderfunding.com/help-center/limited-time/instant-sim-funding/',
    firmPage: 'apex-trader'
  },
  {
    date: '2026-12-29', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'promo', correction: true,
    headline: 'Code CHAMP takes 40% off Take Profit Trader Tests, not $40',
    was: 'A flat $40 discount, per Take Profit Trader\'s own site banner through our link (Nov 30, 2026)',
    is: '40% off every Test: Take Profit Trader\'s own price list, loaded through our link on Dec 29, 2026, priced every Test at 60% of list (Intraday 50K $150 to $90 a month, Classic 50K $170 to $102)',
    note: 'TPT\'s banner still shows a flat $40 figure, but the price TPT\'s server returns is 40% off. Another partner code gets the same 40%, so it may be TPT\'s partner-wide price. We haven\'t confirmed whether it repeats on monthly renewals or whether anything comes off the $130 activation fee.',
    source: 'https://takeprofittrader.com/',
    firmPage: 'take-profit-trader'
  },
  {
    date: '2026-12-29', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'rule',
    headline: 'Take Profit Trader adds Echo Trader to its approved copiers',
    was: 'Tradesyncer, TradeCopia, Affordable Indicators, Replikanto Compliance Edition or a platform\'s built-in copier',
    is: 'Adds Echo Trader (Dec 8, 2026)',
    note: 'Copiers may be used across your own accounts only. TPT\'s help center also notes that every Test reset is free at your next monthly renewal and that a missed holiday-adjusted close means liquidation.',
    source: 'https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/34431176505245',
    firmPage: 'take-profit-trader'
  },
  {
    date: '2026-12-29', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'payout', correction: true,
    headline: 'We no longer show a payout total for Take Profit Trader',
    was: '$60M+ (an earlier report, not on TPT\'s site)',
    is: 'Not published: no Take Profit Trader page we checked on Dec 29, 2026 gives a payout total',
    note: 'Its plans page says only "millions of dollars in payouts". We also dropped our payout count, average and largest-payout estimates for TPT, which had no TPT source.',
    source: 'https://takeprofittrader.com/blog/plans',
    firmPage: 'take-profit-trader'
  },
  {
    date: '2026-12-29', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'account-size',
    headline: 'Top One opens LaunchPad X-ZERO; X-HYPER is no longer sold',
    was: 'LaunchPad LP-04 X-HYPER (50K-150K), 0 of 1,500 left on Nov 30, 2026',
    is: 'LP-05 X-ZERO: instant funded, 25K / 50K, $623 / $997 list ($405 / $648 with an intraday drawdown), no consistency rule, hard DLL $750 / $1,500, 90% split',
    note: '1,246 of 1,500 accounts were left on Dec 29, 2026. The cheaper intraday build trails in real time until the first approved payout. Up to 3 LaunchPad accounts, all the same size.',
    source: 'https://help.toponefutures.com/en/articles/19013319-launchpad-x-zero-overview',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-12-29', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'platform',
    headline: 'Top One adds DeepCharts',
    was: 'Tradovate, NinjaTrader, TradingView, BlackArrow, WealthCharts and Hyperprop',
    is: 'Adds DeepCharts, accessed on the web (help collection dated Dec 17, 2026)',
    note: 'Top One\'s checkout platform picker marks it as new.',
    source: 'https://help.toponefutures.com/en/articles/19101315-getting-started-how-to-access-deepcharts-with-top-one-futures',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-12-29', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'rule',
    headline: 'Top One caps purchases at 60 per rolling 30 days',
    was: '40 Elite Access and 10 Elite Daily evaluations per rolling 30 days; each evaluation reset at most 12 times in 30 days',
    is: '60 purchases in total per rolling 30 days across every program, resets and free buy-one-get-one accounts included; the 40 / 10 evaluation limits count inside it',
    note: 'The 12-resets rule is gone from every current Top One article. The checkout doesn\'t block extra purchases, but accounts over the limit may be closed and their profits forfeited.',
    source: 'https://help.toponefutures.com/en/articles/11021584-prohibited-trading-practices',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-12-29', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'rule',
    headline: 'Top One Elite Daily evaluation resets follow the current price',
    was: '$66 / $82 / $154 / $215 per Top One\'s help center',
    is: 'The evaluation reset follows the current evaluation price ($93 / $115 / $214 / $297 on Top One\'s homepage, Dec 29, 2026); funded resets stay $299 / $499 / $849 / $1,250',
    note: 'Top One\'s checkout also sold Elite Daily as a one-time fee by default on Dec 29, 2026, while its help center still describes monthly billing.',
    source: 'https://help.toponefutures.com/en/articles/15069348-elite-daily-v2-reset-fees',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-12-29', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'promo', correction: true,
    headline: 'Top One\'s checkout shows the price with code CHAMP before you sign up',
    was: 'We said the amount CHAMP takes off only shows after you open an account',
    is: 'Top One\'s own checkout preview prices CHAMP without an account; on Dec 29, 2026 it priced CHAMP the same as Top One\'s holiday sale, which ends Dec 31',
    note: 'We still show no site-wide CHAMP figure for Top One: the amount may change once the sale ends. Check the total at checkout.',
    source: 'https://checkout.toponefutures.com/',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-12-29', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'feature',
    headline: 'MFF Rapid adds a cheaper DLL version',
    was: 'Rapid sold only with no daily loss limit',
    is: 'Optional DLL version at $100 / $150 / $250 / $359 (25K-150K), with a $500 / $1,000 / $1,750 / $2,500 DLL in eval and sim funded',
    note: 'The default no-DLL Rapid still lists at $145 / $209 / $356 / $463. Rapid 25K with the DLL is now MFF\'s lowest 25K list price. MFF doesn\'t say whether the Rapid DLL is a soft pause.',
    source: 'https://help.myfundedfutures.com/en/articles/13134709',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-12-29', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule',
    headline: 'MFF caps new Rapid 50K sim-funded accounts at 4 minis',
    was: '5 minis (50 micros)',
    is: '4 minis (40 micros) on Rapid 50K sim-funded accounts bought from Dec 8, 2026; the evaluation stays at 5',
    note: 'From the same date MFF\'s Rapid help allows 3 sim-funded non-DLL plans and 5 DLL plans, while its Rapid plan page still shows the older 5 / 3 rule.',
    source: 'https://help.myfundedfutures.com/en/articles/13134709',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-12-29', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'platform',
    headline: 'MFF Signature comes to Tradovate, with split upgrades',
    was: 'Signature on Hyperprop only, 80/20 sim split',
    is: 'Signature on Hyperprop ($125 / $233 / $467) or Tradovate ($140 / $248 / $482), with optional 90/10 or 95/5 sim split upgrades at checkout since Dec 17, 2026',
    note: 'Hyperprop resets stay $75 / $140 / $280 (Tradovate $90 / $155 / $295). MFF\'s Signature help table lists the reset fees as the price.',
    source: 'https://help.myfundedfutures.com/en/articles/18543937',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-12-29', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule', correction: true,
    headline: 'MFF Pro buffer must be cleared before any payout',
    was: 'Up to 60% of profit withdrawable before clearing the $2,100 / $3,100 / $4,600 buffer',
    is: 'The buffer must be cleared before any payout on the current Pro plan',
    note: 'The 60% rule belongs to Legacy Pro accounts. Pro 50K One-Day lists at $379.',
    source: 'https://help.myfundedfutures.com/en/articles/13745661',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-12-29', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'feature',
    headline: 'MFF adds Blue Row Desk for sim-funded traders',
    was: '',
    is: 'Sim-funded accounts bought on or after Dec 23, 2026 get a Blue Row Desk invitation at the 10th payout; after it every sim-funded account closes and only Eval to Live plans can be bought, permanently',
    note: 'Accepting moves you live at Blue Row Capital (90/10, no DLL); declining pays 50% of the Reserve. Live accounts can\'t be refused. For Rapid accounts bought from Dec 14, 2026, buffer funds can\'t be withdrawn on moving live with fewer than 30 trading days.',
    source: 'https://myfundedfutures.com/terms',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-12-29', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule', correction: true,
    headline: 'No current MFF page states a 10-evaluation cap',
    was: 'Up to 10 active evaluations; 5 sim-funded if all are 25K/50K, 3 if any is 100K/150K',
    is: 'No evaluation cap is stated on any current MFF page; the two articles behind the old rule were removed',
    note: 'Per-plan limits still apply: Pro 1 per size, Builder 1 (2 on 25K), Rapid EOD 3 and Signature 1. MFF also stopped accepting crypto payments on Dec 11, 2026, and sells Studio Instant (straight-to-sim-funded 5K and 10K) only to traders who have passed an MFF evaluation or held a sim-funded account (within the last 12 months, per MFF\'s plan page).',
    source: 'https://help.myfundedfutures.com/',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-12-29', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'rule',
    headline: 'FundedNext Direct repriced',
    was: 'List $284.99 / $584.99 / $754.99; first purchase $149.99 / $309.99 / $399.99, then $169.99 / $349.99 / $449.99',
    is: 'List $249.99 / $516.99 / $666.99; a new user\'s first purchase $129.99 / $269.99 / $349.99, then $149.99 / $309.99 / $399.99 (from Dec 18, 2026)',
    note: 'This also settles the earlier $149.99 vs $144.99 conflict for Direct 50K. Direct\'s rules are unchanged.',
    source: 'https://helpfutures.fundednext.com/en/articles/17228899',
    firmPage: 'fundednext'
  },
  {
    date: '2026-12-29', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'promo',
    headline: 'FundedNext\'s Flex offer price now covers only a new user\'s first purchase',
    was: 'Flex offer prices for your first 2 purchases',
    is: 'Flex $74.99 / $144.99 / $259.99 on a new futures user\'s first purchase, then $84.99 / $159.99 / $289.99 (from Dec 15, 2026)',
    note: 'One offer now runs across every FundedNext futures plan. FundedNext\'s price table still labels the Flex column as the first 2 purchases, so its pages disagree.',
    source: 'https://helpfutures.fundednext.com/en/articles/15834431',
    firmPage: 'fundednext'
  },
  {
    date: '2026-12-29', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'payout',
    headline: 'FundedNext adds per-method withdrawal caps and a processing fee',
    was: 'Methods listed with only a $1,000 bank-transfer minimum',
    is: 'USDT or USDC $250-$1,000, RiseWorks $250 minimum, card $250-$3,000, bank transfer $1,000-$50,000, FNmarkets $250 minimum, plus a processing fee of up to 3.5% (from Dec 4, 2026)',
    note: 'Crypto\'s $1,000 cap sits below the largest Flex and Direct withdrawals. FundedNext\'s published payout total (all programs) now reads $453.1M+.',
    source: 'https://helpfutures.fundednext.com/en/articles/17242085',
    firmPage: 'fundednext'
  },
  {
    date: '2026-12-29', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'rule',
    headline: 'FundedNext bans straddle orders',
    was: 'News trading allowed with no straddle rule',
    is: 'Straddle orders (buy and sell stops or limits on both sides of price) are banned from Dec 18, 2026; news trading itself is still allowed',
    note: 'FundedNext also paused inactivity breaches for every futures account from Dec 22, 2026 to Jan 4, 2027, and its limited Labs futures account FNL:006 has expired.',
    source: 'https://helpfutures.fundednext.com/en/articles/14298337',
    firmPage: 'fundednext'
  },
  {
    date: '2026-12-29', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'promo',
    headline: 'Code CHAMP takes 10% off Vest evaluations and 5% off Instant',
    was: '5% off (Vest\'s own page, Nov 30, 2026)',
    is: '10% off every evaluation (1-Step cards $90 / $180 / $430 / $850 to $81 / $162 / $387 / $765) and 5% off Instant, on Vest\'s own checkout through Champ\'s link, Dec 29, 2026',
    note: 'Champ\'s link now applies CHAMP automatically. Vest calls the doubled evaluation rate for creator codes a limited-time offer with no end date. PropChamps earns a commission when you buy through our links or with code CHAMP.',
    source: 'https://next.vestmarkets.com/vest-capital',
    firmPage: 'vest-capital'
  },
  {
    date: '2026-12-29', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'payout',
    headline: 'Vest payouts now go to a Payout Balance',
    was: 'Claim profit any time into the Primary Account, then withdraw USDC',
    is: 'Request Payout (from Dec 20, 2026) from an account with no open positions or orders: $1 minimum, usually paid within 24 hours into a Payout Balance, withdrawn as 1 to 150,000 USDC per request on Base or Arbitrum One',
    note: 'Vest no longer states a $50,000 rolling 24-hour withdrawal limit. A tax profile (W-9 or W-8) is required to receive payouts.',
    source: 'https://docs.vestmarkets.com/',
    firmPage: 'vest-capital'
  },
  {
    date: '2026-12-29', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'rule', correction: true,
    headline: 'Vest caps funded accounts at $500,000 of starting capital',
    was: 'Up to 10 Live funded accounts',
    is: 'Up to 10 accounts in the Funded Phase (Instant included) with at most $500,000 of total starting capital, and up to 100 evaluations per profile',
    note: 'Vest\'s Prop Terms, updated Dec 28, 2026, also add Iraq and Somalia to the prohibited countries. US and UK eligibility is still unconfirmed.',
    source: 'https://next.vestmarkets.com/prop-terms-of-service',
    firmPage: 'vest-capital'
  },
  {
    date: '2026-11-30', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'promo',
    headline: 'Code CHAMP takes 50% off every Lucid account',
    was: 'Code CHAMP, with prices from our Oct 5 checkout check',
    is: '50% off Pro, Flex, Daily and Direct, confirmed at checkout on Nov 30, 2026',
    note: 'We now show Lucid\'s list prices (Pro $116 / $180 / $272 / $365 with the DLL on) and CHAMP\'s 50% separately, so Pro 25K is $58 with the code. Lucid\'s resets aren\'t coupon-discounted.',
    source: 'https://lucidtrading.com/',
    firmPage: 'lucid-trading',
    superseded: { date: '2026-12-29', note: "Lucid raised Pro, Flex and Daily list prices on Dec 15-16, 2026 (Pro $117.43 / $181.43 / $280.16 / $375.96 with the DLL on), so Pro 25K is $58.72 with CHAMP's 50%. The 50% itself is unchanged." }
  },
  {
    date: '2026-11-30', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'rule',
    headline: 'Lucid\'s daily loss limit is a choice at purchase, and on is cheaper',
    was: 'DLL optional with no stated price effect; Pro 25K listed with no DLL',
    is: 'DLL on by default ($600 / $1,200 / $1,800 / $2,700, Pro 25K included) on Pro, Flex and Daily; switching it off costs more and drops on-demand payouts',
    note: 'With the DLL on, funded accounts can request payouts intraday (6:00 PM to 3:45 PM ET). The LucidScale DLL above the initial trail is published for Pro funded accounts and Direct 50K+; LucidDaily keeps a fixed DLL, and Lucid\'s pages conflict on Flex.',
    source: 'https://support.lucidtrading.com/en/articles/16226068-lucidpro-customization',
    firmPage: 'lucid-trading'
  },
  {
    date: '2026-11-30', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'rule',
    headline: 'LucidDaily adds a 30% consistency option and an EOD funded drawdown',
    was: '40% evaluation consistency (50% add-on); funded Daily always intraday',
    is: '30%, 40% or 50% consistency; with an EOD evaluation you can also pick an EOD funded drawdown',
    note: 'The 30% option is cheaper and only comes with an EOD evaluation and EOD funded drawdown; the 50% add-on isn\'t available with EOD funded. Daily now starts at $72 / $94 / $158 / $229 list (Intraday evaluation and funded, DLL on).',
    source: 'https://support.lucidtrading.com/en/articles/16033858-luciddaily-customization',
    firmPage: 'lucid-trading',
    superseded: { date: '2026-12-29', note: "The options still stand, but LucidDaily was repriced on Dec 15-16, 2026 and now starts at $74.86 / $99.71 / $162.74 / $235.87 list." }
  },
  {
    date: '2026-11-30', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'promo',
    headline: 'Code CHAMP takes 30% off at Tradeify',
    was: 'No confirmed CHAMP percentage on file',
    is: '30% off, tested at Tradeify\'s checkout on Nov 30, 2026 (a 25K plan went from $219 to $153.30)',
    note: 'Tradeify\'s help center says promo codes don\'t apply to resets, and traders it moves to Elite-Only Mode get no discounts.',
    source: 'https://tradeify.co/',
    firmPage: 'tradeify'
  },
  {
    date: '2026-11-30', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'rule',
    headline: 'Tradeify Select 50K price and reset go up',
    was: 'Select 50K $165, reset $109',
    is: 'Select 50K $174, reset $119 (40% consistency option)',
    note: 'The other Select sizes are unchanged at $109 / $265 / $369. Tradeify\'s raw page code still carries the old $165 and $109; its pricing reference and rendered homepage show the new figures.',
    source: 'https://help.tradeify.co/en/articles/14369021-tradeify-pricing-reference',
    firmPage: 'tradeify'
  },
  {
    date: '2026-11-30', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'feature',
    headline: 'Tradeify Select adds a 30% consistency option',
    was: '',
    is: 'Select evaluations can be bought with a 30% rule for $99 / $145 / $229 / $319 (25K-150K), with a 4-day minimum',
    note: 'The default 40% rule keeps a 3-day minimum and the 50% add-on a 2-day minimum. The add-on now costs $135 / $216 / $329 / $459, and add-on accounts have lower Flex payout caps ($2,000 / $3,000 / $4,000 on 50K-150K).',
    source: 'https://help.tradeify.co/en/articles/12853921-select-evaluation-accounts',
    firmPage: 'tradeify'
  },
  {
    date: '2026-11-30', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'account-size',
    headline: 'Tradeify Select 300K is now a permanent plan',
    was: 'A limited 300K Select tier ($449 list)',
    is: 'Permanent Select 300K: $14,000 target, $8,000 drawdown, $4,000 DLL, Flex payouts up to $10,000',
    note: 'Tradeify\'s help center lists it at $570; its homepage card showed $525 on Nov 30, 2026. No resets, KYC before purchase, at most 5 purchases per 30 days and 3 funded 300K accounts.',
    source: 'https://help.tradeify.co/en/articles/17845238-300k-select-account-permanent-plan',
    firmPage: 'tradeify'
  },
  {
    date: '2026-11-30', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'rule',
    headline: 'Tradeify Lightning 100K gets a smaller DLL and drawdown',
    was: '100K: $2,500 DLL, $4,000 drawdown',
    is: '100K bought from Nov 23, 2026: $2,250 DLL, $3,500 drawdown',
    note: 'Lightning 100K accounts bought before Nov 23 keep $2,500 and $4,000. Tradeify\'s own DLL article still shows the old figures; the dated section of its Lightning article and its homepage show the new ones.',
    source: 'https://help.tradeify.co/en/articles/10495938-lightning-funded-accounts',
    firmPage: 'tradeify'
  },
  {
    date: '2026-11-30', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'feature',
    headline: 'Tradeify sells a limited Inter Miami V2 plan',
    was: '',
    is: '10K / 25K / 50K, micros only, static $500 / $1,000 / $1,500 drawdown, no consistency rule or minimum days',
    note: 'Payouts any time, split 80% to you, 10% to a live fund and 10% to Tradeify; $12,000 of requested payouts moves you to a Miami Live account. Tradovate only, one buyer per household, up to 3 funded Miami accounts.',
    source: 'https://help.tradeify.co/en/articles/18370624-miami-plan-v1-v2-faq',
    firmPage: 'tradeify',
    superseded: { date: '2026-12-29', note: "Tradeify replaced Inter Miami V2 with Miami Plan V3 on Dec 20, 2026: a permanent 10K / 25K / 50K plan where you choose the target, split and DLL at purchase." }
  },
  {
    date: '2026-11-30', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'platform', correction: true,
    headline: 'Tradeify supports NinjaTrader, TradingView and three more platforms',
    was: 'Tradovate, WealthCharts, Tradesea and Rithmic',
    is: 'Tradovate (with NinjaTrader and TradingView), Rithmic (Tradesea, Quantower, Sierra Chart and R|Trader) and WealthCharts',
    note: 'Every broker option costs the same; Sierra Chart needs its own paid subscription.',
    source: 'https://help.tradeify.co/en/articles/10468221-supported-platforms',
    firmPage: 'tradeify'
  },
  {
    date: '2026-11-30', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'rule',
    headline: 'Apex EOD Trail 50K list price rises to $599',
    was: '$590',
    is: '$599 on Rithmic, Tradovate and WealthCharts',
    note: 'It was $590 in Apex\'s Oct 24, Nov 2 and Nov 19 pricing. The other EOD Standard sizes are unchanged ($490 / $1,190 / $2,190).',
    source: 'https://apextraderfunding.com/',
    firmPage: 'apex-trader'
  },
  {
    date: '2026-11-30', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'rule',
    headline: 'Apex PA activation fee shows as $69 at every size',
    was: 'Standard builds charge an activation fee; amount not confirmed',
    is: '$69 one-time at every size and type on Apex\'s site, Nov 30, 2026; No-Activation builds pay none',
    note: 'Apex\'s October and November pricing showed $89 / $99 / $129 / $149 (Intraday) and $109 / $129 / $139 / $159 (EOD), and its help center says discounted activation fees end with the promotion. Coupon codes don\'t cover activation fees or resets.',
    source: 'https://apextraderfunding.com/help-center/billing/coupon-codes/',
    firmPage: 'apex-trader',
    superseded: { date: '2026-12-29', note: "$69 was a sale price. Outside Apex's December 2026 sales the fee was $79 (Intraday) or $99 (EOD) at every size, and it changes during sales." }
  },
  {
    date: '2026-11-30', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'feature',
    headline: 'Apex adds a limited-time $50K Instant Sim Funded account',
    was: '',
    is: '$50K, skips the evaluation, $1,970 list one-time',
    note: '$1,500 intraday trailing drawdown, a $1,000 daily loss limit that closes the account, 55% consistency between payouts, 2 trading days minimum and a maximum of 5 accounts. Apex lists it under limited-time products.',
    source: 'https://apextraderfunding.com/help-center/limited-time/instant-sim-funding/',
    firmPage: 'apex-trader',
    superseded: { date: '2026-12-29', note: "Apex lowered the $50K Instant's list price to $1,790 around Dec 21, 2026; its rules are unchanged." }
  },
  {
    date: '2026-11-30', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'rule', correction: true,
    headline: 'Both Apex funded account types use a tiered daily loss limit',
    was: 'EOD funded accounts listed with the fixed $500 / $1,000 / $1,500 / $2,000 DLL',
    is: 'The fixed DLL applies to EOD evaluations only; every funded PA (Intraday or EOD) has a tiered, soft DLL set from the prior close',
    note: 'For example 50K runs from $1,000 to $3,000 as the account grows. Funded PAs also scale contracts, up to 2 / 4 / 6 / 10 minis.',
    source: 'https://apextraderfunding.com/help-center/additional-helpful-items/daily-loss-limit-explained/',
    firmPage: 'apex-trader'
  },
  {
    date: '2026-11-30', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'rule',
    headline: 'Alpha Zero 50K rises to $169 a month',
    was: '$139 a month, $119 evaluation reset',
    is: '$169 a month, $149 evaluation reset',
    note: 'Changed on or before Oct 28, 2026, per Alpha\'s help center. Zero 25K and 100K are unchanged ($89 and $279).',
    source: 'https://help.alpha-futures.com/en/articles/11771813-zero-account-overview',
    firmPage: 'alpha-futures'
  },
  {
    date: '2026-11-30', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'feature',
    headline: 'Alpha Standard adds an optional no-consistency add-on',
    was: '',
    is: '+$70 / +$90 / +$110 (50K-150K) removes the 40% consistency rule on the qualified account',
    note: 'Seen on Alpha\'s Standard pricing cards on Nov 30, 2026; the same amount is added to the evaluation reset. It isn\'t in Alpha\'s help center yet.',
    source: 'https://alpha-futures.com/product/standard',
    firmPage: 'alpha-futures'
  },
  {
    date: '2026-11-30', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'account-size',
    headline: 'Take Profit Trader replaces its single evaluation with three plans',
    was: 'One Test in 25K, 50K, 75K, 100K and 150K',
    is: 'Intraday, Classic and EOD plans, each in 25K, 50K and 150K (from Nov 23, 2026)',
    note: 'Monthly Test list prices: Intraday $110 / $150 / $360, Classic $150 / $170 / $465, EOD $160 / $209 / $499. 75K and 100K can no longer be bought; accounts bought before Nov 23 keep their legacy rules.',
    source: 'https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/40739474201501',
    firmPage: 'take-profit-trader'
  },
  {
    date: '2026-11-30', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'rule',
    headline: 'Take Profit Trader\'s EOD plan has a daily loss limit',
    was: 'No daily loss limit at any size or stage',
    is: 'EOD plan: $500 / $1,000 / $2,500 at Test, PRO and PRO+; Intraday and Classic still have none',
    note: 'It is a soft stop when the balance is at or above the starting balance and fails the account below it. The EOD plan also uses an end-of-day drawdown at every stage.',
    source: 'https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/40419036993437',
    firmPage: 'take-profit-trader'
  },
  {
    date: '2026-11-30', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'rule',
    headline: 'Take Profit Trader 25K drawdown cut to $1,000, 150K capped at 12 minis',
    was: '25K drawdown $1,500; 150K max 15 minis',
    is: '25K drawdown $1,000; 150K max 12 minis (120 micros) on every new plan',
    note: 'Legacy 25K and 150K accounts keep $1,500 and 15 minis. The 150K Test reset is now $249 on Classic.',
    source: 'https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/40824556669469',
    firmPage: 'take-profit-trader'
  },
  {
    date: '2026-11-30', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'payout',
    headline: 'Take Profit Trader PRO accounts get a daily profit limit',
    was: '',
    is: '$10,000 a day on Intraday and Classic PRO, $5,000 on EOD',
    note: 'Hitting it closes positions and pauses trading until the next session. TPT says it isn\'t a payout cap, and PRO+ has none.',
    source: 'https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/40739474201501',
    firmPage: 'take-profit-trader'
  },
  {
    date: '2026-11-30', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'promo',
    headline: 'Code CHAMP showed a flat $40 discount on Take Profit Trader\'s banner',
    was: 'CHAMP amount not confirmed',
    is: 'A flat $40 discount, per Take Profit Trader\'s own site banner through our link on Nov 30, 2026',
    note: 'The $130 PRO activation fee is charged separately after you pass.',
    source: 'https://takeprofittrader.com/',
    firmPage: 'take-profit-trader',
    superseded: { date: '2026-12-29', note: "Take Profit Trader's own price list, loaded through our link on Dec 29, 2026, priced every Test at 40% off list with CHAMP; the banner's \"$40\" doesn't match the price TPT charges. Whether anything comes off the $130 activation fee isn't confirmed." }
  },
  {
    date: '2026-11-30', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'rule',
    headline: 'Top One Elite Daily 150K DLL lowered to $1,750',
    was: '$1,850',
    is: '$1,750 in evaluation and funded',
    note: 'Top One changed it around Nov 17, 2026. Its older comparison article implied $1,850 until it was updated on Dec 9, 2026.',
    source: 'https://help.toponefutures.com/en/articles/15056388',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-11-30', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'feature',
    headline: 'Top One stops selling its No-DLL add-on',
    was: 'Optional No-DLL add-on on Elite Access, Elite Daily and Ignite',
    is: 'Discontinued on Nov 30, 2026; accounts bought with it keep it',
    note: '',
    source: 'https://help.toponefutures.com/en/articles/17635087-no-daily-loss-limit-add-on-not-available-for-purchase',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-11-30', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'rule',
    headline: 'Top One Elite Access Intraday activation fees go up',
    was: '$69 / $94 / $129 / $179',
    is: '$90 / $123 / $168 / $233 (25K-150K)',
    note: 'Intraday funded resets are $149 / $249 / $449 / $649. The funded intraday drawdown locks at the starting balance + $100 after the first payout request.',
    source: 'https://help.toponefutures.com/en/articles/17059911-elite-access-intraday-activation-fees-explained',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-11-30', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'feature',
    headline: 'Top One adds an Elite Access Static variant',
    was: '',
    is: '$39 evaluation with a static drawdown of $1,000 / $2,000 / $3,000 / $4,000, EOD trailing once funded',
    note: 'Same activation fees, resets, 6% target, 30-day window and 40% funded consistency as Elite Access. Help articles first dated Nov 2, 2026.',
    source: 'https://help.toponefutures.com/en/articles/17889367-elite-access-static-accounts-overview',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-11-30', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'platform',
    headline: 'Top One adds Hyperprop',
    was: 'Tradovate, NinjaTrader, TradingView, BlackArrow and WealthCharts',
    is: 'Hyperprop added (browser-based) for Elite Access, Elite Daily, Ignite and Instant Sim Funded',
    note: 'The platform choice is permanent for each account. Hyperprop has built-in copy trading, but Top One\'s same-type, same-size copy rule still applies.',
    source: 'https://help.toponefutures.com/en/articles/18535632-hyperprop-platform-overview',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-11-30', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'promo', correction: true,
    headline: 'We no longer show a CHAMP percentage for Top One',
    was: 'CHAMP listed with a percentage we hadn\'t confirmed at checkout',
    is: 'Use code CHAMP at checkout; we couldn\'t confirm the amount without opening an account',
    note: 'That figure was never confirmed at checkout.',
    source: '',
    firmPage: 'top-one-futures',
    superseded: { date: '2026-12-29', note: "Top One's checkout preview shows the price with CHAMP without an account. We still show no site-wide CHAMP figure for Top One." }
  },
  {
    date: '2026-11-30', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'rule', correction: true,
    headline: 'Top One Elite Daily can\'t be passed in one day',
    was: 'Pass in 1 day',
    is: 'No stated minimum, but the 40% evaluation consistency rule means at least 3 trading days in practice',
    note: 'Top One\'s own compliant example takes 3 days. Elite Access still allows a 1-day pass, with 30 days to reach the target.',
    source: 'https://help.toponefutures.com/en/articles/13904734',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-11-30', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'feature',
    headline: 'MFF\'s Studio plans become the permanent Signature plan',
    was: 'Limited Studio plans (#001 $10K, #002 $20K, #003 $5K)',
    is: 'Signature 5K / 10K / 20K: micros only, static drawdown, no DLL or consistency rule, payouts any time',
    note: 'MFF\'s plan page lists $125 / $233 / $467; its Signature help article lists $75 / $140 / $280. Sim-funded accounts pay 80/20 with a $2,500 / $5,000 / $10,000 daily profit cap; one Signature account at a time.',
    source: 'https://help.myfundedfutures.com/en/articles/18543937-signature-plans-a-comprehensive-guide',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-11-30', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule',
    headline: 'MFF Rapid EOD repriced, with a new DLL version',
    was: '$145 / $225 (25K / 50K), no DLL',
    is: '$162 / $275 by default; an optional DLL version costs $145 / $200',
    note: 'The DLL version adds a $500 / $1,000 soft pause in evaluation and funded that resets at 6 PM ET. You pick it at checkout; existing accounts keep their rules. The new prices date from Nov 10, 2026.',
    source: 'https://help.myfundedfutures.com/en/articles/18337038-rapid-eod-with-dll-a-detailed-look',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-11-30', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule',
    headline: 'MFF redesigns its Pro plan',
    was: 'No per-size limit on sim-funded Pro accounts',
    is: 'One sim-funded Pro per size (50K, 100K and 150K) from Nov 23, 2026; the funded drawdown turns static at the starting balance + $100 after the first payout',
    note: 'Pro live accounts start at $0 with no DLL; up to $5,000 of sim profit goes into a Reserve paid out later. Traders already holding more Pro accounts keep them.',
    source: 'https://help.myfundedfutures.com/en/articles/17573707-comprehensive-look-into-redesigned-pro-plan',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-11-30', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'feature',
    headline: 'MFF Builder 50K adds a $1,500-drawdown version',
    was: '',
    is: 'Builder 50K with a $1,500 max loss for $125 (default $2,000 max loss for $153)',
    note: 'Its buffer is $1,600; every other Builder rule is the same.',
    source: 'https://help.myfundedfutures.com/en/articles/14290805-builder-plan-50k-a-comprehensive-guide',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-11-30', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule', correction: true,
    headline: 'MFF\'s 7-day inactivity rule covers every account',
    was: 'Listed for Pro only',
    is: 'Any one-time account, sim funded included, can be closed after 7 calendar days without a trade',
    note: 'An inactivity breach on a sim-funded account forfeits its profits. MFF has applied the rule since Aug 25, 2026; we hadn\'t listed it for every plan.',
    source: 'https://help.myfundedfutures.com/en/articles/16596524-inactivity-rule-one-time-payment-model',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-11-30', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'promo', correction: true,
    headline: 'We no longer show a CHAMP percentage for MFF',
    was: 'CHAMP listed with a percentage we hadn\'t confirmed for every plan',
    is: 'Use code CHAMP at checkout; no percentage is confirmed for every plan',
    note: '',
    source: '',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-11-30', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'platform', correction: true,
    headline: 'MFF supports 8 platforms',
    was: 'NinjaTrader, Tradovate, TradingView, Quantower and Hyperprop',
    is: 'Adds Volumetrica, DeepChart/DeepDom and ATAS',
    note: 'Signature accounts trade on Hyperprop only.',
    source: 'https://help.myfundedfutures.com/en/articles/8528335-overview-of-supported-platforms-at-mffu',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-11-30', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'feature',
    headline: 'FundedNext stops selling Legacy',
    was: 'Flex, Legacy and Rapid',
    is: 'Flex, Rapid and Direct',
    note: 'Legacy is gone from FundedNext\'s plan picker, price table and reset table, and its page redirects; existing Legacy accounts keep their rules.',
    source: 'https://helpfutures.fundednext.com/en/articles/17225718-what-types-and-sizes-of-challenges-are-available-at-fundednext-futures',
    firmPage: 'fundednext'
  },
  {
    date: '2026-11-30', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'account-size',
    headline: 'FundedNext Direct now comes in 50K, 100K and 150K',
    was: '50K only',
    is: '50K / 100K / 150K, list $284.99 / $584.99 / $754.99',
    note: 'First-purchase offer $149.99 / $309.99 / $399.99, then $169.99 / $349.99 / $449.99. Max loss $2,000 / $3,500 / $5,000, soft DLL $1,000 / $2,000 / $3,000, 20% perpetual consistency, withdrawals of $800-$1,200 / $1,500-$2,000 / $2,000-$2,500, no resets.',
    source: 'https://helpfutures.fundednext.com/en/articles/17430065-fundednext-futures-direct-account-all-rules',
    firmPage: 'fundednext',
    superseded: { date: '2026-12-29', note: "The three sizes stand, but FundedNext repriced Direct on Dec 18, 2026: list $249.99 / $516.99 / $666.99, a new user's first purchase $129.99 / $269.99 / $349.99, then $149.99 / $309.99 / $399.99." }
  },
  {
    date: '2026-11-30', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'rule',
    headline: 'FundedNext Rapid repriced',
    was: '$79.99 / $169.99 / $279.99 offer for everyone',
    is: 'List $125.99 / $299.99 / $483.99; first-purchase offer $64.99 / $149.99 / $249.99 for new futures users, then $74.99 and up',
    note: 'The offer started Nov 5, 2026. Rapid Pro\'s optional DLL add-on takes $20 / $40 / $50 off. FundedNext also now publishes reset fees (Rapid Pro $72.99 / $172.99 / $287.99).',
    source: 'https://helpfutures.fundednext.com/en/articles/18568699-fundednext-futures-rapid-pro',
    firmPage: 'fundednext'
  },
  {
    date: '2026-11-30', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'payout',
    headline: 'FundedNext Rapid withdrawal caps now rise with each payout',
    was: 'Flat $800 / $1,200 / $2,500 per withdrawal',
    is: '$600 / $1,000 / $2,000 for withdrawals 1-3, then $850 / $1,250 / $2,500 for withdrawals 4-5',
    note: 'Same on Rapid Pro and Rapid Daily; the $250 minimum and the 5-reward limit are unchanged.',
    source: 'https://helpfutures.fundednext.com/en/articles/17242064-how-can-i-withdraw-my-performance-reward',
    firmPage: 'fundednext'
  },
  {
    date: '2026-11-30', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'promo',
    headline: 'Code CHAMP took 5% off at Vest Capital',
    was: 'Code CHAMP, PropChamps\' referral code at Vest; no discount confirmed',
    is: '5% off: Vest\'s own page applied it to CHAMP on Nov 30, 2026 ($1,000 to $950, $2,000 to $1,900)',
    note: 'PropChamps earns a commission on Vest purchases made with the code or our link.',
    source: 'https://next.vestmarkets.com/vest-capital',
    firmPage: 'vest-capital',
    superseded: { date: '2026-12-29', note: "On Dec 29, 2026 Vest's own checkout, opened through Champ's link, took 10% off evaluations and 5% off Instant with CHAMP." }
  },
  {
    date: '2026-11-30', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'feature',
    headline: 'Vest withdraws its 2-Step and every hard daily loss limit',
    was: '2-Step in the builder; optional 3% to 5% daily loss limits on evaluations',
    is: 'Instant and 1-Step only, with no hard-breach daily loss limit on any plan (from Nov 23, 2026)',
    note: 'Accounts bought earlier keep their rules. Vest says limited numbers of 2-Step and daily-limit accounts will return through Vest Experimental, and it added optional personal limits you set yourself.',
    source: 'https://docs.vestmarkets.com/',
    firmPage: 'vest-capital'
  },
  {
    date: '2026-11-30', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'rule',
    headline: 'Vest 1-Step evaluation cards repriced',
    was: '$75 / $150 / $375 / $745 ($5K-$50K)',
    is: '$90 / $180 / $430 / $850',
    note: 'Same 10% target, 6% static drawdown and 80% split, now with no daily loss limit. The custom builder runs $13 to $5,200.',
    source: 'https://next.vestmarkets.com/vest-capital',
    firmPage: 'vest-capital'
  },
  {
    date: '2026-11-30', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'account-size',
    headline: 'Vest adds $1K, $2.5K and $100K accounts',
    was: '$500 to $50K',
    is: 'Instant and 1-Step from $1K to $100K (Instant $500 too)',
    note: 'Instant costs $40 for $1K, $100 for $2.5K and $4,000 for $100K; the $100K accounts need identity verification.',
    source: 'https://next.vestmarkets.com/vest-capital',
    firmPage: 'vest-capital'
  },
  {
    date: '2026-11-30', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'rule',
    headline: 'Vest\'s prop program moves to a Delaware company',
    was: 'Vest Exchange Inc. (Panama), Panama law and arbitration',
    is: 'Vest Labs Inc. (Delaware), Delaware law, AAA arbitration in Wilmington or remotely (Prop Terms updated Nov 23, 2026)',
    note: 'The exchange and the Primary Account where claimed profit lands are still run by Vest Exchange Inc. in Panama, whose terms bar US persons, so US eligibility is still unconfirmed.',
    source: 'https://next.vestmarkets.com/prop-terms-of-service',
    firmPage: 'vest-capital'
  },
  {
    date: '2026-11-05', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'promo',
    headline: 'Code CHAMP and our referral link added for Vest Capital',
    was: 'No PropChamps code at Vest',
    is: 'Code CHAMP, PropChamps\' referral code at Vest; no discount confirmed, so Vest\'s list prices apply',
    note: 'PropChamps earns a commission on Vest purchases made with the code or our link. Vest\'s Prop Terms let referral partners advertise only discounts Vest has authorized in writing, so we show none until Vest confirms one.',
    source: 'https://next.vestmarkets.com/vest-capital',
    firmPage: 'vest-capital',
    superseded: { date: '2026-11-30', note: "Vest's own page applied 5% off to code CHAMP on Nov 30, 2026 ($1,000 to $950 and $2,000 to $1,900), so we now show CHAMP as a 5% code." }
  },
  {
    date: '2026-11-05', firm: 'vest-capital', firmName: 'Vest Capital', logo: '/logos/vest.png',
    category: 'feature',
    headline: 'Vest Capital added as our first multi-asset firm',
    was: '',
    is: 'Vest Capital is now covered: Instant, 1-Step and a builder-only 2-Step on USDC perpetual contracts on Vest\'s own venue, not CME futures. Instant runs $10 to $2,000 for $500 to $50K accounts, 1-Step $75 to $745 and 2-Step $15 to $175 (Vest\'s site, Nov 5, 2026)',
    note: 'Crypto trades 24/7 and stocks, ETFs, indices (including ES and NQ perps), FX and commodities 24/5, with hourly funding, so Vest is labelled multi-asset everywhere and kept out of futures-only claims. Vest\'s Prop Trading Terms say every account, Instant included, is simulated, and payouts are compensation from Vest\'s own funds; profit claims are processed in 24 hours and withdrawn as USDC to a crypto wallet. US eligibility is unconfirmed (the Prop Terms allow US residents, the Exchange Terms bar US persons), the operator is Vest Exchange Inc., a Panama company, and Vest publishes no payout total. We had no PropChamps code at Vest when we added it.',
    source: 'https://next.vestmarkets.com/vest-capital',
    firmPage: 'vest-capital',
    superseded: { date: '2026-11-30', note: "Since Nov 23, 2026 Vest sells Instant ($500 to $100K) and 1-Step only: the 2-Step and every hard daily loss limit were withdrawn and the 1-Step cards cost $90 to $850. The prop program is now run by Vest Labs Inc., a Delaware corporation; the Primary Account is still run by Vest Exchange Inc. in Panama. On eligibility, the Prop Terms don't list the US or the UK as prohibited (that isn't a permission), while the Exchange Terms bar both, so US and UK eligibility is unconfirmed." }
  },
  {
    date: '2026-10-23', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'payout', correction: true,
    headline: 'Tradeify Lightning pays every 5 days, not on demand',
    was: 'Lightning listed with instant / on-demand payouts',
    is: 'Every 5 days as marketed, with no fixed minimum days: a payout profit goal plus 20% / 25% / 30% consistency, $1,000 minimum',
    note: '"Instant" describes how Lightning is funded (no evaluation), not how it pays. Also updated: Growth evaluation resets are $169 / $229 on 100K / 150K (were $155 / $215). Tradeify\'s help center blocked our fetch, so Lightning\'s profit goals and caps come from search-index excerpts of it.',
    source: 'https://tradeify.co/',
    firmPage: 'tradeify',
    superseded: { date: '2026-11-30', note: "Tradeify's help center (read directly on Nov 30, 2026) says Lightning has no minimum trading-day count: you can request once the payout profit goal and consistency rule are met. It is marketed as 5-day payouts, and the profit goals and caps above are confirmed." }
  },
  {
    date: '2026-10-23', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'rule',
    headline: 'Lucid Flex and Daily evaluations use a 40% consistency rule',
    was: '50% evaluation consistency on Flex and Daily',
    is: '40% as standard; 50% is a paid add-on',
    note: 'Also corrected: Pro and Direct have no fixed payout window (eligibility is a profit goal plus the 40% or 20% consistency rule), Pro 25K has no DLL, and the 5-funded-account limit is per household across every Lucid account type. Lucid\'s own articles still disagree on Daily\'s evaluation consistency (we follow the newest, dated Oct 20) and on the Pro 25K DLL (we follow its evaluation and DLL articles).',
    source: 'https://support.lucidtrading.com/',
    firmPage: 'lucid-trading',
    superseded: { date: '2026-11-30', note: "Pro 25K has a $600 DLL when the DLL is on (Lucid's default and cheaper build), and LucidDaily now also offers a 30% consistency option." }
  },
  {
    date: '2026-10-23', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'rule', correction: true,
    headline: 'Alpha account limits: 5 qualified accounts per plan, 3 on Advanced',
    was: '3 funded accounts per household, $450K combined',
    is: 'Zero 5 · Standard 5 (3 if bought before Jul 27, 2026) · Direct 5 · Advanced 3',
    note: 'Also corrected: the $79-$289 resets are evaluation resets (qualified resets are $399-$999), Direct has no winning-day rule, minimum requests are $200 (Zero), $500 (Standard, Direct) and $1,000 (Advanced), and Alpha\'s published total is $70M in performance fees paid.',
    source: 'https://help.alpha-futures.com/en/articles/9492088',
    firmPage: 'alpha-futures'
  },
  {
    date: '2026-10-23', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'rule', correction: true,
    headline: 'Top One Elite Access: $39 evaluation, activation fee after you pass',
    was: 'Listed at $139 / $218 / $259 / $359 with no funded DLL',
    is: '$39 one-time evaluation at every size, then a $139 / $189 / $259 / $359 activation fee; funded DLL $500 / $1,000 / $1,250 / $1,750',
    note: 'Elite Access payouts are on request after 5 profitable days, not on a fixed 5-day calendar. Also updated: Instant Sim 2.0 caps are $1,000 / $2,000 / $2,500 / $3,000 per request for accounts bought on or after Jul 27, 2026, and Top One\'s published total is $30M+.',
    source: 'https://help.toponefutures.com/en/articles/14595016',
    firmPage: 'top-one-futures'
  },
  {
    date: '2026-10-23', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'feature',
    headline: 'Top One X-Ultra closed to new purchases',
    was: '',
    is: 'X-Ultra is no longer sold; X-Daily Spark is the current limited LaunchPad release',
    note: 'X-Daily Spark: 50K only, $39 evaluation, $189 activation, daily payouts and an 80/20 split. Existing X-Ultra accounts keep their rules. X-Daily Spark isn\'t in our plan tables yet.',
    source: 'https://help.toponefutures.com/',
    firmPage: 'top-one-futures',
    superseded: { date: '2026-11-30', note: "X-Daily Spark has since sold out. Top One's next LaunchPad release, X-HYPER, showed 0 of 1,500 accounts left on Nov 30, 2026." }
  },
  {
    date: '2026-10-23', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule', correction: true,
    headline: 'MFF Pro contract limits and payout cycle corrected',
    was: 'Pro max 5 / 10 / 15 minis · bi-weekly payouts · Rapid "scale up to $100K"',
    is: 'Pro max 3 / 6 / 9 minis · payouts every 14 calendar days · $100K sim payout cap per user',
    note: 'MFF\'s help center states no per-payout cap for Rapid: you need a $1,100 / $2,100 / $3,100 / $4,600 buffer first, and a $10K session moves you to Live. Builder\'s 150K cap is $4,500 per cycle.',
    source: 'https://help.myfundedfutures.com/',
    firmPage: 'my-funded-futures'
  },
  {
    date: '2026-10-23', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'payout', correction: true,
    headline: 'FundedNext Rapid minimum withdrawal is $250 at every size',
    was: '$250 / $250 / $500 by account size',
    is: '$250 minimum on every funded account',
    note: 'Prices updated to FundedNext\'s current offer prices: Flex $74.99 / $144.99 / $259.99 (first two purchases) and Rapid $79.99 / $169.99 / $279.99. FundedNext also sells a $50K Direct account (no challenge, 20% consistency) that isn\'t in our plan tables yet.',
    source: 'https://helpfutures.fundednext.com/',
    firmPage: 'fundednext',
    superseded: { date: '2026-11-30', note: "The $250 minimum applies to Flex and Rapid; Direct's minimum is $800 / $1,500 / $2,000 and Direct is now sold in 50K, 100K and 150K (in our plan tables). Rapid was repriced on Nov 5, 2026." }
  },
  {
    date: '2026-10-23', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'platform', correction: true,
    headline: 'Take Profit Trader platform list: 14 platforms',
    was: 'Three different platform lists (6, 9 and 13 names)',
    is: 'TradingView, NinjaTrader and Tradovate (CQG) plus 11 Rithmic platforms, MotiveWave included',
    note: 'Also logged: tests bought from Aug 17, 2026 need 3 minimum trading days (older tests 5), and wallet withdrawals of $250 or less carry a $50 fee.',
    source: 'https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/15173017163549',
    firmPage: 'take-profit-trader'
  },
  {
    date: '2026-08-17', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'rule',
    headline: 'Take Profit Trader — full TEST → PRO → PRO+ ladder documented',
    was: 'Single "Evaluation" entry · PRO+ split typo · placeholder platforms',
    is: 'TEST (eval) → PRO (sim 80/20) → PRO+ (live 90/10) ladder',
    note: 'Confirmed the daily loss limit remains removed at every stage (a homepage read that suggested a $1,100 DLL was a misread). Documented the three-stage ladder: TEST evaluation uses EOD trailing drawdown and 50% consistency; PRO is simulated-funded 80/20 with day-one payouts and switches to intraday trailing drawdown; PRO+ is a real live-market account at 90/10 with EOD drawdown. Fixed the PRO+ split (was mis-typed 90/20), added the real platform list, and clarified the $130 one-time activation vs monthly subscription. Standard eval is 5 minimum trading days. Sourced from the TPT site and current rule references.',
    source: '',
    firmPage: 'take-profit-trader',
    superseded: { date: '2026-11-30', note: "Take Profit Trader replaced the single Test with Intraday, Classic and EOD plans on Nov 23, 2026, and the EOD plan has a daily loss limit. Tests bought from Aug 17, 2026 need 3 minimum trading days, not 5, and PRO withdrawals have no minimum days once the balance clears the buffer." }
  },
  {
    date: '2026-08-17', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'rule',
    headline: 'Top One refresh — S2F dropped, four paths rebuilt from the site',
    was: 'Elite · Instant Sim · S2F · Ignite (mismatched plan data)',
    is: 'Elite Access · Elite Daily · Instant Sim · Ignite (all 90% split)',
    note: 'S2F Sim PRO is gone. Rebuilt all four paths cleanly: Elite Access (one-time 1-day pass, no DLL, 5-day payouts), Elite Daily (monthly eval, daily payouts, DLL $500-$1,850), Instant Sim Funded (monthly, skip eval, 20% consistency, trailing drawdown), Ignite (one-time instant funding, 15% consistency, now includes 150K). All pay a flat 90% split. List pricing added. Sourced from the Top One site.',
    source: '',
    firmPage: 'top-one-futures',
    superseded: { date: '2026-10-23', note: "Instant Sim Funded is a one-time purchase, not monthly (Sept 18, 2026 audit). Elite Access has a funded DLL ($500 / $1,000 / $1,250 / $1,750) and pays on request after 5 profitable days, not on a fixed 5-day calendar." }
  },
  {
    date: '2026-08-17', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule',
    headline: 'MFF lineup refresh — Flex retired, Rapid EOD added, Builder reworked',
    was: 'Rapid · Pro · Flex · Builder (50K-150K)',
    is: 'Rapid · Rapid EOD · Pro · Builder (25K/50K)',
    note: 'Flex is discontinued. New limited-time Rapid EOD keeps daily payouts but uses end-of-day drawdown in the funded stage (4-day pass, 30% eval consistency). Builder is now 25K/50K only with 48-hour sim payouts and a five-payout ladder to a real Live account at Blue Row Capital. Rapid confirmed: EOD in eval then intraday trailing once funded. Sourced from the MFF plan pages (rapid, rapid-eod, pro, builder).',
    source: '',
    firmPage: 'my-funded-futures',
    superseded: { date: '2026-10-05', note: "Builder is sold at 25K-150K again (one-time, with a per-size soft-pause DLL). The first request can come 48 hours after the first trade; each payout cycle then needs 2 trading days." }
  },
  {
    date: '2026-08-17', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'rule',
    headline: 'Alpha overhauled — Standard returns, new Direct plan, CHAMP now 40% off',
    was: 'Zero + Advanced live · Standard legacy-only · CHAMP 10% off',
    is: 'Zero · Standard · Advanced · Direct all live · CHAMP 40% off',
    note: 'Standard is back on the site (50K-150K, monthly $129/$239/$349). New one-time Direct plan added (straight-to-funded, 25K-150K, $349/$519/$689/$859, 20% consistency). Zero and Advanced list prices increased and Advanced dropped its $149 activation fee. Code CHAMP now takes 40% off. Sourced from the Alpha Futures site.',
    source: '',
    firmPage: 'alpha-futures',
    superseded: { date: '2026-10-23', note: "Alpha's own sale terms had changed by our Oct 23, 2026 check; the owner re-confirmed CHAMP's 40% at checkout on Oct 27, 2026." }
  },
  {
    date: '2026-08-17', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'rule',
    headline: 'Tradeify audit — Growth max accounts and Select target corrected',
    was: 'Growth listed 10 funded accounts · Select 50K target $2,500',
    is: 'Growth 5 funded accounts · Select 50K target $3,000',
    note: 'Also updated: Select evaluation reset fees now $75/$109/$169/$239, and Lightning 150K daily loss limit $3,000 (was $3,750) and max drawdown $5,250 (was $6,000). Growth, Select Daily/Flex funded paths, and all pricing verified unchanged. Sourced from Tradeify checkout configurator.',
    source: '',
    firmPage: 'tradeify',
    superseded: { date: '2026-11-30', note: "Select 50K now lists at $174 with a $119 reset, and Select adds a 30% consistency option (Tradeify's pricing reference, Nov 30, 2026)." }
  },
  {
    date: '2026-08-17', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'rule',
    headline: 'Apex refreshed — Intraday vs EOD split out, EOD DLL corrected',
    was: 'Combined Intraday/EOD entries · EOD DLL listed $500/$1,000/$2,000/$3,000',
    is: 'Intraday Trail (no DLL) and EOD Trail (DLL $500/$1,000/$1,500/$2,000) as separate plans',
    note: 'Full pricing added with the 90% CHAMP coupon (Standard and No-Activation-Fee variants, all sizes). Targets $1,500/$3,000/$6,000/$9,000, drawdown $1,000/$2,000/$3,000/$4,000, 1-day pass, 100% of first $25K then 90/10. Verified from Apex funding-path configurator.',
    source: '',
    firmPage: 'apex-trader',
    superseded: { date: '2026-09-18', note: "Apex pays 100% with no split, not \"100% of the first $25K then 90/10\"." }
  },
  {
    date: '2026-08-17', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'rule',
    headline: 'Lucid lineup refreshed — Daily added, LucidScale DLL, Black retired',
    was: 'Pro · Black · Flex · Direct',
    is: 'Pro · Flex · Daily · Direct (Black discontinued)',
    note: 'New LucidDaily (configurable eval — pick EOD/Intraday drawdown + DLL on/off, daily payouts). Funded accounts now use the LucidScale DLL model (60% of peak EOD above initial trail). Pro pays out in 3 days. Prices refreshed with CHAMP coupon. Verified from Lucid account pages.',
    source: '',
    firmPage: 'lucid-trading',
    superseded: { date: '2026-10-23', note: "Lucid Pro has no fixed payout window. You request once the profit goal, buffer and 40% funded consistency rule are met, which takes at least 3 profitable days in practice (our reading of the rule)." }
  },
  {
    date: '2026-08-17', firm: 'fundednext', firmName: 'FundedNext', logo: '/logos/fundednext.png',
    category: 'feature',
    headline: 'FundedNext Futures added to PropChamps',
    was: 'Not listed',
    is: 'Full listing — Flex, Legacy and Rapid (Pro / Daily)',
    note: 'Flex pays a 95% reward share with no daily loss limit; Rapid passes in one day. All use EOD drawdown and allow news trading. Platforms: NinjaTrader, Tradovate, TradingView. Code CHAMP.',
    source: '',
    firmPage: 'fundednext',
    superseded: { date: '2026-11-30', note: "Legacy is no longer listed for sale. FundedNext's futures lineup is Flex, Rapid and Direct." }
  },
  {
    date: '2026-05-28', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'promo',
    headline: 'Zero plan activation fee dropped to $0',
    was: '$99 activation on one-day pass',
    is: '$0 — activation waived on the Zero plan',
    note: 'Flat 90% profit split unchanged. Confirmed at checkout against the 50K and 100K sizes.',
    source: '',
    firmPage: 'alpha-futures'
  },
  {
    date: '2026-05-22', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'platform',
    headline: 'Added Tradesea + Rithmic feeds across Select and Lightning',
    was: 'Tradovate + WealthCharts only',
    is: 'Tradovate · WealthCharts · Tradesea · Rithmic',
    note: 'No additional cost on Select or Lightning paths. Growth plan still Tradovate + WealthCharts.',
    source: '',
    firmPage: 'tradeify',
    superseded: { date: '2026-10-05', note: "Tradesea and Rithmic are listed on every Tradeify plan, Growth included." }
  },
  {
    date: '2026-05-18', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'rule',
    headline: 'Daily loss limit removed on every account size',
    was: 'DLL: $1,500 at 50K · $2,500 at 100K · $3,500 at 150K',
    is: 'No daily loss limit',
    note: 'Trailing drawdown method unchanged. Min trading days still 5 before payout request.',
    source: '',
    firmPage: 'take-profit-trader',
    superseded: { date: '2026-11-30', note: "Intraday and Classic plans still have no DLL, but Take Profit Trader's EOD plan (from Nov 23, 2026) has a $500 / $1,000 / $2,500 DLL. PRO accounts can withdraw from day one once the balance clears the buffer, and tests bought from Aug 17, 2026 need 3 minimum trading days." }
  },
  {
    date: '2026-05-12', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'promo',
    headline: 'CHAMP code stacks to 90% off + $0 activation',
    was: '80% off · activation fee still applied at funded',
    is: '90% off + activation fee waived',
    note: 'Verified at checkout on Instant Funding and EOD Trail across 50K, 100K, 150K.',
    source: '',
    firmPage: 'apex-trader',
    superseded: { date: '2026-10-23', note: "Per Apex's help center (Oct 2026, read through a search-index excerpt because Apex blocked our fetch), coupon codes don't apply to resets or PA activation fees. $0 activation comes from buying the No-Activation-Fee evaluation, which has a higher list price." }
  },
  {
    date: '2026-05-04', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'feature',
    headline: 'Rapid Live $10K session launched',
    was: '',
    is: 'New lower-barrier path to live capital — $10K session, 90% split',
    note: 'Replaces the older Rapid Pro flow on smaller accounts. Existing Rapid Pro traders grandfathered through Aug.',
    source: '',
    firmPage: 'my-funded-futures',
    superseded: { date: '2026-10-23', note: "Current rule: a $10,000 net-profit session on a Rapid sim-funded account moves you to Live automatically, and profit above $10K that day is forfeited." }
  },
  {
    date: '2026-04-26', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'rule',
    headline: 'Consistency rule loosened — 40% → 35% on funded',
    was: '40% consistency required on funded accounts',
    is: '35% consistency on funded · no rule during evaluation',
    note: 'Evaluation-phase rule was already removed in March. This change applies post-funding.',
    source: '',
    firmPage: 'lucid-trading',
    superseded: { date: '2026-10-23', note: "Lucid Pro funded consistency is 40%. The 35% rule applies only to legacy accounts bought or reset before 11/28/2025." }
  },
  {
    date: '2026-04-20', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'payout',
    headline: 'Payout cadence tightened to 7 days',
    was: 'Bi-weekly payouts (every 14 days)',
    is: 'Weekly payouts (every 7 days)',
    note: 'Applies on funded accounts that have cleared the first payout. Min request size still $500.',
    source: '',
    firmPage: 'top-one-futures',
    superseded: { date: '2026-10-23', note: "There is no weekly cadence. Elite Access pays on request after 5 profitable days, Elite Daily pays daily from day 1, and Instant Sim and Ignite pay once their profit target and consistency rule are met." }
  },
  {
    date: '2026-04-14', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'rule',
    headline: 'Consistency rule removed during evaluation',
    was: '40% consistency required during evaluation',
    is: 'No consistency rule during evaluation (35% still applies on funded)',
    note: 'Funded-phase rule unchanged. Trader-reported clarity of which rule applies when has improved.',
    source: '',
    firmPage: 'tradeify',
    superseded: { date: '2026-10-23', note: "This applies to Growth. Select evaluations use a 40% rule (50% with a paid add-on) and have none once funded; Lightning uses 20% / 25% / 30%." }
  },
  {
    date: '2026-04-08', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'rule',
    headline: 'EOD trailing drawdown method clarified',
    was: 'Drawdown locked at start of day · ambiguous reset logic',
    is: 'Trailing on closed P&L at EOD · locks once balance reaches starting + max DD',
    note: 'No mechanical change to the rule — the published docs now match how it actually behaves.',
    source: '',
    firmPage: 'apex-trader'
  },
  {
    date: '2026-04-02', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'account-size',
    headline: '$200K account added to the Pro plan',
    was: 'Max account: 150K',
    is: 'Max account: 200K (Pro plan only)',
    note: 'Drawdown scales: $7,000 max DD, $4,500 profit target. Same trailing method.',
    source: '',
    firmPage: 'alpha-futures',
    superseded: { date: '2026-10-05', note: "Alpha has no Pro plan and no 200K account. Current plans: Zero (25K-100K), Standard and Advanced (50K-150K) and Direct (25K-150K)." }
  },
  {
    date: '2026-03-27', firm: 'take-profit', firmName: 'Take Profit Trader', logo: '/logos/takeprofit.png',
    category: 'payout',
    headline: 'First payout window shortened to 5 trading days',
    was: '10 trading days before first payout request',
    is: '5 trading days before first payout request',
    note: 'Min trading days for subsequent payouts unchanged. Applies retroactively to active funded accounts.',
    source: '',
    firmPage: 'take-profit-trader',
    superseded: { date: '2026-10-23', note: "PRO accounts have no minimum profit days and no payout windows: you can withdraw from day one once the balance clears the buffer." }
  },
  {
    date: '2026-03-22', firm: 'my-funded-futures', firmName: 'My Funded Futures', logo: '/logos/myfunded.png',
    category: 'rule',
    headline: 'News restriction window widened',
    was: '2 minutes before / 2 minutes after high-impact news',
    is: '5 minutes before / 5 minutes after',
    note: 'Applies to NFP, FOMC, CPI on funded accounts. Evaluation phase unchanged.',
    source: '',
    firmPage: 'my-funded-futures',
    superseded: { date: '2026-10-23', note: "MFF's help center gives the Tier-1 news window as 2 minutes before to 2 minutes after, on Rapid and Pro sim-funded accounts. News is allowed in evaluations and on Builder." }
  },
  {
    date: '2026-03-18', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'feature',
    headline: 'New "Lucid Direct" 1-day pass added',
    was: '',
    is: 'Instant funding path — single day pass, no eval required',
    note: 'Higher upfront cost than evaluation route ($299 vs $99) but skips the 5-day eval. 75% split on Direct.',
    source: '',
    firmPage: 'lucid-trading',
    superseded: { date: '2026-10-05', note: "Lucid Direct is straight to funded (no evaluation) and pays 90/10 like every Lucid path. Its 20% consistency rule means at least 5 profitable days before a payout in practice (our reading)." }
  },
  {
    date: '2026-03-11', firm: 'apex-trader', firmName: 'Apex Trader Funding', logo: '/logos/apex.png',
    category: 'payout',
    headline: 'Payout split bumped to 100% on first $25K',
    was: '90% / 10% from dollar one',
    is: '100% on first $25K · then 90% / 10%',
    note: 'Applies on all funded accounts. Min request size now $1,000 (was $500).',
    source: '',
    firmPage: 'apex-trader',
    superseded: { date: '2026-09-18', note: "Apex pays 100% with no split, and the minimum request is $500, not $1,000." }
  },
  {
    date: '2026-03-05', firm: 'top-one-futures', firmName: 'Top One Futures', logo: '/logos/topone.png',
    category: 'platform',
    headline: 'NinjaTrader added as a supported feed',
    was: 'Rithmic + Tradovate only',
    is: 'Rithmic · Tradovate · NinjaTrader',
    note: 'NinjaTrader licensing included on accounts 100K and above. No change to commission structure.',
    source: '',
    firmPage: 'top-one-futures',
    superseded: { date: '2026-10-05', note: "Top One's current platforms: Tradovate, NinjaTrader, TradingView, BlackArrow and WealthCharts. Rithmic is not listed." }
  },
  {
    date: '2026-02-28', firm: 'tradeify', firmName: 'Tradeify', logo: '/logos/tradify.png',
    category: 'promo',
    headline: 'CHAMP code activated — 35% off all plans',
    was: 'No public discount',
    is: '35% off Growth · Select · Lightning · Builder',
    note: 'First time Tradeify has offered a public discount on the Builder plan. Verified at checkout on all four.',
    source: '',
    firmPage: 'tradeify',
    superseded: { date: '2026-11-30', note: "Tradeify sells Growth, Select and Lightning; there is no Builder plan. CHAMP took 30% off at Tradeify's checkout on Nov 30, 2026." }
  },
  {
    date: '2026-02-19', firm: 'alpha-futures', firmName: 'Alpha Futures', logo: '/logos/alpha.png',
    category: 'rule',
    headline: 'Removed consistency rule on the Zero plan',
    was: '30% consistency required across all plans',
    is: 'Zero plan: no consistency rule · Pro: 30% (unchanged)',
    note: 'Funded-phase consistency on Zero now matches the eval-phase rule (which was already absent).',
    source: '',
    firmPage: 'alpha-futures',
    superseded: { date: '2026-10-23', note: "Alpha has no Pro plan. Zero has no consistency rule in the evaluation but a 40% rule on qualified accounts." }
  },
  {
    date: '2026-02-10', firm: 'lucid-trading', firmName: 'Lucid Trading', logo: '/logos/lucid.png',
    category: 'rule',
    headline: 'Min trading days removed on the Pro path',
    was: '5 minimum trading days before first payout',
    is: 'No minimum trading days · payout requestable from first profit day',
    note: 'Pro path only. Flex and Direct paths still require 5 days. First sub-1-day-to-funded path we have tracked.',
    source: '',
    firmPage: 'lucid-trading',
    superseded: { date: '2026-10-23', note: "Pro still has no fixed minimum days, but a payout isn't available from the first profit day: the 40% funded consistency rule means at least 3 profitable days in practice (our reading)." }
  }
];
