"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button, Card, Field, inputClass, PageHeader } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

export default function Account() {
  const { session } = useAuth(); const toast = useToast();
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [errs, setErrs] = useState<Record<string, string>>({}); const [msg, setMsg] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErrs({}); setMsg(null);
    try { await api("/auth/password", { method: "POST", body: { current_password: cur, new_password: next } }); toast("Password updated."); setCur(""); setNext(""); }
    catch (x) { setMsg((x as ApiError).message); setErrs((x as ApiError).fields ?? {}); }
  }
  return (
    <>
      <PageHeader title="My account" subtitle={`${session?.user.fullName} · ${session?.user.email}`} />
      <Card title="Change password" className="max-w-xl"><form onSubmit={save} noValidate className="space-y-4">
        {msg && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>}
        <Field label="Current password">{(id) => <input id={id} type="password" className={inputClass} value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />}</Field>
        <Field label="New password" error={errs.newPassword} hint="At least 10 characters, with letters and numbers.">{(id) => <input id={id} type="password" className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />}</Field>
        <Button type="submit" disabled={!cur || !next}>Update password</Button></form></Card>
    </>
  );
}
