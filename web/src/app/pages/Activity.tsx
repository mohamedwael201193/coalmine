import { Link, Navigate, useParams } from 'react-router-dom';
import { DataState, PageHead, SubTabs } from '../common';
import { Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import { useSealEvents, useThieves } from '../../chain/queries';
import type { Thief } from '../../chain/parse';
import { shorten, ugnotToGnot } from '../../lib/format';

const TABS = [
  { id: 'thieves', label: 'Hall of Thieves' },
  { id: 'seals', label: 'Seal events' },
];

export function verdictLabel(t: Thief): string {
  return t.kind === 'provisional' ? 'Sealed (not final yet), refused' : t.kind === 'sealed' ? 'Sealed account, refused' : t.kind === 'tripped' ? 'Vault tripped, refused' : t.verdict || 'Refused';
}

/** A row the live Hall of Thieves does not hold: a request that was voided, not refused (gno/MAINNET.md). */
export interface RecordedVoid { block: string; caller: string; to: string; amount: string; verdict: string; href: string }

export function ThievesTable({ rows, recorded }: { rows: Thief[]; recorded?: RecordedVoid[] }) {
  const key = (t: Thief, i: number) => `${t.seq ?? i}-${t.caller}`;
  const amt = (t: Thief) => (t.amountUgnot !== undefined ? `${ugnotToGnot(t.amountUgnot)} GNOT` : 'Not shown');
  return (
    <div className="cm-thieves">
      <table className="cm-table cm-thieves__table">
        <colgroup><col className="cm-thieves__c-block" /><col className="cm-thieves__c-addr" /><col /><col className="cm-thieves__c-addr" /><col className="cm-thieves__c-amt" /></colgroup>
        <thead><tr><th scope="col">Block</th><th scope="col">Who signed</th><th scope="col">What the vault said</th><th scope="col">Sent to</th><th scope="col">Asked for</th></tr></thead>
        <tbody>
          {rows.map((t, i) => (
            <tr key={key(t, i)}>
              <td className="cm-num">{t.height?.toLocaleString('en-US') ?? 'Not shown'}</td>
              <td className="cm-mono" title={t.caller}>{shorten(t.caller, 7, 4)}</td>
              <td><span className="cm-verdict cm-verdict--held">{verdictLabel(t)}</span></td>
              <td className="cm-mono" title={t.to}>{t.to ? shorten(t.to, 7, 4) : 'Not shown'}</td>
              <td className="cm-mono">{amt(t)}</td>
            </tr>
          ))}
          {recorded?.map((r) => (
            <tr key={'rec-' + r.block} className="cm-thieves__rec">
              <td className="cm-num">{r.block}</td>
              <td className="cm-mono" title={r.caller}>{shorten(r.caller, 7, 4)}</td>
              <td><span className="cm-thieves__vrow"><span className="cm-verdict cm-verdict--void">Voided</span><Tag kind="RECORDED" /></span><a className="cm-thieves__src" href={r.href} target="_blank" rel="noreferrer noopener">{r.verdict}</a></td>
              <td className="cm-mono" title={r.to}>{shorten(r.to, 7, 4)}</td>
              <td className="cm-mono">{r.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="cm-thieves__cards">
        {rows.map((t, i) => (
          <li key={key(t, i)}>
            <div className="cm-thieves__top"><span className="cm-verdict cm-verdict--held">{verdictLabel(t)}</span><span className="cm-num">Block {t.height?.toLocaleString('en-US') ?? 'not shown'}</span></div>
            <dl>
              <dt>Who signed</dt><dd className="cm-mono">{shorten(t.caller, 10, 6)}</dd>
              <dt>Sent to</dt><dd className="cm-mono">{t.to ? shorten(t.to, 8, 6) : 'Not shown'}</dd>
              <dt>Asked for</dt><dd className="cm-mono">{amt(t)}</dd>
            </dl>
          </li>
        ))}
        {recorded?.map((r) => (
          <li key={'rec-' + r.block} className="cm-thieves__rec">
            <div className="cm-thieves__top"><span className="cm-verdict cm-verdict--void">Voided</span><Tag kind="RECORDED" /><span className="cm-num">Block {r.block}</span></div>
            <dl>
              <dt>Who signed</dt><dd className="cm-mono">{shorten(r.caller, 10, 6)}</dd>
              <dt>Sent to</dt><dd className="cm-mono">{shorten(r.to, 8, 6)}</dd>
              <dt>Asked for</dt><dd className="cm-mono">{r.amount}</dd>
            </dl>
            <a className="cm-thieves__src" href={r.href} target="_blank" rel="noreferrer noopener">{r.verdict}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Thieves() {
  const { net } = useNet();
  const q = useThieves(net);
  return (
    <DataState q={q} realm="vault">
      {(list) => list.length === 0
        ? <div className="cm-card cm-empty"><h3 className="cm-display cm-h3">No one has tried yet.</h3><p>Every normal-key withdrawal from a sealed account lands here with the reason the vault refused it.</p><Link className="cm-btn cm-btn--primary cm-btn--sm" to="/practice">Run the practice, no wallet</Link></div>
        : <section className="cm-card"><div className="cm-card__h"><h2>The latest {list.length} refused, nothing moved</h2><Tag kind="LIVE" /></div><ThievesTable rows={list} /></section>}
    </DataState>
  );
}

function Seals() {
  const { net } = useNet();
  const q = useSealEvents(net);
  return (
    <DataState q={q} realm="seal">
      {(list) => list.length === 0
        ? <div className="cm-card cm-empty"><h3 className="cm-display cm-h3">No seals yet.</h3><Link className="cm-btn cm-btn--sm" to="/app/seal">Seal an account</Link></div>
        : (
          <section className="cm-card">
            <div className="cm-card__h"><h2>Latest seal events</h2><Tag kind="LIVE" /></div>
            <div className="cm-scroll-x"><table className="cm-table">
              <thead><tr><th scope="col">Block</th><th scope="col">Account</th><th scope="col">Kind</th><th scope="col">SHA-256 root</th><th scope="col">Replaced</th></tr></thead>
              <tbody>{list.map((r) => (<tr key={r.seq}><td className="cm-num">{r.height.toLocaleString('en-US')}</td><td className="cm-mono">{shorten(r.address, 10, 6)}</td><td>{r.kind}</td><td className="cm-mono">{r.rootShort}</td><td>{r.replaced || 'none'}</td></tr>))}</tbody>
            </table></div>
          </section>
        )}
    </DataState>
  );
}

export default function Activity() {
  const { tab = 'thieves' } = useParams();
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/app/activity/thieves" replace />;
  return (
    <>
      <PageHead title="Activity" sub="Every refused theft, as the vault records it, and every seal, as coalseal records it." />
      <SubTabs base="/app/activity" tabs={TABS} current={tab} />
      {tab === 'thieves' ? <Thieves /> : <Seals />}
    </>
  );
}
