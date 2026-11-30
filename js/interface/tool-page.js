/* ============================================================================
 *  countpal-toolpage.js —— 独立工具页适配层（标准化 interface）
 *  ----------------------------------------------------------------------------
 *  每个工具页（<工具 id>/index.html）都由本文件驱动，页面结构完全一致：
 *  左侧栏是卡片式的设置流程（数据源 → 本工具的设置），右侧是工作区。
 *
 *  本文件负责：
 *    1) 读出当前工具（body[data-tool] / body[data-tool-tab]）；
 *    2) 数据载入完成后，自动把数据推进到本工具对应的 tab（不再需要逐级点【应用】）；
 *    3) 底部结果条：隐藏【应用】（工具页没有"下一个 tab"），把【下载 CSV】设为主操作；
 *    4) 语言切换时刷新标题。
 *
 *  依赖：countpal-core.js（state / els）、countpal-main.js（switchTab 等）、
 *        countpal-loader.js（loadRowsAsync）、countpal-tools.js（注册表）
 * ========================================================================== */
(function () {
    'use strict';

    var TOOL_ID  = document.body.getAttribute('data-tool') || '';
    var TOOL_TAB = document.body.getAttribute('data-tool-tab') || 'import';
    var IS_PREP  = (TOOL_TAB === 'import');          // 是否为"数据预处理"工具

    /* 工具注册表是页面主题色的唯一来源；实现见 js/interface/tool-theme.js */
    function applyToolTheme() {
        if (window.CPToolTheme && typeof CPToolTheme.apply === 'function') {
            CPToolTheme.apply(TOOL_ID);
        }
    }
    applyToolTheme();

    /* ---------------- 小工具 ---------------- */
    function $(id) { return document.getElementById(id); }
    function getState() { return (typeof state !== 'undefined' && state) ? state : null; }
    function t(key, vars) {
        try { return (window.CP_I18N && CP_I18N.t) ? CP_I18N.t(key, vars) : key; }
        catch (e) { return key; }
    }

    /* ================================================================
       数据载入完成后：把数据推进到本工具的 tab
       （相当于旧版逐级点击【应用】，但一步到位）
       ================================================================ */
    function pushToToolTab() {
        if (IS_PREP) return;                          // 预处理工具停在导入页（右侧是编辑器）
        var s = getState();
        if (!s) return;

        if (s.activeTab === 'import' && s.edit && s.edit.open && s.edit.dirty) {
            if (typeof commitEditorToState === 'function') commitEditorToState();
        }
        if (!s.rows || !s.rows.length) return;

        var payload = buildAppliedData(TOOL_TAB);
        if (!payload.rows.length || payload.header.length < 2) return;

        resetTab(TOOL_TAB);
        s.receivedData[TOOL_TAB] = clonePureData(payload);
        s.tabSnapshots[TOOL_TAB] = createTabSnapshot(payload);
        if (TOOL_TAB === 'process') {
            s.tabSnapshots[TOOL_TAB].isEnsGene = isEnsGeneTable(payload.rows);
            s.tabSnapshots[TOOL_TAB].local.speciesDetected = detectEnsSpecies(
                payload.rows.map(function (r) { return String(r[0] == null ? '' : r[0]); })
            );
            var lenCols = new Set(detectGeneLenCols(payload.header, payload.rows));
            s.tabSnapshots[TOOL_TAB].local.geneLenKeys = detectLenKeys(payload.header, payload.rows);
            s.tabSnapshots[TOOL_TAB].geneLenCols = lenCols;
            s.tabSnapshots[TOOL_TAB].autoLenCols = new Set(lenCols);
        }
        switchTab(TOOL_TAB);
    }

    /* ================================================================
       包裹：数据载入完成后自动推进到本工具的 tab
       ================================================================ */
    function patchLoader() {
        var orig = window.loadRowsAsync;
        if (typeof orig !== 'function') return;
        window.loadRowsAsync = function () {
            var p = orig.apply(this, arguments);
            return Promise.resolve(p).then(function (r) {
                try { pushToToolTab(); } catch (e) { console.error('[toolpage] push failed', e); }
                return r;
            });
        };
    }

    /* ================================================================
       非预处理工具：不需要类 Excel 编辑器（省内存、避免闪屏）
       ================================================================ */
    function patchEditor() {
        if (IS_PREP) return;
        window.openEditModal = function () {
            var s = getState();
            if (!s || !s.rows || !s.rows.length) return;
            try { if (typeof pruneAllEmptyRowsInState === 'function') pruneAllEmptyRowsInState(); } catch (e) {}
            try { if (typeof updateIdCard === 'function') updateIdCard(); } catch (e) {}
        };
    }

    /* ================================================================
       底部结果条：热图工具也要能下载绘图矩阵
       ================================================================ */
    function patchBottomActions() {
        var orig = window.refreshBottomActions;
        if (typeof orig !== 'function') return;
        window.refreshBottomActions = function () {
            try { orig.apply(this, arguments); } catch (e) { console.error(e); }
            var s = getState();
            var hasRows = !!(s && s.rows && s.rows.length);
            var box = $('mainBottomActions');
            if (!box) return;

            // 旧逻辑：Tab 4（plot）隐藏整条操作栏 —— 工具页里改为"下载绘图矩阵 CSV"
            if (s && s.activeTab === 'plot') {
                box.style.display = '';
                var csvBtn = box.querySelector('#mBtnCsv');
                if (csvBtn) {
                    csvBtn.disabled = !hasRows;
                    csvBtn.textContent = t('tool.downloadMatrix');
                    csvBtn.title = t('tool.downloadMatrixTitle');
                }
                var restoreBtn = box.querySelector('#mBtnRestore');
                if (restoreBtn) restoreBtn.disabled = !(s.receivedData && s.receivedData[TOOL_TAB]);
            }
        };
    }

    /* ================================================================
       语言切换：标题 / 按钮文案
       ================================================================ */
    function applyLang() {
        var tool = (window.CP_TOOLS && CP_TOOLS.get) ? CP_TOOLS.get(TOOL_ID) : null;
        if (tool) {
            document.title = 'CountPal · ' + tool.name + ' · ' + CP_TOOLS.text(tool.title);
        }
        var csvBtn = $('mBtnCsv');
        var s = getState();
        if (csvBtn && s && s.activeTab === 'plot') {
            csvBtn.textContent = t('tool.downloadMatrix');
            csvBtn.title = t('tool.downloadMatrixTitle');
        }
        // 热图排序列表的「共 N 项」是运行时拼接的，i18n 静态替换覆盖不到 → 语言切换后重绘
        if (window.cpAnalysis && typeof cpAnalysis.renderOrderList === 'function' && s && s.heatmap) {
            try {
                cpAnalysis.renderOrderList('row');
                cpAnalysis.renderOrderList('col');
            } catch (e) { /* 尚未生成热图数据时忽略 */ }
        }
    }

    /* ================================================================
       右侧工作区：按工具选择默认视图
       （数据预处理 = 编辑器；其余 = 表格；热图在载入数据后再切到画布）
       ================================================================ */
    function applyMainView() {
        var edit = $('mainEdit'), table = $('mainTable'), canvas = $('mainCanvas');
        /* 预处理工具（TidyPal）的工作区是编辑器，表格视图先收起来，
           避免和编辑器空态同时出现（与 switchTab 的互斥规则保持一致） */
        if (edit) edit.hidden = !IS_PREP;
        if (table) table.hidden = IS_PREP;
        if (canvas) canvas.hidden = true;
    }

    /* ================================================================
       启动
       ================================================================ */
    function init() {
        if (IS_PREP) document.body.classList.add('tool-is-prep');

        patchEditor();
        patchLoader();
        patchBottomActions();
        applyMainView();

        applyLang();
        if (window.CP_I18N && typeof CP_I18N.onChange === 'function') {
            CP_I18N.onChange(function () { setTimeout(applyLang, 0); });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
