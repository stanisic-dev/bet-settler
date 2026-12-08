import { test } from "node:test";
import assert from "node:assert/strict";
import { settle, settleVoid, splitLine, multiplierFor, parseScore, marketLabel, SettleError, type Market, type Result, type Score } from "../src/index.js";

const R: Record<string, Result> = { W: "win", L: "loss", P: "push", HW: "half-win", HL: "half-loss", V: "void" };
const sc = (s: string): Score => parseScore(s);

/** One table row: market, score text, expected result code. Odds 2.0 unless given. */
type Row = [Market, string, keyof typeof R];

function table(name: string, rows: Row[]) {
  for (const [m, s, exp] of rows) {
    test(`${name}: ${marketLabel(m)} on ${s} → ${R[exp]}`, () => {
      const out = settle(m, sc(s), 2);
      assert.equal(out.result, R[exp], out.explain);
      assert.equal(out.payoutMultiplier, multiplierFor(R[exp] as Result, 2));
      assert.ok(out.explain.endsWith(`→ ${R[exp]}`), out.explain);
    });
  }
}

const x12 = (pick: "1" | "X" | "2", period?: "1H"): Market => (period ? { kind: "1x2", pick, period } : { kind: "1x2", pick });
table("1X2", [
  [x12("1"), "1-0", "W"], [x12("X"), "1-0", "L"], [x12("2"), "1-0", "L"],
  [x12("1"), "0-0", "L"], [x12("X"), "0-0", "W"], [x12("2"), "0-0", "L"],
  [x12("1"), "0-2", "L"], [x12("X"), "0-2", "L"], [x12("2"), "0-2", "W"],
  [x12("1"), "3-3", "L"], [x12("X"), "3-3", "W"], [x12("2"), "4-3", "L"],
  [x12("1", "1H"), "2-1 (0-0)", "L"], [x12("X", "1H"), "2-1 (0-0)", "W"], [x12("2", "1H"), "1-2 (0-1)", "W"],
]);

const dc = (pick: "1X" | "X2" | "12"): Market => ({ kind: "dc", pick });
table("double chance", [
  [dc("1X"), "2-0", "W"], [dc("1X"), "1-1", "W"], [dc("1X"), "0-1", "L"],
  [dc("X2"), "2-0", "L"], [dc("X2"), "1-1", "W"], [dc("X2"), "0-1", "W"],
  [dc("12"), "2-0", "W"], [dc("12"), "1-1", "L"], [dc("12"), "0-1", "W"],
  [{ kind: "dc", pick: "12", period: "1H" }, "1-1 (1-0)", "W"],
]);

const dnb = (pick: "home" | "away"): Market => ({ kind: "dnb", pick });
table("draw no bet", [
  [dnb("home"), "2-1", "W"], [dnb("home"), "1-1", "P"], [dnb("home"), "0-1", "L"],
  [dnb("away"), "2-1", "L"], [dnb("away"), "0-0", "P"], [dnb("away"), "0-3", "W"],
  [{ kind: "dnb", pick: "home", period: "1H" }, "1-1 (0-0)", "P"],
]);

const over = (line: number): Market => ({ kind: "ou", line, pick: "over" });
const under = (line: number): Market => ({ kind: "ou", line, pick: "under" });
table("over", [
  [over(0), "0-0", "P"], [over(0), "1-0", "W"],
  [over(0.25), "0-0", "HL"], [over(0.25), "0-1", "W"],
  [over(0.5), "0-0", "L"], [over(0.5), "1-0", "W"],
  [over(0.75), "0-0", "L"], [over(0.75), "1-0", "HW"], [over(0.75), "1-1", "W"],
  [over(1), "1-0", "P"], [over(1), "0-0", "L"], [over(1), "2-0", "W"],
  [over(1.5), "1-0", "L"], [over(1.5), "1-1", "W"],
  [over(2), "1-0", "L"], [over(2), "1-1", "P"], [over(2), "2-1", "W"],
  [over(2.25), "1-0", "L"], [over(2.25), "2-0", "HL"], [over(2.25), "2-1", "W"],
  [over(2.5), "1-1", "L"], [over(2.5), "2-1", "W"], [over(2.5), "5-4", "W"],
  [over(2.75), "1-1", "L"], [over(2.75), "2-1", "HW"], [over(2.75), "2-2", "W"],
  [over(3), "2-1", "P"], [over(3), "2-0", "L"], [over(3), "3-1", "W"],
  [over(3.25), "2-1", "HL"], [over(3.25), "4-0", "W"], [over(3.25), "1-1", "L"],
  [over(3.75), "2-2", "HW"], [over(3.75), "3-0", "L"],
  [over(4.5), "2-2", "L"], [over(4.5), "3-2", "W"],
]);
table("under", [
  [under(0.5), "0-0", "W"], [under(0.5), "1-0", "L"],
  [under(0.75), "0-0", "W"], [under(0.75), "0-1", "HL"],
  [under(1), "1-0", "P"], [under(1), "0-0", "W"],
  [under(1.25), "1-0", "HW"], [under(1.25), "1-1", "L"],
  [under(2), "1-1", "P"], [under(2), "2-1", "L"], [under(2), "0-1", "W"],
  [under(2.25), "1-1", "HW"], [under(2.25), "2-1", "L"], [under(2.25), "1-0", "W"],
  [under(2.5), "2-0", "W"], [under(2.5), "2-1", "L"],
  [under(2.75), "2-1", "HL"], [under(2.75), "1-1", "W"], [under(2.75), "2-2", "L"],
  [under(3), "2-1", "P"], [under(3), "3-1", "L"],
  [under(3.25), "3-0", "HW"], [under(3.25), "2-2", "L"],
  [under(3.5), "2-1", "W"], [under(3.5), "2-2", "L"],
]);

