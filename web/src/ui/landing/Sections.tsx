import { Printer } from '../theatre/ActionTheatre';
import { ArrowRight, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useChecks, type Check } from '../../chain/checks';
import { NAMESPACE, NETWORKS, CHAIN_PARAMS, realmSourceUrl } from '../../chain/networks';
import { ugnotToGnot, shorten } from '../../lib/format';
import { Brand } from '../Brand';
import { Count, Reveal, Rise, Skeleton, SvgCheck, Tag } from '../bits';
import { useNet } from '../NetContext';
import type { useLive } from './useLive';
import { Backdrop, OptionalArt } from '../fx/Backdrop';
import { HEX } from '../fx/palette';
import { CanaryFig } from '../figures/CanaryFig';
import { ThievesTable, type RecordedVoid } from '../../app/pages/Activity';
import { PROOF_ACCOUNT, PROOF_OUTFLOW_URL, PROOF_THIEF_DEST } from './mainnetProof';

const MAINNET_VOID: RecordedVoid[] = [{ block: '2,321,942', caller: PROOF_ACCOUNT, to: PROOF_THIEF_DEST, amount: '1.5 GNOT', verdict: 'Thief sealed first; voided at block 2,321,953, 0 paid', href: PROOF_OUTFLOW_URL }];

type Live = ReturnType<typeof useLive>;

