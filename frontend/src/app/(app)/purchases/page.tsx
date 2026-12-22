"use client";

import { useState } from "react";
import { api, ApiError, fmtDate, fmtMoney, fmtQty, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fromCents, lineGross, toCents } from "@/lib/money";
import { useApi } from "@/lib/useApi";
import { Badge, Button, Card, ConfirmDialog, DataTable, Empty, ErrorBox, Field, inputClass, Loading, Modal, PageHeader, Pagination } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

interface Purchase { id: number; number: string; supplierId: number; status: string; total: string; amountPaid: string; balanceDue: string; createdAt: string; items?: { id: number; productId: number; quantity: string; unitCost: string; lineTotal: string }[] }
interface Supplier { id: number; name: string }
interface Product { id: number; name: string; sku: string; purchasePrice: string }
const TONE = { draft: "slate", ordered: "blue", received: "green", cancelled: "red" } as const;

export default function Purchases() {
  const { can, session } = useAuth(); const toast = useToast(); const cur = session?.business?.currency ?? "";
  const [page, setPage] = useState(1); const [creating, setCreating] = useState(false); const [view, setView] = useState<number | null>(null);
  const suppliers = useApi<Page<Supplier>>("/suppliers?per_page=100");
  const { data, error, loading, reload } = useApi<Page<Purchase>>(`/purchases?page=${page}`);
  const name = (id: number) => suppliers.data?.data.find((s) => s.id === id)?.name ?? `#${id}`;
  return (
    <>
      <PageHeader title="Purchases" subtitle="Order stock from suppliers. Stock only increases when you mark an order as received."
        actions={can("purchase.write") && <Button onClick={() => setCreating(true)}>New purchase order</Button>} />
      <Card className="overflow-hidden [&>div]:p-0">
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : data && (<>
          <DataTable rows={data.data} empty={<Empty title="No purchases yet" hint="Create a purchase order when you buy stock." />}
            columns={[{ header: "Number", cell: (p) => <span className="font-medium">{p.number}</span> }, { header: "Supplier", cell: (p) => name(p.supplierId) }, { header: "Date", cell: (p) => fmtDate(p.createdAt) },
              { header: "Status", cell: (p) => <Badge tone={TONE[p.status as keyof typeof TONE] ?? "slate"}>{p.status}</Badge> },
              { header: "Total", className: "text-right tabular-nums", cell: (p) => fmtMoney(p.total, cur) }, { header: "Owed", className: "text-right tabular-nums", cell: (p) => (p.status === "cancelled" || p.balanceDue === "0.00" ? "-" : fmtMoney(p.balanceDue, cur)) },
              { header: "", className: "text-right", cell: (p) => <Button variant="ghost" onClick={() => setView(p.id)}>Open</Button> }]} />
          {data.meta.total > 0 && <Pagination page={data.meta.page} pages={data.meta.pages} total={data.meta.total} onPage={setPage} />}</>)}
      </Card>
      {creating && <NewPurchase suppliers={suppliers.data?.data ?? []} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); toast("Purchase order created."); reload(); }} />}
      {view !== null && <PurchaseDetail id={view} cur={cur} onClose={() => setView(null)} onChanged={reload} />}
    </>
  );
}

function NewPurchase({ suppliers, onClose, onSaved }: { suppliers: Supplier[]; onClose: () => void; onSaved: () => void }) {
  const products = useApi<Page<Product>>("/products?per_page=100");
  const [supplier, setSupplier] = useState(""); const [ref, setRef] = useState(""); const [status, setStatus] = useState("draft");
  const [lines, setLines] = useState<{ product_id: string; quantity: string; unit_cost: string }[]>([{ product_id: "", quantity: "1", unit_cost: "" }]);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const total = lines.reduce((a, l) => a + lineGross(toCents(l.unit_cost || "0"), l.quantity || "0"), 0n);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api("/purchases", { method: "POST", body: { supplier_id: Number(supplier), invoice_ref: ref || null, status, items: lines.map((l) => ({ product_id: Number(l.product_id), quantity: l.quantity, unit_cost: l.unit_cost })) } }); onSaved(); }
    catch (x) { setErr((x as ApiError).message); } finally { setBusy(false); }
  }
  const upd = (i: number, k: string, v: string) => setLines(lines.map((l, n) => (n === i ? { ...l, [k]: v, ...(k === "product_id" && !l.unit_cost ? { unit_cost: products.data?.data.find((p) => String(p.id) === v)?.purchasePrice ?? "" } : {}) } : l)));
  return (
    <Modal title="New purchase order" onClose={onClose} wide>
      <form onSubmit={save} className="space-y-4">
        {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Supplier">{(id) => <select id={id} className={inputClass} value={supplier} onChange={(e) => setSupplier(e.target.value)} required><option value="">Choose…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}</Field>
          <Field label="Supplier invoice no.">{(id) => <input id={id} className={inputClass} value={ref} onChange={(e) => setRef(e.target.value)} />}</Field>
          <Field label="Save as">{(id) => <select id={id} className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}><option value="draft">Draft</option><option value="ordered">Ordered</option></select>}</Field>
        </div>
        {lines.map((l, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_6rem_7rem_2rem]">
            <select aria-label="Product" className={inputClass} value={l.product_id} onChange={(e) => upd(i, "product_id", e.target.value)} required><option value="">Product…</option>{products.data?.data.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}</select>
            <input aria-label="Quantity" type="number" min="0.001" step="0.001" className={inputClass} value={l.quantity} onChange={(e) => upd(i, "quantity", e.target.value)} />
            <input aria-label="Unit cost" type="number" min="0" step="0.01" placeholder="Unit cost" className={inputClass} value={l.unit_cost} onChange={(e) => upd(i, "unit_cost", e.target.value)} required />
            <button type="button" aria-label="Remove line" className="text-slate-400 hover:text-red-600" onClick={() => setLines(lines.filter((_, n) => n !== i))} disabled={lines.length === 1}>✕</button>
          </div>))}
        <Button variant="ghost" onClick={() => setLines([...lines, { product_id: "", quantity: "1", unit_cost: "" }])}>Add line</Button>
        <div className="flex items-center justify-between border-t border-slate-100 pt-4"><b>Total {fromCents(total)}</b><div className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Create order"}</Button></div></div>
      </form>
    </Modal>
  );
}

