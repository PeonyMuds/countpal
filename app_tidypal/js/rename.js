/* =====================================================================
 * CountPal —— bulk RNA-seq 计数矩阵查看器 · 纯原生 JS（拆分后的第 8 份）
 *
 * 本份（js/tidypal/rename.js）：列名（样本名）替换模块。
 *   弹窗支持两种方式（共享同一份草稿 state._renameDraft，点【应用替换】后一次性写入）：
 *     · 方式一（手动）：左 = 当前列名，右 = 新名（留空 = 保持原名）。
 *                      支持筛选 / 分页；可把草稿导出为 CSV（左=原名, 右=新名），
 *                      也可从同结构 CSV 导入回填草稿。
 *     · 方式二（按分隔符切分）：把每个列名按用户输入的分隔符切分，
 *                      只保留指定段号作为新名；预览后点"填到右列"写入草稿，
 *                      再切回方式一 review / 编辑后统一【应用替换】。
 *   应用后：
 *   - 表头显示新列名（排序、换算、下载 CSV 都按新名）。
 *   替换以"原始列名 colBase[c]"为键记忆，因此自动刷新 / 重新加载后会自动重放。
 *   基因长度列（geneLenCols）不参与替换（不应被改名为样本名）。
 * 依赖 countpal-core.js 的 state / els / esc / toast / normName，
 * 运行时调用 countpal-layout.js 的 syncGeneLenCols、countpal-table.js 的
 * renderHeader / renderTable 与PalInterface hooks.js 的 afterDataLoad。
 * 对外提供：openRenameModal / closeRenameModal / applyRenameModal / clearRename /
 *           applyRename / updateRenameInfo / switchRenameMode / exportRenameCsv /
 *           importRenameCsv / applyDelimRename。
 * ===================================================================== */
'use strict';

/* 弹窗内的临时编辑区：原始列名 -> 输入值（点【应用替换】后才写入 state.renameMap） */
state._renameDraft = new Map();
state._renameFilter = '';
state._renamePage = 0;
state._renameMode = 'manual';   // 'manual' | 'delim'
state._renameDelim = '';        // 用户输入的分隔符
state._renameDelimPart = 0;     // 0-based 段号（"保留第 N 段" → N-1）

/* ---------------- 弹窗打开 / 关闭 ---------------- */
function openRenameModal() {
    // 表格还没修好 → 改名功能不开放
    if (state.tidyBlocked) { toast('CSV corrupted — fix the flagged rows to continue.', 'err'); return; }
    if (!state.header || state.header.length < 2) { toast(CP_I18N.t('rename.noDataToRename'), 'err'); return; }
    state._renameDraft = new Map(state.renameMap);
    state._renameFilter = '';
    state._renamePage = 0;
    state._renameDelim = '';
    state._renameDelimPart = 0;
    els.renameFilter.value = '';
    if (els.renameDelim) els.renameDelim.value = '';
    populateDelimDropdown();
    els.renameModal.hidden = false;
    switchRenameMode('manual');
    setTimeout(() => els.renameFilter.focus(), 0);
}

function closeRenameModal() {
    els.renameModal.hidden = true;
}

/* ---------------- 弹窗内容渲染 ---------------- */
/* 可替换的列索引：
 *   - 第 0 列是行名列（基因名），不参与列名替换
 *   - 基因长度列（geneLenCols：Length / 基因长度 等）也不参与（不应被改名为样本名）
 *   filter 省略时用输入框里的筛选词；传 '' 表示不过滤（导出 CSV 时用）。
 */
function renameCandidateCols(filter) {
    const f = (filter === undefined ? (state._renameFilter || '') : filter).toLowerCase();
    const lenSet = state.geneLenCols;
    const out = [];
    for (let c = 1; c < state.header.length; c++) {
        if (lenSet && lenSet.has(c)) continue;   // 跳过基因长度列
        if (!f) { out.push(c); continue; }
        const cur = String(state.header[c] == null ? '' : state.header[c]).toLowerCase();
        const base = String(state.colBase[c] == null ? '' : state.colBase[c]).toLowerCase();
        if (cur.includes(f) || base.includes(f)) out.push(c);
    }
    return out;
}

