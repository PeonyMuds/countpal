/* ClusterPal — tool-owned dictionary. Dynamic UI is currently native English. */
(function (root) {
    'use strict';
    if (!root.CP_I18N || typeof root.CP_I18N.register !== 'function') {
        throw new Error('Load the shared i18n runtime before ClusterPal i18n.');
    }
    root.CP_I18N.register({ zh: {}, en: {} });
})(window);
