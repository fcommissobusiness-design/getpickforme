/* Shortlist cart: user accumulates products while browsing, then opens them
   all on Amazon.co.uk in one go (with our affiliate tag).

   19/12/2026: ONLY THE ASIN IS STORED. It used to keep name, price and image
   in localStorage too, so a shortlist saved at GBP 97.31 still showed GBP 97.31
   weeks later, long after the real price had moved. The Amazon API licence
   limits how long programme content may be cached, client applications
   included, and a stale price is a wrong price whoever is holding it.
   Name, price and image are now read back from the page that is open right
   now (the [data-asin] card, or window.PRODUCTS), and lists already sitting in
   people's browsers are migrated the first time the panel opens, not left
   parked there until someone touches them. Same fix as the IT site's
   app/shop.js, which had the identical defect: found by Astra on 19/12. */
(function () {
  const KEY = 'gpfm_cart', TAG = 'getpickforme-21';
  /* Reads the list and strips any leftover name/price/image from the old
     format, rewriting storage at once so stale prices do not sit there
     waiting for the user to open the panel. */
  const get = () => {
    let a;
    try { a = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
    if (!Array.isArray(a)) return [];
    const puliti = a.filter(x => x && x.asin).map(x => ({ asin: x.asin }));
    const daMigrare = a.some(x => x && (x.name || x.price || x.img));
    if (daMigrare) { try { localStorage.setItem(KEY, JSON.stringify(puliti)); } catch (e) { } }
    return puliti;
  };
  const set = a => { try { localStorage.setItem(KEY, JSON.stringify(a.map(x => ({ asin: x.asin })))); } catch (e) { } };
  /* Name, price and image of an ASIN as the CURRENTLY OPEN page states them. */
  const datiDi = asin => {
    const el = document.querySelector('[data-asin="' + asin + '"]');
    if (el) return { name: el.getAttribute('data-name') || 'Product', price: el.getAttribute('data-price') || '', img: el.getAttribute('data-img') || '' };
    const p = (window.PRODUCTS || []).find(x => x && x.asin === asin);
    if (p) return { name: p.name || 'Product', price: (p.price != null ? String(p.price) : ''), img: p.img || '' };
    return { name: 'Product', price: '', img: '' };
  };
  const amazonCartUrl = a => {
    if (!a.length) return '#';
    let u = 'https://www.amazon.co.uk/associates/addtocart?AssociateTag=' + TAG;
    a.forEach((it, i) => { u += '&ASIN.' + (i + 1) + '=' + encodeURIComponent(it.asin) + '&Quantity.' + (i + 1) + '=1'; });
    return u;
  };

  const fab = document.createElement('button');
  fab.className = 'cartfab'; fab.type = 'button'; fab.hidden = true;
  fab.innerHTML = '<svg class="cartfab-i" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h2.2l2.2 12.2a1.5 1.5 0 0 0 1.5 1.2h8.9a1.5 1.5 0 0 0 1.5-1.2L21 7H5.3"/></svg><span class="cartfab-n">0</span>';
  const panel = document.createElement('div'); panel.className = 'cartpanel'; panel.hidden = true;
  document.body.appendChild(fab); document.body.appendChild(panel);

  const pulse = () => { fab.classList.add('pulse'); setTimeout(() => fab.classList.remove('pulse'), 600); };
  function render() {
    const a = get();
    fab.hidden = a.length === 0; fab.querySelector('.cartfab-n').textContent = a.length;
    if (a.length === 0) { panel.hidden = true; }
    panel.innerHTML = '<div class="cartpanel-h"><b>Your shortlist</b><button data-cart-close type="button" aria-label="Close">✕</button></div>' +
      (a.length ? '<div class="cartpanel-list">' + a.map(it => { const d = datiDi(it.asin); return '<div class="cart-item"><span class="cart-im">' + (d.img ? '<img src="' + d.img + '" alt="">' : '') + '</span><span class="cart-t">' + d.name + (d.price ? '<span class="cart-p">£' + d.price + '</span>' : '') + '</span><button class="cart-x" data-cart-remove="' + it.asin + '" type="button" aria-label="Remove">✕</button></div>'; }).join('') + '</div>' +
        '<a class="cartpanel-go" href="' + amazonCartUrl(a) + '" target="_blank" rel="noopener nofollow sponsored">Open your shortlist on Amazon</a>' +
        '<p class="cartpanel-note">They open in your Amazon basket. You confirm the purchase there.</p>' +
        '<button class="cartpanel-clear" data-cart-clear type="button">Clear shortlist</button>'
        : '<p class="cartpanel-empty">Save products you like with the + button, then open them all together on Amazon.</p>');
  }
  function openPanel() { render(); panel.hidden = false; }

  document.addEventListener('click', e => {
    const add = e.target.closest('[data-cart]');
    if (add) {
      e.preventDefault();
      const el = add.closest('[data-asin]') || add;
      const asin = el.getAttribute('data-asin'); if (!asin) return;
      const a = get();
      if (a.some(x => x.asin === asin)) { openPanel(); return; }
      a.push({ asin: asin });   /* only the ASIN: price and name are read back from the open page */
      set(a); render(); pulse();
      return;
    }
    if (e.target.closest('[data-cart-open]')) { openPanel(); return; }
    if (e.target.closest('[data-resume-close]')) { const r = document.querySelector('.cartresume'); if (r) r.remove(); return; }
    if (e.target === fab || e.target.closest('.cartfab')) { openPanel(); return; }
    if (e.target.closest('[data-cart-close]')) { panel.hidden = true; return; }
    const rm = e.target.closest('[data-cart-remove]');
    if (rm) { set(get().filter(x => x.asin !== rm.getAttribute('data-cart-remove'))); render(); return; }
    if (e.target.closest('[data-cart-clear]')) { set([]); render(); return; }
  });
  render();

  /* Return-visit resume popup: shown once per session if items are saved. */
  try {
    const a0 = get();
    if (a0.length && !sessionStorage.getItem('gpfm_resume_seen')) {
      sessionStorage.setItem('gpfm_resume_seen', '1');
      const rz = document.createElement('div'); rz.className = 'cartresume';
      rz.innerHTML = '<div class="cartresume-b"><b>Pick up where you left off</b><span>You have ' + a0.length + (a0.length === 1 ? ' product' : ' products') + ' in your shortlist.</span></div><button class="cartresume-go" data-cart-open type="button">See the list</button><button class="cartresume-x" data-resume-close type="button" aria-label="Close">✕</button>';
      document.body.appendChild(rz);
      setTimeout(() => { const r = document.querySelector('.cartresume'); if (r) r.remove(); }, 12000);
    }
  } catch (e) { }
})();
