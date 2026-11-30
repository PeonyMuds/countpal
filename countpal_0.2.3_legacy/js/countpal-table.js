/* =====================================================================
 * CountPal —— bulk RNA-seq 计数矩阵查看器 · 纯原生 JS（拆分后的第 5 份）
 *
 * 本份（countpal-table.js）：渲染层 —— 统计概览、表头（点击排序）、
 * 数据表格（低表达隐藏 / 排序 / 分页 / 差异高亮）。
 * 依赖 countpal-core.js 的 els / state / esc / fmtNum / fmtBytes / fmtTime。
 * ===================================================================== */
'use strict';

/* ---------------- 渲染：统计 ---------------- */
function renderStats() {
    // 三张卡（Tab 1/2/3）共用同一份 stats 数据，每次更新都写到三处
    //   （Tab 2/3 仍调用本函数；各卡的 hidden 由 switchTab 单独控制）
    const rows = state.rows.length.toLocaleString('en-US');
    const cols = state.header.length.toLocaleString('en-US');
    const cells = (state.rows.length * state.header.length).toLocaleString('en-US');
    const targets = [
        [els.statDataRows, els.statCols, els.statCells],
        [els.statDataRowsProcess, els.statColsProcess, els.statCellsProcess],
        [els.statDataRowsAnalysis, els.statColsAnalysis, els.statCellsAnalysis],
    ];
    targets.forEach(([r, c, n]) => {
        if (!r || !c || !n) return;
        r.textContent = rows;
        c.textContent = cols;
        n.textContent = cells;
    });
}

/* ---------------- 渲染：表头（单行，点击排序） ---------------- */
function renderHeader() {
    const h = state.header;
    const s = state.sort;
    const arrow = s.dir > 0 ? ' sort-asc' : ' sort-desc';
    let cells = `<th class="gene sortable${s.col === 0 ? arrow : ''}" data-col="0">${esc(h[0])}</th>`;
    
    // 收集需要显示的列（排除隐藏的长度列和未选中的样本列）
    // 样本筛选只在 Tab 3/4 生效 → 其它 tab 一律显示全部列
    const mask = analysisFiltersActive() ? state.sampleMask : null;
    const visibleCols = [];
    for (let c = 1; c < h.length; c++) {
        // Tab 3 / Tab 4 视图：自动隐藏基因长度列（只改 view，不动 state.rows / geneLenCols，前两 tab 保留）
        if (state.geneLenCols.has(c) && (state.activeTab === 'analysis' || state.activeTab === 'plot')) continue;
        // 样本筛选（列）：只在 Tab 3/4 生效；未勾选的列连同列名一起整列隐藏
        if (mask && !state.geneLenCols.has(c) && !mask.has(c)) continue;
        visibleCols.push(c);
    }
    
    // 对可见列按列名进行自然排序（只在 Tab 2/3 排序）
    //   · 长度列固定在位置 1（行名之后），不参与列名排序 → 否则 relayout 已经把它挪到 header 位置 1，
    //     也会被 naturalSort 按字母序推回（A1 / Length / Sample1... → Length 又跑到第一个）
    if (state.activeTab === 'process' || state.activeTab === 'analysis') {
        const lenIdx = visibleCols.findIndex(c => state.geneLenCols.has(c));
        const lenCol = lenIdx >= 0 ? visibleCols.splice(lenIdx, 1)[0] : null;
        visibleCols.sort((a, b) => {
            const nameA = String(h[a] == null ? '' : h[a]);
            const nameB = String(h[b] == null ? '' : h[b]);
            return naturalSort(nameA, nameB);
        });
        if (lenCol !== null) visibleCols.unshift(lenCol);
    }

    // 按排序后的顺序渲染列
    for (const c of visibleCols) {
        const isLen = state.geneLenCols.has(c);
        const tag = isLen ? `<span class="len-tag" title="${esc(CP_I18N.t('len.geneLenColTitle'))}">${esc(CP_I18N.t('len.geneLenColShort'))}</span>` : '';
        const nameTxt = String(h[c] == null ? '' : h[c]);
        const nameHtml = esc(nameTxt);
        const tt = esc(nameTxt) + (isLen ? esc(CP_I18N.t('len.geneLenColHint')) : '');
        cells += `<th class="sortable${isLen ? ' genelen' : ''}${s.col === c ? arrow : ''}" data-col="${c}" title="${tt}">${nameHtml}${tag}</th>`;
    }
    
    els.thead.innerHTML = `<tr>${cells}</tr>`;
    els.thead.querySelectorAll('th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const c = +th.dataset.col;
            if (state.sort.col === c) state.sort.dir = -state.sort.dir;
            else state.sort = { col: c, dir: 1 };
            renderHeader();
            renderTable();
        });
    });
}

