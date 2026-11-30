/* =====================================================================
 * CountPal —— VennPal · 布局内核
 * ---------------------------------------------------------------------
 * 负责"元素都列出来"的那种 Venn 图怎么摆：
 *
 *   1. 原子区域：任一点按"属于哪些集合"得到一个位掩码 mask，
 *      同一 mask 的点构成一个区域（3 集合 → 最多 7 个区域）。
 *      每个区域记录参考点、边界净空和采样范围；径向函数仅作为
 *      兼容接口保留，不再假设区域一定是圆形或星形。
 *
 *   2. 参考点：在并集包围盒内网格扫描，同时计算所属集合的内边距
 *      与排除集合的外边距，再用局部模式搜索细化最大净空点。
 *
 *   3. 排布：区域笛卡尔网格与已放标签的邻接位置共同产生候选。
 *      数字与元素共用真实矩形适配检测；包含关系用凸性判定四角，
 *      排除关系用 GJK 证明标签矩形与集合完全分离。
 *
 *   4. 包裹（核心）：迭代求解
 *          形状 → 区域 → 排布 → 用排布结果重新拟合形状 → 形状
 *      拟合用的是 geometry.js 的"最小面积且包住所有元素"目标。
 *      若某个区域装不下（元素溢出），拟合时它就会把形状撑大，
 *      下一轮区域变大、又能装下 —— 这就是收敛机制。
 *      迭代带阻尼，最多 maxIter 轮，参数变化小于阈值即停。
 *
 * 本文件不碰 DOM。
 * ===================================================================== */
