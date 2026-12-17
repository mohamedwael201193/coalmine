import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Box } from './Box';
import { Figure } from './Figure';
import { fitView, makeIso } from './iso';

const iso = makeIso(0, 0);
const BOXES: [number, number, number, number, number, number][] = [[0, 0, 0, 300, 240, 12], [30, 30, 12, 150, 150, 170], [210, 120, 12, 70, 90, 40]];
const VIEW = fitView(iso, BOXES, 0.08);

/** Fig: the canary. The bird stands for the bounty account nobody holds a key for; pressing the key tries to sign for it. */
export function CanaryFig({ n = 2, status, tag }: { n?: number; status: string; tag?: ReactNode }) {
  const [tries, setTries] = useState(0);
  const [sing, setSing] = useState(0);
  const [down, setDown] = useState(false);
  const t = useRef<number>();
  const press = () => {
    setDown(true); window.clearTimeout(t.current); t.current = window.setTimeout(() => setDown(false), 140);
    setTries((x) => x + 1); setSing((s) => s + 1);
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(); } };
  // Draw the cage bars in, once, when the figure first scrolls into view.
  const host = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const el = host.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setDrawn(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setDrawn(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const bars = Array.from({ length: 9 }, (_, i) => 15 + i * 15);
  return (
    <div ref={host} className={`cm-canaryfig ${drawn ? 'is-drawn' : ''}`}>
    <Figure n={n} name="The canary" tag={tag} hint="Press Sign for it" readout={tries ? `${tries} tries, no key exists, still singing` : status}
      actions={[{ label: 'Sign for it', onPress: press, go: true }]}>
      <svg viewBox={VIEW} className="fg__svg" role="group" aria-label="An isometric bird cage on a stand, with a key that tries to sign for the canary account">
        <Box iso={iso} x={0} y={0} z={0} w={300} d={240} h={12} r={6} cls="fg-plinth" />
        <Box iso={iso} x={30} y={30} z={12} w={150} d={150} h={170} r={8}
          front={<>
            <path className="fg-detail" d="M20 112 H130" />
            <g className={`fg-bird ${sing ? (sing % 2 ? 'is-sing-a' : 'is-sing-b') : ''}`}>
              <ellipse className="fg-birdshadow" cx={76} cy={112.5} rx={30} ry={3} />
              <path className="fg-birdtail" d="M52 96 L27 113 L34 116 L49 105 L41 118 L48 119 L59 104 Z" />
              <path className="fg-birdbody" d="M50 104 C42 84 56 68 76 70 C84 56 106 58 108 72 C109 80 104 86 98 89 C102 100 92 112 74 112 C62 112 54 110 50 104 Z" />
              <path className="fg-birdwing" d="M60 86 C66 80 82 80 88 88 C84 98 68 100 60 94 Z" />
              <path className="fg-beak" d="M107 70 l11 3.5 l-11 4.5 Z" />
              <circle className="fg-eye" cx={98} cy={69} r={2.3} />
              <circle className="fg-eyeh" cx={98.8} cy={68.3} r={0.8} />
              <path className="fg-birdleg" d="M70 111 v5 M80 111.5 v4.5" />
              <g className="fg-notes"><text x={116} y={52}>♪</text><text x={128} y={38}>♫</text><text x={108} y={30}>♪</text></g>
            </g>
            <path className="fg-rail" d="M6 112 H144" />
            {bars.map((x, i) => <line key={x} className="fg-bar" pathLength={1} style={{ '--b': i } as React.CSSProperties} x1={x} y1={4} x2={x} y2={166} />)}
          </>}
          side={<>{bars.map((x, i) => <line key={x} className="fg-bar" pathLength={1} style={{ '--b': i } as React.CSSProperties} x1={x} y1={4} x2={x} y2={166} />)}</>}
          top={<><circle className="fg-ring" cx={75} cy={75} r={22} /><circle className="fg-ring fg-ring--in" cx={75} cy={75} r={4} /></>}
        />
        <g className={`fg-press ${down ? 'is-down' : ''}`} role="button" tabIndex={0} aria-label="Sign for the canary account" onClick={press} onKeyDown={onKey}>
          <Box iso={iso} x={210} y={120} z={12} w={70} d={90} h={40} r={6} cls="fg-key fg-key--go"
            top={<><text className="fg-keytext" x={35} y={40} textAnchor="middle">Sign</text><text className="fg-keytext" x={35} y={56} textAnchor="middle">for it</text></>} />
        </g>
      </svg>
    </Figure>
    </div>
  );
}
