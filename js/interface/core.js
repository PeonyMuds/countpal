/* =====================================================================
 * CountPal —— interface PalInterface · 全局状态 + 基础工具
 *
 * 本份（js/interface/core.js）：所有工具共用的状态、DOM 缓存与基础函数。
 * 必须在其它各份之前加载，提供：els / state / toast / 转义与格式化 /
 * parseCSV / computeDiff 等全局声明（普通 <script> 共享全局作用域）。
 *
 * 加载顺序（工具页底部）：
 *   core → layout → table → loader → main → …（各工具再加载自己的脚本）
 * ===================================================================== */
'use strict';

/* ---------------- 站点根目录相对前缀 ----------------
 * 站点根目录下既有 index.html（hub），也有 <工具 id>/index.html（工具页），
 * 工具页在子目录下，因此像 maps/… 这类资源需要按页面深度取前缀。
 * 做法：找到本文件自身的 src（<root>/js/interface/core.js），
 *      砍掉 "js/interface/core.js" 即得到 <root>/ 前缀（根目录页面为 ''，工具页为 '../'）。
 */
const CP_BASE = (function () {
    try {
        var scripts = document.getElementsByTagName('script');
        for (var i = 0; i < scripts.length; i++) {
            var src = scripts[i].getAttribute('src') || '';
            if (src && /js\/interface\/core\.js(\?.*)?$/.test(src)) {
                return src.replace(/js\/interface\/core\.js(\?.*)?$/, '');
            }
        }
    } catch (e) { /* ignore */ }
    return '';
})();

/* ---------------- DOM helpers ---------------- */
const els = {};
function cacheEls() {
    ['loadInfo',
     'sourceUrl', 'loadUrlBtn', 'openFileBtn', 'fileInput', 'dropZone',
     'statsCard', 'statsCardProcess', 'statsCardAnalysis',
     'main', 'mainEdit', 'editEmpty', 'mainTable', 'mainCanvas', 'tableCard', 'autoLenToggle', 'autoLenInfo',
     'lowExprToggle', 'lowExprVal', 'lowExprInfo',
     'manualLenToggle', 'manualLenRow', 'manualLenSel', 'appendLenToggle', 'appendLenSpeciesSel',
     'renameBtn', 'renameInfo', 'renameModal', 'renameCloseBtn', 'renameCancelBtn', 'renameApplyBtn',
     'renameClearBtn', 'renameTbody', 'renameFilter', 'renamePageInfo', 'renamePrevBtn',
     'renameNextBtn', 'renamePageSize', 'renameStatus',
     'renameTabManual', 'renameTabDelim',
     'renameDelim', 'renameDelimCaret', 'renameDelimDropdown', 'renameDelimPart', 'renameDelimTbody', 'renameDelimApplyBtn',
     'renameExportCsvBtn', 'renameImportCsvBtn', 'renameImportCsvFile',
     'cleanCard', 'editInfo',
     'editApplyBtn', 'editResetBtn', 'editDownloadBtn',
     'editSearchBtn', 'editDelEmptyBtn', 'editDedupBtn', 'editTrimBtn', 'editFindSuspectBtn',
     'searchDialog', 'searchInput', 'searchCloseBtn', 'searchPrevBtn', 'searchNextBtn', 'searchResult', 'searchCaseSensitive',
     'edPagerPrev', 'edPagerNext', 'edPagerInfo', 'edPagerSize', 'suspectDonut', 'searchDonut',
     'spreadsheet', 'egStatusLeft', 'editStatus',
     'mapCard', 'mapMartToggle', 'mapOrgdbToggle', 'martName', 'orgdbName', 'martNo', 'orgdbNo', 'martHit', 'orgdbHit', 'mapInfoTxt',
     'speciesSel', 'speciesInfo',
     'nameKeepSel', 'nameKeepInfo',
     'idCard', 'idSelSym', 'idSelId', 'idCardHint',
     'normCard', 'normRaw', 'normCpm', 'normTpm', 'normFpkm', 'normStatusTxt', 'normInfoTxt',
     'tableWrap', 'thead', 'tbody', 'pageSizeSel', 'prevBtn', 'nextBtn', 'pageInfoTxt',
     'toast',
     // —— 打开文件进度条（右侧主区域覆盖层） ——
     'loadProgress', 'loadProgressTitle', 'loadProgressFill', 'loadProgressStage', 'loadProgressPct', 'loadProgressDetail',
     // —— 顶部右上角使用说明：已改为 <a target="_blank" href="help.html">，无需 JS ——
     // —— 四 tab 导航 / 切换 ——
     'tabImport', 'tabProcess', 'tabAnalysis', 'tabPlot',
     'panelImport', 'panelProcess', 'panelAnalysis', 'panelPlot',
     // —— 分析层 (Tab 3) ——
     //   GOI 筛选 / 样本筛选 共用同一套 .filter-card 框架：
     //     - .filter-mode / .mode-opt          录入方式切换（粘贴 / 勾选）
     //     - .filter-pane                       对应模式的输入面板
     //     - .filter-actions / .filter-count   底部操作条
     //     - .filter-notice                     找不到的项等小提示
     //   两个卡片分别有独立的 {Paste,Check,Apply,Clear,Search,List,Count,Notice} 元素。
     'goiText', 'goiApplyBtn', 'goiClearBtn', 'goiInfo', 'goiNotice',
     'goiListSearch', 'goiList',
     'sampleListText', 'sampleApplyBtn', 'sampleClearBtn',
     'sampleSearch', 'sampleList', 'sampleCount', 'sampleNotice',
     // —— 热图 (Tab 4) ——
     'heatmapCanvas', 'canvasWrap',
     'hmLog', 'hmNormZ', 'hmNorm01', 'hmNormNone',
     'hmSortRows', 'hmSortCols', 'hmInfo',
        // —— 行/列顺序调整（拖拽调序）——
        'hmRowOrderCard', 'hmRowOrderMode', 'hmRowOrderReset', 'hmRowOrderList', 'hmRowOrderInfo',
        'hmColOrderCard', 'hmColOrderMode', 'hmColOrderReset', 'hmColOrderList', 'hmColOrderInfo',
     'hmCellW', 'hmCellWVal', 'hmCellH', 'hmCellHVal',
     'hmCellBorderOn', 'hmCellBorderColor', 'hmCellBorderW',
     'hmGradLow', 'hmGradMid', 'hmGradHigh', 'hmGradPalette', 'hmGradCustomBox', 'hmGradPos', 'hmGradW', 'hmGradH',
         'hmColLabelsOn', 'hmColLabelsPos',
         'hmRowLabelsMode', 'hmRowLabelsSide', 'hmRowIdentBox', 'hmRowIdentText', 'hmRowIdentInfo',
         'hmClusterRows', 'hmClusterCols',
                 'hmRowClusterIdentOn', 'hmRowClusterIdentPos', 'hmRowClusterIdentW', 'hmRowClusterIdentThick',
                 'hmColClusterIdentOn', 'hmColClusterIdentPos', 'hmColClusterIdentH', 'hmColClusterIdentThick',
                 'hmRowClusterOutsideLabels', 'hmRowClusterOutsideLabelsBox',
                 'hmColClusterOutsideLabels', 'hmColClusterOutsideLabelsBox',
         'hmDownloadDpi', 'hmDrawBtn', 'hmDownloadBtn'].forEach(id => els[id] = document.getElementById(id));
}

