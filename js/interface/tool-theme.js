/* ============================================================================
 *  tool-theme.js —— CountPal 工具主题色（PalInterface）
 *  ----------------------------------------------------------------------------
 *  主题色的**唯一来源**是工具注册表 js/interface/tools.js 里的
 *  `accent` / `accentSoft`。本页把注册表里的颜色写成 body 上的 CSS 变量：
 *
 *      --cp-accent        主色（按钮、选中态、时间轴圆点、强调文字）
 *      --cp-accent-soft   浅色底（选中背景、wash）
 *
 *  css/interface/base.css 里有 `body[data-tool] { --accent: var(--cp-accent) }`
 *  的桥接规则，所以旧组件里的 --accent / --accent-dark 会自动跟随。
 *
 *  用法：
 *      <script src="../js/interface/tools.js"></script>
 *      <script src="../js/interface/tool-theme.js"></script>
 *  脚本会在 body 就绪后自动应用 body[data-tool] 对应工具的主题色；
 *  也可以手动调用 CPToolTheme.apply('vennpal')。
 *
 *  本模块不依赖 core.js / main.js，可被任何独立工具页单独引入。
 * ========================================================================== */
(function (root) {
    'use strict';

    /* 注册表缺项时的兜底色（与 base.css 的 :root 默认值一致） */
    var FALLBACK = { accent: '#2563eb', accentSoft: '#dbeafe' };

    function currentToolId() {
        if (!document.body) return '';
        return document.body.getAttribute('data-tool') || '';
    }

    /* 把注册表里的主题色写到 body（内联样式优先级高于任何选择器规则） */
    function apply(toolId) {
        var id = toolId || currentToolId();
        if (!id || !document.body) return null;

        var tool = (root.CP_TOOLS && typeof root.CP_TOOLS.get === 'function')
            ? root.CP_TOOLS.get(id)
            : null;

        var accent = (tool && tool.accent) || FALLBACK.accent;
        var soft = (tool && tool.accentSoft) || FALLBACK.accentSoft;

        document.body.style.setProperty('--cp-accent', accent);
        document.body.style.setProperty('--cp-accent-soft', soft);
        return { id: id, accent: accent, accentSoft: soft, tool: tool };
    }

    root.CPToolTheme = {
        apply: apply,
        currentToolId: currentToolId,
        fallback: FALLBACK
    };

    /* 自动应用（body[data-tool] 决定用哪个工具的主题色） */
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { apply(); });
    } else {
        apply();
    }
})(window);
