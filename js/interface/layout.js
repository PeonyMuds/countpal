/* =====================================================================
 * CountPal —— bulk RNA-seq 计数矩阵查看器 · 纯原生 JS（拆分后的第 2 份）
 *
 * 本份（countpal-layout.js）：行名列识别与布局规范化。
 *   ① 行名列：有 Gene Symbol 用 Symbol（若同时存在 Gene id 列则删除之，避免冗余与混淆），
 *      否则用 Gene id；Symbol / id 重名时自动消歧（两行都保留，见 disambiguateNames）。
 *   ② 已识别的基因长度列 → 挪到第 2 列（识别由左侧【自动识别基因长度列】开关触发，
 *      识别结果按规范化列名记忆在 geneLenKeys，跨刷新保持，且仍校验内容是否为非负数字）。
 * 依赖 countpal-core.js 的 state / toast。
 * ===================================================================== */
'use strict';

function normName(name) {
    return String(name).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '');
}

/* 行名列候选：Gene id 类（featureCounts Geneid / Ensembl / Entrez / RefSeq …） */
const NAME_ID = new Set([
    'geneid', 'gene', 'genes', 'geneidentifier', 'identifier',
    'ensembl', 'ensemblid', 'ensemblgene', 'ensemblgeneid',
    'ensemblgenestableid', 'ensemblstableid', 'stableid', 'genestableid',
    'entrez', 'entrezid', 'entrezgene', 'entrezgeneid', 'ncbigene', 'ncbigeneid',
    'refseq', 'refseqid', 'refseqmrnaid',
    'uniprot', 'uniprotid', 'uniprotkb',
    'transcriptid', 'txid', 'locus', 'locusid', 'accession', 'gi', 'featureid',
]);
/* Gene Symbol 类 */
const NAME_SYM = new Set([
    'symbol', 'symbols', 'genesymbol', 'genesym', 'genesymbols',
    'genename', 'genenames', 'name', 'symbolname',
    'externalgenename', 'genealias', 'genealiases',
]);

/* 列名归类：'sym'(Gene Symbol) | 'id'(Gene id) | null；长度类列绝不作为行名 */
function classifyName(name) {
    if (isLenLikeName(name)) return null;
    const k = normName(name);
    if (NAME_SYM.has(k)) return 'sym';
    if (NAME_ID.has(k)) return 'id';
    if (k.includes('symbol') || k.includes('genename')) return 'sym';
    if (k.includes('gene') && k.includes('id')) return 'id';
    if (k.includes('基因名') || k.includes('基因符号')) return 'sym';
    if (k.includes('基因') && !k.includes('长度')) return 'id';
    return null;
}

/* 定位行名列候选：返回 { sym, id } 两个列索引（各自找不到时为 -1） */
function findNameCols(header) {
    let sym = -1, id = -1;
    for (let c = 0; c < header.length; c++) {
        const t = classifyName(header[c]);
        if (t === 'sym' && sym < 0) sym = c;
        else if (t === 'id' && id < 0) id = c;
    }
    return { sym, id };
}

/* 把 oldIdx 列整体移到 newPos（0=第一列，1=第二列）；返回新 header/rows。
 * 可选 base（各列“原始列名”数组）随之一起移动，保证 base[c] 始终是该列载入时的列名。 */
function moveCol(header, rows, oldIdx, newPos, base, map) {
    if (oldIdx === newPos) return { header, rows, base, map };
    const others = [];
    for (let i = 0; i < header.length; i++) if (i !== oldIdx) others.push(i);
    others.splice(newPos, 0, oldIdx);
    return {
        header: others.map(i => header[i]),
        rows: rows.map(r => others.map(i => r[i])),
        base: base ? others.map(i => base[i]) : undefined,
        map: map ? others.map(i => map[i]) : undefined,
    };
}

/* 删除第 idx 列；返回新 header/rows（base 同步删除该列） */
function dropCol(header, rows, idx, base, map) {
    return {
        header: header.filter((_, i) => i !== idx),
        rows: rows.map(r => r.filter((_, i) => i !== idx)),
        base: base ? base.filter((_, i) => i !== idx) : undefined,
        map: map ? map.filter((_, i) => i !== idx) : undefined,
    };
}

/* 第 1 列（行名）重名消歧（就地改写 row[0]，保留全部行）：
 *  - 能取到该行另一列标识（即将被移出表格的那一列）的值 → 行名 = “主标识 (另一标识)”，
 *    明确体现“同一标识下的不同基因”，不会误看成同一条基因被重复计数；
 *  - 无另一标识可用 → 行名 = “主标识 (同名 j/M)”，只如实说明名字重复，不下生物学结论；
 *  - 兜底：仍重复（如两列取值也相同）时再追加序号保证唯一。
 * 返回 { count, sample }。 */