const tt = (team: "home" | "away", line: number, pick: "over" | "under"): Market => ({ kind: "ou", line, pick, team });
table("team total", [
  [tt("home", 1.5, "over"), "2-0", "W"], [tt("home", 1.5, "over"), "1-3", "L"],
  [tt("away", 0.5, "over"), "2-0", "L"], [tt("away", 0.5, "over"), "0-1", "W"],
  [tt("home", 1, "under"), "1-4", "P"], [tt("away", 1.25, "under"), "0-1", "HW"],
  [tt("home", 1.75, "over"), "2-0", "HW"], [tt("away", 2.25, "over"), "3-2", "HL"],
]);
table("first half", [
  [{ kind: "ou", line: 0.5, pick: "over", period: "1H" }, "1-0 (0-0)", "L"],
  [{ kind: "ou", line: 0.5, pick: "over", period: "1H" }, "1-0 (1-0)", "W"],
  [{ kind: "ou", line: 1, pick: "under", period: "1H" }, "3-0 (1-0)", "P"],
  [{ kind: "ou", line: 1.25, pick: "over", period: "1H" }, "3-1 (1-0)", "HL"],
  [{ kind: "ah", team: "home", line: -0.25, period: "1H" }, "2-0 (0-0)", "HL"],
  [{ kind: "ah", team: "away", line: 0.5, period: "1H" }, "2-2 (1-0)", "L"],
  [{ kind: "btts", pick: "yes", period: "1H" }, "2-2 (1-1)", "W"],
  [{ kind: "cs", home: 0, away: 0, period: "1H" }, "2-2 (0-0)", "W"],
]);

const btts = (pick: "yes" | "no"): Market => ({ kind: "btts", pick });
table("both teams to score", [
  [btts("yes"), "1-1", "W"], [btts("yes"), "2-0", "L"], [btts("yes"), "0-3", "L"], [btts("yes"), "0-0", "L"],
  [btts("no"), "1-1", "L"], [btts("no"), "2-0", "W"], [btts("no"), "0-3", "W"], [btts("no"), "0-0", "W"],
]);

