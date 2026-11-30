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
 *   - js/quantpal/normalize.js 的 selectNormKind / afterDataLoad
 *   - js/quantpal/rename.js 的 updateRenameInfo
 * 
 * 对外提供：updateEditPanel / openEditModal / closeEditModal / 
 *           applyEditModal / resetEditModal / bindEditEvents / syncEditorHeader
 * ===================================================================== */
'use strict';

/* ---------------- 编辑器状态 ---------------- */
state.edit = {
    open: false,
    spreadsheet: null,    // jspreadsheet 实例
    spreadsheetHost: null, // 承载实例的内部宿主元素（每次初始化都新建）
    customMenu: null,      // 右键菜单实例（整个生命周期只创建一次）
    header: [],           // 列名（工作副本）
    rows: [],             // 表格窗口使用的等长行，第 0 行为列名行
    rawRows: [],          // 保留原始列数的完整行，用于异常检测与纯文本修复
    colBase: [],          // 各列"原始列名"（供列名替换模块作键）
    srcHeader: [],        // 打开时快照（【还原】用）
    srcRows: [],
    srcRawRows: [],
    srcColBase: [],
    dirty: false,
    // —— 数据窗口分页：jspreadsheet 一次只装载一页行，ed.rows 始终是全量数据，
    //    编辑 / 插行 / 删行 / 增删列都即时镜像写回 ed.rows（见各事件回调）。
    //    右下角【应用】发送的是 ed.rows 全量数据，与当前页无关。
    pageSize: 200,        // 每页数据行数（不含列名行）
    page: 0,              // 当前页（0 基，按数据行计）
    pageLen: 0,           // 当前窗口内的数据行数（把窗口写回 ed.rows 时用）
};

/* Clean & edit 卡片使用“本次上传后是否产生过编辑”的持久痕迹；
 * ed.dirty 只表示编辑器尚未提交的修改，提交后清零不影响这里的记录。 */
state.tidyEdited = false;

/* 完整性闸门状态：表格有结构 / 内容问题时，后续流程（长度列识别、列重排、改名…）
 * 全部锁住，直到用户在表格里把问题清干净。 */
state.tidyBlocked = false;
state.tidyIssues = null;   // { ok, issues: 数量, rows: 行号 }
state._tidyBlockEdited = false;   // 锁住之后用户是否动过表格（动过才允许自动解锁）

function resetTidyEditTrace() {
    const c = state.nameChoices;
    // 双标识文件初次载入会自动选择 Gene ID；按产品规则，这也算一次编辑。
    state.tidyEdited = !!(c && Array.isArray(c.symVals) && Array.isArray(c.idVals));
}

