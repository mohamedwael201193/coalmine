import { describe, expect, it } from 'vitest';
import { decodeAbci, decodeStatus, RealmNotDeployedError, RpcError } from '../chain/rpc';
import { utf8ToB64 } from '../lib/hex';
import { gnotToUgnot, ugnotToGnot } from '../lib/format';

const PKG = 'gno.land/r/g1x/vault';

describe('abci_query decoding', () => {
  it('decodes a successful render', () => {
    const body = { result: { response: { ResponseBase: { Error: null, Data: utf8ToB64('# Vault\nTripped: no'), Log: '' } } } };
    expect(decodeAbci(body, PKG)).toBe('# Vault\nTripped: no');
  });
  it('maps a real "package not found" answer to RealmNotDeployedError', () => {
    // Shape captured from rpc.onyx.testnets.gno.land on 2026-12-14.
    const body = { result: { response: { ResponseBase: {
      Error: { '@type': '/vm.InvalidPkgPathError' }, Data: null, Events: null,
      Log: '--= Error =--\nData: vm.InvalidPkgPathError{abciError:vm.abciError{}}\nMsg Traces:\n    0  .../errors.go:89 - package not found: gno.land/r/g1x/vault',
    } } } };
    expect(() => decodeAbci(body, PKG)).toThrow(RealmNotDeployedError);
  });
  it('turns other errors and malformed bodies into RpcError', () => {
    expect(() => decodeAbci({ error: { message: 'boom' } }, PKG)).toThrow(RpcError);
    expect(() => decodeAbci({ nope: 1 }, PKG)).toThrow(RpcError);
    const evalErr = { result: { response: { ResponseBase: { Error: { '@type': '/abci.StringError' }, Log: 'name RenderHome not declared' } } } };
    expect(() => decodeAbci(evalErr, PKG)).toThrow(RpcError);
  });
  it('handles multi-byte UTF-8 in renders', () => {
    const body = { result: { response: { ResponseBase: { Data: utf8ToB64('settle 30 blocks \u2248 105 s') } } } };
    expect(decodeAbci(body, PKG)).toBe('settle 30 blocks \u2248 105 s');
  });
});

describe('status decoding', () => {
  it('reads chain id, height and time', () => {
    const s = decodeStatus({ result: { node_info: { network: 'onyx-1' }, sync_info: { latest_block_height: '1864942', latest_block_time: '2026-12-14T23:10:44Z' } } });
    expect(s).toEqual({ chainId: 'onyx-1', height: 1864942, blockTime: '2026-12-14T23:10:44Z' });
  });
  it('rejects garbage', () => { expect(() => decodeStatus({})).toThrow(RpcError); });
});

describe('money formatting', () => {
  it('converts ugnot and GNOT without floating point', () => {
    expect(ugnotToGnot(1_500_000n)).toBe('1.5');
    expect(ugnotToGnot(1n)).toBe('0.000001');
    expect(ugnotToGnot(0n)).toBe('0');
    expect(gnotToUgnot('1.5')).toBe(1_500_000n);
    expect(gnotToUgnot('0.000001')).toBe(1n);
    expect(gnotToUgnot('1.0000001')).toBeNull();
    expect(gnotToUgnot('-1')).toBeNull();
    expect(gnotToUgnot('abc')).toBeNull();
  });
});

import { hexToB64 } from '../chain/rpc';
describe('hexToB64', () => {
  it('turns an Adena hex hash into the base64 the tx RPC wants (Onyx deposit b25e0b6f…)', () => {
    expect(hexToB64('b25e0b6f455efce59fea7a05a31d908ffb43ab50bdf7179460175b32c898dcdb')).toBe('sl4Lb0Ve/OWf6noFox2Qj/tDq1C99xeUYBdbMsiY3Ns=');
  });
});
