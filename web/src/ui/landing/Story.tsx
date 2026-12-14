import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { useRef, useState } from 'react';
import { Rise, Tag } from '../bits';
import { useNet } from '../NetContext';
import { useThieves } from '../../chain/queries';
import { shorten } from '../../lib/format';

const STEPS: [string, string][] = [
  ['Steal', 'A normal wallet has one rule: whoever holds the key moves the coins. Publish that key and a stranger signs a transfer. It is over in one block.'],
  ['Refuse', 'In the vault, the same signature is checked and then declined. The attempt is written to the Hall of Thieves, with the caller and the reason. No coin moves.'],
  ['Rescue', 'The owner reveals what only the seed holder has, in three calls. The realm verifies it on chain and binds the account to a one-time hash key. Coins leave through that.'],
];

export function Story() {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', (p) => setStep(Math.min(2, Math.floor(p * 3.0001))));
  const bar = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const { net } = useNet();
  const th = useThieves(net, 'drillvault');
  const latest = th.data?.state === 'ok' ? th.data.data[th.data.data.length - 1] : undefined;
  const active = (i: number) => (still ? true : i === step);
  return (
    <section ref={ref} className="cm-story" id="story" aria-labelledby="story-h">
      <div className="cm-story__pin">
        <div className="cm-wrap cm-story__grid">
          <div>
            <Rise as="h2" className="cm-display cm-h2" text="Steal. Refuse. Rescue." />
            <span id="story-h" className="cm-sr">How Coalmine works</span>
            <div className="cm-story__track">
              <div className="cm-story__rail" aria-hidden />
              <motion.div className="cm-story__bar" style={{ scaleY: bar }} aria-hidden />
              {STEPS.map(([h, p], i) => (
                <motion.div key={h} className="cm-story__step" animate={{ opacity: active(i) ? 1 : 0.3 }} aria-current={i === step ? 'step' : undefined}>
                  <h3><span className="cm-story__n">0{i + 1}</span>{h}</h3>
                  <motion.p initial={false} animate={{ height: active(i) ? 'auto' : 0, opacity: active(i) ? 1 : 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>{p}</motion.p>
                </motion.div>
              ))}
            </div>
          </div>
          <div className="cm-console" aria-live="polite">
            <div className="cm-console__bar"><span>{['plain wallet', 'drillvault.Attempt', 'owner rescue'][step]}</span><Tag kind="ILLUSTRATION" title="Call shapes are the real realm functions; values are placeholders" /></div>
            <div style={{ display: 'grid' }}>
              <Panel on={step === 0}>
                <Line k="signer">the published key</Line>
                <Line k="sends">MsgSend, all of it, to a fresh address</Line>
                <Line k="check">signature valid, so the chain accepts it</Line>
                <Line k="balance" tone="bad">0</Line>
              </Panel>
              <Panel on={step === 1}>
                <Line k="call">Attempt(addr, to, amount, nonce, sig64)</Line>
                <Line k="check">ECDSA verified with the published key</Line>
                <Line k="effect" tone="ok">valid key, refused. Coins stay.</Line>
                <Line k="record">Hall of Thieves: caller, block, reason</Line>
                {latest && <Line k="on chain" tone="amber">{shorten(latest.caller, 10, 6)}{latest.height ? ` at block ${latest.height}` : ''}</Line>}
              </Panel>
              <Panel on={step === 2}>
                <Line k="1">Commit(h)</Line>
                <Line k="">fixes the order of claims; reveals nothing</Line>
                <Line k="2">Claim(addr, pub33, chain32, index, root32, salt32)</Line>
                <Line k="">realm re-derives the address from the xpub</Line>
                <Line k="3">SpendLamport(addr, to, amount, nonce, sig)</Line>
                <Line k="" tone="ok">a one-time hash key moves the coins</Line>
              </Panel>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Panel({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <motion.div className="cm-console__body" style={{ gridArea: '1 / 1', pointerEvents: on ? 'auto' : 'none' }} initial={false}
      animate={{ opacity: on ? 1 : 0, y: on ? 0 : 8 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }} aria-hidden={!on}>
      {children}
    </motion.div>
  );
}

function Line({ k, children, tone }: { k: string; children: React.ReactNode; tone?: 'bad' | 'ok' | 'amber' }) {
  const cls = tone === 'bad' ? 'cm-console__bad' : tone === 'ok' ? 'cm-console__ok' : tone === 'amber' ? 'cm-console__amber' : '';
  return <div className="cm-console__line"><span className="cm-console__k">{k}</span><span className={cls}>{children}</span></div>;
}
