import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { commitHash } from '../lib/commit';

describe('commit hash matches p/qrc CommitHash (v3)', () => {
  it('is sha256(addr ascii || rootSha || rootKec || salt || sha256(pub||chain)), checked with node:crypto', () => {
    const addr = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
    const rs = '11'.repeat(32), rk = '55'.repeat(32), salt = '22'.repeat(32), pub = '02' + '33'.repeat(32), chain = '44'.repeat(32);
    const digest = createHash('sha256').update(Buffer.from(pub + chain, 'hex')).digest();
    const want = createHash('sha256').update(Buffer.concat([Buffer.from(addr, 'utf8'), Buffer.from(rs, 'hex'), Buffer.from(rk, 'hex'), Buffer.from(salt, 'hex'), digest])).digest('hex');
    expect(commitHash(addr, rs, rk, salt, pub, chain)).toBe(want);
  });
  it('matches the cross-language vector asserted in tools/rescue and gno/p/qrc', () => {
    expect(commitHash('g19rl4cm2hmr8afy4kldpxz3fka4jguq0a0u3773', 'aa'.repeat(32), 'bb'.repeat(32), 'cc'.repeat(32),
      '03e2e96c56f8029cb363056ed543a801f75cfb4526667d4c4c5374a20257a771af', '53b903923092b16614d9fc4ad3aedf4df81a8b7e7eebecd3a89a4ebbbae29a16'))
      .toBe('ed5d1f67cbe24573d653d2c7368f49ef1d224164b87b15e81a960dcac60eb26e');
  });
  it('rejects wrong lengths', () => {
    expect(() => commitHash('g1x', '11', '11', '22', '02', '44')).toThrow();
  });
});

import { parsePasted } from '../lib/rescueArgs';

describe('parsePasted', () => {
  it('reads the nested args_json the rescue tool prints', () => {
    const out = JSON.stringify({ address: 'g1x', call: 'gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc.Seal', args_json: JSON.stringify(['g1x', 'aa', 'bb', '0', 'cc', 'dd', 'ee']) });
    const r = parsePasted(out);
    expect(r.ok && r.value.fn).toBe('Seal');
    expect(r.ok && r.value.args.length).toBe(7);
  });
  it('reads commit output by h and keeps the salt', () => {
    const r = parsePasted(JSON.stringify({ h: 'ab', salt: 'cd', call: 'x.Commit', args_json: '["ab"]' }));
    expect(r.ok && r.value.args).toEqual(['ab']);
    expect(r.ok && r.value.extra.salt).toBe('cd');
  });
  it('refuses text that is not JSON', () => {
    expect(parsePasted('abandon abandon').ok).toBe(false);
  });
});
