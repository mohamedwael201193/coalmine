import { Link } from 'react-router-dom';
import { Marquee, Rise, Tag } from '../bits';
import { useNet } from '../NetContext';
import { useThieves } from '../../chain/queries';
import { PROOFS } from '../../data/proofs';
import { txUrl, type NetId } from '../../chain/networks';
import { shorten } from '../../lib/format';

interface Row { key: string; kind: string; hash: string; net: NetId; from: 'LIVE' | 'RECORDED' }

export function ProofWall() {
  const { net } = useNet();
  const q = useThieves(net, 'drillvault');
  // The realm's Hall of Thieves records caller, block and verdict but not the transaction hash, so only
  // hashes someone opened and committed to src/data/proofs.json appear here.
  const live: Row[] = [];
  const attempts = q.data?.state === 'ok' ? q.data.data.length : 0;
  const rec: Row[] = PROOFS.map((p, i) => ({ key: `r${i}`, kind: p.kind, hash: p.hash, net: p.net, from: 'RECORDED' as const }));
  const rows = [...live, ...rec];
  const a = rows.filter((_, i) => i % 2 === 0), b = rows.filter((_, i) => i % 2 === 1);
  const chip = (r: Row) => (
    <a key={r.key} className="cm-chip" href={txUrl(r.net, r.hash)} target="_blank" rel="noreferrer noopener" title={`${r.from === 'LIVE' ? 'Read live' : 'Committed'} · ${r.net}`}>
      <span className="cm-muted">{r.kind}</span><span>{shorten(r.hash, 10, 8)}</span>
    </a>
  );
  return (
    <section className="cm-section cm-hair-top" id="proof" aria-labelledby="proof-h">
      <div className="cm-wrap" style={{ marginBottom: 36 }}>
        <Rise as="h2" className="cm-display cm-h2" text="Every claim is a transaction." />
        <p id="proof-h" className="cm-lead" style={{ marginTop: 16 }}>
          Refused attempts, rescues and spends link to the chain. Hashes come from a committed list the team opened by hand; the Hall of Thieves is read live on this page but does not store hashes.
        </p>
      </div>
      {rows.length >= 4 ? (
        <>
          <Marquee>{a.map(chip)}</Marquee>
          <Marquee reverse>{b.map(chip)}</Marquee>
        </>
      ) : (
        <div className="cm-wrap">
          {rows.length > 0 && <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>{rows.map(chip)}</div>}
          <div className="cm-empty">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><Tag kind="LIVE">Live read</Tag><Tag kind="RECORDED">Committed list</Tag></div>
            <h3 className="cm-display cm-h3">No transaction hashes yet.</h3>
            <p className="cm-muted" style={{ margin: 0, maxWidth: '60ch' }}>
              {q.data?.state === 'not-deployed'
                ? 'The drill vault is not deployed on this network yet, and nothing is faked in its place. '
                : `The Hall of Thieves shows ${attempts} attempt${attempts === 1 ? '' : 's'} read live, but no verified transaction hash is committed yet. `}
              <Link className="cm-link" to="/try">Be the first thief</Link>.
            </p>
          </div>
        </div>
      )}
      <div className="cm-wrap">
        <p className="cm-note">
          Stack: Gno realms for the vault, the canary and the drill; pure-Gno SHA-512, HMAC, secp256k1 and BIP-32 for the ancestor proof; this React and Vite app reads the chain over public RPC.
          Test counts are on <Link className="cm-link" to="/judges">the judges page</Link>, next to the commands that produce them.
        </p>
      </div>
    </section>
  );
}
