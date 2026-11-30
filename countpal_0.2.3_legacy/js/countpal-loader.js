/* =====================================================================
 * CountPal —— bulk RNA-seq 计数矩阵查看器 · 纯原生 JS（拆分后的第 6 份）
 *
 * 本份（countpal-loader.js）：数据加载主流程。
 *   本地文件：loadFromFileObject() → 分片读取 + 流式解析（大文件不卡顿，带进度条）；
 *   URL：loadFromUrl() → loadText()（一次性解析）。
 *   两条路径最终都进入 loadRowsAsync()：
 *   布局规范化（countpal-layout.js）→ 行名映射（countpal-mapping.js）
 *   → 差异检测 → 渲染（countpal-table.js），各阶段间让出主线程并驱动进度条。
 * 加载完成后通知分析层（Tab 3 / Tab 4）更新样本列表与 GOI / 样本筛选。
 * ===================================================================== */
'use strict';

/* ---------------- 加载入口 ----------------
 * 两条来源：
 *   · 本地文件 loadFromFileObject()：4MB 分片读取 + 流式解析，
 *     每个分片之间让出主线程 → 页面可重绘，进度条持续刷新，大文件不再假死；
 *   · URL loadFromUrl() → loadText()：一次性解析（服务器数据通常较小）。
 * 两条路径最终都进入 loadRowsAsync()：
 *   布局规范化 → 快照 → 差异基线 → 渲染 → 编辑器初始化，
 *   各重阶段之间 await yieldUI() 并驱动右侧主区域的进度条（#loadProgress）。
 */
let _loadBusy = false;   // 防止加载期间重复触发（连点 / 连拖）

async function loadText(text, srcName) {
    if (state.activeTab !== 'import') switchTab('import');
    LoadProgress.show(CP_I18N.t('load.progTitleFmt', { name: srcName || '' }));
    try {
        const all = parseCSV(text);
        await loadRowsAsync(all, srcName);
    } finally {
        LoadProgress.hide();
    }
}

/* 共享主流程：all = 已解析的行数组（第 0 行为表头）。
 * base / span 为该阶段在总进度条上的起止区间（0~1）。
 * 调用前必须先 switchTab('import') 并 LoadProgress.show()。 */
