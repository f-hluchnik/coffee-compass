# Coffee Compass

A small interactive app for filter coffee. Say what you want from your cup (stronger, weaker, more acidic,
less acidic, sweeter) and it works out what to change (grind, temperature, dose, stirring or pours) and what to
compensate so that extraction stays the same. Plain HTML, CSS and JavaScript: no build step, no dependencies,
no external requests. No refractometer needed.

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

- **Reset** (and a click on the page title) brings back the defaults: light roast, 94 °C, 22 clicks, 1:15, 300 g water, 3 pours with a swirl. It clears the taste and the goal, keeps your fine-tuning, and offers Undo for a few seconds.
- Set the sliders to what you brew and press **Save as my current brew**. The card collapses to one line; **Edit** opens it again.
- Every setting moves in real steps (dots under each slider). Grind is in Comandante C40 clicks (about 30 µm each, changeable under Fine-tune) with microns next to it. Water is a number field with − and + buttons. Pours and stirring live in a collapsed *Pouring technique* section.
- Say how that coffee tastes. Without measurements this anchors the map to your palate. The taste belongs to the brew you tasted: when you adopt an untasted plan as your current brew, the taste is cleared but the map stays where it is. Taste the new brew and set it again to re-anchor.
- Goals are two dials: Weaker | Stronger, and Less acidic | Sweeter | More acidic. Acidic and bitter are one dial (extraction), so there is no separate "less bitter" goal. Sweeter sits in the middle: sweetness peaks mid-band. It also weakens the brew slightly, but never below a floor (TDS about 1.15%), so repeated use converges.
- Pick a goal to get up to three options with concrete numbers. Hover to preview on the map, **Use in plan** applies one and **Undo** reverts it.
- Or move the plan yourself (sliders, dragging the dot, arrow keys). The sentence under the map says what to adjust to keep the extraction of your current brew.
- On a phone, once the map scrolls out of view a small copy stays pinned at the top; tap it to jump back.
- **Details** (switch, top right of the map) adds contour labels, the numbers and a rule of thumb for trading grind against temperature.

### Reading the map

The map shows the field of your *current brew's* settings. Grind and temperature are its axes. A change of dose,
pours, stirring or roast cannot be drawn on those axes, but every one of them acts like a grind move (they all enter the
model additively, so they rescale the grind axis). The plan is therefore drawn at its **equivalent grind**, and a small
tag says so. Dragging the dot converts back to the plan's real grind.

## Code

```
docs/
  index.html, css/style.css
  js/
    model.js      the extraction model, pure math (+ shift: other settings as an equivalent grind)
    taste.js      taste anchors and the plain-language profile of an extraction level
    goals.js      what each goal means (extraction and strength targets)
    advisor.js    goals → options, compensation, rule of thumb
    units.js      grind as clicks or microns
    store.js      state, persistence and the rules that change it (no DOM)
    chart/        the map as SVG strings: geometry, static layer, overlay, and the DOM glue
    ui/           rendering of controls, options and readout; theme; tiny DOM helpers
    main.js       wires events to the store's actions and renders
test/             unit tests, store tests, chart tests, CSS guards, whole-app tests in a strict fake DOM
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
