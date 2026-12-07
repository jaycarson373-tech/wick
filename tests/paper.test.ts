import { describe, expect, it } from "vitest";
import { newAccount, execute, marketOrder, placeLimit, tick, liqPrice, equity, walk, FEES, load, setTpSl, mmrFor } from "../src/paper";
import type { Book } from "../src/hl";

const book: Book = { time: 0, bids: [{ px: 99, sz: 10, n: 1 }, { px: 98, sz: 10, n: 1 }], asks: [{ px: 101, sz: 10, n: 1 }, { px: 102, sz: 10, n: 1 }] };
const base = { coin: "WIF", maxLeverage: 10, reduceOnly: false };

describe("walk", () => {
  it("walks levels and reports slippage", () => {
    const w = walk(book, "buy", 15)!;
    expect(w.avg).toBeCloseTo((10 * 101 + 5 * 102) / 15);
    expect(w.worst).toBe(102);
    expect(w.slippage).toBeGreaterThan(0);
  });
  it("fills past the book at a pessimistic price", () => {
    const w = walk(book, "sell", 25)!;
    expect(w.avg).toBeLessThan((10 * 99 + 10 * 98 + 5 * 98) / 25);
  });
});

describe("execute", () => {
  it("opens a long, charges margin and fee", () => {
    const r = execute(newAccount(0), { ...base, dir: "buy", size: 10, px: 100, leverage: 5, fee: FEES.taker }, 1);
    if (!r.ok) throw Error(r.error);
    const p = r.account.positions.WIF;
    expect(p.side).toBe("long");
    expect(p.margin).toBeCloseTo(200);
    expect(r.account.cash).toBeCloseTo(10_000 - 200 - 1000 * FEES.taker);
  });
  it("closes with realised PnL and returns margin", () => {
    const a = execute(newAccount(0), { ...base, dir: "buy", size: 10, px: 100, leverage: 5, fee: 0 }, 1);
    if (!a.ok) throw Error();
    const b = execute(a.account, { ...base, dir: "sell", size: 10, px: 110, leverage: 5, fee: 0 }, 2);
    if (!b.ok) throw Error();
    expect(b.account.positions.WIF).toBeUndefined();
    expect(b.account.cash).toBeCloseTo(10_100);
    expect(b.fills[0].kind).toBe("close");
  });
  it("flips a position when the opposite order is bigger", () => {
    const a = execute(newAccount(0), { ...base, dir: "buy", size: 10, px: 100, leverage: 5, fee: 0 }, 1);
    if (!a.ok) throw Error();
    const b = execute(a.account, { ...base, dir: "sell", size: 15, px: 100, leverage: 5, fee: 0 }, 2);
    if (!b.ok) throw Error();
    expect(b.account.positions.WIF.side).toBe("short");
    expect(b.account.positions.WIF.size).toBeCloseTo(5);
  });
  it("reduce-only never opens or flips", () => {
    expect(execute(newAccount(0), { ...base, reduceOnly: true, dir: "buy", size: 1, px: 100, leverage: 5, fee: 0 }, 1).ok).toBe(false);
    const a = execute(newAccount(0), { ...base, dir: "buy", size: 10, px: 100, leverage: 5, fee: 0 }, 1);
    if (!a.ok) throw Error();
    const b = execute(a.account, { ...base, reduceOnly: true, dir: "sell", size: 50, px: 100, leverage: 5, fee: 0 }, 2);
    if (!b.ok) throw Error();
    expect(b.account.positions.WIF).toBeUndefined();
  });
  it("rejects over-leverage, dust and over-spend", () => {
    expect(execute(newAccount(0), { ...base, dir: "buy", size: 1, px: 100, leverage: 11, fee: 0 }, 1).ok).toBe(false);
    expect(execute(newAccount(0), { ...base, dir: "buy", size: 0.05, px: 100, leverage: 5, fee: 0 }, 1).ok).toBe(false);
    expect(execute(newAccount(0), { ...base, dir: "buy", size: 1000, px: 100, leverage: 5, fee: 0 }, 1).ok).toBe(false);
  });
  it("market order uses the book and refuses huge slippage", () => {
    const r = marketOrder(newAccount(0), { ...base, dir: "buy", size: 5, leverage: 5 }, book, 1);
    if (!r.ok) throw Error(r.error);
    expect(r.account.positions.WIF.entry).toBe(101);
    expect(marketOrder(newAccount(0), { ...base, dir: "buy", size: 50, leverage: 10 }, book, 1).ok).toBe(false);
  });
});

