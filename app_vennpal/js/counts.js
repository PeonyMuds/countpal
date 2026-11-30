/* =====================================================================
 * CountPal —— VennPal · 数字模式（面积比例求解）
 * ---------------------------------------------------------------------
 * 目标：让 Venn 图里每个区域（独占区、两两交集、三重交集）的面积
 *       与用户给的数字成正比。
 *
 * 归一化约定：**各集合覆盖面积之和**定为 1（不是并集面积）。
 *       则"1 个元素"对应的面积单位 u = 1 / Σcount，
 *       集合 S 覆盖的面积应等于 s_S · u，
 *       于是"每个集合的面积正比于它自己的计数"恒成立。
 *
 * 两个集合：解析求解（面积锁定 + 两凸形交叠面积二分间距）。
 * 三个集合：面积锁定 + 4 个位置参数（d1 / d2 / alpha / beta）数值最优。
 * 四到六个集合：面积锁定 + 花瓣骨架（n 个径向距离 + n 个角度偏移）
 *   数值最优，目标取所有原子区域的元素个数。
 *   集合数越多，自由度越不够、偏差越大 —— 状态条如实上报。
 *
 * 所有分支的"集合覆盖面积正比于计数"都是解析精确的：
 * 由 shapeFromArea(面积, 椭圆比, 方圆度) 反解半轴，与形状无关。
 *
 * 本文件不碰 DOM。
 * ===================================================================== */
