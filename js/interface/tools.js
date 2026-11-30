/* ============================================================================
 *  tools.js —— CountPal 工具箱 · 工具注册表（手工维护）
 *  ----------------------------------------------------------------------------
 *  · 这里是工具清单的唯一来源，hub 与各工具页都读它；
 *  · 新增工具时：建好 app_<工具 id>/index.html、app_<工具 id>/js/、app_<工具 id>/css/、
 *    app_<工具 id>/assets/icons/，然后在下面 list 里加一条即可；
 *  · 每个工具的页面与脚本都独立维护，不再由任何脚本生成。
 *  · 主题色：每条目的 accent / accentSoft 取自该工具的 logo 主色
 *    （app_<id>/assets/icons/<id>.svg 的底色），改主题色改这里，
 *    由 js/interface/tool-theme.js 注入 body 的 --cp-accent / --cp-accent-soft。
 * ========================================================================== */
(function (root) {
    'use strict';

    var REG = {
        hub: {
            brand: 'CountPal',
            brandSub: {
                zh: 'bulk RNA-seq 计数矩阵工具箱',
                en: 'bulk RNA-seq count-matrix toolbox'
            },
            title: {
                zh: 'CountPal 工具箱 — bulk RNA-seq 计数矩阵一站式处理',
                en: 'CountPal Toolbox — a one-stop shop for bulk RNA-seq count matrices'
            },
            heroTitle: {
                zh: '一组各司其职的小工具，用来处理 Bulk RNA-seq 数据',
                en: 'Hand your count matrix to a team of small, focused tools'
            },
            heroDesc: {
                zh: 'CountPal 是一套面向 bulk RNA-seq 计数矩阵（row × sample）的纯前端（HTML+JavaScript）工具箱。他无需依赖任何的服务器端代码，无需安装 R 或者 Python。上传、处理、导出，无需 Coding。',
                en: 'CountPal is a pure front-end toolbox for bulk RNA-seq matrices (row × sample) made with HTML and Javascript. It does not require any server-side code, and does not require R or Python to be installed. Upload, process, export, and voilà.'
            },
            /* 左栏导航项文案（不放在词典里，避免每次改界面都要动词典文件） */
            nav: {
                visualization: {
                    zh: '可视化',
                    en: 'Visualization'
                }
            },
            /* 非 home / workflow 视图的标题与说明 */
            views: {
                visualization: {
                    title: {
                        zh: '可视化绘图',
                        en: 'Visualization'
                    },
                    desc: {
                        zh: '把处理好的矩阵画成图：热图与韦恩图各是一页独立工具，点开即可使用。',
                        en: 'Turn a processed matrix into a figure: the heatmap and the Venn diagram each live on their own standalone page — just open the one you need.'
                    }
                }
            }
        },
        list: [
            {
                id: 'tidypal',
                name: 'TidyPal',
                tab: 'import',
                accent: '#2563eb',
                accentSoft: '#dbeafe',
                icon: 'app_tidypal/assets/icons/tidypal.svg',
                page: 'app_tidypal/index.html',
                title: {
                    zh: '数据预处理',
                    en: 'Data preprocessing'
                },
                tagline: {
                    zh: '打开 · 清洗 · 校正原始计数矩阵',
                    en: 'Open, clean and tidy the raw count matrix'
                },
                desc: {
                    zh: '在类 Excel 编辑器中整理 CSV / TSV 矩阵：直接修改单元格、增删行列、批量清除空行与重复行名、修剪空格，并在表内已有 Gene ID 和 Gene Symbol 列时选择行名来源或批量重命名样本。',
                    en: 'Prepare CSV / TSV matrices in a spreadsheet-like editor: edit cells, insert or delete rows and columns, remove empty rows and duplicate row names, trim whitespace, choose row names from existing Gene ID or Gene Symbol columns, and rename samples in bulk.'
                },
                outputs: [
                    { zh: '整理后的矩阵 · CSV', en: 'Tidied matrix · CSV' }
                ]
            },
            {
                id: 'quantpal',
                name: 'QuantPal',
                tab: 'process',
                accent: '#7c3aed',
                accentSoft: '#ede9fe',
                icon: 'app_quantpal/assets/icons/quantpal.svg',
                page: 'app_quantpal/index.html',
                title: {
                    zh: '数值转换',
                    en: 'Numeric conversion'
                },
                tagline: {
                    zh: '表达单位换算与低表达过滤',
                    en: 'Expression-unit conversion & low-expression filtering'
                },
                desc: {
                    zh: '自动识别或手动指定输入类型，在数学上可换算的方向转换 raw counts / CPM / TPM / FPKM，不可逆的方向不会开放。TPM / FPKM 所需的基因长度可读取表内长度列，或按人 / 小鼠 Ensembl ID 查询内置长度表；也可按当前单位隐藏低表达行。',
                    en: 'Detect or specify the input unit and convert raw counts / CPM / TPM / FPKM only where the conversion is mathematically supported; irreversible targets stay unavailable. TPM / FPKM can use a length column or the built-in human / mouse Ensembl length maps, with optional low-expression filtering in the current unit.'
                },
                outputs: [
                    { zh: '转换后的表达矩阵 · CSV', en: 'Converted expression matrix · CSV' }
                ]
            },
            {
                id: 'degpal',
                name: 'DEGPal',
                tab: 'process',
                accent: '#e11d48',
                accentSoft: '#ffe4e6',
                icon: 'app_degpal/assets/icons/degpal.svg',
                page: 'app_degpal/index.html',
                title: {
                    zh: '差异基因筛选',
                    en: 'Differential gene screening'
                },
                tagline: {
                    zh: 'one-vs-rest jackknife 筛选样本特异表达',
                    en: 'One-vs-rest jackknife for sample-specific expression'
                },
                desc: {
                    zh: '在 TPM 矩阵中逐一比较每个样本与其余样本的表达中位数，再通过剔除背景样本的 one-vs-rest jackknife 检验 log2FC 是否稳定达标。可设置支持率、倍数变化、方向与 pseudo count，并先过滤低表达基因；结果按样本数、最大变化和支持率展示。',
                    en: 'Compare each sample in a TPM matrix with the median of the other samples, then use one-vs-rest jackknife rounds to test whether its log2 fold change remains above threshold. Tune support, fold change, direction and pseudo count, optionally filter low-expression genes, and inspect sample hits, maximum change and support in the results.'
                },
                outputs: [
                    { zh: 'DEG 基因名单 · TXT', en: 'DEG gene list · TXT' },
                    { zh: 'DEG 表达矩阵 · CSV', en: 'DEG expression matrix · CSV' }
                ]
            },
            {
                id: 'ensemblpal',
                name: 'EnsemblPal',
                tab: 'import',
                accent: '#0891b2',
                accentSoft: '#cffafe',
                icon: 'app_ensemblpal/assets/icons/ensemblpal.svg',
                page: 'app_ensemblpal/index.html',
                title: {
                    zh: '基因标识转换',
                    en: 'Gene identifier remapping'
                },
                tagline: {
                    zh: 'Ensembl Gene ID → Gene Symbol',
                    en: 'Ensembl Gene ID → Gene Symbol'
                },
                desc: {
                    zh: '把第 1 列的 ENSG / ENSMUSG 映射为 Gene Symbol，自动识别或使用指定的人 / 小鼠物种。可选择替换行名或新增符号列，并按顺序启用随站点内置的 biomaRt 与 org.*.eg.db 映射表，逐轮补齐未匹配项；所有转换在本地完成。',
                    en: 'Map ENSG / ENSMUSG identifiers in column 1 to Gene Symbols with automatic or explicit human / mouse selection. Replace row names or add a symbol column, then fill unmatched entries in order using the bundled biomaRt and org.*.eg.db mapping tables; all conversion runs locally.'
                },
                outputs: [
                    { zh: '带 Gene Symbol 的矩阵 · CSV', en: 'Matrix with Gene Symbols · CSV' }
                ]
            },
            {
                id: 'filterpal',
                name: 'FilterPal',
                tab: 'analysis',
                accent: '#0f9d76',
                accentSoft: '#d1fae5',
                icon: 'app_filterpal/assets/icons/filterpal.svg',
                page: 'app_filterpal/index.html',
                title: {
                    zh: '基因与样本筛选',
                    en: 'Gene & sample filtering'
                },
                tagline: {
                    zh: '只留下你要的基因与样本',
                    en: 'Keep only the genes and samples you need'
                },
                desc: {
                    zh: '从表达矩阵中精确保留所需基因与样本：粘贴 GOI 名单或直接勾选行，用别名和规范化名称提高匹配率；样本既可粘贴名单也可点选，并支持反选、搜索、缺失项查看与结果预览。',
                    en: 'Keep exactly the genes and samples you need from an expression matrix: paste a GOI list or select rows, with aliases and normalized names to improve matching. Paste or click samples, invert selections, search entries, inspect missing identifiers and preview the filtered result.'
                },
                outputs: [
                    { zh: '筛选后的表达矩阵 · CSV', en: 'Filtered expression matrix · CSV' }
                ]
            },
            {
                id: 'heatpal',
                name: 'HeatPal',
                tab: 'plot',
                category: 'visualization',
                accent: '#e0621f',
                accentSoft: '#ffedd5',
                icon: 'app_heatpal/assets/icons/heatpal.svg',
                page: 'app_heatpal/index.html',
                title: {
                    zh: '热图绘制',
                    en: 'Heatmap drawing'
                },
                tagline: {
                    zh: '出版级的表达热图，一键导出',
                    en: 'Publication-grade heatmaps, exported in one click'
                },
                desc: {
                    zh: '为热图设置 log 转换、行 Z-score 或 0–1 归一化，并可按表达总量排序或聚类行列。提供内置与自定义渐变、独立单元格尺寸、标签和树状图布局、色阶位置及指定基因标注，支持缩放浏览和按 DPI 导出。',
                    en: 'Build heatmaps with log transformation, row Z-score or 0–1 normalization, expression-total sorting and row / column clustering. Tune built-in or custom gradients, cell dimensions, labels, dendrograms, legends and selected-gene annotations, then zoom into the figure and export at a chosen DPI.'
                },
                outputs: [
                    { zh: '热图 · PNG', en: 'Heatmap · PNG' },
                    { zh: '绘图矩阵 · CSV', en: 'Plotted matrix · CSV' }
                ]
            },
            {
                id: 'clusterpal',
                name: 'ClusterPal',
                tab: 'plot',
                accent: '#0f766e',
                accentSoft: '#ccfbf1',
                icon: 'app_clusterpal/assets/icons/clusterpal.svg',
                page: 'app_clusterpal/index.html',
                title: {
                    zh: '层次聚类',
                    en: 'Hierarchical clustering'
                },
                tagline: {
                    zh: '行列聚类、切树与结果导出',
                    en: 'Row/column clustering, tree cutting and export'
                },
                desc: {
                    zh: '对数值矩阵的行列分别进行层次聚类，可先做 log 转换与行 / 列标准化，并选择 Pearson、欧氏、曼哈顿或余弦距离及 average / complete / single linkage。按 k 切分树状图、调整行列归一化和渐变样式，同时查看聚类成员。',
                    en: 'Cluster rows and columns of a numeric matrix independently, with optional log transformation and row / column scaling, four distance metrics and average / complete / single linkage. Cut each dendrogram by k, adjust normalization and gradients, and inspect cluster membership alongside the heatmap.'
                },
                outputs: [
                    { zh: '聚类热图 · PNG', en: 'Clustered heatmap · PNG' },
                    { zh: '排序后的矩阵 · CSV', en: 'Ordered matrix · CSV' },
                    { zh: '聚类成员表 · CSV', en: 'Cluster membership · CSV' }
                ]
            },
            {
                id: 'vennpal',
                name: 'VennPal',
                tab: 'plot',
                category: 'visualization',
                accent: '#6366f1',
                accentSoft: '#e0e7ff',
                icon: 'app_vennpal/assets/icons/vennpal.svg',
                page: 'app_vennpal/index.html',
                title: {
                    zh: '韦恩图绘制',
                    en: 'Venn diagram drawing'
                },
                tagline: {
                    zh: '按数字定面积，或逐元素优雅包裹',
                    en: 'Areas from counts, or outlines wrapping every element'
                },
                desc: {
                    zh: '无需上传文件，直接在左侧填写集合：数字模式让每个区域的面积与计数成正比，可再指定交集数字让图形精确靠拢；元素模式逐行列出成员，同名成员自动落在交集里，轮廓用光滑凸曲线优雅包住它们。结果导出为 SVG。',
                    en: 'No file needed: fill the sets in the sidebar. In counts mode every region is scaled to your numbers, and optional overlap counts pull the shapes closer; in elements mode the members are listed line by line, shared names fall into their overlap, and a smooth convex outline wraps them all. Export as SVG.'
                },
                outputs: [
                    { zh: '韦恩图 · SVG', en: 'Venn diagram · SVG' }
                ]
            }
        ]
    };

    /* 取当前语言下的文本（{zh:..., en:...} → 字符串） */
    function text(obj) {
        if (!obj) return '';
        if (typeof obj === 'string') return obj;
        var lang = (root.CP_I18N && root.CP_I18N.getLang()) || 'zh';
        return obj[lang] || obj.zh || '';
    }

    REG.text = text;
    REG.lang = function () {
        return (root.CP_I18N && root.CP_I18N.getLang()) || 'zh';
    };
    REG.get = function (id) {
        for (var i = 0; i < REG.list.length; i++) {
            if (REG.list[i].id === id) return REG.list[i];
        }
        return null;
    };
    /* 工具页面地址（相对站点根目录） */
    REG.page = function (tool) {
        if (!tool) return '';
        return tool.page || ('app_' + tool.id + '/index.html');
    };

    root.CP_TOOLS = REG;
})(window);
