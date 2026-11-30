/* ============================================================================
 *  hub.js —— CountPal 工具箱（hub 页面逻辑）
 *  ----------------------------------------------------------------------------
 *  1) 左栏：主界面；
 *  2) 主页：hero 文案 + 状态格 + 常用工具 + 全部工具；
 *  3) 工作流：把 js/hub/workflows.js 里的工作流画成横向流程图；
 *  4) 语言切换时重新渲染（文案来自注册表，运行时拼接，i18n 静态替换覆盖不到）。
 *
 *  依赖：js/interface/tools.js（注册表）、js/hub/workflows.js（工作流）、
 *        js/interface/i18n.js（语言）。
 * ========================================================================== */
(function () {
    'use strict';

    var REG = window.CP_TOOLS || { list: [] };

    /* 常用工具的展示顺序（取不到就按注册表顺序兜底） */
    var POPULAR_IDS = ['tidypal', 'quantpal', 'heatpal'];

    function $(sel, root) { return (root || document).querySelector(sel); }
    function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    /** 取注册表里的多语言字段（注册表自带 text()，与当前语言同步） */
    function text(obj) { return REG.text ? REG.text(obj) : ''; }
    function t(key, vars) {
        return (window.CP_I18N && CP_I18N.t) ? CP_I18N.t(key, vars) : key;
    }

    /* 工具页面地址：相对站点根目录（每个工具都是 <工具 id>/index.html） */
    function toolUrl(tool) { return REG.page ? REG.page(tool) : tool.id + '/index.html'; }

    function renderStatic() {
        [
            ['.brand-sub', text(REG.hub.brandSub)],
            ['.hub-hero-title', text(REG.hub.heroTitle)],
            ['.hub-hero-desc', text(REG.hub.heroDesc)]
        ].forEach(function (item) {
            var el = $(item[0]);
            if (el) el.textContent = item[1];
        });
        [
            ['.hub-side-title', 'hub.navContents'],
            ['.hub-nav-item[data-view="home"] .hub-nav-txt', 'hub.navHome'],
            ['.hub-nav-item[data-view="workflow"] .hub-nav-txt', 'hub.navWorkflow'],
            ['.hub-wf-title', 'hub.workflowsTitle'],
            ['.hub-wf-desc', 'hub.workflowsDesc']
        ].forEach(function (item) {
            var el = $(item[0]);
            if (el) el.textContent = t(item[1]);
        });
        var blocks = $$('.hub-view[data-view="home"] > .hub-block');
        [
            ['hub.popularTitle', 'hub.popularDesc'],
            ['hub.allTitle', 'hub.allDesc']
        ].forEach(function (keys, i) {
            if (!blocks[i]) return;
            var title = $('.hub-block-title', blocks[i]);
            var desc = $('.hub-block-desc', blocks[i]);
            if (title) title.textContent = t(keys[0]);
            if (desc) desc.textContent = t(keys[1]);
        });
        var help = $('#helpBtn');
        if (help) {
            help.title = t('hub.guide');
            help.setAttribute('aria-label', t('hub.guide'));
        }
        /* 可视化视图：文案放在注册表里，不走 i18n 词典 */
        var navTxt = REG.hub.nav ? REG.hub.nav.visualization : null;
        var nav = $('.hub-nav-item[data-view="visualization"] .hub-nav-txt');
        if (nav && navTxt) nav.textContent = text(navTxt);
        var viz = REG.hub.views ? REG.hub.views.visualization : null;
        var vizTitle = $('.hub-viz-title');
        if (vizTitle && viz) vizTitle.textContent = text(viz.title);
        var vizDesc = $('.hub-viz-desc');
        if (vizDesc && viz) vizDesc.textContent = text(viz.desc);
        document.title = text(REG.hub.title);
    }

    /* ================================================================
       状态格（2×2）
       ================================================================ */
    function workflowList() {
        var W = window.CP_WORKFLOWS;
        return (W && W.list) || [];
    }

    function statItems() {
        return [
            { num: String(REG.list.length), label: t('hub.statsTools'), note: t('hub.statsToolsNote') },
            { num: String(workflowList().length), label: t('hub.statsWorkflows'), note: t('hub.statsWorkflowsNote') },
            { num: '2', label: t('hub.statsFormats'), note: t('hub.statsFormatsNote') },
            { num: '0', label: t('hub.statsUploads'), note: t('hub.statsUploadsNote') }
        ];
    }

    function renderStats() {
        var grid = $('#hubStats');
        if (!grid) return;
        grid.innerHTML = '';
        statItems().forEach(function (s) {
            var cell = document.createElement('div');
            cell.className = 'hub-stat';
            cell.innerHTML =
                '<span class="hub-stat-num">' + esc(s.num) + '</span>' +
                '<span class="hub-stat-label">' + esc(s.label) + '</span>' +
                '<span class="hub-stat-note">' + esc(s.note) + '</span>';
            grid.appendChild(cell);
        });
    }

    /* ================================================================
       常用工具（图标方块，一行几个）
       ================================================================ */
    function popularTools() {
        var picked = [];
        POPULAR_IDS.forEach(function (id) {
            var t = REG.get ? REG.get(id) : null;
            if (t) picked.push(t);
        });
        if (!picked.length) picked = REG.list.slice(0, 3);
        return picked;
    }

    function renderPopular() {
        var box = $('#hubPopular');
        if (!box) return;
        box.innerHTML = '';
        popularTools().forEach(function (tool) {
            var a = document.createElement('a');
            a.className = 'drawer-app';
            a.href = toolUrl(tool);
            a.target = '_blank';
            a.rel = 'noopener';
            a.style.setProperty('--tile-accent', tool.accent || 'var(--cp-accent)');
            a.style.setProperty('--tile-soft', tool.accentSoft || 'var(--cp-accent-soft)');
            a.innerHTML =
                '<span class="drawer-app-icon"><img src="' + esc(tool.icon) + '" alt=""></span>' +
                '<span class="drawer-app-name">' + esc(tool.name) + '</span>' +
                '<span class="drawer-app-sub">' + esc(text(tool.title)) + '</span>';
            box.appendChild(a);
        });
    }

    /* ================================================================
       工具卡片（整卡可点）
       ------------------------------------------------------------
       「全部工具」和「可视化」两个视图共用同一张卡片。
       ================================================================ */
    function toolCard(tool) {
        var card = document.createElement('a');
        card.className = 'hub-tool-card';
        card.href = toolUrl(tool);
        card.target = '_blank';
        card.rel = 'noopener';
        card.style.setProperty('--tile-accent', tool.accent || 'var(--cp-accent)');

        var outputItems = Array.isArray(tool.outputs) ? tool.outputs : (tool.outputs ? [tool.outputs] : []);
        var outs = outputItems.length
            ? '<ul class="hub-tool-outs">' + outputItems.map(function (output) {
                return '<li>' + esc(text(output)) + '</li>';
            }).join('') + '</ul>'
            : '';
        card.innerHTML =
            '<span class="drawer-app-icon"><img src="' + esc(tool.icon) + '" alt=""></span>' +
            '<div class="hub-tool-body">' +
            '<h3>' + esc(tool.name) + ' · ' + esc(text(tool.title)) + '</h3>' +
            '<p>' + esc(text(tool.desc)) + '</p>' +
            outs +
            '</div>';
        return card;
    }

    /* 全部工具（说明卡片） */
    function renderDrawer() {
        var box = $('#appDrawer');
        if (!box) return;
        box.innerHTML = '';
        REG.list.forEach(function (tool) {
            box.appendChild(toolCard(tool));
        });
    }

    /* ================================================================
       可视化视图：注册表里 category = 'visualization' 的工具
       ================================================================ */
    function vizTools() {
        return REG.list.filter(function (tool) { return tool.category === 'visualization'; });
    }

    function renderVisualization() {
        var box = $('#hubVisualization');
        if (!box) return;
        box.innerHTML = '';
        var tools = vizTools();
        if (!tools.length) {
            var viz = REG.hub.views ? REG.hub.views.visualization : null;
            var tip = document.createElement('p');
            tip.className = 'hub-block-desc';
            tip.textContent = viz ? text(viz.desc) : '';
            box.appendChild(tip);
            return;
        }
        tools.forEach(function (tool) {
            box.appendChild(toolCard(tool));
        });
    }

    /* ================================================================
       工作流（横向流程图）
       ------------------------------------------------------------
       一条工作流 = 一个输入节点 + 若干工具节点，节点之间用箭头连接；
       工具节点的图标 / 名称 / 链接 / 主题色都取自注册表，
       工作流文件只负责顺序与「这一步做什么」。
       ================================================================ */
    var ARROW_SVG =
        '<svg viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="1.6" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M1 7h19"/><path d="M16.5 3l4.5 4-4.5 4"/></svg>';

    var UPLOAD_SVG =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 16V4"/><path d="M7.5 8.5 12 4l4.5 4.5"/>' +
        '<path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/></svg>';

    /** 输入节点：工作流的起点，不对应任何工具 */
    function inputNode(step) {
        var node = document.createElement('div');
        node.className = 'wf-node wf-node-input';
        node.innerHTML =
            '<span class="wf-node-icon">' + UPLOAD_SVG + '</span>' +
            '<span class="wf-node-name">' + esc(text(step.name)) + '</span>' +
            '<span class="wf-node-act">' + esc(text(step.action)) + '</span>';
        return node;
    }

    /** 工具节点：图标来自注册表，点击打开该工具页 */
    function toolNode(step) {
        var tool = REG.get ? REG.get(step.tool) : null;
        var node = document.createElement(tool ? 'a' : 'div');
        node.className = 'wf-node' + (tool ? '' : ' wf-node-plain');
        if (tool) {
            node.href = toolUrl(tool);
            node.target = '_blank';
            node.rel = 'noopener';
            node.style.setProperty('--tile-accent', tool.accent || 'var(--cp-accent)');
            node.style.setProperty('--tile-soft', tool.accentSoft || 'var(--cp-accent-soft)');
        }
        var name = tool ? tool.name : (text(step.name) || step.tool || '');
        var icon = tool
            ? '<img src="' + esc(tool.icon) + '" alt="">'
            : UPLOAD_SVG;
        node.innerHTML =
            '<span class="wf-node-icon">' + icon + '</span>' +
            '<span class="wf-node-name">' + esc(name) + '</span>' +
            '<span class="wf-node-act">' + esc(text(step.action)) + '</span>';
        return node;
    }

    function arrowNode() {
        var a = document.createElement('span');
        a.className = 'wf-arrow';
        a.setAttribute('aria-hidden', 'true');
        a.innerHTML = ARROW_SVG;
        return a;
    }

    function renderWorkflows() {
        var box = $('#hubWorkflows');
        if (!box) return;
        box.innerHTML = '';
        workflowList().forEach(function (wf, i) {
            var card = document.createElement('section');
            card.className = 'wf-card';

            var head = document.createElement('div');
            head.className = 'wf-head';
            head.innerHTML =
                '<span class="wf-index">' + (i + 1) + '</span>' +
                '<div class="wf-head-text">' +
                '<h3 class="wf-title">' + esc(text(wf.title)) + '</h3>' +
                '<p class="wf-desc">' + esc(text(wf.desc)) + '</p>' +
                '</div>';
            card.appendChild(head);

            var flow = document.createElement('div');
            flow.className = 'wf-flow';
            (wf.steps || []).forEach(function (step, idx) {
                if (idx) flow.appendChild(arrowNode());
                flow.appendChild(step.type === 'input' ? inputNode(step) : toolNode(step));
            });
            card.appendChild(flow);

            if (wf.result) {
                var res = document.createElement('p');
                res.className = 'wf-result';
                res.innerHTML =
                    '<span class="wf-result-label">' + esc(t('hub.workflowResult')) + '</span>' +
                    '<span>' + esc(text(wf.result)) + '</span>';
                card.appendChild(res);
            }

            box.appendChild(card);
        });
    }

    /* ================================================================
       左栏 content 导航
       ================================================================ */
    var VIEWS = ['home', 'workflow', 'visualization'];

    function setView(name, fromHash) {
        if (VIEWS.indexOf(name) < 0) name = 'home';
        $$('.hub-nav-item[data-view]').forEach(function (btn) {
            var on = btn.getAttribute('data-view') === name;
            btn.classList.toggle('is-active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        $$('.hub-view').forEach(function (view) {
            view.classList.toggle('is-active', view.getAttribute('data-view') === name);
        });
        if (!fromHash) {
            try { history.replaceState(null, '', name === 'home' ? location.pathname + location.search : '#' + name); } catch (e) { /* ignore */ }
        }
        var main = $('#hubMain');
        if (main) main.scrollTop = 0;
    }

    function bindNav() {
        $$('.hub-nav-item[data-view]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                setView(btn.getAttribute('data-view'));
            });
        });
        window.addEventListener('hashchange', function () {
            setView((location.hash || '').replace('#', ''), true);
        });
        var initial = (location.hash || '').replace('#', '');
        setView(VIEWS.indexOf(initial) >= 0 ? initial : 'home', true);
    }

    /* ================================================================
       语言切换 → 重新渲染
       ================================================================ */
    function renderAll() {
        renderStatic();
        renderStats();
        renderPopular();
        renderDrawer();
        renderWorkflows();
        renderVisualization();
    }

    /* ================================================================
       Hover 提示：hub 不加载 core.js，这里用同一张 .tt 卡片接管原生 title
       （样式来自 css/interface/base.css，行为与工具页一致）
       ================================================================ */
    var ttBox = null, ttOwner = null;
    var ttNative = new WeakMap();       // 暂存被收走的 title，离开后原样写回

    function ttPark(node) {
        var t = node.getAttribute && node.getAttribute('title');
        if (!t) return;
        ttNative.set(node, t);
        node.removeAttribute('title');
    }
    function ttRestore(node) {
        if (!node || !ttNative.has(node)) return;
        node.setAttribute('title', ttNative.get(node));
        ttNative.delete(node);
    }
    function ttHide() {
        if (ttBox) ttBox.classList.remove('show');
        if (ttOwner) { ttRestore(ttOwner); ttOwner = null; }
    }
    function ttShow(node) {
        if (node !== ttOwner) ttHide();
        ttPark(node);
        var txt = node.getAttribute('data-tt') || ttNative.get(node) || '';
        if (!txt) { ttHide(); return; }
        ttOwner = node;
        if (!ttBox) {
            ttBox = document.createElement('div');
            ttBox.className = 'tt';
            document.body.appendChild(ttBox);
        }
        ttBox.textContent = txt;
        ttBox.classList.add('show');
        var r = node.getBoundingClientRect();
        var w = ttBox.offsetWidth, h = ttBox.offsetHeight, pad = 8;
        var left = Math.min(Math.max(pad, r.left + r.width / 2 - w / 2),
                            Math.max(pad, window.innerWidth - w - pad));
        var top = r.bottom + 9, side = 'bottom';
        if (top + h > window.innerHeight - pad) {
            top = Math.max(pad, r.top - h - 9);
            side = 'top';
        }
        ttBox.style.left = Math.round(left) + 'px';
        ttBox.style.top = Math.round(top) + 'px';
        ttBox.dataset.side = side;
        ttBox.style.setProperty('--tt-arrow-x',
            Math.round(Math.max(12, Math.min(w - 12, r.left + r.width / 2 - left))) + 'px');
    }
    function ttFind(e) {
        if (!e.target || !e.target.closest) return null;
        if (ttOwner && ttOwner.contains(e.target)) return ttOwner;   // 元素内部移动时别闪
        var n = e.target.closest('[data-tt]') || e.target.closest('[title]');
        if (!n || n.tagName === 'OPTION' || n.tagName === 'OPTGROUP') return null;
        return n;
    }
    function initTooltips() {
        document.addEventListener('mouseover', function (e) { var n = ttFind(e); if (n) ttShow(n); else ttHide(); });
        document.addEventListener('mouseout', function (e) {
            if (!ttOwner) return;
            var to = e.relatedTarget;
            if (to && to.nodeType === 1 && (ttOwner === to || ttOwner.contains(to))) return;
            ttHide();
        });
        document.addEventListener('focusin', function (e) { var n = ttFind(e); if (n) ttShow(n); });
        document.addEventListener('focusout', ttHide);
        window.addEventListener('scroll', ttHide, true);
        window.addEventListener('resize', ttHide);
    }

    function boot() {
        renderAll();
        bindNav();
        initTooltips();
        if (window.CP_I18N && typeof window.CP_I18N.onChange === 'function') {
            window.CP_I18N.onChange(function () { renderAll(); });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
