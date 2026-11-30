/* ============================================================================
 *  workflows.js —— CountPal 工具箱 · 工作流定义（手工维护）
 *  ----------------------------------------------------------------------------
 *  · 一条工作流 = 一串横向排列的节点：起点是输入，后面每个节点对应一个独立工具；
 *  · 节点图标、名称、页面地址、主题色都从工具注册表（js/interface/tools.js）取，
 *    这里只描述「顺序」和「这一步具体做什么」；
 *  · steps 里写的 tool id 必须能在注册表里找到，否则渲染时会退化成纯文字节点；
 *  · 工具页之间不会自动传数据，节点之间用「下载 CSV → 在下一工具上传」衔接。
 * ========================================================================== */
(function (root) {
    'use strict';

    var LIST = [
        {
            id: 'goi-heatmap',
            title: {
                zh: 'GOI 热图',
                en: 'GOI heatmap'
            },
            desc: {
                zh: '从原始计数矩阵出发：清洗 → 换算 → 改行名 → 按你的名单挑出 GOI → 画出 GOI 热图。',
                en: 'From a raw count matrix: clean it, convert it, rename the row names, keep the GOIs on your list, and draw their heatmap.'
            },
            result: {
                zh: '产出：热图 PNG + 绘图矩阵 CSV',
                en: 'Output: heatmap PNG + plotted matrix CSV'
            },
            steps: [
                {
                    type: 'input',
                    name: {
                        zh: '上传 raw counts',
                        en: 'Upload raw counts'
                    },
                    action: {
                        zh: 'CSV / TSV 计数矩阵',
                        en: 'CSV / TSV count matrix'
                    }
                },
                {
                    tool: 'tidypal',
                    action: {
                        zh: '清洗矩阵',
                        en: 'Clean the matrix'
                    }
                },
                {
                    tool: 'quantpal',
                    action: {
                        zh: 'raw counts → TPM',
                        en: 'raw counts → TPM'
                    }
                },
                {
                    tool: 'ensemblpal',
                    action: {
                        zh: '改名为 Gene Symbol',
                        en: 'Rename IDs to Gene Symbols'
                    }
                },
                {
                    tool: 'filterpal',
                    action: {
                        zh: '按你的名单选出 GOI',
                        en: 'Select GOIs from your list'
                    }
                },
                {
                    tool: 'heatpal',
                    action: {
                        zh: '画出 GOI 热图',
                        en: 'Draw the GOI heatmap'
                    }
                }
            ]
        },
        {
            id: 'deg-screen',
            title: {
                zh: 'DEG 筛选',
                en: 'DEG screening'
            },
            desc: {
                zh: '从原始计数矩阵出发：清洗 → 换算 → 改行名 → 选出要做 DEG 的 samples → 用 Jackknife 重采样挑出差异基因。',
                en: 'From a raw count matrix: clean it, convert it, rename the row names, choose the samples to run the DEG screen on, then let the jackknife resampling pick out the differentially expressed genes.'
            },
            result: {
                zh: '产出：DEG 名单 + DEG 表达矩阵 CSV',
                en: 'Output: DEG list + DEG expression matrix CSV'
            },
            steps: [
                {
                    type: 'input',
                    name: {
                        zh: '上传 raw counts',
                        en: 'Upload raw counts'
                    },
                    action: {
                        zh: 'CSV / TSV 计数矩阵',
                        en: 'CSV / TSV count matrix'
                    }
                },
                {
                    tool: 'tidypal',
                    action: {
                        zh: '数据清洗',
                        en: 'Clean the matrix'
                    }
                },
                {
                    tool: 'quantpal',
                    action: {
                        zh: 'raw counts → TPM',
                        en: 'raw counts → TPM'
                    }
                },
                {
                    tool: 'ensemblpal',
                    action: {
                        zh: 'Gene ID 改为 Gene Symbol',
                        en: 'Rename IDs to Gene Symbols'
                    }
                },
                {
                    tool: 'filterpal',
                    action: {
                        zh: '选择你要做 DEG 的样本',
                        en: 'Choose the samples for DEG'
                    }
                },
                {
                    tool: 'degpal',
                    action: {
                        zh: '选出差异基因 DEG',
                        en: 'Select the DEGs'
                    }
                }
            ]
        },
        {
            id: 'deg-cluster',
            title: {
                zh: 'DEG 聚类',
                en: 'DEG clustering'
            },
            desc: {
                zh: '从 DEGPal 导出的 DEG 表达矩阵出发：对基因行与样本列分别做层次聚类，按 k 切分树状图，导出对齐热图与聚类成员。',
                en: 'Start from the DEG expression matrix exported by DEGPal: cluster the gene rows and the sample columns, cut each dendrogram by k, and export the aligned heatmap plus the cluster membership.'
            },
            result: {
                zh: '产出：聚类热图 PNG + 聚类后矩阵 CSV + 聚类成员 CSV',
                en: 'Output: clustered heatmap PNG + clustered matrix CSV + cluster membership CSV'
            },
            steps: [
                {
                    type: 'input',
                    name: {
                        zh: '上传 DEG matrix',
                        en: 'Upload DEG matrix'
                    },
                    action: {
                        zh: 'DEGPal 导出的 DEG 表达矩阵',
                        en: 'DEG expression matrix from DEGPal'
                    }
                },
                {
                    tool: 'clusterpal',
                    action: {
                        zh: '行列聚类、切树并导出',
                        en: 'Cluster rows/columns, cut the tree and export'
                    }
                }
            ]
        }
    ];

    /* 取当前语言下的文本（与注册表同一口径） */
    function text(obj) {
        if (!obj) return '';
        if (typeof obj === 'string') return obj;
        if (root.CP_TOOLS && typeof root.CP_TOOLS.text === 'function') return root.CP_TOOLS.text(obj);
        var lang = (root.CP_I18N && root.CP_I18N.getLang()) || 'zh';
        return obj[lang] || obj.zh || '';
    }

    root.CP_WORKFLOWS = {
        list: LIST,
        count: LIST.length,
        text: text
    };
})(window);
