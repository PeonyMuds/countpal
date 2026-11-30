/* =====================================================================
 * CountPal —— VennPal · SVG 渲染
 * ---------------------------------------------------------------------
 * 把几何结果画成一段自包含的 SVG 字符串（预览与导出用同一份）。
 *
 * 视觉约定：
 *   · 每个集合一条闭合路径，填充半透明色 + mix-blend-mode:multiply，
 *     交集区域因此自然呈现混色，不需要任何布尔运算；
 *   · 轮廓由超椭圆采样点经 Catmull-Rom 转三次贝塞尔 —— 光滑、无凹凸；
 *   · 集合名标在各自轮廓外侧，带半透明白衬；
 *   · 数字模式按布局内核返回的 countLabels 显示计数；
 *   · 元素模式把元素名逐个写在排布好的位置上（可选白衬、可选斜体）。
 *
 * 坐标处理：几何内核用"几何单位"，这里统一缩放到目标画布像素，
 * 字号因此始终是真实像素大小，不会随图形变大而变小。
 *
 * 所有样式都写成内联属性 / style，不依赖外部 CSS，导出的 SVG 可独立打开。
 * 本文件不碰 DOM。
 * ===================================================================== */
(function (root) {
    'use strict';

    const G = root.VennGeometry;

    /* 数字模式最多 6 个集合，留一色备用 */
    const DEFAULT_PALETTE = [
        '#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6',
        '#ec4899', '#0ea5e9'
    ];

    function esc(s) {
        return String(s === undefined || s === null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function n(v) { return Math.round(v * 100) / 100; }

    /* Catmull-Rom → 三次贝塞尔：闭合、光滑 */
    function closedPath(pts) {
        const len = pts.length;
        if (len < 3) return '';
        let d = 'M ' + n(pts[0].x) + ' ' + n(pts[0].y);
        for (let i = 0; i < len; i++) {
            const p0 = pts[(i - 1 + len) % len], p1 = pts[i];
            const p2 = pts[(i + 1) % len], p3 = pts[(i + 2) % len];
            const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
            const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
            d += ' C ' + n(c1x) + ' ' + n(c1y) + ', ' + n(c2x) + ' ' + n(c2y) + ', ' + n(p2.x) + ' ' + n(p2.y);
        }
        return d + ' Z';
    }

    function shapePath(shape, samples) {
        return closedPath(G.sampleBoundary(shape, samples || 120));
    }

    /* 集合名摆放位置：沿"背离整体重心"的方向压在轮廓外侧一点 */
    function labelSpot(shapes, index) {
        const s = shapes[index];
        let ox = 0, oy = 0;
        for (const sh of shapes) { ox += sh.cx; oy += sh.cy; }
        ox /= shapes.length; oy /= shapes.length;
        let dx = s.cx - ox, dy = s.cy - oy;
        const centered = Math.abs(dx) + Math.abs(dy) < 1e-6;
        /* 完全重合的集合不能共用同一个名称位置：按集合序号均匀
         * 分到不同方向，两集合上下、三集合成扇形展开。 */
        const phi = centered
            ? -Math.PI / 2 + index * Math.PI * 2 / shapes.length
            : Math.atan2(dy, dx);
        const pt = G.boundaryPoint(s, phi);
        const r = pt.r || G.maxRadius(s);
        const outset = Math.min(r * 0.14, 22);
        return {
            x: s.cx + (pt.x - s.cx) * (1 + outset / Math.max(1e-6, r)),
            y: s.cy + (pt.y - s.cy) * (1 + outset / Math.max(1e-6, r))
        };
    }

    function textWidth(text, fontSize) {
        /* 近似：等宽字体的经验系数 */
        return text.length * fontSize * 0.56;
    }

    /* 主体：返回 { svg, width, height } */
    function build(model, opts) {
        opts = opts || {};
        const shapes = model.shapes || [];
        const palette = opts.palette || DEFAULT_PALETTE;
        const fontSize = opts.fontSize || 13;
        const labelSize = opts.labelSize || 15;
        const samples = opts.samples || 120;
        const showCounts = model.mode === 'counts';
        const showLabels = opts.showLabels !== false;
        const showHalo = opts.showHalo !== false;
        const italicNames = !!opts.italicNames;
        const maxW = opts.targetWidth || 1000;
        const maxH = opts.targetHeight || 780;

        /* ---------- 1. 收集图元（几何坐标） ---------- */
        const paths = [];
        for (let i = 0; i < shapes.length; i++) {
            paths.push({ d: shapePath(shapes[i], samples), color: palette[i % palette.length] });
        }

        const labels = [];
        if (showLabels) {
            for (let i = 0; i < shapes.length; i++) {
                const spot = labelSpot(shapes, i);
                const name = (model.labels && model.labels[i]) || ('Set ' + (i + 1));
                labels.push({
                    x: spot.x, y: spot.y, text: name,
                    color: palette[i % palette.length],
                    w: textWidth(name, labelSize)
                });
            }
        }

        const counts = [];
        if (showCounts && model.countLabels) {
            for (const c of model.countLabels) {
                counts.push({
                    x: c.x, y: c.y, text: String(c.text),
                    w: c.w, h: c.h, fullBox: true
                });
            }
        } else if (showCounts && model.regions) {
            for (const r of model.regions) {
                const v = model.counts ? model.counts[r.mask] : undefined;
                if (v === undefined || v === null) continue;
                counts.push({
                    x: r.cx, y: r.cy, text: String(v),
                    w: textWidth(String(v), fontSize + 2), h: (fontSize + 2) * 1.45
                });
            }
        }

        const elems = [];
        if (model.mode === 'elements' && model.placements) {
            for (const pl of model.placements) {
                const it = pl.item;
                const txt = it.text === undefined || it.text === null ? '' : String(it.text);
                if (!txt) continue;
                elems.push({
                    x: pl.x, y: pl.y, text: txt,
                    w: it.w !== undefined ? it.w : textWidth(txt, fontSize),
                    h: it.h !== undefined ? it.h : fontSize * 1.5
                });
            }
        }

        /* ---------- 2. 包围盒 ---------- */
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const s of shapes) {
            for (const pt of G.sampleBoundary(s, 96)) {
                if (pt.x < x0) x0 = pt.x;
                if (pt.y < y0) y0 = pt.y;
                if (pt.x > x1) x1 = pt.x;
                if (pt.y > y1) y1 = pt.y;
            }
        }
        if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = 100; y1 = 100; }
        for (const t of labels.concat(counts)) {
            x0 = Math.min(x0, t.x - t.w / 2 - 8); x1 = Math.max(x1, t.x + t.w / 2 + 8);
            y0 = Math.min(y0, t.y - labelSize); y1 = Math.max(y1, t.y + labelSize);
        }
        for (const e of elems) {
            x0 = Math.min(x0, e.x - e.w / 2 - 4); x1 = Math.max(x1, e.x + e.w / 2 + 4);
            y0 = Math.min(y0, e.y - e.h / 2 - 4); y1 = Math.max(y1, e.y + e.h / 2 + 4);
        }

        /* ---------- 3. 缩放到目标画布 ---------- */
        const geoW = Math.max(1e-6, x1 - x0), geoH = Math.max(1e-6, y1 - y0);
        const s = Math.min(maxW / geoW, maxH / geoH);
        const W = Math.round(geoW * s), H = Math.round(geoH * s);
        const tx = x => (x - x0) * s;
        const ty = y => (y - y0) * s;

        /* ---------- 4. 输出 ---------- */
        let body = '';

        for (const p of paths) {
            body += '  <path d="' + p.d + '" fill="' + p.color +
                '" fill-opacity="' + (opts.fillOpacity || 0.3) + '" stroke="' + p.color +
                '" stroke-width="' + (opts.strokeWidth || 1.6) + '" stroke-opacity="0.85" vector-effect="non-scaling-stroke"' +
                ' style="mix-blend-mode:multiply" transform="scale(' + n(s) + ') translate(' + n(-x0) + ' ' + n(-y0) + ')"/>\n';
        }

        for (const l of labels) {
            if (showHalo) {
                body += '  <rect x="' + n(tx(l.x - l.w / 2 - 6)) + '" y="' + n(ty(l.y - labelSize * 0.85)) +
                    '" width="' + n((l.w + 12) * s) + '" height="' + n(labelSize * 1.4 * s) +
                    '" rx="' + n(5 * s) + '" fill="#ffffff" fill-opacity="0.78"/>\n';
            }
            body += '  <text x="' + n(tx(l.x)) + '" y="' + n(ty(l.y)) + '" text-anchor="middle"' +
                ' dominant-baseline="middle" font-family="Inter,Segoe UI,Helvetica,Arial,sans-serif"' +
                ' font-size="' + labelSize + '" font-weight="600" fill="' + l.color + '">' + esc(l.text) + '</text>\n';
        }

        for (const c of counts) {
            if (showHalo) {
                const cw = c.fullBox ? c.w : c.w + 12;
                const ch = c.h || (fontSize + 2) * 1.45;
                body += '  <rect x="' + n(tx(c.x - cw / 2)) + '" y="' + n(ty(c.y - ch / 2)) +
                    '" width="' + n(cw * s) + '" height="' + n(ch * s) +
                    '" rx="' + n(5 * s) + '" fill="#ffffff" fill-opacity="0.82"/>\n';
            }
            body += '  <text x="' + n(tx(c.x)) + '" y="' + n(ty(c.y)) + '" text-anchor="middle"' +
                ' dominant-baseline="middle" font-family="Inter,Segoe UI,Helvetica,Arial,sans-serif"' +
                ' font-size="' + (fontSize + 2) + '" font-weight="700" fill="#0f172a">' + esc(c.text) + '</text>\n';
        }

        for (const e of elems) {
            if (showHalo) {
                body += '  <rect x="' + n(tx(e.x - e.w / 2)) + '" y="' + n(ty(e.y - e.h / 2)) +
                    '" width="' + n(e.w * s) + '" height="' + n(e.h * s) +
                    '" rx="' + n(4 * s) + '" fill="#ffffff" fill-opacity="0.68"/>\n';
            }
            body += '  <text x="' + n(tx(e.x)) + '" y="' + n(ty(e.y)) + '" text-anchor="middle"' +
                ' dominant-baseline="middle" font-family="Inter,Segoe UI,Helvetica,Arial,sans-serif"' +
                ' font-size="' + fontSize + '"' + (italicNames ? ' font-style="italic"' : '') +
                ' fill="#0f172a">' + esc(e.text) + '</text>\n';
        }

        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H +
            '" width="' + W + '" height="' + H + '" role="img">' +
            '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#ffffff"/>' +
            '\n' + body + '</svg>';

        return { svg: svg, width: W, height: H, scale: s };
    }

    root.VennRender = {
        build: build,
        closedPath: closedPath,
        shapePath: shapePath,
        labelSpot: labelSpot,
        textWidth: textWidth,
        esc: esc,
        DEFAULT_PALETTE: DEFAULT_PALETTE
    };

})(window);
