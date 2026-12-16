/**
 * coalmine-offline.html: the page a person opens with the internet switched off. It imports only the pure parts of
 * the engine (no fetch, no storage) and is bundled into one HTML file by scripts/build-offline.mjs, whose
 * Content-Security-Policy (default-src 'none', connect-src 'none') makes the browser itself block every request.
 *   1. make recovery words  -> a text with the two roots (COALMINE-ROOTS-1)
 *   2. take my account back -> wallet phrase + recovery words -> seed proof text (COALMINE-SEAL-2)
 *   3. Escalate             -> the same, with the ancestor key (COALMINE-ESCALATE-2)
 */
import { derive, findIndex, isValidMnemonic, listAddresses, normalizeMnemonic } from '../engine/keys';
import { Lamport } from '../engine/lamport';
import { checkRecoveryWords, newRecoveryWords, pickQuizPositions, recoverySeed } from '../engine/recovery';
import { escalateBundle, sealBundle } from '../engine/seal';
import { encodeEscalate, encodeRoots, encodeSeal } from '../engine/protocol';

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

function takeWallet(id: string): string {
  const mn = normalizeMnemonic($<HTMLTextAreaElement>(id).value);
  if (!mn) throw new Error('Type your wallet seed words first.');
  if (!isValidMnemonic(mn)) throw new Error('These words are not a valid seed phrase. Check each word and the order. (Nothing was sent anywhere.)');
  return mn;
}
const clear = (id: string) => { $<HTMLTextAreaElement>(id).value = ''; };

function takeRecovery(id: string): string {
  const c = checkRecoveryWords($<HTMLTextAreaElement>(id).value);
  if (!c.ok) throw new Error(c.error);
  return c.words;
}

function showOut(areaId: string, wrapId: string, text: string) {
  $<HTMLTextAreaElement>(areaId).value = text;
  $(wrapId).hidden = false;
  $(areaId).scrollIntoView({ block: 'nearest' });
}

const TABS = ['new', 'take', 'esc'] as const;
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

function renderWords(listId: string, mn: string) {
  $(listId).replaceChildren(...mn.split(' ').map((w) => { const li = document.createElement('li'); li.textContent = w; return li; }));
}

// ---------------------------------------------------------------- 1. make recovery words

let fresh: { mn: string; asked: number[]; addr: string } | null = null;

$('new-gen').addEventListener('click', () => {
  const addr = $<HTMLInputElement>('new-addr').value.trim();
  if (!/^g1[0-9a-z]{38}$/.test(addr)) { say('new-msg', 'Paste the account address first. It starts with g1.', true); return; }
  const mn = newRecoveryWords();
  fresh = { mn, asked: pickQuizPositions(), addr };
  renderWords('new-words', mn);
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
  if (!inputs.every((i) => i.value.trim().toLowerCase() === words[Number(i.dataset.pos)])) {
    say('new-msg', 'Those words do not match. Look at your paper, check the numbers and try again. Use "Show the words again" if you need to.', true);
    return;
  }
  void busy($<HTMLButtonElement>('new-check'), 'Working, about a second', async () => {
    const lam = Lamport.createSync(recoverySeed(mn), fresh!.addr, 0);
    $('new-words').replaceChildren(); // the words leave the page once confirmed
    $('new-show').hidden = true;
    fresh = null;
    showOut('new-out', 'new-out-wrap', encodeRoots({ rootSha: lam.rootShaHex, rootKec: lam.rootKecHex, address: lam.addr, epoch: lam.epoch }));
    say('new-msg', 'Done. The words are gone from this page. Your paper is now the only copy, so keep it safe.');
  });
});

$('new-again').addEventListener('click', () => { if (fresh) renderWords('new-words', fresh.mn); });

// ---------------------------------------------------------------- 2 and 3: wallet phrase + recovery words

function makeRecoveryFor(prefix: 'tk' | 'es') {
  $(`${prefix}-mk`).addEventListener('click', () => {
    const mn = newRecoveryWords();
    $<HTMLTextAreaElement>(`${prefix}-rec`).value = mn;
    renderWords(`${prefix}-newwords`, mn);
    $(`${prefix}-newwrap`).hidden = false;
  });
}
makeRecoveryFor('tk');
makeRecoveryFor('es');

