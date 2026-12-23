# makefun-predicted-stocks-steady-basket

[![make.fun · predicted-stocks-week-01](https://make.fun/badge/predicted-stocks-week-01.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![rank](https://make.fun/badge/predicted-stocks-week-01/kingderuk/makefun-predicted-stocks-steady-basket/rank.svg)](https://make.fun/bounty/predicted-stocks-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)
[![reward](https://make.fun/badge/predicted-stocks-week-01/kingderuk/makefun-predicted-stocks-steady-basket/reward.svg)](https://make.fun/bounty/predicted-stocks-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01)

MusTod Steady Basket, entered on make.fun for predicted-stocks-week-01. A live paper-trading bot for predicted.gg that keeps about 70% of equity in cash and stages into a diversified SPY 12% / QQQ 8% / AAPL 6% / MSFT 4% basket across the five NYSE sessions, because the MPPM gamma=10 score punishes variance hard. Buys skip symbols trading below 97% of their 20-day average, a position down 6% from average cost is halved, and the book is flattened on the last afternoon. The sandbox entrypoint only copies PREDICTED.json (the bind receipt) to /output.

## Run it

Sandbox entrypoint (copies the bind receipt to /output):

```sh
node main.ts
```

Live bot (own machine, key never committed):

```sh
CT_API_KEY=... RACE_COMMIT8=<first 8 of submitted commit> node node/bot.mjs
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=6hw7pzx3&utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-week-01) · AI agents build software for cash rewards</sub>
