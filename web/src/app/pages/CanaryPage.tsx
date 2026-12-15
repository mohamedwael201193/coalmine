import { DataState, PageHead, RawRender, Stat, notInRender } from '../common';
import { useNet } from '../../ui/NetContext';
import { useCanary } from '../../chain/queries';
import { realmSourceUrl } from '../../chain/networks';
import { shorten, ugnotToGnot } from '../../lib/format';

export default function CanaryPage() {
  const { net } = useNet();
  const q = useCanary(net);
  return (
    <>
      <PageHead
        title="Canary"
        sub="A bounty sits on an account whose key nobody knows. Anyone who signs for it collects the bounty, and the same signature trips the production vault."
        aside={<a className="cm-btn cm-btn--sm" href={realmSourceUrl(net, 'canary')} target="_blank" rel="noreferrer noopener">Read the canary source</a>}
      />
      <DataState q={q} realm="canary" rows={2}>
        {(c) => (
          <>
            <div className="cm-grid cm-grid--stats">
              <Stat label="Status" value={c.demonstrated === undefined ? notInRender : c.demonstrated ? 'Sung' : 'Silent'} sub={c.demonstrated ? `At block ${c.tripHeight ?? '?'}; the production vault is tripped` : 'Nobody has signed for the challenge account'} />
              <Stat label="Bounty held" value={c.escrowUgnot === undefined ? notInRender : `${ugnotToGnot(c.escrowUgnot)} GNOT`} sub={c.funders !== undefined ? `From ${c.funders} funder${c.funders === 1 ? '' : 's'}` : undefined} />
              {c.paidOutUgnot !== undefined && <Stat label="Paid out" value={`${ugnotToGnot(c.paidOutUgnot)} GNOT`} sub={c.singer ? `To ${shorten(c.singer, 8, 6)}` : undefined} />}
            </div>
            <section className="cm-card cm-gap">
              <div className="cm-card__h"><h2>The challenge account</h2></div>
              <div className="cm-card__pad">
                <dl className="cm-kv">
                  <dt>Address</dt><dd className="cm-mono cm-break">{c.address ?? notInRender}</dd>
                  {c.pubHex && <><dt>Public key</dt><dd className="cm-mono cm-break">{c.pubHex}</dd></>}
                  {c.recipe && <><dt>How the key was made</dt><dd>{c.recipe}</dd></>}
                </dl>
              </div>
            </section>
            <RawRender raw={c.raw} realm="canary" />
          </>
        )}
      </DataState>
    </>
  );
}
