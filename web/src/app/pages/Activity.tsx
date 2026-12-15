import { Link, Navigate, useParams } from 'react-router-dom';
import { DataState, InstanceSwitch, PageHead, SubTabs, useInst, useInstSearch } from '../common';
import { Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import { useRescues, useThieves } from '../../chain/queries';
import type { Thief } from '../../chain/parse';
import { shorten, ugnotToGnot } from '../../lib/format';
import { txUrl } from '../../chain/networks';

const TABS = [
  { id: 'thieves', label: 'Hall of Thieves' },
  { id: 'rescues', label: 'Seal events' },
];

export function verdictLabel(t: Thief): string {
  if (t.source === 'request') return /sealed/.test(t.reason) ? 'Sealed account, refused' : /tripped/.test(t.reason) ? 'Vault tripped, refused' : t.reason || 'Refused';
  if (t.kind === 'valid-key-refused') return 'Real key, refused';
  if (t.kind === 'bad-signature') return 'Bad signature, refused';
  return t.reason || 'Refused';
}

function Thieves() {
  const { net } = useNet();
  const [inst] = useInst();
  const q = useThieves(net, inst);
  return (
    <DataState q={q} realm={inst}>
      {(list) => list.length === 0
        ? (
          <div className="cm-card cm-empty">
            <h3 className="cm-display cm-h3">No one has tried yet.</h3>
            <p>Every Request from a sealed account, and every signature made with the published key, lands here with the reason the realm refused it.</p>
            <Link className="cm-btn cm-btn--primary cm-btn--sm" to="/try">Be the first to try</Link>
          </div>
        )
        : (
          <section className="cm-card">
            <div className="cm-card__h"><h2>{list.length} refused, nothing moved</h2><Tag kind="LIVE" /></div>
            <div className="cm-scroll-x">
              <table className="cm-table">
                <thead><tr><th scope="col">Block</th><th scope="col">Kind</th><th scope="col">Who signed</th><th scope="col">What the realm said</th><th scope="col">Sent to</th><th scope="col">Asked for</th></tr></thead>
                <tbody>
                  {[...list].reverse().map((t, i) => (
                    <tr key={`${t.seq ?? i}-${t.caller}`}>
                      <td className="cm-num">{t.height ?? 'Not shown'}</td>
                      <td>{t.source === 'request' ? 'Request' : 'Attempt'}</td>
                      <td className="cm-mono">{t.tx ? <a href={txUrl(net, t.tx)} target="_blank" rel="noreferrer noopener">{shorten(t.caller, 10, 6)}</a> : shorten(t.caller, 10, 6)}</td>
                      <td><span className="cm-verdict cm-verdict--held">{verdictLabel(t)}</span></td>
                      <td className="cm-mono">{t.to ? shorten(t.to, 8, 6) : 'Not shown'}</td>
                      <td className="cm-mono">{t.amountUgnot !== undefined ? `${ugnotToGnot(t.amountUgnot)} GNOT` : 'Not shown'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
    </DataState>
  );
}

function Rescues() {
  const { net } = useNet();
  const q = useRescues(net);
  return (
    <DataState q={q} realm="qrc">
      {(list) => list.length === 0
        ? (
          <div className="cm-card cm-empty">
            <h3 className="cm-display cm-h3">No seals yet.</h3>
            <p>A seal shows here once an owner commits, then seals with the xpub or escalates with the ancestor proof, and coalqrc binds the account to their two Lamport roots.</p>
            <Link className="cm-btn cm-btn--sm" to="/app/seal/commit">Seal an account</Link>
          </div>
        )
        : (
          <section className="cm-card">
            <div className="cm-card__h"><h2>{list.length} seal event{list.length === 1 ? '' : 's'} in coalqrc</h2><Tag kind="LIVE" /></div>
            <div className="cm-scroll-x">
              <table className="cm-table">
                <thead><tr><th scope="col">Block</th><th scope="col">Account</th><th scope="col">Proof</th><th scope="col">SHA-256 root</th><th scope="col">Replaced</th></tr></thead>
                <tbody>
                  {[...list].reverse().map((r, i) => (
                    <tr key={`${r.seq ?? i}-${r.account}`}>
                      <td className="cm-num">{r.height ?? 'Not shown'}</td>
                      <td className="cm-mono">{r.account ? shorten(r.account, 10, 6) : 'Not shown'}</td>
                      <td>{r.status === 'ancestor' ? 'ancestor (Escalate)' : r.status}</td>
                      <td className="cm-mono">{r.root ?? 'Not shown'}</td>
                      <td>{r.replaced || 'none'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
    </DataState>
  );
}

export default function Activity() {
  const { tab = 'thieves' } = useParams();
  const s = useInstSearch();
  if (!TABS.some((t) => t.id === tab)) return <Navigate to={`/app/activity/thieves${s}`} replace />;
  return (
    <>
      <PageHead title="Activity" sub="Every refused theft, as the vault records it, and every seal, as coalqrc records it." aside={tab === 'thieves' ? <InstanceSwitch /> : undefined} />
      <SubTabs base="/app/activity" tabs={TABS} current={tab} />
      {tab === 'thieves' ? <Thieves /> : <Rescues />}
    </>
  );
}
