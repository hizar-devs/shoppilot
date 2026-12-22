"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, fmtMoney, fmtQty, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fromCents, lineGross, taxOn, toCents } from "@/lib/money";
import { useApi } from "@/lib/useApi";
import { Button, Card, Empty, Field, inputClass, Modal, PageHeader } from "@/components/ui/kit";
import { Receipt, type ReceiptData } from "@/components/Receipt";
import { useToast } from "@/components/ui/toast";

interface Product { id: number; name: string; sku: string; sellingPrice: string; taxRate: string | null; stock: string }
interface Line { product: Product; quantity: string; discount: string }
interface Customer { id: number; name: string }

export default function Pos() {
  const { can, session } = useAuth();
  const toast = useToast();
  const cur = session?.business?.currency ?? "";
  const [q, setQ] = useState(""); const [code, setCode] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [customer, setCustomer] = useState(""); const [method, setMethod] = useState("cash"); const [tendered, setTendered] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [done, setDone] = useState<ReceiptData | null>(null);
  const [defaultTax, setDefaultTax] = useState("0");
  const scan = useRef<HTMLInputElement>(null);
  const results = useApi<Page<Product>>(`/products?per_page=12${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  const customers = useApi<Page<Customer>>(can("customer.read") ? "/customers?per_page=100&active=true" : null);

  useEffect(() => { scan.current?.focus(); }, []);
  useEffect(() => { if (can("business.settings")) api<{ data: { defaultTaxRate: string } }>("/business").then((r) => setDefaultTax(r.data.defaultTaxRate)).catch(() => undefined); }, [can]);

  const add = (p: Product) => setLines((ls) => {
    const i = ls.findIndex((l) => l.product.id === p.id);
    if (i >= 0) return ls.map((l, k) => (k === i ? { ...l, quantity: String(Number(l.quantity) + 1) } : l));
    return [...ls, { product: p, quantity: "1", discount: "" }];
  });

  async function onScan(e: React.FormEvent) {
    e.preventDefault(); if (!code.trim()) return;
    try { const r = await api<{ data: Product }>(`/products/lookup?code=${encodeURIComponent(code.trim())}`); add(r.data); setCode(""); }
    catch (err) { toast((err as Error).message, "error"); }
  }

  const totals = useMemo(() => {
    let sub = 0n, disc = 0n, tax = 0n;
    for (const l of lines) {
      const gross = lineGross(toCents(l.product.sellingPrice), l.quantity || "0");
      const d = l.discount ? toCents(l.discount) : 0n;
      sub += gross; disc += d > gross ? gross : d;
      tax += taxOn(gross - (d > gross ? gross : d), l.product.taxRate ?? defaultTax);
    }
    return { sub, disc, tax, total: sub - disc + tax };
  }, [lines, defaultTax]);

  const paid = tendered ? toCents(tendered) : totals.total;
  const change = method === "cash" && paid > totals.total ? paid - totals.total : 0n;

  async function checkout() {
    setBusy(true); setError(null);
    try {
      const r = await api<{ data: { id: number } }>("/sales", { method: "POST", body: {
        customer_id: customer ? Number(customer) : null,
        items: lines.map((l) => ({ product_id: l.product.id, quantity: l.quantity, discount: l.discount || "0" })),
        payments: paid > 0n ? [{ method, amount: fromCents(paid) }] : [] } });
      const rec = await api<{ data: ReceiptData }>(`/sales/${r.data.id}/receipt`);
      setDone(rec.data); setLines([]); setTendered(""); setCustomer(""); results.reload();
    } catch (e) { setError((e as ApiError).message); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Point of sale" subtitle="Scan a barcode or search. The server recalculates prices, tax and totals when you complete the sale." />
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <Card>
            <form onSubmit={onScan} className="flex gap-2">
              <input ref={scan} aria-label="Scan barcode or enter SKU" placeholder="Scan barcode or type SKU, then Enter" value={code} onChange={(e) => setCode(e.target.value)} className={inputClass} />
              <Button type="submit" variant="soft">Add</Button>
            </form>
            <input aria-label="Search products" placeholder="Or search by name…" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputClass} mt-3`} />
          </Card>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {results.data?.data.map((p) => (
              <button key={p.id} onClick={() => add(p)} disabled={Number(p.stock) <= 0}
                className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm hover:border-indigo-300 disabled:opacity-50">
                <p className="line-clamp-2 text-sm font-medium">{p.name}</p>
                <p className="mt-1 text-sm font-semibold text-indigo-700">{fmtMoney(p.sellingPrice, cur)}</p>
                <p className="text-xs text-slate-500">{Number(p.stock) <= 0 ? "Out of stock" : `${fmtQty(p.stock)} in stock`}</p>
              </button>))}
            {results.data && results.data.data.length === 0 && <div className="col-span-full"><Empty title="No products found" hint="Try another search." /></div>}
          </div>
        </div>
        <Card title={`Cart (${lines.length})`} className="lg:col-span-2 lg:sticky lg:top-20 lg:self-start">
          {lines.length === 0 ? <Empty title="The cart is empty" hint="Scan or tap a product to add it." /> : (
            <ul className="divide-y divide-slate-100">
              {lines.map((l, i) => (
                <li key={l.product.id} className="py-3">
                  <div className="flex justify-between gap-2 text-sm"><span className="font-medium">{l.product.name}</span>
                    <button aria-label={`Remove ${l.product.name}`} className="text-slate-400 hover:text-red-600" onClick={() => setLines(lines.filter((_, k) => k !== i))}>✕</button></div>
                  <div className="mt-2 flex items-center gap-2">
                    <input aria-label={`Quantity of ${l.product.name}`} type="number" min="0.001" step="0.001" value={l.quantity} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, quantity: e.target.value } : x)))} className={`${inputClass} w-24`} />
                    <span className="whitespace-nowrap text-xs text-slate-500">× {fmtMoney(l.product.sellingPrice)}</span>
                    {can("sale.discount") && <input aria-label={`Discount on ${l.product.name}`} type="number" min="0" step="0.01" placeholder="Discount" value={l.discount} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, discount: e.target.value } : x)))} className={`${inputClass} w-24`} />}
                    <span className="ml-auto text-sm font-semibold tabular-nums">{fmtMoney(fromCents(lineGross(toCents(l.product.sellingPrice), l.quantity || "0")))}</span>
                  </div>
                </li>))}
            </ul>)}
          {lines.length > 0 && <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-sm">
            <Row k="Subtotal" v={fmtMoney(fromCents(totals.sub), cur)} />{totals.disc > 0n && <Row k="Discount" v={`-${fmtMoney(fromCents(totals.disc), cur)}`} />}
            <Row k="Tax (estimate)" v={fmtMoney(fromCents(totals.tax), cur)} />
            <div className="flex justify-between text-lg font-semibold"><span>Total</span><span className="tabular-nums">{fmtMoney(fromCents(totals.total), cur)}</span></div>
            {customers.data && <Field label="Customer (optional)">{(id) => <select id={id} className={inputClass} value={customer} onChange={(e) => setCustomer(e.target.value)}><option value="">Walk-in customer</option>{customers.data!.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Payment method">{(id) => <select id={id} className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">Cash</option><option value="card_manual">Card (recorded)</option><option value="bank_transfer">Bank transfer (recorded)</option></select>}</Field>
              <Field label="Amount received">{(id) => <input id={id} type="number" step="0.01" min="0" className={inputClass} placeholder={fromCents(totals.total)} value={tendered} onChange={(e) => setTendered(e.target.value)} />}</Field>
            </div>
            {change > 0n && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">Change to give: <b>{fmtMoney(fromCents(change), cur)}</b></p>}
            {method !== "cash" && <p className="text-xs text-slate-500">Card and bank payments are recorded only. ShopPilot does not process payments.</p>}
            {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
            <Button className="w-full" disabled={busy} onClick={checkout}>{busy ? "Processing…" : "Complete sale"}</Button>
          </div>}
        </Card>
      </div>
      {done && <Modal title="Sale complete" onClose={() => setDone(null)}><Receipt data={done} /><div className="no-print mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setDone(null)}>New sale</Button><Button onClick={() => window.print()}>Print receipt</Button></div></Modal>}
    </>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between text-slate-600"><span>{k}</span><span className="tabular-nums">{v}</span></div>;
