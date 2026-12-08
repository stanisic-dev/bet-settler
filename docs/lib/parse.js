import { SettleError } from "./types.js";
const fail = (text, why) => {
    throw new SettleError("PARSE", `cannot parse market "${text}": ${why}`);
};
function side(word, text) {
    const w = (word ?? "").toLowerCase();
    if (w === "home" || w === "h" || w === "1")
        return "home";
    if (w === "away" || w === "a" || w === "2")
        return "away";
    return fail(text, `expected home or away, got "${word ?? ""}"`);
}
function outcome(word, text) {
    const w = (word ?? "").toUpperCase();
    if (w === "1" || w === "HOME")
        return "1";
    if (w === "X" || w === "DRAW")
        return "X";
    if (w === "2" || w === "AWAY")
        return "2";
    return fail(text, `expected 1, X or 2, got "${word ?? ""}"`);
}
/** "2.25", "+0.75", "-1", and the split notation "-0.5/-1" or "2/2.5" (two lines half a goal apart). */
function line(word, text) {
    const w = word ?? "";
    const num = /^[+-]?\d+(\.\d+)?$/;
    const halves = w.split(/[/,]/);
    if (halves.length === 2 && halves.every((h) => num.test(h))) {
        const [a, b] = halves.map(Number);
        if (Math.abs(a - b) !== 0.5)
            fail(text, `split line ${w} must be half a goal wide`);
        return (a + b) / 2;
    }
    if (!num.test(w))
        fail(text, `expected a line like 2.5 or -0.75, got "${w}"`);
    const n = Number(w);
    if (!Number.isInteger(n * 4))
        fail(text, `line ${w} is not a multiple of 0.25`);
    return n;
}
function ouPick(word, text) {
    const w = (word ?? "").toLowerCase();
    if (w === "over" || w === "o")
        return "over";
    if (w === "under" || w === "u")
        return "under";
    return fail(text, `expected over or under, got "${word ?? ""}"`);
}
/**
 * Parse market text such as "AH home -0.75", "O/U 2.25 over", "Over 2.5", "CS 2-1", "HTFT 1/X",
 * "DC 1X", "DNB away", "BTTS yes", "1X2 X", "TT home O/U 1.5 over". Prefix "1H " for first-half markets.
 */
export function parseMarket(text) {
    if (typeof text !== "string")
        return fail(String(text), "not a string");
    let words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0)
        fail(text, "empty");
    let period;
    const first = words[0].toUpperCase();
    if (first === "1H") {
        period = "1H";
        words = words.slice(1);
    }
    else if (first === "FT") {
        words = words.slice(1);
    }
    const withPeriod = (m) => (period ? { ...m, period } : m);
    const [head = "", ...rest] = words;
    const key = head.toUpperCase();
    switch (key) {
        case "1X2":
            if (rest.length !== 1)
                fail(text, "1X2 takes one pick");
            return withPeriod({ kind: "1x2", pick: outcome(rest[0], text) });
        case "DC": {
            const p = (rest[0] ?? "").toUpperCase().replace(/[^12X]/g, "");
            const norm = p === "X1" ? "1X" : p === "2X" ? "X2" : p === "21" ? "12" : p;
            if (rest.length !== 1 || (norm !== "1X" && norm !== "X2" && norm !== "12"))
                fail(text, "double chance is 1X, X2 or 12");
            return withPeriod({ kind: "dc", pick: norm });
        }
        case "DNB":
            if (rest.length !== 1)
                fail(text, "DNB takes home or away");
            return withPeriod({ kind: "dnb", pick: side(rest[0], text) });
        case "BTTS": {
            const p = (rest[0] ?? "").toLowerCase();
            if (rest.length !== 1 || (p !== "yes" && p !== "no"))
                fail(text, "BTTS is yes or no");
            return withPeriod({ kind: "btts", pick: p });
        }
        case "AH":
            if (rest.length !== 2)
                fail(text, "AH takes a team and a line");
            return withPeriod({ kind: "ah", team: side(rest[0], text), line: line(rest[1], text) });
        case "CS": {
            const m = /^(\d+)[-:](\d+)$/.exec(rest.join(""));
            if (!m)
                return fail(text, "correct score looks like 2-1");
            return withPeriod({ kind: "cs", home: Number(m[1]), away: Number(m[2]) });
        }
        case "HTFT":
        case "HT/FT": {
            const parts = rest.join("").split("/");
            if (parts.length !== 2)
                fail(text, "HT/FT looks like 1/X");
            if (period)
                fail(text, "HT/FT has no first-half version");
            return { kind: "htft", ht: outcome(parts[0], text), ft: outcome(parts[1], text) };
        }
        case "O/U":
        case "OU":
            if (rest.length !== 2)
                fail(text, "O/U takes a line and over or under");
            return withPeriod(ou(line(rest[0], text), ouPick(rest[1], text), undefined, text));
        case "OVER":
        case "UNDER":
            if (rest.length !== 1)
                fail(text, `${head} takes a line`);
            return withPeriod(ou(line(rest[0], text), ouPick(head, text), undefined, text));
        case "TT": {
            // TT home O/U 1.5 over  |  TT away over 0.5
            const team = side(rest[0], text);
            const tail = rest.slice(1);
            const t0 = (tail[0] ?? "").toUpperCase();
            if ((t0 === "O/U" || t0 === "OU") && tail.length === 3)
                return withPeriod(ou(line(tail[1], text), ouPick(tail[2], text), team, text));
            if ((t0 === "OVER" || t0 === "UNDER") && tail.length === 2)
                return withPeriod(ou(line(tail[1], text), ouPick(t0, text), team, text));
            return fail(text, "team total looks like TT home O/U 1.5 over");
        }
        default:
            return fail(text, `unknown market "${head}"`);
    }
}
function ou(l, pick, team, text) {
    if (l < 0)
        fail(text, "a goal line cannot be negative");
    return team ? { kind: "ou", line: l, pick, team } : { kind: "ou", line: l, pick };
}
/** Parse "2-1", "2:1" or "2-1 (1-0)" / "2-1 HT 1-0" into a Score. */
export function parseScore(text) {
    const m = /^\s*(\d+)\s*[-:]\s*(\d+)\s*(?:(?:\(|HT\s*)\s*(\d+)\s*[-:]\s*(\d+)\s*\)?)?\s*$/i.exec(String(text));
    if (!m)
        throw new SettleError("PARSE", `cannot parse score "${text}", expected 2-1 or 2-1 (1-0)`);
    const s = { home: Number(m[1]), away: Number(m[2]) };
    if (m[3] !== undefined)
        s.ht = { home: Number(m[3]), away: Number(m[4]) };
    return s;
}
