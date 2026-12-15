import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTx } from '../useTx';
import { useWallet } from '../wallet';
import { InstanceSwitch, PageHead, SubTabs, useInst, useInstSearch } from '../common';
import { Code, Notice, Tag } from '../../ui/bits';
import { useNet } from '../../ui/NetContext';
import { useAccount, useChainStatus, useOverview } from '../../chain/queries';
import { qrender } from '../../chain/rpc';
import * as calls from '../../chain/calls';
import { NETWORKS, REALM_NAME, realmPath, txUrl } from '../../chain/networks';
import { GNO_ADDR_RE, shorten, ugnotToGnot } from '../../lib/format';
import { FoldFields, GateLine, PasteBox, SealState, addrField, allOk, hexField, intField, useQrcGate, useSendGate } from '../sealkit';
import { CommitStep, GetTool, ToolSteps, Tooling, sealVerify, type SeedInfo } from './Seal';
import { MoveCoins, OfflineGuide } from '../offlineKit';
import { decodeEscalate } from '../../engine/protocol';

const TABS = [
  { id: 'start', label: 'What happened' },
  { id: 'commit', label: '1. Commit' },
  { id: 'escalate', label: '2. Seal or Escalate' },
  { id: 'void', label: '3. Void the thief' },
  { id: 'spend', label: '4. Move with Lamport' },
];

const strip = (h: string) => h.replace(/^0x/i, '').toLowerCase();

function Start() {
  const s = useInstSearch();
  return (
    <>
      <section className="cm-card cm-card--danger" aria-labelledby="r00-h">
        <div className="cm-card__h"><h2 id="r00-h">Read this first</h2></div>
        <div className="cm-card__pad cm-act">
          <Notice tone="err" role="alert">
            <b>If the seed phrase itself leaked, Coalmine cannot help.</b> The seed is the root of authority: whoever holds the words can make every key and every one-time key this page makes. Move what you can to a brand new seed at once.
          </Notice>
          <Notice>
            <b>Other accounts under the same seed phrase? Move their coins to a different seed first.</b> A seal publishes a value that every account of that seed shares. With it, a thief who holds ONE leaked key can work out the keys of all the others, and can even seal them first. So before you seal after a leak, empty every other account of that seed into an account of a different seed. Then seal.
          </Notice>
        </div>
      </section>
      <section className="cm-card" aria-labelledby="r0-h">
        <div className="cm-card__h"><h2 id="r0-h">Your key leaked and you never sealed</h2><Tag kind="RECORDED">tested on Onyx</Tag></div>
        <div className="cm-card__pad cm-act">
          <p style={{ margin: 0 }}>A thief who holds your private key can sign anything a key can sign. Inside a Coalmine vault that buys them a Request that waits out the delay. The seed, which the thief does not hold, buys you the time to stop it:</p>
          <ol className="cm-steps-list">
            <li><b>Empty the other accounts of this seed</b> into a different seed (see above).</li>
            <li><b>Commit</b> a hash from your seed with the offline page. It shows nothing and starts a 5-block clock.</li>
            <li><b>Seal</b> from the account itself, or, if a sweeper bot empties its gas or a thief sealed first, <b>Escalate</b> from any wallet with the ancestor proof.</li>
            <li><b>Settle</b> the thief's waiting request. A sealed account voids it at Settle, and the coins stay in the vault.</li>
            <li><b>Move</b> the coins with a one-time Lamport signature from your seed, which no curve key can make.</li>
          </ol>
          <p className="cm-muted" style={{ margin: 0 }}>
            This ran end to end on Onyx: the thief's request #2 was voided 12 blocks before it would have paid (<a href={txUrl('testnet', 'yCYUz4iAknh19x4DK1vjI0JONZR77+YjRteK2apCBQM=')} target="_blank" rel="noreferrer noopener">Settle at block 1,871,017</a>), then 2 GNOT left with a Lamport signature (<a href={txUrl('testnet', 'qv68mT9A2rKAgWbGaxYYgr6xES3IlbRTbPuB/W+TeR4=')} target="_blank" rel="noreferrer noopener">block 1,871,039</a>). Nothing was prepared before the leak, except that the coins sat in a Coalmine vault.
          </p>
          <div className="cm-act__go"><Link className="cm-btn cm-btn--primary" to={`/app/rescue/commit${s}`}>Start with the commit<ArrowRight size={18} aria-hidden className="cm-go" /></Link><Link className="cm-btn" to="/practice">Practise first, with test coins</Link></div>
        </div>
      </section>
      <Notice>Prepared users do not need this page. <Link to="/app/seal/commit">Seal</Link> takes two transactions, and after that a stolen key earns a thief one row in the Hall of Thieves.</Notice>
    </>
  );
}

