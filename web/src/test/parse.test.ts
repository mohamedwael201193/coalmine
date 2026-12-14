import { describe, expect, it } from 'vitest';
import { parseAccount, parseOverview, parsePublished, parseRescues, parseThieves } from '../chain/parse';

const A = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
const B = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5';
const PRIV = 'a'.repeat(64);
const PUB = '02' + 'b'.repeat(64);

// These fixtures are written to the formats in SPEC.md ("Render paths"); the live realm output is
// not available yet. They test the parsers only and are never shown in the UI.
describe('overview', () => {
  it('reads Render("ai") JSON with alias keys', () => {
    const ov = parseOverview('# x', JSON.stringify({ instance: 'DRILL', tripped: true, tripHeight: 123, total: '5000000', accounts: 2, thieves: [{}, {}, {}], rescues: 1, pending: 0, settleDelay: 30 }));
    expect(ov).toMatchObject({ instance: 'DRILL', tripped: true, tripHeight: 123, totalUgnot: 5_000_000n, accounts: 2, thieves: 3, rescues: 1, pending: 0, settleDelay: 30 });
  });
  it('reads markdown key/value lines', () => {
    const md = '# Drill vault (DRILL)\n- **Status**: tripped\n- **Trip height**: 1864950\n- **Total held**: 12.5 GNOT\n- **Accounts**: 4\n- **Thieves**: 9\n- **Pending**: 1\n';
    const ov = parseOverview(md);
    expect(ov.tripped).toBe(true);
    expect(ov.tripHeight).toBe(1864950);
    expect(ov.totalUgnot).toBe(12_500_000n);
    expect(ov.accounts).toBe(4);
    expect(ov.thieves).toBe(9);
    expect(ov.instance).toBe('DRILL');
  });
  it('leaves unknown fields undefined instead of inventing zeros', () => {
    const ov = parseOverview('# Vault\nnothing useful here');
    expect(ov.accounts).toBeUndefined();
    expect(ov.totalUgnot).toBeUndefined();
    expect(ov.tripped).toBeUndefined();
  });
  it('not-tripped text is armed, not tripped', () => {
    expect(parseOverview('- Status: not tripped').tripped).toBe(false);
  });
});

describe('hall of thieves', () => {
  it('parses a JSON array', () => {
    const t = parseThieves('', JSON.stringify({ thieves: [{ caller: A, height: 10, reason: 'valid key, refused', tx: 'x'.repeat(43) + '=' }, { thief: B, block: 11, reason: 'bad signature' }, { nothing: 1 }] }));
    expect(t).toHaveLength(2);
    expect(t[0]).toMatchObject({ caller: A, height: 10, kind: 'valid-key-refused' });
    expect(t[1]).toMatchObject({ caller: B, height: 11, kind: 'bad-signature' });
  });
  it('parses markdown table rows and skips separators', () => {
    const md = `| caller | height | reason |\n|---|---|---|\n| ${A} | 1865001 | valid key, refused |\n| ${B} | 1865007 | bad signature |\n`;
    const t = parseThieves(md);
    expect(t).toHaveLength(2);
    expect(t[0].caller).toBe(A);
    expect(t[0].height).toBe(1865001);
    expect(t[0].kind).toBe('valid-key-refused');
    expect(t[1].kind).toBe('bad-signature');
  });
  it('returns an empty list for an empty hall', () => {
    expect(parseThieves('# Hall of Thieves\n\nNo attempts yet.')).toEqual([]);
  });
});

describe('rescues', () => {
  it('parses status words', () => {
    const r = parseRescues(`- ${A} bound at 1865100 (provisional, by ${B})\n- ${B} final 1865200\n`);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ account: A, by: B, height: 1865100, status: 'provisional' });
    expect(r[1].status).toBe('final');
  });
});

describe('published key and account', () => {
  it('finds the private and public key in markdown', () => {
    const md = `Account: ${A}\nPrivate key (published): \`${PRIV}\`\nPublic key: \`${PUB}\`\n`;
    expect(parsePublished(md)).toEqual({ privHex: PRIV, pubHex: PUB, address: A });
  });
  it('finds them in JSON and rejects malformed hex', () => {
    expect(parsePublished('', JSON.stringify({ published: { address: A, privateKey: PRIV, publicKey: PUB } }))).toEqual({ privHex: PRIV, pubHex: PUB, address: A });
    expect(parsePublished('', JSON.stringify({ published: { privateKey: 'nothex' } }))?.privHex).toBeUndefined();
    expect(parsePublished('no keys here')).toBeUndefined();
  });
  it('reads an account page', () => {
    const v = parseAccount(A, `- Balance: 3000000 ugnot\n- Bound: no\n- Pending: 2\n`);
    expect(v).toMatchObject({ balanceUgnot: 3_000_000n, bound: false, pending: 2 });
  });
});
