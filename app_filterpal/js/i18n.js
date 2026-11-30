/* FilterPal — tool-owned GOI and sample-filter strings. */
(function (root) {
    'use strict';
    if (!root.CP_I18N || typeof root.CP_I18N.register !== 'function') {
        throw new Error('Load the shared i18n runtime before FilterPal i18n.');
    }
    root.CP_I18N.register({
        zh: {
            'analysis.loadDataForGoi': '请先加载数据，再设置 GOI 列表',
            'analysis.loadDataForSample': '请先加载数据，再进行样本筛选',
            'analysis.allRestored': '已恢复默认（全选）',
            'analysis.cleared': '已清空样本',
            'analysis.clearedNotice': '已清空：主表和热图不再保留任何样本列',
            'analysis.samplesAppliedFmt': '样本筛选已应用：保留 {n} 列',
            'analysis.samplesMissFmt': '样本筛选已应用：保留 {n} 列，{miss} 个未在数据中找到',
            'goi.cleared': 'GOI 已清空',
            'goi.appliedAllFmt': 'GOI 已应用：共 {n} 个',
            'goi.appliedMissFmt': 'GOI 已应用：{hit} 个命中，{miss} 个未在数据中找到',
            'goi.aliasHintFmt': '{name}（同义名：{aliases}）',
            'goi.ambiguousFmt': '{name} 匹配到多个：{cands}（请写更精确的名字）',
            'goi.summaryFmt': '已选 {n} · 命中 {m} 行',
            'goi.listMoreFmt': '仅显示前 {max} / {total} 个；用上方搜索框过滤',
            'goi.emptyData': '尚未载入数据。',
            'sample.emptyData': '尚未载入数据。',
        },
        en: {
            'analysis.loadDataForGoi': 'Load data first, then set the GOI list',
            'analysis.loadDataForSample': 'Load data first, then filter samples',
            'analysis.allRestored': 'Restored defaults (all selected)',
            'analysis.cleared': 'Samples cleared',
            'analysis.clearedNotice': 'Cleared: all sample columns were removed from the main table and the heatmap',
            'analysis.samplesAppliedFmt': 'Samples applied: kept {n} column(s)',
            'analysis.samplesMissFmt': 'Samples applied: kept {n} column(s), {miss} not found in data',
            'goi.cleared': 'GOI cleared',
            'goi.appliedAllFmt': 'GOI applied: {n} in total',
            'goi.appliedMissFmt': 'GOI applied: {hit} matched, {miss} not found in the data',
            'goi.aliasHintFmt': '{name} (alias: {aliases})',
            'goi.ambiguousFmt': '{name} matched multiple: {cands} (use a more specific name)',
            'goi.summaryFmt': 'Selected {n} · {m} row(s) matched',
            'goi.listMoreFmt': 'Showing first {max} / {total}; use the search box above to filter',
            'goi.emptyData': 'No data loaded yet.',
            'sample.emptyData': 'No data loaded yet.',
        },
    });
})(window);
