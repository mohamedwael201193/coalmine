import { ArrowRight, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { realmUrl, txUrl } from '../../chain/networks';
import { useThieves } from '../../chain/queries';
import { shorten, ugnotToGnot } from '../../lib/format';
import { Code, Reveal, Rise, Tag } from '../bits';
import { useNet } from '../NetContext';

/** Real addresses and hashes from gno/V3_LIVE_TEST.md (Onyx). Shown as RECORDED. */
export const OWNER = 'g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys';
export const DRILL = 'g1le2tcvyksts9atr37rm0y5drnftheuatevemzq';
export const TX = {
  refusedFinal: 'Oq8ss4Jmy+QBrHrCsMQftOkA1UbaDVnH41ZoujHohpo=',
  thiefRequest: 'z9/nC9GkuNIvPY4dOcnXGmUedUFIg/XlAoz8/vkCSg8=',
  sealLeaked: '/XiKvaic+uuIeI5ij/DABJsFM5ifc9/IPLiU1+hxyzo=',
  voided: 'yCYUz4iAknh19x4DK1vjI0JONZR77+YjRteK2apCBQM=',
  lamport: 'qv68mT9A2rKAgWbGaxYYgr6xES3IlbRTbPuB/W+TeR4=',
  ownerSeal: 'O8bnv3j98tldHjRAsrSmzPW3HLGIcJkpmxh89Nq/wK0=',
};
export const SRC = {
  laws: 'https://github.com/gnolang/gno/blob/master/docs/LAWS.md',
  pr: 'https://github.com/gnolang/gno/pull/6537',
  upgrade: 'https://github.com/gnolang/gno/issues/6633',
};

const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer noopener">{children}<ExternalLink size={13} aria-hidden style={{ display: 'inline', marginLeft: 4, verticalAlign: '-1px' }} /></a>
);

/* 2. The first thing a judge sees: a thief with the right key, refused. */
export function FirstProof() {
  const { net } = useNet();
  const th = useThieves(net, 'vault');
  const rows = th.data?.state === 'ok' ? th.data.data.filter((t) => t.source === 'request') : [];
  const latest = rows[rows.length - 1];
  return (
    <section className="cm-sec cm-sec--grid" id="first" aria-labelledby="first-h">
      <div className="cm-wrap">
        <div className="cm-sec__head cm-sec__head--split">
          <Rise as="h2" id="first-h" className="cm-display cm-h2" text="The right key. No coins." />
          <p className="cm-lead">Two transactions on Onyx, with real addresses. Open them on the explorer before you read anything else.</p>
        </div>
        <div className="cm-two">
          <Reveal className="cm-card cm-card__pad cm-out">
            <div className="cm-out__top"><h3 className="cm-display cm-h3">A Request from a sealed account</h3><Tag kind="RECORDED">Onyx, block 1,870,965</Tag></div>
            <p>The key of <span className="cm-mono">{shorten(OWNER, 10, 6)}</span> asks coalmine3 for <b>1.5 GNOT</b>. The signature is valid and the transaction succeeds. The vault pays nothing, returns 0, and writes the caller into the Hall of Thieves: <span className="cm-verdict cm-verdict--held">valid key, refused: account sealed</span>. The free balance stays at 2 GNOT.</p>
            <p style={{ margin: 0 }}><Ext href={txUrl('testnet', TX.refusedFinal)}>Open the transaction</Ext> · <Ext href={realmUrl('testnet', 'vault', 'thieves')}>Hall of Thieves on gnoweb</Ext></p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-out" delay={0.08}>
            <div className="cm-out__top"><h3 className="cm-display cm-h3">A thief's request, voided</h3><Tag kind="RECORDED">Onyx, block 1,871,017</Tag></div>
            <p>The published key of <span className="cm-mono">{shorten(DRILL, 10, 6)}</span> opens request #2 for 1 GNOT. The seed holder, who had never sealed, commits and seals. <code>Settle(2)</code> closes the request as <span className="cm-verdict cm-verdict--held">void: account sealed in coalqrc</span>, 12 blocks before it would have paid.</p>
            <p style={{ margin: 0 }}><Ext href={txUrl('testnet', TX.thiefRequest)}>The thief's request</Ext> · <Ext href={txUrl('testnet', TX.voided)}>The Settle that voided it</Ext> · <Ext href={realmUrl('testnet', 'vault', 'outflow/2')}>Request #2</Ext></p>
          </Reveal>
        </div>
        <p className="cm-muted" style={{ marginTop: 18 }}>
          {latest
            ? <><Tag kind="LIVE" /> Latest refused Request in coalmine3 right now: block {latest.height?.toLocaleString('en-US') ?? '?'}, from <span className="cm-mono">{shorten(latest.caller, 8, 5)}</span>{latest.amountUgnot !== undefined ? <>, {ugnotToGnot(latest.amountUgnot)} GNOT</> : null}, "{latest.reason}".</>
            : th.data?.state === 'not-deployed' ? <>coalmine3 is not on this network yet.</> : <>Reading the coalmine3 Hall of Thieves…</>}
          {' '}<Link to="/app/seal/commit">Seal your own account</Link> and send the same Request to see your address appear.
        </p>
      </div>
    </section>
  );
}