function markTidyEdited() {
    if (state.tidyEdited) return;
    state.tidyEdited = true;
    updateEditPanel();
}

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
    return y === 0 ? 0 : editorPageStart() + y;
}
/* 异常扫描与纯文本修复读取未补齐、未截断的原始行副本。 */
function editorSourceRows() {
    const ed = state.edit;
    return Array.isArray(ed.rawRows) && ed.rawRows.length === ed.rows.length
        ? ed.rawRows : ed.rows;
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
    if (Array.isArray(ed.rawRows) && ed.rawRows.length === ed.rows.length) {
        ed.rawRows[0] = data[0].slice();
        for (let i = 0; i < pageRows.length; i++) {
            const raw = ed.rawRows[1 + start + i];
            if (!raw) continue;
            for (let c = 0; c < pageRows[i].length; c++) {
                const v = String(pageRows[i][c] == null ? '' : pageRows[i][c]);
                // 表格显示时补出的尾部空格不写回原始短行；真实编辑仍由 onchange 写入。
                if (c >= raw.length && v === '') continue;
                raw[c] = v;
            }
        }
    }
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
/* 列名在 state.header 里被改写后（改名 / 还原改名等），把编辑器的列名同步过去：
 *   ed.header   —— 期望列名（列数等判断用）
 *   ed.rows[0]  —— 列名行（jspreadsheet 窗口首行，用户看到的那一行）
 * 不同步的话，主工作区仍显示旧列名；而且 commitEditorToState() / applyEditModal()
 * 会用 ed.rows[0] 覆盖 state.header，把改名结果又写回旧列名。
 * 必须先 flush：正在编辑的单元格要先写回全量数据源，否则这一步会丢掉用户的编辑。 */
function syncEditorHeader() {
    const ed = state.edit;
    if (!ed || !ed.spreadsheet || !ed.rows || !ed.rows.length) return;
    const names = (state.header || []).map(v => String(v == null ? '' : v));
    if (!names.length) return;
    flushEditorPage();
    ed.header = names;
    ed.rows[0] = names.slice();
    if (ed.rawRows && ed.rawRows.length) ed.rawRows[0] = names.slice();
    renderEditorPage(Number.isFinite(ed.page) ? ed.page : 0);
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
    if (els.editBtn) els.editBtn.disabled = !has;
    if (typeof updateTidyCards === 'function') updateTidyCards();
    if (!has) {
        setCallout(els.editInfo, 'info', '');
        return;
    }
    const edited = !!state.tidyEdited;
    setCallout(els.editInfo, edited ? 'ok' : 'info', edited
        ? 'Table has been edited.'
        : 'Table has not been edited since upload.');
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
    // rawRecords：原始文档逐条记录原文，同样按行下标对齐，需同步剔除
    if (Array.isArray(state.rawRecords) && state.rawRecords.length === n) {
        state.rawRecords = keepIdx.map(i => state.rawRecords[i]);
    }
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
    const pruned = pruneAllEmptyRowsInState();
    if (pruned > 0) markTidyEdited();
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
    ed.rawRows = [ed.header.slice(), ...state.rows.map(r =>
        r.map(v => String(v == null ? '' : v))
    )];

    // 表格窗口仍需等长行；rawRows 另行保留短行和长行，供异常检测与修复。
    ed.rows = [
        ed.header.slice(),
        ...state.rows.map(r => {
            const a = new Array(ed.header.length);
            for (let c = 0; c < ed.header.length; c++) a[c] = String(r[c] == null ? '' : r[c]);
            return a;
        })
    ];

    ed.colBase = (state.colBase && state.colBase.length === ed.header.length)
        ? state.colBase.map(v => String(v == null ? '' : v))
        : ed.header.slice();

    // 原始文档（逐条记录原文）+「表格列 → 原始文档列」映射：
    //   ed.rawRecords[0] = 原始文档的表头行原文
    //   ed.rawRecords[i] = 第 i 条数据行在原始文档中的原文（与 ed.rows 下标对齐）
    //   ed.colMap[c]     = 表格第 c 列的数据来自原始文档的第几列（-1 = 手工新增列，无原始来源）
    // 这两份数据支撑「编辑原始文本」：弹窗里改的是原始记录原文，
    // 应用时按 colMap 把重新解析出的字段放回表格对应的列。
    ed.rawRecords = [
        String(state.rawHeaderText || ''),
        ...(Array.isArray(state.rawRecords)
            ? state.rawRecords.map(v => String(v == null ? '' : v))
            : [])
    ];
    ed.colMap = (state.colMap && state.colMap.length === ed.header.length)
        ? state.colMap.slice()
        : ed.header.map((_, i) => i);

    // 行名（表格第 1 列）在「原始文档」里的位置：
    //   rawNc.sym / rawNc.id —— 原始表头里的 Gene Symbol / Gene ID 列号
    // 用途：弹窗里改的是原始记录，应用后这一行要按 relayout 的同一套规则重算行名
    //      （主标识取自原始文档；Symbol / ID 都在时用另一列标识做重名消歧后缀）。
    {
        const rawDelim = (state.rawDelim === '\t') ? '\t' : ',';
        const rawHeaderText = String(ed.rawRecords[0] || '');
        const rawHeaderFields = rawHeaderText ? parseCsvRecord(rawHeaderText, rawDelim) : [];
        const nc = (typeof findNameCols === 'function')
            ? findNameCols(rawHeaderFields)
            : { sym: -1, id: -1 };
        ed.rawNc = { sym: nc.sym, id: nc.id };
    }

    // 保存快照
    ed.srcHeader = ed.header.slice();
    ed.srcRows = ed.rows.map(r => r.slice());
    ed.srcRawRows = ed.rawRows.map(r => r.slice());
    ed.srcColBase = ed.colBase.slice();
    ed.srcRawRecords = ed.rawRecords.slice();
    ed.srcColMap = ed.colMap.slice();
    ed.dirty = false;
    ed.open = true;
    ed.page = 0;          // 每次打开回到第一页
    
    if (els.editEmpty) els.editEmpty.hidden = true;
    
    // 载入数据后刷新【Rename columns】按钮的可用状态：
    // TidyPal 停在 import 阶段，共享层的 switchTab('process') 不会触发，
    // 必须在这里显式更新，否则按钮会一直停在 HTML 里的 disabled 状态。
    if (typeof updateRenameInfo === 'function') updateRenameInfo();
    
    // 获取容器
    const container = document.getElementById('spreadsheet');
    if (!container) {
        console.error('spreadsheet container not found');
        return;
    }
    
    // 销毁旧实例，并在全新宿主元素上准备初始化
    // （复用同一元素重建会触发 jspreadsheet 内部残留状态错误）
    const host = prepareSpreadsheetHost();
    if (!host) {
        console.error('spreadsheet container not found');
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
        csvFileName: tidypalCsvFileName().replace(/\.csv$/, ''),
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
                const v = String(value == null ? '' : value);
                ed.rows[g][x] = v;
                if (ed.rawRows && ed.rawRows[g]) ed.rawRows[g][x] = v;
                _syncRawRecordCell(g, x, v);   // 同步更新内存中的原始文档
            }
            ed.dirty = true;
            updateEditStatus();
            // 闸门开着时，改完单元格要能立刻复检（问题清零 → 自动补跑流程）
            scheduleSuspectRescan();
        },
        oninsertrow: function(instance, rowNumber, numOfRows, rowRecords) {
            // 镜像：jexcel 在窗口内插行 → ed.rows 在对应全局位置插空行
            // （UI 上不可能在列名行之前插行；防御性钳制到第一个数据行）
            const at = editorPageStart() + Math.max(1, rowNumber);
            const blank = new Array(Math.max(1, ed.header.length)).fill('');
            for (let i = 0; i < numOfRows; i++) {
                ed.rows.splice(at + i, 0, blank.slice());
                ed.rawRows.splice(at + i, 0, blank.slice());
                // 新行没有原始文档来源 → 原文留空
                if (ed.rawRecords) ed.rawRecords.splice(at + i, 0, '');
            }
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
                const g = editorPageStart() + r;
                ed.rows.splice(g, 1);
                ed.rawRows.splice(g, 1);
                if (ed.rawRecords) ed.rawRecords.splice(g, 1);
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
            for (const row of ed.rawRows) {
                for (let i = 0; i < numOfColumns; i++) row.splice(columnNumber + i, 0, '');
            }
            ed.header.splice(columnNumber, 0, ...new Array(numOfColumns).fill(''));
            ed.colBase.splice(columnNumber, 0, ...new Array(numOfColumns).fill(''));
            // 手工新增的列没有原始文档来源 → 映射记为 -1
            if (ed.colMap) ed.colMap.splice(columnNumber, 0, ...new Array(numOfColumns).fill(-1));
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
            for (const row of ed.rawRows) row.splice(columnNumber, numOfColumns);
            ed.header.splice(columnNumber, numOfColumns);
            ed.colBase.splice(columnNumber, numOfColumns);
            if (ed.colMap) ed.colMap.splice(columnNumber, numOfColumns);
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
            for (const row of ed.rawRows) moveCols(row);
            moveCols(ed.header);
            moveCols(ed.colBase);
            if (ed.colMap) moveCols(ed.colMap);   // 列映射跟着列一起移动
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
                if (state.edit.spreadsheet !== instance) return;
                const suspects = markSuspectRows();
                if (suspects.length) {
                    toast(`${suspects.length} anomaly row${suspects.length === 1 ? '' : 's'} detected. Use Find anomaly rows to locate them.`, 'warn');
                }
            }, 0);
        },
    });
        
        if (!ed.spreadsheet) {
            throw new Error('failed to create the jspreadsheet instance');
        }

        // 首次打开编辑器时立即标记一次（onload 在某些情况下可能不触发）
        setTimeout(() => markSuspectRows(), 0);

        ed.pageLen = Math.max(0, ed.spreadsheet.options.data.length - 1);
        updateEditorPager();
        updateEditStatus();
    } catch (e) {
        console.error('Error while creating the jspreadsheet instance:', e);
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
                title: 'Edit the raw CSV text of this row',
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
            console.warn('jSuites.contextmenu is unavailable — the context menu cannot be shown');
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
    if (ed.dirty) { markTidyEdited(); state._tidyBlockEdited = true; }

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
 * 三·五、行级异常检测与标记
 *
 * 基于 rawRows 检查列数不符、空单元格、分隔符残留、数字间误用空格、
 * 首尾空格、重复行名，以及主要数值列中的非数值内容。
 * 行号和整行显示警告样式；Find anomaly rows 在完整数据中循环定位。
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

const NUMERIC_TOKEN = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`;
const NUMERIC_CELL_RE = new RegExp(`^\\s*${NUMERIC_TOKEN}\\s*$`);
const NUMERIC_LIST_RE = new RegExp(`^\\s*${NUMERIC_TOKEN}(?:\\s+${NUMERIC_TOKEN})+\\s*$`);

function editorRowNameCounts(rows) {
    const counts = new Map();
    for (let i = 1; i < rows.length; i++) {
        const name = String((rows[i] || [])[0] == null ? '' : (rows[i] || [])[0]).trim();
        if (name) counts.set(name, (counts.get(name) || 0) + 1);
    }
    return counts;
}

/* 只把绝大多数非空值都是数值的列当作数值列，避免误伤文本注释列。 */
function editorNumericColumns(rows, expected) {
    const stats = Array.from({ length: expected }, () => ({ total: 0, numeric: 0 }));
    for (let i = 1; i < rows.length; i++) {
        const row = rows[i] || [];
        for (let c = 1; c < expected; c++) {
            const text = String(row[c] == null ? '' : row[c]).trim();
            if (!text) continue;
            stats[c].total++;
            if (NUMERIC_CELL_RE.test(text)) stats[c].numeric++;
        }
    }
    const columns = new Set();
    for (let c = 1; c < expected; c++) {
        const s = stats[c];
        if (s.numeric > 0 && s.numeric / s.total >= 0.8) columns.add(c);
    }
    return columns;
}

/* 返回一行中可定位、可通过表格或纯文本行编辑器修复的问题。 */
function inspectEditorRow(row, expected, nameCounts, numericColumns) {
    const raw = Array.isArray(row) ? row : [];
    const issues = [];
    const actual = raw.length;
    if (actual !== expected) issues.push({ type: 'width' });

    let empty = 0, delimiters = 0, whitespace = 0, nonNumeric = 0;
    for (let c = 0; c < expected; c++) {
        const missing = c >= actual || raw[c] == null;
        const text = String(missing ? '' : raw[c]);
        const trimmed = text.trim();
        if (!trimmed) { empty++; continue; }
        if (text !== trimmed) whitespace++;
        if (text.includes(';') || text.includes(',') || (c > 0 && NUMERIC_LIST_RE.test(text))) {
            delimiters++;
        } else if (numericColumns && numericColumns.has(c) && !NUMERIC_CELL_RE.test(trimmed)) {
            nonNumeric++;
        }
    }
    if (empty) issues.push({ type: 'empty', count: empty, includesName: !String(raw[0] == null ? '' : raw[0]).trim() });

    const name = String(raw[0] == null ? '' : raw[0]).trim();
    if (name && nameCounts && nameCounts.get(name) > 1) issues.push({ type: 'duplicate' });
    if (delimiters) issues.push({ type: 'delimiter', count: delimiters });
    if (nonNumeric) issues.push({ type: 'nonNumeric', count: nonNumeric });
    if (whitespace) issues.push({ type: 'whitespace', count: whitespace });

    if (!issues.length) return null;
    return {
        actual,
        expected,
        dir: actual > expected ? 'more' : (actual < expected ? 'less' : 'match'),
        issues,
    };
}

function describeSuspectRow(suspect) {
    if (!suspect) return '';
    const plural = n => n === 1 ? '' : 's';
    const parts = suspect.issues.map(issue => {
        if (issue.type === 'width') return `${suspect.actual} cells; expected ${suspect.expected}`;
        if (issue.type === 'empty') {
            return `${issue.count} empty cell${plural(issue.count)}${issue.includesName ? ' (including row name)' : ''}`;
        }
        if (issue.type === 'duplicate') return 'duplicate row name';
        if (issue.type === 'delimiter') {
            return `possible delimiter residue in ${issue.count} cell${plural(issue.count)}`;
        }
        if (issue.type === 'nonNumeric') {
            return `non-numeric value in ${issue.count} numeric-column cell${plural(issue.count)}`;
        }
        return `surrounding whitespace in ${issue.count} cell${plural(issue.count)}`;
    });
    return `Row ${suspect.y + 1}: ${parts.join('; ')}`;
}

/* 扫描完整原始行副本；y 仍是含表头的全局行下标。 */
function computeSuspectRowIndices() {
    const ed = state.edit;
    if (!ed.spreadsheet) return [];
    let expected = (ed.header && ed.header.length) ? ed.header.length : 0;
    if (!expected && ed.spreadsheet.options && Array.isArray(ed.spreadsheet.options.columns)) {
        expected = ed.spreadsheet.options.columns.length;
    }
    if (expected <= 0) return [];

    const rows = editorSourceRows();
    const nameCounts = editorRowNameCounts(rows);
    const numericColumns = editorNumericColumns(rows, expected);
    const out = [];
    for (let i = 1; i < rows.length; i++) {
        const suspect = inspectEditorRow(rows[i], expected, nameCounts, numericColumns);
        if (suspect) out.push(Object.assign({ y: i }, suspect));
    }
    return out;
}

/**
 * 把"疑似解析失败"标记画到 DOM 上
 * @param {boolean} [forceFullRescan=false] - true 时强制重算（列数变更后用）
 */
function markSuspectRows(forceFullRescan) {
    const ed = state.edit;
    if (!ed || !ed.spreadsheet) return [];
    const container = document.getElementById('spreadsheet');
    if (!container) return [];

    const suspects = computeSuspectRowIndices();
    const suspectSet = new Set(suspects.map(s => s.y));
    const suspectMap = new Map(suspects.map(s => [s.y, s]));

    // 完整性闸门：阻断项清零 → 自动补跑布局流程（表格有问题时后续流程一直锁着）
    updateTidyIntegrity(suspects);

    // 异常类型或说明变化时也要刷新 title，不能只比较行号集合。
    const suspectKey = suspects.map(s => `${s.y}:${describeSuspectRow(s)}`).join('|');
    const changed = !!forceFullRescan || ed._suspectKeyCached !== suspectKey;
    ed._suspectKeyCached = suspectKey;
    ed._suspectSetCached = suspectSet;

    if (!changed) {
        // 集合没变，但需要保证"上一轮脉冲动画残留的 class"被清掉
        container.querySelectorAll('td.jexcel_row.row-suspect-pulse').forEach(td => {
            td.classList.remove('row-suspect-pulse');
        });
        return suspects;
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
            cell.title = describeSuspectRow(suspectMap.get(gy));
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
    return suspects;
}

/* 单元格改动后的延迟复检：闸门开着时才需要全表扫一遍，平时不做。 */
var _suspectRescanTimer = null;
function scheduleSuspectRescan() {
    if (!state.tidyBlocked) return;
    if (_suspectRescanTimer) clearTimeout(_suspectRescanTimer);
    _suspectRescanTimer = setTimeout(() => {
        _suspectRescanTimer = null;
        markSuspectRows();
    }, 400);
}

/* =====================================================================
 * 三·六、完整性闸门（载入后先体检，再进后续流程）
 *
 * 载入流程：解析 → 体检 → （通过才）长度列识别 / 列重排 / 改名 …
 * 体检不通过时：
 *   · 除【Data source】【Summary stats】外的卡片一律显示为不可用；
 *   · 数据源卡片下方弹出警告，提示手工修复；
 *   · 用户在表格里把问题全部清掉后，自动补跑布局流程并解锁。
 * ===================================================================== */

/* 阻断项：结构性损坏才锁住后续流程。
 *   width      —— 列数与表头不符（解析错位）
 *   delimiter  —— 单元格里还留着分隔符（逗号 / 分号 / 空格分隔的数字串）
 *   nonNumeric —— 数值列里混进了非数字
 *   empty      —— 只在「行名本身为空」时算损坏（这一行没有身份）；
 *                 中间的空格子（缺测值）不锁
 * 不锁的：
 *   whitespace —— 只是首尾空格，清洗即可
 *   duplicate  —— 重名由布局阶段自动消歧，锁它等于让用户白改一遍 */
const TIDY_BLOCK_ISSUE_TYPES = ['width', 'delimiter', 'nonNumeric'];

/* 一个问题项是否阻断后续流程 */
function isBlockingIssue(issue) {
    if (!issue) return false;
    if (issue.type === 'empty') return !!issue.includesName;
    return TIDY_BLOCK_ISSUE_TYPES.indexOf(issue.type) >= 0;
}

/* PalInterface的完整性检查钩子：解析完表格、进入布局流程之前调用。
 * 返回 { ok, issues, rows }；ok:false 时PalInterface不跑布局流程。
 * ⚠ 本文件排在PalInterface hooks.js 之前加载，所以钩子本体在 cards.js 里挂载
 *   （window.toolIntegrityCheck = tidyIntegrityCheck）。 */
function tidyIntegrityCheck(header, rows) {
    const expected = header.length;
    const all = [header].concat(rows);
    const nameCounts = editorRowNameCounts(all);
    const numericColumns = editorNumericColumns(all, expected);
    const bad = [];
    for (let i = 1; i < all.length; i++) {
        const suspect = inspectEditorRow(all[i], expected, nameCounts, numericColumns);
        if (!suspect) continue;
        if (suspect.issues.some(isBlockingIssue)) bad.push(i - 1);   // 数据行下标（不含表头）
    }
    return { ok: bad.length === 0, issues: bad.length, rows: bad };
}

/* 数据源卡片下方的警告文案（简短一句） */
function tidyBlockedNotice(issues) {
    const n = (issues && typeof issues.issues === 'number') ? issues.issues : 0;
    if (!n) return 'CSV corrupted — fix the flagged rows to continue.';
    return `CSV corrupted — fix ${n} flagged row${n === 1 ? '' : 's'} to continue.`;
}

/* 切换「后续流程锁住」状态：卡片状态 / 控件可用性 / 提示条一起更新 */
function setTidyBlocked(on, info) {
    state.tidyBlocked = !!on;
    state.tidyIssues = on ? (info || null) : null;
    // 新一轮锁住 → 还没人动过表格，不允许自动解锁
    if (on) state._tidyBlockEdited = false;
    if (typeof updateTidyCards === 'function') updateTidyCards();
    if (typeof updateRenameInfo === 'function') updateRenameInfo();
    if (typeof updateIdCard === 'function') updateIdCard();
    if (typeof updateLoadInfoCallout === 'function') updateLoadInfoCallout(state.sourceName);
    if (typeof refreshBottomActions === 'function') refreshBottomActions();
}

/* 统计「阻断项」行数：与 tidyIntegrityCheck 同一口径 */
function countBlockingIssues(suspects) {
    let n = 0;
    for (const s of suspects || []) {
        if (s.issues.some(isBlockingIssue)) n++;
    }
    return n;
}

/* 表格改动后复检：阻断项清零 → 自动补跑布局流程 */
function updateTidyIntegrity(suspects) {
    if (!state.tidyBlocked) return;
    const n = countBlockingIssues(suspects);
    if (state.tidyIssues) state.tidyIssues.issues = n;
    if (n > 0) {
        if (typeof updateLoadInfoCallout === 'function') updateLoadInfoCallout(state.sourceName);
        return;
    }
    // 问题已清零，但表格自载入以来没人动过 → 先不自动解锁
    // （避免载入瞬间编辑器自身的扫描结果与载入时体检口径不一致而误开闸）
    if (!state._tidyBlockEdited) return;
    // 全部清干净了 → 补跑布局流程（延后一拍，别在表格事件回调里重建表格）
    if (state._tidyResuming) return;
    state._tidyResuming = true;
    setTimeout(() => {
        state._tidyResuming = false;
        resumeTidyPipeline();
    }, 0);
}

/* 补跑布局流程：长度列识别 + 列重排，然后解锁卡片 */
function resumeTidyPipeline() {
    const ed = state.edit;
    if (!ed) return;
    flushEditorPage();
    const rows = editorSourceRows();                       // [表头, ...数据行]
    const header = (rows[0] || []).map(v => String(v == null ? '' : v));
    const dataRows = rows.slice(1).map(r => (r || []).map(v => String(v == null ? '' : v)));
    const oldMap = Array.isArray(ed.colMap) ? ed.colMap.slice() : header.map((_, i) => i);
    const stage = runLayoutStage(header, dataRows);        // PalInterface：长度列识别 + relayout
    // 列映射：relayout 的排列作用在编辑器当前列序上，再换算回「原始文档列」
    state.colMap = stage.lay.map.map(i => (i >= 0 && i < oldMap.length) ? oldMap[i] : -1);
    // 原始文档同步：用户手工修好的记录要写回内存里的原始文档，
    // 否则重建编辑器时又被旧的（损坏的）原文覆盖
    if (Array.isArray(ed.rawRecords) && ed.rawRecords.length) {
        state.rawHeaderText = String(ed.rawRecords[0] || '');
        state.rawRecords = ed.rawRecords.slice(1);
    }
    // 布局跑完 → 同步基因长度列 / 行名卡片（与载入流程同一套收尾动作）
    syncGeneLenCols();
    if (state.manualLenOn && state.geneLenKeys.size) {
        const wantKey = [...state.geneLenKeys][0];
        const newIdx = state.header.findIndex(h => normName(h) === wantKey);
        state.manualLenCol = newIdx >= 0 ? newIdx : -1;
    }
    if (typeof updateAutoLenInfo === 'function') updateAutoLenInfo();
    if (typeof updateManualLenSel === 'function') updateManualLenSel();
    // 列布局变了 → 重设差异基线
    state.prevRowMap = null;
    state.added = new Set();
    state.changedOf = new Map();
    state.sort = { col: 0, dir: 1 };
    state.page = 0;
    if (typeof computeDiff === 'function') computeDiff();
    // 编辑器重建（读新的 state.rows / state.header）
    openEditModal();
    // 主表刷新
    renderStats();
    renderHeader();
    renderTable();
    if (typeof updateEditPanel === 'function') updateEditPanel();
    if (typeof afterDataLoad === 'function') afterDataLoad();
    // 解锁：卡片状态 / 控件可用性 / 提示条一起恢复
    setTidyBlocked(false, null);
    toast('All issues fixed — layout applied.', 'ok');
}

/**
 * 工具栏"找异常行"按钮：从上次找到的位置（或开头）起逐页扫描全量数据，
 * 找到下一处结构、内容或分隔符异常后跳到该页并高亮；按钮右侧的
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

    let expected = ed.header.length;
    if (!expected && ed.spreadsheet.options && Array.isArray(ed.spreadsheet.options.columns)) {
        expected = ed.spreadsheet.options.columns.length;
    }
    const rows = editorSourceRows();
    if (expected <= 0 || rows.length <= 1) {
        toast(CP_I18N.t('editor.suspectNone'), 'ok');
        return;
    }
    const nameCounts = editorRowNameCounts(rows);
    const numericColumns = editorNumericColumns(rows, expected);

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
                const suspect = inspectEditorRow(rows[g + 1], expected, nameCounts, numericColumns);
                if (suspect) {
                    found = Object.assign({ g, y: g + 1 }, suspect);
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
        toast(describeSuspectRow(found), 'warn');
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
    const rows = editorSourceRows();
    if (!rows.length) return;
    const headers = rows[0].slice();
    const dataRows = rows.slice(1);
    if (!headers.length) return;
    state.header = headers.slice();
    state.rows = dataRows.map(r => r.slice());
    state.colBase = ed.colBase.slice(0, headers.length);
    while (state.colBase.length < headers.length) {
        state.colBase.push(headers[state.colBase.length]);
    }
    // 原始文档（逐条记录原文）+ 列映射同步写回：保证主表状态与内存中的原始文档一致
    if (Array.isArray(ed.rawRecords) && ed.rawRecords.length === rows.length) {
        state.rawRecords = ed.rawRecords.slice(1);
        state.rawHeaderText = String(ed.rawRecords[0] || '');
    }
    if (Array.isArray(ed.colMap) && ed.colMap.length === headers.length) {
        state.colMap = ed.colMap.slice();
    }
    ed.dirty = false;
    if (typeof updateEditStatus === 'function') updateEditStatus();
}

function applyEditModal() {
    const ed = state.edit;
    if (!ed.spreadsheet) { toast(CP_I18N.t('editor.notOpen'), 'err'); return; }

    // 当前窗口 flush 进全量数据源，然后取全部页的数据
    flushEditorPage();
    const rows = editorSourceRows();
    if (rows.length < 1 || !(rows[0] || []).length) {
        toast(CP_I18N.t('editor.tableEmpty'), 'err');
        return;
    }

    // 第一行是列名；数据行保留各自的真实字段数。
    const headers = rows[0].slice();
    const dataRows = rows.slice(1);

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

    // 原始文档（逐条记录原文）+ 列映射同步写回
    if (Array.isArray(ed.rawRecords) && ed.rawRecords.length === rows.length) {
        state.rawRecords = ed.rawRecords.slice(1);
        state.rawHeaderText = String(ed.rawRecords[0] || '');
    }
    if (Array.isArray(ed.colMap) && ed.colMap.length === headers.length) {
        state.colMap = ed.colMap.slice();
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
    
    if (ed.dirty && !confirm('Discard all changes and restore the state from when the editor was opened?')) {
        return;
    }
    
    // 恢复快照
    ed.header = ed.srcHeader.slice();
    ed.rows = ed.srcRows.map(r => r.slice());
    ed.rawRows = ed.srcRawRows.map(r => r.slice());
    ed.colBase = ed.srcColBase.slice();
    if (ed.srcRawRecords) ed.rawRecords = ed.srcRawRecords.slice();
    if (ed.srcColMap) ed.colMap = ed.srcColMap.slice();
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
    if (ed.dirty && !confirm('There are unsaved changes. Close anyway?')) {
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
            globalIndex: rowEditorInitPayload.globalIndex,
            cells: rowEditorInitPayload.cells,
            headers: rowEditorInitPayload.headers,
        }, '*');
        rowEditorInitPayload = null;
        if (rowEditorInitTimer) { clearInterval(rowEditorInitTimer); rowEditorInitTimer = null; }
    } catch (e) {
        console.warn('Row editor postMessage(init) failed:', e);
    }
}

function openRowTextEditor(rowIndex) {
    const ed = state.edit;
    if (!ed.spreadsheet) {
        toast(CP_I18N.t('editor.notInitialized'), 'err');
        return;
    }

    flushEditorPage();
    const data = ed.spreadsheet.getData();
    const globalIndex = editorGlobalRowIndex(rowIndex);
    const sourceRows = editorSourceRows();
    if (rowIndex < 0 || rowIndex >= data.length || !sourceRows[globalIndex]) {
        toast(CP_I18N.t('editor.invalidRow'), 'err');
        return;
    }
    // 弹窗里编辑的是「原始文档中这一行的原文」（统一用 CSV 形式呈现），
    // 而不是已经被 parse / 调整过列序后进表的那份数据。
    const rawDelim = (state.rawDelim === '\t') ? '\t' : ',';
    const rawRecord = (ed.rawRecords && ed.rawRecords[globalIndex] != null)
        ? String(ed.rawRecords[globalIndex])
        : '';
    const rawHeaderText = (ed.rawRecords && ed.rawRecords[0] != null)
        ? String(ed.rawRecords[0])
        : String(state.rawHeaderText || '');
    const rawHeaderFields = rawHeaderText ? parseCsvRecord(rawHeaderText, rawDelim) : [];
    // 没有原始原文的行（例如手工插入的新行）→ 退回用当前行内容
    const rawFields = rawRecord
        ? parseCsvRecord(rawRecord, rawDelim)
        : (sourceRows[globalIndex] || []).map(v => String(v == null ? '' : v));
    const colMap = (Array.isArray(ed.colMap) && ed.colMap.length === ed.header.length)
        ? ed.colMap
        : ed.header.map((_, i) => i);
    const rawCols = rawFields.map((_, i) => {
        let c = -1;
        for (let k = 0; k < colMap.length; k++) if (colMap[k] === i) { c = k; break; }
        return {
            name: String(rawHeaderFields[i] == null ? '' : rawHeaderFields[i]).trim(),
            tableCol: c,
            tableName: c >= 0 ? String(ed.header[c] == null ? '' : ed.header[c]) : '',
        };
    });

    const initPayload = {
        rowIndex,
        globalIndex,
        cells: sourceRows[globalIndex].slice(),
        headers: (sourceRows[0] || []).slice(),
        // 原始记录（CSV 形式）+ 每个原始字段对应的表格列，供弹窗展示与回写
        rawText: serializeCsvFields(rawFields),
        rawDelim,
        rawCols,
        hasRaw: !!rawRecord,
    };

    // 如果已经有未关闭的窗口，先聚焦它（避免重复打开）
    if (rowEditorWin && !rowEditorWin.closed) {
        try { rowEditorWin.focus(); } catch (e) {}
        rowEditorInitPayload = initPayload;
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
    rowEditorInitPayload = initPayload;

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
    if (!rowEditorWin || ev.source !== rowEditorWin) return;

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
        _applyRowEditorResult(data.globalIndex, data.rowIndex, data);
        // 弹窗可继续修复同一行或接收另一行；关闭时再释放窗口引用。
        if (rowEditorInitTimer) { clearInterval(rowEditorInitTimer); rowEditorInitTimer = null; }
        return;
    }
}

/* 表格里改了某个单元格 → 同步更新内存中「原始文档」该行的对应字段 */
function _syncRawRecordCell(g, colIdx, value) {
    const ed = state.edit;
    if (!ed.rawRecords || ed.rawRecords[g] == null) return;
    const map = Array.isArray(ed.colMap) ? ed.colMap : [];
    const ri = map[colIdx];
    if (ri == null || ri < 0) return;              // 手工新增的列没有原始来源
    const delim = (state.rawDelim === '\t') ? '\t' : ',';
    const fields = parseCsvRecord(String(ed.rawRecords[g]), delim);
    while (fields.length <= ri) fields.push('');
    let v = String(value == null ? '' : value);
    if (colIdx === 0) {
        // 名称列在表格里可能带消歧后缀（" (id)" / " (dup i/n)"），
        // 只写回用户真正改过的名字，别把后缀写进原始文档
        const base = String(fields[ri] == null ? '' : fields[ri]).trim();
        if (base && v.startsWith(base) && /^\s*\(.*\)$/.test(v.slice(base.length))) v = base;
    }
    fields[ri] = v;
    ed.rawRecords[g] = serializeDelimitedFields(fields, delim);
}

/* 定位这一行的「行名列」：返回 { col, raw }
 *   col —— 表格里的列号（行名显示在哪一列）
 *   raw —— 行名在原始文档里的列号
 * 判据：表格里哪一列显示的是标识列（Gene Symbol / Gene ID）的原始值；
 *      表里的行名可能带 “ (标识)” 消歧后缀，所以按前缀匹配。 */
function _resolveNameTarget(g, oldFields) {
    const ed = state.edit;
    const map = Array.isArray(ed.colMap) ? ed.colMap : [];
    const nc = ed.rawNc || { sym: -1, id: -1 };
    const rawCands = [];
    if (nc.sym >= 0) rawCands.push(nc.sym);
    if (nc.id >= 0) rawCands.push(nc.id);
    const dispOf = (c) => String((ed.rows[g] && ed.rows[g][c] != null) ? ed.rows[g][c] : '').trim();
    const valOf = (ri) => (oldFields && oldFields[ri] != null) ? String(oldFields[ri]).trim() : '';
    // ① 标识列还在表里 → 直接对上那一列
    for (const ri of rawCands) {
        const v = valOf(ri);
        if (!v) continue;
        for (let c = 0; c < map.length; c++) {
            if (map[c] !== ri) continue;
            const disp = dispOf(c);
            if (disp === v || disp.indexOf(v + ' (') === 0) return { col: c, raw: ri };
        }
    }
    // ② 标识列已被 relayout 删掉（表里改用另一列的标识值）→ 看行名显示值对得上哪一列
    for (const ri of rawCands) {
        const v = valOf(ri);
        if (!v) continue;
        for (let c = 0; c < map.length; c++) {
            const disp = dispOf(c);
            if (disp === v || disp.indexOf(v + ' (') === 0) return { col: c, raw: ri };
        }
    }
    // ③ 都对不上 → 退回表格第 1 列
    return (map[0] >= 0) ? { col: 0, raw: map[0] } : { col: -1, raw: -1 };
}

/* 消歧用的「另一列标识」：原始文档里 Symbol 与 ID 都在时，主标识之外的那一列
 * 就是 relayout 追加 “主 (标识)” 后缀时用的列；只有一个时没有第二列 → 用 “ (dup i/n)”。 */
function _resolveAltIdx(rawIdx) {
    const ed = state.edit;
    const nc = ed.rawNc || { sym: -1, id: -1 };
    if (nc.sym >= 0 && nc.id >= 0) return (rawIdx === nc.sym) ? nc.id : nc.sym;
    return -1;
}

/* 表格里承载「原始文档第 rawIdx 列」的那一列（行名列） */
function _nameColOf(rawIdx) {
    const ed = state.edit;
    const map = Array.isArray(ed.colMap) ? ed.colMap : [];
    if (rawIdx == null || rawIdx < 0) return 0;
    for (let c = 0; c < map.length; c++) if (map[c] === rawIdx) return c;
    return 0;
}

/* 按 relayout 的同一套规则重算这一行的行名：
 *   主标识重名 → 有另一列标识就写 “主 (标识)”，否则写 “主 (dup i/n)”；
 *   仍然撞名 → 再追加 “ (dup i/n)” 保证唯一。
 * 取值全部来自「原始文档」，因此与重新载入时的结果一致。 */
function _rebuildDisplayName(g, name, fields, rawIdx, altIdx) {
    const ed = state.edit;
    const nc = ed.rawNc || { sym: -1, id: -1 };
    if (nc.sym < 0 && nc.id < 0) return name;   // 原表没有标识列 → relayout 也不会消歧
    const delim = (state.rawDelim === '\t') ? '\t' : ',';
    const nameCol = _nameColOf(rawIdx);
    const rawFieldsOf = (i) => {
        const raw = (ed.rawRecords && ed.rawRecords[i] != null) ? String(ed.rawRecords[i]) : '';
        if (!raw) return null;
        return parseCsvRecord(raw, delim);
    };
    const primaryOf = (i) => {
        const f = rawFieldsOf(i);
        if (f) return String(f[rawIdx] == null ? '' : f[rawIdx]).trim();
        const row = ed.rows[i] || [];
        return String(row[nameCol] == null ? '' : row[nameCol]).trim();
    };
    const altOf = (i, f) => {
        if (altIdx < 0) return '';
        const ff = f || rawFieldsOf(i);
        if (!ff) return '';
        return String(ff[altIdx] == null ? '' : ff[altIdx]).trim();
    };
    let total = 0, noAltBefore = 0;
    for (let i = 1; i < ed.rows.length; i++) {
        if (i === g) continue;
        if (primaryOf(i) === name) {
            total++;
            if (!altOf(i) && i < g) noAltBefore++;
        }
    }
    let out = name;
    if (total) {
        const selfAlt = altOf(g, fields);
        out = selfAlt ? `${name} (${selfAlt})` : `${name} (dup ${noAltBefore + 1}/${total + 1})`;
    }
    return _ensureUniqueDisplayName(g, out, nameCol);
}

/* 行名兜底唯一化（relayout 最后一轮的口径：仍重名就追加 “ (dup i/n)”） */
function _ensureUniqueDisplayName(g, name, nameCol) {
    const ed = state.edit;
    let total = 0, before = 0;
    for (let i = 1; i < ed.rows.length; i++) {
        if (i === g) continue;
        const cur = String((ed.rows[i] && ed.rows[i][nameCol] != null) ? ed.rows[i][nameCol] : '');
        if (cur === name) { total++; if (i < g) before++; }
    }
    if (!total) return name;
    return `${name} (dup ${before + 1}/${total + 1})`;
}

/* 应用弹窗的编辑结果：
 *   payload.rawText —— 编辑后的「原始记录」（CSV 形式）→ 重新 parse，再按列映射放回表格，
 *                      同时更新内存里的原始文档（该行的原文），并重新对齐列数；
 *   payload.cells   —— 旧协议（直接给单元格数组），保留兼容。
 */
function _applyRowEditorResult(globalIndex, rowIndex, payload) {
    const ed = state.edit;
    if (!ed.spreadsheet || !payload) return;
    flushEditorPage();

    const g = Number.isInteger(globalIndex)
        ? globalIndex
        : (Number.isInteger(rowIndex) ? editorGlobalRowIndex(rowIndex) : -1);
    const sourceRows = editorSourceRows();
    if (g < 0 || !sourceRows[g]) return;

    const nCols = ed.header.length;
    const delim = (state.rawDelim === '\t') ? '\t' : ',';
    const colMap = (Array.isArray(ed.colMap) && ed.colMap.length === nCols)
        ? ed.colMap
        : ed.header.map((_, i) => i);

    let cleanCells = null;   // 最终写进表格的行（已按列数对齐）
    let rawRecord = null;    // 新的原始记录原文（原始文档形态）
    let fieldCount = 0;

    if (typeof payload.rawText === 'string') {
        // ① 重新 parse 原始文本（弹窗里统一是 CSV 形式）
        const fields = parseCsvRecord(payload.rawText);
        fieldCount = fields.length;
        // ② 按「表格列 ← 原始列」映射重新组装这一行（列顺序 / 列数已固化在映射里）
        const rebuilt = new Array(nCols);
        const curRow = ed.rows[g] || [];
        for (let c = 0; c < nCols; c++) {
            const ri = colMap[c];
            if (ri >= 0) {
                rebuilt[c] = (ri < fields.length) ? String(fields[ri] == null ? '' : fields[ri]) : '';
            } else {
                // 手工新增的列没有原始来源 → 保留表格里的现值，不要被原始文本清空
                rebuilt[c] = String(curRow[c] == null ? '' : curRow[c]);
            }
        }
        cleanCells = rebuilt;
        // ③ 同步更新内存中的原始文档（该行原文，按原始文档的分隔符写回）
        rawRecord = serializeDelimitedFields(fields, delim);

        // ④ 行名：按 relayout 的同一套规则重算
        //    （主标识取自原始文档；Symbol / ID 都在时用另一列标识做重名消歧后缀）
        const oldRaw = (ed.rawRecords && ed.rawRecords[g] != null) ? String(ed.rawRecords[g]) : '';
        const oldFields = oldRaw ? parseCsvRecord(oldRaw, delim) : [];
        const target = _resolveNameTarget(g, oldFields);
        if (target.col >= 0 && target.raw >= 0) {
            const altIdx = _resolveAltIdx(target.raw);
            const newName = String(fields[target.raw] == null ? '' : fields[target.raw]).trim();
            cleanCells[target.col] = newName
                ? _rebuildDisplayName(g, newName, fields, target.raw, altIdx)
                : '';
        }
    } else if (Array.isArray(payload.cells)) {
        const cells = payload.cells.map(v => String(v == null ? '' : v));
        const gridRow = new Array(nCols);
        for (let c = 0; c < nCols; c++) gridRow[c] = c < cells.length ? cells[c] : '';
        cleanCells = gridRow;
        fieldCount = cells.length;
    } else {
        return;
    }

    // 表格窗口仍使用当前列数；原始行在 setValue 事件后最后写回，避免短行被补齐。
    if (ed.rows[g]) {
        for (let c = 0; c < nCols; c++) ed.rows[g][c] = cleanCells[c];
        ed.rows[g].length = nCols;
    }
    if (g === 0) ed.header = cleanCells.slice();
    else if (rawRecord != null && ed.rawRecords) ed.rawRecords[g] = rawRecord;

    const start = editorPageStart();
    const localY = g === 0 ? 0 : g - start;
    if (localY >= 0 && localY <= ed.pageLen) {
        for (let c = 0; c < nCols; c++) {
            ed.spreadsheet.setValueFromCoords(c, localY, cleanCells[c], true);
        }
    }
    sourceRows[g] = cleanCells.slice();

    ed.dirty = true;
    updateEditStatus();
    markSuspectRows(true);
    toast(CP_I18N.t('editor.reparsedFmt', { n: g + 1, cells: fieldCount }), 'ok');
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
    const sourceRows = editorSourceRows();
    const keep = [];
    let removed = 0;
    for (let i = 0; i < sourceRows.length; i++) {
        const row = sourceRows[i] || [];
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
    ed.rawRows = keep.map(i => ed.rawRows[i]);
    if (ed.rawRecords) ed.rawRecords = keep.map(i => ed.rawRecords[i]);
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
    ed.rawRows = keep.map(i => ed.rawRows[i]);
    if (ed.rawRecords) ed.rawRecords = keep.map(i => ed.rawRecords[i]);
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
    const trimRow = row => {
        let count = 0;
        for (let c = 0; c < row.length; c++) {
            const val = String(row[c] == null ? '' : row[c]);
            const trimmed = val.trim();
            if (val !== trimmed) { row[c] = trimmed; count++; }
        }
        return count;
    };

    // 原始行包含表格不可见的多余字段，也必须一起清理。
    const sourceRows = editorSourceRows();
    for (const row of sourceRows) cellCount += trimRow(row || []);
    if (sourceRows !== ed.rows) for (const row of ed.rows) trimRow(row || []);

    if (!cellCount) {
        toast(CP_I18N.t('editor.noTrim'), 'err');
        return;
    }

    ed.dirty = true;
    renderEditorPage(ed.page);
    toast(CP_I18N.t('editor.trimFmt', { n: cellCount.toLocaleString('en-US') }), 'ok');
}

/* 下载文件名：countpal_<时间戳>_tidypal.csv（与 QuantPal 的命名规则一致；
   时间戳格式由PalInterface filename.js 统一给出） */
function tidypalCsvFileName() {
    return exportFileName('countpal_tidypal', 'csv');
}
/* 共享层 downloadCurrentTabCsv() 的文件名钩子：
   底栏【Download CSV】与编辑器内的全量导出使用同一命名 */
function toolCsvFileName(base, tabName) {
    return tidypalCsvFileName();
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
    const lines = [];
    for (const row of editorSourceRows()) {
        lines.push((row || []).map(escCsvCell).join(','));
    }
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    return window.CountPalStorage.saveBlob(blob, tidypalCsvFileName()).catch(function (err) {
        console.error('[tidypal] CSV export failed:', err);
    });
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

/* 编辑器（Excel 式清洗 / 编辑）属于 TidyPal：
   绑定放在本文件，PalInterface main.js 不再调用工具专属函数。 */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEditEvents);
} else {
    bindEditEvents();
}
