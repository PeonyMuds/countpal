/* =====================================================================
 * TidyPal · 侧栏卡片三态（hidden / inactive / active）
 * ---------------------------------------------------------------------
 * 判断全部由本工具自己做；「卡片显示成什么样」一律交给PalInterface接口
 * setCardState()，样式在 css/interface/base.css 里统一定义，
 * 工具层不自己写 class / style。
 *
 * 规则：
 *   · 没有数据        → 只有【数据源】卡片可见（inactive），其余全部 hidden
 *   · Clean & edit    → 有编辑痕迹才 active，尚未编辑 inactive
 *   · 行名与标识列    → 两种标识候选都有效时才显示
 *   · 其他卡片        → 能用的 active；眼下没法用的 inactive
 * ===================================================================== */
'use strict';

/* 本工具侧栏的五张卡片 → 此刻该显示成什么样 */
function tidyCardState(name) {
    const has = !!(state.rows && state.rows.length && state.header && state.header.length);
    const cols = has && state.header.length > 1;   /* 只有行名列 = 没有样本列可操作 */
    const blocked = !!state.tidyBlocked;           /* 表格有问题 → 后续流程锁住 */
    switch (name) {
        case 'load':   return has ? 'active' : 'inactive';
        case 'clean':  return !has ? 'hidden' : (blocked ? 'inactive' : (state.tidyEdited ? 'active' : 'inactive'));
        case 'idsel': {
            if (!has) return 'hidden';
            if (blocked) return 'inactive';
            const av = typeof idChoiceAvail === 'function' ? idChoiceAvail() : null;
            return av && av.hasSym && av.hasId ? 'active' : 'hidden';
        }
        case 'rename': return !has ? 'hidden' : (blocked ? 'inactive' : (cols ? 'active' : 'inactive'));
        case 'stats':  return has ? 'active' : 'hidden';
        default: return null;
    }
}

/* 把上表写进 DOM：状态 + 显隐，全部走PalInterface接口 */
function updateTidyCards() {
    ['load', 'clean', 'idsel', 'rename', 'stats'].forEach(name => {
        const st = tidyCardState(name);
        if (st && typeof setCardState === 'function') setCardState(name, st);
    });
}

/* PalInterface要决定某张卡片显示成什么样时的钩子；
   同名 function 会覆盖 hooks.js 里的空实现（本文件在 hooks.js 之后加载）。 */
function toolCardState(cardName, fallback) {
    const st = tidyCardState(cardName);
    return st || fallback;
}

/* ---------------------------------------------------------------------
 * 完整性闸门相关钩子（实现体在 editor.js，本文件负责挂到PalInterface名下）
 *   editor.js 排在PalInterface hooks.js 之前加载，直接在那边声明 function 会被
 *   hooks.js 的空实现覆盖；这里在最后统一挂一次。
 *   · toolIntegrityCheck  载入后体检（不通过 → 不跑长度列识别 / 列重排）
 *   · toolBlockedNotice   数据源卡片下方的警告文案
 *   · toolFlowBlocked     「后续流程是否锁住」（长度列 / 行名来源 / 改名）
 * ------------------------------------------------------------------ */
window.toolIntegrityCheck = tidyIntegrityCheck;
window.toolBlockedNotice = tidyBlockedNotice;
window.toolFlowBlocked = function () { return !!state.tidyBlocked; };

/* PalInterface在数据 / 行名发生变化后调用；本工具用它把卡片状态刷一遍 */
function afterDataLoad() {
    updateTidyCards();
}

function initTidyCards() {
    updateTidyCards();
    // 行名来源由PalInterface先应用；这里只记录用户确实切换过标识来源。
    if (els.idSelSym) els.idSelSym.addEventListener('change', markTidyEdited);
    if (els.idSelId) els.idSelId.addEventListener('change', markTidyEdited);
}

/* 页面启动：还没数据 → 只有【数据源】卡片 */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTidyCards);
} else {
    initTidyCards();
}
