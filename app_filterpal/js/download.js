/* =====================================================================
 * CountPal —— FilterPal 专属脚本 · CSV 下载
 *
 * 本份（js/download.js）：底栏【Download CSV】的「文件名」与「内容」。
 *
 * 共享层 main.js 的 downloadCurrentTabCsv() 提供两个钩子：
 *   toolCsvFileName(base, tabName) → 文件名；返回空串则退回「原文件名_表名.csv」
 *   toolCsvPayload(name)           → 下载内容 { header, rows }；返回 null 则沿用当前 state
 *
 * FilterPal 的约定：
 *   文件名：countpal_<yyyyMMdd_HHmmss>_filterpal.csv
 *   内容：筛选之后的结果（GOI 行筛选 + 样本列筛选），与主表所见一致
 *
 * 内容直接复用共享层 buildAppliedData('analysis')：它与【应用】传给下游的
 * 物化结果是同一份计算，行 = 可见行（GOI + 低表达过滤 + 当前排序，不受分页限制），
 * 列 = 按样本勾选保留并隐藏长度列、样本列按列名自然排序。
 * ===================================================================== */
'use strict';

/* 下载文件名：countpal_<yyyyMMdd_HHmmss>_filterpal.csv
   （时间戳格式由 PalInterface 的 filename.js 统一给出） */
function toolCsvFileName(base, tabName) {
    const dual = state.activeTab === 'analysis' && window.FilterPalPseudogene &&
        window.FilterPalPseudogene.isDualCsv();
    return exportFileName('countpal_filterpal', 'csv', dual ? 'non-pseudo' : null);
}

/* 下载内容：筛选之后的结果。
 *   只在 analysis 阶段生效（筛选条件本来就只在这里起作用）；
 *   其它阶段返回 null，沿用共享层的「全量 state」行为。
 *   筛选后行数为 0（GOI 全部未命中等）时照样导出只有表头的 CSV，
 *   不能退回全量数据 —— 那会把用户筛掉的东西又发出去；
 *   同理，样本全部取消勾选时只剩行名列（header 只有 1 列），也照常导出。 */
function toolCsvPayload(name) {
    if (state.activeTab !== 'analysis') return null;
    const payload = buildAppliedData('analysis');
    if (!payload || !payload.header || !payload.header.length) return null;

    // 与 buildAppliedData('analysis') 使用相同的列集合和列顺序生成 pseudo 文件
    const cols = [0];
    for (let c = 1; c < state.header.length; c++) {
        if (state.geneLenCols.has(c)) continue;
        if (state.sampleMask && !state.sampleMask.has(c)) continue;
        cols.push(c);
    }
    const ordered = cols.slice(1).sort((a, b) => naturalSort(String(state.header[a]), String(state.header[b])));
    cols.splice(1, cols.length - 1, ...ordered);

    const pseudo = window.FilterPalPseudogene && window.FilterPalPseudogene.getCsvPayload(cols);
    if (pseudo && pseudo.rows.length) {
        payload.extraFiles = [{
            header: pseudo.header,
            rows: pseudo.rows,
            fileName: exportFileName('countpal_filterpal', 'csv', 'pseudo')
        }];
    }
    return payload;
}
