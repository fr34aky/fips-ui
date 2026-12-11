import type { ReactNode } from 'react';
import { Card, Chip, ErrorNote, KV, type Tone } from '../components/ui';
import type { ExitMint, ExitOrder, ExitPackage, ExitReportResult, ExitWalletReport, Reported } from '../lib/admin';
import { fmtBytes, fmtNum, fmtTime, shortKey } from '../lib/format';

/** A grant from 2^53 bytes on is time sold as bytes too many to use up: no limit of bytes. */
const NO_LIMIT = 2 ** 53;
/** The orders shown, of the newest 200 the payment service gives. */
const ORDERS_SHOWN = 50;
/** The most orders the payment service gives (payd's MAX_ORDERS): `fips-exit orders` shows no more either. */
const ORDERS_GIVEN = 200;
/** The packages shown, newest first; `sudo fips-exit packages` lists them all. */
const PACKAGES_SHOWN = 100;
/** The payment service's words for a package: live, used-up, over or revoked. */
const STANDING: Record<string, { tone: Tone; title: string }> = {
  live: { tone: 'good', title: 'Its members can use it' },
  'used-up': { tone: 'neutral', title: 'All its bytes are used' },
  over: { tone: 'neutral', title: 'Its time is over' },
  revoked: { tone: 'warn', title: 'Taken back: fips-exit-pay revoke' },
};
/** And for an order: open, paid, more (paid on the chain, its address still taking more until it ends) or ended
 * (it ended unpaid). */
const ORDER_STATE: Record<string, { tone: Tone; title: string }> = {
  open: { tone: 'neutral', title: 'Not paid yet' },
  paid: { tone: 'good', title: 'Paid: its package was made' },
  more: { tone: 'good', title: 'Paid on the chain: its address takes more until it ends' },
  ended: { tone: 'neutral', title: 'It ended unpaid' },
};
const sat = (n: number) => `${fmtNum(n)} sat`;
/** How an order is paid, in fips-exit's words: with a token, by a Lightning invoice, or on the chain. */
const PAID_BY: Record<string, string> = { cashu: 'token', bolt11: 'invoice', onchain: 'chain' };
const DOCS = 'https://github.com/fr34aky/fips-exit/blob/main/docs/selling-access.md';

function Failed({ what, r }: { what: string; r: Reported<unknown> | undefined }) {
  if (!r || r.ok) return null;
  return <ErrorNote>{what} could not be read: {r.error}</ErrorNote>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid gap-2"><h3 className="text-sm font-medium">{title}</h3>{children}</section>;
}

/** A Lightning offer is long: its beginning and its end say which it is (as `fips-exit wallet` shows it). */
const payee = (to: string) => (to.toLowerCase().startsWith('lno1') && to.length > 48 ? `the offer ${to.slice(0, 24)}…${to.slice(-16)}` : to);

