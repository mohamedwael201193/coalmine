/**
 * Read the output of `rescue commit|seal|escalate --json` (tools/rescue) pasted into the page.
 *
 * The tool prints {"call": "gno.land/r/.../coalqrc.Seal", "args_json": "[...]", ...}. args_json is itself a JSON
 * string holding the exact argument array of the call. A bare array, or the commit output with an "h" field, is
 * accepted too. The page never asks for a mnemonic: these values are public once sent.
 */
export interface Pasted {
  /** "Commit", "Seal" or "Escalate" when the paste names its call. */
  fn?: string;
  args: string[];
  /** Extra fields the commit output carries (salt, roots, address). */
  extra: Record<string, string>;
}

export type PasteResult = { ok: true; value: Pasted } | { ok: false; error: string };

const strArray = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number') ? v.map(String) : null;

export function parsePasted(text: string): PasteResult {
  const t = text.trim();
  if (!t) return { ok: false, error: 'Nothing pasted yet.' };
  let j: unknown;
  try {
    j = JSON.parse(t);
  } catch {
    return { ok: false, error: 'This is not JSON. Paste the whole output of the rescue tool run with --json.' };
  }
  const arr = strArray(j);
  if (arr) return { ok: true, value: { args: arr, extra: {} } };
  if (!j || typeof j !== 'object') return { ok: false, error: 'Expected the JSON object the rescue tool prints.' };
  const o = j as Record<string, unknown>;
  const extra: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && k !== 'args_json') extra[k] = v;
  const fn = typeof o.call === 'string' ? o.call.split('.').pop() : undefined;
  if (typeof o.args_json === 'string') {
    let inner: unknown;
    try {
      inner = JSON.parse(o.args_json);
    } catch {
      return { ok: false, error: 'args_json inside the paste is not valid JSON.' };
    }
    const a = strArray(inner);
    if (!a) return { ok: false, error: 'args_json is not a list of arguments.' };
    return { ok: true, value: { fn, args: a, extra } };
  }
  if (typeof o.h === 'string') return { ok: true, value: { fn: fn ?? 'Commit', args: [o.h], extra } };
  return { ok: false, error: 'No args_json in the paste. Run the rescue command again with --json.' };
}
