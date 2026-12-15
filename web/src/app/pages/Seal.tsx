import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTx, type Verify } from '../useTx';
import { useWallet } from '../wallet';
import { PageHead, SubTabs } from '../common';
import { Code, Notice } from '../../ui/bits';
import { OfflineGuide, SealTextBox, SiblingCheck } from '../offlineKit';
import type { SealBundle } from '../../engine/seal';
import type { SealExtra } from '../../engine/protocol';
import { useNet } from '../../ui/NetContext';
import { useQrcOverview } from '../../chain/queries';
import { qrender } from '../../chain/rpc';
import { parseQrcAccount } from '../../chain/parse';
import * as calls from '../../chain/calls';
import { CHAIN_PARAMS, realmPath, type NetId } from '../../chain/networks';
import { commitHash } from '../../lib/commit';
import { isHex } from '../../lib/hex';
import { GNO_ADDR_RE } from '../../lib/format';
import { CommitState, FoldFields, GateLine, PasteBox, SealState, addrField, allOk, hexField, intField, useQrcGate } from '../sealkit';

const TABS = [
  { id: 'commit', label: '1. Prepare and commit' },
  { id: 'seal', label: '2. Seal' },
  { id: 'status', label: 'Seal status' },
];

type SealF = { addr: string; pub33: string; chain32: string; index: string; rootSha: string; rootKec: string; salt32: string };
const EMPTY: SealF = { addr: '', pub33: '', chain32: '', index: '0', rootSha: '', rootKec: '', salt32: '' };
const DEFS = [
  addrField<keyof SealF>('addr', 'Account address'),
  intField<keyof SealF>('index', 'Address index'),
  hexField<keyof SealF>('pub33', 'Account xpub key (pub33)', 33),
  hexField<keyof SealF>('chain32', 'Account chain code (chain32)', 32),
  hexField<keyof SealF>('rootSha', 'Lamport SHA-256 root', 32),
  hexField<keyof SealF>('rootKec', 'Lamport Keccak-256 root', 32),
  hexField<keyof SealF>('salt32', 'Salt from the commit step', 32),
];
const strip = (h: string) => h.replace(/^0x/i, '').toLowerCase();

export function sealVerify(net: NetId): Verify {
  return async (spec) => {
    const addr = String(spec.args[0]);
    const r = parseQrcAccount(addr, await qrender(net, realmPath('qrc'), `account/${addr}`));
    if (!r.bound) return { word: 'Not sealed', sub: 'The transaction landed but coalqrc shows no seal for this account. Open the status tab for the reason.' };
    return {
      word: r.final ? 'Sealed, final' : 'Sealed',
      sub: r.final ? `Final since block ${r.finalHeight}.` : `Provisional until block ${r.finalHeight}. From now on a Request with this key is refused and logged.`,
    };
  };
}

const REPO = 'https://github.com/mohamedwael201193/coalmine';

/** The two lines that fetch and start the guided rescue tool, per OS. */
export function GetTool() {
  const [os, setOs] = useState<'win' | 'unix'>(() => (typeof navigator !== 'undefined' && /Win/i.test(navigator.userAgent) ? 'win' : 'unix'));
  const win = `git clone ${REPO}\ncoalmine\\tools\\rescue\\rescue.exe`;
  const unix = `git clone ${REPO}\nsh coalmine/tools/rescue/start.sh`;
  return (
    <div className="cm-act" style={{ gap: 12 }}>
      <div role="tablist" aria-label="Your computer" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" role="tab" aria-selected={os === 'win'} className={os === 'win' ? 'cm-btn cm-btn--primary cm-btn--sm' : 'cm-btn cm-btn--sm'} onClick={() => setOs('win')}>Windows</button>
        <button type="button" role="tab" aria-selected={os === 'unix'} className={os === 'unix' ? 'cm-btn cm-btn--primary cm-btn--sm' : 'cm-btn cm-btn--sm'} onClick={() => setOs('unix')}>macOS or Linux</button>
      </div>
      {os === 'win' ? (
        <>
          <p style={{ margin: 0 }}>Open PowerShell and run these two lines. Next time, only the second line.</p>
          <Code text={win} />
          <p className="cm-muted" style={{ margin: 0 }}>No Git? Use Code, Download ZIP on <a href={REPO} target="_blank" rel="noreferrer noopener">the repository</a>, unzip it, open tools\rescue and double-click rescue.exe. If Windows warns about an unknown app, choose More info, then Run anyway.</p>
        </>
      ) : (
        <>
          <p style={{ margin: 0 }}>Open Terminal and run these two lines. Next time, only the second line.</p>
          <Code text={unix} />
          <p className="cm-muted" style={{ margin: 0 }}>Ready builds for Apple Silicon, Intel Macs and Linux x64 are inside. Anything else builds from source with Go: go run . in tools/rescue.</p>
        </>
      )}
    </div>
  );
}

