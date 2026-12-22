"use client";

import { useState } from "react";
import { api, ApiError, fmtMoney, fmtQty, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Badge, Button, Card, ConfirmDialog, DataTable, Empty, ErrorBox, Field, inputClass, Loading, Modal, PageHeader, Pagination } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

interface Product { id: number; sku: string; barcode: string | null; name: string; description: string | null; categoryId: number | null; categoryName: string | null;
  purchasePrice: string; sellingPrice: string; taxRate: string | null; reorderLevel: string; stock: string; isArchived: boolean; isLowStock: boolean }
interface Category { id: number; name: string }

export default function Products() {
  const { can, session } = useAuth();
  const toast = useToast();
  const cur = session?.business?.currency ?? "";
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [confirm, setConfirm] = useState<Product | null>(null);
  const [showCats, setShowCats] = useState(false);
  const cats = useApi<{ data: Category[] }>("/categories");
  const { data, error, loading, reload } = useApi<Page<Product>>(`/products?page=${page}&archived=${archived}${q ? `&q=${encodeURIComponent(q)}` : ""}${cat ? `&category_id=${cat}` : ""}`);
  const write = can("product.write");

  async function toggleArchive(p: Product) {
    try { await api(`/products/${p.id}/${p.isArchived ? "restore" : "archive"}`, { method: "POST" }); toast(p.isArchived ? "Product restored." : "Product archived."); reload(); }
    catch (e) { toast((e as Error).message, "error"); }
    setConfirm(null);
  }

  return (
    <>
      <PageHeader title="Products" subtitle="Your catalogue. Archived products stay in past sales but cannot be sold."
        actions={<>{can("category.write") && <Button variant="ghost" onClick={() => setShowCats(true)}>Categories</Button>}{write && <Button onClick={() => setEditing("new")}>Add product</Button>}</>} />
      <Card className="overflow-hidden [&>div]:p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <input aria-label="Search products" placeholder="Search name, SKU or barcode…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={`${inputClass} max-w-xs`} />
          <select aria-label="Filter by category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }} className={`${inputClass} max-w-[12rem]`}>
            <option value="">All categories</option>{cats.data?.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} />Show archived</label>
        </div>
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : data && (<>
          <DataTable rows={data.data} empty={<Empty title={q || cat ? "No products match" : archived ? "No archived products" : "No products yet"} hint={q || cat ? "Try a different search or filter." : "Add your first product to start selling."} action={!q && !cat && write && !archived ? <Button onClick={() => setEditing("new")}>Add product</Button> : undefined} />}
            columns={[
              { header: "Product", cell: (p) => <div><p className="font-medium">{p.name}</p><p className="text-xs text-slate-500">{p.sku}{p.barcode ? ` · ${p.barcode}` : ""}</p></div> },
              { header: "Category", cell: (p) => p.categoryName ?? "-" },
              { header: "Cost", className: "text-right tabular-nums", cell: (p) => fmtMoney(p.purchasePrice, cur) },
              { header: "Price", className: "text-right tabular-nums", cell: (p) => fmtMoney(p.sellingPrice, cur) },
              { header: "Stock", className: "text-right tabular-nums", cell: (p) => <span className="inline-flex items-center gap-2">{fmtQty(p.stock)}{p.isLowStock && <Badge tone="amber">Low</Badge>}</span> },
              { header: "", className: "text-right whitespace-nowrap", cell: (p) => write && <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEditing(p)}>Edit</Button><Button variant="ghost" onClick={() => setConfirm(p)}>{p.isArchived ? "Restore" : "Archive"}</Button></div> }]} />
          {data.meta.total > 0 && <Pagination page={data.meta.page} pages={data.meta.pages} total={data.meta.total} onPage={setPage} />}</>)}
      </Card>
      {editing && <ProductForm product={editing} categories={cats.data?.data ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast("Product saved."); reload(); }} />}
      {confirm && <ConfirmDialog title={confirm.isArchived ? "Restore product?" : "Archive product?"} confirmLabel={confirm.isArchived ? "Restore" : "Archive"} danger={!confirm.isArchived}
        message={confirm.isArchived ? `${confirm.name} will be available for sale again.` : `${confirm.name} will be hidden and cannot be sold. Past sales keep their history.`} onClose={() => setConfirm(null)} onConfirm={() => toggleArchive(confirm)} />}
      {showCats && <CategoryManager onClose={() => { setShowCats(false); cats.reload(); }} />}
    </>
  );
}

