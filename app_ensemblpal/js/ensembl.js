/* =====================================================================
 * CountPal · EnsemblPal —— Ensembl Gene ID → Gene Symbol（独立工具）
 * ---------------------------------------------------------------------
 *  作用：把表格第 1 列的 Ensembl Gene ID（ENSG… / ENSMUSG…）换成 Gene Symbol。
 *
 *  流程：打开 CSV / TSV → 自动判断物种 → 选映射源（biomaRt / org.*.eg.db，
 *        两轮：第 1 轮没命中的行交给第 2 轮）→ 预览 → 下载 CSV。
 *
 *  映射表（随站点分发，位于站点根 maps/ 下，两列 TSV：ensembl_gene_id ⇥ symbol）：
 *      maps/mapping_biomart.tsv        maps/mapping_orgdb.tsv        （human）
 *      maps/mapping_biomart_mouse.tsv  maps/mapping_orgdb_mouse.tsv  （mouse）
 *    读取走 fetch，因此页面必须用 http(s):// 打开（file:// 下读不到）。
 *
 *  输出有两种：
 *      replace —— 行名换成 Gene Symbol（一个符号对应多个 ID 时写成 "SYMBOL (ID)"）
 *      column  —— 行名保持 Ensembl ID，额外加一列 gene_symbol
 *
 *  本文件自包含：不依赖 interface/ PalInterface（core / loader / table …），
 *  只共用 base.css / tool-page.css 的外观。
 * ===================================================================== */
'use strict';

(function () {

/* ---------------------------------------------------------------------
 * 常量
 * ------------------------------------------------------------------ */
const MAP_FILES = {
    human: { mart: 'maps/mapping_biomart.tsv', orgdb: 'maps/mapping_orgdb.tsv' },
    mouse: { mart: 'maps/mapping_biomart_mouse.tsv', orgdb: 'maps/mapping_orgdb_mouse.tsv' }
};
const SPECIES_LABEL = { human: 'Human (ENSG…)', mouse: 'Mouse (ENSMUSG…)' };
const SOURCE_LABEL = { mart: 'biomaRt (Mart)', orgdb: 'org.*.eg.db' };

/* ---------------------------------------------------------------------
 * 状态
 * ------------------------------------------------------------------ */
const ep = {
    header: [],          // 表头（第 1 列是行名列）
    rows: [],            // 数据行（数组的数组，第 0 个元素是行名）
    fileName: '',
    detected: null,      // 自动判定出的物种：'human' | 'mouse' | null
    speciesManual: 'auto', // 用户手动指定：'auto' | 'human' | 'mouse'
    output: 'replace',   // 'replace' | 'column'
    names: [],           // 输出行名（与 rows 等长）
    syms: [],            // 输出用的符号列（与 rows 等长）
    hits: { mart: 0, orgdb: 0 },
    mapped: 0,
    unmapped: 0,
    page: 0,
    applied: false
};

const el = {};
const mapCache = new Map();     // 'human:mart' -> Promise<{map, }>
let toastTimer = null;

/* ---------------------------------------------------------------------
 * 小工具
 * ------------------------------------------------------------------ */
function $(id) { return document.getElementById(id); }

function esc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function csvField(v) {
    const s = String(v == null ? '' : v);
    if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0 || s.indexOf('\r') >= 0) {
        return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
}

function toast(msg, kind) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.className = 'toast' + (kind === 'err' ? ' err' : kind === 'ok' ? ' ok' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.classList.add('hidden'); }, 2800);
}

function setCardApplied(name, applied) {
    const card = el.cards[name];
    if (!card) return;
    card.classList.toggle('is-applied', !!applied);
    card.classList.toggle('is-pending', !applied);
    card.dataset.applied = applied ? 'true' : 'false';
}