function disambiguateNames(rows, idIdx) {
    const origRaw = rows.map(r => String(r[0] == null ? '' : r[0]));
    const origSym = origRaw.map(s => s.trim());
    const total = new Map();
    for (const s of origSym) total.set(s, (total.get(s) || 0) + 1);
    const noIdSeen = new Map();
    for (let i = 0; i < rows.length; i++) {
        const sym = origSym[i];
        if (!sym || (total.get(sym) || 0) < 2) continue;
        const r = rows[i];
        const idv = (idIdx >= 0 && idIdx < r.length)
            ? String(r[idIdx] == null ? '' : r[idIdx]).trim() : '';
        if (idv) r[0] = `${sym} (${idv})`;
        else {
            const j = (noIdSeen.get(sym) || 0) + 1;
            noIdSeen.set(sym, j);
            r[0] = `${sym} (dup ${j}/${total.get(sym)})`;
        }
    }
    // 兜底唯一化：上面处理后仍重复（如同一 Symbol 且同一 id 出现多行）→ 再追加序号
    const c2 = new Map();
    for (const r of rows) {
        const k = String(r[0] == null ? '' : r[0]);
        c2.set(k, (c2.get(k) || 0) + 1);
    }
    const seen2 = new Map();
    for (const r of rows) {
        const k = String(r[0] == null ? '' : r[0]);
        if (!k || (c2.get(k) || 0) < 2) continue;
        const j = (seen2.get(k) || 0) + 1;
        seen2.set(k, j);
        r[0] = `${k} (dup ${j}/${c2.get(k)})`;
    }
    // 统计真正被改名的行，取一个示例
    let count = 0, sample = '';
    for (let i = 0; i < rows.length; i++) {
        const cur = String(rows[i][0] == null ? '' : rows[i][0]);
        if (cur !== origRaw[i]) {
            count++;
            if (!sample) sample = cur;
        }
    }
    return { count, sample };
}

/* 第 c 列是否“长度类列”（列名含 Length / len / 长度）：当前列名或原始列名任一满足即可，
 * 这样用户替换过列名后，长度列身份不会因为新名不含关键词而丢失。 */
function isLenLikeCol(header, c) {
    if (isLenLikeName(header[c])) return true;
    const base = state.colBase && state.colBase[c] != null ? state.colBase[c] : '';
    return !!(base && isLenLikeName(base));
}
/* 第 c 列是否被识别为基因长度列（规范化列名命中 geneLenKeys）：当前名或原始名任一命中 */
function isLenKeyCol(header, c) {
    if (state.geneLenKeys.has(normName(header[c] == null ? '' : header[c]))) return true;
    const base = state.colBase && state.colBase[c] != null ? normName(state.colBase[c]) : '';
    return !!(base && state.geneLenKeys.has(base));
}

/* 已识别（geneLenKeys 命中）且内容仍为整数的长度列中，取应放第 2 列的那一列索引；无则 -1 */
function firstLenCol(header, rows) {
    for (let c = 1; c < header.length; c++) {
        if (isLenKeyCol(header, c) && isLenNumCol(rows, c)) return c;
    }
    return -1;
}

/* 整体布局规范化（幂等；对已规范化过的表再次调用也不会重复处理）。
 * 返回 base：与最终 header 对齐的“原始列名”数组（列被移动 / 删除时同步，供列名替换模块作键）。 */