(function (root) {
    'use strict';

    const G = root.VennGeometry;

    /* ---------------- 初始骨架 ---------------- */

    /* n 个集合的经典 Venn 骨架：圆心按正多边形摆放，半径取经验比例。
     * d = 圆心距（外接圆半径 R = d / (2 sin(π/n))），半径 r = ratio · d。 */
    function initShapes(n, opts) {
        opts = opts || {};
        const ratio = opts.ratio !== undefined ? opts.ratio : (n === 2 ? 0.78 : 0.62);
        const d = 100;
        const R = n === 2 ? d / 2 : d / (2 * Math.sin(Math.PI / n));
        const r = ratio * d;
        const shapes = [];
        for (let i = 0; i < n; i++) {
            const a = -Math.PI / 2 + (i * 2 * Math.PI / n);
            shapes.push(G.makeShape(R * Math.cos(a), R * Math.sin(a), r, r, 0, 2));
        }
        return shapes;
    }

    /* ---------------- 原子区域 ---------------- */

    /* 一个点距目标原子区域边界的带符号净空。
     * 所属集合贡献内边距，其他集合贡献外边距；任何一条约束被违反，
     * 最小值都会变成负数。这样交集与月牙区都不会把参考点误放在
     * “离所属集合很远、却贴着排除集合”的位置。 */
    function clearanceAt(shapes, mask, x, y) {
        let dmin = Infinity;
        for (let i = 0; i < shapes.length; i++) {
            const bit = 1 << i;
            let d = G.margin(shapes[i], x, y);
            if (!(mask & bit)) d = -d;
            if (d < dmin) dmin = d;
        }
        return dmin;
    }

    /* 网格只负责发现区域；再用小步模式搜索逼近局部最大内切圆。
     * 搜索始终检查 mask，不会跨过一条很窄的边界跳到别的区域。 */
    function polishPoint(shapes, mask, start, step) {
        let best = { x: start.x, y: start.y, d: clearanceAt(shapes, mask, start.x, start.y) };
        let delta = step;
        for (let iter = 0; iter < 36; iter++) {
            let moved = false;
            for (let k = 0; k < 16; k++) {
                const phi = k * Math.PI / 8;
                const x = best.x + delta * Math.cos(phi);
                const y = best.y + delta * Math.sin(phi);
                if (G.maskAt(shapes, x, y) !== mask) continue;
                const d = clearanceAt(shapes, mask, x, y);
                if (d > best.d) {
                    best = { x: x, y: y, d: d };
                    moved = true;
                }
            }
            if (!moved) delta *= 0.5;
            if (delta < 0.05) break;
        }
        return best;
    }

    /* 扫描并集包围盒，收集出现过的 mask、区域范围及其最佳参考点。 */
    function findRegions(shapes, opts) {
        opts = opts || {};
        const bb = G.bounds(shapes);
        const pad = Math.max(2, (bb.x1 - bb.x0) * 0.015);
        const x0 = bb.x0 - pad, y0 = bb.y0 - pad;
        const w = (bb.x1 - bb.x0) + pad * 2, h = (bb.y1 - bb.y0) + pad * 2;
        const step = opts.step || Math.max(1, Math.sqrt(w * h) / 160);

        const best = new Map();
        for (let y = y0; y <= y0 + h; y += step) {
            for (let x = x0; x <= x0 + w; x += step) {
                const m = G.maskAt(shapes, x, y);
                if (!m) continue;
                const d = clearanceAt(shapes, m, x, y);
                let cur = best.get(m);
                if (!cur) {
                    cur = {
                        x: x, y: y, d: d, samples: 0,
                        x0: x, x1: x, y0: y, y1: y
                    };
                    best.set(m, cur);
                }
                cur.samples++;
                cur.x0 = Math.min(cur.x0, x); cur.x1 = Math.max(cur.x1, x);
                cur.y0 = Math.min(cur.y0, y); cur.y1 = Math.max(cur.y1, y);
                if (d > cur.d) { cur.x = x; cur.y = y; cur.d = d; }
            }
        }
        const regions = [];
        for (const [m, p] of best) {
            const q = polishPoint(shapes, m, p, step);
            regions.push({
                mask: m, cx: q.x, cy: q.y, clearance: q.d,
                area: p.samples * step * step,
                bounds: {
                    x0: p.x0 - step, x1: p.x1 + step,
                    y0: p.y0 - step, y1: p.y1 + step
                }
            });
        }
        return { regions: regions, bounds: bb, step: step };
    }

    /* 沿方向 phi 求区域边界距离（从参考点出发，连续保持在同一 mask 内） */
    function regionRadius(shapes, region, phi) {
        const dx = Math.cos(phi), dy = Math.sin(phi);
        const cx = region.cx, cy = region.cy;
        const target = region.mask;

        /* 先粗扫：找到第一个离开目标 mask 的位置 */
        const bb = G.bounds(shapes);
        const reach = Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0);
        const step = Math.max(0.5, reach / 600);
        let t = 0, last = 0;
        while (t <= reach) {
            const m = G.maskAt(shapes, cx + t * dx, cy + t * dy);
            if (m !== target) break;
            last = t;
            t += step;
        }
        if (t > reach) return last;

        /* 二分细化 */
        let lo = last, hi = t;
        for (let i = 0; i < 40; i++) {
            const mid = (lo + hi) * 0.5;
            const m = G.maskAt(shapes, cx + mid * dx, cy + mid * dy);
            if (m === target) lo = mid; else hi = mid;
        }
        return lo;
    }

    /* ---------------- 元素排布 ---------------- */

    /* 元素在拟合时占的半径：标签盒外接圆的一半 + padding
     * （用实际盒尺寸，形状才真的装得下这批标签） */
    function itemRadiusOf(it, padding, opts) {
        const base = opts.itemRadius !== undefined ? opts.itemRadius : 4;
        const w = it.w || 0, h = it.h || 0;
        const half = (w > 0 && h > 0) ? Math.sqrt(w * w + h * h) / 2 : 0;
        return Math.max(base, half) + padding;
    }

    /* 某个 mask 在当前几何下还不存在时，元素的"应然位置"：
     * 相关集合中心的平均 —— 拟合会因此把这些形状拉到一起，
     * 下一轮就长出这块交集区。 */
    function virtualPoint(shapes, mask, n) {
        let sx = 0, sy = 0, k = 0;
        for (let i = 0; i < n; i++) {
            if (mask & (1 << i)) { sx += shapes[i].cx; sy += shapes[i].cy; k++; }
        }
        if (!k) return { x: 0, y: 0 };
        return { x: sx / k, y: sy / k };
    }

    /* 标签矩形是否完整位于目标 mask 内。
     * 所属集合都是凸形，四角在内部即可保证整个矩形在内部；
     * 排除集合则用凸形相交检测，要求矩形与它完全分离。 */
    function fitsAt(shapes, mask, cx, cy, halfW, halfH, padding) {
        const pad = padding || 0;
        const hw = halfW + pad, hh = halfH + pad;
        const corners = [
            [cx - hw, cy - hh], [cx + hw, cy - hh],
            [cx + hw, cy + hh], [cx - hw, cy + hh]
        ];
        for (let i = 0; i < shapes.length; i++) {
            if (mask & (1 << i)) {
                for (const pt of corners) {
                    if (!G.contains(shapes[i], pt[0], pt[1])) return false;
                }
            } else if (G.rectIntersects(shapes[i], cx, cy, hw, hh)) {
                return false;
            }
        }
        return true;
    }

    function boxOf(cx, cy, halfW, halfH) {
        return {
            cx: cx, cy: cy, halfW: halfW, halfH: halfH,
            x0: cx - halfW, x1: cx + halfW,
            y0: cy - halfH, y1: cy + halfH
        };
    }

    function overlapsAny(boxes, cx, cy, halfW, halfH, gap) {
        const x0 = cx - halfW - gap, x1 = cx + halfW + gap;
        const y0 = cy - halfH - gap, y1 = cy + halfH + gap;
        for (const b of boxes) {
            if (x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0) return true;
        }
        return false;
    }

    /* 在整个原子区域的笛卡尔网格上生成候选点，而不是预设区域是
     * 星形或圆形。候选按“靠近参考点、净空较大”排序。 */
    function regionCandidates(shapes, region, items, opts) {
        const bb = region.bounds || G.bounds(shapes);
        const heights = items.map(it => it.h || 12).sort((a, b) => a - b);
        const typicalH = heights.length ? heights[Math.floor(heights.length / 2)] : 12;
        const gap = opts.gap !== undefined ? opts.gap : 6;
        const step = opts.gridStep || Math.max(4, Math.min(16, (typicalH + gap) * 0.55));
        const list = [{ x: region.cx, y: region.cy }];
        const xStart = region.cx + Math.floor((bb.x0 - region.cx) / step) * step;
        const yStart = region.cy + Math.floor((bb.y0 - region.cy) / step) * step;
        for (let y = yStart; y <= bb.y1 + step * 0.5; y += step) {
            for (let x = xStart; x <= bb.x1 + step * 0.5; x += step) {
                if (G.maskAt(shapes, x, y) === region.mask) list.push({ x: x, y: y });
            }
        }
        for (const p of list) {
            p.score = Math.hypot(p.x - region.cx, p.y - region.cy)
                - 0.05 * clearanceAt(shapes, region.mask, p.x, p.y);
        }
        list.sort((a, b) => a.score - b.score);
        return list;
    }

    /* 已放标签的四边也产生候选点；这让后续标签能贴着现有标签
     * 成行、成列，而不是只能落在预先规定的极坐标角度上。 */
    function adjacencyCandidates(boxes, halfW, halfH, gap) {
        const list = [];
        for (const b of boxes) {
            list.push(
                { x: b.x1 + gap + halfW, y: b.cy },
                { x: b.x0 - gap - halfW, y: b.cy },
                { x: b.cx, y: b.y1 + gap + halfH },
                { x: b.cx, y: b.y0 - gap - halfH },
                { x: b.x1 + gap + halfW, y: b.y1 + gap + halfH },
                { x: b.x0 - gap - halfW, y: b.y0 - gap - halfH }
            );
        }
        return list;
    }

    /* items: [{text, mask, w, h}]（w/h 为标签盒尺寸）
     * 返回 [{x, y, item, placed}]，x/y 为标签中心。 */
    function packRegion(shapes, region, items, opts) {
        opts = opts || {};
        const gap = opts.gap !== undefined ? opts.gap : 6;
        const padding = opts.padding || 0;
        const out = [];
        const placedBoxes = [];
        const fixedBoxes = (opts.obstacles || []).map(b => b.x0 !== undefined
            ? b : boxOf(b.x, b.y, b.w / 2, b.h / 2));
        const baseCandidates = regionCandidates(shapes, region, items, opts);
        const sorted = items.slice().sort((a, b) =>
            (b.w * b.h - a.w * a.h) || (b.w - a.w));

        for (const it of sorted) {
            const halfW = it.w / 2, halfH = it.h / 2;
            const candidates = baseCandidates.concat(adjacencyCandidates(placedBoxes, halfW, halfH, gap));
            for (const p of candidates) {
                if (p.score === undefined) {
                    p.score = Math.hypot(p.x - region.cx, p.y - region.cy);
                }
            }
            candidates.sort((a, b) => a.score - b.score);
            const seen = new Set();
            const collisionBoxes = fixedBoxes.concat(placedBoxes);
            let bestPos = null, fallback = null;
            for (const p of candidates) {
                const key = Math.round(p.x * 10) + ',' + Math.round(p.y * 10);
                if (seen.has(key)) continue;
                seen.add(key);
                if (overlapsAny(collisionBoxes, p.x, p.y, halfW, halfH, gap)) continue;
                if (!fallback) fallback = p;
                if (!fitsAt(shapes, region.mask, p.x, p.y, halfW, halfH, padding)) continue;
                bestPos = p;
                break;
            }

            /* 实在装不下时也占一个互不重叠的候选位置，避免所有溢出
             * 标签叠在区域中心；placed=false 会驱动下一轮形状修正。 */
            const pos = bestPos || fallback || {
                x: region.cx + (out.length % 4) * (it.w + gap),
                y: region.cy + Math.floor(out.length / 4) * (it.h + gap)
            };
            placedBoxes.push(boxOf(pos.x, pos.y, halfW, halfH));
            out.push({ x: pos.x, y: pos.y, item: it, placed: !!bestPos });
        }
        return out;
    }

    /* ---------------- 两种模式共用的最终排布 ---------------- */

    function copyShapes(shapes) {
        return shapes.map(s => G.makeShape(s.cx, s.cy, s.a, s.b, s.theta, s.p));
    }

    /* 统一几何单位与 SVG 像素：后续标签尺寸不必再猜测渲染缩放率。 */
    function normalizeShapes(shapes, targetWidth, targetHeight) {
        const bb = G.bounds(shapes);
        const w = bb.x1 - bb.x0, h = bb.y1 - bb.y0;
        if (!(w > 0) || !(h > 0)) return copyShapes(shapes);
        const k = Math.min((targetWidth || 900) / w, (targetHeight || 700) / h);
        const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
        return shapes.map(s => G.makeShape(
            (s.cx - cx) * k, (s.cy - cy) * k,
            s.a * k, s.b * k, s.theta, s.p
        ));
    }

    function placeElements(shapes, elements, opts) {
        opts = opts || {};
        const gap = opts.gap !== undefined ? opts.gap : 7;
        const obstacles = typeof opts.obstacles === 'function'
            ? opts.obstacles(shapes) : (opts.obstacles || []);
        const externalBoxes = obstacles.map(b => b.x0 !== undefined
            ? b : boxOf(b.x, b.y, b.w / 2, b.h / 2));
        const found = findRegions(shapes, {});
        const regions = found.regions;
        const regionOfMask = new Map();
        for (const r of regions) regionOfMask.set(r.mask, r);
        const groups = new Map();
        for (const el of elements) {
            if (!groups.has(el.mask)) groups.set(el.mask, []);
            groups.get(el.mask).push(el);
        }
        const maskOrder = [...groups.keys()].sort((m1, m2) => {
            const r1 = regionOfMask.get(m1), r2 = regionOfMask.get(m2);
            return (r1 ? r1.clearance : -Infinity) - (r2 ? r2.clearance : -Infinity);
        });

        const placements = [];
        let overflow = 0;
        for (const mask of maskOrder) {
            const list = groups.get(mask);
            const region = regionOfMask.get(mask);
            if (!region) {
                const v = virtualPoint(shapes, mask, shapes.length);
                let rowX = v.x, rowY = v.y, rowH = 0;
                list.forEach((el, j) => {
                    if (j && j % 4 === 0) { rowX = v.x; rowY += rowH + gap; rowH = 0; }
                    let x = rowX + el.w / 2, guard = 0;
                    while (overlapsAny(externalBoxes, x, rowY, el.w / 2, el.h / 2, gap) && guard++ < 80) {
                        rowX += el.w + gap;
                        x = rowX + el.w / 2;
                    }
                    placements.push({ x: x, y: rowY, item: el, placed: false });
                    externalBoxes.push(boxOf(x, rowY, el.w / 2, el.h / 2));
                    rowX += el.w + gap;
                    rowH = Math.max(rowH, el.h);
                    overflow++;
                });
                continue;
            }
            const packed = packRegion(shapes, region, list, {
                gap: gap, padding: opts.padding || 0, gridStep: opts.gridStep,
                obstacles: externalBoxes
            });
            for (const pl of packed) {
                placements.push(pl);
                externalBoxes.push(boxOf(pl.x, pl.y, pl.item.w / 2, pl.item.h / 2));
                if (!pl.placed) overflow++;
            }
        }
        return { regions: regions, placements: placements, overflow: overflow };
    }

    /* 数字也走同一个区域模型和矩形适配检测。集合名作为固定障碍，
     * 较窄区域先选位，避免大区数字抢走唯一的可放置位置。 */
    function placeCounts(shapes, items, opts) {
        opts = opts || {};
        const found = findRegions(shapes, {});
        const regions = found.regions;
        const byMask = new Map();
        for (const r of regions) byMask.set(r.mask, r);
        const gap = opts.gap !== undefined ? opts.gap : 5;
        const fixed = (opts.obstacles || []).map(b => b.x0 !== undefined
            ? b : boxOf(b.x, b.y, b.w / 2, b.h / 2));
        const used = fixed.slice();
        const placements = [];
        let overflow = 0;
        const sorted = items.slice().sort((a, b) => {
            const r1 = byMask.get(a.mask), r2 = byMask.get(b.mask);
            return (r1 ? r1.clearance : -Infinity) - (r2 ? r2.clearance : -Infinity);
        });
        for (const it of sorted) {
            const region = byMask.get(it.mask);
            if (!region) continue;             // 面积求解未形成该区域时不虚构位置
            const candidates = regionCandidates(shapes, region, [it], {
                gap: gap, gridStep: opts.gridStep
            });
            let pos = null, fallback = null;
            for (const p of candidates) {
                if (overlapsAny(used, p.x, p.y, it.w / 2, it.h / 2, gap)) continue;
                if (!fallback) fallback = p;
                if (!fitsAt(shapes, it.mask, p.x, p.y, it.w / 2, it.h / 2, opts.padding || 0)) continue;
                pos = p;
                break;
            }
            const at = pos || fallback || { x: region.cx, y: region.cy };
            used.push(boxOf(at.x, at.y, it.w / 2, it.h / 2));
            if (!pos) overflow++;
            placements.push({
                x: at.x, y: at.y, mask: it.mask, text: it.text,
                w: it.w, h: it.h, item: it, placed: !!pos
            });
        }
        return { regions: regions, placements: placements, overflow: overflow };
    }

    /* ---------------- 元素模式主求解 ---------------- */

    function compactness(shapes) {
        return shapes.reduce((s, sh) => s + Math.log(Math.max(1e-9, G.area(sh))), 0);
    }

    function fitToPlacements(shapes, placements, opts) {
        const n = shapes.length;
        const padding = opts.padding !== undefined ? opts.padding : 12;
        const p = opts.p !== undefined ? opts.p : 2;
        const pts = new Map();
        for (const pl of placements) {
            const rItem = itemRadiusOf(pl.item, padding, opts);
            for (let i = 0; i < n; i++) {
                if (!(pl.item.mask & (1 << i))) continue;
                if (!pts.has(i)) pts.set(i, []);
                pts.get(i).push({ x: pl.x, y: pl.y, r: rItem });
            }
        }
        const damp = opts.damping !== undefined ? opts.damping : 0.72;
        return shapes.map((s, i) => {
            const list = pts.get(i) || [];
            if (!list.length) return s;
            const fitted = G.fitShape(list, {
                p: p,
                lambda: opts.lambda !== undefined ? opts.lambda : 6000,
                maxIter: 420
            });
            return G.makeShape(
                s.cx + (fitted.cx - s.cx) * damp,
                s.cy + (fitted.cy - s.cy) * damp,
                Math.exp(Math.log(s.a) + (Math.log(fitted.a) - Math.log(s.a)) * damp),
                Math.exp(Math.log(s.b) + (Math.log(fitted.b) - Math.log(s.b)) * damp),
                s.theta + (fitted.theta - s.theta) * damp,
                p
            );
        });
    }

    /* sets: [{name, items:[元素名]}]
     * elements: [{name, mask, w, h}]
     * 返回 { shapes, placements, regions, overflow }。 */
    function solveElements(sets, elements, opts) {
        opts = opts || {};
        const n = sets.length;
        const maxIter = opts.maxIter !== undefined ? opts.maxIter : 9;
        const targetW = opts.targetWidth || 900;
        const targetH = opts.targetHeight || 700;
        const layoutOpts = {
            gap: opts.gap !== undefined ? opts.gap : 7,
            padding: opts.padding !== undefined ? opts.padding : 12,
            gridStep: opts.gridStep,
            obstacles: opts.labelObstacles
        };
        let shapes = normalizeShapes(initShapes(n, opts), targetW, targetH);
        let current = null, best = null;

        function remember(layout, sh) {
            if (!best || layout.overflow < best.overflow ||
                (layout.overflow === best.overflow && compactness(sh) < compactness(best.shapes))) {
                best = {
                    shapes: copyShapes(sh), regions: layout.regions,
                    placements: layout.placements, overflow: layout.overflow
                };
            }
        }

        for (let iter = 0; iter < maxIter; iter++) {
            current = placeElements(shapes, elements, layoutOpts);
            remember(current, shapes);
            const fitted = fitToPlacements(shapes, current.placements, opts);
            const next = normalizeShapes(fitted, targetW, targetH);
            let maxDelta = 0;
            for (let i = 0; i < n; i++) {
                maxDelta = Math.max(maxDelta,
                    Math.abs(next[i].cx - shapes[i].cx), Math.abs(next[i].cy - shapes[i].cy),
                    Math.abs(Math.log(next[i].a / shapes[i].a)),
                    Math.abs(Math.log(next[i].b / shapes[i].b)));
            }
            shapes = next;
            if (current.overflow === 0 && maxDelta < 0.02) break;
        }

        current = placeElements(shapes, elements, layoutOpts);
        remember(current, shapes);

        /* 最后一轮不再“放大后就结束”：每次包含修正都重新计算区域并
         * 重新排布，只有真实减少溢出时才保留结果。 */
        if (best && best.overflow > 0) {
            shapes = copyShapes(best.shapes);
            current = best;
            for (let repair = 0; repair < 4; repair++) {
                const fitted = fitToPlacements(shapes, current.placements, opts);
                for (let i = 0; i < n; i++) {
                    const points = [];
                    for (const pl of current.placements) {
                        if (pl.item.mask & (1 << i)) {
                            points.push({
                                x: pl.x, y: pl.y,
                                r: itemRadiusOf(pl.item, layoutOpts.padding, opts)
                            });
                        }
                    }
                    if (points.length) fitted[i] = G.expandToInclude(fitted[i], points);
                }
                shapes = normalizeShapes(fitted, targetW, targetH);
                const next = placeElements(shapes, elements, layoutOpts);
                remember(next, shapes);
                if (next.overflow >= current.overflow) break;
                current = next;
            }
        }

        return best || {
            shapes: shapes, regions: current.regions,
            placements: current.placements, overflow: current.overflow
        };
    }

    root.VennLayout = {
        initShapes: initShapes,
        findRegions: findRegions,
        clearanceAt: clearanceAt,
        regionRadius: regionRadius,
        fitsAt: fitsAt,
        normalizeShapes: normalizeShapes,
        packRegion: packRegion,
        placeElements: placeElements,
        placeCounts: placeCounts,
        solveElements: solveElements
    };

})(window);
