# token-radar-makefun

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/mio-sandbox4/token-radar-makefun/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/mio-sandbox4/token-radar-makefun/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar: ranks 198 pre-token protocols by implied token value. Each listed protocol states what a dollar of TVL is worth as a token (mcap/TVL); a pre-token protocol is priced at its category's median peer multiple, shrunk toward the market median in log space, then adjusted for 7-day momentum, tokenless age and chain breadth, with a low–high quartile range per row. The dashboard ships a sortable, filterable board, a per-protocol detail view with the full arithmetic and a concrete farm plan (category playbook × chain costs × TVL ticket tiers), an "Already trades" peer-evidence view, and a full Method page.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=6bywtwmk&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
