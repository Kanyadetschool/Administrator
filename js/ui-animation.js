// Portal-wide motion. Loaded once by index.html; no other code depends on it.
(() => {
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const EASE = 'cubic-bezier(.2,.8,.2,1)';
  // `translate` and `scale` are used so existing CSS transforms are left alone.
  const play = (el, from, duration = 420, delay = 0) =>
    el.animate([{ opacity: 0, ...from }, { opacity: 1, translate: '0 0', scale: '1' }], { duration, delay, easing: EASE, fill: 'backwards' });

  const style = document.createElement('style');
  style.textContent = `.kpi-card,.quick-tile,.link-card{transition:translate .2s,box-shadow .2s}
@media(hover:hover){.kpi-card[role="button"]:hover,.kpi-card[data-goto]:hover,.quick-tile:hover,.link-card:hover{translate:0 -4px}}
.btn:active,.nav-item:active,.quick-tile:active{scale:.96}
.gx-ripple{position:fixed;width:12px;height:12px;margin:-6px;border-radius:50%;background:currentColor;pointer-events:none;z-index:99999}`;
  document.head.append(style);

  const shown = el => el.offsetParent !== null || getComputedStyle(el).position === 'fixed';

  function enter(view){
    const blocks = [...view.querySelectorAll('.kpi-card,.card,.panel,.quick-tile,.link-card,.stat')].filter(shown);
    blocks.slice(0, 18).forEach((el, i) => play(el, { translate: '0 22px' }, 450, i * 45));
    [...view.querySelectorAll('tbody tr')].filter(shown).slice(0, 15)
      .forEach((tr, i) => play(tr, { translate: '-14px 0' }, 300, 150 + i * 25));
  }

  // Popups: animate each time one goes from hidden to visible.
  const POPUP = 'dialog:not(.gr-dlg),[class*="modal"],[class*="overlay"],[class*="drawer"]';
  const open = new WeakMap();
  function check(el){
    const s = getComputedStyle(el);
    const visible = s.display !== 'none' && s.visibility !== 'hidden' && el.getClientRects().length > 0;
    if(visible && !open.get(el)) play(el, { scale: '.96', translate: '0 14px' }, 260);
    open.set(el, visible);
  }

  new MutationObserver(list => list.forEach(m => {
    if(m.type === 'childList'){
      m.addedNodes.forEach(n => { if(n.nodeType === 1 && n.matches(POPUP)) check(n); });
      return;
    }
    const el = m.target;
    if(el.matches('.view')){
      if(el.classList.contains('active') && !String(m.oldValue).split(/\s+/).includes('active')) enter(el);
    } else if(el.matches(POPUP)) check(el);
  })).observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'open', 'hidden'] });

  // Click ripple, drawn above the page so no button's layout changes.
  addEventListener('pointerdown', e => {
    if(!e.target.closest('button,.btn,.nav-item,.quick-tile,.link-card')) return;
    const dot = document.createElement('span');
    dot.className = 'gx-ripple';
    dot.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;color:#5b8def`;
    (e.target.closest('dialog[open]') || document.body).append(dot);
    dot.animate([{ opacity: .45, scale: '1' }, { opacity: 0, scale: '7' }], { duration: 500, easing: 'ease-out' }).onfinish = () => dot.remove();
  });

  const first = document.querySelector('.view.active');
  if(first) enter(first);
})();