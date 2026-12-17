import { afterEach, describe, expect, it } from 'vitest';
import { CONNECT_CANCELLED, connectAdena, popupWithin } from '../chain/adena';
import { NETWORKS } from '../chain/networks';

const ADDR = 'g1connecttestaddress000000000000000000000';
const never = <T,>() => new Promise<T>(() => undefined);
const g = globalThis as unknown as { window?: { adena?: unknown } };

function mockAdena(o: { establish?: () => Promise<unknown>; switchNet?: () => Promise<unknown>; chainId?: string }) {
  g.window = {
    adena: {
      AddEstablish: o.establish ?? (async () => ({ code: 0, status: 'success' })),
      GetAccount: async () => ({ code: 0, status: 'success', data: { address: ADDR, chainId: o.chainId ?? NETWORKS.testnet.chainId } }),
      SwitchNetwork: o.switchNet ?? (async () => ({ code: 0, status: 'success' })),
      DoContract: async () => ({ code: 0, status: 'success' }),
    },
  };
}

// The Connect button shows "Connecting" while connectAdena is pending, so it must always settle.
describe('connectAdena never leaves the button stuck', () => {
  afterEach(() => { delete g.window; });

  it('connects when Adena is already on the right network', async () => {
    mockAdena({});
    await expect(connectAdena('testnet', 50)).resolves.toEqual({ address: ADDR, chainId: NETWORKS.testnet.chainId });
  });

  it('settles with a note when the network-switch popup is closed without an answer', async () => {
    mockAdena({ chainId: 'some-other-chain', switchNet: never });
    const s = await connectAdena('testnet', 50);
    expect(s.address).toBe(ADDR);
    expect(s.note).toMatch(/stayed on some-other-chain/);
  });

  it('settles with a note when the switch is rejected', async () => {
    mockAdena({ chainId: 'some-other-chain', switchNet: async () => ({ code: 4000, status: 'failure', type: 'SWITCH_NETWORK_REJECTED' }) });
    expect((await connectAdena('testnet', 50)).note).toMatch(/Switch Adena to/);
  });

  it('throws a clear message when the connect popup is rejected', async () => {
    mockAdena({ establish: async () => ({ code: 4000, status: 'failure', type: 'CONNECTION_REJECTED', message: 'User rejected' }) });
    await expect(connectAdena('testnet', 50)).rejects.toThrow(CONNECT_CANCELLED);
  });

  it('throws when the connect popup never answers', async () => {
    mockAdena({ establish: never });
    await expect(connectAdena('testnet', 50)).rejects.toThrow(CONNECT_CANCELLED);
  });

  it('popupWithin passes an answer through', async () => {
    await expect(popupWithin(Promise.resolve(7), 50, 'x')).resolves.toBe(7);
  });
});
