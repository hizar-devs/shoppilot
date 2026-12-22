"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Button, Card, ErrorBox, Field, inputClass, Loading, PageHeader } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

interface B { name: string; currency: string; defaultTaxRate: string; allowNegativeStock: boolean }

export default function Settings() {
  const { data, loading, error, reload } = useApi<{ data: B }>("/business");
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? "Could not load settings"} onRetry={reload} />;
  return <><PageHeader title="Business settings" /><Form initial={data.data} /></>;
}

function Form({ initial }: { initial: B }) {
  const toast = useToast(); const { refresh } = useAuth();
  const [v, setV] = useState(initial); const [errs, setErrs] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErrs({});
    try { await api("/business", { method: "PUT", body: { name: v.name, currency: v.currency.toUpperCase(), default_tax_rate: v.defaultTaxRate, allow_negative_stock: v.allowNegativeStock } }); toast("Settings saved."); await refresh(); }
    catch (x) { setErrs((x as ApiError).fields ?? {}); toast((x as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Card className="max-w-xl"><form onSubmit={save} noValidate className="space-y-4">
      <Field label="Business name" error={errs.name}>{(id) => <input id={id} className={inputClass} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field>
      <Field label="Currency code" error={errs.currency} hint="Three letters, for example PKR, USD, GBP">{(id) => <input id={id} className={inputClass} maxLength={3} value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value })} />}</Field>
      <Field label="Default tax rate (%)" error={errs.default_tax_rate} hint="Used for products that have no tax rate of their own">{(id) => <input id={id} type="number" step="0.01" min="0" max="100" className={inputClass} value={v.defaultTaxRate} onChange={(e) => setV({ ...v, defaultTaxRate: e.target.value })} />}</Field>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={v.allowNegativeStock} onChange={(e) => setV({ ...v, allowNegativeStock: e.target.checked })} />
        <span><b>Allow selling below zero stock</b><br /><span className="text-slate-500">Off by default. When on, a sale can take stock negative (for example when deliveries are not entered yet).</span></span></label>
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button>
    </form></Card>
  );
}
