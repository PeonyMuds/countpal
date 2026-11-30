/* =====================================================================
 * QuantPal —— 表达量单位互转：数据类型判定 + 任意单位 → 任意单位
 *
 * 1) 上传后自动判定数据类型：文件名提示 + 表内数值特征，两者一致才"确认"；
 *    对不上或看不出来 → 交给用户在下拉里自己选。
 * 2) 换算不再只是 count → 其它：raw counts / CPM / TPM / FPKM 之间按
 *    QP_MATRIX 的数学关系互转（唯独不回 raw counts，见矩阵注释）。
 * 3) 基因长度来源有二：① 表里现成的长度列；② 没有长度列、但行名是
 *    ENSG…/ENSMUSG… → 按 maps/genelength*.tsv 在内存里查（不再往表里追加列）。
 * 4) 物种按行名 / 基因 id 列的 Ensembl 前缀自动判定，判不出交给用户下拉选。
 * 5) 下载文件名：countpal_<时间戳>_quantpal_<数据类型>.csv
 *
 * 依赖共享层（js/interface/*）：state / els / esc / toast / renderHeader /
 * renderTable / currentSpecies / detectEnsSpecies / SPECIES_META。
 * ===================================================================== */
'use strict';

/* ---------------------------------------------------------------------
 * 单位与换算矩阵
 * ------------------------------------------------------------------ */
const QP_UNIT = {
    raw:   { label: 'Raw counts',           short: 'raw' },
    cpm:   { label: 'CPM',                  short: 'cpm' },
    tpm:   { label: 'TPM',                  short: 'tpm' },
    fpkm:  { label: 'FPKM',                 short: 'fpkm' },
    other: { label: 'Other numeric values', short: 'other' },
};

/* QP_MATRIX[src][dst] = { len: true|false } 表示该方向可换算、是否需要基因长度；
 *   矩阵里没有的方向 = 数学上不可逆。
 *
 * 推导（sum = 该样本所有基因之和，Lkb = 基因长度 kb，rpk = count/Lkb）：
 *   raw→cpm   = count/sum*1e6                        不需要长度
 *   raw→tpm   = rpk/sum(rpk)*1e6                     需要长度
 *   raw→fpkm  = count/Lkb/(sum/1e6)                  需要长度
 *   cpm→tpm   = (cpm/Lkb)/sum(cpm/Lkb)*1e6           需要长度（library size 在归一化里约掉）
 *   cpm→fpkm  = cpm/Lkb                               需要长度（library size 约掉）
 *   fpkm→cpm  = fpkm*Lkb                              需要长度
 *   fpkm→tpm  = fpkm/sum(fpkm)*1e6                   不需要长度
 *   tpm→cpm / tpm→fpkm：不可逆 —— TPM 只剩相对量，绝对尺度（library size）
 *                        已经丢失，换不回带绝对量的单位（也无法换回 counts）。
 * ------------------------------------------------------------------ */
const QP_MATRIX = {
    raw:   { cpm: { len: false }, tpm: { len: true },  fpkm: { len: true } },
    cpm:   { tpm: { len: true },  fpkm: { len: true } },
    tpm:   {},
    fpkm:  { cpm: { len: true },  tpm: { len: false } },
    other: { cpm: { len: false }, tpm: { len: true },  fpkm: { len: true } },
};

/* ---------------------------------------------------------------------
 * 小工具
 * ------------------------------------------------------------------ */
const QP_EL = {};
function qpEl() {
    if (QP_EL.ready && QP_EL.src && QP_EL.sp) return QP_EL;
    QP_EL.src  = document.getElementById('qTypeSrc');
    QP_EL.dst  = document.getElementById('qTypeDst');
    QP_EL.sp   = document.getElementById('qSpeciesSel');
    QP_EL.typeWarn = document.getElementById('qTypeWarn');
    QP_EL.spWarn   = document.getElementById('qSpeciesWarn');
    QP_EL.lenWarn  = document.getElementById('qLenWarn');
    QP_EL.dstWarn  = document.getElementById('qDstWarn');
    QP_EL.lenSel   = document.getElementById('lenColSel');
    QP_EL.inf  = document.getElementById('qTypeInfo');
    QP_EL.card = document.getElementById('typeCard');
    QP_EL.ready = !!(QP_EL.src && QP_EL.sp);
    return QP_EL;
}

/* 单元格 → 数值；空 / 不可解析 → NaN */
function numOf(v) {
    const s = String(v == null ? '' : v).trim();
    return s === '' ? NaN : Number(s);
}

/* 参与换算的样本列索引（行名列、基因长度列之外、非负且数值可解析率 ≥95% 的列） */
function collectNormCtx() {
    const h = state.header || [], rows = state.rows || [];
    const lenSet = new Set();
    const lenCand = [];
    for (const c of (state.geneLenCols || [])) { lenSet.add(c); lenCand.push(c); }
    /* 选了 blank 时 autoLenCols 只是「名字像长度」的候选，不该被排除出样本列 */
    if (state.autoLenOn || state.manualLenOn) {
        for (const c of (state.autoLenCols || [])) if (!lenSet.has(c)) { lenSet.add(c); lenCand.push(c); }
    }
    const cols = [];
    for (let c = 1; c < h.length; c++) {
        if (lenSet.has(c)) continue;
        let ok = 0;
        for (const r of rows) {
            const n = numOf(r[c]);
            if (isFinite(n)) {
                if (n < 0) { ok = -1; break; }   /* 计数列应为非负 */
                ok++;
            }
        }
        if (ok >= 1 && rows.length && ok / rows.length >= 0.95) cols.push(c);
    }
    const rest = [];
    for (let c = 1; c < h.length; c++) if (lenCand.indexOf(c) < 0) rest.push(c);
    return { cols, lenCand, colOpts: lenCand.concat(rest) };
}