/* 3. Why this exists: the law, the fork, the freeze. */
export function WhyNow() {
  return (
    <section className="cm-sec" id="why" aria-labelledby="why-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="why-h" className="cm-display cm-h2" text="gno.land already wrote the rule." />
          <p className="cm-lead">gno.land already decided how accounts survive a quantum break. Coalmine is that decision, usable today, by any realm.</p>
        </div>
        <div className="cm-quotes">
          <Reveal as="div" className="cm-card cm-card__pad cm-quote">
            <Tag kind="RECORDED">LAWS.md</Tag>
            <blockquote>"Determine a protocol to register each account with two Merkle tree hash commits of at least 64 distinct Lamport signature public keys with one commit using only the sha256 hash function and the other commit using a different hash function family such as sha3 (Quantum Recovery Commit)…"</blockquote>
            <p className="cm-muted">coalqrc registers exactly that: 64 Lamport keys under a SHA-256 root and a Keccak-256 root. <Ext href={SRC.laws}>Read LAWS.md</Ext></p>
          </Reveal>
          <Reveal as="div" className="cm-card cm-card__pad cm-quote" delay={0.06}>
            <Tag kind="RECORDED">LAWS.md</Tag>
            <blockquote>"When warranted by a demonstrated quantum threat, GovDAO by Supermajority Decision may disable the re-use of public keys for all user transactions and freeze accounts that do not yet have a Quantum Recovery Commit."</blockquote>
            <p className="cm-muted">The freeze itself shipped in the v1.9.0 chain upgrade, which lets governance freeze accounts (<code>auth:p:frozen_addrs</code>). <Ext href={SRC.upgrade}>Issue #6633</Ext></p>
          </Reveal>
          <Reveal as="div" className="cm-card cm-card__pad cm-quote" delay={0.12}>
            <Tag kind="RECORDED">PR #6537</Tag>
            <blockquote>"Parked as draft, per Jae's post of 2026-12-05: account safety comes from a seed-based recovery fork, not a new key type."</blockquote>
            <p className="cm-muted">The author of the ML-DSA-65 pull request, explaining why a new key type was set aside. Coalmine anchors to the seed, as that post says. <Ext href={SRC.pr}>Read PR #6537</Ext></p>
          </Reveal>
        </div>
        <p className="cm-lead" style={{ marginTop: 26 }}>A fork that rescues accounts needs to know, for each account, what the seed holder committed to before the break. coalqrc writes that record today, every vault built on it refuses the curve key the moment the seal lands, and <code>coalqrc.IsSealed(addr)</code> is a plain on-chain answer a freeze process could check before it freezes an account.</p>
      </div>
    </section>
  );
}

