import { describe, expect, it } from 'vitest';
import { DRILL_NET, NETWORKS, realmNet, realmSourceUrl, realmUrl, sendBlock } from '../chain/networks';

// The drill (coaldrill3) is Onyx testnet only: gno/MAINNET.md, and the app never reads or sends it on mainnet.
describe('drill network pinning', () => {
  it('the drill is always read from testnet', () => {
    expect(DRILL_NET).toBe('testnet');
    expect(realmNet('drillvault', 'mainnet')).toBe('testnet');
    expect(realmNet('drillvault', 'testnet')).toBe('testnet');
  });
  it('every other realm follows the network switch', () => {
    for (const k of ['vault', 'qrc', 'canary', 'tipjar'] as const) {
      expect(realmNet(k, 'mainnet')).toBe('mainnet');
      expect(realmNet(k, 'testnet')).toBe('testnet');
    }
  });
  it('source and render links for the drill point at Onyx, even with the switch on mainnet', () => {
    expect(realmSourceUrl('mainnet', 'drillvault').startsWith(NETWORKS.testnet.gnoweb)).toBe(true);
    expect(realmUrl('mainnet', 'drillvault').startsWith(NETWORKS.testnet.gnoweb)).toBe(true);
    expect(realmSourceUrl('mainnet', 'vault').startsWith(NETWORKS.mainnet.gnoweb)).toBe(true);
  });
});

describe('sendBlock', () => {
  it('blocks every drill call on mainnet, with the testnet-only reason', () => {
    const why = sendBlock('mainnet', 'drillvault');
    expect(why).toMatch(/Onyx testnet only/);
  });
  it('lets drill calls through on testnet', () => {
    expect(sendBlock('testnet', 'drillvault')).toBeNull();
  });
  it('lets the production realms send on testnet and pauses every realm on mainnet', () => {
    for (const k of ['qrc', 'vault', 'canary', 'tipjar'] as const) {
      expect(sendBlock('testnet', k)).toBeNull();
      expect(sendBlock('mainnet', k)).toMatch(/paused/);
    }
  });
});
