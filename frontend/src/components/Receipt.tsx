"use client";

import { fmtDate, fmtMoney, fmtQty } from "@/lib/api";

export interface ReceiptData {
  id: number; receiptNo: string; businessName: string; currency: string; createdAt: string; customerName: string | null;
  subtotal: string; discountTotal: string; taxTotal: string; total: string; amountPaid: string; balanceDue: string; status: string;
  items: { id: number; name: string; quantity: string; unitPrice: string; lineTotal: string }[];
  payments: { method: string; direction: string; amount: string }[]; notice: string;
}

export function Receipt({ data }: { data: ReceiptData }) {
  const c = data.currency;
  return (
    <div className="receipt mx-auto w-full max-w-sm rounded-lg border border-dashed border-slate-300 bg-white p-4 font-mono text-xs">
      <p className="text-center text-sm font-bold">{data.businessName}</p>
      <p className="text-center">{data.receiptNo} · {fmtDate(data.createdAt)}</p>
      {data.customerName && <p className="text-center">Customer: {data.customerName}</p>}
      <hr className="my-2 border-dashed" />
      {data.items.map((i) => <div key={i.id} className="mb-1"><div>{i.name}</div><div className="flex justify-between"><span>{fmtQty(i.quantity)} × {fmtMoney(i.unitPrice)}</span><span>{fmtMoney(i.lineTotal)}</span></div></div>)}
      <hr className="my-2 border-dashed" />
      <div className="flex justify-between"><span>Subtotal</span><span>{fmtMoney(data.subtotal)}</span></div>
      {data.discountTotal !== "0.00" && <div className="flex justify-between"><span>Discount</span><span>-{fmtMoney(data.discountTotal)}</span></div>}
      <div className="flex justify-between"><span>Tax</span><span>{fmtMoney(data.taxTotal)}</span></div>
      <div className="flex justify-between text-sm font-bold"><span>TOTAL {c}</span><span>{fmtMoney(data.total)}</span></div>
      {data.payments.map((p, i) => <div key={i} className="flex justify-between"><span className="capitalize">{p.direction === "out" ? "Refund " : ""}{p.method.replace("_", " ")}</span><span>{fmtMoney(p.amount)}</span></div>)}
      {data.balanceDue !== "0.00" && <div className="flex justify-between font-bold"><span>Balance due</span><span>{fmtMoney(data.balanceDue)}</span></div>}
      <p className="mt-3 text-center text-[10px] text-slate-500">{data.notice}</p>
    </div>
  );
}
