import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ExternalLink, RotateCcw } from 'lucide-react';
import { Nav } from '../ui/Nav';
import { useForcedNet } from '../ui/NetContext';
import { Footer } from '../ui/landing/Sections';
import { Code, CopyButton, Notice, Tag } from '../ui/bits';
import { NAMESPACE, NETWORKS, realmUrl, txUrl } from '../chain/networks';
import { RELAYER_URL } from '../chain/relayer';
import { hexToB64 } from '../chain/rpc';
import { ugnotToGnot, shorten } from '../lib/format';
import {
  COMMIT_AGE, DEPOSIT_UGNOT, PracticeRunner, STEPS, loadPractice, newPractice, relayerFundStatus, SELF_FUND_UGNOT,
  type PracticeState, type Scenario, type StepId, type TxRecord,
} from '../practice/run';

const TESTNET = NETWORKS.testnet;

const COPY: Record<StepId, { title: string; what: string }> = {
  fund: { title: 'Get test coins', what: 'The relayer sends a few test GNOT to your throwaway address. Test GNOT has no value.' },
  deposit: { title: 'Put 0.1 GNOT into the vault', what: 'coalvault holds the coins for this address.' },
  seal: { title: 'Seal your account', what: 'One transaction from the account. It reveals nothing about the wallet seed. The page made 24 recovery words for it in this tab.' },
  thief: { title: 'Now be the thief', what: 'Use the same account key, with a valid signature, and ask the vault for the coins. The transaction succeeds, nothing moves, and the Hall of Thieves records you.' },
  thiefseal: { title: 'The thief seals first', what: 'The leaked key seals your account with the thief\'s own 24 words. For a short while it looks like his.' },
  commit: { title: 'Commit to a seed proof', what: 'A fingerprint of your proof. It reveals nothing and fixes your place in line. It must be 5 blocks old before the proof.' },
  takeback: { title: 'Take the account back', what: 'Your wallet seed phrase proves the account is yours. That proof replaces the thief\'s seal while it is not final. This is the expensive step.' },
  spend: { title: 'Move the coins with a one-time key', what: 'Once your seal is final, a one-time key from your 24 words, signed in this browser, sends the coins to a fresh address.' },
  return: { title: 'Send the leftovers back', what: 'Whatever is left on the throwaway addresses goes back to the relayer, so the test coins can be used again.' },
};

const SCENARIO: Record<Scenario, { name: string; blurb: string; time: string }> = {
  first: { name: 'You sealed first', blurb: 'You seal in one transaction. A thief with your key is refused. Your words move the coins.', time: 'About 3 to 4 minutes. The thief is refused within a minute; most of the rest is the 40-block wait for your seal to become final.' },
  thief: { name: 'The thief sealed first', blurb: 'The thief seals your account. Your seed phrase takes it back. Your words move the coins.', time: 'About 3 to 4 minutes, mostly waiting for blocks: 5 for the commit, then 40 for the seal to become final.' },
};

/** Why a step waits for blocks, so a wait never looks like a hang. */
function waitWhy(id: StepId): string {
  if (id === 'spend') return 'Why wait? A new seal stays open to a seed-phrase challenge for a fixed number of blocks: 40 on the Onyx testnet (21,600, about 24 hours, on Mainnet). That window is what lets an owner throw out a thief who sealed first. Your one-time keys work once it closes. The page reads the chain every few seconds; nothing is stuck.';
  if (id === 'takeback') return 'Why wait? The seed proof must point at a commit that is a few blocks old, so nobody can copy the proof from a pending transaction and race it. The page reads the chain every few seconds.';
  return 'The page reads the chain every few seconds and continues by itself.';
}

function storyFrom(v: string | null): Scenario | null {
  return v === 'thief' ? 'thief' : v === 'owner' || v === 'first' ? 'first' : null;
}

/** Hex hashes (the relayer reports hex) become the base64 the explorer link wants. */
const linkHash = (h: string) => (/^[0-9a-f]{64}$/i.test(h) ? hexToB64(h) : h);
const g = (u?: string | number | bigint | null) => (u === undefined || u === null || u === '' ? '?' : ugnotToGnot(BigInt(u)));

