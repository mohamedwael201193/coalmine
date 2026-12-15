import { describe, expect, it } from 'vitest';
import { chooseArtefact, TV1 } from '../lib/artefact';
import { bytesToHex } from '../lib/hex';

const PRIV = 'ab'.repeat(32);
const PUB = '02' + 'cd'.repeat(32);

// The hero must never show the recorded test vector while the drill key is still being read.
describe('hero key selection', () => {
  it('is empty (null) while the drill key is pending, even if a key was seen before', () => {
    expect(chooseArtefact({ pending: true, live: { privHex: PRIV, pubHex: PUB } })).toBeNull();
    expect(chooseArtefact({ pending: true, live: null })).toBeNull();
  });
  it('shows the live drill key once it arrives', () => {
    const a = chooseArtefact({ pending: false, live: { privHex: PRIV, pubHex: PUB } });
    expect(a?.source).toBe('live');
    expect(bytesToHex(a!.key)).toBe(PRIV);
    expect(a!.label).toMatch(/Onyx testnet/);
  });
  it('falls back to the recorded test vector only when the read has finished without a key', () => {
    const a = chooseArtefact({ pending: false, live: null });
    expect(a?.source).toBe('spec');
    expect(bytesToHex(a!.key)).toBe(TV1.masterPrivHex);
  });
  it('treats a malformed live key as a failed read', () => {
    const a = chooseArtefact({ pending: false, live: { privHex: 'not-hex', pubHex: PUB } });
    expect(a?.source).toBe('spec');
  });
});
