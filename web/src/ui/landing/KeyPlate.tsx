import { useMemo } from 'react';
import { bytesToHex } from '../../lib/hex';
import type { ArtefactBytes } from '../../lib/artefact';
import { Tag } from '../bits';

/**
 * The hero object: the drill account's private key, printed on a key tag that hangs in public. The bytes are the
 * live drill key from Onyx testnet. While that is being read the cells stay empty; if the read fails, the public
 * BIP-32 test vector is shown and labelled Recorded.
 */
export function KeyPlate({ art, refused }: { art: ArtefactBytes | null; refused: React.ReactNode }) {
  if (!art) return <KeyPlateFrame refused={refused}><LoadingKey /></KeyPlateFrame>;
  return <KeyPlateFrame refused={refused}><KeyBody art={art} /></KeyPlateFrame>;
}

function KeyPlateFrame({ refused, children }: { refused: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="cm-tagplate">
      <svg className="cm-tagplate__string" viewBox="0 0 120 64" aria-hidden>
        <path d="M60 6 L36 60 M60 6 L84 60" />
        <circle className="cm-tagplate__nail" cx="60" cy="6" r="5" />
      </svg>
      {children}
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

function LoadingKey() {
  return (
    <figure className="cm-tagplate__body" style={{ margin: 0 }} aria-busy="true" aria-label="Drill account private key: reading from Onyx testnet">
      <span className="cm-tagplate__eye" aria-hidden />
      <figcaption className="cm-tagplate__label">
        <span>Onyx testnet drill key</span>
        <Tag kind="WAIT">Reading</Tag>
      </figcaption>
      <div className="cm-bytes" aria-hidden>
        {Array.from({ length: 32 }, (_, i) => <span key={i} style={{ '--i': i } as React.CSSProperties} />)}
      </div>
      <p className="cm-tagplate__foot">Reading the drill key from coaldrill3 on Onyx testnet.</p>
    </figure>
  );
}

function KeyBody({ art }: { art: ArtefactBytes }) {
  const hex = useMemo(() => bytesToHex(art.key), [art.key]);
  const pairs = hex.match(/../g) ?? [];
  const live = art.source === 'live';
  return (
    <figure className="cm-tagplate__body" style={{ margin: 0 }} aria-label={`Private key, 32 bytes: ${hex}`}>
      <span className="cm-tagplate__eye" aria-hidden />
      <figcaption className="cm-tagplate__label">
        <span>{live ? 'Onyx testnet drill key' : 'Private key, 32 bytes'}</span>
        {live ? <Tag kind="LIVE" title={art.label} /> : <Tag kind="RECORDED" title={art.label} />}
      </figcaption>
      <div className="cm-bytes" aria-hidden>
        {pairs.map((p, i) => <span key={i} style={{ '--i': i } as React.CSSProperties}>{p}</span>)}
      </div>
      <p className="cm-tagplate__foot">
        {live
          ? 'Read from coaldrill3 on Onyx testnet just now. Anyone may sign with it.'
          : 'Recorded: BIP-32 test vector 1, public spec data. The live drill key could not be read from coaldrill3 on Onyx testnet.'}
      </p>
    </figure>
  );
}
