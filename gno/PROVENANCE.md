# Provenance: when the Coalmine code was on chain

This file lists every package the deployer `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26` submitted (`MsgAddPackage`) on gno.land mainnet and on the Onyx testnet, with block height, block time (UTC, the header time of that block), path and transaction hash. It was generated on 2026-12-16 from the public indexers (`indexer.gno.land`, `indexer.onyx.testnets.gno.land`, GraphQL `getTransactions` filtered to `add_package`, `getBlocks` for the time), and the first row of each chain was re-checked against the node RPC (`/block?height=`: same time).

## What this proves, and what it does not

- It proves: a package with that path was submitted by that address in a successful transaction at that height, and the block carries that time. Chain history is append-only, so the code was on chain at least from that time. Anyone can repeat it: `curl "https://rpc.gno.land/tx?hash=0x<hex of the hash>"` and `curl "https://rpc.gno.land/block?height=<height>"`.
- It proves the order: a path that appears here at height H was not on this chain before H. A package of the same name that is deployed later appears as a separate row with its own height.
- It does not prove who the person behind the address is, that the code at a given height is the same as the code in this repository today (use `node tools/verify/verify.mjs` for that: it compares the deployed source file by file), or that the idea is novel. The earliest Onyx rows are unrelated experiments from the same account; they show the account existed and deployed before the Coalmine code, nothing more.
- Later versions replace earlier ones under a new path or name (for example `lamport` then `lamport2`); the table lists them all. Times in `gno/MAINNET.md` are written in a local time zone one hour ahead of the UTC times here.

## Mainnet (gnoland-1): 15 packages

First deploy: block 2297335, 2026-12-15 05:53:23 UTC. Last listed: block 2322270, 2026-12-16 08:42:09 UTC.