/* 弹窗里的显示顺序 = 导出 CSV 的顺序：按当前列名自然排序（1-TB-1 < 1-TB-2 < 1-TB-10）。
 * 两处必须用同一个函数，否则导出的 current_name 顺序会和窗口里看到的对不上。 */
function renameCandidateColsSorted(filter) {
    const cols = renameCandidateCols(filter);
    // 按当前列名自然排序
    cols.sort((a, b) => naturalSort(state.header[a], state.header[b]));
    return cols;
}

/* 已填写新名的条数（草稿里非空的值） */
function renameDraftCount() {
    let n = 0;
    for (const v of state._renameDraft.values()) if (String(v).trim() !== '') n++;
    return n;
}

function renderRenameRows() {
    const cols = renameCandidateColsSorted();
    const size = +els.renamePageSize.value || 200;
    const pages = Math.max(1, Math.ceil(cols.length / size));
    if (state._renamePage >= pages) state._renamePage = pages - 1;
    if (state._renamePage < 0) state._renamePage = 0;
    const start = state._renamePage * size;
    const page = cols.slice(start, start + size);

    const html = page.map(c => {
        const cur = String(state.header[c] == null ? '' : state.header[c]);
        const base = String(state.colBase[c] == null ? '' : state.colBase[c]);
        const v = state._renameDraft.get(base) || '';
        const tt = cur === base ? esc(cur) : esc(CP_I18N.t('rename.colTitleFmt', { cur, base }));
        return `<tr data-base="${esc(base)}" data-col="${c}">` +
               `<td class="r-cur" title="${tt}">${esc(cur)}</td>` +
               `<td class="r-new"><input type="text" data-base="${esc(base)}" value="${esc(v)}" placeholder="${CP_I18N.t('rename.newNameHint')}" spellcheck="false"></td>` +
               `</tr>`;
    }).join('');

    els.renameTbody.innerHTML = html || `<tr><td class="r-empty" colspan="2">${CP_I18N.t('rename.noMatch')}</td></tr>`;
    els.renamePageInfo.textContent = CP_I18N.t('rename.pageInfoFmt', {
        page: state._renamePage + 1,
        pages: pages,
        cols: cols.length.toLocaleString('en-US')
    });
    els.renamePrevBtn.disabled = state._renamePage === 0;
    els.renameNextBtn.disabled = state._renamePage >= pages - 1;
    const filled = renameDraftCount();
    els.renameStatus.textContent = filled
        ? CP_I18N.t('rename.filledFmt', { n: filled.toLocaleString('en-US') })
        : CP_I18N.t('rename.tipEmpty');
}

/* ---------------- 替换的套用 / 应用 / 清除 ---------------- */
/* 把列名替换套用到 state.header（每次载入新数据后也会调用，实现跨刷新重放） */
function applyRename() {
    if (!state.colBase || !state.header || !state.renameMap.size) return;
    for (let c = 0; c < state.header.length && c < state.colBase.length; c++) {
        const nv = state.renameMap.get(state.colBase[c]);
        if (nv) state.header[c] = nv;
    }
}

/* 基因长度列是“按列名记住”的（geneLenKeys 存规范化列名）→ 列名被替换后同步改名，
 * 刷新后才不会丢失“长度列”标记。oldNames / newNames 为替换前后的完整列名数组。 */
function renameLenKeys(oldNames, newNames) {
    for (let c = 1; c < newNames.length && c < oldNames.length; c++) {
        const ok = normName(oldNames[c] == null ? '' : oldNames[c]);
        const nk = normName(newNames[c] == null ? '' : newNames[c]);
        if (ok !== nk && state.geneLenKeys.has(ok)) {
            state.geneLenKeys.delete(ok);
            state.geneLenKeys.add(nk);
        }
    }
}

