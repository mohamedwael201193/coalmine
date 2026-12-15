import { Backdrop } from '../ui/fx/Backdrop';
import { HEX } from '../ui/fx/palette';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { useEffect } from 'react';
import { Nav } from '../ui/Nav';
import { Footer, LiveReceipt } from '../ui/landing/Sections';
import { Code, NetSwitch, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { readCommands } from '../chain/checks';
import { NETWORKS, NAMESPACE, REALM_KEYS, realmPath, realmSourceUrl, realmUrl, txUrl } from '../chain/networks';
import { useOverview } from '../chain/queries';
import { PROOFS } from '../data/proofs';
import { shorten } from '../lib/format';

const BOUNDS: [string, string, string][] = [
  ['Lamport verify gas', '6.0M with a SHA-256 root, 7.4M with a Keccak-256 root', 'DESIGN_COALMINE_V7.md, probe3'],
  ['Lamport spend transaction', 'About 16.6 KB', 'DESIGN_COALMINE_V7.md'],
  ['HMAC-SHA512 on chain', '12.1M gas', 'DESIGN_COALMINE_V7.md, probe8'],
  ['xpub claim, full on-chain path', '757M to 815M gas', 'DESIGN_COALMINE_V7.md, probe8'],
  ['Settle delay W', '30 blocks on testnet, 1200 on mainnet', 'SPEC.md'],
  ['Commit age N, dispute window D2, pending cap', '5 blocks, 20 blocks, 8 per account', 'SPEC.md'],
];

const TABS = [
  { id: 'commands', label: 'Commands' },
  { id: 'realms', label: 'Realms' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'bounds', label: 'Measured bounds' },
] as const;

const STOPS: [string, string, string, string][] = [
  ['Read the realm yourself', 'One command returns the drill vault render straight from the node.', 'Commands', '#commands'],
  ['Match the key to the account', 'Derive the address from the published key and compare it with the one the realm names.', 'Try it', '/try#account'],
  ['Sign with it and watch it fail', 'Sign a withdrawal, send it, and find the attempt in the Hall of Thieves.', 'Try it', '/try#sign'],
];

function RealmRow({ k }: { k: (typeof REALM_KEYS)[number] }) {
  const { net } = useNet();
  const q = useOverview(net, k);
  const state = q.isLoading ? <Tag kind="WAIT">Checking</Tag> : q.data?.state === 'ok' ? <Tag kind="LIVE">Answering</Tag> : q.data?.state === 'not-deployed' ? <Tag kind="WAIT">Not deployed</Tag> : <Tag kind="WAIT">No answer</Tag>;
  return (
    <tr>
      <th scope="row">{k}</th>
      <td className="cm-mono" style={{ fontSize: 14 }}>{shorten(realmPath(k), 22, 14)}</td>
      <td>{state}</td>
      <td><span className="cm-row" style={{ gap: 14 }}><a href={realmSourceUrl(net, k)} target="_blank" rel="noreferrer noopener">Source</a><a href={realmUrl(net, k)} target="_blank" rel="noreferrer noopener">Render</a></span></td>
    </tr>
  );
}

export default function Judges() {
  const { net, setNet } = useNet();
  const { hash } = useLocation();
  const navi = useNavigate();
  const tab = TABS.find((t) => t.id === hash.slice(1))?.id ?? 'commands';
  const cmd = readCommands(net);
  useEffect(() => { document.title = 'For judges | Coalmine'; }, []);
  const proofs = PROOFS.filter((p) => p.net === net);
  return (
    <>
      <Nav />
      <main>
        <section className="cm-sec cm-sec--dark cm-sec--coal" data-dark style={{ paddingTop: 'calc(var(--cm-nav-h) + 56px)', paddingBottom: 72 }} aria-labelledby="j-h">
          <Backdrop kind="dots" className="cm-sec__fx" props={{ baseColor: HEX.coalLine, activeColor: HEX.canary, gap: 30, dotSize: 3, proximity: 140, opacity: 0.8, intro: false }} />
          <div className="cm-wrap cm-proof" style={{ alignItems: 'center' }}>
            <div style={{ display: 'grid', gap: 18 }}>
              <h1 id="j-h" className="cm-display cm-h1" style={{ fontSize: 'clamp(2.5rem, 5vw, 4.4rem)' }}>Verify it yourself.</h1>
              <p className="cm-lead">Every claim on this site has a check that runs in your browser, a command, a source file, or a transaction to open.</p>
              <div className="cm-row"><NetSwitch net={net} setNet={setNet} /><span className="cm-muted">Reading {NETWORKS[net].label}</span></div>
            </div>
            <LiveReceipt />
          </div>
        </section>

        <section className="cm-sec cm-sec--grid" style={{ paddingTop: 56 }} aria-label="Evidence">
          <div className="cm-wrap" style={{ display: 'grid', gap: 28 }}>
            <ol className="cm-grid cm-grid--2" style={{ listStyle: 'none', padding: 0, margin: 0, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 18rem), 1fr))' }}>
              {STOPS.map(([h, p, l, to], i) => (
                <li key={h} className="cm-card cm-card__pad" style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
                  <span className="cm-mech__dot" style={{ width: 36, height: 36, fontSize: 17, borderWidth: 2 }} aria-hidden>{i + 1}</span>
                  <h2 style={{ margin: 0, font: '650 19px/1.3 var(--cm-body)' }}>{h}</h2>
                  <p className="cm-muted" style={{ margin: 0 }}>{p}</p>
                  {to.startsWith('#')
                    ? <a className="cm-btn cm-btn--sm" style={{ justifySelf: 'start', marginTop: 6 }} href={to} onClick={(e) => { e.preventDefault(); navi(`/judges${to}`, { replace: true }); document.getElementById('j-tabs')?.scrollIntoView({ behavior: 'smooth' }); }}>{l}</a>
                    : <Link className="cm-btn cm-btn--sm" style={{ justifySelf: 'start', marginTop: 6 }} to={to}>{l}<ArrowRight size={18} aria-hidden className="cm-go" /></Link>}
                </li>
              ))}
            </ol>

            <div id="j-tabs" style={{ scrollMarginTop: 100 }}>
              <nav className="cm-subtabs" aria-label="Evidence">
                {TABS.map((t) => <Link key={t.id} to={`/judges#${t.id}`} replace aria-current={t.id === tab ? 'page' : undefined}>{t.label}</Link>)}
              </nav>

              {tab === 'commands' && (
                <section className="cm-card cm-card__pad" style={{ display: 'grid', gap: 22 }} aria-label="Commands">
                  {([['Read the drill vault from the node with gnokey', cmd.gnokey], ['The same read with curl', cmd.curl], ['Run the realm and package tests from the repository root', cmd.test]] as const).map(([l, c]) => (
                    <div key={l} style={{ display: 'grid', gap: 8 }}><h3 style={{ margin: 0, font: '600 16px var(--cm-body)' }}>{l}</h3><Code text={c} /></div>
                  ))}
                </section>
              )}

              {tab === 'realms' && (
                <section className="cm-card" aria-label="Realms">
                  <div className="cm-scroll-x"><table className="cm-table">
                    <thead><tr><th scope="col">Realm</th><th scope="col">Path</th><th scope="col">On {NETWORKS[net].label}</th><th scope="col">Open</th></tr></thead>
                    <tbody>{REALM_KEYS.map((k) => <RealmRow key={k} k={k} />)}</tbody>
                  </table></div>
                  <div className="cm-card__foot"><span className="cm-muted">Deployer namespace</span><span className="cm-mono cm-break" style={{ fontSize: 14 }}>{NAMESPACE}</span></div>
                </section>
              )}

              {tab === 'transactions' && (proofs.length === 0
                ? (
                  <div className="cm-card cm-empty">
                    <h3 className="cm-display cm-h3">No transactions listed for {NETWORKS[net].label} yet.</h3>
                    <p>A hash goes on this list after the team opens it on the explorer. Live attempts land in the Hall of Thieves as they happen.</p>
                    <Link className="cm-btn cm-btn--sm" to="/app/activity/thieves?vault=drill">Open the Hall of Thieves</Link>
                  </div>
                )
                : (
                  <section className="cm-card" aria-label="Transactions"><div className="cm-card__h"><h2>Recorded transactions</h2><Tag kind="RECORDED" /></div><div className="cm-scroll-x"><table className="cm-table">
                    <thead><tr><th scope="col">What</th><th scope="col">Transaction</th><th scope="col">Note</th></tr></thead>
                    <tbody>{proofs.map((p) => (<tr key={p.hash}><td>{p.kind}</td><td className="cm-mono"><a href={txUrl(p.net, p.hash)} target="_blank" rel="noreferrer noopener">{shorten(p.hash, 10, 8)}<ExternalLink size={14} aria-hidden style={{ display: 'inline', marginLeft: 6 }} /></a></td><td>{p.note ?? ''}</td></tr>))}</tbody>
                  </table></div></section>
                ))}

              {tab === 'bounds' && (
                <section className="cm-card" aria-label="Measured bounds">
                  <div className="cm-card__h"><h2>Recorded measurements and constants</h2><Tag kind="RECORDED" /></div>
                  <div className="cm-scroll-x"><table className="cm-table">
                    <thead><tr><th scope="col">Quantity</th><th scope="col">Value</th><th scope="col">Where it comes from</th></tr></thead>
                    <tbody>{BOUNDS.map(([a, b, c]) => (<tr key={a}><th scope="row" style={{ fontWeight: 500 }}>{a}</th><td className="cm-num">{b}</td><td className="cm-muted">{c}</td></tr>))}</tbody>
                  </table></div>
                  <div className="cm-card__foot"><span className="cm-muted">These come from the design documents in the repository. The live checks above are the ones this page runs.</span></div>
                </section>
              )}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
