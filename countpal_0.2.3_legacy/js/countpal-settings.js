/* ============================================================================
 *  countpal-settings.js
 *  ----------------------------------------------------------------------------
 *  运行时注入：
 *    1) "⚙ 设置"按钮 → 插入 header.tabbar 末尾（在 #helpBtn 之后）
 *    2) Popup 菜单（语言切换）→ 首次点击时创建并定位
 *
 *  行为：
 *    - 点击按钮 → 切换 popup 显示
 *    - 点击 popup 外部 / 按 ESC → 关闭
 *    - 点击语言项 → setLang + applyTranslations(整页 DOM) + 重渲 popup + 广播
 *
 *  依赖：countpal-i18n.js（必须先加载，提供 window.CP_I18N）
 *
 *  独立运行：未找到 header.tabbar 时静默 no-op（页面无 tabbar 时不报错）
 * ========================================================================== */
(function () {
    'use strict';

    var I = window.CP_I18N;
    if (!I) {
        console.warn('[countpal-settings] countpal-i18n.js not loaded — skipping.');
        return;
    }

    var BTN_ID  = 'settingsBtn';
    var POPUP_CLASS = 'cp-settings-popup';

    /* ---------- popup HTML ---------- */
    function renderPopupHTML() {
        var cur = I.getLang();
        return (
            '<div class="cp-pop-section">' +
                '<div class="cp-pop-title">' + esc(I.t('settings.menu.lang')) + '</div>' +
                renderItem('zh', 'lang.zh', cur) +
                renderItem('en', 'lang.en', cur) +
            '</div>'
        );
    }

    function renderItem(lang, labelKey, cur) {
        var active = lang === cur;
        return (
            '<button type="button" class="cp-pop-item' + (active ? ' active' : '') +
                '" data-lang="' + lang + '">' +
                '<span class="cp-pop-radio" aria-hidden="true"></span>' +
                '<span class="cp-pop-label">' + esc(I.t(labelKey)) + '</span>' +
            '</button>'
        );
    }

    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
        });
    }

    /* ---------- 入口 ---------- */
    function init() {
        var header = document.querySelector('header.tabbar');
        if (!header) return; // 没有 tabbar 的页面（如 help.html）暂不注入
        if (document.getElementById(BTN_ID)) return; // 已注入

        // 1) 按钮
        var btn = document.createElement('a');
        btn.id = BTN_ID;
        btn.className = 'help-icon settings-btn';
        btn.href = 'javascript:void(0)';
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.title = I.t('settings.title');
        btn.setAttribute('aria-label', I.t('settings.title'));
        btn.innerHTML = '<span aria-hidden="true">⚙</span>';

        // 插入到 #helpBtn 之后（DOM 末尾）
        var help = header.querySelector('#helpBtn');
        if (help && help.parentNode) {
            help.parentNode.insertBefore(btn, help.nextSibling);
        } else {
            header.appendChild(btn);
        }

        // 2) popup
        var popup = document.createElement('div');
        popup.className = POPUP_CLASS;
        popup.setAttribute('role', 'menu');
        popup.hidden = true;
        // popup 自身标 i18n-skip——它由我们自己 rerender，不用 i18n 覆盖
        popup.classList.add('i18n-skip');
        document.body.appendChild(popup);

        function rerenderPopup() { popup.innerHTML = renderPopupHTML(); }
        rerenderPopup();

        // 3) 定位 popup（按钮正下方，靠右对齐）
        function positionPopup() {
            var r = btn.getBoundingClientRect();
            var top  = r.bottom + 6;
            var right = window.innerWidth - r.right;
            popup.style.top  = top + 'px';
            popup.style.right = right + 'px';
            popup.style.left = 'auto';
        }

        // 4) 切换显示
        function togglePopup(force) {
            var show = (typeof force === 'boolean') ? force : popup.hidden;
            if (show) {
                rerenderPopup();
                positionPopup();
                popup.hidden = false;
                btn.setAttribute('aria-expanded', 'true');
            } else {
                popup.hidden = true;
                btn.setAttribute('aria-expanded', 'false');
            }
        }

        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            togglePopup();
        });

        // 5) 外部点击关闭
        document.addEventListener('click', function (e) {
            if (popup.hidden) return;
            if (popup.contains(e.target) || btn.contains(e.target)) return;
            togglePopup(false);
        });

        // 6) ESC 关闭
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !popup.hidden) togglePopup(false);
        });

        // 7) popup 内语言切换
        popup.addEventListener('click', function (e) {
            var item = e.target.closest('[data-lang]');
            if (!item) return;
            var lang = item.getAttribute('data-lang');
            I.setLang(lang);
            // setLang 会广播 onChange，下面的 listener 会做 rerender + 整页翻译
        });

        // 8) 语言变化订阅：刷新 popup + 整页 DOM 翻译
        I.onChange(function (lang) {
            rerenderPopup();
            btn.title = I.t('settings.title');
            btn.setAttribute('aria-label', I.t('settings.title'));
            // 整页 text node 翻译（zh 模式 no-op；en 模式替换所有匹配）
            if (typeof I.applyTranslations === 'function') {
                I.applyTranslations();
            }
        });

        // 9) 窗口大小变化时重定位（防止 popup 漂浮）
        window.addEventListener('resize', function () {
            if (!popup.hidden) positionPopup();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