/* 弹窗【应用替换】：草稿 → state.renameMap / renameFrom，改名后重绘 */
function applyRenameModal() {
    const draft = state._renameDraft || new Map();
    const hadRenames = state.renameMap.size > 0;
    const nextMap = new Map(), nextFrom = new Map();
    for (let c = 1; c < state.header.length; c++) {
        const base = state.colBase[c];
        if (base == null || base === '') continue;
        const v = String(draft.has(base) ? draft.get(base) : (state.renameMap.get(base) || '')).trim();
        if (!v) continue;                                  // 留空 = 保持原名
        const prevFrom = state.renameFrom.get(base);
        const prevNew = state.renameMap.get(base);
        nextMap.set(base, v);
        // 未改动沿用最初记录的原名；新填 / 改过的以“当前列名”为原名
        nextFrom.set(base, (prevFrom && v === prevNew)
            ? prevFrom
            : String(state.header[c] == null ? base : state.header[c]));
    }
    const n = nextMap.size;
    state.renameMap = nextMap;
    state.renameFrom = nextFrom;

    const oldNames = state.header.slice();
    applyRename();                       // 就地改写 state.header
    renameLenKeys(oldNames, state.header);
    syncEditorHeader();                  // 编辑器主表同步显示新列名（否则界面仍是旧名）
    syncGeneLenCols();
    afterDataLoad();                     // 列名变化后重建换算上下文（面板选项/重放换算）
    renderHeader();
    renderTable();
    updateRenameInfo();
    closeRenameModal();
    setCardApplied('rename', state.renameMap.size > 0);
    if (n > 0 || hadRenames) markTidyEdited();
    // 通知分析层重建样本列表（显示替换后的列名）
    if (window.cpAnalysis && cpAnalysis.rebuildSampleList) {
        try { cpAnalysis.rebuildSampleList(); } catch (e) { /* 兼容性容错 */ }
    }
    toast(n
        ? CP_I18N.t('rename.appliedNFmt', { n: n.toLocaleString('en-US') })
        : CP_I18N.t('rename.nothingNewName'), n ? 'ok' : 'err');
}

function clearRename() {
    if (!state.renameMap.size) { toast(CP_I18N.t('rename.nothingToClear'), 'err'); return; }
    const n = state.renameMap.size;
    const oldNames = state.header.slice();
    state.renameMap = new Map();
    state.renameFrom = new Map();
    state._renameDraft = new Map();
    state.header = state.colBase.slice();   // 恢复原始列名
    renameLenKeys(oldNames, state.header);
    syncEditorHeader();                     // 编辑器主表同步恢复成原始列名
    syncGeneLenCols();
    afterDataLoad();
    renderHeader();
    renderTable();
    updateRenameInfo();
    setCardApplied('rename', false);
    markTidyEdited();
    if (!els.renameModal.hidden) renderRenameRows();
    // 通知分析层重建样本列表（显示原始列名）
    if (window.cpAnalysis && cpAnalysis.rebuildSampleList) {
        try { cpAnalysis.rebuildSampleList(); } catch (e) { /* 兼容性容错 */ }
    }
    toast(CP_I18N.t('rename.clearedFmt', { n: n.toLocaleString('en-US') }), 'ok');
}

/* 左侧按钮可用状态与说明文本 */
function updateRenameInfo() {
    const has = !!(state.header && state.header.length > 1);
    // 表格还没修好 → 改名按钮锁住
    els.renameBtn.disabled = !has || !!state.tidyBlocked;
    const n = state.renameMap ? state.renameMap.size : 0;
    els.renameInfo.textContent = state.tidyBlocked
        ? 'CSV corrupted — fix the flagged rows to continue.'
        : (!has
            ? CP_I18N.t('rename.renameInfoEmpty')
            : (n
                ? CP_I18N.t('rename.appliedNFmt', { n: n.toLocaleString('en-US') })
                : CP_I18N.t('rename.noRenameSet')));
    // 改名卡片显示成什么样由本工具判断（没有数据 = 隐藏）
    if (typeof updateTidyCards === 'function') updateTidyCards();
}

/* =====================================================================
 * 方式切换（手动 / 按分隔符切分）
 * ===================================================================== */