/* 把换算前的原始数值写回 rows（行数对不上则放弃备份） */
function putBackBase() {
    const b = state.norm.base;
    if (!b) return;
    if (b.length !== state.rows.length) { state.norm.base = null; return; }
    const cols = state.norm.cols;
    for (let i = 0; i < b.length; i++) {
        const r = state.rows[i];
        for (let j = 0; j < cols.length; j++) if (j < b[i].length) r[cols[j]] = b[i][j];
    }
}

/* 换算值 → 文本：保留全精度（不四舍五入） */
function fmtNorm(v) {
    if (!isFinite(v)) return '';
    if (v === 0) return '0';
    return String(v);
}

/* ---------------------------------------------------------------------
 * 基因长度：表内长度列 → 内存查表（maps/genelength*.tsv）
 * ------------------------------------------------------------------ */
const QP_LEN_MAPS = { human: null, mouse: null };   /* species → Map<ENSID, length> */
const QP_LEN_PENDING = {};

/* ENSG…/ENSMUSG… 统一成大写并去掉版本号后缀，作为查表 key */
function qpEnsKey(s) {
    return String(s == null ? '' : s).trim().toUpperCase().replace(/\.\d+$/, '');
}

/* 合法、且能查到内置长度表的基因 ID：人 ENSG… / 小鼠 ENSMUSG…（允许版本号） */
const QP_ENS_RE = /^(ENSG|ENSMUSG)\d+(\.\d+)?$/i;

/* 第 i 行可用来查表的 ID：行名优先；行名是 Gene Symbol 但表内另有 Gene ID 列时用它。
   nameChoices.idVals 是载入时留存的原始值，行数一致才敢按下标取，避免错位。 */
function qpEnsIdAt(i) {
    const rows = state.rows || [];
    const r = rows[i];
    if (!r) return '';
    const main = String(r[0] == null ? '' : r[0]).trim();
    if (QP_ENS_RE.test(main)) return qpEnsKey(main);
    const alt = state.nameChoices && state.nameChoices.idVals;
    if (Array.isArray(alt) && alt.length === rows.length) {
        const s = String(alt[i] == null ? '' : alt[i]).trim();
        if (QP_ENS_RE.test(s)) return qpEnsKey(s);
    }
    return '';
}

/* 当前生效物种：手动指定优先，否则用实时自动判定结果 */
function qpEffectiveSpecies() {
    if (state.speciesManual && state.speciesManual !== 'auto') return state.speciesManual;
    return qpDetectSpecies();
}

/* 表里的长度列（自动识别 / 手动指定都写进 state.geneLenCols）。
   下拉选了 blank（auto / manual 都关）就意味着这张表没有长度列，
   此时连「列名像 Length」的 autoLenCols 也不能再当长度来源。 */
function qpLenCol() {
    if (!state.autoLenOn && !state.manualLenOn) return -1;
    for (const c of (state.geneLenCols || [])) return c;
    for (const c of (state.autoLenCols || [])) return c;
    return -1;
}

/* 载入某物种的基因长度表到内存（两列 TSV：ensembl_gene_id⇥gene_length） */
function qpEnsureLenMap(species) {
    if (!species || !SPECIES_META[species]) return Promise.resolve(null);
    if (QP_LEN_MAPS[species]) return Promise.resolve(QP_LEN_MAPS[species]);
    if (QP_LEN_PENDING[species]) return QP_LEN_PENDING[species];
    const url = SPECIES_META[species].files.length;
    QP_LEN_PENDING[species] = fetch(url)
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(txt => {
            const map = new Map();
            const lines = txt.split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                if (!line) continue;
                const t = line.indexOf('\t');
                if (t < 0) continue;
                const id = qpEnsKey(line.slice(0, t));
                const len = Number(String(line.slice(t + 1)).trim());
                if (id && isFinite(len) && len > 0) map.set(id, len);
            }
            QP_LEN_MAPS[species] = map;
            return map;
        })
        .catch(() => { QP_LEN_MAPS[species] = new Map(); return QP_LEN_MAPS[species]; })
        .then(m => { delete QP_LEN_PENDING[species]; return m; });
    return QP_LEN_PENDING[species];
}

/* 长度取值器：表内有长度列就一律用表内的（即使行名也是 ENSG… 能查内存表），
   没有长度列才按表内的 Ensembl ID 去内存长度表里查；都没有 → null */
function qpLenGetter() {
    const lc = qpLenCol();
    if (lc >= 0 && state.rows && state.rows.length) {
        return { mode: 'col', col: lc, get: i => numOf(state.rows[i][lc]) };
    }
    const sp = qpEffectiveSpecies();
    const map = sp ? QP_LEN_MAPS[sp] : null;
    if (map && map.size) {
        return {
            mode: 'map',
            get: i => {
                const k = qpEnsIdAt(i);
                const v = k ? map.get(k) : undefined;
                return v == null ? NaN : v;
            },
        };
    }
    return null;
}