function ProductForm({ product, categories, onClose, onSaved }: { product: Product | "new"; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const isNew = product === "new";
  const [v, setV] = useState({ sku: isNew ? "" : product.sku, barcode: isNew ? "" : product.barcode ?? "", name: isNew ? "" : product.name, description: isNew ? "" : product.description ?? "",
    category_id: isNew ? "" : String(product.categoryId ?? ""), purchase_price: isNew ? "" : product.purchasePrice, selling_price: isNew ? "" : product.sellingPrice,
    tax_rate: isNew ? "" : product.taxRate ?? "", reorder_level: isNew ? "0" : fmtQty(product.reorderLevel), opening_stock: "0" });
  const [errors, setErrors] = useState<Record<string, string>>({}); const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErrors({}); setMsg(null);
    const body: Record<string, unknown> = { ...v, barcode: v.barcode || null, description: v.description || null, category_id: v.category_id ? Number(v.category_id) : null, tax_rate: v.tax_rate || null };
    if (!isNew) delete body.opening_stock;
    try { await api(isNew ? "/products" : `/products/${product.id}`, { method: isNew ? "POST" : "PUT", body }); onSaved(); }
    catch (err) { setMsg((err as ApiError).message); setErrors((err as ApiError).fields ?? {}); } finally { setBusy(false); }
  }
  const f = (label: string, k: keyof typeof v, extra: Record<string, string> = {}, hint?: string) =>
    <Field label={label} error={errors[k]} hint={hint}>{(id) => <input id={id} className={inputClass} value={v[k]} onChange={set(k)} {...extra} />}</Field>;
  return (
    <Modal title={isNew ? "Add product" : "Edit product"} onClose={onClose} wide>
      <form onSubmit={save} noValidate className="space-y-4">
        {msg && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {f("Name", "name", { required: "" })}{f("SKU", "sku", {}, "Your own unique code for this product")}
          {f("Barcode", "barcode")}
          <Field label="Category" error={errors.category_id}>{(id) => <select id={id} className={inputClass} value={v.category_id} onChange={set("category_id")}><option value="">None</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
          {f("Purchase price", "purchase_price", { type: "number", step: "0.01", min: "0" })}{f("Selling price", "selling_price", { type: "number", step: "0.01", min: "0" })}
          {f("Tax rate %", "tax_rate", { type: "number", step: "0.01", min: "0" }, "Leave empty to use the business default")}
          {f("Reorder level", "reorder_level", { type: "number", step: "0.001", min: "0" }, "You are alerted when stock falls to this level")}
          {isNew && f("Opening stock", "opening_stock", { type: "number", step: "0.001", min: "0" }, "Quantity on the shelf right now")}
        </div>
        <Field label="Description" error={errors.description}>{(id) => <textarea id={id} rows={2} className={inputClass} value={v.description} onChange={set("description")} />}</Field>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save product"}</Button></div>
      </form>
    </Modal>
  );
}

function CategoryManager({ onClose }: { onClose: () => void }) {
  const { data, loading, error, reload } = useApi<{ data: Category[] }>("/categories");
  const toast = useToast(); const [name, setName] = useState("");
  async function run(fn: () => Promise<unknown>, ok: string) { try { await fn(); toast(ok); setName(""); reload(); } catch (e) { toast((e as Error).message, "error"); } }
  return (
    <Modal title="Categories" onClose={onClose}>
      <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api("/categories", { method: "POST", body: { name } }), "Category added."); }}>
        <input aria-label="New category name" className={inputClass} placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" disabled={!name.trim()}>Add</Button></form>
      {loading ? <Loading /> : error ? <ErrorBox message={error} /> : !data?.data.length ? <Empty title="No categories yet" /> :
        <ul className="divide-y divide-slate-100">{data.data.map((c) => <li key={c.id} className="flex items-center justify-between py-2 text-sm">{c.name}
          <Button variant="ghost" onClick={() => void run(() => api(`/categories/${c.id}`, { method: "DELETE" }), "Category deleted.")}>Delete</Button></li>)}</ul>}
    </Modal>
  );
}
