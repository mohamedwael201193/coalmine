import { describe, expect, it } from 'vitest';
import { parseCommit, parseQrcAccount, parseQrcOverview, parseTipJar, parseTipJarAccount } from '../chain/parse';

// Fixtures copied from the string building in gno/r/coalqrc/coalqrc.gno and gno/r/coaltipjar/coaltipjar.gno.
const A = 'g1wgnj7w4lezcp522xneyw69fdtzcyfhkf4nf3ys';
const SHA = 'a'.repeat(64);
const KEC = 'b'.repeat(64);

describe('coalqrc', () => {
  it('reads the overview table', () => {
    const md = [
      '# coalqrc: seal your account, anchored to your seed', '',
      '**Quantum Recovery Commit registry** · network **TESTNET (onyx-1)** · block 1871100 (LIVE)', '',
      '## Status (LIVE)', '', '| | |', '|---|---|',
      '| Sealed accounts (provisional + final) | 2 |', '| Commits / seal events | 2 / 3 |', '| Lamport leaves burned by Authorize | 4 |',
      '| Dispute window D2 | 20 blocks |', '| Commit age N | 5 blocks |',
    ].join('\n');
    expect(parseQrcOverview(md)).toMatchObject({ sealed: 2, commits: 2, sealEvents: 3, leavesUsed: 4, D2: 20, N: 5, height: 1871100 });
  });
  it('reads a final and a provisional seal, and an unsealed account', () => {
    const body = (state: string) => `# Account ${A}\n\n| | (LIVE) |\n|---|---|\n| Seal | xpub proof, ${state} |\n| SHA-256 root | \`${SHA}\` |\n| Keccak-256 root | \`${KEC}\` |\n| Commit height / bind height | 1870931 / 1870942 |\n| Sent by | ${A} |\n| Overrides | 0 |\n| Leaves used | 1 of 64 |\n`;
    expect(parseQrcAccount(A, body('FINAL since block 1870962'))).toMatchObject({ bound: true, kind: 'xpub', final: true, finalHeight: 1870962, rootSha: SHA, rootKec: KEC, commitHeight: 1870931, bindHeight: 1870942, sentBy: A, leavesUsed: 1 });
    expect(parseQrcAccount(A, body('provisional until block 1870962 (an earlier commit or an ancestor proof can still replace it)'))).toMatchObject({ bound: true, final: false, finalHeight: 1870962 });
    expect(parseQrcAccount(A, `# Account ${A}\n\nNot sealed. [How to seal](/r/x/coalqrc).\n`)).toMatchObject({ bound: false });
  });
  it('reads a commit page', () => {
    expect(parseCommit(`# Commit\n\n- hash: \`${SHA}\`\n- first seen at block 1870931 (RECORDED) from ${A}\n- reveal allowed from block 1870936\n`)).toEqual({ found: true, height: 1870931, committer: A, revealFrom: 1870936 });
    expect(parseCommit(`# Commit\n\nNo commit \`${SHA}\`.\n`).found).toBe(false);
  });
});

describe('coaltipjar', () => {
  it('reads the home line', () => {
    const md = '# Sealed tip jar\n\nNetwork block 1871200 (LIVE). Tip any address ...\n\n- bank: 1100000 ugnot, owed to jars: 1100000 ugnot, tipped all time: 1700000 ugnot, withdrawn all time: 600000 ugnot\n';
    expect(parseTipJar(md)).toMatchObject({ height: 1871200, bankUgnot: 1_100_000n, owedUgnot: 1_100_000n, tippedUgnot: 1_700_000n, withdrawnUgnot: 600_000n });
  });
  it('reads an account', () => {
    expect(parseTipJarAccount(`# Tip jar of ${A}\n\nSeal: xpub seal, final. Waiting tips: 1100000 ugnot.\n`)).toMatchObject({ address: A, sealed: true, final: true, sealKind: 'xpub', waitingUgnot: 1_100_000n });
    expect(parseTipJarAccount(`# Tip jar of ${A}\n\nSeal: no seal in coalqrc. Waiting tips: 0 ugnot.\n`)).toMatchObject({ sealed: false, waitingUgnot: 0n });
  });
});
