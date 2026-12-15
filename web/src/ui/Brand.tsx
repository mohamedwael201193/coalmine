/**
 * The mark comes from the true object: a key tag hung in public. The tag's eyelet is the nail it hangs
 * from; the four notches are key bytes; the canary fill is the warning light.
 */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <path d="M9 3.5h14a2.5 2.5 0 0 1 2.5 2.5v14.2a3 3 0 0 1-.9 2.1L17.8 29a2.5 2.5 0 0 1-3.6 0l-6.8-6.7a3 3 0 0 1-.9-2.1V6A2.5 2.5 0 0 1 9 3.5Z" className="cm-mark__tag" />
      <circle cx="16" cy="9.5" r="2.6" className="cm-mark__eye" />
      <path d="M11 15.5h2.4M14.8 15.5h2.4M18.6 15.5h2.4M11 19h2.4M14.8 19h6.2" className="cm-mark__bytes" />
    </svg>
  );
}

export function Brand({ dark }: { dark?: boolean }) {
  return (
    <span className={`cm-brand ${dark ? 'cm-brand--dark' : ''}`}>
      <Mark />
      <span className="cm-brand__word">Coalmine</span>
    </span>
  );
}
