import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react';
import { Brand } from '../ui/Brand';
import { CopyButton, NetSwitch, Notice, Skeleton, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { ActionTheatre, Receipt } from '../ui/theatre/ActionTheatre';
import { useStagedAction, type Stage } from '../ui/theatre/useStagedAction';
import { ThievesRows } from '../ui/landing/Sections';
import { WalletProvider, useWallet } from '../app/wallet';
import { useTx } from '../app/useTx';
import { useChainStatus, useDrillKey, useThieves } from '../chain/queries';
import { DRILL_NET, NETWORKS, realmPath, sendBlock, txUrl } from '../chain/networks';
import { RELAYER_URL, relayerStatus, submitAttempt, type AttemptResponse } from '../chain/relayer';
import * as calls from '../chain/calls';
import { TV1 } from '../lib/artefact';
import { addressFromPub, freshAddress, pubFromPriv, randomNonce, signWithdraw, verifyWithdraw, type SignedWithdraw } from '../lib/signing';
import { GNO_ADDR_RE, shorten } from '../lib/format';

const CH = [
  { id: 'key', name: 'The key' },
  { id: 'account', name: 'Whose it is' },
  { id: 'sign', name: 'Sign it' },
  { id: 'check', name: 'It is genuine' },
  { id: 'send', name: 'Send it' },
  { id: 'verdict', name: 'The verdict' },
  { id: 'hall', name: 'Hall of Thieves' },
  { id: 'why', name: 'Why it holds' },
] as const;
type ChId = (typeof CH)[number]['id'];

const RELAY: readonly Stage[] = [
  { key: 'relay', label: 'Sent to the relayer' },
  { key: 'chain', label: 'Included in a block' },
  { key: 'read', label: 'Verdict read back' },
];

export default function Try() {
  return <WalletProvider><Tour /></WalletProvider>;
}

function Tour() {
  const { net, setNet } = useNet();
  const { hash } = useLocation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const w = useWallet();
  // The practice drill is Onyx testnet only: its key, chain and Hall are read there whatever the switch says.
  const status = useChainStatus(DRILL_NET);
  const key = useDrillKey();
  const chainId = status.data?.chainId || NETWORKS[DRILL_NET].chainId;
  // Drill calls and the relayer never go to mainnet. Null when sending is allowed here.
  const sendOff = sendBlock(net, 'drillvault');

  const idx = Math.max(0, CH.findIndex((c) => c.id === hash.slice(1)));
  const ch = CH[idx];
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0]));
  useEffect(() => { setSeen((s) => new Set(s).add(idx)); document.title = `${ch.name} | Try to steal it | Coalmine`; }, [idx, ch.name]);
  const go = useCallback((i: number) => { if (i >= 0 && i < CH.length) nav(`/try#${CH[i].id}`); }, [nav]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role="dialog"]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight') go(idx + 1);
      if (e.key === 'ArrowLeft') go(idx - 1);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [idx, go]);
  useEffect(() => { window.scrollTo(0, 0); }, [idx]);

  // The key: the drill account's published key when the realm answers; otherwise a clearly labelled practice key.
  const livePriv = key.data?.state === 'ok' ? key.data.data?.published.privHex : undefined;
  const published = key.data?.state === 'ok' ? key.data.data?.published : undefined;
  const live = !!livePriv;
  const priv = livePriv ?? TV1.masterPrivHex;
  const derived = useMemo(() => { try { const pub = pubFromPriv(priv); return { pub, addr: addressFromPub(pub) }; } catch { return null; } }, [priv]);
  const account = (live ? published?.address : undefined) ?? derived?.addr;
  const mismatch = live && !!(derived && published?.address && published.address !== derived.addr);

  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('1000000');
  const [nonce, setNonce] = useState('');
  useEffect(() => { setTo(freshAddress()); setNonce(randomNonce()); }, []);
  const [signed, setSigned] = useState<SignedWithdraw | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const [signErr, setSignErr] = useState<string | null>(null);
  useEffect(() => { setSigned(null); setOk(null); }, [to, amount, nonce, priv, chainId]);
  const valid = { to: GNO_ADDR_RE.test(to), amount: /^[1-9]\d{0,17}$/.test(amount), nonce: /^[1-9]\d{0,17}$/.test(nonce) };
  const sign = () => {
    setSignErr(null);
    if (!account || !derived) return;
    try { const s = signWithdraw(priv, { chainId, addr: account, to, amount, nonce }); setSigned(s); setOk(verifyWithdraw(derived.pub, s.hashHex, s.sigHex)); }
    catch (e) { setSignErr((e as Error).message); }
  };

  // Sending: through the relayer (no wallet) or from the visitor's own Adena wallet.
  const st = useStagedAction(RELAY);
  const [res, setRes] = useState<AttemptResponse | null>(null);
  const send = () => st.run(async (advance) => {
    setRes(null);
    if (sendOff) return { kind: 'bad', word: 'Not sent', reason: sendOff };
    const r = await submitAttempt({ addr: account!, to, amount, nonce, sig64: signed!.sigHex, thief: to });
    if (!r.ok) return { kind: 'bad', word: 'Not sent', reason: `The relayer answered: ${r.error ?? 'no reason given'}.`, next: { label: 'Try again', onClick: () => { st.reset(); } } };
    setRes(r);
    if (!r.txHash) return { kind: 'unknown', reason: 'The relayer answered without a transaction hash.', check: () => { qc.invalidateQueries({ queryKey: ['thieves', DRILL_NET, 'drillvault'] }); go(6); } };
    await advance('chain');
    await advance('read');
    await qc.refetchQueries({ queryKey: ['thieves', DRILL_NET, 'drillvault'] }).catch(() => undefined);
    return { kind: 'held', word: 'Refused', sub: r.outcome ?? 'Nothing moved' };
  });
  const tx = useTx('Recorded');
  const canSend = live && !!signed && ok === true && !mismatch;
  // The relayer submits to one realm on one chain. Only offer it when that is the drill vault this page signs for.
  const relay = useQuery({ queryKey: ['relayer-status'], queryFn: ({ signal }) => relayerStatus(signal), enabled: !!RELAYER_URL, staleTime: 60_000, retry: 1 });
  const relayRealm = relay.data?.realm;
  const relayMatches = !sendOff && !!relayRealm && relayRealm === realmPath('drillvault') && relay.data?.chainId === NETWORKS[DRILL_NET].chainId;
  const relayReason = sendOff ? 'The relayer is off on Mainnet. It sends drill attempts to Onyx testnet only.'
    : !RELAYER_URL ? 'This build has no relayer address, so sending goes through your Adena wallet.'
    : relay.isLoading ? 'Checking which realm the relayer sends to.'
    : relay.isError ? 'The relayer did not answer (it sleeps when idle; reload in 30 seconds), so for now send from your Adena wallet.'
    : !relayMatches ? `The relayer still sends to ${relayRealm?.split('/').pop() ?? 'another realm'} on ${relay.data?.chainId ?? 'another chain'}, not ${realmPath('drillvault').split('/').pop()} on ${NETWORKS[DRILL_NET].chainId}, so it is switched off here until it is moved. Send from your Adena wallet instead.`
    : 'The relayer records the attempt under its own address and writes your payout address in the memo. The first send after a quiet spell wakes the relayer, which takes about 30 seconds.';

  const body: Record<ChId, ReactNode> = {
    key: (
      <>
        <Head kick="Chapter 1" title="Here is the private key." lead={live ? "This is the full secp256k1 private key of a funded vault account. It is printed by the realm itself, for anyone to read and use." : "On chain, the drill vault prints the full private key of a funded account for anyone to read. Until it answers, you practise on a public test key."} />
        {key.isLoading ? <Skeleton h={120} /> : (
          <div className="cm-card cm-card__pad" style={{ display: 'grid', gap: 14 }}>
            <div className="cm-row" style={{ justifyContent: 'space-between' }}>
              {live ? <Tag kind="LIVE">Live, coaldrill3 on Onyx testnet</Tag> : <Tag kind="RECORDED">Recorded test vector</Tag>}
              {live && <CopyButton text={priv} label="Copy the key" />}
            </div>
            {!live && (
              <Notice>
                {key.data?.state === 'not-deployed'
                  ? <>The drill vault is not on {NETWORKS[DRILL_NET].label} yet, so this walk uses BIP-32 test vector 1, a public practice key. Signing works the same way; sending waits for the realm.</>
                  : key.isError
                    ? <>The node did not answer, so this walk uses BIP-32 test vector 1, a public practice key, until it does.</>
                    : <>The drill vault answers but shows no key yet, so this walk uses BIP-32 test vector 1, a public practice key.</>}
              </Notice>
            )}
            <div className={`cm-keybytes ${live ? '' : 'cm-keybytes--practice'}`} aria-label={`Private key ${priv}`}>
              {priv.match(/../g)!.map((b, i) => <span key={i} aria-hidden>{b}</span>)}
            </div>
          </div>
        )}
      </>
    ),
    account: (
      <>
        <Head kick="Chapter 2" title="It really opens that account." lead="Your browser turns the key into its public key and address. If the address matches the account the realm names, the key is the real one." />
        <div className="cm-card cm-card__pad">
          {derived ? (
            <dl className="cm-kv">
              <dt>Public key</dt><dd className="cm-mono cm-break">{derived.pub}</dd>
              <dt>Address</dt><dd className="cm-mono cm-break">{derived.addr}</dd>
              <dt>The realm names</dt><dd className="cm-mono cm-break">{live ? (published?.address ?? 'No address in the render') : 'Practice key: no realm account'}</dd>
              <dt>Match</dt>
              <dd>{mismatch
                ? <span className="cm-verdict cm-verdict--thief">Different addresses</span>
                : live ? <span className="cm-verdict cm-verdict--held">Same address</span> : <span className="cm-verdict cm-verdict--wait">Checked once the realm is live</span>}</dd>
            </dl>
          ) : <Notice tone="err">This key could not be read as a secp256k1 key.</Notice>}
          {mismatch && <div style={{ marginTop: 14 }}><Notice tone="err">The key does not derive to the address the realm names. Open the realm directly instead of trusting this page.</Notice></div>}
        </div>
      </>
    ),
    sign: (
      <>
        <Head kick="Chapter 3" title="Sign a withdrawal with it." lead="Pick where the coins should go. Your browser signs the exact message the vault checks, with the published key." />
        <div className="cm-card cm-card__pad" style={{ display: 'grid', gap: 16 }}>
          <div className="cm-field">
            <label className="cm-label" htmlFor="t-to">Send the coins to</label>
            <div className="cm-row">
              <input id="t-to" className="cm-input" value={to} spellCheck={false} onChange={(e) => setTo(e.target.value.trim())} aria-invalid={!valid.to} aria-describedby="t-to-h" />
              <button type="button" className="cm-btn cm-btn--sm" onClick={() => setTo(freshAddress())}><RefreshCw size={16} aria-hidden />New address</button>
            </div>
            <p id="t-to-h" className={`cm-hint ${valid.to ? '' : 'cm-hint--bad'}`}>{valid.to ? 'A fresh address made in this tab. Its key is thrown away.' : 'A Gno address starts with g1 and has 40 characters.'}</p>
          </div>
          <div className="cm-grid cm-grid--2" style={{ gap: 16 }}>
            <div className="cm-field" style={{ marginTop: 0 }}>
              <label className="cm-label" htmlFor="t-amt">Amount in ugnot</label>
              <input id="t-amt" className="cm-input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.trim())} aria-invalid={!valid.amount} />
            </div>
            <div className="cm-field" style={{ marginTop: 0 }}>
              <label className="cm-label" htmlFor="t-n">Nonce</label>
              <input id="t-n" className="cm-input" inputMode="numeric" value={nonce} onChange={(e) => setNonce(e.target.value.trim())} aria-invalid={!valid.nonce} />
            </div>
          </div>
          <div className="cm-row">
            <button type="button" className="cm-btn cm-btn--primary" disabled={!derived || !valid.to || !valid.amount || !valid.nonce} onClick={() => { sign(); }}>{signed ? 'Sign again' : 'Sign with the published key'}</button>
            {signed && ok && <button type="button" className="cm-btn" onClick={() => go(3)}>See the check<ArrowRight size={18} aria-hidden className="cm-go" /></button>}
          </div>
          {signErr && <Notice tone="err">{signErr}</Notice>}
          {signed && (
            <div className="cm-sigflow">
              <div><b>Message</b><code>{signed.message}</code></div>
              <div><b>sha256</b><code>{signed.hashHex}</code></div>
              <div><b>Signature</b><code>{signed.sigHex}</code></div>
            </div>
          )}
        </div>
      </>
    ),
    check: (
      <>
        <Head kick="Chapter 4" title="The signature is genuine." lead="Your browser verifies the signature against the public key, the same check the realm runs. A normal wallet would accept it and pay." />
        <div className="cm-card cm-card__pad cm-bigverdict">
          {!signed ? <><span className="cm-stamp cm-stamp--wait"><span>Not signed yet</span></span><div><p>Sign a withdrawal first.</p><button type="button" className="cm-btn cm-btn--sm" onClick={() => go(2)}>Go to Sign it</button></div></>
            : ok ? <><span className="cm-stamp cm-stamp--held cm-stamp--in"><span>Valid</span></span><div><p style={{ margin: 0 }}>The signature verifies against <span className="cm-mono">{shorten(derived?.pub ?? '', 8, 6)}</span>. Anyone holding this key could make it.</p></div></>
              : <><span className="cm-stamp cm-stamp--thief cm-stamp--in"><span>Did not verify</span></span><div><p style={{ margin: 0 }}>This should not happen. Sign again.</p></div></>}
          {signed && <details className="cm-raw" style={{ gridColumn: '1 / -1' }}><summary>The signature in full</summary><pre className="cm-code">{signed.sigHex}<CopyButton text={signed.sigHex} /></pre></details>}
        </div>
      </>
    ),
    send: (
      <>
        <Head kick="Chapter 5" title="Send it to the vault." lead="The vault runs the same check on chain. Send it through the relayer, which pays the gas, or from your own Adena wallet so the attempt carries your address." />
        <div className="cm-card cm-card__pad" style={{ display: 'grid', gap: 16 }}>
          {!live && <Notice>Sending needs the drill vault on Onyx testnet. Everything up to here used the practice key, and sending waits for the realm.</Notice>}
          {live && !signed && <Notice>Sign a withdrawal first. <button type="button" className="cm-btn cm-btn--quiet cm-btn--sm" onClick={() => go(2)}>Go to Sign it</button></Notice>}
          <div className="cm-row">
            <button type="button" className="cm-btn cm-btn--primary" disabled={!canSend || !relayMatches || st.busy} onClick={send}>Send through the relayer<ArrowRight size={18} aria-hidden className="cm-go" /></button>
            {w.session
              ? <button type="button" className="cm-btn" disabled={!canSend || tx.busy || !!sendOff} onClick={() => tx.review(calls.attempt('drillvault', { addr: account!, to, amount, nonce, sig64: signed!.sigHex }))}>Send from {shorten(w.session.address, 6, 4)}</button>
              : !sendOff && (w.restoring
                ? <button type="button" className="cm-btn" disabled>Checking your wallet</button>
                : w.installed && <button type="button" className="cm-btn" onClick={w.connect} disabled={w.connecting}>{w.connecting ? 'Connecting' : 'Connect Adena to send as yourself'}</button>)}
          </div>
          <p className="cm-hint" style={{ fontSize: 15 }}>
            {relayReason}
          </p>
          <ActionTheatre
            title="Your theft attempt" from="Your browser" to="r/coaldrill3" stages={RELAY} idx={st.idx} outcome={st.outcome} startedAt={st.startedAt}
            onClose={() => st.reset()}
            receipt={res?.txHash ? (
              <Receipt heading="Attempt recorded" lines={[
                { k: 'Verdict', v: res.outcome ?? 'Refused' },
                { k: 'Recorded under', v: <span className="cm-mono">{res.relayer ? shorten(res.relayer, 8, 6) : 'The relayer'}</span> },
                ...(res.thief ? [{ k: 'Your address, in the memo', v: <span className="cm-mono">{shorten(res.thief, 8, 6)}</span> }] : []),
                { k: 'Block', v: res.height !== undefined ? res.height.toLocaleString('en-US') : 'Not returned' },
                { k: 'Transaction', v: <a className="cm-mono" href={txUrl(net, res.txHash)} target="_blank" rel="noreferrer noopener">{shorten(res.txHash, 10, 8)}</a> },
              ]} action={<button type="button" className="cm-btn cm-btn--sm" onClick={() => go(5)}>Read the verdict</button>} />
            ) : undefined}
          />
          {tx.node}
        </div>
      </>
    ),
    verdict: (
      <>
        <Head kick="Chapter 6" title="Valid key. Refused." lead="The vault agreed the signature was made with the real key, and still moved nothing. This drill vault is tripped, so withdrawals by curve key are closed." />
        <div className="cm-card cm-card__pad cm-bigverdict">
          <span className={`cm-stamp cm-stamp--held ${res ? 'cm-stamp--in' : ''}`}><span>Refused</span><small>{res ? 'Your attempt' : 'Every attempt'}</small></span>
          <div style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0 }}>{res?.outcome ? <>The realm answered: <b>{res.outcome}</b>.</> : 'Signing with a key the realm has published can never move coins. The realm records who tried, and the owner still has a way back in that the key cannot open.'}</p>
            {res?.note && <p className="cm-muted" style={{ margin: 0 }}>{res.note}</p>}
          </div>
        </div>
      </>
    ),
    hall: (
      <>
        <Head kick="Chapter 7" title="Every attempt is on the wall." lead="The Hall of Thieves is the realm's own record of refused attempts, read live from the chain." />
        <Hall />
      </>
    ),
    why: (
      <>
        <Head kick="Chapter 8" title="Why it holds." lead="Three rules turn a leaked key into a loud, harmless event." />
        <div className="cm-grid cm-grid--2">
          {[
            ['Withdrawals wait', 'Every withdrawal waits out a settle delay. Anything that trips the vault in that window voids it.'],
            ['The drill vault is tripped', 'In this drill vault curve-key withdrawals are closed, so Attempt records a valid signature and refuses it. In coalmine3 a leaked-key withdrawal is paid after the settle delay unless the seed holder seals first (the request is then voided) or the canary trips. A Request from a sealed account is refused outright and logged.'],
            ['The owner has a second key', 'A rescue binds the account to a Lamport root from the same mnemonic. Only a one-time Lamport signature moves the coins after that.'],
          ].map(([t, d]) => <div key={t} className="cm-card cm-card__pad"><h3 className="cm-display cm-h3" style={{ marginBottom: 8 }}>{t}</h3><p style={{ margin: 0 }} className="cm-muted">{d}</p></div>)}
        </div>
        <div className="cm-row">
          <Link className="cm-btn cm-btn--primary" to="/app">Open the app<ArrowRight size={18} aria-hidden className="cm-go" /></Link>
          <Link className="cm-btn" to="/judges">See the evidence</Link>
        </div>
      </>
    ),
  };

  return (
    <div className="cm-tour">
      <header className="cm-tour__top" data-dark>
        <Link to="/" aria-label="Coalmine home"><Brand dark /></Link>
        <Link to="/" className="cm-tour__exit"><ArrowLeft size={18} aria-hidden /><span>Back to site</span></Link>
        <p className="cm-tour__prog" aria-live="polite"><span>{idx + 1}/{CH.length}</span> · {ch.name}</p>
        <Link to="/app" className="cm-btn cm-btn--primary cm-btn--sm cm-tour__door">Open the app</Link>
      </header>
      <nav className="cm-tour__bar" style={{ '--n': CH.length } as React.CSSProperties} aria-label="Chapters">
        {CH.map((c, i) => <a key={c.id} href={`#${c.id}`} onClick={(e) => { e.preventDefault(); go(i); }} className={i === idx ? 'is-now' : seen.has(i) ? 'is-seen' : ''} aria-label={`${i + 1}. ${c.name}`} aria-current={i === idx ? 'step' : undefined} />)}
      </nav>
      <div className="cm-tour__body">
        <ol className="cm-rail" aria-label="Chapters">
          {CH.map((c, i) => (
            <li key={c.id}><a href={`#${c.id}`} onClick={(e) => { e.preventDefault(); go(i); }} className={seen.has(i) && i !== idx ? 'is-seen' : ''} aria-current={i === idx ? 'step' : undefined}><i>{i + 1}</i>{c.name}</a></li>
          ))}
        </ol>
        <main className="cm-ch" id="main" key={ch.id}>
          {net !== DRILL_NET && (
            <Notice>
              <b>Mainnet is selected, and the practice drill is on Onyx testnet only.</b> This walk reads and signs against the testnet drill. Sending is off here.{' '}
              <span style={{ display: 'inline-block', marginTop: 8 }}><NetSwitch net={net} setNet={setNet} /></span>
            </Notice>
          )}
          {body[ch.id]}
        </main>
      </div>
      <nav className="cm-tour__nav" aria-label="Chapter controls">
        <button type="button" className="cm-btn cm-btn--sm" onClick={() => go(idx - 1)} disabled={idx === 0}><ArrowLeft size={18} aria-hidden />Back</button>
        <span className="cm-tour__keys">Arrow keys move between chapters</span>
        {idx < CH.length - 1
          ? <button type="button" className="cm-btn cm-btn--primary cm-btn--sm cm-tour__next" onClick={() => go(idx + 1)}>Next: {CH[idx + 1].name}<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          : <Link className="cm-btn cm-btn--primary cm-btn--sm cm-tour__next" to="/app">Open the app<ArrowRight size={18} aria-hidden className="cm-go" /></Link>}
      </nav>
    </div>
  );
}

