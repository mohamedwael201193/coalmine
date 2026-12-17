import { NAMESPACE } from '../../chain/networks';

/** The recorded mainnet run (gno/MAINNET.md). Both roles were ours; every row is a real gnoland-1 transaction. */
export type ProofActor = 'owner' | 'thief' | 'vault';

export interface ProofStep { block: string; actor: ProofActor; title: string; what: string; hash: string }

export const PROOF_ACCOUNT = 'g14fvejyq9vt8fgmkm4z2anc7tzy4adztdewyjrf';
export const PROOF_THIEF_DEST = 'g1exu0fp83jnuaxen8rznry32zqawd8dcxq7j0as';
export const PROOF_ACCOUNT_URL = `https://gno.land/r/${NAMESPACE}/coalvault:account/${PROOF_ACCOUNT}`;
export const PROOF_OUTFLOW_URL = `https://gno.land/r/${NAMESPACE}/coalvault:outflow/1`;
export const PROOF_FIRST = '2,321,941';
export const PROOF_LAST = '2,323,155';

export const PROOF_STEPS: ProofStep[] = [
  { block: '2,321,941', actor: 'owner', title: 'Owner deposits 1.5 GNOT', what: 'Real GNOT goes into the Coalmine vault. The account has no seal yet.', hash: 'tl3eohxvzZ4v/vByL4KF1OKW6o+kyaf3laLwNYW2seI=' },
  { block: '2,321,942', actor: 'thief', title: 'Thief asks for all 1.5 GNOT', what: 'The thief holds the real private key. The vault makes the request wait.', hash: 'j2cktEtgIdT1oBVNauzFfE1Ax6+0Nbr9DTYtsSyN6Os=' },
  { block: '2,321,943', actor: 'thief', title: 'Thief seals the account first', what: 'The signature is valid, so the chain accepts the seal. It is not final yet.', hash: 'pUnsS/8wzetSgW7pN8GpCcsOwXAObgKwLg8P2na/MdU=' },
  { block: '2,321,944', actor: 'owner', title: 'Owner commits to a seed proof', what: 'A hidden commitment. It reveals nothing about the seed phrase yet.', hash: '4xdIEvqOWf0D1U/z9PO04BLL1023gPrWs6P86HS/7f8=' },
  { block: '2,321,952', actor: 'owner', title: 'Seed proof replaces the thief\u2019s seal', what: 'The realm checks the seed-phrase proof on chain and throws the thief\u2019s seal out.', hash: 'OeX7KXsG1e1OZ0ObXHVFYoFyhST3uVR2OvmkQNgXxbs=' },
  { block: '2,321,953', actor: 'vault', title: 'Thief\u2019s request voided: 0 GNOT paid', what: 'The vault closes the waiting request as void. Nothing goes to the thief.', hash: 'B2xe8mBp7lKsA+JU9MFMFvFFM4JPxzYxCjPlceIZduc=' },
  { block: '2,323,155', actor: 'owner', title: 'Owner moves all 1.5 GNOT', what: 'Spent to a fresh address with a one-time key from the owner\u2019s recovery words.', hash: '6TbkF4LKntu82EROhKvDKXS7781k0b3Wy6BqtrF+EHo=' },
];

export const ACTOR_WORD: Record<ProofActor, string> = { owner: 'Owner', thief: 'Thief', vault: 'Vault' };

/** Why the account page on gno.land reads "refused 0". */
export const ACCOUNT_CAPTION = 'The account page shows refused 0 because the thief’s request was voided by the seed proof, not refused. Spent by signature: 1.5 GNOT.';

/** The one sentence on what runs where. */
export const ON_CHAIN_ONLY = 'The Mainnet realms run fully on chain: no backend, relayer, oracle, or keeper. The only server is a testnet-only faucet for the no-wallet /practice run, and it refuses mainnet.';

export const PROOF_DISCLOSURE = 'Honest note: we played both roles, owner and thief. The account, the key, the GNOT and every transaction are real and on mainnet.';
