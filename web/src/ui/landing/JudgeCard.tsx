import { SvgCheck } from '../bits';
import { useNet } from '../NetContext';
import { useChecks, readCommands, type Check } from '../../chain/checks';
import { Skeleton } from '../bits';

export function Receipt({ checks, loading, error }: { checks?: Check[]; loading: boolean; error?: boolean }) {
  const { net } = useNet();
  const cmd = readCommands(net);
  const mark = (c: Check) => (c.status === 'pass' ? 'cm-receipt__ok' : c.status === 'fail' ? 'cm-receipt__no' : 'cm-receipt__wait');
  const word = (c: Check) => (c.status === 'pass' ? 'PASS' : c.status === 'fail' ? 'FAIL' : 'WAIT');
  const pass = checks?.filter((c) => c.status === 'pass').length ?? 0;
  return (
    <div className="cm-receipt" role="region" aria-label="Verification receipt">
      <div className="cm-receipt__bar"><span>receipt · run in your browser just now</span><span>{checks ? `${pass}/${checks.length} pass` : '...'}</span></div>
      <div className="cm-receipt__body">
        <div><span className="cm-receipt__cmd">$ {cmd.gnokey}</span></div>
        {loading && <><Skeleton h={14} /><Skeleton h={14} w="70%" /></>}
        {error && <div className="cm-receipt__no">RPC unreachable. Retrying.</div>}
        {checks?.map((c) => (
          <div key={c.id}>
            <span className={mark(c)}>[{word(c)}]</span> {c.label}
            <div className="cm-receipt__out cm-break">{c.detail}</div>
          </div>
        ))}
        <div className="cm-muted" style={{ color: '#9d9684' }}>
          WAIT means the realm is not deployed yet. It never means a pass.
        </div>
      </div>
    </div>
  );
}

const ITEMS: [string, string][] = [
  ['Read the realm yourself', 'One gnokey or curl command returns the drill vault render straight from the RPC. No site in between.'],
  ['Check the key is the account', 'The page derives the address from the published private key and compares it with the one the realm names.'],
  ['Sign with it and watch it fail', 'Sign the withdrawal message in your browser, submit, and find your address in the Hall of Thieves.'],
  ['Run the tests and read the source', 'The keyproof and lamport packages carry the BIP-32 vectors and the adversarial cases. Source is on gnoweb.'],
];

export function JudgeCard() {
  const { net } = useNet();
  const q = useChecks(net);
  const checks = q.data;
  const doneAt = (i: number) => {
    if (!checks) return false;
    const m = [['rpc'], ['drillkey'], ['sig'], ['curve', 'realms']][i];
    return m.every((id) => checks.find((c) => c.id === id)?.status === 'pass');
  };
  const pendAt = (i: number) => !!checks && !doneAt(i) && [['rpc'], ['drillkey'], ['sig'], ['curve', 'realms']][i].every((id) => checks.find((c) => c.id === id)?.status !== 'fail');
  return (
    <div className="cm-judge">
      <div>
        {ITEMS.map(([h, p], i) => (
          <div className="cm-check" key={h}>
            <SvgCheck on={doneAt(i) || pendAt(i)} pending={pendAt(i)} />
            <div><h3>{h}</h3><p>{p}</p></div>
          </div>
        ))}
      </div>
      <Receipt checks={checks} loading={q.isLoading} error={q.isError} />
    </div>
  );
}