/* ---------------- 渲染：数据表格 ---------------- */
/* 低表达行过滤：所有样本（计数）列数值都 ≤ 阈值 → 该行隐藏（默认阈值 0 = 去掉整行全为 0）。
 * 第 1 列（行名）与基因长度列不参与；行内无任何可解析数字时保守保留，避免误删文本行。 */
function passesLowExpr(row) {
    if (!state.lowExprOn) return true;
    const th = state.lowExprVal;
    let sawNum = false;
    for (let c = 1; c < row.length; c++) {
        if (state.geneLenCols.has(c) || state.autoLenCols.has(c)) continue;
        const n = Number(row[c]);
        if (isFinite(n)) {
            sawNum = true;
            if (n > th) return true;   // 只要任一列计数超过阈值 → 保留
        }
    }
    return !sawNum;
}

/* 分析层筛选（GOI 行筛选 / 样本列筛选）只在 Tab 3 / Tab 4 生效。
 * 各 Tab 的展示状态互不互通：在 Tab 3 设的 GOI / 样本勾选绝不能漏到 Tab 1/2 的表格。
 * 唯一能跨 Tab 传递数据的途径是右下角【应用】按钮（传的是数据，不是展示状态）。 */
function analysisFiltersActive() {
    const t = state.activeTab;
    return t === 'analysis' || t === 'plot';
}

/* 可见行索引：先按 GOI 筛选（Tab 3/4）→ 滤除低表达行 */
function visibleIndices() {
    const out = [];
    let removedLow = 0;
    // GOI 只在 Tab 3/4 生效；其它 tab 一律不过滤（各 tab 展示状态独立）
    const goi = analysisFiltersActive() ? state.goiSet : null;
    for (let i = 0; i < state.rows.length; i++) {
        // GOI 筛选（Tab 3/4）：goiSet 非空时只放行名归一后命中的行
        if (goi && !goi.has(String(state.rows[i][0] == null ? '' : state.rows[i][0]).toLowerCase().trim())) continue;
        if (!passesLowExpr(state.rows[i])) { removedLow++; continue; }
        out.push(i);
    }
    return { indices: out, removedLow };
}

function cmpRows(a, b) {
    const i = state.sort.col;
    const x = state.rows[a][i], y = state.rows[b][i];
    const xs = String(x == null ? '' : x), ys = String(y == null ? '' : y);
    let r;
    if (i === 0) r = xs.localeCompare(ys, 'en');
    else {
        const nx = x === '' || x == null ? NaN : Number(x);
        const ny = y === '' || y == null ? NaN : Number(y);
        if (isNaN(nx) || isNaN(ny)) r = xs.localeCompare(ys, 'en');
        else r = nx - ny;
    }
    if (r === 0) r = a - b;
    return state.sort.dir * r;
}

