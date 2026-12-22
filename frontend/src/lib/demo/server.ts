// Browser-only stand-in for the ShopPilot API, used by the GitHub Pages demo build (NEXT_PUBLIC_DEMO=1).
// It follows the same JSON shapes and business rules as the Flask backend, with sample data kept in localStorage.
// Nothing here is a real backend: there is no database server, and nothing leaves the browser.

import { ApiError } from "@/lib/api";

export const DEMO_PASSWORD = "demo-password-2026";
const KEY = "shoppilot-demo-v1";

const PERMS: Record<string, string[]> = (() => {
  const all = ["product.read", "product.write", "category.write", "inventory.read", "inventory.adjust", "sale.create", "sale.read", "sale.discount", "sale.refund", "customer.read", "customer.write", "supplier.read", "supplier.write", "purchase.read", "purchase.write", "purchase.receive", "expense.read", "expense.write", "report.read", "employee.read", "employee.write", "business.settings", "audit.read", "notification.read", "announcement.write"];
  return {
    owner: all,
    manager: all.filter((p) => !["business.settings", "employee.write"].includes(p)),
    cashier: ["product.read", "inventory.read", "sale.create", "sale.read", "customer.read", "customer.write", "notification.read"],
    inventory_manager: ["product.read", "product.write", "category.write", "inventory.read", "inventory.adjust", "supplier.read", "supplier.write", "purchase.read", "purchase.write", "purchase.receive", "notification.read"],
  };
})();

interface Product { id: number; sku: string; barcode: string | null; name: string; description: string | null; categoryId: number | null; purchase: number; price: number; taxRate: string | null; reorder: number; stock: number; archived: boolean }
interface SaleItem { id: number; productId: number; name: string; qty: number; unitPrice: number; unitCost: number; discount: number; tax: number; lineTotal: number; returned: number }
interface Sale { id: number; no: string; status: string; customerId: number | null; cashierId: number; subtotal: number; discount: number; tax: number; total: number; paid: number; refunded: number; createdAt: string; items: SaleItem[]; payments: { method: string; direction: string; amount: number }[] }
interface PurchaseItem { id: number; productId: number; qty: number; unitCost: number; lineTotal: number }
interface Purchase { id: number; number: string; supplierId: number; status: string; invoiceRef: string | null; total: number; paid: number; createdAt: string; receivedAt: string | null; items: PurchaseItem[] }
interface Person { id: number; name: string; phone: string | null; email: string | null; address: string | null; isActive: boolean; contactPerson?: string | null }
interface User { id: number; email: string; fullName: string; role: string; isActive: boolean; lastLoginAt: string | null }
interface State {
  seq: number; business: { name: string; currency: string; defaultTaxRate: string; allowNegativeStock: boolean };
  categories: { id: number; name: string }[]; products: Product[]; moves: { id: number; productId: number; type: string; change: number; after: number; note: string | null; createdAt: string }[];
  customers: Person[]; suppliers: Person[]; sales: Sale[]; purchases: Purchase[]; expenses: { id: number; category: string; description: string | null; amount: number; expenseDate: string }[];
  notifications: { id: number; userId: number; kind: string; title: string; body: string | null; isRead: boolean; createdAt: string }[]; users: User[]; audit: { id: number; actorUserId: number | null; action: string; entityType: string | null; entityId: string | null; createdAt: string }[];
}

// ---- tiny integer money helpers (cents and thousandths: exact, no floats) --------------------
const cents = (s: string | number) => { const m = /^(-?)(\d+)(?:\.(\d{0,2}))?\d*$/.exec(String(s).trim()); if (!m) return NaN; const v = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0")); return m[1] ? -v : v; };
const money = (c: number) => `${c < 0 ? "-" : ""}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, "0")}`;
const milli = (s: string | number) => { const m = /^(\d+)(?:\.(\d{0,3}))?\d*$/.exec(String(s).trim()); return m ? Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0")) : NaN; };
const qty = (m: number) => `${m < 0 ? "-" : ""}${Math.floor(Math.abs(m) / 1000)}.${String(Math.abs(m) % 1000).padStart(3, "0")}`;
const divRound = (n: number, d: number) => Math.floor((n * 2 + d) / (d * 2));
const rate100 = (s: string) => { const m = /^(\d+)(?:\.(\d{0,2}))?/.exec(s); return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : 0; };
const fail = (message: string, status = 400, fields: Record<string, string> = {}) => new ApiError(message, status, fields);
const iso = (daysAgo = 0, hour = 10) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - daysAgo); d.setUTCHours(hour, 15, 0, 0); return d.toISOString(); };

