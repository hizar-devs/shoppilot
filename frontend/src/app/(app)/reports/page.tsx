"use client";

import { useState } from "react";
import { fmtMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Card, ErrorBox, inputClass, Loading, PageHeader, StatCard } from "@/components/ui/kit";
import { BarChart } from "@/components/BarChart";

interface Summary { revenue: string; costOfGoodsSold: string; grossProfit: string; expenses: string; netProfit: string; taxCollected: string; discountsGiven: string; salesCount: number;
  outstandingFromCustomers: string; expensesByCategory: Record<string, string>; days: { date: string; revenue: string; grossProfit: string; expenses: string }[] }

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function Reports() {
  const { session } = useAuth(); const cur = session?.business?.currency ?? "";
  const today = new Date();
  const [from, setFrom] = useState(iso(new Date(today.getFullYear(), today.getMonth(), 1))); const [to, setTo] = useState(iso(today));
  const { data, loading, error, reload } = useApi<{ data: Summary; definitions: string }>(`/reports/summary?from=${from}&to=${to}`);
  const d = data?.data;
  return (
    <>
      <PageHeader title="Financial reports" subtitle="Revenue, gross profit and net profit are different things. Definitions are at the bottom of the page." />
      <Card className="mb-4"><div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} mt-1`} /></label>
        <label className="text-sm">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1`} /></label></div></Card>
      {loading && !d ? <Loading /> : error || !d ? <ErrorBox message={error ?? "No data"} onRetry={reload} /> : (<>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Revenue" value={fmtMoney(d.revenue, cur)} hint={`${d.salesCount} sales, net of tax, discounts, refunds`} />
          <StatCard label="Cost of goods sold" value={fmtMoney(d.costOfGoodsSold, cur)} />
          <StatCard label="Gross profit" value={fmtMoney(d.grossProfit, cur)} hint="Revenue − cost of goods sold" />
          <StatCard label="Net profit" value={fmtMoney(d.netProfit, cur)} hint="Gross profit − expenses" />
          <StatCard label="Expenses" value={fmtMoney(d.expenses, cur)} /><StatCard label="Tax collected" value={fmtMoney(d.taxCollected, cur)} hint="Not revenue" />
          <StatCard label="Discounts given" value={fmtMoney(d.discountsGiven, cur)} /><StatCard label="Owed by customers" value={fmtMoney(d.outstandingFromCustomers, cur)} hint="All time" />
        </div>
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Card title="Revenue by day">{d.days.length ? <BarChart points={d.days.map((x) => ({ label: x.date.slice(5), value: x.revenue }))} /> : <p className="text-sm text-slate-500">No activity in this period.</p>}</Card>
          <Card title="Expenses by category">{Object.keys(d.expensesByCategory).length ? <ul className="space-y-2 text-sm">{Object.entries(d.expensesByCategory).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{fmtMoney(v, cur)}</span></li>)}</ul> : <p className="text-sm text-slate-500">No expenses in this period.</p>}</Card>
        </div>
        <Card title="How these numbers are calculated" className="mt-6"><pre className="whitespace-pre-wrap text-xs text-slate-600">{data?.definitions}</pre></Card></>)}
    </>
  );
}
