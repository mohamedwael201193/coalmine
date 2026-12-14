import { Link } from 'react-router-dom';
import { Nav } from '../ui/Nav';
import { Footer } from '../ui/landing/Closing';
import { Receipt } from '../ui/landing/JudgeCard';
import { CopyButton, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { readCommands, useChecks } from '../chain/checks';
import { NETWORKS, NAMESPACE, REALM_KEYS, realmPath, realmSourceUrl, realmUrl } from '../chain/networks';
import { PROOFS } from '../data/proofs';
import { txUrl } from '../chain/networks';
import { shorten } from '../lib/format';

const BOUNDS: [string, string, string][] = [
  ['Lamport verify gas', '6.0M (SHA-256 root) / 7.4M (Keccak-256 root)', 'DESIGN_COALMINE_V7.md, measured in probe3'],
  ['Lamport spend transaction', 'about 16.6 KB', 'DESIGN_COALMINE_V7.md'],
  ['HMAC-SHA512', '12.1M gas', 'DESIGN_COALMINE_V7.md, probe8'],
  ['xpub claim, full on-chain path', '757M to 815M gas', 'DESIGN_COALMINE_V7.md, probe8'],
  ['Settle delay W', '30 blocks (testnet) / 1200 blocks (mainnet)', 'SPEC.md'],
  ['Commit delay N, dispute window D2, pending cap', '5 blocks, 20 blocks, 8 per account', 'SPEC.md'],
];

export default function Judges() {
  const { net, setNet } = useNet();
  const q = useChecks(net);
  const cmd = readCommands(net);
  return (
    <>
      <Nav />
      <main className="cm-page cm-wrap" style={{ maxWidth: 1040 }}>
        <div className="cm-top">
          <div>
            <h1 className="cm-display cm-h2">Judges: verify it yourself.</h1>
            <p className="cm-lead" style={{ marginTop: 12 }}>One page. Every claim has a command to run, a source to read, or a transaction to open.</p>
          </div>
          <div className="cm-seg" role="group" aria-label="Network">
            <button aria-pressed={net === 'testnet'} onClick={() => setNet('testnet')}>Testnet</button>
            <button aria-pressed={net === 'mainnet'} onClick={() => setNet('mainnet')}>Mainnet</button>
          </div>
        </div>

        <section aria-labelledby="j1"><h2 id="j1" className="cm-display cm-h3" style={{ margin: '12px 0 14px' }}>1. Live receipt</h2>
          <Receipt checks={q.data} loading={q.isLoading} error={q.isError} />
        </section>

        <section aria-labelledby="j2"><h2 id="j2" className="cm-display cm-h3" style={{ margin: '40px 0 14px' }}>2. Commands</h2>
          <div className="cm-panel"><div className="cm-panel__b" style={{ display: 'grid', gap: 18 }}>
            {([['Read the drill vault straight from the RPC (gnokey)', cmd.gnokey], ['Same read with curl', cmd.curl], ['Run the realm and package tests, from the repository root', cmd.test]] as const).map(([l, c]) => (
              <div key={l}><div className="cm-label" style={{ marginBottom: 6 }}>{l}</div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}><pre className="cm-pre" style={{ flex: '1 1 24rem' }}>{c}</pre><CopyButton text={c} /></div></div>
            ))}
          </div></div>
        </section>

        <section aria-labelledby="j3"><h2 id="j3" className="cm-display cm-h3" style={{ margin: '40px 0 14px' }}>3. Realm source and renders ({NETWORKS[net].label})</h2>
          <div className="cm-panel cm-scroll-x"><table className="cm-table"><thead><tr><th>Realm</th><th>Path</th><th>Links</th></tr></thead><tbody>
            {REALM_KEYS.map((k) => (
              <tr key={k}><td>{k}</td><td className="cm-break">{realmPath(k)}</td>
                <td><a className="cm-link" href={realmSourceUrl(net, k)} target="_blank" rel="noreferrer noopener">source</a> · <a className="cm-link" href={realmUrl(net, k)} target="_blank" rel="noreferrer noopener">render</a></td></tr>
            ))}
          </tbody></table></div>
          <p className="cm-note">Deployer namespace <span className="cm-mono cm-break">{NAMESPACE}</span>. A link to a realm that is not deployed yet will 404 on gnoweb; the receipt above says which ones are missing.</p>
        </section>

        <section aria-labelledby="j4"><h2 id="j4" className="cm-display cm-h3" style={{ margin: '40px 0 14px' }}>4. Transactions</h2>
          {PROOFS.length === 0 ? (
            <div className="cm-empty"><h3 className="cm-display cm-h3">No transactions recorded yet.</h3>
              <p className="cm-muted" style={{ margin: 0 }}>Hashes are added to <span className="cm-mono">src/data/proofs.json</span> only after the team opens them on the explorer. Live attempts appear in the <Link className="cm-link" to="/app?tab=thieves">Hall of Thieves</Link> as they land.</p></div>
          ) : (
            <div className="cm-panel cm-scroll-x"><table className="cm-table"><thead><tr><th>Kind</th><th>Network</th><th>Hash</th><th>Note</th></tr></thead><tbody>
              {PROOFS.map((p, i) => (<tr key={i}><td>{p.kind}</td><td>{p.net}</td><td><a className="cm-link" href={txUrl(p.net, p.hash)} target="_blank" rel="noreferrer noopener">{shorten(p.hash, 10, 8)}</a></td><td>{p.note ?? ''}</td></tr>))}
            </tbody></table></div>
          )}
        </section>

        <section aria-labelledby="j5"><h2 id="j5" className="cm-display cm-h3" style={{ margin: '40px 0 14px' }}>5. Bounds <Tag kind="RECORDED" /></h2>
          <div className="cm-panel cm-scroll-x"><table className="cm-table"><thead><tr><th>Quantity</th><th>Value</th><th>Source</th></tr></thead><tbody>
            {BOUNDS.map(([a, b, c]) => (<tr key={a}><td style={{ fontFamily: 'var(--font-sans)' }}>{a}</td><td>{b}</td><td>{c}</td></tr>))}
          </tbody></table></div>
          <p className="cm-note">These are recorded measurements and contract constants from the design documents, not figures measured by this page.</p>
        </section>
      </main>
      <Footer />
    </>
  );
}
