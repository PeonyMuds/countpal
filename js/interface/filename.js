/* =====================================================================
 * CountPal —— interface PalInterface · 导出文件名
 *
 * 本份（js/interface/filename.js）：所有导出（CSV / PNG / 改名模板…）的
 * 文件名时间戳统一走这里，格式只有一处：
 *
 *     yyyyMMdd_HHmmss      例：20261111_143025
 *
 * 文件名统一长这样（品牌段 → 时间戳 → 工具/中段）：
 *
 *     countpal_<时间戳>_<工具/源名>[_<中段>].<ext>
 *     例：countpal_20261111_143025_quantpal_cpm.csv
 *
 * 时间戳紧跟品牌段（countpal），所以在文件夹里按文件名排序（倒序）时，
 * 最新的结果排在最前面，不用逐个去看修改时间。
 *
 * 本地时区取时间；不含 Windows 文件名非法字符（: \ / * ? " < > |）。
 *
 * 对外接口（全局函数，工具脚本直接调用）：
 *     exportStamp(date?)                 → '20261111_143025'
 *     exportFileName(prefix, ext, mid?)  → 'countpal_20261111_143025_prefix[_mid].ext'
 *
 * 依赖：无（纯函数，任何页面单独加载都能用）
 * ===================================================================== */
'use strict';

/* 统一时间戳；不传参数取当前时间 */
function exportStamp(d) {
    const t = (d instanceof Date && !isNaN(d.getTime())) ? d : new Date();
    const p = n => String(n).padStart(2, '0');
    return t.getFullYear() + p(t.getMonth() + 1) + p(t.getDate()) + '_' +
           p(t.getHours()) + p(t.getMinutes()) + p(t.getSeconds());
}

/* 导出文件名：countpal_<时间戳>_<前缀>[_<中段>].<ext>
 *   exportFileName('countpal_filterpal', 'csv')        → countpal_20261111_143025_filterpal.csv
 *   exportFileName('countpal_quantpal', 'csv', 'cpm')  → countpal_20261111_143025_quantpal_cpm.csv
 *   前缀里自带的 countpal 品牌段会被提出来放在最前，时间戳紧跟其后；
 *   前缀没带品牌段时（PalInterface按源文件名兜底的情况）也会补上 countpal。
 *   ext 省略 → 只给到「品牌_时间戳_前缀」；mid 可传字符串或数组（数组按顺序拼接）。 */
function exportFileName(prefix, ext, mid) {
    const segs = ['countpal', exportStamp()];
    const p = prefix ? String(prefix) : '';
    const m = p.match(/^countpal[_-]*(.*)$/i);
    const rest = (m ? m[1] : p).replace(/^_+|_+$/g, '');
    if (rest) segs.push(rest);
    if (Array.isArray(mid)) mid.forEach(x => { if (x) segs.push(String(x)); });
    else if (mid) segs.push(String(mid));
    let name = segs.join('_');
    if (ext) name += '.' + String(ext).replace(/^\./, '');
    return name;
}