function relayout(header, rows) {
    let h = header.slice();
    let r = rows;
    // 已有 colBase 且列数一致（同一次会话内重跑布局）→ 跟随列一起移动/删除；
    // 否则（新载入的数据）以当前列名作为各列的原始列名。
    let cb = (state.colBase && state.colBase.length === header.length)
        ? state.colBase.slice()
        : header.map(v => String(v == null ? '' : v).trim());
    // map[i]：最终第 i 列对应「原始文档」的第几列（-1 = 无来源，如手工新增列）
    // 用于「编辑原始文本」后按原列位重新解析这一行
    let map = (state.colMap && state.colMap.length === header.length)
        ? state.colMap.slice()
        : header.map((_, i) => i);
    let symName = null, idName = null;
    let dupInfo = null;
    const nc = findNameCols(h);
    // 新载入（无 colBase / 列数不符）时，在挪列、删列之前把 Gene ID 与 Gene Symbol
    // 两列的原始值各留一份：relayout 会删掉其中一列，删了就再也找不回来，
    // 而 Tab 1 左侧【行名与基因标识列】卡片要支持事后在两者之间切换行名来源。
    const freshLoad = !(state.colBase && state.colBase.length === header.length);
    let names = null;
    if (freshLoad && (nc.sym >= 0 || nc.id >= 0)) {
        const colVals = c => rows.map(rr => String(rr[c] == null ? '' : rr[c]));
        names = {
            symName: nc.sym >= 0 ? String(h[nc.sym] == null ? '' : h[nc.sym]) : '',
            symVals: nc.sym >= 0 ? colVals(nc.sym) : null,
            idName:  nc.id  >= 0 ? String(h[nc.id]  == null ? '' : h[nc.id])  : '',
            idVals:  nc.id  >= 0 ? colVals(nc.id)  : null,
            active:  nc.id >= 0 ? 'id' : 'sym',   // 两列都在时默认用 Gene ID 作行名
            dupCount: 0, dupSample: '',
        };
    }
    /* 保留哪一列作行名（与上面的 names.active 同一口径）：
     *   两列都在   → 保留 Gene ID 列，删掉 Gene Symbol 列（符号值留在内存里，可随时切回）
     *   只有 Symbol → 保留它
     * 表格里始终只保留一列标识：另一列若留在表里，会被当成样本列参与求和 / 换算。 */
    if (nc.id >= 0) {
        idName = h[nc.id];
        if (nc.id > 0) { const m = moveCol(h, r, nc.id, 0, cb, map); h = m.header; r = m.rows; cb = m.base; map = m.map; }
        const sym2 = findNameCols(h).sym;   // ID 前插后 symbol 列索引可能已移动，重新定位
        if (sym2 >= 0) {
            symName = h[sym2];
            dupInfo = disambiguateNames(r, sym2);
            const m = dropCol(h, r, sym2, cb, map); h = m.header; r = m.rows; cb = m.base; map = m.map;
        } else {
            dupInfo = disambiguateNames(r, -1);
        }
    } else if (nc.sym >= 0) {
        symName = h[nc.sym];
        if (nc.sym > 0) { const m = moveCol(h, r, nc.sym, 0, cb, map); h = m.header; r = m.rows; cb = m.base; map = m.map; }
        dupInfo = disambiguateNames(r, -1);
    }
    if (state.geneLenKeys.size) {
        const li = firstLenCol(h, r);
        if (li > 1) { const m = moveCol(h, r, li, 1, cb, map); h = m.header; r = m.rows; cb = m.base; map = m.map; }
    }
    // 供 loadText 在布局首次建立时给用户一句提示
    // （口径必须与实际留在第 1 列的那一列一致；当前尚未接入 UI）
    let note = '';
    const keptName = (idName != null) ? idName : symName;   // 实际留在第 1 列的那一列
    if (dupInfo && dupInfo.count) {
        note = CP_I18N.t('layout.dupOnlyFmt', { sym: keptName, n: dupInfo.count, sample: dupInfo.sample });
    }
    if (names && dupInfo) {
        names.dupCount = dupInfo.count || 0;
        names.dupSample = dupInfo.sample || '';
    }
    return { header: h, rows: r, note, base: cb, names, map };
}

/* 由 geneLenKeys（列名）推导 geneLenCols（当前列索引）；内容不再是数字则自动解除 */
function syncGeneLenCols() {
    state.geneLenCols = new Set();
    state.autoLenCols = new Set();
    for (let c = 1; c < state.header.length; c++) {
        const isNumLen = isLenLikeCol(state.header, c) && isLenNumCol(state.rows, c);
        if (isNumLen) state.autoLenCols.add(c);
        if (isNumLen && isLenKeyCol(state.header, c)) state.geneLenCols.add(c);
    }
}

function sameSeq(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (String(a[i]) !== String(b[i])) return false;
    return true;
}

/* ---------------- 基因长度列识别 ---------------- */
/* 第 c 列是否整列为“非负数字”（空单元格忽略）：整数与小数都算，
 * 兼容 featureCounts 的整数 Length 与 salmon / RSEM 式的有效长度小数 */
function isLenNumCol(rows, c) {
    for (const r of rows) {
        const v = String(r[c] == null ? '' : r[c]).trim();
        if (v === '') continue;
        if (!/^\d+(\.\d+)?$/.test(v)) return false;
    }
    return true;
}
/* 列名包容判断：列名含 Length / len / 长度 即视为长度类列名（忽略空格、括号、下划线等符号）。
 * 用“包含”而非“以这些词结尾”，兼容 Length (bp) / gene_length_bp / 基因长度(bp) 等常见带后缀表头。 */
