// Launching the token on pump.fun. The connected wallet is the creator and the only key that pays: the server only
// relays the metadata upload and asks PumpPortal to build the create transaction, which the wallet then reviews and
// signs. The mint key is generated in the browser (non-extractable) and signs the same bytes.

export const TOKEN = {
  name: "Wick",
  symbol: "WICK",
  description: "Wick is a memecoin perps terminal: live order books, funding and candles for every meme perp, with leverage, TP/SL and liquidation math that matches the real thing. Trade it on paper free, climb the board, and hold $WICK for what comes next.",
};

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const MAX_IMAGE = 4 * 1024 * 1024;

export type LaunchInput = { name: string; symbol: string; description: string; twitter: string; telegram: string; website: string; image: string };

/** Checks what pump.fun accepts: a name up to 32 bytes, a ticker up to 10 characters, https links, one image. */
export function validate(d: Partial<LaunchInput> | null | undefined) {
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const name = s(d?.name, 100), symbol = s(d?.symbol, 40).replace(/^\$/, "").toUpperCase();
  if (!name || new TextEncoder().encode(name).length > 32) throw Error("Name is required (up to 32 bytes).");
  if (!/^[A-Z0-9]{1,10}$/.test(symbol)) throw Error("Ticker: 1 to 10 letters or digits.");
  const link = (v: string, label: string) => { if (v && !/^https:\/\/\S+$/.test(v)) throw Error(`${label} must start with https://`); return v; };
  const m = /^data:([a-z/]+);base64,([A-Za-z0-9+/=]+)$/.exec(s(d?.image, 6_000_000));
  if (!m || !TYPES[m[1]]) throw Error("Add a PNG, JPEG, WebP or GIF image.");
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length > MAX_IMAGE) throw Error("The image must be 4 MB or smaller.");
  return { name, symbol, description: s(d?.description, 1000), twitter: link(s(d?.twitter, 200), "X link"), telegram: link(s(d?.telegram, 200), "Telegram link"),
    website: link(s(d?.website, 200), "Website"), image: { type: m[1], ext: TYPES[m[1]], bytes } };
}

/** The dev buy has to be a sane SOL amount: 0 to 85 (the whole curve is ~85 SOL). */
export function devBuy(v: string) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 85) throw Error("Dev buy: 0 to 85 SOL.");
  return Math.round(n * 1e9) / 1e9;
}

export type CreateRequest = { publicKey: string; mint: string; name: string; symbol: string; uri: string; amount: number; slippage: number; priorityFee: number };
export function createBody(r: CreateRequest) {
  return { publicKey: r.publicKey, action: "create", tokenMetadata: { name: r.name, symbol: r.symbol, uri: r.uri }, mint: r.mint,
    denominatedInSol: "true", amount: r.amount, slippage: r.slippage, priorityFee: r.priorityFee, pool: "pump" };
}
