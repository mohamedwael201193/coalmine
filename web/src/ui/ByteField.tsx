import { useEffect, useRef, useState } from 'react';
import type { MotionValue } from 'framer-motion';
import { bytesToHex } from '../lib/hex';
import type { ArtefactBytes } from '../lib/artefact';

/**
 * The one true object, drawn: a mine cross-section made of the real hex characters of the key.
 * Rock and the diagonal coal seam are nibbles of the key and chamber bytes. The private key sits in the
 * head-frame at the top of the shaft; the vault chamber at the bottom holds the xpub reveal bytes.
 * Scrolling shatters the key block; the chamber never moves. Hover reads the exact byte under the pointer.
 */

interface Probe { x: number; y: number; text: string }

const INK = '20,19,15';
const RUST = '178,58,34';
const AMBER = '217,138,31';

function rnd(c: number, r: number): number {
  let h = Math.imul(c + 1, 374761393) ^ Math.imul(r + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface Layout {
  cols: number; rows: number; cw: number; ch: number; fs: number;
  sc: number; keyCol0: number; keyRow0: number; keyCols: number; keyRows: number;
  chCol0: number; chRow0: number; chCols: number; chRows: number;
  drifts: { row: number; c0: number; c1: number }[];
  shaftTop: number; shaftBottom: number;
  mobile: boolean;
}

function layoutFor(W: number, H: number, chamberNibbles: number): Layout {
  const mobile = W < 1000;
  const fs = mobile ? 10 : W > 1500 ? 14 : 13;
  const cw = fs * 0.6, ch = fs * 1.32;
  const cols = Math.max(20, Math.floor(W / cw)), rows = Math.max(20, Math.floor(H / ch));
  const sc = Math.round(cols * (mobile ? 0.5 : 0.76));
  const keyCols = 16, keyRows = 4;
  const chCols = chamberNibbles > 70 ? 23 : 22;
  const chRows = Math.ceil(chamberNibbles / chCols);
  const keyRow0 = Math.max(6, Math.round(rows * 0.11));
  const chRow0 = rows - chRows - 4;
  const shaftTop = keyRow0 + keyRows + 4;
  const shaftBottom = chRow0 - 2;
  const dl = mobile ? 9 : 17;
  return {
    cols, rows, cw, ch, fs, sc,
    keyCol0: sc - keyCols / 2, keyRow0, keyCols, keyRows,
    chCol0: sc - Math.floor(chCols / 2), chRow0, chCols, chRows,
    drifts: [
      { row: Math.round(rows * 0.42), c0: sc - 2 - dl, c1: sc - 2 },
      { row: Math.round(rows * 0.6), c0: sc + 3, c1: sc + 3 + Math.min(dl, cols - sc - 5) },
    ],
    shaftTop, shaftBottom, mobile,
  };
}

export function ByteField({ art, progress }: { art: ArtefactBytes; progress: MotionValue<number> }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [probe, setProbe] = useState<Probe | null>(null);
  const hover = useRef<{ c: number; r: number } | null>(null);
  const artRef = useRef(art);
  artRef.current = art;

  useEffect(() => {
    const canvas = cv.current, box = wrap.current;
    if (!canvas || !box) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const touch = matchMedia('(pointer: coarse)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2);
    let capRect: { x0: number; y0: number; x1: number; y1: number } | null = null;
    let W = 0, H = 0, L: Layout, settled: HTMLCanvasElement | null = null;
    let keyCells: { c: number; r: number; ch: string; vx: number; vy: number; idx: number }[] = [];
    let introStart = still ? -9999 : performance.now();
    let raf = 0, visible = true, queued = false, introDone = still;

    const A = () => artRef.current;
    const streamOf = () => bytesToHex(A().key) + bytesToHex(A().chamber);

    function build() {
      const r = box!.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas!.width = Math.round(W * dpr); canvas!.height = Math.round(H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      const keyHex = bytesToHex(A().key);
      const chamberHex = bytesToHex(A().chamber);
      const copy = box!.parentElement?.querySelector<HTMLElement>('.cm-hero__copy');
      const br = box!.getBoundingClientRect();
      const cr = copy?.getBoundingClientRect();
      const capEl = box!.parentElement?.querySelector<HTMLElement>('.cm-hero__caption');
      const kr = capEl?.getBoundingClientRect();
      capRect = kr ? { x0: kr.left - br.left - 8, y0: kr.top - br.top - 8, x1: kr.right - br.left + 8, y1: kr.bottom - br.top + 8 } : null;
      const copyRect = cr ? { x0: cr.left - br.left - 16, y0: cr.top - br.top - 14, x1: cr.right - br.left + 16, y1: cr.bottom - br.top + 14 } : null;
      const stacked = W < 1000;
      const artH = stacked && copyRect ? Math.max(300, copyRect.y0 - 12) : H;
      L = layoutFor(W, artH, chamberHex.length);
      const stream = keyHex + chamberHex;

      // keys cells with deterministic scatter vectors seeded by the key itself
      keyCells = [];
      for (let i = 0; i < 64; i++) {
        const c = L.keyCol0 + (i % L.keyCols), r2 = L.keyRow0 + Math.floor(i / L.keyCols);
        const seed = parseInt(keyHex.slice((i % 32) * 2, (i % 32) * 2 + 2), 16);
        const ang = ((seed / 255) * 2 - 1) * Math.PI * 0.9 + (i % 2 ? 0.4 : -0.4);
        const mag = 0.55 + rnd(i, seed) * 0.9;
        keyCells.push({ c, r: r2, ch: keyHex[i], vx: Math.sin(ang) * mag, vy: -Math.cos(ang) * mag * 0.5 + 0.6, idx: i });
      }

      // static layer
      settled = document.createElement('canvas');
      settled.width = canvas!.width; settled.height = canvas!.height;
      const s = settled.getContext('2d')!;
      s.setTransform(dpr, 0, 0, dpr, 0, 0);
      s.font = `400 ${L.fs}px "IBM Plex Mono", ui-monospace, monospace`;
      s.textBaseline = 'middle';
      s.textAlign = 'center';

      const reserved = new Set<number>();
      const key = (c: number, r2: number) => r2 * 4096 + c;
      const reserve = (c0: number, r0: number, c1: number, r1: number) => {
        for (let r2 = r0; r2 <= r1; r2++) for (let c = c0; c <= c1; c++) reserved.add(key(c, r2));
      };
      reserve(L.keyCol0 - 3, L.keyRow0 - 3, L.keyCol0 + L.keyCols + 2, L.shaftTop);
      reserve(L.chCol0 - 2, L.chRow0 - 3, L.chCol0 + L.chCols + 1, L.chRow0 + L.chRows + 1);
      reserve(L.sc - 2, L.shaftTop, L.sc + 2, L.shaftBottom);
      for (const d of L.drifts) reserve(d.c0, d.row - 1, d.c1, d.row + 2);

      for (let r2 = 0; r2 < L.rows; r2++) {
        for (let c = 0; c < L.cols; c++) {
          if (reserved.has(key(c, r2))) continue;
          if (copyRect) {
            const px = (c + 0.5) * L.cw, py = (r2 + 0.5) * L.ch;
            if (px > copyRect.x0 && px < copyRect.x1 && py > copyRect.y0 && py < copyRect.y1) continue;
          }
          if (capRect) { const px = (c + 0.5) * L.cw, py = (r2 + 0.5) * L.ch; if (px > capRect.x0 && px < capRect.x1 && py > capRect.y0 && py < capRect.y1) continue; }
          const u = c / L.cols, v = r2 / L.rows;
          const surf = (L.shaftTop - 1) / L.rows;
          const depth = v - surf;
          if (depth < 0.012 * Math.sin(u * 17)) continue; // sky above the surface
          const wave = 0.03 * Math.sin(u * 8.5 + 0.8) + 0.015 * Math.sin(u * 23);
          const band = (depth + wave) * 7;
          const frac = band - Math.floor(band);
          const odd = Math.floor(band) % 2;
          const ridge = frac < 0.4 ? 1 : 0;
          const seamDist = Math.abs(depth - (0.1 + 0.42 * (1 - u)));
          const seam = Math.max(0, 1 - seamDist / 0.1);
          let dens = 0.04 + 0.03 * depth + ridge * (0.55 + 0.3 * odd) + 1.4 * seam * seam;
          if (!L.mobile) dens *= u < 0.45 ? 0.45 + 0.55 * Math.max(0, (u - 0.1) / 0.35) : 1;
          if (rnd(c, r2) >= Math.min(1, dens)) continue;
          const a = Math.min(0.78, 0.15 + 0.3 * ridge + 0.55 * seam + 0.1 * depth);
          s.fillStyle = `rgba(${INK},${a.toFixed(3)})`;
          s.fillText(stream[(r2 * L.cols + c) % stream.length], (c + 0.5) * L.cw, (r2 + 0.5) * L.ch);
        }
      }

      // drifts: horizontal tunnels with a timber roof
      s.fillStyle = `rgba(${INK},0.45)`;
      for (const d of L.drifts) {
        for (let c = d.c0; c <= d.c1; c += 1) {
          s.fillText('-', (c + 0.5) * L.cw, (d.row - 0.5) * L.ch);
          s.fillText('-', (c + 0.5) * L.cw, (d.row + 2.5) * L.ch);
        }
        for (let c = d.c0 + 2; c < d.c1; c += 4) s.fillText('|', (c + 0.5) * L.cw, (d.row + 1) * L.ch);
      }

      // shaft: rails and rungs
      s.fillStyle = `rgba(${INK},0.7)`;
      for (let r2 = L.shaftTop; r2 <= L.shaftBottom; r2++) {
        s.fillText('|', (L.sc - 2 + 0.5) * L.cw, (r2 + 0.5) * L.ch);
        s.fillText('|', (L.sc + 2 + 0.5) * L.cw, (r2 + 0.5) * L.ch);
        if (r2 % 2 === 0) s.fillText('-', (L.sc + 0.5) * L.cw, (r2 + 0.5) * L.ch);
      }
      // head-frame legs below the key block
      for (let k = 0; k < 4; k++) {
        s.fillText('/', (L.sc - 3 - (3 - k) * 1 + 0.5) * L.cw, (L.keyRow0 + L.keyRows + k + 0.5) * L.ch);
        s.fillText('\\', (L.sc + 3 + (3 - k) * 1 + 0.5) * L.cw, (L.keyRow0 + L.keyRows + k + 0.5) * L.ch);
      }

      // vault chamber: framed, steady, bytes in ink
      const cx0 = L.chCol0 * L.cw - 6, cy0 = L.chRow0 * L.ch - 6;
      const cw2 = L.chCols * L.cw + 12, ch2 = L.chRows * L.ch + 12;
      s.strokeStyle = `rgba(${AMBER},0.95)`; s.lineWidth = 1;
      s.strokeRect(Math.round(cx0) + 0.5, Math.round(cy0) + 0.5, Math.round(cw2), Math.round(ch2));
      s.fillStyle = `rgba(${INK},0.88)`;
      for (let i = 0; i < chamberHex.length; i++) {
        const c = L.chCol0 + (i % L.chCols), r2 = L.chRow0 + Math.floor(i / L.chCols);
        s.fillText(chamberHex[i], (c + 0.5) * L.cw, (r2 + 0.5) * L.ch);
      }
      // lamp
      s.fillStyle = `rgb(${AMBER})`;
      s.beginPath(); s.arc((L.sc + 0.5) * L.cw, (L.shaftBottom + 1) * L.ch, L.fs * 0.42, 0, Math.PI * 2); s.fill();
      // labels
      s.textAlign = 'left';
      s.font = `500 ${Math.max(10, L.fs - 1)}px "IBM Plex Mono", ui-monospace, monospace`;
      s.fillStyle = `rgba(${INK},0.8)`;
      s.fillText(`vault · ${A().chamber.length} B`, Math.round(cx0), Math.round(cy0) - 10);
    }

    function draw(now: number) {
      queued = false;
      if (!settled) return;
      const t = still ? 1 : Math.min(1, (now - introStart) / 1500);
      const ease = 1 - Math.pow(1 - t, 3);
      if (t >= 1) introDone = true;
      ctx!.clearRect(0, 0, W, H);
      const revealH = H * ease;
      if (revealH > 0) ctx!.drawImage(settled, 0, 0, settled.width, Math.max(1, revealH * dpr), 0, 0, W, revealH);

      const p = still ? 0 : Math.min(1, Math.max(0, progress.get()));
      const e = p * p * (3 - 2 * p);
      const alpha = Math.max(0, 1 - e * 1.25);
      const kAlpha = ease > 0.2 ? alpha : 0;
      if (kAlpha > 0.01) {
        const x0 = L.keyCol0 * L.cw - 8, y0 = L.keyRow0 * L.ch - 8;
        ctx!.save();
        ctx!.globalAlpha = kAlpha;
        ctx!.font = `500 ${L.fs}px "IBM Plex Mono", ui-monospace, monospace`;
        ctx!.textAlign = 'center'; ctx!.textBaseline = 'middle';
        ctx!.strokeStyle = `rgba(${e > 0.04 ? RUST : INK},0.9)`; ctx!.lineWidth = 1;
        const bw = L.keyCols * L.cw + 16, bh = L.keyRows * L.ch + 16;
        ctx!.save(); ctx!.translate(0, e * 40); ctx!.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, bw, bh); ctx!.restore();
        ctx!.fillStyle = `rgb(${e > 0.04 ? RUST : INK})`;
        for (const k of keyCells) {
          const dx = e * k.vx * (W * 0.22), dy = e * (k.vy * H * 0.34);
          ctx!.fillText(k.ch, (k.c + 0.5) * L.cw + dx, (k.r + 0.5) * L.ch + dy);
        }
        ctx!.textAlign = 'left';
        ctx!.font = `500 ${Math.max(10, L.fs - 1)}px "IBM Plex Mono", ui-monospace, monospace`;
        ctx!.fillStyle = `rgba(${INK},0.8)`;
        ctx!.fillText(e > 0.04 ? 'private key · broken' : 'private key · 32 bytes · published', Math.round(x0), Math.round(y0) - 10);
        ctx!.restore();
      }
      const h = hover.current;
      if (h) {
        ctx!.strokeStyle = `rgb(${AMBER})`; ctx!.lineWidth = 1.5;
        ctx!.strokeRect(h.c * L.cw, h.r * L.ch, L.cw, L.ch);
      }
      if (!introDone && visible) schedule();
    }

    function schedule() {
      if (queued) return;
      queued = true;
      raf = requestAnimationFrame(draw);
    }

    function probeAt(clientX: number, clientY: number) {
      const r = canvas!.getBoundingClientRect();
      const x = clientX - r.left, y = clientY - r.top;
      const c = Math.floor(x / L.cw), rr = Math.floor(y / L.ch);
      if (hover.current && hover.current.c === c && hover.current.r === rr) return;
      const a = A();
      const keyHex = bytesToHex(a.key);
      let text = '';
      const ki = (c - L.keyCol0) + (rr - L.keyRow0) * L.keyCols;
      const ci = (c - L.chCol0) + (rr - L.chRow0) * L.chCols;
      const inKey = c >= L.keyCol0 && c < L.keyCol0 + L.keyCols && rr >= L.keyRow0 && rr < L.keyRow0 + L.keyRows;
      const inCh = c >= L.chCol0 && c < L.chCol0 + L.chCols && rr >= L.chRow0 && rr < L.chRow0 + L.chRows;
      const pNow = progress.get();
      if (inKey && pNow < 0.05) {
        const b = Math.floor(ki / 2);
        text = `private key, byte ${b + 1} of 32 · 0x${keyHex.slice(b * 2, b * 2 + 2).toUpperCase()}`;
      } else if (inCh && ci < a.chamber.length * 2) {
        const b = Math.floor(ci / 2);
        text = `chamber, byte ${b + 1} of ${a.chamber.length} · 0x${a.chamber[b].toString(16).padStart(2, '0').toUpperCase()}`;
      } else {
        const s = streamOf();
        const idx = (rr * L.cols + c) % s.length;
        const b = idx >> 1;
        const from = b < 32 ? `key byte ${b + 1}` : `chamber byte ${b - 31}`;
        text = `rock nibble ${s[idx].toUpperCase()} · from ${from}`;
      }
      hover.current = { c, r: rr };
      setProbe({ x: (c + 0.5) * L.cw, y: rr * L.ch, text });
      schedule();
    }

    const onMove = (e: PointerEvent) => probeAt(e.clientX, e.clientY);
    const onLeave = () => { hover.current = null; setProbe(null); schedule(); };
    let firstRO = true;
    const ro = new ResizeObserver(() => { if (firstRO) { firstRO = false; return; } build(); introStart = -9999; introDone = true; schedule(); });
    ro.observe(box);
    build(); schedule();
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) schedule(); });
    io.observe(box);
    const off = progress.on('change', () => { if (visible) schedule(); });
    if (document.fonts?.ready) document.fonts.ready.then(() => { build(); schedule(); });
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); off();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, [art, progress]);

  return (
    <div ref={wrap} className="cm-hero__field">
      <canvas ref={cv} aria-hidden />
      {probe && <div className="cm-hero__probe" style={{ left: probe.x, top: probe.y }}>{probe.text}</div>}
    </div>
  );
}
