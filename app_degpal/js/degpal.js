/* =============================================================================
 * DEGPal · 界面层
 *   读 TPM 矩阵 -> one-vs-rest jackknife 找 variant gene -> 右侧名单
 *   算法在 js/jackknife.js（纯计算），这里只管界面与导出。
 * ========================================================================== */
'use strict';

var DEG = {
    el: {},
    nGenes: 0,
    nSamples: 0,
    sampleCols: [],
    sampleNames: [],
    genes: [],
    values: null,
    result: null,
    filter: '',
    timer: null,
    params: {
        lfcThresh: 1,     /* |log2 倍数| 门槛，1 = 2 倍 */
        passRatio: 80,    /* 留一法通过比例（%） */
        mode: 'two.sided',
        pseudo: 0.5,      /* 伪计数 TPM */
        filterOn: false,  /* 低表达过滤默认关闭 */
        minTpm: 1,
        minSamples: 1
    }
};

/* ---------------- 参数读入 / 控件同步 ---------------- */

function degReadParams() {
    var E = DEG.el;
    var p = DEG.params;
    if (E.filterOn) p.filterOn = E.filterOn.checked;
    if (E.lfc) p.lfcThresh = degGetNum(E.lfc, p.lfcThresh);
    if (E.pass) {
        var pv = degParsePct(E.pass.value);
        if (pv !== null) p.passRatio = pv;
    }
    if (E.mode && E.mode.value) p.mode = E.mode.value;
    if (E.pseudo) p.pseudo = degGetNum(E.pseudo, p.pseudo);
    if (E.minTpm) p.minTpm = degGetNum(E.minTpm, p.minTpm);
    if (E.minSamples) p.minSamples = Math.round(degGetNum(E.minSamples, p.minSamples));
    if (p.passRatio < 0) p.passRatio = 0;
    if (p.passRatio > 100) p.passRatio = 100;
    if (p.lfcThresh <= 0) p.lfcThresh = 1;
    if (p.pseudo < 0.01) p.pseudo = 0.01;   /* 伪计数必须 > 0，否则 log2(0) = -∞ */
}

function degGetNum(input, dflt) {
    if (!input) return dflt;
    var v = parseFloat(input.value);
    return isFinite(v) ? v : dflt;
}

/* 滑杆与数字框共用一个真值：写哪个另一个都跟着走。
   writeNum=false 时只更新滑杆（正在输入时用，避免打断打字）。
   数字框里显示成 “80%”（也接受直接敲 “80” 或 “80%”）。 */
function degSetPassRatio(v, writeNum) {
    var E = DEG.el;
    v = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    if (E.passSlider) E.passSlider.value = String(v);
    if (writeNum !== false && E.pass) E.pass.value = String(v) + '%';
    return v;
}

/* 从数字框里取百分比：容忍 “80”“80%”“80 %”，取开头的数字 */
function degParsePct(raw) {
    var m = /^\s*(\d+)/.exec(String(raw == null ? '' : raw));
    if (!m) return null;
    var v = parseFloat(m[1]);
    return isFinite(v) ? v : null;
}

function degFmtLfc(v) {
    if (!isFinite(v)) return '';
    return (v >= 0 ? '+' : '') + v.toFixed(2);
}

/* ---------------- Fold change 的悬浮提示 ----------------
   PalInterface的 .tt 提示卡是用 textContent 填的（纯文本），加不了粗，
   所以这里自己建一张同款提示卡（沿用 .tt 的样式），
   把「log2 值 = 实际倍数」放进提示里并加粗强调。
   （输入框本身不再挂 title / data-tt，免得跟PalInterface那张提示重复弹两张。） */
function degTipEl() {
    if (!DEG.el.tip) {
        var el = document.createElement('div');
        el.className = 'tt deg-tip';
        document.body.appendChild(el);
        DEG.el.tip = el;
    }
    return DEG.el.tip;
}

/* log2 值 -> 实际倍数文本：1 -> 2×，1.5 -> 2.83× */
function degLfcMult(v) {
    var mult = Math.pow(2, v);
    return (Math.abs(mult - Math.round(mult)) < 0.005)
        ? String(Math.round(mult))
        : mult.toFixed(2);
}

