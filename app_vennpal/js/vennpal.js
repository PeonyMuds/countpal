/* =====================================================================
 * CountPal —— VennPal · 装配层
 * ---------------------------------------------------------------------
 * 负责：读左侧卡片 → 调解析/几何/布局内核 → 交给渲染层 → 管导出。
 *
 * 两种模式读的是**同一份数据**：每个集合下用户列的是"元素"，
 * 写成什么样都行（每行一个 / 逗号 / 分号 / c("A","B")），
 * 由 elements.js 统一解析；**模式只决定图上写什么**：
 *   · Counts   模式：写元素个数（个数与交集都由元素自动算出，不用手填）
 *   · Elements 模式：写元素名
 *
 * 本工具不需要上传 CSV，也没有矩阵流水线：不加载 core.js / loader.js，
 * 只借用 PalInterface 的界面外壳（base.css / tool-page.css）、统计卡、
 * 导出命名、提示条（toast.js）与主题色（tools.js + tool-theme.js）。
 * ===================================================================== */
(function () {
    'use strict';

    const G = window.VennGeometry;
    const L = window.VennLayout;
    const C = window.VennCounts;
    const R = window.VennRender;
    const E = window.VennElements;

    const MAX_CHARS = 26;           // 元素名显示上限
    const MAX_SETS_COUNTS = 6;       // 数字模式：位掩码 + 视觉可读性的上限
    const MAX_SETS_ELEMENTS = 3;     // 元素模式：严格 Venn 图只能到 3 个集合

    const PALETTE = R.DEFAULT_PALETTE;

    function setName(i) { return 'Set ' + String.fromCharCode(65 + i); }

    function maxSets() { return state.mode === 'counts' ? MAX_SETS_COUNTS : MAX_SETS_ELEMENTS; }

    /* 集合卡片按需补齐（切到 4~6 个集合时不丢已填内容） */
    function ensureSets(n) {
        while (state.sets.length < n) {
            state.sets.push({ name: setName(state.sets.length), text: '' });
        }
    }

    const state = {
        mode: 'counts',              // 'counts' | 'elements'
        n: 3,
        countsN: 3,                  // 记住数字模式的集合数，切到元素模式再切回来能恢复
        sets: [
            { name: 'Set A', text: '' },
            { name: 'Set B', text: '' },
            { name: 'Set C', text: '' }
        ],
        shape: { p: 2, ratio: 1.35, padding: 14, gap: 8 },
        display: { labels: true, halo: true, italic: false, fill: 0.3, font: 13 },
        ovRows: [],                  // 交集卡片的行（只读，随元素自动刷新）
        lastError: 0,
        lastDistinct: 0
    };

    let lastSvg = '';

    /* ---------------- 通用小工具 ---------------- */

    function $(id) { return document.getElementById(id); }

    /* 滑杆右侧的数值小标 */
    function setLabel(id, text) {
        const el = $(id);
        if (el) el.textContent = text;
    }

    /* 提示条走 PalInterface 的 toast.js（与完整档工具同一套） */
    function toast(msg, kind) {
        if (window.CPToast) window.CPToast.show(msg, kind);
    }

    function fileName() {
        if (typeof window.exportFileName === 'function') return window.exportFileName('vennpal', 'svg');
        return 'countpal_vennpal.svg';
    }

    /* ---------------- 输入解析 ---------------- */

    /* 元素名 → 它属于哪些集合（位掩码）；同名元素出现在多个集合里，
     * 就属于这些集合的交集。解析交给 elements.js（支持宽松格式）。 */
    function parseElements(sets) {
        const map = E.masksOf(sets);
        const fs = state.display.font;
        const out = [];
        for (const entry of map) {
            const name = entry[0], mask = entry[1];
            const shown = name.length > MAX_CHARS ? name.slice(0, MAX_CHARS - 1) + '…' : name;
            out.push({
                name: name, mask: mask, text: shown,
                w: R.textWidth(shown, fs) + 7,
                h: fs * 1.5
            });
        }
        return out;
    }

    function labelObstacles(shapes, labels) {
        const fontSize = state.display.font + 2;
        return labels.map((text, i) => {
            const spot = R.labelSpot(shapes, i);
            return {
                x: spot.x, y: spot.y,
                w: R.textWidth(text, fontSize) + 12,
                h: fontSize * 1.4
            };
        });
    }

    /* ---------------- 主流程 ---------------- */

    function compute() {
        const sets = state.sets.slice(0, state.n);

        /* 每个集合的元素个数 / 区域计数 / 交集计数 —— 全部由元素自动算出 */
        const counts = E.counts(sets);
        const byMask = E.regionCounts(sets);
        const inter = E.overlaps(sets);
        const total = counts.reduce((a, b) => a + b, 0);
        state.lastDistinct = E.masksOf(sets).size;

        updateOverlapValues(inter);

        if (!total) { renderEmpty(); return; }

        let model = null;

        if (state.mode === 'counts') {
            /* 面积正比于元素个数；交集数也由元素自动算出，作为几何的目标 */
            const out = C.solve(
                sets.map((s, i) => ({ name: s.name, count: counts[i] })),
                inter,
                {
                    ratio: state.shape.ratio,
                    roundness: state.shape.p,
                    atoms: byMask,       // 每个原子区域的元素数 → 集合数不受 2/3 限制
                    labelSize: state.display.counts ? state.display.font + 2 : 0
                }
            );
            const shapes = L.normalizeShapes(out.shapes, 900, 700);
            const labels = sets.map((s, i) => s.name + ' (' + counts[i] + ')');
            const obstacles = state.display.labels ? labelObstacles(shapes, labels) : [];
            const countItems = !state.display.counts ? [] : Object.keys(byMask).filter(m => byMask[m] > 0).map(m => {
                const text = String(byMask[m]);
                return {
                    mask: parseInt(m, 10), text: text,
                    w: R.textWidth(text, state.display.font + 2) + 12,
                    h: (state.display.font + 2) * 1.45
                };
            });
            const placed = L.placeCounts(shapes, countItems, { obstacles: obstacles, padding: 1 });
            model = {
                mode: 'counts',
                shapes: shapes,
                regions: placed.regions,
                countLabels: placed.placements,
                countOverflow: placed.overflow,
                counts: byMask,
                labels: labels
            };
            state.lastError = out.error;
        } else {
            const items = parseElements(sets);
            const labels = sets.map(s => s.name);
            const opts = {
                padding: state.shape.padding,
                gap: state.shape.gap,
                p: state.shape.p,
                itemRadius: Math.max(3, state.shape.padding * 0.45),
                maxIter: 9,
                targetWidth: 900,
                targetHeight: 700,
                labelObstacles: state.display.labels
                    ? shapes => labelObstacles(shapes, labels) : null
            };
            const res = L.solveElements(sets, items, opts);
            model = {
                mode: 'elements',
                shapes: res.shapes,
                regions: res.regions,
                placements: res.placements,
                labels: labels,
                overflow: res.overflow
            };
            state.lastError = 0;
        }

        const out = R.build(model, {
            palette: PALETTE,
            fontSize: state.display.font,
            labelSize: state.display.font + 2,
            showLabels: state.display.labels,
            showHalo: state.display.halo,
            italicNames: state.display.italic,
            fillOpacity: state.display.fill,
            targetWidth: 1000,
            targetHeight: 780
        });
        lastSvg = out.svg;

        const plot = $('vennPlot');
        if (plot) {
            plot.innerHTML = out.svg;
            const svg = plot.querySelector('svg');
            if (svg) {
                svg.removeAttribute('width');
                svg.removeAttribute('height');
                svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
                svg.style.width = '100%';
                svg.style.height = '100%';
            }
        }

        updateLegend(sets, counts);
        updateStatus(model);
        updateStats(model);
        const dl = $('mBtnCsv');
        if (dl) dl.disabled = !lastSvg;
    }

    function renderEmpty() {
        lastSvg = '';
        const dl = $('mBtnCsv');
        if (dl) dl.disabled = true;
        const plot = $('vennPlot');
        if (plot) plot.innerHTML = '';
        const legend = $('vennLegend');
        if (legend) legend.innerHTML = '';
        const tip = $('emptyTip');
        if (tip) tip.style.display = 'flex';
        const info = $('vennInfo');
        if (info) info.textContent = 'List the elements of each set at left — the diagram builds itself.';
        updateStats({ regions: [] });
    }

    /* 卡片头部图例：色点 + 集合名 + 元素个数 */
    function updateLegend(sets, counts) {
        const box = $('vennLegend');
        if (!box) return;
        box.innerHTML = '';
        sets.forEach(function (s, i) {
            const chip = document.createElement('span');
            chip.className = 'venn-chip';
            const dot = document.createElement('i');
            dot.style.background = PALETTE[i % PALETTE.length];
            const nm = document.createElement('span');
            nm.textContent = s.name;
            const n = document.createElement('b');
            n.textContent = String(counts[i] || 0);
            chip.appendChild(dot);
            chip.appendChild(nm);
            chip.appendChild(n);
            box.appendChild(chip);
        });
    }

    function updateStatus(model) {
        const tip = $('emptyTip');
        const hasContent = model.mode === 'counts'
            ? model.shapes.length > 0
            : model.placements.length > 0;
        if (tip) tip.style.display = hasContent ? 'none' : 'flex';
        const info = $('vennInfo');
        if (!info) return;
        if (model.mode === 'counts') {
            const err = Math.round((state.lastError || 0) * 100);
            const many = model.shapes.length > 3;
            info.textContent = err > 6
                ? 'Areas follow your element counts (' + err + '% max deviation) — '
                    + (many ? 'with 4+ sets, smooth outlines can only approximate the overlaps.' : 'smooth outlines can only approximate the overlap lenses.')
                : 'Areas follow your element counts (' + err + '% max deviation).';
            if (model.countOverflow) {
                info.textContent += ' ' + model.countOverflow + ' number label(s) use the best available position.';
            }
        } else {
            info.textContent = model.overflow
                ? (model.overflow + ' label(s) still exceed their regions; reduce font, padding, or labels.')
                : 'Every label is wrapped by its set outline.';
        }
    }

    /* PalInterface 的 mount() 会先清空占位元素，再生成圆点 / 标题 / 三格数字。
     * 所以"Overlap counts"必须在挂载之后追加进同一张卡，页面里只留空占位。 */
    function mountStatsCard() {
        const card = $('vennStats');
        if (!card || !window.CPStatsCard || card._cpStats) return;
        CPStatsCard.mount(card, { title: 'Summary', labels: ['Sets', 'Elements', 'Regions'] });

        const box = document.createElement('div');
        box.className = 'venn-stats-overlap';
        box.id = 'interCard';
        const head = document.createElement('div');
        head.className = 'venn-stats-sub';
        head.textContent = 'Overlap counts';
        const list = document.createElement('div');
        list.id = 'interList';
        box.appendChild(head);
        box.appendChild(list);
        card.appendChild(box);
    }

    function updateStats(model) {
        const card = $('vennStats');
        if (!card || !window.CPStatsCard) return;
        mountStatsCard();
        CPStatsCard.setStatsFor(card, [state.n, state.lastDistinct, model.regions.length]);
        /* 只要右侧画出了 SVG，汇总卡就是 active；lastSvg 同时是
         * "Download SVG" 按钮的开关，两处口径保持一致。 */
        card.dataset.cardState = lastSvg ? 'active' : 'inactive';
    }

    /* ---------------- 动态 UI ---------------- */

    /* 集合卡片：两种模式一样，都是"元素清单"输入框 */
    function buildSetCards() {
        const wrap = $('setList');
        if (!wrap) return;
        ensureSets(state.n);
        wrap.innerHTML = '';
        for (let i = 0; i < state.n; i++) {
            const s = state.sets[i];
            const box = document.createElement('div');
            box.className = 'venn-set';
            box.dataset.set = String(i);

            const head = document.createElement('div');
            head.className = 'venn-set-head';

            const dot = document.createElement('span');
            dot.className = 'venn-set-dot';
            dot.style.background = PALETTE[i % PALETTE.length];

            const name = document.createElement('input');
            name.type = 'text';
            name.className = 'venn-set-name';
            name.value = s.name;
            name.title = 'Set name';
            name.addEventListener('input', function () {
                state.sets[i].name = name.value || setName(i);
                buildOverlapCard();
                schedule();
            });

            const cnt = document.createElement('span');
            cnt.className = 'venn-set-count';
            const syncCount = function () {
                const n = E.parse(state.sets[i].text).length;
                cnt.textContent = n ? (n + (n === 1 ? ' item' : ' items')) : '';
            };

            head.appendChild(dot);
            head.appendChild(name);
            head.appendChild(cnt);

            const area = document.createElement('textarea');
            area.className = 'venn-items';
            area.rows = 4;
            area.placeholder = 'One per line — or paste CSV / c("A","B")';
            area.value = s.text;
            area.spellcheck = false;

            area.addEventListener('input', function () {
                state.sets[i].text = area.value;
                syncCount();
                schedule();
            });

            /* 失焦时把内容整理成"每行一个"：解析期间允许各种写法，
               离开输入框后统一成规范格式，方便查看与继续编辑。 */
            area.addEventListener('blur', function () {
                const norm = E.normalize(area.value);
                if (norm === area.value) return;
                area.value = norm;
                state.sets[i].text = norm;
                syncCount();
                schedule();
            });

            syncCount();
            box.appendChild(head);
            box.appendChild(area);
            wrap.appendChild(box);
        }
    }

    /* 交集卡片：只读，数值由元素自动算出 */
    function buildOverlapCard() {
        const wrap = $('interList');
        if (!wrap) return;
        wrap.innerHTML = '';
        state.ovRows = [];
        const sets = state.sets.slice(0, state.n);
        const nm = sets.map(s => s.name);
        /* 卡片只列"两两交集 + 全部集合共有"（n=6 时 16 行，仍可读）；
         * 更高阶的交集照样参与图形拟合，只是不逐行铺开。 */
        const pairs = [];
        for (let i = 0; i < state.n; i++) {
            for (let j = i + 1; j < state.n; j++) {
                pairs.push({ mask: (1 << i) | (1 << j), label: nm[i] + ' ∩ ' + nm[j] });
            }
        }
        const full = (1 << state.n) - 1;
        if (!pairs.some(p => p.mask === full)) pairs.push({ mask: full, label: nm.join(' ∩ ') });
        for (const p of pairs) {
            const row = document.createElement('div');
            row.className = 'venn-inter-row';
            const lbl = document.createElement('span');
            lbl.className = 'lbl';
            lbl.textContent = p.label;
            const val = document.createElement('span');
            val.className = 'venn-inter-val';
            val.textContent = '0';
            row.appendChild(lbl);
            row.appendChild(val);
            wrap.appendChild(row);
            state.ovRows.push({ mask: p.mask, el: val });
        }
        const note = document.createElement('p');
        note.className = 'hint venn-ov-note';
        note.textContent = 'Counted from the elements above: a name listed in several sets is shared. Higher-order overlaps still guide the diagram.';
        wrap.appendChild(note);
    }

    function updateOverlapValues(inter) {
        for (const r of state.ovRows || []) {
            r.el.textContent = String(inter[r.mask] || 0);
        }
    }

    /* ---------------- 事件 ---------------- */

    let runTimer = null;
    function schedule() {
        clearTimeout(runTimer);
        runTimer = setTimeout(compute, 180);
    }

    /* 元素模式只能到 3 个集合：严格 Venn 图要求每个原子区域都能容纳标签。
     * 切走时记住数字模式的集合数，切回来恢复，不丢已填的元素清单。 */
    function setMode(mode) {
        if (state.mode === mode) return;
        if (mode === 'elements') {
            state.countsN = state.n;
            state.n = Math.min(state.n, MAX_SETS_ELEMENTS);
        } else {
            state.n = Math.min(Math.max(state.countsN || 3, 2), MAX_SETS_COUNTS);
        }
        state.mode = mode;
        syncSetCountSelect();
        buildSetCards();
        buildOverlapCard();
        syncModeVisibility();
        compute();
    }

    /* 下拉按当前模式给出可用集合数 */
    function syncSetCountSelect() {
        const sel = $('setCountSel');
        if (!sel) return;
        const max = maxSets();
        sel.innerHTML = '';
        for (let k = 2; k <= max; k++) {
            const op = document.createElement('option');
            op.value = String(k);
            op.textContent = String(k);
            sel.appendChild(op);
        }
        sel.value = String(Math.min(Math.max(state.n, 2), max));
    }

    function syncModeVisibility() {
        const counts = state.mode === 'counts';
        const interCard = $('interCard');
        if (interCard) interCard.hidden = !counts;
        /* 轮廓形状两种模式都用（集合可以是椭圆 / 平滑曲线）。
         * Ellipticity 只影响数字模式（数字模式的形状由解析构造）；
         * Padding 与 Label gap 只对元素模式有意义。 */
        const padRow = $('padRow'), gapRow = $('gapRow'), ellipRow = $('ellipRow');
        if (padRow) padRow.hidden = counts;
        if (gapRow) gapRow.hidden = counts;
        if (ellipRow) ellipRow.hidden = !counts;
        const hint = $('setHint');
        if (hint) hint.textContent = counts
            ? 'Counts mode: up to 6 sets.'
            : 'Elements mode: up to 3 sets — each region needs room for its labels.';
        const rc = $('modeCounts'), re = $('modeElements');
        if (rc) rc.checked = counts;
        if (re) re.checked = !counts;
    }

    function exportSvg() {
        if (!lastSvg) { toast('Nothing to export yet', 'err'); return; }
        const blob = new Blob([lastSvg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName();
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        toast('SVG saved: ' + a.download, 'ok');
    }

    function resetAll() {
        state.mode = 'counts';
        state.n = 3;
        state.countsN = 3;
        state.sets = [];
        for (let i = 0; i < MAX_SETS_COUNTS; i++) state.sets.push({ name: setName(i), text: '' });
        state.shape = { p: 2, ratio: 1.35, padding: 14, gap: 8 };
        state.display = { labels: true, halo: true, italic: false, fill: 0.3, font: 13 };
        syncSetCountSelect();
        const pc = $('cornerP'), pg = $('padRange'), gg = $('gapRange'),
            er = $('ellipRange'), ff = $('fillRange'), fs = $('fontRange');
        if (pc) pc.value = '2';
        if (er) er.value = '1.35';
        if (pg) pg.value = '14';
        if (gg) gg.value = '8';
        if (ff) ff.value = '0.3';
        if (fs) fs.value = '13';
        const sl = $('showLabels'), sh = $('showHalo'), it = $('italicNames');
        if (sl) sl.checked = true;
        if (sh) sh.checked = true;
        if (it) it.checked = false;
        setLabel('cornerPVal', '2.0');
        setLabel('ellipVal', '1.35');
        setLabel('padVal', '14 px');
        setLabel('gapVal', '8 px');
        setLabel('fillVal', '0.30');
        setLabel('fontVal', '13 px');
        buildSetCards();
        buildOverlapCard();
        syncModeVisibility();
        compute();
    }

    function bind() {
        const rc = $('modeCounts'), re = $('modeElements');
        if (rc) rc.addEventListener('change', function () { setMode('counts'); });
        if (re) re.addEventListener('change', function () { setMode('elements'); });

        const sel = $('setCountSel');
        if (sel) sel.addEventListener('change', function () {
            state.n = Math.min(Math.max(Number(sel.value) || 3, 2), maxSets());
            sel.value = String(state.n);
            if (state.mode === 'counts') state.countsN = state.n;
            ensureSets(state.n);
            buildSetCards();
            buildOverlapCard();
            compute();
        });

        const pc = $('cornerP');
        if (pc) pc.addEventListener('input', function () {
            state.shape.p = Number(pc.value) || 2;
            const out = $('cornerPVal');
            if (out) out.textContent = state.shape.p.toFixed(1);
            schedule();
        });

        /* 椭圆度：1.00 = 正圆，>1 = 拉成椭圆（数字模式与元素模式都生效） */
        const er = $('ellipRange');
        if (er) er.addEventListener('input', function () {
            state.shape.ratio = Number(er.value) || 1;
            const out = $('ellipVal');
            if (out) out.textContent = state.shape.ratio.toFixed(2);
            schedule();
        });

        const pg = $('padRange');
        if (pg) pg.addEventListener('input', function () {
            state.shape.padding = Number(pg.value) || 14;
            const out = $('padVal');
            if (out) out.textContent = state.shape.padding + ' px';
            schedule();
        });

        const gf = $('gapRange');
        if (gf) gf.addEventListener('input', function () {
            state.shape.gap = Number(gf.value) || 8;
            const out = $('gapVal');
            if (out) out.textContent = state.shape.gap + ' px';
            schedule();
        });

        const sl = $('showLabels');
        if (sl) sl.addEventListener('change', function () { state.display.labels = sl.checked; schedule(); });
        const sh = $('showHalo');
        if (sh) sh.addEventListener('change', function () { state.display.halo = sh.checked; schedule(); });
        const it = $('italicNames');
        if (it) it.addEventListener('change', function () { state.display.italic = it.checked; schedule(); });

        const ff = $('fillRange');
        if (ff) ff.addEventListener('input', function () {
            state.display.fill = Number(ff.value) || 0.3;
            const out = $('fillVal');
            if (out) out.textContent = state.display.fill.toFixed(2);
            schedule();
        });

        const fs = $('fontRange');
        if (fs) fs.addEventListener('input', function () {
            state.display.font = Number(fs.value) || 13;
            const out = $('fontVal');
            if (out) out.textContent = state.display.font + ' px';
            schedule();
        });

        /* 底部按钮沿用 PalInterface 的约定（#mBtnRestore / #mBtnCsv） */
        const be = $('mBtnCsv');
        if (be) be.addEventListener('click', exportSvg);
        const br = $('mBtnRestore');
        if (br) br.addEventListener('click', resetAll);
    }

    /* ---------------- 启动 ---------------- */

    function init() {
        syncSetCountSelect();
        mountStatsCard();
        buildSetCards();
        buildOverlapCard();
        syncModeVisibility();
        bind();
        compute();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
