// Broadcasts a transaction the wallet already signed, through the configured RPC (SOLANA_RPC_URL, or the public one).
// Only accepts fully signed transactions; it can't sign or change anything.
const rpc = () => process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  const d = typeof req.body === "string" ? JSON.parse(req.body) : req.body ?? {};
  const tx = typeof d.tx === "string" ? d.tx : "";
  if (!/^[A-Za-z0-9+/=]{100,3000}$/.test(tx)) return res.status(400).json({ error: "Bad transaction." });
  const call = async (method: string, params: unknown[]) => {
    const r = await fetch(rpc(), { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20_000), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    return (await r.json()) as { result?: any; error?: { message: string } };
  };
  try {
    const sent = await call("sendTransaction", [tx, { encoding: "base64", skipPreflight: false, maxRetries: 5, preflightCommitment: "confirmed" }]);
    if (sent.error) return res.status(400).json({ error: sent.error.message.slice(0, 240) });
    res.status(200).json({ signature: sent.result });
  } catch (e: any) {
    res.status(502).json({ error: String(e?.message || "RPC unreachable.").slice(0, 200) });
  }
}