function seed(): State {
  const st: State = {
    seq: 1000, business: { name: "Raza General Store", currency: "PKR", defaultTaxRate: "0", allowNegativeStock: false },
    categories: [], products: [], moves: [], customers: [], suppliers: [], sales: [], purchases: [], expenses: [], notifications: [], audit: [],
    users: [
      { id: 1, email: "owner@example.com", fullName: "Amina Raza", role: "owner", isActive: true, lastLoginAt: null },
      { id: 2, email: "manager@example.com", fullName: "Bilal Ahmed", role: "manager", isActive: true, lastLoginAt: null },
      { id: 3, email: "cashier@example.com", fullName: "Sana Khan", role: "cashier", isActive: true, lastLoginAt: null },
      { id: 4, email: "inventory@example.com", fullName: "Usman Tariq", role: "inventory_manager", isActive: true, lastLoginAt: null },
    ],
  };
  st.categories = [{ id: 1, name: "Beverages" }, { id: 2, name: "Grocery" }, { id: 3, name: "Dairy" }, { id: 4, name: "Snacks" }];
  const P: [string, string, string, number, number, number, number, number][] = [
    ["Cola 500ml", "COLA", "6291041500213", 40, 60, 1, 40, 12], ["Mineral Water 1.5L", "WATER", "6291041500220", 35, 55, 1, 90, 20], ["Green Tea 25 bags", "TEA25", "6291041500237", 180, 240, 1, 30, 8],
    ["Basmati Rice 5kg", "RICE5", "6291041500244", 1450, 1750, 2, 12, 5], ["Cooking Oil 1L", "OIL1", "6291041500251", 520, 610, 2, 4, 6], ["Sugar 1kg", "SUG1", "6291041500268", 130, 160, 2, 45, 15],
    ["Milk Pack 1L", "MILK1", "6291041500275", 210, 250, 3, 18, 10], ["Yogurt 500g", "YOG5", "6291041500282", 120, 150, 3, 22, 8], ["Biscuits Family", "BISC", "6291041500299", 90, 130, 4, 50, 10], ["Potato Chips", "CHIPS", "6291041500305", 60, 100, 4, 3, 10],
  ];
  P.forEach(([name, sku, barcode, cost, price, cat, stock, reorder], i) => st.products.push({ id: i + 1, sku, barcode, name, description: null, categoryId: cat, purchase: cost * 100, price: price * 100, taxRate: null, reorder: reorder * 1000, stock: stock * 1000, archived: false }));
  st.customers = [{ id: 1, name: "Hassan Ali", phone: "0300 1112233", email: "hassan@example.com", address: null, isActive: true }, { id: 2, name: "Fatima Noor", phone: "0321 4455667", email: null, address: null, isActive: true }];
  st.suppliers = [{ id: 1, name: "Metro Wholesale", contactPerson: "Imran Sheikh", phone: "042 111 000 111", email: null, address: null, isActive: true }, { id: 2, name: "Fresh Dairy Co.", contactPerson: "Zara Malik", phone: "0333 9988776", email: null, address: null, isActive: true }];
  const recipe: [number, number[], number[]][] = [[9, [1, 4], [2, 1]], [8, [6, 9], [3, 2]], [7, [1, 7, 9], [4, 2, 3]], [6, [4, 2], [1, 6]], [5, [7, 5], [4, 1]], [4, [1, 3, 6], [5, 1, 2]], [3, [9, 8], [6, 4]], [2, [4, 1, 7], [1, 3, 2]], [1, [6, 2], [2, 5]], [0, [1, 9, 3], [3, 2, 1]]];
  recipe.forEach(([ago, ids, qs], n) => {
    const items: SaleItem[] = ids.map((pid, k) => { const p = st.products.find((x) => x.id === pid)!; const q = qs[k] * 1000; const g = divRound(p.price * q, 1000); return { id: st.seq++, productId: pid, name: p.name, qty: q, unitPrice: p.price, unitCost: p.purchase, discount: 0, tax: 0, lineTotal: g, returned: 0 }; });
    const total = items.reduce((a, i) => a + i.lineTotal, 0);
    st.sales.push({ id: n + 1, no: `R-${String(n + 1).padStart(6, "0")}`, status: "completed", customerId: null, cashierId: 3, subtotal: total, discount: 0, tax: 0, total, paid: total, refunded: 0, createdAt: iso(ago, 9 + (n % 8)), items, payments: [{ method: n % 3 === 0 ? "card_manual" : "cash", direction: "in", amount: total }] });
  });
  st.expenses = [{ id: 1, category: "Rent", description: "Shop rent", amount: 4500000, expenseDate: iso(12).slice(0, 10) }, { id: 2, category: "Utilities", description: "Electricity", amount: 1250000, expenseDate: iso(6).slice(0, 10) }, { id: 3, category: "Salaries", description: "Part-time helper", amount: 2000000, expenseDate: iso(2).slice(0, 10) }];
  st.purchases = [{ id: 1, number: "PO-000001", supplierId: 1, status: "received", invoiceRef: "MW-5521", total: 8700000, paid: 8700000, createdAt: iso(14), receivedAt: iso(13), items: [{ id: 9001, productId: 4, qty: 60000, unitCost: 145000, lineTotal: 8700000 }] }];
  st.notifications = [
    { id: 1, userId: 1, kind: "low_stock", title: "Low stock: Potato Chips", body: "Potato Chips (CHIPS) is down to 3.000.", isRead: false, createdAt: iso(0, 8) },
    { id: 2, userId: 1, kind: "low_stock", title: "Low stock: Cooking Oil 1L", body: "Cooking Oil 1L (OIL1) is down to 4.000.", isRead: false, createdAt: iso(1, 8) },
  ];
  st.audit = [{ id: 1, actorUserId: 1, action: "auth.login", entityType: "user", entityId: "1", createdAt: iso(0, 7) }];
  return st;
}

let cache: State | null = null;
function load(): State {
  if (cache) return cache;
  try { const raw = localStorage.getItem(KEY); if (raw) { cache = JSON.parse(raw) as State; return cache; } } catch { /* fall through to a fresh seed */ }
  cache = seed(); save(); return cache;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* storage blocked: the demo keeps working in memory */ } }
export function resetDemo() { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY + "-session"); cache = null; }

interface Sess { userId: number }
const getSess = (): Sess | null => { try { const r = sessionStorage.getItem(KEY + "-session"); return r ? (JSON.parse(r) as Sess) : null; } catch { return null; } };
const setSess = (s: Sess | null) => { if (s) sessionStorage.setItem(KEY + "-session", JSON.stringify(s)); else sessionStorage.removeItem(KEY + "-session"); };

