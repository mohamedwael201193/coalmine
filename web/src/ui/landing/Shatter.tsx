import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'framer-motion';
import { useRef } from 'react';
import { Rise, Tag } from '../bits';
import { useNet } from '../NetContext';
import { useArtefact } from '../../chain/queries';

function Byte({ hex, i, p }: { hex: string; i: number; p: MotionValue<number> }) {
  const a = (parseInt(hex, 16) / 255) * 2 - 1;
  const x = useTransform(p, [0.1, 0.9], [0, a * 120 * (1 + (i % 3) * 0.4)]);
  const y = useTransform(p, [0.1, 0.9], [0, 30 + ((i * 37) % 90)]);
  const r = useTransform(p, [0.1, 0.9], [0, a * 40]);
  const o = useTransform(p, [0.15, 0.85], [1, 0.08]);
  const c = useTransform(p, [0.1, 0.3], ['#14130f', '#b23a22']);
  return <motion.span style={{ x, y, rotate: r, opacity: o, color: c }}>{hex.toUpperCase()}</motion.span>;
}

export function Shatter() {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const { net } = useNet();
  const art = useArtefact(net);
  const key = Array.from(art.key, (b) => b.toString(16).padStart(2, '0'));
  const ch = Array.from(art.chamber, (b) => b.toString(16).padStart(2, '0'));
  const leaves = Array.from({ length: 64 }, (_, i) => ch[i % ch.length]);
  const p = useTransform(scrollYProgress, [0, 1], still ? [0, 0] : [0, 1]);
  const verdict = useTransform(p, [0.5, 0.7], [0, 1]);
  return (
    <section ref={ref} className="cm-shatter cm-hair-top" id="shatter" aria-labelledby="shatter-h">
      <div className="cm-shatter__pin">
        <div className="cm-wrap" style={{ width: '100%' }}>
          <div className="cm-shatter__head">
            <Rise as="h2" className="cm-display cm-h2" text="Same key. Two outcomes." />
            <p className="cm-lead" id="shatter-h" style={{ marginTop: 16 }}>Scroll. On the left, a normal wallet: the key is the coins, so a published key is a drained wallet. On the right, the vault: the key is only a name.</p>
          </div>
          <div className="cm-shatter__grid">
            <div className="cm-shatter__col cm-shatter__col--bad">
              <div className="cm-shatter__title"><span>Plain wallet</span><Tag kind="ILLUSTRATION" title={art.label} /></div>
              <div className="cm-bytes" aria-label="The 32 bytes of the published private key">
                {key.map((h, i) => <Byte key={i} hex={h} i={i} p={p} />)}
              </div>
              <motion.div className="cm-result" style={{ opacity: still ? 1 : verdict }}>
                <b style={{ color: 'var(--cm-rust)' }}>Key broken. Coins gone.</b>
                <span className="cm-muted">Whoever reads the key signs the transfer. Nothing else is checked.</span>
              </motion.div>
            </div>
            <div className="cm-shatter__col cm-shatter__col--good" data-dark>
              <div className="cm-shatter__title"><span>Coalmine vault</span><Tag kind="ILLUSTRATION" title={art.chamberLabel} /></div>
              <div className="cm-bytes cm-bytes--leaf" aria-label="64 one-time hash keys, unmoved">
                {leaves.map((h, i) => <span key={i}>{h.toUpperCase()}</span>)}
              </div>
              <div className="cm-result">
                <b style={{ color: '#7fc4a3' }}>Key refused. Coins held.</b>
                <span className="cm-muted">The realm verifies the signature, records the thief, and moves nothing. Only the hardened ancestor, held by the seed, can bind the account.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
