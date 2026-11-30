/* =====================================================================
 * CountPal —— bulk RNA-seq 计数矩阵查看器 · 纯原生 JS（拆分后的第 9 份）
 *
 * 本份（countpal-edit.js）：【清洗与编辑】模块 —— 基于 jspreadsheet 的 Excel 式表格编辑器。
 *   使用 jspreadsheet CE v4 提供专业的类 Excel/Google Sheets 界面和交互。
 *   批量清洗功能：删空行、删重复行名、去空格等。
 *   行文本编辑：右键菜单可编辑行的原始文本并按分隔符重新解析（针对解析失败的行）。
 * 
 * 依赖：
 *   - jsuites.js / jspreadsheet.min.js（第三方库）
 *   - countpal-core.js 的 state / els / esc / toast
 *   - countpal-layout.js 的 syncGeneLenCols
 *   - countpal-table.js 的 renderHeader / renderTable / computeDiff / renderStats
 *   - countpal-normalize.js 的 selectNormKind / afterDataLoad
 *   - countpal-rename.js 的 updateRenameInfo
 * 
 * 对外提供：updateEditPanel / openEditModal / closeEditModal / 
 *           applyEditModal / resetEditModal / bindEditEvents
 * ===================================================================== */
'use strict';

/* ---------------- 编辑器状态 ---------------- */
state.edit = {
    open: false,
    spreadsheet: null,    // jspreadsheet 实例
    spreadsheetHost: null, // 承载实例的内部宿主元素（每次初始化都新建）
    customMenu: null,      // 右键菜单实例（整个生命周期只创建一次）
    header: [],           // 列名（工作副本）
    rows: [],             // 全量数据源（二维数组，第 0 行为列名行）
    colBase: [],          // 各列"原始列名"（供列名替换模块作键）
    srcHeader: [],        // 打开时快照（【还原】用）
    srcRows: [],
    srcColBase: [],
    dirty: false,
    // —— 数据窗口分页：jspreadsheet 一次只装载一页行，ed.rows 始终是全量数据，
    //    编辑 / 插行 / 删行 / 增删列都即时镜像写回 ed.rows（见各事件回调）。
    //    右下角【应用】发送的是 ed.rows 全量数据，与当前页无关。
    pageSize: 200,        // 每页数据行数（不含列名行）
    page: 0,              // 当前页（0 基，按数据行计）
    pageLen: 0,           // 当前窗口内的数据行数（把窗口写回 ed.rows 时用）
};

/* =====================================================================
 * 数据窗口分页辅助
 *   ed.rows[0]        = 列名行（永远保留在窗口首行）
 *   ed.rows[1 + g]    = 全局第 g 个数据行（g 从 0 起）
 *   jspreadsheet 本地坐标 y：0 = 列名行；y >= 1 → 全局数据行 g = pageStart + (y - 1)
 * ===================================================================== */
function editorPageStart() {
    return state.edit.page * state.edit.pageSize;
}
function editorPageCount() {
    const ed = state.edit;
    return Math.max(1, Math.ceil((ed.rows.length - 1) / ed.pageSize));
}
/* 当前窗口应装载给 jspreadsheet 的数据（列名行 + 本页数据行） */
function editorPageSlice() {
    const ed = state.edit;
    const start = editorPageStart();
    return [ed.rows[0]].concat(ed.rows.slice(1 + start, 1 + start + ed.pageSize));
}
/* jspreadsheet 本地行号 y → ed.rows 全局下标。
 * 窗口数据 = [列名行, 本页第 1 数据行, ...] → 本地 y=0 是列名行，
 * y>=1 的页内第 (y-1) 个数据行 = 全局 1 + pageStart + (y-1) 行 = ed.rows 的 pageStart + y 下标。 */
function editorGlobalRowIndex(y) {
    return y === 0 ? 0 : editorPageStart() + y - 1;
}
/* 全局数据行 g 所在页码 */
function editorPageOfRow(g) {
    const ed = state.edit;
    return Math.min(editorPageCount() - 1, Math.floor(g / ed.pageSize));
}
/* 事件回调的第一个参数可能是实例对象，也可能是宿主 DOM 元素（jexcel 源码
 * obj.dispatch("ondeletecolumn", el, ...)）—— el.options 为 undefined，
 * 实例挂在 el.jexcel 上。这里统一取出 options。 */
function jexcelOptionsOf(instance) {
    if (!instance) return null;
    if (instance.options && Array.isArray(instance.options.columns)) return instance.options;
    if (instance.jexcel && instance.jexcel.options &&
        Array.isArray(instance.jexcel.options.columns)) return instance.jexcel.options;
    return null;
}
/* jexcel 当前窗口数据行的 Set。
 * setData 不克隆数据：options.data 的行数组与 ed.rows 当前页行共享同一引用，
 * 因此 jexcel 的列级内部操作（删列 / 插列 / 移列）会直接作用在 ed.rows 的这些行上，
 * 事件镜像必须跳过它们，否则会重复操作（如 21 列删 1 列变成 19 列）。 */
function jexcelWindowRows(instance) {
    const opts = jexcelOptionsOf(instance);
    const d = opts && Array.isArray(opts.data) ? opts.data : null;
    return d ? new Set(d) : null;
}

/* 把 jexcel 内部 options.columns 与 minDimensions[0] 的列数对齐到 ed.header。
 * columns 滞后会让 getData() 按旧列数读取；minDimensions[0] 滞后更严重：
 * setData 末尾会把行 pad 到 max(minDimensions[0], columns.length) —— 打开编辑器时
 * 的旧列数会让翻页 / 切行名后的行被重新补回旧列数（“删掉的列又变回去”）。
 * 仅对齐长度（列配置只有 type/width，第 0 列 200 其余 120，尾部对齐不影响显示）。 */
function syncJexcelColDefs(instance) {
    const ed = state.edit;
    const opts = jexcelOptionsOf(instance);
    if (!opts || !ed.header || !ed.header.length) return;
    const cols = opts.columns;
    if (Array.isArray(cols) && cols.length !== ed.header.length) {
        while (cols.length < ed.header.length) cols.push({ type: 'text', width: 120 });
        cols.length = ed.header.length;
    }
    const md = opts.minDimensions;
    if (Array.isArray(md) && md[0] !== ed.header.length) md[0] = ed.header.length;
}
/* 把 jspreadsheet 当前窗口（含正在编辑的单元格）写回 ed.rows 全量数据源 */
function flushEditorPage() {
    const ed = state.edit;
    if (!ed.spreadsheet) return;
    if (ed.spreadsheet.edition) {
        try { ed.spreadsheet.closeEditor(ed.spreadsheet.edition[0], true); } catch (e) {}
    }
    const data = ed.spreadsheet.getData();
    if (!data || !data.length) return;
    // 列数规整：vendored 4.15 删除列后其内部 options.columns 可能滞后，
    // getData() 偶尔按旧列数补齐。写回 ed.rows 前统一裁/补到 ed.header.length，
    // 避免列数错乱（也避免全表被误判为“列数不符”）。
    const wantCols = ed.header.length;
    if (wantCols > 0) {
        const normRow = r => {
            if (!r || r.length === wantCols) return r;
            return r.length > wantCols
                ? r.slice(0, wantCols)
                : r.concat(new Array(wantCols - r.length).fill(''));
        };
        for (let i = 0; i < data.length; i++) data[i] = normRow(data[i]);
    }
    const start = editorPageStart();
    const pageRows = data.slice(1);
    ed.rows[0] = data[0].slice();                       // 列名行的最新内容
    ed.rows.splice(1 + start, Math.max(0, ed.pageLen), ...pageRows);
    ed.pageLen = pageRows.length;
}
/* 渲染指定页（sync）：保存正在编辑的格 → setData 装载新窗口 → 刷新分页器 / 异常行标记 */
function renderEditorPage(page) {
    const ed = state.edit;
    if (!ed.spreadsheet) return;
    if (ed.spreadsheet.edition) {
        try { ed.spreadsheet.closeEditor(ed.spreadsheet.edition[0], true); } catch (e) {}
    }
    ed.page = Math.max(0, Math.min(page, editorPageCount() - 1));
    ed.spreadsheet.setData(editorPageSlice());
    ed.pageLen = Math.max(0, ed.spreadsheet.options.data.length - 1);
    updateEditorPager();
    markSuspectRows();
    updateEditStatus();
}
function updateEditorPager() {
    const ed = state.edit;
    if (!els.edPagerInfo) return;
    els.edPagerInfo.textContent = CP_I18N.t('editor.pagerInfoFmt', {
        page: ed.page + 1,
        pages: editorPageCount(),
        size: ed.pageSize,
        rows: Math.max(0, ed.rows.length - 1).toLocaleString('en-US'),
    });
    if (els.edPagerPrev) els.edPagerPrev.disabled = ed.page <= 0;
    if (els.edPagerNext) els.edPagerNext.disabled = ed.page >= editorPageCount() - 1;
    if (els.edPagerSize) els.edPagerSize.value = String(ed.pageSize);
}