/* ---------------------------------------------------------------------
 * 卡片三态：hidden / inactive / active
 *   hidden   —— 不渲染（此刻不该出现：还没有数据）
 *   inactive —— 出现了，但还没就绪（灰底 + 虚线描边）
 *   active   —— 就绪了（主色高亮）
 * PalInterface core.js 有同名接口（setCardState），本页是独立页面、不加载PalInterface，
 * 这里按同一套规则自己实现：外观仍由 css/interface/base.css 的
 * [data-card-state="…"] 统一接管，工具层不自己写样式。
 * ------------------------------------------------------------------ */
function setCardState(name, state) {
    const card = el.cards[name];
    if (!card) return;
    const st = (state === 'hidden' || state === 'inactive' || state === 'active')
        ? state : 'inactive';
    card.dataset.cardState = st;
    card.hidden = (st === 'hidden');
    if (st === 'active') {
        card.dataset.applied = 'true';
        card.classList.add('is-applied');
        card.classList.remove('is-pending');
    } else {
        card.dataset.applied = 'false';
        card.classList.remove('is-applied');
        card.classList.add('is-pending');
    }
}

/* 物种卡与映射源卡的状态：
 *   没数据          —— 两张卡都隐藏（这一步还谈不上做不做）
 *   有数据但物种未定 —— 物种卡 inactive，等用户选
 *   物种已定        —— 物种卡 active
 *   映射出了结果    —— 映射源卡 active */
function syncCards() {
    const has = ep.rows.length > 0;
    setCardState('species', !has ? 'hidden' : (effectiveSpecies() ? 'active' : 'inactive'));
    setCardState('map', !has ? 'hidden' : (ep.mapped > 0 ? 'active' : 'inactive'));
}

function num(n) { return Number(n || 0).toLocaleString('en-US'); }

/* ---------------------------------------------------------------------
 * CSV / TSV 解析
 * ------------------------------------------------------------------ */
function detectDelim(text) {
    const line = String(text || '').split(/\r?\n/).find(l => l.trim() !== '') || '';
    let tab = 0, comma = 0, inQ = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { inQ = !inQ; continue; }
        if (inQ) continue;
        if (ch === '\t') tab++;
        else if (ch === ',') comma++;
    }
    return tab > comma ? '\t' : ',';
}

function parseDelimited(text, delim) {
    const rows = [];
    let row = [], field = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQ) {
            if (ch === '"') {
                if (text[i + 1] === '"') { field += '"'; i++; }
                else inQ = false;
            } else field += ch;
        } else {
            if (ch === '"') inQ = true;
            else if (ch === delim) { row.push(field); field = ''; }
            else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
            else if (ch === '\r') { /* 忽略 */ }
            else field += ch;
        }
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    // 去掉尾部空行
    while (rows.length && rows[rows.length - 1].every(v => String(v).trim() === '')) rows.pop();
    return rows;
}

/* ---------------------------------------------------------------------
 * 物种判定：行名前缀投票（≥90% 才采信）
 * ------------------------------------------------------------------ */
function detectSpecies(ids) {
    let human = 0, mouse = 0, total = 0;
    for (const raw of ids) {
        const s = String(raw == null ? '' : raw).trim().toUpperCase();
        if (!s) continue;
        total++;
        if (/^ENSMUSG\d/.test(s)) mouse++;
        else if (/^ENSG\d/.test(s)) human++;
    }
    if (!total) return null;
    if (human / total >= 0.9) return 'human';
    if (mouse / total >= 0.9) return 'mouse';
    return null;
}

function effectiveSpecies() {
    if (ep.speciesManual && ep.speciesManual !== 'auto') return ep.speciesManual;
    return ep.detected || null;
}

/* ---------------------------------------------------------------------
 * 映射表
 * ------------------------------------------------------------------ */
function ensureMap(species, which) {
    const key = species + ':' + which;
    if (mapCache.has(key)) return mapCache.get(key);
    const url = '../' + MAP_FILES[species][which];
    const p = fetch(url).then(r => {
        if (!r.ok) throw new Error(r.status + ' ' + r.statusText + ' — ' + url);
        return r.text();
    }).then(txt => {
        const map = new Map();
        const lines = txt.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (!line) continue;
            const p2 = line.split('\t');
            const id = (p2[0] || '').trim();
            const sym = (p2[1] || '').trim();
            if (!id || !sym) continue;
            if (i === 0 && !/^ENS[A-Z]*G\d/i.test(id)) continue;   // 跳过表头
            if (!map.has(id)) map.set(id, []);
            const arr = map.get(id);
            if (arr.indexOf(sym) < 0) arr.push(sym);
        }
        return { map: map };
    });
    mapCache.set(key, p);
    return p;
}

