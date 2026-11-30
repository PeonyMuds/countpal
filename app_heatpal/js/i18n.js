/* HeatPal — tool-owned heatmap, ident and PNG-export strings. */
(function (root) {
    'use strict';
    if (!root.CP_I18N || typeof root.CP_I18N.register !== 'function') {
        throw new Error('Load the shared i18n runtime before HeatPal i18n.');
    }
    root.CP_I18N.register({
        zh: {
            'analysis.noHeatmapData': '没有可导出的热图数据',
            'analysis.exportFail': '导出失败：canvas → blob 失败',
            'analysis.exportDpiReduced': '矩阵较大，导出分辨率已降低至 {dpi} dpi',
            'ident.hitsFmt': '已用引出线标注 {n} 个基因（共 {m} 个 token，全部命中）',
            'ident.hitsWithMissFmt': '已用引出线标注 {n} 个基因（共 {m} 个 token）；未找到：{miss}',
            'hm.noData': '无可绘制数据',
            'hm.emptyAfterFilter': '当前筛选下没有可绘制的行 / 列（请在 Tab 3 设置 GOI / 样本筛选）。',
            'hm.needLoadFirst': '请先在 Tab 1 载入数据后再绘制热图。',
            'hm.gradHigh': '高',
            'hm.gradLow': '低',
            'hm.logScale': 'log₂(x+1)',
            'hm.rawScale': '原值',
            'hm.zscore': '行 z-score',
            'hm.zeroOne': '行 0-1',
            'hm.noNorm': '不归一化',
            'hm.rowsCluster': '行聚类',
            'hm.colsCluster': '列聚类',
            'hm.rowsSort': '行按总和',
            'hm.colsSort': '列按总和',
            'hm.keepOrig': '保持原序',
            'hm.dimFmt': '{rows} 行 × {cols} 列（{parts}）',
            'hm.orderListCount': '共 {n} 项',
            'hm.orderListTruncated': '共 {total} 项，仅显示前 {n} 项',
        },
        en: {
            'analysis.noHeatmapData': 'No heatmap data to export',
            'analysis.exportFail': 'Export failed: canvas → blob failed',
            'analysis.exportDpiReduced': 'Matrix is large — export resolution reduced to {dpi} dpi',
            'ident.hitsFmt': 'Labelled {n} gene(s) with leader lines ({m} token(s), all matched)',
            'ident.hitsWithMissFmt': 'Labelled {n} gene(s) with leader lines ({m} token(s)); not found: {miss}',
            'hm.noData': 'No drawable data',
            'hm.emptyAfterFilter': 'No rows/columns to draw under the current filters (set GOI / sample filters in Tab 3).',
            'hm.needLoadFirst': 'Load data in Tab 1 first, then draw the heatmap.',
            'hm.gradHigh': 'High',
            'hm.gradLow': 'Low',
            'hm.logScale': 'log₂(x+1)',
            'hm.rawScale': 'Raw values',
            'hm.zscore': 'Row z-score',
            'hm.zeroOne': 'Row 0-1',
            'hm.noNorm': 'No normalization',
            'hm.rowsCluster': 'Rows: hierarchical clustering',
            'hm.colsCluster': 'Cols: hierarchical clustering',
            'hm.rowsSort': 'Rows: sort by sum',
            'hm.colsSort': 'Cols: sort by sum',
            'hm.keepOrig': 'Keep original order',
            'hm.dimFmt': '{rows} rows × {cols} cols ({parts})',
            'hm.orderListCount': '{n} items',
            'hm.orderListTruncated': '{total} items in total, showing the first {n}',
        },
    });
})(window);
