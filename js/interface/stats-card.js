/* =====================================================================
 * CountPal —— PalInterface · 统计概览卡片（Summary stats）
 *
 * 所有 interface 底层的工具共用这一张卡片：
 *   · 卡片内容（圆点 + 标题 + 统计格）由这里统一生成，页面只留一个空占位；
 *   · 显隐由这里决定：没有数据就不显示，有数据才显示；
 *   · 数字随数据变化由这里刷新，工具只负责把数字交过来。
 *
 * 页面写法（占位元素必须是空的，内容由本模块生成）：
 *   <div class="panel timeline-card" id="statsCard" data-stats-card></div>
 *
 * PalInterface用法：
 *   CPStatsCard.mountAll();                        // 挂载页面里所有 [data-stats-card]
 *   CPStatsCard.setStats([rows, cols, cells]);      // 刷新所有卡片；null / [] = 无数据（隐藏）
 *
 * 独立工具页用法（本模块不依赖 core.js 的 state / els，可单独引入）：
 *   const ctl = CPStatsCard.mount(el, { labels: ['# Rows', 'Mapped', 'Unmapped'] });
 *   CPStatsCard.setStatsFor(el, [12, 8, 4]);
 *
 * 显隐规则：data-has-data="1" 表示有数据，"0" 表示没有；
 *   没有数据时的隐藏由 css/interface/base.css 里的
 *   `.timeline-card[data-stats-card][data-has-data="0"]` 负责（工具层不写样式）。
 * ===================================================================== */
(function (root) {
    'use strict';

    /* 默认的三格统计：行 / 列 / 单元格。标签优先取 i18n 词典里的现成说法，
       没有词典（独立工具页）时退回英文原文。 */
    const DEFAULT_TITLE = { key: 'analysis.stat', text: 'Summary stats' };
    const DEFAULT_LABELS = [
        { key: 'editor.rowCount', text: '# Rows' },
        { key: 'editor.colCount', text: '# Cols' },
        { key: 'editor.cellCount', text: '# Cells' }
    ];
    const DEFAULT_DOT_TITLE = 'Data ready';

    const cards = [];          // 已挂载的卡片

    function t(key, fallback) {
        try {
            if (root.CP_I18N && typeof root.CP_I18N.t === 'function') {
                const v = root.CP_I18N.t(key);
                if (v && v !== key) return v;
            }
        } catch (e) { /* ignore */ }
        return fallback;
    }

    /* label 可以是纯文本，也可以是 { key, text }（key 命中词典时用词典的说法） */
    function labelText(spec) {
        if (spec === null || spec === undefined) return '';
        if (typeof spec === 'string') return spec;
        return t(spec.key, spec.text);
    }

    function fmt(v) {
        if (v === null || v === undefined || v === '') return '-';
        return typeof v === 'number' ? v.toLocaleString('en-US') : String(v);
    }

    /* ---------------- 挂载 ---------------- */

    function mount(cardEl, opts) {
        opts = opts || {};
        if (!cardEl) return null;
        if (cardEl._cpStats) return cardEl._cpStats;     // 幂等

        const titleSpec = opts.title !== undefined
            ? (typeof opts.title === 'string' ? { text: opts.title } : opts.title)
            : DEFAULT_TITLE;
        const labelSpecs = (opts.labels && opts.labels.length) ? opts.labels : DEFAULT_LABELS;

        /* 卡片内容由本模块独占生成：先清空占位元素 */
        while (cardEl.firstChild) cardEl.removeChild(cardEl.firstChild);

        const dot = document.createElement('div');
        dot.className = 'timeline-dot';
        dot.setAttribute('title', opts.dotTitle || DEFAULT_DOT_TITLE);

        const ph = document.createElement('div');
        ph.className = 'ph';

        const grid = document.createElement('div');
        grid.className = 'stat-grid';
        const keyNodes = [];
        const valNodes = [];
        labelSpecs.forEach(spec => {
            const cell = document.createElement('div');
            cell.className = 'stat';
            const k = document.createElement('div');
            k.className = 'k';
            const v = document.createElement('div');
            v.className = 'v';
            v.textContent = '-';
            cell.appendChild(k);
            cell.appendChild(v);
            grid.appendChild(cell);
            keyNodes.push(k);
            valNodes.push(v);
        });

        cardEl.appendChild(dot);
        cardEl.appendChild(ph);
        cardEl.appendChild(grid);

        const ctl = {
            el: cardEl,
            hasData: false,
            titleSpec: titleSpec,
            labelSpecs: labelSpecs,
            /* 标题 / 标签：语言切换后要跟着变，所以留成可重入的方法 */
            applyLabels() {
                ph.textContent = labelText(ctl.titleSpec);
                ctl.labelSpecs.forEach((spec, i) => { keyNodes[i].textContent = labelText(spec); });
            },
            /* 数字：无数据（null / []）时卡片隐藏，格子显示 '-' */
            setStats(stats) {
                const arr = Array.isArray(stats) ? stats : [];
                const has = arr.length > 0;
                ctl.hasData = has;
                cardEl.dataset.hasData = has ? '1' : '0';
                valNodes.forEach((node, i) => {
                    node.textContent = has ? fmt(arr[i]) : '-';
                });
            }
        };

        cardEl._cpStats = ctl;
        cards.push(ctl);
        ctl.applyLabels();
        ctl.setStats(null);
        return ctl;
    }

    /* ---------------- 对外接口 ---------------- */

    root.CPStatsCard = {
        mount: mount,
        /* 挂载页面里所有 [data-stats-card] 占位 */
        mountAll: function (scope) {
            const rootEl = scope || document;
            if (!rootEl.querySelectorAll) return;
            rootEl.querySelectorAll('[data-stats-card]').forEach(el => { mount(el); });
        },
        /* 刷新所有已挂载的卡片 */
        setStats: function (stats) {
            cards.forEach(c => c.setStats(stats));
        },
        /* 只刷新指定卡片 */
        setStatsFor: function (cardEl, stats) {
            const c = cardEl && cardEl._cpStats;
            if (c) c.setStats(stats);
        },
        hasData: function (cardEl) {
            return !!(cardEl && cardEl._cpStats && cardEl._cpStats.hasData);
        },
        cards: cards
    };

    /* 语言切换后重刷标题与标签 */
    function relabelAll() {
        cards.forEach(c => c.applyLabels());
    }
    function bindLangChange() {
        try {
            if (root.CP_I18N && typeof root.CP_I18N.onChange === 'function') {
                root.CP_I18N.onChange(relabelAll);
            }
        } catch (e) { /* ignore */ }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindLangChange);
    } else {
        bindLangChange();
    }

})(window);
