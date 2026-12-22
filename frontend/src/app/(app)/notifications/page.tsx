"use client";

import { useState } from "react";
import { api, fmtDate, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Badge, Button, Card, Empty, ErrorBox, Field, inputClass, Loading, Modal, PageHeader, Pagination } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

interface N { id: number; kind: string; title: string; body: string | null; isRead: boolean; createdAt: string }

export default function Notifications() {
  const { can } = useAuth(); const toast = useToast();
  const [page, setPage] = useState(1); const [unread, setUnread] = useState(false); const [composing, setComposing] = useState(false);
  const { data, loading, error, reload } = useApi<Page<N>>(`/notifications?page=${page}${unread ? "&unread=true" : ""}`);
  async function read(id: number) { await api(`/notifications/${id}/read`, { method: "POST" }); reload(); }
  async function readAll() { await api("/notifications/read-all", { method: "POST" }); toast("All marked as read."); reload(); }
  return (
    <>
      <PageHeader title="Notifications" subtitle="Low stock, sales, purchases and announcements."
        actions={<>{can("announcement.write") && <Button variant="ghost" onClick={() => setComposing(true)}>Send announcement</Button>}<Button variant="ghost" onClick={readAll}>Mark all as read</Button></>} />
      <Card className="overflow-hidden [&>div]:p-0">
        <div className="border-b border-slate-100 p-4"><label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={unread} onChange={(e) => { setUnread(e.target.checked); setPage(1); }} />Unread only</label></div>
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : data && (data.data.length === 0 ? <Empty title={unread ? "You are all caught up" : "No notifications yet"} /> : (<>
          <ul className="divide-y divide-slate-100">{data.data.map((n) => (
            <li key={n.id} className={`flex items-start justify-between gap-3 px-4 py-3 ${n.isRead ? "" : "bg-indigo-50/40"}`}>
              <div><p className="flex items-center gap-2 text-sm font-medium">{n.title}<Badge tone={n.kind === "low_stock" ? "amber" : "slate"}>{n.kind.replace("_", " ")}</Badge></p>
                {n.body && <p className="text-sm text-slate-600">{n.body}</p>}<p className="text-xs text-slate-400">{fmtDate(n.createdAt)}</p></div>
              {!n.isRead && <Button variant="ghost" onClick={() => read(n.id)}>Mark read</Button>}</li>))}</ul>
          <Pagination page={data.meta.page} pages={data.meta.pages} total={data.meta.total} onPage={setPage} /></>))}
      </Card>
      {composing && <Announce onClose={() => setComposing(false)} onSent={() => { setComposing(false); toast("Announcement sent to your team."); reload(); }} />}
    </>
  );
}

function Announce({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const [title, setTitle] = useState(""); const [body, setBody] = useState(""); const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title="Send announcement" onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); try { await api("/announcements", { method: "POST", body: { title, body: body || null } }); onSent(); } catch (x) { setErr((x as Error).message); } }}>
        {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
        <Field label="Title">{(id) => <input id={id} className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required />}</Field>
        <Field label="Message">{(id) => <textarea id={id} rows={3} className={inputClass} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={title.length < 3}>Send to everyone</Button></div>
      </form>
    </Modal>
  );
}
