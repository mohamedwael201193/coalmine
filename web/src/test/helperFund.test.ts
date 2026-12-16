import { describe, expect, it } from 'vitest';
import * as calls from '../chain/calls';

const A = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
// [call, gas used on chain, storage deposit on chain in ugnot]: gno/V4_LIVE_TEST.md, gno/SPEC_KEYS.md
const measured: [string, calls.CallSpec, number, number][] = [
  ['Spend', calls.spend(A, A, 1n, '1', 0, []), 32_800_000, 348_900],
  ['Register 1', calls.registerKeys(A, 1, 1, 0, []), 29_600_000, 450_500],
  ['Register 64', calls.registerKeys(A, 1, 64, 0, []), 222_600_000, 1_256_300],
  ['Register 128', calls.registerKeys(A, 1, 128, 0, []), 418_700_000, 2_202_000],
  ['Revoke', calls.revokeKeys(A, 1, 0, []), 109_700_000, 700],
];

describe('one-off key funding', () => {
  for (const [name, spec, gas, deposit] of measured) {
    it(`${name}: the gas limit and the funding cover what the chain really took`, () => {
      expect(spec.gasWanted).toBeGreaterThan(gas);
      const fee = Math.ceil((gas * 1.1) / 1000) + 2;
      expect(Number(calls.helperFundUgnot(spec))).toBeGreaterThan((fee + deposit) * 1.1);
    });
  }
});
