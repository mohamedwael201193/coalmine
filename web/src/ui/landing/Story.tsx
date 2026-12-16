import { ArrowRight, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { txUrl, NAMESPACE } from '../../chain/networks';
import { Code, Reveal, Rise, Tag } from '../bits';

export const SRC = {
  laws: 'https://github.com/gnolang/gno/blob/master/docs/LAWS.md',
  pr: 'https://github.com/gnolang/gno/pull/6537',
  upgrade: 'https://github.com/gnolang/gno/issues/6633',
};

const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer noopener">{children}<ExternalLink size={13} aria-hidden style={{ display: 'inline', marginLeft: 4, verticalAlign: '-1px' }} /></a>
);

/* The idea in ten seconds, then the two cases told simply. */
export function Scenarios() {
  return (
    <section className="cm-sec cm-sec--grid" id="how" aria-labelledby="sc-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="sc-h" className="cm-display cm-h2" text="Two ways it can go." />
          <p className="cm-lead">Your account key is one secret. A seal adds a second lock on the vault, with keys that a quantum computer cannot break. Whoever seals first holds it, and your seed phrase is the court of appeal.</p>
        </div>
        <div className="cm-two">
          <Reveal className="cm-card cm-card__pad cm-out">
            <div className="cm-out__top"><h3 className="cm-display cm-h3">You sealed first</h3><Tag kind="LIVE">practice run</Tag></div>
            <ol className="cm-steps-list">
              <li>You click once in your wallet. The page made 24 new recovery words for you.</li>
              <li>Your key leaks. The thief asks the vault for your coins. The vault says no and writes the thief into the Hall of Thieves.</li>
              <li>You withdraw with your 24 words. Only they can sign the one-time key the vault accepts.</li>
            </ol>
            <p style={{ margin: 0 }}><Link className="cm-btn cm-btn--primary cm-btn--sm" to="/practice"><span>Watch it, no wallet</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link></p>
          </Reveal>
          <Reveal className="cm-card cm-card__pad cm-out" delay={0.08}>
            <div className="cm-out__top"><h3 className="cm-display cm-h3">The thief sealed first</h3><Tag kind="LIVE">practice run</Tag></div>
            <ol className="cm-steps-list">
              <li>Your key leaked before you sealed. The thief seals your account with their own words.</li>
              <li>You prove you hold the wallet's seed phrase, which a key alone cannot do. That proof replaces the thief's seal while it is not final.</li>
              <li>The account is yours again, with your own recovery words.</li>
            </ol>
            <p style={{ margin: 0 }}><Link className="cm-btn cm-btn--sm" to="/app/rescue"><span>Someone sealed my account</span><ArrowRight size={18} className="cm-go" aria-hidden /></Link></p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* The recorded mainnet run (gno/MAINNET.md): the thief seals first, with the real key, and still loses. */
const RUN: [string, string, string][] = [
  ['2,321,942', 'The thief holds the real private key and asks the vault for all 1.5 GNOT. The vault makes the request wait.', 'j2cktEtgIdT1oBVNauzFfE1Ax6+0Nbr9DTYtsSyN6Os='],
  ['2,321,943', 'The thief seals the account too. The signature is valid, so the chain accepts it.', 'pUnsS/8wzetSgW7pN8GpCcsOwXAObgKwLg8P2na/MdU='],
  ['2,321,952', "The owner proves the seed phrase. The realm checks the proof and throws the thief's seal out.", 'OeX7KXsG1e1OZ0ObXHVFYoFyhST3uVR2OvmkQNgXxbs='],
  ['2,321,953', "The thief's request is closed as void. The thief got nothing.", 'B2xe8mBp7lKsA+JU9MFMFvFFM4JPxzYxCjPlceIZduc='],
  ['2,323,155', 'The owner moves all 1.5 GNOT to a fresh address with a one-time key.', '6TbkF4LKntu82EROhKvDKXS7781k0b3Wy6BqtrF+EHo='],
];
const RUN_ACCOUNT = 'g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf';

export function MainnetRun() {
  return (
    <section className="cm-sec" id="mainnet-run" aria-labelledby="run-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="run-h" className="cm-display cm-h2" text="The thief went first. The owner won." />
          <p className="cm-lead">This ran on gno.land mainnet on 16 December 2026 with 1.5 real GNOT at stake. The theft was stopped inside one minute. Both roles were ours; the account, the key and the transactions are real.</p>
        </div>
        <Reveal className="cm-card cm-card__pad">
          <ol className="cm-stops">
            {RUN.map(([block, what, hash], i) => (
              <li key={hash}>
                <span className="cm-mech__dot" style={{ width: 36, height: 36, fontSize: 17, borderWidth: 2 }} aria-hidden>{i + 1}</span>
                <h3>Block {block}</h3>
                <p>{what} <Ext href={txUrl('mainnet', hash)}>Open the transaction</Ext></p>
              </li>
            ))}
          </ol>
          <p style={{ margin: '22px 0 0' }}><Ext href={`https://gno.land/r/${NAMESPACE}/coalvault:account/${RUN_ACCOUNT}`}>Read this account on gno.land</Ext></p>
        </Reveal>
      </div>
    </section>
  );
}

/* Versus registering a post-quantum key with the account key alone. */
export function KeyVsSeed() {
  return (
    <section className="cm-sec" id="seed" aria-labelledby="seed-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="seed-h" className="cm-display cm-h2" text="Why not just register a key?" />
          <p className="cm-lead">Registering a post-quantum key is the easy part. The hard part is what happens when the old key already leaked.</p>
        </div>
        <div className="cm-scroll-x">
          <table className="cm-table cm-compare">
            <thead><tr><th scope="col"></th><th scope="col">Registers with</th><th scope="col">If the key already leaked</th></tr></thead>
            <tbody>
              <tr><th scope="row">Registering by key alone</th><td>one transaction from the account's current key</td><td>whoever registers first holds the seal, and that can be the thief</td></tr>
              <tr><th scope="row"><b>Coalmine</b></th><td>one transaction from the account's current key, which a seed proof can overturn for a while</td><td>the thief's seal is provisional until the window ends (about 24 hours on mainnet); your wallet seed phrase replaces it. After that it is final</td></tr>
            </tbody>
          </table>
        </div>
        <p className="cm-muted" style={{ marginTop: 14 }}>A key can be copied. The proof that you hold the seed phrase cannot be made from the key alone. If nobody reacts inside the window, the first seal stands.</p>
      </div>
    </section>
  );
}

/* Why this exists: the law, the fork, the freeze. One section, not the opening. */
export function WhyNow() {
  return (
    <section className="cm-sec" id="why" aria-labelledby="why-h">
      <div className="cm-wrap">
        <div className="cm-sec__head">
          <Rise as="h2" id="why-h" className="cm-display cm-h2" text="gno.land already wrote the plan." />
          <p className="cm-lead">The gno.land LAWS file has an advisory roadmap for a quantum break. Coalmine builds the first item of it as realms you can use today.</p>
        </div>
        <div className="cm-quotes">
          <Reveal as="div" className="cm-card cm-card__pad cm-quote">
            <Tag kind="RECORDED">LAWS.md</Tag>
            <blockquote>"Determine a protocol to register each account with two Merkle tree hash commits of at least 64 distinct Lamport signature public keys with one commit using only the sha256 hash function and the other commit using a different hash function family such as sha3 (Quantum Recovery Commit) that can be used to securely register/sign-for at least 64 new arbitrary (e.g. quantum-proof) public key bytes of any length determined in the future (e.g. after "D-day") for each commit."</blockquote>
            <p className="cm-muted">This is the first item of an advisory roadmap, not a rule the chain enforces. coalseal is the commit: 64 one-time keys under a SHA-256 root and a Keccak-256 root. coalkeys is the register and sign-for part: it signs in new public keys, up to 128 with one one-time key. <Ext href={SRC.laws}>Read LAWS.md</Ext></p>
          </Reveal>
          <Reveal as="div" className="cm-card cm-card__pad cm-quote" delay={0.06}>
            <Tag kind="RECORDED">LAWS.md</Tag>
            <blockquote>"When warranted by a demonstrated quantum threat, GovDAO by Supermajority Decision may disable the re-use of public keys for all user transactions and freeze accounts that do not yet have a Quantum Recovery Commit."</blockquote>
            <p className="cm-muted">The freeze shipped in the v1.9.0 chain upgrade (<code>auth:p:frozen_addrs</code>). <Ext href={SRC.upgrade}>Issue #6633</Ext></p>
          </Reveal>
          <Reveal as="div" className="cm-card cm-card__pad cm-quote" delay={0.12}>
            <Tag kind="RECORDED">PR #6537</Tag>
            <blockquote>"Parked as draft, per Jae's post of 2026-12-05: account safety comes from a seed-based recovery fork, not a new key type."</blockquote>
            <p className="cm-muted">The author of the ML-DSA-65 pull request, on why a new key type was set aside. Coalmine anchors to the seed. <Ext href={SRC.pr}>Read PR #6537</Ext></p>
          </Reveal>
        </div>
        <p className="cm-lead" style={{ marginTop: 26 }}><code>coalseal.IsSealed(addr)</code> is a plain on-chain answer a freeze process could check before it freezes an account.</p>
      </div>
    </section>
  );
}

export const IMPORT_SNIPPET = `import "gno.land/r/${NAMESPACE}/coalseal"

// Release funds only on a one-time signature of the owner's seal.
// Authorize PANICS on a bad signature, so there is no result to forget.
coalseal.Authorize(cross(cur), owner, leaf, "withdraw:"+to+":"+amount, proof)
// still running: the signature was valid and the key is burned`;

/* Reuse: one line in any realm. */
export function Import() {
  return (
    <section className="cm-sec cm-sec--grid" id="import" aria-labelledby="import-h">
      <div className="cm-wrap">
        <div className="cm-sec__head cm-sec__head--split">
          <Rise as="h2" id="import-h" className="cm-display cm-h2" text="One line in your realm." />
          <p className="cm-lead">A realm that wants to protect its users asks coalseal. <code>Authorize</code> panics unless the owner's one-time signature is valid, so a bad signature aborts the whole transaction. coaltips is the smallest example.</p>
        </div>
        <Reveal className="cm-card cm-card__pad">
          <Code text={IMPORT_SNIPPET} />
          <p className="cm-muted" style={{ margin: '14px 0 0' }}><code>proof</code> is a <code>[]byte</code> of 33,152 bytes (base64 in a transaction). The signed message is <code>coalseal:authorize:v4:chain:registry:consumer:addr:rootSha:rootKec:epoch:leaf:payload</code>. <Link to="/app/tipjar">Open the tip jar</Link></p>
        </Reveal>
      </div>
    </section>
  );
}

const LIMITS: [string, string][] = [
  ['What it protects', 'Coins in vaults that check coalseal, such as the Coalmine vault. Coins left in your wallet are not protected.'],
  ['A thief who seals first', 'A seal made with only a key becomes final after about 24 hours on mainnet. If you never react inside that window, the thief keeps the account. Watch your account.'],
  ['A leaked seed phrase', 'A seed phrase that leaks before your seal is final defeats it. After it is final, a leaked seed changes nothing.'],
  ['Your 24 recovery words', 'They are new words, not your wallet seed phrase. If you lose them after the seal is final, you lose the sealed coins. Anyone who has them can move those coins.'],
  ['Escalate is the last resort', "It publishes the m/44'/118' key. Strangers can then seal every other account of that seed, gno.land addresses included, and spend its Cosmos accounts. Move those coins out first."],
  ['A refused withdrawal is not free', "The thief's transaction succeeds and pays its own gas plus a small storage deposit for the Hall of Thieves row. The vault pays nothing."],
  ['63 spends per set of keys', 'Each set has 63 one-time spend keys and one more kept for renewing. Renew before the last is used.'],
  ['Not audited', 'The realms are new. Do not seal more than you can afford to lose. The practice run uses test coins only.'],
];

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

export { txUrl };
