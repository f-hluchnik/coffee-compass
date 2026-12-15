# Coffee Compass

A small app for dialling in pour-over coffee. Enter what you brewed, how long it took and how it tasted; it says
what to change for the next cup, and shows that move on an extraction map. Plain HTML, CSS and JavaScript:
no build step, no dependencies, no external requests. No refractometer needed.

## Deploy to GitHub Pages

1. Push the contents of this folder to a GitHub repository (branch `main`).
2. Settings → Pages → **Source: GitHub Actions**.
3. On every push the workflow runs the tests and publishes `docs/`. URL: `https://<user>.github.io/<repo>/`.

Without Actions: Settings → Pages → *Deploy from a branch* → `main` / `/docs`.

## Run locally

```bash
npm test      # unit tests and a strict fake-browser test of the whole app (Node 20+)
npm start     # http://localhost:8080 (ES modules do not work over file://)
```

## How to use it

0. **Recipes:** each card is one recipe with its own brew, taste and map. Tap a card to switch, **+ New** to start another, and rename, duplicate or delete the active one. Everything is stored in your browser only.
1. **What you brewed:** grind, temperature, ratio, water, pours, stirring, roast.
2. **How did it go:** brew time in minutes and seconds (optional; the usual V60 range is 2:45–3:30, changeable under Fine-tune), taste, strength.
3. **Next cup:** a recommended change and, where there is one, an alternative. Pick one, not both.
4. **I'll brew this next** makes it your brew and clears the feedback, ready for the next tasting.

| You say | First suggestion |
|---|---|
| Too sour | Grind finer (or hotter water). If it was also slow: hotter water, not finer. |
| Too bitter | Grind coarser (or cooler water). If it was also fast: cooler water first. |
| Both (sour and bitter, or dry) | Grind a bit coarser or pour more gently. |
| Good | Keep it. If the time is off: move grind and temperature together. |
| Too weak / strong | Change the dose; grind or temperature keeps extraction in place. |

**Sharing:** the Share button makes a short link (a code, not meant to be read) that contains the recipe, its water, brew time and taste, and your notes if you tick the box (after the `#`, which browsers never send to a server, so nothing is uploaded). Paste it into a notes app or a message and it is your recipe, whatever happens to the browser storage. Whoever opens it gets a new card; their own cards are untouched, and they can switch back at any time or Undo. They brew it, taste it, and their own taste then calibrates the map.

The map's axes are grind and temperature. Drag the dot to try other settings; the text says how to cancel the effect.
Dose, pours, stirring and roast are drawn as an equivalent grind.

## Code

```
docs/
  index.html, css/style.css
  js/
    model.js      the extraction model, pure math
    advice.js     taste, brew time and strength → the next cup
    recipe.js     what a recipe card holds, and its validation
    share.js      a recipe as a link, and back
    store.js      cards, state, persistence and the rules that change them (no DOM)
    units.js      grind as clicks or microns
    chart/        the map as SVG strings
    ui/           theme and tiny DOM helpers
    main.js       rendering and events
test/             model, advice, chart, whole-app (strict fake DOM), CSS and privacy tests
test-helpers/     the fake DOM (children behave like HTMLCollection; unknown element ids throw)
```

## Model

```
θ  = θ0 + b·(T − 93) − s·ln(d / 620) + c_r·(ratio − 16) + c_p·(pours − 3) + c_s·(stirring − 1) + roast
EY = 28 · (1 − exp(−exp θ))
```

- Directions are well supported; magnitudes are estimates (`docs/js/model.js`, constants `P`).
- There is no asymptote at 100 °C. Extraction approaches a ceiling, so the same change adds less the higher extraction already is.
- Clogging is not a drop in extraction: average extraction keeps rising with a finer grind, it just becomes uneven.
  That is why it is a marked zone with an adjustable limit.

## Privacy

The app sets no cookies, has no analytics and makes no network requests (a test guards this). It stores your settings and
theme in the browser's localStorage, on your device only. The site host (GitHub Pages) logs visitors' IP addresses for security,
per GitHub's documentation.

## Colours

The whole palette lives in the `:root` block at the top of `docs/css/style.css`. The interface is neutral; colour is used
only for the data on the map (sour, balanced, bitter) and for what you control (the accent).

## Sources

- Batali, Ristenpart, Guinard (2020), Sci. Rep. 10, doi:10.1038/s41598-020-73341-4: at equal TDS and extraction, brew temperature (87–93 °C) has little effect on taste.
- Frost et al. (2020), J. Food Sci. 85: higher TDS is more bitter and acidic, lower TDS is sweeter.
