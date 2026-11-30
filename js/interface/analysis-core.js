/* ============================================================
 * countpal-analysis-core.js  ——  分析模块共享工具
 *
 *  依赖：无（纯工具函数，供 -tab3 / -tab4 使用）
 *
 *  暴露给其他模块：
 *      window.cpAnalysisCore = {
 *          normName, tokenize, dedupeTokens, esc,
 *          bindFilterMode, setFilterMode, bindFilterCheckToolbar,
 *          bindPasteAutoApply, showFilterNotice, summarizeNotFound
 *      }
 * ============================================================ */
(function () {
    'use strict';

    /* ------------------------------------------------------------
     * 共享工具 —— 行名归一：小写 + trim
     * --------------------------------------------------------- */
    function _normName(s) {
        return String(s == null ? '' : s).toLowerCase().trim();
    }
    /* 统一 token 切分：换行 / 半角逗号 / 全角逗号 / 空格 / Tab / 连续空白 都算分隔符
     * 另外兼容 R 风格写法：
     *     c("A","B")   list("A", "B")   ("A","B")   "A","B"
     * 处理方式：
     *   1) 把 list 的 c( / C( / list( 前缀降级成普通左括号
     *   2) 切分后逐个 token 去掉引号（" ' `）
     *   3) 去掉 token 开头残留的 c( / C( / list(
     * 注意：括号本身保留（样本名可能含括号，如 "Sample (1)"），
     *       基因路径另有更激进的 _tokenizeGenes。 */
    function _tokenize(text) {
        if (text == null) return [];
        let s = String(text);
        // R 风格 list 前缀 → 普通左括号
        s = s.replace(/\b(?:c|C|list)\s*\(/g, '(');
        return s
            .split(/[\s,，\t]+/)
            .map(x => x
                .replace(/["'`]/g, '')          // 去引号
                .replace(/^(?:c|C|list)\s*\(/, '')  // 去残留的 c( 前缀
                .trim())
            .filter(Boolean);
    }
    /* 基因专用切分：在 _tokenize 基础上再去掉 token 首尾的成对括号
     *   ("GENE1","GENE2")  →  GENE1, GENE2
     *   c("GENE1","GENE2") →  GENE1, GENE2
     * 基因名不含括号，所以这里可以放心剥掉。 */
    function _tokenizeGenes(text) {
        return _tokenize(text).map(x => x
            .replace(/^[\(\[\{]+/, '')        // 去开头括号
            .replace(/[\)\]\}]+$/, '')        // 去结尾括号
            .trim())
            .filter(Boolean);
    }
    /* 别名归一化 key：去所有非字母数字字符 + 大写
     *   PD-L1 / PDL1 / pdl 1 → PDL1      IL-6 / IL6 → IL6
     *   HLA-DR / HLADR       → HLADR      */
    function _aliasKey(s) {
        return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]+/g, '');
    }
    /* 按小写归一去重，保留第一次出现的原始大小写 */
    function _dedupeTokens(tokens) {
        const seen = new Set();
        const out = [];
        for (const t of tokens) {
            const k = t.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(t);
        }
        return out;
    }
    function _esc(s) {
        return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    /* ------------------------------------------------------------
     * 统一筛选卡片（GOI / 样本 共用框架）
     *  - 卡片顶部 .filter-mode：[粘贴] [勾选] 分段切换
     *  - .filter-pane（paste / check）根据 mode 切换显示
     *  - .filter-actions 底部 [应用] [清空] …… 计数
     *  - .filter-notice 底部小提示（找不到的项等）
     * --------------------------------------------------------- */
    /* mode 切换：处理视觉 + 触发回调（让各卡同步数据到新面板） */
    function bindFilterMode(cardEl, onChange) {
        if (!cardEl) return;
        const opts = cardEl.querySelectorAll('.mode-opt');
        opts.forEach(opt => {
            opt.addEventListener('click', () => {
                const mode = opt.dataset.mode;
                opts.forEach(o => {
                    const active = (o === opt);
                    o.classList.toggle('is-active', active);
                    o.setAttribute('aria-selected', active ? 'true' : 'false');
                });
                cardEl.querySelectorAll('.filter-pane').forEach(p => {
                    p.hidden = (p.dataset.pane !== mode);
                });
                onChange && onChange(mode);
            });
        });
    }
    function setFilterMode(cardEl, mode) {
        if (!cardEl) return;
        const opt = cardEl.querySelector(`.mode-opt[data-mode="${mode}"]`);
        if (opt) opt.click();
    }
    /* 勾选面板顶部小工具条（[全选] / [全不选] / [反选]）：
     *   只作用于当前面板内「可见」的 checkbox（搜索过滤后 / 列表上限内的那批）。
     *   操作完成后调用 applyFromCheck 让同步流程继续走（更新 state + UI）。 */
    function bindFilterCheckToolbar(cardEl, checkboxContainer, applyFromCheck) {
        if (!cardEl || !checkboxContainer || typeof applyFromCheck !== 'function') return;
        const buttons = cardEl.querySelectorAll('[data-tool-act]');
        buttons.forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.dataset.toolAct;
                const boxes = Array.from(checkboxContainer.querySelectorAll('input[type=checkbox]'));
                if (!boxes.length) return;
                if (act === 'all') {
                    boxes.forEach(cb => { cb.checked = true; });
                } else if (act === 'none') {
                    boxes.forEach(cb => { cb.checked = false; });
                } else if (act === 'inv') {
                    boxes.forEach(cb => { cb.checked = !cb.checked; });
                }
                applyFromCheck();
            });
        });
    }
    /* 粘贴面板：失焦或 Ctrl/Cmd+Enter 自动应用；空内容则清空。 */
    function bindPasteAutoApply(textarea, applyFromPaste, clearFn) {
        if (!textarea) return;
        textarea.addEventListener('blur', () => {
            if (textarea.value.trim()) applyFromPaste(false);
            else if (typeof clearFn === 'function') clearFn();
        });
        textarea.addEventListener('keydown', e => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                applyFromPaste(true);
            }
        });
    }
    /* 在卡片底部显示 / 清除小提示；kind: 'warn' (默认) / 'info' */
    function showFilterNotice(noticeEl, text, kind) {
        if (!noticeEl) return;
        if (!text) {
            noticeEl.hidden = true;
            noticeEl.innerHTML = '';
            noticeEl.className = 'filter-notice';
            return;
        }
        noticeEl.hidden = false;
        noticeEl.className = 'filter-notice is-' + (kind || 'warn');
        // 允许外部传 HTML（含 <span class="fn-list">…</span>），否则用 textContent
        if (/<[a-z]/i.test(text)) noticeEl.innerHTML = text;
        else noticeEl.textContent = text;
    }
    /* 把一堆 token 在 notFound 列表中截断：>8 个时只列前 8 + 「等 N 个」 */
    function _summarizeNotFound(list, max = 8) {
        if (!list || !list.length) return '';
        var I = window.CP_I18N;
        var t = I ? I.t.bind(I) : function (k) { return k; };
        var label = t('goi.notFoundLabelFmt', { n: list.length });
        var dotSep = t('common.dunhao');                          // 中文「、」 / EN ', '
        if (list.length <= max) {
            return '<span class="fn-label">' + label + '</span><span class="fn-list">' +
                list.map(s => _esc(s)).join(dotSep) + '</span>';
        }
        const head = list.slice(0, max).map(s => _esc(s)).join(dotSep);
        return '<span class="fn-label">' + label + '</span><span class="fn-list">' +
            head + ' ' + t('goi.notFoundTruncFmt', { n: list.length }) + '</span>';
    }

    /* ------------------------------------------------------------
     * 基因名匹配器 —— 三层匹配（自上而下，先精确再宽松）
     *   1) 精确（忽略大小写）        "CD274"  → 数据里的 CD274
     *   2) 去杠归一（唯一命中才采纳） "PD-L1"  → 数据里的 PDL1
     *   3) 别名对照表（双向）         "PDL1"  → 数据里的 CD274
     * 依赖 window.cpGeneAliases（js/countpal-gene-aliases.js）。
     * --------------------------------------------------------- */
    function _buildGeneMatcher(rowNames) {
        const exact = new Map();   // lower      -> 原始行名
        const norm  = new Map();   // aliasKey   -> [原始行名...]（>1 个说明有歧义）
        for (const nm of (rowNames || [])) {
            const name = String(nm == null ? '' : nm).trim();
            if (!name) continue;
            const lower = name.toLowerCase();
            if (!exact.has(lower)) exact.set(lower, name);
            const k = _aliasKey(name);
            if (k) {
                let arr = norm.get(k);
                if (!arr) { arr = []; norm.set(k, arr); }
                if (arr.indexOf(name) < 0) arr.push(name);
            }
        }
        return { exact: exact, norm: norm };
    }
    /* 用 matcher + 别名索引匹配一个 token；返回 {name, how, via} 或 null */
    function _matchGene(token, matcher, aliasIndex) {
        const raw = String(token == null ? '' : token).trim();
        if (!raw) return null;
        // 1) 精确
        const e = matcher.exact.get(raw.toLowerCase());
        if (e) return { name: e, how: 'exact' };
        const key = _aliasKey(raw);
        if (!key) return null;
        // 2) 去杠归一（唯一才采纳）
        const own = matcher.norm.get(key);
        if (own && own.length === 1) return { name: own[0], how: 'norm' };
        // 3) 别名对照表（索引结构：aliasKey → { sym, names[] }）
        const grp = (aliasIndex && aliasIndex.get(key)) || null;
        if (!grp) {
            return own ? { name: null, how: 'ambiguous', candidates: own.slice() } : null;
        }
        const sym = grp.sym;                           // 该组的官方符号，优先
        const es = matcher.exact.get(sym.toLowerCase());
        if (es) return { name: es, how: 'alias', via: sym };
        const ns = matcher.norm.get(_aliasKey(sym));
        if (ns && ns.length === 1) return { name: ns[0], how: 'alias', via: sym };
        const hits = [];
        for (const m of grp.names) {
            if (_aliasKey(m) === key) continue;
            const em = matcher.exact.get(m.toLowerCase());
            if (em) { if (hits.indexOf(em) < 0) hits.push(em); continue; }
            const n2 = matcher.norm.get(_aliasKey(m));
            if (n2) for (const h of n2) if (hits.indexOf(h) < 0) hits.push(h);
        }
        if (hits.length === 1) return { name: hits[0], how: 'alias' };
        if (hits.length > 1)  return { name: null, how: 'ambiguous', candidates: hits };
        return null;
    }
    /* 未命中时给出「同组的其它叫法」，用于提示用户 */
    function _geneAliasHints(token, aliasIndex, max) {
        const key = _aliasKey(token);
        const grp = (aliasIndex && aliasIndex.get(key)) || null;
        if (!grp) return [];
        const lim = max || 3;
        const out = [];
        for (const m of grp.names) {
            if (_aliasKey(m) === key) continue;
            if (out.indexOf(m) < 0) out.push(m);
            if (out.length >= lim) break;
        }
        return out;
    }

    /* ------------------------------------------------------------
     * 样本列可见性（FilterPal 与 HeatPal 共用）
     *  - colIdx === 0 是行名列，永远可见
     *  - state.sampleMask 为 null 表示未做筛选（全部可见）
     * --------------------------------------------------------- */
    function _isSampleVisible(colIdx) {
        if (colIdx === 0) return true;
        if (typeof state === 'undefined' || !state || state.sampleMask == null) return true;
        return state.sampleMask.has(colIdx);
    }

    /* ------------------------------------------------------------
     * 暴露接口
     * --------------------------------------------------------- */
    window.cpAnalysisCore = {
        normName: _normName,
        tokenize: _tokenize,
        tokenizeGenes: _tokenizeGenes,
        aliasKey: _aliasKey,
        buildGeneMatcher: _buildGeneMatcher,
        matchGene: _matchGene,
        geneAliasHints: _geneAliasHints,
        dedupeTokens: _dedupeTokens,
        esc: _esc,
        isSampleVisible: _isSampleVisible,
        bindFilterMode,
        setFilterMode,
        bindFilterCheckToolbar,
        bindPasteAutoApply,
        showFilterNotice,
        summarizeNotFound: _summarizeNotFound,
    };

    // 向后兼容：挂载到全局（让 countpal-main.js 里的 bindFilterMode() 调用不报错）
    window.bindFilterMode = bindFilterMode;
    window.setFilterMode = setFilterMode;
    window.bindFilterCheckToolbar = bindFilterCheckToolbar;
    window.bindPasteAutoApply = bindPasteAutoApply;
    window.showFilterNotice = showFilterNotice;

    console.log('[countpal-analysis-core] shared utilities + filter framework loaded ✓');

})();
