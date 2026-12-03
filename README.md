# NIH Chest X-Ray Explorer

An interactive web prototype for exploring the **NIH ChestX-ray14** metadata (`Data_Entry_2017.csv`: 112,120 images from 30,805 patients). It follows the final decisions and sketches in the BMI 706 Progress Book. Only the metadata is used; no X-ray images are loaded.

**Live site:** https://wenjing24.github.io/nih-cxr-explorer/  
**Repository:** https://github.com/Wenjing24/nih-cxr-explorer

| # | Page | What it shows | Unit |
|---|------|---------------|------|
| 1 | Overview | Patients by recorded gender, patients by age, patients by number of images (linear scale), images by view position, how often each finding occurs | patients / images (labelled on each chart) |
| 2 | Variables vs. complexity | Number of findings per image by view (PA = solid line with circles, AP = dashed line with triangles), age × complexity (100% stacked), mean findings by age, images per patient by age (colour = mean findings), and, for “how does the number of images relate to findings?”: **14 small multiples** showing each finding’s share by image-count group (1 / 2–3 / 4–9 / 10–19 / 20+; share of images or patients; sorted by rise) | images / patients |
| 3 | Finding co-occurrence | Interactive **UpSet plot** for 1–14 findings: exact-combination columns with dots coloured by finding, a tick for the count expected if findings were independent, per-finding totals, and a conditional bar chart (“given Infiltration and Atelectasis, % with each other finding”, with overall-rate ticks and ×lift) driven by a clicked column or finding | images **or** patients (toggle) |
| 4 | View position (AP/PA) | 100% stacked AP/PA bars for all 14 findings + No Finding, with [n] image counts and the overall AP share; full dataset, no filters | % of images |

Page 3 has **filters** (any of the 14 findings, recorded gender, view position, age range). They are remembered while you switch pages and written to the URL, so a reload or a shared link restores them. The other pages show the full dataset.

After user testing, the earlier “Findings by age & gender” and “Images per patient” pages were removed. The task “How does the number of images for a patient relate to their findings?” is now answered by the last chart on page 2.

Colour: AP images come from sicker (often supine/portable, inpatient) patients, so AP is drawn in a warm red-orange and PA in a calm slate blue. The pair is colour-blind safe, and line charts also use different marker shapes.

## Install and run from a clean clone

You need **Git**, **Node.js 18 or newer** (developed with Node 22.11.0 / npm 10.9.0; `.nvmrc` says 22), and, only if you want to regenerate the data, **Python 3.8–3.11** (developed with 3.8.18; the pinned pandas 1.5.0 has no packages for newer Python versions).

1. Clone the repository and enter it:
   ```bash
   git clone https://github.com/Wenjing24/nih-cxr-explorer.git
   cd nih-cxr-explorer
   ```
2. Install the exact dependency versions from the lockfile (`package.json` pins exact versions and `package-lock.json` pins the whole tree):
   ```bash
   npm ci
   ```