function PurchaseDetail({ id, cur, onClose, onChanged }: { id: number; cur: string; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth(); const toast = useToast();
  const { data, loading, error, reload } = useApi<{ data: Purchase }>(`/purchases/${id}`);
  const [confirm, setConfirm] = useState<"receive" | "cancel" | null>(null); const [pay, setPay] = useState(""); const [busy, setBusy] = useState(false);
  const p = data?.data;
  async function act(path: string, body?: unknown, ok = "Done.") {
    setBusy(true);
    try { await api(`/purchases/${id}/${path}`, { method: "POST", body }); toast(ok); setConfirm(null); setPay(""); reload(); onChanged(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Modal title={p ? `Purchase ${p.number}` : "Purchase"} onClose={onClose} wide>
      {loading && !p ? <Loading /> : error ? <ErrorBox message={error} /> : p && (<div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3"><Badge tone={TONE[p.status as keyof typeof TONE] ?? "slate"}>{p.status}</Badge>
          <span className="text-sm text-slate-600">Total {fmtMoney(p.total, cur)} · Paid {fmtMoney(p.amountPaid, cur)} · Owed {fmtMoney(p.balanceDue, cur)}</span></div>
        <DataTable rows={p.items ?? []} empty={null} columns={[{ header: "Product #", cell: (i) => i.productId }, { header: "Qty", className: "text-right", cell: (i) => fmtQty(i.quantity) }, { header: "Unit cost", className: "text-right", cell: (i) => fmtMoney(i.unitCost) }, { header: "Line total", className: "text-right", cell: (i) => fmtMoney(i.lineTotal) }]} />
        <div className="flex flex-wrap justify-end gap-2">
          {can("purchase.receive") && (p.status === "draft" || p.status === "ordered") && <Button onClick={() => setConfirm("receive")}>Mark as received</Button>}
          {can("purchase.write") && (p.status === "draft" || p.status === "ordered") && <Button variant="ghost" onClick={() => setConfirm("cancel")}>Cancel order</Button>}
        </div>
        {can("purchase.write") && p.status !== "cancelled" && p.balanceDue !== "0.00" && (
          <form className="flex items-end gap-2 border-t border-slate-100 pt-4" onSubmit={(e) => { e.preventDefault(); void act("payments", { method: "bank_transfer", amount: pay }, "Payment recorded."); }}>
            <Field label="Record a payment to the supplier">{(fid) => <input id={fid} type="number" min="0.01" step="0.01" className={inputClass} value={pay} onChange={(e) => setPay(e.target.value)} placeholder={`Up to ${p.balanceDue}`} />}</Field>
            <Button type="submit" disabled={busy || !pay}>Record payment</Button></form>)}
        {confirm && <ConfirmDialog title={confirm === "receive" ? "Receive this stock?" : "Cancel this order?"} danger={confirm === "cancel"} confirmLabel={confirm === "receive" ? "Receive stock" : "Cancel order"} busy={busy}
          message={confirm === "receive" ? "Quantities are added to your inventory and each product's purchase price is updated to this cost. This cannot be undone." : "The order will be cancelled and no stock will change."}
          onClose={() => setConfirm(null)} onConfirm={() => act(confirm, undefined, confirm === "receive" ? "Stock received." : "Order cancelled.")} />}
      </div>)}
    </Modal>
  );
}
