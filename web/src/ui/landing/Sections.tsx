import { Printer } from '../theatre/ActionTheatre';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { TV1 } from '../../lib/artefact';
import { ArrowRight, Plus } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { DRILL_NET, NAMESPACE, NETWORKS, realmSourceUrl } from '../../chain/networks';
import { useChecks, type Check } from '../../chain/checks';
import { ugnotToGnot, shorten } from '../../lib/format';
import { Brand } from '../Brand';
import { Count, Reveal, Rise, Skeleton, SvgCheck, Tag } from '../bits';
import { useNet } from '../NetContext';
import { SPEC_SETTLE, type useLive } from './useLive';
import type { Thief } from '../../chain/parse';
import { Backdrop, OptionalArt } from '../fx/Backdrop';
import { HEX } from '../fx/palette';
import { VaultFig } from '../figures/VaultFig';
import { CanaryFig } from '../figures/CanaryFig';

type Live = ReturnType<typeof useLive>;

/* 2. Right now on chain */
export function Now({ live }: { live: Live }) {
  const { net } = useNet();
  const d = live.prod.data;
  const drillOk = d?.state === 'ok' ? d.data : null;
  const settle = drillOk?.settleDelay;
  const q = live.qrc.data;
  const qrc = q?.state === 'ok' ? q.data : null;
  const label = net === 'testnet' ? 'Testnet' : 'Mainnet';
  return (
    <section className="cm-sec cm-sec--grid" aria-labelledby="now-h">
      <div className="cm-wrap">
        <div className="cm-sec__head cm-sec__head--split">
          <Rise as="h2" id="now-h" className="cm-display cm-h2" text={`Right now on ${label}.`} />
          <p className="cm-lead">Every figure here is read from the chain in your browser, or marked as recorded with its date.</p>
        </div>
        <div className="cm-figs">
          <Reveal className="cm-card cm-card__pad cm-fig">
            <Tag kind={live.heightSource} />
            <span className="cm-fig__n">{live.height ? <Count to={live.height} /> : '…'}</span>
            <span className="cm-fig__k">Latest block</span>
            <p className="cm-fig__s">{live.heightSource === 'LIVE' ? `${live.chainId}, polled every 15 s` : `Recorded ${live.snapshotAt.slice(0, 10)}`}</p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-fig" delay={0.06}>
            <Tag kind={live.realmsKnown ? 'LIVE' : 'WAIT'}>{live.realmsKnown ? 'Live' : 'Checking'}</Tag>
            <span className="cm-fig__n">{live.realmsKnown ? <>{live.deployed}<span className="cm-muted"> / {live.realmCount}</span></> : '…'}</span>
            <span className="cm-fig__k">Realms answering</span>
            <p className="cm-fig__s">{net === DRILL_NET ? 'coalqrc, coalmine3, coaldrill3, coalcanary3 and coaltipjar under one namespace' : 'coalqrc, coalmine3, coalcanary3 and coaltipjar under one namespace. coaldrill3 is Onyx testnet only'}</p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-fig" delay={0.12}>
            {qrc ? <Tag kind="LIVE" /> : <Tag kind={q?.state === 'not-deployed' ? 'PENDING' : 'WAIT'}>{q?.state === 'not-deployed' ? 'Not deployed' : 'Checking'}</Tag>}
            <span className={`cm-fig__n ${qrc ? '' : 'cm-fig__n--word'}`}>{qrc?.sealed !== undefined ? <Count to={qrc.sealed} /> : q?.state === 'not-deployed' ? 'Opens on deploy' : '…'}</span>
            <span className="cm-fig__k">Accounts sealed in coalqrc</span>
            <p className="cm-fig__s">{drillOk?.thieves !== undefined ? `${drillOk.thieves} refusals in the coalmine3 Hall of Thieves` : 'provisional and final seals, read from the registry'}</p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-fig" delay={0.18}>
            <Tag kind={settle !== undefined ? 'LIVE' : 'RECORDED'} title={settle !== undefined ? undefined : 'SPEC.md, vault constants'} />
            <span className="cm-fig__n"><Count to={settle ?? SPEC_SETTLE[net]} /></span>
            <span className="cm-fig__k">Blocks before a withdrawal settles</span>
            <p className="cm-fig__s">a seal inside this window voids the thief's pending withdrawal</p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* 3. Steal, refuse, rescue */
const MOVES = [
  { k: 'steal', n: '1', h: 'Steal', p: 'Someone holding the account key asks the vault to pay them, signing as the account itself.', call: 'Request(to, amount) from the sealed account' },
  { k: 'refuse', n: '2', h: 'Refuse', p: 'The vault sees a seal in coalqrc, writes the caller into the Hall of Thieves, and moves nothing.', call: 'Hall of Thieves: caller, block, verdict' },
  { k: 'rescue', n: '3', h: 'Rescue', p: 'The seed holder commits, then seals the account in coalqrc with the account xpub, and spends with a one-time Lamport key.', call: 'Commit → Seal → SpendLamport' },
];

export function Mechanism() {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 85%', 'end 55%'] });
  const draw = useTransform(scrollYProgress, [0, 1], still ? [1, 1] : [0, 1]);
  return (
    <section className="cm-sec" id="how" aria-labelledby="how-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="how-h" className="cm-display cm-h2" text="Steal. Refuse. Rescue." />
          <p className="cm-lead">The key is only a name. Ownership is proven by what the seed holder alone can show.</p>
        </div>
        <div className="cm-mech" ref={ref}>
          <div className="cm-mech__path" aria-hidden>
            <svg viewBox="0 0 1000 40" preserveAspectRatio="none">
              <path className="cm-mech__base" d="M30 20 H970" />
              <motion.path className="cm-mech__ink" d="M30 20 H970" style={{ pathLength: draw }} />
            </svg>
          </div>
          {MOVES.map((m, i) => (
            <Reveal key={m.k} className={`cm-mech__step cm-mech__step--${m.k}`} delay={i * 0.1}>
              <span className="cm-mech__dot" aria-hidden>{m.n}</span>
              <h3 className="cm-display cm-h3">{m.h}</h3>
              <p>{m.p}</p>
              <code className="cm-call">{m.call}</code>
            </Reveal>
          ))}
        </div>
        <Reveal className="cm-mech__fig"><VaultFig n={1} /></Reveal>
      </div>
    </section>
  );
}

/* 4. Same key, two outcomes */
export function TwoOutcomes() {
  const still = useReducedMotion();
  const bytes = TV1.masterPrivHex.match(/../g)!;
  return (
    <section className="cm-sec cm-sec--grid" aria-labelledby="two-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="two-h" className="cm-display cm-h2" text="Same key. Two outcomes." />
          <p className="cm-lead">In a wallet the key is the coins. In the vault the key is refused, and 64 one-time hash keys stay untouched.</p>
        </div>
        <div className="cm-two">
          <Reveal className="cm-card cm-card__pad cm-out">
            <div className="cm-out__top"><h3 className="cm-display cm-h3">A normal wallet</h3><Tag kind="ILLUSTRATION" /></div>
            <div className="cm-out__art" aria-hidden>
              <div className="cm-scatter">
                {bytes.map((b, i) => (
                  <motion.span key={i} initial={false}
                    whileInView={still ? undefined : { y: [0, (i % 7) * 14 - 30, 140 + (i % 5) * 20], x: [0, ((i * 37) % 60) - 30], rotate: [0, ((i * 53) % 90) - 45], opacity: [1, 1, 0] }}
                    viewport={{ once: true, amount: 0.6 }} transition={{ duration: 1.6, delay: 0.4 + (i % 8) * 0.05, ease: [0.65, 0, 0.35, 1] }}>{b}</motion.span>
                ))}
              </div>
              <span className="cm-stamp cm-stamp--thief cm-out__stamp">Drained in one block</span>
            </div>
            <p>Publish the key and a stranger signs a transfer. Nothing else is checked.</p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-out" delay={0.08}>
            <div className="cm-out__top"><h3 className="cm-display cm-h3">The Coalmine vault</h3><Tag kind="ILLUSTRATION" /></div>
            <div className="cm-out__art cm-out__art--dark" aria-hidden>
              <div className="cm-leaves">{Array.from({ length: 64 }, (_, i) => <i key={i} />)}</div>
              <span className="cm-stamp cm-stamp--held cm-out__stamp">Refused. Coins held.</span>
            </div>
            <p>The same signature is checked, recorded, and declined. Coins leave only through a one-time Lamport key bound by the owner.</p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* 5. Hall of Thieves */
export function ThievesRows({ rows }: { rows: Thief[] }) {
  return (
    <div className="cm-scroll-x">
      <table className="cm-table">
        <thead><tr><th>Block</th><th>Kind</th><th>Caller</th><th>Amount</th><th>Verdict</th></tr></thead>
        <tbody>
          {rows.map((t, i) => (
            <tr key={`${t.seq ?? i}-${t.caller}`}>
              <td className="cm-mono">{t.height?.toLocaleString('en-US') ?? 'Not shown'}</td>
              <td>{t.source === 'request' ? 'Request' : 'Attempt'}</td>
              <td className="cm-mono">{shorten(t.caller, 10, 6)}</td>
              <td className="cm-mono">{t.amountUgnot !== undefined ? `${ugnotToGnot(t.amountUgnot)} GNOT` : 'Not shown'}</td>
              <td><span className="cm-verdict cm-verdict--held">{t.source === 'request' ? t.reason : t.kind === 'valid-key-refused' ? 'Real key, refused' : t.kind === 'bad-signature' ? 'Bad signature, refused' : t.reason}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Thieves({ live }: { live: Live }) {
  const { net } = useNet();
  const q = live.thieves;
  const rows = q.data?.state === 'ok' ? [...q.data.data].reverse().slice(0, 8) : [];
  return (
    <section className="cm-sec cm-sec--dark cm-sec--coal" id="thieves" data-dark aria-labelledby="thieves-h">
      <Backdrop kind="topo" className="cm-sec__fx" props={{ color: HEX.canary, opacity: 0.32, lineCount: 22, speed: 0.35, intro: false, glow: 0.2, brightness: 0.9 }} />
      <div className="cm-wrap cm-hall">
        <div className="cm-hall__copy">
          <Rise as="h2" id="thieves-h" className="cm-display cm-h2" text="The Hall of Thieves." />
          <p className="cm-lead">Every refused move is written here with the caller and the block: a Request from a sealed account, and a signature made with a published key.</p>
          <div><Link className="cm-btn cm-btn--primary" to="/practice"><span>Run it yourself, no wallet</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link></div>
        </div>
        <div className="cm-ledger">
          <div className="cm-ledger__bar"><span>Latest entries, coalmine3</span>{q.data?.state === 'ok' ? <Tag kind="LIVE" /> : <Tag kind="WAIT">{q.isError ? 'Retrying' : q.data ? 'Not deployed' : 'Checking'}</Tag>}</div>
          {q.isLoading && <div className="cm-ledger__empty"><Skeleton h={18} /><Skeleton h={18} w="70%" /></div>}
          {q.isError && <div className="cm-ledger__empty"><b>The RPC did not answer.</b><span>{NETWORKS[net].rpc} is retried every 15 seconds.</span></div>}
          {q.data?.state === 'not-deployed' && <div className="cm-ledger__empty"><b>coalmine3 is not on {NETWORKS[net].label} yet.</b><span>The first attempt after it deploys gets the first line. Nothing is shown in its place.</span></div>}
          {q.data?.state === 'ok' && rows.length === 0 && <div className="cm-ledger__empty"><b>No attempts yet.</b><span>The first thief gets the first line.</span></div>}
          {rows.length > 0 && <ThievesRows rows={rows} />}
        </div>
      </div>
    </section>
  );
}

/* 6. Canary */
export function Canary({ live }: { live: Live }) {
  const { net } = useNet();
  const c = live.canary.data;
  const v = c?.state === 'ok' ? c.data : null;
  return (
    <section className="cm-sec" id="canary" aria-labelledby="canary-h">
      <div className="cm-wrap">
        <div className="cm-sec__head cm-sec__head--split cm-canary__head">
          <div className="cm-canary__copy">
            <Rise as="h2" id="canary-h" className="cm-display cm-h2" text="If the curve breaks, the canary goes first." />
            <p className="cm-lead">An account nobody holds a key for, with a bounty anyone can add to. Whoever signs for it takes the bounty and trips the production vault, so a break is public on the same block.</p>
          </div>
          <div className="cm-canary__photo" aria-hidden>
            <OptionalArt src="/art/canary-cage.webp" width={487} height={720} />
          </div>
        </div>
        <div className="cm-canary">
          <Reveal className="cm-canary__fig">
            <CanaryFig n={2} tag={<Tag kind="ILLUSTRATION" />}
              status={v ? (v.demonstrated ? `Signed for at block ${v.tripHeight}` : 'Never signed for, read from chain') : 'Nobody holds this key'} />
          </Reveal>
          <Reveal className="cm-card cm-card__pad" delay={0.08}>
            <div className="cm-out__top" style={{ marginBottom: 18 }}><h3 className="cm-display cm-h3">The canary realm</h3>{v ? <Tag kind="LIVE" /> : <Tag kind="WAIT">{c?.state === 'not-deployed' ? 'Not deployed' : 'Checking'}</Tag>}</div>
            {v ? (
              <dl className="cm-kv">
                <dt>Bounty in escrow</dt><dd><b>{v.escrowUgnot !== undefined ? `${ugnotToGnot(v.escrowUgnot)} GNOT` : 'Not shown'}</b></dd>
                <dt>Funders</dt><dd>{v.funders ?? 'Not shown'}</dd>
                <dt>Status</dt><dd>{v.demonstrated ? <span className="cm-verdict cm-verdict--thief">Signed for at block {v.tripHeight}</span> : <span className="cm-verdict cm-verdict--held">Never signed for</span>}</dd>
                <dt>Account</dt><dd className="cm-mono">{v.address ? shorten(v.address, 12, 8) : 'Not shown'}</dd>
              </dl>
            ) : (
              <p className="cm-muted" style={{ margin: 0 }}>{c?.state === 'not-deployed' ? `The canary realm is not on ${NETWORKS[net].label} yet. Its escrow and status show here, read from chain, once it is.` : 'Reading the canary realm'}</p>
            )}
            <p style={{ marginTop: 18 }}><a className="cm-btn cm-btn--sm" href={realmSourceUrl(net, 'canary')} target="_blank" rel="noreferrer noopener">Read the canary source</a></p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* 7. Proof */
export function checkWord(c: Check) { return c.status === 'pass' ? 'Pass' : c.status === 'fail' ? 'Fail' : 'Waiting'; }

export function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul className="cm-checks">
      {checks.map((c) => (
        <li key={c.id}>
          <SvgCheck on size={24} pending={c.status === 'pending'} bad={c.status === 'fail'} />
          <b>{checkWord(c)}: {c.label}</b>
          <span>{c.detail}</span>
        </li>
      ))}
    </ul>
  );
}

export function LiveReceipt() {
  const { net } = useNet();
  const q = useChecks(net);
  const pass = q.data?.filter((c) => c.status === 'pass').length ?? 0;
  return (
    <div className="cm-receipt" role="region" aria-label="Checks run in your browser">
      <Printer ready={!!q.data || q.isError} status="Running the checks in your browser" done={q.data ? `${pass} of ${q.data.length} pass, just now` : 'The RPC did not answer'}>
        <div className="cm-receipt__bar"><b>Checks, {NETWORKS[net].label}</b>{q.data ? <Tag kind="LIVE">{pass} of {q.data.length} pass</Tag> : <Tag kind="WAIT">Retrying</Tag>}</div>
        {q.isError && <p style={{ margin: 0 }}>The checks could not reach the RPC. They run again every minute.</p>}
        {q.data && <CheckList checks={q.data} />}
        <p className="cm-receipt__foot">Waiting means a realm is not deployed yet. It is never counted as a pass.</p>
      </Printer>
    </div>
  );
}

const STOPS: [string, string][] = [
  ['Read the realm yourself', 'One gnokey or curl command returns the coalmine3 Hall of Thieves and the coalqrc seal list straight from the RPC.'],
  ['Check the key is the account', 'The page derives the address from the published key and compares it with the one the realm names.'],
  ['Sign with it and watch it fail', 'Sign a withdrawal in your browser, submit it, and find the attempt in the Hall of Thieves.'],
];

export function Proof() {
  return (
    <section className="cm-sec cm-sec--grid" id="proof" aria-labelledby="proof-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="proof-h" className="cm-display cm-h2" text="Check it without trusting us." />
          <p className="cm-lead">Three stops, each one a command or a click you run yourself.</p>
        </div>
        <div className="cm-proof">
          <Reveal className="cm-card cm-card__pad">
            <ol className="cm-stops">
              {STOPS.map(([h, p], i) => (
                <li key={h}><span className="cm-mech__dot" style={{ width: 36, height: 36, fontSize: 17, borderWidth: 2 }} aria-hidden>{i + 1}</span><h3>{h}</h3><p>{p}</p></li>
              ))}
            </ol>
            <p style={{ margin: '22px 0 0' }}><Link className="cm-btn cm-btn--sm" to="/judges"><span>Open the judge page</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link></p>
          </Reveal>
          <Reveal delay={0.08}><LiveReceipt /></Reveal>
        </div>
      </div>
    </section>
  );
}

/* 8. FAQ */
const FAQ: [string, string][] = [
  ['What does a seal do, exactly?', 'It records in coalqrc that the account was bound to its seed: the account xpub that derives the address, plus two roots (SHA-256 and Keccak-256) over 64 Lamport keys. Every vault that asks coalqrc then refuses curve-key withdrawals for that account and pays out only on a one-time Lamport signature.'],
  ['Why can a thief with my key not seal first?', 'Seal needs the account xpub with its chain code, which a signing key alone cannot produce, and a commit made at least 5 blocks earlier. If two people commit, the earliest valid commit wins. Escalate, with the hardened m/44\'/118\' ancestor, can replace an xpub seal only while that seal is provisional. This holds while no other account of the same seed is sealed or leaked: see the limits above.'],
  ['What does Escalate cost me?', 'It reveals the m/44\'/118\' private extended key on chain. Anyone can then derive every Cosmos-family account of that seed, so after an Escalate you move everything to a new seed. Seal first whenever you can.'],
  ['Which coins does Coalmine guard?', "Coins deposited into coalmine3 (or held by any realm that asks coalqrc, like coaltipjar), on accounts derived at 44'/118'/a'/0/i. Coins in an ordinary wallet follow ordinary wallet rules."],
  ['What if the 24 words are lost?', 'Then nobody can seal or rescue the account. Coalmine never sees a seed, and the site never asks for one: the rescue tool runs on your own machine and prints only public data.'],
  ['What would break this?', 'A leaked seed phrase: the seed is the root of authority, so Coalmine cannot tell you from someone who has it. Also a flaw in the pure-Gno secp256k1, BIP-32 or Lamport code, or a break of both SHA-256 and Keccak-256. The canary realm turns a curve break into a public event: the first valid signature for its account trips the production vault.'],
];

export function Faq() {
  return (
    <section className="cm-sec" id="faq" aria-labelledby="faq-h">
      <div className="cm-wrap">
        <div className="cm-sec__head"><Rise as="h2" id="faq-h" className="cm-display cm-h2" text="Fair questions." /></div>
        <div className="cm-faq">
          {FAQ.map(([q, a]) => (
            <details key={q}><summary>{q}<Plus size={22} aria-hidden /></summary><div>{a}</div></details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* 9. Footer */
export function Footer() {
  const { net } = useNet();
  return (
    <footer className="cm-foot cm-sec--coal" data-dark>
      <div className="cm-wrap">
        <div className="cm-foot__close">
          <h2 className="cm-display cm-h2" style={{ fontSize: 'clamp(2.1rem, 4.2vw, 3.6rem)', margin: 0 }}>Seal it before you need it.</h2>
          <div className="cm-hero__doors">
            <Link className="cm-btn cm-btn--primary" to="/app/seal/commit"><span>Seal an account</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link>
            <Link className="cm-btn" to="/practice">Try it now, no wallet</Link>
            <Link className="cm-btn" to="/app">Open the app</Link>
          </div>
        </div>
        <div className="cm-foot__grid">
          <div>
            <Link to="/" style={{ textDecoration: 'none' }} aria-label="Coalmine, home"><Brand dark /></Link>
            <p className="cm-foot__scope">Coins held in coalmine3 and in any realm that asks coalqrc, on accounts at 44'/118'/a'/0/i. Deployer namespace <span className="cm-mono cm-break">{NAMESPACE}</span>.</p>
          </div>
          <div>
            <h2>Use it</h2>
            <ul>
              <li><Link to="/try">Try to steal it</Link></li>
              <li><Link to="/app/seal/commit">Seal an account</Link></li>
              <li><Link to="/app/rescue/start">Rescue a leaked account</Link></li>
              <li><Link to="/app/tipjar">Tip jar</Link></li>
              <li><Link to="/judges">For judges</Link></li>
            </ul>
          </div>
          <div>
            <h2>Read the source</h2>
            <ul>
              <li><a href={realmSourceUrl(net, 'qrc')} target="_blank" rel="noreferrer noopener">coalqrc (the registry)</a></li>
              <li><a href={realmSourceUrl(net, 'vault')} target="_blank" rel="noreferrer noopener">coalmine3 (vault)</a></li>
              <li><a href={realmSourceUrl(net, 'drillvault')} target="_blank" rel="noreferrer noopener">coaldrill3 (drill, Onyx testnet)</a></li>
              <li><a href={realmSourceUrl(net, 'canary')} target="_blank" rel="noreferrer noopener">coalcanary3</a></li>
              <li><a href={realmSourceUrl(net, 'tipjar')} target="_blank" rel="noreferrer noopener">coaltipjar (second consumer)</a></li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
