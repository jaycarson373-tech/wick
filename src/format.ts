// Number formatting for a trading screen: prices keep enough significant digits for sub-cent memecoins, sizes follow
// the market's size decimals, dollar amounts compact past a million.
export function px(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  const d = a >= 10_000 ? 1 : a >= 1_000 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 5 : a >= 0.0001 ? 6 : 8;
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
/** Price with the significant digits Hyperliquid uses (5). */
export function px5(v: number) {
  if (!Number.isFinite(v)) return "–";
  if (Math.abs(v) >= 100_000) return v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const p = Number(v.toPrecision(5));
  return p.toLocaleString("en-US", { maximumFractionDigits: 8 });
}
export const usd = (v: number, d = 2) => (Number.isFinite(v) ? `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}` : "–");
export const signedUsd = (v: number) => (v >= 0 ? "+" : "") + usd(v);
export function compact(v: number) {
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return usd(v);
}
export const pct = (v: number, d = 2) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${(v * 100).toFixed(d)}%` : "–");
export const sz = (v: number, decimals: number) => (Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: decimals }) : "–");
export const floorTo = (v: number, decimals: number) => Math.floor(v * 10 ** decimals) / 10 ** decimals;
export function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
}
export const time = (t: number) => new Date(t).toLocaleTimeString("en-US", { hour12: false });
export const date = (t: number) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
export const cls = (v: number) => (v > 0 ? "up" : v < 0 ? "down" : "");
