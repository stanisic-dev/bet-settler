// CI guard: the demo in docs/ runs exactly the code `npm run build` produces, and stays self-contained.
import { readFileSync, readdirSync, existsSync } from "node:fs";
let bad = 0;
const fail = (msg) => { console.error(msg); bad++; };
for (const f of readdirSync("dist").filter((f) => f.endsWith(".js"))) {
  if (!existsSync(`docs/lib/${f}`) || readFileSync(`dist/${f}`, "utf8") !== readFileSync(`docs/lib/${f}`, "utf8")) fail(`docs/lib/${f} is out of date, run npm run demo`);
}
const html = readFileSync("docs/index.html", "utf8");
const app = readFileSync("docs/app.js", "utf8");
if (/<(script|link|img|iframe)[^>]+(src|href)="https?:/i.test(html)) fail("docs/index.html loads something from another site");
if (/\b(alert|confirm|prompt)\(/.test(app)) fail("docs/app.js uses a native dialog");
if (!/theme=\(dark\|light\)/.test(app)) fail("docs/app.js lost the #theme= URL parameter");
// every preset market in the demo must parse and settle
const { parseMarket, settle, settleTicket, parseScore } = await import("../dist/index.js");
for (const [, text] of app.matchAll(/\["([^"]+)", [\d.]+\]/g)) {
  try { settle(parseMarket(text), { home: 2, away: 1, ht: { home: 1, away: 1 } }, 1.9); } catch (e) { fail(`demo preset "${text}": ${e.message}`); }
}
const legs = [...app.matchAll(/\{ market: "([^"]+)", odds: "([\d.]+)", score: "([^"]+)", void: (true|false) \}/g)];
if (legs.length < 3) fail("demo ticket example not found");
else settleTicket(legs.map(([, market, odds, score, v]) => ({ market, odds: Number(odds), score: parseScore(score), void: v === "true" })));
if (bad) process.exit(1);
console.log("docs ok");