/* els 必须早于所有 DOMContentLoaded 回调填好：
   工具脚本（editor.js / rename.js / normalize.js …）在自己的 DOMContentLoaded 里绑定 els.*，
   而 cacheEls() 原本只在 main.js 的 init() 中调用；TidyPal 的 editor.js 排在 main.js 之前加载，
   工具回调先执行时 els 还是空对象 —— 形如 `if (els.x) els.x.onclick = …` 的绑定会被静默跳过，
   表现为按钮灰着/点了没反应，且不报错。
   core.js 是第一个被加载的脚本，这里注册的回调必然排在所有工具回调之前。 */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', cacheEls);
} else {
    cacheEls();
}

/* ---------------- 时间轴卡片状态 ----------------
 * data-card 标识 → DOM（.timeline-card）映射。
 * 每个卡片由 setCardApplied(cardName, applied) / setCardDisabled(cardName, disabled)
 * 控制 .is-applied / .is-pending / .is-disabled 类，从而切换配色。 */
const cardEls = {};
/* 一个 data-card 名可能对应多个 .timeline-card（例：stats 卡片在 Tab 1/2/3 各一张，
 *   共享同一份 rows/header 的状态机）。本表既可存单个元素，也可存元素数组；
 *   下面 setCardApplied / setCardDisabled / setCardInfo 都按"遍历所有"实现。 */
function cacheCards() {
    document.querySelectorAll('.timeline-card[data-card]').forEach(el => {
        const n = el.dataset.card;
        if (!n) return;
        if (cardEls[n] === undefined) {
            cardEls[n] = el;
        } else if (Array.isArray(cardEls[n])) {
            cardEls[n].push(el);
        } else {
            cardEls[n] = [cardEls[n], el];
        }
    });
}
function _cardList(name) {
    const v = cardEls[name];
    if (v === undefined || v === null) return [];
    return Array.isArray(v) ? v : [v];
}
function setCardApplied(name, applied) {
    for (const el of _cardList(name)) {
        /* 已经被工具用 setCardState 接管三态的卡片：applied 标记跟着状态走，
           这里不再覆盖（否则PalInterface的旧调用会跟工具的判断打架）。 */
        if (el.dataset.cardState) continue;
        el.classList.toggle('is-applied', !!applied);
        el.classList.toggle('is-pending', !applied);
        el.dataset.applied = applied ? 'true' : 'false';
    }
}
function setCardDisabled(name, disabled) {
    for (const el of _cardList(name)) {
        el.classList.toggle('is-disabled', !!disabled);
    }
}
function setCardInfo(name, text, kind) {
    for (const el of _cardList(name)) {
        let hint = el.querySelector('.card-info');
        if (!hint) {
            hint = document.createElement('span');
            hint.className = 'hint card-info';
            el.appendChild(hint);
        }
        setCallout(hint, kind, text || '');
    }
}

/* ---------------- 卡片三态：hidden / inactive / active ----------------
 * 卡片「长什么样」的唯一出口（全 interface 通用，样式见 css/interface/base.css）：
 *      setCardState(name, 'hidden'   | 'inactive' | 'active')
 *      getCardState(name) → 当前状态
 * 三种样子：
 *      hidden   —— 不渲染（工具判断：这张卡片此刻不该出现）
 *      inactive —— 灰底 + 虚线描边（工具判断：出现了，但暂不可用 / 未就绪）
 *      active   —— 主色高亮（工具判断：可用了，就是原来的 .is-applied 观感）
 *
 * 工具只负责「给哪个状态」的判断，不自己写 class / style；
 * active / inactive 会同步 .is-applied / .is-pending 与 dataset.applied，
 * 这样既有的 setCardApplied 与 captureTabUI / restoreTabUI 快照机制不用改也能对上。 */
const CARD_STATE = { HIDDEN: 'hidden', INACTIVE: 'inactive', ACTIVE: 'active' };

function setCardState(name, state) {
    const st = (state === CARD_STATE.HIDDEN || state === CARD_STATE.INACTIVE || state === CARD_STATE.ACTIVE)
        ? state
        : CARD_STATE.INACTIVE;
    for (const el of _cardList(name)) {
        el.dataset.cardState = st;
        el.hidden = (st === CARD_STATE.HIDDEN);
        el.classList.toggle('is-card-active', st === CARD_STATE.ACTIVE);
        el.classList.toggle('is-card-inactive', st === CARD_STATE.INACTIVE);
        if (st === CARD_STATE.ACTIVE) {
            el.dataset.applied = 'true';
            el.classList.add('is-applied');
            el.classList.remove('is-pending');
        } else if (st === CARD_STATE.INACTIVE) {
            el.dataset.applied = 'false';
            el.classList.remove('is-applied');
            el.classList.add('is-pending');
        }
    }
    return st;
}

/* 读当前状态；没写过 data-card-state 时按老规则反推（隐藏 / 已应用 / 未应用）。 */
function getCardState(name) {
    const list = _cardList(name);
    if (!list.length) return null;
    const el = list[0];
    const st = el.dataset.cardState;
    if (st) return st;
    if (el.hidden) return CARD_STATE.HIDDEN;
    return el.classList.contains('is-applied') ? CARD_STATE.ACTIVE : CARD_STATE.INACTIVE;
}

function toast(msg, type = '') {
    const t = els.toast;
    t.textContent = msg;
    t.className = 'toast' + (type ? ' ' + type : '');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.add('hidden'), type === 'err' ? 7000 : 3500);
}

/* ---------------- 通用 callout（卡片里的提示条）----------------
 * 外观在 css/interface/base.css（.callout / .panel > .hint 自动生效），
 * 这里只提供三个小工具给各工具调：
 *   setCallout(el, kind, text)  设类型 + 文字（一步到位）
 *   calloutKind(el, kind)       只换类型，文字不动
 *   createCallout(kind, text)   造一条新的提示条元素
 * 类型：info（默认，蓝）/ tip（绿灯泡）/ ok（绿对勾）/ warn（琥珀三角）/ danger（红叉）
 */
