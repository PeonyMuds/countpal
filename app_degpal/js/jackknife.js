/* =============================================================================
 * DEGPal · variant gene 筛选（one-vs-rest jackknife）
 *
 * 口径对齐 RefCode 里的 jackknife_one_sample()：
 *   对每个样本 j 当作 target，其余 n-1 个样本当背景：
 *     lfc      = log2((target + pseudo) / (bg_median + pseudo))
 *     jackknife = 背景里每次去掉一个样本重算中位数，得到 n-1 个 lfc_jack
 *     pass     = |lfc_jack| >= lfc_thresh（two.sided / up / down）
 *   基因在这个 target 上算 variant，需要
 *     1) 整体 lfc 也达标（方向一致）
 *     2) 通过次数 >= min_passes = ceil(pass_ratio * (n-1))
 *
 * 为什么要留一法：结论不能只靠某一个背景样本撑着。
 * 去掉背景里最极端的那个样本后倍数变化仍然 >= 阈值，才算稳健偏离。
 *
 * 纯计算模块，不碰 DOM。
 * ========================================================================== */
'use strict';

/* 升序数组的中位数（偶数个取中间两个的平均，与 R 的 matrixStats::rowMedians 一致） */
function degMedOfSorted(v, m) {
    if (m <= 0) return NaN;
    if (m % 2 === 1) return v[(m - 1) >> 1];
    return (v[(m >> 1) - 1] + v[m >> 1]) / 2;
}

/* 升序数组 v（长度 m）去掉第 k 个之后，剩下的中位数。
   O(1) 取值：不用真去复制数组。 */
function degMedWithout(v, m, k) {
    var L = m - 1;
    if (L <= 0) return NaN;
    if (L % 2 === 1) {
        var q = (L - 1) >> 1;                  /* 第 q 小 */
        return (k <= q) ? v[q + 1] : v[q];
    }
    var p = L >> 1;                           /* 需要第 p-1 小和第 p 小 */
    var a = (k <= p - 1) ? v[p] : v[p - 1];
    var b = (k <= p) ? v[p + 1] : v[p];
    return (a + b) / 2;
}

/* 一次留一法里，这个 lfc 是否算“通过” */
function degLfcPass(lfc, thresh, mode) {
    if (mode === 'up') return lfc >= thresh;
    if (mode === 'down') return lfc <= -thresh;
    return Math.abs(lfc) >= thresh;
}

/* 留一法通过次数的整数门槛：pass_ratio 是 0~1 */
function degMinPasses(nSamples, passRatio) {
    var bg = Math.max(0, (nSamples | 0) - 1);
    var r = Number(passRatio);
    if (!isFinite(r)) r = 0;
    if (r < 0) r = 0;
    if (r > 1) r = 1;
    return Math.ceil(r * bg - 1e-9);
}

/* ---------------------------------------------------------------------------
 * 主函数
 *
 * o = {
 *   genes:      string[]              基因名（行）
 *   values:     Float64Array          行优先 G×n 的表达量矩阵
 *   nGenes, nSamples: number
 *   sampleNames: string[]              列名（样本名）
 *   lfcThresh:  number                |log2 倍数| 阈值，1 = 2 倍
 *   passRatio:  number                 0~1，留一法通过比例
 *   mode:       'two.sided'|'up'|'down'
 *   pseudo:     number                伪计数（TPM）
 *   filterOn:   boolean               是否启用低表达过滤（默认 false）
 *   minTpm:     number                低表达过滤的 TPM 门槛
 *   minSamples: number                至少几个样本达标才算表达
 * }
 * ------------------------------------------------------------------------- */