function switchRenameMode(mode) {
    state._renameMode = (mode === 'delim') ? 'delim' : 'manual';
    if (els.renameTabManual) {
        const a = (state._renameMode === 'manual');
        els.renameTabManual.classList.toggle('active', a);
        els.renameTabManual.setAttribute('aria-selected', a ? 'true' : 'false');
    }
    if (els.renameTabDelim) {
        const a = (state._renameMode === 'delim');
        els.renameTabDelim.classList.toggle('active', a);
        els.renameTabDelim.setAttribute('aria-selected', a ? 'true' : 'false');
    }
    // 切换 pane（用 data-pane 而不是 id，避免在 HTML 里再加 id）
    document.querySelectorAll('#renameModal .modal-pane').forEach(p => {
        p.hidden = (p.dataset.pane !== state._renameMode);
    });
    // CSV 导入导出只在方式一（手动替换）可用：方式二时禁用，弹窗高度不变（工具栏仍占位）
    const inManual = (state._renameMode === 'manual');
    if (els.renameExportCsvBtn) els.renameExportCsvBtn.disabled = !inManual;
    if (els.renameImportCsvBtn) els.renameImportCsvBtn.disabled = !inManual;
    if (state._renameMode === 'manual') {
        renderRenameRows();
    } else {
        // 进入方式二：刷新段号下拉 + 预览
        if (els.renameDelim) {
            state._renameDelim = els.renameDelim.value || state._renameDelim || '';
        }
        updateDelimPartOptions();
        renderDelimRows();
    }
}

/* =====================================================================
 * 方式二：按分隔符切分
 * ===================================================================== */

/* 从所有样本名中提取共同包含的非字母数字字符（出现率 ≥ 50%），作为推荐分隔符 */
function collectCommonDelims() {
    const samples = [];
    const lenSet = state.geneLenCols;
    for (let c = 1; c < state.header.length; c++) {
        if (lenSet && lenSet.has(c)) continue;
        const name = String(state.header[c] == null ? '' : state.header[c]);
        if (name) samples.push(name);
    }
    if (samples.length < 2) return [];
    const counts = [];
    for (let i = 32; i < 127; i++) {
        const ch = String.fromCharCode(i);
        if (/[A-Za-z0-9]/.test(ch)) continue;   // 跳过字母数字
        let n = 0;
        for (let s = 0; s < samples.length; s++) if (samples[s].indexOf(ch) >= 0) n++;
        if (n / samples.length >= 0.5) counts.push({ ch, n });
    }
    counts.sort((a, b) => b.n - a.n);
    return counts.map(o => o.ch);
}

/* 填充分隔符下拉（自绘浮层）：两行布局 —— 上 = 从样本名提取的共同符号（暖色高亮），
 * 下 = 其它常用符号。每项只显示符号本身，不带"点/斜杠"等名字，也不出现"共同"二字。 */
function populateDelimDropdown() {
    const dd = els.renameDelimDropdown;
    if (!dd) return;
    const common = collectCommonDelims();
    dd.innerHTML = '';

    const seen = new Set();
    const presets = ['_', '-', '.', '/', '|', '\\', ':', '#', ' '];

    // 第 1 组：共同符号（高亮，列表上方）
    if (common.length > 0) {
        const g1 = document.createElement('div');
        g1.className = 'dd-group';
        for (const ch of common) {
            if (seen.has(ch)) continue;
            seen.add(ch);
            g1.appendChild(makeDelimDDItem(ch, true));
        }
        dd.appendChild(g1);
    }

    // 第 2 组：其它常用符号
    const g2 = document.createElement('div');
    g2.className = 'dd-group';
    for (const ch of presets) {
        if (seen.has(ch)) continue;
        seen.add(ch);
        g2.appendChild(makeDelimDDItem(ch, false));
    }
    if (g2.children.length > 0) dd.appendChild(g2);

    if (dd.children.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'dd-empty';
        empty.textContent = CP_I18N.t('rename.noSymbolHint');
        dd.appendChild(empty);
    }
}

function makeDelimDDItem(ch, isCommon) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dd-item' + (isCommon ? ' is-common' : '');
    btn.setAttribute('role', 'option');
    btn.dataset.value = ch;
    const v = document.createElement('span');
    v.className = 'dd-val';
    v.textContent = ch === ' ' ? '␣' : ch;
    btn.appendChild(v);
    if (isCommon) btn.title = ch === ' ' ? '␣ (space)' : ch;
    else btn.title = ch === ' ' ? '␣ (space)' : ch;
    btn.addEventListener('mousedown', (e) => {
        // 用 mousedown 避免 input 先失焦触发 blur 关闭浮层
        e.preventDefault();
    });
    btn.addEventListener('click', () => {
        if (els.renameDelim) {
            els.renameDelim.value = ch;          // 空格如实写入
            els.renameDelim.dispatchEvent(new Event('input', { bubbles: true }));
            els.renameDelim.focus();
        }
        closeDelimDropdown();
    });
    return btn;
}

