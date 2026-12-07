import { describe, expect, it } from "vitest";
import { validate, devBuy, createBody, TOKEN } from "../src/launch";

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("launch", () => {
  it("accepts the default token", () => {
    const d = validate({ ...TOKEN, image: png, twitter: "", telegram: "", website: "https://wick.example" });
    expect(d.symbol).toBe("WICK");
    expect(d.image.ext).toBe("png");
  });
  it("rejects bad input", () => {
    expect(() => validate({ name: "", symbol: "X", image: png })).toThrow(/Name/);
    expect(() => validate({ name: "A".repeat(33), symbol: "X", image: png })).toThrow(/32/);
    expect(() => validate({ name: "Wick", symbol: "TOO-LONG-TICKER", image: png })).toThrow(/Ticker/);
    expect(() => validate({ name: "Wick", symbol: "WICK", image: png, website: "http://x.com" })).toThrow(/https/);
    expect(() => validate({ name: "Wick", symbol: "WICK", image: "data:text/html;base64,AAAA" })).toThrow(/image/);
  });
  it("bounds the dev buy", () => {
    expect(devBuy("0.5")).toBe(0.5);
    expect(() => devBuy("-1")).toThrow();
    expect(() => devBuy("100")).toThrow();
    expect(() => devBuy("abc")).toThrow();
  });
  it("builds the PumpPortal create body for the pump pool", () => {
    const b = createBody({ publicKey: "P", mint: "M", name: "Wick", symbol: "WICK", uri: "https://u", amount: 0.5, slippage: 10, priorityFee: 0.0005 });
    expect(b).toMatchObject({ action: "create", pool: "pump", denominatedInSol: "true", tokenMetadata: { name: "Wick", symbol: "WICK", uri: "https://u" } });
  });
});