function TxLine({ rec, label }: { rec?: TxRecord; label?: string }) {
  if (!rec) return null;
  return (
    <dl className="cm-kv" style={{ margin: 0 }}>
      <dt>{label ?? 'Transaction'}</dt>
      <dd><a href={txUrl('testnet', linkHash(rec.hash))} target="_blank" rel="noreferrer noopener" className="cm-mono">{shorten(rec.hash, 10, 8)}<ExternalLink size={14} aria-hidden style={{ display: 'inline', marginLeft: 6 }} /></a></dd>
      {rec.height > 0 && <><dt>Block</dt><dd className="cm-num">{rec.height.toLocaleString('en-US')}</dd></>}
      {rec.gasUsed > 0 && <><dt>Gas</dt><dd className="cm-num">{rec.gasUsed.toLocaleString('en-US')} used{rec.gasWanted ? `, ${rec.gasWanted.toLocaleString('en-US')} asked` : ''}{rec.feeUgnot ? `, fee ${g(rec.feeUgnot)} GNOT` : ''}</dd></>}
      {rec.recovered && <><dt>Note</dt><dd>This page was reloaded while it was being sent and found it on chain afterwards.</dd></>}
    </dl>
  );
}

function Readback({ step, s }: { step: StepId; s: PracticeState }) {
  const r = s.read;
  const line = (k: string, v: string) => <><dt>{k}</dt><dd>{v}</dd></>;
  let rows: React.ReactNode = null;
  if (step === 'fund' && r.fund) rows = line('Balance read from the chain', `${g(r.fund.balance as string)} GNOT`);
  if (step === 'deposit' && r.deposit) rows = <>{line('Vault holds for you', `${g(r.deposit.vault as string)} GNOT`)}{line('Your wallet balance', `${g(r.deposit.wallet as string)} GNOT`)}</>;
  if (step === 'commit' && r.commit) rows = <>{line('coalseal saw the commit at block', String(r.commit.height ?? '?'))}{line('The proof may be sent from block', String(r.commit.revealFrom ?? '?'))}</>;
  if ((step === 'seal' || step === 'thiefseal' || step === 'takeback') && r[step]) {
    const q = r[step];
    rows = <>{line('Seal kind', String(q.kind ?? '?'))}{line('Whose words', q.mine ? 'yours' : 'the thief\'s')}{line('Final at block', `${q.finalHeight ?? '?'} (${q.final ? 'already final' : 'not final yet'}; testnet windows are short, on mainnet this takes about ${step === 'takeback' ? '80 minutes' : '24 hours'})`)}</>;
  }
  if (step === 'thief' && r.thief) {
    rows = <>
      {line('Vault balance before', `${g(r.thief.balanceBefore as string)} GNOT`)}
      {line('Vault balance after', `${g(r.thief.balanceAfter as string)} GNOT. Nothing moved.`)}
      {line('Waiting requests', String(r.thief.pending ?? 0))}
      {s.hall && <>{line('Hall of Thieves row', `#${s.hall.seq ?? '?'} at block ${s.hall.height ?? '?'}`)}{line('Verdict', s.hall.verdict)}</>}
      {!s.hall && line('Hall of Thieves row', 'not in the vault’s recent list yet; open the Hall below')}
    </>;
  }
  if (step === 'spend' && r.spend && r.spendBefore) {
    rows = <>
      {line('Vault, before / after', `${g(r.spendBefore.vault as string)} / ${g(r.spend.vaultAfter as string)} GNOT`)}
      {line('Fresh address, before / after', `${g(r.spendBefore.payout as string)} / ${g(r.spend.payoutAfter as string)} GNOT`)}
      {line('One-time key', `number ${r.spend.leaf}, burned on chain: ${r.spend.leafBurned ? 'yes' : 'no'}`)}
    </>;
  }
  if (step === 'return' && (r.returnFinal || r.return)) {
    rows = r.return?.skipped ? line('Note', String(r.return.skipped)) : <>
      {line('Sent back from the fresh address', `${g(r.returnPayout?.sent as string)} GNOT`)}
      {line('Sent back from the throwaway account', `${g(r.returnAccount?.sent as string)} GNOT`)}
      {r.returnFinal && line('Left on the two addresses', `${g(r.returnFinal.account as string)} and ${g(r.returnFinal.payout as string)} GNOT`)}
    </>;
  }
  if (!rows) return null;
  return <dl className="cm-kv" style={{ margin: 0 }}>{rows}</dl>;
}

