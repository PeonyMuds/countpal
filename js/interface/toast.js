/* =====================================================================
 * CountPal —— interface PalInterface · 提示条（toast）
 * ---------------------------------------------------------------------
 * 完整档工具（走 core.js 的流水线）用 core.js 里的全局 toast()；
 * 独立档工具（VennPal / EnsemblPal 等）不加载 core.js，
 * 以前就各写一份自己的 toast() —— 行为一致但代码重复。
 *
 * 本文件把提示条抽成 PalInterface 的**独立轻量模块**：
 * 页面里放一个 <div id="toast" class="toast hidden"></div>，
 * 再引本文件即可：
 *
 *     CPToast.show('已保存', 'ok');
 *
 * 样式完全复用 base.css 的 .toast（深色圆角条，.err 红 / .ok 绿），
 * 本文件不写任何 CSS，也不依赖 core.js / loader.js。
 * ===================================================================== */
(function (root) {
    'use strict';

    var timer = null;

    function el() {
        return document.getElementById('toast');
    }

    /* kind: '' | 'ok' | 'err' | 'warn'（warn 走默认样式） */
    function show(msg, kind) {
        var t = el();
        if (!t) return;
        t.textContent = msg;
        t.className = 'toast' + (kind ? ' ' + kind : '');
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
            t.classList.add('hidden');
            timer = null;
        }, kind === 'err' ? 7000 : 3500);
    }

    function hide() {
        var t = el();
        if (t) t.classList.add('hidden');
        if (timer) { clearTimeout(timer); timer = null; }
    }

    root.CPToast = { show: show, hide: hide };

})(window);