/* ---------------------------------------------------------------------
 * 载入数据
 * ------------------------------------------------------------------ */
function setData(text, name) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    if (!clean.trim()) { toast('Empty file.', 'err'); return; }
    const raw = parseDelimited(clean, detectDelim(clean));
    if (!raw.length) { toast('Empty file.', 'err'); return; }

    ep.header = raw[0].map(v => String(v == null ? '' : v).trim());
    ep.rows = raw.slice(1).filter(r => r.some(v => String(v).trim() !== ''));
    ep.fileName = name || '';
    ep.page = 0;
    ep.hits = { mart: 0, orgdb: 0 };
    ep.mapped = 0;
    ep.unmapped = 0;
    ep.names = [];
    ep.syms = [];

    const ids = ep.rows.map(r => String(r[0] == null ? '' : r[0]));
    ep.detected = detectSpecies(ids);

    el.speciesSel.disabled = false;
    el.nameOutSel.disabled = false;
    el.mapMartToggle.disabled = false;
    el.mapOrgdbToggle.disabled = false;

    // 载入状态是PalInterface callout：类型写在 data-callout 上（成功 = 绿对勾）
    el.loadInfo.setAttribute('data-callout', 'ok');
    el.loadInfo.textContent = (ep.fileName ? ep.fileName + ' · ' : '') +
        num(ep.rows.length) + ' rows × ' + num(ep.header.length) + ' columns';
    setCardApplied('load', true);

    syncSpeciesUi();
    applyMap(true);
}

function readFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => toast('Failed to read the file.', 'err');
    reader.onload = (e) => {
        try {
            setData(String(e.target.result || ''), file.name);
        } catch (err) {
            console.error(err);
            toast('Failed to parse the file: ' + (err && err.message ? err.message : err), 'err');
        }
    };
    reader.readAsText(file, 'utf-8');
}

function loadUrl(url) {
    const u = String(url || '').trim();
    if (!u) { toast('Enter a URL first.', 'err'); return; }
    const target = /^(https?:)?\/\//i.test(u) ? u : ('../' + u.replace(/^\.\//, ''));
    toast('Loading…');
    fetch(target).then(r => {
        if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
        return r.text();
    }).then(txt => {
        const name = target.split('/').pop() || '';
        setData(txt, name);
    }).catch(err => {
        toast('Failed to load: ' + (err && err.message ? err.message : err), 'err');
    });
}

/* ---------------------------------------------------------------------
 * 映射
 * ------------------------------------------------------------------ */