let tkMn: string | null = null;

$('tk-list').addEventListener('click', () => {
  void busy($<HTMLButtonElement>('tk-list'), 'Working', async () => {
    try {
      tkMn = takeWallet('tk-seed');
      clear('tk-seed');
      const addrs = listAddresses(tkMn, 5);
      $('tk-addrs').replaceChildren(...addrs.map((a, i) => { const li = document.createElement('li'); li.textContent = `${a}${i === 0 ? '  (your first account)' : ''}`; return li; }));
      $('tk-pick').hidden = false;
      say('tk-msg', '');
    } catch (e) { say('tk-msg', (e as Error).message, true); }
  });
});

$('tk-go').addEventListener('click', () => {
  void busy($<HTMLButtonElement>('tk-go'), 'Working, about two seconds', async () => {
    try {
      if (!tkMn) throw new Error('Type your wallet seed words and press the first button again.');
      const addr = $<HTMLInputElement>('tk-addr').value.trim();
      if (!/^g1[0-9a-z]{38}$/.test(addr)) throw new Error('Paste the address that Adena shows for the account. It starts with g1.');
      const idx = findIndex(tkMn, addr, 100);
      if (idx < 0) throw new Error('That address does not come from this seed phrase (I checked its first 100 accounts). An account added with "Import private key" has no seed phrase.');
      const rec = takeRecovery('tk-rec');
      const keys = derive(tkMn, 0, idx);
      const lam = Lamport.createSync(recoverySeed(rec), addr, 0);
      const b = sealBundle(keys, lam.rootShaHex, lam.rootKecHex);
      const sib = listAddresses(tkMn, 5);
      tkMn = null;
      $('tk-pick').hidden = true;
      clear('tk-rec');
      $('tk-newwrap').hidden = true;
      showOut('tk-out', 'tk-out-wrap', encodeSeal(b, { siblings: sib }));
      say('tk-msg', 'Done. The seed words are cleared from this page. This text is for the XPUB seed proof. It prepares the XPUB commit (h_xpub): commit that hash first, wait 5 blocks, then reveal.');
    } catch (e) { say('tk-msg', (e as Error).message, true); }
  });
});

const ESC_WORD = $<HTMLInputElement>('esc-word');
ESC_WORD.addEventListener('input', () => {
  const ok = ESC_WORD.value.trim() === 'ESCALATE';
  $<HTMLTextAreaElement>('es-seed').disabled = !ok;
  $<HTMLButtonElement>('es-go').disabled = !ok;
});

$('es-go').addEventListener('click', () => {
  void busy($<HTMLButtonElement>('es-go'), 'Working, about two seconds', async () => {
    try {
      const mn = takeWallet('es-seed');
      const addr = $<HTMLInputElement>('es-addr').value.trim();
      if (!/^g1[0-9a-z]{38}$/.test(addr)) throw new Error('Paste the address that Adena shows for the leaked account.');
      const idx = findIndex(mn, addr, 100);
      if (idx < 0) throw new Error('That address does not come from this seed phrase (first 100 accounts checked).');
      const rec = takeRecovery('es-rec');
      const keys = derive(mn, 0, idx);
      const lam = Lamport.createSync(recoverySeed(rec), addr, 0);
      // the ANCESTOR commit (tier 2): it binds k and c, so Commit(h) for this tier must land before Escalate
      const e = escalateBundle(keys, lam.rootShaHex, lam.rootKecHex);
      clear('es-seed'); clear('es-rec');
      $('es-newwrap').hidden = true;
      showOut('es-out', 'es-out-wrap', encodeEscalate(e));
      say('es-msg', 'Done. This text is for ESCALATE and holds the key m/44\'/118\'. It prepares the ANCESTOR commit (h_ancestor), not the xpub commit. Commit that hash first, wait 5 blocks, then Escalate. Sending it publishes that key for ever. The seed words are cleared from this page.');
    } catch (e) { say('es-msg', (e as Error).message, true); }
  });
});

showTab('new');
