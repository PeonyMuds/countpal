(function (root) {
    'use strict';

    const byId = id => document.getElementById(id);
    const engine = root.ClusterEngine;
    const renderer = root.ClusterRenderer.create(byId('clusterCanvas'));
    let model = null;
    let builtRows = null;
    let builtHeader = null;
    let rowResult = null;
    let colResult = null;
    let scene = null;
    let dataVersion = 0;
    let activeToken = null;
    let runTimer = null;
    let renderTimer = null;
    let rendered = false;

    function setStatus(message, type) {
        const node = byId('cpStatus');
        node.textContent = message || '';
        node.className = `status${type ? ` ${type}` : ''}`;
    }

    function numberValue(id, fallback) {
        const value = Number(byId(id).value);
        return Number.isFinite(value) ? value : fallback;
    }

    function options() {
        return {
            zscore: byId('cpZscore').checked,
            colorLow: byId('cpColorLow').value,
            colorMid: byId('cpColorMid').value,
            colorHigh: byId('cpColorHigh').value,
            domainLow: numberValue('cpDomainLow', -2),
            domainHigh: numberValue('cpDomainHigh', 2),
            cellW: numberValue('cpCellW', 18),
            cellH: numberValue('cpCellH', 0),
            rowDendro: byId('cpRowDendro').checked,
            colDendro: byId('cpColDendro').checked,
            rowLabels: byId('cpRowLabels').checked,
            colLabels: byId('cpColLabels').checked,
            heightScale: byId('cpHeightScale').value,
            rowMethod: byId('cpRowMethod').value,
            rowLinkage: byId('cpRowLinkage').value,
            title: 'ClusterPal — Hierarchical clustering'
        };
    }

    function updateRangeLabels() {
        byId('cpCellWVal').textContent = `${byId('cpCellW').value} px`;
        byId('cpCellHVal').textContent = Number(byId('cpCellH').value) ? `${byId('cpCellH').value} px` : 'Auto';
    }

    function updateLabelControls() {
        [
            { id: 'cpRowLabels', size: model ? model.R : 0, limit: 120 },
            { id: 'cpColLabels', size: model ? model.C : 0, limit: 80 }
        ].forEach(({ id, size, limit }) => {
            const input = byId(id);
            const unavailable = size > limit;
            input.disabled = unavailable;
            if (unavailable) input.checked = false;
        });
    }

    function updateSummary() {
        updateLabelControls();
        if (!model) {
            byId('cpMatrixInfo').textContent = 'No matrix loaded.';
            return;
        }
        const parts = [
            `${model.R.toLocaleString('en-US')} rows × ${model.C} numeric columns`,
            `${model.sourceRowCount.toLocaleString('en-US')} source rows; ${model.usableRowCount.toLocaleString('en-US')} rows with ≥2 numeric values`
        ];
        if (model.limited) parts.push(`Explicit Top-${model.R.toLocaleString('en-US')} variance selection`);
        if (model.excludedColumnCount) parts.push(`${model.excludedColumnCount} gene-length column(s) excluded`);
        if (model.rejectedColumns.length) parts.push(`${model.rejectedColumns.length} non-numeric column(s) excluded`);
        if (model.missing) parts.push(`${model.missing.toLocaleString('en-US')} missing/non-finite cells shown in gray`);
        byId('cpMatrixInfo').textContent = parts.join('\n');
    }

    function setBusy(busy) {
        byId('cpBusy').hidden = !busy;
        byId('cpRun').disabled = busy || !model;
        byId('cpRun').textContent = busy ? 'Running…' : 'Run clustering';
    }

    function progress(axis, phase, value, axisIndex, axisCount) {
        const overall = (axisIndex + value) / axisCount;
        byId('cpProgressFill').style.width = `${Math.round(overall * 100)}%`;
        byId('cpProgressText').textContent = `${axis} · ${phase === 'distance' ? 'pairwise distances' : 'merging clusters'} · ${Math.round(value * 100)}%`;
    }

    function cancelActive() {
        if (activeToken) activeToken.cancelled = true;
    }

    function axisKey(axis) {
        return [
            dataVersion,
            byId(axis === 'row' ? 'cpRowMethod' : 'cpColMethod').value,
            byId(axis === 'row' ? 'cpRowLinkage' : 'cpColLinkage').value
        ].join('|');
    }

    async function ensureAxis(axis, token, axisIndex, axisCount) {
        const enabled = byId(axis === 'row' ? 'cpRowCluster' : 'cpColCluster').checked;
        if (!enabled) return null;
        const cached = axis === 'row' ? rowResult : colResult;
        const key = axisKey(axis);
        if (cached && cached.key === key) return cached;
        const method = byId(axis === 'row' ? 'cpRowMethod' : 'cpColMethod').value;
        const linkage = byId(axis === 'row' ? 'cpRowLinkage' : 'cpColLinkage').value;
        const result = await engine.clusterAxis(model, axis, method, linkage, token, (value, phase) => {
            progress(axis, phase, value, axisIndex, axisCount);
        });
        return { ...result, key, method, linkage };
    }

    function cutFor(axis, tree) {
        if (!tree) return null;
        const input = byId(axis === 'row' ? 'cpRowK' : 'cpColK');
        const requested = Math.round(numberValue(input.id, 0));
        if (requested < 2) return null;
        return engine.cutree(tree, Math.min(requested, tree.n));
    }

    function renderNow() {
        if (!model) return;
        const rowTree = rowResult ? rowResult.tree : null;
        const colTree = colResult ? colResult.tree : null;
        const rowCut = cutFor('row', rowTree);
        const colCut = cutFor('column', colTree);
        scene = { model, rowTree, colTree, rowCut, colCut, options: options() };
        renderer.render(scene);
        rendered = true;
        byId('cpEmpty').hidden = true;
        byId('cpDownloadPng').disabled = false;
        byId('cpDownloadCsv').disabled = false;
        byId('cpDownloadClusters').disabled = !(rowCut || colCut);
    }

    function updateCutCardState() {
        const active = ['cpRowK', 'cpColK'].some(id => numberValue(id, 0) >= 2);
        if (typeof setCardState === 'function') setCardState('cut', active ? 'active' : 'inactive');
    }

    updateCutCardState();

    function queueRender() {
        updateRangeLabels();
        updateCutCardState();
        if (!model || !rendered) return;
        clearTimeout(renderTimer);
        renderTimer = setTimeout(() => {
            try { renderNow(); }
            catch (err) { setStatus(err.message, 'err'); }
        }, 50);
    }

    async function runClustering() {
        if (!model) {
            setStatus('Load a CSV or TSV matrix first.', 'warn');
            return;
        }
        clearTimeout(runTimer);
        cancelActive();
        const token = { cancelled: false };
        activeToken = token;
        const axes = ['row', 'column'].filter(axis => byId(axis === 'row' ? 'cpRowCluster' : 'cpColCluster').checked);
        setBusy(true);
        setStatus('Computing in the browser. You can cancel or change a setting.', '');
        byId('cpProgressFill').style.width = '0%';
        byId('cpProgressText').textContent = 'Preparing…';
        byId('cpBusyTitle').textContent = 'Computing clusters…';
        try {
            let nextRow = null;
            let nextCol = null;
            for (let i = 0; i < axes.length; i++) {
                const result = await ensureAxis(axes[i], token, i, Math.max(1, axes.length));
                if (axes[i] === 'row') nextRow = result;
                else nextCol = result;
            }
            engine.checkToken(token);
            rowResult = nextRow;
            colResult = nextCol;
            renderNow();
            const timings = [];
            if (rowResult) timings.push(`Rows: ${(rowResult.milliseconds / 1000).toFixed(2)} s${rowResult.key === axisKey('row') ? '' : ''}`);
            if (colResult) timings.push(`Columns: ${(colResult.milliseconds / 1000).toFixed(2)} s`);
            byId('cpTiming').textContent = timings.join(' · ');
            const distanceMb = ((rowResult ? rowResult.matrix.dist.byteLength : 0) + (colResult ? colResult.matrix.dist.byteLength : 0)) / 1048576;
            setStatus(`${axes.length ? 'Clustering complete' : 'Clustering disabled; original selected order shown'}. Distance storage: ${distanceMb.toFixed(1)} MB.`, 'ok');
        } catch (err) {
            if (err.name === 'AbortError') setStatus('Clustering cancelled.', 'warn');
            else {
                setStatus(err.message || String(err), 'err');
                byId('cpTiming').textContent = '';
            }
        } finally {
            if (activeToken === token) {
                activeToken = null;
                setBusy(false);
            }
        }
    }

    function queueRun() {
        cancelActive();
        clearTimeout(runTimer);
        if (!model) return;
        runTimer = setTimeout(runClustering, 180);
    }

    function buildFromState() {
        cancelActive();
        if (!Array.isArray(state.rows) || !state.rows.length || !Array.isArray(state.header)) throw new Error('No table is available for ClusterPal.');
        model = engine.buildMatrix(state.rows, state.header, {
            limit: Number(byId('cpRowLimit').value),
            transform: byId('cpTransform').value,
            geneLenCols: state.geneLenCols,
            autoLenCols: state.autoLenCols
        });
        builtRows = state.rows;
        builtHeader = state.header;
        dataVersion++;
        rowResult = null;
        colResult = null;
        scene = null;
        rendered = false;
        byId('cpDownloadPng').disabled = true;
        byId('cpDownloadCsv').disabled = true;
        byId('cpDownloadClusters').disabled = true;
        byId('cpTiming').textContent = '';
        updateSummary();
        setStatus('Matrix ready. Clustering will start automatically.', '');
        queueRun();
    }

    async function exportPng() {
        if (!scene) return;
        const button = byId('cpDownloadPng');
        button.disabled = true;
        try {
            const dpi = typeof root.CountPalStorage.getImageDpi === 'function'
                ? await root.CountPalStorage.getImageDpi()
                : 600;
            const result = await root.ClusterDownload.png(renderer, dpi);
            if (result.reduced) root.toast(`Export resolution reduced to ${result.effectiveDpi} DPI to fit the 25-megapixel budget.`, 'warn');
        } catch (err) {
            root.toast(err.message || String(err), 'err');
        } finally {
            button.disabled = !scene;
        }
    }

    function bind(id, event, handler) { byId(id).addEventListener(event, handler); }

    ['cpRowCluster', 'cpColCluster', 'cpRowMethod', 'cpRowLinkage', 'cpColMethod', 'cpColLinkage'].forEach(id => bind(id, 'change', queueRun));
    ['cpRowK', 'cpColK', 'cpZscore', 'cpDomainLow', 'cpDomainHigh', 'cpCellW', 'cpCellH', 'cpHeightScale', 'cpRowDendro', 'cpColDendro', 'cpRowLabels', 'cpColLabels', 'cpColorLow', 'cpColorMid', 'cpColorHigh'].forEach(id => {
        bind(id, 'input', queueRender);
        bind(id, 'change', queueRender);
    });
    ['cpRowLimit', 'cpTransform'].forEach(id => bind(id, 'change', () => {
        try { buildFromState(); }
        catch (err) { setStatus(err.message, 'err'); }
    }));
    bind('cpRun', 'click', runClustering);
    bind('cpCancel', 'click', () => {
        cancelActive();
        clearTimeout(runTimer);
        setBusy(false);
        setStatus('Clustering cancelled.', 'warn');
    });
    bind('cpFit', 'click', renderer.fit);
    bind('cpZoomIn', 'click', () => renderer.zoom(1.25));
    bind('cpZoomOut', 'click', () => renderer.zoom(0.8));
    bind('cpDownloadPng', 'click', exportPng);
    bind('cpDownloadCsv', 'click', async () => {
        try { await root.ClusterDownload.clusteredCsv(scene); }
        catch (err) { root.toast(err.message || String(err), 'err'); }
    });
    bind('cpDownloadClusters', 'click', async () => {
        try { await root.ClusterDownload.membershipCsv(scene); }
        catch (err) { root.toast(err.message || String(err), 'err'); }
    });

    root.beforeDataLoad = function () {
        cancelActive();
        clearTimeout(runTimer);
    };
    root.afterDataLoad = function () {
        model = null;
        updateLabelControls();
        builtRows = null;
        builtHeader = null;
        rowResult = null;
        colResult = null;
        scene = null;
        rendered = false;
        byId('cpEmpty').hidden = false;
        byId('cpDownloadPng').disabled = true;
        byId('cpDownloadCsv').disabled = true;
        byId('cpDownloadClusters').disabled = true;
        if (Array.isArray(state.rows) && state.rows.length) {
            try { buildFromState(); }
            catch (err) { setStatus(err.message || String(err), 'err'); }
        }
    };
    root.drawHeatmap = function () {
        if (state.activeTab !== 'plot') return;
        if (Array.isArray(state.rows) && state.rows.length &&
            (builtRows !== state.rows || builtHeader !== state.header)) {
            try { buildFromState(); }
            catch (err) {
                model = null;
                rowResult = null;
                colResult = null;
                scene = null;
                rendered = false;
                byId('cpEmpty').hidden = false;
                byId('cpDownloadPng').disabled = true;
                byId('cpDownloadCsv').disabled = true;
                byId('cpDownloadClusters').disabled = true;
                setStatus(err.message || String(err), 'err');
                return;
            }
        }
        requestAnimationFrame(() => {
            if (state.activeTab === 'plot' && scene) renderer.redraw();
        });
    };
    root.addEventListener('resize', () => {
        if (scene) renderer.redraw();
    });

    updateRangeLabels();
    updateSummary();
    setBusy(false);
})(window);
