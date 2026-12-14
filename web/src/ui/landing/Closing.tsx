import { useScroll, useTransform, motion } from 'framer-motion';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Arrow, Rise } from '../bits';
import { Lattice } from '../Lattice';
import { Mark } from '../Nav';
import { JudgeCard } from './JudgeCard';
import { NAMESPACE, realmSourceUrl } from '../../chain/networks';
import { useNet } from '../NetContext';

export function Judges() {
  return (
    <section className="cm-section cm-hair-top" id="judges" aria-labelledby="judges-h">
      <div className="cm-wrap">
        <div style={{ marginBottom: 40, maxWidth: 760 }}>
          <Rise as="h2" className="cm-display cm-h2" text="Check it without trusting us." />
          <p id="judges-h" className="cm-lead" style={{ marginTop: 14 }}>Four checks. The receipt on the right runs them live, in your browser, right now.</p>
        </div>
        <JudgeCard />
        <p style={{ marginTop: 28 }}><Link className="cm-btn cm-btn--sm" to="/judges"><span>Open the full checklist</span><Arrow /></Link></p>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ['If the key is public, why does the vault not just give the coins away?', 'Because the vault never treats the key as proof of ownership. It checks the signature, records the attempt, and refuses. Ownership is proven with the hardened ancestor of that key, which only the seed holder has.'],
  ['What if I lose the 24 words?', 'Then nobody can rescue the account, including us. Coalmine cannot recover a seed it never sees.'],
  ['Does this protect my wallet today?', 'No. Native wallet coins are not protected. Coalmine covers coins held inside the vault realm, on accounts derived at 44\'/118\'/a\'/0/i. Ledger devices and imported raw keys are out of scope.'],
  ['Is the drill key real money?', 'The drill account is a throwaway key made for this page. What it holds is stated on the dashboard, read from chain, on the network you have selected. Testnet and mainnet are never mixed.'],
  ['What does a rescue reveal?', 'The default rescue publishes the account-level xpub, which is public data. Only if a second party contests the claim does the owner escalate and reveal more, and the CLI says so in plain words before it does.'],
  ['What breaks this?', 'A bug in the pure-Gno secp256k1 or BIP-32 code, or a break of SHA-512. The canary realm escrows a bounty on a challenge secp256k1 account that nobody knows a key for. Whoever can sign for it, which means breaking the curve, takes the bounty and trips the production vault. A break becomes a public event, not a silent one.'],
];

export function Faq() {
  return (
    <section className="cm-section cm-hair-top" id="faq" aria-labelledby="faq-h">
      <div className="cm-wrap">
        <Rise as="h2" className="cm-display cm-h2" text="Fair questions." />
        <span id="faq-h" className="cm-sr">Frequently asked questions</span>
        <div className="cm-faq" style={{ marginTop: 36 }}>
          {FAQ.map(([q, a]) => (
            <details key={q}><summary>{q}<i aria-hidden /></summary><div>{a}</div></details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Final() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start start'] });
  const inset = useTransform(scrollYProgress, [0, 0.85], ['5%', '0%']);
  const radius = useTransform(scrollYProgress, [0, 0.85], [40, 0]);
  return (
    <section ref={ref} className="cm-final">
      <motion.div className="cm-final__card" style={{ marginInline: inset, borderRadius: radius }} data-dark>
        <Lattice variant="amber" spacing={30} intensity={0.9} />
        <div className="cm-final__in">
          <Rise as="h2" className="cm-display cm-h1" text="Steal it, if you can." />
          <p className="cm-lead">The key is on the page. The coins are in the vault. Sign, submit, and read what the chain says.</p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Link className="cm-btn cm-btn--amber" to="/try"><span>Try to steal it</span><Arrow /></Link>
            <Link className="cm-btn cm-btn--light" to="/app"><span>Open the app</span></Link>
          </div>
        </div>
      </motion.div>
    </section>
  );
}

export function Footer() {
  const { net } = useNet();
  return (
    <footer className="cm-footer">
      <div className="cm-wrap cm-footer__grid">
        <div>
          <Link to="/" className="cm-nav__brand" style={{ marginBottom: 10 }}><Mark />Coalmine</Link>
          <p className="cm-muted" style={{ margin: 0, maxWidth: '34ch' }}>My key is public. My coins are not.</p>
        </div>
        <div>
          <h4>Use it</h4>
          <ul>
            <li><Link to="/try">Try to steal it</Link></li>
            <li><Link to="/app">Dashboard</Link></li>
            <li><Link to="/judges">Judges</Link></li>
          </ul>
        </div>
        <div>
          <h4>Read the source</h4>
          <ul>
            <li><a href={realmSourceUrl(net, 'vault')} target="_blank" rel="noreferrer noopener">vault realm</a></li>
            <li><a href={realmSourceUrl(net, 'drillvault')} target="_blank" rel="noreferrer noopener">drillvault realm</a></li>
            <li><a href={realmSourceUrl(net, 'canary')} target="_blank" rel="noreferrer noopener">canary realm</a></li>
          </ul>
        </div>
        <p className="cm-footer__scope">
          Scope: realm-held funds on HD accounts at 44'/118'/a'/0/i. Native wallet GNOT is not protected. Built for the Gno.land hackathon; deployer namespace <span className="cm-mono cm-break">{NAMESPACE}</span>.
          Testnet and mainnet are separate; the header always names the one you are reading.
        </p>
      </div>
    </footer>
  );
}