/* 表内是否存在能拿去查长度表的合法基因 ID（抽样前 500 行，命中即算有） */
function qpHasGeneIds() {
    const n = Math.min((state.rows || []).length, 500);
    for (let i = 0; i < n; i++) if (qpEnsIdAt(i)) return true;
    return false;
}

/* 需要长度的换算是否「有来源」：表内有长度列，或表内有能查表的基因 ID。
   只有两者都没有，长度才真的取不到 —— 这是目标下拉里因长度置灰的唯一情形。
   这里刻意不看长度表是否已经 fetch 完：那是异步的，不能让选项先被置灰；
   等表到位后由 qpEnsureLenMap().then() 重放换算即可。 */
function qpHasLengthSource() {
    return qpLenCol() >= 0 || qpHasGeneIds();
}

/* ---------------------------------------------------------------------
 * 数据类型判定
 * ------------------------------------------------------------------ */
let qpLastDet = { type: '', conf: 'unknown', why: '' };

/* 文件名里能读出来的单位 */
function qpNameHints() {
    let n = String(state.sourceName || '').toLowerCase();
    /* 工具页载入后会自动切到 process tab，那份快照的 sourceName 是空的；
       文件名线索改从 import 快照补回来，别让 counts / cpm / tpm 之类的提示白白丢掉。 */
    if (!n && state.tabSnapshots && state.tabSnapshots.import && state.tabSnapshots.import.local) {
        n = String(state.tabSnapshots.import.local.sourceName || '').toLowerCase();
    }
    const out = [];
    const add = t => { if (out.indexOf(t) < 0) out.push(t); };
    if (/(^|[^a-z])raw([^a-z]|$)/.test(n)) add('raw');
    if (/(^|[^a-z])counts?([^a-z]|$)/.test(n)) add('raw');
    if (/count_?matrix/.test(n)) add('raw');
    if (/(^|[^a-z])cpm([^a-z]|$)/.test(n)) add('cpm');
    if (/(^|[^a-z])tpm([^a-z]|$)/.test(n)) add('tpm');
    if (/(^|[^a-z])fpkm([^a-z]|$)/.test(n)) add('fpkm');
    if (/(^|[^a-z])rpkm([^a-z]|$)/.test(n)) add('fpkm');
    if (/salmon|kallisto/.test(n)) add('tpm');
    if (/rsem|cufflinks?|stringtie/.test(n)) add('fpkm');
    if (/htseq|feature_?counts|deseq/.test(n)) add('raw');
    return out;
}

/* 数值与 1/长度 的皮尔逊相关：TPM 明显负相关（短基因值高），CPM 基本无关 */
function qpLenCorr(ctx) {
    const g = qpLenGetter();
    if (!g) return null;
    const cols = ctx.cols.slice(0, 5);
    let acc = 0, used = 0;
    for (const col of cols) {
        let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
        for (let i = 0; i < state.rows.length; i++) {
            const L = g.get(i);
            const v = numOf(state.rows[i][col]);
            if (!isFinite(L) || L <= 0 || !isFinite(v)) continue;
            const x = 1 / (L / 1000);
            n++; sx += x; sy += v; sxx += x * x; syy += v * v; sxy += x * v;
        }
        if (n < 50) continue;
        const den = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
        if (!den) continue;
        acc += (n * sxy - sx * sy) / den;
        used++;
    }
    return used ? acc / used : null;
}

/* 表内数值特征；返回里带上量化指标，供「用户选错」检测复用，避免重复全表扫描 */
function qpDataHints() {
    const ctx = collectNormCtx();
    let total = 0, intRatio = 0, oneMRatio = 0;
    const pack = (type, alt, note) => ({ type, alt, note, total, intRatio, oneMRatio });
    if (!ctx.cols.length) return pack('', '', '');
    const rows = state.rows, nc = ctx.cols.length;
    let ints = 0;
    const sums = new Array(nc).fill(0);
    for (const r of rows) {
        for (let j = 0; j < nc; j++) {
            const n = numOf(r[ctx.cols[j]]);
            if (!isFinite(n)) continue;
            total++;
            if (Number.isInteger(n)) ints++;
            sums[j] += n;
        }
    }
    if (!total) return pack('', '', '');
    intRatio = ints / total;
    let oneM = 0;
    for (const s of sums) if (s > 0 && Math.abs(s - 1e6) / 1e6 <= 0.02) oneM++;
    oneMRatio = oneM / nc;
    if (intRatio >= 0.98) return pack('raw', '', 'the values are whole numbers');
    if (oneMRatio >= 0.8) {
        /* CPM 与 TPM 每列都 ≈1e6，用长度相关性区分 */
        const corr = qpLenCorr(ctx);
        if (corr !== null && corr < -0.25) return pack('tpm', 'cpm', 'every sample sums to ≈1e6 and the values follow the gene length');
        if (corr !== null && corr > -0.10) return pack('cpm', 'tpm', 'every sample sums to ≈1e6 and the values ignore the gene length');
        return pack('', '', 'every sample sums to ≈1e6 (CPM or TPM)');
    }
    return pack('fpkm', 'other', 'fractional values whose columns do not sum to ≈1e6');
}