async function loadRowsAsync(all, srcName, base = 0, span = 1) {
    const prog = (frac, stageKey, detail) => {
        if (stageKey) LoadProgress.stage(CP_I18N.t(stageKey));
        LoadProgress.set(base + span * frac, detail);
    };
    if (!all.length) throw new Error(CP_I18N.t('loader.emptyOrBadCsv'));
    const rawHeader = all[0].map(v => String(v).trim());
    const rows = all.slice(1).filter(r => r.some(c => String(c).trim() !== ''));
    if (!rows.length) throw new Error(CP_I18N.t('loader.noDataRows'));
    const dimTxt = CP_I18N.t('load.dimensionFmt', {
        rows: rows.length.toLocaleString('en-US'),
        cols: rawHeader.length.toLocaleString('en-US'),
    });
    // 新载入只重置 Tab 1 的工作状态；下游已有数据保持不变，等待逐级应用。
    resetTab('import');
    state.lastSrcKey = srcName || '';

    // —— 阶段 1：布局规范化（全表逐行扫描） ——
    //    ① 【基因长度列】卡片按当前模式计算 geneLenKeys：
    //         auto → 按本次载入的原始列名自动识别（detectLenKeys）
    //         manual → 用 state.manualLenCol 选中的列
    //       随后 relayout 会把长度列一步移到第 2 列。
    //    ② manual 模式下，若 manualLenCol 越界 / 列名变了，校正到 -1（用户重新选）。
    //    ③ colBase 置空 → relayout 以本次载入的列名作为各列“原始列名”。
    await yieldUI();
    prog(0.05, 'load.progStageLayout', dimTxt);
    let geneLenKeys;
    if (state.autoLenOn) {
        geneLenKeys = detectLenKeys(rawHeader, rows);
    } else if (state.manualLenOn) {
        if (state.manualLenCol >= 1 && state.manualLenCol < rawHeader.length) {
            geneLenKeys = new Set([normName(rawHeader[state.manualLenCol])]);
        } else {
            state.manualLenCol = -1;
            geneLenKeys = new Set();
        }
    } else {
        geneLenKeys = new Set();
    }
    state.geneLenKeys = geneLenKeys;
    state.colBase = null;
    const lay = relayout(rawHeader, rows);
    const layoutChanged = !sameSeq(state.header, lay.header);
    state.header = lay.header;
    state.rows = lay.rows;
    state.colBase = lay.base;
    state.nameBase = lay.rows.map(r => String(r[0] == null ? '' : r[0]));
    state.isEnsGene = isEnsGeneTable(lay.rows);
    // 行名来源（Gene ID / Gene Symbol）候选：relayout 在删列前留存的原始两列值，
    // 供 Tab 1 左侧【行名与基因标识列】卡片提示与切换（新载入才有，重排时为 null）
    state.nameChoices = lay.names || null;
    if (state.speciesManual === 'auto') state.speciesDetected = detectEnsSpecies(state.nameBase);
    if (layoutChanged) {
        // 列布局变化 → 重设基线，避免旧列位下的差异误报
        state.prevRowMap = null;
        state.added = new Set();
        state.changedOf = new Map();
        state.sort = { col: 0, dir: 1 };
        state.page = 0;
    }
    prog(0.30, null, dimTxt);
    syncGeneLenCols();
    // manual 模式下，relayout 后列索引可能变 → 重新对齐 manualLenCol
    if (state.manualLenOn && state.geneLenKeys.size) {
        const wantKey = [...state.geneLenKeys][0];
        const newIdx = state.header.findIndex(h => normName(h) === wantKey);
        state.manualLenCol = newIdx >= 0 ? newIdx : -1;
    }
    updateAutoLenInfo();      // 【基因长度列】卡片下方的识别结果
    if (typeof updateManualLenSel === 'function') updateManualLenSel();
    if (typeof updateIdCard === 'function') updateIdCard();   // 【行名与基因标识列】卡片
    state.norm = { kind: 'raw', lenCol: -1, cols: [], base: null, info: '' };
    state.sourceName = srcName || '';

    // —— 阶段 2：快照（两份全量数据拷贝，大文件时开销可观） ——
    //    · originalSnapshot：Tab 1【还原】专用，每次载入新数据都会刷新；
    //    · tabSnapshots['import']：Tab 1「应用」快照（首次载入即视为已应用）。
    await yieldUI();
    prog(0.36, 'load.progStageSnapshot', dimTxt);
    state.originalSnapshot = cloneTabData();
    state.tabSnapshots['import'] = cloneTabData();
    // 载入新数据只更新 Tab 1；其余 Tab 保持原状，直到用户逐级点击【应用】。
    state.tabUI.import = captureTabUI('import');
    prog(0.60, null, dimTxt);

    // —— 阶段 3：差异基线（首次载入构建 prevRowMap，全表扫描） ——
    await yieldUI();
    prog(0.62, 'load.progStageDiff', dimTxt);
    computeDiff();
    prog(0.68, null, dimTxt);

    // —— 阶段 4：渲染（分页渲染，开销可控） ——
    await yieldUI();
    prog(0.70, 'load.progStageRender', dimTxt);
    renderStats();
    updateEditPanel();       // “清洗与编辑”卡片随数据是否就绪刷新
    renderHeader();
    renderTable();
    els.tableCard.hidden = false;
    els.statsCard.hidden = false;
    els.main.classList.add('loaded');
    prog(0.80, null, dimTxt);

    // —— 阶段 5：编辑器初始化（数据副本 + jspreadsheet） ——
    // 仅更新 Tab 1 的编辑器；不触碰任何下游 Tab 的表格或卡片。
    await yieldUI();
    prog(0.82, 'load.progStageEditor', dimTxt);
    openEditModal();
    // —— Tab 1 可见性兜底：openEditModal 只把 editEmpty 隐藏，但若当前就在 Tab 1
    //   且之前因为「无数据」分支 mainEdit.hidden=true，则编辑器仍不可见；
    //   现象是「打开文件后右侧编辑区还是空白，要切到 Tab 2 再切回才显示」。
    //   这里在 Tab 1 上主动把 mainEdit 显示出来，并强制隐藏 editEmpty 占位。
    if (state.activeTab === 'import') {
        if (els.mainEdit) els.mainEdit.hidden = false;
        if (els.editEmpty) els.editEmpty.hidden = true;
    }
    prog(0.95, null, dimTxt);

    // —— 时间轴状态：标记已载入 / 统计 / 自动识别为已应用 ——
    setCardApplied('load', true);
    setCardApplied('idsel', true);
    setCardApplied('stats', true);
    setCardApplied('autoLen', state.autoLenOn || state.manualLenOn);
    if (els.loadBadge) {
        els.loadBadge.textContent = CP_I18N.t('common.loaded');
        els.loadBadge.classList.remove('badge-idle', 'badge-warn', 'badge-new');
        els.loadBadge.classList.add('badge-ok');
    }
    if (els.loadInfo) {
        const nRow = state.rows.length;
        const nCol = state.header.length;
        els.loadInfo.textContent = srcName
            ? CP_I18N.t('load.loadedWithName', { name: srcName, rows: nRow.toLocaleString('en-US'), cols: nCol })
            : CP_I18N.t('load.loadedAnon', { rows: nRow.toLocaleString('en-US'), cols: nCol });
    }
    prog(1);

    // 数据只属于当前 Tab；分析/绘图层仅在收到其上游的【应用】后更新。
    // —— 刷新侧栏底部按钮可用状态（CSV 已可用，【还原】因已记录 originalSnapshot 而可用）——
    if (typeof refreshBottomActions === 'function') refreshBottomActions();
    const nAdd = state.added.size, nChg = state.changedOf.size;
    if (nAdd || nChg) {
        toast(CP_I18N.t('loader.detectedChangeFmt', { add: nAdd, chg: nChg }), 'ok');
    }
    // 说明：原「已用 X 作行名，并删除 Gene id 列 Y」的载入提示已取消 ——
    //   该信息改由左侧【行名与基因标识列】卡片常驻显示（并可在 Gene ID / Symbol
    //   之间切换），避免用户已经按提示处理过（行名已是 Symbol、id 列已删）
    //   之后仍被反复弹窗告知。
}

