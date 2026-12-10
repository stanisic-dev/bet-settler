<!-- bet-settler · README styled per stanisic-dev README-STYLE.md -->
<p align="center">
  <a href="https://stanisic-dev.github.io/bet-settler/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/media/banner-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="docs/media/banner-light.png">
      <img alt="bet-settler — Every market settled from the final score" src="docs/media/banner-dark.png" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/stanisic-dev/bet-settler/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/stanisic-dev/bet-settler/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square"></a>
  <a href="https://github.com/stanisic-dev/bet-settler/commits/main"><img alt="Version" src="https://img.shields.io/badge/version-0.1.0-ff8a3d?style=flat-square"></a>
  <a href="https://github.com/stanisic-dev/bet-settler"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white"></a>
  <a href="https://stanisic-dev.github.io/bet-settler/"><img alt="Live demo" src="https://img.shields.io/badge/demo-live-ff5a1f?style=flat-square&logo=googlechrome&logoColor=white"></a>
</p>

# bet-settler

**Every market settled from the final score**

Settle football bets from the final score. You give it a market (`AH home -0.75`, `O/U 2.25 over`, `HTFT X/1`…),
the decimal odds and the score; it tells you whether the bet won, lost, pushed or half-won, what one unit of stake
returns, and a one-line explanation of why. It also settles accumulators with void legs. It is a pure function:
no clock, no database, no network, so every rule is pinned down by a table of tests.

<p align="center">
  <a href="https://stanisic-dev.github.io/bet-settler/"><img alt="Open the live demo" src="https://img.shields.io/badge/%E2%96%B6%20%20Live%20demo-stanisic--dev.github.io%2Fbet--settler-ff5a1f?style=for-the-badge"></a>
</p>

Set a final and half-time score, tap markets, change the
odds, and build a ticket with a void leg.

![demo](docs/demo.png)

## Background

BetGenius is the football analytics product I built; users track their tickets in it and the tickets settle
themselves when the final whistle data arrives. The settlement code started as a `switch` on market names inside the
results job. It was right for 1X2 and over 2.5, and wrong often enough everywhere else to be the main source of
support messages — almost always on quarter lines. `AH -0.75` on a one-goal win, `O/U 2.25` on exactly two goals,
`+0.25` on a draw: each of those is half a win or half a loss, and each one had been settled as a full win, a full
loss or a push at some point.

So I pulled the rules out into a library with no I/O and wrote the tests as tables of score → result, plus
property checks that compare the quarter-line code against a second, deliberately naive implementation. This
repository is that library.

## How it works

Every line market reduces to one number: how far the bet is "ahead" of the line.

```text
 AH home h      value = (home − away) + h
 AH away h      value = (away − home) + h
 over L         value = goals − L          (goals = match total, or one team's total for TT)
 under L        value = L − goals

 value > 0 → win    value = 0 → push    value < 0 → loss

 quarter line L (2.25, -0.75, …) = half the stake on L − 0.25, half on L + 0.25

   AH home -0.75 on 2-1 (margin +1)
     ├─ half on -0.5 :  +1 − 0.5 = +0.5  → win
     └─ half on -1   :  +1 − 1   =  0    → push
                                          → half-win, pays (1 + odds) / 2
```

- **Results and payouts.** `win` → odds, `half-win` → (1 + odds) / 2, `push` and `void` → 1, `half-loss` → 0.5,
  `loss` → 0. `payoutMultiplier` is what one unit of stake returns, stake included.
- **Markets.** 1X2, double chance (1X, X2, 12), draw-no-bet (a draw pushes), over/under with whole, half and quarter
  lines, team totals, both teams to score, Asian handicap for either side on any quarter line, correct score and
  HT/FT. Everything except HT/FT also has a first-half version (`period: "1H"`), settled on the half-time score.
- **Accumulators.** `settleTicket` multiplies the legs: a void leg counts as odds 1.0, a half-win leg as
  (1 + odds) / 2, a half-loss leg as 0.5, and one lost leg loses the ticket.
- **Validation.** Negative or fractional goals, a half-time score larger than the final one, lines that are not a
  multiple of 0.25, odds below 1 and unknown markets throw a `SettleError` with a `code`. HT/FT and first-half
  markets without a half-time score throw `MISSING_HT` instead of guessing.