/* 文件名 + 数值特征一起判定 */
function qpDetectType() {
    const names = qpNameHints();
    const data = qpDataHints();
    if (names.length && data.type) {
        if (names.indexOf(data.type) >= 0)
            return { type: data.type, conf: 'confirmed', why: 'the file name and the numbers agree' };
        if (data.alt && names.indexOf(data.alt) >= 0)
            return { type: data.alt, conf: 'confirmed', why: 'the file name and the numbers agree' };
        return {
            type: '', conf: 'unknown',
            why: 'the file name says ' + names.map(t => QP_UNIT[t].label).join(' / ') +
                 ' but the numbers look like ' + QP_UNIT[data.type].label,
        };
    }
    if (names.length) return { type: names[0], conf: 'likely', why: 'read from the file name only' };
    if (data.type === 'raw') return { type: 'raw', conf: 'confirmed', why: 'from the numbers: ' + data.note };
    if (data.type) return { type: data.type, conf: 'likely', why: 'from the numbers: ' + data.note };
    return { type: '', conf: 'unknown', why: data.note || 'neither the file name nor the numbers point to a unit' };
}

/* 自动判定 → 写回 state：判得出就是具体单位，判不出一律当作"未指定"（src = ''）。
   共享层载入时会把 norm 重置成 src='raw' 的默认对象、而且不调 afterDataLoad()，
   所以这一次判定由 updateNormCard() 兜底执行，避免把 raw counts 当成默认答案。 */
function qpAutoDetectType() {
    const det = qpDetectType();
    qpLastDet = det;
    if (state.norm) {
        state.norm.src = det.type || '';
        state.norm.det = det.type || '';
        state.norm.man = false;
    }
    return det;
}

/* 当前这份数据的标识，用来避免每次切回卡片都重扫全表 */
function qpDataKey() {
    const h = state.header || [], rows = state.rows || [];
    return [state.sourceName || '', rows.length, h.length, h.join('\u0001'),
            rows[0] ? String(rows[0][0] == null ? '' : rows[0][0]) : ''].join('\u0002');
}

/* 长度表到位后再判一次（CPM / TPM 靠长度相关性区分），并重放换算 */
function qpReDetectAfterLenMap(key) {
    const species = qpEffectiveSpecies();
    if (!species) return;
    qpEnsureLenMap(species).then(() => {
        if (!qpHasData() || !state.norm || state.norm.qpDet !== key || state.norm.man) return;
        const d2 = qpDetectType();
        qpLastDet = d2;
        state.norm.src = d2.type || '';
        state.norm.det = d2.type || '';
        qpSyncUi();
        qpRefreshTargets();
        qpApply(true);
    });
}

/* 载入 / 还原后跑一次自动判定。标记放在 state.norm 上，切 tab 的快照会带着它；
   共享层把 norm 重置成默认值时（src='raw' 且 det 为空）要重新判一次。 */
function qpEnsureDetected() {
    if (!qpHasData() || !state.norm) return;
    const key = qpDataKey();
    const fresh = state.norm.src === 'raw' && !state.norm.det && !state.norm.man && !state.norm.to;
    if (state.norm.qpDet === key && !fresh) return;
    state.norm.qpDet = key;
    if (state.norm.man) return;                 // 用户手动指定过 → 保留
    qpAutoDetectType();
    qpReDetectAfterLenMap(key);
}

/* 物种判定：直接按当前表的行名抽样投票，不依赖 tab 快照是否保留了 speciesDetected
   （它是 tab-local 字段，切 tab / 还原时会被快照覆盖）。
   行名是 Gene Symbol 而原表另有 Gene ID 列时改用它，最后才退回共享层已有的判定。 */
function qpDetectSpecies() {
    const rows = state.rows || [];
    const n = Math.min(rows.length, 3000);
    const names = new Array(n);
    for (let i = 0; i < n; i++) names[i] = String(rows[i][0] == null ? '' : rows[i][0]);
    let sp = detectEnsSpecies(names);
    if (!sp && state.nameChoices && state.nameChoices.idVals && state.nameChoices.idVals.length) {
        sp = detectEnsSpecies(state.nameChoices.idVals);
    }
    return sp || state.speciesDetected || null;
}

/* ---------------------------------------------------------------------
 * 换算
 * ------------------------------------------------------------------ */
/* 当前表里数值的有效单位（换算目标优先） */
function qpEffectiveType() {
    return state.norm.to || state.norm.src || 'raw';
}

/* 目标下拉的可用性：数学上不可逆 / 长度真的取不到 → 置灰 */
function qpRefreshTargets() {
    const E = qpEl();
    if (!E.dst) return;
    const src = state.norm.src;
    const lenOK = qpHasLengthSource();
    /* 上传类型还没选好 → 整个目标下拉禁用（不只是把选项置灰，点都点不开） */
    E.dst.disabled = !src;
    if (!src) state.norm.to = '';
    const opts = E.dst.options;
    for (let i = 0; i < opts.length; i++) {
        const o = opts[i], v = o.value;
        if (!v) { o.disabled = false; continue; }
        if (!src) {
            o.disabled = true;
            continue;
        }
        const rule = (QP_MATRIX[src] || {})[v];
        if (!rule) {
            o.disabled = true;
            continue;
        }
        if (rule.len && !lenOK) {
            o.disabled = true;
            continue;
        }
        o.disabled = false;
    }
    /* 当前目标若已不可用 → 退回"保持原样" */
    if (state.norm.to && E.dst.value !== state.norm.to) {
        const cur = E.dst.querySelector('option[value="' + state.norm.to + '"]');
        if (!cur || cur.disabled) state.norm.to = '';
    }
    if (E.dst.value !== state.norm.to) E.dst.value = state.norm.to;
    qpWarn();
}