function me() { const s = getSess(); const u = s && load().users.find((x) => x.id === s.userId && x.isActive); if (!u) throw fail("Please sign in.", 401); return u; }
function need(perm: string) { const u = me(); if (!PERMS[u.role].includes(perm)) throw fail("You do not have permission to do this.", 403); return u; }
const sessionJson = (u: User) => ({ data: { user: { id: u.id, email: u.email, fullName: u.fullName, isPlatformAdmin: false }, business: { id: 1, name: load().business.name, role: u.role, currency: load().business.currency }, permissions: [...PERMS[u.role]].sort(), businesses: [{ id: 1, name: load().business.name, role: u.role }] }, csrfToken: "demo" });

function page<T>(rows: T[], q: URLSearchParams, f: (r: T) => unknown) {
  const per = Math.min(Math.max(Number(q.get("per_page") ?? 20) || 20, 1), 100), pg = Math.max(Number(q.get("page") ?? 1) || 1, 1);
  return { success: true, data: rows.slice((pg - 1) * per, pg * per).map(f), meta: { page: pg, perPage: per, total: rows.length, pages: Math.ceil(rows.length / per) } };
}
const productJson = (p: Product) => {
  const cat = load().categories.find((c) => c.id === p.categoryId);
  return { id: p.id, sku: p.sku, barcode: p.barcode, name: p.name, description: p.description, categoryId: p.categoryId, categoryName: cat?.name ?? null, imagePath: null, purchasePrice: money(p.purchase), sellingPrice: money(p.price), taxRate: p.taxRate, reorderLevel: qty(p.reorder), stock: qty(p.stock), isArchived: p.archived, isLowStock: p.reorder > 0 && p.stock <= p.reorder };
};
const saleJson = (s: Sale, items = false) => ({
  id: s.id, receiptNo: s.no, status: s.status, customerId: s.customerId, cashierId: s.cashierId, subtotal: money(s.subtotal), discountTotal: money(s.discount), taxTotal: money(s.tax), total: money(s.total), amountPaid: money(s.paid), refundedTotal: money(s.refunded), balanceDue: money(s.total - s.paid), note: null, createdAt: s.createdAt,
  ...(items ? { items: s.items.map((i) => ({ id: i.id, productId: i.productId, name: i.name, quantity: qty(i.qty), unitPrice: money(i.unitPrice), discount: money(i.discount), tax: money(i.tax), lineTotal: money(i.lineTotal), returnedQuantity: qty(i.returned) })) } : {}),
});
const purchaseJson = (p: Purchase, items = false) => ({
  id: p.id, number: p.number, supplierId: p.supplierId, status: p.status, invoiceRef: p.invoiceRef, total: money(p.total), amountPaid: money(p.paid), balanceDue: money(p.total - p.paid), createdAt: p.createdAt, receivedAt: p.receivedAt,
  ...(items ? { items: p.items.map((i) => ({ id: i.id, productId: i.productId, quantity: qty(i.qty), unitCost: money(i.unitCost), lineTotal: money(i.lineTotal) })) } : {}),
});
const personJson = (c: Person) => ({ id: c.id, name: c.name, phone: c.phone, email: c.email, address: c.address, isActive: c.isActive, ...(c.contactPerson !== undefined ? { contactPerson: c.contactPerson } : {}) });

function move(st: State, p: Product, change: number, type: string, note: string | null) {
  if (change === 0) throw fail("Quantity change cannot be zero.", 422);
  const after = p.stock + change;
  if (after < 0 && !st.business.allowNegativeStock) throw fail("Not enough stock.", 409, { quantity: `Only ${qty(p.stock)} in stock.` });
  const wasLow = p.reorder > 0 && p.stock <= p.reorder;
  p.stock = after;
  st.moves.push({ id: st.seq++, productId: p.id, type, change, after, note, createdAt: new Date().toISOString() });
  if (change < 0 && !wasLow && p.reorder > 0 && after <= p.reorder) {
    st.users.filter((u) => PERMS[u.role].includes("inventory.adjust")).forEach((u) => st.notifications.push({ id: st.seq++, userId: u.id, kind: "low_stock", title: `Low stock: ${p.name}`, body: `${p.name} (${p.sku}) is down to ${qty(after)}.`, isRead: false, createdAt: new Date().toISOString() }));
  }
}
const note = (st: State, userId: number | null, action: string, type: string | null = null, id: unknown = null) => st.audit.push({ id: st.seq++, actorUserId: userId, action, entityType: type, entityId: id == null ? null : String(id), createdAt: new Date().toISOString() });
const notifyHolders = (st: State, perm: string, kind: string, title: string, body: string, except: number) => st.users.forEach((u) => { if (u.id !== except && u.isActive && PERMS[u.role].includes(perm)) st.notifications.push({ id: st.seq++, userId: u.id, kind, title, body, isRead: false, createdAt: new Date().toISOString() }); });

function summary(st: State, from: string | null, to: string | null) {
  let revenue = 0, cogs = 0, tax = 0, disc = 0;
  const ids = new Set<number>();
  const days: Record<string, { revenue: number; gp: number; exp: number }> = {};
  for (const s of st.sales) {
    const d = s.createdAt.slice(0, 10);
    if ((from && d < from) || (to && d > to)) continue;
    for (const i of s.items) {
      const kept = i.qty - i.returned;
      const net = divRound((i.lineTotal - i.tax) * kept, i.qty), cost = divRound(i.unitCost * kept, 1000);
      revenue += net; cogs += cost; tax += divRound(i.tax * kept, i.qty); disc += divRound(i.discount * kept, i.qty); ids.add(s.id);
      const x = (days[d] ??= { revenue: 0, gp: 0, exp: 0 });
      x.revenue += net; x.gp += net - cost;
    }
  }
  let expenses = 0;
  const byCat: Record<string, number> = {};
  for (const e of st.expenses) {
    if ((from && e.expenseDate < from) || (to && e.expenseDate > to)) continue;
    expenses += e.amount; byCat[e.category] = (byCat[e.category] ?? 0) + e.amount;
    (days[e.expenseDate] ??= { revenue: 0, gp: 0, exp: 0 }).exp += e.amount;
  }
  return { revenue, cogs, tax, disc, expenses, byCat, count: ids.size, days: Object.keys(days).sort().map((d) => ({ date: d, ...days[d] })) };
}

