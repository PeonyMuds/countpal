# CountPal

**A one-stop toolbox for bulk RNA-seq count matrices — pure front-end, no server, no R, no Python.**

CountPal is a collection of small, focused web tools for handling bulk RNA-seq
count matrices (rows = genes, columns = samples). Everything runs **entirely in
your browser**: upload a CSV/TSV matrix, clean it, convert it, filter it, and
draw figures from it. No data ever leaves your machine.

中文说明：CountPal 是一套纯前端的 bulk RNA-seq 计数矩阵工具箱，由若干分工明确的小工具组成（清洗 / 换算 / 差异筛选 / ID 重命名 / 筛选 / 绘图）。所有计算都在浏览器本地完成，数据不上传服务器，无需安装 R 或 Python。

---

## Try it online

You do not have to install anything — a live version is running at:

**<https://swei.website/tools/countpal/>**

中文说明：项目已部署在 <https://swei.website/tools/countpal/>，可直接在线使用。

The project is also open-sourced at:

**<https://swei.website/tools/code/charcoalez.html>**

中文说明：项目源码亦公开于 <https://swei.website/tools/code/charcoalez.html>
（CharcoalEZ 代码归档页，条目为 `CountPal_BulkRNASeq_ToolKit`）。

---

## Quick start

**Option A — no install at all:** open `index.html` in any modern browser
(double-click it). Everything works offline.

**Option B — serve it locally** (recommended if you use the browser's file
upload APIs, which some browsers restrict on `file://`):

```bash
# any static server works
python -m http.server 8000
npx serve .
```

Then open <http://localhost:8000/>.

**Option C — host it free:** drag the `countpal/` folder onto
[Netlify Drop](https://app.netlify.com/drop), GitHub Pages, Cloudflare Pages,
or Vercel. No build step, no dependencies.

---

## The toolbox

| Tool | Purpose | Page |
| --- | --- | --- |
| **TidyPal** | Data preprocessing — spreadsheet-style editing, insert/delete rows & columns, drop empty rows and duplicate row names, trim whitespace, pick row names from Gene ID / Symbol columns, bulk-rename samples | `app_tidypal/index.html` |
| **QuantPal** | Numeric conversion — raw counts / CPM / TPM / FPKM where the math actually supports it; built-in human & mouse Ensembl length maps; low-expression filtering | `app_quantpal/index.html` |
| **DEGPal** | Differential gene screening — one-vs-rest jackknife on a TPM matrix, with support / fold-change / direction / pseudo-count controls | `app_degpal/index.html` |
| **EnsemblPal** | Gene identifier remapping — ENSG / ENSMUSG → Gene Symbol using the bundled biomaRt and org.*.eg.db tables, fully offline | `app_ensemblpal/index.html` |
| **FilterPal** | Gene & sample filtering — keep exactly the GOIs / samples you need, with alias-aware matching and a filtered-result preview | `app_filterpal/index.html` |
| **HeatPal** | Heatmap drawing — log transform, row Z-score / 0–1 scaling, sorting, row & column clustering, dendrograms, custom gradients, PNG export at your chosen DPI | `app_heatpal/index.html` |
| **ClusterPal** | Hierarchical clustering — independent row/column clustering, four distance metrics, average / complete / single linkage, tree cutting by *k*, cluster membership export | `app_clusterpal/index.html` |
| **VennPal** | Venn diagram drawing — counts mode (regions scaled to your numbers) or elements mode (smooth convex outline), SVG export | `app_vennpal/index.html` |

Start at the hub (`index.html`) to see each tool's page, its inputs and its
outputs. The user guide lives in `help.html`.

### Typical workflows

* **GOI heatmap** — TidyPal → QuantPal → EnsemblPal → FilterPal → HeatPal
* **DEG screening** — TidyPal → QuantPal → EnsemblPal → FilterPal → DEGPal
* **DEG clustering** — DEGPal (exported DEG matrix) → ClusterPal

---

## Repository layout

```
countpal/
├── index.html                  # hub / entry page
├── help.html                   # user guide
├── README.md                   # this file
├── LICENSE                     # MIT
├── app_tidypal/                # one folder per tool
├── app_quantpal/
├── app_degpal/
├── app_ensemblpal/
├── app_filterpal/
├── app_heatpal/
├── app_clusterpal/
├── app_vennpal/
├── assets/icons/               # logos
├── css/                        # hub + shared interface styles
├── js/                         # shared interface logic + i18n
├── maps/                       # gene length / symbol / pseudogene maps
└── countpal_0.2.3_legacy/      # archived previous release (see below)
```

### `countpal_0.2.3_legacy/`

The previous release (v0.2.3) of the single-page CountPal app is kept here for
reference and for reproducing older analyses. It is **not** the current
toolbox and is not linked from the hub. Its entry point is
`countpal_0.2.3_legacy/index.html` (with `tab1.html` – `tab4.html` and
`row-editor.html`).

Files and folders whose names begin with a dot (`.sample`, `.tools`,
`.ARCHITECTURE.md`, `.RData`, `.Rhistory`, …) are internal working files and
are intentionally excluded from this GitHub copy.

---

## Input format

A plain CSV or TSV matrix, one gene per row, one sample per column. The first
column holds row names (typically Ensembl gene IDs such as `ENSG00000000003`),
and an optional `Length` column is used by TPM / FPKM conversion:

```csv
Geneid,1-TB-1_S65_L006,1-TB-2_S66_L006,...,Length
ENSG00000000003,782,653,1009,...,4720
ENSG00000000005,0,0,0,...,1290
```

Bring your own matrix — any CSV/TSV that follows the layout above will work.

---

## Built-in reference data

`maps/` ships the offline lookup tables used by QuantPal and EnsemblPal:

| File | Used by | Content |
| --- | --- | --- |
| `genelength.tsv`, `genelength_mouse.tsv` | QuantPal | Gene lengths for TPM / FPKM |
| `mapping_biomart.tsv`, `mapping_biomart_mouse.tsv` | EnsemblPal | biomaRt Ensembl → Symbol |
| `mapping_orgdb.tsv`, `mapping_orgdb_mouse.tsv` | EnsemblPal | org.\*eg.db Ensembl → Symbol |
| `pseudogenes_human.csv`, `pseudogenes_mouse.csv` | FilterPal | Pseudogene reference |

The `r/` scripts inside the legacy folder document how these tables were
generated from R.

---

## Technical notes

* **Zero dependencies, zero build.** Plain HTML + CSS + vanilla JavaScript.
  The only third-party assets are [jspreadsheet](https://bossanova.uk/jspreadsheet/)
  and [jSuites](https://jsuites.github.io/jsuites/), vendored under
  `js/interface/vendor/`.
* **Fully local.** No analytics, no CDN calls, no network requests. All data
  processing happens in the browser; downloads are produced client-side.
* **i18n.** The interface ships Chinese and English; the language switch is in
  the top bar. Copy is centralised under `js/interface/i18n*.js`.
* **Tool registration.** Each tool is a standalone page plus its own
  `js/` and `css/`; the hub reads its card from `js/interface/tools.js`.
  Architecture notes for each tool live in `app_<tool>/*_ARCHITECTURE.md`.

---

## License

MIT — see [LICENSE](LICENSE).

Copyright (c) 2026 WEI Shengnan. CountPal and all sub-tools under CountPal are
considered one complete, integrated software tool, and all are covered by this
license.
