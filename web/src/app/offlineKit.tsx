import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download } from 'lucide-react';
import { Code, Notice, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { NETWORKS, netLive, realmPath as appRealmPath, txUrl, NAMESPACE } from '../chain/networks';
import { parseAccount, parseQrcAccount, parseTipJarAccount } from '../chain/parse';
import * as chain from '../engine/chain';
import { decodeTx } from '../engine/gnotx';
import { decodeSealText, decodeTxText, encodeRequest, gnot, type MoveRequest, type SealExtra } from '../engine/protocol';
import type { SealBundle } from '../engine/seal';
import { payloadFingerprint, realmPath as engineRealm, type Consumer } from '../engine/seal';
import { feeUgnot } from '../engine/gnotx';
import { pickLeaf } from '../lib/leafLedger';
import { addressFromPub } from '../lib/signing';
import { GNO_ADDR_RE, gnotToUgnot, shorten, ugnotToGnot } from '../lib/format';

export const OFFLINE_FILE = '/coalmine-offline.html';

/** Gas limit put into a move request: measured spend 277M to 284M on Onyx, plus headroom. The fee is 1 ugnot per 1000 gas. */
export const MOVE_GAS = 330_000_000;

/** The three plain steps, with the download. `what` names the job on this page. */
export function OfflineGuide({ what, tab }: { what: string; tab: string }) {
  return (
    <section className="cm-card" aria-labelledby="og-h">
      <div className="cm-card__h"><h2 id="og-h">{what}, on your own computer</h2><Tag kind="LIVE">offline</Tag></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>A website must never see your seed words, and Adena does not hand out what a seal needs. So one small file does this part on your computer with the internet switched off. Your browser itself blocks every network request from it.</p>
        <ol className="cm-steps-list">
          <li><b>Save</b> the offline page to your computer.</li>
          <li><b>Turn off the internet</b>, then open the saved file and choose &ldquo;{tab}&rdquo;.</li>
          <li><b>Copy the text it gives you</b>, go back online and paste it here.</li>
        </ol>
        <div className="cm-act__go">
          <a className="cm-btn cm-btn--primary" href={OFFLINE_FILE} download="coalmine-offline.html"><Download size={18} aria-hidden />Download the offline page</a>
          <Link className="cm-btn" to="/practice">Practise first, with test coins<ArrowRight size={18} aria-hidden className="cm-go" /></Link>
        </div>
        <p className="cm-muted" style={{ margin: 0 }}>The file is about 110 KB and has no network access: its Content-Security-Policy (default-src &lsquo;none&rsquo;, connect-src &lsquo;none&rsquo;) is in the first lines of the file, where you can read it. Never type your seed words into a page that is online, this one included.</p>
      </div>
    </section>
  );
}

/** A textarea for the text from the offline page. Calls onBundle when it reads a seal. */
export function SealTextBox({ onBundle }: { onBundle: (b: SealBundle, extra: SealExtra) => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null);
  const read = (t: string) => {
    setText(t);
    if (!t.trim()) { setMsg(null); return; }
    try {
      const r = decodeSealText(t);
      setMsg({ bad: false, text: `Read the seal for ${shorten(r.bundle.address, 10, 6)}. The commit hash matches its values.` });
      onBundle(r.bundle, r.extra);
    } catch (e) { setMsg({ bad: true, text: (e as Error).message }); }
  };
  return (
    <div className="cm-field">
      <label className="cm-label" htmlFor="st-paste">Text from the offline page</label>
      <textarea id="st-paste" className="cm-input cm-paste" rows={4} value={text} spellCheck={false} placeholder="COALMINE-SEAL-1:…" onChange={(e) => read(e.target.value)} aria-describedby="st-paste-h" />
      <p id="st-paste-h" className={`cm-hint ${msg?.bad ? 'cm-hint--bad' : ''}`} role={msg ? 'status' : undefined}>{msg ? msg.text : 'It starts with COALMINE-SEAL-1. It holds only public values: no seed words, no private key.'}</p>
    </div>
  );
}

/** Reads the other accounts of the same seed from chain and says plainly what sealing exposes. */
export function SiblingCheck({ bundle, extra }: { bundle: SealBundle; extra: SealExtra }) {
  const { net } = useNet();
  const others = (extra.siblings ?? []).filter((a) => a !== bundle.address);
  const q = useQuery({
    queryKey: ['siblings', net, others.join(',')],
    enabled: others.length > 0,
    queryFn: async () => Promise.all(others.map(async (a) => ({ a, ugnot: await chain.balance(NETWORKS[net].rpc, a).catch(() => null) }))),
  });
  const holding = (q.data ?? []).filter((x) => x.ugnot !== null && x.ugnot > 0n);
  if (extra.fresh) {
    return <Notice tone="ok"><b>A new account made for sealing.</b> Its seed has no other account in use, so sealing publishes nothing that exposes anything else. Keep it that way: do not add more accounts under this seed in Adena.</Notice>;
  }
  return (
    <>
      <Notice>
        <b>Sealing publishes a value shared by every account made from this seed phrase.</b> After that, if the key of any one of them leaks, all of them are open. Move coins out of the other accounts first, or use a new account.
      </Notice>
      {q.isLoading && <p className="cm-muted" style={{ margin: 0 }}>Checking the other accounts of this seed on {NETWORKS[net].label}…</p>}
      {q.data && holding.length > 0 && (
        <Notice tone="err" role="alert">
          <b>These other accounts of the same seed hold coins:</b>
          <ul className="cm-steps-list" style={{ marginTop: 8 }}>{holding.map((x) => <li key={x.a}><span className="cm-mono">{x.a}</span>: {ugnotToGnot(x.ugnot!)} GNOT</li>)}</ul>
          Move their coins to a different seed before you seal. Sealing does not touch them, but it makes them as exposed as this one.
        </Notice>
      )}
      {q.data && holding.length === 0 && others.length > 0 && <p className="cm-muted" style={{ margin: 0 }}>Checked the first {others.length + 1} accounts of this seed on {NETWORKS[net].label}: none of the others holds coins there. <Tag kind="LIVE" /></p>}
    </>
  );
}

// ------------------------------------------------------------------- move coins

/**
 * Move coins out of a vault with a one-time key, with no install. The site reads the chain and writes a request
 * code; the offline page signs it; the site checks the signed text against the request and broadcasts it.
 */
export function MoveCoins({ consumer, from: defaultFrom }: { consumer: Consumer; from?: string }) {
  const { net } = useNet();
  const n = NETWORKS[net];
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amt, setAmt] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [req, setReq] = useState<{ r: MoveRequest; text: string; reused: boolean } | null>(null);
  const [signed, setSigned] = useState('');
  const [result, setResult] = useState<{ hash: string; height: number; vault?: string; burned?: boolean } | null>(null);

  const addr = from || defaultFrom || '';
  const fromOk = GNO_ADDR_RE.test(addr);
  const toOk = GNO_ADDR_RE.test(to) && to !== addr;
  const ug = gnotToUgnot(amt);
  const amtOk = ug !== null && ug > 0n;
  const why = !netLive(net) ? 'Mainnet is pending: the realms are not recorded as live on gnoland-1 yet.' : null;

  async function makeRequest() {
    setErr(null); setResult(null); setReq(null); setSigned(''); setBusy(true);
    try {
      const st = await chain.status(n.rpc);
      if (st.chainId !== n.chainId) throw new Error(`The node says it is ${st.chainId}, not ${n.chainId}. Nothing was prepared.`);
      const seal = parseQrcAccount(addr, await chain.qrender(n.rpc, appRealmPath('qrc'), `account/${addr}`));
      if (!seal.bound) throw new Error('This account is not sealed, so it has no one-time keys. Seal it first.');
      if (!seal.final) throw new Error(`The seal is still provisional until block ${seal.finalHeight}. One-time keys work only on a final seal. Try again after that block.`);
      let vaultUgnot: bigint;
      if (consumer === 'coaltipjar') vaultUgnot = parseTipJarAccount(await chain.qrender(n.rpc, appRealmPath('tipjar'), `account/${addr}`)).waitingUgnot ?? 0n;
      else vaultUgnot = parseAccount(addr, await chain.qrender(n.rpc, appRealmPath(consumer === 'coalmine3' ? 'vault' : 'drillvault'), `ai/account/${addr}`)).balanceUgnot ?? 0n;
      if (ug! > vaultUgnot) throw new Error(`${consumer} holds ${ugnotToGnot(vaultUgnot)} GNOT for this account. That is less than ${amt}.`);
      const acct = await chain.account(n.rpc, addr);
      const fee = feeUgnot(MOVE_GAS);
      if (!acct.exists || acct.ugnot < fee) throw new Error(`The account pays the fee, up to ${gnot(fee)} GNOT, and holds ${gnot(acct.ugnot)} GNOT. Send it a little GNOT from any wallet, then try again.`);
      const used = await chain.usedLeaves(n.rpc, engineRealm('coalqrc', NAMESPACE), addr);
      const fp = payloadFingerprint({ chainId: n.chainId, consumer, to, amount: ug! });
      const pick = pickLeaf(localStorage, `${n.chainId}:${addr}`, used, fp);
      const r: MoveRequest = { chainId: n.chainId, namespace: NAMESPACE, accountNumber: acct.accountNumber, sequence: acct.sequence, address: addr, consumer, to, amount: ug!.toString(), leaf: pick.leaf, gasWanted: MOVE_GAS };
      setReq({ r, text: encodeRequest(r), reused: pick.reused });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  async function sendSigned() {
    setErr(null); setBusy(true);
    try {
      if (!req) throw new Error('Make the request code first.');
      const tx = decodeTxText(signed);
      const d = decodeTx(tx);
      const r = req.r;
      const m = d.msgs[0];
      const fn = consumer === 'coaltipjar' ? 'Withdraw' : 'SpendLamport';
      if (d.msgs.length !== 1 || m.kind !== 'call') throw new Error('The signed text does not hold exactly one call.');
      if (m.caller !== r.address || addressFromPub(d.pubKeyHex) !== r.address) throw new Error('The signed text was made for another account than the request.');
      if (m.pkgPath !== engineRealm(consumer, r.namespace) || m.func !== fn) throw new Error('The signed text calls something else than the request.');
      if (m.args.length !== 8 || m.args[0] !== r.address || m.args[1] !== r.to || m.args[2] !== r.amount || m.args[3] !== String(r.leaf)) throw new Error('The signed text does not match the request (recipient, amount or key differ). Nothing was sent.');
      if (d.gasWanted !== r.gasWanted || d.signatures !== 1 || (m.sendUgnot ?? 0n) !== 0n) throw new Error('The signed text has unexpected fee or payment settings. Nothing was sent.');
      const res = await chain.broadcast(n.rpc, tx);
      const vault = consumer === 'coaltipjar'
        ? parseTipJarAccount(await chain.qrender(n.rpc, appRealmPath('tipjar'), `account/${r.address}`)).waitingUgnot
        : parseAccount(r.address, await chain.qrender(n.rpc, appRealmPath(consumer === 'coalmine3' ? 'vault' : 'drillvault'), `ai/account/${r.address}`)).balanceUgnot;
      const burned = chain.evalBool(await chain.qeval(n.rpc, engineRealm('coalqrc', NAMESPACE), `LeafUsed("${r.address}", ${r.leaf})`));
      setResult({ hash: res.hash, height: res.height, vault: vault === undefined ? undefined : ugnotToGnot(vault), burned });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  const form: ReactNode = (
    <div className="cm-grid cm-grid--2" style={{ gap: '16px 20px' }}>
      <div className="cm-field" style={{ marginTop: 0 }}>
        <label className="cm-label" htmlFor="mc-from">Sealed account that owns the coins</label>
        <input id="mc-from" className="cm-input" value={addr} placeholder="g1…" spellCheck={false} onChange={(e) => { setFrom(e.target.value.trim()); setReq(null); }} aria-invalid={addr !== '' && !fromOk} aria-describedby="mc-from-h" />
        <p id="mc-from-h" className={`cm-hint ${addr !== '' && !fromOk ? 'cm-hint--bad' : ''}`}>The address you sealed. It also pays the fee.</p>
      </div>
      <div className="cm-field" style={{ marginTop: 0 }}>
        <label className="cm-label" htmlFor="mc-to">Send them to</label>
        <input id="mc-to" className="cm-input" value={to} placeholder="g1…" spellCheck={false} onChange={(e) => { setTo(e.target.value.trim()); setReq(null); }} aria-invalid={to !== '' && !toOk} aria-describedby="mc-to-h" />
        <p id="mc-to-h" className={`cm-hint ${to !== '' && !toOk ? 'cm-hint--bad' : ''}`}>{to !== '' && to === addr ? 'Pick a different address: the old key of this one may be in a thief’s hands.' : 'A new address you control, not the one you are protecting.'}</p>
      </div>
      <div className="cm-field" style={{ marginTop: 0 }}>
        <label className="cm-label" htmlFor="mc-amt">Amount (GNOT)</label>
        <input id="mc-amt" className="cm-input" inputMode="decimal" value={amt} onChange={(e) => { setAmt(e.target.value.trim()); setReq(null); }} aria-invalid={amt !== '' && !amtOk} aria-describedby="mc-amt-h" />
        <p id="mc-amt-h" className={`cm-hint ${amt !== '' && !amtOk ? 'cm-hint--bad' : ''}`}>Up to 6 decimals.</p>
      </div>
    </div>
  );

  return (
    <div className="cm-act">
      {form}
      <div className="cm-act__go">
        <button type="button" className="cm-btn cm-btn--primary" disabled={!fromOk || !toOk || !amtOk || busy || !!why} onClick={makeRequest}>{busy && !req ? 'Reading the chain…' : '1. Make the request code'}<ArrowRight size={18} aria-hidden className="cm-go" /></button>
        {why && <span className="cm-act__blocked">{why}</span>}
      </div>
      {err && <Notice tone="err" role="alert">{err}</Notice>}
      {req && (
        <>
          <div className="cm-sunk">
            <p style={{ margin: 0 }}><b>Request code.</b> It asks to send <b>{gnot(req.r.amount)} GNOT</b> from {consumer} to <span className="cm-mono">{shorten(req.r.to, 10, 6)}</span> with one-time key <b>{req.r.leaf}</b> of 64, fee up to {gnot(feeUgnot(req.r.gasWanted))} GNOT paid by <span className="cm-mono">{shorten(req.r.address, 10, 6)}</span>. {req.reused ? 'This is the same request as before, so it reuses the same key.' : 'This key is now marked as handed out in this browser and will not be offered for anything else.'}</p>
          </div>
          <Code text={req.text} />
          <ol className="cm-steps-list">
            <li>Copy the code. Turn off the internet and open the offline page, then choose &ldquo;Move coins out&rdquo;.</li>
            <li>Paste it, check the plain-words summary, type your seed words and press Sign.</li>
            <li>Copy the text it gives you, go back online and paste it below.</li>
          </ol>
          <div className="cm-field">
            <label className="cm-label" htmlFor="mc-signed">Signed text from the offline page</label>
            <textarea id="mc-signed" className="cm-input cm-paste" rows={4} value={signed} spellCheck={false} placeholder="COALMINE-TX-1:…" onChange={(e) => setSigned(e.target.value)} />
          </div>
          <div className="cm-act__go">
            <button type="button" className="cm-btn cm-btn--primary" disabled={!signed.trim() || busy} onClick={sendSigned}>{busy ? 'Sending…' : '2. Check and send'}<ArrowRight size={18} aria-hidden className="cm-go" /></button>
            <span className="cm-act__blocked">The site checks that the signed text matches this request exactly before it sends anything.</span>
          </div>
        </>
      )}
      {result && (
        <Notice tone="ok" role="status">
          <b>Sent.</b> Block {result.height.toLocaleString('en-US')}, <a href={txUrl(net, result.hash)} target="_blank" rel="noreferrer noopener">open the transaction</a>.{' '}
          {result.vault !== undefined && <>{consumer} now holds {result.vault} GNOT for this account. </>}
          {result.burned ? `One-time key ${req?.r.leaf} is burned on chain and can never sign again.` : ''} <Tag kind="LIVE" />
        </Notice>
      )}
    </div>
  );
}
