"use client";

import { useState } from "react";
import { fmtDate, type Page } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { Card, DataTable, Empty, ErrorBox, Loading, PageHeader, Pagination } from "@/components/ui/kit";

interface Entry { id: number; actorUserId: number | null; action: string; entityType: string | null; entityId: string | null; createdAt: string }

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useApi<Page<Entry>>(`/audit-logs?page=${page}`);
  return (
    <>
      <PageHeader title="Audit log" subtitle="Who did what, and when. Entries cannot be edited." />
      <Card className="overflow-hidden [&>div]:p-0">
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : data && (<>
          <DataTable rows={data.data} empty={<Empty title="Nothing recorded yet" />}
            columns={[{ header: "When", cell: (e) => fmtDate(e.createdAt) }, { header: "Action", cell: (e) => <code className="text-xs">{e.action}</code> },
              { header: "Record", cell: (e) => (e.entityType ? `${e.entityType} #${e.entityId ?? ""}` : "-") }, { header: "User #", cell: (e) => e.actorUserId ?? "-" }]} />
          {data.meta.total > 0 && <Pagination page={data.meta.page} pages={data.meta.pages} total={data.meta.total} onPage={setPage} />}</>)}
      </Card>
    </>
  );
}