function degFillLfcTip() {
    var E = DEG.el;
    if (!E.lfc) return;
    var raw = parseFloat(E.lfc.value);
    var v = isFinite(raw) ? raw : DEG.params.lfcThresh;
    degTipEl().innerHTML = 'How far a sample must differ from the median of the other samples'
        + '<br><b class="deg-tip-v">' + v + ' = ' + degLfcMult(v) + '×</b>';
}

function degShowLfcTip() {
    var E = DEG.el;
    if (!E.lfc) return;
    degFillLfcTip();
    var el = degTipEl();
    el.classList.add('show');
    /* 定位：跟PalInterface一致（下方放不下就翻到上方） */
    var r = E.lfc.getBoundingClientRect();
    var w = el.offsetWidth, h = el.offsetHeight, pad = 8;
    var left = r.left + r.width / 2 - w / 2;
    var top = r.bottom + 9, side = 'bottom';
    if (top + h > window.innerHeight - pad) { top = Math.max(pad, r.top - h - 9); side = 'top'; }
    left = Math.min(Math.max(pad, left), Math.max(pad, window.innerWidth - w - pad));
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
    el.dataset.side = side;
    var ax = r.left + r.width / 2 - left;
    el.style.setProperty('--tt-arrow-x', Math.round(Math.max(12, Math.min(w - 12, ax))) + 'px');
}

function degHideLfcTip() {
    if (DEG.el.tip) DEG.el.tip.classList.remove('show');
}

/* 值变了：如果提示正开着，就把里面的倍数换算刷新一下 */
function degSyncLfc() {
    if (DEG.el.tip && DEG.el.tip.classList.contains('show')) degFillLfcTip();
}

/* ---------------- 数据读取 ---------------- */

/* 一列是不是数值列：前 200 行里数字占比 >= 0.9 */
function degColIsNumeric(rows, c) {
    var lim = Math.min(rows.length, 200);
    var ok = 0, tot = 0;
    for (var i = 0; i < lim; i++) {
        var r = rows[i];
        if (!r || r.length <= c) continue;
        var v = r[c];
        if (v === '' || v === null || v === undefined) continue;
        tot++;
        var f = parseFloat(v);
        if (isFinite(f)) ok++;
    }
    return tot > 0 && (ok / tot) >= 0.9;
}

function degReadData() {
    var st = (typeof state !== 'undefined') ? state : null;
    var rows = st ? st.rows : null;
    var head = st ? st.header : null;

    DEG.nGenes = 0; DEG.nSamples = 0;
    DEG.genes = []; DEG.values = null;
    DEG.sampleCols = []; DEG.sampleNames = [];

    if (!rows || !rows.length || !head || !head.length) return;

    var lenCols = (st.geneLenCols instanceof Set) ? st.geneLenCols : new Set();
    var autoCols = (st.autoLenCols instanceof Set) ? st.autoLenCols : new Set();

    var cols = [];
    for (var c = 1; c < head.length; c++) {
        if (lenCols.has(c) || autoCols.has(c)) continue;   /* 基因长度列不是样本 */
        if (!degColIsNumeric(rows, c)) continue;            /* 注释列不是样本 */
        cols.push(c);
    }
    if (!cols.length) return;

    var n = cols.length;
    var G = rows.length;
    var genes = new Array(G);
    var values = new Float64Array(G * n);

    for (var i = 0; i < G; i++) {
        var r = rows[i] || [];
        genes[i] = (r && r.length) ? String(r[0]) : ('row ' + (i + 1));
        for (var j = 0; j < n; j++) {
            var raw = r ? r[cols[j]] : '';
            var f = parseFloat(raw);
            values[i * n + j] = isFinite(f) ? f : NaN;
        }
    }

    DEG.genes = genes;
    DEG.values = values;
    DEG.nGenes = G;
    DEG.nSamples = n;
    DEG.sampleCols = cols;
    DEG.sampleNames = cols.map(function (cc) { return head[cc] || ('sample ' + (cc + 1)); });
}

/* ---------------- 提示行 ---------------- */