const ah = (team: "home" | "away", line: number): Market => ({ kind: "ah", team, line });
table("Asian handicap home", [
  [ah("home", 0), "1-0", "W"], [ah("home", 0), "1-1", "P"], [ah("home", 0), "0-1", "L"],
  [ah("home", -0.25), "1-0", "W"], [ah("home", -0.25), "1-1", "HL"], [ah("home", -0.25), "0-1", "L"],
  [ah("home", 0.25), "1-1", "HW"], [ah("home", 0.25), "0-1", "L"], [ah("home", 0.25), "2-1", "W"],
  [ah("home", -0.5), "1-0", "W"], [ah("home", -0.5), "0-0", "L"],
  [ah("home", 0.5), "0-0", "W"], [ah("home", 0.5), "0-1", "L"],
  [ah("home", -0.75), "1-0", "HW"], [ah("home", -0.75), "2-0", "W"], [ah("home", -0.75), "1-1", "L"],
  [ah("home", 0.75), "0-1", "HL"], [ah("home", 0.75), "0-0", "W"], [ah("home", 0.75), "0-2", "L"],
  [ah("home", -1), "1-0", "P"], [ah("home", -1), "2-0", "W"], [ah("home", -1), "1-1", "L"],
  [ah("home", 1), "0-1", "P"], [ah("home", 1), "0-2", "L"], [ah("home", 1), "1-1", "W"],
  [ah("home", -1.25), "1-0", "HL"], [ah("home", -1.25), "2-0", "W"], [ah("home", -1.25), "0-0", "L"],
  [ah("home", 1.25), "0-1", "HW"], [ah("home", 1.25), "0-2", "L"],
  [ah("home", -1.5), "2-0", "W"], [ah("home", -1.5), "1-0", "L"],
  [ah("home", -1.75), "2-0", "HW"], [ah("home", -1.75), "3-1", "HW"], [ah("home", -1.75), "1-0", "L"], [ah("home", -1.75), "3-0", "W"],
  [ah("home", 1.75), "0-2", "HL"], [ah("home", 1.75), "0-1", "W"],
  [ah("home", -2), "2-0", "P"], [ah("home", -2.25), "2-0", "HL"], [ah("home", -2.5), "3-0", "W"],
]);
table("Asian handicap away", [
  [ah("away", 0), "0-1", "W"], [ah("away", 0), "2-2", "P"],
  [ah("away", -0.25), "1-1", "HL"], [ah("away", -0.25), "0-1", "W"],
  [ah("away", 0.25), "1-1", "HW"], [ah("away", 0.25), "1-0", "L"],
  [ah("away", -0.75), "0-1", "HW"], [ah("away", -0.75), "1-1", "L"],
  [ah("away", 0.75), "1-0", "HL"], [ah("away", 0.75), "2-2", "W"],
  [ah("away", -1), "1-2", "P"], [ah("away", 1), "1-0", "P"],
  [ah("away", 1.25), "2-1", "HW"], [ah("away", -1.25), "0-1", "HL"],
  [ah("away", 1.5), "2-1", "W"], [ah("away", 1.5), "2-0", "L"],
]);

const cs = (home: number, away: number): Market => ({ kind: "cs", home, away });
table("correct score", [
  [cs(2, 1), "2-1", "W"], [cs(2, 1), "1-2", "L"], [cs(0, 0), "0-0", "W"], [cs(0, 0), "1-0", "L"], [cs(3, 3), "3-3", "W"], [cs(1, 0), "2-0", "L"],
]);

const htft = (ht: "1" | "X" | "2", ft: "1" | "X" | "2"): Market => ({ kind: "htft", ht, ft });
table("HT/FT", [
  [htft("1", "1"), "2-0 (1-0)", "W"], [htft("1", "X"), "1-1 (1-0)", "W"], [htft("1", "2"), "1-2 (1-0)", "W"],
  [htft("X", "1"), "1-0 (0-0)", "W"], [htft("X", "X"), "0-0 (0-0)", "W"], [htft("X", "2"), "0-1 (0-0)", "W"],
  [htft("2", "1"), "2-1 (0-1)", "W"], [htft("2", "X"), "1-1 (0-1)", "W"], [htft("2", "2"), "0-2 (0-1)", "W"],
  [htft("1", "1"), "1-1 (1-0)", "L"], [htft("X", "1"), "1-0 (1-0)", "L"], [htft("2", "2"), "0-1 (0-0)", "L"],
]);

// ── payout multipliers ─────────────────────────────────────
for (const [result, odds, exp] of [
  ["win", 1.9, 1.9], ["half-win", 1.9, 1.45], ["push", 1.9, 1], ["void", 1.9, 1], ["half-loss", 1.9, 0.5], ["loss", 1.9, 0],
  ["win", 2.5, 2.5], ["half-win", 2.5, 1.75], ["half-win", 1.83, 1.415], ["half-win", 1, 1], ["win", 1, 1], ["half-loss", 3.4, 0.5],
] as [Result, number, number][]) {
  test(`multiplier: ${result} at ${odds} → ${exp}`, () => assert.equal(multiplierFor(result, odds), exp));
}

test("explain text: half-win at 1.9 on AH -0.75", () => {
  const s = settle(ah("home", -0.75), sc("2-1"), 1.9);
  assert.equal(s.payoutMultiplier, 1.45);
  assert.equal(s.explain, "AH home -0.75 @ 1.9 on 2-1: split stake — home margin +1 - 1 = 0 → pushes; home margin +1 - 0.5 = +0.5 → wins → half-win");
});
test("explain text: whole-line push and DNB draw", () => {
  assert.match(settle(over(2), sc("1-1"), 1.9).explain, /2 goals, exactly on 2 → push$/);
  assert.match(settle(dnb("away"), sc("2-2"), 1.9).explain, /draw, stake returned → push$/);
  assert.match(settle(ah("home", 0), sc("1-1"), 1.9).explain, /no handicap → push$/);
  assert.match(settle(htft("1", "X"), sc("1-1 (1-0)"), 4).explain, /\(HT 1-0\): went 1\/X → win$/);
});
test("settleVoid returns odds 1.0", () => {
  assert.deepEqual(settleVoid(over(2.5)), { result: "void", payoutMultiplier: 1, explain: "O/U 2.5 over: event void → void" });
  assert.equal(settleVoid(cs(1, 0), "abandoned").explain, "CS 1-0: abandoned → void");
});

