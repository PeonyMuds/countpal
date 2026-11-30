/* ============================================================================
 *  countpal-help-i18n.js   ·   独立 help.html 国际化
 *  ----------------------------------------------------------------------------
 *  与 countpal-i18n.js 完全独立（不引用 / 不依赖 / 不污染）。
 *  - 独立字典 (平铺 {zh→en} 文本映射)
 *  - 独立 lang 状态 (localStorage: countpal.help.lang)
 *  - 独立切换器（页面右上角 .help-lang-switcher）
 *  - 优先按 `data-i18n="key"` 精准匹配；缺失时回退 text node 全文匹配
 *  - 忽略 i18n-skip 子树（用于 SVG / code / 示意）
 *
 *  加载方式（help.html 头部）：
 *    <script src="js/countpal-help-i18n.js"></script>
 * ========================================================================== */
(function () {
    'use strict';
    if (window.CP_HELP_I18N) return;

    /* ---------- 字典：flat map，key = 中文原文，value = 英文译文 ----------
     * text node 完全匹配 / data-i18n 完全匹配。
     * --------------------------------------------------------------------- */
    var DICT = {
        /* === 页面 chrome === */
        '使用说明': 'Documentation',
        '版本': 'Version',
        '版本来源：index.html 的 <meta name="application-version"> 与 <meta name="build-date">': 'Version source: <meta name="application-version"> and <meta name="build-date"> of index.html',
        '搜索文档…': 'Search docs…',
        '没有匹配结果': 'No results',
        '← 返回主页面': '← Back to main page',
        '← 返回': '← Back',
        '© 2026 WEI Shengnan': '© 2026 WEI Shengnan',
        'CountPal 使用说明 · 在线文档': 'CountPal User Guide · Online Docs',

        /* === standalone 顶栏预览（「四个 Tab 分工」区，与主应用字典 app.brandSub.tabN 保持一致） === */
        'bulk RNA-seq 计数矩阵查看器 · ① 数据导入与预处理': 'bulk RNA-seq count matrix viewer · ① Data Import & Preprocessing',
        'bulk RNA-seq 计数矩阵查看器 · ② 数据处理': 'bulk RNA-seq count matrix viewer · ② Data Processing',
        'bulk RNA-seq 计数矩阵查看器 · ③ 分析': 'bulk RNA-seq count matrix viewer · ③ Analysis',
        'bulk RNA-seq 计数矩阵查看器 · ④ 绘图 canvas': 'bulk RNA-seq count matrix viewer · ④ Plot canvas',
        '未载入': 'Unloaded',
        '◀ 完整版': '◀ Full version',
        '返回 4-Tab 完整版（同 Tab）': 'Back to the 4-Tab full version (same Tab)',

        /* === TOC 标题 === */
        '开始使用': 'Getting Started',
        '基础功能': 'Basics',
        '数据处理': 'Data Processing',
        '分析与绘图': 'Analysis & Plotting',
        '其他': 'Misc',
        '独立页': 'Standalone',

        /* === TOC 列表项 === */
        '简介': 'Overview',
        '5 分钟快速上手': '5-Minute Quickstart',
        '四个 Tab 分工': 'What each Tab does',
        '数据加载': 'Loading data',
        '表格操作': 'Table operations',
        'Excel 式编辑器': 'Spreadsheet editor',
        '样本列名替换': 'Renaming samples',
        'Ensembl → Gene Symbol': 'Ensembl → Gene Symbol',
        'CPM / TPM / FPKM 换算': 'CPM / TPM / FPKM',
        '隐藏低表达行': 'Hiding low-expression rows',
        '基因长度列': 'Gene length column',
        'GOI / 样本筛选': 'GOI / Sample filtering',
        '热图绘制': 'Heatmap drawing',
        '常见问题': 'FAQ',
        '附录 A · 独立页（standalone）': 'Appendix A · Standalone pages',

        /* === hero / section 1 === */
        '使用说明 · Documentation': 'User Guide · Documentation',
        'CountPal 使用说明': 'CountPal User Guide',
        '纯前端的 bulk RNA-seq row count 矩阵查看器。打开 CSV 即可排序、过滤、CPM/TPM/FPKM 换算、画热图——所有处理在浏览器内完成，数据不上传服务器。':
            'A fully client-side bulk RNA-seq row-count matrix viewer. Open a CSV to sort, filter, normalize (CPM/TPM/FPKM) and plot heatmaps — all in the browser, no server upload.',
        '这是什么？': 'What is this?',
        'CountPal 是一个完全运行在浏览器中的 RNA-seq 计数矩阵查看器，可以完成：':
            'CountPal is a fully browser-based RNA-seq count-matrix viewer. You can:',
        'CSV → CountPal（4 个 Tab）→ 可发表热图': 'CSV → CountPal (4 Tabs) → publication-ready heatmap',
        '打开任意 CSV / TSV 计数表（如 featureCounts 输出）': 'Open any CSV / TSV count table (e.g. featureCounts output)',
        '按需排序、过滤、计算列总和': 'Sort, filter, and compute per-column sums as you wish',
        '替换样本列名为易读名字、把 Ensembl ID 转为 Gene Symbol': 'Rename sample columns and convert Ensembl IDs to Gene Symbols',
        '按 CPM / TPM / FPKM 换算': 'Normalize to CPM / TPM / FPKM',
        '最终一键画出可发表级别的热图': 'One-click publication-quality heatmap',
        '隐私保护：所有数据处理都在你的浏览器内进行，CSV 文件和任何中间结果都不会上传到任何服务器。':
            'Privacy: all data processing happens inside your browser. The CSV file and any intermediate results are never uploaded to any server.',

        /* === section 2 · 快速上手 === */
        '5 分钟快速上手': '5-Minute Quickstart',
        '跟着下面 4 步走，从打开文件到画热图不超过 5 分钟。':
            'Follow these 4 steps — from opening a file to drawing a heatmap in under 5 minutes.',
        '加载 CSV': 'Load CSV',
        '点【打开文件…】选 CSV，或直接把文件拖进窗口。': 'Click [Open file…] to pick a CSV, or just drag the file into the window.',
        '检查列名': 'Inspect column names',
        '换算 + 过滤': 'Normalize + filter',
        '画热图': 'Draw heatmap',
        '切到 Tab 4 调好参数，点【下载 PNG】导出。': 'Switch to Tab 4, tune parameters, click [Download PNG] to export.',
        '第一次用？打开 Tab 1 后点 URL 加载 按钮，输入 sample/countpal.csv（项目自带的示例数据），即可看到完整功能演示。':
            'First time? After opening Tab 1, click the URL-load button and type sample/countpal.csv (sample data shipped with the project) for a full demo.',

        /* === section 3 · 4 Tab === */
        '四个 Tab 分工': 'What each Tab does',
        'CountPal 主界面由 4 个 Tab 组成，按"数据流向"从左到右排列。':
            'CountPal has 4 Tabs in the main view, ordered left-to-right following the data flow.',
        '数据导入与预处理': 'Import & pre-process',
        '选择本地 CSV / 填写 URL；用 Excel 式编辑器对原始表格做清洗。':
            'Pick a local CSV / enter a URL; use the spreadsheet editor to clean the raw table.',
        '数据处理': 'Data processing',
        '替换样本列名、Ensembl → Symbol、CPM/TPM/FPKM 换算、隐藏低表达行、识别基因长度列。':
            'Rename samples, Ensembl → Symbol, CPM/TPM/FPKM normalization, hide low-expression rows, detect gene-length columns.',
        '分析': 'Analysis',
        '按 GOI（感兴趣基因列表）和样本对表格做筛选，驱动 Tab 4 的热图。':
            'Filter the table by GOI (genes of interest) and samples to drive the Tab 4 heatmap.',
        '绘图 canvas': 'Plot canvas',
        '在当前筛选结果上绘制热图，支持 log 变换、行/列归一化与聚类。':
            'Draw a heatmap on the current filtered subset, with log transform, row/column normalization, and clustering.',

        /* === section 4 · 数据加载 === */
        '数据加载': 'Loading data',
        '自动识别的列': 'Auto-detected columns',
        '打开 CSV 后，CountPal 会自动识别 行名列（含 Geneid / gene_id / Ensembl / Symbol / 基因 等关键词），把它挪到 第 1 列。':
            'When you open a CSV, CountPal auto-detects the row-name column (containing keywords like Geneid, gene_id, Ensembl, Symbol, 基因) and moves it to column 1.',
        '若同时存在 Symbol，优先用 Symbol 并 删除冗余的 Gene id 列':
            'If a Symbol column is also present, Symbol is preferred and the redundant Gene-id column is dropped.',
        '若 Symbol 重名（两个基因共用一个名字），在行名后附上 Ensembl ID 区分：BRCA1 (ENSG…) / TP53 (ENSG…)':
            'If two genes share the same Symbol, the Ensembl ID is appended to disambiguate: BRCA1 (ENSG…) / TP53 (ENSG…)',
        '行名列按 文本 排序 / 过滤；其余列按 数值 排序':
            'The row-name column is sorted/filtered as text; all other columns as numbers.',
        '支持任意列命名：不依赖固定的列名规则，无论 header 是 Geneid、gene_id、Name、gene_name 都能识别。':
            'Any column naming works: no fixed naming rules — Geneid, gene_id, Name, gene_name are all recognized.',

        /* === section 5 · 表格操作 === */
        '表格操作': 'Table operations',
        '主表格工具栏': 'Main table toolbar',
        '搜索框：按第 1 列（行名）过滤，可勾选"区分大小写"':
            'Search box: filters by column 1 (row name); tick "case-sensitive" to enforce',
        '列总和：勾选后表尾显示每个数值列的全量求和，用于核对每列/每样本总计数（识别出的基因长度列不参与）':
            'Column sums: tick to display a footer row with the full sum of each numeric column (gene-length columns are excluded)',
        '行名同名区分：自动在重复 Symbol 后追加 Ensembl ID':
            'Disambiguate duplicate row names: Ensembl ID is automatically appended after duplicate Symbols',
        '搜索列名的特殊行为': 'Search behavior for column names',
        '用【替换列名（样本名）】改名后，搜索按 新列名 匹配，但用 旧列名 搜索同样能命中该列——并在该列表头下方以小字注明"原名 … 匹配"。':
            'After renaming via [Rename columns (sample names)], search uses the new name, but searching the old name still matches — the column header shows a small note "original name … matched".',
        '搜旧名仍能命中改名后的列': 'Searching the old name still matches the renamed column',

        /* === section 6 · 表格编辑器 === */
        '表格编辑器（Tab 1 右侧主视图）': 'Spreadsheet editor (Tab 1, right main view)',
        'Excel 式编辑器': 'Spreadsheet editor',
        'Excel 式表格编辑器（Tab 1 右侧主视图）': 'Spreadsheet editor (Tab 1, right main view)',
        '载入 CSV 后，Tab 1 右侧主视图会自动出现表格编辑器，可逐格编辑、删行列、批量清洗——键盘鼠标习惯与 Excel 完全一致。左侧 「清洗与编辑」 卡片会显示当前数据规模（行 × 列）。':
            'After loading a CSV, the right main view of Tab 1 automatically shows the spreadsheet editor — edit cells, delete rows/columns, batch-clean — keyboard/mouse behaves exactly like Excel. The "Clean & Edit" card on the left shows the current data size (rows × columns).',
        '选区 & 导航': 'Selection & navigation',
        '单击选格、拖拽框选、Shift+点击扩展；点行号 / 列标选整行整列；左上角方块全选（Ctrl+A）':
            'Click to select, drag to box-select, Shift+click to extend; click row/column header to select whole row/column; corner square selects all (Ctrl+A)',
        '方向键移动（Shift 扩展、Ctrl 到首/末）、Enter↓、Tab→、Home/End、PageUp/PageDown':
            'Arrow keys move (Shift extends, Ctrl jumps to first/last), Enter↓, Tab→, Home/End, PageUp/PageDown',
        '双击或 F2 在原地编辑；fx 编辑栏可改内容（选中多格时批量写入）':
            'Double-click or F2 to edit in place; the fx bar edits the content (writes to all selected cells at once)',
        '批量清洗（顶部菜单栏）': 'Batch cleaning (top menu bar)',
        '删空行：去掉整行为空的行': 'Drop empty rows: remove rows that are entirely empty',
        '去重：按行名（Geneid 列）去重，保留首次出现': 'Dedupe: dedupe by row name (Geneid column), keep first occurrence',
        '去空格：把所有单元格首尾空格去掉': 'Trim spaces: strip leading/trailing whitespace from all cells',
        '找异常行：定位单元格数与表头列数不匹配的行（即疑似 CSV 解析失败）': 'Find suspect rows: rows whose cell count does not match the header (suspected CSV parse failure)',
        '底部状态栏': 'Status bar',
        '右侧显示 ● 已修改 / ○ 未修改；点【还原】整体放弃所有修改，回到刚载入的状态':
            'Right side shows ● Modified / ○ Unmodified; click [Revert] to discard all edits and return to the initial state',
        '搜索（Ctrl+F）': 'Search (Ctrl+F)',
        '按 Ctrl+F 打开浮窗搜索；可勾选"区分大小写"；上一个 / 下一个 跨可见单元格跳转':
            'Press Ctrl+F to open the floating search; tick "case-sensitive" to enforce; prev/next jumps across visible cells',
        '未应用前编辑只在 Excel 式编辑器内生效；点【应用】写回主表后，排序 / 过滤 / 换算 / 列总和立即重算':
            'Edits only affect the spreadsheet editor until applied; click [Apply] to write back to the main table, after which sort / filter / normalize / column sums recompute immediately',
        '编辑器：选中单元格高亮、可双击 / F2 编辑、拖选区右下角填充柄':
            'Editor: active cell highlighted, double-click / F2 to edit, drag bottom-right handle of selection to fill',

        /* === section 7 · 样本列名替换 === */
        '样本列名替换': 'Renaming sample columns',
        '在 Tab 2 「替换列名（样本名）」 卡片中点 【替换列名（样本名）…】，打开替换弹窗。弹窗顶部有 两种方式 可任选其一，结果都汇总到右列新名再统一【应用替换】：':
            'In the "Rename columns (sample names)" card on Tab 2, click [Rename columns (sample names) …] to open the rename dialog. Two methods are available at the top — pick one; results are gathered in the right column and committed with [Apply]:',
        '方式一 · 手动替换（最常用）': 'Method 1 · Manual rename (most common)',
        '筛选框：只显示列名包含指定词的行（不影响已填写内容）。':
            'Filter: only show rows whose column name contains the typed word (does not clear what you have filled in).',
        '分页：列数多时按 100 / 200 / 1000 列 / 页切换；底部显示「第 N / M 页 · K 列」。':
            'Pagination: switch to 100 / 200 / 1000 columns per page; footer shows "page N / M · K columns".',
        'CSV 导入导出：把当前已填写的新列名导出为 CSV（左=原名, 右=新名）；也可从 CSV 导入（左=原名, 右=新名）。':
            'CSV import/export: export the currently filled new names as CSV (left=original, right=new); also import from CSV (left=original, right=new).',
        '方式二 · 按分隔符切分（批量规则改）': 'Method 2 · Split by delimiter (batch rule)',
        '分隔符：可填 _、-、. 等；右侧下拉提供常见推荐符号（点 / 下划线 / 空格 / 制表符 / 竖线）。':
            'Delimiter: type any of _, -, ., etc.; the dropdown on the right offers common suggestions (dot / underscore / space / tab / pipe).',
        '保留第 N 段：从 1 开始计数；切分后段数不足的列保持原名。':
            'Keep segment N: 1-based; columns with too few segments are left unchanged.',
        '点【填到右列 →】把按分隔符提取的结果写入右列；可切回方式一继续手动修改。':
            'Click [Fill right column →] to write the extracted segments into the right column; switch back to Method 1 to fine-tune.',
        '左列当前、右列填新；新列留空 = 保持原名': 'Left column = current; right column = new name; empty right column = keep original',
        '提示：应用替换后表头显示新列名，搜索按新列名匹配；用旧列名 搜索也能命中该列，并在该列表头下方以小字注明"原名 … 匹配"。替换以原始列名为键记忆，重新加载数据后仍会自动重放；点【清除全部替换】恢复原始列名。':
            'Tip: after applying, the header shows the new name and search uses the new name; searching the old name still matches — the header shows a small "original … matched" note. Renames are keyed on the original column name, so they auto-replay when you reload the same data; click [Clear all renames] to restore the original column names.',

        /* === note.info in section 7 (HTML line 490, no spaces around <b>) === */
        '提示：应用替换后表头显示新列名，搜索按新列名匹配；用旧列名搜索也能命中该列，并在该列表头下方以小字注明"原名 … 匹配"。替换以原始列名为键记忆，重新加载数据后仍会自动重放；点【清除全部替换】恢复原始列名。':
            'Tip: after applying, the header shows the new name and search uses the new name; searching the old name still matches — the header shows a small "original … matched" note. Renames are keyed on the original column name, so they auto-replay when you reload the same data; click [Clear all renames] to restore the original column names.',

        /* === section 8 · Ensembl === */
        'Ensembl → Gene Symbol': 'Ensembl → Gene Symbol',
        '仅当 第 1 列行名绝大多数是 Ensembl Gene ID（人 ENSG… / 小鼠 ENSMUSG…）时，Tab 2 才会出现该模块。':
            'This module only appears on Tab 2 when the vast majority of column-1 row names are Ensembl Gene IDs (human ENSG… / mouse ENSMUSG…).',
        '使用流程': 'Workflow',
        '识别物种': 'Detect species',
        '模块顶部按行名前缀自动判断人 / 小鼠；判不准可下拉手动指定。':
            'The module header auto-detects human / mouse from the row-name prefix; pick it manually from the dropdown if detection is wrong.',
        '选映射源': 'Pick mapping source',
        '勾选 biomaRt 和/或 org.*.eg.db 两个映射源。':
            'Tick biomaRt and/or org.*.eg.db as mapping sources.',
        '执行替换': 'Apply replacement',
        '先勾的算第 1 轮，后勾的算第 2 轮——第 2 轮只兜第 1 轮未命中的行。':
            'The first-ticked source runs in round 1, the next in round 2 — round 2 only catches rows still unmapped after round 1.',
        '状态指示': 'Status indicator',
        '准备映射文件': 'Preparing the mapping files',
        '运行本目录 r/make_symbol_mapping.R（需装 biomaRt + org.Hs.eg.db / org.Mm.eg.db），会生成 4 份 TSV 到 maps/ 子文件夹：':
            'Run r/make_symbol_mapping.R from this directory (requires biomaRt + org.Hs.eg.db / org.Mm.eg.db). It writes 4 TSV files into the maps/ subfolder:',
        '注意：映射文件须与 index.html 同目录的 maps/ 子文件夹内，且页面须以 http://localhost 方式打开才能读取（file:// 双击打开读不到）。文件缺失时模块会提示且不做替换，不会影响表格数据。':
            'Note: the mapping files must live in a maps/ subfolder next to index.html, and the page must be served via http://localhost to be readable (a double-click via file:// will not see them). When files are missing, the module warns and skips the replacement without touching the table data.',
        '每份文件均为两列 ensembl_gene_id ⇥ symbol（首行表头）。': 'Each file has two columns — ensembl_gene_id ⇥ symbol (with a header on the first row).',
        '两轮 ID 替换：每轮只处理仍是 Ensembl ID 的行': 'Two-round ID replacement: each round only touches rows that are still Ensembl IDs',

        /* === section 9 · CPM/TPM/FPKM === */
        'CPM / TPM / FPKM 换算': 'CPM / TPM / FPKM normalization',
        '在 Tab 2 表达量换算 卡片中选择换算方式：': 'Pick a normalization in the "Normalization" card on Tab 2:',
        '不换算：保留原始 counts': 'None: keep raw counts',
        'CPM（Counts Per Million）：按列总和归一化，消除测序深度差异':
            'CPM (Counts Per Million): normalize by column sum to remove sequencing-depth differences',
        'TPM（Transcripts Per Million）：CPM 的基础上再按基因长度归一化':
            'TPM (Transcripts Per Million): CPM then further normalized by gene length',
        'FPKM（Fragments Per Kilobase per Million）：长度归一化的另一种形式':
            'FPKM (Fragments Per Kilobase per Million): an alternative length-normalized form',
        'Tip：TPM / FPKM 需要基因长度——开启【自动识别基因长度列】（默认开启）后会自动填好。':
            'Tip: TPM / FPKM need a gene-length column — enable [Auto-detect gene-length column] (on by default) and it will be filled in automatically.',

        /* === section 10 · 隐藏低表达行 === */
        '隐藏低表达行': 'Hiding low-expression rows',
        '位于 Tab 2 表达量换算 卡片内，CPM/TPM/FPKM 单选之后。把"所有样本列计数都不超过右侧数值"的行隐藏。':
            'In the Normalization card on Tab 2, just after the CPM/TPM/FPKM radio. Hides rows whose counts in every sample column are ≤ the right-hand threshold.',
        '默认 0 = 只去掉整行全为 0（未表达）的基因': 'Default 0 = only drop genes whose row is all zeros (unexpressed)',
        '把数值调大可进一步滤掉极低表达——只要任一样本计数超过阈值就保留':
            'Raise the value to filter out more very-low expression — a row is kept as long as at least one sample exceeds the threshold',
        '识别出的基因长度列 不参与 判断': 'The detected gene-length column is NOT used in the check',
        '勾选"列总和"时仍按 全部行 计算': 'Column sums, when ticked, are still computed over all rows',

        /* === section 11 · 基因长度列 === */
        '基因长度列': 'Gene length column',
        '基因长度列识别': 'Gene length column',
        '两种方式': 'Two ways',
        '常用快捷键': 'Common shortcuts',
        '列与行': 'Columns & rows',
        '顶部菜单栏': 'Top menu bar',

        /* === 通用 fig-cap / 长段落 / note === */
        '蓝框=当前选区；右下角小方块=填充柄（鼠标拖动即可填充）': 'Blue frame = current selection; small square at the bottom-right = fill handle (drag to fill)',
        '编辑器上方有一排快捷按钮，对应：': 'A row of shortcut buttons above the editor maps to:',
        '编辑器下方显示 当前行 × 列 与修改状态（● 已修改 / ○ 未修改）；有未保存修改时右侧会出现提示文案。':
            'Below the editor shows current rows × columns and the modification status (● Modified / ○ Unmodified); a hint appears on the right when there are unsaved changes.',
        '点【应用】才把编辑结果写回主表格（过滤 / 排序 / 换算 / 列总和立刻按新数据重算）；【下载 CSV】直接保存编辑结果。编辑器只改浏览器内的这份数据，不会改动磁盘上的原文件。':
            'Click [Apply] to write edits back to the main table (filter / sort / normalize / column sums recompute immediately); [Download CSV] saves the edits directly. The editor only changes the in-browser copy — it never modifies the original file on disk.',

        /* === note.warn in section 6 (HTML line 446, includes "注意：" prefix) === */
        '注意：点【应用】才把编辑结果写回主表格（过滤 / 排序 / 换算 / 列总和立刻按新数据重算）；【下载 CSV】直接保存编辑结果。编辑器只改浏览器内的这份数据，不会改动磁盘上的原文件。':
            'Note: click [Apply] to write edits back to the main table (filter / sort / normalize / column sums recompute immediately); [Download CSV] saves the edits directly. The editor only changes the in-browser copy — it never modifies the original file on disk.',

        /* === section 7 · 样本列名替换 (剩余 p / li) === */
        '在 Tab 2 「替换列名（样本名）」 卡片中点 【替换列名（样本名）…】，打开替换弹窗。弹窗顶部有 两种方式 可任选其一，结果都汇总到右列新名再统一【应用替换】：':
            'In the "Rename columns (sample names)" card on Tab 2, click [Rename columns (sample names) …] to open the rename dialog. Two methods are available at the top — pick one; results are gathered in the right column and committed with [Apply]:',
        '弹窗内还有 3 个常用辅助：': 'The dialog also has 3 common helpers:',
        '适合 sample_1_Control / S1.DMSO.rep1 这类带分隔符的列名——把每个列名按指定字符切分，只保留指定段 作为新名：':
            'Best for delimited names like sample_1_Control / S1.DMSO.rep1 — split each column name by a delimiter and keep only the chosen segment as the new name:',

        /* === section 8 · Ensembl (剩余 p / li) === */
        '仅当 第 1 列行名绝大多数是 Ensembl Gene ID（人 ENSG… / 小鼠 ENSMUSG…）时，Tab 2 才会出现该模块。':
            'This module only appears on Tab 2 when the vast majority of column-1 row names are Ensembl Gene IDs (human ENSG… / mouse ENSMUSG…).',
        '把鼠标悬停在两个映射源名称上，可看到各自状态：': 'Hover over the two mapping-source names to see their status:',
        '○ 尚未读取 · ✓ 已加载 N 条 · ✗ 读取失败（附具体文件）': '○ Not loaded · ✓ Loaded N rows · ✗ Load failed (with file)',

        /* === section 9 · CPM/TPM/FPKM (剩余 p) === */
        '在 Tab 2 表达量换算 卡片中选择换算方式：': 'Pick a normalization in the "Normalization" card on Tab 2:',

        /* === section 10 · 隐藏低表达行 (剩余 p) === */
        '位于 Tab 2 表达量换算 卡片内，CPM/TPM/FPKM 单选之后。把"所有样本列计数都不超过右侧数值"的行隐藏。':
            'In the Normalization card on Tab 2, just after the CPM/TPM/FPKM radio. Hides rows whose counts in every sample column are ≤ the right-hand threshold.',

        /* === section 11 · 剩余 p === */
        'Tab 2 侧边栏第 1 步（「基因长度列」 卡片），始终启用、默认开启"自动识别"：':
            'The first step on the Tab 2 sidebar ("Gene length column" card), always enabled with "Auto-detect" on by default:',
        '识别规则（任选其一，二者互斥）：': 'Detection rules (pick one — they are mutually exclusive):',

        /* === section 13 · 热图 (剩余 li) === */
        '归一化（3 选 1）：z-score（按行减均值除标准差，适合跨样本比较同一基因）/ 0-1（min-max）/ 无（按原值上色）。':
            'Normalization (3 options): z-score (row mean / std; best for comparing the same gene across samples) / 0–1 (min–max) / None (color by raw value).',
        '排序（2 个独立开关）：按行总表达量（默认开，热值高的行靠近顶部）/ 按列总表达量（默认开，显示样本间整体表达差异）。':
            'Sorting (2 independent toggles): by row total expression (default on, highest near the top) / by column total expression (default on, reveals overall sample-to-sample differences).',
        '格子宽 / 格子高：分别滑动调节；基因很多时可把格子高调到 1 显示成细条。':
            'Cell width / cell height: slide each independently; with many genes, set cell height to 1 for a thin strip.',
        '位置：右 / 下 / 左 / 上 / 不显示。': 'Position: right / bottom / left / top / hidden.',
        '显示列名（默认开）+ 位置：上（默认）/ 下。没有旋转选项，长列名会自动换行。':
            'Show column labels (default on) + Position: top (default) / bottom. No rotation option — long names wrap automatically.',
        '位置：左（默认）/ 右。': 'Position: left (default) / right.',
        '三色配色：仅 Custom 时显示（低 / 中 / 高），可任意配色。': '3-color palette: only shown for Custom (low / mid / high), pick any colors.',
        '所有 4 个独立页都用左侧 sidebar展示设置项：': 'All 4 standalone pages use a left sidebar for settings:',
        '列总和：勾选后表尾显示每个数值列的全量求和，用于核对每列/每样本总计数': 'Column sums: tick to display a footer row with the full sum of each numeric column',
        '位置 / 宽度 / 线宽：行聚类树放左/右、占横向宽度 20-200、描边 0.5-6；列同理（上/下、纵向高度、线宽）。':
            'Position / width / line thickness: row ident-line on left/right, occupies 20–200 of horizontal width, stroke 0.5–6; column ident-line same idea (top/bottom, vertical height, thickness).',

        /* === section 14 · FAQ (Q/A text) === */
        '表示你搜的是旧列名，但该列已经被改名（如 SRR123_Aligned.bam → Ctrl_1）。原名仍能搜到，避免改名前建立的搜索习惯失效。':
            'It means you searched for the OLD name but that column was renamed (e.g. SRR123_Aligned.bam → Ctrl_1). The old name still matches, so muscle-memory searches keep working.',
        '该模块仅在 第 1 列行名绝大多数是 Ensembl Gene ID（人 ENSG… / 小鼠 ENSMUSG…）时出现。如果已经做过一次替换，行名变成 Symbol，模块也会自动隐藏。':
            'The module only appears when the vast majority of column-1 row names are Ensembl Gene IDs (human ENSG… / mouse ENSMUSG…). After a successful replacement, row names become Symbols and the module auto-hides.',

        /* === Appendix A · 独立页 (剩余 p / li / card p) === */
        '所有 4 个独立页都用左侧 sidebar 展示设置项：': 'All 4 standalone pages use a left sidebar for settings:',
        '载入 CSV → 表格预览 / 搜索 / 排序 → Excel 式编辑器（删空行、去重、去空格、找异常行、查找 Ctrl+F）。右侧主视图直接编辑，左侧「清洗与编辑」与「统计概览」卡片随编辑实时刷新。':
            'Load CSV → table preview / search / sort → spreadsheet editor (drop empty rows, dedupe, trim spaces, find suspect rows, search Ctrl+F). Edit directly in the right main view; the "Clean & Edit" and "Stats overview" cards on the left refresh in real time.',
        '基因长度列（自动 / 手动 / 关闭，三态互斥）→ 替换列名（手动 / 分隔符 / CSV 导入导出 / 筛选 / 分页）→ Ensembl→Gene Symbol（仅 Ensembl 表显示）→ 表达量换算（CPM / TPM / FPKM）。':
            'Gene-length column (auto / manual / off — three mutually exclusive states) → rename columns (manual / delimiter / CSV import-export / filter / pagination) → Ensembl → Gene Symbol (only on Ensembl tables) → normalization (CPM / TPM / FPKM).',
        '样本筛选（粘贴 / 勾选双模式）→ GOI 筛选（粘贴 / 勾选双模式）→ 预留 · 未来新增分析功能（差异表达 / 富集 / PCA / 自定义公式）。筛选与导出都在浏览器内，不改动磁盘原文件。':
            'Sample filter (paste / tick dual mode) → GOI filter (paste / tick dual mode) → Reserved · future analysis (DE / enrichment / PCA / custom formulas). Filtering and export happen entirely in the browser; the original file on disk is never modified.',
        '数据参数（log 变换 / 归一化 / 排序）→ 格子尺寸 & 边框 → Gradient（12 内置色卡 + 自定义三色 + 位置 + 尺寸）→ 列名 / 行名（含聚类树引出）→ 行聚类 / 列聚类（含真实聚类树子选项）→ 下载 PNG（默认 DPI 300）。':
            'Data parameters (log / normalize / sort) → cell size & border → gradient (12 built-in palettes + custom 3-color + position + size) → col / row labels (incl. Ident-line leaders) → row / column clustering (with real ident-line sub-options) → download PNG (default DPI 300).',

        /* === 残留补漏：feature card p / 快捷键 li / step / footer / appendix === */
        '替换样本列名、Ensembl → Symbol、CPM/TPM/FPKM 换算、隐藏低表达行。': 'Rename sample columns, Ensembl → Symbol, CPM/TPM/FPKM normalization, hide low-expression rows.',
        '把 SRR123_Aligned.bam 改成 Ctrl_1 这种易读名。': 'Rename e.g. SRR123_Aligned.bam → Ctrl_1 for readability.',
        '选 CPM/TPM/FPKM 换算，勾上隐藏低表达行。': 'Pick CPM/TPM/FPKM normalization and tick "hide low-expression rows".',
        '识别结果按列名记住，重新载入数据后仍保持该布局': 'Detection is keyed by column name, so the layout is preserved across re-loads of the same data',
        '所有 4 个独立页都用左侧 sidebar 展示设置项：': 'All 4 standalone pages use a left sidebar for settings:',

        /* === section 6 快捷键 li（structured, kbd 子元素） === */
        '方向键 移动 · Shift+方向键 扩展选区 · Ctrl+方向键 到首/末行列': 'Arrow keys move · Shift+Arrow extends selection · Ctrl+Arrow jumps to first/last row/column',
        'Enter 下移 · Tab 右移 · Home / End · PgUp / PgDn': 'Enter moves down · Tab moves right · Home / End · PgUp / PgDn',
        '直接打字 即替换内容；F2 或 双击 进入原地编辑': 'Typing replaces the cell content; F2 or double-click enters in-place edit',
        '上方 fx 编辑栏 改内容；选多个单元格时把同一内容写入整个选区': 'The fx bar above edits the content; with multiple cells selected, the same content is written to the whole selection',
        'Ctrl+A 全选 · Ctrl+C / X / V 剪贴板': 'Ctrl+A select all · Ctrl+C / X / V clipboard',
        'Ctrl+D 向下填充 · Ctrl+R 向右填充 · Delete 清空': 'Ctrl+D fill down · Ctrl+R fill right · Delete clears',
        'Ctrl+Z 撤销 · Ctrl+Y 重做': 'Ctrl+Z undo · Ctrl+Y redo',

        /* === section 6 列与行 li === */
        '列名双击 重命名 · 拖动列标右边缘 调列宽': 'Double-click a column header to rename · drag the right edge to resize',
        '表头与行号列始终 冻结（滚动时不消失）': 'Header and row-number column are always frozen (stay visible while scrolling)',
        '【插入行↑/↓】【插入列←】【删除行/列】+ 右键菜单 等价': '[Insert row ↑/↓] [Insert column ←] [Delete row/column] + right-click menu are equivalent',

        /* === section 6 顶部菜单 li === */
        '查找（Ctrl+F）— 打开搜索对话框，逐格匹配': 'Find (Ctrl+F) — opens a search dialog that matches cell by cell',
        '删空行 — 删除整行为空的行': 'Drop empty rows — removes rows that are entirely empty',
        '去重 — 按行名去重（保留首次出现）': 'Dedupe — dedupes by row name (keep first occurrence)',
        '去空格 — 去除所有单元格首尾空白字符': 'Trim spaces — strips leading/trailing whitespace from all cells',
        '找异常行 — 定位"单元格数 ≠ 期望列数"的行（疑似解析失败），并在 cell title 注明"实际 N 个 / 期望 M 个 / 多 X（少 Y）"':
            'Find suspect rows — locates rows whose cell count does not match the header (suspected parse failure), with cell-title note "actual N / expected M / +X (-Y)"',

        /* === section 13 宽 / 长 (period 结尾) === */
        '宽 / 长：宽 = 厚度（垂直条 = 水平宽度、水平条 = 垂直厚度）；长 = 沿热图对应维度（0 = 自动 = 与矩阵等长）。':
            'Width / length: width = thickness (vertical bar = horizontal width; horizontal bar = vertical thickness); length = along the heatmap dimension (0 = auto = matrix length).',

        /* === section 13 色卡 (period 结尾) === */
        '色卡：12 种内置 + Custom（自定义三色）。内置分两组：Diverging（双向，适合 z-score；RdBu / RdYlBu / PiYG / BrBG / PuOr）/ Sequential（顺序，perceptually uniform；viridis / magma / plasma / inferno / GnBu / YlOrRd / Greys）。默认 RdBu。':
            'Palette: 12 built-in palettes + Custom (3-color). Built-ins: Diverging (RdBu / RdYlBu / PiYG / BrBG / PuOr) for z-score; Sequential (viridis / magma / plasma / inferno / GnBu / YlOrRd / Greys) — perceptually uniform. Default RdBu.',

        /* === section 13 聚类 li (period 结尾) === */
        '行聚类 / 列聚类：在 z-score 后的矩阵上做 1-Pearson + average linkage 真实层次聚类；勾选后自动按聚类结果重排。':
            'Row / column clustering: hierarchical clustering (1−Pearson + average linkage) on the z-scored matrix; reorder by cluster result when ticked.',
        '显示聚类树（默认开）：绘制树状分支（不是示意方块，是真实的层级引出线）。':
            'Show ident line (default on): real dendrogram branches (not schematic blocks) — drawn as hierarchical leader lines.',

        /* === section 13 边框 (period 结尾) === */
        '边框（默认开）：颜色 + 粗细均可调；粗细 0 = 无边框。': 'Border (default on): color + thickness both adjustable; thickness 0 = no border.',

        /* === section 13 行名 方式 (period 结尾) === */
        '方式：全部（默认）/ 全部不显示 / 聚类树引出——只把你粘贴的基因名用引出线引到对应行，其他行不显示名字（适合行数极多的热图）。':
            'Mode: All (default) / None / Ident-line leaders — only genes you paste are labeled via leader lines; the rest are unlabeled (best for very tall heatmaps).',

        /* === section 13 DPI (period 结尾) === */
        'DPI（默认 300，出版级印刷质量，范围 72-600）。': 'DPI (default 300, print-quality; range 72–600).',

        /* === footer / appendix h2 前缀 === */
        'CountPal · © 2026 WEI Shengnan · 返回主页面': 'CountPal · © 2026 WEI Shengnan · Back to main page',

        /* === 常见、遗漏补漏 === */
        '显示列名（默认开）': 'Show column labels (default on)',
        '位置：左（默认）/ 右。': 'Position: left (default) / right.',
        'Tab 2 侧边栏第 1 步（「基因长度列」 卡片），始终启用、默认开启"自动识别"：':
            'The first step on the Tab 2 sidebar ("Gene length column" card), always enabled with "Auto-detect" on by default:',
        '每次载入数据时自动查找"列名含 Length / len / 长度" 且整列非负数字的列':
            'On every load, auto-find the column whose name contains Length / len / 长度 and whose values are all non-negative',
        '把它移到 第 2 列、标上"长度"标签，并 不再计入"列总和"':
            'Move it to column 2, tag it "length", and EXCLUDE it from "Column sums"',
        '同时在表达量换算（TPM / FPKM）里自动填好基因长度列':
            'The same column is auto-filled in the Normalization card (TPM / FPKM)',
        '识别结果按列名记住，重新载入数据后仍保持 该布局':
            'Detection is keyed by column name, so the layout is preserved across re-loads of the same data',
        '识别规则（任选其一，二者互斥）：': 'Detection rules (pick one — they are mutually exclusive):',
        '自动识别（默认）：列名含 Length / len / 长度（如 Length、Length (bp)、gene_length、基因长度），且整列都是非负数字；命中后即时移位并把提示文案写入"已识别 N 列基因长度：…"。':
            'Auto-detect (default): name contains Length / len / 长度 (e.g. Length, Length (bp), gene_length, 基因长度), and all values are non-negative; on hit, the column is moved immediately and a "Detected N gene-length column(s): …" note is written.',
        '手动指定：列名不要求含 Length，但内容应是基因长度（单位 bp）。勾上后从下拉框里选一列；若数据中没有任何整数/浮点数列，则下拉框只有提示文案，不会出错。':
            'Manual pick: the name does not need to contain Length, but the values should be gene lengths (in bp). Tick and select from the dropdown; if no numeric column exists, the dropdown only shows a hint — no error.',
        '都不勾：不使用基因长度列（TPM / FPKM 不可用，只能用 CPM）。':
            'Neither ticked: do not use a gene-length column (TPM / FPKM unavailable, CPM only).',
        '关闭两个开关则取消标记（该列恢复为普通数值列，重新计入列总和），列位置不变。':
            'Turning both off clears the tag (the column returns to being a normal numeric column and is once again included in column sums); its position is not changed.',

        /* === section 12 · 分析 Tab === */
        '分析 Tab · 样本筛选 / GOI 筛选': 'Tab 3 · Sample & GOI filtering',
        'GOI / 样本筛选': 'GOI / Sample filtering',
        'Tab 3 侧边栏在 Tab 1 / 2 已完成数据清洗与换算的基础上做"取子集"，把不参与下游分析的列与行过滤掉。共两张功能卡，都支持 "粘贴" 和 "勾选" 两种模式（卡片右上角小开关切换）。':
            'The Tab 3 sidebar takes the cleaned & normalized data from Tabs 1 / 2 and produces a "subset" by removing columns/rows not in the downstream analysis. Two function cards; both support "Paste" and "Tick" modes (toggle at the top-right of each card).',
        '第 1 步 · 样本筛选（默认 勾选）': 'Step 1 · Sample filter (default: Tick)',
        '第 2 步 · GOI 筛选（默认 粘贴）': 'Step 2 · GOI filter (default: Paste)',
        '预留 · 未来新增分析功能': 'Reserved · future analysis features',
        '粘贴模式：在文本框里粘样本名（每行一个，或用 逗号 / 全角逗号 / 空格 / Tab / 换行 分隔均可），点【应用】或失焦即生效。':
            'Paste mode: paste sample names in the textarea (one per line, or use commas / full-width commas / spaces / tabs / newlines as separators); press [Apply] or just blur to apply.',
        '勾选模式（默认）：直接勾 / 取消要保留的列；顶部搜索框可实时过滤，工具栏提供 全选 / 全不选 / 反选。':
            'Tick mode (default): directly tick / untick columns to keep; the top search box filters in real time, and the toolbar offers Select all / Clear / Invert.',
        '取消勾选的列 同时从主表与热图中移除（行名 / 基因长度列始终保留）。':
            'Untick a column to remove it from BOTH the main table and the heatmap (row name and gene-length columns are always kept).',
        '大小写不敏感；粘贴不存在的样本名不会报错，只在卡片底部小提示里列出"未在数据中找到"。':
            'Case-insensitive; pasting a name that does not exist is not an error — it is listed in a small "not found in data" note at the bottom of the card.',
        '全选 = 不过滤；与 Tab 2 的"替换列名"叠加显示新列名；样本筛选只在当前 session 生效，重新加载数据后恢复默认（全选）。':
            'Select all = no filter; stacks with the Tab 2 rename to show the new name; the sample filter only lives in the current session and resets to "all selected" when data is reloaded.',
        '粘贴模式（默认）：粘贴感兴趣基因（每行一个，分隔符同上）；失焦即自动应用，可边粘贴边看效果。':
            'Paste mode (default): paste genes of interest (one per line, same separators as above); applied automatically on blur, so you can paste incrementally and watch the result.',
        '勾选模式：从数据已有行名里勾；勾选结果与粘贴面板双向同步（切到勾选看到的就是粘贴里已勾上的）。':
            'Tick mode: tick from existing row names; selection is two-way synced with the paste panel (switching to Tick shows exactly what you ticked in Paste).',
        '未命中行从主表与热图隐藏；不存在的基因不会报错，只在底部小提示里列出。':
            'Unmatched rows are hidden from the main table and heatmap; unknown genes are not an error — they are listed in a small note at the bottom.',
        '与样本筛选叠加：先做样本筛选，再做 GOI 筛选；清空 GOI = 不过滤。':
            'Stacks with the sample filter: samples first, then GOI; clearing GOI = no filter.',
        'Tab 3 侧边栏最后一张卡 「预留 · 未来新增分析功能」，按当前实现规划依次补：差异表达（DESeq2 / edgeR 风格）→ 富集（GO / KEGG）→ 相关性 / PCA / t-SNE → 自定义公式与衍生指标。扩展将以独立 countpal-analysis-*.js 累加，不影响现有逻辑。':
            'The last card on the Tab 3 sidebar ("Reserved · future analysis features") will fill in, in order: differential expression (DESeq2 / edgeR style) → enrichment (GO / KEGG) → correlation / PCA / t-SNE → custom formulas and derived metrics. Each addition lives in its own countpal-analysis-*.js and does not affect existing logic.',
        '筛选后切到 Tab 4 即可在筛选结果上绘制热图；底部 「统计概览」 卡片实时刷新当前可见行 × 列与各列总和 / 平均。':
            'After filtering, switch to Tab 4 to draw a heatmap on the filtered subset; the "Stats overview" card at the bottom updates the visible rows × columns and each column\'s sum / mean in real time.',
        'GOI 筛选示意：3 个基因 → 主表与热图都只显示这 3 行': 'GOI filter example: 3 genes → main table and heatmap both show only these 3 rows',

        /* === section 13 · 热图 Tab 4 === */
        '热图绘制（Tab 4）': 'Heatmap drawing (Tab 4)',
        'Tab 4 侧边栏共 6 张卡片，从上到下顺序控制热图的"数据 → 外观 → 标签 → 聚类 → 导出"。改任意一项会即时重绘；右侧主区域显示 canvas 实时效果。':
            'The Tab 4 sidebar has 6 cards, controlling the heatmap top-to-bottom: "data → look → labels → clustering → export". Any change redraws instantly; the right canvas previews live.',
        '① 数据参数': '① Data parameters',
        'log₂(x + 1) 变换': 'log₂(x + 1) transform',
        'log₂(x + 1) 变换（默认开）：右偏的 counts 数据更易看出强弱差。': 'log₂(x + 1) transform (on by default): right-skewed counts data makes strength differences easier to spot.',
        '右偏的 counts 数据更易看出强弱差。': 'Right-skewed counts become easier to compare across magnitudes.',
        '归一化': 'Normalization',
        'z-score（按行减均值除标准差，适合跨样本比较同一基因）': 'z-score (row mean / std; best for comparing the same gene across samples)',
        '0-1（min-max）': '0–1 (min–max)',
        '无（按原值上色）': 'None (color by raw value)',
        '排序': 'Sorting',
        '按行总表达量': 'Sort by row total expression',
        '热值高的行靠近顶部': 'Highest-expressed rows near the top',
        '按列总表达量': 'Sort by column total expression',
        '显示样本间整体表达差异': 'Reveal overall expression differences between samples',
        '底部提示：当前矩阵维度（如 共 100 行 × 5 个样本列，各样本独立归一化）。': 'Footer hint: current matrix shape (e.g. 100 rows × 5 sample columns, per-sample normalization).',
        '② 格子尺寸 & 边框': '② Cell size & border',
        '格子宽 / 格子高': 'Cell width / cell height',
        '基因很多时可把格子高调到 1 显示成细条。': 'For many genes, set cell height to 1 for a thin strip.',
        '边框': 'Border',
        '粗细 0 = 无边框。': 'Thickness 0 = no border.',
        '③ Gradient（颜色梯度）': '③ Gradient (color ramp)',
        '色卡': 'Palette',
        '12 种内置 + Custom（自定义三色）。内置分两组：Diverging（双向，适合 z-score；RdBu / RdYlBu / PiYG / BrBG / PuOr）/ Sequential（顺序，perceptually uniform；viridis / magma / plasma / inferno / GnBu / YlOrRd / Greys）。默认 RdBu。':
            '12 built-in palettes + Custom (3-color). Built-ins: Diverging (RdBu / RdYlBu / PiYG / BrBG / PuOr) for z-score; Sequential (viridis / magma / plasma / inferno / GnBu / YlOrRd / Greys) — perceptually uniform. Default RdBu.',
        '三色配色': '3-color palette',
        '仅 Custom 时显示（低 / 中 / 高），可任意配色。': 'Only shown for Custom (low / mid / high), pick any colors.',
        '位置': 'Position',
        '宽 / 长': 'Width / length',
        '宽 = 厚度（垂直条 = 水平宽度、水平条 = 垂直厚度）；长 = 沿热图对应维度（0 = 自动 = 与矩阵等长）。': 'Width = thickness (vertical bar uses horizontal width; horizontal bar uses vertical thickness); length = along the heatmap dimension (0 = auto = matrix length).',
        '④ 列名': '④ Column labels',
        '显示列名': 'Show column labels',
        '没有旋转选项，长列名会自动换行。': 'No rotation option; long names wrap automatically.',
        '⑤ 行名': '⑤ Row labels',
        '方式': 'Mode',
        '全部（默认）': 'All (default)',
        '全部不显示': 'None',
        '聚类树引出': 'Dendrogram leaders',
        '只把你粘贴的基因名用引出线引到对应行，其他行不显示名字（适合行数极多的热图）。': 'Only genes you paste are labeled via leader lines; the rest are unlabeled (best for very tall heatmaps).',
        '选 "聚类树引出" 时下方出现文本框，每行一个基因名（也支持英文逗号 / 空格分隔）；底部显示"命中 N / 全部 M"。': 'With "Ident-line leaders", a textarea appears below — one gene per line (commas / spaces also work); footer shows "matched N / total M".',
        '⑥ 聚类': '⑥ Clustering',
        '行聚类 / 列聚类': 'Row / column clustering',
        '在 z-score 后的矩阵上做 1-Pearson + average linkage 真实层次聚类；勾选后自动按聚类结果重排。': 'Hierarchical clustering (1−Pearson + average linkage) on the z-scored matrix; reorder by cluster result when ticked.',
        '显示聚类树': 'Show dendrogram',
        '绘制树状分支（不是示意方块，是真实的层级引出线）。': 'Real dendrogram branches (not schematic blocks) — drawn as hierarchical leader lines.',
        '聚类树放在行/列名外侧（仅在聚类树与同侧行/列名同开时出现）：默认聚类树紧贴主体；勾选后行/列名插入到聚类树与主体之间。': 'Place the dendrogram OUTSIDE row/column labels (only when ident-line and same-side labels are both on): by default the ident-line hugs the matrix; ticking this inserts the labels between ident-line and matrix.',
        '聚类与排序互斥：勾"启用聚类"时按聚类重排；只勾"按总表达量"时按表达量重排；两个都关 = 按当前主表顺序。': 'Clustering vs sorting is mutually exclusive: with "cluster" on, order by cluster; with only "by total" on, order by total; both off = current main-table order.',
        '⑦ 下载': '⑦ Download',
        'DPI（默认 300，出版级印刷质量，范围 72-600）': 'DPI (default 300, print-quality; range 72–600)',
        '【重绘】：按当前参数把热图渲染到离屏 canvas，再 toDataURL 输出 PNG。下载图像与屏幕显示布局完全一致（行名 / 列名 / gradient / 聚类树 / 树状分支 / 边框）；像素总量按 DPI 缩放。': '[Redraw]: render the heatmap with current parameters to an offscreen canvas, then export via toDataURL. The downloaded PNG matches the on-screen layout (row/col labels, gradient, ident lines, dendrograms, borders); pixel count scales with DPI.',
        '热图示意': 'Heatmap preview',
        '列名（默认在上，水平排列；位置可改"下"，没有旋转）+ 行名（左）+ 颜色梯度（右侧）+ 列聚类树（顶部）': 'Column labels (top by default, horizontal; toggle "bottom" — no rotation) + row labels (left) + color gradient (right) + column ident-line (top)',
        '聚类互斥规则：勾选"启用聚类"会与"按总表达量排序"互斥——聚类优先；两个都关 = 按当前主表顺序。': 'Clustering rule: "Enable clustering" and "Sort by total expression" are mutually exclusive — clustering wins; both off = current main-table order.',

        /* === section 14 · FAQ === */
        '常见问题': 'FAQ',
        'Q：上传的 CSV 文件安全吗？': 'Q: Is the uploaded CSV safe?',
        '完全安全。所有处理都在你的浏览器内进行，文件 不会上传 到任何服务器，刷新或关闭页面后数据自动清除。': 'Yes. All processing happens locally in your browser — the file is never uploaded. Refreshing or closing the page clears the data automatically.',
        'Q：列名改了之后又想恢复原名怎么办？': 'Q: I renamed columns and want the original names back.',
        '在【替换列名】弹窗里点 【清除全部替换】 即可恢复原始列名。': 'In the [Rename columns] dialog, click [Clear all renames] to restore the original column names.',
        'Q：搜索列名时提示"原名 … 匹配"是什么意思？': 'Q: The search shows "original name … matched" — what does it mean?',
        '表示你搜的是旧列名，但该列已经被改名（如 SRR123_Aligned.bam → Ctrl_1）。原名仍能搜到，避免改名前建立的搜索习惯失效。': 'It means you searched for the OLD name but that column was renamed (e.g. SRR123_Aligned.bam → Ctrl_1). The old name still matches, so muscle-memory searches keep working.',
        'Q：热图里某个基因排序很奇怪？': 'Q: A gene is sorted strangely in the heatmap.',
        '如果勾选了"行聚类"，基因会按表达模式相似度重排（不一定按字母序）。需要按字母序请取消勾选聚类。': 'If "row clustering" is on, rows are reordered by expression-pattern similarity (not alphabetical). Turn clustering off for alphabetical order.',
        'Q：找不到"Ensembl → Symbol"模块？': 'Q: I can\'t find the "Ensembl → Symbol" module.',
        '该模块仅在 第 1 列行名绝大多数是 Ensembl Gene ID（人 ENSG… / 小鼠 ENSMUSG…）时出现。如果已经做过一次替换，行名变成 Symbol，模块也会自动隐藏。': 'The module only appears when the vast majority of column-1 row names are Ensembl Gene IDs (human ENSG… / mouse ENSMUSG…). After a successful replacement, row names become Symbols and the module auto-hides.',
        'Q：界面里小 ? 图标和虚线名称是什么？': 'Q: What are the small ? icons and dashed labels?',
        '把鼠标悬停（或 Tab 聚焦）上去会显示详细说明，不占用面板空间——所有"边角"信息都集中在这里。': 'Hover (or Tab-focus) to reveal detailed explanations without taking panel space — all "corner" info lives there.',

        /* === 附录 A · standalone === */
        '附': 'A',
        '附录 A · 独立页（standalone）': 'Appendix A · Standalone pages',
        '主页面 index.html 默认带 4 个 Tab（导入 / 处理 / 分析 / 绘图）。下面 4 个 独立页（standalone） 把 4 个 Tab 拆成 4 个独立 HTML，顶部只显示当前 Tab 的侧栏和主区，不显示 4-Tab 切换条，顶部可一键跳回完整版。': 'The main page index.html ships with 4 Tabs (Import / Process / Analyze / Plot). The 4 standalone pages below split each Tab into its own HTML — each shows only the relevant sidebar + main view, no 4-Tab switcher, and a one-click link back to the full page at the top.',
        '打开 tab1.html': 'Open tab1.html',
        '打开 tab2.html': 'Open tab2.html',
        '打开 tab3.html': 'Open tab3.html',
        '打开 tab4.html': 'Open tab4.html',
        '独立页的侧边栏布局': 'Standalone sidebar layout',
        '所有 4 个独立页都用左侧 sidebar 展示设置项：': 'All 4 standalone pages use a left sidebar for settings:',
        'tab1.html：sidebar 只显示「数据源」卡片。': 'tab1.html: sidebar shows only the "Data source" card.',
        'tab2/3/4.html：sidebar 同时显示「数据源」卡片 + 当前 Tab 的设置卡片。任意 Tab 下都能加载 CSV，并继续后续步骤（file:// 下也能跑）。': 'tab2/3/4.html: sidebar shows both the "Data source" card and the current Tab\'s settings. You can load a CSV from any Tab and continue (also works under file://).',
        '独立页功能与 index.html 完全一致——只是没有 4-Tab 切换条。直接用浏览器打开 tab1.html 即可使用。': 'Functionality matches index.html exactly — only the 4-Tab switcher is gone. Just open tab1.html in a browser.',
        '提示：独立页右上角的 【◀ 完整版】 可一键跳回 index.html 并自动切到对应 Tab。': 'Tip: the [◀ Full version] button at the top-right of each standalone page jumps back to index.html and auto-switches to the right Tab.',

        /* === 通用 UI / placeholder === */
    };

    /* ============================================================================
     * 翻译引擎
     * ---------------------------------------------------------------------------
     * 三遍匹配（顺序即优先级）：
     *   Pass 1  文本节点整串匹配 —— 短句 / 徽标
     *   Pass 2  元素级 textContent 匹配 —— 句子被 <b>/<code> 拆开时，按整句替换
     *   Pass 3  data-i18n / data-i18n-title / data-i18n-ph 属性
     *
     * 关键点：
     *   · Pass 2 必须整体替换。只替换最后一个 text node 会留下中文碎片 + 重复的
     *     <code> 内容（英文句子会把整句再说一遍），页面就会中英夹杂。
     *   · 结构性子元素（带 class 的徽标：<span class="num">、<div class="fig-cap">…）
     *     保留，由 Pass 1 单独翻译；普通行内元素（<b>/<code>/<a>）移除，
     *     因为译文里已经包含它们的内容。
     *   · 每次替换都会备份原文（data-hi18n-orig / data-hi18n-di-orig），
     *     切回中文时整体还原，保证中 ⇄ 英 可以无限次来回切换。
     * ========================================================================== */
    var STORAGE_KEY = 'countpal.help.lang';
    var SUPPORTED = ['zh', 'en'];
    var _lang = 'zh';
    var _map = {};        // 精确匹配：中文原文 → 英文
    var _mapNorm = {};    // 空白归一化后的兜底
    var _origTitle = null;
    var _tcStash = new WeakMap();   // text node → 原始中文（切回中文时还原）
    var _CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/;
    var _ORIG_EL = 'data-hi18n-orig';      // Pass 2 元素级替换的原文备份
    var _ORIG_DI = 'data-hi18n-di-orig';    // Pass 3 data-i18n 替换的原文备份

    try {
        var _saved = localStorage.getItem(STORAGE_KEY);
        if (_saved && SUPPORTED.indexOf(_saved) >= 0) _lang = _saved;
    } catch (e) {}

    function _ws1(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

    function rebuildMap() {
        _map = {};
        _mapNorm = {};
        if (_lang === 'zh') return;
        for (var k in DICT) {
            if (!Object.prototype.hasOwnProperty.call(DICT, k)) continue;
            var v = DICT[k];
            if (!v || v === k) continue;
            _map[k] = v;
            var nk = _ws1(k);
            if (_mapNorm[nk] === undefined) _mapNorm[nk] = v;
        }
    }
    rebuildMap();

    /* 查表：先精确匹配，再空白归一化兜底 */
    function _lookup(zh) {
        if (zh == null) return undefined;
        if (_map[zh] !== undefined) return _map[zh];
        var n = _ws1(zh);
        if (n && _mapNorm[n] !== undefined) return _mapNorm[n];
        return undefined;
    }

    function isSkippedNode(n) {
        var p = n.parentElement;
        if (!p) return true;
        var tag = p.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return true;
        if (tag === 'SVG' || tag === 'CODE' || tag === 'PRE') return true;
        if (p.classList && p.classList.contains('i18n-skip')) return true;
        return false;
    }

    function isSkippedEl(el) {
        if (!el) return true;
        if (el.classList && el.classList.contains('i18n-skip')) return true;
        return false;
    }

    function inSkipSubtree(el) {
        if (!el || !el.closest) return false;
        return !!el.closest('.i18n-skip');
    }

    /* ---------- 元素整体替换 ---------- */
    function _isStructuralChild(el) {
        if (!el || el.nodeType !== 1) return false;
        var tag = el.tagName;
        // 链接 / 按钮等交互元素必须保留：删掉会变成不可点击的纯文本
        // （侧边栏目录就是这种情况，删掉 <a> 后目录既不能点也切不回中文）
        if (tag === 'A' || tag === 'BUTTON' || tag === 'INPUT' ||
            tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'LABEL') return true;
        if (el.hasAttribute('href') || el.hasAttribute('onclick')) return true;
        var cls = el.getAttribute('class');
        if (!cls || !cls.trim()) return false;          // <b>/<code>/<em> 等普通行内元素
        var txt = (el.textContent || '').trim();
        if (!txt) return true;                          // 纯装饰元素
        if (!_CJK.test(txt)) return true;               // 数字 / 英文徽标
        return Object.prototype.hasOwnProperty.call(DICT, txt);   // 徽标本身可单独翻译
    }

    /* 把译文按内嵌链接的文本切开：返回 [锚点1前, 锚点1后…锚点n后]，长度 = 锚点数 + 1。
       译文里找不到链接文本时返回 null（调用方退回"整句替换"）。 */
    function _splitByAnchors(val, anchors) {
        if (!anchors || !anchors.length) return null;
        var texts = [];
        for (var i = 0; i < anchors.length; i++) {
            var t = (anchors[i].textContent || '').trim();
            if (!t) return null;
            texts.push(t);
        }
        var parts = [], pos = 0;
        for (var k = 0; k < texts.length; k++) {
            var idx = val.indexOf(texts[k], pos);
            if (idx < 0) return null;
            parts.push(val.slice(pos, idx));
            pos = idx + texts[k].length;
        }
        parts.push(val.slice(pos));
        return parts;
    }

    /* 按锚点位置把译文分段写回文本节点（锚点元素本身保留） */
    function _writeParts(el, parts, anchors) {
        var slots = [], cur = null, ai = 0;
        for (var c = 0; c < el.childNodes.length; c++) {
            var node = el.childNodes[c];
            if (node.nodeType === 3) {
                if (!cur) { cur = { nodes: [], idx: ai }; slots.push(cur); }
                cur.nodes.push(node);
            } else if (node.nodeType === 1) {
                cur = null;
                if (anchors.indexOf(node) >= 0) ai++;
            }
        }
        for (var s = 0; s < slots.length; s++) {
            var seg = (slots[s].idx < parts.length) ? parts[slots[s].idx] : '';
            var nodes = slots[s].nodes;
            nodes[0].nodeValue = seg;
            for (var q = 1; q < nodes.length; q++) nodes[q].nodeValue = '';
        }
    }

    function replaceElementFull(el, val, stashAttr) {
        if (!el) return;
        // 备份原文（首次替换时），切回中文时整体还原
        if (el.getAttribute(stashAttr) === null) el.setAttribute(stashAttr, el.innerHTML);

        // 1) 分类子元素：结构性（徽标 / 链接）保留，其余删除（译文里已包含它们的内容）
        var kids = [], anchors = [];
        for (var i = 0; i < el.children.length; i++) kids.push(el.children[i]);
        for (var j = 0; j < kids.length; j++) {
            var k = kids[j];
            if (_isStructuralChild(k)) {
                if (k.tagName === 'A' || k.hasAttribute('href')) anchors.push(k);
            } else if (el.contains(k)) {
                el.removeChild(k);
            }
        }

        // 2) 直接 text node
        var textNodes = [];
        for (var m = 0; m < el.childNodes.length; m++) {
            if (el.childNodes[m].nodeType === 3) textNodes.push(el.childNodes[m]);
        }
        if (!textNodes.length) {
            // 没有直接文本：若连结构性子元素都没了就直接放译文；
            // 否则由结构性子元素自己被 Pass 1 翻译，避免同一句话出现两次
            if (!el.children.length) el.appendChild(document.createTextNode(val));
            return;
        }

        // 3) 内嵌链接：按链接文本切开译文，链接前后分别写回 —— 链接保留且不重复
        var parts = _splitByAnchors(val, anchors);
        if (parts) {
            _writeParts(el, parts, anchors);
            return;
        }

        // 4) 译文里没有链接文本（无法切分）→ 退回整句替换，链接一并移除
        for (var d = 0; d < anchors.length; d++) {
            if (el.contains(anchors[d])) el.removeChild(anchors[d]);
        }
        for (var n = 0; n < textNodes.length - 1; n++) textNodes[n].nodeValue = '';
        textNodes[textNodes.length - 1].nodeValue = val;
    }

    /* ---------- Pass 1：文本节点整串匹配 ---------- */
    function applyTextNodes(root) {
        if (!document.createTreeWalker) return;
        root = root || document.body;
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode: function (n) {
                return isSkippedNode(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
            }
        });
        var node;
        while ((node = walker.nextNode())) {
            var v = node.nodeValue;
            if (!v) continue;
            var trimmed = v.trim();
            if (!trimmed) continue;
            if (_lang === 'zh') {
                // 切回中文：还原此前被翻译过的文本节点
                var orig = _tcStash.get(node);
                if (orig !== undefined && node.nodeValue !== orig) {
                    node.nodeValue = orig;
                    _tcStash.delete(node);
                }
                continue;
            }
            var hit = _lookup(trimmed);
            if (hit === undefined) continue;
            if (!_tcStash.has(node)) _tcStash.set(node, v);
            node.nodeValue = v.replace(trimmed, hit);
        }
    }

    /* ---------- Pass 2：元素级 textContent 匹配 ----------
     * 处理「一句话被 <b>/<code>/<br> 拆成好几段」的结构：
     * 元素完整 textContent（含 <code> 文本）命中字典 → 整体替换。            */
    var _PASS2_TAGS = 'p, li, h1, h2, h3, h4, h5, h6, div, span, td, th, a, button, label, figcaption, .fig-cap, .note';

    function applyElementContent(root) {
        if (!root || !root.querySelectorAll) return;
        var allEls = root.querySelectorAll(_PASS2_TAGS);
        for (var i = 0; i < allEls.length; i++) {
            var el = allEls[i];
            if (isSkippedEl(el)) continue;
            if (inSkipSubtree(el)) continue;
            var t = el.tagName;
            if (t === 'PRE' || t === 'CODE' || t === 'SCRIPT' || t === 'STYLE' || t === 'SVG') continue;
            if (_lang === 'zh') {
                // 切回中文：整体还原。
                // 注意必须放在"无子元素"判断之前——英文模式下子元素已被删掉，
                // 此时 children.length 为 0，若在这里 continue 就永远还原不回来。
                var orig = el.getAttribute(_ORIG_EL);
                if (orig !== null) {
                    el.innerHTML = orig;
                    el.removeAttribute(_ORIG_EL);
                }
                continue;
            }
            if (!el.children.length) continue;          // 无子元素 → Pass 1 已处理
            var tc = el.textContent;
            if (!tc) continue;
            var trimmedTc = tc.trim();
            if (!trimmedTc) continue;
            var hit = _lookup(trimmedTc);
            if (hit === undefined) continue;
            replaceElementFull(el, hit, _ORIG_EL);
        }
    }

    /* ---------- Pass 3：data-i18n 元素级替换 ---------- */
    function applyDataI18n(root) {
        root = root || document.body;
        if (!root.querySelectorAll) return;
        var els = root.querySelectorAll('[data-i18n]');
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (isSkippedEl(el)) continue;
            if (inSkipSubtree(el)) continue;
            var key = el.getAttribute('data-i18n');
            if (!key) continue;
            if (_lang === 'zh') {
                var orig = el.getAttribute(_ORIG_DI);
                if (orig !== null) {
                    el.innerHTML = orig;
                    el.removeAttribute(_ORIG_DI);
                }
                continue;
            }
            var en = DICT[key] || _lookup(key);
            if (!en) continue;
            replaceElementFull(el, en, _ORIG_DI);
        }
    }

    /* ---------- 属性 ---------- */
    function applyAttrs(root) {
        root = root || document.body;
        if (!root.querySelectorAll) return;
        var els = root.querySelectorAll('[data-i18n-title]');
        for (var i = 0; i < els.length; i++) {
            var k = els[i].getAttribute('data-i18n-title');
            if (!k) continue;
            // ZH 模式下还原原始中文（key 本身就是中文）；EN 模式下用 DICT[k]（英文）
            els[i].title = (_lang === 'zh') ? k : (DICT[k] || k);
        }
        var phs = root.querySelectorAll('[data-i18n-ph]');
        for (var j = 0; j < phs.length; j++) {
            var k2 = phs[j].getAttribute('data-i18n-ph');
            if (!k2) continue;
            phs[j].setAttribute('placeholder', (_lang === 'zh') ? k2 : (DICT[k2] || k2));
        }
    }

    /* ---------- 文档级元信息（<html lang> / <title>） ---------- */
    function translateDocMeta() {
        if (typeof document === 'undefined') return;
        try {
            if (document.documentElement) {
                document.documentElement.setAttribute('lang', _lang === 'en' ? 'en' : 'zh-CN');
            }
        } catch (e) { /* 静默忽略 */ }
        try {
            if (!_origTitle) _origTitle = document.title;
            if (_lang === 'zh') {
                if (document.title !== _origTitle) document.title = _origTitle;
                return;
            }
            var en = DICT[_origTitle] || _lookup(_origTitle);
            if (en && document.title !== en) document.title = en;
        } catch (e) { /* 静默忽略 */ }
    }

    /* ---------- 对外入口 ---------- */
    function applyAll(root) {
        root = root || document.body;
        translateDocMeta();
        applyDataI18n(root);
        applyElementContent(root);
        applyTextNodes(root);
        applyAttrs(root);
    }

    function setLang(l) {
        if (SUPPORTED.indexOf(l) < 0) return;
        _lang = l;
        try { localStorage.setItem(STORAGE_KEY, l); } catch (e) {}
        rebuildMap();
        applyAll();
        syncSwitcher();
        document.documentElement.setAttribute('lang', l === 'en' ? 'en' : 'zh-CN');
        dispatchLangChange();
    }

    function getLang() { return _lang; }

    function syncSwitcher() {
        var btns = document.querySelectorAll('.help-lang-switcher button[data-lang]');
        for (var i = 0; i < btns.length; i++) {
            var b = btns[i];
            if (b.getAttribute('data-lang') === _lang) b.classList.add('active');
            else b.classList.remove('active');
        }
    }

    function bindSwitcher() {
        var btns = document.querySelectorAll('.help-lang-switcher button[data-lang]');
        for (var i = 0; i < btns.length; i++) {
            btns[i].addEventListener('click', function (e) {
                e.preventDefault();
                setLang(this.getAttribute('data-lang'));
            });
        }
    }

    function init() {
        saveZhOrig();   // 先存一份中文原版 innerHTML（供 search / 其它脚本用）
        applyAll();
        bindSwitcher();
        syncSwitcher();
        document.documentElement.setAttribute('lang', _lang === 'en' ? 'en' : 'zh-CN');
    }

    function saveZhOrig() {
        // 给所有 section 留一份"中文原文"备份（不依赖外部脚本）
        var secs = document.querySelectorAll('section');
        for (var i = 0; i < secs.length; i++) {
            var sec = secs[i];
            if (!sec.hasAttribute('data-zh-orig')) {
                sec.setAttribute('data-zh-orig', sec.innerHTML);
            }
        }
        // TOC 链接：存 a.textContent
        var links = document.querySelectorAll('#toc a[href^="#"]');
        for (var j = 0; j < links.length; j++) {
            var li = links[j].parentElement;
            if (li && !li.hasAttribute('data-zh-orig-text')) {
                li.setAttribute('data-zh-orig-text', links[j].textContent);
            }
        }
    }

    function dispatchLangChange() {
        try {
            document.dispatchEvent(new CustomEvent('cp:help:langchange', {
                detail: { lang: _lang }
            }));
        } catch (e) {
            // 旧浏览器：用 createEvent 兜底
            try {
                var ev = document.createEvent('CustomEvent');
                ev.initCustomEvent('cp:help:langchange', false, false, { lang: _lang });
                document.dispatchEvent(ev);
            } catch (e2) { /* 静默忽略 */ }
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.CP_HELP_I18N = {
        /* 按当前语言翻译：中文模式返回原文，英文模式返回译文。
         * 早期实现恒返回 DICT[zh]，导致中文模式下界面里也显示英文文案。 */
        t: function (zh) { return _lang === 'en' ? (DICT[zh] || zh) : zh; },
        getLang: getLang,
        setLang: setLang,
        apply: applyAll,
    };
})();