async function applyMap(quiet) {
    if (!ep.rows.length) {
        if (!quiet) toast('Load a file first.', 'err');
        return;
    }
    const species = effectiveSpecies();
    if (!species) {
        ep.names = ep.rows.map(r => String(r[0] == null ? '' : r[0]));
        ep.syms = ep.names.map(() => '');
        ep.mapped = 0;
        ep.unmapped = ep.rows.length;
        setStatus('Species cannot be detected from the row names — please choose one manually.', true);
        render();
        return;
    }
    const which = [];
    if (el.mapMartToggle.checked) which.push('mart');
    if (el.mapOrgdbToggle.checked) which.push('orgdb');
    if (!which.length) {
        ep.names = ep.rows.map(r => String(r[0] == null ? '' : r[0]));
        ep.syms = ep.names.map(() => '');
        ep.mapped = 0;
        ep.unmapped = ep.rows.length;
        setStatus('Tick at least one mapping source.', true);
        render();
        return;
    }

    let loaded;
    try {
        loaded = await Promise.all(which.map(w => ensureMap(species, w).then(d => [w, d])));
    } catch (err) {
        console.error(err);
        setStatus('Cannot read the mapping file: ' + (err && err.message ? err.message : err) +
            ' — the page has to be opened over http(s)://.', true);
        syncCards();
        return;
    }

    /* 同一个 symbol 对应多个 Ensembl ID 时，行名写成 "SYMBOL (ID)" */
    const idBySym = new Map();
    for (const [, d] of loaded) {
        d.map.forEach((syms, id) => {
            syms.forEach(s => {
                if (!idBySym.has(s)) idBySym.set(s, new Set());
                idBySym.get(s).add(id);
            });
        });
    }

    const names = [], syms = [];
    const hits = { mart: 0, orgdb: 0 };
    let mapped = 0;
    for (const row of ep.rows) {
        const id = String(row[0] == null ? '' : row[0]).trim();
        const key = id.replace(/\.\d+$/, '');
        let symbol = '';
        for (const [w, d] of loaded) {
            const list = d.map.get(id) || d.map.get(key);
            if (list && list.length) {
                const s = list[0];
                const set = idBySym.get(s);
                symbol = (set && set.size > 1) ? (s + ' (' + id + ')') : s;
                hits[w]++;
                mapped++;
                break;                       // 第 1 轮命中就不再走第 2 轮
            }
        }
        syms.push(symbol);
        names.push(symbol || id);
    }

    ep.names = names;
    ep.syms = syms;
    ep.hits = hits;
    ep.mapped = mapped;
    ep.unmapped = ep.rows.length - mapped;
    ep.applied = true;

    const srcTxt = which.map(w => SOURCE_LABEL[w]).join(' → ');
    setStatus('Mapped ' + num(mapped) + ' / ' + num(ep.rows.length) + ' rows with ' + srcTxt +
        ' (' + SPECIES_LABEL[species] + ').');
    render();          // 映射源卡的状态由 render() → syncCards() 统一刷新
}

/* ---------------------------------------------------------------------
 * 渲染
 * ------------------------------------------------------------------ */
function setStatus(txt, isErr) {
    el.mapStatusTxt.textContent = txt || '';
    el.mapStatusTxt.className = 'map-status' + (isErr ? ' err-txt' : '');
    el.mapInfoTxt.textContent = '';
}

function syncSpeciesUi() {
    const sp = effectiveSpecies();
    el.speciesSel.value = (ep.speciesManual && ep.speciesManual !== 'auto')
        ? ep.speciesManual
        : (sp || 'auto');
    el.speciesInfo.textContent = ep.rows.length
        ? (sp
            ? ('Species: ' + SPECIES_LABEL[sp] +
                (ep.speciesManual && ep.speciesManual !== 'auto' ? ' (chosen by hand)' : ' (from the Ensembl IDs)'))
            : 'Species could not be detected — please choose one.')
        : '';
    speciesMark();
    syncCards();
}

/* ---------------------------------------------------------------------
 * 物种下拉右侧的提示标记（沿用 QuantPal 的两级提示逻辑）：
 *   橙 = 自动判定不出来，而物种是必须指定的（决定用哪套映射表）→ 请手动选
 *   红 = 用户手动选的物种与行名里的 Ensembl 前缀明显不符 → 建议再确认
 * 说明文字放进 title 悬浮提示，不在卡片里占一行。
 * ------------------------------------------------------------------ */
function setMark(kind, txt) {
    const m = el.speciesWarn;
    if (!m) return;
    m.hidden = !kind;
    m.classList.toggle('is-error', kind === 'error');
    m.setAttribute('title', kind ? txt : '');
}

function speciesMark() {
    if (!ep.rows.length) { setMark('', ''); return; }
    const manual = ep.speciesManual;
    if (manual && manual !== 'auto') {
        // 手动指定：和自动判定不一致才算「选错了」
        if (ep.detected && ep.detected !== manual) {
            setMark('error',
                'The Ensembl IDs in the row names appear to be from ' + SPECIES_LABEL[ep.detected] +
                '. You may want to double-check the species, as it decides which mapping table is used.');
        } else {
            setMark('', '');
        }
        return;
    }
    // 自动判定：判不出来就必须请用户选一个
    setMark(ep.detected ? '' : 'warn',
        'Species could not be detected from the row names — please choose one manually.');
}