type Handler = (ctx: { body: Record<string, unknown>; q: URLSearchParams; m: RegExpExecArray }) => unknown;
const routes: [string, RegExp, Handler][] = [];
const route = (method: string, path: string, h: Handler) => routes.push([method, new RegExp(`^${path.replace(/:id/g, "(\\d+)")}$`), h]);
const S = (v: unknown) => (v == null ? "" : String(v));
const find = <T extends { id: number }>(list: T[], id: string, what: string) => { const x = list.find((r) => r.id === Number(id)); if (!x) throw fail(`${what} not found.`, 404); return x; };

route("GET", "/auth/csrf", () => ({ success: true, csrfToken: "demo" }));
route("GET", "/auth/me", () => sessionJson(me()));
route("POST", "/auth/login", ({ body }) => {
  const st = load();
  const u = st.users.find((x) => x.email === S(body.email).toLowerCase());
  if (!u || !u.isActive || S(body.password) !== DEMO_PASSWORD) throw fail("Incorrect email or password.", 401);
  u.lastLoginAt = new Date().toISOString(); setSess({ userId: u.id }); note(st, u.id, "auth.login", "user", u.id); save();
  return sessionJson(u);
});
route("POST", "/auth/register", () => { throw fail("Registration is disabled in the demo. Use one of the demo accounts on the sign-in page.", 403); });
route("POST", "/auth/logout", () => { setSess(null); return { success: true }; });
route("POST", "/auth/switch-business", () => sessionJson(me()));
route("POST", "/auth/password", () => { me(); throw fail("Changing passwords is disabled in the demo.", 403); });
route("POST", "/auth/password-reset/request", () => ({ success: true, message: "Demo: no email is sent." }));
route("POST", "/auth/password-reset/confirm", () => { throw fail("Password reset is disabled in the demo.", 400); });

route("GET", "/business", () => { need("business.settings"); return { success: true, data: load().business }; });
route("PUT", "/business", ({ body }) => {
  need("business.settings");
  const st = load();
  if (!/^[A-Z]{3}$/.test(S(body.currency))) throw fail("Please correct the highlighted fields.", 422, { currency: "Use a 3-letter code like PKR." });
  const r = Number(body.default_tax_rate);
  if (!(r >= 0 && r <= 100)) throw fail("Please correct the highlighted fields.", 422, { default_tax_rate: "Must be between 0 and 100." });
  st.business = { name: S(body.name), currency: S(body.currency), defaultTaxRate: S(body.default_tax_rate), allowNegativeStock: Boolean(body.allow_negative_stock) };
  save();
  return { success: true, data: st.business };
});

