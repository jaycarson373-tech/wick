// Stores the coin's logo and metadata JSON on Vercel Blob (public, content-addressed) and returns the metadata URI the
// pump.fun create instruction points at. Needs BLOB_READ_WRITE_TOKEN (a Vercel Blob store linked to the project).
import { createHash } from "node:crypto";
import { put } from "@vercel/blob";
import { validate } from "../src/launch.js";

const hash = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex").slice(0, 32);

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).json({ error: "Metadata storage isn't set up on this deployment." });
  try {
    const d = validate(typeof req.body === "string" ? JSON.parse(req.body) : req.body);
    const img = await put(`coins/${hash(d.image.bytes)}.${d.image.ext}`, Buffer.from(d.image.bytes), { access: "public", contentType: d.image.type, addRandomSuffix: false, allowOverwrite: true });
    const json = JSON.stringify({ name: d.name, symbol: d.symbol, description: d.description, image: img.url, showName: true, createdOn: "https://pump.fun",
      ...(d.twitter ? { twitter: d.twitter } : {}), ...(d.telegram ? { telegram: d.telegram } : {}), ...(d.website ? { website: d.website } : {}) });
    const meta = await put(`coins/${hash(json)}.json`, json, { access: "public", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
    if (meta.url.length > 200) throw Error("Metadata URL too long.");
    res.status(200).json({ uri: meta.url, name: d.name, symbol: d.symbol });
  } catch (e: any) {
    res.status(400).json({ error: String(e?.message || "Upload failed.").slice(0, 200) });
  }
}
