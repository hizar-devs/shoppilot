"use client";

import Link from "next/link";
import { fmtDate, fmtMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, StatCard } from "@/components/ui/kit";
import { BarChart } from "@/components/BarChart";

interface Dash {
  totalProducts: number; stockValue: string; lowStockCount: number; todaySales: { count: number; revenue: string }; monthRevenue: string; monthGrossProfit: string; monthExpenses: string; monthNetProfit: string;
  expensesByCategory: Record<string, string>; totalCustomers: number; totalSuppliers: number; unreadNotifications: number;
  recentSales: { id: number; receiptNo: string; total: string; status: string; createdAt: string }[]; salesChart: { date: string; revenue: string }[];
}

export default function Dashboard() {
  const { can, session } = useAuth();
  const cur = session?.business?.currency ?? "";
  const { data, loading, error, reload } = useApi<{ data: Dash }>(can("report.read") ? "/dashboard" : null);
  if (!can("report.read")) return (<><PageHeader title={`Welcome, ${session?.user.fullName ?? ""}`} /><Card><Empty title="Choose a section from the menu" hint="Your role does not include the business dashboard." /></Card></>);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Could not load the dashboard."} onRetry={reload} />;
  const d = data.data;
  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Live figures for ${session?.business?.name}. Everything here is calculated from your database.`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Today's sales" value={fmtMoney(d.todaySales.revenue, cur)} hint={`${d.todaySales.count} sale${d.todaySales.count === 1 ? "" : "s"}`} />
        <StatCard label="Revenue this month" value={fmtMoney(d.monthRevenue, cur)} hint="Net of tax, discounts and refunds" />
        <StatCard label="Net profit this month" value={fmtMoney(d.monthNetProfit, cur)} hint={`Gross ${fmtMoney(d.monthGrossProfit)} − expenses ${fmtMoney(d.monthExpenses)}`} />
        <StatCard label="Stock value" value={fmtMoney(d.stockValue, cur)} hint={`${d.totalProducts} products`} />
        <StatCard label="Low-stock products" value={String(d.lowStockCount)} tone={d.lowStockCount > 0 ? "warn" : undefined} hint={d.lowStockCount > 0 ? "Below their reorder level" : "All stocked"} />
        <StatCard label="Customers" value={String(d.totalCustomers)} /><StatCard label="Suppliers" value={String(d.totalSuppliers)} />
        <StatCard label="Unread notifications" value={String(d.unreadNotifications)} />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="Revenue, last 14 days" className="lg:col-span-2">
          {d.salesChart.length === 0 ? <Empty title="No sales in the last 14 days" hint="The chart fills in as you sell." /> : <BarChart points={d.salesChart.map((p) => ({ label: p.date.slice(5), value: p.revenue }))} />}
        </Card>
        <Card title="Expenses this month">
          {Object.keys(d.expensesByCategory).length === 0 ? <Empty title="No expenses recorded" /> : <ul className="space-y-2 text-sm">{Object.entries(d.expensesByCategory).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{fmtMoney(v, cur)}</span></li>)}</ul>}
        </Card>
      </div>
      <Card title="Recent transactions" className="mt-6" action={<Link prefetch={false} href="/sales" className="text-sm text-indigo-700">View all</Link>}>
        {d.recentSales.length === 0 ? <Empty title="No sales yet" hint="Open the point of sale to make your first sale." action={<Link prefetch={false} href="/pos" className="text-sm font-medium text-indigo-700">Open point of sale</Link>} /> :
          <ul className="divide-y divide-slate-100 text-sm">{d.recentSales.map((s) => <li key={s.id} className="flex items-center justify-between py-2.5"><span><b>{s.receiptNo}</b> <span className="text-slate-500">{fmtDate(s.createdAt)}</span></span>
            <span className="flex items-center gap-3">{s.status !== "completed" && <Badge tone="amber">{s.status.replace("_", " ")}</Badge>}<span className="tabular-nums">{fmtMoney(s.total, cur)}</span></span></li>)}</ul>}
      </Card>
    </>
  );
}
