// Motion for the Graduates page and its record popup (Web Animations API, no library).
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

function play(el, frames, duration, delay = 0, easing = EASE){
  if(el && !still()) return el.animate(frames, { duration, delay, easing, fill: 'backwards' });
}
const rise = (el, delay, y = 18) => play(el, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], 450, delay);
const pop = (el, delay) => play(el, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }], 500, delay, 'cubic-bezier(.3,1.6,.5,1)');

function cascade(box){
  box.querySelectorAll('.gr-year h3').forEach((h, i) => rise(h, 250 + i * 120));
  // Only the first screenful is staggered, so long lists never feel slow.
  [...box.querySelectorAll('.gr-name')].slice(0, 40).forEach((c, i) => rise(c, 300 + i * 35));
}

export function animateGraduates(box){
  play(box.querySelector('.gr-wave'), [{ transform: 'translateX(-60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], 900);
  box.querySelectorAll('.gr-sprig').forEach(s => play(s, [{ opacity: 0, translate: '0 40px' }, { opacity: 1, translate: '0 0' }], 900, 200));
  box.querySelectorAll('.gr-hero h3, .gr-hero p, .gr-bar').forEach((el, i) => rise(el, 100 + i * 110));
  cascade(box);
  box.querySelector('select')?.addEventListener('change', () => cascade(box));

  const dlg = box.querySelector('.gr-dlg');
  if(!dlg) return;
  let closing = false;

  new MutationObserver(() => {
    if(!dlg.open) return;
    play(dlg, [{ opacity: 0, transform: 'translateY(40px) scale(.9)' }, { opacity: 1, transform: 'none' }], 380);
    dlg.querySelector('.gr-art.tl') && play(dlg.querySelector('.gr-art.tl'), [{ opacity: 0, translate: '-40px -40px' }, { opacity: 1, translate: '0 0' }], 650, 120);
    dlg.querySelector('.gr-art.br') && play(dlg.querySelector('.gr-art.br'), [{ opacity: 0, translate: '40px 40px' }, { opacity: 1, translate: '0 0' }], 650, 120);
    dlg.querySelectorAll('.gr-dots i').forEach((d, i) => pop(d, 200 + i * 90));
    pop(dlg.querySelector('.gr-av'), 180);
    [...dlg.querySelectorAll('.gr-body > :not(.gr-dots, .gr-av)')].forEach((el, i) => rise(el, 260 + i * 60, 12));
  }).observe(dlg, { attributes: true, attributeFilter: ['open'] });

  const close = async () => {
    if(closing || !dlg.open) return;
    closing = true;
    const out = play(dlg, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(30px) scale(.94)' }], 200);
    if(out) await out.finished.catch(() => {});
    dlg.close();
    closing = false;
  };

  // Outside means outside the panel's box; both press and release must be there, so dragging text out is safe.
  const outside = e => {
    const r = dlg.getBoundingClientRect();
    return e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  let pressedOutside = false;
  dlg.addEventListener('pointerdown', e => { pressedOutside = outside(e); });
  dlg.addEventListener('click', e => { if(pressedOutside && outside(e)) close(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); }); // Escape key
  dlg.addEventListener('submit', e => { e.preventDefault(); close(); }); // Close button
}