type EscF = { addr: string; k32: string; c32: string; account: string; index: string; rootSha: string; rootKec: string; salt32: string };
const EMPTY: EscF = { addr: '', k32: '', c32: '', account: '0', index: '0', rootSha: '', rootKec: '', salt32: '' };
const DEFS = [
  addrField<keyof EscF>('addr', 'Leaked account address'),
  intField<keyof EscF>('account', 'Account number'),
  intField<keyof EscF>('index', 'Address index'),
  hexField<keyof EscF>('k32', "m/44'/118' private key (k32)", 32),
  hexField<keyof EscF>('c32', "m/44'/118' chain code (c32)", 32),
  hexField<keyof EscF>('rootSha', 'Lamport SHA-256 root', 32),
  hexField<keyof EscF>('rootKec', 'Lamport Keccak-256 root', 32),
  hexField<keyof EscF>('salt32', 'Salt from the commit step', 32),
];

function EscalateText({ onArgs }: { onArgs: (a: string[]) => void }) {
  const [t, setT] = useState('');
  const [m, setM] = useState<{ bad: boolean; text: string } | null>(null);
  const read = (v: string) => {
    setT(v);
    if (!v.trim()) { setM(null); return; }
    try {
      const e = decodeEscalate(v);
      onArgs([e.address, e.kHex, e.cHex, String(e.account), String(e.index), e.rootSha, e.rootKec, e.salt32]);
      setM({ bad: false, text: `Read the escalate text for ${shorten(e.address, 10, 6)}. Check the values below.` });
    } catch (x) { setM({ bad: true, text: (x as Error).message }); }
  };
  return (
    <div className="cm-field">
      <label className="cm-label" htmlFor="e-text">Text from the offline page</label>
      <textarea id="e-text" className="cm-input cm-paste" rows={3} value={t} spellCheck={false} placeholder="COALMINE-ESCALATE-1:…" onChange={(e) => read(e.target.value)} aria-describedby="e-text-h" />
      <p id="e-text-h" className={`cm-hint ${m?.bad ? 'cm-hint--bad' : ''}`} role={m ? 'status' : undefined}>{m ? m.text : "It starts with COALMINE-ESCALATE-1. It holds the m/44'/118' key that this call publishes."}</p>
    </div>
  );
}

function Escalate() {
  const { net } = useNet();
  const tx = useTx('Escalated', sealVerify(net));
  const g = useQrcGate();
  const [f, setF] = useState<EscF>(EMPTY);
  const ready = allOk(DEFS, f);
  return (
    <>
      <Notice tone="ok">
        <b>If you can still send from the leaked account, Seal instead,</b> once the other accounts of the same seed are empty. Seal reveals less than Escalate. Use <Link to="/app/seal/seal">the Seal step</Link> from the leaked account itself. Escalate is for when you cannot: a sweeper takes every coin of gas the moment it lands, or someone sealed the account with an earlier commit while it is still provisional.
      </Notice>
      <section className="cm-card cm-card--danger" aria-labelledby="e-h">
        <div className="cm-card__h"><h2 id="e-h">Escalate with the ancestor proof</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>coalqrc.Escalate(...)</span></div>
        <div className="cm-card__pad cm-act">
          <Notice tone="err" role="alert">
            <b>Escalate exposes your seed's coin-type 118 key.</b> It publishes the hardened key m/44'/118' on chain, and coin type 118 is shared with Cosmos. Every account of this seed, on gno.land and on Cosmos Hub, Osmosis and the other Cosmos-family chains, becomes spendable by anyone. Before you send it, move everything else this seed holds to a new seed, then treat this seed as burned.
          </Notice>
          <ul className="cm-steps-list">
            <li>Any funded wallet may send it: the proof is the authority, not the sender.</li>
            <li>It replaces an xpub seal only while that seal is provisional. After D2 blocks nothing changes a seal.</li>
            <li>It used about 0.8 billion gas on Onyx. The review shows the exact fee before you sign.</li>
          </ul>
          <p style={{ margin: 0 }}><b>Open the offline page and choose &ldquo;Last resort: Escalate&rdquo;.</b> It makes you type ESCALATE before it builds the proof. Copy its text and paste it here. <a href="/coalmine-offline.html" download="coalmine-offline.html">Download the offline page</a>.</p>
          <EscalateText onArgs={(a) => setF({ addr: a[0], k32: a[1], c32: a[2], account: a[3], index: a[4], rootSha: a[5], rootKec: a[6], salt32: a[7] })} />
          <details className="cm-raw cm-card cm-card__pad"><summary className="cm-label" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>Prefer a command line?</summary><div style={{ marginTop: 14 }}><GetTool /></div></details>
          <PasteBox id="e-paste" label="Result of the rescue tool (command line only)" expectFn="Escalate" hint="The eight Escalate arguments fill in below." onValue={(p) => {
            const a = p.args;
            if (a.length === 8) setF({ addr: a[0], k32: a[1], c32: a[2], account: a[3], index: a[4], rootSha: a[5], rootKec: a[6], salt32: a[7] });
          }} />
          <FoldFields prefix="e" defs={DEFS} value={f} set={setF} />
          <div className="cm-act__go">
            <button type="button" className="cm-btn cm-btn--danger" disabled={!g.ok || !ready || tx.busy} onClick={() => tx.review(calls.escalate({ ...f, k32: strip(f.k32), c32: strip(f.c32), rootSha: strip(f.rootSha), rootKec: strip(f.rootKec), salt32: strip(f.salt32) }))}>Review the escalate<ArrowRight size={18} aria-hidden className="cm-go" /></button>
            <GateLine why={g.why} />
          </div>
          {GNO_ADDR_RE.test(f.addr) && <SealState address={f.addr} compact />}
          {tx.node}
        </div>
      </section>
    </>
  );
}

