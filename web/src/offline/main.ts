/**
 * coalmine-offline.html: the page a person opens with the internet switched off. It imports only the pure parts of
 * the engine (no fetch, no storage) and is bundled into one HTML file by scripts/build-offline.mjs, whose
 * Content-Security-Policy (default-src 'none', connect-src 'none') makes the browser itself block every request.
 */
import { derive, findIndex, isValidMnemonic, listAddresses, newMnemonic, normalizeMnemonic, type Keys } from '../engine/keys';
import { Lamport } from '../engine/lamport';
import { escalateArgs, realmPath, sealBundle, spendCall } from '../engine/seal';
import { feeUgnot, signTx } from '../engine/gnotx';
import { decodeRequest, encodeEscalate, encodeSeal, encodeTx, gnot, type MoveRequest } from '../engine/protocol';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error('missing element ' + id);
  return e as T;
};

const say = (id: string, text: string, bad = false) => {
  const e = $(id);
  e.textContent = text;
  e.className = 'msg' + (bad ? ' bad' : text ? ' ok' : '');
  e.hidden = !text;
};

/** Let the browser paint "working" before a one-to-two second computation. */
const later = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 30)));

function busy(btn: HTMLButtonElement, text: string, f: () => Promise<void>) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = text;
  return later().then(f).finally(() => { btn.disabled = false; btn.textContent = old; });
}

/** The seed lives in a form field only while it is needed, and is emptied afterwards. */
function takeSeed(id: string): string {
  const t = $<HTMLTextAreaElement>(id);
  const mn = normalizeMnemonic(t.value);
  if (!mn) throw new Error('Type your seed words first.');
  if (!isValidMnemonic(mn)) throw new Error('These words are not a valid seed phrase. Check each word and the order. (Nothing was sent anywhere.)');
  return mn;
}
const clearSeed = (id: string) => { $<HTMLTextAreaElement>(id).value = ''; };

function showOut(areaId: string, wrapId: string, text: string) {
  $<HTMLTextAreaElement>(areaId).value = text;
  $(wrapId).hidden = false;
  $(areaId).scrollIntoView({ block: 'nearest' });
}

function bundleFor(mn: string, index: number, fresh: boolean) {
  const keys = derive(mn, 0, index);
  const lam = new Lamport(keys.lamportSeed);
  const b = sealBundle(keys, lam);
  const siblings = listAddresses(mn, 5);
  return { keys, text: encodeSeal(b, { siblings, fresh }), b, siblings };
}

// ---------------------------------------------------------------- tabs

const TABS = ['new', 'old', 'move', 'esc'] as const;
function showTab(name: (typeof TABS)[number]) {
  for (const t of TABS) {
    $('p-' + t).hidden = t !== name;
    $('t-' + t).setAttribute('aria-selected', String(t === name));
  }
}
for (const t of TABS) $('t-' + t).addEventListener('click', () => showTab(t));

function netState() {
  const on = navigator.onLine;
  const e = $('net');
  e.textContent = on ? 'Your internet looks ON. Turn it off (airplane mode or unplug) before you type a seed.' : 'Your internet looks OFF. Good.';
  e.className = 'net ' + (on ? 'on' : 'off');
}
addEventListener('online', netState);
addEventListener('offline', netState);
netState();

// ---------------------------------------------------------------- copy

document.querySelectorAll<HTMLButtonElement>('button[data-copy]').forEach((b) => {
  b.addEventListener('click', async () => {
    const ta = $<HTMLTextAreaElement>(b.dataset.copy!);
    let ok = false;
    try { await navigator.clipboard.writeText(ta.value); ok = true; } catch { /* fall back below */ }
    if (!ok) { ta.focus(); ta.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } }
    b.textContent = ok ? 'Copied' : 'Select the text and copy it yourself';
    setTimeout(() => { b.textContent = 'Copy'; }, 2500);
  });
});

// ---------------------------------------------------------------- A. new account

let fresh: { mn: string; asked: number[] } | null = null;

$('new-gen').addEventListener('click', () => {
  const mn = newMnemonic();
  const words = mn.split(' ');
  // three different positions to check, in order
  const pos = new Set<number>();
  const rnd = crypto.getRandomValues(new Uint32Array(12));
  for (const r of rnd) { pos.add(r % 12); if (pos.size === 3) break; }
  for (let i = 0; pos.size < 3; i++) pos.add(i);
  fresh = { mn, asked: [...pos].sort((a, b) => a - b) };
  const ol = $('new-words');
  ol.replaceChildren(...words.map((w) => { const li = document.createElement('li'); li.textContent = w; return li; }));
  $('new-show').hidden = false;
  $('new-gen').hidden = true;
  $('new-out-wrap').hidden = true;
  $('new-quiz').replaceChildren(...fresh.asked.map((p) => {
    const l = document.createElement('label');
    l.textContent = `Word number ${p + 1} `;
    const i = document.createElement('input');
    i.type = 'text'; i.autocomplete = 'off'; i.spellcheck = false; i.setAttribute('autocapitalize', 'none'); i.dataset.pos = String(p);
    l.append(i);
    return l;
  }));
  say('new-msg', '');
});