(function (root) {
    'use strict';

    const G = root.VennGeometry;

    /* ---------------- 圆-圆交叠面积（闭式） ---------------- */

    function lensArea(d, r1, r2) {
        if (d >= r1 + r2) return 0;
        if (d <= Math.abs(r1 - r2)) return Math.PI * Math.min(r1, r2) * Math.min(r1, r2);
        const a1 = r1 * r1 * Math.acos(G.clamp((d * d + r1 * r1 - r2 * r2) / (2 * d * r1), -1, 1));
        const a2 = r2 * r2 * Math.acos(G.clamp((d * d + r2 * r2 - r1 * r1) / (2 * d * r2), -1, 1));
        const a3 = 0.5 * Math.sqrt(Math.max(0,
            (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2)));
        return a1 + a2 - a3;
    }

    /* ---------------- 网格面积估计 ---------------- */

    /* 面积采样同时可生成一张 mask 栅格。需要标签容量时，在栅格上
     * 做两次 chamfer 距离变换，即可估计每个原子区域的最大内切圆；
     * 不必在 Nelder–Mead 的每次代价计算里另跑一套标签布局。 */
    function sampleAreas(shapes, res, withClearance) {
        const bb = G.bounds(shapes);
        const pad = Math.max(1e-6, (bb.x1 - bb.x0) * 0.02);
        const x0 = bb.x0 - pad, y0 = bb.y0 - pad;
        const w = (bb.x1 - bb.x0) + pad * 2, h = (bb.y1 - bb.y0) + pad * 2;
        const cell = (w * h) / (res * res);
        const areas = {};
        const masks = withClearance ? new Uint8Array(res * res) : null;
        for (let iy = 0; iy < res; iy++) {
            const y = y0 + (iy + 0.5) * (h / res);
            for (let ix = 0; ix < res; ix++) {
                const x = x0 + (ix + 0.5) * (w / res);
                let near = false;
                for (let i = 0; i < shapes.length; i++) {
                    const s = shapes[i];
                    const hw = s.hw !== undefined ? s.hw : s.a;
                    const hh = s.hh !== undefined ? s.hh : s.b;
                    if (x >= s.cx - hw && x <= s.cx + hw && y >= s.cy - hh && y <= s.cy + hh) { near = true; break; }
                }
                if (!near) continue;
                const m = G.maskAt(shapes, x, y);
                if (!m) continue;
                areas[m] = (areas[m] || 0) + cell;
                if (masks) masks[iy * res + ix] = m;
            }
        }

        const clearance = {};
        if (masks) {
            const dx = w / res, dy = h / res, diag = Math.hypot(dx, dy);
            const dist = new Float64Array(res * res);
            dist.fill(Infinity);
            for (let iy = 0; iy < res; iy++) {
                for (let ix = 0; ix < res; ix++) {
                    const k = iy * res + ix, m = masks[k];
                    if (!m) continue;
                    if (ix === 0 || iy === 0 || ix === res - 1 || iy === res - 1 ||
                        masks[k - 1] !== m || masks[k + 1] !== m ||
                        masks[k - res] !== m || masks[k + res] !== m) {
                        dist[k] = 0.5 * Math.min(dx, dy);
                    }
                }
            }
            function relax(k, other, step, m) {
                if (masks[other] === m && dist[other] + step < dist[k]) dist[k] = dist[other] + step;
            }
            for (let iy = 0; iy < res; iy++) {
                for (let ix = 0; ix < res; ix++) {
                    const k = iy * res + ix, m = masks[k];
                    if (!m) continue;
                    if (ix > 0) relax(k, k - 1, dx, m);
                    if (iy > 0) relax(k, k - res, dy, m);
                    if (ix > 0 && iy > 0) relax(k, k - res - 1, diag, m);
                    if (ix + 1 < res && iy > 0) relax(k, k - res + 1, diag, m);
                }
            }
            for (let iy = res - 1; iy >= 0; iy--) {
                for (let ix = res - 1; ix >= 0; ix--) {
                    const k = iy * res + ix, m = masks[k];
                    if (!m) continue;
                    if (ix + 1 < res) relax(k, k + 1, dx, m);
                    if (iy + 1 < res) relax(k, k + res, dy, m);
                    if (ix + 1 < res && iy + 1 < res) relax(k, k + res + 1, diag, m);
                    if (ix > 0 && iy + 1 < res) relax(k, k + res - 1, diag, m);
                }
            }
            for (let k = 0; k < masks.length; k++) {
                const m = masks[k];
                if (m && isFinite(dist[k])) clearance[m] = Math.max(clearance[m] || 0, dist[k]);
            }
        }
        return { areas: areas, clearance: clearance, width: w, height: h };
    }

    /* 返回 { mask: 面积 }（绝对面积，未归一化） */
    function gridAreas(shapes, res) {
        return sampleAreas(shapes, res, false).areas;
    }

    /* 数字盒的容量是软约束：面积关系仍是主目标，但在多个面积误差
     * 接近的构型中，优先选择非零区域能容下对应数字的构型。 */
    function countLabelPenalty(mm, atoms, fontSize) {
        if (!fontSize || !atoms) return 0;
        const scale = Math.min(900 / Math.max(1e-9, mm.width), 700 / Math.max(1e-9, mm.height));
        let sum = 0, count = 0;
        for (const key in atoms) {
            const value = atoms[key];
            if (!(value > 0)) continue;
            const text = String(value);
            const w = text.length * fontSize * 0.56 + 12;
            const h = fontSize * 1.45;
            const need = Math.hypot(w, h) / 2 + 2;
            const available = (mm.clearance[key] || 0) * scale;
            const deficit = Math.max(0, 1 - available / need);
            sum += deficit * deficit;
            count++;
        }
        return sum / Math.max(1, count);
    }

    /* 各集合覆盖面积 + 归一化区域比例 */
    function measure(shapes, res, withClearance) {
        const sampled = sampleAreas(shapes, res, !!withClearance);
        const abs = sampled.areas;

        /* 归一化基准 = 各集合覆盖面积之和（不是并集面积）。
         * 这样 cov[i] = count_i / Σcount，交集区域也用同一把尺子，
         * "面积正比于数字"才成立。 */
        const covered = [];
        let total = 0;
        for (let i = 0; i < shapes.length; i++) {
            let s = 0;
            for (const k in abs) {
                if ((+k) & (1 << i)) s += abs[k];
            }
            covered.push(s);
            total += s;
        }
        if (total <= 0) return null;

        const ratio = {};
        for (const k in abs) ratio[k] = abs[k] / total;

        const cov = [];
        for (let i = 0; i < shapes.length; i++) {
            let s = 0;
            for (const k in ratio) {
                if ((+k) & (1 << i)) s += ratio[k];
            }
            cov.push(s);
        }
        return {
            ratio: ratio, cov: cov, total: total,
            clearance: sampled.clearance, width: sampled.width, height: sampled.height
        };
    }

    /* ---------------- 形状方案 ---------------- */

    /* 形状参数 (椭圆比 e, 方圆度 p)：
     *   circle ：正圆（e=1, p=2）
     *   其余   ：e = ratio（椭圆比）、p = roundness（方圆度），
     *            两者都来自界面滑杆 → 椭圆 / 平滑曲线随手可调。
     * ratio / roundness 缺省时给一个温和的默认值：椭圆比 1.35、方圆度 2.4。 */
    function shapeStyle(style, ratio, roundness) {
        const e0 = ratio !== undefined && ratio >= 1 ? ratio : 1.35;
        const p0 = roundness !== undefined && roundness > 1.05 ? roundness : 2.4;
        if (style === 'circle') return { e: 1, p: 2 };
        return { e: e0, p: p0 };
    }

    /* 每个集合的长轴朝向：固定值（不随位置变化），优化目标才光滑。
     * 2 集合水平排布 → 长轴水平；3 集合按各自扇区指向，与 layout.js 的排布一致。 */
    function shapeTheta(i, n) {
        if (n <= 2) return 0;
        return -Math.PI / 2 + (i * 2 * Math.PI) / n;
    }

    /* ---------------- 目标构造 ---------------- */

    function popcount(m) {
        let c = 0;
        while (m) { m &= m - 1; c++; }
        return c;
    }

    /* counts: [n1, n2, ...]
     * inter: { maskBit: count } "包含式"交集计数（可空，向后兼容）
     * atoms: { maskBit: count } 每个原子区域的元素个数（由 elements.js 的
     *        regionCounts 给出）。给了它就能把**所有**交集区域当成精确目标，
     *        集合数不受 2/3 限制。n = 2/3 时与原分支完全等价。
     * 返回 { unit, targetCov:[], pref:{mask:ratio}, prefWeight:{mask:w} } */
    function buildTargets(counts, inter, atoms) {
        const n = counts.length;
        const interMap = inter || {};

        /* 总量 = 各集合计数之和（集合计数本身已含共享元素，不再容斥） */
        const S = counts.reduce((a, b) => a + b, 0) || 1;
        const unit = 1 / S;
        const targetCov = counts.map(c => c * unit);

        /* 最小集合的计数：用它给"未指定交叠"一个随比例缩放的美学默认值 */
        let minc = Infinity;
        for (const c of counts) if (c > 0 && c < minc) minc = c;
        if (!isFinite(minc)) minc = 1;

        const pref = {}, prefWeight = {};
        if (atoms || n >= 4) {
            /* 泛化分支：每个"至少两个集合"的原子区域都成为目标。
             * 位掩码最多用一个整数表示，n ≤ 6 时 full = 63。 */
            const am = atoms || {};
            const full = (1 << n) - 1;
            for (let m = 1; m <= full; m++) {
                if (popcount(m) < 2) continue;
                if (atoms) {
                    pref[m] = (am[m] || 0) * unit;
                    prefWeight[m] = 3.0;
                } else {
                    /* 内核层单独调用、没给原子区域时：给一个温和的对称偏好，
                     * 免得 4+ 集合退化成互不相交的一排椭圆。 */
                    pref[m] = popcount(m) === 2 ? 0.03 * minc * unit : 0;
                    prefWeight[m] = 0.35;
                }
            }
        } else if (n === 2) {
            /* 默认交叠 = 较小集合的 25%（经典双圆韦恩图的观感） */
            const def = 0.25 * minc * unit;
            pref[3] = interMap[3] !== undefined ? interMap[3] * unit : def;
            prefWeight[3] = interMap[3] !== undefined ? 3.0 : 0.5;
        } else if (n === 3) {
            /* 默认：两两独占区 = 最小集合的 2.5%，三重区 = 最小集合的 7.5% */
            const pairDef = 0.025 * minc * unit;
            const tripleDef = 0.075 * minc * unit;
            const t = interMap[7] !== undefined ? interMap[7] : 0;
            pref[7] = interMap[7] !== undefined ? interMap[7] * unit : tripleDef;
            prefWeight[7] = interMap[7] !== undefined ? 3.0 : 0.35;
            for (const m of [3, 5, 6]) {
                if (interMap[m] !== undefined) {
                    /* 用户给的是"同时属于两个集合"（含三重），独占区要减掉三重 */
                    pref[m] = Math.max(0, interMap[m] - t) * unit;
                    prefWeight[m] = 3.0;
                } else {
                    pref[m] = pairDef;
                    prefWeight[m] = 0.35;
                }
            }
        }
        return { unit: unit, targetCov: targetCov, pref: pref, prefWeight: prefWeight };
    }

    /* ---------------- 两个集合：面积锁定 + 间距二分 ---------------- */

    /* 集合可以是正圆 / 椭圆 / 平滑超椭圆：形状参数 (e, p) 由风格决定，
     * 面积仍按计数解析锁定（"覆盖面积 ∝ 计数"不变），
     * 交叠面积没有闭式公式 → 用两凸形交叠面积做二分。 */
    function solveTwo(counts, inter, shapeOpts) {
        const interMap = inter || {};
        const t = buildTargets(counts, interMap, shapeOpts && shapeOpts.atoms);
        const so = shapeOpts || {};
        const st = shapeStyle(so.style, so.ratio, so.roundness);

        const unit = t.unit;
        const areaA = Math.max(1e-9, Math.max(0, counts[0]) * unit);
        const areaB = Math.max(1e-9, Math.max(0, counts[1]) * unit);

        const gA = G.shapeFromArea(areaA, st.e, st.p);
        const gB = G.shapeFromArea(areaB, st.e, st.p);
        const th = shapeTheta(0, 2);

        function pairAt(d) {
            return [
                G.makeShape(-d / 2, 0, gA.a, gA.b, th, gA.p),
                G.makeShape(d / 2, 0, gB.a, gB.b, th, gB.p)
            ];
        }

        /* 目标交叠面积（与覆盖面积同一把尺子：unit = 1/Σcount，总覆盖 = 1） */
        const targetOverlap = t.pref[3] !== undefined ? t.pref[3] : 0;
        const maxOverlap = Math.min(areaA, areaB);      /* 完全重合时的交叠上限 */

        const sep = G.maxRadius(G.makeShape(0, 0, gA.a, gA.b, th, gA.p))
            + G.maxRadius(G.makeShape(0, 0, gB.a, gB.b, th, gB.p));

        let d;
        if (targetOverlap <= 0) {
            d = sep * 1.02;                            /* 完全分离 */
        } else if (targetOverlap >= maxOverlap) {
            d = 0;                                     /* 小集合整个落在大集合里 */
        } else {
            /* 交叠面积随圆心距单调递减：面积偏大 → 间距要更大 */
            let lo = 0, hi = sep;
            for (let i = 0; i < 28; i++) {
                const mid = (lo + hi) * 0.5;
                const sh = pairAt(mid);
                if (G.overlapArea(sh[0], sh[1], 96) > targetOverlap) lo = mid; else hi = mid;
            }
            d = (lo + hi) * 0.5;
        }

        /* 与三集合分支统一到 ~200 的几何尺度：
         * findRegions() 的网格步长是像素级（min 1.5），
         * 若留在这里的"面积 = 1"尺度，一个区域都扫不到。 */
        let shapes = pairAt(d);
        const bb = G.bounds(shapes);
        const span = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0);
        const k = span > 1e-9 ? 200 / span : 1;
        const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
        shapes = shapes.map(s => G.makeShape((s.cx - cx) * k, (s.cy - cy) * k, s.a * k, s.b * k, s.theta, s.p));

        const m = measure(shapes, 480);
        return { shapes: shapes, measure: m, targets: t, layout: 'numeric' };
    }

    /* ---------------- 三个集合：数值最优 ---------------- */

    function solveThree(counts, inter, shapeOpts) {
        const t = buildTargets(counts, inter || {}, shapeOpts && shapeOpts.atoms);
        const targetCov = t.targetCov;
        const pref = t.pref, prefW = t.prefWeight;
        const so = shapeOpts || {};
        const st = shapeStyle(so.style, so.ratio, so.roundness);

        /* 各集合的覆盖面积按计数解析锁定（总覆盖 = 1），
         * 形状参数 (e, p) 由风格给定 → 覆盖比例仍然精确；
         * 只优化三个位置参数：
         *   集合0：中心 (0,0)（尺度基准）
         *   集合1：中心 (d1, 0)
         *   集合2：中心 (d2cosθ, d2sinθ)
         * 交叠区域的比例需要网格采样（三重交叠没有闭式公式）。 */
        const c0 = Math.max(1e-6, counts[0]);
        const unit = t.unit;
        const area = [
            Math.max(1e-9, c0 * unit),
            Math.max(1e-9, Math.max(counts[1], 0.05 * c0) * unit),
            Math.max(1e-9, Math.max(counts[2], 0.05 * c0) * unit)
        ];
        const g = area.map(A => G.shapeFromArea(A, st.e, st.p));

        /* 三个集合摆在三角形的三个顶点上，夹角 beta 也放开：
         * 有些交集结构天生不对称（例如两个大集合的尖端在第三个集合
         * 中心交汇），固定 120° 反而找不到解。
         * 每个椭圆的长轴指向三角中心 → 宽端朝中心，
         * 交叠自然聚在中间，轮廓是平滑的椭圆 / 超椭圆，没有凹凸。
         * 位置参数：d1 / d2 / 整体旋转 alpha / 夹角 beta。 */
        function unpack(p) {
            const d1 = Math.exp(p[0]), d2 = Math.exp(p[1]);
            const alpha = p[2], beta = p[3];
            const a1 = alpha, a2 = alpha + beta;
            const c1x = d1 * Math.cos(a1), c1y = d1 * Math.sin(a1);
            const c2x = d2 * Math.cos(a2), c2y = d2 * Math.sin(a2);
            const gx = (c1x + c2x) / 3, gy = (c1y + c2y) / 3;
            /* 窄端朝中心：长轴背离三角中心 → 交叠区收在中间且更紧凑，
             * 更接近"独占区应该很小"的交集结构。 */
            return [
                G.makeShape(0, 0, g[0].a, g[0].b, Math.atan2(gy, gx) + Math.PI, g[0].p),
                G.makeShape(c1x, c1y, g[1].a, g[1].b, Math.atan2(gy - c1y, gx - c1x) + Math.PI, g[1].p),
                G.makeShape(c2x, c2y, g[2].a, g[2].b, Math.atan2(gy - c2y, gx - c2x) + Math.PI, g[2].p)
            ];
        }

        /* 采样分辨率：超椭圆的判定更贵（每次要多做幂运算），
         * 方圆度大的时候降一档，保住交互的响应速度。 */
        const RES = st.p > 2.2 ? 48 : 64;
        function cost(params) {
            const sh = unpack(params);
            const mm = measure(sh, RES, !!so.labelSize);
            if (!mm) return 1e9;
            let J = 0;
            for (const key in pref) {
                const m = +key;
                const a = mm.ratio[m] || 0;
                const p = pref[m];
                const w = prefW[m] || 0.5;
                if (p <= 0) {
                    /* 目标为 0（独占区本该没有）时罚"多出来的面积"，
                     * 但用线性惩罚且权重减半：独占区多一点点，
                     * 往往正是"把三重重叠区挤出来"所必需的交换，
                     * 平方+重罚会让最优解永远出不来。 */
                    const over = a / Math.max(1e-12, t.unit);
                    J += w * 0.5 * over;
                    continue;
                }
                const e = (a - p) / p;
                J += w * e * e;
            }
            J += 0.18 * countLabelPenalty(mm, so.atoms, so.labelSize);
            return J;
        }

        /* 多个起点：最优构型可能差别很大（尤其"三重区"要不要出现、
         * 三个集合是摊开还是叠在一起）。 */
        const starts = [];
        const combos = [
            { d: 0.85, a: -Math.PI / 6, b: 2 * Math.PI / 3 },
            { d: 0.55, a: -Math.PI / 6, b: 2 * Math.PI / 3 },
            { d: 0.30, a: -Math.PI / 6, b: 2 * Math.PI / 3 },
            { d: 0.55, a: -Math.PI / 6, b: Math.PI },
            { d: 0.30, a: -Math.PI / 6, b: Math.PI },
            { d: 0.45, a: 0, b: 1.5 }
        ];
        for (const c of combos) {
            starts.push([
                Math.log(c.d * (g[0].a + g[1].a)),
                Math.log(c.d * (g[0].a + g[2].a)),
                c.a, c.b
            ]);
        }

        let best = null;
        for (const x0 of starts) {
            const res = G.nelderMead(cost, x0, { maxIter: 600, tol: 1e-10, step: 0.15 });
            const j = res.f !== undefined ? res.f : cost(res.x);
            if (!best || j < best.j) best = { x: res.x, j: j };
        }

        let shapes = unpack(best.x);

        /* 居中 + 整体缩放到统一尺寸：比例不变，
         * 只是让输出画布大小稳定、便于渲染与导出。 */
        const bb = G.bounds(shapes);
        const span = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0);
        const k = span > 1e-9 ? 200 / span : 1;
        const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
        shapes = shapes.map(s => G.makeShape((s.cx - cx) * k, (s.cy - cy) * k, s.a * k, s.b * k, s.theta, s.p));

        const mm = measure(shapes, 600);
        return { shapes: shapes, measure: mm, targets: t, layout: 'optimized' };
    }

    /* ---------------- 四到六个集合：花瓣骨架 + 数值最优 ---------------- */

    /* 严格 Venn 图在 4 个及以上集合时无法用光滑凸曲线表达全部 2^n - 1 个
     * 非空区域，但数字模式不要求每个目标区域都有面积，单个区域也只放
     * 一个数字。这里做的是**最优逼近**：面积解析锁定，位置兼顾交集与数字容量。
     * 多出来的集合只增加位置自由度，不改变"面积 ∝ 计数"这条硬约束。 */
    function solveMany(counts, inter, shapeOpts) {
        const t = buildTargets(counts, inter || {}, shapeOpts && shapeOpts.atoms);
        const so = shapeOpts || {};
        const st = shapeStyle(so.style, so.ratio, so.roundness);
        const n = counts.length;
        const unit = t.unit;
        const c0 = Math.max(1e-6, counts[0]);
        const area = counts.map(c => Math.max(1e-9, Math.max(c, 0.05 * c0) * unit));
        const g = area.map(A => G.shapeFromArea(A, st.e, st.p));
        const base = g.reduce((acc, gg) => acc + gg.a, 0) / n;

        const pref = t.pref, prefW = t.prefWeight;
        const keys = Object.keys(pref).map(Number);
        const nzKeys = keys.filter(k => pref[k] > 0);
        const zeroKeys = keys.filter(k => pref[k] <= 0);

        /* 参数：前 n 个是 log(d_i)（径向距离相对 base 的倍数），
         * 后 n 个是角度偏移 δ_i（弧度）。集合按正 n 边形排布，
         * 长轴背离整体中心（窄端朝中心，与三集合分支一致）。 */
        function unpack(p) {
            const centers = [];
            for (let i = 0; i < n; i++) {
                const phi = -Math.PI / 2 + (i * 2 * Math.PI) / n + p[n + i];
                const d = Math.exp(p[i]) * base;
                centers.push({ x: d * Math.cos(phi), y: d * Math.sin(phi) });
            }
            let cx = 0, cy = 0;
            for (const c of centers) { cx += c.x; cy += c.y; }
            cx /= n; cy /= n;
            return centers.map((c, i) => G.makeShape(
                c.x, c.y, g[i].a, g[i].b,
                Math.atan2(cy - c.y, cx - c.x) + Math.PI, g[i].p
            ));
        }

        /* 集合多时区域数按 2^n 增长，降一档分辨率保住交互速度。 */
        const RES = st.p > 2.2 ? 32 : 40;
        function cost(p) {
            const sh = unpack(p);
            const mm = measure(sh, RES, !!so.labelSize);
            if (!mm) return 1e9;
            let jHit = 0, jZero = 0;
            for (const m of nzKeys) {
                const a = mm.ratio[m] || 0, tgt = pref[m];
                const e = (a - tgt) / tgt;
                jHit += (prefW[m] || 1) * e * e;
            }
            for (const m of zeroKeys) {
                const a = mm.ratio[m] || 0;
                jZero += (prefW[m] || 1) * 0.5 * (a / Math.max(1e-12, unit));
            }
            /* 两组各自取平均：n 大时"本该为 0 的区域"数量远多于
             * 真实存在的区域，不归一化会把真实交集的目标完全淹掉。 */
            return jHit / Math.max(1, nzKeys.length) + jZero / Math.max(1, zeroKeys.length) +
                0.18 * countLabelPenalty(mm, so.atoms, so.labelSize);
        }

        const starts = [];
        for (const k of [0.75, 0.45]) {
            const x0 = [];
            for (let i = 0; i < n; i++) x0.push(Math.log(k));
            for (let i = 0; i < n; i++) x0.push(0);
            starts.push(x0);
        }

        let best = null;
        for (const x0 of starts) {
            const res = G.nelderMead(cost, x0, { maxIter: 260, tol: 1e-8, step: 0.12 });
            const j = res.f !== undefined ? res.f : cost(res.x);
            if (!best || j < best.j) best = { x: res.x, j: j };
        }

        let shapes = unpack(best.x);
        const bb = G.bounds(shapes);
        const span = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0);
        const k = span > 1e-9 ? 200 / span : 1;
        const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
        shapes = shapes.map(s => G.makeShape((s.cx - cx) * k, (s.cy - cy) * k, s.a * k, s.b * k, s.theta, s.p));

        const mm = measure(shapes, 600);
        return { shapes: shapes, measure: mm, targets: t, layout: 'optimized-many' };
    }

    /* ---------------- 入口 ---------------- */

    /* sets: [{name, count}]，inter: {mask: count}
     * opts: { style, ratio, roundness, atoms:{mask:count} }
     * 返回 { shapes, measure, targets, layout, error } */
    function solve(sets, inter, opts) {
        opts = opts || {};
        const counts = sets.map(s => Math.max(0, Number(s.count) || 0));
        const n = counts.length;
        let out;
        if (n === 2) out = solveTwo(counts, inter, opts);
        else if (n === 3) out = solveThree(counts, inter, opts);
        else out = solveMany(counts, inter, opts);
        out.error = estimateError(out);
        return out;
    }

    /* 覆盖比例（解析值）：超椭圆面积之比，
     * 与网格采样无关 —— 面积按计数解析锁定时它就是精确解。 */
    function analyticCov(shapes) {
        const A = shapes.map(s => G.area(s));
        const S = A.reduce((x, y) => x + y, 0) || 1;
        return A.map(x => x / S);
    }

    /* 面积比例的最大相对误差（用于提示"已做最优逼近"）
     * 覆盖比例用解析值（构造上就精确），真正可能偏的是交叠区：
     * 用户明确填了数字的交集按相对误差算，目标为 0 时用 unit 当尺子。 */
    function estimateError(out) {
        const m = out.measure, t = out.targets;
        if (!m) return 1;
        let worst = 0;
        const cov = analyticCov(out.shapes || []);
        for (let i = 0; i < t.targetCov.length; i++) {
            const e = Math.abs(cov[i] - t.targetCov[i]) / Math.max(1e-9, t.targetCov[i]);
            if (e > worst) worst = e;
        }
        const unit = t.unit || 1;
        for (const key in t.pref) {
            if ((t.prefWeight[key] || 0) < 3.0) continue;   // 只看用户明确指定过的
            const p = t.pref[key];
            const a = m.ratio[key] || 0;
            const e = Math.abs(a - p) / Math.max(p, unit);
            if (e > worst) worst = e;
        }
        return worst;
    }

    root.VennCounts = {
        lensArea: lensArea,
        gridAreas: gridAreas,
        measure: measure,
        buildTargets: buildTargets,
        solve: solve
    };

})(window);
