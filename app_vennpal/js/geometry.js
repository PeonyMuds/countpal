/* =====================================================================
 * CountPal —— VennPal · 几何内核
 * ---------------------------------------------------------------------
 * 一套"形状 → 归一化半径 → 优化"的几何原语，供两种模式共用：
 *
 *   1. 形状模型：超椭圆（generalized ellipse）
 *        |X/a|^p + |Y/b|^p = 1
 *      · p = 2 是普通椭圆；
 *      · p > 1 时区域严格凸、边界 C¹ 光滑 → 天然满足"无凹凸曲线"；
 *      · p 越接近 1 越接近圆角菱形，越大越接近圆角方形。
 *      用归一化半径 ρ(x,y) = (|X/a|^p + |Y/b|^p)^(1/p) 统一表达：
 *      ρ ≤ 1 在内部，ρ = 1 在边界，ρ > 1 在外部。
 *      所有"包裹元素"的判定都只看 ρ，不做任何多边形布尔运算。
 *
 *   2. 优化器：Nelder-Mead（无导数、对非光滑目标稳），
 *      用于"最小面积且包住所有点"的形状拟合。
 *
 *   3. 面积：超椭圆面积 4ab·Γ(1+1/p)² / Γ(1+2/p)，用 lgamma 取对数。
 *
 * 本文件不碰 DOM。
 * ===================================================================== */