function currentHead() {
    return ep.output === 'replace' ? ep.header.slice() : ep.header.concat(['gene_symbol']);
}

function render() {
    const has = ep.rows.length > 0;
    el.tableCard.hidden = !has;
    el.emptyTip.hidden = has;
    el.mBtnCsv.disabled = !has;
    setCardApplied('stats', has);
    // 统计数字交给PalInterface的统计卡片：没有数据就隐藏卡片，有数据就刷新数字
    if (window.CPStatsCard) {
        window.CPStatsCard.setStatsFor(el.statsCard, has
            ? [ep.rows.length, ep.mapped, ep.unmapped]
            : null);
    }
    syncCards();

    if (el.martNo) el.martNo.textContent = el.mapMartToggle.checked ? 'round 1' : '';
    if (el.orgdbNo) {
        el.orgdbNo.textContent = el.mapOrgdbToggle.checked
            ? (el.mapMartToggle.checked ? 'round 2' : 'round 1') : '';
    }
    if (el.martHit) el.martHit.textContent = el.mapMartToggle.checked ? num(ep.hits.mart) + ' hit' : '';
    if (el.orgdbHit) el.orgdbHit.textContent = el.mapOrgdbToggle.checked ? num(ep.hits.orgdb) + ' hit' : '';

    if (!has) { el.thead.innerHTML = ''; el.tbody.innerHTML = ''; el.pageInfoTxt.textContent = ''; return; }

    const head = currentHead();
    el.thead.innerHTML = '<tr>' + head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>';

    const size = el.pageSizeSel.value === '0' ? ep.rows.length : (+el.pageSizeSel.value || 100);
    const pages = Math.max(1, Math.ceil(ep.rows.length / size));
    if (ep.page >= pages) ep.page = pages - 1;
    if (ep.page < 0) ep.page = 0;
    const start = ep.page * size;
    const slice = ep.rows.slice(start, start + size);

    el.tbody.innerHTML = slice.map((row, i) => {
        const r = start + i;
        const cells = [];
        for (let c = 0; c < ep.header.length; c++) {
            const raw = String(row[c] == null ? '' : row[c]);
            const v = (c === 0)
                ? (ep.output === 'replace'
                    ? (ep.names[r] != null ? ep.names[r] : raw)
                    : raw)
                : raw;
            cells.push('<td>' + esc(v) + '</td>');
        }
        if (ep.output !== 'replace') cells.push('<td>' + esc(ep.syms[r] || '') + '</td>');
        return '<tr>' + cells.join('') + '</tr>';
    }).join('');

    el.pageInfoTxt.textContent = 'Page ' + (ep.page + 1) + ' / ' + num(pages) +
        ' · ' + num(ep.rows.length) + ' rows';
    el.prevBtn.disabled = ep.page === 0;
    el.nextBtn.disabled = ep.page >= pages - 1;
}

/* ---------------------------------------------------------------------
 * 下载
 * ------------------------------------------------------------------ */
function downloadCsv() {
    if (!ep.rows.length) { toast('Nothing to download.', 'err'); return; }
    const head = currentHead();
    const lines = [head.map(csvField).join(',')];
    for (let i = 0; i < ep.rows.length; i++) {
        const row = ep.rows[i];
        const cells = [];
        for (let c = 0; c < ep.header.length; c++) {
            const raw = String(row[c] == null ? '' : row[c]);
            const v = (c === 0)
                ? (ep.output === 'replace'
                    ? (ep.names[i] != null ? ep.names[i] : raw)
                    : raw)
                : raw;
            cells.push(csvField(v));
        }
        if (ep.output !== 'replace') cells.push(csvField(ep.syms[i]));
        lines.push(cells.join(','));
    }
    const csv = '\uFEFF' + lines.join('\r\n') + '\r\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    return window.CountPalStorage.saveBlob(blob, exportFileName('countpal_ensemblpal_symbol', 'csv')).catch(function (err) {
        console.error('[ensemblpal] CSV export failed:', err);
    });
}