route("GET", "/categories", () => { need("product.read"); return { success: true, data: [...load().categories].sort((a, b) => a.name.localeCompare(b.name)) }; });
route("POST", "/categories", ({ body }) => {
  need("category.write");
  const st = load(); const name = S(body.name).trim();
  if (!name) throw fail("Please correct the highlighted fields.", 422);
  if (st.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw fail("A category with that name already exists.", 409);
  const c = { id: st.seq++, name }; st.categories.push(c); save();
  return { success: true, data: c };
});
route("DELETE", "/categories/:id", ({ m }) => {
  need("category.write");
  const st = load(); const c = find(st.categories, m[1], "Category");
  if (st.products.some((p) => p.categoryId === c.id)) throw fail("This category still has products. Move or archive them first.", 409);
  st.categories = st.categories.filter((x) => x !== c); save();
  return { success: true };
});

function readProduct(body: Record<string, unknown>, st: State, current?: Product) {
  const f: Record<string, string> = {};
  const sku = S(body.sku).trim(), name = S(body.name).trim();
  if (!sku) f.sku = "Required.";
  if (!name) f.name = "Required.";
  const purchase = cents(S(body.purchase_price)), price = cents(S(body.selling_price));
  if (!(purchase >= 0)) f.purchase_price = "Enter a valid amount.";
  if (!(price >= 0)) f.selling_price = "Enter a valid amount.";
  const reorder = milli(S(body.reorder_level) || "0");
  if (Number.isNaN(reorder)) f.reorder_level = "Enter a valid quantity.";
  if (Object.keys(f).length) throw fail("Please correct the highlighted fields.", 422, f);
  const barcode = body.barcode ? S(body.barcode) : null;
  if (st.products.some((p) => p !== current && (p.sku === sku || (barcode && p.barcode === barcode)))) throw fail("That SKU or barcode is already used by another product.", 409);
  return { sku, name, barcode, description: body.description ? S(body.description) : null, categoryId: body.category_id ? Number(body.category_id) : null, purchase, price, taxRate: body.tax_rate ? S(body.tax_rate) : null, reorder };
}
route("GET", "/products", ({ q }) => {
  need("product.read");
  const st = load(); const arch = q.get("archived") === "true"; const t = (q.get("q") ?? "").toLowerCase();
  const rows = st.products.filter((p) => p.archived === arch && (!q.get("category_id") || p.categoryId === Number(q.get("category_id"))) && (!t || p.name.toLowerCase().includes(t) || p.sku.toLowerCase().includes(t) || p.barcode === q.get("q"))).sort((a, b) => a.name.localeCompare(b.name));
  return page(rows, q, productJson);
});
route("GET", "/products/lookup", ({ q }) => {
  need("product.read");
  const c = (q.get("code") ?? "").trim();
  const p = load().products.find((x) => !x.archived && c && (x.barcode === c || x.sku === c || x.sku + "123" === c));
  if (!p) throw fail("No product with that code.", 404);
  return { success: true, data: productJson(p) };
});
route("GET", "/products/:id", ({ m }) => { need("product.read"); return { success: true, data: productJson(find(load().products, m[1], "Product")) }; });
route("POST", "/products", ({ body }) => {
  need("product.write");
  const st = load(); const d = readProduct(body, st); const open = milli(S(body.opening_stock) || "0");
  const p: Product = { id: st.seq++, ...d, stock: 0, archived: false };
  st.products.push(p);
  if (open > 0) move(st, p, open, "opening", "Opening stock");
  note(st, me().id, "product.create", "product", p.id); save();
  return { success: true, data: productJson(p) };
});
route("PUT", "/products/:id", ({ m, body }) => { need("product.write"); const st = load(); const p = find(st.products, m[1], "Product"); Object.assign(p, readProduct(body, st, p)); save(); return { success: true, data: productJson(p) }; });
route("POST", "/products/:id/archive", ({ m }) => { need("product.write"); const p = find(load().products, m[1], "Product"); p.archived = true; save(); return { success: true, data: productJson(p) }; });
route("POST", "/products/:id/restore", ({ m }) => { need("product.write"); const p = find(load().products, m[1], "Product"); p.archived = false; save(); return { success: true, data: productJson(p) }; });

route("GET", "/inventory", ({ q }) => {
  need("inventory.read");
  const low = q.get("low_stock") === "true";
  return page(load().products.filter((p) => !p.archived && (!low || (p.reorder > 0 && p.stock <= p.reorder))).sort((a, b) => a.name.localeCompare(b.name)), q, productJson);
});
route("GET", "/inventory/valuation", () => {
  need("inventory.read");
  const ps = load().products.filter((p) => !p.archived);
  return { success: true, data: { stockValue: money(ps.reduce((a, p) => a + (p.stock > 0 ? divRound(p.purchase * p.stock, 1000) : 0), 0)), units: qty(ps.reduce((a, p) => a + Math.max(p.stock, 0), 0)), products: ps.length, basis: "purchase price x quantity on hand" } };
});
route("POST", "/inventory/:id/adjust", ({ m, body }) => {
  const u = need("inventory.adjust");
  const st = load(); const p = find(st.products, m[1], "Product"); const n = S(body.note).trim();
  if (n.length < 3) throw fail("Please correct the highlighted fields.", 422, { note: "A reason is required." });
  const change = body.change != null && body.change !== "" ? Math.round(Number(body.change) * 1000) : milli(S(body.set_to)) - p.stock;
  if (!Number.isFinite(change)) throw fail("Please correct the highlighted fields.", 422, { change: "Enter a number." });
  move(st, p, change, "adjustment", n); note(st, u.id, "inventory.adjust", "product", p.id); save();
  return { success: true, data: productJson(p) };
});
route("GET", "/inventory/movements", ({ q }) => {
  need("inventory.adjust");
  const rows = [...load().moves].reverse().filter((x) => !q.get("product_id") || x.productId === Number(q.get("product_id")));
  return page(rows, q, (x) => ({ id: x.id, productId: x.productId, type: x.type, change: qty(x.change), after: qty(x.after), unitCost: null, referenceType: null, referenceId: null, note: x.note, createdBy: null, createdAt: x.createdAt }));
});

route("POST", "/sales", ({ body }) => {
  const u = need("sale.create");
  const st = load();
  const lines = (body.items as { product_id: number; quantity: string; discount?: string }[]) ?? [];
  if (!lines.length) throw fail("Add at least one item.", 422);
  const merged = new Map<number, { qty: number; disc: number }>();
  for (const l of lines) {
    const x = merged.get(l.product_id) ?? { qty: 0, disc: 0 };
    const qn = milli(l.quantity), dn = cents(l.discount || "0");
    if (!(qn > 0)) throw fail("Please correct the highlighted fields.", 422, { quantity: "Must be more than zero." });
    x.qty += qn; x.disc += dn; merged.set(l.product_id, x);
  }
  const items: SaleItem[] = [];
  let sub = 0, disc = 0, tax = 0;
  for (const [pid, x] of [...merged].sort((a, b) => a[0] - b[0])) {
    const p = st.products.find((r) => r.id === pid);
    if (!p || p.archived) throw fail(`Product ${pid} is not available.`, 404);
    const gross = divRound(p.price * x.qty, 1000);
    if (x.disc > 0 && !PERMS[u.role].includes("sale.discount")) throw fail("You do not have permission to give discounts.", 403);
    if (x.disc > gross) throw fail(`Discount on ${p.name} is more than the line total.`, 422);
    const t = divRound((gross - x.disc) * rate100(p.taxRate ?? st.business.defaultTaxRate), 10000);
    items.push({ id: st.seq++, productId: p.id, name: p.name, qty: x.qty, unitPrice: p.price, unitCost: p.purchase, discount: x.disc, tax: t, lineTotal: gross - x.disc + t, returned: 0 });
    sub += gross; disc += x.disc; tax += t;
  }
  const total = sub - disc + tax;
  const customerId = body.customer_id ? Number(body.customer_id) : null;
  if (customerId) find(st.customers, String(customerId), "Customer");
  const pays = ((body.payments as { method: string; amount: string }[]) ?? []).map((p) => ({ method: p.method, amount: cents(p.amount) }));
  const paid = pays.reduce((a, p) => a + p.amount, 0);
  if (!customerId && paid < total) throw fail("Full payment is required unless the sale is on a customer's account.", 422, { payments: `Total due is ${money(total)}.` });
  const over = Math.max(paid - total, 0);
  if (over > pays.filter((p) => p.method === "cash").reduce((a, p) => a + p.amount, 0)) throw fail("Only cash payments can exceed the total (to give change).", 422);
  const no = `R-${String(st.sales.length + 1).padStart(6, "0")}`;
  for (const i of items) move(st, st.products.find((p) => p.id === i.productId)!, -i.qty, "sale", no);
  let left = over;
  const recorded: Sale["payments"] = [];
  for (const p of pays) {
    let a = p.amount;
    if (p.method === "cash" && left > 0) { const cut = Math.min(left, a); a -= cut; left -= cut; }
    if (a > 0) recorded.push({ method: p.method, direction: "in", amount: a });
  }
  const sale: Sale = { id: st.seq++, no, status: "completed", customerId, cashierId: u.id, subtotal: sub, discount: disc, tax, total, paid: recorded.reduce((a, p) => a + p.amount, 0), refunded: 0, createdAt: new Date().toISOString(), items, payments: recorded };
  st.sales.push(sale);
  notifyHolders(st, "report.read", "sale", `Sale ${no}`, `Total ${money(total)} ${st.business.currency}`, u.id);
  note(st, u.id, "sale.create", "sale", sale.id); save();
  return { success: true, data: { ...saleJson(sale, true), changeDue: money(over) } };
});
route("GET", "/sales", ({ q }) => {
  need("sale.read");
  const t = (q.get("q") ?? "").toLowerCase();
  return page([...load().sales].reverse().filter((s) => (!q.get("status") || s.status === q.get("status")) && (!t || s.no.toLowerCase().includes(t))), q, (s) => saleJson(s));
});
route("GET", "/sales/:id", ({ m }) => { need("sale.read"); return { success: true, data: saleJson(find(load().sales, m[1], "Sale"), true) }; });
route("GET", "/sales/:id/receipt", ({ m }) => {
  need("sale.read");
  const st = load(); const s = find(st.sales, m[1], "Sale");
  return { success: true, data: { ...saleJson(s, true), businessName: st.business.name, currency: st.business.currency, customerName: st.customers.find((c) => c.id === s.customerId)?.name ?? null, payments: s.payments.map((p) => ({ method: p.method, direction: p.direction, amount: money(p.amount) })), notice: "Card and bank payments are recorded by staff; ShopPilot does not process payments." } };
});
route("POST", "/sales/:id/refund", ({ m, body }) => {
  const u = need("sale.refund");
  const st = load(); const s = find(st.sales, m[1], "Sale");
  if (s.status === "refunded" || s.status === "void") throw fail("This sale cannot be refunded.", 409);
  if (S(body.reason).trim().length < 3) throw fail("Please correct the highlighted fields.", 422, { reason: "A reason is required." });
  let amount = 0;
  for (const l of (body.items as { sale_item_id: number; quantity: string }[]) ?? []) {
    const i = s.items.find((x) => x.id === Number(l.sale_item_id));
    if (!i) throw fail("That item is not on this sale.", 404);
    const q = milli(l.quantity);
    if (!(q > 0) || q > i.qty - i.returned) throw fail(`Cannot return more than was sold of ${i.name}.`, 422);
    const before = i.returned, after = i.returned + q;
    amount += divRound(i.lineTotal * after, i.qty) - divRound(i.lineTotal * before, i.qty);
    i.returned = after;
    move(st, st.products.find((p) => p.id === i.productId)!, q, "return", `Refund: ${S(body.reason)}`);
  }
  s.refunded += amount;
  s.status = s.items.every((i) => i.returned === i.qty) ? "refunded" : "partially_refunded";
  if (amount > 0) s.payments.push({ method: S(body.method), direction: "out", amount });
  notifyHolders(st, "report.read", "sale", `Refund on ${s.no}`, `${money(amount)} refunded. Reason: ${S(body.reason)}`, u.id);
  note(st, u.id, "sale.refund", "sale", s.id); save();
  return { success: true, data: saleJson(s, true) };
});

const partyRoutes = (base: string, list: "customers" | "suppliers", perm: string, noun: string) => {
  route("GET", base, ({ q }) => {
    need(`${perm}.read`);
    const t = (q.get("q") ?? "").toLowerCase();
    return page(load()[list].filter((c) => (!t || c.name.toLowerCase().includes(t) || (c.phone ?? "").includes(t)) && (!q.get("active") || c.isActive === (q.get("active") === "true"))).sort((a, b) => a.name.localeCompare(b.name)), q, personJson);
  });
  const read = (body: Record<string, unknown>): Person => {
    const name = S(body.name).trim();
    if (name.length < 2) throw fail("Please correct the highlighted fields.", 422, { name: "At least 2 characters." });
    return { id: 0, name, phone: body.phone ? S(body.phone) : null, email: body.email ? S(body.email) : null, address: body.address ? S(body.address) : null, isActive: body.is_active !== false, ...(list === "suppliers" ? { contactPerson: body.contact_person ? S(body.contact_person) : null } : {}) };
  };
  route("POST", base, ({ body }) => { need(`${perm}.write`); const st = load(); const c = { ...read(body), id: st.seq++ }; st[list].push(c); note(st, me().id, `${noun.toLowerCase()}.create`, noun.toLowerCase(), c.id); save(); return { success: true, data: personJson(c) }; });
  route("PUT", `${base}/:id`, ({ m, body }) => { need(`${perm}.write`); const st = load(); const c = find(st[list], m[1], noun); Object.assign(c, { ...read(body), id: c.id }); save(); return { success: true, data: personJson(c) }; });
};
partyRoutes("/customers", "customers", "customer", "Customer");
partyRoutes("/suppliers", "suppliers", "supplier", "Supplier");

route("GET", "/purchases", ({ q }) => { need("purchase.read"); return page([...load().purchases].reverse().filter((p) => !q.get("status") || p.status === q.get("status")), q, (p) => purchaseJson(p)); });
route("GET", "/purchases/:id", ({ m }) => { need("purchase.read"); return { success: true, data: purchaseJson(find(load().purchases, m[1], "Purchase"), true) }; });
route("POST", "/purchases", ({ body }) => {
  const u = need("purchase.write");
  const st = load();
  find(st.suppliers, S(body.supplier_id), "Supplier");
  const items: PurchaseItem[] = (body.items as { product_id: number; quantity: string; unit_cost: string }[]).map((l) => {
    find(st.products, S(l.product_id), "Product");
    const q = milli(l.quantity), c = cents(l.unit_cost);
    if (!(q > 0) || !(c >= 0)) throw fail("Please correct the highlighted fields.", 422);
    return { id: st.seq++, productId: Number(l.product_id), qty: q, unitCost: c, lineTotal: divRound(c * q, 1000) };
  });
  const p: Purchase = { id: st.seq++, number: `PO-${String(st.purchases.length + 1).padStart(6, "0")}`, supplierId: Number(body.supplier_id), status: S(body.status) === "ordered" ? "ordered" : "draft", invoiceRef: body.invoice_ref ? S(body.invoice_ref) : null, total: items.reduce((a, i) => a + i.lineTotal, 0), paid: 0, createdAt: new Date().toISOString(), receivedAt: null, items };
  st.purchases.push(p); note(st, u.id, "purchase.create", "purchase", p.id); save();
  return { success: true, data: purchaseJson(p, true) };
});
route("POST", "/purchases/:id/receive", ({ m }) => {
  const u = need("purchase.receive");
  const st = load(); const p = find(st.purchases, m[1], "Purchase");
  if (p.status !== "draft" && p.status !== "ordered") throw fail(`A ${p.status} purchase cannot be received.`, 409);
  for (const i of p.items) { const pr = st.products.find((x) => x.id === i.productId)!; move(st, pr, i.qty, "purchase", p.number); pr.purchase = i.unitCost; }
  p.status = "received"; p.receivedAt = new Date().toISOString();
  notifyHolders(st, "report.read", "purchase", `Stock received: ${p.number}`, `Total ${money(p.total)}`, u.id); save();
  return { success: true, data: purchaseJson(p, true) };
});
route("POST", "/purchases/:id/cancel", ({ m }) => {
  need("purchase.write");
  const p = find(load().purchases, m[1], "Purchase");
  if (p.status !== "draft" && p.status !== "ordered") throw fail("Only draft or ordered purchases can be cancelled.", 409);
  p.status = "cancelled"; save();
  return { success: true, data: purchaseJson(p) };
});
route("POST", "/purchases/:id/payments", ({ m, body }) => {
  need("purchase.write");
  const p = find(load().purchases, m[1], "Purchase"); const a = cents(S(body.amount));
  if (p.status === "cancelled") throw fail("This purchase was cancelled.", 409);
  if (!(a > 0) || a > p.total - p.paid) throw fail("That is more than is owed on this purchase.", 422, { amount: `Owed: ${money(p.total - p.paid)}` });
  p.paid += a; save();
  return { success: true, data: purchaseJson(p) };
});

const expenseJson = (e: State["expenses"][number]) => ({ id: e.id, category: e.category, description: e.description, amount: money(e.amount), expenseDate: e.expenseDate, createdBy: 1 });
route("GET", "/expenses", ({ q }) => {
  need("expense.read");
  const rows = [...load().expenses].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.id - a.id).filter((e) => (!q.get("from") || e.expenseDate >= q.get("from")!) && (!q.get("to") || e.expenseDate <= q.get("to")!));
  return page(rows, q, expenseJson);
});
const readExpense = (b: Record<string, unknown>) => {
  const a = cents(S(b.amount)), f: Record<string, string> = {};
  if (!(a > 0)) f.amount = "Must be more than zero.";
  if (S(b.category).trim().length < 2) f.category = "Required.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(S(b.expense_date))) f.expense_date = "Enter a date.";
  if (Object.keys(f).length) throw fail("Please correct the highlighted fields.", 422, f);
  return { category: S(b.category).trim(), description: b.description ? S(b.description) : null, amount: a, expenseDate: S(b.expense_date) };
};
route("POST", "/expenses", ({ body }) => { need("expense.write"); const st = load(); const e = { id: st.seq++, ...readExpense(body) }; st.expenses.push(e); save(); return { success: true, data: expenseJson(e) }; });
route("PUT", "/expenses/:id", ({ m, body }) => { need("expense.write"); const e = find(load().expenses, m[1], "Expense"); Object.assign(e, readExpense(body)); save(); return { success: true, data: expenseJson(e) }; });

