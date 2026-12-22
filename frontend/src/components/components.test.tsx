import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BarChart } from "./BarChart";
import { Receipt, type ReceiptData } from "./Receipt";
import { DataTable, Empty, Modal, Pagination } from "./ui/kit";
import { fmtMoney } from "@/lib/api";

const receipt: ReceiptData = {
  id: 1, receiptNo: "R-000001", businessName: "Corner Shop", currency: "PKR", createdAt: "2026-01-05T10:00:00Z", customerName: null,
  subtotal: "1000.00", discountTotal: "0.00", taxTotal: "175.00", total: "1175.00", amountPaid: "1175.00", balanceDue: "0.00", status: "completed",
  items: [{ id: 1, name: "Rice 5kg", quantity: "2.000", unitPrice: "500.00", lineTotal: "1175.00" }],
  payments: [{ method: "card_manual", direction: "in", amount: "1175.00" }], notice: "Card and bank payments are recorded by staff; ShopPilot does not process payments.",
};

describe("components", () => {
  it("receipt shows totals and the honest payment notice", () => {
    render(<Receipt data={receipt} />);
    expect(screen.getByText("Corner Shop")).toBeInTheDocument();
    expect(screen.getByText(/TOTAL PKR/)).toBeInTheDocument();
    expect(screen.getAllByText("1,175.00").length).toBeGreaterThan(0);
    expect(screen.getByText(/does not process payments/)).toBeInTheDocument();
  });
  it("table renders rows, or the empty state when there are none", () => {
    const cols = [{ header: "Name", cell: (r: { id: number; n: string }) => r.n }];
    const { rerender } = render(<DataTable columns={cols} rows={[{ id: 1, n: "Alpha" }]} empty={<Empty title="Nothing" />} />);
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    rerender(<DataTable columns={cols} rows={[]} empty={<Empty title="Nothing here yet" />} />);
    expect(screen.getByText("Nothing here yet")).toBeInTheDocument();
  });
  it("modal closes on Escape and is announced as a dialog", () => {
    const close = vi.fn();
    render(<Modal title="Edit thing" onClose={close}>body</Modal>);
    expect(screen.getByRole("dialog", { name: "Edit thing" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(close).toHaveBeenCalled();
  });
  it("pagination disables edges", () => {
    render(<Pagination page={1} pages={3} total={45} onPage={() => undefined} />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });
  it("chart is labelled for screen readers", () => {
    render(<BarChart points={[{ label: "01-01", value: "10.00" }, { label: "01-02", value: "20.00" }]} />);
    expect(screen.getByRole("img", { name: /daily revenue/ })).toBeInTheDocument();
  });
  it("formats money from strings without floats", () => {
    expect(fmtMoney("1234567.5", "PKR")).toBe("PKR 1,234,567.50");
    expect(fmtMoney("-0.05")).toBe("-0.05");
  });
});
