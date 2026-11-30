/* =====================================================================
 * CountPal · VennPal · 元素解析层
 * ---------------------------------------------------------------------
 * 两种模式的输入都是**元素**，模式只决定"画出来显示什么"：
 *   · Counts   模式：显示每个区域的元素个数（个数与交集都由元素自动算出）
 *   · Elements 模式：显示元素名本身
 * 所以这一层只做一件事：把用户随手粘进来的各种写法，
 * 统一解析成"一串元素名"。
 *
 * 接受的写法（可混着来）：
 *   A                       每行一个
 *   A,B,C                   逗号分隔
 *   A;B;C                   分号分隔
 *   c("A","B")              R 风格
 *   ("A","B")               只有括号
 *   "A","B"                 只有引号
 *   c('A', 'B')             R 风格 + 单引号
 *
 * 规则：
 *   · 引号内的内容整体算一个元素（所以 "a,b" 是一个元素，不是两个）
 *   · 引号外的 , ; tab 换行 都是分隔符；空格不是（"Homo sapiens" 是一个元素）
 *   · R 的 c()/list()/character()/as.character()/str() 视作列表构造，名字丢掉
 *   · 同一集合内重复的元素只算一个
 * ===================================================================== */
(function (root) {
    'use strict';

    /* 这些名字后面紧跟 '(' 时，整段当作"列表字面量"：丢掉函数名，
       括号里的内容照常按分隔符切分。 */
    var R_CALLS = /^(?:c|list|character|as\.character|str)$/i;

    /* ---------------- 解析 ---------------- */

    /* text → 元素数组（去重、保序） */
    function parse(text) {
        const s = String(text == null ? '' : text);
        const out = [];
        const seen = new Set();
        let i = 0;
        let cur = '';

        function push(token) {
            const t = String(token == null ? '' : token).trim();
            if (!t || seen.has(t)) return;
            seen.add(t);
            out.push(t);
        }
        function flush() {
            if (cur) { push(cur); cur = ''; }
        }

        while (i < s.length) {
            const ch = s[i];

            /* 引号字符串：整段算一个元素 */
            if (ch === '"' || ch === "'") {
                const q = ch;
                let j = i + 1;
                let buf = '';
                while (j < s.length) {
                    const c = s[j];
                    if (c === '\\' && j + 1 < s.length) { buf += s[j + 1]; j += 2; continue; }
                    if (c === q) {
                        if (s[j + 1] === q) { buf += q; j += 2; continue; }   /* "" 转义 */
                        j++;
                        break;
                    }
                    buf += c;
                    j++;
                }
                flush();
                push(buf);
                i = j;
                continue;
            }

            /* 标识符：可能是 R 的列表构造函数 */
            if (/[A-Za-z._]/.test(ch)) {
                let j = i;
                while (j < s.length && /[A-Za-z0-9._]/.test(s[j])) j++;
                const word = s.slice(i, j);
                let k = j;
                while (k < s.length && /\s/.test(s[k])) k++;
                if (s[k] === '(' && R_CALLS.test(word)) { i = k + 1; continue; }  /* 跳过 "c(" */
                cur += word;
                i = j;
                continue;
            }

            /* 分隔符 */
            if (ch === ',' || ch === ';' || ch === '\t' || ch === '\n' || ch === '\r') {
                flush();
                i++;
                continue;
            }

            /* 括号 / 方括号 / 花括号：只是结构，不进元素 */
            if (ch === '(' || ch === ')' || ch === '[' || ch === ']' || ch === '{' || ch === '}') {
                flush();
                i++;
                continue;
            }

            cur += ch;
            i++;
        }
        flush();
        return out;
    }

    /* text → 每行一个的规范文本（失焦时回填用） */
    function normalize(text) {
        return parse(text).join('\n');
    }

    /* ---------------- 统计 ---------------- */

    /* 各集合解析出来的元素数组 */
    function elementsOf(sets) {
        return sets.map(s => parse(s && s.text));
    }

    /* 每个集合的元素个数 */
    function counts(sets) {
        return sets.map(s => parse(s && s.text).length);
    }

    /* 元素名 → 它属于哪些集合（位掩码）
       同一个名字出现在几个集合里，就属于这几个集合的交集。 */
    function masksOf(sets) {
        const map = new Map();
        sets.forEach((s, i) => {
            for (const name of parse(s && s.text)) {
                map.set(name, (map.get(name) || 0) | (1 << i));
            }
        });
        return map;
    }

    /* 按 mask 统计的元素个数（互斥区域：A 独 = mask 1，A∩B = mask 3 …） */
    function regionCounts(sets) {
        const byMask = {};
        for (const mask of masksOf(sets).values()) {
            byMask[mask] = (byMask[mask] || 0) + 1;
        }
        return byMask;
    }

    /* 一个整数里有多少个 bit（用于判断"几个集合的交集"） */
    function bitCount(m) {
        let c = 0;
        while (m) { m &= m - 1; c++; }
        return c;
    }

    /* 交集计数（"包含式"）：每个至少含两个 bit 的 mask，
       统计所有**属于它或属于它超集**的原子区域里的元素总数。
       2 集合 → { 3: A∩B }
       3 集合 → { 3: A∩B, 5: A∩C, 6: B∩C, 7: A∩B∩C }
       n 集合 → 2^n - 1 - n 项；语义对任意 n 一致（位掩码故 n ≤ 30）。 */
    function overlaps(sets) {
        const byMask = regionCounts(sets);
        const n = sets.length;
        const full = (1 << n) - 1;
        const keys = Object.keys(byMask).map(Number);
        const out = {};
        for (let m = 1; m <= full; m++) {
            if (bitCount(m) < 2) continue;
            let s = 0;
            for (const k of keys) {
                if ((k & m) === m) s += byMask[k];
            }
            out[m] = s;
        }
        return out;
    }

    /* 交集行的显示名：把 mask 里的集合依次用 ∩ 连起来 */
    function overlapLabel(mask, names) {
        const parts = [];
        for (let i = 0; i < names.length; i++) {
            if (mask & (1 << i)) parts.push(names[i]);
        }
        return parts.join(' ∩ ');
    }

    root.VennElements = {
        parse: parse,
        normalize: normalize,
        elementsOf: elementsOf,
        counts: counts,
        masksOf: masksOf,
        bitCount: bitCount,
        regionCounts: regionCounts,
        overlaps: overlaps,
        overlapLabel: overlapLabel
    };

})(window);