/* 执行换算：src → dst；不可换算 / 缺长度 → 保持原样并给出说明 */
function qpApply(silent) {
    const src = state.norm.src;
    const dst = state.norm.to;
    if (state.norm.base) putBackBase();
    state.norm.base = null;
    state.norm.cols = [];
    state.norm.lenCol = -1;
    state.norm.info = '';

    const hasData = !!(state.rows && state.rows.length);
    const ctx = hasData ? collectNormCtx() : { cols: [] };
    if (!hasData || !ctx.cols.length) {
        state.norm.kind = src || 'raw';
        qpRender();
        return false;
    }
    if (!dst || !src) {
        state.norm.kind = src || 'raw';
        qpRender();
        return false;
    }
    const rule = (QP_MATRIX[src] || {})[dst];
    if (!rule) {
        state.norm.kind = src || 'raw';
        state.norm.info = QP_UNIT[src].label + ' → ' + QP_UNIT[dst].label +
            ' cannot be reversed: the absolute scale (library size) is no longer in the data.';
        qpRender();
        return false;
    }
    const lenG = rule.len ? qpLenGetter() : null;
    if (rule.len && !lenG) {
        /* 表内已有合法 gene ID 时，可能只是长度表还在异步加载、或物种尚待指定：
           先静默等待，等 qpEnsureLenMap().then() 重放换算，不误报「拿不到长度」。 */
        const sp = qpEffectiveSpecies();
        const waiting = qpHasGeneIds() && !!((sp && QP_LEN_PENDING[sp]) || !sp);
        state.norm.kind = src || 'raw';
        state.norm.info = waiting ? '' : 'Needs a gene length for ' + QP_UNIT[dst].label +
            ': add a length column to the table, or use Ensembl IDs as row names so the length can be looked up.';
        qpRender();
        return false;
    }

    const cols = ctx.cols, nc = cols.length, rows = state.rows;
    state.norm.base = rows.map(r => cols.map(c => r[c]));   /* 备份原始值 */
    state.norm.cols = cols;
    state.norm.lenCol = (lenG && lenG.mode === 'col') ? lenG.col : -1;
    state.norm.kind = dst;

    const s = (src === 'other') ? 'raw' : src;              /* other 按 raw 计算 */
    const sums = new Array(nc).fill(0);
    for (const r of rows) {
        for (let j = 0; j < nc; j++) {
            const n = numOf(r[cols[j]]);
            if (isFinite(n)) sums[j] += n;
        }
    }
    let badLen = 0;

    if (dst === 'tpm') {
        /* 每千碱基读数 → 按样本归一化到每百万 */
        const rpk = new Array(rows.length);
        const rsum = new Array(nc).fill(0);
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            const len = lenG ? lenG.get(i) : NaN;
            const okL = isFinite(len) && len > 0;
            if (rule.len && !okL) badLen++;
            const arr = new Array(nc);
            for (let j = 0; j < nc; j++) {
                const n = numOf(r[cols[j]]);
                if (!isFinite(n) || (rule.len && !okL)) { arr[j] = NaN; continue; }
                /* raw / cpm：除以长度 kb；fpkm：本身就是每千碱基量，不再除长度 */
                const v = rule.len ? n / (len / 1000) : n;
                arr[j] = v;
                rsum[j] += v;
            }
            rpk[i] = arr;
        }
        for (let i = 0; i < rows.length; i++) {
            for (let j = 0; j < nc; j++) {
                const v = rpk[i][j];
                rows[i][cols[j]] = (isFinite(v) && rsum[j] > 0) ? fmtNorm(v / rsum[j] * 1e6) : '';
            }
        }
    } else if (dst === 'fpkm') {
        /* raw→fpkm：count/Lkb/(sum/1e6)；cpm→fpkm：cpm/Lkb（library size 约掉） */
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            const len = lenG ? lenG.get(i) : NaN;
            const okL = isFinite(len) && len > 0;
            if (!okL) badLen++;
            for (let j = 0; j < nc; j++) {
                const n = numOf(r[cols[j]]);
                if (!isFinite(n) || !okL) { r[cols[j]] = ''; continue; }
                r[cols[j]] = (s === 'raw')
                    ? (sums[j] > 0 ? fmtNorm(n / (len / 1000) / (sums[j] / 1e6)) : '0')
                    : fmtNorm(n / (len / 1000));
            }
        }
    } else if (dst === 'cpm') {
        /* raw→cpm：count/sum*1e6；fpkm→cpm：fpkm*Lkb */
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            const len = lenG ? lenG.get(i) : NaN;
            const okL = isFinite(len) && len > 0;
            if (!okL) badLen++;
            for (let j = 0; j < nc; j++) {
                const n = numOf(r[cols[j]]);
                if (!isFinite(n)) { r[cols[j]] = ''; continue; }
                if (s === 'raw') {
                    r[cols[j]] = sums[j] > 0 ? fmtNorm(n / sums[j] * 1e6) : '0';
                } else {
                    if (!okL) { r[cols[j]] = ''; continue; }
                    r[cols[j]] = fmtNorm(n * (len / 1000));
                }
            }
        }
    }

    const lenSrc = lenG ? (lenG.mode === 'col'
        ? 'the length column “' + String(state.header[lenG.col] || '') + '”'
        : 'the in-memory gene-length map (' + (qpEffectiveSpecies() || '') + ')') : '';
    state.norm.info = 'Converted ' + rows.length.toLocaleString('en-US') + ' rows × ' + nc +
        ' sample column' + (nc > 1 ? 's' : '') + ' to ' + QP_UNIT[dst].label +
        (rule.len ? ' (length from ' + lenSrc + ')' : '') +
        (badLen ? ' · ' + badLen.toLocaleString('en-US') + ' row' + (badLen > 1 ? 's' : '') +
                  ' have no usable length and were left empty' : '');
    qpRender();
    return true;
}