const CALLOUT_KINDS = ['info', 'tip', 'ok', 'warn', 'danger'];

function calloutKind(el, kind) {
    if (!el || !kind) return;
    el.setAttribute('data-callout', CALLOUT_KINDS.indexOf(kind) >= 0 ? kind : 'info');
}

function setCallout(el, kind, text) {
    if (!el) return;
    if (kind) calloutKind(el, kind);
    if (text !== undefined) el.textContent = (text === null ? '' : String(text));
}

function createCallout(kind, text) {
    const el = document.createElement('div');
    el.className = 'hint callout';
    setCallout(el, kind, text);
    return el;
}

/* ---------------- 物种判定（共享层） ----------------
 * 行名 / 基因 id 列里出现 Ensembl ID 时按前缀判断人 or 鼠：
 *   ENSG…    → human      ENSMUSG… → mouse
 * 认不出返回 null，交给用户在下拉里手动选。
 * 各物种的映射 / 长度文件名也在这里登记，工具页与独立工具页共用。 */
const SPECIES_META = {
    human: {
        label: 'Human', idLabel: 'ENSG…', idRe: /^ENSG\d/i,
        files: {
            mart:   CP_BASE + 'maps/mapping_biomart.tsv',
            orgdb:  CP_BASE + 'maps/mapping_orgdb.tsv',
            length: CP_BASE + 'maps/genelength.tsv',
        },
    },
    mouse: {
        label: 'Mouse', idLabel: 'ENSMUSG…', idRe: /^ENSMUSG\d/i,
        files: {
            mart:   CP_BASE + 'maps/mapping_biomart_mouse.tsv',
            orgdb:  CP_BASE + 'maps/mapping_orgdb_mouse.tsv',
            length: CP_BASE + 'maps/genelength_mouse.tsv',
        },
    },
};
/* Ensembl ID：ENS 后物种缩写可为空（人 ENSG）/ 非空（小鼠 ENSMUSG、大鼠 ENSRNOG），允许带版本号 */
const ENS_RE = /^ENS[A-Z]*G\d+(\.\d+)?$/i;
function isEnsemblId(v) { return ENS_RE.test(String(v == null ? '' : v).trim()); }
/* 当前生效物种：手动指定优先，否则用自动识别结果（null = 未能识别） */
function currentSpecies() {
    if (!state) return null;
    return state.speciesManual && state.speciesManual !== 'auto'
        ? state.speciesManual
        : (state.speciesDetected || null);
}
/* 自动识别物种：抽样前 3000 个行名，只在“形态合法的 Ensembl ID”里按前缀计票；
 * 得票多者占 Ensembl 总数 ≥90% 才采信，否则返回 null（提示手动选择）。 */
function detectEnsSpecies(nameList) {
    const arr = Array.isArray(nameList) ? nameList : [];
    const n = Math.min(arr.length, 3000);
    const cnt = { human: 0, mouse: 0, other: 0 };
    let ens = 0;
    for (let i = 0; i < n; i++) {
        const s = String(arr[i] == null ? '' : arr[i]).trim();
        if (!isEnsemblId(s)) continue;
        ens++;
        if (SPECIES_META.human.idRe.test(s)) cnt.human++;
        else if (SPECIES_META.mouse.idRe.test(s)) cnt.mouse++;
        else cnt.other++;
    }
    if (!ens) return null;
    const win = cnt.human >= cnt.mouse ? 'human' : 'mouse';
    const share = Math.max(cnt.human, cnt.mouse) / ens;
    return share >= 0.9 ? win : null;
}

/* ---------------- 打开文件进度条（覆盖在右侧主区域中央） ----------------
 * LoadProgress.show(title) / stage(text) / set(frac, detail) / hide()
 * set() 做了节流：DOM 写入至少间隔 60ms，避免进度更新本身拖慢分片解析。
 */
const LoadProgress = {
    _last: 0,
    _timer: null,
    _next: null,
    show(title) {
        if (!els.loadProgress) return;
        els.loadProgressTitle.textContent = title || '';
        els.loadProgressFill.style.width = '0%';
        els.loadProgressStage.textContent = '';
        els.loadProgressPct.textContent = '';
        els.loadProgressDetail.textContent = '';
        els.loadProgress.hidden = false;
        this._last = 0;
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this._next = null;
    },
    stage(text) {
        if (!els.loadProgress || els.loadProgress.hidden) return;
        els.loadProgressStage.textContent = text || '';
    },
    set(frac, detail) {
        if (!els.loadProgress || els.loadProgress.hidden) return;
        this._next = [frac, detail];
        if (this._timer) return;
        const flush = () => {
            this._timer = null;
            if (!this._next || !els.loadProgress || els.loadProgress.hidden) return;
            const [f, d] = this._next;
            this._next = null;
            const pct = Math.round(Math.max(0, Math.min(1, f)) * 100);
            els.loadProgressFill.style.width = pct + '%';
            els.loadProgressPct.textContent = pct + '%';
            els.loadProgressDetail.textContent = d || '';
        };
        const now = performance.now();
        if (now - this._last >= 60) { flush(); this._last = performance.now(); }
        else this._timer = setTimeout(flush, 60);
    },
    hide() {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this._next = null;
        if (!els.loadProgress) return;
        els.loadProgress.hidden = true;
    },
};

/* 让出主线程一帧：分片处理之间调用，保证进度条与页面能够重绘 */
function yieldUI() {
    return new Promise(resolve => setTimeout(resolve, 0));
}

/* ---------------- 流式 CSV 行解析器（可跨分片喂入，RFC 4180 语义） ----------------
 * 解析规则与 parseCSV() 完全一致（引号转义 ""、引号内跨行、\r 忽略），
 * 但数据可以在任意字符位置切成多个分片依次喂入 feedChunk()，
 * 解析器内部维持跨分片的引号 / 行 / 单元格状态 —— 用于大文件分片解析。
 * 已知限制：若『""』转义恰好横跨两个分片的边界，可能被误判（计数矩阵单元格极少含引号，可忽略）。
 * delim 支持 ',' 或 '\t'（由加载方按首行嗅探决定）。
 */
