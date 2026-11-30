/* ============================================================
 * filter.js  ——  FilterPal · GOI 筛选 + 样本筛选
 *
 *  依赖：
 *      - countpal-core.js          state / els / toast / setCardApplied
 *      - countpal-table.js         renderTable / renderHeader / naturalSort
 *      - countpal-analysis-core.js  normName / tokenize / dedupeTokens / esc / isSampleVisible /
 *                                   bindFilterMode / setFilterMode / bindFilterCheckToolbar /
 *                                   bindPasteAutoApply / showFilterNotice / summarizeNotFound
 *
 *  暴露给其他模块：
 *      window.cpAnalysisTab3 = {
 *          rebuildGoiList, rebuildSampleList, updateGoiInfo,
 *          applyGOIFromPaste, applyGOIFromCheck, applyGOIClear,
 *          applySampleFromPaste, applySampleFromCheck, applySampleClear,
 *          isSampleVisible, onDataLoaded
 *      }
 * ============================================================ */
(function () {
    'use strict';

    // 复用 -core.js 的工具
    const { normName: _normName, tokenize: _tokenize, tokenizeGenes: _tokenizeGenes,
            dedupeTokens: _dedupeTokens, esc: _esc,
            buildGeneMatcher: _buildGeneMatcher, matchGene: _matchGene, geneAliasHints: _geneAliasHints,
            isSampleVisible, bindFilterMode, setFilterMode, bindFilterCheckToolbar, bindPasteAutoApply,
            showFilterNotice, summarizeNotFound: _summarizeNotFound } = window.cpAnalysisCore || {};

    /* ============================================================
     * GOI 筛选：state.goiSet = Set<lower>（行名归一后的小写形式）
     *  流程：
     *    1) applyGOIFromPaste()：从粘贴面板读 → tokenize → 匹配 state.rows → 写 state.goiSet
     *    2) applyGOIFromCheck()：从勾选面板读 → 用勾选值写 state.goiSet
     *    3) applyGOIClear()：清空 state.goiSet
     *    4) syncGOIUI()：把 state.goiSet 反射到粘贴框 + 勾选框 + 计数 + 提示
     * ============================================================ */
    function _getRowNames() {
        // unique 行名（保留原始 casing 显示 + 归一 key）
        const seen = new Set();
        const all = [];
        if (!state.rows || !state.rows.length) return all;
        for (const row of state.rows) {
            const nm = String(row[0] == null ? '' : row[0]).trim();
            if (!nm) continue;
            const k = nm.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            all.push(nm);
        }
        all.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        return all;
    }
    function _buildRowNameIndex() {
        // name(lower) -> original name
        const idx = new Map();
        if (!state.rows || !state.rows.length) return idx;
        for (const row of state.rows) {
            const nm = String(row[0] == null ? '' : row[0]).trim();
            if (!nm) continue;
            const k = nm.toLowerCase();
            if (!idx.has(k)) idx.set(k, nm);
        }
        return idx;
    }
    function applyGOIFromPaste(announce) {
        if (!state.rows || !state.rows.length) { toast(CP_I18N.t('analysis.loadDataForGoi')); return; }
        // 基因专用切分：兼容 R 风格 c("A","B") / ("A","B") / "A","B"
        const raw = _tokenizeGenes(els.goiText && els.goiText.value);
        const tokens = _dedupeTokens(raw);
        // 找匹配：精确 → 去杠归一(PD-L1 ≈ PDL1) → 别名对照表(PDL1 ↔ CD274)
        const matcher = _buildGeneMatcher(_getRowNames());
        const aliasIndex = (window.cpGeneAliases && window.cpGeneAliases.index) || null;
        const matchedNames = [];
        const notFound = [];
        const missDisplay = [];
        for (const t of tokens) {
            const r = _matchGene(t, matcher, aliasIndex);
            if (r && r.name) {
                matchedNames.push(r.name);
            } else {
                notFound.push(t);
                const hints = _geneAliasHints(t, aliasIndex);
                if (hints.length) {
                    missDisplay.push(CP_I18N.t('goi.aliasHintFmt', { name: t, aliases: hints.join(' / ') }));
                } else if (r && r.how === 'ambiguous' && r.candidates && r.candidates.length) {
                    missDisplay.push(CP_I18N.t('goi.ambiguousFmt', { name: t, cands: r.candidates.join(' / ') }));
                } else {
                    missDisplay.push(t);
                }
            }
        }
        if (!tokens.length) {
            state.goiSet = null;
            state.goiInputText = '';
        } else {
            state.goiSet = new Set(matchedNames.map(_normName));
            // 保留用户原始输入（回填时不被替换成数据里的行名，未命中的项也不会丢）
            state.goiInputText = (els.goiText && els.goiText.value) || '';
        }
        syncGOIUI();
        // 提示：未在数据中找到的项（与样本卡片对称）
        const card = cardEls && cardEls.goi;
        const notice = card && card.querySelector('.filter-notice');
        if (notFound.length) {
            showFilterNotice(notice, _summarizeNotFound(missDisplay), 'warn');
        } else {
            showFilterNotice(notice, '');
        }
        if (announce) {
            if (!tokens.length) toast(CP_I18N.t('goi.cleared'));
            else if (matchedNames.length === tokens.length)
                toast(CP_I18N.t('goi.appliedAllFmt', { n: tokens.length }), 'ok');
            else
                toast(CP_I18N.t('goi.appliedMissFmt', { hit: matchedNames.length, miss: notFound.length }), 'warn');
        }
    }
    function applyGOIFromCheck() {
        if (!state.rows || !state.rows.length) return;
        const checked = els.goiList
            ? Array.from(els.goiList.querySelectorAll('input:checked')).map(cb => cb.value)
            : [];
        const tokens = _dedupeTokens(checked);
        // 「全部勾选 = 不过滤」与样本列的 applySampleFromCheck 语义对称：
        //   否则在 list 截断到 200 行时，「全选 + 取消一个 + 重新勾上」会把
        //   state.goiSet 收敛成"只含前 200 行"的 set，反而把第 201+ 行隐藏了。
        const visibleCount = els.goiList
            ? els.goiList.querySelectorAll('input[type=checkbox]').length : 0;
        if (tokens.length && tokens.length >= visibleCount) {
            state.goiSet = null;
        } else {
            state.goiSet = tokens.length ? new Set(tokens.map(_normName)) : null;
        }
        state.goiInputText = '';   // 勾选模式：粘贴框改由行名回填
        syncGOIUI();
        setGOINotice(''); // 切换到勾选模式后清掉粘贴时的「未命中」提示
    }
    function applyGOIClear() {
        state.goiSet = null;
        state.goiInputText = '';
        syncGOIUI();
        setGOINotice('');
        toast(CP_I18N.t('goi.cleared'));
    }
    /* 把 state.goiSet 反射到粘贴框 + 勾选框 + 计数 + 卡片 applied 态
     *   · notice（底部小提示）由调用方管理：粘贴应用完后单独写、勾选/清空时清空。
     *     这样既保证「未命中」的小提示能保留下来，又能在勾选/清空时被覆盖。 */
    function syncGOIUI() {
        const sel = state.goiSet || new Set();
        // 粘贴面板：优先回填「用户原始输入」（保留别名写法与未命中的项，不会被替换掉）；
        // 没有原始输入时（勾选模式 / 老存档）才用数据里的真实行名拼
        if (els.goiText) {
            let next = '';
            if (state.goiInputText) {
                next = state.goiInputText;
            } else if (sel.size) {
                const idx = _buildRowNameIndex();
                const items = [];
                for (const k of sel) {
                    items.push(idx.get(k) || k);
                }
                next = items.join('\n');
            }
            if (els.goiText.value !== next) els.goiText.value = next;
        }
        // 勾选面板
        syncGoiChecks();
        // 计数
        updateGoiInfo();
        setCardApplied('goi', !!state.goiSet);
        state.page = 0;
        renderTable();
    }
    /** 设置或清空 GOI 卡的 notice（applyGOIFromPaste / applyGOIClear / applyGOIFromCheck 复用） */
    function setGOINotice(text, kind) {
        const card = cardEls && cardEls.goi;
        const notice = card && card.querySelector('.filter-notice');
        showFilterNotice(notice, text || '', kind);
    }
    /* 用 state.goiSet 同步勾选面板的 checkbox（已被 syncGOIUI 包含；保留为独立 API） */
    function syncGoiChecks() {
        if (!els.goiList) return;
        // state.goiSet === null = "未启用筛选、全部通过" → 勾选面板全部默认勾选
        //   （与 rebuildSampleList / applySampleFromCheck 的「全选 = 不过滤」语义对称）
        const sel = state.goiSet || new Set(
            _getRowNames().map(_normName)
        );
        els.goiList.querySelectorAll('input[type=checkbox]').forEach(cb => {
            cb.checked = sel.has(cb.value.toLowerCase());
        });
    }
    /* 重建 GOI 勾选列表（数据变化 / 搜索时调用） */
    function rebuildGoiList() {
        if (!els.goiList) return;
        els.goiList.innerHTML = '';
        if (!state.rows || !state.rows.length) {
            els.goiList.innerHTML = `<div class="hint" style="padding:6px 4px">${CP_I18N.t('goi.emptyData')}</div>`;
            return;
        }
        const all = _getRowNames();
        const filter = (els.goiListSearch && els.goiListSearch.value || '').toLowerCase().trim();
        const filtered = filter ? all.filter(n => n.toLowerCase().includes(filter)) : all;
        const max = 200;
        const shown = filtered.slice(0, max);
        if (!shown.length) {
            els.goiList.innerHTML = `<div class="hint" style="padding:6px 4px">${CP_I18N.t('common.noMatch')}</div>`;
            return;
        }
        // state.goiSet === null = "未启用筛选、全部通过" → 可见的 checkbox 全部默认勾选
        //   这样从粘贴模式切到勾选模式时，呈现的就是"全部通过"的样子（与样本列对称）
        const selected = state.goiSet || new Set(all.map(_normName));
        const frag = document.createDocumentFragment();
        shown.forEach(nm => {
            const row = document.createElement('label');
            row.className = 'filter-check-item';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.value = nm;
            cb.checked = selected.has(nm.toLowerCase());
            cb.addEventListener('change', () => applyGOIFromCheck());
            const sp = document.createElement('span');
            sp.className = 'fc-name';
            sp.textContent = nm;
            row.appendChild(cb); row.appendChild(sp);
            frag.appendChild(row);
        });
        els.goiList.appendChild(frag);
        if (filtered.length > max) {
            const more = document.createElement('div');
            more.className = 'hint';
            more.style.cssText = 'padding:5px 6px; font-size:11.5px; color:var(--muted); margin-top:2px;';
            more.textContent = (window.CP_I18N && CP_I18N.t)
                ? CP_I18N.t('goi.listMoreFmt', { max: max, total: filtered.length })
                : `Showing the first ${max} / ${filtered.length}; use the search box above to filter`;
            els.goiList.appendChild(more);
        }
    }
    function updateGoiInfo() {
        if (!els.goiInfo) return;
        if (!state.goiSet || !state.goiSet.size) { els.goiInfo.textContent = CP_I18N.t('process.disabled'); return; }
        let hit = 0;
        for (const row of state.rows) {
            if (state.goiSet.has(_normName(row[0]))) hit++;
        }
        els.goiInfo.textContent = (window.CP_I18N && CP_I18N.t)
            ? CP_I18N.t('goi.summaryFmt', { n: state.goiSet.size, m: hit })
            : `${state.goiSet.size} selected · ${hit} rows matched`;
    }

    /* ============================================================
     * 样本筛选：state.sampleMask = Set<colIdx>（0 / 长度列不参与）
     *  流程与 GOI 对称：applySampleFromPaste / applySampleFromCheck / applySampleClear
     * ============================================================ */
    function displayColName(i) {
        if (!state.header || !state.header.length) return '';
        return state.header[i] || `col ${i}`;
    }
    function getSampleColumns() {
        const cols = [];
        if (!state.header || !state.header.length) return cols;
        for (let i = 1; i < state.header.length; i++) {
            cols.push({
                idx: i,
                name: displayColName(i),
                header: state.header[i],
                genLen: !!(state.geneLenCols && state.geneLenCols.has(i)),
            });
        }
        return cols;
    }
    function applySampleFromPaste(announce) {
        if (!state.header || !state.header.length) { toast(CP_I18N.t('analysis.loadDataForSample')); return; }
        const raw = _tokenize(els.sampleListText && els.sampleListText.value);
        const tokens = _dedupeTokens(raw);
        // 按显示名匹配（大小写不敏感）
        const cols = getSampleColumns();
        const byName = new Map();   // lower name -> {idx, genLen}
        for (const c of cols) byName.set(c.name.toLowerCase(), c);
        const matchedIdx = new Set();
        const notFound = [];
        for (const t of tokens) {
            const c = byName.get(t.toLowerCase());
            if (c) matchedIdx.add(c.idx);
            else notFound.push(t);
        }
        if (!tokens.length) {
            state.sampleMask = null;     // 空 = 全选
        } else {
            state.sampleMask = matchedIdx; // 用户列出的 = 保留；其它列会被隐藏
        }
        syncSampleUI();
        // 提示
        const card = cardEls && cardEls.sample;
        const notice = card && card.querySelector('.filter-notice');
        if (notFound.length) {
            showFilterNotice(notice, _summarizeNotFound(notFound), 'warn');
        } else {
            showFilterNotice(notice, '');
        }
        if (announce) {
            if (!tokens.length) toast(CP_I18N.t('analysis.allRestored'));
            else if (matchedIdx.size === tokens.length) toast(CP_I18N.t('analysis.samplesAppliedFmt', { n: matchedIdx.size }), 'ok');
            else toast(CP_I18N.t('analysis.samplesMissFmt', { n: matchedIdx.size, miss: notFound.length }), 'warn');
        }
    }
    function applySampleFromCheck() {
        if (!state.header || !state.header.length) return;
        const cols = getSampleColumns();
        if (!cols.length) { state.sampleMask = null; syncSampleUI(); return; }
        const totalCols = cols.length;
        // 全部勾选 = 视为不过滤
        const checked = els.sampleList
            ? els.sampleList.querySelectorAll('input:checked') : [];
        const mask = new Set();
        checked.forEach(cb => mask.add(Number(cb.value)));
        if (mask.size >= totalCols) state.sampleMask = null;
        else state.sampleMask = mask;
        syncSampleUI();
    }
    function applySampleClear() {
        if (!state.header || !state.header.length) return;
        // 「清空」= 一个都不勾（全部从主表 / 热图中移除）
        state.sampleMask = new Set();
        syncSampleUI();
        // 提示
        const card = cardEls && cardEls.sample;
        const notice = card && card.querySelector('.filter-notice');
        showFilterNotice(notice, CP_I18N.t('analysis.clearedNotice'), 'info');
        toast(CP_I18N.t('analysis.cleared'));
    }
    function syncSampleUI() {
        const cols = getSampleColumns();
        const totalCols = cols.length;
        // 勾选面板
        if (els.sampleList) {
            const checkedSet = (state.sampleMask == null)
                ? new Set(cols.map(c => c.idx))
                : state.sampleMask;
            els.sampleList.querySelectorAll('input[type=checkbox]').forEach(cb => {
                cb.checked = checkedSet.has(Number(cb.value));
            });
        }
        // 粘贴面板：保留匹配到的列名（用当前 state.sampleMask 决定）
        if (els.sampleListText) {
            const chosen = (state.sampleMask == null)
                ? cols
                : cols.filter(c => state.sampleMask.has(c.idx));
            const next = chosen.map(c => c.name).join('\n');
            if (els.sampleListText.value !== next) els.sampleListText.value = next;
        }
        // 计数
        if (els.sampleCount) {
            const vis = (state.sampleMask == null) ? totalCols : state.sampleMask.size;
            // 区分 zh / en：中文自带"列"单位，英文用 colCountFmt2
            els.sampleCount.textContent = (CP_I18N.getLang && CP_I18N.getLang() === 'en')
                ? CP_I18N.t('common.colCountFmt2', { v: vis, t: totalCols })
                : CP_I18N.t('common.colCountFmt',  { v: vis, t: totalCols });
        }
        setCardApplied('sample', state.sampleMask != null);
        state.page = 0;
        // 关键：列筛选会影响表头列集合（未勾选列要连表头一起隐藏），
        //   renderTable 不重绘 thead，必须再调一次 renderHeader 才能让列名和数据对齐。
        if (typeof renderHeader === 'function') renderHeader();
        renderTable();
    }
    function rebuildSampleList() {
        if (!els.sampleList) return;
        els.sampleList.innerHTML = '';
        const cols = getSampleColumns();
        if (!cols.length) {
            els.sampleList.innerHTML = `<div class="hint" style="padding:6px 4px">${CP_I18N.t('sample.emptyData')}</div>`;
            if (els.sampleCount) els.sampleCount.textContent = (CP_I18N.getLang && CP_I18N.getLang() === 'en')
                ? CP_I18N.t('common.colCountFmt3', { v: 0, t: 0 }) + ' columns'
                : CP_I18N.t('common.colCountFmt',  { v: 0, t: 0 });
            return;
        }
        // 按样本名自然排序
        cols.sort((a, b) => naturalSort(a.name, b.name));
        const checkedSet = (state.sampleMask == null)
            ? new Set(cols.map(c => c.idx))
            : state.sampleMask;
        const frag = document.createDocumentFragment();
        cols.forEach(c => {
            const row = document.createElement('label');
            row.className = 'filter-check-item' + (c.genLen ? ' is-genlen' : '');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.value = String(c.idx);
            cb.checked = checkedSet.has(c.idx);
            cb.addEventListener('change', () => applySampleFromCheck());
            const sp = document.createElement('span');
            sp.className = 'fc-name';
            sp.textContent = c.name + (c.genLen ? ('  ·  [' + CP_I18N.t('len.geneLenColShort') + ']') : '');
            row.appendChild(cb); row.appendChild(sp);
            frag.appendChild(row);
        });
        els.sampleList.appendChild(frag);
        if (els.sampleCount) {
            const tot = cols.length;
            const vis = (state.sampleMask == null) ? tot : state.sampleMask.size;
            els.sampleCount.textContent = (CP_I18N.getLang && CP_I18N.getLang() === 'en')
                ? CP_I18N.t('common.colCountFmt2', { v: vis, t: tot })
                : CP_I18N.t('common.colCountFmt',  { v: vis, t: tot });
        }
        // 不主动覆盖粘贴面板：syncSampleUI 会处理
    }
    /* isSampleVisible 已在 countpal-analysis-core.js 中提供（FilterPal 与 HeatPal 共用） */

    /* ============================================================
     * 数据加载后初始化（切换数据时清空 GOI / 样本筛选）
     * ============================================================ */
    function onDataLoaded() {
        // 切换数据后：清掉旧 GOI / 样本筛选（避免与新基因集合不匹配）
        state.goiSet = null;
        state.goiInputText = '';
        state.sampleMask = null;
        if (els.goiText) els.goiText.value = '';
        if (els.sampleListText) els.sampleListText.value = '';
        if (els.goiListSearch) els.goiListSearch.value = '';
        if (els.sampleSearch) els.sampleSearch.value = '';
        // 清空两个卡片的 notice
        const goiCard = cardEls && cardEls.goi;
        const sampleCard = cardEls && cardEls.sample;
        if (goiCard) {
            const n = goiCard.querySelector('.filter-notice');
            if (n) { n.hidden = true; n.innerHTML = ''; n.className = 'filter-notice'; }
        }
        if (sampleCard) {
            const n = sampleCard.querySelector('.filter-notice');
            if (n) { n.hidden = true; n.innerHTML = ''; n.className = 'filter-notice'; }
        }
        updateGoiInfo();
        rebuildGoiList();
        rebuildSampleList();
    }

    /* ============================================================
     * 暴露接口
     * ============================================================ */
    /* =====================================================================
     * FilterPal · 样本卡 / GOI 卡的控件绑定
     * 属于 FilterPal 自己的界面，绑定放在本文件；PalInterface 的 main.js 不再调用工具函数。
     * ================================================================== */
    function bindFilterEvents() {
        // 统一 .filter-card 框架：每个卡片右上角 [粘贴] / [勾选] 小开关；
        // 勾选面板顶部有【全选 / 全不选 / 反选】工具条；
        // 粘贴面板失焦或 Ctrl/Cmd+Enter 自动应用。
        //   - 样本卡片：第 1 步，默认勾选
        //   - GOI 卡片  ：第 2 步，默认粘贴
        const sampleCard = cardEls && cardEls.sample;
        const goiCard    = cardEls && cardEls.goi;
        if (sampleCard) {
            bindFilterMode(sampleCard, mode => {
                if (mode === 'check') rebuildSampleList();
            });
            setFilterMode(sampleCard, sampleCard.dataset.defaultMode || 'check');
        }
        if (goiCard) {
            bindFilterMode(goiCard, mode => {
                // 切到勾选面板时重建勾选列表（按当前搜索过滤刷新）
                if (mode === 'check') rebuildGoiList();
            });
            setFilterMode(goiCard, goiCard.dataset.defaultMode || 'paste');
        }

        // 勾选面板工具条（全选 / 全不选 / 反选）：两个卡片各一份，行为完全一致
        bindFilterCheckToolbar(sampleCard, els.sampleList, applySampleFromCheck);
        bindFilterCheckToolbar(goiCard,    els.goiList,    applyGOIFromCheck);

        // 粘贴面板：失焦 / Ctrl+Enter 自动应用；空内容时清空筛选（与手动「清空」一致）
        bindPasteAutoApply(els.sampleListText, applySampleFromPaste, applySampleClear);
        bindPasteAutoApply(els.goiText,        applyGOIFromPaste,    applyGOIClear);

        // 公共按钮：应用 / 清空
        if (els.goiApplyBtn)    els.goiApplyBtn.addEventListener('click',    () => applyGOIFromPaste(true));
        if (els.goiClearBtn)    els.goiClearBtn.addEventListener('click',    () => applyGOIClear());
        if (els.sampleApplyBtn) els.sampleApplyBtn.addEventListener('click', () => applySampleFromPaste(true));
        if (els.sampleClearBtn) els.sampleClearBtn.addEventListener('click', () => applySampleClear());

        // 勾选列表搜索框（实时过滤）：两个卡片各一份
        if (els.goiListSearch) els.goiListSearch.addEventListener('input', () => rebuildGoiList());
        if (els.sampleSearch)  els.sampleSearch.addEventListener('input',  () => rebuildSampleList());
    }

    // 页面就绪后自动绑定
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindFilterEvents);
    } else {
        bindFilterEvents();
    }

    window.cpAnalysisTab3 = {
        rebuildGoiList,
        rebuildSampleList,
        updateGoiInfo,
        applyGOIFromPaste,
        applyGOIFromCheck,
        applyGOIClear,
        applySampleFromPaste,
        applySampleFromCheck,
        applySampleClear,
        isSampleVisible,
        onDataLoaded,
    };

    // 保留全局入口（向后兼容 countpal-main.js）
    window.applyGOIFromPaste = applyGOIFromPaste;
    window.applyGOIFromCheck = applyGOIFromCheck;
    window.applyGOIClear = applyGOIClear;
    window.applySampleFromPaste = applySampleFromPaste;
    window.applySampleFromCheck = applySampleFromCheck;
    window.applySampleClear = applySampleClear;
    window.updateGoiInfo = updateGoiInfo;
    window.rebuildSampleList = rebuildSampleList;
    window.rebuildGoiList = rebuildGoiList;
    // 旧 setSampleMask 入口已并入 applySampleFromPaste/Check/Clear；保留别名避免外部误用
    window.setSampleMask = function (what) {
        if (what === 'all') applySampleFromPaste(true);
        else applySampleClear();
    };
})();
