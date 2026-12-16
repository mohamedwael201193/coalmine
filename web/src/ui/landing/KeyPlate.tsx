import { useMemo } from 'react';
import { TV1 } from '../../lib/artefact';
import { Tag } from '../bits';

/**
 * The hero object: a private key printed on a key tag that hangs in public, and a signature from it hitting a wall.
 * The bytes are BIP-32 test vector 1, public spec data. It is a picture of a leaked key, tagged Illustration.
 */
export function KeyPlate({ refused }: { refused: React.ReactNode }) {
  const pairs = useMemo(() => TV1.masterPrivHex.match(/../g) ?? [], []);
  return (
    <div className="cm-tagplate">
      <svg className="cm-tagplate__string" viewBox="0 0 120 64" aria-hidden>
        <path d="M60 6 L36 60 M60 6 L84 60" />
        <circle className="cm-tagplate__nail" cx="60" cy="6" r="5" />
      </svg>
      <figure className="cm-tagplate__body" style={{ margin: 0 }} aria-label={`A leaked private key, 32 bytes: ${TV1.masterPrivHex}`}>
        <span className="cm-tagplate__eye" aria-hidden />
        <figcaption className="cm-tagplate__label"><span>A leaked key, 32 bytes</span><Tag kind="ILLUSTRATION" title="BIP-32 test vector 1, public spec data" /></figcaption>
        <div className="cm-bytes" aria-hidden>{pairs.map((p, i) => <span key={i} style={{ '--i': i } as React.CSSProperties}>{p}</span>)}</div>
        <p className="cm-tagplate__foot">A public test key, drawn here as if it had leaked. Anyone can sign with it.</p>
      </figure>
      <div className="cm-attempt">
        <div className="cm-attempt__track" aria-hidden>
          <svg viewBox="0 0 520 64" preserveAspectRatio="none"><path className="cm-attempt__line" d="M14 32 H440" /><rect className="cm-attempt__wall" x="446" y="6" width="22" height="52" rx="4" /></svg>
          <i className="cm-attempt__tok" />
          <span className="cm-stamp cm-attempt__stamp">Refused</span>
        </div>
        <div className="cm-attempt__cap"><span>A signature from this key, sent to a sealed vault</span>{refused}</div>
      </div>
    </div>
  );
}
