/* =====================================================================
 * CountPal —— bulk RNA-seq 计数矩阵查看器 · 纯原生 JS（拆分后的第 4 份）
 *
 * 本份（countpal-normalize.js）：表达量换算 CPM / TPM / FPKM。
 *   只对“样本（计数）列”换算，行名列与基因长度列保持原值：
 *   - 样本列：第 1 列与基因长度列之外、数值可解析率 ≥95% 且非负的列；
 *   - 长度列：TPM / FPKM 需要。下拉列出全部可选列，其中【自动识别基因长度列】判定为长度列的
 *     （geneLenCols 已确认 / autoLenCols 自动识别）排在前面并自动选中，其余列也能手动指定。
 *   换算语义（面板标题的 ? 悬浮提示里有同样说明）：
 *   - 分母（库大小 / 转录本总量）始终用“全部基因行”——含全 0 行与低表达行。
 *     全 0 行 count = 0 不贡献任何分母；低表达非零行也是真实文库读数，
 *     若先剔除会使各样本分母偏小、所有数值系统性偏高，故不建议换算前过滤。
 *   - 换算是在当前快照上就地替换样本列；切换回“原始计数”时从备份恢复。
 *     自动刷新 / 新数据源加载后，换算会按上次选择在新数据上自动重放
 *     （缺长度列 / 样本列时自动退回原始并提示）。
 * 依赖 countpal-core.js 的 state / els / esc / toast，
 * 运行时调用 countpal-table.js 的 renderHeader / renderTable。
 * 对外提供：updateNormCard / afterDataLoad / selectNormKind / downloadNormCsv。
 * ===================================================================== */
'use strict';

const NORM_LABEL = { raw: '原始计数', cpm: 'CPM', tpm: 'TPM', fpkm: 'FPKM' };

/* 单元格 → 数值；空 / 不可解析 → NaN */
function numOf(v) {
    const s = String(v == null ? '' : v).trim();
    return s === '' ? NaN : Number(s);
}

/* 参与换算的样本列索引 + 长度列候选
 *  - lenCand：被判定为长度列的列（geneLenCols 已确认优先、autoLenCols 自动识别随后）
 *  - colOpts：剩余列作为下拉选项（保留字段，给旧逻辑 / 调试用）。 */
function collectNormCtx() {
    const h = state.header, rows = state.rows;
    const lenSet = new Set();
    const lenCand = [];
    for (let c = 1; c < h.length; c++) {
        if (state.geneLenCols.has(c)) { lenSet.add(c); lenCand.push(c); }
        else if (state.autoLenCols.has(c)) { lenSet.add(c); lenCand.push(c); }
    }
    const cols = [];
    for (let c = 1; c < h.length; c++) {
        if (lenSet.has(c)) continue;
        let ok = 0;
        for (const r of rows) {
            const n = numOf(r[c]);
            if (isFinite(n)) {
                if (n < 0) { ok = -1; break; }   // 计数列应为非负
                ok++;
            }
        }
        if (ok >= 1 && ok / rows.length >= 0.95) cols.push(c);
    }
    // 列选项：lenCand 在前 + 其余列在后（旧版 norm 卡片下拉用得到；现在面板无下拉但保留以备 debug）
    const rest = [];
    for (let c = 1; c < h.length; c++) if (lenCand.indexOf(c) < 0) rest.push(c);
    return { cols, lenCand, colOpts: lenCand.concat(rest) };
}

/* 把上次换算前的原始数值写回 rows（安全防护：行数对不上则放弃备份） */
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

/* 换算值 → 文本：保留全精度（不四舍五入）。
 *  - 0 → '0'
 *  - 正常范围：用 String(v)，得到自然 JS 数字字符串（最多 17 位有效数字，IEEE 754 全精度）
 *  - 极小的正值：JavaScript 自动用指数形式，无需额外处理
 * 显示侧的精度由 fmtNum（countpal-core.js）根据 state.norm.kind 控制。 */
function fmtNorm(v) {
    if (!isFinite(v)) return '';
    if (v === 0) return '0';
    return String(v);
}

/* 长度列：直接用【基因长度列】卡片确认的列（auto 或 manual 都已写到 state.geneLenCols），
 *   找不到就返回 -1（TPM/FPKM 触发自动退回 raw + toast）。 */
function resolveLenCol(_ctx) {
    // geneLenCols 里的列会自动满足"规范化名匹配 + 整列非负数字"
    for (const c of state.geneLenCols) return c;
    // 兜底：自动识别候选中的第一个
    for (const c of state.autoLenCols) return c;
    return -1;
}
/* 第 c 列是否被【自动识别基因长度列】判定为长度列（已确认 geneLenCols 或自动识别候选 autoLenCols） */
function isLenCand(c) { return state.geneLenCols.has(c) || state.autoLenCols.has(c); }

/* 核心：把样本列换算为 kind。换算前若存在备份先还原，故本函数始终以“原始 count”为输入。
 * silent=true 用于自动刷新重放（不弹 toast）。失败（缺长度列等）自动退回 raw。 */