(function (root) {
    'use strict';

    /* ---------------- 基础工具 ---------------- */

    function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

    /* Lanczos 近似求 log Γ(x)，x > 0 */
    function lgamma(x) {
        const g = [76.18009172947146, -86.50532032941677, 24.01409824083091,
            -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
        let y = x, tmp = x + 5.5;
        tmp -= (x + 0.5) * Math.log(tmp);
        let ser = 1.000000000190015;
        for (let j = 0; j < 6; j++) ser += g[j] / ++y;
        return -tmp + Math.log(2.5066282746310005 * ser / x);
    }

    /* ---------------- 形状 ---------------- */

    /* shape = { cx, cy, a, b, theta, p }
     * theta 为长轴方向（弧度），p 为方圆度（>1）。
     * hw / hh 是旋转后的轴对齐半宽高（解析值，精确的紧致外接框），
     * 采样时可以先做便宜的排除，避免大量幂运算。 */
    function makeShape(cx, cy, a, b, theta, p) {
        const aa = Math.max(1e-6, a), bb = Math.max(1e-6, b);
        const th = theta || 0;
        const c = Math.cos(th), s = Math.sin(th);
        return {
            cx: cx, cy: cy,
            a: aa, b: bb,
            theta: th,
            p: clamp(p === undefined ? 2 : p, 1.05, 8),
            hw: Math.sqrt(aa * aa * c * c + bb * bb * s * s),
            hh: Math.sqrt(aa * aa * s * s + bb * bb * c * c)
        };
    }

    /* 归一化半径：ρ ≤ 1 表示在形状内部 */
    function normRadius(shape, x, y) {
        const dx = x - shape.cx, dy = y - shape.cy;
        const c = Math.cos(shape.theta), s = Math.sin(shape.theta);
        const X = dx * c + dy * s;
        const Y = -dx * s + dy * c;
        const p = shape.p;
        const u = Math.abs(X / shape.a), v = Math.abs(Y / shape.b);
        if (p === 2) {                     /* 正圆/椭圆走平方，避开幂运算 */
            return Math.sqrt(u * u + v * v);
        }
        return Math.pow(Math.pow(u, p) + Math.pow(v, p), 1 / p);
    }

    function contains(shape, x, y) { return normRadius(shape, x, y) <= 1; }

    /* 凸超椭圆与轴对齐矩形的相交检测（GJK）。
     * 标签属于某集合时可用四角判定；标签排除某集合时则必须证明
     * 两个凸形完全分离，只检查矩形边框上的有限采样点并不可靠。 */
    function rectIntersects(shape, cx, cy, halfW, halfH) {
        if (cx + halfW < shape.cx - shape.hw || cx - halfW > shape.cx + shape.hw ||
            cy + halfH < shape.cy - shape.hh || cy - halfH > shape.cy + shape.hh) return false;
        function shapeSupport(dx, dy) {
            const c = Math.cos(shape.theta), s = Math.sin(shape.theta);
            const u = dx * c + dy * s, v = -dx * s + dy * c;
            const A = shape.a * u, B = shape.b * v;
            const p = shape.p, q = p / (p - 1);
            const norm = Math.pow(Math.pow(Math.abs(A), q) + Math.pow(Math.abs(B), q), 1 / q);
            if (norm < 1e-15) return { x: shape.cx, y: shape.cy };
            const zx = Math.sign(A) * Math.pow(Math.abs(A) / norm, q - 1);
            const zy = Math.sign(B) * Math.pow(Math.abs(B) / norm, q - 1);
            const X = shape.a * zx, Y = shape.b * zy;
            return { x: shape.cx + X * c - Y * s, y: shape.cy + X * s + Y * c };
        }
        function support(dx, dy) {
            const a = shapeSupport(dx, dy);
            const bx = cx + (dx >= 0 ? -halfW : halfW);
            const by = cy + (dy >= 0 ? -halfH : halfH);
            return { x: a.x - bx, y: a.y - by };
        }
        function triple(ax, ay, bx, by, cx2, cy2) {
            return {
                x: bx * (ax * cx2 + ay * cy2) - ax * (bx * cx2 + by * cy2),
                y: by * (ax * cx2 + ay * cy2) - ay * (bx * cx2 + by * cy2)
            };
        }

        let dx = shape.cx - cx, dy = shape.cy - cy;
        if (Math.abs(dx) + Math.abs(dy) < 1e-12) { dx = 1; dy = 0; }
        let simplex = [support(dx, dy)];
        dx = -simplex[0].x; dy = -simplex[0].y;
        for (let iter = 0; iter < 32; iter++) {
            if (dx * dx + dy * dy < 1e-18) return true;
            const a = support(dx, dy);
            if (a.x * dx + a.y * dy < -1e-9) return false;
            simplex.push(a);
            if (simplex.length === 2) {
                const A = simplex[1], B = simplex[0];
                const abx = B.x - A.x, aby = B.y - A.y;
                const aox = -A.x, aoy = -A.y;
                if (abx * aox + aby * aoy > 0) {
                    const d = triple(abx, aby, aox, aoy, abx, aby);
                    if (d.x * d.x + d.y * d.y < 1e-18) return true;
                    simplex = [B, A]; dx = d.x; dy = d.y;
                } else {
                    simplex = [A]; dx = aox; dy = aoy;
                }
                continue;
            }

            const A = simplex[2], B = simplex[1], C = simplex[0];
            const abx = B.x - A.x, aby = B.y - A.y;
            const acx = C.x - A.x, acy = C.y - A.y;
            const aox = -A.x, aoy = -A.y;
            const abPerp = triple(acx, acy, abx, aby, abx, aby);
            const abDot = abPerp.x * aox + abPerp.y * aoy;
            if (Math.abs(abDot) < 1e-12) return true;
            if (abDot > 0) {
                simplex = [B, A]; dx = abPerp.x; dy = abPerp.y;
                continue;
            }
            const acPerp = triple(abx, aby, acx, acy, acx, acy);
            const acDot = acPerp.x * aox + acPerp.y * aoy;
            if (Math.abs(acDot) < 1e-12) return true;
            if (acDot > 0) {
                simplex = [C, A]; dx = acPerp.x; dy = acPerp.y;
                continue;
            }
            return true;
        }
        return true;                         // 未收敛时保守拒绝该标签位置
    }

    /* 到边界的近似距离（世界单位）：用归一化半径换算，
     * 乘以该方向上的特征长度，得到"离边界还有多远"。 */
    function margin(shape, x, y) {
        const rho = normRadius(shape, x, y);
        const dx = x - shape.cx, dy = y - shape.cy;
        const c = Math.cos(shape.theta), s = Math.sin(shape.theta);
        const X = dx * c + dy * s, Y = -dx * s + dy * c;
        /* 局部尺度：沿 X、Y 方向的半轴长度取小者做保守估计 */
        const scale = Math.min(shape.a, shape.b);
        return (1 - rho) * scale;
    }

    /* 对数面积 */
    function logArea(shape) {
        const p = shape.p;
        return Math.log(4) + Math.log(shape.a) + Math.log(shape.b)
            + 2 * lgamma(1 + 1 / p) - lgamma(1 + 2 / p);
    }

    function area(shape) { return Math.exp(logArea(shape)); }

    /* 形状的最大外接半径（从中心出发的最大边界距离） */
    function maxRadius(shape) {
        return Math.max(shape.a, shape.b) * Math.pow(2, 1 / shape.p);
    }

    /* 沿方向 phi 求边界点（二分，凸性保证单调） */
    function boundaryPoint(shape, phi) {
        const dx = Math.cos(phi), dy = Math.sin(phi);
        let lo = 0, hi = maxRadius(shape) * 1.0001;
        for (let i = 0; i < 60; i++) {
            const mid = (lo + hi) * 0.5;
            if (normRadius(shape, shape.cx + mid * dx, shape.cy + mid * dy) <= 1) lo = mid;
            else hi = mid;
        }
        return { x: shape.cx + lo * dx, y: shape.cy + lo * dy, r: lo };
    }

    /* 采样轮廓点（n 段，均匀角） */
    function sampleBoundary(shape, n) {
        const pts = [];
        for (let i = 0; i < n; i++) {
            const phi = (i / n) * Math.PI * 2;
            pts.push(boundaryPoint(shape, phi));
        }
        return pts;
    }

    /* ---------------- 面积 → 形状 ---------------- */

    /* 由目标面积 + 椭圆比 e + 方圆度 p 解析求出半轴。
     * 超椭圆面积 = 4ab·Γ(1+1/p)² / Γ(1+2/p)；
     * 令 a = R·√e、b = R/√e（于是 a/b = e），则 4R²·K(p) = 目标面积 → R 解析可解。
     * 这样"覆盖面积 ∝ 计数"仍然精确，而形状可以是椭圆 / 平滑曲线。 */
    function shapeFromArea(targetArea, e, p) {
        const pe = clamp(p === undefined ? 2 : p, 1.05, 8);
        const ratio = clamp(e === undefined ? 1 : e, 1, 4);
        const k = Math.exp(2 * lgamma(1 + 1 / pe) - lgamma(1 + 2 / pe));  /* Γ(1+1/p)²/Γ(1+2/p) */
        const R = Math.sqrt(Math.max(1e-12, targetArea) / (4 * Math.max(1e-12, k)));
        const sr = Math.sqrt(ratio);
        return { a: R * sr, b: R / sr, p: pe };
    }

    /* 单个形状的轴对齐包围盒（采样近似） */
    function shapeBBox(shape, samples) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const pt of sampleBoundary(shape, samples || 48)) {
            if (pt.x < x0) x0 = pt.x;
            if (pt.y < y0) y0 = pt.y;
            if (pt.x > x1) x1 = pt.x;
            if (pt.y > y1) y1 = pt.y;
        }
        return { x0: x0, y0: y0, x1: x1, y1: y1 };
    }

    /* 两个凸形状的交叠面积（局部网格采样）。
     * 只在两者包围盒的交集窗口里扫，因此比分全局网格便宜得多；
     * 凸形沿连线平移时交叠面积单调递减，可用于二分求解间距。 */
    function overlapArea(A, B, res) {
        const ba = shapeBBox(A), bb = shapeBBox(B);
        const x0 = Math.max(ba.x0, bb.x0), y0 = Math.max(ba.y0, bb.y0);
        const x1 = Math.min(ba.x1, bb.x1), y1 = Math.min(ba.y1, bb.y1);
        if (!(x1 > x0) || !(y1 > y0)) return 0;
        const n = res || 96;
        const dx = (x1 - x0) / n, dy = (y1 - y0) / n;
        const cell = dx * dy;
        let hit = 0;
        for (let iy = 0; iy < n; iy++) {
            const y = y0 + (iy + 0.5) * dy;
            for (let ix = 0; ix < n; ix++) {
                const x = x0 + (ix + 0.5) * dx;
                if (normRadius(A, x, y) <= 1 && normRadius(B, x, y) <= 1) hit++;
            }
        }
        return hit * cell;
    }

    /* ---------------- Nelder-Mead ---------------- */

    function nelderMead(f, x0, opts) {
        opts = opts || {};
        const n = x0.length;
        const maxIter = opts.maxIter || 400;
        const tol = opts.tol || 1e-7;
        const step = opts.step || 0.15;

        let simplex = [x0.slice()];
        for (let i = 0; i < n; i++) {
            const p = x0.slice();
            const base = Math.abs(p[i]) > 1e-6 ? Math.abs(p[i]) : 1;
            p[i] += base * step;
            simplex.push(p);
        }
        let fv = simplex.map(f);

        function order() {
            const idx = fv.map((v, i) => i).sort((a, b) => fv[a] - fv[b]);
            simplex = idx.map(i => simplex[i]);
            fv = idx.map(i => fv[i]);
        }
        function centroid(list) {
            const c = new Array(n).fill(0);
            for (const p of list) for (let i = 0; i < n; i++) c[i] += p[i] / list.length;
            return c;
        }
        function spread() {
            let s = 0;
            for (const p of simplex) for (let i = 0; i < n; i++) s = Math.max(s, Math.abs(p[i] - simplex[0][i]));
            return s;
        }

        for (let it = 0; it < maxIter; it++) {
            order();
            if (Math.abs(fv[n] - fv[0]) < tol && spread() < tol) break;

            const c = centroid(simplex.slice(0, n));

            const xr = c.map((v, i) => v + (v - simplex[n][i]));
            const fr = f(xr);
            if (fr < fv[0]) {
                const xe = c.map((v, i) => v + 2 * (c[i] - simplex[n][i]));
                const fe = f(xe);
                if (fe < fr) { simplex[n] = xe; fv[n] = fe; }
                else { simplex[n] = xr; fv[n] = fr; }
            } else if (fr < fv[n - 1]) {
                simplex[n] = xr; fv[n] = fr;
            } else {
                const xc = c.map((v, i) => v + 0.5 * (simplex[n][i] - v));
                const fc = f(xc);
                if (fc < fv[n]) { simplex[n] = xc; fv[n] = fc; }
                else {
                    for (let i = 1; i <= n; i++) {
                        simplex[i] = simplex[0].map((v, k) => v + 0.5 * (simplex[i][k] - v));
                        fv[i] = f(simplex[i]);
                    }
                }
            }
        }
        order();
        return { x: simplex[0], f: fv[0] };
    }

    /* ---------------- 形状拟合（最小面积包裹） ---------------- */

    /* points: [{x, y, r}]，r 为该点需要保留的额外半径（元素盒 + 内边距）
     * 目标：min log(面积) + λ·Σ max(0, ρ_i − 1)²
     * 罚项把"越界"压回去；拟合后再做一次强制包含，保证结果一定包住所有点。 */
    function fitShape(points, opts) {
        opts = opts || {};
        const pFixed = opts.p !== undefined ? opts.p : 2;
        const lambda = opts.lambda !== undefined ? opts.lambda : 4000;
        const fixedTheta = opts.fixedTheta !== undefined ? opts.fixedTheta : null;

        if (!points.length) return makeShape(0, 0, 10, 10, 0, pFixed);

        /* 初值：质心 + 最小二乘主轴 */
        let mx = 0, my = 0;
        for (const p of points) { mx += p.x; my += p.y; }
        mx /= points.length; my /= points.length;

        let sxx = 0, sxy = 0, syy = 0, maxr = 0;
        for (const p of points) {
            const dx = p.x - mx, dy = p.y - my;
            sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
            if (p.r > maxr) maxr = p.r;
        }
        sxx /= points.length; sxy /= points.length; syy /= points.length;
        const tr = sxx + syy, det = sxx * syy - sxy * sxy;
        const l1 = tr / 2 + Math.sqrt(Math.max(0, tr * tr / 4 - det));
        const l2 = tr / 2 - Math.sqrt(Math.max(0, tr * tr / 4 - det));
        let theta0 = Math.abs(sxy) > 1e-9 ? Math.atan2(l1 - sxx, sxy) : (sxx >= syy ? 0 : Math.PI / 2);
        if (theta0 < 0) theta0 += Math.PI;

        const a0 = Math.max(1e-3, 2 * Math.sqrt(Math.max(l1, 1e-6)) + maxr);
        const b0 = Math.max(1e-3, 2 * Math.sqrt(Math.max(l2, 1e-6)) + maxr);

        /* 参数向量：cx, cy, log a, log b, [theta], [log p] */
        const useTheta = fixedTheta === null;
        const useP = opts.freeP === true;
        const x0 = [mx, my, Math.log(a0), Math.log(b0)];
        if (useTheta) x0.push(theta0);
        if (useP) x0.push(Math.log(pFixed));

        function toShape(v) {
            return makeShape(
                v[0], v[1],
                Math.exp(v[2]), Math.exp(v[3]),
                useTheta ? v[4] : (fixedTheta || 0),
                useP ? Math.exp(v[5]) : pFixed
            );
        }

        function cost(v) {
            const s = toShape(v);
            let pen = 0;
            for (const p of points) {
                /* 用"膨胀点"判定：元素盒半径 r 计入归一化半径 */
                const rho = normRadius(s, p.x, p.y);
                const scale = Math.min(s.a, s.b);
                const need = (p.r || 0) / Math.max(1e-6, scale);
                const over = rho + need - 1;
                if (over > 0) pen += over * over;
            }
            return logArea(s) + lambda * pen;
        }

        const res = nelderMead(cost, x0, { maxIter: opts.maxIter || 600, tol: opts.tol || 1e-9 });
        const shape = toShape(res.x);

        /* 强制包含：无论如何也要把点全部包进去 */
        return expandToInclude(shape, points);
    }

    /* 强制包含：按最大欠缺的归一化半径等比放大 */
    function expandToInclude(shape, points) {
        let worst = 0;
        for (const p of points) {
            const rho = normRadius(shape, p.x, p.y);
            const scale = Math.min(shape.a, shape.b);
            const need = (p.r || 0) / Math.max(1e-6, scale);
            const over = rho + need;
            if (over > worst) worst = over;
        }
        if (worst > 1) {
            const k = Math.pow(worst, 1 / shape.p) * 1.001;
            shape.a *= k;
            shape.b *= k;
            const cos = Math.cos(shape.theta), sin = Math.sin(shape.theta);
            shape.hw = Math.sqrt(shape.a * shape.a * cos * cos + shape.b * shape.b * sin * sin);
            shape.hh = Math.sqrt(shape.a * shape.a * sin * sin + shape.b * shape.b * cos * cos);
        }
        return shape;
    }

    /* 集合并集包围盒（解析：旋转椭圆的紧致外接框，无需采样） */
    function bounds(shapes) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const s of shapes) {
            const hw = s.hw !== undefined ? s.hw : s.a;
            const hh = s.hh !== undefined ? s.hh : s.b;
            if (s.cx - hw < x0) x0 = s.cx - hw;
            if (s.cy - hh < y0) y0 = s.cy - hh;
            if (s.cx + hw > x1) x1 = s.cx + hw;
            if (s.cy + hh > y1) y1 = s.cy + hh;
        }
        if (!isFinite(x0)) return { x0: 0, y0: 0, x1: 1, y1: 1 };
        return { x0: x0, y0: y0, x1: x1, y1: y1 };
    }

    /* 点落在哪些集合里（返回位掩码） */
    function maskAt(shapes, x, y) {
        let m = 0;
        for (let i = 0; i < shapes.length; i++) {
            if (normRadius(shapes[i], x, y) <= 1) m |= (1 << i);
        }
        return m;
    }

    root.VennGeometry = {
        clamp: clamp,
        lgamma: lgamma,
        makeShape: makeShape,
        normRadius: normRadius,
        contains: contains,
        rectIntersects: rectIntersects,
        margin: margin,
        logArea: logArea,
        area: area,
        maxRadius: maxRadius,
        boundaryPoint: boundaryPoint,
        sampleBoundary: sampleBoundary,
        shapeFromArea: shapeFromArea,
        shapeBBox: shapeBBox,
        overlapArea: overlapArea,
        nelderMead: nelderMead,
        fitShape: fitShape,
        expandToInclude: expandToInclude,
        bounds: bounds,
        maskAt: maskAt
    };

})(window);
