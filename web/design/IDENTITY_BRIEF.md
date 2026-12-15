# Coalmine identity brief (redesign v2)

## The one idea
"My key is public. My coins are not." Everything on the site shows a published key being used by a thief, the realm refusing, and the owner rescuing the coins. The visual metaphor is a coal mine: a dark coal face where the dangerous thing (the key) is out in the open, a pale limestone ground where work happens, and the canary that sings while the mine is safe.

## Surfaces
| Role | Token | Value |
|---|---|---|
| Coal face (hero, dark bands, sidebar, receipts) | `--cm-coal` | #101214 |
| Raised coal | `--cm-coal-2` | #1a1d21 |
| Ground (page) | `--cm-ground` | #e4e8e0 with a 48 px grid (`--cm-ground-grid`) |
| Cards | `--cm-surface` | #ffffff |
| Ink | `--cm-ink` | #111315 |
| Muted ink | `--cm-mute` | #474d46 (7.9:1 on white) |
| Canary fill (ink text only) | `--cm-canary` | #ffcf33 |
| Held / refused theft | `--cm-held` on `--cm-held-bg` | #1d7349 on #e1f2e8 |
| Thief | `--cm-thief` on `--cm-thief-bg` | #b0271e on #fbe5e2 |
| Waiting | `--cm-wait` on `--cm-wait-bg` | #855600 on #fff0cf |

Every solid colour is a token in `src/styles/base.css`. A few rules use translucent overlays of coal, white or canary (scrims, glows, hover tints); the favicon SVG and the `theme-color` meta carry their own hex values.

## Type
- Display: Archivo Variable, width 112, weight 720. Page titles, hero, big numbers.
- Body: IBM Plex Sans Variable, 16 px minimum, 1.55 line height.
- Bytes, addresses, commands: IBM Plex Mono.
- No tracked capitals, no eyebrows, no middle dots in copy (the tour progress "3/8 · Sign it" is the one specified exception).

## Truth tags
Every number or picture carries one of four tags: Live (read from the chain just now), Recorded (from a past transaction, with its hash), Illustration (a drawing or practice key), Waiting (the realm is not deployed on this network yet). Waiting is never counted as a pass.

## Motion
- Easing `--cm-ease` (cubic-bezier(0.16, 1, 0.3, 1)); never `transition: all`.
- Action theatre for every on-chain call and relayer call: named stages driven by real events only, minimum 420 ms per stage, elapsed seconds, a stamp and a receipt, a failure with a next step, and an unknown outcome that offers a check, never a resubmit.
- Reduced motion: transforms collapse to fades; the mechanism line draws instantly.
- Boot shell in `index.html` is removed after two animation frames once React has painted.

## Layout
- Landing: hero (H1 on two lines, one sub, exactly two doors: Try to steal it, Open the app), figures, mechanism, two outcomes, Hall of Thieves, canary, proof, FAQ, footer.
- App: coal sidebar with five sections (Overview, Vault, Rescue, Activity, Canary) and sub-tabs in the URL; tablet rail; phone top bar, drawer and bottom nav; Back to site always present.
- Try: eight chapters with progress, segmented bar, rail, Back and Next, arrow keys, chapter in the URL hash, Open the app door always visible.
- Judges: summary first (live receipt of checks run in the browser), three stops, then commands, realms, transactions and measured bounds as tabs in the URL hash.

## Figures, art and backgrounds (second pass)

- Figures are hairline isometric plates: one ink stroke weight, flat faces, captions in the corners, a live readout bottom right. Every key drawn in a figure does something real or says plainly that it is drawn.
- Generated art sits only on coal bands and behind a scrim, never under body text without one. Canary yellow stays the one accent.
- WebGL backgrounds mount when their band is near the viewport and the browser is idle, and never with reduced motion. Without them the band keeps its coal texture.