function createRowParser(delim) {
    let row = [], cell = '', inQ = false;
    let carry = '';   // 当前记录在「此前分片」中的原始文本（跨分片续接用）
    let recStart = 0; // 当前记录在「当前分片」中的起始下标
    return {
        feedChunk(text, onRow, onRaw) {
            recStart = 0;
            for (let i = 0; i < text.length; i++) {
                const c = text[i];
                if (inQ) {
                    if (c === '"') {
                        if (text[i + 1] === '"') { cell += '"'; i++; }
                        else inQ = false;
                    } else cell += c;
                } else if (c === '"') inQ = true;
                else if (c === delim) { row.push(cell); cell = ''; }
                else if (c === '\n') {
                    row.push(cell);
                    // 吐出这条记录在原始文档中的原文（供「编辑原始文本」使用）
                    if (onRaw) onRaw(carry + text.slice(recStart, i + 1));
                    carry = '';
                    recStart = i + 1;
                    onRow(row); row = []; cell = '';
                }
                else if (c === '\r') { /* ignore */ }
                else cell += c;
            }
            // 分片结束，记录还没闭合 → 把本分片剩余原文并入 carry
            if (recStart < text.length) carry += text.slice(recStart);
        },
        finish(onRow, onRaw) {
            if (cell !== '' || row.length) {
                row.push(cell);
                if (onRaw && carry) onRaw(carry);
                onRow(row);
            }
            row = []; cell = ''; inQ = false; carry = ''; recStart = 0;
        },
    };
}

/* ---------------- 悬浮提示 tooltip（data-tt / 原生 title） ----------------
 * · data-tt：任意元素加 data-tt="文本" 即可（换行写成 &#10;，显示时保留）；
 * · 原生 title：hover / 聚焦时临时收走 title，改用同一张卡片显示，离开后原样写回，
 *   全站就只有一种悬浮提示，也不会再弹浏览器默认的小提示框。
 * 提示在页面顶层用 fixed 定位，不会被侧栏滚动容器裁掉；
 * 文本可在运行时改写（如映射源状态、换算卡片说明），下次 hover 立即生效。 */
let _ttEl = null, _ttOwner = null;
const _ttNativeTitle = new WeakMap();       // 暂存被收走的 title，不往 DOM 里塞额外属性
function ttEl() {
    if (!_ttEl) {
        _ttEl = document.createElement('div');
        _ttEl.className = 'tt';
        document.body.appendChild(_ttEl);
    }
    return _ttEl;
}
function ttParkTitle(el) {
    if (!el || !el.getAttribute) return;
    const t = el.getAttribute('title');
    if (!t) return;
    _ttNativeTitle.set(el, t);
    el.removeAttribute('title');
}
function ttRestoreTitle(el) {
    if (!el || !_ttNativeTitle.has(el)) return;
    el.setAttribute('title', _ttNativeTitle.get(el));
    _ttNativeTitle.delete(el);
}
function ttText(owner) {
    if (!owner || !owner.getAttribute) return '';
    return owner.getAttribute('data-tt') || _ttNativeTitle.get(owner) || owner.getAttribute('title') || '';
}
function ttShow(owner) {
    if (owner !== _ttOwner) ttHide();
    ttParkTitle(owner);
    const txt = ttText(owner);
    if (!txt) { ttHide(); return; }
    _ttOwner = owner;
    const el = ttEl();
    el.textContent = txt;
    el.classList.add('show');
    const r = owner.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight, pad = 8;
    let left = r.left + r.width / 2 - w / 2;
    let top = r.bottom + 9, side = 'bottom';
    if (top + h > window.innerHeight - pad) {           // 下方放不下 → 改放上方
        top = Math.max(pad, r.top - h - 9);
        side = 'top';
    }
    left = Math.min(Math.max(pad, left), Math.max(pad, window.innerWidth - w - pad));
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
    el.dataset.side = side;
    const ax = r.left + r.width / 2 - left;
    el.style.setProperty('--tt-arrow-x', Math.round(Math.max(12, Math.min(w - 12, ax))) + 'px');
}
function ttHide() {
    if (_ttEl) _ttEl.classList.remove('show');
    if (_ttOwner) { ttRestoreTitle(_ttOwner); _ttOwner = null; }
}

function initTooltips() {
    const owner = e => {
        if (!e.target || !e.target.closest) return null;
        /* title 在显示期间被收走了，先认当前正在显示的元素，避免元素内部移动时提示闪掉 */
        if (_ttOwner && _ttOwner.contains(e.target)) return _ttOwner;
        const tagged = e.target.closest('[data-tt]');
        if (tagged) return tagged;
        const titled = e.target.closest('[title]');
        if (!titled || titled.tagName === 'OPTION' || titled.tagName === 'OPTGROUP') return null;
        return titled;
    };
    document.addEventListener('mouseover', e => { const o = owner(e); if (o) ttShow(o); else ttHide(); });
    document.addEventListener('mouseout', e => {
        if (!_ttOwner) return;
        const to = e.relatedTarget;
        if (to && to.nodeType === 1 && (_ttOwner === to || _ttOwner.contains(to))) return;
        ttHide();
    });
    document.addEventListener('focusin', e => { const o = owner(e); if (o) ttShow(o); });
    document.addEventListener('focusout', ttHide);
    window.addEventListener('scroll', ttHide, true);   // 滚动 / 改窗口大小后位置会失效 → 先隐藏
    window.addEventListener('resize', ttHide);
}

