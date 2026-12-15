import { describe, expect, it } from 'vitest';
import { parseAccount, parseCanary, parseOverview, parsePublished, parseRescues, parseThieves, publishedAddressFromOverview, ugnotFromText } from '../chain/parse';

const A = 'g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773';
const B = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5';
const PRIV = 'a'.repeat(64);
const PUB = '024f4e2ad99c34d60b9ba6283c9431a8418af8673212961f97a77b6377fcd05b62';

// Fixtures follow gno/p/coalcore3/render.gno and gno/r/coalqrc byte for byte (JSON keys, table columns, label text).
// They are test inputs only and are never shown in the UI.
const accountJson = (over: Record<string, unknown> = {}) => ({
  addr: A, exists: true, balance: 5_000_000, pending_sum: 0, deposited: 5_000_000, settled: 0, lamport_spent: 0, leaves_used: 0, leaf_mask: 0,
  published: true, pub: PUB, priv: PRIV, attempts: 3, refused_valid: 2, seal: null, pending: [], ...over,
});

const AI = JSON.stringify({
  realm: 'gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill', label: 'DRILL', network: 'TESTNET (onyx-1)', chain_id: 'onyx-1', height: 1865100, data: 'LIVE',
  trip: { height: 1865000, tripped: true, pending_source_height: 0, source: 'tripped at deploy' },
  params: { W: 30, N: 5, D2: 20, max_pending: 8, lamport_leaves: 64 },
  totals: { bank_ugnot: 5_000_000, liabilities: 5_000_000, balances: 4_000_000, pending: 1_000_000, deposited: 5_000_000, paid_out: 0, backed: true, accounts: 2, bound: 1, outflows: 1, commits: 3, thieves: 9, rescues: 1, published: 1 },
  published_accounts: [accountJson()], recent_outflows: [], recent_thieves: [], recent_rescues: [], formats: {},
});

describe('overview', () => {
  it('reads Render("ai") exactly', () => {
    const ov = parseOverview('# x', AI);
    expect(ov).toMatchObject({
      instance: 'DRILL', network: 'TESTNET (onyx-1)', chainId: 'onyx-1', height: 1865100, tripped: true, tripHeight: 1865000,
      totalUgnot: 5_000_000n, liabilitiesUgnot: 5_000_000n, pendingUgnot: 1_000_000n, paidOutUgnot: 0n, backed: true,
      accounts: 2, bound: 1, commits: 3, thieves: 9, rescues: 1, published: 1, settleDelay: 30, commitAge: 5, disputeWindow: 20, maxPending: 8,
    });
  });
  it('reads the markdown overview rows the realm writes', () => {
    const md = [
      '# Coalmine vault: my key is public, my coins are not', '',
      '> DRILL: this vault is tripped from deploy. Nothing here is a real vault.', '',
      '**DRILL** vault · network **TESTNET (onyx-1)** · block 1865100 (LIVE)', '',
      '## Status (LIVE)', '', '| | |', '|---|---|',
      '| Trip | TRIPPED at block 1865000 (tripped at deploy). Curve-key withdrawals are closed. |',
      '| Bank balance (banker) | 12.5 GNOT |', '| Owed to accounts (free + pending) | 12.5 GNOT |', '| Fully backed | yes |',
      '| Pending outflows | 0 GNOT |', '| Paid out (all time) | 0.000001 GNOT |',
      '| Accounts / published keys | 4 / 1 |', '| Hall of Thieves entries | 9 |', '',
      'Parameters: settle delay W = 30 blocks, at most 8 pending outflows per account. Seals, commits and rescues live in [coalqrc](/r/x/coalqrc).',
    ].join('\n');
    const ov = parseOverview(md);
    expect(ov).toMatchObject({
      instance: 'DRILL', network: 'TESTNET (onyx-1)', height: 1865100, tripped: true, tripHeight: 1865000, totalUgnot: 12_500_000n, liabilitiesUgnot: 12_500_000n,
      backed: true, pendingUgnot: 0n, paidOutUgnot: 1n, accounts: 4, published: 1, thieves: 9, settleDelay: 30,
    });
  });
  it('not tripped and an unreadable page leave fields undefined, never zero', () => {
    expect(parseOverview('| Trip | not tripped (canary: silent). |').tripped).toBe(false);
    const ov = parseOverview('# Vault\nnothing useful here');
    expect(ov.accounts).toBeUndefined();
    expect(ov.totalUgnot).toBeUndefined();
    expect(ov.tripped).toBeUndefined();
  });
  it('gnot() text round trips', () => {
    expect(ugnotFromText('1.5 GNOT')).toBe(1_500_000n);
    expect(ugnotFromText('0.000001 GNOT')).toBe(1n);
    expect(ugnotFromText('-2 GNOT')).toBe(-2_000_000n);
    expect(ugnotFromText('7 GNOT')).toBe(7_000_000n);
  });
});