/** The command-line route: the Go tool does what the offline page does. Collapsed, for people who prefer a terminal. */
export function Tooling({ step = 1, what = 'Commit' }: { step?: number; what?: string }) {
  return (
    <details className="cm-raw cm-card cm-card__pad">
      <summary className="cm-label" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>Prefer a command line?</summary>
      <div className="cm-act" style={{ marginTop: 14 }}>
        <p style={{ margin: 0 }}>The rescue tool does the same job as the offline page, in a terminal. It asks one question at a time, hides the seed while you type, lets you pick your address from a list, and copies the result for you. Paste that result into the box on this page that says &ldquo;Result of the rescue tool&rdquo;.</p>
        <GetTool />
        <ToolSteps step={step} what={what} last="The result is copied. Paste it in the box below." />
        <p className="cm-muted" style={{ margin: 0 }}>Never paste a seed phrase into a website, this one included. The tool reads it only from your keyboard, never sends it anywhere, and never saves it.</p>
      </div>
    </details>
  );
}

export function ToolSteps({ step, what, last }: { step: number; what: string; last: string }) {
  return (
    <ol style={{ margin: 0, paddingLeft: 22, display: 'grid', gap: 6, listStyle: 'decimal' }}>
      <li>Choose <b>{step}</b> ({what}).</li>
      <li>Type or paste your seed phrase. Nothing shows while you type, on purpose.</li>
      <li>Pick the address that Adena shows from the list.</li>
      <li>{last}</li>
    </ol>
  );
}

export type SeedInfo = { salt?: string; addr?: string; h?: string; bundle?: SealBundle; extra?: SealExtra };

export function CommitStep({ onSalt }: { onSalt: (s: SeedInfo) => void }) {
  const tx = useTx('Committed');
  const g = useQrcGate();
  const [h, setH] = useState('');
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [read, setRead] = useState<{ bundle: SealBundle; extra: SealExtra } | null>(null);
  const ok = isHex(strip(h), 32);
  return (
    <section className="cm-card" aria-labelledby="c-h">
      <div className="cm-card__h"><h2 id="c-h">Commit, without revealing anything</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coalqrc.Commit(hHex)</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>The commit is one hash. It fixes your place in line and shows nothing about your seed. The seal that follows must point at a commit at least 5 blocks old, so nobody who sees your seal in the mempool can copy it and get in front. Any wallet can send the commit.</p>
        <SealTextBox onBundle={(b, e) => { setRead({ bundle: b, extra: e }); setH(b.h); setExtra({}); onSalt({ salt: b.salt32, addr: b.address, h: b.h, bundle: b, extra: e }); }} />
        {read && <SiblingCheck bundle={read.bundle} extra={read.extra} />}
        <PasteBox id="c-paste" label="Result of the rescue tool (command line only)" expectFn="Commit" hint="Only if you used the command line. Otherwise leave this empty." onValue={(p) => { setRead(null); setH(p.args[0] ?? ''); setExtra(p.extra); onSalt({ salt: p.extra.salt, addr: p.extra.address, h: p.args[0] }); }} />
        <div className="cm-field">
          <label className="cm-label" htmlFor="c-hash">Commit hash h</label>
          <input id="c-hash" className="cm-input" value={h} spellCheck={false} onChange={(e) => setH(e.target.value.trim())} aria-invalid={h !== '' && !ok} aria-describedby="c-hash-h" />
          <p id="c-hash-h" className={`cm-hint ${h !== '' && !ok ? 'cm-hint--bad' : ''}`}>{h !== '' && !ok ? 'The hash is 64 hex characters.' : 'Filled in from the offline page text. sha256(address, SHA-256 root, Keccak-256 root, salt, sha256(xpub, chain code)).'}</p>
        </div>
        {extra.salt && <Notice tone="ok">Salt for the seal step: <span className="cm-mono" style={{ wordBreak: 'break-all' }}>{extra.salt}</span>. It is copied into step 2 for you, and it is safe to keep: alone it reveals nothing.</Notice>}
        <CommitState h={strip(h)} />
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary" disabled={!g.ok || !ok || tx.busy} onClick={() => tx.review(calls.commit(strip(h)))}>Review the commit<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          <GateLine why={g.why} />
        </div>
        {tx.node}
      </div>
    </section>
  );
}