function openDelimDropdown() {
    if (!els.renameDelimDropdown) return;
    els.renameDelimDropdown.hidden = false;
    if (els.renameDelimCaret) els.renameDelimCaret.classList.add('open');
}
function closeDelimDropdown() {
    if (!els.renameDelimDropdown) return;
    els.renameDelimDropdown.hidden = true;
    if (els.renameDelimCaret) els.renameDelimCaret.classList.remove('open');
}
function toggleDelimDropdown() {
    if (!els.renameDelimDropdown) return;
    if (els.renameDelimDropdown.hidden) openDelimDropdown();
    else closeDelimDropdown();
}

/* 重新计算"保留第 N 段"下拉的选项：根据当前所有列名的最大段数动态生成 */
function updateDelimPartOptions() {
    if (!els.renameDelimPart) return;
    const sel = els.renameDelimPart;
    const delim = state._renameDelim || '';
    if (!delim) {
        sel.innerHTML = '<option value="0">(enter a delimiter first)</option>';
        return;
    }
    let maxParts = 0;
    const lenSet = state.geneLenCols;
    for (let c = 1; c < state.header.length; c++) {
        if (lenSet && lenSet.has(c)) continue;
        const name = String(state.header[c] == null ? '' : state.header[c]);
        const parts = name.split(delim);
        if (parts.length > maxParts) maxParts = parts.length;
    }
    if (maxParts <= 1) {
        sel.innerHTML = '<option value="0">(splitting gives only 1 part — nothing to keep)</option>';
        state._renameDelimPart = 0;
        return;
    }
    sel.innerHTML = '';
    for (let i = 0; i < maxParts; i++) {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = CP_I18N.t('rename.partFmt', { i: i + 1, max: maxParts });
        sel.appendChild(opt);
    }
    if (state._renameDelimPart >= maxParts) state._renameDelimPart = 0;
    sel.value = String(state._renameDelimPart);
}

/* 渲染方式二的预览表：每行 = 当前列名（按分隔符切分，保留段高亮）+ 预览新名 */
function renderDelimRows() {
    if (!els.renameDelimTbody) return;
    const delim = state._renameDelim || '';
    if (!delim) {
        // 没填分隔符时仍显示预览区域（pane 高度固定），里面给提示 + 第一个样本名作示例
        const samples = [];
        const lenSet = state.geneLenCols;
        for (let c = 1; c < state.header.length && samples.length < 3; c++) {
            if (lenSet && lenSet.has(c)) continue;
            const n = String(state.header[c] == null ? '' : state.header[c]);
            if (n) samples.push(n);
        }
        const sampleHtml = samples.length
            ? samples.map(s => `<code>${esc(s)}</code>`).join(', ')
            : '';
        els.renameDelimTbody.innerHTML =
            `<tr><td colspan="2" class="delim-empty">` +
            CP_I18N.t('rename.delimEmptyTitle') + `<br>` +
            (sampleHtml
                ? `<span class="delim-sample">${CP_I18N.t('rename.delimSampleFmt', { x: sampleHtml })}</span>`
                : '') +
            `</td></tr>`;
        return;
    }
    const partIdx = state._renameDelimPart;
    const lenSet = state.geneLenCols;
    const rows = [];
    for (let c = 1; c < state.header.length; c++) {
        if (lenSet && lenSet.has(c)) continue;
        const cur = String(state.header[c] == null ? '' : state.header[c]);
        const parts = cur.split(delim);
        const partVal = (parts[partIdx] !== undefined ? parts[partIdx] : '').trim();
        const base = String(state.colBase[c] == null ? '' : state.colBase[c]);
        rows.push({ c, cur, base, parts, partVal });
    }
    // 按当前列名自然排序
    rows.sort((a, b) => naturalSort(a.cur, b.cur));
    if (!rows.length) {
        els.renameDelimTbody.innerHTML = '<tr><td colspan="2" class="r-empty">No columns to process (only the row-name column).</td></tr>';
        return;
    }
    const html = rows.map(({ c, cur, base, parts, partVal }) => {
        const isNew = cur !== base;
        const title = isNew ? esc(CP_I18N.t('rename.colTitleNewFmt', { cur, base })) : esc(cur);
        const partsHtml = parts.map((p, i) => {
            const cls = i === partIdx ? 'part-keep' : 'part-skip';
            return `<span class="${cls}">${esc(p)}</span>`;
        }).join(`<span class="part-sep">${esc(delim)}</span>`);
        const newDisp = partVal || '<span class="r-empty-inline">(keep original name)</span>';
        return `<tr data-col="${c}">` +
               `<td class="r-cur" title="${esc(title)}">${partsHtml}</td>` +
               `<td class="r-new">${newDisp}</td>` +
               `</tr>`;
    }).join('');
    els.renameDelimTbody.innerHTML = html;
}

