/* =====================================================================
   site.js: shared behaviour for every page.
   Hooks:
     [data-theme-toggle]                      theme button: Auto -> Light -> Dark
     [data-header]                            sticky header (.is-scrolled after 8px)
     [data-menu-toggle] + [data-menu-panel]   mobile menu disclosure
     .site-nav__link[href*="#"]               scrollspy (aria-current on same-page links)
     .reveal                                  fade/rise once when scrolled into view
     [data-full] (+ data-caption)             opens the lightbox <dialog>
     [data-copy="#id"], .code-copy            copy text (+ data-copy-msg announcement)
     [data-pub-controls] + [data-pub-list]    publication filters (?topic=&first=1)
     [data-ab]                                figure A/B toggle
   ===================================================================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const reduceMotionMQ = matchMedia('(prefers-reduced-motion: reduce)');
export const prefersReducedMotion = () => reduceMotionMQ.matches;

let liveRegion;
function initLive() {
  if (liveRegion) return;
  liveRegion = document.createElement('p');
  liveRegion.className = 'visually-hidden';
  liveRegion.setAttribute('aria-live', 'polite');
  document.body.append(liveRegion);
}
export function announce(msg) {
  initLive();
  liveRegion.textContent = '';
  setTimeout(() => { liveRegion.textContent = msg; }, 30);
}

const icon = (name, size = 16) =>
  `<svg class="icon" width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#${name}"/></svg>`;

/* ---------- Theme: Auto -> Light -> Dark, persisted in localStorage.theme ---------- */
function initTheme() {
  const btn = $('[data-theme-toggle]');
  const root = document.documentElement;
  const metas = $$('meta[name="theme-color"]');
  metas.forEach((m) => { m.dataset.orig = m.content; });
  const COLORS = { light: '#FAF8F4', dark: '#121110' };
  const NEXT = { auto: 'light', light: 'dark', dark: 'auto' };
  const LABEL = { auto: 'Auto (follows system)', light: 'Light', dark: 'Dark' };
  const read = () => { try { const t = localStorage.getItem('theme'); return t === 'light' || t === 'dark' ? t : 'auto'; } catch { return 'auto'; } };

  const apply = (state, persist) => {
    if (state === 'auto') delete root.dataset.theme; else root.dataset.theme = state;
    if (persist) { try { state === 'auto' ? localStorage.removeItem('theme') : localStorage.setItem('theme', state); } catch { /* private mode */ } }
    metas.forEach((m) => { m.content = state === 'auto' ? m.dataset.orig : COLORS[state]; });
    if (btn) {
      btn.dataset.state = state;
      const next = NEXT[state];
      btn.setAttribute('aria-label', `Theme: ${LABEL[state]}. Switch to ${next === 'auto' ? 'auto' : next}`);
    }
  };
  apply(read(), false);
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (!prefersReducedMotion()) {
      root.classList.add('theme-transition');
      setTimeout(() => root.classList.remove('theme-transition'), 250);
    }
    apply(NEXT[btn.dataset.state || 'auto'], true);
  });
  addEventListener('storage', (e) => { if (e.key === 'theme') apply(read(), false); });
}

/* ---------- Sticky header: hairline once the page has scrolled ---------- */
function initHeader() {
  const header = $('[data-header]');
  if (!header) return;
  let ticking = false;
  const update = () => { header.classList.toggle('is-scrolled', scrollY > 8); ticking = false; };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

/* ---------- Mobile menu (<840px): disclosure panel under the header ---------- */
function initMenu() {
  const btn = $('[data-menu-toggle]');
  const panel = btn && document.getElementById(btn.getAttribute('aria-controls'));
  if (!panel) return;
  const setOpen = (open, returnFocus) => {
    btn.setAttribute('aria-expanded', String(open));
    panel.classList.toggle('is-open', open);
    if (!open && returnFocus) btn.focus();
  };
  const isOpen = () => btn.getAttribute('aria-expanded') === 'true';
  btn.addEventListener('click', () => setOpen(!isOpen()));
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  const links = () => $$('a', panel);
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && isOpen() && links().length) { e.preventDefault(); links()[0].focus(); }
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const ls = links();
    if (e.shiftKey && e.target === ls[0]) { e.preventDefault(); btn.focus(); }
    else if (!e.shiftKey && e.target === ls.at(-1)) {
      e.preventDefault(); setOpen(false);
      (btn.parentElement.querySelector('button, a') || btn).focus();
    }
  });
  const header = btn.closest('header') || panel.parentElement;
  header.addEventListener('focusout', (e) => { if (isOpen() && e.relatedTarget && !header.contains(e.relatedTarget)) setOpen(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel.classList.contains('is-open')) setOpen(false, true);
  });
  document.addEventListener('click', (e) => {
    if (panel.classList.contains('is-open') && !panel.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });
  matchMedia('(min-width: 840px)').addEventListener('change', (e) => { if (e.matches) setOpen(false); });
}