function SealStep({ seed }: { seed: SeedInfo }) {
  const { net } = useNet();
  const w = useWallet();
  const ov = useQrcOverview(net);
  const D2 = (ov.data?.state === 'ok' ? ov.data.data.D2 : undefined) ?? CHAIN_PARAMS[net].D2;
  const tx = useTx('Sealed', sealVerify(net));
  const g = useQrcGate();
  const [f, setF] = useState<SealF>(EMPTY);
  useEffect(() => { setF((x) => ({ ...x, salt32: x.salt32 || seed.salt || '', addr: x.addr || seed.addr || '' })); }, [seed.salt, seed.addr]);
  useEffect(() => {
    const b = seed.bundle;
    if (b) setF({ addr: b.address, pub33: b.pub33, chain32: b.chain32, index: String(b.index), rootSha: b.rootSha, rootKec: b.rootKec, salt32: b.salt32 });
  }, [seed.bundle]);
  const ready = allOk(DEFS, f);
  let h = '';
  if (ready) { try { h = commitHash(f.addr, strip(f.rootSha), strip(f.rootKec), strip(f.salt32), strip(f.pub33), strip(f.chain32)); } catch { h = ''; } }
  const wrongSigner = ready && w.session && w.session.address !== f.addr;
  const why = g.why ?? (wrongSigner ? `Adena is on ${w.session!.address.slice(0, 10)}…, but coalqrc only accepts a Seal sent by ${f.addr.slice(0, 10)}… itself. Switch account in Adena.` : null);
  return (
    <section className="cm-card" aria-labelledby="s-h">
      <div className="cm-card__h"><h2 id="s-h">Seal the account to your seed</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coalqrc.Seal(...)</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>coalqrc derives the address from the xpub on chain. When it matches and the commit is old enough, the account is bound to your two Lamport roots: 64 one-time keys under a SHA-256 tree and a Keccak-256 tree, the Quantum Recovery Commit that LAWS.md describes. The seal is provisional for {D2} blocks, then final.</p>
        <p style={{ margin: 0 }}>The text you pasted in step 1 already holds everything the seal needs, including the salt, which the offline page works out from your seed words again so nothing has to be saved. {seed.bundle ? 'It is filled in below.' : <>Paste it again here if you have reloaded: <SealTextBox onBundle={(b) => setF({ addr: b.address, pub33: b.pub33, chain32: b.chain32, index: String(b.index), rootSha: b.rootSha, rootKec: b.rootKec, salt32: b.salt32 })} /></>}</p>
        {seed.bundle && seed.extra && <SiblingCheck bundle={seed.bundle} extra={seed.extra} />}
        <PasteBox id="s-paste" label="Result of the rescue tool (command line only)" expectFn="Seal" hint="Only if you used the command line. The seven Seal arguments fill in below." onValue={(p) => {
          const a = p.args;
          if (a.length === 7) setF({ addr: a[0], pub33: a[1], chain32: a[2], index: a[3], rootSha: a[4], rootKec: a[5], salt32: a[6] });
        }} />
        <FoldFields prefix="s" defs={DEFS} value={f} set={setF} />
        {h && <><p className="cm-muted" style={{ margin: 0 }}>These values hash to commit <span className="cm-mono">{h.slice(0, 16)}…</span>. coalqrc needs that exact commit.</p><CommitState h={h} /></>}
        <Notice><b>Use an account whose seed phrase has no other accounts.</b> Sealing publishes a value shared by every account made from the same seed phrase. After that, if the key of any one of them leaks, all of them are open. Move coins out of the others first, or seal a new account. The seal used about 0.55 billion gas on Onyx (0.55 GNOT at 1 ugnot per 1,000 gas), far more than a normal call. The review shows the exact fee before you sign.</Notice>
        <div className="cm-act__go">
          <button type="button" className="cm-btn cm-btn--primary" disabled={!!why || !ready || tx.busy} onClick={() => tx.review(calls.seal({ ...f, pub33: strip(f.pub33), chain32: strip(f.chain32), rootSha: strip(f.rootSha), rootKec: strip(f.rootKec), salt32: strip(f.salt32) }, D2))}>Review the seal<ArrowRight size={18} aria-hidden className="cm-go" /></button>
          <GateLine why={why} />
        </div>
        {GNO_ADDR_RE.test(f.addr) && <SealState address={f.addr} compact />}
        {tx.node}
      </div>
    </section>
  );
}

