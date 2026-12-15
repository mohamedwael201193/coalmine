import type { ReactNode } from 'react';

/** A textbook plate: the drawing plus four corner captions (number, name, how to use it, live readout). */
export function Figure({ n, name, hint, readout, tag, children, dark, actions }: {
  n: number; name: string; hint: string; readout: ReactNode; tag?: ReactNode; children: ReactNode; dark?: boolean;
  /** Same actions as the keys drawn in the figure, as full-size buttons for small screens. */
  actions?: { label: string; onPress: () => void; go?: boolean }[];
}) {
  return (
    <figure className={`fg ${dark ? 'fg--dark' : ''}`} {...(dark ? { 'data-dark': '' } : {})}>
      <div className="fg__cap fg__cap--top"><span>Fig {n}</span><span>{tag ?? name}</span></div>
      <div className="fg__stage">{children}</div>
      {actions && (
        <div className="fg__acts">
          {actions.map((a) => <button key={a.label} type="button" className={`cm-btn cm-btn--sm ${a.go ? 'cm-btn--primary' : ''}`} onClick={a.onPress}>{a.label}</button>)}
        </div>
      )}
      <figcaption className="fg__cap fg__cap--bot"><span>{hint}</span><output aria-live="polite">{readout}</output></figcaption>
    </figure>
  );
}
