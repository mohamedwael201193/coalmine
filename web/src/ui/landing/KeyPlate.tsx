import { useMemo } from 'react';
import { bytesToHex } from '../../lib/hex';
import type { ArtefactBytes } from '../../lib/artefact';
import { Tag } from '../bits';

/**
 * The hero object: the drill account's private key, printed on a key tag that hangs in public. The bytes are
 * the live drill key when the realm answers; otherwise the public BIP-32 test vector, labelled as such.
 */
export function KeyPlate({ art, refused }: { art: ArtefactBytes; refused: React.ReactNode }) {
  const hex = useMemo(() => bytesToHex(art.key), [art.key]);
  const pairs = hex.match(/../g) ?? [];
  return (
    <div className="cm-tagplate">
      <svg className="cm-tagplate__string" viewBox="0 0 120 64" aria-hidden>
        <path d="M60 6 L36 60 M60 6 L84 60" />
        <circle className="cm-tagplate__nail" cx="60" cy="6" r="5" />
      </svg>
      <figure className="cm-tagplate__body" style={{ margin: 0 }} aria-label={`Private key, 32 bytes: ${hex}`}>
        <span className="cm-tagplate__eye" aria-hidden />
        <figcaption className="cm-tagplate__label">
          <span>{art.source === 'live' ? 'Drill account private key' : 'Private key, 32 bytes'}</span>
          <Tag kind={art.source === 'live' ? 'LIVE' : 'RECORDED'} title={art.label} />
        </figcaption>
        <div className="cm-bytes" aria-hidden>
          {pairs.map((p, i) => <span key={i} style={{ '--i': i } as React.CSSProperties}>{p}</span>)}
        </div>
        <p className="cm-tagplate__foot">
          {art.source === 'live'
            ? 'Read from the drillvault realm just now. Anyone may sign with it.'
            : 'BIP-32 test vector 1, public spec data. The drill key takes its place once the drillvault realm answers.'}
        </p>
      </figure>
      <div className="cm-attempt">
        <div className="cm-attempt__track" aria-hidden>
          <svg viewBox="0 0 520 64" preserveAspectRatio="none">
            <path className="cm-attempt__line" d="M14 32 H440" />
            <rect className="cm-attempt__wall" x="446" y="6" width="22" height="52" rx="4" />
          </svg>
          <i className="cm-attempt__tok" />
          <span className="cm-stamp cm-attempt__stamp">Refused</span>
        </div>
        <div className="cm-attempt__cap">
          <span>A signature from this key, sent to the vault</span>
          {refused}
        </div>
      </div>
    </div>
  );
}
