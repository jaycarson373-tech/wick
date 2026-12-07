// Asks PumpPortal's local-transaction API to build the pump.fun create transaction for the connected wallet. Returns the
// unsigned transaction as base64; the wallet signs it in the browser. Nothing here holds or sees a private key.
import { createBody } from "../src/launch.js";

const b58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  const d = typeof req.body === "string" ? JSON.parse(req.body) : req.body ?? {};
  if (!b58.test(d.publicKey ?? "") || !b58.test(d.mint ?? "")) return res.status(400).json({ error: "Bad wallet or mint address." });
  if (typeof d.uri !== "string" || !/^https:\/\/\S+$/.test(d.uri) || d.uri.length > 200) return res.status(400).json({ error: "Bad metadata URI." });
  const amount = Number(d.amount), slippage = Number(d.slippage ?? 10), priorityFee = Number(d.priorityFee ?? 0.0005);
  if (!(amount >= 0 && amount <= 85) || !(slippage > 0 && slippage <= 50) || !(priorityFee >= 0 && priorityFee <= 0.01)) return res.status(400).json({ error: "Bad amount, slippage or priority fee." });
  try {
    const r = await fetch("https://pumpportal.fun/api/trade-local", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20_000),
      body: JSON.stringify(createBody({ publicKey: d.publicKey, mint: d.mint, name: String(d.name).slice(0, 32), symbol: String(d.symbol).slice(0, 10), uri: d.uri, amount, slippage, priorityFee })),
    });
    if (!r.ok) return res.status(502).json({ error: `PumpPortal couldn't build the transaction (${r.status}): ${(await r.text()).slice(0, 160)}` });
    res.status(200).json({ tx: Buffer.from(await r.arrayBuffer()).toString("base64") });
  } catch (e: any) {
    res.status(502).json({ error: String(e?.message || "PumpPortal unreachable.").slice(0, 200) });
  }
}
