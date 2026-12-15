import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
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
  const bars = Array.from({ length: 9 }, (_, i) => 15 + i * 15);
  return (
    <Figure n={n} name="The canary" tag={tag} hint="Press Sign for it" readout={tries ? `${tries} tries, no key exists, still singing` : status}
      actions={[{ label: 'Sign for it', onPress: press, go: true }]}>
      <svg viewBox={VIEW} className="fg__svg" role="group" aria-label="An isometric bird cage on a stand, with a key that tries to sign for the canary account">
        <Box iso={iso} x={0} y={0} z={0} w={300} d={240} h={12} r={6} cls="fg-plinth" />
        <Box iso={iso} x={30} y={30} z={12} w={150} d={150} h={170} r={8}
          front={<>
            <path className="fg-detail" d="M20 112 H130" />
            <g className={`fg-bird ${sing ? (sing % 2 ? 'is-sing-a' : 'is-sing-b') : ''}`}>
              <path className="fg-birdbody" d="M50 108 C44 86 60 70 80 72 C90 58 108 60 110 74 C112 84 104 92 96 94 C98 104 88 112 72 112 Z" />
              <path className="fg-birdbody" d="M50 108 L30 118 L44 102 Z" />
              <path className="fg-beak" d="M110 72 l10 3 l-10 4 Z" />
              <circle className="fg-eye" cx={100} cy={70} r={2.2} />
              <path className="fg-detail" d="M64 92 C72 100 84 100 90 94" />
              <g className="fg-notes"><text x={116} y={52}>♪</text><text x={128} y={38}>♫</text><text x={108} y={30}>♪</text></g>
            </g>
            {bars.map((x) => <line key={x} className="fg-bar" x1={x} y1={4} x2={x} y2={166} />)}
          </>}
          side={<>{bars.map((x) => <line key={x} className="fg-bar" x1={x} y1={4} x2={x} y2={166} />)}</>}
          top={<><circle className="fg-detail" cx={75} cy={75} r={22} /><circle className="fg-detail" cx={75} cy={75} r={4} /></>}
        />
        <g className={`fg-press ${down ? 'is-down' : ''}`} role="button" tabIndex={0} aria-label="Sign for the canary account" onClick={press} onKeyDown={onKey}>
          <Box iso={iso} x={210} y={120} z={12} w={70} d={90} h={40} r={6} cls="fg-key fg-key--go"
            top={<><text className="fg-keytext" x={35} y={40} textAnchor="middle">Sign</text><text className="fg-keytext" x={35} y={56} textAnchor="middle">for it</text></>} />
        </g>
      </svg>
    </Figure>
  );
}