// ── splitting ──────────────────────────────────────────────
for (const [line, parts] of [[2.25, [2, 2.5]], [2.75, [2.5, 3]], [-0.25, [-0.5, 0]], [-0.75, [-1, -0.5]], [2.5, [2.5]], [2, [2]], [0, [0]]] as [number, number[]][]) {
  test(`splitLine(${line})`, () => assert.deepEqual(splitLine(line), parts));
}

// ── invalid input ──────────────────────────────────────────
const bad: [string, () => unknown, string][] = [
  ["negative goals", () => settle(over(2.5), { home: -1, away: 0 }, 2), "INVALID_SCORE"],
  ["fractional goals", () => settle(over(2.5), { home: 1.5, away: 0 }, 2), "INVALID_SCORE"],
  ["NaN goals", () => settle(over(2.5), { home: NaN, away: 0 }, 2), "INVALID_SCORE"],
  ["score not an object", () => settle(over(2.5), null as unknown as Score, 2), "INVALID_SCORE"],
  ["negative HT goals", () => settle(over(2.5), { home: 1, away: 0, ht: { home: -1, away: 0 } }, 2), "INVALID_SCORE"],
  ["HT not an object", () => settle(over(2.5), { home: 1, away: 0, ht: null as unknown as Score }, 2), "INVALID_SCORE"],
  ["HT above FT", () => settle(over(2.5), { home: 1, away: 0, ht: { home: 2, away: 0 } }, 2), "INVALID_SCORE"],
  ["HT/FT without HT", () => settle(htft("1", "1"), sc("2-0"), 2), "MISSING_HT"],
  ["1H market without HT", () => settle({ kind: "btts", pick: "yes", period: "1H" }, sc("1-1"), 2), "MISSING_HT"],
  ["unknown market kind", () => settle({ kind: "corners" } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["market not an object", () => settle(null as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["unknown period", () => settle({ kind: "1x2", pick: "1", period: "2H" } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad 1X2 pick", () => settle({ kind: "1x2", pick: "3" } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad DC pick", () => settle({ kind: "dc", pick: "11" } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad DNB side", () => settle({ kind: "dnb", pick: "draw" } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad O/U pick", () => settle({ kind: "ou", line: 2.5, pick: "exact" } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad team-total team", () => settle({ kind: "ou", line: 2.5, pick: "over", team: "both" } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad BTTS pick", () => settle({ kind: "btts", pick: "maybe" } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad AH team", () => settle({ kind: "ah", team: "draw", line: 0 } as unknown as Market, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad CS goals", () => settle({ kind: "cs", home: -1, away: 0 }, sc("1-1"), 2), "UNKNOWN_MARKET"],
  ["bad HT/FT pick", () => settle({ kind: "htft", ht: "1", ft: "Y" } as unknown as Market, sc("1-1 (0-0)"), 2), "UNKNOWN_MARKET"],
  ["line 2.1", () => settle(over(2.1), sc("1-1"), 2), "INVALID_LINE"],
  ["AH line -0.3", () => settle(ah("home", -0.3), sc("1-1"), 2), "INVALID_LINE"],
  ["negative goal line", () => settle(over(-0.5), sc("1-1"), 2), "INVALID_LINE"],
  ["line not a number", () => settle({ kind: "ou", line: "2.5", pick: "over" } as unknown as Market, sc("1-1"), 2), "INVALID_LINE"],
  ["infinite line", () => settle(ah("home", Infinity), sc("1-1"), 2), "INVALID_LINE"],
  ["odds below 1", () => settle(over(2.5), sc("1-1"), 0.9), "INVALID_ODDS"],
  ["odds NaN", () => settle(over(2.5), sc("1-1"), NaN), "INVALID_ODDS"],
  ["odds as string", () => settle(over(2.5), sc("1-1"), "1.9" as unknown as number), "INVALID_ODDS"],
];
for (const [name, fn, code] of bad) {
  test(`rejects ${name} with ${code}`, () => {
    assert.throws(fn, (e: unknown) => e instanceof SettleError && e.code === code && e.name === "SettleError" && e.message.length > 0);
  });
}
