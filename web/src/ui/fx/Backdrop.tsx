import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from 'react';
import { useReducedMotion } from 'framer-motion';

const LetterGlitch = lazy(() => import('../../vendor/reactbits/LetterGlitch'));
const Topography = lazy(() => import('../../vendor/reactbits/Topography'));
const DotGrid = lazy(() => import('../../vendor/reactbits/DotGrid'));

/** Mounts a WebGL background only once its band is near the viewport and the browser is idle.
 *  With reduced motion, or without WebGL2, nothing is drawn and the band keeps its flat colour. */
function useMountWhenNear(margin = '200px') {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const still = useReducedMotion();
  useEffect(() => {
    if (still || on) return;
    const el = ref.current;
    if (!el) return;
    const gl2 = typeof WebGL2RenderingContext !== 'undefined';
    if (!gl2) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (idle) idle(() => setOn(true), { timeout: 900 }); else setTimeout(() => setOn(true), 120);
    }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [still, on, margin]);
  return { ref, on };
}

type Kind =
  | { kind: 'glitch'; props?: ComponentProps<typeof LetterGlitch> }
  | { kind: 'topo'; props?: ComponentProps<typeof Topography> }
  | { kind: 'dots'; props?: ComponentProps<typeof DotGrid> };

export function Backdrop(p: Kind & { className?: string }) {
  const { ref, on } = useMountWhenNear();
  return (
    <div ref={ref} className={`cm-backdrop ${p.className ?? ''}`} aria-hidden>
      {on && (
        <Suspense fallback={null}>
          {p.kind === 'glitch' && <LetterGlitch {...p.props} />}
          {p.kind === 'topo' && <Topography {...p.props} />}
          {p.kind === 'dots' && <DotGrid {...p.props} />}
        </Suspense>
      )}
    </div>
  );
}

/** Generated pictures that exist in public/art. Add a path here once its file is committed;
 *  until then the slot renders nothing and the band keeps its drawn art. */
export const ART_READY = new Set<string>(['/art/hero-shaft.webp', '/art/canary-cage.webp', '/art/coal-tile.webp']);

export function OptionalArt({ src, className, alt = '', srcSet, sizes, eager, width, height }: {
  src: string; className?: string; alt?: string; srcSet?: string; sizes?: string; eager?: boolean; width?: number; height?: number;
}) {
  if (!ART_READY.has(src)) return null;
  return <img src={src} srcSet={srcSet} sizes={sizes} alt={alt} className={className} width={width} height={height}
    loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchpriority: 'high' } : {})} aria-hidden={alt ? undefined : true} />;
}
