/* =====================================================================
 * CountPal —— bulk RNA-seq 计数矩阵查看器 · 纯原生 JS（拆分后的第 3 份）
 *
 * 本份（countpal-mapping.js）：Ensembl Gene ID → Gene Symbol 行名映射模块。
 * 前提：表第 1 列（行名）绝大多数是 Ensembl Gene ID（ENSG… / ENSMUSG…）。
 *
 * 物种支持：
 *   - 载入数据后按行名前缀自动识别：ENSG… = 人，ENSMUSG… = 小鼠（detectEnsSpecies）。
 *   - 页面下拉框（#speciesSel）可手动指定 / 切回自动；每物种各对应两份映射文件
 *     （见 SPECIES_META[].files），缓存按物种隔离，不会人/鼠串用。
 *
 * 两个映射源都可选，勾选先后决定轮次（先开 = 第 1 轮）：
 *   - mart  →  biomaRt（mapping_biomart*.tsv）
 *   - orgdb →  org.Hs.eg.db / org.Mm.eg.db（mapping_orgdb*.tsv）
 * 映射文件格式：两列 TSV，首行表头：ensembl_gene_id ⇥ symbol。
 * 每轮只处理“当前行名仍是 Ensembl ID”的行；未命中则保留原行名，交给下一轮。
 * 依赖 countpal-core.js 的 state / els / toast，运行时调用 countpal-table.js 的 renderTable。
 * ===================================================================== */
'use strict';

/* 两个映射源：label 显示在面板上（加载状态挂在它的悬浮提示里），desc 是提示正文 */
const MAP_SOURCES = {
    mart: {
        label: 'biomaRt（Mart）',
        desc: 'biomaRt 的 symbol 映射：人 hsapiens_gene_ensembl → hgnc_symbol，小鼠 mmusculus_gene_ensembl → mgi_symbol。',
    },
    orgdb: {
        label: 'org.*.eg.db',
        desc: 'Bioconductor 注释包的 ENSEMBL → SYMBOL 映射：人 org.Hs.eg.db，小鼠 org.Mm.eg.db。',
    },
};

/* 各物种元数据：ID 前缀判定、面板文案、映射文件名。
 * files 里的 mart/orgdb 即该物种分别读取的 TSV（与 R 脚本生成的文件名一一对应）。 */
const SPECIES_META = {
    human: {
        label: '人（Human）', idLabel: 'ENSG…', ds: 'hsapiens_gene_ensembl',
        idRe: /^ENSG\d/i,
        files: { mart: 'maps/mapping_biomart.tsv', orgdb: 'maps/mapping_orgdb.tsv', length: 'maps/genelength.tsv' },
    },
    mouse: {
        label: '小鼠（Mouse）', idLabel: 'ENSMUSG…', ds: 'mmusculus_gene_ensembl',
        idRe: /^ENSMUSG\d/i,
        files: { mart: 'maps/mapping_biomart_mouse.tsv', orgdb: 'maps/mapping_orgdb_mouse.tsv', length: 'maps/genelength_mouse.tsv' },
    },
};

const ENS_RE = /^ENS[A-Z]*G\d+(\.\d+)?$/i;   // 人 ENSG… / 小鼠 ENSMUSG… / 大鼠 ENSRNOG…（ENS 后物种缩写可为 0 个字母；允许带版本号）

function isEnsemblId(v) { return ENS_RE.test(String(v == null ? '' : v).trim()); }

/* 当前生效物种：手动指定优先；否则用自动识别结果（可为 null = 未能识别） */
function currentSpecies() {
    return state.speciesManual && state.speciesManual !== 'auto'
        ? state.speciesManual
        : state.speciesDetected;
}
/* 当前物种某来源的映射文件名；物种未知 → null */
function fileFor(id) {
    const sp = currentSpecies();
    return sp ? SPECIES_META[sp].files[id] : null;
}
/* 映射缓存键：按物种隔离，避免人/鼠文件串用 */
function cacheKey(id) {
    const sp = currentSpecies();
    return sp ? sp + '/' + id : '?' + id;
}
function mapFor(id) {
    return state.mapCache[cacheKey(id)] || null;
}
/* 某个映射源在当前物种下的状态：'nosp' 物种未知 / 'idle' 尚未读取 / 'ok' 已加载 / 'failed' 读取失败 */
function mapStateOf(id) {
    if (!currentSpecies()) return { kind: 'nosp' };
    const key = cacheKey(id);
    if (!(key in state.mapCache)) return { kind: 'idle' };
    const m = state.mapCache[key];
    return m ? { kind: 'ok', size: m.size } : { kind: 'failed' };
}

