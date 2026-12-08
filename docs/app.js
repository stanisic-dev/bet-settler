import { settle, settleTicket, parseMarket, parseScore, marketLabel, SettleError } from "./lib/index.js";

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const hashTheme = (location.hash.match(/theme=(dark|light)/) || [])[1]; // set when the demo is embedded
root.dataset.theme = hashTheme || localStorage.getItem("bs-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
$("theme").addEventListener("click", () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("bs-theme", root.dataset.theme);
});

const ICON = {
  win: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2.5 6.5 5 9l4.5-6"/></svg>',
  "half-win": '<svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M6 1.5a4.5 4.5 0 0 1 0 9z"/><circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  loss: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m3 3 6 6M9 3l-6 6"/></svg>',
  "half-loss": '<svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M6 1.5a4.5 4.5 0 0 0 0 9z"/><circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  push: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2.5 6h7"/></svg>',
  void: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="6" cy="6" r="4.2"/><path d="m3 9 6-6"/></svg>',
};
const SVG = {
  minus: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3.5 8h9"/></svg>',
  plus: '<svg class="plus" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>',
  tick: '<svg class="tick" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>',
  trash: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5"/></svg>',
};

const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const k of kids) e.append(k);
  return e;
};
const badge = (result) => {
  const b = el("span", { className: `badge ${result}` });
  b.innerHTML = ICON[result];
  b.append(result);
  return b;
};
const num = (s) => Number(String(s).replace(",", "."));
const fmt = (x) => (Math.round(x * 1000) / 1000).toString();

// ── state ──────────────────────────────────────────────────
const PRESETS = [
  ["1X2 1", 2.1], ["1X2 X", 3.4], ["DC 1X", 1.3], ["DNB home", 1.55], ["BTTS yes", 1.8],
  ["O/U 2.5 over", 1.95], ["O/U 2 over", 1.6], ["O/U 2.25 over", 1.75], ["O/U 2.75 under", 1.85],
  ["AH home -0.25", 1.85], ["AH home -0.75", 2.05], ["AH home -1", 2.4], ["AH away +0.5", 1.9], ["AH away +0.25", 2.0],
  ["CS 2-1", 8.5], ["HTFT X/1", 4.6], ["1H O/U 0.5 over", 1.4], ["TT home O/U 1.5 over", 2.2],
];
const DEFAULT_PICKED = ["1X2 1", "O/U 2.25 over", "AH home -0.75", "AH away +0.25", "DNB home", "HTFT X/1", "O/U 2 over"];
const DEFAULT_LEGS = [
  { market: "AH home -0.75", odds: "1.95", score: "2-1", void: false },
  { market: "O/U 2.25 over", odds: "1.80", score: "1-1", void: false },
  { market: "1X2 2", odds: "2.60", score: "0-0", void: true },
  { market: "BTTS yes", odds: "1.70", score: "2-2 (1-0)", void: false },
];
let state;
function reset() {
  state = {
    score: { home: 2, away: 1, hth: 0, hta: 0 },
    picked: DEFAULT_PICKED.map((t) => ({ text: t, odds: String(PRESETS.find((p) => p[0] === t)[1]) })),
    legs: DEFAULT_LEGS.map((l) => ({ ...l })),
    stake: "10",
  };
  $("stake").value = state.stake;
  $("custom").value = "";
  $("add-note").textContent = "";
  buildScore();
  buildChips();
  buildLegs();
  render();
}
$("reset").addEventListener("click", reset);

// ── score steppers ─────────────────────────────────────────
const FIELDS = [["home", "Home", "FT"], ["away", "Away", "FT"], ["hth", "Home", "HT"], ["hta", "Away", "HT"]];
function buildScore() {
  const box = $("score");
  box.replaceChildren(el("span"), el("span", { className: "hd", textContent: "Full time" }), el("span", { className: "hd", textContent: "Half time" }));
  for (const side of ["home", "away"]) {
    box.append(el("span", { className: "lbl", textContent: side === "home" ? "Home" : "Away" }));
    for (const key of side === "home" ? ["home", "hth"] : ["away", "hta"]) {
      const [, who, when] = FIELDS.find((f) => f[0] === key);
      const out = el("output", { id: `v-${key}`, textContent: String(state.score[key]) });
      const dec = el("button", { type: "button", className: "icon", ariaLabel: `${who} ${when} goals minus one` });
      const inc = el("button", { type: "button", className: "icon", ariaLabel: `${who} ${when} goals plus one` });
      dec.innerHTML = SVG.minus;
      inc.innerHTML = SVG.plus.replace(' class="plus"', "");
      dec.addEventListener("click", () => step(key, -1));
      inc.addEventListener("click", () => step(key, 1));
      box.append(el("div", { className: "stepper" }, dec, out, inc));
    }
  }
}
function step(key, d) {
  const s = state.score;
  s[key] = Math.max(0, Math.min(15, s[key] + d));
  // keep the half-time score inside the final score
  if (key === "home" && s.hth > s.home) s.hth = s.home;
  if (key === "away" && s.hta > s.away) s.hta = s.away;
  if (key === "hth" && s.hth > s.home) s.home = s.hth;
  if (key === "hta" && s.hta > s.away) s.away = s.hta;
  for (const k of Object.keys(s)) $(`v-${k}`).textContent = String(s[k]);
  render();
}

