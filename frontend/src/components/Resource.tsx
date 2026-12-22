"use client";

import { useState } from "react";
import { api, ApiError, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Button, Card, DataTable, Empty, ErrorBox, Field, inputClass, Loading, Modal, PageHeader, Pagination, type Column } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

export interface FieldSpec {
  name: string;           // key sent to the API (snake_case)
  label: string;
  type?: "text" | "email" | "number" | "date" | "select" | "textarea" | "password" | "checkbox";
  options?: { value: string; label: string }[];
  required?: boolean;
  step?: string;
  createOnly?: boolean;
  updateOnly?: boolean;
  hint?: string;
}

interface Props<T extends { id: number }> {
  title: string; subtitle?: string; noun: string;
  endpoint: string;                       // e.g. "/customers"
  columns: Column<T>[];
  fields: FieldSpec[];
  writePermission?: string;
  searchable?: boolean;
  toForm?: (row: T) => Record<string, string | boolean>;
  updatePath?: (row: T) => string;
  canEdit?: boolean;
  extraQuery?: string;
  rowActions?: (row: T, reload: () => void) => React.ReactNode;
  emptyHint?: string;
}

export function Resource<T extends { id: number }>(p: Props<T>) {
  const { can } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const query = `${p.endpoint}?page=${page}${p.searchable && q ? `&q=${encodeURIComponent(q)}` : ""}${p.extraQuery ?? ""}`;
  const { data, error, loading, reload } = useApi<Page<T>>(query);
  const writable = !p.writePermission || can(p.writePermission);
  const updatable = p.canEdit !== false && !!p.toForm && writable;

  const columns: Column<T>[] = [...p.columns];
  if (updatable || p.rowActions) columns.push({ header: "", className: "text-right whitespace-nowrap", cell: (r) => (
    <div className="flex justify-end gap-2">{p.rowActions?.(r, reload)}{updatable && <Button variant="ghost" onClick={() => setEditing(r)}>Edit</Button>}</div>) });

  return (
    <>
      <PageHeader title={p.title} subtitle={p.subtitle} actions={writable && <Button onClick={() => setEditing("new")}>Add {p.noun}</Button>} />
      <Card className="overflow-hidden [&>div]:p-0">
        {p.searchable && <div className="border-b border-slate-100 p-4">
          <input aria-label={`Search ${p.title.toLowerCase()}`} placeholder="Search…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={`${inputClass} max-w-sm`} />
        </div>}
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : data && (
          <>
            <DataTable columns={columns} rows={data.data} empty={<Empty title={q ? "Nothing matches your search" : `No ${p.title.toLowerCase()} yet`}
              hint={q ? "Try a different word." : p.emptyHint ?? `Add your first ${p.noun} to get started.`}
              action={!q && writable ? <Button onClick={() => setEditing("new")}>Add {p.noun}</Button> : undefined} />} />
            {data.meta.total > 0 && <Pagination page={data.meta.page} pages={data.meta.pages} total={data.meta.total} onPage={setPage} />}
          </>)}
      </Card>
      {editing && <FormModal<T> {...p} editing={editing} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); toast(`${p.noun[0].toUpperCase()}${p.noun.slice(1)} saved.`); reload(); }} />}
    </>
  );
}

function FormModal<T extends { id: number }>(p: Props<T> & { editing: T | "new"; onClose: () => void; onSaved: () => void }) {
  const isNew = p.editing === "new";
  const initial: Record<string, string | boolean> = isNew
    ? Object.fromEntries(p.fields.map((f) => [f.name, f.type === "checkbox" ? true : f.type === "select" ? f.options?.[0]?.value ?? "" : ""]))
    : p.toForm!(p.editing as T);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErrors({}); setMessage(null);
    const body: Record<string, unknown> = {};
    for (const f of p.fields) {
      if ((f.createOnly && !isNew) || (f.updateOnly && isNew)) continue;
      const v = values[f.name];
      body[f.name] = f.type === "checkbox" ? Boolean(v) : v === "" && !f.required ? null : v;
    }
    try {
      if (isNew) await api(p.endpoint, { method: "POST", body });
      else await api(p.updatePath ? p.updatePath(p.editing as T) : `${p.endpoint}/${(p.editing as T).id}`, { method: "PUT", body });
      p.onSaved();
    } catch (err) {
      const apiErr = err as ApiError; setMessage(apiErr.message); setErrors(apiErr.fields ?? {});
    } finally { setBusy(false); }
  }

  return (
    <Modal title={`${isNew ? "Add" : "Edit"} ${p.noun}`} onClose={p.onClose}>
      <form onSubmit={save} noValidate className="space-y-4">
        {message && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>}
        {p.fields.filter((f) => (isNew ? !f.updateOnly : !f.createOnly)).map((f) => (
          <Field key={f.name} label={f.label} error={errors[f.name]} hint={f.hint}>
            {(id) => f.type === "select" ? (
              <select id={id} className={inputClass} value={String(values[f.name] ?? "")} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}>
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            ) : f.type === "textarea" ? (
              <textarea id={id} rows={3} className={inputClass} value={String(values[f.name] ?? "")} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} />
            ) : f.type === "checkbox" ? (
              <input id={id} type="checkbox" className="h-4 w-4 rounded border-slate-300" checked={Boolean(values[f.name])} onChange={(e) => setValues({ ...values, [f.name]: e.target.checked })} />
            ) : (
              <input id={id} type={f.type ?? "text"} step={f.step} className={inputClass} required={f.required} value={String(values[f.name] ?? "")}
                onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} />
            )}
          </Field>
        ))}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={p.onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}