function Head({ kick, title, lead }: { kick: string; title: string; lead: string }) {
  return (
    <header style={{ display: 'grid', gap: 12 }}>
      <p className="cm-ch__kick">{kick}</p>
      <h1 className="cm-display">{title}</h1>
      <p className="cm-ch__lead">{lead}</p>
    </header>
  );
}

function Hall() {
  const { net } = useNet();
  const q = useThieves(net, 'drillvault');
  if (q.isLoading) return <Skeleton h={160} />;
  if (q.isError && !q.data) return <Notice tone="err">The node did not answer. The page asks again every 15 seconds.</Notice>;
  if (q.data?.state === 'not-deployed') return <Notice>The Hall of Thieves fills in once the drill vault is on {NETWORKS[DRILL_NET].label}.</Notice>;
  const rows = q.data?.state === 'ok' ? [...q.data.data].reverse().slice(0, 10) : [];
  if (!rows.length) return <div className="cm-card cm-empty"><h3 className="cm-display cm-h3">No one has tried yet.</h3><p>Your attempt would be the first entry.</p></div>;
  return (
    <section className="cm-card">
      <div className="cm-card__h"><h2>Latest attempts</h2><Tag kind="LIVE" /></div>
      <ThievesRows rows={rows} />
      <div className="cm-card__foot"><Link className="cm-btn cm-btn--sm" to="/app/activity/thieves?vault=drill">See every attempt</Link></div>
    </section>
  );
}
