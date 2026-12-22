/* ============================================================
   SCELTA GUIDATA - flusso lineare, conversazionale (PickForMe)
   ------------------------------------------------------------
   Ingresso: una barra dove SCRIVI cosa ti serve. A invio, il testo
   viene riconosciuto (parole chiave per categoria) e partono le
   domande, UNA alla volta, in verticale: rispondi, la risposta resta
   sopra come riga, la domanda successiva compare sotto e la pagina
   scorre fin li'. Clicchi, scorre, avanti. Pensato per il pollice.
   Il risultato segue la spec: un vincitore, il perche', gli esclusi,
   le alternative, e SOLO poi il passaggio ad Amazon.
   ============================================================ */
window.Survey = (function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const eur = n => '£' + Number(n).toLocaleString('en-GB', { maximumFractionDigits: 0 });
  const eurc = n => '£' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  /* nome prodotto senza marchio ripetuto (es. "Inofia Inofia Kuhl" -> "Inofia Kuhl") */
  function fullName(p) { const b = (p.brand || '').trim(), n = (p.name || '').trim(); if (!b) return n; const bl = b.toLowerCase(), nl = n.toLowerCase(); if (nl === bl || nl.indexOf(bl + ' ') === 0) return n; const b1 = bl.split(/[\s(]/)[0]; if (b1 && (nl === b1 || nl.indexOf(b1 + ' ') === 0)) return n; return b + ' ' + n; }
  const media = p => p.img ? '<img src="' + esc(p.img) + '" alt="' + esc(fullName(p)) + '" loading="lazy">' : '';
  const stars = p => p.rating ? '<span class="stars"><i>★</i> ' + p.rating.toFixed(1).replace('.', ',') + (p.reviews ? ' <span class="n">(' + p.reviews.toLocaleString('it-IT') + ')</span>' : '') + '</span>' : '';

  /* Tracciamento uso del MOTORE (la funzione principale del sito): quanti
     avviano il finder, cercano, rispondono, arrivano a una raccomandazione.
     gtag esiste solo dopo il consenso ai cookie; in caso contrario, no-op. */
  function track(name, params) {
    try { if (typeof gtag === 'function') gtag('event', name, params || {}); } catch (e) { }
  }

  /* --- riconoscimento del testo: quale categoria? --- */
  function norm(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  /* categorie davvero disponibili: quelle con almeno un prodotto vendibile.
     Le categorie definite ma ancora senza prodotti non vengono proposte. */
  function liveVerts() { return (window.VERTICALS || []).filter(v => !window.Engine || Engine.products(v.id).length > 0); }
  /* Riconoscimento robusto testo -> categoria (riscritto 07/11/26).
     Prima: sottostringa grezza + somma lunghezze. Bug: "scrivania" dava
     "sedie-ergonomiche" perche' quella parola era keyword di 3 categorie e
     il pareggio lo vinceva la prima definita. Ora:
     - match per PAROLA intera, con tolleranza singolare/plurale e genere IT
       (friggitrice/friggitrici, scrivania/scrivanie, cassa/casse...);
     - le frasi (es. "aspirapolvere senza filo") valgono di piu' se coperte tutte;
     - la keyword PRINCIPALE (prima della lista) e il singolare pesano di piu';
     - pesatura IDF: una parola presente in tante categorie (es. "ufficio",
       "aria", "smart working") conta poco; una distintiva (es. "poltrona",
       "auricolari", "roomba") conta molto;
     - ogni parola della query conta UNA volta per categoria (niente inflazione
       da keyword quasi-duplicate);
     - serve almeno una parola "forte" (lunga o distintiva) per dichiarare un
       match: cosi' una parola corta e generica da sola non aggancia una
       categoria sbagliata e si cade correttamente su "non copriamo". */
  const STOPW = { con: 1, del: 1, della: 1, dei: 1, delle: 1, di: 1, da: 1, per: 1, e: 1, ed: 1, a: 1, ad: 1, in: 1, su: 1, il: 1, lo: 1, la: 1, i: 1, gli: 1, le: 1, un: 1, una: 1, uno: 1, al: 1, allo: 1, alla: 1, ai: 1, agli: 1, alle: 1, col: 1, the: 1, of: 1, with: 1, and: 1, mi: 1, che: 1, cerco: 1, voglio: 1, serve: 1, cerca: 1, cercando: 1, sto: 1, me: 1, ne: 1, tra: 1, for: 1, to: 1, is: 1, it: 1, my: 1, best: 1, good: 1, cheap: 1, buy: 1, get: 1, want: 1, need: 1, looking: 1, help: 1, which: 1, should: 1, what: 1, one: 1, some: 1, any: 1 };
  function sigWords(s) { return norm(s).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !STOPW[w]); }
  /* due parole combaciano se uguali o se differiscono solo nell'ultima lettera
     (plurale/genere italiano), con lunghezza >= 5 per evitare falsi positivi. */
  function wmatch(a, b) {
    if (a === b) return true;
    if (a.length < 5 || b.length < 5) return false;
    if (Math.abs(a.length - b.length) > 1) return false;
    const n = Math.min(a.length, b.length) - 1;
    return a.slice(0, n) === b.slice(0, n);
  }
  let _df = null, _N = 0;
  function df() {
    if (_df) return _df; _df = {}; const vs = liveVerts(); _N = vs.length;
    vs.forEach(v => {
      const seen = {};
      norm(v.keywords || '').split(',').forEach(k => sigWords(k).forEach(w => { seen[w] = 1; }));
      sigWords(v.singular || '').forEach(w => { seen[w] = 1; });
      Object.keys(seen).forEach(w => { _df[w] = (_df[w] || 0) + 1; });
    });
    return _df;
  }
  function idf(w) { const d = df(); return Math.log((_N + 1) / ((d[w] || 0) + 1)) + 0.35; }
  /* qualificatori generici: compaiono nelle keyword come aggettivi ("spazzolino
     ELETTRICO", "cuffie BLUETOOTH") ma non sono mai il sostantivo principale di
     una categoria. Da soli NON devono bastare a dichiarare un match: altrimenti
     "bicicletta elettrica" o "tastiera bluetooth" (categorie non coperte)
     aggancerebbero spazzolini/cuffie sul solo aggettivo. Match per prefisso per
     coprire genere/numero (elettrico/a/i/e). */
  const GENERIC = ['elettric', 'bluetooth', 'wireless', 'cordless', 'portatil', 'ricaricabil', 'automatic', 'professional', 'digitale', 'digitali', 'smart'];
  function isGeneric(w) { return GENERIC.some(g => w.indexOf(g) === 0); }
  function strongW(w) { return !isGeneric(w) && (w.length >= 5 || (df()[w] || 0) <= 1); }
  function detect(text) {
    const t = norm(text); if (t.length < 2) return { v: null, alts: [] };
    const qw = t.split(/[^a-z0-9]+/).filter(Boolean);
    const hasWord = k => qw.some(w => wmatch(w, k));
    const scored = liveVerts().map(v => {
      const best = {}; let strong = false;      // best[parola]=miglior contributo
      const kws = norm(v.keywords || '').split(',').map(k => k.trim()).filter(Boolean);
      const absorb = (words, mult) => {
        words.forEach(w => {
          const hit = w.length * idf(w) * mult;
          qw.forEach(q => { if (wmatch(q, w)) { if (!(q in best) || best[q] < hit) best[q] = hit; if (strongW(w)) strong = true; } });
        });
      };
      kws.forEach((k, i) => {
        const kwords = sigWords(k); if (!kwords.length) return;
        const matched = kwords.filter(hasWord); if (!matched.length) return;
        let mult = 1;
        if (matched.length === kwords.length && kwords.length > 1) mult *= 1.35; // frase piena
        if (i === 0) mult *= 1.6;                                               // keyword principale
        absorb(matched, mult);
      });
      const sg = sigWords(v.singular || '');
      if (sg.length && sg.every(hasWord)) absorb(sg, 1.25);                     // singolare completo
      let sc = 0; for (const q in best) sc += best[q];
      return { v, sc, strong };
    }).filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc);
    if (!scored.length) return { v: null, alts: [] };
    const top = scored[0];
    return { v: (top.sc >= 6 && top.strong) ? top.v : null, alts: scored.slice(0, 3).map(x => x.v) };
  }
  /* Autocomplete discovery (11/11/26): mentre l'utente digita, suggeriamo le
     categorie che corrispondono (prefisso di parola, esclusi i qualificatori
     generici). Riduce i "non copriamo" e mostra subito cosa copriamo davvero.
     Volutamente semplice e prevedibile: prefisso su nome/singolare/keyword. */
  function suggest(text) {
    const t = norm(text); if (t.length < 2) return [];
    const words = t.split(/[^a-z0-9]+/).filter(w => w.length >= 2 && !STOPW[w]);
    if (!words.length) return [];
    const scored = liveVerts().map(v => {
      const hw = norm((v.name || '') + ' ' + (v.singular || '') + ' ' + (v.keywords || '')).split(/[^a-z0-9]+/);
      let s = 0;
      words.forEach(w => { if (hw.some(x => x.length >= 2 && x.indexOf(w) === 0 && !isGeneric(x))) s += w.length + 2; });
      return { v, s };
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    return scored.slice(0, 6).map(x => x.v);
  }
  /* pre-risposte dal testo: "sotto 300", "con animali", "8 ore" ecc. */
  function preanswers(v, text) {
    const t = norm(text); const a = {};
    v.facets.forEach(f => f.options.forEach(o => {
      const r = norm(o.reason);
      const hits = [norm(o.label), r].filter(x => x.length > 4 && t.indexOf(x) >= 0);
      if (hits.length && !a[f.id]) a[f.id] = o.id;
    }));
    const m = t.match(/(under|up to|below|less than|max|sotto|fino a|massimo|meno di)\s*£?\s*(\d{2,4})/);
    if (m) { const lim = parseInt(m[2], 10); const bf = v.facets[0];
      const opt = bf.options.filter(o => o.must).map(o => ({ o, cap: parseInt((o.label.match(/\d+/) || ['0'])[0], 10) })).filter(x => x.cap >= lim).sort((x, y) => x.cap - y.cap)[0];
      if (opt) a[bf.id] = opt.o.id; }
    return a;
  }

  function verifica(p) { if (!p.checked) return ''; const [y, m, d] = p.checked.split('-'); const n = parseInt(d, 10); return 'verificato ' + ((n === 8 || n === 11) ? "l'" : 'il ') + n + ' ' + Engine.MESI_LUNGHI[parseInt(m, 10) - 1] + ' ' + y; }
  function handoff(p) { const u = window.amazonUrl ? window.amazonUrl(p) : null; return u ? '<a class="btn btn-commerce" href="' + u + '" target="_blank" rel="noopener nofollow sponsored">See it on Amazon ↗</a>' : ''; }
  function ukd(iso) { if (!iso) return ''; const a = String(iso).split('-'); const M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return a[2] ? (+a[2]) + ' ' + M[+a[1] - 1] + ' ' + a[0] : ''; }
  function priceLine(p) { return (p.price != null) ? '<div class="price-line"><b>£' + p.price + '</b><span class="sub">' + (p.checked ? 'checked ' + ukd(p.checked) : '') + '</span></div>' : ''; }

  /* --- righe delle risposte gia' date (la "conversazione") --- */
  function conversazione(v, st, opts) {
    let out = '';
    if (st.text) out += '<div class="crow you"><span>' + esc(st.text) + '</span></div>';
    if (v) out += '<div class="crow me"><b>' + esc(v.name) + '</b><span>ok, let\'s narrow it down.</span>' + (opts.vid ? '' : '<button data-sv="reset">change</button>') + '</div>';
    Object.keys(st.answers || {}).forEach(fid => {
      const f = Engine.facet(v, fid); const o = Engine.option(v, fid, st.answers[fid]);
      out += '<div class="crow me q"><span>' + esc(f.question) + '</span></div>' +
        '<div class="crow you"><span>' + esc(o ? o.label : 'No preference') + '</span><button data-sv="undo" data-f="' + fid + '">change</button></div>';
    });
    return out;
  }

  function risultato(v, st, opts) {
    const ev = Engine.evaluate(v, st.answers); const rs = Engine.roles(ev.ranked);
    if (!rs.length) return '<div class="empty"><b>With all those answers together, nothing is left.</b><br>Try changing your last answer.<div class="ffoot" style="justify-content:center"><button data-sv="reset">Start over</button></div></div>';
    const win = rs[0].r, p = win.p;
    const contr = (win.contributions || []).filter(c => c.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 3);
    const gia = {}; contr.forEach(c => { gia[c.reason] = true; });
    const vincoli = Object.keys(st.answers).map(fid => Engine.option(v, fid, st.answers[fid])).filter(o => o && o.must && !gia[o.reason]).map(o => o.reason);
    let ragioni = contr.map(c => '<div class="reason"><span class="ico">✓</span><div><b>' + esc(cap(c.reason)) + '</b><span>Of the models left, it fits this need best.</span></div></div>').join('');
    vincoli.slice(0, 2).forEach(r => { ragioni += '<div class="reason"><span class="ico">✓</span><div><b>' + esc(cap(r)) + '</b><span>It meets the condition you set as a must.</span></div></div>'; });
    /* HONESTY ABOUT THE WINNER (22/12/2026), same fix as the Italian site.
       This branch used to say "You didn't set hard limits" even to people who
       HAD set them: it was enough that none of the remaining models scored a
       point on those answers. On the Italian site audit/audit_ruoli.js counts
       162 of 1,713 combinations where that happens. The pick stays what it is,
       the most solid of those left; what changes is that the page says so. */
    if (!ragioni) {
      const haRisposto = Object.keys(st.answers || {}).length > 0;
      ragioni = haRisposto
        ? '<div class="reason"><span class="ico">✓</span><div><b>Overall quality</b><span>None of the models left really stands out on what you asked for, so the most solid one in the category wins.</span></div></div>'
        : '<div class="reason"><span class="ico">✓</span><div><b>Overall quality</b><span>You didn\'t set hard limits, so the most solid model in the category wins.</span></div></div>';
    }
    /* The winner's weak points on what was asked are shown, as they already
       are for the models behind it. */
    (win.contributions || []).filter(c => c.pts < 0).sort((a, b) => a.pts - b.pts).slice(0, 2)
      .forEach(c => { ragioni += '<div class="reason"><span class="ico">!</span><div><b>' + esc(cap('gives ground on ' + c.reason)) + '</b><span>We say it because you asked for it: other models do better on this point, but overall it is still the best of those left.</span></div></div>'; });
    const dietro = ev.ranked.slice(1).filter(r => !rs.some(x => x.r.p.id === r.p.id)).slice(0, 4);
    let whynot = '';
    ev.dropped.slice(0, 5).forEach(d => { whynot += '<div class="excl"><div><b>' + esc(fullName(d.p)) + '</b><span class="r hard">' + esc(d.by.reason) + '</span></div><a href="' + opts.productUrl(d.p) + '">details</a></div>'; });
    dietro.forEach(r => { const neg = (r.contributions || []).filter(c => c.pts < 0).sort((a, b) => a.pts - b.pts)[0]; whynot += '<div class="excl"><div><b>' + esc(fullName(r.p)) + '</b><span class="r soft">' + esc(neg ? 'gives way on ' + neg.reason : r.p.avoidIf) + '</span></div><a href="' + opts.productUrl(r.p) + '">details</a></div>'; });
    const alts = rs.slice(1).map(x => { const q = x.r.p; const diff = q.price - p.price;
      const trade = diff < 0 ? q.tagline : diff > 0 ? q.tagline : q.tagline;
      return '<a class="alt" href="' + opts.productUrl(q) + '"><span class="m">' + media(q) + '</span><span><span class="role">' + esc(x.label) + '</span><span class="n">' + esc(fullName(q)) + '</span>' + stars(q) + '<span class="t">' + esc(trade) + '</span></span></a>'; }).join('');
    return '<div class="crow me"><b>Here\'s what to buy.</b><span>The best pick for you, plus the two alternatives that make sense.</span></div>' +
      '<article class="winner"><div class="winner-tag">Best pick for you</div><div class="winner-body"><div class="winner-media">' + media(p) + '</div><div>' +
      '<h2 class="winner-name"><a href="' + opts.productUrl(p) + '">' + esc(fullName(p)) + '</a></h2>' + stars(p) +
      '<div class="winner-fit">' + esc(p.tagline) + '</div><div class="why"><h3>Why this one</h3>' + ragioni + '</div>' +
      '<div class="fitbox yes"><b>Buy it if</b>' + esc(p.buyIf) + '</div>' +
      priceLine(p) +
      '<div class="handoff">' + handoff(p) + '<a class="btn btn-quiet" href="' + opts.productUrl(p) + '">Full details</a></div>' +
      '<button class="btn-share" type="button" data-share="1" data-n="' + esc(fullName(p)) + '" data-price="' + esc(p.price != null ? '£' + p.price : '') + '" data-fit="' + esc(p.tagline || '') + '" data-img="' + esc(p.img || '') + '" data-cat="' + esc(v.name) + '"><span class="bs-ic" aria-hidden="true">↗</span> Share your match</button></div></div></article>' +
      (alts ? '<div class="alts"><h2>The other two picks</h2><p class="altsub">If your priorities change, these two still stand.</p><div class="altgrid">' + alts + '</div></div>' : '') +
      (whynot ? '<div class="whynot"><h2>Why not the others</h2>' + whynot + '</div>' : '') +
      '<div class="ffoot"><button data-sv="reset">Start over</button></div>';
  }

  /* VERDETTO sul prodotto della scheda: dopo le domande, dice se QUEL prodotto
     (opts.focusId) fa per te, perche', e mostra alternative + scartati. */
  function verdetto(v, st, opts) {
    const ev = Engine.evaluate(v, st.answers); const rs = Engine.roles(ev.ranked);
    const inR = ev.ranked.find(r => r.p.id === opts.focusId);
    const drop = ev.dropped.find(d => d.p.id === opts.focusId);
    const p = (inR && inR.p) || (drop && drop.p);
    if (!p) return risultato(v, st, opts);
    const winner = rs[0] ? rs[0].r.p : (ev.ranked[0] && ev.ranked[0].p);
    const isWinner = winner && winner.id === p.id;
    const contrPos = inR ? (inR.contributions || []).filter(c => c.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 3) : [];
    const contrNeg = inR ? (inR.contributions || []).filter(c => c.pts < 0).sort((a, b) => a.pts - b.pts) : [];
    const gia = {}; contrPos.forEach(c => { gia[c.reason] = true; });
    const vincoli = Object.keys(st.answers).map(fid => Engine.option(v, fid, st.answers[fid])).filter(o => o && o.must && !gia[o.reason]).map(o => o.reason);

    let tone, head;
    if (drop) {
      tone = 'no';
      head = '<div class="fv-tag no">Not for you</div><h2>No: from what you described, it\'s not the right pick for you.</h2>';
    } else if (isWinner) {
      tone = 'yes';
      head = '<div class="fv-tag yes">For you</div><h2>Yes, it suits you: in fact it\'s the best pick for what you described.</h2>';
    } else {
      tone = 'maybe';
      head = '<div class="fv-tag maybe">Could work</div><h2>It could work for you, but it\'s not the best pick for these needs.</h2>';
    }

    let body = '';
    if (drop) {
      body += '<div class="fv-reasons"><div class="reason no"><span class="ico">✕</span><div><b>' + esc(cap(drop.by.reason)) + '</b><span>It\'s the condition you set as a must, and this model doesn\'t meet it.</span></div></div></div>';
    } else {
      let r = contrPos.map(c => '<div class="reason"><span class="ico">✓</span><div><b>' + esc(cap(c.reason)) + '</b><span>On this it answers well what you asked for.</span></div></div>').join('');
      vincoli.slice(0, 2).forEach(x => { r += '<div class="reason"><span class="ico">✓</span><div><b>' + esc(cap(x)) + '</b><span>It meets the condition you set as a must.</span></div></div>'; });
      if (!isWinner && contrNeg.length) { r += '<div class="reason meh"><span class="ico">–</span><div><b>Where it gives way: ' + esc(contrNeg[0].reason) + '</b><span>Here another pick answers your answers better.</span></div></div>'; }
      if (!r) r = '<div class="reason"><span class="ico">✓</span><div><b>A valid pick</b><span>You didn\'t set hard limits, so it\'s among the category\'s valid models.</span></div></div>';
      body += '<div class="fv-reasons">' + r + '</div>';
    }

    const card = '<article class="fv-prod ' + tone + '"><div class="fv-media">' + media(p) + '</div><div class="fv-b"><h3><a href="' + opts.productUrl(p) + '">' + esc(fullName(p)) + '</a></h3>' + stars(p) + '<div class="fv-fit">' + esc(p.tagline) + '</div>' + priceLine(p) + '<div class="handoff">' + (drop ? '' : handoff(p)) + '<a class="btn btn-quiet" href="' + opts.productUrl(p) + '">Full details</a></div></div></article>';

    const altsArr = rs.map(x => x.r.p).filter(q => q.id !== p.id).slice(0, 3);

    /* THE COMMERCIAL ACTION FOLLOWS THE VERDICT (22/12/2026, found by Astra on
       the Italian site by walking it as a customer). The Amazon button used to
       sit on the examined product even when the verdict was "Not for you", so
       the engine ruled it out and the page still pushed it, while the suitable
       alternatives had internal links only.
         For you      -> buy the examined product
         Might do     -> the examined product AND the best pick, kept distinct
         Not for you  -> buy the first suitable alternative; the excluded
                         product's own page stays reachable
         no alts.     -> invite the reader to change an answer */
    const altPrim = (!isWinner && altsArr.length) ? altsArr[0] : null;
    const altResto = altPrim ? altsArr.slice(1) : altsArr;

    const altsHtml = altResto.map(q =>
      '<a class="alt" href="' + opts.productUrl(q) + '"><span class="m">' + media(q) + '</span><span><span class="n">' + esc(fullName(q)) + '</span>' + stars(q) + '<span class="t">' + esc(q.tagline) + '</span></span></a>').join('');

    const primHtml = altPrim
      ? '<article class="fv-prod yes"><div class="fv-media">' + media(altPrim) + '</div><div class="fv-b"><h3><a href="' + opts.productUrl(altPrim) + '">' + esc(fullName(altPrim)) + '</a></h3>' + stars(altPrim) + '<div class="fv-fit">' + esc(altPrim.tagline) + '</div>' + priceLine(altPrim) + '<div class="handoff">' + handoff(altPrim) + '<a class="btn btn-quiet" href="' + opts.productUrl(altPrim) + '">Full details</a></div></div></article>'
      : '';

    const nessuna = (drop && !altPrim)
      ? '<div class="fv-reasons"><div class="reason meh"><span class="ico">-</span><div><b>No model in this category meets all your answers</b><span>Try changing one answer: widening the budget or dropping one requirement is usually enough.</span></div></div></div>'
      : '';

    let whynot = '';
    ev.dropped.filter(d => d.p.id !== p.id).slice(0, 4).forEach(d => { whynot += '<div class="excl"><div><b>' + esc(fullName(d.p)) + '</b><span class="r hard">' + esc(d.by.reason) + '</span></div><a href="' + opts.productUrl(d.p) + '">details</a></div>'; });

    const altTitle = drop ? 'What does suit you, then' : (isWinner ? 'If priorities change' : 'The best pick for you');
    return '<div class="fverdict ' + tone + '">' + head + '</div>' + body + '<div class="fv-card">' + card + '</div>' + nessuna +
      (primHtml || altsHtml ? '<div class="alts"><h2>' + altTitle + '</h2>' + (primHtml ? '<div class="fv-card">' + primHtml + '</div>' : '') + (altsHtml ? '<div class="altgrid">' + altsHtml + '</div>' : '') + '</div>' : '') +
      (whynot ? '<div class="whynot"><h2>Why not the others</h2>' + whynot + '</div>' : '') +
      '<div class="ffoot"><button data-sv="reset">Redo the questions</button></div>';
  }

  /* una domanda e' gia' si'/no se ha due opzioni vive e una e' negativa */
  function binaria(vive) {
    if (vive.length !== 2) return null;
    const neg = vive.find(o => /^(no\b|non\b|nessun)/i.test(o.label) || /^(no|nessun)/i.test(o.reason || ''));
    if (!neg) return null;
    const si = vive.find(o => o !== neg);
    return si ? { si, no: neg } : null;
  }

  function draw(el, st, opts) {
    const maxQ = opts.maxQ || 3;
    const v = st.vid ? Engine.vertical(st.vid) : null;
    let html = '<div class="finder">';
    /* barra di ricerca conversazionale: sempre in cima */
    if (!v) {
      html += '<form class="ask" data-sv-form><input type="text" name="q" autocomplete="off" enterkeyhint="search" placeholder="' + esc(opts.placeholder || 'Type what you need, then press enter') + '" value="' + esc(st.text || '') + '" aria-label="What do you need?"><button class="btn-orange" type="submit">Search</button></form><div class="svac" data-sv-ac role="listbox" hidden></div>';
      if (st.miss) {
        const alts = detect(st.text).alts;
        html += '<div class="crow me"><b>We don\'t cover this category yet.</b><span>For now we only cover where getting it wrong is costly: ' +
          liveVerts().map(x => '<button class="link" data-sv="cat" data-v="' + x.id + '">' + esc(x.name.toLowerCase()) + '</button>').join(', ') + '.</span></div>';
      }
      el.innerHTML = html + '</div>'; return;
    }
    html += conversazione(v, st, opts);
    const asked = Object.keys(st.answers).length;
    const next = asked < maxQ ? Engine.nextQuestionAlways(v, st.answers) : null;
    if (next) {
      const facet = next.facet;
      /* Risposte chiuse a piu' opzioni. Le opzioni che azzererebbero il
         catalogo non vengono proposte; se ne resta meno di due, si mostrano
         comunque tutte (il motore gestisce il caso limite). */
      const vive = facet.options.filter(o => { const t = Object.assign({}, st.answers); t[facet.id] = o.id; return Engine.evaluate(v, t).ranked.length > 0; });
      const opzioni = vive.length >= 2 ? vive : facet.options;
      html += '<div class="cq" id="svNext"><div class="crow me q live"><span>' + esc(facet.question) + '</span></div>' +
        '<div class="fopts multi">' +
        opzioni.map(o => '<button class="fopt" data-sv="ans" data-f="' + facet.id + '" data-o="' + o.id + '">' + esc(o.label) + '</button>').join('') +
        '</div><div class="ffoot"><button data-sv="skipone" data-f="' + facet.id + '">No preference</button><button data-sv="skip">Decide for me</button></div></div>';
    } else {
      html += '<div id="svNext">' + (opts.focusId ? verdetto(v, st, opts) : risultato(v, st, opts)) + '</div>';
      /* engine_result: l'utente e' arrivato a una raccomandazione. Una sola
         volta per flusso (fino a nuovo search/categoria), per non gonfiare. */
      if (!st.__resultSent) { st.__resultSent = true; track('engine_result', { vertical: v.id, questions: Object.keys(st.answers).length, focus: opts.focusId ? 'si' : 'no' }); }
    }
    el.innerHTML = html + '</div>';
  }

  /* CARD CONDIVISIBILE: genera un'immagine brandizzata del risultato ("Il tuo
     match") e la condivide (Web Share API su mobile, download + copia link su
     desktop). Distribuzione gratuita: ogni utente diventa un canale. */
  function makeCard(d) {
    return new Promise((resolve, reject) => {
      const W = 1080, H = 1350;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d');
      const CREAM = '#f6efe1', NAVY = '#0f2340', ORANGE = '#ff7a1a', INK = '#1a1a1a', MUTE = '#5b6070';
      const SERIF = 'Georgia, "Times New Roman", serif', SANS = 'Inter, system-ui, sans-serif';
      function rr(px, py, pw, ph, r) { x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + pw, py, px + pw, py + ph, r); x.arcTo(px + pw, py + ph, px, py + ph, r); x.arcTo(px, py + ph, px, py, r); x.arcTo(px, py, px + pw, py, r); x.closePath(); }
      function wrap(text, cx, cy, maxW, lh, font, color) { x.font = font; x.fillStyle = color; x.textAlign = 'center'; const words = String(text).split(' '); let line = '', yy = cy; for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { x.fillText(line, cx, yy); line = w; yy += lh; } else line = t; } if (line) x.fillText(line, cx, yy); return yy + lh; }
      function paint(img) {
        x.fillStyle = CREAM; x.fillRect(0, 0, W, H);
        x.textAlign = 'left'; x.textBaseline = 'alphabetic';
        x.font = '800 46px ' + SANS; x.fillStyle = NAVY; x.fillText('Pick', 70, 100);
        const pw = x.measureText('Pick').width; x.fillStyle = ORANGE; x.fillText('ForMe', 70 + pw, 100);
        x.textAlign = 'right'; x.font = 'italic 500 26px ' + SERIF; x.fillStyle = MUTE; x.fillText('You need it. We pick it.', W - 70, 96);
        x.strokeStyle = '#d9cfba'; x.lineWidth = 1; x.beginPath(); x.moveTo(70, 128); x.lineTo(W - 70, 128); x.stroke();
        x.textAlign = 'center'; x.font = '800 32px ' + SANS; x.fillStyle = ORANGE; x.fillText('YOUR MATCH', W / 2, 214);
        if (d.cat) { x.font = '500 26px ' + SANS; x.fillStyle = MUTE; x.fillText(d.cat, W / 2, 254); }
        let y;
        if (img) { const S = 430, IX = (W - S) / 2, IY = 296; x.fillStyle = '#fff'; rr(IX - 14, IY - 14, S + 28, S + 28, 18); x.fill(); const s = Math.min(S / img.width, S / img.height); const iw = img.width * s, ih = img.height * s; x.drawImage(img, IX + (S - iw) / 2, IY + (S - ih) / 2, iw, ih); y = IY + S + 96; }
        else y = 440;
        y = wrap(d.n, W / 2, y, W - 150, 64, '800 54px ' + SERIF, INK);
        x.font = '800 62px ' + SERIF; x.fillStyle = ORANGE; x.textAlign = 'center'; x.fillText(d.price || '', W / 2, y + 24); y += 96;
        if (d.fit) y = wrap('“' + d.fit + '”', W / 2, y + 12, W - 170, 42, 'italic 500 32px ' + SERIF, INK);
        x.fillStyle = NAVY; rr(120, H - 196, W - 240, 100, 22); x.fill();
        x.fillStyle = '#fff'; x.font = '800 36px ' + SANS; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText('Find yours on getpickforme.com', W / 2, H - 196 + 52); x.textBaseline = 'alphabetic';
      }
      function toBlob() { try { c.toBlob(b => b ? resolve(b) : fallback(), 'image/png'); } catch (e) { fallback(); } }
      function fallback() { paint(null); try { c.toBlob(b => b ? resolve(b) : reject('noblob'), 'image/png'); } catch (e) { reject(e); } }
      if (d.img) { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { paint(img); toBlob(); }; img.onerror = () => { paint(null); toBlob(); }; img.src = d.img; }
      else { paint(null); toBlob(); }
    });
  }
  function shareCard(btn) {
    const d = { n: btn.getAttribute('data-n'), price: btn.getAttribute('data-price'), fit: btn.getAttribute('data-fit'), img: btn.getAttribute('data-img'), cat: btn.getAttribute('data-cat') };
    track('engine_share', { vertical: d.cat || '' });
    const old = btn.innerHTML; btn.disabled = true; btn.textContent = 'Preparing card…';
    makeCard(d).then(blob => {
      btn.disabled = false; btn.innerHTML = old;
      const file = new File([blob], 'getpickforme-match.png', { type: 'image/png' });
      const txt = 'My match: ' + d.n + ' — found on getpickforme.com';
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'My match on PickForMe', text: txt }).catch(() => {});
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'getpickforme-match.png'; document.body.appendChild(a); a.click(); a.remove();
        try { if (navigator.clipboard) navigator.clipboard.writeText('https://www.getpickforme.com'); } catch (e) {}
        btn.innerHTML = '✓ Card saved';
        setTimeout(() => { btn.innerHTML = old; }, 2600);
      }
    }).catch(() => { btn.disabled = false; btn.innerHTML = old; });
  }

  function mount(el, st, opts) {
    if (!el) return; opts = opts || {};
    if (!opts.productUrl) opts.productUrl = p => '/product/' + p.id + '/';
    if (opts.vid && !st.vid) st.vid = opts.vid;
    if (!el.__svBound) {
      el.__svBound = true;
      /* engine_focus: prima interazione col campo di ricerca (l'utente clicca
         la tastiera per scrivere). Una sola volta per montaggio, no spam. */
      el.addEventListener('focusin', e => {
        if (!e.target.closest('[data-sv-form]')) return;
        if (el.__svFocused) return; el.__svFocused = true;
        track('engine_focus', { vertical: st.vid || opts.vid || '', page_path: location.pathname });
      });
      /* autocomplete: aggiorna solo il box suggerimenti, senza ridisegnare
         l'isola (il campo non perde il focus mentre si digita). */
      el.addEventListener('input', e => {
        const inp = e.target.closest('[data-sv-form] input'); if (!inp) return;
        const box = el.querySelector('[data-sv-ac]'); if (!box) return;
        const sg = suggest(inp.value);
        if (!sg.length) { box.hidden = true; box.innerHTML = ''; return; }
        box.innerHTML = sg.map(v => '<button type="button" class="svac-item" data-sv="cat" data-v="' + v.id + '"><span>' + esc(v.name) + '</span><small aria-hidden="true">›</small></button>').join('');
        box.hidden = false;
      });
      el.addEventListener('submit', e => {
        const f = e.target.closest('[data-sv-form]'); if (!f) return; e.preventDefault();
        const box = el.querySelector('[data-sv-ac]'); if (box) { box.hidden = true; box.innerHTML = ''; }
        const text = f.querySelector('input').value.trim(); st.text = text; st.miss = false;
        const d = detect(text);
        if (d.v) { st.vid = d.v.id; st.answers = preanswers(d.v, text); } else { st.miss = true; }
        track('engine_search', { matched: d.v ? 'si' : 'no', vertical: d.v ? d.v.id : '', query_length: text.length });
        st.__resultSent = false;
        draw(el, st, opts); scrollNext(el);
      });
      el.addEventListener('click', e => {
        const t = e.target.closest('[data-sv]'); if (!t) return; e.preventDefault();
        const a = t.getAttribute('data-sv');
        if (a === 'cat') { st.vid = t.getAttribute('data-v'); st.answers = {}; st.miss = false; st.__resultSent = false; track('engine_category', { vertical: st.vid }); }
        else if (a === 'ans') { st.answers[t.getAttribute('data-f')] = t.getAttribute('data-o'); st.cur = null; st.ci = 0; track('engine_answer', { vertical: st.vid || '', step: Object.keys(st.answers).length }); }
        else if (a === 'skipone') { st.answers[t.getAttribute('data-f')] = '__skip'; st.cur = null; st.ci = 0; }
        else if (a === 'undo') { delete st.answers[t.getAttribute('data-f')]; st.cur = null; st.ci = 0; }
        else if (a === 'reset') { st.vid = opts.vid || null; st.answers = {}; st.text = ''; st.miss = false; }
        else if (a === 'skip') { const v = Engine.vertical(st.vid); while (Object.keys(st.answers).length < (opts.maxQ || 3)) { const n = Engine.nextQuestionAlways(v, st.answers); if (!n) break; st.answers[n.facet.id] = '__skip'; } }
        draw(el, st, opts); scrollNext(el);
        if (opts.onChange) opts.onChange(st);
      });
      el.addEventListener('click', e => {
        const sb = e.target.closest('[data-share]'); if (!sb) return; e.preventDefault();
        shareCard(sb);
      });
    }
    draw(el, st, opts);
  }
  /* clicchi, scorre, avanti: la domanda nuova finisce in alto nello schermo */
  function scrollNext(el) { const n = el.querySelector('#svNext') || el; setTimeout(() => n.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }

  function auto() { document.querySelectorAll('[data-survey]').forEach(el => { const vid = el.getAttribute('data-vertical') || null; const focusId = el.getAttribute('data-focus') || null; mount(el, { vid, answers: {} }, { vid, focusId, maxQ: focusId ? 5 : 4, placeholder: el.getAttribute('data-placeholder') || undefined }); }); }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto(); }
  return { mount, auto, detect };
})();
