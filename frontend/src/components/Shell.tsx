"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Loading } from "@/components/ui/kit";

interface NavItem { href: string; label: string; permission?: string; platform?: boolean }
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Sell", items: [
    { href: "/", label: "Dashboard", permission: "report.read" },
    { href: "/pos", label: "Point of sale", permission: "sale.create" },
    { href: "/sales", label: "Sales history", permission: "sale.read" },
    { href: "/customers", label: "Customers", permission: "customer.read" } ] },
  { group: "Stock", items: [
    { href: "/products", label: "Products", permission: "product.read" },
    { href: "/inventory", label: "Inventory", permission: "inventory.read" },
    { href: "/purchases", label: "Purchases", permission: "purchase.read" },
    { href: "/suppliers", label: "Suppliers", permission: "supplier.read" } ] },
  { group: "Money", items: [
    { href: "/expenses", label: "Expenses", permission: "expense.read" },
    { href: "/reports", label: "Reports", permission: "report.read" } ] },
  { group: "Business", items: [
    { href: "/employees", label: "Employees", permission: "employee.read" },
    { href: "/audit-log", label: "Audit log", permission: "audit.read" },
    { href: "/settings", label: "Settings", permission: "business.settings" },
    { href: "/platform", label: "Platform admin", platform: true } ] },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-5 py-5">
      <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-400 to-indigo-600 text-sm font-bold text-white shadow">S</span>
      <span className="text-lg font-semibold tracking-tight text-white">ShopPilot</span>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { session, loading, can, signOut } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => { if (!loading && !session) router.replace("/login"); }, [loading, session, router]);
  useEffect(() => {
    if (!session?.business || !can("notification.read")) return;
    api<{ meta: { total: number } }>("/notifications?unread=true&per_page=1").then((r) => setUnread(r.meta.total)).catch(() => undefined);
  }, [session, can, path]);

  if (loading || !session) return <Loading label="Opening ShopPilot…" />;
  const visible = (i: NavItem) => (i.platform ? session.user.isPlatformAdmin : !i.permission || can(i.permission));

  const nav = (
    <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAV.map((g) => {
        const items = g.items.filter(visible);
        if (!items.length) return null;
        return (
          <div key={g.group}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g.group}</p>
            {items.map((i) => {
              const active = i.href === "/" ? path === "/" : path.startsWith(i.href);
              return <Link prefetch={false} key={i.href} href={i.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}
                className={`block rounded-lg px-3 py-2 text-sm font-medium transition-colors ${active ? "bg-indigo-500/15 text-white ring-1 ring-inset ring-indigo-400/30" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}>{i.label}</Link>;
            })}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-slate-900 lg:flex">
        <Brand />
        {nav}
      </aside>
      {open && <div className="no-print fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
        <div className="absolute inset-0 bg-slate-900/40" />
        <aside className="relative flex h-full w-64 flex-col bg-slate-900" onClick={(e) => e.stopPropagation()}>
          <Brand />{nav}
        </aside>
      </div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
          <button aria-label="Open menu" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)}>☰</button>
          <div className="min-w-0 flex-1">
            {session.businesses.length > 1 ? (
              <select aria-label="Switch business" value={session.business?.id ?? ""} className="max-w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                onChange={async (e) => { await api("/auth/switch-business", { method: "POST", body: { business_id: Number(e.target.value) } }); /* full reload on purpose: drops every cached screen of the previous business */ window.location.assign("/"); }}>
                {session.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            ) : <p className="truncate text-sm font-medium text-slate-700">{session.business?.name ?? "No business"}</p>}
          </div>
          {can("notification.read") && <Link prefetch={false} href="/notifications" aria-label={`Notifications, ${unread} unread`} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100">🔔
            {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}</Link>}
          <div className="hidden text-right text-xs leading-tight sm:block"><p className="font-medium text-slate-800">{session.user.fullName}</p>
            <p className="capitalize text-slate-500">{session.business?.role.replace("_", " ") ?? (session.user.isPlatformAdmin ? "platform admin" : "")}</p></div>
          <Link prefetch={false} href="/account" className="rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100">Account</Link>
          <button className="rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100" onClick={async () => { await signOut(); router.replace("/login"); }}>Sign out</button>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