function Status() {
  const w = useWallet();
  const [a, setA] = useState('');
  const addr = a || w.session?.address || '';
  return (
    <section className="cm-card" aria-labelledby="st-h">
      <div className="cm-card__h"><h2 id="st-h">IsSealed and SealInfo</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coalqrc.Render("account/…")</span></div>
      <div className="cm-card__pad cm-act">
        <div className="cm-field">
          <label className="cm-label" htmlFor="st-a">Any address</label>
          <input id="st-a" className="cm-input" placeholder={w.session?.address ?? 'g1…'} value={a} spellCheck={false} onChange={(e) => setA(e.target.value.trim())} aria-describedby="st-a-h" />
          <p id="st-a-h" className="cm-hint">Empty means your connected wallet. Any realm can read the same answer with coalqrc.IsSealed(addr).</p>
        </div>
        {addr ? <SealState address={addr} /> : <p className="cm-muted" style={{ margin: 0 }}>Enter an address or connect Adena.</p>}
      </div>
    </section>
  );
}

export default function Seal() {
  const { tab = 'commit' } = useParams();
  const [seed, setSeed] = useState<SeedInfo>({});
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/app/seal/commit" replace />;
  return (
    <>
      <PageHead
        title="Seal"
        sub="Seal once, and from then on the curve key alone cannot take coins out of coalmine3, coaldrill3 or the tip jar: a Request is refused and logged, and only a one-time Lamport signature from your seed moves funds. Nothing to install."
      />
      <SubTabs base="/app/seal" tabs={TABS} current={tab} />
      {tab === 'commit' && (
        <>
          <OfflineGuide what="Prepare the seal" tab="Make a new account for sealing" />
          <section className="cm-card" aria-labelledby="which-h">
            <div className="cm-card__h"><h2 id="which-h">Which account do you seal?</h2></div>
            <div className="cm-card__pad cm-act">
              <p style={{ margin: 0 }}><b>Best: a new account made for sealing.</b> The offline page makes fresh seed words, you write them down and import them into Adena, then move your coins there. That seed has no other accounts, so sealing it exposes nothing else. Do not add more accounts under it.</p>
              <p style={{ margin: 0 }}><b>Or: an account you already have.</b> Sealing publishes a value shared by every account made from the same seed phrase. After that, if the key of any one of them leaks, all of them are open. Move coins out of the other accounts first. The offline page lists the first five accounts of your seed and asks you to confirm before it makes anything.</p>
            </div>
          </section>
          <Tooling />
          <CommitStep onSalt={setSeed} />
        </>
      )}
      {tab === 'seal' && <SealStep seed={seed} />}
      {tab === 'status' && <Status />}
    </>
  );
}
