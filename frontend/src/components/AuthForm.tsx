"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth, type Session } from "@/lib/auth";
import { Button, Field, inputClass } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

type Mode = "login" | "register" | "forgot";

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const { signIn, setSession } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [step, setStep] = useState<"email" | "code">("email");
  const [form, setForm] = useState({ email: "", password: "", fullName: "", businessName: "", code: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setFields({});
    try {
      if (mode === "login") { await signIn(form.email, form.password); router.replace("/"); }
      else if (mode === "register") {
        const r = await api<{ data: Session }>("/auth/register", { method: "POST",
          body: { email: form.email, password: form.password, full_name: form.fullName, business_name: form.businessName } });
        setSession(r.data, r.csrfToken); router.replace("/");
      } else if (step === "email") {
        await api("/auth/password-reset/request", { method: "POST", body: { email: form.email } });
        setStep("code");
        toast("If that email is registered, a reset code has been sent.");
      } else {
        await api("/auth/password-reset/confirm", { method: "POST", body: { token: form.code, new_password: form.password } });
        toast("Password updated. Please sign in."); router.replace("/login");
      }
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr.message); setFields(apiErr.fields ?? {});
    } finally { setBusy(false); }
  }

  const title = { login: "Sign in", register: "Create your business account", forgot: "Reset your password" }[mode];
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-slate-900 p-12 text-white lg:flex">
        <div aria-hidden className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-indigo-500/25 blur-3xl" />
        <div aria-hidden className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-violet-500/20 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-400 to-indigo-600 font-bold">S</span>
          <span className="text-xl font-semibold tracking-tight">ShopPilot</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">Run your shop with numbers you can trust.</h2>
          <ul className="mt-8 space-y-4 text-sm text-slate-300">
            {["Point of sale with barcode scanning and printable receipts", "Stock that always matches its movement history", "Revenue, gross profit and net profit, kept separate", "Every business fully isolated, every action audited"].map((t) => (
              <li key={t} className="flex gap-3"><span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/30 text-xs text-indigo-200">✓</span>{t}</li>))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">Card and bank payments are recorded by staff. ShopPilot does not process payments.</p>
      </aside>
      <div className="flex items-center justify-center bg-slate-50 p-4 sm:p-8">
      <div className="w-full max-w-md">
        <p className="mb-6 text-center text-2xl font-bold tracking-tight text-indigo-700 lg:hidden">ShopPilot</p>
        <form onSubmit={submit} noValidate className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
          <h1 className="text-lg font-semibold">{title}</h1>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {mode === "register" && <>
            <Field label="Your full name" error={fields.full_name}>{(id) => <input id={id} className={inputClass} value={form.fullName} onChange={set("fullName")} autoComplete="name" required />}</Field>
            <Field label="Business name" error={fields.business_name}>{(id) => <input id={id} className={inputClass} value={form.businessName} onChange={set("businessName")} required />}</Field>
          </>}
          {!(mode === "forgot" && step === "code") && <Field label="Email" error={fields.email}>{(id) => <input id={id} type="email" className={inputClass} value={form.email} onChange={set("email")} autoComplete="email" required />}</Field>}
          {mode === "forgot" && step === "code" && <Field label="Reset code from your email" error={fields.token}>{(id) => <input id={id} className={inputClass} value={form.code} onChange={set("code")} autoComplete="one-time-code" required />}</Field>}
          {(mode !== "forgot" || step === "code") && <Field label={mode === "forgot" ? "New password" : "Password"} error={fields.password ?? fields.newPassword}
            hint={mode !== "login" ? "At least 10 characters, with letters and numbers." : undefined}>
            {(id) => <input id={id} type="password" className={inputClass} value={form.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} required />}</Field>}
          {process.env.NEXT_PUBLIC_DEMO === "1" && mode === "login" && (
            <div className="rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-sm">
              <p className="mb-2 font-medium text-indigo-900">Try the demo: pick a role</p>
              <div className="flex flex-wrap gap-2">
                {[["Owner", "owner@example.com"], ["Manager", "manager@example.com"], ["Cashier", "cashier@example.com"], ["Inventory", "inventory@example.com"]].map(([label, email]) => (
                  <button key={label} type="button" onClick={() => setForm((f) => ({ ...f, email, password: "demo-password-2026" }))}
                    className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100">{label}</button>))}
              </div>
              <p className="mt-2 text-xs text-indigo-800">Password for all demo accounts: demo-password-2026</p>
            </div>)}
          <Button type="submit" disabled={busy} className="w-full">{busy ? "Please wait…" : mode === "forgot" ? (step === "email" ? "Send reset code" : "Set new password") : title}</Button>
          <div className="flex justify-between text-sm text-indigo-700">
            {mode === "login" ? <><Link prefetch={false} href="/register">Create an account</Link><Link prefetch={false} href="/forgot-password">Forgot password?</Link></> : <Link prefetch={false} href="/login">Back to sign in</Link>}
          </div>
        </form>
        <p className="mt-4 text-center text-xs text-slate-500 lg:hidden">Card and bank payments are recorded by staff. ShopPilot does not process payments.</p>
      </div>
      </div>
    </main>
  );
}