$('new-check').addEventListener('click', () => {
  if (!fresh) return;
  const mn = fresh.mn;
  const words = mn.split(' ');
  const inputs = [...$('new-quiz').querySelectorAll<HTMLInputElement>('input')];
  const right = inputs.every((i) => i.value.trim().toLowerCase() === words[Number(i.dataset.pos)]);
  if (!right) { say('new-msg', 'Those words do not match. Look at your paper, check the numbers and try again. Use "Show the words again" if you need to.', true); return; }
  const btn = $<HTMLButtonElement>('new-check');
  void busy(btn, 'Working, about two seconds…', async () => {
    const r = bundleFor(mn, 0, true);
    $('new-words').replaceChildren(); // the words leave the page once confirmed
    $('new-show').hidden = true;
    fresh = null;
    $('new-addr').textContent = r.keys.address;
    showOut('new-out', 'new-out-wrap', r.text);
    say('new-msg', 'Done. The words are gone from this page. Your paper is now the only copy, so keep it safe.');
  });
});

$('new-again').addEventListener('click', () => {
  if (!fresh) return;
  $('new-words').replaceChildren(...fresh.mn.split(' ').map((w) => { const li = document.createElement('li'); li.textContent = w; return li; }));
});

// ---------------------------------------------------------------- B. an account I already have

const ACK_OLD = $<HTMLInputElement>('old-ack');
ACK_OLD.addEventListener('change', () => {
  $<HTMLTextAreaElement>('old-seed').disabled = !ACK_OLD.checked;
  $<HTMLButtonElement>('old-list').disabled = !ACK_OLD.checked;
});

let oldMn: string | null = null;

$('old-list').addEventListener('click', () => {
  const btn = $<HTMLButtonElement>('old-list');
  void busy(btn, 'Working…', async () => {
    try {
      oldMn = takeSeed('old-seed');
      clearSeed('old-seed');
      const addrs = listAddresses(oldMn, 5);
      $('old-addrs').replaceChildren(...addrs.map((a, i) => { const li = document.createElement('li'); li.textContent = `${a}${i === 0 ? '  (your first account)' : ''}`; return li; }));
      $('old-pick').hidden = false;
      say('old-msg', '');
    } catch (e) { say('old-msg', (e as Error).message, true); }
  });
});

$('old-go').addEventListener('click', () => {
  const btn = $<HTMLButtonElement>('old-go');
  void busy(btn, 'Working, about two seconds…', async () => {
    try {
      if (!oldMn) throw new Error('Type your seed words and press the first button again.');
      const addr = $<HTMLInputElement>('old-addr').value.trim();
      if (!/^g1[0-9a-z]{38}$/.test(addr)) throw new Error('Paste the address that Adena shows for the account. It starts with g1.');
      const idx = findIndex(oldMn, addr, 100);
      if (idx < 0) throw new Error('That address does not come from this seed phrase (I checked its first 100 accounts). If you added the account with "Import private key", it has no seed phrase and cannot be sealed. Pick an account that came from a seed.');
      const r = bundleFor(oldMn, idx, false);
      oldMn = null;
      $('old-pick').hidden = true;
      $('old-found').textContent = idx === 0 ? `${addr} is your first account.` : `${addr} is the account you added as number ${idx + 1}.`;
      showOut('old-out', 'old-out-wrap', r.text);
      say('old-msg', 'Done. The seed words are cleared from this page.');
    } catch (e) { say('old-msg', (e as Error).message, true); }
  });
});

// ---------------------------------------------------------------- C. move coins out

let request: MoveRequest | null = null;
/** leaf -> payload signed in THIS page session: a leaf never signs a second, different payload. */
const signedLeaves = new Map<string, string>();