function Void() {
  const [inst] = useInst();
  const { net } = useNet();
  const w = useWallet();
  const ov = useOverview(net, inst);
  const deployed = ov.data ? ov.data.state === 'ok' : undefined;
  const g = useSendGate(inst, deployed);
  const [addr, setAddr] = useState('');
  const target = GNO_ADDR_RE.test(addr) ? addr : w.session?.address ?? null;
  const acc = useAccount(net, inst, target);
  const st = useChainStatus(net);
  const tx = useTx('Settled', async (spec) => {
    const r = await qrender(net, realmPath(spec.realm), `outflow/${spec.args[0]}`);
    const status = (r.match(/\| Status \| ([^|]+) \|/) ?? [])[1]?.trim();
    const reason = (r.match(/\| Reason \| ([^|]+) \|/) ?? [])[1]?.trim();
    if (status && /void/i.test(status)) return { word: 'Voided', sub: `${reason ?? 'voided'}. The coins stayed in the vault.` };
    if (status && /paid/i.test(status)) return { word: 'Paid out', sub: 'The account was not sealed when the request matured, so it paid.' };
    return undefined;
  });
  const v = acc.data?.state === 'ok' ? acc.data.data : undefined;
  const list = v?.pendingList ?? [];
  const h = st.data?.height;
  return (
    <section className="cm-card" aria-labelledby="v-h">
      <div className="cm-card__h"><h2 id="v-h">Void the thief's waiting request</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>{REALM_NAME[inst]}.Settle(id)</span></div>
      <div className="cm-card__pad cm-act">
        <p style={{ margin: 0 }}>Settle is open to anyone. On a sealed account, even a provisional seal, it closes the request as void and the coins return to the balance. Do it as soon as the seal lands, before the request matures.</p>
        <div className="cm-field">
          <label className="cm-label" htmlFor="v-a">Leaked account</label>
          <input id="v-a" className="cm-input" placeholder={w.session?.address ?? 'g1…'} value={addr} spellCheck={false} onChange={(e) => setAddr(e.target.value.trim())} aria-describedby="v-a-h" />
          <p id="v-a-h" className="cm-hint">Empty means your connected wallet. Waiting requests are read from {realmPath(inst)}.</p>
        </div>
        {target && <SealState address={target} compact />}
        {target && v && list.length === 0 && <div className="cm-sunk">No waiting request on this account in {REALM_NAME[inst]}. <Tag kind="LIVE" /></div>}
        {list.length > 0 && (
          <div className="cm-scroll-x">
            <table className="cm-table">
              <caption className="cm-sr">Waiting requests</caption>
              <thead><tr><th scope="col">Id</th><th scope="col">To</th><th scope="col">Amount</th><th scope="col">Pays from block</th><th scope="col"><span className="cm-sr">Action</span></th></tr></thead>
              <tbody>
                {list.map((o) => {
                  const left = h !== undefined ? o.settleHeight - h : undefined;
                  return (
                    <tr key={o.id}>
                      <td className="cm-num">{o.id}</td>
                      <td className="cm-mono">{shorten(o.to, 8, 5)}</td>
                      <td className="cm-num">{ugnotToGnot(o.amountUgnot)} GNOT</td>
                      <td className="cm-num">{o.settleHeight.toLocaleString('en-US')}{left !== undefined ? (left > 0 ? ` (${left} left)` : ' (matured)') : ''}</td>
                      <td><button type="button" className="cm-btn cm-btn--sm cm-btn--primary" disabled={!g.ok || tx.busy} onClick={() => tx.review(calls.settle(inst, String(o.id)))}>Settle</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <GateLine why={g.why} />
        {tx.node}
      </div>
    </section>
  );
}

function Spend() {
  const { net } = useNet();
  const [inst] = useInst();
  const n = NETWORKS[net];
  const consumer = REALM_NAME[inst];
  const chain = net === 'mainnet' ? ' --chain-id gnoland-1' : '';
  const make = `./rescue spend --account 0 --index 0 --consumer ${consumer} --to <new g1 address> --amount <ugnot> --leaf <0..63> --out tx.json${chain}`;
  const sign = `gnokey sign -tx-path tx.json -chainid ${n.chainId} -account-number <N> -account-sequence <S> <fee payer key>\ngnokey broadcast -remote ${n.rpc} tx.json`;
  return (
    <>
      <OfflineGuide what="Move your coins" tab="Move coins out" />
      <section className="cm-card" aria-labelledby="sp-h">
        <div className="cm-card__h"><h2 id="sp-h">Move the coins with a one-time key</h2><span className="cm-mono cm-muted" style={{ fontSize: 14 }}>{consumer}.SpendLamport (8 args)</span></div>
        <div className="cm-card__pad cm-act">
          <p style={{ margin: 0 }}>A sealed account spends only with a one-time Lamport signature checked by coalqrc.Authorize, which burns that key. A thief with the old key, or with a quantum computer, cannot make one. Each seal has 64 of these keys, shared by every realm that uses coalqrc. The site picks a key that is not burned and never hands the same key out for two different requests.</p>
          <MoveCoins consumer={inst === 'vault' ? 'coalmine3' : 'coaldrill3'} />
          <details className="cm-raw cm-card cm-card__pad"><summary className="cm-label" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>Prefer a command line?</summary><div className="cm-act" style={{ marginTop: 14 }}>
            <ToolSteps step={4} what="Move coins out" last="Say where the coins are, where they go and how many. The tool finds your next unused one-time key on chain, shows the fee, and sends only after you type send." />
            <GetTool />
            <p className="cm-muted" style={{ margin: 0 }}>Or with gnokey:</p>
            <Code text={make} /><Code text={sign} />
            <p className="cm-muted" style={{ margin: 0 }}>The tool checks its own signature with an independent verifier before it sends, and remembers every key it used so none signs twice. A replayed signature is refused (recorded on Onyx at <a href={txUrl('testnet', 'nOw3Crt9yPejf6pSxqSUrNLqVbLB1HWFpXXCQusjSgw=')} target="_blank" rel="noreferrer noopener">this transaction</a>).</p>
          </div></details>
        </div>
      </section>
    </>
  );
}

export default function Rescue() {
  const { tab = 'start' } = useParams();
  const s = useInstSearch();
  const [, setSeed] = useState<SeedInfo>({});
  if (!TABS.some((t) => t.id === tab)) return <Navigate to={`/app/rescue/start${s}`} replace />;
  return (
    <>
      <PageHead title="Rescue" sub="Leaked, and never sealed. The seed still outranks the key: seal or escalate, void the thief's waiting request, then move the coins with a key no curve thief holds." aside={tab === 'void' || tab === 'spend' ? <InstanceSwitch /> : undefined} />
      <SubTabs base="/app/rescue" tabs={TABS} current={tab} />
      {tab === 'start' && <Start />}
      {tab === 'commit' && <><OfflineGuide what="Prepare the seal" tab="Seal an account I already have" /><Notice tone="err">Empty the other accounts of the leaked seed first. Sealing publishes a value shared by every account made from that seed phrase, so one leaked key would open them all.</Notice><Tooling /><CommitStep onSalt={setSeed} /></>}
      {tab === 'escalate' && <Escalate />}
      {tab === 'void' && <Void />}
      {tab === 'spend' && <Spend />}
    </>
  );
}