export default function Practice() {
  // The practice always runs on the Onyx testnet: show that network in the nav too, without changing the visitor's choice.
  useForcedNet('testnet');
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const runner = useRef<PracticeRunner | null>(null);
  const cfg = useMemo(() => ({ rpc: TESTNET.rpc, namespace: NAMESPACE, relayerUrl: RELAYER_URL }), []);
  const [showSeed, setShowSeed] = useState(false);
  const [params] = useSearchParams();
  const asked = storyFrom(params.get('story'));
  const [pick, setPick] = useState<Scenario>(() => asked ?? 'first');

  useEffect(() => { document.title = 'Practice sealing | Coalmine'; }, []);
  useEffect(() => {
    const saved = loadPractice(sessionStorage);
    if (saved && saved.done.length > 0 && !runner.current) {
      runner.current = new PracticeRunner(cfg, sessionStorage, saved);
      runner.current.subscribe(tick);
      tick();
    }
    return () => runner.current?.cancel();
  }, [cfg]);

  const fund = useQuery({ queryKey: ['fundstatus'], enabled: !!RELAYER_URL, queryFn: () => relayerFundStatus(RELAYER_URL!), refetchInterval: 20_000 });

  const begin = (manual: boolean) => {
    const r = new PracticeRunner(cfg, sessionStorage, newPractice(TESTNET.chainId, pick));
    if (manual) r.chooseManualFunding();
    runner.current = r;
    r.subscribe(tick);
    r.start();
    tick();
  };

  const r = runner.current;
  const s = r?.state;
  const ph = r?.phase;
  const steps = r ? r.steps : STEPS[pick];
  const grantsOut = !!RELAYER_URL && fund.data !== undefined && fund.data !== null && (fund.data.remainingToday <= 0 || fund.data.remainingByBalance === 0);
  const relayerWhy = !RELAYER_URL ? 'This site has no relayer set up, so it cannot hand out test coins.' : fund.isError || fund.data === null ? 'The relayer does not answer right now.' : grantsOut ? 'The relayer has no test coins to give right now (daily limit or balance).' : null;
  const done = !!s && r && s.done.length === r.steps.length;
  const totalCost = useMemo(() => {
    if (!s || !done) return null;
    const start = BigInt((s.read.fund?.balance as string) ?? '0');
    const back = BigInt((s.read.returnPayout?.sent as string) ?? '0') + BigInt((s.read.returnAccount?.sent as string) ?? '0');
    let fees = 0n;
    for (const t of Object.values(s.tx)) if (t?.feeUgnot) fees += BigInt(t.feeUgnot);
    return { start, back, spent: start - back, fees };
  }, [s, done]);

  const stepState = (id: StepId): 'done' | 'now' | 'todo' | 'error' => {
    if (s?.done.includes(id)) return 'done';
    if (ph && 'step' in ph && ph.step === id) return ph.kind === 'error' ? 'error' : 'now';
    return 'todo';
  };

  return (
    <>
      <Nav />
      <main id="main">
        <section className="cm-sec cm-sec--dark cm-sec--coal" data-dark style={{ paddingTop: 'calc(var(--cm-nav-h) + 48px)', paddingBottom: 56 }} aria-labelledby="pr-h">
          <div className="cm-wrap" style={{ display: 'grid', gap: 16 }}>
            <Tag kind="LIVE">Testnet only</Tag>
            <h1 id="pr-h" className="cm-display cm-h1" style={{ fontSize: 'clamp(2.2rem, 5vw, 4rem)' }}>Watch a theft get refused.</h1>
            <p className="cm-lead" style={{ maxWidth: '44rem' }}>No wallet and no real money. Pick a story, press start, and watch real Onyx testnet transactions refuse a thief.</p>
          </div>
        </section>

        <section className="cm-sec cm-sec--grid" style={{ paddingTop: 40, paddingBottom: 64 }}>
          <div className="cm-wrap" style={{ display: 'grid', gap: 22, maxWidth: 940 }}>
            {!r && (
              <section className="cm-card" aria-labelledby="pr-start">
                <div className="cm-card__h"><h2 id="pr-start">Start</h2><Tag kind="LIVE" /></div>
                <div className="cm-card__pad cm-act">
                  <div className="cm-seg" role="group" aria-label="Which story">
                    {(Object.keys(SCENARIO) as Scenario[]).map((k) => <button key={k} type="button" aria-pressed={pick === k} onClick={() => setPick(k)}>{SCENARIO[k].name}</button>)}
                  </div>
                  <p style={{ margin: 0 }}><b>{SCENARIO[pick].blurb}</b></p>
                  <p className="cm-muted" style={{ margin: 0 }}>{SCENARIO[pick].time}</p>
                  <details className="cm-more">
                    <summary>How the testnet relayer works</summary>
                    <p>The page makes a throwaway account in this tab and shows you its words. The relayer sends it {fund.data ? `${g(fund.data.amountUgnot)} ` : 'a few '}test GNOT; most of it becomes fees and storage deposits the realms keep, and the leftover goes back at the end. The relayer refuses mainnet. Every step shows its block, its transaction and what the chain says afterwards.</p>
                  </details>
                  <p className="cm-label" style={{ margin: 0 }}>The steps</p>
                  <ol className="cm-steps-list">{steps.map((id) => <li key={id}><b>{COPY[id].title}.</b> {COPY[id].what}</li>)}</ol>
                  <div className="cm-act__go">
                    <button type="button" className="cm-btn cm-btn--primary" disabled={!!relayerWhy} onClick={() => begin(false)}>Start the practice run<ArrowRight size={18} aria-hidden className="cm-go" /></button>
                    {relayerWhy
                      ? <><span className="cm-act__blocked">{relayerWhy}</span><button type="button" className="cm-btn" onClick={() => begin(true)}>Fund it myself</button></>
                      : <button type="button" className="cm-btn cm-btn--quiet" onClick={() => begin(true)}>I will fund it myself</button>}
                  </div>
                  {RELAYER_URL && fund.data && <p className="cm-muted" style={{ margin: 0 }}>The relayer can give {Math.min(fund.data.remainingToday, fund.data.remainingByBalance ?? fund.data.remainingToday)} more grants today. One grant per address. <Tag kind="LIVE" /></p>}
                  <Notice>This page works on the Onyx testnet whatever network you chose elsewhere on the site. A reload keeps your progress while this tab is open. Short on time? <a href="/#mainnet-proof">See the recorded Mainnet proof</a>.</Notice>
                </div>
              </section>
            )}

            {r && s && (
              <>
                {asked && asked !== s.scenario && !done && (
                  <Notice role="status">
                    <b>You opened the story &ldquo;{SCENARIO[asked].name}&rdquo;, but a run of &ldquo;{SCENARIO[s.scenario].name}&rdquo; is still in progress in this tab.</b>
                    <div className="cm-act__go" style={{ marginTop: 10 }}>
                      <button type="button" className="cm-btn cm-btn--primary cm-btn--sm" onClick={() => { r.cancel(); r.reset(asked); setShowSeed(false); runner.current = null; setPick(asked); tick(); }}>Start &ldquo;{SCENARIO[asked].name}&rdquo; with a new account</button>
                      <span className="cm-muted">Or keep going with &ldquo;{SCENARIO[s.scenario].name}&rdquo; below.</span>
                    </div>
                  </Notice>
                )}
                <section className="cm-card" aria-labelledby="pr-acct">
                  <div className="cm-card__h"><h2 id="pr-acct">{SCENARIO[s.scenario].name}: your throwaway account</h2><Tag kind="WAIT">test coins only</Tag></div>
                  <div className="cm-card__pad cm-act">
                    <dl className="cm-kv" style={{ margin: 0 }}>
                      <dt>Address</dt><dd className="cm-mono" style={{ wordBreak: 'break-all' }}>{s.address} <CopyButton text={s.address} /></dd>
                      <dt>Wallet seed words</dt>
                      <dd>{showSeed ? <span className="cm-mono" style={{ wordBreak: 'break-word' }}>{s.mnemonic}</span> : <span className="cm-muted">hidden</span>}{' '}<button type="button" className="cm-linkbtn" onClick={() => setShowSeed((x) => !x)}>{showSeed ? 'Hide' : 'Show'}</button></dd>
                      {showSeed && <><dt>Recovery words</dt><dd className="cm-mono" style={{ wordBreak: 'break-word' }}>{s.recovery}</dd></>}
                      <dt>Fresh address that receives the coins</dt><dd className="cm-mono" style={{ wordBreak: 'break-all' }}>{s.payoutAddress}</dd>
                    </dl>
                    <p className="cm-muted" style={{ margin: 0 }}>Made in this tab and kept in this tab&rsquo;s session storage until you close it. It holds test GNOT only. For a real account the recovery words are never stored: see <Link to="/app/seal">Seal</Link>. Never type a real wallet seed phrase into a web page.</p>
                    {s.manualFunding && !s.tx.fund && !s.done.includes('fund') && <Notice>You chose to fund it yourself. Send at least {g(SELF_FUND_UGNOT)} test GNOT to the address above on the test network; the run continues by itself when the coins arrive.</Notice>}
                  </div>
                </section>

                <ol className="cm-card" style={{ listStyle: 'none', margin: 0, padding: '8px clamp(18px, 2.4vw, 28px)' }} aria-label="The steps">
                  {r.steps.map((id, i) => {
                    const st = stepState(id);
                    const here = ph && 'step' in ph && ph.step === id ? ph : null;
                    const rec = id === 'return' ? undefined : s.tx[id];
                    return (
                      <li key={id} className={`cm-journey__step is-${st === 'done' ? 'done' : st === 'now' ? 'now' : ''}`} style={{ gridTemplateColumns: '36px minmax(0, 1fr)', alignItems: 'start' }} aria-current={st === 'now' ? 'step' : undefined}>
                        <span className="cm-journey__n" aria-hidden>{st === 'done' ? '✓' : i + 1}</span>
                        <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
                          <div>
                            <div className="cm-journey__t">{COPY[id].title} <span className="cm-sr">{st === 'done' ? '(done)' : st === 'now' ? '(in progress)' : st === 'error' ? '(stopped)' : '(waiting)'}</span></div>
                            <div className="cm-journey__s">{COPY[id].what}</div>
                          </div>
                          {here?.kind === 'working' && <p role="status" style={{ margin: 0, fontWeight: 600 }}>{here.text}&hellip;</p>}
                          {here?.kind === 'waiting' && (
                            <div role="status" style={{ display: 'grid', gap: 6 }}>
                              <p style={{ margin: 0, fontWeight: 600 }}>{here.text}.</p>
                              <div className="cm-wait" role="progressbar" aria-label="Blocks waited" aria-valuemin={0} aria-valuemax={Math.max(1, here.target - here.from)} aria-valuenow={Math.max(0, Math.min(here.target - here.from, here.now - here.from))}>
                                <span className="cm-wait__fill" style={{ width: `${Math.round(100 * Math.max(0, Math.min(1, (here.now - here.from) / Math.max(1, here.target - here.from))))}%` }} />
                              </div>
                              <p className="cm-muted" style={{ margin: 0 }}>Block <span className="cm-num">{here.now.toLocaleString('en-US')}</span> of <span className="cm-num">{here.target.toLocaleString('en-US')}</span>: {Math.max(0, here.target - here.now)} to go{here.secondsPerBlock && here.target > here.now ? `, about ${Math.ceil((here.target - here.now) * here.secondsPerBlock)} s at ${here.secondsPerBlock.toFixed(1)} s per block (measured just now)` : ''}.</p>
                              <p className="cm-wait__why">{waitWhy(id)}</p>
                            </div>
                          )}
                          {here?.kind === 'user' && id === 'thief' && <div className="cm-act__go"><button type="button" className="cm-btn cm-btn--primary" disabled={r.isRunning && ph?.kind !== 'user'} onClick={() => void r.clickThief()}>Be the thief: ask the vault for {g(DEPOSIT_UGNOT)} GNOT<ArrowRight size={18} aria-hidden className="cm-go" /></button></div>}
                          {here?.kind === 'user' && id === 'fund' && <p role="status" style={{ margin: 0, fontWeight: 600 }}>{here.text}</p>}
                          {here?.kind === 'error' && (
                            <Notice tone="err" role="alert">
                              <b>This step stopped.</b> {here.message}
                              {here.retry && <div style={{ marginTop: 10 }}><button type="button" className="cm-btn cm-btn--sm cm-btn--primary" disabled={r.isRunning} onClick={() => void r.run()}><RotateCcw size={16} aria-hidden />Retry this step</button> <span className="cm-muted">Steps that already landed are not repeated.</span></div>}
                            </Notice>
                          )}
                          {id === 'return'
                            ? <><TxLine rec={s.tx.returnPayout} label="From the fresh address" /><TxLine rec={s.tx.returnAccount} label="From the throwaway account" /></>
                            : <TxLine rec={rec} />}
                          {id === 'fund' && s.relayer && <p className="cm-muted" style={{ margin: 0 }}>Sent by the relayer <span className="cm-mono">{shorten(s.relayer, 8, 5)}</span>. The leftover goes back to it at the end.</p>}
                          {st === 'done' && <Readback step={id} s={s} />}
                          {id === 'thief' && st === 'done' && (
                            <p style={{ margin: 0 }}>
                              <a href={realmUrl('testnet', 'vault', 'thieves')} target="_blank" rel="noreferrer noopener">Open the Hall of Thieves on gnoweb<ExternalLink size={14} aria-hidden style={{ display: 'inline', marginLeft: 6 }} /></a>{' '}
                              <Link to="/app/activity/thieves" style={{ marginLeft: 12 }}>or in the app</Link>
                            </p>
                          )}
                          {id === 'commit' && st === 'done' && <p className="cm-muted" style={{ margin: 0 }}>The proof needs the commit to be at least {COMMIT_AGE} blocks old, so the next step waits.</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>

                {done && totalCost && (
                  <Notice tone="ok" role="status">
                    <b>Done: real transactions on the test network.</b> The run began with {g(totalCost.start)} test GNOT and sent {g(totalCost.back)} back, so it used about <b>{g(totalCost.spent)} test GNOT</b>. Fees were {g(totalCost.fees)} of that; the rest is storage the realms keep a deposit for. One-time key {String(s.read.spend?.leaf ?? 0)} is burned. Now do it for real: <Link to="/app/seal">Seal an account</Link>.
                  </Notice>
                )}
                {done && (
                  <section className="cm-card cm-card__pad cm-tomainnet" aria-labelledby="pr-mainnet">
                    <p className="cm-netchip"><i className="cm-pulse" aria-hidden />Mainnet · gnoland-1</p>
                    <h2 id="pr-mainnet" className="cm-display cm-h3">Now see this happen on Mainnet.</h2>
                    <p style={{ margin: 0 }}>The same realms on gno.land mainnet, with 1.5 real GNOT: a thief with the real key sealed first and got 0 GNOT.</p>
                    <p style={{ margin: 0 }}><a className="cm-btn cm-btn--primary" href="/#mainnet-proof"><span>Now see this happen on Mainnet</span><ArrowRight size={18} className="cm-go" aria-hidden /></a></p>
                  </section>
                )}
                <div className="cm-act__go">
                  {!done && ph?.kind === 'idle' && !r.isRunning && <button type="button" className="cm-btn cm-btn--primary" onClick={() => void r.run()}>Continue where you stopped<ArrowRight size={18} aria-hidden className="cm-go" /></button>}
                  <button type="button" className="cm-btn" onClick={() => { r.reset(); setShowSeed(false); runner.current = null; tick(); }}>{done ? 'Practice again' : 'Start over: pick a story and a new account'}</button>
                  {!done && <span className="cm-muted">The old throwaway account and its test coins are left behind.</span>}
                </div>
                {s.address && <details className="cm-raw cm-card cm-card__pad"><summary className="cm-label" style={{ cursor: 'pointer' }}>Reproduce this with your own tools</summary><div className="cm-act" style={{ marginTop: 14 }}><Code text={`# every number above comes from these public queries on ${TESTNET.rpc}\nvm/qrender coalseal  account/${s.address}\nvm/qrender coalvault ai/account/${s.address}\nvm/qrender coalvault thieves`} /></div></details>}
              </>
            )}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
