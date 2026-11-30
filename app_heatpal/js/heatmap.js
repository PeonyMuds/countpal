/* ============================================================
 * heatmap.js  ——  HeatPal · 热图绘制
 *
 *  依赖：
 *      - countpal-core.js              state / els / toast / setCardApplied
 *      - countpal-table.js             renderTable / naturalSort
 *      - countpal-analysis-core.js     _normName / _tokenize / _dedupeTokens / isSampleVisible
 *      - js/filterpal/filter.js        updateGoiInfo / rebuildGoiList / rebuildSampleList（可选，缺省跳过）
 *
 *  功能：
 *      - 热图绘制：log 变换 / 行 z-score / 0-1 / 排序 / 行列聚类 / 下载 PNG
 *      - 树状分支：真实层次聚类（average linkage，1-Pearson 距离）
 *      - 行名 ident 引出线：用户指定基因 → 画引出线到热图外侧
 * ============================================================ */
(function () {
    'use strict';

    // 复用 -core.js 的工具
    const { normName: _normName, tokenize: _tokenize, dedupeTokens: _dedupeTokens,
            isSampleVisible } = window.cpAnalysisCore || {};

    // 缓存变量（供缩放重绘使用）
    let cachedMatrix = null;
    let cachedLayout = null;
    let cachedBox = null;            // 最近一次绘制实际使用的内容包围盒（逻辑坐标）
    let cachedNorm = null;           // 最近一次绘制使用的（已排序）归一化数据
    const canvasTransform = { scale: 1, offsetX: 0, offsetY: 0 };
    let hideCanvasTooltip = function () {};

    /* ------------------------------------------------------------
     * 性能预算（低配机保护）
     *   - maxPixels：画布 backing store 的物理像素上限（RGBA 4B/px）
     *   - maxDim：单边最大像素（部分浏览器 16384 硬上限）
     *   - 大行数先压缩逻辑行高，再把预算用于有效像素，避免整张图被摊薄
     * --------------------------------------------------------- */
    const PERF = (() => {
        const mem   = Number(navigator.deviceMemory) || 8;
        const cores = Number(navigator.hardwareConcurrency) || 4;
        const low   = mem <= 4 || cores <= 4;
        return {
            low,
            maxPixels:       low ? 8e6  : 24e6,   // 屏幕画布物理像素上限
            maxDim:          low ? 8192 : 16384,  // 屏幕画布单边上限
            maxExportPixels: low ? 16e6 : 64e6,   // 导出 PNG 物理像素上限
            dprCap:          low ? 1.5 : 2,       // 低配机也保留基本 HiDPI 清晰度
            clusterMaxRows:  low ? 600 : 1200,    // 超过则不聚类（O(n²) 也会卡）
        };
    })();

    /* 缩放高清重绘状态（提前声明，避免 TDZ）：
     *   hiResTimer    —— 防抖计时器
     *   lastPaintScale—— 上次实际采用的 backing-store 倍率（用于脏检查） */
    let hiResTimer = 0, lastPaintScale = 0;

    /** 依据画布逻辑尺寸与目标缩放，计算一个"安全"的物理渲染倍率 */
    function pickRenderScale(W, H, zoom, budget) {
        const b = budget || PERF;
        const dpr = Math.min(window.devicePixelRatio || 1, b.dprCap);
        let s = dpr * (zoom || 1);
        const area = Math.max(1, W * H);
        const fit = Math.min(Math.sqrt(b.maxPixels / area), b.maxDim / Math.max(W, H));
        if (s > fit) s = fit;
        return Math.max(0.05, s);
    }
    /* 重绘调度：requestAnimationFrame 合并，同一帧内多次请求只真正绘制一次 */
    let heatmapRaf = 0;
    function scheduleHeatmapRender() {
        if (heatmapRaf) return;
        heatmapRaf = requestAnimationFrame(() => {
            heatmapRaf = 0;
            drawHeatmap();
        });
    }

    /* ------------------------------------------------------------
     * 列显示名：直接使用 state.header（已经是 Tab2 处理后的列名）
     * --------------------------------------------------------- */
    function displayColName(i) {
        if (!state.header || !state.header.length) return '';
        return state.header[i] || `col ${i}`;
    }

    /* ------------------------------------------------------------
     * 计算热图使用的子矩阵：只保留 GOI 命中的行 + 用户勾选的样本列
     * 返回：{ rowIdx, colIdx, names, headers, values }
     * --------------------------------------------------------- */
    function collectHeatmapMatrix() {
        if (!state.rows.length || state.header.length < 2) return null;

        // 选行：若 goiSet 为 null，则所有行
        let rowIdx = [];
        if (state.goiSet) {
            for (let r = 0; r < state.rows.length; r++) {
                if (state.goiSet.has(_normName(state.rows[r][0]))) rowIdx.push(r);
            }
        } else {
            for (let r = 0; r < state.rows.length; r++) rowIdx.push(r);
        }
        if (!rowIdx.length) return null;

        // 选列：isSampleVisible(i) 为真
        let colIdx = [];
        for (let i = 1; i < state.header.length; i++) {
            if (isSampleVisible(i)) colIdx.push(i);
        }
        if (!colIdx.length) return null;

        // 行名 / 列名 / 数值
        const names = rowIdx.map(r => String(state.rows[r][0] == null ? '' : state.rows[r][0]));
        const headers = colIdx.map(i => displayColName(i));
        const values = rowIdx.map(r => colIdx.map(i => {
            const v = parseFloat(state.rows[r][i]);
            return isFinite(v) ? v : null;
        }));

        return { rowIdx, colIdx, names, headers, values };
    }

    /* ------------------------------------------------------------
     * 排序 / 聚类
     *   优先级（行、列各自独立）：
     *     1. 聚类开启        → 聚类顺序（此时「顺序调整」卡片自动隐藏）
     *     2. 顺序来源=手动   → 用户拖拽出来的顺序
     *     3. 顺序来源=按总和 → 按总表达量排序
     *     4. 顺序来源=原始   → Tab3 传过来的原始顺序（行 = GOI 命中顺序，列 = 从左到右）
     * --------------------------------------------------------- */
    /* 老数据迁移：早期版本只有 sortRows / sortCols 两个勾选框，没有「顺序来源」概念。
     *   行：sortRows ? 'sum' : 'orig'
     *   列：'orig' —— 按需求，不开列聚类时列顺序保持 Tab3 的从左到右顺序；
     *        同时把 sortCols 置 false，避免「勾选框」与「顺序来源」两处设置互相打架。 */
    function migrateOrderModes() {
        const h = state.heatmap;
        if (typeof h.rowOrderMode !== 'string') h.rowOrderMode = h.sortRows ? 'sum' : 'orig';
        if (typeof h.colOrderMode !== 'string') { h.colOrderMode = 'orig'; h.sortCols = false; }
        if (!Array.isArray(h.rowOrder)) h.rowOrder = null;
        if (!Array.isArray(h.colOrder)) h.colOrder = null;
        if (typeof h.rowOrderFp !== 'string') h.rowOrderFp = '';
        if (typeof h.colOrderFp !== 'string') h.colOrderFp = '';
    }
    /** 数据指纹：数据换了就丢弃旧的手动顺序（否则原始下标会错位） */
    function heatmapDataFingerprint() {
        const hd = state.header || [], rw = state.rows || [];
        let s = hd.length + '|' + rw.length;
        for (let i = 0; i < hd.length; i++) s += '|' + hd[i];
        if (rw.length) s += '|' + String(rw[0][0]) + '|' + String(rw[rw.length - 1][0]);
        return s;
    }
    /** 把「原始下标」顺序映射成当前矩阵的局部下标排列（不在列表里的项按原序追加到末尾） */
    function mapManualOrder(manual, srcIdx) {
        const n = srcIdx.length;
        const pos = new Map();
        for (let i = 0; i < n; i++) pos.set(srcIdx[i], i);
        const out = [];
        const used = new Uint8Array(n);
        for (let k = 0; k < manual.length; k++) {
            const li = pos.get(manual[k]);
            if (li === undefined || used[li]) continue;
            used[li] = 1; out.push(li);
        }
        for (let i = 0; i < n; i++) if (!used[i]) out.push(i);
        return out;
    }
    function applySort(mat, normData) {
        if (!mat) return null;
        const R = mat.values.length, C = mat.values[0].length;
        const h = state.heatmap;
        h.rowCluster = null;
        h.colCluster = null;
        // 归一化结果的副本：排序时同步重排，不污染全局缓存
        const nd = (normData && normData.rows)
            ? { rows: normData.rows.slice(), R: normData.R, C: normData.C }
            : null;
        // 聚类缓存键：数据指纹 + 归一化设置（数据没变就不重算聚类）
        const dataKey = (normData && normData.key)
            ? normData.key
            : matrixFingerprint(mat) + '|' + h.norm + '|' + (h.log ? 1 : 0);
        // 行
        if (h.clusterRows && R > 1) {
            if (R > PERF.clusterMaxRows) {
                console.warn(`[countpal] Row count ${R} exceeds the clustering threshold ${PERF.clusterMaxRows}; row clustering skipped (original order kept)`);
            } else {
                const z = nd ? nd.rows : mat.values.map(normalizeRow);
                const cl = cachedRowCluster(z, dataKey);
                applyOrderToMat(mat, cl.order, 'row', nd);
                h.rowCluster = cl;
            }
        } else if (h.rowOrderMode === 'manual' && h.rowOrder && h.rowOrder.length) {
            const order = mapManualOrder(h.rowOrder, mat.rowIdx);
            if (order.length === R) applyOrderToMat(mat, order, 'row', nd);
        } else if (h.rowOrderMode === 'sum' && R > 1) {
            const idx = mat.values
                .map((row, i) => ({ i, s: rowSum(row) }))
                .sort((a, b) => b.s - a.s)
                .map(o => o.i);
            applyOrderToMat(mat, idx, 'row', nd);
        }
        // 列
        if (h.clusterCols && C > 1) {
            if (C > PERF.clusterMaxRows) {
                console.warn(`[countpal] Column count ${C} exceeds the clustering threshold ${PERF.clusterMaxRows}; column clustering skipped (original order kept)`);
            } else {
                const cl = cachedColCluster(mat, dataKey);
                applyOrderToMat(mat, cl.order, 'col', nd);
                h.colCluster = cl;
            }
        } else if (h.colOrderMode === 'manual' && h.colOrder && h.colOrder.length) {
            const order = mapManualOrder(h.colOrder, mat.colIdx);
            if (order.length === C) applyOrderToMat(mat, order, 'col', nd);
        } else if (h.colOrderMode === 'sum' && C > 1) {
            const idx = mat.values[0].map((_, j) => ({ j, s: colSum(mat.values, j) }))
                .sort((a, b) => b.s - a.s)
                .map(o => o.j);
            applyOrderToMat(mat, idx, 'col', nd);
        }
        return nd;
    }
    function applyOrderToMat(mat, order, axis, nd) {
        if (axis === 'row') {
            mat.rowIdx = order.map(i => mat.rowIdx[i]);
            mat.names  = order.map(i => mat.names[i]);
            mat.values = order.map(i => mat.values[i]);
            if (nd && nd.rows) nd.rows = order.map(i => nd.rows[i]);
        } else {
            mat.colIdx  = order.map(j => mat.colIdx[j]);
            mat.headers = order.map(j => mat.headers[j]);
            mat.values  = mat.values.map(row => order.map(j => row[j]));
            if (nd && nd.rows) {
                const C = mat.headers.length;
                for (let i = 0; i < nd.rows.length; i++) {
                    const src = nd.rows[i];
                    const dst = new Float64Array(C);
                    for (let k = 0; k < C; k++) dst[k] = src[order[k]];
                    nd.rows[i] = dst;
                }
            }
        }
    }
    /* ------------------------------------------------------------
     * 行 / 列顺序调整（拖拽调序卡片）
     *   · 卡片只在对应方向的聚类「未开启」时显示；开启聚类后自动隐藏
     *   · 「顺序来源」三选一：原始顺序（Tab3）/ 按总表达量 / 手动拖拽
     *   · 手动顺序存的是「原始下标」（state.rows / state.header 的下标），
     *     数据换了就用指纹丢弃旧顺序，避免下标错位
     * --------------------------------------------------------- */
    const ORDER_MAX_ITEMS = 400;      // 列表最多渲染多少项（超出只提示，避免几千个 DOM 拖死页面）
    const _fullOrder = { row: [], col: [] };   // 完整顺序缓存（含未显示的尾部项）

    /** 当前参与绘制的行/列（原始下标 + 显示名）—— 只算下标，不重建整个数值矩阵 */
    function currentOrderItems(axis) {
        if (!state.rows.length || state.header.length < 2) return { idx: [], names: [] };
        const idx = [];
        if (axis === 'row') {
            if (state.goiSet) {
                for (let r = 0; r < state.rows.length; r++) {
                    if (state.goiSet.has(_normName(state.rows[r][0]))) idx.push(r);
                }
            } else {
                for (let r = 0; r < state.rows.length; r++) idx.push(r);
            }
            return { idx, names: idx.map(r => String(state.rows[r][0] == null ? '' : state.rows[r][0])) };
        }
        for (let i = 1; i < state.header.length; i++) if (isSampleVisible(i)) idx.push(i);
        return { idx, names: idx.map(i => displayColName(i)) };
    }
    /** 「按总表达量」模式下各行/列的总和（Map: 原始下标 → 总和）；m 可传入以复用已算好的矩阵 */
    function computeOrderSums(axis, m) {
        const out = new Map();
        const mm = m || collectHeatmapMatrix();
        if (!mm) return out;
        if (axis === 'row') {
            for (let i = 0; i < mm.rowIdx.length; i++) out.set(mm.rowIdx[i], rowSum(mm.values[i]));
        } else {
            for (let j = 0; j < mm.colIdx.length; j++) out.set(mm.colIdx[j], colSum(mm.values, j));
        }
        return out;
    }
    /** 当前列表对应的原始下标数组（直接读 DOM，保证与用户看到的顺序一致） */
    function listOrderOrigIdx(axis) {
        const listEl = axis === 'row' ? els.hmRowOrderList : els.hmColOrderList;
        if (!listEl) return null;
        const out = [];
        listEl.querySelectorAll('.order-item').forEach(el => {
            const v = Number(el.dataset.orig);
            if (Number.isFinite(v)) out.push(v);
        });
        return out;
    }
    /** 渲染拖拽列表（列表内容 = 当前生效顺序，所见即所得） */
    function renderOrderList(axis, m) {
        const listEl = axis === 'row' ? els.hmRowOrderList : els.hmColOrderList;
        const infoEl = axis === 'row' ? els.hmRowOrderInfo : els.hmColOrderInfo;
        if (!listEl) return;
        const h = state.heatmap;
        const mode  = axis === 'row' ? h.rowOrderMode : h.colOrderMode;
        const manual = axis === 'row' ? h.rowOrder : h.colOrder;
        const items = currentOrderItems(axis);
        let ordered = items.idx.map((origIdx, i) => ({ origIdx, name: items.names[i] }));
        if (mode === 'manual' && Array.isArray(manual) && manual.length) {
            const rank = new Map();
            manual.forEach((v, i) => { if (!rank.has(v)) rank.set(v, i); });
            ordered = ordered.slice().sort((a, b) => {
                const ra = rank.has(a.origIdx) ? rank.get(a.origIdx) : Infinity;
                const rb = rank.has(b.origIdx) ? rank.get(b.origIdx) : Infinity;
                return ra - rb;
            });
        } else if (mode === 'sum') {
            const sums = computeOrderSums(axis, m);
            ordered = ordered.map(o => ({ origIdx: o.origIdx, name: o.name, s: sums.get(o.origIdx) || 0 }))
                             .sort((a, b) => b.s - a.s);
        }
        // 缓存完整顺序（列表可能被截断，拖拽时需要完整序列来拼接未显示的尾部）
        _fullOrder[axis] = ordered.map(o => o.origIdx);
        const frag = document.createDocumentFragment();
        const show = ordered.slice(0, ORDER_MAX_ITEMS);
        show.forEach((it, k) => {
            const div = document.createElement('div');
            div.className = 'order-item';
            div.draggable = true;
            div.dataset.orig = String(it.origIdx);
            div.dataset.pos = String(k);
            const grip = document.createElement('span'); grip.className = 'order-grip'; grip.textContent = '⠿';
            const num  = document.createElement('span'); num.className  = 'order-num';  num.textContent  = String(k + 1);
            const nm   = document.createElement('span'); nm.className   = 'order-name'; nm.textContent   = it.name || '—';
            div.appendChild(grip); div.appendChild(num); div.appendChild(nm);
            frag.appendChild(div);
        });
        listEl.textContent = '';
        listEl.appendChild(frag);
        if (infoEl) {
            infoEl.textContent = ordered.length > show.length
                ? CP_I18N.t('hm.orderListTruncated', { n: show.length, total: ordered.length })
                : CP_I18N.t('hm.orderListCount', { n: ordered.length });
        }
    }
    /** 数据换了 → 丢弃失效的手动顺序 */
    function ensureOrderFingerprint() {
        const h = state.heatmap;
        const fp = heatmapDataFingerprint();
        if (h.rowOrder && h.rowOrderFp !== fp) {
            h.rowOrder = null; h.rowOrderFp = '';
            if (h.rowOrderMode === 'manual') h.rowOrderMode = 'orig';
        }
        if (h.colOrder && h.colOrderFp !== fp) {
            h.colOrder = null; h.colOrderFp = '';
            if (h.colOrderMode === 'manual') h.colOrderMode = 'orig';
        }
    }
    /** 把手动顺序初始化为「当前生效顺序」（第一次切到手动拖拽时调用） */
    function ensureManualOrder(axis) {
        const h = state.heatmap;
        const fp = heatmapDataFingerprint();
        const cur  = axis === 'row' ? h.rowOrder : h.colOrder;
        const curFp = axis === 'row' ? h.rowOrderFp : h.colOrderFp;
        if (Array.isArray(cur) && cur.length && curFp === fp) return true;
        // 用当前生效的「完整」顺序（列表可能被截断，所以取完整缓存而不是 DOM 里的可见部分）
        let orig = (_fullOrder[axis] || []).slice();
        if (!orig.length) {
            const items = currentOrderItems(axis);
            orig = items.idx.slice();
        }
        if (!orig.length) return false;
        if (axis === 'row') { h.rowOrder = orig; h.rowOrderFp = fp; }
        else { h.colOrder = orig; h.colOrderFp = fp; }
        return true;
    }
    /** 拖拽结束：移动一项 → 存成手动顺序 → 重绘
     *  注意：列表可能被截断（>ORDER_MAX_ITEMS），所以要把「未显示的尾部」原样拼回去，
     *  否则手动顺序会丢掉那些看不到的行/列。 */
    function moveOrderItem(axis, from, to) {
        if (from === to || from < 0) return;
        const h = state.heatmap;
        const visible = listOrderOrigIdx(axis);
        if (!visible || from >= visible.length) return;
        const [it] = visible.splice(from, 1);
        visible.splice(Math.max(0, Math.min(visible.length, to)), 0, it);
        const full = _fullOrder[axis] || [];
        const tail = full.slice(visible.length);     // 未显示的尾部，保持原相对顺序
        const arr = visible.concat(tail);
        const fp = heatmapDataFingerprint();
        if (axis === 'row') { h.rowOrder = arr; h.rowOrderFp = fp; h.rowOrderMode = 'manual'; }
        else { h.colOrder = arr; h.colOrderFp = fp; h.colOrderMode = 'manual'; }
        syncOrderModeUI(axis);
        renderOrderList(axis);
        scheduleHeatmapRender();
    }
    /** 顺序来源下拉框 / 「按总表达量」勾选框 / 列表，三者保持同步 */
    function syncOrderModeUI(axis) {
        const h = state.heatmap;
        const sel = axis === 'row' ? els.hmRowOrderMode : els.hmColOrderMode;
        const chk = axis === 'row' ? els.hmSortRows   : els.hmSortCols;
        const mode = axis === 'row' ? h.rowOrderMode : h.colOrderMode;
        if (sel) sel.value = mode;
        if (chk) chk.checked = (mode === 'sum');
    }
    /** 聚类开启 → 对应的调序卡片自动隐藏；取消聚类 → 卡片重新出现 */
    function updateOrderCardVisibility() {
        const h = state.heatmap;
        const rowWas = els.hmRowOrderCard ? els.hmRowOrderCard.hidden : false;
        const colWas = els.hmColOrderCard ? els.hmColOrderCard.hidden : false;
        if (els.hmRowOrderCard) els.hmRowOrderCard.hidden = !!h.clusterRows;
        if (els.hmColOrderCard) els.hmColOrderCard.hidden = !!h.clusterCols;
        // 卡片重新出现时刷新列表内容（隐藏期间数据可能已经变了）
        if (els.hmRowOrderCard && rowWas && !els.hmRowOrderCard.hidden) renderOrderList('row');
        if (els.hmColOrderCard && colWas && !els.hmColOrderCard.hidden) renderOrderList('col');
    }
    /** 拖拽交互（事件委托到列表容器） */
    function bindOrderListDrag(axis) {
        const listEl = axis === 'row' ? els.hmRowOrderList : els.hmColOrderList;
        if (!listEl) return;
        let dragFrom = -1;
        listEl.addEventListener('dragstart', e => {
            const item = e.target.closest ? e.target.closest('.order-item') : null;
            if (!item) return;
            dragFrom = Number(item.dataset.pos);
            item.classList.add('is-dragging');
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move';
                try { e.dataTransfer.setData('text/plain', String(dragFrom)); } catch (_) { /* 忽略 */ }
            }
        });
        listEl.addEventListener('dragend', () => {
            listEl.querySelectorAll('.is-dragging, .is-over').forEach(el => el.classList.remove('is-dragging', 'is-over'));
            dragFrom = -1;
        });
        listEl.addEventListener('dragover', e => {
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
            const item = e.target.closest ? e.target.closest('.order-item') : null;
            listEl.querySelectorAll('.is-over').forEach(el => el.classList.remove('is-over'));
            if (item && Number(item.dataset.pos) !== dragFrom) item.classList.add('is-over');
        });
        listEl.addEventListener('drop', e => {
            e.preventDefault();
            const item = e.target.closest ? e.target.closest('.order-item') : null;
            if (!item || dragFrom < 0) return;
            moveOrderItem(axis, dragFrom, Number(item.dataset.pos));
            dragFrom = -1;
        });
    }

    /* 聚类结果缓存（P2）：数据与归一化设置没变时直接复用，避免每次重绘都重算 */
    const _clusterCache = { rowKey: '', row: null, colKey: '', col: null };
    function cachedRowCluster(rows, key) {
        const ck = key || (_normCache.key + '|row');
        if (_clusterCache.rowKey === ck && _clusterCache.row) return _clusterCache.row;
        const cl = hclust(rows);
        _clusterCache.rowKey = ck; _clusterCache.row = cl;
        return cl;
    }
    function cachedColCluster(mat, key) {
        const ck = key || (_normCache.key + '|col');
        if (_clusterCache.colKey === ck && _clusterCache.col) return _clusterCache.col;
        const R = mat.values.length, C = mat.values[0].length;
        const zByCol = [];
        for (let j = 0; j < C; j++) {
            const col = new Array(R);
            for (let i = 0; i < R; i++) col[i] = mat.values[i][j];
            zByCol.push(normalizeRow(col));
        }
        const cl = hclust(zByCol);
        _clusterCache.colKey = ck; _clusterCache.col = cl;
        return cl;
    }
    function rowSum(arr) { let s = 0; for (const v of arr) if (v != null && isFinite(v)) s += +v; return s; }
    function colSum(values, j) { let s = 0; for (let i = 0; i < values.length; i++) { const v = values[i][j]; if (v != null && isFinite(v)) s += +v; } return s; }

    /* 真实层次聚类（agglomerative, average linkage, 1-Pearson 距离）
     *   - a / b 允许是 Float64Array（NaN = 缺失），缺失对不参与计算 */
    function pearsonDist(a, b) {
        let n = 0, sa = 0, sb = 0, sa2 = 0, sb2 = 0, sab = 0;
        for (let i = 0; i < a.length; i++) {
            const ai = a[i], bi = b[i];
            if (ai == null || !isFinite(ai) || bi == null || !isFinite(bi)) continue;
            const x = +ai, y = +bi;
            n++; sa += x; sb += y; sa2 += x * x; sb2 += y * y; sab += x * y;
        }
        if (n < 2) return 1;
        const ma = sa / n, mb = sb / n;
        const va = sa2 - n * ma * ma, vb = sb2 - n * mb * mb, cov = sab - n * ma * mb;
        if (va <= 0 || vb <= 0) return 1;
        const corr = cov / Math.sqrt(va * vb);
        return Math.max(0, Math.min(2, 1 - corr));
    }
    /* 层次聚类（average linkage，1-Pearson 距离）
     *   性能：旧实现是 O(n³) 暴力合并（每步遍历所有簇对 + 遍历成员集合），
     *   500 行就要十几秒、1000 行直接卡死。这里改为 NN-chain（最近邻链）：
     *     - 距离矩阵一次算好：O(n²·k)
     *     - 合并距离用 Lance-Williams 公式递推，不再遍历成员集合
     *     - 合并过程整体 O(n²)
     *   输出结构（order / merge / height）与旧实现语义一致，树形绘制无需改动。 */
    function hclust(items) {
        const n = items.length;
        if (n <= 1) return { order: [...Array(n).keys()], merge: [], height: [] };
        if (n === 2) {
            const d = pearsonDist(items[0], items[1]);
            return { order: [0, 1], merge: [[0, 1]], height: [d] };
        }
        const total = n * 2, STRIDE = total;
        // 距离矩阵（对称存储；内部节点占 n..2n-1）
        const D = new Float64Array(total * STRIDE);
        for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) {
                const d = pearsonDist(items[i], items[j]);
                D[i * STRIDE + j] = d; D[j * STRIDE + i] = d;
            }
        }
        // 簇大小（average linkage 的 Lance-Williams 递推要用）
        const size = new Float64Array(total);
        for (let i = 0; i < n; i++) size[i] = 1;
        // 活动簇集合：数组 + 位置映射，删除 O(1)
        const act = new Int32Array(total);
        const pos = new Int32Array(total).fill(-1);
        let actLen = n;
        for (let i = 0; i < n; i++) { act[i] = i; pos[i] = i; }
        function removeActive(id) {
            const p = pos[id];
            const last = act[--actLen];
            act[p] = last; pos[last] = p; pos[id] = -1;
        }
        function nearest(id) {
            let best = -1, bd = Infinity;
            for (let k = 0; k < actLen; k++) {
                const o = act[k];
                if (o === id) continue;
                const d = D[id * STRIDE + o];
                if (d < bd) { bd = d; best = o; }
            }
            return best;
        }
        const merge = [], height = [];
        let next = n;
        function mergePair(a, b) {
            const na = size[a], nb = size[b];
            const nid = next++;
            size[nid] = na + nb;
            height.push(D[a * STRIDE + b]);
            merge.push([a, b]);
            // Lance-Williams（average linkage）：d(i∪j,k) = (ni·d(i,k) + nj·d(j,k)) / (ni+nj)
            for (let k = 0; k < actLen; k++) {
                const o = act[k];
                if (o === a || o === b) continue;
                const d = (na * D[a * STRIDE + o] + nb * D[b * STRIDE + o]) / (na + nb);
                D[nid * STRIDE + o] = d; D[o * STRIDE + nid] = d;
            }
            removeActive(a); removeActive(b);
            act[actLen] = nid; pos[nid] = actLen; actLen++;
            return nid;
        }
        // NN-chain 主循环：互为最近邻的两个簇直接合并
        const chain = [];
        while (actLen > 1) {
            if (chain.length > n + 2) {           // 兜底：避免极端情况死循环
                const b = chain.pop(), a = chain.pop();
                chain.push(mergePair(a, b));
                continue;
            }
            let c;
            if (chain.length === 0) { c = act[0]; chain.push(c); }
            else c = chain[chain.length - 1];
            const nn = nearest(c);
            if (nn === -1) break;
            if (chain.length >= 2 && nn === chain[chain.length - 2]) {
                const b = chain.pop();
                const a = chain.pop();
                chain.push(mergePair(a, b));
            } else {
                chain.push(nn);
            }
        }
        // DFS 提取叶序（迭代版，避免深递归爆栈）
        const order = [];
        const stack = [next - 1];
        while (stack.length) {
            const idx = stack.pop();
            if (idx < n) { order.push(idx); continue; }
            const mm = merge[idx - n];
            stack.push(mm[1]); stack.push(mm[0]);
        }
        return { order, merge, height };
    }

    console.log('[heatpal] Step 2: sorting / clustering algorithms loaded');

    /* ------------------------------------------------------------
     * 颜色映射：蓝-白-红（z-score 风格），按行归一化后映射
     * --------------------------------------------------------- */
    function transform(v) {
        if (v == null || !isFinite(v)) return null;
        if (state.heatmap.log) return Math.log2(Math.max(v, 0) + 1);
        return v;
    }
    function normalizeRow(rowVals) {
        const norm = state.heatmap.norm;
        // 注意：不能用 Math.min(...vs) / Math.max(...vs) —— 列数很大时会栈溢出
        let n = 0, vmin = Infinity, vmax = -Infinity;
        const t = new Array(rowVals.length);
        for (let i = 0; i < rowVals.length; i++) {
            const raw = rowVals[i];
            const tv = transform(raw);
            t[i] = tv;
            if (tv != null && isFinite(tv)) {
                n++;
                if (tv < vmin) vmin = tv;
                if (tv > vmax) vmax = tv;
            }
        }
        if (!n) return rowVals.map(() => null);
        if (vmax === vmin) vmax = vmin + 1;
        if (norm === 'z') {
            let sum = 0;
            for (let i = 0; i < t.length; i++) { const v = t[i]; if (v != null && isFinite(v)) sum += v; }
            const m = sum / n;
            let acc = 0;
            for (let i = 0; i < t.length; i++) { const v = t[i]; if (v != null && isFinite(v)) acc += (v - m) * (v - m); }
            const sd = Math.sqrt(acc / Math.max(n - 1, 1)) || 1;
            const out = new Array(t.length);
            for (let i = 0; i < t.length; i++) {
                const v = t[i];
                out[i] = (v == null || !isFinite(v)) ? null : (v - m) / sd;
            }
            return out;
        } else if (norm === '01') {
            const denom = vmax - vmin;
            const out = new Array(t.length);
            for (let i = 0; i < t.length; i++) {
                const v = t[i];
                out[i] = (v == null || !isFinite(v)) ? null : (v - vmin) / denom;
            }
            return out;
        } else {
            return t;
        }
    }

    /* ------------------------------------------------------------
     * 归一化矩阵缓存（P1-3）
     *   normalizeRow 过去每次绘制都要重算两遍（applySort 一次、paintCells 一次），
     *   且每次都新建大量临时数组。现在按「数据指纹 + norm/log 设置」缓存成
     *   行主序的 Float64Array（NaN = 缺失），排序时同步重排（行重排只换引用）。
     * --------------------------------------------------------- */
    const _normCache = { key: '', rows: null, R: 0, C: 0 };
    /** O(R*C) 滚动哈希（无字符串分配），用于判断数据是否变化 */
    function matrixFingerprint(m, norm, log) {
        const R = m.values.length, C = m.values[0].length;
        let h = 2166136261 >>> 0;
        for (let i = 0; i < R; i++) {
            const row = m.values[i];
            h = (h ^ (row.length + 0x9e3779b9)) >>> 0;
            for (let j = 0; j < C; j++) {
                const v = row[j];
                const q = (v == null || !isFinite(v)) ? 0x7fffffff : (Math.round(v * 1000) | 0);
                h = (h ^ (q & 0xffffffff)) >>> 0;
                h = Math.imul(h, 16777619) >>> 0;
            }
        }
        return h + ':' + R + 'x' + C + ':' + norm + ':' + (log ? 1 : 0);
    }
    function getNormData(m) {
        const norm = state.heatmap.norm;
        const log = !!state.heatmap.log;
        const key = matrixFingerprint(m, norm, log);
        if (_normCache.key === key && _normCache.rows) return _normCache;
        const R = m.values.length, C = m.values[0].length;
        const rows = new Array(R);
        for (let i = 0; i < R; i++) {
            const normRow = normalizeRow(m.values[i]);
            const arr = new Float64Array(C);
            for (let j = 0; j < C; j++) {
                const v = normRow[j];
                arr[j] = (v == null) ? NaN : v;
            }
            rows[i] = arr;
        }
        _normCache.key = key; _normCache.rows = rows; _normCache.R = R; _normCache.C = C;
        return _normCache;
    }
    function hexToRgb(hex) {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
        if (!m) return [0, 0, 0];
        const n = parseInt(m[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function colorRamp(v) {
        const t = Math.max(-1, Math.min(1, v));
        const [lr, lg, lb] = hexToRgb(state.heatmap.gradLow);
        const [mr, mg, mb] = hexToRgb(state.heatmap.gradMid);
        const [hr, hg, hb] = hexToRgb(state.heatmap.gradHigh);
        let r, g, b;
        if (t >= 0) {
            r = Math.round(mr + (hr - mr) * t);
            g = Math.round(mg + (hg - mg) * t);
            b = Math.round(mb + (hb - mb) * t);
        } else {
            const k = 1 + t;
            r = Math.round(lr + (mr - lr) * k);
            g = Math.round(lg + (mg - lg) * k);
            b = Math.round(lb + (mb - lb) * k);
        }
        return `rgb(${r},${g},${b})`;
    }

    /* 颜色 LUT：把 -1..1 映射到 256 级 RGB。
     *   绘制热图主体时每格都要上色，若每格都做 hexToRgb 正则 + 字符串拼接，
     *   在大矩阵上是纯浪费；这里在色卡变化时预生成 256 级 RGB，绘制时只做数组索引。 */
    let _lut = null, _lutKey = '';
    function getColorLUT() {
        const h = state.heatmap;
        const key = h.gradLow + '|' + h.gradMid + '|' + h.gradHigh;
        if (_lut && _lutKey === key) return _lut;
        const [lr, lg, lb] = hexToRgb(h.gradLow);
        const [mr, mg, mb] = hexToRgb(h.gradMid);
        const [hr, hg, hb] = hexToRgb(h.gradHigh);
        const lut = new Uint8Array(256 * 3);
        for (let i = 0; i < 256; i++) {
            const t = (i / 255) * 2 - 1;          // -1 .. 1
            let r, g, b;
            if (t >= 0) {
                r = Math.round(mr + (hr - mr) * t);
                g = Math.round(mg + (hg - mg) * t);
                b = Math.round(mb + (hb - mb) * t);
            } else {
                const k = 1 + t;
                r = Math.round(lr + (mr - lr) * k);
                g = Math.round(lg + (mg - lg) * k);
                b = Math.round(lb + (mb - lb) * k);
            }
            lut[i * 3] = r; lut[i * 3 + 1] = g; lut[i * 3 + 2] = b;
        }
        _lut = lut; _lutKey = key;
        return lut;
    }
    /** -1..1 → LUT 索引（0..255） */
    function lutIndex(v) {
        let t = (v + 1) * 127.5;
        if (!(t >= 0)) t = 0; else if (t > 255) t = 255;
        return t | 0;
    }
    console.log('[heatpal] Step 3: color mapping / normalization loaded');

    /* ------------------------------------------------------------
     * 热图布局计算（可变形主体 grid + 边缘元素）
     *
     * 每侧（left/right/top/bottom）按"由内向外"组装一个 layers 列表：
     *   rowCluster / colCluster（聚类 ident line，紧贴主体）→
     *   rowLabels / colLabels（行/列名）→
     *   rowIdentLines（ident 引出线）→
     *   gradient（最外层）
     * 每个 layer 含：baseEdge（紧贴主体边缘）、dir（向外方向）、size（厚度）、
     *   crossStart/crossLen（垂直于主方向的范围，对齐主体边距）、side、type，
     * 以及类型相关附加字段。绘制时按由内向外顺序逐层渲染，避免元素互相遮挡。
     * --------------------------------------------------------- */
    function computeHeatmapLayout(m) {
        const h = state.heatmap;
        const R = m.values.length, C = m.values[0].length;
        const cellW = clampNum(h.cellW, 6, 60, 18);
        const requestedCellH = clampNum(h.cellH, 1, 60, 18);
        // 大矩阵优先保住有效分辨率：301+ 行最多 2px，1201+ 行最多 1px。
        // 同一布局也用于离屏导出，高 DPI 只增加物理像素，不改变基因行比例。
        const compactCellH = R > 1200 ? 1 : (R > 300 ? 2 : requestedCellH);
        const cellH = Math.min(requestedCellH, compactCellH);
        const gridW = cellW * C;
        const gridH = cellH * R;

        // 注意：这里不能用 Math.max(...arr) —— 行/列数很大时会栈溢出（RangeError）
        let maxNameLen = 1;
        for (let i = 0; i < m.names.length; i++) {
            const len = String(m.names[i] || '').length;
            if (len > maxNameLen) maxNameLen = len;
        }
        const rowLabelAllW = Math.min(240, 10 + maxNameLen * 7.2);
        const rowIdentExtW = 120;       // ident 引出线区域宽度（含标签）
        let maxHeaderLen = 1;
        if (h.colLabelsOn) {
            for (let j = 0; j < m.headers.length; j++) {
                const len = String(m.headers[j] || '').length;
                if (len > maxHeaderLen) maxHeaderLen = len;
            }
        }
        const colLabelH = h.colLabelsOn ? Math.max(28, 8 + Math.ceil(maxHeaderLen * 0.6)) : 0;

        // Gradient：0 = 默认 / 自动（不是被 clamp 到最小值）
        const gradOn = h.gradPos && h.gradPos !== 'none';
        let gradW = 0, gradH = 0;
        if (gradOn) {
            const gwRaw = parseFloat(h.gradW);
            gradW = isFinite(gwRaw) && gwRaw > 0 ? Math.max(6, Math.min(60, gwRaw)) : 12;  // 0 = 默认 12
            const ghRaw = parseFloat(h.gradH);
            gradH = isFinite(ghRaw) && ghRaw > 0 ? Math.max(20, Math.min(300, ghRaw)) : 0;  // 0 = 自动 = 矩阵对应维度
        }
        const gradLabelGap = gradOn ? 22 : 0;

        // 行 / 列 聚类 ident line：独立开关 + 独立尺寸 + 独立线宽
        const rowClusterOn = h.clusterRows && !!h.rowClusterIdentOn;
        const rowClusterSide = h.rowClusterIdentPos === 'right' ? 'right' : 'left';
        const rowClusterSize = clampNum(h.rowClusterIdentW, 20, 200, 40);
        const rowClusterThick = clampNum(h.rowClusterIdentThick, 0.5, 6, 1);

        const colClusterOn = h.clusterCols && !!h.colClusterIdentOn;
        const colClusterSide = h.colClusterIdentPos === 'bottom' ? 'bottom' : 'top';
        const colClusterSize = clampNum(h.colClusterIdentH, 20, 200, 40);
        const colClusterThick = clampNum(h.colClusterIdentThick, 0.5, 6, 1);

        // 行名 / 列名 / ident 引出线 位置。紧凑行高无法容纳逐行文字，
        // 自动省略 all 标签；ident 模式仍可用引出线标出指定基因。
        const rowLabelsMode = h.rowLabelsMode === 'all' && R > 300 ? 'none' : h.rowLabelsMode;
        const rowLabelsSide = h.rowLabelsSide === 'right' ? 'right' : 'left';
        const colLabelsPos  = h.colLabelsPos  === 'bottom' ? 'bottom' : 'top';

        // 各侧"由内向外"的 layer 列表（仅记录类型与厚度，具体坐标由 calcLayerRects 计算）
        const layerGap = 6;  // 同侧相邻 layer 之间的最小间距
        const leftLayers = [], rightLayers = [], topLayers = [], bottomLayers = [];

        // 「把 ident line 放在行/列名外侧」的可见性条件：
        //   聚类启用 + ident line 显示 + 行/列名显示 + 同一侧
        //   （不满足时强制按"紧贴主体"，即使 outsideLabels=true 也无效）
        const rowClusterOutside = !!(
            h.rowClusterOutsideLabels &&
            rowClusterOn &&
            h.rowLabelsMode === 'all' &&
            rowClusterSide === rowLabelsSide
        );
        const colClusterOutside = !!(
            h.colClusterOutsideLabels &&
            colClusterOn &&
            h.colLabelsOn &&
            colClusterSide === colLabelsPos
        );

        // 1) 行名（all 模式） / ident 引出线（ident 模式）：二选一占据该侧
        //   - ident 模式与 outside 互斥（ident 模式本就没有完整行名，outside 也就没有"行名外侧"可言）
        if (rowLabelsMode === 'all') {
            (rowLabelsSide === 'left' ? leftLayers : rightLayers)
                .push({ type: 'rowLabels', size: rowLabelAllW });
        } else if (rowLabelsMode === 'ident') {
            (rowLabelsSide === 'left' ? leftLayers : rightLayers)
                .push({ type: 'rowIdentLines', size: rowIdentExtW });
        }
        // 2) 列名
        if (h.colLabelsOn) {
            (colLabelsPos === 'top' ? topLayers : bottomLayers)
                .push({ type: 'colLabels', size: colLabelH });
        }
        // 3) 行聚类 ident line
        //   - 默认（rowClusterOutside=false）：紧贴主体（push 到对应侧列表最前）
        //   - 勾选 outside（且合法）：行名已先 push，再 push 此 layer 即可落在行名外侧
        if (rowClusterOn) {
            const sideList = rowClusterSide === 'left' ? leftLayers : rightLayers;
            const layer = { type: 'rowCluster', size: rowClusterSize, thick: rowClusterThick };
            if (rowClusterOutside) sideList.push(layer);
            else sideList.unshift(layer);
        }
        // 4) 列聚类 ident line（逻辑同上）
        if (colClusterOn) {
            const sideList = colClusterSide === 'top' ? topLayers : bottomLayers;
            const layer = { type: 'colCluster', size: colClusterSize, thick: colClusterThick };
            if (colClusterOutside) sideList.push(layer);
            else sideList.unshift(layer);
        }
        // 5) Gradient（最外层）
        //   gradient 与主体（grid）之间留 8px 间距（前面有别的 layer 时仍按 layerGap=6 隔开），
        //   避免色条直接贴着热图主体
        const gradBaseGap = 8;
        if (gradOn) {
            const sideKey = { left: leftLayers, right: rightLayers, top: topLayers, bottom: bottomLayers }[h.gradPos];
            if (sideKey) sideKey.push({ type: 'gradient', size: gradW + gradLabelGap, baseGap: gradBaseGap });
        }

        // 各侧总占用
        const sideTotal = (layers) => {
            let total = 0;
            for (let i = 0; i < layers.length; i++) {
                total += layers[i].size;
                if (i < layers.length - 1) total += layerGap;
            }
            return total;
        };
        const leftTotal = sideTotal(leftLayers);
        const rightTotal = sideTotal(rightLayers);
        const topTotal = sideTotal(topLayers);
        const bottomTotal = sideTotal(bottomLayers);

        let padL = 8, padR = 8, padT = 8, padB = 8;
        padL += leftTotal;
        padR += rightTotal;
        padT += topTotal;
        padB += bottomTotal;

        // 小留白（不再需要为像素级裁剪预留 100px buffer —— 裁剪已改为解析式包围盒）
        const bufferSize = 8;
        padL += bufferSize;
        padR += bufferSize;
        padT += bufferSize;
        padB += bufferSize;

        const gridX = padL;
        const gridY = padT;
        const totalW = padL + gridW + padR + 4;
        const totalH = padT + gridH + padB + 4;

        // 为每个 layer 计算精确的 baseEdge / dir / crossStart / crossLen，供 paint 使用
        // baseEdge 是 layer 在"主方向"上紧贴主体那一侧的坐标；dir 是向主体外生长的方向
        // crossStart / crossLen 是 layer 在"垂直于主方向"上的范围（与主体对齐）
        function calcLayerRects(sideName, layers) {
            const isVertical = sideName === 'left' || sideName === 'right';
            const mainEdge = isVertical
                ? (sideName === 'left' ? gridX : gridX + gridW)
                : (sideName === 'top'  ? gridY : gridY + gridH);
            const dir = (sideName === 'left' || sideName === 'top') ? -1 : 1;
            const crossStart = isVertical ? gridY : gridX;
            const crossLen   = isVertical ? gridH : gridW;
            let cursor = mainEdge;
            return layers.map(layer => {
                const innerEdge = cursor;                        // 紧贴主体那一侧的边缘
                const outerEdge = cursor + dir * layer.size;     // 远离主体那一侧的边缘
                cursor = outerEdge + dir * layerGap;            // 推进到下一层起点
                return {
                    ...layer,
                    side: sideName,
                    baseEdge: innerEdge,
                    dir,
                    innerEdge,
                    outerEdge,
                    crossStart,
                    crossLen,
                };
            });
        }

        const rectsLeft   = calcLayerRects('left',   leftLayers);
        const rectsRight  = calcLayerRects('right',  rightLayers);
        const rectsTop    = calcLayerRects('top',    topLayers);
        const rectsBottom = calcLayerRects('bottom', bottomLayers);
        const rowLabelRect = rectsLeft.concat(rectsRight).find(l => l.type === 'rowLabels') || null;
        const identRect    = rectsLeft.concat(rectsRight).find(l => l.type === 'rowIdentLines') || null;
        const colLabelRect = rectsTop.concat(rectsBottom).find(l => l.type === 'colLabels') || null;

        /* —— 内容包围盒（几何部分，完全解析式）——
         *   过去这里靠 getImageData 逐像素扫描来"裁掉空白"，代价是：
         *     ① 一次性申请整幅 ImageData（大矩阵直接 Out of memory）
         *     ② 上千万次 JS 循环（低配机上卡死十几秒）
         *   现在所有绘制位置都是算出来的，直接取 grid + 各 layer 矩形的并集即可；
         *   文字溢出部分在绘制时用 measureText 补充（见 computeContentBox）。 */
        let bx0 = gridX, by0 = gridY, bx1 = gridX + gridW, by1 = gridY + gridH;
        const grow = (x0, y0, x1, y1) => {
            if (x0 < bx0) bx0 = x0;
            if (y0 < by0) by0 = y0;
            if (x1 > bx1) bx1 = x1;
            if (y1 > by1) by1 = y1;
        };
        for (const L of [].concat(rectsLeft, rectsRight, rectsTop, rectsBottom)) {
            const lo = Math.min(L.innerEdge, L.outerEdge);
            const hi = Math.max(L.innerEdge, L.outerEdge);
            if (L.side === 'left' || L.side === 'right') grow(lo, gridY, hi, gridY + gridH);
            else grow(gridX, lo, gridX + gridW, hi);
        }
        const contentBox = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };

        return {
            grid: { x: gridX, y: gridY, w: gridW, h: gridH },
            cellW, cellH,
            rowLabel: { side: rowLabelsSide, allW: rowLabelAllW, on: rowLabelsMode === 'all', rect: rowLabelRect },
            rowIdent: { rect: identRect },
            colLabel: { pos: colLabelsPos, h: colLabelH, on: !!h.colLabelsOn, rect: colLabelRect },
            grad: {
                pos: h.gradPos, w: gradW, h: gradH, on: gradOn, labelGap: gradLabelGap,
                // 自动长度：垂直条沿 gridH、水平条沿 gridW
                autoLen: gradOn
                    ? ((h.gradPos === 'left' || h.gradPos === 'right') ? gridH : gridW)
                    : 0,
            },
            rowCluster: { on: rowClusterOn, side: rowClusterSide, size: rowClusterSize },
            colCluster: { on: colClusterOn, side: colClusterSide, size: colClusterSize },
            leftLayers:  rectsLeft,
            rightLayers: rectsRight,
            topLayers:   rectsTop,
            bottomLayers:rectsBottom,
            contentBox,
            totalW, totalH,
            padL, padT, padR, padB,
            layerGap
        };
    }
    function clampNum(v, lo, hi, dflt) {
        const n = parseFloat(v);
        if (!isFinite(n)) return dflt;
        return Math.max(lo, Math.min(hi, n));
    }

    /* Gradient 色卡：key → { low, mid, high, type }
     *   - 'diverging' 双向（z-score 经典）：mid 通常是中性灰 / 白
     *   - 'sequential' 顺序（perceptually uniform）：用 3 采样点近似
     *   - 'custom' 自定义三色：低/中/高由用户决定，input 始终可读
     *   三色采样点取自 ColorBrewer / matplotlib colormap 的低 / 中 / 高位（视觉等价） */
    const HEATMAP_PALETTES = {
        // —— Diverging ——
        'RdBu':   { low: '#67001f', mid: '#f7f7f7', high: '#053061', type: 'diverging'  },
        'RdYlBu': { low: '#a50026', mid: '#ffffbf', high: '#313695', type: 'diverging'  },
        'PiYG':   { low: '#8e0152', mid: '#f7f7f3', high: '#276419', type: 'diverging'  },
        'BrBG':   { low: '#8c510a', mid: '#f5f5f5', high: '#01665e', type: 'diverging'  },
        'PuOr':   { low: '#7f3b08', mid: '#f7f7f7', high: '#2d004b', type: 'diverging'  },
        // —— Sequential（perceptually uniform）——
        'viridis':{ low: '#440154', mid: '#21908c', high: '#fde725', type: 'sequential' },
        'magma':  { low: '#000004', mid: '#b73779', high: '#fcfdbf', type: 'sequential' },
        'plasma': { low: '#0d0887', mid: '#cc4778', high: '#f0f921', type: 'sequential' },
        'inferno':{ low: '#000004', mid: '#bb3754', high: '#fcffa4', type: 'sequential' },
        'GnBu':   { low: '#f7fcf0', mid: '#41b6c4', high: '#084594', type: 'sequential' },
        'YlOrRd': { low: '#ffffcc', mid: '#fd8d3c', high: '#800026', type: 'sequential' },
        'Greys':  { low: '#ffffff', mid: '#737373', high: '#000000', type: 'sequential' },
        // —— Custom ——
        'custom': { type: 'custom' },
    };
    function getHeatmapPalette(key) {
        return HEATMAP_PALETTES[key] || HEATMAP_PALETTES.custom;
    }
    /* 按 palette key 同步「三色 input」的 DOM value；custom 时不动 input（保持用户上次选择） */
    function applyHeatmapPaletteToInputs(key) {
        const pal = getHeatmapPalette(key);
        if (pal.type === 'custom') return;
        if (els.hmGradLow)  els.hmGradLow.value  = pal.low;
        if (els.hmGradMid)  els.hmGradMid.value  = pal.mid;
        if (els.hmGradHigh) els.hmGradHigh.value = pal.high;
    }
    /* custom 区域（3 个 color input）只在 palette === 'custom' 时显示 */
    function syncGradientCustomBox(key) {
        const pal = getHeatmapPalette(key);
        if (els.hmGradCustomBox) els.hmGradCustomBox.hidden = (pal.type !== 'custom');
    }
    /* 给每个 option 注入左侧 80×14 渐变预览条的 backgroundImage
     *   - 非 custom：3 采样点渐变（low → mid → high）
     *   - custom：三段硬色（直观看到"三色"边界，方便调色）
     *   - 由于 select option 的 background-image 在大多数浏览器里 OK（Chromium/Firefox/Safari），
     *     CSS 已在 countpal.css 中固定 padding-left=92px / background-size=80px 14px */
    function applyGradientPreview() {
        const sel = els.hmGradPalette;
        if (!sel) return;
        const h = state.heatmap;
        sel.querySelectorAll('option[data-palette]').forEach((opt) => {
            const key = opt.dataset.palette;
            const pal = HEATMAP_PALETTES[key];
            if (!pal) return;
            if (key === 'custom') {
                // 三段硬色：33% / 33% / 33% 拼接（与渐变方向一致，从左到右 = low → mid → high）
                opt.style.backgroundImage =
                    `linear-gradient(to right, ${h.gradLow} 0 33.333%, ${h.gradMid} 33.333% 66.666%, ${h.gradHigh} 66.666% 100%)`;
            } else {
                opt.style.backgroundImage =
                    `linear-gradient(to right, ${pal.low}, ${pal.mid} 50%, ${pal.high})`;
            }
        });
    }

    console.log('[heatpal] Step 4: layout / dendrogram loaded');

    /* ------------------------------------------------------------
     * 绘制热图（主流程）
     * --------------------------------------------------------- */
    function drawEmptyHeatmap() {
        const cv = els.heatmapCanvas; if (!cv) return;
        const wrap = els.canvasWrap;
        const isOnPlot = state.activeTab === 'plot';
        const w = isOnPlot ? Math.max((wrap.clientWidth - 20), 320) : 320;
        const h = 320;
        cv.width = w * devicePixelRatio;
        cv.height = h * devicePixelRatio;
        cv.style.width = w + 'px';
        cv.style.height = h + 'px';
        const ctx = cv.getContext('2d');
        ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
        ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '13px "Microsoft YaHei", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(state.rows.length
            ? CP_I18N.t('hm.emptyAfterFilter')
            : CP_I18N.t('hm.needLoadFirst'), w / 2, h / 2);
        if (els.hmInfo) setCallout(els.hmInfo, 'warn', (window.CP_I18N && CP_I18N.t)
            ? CP_I18N.t('hm.noData')
            : 'No data to plot');
        setCardApplied('heatmapData', false);
    }
    function drawHeatmap() {
        hideCanvasTooltip();
        if (state.activeTab !== 'plot') return;
        const cv = els.heatmapCanvas;
        if (!cv) return;
        ensureOrderFingerprint();     // 数据换了 → 丢弃失效的手动顺序
        const m = collectHeatmapMatrix();
        if (!m) { drawEmptyHeatmap(); cachedMatrix = null; cachedLayout = null; cachedBox = null; return; }
        // 归一化结果走缓存（排序时同步重排，避免重复计算）
        const normData = getNormData(m);
        const sortedNorm = applySort(m, normData);
        const layout = computeHeatmapLayout(m);
        // 缓存数据供缩放重绘使用
        cachedMatrix = m;
        cachedLayout = layout;
        cachedNorm = sortedNorm;
        // 物理像素倍率：DPR×（高清倍率），并受性能预算硬上限约束（避免 Out of memory）
        const scale = pickRenderScale(layout.totalW, layout.totalH, hiResFactor());
        const box = paintHeatmapOn(cv, m, layout, scale, sortedNorm);
        cachedBox = box;
        lastPaintScale = scale;   // 记录限幅后的实际倍率，供缩放重绘做脏检查
        // 画布已按内容包围盒裁好，重置偏移
        canvasTransform.offsetX = 0;
        canvasTransform.offsetY = 0;
        applyCanvasTransform();
        setCardApplied('heatmapData', true);
        updateHeatmapInfo(m, layout);
        updateZoomUI(); // 更新缩放按钮显示
        refreshOrderLists(m); // 数据/筛选变化后刷新调序列表（签名不变则跳过重建）
    }
    /** 调序列表刷新（内容没变就不重建 DOM，避免每次重绘都重排几百个节点） */
    const _orderListSig = { row: '', col: '' };
    function refreshOrderLists(m) {
        const h = state.heatmap;
        const axes = [
            ['row', els.hmRowOrderCard, els.hmRowOrderList, h.rowOrderMode, h.rowOrder],
            ['col', els.hmColOrderCard, els.hmColOrderList, h.colOrderMode, h.colOrder],
        ];
        axes.forEach(([axis, card, list, mode, manual]) => {
            if (!card || !list || card.hidden) return;
            const items = currentOrderItems(axis);
            let sumSig = '';
            if (mode === 'sum' && m && m.values.length) {
                // 首尾行/列的总和做摘要：数据变了但行列数没变时也能识别出来
                const last = m.values.length - 1;
                sumSig = rowSum(m.values[0]) + ',' + rowSum(m.values[last]) + ','
                    + colSum(m.values, 0) + ',' + colSum(m.values, m.values[0].length - 1);
            }
            const sig = mode + '|' + items.idx.length + '|' + items.idx[0] + '|'
                + items.idx[items.idx.length - 1] + '|' + (manual ? manual.length : 0) + '|' + sumSig;
            if (_orderListSig[axis] === sig) return;
            _orderListSig[axis] = sig;
            renderOrderList(axis, m);
        });
    }
    /** 高清重绘倍率：直接跟随当前缩放级别，让 backing store 达到 1:1 物理像素。
     *  注意：这里不再硬截上限（原先截到 3 会造成 zoom>3 时欠采样、发糊）；
     *  超出预算的情况由 pickRenderScale() 统一限幅，保证不会 OOM。 */
    function hiResFactor() {
        const z = canvasTransform.scale;
        return z >= 1.5 ? z : 1;
    }
    function paintHeatmapOn(cv, m, layout, scale, normData, opts) {
        const ctx = cv.getContext('2d');
        const identHits = resolveIdentNames(m);
        // 1) 解析式内容包围盒（取代像素扫描，既省内存又省 CPU）
        const box = opts && opts.contentBox ? opts.contentBox : computeContentBox(ctx, m, layout, identHits);
        // 2) 物理像素尺寸（已由 pickRenderScale 按性能预算限幅）
        cv.width  = Math.max(1, Math.ceil(box.w * scale));
        cv.height = Math.max(1, Math.ceil(box.h * scale));
        // 3) CSS 尺寸 = 逻辑尺寸；缩放交给 CSS transform（不再按 zoom 重绘像素）
        if (cv.style) {
            cv.style.width  = box.w + 'px';
            cv.style.height = box.h + 'px';
        }
        // 4) 变换：逻辑坐标原点对齐到包围盒左上角
        ctx.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(box.x, box.y, box.w, box.h);

        // 5) 组装绘制步骤：主体格子分片 → 边框 → 四周图层
        //    大矩阵时用 rAF 分帧执行，避免长时间阻塞主线程（低配机尤其重要）
        const R = m.values.length, C = m.values[0].length;
        const CHUNK = 512;                       // 每片行数
        const steps = [];
        for (let r0 = 0; r0 < R; r0 += CHUNK) {
            const from = r0, cnt = Math.min(CHUNK, R - r0);
            steps.push(() => paintCellChunk(ctx, m, layout, normData, from, cnt));
        }
        steps.push(() => paintCellBorders(ctx, m, layout));
        const sides = [
            { name: 'left',   layers: layout.leftLayers },
            { name: 'right',  layers: layout.rightLayers },
            { name: 'top',    layers: layout.topLayers },
            { name: 'bottom', layers: layout.bottomLayers },
        ];
        steps.push(() => {
            sides.forEach(side => {
                side.layers.forEach(layer => {
                    switch (layer.type) {
                        case 'rowCluster':    paintRowCluster(ctx, layout, layer); break;
                        case 'colCluster':    paintColCluster(ctx, layout, layer); break;
                        case 'rowLabels':     paintRowLabelsAt(ctx, m, layout, layer); break;
                        case 'colLabels':     paintColLabelsAt(ctx, m, layout, layer); break;
                        case 'rowIdentLines': paintRowIdentLinesAt(ctx, layout, m, layer, identHits); break;
                        case 'gradient':      paintGradientAt(ctx, layout, layer); break;
                    }
                });
            });
        });
        const onDone = opts && opts.onDone;
        if (opts && opts.sync) {                          // 导出等需要同步完成的场景
            steps.forEach(s => s());
            if (onDone) onDone(box);
        } else runPaintSteps(steps, onDone ? () => onDone(box) : null);
        return box;
    }
    /* 分帧执行绘制步骤：每帧最多占用 ~12ms；新的绘制会取消上一批未完成的步骤 */
    let paintGeneration = 0;
    function runPaintSteps(steps, done) {
        const gen = ++paintGeneration;
        if (steps.length <= 2) {                    // 小矩阵直接同步画完
            steps.forEach(s => s());
            if (done) done();
            return;
        }
        let i = 0;
        function tick() {
            if (gen !== paintGeneration) return;     // 已被新的绘制取代
            const t0 = performance.now();
            while (i < steps.length && performance.now() - t0 < 12) steps[i++]();
            if (i < steps.length) requestAnimationFrame(tick);
            else if (done) done();
        }
        requestAnimationFrame(tick);
    }
    
    /* 内容包围盒（解析式 + measureText）—— 取代原来的 cropCanvasToContent
     *   原实现的问题：
     *     ① ctx.getImageData(0,0,w,h) 一次性申请整幅 ImageData，
     *        大矩阵下直接抛 "RangeError: Out of memory at ImageData creation"；
     *     ② 逐像素 JS 扫描（84M 像素 = 8400 万次循环）低配机卡死十几秒；
     *     ③ 画布先被不透明白铺满，alpha 处处为 255，裁剪其实裁不掉任何东西，
     *        等于白做一遍还让内存翻倍。
     *   现在：所有绘制位置都是布局阶段算出来的，直接取并集即可；
     *        文字溢出用 measureText 量一次补充，代价与矩阵规模无关。 */
    function computeContentBox(ctx, m, layout, identHits) {
        let x0 = layout.contentBox.x, y0 = layout.contentBox.y;
        let x1 = layout.contentBox.x + layout.contentBox.w;
        let y1 = layout.contentBox.y + layout.contentBox.h;
        const grow = (a, b, c, d) => {
            if (a < x0) x0 = a;
            if (b < y0) y0 = b;
            if (c > x1) x1 = c;
            if (d > y1) y1 = d;
        };
        const FONT = '11.5px Consolas, "Courier New", monospace';
        const R = m.values.length, C = m.values[0].length;

        // —— 行名（左右侧）：左侧右对齐到 innerEdge-6，右侧左对齐从 innerEdge+6 起 ——
        if (layout.rowLabel.on && layout.rowLabel.rect) {
            ctx.font = FONT;
            let maxW = 0;
            for (let i = 0; i < R; i++) {
                const nm = String(m.names[i] || '');
                const t = nm.length > 22 ? nm.slice(0, 22) + '…' : nm;
                const w = ctx.measureText(t).width;
                if (w > maxW) maxW = w;
            }
            const rect = layout.rowLabel.rect;
            if (rect.side === 'left') grow(rect.innerEdge - 6 - maxW, y0, x1, y1);
            else grow(x0, y0, rect.innerEdge + 6 + maxW, y1);
        }

        // —— 列名（上下侧，旋转 45°）：投影到水平/垂直方向 ——
        if (layout.colLabel.on && layout.colLabel.rect) {
            ctx.font = FONT;
            let maxW = 0;
            for (let j = 0; j < C; j++) {
                const nm = String(m.headers[j] || '');
                const t = nm.length > 16 ? nm.slice(0, 16) + '…' : nm;
                const w = ctx.measureText(t).width;
                if (w > maxW) maxW = w;
            }
            const k = Math.SQRT1_2;      // cos(45°) = sin(45°)
            const fontH = 12;            // 字符高度近似
            const rect = layout.colLabel.rect;
            if (rect.side === 'top') {
                // 起点 (grid.x + j*cellW, innerEdge-2)，文字向右上延伸
                const lastX = layout.grid.x + (C - 1) * layout.cellW;
                grow(layout.grid.x - fontH * k,
                     rect.innerEdge - 2 - maxW * k - fontH * k,
                     lastX + maxW * k, y1);
            } else {
                // 起点 (grid.x + j*cellW + cellW, outerEdge+2)，文字向左上延伸
                const firstX = layout.grid.x + layout.cellW;
                grow(firstX - maxW * k - fontH * k, y0,
                     x1, rect.outerEdge + 2 + maxW * k + fontH * k);
            }
        }

        // —— ident 引出线的文字 ——
        if (identHits && identHits.length && layout.rowIdent.rect) {
            ctx.font = FONT;
            let maxW = 0;
            for (const it of identHits) {
                const w = ctx.measureText(String(it.text || '')).width;
                if (w > maxW) maxW = w;
            }
            const rect = layout.rowIdent.rect;
            const lineLen = Math.min(rect.size * 0.35, 24);
            if (rect.side === 'left') grow(rect.innerEdge - lineLen - 4 - maxW, y0, x1, y1);
            else grow(x0, y0, rect.innerEdge + lineLen + 4 + maxW, y1);
        }

        // —— gradient 条与标签（最外层，保守外扩）——
        for (const L of layout.leftLayers.concat(layout.rightLayers)) {
            if (L.type !== 'gradient') continue;
            if (L.side === 'left') grow(L.innerEdge - 48, y0, x1, y1);
            else grow(x0, y0, L.innerEdge + 48, y1);
        }
        for (const L of layout.topLayers.concat(layout.bottomLayers)) {
            if (L.type !== 'gradient') continue;
            if (L.side === 'top') grow(x0, L.innerEdge - 30, x1, y1);
            else grow(x0, y0, x1, L.innerEdge + 30);
        }
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    console.log('[heatpal] Step 5 (1/2): main draw pipeline loaded');

    /* 画格子（主体）
     *   性能：过去是 R×C 次 fillRect，且每格都要 colorRamp()（正则解析 hex + 字符串拼接），
     *   大矩阵上会产生百万级绘制调用与海量临时字符串。
     *   现在：把归一化值写进 1px 离屏画布的 ImageData（每格 4 字节），
     *        再用 imageSmoothingEnabled=false 的 drawImage 放大到格宽格高。
     *   绘制调用从 R×C 次降到每片 1 次，额外内存只有 R×C×4 字节。 */
    function paintCellChunk(ctx, m, layout, normData, r0, cnt) {
        const { grid, cellW, cellH } = layout;
        const C = m.values[0].length;
        const lut = getColorLUT();
        const rows = (normData && normData.rows) ? normData.rows : null;
        let fallback = null;
        if (!rows) {
            fallback = new Array(cnt);
            for (let i = 0; i < cnt; i++) fallback[i] = normalizeRow(m.values[r0 + i]);
        }
        const off = document.createElement('canvas');
        off.width = C; off.height = cnt;
        const octx = off.getContext('2d');
        const img = octx.createImageData(C, cnt);
        const d = img.data;
        for (let i = 0; i < cnt; i++) {
            const src = rows ? rows[r0 + i] : fallback[i];
            const base = i * C;
            for (let j = 0; j < C; j++) {
                const o = (base + j) * 4;
                const v = src[j];
                if (v == null || !isFinite(v)) {
                    d[o] = 241; d[o + 1] = 245; d[o + 2] = 249; d[o + 3] = 255;
                } else {
                    const li = lutIndex(capV(v)) * 3;
                    d[o] = lut[li]; d[o + 1] = lut[li + 1]; d[o + 2] = lut[li + 2]; d[o + 3] = 255;
                }
            }
        }
        octx.putImageData(img, 0, 0);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, 0, 0, C, cnt, grid.x, grid.y + r0 * cellH, grid.w, cnt * cellH);
        ctx.restore();
    }
    /* 单元格边框（单独一步，便于分帧绘制） */
    function paintCellBorders(ctx, m, layout) {
        const { grid, cellW, cellH } = layout;
        const R = m.values.length, C = m.values[0].length;
        const h = state.heatmap;
        if (!h.cellBorderOn || h.cellBorderW <= 0) return;
        ctx.save();
        ctx.strokeStyle = h.cellBorderColor;
        ctx.lineWidth = h.cellBorderW;
        const off = (h.cellBorderW % 2 === 1) ? .5 : 0;
        ctx.beginPath();
        for (let j = 0; j <= C; j++) {
            const x = grid.x + j * cellW + off;
            ctx.moveTo(x, grid.y);
            ctx.lineTo(x, grid.y + grid.h);
        }
        for (let i = 0; i <= R; i++) {
            const y = grid.y + i * cellH + off;
            ctx.moveTo(grid.x, y);
            ctx.lineTo(grid.x + grid.w, y);
        }
        ctx.stroke();
        ctx.restore();
    }
    /* 各 layer 的绘制函数（paintXxxAt）：
 *   - paintRowCluster / paintColCluster：行 / 列 聚类树状分支
 *   - paintRowLabelsAt / paintColLabelsAt：行 / 列 名（已根据所在 layer 计算位置）
 *   - paintRowIdentLinesAt：ident 引出线（在 rowLabelsSide 侧最外层）
 *   - paintGradientAt：gradient 条形 + 标签（最外层）
 * 每个函数都基于 layer.baseEdge/dir/size 决定绘制位置，由 paintHeatmapOn 按由内向外顺序调用。
 */

    /* 列名：按 layer.baseEdge/dir 决定旋转方向与位置（layer.innerEdge = 离主体最近的边）
     *   顶部 / 底部 都旋转 45°（方向镜像），让长短不一的列名都节省横向空间 */
    function paintColLabelsAt(ctx, m, layout, layer) {
        const { grid, cellW } = layout;
        const C = m.values[0].length;
        ctx.fillStyle = '#1e293b';
        ctx.font = '11.5px Consolas, "Courier New", monospace';
        const cap = nm => nm.length > 16 ? nm.slice(0, 16) + '…' : nm;
        if (layer.side === 'top') {
            // 顶部：起点 (grid.x + j*cellW, innerEdge - 2)，textBaseline='bottom'，
            //   旋转 -π/4 → 文字向「右上方」延伸
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            for (let j = 0; j < C; j++) {
                const x = grid.x + j * cellW;
                const y = layer.innerEdge - 2;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(-Math.PI / 4);
                ctx.fillText(cap(m.headers[j]), 0, 0);
                ctx.restore();
            }
        } else {
            // 底部：与顶部镜像 —— 起点 (grid.x + j*cellW + cellW, outerEdge + 2)，
            //   textBaseline='top' + textAlign='right'，旋转 +π/4 → 文字向「左上方」延伸
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            for (let j = 0; j < C; j++) {
                const x = grid.x + j * cellW + cellW;
                const y = layer.outerEdge + 2;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(Math.PI / 4);
                ctx.fillText(cap(m.headers[j]), 0, 0);
                ctx.restore();
            }
        }
    }

    /* 行名：按 layer.baseEdge/dir 决定文字对齐与位置 */
    function paintRowLabelsAt(ctx, m, layout, layer) {
        const { grid, cellH } = layout;
        const R = m.values.length;
        ctx.fillStyle = '#1e293b';
        ctx.font = '11.5px Consolas, "Courier New", monospace';
        ctx.textBaseline = 'middle';
        if (layer.side === 'left') {
            // 左侧：右对齐到 layer.innerEdge - 6
            ctx.textAlign = 'right';
            const x = layer.innerEdge - 6;
            for (let i = 0; i < R; i++) {
                const nm = m.names[i];
                ctx.fillText(nm.length > 22 ? nm.slice(0, 22) + '…' : nm,
                    x, grid.y + i * cellH + cellH / 2);
            }
        } else {
            // 右侧：左对齐从 layer.innerEdge + 6 开始
            ctx.textAlign = 'left';
            const x = layer.innerEdge + 6;
            for (let i = 0; i < R; i++) {
                const nm = m.names[i];
                ctx.fillText(nm.length > 22 ? nm.slice(0, 22) + '…' : nm,
                    x, grid.y + i * cellH + cellH / 2);
            }
        }
    }

    /* ident 引出线：在 rowLabelsSide 一侧，紧贴主体画短线，文字在外侧 */
    function paintRowIdentLinesAt(ctx, layout, m, layer, identNames) {
        if (!identNames || !identNames.length) return;
        const { grid, cellH } = layout;
        const cellCenter = (i) => grid.y + i * cellH + cellH / 2;
        ctx.save();
        ctx.strokeStyle = '#64748b';
        ctx.fillStyle   = '#0f172a';
        ctx.lineWidth = 1;
        ctx.font = '11.5px Consolas, "Courier New", monospace';
        ctx.textBaseline = 'middle';

        // 短线起点 = layer.innerEdge（紧贴主体那一侧），长度 = layer.size 的 35%，最多 24px
        // 文字起点 = 短线终点外 4px（即 layer.innerEdge + dir * (lineLen + 4)）
        const isLeft = layer.side === 'left';
        const dir = isLeft ? -1 : 1;
        const lineLen = Math.min(layer.size * 0.35, 24);
        const lineEnd = layer.innerEdge + dir * lineLen;
        const textX = lineEnd + dir * 4;
        ctx.textAlign = isLeft ? 'right' : 'left';

        for (let k = 0; k < identNames.length; k++) {
            const rowIdx = identNames[k].row;
            if (rowIdx == null || rowIdx < 0 || rowIdx >= m.values.length) continue;
            const y = cellCenter(rowIdx);
            const txt = identNames[k].text;
            ctx.beginPath();
            ctx.moveTo(layer.innerEdge, y);
            ctx.lineTo(lineEnd, y);
            ctx.stroke();
            ctx.fillText(txt, textX, y);
        }
        ctx.restore();
    }

    /* 行聚类 ident line：基于 layer.size 渲染真实树状分支 */
    function paintRowCluster(ctx, layout, layer) {
        const cluster = state.heatmap.rowCluster;
        if (!cluster || !cluster.merge.length || !layer.size) return;
        const n = cluster.order.length;
        // 注意：不用 Math.max(...cluster.height) —— 合并步数很大时会栈溢出
        let maxH = 0;
        for (let i = 0; i < cluster.height.length; i++) {
            const v = cluster.height[i];
            if (v > maxH) maxH = v;
        }
        maxH = maxH || 1;
        ctx.save();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = layer.thick || 1;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        const leafY = new Array(n);
        for (let i = 0; i < n; i++) leafY[cluster.order[i]] = layout.grid.y + i * layout.cellH + layout.cellH / 2;
        const yRange = new Array(n * 2);
        for (let i = 0; i < n; i++) yRange[i] = [leafY[i], leafY[i]];
        // 树干起点（紧贴主体一侧）= layer.innerEdge，向外生长 = layer.dir
        const baseX = layer.innerEdge;
        const dir = layer.dir;
        // 每个节点当前已"生长到"的 x 坐标：叶子 = baseX，合并节点 = 上一步的 x
        //   下次合并时从各自的 xl / xr 出发画线，而不是从 baseX（避免从主体边再拉一条横线贯穿子树）
        const xAt = new Array(n * 2);
        for (let i = 0; i < n; i++) xAt[i] = baseX;
        for (let m = 0; m < cluster.merge.length; m++) {
            const [l, r] = cluster.merge[m];
            const [l1, l2] = yRange[l];
            const [r1, r2] = yRange[r];
            const ly = (l1 + l2) / 2, ry = (r1 + r2) / 2;
            const xl = xAt[l], xr = xAt[r];
            const x = baseX + dir * (cluster.height[m] / maxH) * layer.size;
            ctx.beginPath();
            ctx.moveTo(xl, ly);
            ctx.lineTo(x, ly);
            ctx.lineTo(x, ry);
            ctx.lineTo(xr, ry);
            ctx.stroke();
            yRange[n + m] = [Math.min(l1, r1), Math.max(l2, r2)];
            xAt[n + m] = x;
        }
        ctx.restore();
    }

    /* 列聚类 ident line：基于 layer.size 渲染真实树状分支 */
    function paintColCluster(ctx, layout, layer) {
        const cluster = state.heatmap.colCluster;
        if (!cluster || !cluster.merge.length || !layer.size) return;
        const n = cluster.order.length;
        // 注意：不用 Math.max(...cluster.height) —— 合并步数很大时会栈溢出
        let maxH = 0;
        for (let i = 0; i < cluster.height.length; i++) {
            const v = cluster.height[i];
            if (v > maxH) maxH = v;
        }
        maxH = maxH || 1;
        ctx.save();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = layer.thick || 1;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        const leafX = new Array(n);
        for (let i = 0; i < n; i++) leafX[cluster.order[i]] = layout.grid.x + i * layout.cellW + layout.cellW / 2;
        const xRange = new Array(n * 2);
        for (let i = 0; i < n; i++) xRange[i] = [leafX[i], leafX[i]];
        const baseY = layer.innerEdge;
        const dir = layer.dir;
        // 每个节点当前已"生长到"的 y 坐标：叶子 = baseY，合并节点 = 上一步的 y
        //   下次合并时从各自的 yl / yr 出发画线，而不是从 baseY（避免从主体边再拉一条竖线贯穿子树）
        const yAt = new Array(n * 2);
        for (let i = 0; i < n; i++) yAt[i] = baseY;
        for (let m = 0; m < cluster.merge.length; m++) {
            const [l, r] = cluster.merge[m];
            const [l1, l2] = xRange[l];
            const [r1, r2] = xRange[r];
            const lx = (l1 + l2) / 2, rx = (r1 + r2) / 2;
            const yl = yAt[l], yr = yAt[r];
            const y = baseY + dir * (cluster.height[m] / maxH) * layer.size;
            ctx.beginPath();
            ctx.moveTo(lx, yl);
            ctx.lineTo(lx, y);
            ctx.lineTo(rx, y);
            ctx.lineTo(rx, yr);
            ctx.stroke();
            xRange[n + m] = [Math.min(l1, r1), Math.max(l2, r2)];
            yAt[n + m] = y;
        }
        ctx.restore();
    }

    /* Gradient：按 layer 内大小（layer.size = gradW + labelGap）摆放条与标签 */
    function paintGradientAt(ctx, layout, layer) {
        if (!layout.grad.on) return;
        const segs = 80;
        const norm = state.heatmap.norm;
        let lbl1, lbl2;
        if (norm === 'z')      { lbl1 = '+1σ'; lbl2 = '-1σ'; }
        else if (norm === '01'){ lbl1 = '1';   lbl2 = '0'; }
        else                   { lbl1 = CP_I18N.t('hm.gradHigh'); lbl2 = CP_I18N.t('hm.gradLow'); }
        const { grad, grid } = layout;
        const isVertical = layer.side === 'left' || layer.side === 'right';

        // 条宽（厚度）= grad.w；条长 = 用户指定（>0）或自动按主体对应维度
        const barW = grad.w;
        const barLen = isVertical
            ? (grad.h > 0 ? grad.h : grid.h)
            : (grad.h > 0 ? grad.h : grid.w);

        // 条的位置：内边缘 = layer.innerEdge + dir*baseGap（与主体之间留 8px 间距）
        //   bar 的厚度 = grad.w，label 区域 = grad.labelGap（22px），二者之和 = layer.size
        //   文字位于 barEndEdge 之外 4px
        const baseGap = layer.baseGap || 0;
        const barStartEdge = layer.innerEdge + layer.dir * baseGap;
        const barEndEdge   = barStartEdge + layer.dir * grad.w;
        let barX, barY, barWpx, barHpx;
        if (isVertical) {
            barX = Math.min(barStartEdge, barEndEdge);
            barWpx = Math.max(1, Math.abs(barEndEdge - barStartEdge));
            // 沿垂直方向居中（与 grid 对齐）
            barY = grid.y + (grid.h - barLen) / 2;
            barHpx = barLen;
        } else {
            barY = Math.min(barStartEdge, barEndEdge);
            barHpx = Math.max(1, Math.abs(barEndEdge - barStartEdge));
            barX = grid.x + (grid.w - barLen) / 2;
            barWpx = barLen;
        }

        // 绘制条
        ctx.save();
        if (isVertical) {
            for (let s = 0; s < segs; s++) {
                const v = 1 - s / (segs - 1) * 2;
                ctx.fillStyle = colorRamp(v);
                ctx.fillRect(barX, barY + (segs - 1 - s) * (barHpx / segs), barWpx, barHpx / segs + 1);
            }
        } else {
            for (let s = 0; s < segs; s++) {
                const v = 1 - s / (segs - 1) * 2;
                ctx.fillStyle = colorRamp(v);
                ctx.fillRect(barX + s * (barWpx / segs), barY, barWpx / segs + 1, barHpx);
            }
        }
        ctx.restore();

        // 标签：在 bar 的外侧（layer.outerEdge 一侧）留 4px 间距
        ctx.fillStyle = '#475569';
        ctx.font = '11px "Microsoft YaHei", system-ui, sans-serif';
        if (isVertical) {
            ctx.textAlign = layer.side === 'right' ? 'left' : 'right';
            ctx.textBaseline = 'middle';
            // barEndEdge = bar 的外侧端点；文字距 bar 末端 4px
            const textX = layer.side === 'right' ? (barEndEdge + 4) : (barEndEdge - 4);
            ctx.fillText(lbl1, textX, barY + 6);
            ctx.fillText(lbl2, textX, barY + barHpx - 6);
        } else {
            ctx.textAlign = 'left';
            ctx.textBaseline = layer.side === 'bottom' ? 'top' : 'bottom';
            // barY = bar 的外侧端点；文字距 bar 末端 4px
            const yLbl = layer.side === 'bottom' ? (barY + barHpx + 4) : (barY - 4);
            ctx.fillText(lbl2, barX,                yLbl);
            ctx.fillText(lbl1, barX + barWpx - 14,  yLbl);
        }
    }
    /* 解析 ident 模式下的用户输入 */
    function resolveIdentNames(m) {
        if (state.heatmap.rowLabelsMode !== 'ident') return null;
        const raw = (state.heatmap.rowIdentText || '').trim();
        if (!raw) return null;
        const tokens = _dedupeTokens(_tokenize(raw));
        const idxByName = new Map();
        for (let i = 0; i < m.names.length; i++) idxByName.set(_normName(m.names[i]), i);
        const hits = [], miss = [];
        for (const t of tokens) {
            const k = _normName(t);
            if (idxByName.has(k)) hits.push({ text: t, row: idxByName.get(k) });
            else miss.push(t);
        }
        if (els.hmRowIdentInfo) {
            if (!tokens.length) els.hmRowIdentInfo.textContent = '';
            else if (miss.length === 0) {
                els.hmRowIdentInfo.textContent = (window.CP_I18N && CP_I18N.t)
                    ? CP_I18N.t('ident.hitsFmt', { n: hits.length, m: tokens.length })
                    : `Matched ${hits.length} / ${tokens.length} (all recognized)`;
            } else {
                const tail = miss.length > 8 ? ` …+${miss.length - 8}` : '';
                const missStr = miss.slice(0, 8).join(', ') + tail;
                els.hmRowIdentInfo.textContent = (window.CP_I18N && CP_I18N.t)
                    ? CP_I18N.t('ident.hitsWithMissFmt', { n: hits.length, m: tokens.length, miss: missStr })
                    : `Matched ${hits.length} / ${tokens.length} (unrecognized: ${missStr})`;
            }
        }
        return hits;
    }
    /* 更新热图信息 */
    function updateHeatmapInfo(m, layout) {
        if (!els.hmInfo) return;
        const R = m.values.length, C = m.values[0].length;
        const parts = [];
        parts.push(state.heatmap.log ? CP_I18N.t('hm.logScale') : CP_I18N.t('hm.rawScale'));
        parts.push(state.heatmap.norm === 'z' ? CP_I18N.t('hm.zscore')
            : state.heatmap.norm === '01' ? CP_I18N.t('hm.zeroOne')
                : CP_I18N.t('hm.noNorm'));
        if (state.heatmap.clusterRows) parts.push(CP_I18N.t('hm.rowsCluster'));
        else if (state.heatmap.sortRows) parts.push(CP_I18N.t('hm.rowsSort'));
        if (state.heatmap.clusterCols) parts.push(CP_I18N.t('hm.colsCluster'));
        else if (state.heatmap.sortCols) parts.push(CP_I18N.t('hm.colsSort'));
        if (!state.heatmap.clusterRows && !state.heatmap.sortRows &&
            !state.heatmap.clusterCols && !state.heatmap.sortCols) parts.push(CP_I18N.t('hm.keepOrig'));
        const _partsStr = parts.join(' · ');
        setCallout(els.hmInfo, 'info', (window.CP_I18N && CP_I18N.t)
            ? CP_I18N.t('hm.dimFmt', { rows: R, cols: C, parts: _partsStr })
            : `${R} rows × ${C} cols (${_partsStr})`);
        // 聚类规模仅用于调试：打到 console，不在页面上展示
        if (state.heatmap.rowCluster || state.heatmap.colCluster) {
            const a = arr => arr ? `${arr.order.length} items / ${arr.merge.length} merge steps` : '—';
            const r = state.heatmap.rowCluster, c = state.heatmap.colCluster;
            console.log(`[countpal] Cluster size: rows: ${a(r)}; cols: ${a(c)}`);
        }
    }
    function capV(v) { return Math.max(-1, Math.min(1, v)); }

    console.log('[heatpal] Step 5 (2/2): sub-draw functions loaded');

    /* ------------------------------------------------------------
     * 热图控件绑定（事件 → 更新 state.heatmap → drawHeatmap）
     * --------------------------------------------------------- */
    function bindHeatmapControls() {
        const sync = () => {
            const h = state.heatmap;
            h.log           = !!(els.hmLog && els.hmLog.checked);
            /* 行/列「顺序来源」：下拉框是唯一真源，「按总表达量」勾选框只是它的镜像。
             *   （事件处理器会先同步两个控件的 DOM，这里读到的值始终一致） */
            h.rowOrderMode  = (els.hmRowOrderMode && els.hmRowOrderMode.value) || h.rowOrderMode || 'sum';
            h.colOrderMode  = (els.hmColOrderMode && els.hmColOrderMode.value) || h.colOrderMode || 'orig';
            h.sortRows      = (h.rowOrderMode === 'sum');
            h.sortCols      = (h.colOrderMode === 'sum');
            const norm = document.querySelector('input[name="hmNorm"]:checked');
            h.norm          = (norm && norm.value) || 'z';

            h.cellW         = clampNum(els.hmCellW && els.hmCellW.value, 6, 60, 18);
            h.cellH         = clampNum(els.hmCellH && els.hmCellH.value, 1, 60, 18);
            if (els.hmCellWVal) els.hmCellWVal.textContent = String(h.cellW);
            if (els.hmCellHVal) els.hmCellHVal.textContent = String(h.cellH);
            h.cellBorderOn  = !!(els.hmCellBorderOn && els.hmCellBorderOn.checked);
            h.cellBorderColor = (els.hmCellBorderColor && els.hmCellBorderColor.value) || '#cbd5e1';
            h.cellBorderW   = clampNum(els.hmCellBorderW && els.hmCellBorderW.value, 0, 4, 1);

            // Gradient：保留原始字符串（含 0），让 computeHeatmapLayout 决定「0 = 默认/自动」
            //   色卡：非 custom 时三色由 palette 强制覆盖，DOM input 也同步；custom 时从 input 读
            h.gradPalette   = (els.hmGradPalette && els.hmGradPalette.value) || 'custom';
            const _pal = getHeatmapPalette(h.gradPalette);
            if (_pal.type !== 'custom') {
                h.gradLow   = _pal.low;
                h.gradMid   = _pal.mid;
                h.gradHigh  = _pal.high;
            } else {
                h.gradLow   = (els.hmGradLow  && els.hmGradLow.value)  || '#2563eb';
                h.gradMid   = (els.hmGradMid  && els.hmGradMid.value)  || '#ffffff';
                h.gradHigh  = (els.hmGradHigh && els.hmGradHigh.value) || '#dc2626';
            }
            syncGradientCustomBox(h.gradPalette);
            h.gradPos       = (els.hmGradPos && els.hmGradPos.value) || 'right';
            h.gradW         = parseFloat(els.hmGradW && els.hmGradW.value);  // 0 = 默认 12
            h.gradH         = parseFloat(els.hmGradH && els.hmGradH.value);  // 0 = 自动

            h.colLabelsOn   = !!(els.hmColLabelsOn && els.hmColLabelsOn.checked);
            h.colLabelsPos  = (els.hmColLabelsPos && els.hmColLabelsPos.value) || 'top';

            h.rowLabelsMode = (els.hmRowLabelsMode && els.hmRowLabelsMode.value) || 'all';
            h.rowLabelsSide = (els.hmRowLabelsSide && els.hmRowLabelsSide.value) || 'left';
            h.rowIdentText  = (els.hmRowIdentText && els.hmRowIdentText.value) || '';
            if (els.hmRowIdentBox) els.hmRowIdentBox.hidden = (h.rowLabelsMode !== 'ident');

            h.clusterRows       = !!(els.hmClusterRows && els.hmClusterRows.checked);
            h.clusterCols       = !!(els.hmClusterCols && els.hmClusterCols.checked);
            // 聚类开启 → 对应的「顺序调整」卡片自动隐藏；取消聚类 → 卡片重新出现
            updateOrderCardVisibility();
            // 行聚类 ident line
            h.rowClusterIdentOn    = !!(els.hmRowClusterIdentOn && els.hmRowClusterIdentOn.checked);
            h.rowClusterIdentPos   = (els.hmRowClusterIdentPos && els.hmRowClusterIdentPos.value) || 'left';
            h.rowClusterIdentW     = clampNum(els.hmRowClusterIdentW && els.hmRowClusterIdentW.value, 20, 200, 40);
            h.rowClusterIdentThick = clampNum(els.hmRowClusterIdentThick && els.hmRowClusterIdentThick.value, 0.5, 6, 1);
            h.rowClusterOutsideLabels = !!(els.hmRowClusterOutsideLabels && els.hmRowClusterOutsideLabels.checked);
            // 列聚类 ident line
            h.colClusterIdentOn    = !!(els.hmColClusterIdentOn && els.hmColClusterIdentOn.checked);
            h.colClusterIdentPos   = (els.hmColClusterIdentPos && els.hmColClusterIdentPos.value) || 'top';
            h.colClusterIdentH     = clampNum(els.hmColClusterIdentH && els.hmColClusterIdentH.value, 20, 200, 40);
            h.colClusterIdentThick = clampNum(els.hmColClusterIdentThick && els.hmColClusterIdentThick.value, 0.5, 6, 1);
            h.colClusterOutsideLabels = !!(els.hmColClusterOutsideLabels && els.hmColClusterOutsideLabels.checked);


            // 「把 ident line 放在行/列名外侧」的可见性同步
            //   条件：聚类启用 + ident line 显示 + 行/列名显示 + 同一侧
            //   不满足时把勾选关掉、state 也清零，避免下次重绘还按 outside 算
            const rowOutsideOk = h.clusterRows && h.rowClusterIdentOn
                && h.rowLabelsMode === 'all' && h.rowClusterIdentPos === h.rowLabelsSide;
            if (els.hmRowClusterOutsideLabelsBox) els.hmRowClusterOutsideLabelsBox.hidden = !rowOutsideOk;
            if (!rowOutsideOk && h.rowClusterOutsideLabels) {
                h.rowClusterOutsideLabels = false;
                if (els.hmRowClusterOutsideLabels) els.hmRowClusterOutsideLabels.checked = false;
            }
            const colOutsideOk = h.clusterCols && h.colClusterIdentOn
                && h.colLabelsOn && h.colClusterIdentPos === h.colLabelsPos;
            if (els.hmColClusterOutsideLabelsBox) els.hmColClusterOutsideLabelsBox.hidden = !colOutsideOk;
            if (!colOutsideOk && h.colClusterOutsideLabels) {
                h.colClusterOutsideLabels = false;
                if (els.hmColClusterOutsideLabels) els.hmColClusterOutsideLabels.checked = false;
            }
        };
        /* 性能（P3-1）：过去拖动滑块时每触发一次 input 就整图重绘一次
         *   （含归一化 + 聚类 + 全图绘制），低配机上会卡成幻灯片。
         *   现在：input 类事件（拖动过程中）只更新 state 并做 120ms 防抖重绘；
         *   change 类事件（松手 / 勾选）立即重绘；真正绘制再经 rAF 合并。 */
        let rerenderTimer = 0;
        const updateSizeLabels = () => {
            if (els.hmCellWVal) els.hmCellWVal.textContent = String(state.heatmap.cellW);
            if (els.hmCellHVal) els.hmCellHVal.textContent = String(state.heatmap.cellH);
        };
        const rerenderNow = () => {
            sync(); updateSizeLabels(); scheduleHeatmapRender();
        };
        const rerender = () => {
            sync(); updateSizeLabels();
            if (rerenderTimer) clearTimeout(rerenderTimer);
            rerenderTimer = setTimeout(() => { rerenderTimer = 0; scheduleHeatmapRender(); }, 120);
        };
        const bind = (el, evt) => {
            if (!el) return;
            el.addEventListener(evt, evt === 'input' ? rerender : rerenderNow);
        };
        // 数据参数
        [els.hmLog].forEach(el => bind(el, 'change'));
        /* 「按行/列总表达量」勾选框 ⇄ 「顺序来源」下拉框 双向联动：
         *   勾选框改动 → 来源切到 'sum' / 'orig'；下拉框改动 → 勾选框跟随。 */
        const onSortChkChange = (axis) => {
            const chk = axis === 'row' ? els.hmSortRows : els.hmSortCols;
            const h = state.heatmap;
            const v = (chk && chk.checked) ? 'sum' : 'orig';
            if (axis === 'row') h.rowOrderMode = v; else h.colOrderMode = v;
            syncOrderModeUI(axis);
            renderOrderList(axis);
            rerenderNow();
        };
        if (els.hmSortRows) els.hmSortRows.addEventListener('change', () => onSortChkChange('row'));
        if (els.hmSortCols) els.hmSortCols.addEventListener('change', () => onSortChkChange('col'));
        /* 「顺序来源」下拉框：原始顺序（Tab3） / 按总表达量 / 手动拖拽 */
        const onOrderModeChange = (axis) => {
            const sel = axis === 'row' ? els.hmRowOrderMode : els.hmColOrderMode;
            if (!sel) return;
            const h = state.heatmap;
            const v = sel.value;
            if (v === 'manual') {
                renderOrderList(axis);        // 先按旧模式渲染出当前顺序
                ensureManualOrder(axis);     // 再把它固化成手动顺序
            }
            if (axis === 'row') h.rowOrderMode = v; else h.colOrderMode = v;
            syncOrderModeUI(axis);
            renderOrderList(axis);
            rerenderNow();
        };
        if (els.hmRowOrderMode) els.hmRowOrderMode.addEventListener('change', () => onOrderModeChange('row'));
        if (els.hmColOrderMode) els.hmColOrderMode.addEventListener('change', () => onOrderModeChange('col'));
        /* 「重置」：丢弃手动顺序，回到 Tab3 原始顺序 */
        const onOrderReset = (axis) => {
            const h = state.heatmap;
            if (axis === 'row') { h.rowOrder = null; h.rowOrderFp = ''; h.rowOrderMode = 'orig'; }
            else { h.colOrder = null; h.colOrderFp = ''; h.colOrderMode = 'orig'; }
            syncOrderModeUI(axis);
            renderOrderList(axis);
            rerenderNow();
        };
        if (els.hmRowOrderReset) els.hmRowOrderReset.addEventListener('click', () => onOrderReset('row'));
        if (els.hmColOrderReset) els.hmColOrderReset.addEventListener('click', () => onOrderReset('col'));
        // 拖拽调序
        bindOrderListDrag('row');
        bindOrderListDrag('col');
        [els.hmNormZ, els.hmNorm01, els.hmNormNone].forEach(el => bind(el, 'change'));
        // 图形参数
        [['hmCellW', 'input'], ['hmCellH', 'input'],
         ['hmCellBorderOn', 'change'], ['hmCellBorderColor', 'input'], ['hmCellBorderW', 'input'],
         ['hmGradLow', 'input'], ['hmGradMid', 'input'], ['hmGradHigh', 'input'],
         ['hmGradPos', 'change'], ['hmGradW', 'input'], ['hmGradH', 'input'],
         ['hmColLabelsOn', 'change'], ['hmColLabelsPos', 'change']].forEach(([k, evt]) => {
            bind(els[k], evt);
        });
        // 色卡：选非 custom 时立刻把三色 input 改成色卡色，custom 时显示三色 input
        if (els.hmGradPalette) els.hmGradPalette.addEventListener('change', () => {
            const key = els.hmGradPalette.value;
            applyHeatmapPaletteToInputs(key);
            applyGradientPreview();        // 切换后刷新 custom option 预览（虽然 custom 不变，但低/中/高已变）
            rerenderNow();
        });
        // 三色 input 改动：custom 下要刷新 custom option 预览（用三色硬色块显示）
        ['hmGradLow', 'hmGradMid', 'hmGradHigh'].forEach((k) => {
            const el = els[k]; if (el) el.addEventListener('input', applyGradientPreview);
        });
        // 行名
        [['hmRowLabelsMode', 'change'], ['hmRowLabelsSide', 'change']].forEach(([k, evt]) => {
            bind(els[k], evt);
        });
        if (els.hmRowIdentText) els.hmRowIdentText.addEventListener('input', rerender);
        // 聚类（行 / 列 ident line 独立 + 线宽 + 把 ident line 放在行/列名外侧）
        [['hmClusterRows', 'change'], ['hmClusterCols', 'change'],
         ['hmRowClusterIdentOn', 'change'], ['hmRowClusterIdentPos', 'change'], ['hmRowClusterIdentW', 'input'], ['hmRowClusterIdentThick', 'input'],
         ['hmRowClusterOutsideLabels', 'change'],
         ['hmColClusterIdentOn', 'change'], ['hmColClusterIdentPos', 'change'], ['hmColClusterIdentH', 'input'], ['hmColClusterIdentThick', 'input'],
         ['hmColClusterOutsideLabels', 'change']].forEach(([k, evt]) => {
            bind(els[k], evt);
        });
        // 下载
        if (els.hmDrawBtn) els.hmDrawBtn.addEventListener('click', rerenderNow);
        if (els.hmDownloadBtn) els.hmDownloadBtn.addEventListener('click', downloadHeatmapPNG);

        // 首次同步：state → 控件
        const h = state.heatmap;
        migrateOrderModes();                       // 老数据迁移：补上「顺序来源」字段
        if (els.hmLog)          els.hmLog.checked           = !!h.log;
        if (els.hmSortRows)     els.hmSortRows.checked      = (h.rowOrderMode === 'sum');
        if (els.hmSortCols)     els.hmSortCols.checked      = (h.colOrderMode === 'sum');
        if (els.hmRowOrderMode) els.hmRowOrderMode.value    = h.rowOrderMode;
        if (els.hmColOrderMode) els.hmColOrderMode.value    = h.colOrderMode;
        const normEl = document.getElementById('hmNorm' + (h.norm === 'z' ? 'Z' : h.norm === '01' ? '01' : 'None'));
        if (normEl) normEl.checked = true;
        if (els.hmCellW)        els.hmCellW.value           = String(h.cellW);
        if (els.hmCellH)        els.hmCellH.value           = String(h.cellH);
        if (els.hmCellWVal)     els.hmCellWVal.textContent  = String(h.cellW);
        if (els.hmCellHVal)     els.hmCellHVal.textContent  = String(h.cellH);
        if (els.hmCellBorderOn) els.hmCellBorderOn.checked  = !!h.cellBorderOn;
        if (els.hmCellBorderColor) els.hmCellBorderColor.value = h.cellBorderColor;
        if (els.hmCellBorderW)  els.hmCellBorderW.value     = String(h.cellBorderW);
        if (els.hmGradLow)      els.hmGradLow.value         = h.gradLow;
        if (els.hmGradMid)      els.hmGradMid.value         = h.gradMid;
        if (els.hmGradHigh)     els.hmGradHigh.value        = h.gradHigh;
        if (els.hmGradPalette)  els.hmGradPalette.value     = h.gradPalette || 'custom';
        syncGradientCustomBox(h.gradPalette || 'custom');
        applyGradientPreview();            // 注入每个 option 左侧渐变预览条
        if (els.hmGradPos)      els.hmGradPos.value         = h.gradPos;
        if (els.hmGradW)        els.hmGradW.value           = String(h.gradW ?? 12);
        if (els.hmGradH)        els.hmGradH.value           = String(h.gradH ?? 0);
        if (els.hmColLabelsOn)  els.hmColLabelsOn.checked   = !!h.colLabelsOn;
        if (els.hmColLabelsPos) els.hmColLabelsPos.value    = h.colLabelsPos;
        if (els.hmRowLabelsMode)els.hmRowLabelsMode.value   = h.rowLabelsMode;
        if (els.hmRowLabelsSide)els.hmRowLabelsSide.value   = h.rowLabelsSide;
        if (els.hmRowIdentText) els.hmRowIdentText.value    = h.rowIdentText || '';
        if (els.hmRowIdentBox)  els.hmRowIdentBox.hidden    = (h.rowLabelsMode !== 'ident');
        if (els.hmClusterRows)  els.hmClusterRows.checked   = !!h.clusterRows;
        if (els.hmClusterCols)  els.hmClusterCols.checked   = !!h.clusterCols;
        // 聚类状态决定「顺序调整」卡片是否显示（老用户存档里可能已开着聚类）
        updateOrderCardVisibility();
        // 首次渲染调序列表
        renderOrderList('row');
        renderOrderList('col');
        if (els.hmRowClusterIdentOn)    els.hmRowClusterIdentOn.checked    = h.rowClusterIdentOn !== false;
        if (els.hmRowClusterIdentPos)   els.hmRowClusterIdentPos.value     = h.rowClusterIdentPos || 'left';
        if (els.hmRowClusterIdentW)     els.hmRowClusterIdentW.value       = String(h.rowClusterIdentW || 40);
        if (els.hmRowClusterIdentThick) els.hmRowClusterIdentThick.value   = String(h.rowClusterIdentThick ?? 1);
        if (els.hmColClusterIdentOn)    els.hmColClusterIdentOn.checked    = h.colClusterIdentOn !== false;
        if (els.hmColClusterIdentPos)   els.hmColClusterIdentPos.value     = h.colClusterIdentPos || 'top';
        if (els.hmColClusterIdentH)     els.hmColClusterIdentH.value       = String(h.colClusterIdentH || 40);
        if (els.hmColClusterIdentThick) els.hmColClusterIdentThick.value   = String(h.colClusterIdentThick ?? 1);
        if (els.hmRowClusterOutsideLabels)    els.hmRowClusterOutsideLabels.checked    = !!h.rowClusterOutsideLabels;
        if (els.hmColClusterOutsideLabels)    els.hmColClusterOutsideLabels.checked    = !!h.colClusterOutsideLabels;

        // 初始化时按条件同步 outside 复选框的可见性 + 必要时关闭勾选
        const rowOutsideOk = h.clusterRows && h.rowClusterIdentOn
            && h.rowLabelsMode === 'all' && h.rowClusterIdentPos === h.rowLabelsSide;
        if (els.hmRowClusterOutsideLabelsBox) els.hmRowClusterOutsideLabelsBox.hidden = !rowOutsideOk;
        if (!rowOutsideOk) {
            h.rowClusterOutsideLabels = false;
            if (els.hmRowClusterOutsideLabels) els.hmRowClusterOutsideLabels.checked = false;
        }
        const colOutsideOk = h.clusterCols && h.colClusterIdentOn
            && h.colLabelsOn && h.colClusterIdentPos === h.colLabelsPos;
        if (els.hmColClusterOutsideLabelsBox) els.hmColClusterOutsideLabelsBox.hidden = !colOutsideOk;
        if (!colOutsideOk) {
            h.colClusterOutsideLabels = false;
            if (els.hmColClusterOutsideLabels) els.hmColClusterOutsideLabels.checked = false;
        }

        // 初始化 Canvas 交互（在 DOM 加载后调用）
        initCanvasInteraction();
    }
    function syncHeatmapRowIdentBox() {
        if (els.hmRowLabelsMode && els.hmRowIdentBox) {
            els.hmRowIdentBox.hidden = (els.hmRowLabelsMode.value !== 'ident');
        }
    }

    /* 全局 DPI 离屏渲染 → PNG 下载
     *   性能（P3-4）：高 DPI 会显著放大离屏画布，大矩阵下可能 Out of memory，
     *   toBlob 也可能失败。这里按导出预算限幅，并在被降档时明确告知用户。 */
    async function downloadHeatmapPNG() {
        if (!els.heatmapCanvas) return;
        const m = collectHeatmapMatrix();
        if (!m) { toast(CP_I18N.t('analysis.noHeatmapData')); return; }
        const normData = getNormData(m);
        const sortedNorm = applySort(m, normData);
        const layout = computeHeatmapLayout(m);
        const configuredDpi = window.CountPalStorage && typeof window.CountPalStorage.getImageDpi === 'function'
            ? await window.CountPalStorage.getImageDpi()
            : 600;
        const dpi = clampNum(configuredDpi, 72, 600, 600);
        let scale = dpi / 96;
        const measureCtx = document.createElement('canvas').getContext('2d');
        if (!measureCtx) { toast(CP_I18N.t('analysis.exportFail'), 'err'); return; }
        const contentBox = computeContentBox(measureCtx, m, layout, resolveIdentNames(m));
        // 面积随 scale² 增长；按实际内容边界限幅，避免把边距重复计入预算。
        const W = Math.max(1, contentBox.w), H = Math.max(1, contentBox.h);
        const fit = Math.min(
            Math.sqrt(PERF.maxExportPixels / (W * H)),
            (PERF.maxDim * 2) / Math.max(W, H)
        );
        if (scale > fit) scale = Math.max(0.01, fit);
        const effDpi = Math.max(1, Math.round(scale * 96));
        if (effDpi < dpi) {
            console.warn(`[countpal] Export resolution limited: ${dpi}dpi → ${effDpi}dpi (matrix too large)`);
            toast(CP_I18N.t('analysis.exportDpiReduced', { dpi: effDpi }));
        }
        const off = document.createElement('canvas');
        // 导出必须同步画完（toBlob 之后立刻读取像素），所以不走分帧。
        paintHeatmapOn(off, m, layout, scale, sortedNorm, { sync: true, contentBox });
        off.toBlob((blob) => {
            if (!blob) { toast(CP_I18N.t('analysis.exportFail'), 'err'); return; }
            const filename = exportFileName('countpal_heatmap_' + effDpi + 'dpi', 'png');
            window.CountPalStorage.saveBlob(blob, filename).catch((err) => {
                console.error('[heatpal] PNG export failed:', err);
            });
        }, 'image/png');
    }

    console.log('[heatpal] Step 6 (1/2): control bindings / PNG download loaded');

    /* ------------------------------------------------------------
     * Canvas 缩放/平移
     *   性能（P0-3）：过去缩放会按 DPR×zoom 重绘一张高分辨率大图，
     *   zoom=5 时像素面积 ×25 → 必然 Out of memory，且每滚一格都要重绘一次。
     *   现在：缩放交给 CSS transform（瞬时、零重绘、零额外内存）；
     *   停止操作 250ms 后，仅在"是否需要更高分辨率"发生切换时才做一次
     *   受限高清重绘（zoom≥1.5），分辨率仍受性能预算硬上限约束。
     * --------------------------------------------------------- */
    function applyCanvasTransform() {
        const cv = els.heatmapCanvas;
        if (!cv) return;
        const { offsetX, offsetY, scale } = canvasTransform;
        // 先平移再缩放：offset 是屏幕像素，scale 只缩放内容（鼠标锚点可控）
        cv.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
        cv.style.transformOrigin = '0 0';
    }
    function targetRenderScale() {
        if (!cachedLayout) return 1;
        const W = cachedBox ? cachedBox.w : cachedLayout.totalW;
        const H = cachedBox ? cachedBox.h : cachedLayout.totalH;
        return pickRenderScale(W, H, hiResFactor());
    }
    /* 缩放停止后按需做一次受限高清重绘（防抖）。比较实际限幅后的倍率，
     * 达到预算上限时不重复分配同尺寸画布。 */
    function scheduleHiResRedraw() {
        if (hiResTimer) clearTimeout(hiResTimer);
        hiResTimer = setTimeout(() => {
            hiResTimer = 0;
            if (!cachedMatrix || !cachedLayout) return;
            const want = targetRenderScale();
            if (want <= lastPaintScale + 0.02) return;
            redrawAtScale(want);
        }, 250);
    }
    function redrawAtScale(targetScale) {
        if (!cachedMatrix || !cachedLayout) return;
        const cv = els.heatmapCanvas;
        if (!cv) return;
        const scale = Number.isFinite(targetScale) ? targetScale : targetRenderScale();
        // 先画到离屏画布：主画布在整个过程保持旧内容，不会出现「白屏 + 半成品逐帧浮现」。
        // 画完后再在同一任务内一次性换入（设置 width 会清空画布，必须与贴图同帧完成）。
        const off = document.createElement('canvas');
        paintHeatmapOn(off, cachedMatrix, cachedLayout, scale, cachedNorm, {
            onDone: (box) => {
                if (!box) return;
                const ctx = cv.getContext('2d');
                if (!ctx) return;
                cv.width  = Math.max(1, Math.ceil(box.w * scale));
                cv.height = Math.max(1, Math.ceil(box.h * scale));
                if (cv.style) {
                    cv.style.width  = box.w + 'px';
                    cv.style.height = box.h + 'px';
                }
                ctx.drawImage(off, 0, 0);      // 1:1 物理像素贴回
                cachedBox = box;
                lastPaintScale = scale;
                // 自检：有效分辨率 = 实际物理像素 / 屏幕所需物理像素（100% = 完全清晰）
                const dpr = Math.min(window.devicePixelRatio || 1, PERF.dprCap);
                const eff = scale / (dpr * canvasTransform.scale);
                console.info(`[countpal] HiDPI redraw zoom=${canvasTransform.scale.toFixed(2)}× → `
                    + `backing=${scale.toFixed(2)}px/logical px, effective resolution ${(eff * 100).toFixed(0)}%`
                    + `${eff >= 0.98 ? ' (sharp)' : ' (undersampled; export PNG for a high-resolution image)'}`);
                updateZoomUI();
            }
        });
    }
    function updateZoomUI() {
        const btn = document.getElementById('hmZoomValue');
        if (btn) btn.textContent = Math.round(canvasTransform.scale * 100) + '%';
    }
    function initCanvasInteraction() {
        const wrap = document.getElementById('canvasWrap');
        if (!wrap) return;
        const tooltip = document.createElement('div');
        tooltip.className = 'cp-canvas-tooltip';
        tooltip.hidden = true;
        tooltip.setAttribute('role', 'tooltip');
        tooltip.innerHTML = '<div class="cp-canvas-tooltip-title"></div>'
            + '<div class="cp-canvas-tooltip-subtitle"></div>'
            + '<div class="cp-canvas-tooltip-row"><span>Raw value</span><strong></strong></div>'
            + '<div class="cp-canvas-tooltip-row"><span></span><strong></strong></div>';
        wrap.appendChild(tooltip);
        const tooltipTitle = tooltip.querySelector('.cp-canvas-tooltip-title');
        const tooltipSubtitle = tooltip.querySelector('.cp-canvas-tooltip-subtitle');
        const tooltipRows = tooltip.querySelectorAll('.cp-canvas-tooltip-row');
        wrap.style.touchAction = 'none';

        let drag = null;
        let transformRaf = 0;
        let hoverRaf = 0;
        let hoverActive = false;
        let hoverKey = '';
        let hoverX = 0;
        let hoverY = 0;

        function hideTooltip() {
            hoverKey = '';
            tooltip.hidden = true;
        }
        hideCanvasTooltip = function () {
            hoverActive = false;
            hideTooltip();
        };
        function scheduleTransform() {
            if (transformRaf) return;
            transformRaf = requestAnimationFrame(() => {
                transformRaf = 0;
                applyCanvasTransform();
                updateZoomUI();
            });
        }
        function formatValue(value) {
            const number = Number(value);
            if (value == null || value === '' || !Number.isFinite(number)) return 'Missing';
            const abs = Math.abs(number);
            if (abs && (abs >= 1e5 || abs < 1e-3)) return number.toExponential(4);
            return Number(number.toFixed(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });
        }
        function showTooltip(clientX, clientY) {
            const cv = els.heatmapCanvas;
            if (!hoverActive || drag || !cv || !cachedMatrix || !cachedBox || !cachedBox.gridW || !cachedBox.gridH) return;
            const rect = cv.getBoundingClientRect();
            const x = (clientX - rect.left) / canvasTransform.scale;
            const y = (clientY - rect.top) / canvasTransform.scale;
            const rows = cachedMatrix.values.length;
            const cols = cachedMatrix.values[0].length;
            const row = Math.floor((y - cachedBox.bodyY) / (cachedBox.gridH / rows));
            const col = Math.floor((x - cachedBox.bodyX) / (cachedBox.gridW / cols));
            if (row < 0 || row >= rows || col < 0 || col >= cols) {
                hideTooltip();
                return;
            }
            const key = row + ':' + col;
            if (key === hoverKey && !tooltip.hidden) return;
            hoverKey = key;
            tooltipTitle.textContent = cachedMatrix.names[row] || `Row ${row + 1}`;
            tooltipSubtitle.textContent = cachedMatrix.headers[col] || `Column ${col + 1}`;
            tooltipRows[0].querySelector('strong').textContent = formatValue(cachedMatrix.values[row][col]);
            const normRow = cachedNorm && cachedNorm.rows ? cachedNorm.rows[row] : null;
            const h = state.heatmap;
            tooltipRows[1].hidden = !normRow || (h.norm === 'none' && !h.log);
            tooltipRows[1].querySelector('span').textContent = h.norm === 'z'
                ? 'Row Z-score' : (h.norm === '01' ? 'Row 0–1' : 'log2(value + 1)');
            tooltipRows[1].querySelector('strong').textContent = formatValue(normRow ? normRow[col] : null);
            tooltip.hidden = false;
            const wrapRect = wrap.getBoundingClientRect();
            let left = clientX - wrapRect.left + 14;
            let top = clientY - wrapRect.top + 14;
            if (left + tooltip.offsetWidth > wrapRect.width - 8) left = clientX - wrapRect.left - tooltip.offsetWidth - 14;
            if (top + tooltip.offsetHeight > wrapRect.height - 8) top = clientY - wrapRect.top - tooltip.offsetHeight - 14;
            tooltip.style.left = Math.max(8, left) + 'px';
            tooltip.style.top = Math.max(8, top) + 'px';
        }
        function queueTooltip(event) {
            hoverX = event.clientX;
            hoverY = event.clientY;
            hoverActive = true;
            if (hoverRaf) return;
            hoverRaf = requestAnimationFrame(() => {
                hoverRaf = 0;
                showTooltip(hoverX, hoverY);
            });
        }
        function isControlTarget(event) {
            return event.target instanceof Element && !!event.target.closest('.canvas-controls');
        }

        wrap.addEventListener('pointerdown', event => {
            if (isControlTarget(event) || (event.button !== 0 && event.button !== 2)) return;
            event.preventDefault();
            hideCanvasTooltip();
            drag = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                offsetX: canvasTransform.offsetX,
                offsetY: canvasTransform.offsetY
            };
            wrap.setPointerCapture(event.pointerId);
            wrap.classList.add('is-dragging');
        });
        wrap.addEventListener('pointermove', event => {
            if (drag && drag.id === event.pointerId) {
                hideCanvasTooltip();
                canvasTransform.offsetX = drag.offsetX + event.clientX - drag.x;
                canvasTransform.offsetY = drag.offsetY + event.clientY - drag.y;
                scheduleTransform();
                return;
            }
            if (isControlTarget(event)) {
                hideCanvasTooltip();
                return;
            }
            queueTooltip(event);
        });
        function stopDrag(event) {
            if (!drag || drag.id !== event.pointerId) return;
            drag = null;
            wrap.classList.remove('is-dragging');
            if (wrap.hasPointerCapture(event.pointerId)) wrap.releasePointerCapture(event.pointerId);
            if (event.type === 'pointerup' && !isControlTarget(event)) queueTooltip(event);
        }
        wrap.addEventListener('pointerup', stopDrag);
        wrap.addEventListener('pointercancel', stopDrag);
        wrap.addEventListener('lostpointercapture', stopDrag);
        wrap.addEventListener('pointerleave', () => {
            if (!drag) hideCanvasTooltip();
        });
        wrap.addEventListener('contextmenu', event => event.preventDefault());
        wrap.addEventListener('dblclick', event => {
            if (isControlTarget(event)) return;
            hideCanvasTooltip();
            fitToView();
        });
        // 滚轮只更新 transform；高清重绘继续由独立的 250ms 防抖任务按需执行。
        wrap.addEventListener('wheel', event => {
            event.preventDefault();
            hideCanvasTooltip();
            const rect = wrap.getBoundingClientRect();
            const mx = event.clientX - rect.left;
            const my = event.clientY - rect.top;
            const oldScale = canvasTransform.scale;
            const delta = event.deltaY > 0 ? -0.1 : 0.1;
            const newScale = Math.max(0.1, Math.min(5, oldScale + delta));
            const lx = (mx - canvasTransform.offsetX) / oldScale;
            const ly = (my - canvasTransform.offsetY) / oldScale;
            canvasTransform.scale = newScale;
            canvasTransform.offsetX = mx - lx * newScale;
            canvasTransform.offsetY = my - ly * newScale;
            scheduleTransform();
            scheduleHiResRedraw();
        }, { passive: false });
    }
    function setCanvasZoom(scale) {
        canvasTransform.scale = Math.max(0.1, Math.min(5, scale));
        hideCanvasTooltip();
        applyCanvasTransform();
        scheduleHiResRedraw();
        updateZoomUI();
    }
    function resetCanvasView() {
        canvasTransform.scale = 1;
        canvasTransform.offsetX = 0;
        canvasTransform.offsetY = 0;
        hideCanvasTooltip();
        applyCanvasTransform();
        scheduleHiResRedraw();
        updateZoomUI();
    }
    function fitToView() {
        const canvas = els.heatmapCanvas;
        const wrap = canvas && canvas.parentElement;
        if (!canvas || !wrap || !cachedBox) return;
        const wrapRect = wrap.getBoundingClientRect();
        const cw = cachedBox.w, ch = cachedBox.h;
        if (!cw || !ch) return;
        // 计算缩放比例（留 40px padding）
        const scale = Math.max(0.1, Math.min(5,
            Math.min((wrapRect.width - 40) / cw, (wrapRect.height - 40) / ch)));
        canvasTransform.scale = scale;
        // 居中（按缩放后的尺寸计算）
        canvasTransform.offsetX = (wrapRect.width - cw * scale) / 2;
        canvasTransform.offsetY = (wrapRect.height - ch * scale) / 2;
        hideCanvasTooltip();
        applyCanvasTransform();
        scheduleHiResRedraw();
        updateZoomUI();
    }

    console.log('[heatpal] Step 6 (1.5/2): canvas interactions loaded');

    /* ------------------------------------------------------------
     * renderTable hook（让主表变化时自动刷新热图）
     * --------------------------------------------------------- */
    const _origRenderTable = window.renderTable;
    if (typeof _origRenderTable === 'function') {
        let lastHeatmapSig = null;
        window.renderTable = function () {
            const r = _origRenderTable.apply(this, arguments);
            const { updateGoiInfo } = window.cpAnalysisTab3 || {};
            if (updateGoiInfo) updateGoiInfo();
            /* 性能（P3-2）：过去每次表格重绘（翻页 / 排序 / 换算）都会整图重绘热图，
             *   低配机上翻页会明显卡顿。这里改成"脏检查"：
             *   只有热图真正关心的输入（数据值 / GOI 过滤 / 可见样本）发生变化时才重绘。 */
            const sig = heatmapSignature();
            if (sig !== lastHeatmapSig) {
                lastHeatmapSig = sig;
                scheduleHeatmapRender();
            }
            return r;
        };
    }
    /* 热图输入指纹（O(总单元格) 的廉价滚动哈希，无字符串分配） */
    function heatmapSignature() {
        const rows = state.rows || [];
        const header = state.header || [];
        let h = 2166136261 >>> 0;
        const mix = (v) => {
            h = (h ^ (v & 0xffffffff)) >>> 0;
            h = Math.imul(h, 16777619) >>> 0;
        };
        mix(rows.length); mix(header.length);
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            const n = r.length;
            mix(n);
            for (let j = 1; j < n; j++) {           // 第 0 列是行名，不影响热图数值
                const v = r[j];
                const num = typeof v === 'number' ? v : parseFloat(v);
                mix(Number.isFinite(num) ? (Math.round(num * 1000) | 0) : 0x7fffffff);
            }
        }
        // GOI 过滤（null = 不过滤；空集 = 无数据；非空 = 过滤）
        if (state.goiSet) {
            mix(state.goiSet.size + 1);
            state.goiSet.forEach(g => {
                const s = String(g);
                for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
            });
        } else {
            mix(0);
        }
        // 可见样本
        for (let i = 1; i < header.length; i++) mix(isSampleVisible(i) ? 1 : 0);
        return h + ':' + rows.length + 'x' + (rows[0] ? rows[0].length : 0);
    }

    /* ------------------------------------------------------------
     * 暴露给外部（兼容原 countpal-analysis.js 的全局入口）
     * --------------------------------------------------------- */
    window.drawHeatmap = drawHeatmap;
    window.bindHeatmapControls = bindHeatmapControls;
    window.syncHeatmapRowIdentBox = syncHeatmapRowIdentBox;
    window.downloadHeatmapPNG = downloadHeatmapPNG;
    window.setCanvasZoom = setCanvasZoom;
    window.resetCanvasView = resetCanvasView;
    window.fitToView = fitToView;
    window.canvasTransform = canvasTransform;  // 供 HTML onclick 读取当前缩放值

    // cpAnalysis 命名空间（兼容原 API）
    if (!window.cpAnalysis) window.cpAnalysis = {};
    Object.assign(window.cpAnalysis, {
        drawHeatmap,
        downloadHeatmapPNG,
        syncHeatmapRowIdentBox,
        setCanvasZoom,
        resetCanvasView,
        fitToView,
        renderOrderList,   // 供语言切换后重绘排序列表（列表项数量文案是运行时拼接的）
    });

    /* 热图控件绑定：属于 HeatPal 自己的界面，放在本文件；PalInterface 的 main.js 不再调用。 */
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindHeatmapControls);
    } else {
        bindHeatmapControls();
    }

    console.log('[heatpal] Step 6 (2/2): API exposed ✓');

})();
