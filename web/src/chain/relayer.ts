import { z } from 'zod';

const env = import.meta.env as Record<string, string | undefined>;

/** Relayer base URL, or undefined when none is configured. */
export const RELAYER_URL: string | undefined = env.VITE_RELAYER_URL?.trim() || undefined;

export interface AttemptRequest {
  addr: string;
  to: string;
  amount: string;
  nonce: string;
  /** 64-byte compact ECDSA signature r||s, hex. */
  sig64: string;
  /** The thief address derived in this browser tab. Echoed by the relayer and written into the tx memo. */
  thief?: string;
}

/**
 * relayer/ (see relayer/README.md):
 *   POST {RELAYER_URL}/attempt  body = AttemptRequest as JSON
 *   200 -> { ok: true, txHash, height, outcome, gasUsed, relayer, thief?, note }
 *   4xx/5xx -> { ok: false, error }
 * The relayer submits Attempt from ITS OWN address, so the Hall of Thieves records the relayer
 * address for every relayed attempt. `note` says so; the UI must show it.
 */
const resp = z.object({
  ok: z.boolean(),
  txHash: z.string().optional(),
  height: z.number().optional(),
  outcome: z.string().optional(),
  gasUsed: z.number().optional(),
  relayer: z.string().optional(),
  thief: z.string().optional(),
  repeated: z.boolean().optional(),
  note: z.string().optional(),
  error: z.string().optional(),
});
export type AttemptResponse = z.infer<typeof resp>;

export async function submitAttempt(req: AttemptRequest, signal?: AbortSignal): Promise<AttemptResponse> {
  if (!RELAYER_URL) throw new Error('no relayer configured');
  const r = await fetch(`${RELAYER_URL.replace(/\/$/, '')}/attempt`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(req),
    signal,
  });
  let body: unknown;
  try { body = await r.json(); } catch { throw new Error(`relayer HTTP ${r.status}, not JSON`); }
  const p = resp.safeParse(body);
  if (!p.success) throw new Error('relayer returned an unexpected body');
  return p.data;
}
