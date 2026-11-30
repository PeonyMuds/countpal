/* ============================================================================
 *  lang-default.js —— 全站默认语言
 *  ----------------------------------------------------------------------------
 *  规则：
 *    1) 用户在右上角设置里选过语言（localStorage.countpal.lang）→ 以这份记忆为准，
 *       本脚本不再写入，避免每次加载都把用户的选择覆盖掉；
 *    2) 首次访问（还没有记忆）→ 应用站点默认语言 'en'，并把它记下来，
 *       这样 Hub、各工具页与 help 页共用同一份语言记忆。
 *
 *  语言记忆的读写在 js/interface/i18n.js（CP_I18N.getSavedLang / setLang）里完成。
 * ========================================================================== */
(function (root) {
    'use strict';

    var DEFAULT_LANG = 'en';

    function apply() {
        var I = root.CP_I18N;
        if (!I || typeof I.setLang !== 'function') return;

        var saved = (typeof I.getSavedLang === 'function') ? I.getSavedLang() : null;
        if (saved) {
            // 已有记忆：把运行时对齐到记忆值，不再写回默认值
            if (I.getLang() !== saved) I.setLang(saved);
            return;
        }
        // 没有记忆：应用站点默认语言，并写入记忆（全站共用同一份）
        I.setLang(DEFAULT_LANG);
    }

    /* 本脚本紧跟在词典之后加载 → CP_I18N 已就绪，直接同步切换 */
    if (root.CP_I18N) {
        apply();
    } else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', apply);
    } else {
        apply();
    }
})(window);