function Wallet({ w }: { w: ExitWalletReport }) {
  const sum = (k: keyof Pick<ExitMint, 'holds' | 'underWay' | 'sold' | 'paidOut'>) => w.mints.reduce((a, m) => a + m[k], 0);
  return (
    <>
      {!w.mints.length ? <p className="text-xs text-ink-3">No mint is named: MINTS, under Settings.</p> : (
        <div className="overflow-x-auto"><table className="data"><thead><tr>
          <th>Mint</th><th>State</th><th className="text-right">Holds</th><th className="text-right">Under way</th><th className="text-right">Sold</th><th className="text-right">Paid out</th><th>Takes</th>
        </tr></thead><tbody>
          {w.mints.map((m) => (
            <tr key={m.url}>
              <td className="mono text-xs break-all">{m.url}{m.full && <Chip tone="warn" dot={false} className="ml-2" title="The wallet holds WALLET_CAP at this mint: nothing is sold here until some is paid out">full</Chip>}</td>
              <td><Chip tone={m.state === 'reached' ? 'good' : 'warn'} dot={false}>{m.state}</Chip></td>
              <td className="text-right mono text-xs">{sat(m.holds)}</td>
              <td className="text-right mono text-xs">{sat(m.underWay)}</td>
              <td className="text-right mono text-xs">{sat(m.sold)}</td>
              <td className="text-right mono text-xs">{sat(m.paidOut)}</td>
              <td className="text-xs">{['tokens', ...(m.invoices ? ['invoices'] : []), ...(m.chain ? ['chain'] : [])].join(', ')}{m.invoices === null && <span className="text-ink-3" title="The mint has not been reached yet"> (invoices: not known)</span>}</td>
            </tr>
          ))}
          {w.mints.length > 1 && <tr className="font-medium"><td>All mints</td><td></td><td className="text-right mono text-xs">{sat(sum('holds'))}</td><td className="text-right mono text-xs">{sat(sum('underWay'))}</td><td className="text-right mono text-xs">{sat(sum('sold'))}</td><td className="text-right mono text-xs">{sat(sum('paidOut'))}</td><td></td></tr>}
        </tbody></table></div>
      )}
      <ul className="text-xs text-ink-3 grid gap-0.5">
        {w.cap !== null && <li>{w.cap ? <>It may hold {sat(w.cap)} at a mint (WALLET_CAP): from there on nothing is sold at that mint.</> : 'It may hold any amount (WALLET_CAP=0).'}</li>}
        {w.sweepAbove !== null && <li>{w.sweepTo ? <>Above {sat(w.sweepAbove)} at a mint it is sent on to <span className="mono break-all">{payee(w.sweepTo)}</span> (SWEEP_TO, SWEEP_ABOVE).</> : 'It is sent on nowhere by itself (SWEEP_TO is not set).'}</li>}
        <li>What the wallet holds is whoever's has its seed, <code>/var/lib/fips-exit-payd/seed</code>: keep a copy of it, and keep it safe. Taking money out is done from a shell: <code>sudo fips-exit wallet</code> (<a className="underline" href={DOCS} target="_blank" rel="noreferrer">Selling access</a>).</li>
      </ul>
    </>
  );
}

function Packages({ list, total }: { list: ExitPackage[]; total: number }) {
  if (!list.length) return <p className="text-xs text-ink-3">None sold or given yet.</p>;
  return (
    <>
    <div className="overflow-x-auto"><table className="data"><thead><tr>
      <th>Package</th><th>Standing</th><th className="text-right">Left</th><th className="text-right">Used</th><th>Until</th><th className="text-right">Members</th>
    </tr></thead><tbody>
      {list.slice(0, PACKAGES_SHOWN).map((p) => {
        const used = p.usedIn + p.usedOut;
        const standing = STANDING[p.standing];
        return (
          <tr key={p.package}>
            <td><div className="mono text-xs">{p.package}</div>{p.label && <div className="text-xs text-ink-3 break-words">{p.label}</div>}</td>
            <td><Chip tone={standing?.tone ?? 'neutral'} dot={false} title={standing?.title}>{p.standing}</Chip></td>
            <td className="text-right mono text-xs">{p.granted >= NO_LIMIT ? <span title="Sold by time: bytes too many to use up">no limit</span> : fmtBytes(Math.max(0, p.granted - used))}</td>
            <td className="text-right mono text-xs" title={`${fmtBytes(p.usedIn)} from its members, ${fmtBytes(p.usedOut)} to them`}>{fmtBytes(used)}</td>
            <td className="text-xs">{p.until === null ? <span className="text-ink-3">–</span> : fmtTime(p.until * 1000, true)}</td>
            <td className="text-right text-xs" title={p.members.join('\n') || 'none yet'}>{p.members.length}</td>
          </tr>
        );
      })}
    </tbody></table></div>
    {total > PACKAGES_SHOWN && <p className="text-xs text-ink-3">The newest {PACKAGES_SHOWN} of {fmtNum(total)}; <code>sudo fips-exit packages</code> lists them all.</p>}
    </>
  );
}