| # | height | time (UTC) | package | transaction hash |
|---|---|---|---|---|
| 1 | 2297335 | 2026-12-15 05:53:23 | [`p/A/lamport`](https://gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/lamport) | `q4xZjsISXh66/X36yMYVyH1Gns73XmhoM2WNDlUh2n8=` |
| 2 | 2297337 | 2026-12-15 05:53:30 | [`p/A/bip32proof`](https://gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/bip32proof) | `B1FJGE+YHpsCRxqSMWFGsB7LgpHez/Eg0e8llJO5EVk=` |
| 3 | 2298372 | 2026-12-15 06:54:12 | [`p/A/qrc`](https://gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/qrc) | `rMmJ/nu6qTLL2TPgZFMM3W9G6NNM0pj73eM79/PdGvw=` |
| 4 | 2298374 | 2026-12-15 06:54:19 | [`p/A/coalcore3`](https://gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcore3) | `hUy05g8dMGXnHx6kpcwwp/qGE/FaTsSpP3gmfKqhGXo=` |
| 5 | 2298376 | 2026-12-15 06:54:26 | [`r/A/coalcanary3`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3) | `ZHQZ3fm5QuT5TPlC23U51XxXjPYUV+lO+1cktizgHh0=` |
| 6 | 2309070 | 2026-12-15 18:20:44 | [`r/A/coalqrc`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc) | `4hheMBdGVn4FxMTztb+P5aLb6eRRT4ybampse8CHTjw=` |
| 7 | 2310001 | 2026-12-15 19:21:37 | [`r/A/coalmine3`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3) | `qZUdZ/4HyZS4Y7zEOywX9pkt/RLtWx8Rehbl0IEOnAk=` |
| 8 | 2310003 | 2026-12-15 19:21:44 | [`r/A/coaltipjar`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltipjar) | `m97av44e9nkoMiWR2DgdO/O6zOYsLVaEnzTW/DmOXJ8=` |
| 9 | 2317696 | 2026-12-16 03:43:32 | [`p/A/lamport2`](https://gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/lamport2) | `VSlpkVmjZp6T7H/80MgkLHX4SUI+DD0uRhBLVywAirE=` |
| 10 | 2317698 | 2026-12-16 03:43:39 | [`p/A/vaultcore4`](https://gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/vaultcore4) | `DKxZd7tFDHCjebhqJj0nwiPjYG/PUacOylZKAPS7efY=` |
| 11 | 2318627 | 2026-12-16 04:44:18 | [`p/A/sealcore`](https://gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/sealcore) | `D1rFBXUjqoyChKOPBJTbNgjLHLk4yxqhfKpuLmvypGc=` |
| 12 | 2319559 | 2026-12-16 05:45:06 | [`r/A/coalseal`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal) | `wxSLEJOv67mKV2eUvsE4pnq6Ld1URDlvFJdF2s8AT4Q=` |
| 13 | 2320489 | 2026-12-16 06:45:49 | [`r/A/coalvault`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault) | `oeC4vvDEKw3f6/H1O2md0ujIlpUQ5JZdV5yWHcMJriQ=` |
| 14 | 2320491 | 2026-12-16 06:46:01 | [`r/A/coaltips`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltips) | `gfrGSheNnQK4f8Y7nzhG/oRo5T9DVQtHPW+tWIt3B/Y=` |
| 15 | 2322270 | 2026-12-16 08:42:09 | [`r/A/coalkeys`](https://gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalkeys) | `4eLkc0fT7QR+pEWxy207+/UcKDsM6k/UMzHZtr8GOIM=` |

`A` = `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`.
## Onyx testnet: 52 packages

First deploy: block 1750833, 2026-12-10 05:44:14 UTC. Last listed: block 1897223, 2026-12-16 08:40:22 UTC.

| # | height | time (UTC) | package | transaction hash |
|---|---|---|---|---|
| 1 | 1750833 | 2026-12-10 05:44:14 | [`r/A/arena`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/arena) | `u2cezMsIBSODTmgoWuJjXBnjTssjaX5FTldlZSl0/gg=` |
| 2 | 1750835 | 2026-12-10 05:44:24 | [`r/A/hello`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/hello) | `b7u6CCjjRgdSn9Bjayk6VNx2pUaHGqLXBll36/GVO3U=` |
| 3 | 1750836 | 2026-12-10 05:44:28 | [`r/A/tft`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/tft) | `hhvUsiV7WKu0O7ReimtbgLHRFQ+cLMLUBptBZ/J2Xto=` |
| 4 | 1750837 | 2026-12-10 05:44:31 | [`r/A/defect`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/defect) | `rEAYZLlLGFdP3mmqjfpei5uYsTTf5FXixKQPcDLgqPc=` |
| 5 | 1750838 | 2026-12-10 05:44:34 | [`r/A/fnstrat`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/fnstrat) | `VRLdOfnsL4W9b4yc+ad6BPWVZkgka+Op6r0N/qMR3wc=` |
| 6 | 1750839 | 2026-12-10 05:44:38 | [`r/A/bad`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/bad) | `MwTaZX2MgtqL9S2D80Msb5bX0S92We+LAQ2A1nOdyyA=` |
| 7 | 1762216 | 2026-12-10 17:13:17 | [`p/A/tbl`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/tbl) | `8J+ov98QM0hwEncZuAEjyg1xUT+4IAQU6Yt4hD1Df8Q=` |
| 8 | 1762217 | 2026-12-10 17:13:21 | [`p/A/r01ante`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/r01ante) | `mVHwrBXGIZ9LNOHlGOiKJOnNAFOZc2kUM0gzHLq7IvA=` |
| 9 | 1762219 | 2026-12-10 17:13:28 | [`p/A/r06nilmap`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/r06nilmap) | `fkxcGmnhnTx+l8gzwB8KQsJ/ZE9Vy6Kk7tOAT/0bML0=` |
| 10 | 1762221 | 2026-12-10 17:13:35 | [`r/A/mini`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/mini) | `yoJJO+POTlAmafdJhfBzsV8nExIgtVWXePh56qEI01o=` |
| 11 | 1767082 | 2026-12-10 21:57:37 | [`r/A/ctxprobe`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/ctxprobe) | `SGhhHzLd4NlUn9poJyrZsQ66R7WbqADsLuU13D7cHDQ=` |
| 12 | 1767101 | 2026-12-10 21:58:41 | [`p/A/p2law`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/p2law) | `zcA3ywoA5EmEufpSpr3qEII8hRLyvkCHsY2THPViPL0=` |
| 13 | 1767102 | 2026-12-10 21:58:44 | [`r/A/p2eng`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/p2eng) | `M//p9u/3xo4saZZ2Byrg/2VzVUCmsRoYbowg2OQC/os=` |
| 14 | 1767103 | 2026-12-10 21:58:48 | [`r/A/p2reg`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/p2reg) | `l33NZl0HNchOVIMIr8CBECkF281XiWh/WY/pdugJvHI=` |
| 15 | 1767174 | 2026-12-10 22:02:59 | [`p/A/aolaw`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aolaw) | `Jd7fZiQaVfqR2vF6RkMAbxFnJl+QJyXx3oyKtJV67rA=` |
| 16 | 1767175 | 2026-12-10 22:03:02 | [`p/A/aoleader`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aoleader) | `TDGCsfKsMJkTN73zuPxxJoH6moZrrwDw5dEl/pBySzE=` |
| 17 | 1767176 | 2026-12-10 22:03:05 | [`p/A/aoflat`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aoflat) | `xkDQKzVISiNIf69zqfVRX2i5aYcFJVNy3U2AIFPWJOU=` |
| 18 | 1767177 | 2026-12-10 22:03:09 | [`p/A/aorobin`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aorobin) | `moSq6+uXebFfujWnwPl+p23i5UkUDgL/MgHLJcc/+5M=` |
| 19 | 1767178 | 2026-12-10 22:03:12 | [`p/A/aosenior`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aosenior) | `kUIdPIsEiTpozho9HTHnVqVDI9c1gY+mq0Y1EhJR9gs=` |
| 20 | 1767180 | 2026-12-10 22:03:19 | [`p/A/aonewgrant`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aonewgrant) | `mh+85lDneTsjVT1xmcpMGBHfeo5ICOQdyL5trIpHZco=` |
| 21 | 1767181 | 2026-12-10 22:03:22 | [`p/A/aoaitariff`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aoaitariff) | `9JFlIRbnVF6TSyNZrHmqYDRjIj1v53mAxgCWh3M1Y1g=` |
| 22 | 1767182 | 2026-12-10 22:03:26 | [`p/A/aofair137`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aofair137) | `IBia8jCwbDTFk5u7qaR3dxn+nk3aX3674a9r6YCes0M=` |
| 23 | 1767183 | 2026-12-10 22:03:29 | [`p/A/aosteady`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aosteady) | `vEccMRIqsxrYEV0YjeR7TekP2T2iaui06s7Ad5LrVUA=` |
| 24 | 1767184 | 2026-12-10 22:03:32 | [`p/A/aoquiet`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aoquiet) | `1fk50jOYgsU+OzSDkSqEFBkI1rr9bQK5HWCIKFXJNS8=` |
| 25 | 1767221 | 2026-12-10 22:05:44 | [`r/A/aleprobe`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aleprobe) | `JZRTrr2XTjAI/J6GoiMpPyzpLapYUzs/Lg8DAsG8yQA=` |
| 26 | 1767534 | 2026-12-10 22:23:53 | [`r/A/aleprobe2`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/aleprobe2) | `Z32yX1E5u6XFNXSePUjKrzCHiB4RJhGaWxuwuT3rCU8=` |
| 27 | 1865042 | 2026-12-14 23:17:52 | [`p/A/lamport`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/lamport) | `k5jdgwSVdrE4VLZ0UEX6M9GT/gmUQ68777FnzkYFHrE=` |
| 28 | 1865044 | 2026-12-14 23:17:59 | [`p/A/keyproof`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/keyproof) | `9zNWSWAxgHdtvr/IMQA7qx1OImDqS+Vc9PuBLbg+erg=` |
| 29 | 1865368 | 2026-12-14 23:39:54 | [`p/A/vaultcore`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/vaultcore) | `QngTWYwmCDn2MHB6mJlBC13TIseIEq55ZWP0MWgyGaw=` |
| 30 | 1865371 | 2026-12-14 23:40:04 | [`r/A/canary`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/canary) | `ltZhYJYGMqKiHv3n/F73XlzTCWPuQzhRK2gGfVPHHwY=` |
| 31 | 1865372 | 2026-12-14 23:40:07 | [`r/A/vault`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/vault) | `rhgfUSvYKS4NxbwlABYSZF8XaqiRUwLjLro0VNvNBvg=` |
| 32 | 1865374 | 2026-12-14 23:40:14 | [`r/A/drillvault`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/drillvault) | `+sEaf1U9ty2UnjZoucwivvlsQZNO2ge0YJNmzB5LJxE=` |
| 33 | 1868990 | 2026-12-15 03:39:31 | [`p/A/vaultcore`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/vaultcore) | `WLHvVX3QjkhwU10liA3PFnJ6Vzy6iARXDZqFeC7B370=` |
| 34 | 1869179 | 2026-12-15 03:51:56 | [`p/A/bip32proof`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/bip32proof) | `5XL0xXgUh3hdOoSOfZKBuZgnv4Uh9VZxtsSWczRs1Ag=` |
| 35 | 1869205 | 2026-12-15 03:53:31 | [`p/A/coalcore`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcore) | `Ld8EJl3jX3lrIkyekgOmQK1C5pijZY+GnMxG8H8Ff5I=` |
| 36 | 1869206 | 2026-12-15 03:53:35 | [`r/A/coalcanary`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary) | `qVEwN6VQD1y1y34ZaKqlJGKpE1ztMN4A22eQa982i0g=` |
| 37 | 1869225 | 2026-12-15 03:54:43 | [`r/A/coalmine`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine) | `mFtdmpAq1FQomFJMtHW+tH3BMAJUxjnAGI6bE9b62Ho=` |
| 38 | 1869226 | 2026-12-15 03:54:47 | [`r/A/coaldrill`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill) | `AeNiRKrVFQr/N5fjw2id3fUQ7bbjoZgbztNHlD+Ais0=` |
| 39 | 1870765 | 2026-12-15 05:31:11 | [`p/A/qrc`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/qrc) | `/rAgvwyEmXQQdQpCLRbRSEQPvtvUwdy7gFZKpPCeVTY=` |
| 40 | 1870777 | 2026-12-15 05:31:51 | [`p/A/coalcore3`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcore3) | `AakBfdubmZd6giiQQSVFUqr8inIye68XlmjVjWG7K2U=` |
| 41 | 1870787 | 2026-12-15 05:32:28 | [`r/A/coalqrc`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalqrc) | `9bnXiZ09/egrkV8QwEICm5KqzknXtuQ5hizckcw+L6M=` |
| 42 | 1870798 | 2026-12-15 05:33:06 | [`r/A/coalcanary3`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3) | `bcKKQIjLJUUJm22Po5PovSPknP7mfKNkNKAw/p5ghJ8=` |
| 43 | 1870808 | 2026-12-15 05:33:43 | [`r/A/coalmine3`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalmine3) | `G+to7ztuvHy63VhJpbhjssINn7wI/2yjQglfPbqEezM=` |
| 44 | 1870826 | 2026-12-15 05:34:55 | [`r/A/coaldrill3`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaldrill3) | `yDQ1dyr/x6Q6pV9wx0QrFjtwAonUS526KNscuVg6XpU=` |
| 45 | 1870836 | 2026-12-15 05:35:31 | [`r/A/coaltipjar`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltipjar) | `DXrwTv5NwfiDxdMNz7ypgnRdRN6DWwIWnT0iBs3wcQo=` |
| 46 | 1891251 | 2026-12-16 02:31:50 | [`p/A/lamport2`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/lamport2) | `O1OWM0EP2oyzF9XrD2LgWdrvTwJJwasISvX14cBqj9w=` |
| 47 | 1891253 | 2026-12-16 02:31:56 | [`p/A/vaultcore4`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/vaultcore4) | `qpDfnDfRrGxJ3+O5kt0bjL/aUtWSSA7KSHTLpXrBIMU=` |
| 48 | 1891925 | 2026-12-16 03:13:12 | [`p/A/sealcore`](https://onyx.testnets.gno.land/p/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/sealcore) | `MdO0nb2ghtBwuEZY1vkwQCYQ2Y4A9lbBp/Z1NZaevMQ=` |
| 49 | 1891935 | 2026-12-16 03:13:50 | [`r/A/coalseal`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalseal) | `hl+mFbUGRYmVisb1G6G2uBjPbNAJPH0rdSFJQqLjEZ4=` |
| 50 | 1891946 | 2026-12-16 03:14:27 | [`r/A/coalvault`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault) | `WEXHpINCvE17N8RduXMKKGgyJz7cQfBf74GSP7U68qY=` |
| 51 | 1891948 | 2026-12-16 03:14:34 | [`r/A/coaltips`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coaltips) | `I4zy2JaL8inMwL4ZyS6qNCYueI6BqxST0405mIszOc8=` |
| 52 | 1897223 | 2026-12-16 08:40:22 | [`r/A/coalkeys`](https://onyx.testnets.gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalkeys) | `DeQe+BjwGAtza6R6t3ZDjmOt+7f+EMEQCRI9Cevl5Uw=` |

`A` = `g1ae4tram78uupm0zteed05hdq88f49sg52t5a26`.

## Where the current Coalmine packages first appear

The nine packages the verifier compares (`gno/`): `p/lamport2`, `p/bip32proof`, `p/sealcore`, `p/vaultcore4`, `r/coalseal`, `r/coalvault`, `r/coaltips`, `r/coalkeys`, `r/coalcanary3`. Their mainnet rows are in the first table. The mainnet deploys start on 2026-12-15 (block 2297335); the same account was building the earlier versions of these packages on Onyx from 2026-12-14 (block 1865042, `lamport`) and had deployed unrelated test packages there from 2026-12-10.

## Re-check it yourself

```
curl -s "https://rpc.gno.land/tx?hash=0x<hash as hex>"      # the transaction, with its height (hex of the base64 hash above)
curl -s "https://rpc.gno.land/block?height=<height>"                                              # the block header time
node tools/verify/verify.mjs                                                                      # deployed source = repository source
```
