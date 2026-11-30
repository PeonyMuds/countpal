/* ============================================================================
 *  countpal-standalone-bootstrap.js
 *  ----------------------------------------------------------------------------
 *  适配 tab1.html / tab2.html / tab3.html / tab4.html 独立页。
 *  ----------------------------------------------------------------------------
 *  策略：每个 standalone HTML 包含全部 4 个 panel + 全部 3 个 main 区（从 index.html
 *        原样复制），bootstrap 只负责：
 *          1. URL 写 ?tab=<current>
 *          2. 隐藏非当前 panel（display:none）
 *          3. 隐藏 4 个 tabbar tab 按钮（如果存在）
 *          4. 主区显隐按 tab 切换（mainEdit / mainTable / mainCanvas）
 *          5. 注入"返回完整版"链接
 *          6. Tab 4 时隐藏底部动作条
 *
 *  页面**不锁功能**——standalone 页面与 index.html 的 4 个 Tab 行为一致，
 *  区别仅在 UI 上不显示 4-Tab 切换条。
 *
 *  依赖：countpal-core.js / countpal-main.js / countpal-edit.js / countpal-rename.js
 *        等已加载
 * ========================================================================== */
(function () {
    'use strict';

    var body = document.body;
    var TAB = body.getAttribute('data-standalone-tab') || 'import';
    if (!/^(import|process|analysis|plot)$/.test(TAB)) TAB = 'import';

    // -----------------------------------------------------------------
    // 1) URL 同步 ?tab=
    // -----------------------------------------------------------------
    try {
        var u = new URL(location.href);
        u.searchParams.set('tab', TAB);
        if (u.toString() !== location.href) history.replaceState(null, '', u.toString());
    } catch (_) { /* file:// 下 URL 抛错时忽略 */ }

    // -----------------------------------------------------------------
    // 2) 隐藏 4 个 tabbar 按钮 + 整个 <nav class="tabs"> 容器
    //    否则 nav.tabs 仍 flex:1 撑开剩余空间，把 back-to-full 挤到中间
    // -----------------------------------------------------------------
    var tabsNav = document.querySelector('header.tabbar > nav.tabs');
    if (tabsNav) tabsNav.style.display = 'none';
    ['tabImport', 'tabProcess', 'tabAnalysis', 'tabPlot'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    // -----------------------------------------------------------------
    // 3) 显隐 panel
    //    - panelImport：永远 display:flex（tab1 是当前 tab；tab2/3/4 作为"数据源"卡片）
    //                  强制 inline style 覆盖 .sidebar{display:none}，因 build
    //                  时 panelImport 不会带 active class。
    //    - panelProcess/Analysis/Plot：当前 tab 显示，其它隐藏
    // -----------------------------------------------------------------
    function showOnlyCurrentPanel() {
        ['import', 'process', 'analysis', 'plot'].forEach(function (k) {
            var p = document.getElementById('panel' + k.charAt(0).toUpperCase() + k.slice(1));
            if (!p) return;
            if (k === 'import') {
                // panelImport 永远可见——强制 inline style=flex 覆盖默认 display:none
                p.style.display = 'flex';
                if (k === TAB) p.classList.add('active');
                else p.classList.remove('active');
            } else if (k === TAB) {
                p.style.display = '';
                p.classList.add('active');
            } else {
                p.style.display = 'none';
                p.classList.remove('active');
            }
        });
    }
    showOnlyCurrentPanel();

    // -----------------------------------------------------------------
    // 4) 主区显隐
    // -----------------------------------------------------------------
    function applyMainView() {
        var me = document.getElementById('mainEdit');
        var mt = document.getElementById('mainTable');
        var mc = document.getElementById('mainCanvas');
        if (TAB === 'import') {
            if (me) me.hidden = false;
            if (mt) mt.hidden = true;
            if (mc) mc.hidden = true;
        } else if (TAB === 'process' || TAB === 'analysis') {
            if (me) me.hidden = true;
            if (mt) mt.hidden = false;
            if (mc) mc.hidden = true;
        } else if (TAB === 'plot') {
            if (me) me.hidden = true;
            if (mt) mt.hidden = true;
            if (mc) mc.hidden = false;
        }
    }
    applyMainView();

    // -----------------------------------------------------------------
    // 5) Tab 4 隐藏底部动作条
    // -----------------------------------------------------------------
    if (TAB === 'plot') {
        var bar = document.getElementById('mainBottomActions');
        if (bar) bar.style.display = 'none';
    }

    // -----------------------------------------------------------------
    // 6) "返回完整版"链接
    // -----------------------------------------------------------------
    function injectBackLink() {
        var header = document.querySelector('header.tabbar');
        if (!header) return;
        if (header.querySelector('.back-to-full')) return;
        var a = document.createElement('a');
        a.className = 'back-to-full';
        a.href = 'index.html?tab=' + encodeURIComponent(TAB);
        var help = header.querySelector('#helpBtn');
        if (help && help.parentNode) help.parentNode.insertBefore(a, help);
        else header.appendChild(a);
        // 文案走 CP_I18N（按当前 lang 回填，切换 lang 时也会重写）
        translateBackLink(a);
        if (window.CP_I18N && typeof window.CP_I18N.onChange === 'function') {
            window.CP_I18N.onChange(function () { translateBackLink(a); });
        }
    }
    function translateBackLink(a) {
        var I = window.CP_I18N;
        if (I && typeof I.t === 'function') {
            a.title = I.t('standalone.backTitle');
            a.textContent = I.t('common.back');
        } else {
            // i18n 还没加载（脚本顺序异常）：直接用 zh 兜底，等下一轮再覆盖
            a.title = '返回 4-Tab 完整版（同 Tab）';
            a.textContent = '◀ 完整版';
        }
    }
    injectBackLink();

    // -----------------------------------------------------------------
    // 7) DOMContentLoaded 时再 apply 一次（init 可能在之后跑）
    // -----------------------------------------------------------------
    document.addEventListener('DOMContentLoaded', function () {
        showOnlyCurrentPanel();
        applyMainView();
        if (TAB === 'plot') {
            var bar = document.getElementById('mainBottomActions');
            if (bar) bar.style.display = 'none';
        }
    });

    // -----------------------------------------------------------------
    // 8) 暴露给 console：开发用 goto
    // -----------------------------------------------------------------
    window.__standalone = {
        tab: TAB,
        goto: function (t) {
            if (!/^(import|process|analysis|plot)$/.test(t)) {
                console.warn('tab must be one of import/process/analysis/plot');
                return;
            }
            var url = t === 'import' ? 'tab1.html' :
                      t === 'process' ? 'tab2.html' :
                      t === 'analysis' ? 'tab3.html' : 'tab4.html';
            location.href = url;
        },
    };
})();