describe('hall of thieves', () => {
  const md = [
    '# Hall of Thieves', '', '**DRILL** vault · network **TESTNET (onyx-1)** · block 1865100 (LIVE)', '',
    'Each row is a real transaction ... Total attempts: 3 (LIVE).', '',
    '| # | kind | block | caller | to | amount | verdict |', '|---|---|---|---|---|---|---|',
    `| 3 | attempt | 1865090 | ${B} | g19rl4cm…a3773 | 1 GNOT | bad signature |`,
    `| 2 | request | 1865050 | ${B} | g19rl4cm…a3773 | 0.5 GNOT | valid key, refused: account sealed |`,
    `| 1 | attempt | 1865010 | g179ux0jenetunl6swee0qzd3mkkwt2f6rtwx837 | g19rl4cm…a3773 | 1 GNOT | valid key, refused |`,
  ].join('\n');
  it('parses the markdown table, oldest first', () => {
    const t = parseThieves(md);
    expect(t.map((x) => x.seq)).toEqual([1, 2, 3]);
    expect(t[0]).toMatchObject({ source: 'attempt', caller: 'g179ux0jenetunl6swee0qzd3mkkwt2f6rtwx837', height: 1865010, kind: 'valid-key-refused', reason: 'valid key, refused', amountUgnot: 1_000_000n });
    expect(t[1]).toMatchObject({ source: 'request', amountUgnot: 500_000n, reason: 'valid key, refused: account sealed' });
    expect(t[2]).toMatchObject({ caller: B, kind: 'bad-signature', to: 'g19rl4cm…a3773' });
  });
  it('prefers recent_thieves from Render("ai") when present (full target)', () => {
    const ai = JSON.stringify({ recent_thieves: [
      { seq: 2, height: 11, caller: B, target: A, to: B, amount: 5, nonce: 1, verdict: 'valid key, refused', msg_hash: 'ab' },
      { seq: 1, height: 10, caller: B, target: A, to: B, amount: 5, nonce: 0, verdict: 'malformed input', msg_hash: 'cd' },
    ] });
    const t = parseThieves('', ai);
    expect(t.map((x) => x.seq)).toEqual([1, 2]);
    expect(t[1]).toMatchObject({ account: A, kind: 'valid-key-refused' });
    expect(t[0].kind).toBe('other');
  });
  it('empty hall and header-only pages give an empty list', () => {
    expect(parseThieves('# Hall of Thieves\n\nNo attempts yet.\n')).toEqual([]);
    expect(parseThieves('| # | kind | block | caller | to | amount | verdict |\n|---|---|---|---|---|---|---|')).toEqual([]);
  });
});

describe('rescues', () => {
  const md = [
    '| # | block | account | proof | SHA-256 root | commit | replaced |', '|---|---|---|---|---|---|---|',
    `| 2 | 1865200 | [g19rl4cm…a3773](/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:account/${A}) | ancestor | \`aaaaaaaa…bbbbbb\` | 1865190 | xpub cccccccc…dddddd |`,
    `| 1 | 1865100 | [g1jg8mtu…vsqf5](/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc:account/${B}) | xpub | \`eeeeeeee…ffffff\` | 1865090 | - |`,
  ].join('\n');
  it('parses the markdown table, oldest first, with full addresses from the links', () => {
    const r = parseRescues(md);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ seq: 1, account: B, status: 'xpub', height: 1865100, commitHeight: 1865090, root: 'eeeeeeee…ffffff' });
    expect(r[0].replaced).toBeUndefined();
    expect(r[1]).toMatchObject({ seq: 2, account: A, status: 'ancestor', replaced: 'xpub cccccccc…dddddd' });
  });
  it('empty log', () => {
    expect(parseRescues('# Rescues\n\nNo rescues yet.\n')).toEqual([]);
  });
});