function isLenLikeName(name) {
    const n = normName(name);
    return n.includes('length') || n.includes('长度') || n.includes('len');
}
/* 找出“列名像长度 + 整列为非负数字”的列索引（可传入表头/行，便于载入时用原始表头判定） */
function detectGeneLenCols(header, rows) {
    const h = header || state.header, rr = rows || state.rows;
    const out = [];
    for (let c = 1; c < h.length; c++) {
        if (isLenLikeName(h[c]) && isLenNumCol(rr, c)) out.push(c);
    }
    return out;
}
/* 识别结果 → geneLenKeys（规范化列名集合），载入数据时自动识别用 */
function detectLenKeys(header, rows) {
    const keys = new Set();
    for (const c of detectGeneLenCols(header, rows)) keys.add(normName(header[c]));
    return keys;
}

/* ------------------------------------------------------------
 * 「后续流程锁」—— 表格体检不通过时，工具层把后续流程整体锁住：
 *   长度列识别 / 手动指定 / 行名来源切换 … 都先别动，等用户把表格修好。
 * PalInterface 只负责问一句「锁着吗」（钩子 toolFlowBlocked），锁着就把控件置灰。
 * --------------------------------------------------------- */
function flowBlocked() {
    return (typeof toolFlowBlocked === 'function') ? !!toolFlowBlocked() : false;
}
/* 锁住时给用户的提示（工具层可用 toolBlockedNotice 提供更具体的文案） */
function flowBlockedMsg() {
    if (typeof toolBlockedNotice === 'function') {
        const t = toolBlockedNotice(state.tidyIssues);
        if (t) return t;
    }
    return 'CSV corrupted — fix the flagged rows to continue.';
}

/* 卡片状态机：auto / manual / none —— auto 与 manual 互斥（都靠 state.autoLenOn / state.manualLenOn 表达）
 *   · auto    : state.autoLenOn = true  → 每次载入按列名自动识别
 *   · manual  : state.manualLenOn = true → 用 state.manualLenCol 选中的列作为长度列
 *   · none    : 两者都 false              → 不使用基因长度列
 * 不管是 auto 还是 manual，最终都写到 state.geneLenKeys（规范化列名集合），
 *   relayout 据此把长度列挪到第 2 列，syncGeneLenCols 推导出 state.geneLenCols。 */
function setLenMode(mode, opts) {
    opts = opts || {};
    const silent = !!opts.silent;
    // 表格还没修好 → 长度列相关的流程不开放
    if (flowBlocked()) { if (!silent) toast(flowBlockedMsg(), 'err'); return; }
    if (state.norm && state.norm.base) putBackBase();   // 重排布局前先还原原始数值，换算稍后重放
    state.autoLenOn   = (mode === 'auto');
    state.manualLenOn = (mode === 'manual');
    state.appendLenOn = (mode === 'append');
    state.appendLenStats = null;
    if (mode !== 'append') state._appendLenSeq = (state._appendLenSeq || 0) + 1;
    if (mode === 'auto') {
        state.geneLenKeys = detectLenKeys(state.header, state.rows);
    } else if (mode === 'manual') {
        // 手动模式：以 manualLenCol 对应的列名写入 geneLenKeys
        const c = state.manualLenCol;
        if (c >= 1 && c < state.header.length) {
            state.geneLenKeys = new Set([normName(state.header[c])]);
        } else {
            state.geneLenKeys = new Set();
        }
    } else {
        state.geneLenKeys = new Set();
        state.geneLenCols = new Set();
    }
    // 同步 UI 复选框（互斥：只允许 mode 对应的那一项为 true）
    if (els.autoLenToggle)   els.autoLenToggle.checked   = state.autoLenOn;
    if (els.manualLenToggle) els.manualLenToggle.checked = state.manualLenOn;
    if (els.appendLenToggle) els.appendLenToggle.checked = state.appendLenOn;
    // 下拉与各自复选同步显隐
    if (els.manualLenSel)    els.manualLenSel.hidden     = !state.manualLenOn;
    if (els.appendLenSpeciesSel) els.appendLenSpeciesSel.hidden = !state.appendLenOn;
    // 重新布局（把长度列挪到第 2 列）
    if (state.geneLenKeys.size) {
        const lay = relayout(state.header, state.rows);
        state.colBase = lay.base;
        state.colMap = lay.map;
        if (!sameSeq(state.header, lay.header)) {
            state.header = lay.header;
            state.rows = lay.rows;
            state.prevRowMap = null;
            state.added = new Set();
            state.changedOf = new Map();
            state.sort = { col: 0, dir: 1 };
            state.page = 0;
        }
        // manual 模式下，重排后列索引变化 → 把 manualLenCol 重新对齐到同一列
        if (state.manualLenOn) {
            const wantKey = [...state.geneLenKeys][0];
            const newIdx = state.header.findIndex(h => normName(h) === wantKey);
            state.manualLenCol = newIdx >= 0 ? newIdx : -1;
        }
    }
    syncGeneLenCols();
    updateAutoLenInfo();
    if (els.manualLenSel) updateManualLenSel();
    afterDataLoad();
    renderHeader();
    renderTable();
    if (silent) return;
    const names = [...state.geneLenCols].sort((a, b) => a - b).map(c => state.header[c]);
    if (mode === 'auto') {
        if (names.length) toast(CP_I18N.t('len.autoFoundFmt', { n: names.length, names: names.join(', ') }), 'ok');
        else toast(CP_I18N.t('len.autoNotFound'), 'err');
    } else if (mode === 'manual') {
        if (names.length) toast(CP_I18N.t('len.manualFoundFmt', { names: names.join(', ') }), 'ok');
        else toast(CP_I18N.t('len.manualNotFound'), 'err');
    } else {
        toast(CP_I18N.t('len.closed'), 'ok');
    }
}