function degSyncInfo() {
    var E = DEG.el;
    var bg = DEG.nSamples ? Math.max(0, DEG.nSamples - 1) : 0;
    var need = degMinPasses(DEG.nSamples, DEG.params.passRatio / 100);
    if (E.info) {
        E.info.textContent = DEG.nGenes
            ? DEG.nGenes.toLocaleString('en-US') + ' genes × ' + DEG.nSamples + ' samples'
            : 'No data loaded';
    }
    if (E.recHint) {
        E.recHint.textContent = DEG.nGenes
            ? bg + ' jackknife rounds per sample · need ≥ ' + need + ' of ' + bg + ' to pass ('
                + DEG.params.passRatio + '%)'
            : '';
    }
    degSyncLfc();
}

/* ---------------- 运行 ---------------- */

function degRun() {
    var E = DEG.el;
    if (!DEG.nGenes) {
        DEG.result = null;
        degSyncExport();
        degStatus('Load a TPM matrix first (rows = genes, columns = samples).', 'warn');
        return;
    }
    if (DEG.nSamples < 3) {
        DEG.result = null;
        degSyncExport();
        degStatus('Need at least 3 samples for one-vs-rest jackknife.', 'warn');
        return;
    }

    /* 以数字框为准把滑杆拉齐（数字框可能正在编辑），再读参数 */
    if (E.pass) {
        var pv = degParsePct(E.pass.value);
        degSetPassRatio(pv === null ? DEG.params.passRatio : pv, false);
    }
    degReadParams();
    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

    var res = degVariantScan({
        genes: DEG.genes,
        values: DEG.values,
        nGenes: DEG.nGenes,
        nSamples: DEG.nSamples,
        sampleNames: DEG.sampleNames,
        lfcThresh: DEG.params.lfcThresh,
        passRatio: DEG.params.passRatio / 100,
        mode: DEG.params.mode,
        pseudo: DEG.params.pseudo,
        filterOn: DEG.params.filterOn,
        minTpm: DEG.params.minTpm,
        minSamples: DEG.params.minSamples
    });

    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    DEG.result = res;
    degRender();
    degSyncInfo();

    var dt = Math.round(t1 - t0);
    var msg = res.genes.length.toLocaleString('en-US') + ' variant genes of '
        + res.eligible.toLocaleString('en-US') + ' tested · '
        + res.bySample.length.toLocaleString('en-US') + ' sample hits · ' + dt + ' ms';
    if (res.genes.length === 0 && res.eligible > 0) {
        msg += ' — none reached the threshold; try a smaller fold change or a lower support %';
    }
    degStatus(msg, res.genes.length ? 'ok' : 'warn');
}

/* 状态行：走PalInterface callout（ok 绿对勾 / warn 琥珀三角 / info 蓝圆圈） */
function degStatus(txt, kind) {
    var E = DEG.el;
    if (!E.status) return;
    if (typeof setCallout === 'function') {
        setCallout(E.status, kind || 'info', txt);
        return;
    }
    E.status.textContent = txt;
    E.status.className = 'hint' + (kind === 'warn' ? ' warn-txt' : '');
}

/* 参数改动后自动重跑（防抖） */
function degScheduleRun() {
    if (DEG.timer) clearTimeout(DEG.timer);
    DEG.timer = setTimeout(function () {
        DEG.timer = null;
        degRun();
    }, 260);
}

/* ---------------- 名单渲染 ---------------- */

