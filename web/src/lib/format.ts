export function shorten(s: string, head = 8, tail = 6): string {
  if (s.length <= head + tail + 1) return s;
  return `${s.slice(0, head)}\u2026${s.slice(-tail)}`;
}

/** ugnot (integer) to a GNOT string with up to 6 decimals, trailing zeros trimmed. */
export function ugnotToGnot(ugnot: bigint | number): string {
  const v = BigInt(ugnot);
  const neg = v < 0n;
  const a = neg ? -v : v;
  const whole = a / 1_000_000n;
  const frac = (a % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole.toString()}${frac ? '.' + frac : ''}`;
}

/** Decimal GNOT string to ugnot bigint. Returns null if invalid. */
export function gnotToUgnot(s: string): bigint | null {
  const t = s.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(t)) return null;
  const [w, f = ''] = t.split('.');
  return BigInt(w) * 1_000_000n + BigInt(f.padEnd(6, '0'));
}

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export const GNO_ADDR_RE = /^g1[0-9a-z]{38}$/;
