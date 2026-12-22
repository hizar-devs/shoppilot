"use client";

import { useState } from "react";
import { api, ApiError, fmtDate, fmtMoney, fmtQty, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Badge, Button, Card, DataTable, Empty, ErrorBox, Field, inputClass, Loading, Modal, PageHeader, Pagination, StatCard } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

interface Row { id: number; sku: string; name: string; stock: string; reorderLevel: string; isLowStock: boolean }
interface Move { id: number; productId: number; type: string; change: string; after: string; note: string | null; createdAt: string }

export default function Inventory() {
  const { can, session } = useAuth();
  const toast = useToast();
  const cur = session?.business?.currency ?? "";
  const [page, setPage] = useState(1); const [low, setLow] = useState(false); const [tab, setTab] = useState<"stock" | "history">("stock");
  const [adjust, setAdjust] = useState<Row | null>(null);
  const val = useApi<{ data: { stockValue: string; units: string; products: number; basis: string } }>("/inventory/valuation");
  const stock = useApi<Page<Row>>(tab === "stock" ? `/inventory?page=${page}&low_stock=${low}` : null);
  const hist = useApi<Page<Move>>(tab === "history" && can("inventory.adjust") ? `/inventory/movements?page=${page}` : null);
  const cur_ = tab === "stock" ? stock : hist;

  return (
    <>
      <PageHeader title="Inventory" subtitle="Stock on hand. Every change is recorded in the movement history." />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="Stock value" value={fmtMoney(val.data?.data.stockValue, cur)} hint={val.data?.data.basis} />
        <StatCard label="Units on hand" value={fmtQty(val.data?.data.units ?? "0")} /><StatCard label="Products" value={String(val.data?.data.products ?? 0)} />
      </div>
      <Card className="overflow-hidden [&>div]:p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <div role="tablist" className="inline-flex rounded-lg bg-slate-100 p-1 text-sm">
            {(["stock", "history"] as const).filter((t) => t === "stock" || can("inventory.adjust")).map((t) =>
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setPage(1); }} className={`rounded-md px-3 py-1.5 font-medium ${tab === t ? "bg-white shadow-sm" : "text-slate-600"}`}>{t === "stock" ? "Stock levels" : "Movement history"}</button>)}
          </div>
          {tab === "stock" && <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={low} onChange={(e) => { setLow(e.target.checked); setPage(1); }} />Low stock only</label>}
        </div>
        {cur_.loading && !cur_.data ? <Loading /> : cur_.error ? <div className="p-4"><ErrorBox message={cur_.error} onRetry={cur_.reload} /></div> : tab === "stock" ? stock.data && (<>
          <DataTable rows={stock.data.data} empty={<Empty title={low ? "Nothing is running low" : "No products yet"} hint={low ? "All products are above their reorder level." : "Add products first."} />}
            columns={[{ header: "Product", cell: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-slate-500">{r.sku}</p></div> },
              { header: "In stock", className: "text-right tabular-nums", cell: (r) => <span className="inline-flex items-center gap-2">{fmtQty(r.stock)}{r.isLowStock && <Badge tone="amber">Low</Badge>}</span> },
              { header: "Reorder at", className: "text-right tabular-nums", cell: (r) => fmtQty(r.reorderLevel) },
              { header: "", className: "text-right", cell: (r) => can("inventory.adjust") && <Button variant="ghost" onClick={() => setAdjust(r)}>Adjust</Button> }]} />
          {stock.data.meta.total > 0 && <Pagination page={stock.data.meta.page} pages={stock.data.meta.pages} total={stock.data.meta.total} onPage={setPage} />}</>) : hist.data && (<>
          <DataTable rows={hist.data.data} empty={<Empty title="No stock movements yet" />}
            columns={[{ header: "When", cell: (m) => fmtDate(m.createdAt) }, { header: "Type", cell: (m) => <span className="capitalize">{m.type}</span> },
              { header: "Product #", cell: (m) => m.productId }, { header: "Change", className: "text-right tabular-nums", cell: (m) => <span className={m.change.startsWith("-") ? "text-red-600" : "text-emerald-700"}>{m.change.startsWith("-") ? "" : "+"}{fmtQty(m.change)}</span> },
              { header: "After", className: "text-right tabular-nums", cell: (m) => fmtQty(m.after) }, { header: "Note", cell: (m) => m.note ?? "-" }]} />
          {hist.data.meta.total > 0 && <Pagination page={hist.data.meta.page} pages={hist.data.meta.pages} total={hist.data.meta.total} onPage={setPage} />}</>)}
      </Card>
      {adjust && <AdjustModal row={adjust} onClose={() => setAdjust(null)} onDone={() => { setAdjust(null); toast("Stock updated."); stock.reload(); val.reload(); }} />}
    </>
  );
}

function AdjustModal({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"change" | "set_to">("change"); const [amount, setAmount] = useState(""); const [note, setNote] = useState("");
  const [err, setErr] = useState<ApiError | null>(null); const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api(`/inventory/${row.id}/adjust`, { method: "POST", body: { [mode]: amount, note } }); onDone(); } catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Adjust stock: ${row.name}`} onClose={onClose}>
      <form onSubmit={save} noValidate className="space-y-4">
        <p className="text-sm text-slate-600">Currently in stock: <b>{fmtQty(row.stock)}</b></p>
        {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err.message}</p>}
        <Field label="How do you want to adjust?">{(id) => <select id={id} className={inputClass} value={mode} onChange={(e) => setMode(e.target.value as "change" | "set_to")}><option value="change">Add or remove an amount</option><option value="set_to">Set to a counted total</option></select>}</Field>
        <Field label={mode === "change" ? "Amount (use a minus to remove)" : "Counted quantity"} error={err?.fields.change ?? err?.fields.set_to ?? err?.fields.quantity}>{(id) => <input id={id} type="number" step="0.001" className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} required />}</Field>
        <Field label="Reason" error={err?.fields.note} hint="For example damaged, recount, found">{(id) => <input id={id} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} required />}</Field>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy || !amount}>{busy ? "Saving…" : "Save adjustment"}</Button></div>
      </form>
    </Modal>
  );
}
