(function (root) {
    'use strict';

    const PALETTE = ['#2563eb', '#0d9488', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#65a30d', '#dc2626', '#4f46e5', '#9333ea', '#059669', '#ea580c'];

    function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
    function finite(value, fallback) { return Number.isFinite(Number(value)) ? Number(value) : fallback; }

    function rgb(hex) {
        const text = String(hex || '').replace('#', '').trim();
        const full = text.length === 3 ? text.split('').map(c => c + c).join('') : text;
        const value = Number.parseInt(full, 16);
        if (!Number.isFinite(value) || full.length !== 6) return { r: 0, g: 0, b: 0 };
        return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
    }

    function mix(a, b, t) {
        return `rgb(${Math.round(a.r + (b.r - a.r) * t)},${Math.round(a.g + (b.g - a.g) * t)},${Math.round(a.b + (b.b - a.b) * t)})`;
    }

    function colorFor(value, low, high, colors) {
        if (!Number.isFinite(value)) return '#e8edf3';
        if (!(high > low)) return colors.mid;
        const t = clamp((value - low) / (high - low), 0, 1);
        if (t <= 0.5) return mix(colors.lowRgb, colors.midRgb, t * 2);
        return mix(colors.midRgb, colors.highRgb, (t - 0.5) * 2);
    }

    function ellipsize(ctx, text, width) {
        const value = String(text == null ? '' : text);
        if (ctx.measureText(value).width <= width) return value;
        let low = 0;
        let high = value.length;
        while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (ctx.measureText(value.slice(0, mid) + '…').width <= width) low = mid;
            else high = mid - 1;
        }
        return value.slice(0, low) + '…';
    }

    function positions(order, n) {
        const result = new Int32Array(n);
        for (let i = 0; i < n; i++) result[order[i]] = i;
        return result;
    }

    function makeLayout(scene) {
        const model = scene.model;
        const options = scene.options;
        const rowTree = scene.rowTree;
        const colTree = scene.colTree;
        const cellW = clamp(finite(options.cellW, 18), 8, 40);
        const autoH = clamp(540 / Math.max(1, model.R), 1, 14);
        const cellH = finite(options.cellH, 0) > 0 ? clamp(finite(options.cellH, 10), 1, 24) : autoH;
        const rowDendroW = rowTree && options.rowDendro ? 112 : 10;
        const colDendroH = colTree && options.colDendro ? 92 : 12;
        const rowStripW = scene.rowCut ? 8 : 0;
        const colStripH = scene.colCut ? 8 : 0;
        const showRows = options.rowLabels && model.R <= 120;
        const showCols = options.colLabels && model.C <= 80;
        const longestRow = showRows ? model.rowNames.reduce((m, name) => Math.max(m, String(name).length), 0) : 0;
        const longestCol = showCols ? model.columnNames.reduce((m, name) => Math.max(m, String(name).length), 0) : 0;
        const rowLabelW = showRows ? clamp(longestRow * 6.7 + 16, 72, 220) : 8;
        const colLabelH = showCols ? clamp(longestCol * 6.2 + 18, 52, 150) : 18;
        const bodyW = model.C * cellW;
        const bodyH = model.R * cellH;
        const x = 20 + rowDendroW + rowStripW;
        const y = 50 + colDendroH + colStripH;
        const legendW = 154;
        const W = Math.max(680, x + bodyW + rowLabelW + legendW + 20);
        const H = Math.max(420, y + bodyH + colLabelH + 24);
        return {
            W, H, x, y, bodyW, bodyH, cellW, cellH,
            rowDendroW, colDendroH, rowStripW, colStripH,
            rowLabelW, colLabelH, showRows, showCols,
            rowOrder: rowTree ? rowTree.order : Array.from({ length: model.R }, (_, i) => i),
            colOrder: colTree ? colTree.order : Array.from({ length: model.C }, (_, i) => i),
            rowPos: rowTree ? positions(rowTree.order, model.R) : positions(Array.from({ length: model.R }, (_, i) => i), model.R),
            colPos: colTree ? positions(colTree.order, model.C) : positions(Array.from({ length: model.C }, (_, i) => i), model.C)
        };
    }

    function nodeCenters(tree, pos, cellSize) {
        const center = new Float64Array(tree.total);
        for (let i = 0; i < tree.n; i++) center[i] = (pos[i] + 0.5) * cellSize;
        for (let id = tree.n; id < tree.total; id++) center[id] = (center[tree.left[id]] + center[tree.right[id]]) / 2;
        return center;
    }

    function scaledHeight(value, max, mode) {
        if (!(max > 0)) return 0;
        const ratio = clamp(value / max, 0, 1);
        return mode === 'sqrt' ? Math.sqrt(ratio) : ratio;
    }

    function drawRowTree(ctx, tree, layout, mode) {
        if (!tree) return;
        const leafX = layout.x - layout.rowStripW;
        const center = nodeCenters(tree, layout.rowPos, layout.cellH);
        const nodeX = new Float64Array(tree.total);
        for (let i = 0; i < tree.n; i++) nodeX[i] = leafX;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let id = tree.n; id < tree.total; id++) {
            const a = tree.left[id];
            const b = tree.right[id];
            const x = leafX - scaledHeight(tree.height[id], tree.maxHeight, mode) * layout.rowDendroW;
            nodeX[id] = x;
            const xa = a < tree.n ? leafX : nodeX[a];
            const xb = b < tree.n ? leafX : nodeX[b];
            ctx.moveTo(xa, layout.y + center[a]); ctx.lineTo(x, layout.y + center[a]);
            ctx.moveTo(xb, layout.y + center[b]); ctx.lineTo(x, layout.y + center[b]);
            ctx.moveTo(x, layout.y + center[a]); ctx.lineTo(x, layout.y + center[b]);
        }
        ctx.stroke();
    }

    function drawColTree(ctx, tree, layout, mode) {
        if (!tree) return;
        const leafY = layout.y - layout.colStripH;
        const center = nodeCenters(tree, layout.colPos, layout.cellW);
        const nodeY = new Float64Array(tree.total);
        for (let i = 0; i < tree.n; i++) nodeY[i] = leafY;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let id = tree.n; id < tree.total; id++) {
            const a = tree.left[id];
            const b = tree.right[id];
            const y = leafY - scaledHeight(tree.height[id], tree.maxHeight, mode) * layout.colDendroH;
            nodeY[id] = y;
            const ya = a < tree.n ? leafY : nodeY[a];
            const yb = b < tree.n ? leafY : nodeY[b];
            ctx.moveTo(layout.x + center[a], ya); ctx.lineTo(layout.x + center[a], y);
            ctx.moveTo(layout.x + center[b], yb); ctx.lineTo(layout.x + center[b], y);
            ctx.moveTo(layout.x + center[a], y); ctx.lineTo(layout.x + center[b], y);
        }
        ctx.stroke();
    }

    function drawClusterStrips(ctx, scene, layout) {
        if (scene.rowCut) {
            const x = layout.x - 6;
            for (let p = 0; p < scene.model.R; p++) {
                const leaf = layout.rowOrder[p];
                ctx.fillStyle = PALETTE[(scene.rowCut.labels[leaf] - 1) % PALETTE.length];
                ctx.fillRect(x, layout.y + p * layout.cellH, 5, Math.max(1, layout.cellH));
            }
        }
        if (scene.colCut) {
            const y = layout.y - 6;
            for (let p = 0; p < scene.model.C; p++) {
                const leaf = layout.colOrder[p];
                ctx.fillStyle = PALETTE[(scene.colCut.labels[leaf] - 1) % PALETTE.length];
                ctx.fillRect(layout.x + p * layout.cellW, y, Math.max(1, layout.cellW), 5);
            }
        }
    }

    function drawLegend(ctx, scene, layout, colors, low, high) {
        const x = layout.W - 126;
        const y = layout.y + 4;
        const h = Math.min(180, Math.max(110, layout.bodyH * 0.35));
        const gradient = ctx.createLinearGradient(0, y, 0, y + h);
        gradient.addColorStop(0, scene.options.colorHigh);
        gradient.addColorStop(0.5, scene.options.colorMid);
        gradient.addColorStop(1, scene.options.colorLow);
        ctx.fillStyle = '#475569';
        ctx.font = '600 12px "Segoe UI", sans-serif';
        ctx.fillText(scene.options.zscore ? 'Row Z-score' : (scene.model.transform === 'log2' ? 'log2(value + 1)' : 'Value'), x - 8, y - 12);
        ctx.fillStyle = gradient;
        ctx.fillRect(x, y, 16, h);
        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(x + 0.5, y + 0.5, 15, h - 1);
        ctx.fillStyle = '#64748b';
        ctx.font = '11px "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(high), x + 24, y + 2);
        ctx.fillText(String((low + high) / 2), x + 24, y + h / 2);
        ctx.fillText(String(low), x + 24, y + h - 2);
        ctx.fillStyle = '#e8edf3';
        ctx.fillRect(x, y + h + 20, 16, 12);
        ctx.strokeRect(x + 0.5, y + h + 20.5, 15, 11);
        ctx.fillStyle = '#64748b';
        ctx.fillText('Missing', x + 24, y + h + 26);
        let line = y + h + 54;
        if (scene.rowCut) {
            ctx.fillStyle = '#475569';
            ctx.fillText(`Row clusters: ${scene.rowCut.k}`, x - 8, line);
            line += 18;
        }
        if (scene.colCut) {
            ctx.fillStyle = '#475569';
            ctx.fillText(`Column clusters: ${scene.colCut.k}`, x - 8, line);
        }
        ctx.textBaseline = 'alphabetic';
    }

    function create(canvas) {
        let scene = null;
        let layout = null;
        let logical = null;
        let display = null;
        let displayModel = null;
        let displayZscore = null;
        let view = null;
        let drag = null;
        let drawRaf = 0;
        let logicalScale = 1;
        let hiResTimer = 0;
        const lowPower = (Number(navigator.deviceMemory) || 8) <= 4
            || (Number(navigator.hardwareConcurrency) || 4) <= 4;
        const dprCap = lowPower ? 1.5 : 2;
        const previewPixels = lowPower ? 8000000 : 16000000;
        const previewDim = lowPower ? 8192 : 16384;
        const host = canvas.parentElement;
        const tooltip = document.createElement('div');
        tooltip.className = 'cp-canvas-tooltip';
        tooltip.hidden = true;
        tooltip.setAttribute('role', 'tooltip');
        tooltip.innerHTML = '<div class="cp-canvas-tooltip-title"></div>'
            + '<div class="cp-canvas-tooltip-subtitle"></div>'
            + '<div class="cp-canvas-tooltip-row"><span></span><strong></strong></div>'
            + '<div class="cp-canvas-tooltip-row"><span>Matrix value</span><strong></strong></div>';
        host.appendChild(tooltip);
        const tooltipTitle = tooltip.querySelector('.cp-canvas-tooltip-title');
        const tooltipSubtitle = tooltip.querySelector('.cp-canvas-tooltip-subtitle');
        const tooltipRows = tooltip.querySelectorAll('.cp-canvas-tooltip-row');
        canvas.style.touchAction = 'none';

        function paint(scale) {
            const out = document.createElement('canvas');
            out.width = Math.max(1, Math.round(layout.W * scale));
            out.height = Math.max(1, Math.round(layout.H * scale));
            const ctx = out.getContext('2d');
            ctx.scale(scale, scale);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, layout.W, layout.H);
            const model = scene.model;
            const options = scene.options;
            if (displayModel !== model || displayZscore !== options.zscore) {
                display = root.ClusterEngine.displayMatrix(model, options.zscore);
                displayModel = model;
                displayZscore = options.zscore;
            }
            const colors = {
                lowRgb: rgb(options.colorLow), midRgb: rgb(options.colorMid), highRgb: rgb(options.colorHigh),
                mid: options.colorMid
            };
            const low = finite(options.domainLow, -2);
            const high = finite(options.domainHigh, 2);

            ctx.fillStyle = '#0f172a';
            ctx.font = '700 17px "Segoe UI", sans-serif';
            ctx.fillText(options.title || 'ClusterPal', 20, 25);
            ctx.fillStyle = '#64748b';
            ctx.font = '11.5px "Segoe UI", sans-serif';
            const subtitle = `${model.R.toLocaleString('en-US')} rows × ${model.C} columns · ${options.rowMethod} / ${options.rowLinkage}${model.limited ? ` · Top ${model.R} by variance` : ''}`;
            ctx.fillText(subtitle, 20, 42);

            for (let p = 0; p < model.R; p++) {
                const sourceRow = layout.rowOrder[p];
                const y = layout.y + p * layout.cellH;
                for (let q = 0; q < model.C; q++) {
                    const sourceCol = layout.colOrder[q];
                    const value = display[sourceRow * model.C + sourceCol];
                    ctx.fillStyle = colorFor(value, low, high, colors);
                    ctx.fillRect(layout.x + q * layout.cellW, y, layout.cellW + 0.15, layout.cellH + 0.15);
                }
            }
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(layout.x, layout.y, layout.bodyW, layout.bodyH);
            drawRowTree(ctx, scene.rowTree && options.rowDendro ? scene.rowTree : null, layout, options.heightScale);
            drawColTree(ctx, scene.colTree && options.colDendro ? scene.colTree : null, layout, options.heightScale);
            drawClusterStrips(ctx, scene, layout);

            if (layout.showRows) {
                ctx.fillStyle = '#334155';
                ctx.font = '11px "Segoe UI", sans-serif';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                for (let p = 0; p < model.R; p++) {
                    const leaf = layout.rowOrder[p];
                    const label = ellipsize(ctx, model.rowNames[leaf], layout.rowLabelW - 12);
                    ctx.fillText(label, layout.x + layout.bodyW + 7, layout.y + (p + 0.5) * layout.cellH);
                }
            }
            if (layout.showCols) {
                ctx.fillStyle = '#334155';
                ctx.font = '11px "Segoe UI", sans-serif';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                const bottom = layout.y + layout.bodyH + layout.colLabelH - 6;
                for (let q = 0; q < model.C; q++) {
                    const leaf = layout.colOrder[q];
                    const label = ellipsize(ctx, model.columnNames[leaf], layout.colLabelH - 20);
                    ctx.save();
                    ctx.translate(layout.x + (q + 0.5) * layout.cellW, bottom);
                    ctx.rotate(-Math.PI / 2);
                    ctx.fillText(label, 0, 0);
                    ctx.restore();
                }
                ctx.textBaseline = 'alphabetic';
            }
            drawLegend(ctx, scene, layout, colors, low, high);
            return out;
        }

        function drawScreen() {
            if (!scene || !logical || !view || canvas.hidden) return;
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            if (width < 2 || height < 2) return;
            const dpr = Math.min(dprCap, root.devicePixelRatio || 1);
            const pixelW = Math.round(width * dpr);
            const pixelH = Math.round(height * dpr);
            if (canvas.width !== pixelW || canvas.height !== pixelH) {
                canvas.width = pixelW;
                canvas.height = pixelH;
            }
            const ctx = canvas.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(0, 0, width, height);
            // 缩小时平滑；放大时保留单元格边界，等待防抖高清图替换。
            ctx.imageSmoothingEnabled = view.scale < 1;
            ctx.drawImage(logical, view.x, view.y, layout.W * view.scale, layout.H * view.scale);
        }

        function scheduleDraw() {
            if (drawRaf || !scene) return;
            drawRaf = requestAnimationFrame(() => {
                drawRaf = 0;
                drawScreen();
            });
        }

        let hoverRaf = 0;
        let hoverActive = false;
        let hoverKey = '';
        let hoverX = 0;
        let hoverY = 0;

        function hideTooltip() {
            hoverKey = '';
            tooltip.hidden = true;
        }

        function targetPreviewScale() {
            if (!layout || !view) return 1;
            const dpr = Math.min(dprCap, root.devicePixelRatio || 1);
            const required = dpr * Math.max(0.01, view.scale);
            return Math.max(0.01, Math.min(
                required,
                Math.sqrt(previewPixels / Math.max(1, layout.W * layout.H)),
                previewDim / layout.W,
                previewDim / layout.H
            ));
        }

        function schedulePreviewRefinement() {
            if (hiResTimer) clearTimeout(hiResTimer);
            hiResTimer = setTimeout(() => {
                hiResTimer = 0;
                if (!scene || !layout || !view) return;
                if (drag) { schedulePreviewRefinement(); return; }
                const target = targetPreviewScale();
                // 只升级，不因缩小视图而反复释放、重建画布。
                if (target <= logicalScale + 0.02) return;
                logical = paint(target);
                logicalScale = target;
                scheduleDraw();
            }, 200);
        }

        function fit() {
            if (!layout) return;
            hoverActive = false;
            hideTooltip();
            const width = Math.max(100, canvas.clientWidth);
            const height = Math.max(100, canvas.clientHeight);
            const scale = Math.min((width - 20) / layout.W, (height - 20) / layout.H);
            view = { scale, x: (width - layout.W * scale) / 2, y: (height - layout.H * scale) / 2, fit: scale };
            scheduleDraw();
            schedulePreviewRefinement();
        }

        function render(nextScene) {
            hoverActive = false;
            hideTooltip();
            if (hiResTimer) clearTimeout(hiResTimer);
            hiResTimer = 0;
            scene = nextScene;
            layout = makeLayout(scene);
            const scale = Math.min(1, Math.sqrt(previewPixels / (layout.W * layout.H)), previewDim / layout.W, previewDim / layout.H);
            logical = paint(scale);
            logicalScale = scale;
            requestAnimationFrame(fit);
        }

        function zoom(factor, center) {
            if (!view || !layout) return;
            hoverActive = false;
            hideTooltip();
            const cx = center ? center.x : canvas.clientWidth / 2;
            const cy = center ? center.y : canvas.clientHeight / 2;
            const nextScale = clamp(view.scale * factor, view.fit * 0.25, 20);
            const ratio = nextScale / view.scale;
            view.x = cx - (cx - view.x) * ratio;
            view.y = cy - (cy - view.y) * ratio;
            view.scale = nextScale;
            scheduleDraw();
            schedulePreviewRefinement();
        }

        function formatValue(value) {
            if (!Number.isFinite(value)) return 'Missing';
            const abs = Math.abs(value);
            if (abs && (abs >= 1e5 || abs < 1e-3)) return value.toExponential(4);
            return Number(value.toFixed(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });
        }

        function showTooltip(clientX, clientY) {
            if (!hoverActive || drag || !scene || !layout || !view) return;
            const rect = canvas.getBoundingClientRect();
            const x = (clientX - rect.left - view.x) / view.scale;
            const y = (clientY - rect.top - view.y) / view.scale;
            const row = Math.floor((y - layout.y) / layout.cellH);
            const col = Math.floor((x - layout.x) / layout.cellW);
            if (row < 0 || row >= scene.model.R || col < 0 || col >= scene.model.C) {
                hideTooltip();
                return;
            }
            const key = row + ':' + col;
            if (key === hoverKey && !tooltip.hidden) return;
            hoverKey = key;
            const sourceRow = layout.rowOrder[row];
            const sourceCol = layout.colOrder[col];
            const model = scene.model;
            tooltipTitle.textContent = model.rowNames[sourceRow] || `Row ${sourceRow + 1}`;
            tooltipSubtitle.textContent = model.columnNames[sourceCol] || `Column ${sourceCol + 1}`;
            tooltipRows[0].querySelector('span').textContent = scene.options.zscore
                ? 'Row Z-score' : (model.transform === 'log2' ? 'log2(value + 1)' : 'Value');
            tooltipRows[0].querySelector('strong').textContent = formatValue(display[sourceRow * model.C + sourceCol]);
            tooltipRows[1].hidden = !scene.options.zscore;
            tooltipRows[1].querySelector('strong').textContent = formatValue(model.values[sourceRow * model.C + sourceCol]);
            tooltip.hidden = false;
            const hostRect = host.getBoundingClientRect();
            let left = clientX - hostRect.left + 14;
            let top = clientY - hostRect.top + 14;
            if (left + tooltip.offsetWidth > hostRect.width - 8) left = clientX - hostRect.left - tooltip.offsetWidth - 14;
            if (top + tooltip.offsetHeight > hostRect.height - 8) top = clientY - hostRect.top - tooltip.offsetHeight - 14;
            tooltip.style.left = Math.max(8, left) + 'px';
            tooltip.style.top = Math.max(8, top) + 'px';
        }

        function queueTooltip(event) {
            hoverX = event.clientX;
            hoverY = event.clientY;
            hoverActive = true;
            if (hoverRaf) return;
            hoverRaf = requestAnimationFrame(() => {
                hoverRaf = 0;
                showTooltip(hoverX, hoverY);
            });
        }

        let wheelRaf = 0;
        let wheelFactor = 1;
        let wheelCenter = null;
        canvas.addEventListener('wheel', event => {
            if (!scene) return;
            event.preventDefault();
            hoverActive = false;
            hideTooltip();
            const rect = canvas.getBoundingClientRect();
            wheelFactor *= event.deltaY < 0 ? 1.15 : 1 / 1.15;
            wheelCenter = { x: event.clientX - rect.left, y: event.clientY - rect.top };
            if (wheelRaf) return;
            wheelRaf = requestAnimationFrame(() => {
                wheelRaf = 0;
                const factor = wheelFactor;
                const center = wheelCenter;
                wheelFactor = 1;
                wheelCenter = null;
                zoom(factor, center);
            });
        }, { passive: false });
        canvas.addEventListener('contextmenu', event => event.preventDefault());
        canvas.addEventListener('pointerdown', event => {
            if (!scene || (event.button !== 0 && event.button !== 2)) return;
            event.preventDefault();
            hoverActive = false;
            hideTooltip();
            drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
            canvas.setPointerCapture(event.pointerId);
            canvas.classList.add('is-dragging');
        });
        canvas.addEventListener('pointermove', event => {
            if (drag && drag.id === event.pointerId && view) {
                hoverActive = false;
                hideTooltip();
                view.x += event.clientX - drag.x;
                view.y += event.clientY - drag.y;
                drag.x = event.clientX;
                drag.y = event.clientY;
                scheduleDraw();
                return;
            }
            queueTooltip(event);
        });
        function stopDrag(event) {
            if (!drag || drag.id !== event.pointerId) return;
            drag = null;
            canvas.classList.remove('is-dragging');
            if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
            if (event.type === 'pointerup') queueTooltip(event);
        }
        canvas.addEventListener('pointerup', stopDrag);
        canvas.addEventListener('pointercancel', stopDrag);
        canvas.addEventListener('lostpointercapture', stopDrag);
        canvas.addEventListener('pointerleave', () => {
            if (drag) return;
            hoverActive = false;
            hideTooltip();
        });
        canvas.addEventListener('dblclick', fit);
        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(() => {
                hoverActive = false;
                hideTooltip();
                scheduleDraw();
            });
            observer.observe(canvas);
        }

        function exportCanvas(dpi) {
            if (!scene || !layout) throw new Error('Nothing to export yet.');
            const requested = clamp(finite(dpi, 600), 72, 600) / 96;
            // 导出是用户显式触发的一次性操作，与轻量预览分开预算。
            const exportPixels = lowPower ? 40000000 : 64000000;
            const exportDim = 16384;
            const scale = Math.min(requested, Math.sqrt(exportPixels / (layout.W * layout.H)), exportDim / layout.W, exportDim / layout.H);
            return { canvas: paint(scale), scale, effectiveDpi: Math.max(1, Math.round(scale * 96)), reduced: scale < requested - 1e-6 };
        }

        return { render, fit, zoom, exportCanvas, redraw: drawScreen, palette: PALETTE };
    }

    root.ClusterRenderer = { create };
})(window);
