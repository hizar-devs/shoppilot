"use client";

import { Resource } from "@/components/Resource";
import { Badge } from "@/components/ui/kit";

interface Customer { id: number; name: string; phone: string | null; email: string | null; address: string | null; isActive: boolean }

export default function Customers() {
  return (
    <Resource<Customer> title="Customers" noun="customer" endpoint="/customers" searchable writePermission="customer.write"
      subtitle="People you sell to. Customers with an account can buy on credit."
      columns={[
        { header: "Name", cell: (c) => <span className="font-medium">{c.name}</span> },
        { header: "Phone", cell: (c) => c.phone ?? "-" }, { header: "Email", cell: (c) => c.email ?? "-" },
        { header: "Status", cell: (c) => <Badge tone={c.isActive ? "green" : "slate"}>{c.isActive ? "Active" : "Inactive"}</Badge> }]}
      fields={[{ name: "name", label: "Name", required: true }, { name: "phone", label: "Phone" }, { name: "email", label: "Email", type: "email" },
        { name: "address", label: "Address" }, { name: "is_active", label: "Active", type: "checkbox" }]}
      toForm={(c) => ({ name: c.name, phone: c.phone ?? "", email: c.email ?? "", address: c.address ?? "", is_active: c.isActive })} />
  );
}
