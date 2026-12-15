import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Run `npm run build:offline` first (npm run build does). The test reads the file the site serves for download.
const html = readFileSync(resolve(__dirname, '../../public/coalmine-offline.html'), 'utf8');
const b64 = (s: string) => createHash('sha256').update(s, 'utf8').digest('base64');

describe('coalmine-offline.html', () => {
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
  const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? '';
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? '';

  it('forbids every network request in its own CSP', () => {
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|https?:|\*/);
  });
  it('allows exactly its own inline script and style, by hash', () => {
    expect(csp).toContain(`script-src 'sha256-${b64(script)}'`);
    expect(csp).toContain(`style-src 'sha256-${b64(style)}'`);
    expect(script.length).toBeGreaterThan(50_000);
  });
  it('has no external resources, no inline handlers or styles, no network or storage calls', () => {
    const markup = html.replace(script, '').replace(style, '');
    expect(markup).not.toMatch(/\s(src|href)\s*=/i);
    expect(markup).not.toMatch(/\son[a-z]+\s*=/i);
    expect(markup).not.toMatch(/\sstyle\s*=/i);
    expect(markup).not.toMatch(/<(link|iframe|img|object|embed|form)\b/i);
    expect(script).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts|localStorage|sessionStorage|indexedDB|document\.cookie/);
  });
  it('tells the user to save it, switch the internet off, then open it', () => {
    expect(html).toMatch(/Save this file/);
    expect(html).toMatch(/Turn off the internet/);
    expect(html).toMatch(/Open the saved file/);
    expect(html).toMatch(/Sealing publishes a value shared by every account made from this seed phrase/);
  });
  it('contains no seed phrase', () => {
    expect(html).not.toContain('abandon abandon abandon');
  });
});
