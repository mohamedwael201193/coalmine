/* Isometric projection kernel for the hairline figures.
 * Adapted from the iso-figure skill in github.com/MrBongoC/ai-iso-skill (MIT, (c) 2026 Tolga Cohce):
 * every part is a flat 2D shape placed on a 3D plane with one SVG matrix. */
const C = Math.cos(Math.PI / 6);
const S = Math.sin(Math.PI / 6);

export type V3 = [number, number, number];

export function makeIso(ox: number, oy: number) {
  const P = (x: number, y: number, z: number): [number, number] => [(x - y) * C + ox, (x + y) * S - z + oy];
  const D = (x: number, y: number, z: number): [number, number] => [(x - y) * C, (x + y) * S - z];
  const plane = (O: V3, U: V3, V: V3) => {
    const o = P(...O), u = D(...U), v = D(...V);
    return `matrix(${u[0]} ${u[1]} ${v[0]} ${v[1]} ${o[0]} ${o[1]})`;
  };
  /** z = const, origin at (x, y). */
  const TOP = (x: number, y: number, z: number) => plane([x, y, z], [1, 0, 0], [0, 1, 0]);
  /** y = const, faces lower left; pass its top-left corner. */
  const FRONT = (x: number, y: number, z: number) => plane([x, y, z], [1, 0, 0], [0, 0, -1]);
  /** x = const, faces lower right; pass its top-left corner. */
  const SIDE = (x: number, y: number, z: number) => plane([x, y, z], [0, -1, 0], [0, 0, -1]);
  return { P, D, TOP, FRONT, SIDE };
}

export type Iso = ReturnType<typeof makeIso>;

/** Bounding box of projected box corners, for a viewBox with a margin. */
export function fitView(iso: Iso, boxes: [number, number, number, number, number, number][], margin = 0.1) {
  const xs: number[] = [], ys: number[] = [];
  for (const [x, y, z, w, d, h] of boxes) for (const dx of [0, w]) for (const dy of [0, d]) for (const dz of [0, h]) {
    const [px, py] = iso.P(x + dx, y + dy, z + dz); xs.push(px); ys.push(py);
  }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const mx = (x1 - x0) * margin, my = (y1 - y0) * margin;
  return `${(x0 - mx).toFixed(1)} ${(y0 - my).toFixed(1)} ${(x1 - x0 + 2 * mx).toFixed(1)} ${(y1 - y0 + 2 * my).toFixed(1)}`;
}