describe('published key and account', () => {
  it('finds the first published account with a private key in Render("ai")', () => {
    expect(parsePublished('', AI)).toEqual({ address: A, pubHex: PUB, privHex: PRIV });
  });
  it('ignores unpublished accounts and malformed hex', () => {
    const ai = JSON.stringify({ published_accounts: [accountJson({ published: false }), accountJson({ priv: 'nothex', pub: 'zz' })] });
    expect(parsePublished('', ai)).toBeUndefined();
  });
  it('reads the markdown account page', () => {
    const md = `# Account ${A}\n\n## Published key (public on purpose)\n\n- public key: \`${PUB}\`\n- private key: \`${PRIV}\`\n- attempts recorded: 1\n`;
    expect(parsePublished(md)).toEqual({ address: A, pubHex: PUB, privHex: PRIV });
    expect(parsePublished('no keys here')).toBeUndefined();
  });
  it('finds the first published address in the markdown overview', () => {
    const md = `## Published keys\n\nThese private keys are public on purpose.\n\n- [${A}](/r/x/drillvault:account/${A}): 5 GNOT, unbound, 0 attempts\n\n## Recent outflows`;
    expect(publishedAddressFromOverview(md)).toBe(A);
    expect(publishedAddressFromOverview('## Recent outflows')).toBeUndefined();
  });
  it('reads ai/account JSON', () => {
    const out = (id: number) => ({ id, kind: 'request', from: A, to: B, amount: 1_000_000, req_height: 10, settle_height: 40, status: 'pending', reason: '', closed_height: 0, leaf: -1 });
    const ai = JSON.stringify({ height: 1, account: accountJson({ pending: [out(1), out(2)], pending_sum: 2_000_000, seal: { kind: 'xpub', final: false, height: 5, final_height: 25, root_sha256: 'ab', root_keccak256: 'cd', leaves_used: 1 } }) });
    const v = parseAccount(A, '', ai);
    expect(v).toMatchObject({ exists: true, balanceUgnot: 5_000_000n, pendingUgnot: 2_000_000n, pending: 2, bound: true, attempts: 3, refusedValid: 2 });
    expect(v.binding).toMatchObject({ kind: 'xpub', final: false, finalHeight: 25, rootSha: 'ab', rootKec: 'cd' });
    expect(v.pendingList).toEqual([
      { id: 1, to: B, amountUgnot: 1_000_000n, reqHeight: 10, settleHeight: 40 },
      { id: 2, to: B, amountUgnot: 1_000_000n, reqHeight: 10, settleHeight: 40 },
    ]);
    expect(v.published?.privHex).toBe(PRIV);
    expect(parseAccount(A, '', JSON.stringify({ account: accountJson() })).bound).toBe(false);
  });
  it('reads the markdown account page', () => {
    const md = `# Account ${A}\n\n| | (LIVE) |\n|---|---|\n| Free balance | 3 GNOT |\n| Pending outflows | 1.5 GNOT (2) |\n| Seal (coalqrc) | none: curve-key withdrawals wait 30 blocks, and the seed holder can still void them by sealing |\n`;
    expect(parseAccount(A, md)).toMatchObject({ exists: true, balanceUgnot: 3_000_000n, pendingUgnot: 1_500_000n, pending: 2, bound: false });
    expect(parseAccount(A, `# Account ${A}\n\nNo record for this address in this vault or in coalqrc.\n`).exists).toBe(false);
  });
});

describe('canary', () => {
  it('reads Render("ai")', () => {
    const ai = JSON.stringify({ realm: 'x', s1: { ctr: 0, pub: '02d083f80395ede02c56b05f5e7acadf6b84d906d2b37125b9a31a9b041434367e', addr: 'g1ex3fp2eh973e2j3dxmlt39e6fs8tu44zmtmade', recipe: 'r' }, escrow_ugnot: 3_000_000, total_funded_ugnot: 3_000_000, bank_ugnot: 3_000_000, funders: 1, demonstrated: false, trip_height: 0, singer: '', paid_out_ugnot: 0 });
    expect(parseCanary('', ai)).toMatchObject({ address: 'g1ex3fp2eh973e2j3dxmlt39e6fs8tu44zmtmade', escrowUgnot: 3_000_000n, funders: 1, demonstrated: false, tripHeight: 0 });
  });
  it('reads the markdown fallback', () => {
    const md = '# Coalmine canary\n\nSilent. Nobody has signed with S1 (LIVE).\n\n- address: `g1ex3fp2eh973e2j3dxmlt39e6fs8tu44zmtmade`\n- escrow: 3 GNOT\n';
    expect(parseCanary(md)).toMatchObject({ address: 'g1ex3fp2eh973e2j3dxmlt39e6fs8tu44zmtmade', escrowUgnot: 3_000_000n, demonstrated: false });
  });
});
