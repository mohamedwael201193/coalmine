import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { TV1 } from '../../lib/artefact';
import { addressFromPub, freshAddress, pubFromPriv, signWithdraw, verifyWithdraw, type SignedWithdraw } from '../../lib/signing';
import { Tag } from '../bits';
import { Box } from './Box';
import { Figure } from './Figure';
import { fitView, makeIso } from './iso';

const iso = makeIso(0, 0);
const BOXES: [number, number, number, number, number, number][] = [
  [0, 0, 0, 320, 320, 12], [40, 20, 12, 200, 150, 190], [40, 200, 12, 220, 100, 36], [50, 206, 48, 200, 14, 56],
];
const VIEW = fitView(iso, BOXES, 0.06);
const KEYS = [
  { id: 'sign', label: 'Sign', x: 56 },
  { id: 'send', label: 'Send', x: 124 },
  { id: 'rescue', label: 'Rescue', x: 192 },
] as const;
type KeyId = (typeof KEYS)[number]['id'];

const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-6)}`;

/** Fig: the vault. The published practice key really signs in the browser; the refusal and the rescue are drawn. */
export function VaultFig({ n = 1 }: { n?: number }) {
  const bytes = useMemo(() => TV1.masterPrivHex.match(/../g)!, []);
  const account = useMemo(() => addressFromPub(pubFromPriv(TV1.masterPrivHex)), []);
  const [sig, setSig] = useState<SignedWithdraw | null>(null);
  const [valid, setValid] = useState<boolean | null>(null);
  const [refused, setRefused] = useState(0);
  const [leaves, setLeaves] = useState(0);
  const [screen, setScreen] = useState<string[]>(['Published key loaded.', 'Press Sign to use it.']);
  const [down, setDown] = useState<KeyId | null>(null);
  const [shake, setShake] = useState(0);
  const [flash, setFlash] = useState<'held' | 'thief' | null>(null);
  const t = useRef<number>();

  const press = (k: KeyId) => {
    setDown(k); window.clearTimeout(t.current); t.current = window.setTimeout(() => setDown(null), 140);
    if (k === 'sign') {
      const s = signWithdraw(TV1.masterPrivHex, { chainId: 'practice', addr: account, to: freshAddress(), amount: '1000000', nonce: String(Date.now()) });
      const ok = verifyWithdraw(s.pubHex, s.hashHex, s.sigHex);
      setSig(s); setValid(ok); setFlash(null);
      setScreen([`Signed with the published key.`, `sig ${short(s.sigHex)}`, ok ? 'Signature checks out.' : 'Signature failed.']);
    } else if (k === 'send') {
      if (!sig) { setScreen(['Nothing to send yet.', 'Press Sign first.']); return; }
      setRefused((r) => r + 1); setShake((s) => s + 1); setFlash('thief');
      setScreen(['Realm: real key, wrong owner.', 'Refused. Coins moved: 0.', 'Caller written to the Hall.']);
      setSig(null);
    } else {
      if (leaves >= 64) { setScreen(['All 64 one-time keys used.']); return; }
      setLeaves((l) => l + 1); setFlash('held');
      setScreen(['Owner proved the seed.', `One-time key ${leaves + 1} of 64 spent.`, 'Coins sent where the owner chose.']);
    }
  };
  const onKey = (k: KeyId) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(k); } };

  const readout = refused || leaves ? `${refused} refused, ${leaves} rescued` : valid ? 'signature valid' : 'idle';

  return (
    <Figure n={n} name="The vault" tag={<Tag kind="ILLUSTRATION">Practice key, signed in your browser</Tag>} hint="Press Sign, then Send, then Rescue" readout={readout}
      actions={[{ label: 'Sign', onPress: () => press('sign'), go: true }, { label: 'Send', onPress: () => press('send') }, { label: 'Rescue', onPress: () => press('rescue') }]}>
      <svg viewBox={VIEW} className="fg__svg" role="group" aria-label="An isometric vault with its private key printed on the side, and a terminal with Sign, Send and Rescue keys">
        <Box iso={iso} x={0} y={0} z={0} w={320} d={320} h={12} r={6} cls="fg-plinth" />
        <g className={`fg-safe ${shake % 2 ? 'is-shake-a' : shake ? 'is-shake-b' : ''}`}>
          <Box iso={iso} x={40} y={20} z={12} w={200} d={150} h={190} r={10}
            front={<>
              <rect className={`fg-detail fg-door ${flash ? `is-${flash}` : ''}`} x={16} y={14} width={168} height={162} rx={6} />
              <circle className="fg-detail" cx={100} cy={70} r={30} />
              <circle className="fg-detail" cx={100} cy={70} r={6} />
              {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return <line key={i} className="fg-detail" x1={100 + Math.cos(a) * 22} y1={70 + Math.sin(a) * 22} x2={100 + Math.cos(a) * 27} y2={70 + Math.sin(a) * 27} />; })}
              <path className="fg-detail" d="M150 60 v40 M144 60 h12 M144 100 h12" />
            </>}
            side={<>
              <path className="fg-detail" d="M75 10 l-18 22 M75 10 l18 22" />
              <rect className="fg-tag" x={22} y={32} width={106} height={70} rx={6} />
              <circle className="fg-hole" cx={75} cy={40} r={3} />
              {bytes.map((b, i) => <text key={i} className="fg-byte" x={30 + (i % 8) * 12} y={56 + Math.floor(i / 8) * 11}>{b}</text>)}
              <text className="fg-small" x={22} y={118}>published key</text>
            </>}
            top={<>
              {Array.from({ length: 64 }, (_, i) => <rect key={i} className={`fg-leaf ${i < leaves ? 'is-used' : ''}`} x={20 + (i % 16) * 10} y={30 + Math.floor(i / 16) * 10} width={7} height={7} rx={1.5} />)}
              <circle className={`fg-lamp ${flash === 'thief' ? 'is-thief' : ''}`} cx={170} cy={110} r={9} />
            </>}
          />
        </g>
        <Box iso={iso} x={40} y={200} z={12} w={220} d={100} h={36} r={6} />
        <Box iso={iso} x={50} y={206} z={48} w={200} d={14} h={56} r={4}
          front={<>
            <rect className="fg-glass" x={8} y={6} width={184} height={44} rx={4} />
            {screen.map((l, i) => <text key={`${l}-${i}`} className={`fg-screen ${i === 1 && flash === 'thief' ? 'is-thief' : ''}`} x={14} y={18 + i * 12}>{l}</text>)}
          </>} />
        {KEYS.map((k) => (
          <g key={k.id} className={`fg-press ${down === k.id ? 'is-down' : ''}`} role="button" tabIndex={0} aria-label={k.label} onClick={() => press(k.id)} onKeyDown={onKey(k.id)}>
            <Box iso={iso} x={k.x} y={236} z={48} w={56} d={40} h={10} r={5} cls={k.id === 'sign' ? 'fg-key fg-key--go' : 'fg-key'}
              top={<text className="fg-keytext" x={28} y={24} textAnchor="middle">{k.label}</text>} />
          </g>
        ))}
      </svg>
    </Figure>
  );
}