/* 把方式二预览结果写入草稿（_renameDraft），切回方式一让用户 review / 编辑 */
function applyDelimRename() {
    const delim = state._renameDelim;
    if (!delim) { toast(CP_I18N.t('rename.noDelim'), 'err'); return; }
    const partIdx = state._renameDelimPart;
    const lenSet = state.geneLenCols;
    let n = 0;
    for (let c = 1; c < state.header.length; c++) {
        if (lenSet && lenSet.has(c)) continue;
        const cur = String(state.header[c] == null ? '' : state.header[c]);
        const parts = cur.split(delim);
        const partVal = (parts[partIdx] !== undefined ? parts[partIdx] : '').trim();
        if (!partVal) continue;   // 切分后该段为空 → 保留原名
        const base = String(state.colBase[c] == null ? '' : state.colBase[c]);
        state._renameDraft.set(base, partVal);
        n++;
    }
    if (n === 0) {
        toast(CP_I18N.t('rename.delimNothing'), 'err');
        return;
    }
    toast(CP_I18N.t('rename.delimAppliedFmt', { delim: delim, part: partIdx + 1, n: n }), 'ok');
    // 切回方式一 review
    switchRenameMode('manual');
}

/* =====================================================================
 * 方式一：CSV 导入 / 导出
 *
 *   CSV 结构：左右两列
 *     第 1 列 = 当前列名（原始列名 colBase 也可匹配）
 *     第 2 列 = 新列名（留空 = 清除该列的替换）
 *   导出：导出全部可替换列（忽略基因长度列），新列名取自草稿（_renameDraft）；
 *         草稿里没有新名的列照样导出，第 2 列留空 —— 这样空草稿也能导出一份
 *         可直接在 Excel 里填写的改名模板。
 *         行序与弹窗里 "current names" 的显示顺序一致（按当前列名自然排序），
 *         不是原始文件里的列顺序。
 *   导入：按第 1 列匹配原始列名 / 当前列名，写入草稿；未匹配的项忽略并提示。
 * ===================================================================== */
function exportRenameCsv() {
    const draft = state._renameDraft || new Map();
    const lines = ['current_name,new_name'];
    let n = 0;
    // 顺序 = 弹窗里看到的 current names 顺序（按当前列名自然排序），不按原始文件的列顺序
    const cols = renameCandidateColsSorted('');
    for (const c of cols) {
        const cur  = String(state.header[c] == null ? '' : state.header[c]);
        const base = String(state.colBase[c] == null ? '' : state.colBase[c]);
        const key  = cur || base;                        // 第 1 列：当前列名
        if (!key) continue;
        const v = String(draft.get(base) || '').trim();  // 第 2 列：新列名，未填则留空
        lines.push(csvField(key) + ',' + csvField(v));
        n++;
    }
    if (n === 0) {
        toast(CP_I18N.t('rename.noDataToRename'), 'err');
        return;
    }
    // 加 BOM 让 Excel 正确识别 UTF-8
    const csv = '\uFEFF' + lines.join('\r\n') + '\r\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    return window.CountPalStorage.saveBlob(blob, exportFileName('countpal_tidypal_ColRename', 'csv')).catch(function (err) {
        console.error('[tidypal] Rename-map export failed:', err);
    });
}