/* ---------------- 逐页扫描进度环（SVG donut） ---------------- */
function getDonut(id) {
    const svg = document.getElementById(id);
    if (!svg) return { show() {}, set() {}, done() {}, hide() {} };
    const fg = svg.querySelector('.scan-donut-fg');
    const C = 2 * Math.PI * 15.5;
    if (fg) fg.style.strokeDasharray = String(C);
    return {
        show() { svg.hidden = false; this.set(0); },
        set(f) { if (fg) fg.style.strokeDashoffset = String(C * (1 - Math.max(0, Math.min(1, f)))); },
        done() { this.set(1); setTimeout(() => { svg.hidden = true; }, 500); },
        hide() { svg.hidden = true; },
    };
}

/* =====================================================================
 * 实例生命周期管理
 *
 * 注意：本 vendored 版本（jspreadsheet-ce 4.15）不支持安全地销毁/重建实例：
 *   1) 复用同一个容器元素重建，第二次初始化必抛
 *      "Cannot set properties of null (setting 'current')"；
 *   2) jspreadsheet.destroy() 在部分内部对象未创建时会失败，且失败发生在
 *      清理流程中途，库的模块级状态已被污染，之后的新实例初始化同样崩溃。
 * 因此这里不做库级销毁，只做引用清理 + DOM 清理；每次初始化都使用
 * 全新的宿主元素，让 jspreadsheet 在一个"从未用过的元素"上启动。
 * 代价：旧实例挂在 document 上的少量监听器会残留（其回调均以实例自身
 * 状态为前提，基本为空操作），对本工具页面可接受。
 * ===================================================================== */
function destroySpreadsheet() {
    const ed = state.edit;
    // 放弃旧实例引用（其 setTimeout 回调由实例一致性守卫自行失效）
    ed.spreadsheet = null;
    const container = document.getElementById('spreadsheet');
    if (container) container.innerHTML = '';
    ed.spreadsheetHost = null;
}

function prepareSpreadsheetHost() {
    destroySpreadsheet();
    const container = document.getElementById('spreadsheet');
    if (!container) return null;
    const host = document.createElement('div');
    container.appendChild(host);
    state.edit.spreadsheetHost = host;
    return host;
}

/* =====================================================================
 * 一、面板状态更新
 * ===================================================================== */
function updateEditPanel() {
    const has = !!(state.rows && state.rows.length && state.header && state.header.length);
    els.cleanCard.hidden = !has;
    if (els.editBtn) els.editBtn.disabled = !has;
    if (!has) {
        els.editInfo.textContent = window.CP_I18N && CP_I18N.t
            ? CP_I18N.t('editor.editInfoNoData')
            : '加载数据后，右侧主视图会自动出现表格编辑器。';
        return;
    }
    const rows = state.rows.length.toLocaleString('en-US');
    const cols = state.header.length;
    els.editInfo.textContent = (window.CP_I18N && CP_I18N.t)
        ? CP_I18N.t('editor.editInfoFmt', { rows: rows, cols: cols })
        : `当前 ${rows} 行 × ${cols} 列；右侧主视图内可直接像 Excel 一样逐格编辑、删行 / 列、批量清洗。`;

    // 数据加载后默认标记清洗与编辑为"已应用"
    els.cleanCard.dataset.applied = 'true';
    els.cleanCard.classList.remove('is-pending');
    els.cleanCard.classList.add('is-applied');
}

/* =====================================================================
 * 二、打开 / 初始化编辑器
 * ===================================================================== */
/**
 * 自动清理 state.rows 中的"全空行"（每行所有单元格 trim 后均为空）。
 * 仅在编辑器首次打开（openEditModal）时调用一次：
 *   - 同步剔除 nameBase（按行下标对齐）
 *   - 同步清理 prevRowMap 中键为空字符串/全空白的条目
 *   - 静默执行，不弹 toast（避免频繁切 tab 时被打扰）
 * @returns {number} 被剔除的行数
 */
function pruneAllEmptyRowsInState() {
    if (!state.rows || !state.rows.length) return 0;
    const n = state.rows.length;
    const keepIdx = [];
    for (let i = 0; i < n; i++) {
        const row = state.rows[i] || [];
        // 行被认定为"全空"：没有任何一个单元格 trim 后非空
        const isEmpty = !row.some(c => String(c == null ? '' : c).trim() !== '');
        if (!isEmpty) keepIdx.push(i);
    }
    const removed = n - keepIdx.length;
    if (removed <= 0) return 0;
    state.rows = keepIdx.map(i => state.rows[i]);
    // nameBase：与 state.rows 按行下标对齐，需同步剔除
    if (Array.isArray(state.nameBase) && state.nameBase.length === n) {
        state.nameBase = keepIdx.map(i => state.nameBase[i]);
    }
    // nameChoices（Tab 1【行名与基因标识列】卡片的 Gene ID / Symbol 候选值）
    // 同样按行下标对齐，否则行数对不上会被判定为“不可用”
    if (state.nameChoices) {
        const nc = state.nameChoices;
        if (Array.isArray(nc.symVals) && nc.symVals.length === n) nc.symVals = keepIdx.map(i => nc.symVals[i]);
        if (Array.isArray(nc.idVals)  && nc.idVals.length  === n) nc.idVals  = keepIdx.map(i => nc.idVals[i]);
    }
    // prevRowMap：按"行名"（首列值）作键；全空行的行名通常也是空串/缺失
    if (state.prevRowMap instanceof Map) {
        for (const k of Array.from(state.prevRowMap.keys())) {
            if (!String(k == null ? '' : k).trim()) state.prevRowMap.delete(k);
        }
    }
    return removed;
}

/* 规避 vendored 4.15 的两个 mousedown 崩溃点（均在 document 捕获阶段拦截）：
 *
 * ① 有单元格正在编辑（edition 打开）时点击表格外部：jexcel 会带着旧 edition 状态
 *    处理点击 → 先保存并关闭编辑中的单元格。
 *
 * ② 点击落在 .jexcel_container 内、但不是表头 / 行号 / 数据单元格的位置
 *    （tableHeight 固定高度时表格下方的空白区等）：jexcel.mouseDownControls 会从
 *    点击处向上递归找 data-x/data-y，一直爬到 <html> 的父节点 document
 *    （document 没有 getAttribute）→ "e.getAttribute is not a function"，
 *    并打断 jexcel 后续流程（删列后列数错乱、统计不刷新等连锁问题）。
 *    这类点击对 jexcel 无意义，直接在捕获阶段拦截，不让它到达 jexcel 的监听器。 */
function bindEditorOutsideClose() {
    const ed = state.edit;
    if (ed._outsideDownBound) return;
    ed._outsideDownBound = true;

    document.addEventListener('mousedown', function(e) {
        const cur = state.edit;
        if (!cur || !cur.spreadsheet || !cur.spreadsheet.edition) return;
        const t = e.target;
        const host = document.getElementById('spreadsheet');
        if (host && t && host.contains(t)) return;   // 表格内部：交给 jexcel 自己处理
        try { cur.spreadsheet.closeEditor(cur.spreadsheet.edition[0], true); } catch (err) {}
    }, true);

    document.addEventListener('mousedown', function(e) {
        const cur = state.edit;
        if (!cur || !cur.spreadsheet) return;
        const t = e.target;
        if (!t || typeof t.closest !== 'function') return;
        const host = document.getElementById('spreadsheet');
        if (!host || !host.contains(t)) return;      // 容器外的点击 jexcel 自己会忽略
        if (t.closest('td,th')) return;              // 表头 / 行号 / 数据格：交给 jexcel
        e.stopPropagation();                          // 容器内空白：拦下，避免 jexcel 递归崩溃
    }, true);
}

