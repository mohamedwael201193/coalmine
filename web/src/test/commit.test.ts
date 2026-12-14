import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { commitHash } from '../lib/commit';

describe('commit hash matches vaultcore.CommitHash', () => {
  it('is sha256(addr ascii || root || salt || sha256(pub||chain)), checked with node:crypto', () => {
    const addr = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
    const root = '11'.repeat(32), salt = '22'.repeat(32), pub = '02' + '33'.repeat(32), chain = '44'.repeat(32);
    const digest = createHash('sha256').update(Buffer.from(pub + chain, 'hex')).digest();
    const want = createHash('sha256').update(Buffer.concat([Buffer.from(addr, 'utf8'), Buffer.from(root, 'hex'), Buffer.from(salt, 'hex'), digest])).digest('hex');
    expect(commitHash(addr, root, salt, pub, chain)).toBe(want);
  });
  it('rejects wrong lengths', () => {
    expect(() => commitHash('g1x', '11', '22', '02', '44')).toThrow();
  });
});