/* 兼容旧调用：setAutoLen(on, silent) —— 仅切 auto / none 互斥。新的请用 setLenMode */
function setAutoLen(on, silent) {
    setLenMode(on ? 'auto' : 'none', { silent: !!silent });
}

/* 手动模式下，下拉框选项更新：所有列（c >= 1），命中 geneLenKeys 的标注“已选” */
function updateManualLenSel() {
    if (!els.manualLenSel) return;
    const opts = [];
    // 占位项：未选择
    opts.push(`<option value="-1"${state.manualLenCol < 0 ? ' selected' : ''}>${CP_I18N.t('layout.manualOptionNone')}</option>`);
    for (let c = 1; c < state.header.length; c++) {
        const name = state.header[c] == null ? '' : state.header[c];
        const isLen = isLenKeyCol(state.header, c) && isLenNumCol(state.rows, c);
        const isAuto = isLenLikeName(name) && isLenNumCol(state.rows, c);
        const tag = isLen ? CP_I18N.t('layout.manualTagSelected') : (isAuto ? CP_I18N.t('layout.manualTagAuto') : '');
        opts.push(`<option value="${c}"${c === state.manualLenCol ? ' selected' : ''}>${esc(CP_I18N.t('layout.manualOptionFmt', { name, c: c + 1, tag }))}</option>`);
    }
    els.manualLenSel.innerHTML = opts.join('');
    els.manualLenSel.disabled = state.header.length < 2 || flowBlocked();
}

/* 手动模式下列选择变化 → 写 manualLenCol 并重新布局 */
function setManualLenCol(colIdx) {
    if (flowBlocked()) { toast(flowBlockedMsg(), 'err'); return; }
    colIdx = Number(colIdx);
    if (!Number.isFinite(colIdx)) colIdx = -1;
    if (colIdx === state.manualLenCol) return;
    state.manualLenCol = colIdx;
    if (state.manualLenOn) {
        // 当前是手动模式，列变了就重新布局
        if (state.norm && state.norm.base) putBackBase();
        if (colIdx >= 1) {
            state.geneLenKeys = new Set([normName(state.header[colIdx])]);
        } else {
            state.geneLenKeys = new Set();
            state.geneLenCols = new Set();
        }
        if (state.geneLenKeys.size) {
            const lay = relayout(state.header, state.rows);
            state.colBase = lay.base;
            state.colMap = lay.map;
            if (!sameSeq(state.header, lay.header)) {
                state.header = lay.header;
                state.rows = lay.rows;
                state.prevRowMap = null;
                state.added = new Set();
                state.changedOf = new Map();
                state.sort = { col: 0, dir: 1 };
                state.page = 0;
            }
            // 重排后 manualLenCol 重新对齐
            const wantKey = [...state.geneLenKeys][0];
            const newIdx = state.header.findIndex(h => normName(h) === wantKey);
            state.manualLenCol = newIdx >= 0 ? newIdx : -1;
        }
        syncGeneLenCols();
        updateAutoLenInfo();
        if (els.manualLenSel) updateManualLenSel();
        afterDataLoad();
        renderHeader();
        renderTable();
    }
}

/* 开关下方的说明文本（当前识别结果）
 *   行为：仅显示"是哪一列 / 是否已选 / 已关闭"等一行话，
 *   跟「TPM·FPKM 自动使用」这类重复规则不再出现在卡片内。 */
