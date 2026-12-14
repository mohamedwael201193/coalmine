# Image prompts (text-free backdrops only)

The site is fully functional without any image; nothing references a missing file. Generate these, convert to WebP (`cwebp -q 82`, max width 1600 px, under 180 KB) and drop them in `web/public/`. Then add the file name to the matching CSS custom property listed under each prompt (`--cm-img-stage`, `--cm-img-cta`) in `src/index.css`.

Never generate UI screenshots, key diagrams or anything containing letters or numbers.

## 1. `public/stage-bg.webp`: dark stage backdrop (CSS var `--cm-img-stage`), 16:9
Create a seamless, edge-to-edge dark coal-seam rock face texture for a web section backdrop. Palette locked strictly to #0D0C0A, #1A1814, #2A261F with a very small amount of warm amber #D98A1F caught as a thin mineral vein catching a lamp. Subtle directional rim light from the upper left, matte anthracite grain, horizontal sedimentary strata, calm negative space in the centre for high-contrast overlay typography. STRICTLY NO text, no letters, no numbers, no UI cards, no logos, no watermarks, no purple or blue neon, no figures, no machinery.

## 2. `public/cta-bg.webp`: closing card backdrop (CSS var `--cm-img-cta`), 16:9
Create a seamless pale-paper relief texture of a hand-engraved mine section: faint contour lines of strata and one vertical shaft, rendered as embossed grey-brown linework on warm cream paper. Palette locked strictly to #F3EFE5, #E6E0D0, #CFC7B2, a single hairline of #D98A1F. Soft top-left light, tactile fibre grain, plenty of empty space for overlay text. STRICTLY NO text, no letters, no numbers, no logos, no watermarks, no people, no gradients, no purple or blue.

## 3. `public/og.png`: social card, 1200x630 (not referenced by the app; for the user's post)
Text-free. A single vertical mine shaft cut through layered cream and charcoal strata, seen straight on like an engraving, with one small amber lamp glowing at the bottom of the shaft. Palette #F3EFE5, #14130F, #D98A1F. Flat, editorial, matte, lots of calm empty space on the left third for the user to add the title in a design tool. STRICTLY NO text, letters or numbers inside the image, no neon, no 3D render, no gems.
