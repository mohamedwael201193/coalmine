# Coalmine watch

A provisional seal made by a thief becomes final after about 24 hours (21,600 blocks) unless the owner answers it with the seed proof. This tool reads your account from the chain and tells you, in plain English, when something changes, so you notice in time. It runs without a server of ours and without a sign-up.

It reports: a new seal, a seal that was replaced, a tier change, a new refused withdrawal attempt, new pending withdrawals, and a provisional seal that is about to become final. Each message says what happened and links to the take-back page (`/app/rescue`) with the block and the time to act before.

```
node tools/watch/watch.mjs --addr g1... [--net mainnet|onyx] [--ntfy <topic>] [--state <file>]
```

Node 18 or newer, no packages. `--net` is `mainnet` (default) or `onyx` (testnet). `--state` is the file where the last reading is kept (default `coalmine-watch-<addr>-<net>.json`); the first run reports the current state, later runs report only changes. If the node cannot be reached the run says so, keeps the old state and exits 0.

## Three ways in

### a) Phone push, with the tab closed
1. Install the **ntfy** app (Android, iOS) and subscribe to a long random topic, for example `coalmine-` plus 32 random letters and digits. The site makes one for you under Watch this account, Get alerts on your phone.
2. Fork this repository on GitHub. Copy `tools/watch/coalmine-watch.yml` to `.github/workflows/coalmine-watch.yml` in the fork.
3. In the fork, Settings, Secrets and variables, Actions: add variables `COALMINE_ADDR` (your `g1...` address) and `COALMINE_NET` (`mainnet` or `onyx`), and the secret `NTFY_TOPIC` (your topic).
4. Open the Actions tab, enable workflows, and run **coalmine-watch** once with Run workflow. From then on it runs about every 10 minutes.

### b) Run it on your own computer
```
node tools/watch/watch.mjs --addr g1... --net mainnet --ntfy <topic>
```
For a cron job every 10 minutes: `*/10 * * * * cd /path/to/coalmine && node tools/watch/watch.mjs --addr g1... --ntfy <topic>`. Leave out `--ntfy` to only print.

### c) The site's watch panel
Under Watch this account on the site. It checks every 30 seconds and shows a browser notification, but only while that tab is open.

## Honest limits
- ntfy.sh topics are public to anyone who knows the name. Use a long random one and do not share it. Messages contain your address and block numbers, never keys.
- GitHub's scheduled runs can start several minutes late, and GitHub pauses schedules in a repository with no activity for 60 days. Option (b) on an always-on machine is more punctual.
- Nothing here can act for you. It only tells you. Taking the account back is done on the site, with your seed, on your device.
- It watches the public chain through `rpc.gno.land` (or the Onyx testnet RPC). If that node is down, the run is skipped, not reported as safe.