const fmtSummary = (s: ReturnType<typeof summary>) => ({ revenue: money(s.revenue), costOfGoodsSold: money(s.cogs), grossProfit: money(s.revenue - s.cogs), expenses: money(s.expenses), netProfit: money(s.revenue - s.cogs - s.expenses), taxCollected: money(s.tax), discountsGiven: money(s.disc), salesCount: s.count, expensesByCategory: Object.fromEntries(Object.entries(s.byCat).sort().map(([k, v]) => [k, money(v)])) });
route("GET", "/reports/summary", ({ q }) => {
  need("report.read");
  const st = load(); const s = summary(st, q.get("from"), q.get("to"));
  return { success: true, data: { ...fmtSummary(s), outstandingFromCustomers: money(st.sales.reduce((a, x) => a + (x.total - x.paid), 0)), days: s.days.map((d) => ({ date: d.date, revenue: money(d.revenue), grossProfit: money(d.gp), expenses: money(d.exp) })) }, definitions: "Revenue       net sales excluding tax, after discounts and refunds\nCOGS          cost price at the time of sale x quantity actually kept\nGross profit  Revenue - COGS\nExpenses      recorded operating expenses (rent, wages, utilities ...)\nNet profit    Gross profit - Expenses\nTax collected is reported separately; it is not revenue." };
});
route("GET", "/dashboard", () => {
  const u = need("report.read");
  const st = load();
  const today = new Date().toISOString().slice(0, 10), ms = today.slice(0, 8) + "01", d14 = iso(13).slice(0, 10);
  const t = summary(st, today, today), mth = summary(st, ms, today), ser = summary(st, d14, today);
  const ps = st.products.filter((p) => !p.archived);
  return { success: true, data: {
    totalProducts: ps.length, stockValue: money(ps.reduce((a, p) => a + (p.stock > 0 ? divRound(p.purchase * p.stock, 1000) : 0), 0)), lowStockCount: ps.filter((p) => p.reorder > 0 && p.stock <= p.reorder).length,
    todaySales: { count: t.count, revenue: money(t.revenue) }, monthRevenue: money(mth.revenue), monthGrossProfit: money(mth.revenue - mth.cogs), monthExpenses: money(mth.expenses), monthNetProfit: money(mth.revenue - mth.cogs - mth.expenses),
    expensesByCategory: fmtSummary(mth).expensesByCategory, totalCustomers: st.customers.filter((c) => c.isActive).length, totalSuppliers: st.suppliers.filter((c) => c.isActive).length,
    recentSales: [...st.sales].reverse().slice(0, 8).map((s) => saleJson(s)), unreadNotifications: st.notifications.filter((n) => n.userId === u.id && !n.isRead).length,
    salesChart: ser.days.filter((d) => d.revenue > 0).map((d) => ({ date: d.date, revenue: money(d.revenue) })) } };
});