function openEditModal() {
    if (!state.rows || !state.rows.length) {
        if (els.editEmpty) els.editEmpty.hidden = false;
        return;
    }

    bindEditorOutsideClose();

    // 进入 Tab 1 时自动清理源数据中的全空行
    // （仅在 openEditModal 入口执行一次；用户后续在编辑器内手动新增的空行不会被自动清理）
    pruneAllEmptyRowsInState();
    // 清理会改变行数 → 【行名与基因标识列】卡片的候选值同步裁剪过，这里刷新一次显示
    if (typeof updateIdCard === 'function') updateIdCard();

    // 若当前显示的是 CPM/TPM/FPKM 换算值，先切回原始计数
    if (state.norm.kind !== 'raw') {
        selectNormKind('raw');
        toast(CP_I18N.t('editor.switchedToRaw'), 'ok');
    }
    
    const ed = state.edit;
    
    // 准备数据副本：将列名作为第一行数据
    ed.header = state.header.map(v => String(v == null ? '' : v));
    
    // 第一行是列名，后面是数据行
    ed.rows = [
        ed.header.slice(),  // 第一行：列名
        ...state.rows.map(r => {
            const a = new Array(ed.header.length);
            for (let c = 0; c < ed.header.length; c++) a[c] = String(r[c] == null ? '' : r[c]);
            return a;
        })
    ];
    
    ed.colBase = (state.colBase && state.colBase.length === ed.header.length)
        ? state.colBase.map(v => String(v == null ? '' : v))
        : ed.header.slice();
    
    // 保存快照
    ed.srcHeader = ed.header.slice();
    ed.srcRows = ed.rows.map(r => r.slice());
    ed.srcColBase = ed.colBase.slice();
    ed.dirty = false;
    ed.open = true;
    ed.page = 0;          // 每次打开回到第一页
    
    if (els.editEmpty) els.editEmpty.hidden = true;
    
    // 获取容器
    const container = document.getElementById('spreadsheet');
    if (!container) {
        console.error('找不到 spreadsheet 容器');
        return;
    }
    
    // 销毁旧实例，并在全新宿主元素上准备初始化
    // （复用同一元素重建会触发 jspreadsheet 内部残留状态错误）
    const host = prepareSpreadsheetHost();
    if (!host) {
        console.error('找不到 spreadsheet 容器');
        return;
    }
    
    // 准备列配置（不设置 title，所有行都可编辑）
    const columns = ed.header.map((name, idx) => ({
        type: 'text',
        width: idx === 0 ? 200 : 120,
    }));
    
    // 创建 jspreadsheet 实例
    // 数据窗口分页：只装载当前页（editorPageSlice），大文件初始化不再构建全量 DOM；
    // 全量数据始终在 ed.rows 中，编辑即时写回（见事件回调）。
    try {
        ed.spreadsheet = jspreadsheet(host, {
        data: editorPageSlice(),
        columns: columns,
        // 最小行数必须为 1：minDimensions 大于窗口行数时 jexcel 会补空行，
        // 那些幻影行会在 flushEditorPage 时混进全量数据源
        minDimensions: [ed.header.length, 1],
        allowInsertRow: true,
        allowInsertColumn: true,
        allowDeleteRow: true,
        allowDeleteColumn: true,
        allowRenameColumn: false,  // 禁用列重命名，因为没有列名行了
        allowComments: false,
        csvFileName: 'countpal_edited',
        tableOverflow: true,
        tableHeight: 'calc(100vh - 280px)',
        tableWidth: '100%',
        rowResize: false,
        columnDrag: true,
        columnSorting: false,  // 禁用排序，因为没有列名了
        rowDrag: false,
        editable: true,
        allowExport: true,
        search: false,  // 使用自定义搜索对话框
        pagination: false,
        // 注意：本 vendored 版本（jspreadsheet-ce 4.15）的 lazyLoading 与库内置分页
        // 均会为全量行构建 DOM 对象（或直接初始化崩溃），性能无收益甚至报错，
        // 必须保持 false；大文件性能由上方的数据窗口分页保证。
        lazyLoading: false,
        loadingSpin: true,
        columnLabels: true,  // 启用 A, B, C... 列标签
        // 不配置 contextMenu，使用我们自己的右键菜单
        // （在 jspreadsheet 初始化后通过 container.addEventListener('contextmenu') 自己处理）

        // 事件处理 —— 全部即时镜像写回全量数据源 ed.rows
        onchange: function(instance, cell, x, y, value) {
            // 单元格编辑：y=0 为列名行；y>=1 为当前页数据行
            const g = editorGlobalRowIndex(y);
            // 列界防御：x 超出列名行长度说明 jexcel 内部列状态已错乱，
            // 此时赋值会把行撑长（数组自动扩容），引发全表“列数不符”误报
            if (ed.rows[g] && x < ed.header.length) {
                ed.rows[g][x] = String(value == null ? '' : value);
            }
            ed.dirty = true;
            updateEditStatus();
        },
        oninsertrow: function(instance, rowNumber, numOfRows, rowRecords) {
            // 镜像：jexcel 在窗口内插行 → ed.rows 在对应全局位置插空行
            // （UI 上不可能在列名行之前插行；防御性钳制到第一个数据行）
            const at = editorPageStart() + Math.max(1, rowNumber);
            const blank = new Array(Math.max(1, ed.header.length)).fill('');
            for (let i = 0; i < numOfRows; i++) ed.rows.splice(at + i, 0, blank.slice());
            ed.pageLen += numOfRows;
            ed.dirty = true;
            updateEditStatus();
            updateEditorPager();
            markSuspectRows();
        },
        ondeleterow: function(instance, rowNumber, numOfRows, rowRecords) {
            // 镜像：从后往前逐行删除，避免索引位移（列名行 UI 上不可删，防御跳过）
            for (let i = numOfRows - 1; i >= 0; i--) {
                const r = rowNumber + i;
                if (r === 0) continue;
                ed.rows.splice(editorPageStart() + r, 1);
            }
            ed.pageLen = Math.max(0, ed.pageLen - numOfRows);
            ed.dirty = true;
            // 删完后当前页可能越界（删掉的是本页最后几行）→ 回退一页重渲染
            if (editorPageStart() >= ed.rows.length - 1 && ed.page > 0) {
                renderEditorPage(ed.page - 1);
                return;
            }
            updateEditStatus();
            updateEditorPager();
            markSuspectRows();
        },
        oninsertcolumn: function(instance, columnNumber, numOfColumns, columnRecords) {
            // 同 ondeletecolumn：窗口内的共享行已被 jexcel 内部插列，只镜像窗口外的行
            const inWin = jexcelWindowRows(instance);
            const want = ed.header.length + numOfColumns;
            for (const row of ed.rows) {
                if (inWin && inWin.has(row)) continue;   // 窗口内：jexcel 已处理
                if (row.length === want) continue;       // 已同步
                for (let i = 0; i < numOfColumns; i++) row.splice(columnNumber + i, 0, '');
                if (row.length < want) while (row.length < want) row.push('');
                else if (row.length > want) row.length = want;
            }
            ed.header.splice(columnNumber, 0, ...new Array(numOfColumns).fill(''));
            ed.colBase.splice(columnNumber, 0, ...new Array(numOfColumns).fill(''));
            syncJexcelColDefs(instance);
            ed.dirty = true;
            updateEditStatus();
            // 列数变了，所有行都需要重算
            markSuspectRows(true);
        },
        ondeletecolumn: function(instance, columnNumber, numOfColumns, columnRecords) {
            // jexcel 的 options.data 与 ed.rows 当前页行共享同一数组引用（setData 不克隆），
            // 内部删列已直接作用在这些行上；只对窗口外的行做镜像，否则会双删
            //（21 列删 1 列变成 19 的根源）。ed.header 在镜像之后按目标列数对齐。
            const inWin = jexcelWindowRows(instance);
            const want = ed.header.length - numOfColumns;
            for (const row of ed.rows) {
                if (inWin && inWin.has(row)) continue;   // 窗口内：jexcel 已处理
                if (row.length === want) continue;       // 已同步
                row.splice(columnNumber, numOfColumns);
                if (row.length < want) while (row.length < want) row.push('');
                else if (row.length > want) row.length = want;
            }
            ed.header.splice(columnNumber, numOfColumns);
            ed.colBase.splice(columnNumber, numOfColumns);
            syncJexcelColDefs(instance);
            ed.dirty = true;
            updateEditStatus();
            // 列数变了，所有行都需要重算
            markSuspectRows(true);
        },
        onmovecolumn: function(instance, from, to, numOfColumns) {
            // 镜像：列拖拽排序 → 全量数据源的列顺序同步调整。
            // 窗口内的行与 jexcel 共享引用（已被内部移动），只镜像窗口外的行
            const n = Math.max(1, numOfColumns || 1);
            const inWin = jexcelWindowRows(instance);
            const moveCols = (arr) => {
                const moved = arr.splice(from, n);
                arr.splice.apply(arr, [to, 0].concat(moved));
            };
            for (const row of ed.rows) {
                if (inWin && inWin.has(row)) continue;
                moveCols(row);
            }
            moveCols(ed.header);
            moveCols(ed.colBase);
            ed.dirty = true;
            updateEditStatus();
        },
        onrenamecolumn: function(instance, colIndex, oldTitle, newTitle) {
            ed.dirty = true;
            updateEditStatus();
        },
        onselection: function(instance, x1, y1, x2, y2, origin) {
            // 单击选中单元格时自动打开编辑器（模拟 Excel 行为）
            if (x1 === x2 && y1 === y2 && origin === 'cells') {
                // 延迟一下，让选中状态先完成；执行时若实例已被重建/销毁则放弃
                setTimeout(() => {
                    if (state.edit.spreadsheet !== instance) return;
                    const cell = editorCellAt(instance, x1, y1);
                    if (cell) instance.openEditor(cell, false);
                }, 0);
            }
        },
        onload: function(instance, worksheet) {
            // 工作表初次渲染完毕，标记解析失败行
            setTimeout(() => {
                if (state.edit.spreadsheet === instance) markSuspectRows();
            }, 0);
        },
    });
        
        if (!ed.spreadsheet) {
            throw new Error('jspreadsheet 实例创建失败');
        }

        // 首次打开编辑器时立即标记一次（onload 在某些情况下可能不触发）
        setTimeout(() => markSuspectRows(), 0);

        ed.pageLen = Math.max(0, ed.spreadsheet.options.data.length - 1);
        updateEditorPager();
        updateEditStatus();
    } catch (e) {
        console.error('创建 jspreadsheet 实例时出错:', e);
        ed.spreadsheet = null;
        toast(CP_I18N.t('editor.initFailFmt', { msg: e.message }), 'err');
        return;
    }
    
    // ============================================================
    // 自定义右键菜单：使用 jsuites.contextmenu 直接显示
    // ============================================================
    
    // 创建持久化的菜单元素
    let customMenuEl = document.getElementById('__spreadsheet_custom_menu');
    if (!customMenuEl) {
        customMenuEl = document.createElement('div');
        customMenuEl.id = '__spreadsheet_custom_menu';
        document.body.appendChild(customMenuEl);
    }
    if (!state.edit.customMenu && window.jSuites && jSuites.contextmenu) {
        state.edit.customMenu = jSuites.contextmenu(customMenuEl, {});
    }
    const customMenu = state.edit.customMenu;
    
    // 在容器上拦截 contextmenu（openEditModal 可能被多次调用，只绑定一次）
    if (!container.dataset.cpContextmenuBound) {
        container.dataset.cpContextmenuBound = '1';
        container.addEventListener('contextmenu', (e) => {
        // 阻止浏览器默认右键菜单
        e.preventDefault();
        e.stopPropagation();

        if (!ed.spreadsheet) return;

        // 找到 td 元素
        const td = e.target.closest('td');
        if (!td) return;

        // 判断区域：行号格（左侧 1,2,3...）/ 列字母格（A,B,C...）/ 普通数据格
        const isRowNumberCell = td.classList.contains('jexcel_row');
        const isColLetterCell = td.classList.contains('jexcel_col');

        const x = parseInt(td.getAttribute('data-x'));
        const y = parseInt(td.getAttribute('data-y'));

        if (isColLetterCell) return;  // 列标签格不显示菜单

        // 判断"行被整体选中"：jspreadsheet 把整行选中时 selectedRow === 该行 y
        const wholeRowSelected = (ed.spreadsheet.selectedRow === y);

        // 只有以下两种场景才出现"编辑本行原始 CSV 文本"：
        //   1) 右键点在行号格上
        //   2) 右键点在数据格上，但当前整行处于被选中状态
        const targetRowIndex = (isRowNumberCell || wholeRowSelected) ? y : -1;

        const items = [];

        // 行级操作（行号格右键 或 整行选中时）— 含"编辑本行原始 CSV 文本"
        if (targetRowIndex >= 0) {
            items.push({
                title: '编辑本行原始 CSV 文本',
                onclick: function() { openRowTextEditor(targetRowIndex); }
            });
            items.push({ type: 'line' });
            items.push({
                title: CP_I18N.t('editor.insertRowAbove'),
                onclick: function() {
                    // 数据窗口分页：本地行 0 是列名行，不允许在它之前插行
                    ed.spreadsheet.insertRow(1, Math.max(1, targetRowIndex), true);
                    ed.dirty = true;
                    updateEditStatus();
                }
            });
            items.push({
                title: CP_I18N.t('editor.insertRowBelow'),
                onclick: function() {
                    ed.spreadsheet.insertRow(1, targetRowIndex + 1, true);
                    ed.dirty = true;
                    updateEditStatus();
                }
            });
            items.push({
                title: CP_I18N.t('editor.deleteRow'),
                onclick: function() {
                    if (confirm(CP_I18N.t('editor.confirmDelRow', { n: targetRowIndex + 1 }))) {
                        ed.spreadsheet.deleteRow(targetRowIndex, 1);
                        ed.dirty = true;
                        updateEditStatus();
                    }
                }
            });
            items.push({ type: 'line' });
        }

        // 单元格级操作（仅在数据格上显示；行号格上不显示）
        if (!isRowNumberCell) {
            items.push({
                title: CP_I18N.t('editor.copyCell'),
                shortcut: 'Ctrl+C',
                onclick: function() {
                    const v = ed.spreadsheet.getValueFromCoords(x, y) || '';
                    navigator.clipboard && navigator.clipboard.writeText(String(v));
                }
            });
            items.push({
                title: CP_I18N.t('editor.pasteCell'),
                shortcut: 'Ctrl+V',
                onclick: function() {
                    if (!navigator.clipboard) return;
                    navigator.clipboard.readText().then(text => {
                        ed.spreadsheet.setValueFromCoords(x, y, text, true);
                        ed.dirty = true;
                        updateEditStatus();
                    });
                }
            });
            items.push({
                title: CP_I18N.t('editor.clearCell'),
                onclick: function() {
                    ed.spreadsheet.setValueFromCoords(x, y, '', true);
                    ed.dirty = true;
                    updateEditStatus();
                }
            });
            items.push({ type: 'line' });

            // 列操作
            if (!isNaN(x)) {
                const colLetter = String.fromCharCode(65 + (x % 26)) + (x >= 26 ? Math.floor(x / 26) : '');
                items.push({
                    title: CP_I18N.t('editor.insertColLeft'),
                    onclick: function() {
                        ed.spreadsheet.insertColumn(1, x, true);
                        ed.dirty = true;
                        updateEditStatus();
                    }
                });
                items.push({
                    title: CP_I18N.t('editor.insertColRight'),
                    onclick: function() {
                        ed.spreadsheet.insertColumn(1, x + 1, true);
                        ed.dirty = true;
                        updateEditStatus();
                    }
                });
                items.push({
                    title: CP_I18N.t('editor.deleteColFmt', { letter: colLetter }),
                    onclick: function() {
                        if (confirm(CP_I18N.t('editor.confirmDelCol', { letter: colLetter }))) {
                            ed.spreadsheet.deleteColumn(x, 1);
                            ed.dirty = true;
                            updateEditStatus();
                        }
                    }
                });
            }
        }

        // 去掉末尾多余的 "line" 分隔符
        while (items.length && items[items.length - 1].type === 'line') items.pop();

        if (!items.length) return;  // 空菜单不显示

        // jsuites 的菜单项只在点击菜单外部时才会关闭，任务执行完不会自动收起。
        // 给每个菜单项（含子菜单）的 onclick 包一层：任务执行完（即使中途出错）立即收起菜单
        (function wrapMenuActions(list) {
            for (const it of list || []) {
                if (it && typeof it.onclick === 'function') {
                    const fn = it.onclick;
                    it.onclick = function (el, ev) {
                        try { fn.call(this, el, ev); }
                        finally { if (customMenu) customMenu.close(); }
                    };
                }
                if (it && Array.isArray(it.submenu)) wrapMenuActions(it.submenu);
            }
        })(items);

        // 显示自定义菜单
        if (customMenu) {
            customMenu.open(e, items);
        } else {
            // 兜底：如果 jSuites.contextmenu 不可用，使用原生菜单作为逃生通道
            console.warn('jSuites.contextmenu 不可用，右键菜单无法显示');
        }
    });
    }
}

