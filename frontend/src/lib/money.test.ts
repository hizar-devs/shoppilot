import { describe, expect, it } from "vitest";
import { fromCents, lineGross, taxOn, toCents } from "./money";

describe("exact money maths", () => {
  it("parses and formats cents without float error", () => {
    expect(toCents("0.10") + toCents("0.20")).toBe(30n);
    expect(fromCents(toCents("1234.5"))).toBe("1234.50");
    expect(fromCents(-5n)).toBe("-0.05");
  });
  it("multiplies price by fractional quantity, half up", () => {
    expect(fromCents(lineGross(toCents("9.99"), "3"))).toBe("29.97");
    expect(fromCents(lineGross(toCents("2.00"), "0.250"))).toBe("0.50");
    expect(fromCents(lineGross(toCents("0.01"), "0.5"))).toBe("0.01");
  });
  it("matches the server's tax example (17.5% of 29.97 = 5.24)", () => {
    expect(fromCents(taxOn(toCents("29.97"), "17.5"))).toBe("5.24");
  });
  it("ignores garbage input safely", () => {
    expect(toCents("abc")).toBe(0n);
  });
});