function importRenameCsv(file) {
    const reader = new FileReader();
    reader.onerror = () => toast(CP_I18N.t('rename.readFileFailed'), 'err');
    reader.onload = (e) => {
        try {
            const text = String(e.target.result || '');
            const clean = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
            const rows = parseSimpleCsv(clean);
            if (!rows.length) { toast(CP_I18N.t('rename.csvEmpty'), 'err'); return; }
            // 跳过表头：包含 "original"/"原" 之类的第 1 行
            let startIdx = 0;
            const h0 = String(rows[0][0] || '').toLowerCase();
            if (/original|原|current|当前|old|旧|新|new/.test(h0)) startIdx = 1;
            // 建立 "原名 / 当前名 -> col 索引" 的双向映射
            const name2col = new Map();
            const lenSet = state.geneLenCols;
            for (let c = 1; c < state.header.length; c++) {
                if (lenSet && lenSet.has(c)) continue;
                const base = String(state.colBase[c] == null ? '' : state.colBase[c]);
                const cur  = String(state.header[c] == null ? '' : state.header[c]);
                if (base) name2col.set(base, c);
                if (cur && cur !== base) name2col.set(cur, c);
            }
            let matched = 0, cleared = 0, unmatched = 0;
            for (let i = startIdx; i < rows.length; i++) {
                const r = rows[i];
                if (!r || r.length < 2) continue;
                const orig = String(r[0] || '').trim();
                const neu  = String(r[1] || '').trim();
                if (!orig) continue;
                const c = name2col.get(orig);
                if (c == null) { unmatched++; continue; }
                const base = String(state.colBase[c] || orig);
                if (neu) {
                    state._renameDraft.set(base, neu);
                    matched++;
                } else {
                    state._renameDraft.delete(base);
                    cleared++;
                }
            }
            renderRenameRows();
            const parts = [];
            if (matched) parts.push(CP_I18N.t('rename.matchFmt', { n: matched }));
            if (cleared) parts.push(CP_I18N.t('rename.clearFmt', { n: cleared }));
            if (unmatched) parts.push(CP_I18N.t('rename.unmatchedFmt', { n: unmatched }));
            toast(parts.length ? parts.join(CP_I18N.t('common.delimJoin')) : CP_I18N.t('rename.nothingToApply'), matched ? 'ok' : 'warn');
        } catch (err) {
            console.error(err);
            toast(CP_I18N.t('rename.csvParseFailFmt', { msg: err && err.message ? err.message : err }), 'err');
        }
    };
    reader.readAsText(file, 'utf-8');
}

/* 单字段 CSV 转义：含 , " 换行时加双引号，内部 " 转义为 "" */
function csvField(v) {
    const s = String(v == null ? '' : v);
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
        return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
}

/* 极简 CSV 解析器：处理双引号包裹 + "" 转义 + \r\n / \n 换行；不做 RFC 全部细节，够用 */
function parseSimpleCsv(text) {
    const rows = [];
    let cur = [], field = '', inQuote = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuote) {
            if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
            else if (ch === '"') { inQuote = false; }
            else { field += ch; }
        } else {
            if (ch === '"') inQuote = true;
            else if (ch === ',') { cur.push(field); field = ''; }
            else if (ch === '\n') { cur.push(field); rows.push(cur); cur = []; field = ''; }
            else if (ch === '\r') { /* skip */ }
            else { field += ch; }
        }
    }
    if (field !== '' || cur.length) { cur.push(field); rows.push(cur); }
    return rows;
}

/* =====================================================================
 * 分隔符下拉浮层：事件绑定（在 init() 里 cacheEls() 之后调用，不在文件顶层跑）
 *   - 点击 ▾：切换浮层
 *   - 点击浮层外：关闭
 *   - Esc：关闭
 *   - 弹窗关闭时同步收起浮层
 * ===================================================================== */