$('mv-read').addEventListener('click', () => {
  try {
    request = decodeRequest($<HTMLTextAreaElement>('mv-req').value);
    const r = request;
    const rows: [string, string][] = [
      ['Network', r.chainId],
      ['Account that owns the coins', r.address],
      ['Account number, sequence', `${r.accountNumber}, ${r.sequence} (read from the chain by the site)`],
      ['Vault', `${r.consumer} (${realmPath(r.consumer, r.namespace)})`],
      ['Send the coins to', r.to],
      ['Amount', `${gnot(r.amount)} GNOT`],
      ['One-time key', `number ${r.leaf} of 64 (it can sign only this once)`],
      ['Fee, paid by the account', `${gnot(feeUgnot(r.gasWanted))} GNOT at most`],
    ];
    $('mv-sum').replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      return [dt, dd];
    }));
    $('mv-sign-wrap').hidden = false;
    say('mv-msg', r.chainId === 'gnoland-1' ? 'This request is for MAINNET: real GNOT. Read every line above before you sign.' : '', r.chainId === 'gnoland-1');
  } catch (e) {
    request = null;
    $('mv-sign-wrap').hidden = true;
    say('mv-msg', (e as Error).message, true);
  }
});

$('mv-sign').addEventListener('click', () => {
  const btn = $<HTMLButtonElement>('mv-sign');
  void busy(btn, 'Signing, about three seconds…', async () => {
    try {
      const r = request;
      if (!r) throw new Error('Read the request code first.');
      const payload = `${r.consumer}:${r.to}:${r.amount}`;
      const key = `${r.chainId}:${r.address}:${r.leaf}`;
      const prev = signedLeaves.get(key);
      if (prev !== undefined && prev !== payload) throw new Error(`One-time key ${r.leaf} already signed a different request in this page. Ask the site for a new request code. Never reuse a key for something else.`);
      const mn = takeSeed('mv-seed');
      const idx = findIndex(mn, r.address, 100);
      if (idx < 0) { throw new Error('These seed words do not make the account named in the request (I checked the first 100 accounts). Check the words and the request.'); }
      const keys: Keys = derive(mn, 0, idx);
      if (keys.address !== r.address) throw new Error('Internal check failed: the address does not match.');
      const lam = new Lamport(keys.lamportSeed);
      const call = spendCall(keys, lam, { chainId: r.chainId, namespace: r.namespace, consumer: r.consumer, to: r.to, amount: BigInt(r.amount), leaf: r.leaf });
      signedLeaves.set(key, payload);
      const tx = signTx({
        chainId: r.chainId, accountNumber: r.accountNumber, sequence: r.sequence, gasWanted: r.gasWanted,
        msgs: [{ kind: 'call', caller: keys.address, pkgPath: realmPath(r.consumer, r.namespace), func: call.fn, args: call.args }],
      }, keys.priv);
      clearSeed('mv-seed');
      showOut('mv-out', 'mv-out-wrap', encodeTx(tx));
      say('mv-msg', `Signed. One-time key ${r.leaf} is now used up. The seed words are cleared from this page. Copy the text below to the site.`);
    } catch (e) { say('mv-msg', (e as Error).message, true); }
  });
});

// ---------------------------------------------------------------- D. escalate

const ESC_WORD = $<HTMLInputElement>('esc-word');
ESC_WORD.addEventListener('input', () => {
  const ok = ESC_WORD.value.trim() === 'ESCALATE';
  $<HTMLTextAreaElement>('esc-seed').disabled = !ok;
  $<HTMLButtonElement>('esc-go').disabled = !ok;
});

$('esc-go').addEventListener('click', () => {
  const btn = $<HTMLButtonElement>('esc-go');
  void busy(btn, 'Working, about two seconds…', async () => {
    try {
      const mn = takeSeed('esc-seed');
      const addr = $<HTMLInputElement>('esc-addr').value.trim();
      if (!/^g1[0-9a-z]{38}$/.test(addr)) throw new Error('Paste the address that Adena shows for the leaked account.');
      const idx = findIndex(mn, addr, 100);
      if (idx < 0) throw new Error('That address does not come from this seed phrase (first 100 accounts checked).');
      const keys = derive(mn, 0, idx);
      const b = sealBundle(keys, new Lamport(keys.lamportSeed));
      const a = escalateArgs(keys, b);
      clearSeed('esc-seed');
      showOut('esc-out', 'esc-out-wrap', encodeEscalate({ address: b.address, kHex: a[1], cHex: a[2], account: 0, index: idx, rootSha: b.rootSha, rootKec: b.rootKec, salt32: b.salt32, h: b.h }));
      say('esc-msg', 'Done. This text holds the key m/44\'/118\'. Sending it publishes that key for ever. The seed words are cleared from this page.');
    } catch (e) { say('esc-msg', (e as Error).message, true); }
  });
});

showTab('new');