function updateAutoLenInfo() {
    if (!els.autoLenInfo) return;
    const hasData = !!(state.header && state.header.length >= 2 && state.rows && state.rows.length);
    const blocked = flowBlocked();
    if (els.autoLenToggle) {
        els.autoLenToggle.checked = !!state.autoLenOn;
        els.autoLenToggle.disabled = blocked;
    }
    if (els.manualLenToggle) {
        els.manualLenToggle.checked = !!state.manualLenOn;
        els.manualLenToggle.disabled = blocked;
    }
    if (els.appendLenToggle) {
        els.appendLenToggle.checked = !!state.appendLenOn;
        els.appendLenToggle.disabled = !hasData || blocked;
    }
    if (els.appendLenSpeciesSel) {
        els.appendLenSpeciesSel.hidden = !state.appendLenOn;
        els.appendLenSpeciesSel.disabled = !state.appendLenOn || !hasData || blocked;
        els.appendLenSpeciesSel.value = state.speciesManual || 'auto';
    }
    // 两个物种下拉始终表示同一份 state.speciesManual
    if (els.speciesSel) els.speciesSel.value = state.speciesManual || 'auto';
    // 表格还没修好 → 长度列流程锁住，卡片内也提示一句
    if (blocked) { setCallout(els.autoLenInfo, 'warn', flowBlockedMsg()); return; }
    if (!hasData) { setCallout(els.autoLenInfo, 'info', ''); return; }
    if (state.appendLenOn) {
        const s = state.appendLenStats;
        const sp = currentSpecies();
        const spLabel = sp && SPECIES_META[sp] ? SPECIES_META[sp].label : '';
        if (s && s.loading) {
            setCallout(els.autoLenInfo, 'info', CP_I18N.t('len.appendLoading', { species: spLabel }));
        } else if (s && s.error === 'noEns') {
            setCallout(els.autoLenInfo, 'warn', CP_I18N.t('len.appendNoEns'));
        } else if (s && s.error === 'load') {
            setCallout(els.autoLenInfo, 'danger', CP_I18N.t('len.appendLoadFailFmt', { file: s.file || '' }));
        } else if (s && Number.isFinite(s.matched)) {
            setCallout(els.autoLenInfo, 'ok', CP_I18N.t('len.appendDoneFmt', {
                column: s.column, matched: s.matched.toLocaleString('en-US'),
                total: s.total.toLocaleString('en-US'),
                species: SPECIES_META[s.species] ? SPECIES_META[s.species].label : s.species,
            }));
        } else {
            setCallout(els.autoLenInfo, sp ? 'info' : 'warn', sp
                ? CP_I18N.t('len.appendLoading', { species: spLabel })
                : CP_I18N.t('mapping.spUnknown'));
        }
        return;
    }
    if (state.autoLenOn) {
        const names = [...state.geneLenCols].sort((a, b) => a - b).map(c => state.header[c]);
        setCallout(els.autoLenInfo, 'info', names.length
            ? CP_I18N.t('layout.autoOnFmt', { list: names.join(CP_I18N.t('common.dunhao')) })
            : CP_I18N.t('layout.autoOffHint'));
        return;
    }
    if (state.manualLenOn) {
        const names = [...state.geneLenCols].sort((a, b) => a - b).map(c => state.header[c]);
        setCallout(els.autoLenInfo, 'info', names.length
            ? CP_I18N.t('layout.manualOnFmt', { list: names.join(CP_I18N.t('common.dunhao')) })
            : CP_I18N.t('layout.manualOffHint'));
        return;
    }
    setCallout(els.autoLenInfo, 'info', CP_I18N.t('status.lenColClosed'));
}

/* =====================================================================
 * 行名与基因标识列卡片（Tab 1 左侧，位于「统计概览」之前）
 *   依据 Gene ID / Gene Symbol / 基因长度 三类列的实际存在情况，让用户选择
 *   “把哪一列保存为行名”。两列原始值来自 relayout() 产出的 state.nameChoices：
 *   表格里始终只保留一列标识（非行名列都会被当成样本列参与求和 / 换算），
 *   另一列的值留在内存中，可随时切回；若原表两列都没有，则不变更行名。
 * ===================================================================== */

/* 卡片是否显示：有数据且不止“行名”一列 */
function idCardHasData() {
    return !!(state.rows && state.rows.length && state.header && state.header.length >= 2);
}

/* 当前可用的两种行名来源（值数组长度必须与行数一致，否则视为失效） */
function idChoiceAvail() {
    const c = state.nameChoices;
    const n = state.rows ? state.rows.length : 0;
    return {
        c: c,
        hasSym: !!(c && Array.isArray(c.symVals) && c.symVals.length === n),
        hasId:  !!(c && Array.isArray(c.idVals)  && c.idVals.length === n),
        active: c ? c.active : null,
    };
}