/* ---------------------------------------------------------------------
 * 界面同步
 * ------------------------------------------------------------------ */
/* 基因长度列下拉：一个下拉同时表达 auto / 手动指定 / 不用长度列。
 *   · 检测到长度列 → 默认选中它（标注 auto-detected）
 *   · 检测不到     → 默认留在 blank
 *   · 用户可改选任意列；选 blank 表示这张表没有任何长度列
 * 底层仍复用共享层 setLenMode 的 auto / manual / none 状态机。 */
function qpAutoLenCols() {
    return (state.header && state.rows) ? detectGeneLenCols(state.header, state.rows) : [];
}

function qpCurLenCol() {
    const h = state.header || [];
    if (state.manualLenOn && state.manualLenCol >= 1 && state.manualLenCol < h.length) {
        return state.manualLenCol;
    }
    if (state.autoLenOn) {
        const auto = qpAutoLenCols();
        if (auto.length) return auto[0];
        /* 布局重排后列名可能变过，退回共享层已认定的长度列 */
        const cur = [...(state.geneLenCols || [])].sort((a, b) => a - b);
        if (cur.length && cur[0] >= 1 && cur[0] < h.length) return cur[0];
    }
    return -1;
}

function qpRefreshLenSel() {
    const sel = qpEl().lenSel;
    if (!sel) return;
    /* 共享层 syncGeneLenCols 只收「列名像 length」的列；手动指定的列名字可能
       完全不像长度，补进 geneLenCols，保证换算与卡片提示都认用户选的那一列。 */
    if (state.manualLenOn && state.manualLenCol >= 1 && state.geneLenCols) {
        state.geneLenCols.add(state.manualLenCol);
    }
    const h = state.header || [];
    const auto = qpAutoLenCols();
    const cur = qpCurLenCol();
    const parts = ['<option value=""' + (cur < 1 ? ' selected' : '') +
                   '>— none (no length column) —</option>'];
    for (let c = 1; c < h.length; c++) {
        const name = String(h[c] == null ? '' : h[c]);
        const tag = auto.indexOf(c) >= 0 ? ' · auto-detected' : '';
        parts.push('<option value="' + c + '"' + (c === cur ? ' selected' : '') + '>' +
                   esc(name + ' (col ' + (c + 1) + ')' + tag) + '</option>');
    }
    sel.innerHTML = parts.join('');
    sel.disabled = h.length < 2;
}

function qpOnLenColChange() {
    const sel = qpEl().lenSel;
    if (!sel) return;
    if (sel.value === '') {
        state.manualLenCol = -1;
        setLenMode('none', { silent: true });
    } else {
        state.manualLenCol = Number(sel.value);
        setLenMode('manual', { silent: true });
    }
    qpRefreshLenSel();
    if (typeof updateAutoLenInfo === 'function') updateAutoLenInfo();
    qpRefreshTargets();
    qpWarn();
}

/* ---------------------------------------------------------------------
 * 标记：橙 = 判不出且该字段必需；红 = 用户选的值与数据明显不符。
 * 每个下拉旁只显示一个标记（红优先），说明只放进 data-tt 悬浮提示，
 * 不在卡片里占一行。
 * ------------------------------------------------------------------ */
function qpHasData() {
    return !!(state.rows && state.rows.length);
}

/* 上传数据的类型是换算的起点：判不出且用户也没选才需要提醒 */
function qpNeedType() {
    return qpHasData() && !state.norm.src;
}

/* 物种只在「没有表内长度列、但表内有合法 gene ID 可查长度表」时才真的必需；
   连 gene ID 都没有时选物种也没用，就不打扰用户 */
function qpNeedSpecies() {
    return qpHasData() && !qpEffectiveSpecies() && qpLenCol() < 0 && qpHasGeneIds();
}

/* ---- 用户强行选错：返回委婉的说明，没问题返回 '' ---- */

/* ① Uploaded data：数值特征与用户选的单位不一致 */
function qpTypeError(profile) {
    const src = state.norm.src;
    if (!src || src === 'other' || !profile || !profile.total) return '';
    if (src === 'raw' && profile.intRatio < 0.98) {
        return 'The sample columns contain fractional values, which is unusual for raw counts. ' +
               'You may want to double-check the uploaded data type before converting.';
    }
    if ((src === 'cpm' || src === 'tpm') && profile.oneMRatio < 0.8) {
        return 'The sample columns do not each add up to about 10⁶, which is unusual for ' +
               QP_UNIT[src].label + '. You may want to double-check the uploaded data type.';
    }
    if (src === 'fpkm' && profile.intRatio >= 0.98 && profile.oneMRatio < 0.8) {
        return 'The sample columns contain only whole numbers, which is unusual for ' +
               QP_UNIT.fpkm.label + '. You may want to double-check the uploaded data type.';
    }
    if (profile.type && profile.type !== src) {
        return 'The values in the sample columns look closer to ' + QP_UNIT[profile.type].label +
               ' than to ' + QP_UNIT[src].label +
               '. You may want to double-check the uploaded data type before converting.';
    }
    return '';
}

