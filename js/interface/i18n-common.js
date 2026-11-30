/* CountPal — other shared interface strings. */
(function (root) {
    'use strict';
    if (!root.CP_I18N || typeof root.CP_I18N.register !== 'function') {
        throw new Error('Load js/interface/i18n.js before i18n-common.js.');
    }
    root.CP_I18N.register({
        zh: {
            'common.apply': '应用',
            'common.delimJoin': '，',
            'common.dunhao': '、',
            'common.noMatch': '无匹配',
            'common.colCountFmt': '{v} / {t} 列',
            'common.colCountFmt2': '{v} / {t} columns',
            'common.colCountFmt3': '{v} / {t}',
            'settings.title': '设置',
            'settings.menu.lang': '语言',
            'lang.zh': '中文',
            'lang.en': 'English',
        },
        en: {
            'common.apply': 'Apply',
            'common.delimJoin': ', ',
            'common.dunhao': ', ',
            'common.noMatch': 'No match',
            'common.colCountFmt': '{v} / {t}',
            'common.colCountFmt2': '{v} / {t} columns',
            'common.colCountFmt3': '{v} / {t}',
            'settings.title': 'Settings',
            'settings.menu.lang': 'Language',
            'lang.zh': 'Chinese',
            'lang.en': 'English',
        },
    });
})(window);
