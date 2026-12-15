import type { ReactNode } from 'react';
import type { Iso } from './iso';

/** A box is its three visible faces: right side, front (lower left) and top. */
export function Box({ iso, x, y, z, w, d, h, r = 0, top, front, side, cls = '' }: {
  iso: Iso; x: number; y: number; z: number; w: number; d: number; h: number; r?: number;
  top?: ReactNode; front?: ReactNode; side?: ReactNode; cls?: string;
}) {
  const rs = Math.min(r, h / 4);
  return (
    <g className={cls}>
      <g transform={iso.SIDE(x + w, y + d, z + h)}><rect className="fg-face fg-face--side" width={d} height={h} rx={rs} />{side}</g>
      <g transform={iso.FRONT(x, y + d, z + h)}><rect className="fg-face" width={w} height={h} rx={rs} />{front}</g>
      <g transform={iso.TOP(x, y, z + h)}><rect className="fg-face fg-face--top" width={w} height={d} rx={r} />{top}</g>
    </g>
  );
}
