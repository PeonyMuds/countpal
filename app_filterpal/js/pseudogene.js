/* ============================================================================
 *  pseudogene.js —— FilterPal 专属 pseudogene 识别、过滤与导出支持
 *  - ENSG / ENSMUSG 可在基因标识单元格任意位置出现（含去混淆括号后缀）
 *  - 无 Ensembl ID 时，抽样按 Gene Symbol 大小写形态识别人/小鼠
 *  - 判定顺序：Ensembl Gene ID 精确命中 → 清洗后的 Gene Symbol 命中
 *  - 过滤仅作用于分析视图；原始 state.rows 不被改写
 * ========================================================================== */
(function () {
    'use strict';

    const SAMPLE_LIMIT = 3000;
    const VOTE_THRESHOLD = 0.90;
    const ID_PATTERN = /(?:ENSMUSG|ENSG)\d+(?:\.\d+)?/gi;
    const ID_CANONICAL_PATTERN = /^(?:ENSMUSG|ENSG)\d+$/;
    const REFERENCE_FILES = {
        human: 'maps/pseudogenes_human.csv',
        mouse: 'maps/pseudogenes_mouse.csv'
    };

    const references = {
        human: { data: null, promise: null },
        mouse: { data: null, promise: null }
    };

    const model = {
        enabled: false,
        manualSpecies: 'auto',
        detectedSpecies: null,
        detectionMethod: '',
        detection: null,
        computation: null,
        removed: new Set(),
        loading: false,
        error: '',
        serial: 0,
        lastExportDual: false
    };

    const ui = {};

    function currentRows() {
        return state && Array.isArray(state.rows) ? state.rows : [];
    }

    function currentDataRefs() {
        const s = state || {};
        return { rows: s.rows, header: s.header, choices: s.nameChoices };
    }

    function sameRefs(a, b) {
        return !!a && !!b && a.rows === b.rows && a.header === b.header && a.choices === b.choices;
    }

    function canonicalId(value) {
        return String(value || '').trim().toUpperCase().replace(/\.\d+$/, '');
    }

    function extractIds(value) {
        const matches = String(value == null ? '' : value).match(ID_PATTERN) || [];
        return matches.map(canonicalId);
    }

    function identifierColumns() {
        const s = state || {};
        const header = Array.isArray(s.header) ? s.header : [];
        const accepted = new Set([
            'geneid', 'geneids', 'genesymbol', 'genesymbols',
            'genename', 'genenames', 'symbol'
        ]);
        const cols = [0];
        for (let c = 1; c < header.length; c++) {
            const normalized = String(header[c] == null ? '' : header[c])
                .toLowerCase().replace(/[^a-z]/g, '');
            if (accepted.has(normalized)) cols.push(c);
        }
        return cols;
    }

    function identityValues(rowIndex, cols) {
        const s = state || {};
        const row = s.rows && s.rows[rowIndex];
        if (!row) return [];
        const values = [];
        const seen = new Set();
        function add(value) {
            const text = String(value == null ? '' : value).trim();
            if (!text || seen.has(text)) return;
            seen.add(text);
            values.push(text);
        }
        cols.forEach(c => add(row[c]));
        const choices = s.nameChoices;
        if (choices) {
            if (Array.isArray(choices.symVals)) add(choices.symVals[rowIndex]);
            if (Array.isArray(choices.idVals)) add(choices.idVals[rowIndex]);
        }
        return values;
    }

    function cleanedSymbol(value) {
        let text = String(value == null ? '' : value).trim();
        if (!text) return '';
        text = text.replace(/\([^)]*(?:ENSMUSG|ENSG)\d+(?:\.\d+)?[^)]*\)/gi, ' ');
        text = text.replace(ID_PATTERN, ' ');
        text = text.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '').trim();
        return text;
    }

    function voteResult(humanVotes, mouseVotes, method) {
        const total = humanVotes + mouseVotes;
        if (!total) return { species: null, method: '' };
        const winner = humanVotes >= mouseVotes ? 'human' : 'mouse';
        const confidence = Math.max(humanVotes, mouseVotes) / total;
        return {
            species: confidence >= VOTE_THRESHOLD ? winner : null,
            method: confidence >= VOTE_THRESHOLD ? method : ''
        };
    }

    function detectSpecies() {
        const rows = currentRows();
        if (!rows.length) return { species: null, method: '' };
        const cols = identifierColumns();
        const symbolLimit = Math.min(rows.length, SAMPLE_LIMIT);
        let humanIds = 0;
        let mouseIds = 0;

        // GeneID 可能只残留在少数行或去混淆后缀中，因此扫描整张表
        for (let i = 0; i < rows.length; i++) {
            identityValues(i, cols).forEach(value => {
                extractIds(value).forEach(id => {
                    if (id.startsWith('ENSMUSG')) mouseIds++;
                    else if (id.startsWith('ENSG')) humanIds++;
                });
            });
        }

        if (humanIds + mouseIds > 0) {
            return voteResult(humanIds, mouseIds, 'Ensembl IDs');
        }

        let humanSymbols = 0;
        let mouseSymbols = 0;
        // 完全没有 GeneID 线索时才抽样判断 Gene Symbol 大小写
        for (let i = 0; i < symbolLimit; i++) {
            identityValues(i, cols).forEach(value => {
                const symbol = cleanedSymbol(value);
                if (!symbol || symbol.length > 60 || /\s/.test(symbol)) return;
                if (/^ENS[A-Z]*G\d/i.test(symbol)) return;
                const letters = symbol.replace(/[^A-Za-z]/g, '');
                if (letters.length < 2) return;
                if (/^[A-Z]+$/.test(letters)) humanSymbols++;
                else if (/^[A-Z][a-z]+$/.test(letters)) mouseSymbols++;
            });
        }
        return voteResult(humanSymbols, mouseSymbols, 'Gene Symbol capitalization');
    }

    function ensureDetection() {
        const refs = currentDataRefs();
        if (sameRefs(model.detection, refs)) return;
        const result = detectSpecies();
        model.detectedSpecies = result.species;
        model.detectionMethod = result.method;
        model.detection = refs;
    }

    function effectiveSpecies() {
        ensureDetection();
        return model.manualSpecies !== 'auto' ? model.manualSpecies : model.detectedSpecies;
    }

    function rowIsPseudogene(rowIndex, species, reference, cols) {
        const values = identityValues(rowIndex, cols);
        let hasSelectedSpeciesId = false;
        for (const value of values) {
            const ids = extractIds(value);
            for (const id of ids) {
                const belongsToSelection = species === 'human'
                    ? id.startsWith('ENSG')
                    : id.startsWith('ENSMUSG');
                if (!belongsToSelection) continue;
                hasSelectedSpeciesId = true;
                if (reference.ids.has(id)) return true;
            }
        }
        // 对应物种的完整 GeneID 比同名 Symbol 更精确：不在 pseudo 列表中即保留
        if (hasSelectedSpeciesId) return false;
        for (const value of values) {
            const symbol = cleanedSymbol(value);
            if (symbol && reference.symbols.has(symbol.toUpperCase())) return true;
        }
        return false;
    }

    function ensureComputation() {
        ensureDetection();
        const rows = currentRows();
        const refs = currentDataRefs();
        const species = effectiveSpecies();
        const reference = species && references[species] ? references[species].data : null;
        const c = model.computation;
        if (c && sameRefs(c.refs, refs) && c.enabled === model.enabled &&
            c.species === species && c.reference === reference) return;

        model.removed = new Set();
        model.computation = { refs, enabled: model.enabled, species, reference };
        if (!model.enabled || !species || !reference || !rows.length) return;

        const cols = identifierColumns();
        for (let i = 0; i < rows.length; i++) {
            if (rowIsPseudogene(i, species, reference, cols)) model.removed.add(i);
        }
    }

    function invalidateComputation() {
        model.computation = null;
        model.removed = new Set();
        model.lastExportDual = false;
    }

    function loadReference(species) {
        const cached = references[species];
        if (!cached) return Promise.reject(new Error('Unsupported species: ' + species));
        if (cached.data) return Promise.resolve(cached.data);
        if (cached.promise) return cached.promise;

        cached.promise = fetch((window.CP_BASE || '../') + REFERENCE_FILES[species])
            .then(response => {
                if (!response.ok) throw new Error('HTTP ' + response.status + ' — ' + REFERENCE_FILES[species]);
                return response.text();
            })
            .then(text => {
                const parsed = window.parseCSV(text.replace(/^\ufeff/, ''));
                const data = { ids: new Set(), symbols: new Set() };
                parsed.forEach(row => {
                    const id = canonicalId(row[0]);
                    if (!ID_CANONICAL_PATTERN.test(id)) return;
                    data.ids.add(id);
                    const symbol = String(row[1] == null ? '' : row[1]).trim().toUpperCase();
                    if (symbol) data.symbols.add(symbol);
                });
                if (!data.ids.size) throw new Error('No Ensembl Gene IDs found in ' + REFERENCE_FILES[species]);
                cached.data = data;
                cached.promise = null;
                return data;
            })
            .catch(error => {
                cached.promise = null;
                throw error;
            });
        return cached.promise;
    }

    function speciesLabel(species) {
        if (species === 'human') return 'Human (ENSG…)';
        if (species === 'mouse') return 'Mouse (ENSMUSG…)';
        return '';
    }

    function syncWarning(hasRows, species) {
        if (!ui.warn) return;
        let kind = '';
        let text = '';
        if (model.enabled && hasRows) {
            if (model.manualSpecies !== 'auto' && model.detectedSpecies &&
                model.detectedSpecies !== model.manualSpecies) {
                kind = 'error';
                text = 'You selected ' + speciesLabel(model.manualSpecies) +
                    ', but auto-detection suggests ' + speciesLabel(model.detectedSpecies) +
                    '. Click if the auto-detection is wrong; rows will be matched using your selection.';
            } else if (!species) {
                kind = 'warn';
                text = 'The species could not be determined automatically. Select Human or Mouse to enable pseudogene filtering.';
            }
        }
        ui.warn.hidden = !kind;
        ui.warn.classList.toggle('error', kind === 'error');
        ui.warn.setAttribute('data-tt', text);
        ui.warn.title = text;
        ui.warn.tabIndex = kind ? 0 : -1;
    }

    function syncUI() {
        if (!ui.toggle) return;
        ensureDetection();
        ensureComputation();
        const rows = currentRows();
        const hasRows = rows.length > 0;
        const species = effectiveSpecies();

        ui.toggle.checked = model.enabled;
        ui.toggle.disabled = !hasRows;
        ui.body.disabled = !model.enabled || !hasRows;
        ui.select.disabled = !model.enabled || !hasRows;
        ui.select.value = model.manualSpecies !== 'auto'
            ? model.manualSpecies
            : (model.detectedSpecies || 'auto');

        if (!hasRows) {
            ui.speciesInfo.textContent = '';
        } else if (species) {
            ui.speciesInfo.textContent = 'Species: ' + speciesLabel(species) +
                (model.manualSpecies !== 'auto'
                    ? ' (chosen by hand)'
                    : model.detectionMethod ? ' (from ' + model.detectionMethod + ')' : '');
        } else {
            ui.speciesInfo.textContent = 'Species could not be detected — please choose one.';
        }
        syncWarning(hasRows, species);

        if (!hasRows) ui.info.textContent = 'No data';
        else if (!model.enabled) ui.info.textContent = 'Disabled';
        else if (!species) ui.info.textContent = 'Species required';
        else if (model.loading) ui.info.textContent = 'Loading pseudogene list…';
        else if (model.error) ui.info.textContent = 'Pseudogene list unavailable — reselect the species to retry.';
        else if (model.removed.size) ui.info.textContent = model.removed.size.toLocaleString() +
            ' pseudogene row' + (model.removed.size === 1 ? '' : 's') + ' removed';
        else ui.info.textContent = 'No pseudogenes found';
        ui.info.title = model.error || '';

        if (typeof window.setCardApplied === 'function') {
            window.setCardApplied('pseudogene', model.enabled && model.removed.size > 0);
        }
        if (typeof window.setCardDisabled === 'function') {
            window.setCardDisabled('pseudogene', !hasRows);
        }
        if (ui.download && model.enabled && hasRows && (model.loading || model.error)) {
            ui.download.disabled = true;
        }
    }

    function refreshView() {
        if (state) state.page = 0;
        if (typeof window.renderTable === 'function') window.renderTable();
        if (typeof window.refreshBottomActions === 'function') window.refreshBottomActions();
        syncUI();
    }

    function apply() {
        invalidateComputation();
        ensureDetection();
        const rows = currentRows();
        const species = effectiveSpecies();
        const serial = ++model.serial;
        model.error = '';
        model.loading = !!(model.enabled && rows.length && species && !references[species].data);
        ensureComputation();
        refreshView();
        if (!model.loading) return;

        loadReference(species).then(() => {
            if (serial !== model.serial) return;
            model.loading = false;
            model.error = '';
            invalidateComputation();
            ensureComputation();
            refreshView();
        }).catch(error => {
            if (serial !== model.serial) return;
            model.loading = false;
            model.error = (error && error.message) || String(error);
            invalidateComputation();
            ensureComputation();
            refreshView();
            if (typeof window.toast === 'function') {
                window.toast('Cannot read the pseudogene list: ' + model.error, 'err');
            }
        });
    }

    function afterDataLoad() {
        model.detection = null;
        invalidateComputation();
        apply();
    }

    function getCsvPayload(columns) {
        model.lastExportDual = false;
        if (!model.enabled || !currentRows().length || typeof window.analysisFiltersActive !== 'function' ||
            !window.analysisFiltersActive()) return null;
        ensureComputation();
        if (!model.removed.size) return null;

        const s = state;
        const indices = Array.from(model.removed);
        if (typeof window.cmpRows === 'function') indices.sort(window.cmpRows);
        model.lastExportDual = true;
        return {
            header: columns.map(c => s.header[c]),
            rows: indices.map(i => columns.map(c => s.rows[i][c]))
        };
    }

    function bind() {
        ui.toggle = document.getElementById('pseudoToggle');
        ui.body = document.getElementById('pseudoBody');
        ui.select = document.getElementById('pseudoSpeciesSel');
        ui.warn = document.getElementById('pseudoSpeciesWarn');
        ui.speciesInfo = document.getElementById('pseudoSpeciesInfo');
        ui.info = document.getElementById('pseudoInfo');
        ui.download = document.getElementById('mBtnCsv');
        if (!ui.toggle) return;

        ui.toggle.addEventListener('change', () => {
            model.enabled = ui.toggle.checked;
            apply();
        });
        ui.select.addEventListener('change', () => {
            model.manualSpecies = ui.select.value;
            apply();
        });
        syncUI();
    }

    window.FilterPalPseudogene = {
        afterDataLoad,
        syncUI,
        getCsvPayload,
        isDualCsv: () => model.lastExportDual
    };

    window.toolRowFilter = function (row, index) {
        if (!model.enabled) return true;
        ensureComputation();
        return !model.removed.has(index);
    };
    window.afterDataLoad = afterDataLoad;

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();
})();