/* =====================================================================
 * 三、更新状态栏
 * ===================================================================== */
function updateEditStatus() {
    const ed = state.edit;
    if (!ed.spreadsheet) return;

    // 数据窗口分页：统计基于全量数据源 ed.rows（第 0 行为列名行），而非当前窗口
    const numRows = Math.max(0, ed.rows.length - 1);
    const numCols = ed.rows.length > 0 ? (ed.rows[0] || []).length : 0;

    els.editStatus.textContent = ed.dirty
        ? CP_I18N.t('editor.statusDirty', { rows: numRows.toLocaleString('en-US'), cols: numCols })
        : CP_I18N.t('editor.statusClean', { rows: numRows.toLocaleString('en-US'), cols: numCols });

    els.egStatusLeft.textContent = ed.dirty
        ? CP_I18N.t('editor.modifiedDot')
        : CP_I18N.t('editor.unmodifiedDot');
}

/* =====================================================================
 * 三·五、解析失败行检测与标记
 *
 * 判定规则（V1）：
 *   行的实际单元格数 ≠ 当前期望列数 (ed.header.length)  →  视为疑似解析失败
 *
 * 常见原因：
 *   - 源文件某一行里包含未转义的分隔符（Tab/逗号），把一行切成了多/少列
 *   - 源文件存在引号吞行（"..." 跨行）但解析器不支持
 *   - 源文件混用不同分隔符
 *   - 文件结尾有半截行
 *
 * 表现：
 *   1) 行号格最前面多一个橘黄色三角惊叹号 SVG
 *   2) 行号格底色变浅橘（row-suspect），方便视觉扫描
 *   3) 整行底色变淡黄（row-suspect-band）
 *   4) 工具栏"找异常行"按钮：循环跳转到下一行并闪烁高亮
 * ===================================================================== */