describe("risk", () => {
  it("liquidation price leaves exactly maintenance margin", () => {
    const a = execute(newAccount(0), { ...base, dir: "buy", size: 10, px: 100, leverage: 10, fee: 0 }, 1);
    if (!a.ok) throw Error();
    const p = a.account.positions.WIF, liq = liqPrice(p);
    expect(p.margin + p.size * (liq - p.entry)).toBeCloseTo(mmrFor(10) * p.size * liq);
    const s = execute(newAccount(0), { ...base, dir: "sell", size: 10, px: 100, leverage: 10, fee: 0 }, 1);
    if (!s.ok) throw Error();
    expect(liqPrice(s.account.positions.WIF)).toBeGreaterThan(100);
  });
  it("tick liquidates, loses the margin, keeps the rest", () => {
    const a = execute(newAccount(0), { ...base, dir: "buy", size: 10, px: 100, leverage: 10, fee: 0 }, 1);
    if (!a.ok) throw Error();
    const { account, events } = tick(a.account, { WIF: 80 }, {}, 2);
    expect(events[0].kind).toBe("liquidation");
    expect(account.positions.WIF).toBeUndefined();
    expect(equity(account, {})).toBeCloseTo(9_900);
  });
  it("funding comes out of isolated margin for longs when positive", () => {
    const a = execute(newAccount(0), { ...base, dir: "buy", size: 10, px: 100, leverage: 5, fee: 0 }, 0);
    if (!a.ok) throw Error();
    const { account } = tick({ ...a.account, lastTick: 0 }, { WIF: 100 }, { WIF: 0.001 }, 3600e3);
    expect(account.positions.WIF.margin).toBeCloseTo(200 - 1);
    expect(account.positions.WIF.funding).toBeCloseTo(1);
  });
  it("take-profit and stop-loss fire on the mark", () => {
    const a = execute(newAccount(0), { ...base, dir: "buy", size: 10, px: 100, leverage: 5, fee: 0 }, 0);
    if (!a.ok) throw Error();
    const withTp = setTpSl(a.account, "WIF", 110, 95);
    expect(tick(withTp, { WIF: 111 }, {}, 1).events[0].kind).toBe("take-profit");
    expect(tick(withTp, { WIF: 94 }, {}, 1).events[0].kind).toBe("stop-loss");
    expect(tick(withTp, { WIF: 100 }, {}, 1).events).toHaveLength(0);
  });
  it("limit orders rest until the mark crosses, then fill at maker fee", () => {
    const r = placeLimit(newAccount(0), { ...base, dir: "buy", px: 95, size: 10, leverage: 5 }, 0);
    if (!r.ok) throw Error();
    expect(tick(r.account, { WIF: 97 }, {}, 1).account.orders).toHaveLength(1);
    const f = tick(r.account, { WIF: 94 }, {}, 2);
    expect(f.account.orders).toHaveLength(0);
    expect(f.account.positions.WIF.entry).toBe(95);
    expect(f.events[0].fee).toBeCloseTo(950 * FEES.maker);
  });
});

it("load falls back to a fresh account on junk", () => {
  expect(load("nope").cash).toBe(10_000);
  expect(load(JSON.stringify({ v: 2 })).cash).toBe(10_000);
});