/* ---------- Scrollspy: mark the nav link of the section in the middle of the viewport ---------- */
function initScrollspy() {
  const hashLinks = $$('.site-nav__link').filter((a) => {
    const url = new URL(a.href, location.href);
    return url.pathname === location.pathname && url.hash.length > 1;
  });
  const map = new Map();
  hashLinks.forEach((a) => {
    const sec = document.getElementById(new URL(a.href).hash.slice(1));
    if (sec) map.set(sec, a);
  });
  const collabSec = document.getElementById('collaborate');
  const phdLink = $('.site-nav__link--cta');
  if (collabSec && phdLink && location.pathname === '/') map.set(collabSec, phdLink);

  const spyLinks = [...new Set([...hashLinks, ...(collabSec && phdLink && location.pathname === '/' ? [phdLink] : [])])];
  const sections = $$('main section[id]');
  if (!map.size || !sections.length || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      spyLinks.forEach((a) => a.removeAttribute('aria-current'));
      const active = map.get(en.target);
      if (active) active.setAttribute('aria-current', 'true');
    });
  }, { rootMargin: '-40% 0px -55% 0px' });
  sections.forEach((sec) => io.observe(sec));
}

/* ---------- Reveal: section heads and plates rise in once ---------- */
function initReveal() {
  const els = $$('.reveal');
  if (!els.length || prefersReducedMotion() || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('reveal-on');
  const revealVisible = () => {
    const vh = innerHeight;
    els.forEach((el) => {
      if (!el.classList.contains('is-in') && el.getBoundingClientRect().top < vh) el.classList.add('is-in');
    });
  };
  const revealHash = () => {
    if (!location.hash || location.hash.length < 2) return;
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!target) return;
    $$('.reveal', target).forEach((el) => el.classList.add('is-in'));
    requestAnimationFrame(revealVisible);
  };
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
  }, { rootMargin: '0px', threshold: 0.01 });
  els.forEach((el) => io.observe(el));
  revealVisible();
  revealHash();
  addEventListener('hashchange', revealHash);
  reduceMotionMQ.addEventListener('change', (e) => { if (e.matches) els.forEach((el) => el.classList.add('is-in')); });
}

/* ---------- Lightbox: one native <dialog>, supports full-size images & inline SVG schematics ---------- */
function initLightbox() {
  const triggers = $$('[data-full], [data-svg-lightbox]');
  if (!triggers.length || typeof HTMLDialogElement !== 'function') return;
  let dlg, mat, img, cap, opener;
  const build = () => {
    dlg = document.createElement('dialog');
    dlg.className = 'lightbox';
    dlg.setAttribute('aria-label', 'Enlarged figure');
    dlg.innerHTML = `<figure class="lightbox__figure"><div class="lightbox__scroll"><div class="lightbox__mat"><img class="lightbox__img" alt=""></div></div><figcaption class="lightbox__cap"></figcaption></figure><button class="lightbox__close" type="button" aria-label="Close enlarged figure">${icon('x', 20)}</button>`;
    document.body.append(dlg);
    mat = $('.lightbox__mat', dlg);
    img = $('.lightbox__img', dlg);
    cap = $('.lightbox__cap', dlg);
    $('.lightbox__close', dlg).addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.classList.contains('lightbox__figure')) dlg.close(); });
    dlg.addEventListener('close', () => {
      document.documentElement.classList.remove('has-lightbox');
      mat.classList.remove('lightbox__mat--svg');
      mat.querySelector('.lightbox__svg')?.remove();
      img.hidden = false;
      img.removeAttribute('src');
      opener?.focus();
    });
  };
  const open = (trigger) => {
    if (!dlg) build();
    opener = trigger;
    mat.querySelector('.lightbox__svg')?.remove();
    if (trigger.hasAttribute('data-svg-lightbox')) {
      const srcSvg = trigger.querySelector('svg.schematic__svg');
      if (!srcSvg) return;
      const clone = srcSvg.cloneNode(true);
      clone.classList.add('lightbox__svg');
      img.hidden = true;
      mat.classList.add('lightbox__mat--svg');
      mat.append(clone);
    } else {
      img.hidden = false;
      mat.classList.remove('lightbox__mat--svg');
      const thumb = trigger.querySelector('img');
      img.alt = thumb ? thumb.alt : (trigger.getAttribute('aria-label') || '').replace(/^Enlarge figure:\s*/, '');
      img.src = trigger.dataset.full;
    }
    cap.textContent = trigger.dataset.caption || '';
    cap.hidden = !cap.textContent;
    document.documentElement.classList.add('has-lightbox');
    dlg.showModal();
    $('.lightbox__close', dlg).focus();
  };
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-full], [data-svg-lightbox]');
    if (!t || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open(t);
  });
}

