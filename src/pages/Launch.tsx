// Launch the token on pump.fun from your own wallet. The form is prefilled with the token's name, ticker, story and
// logo; you review the transaction in your wallet before anything is sent.
import { useEffect, useState } from "react";
import { connect, newSigner, sign, wallets, watchWallets, type Wallet } from "../wallet";
import { TOKEN, devBuy, validate } from "../launch";

const CHAIN = "solana:mainnet";
const b64 = (u: Uint8Array) => { let s = ""; u.forEach((c) => (s += String.fromCharCode(c))); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || `${path} failed (${r.status})`);
  return j as T;
}

type Step = "idle" | "upload" | "build" | "sign" | "send" | "done";
const STEPS: [Step, string][] = [["upload", "Upload logo + metadata"], ["build", "Build the create transaction"], ["sign", "Approve in your wallet"], ["send", "Broadcast to Solana"]];

export function Launch() {
  const [list, setList] = useState<Wallet[]>(() => wallets());
  const [w, setW] = useState<{ wallet: Wallet; account: { address: string } } | null>(null);
  const [form, setForm] = useState({ name: TOKEN.name, symbol: TOKEN.symbol, description: TOKEN.description, twitter: "", telegram: "", website: typeof location !== "undefined" ? location.origin : "", image: "" });
  const [buy, setBuy] = useState("0.5");
  const [step, setStep] = useState<Step>("idle");
  const [err, setErr] = useState("");
  const [out, setOut] = useState<{ mint: string; signature: string } | null>(null);

  useEffect(() => watchWallets(() => setList(wallets())), []);
  useEffect(() => {
    fetch("/wick-logo.png").then((r) => r.blob()).then((b) => new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(b); }))
      .then((image) => setForm((f) => (f.image ? f : { ...f, image }))).catch(() => {});
  }, []);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const pickImage = (file: File | undefined) => {
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => setForm((f) => ({ ...f, image: String(fr.result) }));
    fr.readAsDataURL(file);
  };

  const launch = async () => {
    setErr("");
    try {
      if (!w) throw Error("Connect a wallet first.");
      const d = validate(form);
      const amount = devBuy(buy);
      if (!confirm(`Launch $${d.symbol} on pump.fun?\n\nYour wallet ${w.account.address.slice(0, 4)}…${w.account.address.slice(-4)} pays the network fee${amount ? ` and a ${amount} SOL dev buy` : ""}. You'll see the exact transaction in your wallet before it's sent.`)) return;
      setStep("upload");
      const meta = await post<{ uri: string; name: string; symbol: string }>("/api/metadata", form);
      setStep("build");
      const mint = await newSigner();
      const { tx } = await post<{ tx: string }>("/api/create", { publicKey: w.account.address, mint: mint.address, name: meta.name, symbol: meta.symbol, uri: meta.uri, amount, slippage: 10, priorityFee: 0.0005 });
      setStep("sign");
      const signed = await sign(w.wallet, w.account, CHAIN, unb64(tx), mint);
      setStep("send");
      const { signature } = await post<{ signature: string }>("/api/send", { tx: b64(signed.wire) });
      setOut({ mint: mint.address, signature });
      setStep("done");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setStep("idle");
    }
  };

  const running = step !== "idle" && step !== "done";
  return (
    <div className="page narrow launch">
      <header className="page-head">
        <span className="eyebrow">Token launch</span>
        <h1>Launch ${form.symbol || "WICK"} on pump.fun</h1>
        <p className="muted">Your wallet creates the coin and is its creator on pump.fun, so creator fees go to you. Nothing is signed or sent until you approve it in your wallet.</p>
      </header>

      {out ? (
        <div className="panel done-card">
          <h2>${form.symbol} is live 🔥</h2>
          <div className="kv"><span>Mint</span><b className="mono">{out.mint}</b></div>
          <div className="btn-row">
            <a className="btn primary" href={`https://pump.fun/coin/${out.mint}`} target="_blank" rel="noreferrer">Open on pump.fun ↗</a>
            <a className="btn" href={`https://solscan.io/tx/${out.signature}`} target="_blank" rel="noreferrer">Transaction ↗</a>
          </div>
          <p className="muted small">Next: set <code>VITE_WICK_MINT={out.mint}</code> in the Vercel project and redeploy, and the site's token page and header ticker switch on.</p>
        </div>
      ) : (
        <div className="launch-grid">
          <div className="panel form">
            <div className="row2">
              <label className="field"><span>Name</span><input value={form.name} onChange={set("name")} maxLength={32} /></label>
              <label className="field"><span>Ticker</span><input value={form.symbol} onChange={(e) => setForm((f) => ({ ...f, symbol: e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10) }))} /></label>
            </div>
            <label className="field tall"><span>Description</span><textarea rows={4} value={form.description} onChange={set("description")} maxLength={1000} /></label>
            <div className="row2">
              <label className="field"><span>X</span><input placeholder="https://x.com/…" value={form.twitter} onChange={set("twitter")} /></label>
              <label className="field"><span>Telegram</span><input placeholder="https://t.me/…" value={form.telegram} onChange={set("telegram")} /></label>
            </div>
            <label className="field"><span>Website</span><input value={form.website} onChange={set("website")} /></label>
            <label className="field"><span>Dev buy (SOL)</span><input className="mono" inputMode="decimal" value={buy} onChange={(e) => setBuy(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
            <p className="muted small">The dev buy happens in the same transaction as the create, so nobody can buy before you. PumpPortal, which builds the transaction, charges 0.5% of the dev buy.</p>
          </div>
          <div className="panel preview">
            <label className="logo-drop">
              {form.image ? <img src={form.image} alt="Token logo" /> : <span>Add logo</span>}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => pickImage(e.target.files?.[0])} />
              <em>Change logo</em>
            </label>
            <h3>{form.name || "Name"} <span className="muted">${form.symbol || "TICKER"}</span></h3>
            <p className="muted small clamp">{form.description}</p>
            {!w ? (
              <div className="wallets">
                {list.length ? list.map((x) => (
                  <button key={x.name} className="btn wallet" onClick={async () => { try { setW({ wallet: x, account: await connect(x, CHAIN) }); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } }}>
                    <img src={x.icon} alt="" width={18} height={18} /> Connect {x.name}
                  </button>
                )) : <p className="muted small">No Solana wallet found. Install Phantom, Solflare or Backpack.</p>}
              </div>
            ) : (
              <>
                <div className="kv"><span>Creator wallet</span><b className="mono">{w.account.address.slice(0, 4)}…{w.account.address.slice(-4)}</b></div>
                <button className="btn primary big" disabled={running} onClick={launch}>{running ? "Launching…" : `Launch $${form.symbol || "WICK"}`}</button>
              </>
            )}
            {step !== "idle" && <ol className="steps">{STEPS.map(([k, t]) => {
              const i = STEPS.findIndex(([s]) => s === step), j = STEPS.findIndex(([s]) => s === k);
              return <li key={k} className={j < i || step === "done" ? "done" : j === i ? "now" : ""}>{t}</li>;
            })}</ol>}
            {err && <p className="err">{err}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
