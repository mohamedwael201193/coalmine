import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Nav } from '../ui/Nav';
import { Footer } from '../ui/landing/Closing';
import { Arrow, CopyButton, Notice, Skeleton, Tag } from '../ui/bits';
import { useNet } from '../ui/NetContext';
import { useChainStatus, useDrillKey, useThieves } from '../chain/queries';
import { NETWORKS, realmPath, txUrl } from '../chain/networks';
import { RELAYER_URL, submitAttempt } from '../chain/relayer';
import * as calls from '../chain/calls';
import { WalletProvider, useWallet } from '../app/wallet';
import { addressFromPub, freshAddress, pubFromPriv, randomNonce, signWithdraw, verifyWithdraw, type SignedWithdraw } from '../lib/signing';
import { GNO_ADDR_RE, shorten } from '../lib/format';
import { markVisitedTry } from '../app/Tabs';

export default function Try() {
  return <WalletProvider><TryPage /></WalletProvider>;
}

function TryPage() {
  const { net, setNet } = useNet();
  const w = useWallet();
  const qc = useQueryClient();
  const status = useChainStatus(net);
  const key = useDrillKey(net);
  const thieves = useThieves(net, 'drillvault');
  const chainId = status.data?.chainId || NETWORKS[net].chainId;

  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('1000000');
  const [nonce, setNonce] = useState('');
  useEffect(() => { setTo(freshAddress()); setNonce(randomNonce()); markVisitedTry(); }, []);

  const priv = key.data?.state === 'ok' ? key.data.data?.published.privHex : undefined;
  const derived = useMemo(() => {
    if (!priv) return null;
    try { const pub = pubFromPriv(priv); return { pub, addr: addressFromPub(pub) }; } catch { return null; }
  }, [priv]);
  const published = key.data?.state === 'ok' ? key.data.data?.published : undefined;
  const account = published?.address ?? derived?.addr;
  const mismatch = !!(derived && published?.address && published.address !== derived.addr);

  const [signed, setSigned] = useState<SignedWithdraw | null>(null);
  const [localOk, setLocalOk] = useState<boolean | null>(null);
  const [signErr, setSignErr] = useState<string | null>(null);
  useEffect(() => { setSigned(null); setLocalOk(null); }, [to, amount, nonce, priv, chainId]);

  const toValid = GNO_ADDR_RE.test(to);
  const amountValid = /^[1-9]\d{0,17}$/.test(amount);
  const nonceValid = /^[1-9]\d{0,17}$/.test(nonce);

  function sign() {
    setSignErr(null);
    if (!priv || !account || !derived) return;
    try {
      const s = signWithdraw(priv, { chainId, addr: account, to, amount, nonce });
      setSigned(s);
      setLocalOk(verifyWithdraw(derived.pub, s.hashHex, s.sigHex));
    } catch (e) { setSignErr((e as Error).message); }
  }

  const submit = useMutation({
    // `thief` = the address derived in this tab (the payout address above). The relayer only echoes it
    // and writes it into the tx memo: on chain, the caller of a relayed Attempt is the relayer.
    mutationFn: () => submitAttempt({ addr: account!, to, amount, nonce, sig64: signed!.sigHex, thief: to }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['thieves', net, 'drillvault'] }); },
  });
  const direct = useMutation({
    mutationFn: () => w.send(calls.attempt('drillvault', { addr: account!, to, amount, nonce, sig64: signed!.sigHex })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['thieves', net, 'drillvault'] }); },
  });

  const deployed = key.data?.state === 'ok';
  const relayerReason = !RELAYER_URL ? 'Submit is disabled: no relayer is configured for this build (VITE_RELAYER_URL is empty). Signing and local verification above are real and work without it.' : null;
  const result = submit.data;

  return (
    <>
      <Nav />
      <main className="cm-page cm-wrap" style={{ maxWidth: 980 }}>
        <div className="cm-top" style={{ marginBottom: 12 }}>
          <div>
            <h1 className="cm-display cm-h2">Try to steal it.</h1>
            <p className="cm-lead" style={{ marginTop: 12 }}>
              No wallet. The drill account's private key is below, in full. Your browser signs a withdrawal with it, the vault checks the signature on chain and answers.
            </p>
          </div>
          <div className="cm-seg" role="group" aria-label="Network">
            <button aria-pressed={net === 'testnet'} onClick={() => setNet('testnet')}>Testnet</button>
            <button aria-pressed={net === 'mainnet'} onClick={() => setNet('mainnet')}>Mainnet</button>
          </div>
        </div>

        {key.isLoading && <div className="cm-panel cm-panel__b"><Skeleton h={22} /><div style={{ height: 10 }} /><Skeleton h={22} w="70%" /></div>}
        {key.isError && <Notice tone="err">Could not read the drill vault from {NETWORKS[net].rpc}. Check your connection; this page retries every minute.</Notice>}
        {key.data?.state === 'not-deployed' && (
          <Notice>
            The drill vault is not deployed on {NETWORKS[net].label} yet ({realmPath('drillvault')}). There is no published key to show, so every step below stays disabled. Nothing here is simulated.
          </Notice>
        )}
        {deployed && !priv && <Notice>The drill vault is deployed, but its render does not show a private key yet. Steps stay disabled until it does.</Notice>}

        <ol style={{ listStyle: 'none', padding: 0, margin: '24px 0 0', display: 'grid', gap: 16 }}>
          <Step n={1} title="The published key" done={!!priv} tag={priv ? <Tag kind="LIVE" /> : undefined}>
            {priv && derived ? (
              <dl className="cm-kv">
                <dt>Private key</dt><dd className="cm-mono cm-break">{priv}</dd>
                <dt>Public key</dt><dd className="cm-mono cm-break">{derived.pub}</dd>
                <dt>Account</dt><dd className="cm-mono cm-break">{account}</dd>
                <dt>Check</dt>
                <dd>{mismatch ? <span style={{ color: 'var(--cm-rust)' }}>The address derived from this key differs from the one the realm names. Do not trust this page; open the realm directly.</span> : 'The address derived in your browser from this key matches the account the realm names.'}</dd>
              </dl>
            ) : <p className="cm-muted" style={{ margin: 0 }}>Waiting for the drill vault to publish a key.</p>}
          </Step>

          <Step n={2} title="Sign a withdrawal with it" done={!!signed && localOk === true}>
            <div className="cm-field"><label htmlFor="to">Send the coins to</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input id="to" className="cm-input" style={{ flex: '1 1 20rem' }} value={to} onChange={(e) => setTo(e.target.value.trim())} spellCheck={false} aria-invalid={!toValid} disabled={!priv} />
                <button type="button" className="cm-btn cm-btn--sm" onClick={() => setTo(freshAddress())} disabled={!priv}>New address</button>
              </div>
              <span className="cm-muted" style={{ fontSize: 13 }}>{toValid ? 'A fresh address generated in this tab. Its key is discarded; nothing moves anyway.' : 'Enter a valid g1... address.'}</span>
            </div>
            <div className="cm-field"><label htmlFor="amt">Amount in ugnot</label>
              <input id="amt" className="cm-input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.trim())} aria-invalid={!amountValid} disabled={!priv} />
            </div>
            <div className="cm-field"><label htmlFor="nonce">Nonce (integer)</label>
              <input id="nonce" className="cm-input" value={nonce} inputMode="numeric" aria-invalid={!nonceValid} onChange={(e) => setNonce(e.target.value.trim())} disabled={!priv} />
            </div>
            <button type="button" className="cm-btn cm-btn--primary" onClick={sign} disabled={!priv || !toValid || !amountValid || !nonceValid}><span>Sign with the published key</span><Arrow /></button>
            {signErr && <div style={{ marginTop: 12 }}><Notice tone="err">{signErr}</Notice></div>}
            {signed && (
              <dl className="cm-kv" style={{ marginTop: 18 }}>
                <dt>Message</dt><dd className="cm-mono cm-break">{signed.message}</dd>
                <dt>sha256</dt><dd className="cm-mono cm-break">{signed.hashHex}</dd>
                <dt>Signature</dt><dd className="cm-mono cm-break">{signed.sigHex} <CopyButton text={signed.sigHex} /></dd>
                <dt>Local check</dt>
                <dd>{localOk ? <span style={{ color: 'var(--cm-green)' }}>Valid. This signature verifies against the published public key, in your browser.</span> : <span style={{ color: 'var(--cm-rust)' }}>Did not verify.</span>}</dd>
              </dl>
            )}
          </Step>

          <Step n={3} title="Submit it to the vault" done={!!result?.ok}>
            <p className="cm-muted" style={{ marginTop: 0 }}>
              A relayer sends your signature to <span className="cm-mono">drillvault.Attempt</span> and pays the gas. Expected answer: the key is valid, the vault refuses, and the attempt appears in the Hall of Thieves.
            </p>
            <Notice>
              Relayed attempts are recorded on chain under the <strong>relayer's address</strong>, the same for everyone, because the realm records the caller. Your thief address (the payout address above, made in this tab) is only written in the transaction memo. To appear under your own address, submit from your own Adena wallet below.
            </Notice>
            <div style={{ height: 12 }} />
            <button type="button" className="cm-btn cm-btn--amber" disabled={!signed || !localOk || !!relayerReason || submit.isPending} onClick={() => submit.mutate()}>
              <span>{submit.isPending ? 'Submitting...' : 'Submit the attempt'}</span><Arrow />
            </button>
            {' '}
            {!w.session && w.installed && <button type="button" className="cm-btn" disabled={!signed || !localOk || !deployed} onClick={w.connect}><span>Connect Adena to submit as yourself</span></button>}
            {w.session && <button type="button" className="cm-btn" disabled={!signed || !localOk || !deployed || direct.isPending} onClick={() => direct.mutate()}><span>{direct.isPending ? 'Waiting for Adena...' : `Submit from my wallet (${shorten(w.session.address, 8, 6)})`}</span></button>}
            {!w.installed && <p className="cm-muted" style={{ fontSize: 14 }}>No Adena wallet detected in this browser; the relayer is the only submit path here.</p>}
            {direct.isError && <div style={{ marginTop: 12 }}><Notice tone="err">{(direct.error as Error).message}</Notice></div>}
            {direct.data && <div style={{ marginTop: 12 }}><Notice tone="ok">Adena sent the call from your own address.{direct.data.hash ? <> Transaction <a className="cm-link cm-mono cm-break" href={txUrl(net, direct.data.hash)} target="_blank" rel="noreferrer noopener">{direct.data.hash}</a>.</> : null}</Notice></div>}
            {relayerReason && <div style={{ marginTop: 12 }}><Notice>{relayerReason}</Notice></div>}
            {!relayerReason && !signed && <p className="cm-muted" style={{ fontSize: 14 }}>Sign first (step 2).</p>}
            {submit.isError && <div style={{ marginTop: 12 }}><Notice tone="err">{(submit.error as Error).message}</Notice></div>}
            {result && !result.ok && <div style={{ marginTop: 12 }}><Notice tone="err">The relayer reported an error: {result.error ?? 'unknown'}.</Notice></div>}
            {result?.ok && (
              <dl className="cm-kv" style={{ marginTop: 18 }}>
                <dt>Outcome</dt><dd>{result.outcome ?? 'recorded (the relayer did not return the verdict; read it in the Hall of Thieves)'}</dd>
                <dt>Recorded as</dt><dd className="cm-mono cm-break">{result.relayer ?? 'the relayer address'} (shared by every relayed attempt)</dd>
                {result.thief && <><dt>Your thief address</dt><dd className="cm-mono cm-break">{result.thief} (in the tx memo only)</dd></>}
                <dt>Transaction</dt>
                <dd className="cm-mono cm-break">{result.txHash ? <a className="cm-link" href={txUrl(net, result.txHash)} target="_blank" rel="noreferrer noopener">{result.txHash}</a> : 'not returned'}</dd>
                {result.height !== undefined && <><dt>Block</dt><dd className="cm-mono">{result.height}</dd></>}
                <dt>Next</dt><dd><Link className="cm-link" to="/app?tab=thieves">Find your entry in the Hall of Thieves</Link></dd>
              </dl>
            )}
          </Step>
        </ol>

        <section style={{ marginTop: 40 }} aria-labelledby="hall-h">
          <h2 id="hall-h" className="cm-display cm-h3" style={{ marginBottom: 12 }}>Hall of Thieves, latest first</h2>
          <div className="cm-panel cm-scroll-x">
            {thieves.data?.state === 'ok' && thieves.data.data.length > 0 ? (
              <table className="cm-table">
                <thead><tr><th>Block</th><th>Caller</th><th>Reason</th></tr></thead>
                <tbody>
                  {[...thieves.data.data].reverse().slice(0, 12).map((t, i) => (
                    <tr key={i}><td>{t.height ?? '--'}</td><td>{shorten(t.caller, 12, 8)}</td><td>{t.reason}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : <div className="cm-panel__b cm-muted">{thieves.data?.state === 'not-deployed' ? 'Not deployed yet.' : thieves.isLoading ? 'Reading the chain...' : 'No attempts yet.'}</div>}
          </div>
          <p className="cm-note"><Tag kind="LIVE" /> Read from the realm on {NETWORKS[net].label} every 15 seconds.</p>
        </section>
      </main>
      <Footer />
    </>
  );
}

function Step({ n, title, done, tag, children }: { n: number; title: string; done: boolean; tag?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="cm-panel">
      <div className="cm-panel__h">
        <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className={`cm-start__n ${done ? '' : ''}`} style={done ? { background: 'var(--cm-ink)', color: 'var(--cm-ground)' } : undefined} aria-hidden>{n}</span>
          <span>{title}</span>
        </span>
        {tag}
      </div>
      <div className="cm-panel__b">{children}</div>
    </li>
  );
}