/* 4. Two tracks: Seal (prepared) and Rescue (leaked, unprepared). */
export function Tracks() {
  return (
    <section className="cm-sec cm-sec--grid" id="how" aria-labelledby="tracks-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="tracks-h" className="cm-display cm-h2" text="Seal before. Rescue after." />
          <p className="cm-lead">One registry, two ways in. Both end with coins that move only on a one-time Lamport signature from the seed.</p>
        </div>
        <div className="cm-two">
          <Reveal className="cm-card cm-card__pad cm-out">
            <div className="cm-out__top"><h3 className="cm-display cm-h3">Seal: you are safe, stay safe</h3><Tag kind="LIVE">coalqrc</Tag></div>
            <ol className="cm-steps-list">
              <li><b>Commit</b> one hash from your seed. It reveals nothing.</li>
              <li><b>Seal</b> 5 blocks later, from the account itself, with the account xpub. Final after D2 blocks (20 on Onyx, 1,200 on mainnet).</li>
              <li>From then on a curve-key <code>Request</code> is refused and logged in every vault that asks coalqrc. A stolen key earns its holder a row in the Hall of Thieves.</li>
            </ol>
            <p style={{ margin: 0 }}><Link className="cm-btn cm-btn--primary cm-btn--sm" to="/app/seal/commit"><span>Seal an account</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link></p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-out" delay={0.08}>
            <div className="cm-out__top"><h3 className="cm-display cm-h3">Rescue: leaked, and never sealed</h3><Tag kind="RECORDED">ran on Onyx</Tag></div>
            <ol className="cm-steps-list">
              <li>The thief's withdrawal waits out the vault delay (30 blocks on Onyx, 1,200 on mainnet).</li>
              <li>Inside that window the seed holder commits and seals, or escalates with the ancestor proof from any wallet if the account's gas is being swept.</li>
              <li><code>Settle</code> voids the thief's request, and the coins leave with a Lamport signature the curve key cannot make.</li>
            </ol>
            <p style={{ margin: 0 }}><Link className="cm-btn cm-btn--sm" to="/app/rescue/start"><span>Walk through a rescue</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link></p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* 5. Key versus seed: the difference from the other quantum entries. */
export function KeyVsSeed() {
  return (
    <section className="cm-sec" id="seed" aria-labelledby="seed-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="seed-h" className="cm-display cm-h2" text="Bound to the seed, not the key." />
          <p className="cm-lead">Registering a post-quantum key is the easy part. The hard part is who gets to register it.</p>
        </div>
        <div className="cm-scroll-x">
          <table className="cm-table cm-compare">
            <thead><tr><th scope="col"></th><th scope="col">Registers with</th><th scope="col">If the key already leaked</th></tr></thead>
            <tbody>
              <tr><th scope="row">Sequoia (SLH-DSA identities)</th><td>a transaction from the account's current key</td><td>whoever registers first is protected, and that can be the thief</td></tr>
              <tr><th scope="row">RootLatch (Lamport recovery key)</th><td>a transaction from the account's current key</td><td>whoever registers first is protected, and that can be the thief</td></tr>
              <tr><th scope="row"><b>Coalmine (coalqrc)</b></th><td>a proof from the seed: the account xpub that derives the address, or the hardened m/44'/118' ancestor</td><td>a thief with only this account's key cannot seal; the seed holder seals or escalates, and the earliest commit wins (tested in <code>p/qrc</code>, run on Onyx)</td></tr>
            </tbody>
          </table>
        </div>
        <p className="cm-muted" style={{ marginTop: 14 }}>Both are good engineering, and Sequoia's pure-Gno SLH-DSA is a strong piece of work. The difference is the anchor: a key can be copied, the seed's derivation proof cannot be produced from the key alone.</p>
      </div>
    </section>
  );
}

const IMPORT = `import "gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc"

// Only for accounts that bound a Quantum Recovery Commit:
if !coalqrc.IsSealed(to) { panic("seal your account first") }

// Release funds only on a one-time Lamport proof, checked and burned by coalqrc:
if err := coalqrc.Authorize(cross(cur), addr, leaf, "withdraw:<to>:<amount>",
    sigHex, otherHex, pathShaHex, pathKecHex); err != nil {
    panic(err)
}`;

/* 6. Reuse: any realm inherits every seal. */
export function Import() {
  return (
    <section className="cm-sec cm-sec--grid" id="import" aria-labelledby="import-h">
      <div className="cm-wrap">
        <div className="cm-sec__head cm-sec__head--split">
          <Rise as="h2" id="import-h" className="cm-display cm-h2" text="Two lines in your realm." />
          <p className="cm-lead">coaltipjar is a second consumer, 122 lines of Gno with no seal logic of its own. It asks coalqrc, and inherits every seal users already made.</p>
        </div>
        <Reveal className="cm-card cm-card__pad">
          <Code text={IMPORT} />
          <p className="cm-muted" style={{ margin: '14px 0 0' }}>Recorded on Onyx: a tip to a sealed account, a <Ext href={txUrl('testnet', 'rezyvyNBC1d6J2w9MIgxq2TwPDDCT9w6AdEuR3aq8yE=')}>0.6 GNOT Lamport withdrawal</Ext>, its replay refused, and a tip to an unsealed account refused. <Link to="/app/tipjar">Open the tip jar</Link></p>
        </Reveal>
      </div>
    </section>
  );
}

const LIMITS: [string, string][] = [
  ['Mainnet is new', 'The realms are deployed on gnoland-1, but the recorded seal, refusal and rescue runs are Onyx transactions. The practice drill is testnet only, and nothing here is audited.'],
  ['A refused Request is not free', 'The thief\'s transaction succeeds and pays its own gas plus a storage deposit of about 0.1 GNOT for the Hall of Thieves row. The vault pays nothing.'],
  ['A sweeper can block your Seal', 'Seal must come from the account itself, so a bot that drains the account\'s gas can stop it. Escalate works from any wallet, at the cost of revealing m/44\'/118\' and moving to a new seed.'],
  ['Unsealed and unwatched loses', 'A thief\'s Request on an unsealed account pays out after the delay (30 blocks on Onyx, 1,200 on mainnet) unless the seed holder seals inside that window.'],
  ['Sealing links the accounts of one seed', 'Sealing publishes a value shared by every account made from the same seed phrase. After that, if the key of any one of them leaks, all of them are open. Seal an account whose seed has no others, or empty the others first. This matters most after a leak.'],
  ['A leaked seed phrase', 'The seed is the root of authority here. If the seed itself leaks, Coalmine cannot tell you from the thief.'],
  ['A thief with key and xpub', 'Someone holding both the curve key and the account xpub can seal first with their own roots. The seed holder then wins only with Escalate inside D2 (20 blocks on Onyx, about 70 minutes on mainnet), so a watcher matters.'],
  ['64 leaves, shared, no rotation', 'Each seal has 64 one-time Lamport keys in total, shared by every realm that uses coalqrc. After 64 spends the rest is stuck. Not audited.'],
  ['Heavy, CLI-only spends', 'Measured on Onyx: Seal about 0.55 billion gas, Escalate about 0.8 billion, a Lamport spend about 0.28 billion. Spends carry about 34 KB of arguments, so they run from the command line, not the browser.'],
];

/* Honest limits, written as plainly as the claims. */
export function Limits() {
  return (
    <section className="cm-sec" id="limits" aria-labelledby="limits-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="limits-h" className="cm-display cm-h2" text="What it does not do." />
          <p className="cm-lead">Read these before you trust it with coins.</p>
        </div>
        <div className="cm-limits">
          {LIMITS.map(([h, p], i) => (
            <Reveal key={h} className="cm-card cm-card__pad" delay={i * 0.04}>
              <h3 className="cm-h3" style={{ margin: '0 0 8px' }}>{h}</h3>
              <p className="cm-muted" style={{ margin: 0 }}>{p}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
