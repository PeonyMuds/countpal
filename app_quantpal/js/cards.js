/* =====================================================================
 * QuantPal · 侧栏卡片三态（hidden / inactive / active）
 * ---------------------------------------------------------------------
 * 判断全部由本工具自己做；「卡片显示成什么样」一律交给PalInterface接口
 * setCardState()，样式在 css/interface/base.css 里统一定义，
 * 工具层不自己写 class / style。
 *
 * 规则（process 面板）：
 *   · 【Data type】
 *       有数据            → active   （上传类型下拉这时才有意义）
 *       还没数据          → inactive（卡片还在，等着用户先载入数据）
 *   · 【Conversion】
 *       没数据 / 没有样本列 → hidden
 *       有数据，但两个工具都没开 → inactive
 *       conversion（选了目标单位）或 hide low expression（勾了）任一启用 → active
 *
 * 「工具启用」的含义与卡片里的控件一致：
 *   conversion      = state.norm.to 有目标单位（选的是“保持原样”不算启用）
 *   hide low expression = state.lowExprOn 为真
 *
 * 依赖：PalInterface core.js（state / setCardState）、normalize.js（collectNormCtx）。
 * ===================================================================== */
'use strict';

/* 有数据吗 */
function qpHasData() {
    return !!(state.rows && state.rows.length);
}

/* 有样本列吗（整表只有行名列 = 没有可换算的列） */
function qpHasSampleCols() {
    if (!qpHasData()) return false;
    const ctx = collectNormCtx();
    return !!(ctx && ctx.cols && ctx.cols.length);
}

/* 换算卡里的两个工具是否启用了任一个 */
function qpNormToolOn() {
    return !!(state.norm && state.norm.to) || !!state.lowExprOn;
}

/* 本工具侧栏的卡片 → 此刻该显示成什么样 */
function qpCardState(name) {
    switch (name) {
        case 'type': return qpHasData() ? 'active' : 'inactive';
        case 'norm': return !qpHasSampleCols() ? 'hidden' : (qpNormToolOn() ? 'active' : 'inactive');
        default: return null;
    }
}

/* 把上表写进 DOM：状态 + 显隐，全部走PalInterface接口 */
function updateQpCards() {
    ['type', 'norm'].forEach(name => {
        const st = qpCardState(name);
        if (st && typeof setCardState === 'function') setCardState(name, st);
    });
}

/* PalInterface要决定某张卡片显示成什么样时的钩子；
   同名 function 会覆盖 hooks.js 里的空实现（本文件在 hooks.js 之后加载）。 */
function toolCardState(cardName, fallback) {
    const st = qpCardState(cardName);
    return st || fallback;
}

/* 【隐藏低表达行】是共享层的控件（状态存在 state.lowExprOn），
   共享层只重画表格、不管卡片状态，这里补一个监听把换算卡刷一遍。 */
function qpBindCardEvents() {
    const cb = document.getElementById('lowExprToggle');
    if (cb && !cb._qpCardsBound) {
        cb._qpCardsBound = true;
        cb.addEventListener('change', updateQpCards);
    }
}

/* 页面启动：还没数据 → 卡片按“未就绪”显示 */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { qpBindCardEvents(); updateQpCards(); });
} else {
    qpBindCardEvents();
    updateQpCards();
}
