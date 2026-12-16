import { describe, expect, it } from 'vitest';
import { buildIcs, finalAtMs, icsEscape, icsFold, icsUtc, type ReminderInput } from './reminder';

const base: ReminderInput = {
  address: 'g1ae4tram78uupm0zteed05hdq88f49sg52t5a26', net: 'mainnet', netLabel: 'Mainnet (gnoland-1)', blocksLeft: 21_600, secondsPerBlock: 4,
  now: Date.UTC(2026, 11, 16, 9, 30, 5), url: 'https://coalmine.example/app/rescue?address=g1x', finalHeight: 2_342_697,
};

describe('reminder.ics', () => {
  it('formats UTC stamps', () => { expect(icsUtc(base.now)).toBe('20261216T093005Z'); });
  it('computes the final time from blocks left times block time', () => {
    expect(finalAtMs(base)).toBe(base.now + 86_400_000);
    expect(icsUtc(finalAtMs(base))).toBe('20261217T093005Z');
  });
  it('uses CRLF everywhere and ends with one', () => {
    const t = buildIcs(base);
    expect(t.endsWith('\r\n')).toBe(true);
    expect(t.replace(/\r\n/g, '').includes('\n')).toBe(false);
    expect(t.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  });
  it('has UID, DTSTAMP, times and the link', () => {
    const t = buildIcs(base).replace(/\r\n /g, '');
    expect(t).toContain('UID:coalmine-mainnet-g1ae4tram78uupm0zteed05hdq88f49sg52t5a26-2342697@coalmine');
    expect(t).toContain('DTSTAMP:20261216T093005Z');
    expect(t).toContain('DTSTART:20261216T093005Z');
    expect(t).toContain('DTEND:20261217T093005Z');
    expect(t).toContain('URL:https://coalmine.example/app/rescue?address=g1x');
  });
  it('has the two alarms on mainnet and none on testnet', () => {
    const m = buildIcs(base);
    expect(m).toContain('TRIGGER;RELATED=START:PT12H');
    expect(m).toContain('TRIGGER;RELATED=END:-PT1H');
    expect(buildIcs({ ...base, net: 'testnet', blocksLeft: 40, secondsPerBlock: 3 })).not.toContain('VALARM');
  });
  it('folds long lines at 75 octets and escapes text', () => {
    for (const l of buildIcs(base).split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(icsFold('A'.repeat(200)).split('\r\n').every((l, i) => (i === 0 ? l.length === 75 : l.startsWith(' ') && l.length <= 75))).toBe(true);
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\;c\\\\d\\ne');
  });
});