/* 自动识别物种：抽样前 3000 个行名，只在“形态合法的 Ensembl ID”里按前缀计票；
 * 得票多者占 Ensembl 总数 ≥90% 才采信，否则返回 null（提示手动选择）。 */
function detectEnsSpecies(nameList) {
    const n = Math.min(nameList.length, 3000);
    const cnt = { human: 0, mouse: 0, other: 0 };
    let ens = 0;
    for (let i = 0; i < n; i++) {
        const s = String(nameList[i] == null ? '' : nameList[i]).trim();
        if (!isEnsemblId(s)) continue;
        ens++;
        if (SPECIES_META.human.idRe.test(s)) cnt.human++;
        else if (SPECIES_META.mouse.idRe.test(s)) cnt.mouse++;
        else cnt.other++;
    }
    if (!ens) return null;
    const win = cnt.human >= cnt.mouse ? 'human' : 'mouse';
    const share = Math.max(cnt.human, cnt.mouse) / ens;
    return share >= 0.9 ? win : null;
}

/* 行名是否绝大多数是 Ensembl 形态（≥90%，抽样前 3000 行）——决定模块是否显示 */
function isEnsGeneTable(rows) {
    if (!rows || rows.length < 5) return false;
    const n = Math.min(rows.length, 3000);
    let hit = 0;
    for (let i = 0; i < n; i++) if (isEnsemblId(rows[i][0])) hit++;
    return hit / n >= 0.9;
}

/* 归一化键：去空格、去版本后缀（ENSG…12 → ENSG…）、转大写，用于查表 */
function ensKey(v) {
    return String(v).trim().toUpperCase().replace(/\..*$/, '');
}

/* 解析 TSV 映射文件（跳过首行表头）→ Map(ENS→Symbol) */
function parseMappingTsv(text) {
    const map = new Map();
    const lines = String(text).split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        const p = line.split('\t');
        const ens = p[0] && ensKey(p[0]);
        const sym = p[1] && p[1].trim();
        if (ens && sym && !map.has(ens)) map.set(ens, sym);
    }
    return map;
}

