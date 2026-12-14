import { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import Alert from '../shared/Alert';
import ConfirmModal from '../shared/ConfirmModal';
import ConfettiBurst from '../shared/ConfettiBurst';
import AddPaymentForm from './AddPaymentForm';
import { formatCurrency, formatDate, today, yesterday } from '../../utils/format';
import styles from './PaymentHistory.module.css';

// ── Edit Payment Modal ──
function EditPaymentModal({ payment, customers, onSave, onClose }) {
  const customer = customers.find((c) => c.id === payment.credit_id);
  const [amount, setAmount] = useState(String(payment.amount));
  const [date, setDate] = useState(payment.payment_date);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSave(payment.id, payment.credit_id, amount, date, payment.amount);
      onClose();
    } catch {
      /* handled by parent */
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()} role="dialog">
        <div className={styles.modalHeader}>
          <h3>Edit Payment</h3>
          <button className={styles.closeBtn} onClick={onClose} aria-label="Close">✕</button>
        </div>

        {customer && (
          <div className={styles.customerInfo}>
            <p><strong>Customer:</strong> {customer.firstname} {customer.lastname}</p>
            <p><strong>Product:</strong> {customer.product_name}</p>
            <p><strong>Original Amount:</strong> {formatCurrency(payment.amount)}</p>
            <p><strong>Original Date:</strong> {formatDate(payment.payment_date)}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.editForm}>
          <div className={styles.group}>
            <label className="label">New Payment Amount </label>
            <input className="input" type="number" min="1" required
              value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className={styles.group}>
            <label className="label">New Payment Date</label>
            <input className="input" type="date" required
              value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className={styles.modalActions}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancel</button>
            <button type="submit" className="btn btn-success" disabled={loading}>
              {loading ? 'Saving' : 'Update Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Does a payment match the "Search by Customer or Product" box?
// Matches customer name / product text, and ALSO the payment amount:
// typing a number (e.g. "300" or "₱1,500") matches every payment whose
// amount is exactly that number.
function matchesSearchText(p, customer, rawQuery) {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (customer) {
    const text = (customer.firstname + ' ' + customer.lastname + ' ' + (customer.product_name || '')).toLowerCase();
    if (text.includes(q)) return true;
  }
  const numeric = q.replace(/[₱,\s]/g, '');
  if (numeric !== '' && !Number.isNaN(Number(numeric))) {
    return Number(p.amount) === Number(numeric);
  }
  return false;
}

// Rows drawn per table before "Show more". Totals still count every payment.
const PAGE_SIZE = 50;

// ── Main Component ──
export default function PaymentHistory({ customers, payments, onAdd, onUpdate, onDelete }) {
  const [searchName, setSearchName] = useState('');
  const [searchDate, setSearchDate] = useState('');
  // The input updates instantly; the heavier history filtering follows just after.
  const historyQuery = useDeferredValue(searchName);
  const [limit, setLimit] = useState(PAGE_SIZE);
  useEffect(() => setLimit(PAGE_SIZE), [searchName, searchDate]);
  // Look customers up by id instead of scanning the whole list for every payment.
  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const [alert, setAlert] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Customers who already have a payment dated today — derived directly
  // from the live (realtime) payments list rather than a hand-maintained
  // flag. This is what makes the "already paid today" block always
  // accurate: adding, editing (e.g. changing a payment's date to today),
  // or deleting a payment all flow straight through `payments` and
  // recompute this instantly, with nothing to fall out of sync.
  const paidTodayIds = useMemo(() => {
    const todayStr = today();
    return new Set(
      payments.filter((p) => p.payment_date === todayStr).map((p) => p.credit_id)
    );
  }, [payments]);

  // Every customer who already has a payment on a given date (date -> Set of
  // customer ids). The Add Payment form uses it to gray out anyone already
  // paid on the SELECTED date, not just today.
  const paidByDate = useMemo(() => {
    const map = new Map();
    for (const p of payments) {
      let set = map.get(p.payment_date);
      if (!set) map.set(p.payment_date, (set = new Set()));
      set.add(p.credit_id);
    }
    return map;
  }, [payments]);

  // Confetti + payoff celebration state
  const [showConfetti, setShowConfetti] = useState(false);

  // Default view (nothing typed, no date picked): only today's and yesterday's
  // payments. Only those few rows are joined with customers, so the heavy
  // work over the full history is skipped until you actually search.
  const isDefaultView = !historyQuery.trim() && !searchDate;
  // Filter payments
  const { filtered, defaultNote } = useMemo(() => {
    if (isDefaultView) {
      const t = today();
      const y = yesterday();
      // `payments` is sorted newest-first, so stop as soon as we pass yesterday.
      let recent = [];
      let note = '';
      let latestPast = null;
      for (const p of payments) {
        if (p.payment_date > t) continue; // ignore future-dated entries
        if (latestPast === null) latestPast = p.payment_date;
        if (p.payment_date < y) break;
        recent.push(p);
      }
      // Nothing today/yesterday? Fall back to the most recent day with payments.
      if (recent.length === 0 && latestPast) {
        recent = payments.filter((p) => p.payment_date === latestPast);
        note = `No payments today or yesterday. Showing ${formatDate(latestPast)} only. Search to see other dates.`;
      } else {
        note = 'Showing today and yesterday only. Search to see other dates.';
      }
      const rows = recent
        .map((p) => ({ ...p, customer: customerById.get(p.credit_id) }))
        .filter((p) => p.customer);
      return { filtered: rows, defaultNote: note };
    }

    const result = [];
    for (const p of payments) {
      const customer = customerById.get(p.credit_id);
      if (!customer) continue;
      if (searchDate && p.payment_date !== searchDate) continue;
      if (!matchesSearchText(p, customer, historyQuery)) continue;
      result.push({ ...p, customer });
    }

    // When a payment date is selected, list the results alphabetically by
    // customer name (then product, then amount) so names are easy to find.
    if (searchDate) {
      const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
      result.sort((a, b) => {
        const nameA = `${a.customer.firstname} ${a.customer.lastname}`.trim();
        const nameB = `${b.customer.firstname} ${b.customer.lastname}`.trim();
        return (
          collator.compare(nameA, nameB) ||
          collator.compare(a.customer.product_name || '', b.customer.product_name || '') ||
          (a.amount || 0) - (b.amount || 0)
        );
      });
    }
    return { filtered: result, defaultNote: '' };
  }, [payments, customerById, historyQuery, searchDate, isDefaultView]);


  // ── Celebrate settled customers when browsing by date ──
  // Whenever the "Search by Payment Date" field is set (or changed) to a
  // date that has at least one fully-paid/settled customer, fire the
  // confetti burst — this makes it easy to spot at a glance which days
  // had a payoff. Guarded by a ref so it only fires on an actual date
  // change (not on every unrelated re-render / data refresh while the
  // same date stays selected).
  const lastCelebratedDateRef = useRef(null);
  useEffect(() => {
    if (!searchDate) {
      lastCelebratedDateRef.current = null;
      return;
    }
    if (searchDate === lastCelebratedDateRef.current) return;
    lastCelebratedDateRef.current = searchDate;

    const hasSettledOnDate = payments.some((p) => {
      if (p.payment_date !== searchDate) return false;
      const c = customers.find((cust) => cust.id === p.credit_id);
      return c && c.remaining_balance <= 0;
    });
    if (hasSettledOnDate) {
      setShowConfetti(true);
    }
  }, [searchDate, payments, customers]);

  // Search totals (from daily.php feature)
  const searchTotal = useMemo(() => {
    if (!searchDate && !historyQuery) return null;
    const subset = payments.filter((p) => {
      if (searchDate && p.payment_date !== searchDate) return false;
      if (!historyQuery) return true;
      return matchesSearchText(p, customerById.get(p.credit_id), historyQuery);
    });
    const total = subset.reduce((s, p) => s + (p.amount || 0), 0);
    const daysPaid = new Set(subset.map((p) => p.payment_date)).size;
    return { total, daysPaid };
  }, [payments, customerById, historyQuery, searchDate]);

  // When searching by name in the history tables, let the user know if
  // that customer already has a payment recorded today.
  const searchNameMatchesPaidToday = useMemo(() => {
    if (!searchName) return false;
    const q = searchName.toLowerCase();
    return customers.some(
      (c) =>
        paidTodayIds.has(c.id) &&
        (c.firstname + ' ' + c.lastname + ' ' + (c.product_name || '')).toLowerCase().includes(q)
    );
  }, [customers, paidTodayIds, searchName]);

  // Actually perform the payment submission (shared by the normal path
  // and the "add anyway" duplicate-confirmation path).
  const submitPayment = async (creditId, amount, paymentDate) => {
    // Last line of defence against a duplicate on the same date.
    if (paidByDate.get(paymentDate)?.has(creditId)) {
      setAlert({ type: 'error', message: 'This customer already has a payment on that date. Change the date first.' });
      return false;
    }
    try {
      const customer = customers.find((c) => c.id === creditId);
      const amt = Number(amount);
      const currentBalance = customer?.remaining_balance ?? 0;
      const willFullyPayOff = currentBalance > 0 && amt >= currentBalance;

      await onAdd(creditId, amount, paymentDate);

      if (willFullyPayOff) {
        setShowConfetti(true);
        setAlert({
          type: 'success',
          message: `🎉 ${customer.firstname} ${customer.lastname} just paid off their entire balance!`,
        });
      } else {
        setAlert({ type: 'success', message: 'Payment recorded successfully!' });
      }

      return true;
    } catch {
      setAlert({ type: 'error', message: 'Failed to add payment.' });
      return false;
    }
  };

  const handleUpdatePayment = async (paymentId, creditId, newAmount, newDate, oldAmount) => {
    try {
      await onUpdate(paymentId, creditId, newAmount, newDate, oldAmount);
      setAlert({ type: 'success', message: 'Payment updated successfully!' });
    } catch {
      setAlert({ type: 'error', message: 'Failed to update payment.' });
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget.id, deleteTarget.credit_id, deleteTarget.amount);
      setAlert({ type: 'success', message: 'Payment deleted successfully!' });
    } catch {
      setAlert({ type: 'error', message: 'Failed to delete payment.' });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleSearchReset = () => {
    setSearchName('');
    setSearchDate('');
  };

  const historyTables = useMemo(() => {
    // `filtered` is already limited to today/yesterday in the default view.
    const rows = filtered;
    const note = defaultNote;
    const outstandingPayments = rows.filter((p) => p.customer?.remaining_balance > 0);
    const paidPayments = rows.filter((p) => p.customer?.remaining_balance <= 0);
    const hidden =
      Math.max(outstandingPayments.length - limit, 0) + Math.max(paidPayments.length - limit, 0);

    return (
      <>
        {/* Outstanding Payments Table */}
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Payment History Outstanding Customers</h3>
          {note && <p className={styles.totalLabel} style={{ marginBottom: 10 }}>{note}</p>}
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Product</th>
                  <th>Amount</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {outstandingPayments.length === 0 ? (
                  <tr><td colSpan={5} className={styles.empty}>No payments to show. Search to see other dates.</td></tr>
                ) : (
                  outstandingPayments.slice(0, limit).map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.customer?.firstname} {p.customer?.lastname}
                        {p.customer && paidTodayIds.has(p.customer.id) && (
                          <span className={styles.paidTag}>✓ Paid this session</span>
                        )}
                      </td>
                      <td>{p.customer?.product_name}</td>
                      <td className={styles.amt}>{formatCurrency(p.amount)}</td>
                      <td>{formatDate(p.payment_date)}</td>
                      <td>
                        <div className={styles.actions}>
                          <button className="btn btn-warning btn-sm" onClick={() => setEditTarget(p)}>Edit</button>
                          <button className="btn btn-danger btn-sm" onClick={() => setDeleteTarget(p)}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Fully Paid Payments Table */}
        {paidPayments.length > 0 && (
          <div className={styles.section}>
            <h3 className={`${styles.sectionTitle} ${styles.paidTitle}`}>
              Payment History  Fully Paid Customers
            </h3>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Product</th>
                    <th>Amount</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {paidPayments.slice(0, limit).map((p) => (
                    <tr key={p.id} className={styles.paidRow}>
                      <td>{p.customer?.firstname} {p.customer?.lastname}</td>
                      <td>{p.customer?.product_name}</td>
                      <td className={styles.amt}>{formatCurrency(p.amount)}</td>
                      <td>{formatDate(p.payment_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {hidden > 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
            Show more ({hidden} hidden)
          </button>
        )}
      </>
    );
  }, [filtered, defaultNote, paidTodayIds, limit]);

  return (
    <div className={styles.wrapper}>
      <h2 className={styles.heading}>Payment History</h2>

      {showConfetti && <ConfettiBurst onDone={() => setShowConfetti(false)} />}

      {alert && (
        <Alert type={alert.type} message={alert.message} onClose={() => setAlert(null)} />
      )}

      <AddPaymentForm customers={customers} paidByDate={paidByDate} onSubmit={submitPayment} />

      {/* Search */}
      <div className={styles.searchCard}>
        <div className={styles.searchGrid}>
          <div className={styles.group}>
            <label className="label">Search by Customer or Product</label>
            <input
              className="input"
              placeholder="Enter name, product or amount"
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
            />
            {searchNameMatchesPaidToday && (
              <p className={styles.duplicateWarning} style={{ marginTop: 6 }}>
                ✓ This customer is marked <strong>Paid this session</strong> for today.
              </p>
            )}
          </div>
          <div className={styles.group}>
            <label className="label">Search by Payment Date</label>
            <input
              className="input"
              type="date"
              value={searchDate}
              onChange={(e) => setSearchDate(e.target.value)}
            />
          </div>
          {(searchName || searchDate) && (
            <div className={styles.group} style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={handleSearchReset} style={{ marginTop: 28 }}>
                Reset
              </button>
            </div>
          )}
        </div>

        {/* Total Summary (daily.php feature) */}
        {searchTotal !== null && (
          <div className={styles.totalRow}>
            <div>
              <span className={styles.totalLabel}>
                Total Payments
                {searchDate ? ` for ${formatDate(searchDate)}` : ''}
                {searchName ? ` for "${searchName}"` : ''}:
              </span>
              <span className={styles.totalAmt}>{formatCurrency(searchTotal.total)}</span>
            </div>
            <div className={styles.daysPaidLine}>
              <span className={styles.totalLabel}>Total Days Paid:</span>
              <span className={styles.totalAmt}>{searchTotal.daysPaid}</span>
            </div>
          </div>
        )}
      </div>

      {historyTables}

      {editTarget && (
        <EditPaymentModal
          payment={editTarget}
          customers={customers}
          onSave={handleUpdatePayment}
          onClose={() => setEditTarget(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          title="Delete Payment"
          message={`Delete payment of ${formatCurrency(deleteTarget.amount)} on ${formatDate(deleteTarget.payment_date)}? This cannot be undone.`}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteTarget(null)}
          loading={deleting}
        />
      )}
    </div>
  );
}