import { describe, expect, it } from 'vitest';
import { addWatched, alertText, evaluate, loadWatched, removeWatched, saveWatched, type SealSnap } from './watch';

const A = 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26';
const none: SealSnap = { bound: false, rootSha: '', rootKec: '', final: false, finalHeight: 0 };
const sealed = (s: string): SealSnap => ({ bound: true, rootSha: s.repeat(64), rootKec: s.repeat(64), final: false, finalHeight: 100 });
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe('watch', () => {
  it('first reading is a baseline and never alerts', () => {
    expect(evaluate(null, sealed('a')).change).toBeNull();
  });
  it('a seal appearing alerts once', () => {
    const v = evaluate(none, sealed('a'));
    expect(v.change).toBe('appeared');
    expect(evaluate(v.next, sealed('a')).change).toBeNull();
  });
  it('changed roots alert, the same roots (even when final) do not', () => {
    expect(evaluate(sealed('a'), sealed('b')).change).toBe('changed');
    expect(evaluate(sealed('a'), { ...sealed('a'), final: true }).change).toBeNull();
  });
  it('a seal that was already there when watching started is not news', () => {
    expect(evaluate(evaluate(null, sealed('a')).next, sealed('a')).change).toBeNull();
  });
  it('add and remove ignore bad and duplicate addresses', () => {
    let l = addWatched([], ' ' + A + ' ');
    expect(l).toHaveLength(1);
    expect(addWatched(l, A)).toHaveLength(1);
    expect(addWatched(l, 'g1short')).toHaveLength(1);
    l = removeWatched(l, A);
    expect(l).toHaveLength(0);
  });
  it('remembers per network and survives bad storage', () => {
    const s = mem();
    saveWatched(s, 'mainnet', [{ address: A, snap: sealed('a') }]);
    expect(loadWatched(s, 'mainnet')).toHaveLength(1);
    expect(loadWatched(s, 'testnet')).toHaveLength(0);
    s.setItem('coalmine.watch.v1', '{nonsense');
    expect(loadWatched(s, 'mainnet')).toEqual([]);
  });
  it('writes plain alert text', () => {
    expect(alertText(A, 'appeared').title).toMatch(/appeared/);
    expect(alertText(A, 'changed').body).toContain(A.slice(0, 8));
  });
});

import { alertSetup, randomTopic } from './watch';

describe('phone alerts', () => {
  it('makes a long topic of safe characters, different each time', () => {
    const a = randomTopic(), b = randomTopic();
    expect(a).toMatch(/^coalmine-[a-z0-9]{32}$/);
    expect(a).not.toBe(b);
  });
  it('skips biased bytes', () => {
    const t = randomTopic((n) => new Uint8Array(n).fill(255).map((_, i) => (i % 2 ? 255 : 3)));
    expect(t).toBe(`coalmine-${'d'.repeat(32)}`);
  });
  it('lists the exact settings for the workflow and the command', () => {
    const s = alertSetup(A, 'testnet', 'coalmine-abc');
    expect(s.subscribeUrl).toBe('https://ntfy.sh/coalmine-abc');
    expect(s.variables).toBe(`COALMINE_ADDR=${A}\nCOALMINE_NET=onyx`);
    expect(s.secret).toBe('NTFY_TOPIC=coalmine-abc');
    expect(s.command).toBe(`node tools/watch/watch.mjs --addr ${A} --net onyx --ntfy coalmine-abc`);
    expect(alertSetup(A, 'mainnet', 'x').variables).toContain('COALMINE_NET=mainnet');
  });
});