function degRender() {
    var E = DEG.el;
    if (!E.tbody) return;
    degSyncExport();
    var res = DEG.result;
    E.tbody.innerHTML = '';
    if (E.filter) E.filter.disabled = !DEG.nGenes;

    if (!DEG.nGenes) {
        degEmpty('Open a TPM matrix (rows = genes, columns = samples) to start.');
        degSetListVisible(false);
        if (E.summary) E.summary.textContent = '';
        return;
    }
    if (!res) {
        degEmpty('Press [Find DEGs] to run the jackknife scan.');
        degSetListVisible(false);
        if (E.summary) E.summary.textContent = '';
        return;
    }
    if (!res.genes.length) {
        degEmpty('No gene passed: lower the fold-change threshold or the support frequency.');
        degSetListVisible(false);
        if (E.summary) E.summary.textContent = '';
        return;
    }

    var f = DEG.filter.trim().toLowerCase();
    var list = f ? res.genes.filter(function (g) { return g.gene.toLowerCase().indexOf(f) >= 0; }) : res.genes;
    var shown = Math.min(list.length, 2000);

    var html = '';
    for (var i = 0; i < shown; i++) {
        var g = list[i];
        html += '<tr>'
            + '<td class="deg-idx">' + (i + 1) + '</td>'
            + '<td class="deg-gene">' + degEsc(g.gene) + '</td>'
            + '<td class="deg-num">' + g.nSamples + '</td>'
            + '<td class="deg-num">' + Math.abs(g.maxAbsLfc).toFixed(2) + '</td>'
            + '<td class="deg-num">' + degFmtLfc(g.maxAbsLfc) + '</td>'
            + '<td>' + degEsc(g.topSample) + '</td>'
            + '<td class="deg-num">' + (g.passRate * 100).toFixed(0) + '%</td>'
            + '</tr>';
    }
    E.tbody.innerHTML = html;

    if (E.summary) {
        E.summary.textContent = list.length + ' genes'
            + (f ? ' (filtered from ' + res.genes.length + ')' : '')
            + (list.length > shown ? ' · showing first ' + shown : '');
    }
    if (!shown) {
        degEmpty('No gene matches the filter.');
        degSetListVisible(false);
    } else {
        degSetListVisible(true);
    }
}

function degSetListVisible(has) {
    var E = DEG.el;
    if (E.tableWrap) E.tableWrap.hidden = !has;
    if (E.empty) E.empty.hidden = has;
}

function degEmpty(txt) {
    var E = DEG.el;
    if (E.emptyText) E.emptyText.textContent = txt;
    if (E.empty) E.empty.hidden = false;
}

