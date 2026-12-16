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
import { NETWORKS, NAMESPACE, REALM_KEYS, realmPath, realmSourceUrl, realmUrl, txUrl, v3SourceUrl, CHAIN_PARAMS } from '../chain/networks';
import { useSealOverview, useVaultOverview, useCanary, useRealmPing } from '../chain/queries';
import { IMPORT_SNIPPET } from '../ui/landing/Story';
import { PROOFS } from '../data/proofs';
import { shorten } from '../lib/format';

/** [what, v4 gas used on Onyx (gno/V4_LIVE_TEST.md, section S8), v3 measured on Onyx (gno/V3_LIVE_TEST.md)] */
const GAS: [string, string, string][] = [
  ["Seal with the account key (SealWithKey)", "Onyx 10.2M to 18.95M; mainnet 10.1M to 23.2M. Grows with each seal", "v3 had no such call"],
  ["Commit", "7.1M to 8.2M", "6.7M"],
  ["Seed proof (SealWithXpub)", "Onyx 545.1M; mainnet 538M to 568M", "541M to 552M"],
  ["Escalate", "811.7M", "804M"],
  ["Spend / Withdraw (Authorize through coaltips)", "31.1M to 32.8M / 25.9M", "277M to 282M"],
  ["Rotate (renew keys)", "36.5M", "v3 had no such call"],
  ["Register 1 / 64 / 128 new keys (coalkeys)", "29.6M / 222.6M / 418.7M", "v3 had no such call"],
  ["Deposit / Request / Settle / Tip", "7.9M to 9.3M / 12.0M to 12.5M / 12.6M / 8.2M", "8M to 12.5M"],
];

const TABS = [
  { id: 'commands', label: 'Commands' },
  { id: 'realms', label: 'Realms' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'gas', label: 'Gas table' },
  { id: 'import', label: 'Import snippet' },
] as const;

const STOPS: [string, string, string, string][] = [
  ['Watch a theft refused, no wallet', 'The practice run makes a throwaway account, seals it, and sends the thief request on the testnet. Two minutes.', 'Open the practice run', '/practice'],
  ['Check the engine in your browser', 'The checks on this page rebuild the one-time keys of a public test phrase and compare the roots with the Go tool.', 'See the checks', '#commands'],
  ['Read the chain yourself', 'One command returns the Hall of Thieves, another the seal events, straight from the RPC.', 'Commands', '#commands'],
];