// 警告图标 SVG 模板（橘黄色三角 + 白色感叹号），行号格使用
const SUSPECT_ICON_SVG =
    '<svg class="row-suspect-icon" viewBox="0 0 16 16" width="11" height="11" ' +
    'aria-hidden="true" focusable="false">' +
    '<path d="M8 1.5 L14.6 13.2 a1 1 0 0 1 -0.86 1.5 H2.26 a1 1 0 0 1 -0.86 -1.5 Z" ' +
    'fill="#f59e0b" stroke="#b45309" stroke-width="0.8" stroke-linejoin="round"/>' +
    '<line x1="8" y1="6" x2="8" y2="9.5" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>' +
    '<circle cx="8" cy="11.6" r="0.8" fill="#fff"/>' +
    '</svg>';

/**
 * 计算所有"疑似解析失败"的行
 *
 * 注意：jspreadsheet 的 getData() 会把所有行 pad 到 options.columns.length
 *       所以不能直接用 getData()；必须用 options.data（未 pad 的原始数据）
 *
 * @returns {Array<{y:number, actual:number, expected:number, dir:'more'|'less'}>}
 */
function computeSuspectRowIndices() {
    const ed = state.edit;
    if (!ed.spreadsheet) return [];

    // 当前期望列数：优先用 ed.header.length（我们在 oninsertcolumn / ondeletecolumn /
    // onmovecolumn 里都会同步它）。不要优先取 jexcel 的 options.columns —— vendored
    // 4.15 在删除列后不会同步该数组（仍保留旧列数），会导致全表被误判为“列数不符”。
    let expected = (ed.header && ed.header.length) ? ed.header.length : 0;
    if (!expected && ed.spreadsheet.options && Array.isArray(ed.spreadsheet.options.columns)) {
        expected = ed.spreadsheet.options.columns.length;
    }
    if (expected <= 0) return [];

    // 全量数据源 ed.rows（含列名行；其列数恒等于期望列数，不会误报）
    // 返回的 y 为 ed.rows 的绝对下标（0 = 列名行）
    const out = [];
    for (let i = 1; i < ed.rows.length; i++) {
        const row = ed.rows[i] || [];
        const actual = row.length;
        if (actual !== expected) {
            out.push({
                y: i,
                actual: actual,
                expected: expected,
                dir: actual > expected ? 'more' : 'less',
            });
        }
    }
    return out;
}

/**
 * 把"疑似解析失败"标记画到 DOM 上
 * @param {boolean} [forceFullRescan=false] - true 时强制重算（列数变更后用）
 */
function markSuspectRows(forceFullRescan) {
    const ed = state.edit;
    if (!ed || !ed.spreadsheet) return;
    const container = document.getElementById('spreadsheet');
    if (!container) return;

    const suspects = computeSuspectRowIndices();
    const expected = (ed.header && ed.header.length)
        ? ed.header.length
        : (ed.spreadsheet.options && ed.spreadsheet.options.columns ? ed.spreadsheet.options.columns.length : 0);
    const suspectSet = new Set(suspects.map(s => s.y));

    // 缓存：避免无谓的 innerHTML 覆写
    ed._suspectSetCached = ed._suspectSetCached || new Set();
    const prev = ed._suspectSetCached;

    let changed = forceFullRescan;
    if (prev.size !== suspectSet.size) {
        changed = true;
    } else {
        for (const y of suspectSet) {
            if (!prev.has(y)) { changed = true; break; }
        }
    }
    ed._suspectSetCached = suspectSet;

    if (!changed) {
        // 集合没变，但需要保证"上一轮脉冲动画残留的 class"被清掉
        container.querySelectorAll('td.jexcel_row.row-suspect-pulse').forEach(td => {
            td.classList.remove('row-suspect-pulse');
        });
        return;
    }

    // 遍历当前页已渲染的行号格：本地 data-y → 全局行号后再比对异常集合
    const rowCells = container.querySelectorAll('td.jexcel_row');
    rowCells.forEach((cell) => {
        const y = parseInt(cell.getAttribute('data-y'), 10);
        if (isNaN(y)) return;
        const gy = editorGlobalRowIndex(y);   // ed.rows 绝对下标
        const num = (gy + 1).toString();
        if (suspectSet.has(gy)) {
            cell.classList.add('row-suspect');
            const actual = (ed.rows[gy] || []).length;
            const diff = actual - expected;
            const dirLabel = diff > 0
                ? CP_I18N.t('editor.dirMore', { n: diff })
                : (diff < 0 ? CP_I18N.t('editor.dirLess', { n: -diff }) : CP_I18N.t('editor.dirMatch'));
            cell.title = CP_I18N.t('editor.suspectTitleFmt', {
                y: gy + 1,
                actual: actual,
                expected: expected,
                dir: dirLabel
            });
            if (!cell.querySelector('.row-suspect-icon')) {
                cell.innerHTML = SUSPECT_ICON_SVG + num;
            }
            // 给整行数据格加 .row-suspect-band
            const tr = cell.parentElement;
            if (tr) {
                tr.querySelectorAll('td').forEach(td => {
                    if (!td.classList.contains('jexcel_row')) {
                        td.classList.add('row-suspect-band');
                    }
                });
            }
        } else {
            cell.classList.remove('row-suspect', 'row-suspect-active');
            if (cell.querySelector('.row-suspect-icon')) {
                cell.textContent = num;
                cell.removeAttribute('title');
            }
            // 整行 band 清除
            const tr = cell.parentElement;
            if (tr) {
                tr.querySelectorAll('td.row-suspect-band').forEach(td => {
                    td.classList.remove('row-suspect-band');
                });
            }
        }
    });
}

/**
 * 工具栏"找异常行"按钮：从上次找到的位置（或开头）起逐页扫描全量数据，
 * 找到第一个列数与期望列数不一致的行后跳到该页并高亮；按钮右侧的
 * donut 进度环实时显示扫描进度（页数比例）。
 * 数据级扫描很快（每帧处理多页），无需渲染中间页；只有命中页才真正装载。
 */
