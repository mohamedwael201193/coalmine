import { useEffect, useRef } from 'react';

/** Hairline hex-nibble field for dark bands: dots part around the pointer, clicks send a ring. Pauses off-screen. */
export function Lattice({ variant = 'dark', spacing, intensity = 1 }: { variant?: 'dark' | 'amber'; spacing?: number; intensity?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const pal = variant === 'amber' ? { dot: '233,227,211', hot: '217,138,31' } : { dot: '233,227,211', hot: '217,138,31' };
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const touch = matchMedia('(pointer: coarse)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let W = 0, H = 0, raf = 0, visible = true, last = 0;
    const S = spacing ?? (touch ? 34 : 28);
    const mouse = { x: -9999, y: -9999, on: false };
    const rings: { x: number; y: number; t: number }[] = [];
    const R = 140;
    function draw(now: number) {
      ctx!.clearRect(0, 0, W, H);
      const t = now / 1000;
      const cols = Math.ceil(W / S) + 1, rows = Math.ceil(H / S) + 1;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        let x = i * S + (j % 2 ? S / 2 : 0), y = j * S;
        const w = still ? 0 : Math.sin(x * 0.012 + t * 0.6) * Math.cos(y * 0.014 - t * 0.45);
        x += w * 2; y += w * 2;
        let h = 0;
        if (mouse.on) {
          const dx = x - mouse.x, dy = y - mouse.y, d = Math.hypot(dx, dy);
          if (d < R) { const f = 1 - d / R; h = f; x += (dx / (d || 1)) * f * f * 14; y += (dy / (d || 1)) * f * f * 14; }
        }
        for (const r of rings) {
          const rad = (now - r.t) * 0.55, d = Math.hypot(x - r.x, y - r.y), band = Math.abs(d - rad);
          if (band < 24) h = Math.max(h, (1 - band / 24) * Math.max(0, 1 - rad / 800));
        }
        ctx!.fillStyle = h > 0.05 ? `rgba(${pal.hot},${(0.4 + h * 0.6) * intensity})` : `rgba(${pal.dot},${0.16 * intensity})`;
        const s = 1.2 + h * 1.8;
        ctx!.fillRect(x - s / 2, y - s / 2, s, s);
      }
      while (rings.length && now - rings[0].t > 1600) rings.shift();
    }
    const resize = () => {
      const r = cv.parentElement!.getBoundingClientRect();
      W = r.width; H = r.height;
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(0);
    };
    const local = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, inside: e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left && e.clientX <= r.right }; };
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; const p = local(e); mouse.x = p.x; mouse.y = p.y; mouse.on = p.inside; };
    const click = (e: PointerEvent) => { const p = local(e); if (p.inside && rings.length < 4) rings.push({ x: p.x, y: p.y, t: performance.now() }); };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      if (touch && now - last < 33) return;
      last = now; draw(now);
    };
    const ro = new ResizeObserver(resize); ro.observe(cv.parentElement!); resize();
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(cv);
    if (!still) { raf = requestAnimationFrame(loop); addEventListener('pointermove', move, { passive: true }); addEventListener('pointerdown', click); }
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener('pointermove', move); removeEventListener('pointerdown', click); };
  }, [variant, spacing, intensity]);
  return <canvas ref={ref} aria-hidden />;
}
