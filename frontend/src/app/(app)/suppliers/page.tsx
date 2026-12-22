"use client";

import { Resource } from "@/components/Resource";
import { Badge } from "@/components/ui/kit";

interface Supplier { id: number; name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null; isActive: boolean }

export default function Suppliers() {
  return (
    <Resource<Supplier> title="Suppliers" noun="supplier" endpoint="/suppliers" searchable writePermission="supplier.write"
      subtitle="Who you buy stock from."
      columns={[
        { header: "Name", cell: (s) => <span className="font-medium">{s.name}</span> },
        { header: "Contact", cell: (s) => s.contactPerson ?? "-" }, { header: "Phone", cell: (s) => s.phone ?? "-" },
        { header: "Status", cell: (s) => <Badge tone={s.isActive ? "green" : "slate"}>{s.isActive ? "Active" : "Inactive"}</Badge> }]}
      fields={[{ name: "name", label: "Supplier name", required: true }, { name: "contact_person", label: "Contact person" }, { name: "phone", label: "Phone" },
        { name: "email", label: "Email", type: "email" }, { name: "address", label: "Address" }, { name: "is_active", label: "Active", type: "checkbox" }]}
      toForm={(s) => ({ name: s.name, contact_person: s.contactPerson ?? "", phone: s.phone ?? "", email: s.email ?? "", address: s.address ?? "", is_active: s.isActive })} />
  );
}