/* 加载并缓存一个映射源（按当前物种取文件）；成功后立即重新套用映射 */
async function ensureMappingSource(id) {
    const key = cacheKey(id);
    if (state.mapCache[key]) {
        // 缓存命中（取消后重新勾选 / 重复勾选）：也必须按当前 mapOrder 重新套用，
        // 否则刚重新加入的轮次不会生效，表格停留在上一轮（只有先前已生效源）的结果。
        applyNameMapping();
        renderTable();
        updateMapCard();
        setCardApplied('map', state.mapOrder.length > 0);
        return state.mapCache[key];
    }
    const file = fileFor(id);
    if (!file) { updateMapCard(); return null; }   // 物种未知 → 无法确定文件名
    const cfg = MAP_SOURCES[id];
    try {
        const res = await fetch(file, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.mapCache[key] = parseMappingTsv(await res.text());
    } catch (e) {
        state.mapCache[key] = null;
        const hint = location.protocol === 'file:'
            ? CP_I18N.t('mapping.fileProtoHint')
            : CP_I18N.t('mapping.filePlaceFmt', { file });
        toast(CP_I18N.t('mapping.loadFailFmt', { label: cfg.label, file: file, msg: e.message || e.name, hint: hint }), 'err');
    }
    applyNameMapping();
    renderTable();
    updateMapCard();
    setCardApplied('map', state.mapOrder.length > 0);
    return state.mapCache[key];
}

/* =====================================================================
 * Append 基因长度列
 * 以未做 Symbol 映射的 ENSG / ENSMUSG 为键；追加列有稳定的 colBase 标记，
 * 切换物种或重新勾选时更新原列，不会反复插入多列。
 * ===================================================================== */
const APPEND_LEN_BASE = '__countpal_append_gene_length__';

function findAppendedLenCol() {
    if (!state.colBase || !state.header) return -1;
    const c = state.colBase.indexOf(APPEND_LEN_BASE);
    return c >= 1 && c < state.header.length ? c : -1;
}

/* 优先使用原始行名；若导入页曾切换行名来源，则使用保存的 Gene ID 候选值。 */
function appendLengthEnsNames() {
    const n = state.rows ? state.rows.length : 0;
    if (!n) return null;
    const candidates = [
        state.nameBase,
        state.nameChoices && state.nameChoices.idVals,
        state.rows.map(r => String(r[0] == null ? '' : r[0])),
    ];
    for (const values of candidates) {
        if (!Array.isArray(values) || values.length !== n) continue;
        if (values.some(isEnsemblId)) return values.map(v => String(v == null ? '' : v));
    }
    return null;
}

function nextAppendLenHeader() {
    let name = 'gene_length';
    let i = 2;
    const used = new Set(state.header.map(h => normName(h)));
    while (used.has(normName(name))) name = 'gene_length_' + i++;
    return name;
}

async function ensureGeneLengthMap(sp) {
    const key = sp + '/length';
    if (state.mapCache[key]) return state.mapCache[key];
    const file = SPECIES_META[sp] && SPECIES_META[sp].files.length;
    if (!file) return null;
    try {
        const res = await fetch(file, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        state.mapCache[key] = parseMappingTsv(await res.text());
    } catch (e) {
        state.mapCache[key] = null;
        const hint = location.protocol === 'file:'
            ? CP_I18N.t('mapping.fileProtoHint')
            : CP_I18N.t('mapping.filePlaceFmt', { file });
        toast(CP_I18N.t('mapping.loadFailFmt', {
            label: CP_I18N.t('len.appendMapLabel'), file,
            msg: e.message || e.name, hint,
        }), 'err');
    }
    return state.mapCache[key];
}

async function appendGeneLengthColumn() {
    if (!state.appendLenOn || !state.rows || !state.rows.length) return;
    const seq = (state._appendLenSeq || 0) + 1;
    state._appendLenSeq = seq;
    const rowsRef = state.rows;
    const nameBaseRef = state.nameBase;
    const ensNames = appendLengthEnsNames();
    if (!ensNames) {
        state.appendLenStats = { error: 'noEns' };
        updateAutoLenInfo();
        return;
    }
    if (state.speciesManual === 'auto') state.speciesDetected = detectEnsSpecies(ensNames);
    const sp = currentSpecies();
    if (!sp) {
        state.appendLenStats = null;
        updateAutoLenInfo();
        updateMapCard();
        return;
    }
    const file = SPECIES_META[sp].files.length;
    state.appendLenStats = { loading: true, species: sp };
    updateAutoLenInfo();
    updateMapCard();
    const map = await ensureGeneLengthMap(sp);
    // 加载期间用户可能已换物种、切换模式或换了数据集
    if (seq !== state._appendLenSeq || !state.appendLenOn || sp !== currentSpecies() ||
        state.rows !== rowsRef || state.nameBase !== nameBaseRef) return;
    if (!map) {
        state.appendLenStats = { error: 'load', file };
        updateAutoLenInfo();
        return;
    }

    if (state.norm && state.norm.base) putBackBase();
    let c = findAppendedLenCol();
    const inserted = c < 0;
    if (inserted) {
        const oldSortCol = state.sort ? state.sort.col : 0;
        c = Math.min(1, state.header.length);
        state.header.splice(c, 0, nextAppendLenHeader());
        if (!Array.isArray(state.colBase) || state.colBase.length !== state.header.length - 1) {
            state.colBase = state.header.filter((_, i) => i !== c);
        }
        state.colBase.splice(c, 0, APPEND_LEN_BASE);
        for (const row of state.rows) row.splice(c, 0, '');
        if (state.sort && oldSortCol >= c) state.sort.col = oldSortCol + 1;
    }

    let matched = 0;
    for (let i = 0; i < state.rows.length; i++) {
        const raw = map.get(ensKey(ensNames[i]));
        const n = Number(raw);
        const valid = raw !== undefined && raw !== '' && Number.isFinite(n) && n >= 0;
        state.rows[i][c] = valid ? String(raw) : '';
        if (valid) matched++;
    }
    state.geneLenKeys = new Set([normName(state.header[c])]);
    syncGeneLenCols();  // 同时刷新 geneLenCols 与 autoLenCols
    state.appendLenStats = {
        matched, total: state.rows.length, species: sp, column: state.header[c],
    };
    if (inserted) {
        state.prevRowMap = null;
        state.added = new Set();
        state.changedOf = new Map();
    }
    afterDataLoad();
    renderStats();
    renderHeader();
    renderTable();
    updateRenameInfo();
    updateMapCard();
    updateNormCard();
    updateAutoLenInfo();
    setCardApplied('autoLen', true);
    toast(CP_I18N.t('len.appendDoneFmt', {
        column: state.header[c], matched: matched.toLocaleString('en-US'),
        total: state.rows.length.toLocaleString('en-US'), species: SPECIES_META[sp].label,
    }), matched ? 'ok' : 'warn');
}

async function onAppendLenToggle(on) {
    if (on) {
        setLenMode('append', { silent: true });
        updateMapCard();
        await appendGeneLengthColumn();
    } else {
        setLenMode('none');
        updateMapCard();
    }
}

/* 已勾选的映射源在当前物种下没有缓存时，逐个拉取（幂等；物种切换 / 新数据源时调用） */
async function refreshActiveSources() {
    const sp = currentSpecies();
    if (!sp) { updateMapCard(); return; }
    for (const id of state.mapOrder) {
        if (!state.mapCache[cacheKey(id)]) await ensureMappingSource(id);
    }
}

/* 按开关顺序计算行名：逐轮只替换“当前仍是 Ensembl ID”的行；
 * 映射后若行名重复（同一 Symbol 来自多个 ENSG），附回原始 ID 以区分。
 * 「保留行名 = Ensembl ID」模式：所有行一律保留原始 ID，不做任何替换
 * （适合没有基因长度列、后续要按 ENSG 导入基因长度的表格）。 */
function computeMappedNames(base) {
    if (state.nameKeep === 'ens') {
        state.mapHits = {};
        return base.slice();
    }
    let names = base.slice();
    const hits = {};                       // 每轮成功命中（替换为 Symbol）的行数
    for (const id of state.mapOrder) {
        const map = mapFor(id);
        if (!map) continue;   // 文件缺失/未加载 → 该轮跳过
        let hit = 0;
        names = names.map(n => {
            if (!isEnsemblId(n)) return n;      // 上一轮已替换 → 本轮不再处理
            const sym = map.get(ensKey(n));
            if (sym) { hit++; return sym; }
            return n;
        });
        hits[id] = hit;
    }
    state.mapHits = hits;                    // 供映射面板的命中胶囊显示各轮替换行数
    const total = new Map();
    for (const n of names) total.set(n, (total.get(n) || 0) + 1);
    return names.map((n, i) =>
        (total.get(n) || 0) < 2 ? n : `${n} (${base[i]})`);
}

/* 把计算结果写回 state.rows 第 1 列，并统计命中/未命中 */
function applyNameMapping() {
    if (!state.nameBase || !state.rows) return;
    const names = computeMappedNames(state.nameBase);
    let mapped = 0, unmapped = 0;
    for (let i = 0; i < names.length; i++) {
        state.rows[i][0] = names[i];
        if (isEnsemblId(state.nameBase[i])) {
            if (isEnsemblId(names[i])) unmapped++;
            else mapped++;
        }
    }
    state.mapStats = { mapped, unmapped };
    // 行名键已变化 → 丢弃旧差异基线，避免误报“全表新增”
    state.prevRowMap = null;
    state.added.clear();
    state.changedOf.clear();
}

/* 开关事件：调整轮次顺序 → 按需加载文件 → 重新映射并重绘 */
async function onMapToggle(id, on) {
    state.mapOn[id] = on;
    if (on) {
        if (!state.mapOrder.includes(id)) state.mapOrder.push(id);
        await ensureMappingSource(id);
    } else {
        state.mapOrder = state.mapOrder.filter(x => x !== id);
        applyNameMapping();
        renderTable();
        updateMapCard();
        setCardApplied('map', state.mapOrder.length > 0);
    }
}

/* 物种下拉框事件：手动指定（或切回自动）→ 重新判定 → 按需加载新物种文件 */
async function onSpeciesChange(value) {
    state.speciesManual = value || els.speciesSel.value;
    if (state.speciesManual === 'auto') {
        const names = state.appendLenOn ? appendLengthEnsNames() : state.nameBase;
        if (names && names.length) state.speciesDetected = detectEnsSpecies(names);
    }
    updateAutoLenInfo();  // 立即同步两个下拉，文件加载期间也不等待
    updateMapCard();
    await refreshActiveSources();
    applyNameMapping();
    renderTable();
    updateMapCard();
    if (state.appendLenOn) await appendGeneLengthColumn();
}

/* 「保留行名」下拉框事件：切换 Gene Symbol / Ensembl ID → 重新计算行名并重绘 */
function onNameKeepChange() {
    state.nameKeep = els.nameKeepSel.value === 'ens' ? 'ens' : 'symbol';
    applyNameMapping();      // ens 模式下会把行名还原成原始 ID；symbol 模式重新映射
    renderTable();
    updateMapCard();
}

/* 模块可见性 + 物种栏 + 勾选框可用状态 + 轮次序号 + 文件状态/结果文本 */
function updateMapCard() {
    const hasData = !!(state.nameBase && state.nameBase.length);
    const show = hasData && state.isEnsGene;
    els.mapCard.hidden = !show;
    setCardDisabled('map', !show);
    if (!show) return;

    const sp = currentSpecies();
    const manual = state.speciesManual !== 'auto';
    // 物种栏：始终可手动切换（模块可见即有数据）
    els.speciesSel.disabled = false;
    els.speciesSel.value = manual ? state.speciesManual : 'auto';
    els.speciesInfo.textContent = sp
        ? (manual
            ? CP_I18N.t('mapping.manualSpFmt', { label: SPECIES_META[sp].label, id: SPECIES_META[sp].idLabel })
            : CP_I18N.t('mapping.autoSpFmt', { label: SPECIES_META[sp].label, id: SPECIES_META[sp].idLabel }))
        : CP_I18N.t('mapping.spUnknown');

    // 保留行名下拉框：模块可见即可用（与物种无关）；同步当前模式与提示
    if (els.nameKeepSel) {
        els.nameKeepSel.disabled = false;
        els.nameKeepSel.value = state.nameKeep === 'ens' ? 'ens' : 'symbol';
        if (els.nameKeepInfo) {
            els.nameKeepInfo.textContent = state.nameKeep === 'ens'
                ? CP_I18N.t('mapping.keepEnsHint')
                : CP_I18N.t('mapping.keepSymbolHint');
        }
    }

    // 物种未知时禁用映射源
    const dis = !sp;
    els.mapMartToggle.disabled = dis;
    els.mapOrgdbToggle.disabled = dis;

    const roundTxt = id => {
        const i = state.mapOrder.indexOf(id);
        return i >= 0 ? CP_I18N.t('map.roundFmt', { i: i + 1 }) : '';
    };
    const hitTxt = id => {
        // 仅当该源已勾选且本轮映射统计过（文件已加载并执行过）时显示命中数；
        // 未勾选或文件缺失（该轮被跳过）→ 留空，避免把“没跑”误显示成“0 命中”。
        if (state.mapOrder.indexOf(id) < 0) return '';
        const h = state.mapHits ? state.mapHits[id] : undefined;
        return h === undefined ? '' : String(h);
    };
    els.martNo.textContent = roundTxt('mart');
    els.orgdbNo.textContent = roundTxt('orgdb');
    els.martHit.textContent = hitTxt('mart');
    els.orgdbHit.textContent = hitTxt('orgdb');

    // 各映射源的状态不再单独占一行，而是挂到该源名称的悬浮提示上（hover 才显示）：
    // 尚未读取 / ✓ 已加载 N 条 / ✗ 读取失败
    for (const id of ['mart', 'orgdb']) {
        const cfg = MAP_SOURCES[id];
        const nameEl = id === 'mart' ? els.martName : els.orgdbName;
        if (!nameEl) continue;
        const f = fileFor(id);
        const st = mapStateOf(id);
        const line = st.kind === 'ok'
            ? CP_I18N.t('mapping.statusOkFmt', { n: st.size.toLocaleString('en-US'), file: f })
            : st.kind === 'failed'
                ? CP_I18N.t('mapping.statusFailFmt', { file: f })
                : st.kind === 'idle'
                    ? CP_I18N.t('mapping.statusIdleFmt', { file: f })
                    : CP_I18N.t('mapping.statusNoSp');
        nameEl.dataset.tt = cfg.desc + '\n\n' + CP_I18N.t('mapping.statusTitleFmt', { line });
    }

    // 原面板下方的「执行顺序 / 已把 X 行 ID 替换为 Symbol / Y 行未命中」两行字
    // 不再显示（占空间、不重要）；同一份信息以 console.log 留底，便于排查。
    if (hasData) {
        if (state.mapOrder.length && sp) {
            const orderTxt = state.mapOrder
                .map((id, i) => `${i + 1}. ${MAP_SOURCES[id].label}`).join(' → ');
            if (state.mapStats) {
                const mapped = state.mapStats.mapped.toLocaleString('en-US');
                const unmapped = state.mapStats.unmapped.toLocaleString('en-US');
                console.log(`[Ensembl → Gene Symbol] 执行顺序：${orderTxt}。已把 ${mapped} 行 ID 替换为 Symbol；${unmapped} 行未命中、仍保持原 ID。`);
            } else {
                console.log(`[Ensembl → Gene Symbol] 执行顺序：${orderTxt}。`);
            }
        } else if (state.mapOrder.length && !sp) {
            console.log('[Ensembl → Gene Symbol] 已勾选映射源，但尚未确定物种，暂不执行替换。');
        }
        // 未勾选 / 无数据 → 一句话都不输出
    }
    els.mapInfoTxt.textContent = '';
}
