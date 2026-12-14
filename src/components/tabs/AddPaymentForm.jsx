import { useState, useMemo, useDeferredValue } from 'react';
import { today } from '../../utils/format';
import styles from './PaymentHistory.module.css';

const MAX_RESULTS = 30;
const labelFor = (c) =>
  `${c.firstname} ${c.lastname}${c.product_name ? ` (${c.product_name})` : ''}`;

// Has its own state, so typing here never re-renders the history tables.
export default function AddPaymentForm({ customers, paidByDate, onSubmit }) {
  const [creditId, setCreditId] = useState('');
  const [query, setQuery] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Build each searchable name once, not on every keystroke.
  const options = useMemo(
    () =>
      customers
        .filter((c) => c.remaining_balance > 0)
        .map((c) => ({ id: c.id, label: labelFor(c), text: labelFor(c).toLowerCase() })),
    [customers]
  );

  // Matching runs just after the keystroke is painted, and stops at the
  // first MAX_RESULTS + 1 hits instead of scanning/returning every customer.
  const rawQ = creditId ? '' : query.trim().toLowerCase();
  const q = useDeferredValue(rawQ);
  const matches = useMemo(() => {
    if (!open) return [];
    const out = [];
    for (const o of options) {
      if (o.text.includes(q) || o.text.replace(/[()]/g, '').includes(q)) {
        out.push(o);
        if (out.length > MAX_RESULTS) break;
      }
    }
    return out;
  }, [open, options, q]);
  // Customers who already have a payment on the selected date.
  const paidOnDate = paidByDate.get(date);
  const isPaid = (id) => !!paidOnDate && paidOnDate.has(id);
  const blocked = isPaid(creditId);

  const pick = (o) => {
    setCreditId(o.id);
    setQuery(o.label);
    setOpen(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!creditId || blocked) return;
    setLoading(true);
    const ok = await onSubmit(creditId, amount, date);
    setLoading(false);
    if (!ok) return;
    setCreditId('');
    setQuery('');
    setAmount('');
    setDate(today());
  };

  return (
    <div className={styles.formCard}>
      <h3 className={styles.formTitle}>Add Payment</h3>
      <form onSubmit={handleSubmit}>
        <div className={styles.grid}>
          <div className={`${styles.group} ${styles.picker}`}>
            <label className="label">Select Customer</label>
            <input
              className="input"
              placeholder="Type to search customer"
              autoComplete="off"
              value={query}
              onFocus={(e) => {
                setOpen(true);
                e.target.select();
              }}
              onClick={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !open) return;
                e.preventDefault();
                const first = matches.find((o) => !isPaid(o.id));
                if (first) pick(first);
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                setCreditId('');
                setOpen(true);
              }}
            />
            {open && (
              <ul className={styles.results} onMouseDown={(e) => e.preventDefault()}>
                {matches.slice(0, MAX_RESULTS).map((o) => {
                  const paid = isPaid(o.id);
                  return (
                    <li key={o.id}>
                      <button type="button" disabled={paid} onClick={() => pick(o)}>
                        {o.label}
                        {paid ? ' ✓ Already paid on this date' : ''}
                      </button>
                    </li>
                  );
                })}
                {matches.length === 0 && <li className={styles.resultNote}>No customer found</li>}
                {matches.length > MAX_RESULTS && (
                  <li className={styles.resultNote}>Keep typing to narrow the results</li>
                )}
              </ul>
            )}
            {blocked && (
              <p className={styles.duplicateWarning}>
                ✓ Already paid on this date. Change the date first to add another payment.
              </p>
            )}
          </div>

          <div className={styles.group}>
            <label className="label">Payment Amount</label>
            <input className="input" type="number" min="1" required placeholder="0"
              value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>

          <div className={styles.group}>
            <label className="label">Payment Date</label>
            <input className="input" type="date" required
              value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <button type="submit" className="btn btn-success" disabled={loading || !creditId || blocked}>
          {loading ? 'Adding' : 'Add Payment'}
        </button>
      </form>
    </div>
  );
}