/* 行名重名消歧：用“另一列标识”的值区分（relayout 里删 id 列前也是这么做的） */
function disambiguateWithAlt(rows, alt) {
    const cnt = new Map();
    for (const r of rows) {
        const k = String(r[0] == null ? '' : r[0]);
        cnt.set(k, (cnt.get(k) || 0) + 1);
    }
    const seen = new Map();
    for (let i = 0; i < rows.length; i++) {
        const k = String(rows[i][0] == null ? '' : rows[i][0]);
        if (!k || (cnt.get(k) || 0) < 2) continue;
        const a = alt && alt[i] ? String(alt[i]) : '';
        const j = (seen.get(k) || 0) + 1;
        seen.set(k, j);
        rows[i][0] = a ? `${k} (${a})` : `${k} (dup ${j}/${cnt.get(k)})`;
    }
}

/* 抽样校验：当前行名是否仍等于 active 列的内存值。
 * 用户在表格编辑器里手改过行名 → 返回 true（卡片会提示“手动修改过，应用会覆盖”）。 */
function idCardNamesDirty(c, active) {
    const vals = active === 'id' ? c.idVals : c.symVals;
    if (!vals || !state.rows) return false;
    const n = state.rows.length;
    const step = Math.max(1, Math.floor(n / 200));
    for (let i = 0; i < n; i += step) {
        const cur = String(state.rows[i][0] == null ? '' : state.rows[i][0]);
        const src = String(vals[i] == null ? '' : vals[i]);
        // 重名消歧会追加 “ (标识)”，允许带该后缀
        if (cur !== src && cur.indexOf(src + ' (') !== 0) return true;
    }
    return false;
}

/* 表里当前的基因长度列，分两档：
 *   · applied = state.geneLenCols（已生效：自动识别命中且未被关闭，或 Tab 2 手动指定）
 *   · auto    = detectGeneLenCols()（Tab 2【自动识别】用的同一个函数与同一套包容性：
 *               列名含 Length / len / 长度，且整列为非负数字）
 * Tab 1 卡片据此显示，避免“Tab 2 能自动识别、Tab 1 却说没有”的不一致。 */
function idCardLenCols() {
    const applied = new Set(state.geneLenCols || []);
    const auto = new Set();
    if (state.header && state.rows && state.rows.length) {
        for (const c of detectGeneLenCols(state.header, state.rows)) {
            if (c > 0 && c < state.header.length) auto.add(c);
        }
    }
    const all = new Set(applied);
    for (const c of auto) all.add(c);
    return { applied: applied, auto: auto, all: all };
}

/* 卡片下方的综合提示：按三类列的实际情况给出建议（不再使用固定文案） */
function idCardHintText(hasSym, hasId, active, nApplied, nAuto, c) {
    let txt;
    if (hasSym && hasId) {
        if (nApplied)     txt = CP_I18N.t('idcol.bothWithLen');
        else if (nAuto)   txt = CP_I18N.t('idcol.bothLenOff');
        else              txt = CP_I18N.t('idcol.bothNoLen');
    } else if (hasSym) {
        txt = CP_I18N.t('idcol.symOnly');
    } else if (hasId) {
        txt = CP_I18N.t('idcol.idOnly');
    } else {
        txt = CP_I18N.t('idcol.none');
    }
    if (c && c.dupCount) txt += CP_I18N.t('idcol.dupFmt', { n: c.dupCount, sample: c.dupSample });
    return txt;
}

/* 刷新卡片：三类列现状 + 单选可用状态 + 应用按钮 + 提示 */
function updateIdCard() {
    if (!els.idCard) return;
    const show = idCardHasData();
    /* 卡片显示成什么样由工具自己判断（toolCardState 钩子）；工具没接管时走旧逻辑 */
    const st = (typeof toolCardState === 'function') ? toolCardState('idsel', null) : null;
    if (st && typeof setCardState === 'function') {
        setCardState('idsel', st);
        if (typeof setCardDisabled === 'function') setCardDisabled('idsel', st === 'hidden');
    } else {
        els.idCard.hidden = !show;
        if (typeof setCardDisabled === 'function') setCardDisabled('idsel', !show);
    }
    if (!show) return;

    const av = idChoiceAvail();
    const c = av.c, hasSym = av.hasSym, hasId = av.hasId, active = av.active;

    // 长度列状态仍按 Tab 2 的 detectGeneLenCols 口径计算，只用于底部提示，
    // 不在卡片上逐行展示列名明细
    const lc = idCardLenCols();

    if (els.idSelSym) { els.idSelSym.checked = active === 'sym'; els.idSelSym.disabled = !hasSym || flowBlocked(); }
    if (els.idSelId)  { els.idSelId.checked  = active === 'id';  els.idSelId.disabled  = !hasId  || flowBlocked(); }
    if (els.idCardHint) {
        let hint;
        if (flowBlocked()) {
            // 表格还没修好 → 行名来源的切换不开放
            hint = flowBlockedMsg();
            els.idCardHint.textContent = hint;
            return;
        }
        if (!hasSym && !hasId && c) {
            // 有候选记录但行数对不上（用户删/加过行）→ 明确说不可用
            hint = CP_I18N.t('idcol.switchUnavailable');
        } else {
            hint = idCardHintText(hasSym, hasId, active, lc.applied.size, lc.auto.size, c);
            if ((hasSym || hasId) && idCardNamesDirty(c, active)) {
                hint += CP_I18N.t('idcol.manualEdited');
            }
        }
        els.idCardHint.textContent = hint;
    }
}

