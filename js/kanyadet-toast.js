/* Kanyadet universal toast.
   <script src="kanyadet-toast.js"></script>
   kToast({ type: 'success', title: 'Marks saved', text: 'Grade 7 Mathematics', duration: 5000 });
   Options: type (info | success | warn | error), label, title, text, duration (ms, 0 = stays), onClick. */
(() => {
  const LABELS = { info: 'ℹ️ Notice', success: '✅ Success', warn: '⚠️ Warning', error: '⛔ Error' };
  const RING_R = 19;

  const style = document.createElement('style');
  style.textContent = `
.kt-area{position:fixed;top:calc(14px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);z-index:20000;display:flex;flex-direction:column;align-items:center;gap:8px;width:max-content;max-width:calc(100vw - 24px);pointer-events:none}
.kt{box-sizing:border-box;pointer-events:auto;display:flex;align-items:center;gap:14px;max-width:min(440px,calc(100vw - 24px));padding:14px 16px 14px 20px;border-radius:18px;color:#fff;background:linear-gradient(135deg,#0f4c81,#3f8fc5,#ffb84d);box-shadow:0 16px 40px rgba(0,0,0,.3);font-family:'Plus Jakarta Sans',system-ui,sans-serif;text-align:center;line-height:1.35;animation:ktDrop .6s cubic-bezier(.2,.9,.3,1.2)}
.kt small{display:block;font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.kt strong{display:block;font-size:16px}
.kt span{display:block;font-size:13px;opacity:.9}
.kt button{position:relative;flex-shrink:0;width:30px;height:30px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.18);color:#fff;font-size:16px;cursor:pointer}
.kt svg{position:absolute;inset:-6px;width:42px;height:42px;transform:rotate(-90deg);pointer-events:none}
.kt circle{fill:none;stroke:#ffd66b;stroke-width:3;stroke-linecap:round;stroke-dasharray:100;animation:ktRing var(--kt-time) linear forwards}
.kt.paused circle{animation:none}
@keyframes ktDrop{from{opacity:0;transform:translateY(-160%)}}
@keyframes ktRing{to{stroke-dashoffset:100}}
@media (prefers-reduced-motion:reduce){.kt{animation:none}}`;
  document.head.appendChild(style);

  const el = (tag, textContent) => Object.assign(document.createElement(tag), { textContent });

  window.kToast = function ({ type = 'info', label, title = '', text = '', duration = 5000, onClick } = {}) {
    let area = document.querySelector('.kt-area');
    if (!area) { area = el('div', ''); area.className = 'kt-area'; document.body.appendChild(area); }

    const toast = el('div', '');
    toast.className = 'kt';
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const body = el('div', '');
    body.append(el('small', label || LABELS[type] || LABELS.info), el('strong', title));
    if (text) body.append(el('span', text));

    const close = el('button', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    if (duration > 0) {
      toast.style.setProperty('--kt-time', duration + 'ms');
      close.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="${RING_R}" pathLength="100"/></svg>`);
    }
    toast.append(body, close);
    area.appendChild(toast);

    let timer, leaving = false;
    function dismiss() {
      if (leaving) return;
      leaving = true;
      clearTimeout(timer);
      if (!toast.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return toast.remove();
      const { width, height } = toast.getBoundingClientRect();
      const size = Math.min(height, 56);
      [...toast.children].forEach(c => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }));
      toast.style.overflow = 'hidden';
      const dot = (scale, glow, opacity, offset) => ({
        width: size + 'px', height: size + 'px', padding: '0px', borderRadius: '999px', opacity, offset,
        transform: `scale(${scale})`, boxShadow: `0 0 0 ${glow}px rgba(255,214,107,${glow ? 0 : 0.9})`
      });
      toast.animate(
        [{ width: width + 'px', height: height + 'px', offset: 0 }, dot(1, 0, 1, 0.45), dot(1.15, 4, 1, 0.65), dot(0, 26, 0, 1)],
        { duration: 850, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' }
      ).onfinish = () => toast.remove();
    }
    const start = () => { if (duration > 0 && !leaving) { toast.classList.remove('paused'); timer = setTimeout(dismiss, duration); } };

    close.onclick = e => { e.stopPropagation(); dismiss(); };
    toast.onmouseenter = () => { clearTimeout(timer); toast.classList.add('paused'); };
    toast.onmouseleave = start;
    if (onClick) { toast.style.cursor = 'pointer'; toast.onclick = () => { dismiss(); onClick(); }; }
    start();
    return dismiss;
  };
})();