function initDelimDropdown() {
    const caret = els.renameDelimCaret;
    const input = els.renameDelim;
    const drop  = els.renameDelimDropdown;
    const wrap  = caret && caret.parentElement;
    if (!caret || !input || !drop || !wrap) return;

    caret.addEventListener('mousedown', (e) => {
        e.preventDefault();           // 防止 input 失焦
        toggleDelimDropdown();
    });
    // 点 wrap 外：关闭（用 mousedown 抢在 input blur 之前）
    document.addEventListener('mousedown', (e) => {
        if (drop.hidden) return;
        if (wrap.contains(e.target)) return;
        closeDelimDropdown();
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !drop.hidden) {
            e.stopPropagation();
            closeDelimDropdown();
        }
    });
    // 弹窗整体关闭时收回浮层
    const modal = els.renameModal;
    if (modal) {
        const obs = new MutationObserver(() => { if (modal.hidden) closeDelimDropdown(); });
        obs.observe(modal, { attributes: true, attributeFilter: ['hidden'] });
    }
}

/* =====================================================================
 * 列名替换弹窗（样本列名 → 新列名）—— 属于 TidyPal
 * 绑定放在本文件，PalInterface main.js 不再调用工具专属函数。
 * ================================================================== */
function bindRenameEvents() {
    // 列名替换弹窗（样本列名 → 新列名）
    els.renameBtn.addEventListener('click', openRenameModal);
    els.renameCloseBtn.addEventListener('click', closeRenameModal);
    els.renameCancelBtn.addEventListener('click', closeRenameModal);
    els.renameApplyBtn.addEventListener('click', applyRenameModal);
    els.renameClearBtn.addEventListener('click', clearRename);
    els.renamePrevBtn.addEventListener('click', () => { state._renamePage--; renderRenameRows(); });
    els.renameNextBtn.addEventListener('click', () => { state._renamePage++; renderRenameRows(); });
    els.renamePageSize.addEventListener('change', () => { state._renamePage = 0; renderRenameRows(); });
    els.renameFilter.addEventListener('input', () => {
        state._renameFilter = els.renameFilter.value.trim().toLowerCase();
        state._renamePage = 0;
        renderRenameRows();
    });
    // 弹窗内输入（事件委托）：写入草稿，不直接改数据
    els.renameTbody.addEventListener('input', e => {
        const t = e.target;
        if (!t || !t.matches || !t.matches('input[type="text"]')) return;
        const base = t.dataset.base;
        if (base == null) return;
        state._renameDraft.set(base, t.value);
        const filled = renameDraftCount();
        els.renameStatus.textContent = filled
            ? CP_I18N.t('rename.draftFilledFmt', { n: filled.toLocaleString('en-US') })
            : CP_I18N.t('rename.draftBlankHint');
    });
    // 方式切换：手动 / 按分隔符
    if (els.renameTabManual) els.renameTabManual.addEventListener('click', () => switchRenameMode('manual'));
    if (els.renameTabDelim)  els.renameTabDelim.addEventListener('click',  () => switchRenameMode('delim'));
    // 方式二控件
    // 分隔符：input + datalist 合成一个。datalist 选中会自动触发 input 事件，无需再单独监听 change
    if (els.renameDelim) els.renameDelim.addEventListener('input', () => {
        state._renameDelim = els.renameDelim.value;
        updateDelimPartOptions();
        renderDelimRows();
    });
    if (els.renameDelimPart) els.renameDelimPart.addEventListener('change', () => {
        state._renameDelimPart = parseInt(els.renameDelimPart.value, 10) || 0;
        renderDelimRows();
    });
    if (els.renameDelimApplyBtn) els.renameDelimApplyBtn.addEventListener('click', applyDelimRename);
    // 方式一：CSV 导入 / 导出
    if (els.renameExportCsvBtn) els.renameExportCsvBtn.addEventListener('click', exportRenameCsv);
    if (els.renameImportCsvBtn) els.renameImportCsvBtn.addEventListener('click', () => {
        if (els.renameImportCsvFile) els.renameImportCsvFile.click();
    });
    if (els.renameImportCsvFile) els.renameImportCsvFile.addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) importRenameCsv(f);
        e.target.value = '';   // 允许再次选择同一文件
    });
    // 点击遮罩空白处 / 按 Esc 关闭（不保存）
    els.renameModal.addEventListener('click', e => { if (e.target === els.renameModal) closeRenameModal(); });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !els.renameModal.hidden) closeRenameModal();
    });
}

/* 页面就绪后自动绑定 */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindRenameEvents);
} else {
    bindRenameEvents();
}