function applyNorm(kind, silent) {
    const ctx = collectNormCtx();
    if (!ctx.cols.length) { updateNormCard(); return false; }
    if (state.norm.base) putBackBase();                 // rows 此时恢复为原始 count
    const needLen = kind === 'tpm' || kind === 'fpkm';
    let lenCol = -1;
    if (needLen) lenCol = resolveLenCol(ctx);
    if (needLen && lenCol < 0) {
        state.norm.kind = 'raw';
        state.norm.base = null; state.norm.cols = []; state.norm.lenCol = -1; state.norm.info = '';
        els.normRaw.checked = true;
        updateNormCard();
        if (!silent) toast(CP_I18N.t('norm.needGeneLen'), 'err');
        return false;
    }
    const cols = ctx.cols, nc = cols.length;
    const rows = state.rows;
    // 备份原始数值（此时 rows 即原始），供切回“原始计数”或改指标时还原
    state.norm.base = rows.map(r => cols.map(c => r[c]));
    state.norm.cols = cols;
    state.norm.lenCol = lenCol;
    state.norm.kind = kind;

    // 每样本库大小：全部基因 count 之和（保留全 0 与低表达行，见文件头说明）
    const sums = new Array(nc).fill(0);
    for (const r of rows) {
        for (let j = 0; j < nc; j++) {
            const n = numOf(r[cols[j]]);
            if (isFinite(n)) sums[j] += n;
        }
    }
    let badLen = 0;

    if (kind === 'cpm') {
        for (const r of rows) {
            for (let j = 0; j < nc; j++) {
                const n = numOf(r[cols[j]]);
                r[cols[j]] = isFinite(n) ? (sums[j] > 0 ? fmtNorm(n / sums[j] * 1e6) : '0') : '';
            }
        }
    } else if (kind === 'fpkm') {
        for (const r of rows) {
            const L = numOf(r[lenCol]);
            const okL = isFinite(L) && L > 0;
            if (!okL) badLen++;
            for (let j = 0; j < nc; j++) {
                const n = numOf(r[cols[j]]);
                if (!isFinite(n) || !okL) { r[cols[j]] = ''; continue; }
                r[cols[j]] = sums[j] > 0 ? fmtNorm(n / (L / 1000) / (sums[j] / 1e6)) : '0';
            }
        }
    } else {   // tpm：先算每千碱基读数 rpk，再按样本归一化到每百万
        const rpk = [];
        const rsum = new Array(nc).fill(0);
        for (const r of rows) {
            const L = numOf(r[lenCol]);
            const okL = isFinite(L) && L > 0;
            if (!okL) badLen++;
            const row = new Array(nc);
            for (let j = 0; j < nc; j++) {
                const n = numOf(r[cols[j]]);
                if (!isFinite(n) || !okL) { row[j] = NaN; continue; }
                const v = n / (L / 1000);
                row[j] = v;
                rsum[j] += v;
            }
            rpk.push(row);
        }
        for (let i = 0; i < rows.length; i++) {
            for (let j = 0; j < nc; j++) {
                const v = rpk[i][j];
                rows[i][cols[j]] = (isFinite(v) && rsum[j] > 0) ? fmtNorm(v / rsum[j] * 1e6) : '';
            }
        }
    }

    state.norm.info = badLen
        ? CP_I18N.t('norm.missingLenFmt', {
            n: badLen.toLocaleString('en-US'),
            kind: CP_I18N.t(kind === 'tpm' ? 'norm.tpmLabel' : 'norm.fpkmLabel')
        })
        : CP_I18N.t('norm.okFmt', {
            rows: rows.length.toLocaleString('en-US'),
            cols: nc
        });
    if (!silent) toast(CP_I18N.t('norm.appliedFmt', {
        label: NORM_LABEL[kind],
        cols: nc,
        rows: rows.length,
        missing: badLen ? CP_I18N.t('norm.missingSuffix', { n: badLen }) : ''
    }), 'ok');
    renderHeader();
    renderTable();
    updateNormCard();
    return true;
}

/* radio 切换入口：raw = 恢复原始（从备份还原）；其它 = 换算 */
function selectNormKind(kind) {
    if (kind === 'raw') {
        if (state.norm.base) putBackBase();
        state.norm.base = null;
        state.norm.cols = [];
        state.norm.lenCol = -1;
        state.norm.info = '';
        state.norm.kind = 'raw';
        renderHeader();
        renderTable();
        updateNormCard();
        setCardApplied('norm', false);
        return;
    }
    if (applyNorm(kind, false)) setCardApplied('norm', true);
}

/* loadText 每次重建原始 rows 之后调用：换算选择在新数据上重放；
 * 新表缺样本列 / 长度列 → 自动退回原始。 */
