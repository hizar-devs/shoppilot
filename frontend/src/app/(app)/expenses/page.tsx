"use client";

import { Resource } from "@/components/Resource";
import { fmtMoney } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Expense { id: number; category: string; description: string | null; amount: string; expenseDate: string }

export default function Expenses() {
  const { session } = useAuth();
  const cur = session?.business?.currency ?? "";
  return (
    <Resource<Expense> title="Expenses" noun="expense" endpoint="/expenses" writePermission="expense.write"
      subtitle="Operating costs such as rent, wages and utilities. They are subtracted from gross profit in Reports."
      columns={[
        { header: "Date", cell: (e) => e.expenseDate }, { header: "Category", cell: (e) => <span className="font-medium">{e.category}</span> },
        { header: "Description", cell: (e) => e.description ?? "-" },
        { header: "Amount", className: "text-right tabular-nums", cell: (e) => fmtMoney(e.amount, cur) }]}
      fields={[{ name: "category", label: "Category", required: true, hint: "For example rent, utilities, salaries" },
        { name: "amount", label: "Amount", type: "number", step: "0.01", required: true },
        { name: "expense_date", label: "Date", type: "date", required: true }, { name: "description", label: "Notes", type: "textarea" }]}
      toForm={(e) => ({ category: e.category, amount: e.amount, expense_date: e.expenseDate, description: e.description ?? "" })} />
  );
}