/* Right now on chain */
export function Now({ live }: { live: Live }) {
  const { net } = useNet();
  const so = live.seal.data?.state === 'ok' ? live.seal.data.data : null;
  const vo = live.vault.data?.state === 'ok' ? live.vault.data.data : null;
  const label = net === 'testnet' ? 'Testnet' : 'Mainnet';
  const K = so?.K ?? CHAIN_PARAMS[net].K;
  return (
    <section className="cm-sec cm-sec--grid" aria-labelledby="now-h">
      <div className="cm-wrap">
        <div className="cm-sec__head cm-sec__head--split">
          <Rise as="h2" id="now-h" className="cm-display cm-h2" text={`Right now on ${label}.`} />
          <p className="cm-lead">Every figure here is read from the chain in your browser, or marked as recorded with its date.</p>
        </div>
        <div className="cm-figs">
          <Reveal className="cm-card cm-card__pad cm-fig">
            {live.height ? <Tag kind="LIVE" /> : <Tag kind="WAIT">Syncing…</Tag>}
            <span className={`cm-fig__n cm-num ${live.height ? '' : 'cm-fig__n--word'}`}>{live.height ? live.height.toLocaleString('en-US') : 'Syncing…'}</span>
            <span className="cm-fig__k">Latest block</span>
            <p className="cm-fig__s">{live.height ? `${live.chainId}, polled every 15 s` : `Reading ${NETWORKS[net].label} now`}</p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-fig" delay={0.06}>
            <Tag kind={live.realmsKnown ? 'LIVE' : 'WAIT'}>{live.realmsKnown ? 'Live' : 'Checking'}</Tag>
            <span className="cm-fig__n">{live.realmsKnown ? <>{live.deployed}<span className="cm-muted"> / {live.realmCount}</span></> : '\u2026'}</span>
            <span className="cm-fig__k">Realms answering</span>
            <p className="cm-fig__s">coalseal, coalvault, coaltips, coalcanary3 and coalkeys under one namespace</p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-fig" delay={0.12}>
            {so ? <Tag kind="LIVE" /> : <Tag kind={live.seal.data?.state === 'not-deployed' ? 'PENDING' : 'WAIT'}>{live.seal.data?.state === 'not-deployed' ? 'Not deployed yet' : 'Checking'}</Tag>}
            <span className={`cm-fig__n ${so ? '' : 'cm-fig__n--word'}`}>{so?.sealed !== undefined ? <Count to={so.sealed} /> : live.seal.data?.state === 'not-deployed' ? 'Opens on deploy' : '\u2026'}</span>
            <span className="cm-fig__k">{net === 'mainnet' ? 'Test accounts sealed on Mainnet' : 'Accounts sealed'}</span>
            <p className="cm-fig__s">{vo?.thieves !== undefined ? `${vo.thieves} refused withdrawals in the Hall of Thieves` : 'read from the registry'}</p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-fig" delay={0.18}>
            <Tag kind={so?.K !== undefined ? 'LIVE' : 'RECORDED'} title={so?.K !== undefined ? undefined : 'gno/BUILD_V4.md'} />
            <span className="cm-fig__n"><Count to={K} /></span>
            <span className="cm-fig__k">Blocks until a key seal is final</span>
            <p className="cm-fig__s">until then your seed phrase can still overturn a thief's seal</p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* Hall of Thieves */
export function Thieves({ live }: { live: Live }) {
  const { net } = useNet();
  const q = live.thieves;
  const rows = q.data?.state === 'ok' ? q.data.data.slice(0, 8) : [];
  return (
    <section className="cm-sec cm-sec--dark cm-sec--coal" id="thieves" data-dark aria-labelledby="thieves-h">
      <Backdrop kind="topo" className="cm-sec__fx" props={{ color: HEX.canary, opacity: 0.32, lineCount: 22, speed: 0.35, intro: false, glow: 0.2, brightness: 0.9 }} />
      <div className="cm-wrap cm-hall">
        <div className="cm-hall__copy">
          <Rise as="h2" id="thieves-h" className="cm-display cm-h2" text="The Hall of Thieves." />
          <p className="cm-lead">Every refused withdrawal is written here with the caller and the block: a signature from the account's normal key, sent to a vault that checks a seal.</p>
          <div><Link className="cm-btn cm-btn--primary" to="/practice"><span>Run it yourself, no wallet</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link></div>
        </div>
        <div className="cm-ledger">
          <div className="cm-ledger__bar"><span>Latest entries, coalvault</span>{q.data?.state === 'ok' ? <Tag kind="LIVE" /> : <Tag kind="WAIT">{q.isError ? 'Retrying' : q.data ? 'Not deployed yet' : 'Checking'}</Tag>}</div>
          {q.isLoading && <div className="cm-ledger__empty"><Skeleton h={18} /><Skeleton h={18} w="70%" /></div>}
          {q.isError && <div className="cm-ledger__empty"><b>The RPC did not answer.</b><span>{NETWORKS[net].rpc} is retried every 15 seconds.</span></div>}
          {q.data?.state === 'not-deployed' && <div className="cm-ledger__empty"><b>coalvault is not on {NETWORKS[net].label} yet.</b><span>The first refused thief gets the first line. This fills in by itself when the vault is deployed. Nothing is shown in its place.</span></div>}
          {q.data?.state === 'ok' && rows.length === 0 && net !== 'mainnet' && <div className="cm-ledger__empty"><b>No thieves yet.</b><span>The first one gets the first line.</span></div>}
          {(rows.length > 0 || net === 'mainnet') && <ThievesTable rows={rows} recorded={net === 'mainnet' ? MAINNET_VOID : undefined} />}
          {net === 'mainnet' && <p className="cm-ledger__note"><b>Refused</b>: the account was sealed, so the vault said no. <b>Voided</b>: the thief sealed first and asked; the owner's seed proof then threw that seal out, and the request closed with 0 paid.</p>}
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
            <p className="cm-lead">An account nobody holds a key for. Anyone can add a bounty to it, and the amount below is read from the chain right now. If someone ever signs for it, they take what is there and the production vault trips, so a break is public on the same block.</p>
          </div>
          <div className="cm-canary__photo" aria-hidden>
            <OptionalArt src="/art/canary-cage.webp" width={487} height={720} />
          </div>
        </div>
        <div className="cm-canary">
          <Reveal className="cm-canary__fig">
            <CanaryFig n={2} tag={<Tag kind="ILLUSTRATION" />}
              status={v ? (v.demonstrated ? `Signed for at block ${v.tripHeight?.toLocaleString('en-US') ?? 'not shown'}` : 'Never signed for, read from chain') : 'Nobody holds this key'} />
          </Reveal>
          <Reveal className="cm-card cm-card__pad" delay={0.08}>
            <div className="cm-out__top" style={{ marginBottom: 18 }}><h3 className="cm-display cm-h3">The canary realm</h3>{v ? <Tag kind="LIVE" /> : <Tag kind="WAIT">{c?.state === 'not-deployed' ? 'Not deployed' : 'Checking'}</Tag>}</div>
            {v ? (
              <dl className="cm-kv">
                <dt>Bounty in escrow</dt><dd><b>{v.escrowUgnot !== undefined ? `${ugnotToGnot(v.escrowUgnot)} GNOT` : 'Not shown'}</b></dd>
                <dt>Funders</dt><dd>{v.funders ?? 'Not shown'}</dd>
                <dt>Status</dt><dd>{v.demonstrated ? <span className="cm-verdict cm-verdict--thief">Signed for at block {v.tripHeight?.toLocaleString('en-US') ?? 'not shown'}</span> : <span className="cm-verdict cm-verdict--held">Never signed for</span>}</dd>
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
  ['Read the realm yourself', 'One gnokey or curl command returns the coalvault Hall of Thieves and the coalseal seal list straight from the RPC.'],
  ['Check the engine in your browser', 'The page rebuilds the one-time keys of a public test phrase and compares them with the roots the Go tool recorded.'],
  ['Watch a theft get refused', 'The practice run makes a throwaway account, seals it, and sends the thief request on the testnet. No wallet needed.'],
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

const FAQ: [string, string][] = [
  ['What does a seal do, exactly?', 'It records in coalseal that your account is bound to two Merkle roots (SHA-256 and Keccak-256) over 64 one-time keys made from 24 recovery words. A vault that asks coalseal then pays out only for a signature from those keys. It protects coins in such vaults, not coins left in the wallet.'],
  ['Are the 24 words my wallet seed phrase?', 'No. They are new words made in your browser. Your wallet seed phrase is only needed if a thief sealed first. If you lose the 24 words after your seal is final, you lose the sealed coins.'],
  ['What if a thief seals first?', 'A seal with only a key becomes final after the window (about 24 hours on mainnet). Until then a seed proof from your wallet seed phrase replaces it, because a stronger proof always replaces a weaker seal. If the owner never reacts inside the window, the thief keeps the seal. A leaked seed phrase before the seal is final defeats it too.'],
  ['What does Escalate cost me?', "It publishes the m/44'/118' key on chain. Strangers can then seal every other account of that seed, gno.land addresses included, and spend every Cosmos-family account of it. Move those coins out first. It is the last resort."],
  ['Why can a thief not just seal first and win?', 'Because a seal made with the key alone is not final for about 24 hours. In that time a proof from your seed phrase replaces it, and a thief with only the key cannot make that proof.'],
  ['What would break this?', 'A leaked seed phrase: the seed is the root of authority. A flaw in the pure-Gno code, or a break of both SHA-256 and Keccak-256. The canary realm turns a curve break into a public event. The code is not audited.'],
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

export function Footer() {
  const { net } = useNet();
  return (
    <footer className="cm-foot cm-sec--coal" data-dark>
      <div className="cm-wrap">
        <div className="cm-foot__close">
          <h2 className="cm-display cm-h2" style={{ fontSize: 'clamp(2.1rem, 4.2vw, 3.6rem)', margin: 0 }}>Seal it before you need it.</h2>
          <div className="cm-hero__doors">
            <Link className="cm-btn cm-btn--primary" to="/app/seal"><span>Seal an account</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link>
            <Link className="cm-btn" to="/practice">Practice, no wallet</Link>
            <Link className="cm-btn" to="/app">Open the app</Link>
          </div>
        </div>
        <div className="cm-foot__grid">
          <div>
            <Link to="/" style={{ textDecoration: 'none' }} aria-label="Coalmine, home"><Brand dark /></Link>
            <p className="cm-foot__scope">Coins held in coalvault and in any realm that asks coalseal. Not audited. Deployer namespace <span className="cm-mono cm-break">{NAMESPACE}</span>.</p>
          </div>
          <div>
            <h2>Use it</h2>
            <ul>
              <li><Link to="/practice">Practice, no wallet</Link></li>
              <li><Link to="/app/seal">Seal an account</Link></li>
              <li><Link to="/app/rescue">Someone sealed my account</Link></li>
              <li><Link to="/app/tipjar">Tip jar</Link></li>
              <li><Link to="/judges">For judges</Link></li>
            </ul>
          </div>
          <div>
            <h2>Read the source</h2>
            <ul>
              <li><a href="https://github.com/mohamedwael201193/coalmine" target="_blank" rel="noreferrer noopener">Source code (MIT)</a></li>
              <li><a href="https://github.com/mohamedwael201193/coalmine#readme" target="_blank" rel="noreferrer noopener">README</a></li>
              <li><a href="https://github.com/mohamedwael201193/coalmine/blob/main/SECURITY.md" target="_blank" rel="noreferrer noopener">Threat model (SECURITY.md)</a></li>
              <li><a href={realmSourceUrl(net, 'seal')} target="_blank" rel="noreferrer noopener">coalseal (the registry)</a></li>
              <li><a href={realmSourceUrl(net, 'vault')} target="_blank" rel="noreferrer noopener">coalvault (vault)</a></li>
              <li><a href={realmSourceUrl(net, 'tips')} target="_blank" rel="noreferrer noopener">coaltips (smallest consumer)</a></li>
              <li><a href={realmSourceUrl(net, 'canary')} target="_blank" rel="noreferrer noopener">coalcanary3</a></li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
