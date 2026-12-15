# Mainnet deployment (gnoland-1)

Deployer: `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`, the same address that deployed on Onyx. Namespace `A` below is that address. Source: `gno/` in this repo, unchanged from the Onyx v3 deploy. RPC `https://rpc.gno.land:443`, package review board https://gpas.gno.land.

| Path | Submit tx | Review passed (UTC) | State |
|---|---|---|---|
| `gno.land/p/A/lamport` | `q4xZjsISXh66/X36yMYVyH1Gns73XmhoM2WNDlUh2n8=` | 2026-12-15 05:53 | enabled |
| `gno.land/p/A/bip32proof` | `B1FJGE+YHpsCRxqSMWFGsB7LgpHez/Eg0e8llJO5EVk=` | 2026-12-15 05:53 | enabled |
| `gno.land/p/A/qrc` | `rMmJ/nu6qTLL2TPgZFMM3W9G6NNM0pj73eM79/PdGvw=` | 2026-12-15 06:54 | enabled |
| `gno.land/p/A/coalcore3` | `hUy05g8dMGXnHx6kpcwwp/qGE/FaTsSpP3gmfKqhGXo=` | 2026-12-15 06:54 | enabled |
| [`gno.land/r/A/coalcanary3`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3) | `ZHQZ3fm5QuT5TPlC23U51XxXjPYUV+lO+1cktizgHh0=` | 2026-12-15 06:54 | enabled |
| [`gno.land/r/A/coalqrc`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc) | `4hheMBdGVn4FxMTztb+P5aLb6eRRT4ybampse8CHTjw=` | 2026-12-15 18:20 | enabled |
| [`gno.land/r/A/coalmine3`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3) | `qZUdZ/4HyZS4Y7zEOywX9pkt/RLtWx8Rehbl0IEOnAk=` | 2026-12-15 19:21 | enabled |
| [`gno.land/r/A/coaltipjar`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltipjar) | `m97av44e9nkoMiWR2DgdO/O6zOYsLVaEnzTW/DmOXJ8=` | 2026-12-15 19:21 | enabled |

`coaldrill3` is testnet only. It exists to publish a private key for practice thefts, and real coins do not belong there.

Mainnet windows: W = 1,200 blocks and D2 = 1,200 blocks (Onyx uses 30 and 20). The recorded seal, refusal and rescue runs are Onyx transactions: [V3_LIVE_TEST.md](V3_LIVE_TEST.md).

No account has been sealed on mainnet yet. Mainnet runs will be listed here with their transactions.