/* ---------- Copy: [data-copy="#id"] and BibTeX .code-copy buttons ---------- */
function initCopy() {
  const copyText = async (text, el) => {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      try {
        const range = document.createRange(); range.selectNodeContents(el);
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
        const ok = document.execCommand('copy'); sel.removeAllRanges(); return ok;
      } catch { return false; }
    }
  };
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy], .code-copy');
    if (!btn) return;
    const src = btn.dataset.copy ? $(btn.dataset.copy) : btn.closest('.code-wrap')?.querySelector('pre');
    if (!src) return;
    const raw = src.value ?? src.textContent;
    const text = src.closest('pre') ? raw.replace(/\s+$/, '') : raw.replace(/\s+/g, ' ').trim();
    const ok = await copyText(text, src);
    if (!ok) { announce('Copy failed; select the text manually'); return; }
    btn.classList.add('is-copied');
    announce(btn.dataset.copyMsg || 'Copied');
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => btn.classList.remove('is-copied'), 1600);
  });
}

/* ---------- Publication filters: topic chips + first-author switch + search, mirrored to URL ---------- */
function initPubFilters() {
  const controls = $('[data-pub-controls]');
  const list = $('[data-pub-list]');
  if (!controls || !list) return;
  const chips = $$('.chip[data-topic]', controls);
  const sw = $('[data-first-author-switch]', controls);
  const search = $('[data-pub-search]', controls);
  const status = $('[data-pub-status]', controls);
  const pubs = $$('.pub', list);
  const years = $$('.pub-year', list);
  const TOPICS = chips.map((c) => c.dataset.topic);
  const tagsOf = (p) => (p.dataset.tags || '').split(/\s+/);
  const textOf = new Map(pubs.map((p) => [p, (p.textContent + ' ' + (p.dataset.date || '')).toLowerCase()]));
  const matches = (p, topic, first, q) =>
    (topic === 'all' || tagsOf(p).includes(topic)) &&
    (!first || p.hasAttribute('data-first-author')) &&
    (!q || textOf.get(p).includes(q));

  const state = { topic: 'all', first: false, q: '' };
  const params = new URLSearchParams(location.search);
  if (TOPICS.includes(params.get('topic'))) state.topic = params.get('topic');
  state.first = params.get('first') === '1';
  if (search && params.get('q')) { state.q = params.get('q').trim().toLowerCase(); search.value = params.get('q'); }

  const render = (writeURL) => {
    let shown = 0;
    pubs.forEach((p) => { const ok = matches(p, state.topic, state.first, state.q); p.hidden = !ok; if (ok) shown++; });
    years.forEach((y) => { y.hidden = !$$('.pub', y).some((p) => !p.hidden); });
    chips.forEach((c) => {
      c.setAttribute('aria-pressed', String(c.dataset.topic === state.topic));
      const n = pubs.filter((p) => matches(p, c.dataset.topic, state.first, state.q)).length;
      const count = $('[data-count]', c); if (count) count.textContent = n;
    });
    sw?.setAttribute('aria-checked', String(state.first));
    if (status) status.textContent = shown ? `Showing ${shown} of ${pubs.length} publication${pubs.length === 1 ? '' : 's'}` : 'No publications match these filters. Clear search, choose All, or turn off First-author only.';
    if (writeURL) {
      const u = new URL(location.href);
      state.topic === 'all' ? u.searchParams.delete('topic') : u.searchParams.set('topic', state.topic);
      state.first ? u.searchParams.set('first', '1') : u.searchParams.delete('first');
      state.q ? u.searchParams.set('q', state.q) : u.searchParams.delete('q');
      history.replaceState(history.state, '', u);
    }
  };
  chips.forEach((c) => c.addEventListener('click', () => { state.topic = c.dataset.topic; render(true); }));
  sw?.addEventListener('click', () => { state.first = !state.first; render(true); });
  search?.addEventListener('input', () => { state.q = search.value.trim().toLowerCase(); render(true); });

  const reveal = (hash) => {
    const target = hash && hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1)));
    if (target && target.classList.contains('pub') && target.hidden) {
      state.topic = 'all'; state.first = false; state.q = '';
      if (search) search.value = '';
      render(true);
    }
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href*="#pub-"]');
    if (a) reveal(new URL(a.getAttribute('href'), location.href).hash);
  }, true);
  addEventListener('hashchange', () => reveal(location.hash));
  render(false);
  reveal(location.hash);
}

/* ---------- Make horizontally scrollable code blocks keyboard-reachable ---------- */
function initScrollables() {
  const check = (root) => $$('pre.code', root).forEach((pre) => {
    if (pre.scrollWidth > pre.clientWidth + 1) pre.tabIndex = 0; else pre.removeAttribute('tabindex');
  });
  check(document);
  document.addEventListener('toggle', (e) => { if (e.target.open) check(e.target); }, true);
}

function initPrint() {
  addEventListener('beforeprint', () => $$('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; }));
}

if (!('siteInit' in document.documentElement.dataset)) {
  document.documentElement.dataset.siteInit = '';
  [initLive, initTheme, initHeader, initMenu, initScrollspy, initReveal,
   initLightbox, initCopy, initPubFilters, initScrollables, initPrint].forEach((fn) => {
    try { fn(); } catch (err) { console.error(`site.js ${fn.name}:`, err); }
  });
}