function RealmRow({ k }: { k: (typeof REALM_KEYS)[number] }) {
  const { net } = useNet();
  const seal = useSealOverview(net), vault = useVaultOverview(net), canary = useCanary(net), tips = useRealmPing(net, 'tips'), keys = useRealmPing(net, 'keys');
  const q = k === 'seal' ? seal : k === 'vault' ? vault : k === 'canary' ? canary : k === 'tips' ? tips : keys;
  const state = !q ? <Tag kind="WAIT">Not probed here</Tag> : q.isLoading ? <Tag kind="WAIT">Checking</Tag> : q.data?.state === 'ok' ? <Tag kind="LIVE">Answering</Tag> : q.data?.state === 'not-deployed' ? <Tag kind="PENDING">Not deployed yet</Tag> : <Tag kind="WAIT">No answer</Tag>;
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
  const P = CHAIN_PARAMS[net];
  return (
    <>
      <Nav />
      <main>
        <section className="cm-sec cm-sec--dark cm-sec--coal" data-dark style={{ paddingTop: 'calc(var(--cm-nav-h) + 56px)', paddingBottom: 72 }} aria-labelledby="j-h">
          <Backdrop kind="dots" className="cm-sec__fx" props={{ baseColor: HEX.coalLine, activeColor: HEX.canary, gap: 30, dotSize: 3, proximity: 140, opacity: 0.8, intro: false }} />
          <div className="cm-wrap cm-proof" style={{ alignItems: 'center' }}>
            <div style={{ display: 'grid', gap: 18 }}>
              <h1 id="j-h" className="cm-display cm-h1" style={{ fontSize: 'clamp(2.5rem, 5vw, 4.4rem)' }}>Verify it yourself.</h1>
              <p className="cm-lead">Click the practice run first: a real theft refused, with no wallet. Every other claim has a check in your browser, a command, a source file or a transaction to open.</p>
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
                  {([['Read the coalvault Hall of Thieves with gnokey', cmd.gnokey], ['The same read with curl', cmd.curl], ['Read the coalseal events', cmd.seal], ['Run the realm, package and tool tests from the repository root', cmd.test]] as const).map(([l, c]) => (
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
                ? <div className="cm-card cm-empty"><h3 className="cm-display cm-h3">No transactions listed for {NETWORKS[net].label}.</h3><p>A hash goes on this list after the team opens it on the explorer. Live refusals land in the Hall of Thieves as they happen.</p><Link className="cm-btn cm-btn--sm" to="/app/activity/thieves">Open the Hall of Thieves</Link></div>
                : (
                  <section className="cm-card" aria-label="Transactions"><div className="cm-card__h"><h2>Recorded transactions</h2><Tag kind="RECORDED" /></div>
                    <p className="cm-muted" style={{ margin: '0 24px 12px' }}>Each row says which version of the realms it ran against. v3 realms (coalqrc, coalmine3, coaldrill3, coaltipjar) are still readable: <a href={v3SourceUrl(net, 'coalqrc')} target="_blank" rel="noreferrer noopener">coalqrc source</a>.</p>
                    <div className="cm-scroll-x"><table className="cm-table">
                      <thead><tr><th scope="col">Version</th><th scope="col">What</th><th scope="col">Transaction</th><th scope="col">Note</th></tr></thead>
                      <tbody>{proofs.map((p) => (<tr key={p.hash}><td><Tag kind={p.version === 'v4' ? 'LIVE' : 'RECORDED'}>{`${p.version} ${p.net}`}</Tag></td><td>{p.kind}</td><td className="cm-mono"><a href={txUrl(p.net, p.hash)} target="_blank" rel="noreferrer noopener">{shorten(p.hash, 10, 8)}<ExternalLink size={14} aria-hidden style={{ display: 'inline', marginLeft: 6 }} /></a></td><td>{p.note ?? ''}</td></tr>))}</tbody>
                    </table></div></section>
                ))}

              {tab === 'gas' && (
                <section className="cm-card" aria-label="Gas table">
                  <div className="cm-card__h"><h2>Gas used per call, v4 against v3</h2><Tag kind="RECORDED" /></div>
                  <div className="cm-scroll-x"><table className="cm-table">
                    <thead><tr><th scope="col">Call</th><th scope="col">v4 (gas used)</th><th scope="col">v3 testnet (measured on Onyx)</th></tr></thead>
                    <tbody>{GAS.map(([a, b, c]) => (<tr key={a}><th scope="row" style={{ fontWeight: 500 }}>{a}</th><td className="cm-num">{b}</td><td className="cm-num">{c}</td></tr>))}</tbody>
                  </table></div>
                  <div className="cm-card__foot"><span className="cm-muted">v4 figures are the gas the node reports as used by each v4 transaction on Onyx (gno/V4_LIVE_TEST.md, 2026-12-16), and where marked, by transactions on mainnet. One correction: the coalseal home page on chain says a seal leaves a small refundable-style deposit for a few hundred bytes; a seal really stores about 15.7 KB, about 1.2 to 1.6 GNOT, and nothing returns it. The deployed text cannot be changed. The gas limits in the app are the highest measured values plus 30 percent, except Register of coalkeys, which is a fixed 120M until it is measured. v3 figures are measured on Onyx (gno/V3_LIVE_TEST.md). Windows on {NETWORKS[net].label}: key seal final after {P.K.toLocaleString('en-US')} blocks, seed proof after {P.D2.toLocaleString('en-US')}, settle delay {P.W.toLocaleString('en-US')}, commit age {P.N}.</span></div>
                </section>
              )}

              {tab === 'import' && (
                <section className="cm-card cm-card__pad" style={{ display: 'grid', gap: 12 }} aria-label="Import snippet">
                  <h3 style={{ margin: 0, font: '600 16px var(--cm-body)' }}>Use a seal in your own realm</h3>
                  <Code text={IMPORT_SNIPPET} />
                  <p className="cm-muted" style={{ margin: 0 }}>Authorize panics on a bad signature, so ignoring a result cannot pay anyone. coaltips is the smallest complete example.</p>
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