function afterDataLoad() {
    // 防御：极端路径（如旧版本 snapshot 把 state.norm 置 null）下兜底初始化，避免
    //   "Cannot read properties of null (reading 'kind')" 阻断整个文件打开流程
    if (!state.norm) {
        state.norm = { kind: 'raw', lenCol: -1, cols: [], base: null, info: '' };
    }
    const prevKind = state.norm.kind;
    state.norm.base = null;
    state.norm.cols = [];
    state.norm.lenCol = -1;
    state.norm.info = '';
    const ctx = collectNormCtx();
    if (!ctx.cols.length) {
        state.norm.kind = 'raw';
        els.normRaw.checked = true;
        updateNormCard();
        return;
    }
    if (prevKind !== 'raw') {
        const needLen = prevKind === 'tpm' || prevKind === 'fpkm';
        if (needLen && resolveLenCol(ctx) < 0) {
            state.norm.kind = 'raw';
            els.normRaw.checked = true;
            updateNormCard();
            toast(CP_I18N.t('norm.switchedBackToRaw'), 'err');
            return;
        }
        applyNorm(prevKind, true);
        return;
    }
    state.norm.kind = 'raw';
    updateNormCard();
}

/* 面板显隐 / radio 回显 / 长度列下拉 / 状态与说明文本 */
function updateNormCard() {
    const hasData = !!(state.rows && state.rows.length);
    const ctx = hasData ? collectNormCtx() : { cols: [], lenCand: [] };
    const show = hasData && ctx.cols.length >= 1;
    els.normCard.hidden = !show;
    if (!show) return;
    const k = state.norm.kind;
    els.normRaw.checked = k === 'raw';
    els.normCpm.checked = k === 'cpm';
    els.normTpm.checked = k === 'tpm';
    els.normFpkm.checked = k === 'fpkm';
    const needLen = k === 'tpm' || k === 'fpkm';
    // 长度列下拉已挪到【基因长度列】卡片（auto / manual 任一启用即配好），
    //   这里不再维护 normLenSel / normLenRow
    // 状态行（normStatusTxt）与指标说明（normInfoTxt）不再在面板上显示：
    // 状态信息移到 console，公式 / 长度列 / 当前规模都拼到卡片右上角 ? 的 hover 里。
    els.normStatusTxt.innerHTML = '';
    els.normStatusTxt.hidden = true;
    els.normInfoTxt.textContent = '';
    els.normInfoTxt.hidden = true;

    // console.log：当前样本列清单（前 6 个名 + 总数），便于排查
    if (ctx.cols.length) {
        const shown = ctx.cols.slice(0, 6).map(c => esc(state.header[c])).join('、');
        console.log(`[表达量换算] 样本列 ${ctx.cols.length} 个：${shown}${ctx.cols.length > 6 ? ' …' : ''}`);
    }

    // 卡片右上角 ? hover：静态骨架（说明） + 动态状态（行 × 列 / 长度列 / 当前指标公式）
    const qEl = els.normCard ? els.normCard.querySelector('.ph .q') : null;
    if (qEl) {
        const baseTt = CP_I18N.t('norm.cardTtBase');
        const dyn = [];
        if (ctx.cols.length) dyn.push(CP_I18N.t('norm.dynamicCurrent', {
        rows: state.rows.length.toLocaleString('en-US'),
        cols: ctx.cols.length
    }));
        dyn.push(CP_I18N.t('norm.cpmDesc'));
        dyn.push(CP_I18N.t('norm.tpmDesc'));
        dyn.push(CP_I18N.t('norm.fpkmDesc'));
        if (needLen) {
            // 长度列来源是【基因长度列】卡片（auto / manual 已写到 state.geneLenCols）
            const lc = state.geneLenCols.size ? [...state.geneLenCols][0] : -1;
            if (lc >= 0)
                dyn.push(CP_I18N.t('norm.curLenColFmt', { name: esc(state.header[lc]) }) +
                    (isLenCand(lc) ? CP_I18N.t('norm.curLenColOK') : CP_I18N.t('norm.curLenColFail')));
            else dyn.push(CP_I18N.t('norm.curLenColNone'));
        }
        if (k !== 'raw' && state.norm.info) dyn.push(state.norm.info);
        qEl.dataset.tt = baseTt + '\n\n' + dyn.join('\n');
    }
}

/* 把当前（已换算）数据下载为 CSV；列名附 [CPM]/[TPM]/[FPKM] 后缀 */
function downloadNormCsv() {
    const k = state.norm.kind;
    if (k === 'raw' || !state.header.length) return;
    const inCols = new Set(state.norm.cols);
    const q = v => {
        v = String(v == null ? '' : v);
        return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    const lines = [state.header.map((h, c) => q(inCols.has(c) ? `${h} [${k.toUpperCase()}]` : h)).join(',')];
    for (const r of state.rows) lines.push(r.map(q).join(','));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const src = String(state.sourceName || 'countpal');
    const fname = src.split(/[\\/]/).pop() || 'countpal';
    const base = fname.replace(/\.[^.]+$/, '') || fname;
    a.download = `${base}_${k}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 100);
    toast(CP_I18N.t('main.downloadFmt', {
        name: `${base}_${k}.csv`,
        rows: state.rows.length.toLocaleString('en-US'),
        cols: state.header.length
    }), 'ok');
}
