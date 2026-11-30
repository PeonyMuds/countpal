/* ============================================================
 * countpal-gene-aliases.js  ——  基因别名对照表（可自行维护）
 * ============================================================
 *
 *  【为什么需要】
 *   测序数据里的行名是 HGNC 官方符号（CD274、ENG、POU5F1…），
 *   但平时口头/文献里常用的是另一套名字（PDL1、CD105、OCT4…）。
 *   这张表把「同一个基因的不同叫法」归成一组，
 *   于是 GOI 筛选可以双向匹配：输入 PDL1 能找到 CD274，反之亦然。
 *
 *  【怎么维护】
 *   直接改下面的 GROUPS 数组即可，格式：
 *       { sym: '官方符号(可选,建议填)', alias: ['别名1', '别名2', ...] }
 *   同一组里的所有名字互相等价。sym 会在「多个候选都命中」时优先生效。
 *   ⚠️ 同一个别名不要写进两组（会有冲突提示，但不会报错）。
 *   ⚠️ 别名可以随便用大小写 / 带杠（PD-L1 和 PDL1 会被自动归一，等价）。
 *
 *  【不影响精确匹配】
 *   匹配顺序是：精确(忽略大小写) → 去杠归一(PD-L1≈PDL1) → 本表别名。
 *   所以本表只做「加法」，不会让原本能精确匹配的基因变模糊。
 * ============================================================ */
