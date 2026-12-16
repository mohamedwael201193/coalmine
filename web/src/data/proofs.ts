import raw from './proofs.json';
import { z } from 'zod';

const item = z.object({
  version: z.enum(['v3', 'v4']).default('v3'),
  kind: z.enum(['drain', 'refused', 'rescue', 'spend', 'deploy', 'seal', 'tip', 'deposit', 'request', 'settle', 'commit', 'escalate', 'rotate', 'register']),
  net: z.enum(['testnet', 'mainnet']),
  hash: z.string().min(8),
  note: z.string().optional(),
});
const file = z.object({ note: z.string().optional(), items: z.array(item) });

export type ProofItem = z.infer<typeof item>;
export const PROOFS: ProofItem[] = file.parse(raw).items;