function degEsc(s) {
    return String(s === null || s === undefined ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ---------------- 卡片三态 ---------------- */

function degApplyCardState() {
    if (typeof setCardState === 'function') {
        setCardState('deg', DEG.nGenes ? 'active' : 'inactive');
        setCardState('filter', DEG.nGenes && DEG.params.filterOn ? 'active' : 'inactive');
    }
}

function toolCardState(cardName, fallback) {
    if (cardName === 'deg') return DEG.nGenes ? 'active' : 'inactive';
    if (cardName === 'filter') return DEG.nGenes && DEG.params.filterOn ? 'active' : 'inactive';
    return fallback;
}

/* ---------------- 导出 ----------------
 * 底部两个按钮：
 *   [Download DEG list]   白按钮 —— 原始名单，纯 TXT，一个基因一行
 *   [Download DEG matrix] 蓝按钮 —— 只保留 DEG 基因的表达矩阵（基因 × 样本）
 * 不用PalInterface的 CSV 导出钩子（toolCsvPayload）：那边只能出 CSV 表，
 * 这里要的「原始名单」是一行一个基因的纯文本。
 */

/* 保存文本；已设置 working directory 时直接写入，否则使用浏览器下载 */
function degDownload(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
    return window.CountPalStorage.saveBlob(blob, filename);
}

/* 导出文件名：countpal_<时间戳>_degpal_<tag>.<ext> */
function degExportName(tag, ext) {
    if (typeof exportFileName === 'function') return exportFileName('countpal_degpal_' + tag, ext);
    return 'countpal_degpal_' + tag + '.' + ext;
}

function degToast(msg, kind) {
    if (typeof toast === 'function') { toast(msg, kind || 'ok'); return; }
    degStatus(msg, kind === 'warn' ? 'warn' : 'ok');
}

/* 原始名单：一个基因一行，按名单面板的排序（命中样本数 → 倍数） */
async function degExportList() {
    var res = DEG.result;
    if (!res || !res.genes.length) { degToast('No variant gene to export.', 'warn'); return; }
    var txt = res.genes.map(function (g) { return g.gene; }).join('\n') + '\n';
    try {
        await degDownload(degExportName('variant_genes', 'txt'), txt, 'text/plain');
    } catch (err) {
        console.error('[degpal] Gene-list export failed:', err);
    }
}

/* 只保留 DEG 基因的表达矩阵：行 = 基因（保持原始行序），列 = 原来的样本 */
async function degExportMatrix() {
    var res = DEG.result;
    if (!res || !res.genes.length) { degToast('No variant gene to export.', 'warn'); return; }
    if (!DEG.values || !DEG.nGenes) return;

    var keep = Object.create(null);
    res.genes.forEach(function (g) { keep[g.gene] = 1; });
    var n = DEG.nSamples;
    var q = function (v) {
        v = String(v == null ? '' : v);
        return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    /* 表头：原始第一列的名字（没有就用 gene）+ 样本名 */
    var head = 'gene';
    if (typeof state !== 'undefined' && state.header && state.header[0]) head = String(state.header[0]);
    var lines = [[q(head)].concat(DEG.sampleNames.map(q)).join(',')];

    for (var i = 0; i < DEG.nGenes; i++) {
        var gn = DEG.genes[i];
        if (!keep[gn]) continue;
        var cells = [q(gn)];
        for (var c = 0; c < n; c++) {
            var v = DEG.values[i * n + c];
            cells.push(isFinite(v) ? degNumText(v) : '');
        }
        lines.push(cells.join(','));
    }
    /* 带 BOM，Excel 打开中文基因名不乱码 */
    try {
        await degDownload(degExportName('deg_matrix', 'csv'), '\ufeff' + lines.join('\r\n'), 'text/csv');
    } catch (err) {
        console.error('[degpal] Matrix export failed:', err);
    }
}

/* 数字文本：去掉浮点噪声（12.300000000000001 → 12.3），最多 6 位小数 */
function degNumText(v) {
    return String(Math.round(v * 1e6) / 1e6);
}

/* 导出按钮：没有结果时禁用 */
function degSyncExport() {
    var E = DEG.el;
    var has = !!(DEG.result && DEG.result.genes.length);
    if (E.btnList) E.btnList.disabled = !has;
    if (E.btnMatrix) E.btnMatrix.disabled = !has;
}

/* ---------------- 载入钩子 ---------------- */

/* PalInterface没有“工具数据到位”的钩子，这里再包一层 loadRowsAsync：
   确保 state.rows 已经换成了新数据，再读矩阵。 */
function degPatchLoader() {
    if (typeof window.loadRowsAsync !== 'function') return;
    var orig = window.loadRowsAsync;
    window.loadRowsAsync = function () {
        var p = orig.apply(this, arguments);
        if (p && typeof p.then === 'function') {
            return p.then(function (res) {
                degOnData();
                return res;
            });
        }
        return p;
    };
}

function degOnData() {
    DEG.filter = '';
    if (DEG.el.filter) DEG.el.filter.value = '';
    degReadData();
    degSyncControls();
    degApplyCardState();
    degRun();
}

/* ---------------- 控件状态 ---------------- */

function degSyncControls() {
    var E = DEG.el;
    degReadParams();
    var off = !DEG.nGenes;
    if (E.runBtn) E.runBtn.disabled = off;
    if (E.passSlider) E.passSlider.disabled = off;
    if (E.pass) E.pass.disabled = off;
    if (E.filterOn) E.filterOn.disabled = off;
    ['lfc', 'mode', 'pseudo'].forEach(function (k) {
        if (E[k]) E[k].disabled = off;
    });
    ['minTpm', 'minSamples'].forEach(function (k) {
        if (E[k]) E[k].disabled = off || !DEG.params.filterOn;
    });
    degSetPassRatio(DEG.params.passRatio, true);
    degSyncInfo();
}

/* ---------------- 事件 ---------------- */

function degBind() {
    var E = DEG.el;

    if (E.runBtn) E.runBtn.addEventListener('click', function () { degRun(); });
    if (E.filterOn) {
        E.filterOn.addEventListener('change', function () {
            degSyncControls();
            degApplyCardState();
            degScheduleRun();
        });
    }

    /* 底部两个导出按钮 */
    if (E.btnList) E.btnList.addEventListener('click', degExportList);
    if (E.btnMatrix) E.btnMatrix.addEventListener('click', degExportMatrix);

    /* 滑杆 -> 数字框（两个控件永远同值） */
    if (E.passSlider) {
        E.passSlider.addEventListener('input', function () {
            degSetPassRatio(E.passSlider.value, true);
            degSyncInfo();
            degScheduleRun();
        });
    }
    /* 数字框 -> 滑杆（打字时不回写数字框，失焦时归一）
       框里始终显示成 “80%”，敲 “80” 或 “80%” 都认；
       光标固定停在 % 前面，继续敲数字会插在 % 前面。 */
    if (E.pass) {
        E.pass.addEventListener('input', function () {
            var raw = E.pass.value;
            var m = /^\s*(\d+)/.exec(raw);
            if (!m) {                       /* 只敲了非法字符：清空重打 */
                E.pass.value = '';
                degSetPassRatio(0, false);
                degSyncInfo();
                degScheduleRun();
                return;
            }
            var txt = m[1] + '%';
            if (E.pass.value !== txt) E.pass.value = txt;
            try { E.pass.setSelectionRange(m[1].length, m[1].length); } catch (err) {}
            degSetPassRatio(parseFloat(m[1]), false);
            degSyncInfo();
            degScheduleRun();
        });
        E.pass.addEventListener('change', function () {
            var v = degParsePct(E.pass.value);
            degSetPassRatio(v === null ? DEG.params.passRatio : v, true);
            degSyncInfo();
            degScheduleRun();
        });
    }

    /* Fold change：悬停时弹自带提示（里面带加粗的倍数换算） */
    if (E.lfc) {
        E.lfc.addEventListener('mouseenter', degShowLfcTip);
        E.lfc.addEventListener('mouseleave', degHideLfcTip);
        E.lfc.addEventListener('blur', degHideLfcTip);
    }

    ['lfc', 'pseudo', 'minTpm', 'minSamples'].forEach(function (k) {
        var el = E[k];
        if (!el) return;
        el.addEventListener('input', function () { degSyncInfo(); degScheduleRun(); });
        el.addEventListener('change', function () { degSyncInfo(); degScheduleRun(); });
    });
    if (E.mode) E.mode.addEventListener('change', function () { degScheduleRun(); });

    if (E.filter) {
        E.filter.addEventListener('input', function () {
            DEG.filter = E.filter.value;
            degRender();
        });
    }

    /* 页面滚动 / 改窗口大小后，提示位置会失效 -> 先隐藏 */
    window.addEventListener('scroll', degHideLfcTip, true);
    window.addEventListener('resize', degHideLfcTip);
}

/* PalInterface的表格在 DEGPal 里不显示（右侧主视图是 DEG 名单），
   但它的节点必须留着（载入流程会读写表头 / 表体 / 分页）。
   这里不渲染它：省掉一次大矩阵的建表，也能避免PalInterface在 >5000 行时弹“行数过多”的提示。 */
function degPatchTable() {
    if (typeof window.renderTable === 'function') window.renderTable = function () {};
}

/* ---------------- 启动 ---------------- */

function degInit() {
    var E = DEG.el;
    E.lfc = document.getElementById('degLfc');
    E.pass = document.getElementById('degPassNum');
    E.passSlider = document.getElementById('degPassSlider');
    E.mode = document.getElementById('degMode');
    E.pseudo = document.getElementById('degPseudo');
    E.filterOn = document.getElementById('degFilterOn');
    E.minTpm = document.getElementById('degMinTpm');
    E.minSamples = document.getElementById('degMinSamples');
    E.runBtn = document.getElementById('degRunBtn');
    E.btnList = document.getElementById('degBtnList');
    E.btnMatrix = document.getElementById('degBtnMatrix');
    E.status = document.getElementById('degStatus');
    E.info = document.getElementById('degInfo');
    E.recHint = document.getElementById('degRecHint');
    E.filter = document.getElementById('degFilter');
    E.tbody = document.getElementById('degTbody');
    E.tableWrap = document.getElementById('degTableWrap');
    E.empty = document.getElementById('degEmpty');
    E.emptyText = document.getElementById('degEmptyText');
    E.summary = document.getElementById('degSummary');

    degBind();
    degPatchTable();
    degPatchLoader();
    degReadData();
    degSyncControls();
    degApplyCardState();
    degRender();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', degInit);
} else {
    degInit();
}