function renderTable() {
    // 每次重绘都作废「是否含小数」的缓存：数据可能已变（换算 / 应用上游数据 / 切 tab），
    // 缓存由 fmtNum 惰性重算一次即可（见 countpal-core.js）。
    state._hasDecimalCache = null;

    const vis = visibleIndices();
    const indices = vis.indices;
    const removedLow = vis.removedLow;
    const total = indices.length;

    let pageSize = +els.pageSizeSel.value;
    if (pageSize === 0) {
        if (total > 5000) { pageSize = 2000; els.pageSizeSel.value = 2000; toast(CP_I18N.t('table.rowsOver5k'), 'err'); }
        else pageSize = total || 1;
    }
    const pages = Math.max(1, Math.ceil(total / pageSize));
    if (state.page >= pages) state.page = pages - 1;
    if (state.page < 0) state.page = 0;
    const start = state.page * pageSize;
    const pageIdx = indices.slice(start, start + pageSize).sort(cmpRows);

    // 计算可见列（与 renderHeader 保持一致）
    const h = state.header;
    const mask = analysisFiltersActive() ? state.sampleMask : null;
    const visibleCols = [];
    for (let c = 1; c < h.length; c++) {
        // Tab 3 / Tab 4 视图：自动隐藏基因长度列（只改 view，不动 state.rows / geneLenCols，前两 tab 保留）
        if (state.geneLenCols.has(c) && (state.activeTab === 'analysis' || state.activeTab === 'plot')) continue;
        // 样本筛选（列）：只在 Tab 3/4 生效；未勾选的列连同列名一起整列隐藏
        if (mask && !state.geneLenCols.has(c) && !mask.has(c)) continue;
        visibleCols.push(c);
    }
    
    // 对可见列按列名进行自然排序（只在 Tab 2/3 排序）
    //   · 长度列固定在位置 1（行名之后），不参与列名排序（与 renderHeader 保持一致）
    if (state.activeTab === 'process' || state.activeTab === 'analysis') {
        const lenIdx = visibleCols.findIndex(c => state.geneLenCols.has(c));
        const lenCol = lenIdx >= 0 ? visibleCols.splice(lenIdx, 1)[0] : null;
        visibleCols.sort((a, b) => {
            const nameA = String(h[a] == null ? '' : h[a]);
            const nameB = String(h[b] == null ? '' : h[b]);
            return naturalSort(nameA, nameB);
        });
        if (lenCol !== null) visibleCols.unshift(lenCol);
    }

    const rowsHtml = [];
    for (const ri of pageIdx) {
        const row = state.rows[ri];
        const g = String(row[0] == null ? '' : row[0]);
        const isNew = state.added.has(g);
        const changedCols = state.changedOf.get(g);
        const chSet = changedCols ? new Set(changedCols) : null;
        let td = `<td class="gene">${esc(g)}</td>`;
        const cls = [];
        if (isNew) cls.push('is-new');
        
        // 按可见列的顺序渲染数据（与表头顺序一致）
        for (const c of visibleCols) {
            const raw = row[c];
            const chg = chSet && chSet.has(c) ? ' c-changed' : '';
            td += `<td class="num${chg}">${fmtNum(raw)}</td>`;
        }
        rowsHtml.push(`<tr class="${cls.join(' ')}" title="${esc(g)}">${td}</tr>`);
    }
    els.tbody.innerHTML = rowsHtml.join('');

    els.prevBtn.disabled = state.page === 0;
    els.nextBtn.disabled = state.page >= pages - 1;
    els.lowExprInfo.textContent = state.lowExprOn
        ? CP_I18N.t('table.lowExprFmt', { n: removedLow.toLocaleString('en-US'), val: state.lowExprVal })
        : '';
    els.pageInfoTxt.textContent = CP_I18N.t('table.pageInfoFmt', {
        page: state.page + 1,
        pages: pages,
        shown: pageIdx.length,
        match: total,
        total: state.rows.length
    }) +
        (state.lowExprOn ? CP_I18N.t('table.lowExprSuffix', { n: removedLow.toLocaleString('en-US') }) : '') +
        (state.added.size ? CP_I18N.t('table.addedSuffix', { n: state.added.size }) : '') +
        (state.changedOf.size ? CP_I18N.t('table.changedSuffix', { n: state.changedOf.size }) : '');
}
