"use client";

import { useState } from "react";
import { api, ApiError, fmtDate, fmtMoney, fmtQty, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Badge, Button, Card, DataTable, Empty, ErrorBox, Field, inputClass, Loading, Modal, PageHeader, Pagination } from "@/components/ui/kit";
import { Receipt, type ReceiptData } from "@/components/Receipt";
import { useToast } from "@/components/ui/toast";

interface Sale { id: number; receiptNo: string; status: string; total: string; refundedTotal: string; balanceDue: string; createdAt: string }
const TONE = { completed: "green", partially_refunded: "amber", refunded: "slate", void: "red" } as const;

export default function Sales() {
  const { session } = useAuth();
  const cur = session?.business?.currency ?? "";
  const [page, setPage] = useState(1); const [q, setQ] = useState(""); const [status, setStatus] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const { data, error, loading, reload } = useApi<Page<Sale>>(`/sales?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ""}${status ? `&status=${status}` : ""}`);
  return (
    <>
      <PageHeader title="Sales history" subtitle="Every sale, with receipts and refunds." />
      <Card className="overflow-hidden [&>div]:p-0">
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <input aria-label="Search by receipt number" placeholder="Receipt number…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={`${inputClass} max-w-xs`} />
          <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={`${inputClass} max-w-[12rem]`}>
            <option value="">All statuses</option><option value="completed">Completed</option><option value="partially_refunded">Partially refunded</option><option value="refunded">Refunded</option></select>
        </div>
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : data && (<>
          <DataTable rows={data.data} empty={<Empty title="No sales yet" hint="Sales made at the point of sale appear here." />}
            columns={[{ header: "Receipt", cell: (s) => <span className="font-medium">{s.receiptNo}</span> }, { header: "Date", cell: (s) => fmtDate(s.createdAt) },
              { header: "Status", cell: (s) => <Badge tone={TONE[s.status as keyof typeof TONE] ?? "slate"}>{s.status.replace("_", " ")}</Badge> },
              { header: "Total", className: "text-right tabular-nums", cell: (s) => fmtMoney(s.total, cur) },
              { header: "Owed", className: "text-right tabular-nums", cell: (s) => (s.balanceDue === "0.00" ? "-" : fmtMoney(s.balanceDue, cur)) },
              { header: "", className: "text-right", cell: (s) => <Button variant="ghost" onClick={() => setOpen(s.id)}>View</Button> }]} />
          {data.meta.total > 0 && <Pagination page={data.meta.page} pages={data.meta.pages} total={data.meta.total} onPage={setPage} />}</>)}
      </Card>
      {open !== null && <SaleDetail id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}

function SaleDetail({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth(); const toast = useToast();
  const { data, loading, error, reload } = useApi<{ data: ReceiptData }>(`/sales/${id}/receipt`);
  const [refunding, setRefunding] = useState(false);
  return (
    <Modal title="Sale details" onClose={onClose}>
      {loading && !data ? <Loading /> : error ? <ErrorBox message={error} /> : data && (<>
        <Receipt data={data.data} />
        <div className="no-print mt-4 flex justify-end gap-2">
          {can("sale.refund") && data.data.status !== "refunded" && <Button variant="ghost" onClick={() => setRefunding(true)}>Refund items</Button>}
          <Button onClick={() => window.print()}>Print receipt</Button></div>
        {refunding && <RefundModal sale={data.data} onClose={() => setRefunding(false)} onDone={() => { setRefunding(false); toast("Refund recorded."); reload(); onChanged(); }} />}</>)}
    </Modal>
  );
}

function RefundModal({ sale, onClose, onDone }: { sale: ReceiptData; onClose: () => void; onDone: () => void }) {
  const detail = useApi<{ data: { items: { id: number; name: string; quantity: string; returnedQuantity: string }[] } }>(`/sales/${sale.id}`);
  const [qty, setQty] = useState<Record<number, string>>({}); const [method, setMethod] = useState("cash"); const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const items = Object.entries(qty).filter(([, v]) => Number(v) > 0).map(([k, v]) => ({ sale_item_id: Number(k), quantity: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api(`/sales/${sale.id}/refund`, { method: "POST", body: { items, method, reason } }); onDone(); } catch (x) { setErr((x as ApiError).message); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Refund ${sale.receiptNo}`} onClose={onClose}>
      {detail.loading ? <Loading /> : (
        <form onSubmit={submit} className="space-y-4">
          {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          {detail.data?.data.items.map((i) => { const left = (Number(i.quantity) - Number(i.returnedQuantity)); return (
            <div key={i.id} className="flex items-center justify-between gap-3 text-sm"><span>{i.name} <span className="text-slate-500">(can return {fmtQty(String(left))})</span></span>
              <input aria-label={`Return quantity for ${i.name}`} type="number" min="0" max={left} step="0.001" disabled={left <= 0} value={qty[i.id] ?? ""} onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })} className={`${inputClass} w-24`} /></div>); })}
          <Field label="Refund paid out as">{(id) => <select id={id} className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">Cash</option><option value="card_manual">Card (recorded)</option><option value="bank_transfer">Bank transfer (recorded)</option></select>}</Field>
          <Field label="Reason (required)">{(id) => <input id={id} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} required />}</Field>
          <p className="text-xs text-slate-500">Returned items go back into stock.</p>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" type="submit" disabled={busy || items.length === 0 || reason.length < 3}>{busy ? "Refunding…" : "Confirm refund"}</Button></div>
        </form>)}
    </Modal>
  );
}
