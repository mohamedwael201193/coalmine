/**
 * A calendar reminder (.ics) for "an unanswered thief's seal becomes final". Pure: the caller passes the time and the
 * measured block time. Lines end in CRLF and are folded at 75 bytes, as RFC 5545 asks.
 */
export interface ReminderInput {
  address: string;
  /** "mainnet" gets the two alarms; a testnet window is minutes long, so an alarm would only be noise. */
  net: 'mainnet' | 'testnet';
  netLabel: string;
  /** Blocks until the seal is final, when this is made. */
  blocksLeft: number;
  secondsPerBlock: number;
  /** Now, in ms since the epoch. */
  now: number;
  /** Link to the account's page. */
  url: string;
  finalHeight?: number;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** 20261216T093000Z */
export function icsUtc(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

export function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds a content line at 75 octets, continuing with a space; never splits a UTF-8 character. */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) { out.push(cur); cur = ''; bytes = 0; limit = 74; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function finalAtMs(i: Pick<ReminderInput, 'now' | 'blocksLeft' | 'secondsPerBlock'>): number {
  return i.now + Math.max(0, Math.round(i.blocksLeft * i.secondsPerBlock)) * 1000;
}

export function buildIcs(i: ReminderInput): string {
  const start = i.now;
  const end = Math.max(start + 60_000, finalAtMs(i));
  const short = `${i.address.slice(0, 8)}...${i.address.slice(-5)}`;
  const desc = `A seal on ${i.address} (${i.netLabel}) becomes final at about this time${i.finalHeight ? ` (block ${i.finalHeight})` : ''}. Until then, your seed phrase can still replace a seal you did not make. Open ${i.url}`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Coalmine//Seal reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:coalmine-${i.net}-${i.address}-${i.finalHeight ?? icsUtc(end)}@coalmine`,
    `DTSTAMP:${icsUtc(i.now)}`,
    `DTSTART:${icsUtc(start)}`,
    `DTEND:${icsUtc(end)}`,
    `SUMMARY:${icsEscape(`Coalmine: seal on ${short} becomes final`)}`,
    `DESCRIPTION:${icsEscape(desc)}`,
    `URL:${i.url}`,
  ];
  if (i.net === 'mainnet') {
    lines.push(
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Coalmine: check your account seal', 'TRIGGER;RELATED=START:PT12H', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Coalmine: the seal becomes final in 1 hour', 'TRIGGER;RELATED=END:-PT1H', 'END:VALARM',
    );
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

/** Browser download of the text as a file. */
export function downloadIcs(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
