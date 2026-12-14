import { useEffect, useState } from 'react';
import { supabase } from './supabase';

type Business = { id: string; name: string; plan: string; currency: string };
type Item = { description: string; quantity: number; unit_price: number };
type Invoice = {
  id: string;
  number: string;
  kind: 'invoice' | 'receipt';
  status: 'unpaid' | 'paid';
  tax_percent: number;
  notes: string | null;
  issued_on: string;
  customers: { name: string } | null;
  invoice_items: Item[];
};

const money = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const subtotal = (items: Item[]) =>
  items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
const grandTotal = (items: Item[], taxPercent: number) =>
  subtotal(items) * (1 + taxPercent / 100);

export default function Invoices({ business }: { business: Business }) {
  const [list, setList] = useState<Invoice[]>([]);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const [msg, setMsg] = useState('');

  const [kind, setKind] = useState<'invoice' | 'receipt'>('invoice');
  const [customer, setCustomer] = useState('');
  const [tax, setTax] = useState(0);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<Item[]>([
    { description: '', quantity: 1, unit_price: 0 },
  ]);

  async function load() {
    const { data } = await supabase
      .from('invoices')
      .select(
        'id,number,kind,status,tax_percent,notes,issued_on,customers(name),invoice_items(description,quantity,unit_price)'
      )
      .eq('business_id', business.id)
      .order('created_at', { ascending: false });
    setList((data ?? []) as unknown as Invoice[]);
  }

  useEffect(() => {
    load();
  }, []);

  function setItem(index: number, patch: Partial<Item>) {
    setItems(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  async function save() {
    setMsg('');
    const clean = items.filter((i) => i.description.trim());
    if (!clean.length) return setMsg('Add at least one item');

    if (business.plan === 'free') {
      const start = new Date();
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      const { count } = await supabase
        .from('invoices')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', business.id)
        .gte('created_at', start.toISOString());
      if ((count ?? 0) >= 5)
        return setMsg(
          'Free plan limit reached: 5 invoices per month. Upgrade to Pro for unlimited.'
        );
    }

    let customerId: string | null = null;
    if (customer.trim()) {
      const { data, error } = await supabase
        .from('customers')
        .insert({ business_id: business.id, name: customer.trim() })
        .select('id')
        .single();
      if (error) return setMsg(error.message);
      customerId = data.id;
    }

    const number = `${kind === 'invoice' ? 'INV' : 'REC'}-${String(
      list.length + 1
    ).padStart(4, '0')}`;
    const { data: inv, error: e2 } = await supabase
      .from('invoices')
      .insert({
        business_id: business.id,
        customer_id: customerId,
        number,
        kind,
        status: kind === 'receipt' ? 'paid' : 'unpaid',
        tax_percent: tax,
        notes: notes || null,
      })
      .select('id')
      .single();
    if (e2) return setMsg(e2.message);

    const { error: e3 } = await supabase
      .from('invoice_items')
      .insert(clean.map((i) => ({ ...i, invoice_id: inv.id })));
    if (e3) return setMsg(e3.message);

    setCreating(false);
    setCustomer('');
    setTax(0);
    setNotes('');
    setItems([{ description: '', quantity: 1, unit_price: 0 }]);
    await load();
  }

  async function togglePaid(inv: Invoice) {
    await supabase
      .from('invoices')
      .update({ status: inv.status === 'paid' ? 'unpaid' : 'paid' })
      .eq('id', inv.id);
    load();
  }

  if (viewing) {
    const sub = subtotal(viewing.invoice_items);
    return (
      <div>
        <div className="row no-print">
          <button onClick={() => setViewing(null)}>Back</button>
          <button onClick={() => window.print()}>Download PDF</button>
        </div>
        <p className="hint no-print">
          In the print window, choose "Save as PDF" as the destination.
        </p>
        <div className="print-area">
          <h2>{business.name}</h2>
          <h3>
            {viewing.kind === 'invoice' ? 'INVOICE' : 'RECEIPT'}{' '}
            {viewing.number}
          </h3>
          <p>Date: {viewing.issued_on}</p>
          <p>Customer: {viewing.customers?.name ?? 'Walk-in customer'}</p>
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty</th>
                <th>Price</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {viewing.invoice_items.map((it, i) => (
                <tr key={i}>
                  <td>{it.description}</td>
                  <td>{it.quantity}</td>
                  <td>{money(it.unit_price)}</td>
                  <td>{money(it.quantity * it.unit_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Subtotal: {business.currency} {money(sub)}
          </p>
          {viewing.tax_percent > 0 && (
            <p>
              Tax ({viewing.tax_percent}%): {business.currency}{' '}
              {money((sub * viewing.tax_percent) / 100)}
            </p>
          )}
          <h3>
            Total: {business.currency}{' '}
            {money(grandTotal(viewing.invoice_items, viewing.tax_percent))}
          </h3>
          <p>Status: {viewing.status.toUpperCase()}</p>
          {viewing.notes && <p>Notes: {viewing.notes}</p>}
          {business.plan === 'free' && (
            <p className="watermark">Made with QuickInvoice</p>
          )}
        </div>
      </div>
    );
  }

  if (creating) {
    return (
      <div className="panel">
        <h2>New {kind}</h2>
        <div className="row">
          <button
            className={kind === 'invoice' ? '' : 'ghost'}
            onClick={() => setKind('invoice')}
          >
            Invoice
          </button>
          <button
            className={kind === 'receipt' ? '' : 'ghost'}
            onClick={() => setKind('receipt')}
          >
            Receipt
          </button>
        </div>

        <label className="hint">Customer</label>
        <input
          placeholder="Customer name (optional)"
          value={customer}
          onChange={(e) => setCustomer(e.target.value)}
        />

        <div className="row hint">
          <span style={{ flex: 3 }}>Item</span>
          <span style={{ flex: 1 }}>Qty</span>
          <span style={{ flex: 2 }}>Price ({business.currency})</span>
        </div>
        {items.map((it, i) => (
          <div className="row" key={i}>
            <input
              style={{ flex: 3 }}
              placeholder="e.g. Rice 5kg"
              value={it.description}
              onChange={(e) => setItem(i, { description: e.target.value })}
            />
            <input
              style={{ flex: 1 }}
              type="number"
              placeholder="1"
              value={it.quantity || ''}
              onChange={(e) => setItem(i, { quantity: Number(e.target.value) })}
            />
            <input
              style={{ flex: 2 }}
              type="number"
              placeholder="0"
              value={it.unit_price || ''}
              onChange={(e) =>
                setItem(i, { unit_price: Number(e.target.value) })
              }
            />
          </div>
        ))}
        <button
          className="ghost"
          onClick={() =>
            setItems([
              ...items,
              { description: '', quantity: 1, unit_price: 0 },
            ])
          }
        >
          + Add item
        </button>

        <label className="hint">Tax % (leave empty for none)</label>
        <input
          type="number"
          placeholder="0"
          value={tax || ''}
          onChange={(e) => setTax(Number(e.target.value))}
        />

        <label className="hint">Notes</label>
        <input
          placeholder="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        <h3>
          Total: {business.currency} {money(grandTotal(items, tax))}
        </h3>
        <div className="row">
          <button onClick={save}>Save</button>
          <button className="ghost" onClick={() => setCreating(false)}>
            Cancel
          </button>
        </div>
        {msg && <p className="msg">{msg}</p>}
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="row">
        <h2 style={{ flex: 1, margin: 0 }}>Your invoices</h2>
        <button onClick={() => setCreating(true)}>+ New</button>
      </div>
      {list.length === 0 && (
        <p className="hint">
          No invoices yet. Click + New to make your first one.
        </p>
      )}
      {list.map((inv) => (
        <div className="row item" key={inv.id}>
          <div style={{ flex: 1 }}>
            <b>{inv.number}</b> · {inv.customers?.name ?? 'Walk-in'}
            <div className="hint">
              {business.currency}{' '}
              {money(grandTotal(inv.invoice_items, inv.tax_percent))}
            </div>
          </div>
          <button
            className={inv.status === 'paid' ? 'paid' : 'ghost'}
            onClick={() => togglePaid(inv)}
          >
            {inv.status === 'paid' ? 'Paid' : 'Unpaid'}
          </button>
          <button className="ghost" onClick={() => setViewing(inv)}>
            View
          </button>
        </div>
      ))}
    </div>
  );
}
