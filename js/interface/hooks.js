/* ============================================================================
 *  countpal-hooks.js —— 工具钩子兜底（universal）
 * ----------------------------------------------------------------------------
 *  工具页只加载「PalInterface + 本工具专属层」：
 *
 *      js/interface/            PalInterface：core / layout / table / loader / main …
 *      js/<工具 id>/            工具层：只有该工具自己的脚本
 *
 *  PalInterface里有几处会顺手调用别的工具的能力（例如「数据载入后刷新换算卡片」
 *  会调 QuantPal 的 afterDataLoad）。为了让PalInterface不必关心当前跑的是哪个工具，
 *  这里给这些钩子一个空实现兜底：
 *
 *      · 本文件先加载 → PalInterface调用时安全
 *      · 工具层后加载 → 真实实现（同名 function 声明）自动覆盖这里的空实现
 *
 *  ⚠ 这里只能声明 function，不能用 const/let —— 否则工具脚本里的同名
 *    const 声明会因「重复声明」直接抛 SyntaxError，整个脚本加载失败。
 *
 *  ⚠ 事件绑定一律由工具脚本自己完成（见各工具 js/ 里的 bindXxxEvents），
 *    PalInterface不再直接调用工具专属函数；本文件里也只保留「PalInterface确实会调」
 *    的那几个钩子，避免出现静默 no-op 把 bug 藏起来。
 * ========================================================================== */
'use strict';

/* ------------------------------------------------------------
 * QuantPal · 行名映射 / 表达量换算 / 列名替换
 * 下面这些由PalInterface在数据载入、换算、切行名时调用；
 * 没有 QuantPal 的页面（如 TidyPal / FilterPal / HeatPal）走空实现。
 * --------------------------------------------------------- */
function afterDataLoad() { }
function appendGeneLengthColumn() { }
function applyNameMapping() { }
function closeRenameModal() { }
function importRenameCsv(file) { }
function isEnsGeneTable(rows) { return false; }
function putBackBase() { }
function renameDraftCount() { return 0; }
function renderDelimRows() { }
function renderRenameRows() { }
function selectNormKind(kind) { }
function switchRenameMode(mode) { }
/* 下载文件名钩子：工具脚本若已实现同名钩子则保留工具版本。
   这里不能用 function 声明 —— 全局同名声明按脚本加载顺序互相覆盖，
   而 TidyPal 的 editor.js 排在 hooks.js 之前加载，工具实现会被这里覆盖掉。 */
window.toolCsvFileName = (typeof toolCsvFileName === 'function')
    ? toolCsvFileName
    : function (base, tabName) { return ''; };
/* 下载内容钩子：工具可返回 { header, rows } 覆盖下载内容
   （FilterPal：导出 GOI / 样本筛选后的结果）。返回 null 表示沿用当前 state。 */
window.toolCsvPayload = (typeof toolCsvPayload === 'function')
    ? toolCsvPayload
    : function (name) { return null; };
function updateDelimPartOptions() { }
function updateMapCard() { }
function updateNormCard() { }
function updateRenameInfo() { }

/* ------------------------------------------------------------
 * 卡片三态判断钩子
 * PalInterface在需要决定「某张卡片此刻该显示成什么样」时调用工具层：
 *   toolCardState(cardName, fallback) → 'hidden' | 'inactive' | 'active'
 * 工具不实现（或返回 null）时PalInterface走自己的旧逻辑，行为不变。
 * 样式与状态写入一律走PalInterface接口 setCardState()。
 * --------------------------------------------------------- */
function toolCardState(cardName, fallback) { return fallback; }

/* ------------------------------------------------------------
 * 表格完整性检查钩子
 * PalInterface在「解析完表格」之后、「进入布局流程（长度列识别 / 列重排）」之前调用：
 *   toolIntegrityCheck(header, rows) → { ok: boolean, issues: number } 或 null（不检查）
 * 返回 ok:false 时PalInterface不跑布局流程，改为把解析结果原样交给工具层，
 * 由工具层提示用户手工修复；修好后工具层再调用PalInterface的 runLayoutStage() 补跑。
 * --------------------------------------------------------- */
function toolIntegrityCheck(header, rows) { return null; }

/* 表格有问题时，数据源卡片下方显示的提示文案（工具层给，PalInterface负责显示） */
function toolBlockedNotice(issues) { return null; }

/* ------------------------------------------------------------
 * 「后续流程锁」钩子
 * 表格体检不通过时，工具层把后续流程（长度列识别、行名来源切换、列名替换…）
 * 全部锁住：PalInterface在这里问一句「现在锁着吗」，锁着就把对应控件置灰。
 *   toolFlowBlocked() → true / false（默认 false = 不锁）
 * --------------------------------------------------------- */
function toolFlowBlocked() { return false; }

/* ------------------------------------------------------------
 * 以下三个钩子由 QuantPal 自己的 mapping.js 实现（同名 function 会覆盖），
 * PalInterface不再调用它们，因此这里不再重复声明空实现。
 *   onAppendLenToggle / onMapToggle / onSpeciesChange
 * --------------------------------------------------------- */