const esc = (s) => String(s).replace(/[&<>"']/g,
    c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* 自然排序比较函数：正确处理字符串中的数字（1-TB-1 < 1-TB-2 < 1-TB-10） */
function naturalSort(a, b) {
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

function fmtBytes(n) {
    if (n == null || isNaN(n)) return '-';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
}
function fmtNum(raw) {
    if (raw === '' || raw == null) return '<span class="empty-cell">·</span>';
    const s = String(raw).trim();
    if (/^-?\d+$/.test(s)) return Number(s).toLocaleString('en-US');
    if (/^-?\d*\.?\d+(e[+-]?\d+)?$/i.test(s)) {
        const n = Number(s);
        if (isFinite(n)) {
            if (n === 0) return '0';
            const a = Math.abs(n);
            // 换算模式（CPM/TPM/FPKM）：底层保留全精度，显示统一给 2 位小数
            const isNorm = !!(state.norm && state.norm.kind && state.norm.kind !== 'raw');
            if (isNorm) {
                if (a >= 1e6) return n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
                if (a >= 1e-4) return n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
                return n.toExponential(2);
            }
            // Tab 3 (analysis) 格式化规则：检测是否全整数，全整数显示整数，有小数统一保留两位
            if (state.activeTab === 'analysis') {
                // 检测当前表格是否全部为整数（null/undefined = 未算过；false 也是有效结果，不能再重算）
                if (state._hasDecimalCache == null) {
                    let hasDecimal = false;
                    outer: for (const row of state.rows) {
                        for (let c = 1; c < row.length; c++) {
                            if (state.geneLenCols.has(c)) continue;  // 跳过基因长度列
                            const val = row[c];
                            if (val === '' || val == null) continue;
                            const num = Number(val);
                            if (isFinite(num) && num !== Math.floor(num)) {
                                hasDecimal = true;
                                break outer;
                            }
                        }
                    }
                    state._hasDecimalCache = hasDecimal;
                }
                // 根据检测结果格式化当前数值
                if (state._hasDecimalCache) {
                    // 有小数：统一保留两位小数
                    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                } else {
                    // 全整数：显示整数
                    return Math.round(n).toLocaleString('en-US');
                }
            }
            if (a >= 1e6) return n.toLocaleString('en-US', { maximumFractionDigits: 4 });
            if (a >= 1e-4) return String(+n.toFixed(6));
            return n > 0 ? n.toExponential(6).replace(/\.?0+e/, 'e') : n.toExponential(6);
        }
    }
    return esc(s);
}
function fmtTime(d) {
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/* ---------------- state ---------------- */
const state = {
    sourceName: '',        // 当前数据源文件名（用于下载时拼默认文件名；非监视文件相关）
    header: [],
    rows: [],              // 数据行（数组的数组，均不含表头）
    prevRowMap: null,      // Map: 首列值 -> cells[]（上一快照，用于差异检测）
    added: new Set(),
    changedOf: new Map(),  // geneid -> [colIdx,...]
    geneLenKeys: new Set(), // 已识别的“基因长度”列名（规范化名；同数据源跨自动刷新持久记忆）
    autoLenOn: true,        // 【自动识别基因长度列】开关（默认开）：每次载入按列名自动识别
    manualLenOn: false,     // 【手动指定基因长度列】开关（与 autoLenOn 互斥）
    manualLenCol: -1,       // 手动模式下选中的列索引（-1 = 未选）
    appendLenOn: false,     // 【Append 基因长度列】开关（与 auto / manual 互斥）
    appendLenStats: null,   // 最近一次追加状态：loading / error 或 matched、total、species、column
    geneLenCols: new Set(), // 由 geneLenKeys 推导的当前列索引（基因长度列，区别于样本计数列）
    autoLenCols: new Set(), // 列名像长度且整列为整数的列索引（“低表达行”过滤时同样跳过，避免 Length 挡掉过滤）
    lastSrcKey: null,       // 基因长度识别结果绑定到哪个数据源（srcName）
    sort: { col: 0, dir: 1 },
    lowExprOn: false,      // 隐藏低表达行：所有样本（计数）列都 ≤ 阈值则隐藏
    lowExprVal: 0,         // 阈值；默认 0 = 只去掉整行全为 0（未表达）的行
    // Ensembl → Gene Symbol 行名映射模块
    nameBase: null,        // 当前表“未做映射”的原始行名数组（对齐 state.rows 下标）
    colBase: null,         // 当前表各列的“原始列名”数组（对齐 state.header 下标；列被移动/删除时同步）
    colMap: null,          // 当前表各列 → 原始文档列号 的映射（-1 = 手工新增列，无原始来源）
    rawRecords: null,      // 原始文档逐条记录原文（对齐 state.rows 下标；编辑原始文本时用）
    rawHeaderText: '',     // 原始文档的表头行原文
    rawDelim: ',',         // 原始文档使用的分隔符（',' 或 '\t'）
    // 列名（样本名）手动替换模块：均以“原始列名 colBase[c]”为键，跨刷新重放
    renameMap: new Map(),  // 原始列名 -> 新列名（用户指定）
    renameFrom: new Map(), // 原始列名 -> 替换前的显示名（用于“按原名搜索”与表头小字提示）
    isEnsGene: false,      // 当前表行名是否绝大多数是 Ensembl 形态（决定模块显示）
    speciesDetected: null, // 自动识别结果：'human' | 'mouse' | null（未识别）
    speciesManual: 'auto', // 下拉框手动指定：'auto' | 'human' | 'mouse'
    // 行名来源（Gene ID / Gene Symbol）选择：relayout 删列前留存两列的原始值，
    // 供 Tab 1 左侧【行名与基因标识列】卡片切换（表格里始终只保留一列标识）
    // { symName, symVals[], idName, idVals[], active:'sym'|'id', dupCount, dupSample }
    nameChoices: null,
    mapOn: { mart: false, orgdb: false },   // 两个映射源开关
    mapOrder: [],          // 开启先后顺序（先开在前 = 第 1 轮在前）
    mapCache: {},          // "物种/id" -> Map(ENS→Symbol)；null/无 = 未加载或失败
    mapStats: null,        // { mapped, unmapped } 上次应用结果
    // 表达量换算（CPM / TPM / FPKM）模块
    norm: {
        kind: 'raw',       // 'raw' | 'cpm' | 'tpm' | 'fpkm'；raw = 不换算
        lenCol: -1,        // 当前用作基因长度的列索引（TPM/FPKM）
        cols: [],          // 参与换算的样本（计数）列索引
        base: null,        // 换算前的原始数值快照（二维 [行][cols 顺序]）；null = 当前即原始
        info: '',          // 上次换算的完成信息
    },
    page: 0,
    pageSize: 100,
    // ============ 四 tab 布局状态（countpal-analysis.js 维护） ============
    activeTab: 'import',   // 'import' | 'process' | 'analysis' | 'plot'
    // —— 分析层（Tab 3） ——
    goiSet: null,          // Set<string> 小写归一化后的 GOI 集合；null=未启用
    goiInputText: '',      // GOI 粘贴框的原始文本（保留别名写法 / 未命中项，回填时用）
    // —— 样本筛选（Tab 3）：用列索引开启（默认全部）；0 列与外参会从主表与热图同时移除
    sampleMask: null,      // Set<number> 当前可见的列索引；null=全部可见
    // —— 热图（Tab 4） ——
    //  主体可变形：cellW/cellH 决定 grid 主矩形；其他元素（行名 / 列名 / gradient / ident / 树状分支）
    //  都以这个主矩形为锚点排版，cellW 或 cellH 变化时其他元素自动跟随。
    heatmap: {
            /* --- 数据参数 --- */
            log: true,        // log2(x+1) 变换
            norm: 'z',        // 'z' | '01' | 'none'
            sortRows: true,   // 行按总表达量排序
            sortCols: false,  // 列按总表达量排序（默认关闭：列顺序默认保持 Tab3 的从左到右顺序）
            /* --- 行 / 列顺序来源（'orig' | 'sum' | 'manual'） ---
             *   orig  —— 原始顺序（行 = Tab3 的 GOI 命中顺序，列 = Tab3 的从左到右顺序）
             *   sum   —— 按总表达量排序（等价于旧的 sortRows / sortCols 勾选）
             *   manual—— 用户在「行/列顺序调整」卡片里拖拽出来的顺序
             *   优先级：聚类 > manual > sum > orig（聚类开启时由聚类决定顺序） */
            rowOrderMode: 'sum',   // 行顺序来源
            colOrderMode: 'orig',  // 列顺序来源
            rowOrder: null,        // 手动行顺序（存 state.rows 的原始下标）
            colOrder: null,        // 手动列顺序（存 state.header 的原始下标）
            rowOrderFp: '',        // 数据指纹：数据换了就丢弃旧的手动顺序
            colOrderFp: '',

            /* --- 几何（可变形主体） --- */
            cellW: 18,        // 单元格宽（px，CSS 像素）
            cellH: 18,        // 单元格高

            /* --- 格子边框 --- */
            cellBorderOn: true,
            cellBorderColor: '#cbd5e1',
            cellBorderW: 1,

            /* --- Gradient 颜色配置 ---
             *   gradPalette: 色卡 key（'RdBu' | 'RdYlBu' | 'PiYG' | 'BrBG' | 'PuOr' | 'viridis'
             *                            | 'magma' | 'plasma' | 'inferno' | 'GnBu' | 'YlOrRd' | 'Greys'
             *                            | 'custom'）
             *     选非 custom 时，gradLow/Mid/High 会被对应色卡覆盖（持久化也存覆盖后的色，便于跨 tab 稳定） */
            gradPalette: 'RdBu',  // 默认红蓝（pheatmap / ColorBrewer RdBu，z-score 经典）
            gradLow: '#67001f',   // 低值端（与 RdBu 一致；custom 时由用户改）
            gradMid: '#f7f7f7',   // 中值
            gradHigh: '#053061',  // 高值端
            gradPos: 'right',     // 'right' | 'bottom' | 'left' | 'top' | 'none'
            gradW: 12,            // gradient 条形"宽度"：垂直条 = 水平宽度；水平条 = 垂直厚度；0 = 默认 12
            gradH: 0,             // gradient 条形"长度"：垂直条 = 长度；水平条 = 水平长度；0 = 自动 = 矩阵对应维度

            /* --- 列名 --- */
            colLabelsOn: true,
            colLabelsPos: 'top',  // 'top' | 'bottom'

            /* --- 行名（3 种模式 × 2 个位置） --- */
            rowLabelsMode: 'all',     // 'all' | 'none' | 'ident'
            rowLabelsSide: 'left',    // 'left' | 'right'
            rowIdentText: '',         // ident 模式下的用户输入（多行/逗号/空格分隔）

            /* --- 聚类（独立控制 ident line） --- */
            clusterRows: false,           // 行做真实层次聚类（1-Pearson + average linkage）
            clusterCols: false,           // 列做真实层次聚类
            // 行聚类 ident line：与列聚类 ident line 独立开关、可独立设位置、可独立设横向宽度、可调线宽
            rowClusterIdentOn:    true,   // 是否显示行聚类树状分支
            rowClusterIdentPos:   'left', // 'left' | 'right'：行聚类树状分支放主矩形哪一侧（独立于行名）
            rowClusterIdentW:     40,     // 行聚类 ident line 占据的横向宽度（CSS px）
            rowClusterIdentThick: 1,      // 行聚类 ident line 描边粗细（CSS px）
            rowClusterOutsideLabels: false,// 把行聚类 ident line 放在行名外侧（需行聚类 + ident line + 行名 all + 同侧）
            // 列聚类 ident line：与行聚类 ident line 独立开关、可独立设位置、可独立设纵向高度、可调线宽
            colClusterIdentOn:    true,   // 是否显示列聚类树状分支
            colClusterIdentPos:   'top',  // 'top' | 'bottom'：列聚类树状分支放主矩形哪一侧
            colClusterIdentH:     40,     // 列聚类 ident line 占据的纵向高度（CSS px）
            colClusterIdentThick: 1,      // 列聚类 ident line 描边粗细（CSS px）
            colClusterOutsideLabels: false,// 把列聚类 ident line 放在列名外侧（需列聚类 + ident line + 列名 + 同侧）

            /* --- 下载 --- */
            downloadDpi: 300,

            /* --- 聚类缓存（不持久化，每次热图重算） --- */
            rowCluster: null, // { order: number[], height: number[] } | null
            colCluster: null,
        },
};

/* ---------------- 四 tab 顺序（apply / restore 用） ---------------- */
const TAB_ORDER = ['import', 'process', 'analysis', 'plot'];
const TAB_LABEL_KEY = { import: 'tab.tabImport', process: 'tab.tabProcess', analysis: 'tab.tabAnalysis', plot: 'tab.tabPlot' };
function tTabLabel(name) {
    var I = window.CP_I18N, k = TAB_LABEL_KEY[name];
    return I && k ? I.t(k) : (k || name);
}
// 向后兼容：保留同名常量为函数（每次返回当前语言文案的对象）
function TAB_LABELS() {
    var m = {};
    for (var k in TAB_LABEL_KEY) m[k] = tTabLabel(k);
    return m;
}

/* 每个 Tab 的工作快照彼此独立；应用时只把 header/rows 作为纯数据送到下一个 Tab。
 * 工作快照另外保存本 Tab 的排序、筛选、换算和卡片运行状态。 */
state.tabSnapshots = {
    import:   null,
    process:  null,
    analysis: null,
    plot:     null,
};
// Tab 1 的【还原】专用：保存刚载入的原始 CSV（用户尚未做任何编辑器 / 换算改动）
state.originalSnapshot = null;
state.receivedData = { import: null, process: null, analysis: null, plot: null };
state.tabUI = { import: null, process: null, analysis: null, plot: null };

const TAB_LOCAL_FIELDS = ['sourceName', 'geneLenKeys', 'autoLenOn', 'manualLenOn', 'manualLenCol', 'appendLenOn', 'appendLenStats', 'lastSrcKey',
    'lowExprOn', 'lowExprVal', 'sampleMask', 'speciesDetected', 'speciesManual', 'mapOn', 'nameKeep',
    'mapOrder', 'mapStats', 'heatmap', 'pageSize'];
function defaultTabLocal() {
    return { sourceName: '', geneLenKeys: new Set(), autoLenOn: true, manualLenOn: false, manualLenCol: -1,
        appendLenOn: false, appendLenStats: null, lastSrcKey: null,
        lowExprOn: false, lowExprVal: 0, sampleMask: null,
        speciesDetected: null, speciesManual: 'auto', mapOn: { mart: false, orgdb: false },
        nameKeep: 'symbol',   // 行名保留模式：'symbol' = 映射命中显示 Symbol；'ens' = 一律保留 Ensembl ID
        mapOrder: [], mapStats: null, pageSize: 100,
        heatmap: {
            log: true, norm: 'z', sortRows: true, sortCols: false,
            rowOrderMode: 'sum', colOrderMode: 'orig',
            rowOrder: null, colOrder: null, rowOrderFp: '', colOrderFp: '',
            cellW: 18, cellH: 18,
            cellBorderOn: true, cellBorderColor: '#cbd5e1', cellBorderW: 1,
            gradLow: '#67001f', gradMid: '#f7f7f7', gradHigh: '#053061', gradPalette: 'RdBu',
            gradPos: 'right', gradW: 12, gradH: 0,
            colLabelsOn: true, colLabelsPos: 'top',
            rowLabelsMode: 'all', rowLabelsSide: 'left', rowIdentText: '',
            clusterRows: false, clusterCols: false,
            rowClusterIdentOn: true, rowClusterIdentPos: 'left', rowClusterIdentW: 40, rowClusterIdentThick: 1,
            rowClusterOutsideLabels: false,
            colClusterIdentOn: true, colClusterIdentPos: 'top', colClusterIdentH: 40, colClusterIdentThick: 1,
            colClusterOutsideLabels: false,
            downloadDpi: 300,
        } };
}
function clonePureData(data) {
    return { header: data.header.slice(), rows: data.rows.map(row => row.slice()) };
}
function createTabSnapshot(data) {
    const payload = clonePureData(data);
    return {
        ...payload, colBase: payload.header.slice(), nameBase: payload.rows.map(r => String(r[0] ?? '')),
        geneLenCols: new Set(), autoLenCols: new Set(),
        norm: { kind: 'raw', src: 'raw', to: '', det: '', man: false, lenCol: -1, cols: [], base: null, info: '' },
        goiSet: null, renameMap: new Map(), renameFrom: new Map(), isEnsGene: false,
        nameChoices: null,
        sort: { col: 0, dir: 1 }, page: 0, local: defaultTabLocal()
    };
}

function cloneTabData() {
    // structuredClone 内置支持 Set / Map / Date / TypedArray；不依赖任何第三方
    return {
        header:     state.header.slice(),
        rows:       state.rows.map(r => r.slice()),
        colBase:    state.colBase ? state.colBase.slice() : null,
        colMap:     state.colMap ? state.colMap.slice() : null,
        rawRecords: state.rawRecords ? state.rawRecords.slice() : null,
        rawHeaderText: state.rawHeaderText || '',
        rawDelim:   state.rawDelim || ',',
        nameBase:   state.nameBase ? state.nameBase.slice() : null,
        norm:       state.norm ? structuredClone(state.norm) : null,
        geneLenCols: new Set(state.geneLenCols),
        autoLenCols: new Set(state.autoLenCols),
        goiSet:     state.goiSet ? new Set(state.goiSet) : null,
        goiInputText: state.goiInputText || '',
        renameMap:  state.renameMap ? new Map(state.renameMap) : new Map(),
        renameFrom: state.renameFrom ? new Map(state.renameFrom) : new Map(),
        isEnsGene:  !!state.isEnsGene,
        nameChoices: state.nameChoices ? structuredClone(state.nameChoices) : null,
        sort:       state.sort ? { col: state.sort.col, dir: state.sort.dir } : { col: 0, dir: 1 },
        page:       state.page || 0,
        local:      structuredClone(Object.fromEntries(TAB_LOCAL_FIELDS.map(k => [k, state[k]]))),
    };
}

function captureTabSnapshot(name) {
    state.tabSnapshots[name] = cloneTabData();
}

function restoreTabFromSnapshot(name) {
    const snap = state.tabSnapshots[name];
    if (!snap) return false;
    applySnapshot(snap);
    return true;
}

/* 公共工具：把一个快照对象写回 state（Set / Map 都要新建以免共享引用） */
function applySnapshot(snap) {
    if (!snap) return;
    state.header     = snap.header.slice();
    state.rows       = snap.rows.map(r => r.slice());
    state.colBase    = snap.colBase  ? snap.colBase.slice()  : null;
    state.colMap     = snap.colMap   ? snap.colMap.slice()   : null;
    state.rawRecords = snap.rawRecords ? snap.rawRecords.slice() : null;
    state.rawHeaderText = snap.rawHeaderText || '';
    state.rawDelim   = snap.rawDelim || ',';
    state.nameBase   = snap.nameBase ? snap.nameBase.slice() : null;
    if (snap.norm) {
        state.norm = structuredClone(snap.norm);
    } else {
        // 防御：旧快照 / 空 tab 的快照可能 norm=null，强行兜底成 raw 占位，
        //   否则下游 fmtNum / afterDataLoad / 等访问 state.norm.kind 会 NPE
        state.norm = { kind: 'raw', src: 'raw', to: '', det: '', man: false, lenCol: -1, cols: [], base: null, info: '' };
    }
    state.geneLenCols = snap.geneLenCols ? new Set(snap.geneLenCols) : new Set();
    state.autoLenCols = snap.autoLenCols ? new Set(snap.autoLenCols) : new Set();
    state.goiSet     = snap.goiSet ? new Set(snap.goiSet) : null;
    state.goiInputText = snap.goiInputText || '';
    // 关键修复：从快照恢复时使用快照中的 renameMap/renameFrom
    // （如果快照中清空了这些，state 中也会清空，实现重置）
    state.renameMap  = snap.renameMap ? new Map(snap.renameMap) : new Map();
    state.renameFrom = snap.renameFrom ? new Map(snap.renameFrom) : new Map();
    state.isEnsGene  = !!snap.isEnsGene;
    state.nameChoices = snap.nameChoices ? structuredClone(snap.nameChoices) : null;
    // 恢复排序状态和页码（每个 Tab 独立保存、互不串味）
    //   列可能已被剥离 / 重排 → 越界的排序列兜底回默认（第 0 列升序）
    const _sc = snap.sort ? snap.sort.col : 0;
    state.sort = (Number.isInteger(_sc) && _sc >= 0 && _sc < state.header.length)
        ? { col: _sc, dir: (snap.sort.dir === -1 ? -1 : 1) }
        : { col: 0, dir: 1 };
    state.page = Number.isInteger(snap.page) && snap.page > 0 ? snap.page : 0;
    const local = snap.local || defaultTabLocal();
    for (const key of TAB_LOCAL_FIELDS) state[key] = structuredClone(local[key] === undefined ? defaultTabLocal()[key] : local[key]);
    state.prevRowMap = null;
    state.added = new Set();
    state.changedOf = new Map();
    // 派生卡片：stats 卡在 Tab 1/2/3 各有一张（共享同一份 rows/header 的状态机），
    //   "applied" 完全由 state.rows 是否非空决定；tabUI / tabUIDefaults 里 capture 的
    //   applied 值只是 "load 那一刻的快照"，不能用来跨 tab 还原（否则首次切到新 tab 时
    //   stats 卡会回退到初始化时的 pending）。这里统一刷一次。
    //   renderStats() 负责 stats 卡的配色 + 数字 + 显隐（PalInterface stats-card.js）。
    if (typeof renderStats === 'function') renderStats();
}

/* 把 state 的数据字段清空（用于「切到一个尚未接收过数据的 tab」）。
 * 注意：state.edit 编辑器自身的工作副本不重置（用户切回 Tab 1 时编辑内容仍在）。
 *   - state.norm 不置 null：保留对象外壳、重置各字段，保证后续 loadText() / afterDataLoad()
 *     访问 state.norm.kind 不会因为切过一次空 tab 就崩（之前是 null，下游 fmtNum / afterDataLoad 全要加 null 防护） */
function clearTabState() {
    state.header     = [];
    state.rows       = [];
    state.colBase    = null;
    state.colMap     = null;
    state.rawRecords = null;
    state.rawHeaderText = '';
    state.rawDelim   = ',';
    state.nameBase   = null;
    if (state.norm) {
        state.norm.kind   = 'raw';
        state.norm.src    = 'raw';
        state.norm.to     = '';
        state.norm.det    = '';
        state.norm.man    = false;
        state.norm.lenCol = -1;
        state.norm.cols   = [];
        state.norm.base   = null;
        state.norm.info   = '';
    }
    state.goiSet     = null;
    state.renameMap  = new Map();
    state.renameFrom = new Map();
    state.isEnsGene  = false;
    state.nameChoices = null;
    // 基因长度列：清空当前索引（旧 header 已变，索引全部失效）
    state.geneLenCols = new Set();
    if (state.autoLenCols) state.autoLenCols = new Set();
    state.sort = { col: 0, dir: 1 };
    state.page = 0;
    state.sampleMask = null;
    state.prevRowMap = null;
    state.added = new Set();
    state.changedOf = new Map();
    for (const [key, value] of Object.entries(defaultTabLocal())) state[key] = structuredClone(value);
    // 派生卡片：清空后 stats 卡应回 pending 并隐藏（与 applySnapshot 配套）
    if (typeof renderStats === 'function') renderStats();
}

/* ---------------- CSV 解析（RFC 4180 兼容） ---------------- */
function parseCSV(text) {
    const rows = [];
    let row = [], cell = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inQ) {
            if (c === '"') {
                if (text[i + 1] === '"') { cell += '"'; i++; }
                else inQ = false;
            } else cell += c;
        } else if (c === '"') inQ = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else if (c === '\r') { /* ignore */ }
        else cell += c;
    }
    if (cell !== '' || row.length) row.push(cell);
    if (row.length) rows.push(row);
    return rows;
}

/* ---------------- 原始文档相关工具 ----------------
 * · parseCsvRecord(text)：把「一条 CSV 记录」解析成字段数组（引号内可含逗号 / 换行）
 * · splitRawRecords(text)：按记录边界切出原始文档每条记录的原文（与 parseCSV 的行数一一对应）
 * · serializeCsvFields / serializeDelimitedFields：字段数组 → 文本（必要时加引号）
 */

/* 解析单条记录（引号内可含分隔符 / 换行；引号外换行即视为记录结束，其后内容忽略） */
function parseCsvRecord(text, delim) {
    const d = delim === '\t' ? '\t' : ',';
    const row = [];
    let cell = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inQ) {
            if (c === '"') {
                if (text[i + 1] === '"') { cell += '"'; i++; }
                else inQ = false;
            } else cell += c;
        } else if (c === '"') inQ = true;
        else if (c === d) { row.push(cell); cell = ''; }
        else if (c === '\n' || c === '\r') { row.push(cell); return row; }
        else cell += c;
    }
    row.push(cell);
    return row;
}

