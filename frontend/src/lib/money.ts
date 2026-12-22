// Exact money maths on integer cents (BigInt). No floating point anywhere.
// The server always recomputes and is the source of truth; this only previews the POS total.

export const toCents = (s: string): bigint => {
  const m = /^(-?)(\d+)(?:\.(\d{0,2}))?\d*$/.exec(s.trim());
  if (!m) return 0n;
  const v = BigInt(m[2]) * 100n + BigInt((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? -v : v;
};

export const fromCents = (c: bigint): string => {
  const neg = c < 0n; const a = neg ? -c : c;
  return `${neg ? "-" : ""}${a / 100n}.${String(a % 100n).padStart(2, "0")}`;
};

/** Parse a decimal string into integer units at the given scale (e.g. 3 for quantities). */
export const toScaled = (s: string, scale: number): bigint => {
  const m = /^(\d+)(?:\.(\d*))?$/.exec(s.trim());
  if (!m) return 0n;
  return BigInt(m[1] + (m[2] ?? "").padEnd(scale, "0").slice(0, scale));
};

const divRound = (n: bigint, d: bigint) => (n * 2n + d) / (d * 2n); // half up for non-negative n

/** price (cents) x quantity (up to 3 decimals), rounded half up to cents. */
export const lineGross = (priceCents: bigint, qty: string): bigint => divRound(priceCents * toScaled(qty, 3), 1000n);

/** tax on a net amount for a percentage with up to 2 decimals. */
export const taxOn = (netCents: bigint, ratePercent: string): bigint => divRound(netCents * toScaled(ratePercent, 2), 10000n);