route("GET", "/notifications", ({ q }) => {
  const u = need("notification.read");
  return page([...load().notifications].reverse().filter((n) => n.userId === u.id && (q.get("unread") !== "true" || !n.isRead)), q, (n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, isRead: n.isRead, createdAt: n.createdAt }));
});
route("POST", "/notifications/read-all", () => { const u = need("notification.read"); load().notifications.forEach((n) => { if (n.userId === u.id) n.isRead = true; }); save(); return { success: true }; });
route("POST", "/notifications/:id/read", ({ m }) => {
  const u = need("notification.read");
  const n = load().notifications.find((x) => x.id === Number(m[1]) && x.userId === u.id);
  if (!n) throw fail("Notification not found.", 404);
  n.isRead = true; save();
  return { success: true, data: n };
});
route("POST", "/announcements", ({ body }) => {
  const u = need("announcement.write");
  const st = load();
  if (S(body.title).trim().length < 3) throw fail("Please correct the highlighted fields.", 422, { title: "At least 3 characters." });
  st.users.forEach((x) => st.notifications.push({ id: st.seq++, userId: x.id, kind: "announcement", title: S(body.title), body: body.body ? S(body.body) : null, isRead: false, createdAt: new Date().toISOString() }));
  note(st, u.id, "announcement.send"); save();
  return { success: true, message: "Announcement sent." };
});

