"use client";

import { Resource } from "@/components/Resource";
import { Badge } from "@/components/ui/kit";
import { fmtDate } from "@/lib/api";

interface Employee { id: number; email: string; fullName: string; role: string; isActive: boolean; lastLoginAt: string | null }
const ROLES = [{ value: "cashier", label: "Cashier" }, { value: "inventory_manager", label: "Inventory Manager" }, { value: "manager", label: "Business Manager" }, { value: "owner", label: "Business Owner" }];

export default function Employees() {
  return (
    <Resource<Employee> title="Employees" noun="employee" endpoint="/employees" writePermission="employee.write"
      subtitle="Each role has fixed permissions that the server enforces. Only owners can add or change employees."
      columns={[
        { header: "Name", cell: (e) => <span className="font-medium">{e.fullName}</span> }, { header: "Email", cell: (e) => e.email },
        { header: "Role", cell: (e) => <span className="capitalize">{e.role.replace("_", " ")}</span> },
        { header: "Last sign-in", cell: (e) => (e.lastLoginAt ? fmtDate(e.lastLoginAt) : "Never") },
        { header: "Status", cell: (e) => <Badge tone={e.isActive ? "green" : "red"}>{e.isActive ? "Active" : "Deactivated"}</Badge> }]}
      fields={[
        { name: "full_name", label: "Full name", required: true, createOnly: true }, { name: "email", label: "Email", type: "email", required: true, createOnly: true },
        { name: "password", label: "Temporary password", type: "password", required: true, createOnly: true, hint: "Share it securely; they can change it from Account." },
        { name: "role", label: "Role", type: "select", options: ROLES }, { name: "is_active", label: "Account active", type: "checkbox", updateOnly: true }]}
      toForm={(e) => ({ role: e.role, is_active: e.isActive })} />
  );
}