/* 切出原始文档每条记录的原文（记录边界 = 引号外的换行；与 parseCSV 行数一一对应） */
function splitRawRecords(text) {
    const raws = [];
    let inQ = false, start = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inQ) {
            if (c === '"') {
                if (text[i + 1] === '"') i++;
                else inQ = false;
            }
            continue;
        }
        if (c === '"') { inQ = true; continue; }
        if (c === '\n') {
            raws.push(stripRecordEol(text.slice(start, i)));
            start = i + 1;
        }
    }
    const tail = text.slice(start);
    if (tail !== '' || (raws.length === 0 && text.length > 0)) raws.push(stripRecordEol(tail));
    return raws;
}

/* 去掉记录原文末尾的行结束符（\r\n / \n / \r） */
function stripRecordEol(s) {
    return String(s).replace(/\r\n$/, '').replace(/\r$/, '').replace(/\n$/, '');
}

/* 字段数组 → CSV 文本 */
function serializeCsvFields(fields) {
    return (fields || []).map(v => {
        const s = v == null ? '' : String(v);
        return /[",\r\n]/.test(s) || s !== s.trim() ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',');
}

/* 字段数组 → 指定分隔符的文本（原始文档形态；必要时加引号） */
function serializeDelimitedFields(fields, delim) {
    const d = delim === '\t' ? '\t' : ',';
    return (fields || []).map(v => {
        const s = v == null ? '' : String(v);
        const need = s.indexOf(d) >= 0 || /["\r\n]/.test(s) || s !== s.trim();
        return need ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(d);
}

/* 差异检测：对比上一快照，标记新增行与变化单元格 */
function computeDiff() {
    state.added = new Set();
    state.changedOf = new Map();
    if (!state.prevRowMap) {
        state.prevRowMap = new Map();
        for (const r of state.rows) {
            const g = String(r[0] == null ? '' : r[0]);
            state.prevRowMap.set(g, r.slice(1));
        }
        return;
    }
    const nextMap = new Map();
    for (const r of state.rows) {
        const g = String(r[0] == null ? '' : r[0]);
        const cells = r.slice(1);
        nextMap.set(g, cells);
        const prev = state.prevRowMap.get(g);
        if (prev === undefined) state.added.add(g);
        else if (prev.length !== cells.length ||
                 prev.some((v, i) => v !== cells[i])) {
            const ch = [];
            for (let i = 0; i < cells.length; i++) if (prev[i] !== cells[i]) ch.push(i + 1);
            state.changedOf.set(g, ch);
        }
    }
    state.prevRowMap = nextMap;
    // 整表被重写/文件更换 → 取消无意义的全量高亮，视为新基线
    if (state.added.size > state.rows.length / 2) {
        state.added.clear();
        state.changedOf.clear();
    }
}