/* ---------------- 来源 1：URL 加载 ---------------- */
async function loadFromUrl() {
    const url = els.sourceUrl.value.trim();
    if (!url) throw new Error(CP_I18N.t('loader.needUrl'));
    try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + res.statusText);
        const text = await res.text();
        const absUrl = new URL(url, location.href).href;
        await loadText(text, absUrl);
    } catch (e) {
        toast(CP_I18N.t('loader.urlFailFmt', { msg: e.message }), 'err');
        throw e;
    }
}

/* ---------------- 来源 2：本地文件（分片读取 + 流式解析） ---------------- */
const LOAD_CHUNK_SIZE = 4 * 1024 * 1024;   // 每片 4MB：解码与解析的开销小到页面不卡顿

/* 分片读取 + 流式解析，返回行数组（第 0 行为表头）。
 * · TextDecoder stream 模式：跨片的多字节 UTF-8 字符（中文表头等）不会被截断成乱码；
 * · 分隔符按首个完整行嗅探：含制表符 → TSV（\t），否则 CSV（,）；
 * · 每片处理完回调 onProgress(bytesRead, rowCount) 并 await yieldUI()
 *   让出主线程 → 浏览器重绘、进度条刷新，页面全程保持响应。 */
async function readDelimitedFileRows(file, onProgress) {
    const size = file.size;
    const decoder = new TextDecoder('utf-8');
    let offset = 0;
    let parser = null;
    let carry = '';          // 嗅探阶段暂存「首行尚未读完」的文本
    const rows = [];
    while (offset < size) {
        const end = Math.min(offset + LOAD_CHUNK_SIZE, size);
        const bytes = new Uint8Array(await file.slice(offset, end).arrayBuffer());
        const text = decoder.decode(bytes, { stream: true });
        offset = end;
        if (!parser) {
            const buf = carry + text;
            const nl = buf.indexOf('\n');
            if (nl >= 0 || offset >= size) {
                const firstLine = nl >= 0 ? buf.slice(0, nl) : buf;
                parser = createRowParser(firstLine.indexOf('\t') >= 0 ? '\t' : ',');
                parser.feedChunk(buf, r => rows.push(r));
                carry = '';
            } else {
                carry = buf;   // 首行还没读完 → 继续等下一片
            }
        } else {
            parser.feedChunk(text, r => rows.push(r));
        }
        if (onProgress) onProgress(offset, rows.length);
        await yieldUI();
    }
    if (!parser) {
        // 整个文件不足一个换行（极小文件 / 空文件）
        const buf = carry + decoder.decode();
        parser = createRowParser(buf.indexOf('\t') >= 0 ? '\t' : ',');
        parser.feedChunk(buf, r => rows.push(r));
        parser.finish(r => rows.push(r));
    } else {
        const tail = decoder.decode();   // 冲刷解码器内残存的多字节字符
        if (tail) parser.feedChunk(tail, r => rows.push(r));
        parser.finish(r => rows.push(r));
    }
    return rows;
}

async function loadFromFileObject(file) {
    if (_loadBusy) {
        toast(CP_I18N.t('load.progBusy'), 'err');
        return;
    }
    _loadBusy = true;
    try {
        if (state.activeTab !== 'import') switchTab('import');
        LoadProgress.show(CP_I18N.t('load.progTitleFmt', { name: file.name }));
        // 读取 + 解析：占总进度 0 ~ 55%
        const all = await readDelimitedFileRows(file, (bytes, nRows) => {
            LoadProgress.stage(CP_I18N.t('load.progStageRead'));
            LoadProgress.set(
                0.55 * (file.size ? bytes / file.size : 1),
                fmtBytes(bytes) + ' · ' + CP_I18N.t('load.progDetailRowsFmt', { rows: nRows.toLocaleString('en-US') })
            );
        });
        // 布局 / 快照 / 差异 / 渲染 / 编辑器：占总进度 55% ~ 100%
        await loadRowsAsync(all, file.name, 0.55, 0.45);
    } catch (e) {
        toast(CP_I18N.t('loader.readFileFailFmt', { msg: e.message }), 'err');
        throw e;
    } finally {
        _loadBusy = false;
        LoadProgress.hide();
    }
}

/* ---------------- 语言切换时刷新"已载入/未载入"徽章文案 ---------------- */
function refreshLoadStatus() {
    if (!els.loadBadge) return;
    if (state.rows && state.rows.length) {
        els.loadBadge.textContent = CP_I18N.t('common.loaded');
    } else {
        els.loadBadge.textContent = CP_I18N.t('common.unloaded');
    }
    if (els.loadInfo) {
        els.loadInfo.textContent = state.rows && state.rows.length
            ? els.loadInfo.textContent                     // loadText 已经写过详细信息，仅刷新徽章就行
            : CP_I18N.t('src.notLoaded');
    }
}
