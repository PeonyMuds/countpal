/* ============================================================
 * CountPal — shared i18n runtime.
 * Dictionaries are registered by i18n-common.js, i18n-pal-interface.js,
 * js/hub/i18n.js and the current tool-specific i18n module.
 * ============================================================ */
(function (root) {
    'use strict';

    var STRINGS = { zh: Object.create(null), en: Object.create(null) };
    var STORAGE_KEY = 'countpal.lang';
    var SUPPORTED = ['zh', 'en'];
    var DEFAULT_LANG = 'zh';
    var _origZhAttr = 'data-i18n-orig-zh';
    var _map = Object.create(null);
    var _mapNorm = Object.create(null);
    var _listeners = [];
    var _observer = null;
    var _origTitle = null;
    var I18N_ATTRS = ['title', 'aria-label', 'placeholder', 'data-tt'];
    var I18N_ATTR_MARKER = 'data-i18n-attr-orig';
    var _TC_STASH = 'data-i18n-tc-orig-html';
    var _DI_STASH = 'data-i18n-orig-html';

    /* 用户显式保存过的语言偏好；没有记录时返回 null（与“站点默认值”区分开） */
    function getSavedLang() {
        try {
            var v = localStorage.getItem(STORAGE_KEY);
            if (SUPPORTED.indexOf(v) >= 0) return v;
        } catch (_) { /* localStorage unavailable */ }
        return null;
    }

    function readLang() {
        return getSavedLang() || DEFAULT_LANG;
    }

    function writeLang(v) {
        try { localStorage.setItem(STORAGE_KEY, v); } catch (_) { /* ignore */ }
    }

    var _lang = readLang();

    function rebuildMap() {
        _map = Object.create(null);
        _mapNorm = Object.create(null);
        if (_lang === 'zh') return;
        var zhDict = STRINGS.zh;
        var tgtDict = STRINGS[_lang] || STRINGS[DEFAULT_LANG];
        for (var k in zhDict) {
            if (!Object.prototype.hasOwnProperty.call(zhDict, k)) continue;
            var z = zhDict[k];
            var e = tgtDict[k];
            if (z && e !== undefined && e !== null && z !== e) {
                _map[z] = e;
                var nz = z.replace(/\s+/g, ' ').trim();
                if (nz) _mapNorm[nz] = e;
            }
        }
    }

    /* A dictionary module contains only its own keys. Later registration of an
     * identical key is rejected so a tool cannot silently overwrite shared UI. */
    function register(bundle) {
        if (!bundle || typeof bundle !== 'object') {
            throw new Error('[CP_I18N] register(bundle) requires a dictionary object.');
        }
        var langs = ['zh', 'en'];
        for (var i = 0; i < langs.length; i++) {
            var lang = langs[i];
            var dict = bundle[lang] || {};
            for (var key in dict) {
                if (!Object.prototype.hasOwnProperty.call(dict, key)) continue;
                if (Object.prototype.hasOwnProperty.call(STRINGS[lang], key)) {
                    throw new Error('[CP_I18N] duplicate ' + lang + ' key: ' + key);
                }
                STRINGS[lang][key] = dict[key];
            }
        }
        rebuildMap();
        if (typeof document !== 'undefined' && document.body && document.readyState !== 'loading') {
            applyTranslations(document.body);
        }
    }

    function t(key, vars) {
        var tbl = STRINGS[_lang] || STRINGS[DEFAULT_LANG];
        var s = (tbl && tbl[key]) || (STRINGS[DEFAULT_LANG] && STRINGS[DEFAULT_LANG][key]) || key;
        if (vars && typeof s === 'string') {
            s = s.replace(/\{(\w+)\}/g, function (_, k) {
                return (vars[k] != null) ? String(vars[k]) : ('{' + k + '}');
            });
        }
        return s;
    }

    function getLang() { return _lang; }

    /* 切换语言。
     * opts.persist === false：只改内存状态、不写 localStorage，
     * 用于“应用站点默认语言”这类不该覆盖用户既有选择的场景。 */
    function setLang(l, opts) {
        if (SUPPORTED.indexOf(l) < 0) {
            console.warn('[CP_I18N] unsupported lang:', l);
            return;
        }
        var persist = !(opts && opts.persist === false);
        if (l === _lang) {
            if (persist) writeLang(l);
            return;
        }
        _lang = l;
        if (persist) writeLang(l);
        rebuildMap();
        applyTranslations();
        for (var i = 0; i < _listeners.length; i++) {
            try { _listeners[i](l); } catch (e) { console.error(e); }
        }
    }

    /* 同一站点的其它页面 / 标签页改了语言 → 这里跟着切换，
     * 保证“全站共用同一份语言记忆”。 */
    function syncFromStorage(event) {
        if (!event || event.key !== STORAGE_KEY) return;
        var v = event.newValue;
        if (SUPPORTED.indexOf(v) < 0) return;   // 记录被清除时保持当前语言
        if (v === _lang) return;
        _lang = v;
        rebuildMap();
        applyTranslations();
        for (var i = 0; i < _listeners.length; i++) {
            try { _listeners[i](v); } catch (e) { console.error(e); }
        }
    }

    function onChange(fn) {
        if (typeof fn === 'function') _listeners.push(fn);
    }

    function _ws1(s) {
        return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    }

    function _lookup(zhText) {
        if (zhText == null) return undefined;
        if (_map[zhText] !== undefined) return _map[zhText];
        var n = _ws1(zhText);
        if (n && _mapNorm[n] !== undefined) return _mapNorm[n];
        return undefined;
    }

    function _isSkippedEl(el) {
        if (!el) return true;
        if (el.classList && el.classList.contains('i18n-skip')) return true;
        var tag = el.tagName;
        return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT';
    }

    function isSkipNode(n) {
        var p = n.parentElement;
        if (!p) return true;
        return _isSkippedEl(p);
    }

    function translateTextNode(n) {
        if (!n || !n.parentElement || isSkipNode(n)) return;
        if (!n.nodeValue || !n.nodeValue.length) return;
        var pe = n.parentElement;
        var origZh = pe.getAttribute(_origZhAttr);
        if (origZh !== null) {
            var leading = (origZh.match(/^\s*/) || [''])[0];
            var trailing = (origZh.match(/\s*$/) || [''])[0];
            var core = origZh.slice(leading.length, origZh.length - trailing.length);
            var translated = _lookup(core);
            if (translated === undefined) translated = core;
            var newVal = leading + translated + trailing;
            if (n.nodeValue !== newVal) n.nodeValue = newVal;
            if (_lang === 'zh') pe.removeAttribute(_origZhAttr);
            return;
        }
        var raw = n.nodeValue;
        var trimmed = raw.trim();
        if (!trimmed) return;
        var hit = _lookup(trimmed);
        if (hit !== undefined) {
            var leading2 = (raw.match(/^\s*/) || [''])[0];
            var trailing2 = (raw.match(/\s*$/) || [''])[0];
            n.nodeValue = leading2 + hit + trailing2;
            pe.setAttribute(_origZhAttr, raw);
        }
    }

    function translateAttr(el, attr) {
        if (_isSkippedEl(el) || !el.hasAttribute(attr)) return;
        var cur = el.getAttribute(attr);
        if (!cur || !cur.trim()) return;
        var trimmed = cur.trim();
        var markAttr = I18N_ATTR_MARKER + '-' + attr;
        var origZh = el.getAttribute(markAttr);
        if (origZh !== null) {
            var translated = _lookup(origZh);
            if (translated === undefined) translated = origZh;
            if (cur !== translated) el.setAttribute(attr, translated);
            if (_lang === 'zh') el.removeAttribute(markAttr);
            return;
        }
        var hit = _lookup(trimmed);
        if (hit !== undefined) {
            el.setAttribute(attr, hit);
            el.setAttribute(markAttr, cur);
        }
    }

    function _walkerFilter(n) {
        if (!n.nodeValue || !n.nodeValue.length) return NodeFilter.FILTER_REJECT;
        if (!n.parentElement || isSkipNode(n)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
    }

    /* data-i18n values are trusted local dictionary entries and may contain
     * inline markup. User input must never be placed in a translation value. */
    function applyDataI18n(scope) {
        if (!scope || !scope.querySelectorAll) return;
        var els = scope.querySelectorAll('[data-i18n]');
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (_isSkippedEl(el)) continue;
            if (el.closest && el.closest('.i18n-skip')) continue;
            var key = el.getAttribute('data-i18n');
            if (!key) continue;
            if (_lang === 'zh') {
                var orig = el.getAttribute(_DI_STASH);
                if (orig !== null) {
                    if (el.innerHTML !== orig) el.innerHTML = orig;
                    el.removeAttribute(_DI_STASH);
                }
                continue;
            }
            var translated = STRINGS[_lang] && STRINGS[_lang][key];
            if (!translated) continue;
            if (el.getAttribute(_DI_STASH) === null) el.setAttribute(_DI_STASH, el.innerHTML);
            if (el.innerHTML !== translated) el.innerHTML = translated;
        }
    }

    function applyElementTextContent(scope) {
        if (!scope || !scope.querySelectorAll) return;
        var tags = 'p,li,h1,h2,h3,h4,h5,h6,div,span,td,th,button,label,a,caption,figcaption';
        var all = scope.querySelectorAll(tags);
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (!el || !el.children || el.children.length === 0) continue;
            if (_isSkippedEl(el)) continue;
            if (el.closest && el.closest('.i18n-skip')) continue;
            if (el.hasAttribute && el.hasAttribute('data-i18n')) continue;
            var tag = el.tagName;
            if (tag === 'PRE' || tag === 'CODE' || tag === 'SCRIPT' ||
                tag === 'STYLE' || tag === 'SVG' || tag === 'NOSCRIPT') continue;
            var tc = el.textContent;
            if (!tc) continue;
            var nTc = _ws1(tc);
            if (!nTc) continue;
            var translated = _mapNorm[nTc];
            if (translated === undefined) {
                if (_lang === 'zh') {
                    var origHtml = el.getAttribute(_TC_STASH);
                    if (origHtml !== null && el.innerHTML !== origHtml) el.innerHTML = origHtml;
                    el.removeAttribute(_TC_STASH);
                }
                continue;
            }
            if (el.getAttribute(_TC_STASH) === null) el.setAttribute(_TC_STASH, el.innerHTML);
            var textNodes = [];
            for (var j = 0; j < el.childNodes.length; j++) {
                if (el.childNodes[j].nodeType === 3) textNodes.push(el.childNodes[j]);
            }
            if (textNodes.length === 0) continue;
            for (var k = 0; k < textNodes.length - 1; k++) textNodes[k].nodeValue = '';
            textNodes[textNodes.length - 1].nodeValue = translated;
            el.removeAttribute(_origZhAttr);
        }
    }

    function translateDocMeta() {
        if (typeof document === 'undefined') return;
        try {
            if (document.documentElement) {
                var wantLang = (_lang === 'en') ? 'en' : 'zh-CN';
                if (document.documentElement.getAttribute('lang') !== wantLang) {
                    document.documentElement.setAttribute('lang', wantLang);
                }
            }
        } catch (_) { /* ignore */ }
        try {
            var cur = document.title;
            if (!_origTitle) _origTitle = cur;
            if (_lang === 'zh') {
                if (cur !== _origTitle) document.title = _origTitle;
                return;
            }
            var en = _lookup(cur);
            if (en === undefined) en = _lookup(_origTitle);
            if (en !== undefined && document.title !== en) document.title = en;
        } catch (_) { /* ignore */ }
    }

    function applyTranslations(scope) {
        if (typeof document === 'undefined' || !document.createTreeWalker) return;
        scope = scope || document.body;
        if (!scope) return;
        translateDocMeta();
        applyDataI18n(scope);
        var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
            acceptNode: _walkerFilter,
        });
        var node;
        while ((node = walker.nextNode())) translateTextNode(node);
        var sel = '[title], [aria-label], [placeholder], [data-tt], optgroup[label]';
        var els = scope.querySelectorAll ? scope.querySelectorAll(sel) : [];
        for (var i = 0; i < els.length; i++) {
            if (_isSkippedEl(els[i])) continue;
            for (var j = 0; j < I18N_ATTRS.length; j++) translateAttr(els[i], I18N_ATTRS[j]);
            if (els[i].tagName === 'OPTGROUP') translateAttr(els[i], 'label');
        }
        applyElementTextContent(scope);
    }

    function _translateSubtree(scope) {
        if (!scope) return;
        if (scope.nodeType === 3) { translateTextNode(scope); return; }
        if (scope.nodeType !== 1) return;
        applyDataI18n(scope);
        var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
            acceptNode: _walkerFilter,
        });
        var node;
        while ((node = walker.nextNode())) translateTextNode(node);
    }

    function startObserver() {
        if (_observer || typeof window === 'undefined' || !window.MutationObserver || !document.body) return;
        _observer = new MutationObserver(function (muts) {
            for (var i = 0; i < muts.length; i++) {
                var m = muts[i];
                if (m.type === 'characterData') {
                    translateTextNode(m.target);
                } else if (m.type === 'childList') {
                    for (var j = 0; j < m.addedNodes.length; j++) _translateSubtree(m.addedNodes[j]);
                }
            }
        });
        _observer.observe(document.body, { childList: true, characterData: true, subtree: true });
    }

    function autoInit() {
        if (typeof document === 'undefined') return;
        var onReady = function () {
            applyTranslations();
            startObserver();
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', onReady);
        } else {
            onReady();
        }
    }

    root.CP_I18N = {
        register: register,
        t: t,
        getLang: getLang,
        getSavedLang: getSavedLang,
        setLang: setLang,
        onChange: onChange,
        applyTranslations: applyTranslations,
        translateTextNode: translateTextNode,
        LANG: _lang,
        SUPPORTED: SUPPORTED,
    };

    rebuildMap();
    autoInit();

    /* 其它标签页改了语言 → 本页跟随（不写回，避免回环） */
    if (typeof root.addEventListener === 'function') {
        root.addEventListener('storage', syncFromStorage);
    }
})(typeof window !== 'undefined' ? window : this);
