// Solana wallets through the Wallet Standard (Phantom, Solflare, Backpack, ...).
import { getWallets } from "@wallet-standard/app";
import { getTransactionDecoder, getTransactionEncoder } from "@solana/kit";
import bs58 from "bs58";

export type Wallet = { name: string; icon: string; accounts: readonly any[]; features: Record<string, any> };

export function wallets() {
  return getWallets().get().filter((w) => w.features["standard:connect"] && w.features["solana:signTransaction"]) as unknown as Wallet[];
}
export function watchWallets(fn: () => void) {
  const a = getWallets().on("register", fn), b = getWallets().on("unregister", fn);
  return () => { a(); b(); };
}
export async function connect(w: Wallet, chain: string) {
  const { accounts } = await w.features["standard:connect"].connect();
  const a = accounts.find((v: any) => v.chains.includes(chain));
  if (!a) throw Error("Choose a wallet account on Solana mainnet.");
  return a;
}
export async function disconnect(w: Wallet) {
  await w.features["standard:disconnect"]?.disconnect?.();
}

/** A fresh mint key that never leaves the browser (non-extractable WebCrypto Ed25519). */
export async function newSigner() {
  const key = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
  return { key, address: bs58.encode(new Uint8Array(await crypto.subtle.exportKey("raw", key.publicKey))) };
}
export type Signer = Awaited<ReturnType<typeof newSigner>>;

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Wallet signs first, then the mint key signs the same bytes. Refuses if the wallet changed the transaction. */
export async function sign(w: Wallet, account: any, chain: string, wire: Uint8Array, extra?: Signer | Signer[]) {
  const signers = extra ? (Array.isArray(extra) ? extra : [extra]) : [];
  const tx = getTransactionDecoder().decode(wire);
  if (!Object.keys(tx.signatures).includes(account.address)) throw Error("Your wallet isn't a signer of this transaction.");
  for (const k of signers) if (!(k.address in tx.signatures)) throw Error("Unexpected signer.");
  const versioned = wire[1 + 64 * Object.keys(tx.signatures).length] >= 0x80;
  const supported = w.features["solana:signTransaction"].supportedTransactionVersions ?? ["legacy"];
  if (!supported.includes(versioned ? 0 : "legacy")) throw Error("This wallet can't sign this kind of transaction. Try Phantom, Solflare or Backpack.");
  const [result] = await w.features["solana:signTransaction"].signTransaction({ account, chain, transaction: new Uint8Array(getTransactionEncoder().encode(tx)) });
  let signed = getTransactionDecoder().decode(result.signedTransaction);
  if (!same(new Uint8Array(signed.messageBytes), new Uint8Array(tx.messageBytes))) throw Error("Your wallet changed the transaction. Nothing was sent.");
  for (const k of signers) {
    const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", k.key.privateKey, new Uint8Array(signed.messageBytes)));
    signed = { ...signed, signatures: { ...signed.signatures, [k.address]: sig } } as typeof signed;
  }
  for (const [addr, sig] of Object.entries(signed.signatures)) {
    if (!sig) throw Error("A signature is missing.");
    const pub = await crypto.subtle.importKey("raw", new Uint8Array(bs58.decode(addr)), { name: "Ed25519" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("Ed25519", pub, new Uint8Array(sig), new Uint8Array(signed.messageBytes)))) throw Error("A signature didn't verify.");
  }
  const sigs = signed.signatures as Record<string, Uint8Array>;
  return { wire: new Uint8Array(getTransactionEncoder().encode(signed)), signature: bs58.encode(sigs[account.address]) };
}

/** Signs a plain-text message (Wallet Standard solana:signMessage). Returns the signature in base58. */
export async function signText(w: Wallet, account: any, text: string) {
  const f = w.features["solana:signMessage"];
  if (!f) throw Error("This wallet can't sign messages. Try Phantom, Solflare or Backpack.");
  const [r] = await f.signMessage({ account, message: new TextEncoder().encode(text) });
  return bs58.encode(r.signature);
}