/* ② Species：手动选的物种与行名里的 Ensembl 前缀不一致 */
function qpSpeciesError() {
    const manual = state.speciesManual;
    if (!manual || manual === 'auto') return '';
    const auto = qpDetectSpecies();
    if (!auto || auto === manual) return '';
    return 'The Ensembl IDs in the row names appear to be from ' + SPECIES_META[auto].label +
           '. You may want to double-check the species, as it decides which gene-length map is used.';
}

/* ③ Length column：手动指定的列内容不像合法的基因长度 */
function qpLenColError() {
    if (!state.manualLenOn || state.manualLenCol < 1) return '';
    const h = state.header || [], c = state.manualLenCol;
    if (c >= h.length) return '';
    const name = String(h[c] == null ? '' : h[c]);
    const rows = state.rows || [];
    const n = Math.min(rows.length, 1000);
    let ok = 0, bad = 0, max = 0;
    for (let i = 0; i < n; i++) {
        const v = numOf(rows[i][c]);
        if (!isFinite(v) || v <= 0) { bad++; continue; }
        ok++;
        if (v > max) max = v;
    }
    if (!n) return '';
    if (ok === 0 || bad / n > 0.2) {
        return 'The column “' + name + '” may not hold gene lengths — many values are empty, ' +
               'non-numeric or zero. You may want to pick a column measured in bp.';
    }
    if (!isLenLikeName(name) && max < 1000) {
        return 'The values in “' + name + '” look small for gene lengths. ' +
               'You may want to double-check that this column is measured in bp.';
    }
    return '';
}

/* ④ Convert to：选了需要长度的目标，但当前长度来源取不到任何有效值 */
function qpDstError() {
    const src = state.norm.src, dst = state.norm.to;
    if (!src || !dst) return '';
    const rule = (QP_MATRIX[src] || {})[dst];
    if (!rule || !rule.len) return '';
    const g = qpLenGetter();
    if (!g) return '';                      // 长度表还在加载 / 物种待定，不算用户选错
    const rows = state.rows || [];
    const n = Math.min(rows.length, 300);
    for (let i = 0; i < n; i++) {
        const v = g.get(i);
        if (isFinite(v) && v > 0) return '';
    }
    return QP_UNIT[dst].label + ' needs gene lengths, but the current length source has no usable values. ' +
           'You may want to double-check the length column or the species.';
}

/* 设置单个标记：kind = 'error' | 'warn' | '' */
function qpSetMark(el, kind, tt) {
    if (!el) return;
    el.hidden = !kind;
    el.classList.toggle('is-error', kind === 'error');
    el.setAttribute('data-tt', kind ? tt : '');
}

/* 同一轮同步里 qpStatus / qpRefreshTargets 会多次调用 qpWarn，
   全表数值特征只扫一次（微任务结束即失效，不会读到过期数据） */
let qpWarnProfile = null;
function qpWarn() {
    const E = qpEl();
    const det = qpLastDet;
    const has = qpHasData();
    let profile = qpWarnProfile;
    if (!profile && has) {
        profile = qpDataHints();
        qpWarnProfile = profile;
        Promise.resolve().then(() => { qpWarnProfile = null; });
    }

    const typeErr  = has ? qpTypeError(profile) : '';
    const typeWarn = qpNeedType()
        ? (det.type
            ? 'The uploaded data type is not specified — please choose one above before converting.'
            : 'Cannot tell the data type (' + (det.why || 'neither the file name nor the numbers point to a unit') +
              ') — please choose it above.')
        : '';
    qpSetMark(E.typeWarn, typeErr ? 'error' : (typeWarn ? 'warn' : ''), typeErr || typeWarn);

    const spErr  = has ? qpSpeciesError() : '';
    const spWarn = qpNeedSpecies() ? 'Species could not be detected — please choose one.' : '';
    qpSetMark(E.spWarn, spErr ? 'error' : (spWarn ? 'warn' : ''), spErr || spWarn);

    const lenErr = has ? qpLenColError() : '';
    const dstErr = has ? qpDstError() : '';
    qpSetMark(E.lenWarn, lenErr ? 'error' : '', lenErr);
    qpSetMark(E.dstWarn, dstErr ? 'error' : '', dstErr);
}

function qpStatus() {
    const E = qpEl();
    if (E.inf) E.inf.textContent = state.norm.info || '';
    /* 【Data type】卡片的三态（active / inactive / hidden）由 js/cards.js 统一管，
       这里不再单独写 dataset.applied，免得和卡片状态打架。 */
    qpWarn();
}

/* 下拉回显：判得出就选进具体单位；判不出留占位（刚点过 Auto-detect 则停在 Auto-detect） */
function qpSyncUi() {
    const E = qpEl();
    if (E.src) {
        if (state.norm.src) E.src.value = state.norm.src;
        /* 未指定时：刚点过 Auto-detect 就让它停在 Auto-detect，否则回到占位项 */
        else if (E.src.value !== 'auto') E.src.value = '';
    }
    if (E.sp) {
        const sp = qpDetectSpecies();
        E.sp.value = (state.speciesManual && state.speciesManual !== 'auto')
            ? state.speciesManual
            : (sp || 'auto');
    }
    qpStatus();
}

/* 重画表格（换算后） */
function qpRender() {
    if (typeof renderHeader === 'function') renderHeader();
    if (typeof renderTable === 'function') renderTable();
    updateNormCard();
    qpStatus();
}

