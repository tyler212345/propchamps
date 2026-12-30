/* ============================================================
   PROPCHAMPS — "BEST FOR X" LISTICLE LOGIC
   Each .rank-card carries data-firm="slug". This fills the live
   parts (logo, affiliate CTA, review link) from
   window.FIRMS (data/firms.js). Rank, award, the editorial "why"
   and every table are static in the HTML so the page is
   crawler-robust; JS only refreshes and filters them.
   ============================================================ */
(function(){
  var F = window.FIRMS || {};
  // data slug -> clean firm review URL (slugs don't all match the page names)
  var PAGE = {'lucid-trading':'/firms/lucid-trading','tradeify':'/firms/tradeify','alpha-futures':'/firms/alpha-futures','apex-trader':'/firms/apex-trader','my-funded-futures':'/firms/my-funded-futures','top-one-futures':'/firms/top-one-futures','take-profit':'/firms/take-profit-trader','fundednext':'/firms/fundednext','vest-capital':'/firms/vest-capital'};
  // firms.js fields that are PropChamps estimates, never firm-published
  var ESTIMATE = {payoutMedianTime:1, payoutCount:1, payoutAvg:1, payoutLargest:1};
  // ...except where the firm itself states the figure: label it as the firm's, never "est."
  // (each of these payoutMedianTime values is the firm's own published timing, read Dec 28-29, 2026)
  var STATED = {
    'vest-capital': {payoutMedianTime:'Vest-stated'},
    'alpha-futures': {payoutMedianTime:'Alpha-stated'},
    'apex-trader': {payoutMedianTime:'Apex-stated'},
    'tradeify': {payoutMedianTime:'Tradeify-stated, after approval'},
    'fundednext': {payoutMedianTime:'FundedNext-stated'},
    'lucid-trading': {payoutMedianTime:'Lucid-stated'},
    'take-profit': {payoutMedianTime:'TPT-stated'},
    'my-funded-futures': {payoutMedianTime:'MFF-stated, manual review'},
    'top-one-futures': {payoutMedianTime:'Top One-stated average'}
  };
  // A CHAMP figure is shown only when firms.js promo.discount carries a number ("50% off", "40–50% off"), i.e. a dated
  // figure we publish (owner-confirmed, or read at the firm's own checkout or price list). Otherwise (e.g. "See pricing") nothing here says "deal" or "discount": the CTA says
  // "Visit <firm>" and promo cells say "Use code CHAMP". affiliatePending firms have no code at all.
  function figure(f){
    if (!f || f.affiliatePending || !f.promo || f.promo.referralOnly) return '';
    var d = String(f.promo.discount || '');
    return /\d/.test(d) ? d : '';
  }

  /* (header, mobile menu and ticker are handled site-wide by /assets/pc.js) */

  /* fill each rank card's live data from firms.js */
  document.querySelectorAll('.rank-card[data-firm]').forEach(function(card){
    var slug = card.getAttribute('data-firm');
    var f = F[slug];
    if (!f) return;
    var logo = card.querySelector('.rank-logo');
    if (logo && f.logo){ logo.src = f.logo; logo.alt = f.name + ' logo'; }
    else if (logo){ // no logo on file (e.g. awaiting a firm's permission to use its marks): show its initials
      var txt = document.createElement('span'); txt.className = 'rank-logo rank-logo-text'; txt.setAttribute('aria-hidden', 'true');
      txt.textContent = f.logoText || f.initials || ''; logo.parentNode.replaceChild(txt, logo);
    }
    var cta = card.querySelector('.rank-cta');
    if (cta){
      // affiliate links: always target="_blank" rel="sponsored noopener" (tools/build-best-tools.mjs writes the
      // same markup into the static HTML). While f.affiliatePending is set, affiliateUrl is the firm's plain
      // landing page, so rel drops "sponsored" and the button says "Visit".
      if (f.affiliateUrl){ cta.href = f.affiliateUrl; cta.target = '_blank'; cta.rel = f.affiliatePending ? 'noopener' : 'sponsored noopener'; }
      // data-cta="visit" on a card: its product isn't covered by the confirmed figure, so no "deal" wording
      var visitOnly = card.getAttribute('data-cta') === 'visit';
      cta.innerHTML = (figure(f) && !visitOnly ? 'Get ' + f.name + ' deal' : 'Visit ' + f.name) + ' <svg width="13" height="13" viewbox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>';
    }
    var review = card.querySelector('.rank-review');
    if (review && PAGE[slug]){ review.href = PAGE[slug]; }
  });

  /* live-bound cells: <td data-firm="slug" data-field="payoutMedianTime">static fallback</td>.
     Estimates always carry an "est." label so they never read as firm-published. */
  document.querySelectorAll('[data-firm][data-field]').forEach(function(el){
    var slug = el.getAttribute('data-firm'), f = F[slug], k = el.getAttribute('data-field');
    if (!f || f[k] == null || f[k] === '' || f[k] === '—') return;
    var stated = STATED[slug] && STATED[slug][k];
    el.textContent = String(f[k]) + (stated ? ' (' + stated + ')' : ESTIMATE[k] ? ' (est.)' : '');
  });

  /* promo cells: <td data-firm="slug" data-promo>…</td>. The confirmed CHAMP figure from firms.js, or
     "Use code CHAMP" where none is confirmed; left alone for a firm with no code yet (affiliatePending). */
  document.querySelectorAll('[data-firm][data-promo]').forEach(function(el){
    var f = F[el.getAttribute('data-firm')];
    if (!f || f.affiliatePending) return;
    el.textContent = figure(f) || 'Use code CHAMP';
  });

  /* filter chips: <div class="chips" data-filter-for="tableId"> <button class="chip" data-tag="x"> …
     rows carry data-tags="x y z"; active chips combine with AND. */
  document.querySelectorAll('.chips[data-filter-for]').forEach(function(group){
    var table = document.getElementById(group.getAttribute('data-filter-for'));
    if (!table) return;
    var rows = [].slice.call(table.querySelectorAll('tbody tr'));
    var chips = [].slice.call(group.querySelectorAll('.chip[data-tag]'));
    var count = group.querySelector('.chip-count');
    function apply(){
      var on = chips.filter(function(c){ return c.getAttribute('aria-pressed') === 'true' && c.getAttribute('data-tag') !== 'all'; })
                    .map(function(c){ return c.getAttribute('data-tag'); });
      var shown = 0;
      rows.forEach(function(r){
        var tags = ' ' + (r.getAttribute('data-tags') || '') + ' ';
        var ok = on.every(function(t){ return tags.indexOf(' ' + t + ' ') > -1; });
        r.classList.toggle('is-hidden', !ok);
        if (ok) shown++;
      });
      chips.forEach(function(c){ if (c.getAttribute('data-tag') === 'all') c.setAttribute('aria-pressed', on.length ? 'false' : 'true'); });
      if (count) count.textContent = shown + ' of ' + rows.length + ' plans';
    }
    chips.forEach(function(c){
      c.addEventListener('click', function(){
        if (c.getAttribute('data-tag') === 'all'){ chips.forEach(function(x){ x.setAttribute('aria-pressed', 'false'); }); }
        else { c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); }
        apply();
      });
    });
    apply();
  });

  /* section-nav scroll-spy + smooth scroll */
  var navLinks = [].slice.call(document.querySelectorAll('.section-nav-link'));
  var sections = navLinks.map(function(l){ return document.getElementById(l.getAttribute('href').slice(1)); }).filter(Boolean);
  function offsetTop(el){ return el.getBoundingClientRect().top + window.pageYOffset; }
  function updateActive(){
    var y = window.pageYOffset + 180, current = sections[0] ? sections[0].id : null;
    sections.forEach(function(s){ if (offsetTop(s) <= y) current = s.id; });
    navLinks.forEach(function(l){ l.classList.toggle('active', l.getAttribute('href') === '#'+current); });
  }
  navLinks.forEach(function(l){
    l.addEventListener('click', function(e){
      var el = document.getElementById(l.getAttribute('href').slice(1)); if (!el) return;
      e.preventDefault();
      var navH = document.getElementById('sectionNav') ? document.getElementById('sectionNav').offsetHeight : 0;
      var hdrH = document.getElementById('pcHeader') ? document.getElementById('pcHeader').offsetHeight : 0;
      window.scrollTo({ top: offsetTop(el) - hdrH - navH - 16, behavior: 'smooth' });
    });
  });
  window.addEventListener('scroll', updateActive, {passive:true});
  updateActive();

  /* reveal polish */
  var els = [].slice.call(document.querySelectorAll('section.block, .rank-card, .faq-item, .more-card, .cta-card, .tier, .hub-card'));
  els.forEach(function(el){ el.setAttribute('data-reveal',''); });
  var killer = setTimeout(function(){ els.forEach(function(el){ el.classList.add('in'); }); }, 2500);
  function markVisible(){ var vh = window.innerHeight; els.forEach(function(el){ if (!el.classList.contains('in') && el.getBoundingClientRect().top < vh*0.95) el.classList.add('in'); }); }
  requestAnimationFrame(function(){ markVisible(); clearTimeout(killer); });
  /* threshold 0, not a ratio: a ratio can never be met by a section taller than ~16 screens, which then stays blank */
  if (typeof IntersectionObserver === 'function'){
    var io = new IntersectionObserver(function(entries){ entries.forEach(function(e){ if (e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } }); }, {threshold:0, rootMargin:'0px 0px -30px 0px'});
    els.forEach(function(el){ if (!el.classList.contains('in')) io.observe(el); });
  } else { els.forEach(function(el){ el.classList.add('in'); }); }
})();