function degVariantScan(o) {
    o = o || {};
    var G = o.nGenes | 0;
    var n = o.nSamples | 0;
    var out = {
        genes: [], bySample: [],
        eligible: 0, skipped: 0,
        samples: n, rounds: Math.max(0, n - 1),
        minPasses: 0, lfcThresh: 1, passRatio: 0.8, mode: 'two.sided',
        pseudo: 0.5, filterOn: false, minTpm: 0, minSamples: 1
    };
    if (!G || n < 3) return out;

    var genes = o.genes || [];
    var val = o.values;
    var sampleNames = o.sampleNames || [];

    var thresh = Number(o.lfcThresh);
    if (!isFinite(thresh) || thresh <= 0) thresh = 1;
    var mode = (o.mode === 'up' || o.mode === 'down') ? o.mode : 'two.sided';
    var pseudo = Number(o.pseudo);
    if (!isFinite(pseudo) || pseudo <= 0) pseudo = 0.5;
    var minTpm = Number(o.minTpm);
    if (!isFinite(minTpm) || minTpm < 0) minTpm = 0;
    var minSamples = Math.max(1, o.minSamples | 0);
    var filterOn = o.filterOn === true;

    var minPasses = degMinPasses(n, o.passRatio);

    out.minPasses = minPasses;
    out.lfcThresh = thresh;
    out.passRatio = Number(o.passRatio) || 0;
    out.mode = mode;
    out.pseudo = pseudo;
    out.filterOn = filterOn;
    out.minTpm = minTpm;
    out.minSamples = minSamples;

    /* ---- 1. 入筛行：任何一格缺失（非数值）就整行剔除，跟 R 里 NA 传播一致；
           开启低表达过滤时，再要求至少 minSamples 个样本里表达 >= minTpm ---- */
    var keep = new Uint8Array(G);
    var kept = 0;
    for (var g = 0; g < G; g++) {
        var cnt = 0, nan = false;
        for (var c = 0; c < n; c++) {
            if (!isFinite(val[g * n + c])) { nan = true; break; }
        }
        if (nan) continue;
        if (filterOn) {
            for (var c2 = 0; c2 < n; c2++) {
                if (val[g * n + c2] >= minTpm) { cnt++; if (cnt >= minSamples) break; }
            }
            if (cnt < minSamples) continue;
        }
        keep[g] = 1;
        kept++;
    }
    out.eligible = kept;
    out.skipped = G - kept;
    if (!kept || minPasses < 0) return out;

    /* ---- 2. 逐样本 one-vs-rest ---- */
    var m = n - 1;                /* 背景样本数 */
    var bgVals = new Float64Array(m);
    var gAgg = new Map();          /* gene -> 汇总对象 */
    var upK = Math.pow(2, thresh); /* 倍数门槛，thresh=1 -> 2 倍 */
    var dnK = 1 / upK;

    for (var j = 0; j < n; j++) {
        var name = sampleNames[j] || ('sample ' + (j + 1));
        for (var gi = 0; gi < G; gi++) {
            if (!keep[gi]) continue;

            /* 背景 = 除 j 外的样本 */
            var bi = 0;
            var bgMin = Infinity, bgMax = -Infinity;
            for (var c2 = 0; c2 < n; c2++) {
                if (c2 === j) continue;
                var bv = val[gi * n + c2];
                bgVals[bi++] = bv;
                if (bv < bgMin) bgMin = bv;
                if (bv > bgMax) bgMax = bv;
            }

            var target = val[gi * n + j];
            var tp = target + pseudo;

            /* 快速排除：连理论上下限都够不到阈值，就不用再算了 */
            if (mode !== 'down' && tp < upK * (bgMin + pseudo)) continue;
            if (mode !== 'up' && tp > dnK * (bgMax + pseudo)) continue;

            bgVals.sort();
            var bgMed = degMedOfSorted(bgVals, m);
            var lfc = Math.log2(tp / (bgMed + pseudo));

            /* 整体 lfc 必须先达标，否则留一法不用算 */
            if (!degLfcPass(lfc, thresh, mode)) continue;

            /* 留一法：背景里每次去掉一个样本重算中位数 */
            var pass = 0;
            for (var k = 0; k < m; k++) {
                var med = degMedWithout(bgVals, m, k);
                var lfcK = Math.log2((target + pseudo) / (med + pseudo));
                if (degLfcPass(lfcK, thresh, mode)) pass++;
            }
            if (pass < minPasses) continue;

            var gene = genes[gi] || ('row ' + (gi + 1));
            out.bySample.push({
                gene: gene, sample: name, sampleIdx: j,
                lfc: lfc, passCount: pass, passRate: pass / m,
                tpmTarget: target, bgMedian: bgMed
            });

            var agg = gAgg.get(gene);
            if (!agg) {
                agg = {
                    gene: gene, nSamples: 0, maxAbsLfc: 0, lfc: 0,
                    topSample: '', passRate: 0, tpmTarget: 0, bgMedian: 0
                };
                gAgg.set(gene, agg);
            }
            agg.nSamples++;
            if (Math.abs(lfc) > Math.abs(agg.maxAbsLfc)) {
                agg.maxAbsLfc = lfc;
                agg.lfc = lfc;
                agg.topSample = name;
                agg.passRate = pass / m;
                agg.tpmTarget = target;
                agg.bgMedian = bgMed;
            }
        }
    }

    /* ---- 3. 基因层面汇总：样本数多的优先，其次倍数大的 ---- */
    gAgg.forEach(function (a) { out.genes.push(a); });
    out.genes.sort(function (x, y) {
        if (y.nSamples !== x.nSamples) return y.nSamples - x.nSamples;
        var ax = Math.abs(x.maxAbsLfc), ay = Math.abs(y.maxAbsLfc);
        if (ay !== ax) return ay - ax;
        return x.gene < y.gene ? -1 : (x.gene > y.gene ? 1 : 0);
    });
    return out;
}
