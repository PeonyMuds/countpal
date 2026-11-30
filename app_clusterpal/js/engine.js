(function (root) {
    'use strict';

    const MAX_ROWS = 2000;

    function cancelled(token) {
        return !!(token && token.cancelled);
    }

    function checkToken(token) {
        if (cancelled(token)) {
            const err = new Error('Clustering cancelled');
            err.name = 'AbortError';
            throw err;
        }
    }

    function yieldControl() {
        return new Promise(resolve => setTimeout(resolve, 0));
    }

    function pairIndex(n, a, b) {
        if (a > b) { const t = a; a = b; b = t; }
        return (a * (2 * n - a - 1)) / 2 + (b - a - 1);
    }

    function numericValue(value) {
        if (value === null || value === undefined) return NaN;
        const text = String(value).trim();
        if (!text) return NaN;
        const number = Number(text);
        return Number.isFinite(number) ? number : NaN;
    }

    function detectNumericColumns(rows, header, excluded) {
        const excludedCols = excluded || new Set();
        const indices = [];
        const rejected = [];
        for (let c = 1; c < header.length; c++) {
            if (excludedCols.has(c)) continue;
            let filled = 0;
            let numeric = 0;
            for (let r = 0; r < rows.length; r++) {
                const text = String(rows[r][c] == null ? '' : rows[r][c]).trim();
                if (!text) continue;
                filled++;
                if (Number.isFinite(numericValue(text))) numeric++;
            }
            if (filled && numeric / filled >= 0.9) indices.push(c);
            else rejected.push({ index: c, name: String(header[c] || `Column ${c + 1}`), filled, numeric });
        }
        return { indices, rejected };
    }

    function rowVariance(values, offset, cols) {
        let count = 0;
        let mean = 0;
        let m2 = 0;
        for (let c = 0; c < cols; c++) {
            const value = values[offset + c];
            if (!Number.isFinite(value)) continue;
            count++;
            const delta = value - mean;
            mean += delta / count;
            m2 += delta * (value - mean);
        }
        return { count, variance: count > 1 ? m2 / (count - 1) : 0 };
    }

    function buildMatrix(rows, header, options) {
        const opts = options || {};
        const excluded = new Set([...(opts.geneLenCols || []), ...(opts.autoLenCols || [])]);
        const detection = detectNumericColumns(rows, header, excluded);
        const columns = detection.indices;
        if (!columns.length) throw new Error('No numeric sample columns were detected. Keep the row name in column 1 and expression values in the other columns.');
        if (rows.length < 2) throw new Error('At least two data rows are required for clustering.');
        if (columns.length < 2) throw new Error('At least two numeric sample columns are required for column clustering. Row clustering still needs a numeric matrix.');

        const transform = opts.transform === 'none' ? 'none' : 'log2';
        const full = new Float64Array(rows.length * columns.length);
        const scores = new Array(rows.length);
        for (let r = 0; r < rows.length; r++) {
            const offset = r * columns.length;
            for (let c = 0; c < columns.length; c++) {
                let value = numericValue(rows[r][columns[c]]);
                if (transform === 'log2' && Number.isFinite(value)) value = Math.log2(Math.max(0, value) + 1);
                full[offset + c] = value;
            }
            const stat = rowVariance(full, offset, columns.length);
            scores[r] = { index: r, count: stat.count, variance: stat.variance };
        }

        const eligible = scores.filter(item => item.count >= 2);
        if (eligible.length < 2) throw new Error('Fewer than two rows contain at least two numeric values.');
        const limit = Math.max(0, Math.min(MAX_ROWS, Number(opts.limit) || 0));
        if (!limit && eligible.length > MAX_ROWS) {
            throw new Error(`This table has ${eligible.length.toLocaleString('en-US')} usable rows. Choose Top 250–2,000 by variance; All rows is limited to 2,000 to protect browser memory.`);
        }
        let selected;
        if (limit && eligible.length > limit) {
            selected = eligible.slice().sort((a, b) => b.variance - a.variance || a.index - b.index).slice(0, limit);
            selected.sort((a, b) => a.index - b.index);
        } else {
            selected = eligible.slice().sort((a, b) => a.index - b.index);
        }

        const values = new Float64Array(selected.length * columns.length);
        let missing = 0;
        for (let r = 0; r < selected.length; r++) {
            const sourceOffset = selected[r].index * columns.length;
            const targetOffset = r * columns.length;
            for (let c = 0; c < columns.length; c++) {
                const value = full[sourceOffset + c];
                values[targetOffset + c] = value;
                if (!Number.isFinite(value)) missing++;
            }
        }
        return {
            values,
            R: selected.length,
            C: columns.length,
            sourceRowCount: rows.length,
            usableRowCount: eligible.length,
            rowIndices: selected.map(item => item.index),
            rowNames: selected.map(item => String(rows[item.index][0] == null ? '' : rows[item.index][0])),
            columnIndices: columns,
            columnNames: columns.map(c => String(header[c] == null ? '' : header[c])),
            rejectedColumns: detection.rejected,
            excludedColumnCount: excluded.size,
            missing,
            limited: selected.length < eligible.length,
            transform,
            sourceRows: rows,
            sourceHeader: header
        };
    }

    function distance(data, rows, cols, a, b, axis, method) {
        const offsetA = axis === 'row' ? a * cols : a;
        const offsetB = axis === 'row' ? b * cols : b;
        const stepA = axis === 'row' ? 1 : cols;
        const stepB = axis === 'row' ? 1 : cols;
        let count = 0;
        let sum = 0;
        let sumA = 0;
        let sumB = 0;
        let sumAA = 0;
        let sumBB = 0;
        let sumAB = 0;
        for (let k = 0; k < (axis === 'row' ? cols : rows); k++) {
            const x = data[offsetA + k * stepA];
            const y = data[offsetB + k * stepB];
            if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
            count++;
            if (method === 'manhattan') sum += Math.abs(x - y);
            else if (method === 'euclidean') { const d = x - y; sum += d * d; }
            else {
                sumA += x; sumB += y;
                sumAA += x * x; sumBB += y * y; sumAB += x * y;
            }
        }
        if ((method === 'pearson' || method === 'cosine') && count < 3) return 1;
        if (count < 1) return 1;
        if (method === 'euclidean') return Math.sqrt(sum);
        if (method === 'manhattan') return sum;
        if (method === 'pearson') {
            const covariance = sumAB - sumA * sumB / count;
            const varianceA = sumAA - sumA * sumA / count;
            const varianceB = sumBB - sumB * sumB / count;
            if (!(varianceA > 0) || !(varianceB > 0)) return 1;
            return Math.max(0, 1 - covariance / Math.sqrt(varianceA * varianceB));
        }
        if (!(sumAA > 0) || !(sumBB > 0)) return 1;
        return Math.max(0, 1 - sumAB / Math.sqrt(sumAA * sumBB));
    }

    async function distanceMatrix(model, axis, method, token, onProgress) {
        const n = axis === 'row' ? model.R : model.C;
        const rows = model.R;
        const cols = model.C;
        const dist = new Float64Array(n * (n - 1) / 2);
        let lastYield = performance.now();
        for (let a = 0; a < n - 1; a++) {
            checkToken(token);
            for (let b = a + 1; b < n; b++) {
                const value = distance(model.values, rows, cols, a, b, axis, method);
                if (!Number.isFinite(value)) throw new Error('Distance calculation produced non-finite values. Please check the numeric range.');
                dist[pairIndex(n, a, b)] = value;
            }
            if (onProgress) onProgress((a + 1) / Math.max(1, n - 1));
            if (performance.now() - lastYield >= 12) {
                await yieldControl();
                lastYield = performance.now();
            }
        }
        return { n, dist, method };
    }

    async function hclust(matrix, linkage, token, onProgress) {
        const n = matrix.n;
        if (n < 2) throw new Error('Clustering needs at least two items.');
        const dist = matrix.dist;
        const total = 2 * n - 1;
        const left = new Int32Array(total);
        const right = new Int32Array(total);
        const height = new Float64Array(total);
        const size = new Int32Array(total);
        const minLeaf = new Int32Array(total);
        const active = new Uint8Array(n);
        const nodeAt = new Int32Array(n);
        left.fill(-1); right.fill(-1); active.fill(1);
        for (let i = 0; i < n; i++) {
            size[i] = 1;
            minLeaf[i] = i;
            nodeAt[i] = i;
        }
        let activeCount = n;
        let mergeCount = 0;
        const chain = [];
        let lastYield = performance.now();

        function getDist(a, b) { return dist[pairIndex(n, a, b)]; }
        function nearest(a) {
            let best = -1;
            let bestDistance = Infinity;
            for (let b = 0; b < n; b++) {
                if (b === a || !active[b]) continue;
                const d = getDist(a, b);
                if (d < bestDistance - 1e-12 || (Math.abs(d - bestDistance) <= 1e-12 && (best < 0 || b < best))) {
                    bestDistance = d;
                    best = b;
                }
            }
            return best;
        }

        while (activeCount > 1) {
            checkToken(token);
            if (!chain.length) {
                let first = 0;
                while (first < n && !active[first]) first++;
                chain.push(first);
            }
            const a = chain[chain.length - 1];
            const b = nearest(a);
            if (b < 0) throw new Error('Distance calculation produced non-finite values. Please check the numeric range.');
            if (chain.length >= 2 && chain[chain.length - 2] === b) {
                chain.pop();
                chain.pop();
                const id = n + mergeCount;
                const nodeA = nodeAt[a], nodeB = nodeAt[b];
                const keep = Math.min(a, b), drop = Math.max(a, b);
                const nodeKeep = nodeAt[keep], nodeDrop = nodeAt[drop];
                const sizeKeep = size[nodeKeep], sizeDrop = size[nodeDrop];
                const mergedSize = sizeKeep + sizeDrop;
                const mergeHeight = getDist(a, b);
                for (let k = 0; k < n; k++) {
                    if (!active[k] || k === a || k === b) continue;
                    const dKeep = getDist(k, keep);
                    const dDrop = getDist(k, drop);
                    let value;
                    if (linkage === 'single') value = Math.min(dKeep, dDrop);
                    else if (linkage === 'complete') value = Math.max(dKeep, dDrop);
                    else value = (sizeKeep / mergedSize) * dKeep + (sizeDrop / mergedSize) * dDrop;
                    if (!Number.isFinite(value)) throw new Error('Linkage update produced a non-finite distance. Please check the numeric range.');
                    dist[pairIndex(n, k, keep)] = value;
                }
                if (minLeaf[nodeKeep] <= minLeaf[nodeDrop]) {
                    left[id] = nodeKeep; right[id] = nodeDrop;
                } else {
                    left[id] = nodeDrop; right[id] = nodeKeep;
                }
                height[id] = Math.max(mergeHeight, height[nodeA], height[nodeB]);
                size[id] = size[nodeA] + size[nodeB];
                minLeaf[id] = Math.min(minLeaf[nodeA], minLeaf[nodeB]);
                nodeAt[keep] = id;
                active[drop] = 0;
                activeCount--;
                mergeCount++;
                if (onProgress) onProgress(mergeCount / (n - 1));
            } else {
                chain.push(b);
            }
            if (performance.now() - lastYield >= 12) {
                await yieldControl();
                lastYield = performance.now();
            }
        }

        const order = [];
        const stack = [total - 1];
        while (stack.length) {
            const id = stack.pop();
            if (id < n) { order.push(id); continue; }
            stack.push(right[id]);
            stack.push(left[id]);
        }
        let maxHeight = 0;
        for (let i = n; i < total; i++) if (height[i] > maxHeight) maxHeight = height[i];
        return { n, total, root: total - 1, left, right, height, size, minLeaf, order, maxHeight, linkage };
    }

    async function clusterAxis(model, axis, method, linkage, token, onProgress) {
        const started = performance.now();
        const matrix = await distanceMatrix(model, axis, method, token, value => {
            if (onProgress) onProgress(value * 0.65, 'distance');
        });
        checkToken(token);
        const tree = await hclust(matrix, linkage, token, value => {
            if (onProgress) onProgress(0.65 + value * 0.35, 'merge');
        });
        return { tree, matrix, milliseconds: performance.now() - started };
    }

    function cutree(tree, k) {
        const n = tree.n;
        const target = Math.max(2, Math.min(n, Math.round(k)));
        const cut = new Set([tree.root]);
        while (cut.size < target) {
            let candidate = -1;
            let candidateHeight = -Infinity;
            cut.forEach(id => {
                if (id < n) return;
                if (tree.height[id] > candidateHeight || (tree.height[id] === candidateHeight && tree.minLeaf[id] < tree.minLeaf[candidate])) {
                    candidate = id;
                    candidateHeight = tree.height[id];
                }
            });
            if (candidate < 0) break;
            cut.delete(candidate);
            cut.add(tree.left[candidate]);
            cut.add(tree.right[candidate]);
        }
        const nodes = Array.from(cut).sort((a, b) => tree.minLeaf[a] - tree.minLeaf[b]);
        const clusterByNode = new Map(nodes.map((id, index) => [id, index + 1]));
        const labels = new Int32Array(n);
        const rootLabel = clusterByNode.get(tree.root);
        if (nodes.length === 1) labels.fill(rootLabel);
        else {
            const visited = new Uint8Array(tree.total);
            const walk = [{ id: tree.root, cluster: 0 }];
            while (walk.length) {
                const current = walk.pop();
                if (visited[current.id]) continue;
                visited[current.id] = 1;
                const cluster = clusterByNode.get(current.id) || current.cluster;
                if (current.id < n) { labels[current.id] = cluster; continue; }
                walk.push({ id: tree.left[current.id], cluster });
                walk.push({ id: tree.right[current.id], cluster });
            }
        }
        const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => labels[a] - labels[b] || tree.minLeaf[a] - tree.minLeaf[b] || a - b);
        return { k: nodes.length, labels, order, nodes };
    }

    function displayMatrix(model, zscore) {
        if (!zscore) return model.values;
        const output = new Float64Array(model.values.length);
        for (let r = 0; r < model.R; r++) {
            const offset = r * model.C;
            const stat = rowVariance(model.values, offset, model.C);
            let mean = 0;
            let count = 0;
            for (let c = 0; c < model.C; c++) {
                const value = model.values[offset + c];
                if (Number.isFinite(value)) { mean += value; count++; }
            }
            mean = count ? mean / count : 0;
            const sd = Math.sqrt(stat.variance);
            for (let c = 0; c < model.C; c++) {
                const value = model.values[offset + c];
                output[offset + c] = Number.isFinite(value) ? (sd > 0 ? (value - mean) / sd : 0) : NaN;
            }
        }
        return output;
    }

    root.ClusterEngine = {
        MAX_ROWS,
        pairIndex,
        numericValue,
        detectNumericColumns,
        buildMatrix,
        distanceMatrix,
        hclust,
        clusterAxis,
        cutree,
        displayMatrix,
        checkToken
    };
})(window);