- **Parser.** `parseMarket` reads the strings people actually type: `AH home -0.75`, `AH away 0/+0.5`,
  `O/U 2.25 over`, `Over 2.5`, `TT home O/U 1.5 over`, `CS 2-1`, `HTFT 1/X`, `DC 1X`, `DNB away`, `BTTS yes`, and a
  `1H` prefix. `marketLabel` writes the canonical form back, and the two round-trip.

## Quick start

```bash
npm install
npm test            # 334 tests, node:test
npm run coverage    # 100 % of lines in src/
npm run demo        # build and copy the library into docs/lib for the demo
```

```ts
import { settle, settleTicket, parseMarket, parseScore } from "bet-settler";

settle(parseMarket("AH home -0.75"), { home: 2, away: 1 }, 1.9);
// { result: "half-win", payoutMultiplier: 1.45,
//   explain: "AH home -0.75 @ 1.9 on 2-1: split stake — home margin +1 - 1 = 0 → pushes; home margin +1 - 0.5 = +0.5 → wins → half-win" }

settle({ kind: "htft", ht: "X", ft: "1" }, parseScore("2-1 (0-0)"), 4.6).result; // "win"

settleTicket([
  { market: "AH home -0.25", odds: 1.9, score: { home: 1, away: 1 } },   // half-loss → 0.5
  { market: "1X2 1", odds: 2.0, void: "postponed" },                      // void      → 1
  { market: "O/U 2.25 over", odds: 1.9, score: { home: 2, away: 1 } },   // win       → 1.9
]);
// { result: "half-loss", payoutMultiplier: 0.95, fullOdds: 7.22, legs: [...], explain: "3-leg ticket: ..." }
```

## Tests

334 tests in two files. Most of them are table rows, one test per row: every market, every pick, and every branch of
every quarter line on both sides of the handicap (win, half-win, push, half-loss, loss). On top of that, property
checks run over all scores from 0-0 to 6-6 and every line from −4 to +4 in quarters:

- over L and under L are always opposite sides, and both push on a whole line equal to the total;
- `AH home h` on a score equals `AH away h` on the mirrored score, and `AH home h` / `AH away −h` are opposite sides;
- AH and O/U multipliers match an independent oracle that just averages the two halves' payouts;
- `AH 0` is draw-no-bet, `AH -0.5` is the home win, `AH away +0.5` is X2;
- exactly one 1X2 pick and exactly one of the nine HT/FT picks win;
- `parseMarket(marketLabel(m))` gives back `m`.

## Architecture

```mermaid
flowchart LR
  M["Market text<br/>'AH home -0.75'"] --> P["parse.ts"]
  P --> S["settle.ts<br/>value vs line → win / half / push / loss"]
  SC["Final + half-time score"] --> S
  S --> T["ticket.ts<br/>accumulators, void legs"]
  T --> PAY["payout multiplier"]
```


## Tech stack

- TypeScript 5 (strict), no runtime dependencies
- `node:test`
- GitHub Actions, GitHub Pages demo


## Project structure

```text
package.json
src/index.ts
src/parse.ts
src/settle.ts
src/ticket.ts
src/types.ts
test/parse-ticket.test.ts
test/settle.test.ts
tools/check-docs.mjs
docs/            the browser demo, served by GitHub Pages
```

## Limits

- Football goals only. Corners, cards, player props and other sports are out of scope.
- Settlement is on the score you pass in. Whether that is 90 minutes plus stoppage time (the usual rule) or includes
  extra time is your data's decision, not the library's.
- Dead-heat rules, partial voids by the bookmaker and cash-outs are not modelled; a leg is either settled on its
  score or void.
- Ticket `result` is a label for display. When legs mix half-wins and half-losses the label says `half-loss`; the
  money is always in `payoutMultiplier`.

## Contributing

Issues and pull requests are welcome. Please keep changes small and run the tests before opening a PR; a bug report with a failing input is the most useful thing you can send me.

## License

MIT

---

<p align="center">
  <a href="https://github.com/stanisic-dev"><img alt="stanisic-dev" src="docs/media/banner-mark.svg" width="28" height="28"></a><br>
  <sub>Part of the <a href="https://github.com/stanisic-dev"><b>stanisic-dev</b></a> portfolio · built by Stanišić in Belgrade · <a href="mailto:stanisic.dev@gmail.com">stanisic.dev@gmail.com</a></sub>
</p>
