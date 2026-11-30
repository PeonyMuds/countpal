/* =====================================================================
 * CountPal —— QuantPal 专属脚本 · CSV 下载
 *
 * 本份（js/download.js）：底栏【Download CSV】的「文件名」与「内容」。
 *
 * 共享层 main.js 的 downloadCurrentTabCsv() 提供两个钩子：
 *   toolCsvFileName(base, tabName) → 文件名；返回空串则退回「原文件名_表名.csv」
 *   toolCsvPayload(name)           → 下载内容 { header, rows }；返回 null 则沿用当前 state
 *
 * QuantPal 的约定：
 *   文件名：countpal_<yyyyMMdd_HHmmss>_quantpal_<单位>[_gt_<阈值>].csv
 *     · <单位>     = 当前表的数值单位（raw / cpm / tpm / fpkm）
 *     · _gt_<阈值> = 只有勾了「Hide low-expression rows」时才有，记录剔除低表达行的判据
 *                   （判据语义：所有样本列都 ≤ 阈值的行被剔除，即保留下来的行至少有一列 > 阈值）
 *                   文件名不能用 > < : " / \ | ? *（Windows 非法字符，浏览器也会替换掉），
 *                   故用 gt 表示「大于」
 *   内容：勾了「Hide low-expression rows」时只导出没被隐藏的行（与主表所见一致）；
 *        没勾时沿用共享层的全量 state。
 *
 * 依赖：共享层 core.js（state）、table.js（passesLowExpr）、
 *       filename.js（exportFileName）、normalize.js（qpEffectiveType）。
 * ===================================================================== */
'use strict';

/* 文件名中段：<单位>，勾了低表达过滤时再带上判据 <单位>_gt_<阈值> */
function qpFileTag() {
    const unit = qpEffectiveType() || 'raw';
    if (!state.lowExprOn) return unit;
    const v = Math.round((Number(state.lowExprVal) || 0) * 1000) / 1000;
    return unit + '_gt_' + v;
}

/* 下载文件名：countpal_<yyyyMMdd_HHmmss>_quantpal_<单位>[_gt_<阈值>].csv
   （时间戳格式由PalInterface filename.js 统一给出）
   没开低表达过滤时保持原约定：只有 process 阶段用本工具命名，其余阶段退回共享默认名；
   开了过滤时任何阶段都用带判据的名字 —— 导出的内容已经被过滤，文件名必须写清楚判据。 */
function toolCsvFileName(base, tabName) {
    if (!state.lowExprOn && tabName && tabName !== 'process') return '';
    return exportFileName('countpal_quantpal', 'csv', qpFileTag());
}

/* 下载内容：隐藏低表达行时，只导出没被隐藏的行（与主表所见一致）。
   判据与主表完全一致：所有样本（计数）列都 ≤ 阈值的行剔除，
   行名列与基因长度列不参与判断；一行都没有命中时照样导出只有表头的 CSV。 */
function toolCsvPayload(name) {
    if (!state.lowExprOn) return null;
    const rows = (state.rows || []).filter(r => passesLowExpr(r));
    return { header: state.header, rows: rows };
}