let _suspectScanning = false;
async function jumpToNextSuspectRow() {
    const ed = state.edit;
    if (!ed.spreadsheet) {
        toast(CP_I18N.t('editor.notOpen'), 'err');
        return;
    }
    if (_suspectScanning) return;   // 上一次扫描尚未结束

    // 当前期望列数
    let expected = 0;
    if (ed.spreadsheet.options && Array.isArray(ed.spreadsheet.options.columns)) {
        expected = ed.spreadsheet.options.columns.length;
    }
    if (expected <= 0 || ed.rows.length <= 1) {
        toast(CP_I18N.t('editor.suspectNone'), 'ok');
        return;
    }

    _suspectScanning = true;
    const donut = getDonut('suspectDonut');
    donut.show();
    let found = null;
    try {
        const dataCount = ed.rows.length - 1;      // 数据行数（不含列名行）
        const pages = editorPageCount();
        // 起始页：上次命中的页；没有命中记录则从第 0 页开始
        const startPage = (ed._suspectPos == null) ? 0 : editorPageOfRow(ed._suspectPos);
        const PAGES_PER_FRAME = 8;                 // 每帧扫 8 页，进度环可见地转动
        let scanned = 0;
        for (let i = 0; i < pages && !found; i++) {
            const p = (startPage + i) % pages;     // 循环扫描，绕一圈为止
            const start = p * ed.pageSize;
            const end = Math.min(start + ed.pageSize, dataCount);
            for (let g = start; g < end; g++) {
                // 同一轮里跳过上次的命中行，避免原地打转
                if (ed._suspectPos != null && i === 0 && g <= ed._suspectPos) continue;
                const actual = (ed.rows[g + 1] || []).length;
                if (actual !== expected) {
                    found = { g, actual, expected, dir: actual > expected ? 'more' : 'less' };
                    break;
                }
            }
            scanned++;
            donut.set(scanned / pages);
            if (scanned % PAGES_PER_FRAME === 0) await yieldUI();
        }
    } finally {
        _suspectScanning = false;
    }

    if (found) {
        ed._suspectPos = found.g;
        // 只装载命中页
        const p = editorPageOfRow(found.g);
        if (p !== ed.page) renderEditorPage(p);
        const localY = found.g - editorPageStart() + 1;
        const container = document.getElementById('spreadsheet');
        if (container) {
            container.querySelectorAll('td.jexcel_row.row-suspect-active').forEach(td => {
                td.classList.remove('row-suspect-active');
            });
            const cell = container.querySelector('td.jexcel_row[data-y="' + localY + '"]');
            if (cell) {
                cell.scrollIntoView({ behavior: 'smooth', block: 'center' });
                cell.classList.add('row-suspect-active', 'row-suspect-pulse');
                setTimeout(() => cell.classList.remove('row-suspect-pulse'), 2200);
            }
        }
        const dirLabel = found.dir === 'more'
            ? CP_I18N.t('editor.dirMore', { n: found.actual - found.expected })
            : CP_I18N.t('editor.dirLess', { n: found.expected - found.actual });
        toast(
            CP_I18N.t('editor.suspectFoundFmt', {
                y: found.g + 1,
                actual: found.actual,
                expected: found.expected,
                dir: dirLabel,
            }),
            'warn'
        );
    } else {
        ed._suspectPos = null;
        toast(CP_I18N.t('editor.suspectNone'), 'ok');
    }
    donut.done();
}

/* =====================================================================
 * 四、应用编辑（写回主表格）
 * ===================================================================== */

/* 把编辑器当前内容写回主表（state.rows / state.header / state.colBase）。
 * 数据窗口分页下 ed.rows 始终是全量数据（编辑即时镜像写回），
 * 这里只需先把当前窗口 flush 进 ed.rows，再从 ed.rows 取【全部页】的数据——
 * 右下角【应用】发送的是所有页的数据，与当前停留在哪一页无关。
 * 只做「提交」，不触发 applyTabToNext / 不切 tab、不重渲染主表（供切 tab 前静默 commit 使用）。 */
function commitEditorToState() {
    const ed = state.edit;
    if (!ed || !ed.spreadsheet) return;
    flushEditorPage();
    if (!ed.rows.length) return;
    const headers = ed.rows[0].slice();
    const dataRows = ed.rows.slice(1);
    if (!headers.length) return;
    state.header = headers.slice();
    state.rows = dataRows.map(r => r.slice());
    state.colBase = ed.colBase.slice(0, headers.length);
    while (state.colBase.length < headers.length) {
        state.colBase.push(headers[state.colBase.length]);
    }
    ed.dirty = false;
    if (typeof updateEditStatus === 'function') updateEditStatus();
}

function applyEditModal() {
    const ed = state.edit;
    if (!ed.spreadsheet) { toast(CP_I18N.t('editor.notOpen'), 'err'); return; }

    // 当前窗口 flush 进全量数据源，然后取全部页的数据
    flushEditorPage();
    if (ed.rows.length < 1 || !(ed.rows[0] || []).length) {
        toast(CP_I18N.t('editor.tableEmpty'), 'err');
        return;
    }

    // 第一行是列名
    const headers = ed.rows[0].slice();
    // 其余行是数据
    const dataRows = ed.rows.slice(1);

    if (!headers.length) {
        toast(CP_I18N.t('editor.tableEmpty'), 'err');
        return;
    }
    
    // 更新主状态
    state.header = headers.slice();
    state.rows = dataRows.map(row => row.slice());
    state.colBase = ed.colBase.slice(0, headers.length);
    
    // 如果列数改变，需要调整 colBase
    while (state.colBase.length < headers.length) {
        state.colBase.push(headers[state.colBase.length]);
    }
    
    // 重新计算和渲染
    syncGeneLenCols();
    updateAutoLenInfo();
    if (typeof updateIdCard === 'function') updateIdCard();   // 行数 / 列数可能已变
    afterDataLoad();
    computeDiff();
    renderStats();
    renderHeader();
    renderTable();
    updateRenameInfo();
    updateEditPanel();
    els.tableCard.hidden = false;
    els.statsCard.hidden = false;
    els.main.classList.add('loaded');
    
    ed.dirty = false;
    updateEditStatus();

    toast(CP_I18N.t('editor.tabAppliedFmt', {
        rows: state.rows.length.toLocaleString('en-US'),
        cols: state.header.length
    }), 'ok');
}

/* =====================================================================
 * 五、还原（放弃全部修改）
 * ===================================================================== */
function resetEditModal() {
    const ed = state.edit;
    if (!ed.open) return;
    
    if (ed.dirty && !confirm('确定要放弃所有修改并还原到打开编辑器时的状态吗？')) {
        return;
    }
    
    // 恢复快照
    ed.header = ed.srcHeader.slice();
    ed.rows = ed.srcRows.map(r => r.slice());
    ed.colBase = ed.srcColBase.slice();
    ed.dirty = false;
    
    // 重新初始化 jspreadsheet
    destroySpreadsheet();
    
    openEditModal();
    toast(CP_I18N.t('editor.restored'), 'ok');
}

/* =====================================================================
 * 六、关闭编辑器
 * ===================================================================== */
function closeEditModal() {
    const ed = state.edit;
    if (ed.dirty && !confirm('有未保存的修改，确定要关闭吗？')) {
        return;
    }
    
    destroySpreadsheet();
    
    ed.open = false;
    els.mainEdit.hidden = true;
}

/* =====================================================================
 * 七、行文本编辑与重新解析（独立 window.open 弹窗模式）
 *
 * 设计：
 *   - 主窗口调用 window.open('row-editor.html', ...) 打开独立编辑窗口
 *   - 主窗口把行数据 postMessage 给弹窗
 *   - 弹窗编辑完成后，把新的单元格列表 postMessage 回来
 *   - 主窗口把新单元格写回 spreadsheet
 *
 * 这样既不会占用主窗口的 DOM，也能并排放置多个编辑器窗口，符合
 * "像 Excel / 文本编辑器一样分别打开每个待修复的行"的体验。
 * ===================================================================== */
let rowEditorWin = null;            // 当前行编辑器窗口的引用
let rowEditorReady = false;         // 弹窗是否已经发出 ready 信号
let rowEditorInitPayload = null;    // 主窗口里排队等待发送给弹窗的初始化数据
let rowEditorInitTimer = null;      // 发送 init 的轮询定时器（兜底）

function _sendInitToRowEditor(win) {
    if (!rowEditorInitPayload) return;
    try {
        win.postMessage({
            type: 'row-editor-init',
            rowIndex: rowEditorInitPayload.rowIndex,
            cells: rowEditorInitPayload.cells,
            headers: rowEditorInitPayload.headers,
        }, '*');
        rowEditorInitPayload = null;
        if (rowEditorInitTimer) { clearInterval(rowEditorInitTimer); rowEditorInitTimer = null; }
    } catch (e) {
        console.warn('行编辑器 postMessage(init) 失败：', e);
    }
}

