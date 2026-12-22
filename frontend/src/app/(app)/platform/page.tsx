"use client";

import { useState } from "react";
import { api, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/useApi";
import { Badge, Button, Card, ConfirmDialog, DataTable, Empty, ErrorBox, Loading, PageHeader, Pagination } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";

interface Biz { id: number; name: string; slug: string; isActive: boolean }

export default function Platform() {
  const { session } = useAuth(); const toast = useToast();
  const [page, setPage] = useState(1); const [target, setTarget] = useState<Biz | null>(null);
  const { data, loading, error, reload } = useApi<Page<Biz>>(session?.user.isPlatformAdmin ? `/admin/businesses?page=${page}` : null);
  if (!session?.user.isPlatformAdmin) return <Card><Empty title="Platform administrators only" /></Card>;
  async function toggle(b: Biz) {
    try { await api(`/admin/businesses/${b.id}/${b.isActive ? "deactivate" : "activate"}`, { method: "POST" }); toast(b.isActive ? "Business suspended." : "Business reactivated."); reload(); }
    catch (e) { toast((e as Error).message, "error"); } setTarget(null);
  }
  return (
    <>
      <PageHeader title="Platform administration" subtitle="Businesses on this ShopPilot installation. You can suspend access; you cannot read their data from here." />
      <Card className="overflow-hidden [&>div]:p-0">
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : data && (<>
          <DataTable rows={data.data} empty={<Empty title="No businesses yet" />} columns={[{ header: "Business", cell: (b) => <span className="font-medium">{b.name}</span> }, { header: "Slug", cell: (b) => b.slug },
            { header: "Status", cell: (b) => <Badge tone={b.isActive ? "green" : "red"}>{b.isActive ? "Active" : "Suspended"}</Badge> },
            { header: "", className: "text-right", cell: (b) => <Button variant="ghost" onClick={() => setTarget(b)}>{b.isActive ? "Suspend" : "Reactivate"}</Button> }]} />
          {data.meta.total > 0 && <Pagination page={data.meta.page} pages={data.meta.pages} total={data.meta.total} onPage={setPage} />}</>)}
      </Card>
      {target && <ConfirmDialog title={target.isActive ? "Suspend business?" : "Reactivate business?"} danger={target.isActive} confirmLabel={target.isActive ? "Suspend" : "Reactivate"}
        message={target.isActive ? `${target.name} and all its users will be locked out immediately.` : `${target.name} will regain access.`} onClose={() => setTarget(null)} onConfirm={() => toggle(target)} />}
    </>
  );
}