/* ---------------------------------------------------------------------
 * 初始化
 * ------------------------------------------------------------------ */
function cacheEls() {
    const ids = [
        'openFileBtn', 'fileInput', 'sourceUrl', 'loadUrlBtn', 'dropZone', 'loadInfo',
        'speciesSel', 'speciesInfo', 'speciesWarn', 'nameOutSel',
        'mapMartToggle', 'mapOrgdbToggle', 'martName', 'orgdbName',
        'martNo', 'orgdbNo', 'martHit', 'orgdbHit',
        'mapStatusTxt', 'mapInfoTxt',
        'statsCard',
        'tableCard', 'thead', 'tbody', 'emptyTip', 'pageInfoTxt',
        'prevBtn', 'nextBtn', 'pageSizeSel', 'mBtnCsv', 'toast'
    ];
    ids.forEach(id => { el[id] = $(id); });
    el.cards = {
        load: document.querySelector('[data-card="load"]'),
        species: document.querySelector('[data-card="species"]'),
        map: document.querySelector('[data-card="map"]'),
        stats: document.querySelector('[data-card="stats"]')
    };
}

function bindEvents() {
    el.openFileBtn.addEventListener('click', () => el.fileInput.click());
    el.fileInput.addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) readFile(f);
        e.target.value = '';
    });
    el.loadUrlBtn.addEventListener('click', () => loadUrl(el.sourceUrl.value));
    el.sourceUrl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); loadUrl(el.sourceUrl.value); }
    });
    if (el.dropZone) {
        el.dropZone.addEventListener('click', () => el.fileInput.click());
    }

    /* 拖拽 / 拖放打开 */
    ['dragenter', 'dragover'].forEach(ev => {
        window.addEventListener(ev, (e) => {
            e.preventDefault();
            if (el.dropZone) el.dropZone.classList.add('dragover');
        });
    });
    ['dragleave', 'drop'].forEach(ev => {
        window.addEventListener(ev, (e) => {
            e.preventDefault();
            if (el.dropZone) el.dropZone.classList.remove('dragover');
        });
    });
    window.addEventListener('drop', (e) => {
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) readFile(f);
    });

    el.speciesSel.addEventListener('change', () => {
        ep.speciesManual = el.speciesSel.value;
        if (ep.speciesManual === 'auto') {
            const ids = ep.rows.map(r => String(r[0] == null ? '' : r[0]));
            ep.detected = detectSpecies(ids);
        }
        syncSpeciesUi();
        applyMap(true);
    });

    el.nameOutSel.addEventListener('change', () => {
        ep.output = el.nameOutSel.value === 'column' ? 'column' : 'replace';
        render();
    });

    el.mapMartToggle.addEventListener('change', () => applyMap(true));
    el.mapOrgdbToggle.addEventListener('change', () => applyMap(true));

    el.pageSizeSel.addEventListener('change', () => { ep.page = 0; render(); });
    el.prevBtn.addEventListener('click', () => { ep.page--; render(); });
    el.nextBtn.addEventListener('click', () => { ep.page++; render(); });
    el.mBtnCsv.addEventListener('click', downloadCsv);
}

function init() {
    cacheEls();
    // 统计概览卡片：内容、显隐、数字都由PalInterface stats-card.js 负责
    //   （本页不加载PalInterface的 core.js，只引这个独立组件）
    if (window.CPStatsCard) {
        window.CPStatsCard.mount(el.statsCard, { labels: ['# Rows', 'Mapped', 'Unmapped'] });
    }
    bindEvents();
    el.mapMartToggle.checked = true;
    el.mapOrgdbToggle.checked = true;
    el.mapStatusTxt.textContent = 'Open a CSV / TSV to get started.';
    render();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

})();