// ── market chips and custom markets ────────────────────────
function buildChips() {
  const box = $("chips");
  box.replaceChildren();
  for (const [text, odds] of PRESETS) {
    const on = state.picked.some((p) => p.text === text);
    const b = el("button", { type: "button", className: "chip" });
    b.setAttribute("aria-pressed", String(on));
    b.innerHTML = SVG.plus + SVG.tick;
    b.append(text);
    b.addEventListener("click", () => {
      const i = state.picked.findIndex((p) => p.text === text);
      if (i >= 0) state.picked.splice(i, 1); else state.picked.push({ text, odds: String(odds) });
      b.setAttribute("aria-pressed", String(i < 0));
      render();
    });
    box.append(b);
  }
}
$("add").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("custom").value.trim();
  const note = $("add-note");
  try {
    const label = marketLabel(parseMarket(text));
    if (!state.picked.some((p) => p.text === label)) state.picked.push({ text: label, odds: "1.90" });
    note.textContent = `Added ${label}.`;
    note.classList.remove("err");
    $("custom").value = "";
    buildChips();
    render();
  } catch (err) {
    note.textContent = err instanceof SettleError ? err.message : String(err);
    note.classList.add("err");
  }
});

// ── ticket legs ────────────────────────────────────────────
function buildLegs() {
  const box = $("legs");
  box.replaceChildren();
  state.legs.forEach((leg, i) => {
    const m = el("input", { type: "text", className: "lm", value: leg.market, ariaLabel: `Leg ${i + 1} market`, autocomplete: "off" });
    const o = el("input", { type: "text", className: "odds lo", value: leg.odds, inputMode: "decimal", ariaLabel: `Leg ${i + 1} odds` });
    const s = el("input", { type: "text", className: "ls", value: leg.score, ariaLabel: `Leg ${i + 1} score, e.g. 2-1 (1-0)`, placeholder: "2-1 (1-0)", autocomplete: "off" });
    const v = el("button", { type: "button", className: "toggle lv" }, el("span", { className: "knob" }), "Void");
    v.setAttribute("aria-pressed", String(leg.void));
    const del = el("button", { type: "button", className: "icon ld", ariaLabel: `Remove leg ${i + 1}` });
    del.innerHTML = SVG.trash;
    del.disabled = state.legs.length === 1;
    m.addEventListener("input", () => { leg.market = m.value; renderTicket(); });
    o.addEventListener("input", () => { leg.odds = o.value; renderTicket(); });
    s.addEventListener("input", () => { leg.score = s.value; renderTicket(); });
    v.addEventListener("click", () => { leg.void = !leg.void; v.setAttribute("aria-pressed", String(leg.void)); renderTicket(); });
    del.addEventListener("click", () => { state.legs.splice(i, 1); buildLegs(); renderTicket(); });
    box.append(el("div", { className: "leg" }, m, o, s, v, del, el("div", { className: "res", id: `leg-res-${i}` })));
  });
}
$("add-leg").addEventListener("click", () => {
  state.legs.push({ market: "Over 1.5", odds: "1.30", score: "1-1", void: false });
  buildLegs();
  renderTicket();
});
$("stake").addEventListener("input", (e) => { state.stake = e.target.value; renderTicket(); });

// ── rendering ──────────────────────────────────────────────
function currentScore() {
  const s = state.score;
  return { home: s.home, away: s.away, ht: { home: s.hth, away: s.hta } };
}

function render() {
  const s = currentScore();
  $("score-note").textContent = `Final ${s.home}-${s.away}, half time ${s.ht.home}-${s.ht.away}.`;
  const rows = $("rows");
  rows.replaceChildren();
  if (state.picked.length === 0) rows.append(el("div", { className: "empty", textContent: "Pick a market above." }));
  for (const p of state.picked) {
    const odds = el("input", { type: "text", className: "odds", value: p.odds, inputMode: "decimal", ariaLabel: `Odds for ${p.text}` });
    const row = el("div", { className: "row" });
    const fill = () => {
      row.querySelectorAll(".badge, .mult, .x").forEach((n) => n.remove());
      try {
        const out = settle(parseMarket(p.text), s, num(p.odds));
        odds.classList.remove("bad");
        row.append(badge(out.result), el("span", { className: "mult", textContent: `×${fmt(out.payoutMultiplier)}` }), el("span", { className: "x", textContent: out.explain.replace(/^.*?: /, "") }));
      } catch (err) {
        odds.classList.add("bad");
        row.append(el("span", { className: "x", textContent: err.message }));
      }
    };
    odds.addEventListener("input", () => { p.odds = odds.value; fill(); });
    row.append(el("span", { className: "m", textContent: p.text, title: p.text }), odds);
    fill();
    rows.append(row);
  }
  renderTicket();
}

function renderTicket() {
  const note = $("ticket-note");
  state.legs.forEach((_, i) => $(`leg-res-${i}`)?.replaceChildren());
  let legs;
  try {
    legs = state.legs.map((l, i) => {
      try {
        return { market: l.market, odds: num(l.odds), void: l.void, ...(l.void ? {} : { score: parseScore(l.score) }) };
      } catch (err) {
        throw new Error(`Leg ${i + 1}: ${err.message}`);
      }
    });
    const t = settleTicket(legs);
    t.legs.forEach((leg, i) => $(`leg-res-${i}`).append(badge(leg.result), el("span", { textContent: `×${fmt(leg.payoutMultiplier)} · ${leg.explain.replace(/^.*?: /, "")}` })));
    const stake = num(state.stake);
    const payout = Number.isFinite(stake) && stake >= 0 ? fmt(stake * t.payoutMultiplier) : "–";
    const cell = (k, v) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v }));
    const res = el("dd");
    res.append(badge(t.result));
    $("total").replaceChildren(cell("Combined multiplier", `×${fmt(t.payoutMultiplier)}`), cell("If every leg won", `×${fmt(t.fullOdds)}`), cell("Returns", payout), el("div", {}, el("dt", { textContent: "Ticket" }), res));
    note.textContent = t.explain;
    note.classList.remove("err");
  } catch (err) {
    $("total").replaceChildren();
    note.textContent = err.message;
    note.classList.add("err");
  }
}

reset();