function openRowTextEditor(rowIndex) {
    const ed = state.edit;
    if (!ed.spreadsheet) {
        toast(CP_I18N.t('editor.notInitialized'), 'err');
        return;
    }

    const data = ed.spreadsheet.getData();
    if (rowIndex < 0 || rowIndex >= data.length) {
        toast(CP_I18N.t('editor.invalidRow'), 'err');
        return;
    }

    // 如果已经有未关闭的窗口，先聚焦它（避免重复打开）
    if (rowEditorWin && !rowEditorWin.closed) {
        try { rowEditorWin.focus(); } catch (e) {}
        rowEditorInitPayload = {
            rowIndex: rowIndex,
            cells: data[rowIndex].slice(),
            headers: (data[0] || []).slice(),
        };
        _sendInitToRowEditor(rowEditorWin);
        return;
    }

    // 用相对路径打开同目录的 row-editor.html
    const popupUrl = (function () {
        // 推断当前页面里 row-editor.html 的相对或绝对位置
        // 一般情况是同级目录，直接写相对路径 file 协议也可工作
        return 'row-editor.html';
    })();

    // 居中放置：让弹窗出现在主窗口的右侧，便于并排查看
    const w = 720, h = 460;
    let left = (window.screenX || 0) + Math.max(0, Math.floor((window.outerWidth - w) / 2)) + 40;
    let top  = (window.screenY || 0) + Math.max(0, Math.floor((window.outerHeight - h) / 2));

    const features = [
        `width=${w}`, `height=${h}`, `left=${left}`, `top=${top}`,
        'resizable=yes', 'scrollbars=no',
        'menubar=no', 'toolbar=no', 'location=no', 'status=no',
    ].join(',');

    try {
        rowEditorWin = window.open(popupUrl, 'countpal_row_editor_' + Date.now(), features);
    } catch (e) {
        toast(CP_I18N.t('editor.rowWinBlocked'), 'err');
        return;
    }

    if (!rowEditorWin) {
        toast(CP_I18N.t('editor.rowWinBlocked'), 'err');
        return;
    }

    rowEditorReady = false;
    rowEditorInitPayload = {
        rowIndex: rowIndex,
        cells: data[rowIndex].slice(),
        headers: (data[0] || []).slice(),
    };

    // 兜底：每 250ms 尝试发送一次 init，直到弹窗发出 ready 信号为止
    if (rowEditorInitTimer) clearInterval(rowEditorInitTimer);
    rowEditorInitTimer = setInterval(() => {
        if (!rowEditorWin || rowEditorWin.closed) {
            clearInterval(rowEditorInitTimer);
            rowEditorInitTimer = null;
            return;
        }
        _sendInitToRowEditor(rowEditorWin);
    }, 250);
}

/**
 * 处理来自行编辑器弹窗的消息
 */
function _handleRowEditorMessage(ev) {
    const data = ev && ev.data;
    if (!data || typeof data.type !== 'string') return;

    // 兼容：弹窗通知它已就绪
    if (data.type === 'row-editor-ready') {
        rowEditorReady = true;
        _sendInitToRowEditor(ev.source);
        return;
    }
    // 兼容：弹窗通知它已关闭
    if (data.type === 'row-editor-closed' || data.type === 'row-editor-cancel') {
        rowEditorWin = null;
        if (rowEditorInitTimer) { clearInterval(rowEditorInitTimer); rowEditorInitTimer = null; }
        return;
    }
    // 应用编辑结果
    if (data.type === 'row-editor-apply') {
        _applyRowEditorResult(data.rowIndex, data.cells);
        // 不主动关闭窗口，弹窗自己会关闭；这里清空主窗口引用
        rowEditorWin = null;
        if (rowEditorInitTimer) { clearInterval(rowEditorInitTimer); rowEditorInitTimer = null; }
        return;
    }
}

function _applyRowEditorResult(rowIndex, cells) {
    const ed = state.edit;
    if (!ed.spreadsheet) return;
    if (typeof rowIndex !== 'number' || rowIndex < 0) return;
    if (!Array.isArray(cells)) return;

    const data = ed.spreadsheet.getData();
    if (rowIndex >= data.length) return;

    const oldCellCount = data[rowIndex].length;
    const nCols = ed.header.length;

    // 替换该行的所有单元格（jexcel 窗口的列数固定，超出的列写不进去）
    for (let c = 0; c < Math.min(cells.length, nCols); c++) {
        ed.spreadsheet.setValueFromCoords(c, rowIndex, cells[c], true);
    }

    // 如果新解析的单元格数少于原来的，清空多余的单元格
    for (let c = cells.length; c < oldCellCount; c++) {
        if (c < nCols) ed.spreadsheet.setValueFromCoords(c, rowIndex, '', true);
    }

    // 镜像写回全量数据源：该行整体替换为新解析结果（保留 jexcel 列数之外的单元格）
    const g = editorGlobalRowIndex(rowIndex);
    if (ed.rows[g]) {
        const n = Math.max(nCols, cells.length);
        const row = new Array(n);
        for (let c = 0; c < n; c++) row[c] = String(c < cells.length ? (cells[c] == null ? '' : cells[c]) : '');
        ed.rows[g] = row;
    }

    ed.dirty = true;
    updateEditStatus();
    markSuspectRows();
    toast(CP_I18N.t('editor.reparsedFmt', {
        n: editorGlobalRowIndex(rowIndex) + 1,
        cells: cells.length
    }), 'ok');
}

// 监听来自弹窗的消息
window.addEventListener('message', _handleRowEditorMessage);

/* =====================================================================
 * 八、批量清洗功能
 * ===================================================================== */

// 删空行（作用于全量数据源所有页，完成后重渲染当前页）
function editDelEmptyRows() {
    const ed = state.edit;
    if (!ed.spreadsheet) return;

    flushEditorPage();
    const keep = [];
    let removed = 0;
    for (let i = 0; i < ed.rows.length; i++) {
        const row = ed.rows[i] || [];
        const isEmpty = row.every(cell => !String(cell == null ? '' : cell).trim());
        // 第 0 行是列名行，永不删除
        if (isEmpty && i > 0) { removed++; continue; }
        keep.push(i);
    }

    if (!removed) {
        toast(CP_I18N.t('editor.noEmptyRows'), 'err');
        return;
    }

    ed.rows = keep.map(i => ed.rows[i]);
    ed.dirty = true;
    ed.page = Math.min(ed.page, editorPageCount() - 1);
    renderEditorPage(ed.page);
    toast(CP_I18N.t('editor.delEmptyFmt', { n: removed }), 'ok');
}

// 删重复行名（作用于全量数据源所有页）
function editDedupRows() {
    const ed = state.edit;
    if (!ed.spreadsheet) return;

    flushEditorPage();
    const seen = new Set();
    const keep = [];
    let removed = 0;
    for (let i = 0; i < ed.rows.length; i++) {
        const name = String((ed.rows[i] || [])[0] || '').trim();
        // 第 0 行是列名行，永不删除
        if (i > 0 && seen.has(name)) { removed++; continue; }
        seen.add(name);
        keep.push(i);
    }

    if (!removed) {
        toast(CP_I18N.t('editor.noDupNames'), 'err');
        return;
    }

    ed.rows = keep.map(i => ed.rows[i]);
    ed.dirty = true;
    ed.page = Math.min(ed.page, editorPageCount() - 1);
    renderEditorPage(ed.page);
    toast(CP_I18N.t('editor.delDupFmt', { n: removed }), 'ok');
}

// 去首尾空格（作用于全量数据源所有页）
function editTrimCells() {
    const ed = state.edit;
    if (!ed.spreadsheet) return;

    flushEditorPage();
    let cellCount = 0;

    // 处理所有单元格（包括第一行的列名）
    for (let r = 0; r < ed.rows.length; r++) {
        const row = ed.rows[r] || [];
        for (let c = 0; c < row.length; c++) {
            const val = String(row[c] == null ? '' : row[c]);
            const trimmed = val.trim();
            if (val !== trimmed) {
                row[c] = trimmed;
                cellCount++;
            }
        }
    }

    if (!cellCount) {
        toast(CP_I18N.t('editor.noTrim'), 'err');
        return;
    }

    ed.dirty = true;
    renderEditorPage(ed.page);
    toast(CP_I18N.t('editor.trimFmt', { n: cellCount.toLocaleString('en-US') }), 'ok');
}