const empJson = (u: User) => ({ id: u.id, userId: u.id, email: u.email, fullName: u.fullName, role: u.role, isActive: u.isActive, lastLoginAt: u.lastLoginAt });
route("GET", "/employees", ({ q }) => { need("employee.read"); return page(load().users, q, empJson); });
route("POST", "/employees", ({ body }) => {
  need("employee.write");
  const st = load(); const email = S(body.email).toLowerCase();
  if (st.users.some((u) => u.email === email)) throw fail("That email already has a ShopPilot account.", 409, { email: "Already registered." });
  if (!PERMS[S(body.role)]) throw fail("Unknown role.", 422);
  const u: User = { id: st.seq++, email, fullName: S(body.full_name), role: S(body.role), isActive: true, lastLoginAt: null };
  st.users.push(u); save();
  return { success: true, data: empJson(u) };
});
route("PUT", "/employees/:id", ({ m, body }) => {
  const self = need("employee.write");
  const st = load(); const u = find(st.users, m[1], "Employee");
  const owners = st.users.filter((x) => x.role === "owner" && x.isActive).length;
  if (u.id === self.id && (body.is_active === false || S(body.role) !== u.role)) throw fail("You cannot change your own role or deactivate yourself.", 409);
  if (u.role === "owner" && u.isActive && (body.is_active === false || S(body.role) !== "owner") && owners <= 1) throw fail("A business must keep at least one active owner.", 409);
  u.role = S(body.role); u.isActive = body.is_active !== false; save();
  return { success: true, data: empJson(u) };
});
route("GET", "/audit-logs", ({ q }) => { need("audit.read"); return page([...load().audit].reverse(), q, (a) => a); });

export async function demoRequest(method: string, path: string, body?: unknown): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 90)); // feel like a network call, so loading states are visible
  const [p, qs] = path.split("?");
  const q = new URLSearchParams(qs ?? "");
  for (const [m, re, h] of routes) {
    const hit = m === method ? re.exec(p) : null;
    if (hit) return JSON.parse(JSON.stringify(h({ body: (body ?? {}) as Record<string, unknown>, q, m: hit })));
  }
  throw fail("Not found.", 404);
}