function Orders({ list, total }: { list: ExitOrder[]; total: number }) {
  if (!list.length) return <p className="text-xs text-ink-3">None yet.</p>;
  return (
    <>
      <div className="overflow-x-auto"><table className="data"><thead><tr>
        <th>When</th><th>State</th><th>By</th><th className="text-right">Price</th><th className="text-right">Arrived</th><th className="text-right">Fee</th><th>Offer</th><th>Package</th><th>Buyer</th>
      </tr></thead><tbody>
        {list.slice(0, ORDERS_SHOWN).map((o) => (
          <tr key={o.order}>
            <td className="text-xs whitespace-nowrap" title={o.order}>{fmtTime(o.created * 1000, true)}</td>
            <td><Chip tone={ORDER_STATE[o.state]?.tone ?? 'neutral'} dot={false} title={ORDER_STATE[o.state]?.title}>{o.state}</Chip></td>
            <td className="text-xs">{PAID_BY[o.method] ?? o.method}</td>
            <td className="text-right mono text-xs">{sat(o.sat)}</td>
            <td className="text-right mono text-xs">{sat(o.paidSat)}</td>
            <td className="text-right mono text-xs">{sat(o.feeSat)}</td>
            <td className="text-xs">{o.offer}</td>
            <td className="mono text-xs">{o.package ?? <span className="text-ink-3">–</span>}</td>
            <td className="mono text-xs" title={o.buyer}>{o.buyer.startsWith('npub1') ? shortKey(o.buyer, 10, 4) : o.buyer}</td>
          </tr>
        ))}
      </tbody></table></div>
      {total > ORDERS_SHOWN && <p className="text-xs text-ink-3">The newest {ORDERS_SHOWN} of {total >= ORDERS_GIVEN ? `the newest ${ORDERS_GIVEN}, the most the payment service gives` : total}.</p>}
    </>
  );
}

/**
 * Selling access, as it runs (fips-exit 0.12.0 on, helper v20): the payment service, the wallet at each mint, the
 * packages and the newest orders, as fips-exit's read commands say them. Admins only: it is the exit's money, and
 * its buyers' addresses. Nothing here changes anything.
 */
export function SellingAccess({ result, error, stale, note }: { result: ExitReportResult | null; error: string | null; stale: boolean; note?: ReactNode }) {
  const r = result?.reports;
  const svc = r?.status?.ok ? r.status.value.paid : null;
  return (
    <Card title="Selling access" hint={`What the payment service sells and holds, as fips-exit says it${result ? `, as of ${fmtTime(result.at)}` : ''}. Read every 30 seconds while this page is open.`}>
      {note ?? (error && !result ? <ErrorNote>{error}</ErrorNote> : !r ? <p className="text-xs text-ink-3">Reading…</p> : (
        <div className="grid gap-5">
          {error ? <ErrorNote>The last reading failed: {error}. What is shown is from {fmtTime(result!.at)}.</ErrorNote>
            : stale && <p className="text-xs text-warn">What is shown is from {fmtTime(result!.at)}: a newer reading is still under way.</p>}
          <Section title="Payment service">
            <Failed what="The exit's status" r={r.status} />
            {svc && <KV items={[
              ['Its page', svc.page ? <a className="mono text-xs underline break-all" href={svc.page} target="_blank" rel="noreferrer">{svc.page}</a> : <span className="text-xs text-warn">{svc.why ?? 'none'}</span>],
              ['Answering', svc.answering ? <Chip tone="good" dot={false}>yes</Chip> : <Chip tone="warn" dot={false}>no</Chip>],
              ['Accounts', <span>{svc.accounts ?? '–'} <span className="text-xs text-ink-3">held by fips-exitd, one for each package</span></span>],
            ]} />}
          </Section>
          {!result!.paid ? <p className="text-xs text-ink-3">The wallet, the packages and the orders are read from the next reading on: the last was before ACCESS was paid.</p> : <>
          <Section title="Wallet">
            <Failed what="The wallet" r={r.wallet} />
            {r.wallet?.ok && <Wallet w={r.wallet.value} />}
          </Section>
          <Section title="Packages">
            <Failed what="The packages" r={r.packages} />
            {r.packages?.ok && <Packages list={r.packages.value.packages} total={r.packages.value.total} />}
          </Section>
          <Section title="Orders">
            <Failed what="The orders" r={r.orders} />
            {r.orders?.ok && <Orders list={r.orders.value.orders} total={r.orders.value.total} />}
          </Section>
          </>}
        </div>
      ))}
    </Card>
  );
}