// 下载 CSV（导出全量数据源所有页；数据窗口下 jspreadsheet.download 只含当前页，不可用）
function editDownloadCsv() {
    const ed = state.edit;
    if (!ed.spreadsheet) return;

    flushEditorPage();
    const escCsvCell = (v) => {
        const s = String(v == null ? '' : v);
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const nCols = ed.rows.length ? (ed.rows[0] || []).length : 0;
    const lines = [];
    for (const row of ed.rows) {
        const cells = [];
        for (let c = 0; c < nCols; c++) cells.push(escCsvCell(row[c]));
        lines.push(cells.join(','));
    }
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'countpal_edited.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(CP_I18N.t('editor.csvDownloaded'), 'ok');
}

/* =====================================================================
 * 八、搜索功能
 * ===================================================================== */
let searchMatches = [];
let searchIndex = -1;

function openSearchDialog() {
    if (!state.edit.spreadsheet || !els.searchDialog || !els.searchInput) return;
    els.searchDialog.hidden = false;
    els.searchInput.value = '';
    if (els.searchResult) els.searchResult.textContent = '';
    searchMatches = [];
    searchIndex = -1;
    setTimeout(() => els.searchInput.focus(), 50);
}

function closeSearchDialog() {
    if (!els.searchDialog) return;
    els.searchDialog.hidden = true;
    clearSearchHighlight();
}

function clearSearchHighlightDom() {
    const host = document.getElementById('spreadsheet');
    if (host) {
        host.querySelectorAll('td.search-highlight, td.search-highlight-active').forEach(td => {
            td.classList.remove('search-highlight', 'search-highlight-active');
        });
    }
}

function clearSearchHighlight() {
    // 清空匹配并取消进行中的扫描
    searchScanId++;
    searchMatches = [];
    searchIndex = -1;
    clearSearchHighlightDom();
    getDonut('searchDonut').hide();
}

/* jspreadsheet v4 的 getCell(cellName) 只接受 "A10" 形式的单元格名，
 * 传坐标 (x, y) 会把坐标当单元格名解析，轻则取错格、重则抛
 * "Cannot read properties of undefined (reading 'undefined')"。
 * 坐标取格统一走这里（内部用官方 API getCellFromCoords，并带防护）。
 */
function editorCellAt(instance, x, y) {
    if (!instance || typeof instance.getCellFromCoords !== 'function') return null;
    try {
        return instance.getCellFromCoords(x, y) || null;
    } catch (e) {
        return null;
    }
}

/* ---------------- 逐页异步搜索 ----------------
 * 数据窗口分页下，编辑器 DOM 里只有当前页；因此搜索完全基于全量数据源
 * ed.rows 逐页扫描（每帧扫若干页，进度环显示页数进度），
 * 命中后用 setData 装载目标页再补高亮——绝不把整张表读进一个页面。
 * match.row 为 ed.rows 绝对下标（0 = 列名行）。
 */
let searchScanId = 0;        // 递增令牌：新输入取消旧扫描
let searchScanning = false;

async function performSearchAsync() {
    const ed = state.edit;
    if (!ed.spreadsheet || !els.searchInput || !els.searchResult) return;

    const keyword = els.searchInput.value.trim();
    if (!keyword) {
        clearSearchHighlight();
        els.searchResult.textContent = '';
        return;
    }

    const caseSensitive = els.searchCaseSensitive ? els.searchCaseSensitive.checked : false;
    const searchText = caseSensitive ? keyword : keyword.toLowerCase();

    const myId = ++searchScanId;     // 新扫描开始 → 旧扫描自动作废
    searchScanning = true;
    searchMatches = [];
    searchIndex = -1;
    clearSearchHighlightDom();
    const donut = getDonut('searchDonut');
    donut.show();

    const total = ed.rows.length;
    const pages = editorPageCount();
    const rowsPerFrame = ed.pageSize * 5;   // 每帧扫 5 页，进度环可见地转动
    let jumped = false;
    try {
        for (let start = 0; start < total; start += rowsPerFrame) {
            if (searchScanId !== myId) return;   // 已被新输入 / 关闭取消
            const end = Math.min(start + rowsPerFrame, total);
            for (let r = start; r < end; r++) {
                const row = ed.rows[r] || [];
                for (let c = 0; c < row.length; c++) {
                    const v = String(row[c] == null ? '' : row[c]);
                    const t = caseSensitive ? v : v.toLowerCase();
                    if (t.includes(searchText)) searchMatches.push({ row: r, col: c });
                }
            }
            donut.set(end / total);
            if (searchMatches.length && !jumped) {
                // 第一处命中立即跳页高亮，扫描继续在后台统计总数
                jumped = true;
                searchIndex = 0;
                jumpToSearchMatch(0);
            }
            els.searchResult.textContent = CP_I18N.t('editor.findScanningFmt', {
                n: searchMatches.length.toLocaleString('en-US'),
                page: Math.min(pages, Math.floor(end / ed.pageSize) + 1),
                pages: pages,
            });
            await yieldUI();
        }
    } finally {
        searchScanning = false;
    }
    if (searchScanId !== myId) return;   // 已取消

    donut.done();
    if (searchMatches.length) {
        if (!jumped) {
            searchIndex = 0;
            jumpToSearchMatch(0);
        }
        els.searchResult.textContent = CP_I18N.t('editor.findResultFmt', { n: searchMatches.length });
    } else {
        els.searchResult.textContent = CP_I18N.t('editor.findNoResult');
    }
}

/* 跳到指定匹配（可能跨页）：装载目标页 → 本地坐标高亮 */
function jumpToSearchMatch(index) {
    const ed = state.edit;
    if (!ed.spreadsheet || !els.searchResult || index < 0 || index >= searchMatches.length) return;

    const match = searchMatches[index];
    const p = match.row === 0 ? 0 : editorPageOfRow(match.row - 1);
    if (p !== ed.page) renderEditorPage(p);
    // 本地行号：列名行 0；数据行 g 的本地 y = g - pageStart + 1
    const localY = match.row === 0 ? 0 : (match.row - 1) - editorPageStart() + 1;
    const cell = editorCellAt(ed.spreadsheet, match.col, localY);
    if (cell) {
        clearSearchHighlightDom();
        cell.classList.add('search-highlight', 'search-highlight-active');
        cell.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }

    els.searchResult.textContent = CP_I18N.t('editor.findPosFmt', {
        i: index + 1,
        total: searchMatches.length.toLocaleString('en-US'),
    });
}

function searchNext() {
    if (searchMatches.length === 0) {
        performSearchAsync();
        return;
    }
    searchIndex = (searchIndex + 1) % searchMatches.length;
    jumpToSearchMatch(searchIndex);
}

function searchPrev() {
    if (searchMatches.length === 0) {
        performSearchAsync();
        return;
    }
    searchIndex = (searchIndex - 1 + searchMatches.length) % searchMatches.length;
    jumpToSearchMatch(searchIndex);
}

/* =====================================================================
 * 九、绑定事件
 * ===================================================================== */
function bindEditEvents() {
    // 菜单栏按钮
    if (els.editSearchBtn) els.editSearchBtn.onclick = openSearchDialog;
    if (els.editDelEmptyBtn) els.editDelEmptyBtn.onclick = editDelEmptyRows;
    if (els.editDedupBtn) els.editDedupBtn.onclick = editDedupRows;
    if (els.editTrimBtn) els.editTrimBtn.onclick = editTrimCells;
    if (els.editFindSuspectBtn) els.editFindSuspectBtn.onclick = jumpToNextSuspectRow;

    // 编辑器数据窗口分页器
    if (els.edPagerPrev) els.edPagerPrev.onclick = () => renderEditorPage(state.edit.page - 1);
    if (els.edPagerNext) els.edPagerNext.onclick = () => renderEditorPage(state.edit.page + 1);
    if (els.edPagerSize) {
        els.edPagerSize.onchange = () => {
            const ed = state.edit;
            const v = parseInt(els.edPagerSize.value, 10);
            if (!v || v < 10) return;
            flushEditorPage();
            ed.pageSize = v;
            renderEditorPage(0);
        };
    }

    // 搜索对话框
    let searchDebounce = null;
    if (els.searchCloseBtn) els.searchCloseBtn.onclick = closeSearchDialog;
    if (els.searchInput) {
        els.searchInput.oninput = () => {
            // 防抖 250ms：输入停顿后再开始逐页扫描
            if (searchDebounce) clearTimeout(searchDebounce);
            searchDebounce = setTimeout(() => {
                searchDebounce = null;
                performSearchAsync();
            }, 250);
        };
        els.searchInput.onkeydown = (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) searchPrev();
                else searchNext();
            } else if (e.key === 'Escape') {
                closeSearchDialog();
            }
        };
    }
    if (els.searchPrevBtn) els.searchPrevBtn.onclick = searchPrev;
    if (els.searchNextBtn) els.searchNextBtn.onclick = searchNext;
    if (els.searchCaseSensitive) els.searchCaseSensitive.onchange = performSearchAsync;
    
    // 底部操作按钮
    if (els.editApplyBtn) els.editApplyBtn.onclick = applyEditModal;
    if (els.editResetBtn) els.editResetBtn.onclick = resetEditModal;
    if (els.editDownloadBtn) els.editDownloadBtn.onclick = editDownloadCsv;
    
    // 全局 Ctrl+F 快捷键
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'f' && els.mainEdit && !els.mainEdit.hidden) {
            e.preventDefault();
            openSearchDialog();
        } else if (e.key === 'Escape' && els.searchDialog && !els.searchDialog.hidden) {
            closeSearchDialog();
        }
    });
}