3. Start the development server and open the printed address (normally http://localhost:5173):
   ```bash
   npm run dev
   ```
   The preprocessed data file `public/data/images.json` is committed, so the app runs without downloading anything else.
4. Optional, build the static site and serve it locally:
   ```bash
   npm run build      # type-checks, then writes the site to dist/
   npm run preview    # serves dist/ at http://localhost:4173
   ```

To check out a tagged release instead of the latest code, run `git checkout v0.1` (or `v0.2`) after step 1, then continue with step 2.

## Obtaining and preparing the data

The app reads one derived file, `public/data/images.json` (about 2 MB). It is already in the repository. You only need the steps below to rebuild it from the original source.

1. **Download the metadata.** Get `Data_Entry_2017.csv` from the NIH Clinical Center's ChestX-ray14 release ([NIH Box folder](https://nihcc.app.box.com/v/ChestXray-NIHCC)) or the [Kaggle mirror](https://www.kaggle.com/datasets/nih-chest-xrays/data). Only this CSV is needed (about 7.9 MB, 112,120 rows), not the 42 GB of images. The file we used has MD5 `2528009b0d96b19d4de60debedd8ded6`.
2. **Place it next to the repository folder** (the default path is `../Data_Entry_2017.csv`), or pass its path explicitly in step 4.
3. **Install the pinned Python packages** (a virtual environment is recommended):
   ```bash
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r preprocess/requirements.txt
   ```
4. **Run the preprocessing script:**
   ```bash
   npm run preprocess                                  # uses ../Data_Entry_2017.csv
   # or: python3 preprocess/preprocess.py path/to/Data_Entry_2017.csv
   ```
   This writes `public/data/images.json` (the app's data) and `tests/reference.json` (independent pandas results the unit tests compare against). The CSV itself is only read, never modified.

## Data handling

* The original CSV is **only read**. `preprocess/preprocess.py` (pandas) writes a compact column table to `public/data/images.json`. Each image's 14 findings are stored as a bitmask, and patient IDs are mapped to an index.
* Recorded ages above 100 (16 images, with values 148–414) are data-entry errors and are treated as **missing**. They are included while the age filter covers its full range and excluded once you narrow it. The UI says this.
* The data has no missing gender or view values, but the code handles them (`-1`).
* Patient-level age (pages 1–2) is the age at the patient's earliest image with a plausible age.
* Empty selections and filter combinations with no matches show explanatory empty states.


## Architecture overview

The app is a static single-page application: React 18 + TypeScript for the interface, D3 v7 for scales, axes and shapes, and Vite for development and bundling. There is no server; everything is computed in the browser from one preprocessed JSON file.

### Main components

* **`preprocess/preprocess.py` (pandas):** reads `Data_Entry_2017.csv`, cleans it (implausible ages become missing, labels are split into 14 findings), and writes a compact column-oriented table. Each image's 14 findings are packed into one 14-bit mask; patient IDs become integer indices. It also writes `tests/reference.json`, computed with pandas along different code paths, which the unit tests compare against.
* **`src/lib/data.ts`:** `loadDataset()` fetches `data/images.json` and `toDataset()` turns it into typed arrays (`pid`, `age`, `sex`, `view`, `mask`, `nFindings`, …), one entry per image.
* **`src/lib/compute.ts`:** pure aggregation functions over those arrays, for example `filterImages`, `vennCounts` and `combinations` (UpSet columns), `expectedCount` (count if findings were independent), `conditionalGiven` (the “Given …” panel), `complexityByView`, `findingsByImageCount`. They take image indices plus a unit (images or patients) and return plain numbers, so they are easy to test.
* **`src/lib/filters.ts`:** the filter model (findings, gender, view, age range) and its conversion to and from the URL query string.
* **`src/App.tsx`:** loads the data, holds the filter state, does hash-based routing between the four pages, and keeps the URL in sync.
* **`src/pages/*.tsx`:** one component per page (`Overview`, `Complexity`, `Cooccurrence`, `ViewPosition`). Each page calls the compute functions inside `useMemo` and renders its charts.
* **`src/components/`:** shared building blocks: `chart.tsx` (axes, tooltip provider, legend, card, segmented control, responsive width hook), `BarChart.tsx`, and `FilterPanel.tsx`.
* **`src/theme.ts`:** shared colour encodings (AP/PA colours and marker shapes, one fixed colour per finding).

### Data flow

```
Data_Entry_2017.csv
   │  preprocess/preprocess.py (pandas, run once, offline)
   ▼
public/data/images.json  ──(also)──►  tests/reference.json (pandas results for tests)
   │  fetch + toDataset()                  (src/lib/data.ts)
   ▼
Dataset (typed arrays, one row per image, findings as bitmasks)
   │  filterImages(filters)                (src/lib/compute.ts; co-occurrence page only)
   ▼
image indices ──► aggregations (counts, combinations, conditional shares, …)
   │  React state + useMemo                (src/pages/*.tsx)
   ▼
D3 scales/shapes rendered as SVG, tooltips, linked panels
```

Filtering and aggregation run in the browser on every interaction. With 112,120 images this is fast enough for interactive use, so no server or precomputed data cube is needed.

### How the views are linked

* **Navigation and URL.** The four pages are tabs with hash routes (`#/overview`, `#/complexity`, `#/cooccurrence`, `#/view-position`). The co-occurrence filters are written to the URL query (e.g. `#/cooccurrence?f=Infiltration,Effusion&sex=F`), so a reload or shared link restores the same view, and the filters are kept while you visit other tabs.
* **Filters → charts (co-occurrence page).** The filter panel selects the findings and the subset of images; the UpSet plot, its captions and the conditional panel all use that same subset and the same Images/Patients unit.
* **UpSet ↔ conditional panel.** Clicking an UpSet column pins it and turns the panel below into “Given these findings, how often is each other finding present?”; clicking a finding name on the left does the same for that single finding. Hovering a finding row colours the bars of every column that contains it.
* **Overview and detail on the complexity page.** Hovering the small values on the right of the view-position line chart opens a magnifier with exact counts; the page's note links to the View position page for per-finding detail.
* **Consistent encodings across pages.** Each finding keeps the same colour everywhere (UpSet dots, conditional bars, small multiples), and AP/PA keep the same colours and marker shapes on every page, so the views read as one system.

## Tests

```bash
npm test                  # 59 unit tests: TypeScript aggregations (incl. all 800 UpSet combinations, expected counts, conditional panel, findings by images per patient) vs. independent pandas results
npx playwright install chromium
npm run build && npm run e2e   # 60 browser checks on desktop + phone widths, screenshots in tests/screenshots/
```

## Deploying to GitHub Pages

The repository includes `.github/workflows/deploy.yml`. On every push to `main` it installs with `npm ci`, runs the unit tests, builds the site and publishes it.

1. Create an empty **public** repository on GitHub, e.g. `nih-cxr-explorer`.
2. `git remote add origin https://github.com/<you>/nih-cxr-explorer.git && git push -u origin main`
3. On GitHub, go to **Settings → Pages → Build and deployment → Source: GitHub Actions**. If the first run started before this was set, re-run it from the Actions tab.
4. The site is published at `https://<you>.github.io/nih-cxr-explorer/`. The build uses relative paths, so any repository name works.

## Releases

* **v0.1:** the prototype used in our user study (six tabs: overview, complexity, co-occurrence UpSet, findings by age & gender, images per patient, view position).
* **v0.2:** the final version after the user study (tabs 4 and 5 removed; UpSet refined with finding-coloured dots, expected-if-independent ticks and a linked “Given …” panel; “does each finding rise with the number of images?” small multiples on the complexity page).

See https://github.com/Wenjing24/nih-cxr-explorer/releases and https://github.com/Wenjing24/nih-cxr-explorer/tags.

## AI use statement

We used **Claude Code** (Anthropic's coding agent, running Claude Opus models) throughout the implementation. It wrote most of the code in this repository from our Progress Book design and our instructions: the pandas preprocessing script, the React/TypeScript/D3 application, the unit and browser tests, the GitHub Pages workflow, and this README, including the license list generator. It also suggested design refinements, which we accepted, changed or rejected (for example, the expected-if-independent ticks were kept, and an “at least” mode for the UpSet plot was tried and dropped). It checked its own numbers against pandas and took screenshots to review layouts.

Our team defined the tasks, data abstraction and sketches, ran the user study, and made all design decisions about what to keep, change or remove. We reviewed the resulting charts and numbers.

No instruction files for coding agents (such as `CLAUDE.md` or `AGENTS.md`) were used in this project; the agent worked from the Progress Book and our conversational instructions.

## Third-party libraries and licenses

Only open-source libraries are used. Direct dependencies:

| Library | Version | License | Purpose |
|---|---|---|---|
| react, react-dom | 18.3.1 | MIT | user interface |
| d3 | 7.9.0 | ISC | scales, axes, shapes, colour scales |
| vite | 5.4.11 | MIT | dev server and bundler (development) |
| @vitejs/plugin-react | 4.3.4 | MIT | React support for Vite (development) |
| typescript | 5.6.3 | Apache-2.0 | type checking (development) |
| vitest | 2.1.8 | MIT | unit tests (development) |
| jsdom | 25.0.1 | MIT | DOM for unit tests (development) |
| playwright | 1.49.1 | Apache-2.0 | browser tests (development) |
| @types/d3, @types/react, @types/react-dom, @types/node | 7.4.3, 18.3.12, 18.3.1, 22.9.0 | MIT | TypeScript type definitions (development) |
| pandas | 1.5.0 | BSD-3-Clause | data preprocessing (Python) |
| numpy | 1.22.4 | BSD-3-Clause | data preprocessing (Python) |

The full list of all 277 npm packages (including transitive dependencies) and the Python packages, each with its license, is in [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md). Regenerate it with `npm run licenses` after `npm ci`.

## Data source and citation

NIH ChestX-ray14: [original download site](https://nihcc.app.box.com/v/ChestXray-NIHCC), courtesy of the **NIH Clinical Center**.

> X. Wang, Y. Peng, L. Lu, Z. Lu, M. Bagheri, R. M. Summers. "ChestX-ray8: Hospital-scale Chest X-ray Database and Benchmarks on Weakly-Supervised Classification and Localization of Common Thorax Diseases." *IEEE CVPR*, 2017, pp. 3462–3471. doi:10.1109/CVPR.2017.369

The finding labels were text-mined from radiology reports and are imperfect. This is a course prototype and is not for clinical use.