/* 换算卡片（显隐与三态由 js/cards.js 负责，这里只管卡片里的内容）
   共享层在载入 / 切 tab / 还原时只调本函数，不调 afterDataLoad()；
   这里补一次自动判定、下拉回显与目标可用性刷新，判不出的字段才会留在"未指定"。 */
function updateNormCard() {
    qpEnsureDetected();     // 共享层载入后不调 afterDataLoad()，在这里兜底跑一次自动判定
    qpRefreshLenSel();      // 载入 / 切 tab / 还原后重建列名选项并回显自动选中的列
    qpSyncUi();
    qpRefreshTargets();
    const hasData = !!(state.rows && state.rows.length);
    const ctx = hasData ? collectNormCtx() : { cols: [] };
    const show = hasData && ctx.cols.length >= 1;
    /* 状态直接写在卡片里，不再塞进悬浮提示 */
    if (els.normStatusTxt) {
        let line = '';
        if (show) {
            line = 'Now showing: ' + QP_UNIT[qpEffectiveType()].label +
                ' · ' + state.rows.length.toLocaleString('en-US') + ' rows × ' + ctx.cols.length + ' sample columns';
        }
        els.normStatusTxt.textContent = line;
        els.normStatusTxt.hidden = !line;
    }
    if (els.normInfoTxt) {
        let line = '';
        if (show) {
            if (state.norm.src && state.norm.to) {
                const g = qpLenGetter();
                line = 'Conversion: ' + QP_UNIT[state.norm.src].label + ' → ' + QP_UNIT[state.norm.to].label +
                    ' · Gene length: ' + (g ? (g.mode === 'col'
                        ? 'column "' + String(state.header[g.col] || '') + '"'
                        : 'in-memory map (' + (qpEffectiveSpecies() || '') + ')')
                        : 'none available');
            } else {
                line = 'No conversion — the uploaded values are shown as they are.';
            }
        }
        els.normInfoTxt.textContent = line;
        els.normInfoTxt.hidden = !line;
    }
    /* 卡片三态由本工具的 cards.js 判定（显隐 + 高亮），这里统一刷一次 */
    updateQpCards();
}

/* ---------------------------------------------------------------------
 * 共享层回调
 * ------------------------------------------------------------------ */
/* 数据载入 / 布局变化后：重新判定类型与物种，重放换算 */
function afterDataLoad() {
    if (!state.norm) {
        state.norm = { kind: 'raw', src: 'raw', to: '', det: '', man: false, lenCol: -1, cols: [], base: null, info: '' };
    }
    qpRefreshLenSel();      // 长度列下拉：重建选项、回显默认/手动选中的列
    /* 物种：行名 → 基因 id 列；判不出就清空，避免沿用上一个文件的结果 */
    state.speciesDetected = qpDetectSpecies();

    /* 数据类型：换数据 / 改长度列后重新判定；用户手动选过就保留。
       判不出一律留成"未指定"，不沿用共享层默认的 raw counts。 */
    if (!state.norm.man) {
        qpAutoDetectType();
        const key = qpDataKey();
        state.norm.qpDet = key;
        qpReDetectAfterLenMap(key);   // 长度表到位后再判一次（CPM / TPM 的区分需要长度）
    }

    qpSyncUi();
    qpRefreshTargets();
    qpApply(true);
    updateQpCards();   // 卡片三态：有数据了 →【Data type】转激活
}

/* 供共享层调用的换算入口（保留旧接口名） */
function selectNormKind(kind) {
    state.norm.to = (kind === 'raw') ? '' : kind;
    qpRefreshTargets();
    qpApply(false);
}

/* 下载文件名与下载内容钩子已挪到本工具的 js/download.js（见那里的约定） */

/* 旧接口：换算卡片上的下载（现由共享层的 Download CSV 统一处理） */
function downloadNormCsv() {
    return '';
}

/* ---------------------------------------------------------------------
 * 事件
 * ------------------------------------------------------------------ */
function bindTypeCardEvents() {
    const E = qpEl();
    if (E.lenSel) {
        E.lenSel.addEventListener('change', qpOnLenColChange);
        qpRefreshLenSel();
    }
    if (E.src) {
        E.src.addEventListener('change', () => {
            const v = E.src.value;
            if (v === 'auto') {
                /* Auto-detect 是一次动作：重跑判定；判不出就当作"未指定"，下拉停在 Auto-detect */
                qpAutoDetectType();
                const key = qpDataKey();
                state.norm.qpDet = key;
                qpReDetectAfterLenMap(key);
            } else {
                state.norm.src = v;        // 空值 = 明确不指定，也算一次手动操作
                state.norm.man = true;
                state.norm.qpDet = qpDataKey();
            }
            qpSyncUi();
            qpRefreshTargets();
            qpApply(false);
            qpStatus();
        });
    }
    if (E.dst) {
        E.dst.addEventListener('change', () => {
            state.norm.to = E.dst.value;
            qpApply(false);
        });
    }
    if (E.sp) {
        E.sp.addEventListener('change', () => {
            const v = E.sp.value;
            state.speciesManual = (v === 'auto') ? 'auto' : v;
            /* 选回 Auto-detect 时，把判出的 human / mouse 直接回填到下拉 */
            qpSyncUi();
            const species = qpEffectiveSpecies();
            if (species) {
                qpEnsureLenMap(species).then(() => {
                    qpRefreshTargets();
                    qpApply(true);
                    qpStatus();
                });
            }
            qpRefreshTargets();
            qpApply(true);
            qpStatus();
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindTypeCardEvents);
} else {
    bindTypeCardEvents();
}