(function () {
    'use strict';

    /* ------------------------------------------------------------
     * 对照表正文
     * --------------------------------------------------------- */
    const GROUPS = [
        /* ---------- 免疫检查点 / 免疫逃逸 ---------- */
        { sym: 'CD274',   alias: ['PDL1', 'PD-L1', 'B7-H1', 'B7H1', 'CD274'] },
        { sym: 'PDCD1LG2',alias: ['PDL2', 'PD-L2', 'B7-H2', 'B7H2'] },
        { sym: 'PDCD1',   alias: ['PD1', 'PD-1'] },
        { sym: 'CTLA4',   alias: ['CD152', 'CTLA-4'] },
        { sym: 'LAG3',    alias: ['LAG-3'] },
        { sym: 'HAVCR2',  alias: ['TIM3', 'TIM-3', 'TIM3'] },
        { sym: 'TIGIT',   alias: ['TIGIT'] },
        { sym: 'IDO1',    alias: ['IDO-1', 'IDO1'] },
        { sym: 'VSIR',    alias: ['C10orf54', 'VISTA'] },
        { sym: 'CD47',    alias: ['CD47'] },
        { sym: 'CD24',    alias: ['CD24'] },
        { sym: 'CD276',   alias: ['B7-H3', 'B7H3'] },
        { sym: 'CD80',    alias: ['B7-1', 'B71'] },
        { sym: 'CD86',    alias: ['B7-2', 'B72'] },
        { sym: 'BTLA',    alias: ['BTLA'] },
        { sym: 'CD40',    alias: ['CD40', 'BP1'] },
        { sym: 'CD40LG',  alias: ['CD40L', 'CD154'] },

        /* ---------- 常用细胞表面标记 ---------- */
        { sym: 'ENG',     alias: ['CD105', 'ENDOGLIN'] },
        { sym: 'THY1',    alias: ['CD90'] },
        { sym: 'NT5E',    alias: ['CD73', 'ENTPD1'] },
        { sym: 'POU5F1',  alias: ['OCT4', 'OCT-4', 'OCT3', 'OCTS'] },
        { sym: 'CD34',    alias: ['CD34'] },
        { sym: 'EPCAM',   alias: ['CD326', 'BER-EP4'] },
        { sym: 'ICAM1',   alias: ['CD54'] },
        { sym: 'VCAM1',   alias: ['CD106'] },
        { sym: 'PECAM1',  alias: ['CD31', 'PECAM-1'] },
        { sym: 'SELE',    alias: ['CD62E', 'E-SELECTIN', 'ESEL'] },
        { sym: 'SELP',    alias: ['CD62P', 'P-SELECTIN', 'PSEL'] },
        { sym: 'CDH1',    alias: ['ECAD', 'E-CADHERIN', 'ECADHERIN', 'CDH1'] },
        { sym: 'CDH2',    alias: ['NCAD', 'N-CADHERIN', 'NCADHERIN'] },
        { sym: 'CDH3',    alias: ['PCAD', 'P-CADHERIN'] },
        { sym: 'VIM',     alias: ['VIMENTIN'] },
        { sym: 'MUC1',    alias: ['EMA', 'MUC-1', 'MUC1'] },
        { sym: 'MSLN',    alias: ['MESOTHELIN'] },
        { sym: 'PROM1',   alias: ['CD133', 'ACD133'] },
        { sym: 'ALCAM',   alias: ['CD166'] },
        { sym: 'ITGB3',   alias: ['CD61'] },
        { sym: 'ITGA2',   alias: ['CD49B'] },
        { sym: 'ITGAM',   alias: ['CD11B', 'CD11b', 'CD11B'] },
        { sym: 'ITGAX',   alias: ['CD11C', 'CD11c'] },
        { sym: 'CD14',    alias: ['CD14'] },
        { sym: 'FCGR3A',  alias: ['CD16', 'CD16A', 'FCGR3A'] },
        { sym: 'NCAM1',   alias: ['CD56', 'NCAM'] },
        { sym: 'MS4A1',   alias: ['CD20', 'B1'] },
        { sym: 'CD79A',   alias: ['CD79A'] },
        { sym: 'PAX5',    alias: ['BSAP'] },
        { sym: 'MME',     alias: ['CD10', 'CENA', 'NEP'] },
        { sym: 'SDC1',    alias: ['CD138', 'SYNDECAN1'] },
        { sym: 'TNFRSF8', alias: ['CD30', 'Ki1'] },
        { sym: 'IL2RA',   alias: ['CD25'] },
        { sym: 'IL7R',    alias: ['CD127'] },
        { sym: 'CCR7',    alias: ['CCR7'] },
        { sym: 'CXCR5',   alias: ['CXCR5'] },
        { sym: 'FOXP3',   alias: ['FOXP3', 'SFOXP3'] },
        { sym: 'PTPRC',   alias: ['CD45', 'LCA', 'PTPRC'] },
        { sym: 'ITGAE',   alias: ['CD103'] },
        { sym: 'FCGR1A',  alias: ['CD64'] },
        { sym: 'FCN1',    alias: ['MNS', 'FCN1'] },
        { sym: 'TYROBP',  alias: ['DAP12', 'KARAP'] },
        { sym: 'CSF1R',   alias: ['CD115', 'MCSF-R', 'CSF1R'] },
        { sym: 'KIT',     alias: ['CD117', 'C-KIT', 'SCF-R'] },
        { sym: 'IL3RA',   alias: ['CD123'] },
        { sym: 'FUT4',    alias: ['CD15', 'SSEA-1'] },
        { sym: 'SIGLEC3', alias: ['CD33'] },
        { sym: 'KLRB1',   alias: ['CD161'] },
        { sym: 'CD38',    alias: ['CD38'] },
        { sym: 'CD36',    alias: ['CD36', 'SCARB3'] },
        { sym: 'CD52',    alias: ['CD52'] },
        { sym: 'CD99',    alias: ['CD99', 'MIC2'] },
        { sym: 'CD74',    alias: ['CD74', 'HLA-DRANTIGEN', 'INV'] },
        { sym: 'ABCB1',   alias: ['MDR1', 'P-GP'] },
        { sym: 'ALDH1A1', alias: ['ALDH1'] },
        { sym: 'CD151',   alias: ['CD151'] },

        /* ---------- 巨噬细胞 / 髓系 / 树突状细胞 ---------- */
        { sym: 'CD68',    alias: ['CD68'] },
        { sym: 'CD163',   alias: ['M163', 'CD163'] },
        { sym: 'MRC1',    alias: ['CD206', 'MRC1'] },
        { sym: 'MSR1',    alias: ['CD204'] },
        { sym: 'C1QA',    alias: ['C1QA'] },
        { sym: 'C1QB',    alias: ['C1QB'] },
        { sym: 'C1QC',    alias: ['C1QC'] },
        { sym: 'AIF1',    alias: ['IBA1'] },
        { sym: 'CSF1',    alias: ['MCSF', 'CSF1'] },
        { sym: 'LILRB1',  alias: ['ILT1', 'CD85B'] },
        { sym: 'CD1C',    alias: ['CD1C'] },

        /* ---------- 细胞周期 / 增殖 ---------- */
        { sym: 'MKI67',   alias: ['KI67', 'KI-67', 'MKI-67'] },
        { sym: 'PCNA',    alias: ['PCNA'] },
        { sym: 'TOP2A',   alias: ['TOP2A'] },
        { sym: 'AURKA',   alias: ['AURKA'] },
        { sym: 'AURKB',   alias: ['AURKB'] },
        { sym: 'CCNB1',   alias: ['CCNB1'] },
        { sym: 'CCND1',   alias: ['CCND1'] },
        { sym: 'CDK4',    alias: ['CDK4'] },
        { sym: 'CDK6',    alias: ['CDK6'] },
        { sym: 'CDKN2A',  alias: ['P16', 'P16INK4A', 'CDKN2A'] },
        { sym: 'E2F1',    alias: ['E2F1'] },
        { sym: 'RB1',     alias: ['RB1'] },
        { sym: 'TP53',    alias: ['P53', 'TP53'] },
        { sym: 'PTEN',    alias: ['PTEN'] },

        /* ---------- 干性 / 多能性 ---------- */
        { sym: 'SOX2',    alias: ['SOX2'] },
        { sym: 'NANOG',   alias: ['NANOG'] },
        { sym: 'KLF4',    alias: ['KLF4'] },
        { sym: 'MYC',     alias: ['CMYC', 'C-MYC', 'MYC'] },
        { sym: 'LIN28A',  alias: ['LIN28'] },
        { sym: 'SALL4',   alias: ['SALL4'] },
        { sym: 'TERT',    alias: ['TERT'] },
        { sym: 'TERC',    alias: ['TERC', 'TR'] },
        { sym: 'GATA3',   alias: ['GATA3'] },
        { sym: 'GATA1',   alias: ['GATA1'] },
        { sym: 'GATA2',   alias: ['GATA2'] },
        { sym: 'GATA4',   alias: ['GATA4'] },
        { sym: 'FOXA1',   alias: ['FOXA1', 'HNF3A'] },
        { sym: 'FOXA2',   alias: ['FOXA2', 'HNF3B'] },

        /* ---------- 常见癌基因 / 信号通路 ---------- */
        { sym: 'EGFR',    alias: ['EGFR', 'ERBB'] },
        { sym: 'ERBB2',   alias: ['HER2', 'HER-2', 'NEU', 'ERBB2'] },
        { sym: 'ERBB3',   alias: ['HER3', 'ERBB3'] },
        { sym: 'KRAS',    alias: ['KRAS', 'KRAS2'] },
        { sym: 'NRAS',    alias: ['NRAS'] },
        { sym: 'HRAS',    alias: ['HRAS', 'H-RAS'] },
        { sym: 'BRAF',    alias: ['BRAF'] },
        { sym: 'MET',     alias: ['HGFR', 'MET'] },
        { sym: 'ALK',     alias: ['ALK'] },
        { sym: 'ROS1',    alias: ['ROS1'] },
        { sym: 'RET',     alias: ['RET'] },
        { sym: 'PIK3CA',  alias: ['PIK3CA'] },
        { sym: 'AKT1',    alias: ['AKT1', 'AKT'] },
        { sym: 'MTOR',    alias: ['MTOR', 'FRAP1'] },
        { sym: 'NF1',     alias: ['NF1'] },
        { sym: 'APC',     alias: ['APC'] },
        { sym: 'SMAD4',   alias: ['SMAD4'] },
        { sym: 'CTNNB1',  alias: ['BETA-CATENIN', 'CATENIN-BETA', 'CTNNB1'] },
        { sym: 'JAK1',    alias: ['JAK1'] },
        { sym: 'JAK2',    alias: ['JAK2'] },
        { sym: 'STAT3',   alias: ['STAT3'] },
        { sym: 'NOTCH1',  alias: ['NOTCH1'] },
        { sym: 'HES1',    alias: ['HES1'] },
        { sym: 'GLI1',    alias: ['GLI1'] },
        { sym: 'PTCH1',   alias: ['PTCH1'] },
        { sym: 'WNT1',    alias: ['WNT1'] },
        { sym: 'MYCN',    alias: ['MYCN'] },
        { sym: 'NTRK1',   alias: ['NTRK1'] },
        { sym: 'NTRK2',   alias: ['NTRK2', 'TRKB'] },
        { sym: 'NTRK3',   alias: ['NTRK3', 'TRKC'] },
        { sym: 'FGFR1',   alias: ['FGFR1'] },
        { sym: 'FGFR2',   alias: ['FGFR2'] },
        { sym: 'FGFR3',   alias: ['FGFR3'] },
        { sym: 'IGF1R',   alias: ['IGF1R'] },
        { sym: 'SRC',     alias: ['SRC', 'C-SRC'] },
        { sym: 'YAP1',    alias: ['YAP1'] },
        { sym: 'HIF1A',   alias: ['HIF1A', 'HIF1-ALPHA', 'HIF1A'] },
        { sym: 'VEGFA',   alias: ['VEGFA', 'VEGF'] },
        { sym: 'ANGPT1',  alias: ['ANGPT1'] },
        { sym: 'SOX9',    alias: ['SOX9'] },
        { sym: 'SOX10',   alias: ['SOX10'] },

        /* ---------- 细胞因子 / 趋化因子 ---------- */
        { sym: 'IL6',     alias: ['IL-6', 'IL6'] },
        { sym: 'IL6R',    alias: ['IL-6R', 'IL6R', 'CD126'] },
        { sym: 'IL10',    alias: ['IL-10', 'IL10'] },
        { sym: 'TNF',     alias: ['TNF', 'TNF-ALPHA', 'TNFA'] },
        { sym: 'IFNG',    alias: ['IFN-GAMMA', 'IFNG'] },
        { sym: 'IL2',     alias: ['IL-2', 'IL2'] },
        { sym: 'IL1B',    alias: ['IL-1BETA', 'IL1B'] },
        { sym: 'IL17A',   alias: ['IL-17', 'IL17A'] },
        { sym: 'IL4',     alias: ['IL-4', 'IL4'] },
        { sym: 'IL13',    alias: ['IL-13', 'IL13'] },
        { sym: 'IL18',    alias: ['IL-18', 'IL18'] },
        { sym: 'CXCL9',   alias: ['CXCL9'] },
        { sym: 'CXCL10',  alias: ['IP10', 'IP-10', 'CXCL10'] },
        { sym: 'CXCL12',  alias: ['SDF1', 'CXCL12'] },
        { sym: 'CCL2',    alias: ['MCP1', 'CCL2'] },
        { sym: 'CCL5',    alias: ['RANTES', 'CCL5'] },
        { sym: 'CCL3',    alias: ['MIP1A', 'CCL3'] },
        { sym: 'TGFB1',   alias: ['TGF-BETA1', 'TGFB1'] },

        /* ---------- 上皮 / 肿瘤分型标记 ---------- */
        { sym: 'NKX2-1',  alias: ['TTF1', 'TTF-1', 'NKX2-1', 'TITF1'] },
        { sym: 'CDX2',    alias: ['CDX2'] },
        { sym: 'SATB2',   alias: ['SATB2'] },
        { sym: 'MSX1',    alias: ['MSX1'] },
        { sym: 'DLX5',    alias: ['DLX5'] },
        { sym: 'RUNX2',   alias: ['RUNX2', 'AML1'] },
        { sym: 'MLANA',   alias: ['MART1', 'MART-1', 'NY-ESO-1'] },
        { sym: 'PMEL',    alias: ['GP100'] },
        { sym: 'TYR',     alias: ['TYROSINASE'] },
        { sym: 'DCT',     alias: ['TRP2'] },
        { sym: 'ESR1',    alias: ['ER', 'ER-ALPHA', 'ESR1'] },
        { sym: 'PGR',     alias: ['PR', 'PR-A', 'PGR'] },
        { sym: 'KRT8',    alias: ['CK8', 'KRT8'] },
        { sym: 'KRT18',   alias: ['CK18', 'KRT18'] },
        { sym: 'KRT19',   alias: ['CK19', 'KRT19'] },
        { sym: 'KRT5',    alias: ['CK5', 'KRT5'] },
        { sym: 'KRT14',   alias: ['CK14', 'KRT14'] },
        { sym: 'KRT17',   alias: ['CK17', 'KRT17'] },

        /* ---------- 神经 / 其它组织标记 ---------- */
        { sym: 'GFAP',    alias: ['GFAP'] },
        { sym: 'S100B',   alias: ['S100B'] },
        { sym: 'MBP',     alias: ['MBP'] },
        { sym: 'SNAP25',  alias: ['SNAP25'] },
        { sym: 'SYT1',    alias: ['SYT1'] },
        { sym: 'RBFOX3',  alias: ['NEUN', 'RBFOX3'] },
        { sym: 'TUBB3',   alias: ['TUBB3', 'BETA-III-TUBULIN', 'TUBB3'] },
        { sym: 'MAP2',    alias: ['MAP2'] },
        { sym: 'NEFL',    alias: ['NEFL'] },
        { sym: 'NEFM',    alias: ['NEFM'] },
        { sym: 'ALB',     alias: ['ALB', 'ALBUMIN'] },
        { sym: 'APOE',    alias: ['APOE'] },
        { sym: 'B2M',     alias: ['B2M', 'HLA-B2M'] },
        { sym: 'HLA-A',   alias: ['HLA-A'] },
        { sym: 'HLA-B',   alias: ['HLA-B'] },
        { sym: 'HLA-C',   alias: ['HLA-C'] },
        { sym: 'HLA-DRA', alias: ['HLA-DR', 'HLA-DRA'] },
        { sym: 'HLA-DRB1',alias: ['HLA-DRB1', 'HLA-DR4'] },
        { sym: 'TAP1',    alias: ['TAP1'] },
        { sym: 'TAP2',    alias: ['TAP2'] },
        { sym: 'ACTB',    alias: ['ACTB', 'ACTIN-B'] },
        { sym: 'ACTG1',   alias: ['ACTG1'] },
        { sym: 'GAPDH',   alias: ['GAPDH', 'G3PDH'] },
        { sym: 'HPRT1',   alias: ['HPRT1', 'HPRT'] },
        { sym: 'RPLP0',   alias: ['RPLP0', 'RPLP0'] }
    ];

    /* ------------------------------------------------------------
     * 归一化 key：去大小写差异、去所有非字母数字字符
     *   PD-L1 / pdl 1 / PDL1  →  PDL1
     *   IL-6  / IL6           →  IL6
     *   HLA-DR / HLADR        →  HLADR
     * --------------------------------------------------------- */
    function _aliasKey(s) {
        return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]+/g, '');
    }

    /* ------------------------------------------------------------
     * 建索引：aliasKey → 该名字所属的组 { sym, names[] }
     *   · 组内按归一化 key 去重（'PDL1' 与 'PD-L1' 是同一个 key，只保留先写的）
     *   · 跨组同 key = 真冲突：保留先出现的组，并记入 conflicts
     * --------------------------------------------------------- */
    function _buildIndex(groups) {
        const index = new Map();      // aliasKey -> { sym, names[] }
        const owner = new Map();      // aliasKey -> group 序号
        const conflicts = [];         // [{ key, name, groups:[sym1, sym2] }]
        groups.forEach((g, gi) => {
            // 组内去重（按归一化 key）
            const members = [];
            const seen = new Set();
            const push = (m) => {
                if (!m) return;
                const k = _aliasKey(m);
                if (!k || seen.has(k)) return;
                seen.add(k);
                members.push(m);
            };
            push(g.sym);
            for (const a of (g.alias || [])) push(a);
            if (!members.length) return;
            const sym = g.sym || members[0];
            // 跨组冲突检测 + 归属
            for (const m of members) {
                const k = _aliasKey(m);
                if (owner.has(k)) {
                    const prevIdx = owner.get(k);
                    const pg = groups[prevIdx] || {};
                    const prevSym = pg.sym || (pg.alias && pg.alias[0]) || '';
                    let c = conflicts.find(x => x.key === k);
                    if (!c) { c = { key: k, name: m, groups: [] }; conflicts.push(c); }
                    if (prevSym && c.groups.indexOf(prevSym) < 0) c.groups.push(prevSym);
                    if (sym && c.groups.indexOf(sym) < 0) c.groups.push(sym);
                    continue;                      // 冲突：先出现的组优先
                }
                owner.set(k, gi);
            }
            // 建索引（已存在的 key 不覆盖 → 冲突时保留先出现的组）
            for (const m of members) {
                const k = _aliasKey(m);
                if (!index.has(k)) index.set(k, { sym: sym, names: members.slice() });
            }
        });
        return { index: index, conflicts: conflicts };
    }

    const built = _buildIndex(GROUPS);

    /* ------------------------------------------------------------
     * 对外接口
     * --------------------------------------------------------- */
    window.cpGeneAliases = {
        version: '2026-11-07',
        groups: GROUPS,
        /** aliasKey -> 同组所有成员（含官方符号） */
        index: built.index,
        /** 别名写错时会被检测到的冲突（同别名出现在多组） */
        conflicts: built.conflicts,
        /** 归一化 key（去杠/空格/大小写） */
        keyOf: _aliasKey,
        /**
         * 取某个名字的等价候选（同一组里的其它名字）。
         * 返回 [{ name, sym }]，sym = 该组的官方符号。
         */
        expand: function (name) {
            const k = _aliasKey(name);
            const grp = built.index.get(k);
            if (!grp) return [];
            return grp.names
                .filter(m => _aliasKey(m) !== k)
                .map(m => ({ name: m, sym: grp.sym }));
        },
        /** 组数（UI 展示用） */
        groupCount: GROUPS.length,
        /** 索引里的等价名总数 */
        aliasCount: built.index.size
    };
})();