/* 应用：把选中列（Gene Symbol / Gene ID）保存为行名。
 * 只改第 1 列的值（表格列结构不变），因此 renameMap / 长度列索引都无需调整；
 * 第 1 列表头跟着来源走：表头写的是哪一列，第 1 列的值就该是那一列的值。 */
function applyRowNameSource(src) {
    // 表格还没修好 → 行名来源的切换不开放
    if (flowBlocked()) { toast(flowBlockedMsg(), 'err'); return; }
    const av = idChoiceAvail();
    const c = av.c;
    if (!c) return;
    const ok    = src === 'id' ? av.hasId  : av.hasSym;
    const vals  = src === 'id' ? c.idVals  : c.symVals;
    const other = src === 'id' ? c.symVals : c.idVals;
    if (!ok) { toast(CP_I18N.t('idcol.switchUnavailable'), 'err'); return; }
    // 已是该来源且行名未被手改 → 无需处理；被手改过则允许重新应用以覆盖
    if (av.active === src && !idCardNamesDirty(c, src)) return;

    // 换算状态先退回原始计数，切完行名再按原选择重放（afterDataLoad 内部处理）
    if (state.norm && state.norm.base && typeof putBackBase === 'function') putBackBase();
    for (let i = 0; i < state.rows.length; i++) {
        state.rows[i][0] = String(vals[i] == null ? '' : vals[i]);
    }
    disambiguateWithAlt(state.rows, other);
    c.active = src;

    // 第 1 列表头跟着行名来源走（表头与行名必须说的是同一列）
    const srcName = src === 'id' ? c.idName : c.symName;
    if (srcName && state.header && state.header.length) {
        state.header[0] = srcName;
        if (state.colBase && state.colBase.length === state.header.length) state.colBase[0] = srcName;
    }

    // 行名变了 → 映射基底 / 物种判定 / 差异基线全部重算
    state.nameBase = state.rows.map(r => String(r[0] == null ? '' : r[0]));
    state.isEnsGene = isEnsGeneTable(state.rows);
    if (state.speciesManual === 'auto') state.speciesDetected = detectEnsSpecies(state.nameBase);
    state.mapStats = null;
    state.mapHits = {};
    state.prevRowMap = null;
    state.added = new Set();
    state.changedOf = new Map();
    // 已勾选映射源时按原轮次重放一次（命中的行名规则不变）
    if (typeof applyNameMapping === 'function' && state.mapOrder && state.mapOrder.length) {
        applyNameMapping();
    }
    syncGeneLenCols();
    updateAutoLenInfo();
    if (typeof updateManualLenSel === 'function') updateManualLenSel();
    if (typeof afterDataLoad === 'function') afterDataLoad();
    renderHeader();
    renderTable();
    if (typeof renderStats === 'function') renderStats();
    if (typeof updateMapCard === 'function') updateMapCard();
    updateIdCard();
    // 编辑器若开着：把新行名同步进它的全量副本（列数不变，只改第 0 列），
    // 否则用户随后点编辑器【应用】会用旧行名覆盖回来。
    // 顺序：先 flush 当前页（renderEditorPage 不负责回写，直接 setData 会丢未提交编辑），
    //       再改行名，最后按当前页重绘。
    const ed = state.edit;
    if (ed && ed.open && ed.spreadsheet) {
        if (typeof flushEditorPage === 'function') flushEditorPage();
        if (Array.isArray(ed.rows) && ed.rows.length === state.rows.length + 1) {
            for (let i = 0; i < state.rows.length; i++) {
                const name = String(state.rows[i][0] == null ? '' : state.rows[i][0]);
                ed.rows[i + 1][0] = name;
                if (ed.rawRows && ed.rawRows[i + 1]) ed.rawRows[i + 1][0] = name;
            }
            if (typeof renderEditorPage === 'function') renderEditorPage(ed.page || 0);
        }
    }
    toast(CP_I18N.t('idcol.switchedFmt', { name: src === 'id' ? (c.idName || '') : (c.symName || '') }), 'ok');
}
