(function (root) {
    'use strict';

    function csvCell(value) {
        const text = String(value == null ? '' : value);
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }

    function saveBlob(blob, filename) {
        return root.CountPalStorage.saveBlob(blob, filename);
    }

    function downloadCsv(lines, suffix) {
        const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        return saveBlob(blob, root.exportFileName(suffix));
    }

    async function clusteredCsv(scene) {
        if (!scene || !scene.model) throw new Error('Load a matrix before exporting.');
        const model = scene.model;
        const rowOrder = scene.rowTree ? scene.rowTree.order : model.rowIndices.map((_, i) => i);
        const colOrder = scene.colTree ? scene.colTree.order : model.columnIndices.map((_, i) => i);
        const lines = [['row_name', ...colOrder.map(c => model.columnNames[c])].map(csvCell).join(',')];
        rowOrder.forEach(r => {
            const source = model.sourceRows[model.rowIndices[r]];
            const values = [model.rowNames[r]];
            colOrder.forEach(c => values.push(source[model.columnIndices[c]]));
            lines.push(values.map(csvCell).join(','));
        });
        await downloadCsv(lines, 'clusterpal_clustered.csv');
        return model.R;
    }

    async function membershipCsv(scene) {
        if (!scene || !scene.model || (!scene.rowCut && !scene.colCut)) throw new Error('Set a row or column cluster count (k ≥ 2) before exporting memberships.');
        const model = scene.model;
        const lines = ['axis,name,order,cluster'];
        if (scene.rowCut) {
            scene.rowTree.order.forEach((leaf, index) => {
                lines.push(['row', model.rowNames[leaf], index + 1, scene.rowCut.labels[leaf]].map(csvCell).join(','));
            });
        }
        if (scene.colCut) {
            scene.colTree.order.forEach((leaf, index) => {
                lines.push(['column', model.columnNames[leaf], index + 1, scene.colCut.labels[leaf]].map(csvCell).join(','));
            });
        }
        await downloadCsv(lines, 'clusterpal_clusters.csv');
        return (scene.rowCut ? model.R : 0) + (scene.colCut ? model.C : 0);
    }

    async function png(renderer, dpi) {
        const result = renderer.exportCanvas(dpi);
        const blob = await new Promise((resolve, reject) => {
            result.canvas.toBlob(value => value ? resolve(value) : reject(new Error('The browser could not encode this PNG. Try a lower DPI or fewer rows.')), 'image/png');
        });
        await saveBlob(blob, root.exportFileName(`clusterpal_${result.effectiveDpi}dpi.png`));
        return result;
    }

    root.ClusterDownload = { clusteredCsv, membershipCsv, png };
})(window);
