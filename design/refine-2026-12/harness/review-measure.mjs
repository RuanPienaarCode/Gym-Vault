/* Runs IN the page. Returns a plain JSON object of measurements. */
export function measure() {
  const host = document.getElementById('host');
  const hostR = host.getBoundingClientRect();
  const W = hostR.width;
  const root = host.querySelector('.gv-app');
  const page = host.querySelector('.gv-page');
  const cs = e => getComputedStyle(e);
  const r2 = n => Math.round(n * 100) / 100;
  const visible = e => {
    if (!(e instanceof Element)) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    /* content of a closed <details> is not shown (the summary is) */
    const det = e.closest('details:not([open])');
    if (det && det !== e && !(e.closest('summary') && e.closest('summary').parentElement === det)) return false;
    for (let n = e; n && n !== document.body; n = n.parentElement) {
      const s = cs(n);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
    }
    return true;
  };
  const label = e => {
    const cls = [...e.classList].slice(0, 2).join('.');
    const t = (e.getAttribute('aria-label') || e.textContent || e.value || e.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 32);
    return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}${e.type && e.tagName === 'INPUT' ? '[' + e.type + ']' : ''} "${t}"`;
  };
  const out = {
    rootClasses: root ? [...root.classList].filter(c => /^gv-(narrow|short|shorter|skin|accent|kb|focus)/.test(c)) : null,
    bodyClasses: document.body.className,
  };

  /* gutter */
  let kids = page ? [...page.children].filter(visible) : [];
  out.pageChildCount = kids.length;
  /* a page that is one wrapper (Today, session setup): measure the wrapper's children */
  if (kids.length === 1 && kids[0].children.length > 2) { out.rhythmWrapper = label(kids[0]).slice(0, 40); kids = [...kids[0].children].filter(visible); }
  const ps = page ? cs(page) : null;
  const pr = page ? page.getBoundingClientRect() : null;
  out.pagePadding = ps ? { left: ps.paddingLeft, right: ps.paddingRight, top: ps.paddingTop, bottom: ps.paddingBottom } : null;
  if (kids.length) {
    const first = kids[0].getBoundingClientRect();
    out.gutter = { firstBlockLeft: r2(first.left - hostR.left), firstBlockRight: r2(hostR.right - first.right), firstBlock: label(kids[0]).slice(0, 50) };
    const lefts = new Set(), rights = new Set();
    for (const k of kids) { const r = k.getBoundingClientRect(); lefts.add(Math.round(r.left - hostR.left)); rights.add(Math.round(hostR.right - r.right)); }
    out.gutter.distinctLefts = [...lefts].sort((a, b) => a - b);
    out.gutter.distinctRights = [...rights].sort((a, b) => a - b);
  }

  /* fonts */
  const fonts = {}, weights = {}, spacings = {};
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let tn;
  while ((tn = walker.nextNode())) {
    const t = tn.nodeValue.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const p = tn.parentElement;
    if (!p || p.closest('script,style') || !visible(p)) continue;
    const s = cs(p);
    const fs = s.fontSize;
    (fonts[fs] = fonts[fs] || { px: parseFloat(fs), count: 0, example: t.slice(0, 40), exampleEl: label(p).slice(0, 40) }).count++;
    weights[s.fontWeight] = (weights[s.fontWeight] || 0) + 1;
    const ls = s.letterSpacing === 'normal' ? 'normal' : r2(parseFloat(s.letterSpacing)) + 'px';
    spacings[ls] = (spacings[ls] || 0) + 1;
  }
  /* input values / placeholders count as text */
  for (const i of host.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]),select,textarea')) {
    if (!visible(i)) continue;
    const s = cs(i); const fs = s.fontSize;
    const t = String(i.value || i.placeholder || '').slice(0, 40) || '(empty)';
    (fonts[fs] = fonts[fs] || { px: parseFloat(fs), count: 0, example: t, exampleEl: label(i).slice(0, 40) }).count++;
  }
  out.fontSizes = Object.values(fonts).sort((a, b) => a.px - b.px);
  out.distinct = { fontSizes: out.fontSizes.length, fontWeights: Object.keys(weights).length, letterSpacings: Object.keys(spacings).length };
  out.fontWeights = weights; out.letterSpacings = spacings;
  out.under13 = out.fontSizes.filter(f => f.px < 13).map(f => ({ px: f.px, count: f.count, example: f.example, el: f.exampleEl }));
  out.smallest = out.fontSizes[0] ? { px: out.fontSizes[0].px, example: out.fontSizes[0].example, el: out.fontSizes[0].exampleEl } : null;

  /* tap targets */
  const sel = 'button,a,[role=button],input,select,textarea,summary,label,[tabindex]:not([tabindex="-1"])';
  const cand = new Set([...host.querySelectorAll(sel)]);
  for (const e of host.querySelectorAll('*')) {
    if (cand.has(e)) continue;
    if (cs(e).cursor === 'pointer' && !(e.parentElement && cs(e.parentElement).cursor === 'pointer')) cand.add(e);
  }
  const taps = [], small = [];
  for (const e of cand) {
    if (!visible(e)) continue;
    if (e.tagName === 'LABEL' && !e.querySelector('input,select') && cs(e).cursor !== 'pointer') continue;
    if (e.tagName === 'INPUT' && (e.type === 'hidden')) continue;
    /* skip candidates nested in another candidate (the outer one is the target) */
    let nested = false;
    for (let n = e.parentElement; n && n !== host; n = n.parentElement) if (cand.has(n) && visible(n) && n.tagName !== 'LABEL' && !/^(DIV|SECTION|MAIN|NAV)$/.test(n.tagName)) { nested = true; break; }
    if (nested) continue;
    const r = e.getBoundingClientRect();
    const rec = { el: label(e), w: r2(r.width), h: r2(r.height) };
    taps.push(rec);
    if (r.width < 44 || r.height < 44) small.push(rec);
  }
  out.tapTargets = { total: taps.length, under44: small.length, list: small };

  /* vertical rhythm */
  if (kids.length) {
    const rows = kids.map(k => { const r = k.getBoundingClientRect(); return { el: label(k).slice(0, 40), top: r2(r.top - hostR.top + (page.scrollTop || 0) - (pr.top - hostR.top)), h: r2(r.height), bottom: 0 }; });
    const gaps = [];
    for (let i = 1; i < kids.length; i++) {
      const a = kids[i - 1].getBoundingClientRect(), b = kids[i].getBoundingClientRect();
      gaps.push(r2(b.top - a.bottom));
    }
    out.rhythm = { blocks: kids.length, gaps, distinctGaps: [...new Set(gaps)].sort((a, b) => a - b), heights: rows.map(r => r.h), labels: rows.map(r => r.el) };
  }

  /* row types */
  const rowDefs = {
    planCard: () => [...host.querySelectorAll('.gv-plan-main')].map(e => e.closest('.gv-card') || e),
    exerciseRow: () => [...host.querySelectorAll('.gv-ex-card')],
    historyRow: () => [...host.querySelectorAll('.gv-session-head')].map(e => e.closest('.gv-card') || e.parentElement),
    browseCard: () => [...host.querySelectorAll('.gv-browse-card')],
    dayItem: () => [...host.querySelectorAll('.gv-day-item, .gv-plan-day-item, [class*=day-item]')].filter(e => e.querySelector('.gv-day-item-name')),
    setRow: () => [...host.querySelectorAll('.gv-set-row')],
  };
  out.rows = {};
  for (const [k, fn] of Object.entries(rowDefs)) {
    const els = fn().filter(visible);
    if (!els.length) continue;
    const hs = els.map(e => r2(e.getBoundingClientRect().height));
    const thumbs = [];
    for (const e of els.slice(0, 3)) {
      for (const t of e.querySelectorAll('img, canvas, [class*=thumb], [class*=photo], [class*=media]')) {
        if (!visible(t)) continue; const tr = t.getBoundingClientRect(); thumbs.push({ el: label(t).slice(0, 40), w: r2(tr.width), h: r2(tr.height) });
      }
    }
    out.rows[k] = { count: els.length, heights: [...new Set(hs)], minH: Math.min(...hs), maxH: Math.max(...hs), firstClasses: [...els[0].classList].join(' '), thumbs: thumbs.slice(0, 4) };
  }

  /* overflow / clipping */
  out.overflow = {
    bodyScrollW: document.body.scrollWidth, bodyClientW: document.body.clientWidth,
    docScrollW: document.documentElement.scrollWidth, docClientW: document.documentElement.clientWidth,
    pageScrollW: page ? page.scrollWidth : null, pageClientW: page ? page.clientWidth : null,
    rootScrollW: root ? root.scrollWidth : null, rootClientW: root ? root.clientWidth : null,
    pageScrollH: page ? page.scrollHeight : null, pageClientH: page ? page.clientHeight : null,
  };
  out.overflow.horizontal = out.overflow.docScrollW > out.overflow.docClientW || (page && page.scrollWidth > page.clientWidth + 1) || (root && root.scrollWidth > root.clientWidth + 1);
  const outside = [], clippedText = [];
  for (const e of host.querySelectorAll('*')) {
    if (!visible(e)) continue;
    const r = e.getBoundingClientRect();
    if (e.closest('svg') && e.tagName !== 'svg') continue;
    if (r.right > hostR.right + 1 || r.left < hostR.left - 1) {
      /* inside a horizontally scrollable strip is deliberate; report what it is */
      outside.push({ el: label(e).slice(0, 50), left: r2(r.left - hostR.left), right: r2(r.right - hostR.left) });
    }
    const s = cs(e);
    if ((s.overflowX === 'hidden' || s.overflow === 'hidden' || s.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && e.children.length < 6 && (e.textContent || '').trim()) {
      clippedText.push({ el: label(e).slice(0, 50), scrollW: e.scrollWidth, clientW: e.clientWidth, ellipsis: s.textOverflow === 'ellipsis' });
    }
  }
  out.outsideViewport = outside.slice(0, 12);
  out.clippedText = clippedText.slice(0, 12);

  /* sticky / fixed bars and what they cover */
  const bars = [];
  for (const e of host.querySelectorAll('*')) {
    const s = cs(e);
    if ((s.position === 'sticky' || s.position === 'fixed') && visible(e)) {
      const r = e.getBoundingClientRect();
      bars.push({ el: label(e).slice(0, 50), position: s.position, top: r2(r.top - hostR.top), bottom: r2(r.bottom - hostR.top), h: r2(r.height) });
    }
  }
  out.stickyBars = bars;
  const nav = host.querySelector('.gv-nav');
  if (nav && visible(nav)) { const r = nav.getBoundingClientRect(); out.nav = { top: r2(r.top - hostR.top), bottom: r2(r.bottom - hostR.top), h: r2(r.height), position: cs(nav).position }; }
  const head = host.querySelector('.gv-head');
  if (head && visible(head)) { const r = head.getBoundingClientRect(); out.head = { top: r2(r.top - hostR.top), bottom: r2(r.bottom - hostR.top), h: r2(r.height) }; }
  if (page) { const r = page.getBoundingClientRect(); out.pageBox = { top: r2(r.top - hostR.top), bottom: r2(r.bottom - hostR.top), h: r2(r.height) }; }

  /* covered controls: interactive elements whose centre is not hit by themselves, at the current scroll */
  const covered = [];
  for (const e of host.querySelectorAll('button,a,input,select,[role=button]')) {
    if (!visible(e)) continue;
    const r = e.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const pbx = page ? page.getBoundingClientRect() : hostR;
    if (!e.closest('.gv-page')) continue; /* nav and head are not under anything */
    if (cy < pbx.top || cy > pbx.bottom || cx < pbx.left || cx > pbx.right) continue; /* clipped by the page scroller, not covered */
    const hit = document.elementFromPoint(cx, cy);
    if (hit && hit !== e && !e.contains(hit) && !hit.contains(e)) covered.push({ el: label(e).slice(0, 40), coveredBy: label(hit).slice(0, 50), y: r2(cy - hostR.top) });
  }
  out.covered = covered.slice(0, 10);
  /* where text starts: histogram of text left edges */
  const lefts = {};
  const tw = document.createTreeWalker(page || host, NodeFilter.SHOW_TEXT);
  let tnode;
  while ((tnode = tw.nextNode())) {
    const t = tnode.nodeValue.replace(/\s+/g, ' ').trim();
    if (!t || !visible(tnode.parentElement)) continue;
    const rg = document.createRange(); rg.selectNodeContents(tnode);
    const rr = rg.getClientRects()[0]; if (!rr) continue;
    const k = Math.round(rr.left - hostR.left);
    lefts[k] = (lefts[k] || 0) + 1;
  }
  out.textLeftEdges = Object.entries(lefts).map(([x, n]) => ({ x: +x, n })).sort((a, b) => b.n - a.n).slice(0, 10);
  out.distinctTextLeftEdges = Object.keys(lefts).length;
  /* pictures */
  const media = [];
  for (const e of host.querySelectorAll('img, canvas, video, svg')) {
    if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') continue;
    if (e.tagName.toLowerCase() === 'svg' && e.classList.contains('svg-icon')) continue;
    if (e.parentElement && e.parentElement.closest('svg')) continue;
    if (!visible(e)) continue;
    const r = e.getBoundingClientRect(); if (r.width < 40 || r.height < 40) continue;
    media.push({ el: label(e).slice(0, 40), w: r2(r.width), h: r2(r.height), inPage: !!e.closest('.gv-page') });
  }
  out.media = media.slice(0, 10);
  /* headings */
  const heads = [];
  for (const e of host.querySelectorAll('.gv-page h1, .gv-page h2, .gv-page .gv-toolbar-title')) {
    if (!visible(e)) continue; const r = e.getBoundingClientRect(); const s = cs(e);
    heads.push({ el: label(e).slice(0, 36), top: r2(r.top - hostR.top), h: r2(r.height), fontSize: s.fontSize, lineHeight: s.lineHeight, marginTop: s.marginTop, marginBottom: s.marginBottom });
  }
  out.headings = heads.slice(0, 4);
  if (kids.length) { const lastk = kids[kids.length - 1].getBoundingClientRect(); out.lastBlockBottomToPageBottom = r2(pr.bottom - lastk.bottom); out.firstBlockTopFromHeadBottom = r2(kids[0].getBoundingClientRect().top - (head ? head.getBoundingClientRect().bottom : 0)); }
  return out;
}
