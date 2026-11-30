/* ============================================================================
 *  countpal-i18n.js
 *  ----------------------------------------------------------------------------
 *  i18n 工具（zh / en）+ 整页 DOM text node 翻译
 *  ----------------------------------------------------------------------------
 *  设计原则：现有 HTML 代码**完全不动**（不修改任何 .html 的内容/结构），
 *  通过遍历 DOM text node 查表替换，把静态中文 UI 文案切换到英文。
 *
 *  翻译范围：
 *    - 短 UI 文案（按钮、tab 名、panel 标题、状态徽章、modal 标题、菜单项、
 *      列名标签、palette 名、单位等）→ 必须翻译
 *    - 长说明文字（hint / 提示段 / 解释段）→ 保留中文（避免歧义 + 减维护）
 *
 *  实现：整串 text node 匹配（避免子串误伤）
 *
 *  API:
 *    window.CP_I18N.t(key)                       → 当前语言下的字符串
 *    window.CP_I18N.getLang()                    → 'zh' | 'en'
 *    window.CP_I18N.setLang('zh' | 'en')         → 切换 + 持久化 + 广播
 *    window.CP_I18N.onChange(fn)                 → 订阅语言变化
 *    window.CP_I18N.applyTranslations(root?)     → 遍历 DOM 替换 text node
 *    window.CP_I18N.LANG                         → 当前语言
 *
 *  持久化：localStorage.countpal.lang
 *
 *  依赖：无（独立可运行）
 * ========================================================================== */
(function (root) {
    'use strict';

    /* ---------- 字符串表 ----------
     *  key 命名：用 `domain.subname` 形式，便于扩展。
     *  zh / en 镜像：相同 key 集合，未翻译的 key 在 en 中 == zh（保留中文）。
     *  "必须翻译"的 key 集合见下方"翻译覆盖目标"注释。
     * --------------------------------------------------------------------- */
    var STRINGS = {
        zh: {
            /* ===== App 元数据 ===== */
            'app.brand':              'CountPal',
            'app.tagline':            'bulk RNA-seq 计数矩阵查看器',
            'app.title.full':         'Shengnan\'s CountPal — bulk RNA-seq 计数矩阵查看器',
            'app.title.tab1':         'CountPal · ① 数据导入与预处理（独立页）',
            'app.title.tab2':         'CountPal · ② 数据处理（独立页）',
            'app.title.tab3':         'CountPal · ③ 分析（独立页）',
            'app.title.tab4':         'CountPal · ④ 绘图 canvas（独立页）',
            'app.brandSub.tab1':      'bulk RNA-seq 计数矩阵查看器 · ① 数据导入与预处理',
            'app.brandSub.tab2':      'bulk RNA-seq 计数矩阵查看器 · ② 数据处理',
            'app.brandSub.tab3':      'bulk RNA-seq 计数矩阵查看器 · ③ 分析',
            'app.brandSub.tab4':      'bulk RNA-seq 计数矩阵查看器 · ④ 绘图 canvas',
            'app.brandSub.full':      'bulk RNA-seq 计数矩阵查看器 · ① 数据导入与预处理',
            'app.footer':             'CountPal · © 2026 WEI Shengnan',
            'app.dataTableArea':      'CountPal · 数据表格区',

            /* ===== help.html 头部 ===== */
            'help.title':             'CountPal 使用说明 · 在线文档',
            'help.subtitle':          '使用说明 · v1.0',
            'help.startBtn':          '开始使用',
            'help.startHere':         '第一次用？',
            'help.5min':              '5 分钟快速上手',
            'help.workflow':          '使用流程',
            'help.status':            '状态指示',
            'help.intro':             '简介',
            'help.faq':               '常见问题',
            'help.appendixA':         '附录 A · 独立页（standalone）',
            'help.mainToolbar':       '主表格工具栏',
            'help.mainParams':        '主要参数',
            'help.loadCsv':           '选择本地 CSV / 填写 URL；用 Excel 式编辑器对原始表格做清洗。',
            'help.chooseMap':         '选映射源',
            'help.prepMap':           '准备映射文件',
            'help.identifySpecies':   '识别物种',
            'help.shortcuts':         '快捷键 / 通用动作',
            'help.shortcutsTable':    '快捷键速查',
            'help.compare':           '本地 vs 独立页',
            'help.privacy':           '隐私保护：',
            'help.privacy1':          '不会上传',
            'help.privacy2':          '不会改动磁盘上的原文件',
            'help.sidebarTitle':      '📑 Sidebar 布局（与主页面一致）',

            /* ===== Tab 按钮 / Panel 标题（实际 HTML 中 tab label 与 panel h3 同字符串） ===== */
            'panel.import':           '数据导入与预处理',
            'panel.process':          '数据处理',
            'panel.analysis':         '分析',
            'panel.plot':             '绘图 canvas',
            'common.palette':         '色卡',
            'card.dataSource':        '数据源',

            /* ===== 顶部 tabbar / 通用 ===== */
            'common.back':            '◀ 完整版',
            'common.help':            '?',
            'common.unloaded':        '未载入',
            'common.loaded':          '已载入',
            'common.error':           '错误',
            'common.cancel':          '取消',
            'common.close':           '关闭',
            'common.ok':              '确定',
            'common.apply':           '应用',
            'common.restore':         '还原',
            'common.clear':           '清空',
            'common.search':          '搜索',
            'common.paste':           '粘贴',
            'common.download':        '下载',
            'common.all':             '全部',
            'common.none':            '无',
            'common.up':              '上',
            'common.down':            '下',
            'common.left':            '左',
            'common.right':           '右',
            'common.redo':            '重做',
            'common.default':         '默认',
            'common.other':           '其他',
            'common.above':           '上方',
            'common.below':           '下方',
            'common.mainPage':        '主页面',
            'common.standalonePage':  '独立页',
            'common.high':            '高',
            'common.low':             '低',
            'common.four':            '4 个',
            'common.way':             '方式',
            'common.segment':         '段',
            'common.keep':            '保留第',
            'common.hide':            '隐藏',
            'common.hideSingle':      '不显示',
            'common.width':           '宽度',
            'common.height':          '高度',
            'common.lineWidth':       '线宽',
            'common.length':          '长',
            'common.thick':           '粗细',
            'common.position':        '位置',
            'common.way1':            '方式一',
            'common.way2':            '方式二',
            'common.size':            '大小',
            'common.color':           '颜色',
            'common.row':             '行',
            'common.col':             '列',
            'common.check':           '勾选',
            'common.caseSensitive':   '区分大小写',
            'common.dpi':             'DPI',
            'common.unit':            '单位',
            'common.method':          '方式',
            'common.placeholder':     '请输入',

            /* ===== 加载按钮 / URL ===== */
            'src.openFile':           '📂 打开文件…',
            'src.loadUrl':            '加载 URL',
            'src.uploadTitle':        '上传 bulk RNA-seq 计数矩阵（CSV / TSV）',
            'src.uploadCsvTsv':       '上传 CSV / TSV',
            'src.urlHint':            'URL 框填写服务器地址后点击【加载 URL】',
            'src.dropHint':           '把 CSV 拖到此处（或本窗口任意位置）打开',
            'src.notLoaded':          '尚未载入数据',
            'src.urlLoad':            '【加载 URL】载入服务器上的 CSV',
            'src.fileLoad':           '【打开文件…】上传 CSV / TSV',
            'src.fileLoadFull':       '【打开文件…】上传 bulk RNA-seq 计数矩阵（CSV / TSV）',

            /* ===== 动态 status / 提示（countpal.js 运行时设置） ===== */
            'status.noValidData':     '无有效数据',
            'status.colNameMissing':  '未找到列名项',
            'status.lenColClosed':    '已关闭：长度列按普通数值列处理。',
            'status.loadToShowCol':   '加载数据后可显示主列名。',
            'status.noFillChar':      '（无填充字符）',

            /* ===== Panel: 表格编辑器 / 通用 ===== */
            'editor.csvImport':       '导入 CSV',
            'editor.csvExport':       '导出 CSV',
            'editor.rename':          '替换列名（样本名）',
            'editor.renameEllipsis':  '替换列名（样本名）…',
            'editor.colName':         '列名',
            'editor.colCount':        '列数',
            'editor.rowCount':        '数据行数',
            'editor.cellCount':       '单元格总数',
            'editor.raw':             '原始计数',
            'editor.tip1':            'Ctrl+F 查找 · 双击列名编辑 · 右键菜单操作',
            'editor.tip2':            '把 CSV 拖到此处（或本窗口任意位置）打开',

            /* ===== Panel: 数据处理 (Process) ===== */
            'process.transform':      '表达量换算（CPM / TPM / FPKM）',
            'process.cpm':            'CPM',
            'process.tpm':            'TPM',
            'process.fpkm':           'FPKM',
            'process.ensembl2sym':    'Ensembl → Gene Symbol',
            'process.goiFilter':      'GOI 筛选（感兴趣基因）',
            'process.colFilter':      '样本筛选',
            'process.hideLow':        '隐藏低表达行',
            'process.lengthCol':      '基因长度列',
            'process.lengthSkip':     '基因长度列不参与',
            'process.normalize':      '归一化',
            'process.log2':           'log₂(x + 1) 变换',
            'process.zscore':         'z-score',
            'process.gradient':       'Gradient',
            'process.geneSymbol':     'Gene Symbol',
            'process.allNone':        '全不选',
            'process.allSel':         '全选',
            'process.invert':         '反选',
            'process.species':        '物种',
            'process.human':          '人（Human，ENSG…）',
            'process.mouse':          '小鼠（Mouse，ENSMUSG…）',
            'process.biomart':        'biomaRt（Mart）',
            'process.orgdb':          'org.*.eg.db',
            'process.auto':           '自动识别',
            'process.manual':         '手动指定',
            'process.findAnomaly':    '找异常行',
            'process.delEmpty':       '删空行',
            'process.delDup':         '删重复行名',
            'process.delEmpty2':      '删除空行',
            'process.delDup2':        '删除重复行名',
            'process.sort':           '排序',
            'process.byColSum':       '按列总表达量',
            'process.byRowSum':       '按行总表达量',
            'process.searchHint':     '查找',
            'process.totalCol0':      '0 / 0 列',
            'process.trimWs':         '去空格',
            'process.dedupe':         '去重',
            'process.trimEdgeWs':     '去首尾空格',
            'process.dataParam':      '数据参数',
            'process.delim':          '分隔符',
            'process.disabled':       '未启用',
            'process.hideAll':        '全部不显示',
            'process.tableEditor':    '表格编辑器',
            'process.cleanEdit':      '清洗与编辑',
            'process.perPage':        '每页',
            'process.colsPerPage100': '100 列/页',
            'process.colsPerPage200': '200 列/页',
            'process.colsPerPage1000':'1000 列/页',
            'process.prev':           '上一个',
            'process.prevPage':       '上一页',
            'process.next':           '下一个',
            'process.nextPage':       '下一页',
            'process.allLeq':         '各样本列计数都 ≤',
            'process.csvIO':          'CSV 导入导出',
            'process.openFile':       '打开文件…',
            'process.way1Manual':     '方式一 · 手动替换',
            'process.way2Split':      '方式二 · 按分隔符切分',

            /* ===== Modal: 列名替换 ===== */
            'rename.title':           '替换列名（样本名）',
            'rename.curName':         '当前列名',
            'rename.curNameHint':     '当前列名（高亮 = 将保留）',
            'rename.newName':         '新列名（留空 = 不变）',
            'rename.newPreview':      '新列名（预览）',
            'rename.oldName':         '旧列名',
            'rename.fillRight':       '填到右列 →',
            'rename.apply':           '应用替换',
            'rename.clearAll':        '清除全部替换',
            'rename.suffix':          '（Length / 基因长度 等）不参与替换。',

            /* ===== Panel: 分析 (Analysis) ===== */
            'analysis.cluster':       '聚类',
            'analysis.enableClu':     '启用聚类',
            'analysis.palette':       '色卡',
            'analysis.custom':        'Custom（自定义三色）',
            'analysis.rdbu':          'RdBu（红-蓝，pheatmap 默认）',
            'analysis.rdylbu':        'RdYlBu（红-黄-蓝）',
            'analysis.piyg':          'PiYG（粉-绿）',
            'analysis.brbg':          'BrBG（棕-棕绿）',
            'analysis.puor':          'PuOr（紫-橙）',
            'analysis.gnbu':          'GnBu（白-青-蓝）',
            'analysis.ylorrd':        'YlOrRd（黄-橙-红）',
            'analysis.greys':         'Greys（灰度）',
            'analysis.viridis':       'viridis（紫-绿-黄，matplotlib 默认）',
            'analysis.magma':         'magma（黑-紫-黄）',
            'analysis.plasma':        'plasma（紫-粉-黄）',
            'analysis.inferno':       'inferno（黑-红-黄）',
            'analysis.color3':        '三色',
            'analysis.threeColor':    '三色（独立一行，仅在 Custom 时显示）',
            'analysis.lowColor':      '低值色',
            'analysis.midColor':      '中值色',
            'analysis.highColor':     '高值色',
            'analysis.symmHint':      '双向，适合 z-score）',
            'analysis.rightSkew':     '右偏数据更易看出强弱',
            'analysis.linearHint':    '低-中-高三色线性插值（按 z-score 或原始值范围映射）。',
            'analysis.threeColorHint':'低-中-高三色（仅 Custom 时可调）',
            'analysis.stat':          '统计概览',

            /* ===== Panel: 绘图 (Plot) ===== */
            'plot.rowClu':            '行聚类',
            'plot.colClu':            '列聚类',
            'plot.rowCluOut':         '聚类树放在行名外侧',
            'plot.colCluOut':         '聚类树放在列名外侧',
            'plot.identLine':         '聚类树引出',
            'plot.showIdent':         '显示聚类树',
            'plot.threeRow':          '右 / 下 / 左 / 上 / 不显示',
            'plot.sameSide':          '同侧',
            'plot.cellSize':          '格子尺寸 & 边框',
            'plot.cellW':             '格子宽',
            'plot.cellH':             '格子高',
            'plot.border':            '边框',
            'plot.showColName':       '显示列名',
            'plot.showRowName':       '行名',
            'plot.colName':           '列名',
            'plot.zoom':              '重绘',
            'plot.redraw':            '重绘',
            'plot.png':               '下载 PNG',
            'plot.dpiHint':           '下载图像与屏幕显示布局完全一致（行名 / 列名 / gradient / 聚类树 / 树状分支 / 边框），但像素总量会按 DPI 缩放。',
            'plot.kde':               '各占一行，确保 range 滑杆有足够空间',

            /* ===== 主区底部 3 按钮 ===== */
            'main.csv':               '下载 CSV',
            'main.restore':           '还原',
            'main.apply':             '应用',

            /* ===== 主区空数据提示 ===== */
            'main.emptyHint1':        '当前未加载数据。请在 Tab 1【数据源】选择：',
            'main.emptyHint2':        '当前未加载数据。请在左侧【数据源】选择：',
            'main.appliedFmt':        '已应用：{from} → {to}（{rows} 行 × {cols} 列）',
            'main.restoredFmt':       '已还原：{tab} ← {from}（{rows} 行 × {cols} 列）',
            'main.downloadFmt':       '已生成下载：{name}（{rows} 行 × {cols} 列）',

            /* ===== 设置菜单（注入 UI） ===== */
            'settings.title':         '设置',
            'settings.menu.lang':     '语言',
            'lang.zh':                '中文',
            'lang.en':                'English',

            /* ===== 动态 status / hint（运行时 JS 设的字符串；之前未覆盖） ===== */
            'editor.editInfoEmpty':   '编辑器已直接显示在右侧，可在右侧主视图内逐格编辑与清洗。',
            'editor.editInfoNoData':  '加载数据后，右侧主视图会自动出现表格编辑器。',
            'editor.editInfoFmt':     '当前 {rows} 行 × {cols} 列；右侧主视图内可直接像 Excel 一样逐格编辑、删行 / 列、批量清洗。',
            'editor.findResultFmt':   '找到 {n} 个匹配',
            'editor.findNoResult':    '未找到匹配项',
            'editor.findPosFmt':      '第 {i} / {total} 个',
            'editor.findScanningFmt': '逐页扫描中（{page} / {pages} 页）· 已找到 {n} 处',

            /* ===== 编辑器数据窗口分页 ===== */
            'editor.pagerInfoFmt':    '第 {page} / {pages} 页 · 每页 {size} 行 · 共 {rows} 行',

            'rename.renameInfoEmpty': '加载数据后可替换样本列名。',
            'rename.pageInfoFmt':     '第 {page} / {pages} 页 · {cols} 列',
            'rename.noSymbolHint':    '（无可推荐符号）',
            'rename.partFmt':         '第 {i} 段（共 {max} 段）',
            'rename.noMatch':         '没有匹配的列',
            'rename.newNameHint':     '留空 = 保持原名',
            'rename.filledFmt':       '已填 {n} 个新列名（应用后生效）',
            'rename.tipEmpty':        '在右侧输入框填写新列名；留空则保持原名',

            'goi.summaryFmt':         '已选 {n} · 命中 {m} 行',
            'goi.listMoreFmt':        '仅显示前 {max} / {total} 个；用上方搜索框过滤',
            'goi.emptyData':          '尚未载入数据。',
            'goi.noMatch':            '无匹配',

            'sample.emptyData':       '尚未载入数据。',

            'ident.hitsFmt':          '命中 {n} / {m}（无未识别）',
            'ident.hitsWithMissFmt':  '命中 {n} / {m}（未识别：{miss}）',

            'hm.noData':              '无可绘制数据',
            'hm.emptyAfterFilter':    '当前筛选下没有可绘制的行 / 列（请在 Tab 3 设置 GOI / 样本筛选）。',
            'hm.needLoadFirst':       '请先在 Tab 1 载入数据后再绘制热图。',
            'hm.gradHigh':            '高',
            'hm.gradLow':             '低',
            'hm.logScale':            'log₂(x+1)',
            'hm.rawScale':            '原值',
            'hm.zscore':              '行 z-score',
            'hm.zeroOne':             '行 0-1',
            'hm.noNorm':              '不归一化',
            'hm.rowsCluster':         '行聚类',
            'hm.colsCluster':         '列聚类',
            'hm.rowsSort':            '行按总和',
            'hm.colsSort':            '列按总和',
            'hm.keepOrig':            '保持原序',
            'hm.dimFmt':              '{rows} 行 × {cols} 列（{parts}）',

            'url.placeholder':        'CSV 的 URL，如 sample/countpal.csv 或 https://…',

            /* ===== 加载状态 ===== */
            'load.loadedWithName':    '已载入 {name}（{rows} 行 × {cols} 列）',
            'load.loadedAnon':        '已载入（{rows} 行 × {cols} 列）',
            'load.dimensionFmt':      '{rows} 行 × {cols} 列',

            /* ===== 打开文件进度条（右侧主区域） ===== */
            'load.progTitleFmt':      '正在打开：{name}',
            'load.progStageRead':     '读取并解析文件…',
            'load.progStagePrepare':  '整理数据…',
            'load.progStageLayout':   '规范化列布局…',
            'load.progStageSnapshot': '生成快照…',
            'load.progStageDiff':     '计算差异基线…',
            'load.progStageRender':   '渲染表格…',
            'load.progStageEditor':   '初始化表格编辑器…',
            'load.progDetailRowsFmt': '已解析 {rows} 行',
            'load.progBusy':          '正在加载文件，请等待当前文件处理完成',

            /* ===== 基因长度列识别 ===== */
            'len.autoFoundFmt':      '已识别 {n} 列基因长度：{names}；已移到第 2 列，并标记为长度列，TPM / FPKM 会自动使用',
            'len.autoNotFound':      '未找到基因长度列：列名需包含 Length / len / 长度（如 Length、gene_length、基因长度），且整列为非负数字',
            'len.manualFoundFmt':    '已手动指定基因长度列：{names}；已移到第 2 列，并标记为长度列，TPM / FPKM 会自动使用',
            'len.manualNotFound':    '请在下拉框中选择一列作为基因长度列',
            'len.closed':            '已关闭基因长度列：恢复为普通数值列处理，列位置不变',
            'len.appendLoading':     '正在加载{species}基因长度映射…',
            'len.appendDoneFmt':     '已按 ENSG 追加 / 更新“{column}”：匹配 {matched}/{total} 行（{species}），未命中留空',
            'len.appendNoEns':       '未找到可用的 ENSG / ENSMUSG 原始行名，无法追加基因长度列',
            'len.appendLoadFailFmt': '基因长度映射加载失败：{file}',
            'len.appendMapLabel':    '基因长度映射',

            /* ===== 归一化（TPM / FPKM / CPM） ===== */
            'norm.missingLenFmt':    '有 {n} 行缺少有效基因长度（0/空），其 {kind} 保持空白。',
            'norm.okFmt':            '共 {rows} 行 × {cols} 个样本列，各样本独立归一化。',
            'norm.appliedFmt':       '已换算为 {label}（{cols} 个样本列 × {rows} 行）{missing}',
            'norm.missingSuffix':    '；{n} 行长度缺失留空',
            'norm.tpmLabel':         'TPM',
            'norm.fpkmLabel':        'FPKM',
            'norm.dynamicCurrent':   '当前：{rows} 行 × {cols} 个样本列，各样本独立归一化。',

            /* ===== ID 映射（GOI / mapOrder） ===== */
            'map.roundFmt':          '第 {i} 轮',

            /* ===== 数据表分页 / 过滤提示 ===== */
            'table.lowExprFmt':      '已滤除 {n} 行（各样本列均 ≤ {val}）',
            'table.pageInfoFmt':     '第 {page} / {pages} 页 · 显示 {shown} 行 · 匹配 {match} / 全部 {total} 行',
            'table.lowExprSuffix':   ' · 已滤除低表达 {n} 行',
            'table.addedSuffix':     ' · 新增 {n} 行',
            'table.changedSuffix':   ' · {n} 行有变化',

            /* ===== 编辑器（jexcel）右键菜单 / 状态栏 / 解析失败 ===== */
            'editor.insertRowAbove':  '在上方插入行',
            'editor.insertRowBelow':  '在下方插入行',
            'editor.deleteRow':       '删除当前行',
            'editor.copyCell':        '复制单元格',
            'editor.pasteCell':       '粘贴到单元格',
            'editor.clearCell':       '清空单元格',
            'editor.insertColLeft':   '在左侧插入列',
            'editor.insertColRight':  '在右侧插入列',
            'editor.deleteColFmt':    '删除当前列 ({letter})',
            'editor.confirmDelRow':   '确定删除第 {n} 行吗？',
            'editor.confirmDelCol':   '确定删除列 {letter} 吗？',
            'editor.statusDirty':     '{rows} 行 × {cols} 列 · 有未保存的修改',
            'editor.statusClean':     '{rows} 行 × {cols} 列',
            'editor.modifiedDot':     '● 已修改',
            'editor.unmodifiedDot':   '○ 未修改',
            'editor.dirMore':         '多 {n}',
            'editor.dirLess':         '少 {n}',
            'editor.dirMatch':        '一致',
            'editor.suspectTitleFmt': '第 {y} 行：实际 {actual} 个单元格，期望 {expected} 个（{dir}） —— 疑似解析失败',
            'editor.suspectToastFmt': '第 {y} 行疑似解析失败：实际 {actual} 个单元格，期望 {expected} 个（{dir}） ·  {cur} / {total}',
            'editor.suspectFoundFmt': '第 {y} 行疑似解析失败：实际 {actual} 个单元格，期望 {expected} 个（{dir}）',
            'editor.suspectNone':     '未发现疑似解析失败行（所有行列数都等于期望列数）',
            'editor.reparsedFmt':     '已重新解析第 {n} 行：{cells} 个单元格',
            'editor.tabAppliedFmt':   '已更新本 Tab：{rows} 行 × {cols} 列',

            /* ===== filter description paragraphs (sample / GOI) ===== */
            'filter.sampleDesc':      '只保留要参与分析与绘图的样本列；行名 / 基因长度列始终保留。',
            'filter.goiDesc':         '只保留感兴趣的基因对应的行；支持 R 风格列表写法（c("A","B")），并自动匹配别名与带杠写法（PD-L1 ≈ PDL1 ≈ CD274）；允许粘贴数据中不存在的项（仅提示，不报错）。',
            /* --- Tab1 卡片文案（补齐此前遗漏的条目）--- */
            'import.idCardTitle':     '行名与基因标识列',
            'import.idKeepSym':       'Gene Symbol 作行名',
            'import.idKeepId':        'Gene ID 作行名',
            'import.keepRowName':     '保留行名',
            'import.pageSize100':     '100 行/页',
            'import.pageSize200':     '200 行/页',
            'import.pageSize500':     '500 行/页',
            'import.pageSize1000':    '1000 行/页',
            'import.dataLoaded':      '数据已载入',
            'import.edPagerSize':     '编辑器每页装载的行数',
            'import.idCardTip':       '载入时按列名识别两类基因标识：Gene ID（gene_id / Geneid / Ensembl…）与 Gene Symbol（gene_name / symbol…）。表格第 1 列是行名，其余列参与求和 / 换算，所以只能保留一列标识：选中的那列作行名，另一列的值保留在页面内存里（表中不占列），随时可切回。\n\n建议：表里没有基因长度列、要做 TPM / FPKM → 保留 Gene ID（基因长度映射以 ENSG / ENSMUSG 为键）；有长度列或只用 CPM、只比较表达量 → 保留 Gene Symbol。',
            'import.mapCardTip':      '当前第 1 列行名是 Ensembl Gene ID（ENSG… / ENSMUSG…）。页面按行名前缀自动判断物种（人 / 小鼠），也可用上方下拉框手动指定。\n\n勾选下方的映射源即可把命中的行名替换成 Gene Symbol：先勾上的算第 1 轮、后勾上的算第 2 轮；每轮只处理“当前行名仍是 Ensembl ID”的行，第 2 轮专门兜第 1 轮没映射上的。\n\n映射文件由本目录 r/make_symbol_mapping.R 生成，放在 maps/ 下（两列 TSV：ensembl_gene_id ⇥ symbol）；页面需以 http(s):// 方式打开才能读取。\n\n【保留行名】决定映射命中后行名显示为 Gene Symbol 还是保留 Ensembl ID（默认 Symbol）。表格里没有基因长度列时建议选 Ensembl ID：基因长度映射（r/make_gene_length_mapping.R 生成 maps/genelength*.tsv，两列 TSV：ensembl_gene_id ⇥ gene_length）以 Ensembl ID 为键，保留 ID 才查得到表。',
            'import.nameKeepTip':     '映射源命中后，行名保留哪一个：\n· Gene Symbol（默认）：命中行显示 Symbol，未命中行保留 Ensembl ID；同一 Symbol 对应多个 ID 时显示为“Symbol (ID)”。\n· Ensembl ID：所有行一律保留原始 ENSG/ENSMUSG，不替换。\n\n建议：表格里没有基因长度列（要做 TPM / FPKM）时选 Ensembl ID —— 基因长度映射文件以 Ensembl ID 为键。',

            /* ===== rename modal description & hints ===== */
            'rename.modalDesc':       '两种方式可任选其一，结果都汇总到"右列新名"再统一应用替换。第 1 列（行名）和基因长度列（Length / 基因长度 等）不参与替换。\n应用后表头显示新列名，搜索按新列名匹配；用旧列名搜索同样能命中该列，\n并在该列表头下方以小字注明"原名 … 匹配"。替换以原始列名为键记忆，重新加载数据后仍会自动重放。',
            'rename.delimHint':       '按分隔符切分每个列名，只保留指定段作为新名；切分后段数不足的列保持原名。 基因长度列不参与。',

            /* ===== future / placeholder timeline card ===== */
            'future.title':           '预留 · 未来新增分析功能',
            'future.descLead':        '此处预留后续扩展位 —— 拟支持（按当前实现排序）：',
            'future.bullet1':         '· 差异表达分析（DESeq2 / edgeR 风格）',
            'future.bullet2':         '· 富集分析（GO / KEGG）',
            'future.bullet3':         '· 样本相关性 / PCA / t-SNE',
            'future.bullet4':         '· 自定义公式与衍生指标',
            'future.note':            '扩展将以独立 JS 文件（countpal-analysis.js）累加，不影响现有逻辑。',

            /* ===== standalone pages ===== */
            'standalone.backTitle':   '返回 4-Tab 完整版（同 Tab）',

            /* ===== row-editor.html (independent row text editor) ===== */
            'rowedit.title':          '编辑行文本 · CountPal',
            'rowedit.heading':        '编辑行文本并重新解析',
            'rowedit.subtitleIdle':   '等待主窗口输入…',
            'rowedit.subtitleClosed': '未连接到主窗口，已自动关闭',
            'rowedit.help1':          '按 Tab 分隔每个单元格；空行也可以正常解析。 小提示：Ctrl+Enter 立即应用并关闭。',
            'rowedit.help2Lead':      '小提示：',
            'rowedit.help2Trail':     '立即应用并关闭。',
            'rowedit.placeholder':    '按 Tab 键分隔每列文本…',
            'rowedit.previewLabel':   '解析预览：',
            'rowedit.cancelBtn':      '取消',
            'rowedit.applyBtn':       '重新解析并替换',
            'rowedit.kbdHint':        'Esc 关闭 · Ctrl+Enter 应用',
            'rowedit.rowLoadedFmt':   '第 {n} 行（共 {cells} 个单元格）',
            'rowedit.colNamesLabel':  '列名：',
            'rowedit.colEmpty':       '(空)',
            'rowedit.previewFmt':     '{cells} 个单元格（按 Tab 分隔） · 共 {len} 字符',

            /* ===== common short labels ===== */
            'common.widthShort':      '宽',
            'common.lengthShort':     '长',
            'common.thickShort':      '粗',
            'common.labelSegment':    '段',

            /* ===== specific paragraphs ===== */
            'common.subDragCSV':      '也可以直接把 CSV 拖到本窗口任意位置打开。',
            'common.filterSampleAd':  '不存在的样本名不会报错，只在卡片底部小提示中列出。',
            'common.filterGOIAd':     '不存在的基因不会报错，只在卡片底部小提示中列出。',
            'common.lblLowExprLead':  '各样本列计数都 ≤',
            'common.lblLowExprTrail': ' 的行隐藏',

            /* ===== panel sub-headers (with info icon "?") ===== */
            'panel.rowName?':        '行名?',
            'panel.colName?':        '列名?',
            'panel.download?':       '下载?',
            'panel.cluster?':        '聚类?',
            'panel.sampleFilter?':   '样本筛选?',
            'panel.geneLengthCol?':  '基因长度列?',
            'panel.cleanEdit?':      '清洗与编辑?',
            'panel.cellSizeBorder?': '格子尺寸 & 边框?',
            'panel.goiFilter?':      'GOI 筛选（感兴趣基因）?',
            'panel.exprNorm?':       '表达量换算（CPM / TPM / FPKM）?',

            /* ===== toast / runtime messages ===== */
            // editor (countpal-edit.js)
            'editor.switchedToRaw':   '已切回"原始计数"，编辑器里改的是真实数值（应用后可在左侧重新选择换算）',
            'editor.initFailFmt':     '编辑器初始化失败：{msg}',
            'editor.notOpen':         '编辑器未打开',
            'editor.tableEmpty':      '表格为空，无法应用',
            'editor.restored':        '已还原到初始状态',
            'editor.notInitialized':  '编辑器未初始化',
            'editor.invalidRow':      '无效的行号',
            'editor.rowWinBlocked':   '无法打开行编辑器窗口（可能被浏览器拦截）',
            'editor.noEmptyRows':     '没有空行',
            'editor.delEmptyFmt':     '已删除 {n} 行空行',
            'editor.noDupNames':      '没有重复行名',
            'editor.delDupFmt':       '已删除 {n} 行重复',
            'editor.noTrim':          '没有需要清理的首尾空格',
            'editor.trimFmt':         '已清理首尾空格：{n} 个单元格',
            // rename (countpal-rename.js)
            'rename.noDataToRename':  '请先加载数据，再替换列名',
            'rename.nothingToClear':  '当前没有列名替换可清除',
            'rename.clearedFmt':      '已清除 {n} 个列名替换，恢复原始列名',
            'rename.noDelim':         '请先输入分隔符',
            'rename.delimNothing':    '按分隔符切分后没有可写入草稿的内容',
            'rename.delimAppliedFmt': '已按分隔符"{delim}"提取第 {part} 段，共 {n} 列 → 草稿已更新',
            'rename.draftEmptyExport':'草稿为空，没有可导出的新列名（先在右列填新名或用方式二填到右列）',
            'rename.csvEmpty':         'CSV 内容为空',
            'rename.csvParseFailFmt':  'CSV 解析失败：{msg}',
            'norm.needGeneLen':        'TPM / FPKM 需要基因长度列：请在上方【基因长度列】卡片里勾选「自动识别」或「手动指定」一列。',
            // normalize formula tooltips
            'norm.cpmDesc':           'CPM = count ÷ 本样本全部 count 之和 × 10⁶。只消除测序深度差异，不校正基因长度。',
            'norm.tpmDesc':           'TPM = 该基因每千碱基读数 ÷ 本样本全部每千碱基读数之和 × 10⁶。基因越长、count 相同时 TPM 越低；样本内各基因 TPM 之和 ≈ 10⁶，跨样本可直接比较。',
            'norm.fpkmDesc':          'FPKM = count ÷（基因长度/1000）÷（本样本总 count/10⁶）。',
            'norm.curLenColFmt':      '当前长度列：{name}',
            'norm.curLenColOK':       '（识别为长度列）',
            'norm.curLenColFail':     '（未被识别为长度列，请确认单位是 bp）',
            'norm.curLenColNone':     '当前长度列：未选择 —— 请在上方【基因长度列】卡片里勾选「自动识别」或「手动指定」一列',
            'rename.exportedFmt':     '已导出 {n} 个新列名到 CSV',
            'rename.readFileFailed':  '读取文件失败',
            // analysis-tab3 / tab4
            'analysis.loadDataForGoi':    '请先载入数据再设置 GOI',
            'analysis.loadDataForSample': '请先载入数据再筛选样本',
            'analysis.allRestored':       '已恢复默认（全选）',
            'analysis.cleared':           '样本已清空',
            'analysis.clearedNotice':    '已清空：所有样本列已从主表 / 热图中移除',
            'analysis.samplesAppliedFmt': '样本已应用：保留 {n} 列',
            'analysis.samplesMissFmt':    '样本已应用：保留 {n} 列，{miss} 个未在数据中找到',
            'analysis.noHeatmapData':     '当前没有可导出的热图数据',
            'analysis.exportFail':        '导出失败：canvas → blob 失败',
            'analysis.exportDpiReduced':  '矩阵较大，导出分辨率已自动降为 {dpi} dpi',
            // normalize / mapping
            'norm.switchedBackToRaw': '数据已更新，但新数据没有可用的基因长度列，已自动切回"原始计数"。',
            'mapping.loadFailFmt':    '加载 {label}（{file}）失败：{msg}\n{hint}',
            'mapping.fileProtoHint': 'file:// 方式读不到同目录文件，请用 http://localhost（或 CodeBuddy 内置预览）打开本页。',
            'mapping.filePlaceFmt':  '请把 {file} 与本页 index.html 同目录（可运行同目录 make_symbol_mapping.R 生成）。',
            'mapping.manualSpFmt':   '已手动指定 {label}（{id}）',
            'mapping.autoSpFmt':     '自动识别：{label}（{id}）',
            'mapping.spUnknown':     '未能识别物种（前缀不是 ENSG/ENSMUSG？），请在下拉框手动选择。',
            'mapping.keepSymbolHint': '映射命中后行名显示为 Gene Symbol（未命中行保留 Ensembl ID）',
            'mapping.keepEnsHint':    '已保留 Ensembl ID —— 没有基因长度列时推荐此模式（基因长度映射以 ID 为键）',
            'mapping.statusOkFmt':    '✓ 已加载 {n} 条（{file}）',
            'mapping.statusFailFmt':  '✗ 读取失败（{file}）',
            'mapping.statusIdleFmt':  '尚未读取 —— 勾选后自动读取 {file}',
            'mapping.statusNoSp':     '尚未确定物种，请先在上方选择「人 / 小鼠」',
            'mapping.statusTitleFmt': '当前状态：{line}',
            // main (apply / download / unknown tab / restore)
            'main.unknownTabFmt':    '未知 tab：{name}',
            'main.lastTab':          '已是最后一个 tab，无下一个 tab 可应用',
            'main.noRowsToApply':    '尚无数据，无法应用',
            'main.noRowsOrCols':     '筛选后没有可发送的行或样本列，请调整当前 Tab 的条件',
            'main.noRowsToDownload': '尚无数据可下载',
            'main.noSnapImport':     '尚未载入原始数据，无法还原',
            'main.noSnapFmt':        '尚未应用 {prev} 的数据，无法还原',
            'main.restoreToImport':  '还原到最初载入的 CSV',
            'main.restoreToFmt':     '还原到上次接收的 {prev} 数据',
            'main.noSnapTipImport':  '尚未载入原始数据',
            'main.noSnapTipFmt':     '尚未应用 {prev} 的数据',
            'main.lastTabNoTarget':  '已是最后一个 tab，无可应用的目标',
            'main.applyFmt':        '把当前数据应用到 {next} 并跳转',
            'main.labelOriginalCsv': '最初载入的 CSV',
            'main.labelSnapFmt':     '{prev} 上次应用的数据',
            // tab labels
            'tab.tabImport':        '数据导入与预处理',
            'tab.tabProcess':       '数据处理',
            'tab.tabAnalysis':      '分析',
            'tab.tabPlot':          '绘图',
            // layout auto-length note
            'layout.idReplaceFmt':    '已用“{sym}”作行名，并删除 Gene id 列“{id}”',
            'layout.idReplaceDupFmt':'；{n} 行重名已自动附上 Gene id 区分（如 {sample}）',
            'layout.dupOnlyFmt':      '第 1 列“{sym}”有 {n} 行重名，已自动区分（如 {sample}）',
            'layout.autoOnFmt':       '自动识别：{list}',
            'layout.autoOffHint':     '未找到长度列（列名需含 Length / len / 长度，且整列为非负数字）。',
            // 行名与基因标识列卡片（Tab 1）
            'idcol.bothLenOff':        '两类列都在，且表里有基因长度列（自动识别到，但当前未启用）：要用 TPM / FPKM 请到 Tab 2 打开【自动识别】；只用 CPM、只比较表达量则保留 Gene Symbol。',
            'idcol.bothWithLen':       '两类列都在，长度列也已识别：TPM / FPKM 可直接使用，行名保留 Gene Symbol 更易读。',
            'idcol.bothNoLen':         '两类列都在，但表里没有基因长度列：要用 TPM / FPKM 时建议保留 Gene ID（基因长度映射以 ENSG 为键）；只用 CPM、只比较表达量则保留 Gene Symbol。',
            'idcol.symOnly':           '表里只有 Gene Symbol 列（无 Gene ID）：行名已用 Symbol；若需按 Ensembl ID 查基因长度，请换用仍带 Gene ID 列的原始文件。',
            'idcol.idOnly':            '表里只有 Gene ID 列：行名已用 Gene ID；需要 Symbol 时可在 Tab 2 用 biomaRt / org.*.eg.db 映射文件替换。',
            'idcol.none':              '未检测到 Gene ID / Gene Symbol 列，行名使用第 1 列原值。',
            'idcol.dupFmt':            '；{n} 行重名已自动附上另一列标识区分（如 {sample}）',
            'idcol.switchedFmt':       '行名已改为“{name}”。',
            'idcol.switchUnavailable': '该列数据已不可用（行数已变化），请重新载入数据后再切换。',
            'idcol.manualEdited':      '（注意：表格里的行名已被手动改过，与上面两列不一致；重新勾选任一列会覆盖当前行名）',
            'layout.manualOnFmt':     '手动指定：{list}',
            'layout.manualOffHint':   '手动指定：请从右侧下拉框选择一列作为基因长度列。',
            'layout.manualOptionNone':'— 请选择长度列 —',
            'layout.manualOptionFmt': '{name}（第 {c} 列{tag}）',
            'layout.manualTagSelected': '，已选',
            'layout.manualTagAuto':     '，识别为长度列',
            // loader / table / editor misc
            'loader.detectedChangeFmt': '检测到变化：新增 {add} 行，{chg} 行有单元格数值变化',
            'loader.readFileFailFmt':   '读取文件失败：{msg}',
            'loader.emptyOrBadCsv':     '文件为空或无法解析',
            'loader.noDataRows':        '表头以下没有数据行',
            'loader.needUrl':           '请填写数据源 URL',
            'loader.urlFailFmt':        'URL 加载失败：{msg}\n若以 file:// 双击打开或被 CORS 拦截，请改用【打开文件…】。',
            'table.rowsOver5k':         '行数超过 5000，已自动改用 2000/页 以保持流畅',
            'editor.csvDownloaded':     'CSV 已下载',
            // goi filter notice + goi toast
            'goi.cleared':          'GOI 已清空',
            'goi.appliedAllFmt':    'GOI 已应用：共 {n} 个',
            'goi.appliedMissFmt':   'GOI 已应用：{hit} 个命中，{miss} 个未在数据中找到',
            'goi.notFoundLabelFmt': '以下 {n} 个未在数据中找到：',
            'goi.notFoundTruncFmt': '…等 {n} 个',
            'goi.aliasHintFmt':     '{name}（同义名：{aliases}）',
            'goi.ambiguousFmt':     '{name} 匹配到多个：{cands}（请写更精确的名字）',
            // rename / misc
            'rename.nothingToApply': '没有可应用的替换',
            'rename.nothingNewName': '没有填写任何新列名，列名保持原样。',
            'rename.noRenameSet':    '未设置列名替换。',
            'rename.appliedNFmt':    '已替换 {n} 个列名。',
            'rename.draftFilledFmt':'已填 {n} 个新列名（应用后生效）',
            'rename.draftBlankHint':'在右侧输入框填写新列名；留空则保持原名',
            'rename.colTitleFmt':    '当前列名：{cur}\n原始列名：{base}',
            'rename.colTitleNewFmt': '当前：{cur}\n原始：{base}',
            'rename.delimEmptyTitle':'请在上方输入分隔符，或从右侧<b>「推荐符号」</b>下拉选择。',
            'rename.delimSampleFmt': '示例列名：{x}',
            'rename.matchFmt':       '匹配并设置 {n} 列',
            'rename.clearFmt':       '清空 {n} 列',
            'rename.unmatchedFmt':   '未匹配 {n} 行（已忽略）',
            'common.delimJoin':      '，',
            'common.dunhao':         '、',
            'common.noMatch':        '无匹配',
            'common.colCountFmt':    '{v} / {t} 列',
            'common.colCountFmt2':   '{v} / {t} columns',
            'common.colCountFmt3':   '{v} / {t}',
            // table 表格标签 / title
            'len.geneLenColShort': '长度',
            'len.geneLenColTitle': '基因长度列',
            'len.geneLenColHint':  '（基因长度列）',
            'len.genLenColNote':   '（{col} 已识别为基因长度列，不会被热图过滤影响）',

            /* ============================================================
             * HTML 属性文案（title / placeholder / aria-label / data-tt）
             * 这些 key 的 **value 就是 index.html 里的中文原文**，
             * 引擎按整串匹配（data-tt 走空白归一化）→ 必须一字不差。
             * ============================================================ */
            'common.helpTitle':        '使用说明',
            'common.dataReady':        '数据已就绪',
            'step.1':                  '第 1 步',
            'step.2':                  '第 2 步',
            'step.1Always':            '第 1 步 · 始终启用',
            'step.3Ensembl':           '第 3 步 · 仅 Ensembl 表显示',
            'step.4Norm':              '第 4 步 · 表达量换算',
            'step.1Sample':            '第 1 步 · 样本',
            'step.2Goi':               '第 2 步 · GOI',
            'step.3Plus':              '第 3+ 步 · 预留扩展',

            /* ---- Tab 1 ---- */
            'tip.openFile':            '打开本机任意 CSV 文件（测试时可选择 sample/countpal.csv）',
            'tip.sourceUrl':           '服务器上 CSV 的 URL：同源相对/绝对地址或完整 http(s) 地址',
            'tip.dropZone':            '把 CSV 文件拖放到此窗口任意位置打开',
            'tt.cleanEditor':          '表格编辑器已直接显示在右侧主视图，可逐格编辑、删行列、批量清洗：\n\n① 选区：单击选格、拖拽框选、Shift+点击扩展；点行号 / 列标选整行整列；左上角方块全选（Ctrl+A）。\n② 导航：方向键移动（Shift 扩展、Ctrl 到首/末）、Enter↓、Tab→、Home/End、PageUp/PageDown。\n③ 编辑：直接打字即替换内容；双击或 F2 在原地编辑；fx 编辑栏可改内容（选中多格时批量写入）。\n④ 剪贴板：Ctrl+C / X / V，与 Excel 之间直接互粘（TSV）；Delete 清空选区。\n⑤ 填充：Ctrl+D 向下填充、Ctrl+R 向右填充，或拖选区右下角的填充柄。\n⑥ 行列：插入行↑/↓、插入列←、删除行 / 列（也可右键菜单）。\n⑦ 右键菜单：在任意行上右键可选择【编辑行文本并重新解析】，针对解析失败的行编辑原始文本后重新按制表符分割。\n⑧ 历史：Ctrl+Z 撤销、Ctrl+Y / Ctrl+Shift+Z 重做；【还原】整体放弃全部修改。\n⑨ 批量清洗：【删空行】、【删重复行名】、【去首尾空格】。\n⑩ 【应用】写回主表格（排序 / 过滤 / 换算 / 列总和立即重算），【下载 CSV】直接保存结果。\n\n注意：编辑只改浏览器内的这份数据，不会改动磁盘上的原文件。',

            /* ---- Tab 2 ---- */
            'tt.geneLenCol':           '选定后该列会自动放到第 2 列，不参与列总和；TPM / FPKM 会自动使用它。\n\n· 自动识别：按列名（Length / len / 长度）且整列为非负数字自动识别。\n· 手动指定：从下拉框中选一列（列名不要求含 Length，但该列内容应是基因长度，单位 bp）。\n· Append：按原始 ENSG / ENSMUSG 行名从对应物种映射表追加一列，未命中留空；物种与下方映射卡片共用。\n· 三种模式互斥；都不勾则不使用基因长度列。',
            'tt.appendLen':            '按原始 ENSG / ENSMUSG 行名查询对应物种的 genelength TSV，追加 gene_length 列并移到第 2 列。自动识别物种，也可手动选择；未命中留空。',
            'html.appendLenLabel':     'Append 基因长度列',
            'tt.autoLen':              '开启后自动识别：列名含 Length / len / 长度（如 Length、Length (bp)、gene length、gene_length、基因长度），且整列都是非负数字。识别结果按列名记忆。',
            'tt.manualLen':            '开启后从下拉框手动选一列作为基因长度列。列名不要求含 Length，但内容应为非负数字。',
            'tt.renameBtn':            '打开窗口替换样本列名：左列显示当前列名，右列填新列名，留空则保持原名（行名列 / 第 1 列不参与）。应用后表头显示新列名，搜索按新列名匹配；用旧列名搜索也能命中该列，并在该列表头下方以小字注明“原名 … 匹配”。替换以原始列名为键记忆。',
            'tt.mapCard':              '当前第 1 列行名是 Ensembl Gene ID（ENSG… / ENSMUSG…）。页面按行名前缀自动判断物种（人 / 小鼠），也可用上方下拉框手动指定。\n\n勾选下方的映射源即可把命中的行名替换成 Gene Symbol：先勾上的算第 1 轮、后勾上的算第 2 轮；每轮只处理“当前行名仍是 Ensembl ID”的行，第 2 轮专门兜第 1 轮没映射上的。\n\n映射文件由本目录 r/make_symbol_mapping.R 生成，放在 maps/ 下（两列 TSV：ensembl_gene_id ⇥ symbol）；页面需以 http(s):// 方式打开才能读取。',
            'tt.species':              '按行名前缀自动识别：ENSG… = 人，ENSMUSG… = 小鼠。识别错误时可在此手动指定；选“自动识别”后每次载入数据都会重新判断。',
            'tip.mapHit':              '本轮匹配到并已替换为 Gene Symbol 的行数',
            'tt.normCard':             '换算只改样本（计数）列；行名列与基因长度列保持原值。\n\n分母（库大小 / 转录本总量）始终用全部基因行（含全 0 行与低表达行）：全 0 行计数为 0，不贡献任何库大小；低表达行也是真实文库读数，若先剔除会让各样本归一化分母偏小、数值系统性偏高，故不建议在换算前过滤。若只想查看有表达的基因，请勾选下方【隐藏低表达行】做展示过滤即可（不影响已换算的数据与下载）。\n\nCPM = count ÷ 本样本全部 count 之和 × 10⁶。只消除测序深度差异，不校正基因长度。\nTPM = 该基因每千碱基读数 ÷ 本样本全部每千碱基读数之和 × 10⁶\nFPKM = count ÷（基因长度/1000）÷（本样本总 count/10⁶）',
            'tt.normRaw':              '保持原始 count 计数，不做任何换算',
            'tt.normCpm':              'counts per million：count ÷ 本样本总 count × 10⁶。只消除测序深度差异，不需要长度列。',
            'tt.normTpm':              'transcripts per million：先按转录本长度折算再归一到每百万（样本内 TPM 之和 ≈ 10⁶）。需要基因长度列。',
            'tt.normFpkm':             'fragments per kilobase per million：count ÷（长度/1000）÷（本样本总 count/10⁶）。需要基因长度列。',
            'tt.lowExpr':              '把“所有样本（计数）列都不超过右侧数值”的行隐藏。默认 0 = 只去掉整行全为 0（未表达）的基因；阈值调大可进一步滤掉极低表达 —— 只要任一样本计数超过阈值就保留。基因长度列不参与判断。换算为 CPM / TPM / FPKM 后阈值按换算值判断（例如只保留 ≥1 CPM 的行可输入 1）。',
            'tt.lowExprVal':           '去除“所有样本列都 ≤ 此值”的行。默认 0 = 去掉整行全为 0（未表达）的行；对 row counts 想进一步滤掉极低表达可试 1 / 5 / 10（值越大滤掉越多）。基因长度列（Length 等）不参与判断。换算为 CPM / TPM / FPKM 后此处按换算后的数值过滤。',
            'norm.cardTtBase':         '换算只改样本（计数）列；行名列与基因长度列保持原值。\n\n分母（库大小 / 转录本总量）始终用全部基因行（含全 0 行与低表达行）：全 0 行计数为 0，不贡献任何库大小；低表达行也是真实文库读数，若先剔除会让各样本归一化分母偏小、数值系统性偏高，故不建议在换算前过滤。若只想查看有表达的基因，请勾选下方【隐藏低表达行】做展示过滤即可（不影响已换算的数据与下载）。',

            /* ---- Tab 3 ---- */
            'tt.sampleFilter':         '按需保留要参与分析 / 绘图的样本列。取消勾选的列同时从主表与热图中移除（行名 / 基因长度列始终保留）。\n\n两种方式任选其一（卡片右上角小开关切换）：\n  · 粘贴：在文本框里粘贴样本名（每行一个，或用 逗号 / 空格 / Tab / 换行 分隔），点【应用】或失焦后自动生效\n  · 勾选：直接勾选 / 取消要保留的列（顶部搜索框可过滤，工具栏提供全选 / 全不选 / 反选）\n\n大小写不敏感；不存在的样本名不会报错，只会在卡片底部小提示里列出。\n\n全选 = 不过滤；与 Tab 2 的【替换列名】叠加显示新列名；样本筛选只在当前 session 生效，重新加载数据后恢复默认（全选）。',
            'al.sampleMode':           '样本录入方式',
            'tip.pasteSample':         '粘贴样本名：每行一个，或用 逗号 / 全角逗号 / 空格 / Tab / 换行 分隔',
            'ph.sampleListText':       '每行一个样本名；分隔符混用均合法（逗号 / ， / 空格 / Tab / 换行）：\nWT_1\nWT_2 KO_1 KO_2\nTreatA, TreatB \n粘贴后再点【应用】或失焦即可',
            'ph.sampleSearch':         '搜索样本名（实时过滤）',
            'tip.sampleAll':           '勾选当前可见的全部样本列',
            'tip.sampleNone':          '取消勾选当前可见的全部样本列',
            'tip.sampleInvert':        '把当前可见样本列的勾选状态取反',
            'tip.sampleList':          '取消勾选 = 该列从主表与热图中移除',
            'tip.filterApply':         '应用当前面板的录入（粘贴内容 或 勾选结果）',
            'tip.filterClear':         '清空筛选，恢复默认（全选）',
            'tt.goiFilter':            '粘贴感兴趣基因（GOI）列表，只显示这些基因对应的行，未命中行被隐藏。\n\n两种方式任选其一（卡片右上角小开关切换）：\n  · 粘贴：在文本框里粘贴基因名（每行一个，或用 逗号 / 全角逗号 / 空格 / Tab / 换行 分隔），点【应用】或失焦后自动生效\n  · 勾选：直接勾选数据中已有的行名（顶部搜索框可过滤，工具栏提供全选 / 全不选 / 反选）\n\n分隔符混用都合法，也支持 R 风格写法：\n  · "GENE1","GENE2"\n  · ("GENE1","GENE2")\n  · c("GENE1","GENE2")\n\n名称匹配依次尝试三种方式：\n  · 忽略大小写：cd274 = CD274\n  · 忽略横杠 / 空格 / 下划线：PD-L1 = PDL1 = pdl 1，IL-6 = IL6\n  · 别名对照表：PDL1 = CD274（PD-L1、B7-H1…），OCT4 = POU5F1，CD105 = ENG，CD90 = THY1，CD73 = NT5E\n    对照表在 js/countpal-gene-aliases.js，可自行增删；两个方向都能搜到（输别名找到官方符号，反之亦然）\n\n大小写不敏感；不存在的基因不会报错，只会在卡片底部小提示里列出。\n\n与样本筛选叠加：先做样本筛选，再做 GOI 筛选。\n\n清空 GOI 列表 = 不过滤。',
            'al.goiMode':              'GOI 录入方式',
            'tip.pasteGoi':            '粘贴感兴趣基因：每行一个，或用 逗号 / 全角逗号 / 空格 / Tab / 换行 分隔；也支持 R 风格写法 c("A","B")',
            'ph.goiText':              '每行一个 GOI；分隔符混用均合法（逗号 / ， / 空格 / Tab / 换行）：\nBRCA1\nTP53\nEGFR, MYC\nGATA1 GATA2 GATA3\n也支持 R 写法：c("PDL1","IL-6")\n粘贴后再点【应用】或失焦即可',
            'ph.goiListSearch':        '搜索基因名（实时过滤）',
            'tip.goiAll':              '勾选当前可见的全部基因行',
            'tip.goiNone':             '取消勾选当前可见的全部基因行',
            'tip.goiInvert':           '把当前可见基因行的勾选状态取反',
            'tip.goiList':             '勾选 / 取消会与粘贴面板双向同步',
            'tip.goiClear':            '清空 GOI 列表 = 不过滤',
            'analysis.futureHint':     '扩展将以独立 JS 文件（countpal-analysis.js）累加，不影响现有逻辑。',

            /* ---- Tab 4 ---- */
            'tip.hmLog':               '对数值做 log₂(x + 1) 变换后再上色；右偏数据更易看出强弱',
            'tip.hmNormZ':             '把每行减去行均值并除以行标准差（z-score），便于比较同一基因在样本间的相对强弱',
            'tip.hmNorm01':            '把每行最小值映射为 0，最大值映射为 1（min-max）',
            'tip.hmNormNone':          '不归一化，按原值大小上色',
            'tip.hmSortRows':          '按总表达量（各行之和）排序，热值高的行靠近顶部；关闭 = 按当前主表顺序',
            'tip.hmSortCols':          '按总表达量（各列之和）排序，热值高的列排在前面；关闭 = 保持 Tab3 里从左到右的顺序（与「列顺序调整」的「顺序来源」联动）',
            /* --- 行 / 列顺序调整（拖拽调序卡片）---
             * 这些 key 的 value 就是 index.html 里的中文原文，引擎按整串匹配 */
            'hm.rowOrderCard':         '行顺序调整',
            'hm.colOrderCard':         '列顺序调整',
            'hm.rowOrderMode':         '行的顺序来源',
            'hm.colOrderMode':         '列的顺序来源',
            'hm.rowOrderReset':        '丢弃手动顺序，回到 Tab3 的原始顺序',
            'hm.colOrderReset':        '丢弃手动顺序，回到 Tab3 从左到右的顺序',
            'hm.orderSrcLabel':        '顺序来源',
            'hm.orderSrcOrig':         '原始顺序（Tab3）',
            'hm.orderSrcSum':          '按总表达量',
            'hm.orderSrcManual':       '手动拖拽',
            'hm.resetBtn':             '重置',
            'hm.rowOrderTip':          '调整热图里各行的先后顺序。\n\n· 开启「行聚类」时本卡片会自动隐藏（此时顺序由聚类决定）；取消勾选行聚类后卡片重新出现。\n\n· 顺序来源：原始顺序 = Tab3 里 GOI 的命中顺序；按总表达量 = 总表达量高的行排在前面；手动拖拽 = 直接拖动下面的列表。\n\n· 按住列表项拖动即可重新排序，松手后热图立即更新。',
            'hm.colOrderTip':          '调整热图里各列（样本）的先后顺序。\n\n· 开启「列聚类」时本卡片会自动隐藏（此时顺序由聚类决定）；取消勾选列聚类后卡片重新出现。\n\n· 顺序来源：原始顺序 = Tab3 表格里从左到右的顺序；按总表达量 = 总表达量高的列排在前面；手动拖拽 = 直接拖动下面的列表。\n\n· 按住列表项拖动即可重新排序，松手后热图立即更新。',
            'hm.orderListCount':       '共 {n} 项',
            'hm.orderListTruncated':   '共 {total} 项，仅显示前 {n} 项',
            'tip.hmBorderOn':          '是否显示格子之间的细线',
            'tip.hmBorderColor':       '边框颜色',
            'tip.hmPaletteLabel':      '选择色卡；选 Custom 时下方弹出三色配色',
            'tip.hmPalette':           '选择 gradient 色卡；选 Custom 时才显示三色配色',
            'label.hmPalDiverging':    '—— Diverging（双向，适合 z-score）——',
            'label.hmPalSequential':   '—— Sequential（顺序，perceptually uniform）——',
            'tip.hmGradW':             'gradient 条宽度（垂直条 = 水平宽度，水平条 = 垂直厚度）；0 = 默认 12px',
            'ph.hmGradW':              '0=默认12',
            'tip.hmGradH':             'gradient 条长度（垂直条 = 沿热图高度，水平条 = 沿热图宽度）；0 = 自动 = 与矩阵对应维度等长',
            'ph.hmGradH':              '0=自动',
            'tip.hmColLabelsOn':       '是否显示每列（样本）的名字',
            'ph.hmRowIdent':           '每行一个基因名（也支持英文逗号 / 空格分隔）…',
            'tip.hmClusterToggle':     '在 z-score 矩阵上做 1-Pearson + average linkage 层次聚类；与「按总表达量排序」互斥时聚类优先',
            'tip.hmRowClusterOn':      '是否绘制行聚类的真实树状分支',
            'tip.hmRowClusterPos':     '行聚类树放在主矩形的哪一侧（左 / 右）',
            'tip.hmRowClusterW':       '行聚类树占据的横向宽度（CSS px）',
            'tip.hmRowClusterThick':   '行聚类树描边粗细（CSS px）',
            'tip.hmRowClusterOutside': '把行聚类树移到行名的更外侧（默认聚类树紧贴主体；勾选后行名紧贴主体）',
            'tip.hmColClusterOn':      '是否绘制列聚类的真实树状分支',
            'tip.hmColClusterPos':     '列聚类树放在主矩形的哪一侧（上 / 下）',
            'tip.hmColClusterH':       '列聚类树占据的纵向高度（CSS px）',
            'tip.hmColClusterThick':   '列聚类树描边粗细（CSS px）',
            'tip.hmColClusterOutside': '把列聚类树移到列名的更外侧（默认聚类树紧贴主体；勾选后列名紧贴主体）',
            'tip.hmDraw':              '按当前参数重绘热图',
            'tip.hmDownloadPng':       '按指定 DPI 把当前热图保存为 PNG',
            'tt.hmCellSize':           '热图主体（格子）的宽与高可分别调节；基因很多时可把格子高压到 1px 显示成细条。\n\n边框：格子之间的细线，可选颜色与粗细。',
            'tt.hmGradient':           '低-中-高三色线性插值（按 z-score 或原始值范围映射）。\n\n色卡：内置 12 种论文常见配色（RdBu/viridis/magma/plasma/inferno/RdYlBu/PiYG/BrBG/PuOr/GnBu/YlOrRd/Greys），选 Custom 时才显示三色配色。\n\n位置：右 / 下 / 左 / 上 / 不显示；尺寸可调（宽 / 长）。',
            'tt.hmGradW':              'gradient 条的「宽度」：垂直条 = 水平宽度，水平条 = 垂直厚度。0 = 默认 12px。',
            'tt.hmGradH':              'gradient 条的「长度」：垂直条 = 沿热图高度方向的条长，水平条 = 沿热图宽度方向的条长。0 = 自动 = 与矩阵对应维度等长。',
            'tt.hmColLabels':          '是否显示每列（样本）的名字，及其位置（上 / 下）。',
            'tt.hmRowLabels':          '三种显示方式：\n· 全部：所有行都显示名字。\n· 全部不显示：纯格子矩阵。\n· 聚类树引出：只把粘贴/输入的名字用引出线引到对应行；其余行不显示名字。\n\n无论哪种方式，都可选择位置在主矩形的「左」或「右」。',
            'tt.hmCluster':            '对行 / 列分别做真实层次聚类：在 z-score 后的矩阵上算 1-Pearson 距离，average linkage 聚类，输出真实树状分支。\n\n· 行聚类：按基因模式重排行；列聚类：按样本模式重排列。\n· 聚类树（树状分支）：行 / 列各自独立开关、位置（左/右 或 上/下）、占据的边距宽度、可调线宽；可放在行/列名同侧或对侧，绘制时由内向外自动避让。\n· 绘制顺序：从热图主体向外逐元素绘制，先聚类树，再行/列名，再聚类树引出线，再 gradient。',
            'tt.hmDownload':           '把当前热图按指定 DPI 重新渲染到离屏 canvas，再 toDataURL 输出 PNG；DPI 默认 300（出版级印刷质量）。\n\n下载图像与屏幕显示布局完全一致（行名 / 列名 / gradient / 聚类树 / 树状分支 / 边框），但像素总量会按 DPI 缩放。',

            /* ---- 主区工具条 / 弹窗 ---- */
            'tip.editSearch':          '搜索（Ctrl+F）',
            'tip.editFindSuspect':     '查找疑似解析失败的行（单元格数与期望列数不一致）',
            'tip.closeEsc':            '关闭（Esc）',
            'ph.searchInput':          '输入要查找的内容...',
            'tip.zoomOut':             '缩小 10%',
            'tip.zoomReset':           '点击重置',
            'tip.zoomIn':              '放大 10%',
            'tip.fitView':             '适应窗口',
            'tip.resetView':           '重置视图',

            /* ---- 列名替换弹窗 ---- */
            'tip.closeNoSave':         '关闭（不保存修改）',
            'tip.renameModeManual':    '方式一：手动为每一列输入新名；支持筛选 / 分页 / CSV 导入导出',
            'tip.renameModeDelim':     '方式二：把每个列名按分隔符切分，只保留指定段作为新名（适合 sample_1 / S1_DMSO 这类带分隔符的列名）',
            'tip.renameFilter':        '只按当前列名 / 原始列名筛选弹窗内的列，方便定位要改的样本；不影响已填写的内容',
            'ph.renameFilter':         '筛选列名（只显示包含该词的列）',
            'tip.renamePageSize':      '弹窗内每页显示的列数',
            'tip.renameExport':        '把当前已填写的新列名导出为 CSV（左=原名, 右=新名）',
            'tip.renameImport':        '从 CSV 导入替换（左右两列结构：原名,新名）',
            'tip.renameDelim':         '把每个列名按此字符切分成多段',
            'ph.renameDelim':          '如 _',
            'al.renameDelimCaret':     '推荐符号',
            'tip.renameDelimPart':     '选择保留的段号（从 1 开始）',
            'tip.renameDelimApply':    '把按分隔符提取的结果写入右列（可切回方式一继续修改）',
            'tip.renameClear':         '清除全部替换，恢复原始列名',
            'tip.renameApply':         '按右列填写的新列名替换（留空的列保持原名）',
        },
        en: {
            /* ===== App 元数据 ===== */
            'app.brand':              'CountPal',
            'app.tagline':            'bulk RNA-seq count matrix viewer',
            'app.title.full':         'Shengnan\'s CountPal — bulk RNA-seq count matrix viewer',
            'app.title.tab1':         'CountPal · ① Data Import & Preprocessing (standalone)',
            'app.title.tab2':         'CountPal · ② Data Processing (standalone)',
            'app.title.tab3':         'CountPal · ③ Analysis (standalone)',
            'app.title.tab4':         'CountPal · ④ Plot canvas (standalone)',
            'app.brandSub.tab1':      'bulk RNA-seq count matrix viewer · ① Data Import & Preprocessing',
            'app.brandSub.tab2':      'bulk RNA-seq count matrix viewer · ② Data Processing',
            'app.brandSub.tab3':      'bulk RNA-seq count matrix viewer · ③ Analysis',
            'app.brandSub.tab4':      'bulk RNA-seq count matrix viewer · ④ Plot canvas',
            'app.brandSub.full':      'bulk RNA-seq count matrix viewer · ① Data Import & Preprocessing',
            'app.footer':             'CountPal · © 2026 WEI Shengnan',
            'app.dataTableArea':      'CountPal · Data table area',

            /* ===== help.html 头部 ===== */
            'help.title':             'CountPal · Help & Docs',
            'help.subtitle':          'Help · v1.0',
            'help.startBtn':          'Get started',
            'help.startHere':         'First time here?',
            'help.5min':              '5-minute quick start',
            'help.workflow':          'Workflow',
            'help.status':            'Status indicator',
            'help.intro':             'Introduction',
            'help.faq':               'FAQ',
            'help.appendixA':         'Appendix A · Standalone pages',
            'help.mainToolbar':       'Main table toolbar',
            'help.mainParams':        'Main parameters',
            'help.loadCsv':           'Pick a local CSV / fill the URL; use the Excel-style editor to clean the raw table.',
            'help.chooseMap':         'Choose mapping source',
            'help.prepMap':           'Prepare mapping file',
            'help.identifySpecies':   'Identify species',
            'help.shortcuts':         'Shortcuts / Common actions',
            'help.shortcutsTable':    'Shortcuts cheat sheet',
            'help.compare':           'Local vs Standalone',
            'help.privacy':           'Privacy:',
            'help.privacy1':          'Never uploaded',
            'help.privacy2':          'Original file on disk is never modified',
            'help.sidebarTitle':      '📑 Sidebar layout (matches the main page)',

            /* ===== Tab 按钮 / Panel 标题 ===== */
            'panel.import':           'Data Import & Preprocessing',
            'panel.process':          'Data Processing',
            'panel.analysis':         'Analysis',
            'panel.plot':             'Plot canvas',
            'common.palette':         'Palette',
            'card.dataSource':        'Data source',

            /* ===== 顶部 tabbar / 通用 ===== */
            'common.back':            '◀ Full version',
            'common.help':            '?',
            'common.unloaded':        'Unloaded',
            'common.loaded':          'Loaded',
            'common.error':           'Error',
            'common.cancel':          'Cancel',
            'common.close':           'Close',
            'common.ok':              'OK',
            'common.apply':           'Apply',
            'common.restore':         'Restore',
            'common.clear':           'Clear',
            'common.search':          'Search',
            'common.paste':           'Paste',
            'common.download':        'Download',
            'common.all':             'All',
            'common.none':            'None',
            'common.up':              'Up',
            'common.down':            'Down',
            'common.left':            'Left',
            'common.right':           'Right',
            'common.redo':            'Redo',
            'common.default':         'Default',
            'common.other':           'Other',
            'common.above':           'Above',
            'common.below':           'Below',
            'common.mainPage':        'Main page',
            'common.standalonePage':  'Standalone',
            'common.high':            'High',
            'common.low':             'Low',
            'common.four':            '4',
            'common.way':             'Method',
            'common.segment':         'seg',
            'common.keep':            'Keep #',
            'common.hide':            'Hide',
            'common.hideSingle':      'Hide',
            'common.width':           'Width',
            'common.height':          'Height',
            'common.lineWidth':       'Line width',
            'common.length':          'Length',
            'common.thick':           'Thickness',
            'common.position':        'Position',
            'common.way1':            'Method 1',
            'common.way2':            'Method 2',
            'common.size':            'Size',
            'common.color':           'Color',
            'common.row':             'Row',
            'common.col':             'Col',
            'common.check':           'Check',
            'common.caseSensitive':   'Case-sensitive',
            'common.dpi':             'DPI',
            'common.unit':            'unit',
            'common.method':          'Method',
            'common.placeholder':     'Enter',

            /* ===== 加载按钮 / URL ===== */
            'src.openFile':           '📂 Open file…',
            'src.loadUrl':            'Load URL',
            'src.uploadTitle':        'Upload a bulk RNA-seq count matrix (CSV / TSV)',
            'src.uploadCsvTsv':       'Upload CSV / TSV',
            'src.urlHint':            'Fill the URL box with a server address, then click [Load URL]',
            'src.dropHint':           'Drag a CSV here (or anywhere in this window) to open',
            'src.notLoaded':          'No data loaded',
            'src.urlLoad':            '[Load URL] Load CSV from server',
            'src.fileLoad':           '[Open file…] Upload CSV / TSV',
            'src.fileLoadFull':       '[Open file…] Upload a bulk RNA-seq count matrix (CSV / TSV)',

            /* ===== 动态 status / 提示 ===== */
            'status.noValidData':     'No valid data',
            'status.colNameMissing':  'Column name not found',
            'status.lenColClosed':    'Closed: length column is treated as a normal numeric column.',
            'status.loadToShowCol':   'Main column names will appear after data is loaded.',
            'status.noFillChar':      '(No fill char)',

            /* ===== Panel: 表格编辑器 / 通用 ===== */
            'editor.csvImport':       'Import CSV',
            'editor.csvExport':       'Export CSV',
            'editor.rename':          'Rename columns (sample names)',
            'editor.renameEllipsis':  'Rename columns (sample names)…',
            'editor.colName':         'Column name',
            'editor.colCount':        '# Cols',
            'editor.rowCount':        '# Rows',
            'editor.cellCount':       '# Cells',
            'editor.raw':             'Raw counts',
            'editor.tip1':            'Ctrl+F find · Double-click a column name to edit · Right-click for menu',
            'editor.tip2':            'Drag a CSV here (or anywhere in this window) to open',

            /* ===== Panel: 数据处理 (Process) ===== */
            'process.transform':      'Normalization (CPM / TPM / FPKM)',
            'process.cpm':            'CPM',
            'process.tpm':            'TPM',
            'process.fpkm':           'FPKM',
            'process.ensembl2sym':    'Ensembl → Gene Symbol',
            'process.goiFilter':      'GOI filter (genes of interest)',
            'process.colFilter':      'Sample filter',
            'process.hideLow':        'Hide low-expression rows',
            'process.lengthCol':      'Gene length column',
            'process.lengthSkip':     'Gene length column is excluded',
            'process.normalize':      'Normalize',
            'process.log2':           'log₂(x + 1) transform',
            'process.zscore':         'z-score',
            'process.gradient':       'Gradient',
            'process.geneSymbol':     'Gene Symbol',
            'process.allNone':        'Select none',
            'process.allSel':         'Select all',
            'process.invert':         'Invert',
            'process.species':        'Species',
            'process.human':          'Human (ENSG…)',
            'process.mouse':          'Mouse (ENSMUSG…)',
            'process.biomart':        'biomaRt (Mart)',
            'process.orgdb':          'org.*.eg.db',
            'process.auto':           'Auto-detect',
            'process.manual':         'Manual',
            'process.findAnomaly':    'Find anomaly rows',
            'process.delEmpty':       'Del empty',
            'process.delDup':         'Del duplicates',
            'process.delEmpty2':      'Delete empty rows',
            'process.delDup2':        'Delete duplicate row names',
            'process.sort':           'Sort',
            'process.byColSum':       'By column total',
            'process.byRowSum':       'By row total',
            'process.searchHint':     'Find',
            'process.totalCol0':      '0 / 0 cols',
            'process.trimWs':         'Trim spaces',
            'process.dedupe':         'Dedupe',
            'process.trimEdgeWs':     'Trim leading/trailing spaces',
            'process.dataParam':      'Data params',
            'process.delim':          'Delimiter',
            'process.disabled':       'Disabled',
            'process.hideAll':        'Hide all',
            'process.tableEditor':    'Table editor',
            'process.cleanEdit':      'Clean & edit',
            'process.perPage':        'Per page',
            'process.colsPerPage100': '100 cols/page',
            'process.colsPerPage200': '200 cols/page',
            'process.colsPerPage1000':'1000 cols/page',
            'process.prev':           'Prev',
            'process.prevPage':       'Prev page',
            'process.next':           'Next',
            'process.nextPage':       'Next page',
            'process.allLeq':         'Every sample column count ≤',
            'process.csvIO':          'CSV Import/Export',
            'process.openFile':       'Open file…',
            'process.way1Manual':     'Method 1 · Manual rename',
            'process.way2Split':      'Method 2 · Split by delimiter',

            /* ===== Modal: 列名替换 ===== */
            'rename.title':           'Rename columns (sample names)',
            'rename.curName':         'Current name',
            'rename.curNameHint':     'Current name (highlighted = will be kept)',
            'rename.newName':         'New name (empty = unchanged)',
            'rename.newPreview':      'New name (preview)',
            'rename.oldName':         'Old name',
            'rename.fillRight':       'Fill to right column →',
            'rename.apply':           'Apply rename',
            'rename.clearAll':        'Clear all renames',
            'rename.suffix':          '(Length / gene length, etc.) is not affected by rename.',

            /* ===== Panel: 分析 (Analysis) ===== */
            'analysis.cluster':       'Clustering',
            'analysis.enableClu':     'Enable clustering',
            'analysis.palette':       'Palette',
            'analysis.custom':        'Custom (3-color)',
            'analysis.rdbu':          'RdBu (red–blue, pheatmap default)',
            'analysis.rdylbu':        'RdYlBu (red–yellow–blue)',
            'analysis.piyg':          'PiYG (pink–green)',
            'analysis.brbg':          'BrBG (brown–brown-green)',
            'analysis.puor':          'PuOr (purple–orange)',
            'analysis.gnbu':          'GnBu (white–cyan–blue)',
            'analysis.ylorrd':        'YlOrRd (yellow–orange–red)',
            'analysis.greys':         'Greys (grayscale)',
            'analysis.viridis':       'viridis (purple–green–yellow, matplotlib default)',
            'analysis.magma':         'magma (black–purple–yellow)',
            'analysis.plasma':        'plasma (purple–pink–yellow)',
            'analysis.inferno':       'inferno (black–red–yellow)',
            'analysis.color3':        '3-color',
            'analysis.threeColor':    '3-color (own row, only when Custom)',
            'analysis.lowColor':      'Low color',
            'analysis.midColor':      'Mid color',
            'analysis.highColor':     'High color',
            'analysis.symmHint':      'Symmetric, fits z-score)',
            'analysis.rightSkew':     'Right-skewed data is easier to compare',
            'analysis.linearHint':    'Low–mid–high 3-color linear interpolation (mapped by z-score or raw range).',
            'analysis.threeColorHint':'Low–mid–high 3-color (only adjustable in Custom)',
            'analysis.stat':          'Summary stats',

            /* ===== Panel: 绘图 (Plot) ===== */
            'plot.rowClu':            'Row clustering',
            'plot.colClu':            'Column clustering',
            'plot.rowCluOut':         'Cluster tree outside row names',
            'plot.colCluOut':         'Cluster tree outside column names',
            'plot.identLine':         'Ident line lead-out',
            'plot.showIdent':         'Show ident line',
            'plot.threeRow':          'Right / Down / Left / Up / Hide',
            'plot.sameSide':          'Same side',
            'plot.cellSize':          'Cell size & border',
            'plot.cellW':             'Cell width',
            'plot.cellH':             'Cell height',
            'plot.border':            'Border',
            'plot.showColName':       'Show column name',
            'plot.showRowName':       'Row name',
            'plot.colName':           'Column name',
            'plot.zoom':              'Redraw',
            'plot.redraw':            'Redraw',
            'plot.png':               'Download PNG',
            'plot.dpiHint':           'Download image keeps the same layout as on screen (row/col names, gradient, ident line, tree branches, border), but total pixels scale with DPI.',
            'plot.kde':               'One per row, ensures the range slider has enough space',

            /* ===== 主区底部 3 按钮 ===== */
            'main.csv':               'Download CSV',
            'main.restore':           'Restore',
            'main.apply':             'Apply',

            /* ===== 主区空数据提示 ===== */
            'main.emptyHint1':        'No data loaded. Please choose in Tab 1 [Data source]:',
            'main.emptyHint2':        'No data loaded. Please choose in the left [Data source]:',
            'main.appliedFmt':        'Applied: {from} → {to} ({rows} rows × {cols} cols)',
            'main.restoredFmt':       'Restored: {tab} ← {from} ({rows} rows × {cols} cols)',
            'main.downloadFmt':       'Generated download: {name} ({rows} rows × {cols} cols)',

            /* ===== 设置菜单（注入 UI） ===== */
            'settings.title':         'Settings',
            'settings.menu.lang':     'Language',
            'lang.zh':                'Chinese',
            'lang.en':                'English',

            /* ===== 动态 status / hint（运行时 JS 设的字符串；之前未覆盖） ===== */
            'editor.editInfoEmpty':   'The table editor is shown directly in the right main view — edit cell by cell, like Excel.',
            'editor.editInfoNoData':  'After loading data, the table editor will appear in the right main view automatically.',
            'editor.editInfoFmt':     'Currently {rows} rows × {cols} cols; edit cell by cell in the right main view, delete rows/cols, or batch clean.',
            'editor.findResultFmt':   'Found {n} match(es)',
            'editor.findNoResult':    'No match found',
            'editor.findPosFmt':      'Match {i} / {total}',
            'editor.findScanningFmt': 'Scanning page by page ({page} / {pages}) · {n} match(es) so far',

            /* ===== Editor data-window pagination ===== */
            'editor.pagerInfoFmt':    'Page {page} / {pages} · {size} rows per page · {rows} rows total',

            'rename.renameInfoEmpty': 'You can rename sample columns after data is loaded.',
            'rename.pageInfoFmt':     'Page {page} / {pages} · {cols} cols',
            'rename.noSymbolHint':    '(No suggested symbol)',
            'rename.partFmt':         'Part {i} (of {max})',
            'rename.noMatch':         'No matching columns',
            'rename.newNameHint':     'Leave empty = keep original',
            'rename.filledFmt':       'Filled {n} new column names (effective after Apply)',
            'rename.tipEmpty':        'Enter new names in the right column; leave empty to keep originals',

            'goi.summaryFmt':         'Selected {n} · {m} row(s) matched',
            'goi.listMoreFmt':        'Showing first {max} / {total}; use the search box above to filter',
            'goi.emptyData':          'No data loaded yet.',
            'goi.noMatch':            'No match',

            'sample.emptyData':       'No data loaded yet.',

            'ident.hitsFmt':          'Matched {n} / {m} (none unrecognized)',
            'ident.hitsWithMissFmt':  'Matched {n} / {m} (unrecognized: {miss})',

            'hm.noData':              'No drawable data',
            'hm.emptyAfterFilter':    'No rows/columns to draw under the current filters (set GOI / sample filters in Tab 3).',
            'hm.needLoadFirst':       'Load data in Tab 1 first, then draw the heatmap.',
            'hm.gradHigh':            'High',
            'hm.gradLow':             'Low',
            'hm.logScale':            'log₂(x+1)',
            'hm.rawScale':            'Raw values',
            'hm.zscore':              'Row z-score',
            'hm.zeroOne':             'Row 0-1',
            'hm.noNorm':              'No normalization',
            'hm.rowsCluster':         'Rows: hierarchical clustering',
            'hm.colsCluster':         'Cols: hierarchical clustering',
            'hm.rowsSort':            'Rows: sort by sum',
            'hm.colsSort':            'Cols: sort by sum',
            'hm.keepOrig':            'Keep original order',
            'hm.dimFmt':              '{rows} rows × {cols} cols ({parts})',

            'url.placeholder':        'CSV URL, e.g. sample/countpal.csv or https://…',

            /* ===== 加载状态 ===== */
            'load.loadedWithName':    'Loaded {name} ({rows} rows × {cols} cols)',
            'load.loadedAnon':        'Loaded ({rows} rows × {cols} cols)',
            'load.dimensionFmt':      '{rows} rows × {cols} cols',

            /* ===== Open-file progress bar (right main area) ===== */
            'load.progTitleFmt':      'Opening: {name}',
            'load.progStageRead':     'Reading and parsing file…',
            'load.progStagePrepare':  'Preparing data…',
            'load.progStageLayout':   'Normalizing column layout…',
            'load.progStageSnapshot': 'Taking snapshots…',
            'load.progStageDiff':     'Computing diff baseline…',
            'load.progStageRender':   'Rendering table…',
            'load.progStageEditor':   'Initializing table editor…',
            'load.progDetailRowsFmt': '{rows} rows parsed',
            'load.progBusy':          'A file is still loading — please wait for it to finish',

            /* ===== Gene length column detection ===== */
            'len.autoFoundFmt':      'Detected {n} gene-length columns: {names}; moved to column 2 and marked as length — TPM / FPKM will use them automatically',
            'len.autoNotFound':      'No gene-length column found: column names must contain Length / len / 长度 (e.g. Length, gene_length, 基因长度), and the whole column must be non-negative numbers',
            'len.manualFoundFmt':    'Manually specified gene-length column: {names}; moved to column 2 and marked as length — TPM / FPKM will use it automatically',
            'len.manualNotFound':    'Please choose a column as the gene-length column in the dropdown',
            'len.closed':            'Closed gene-length column: treated as a normal numeric column, column order unchanged',
            'len.appendLoading':     'Loading the {species} gene-length mapping…',
            'len.appendDoneFmt':     'Appended / updated “{column}” by ENSG: {matched}/{total} rows matched ({species}); unmatched rows are blank',
            'len.appendNoEns':       'No usable original ENSG / ENSMUSG row names were found; cannot append gene lengths',
            'len.appendLoadFailFmt': 'Failed to load the gene-length mapping: {file}',
            'len.appendMapLabel':    'Gene-length mapping',

            /* ===== Normalization (TPM / FPKM / CPM) ===== */
            'norm.missingLenFmt':    '{n} rows lack a valid gene length (0/empty); their {kind} is left blank.',
            'norm.okFmt':            'Total {rows} rows × {cols} sample columns; each sample is normalized independently.',
            'norm.appliedFmt':       'Normalized to {label} ({cols} sample columns × {rows} rows){missing}',
            'norm.missingSuffix':    '; {n} rows with missing length left blank',
            'norm.tpmLabel':         'TPM',
            'norm.fpkmLabel':        'FPKM',
            'norm.dynamicCurrent':   'Current: {rows} rows × {cols} sample columns; each sample is normalized independently.',

            /* ===== ID mapping (GOI / mapOrder) ===== */
            'map.roundFmt':          'Round {i}',

            /* ===== Table paging / filter status ===== */
            'table.lowExprFmt':      'Filtered out {n} rows (all sample columns ≤ {val})',
            'table.pageInfoFmt':     'Page {page} / {pages} · showing {shown} rows · matched {match} / total {total} rows',
            'table.lowExprSuffix':   ' · {n} low-expression rows filtered out',
            'table.addedSuffix':     ' · {n} rows added',
            'table.changedSuffix':   ' · {n} rows changed',

            /* ===== Editor (jexcel) context menu / status / parse failure ===== */
            'editor.insertRowAbove':  'Insert row above',
            'editor.insertRowBelow':  'Insert row below',
            'editor.deleteRow':       'Delete current row',
            'editor.copyCell':        'Copy cell',
            'editor.pasteCell':       'Paste into cell',
            'editor.clearCell':       'Clear cell',
            'editor.insertColLeft':   'Insert column left',
            'editor.insertColRight':  'Insert column right',
            'editor.deleteColFmt':    'Delete current column ({letter})',
            'editor.confirmDelRow':   'Delete row {n}?',
            'editor.confirmDelCol':   'Delete column {letter}?',
            'editor.statusDirty':     '{rows} rows × {cols} cols · unsaved changes',
            'editor.statusClean':     '{rows} rows × {cols} cols',
            'editor.modifiedDot':     '● Modified',
            'editor.unmodifiedDot':   '○ Unmodified',
            'editor.dirMore':         '{n} extra',
            'editor.dirLess':         '{n} missing',
            'editor.dirMatch':        'match',
            'editor.suspectTitleFmt': 'Row {y}: actual {actual} cells, expected {expected} ({dir}) — suspected parse failure',
            'editor.suspectToastFmt': 'Row {y} suspected parse failure: actual {actual} cells, expected {expected} ({dir}) · {cur} / {total}',
            'editor.suspectFoundFmt': 'Row {y} suspected parse failure: actual {actual} cells, expected {expected} ({dir})',
            'editor.suspectNone':     'No suspected parse-failure rows (every row matches the expected column count)',
            'editor.reparsedFmt':     'Re-parsed row {n}: {cells} cells',
            'editor.tabAppliedFmt':   'Tab updated: {rows} rows × {cols} cols',

            /* ===== filter description paragraphs (sample / GOI) ===== */
            'filter.sampleDesc':      'Keep only sample columns that participate in analysis & plotting; row-name and gene-length columns are always retained.',
            'filter.goiDesc':         'Keep only rows matching the genes of interest; R-style lists (c("A","B")) are accepted, and aliases / dashed spellings are matched automatically (PD-L1 ≈ PDL1 ≈ CD274); missing items are allowed (shown as hint, not error).',
            /* --- Tab1 card copy (previously missing entries) --- */
            'import.idCardTitle':     'Row name & gene identifier columns',
            'import.idKeepSym':       'Use Gene Symbol as row name',
            'import.idKeepId':        'Use Gene ID as row name',
            'import.keepRowName':     'Keep row name',
            'import.pageSize100':     '100 rows/page',
            'import.pageSize200':     '200 rows/page',
            'import.pageSize500':     '500 rows/page',
            'import.pageSize1000':    '1000 rows/page',
            'import.dataLoaded':      'Data loaded',
            'import.edPagerSize':     'Rows loaded per page in the editor',
            'import.idCardTip':       'Two kinds of gene identifier are recognised from the column names when data is loaded: Gene ID (gene_id / Geneid / Ensembl…) and Gene Symbol (gene_name / symbol…). Column 1 of the table is the row name; the other columns take part in summing / conversion, so only one identifier column can be kept: the selected one becomes the row name while the other stays in the page memory (it does not occupy a column in the table) and can be switched back at any time.\n\nRecommendation: if the table has no gene-length column and you want TPM / FPKM → keep Gene ID (the gene-length mapping is keyed by ENSG / ENSMUSG); if it has a length column, or you only use CPM and compare expression levels → keep Gene Symbol.',
            'import.mapCardTip':      'The current column-1 row name is an Ensembl Gene ID (ENSG… / ENSMUSG…). The page detects the species from the row-name prefix (human / mouse); you can also pick it manually from the drop-down above.\n\nTick a mapping source below to replace matched row names with Gene Symbols: the first ticked source is round 1, later ones are round 2; each round only processes rows whose current row name is still an Ensembl ID, and round 2 picks up what round 1 missed.\n\nThe mapping files are generated by r/make_symbol_mapping.R in this directory and live under maps/ (two-column TSV: ensembl_gene_id ⇥ symbol); the page must be opened over http(s):// to read them.\n\n【Keep row name】 decides whether a matched row shows the Gene Symbol or keeps the Ensembl ID (Symbol by default). If the table has no gene-length column we suggest keeping the Ensembl ID: the gene-length mapping (r/make_gene_length_mapping.R → maps/genelength*.tsv, two-column TSV: ensembl_gene_id ⇥ gene_length) is keyed by Ensembl ID, so the length is only found when the ID is kept.',
            'import.nameKeepTip':     'Which row name to keep once a mapping source matches:\n· Gene Symbol (default): matched rows show the Symbol, unmatched rows keep the Ensembl ID; when one Symbol maps to several IDs the row shows as "Symbol (ID)".\n· Ensembl ID: every row keeps its original ENSG/ENSMUSG and is never replaced.\n\nRecommendation: if the table has no gene-length column (you want TPM / FPKM) choose Ensembl ID — the gene-length mapping file is keyed by Ensembl ID.',

            /* ===== rename modal description & hints ===== */
            'rename.modalDesc':       'Pick either method — both fill the right column "new name", then you click <b>Apply rename</b> once. The row-name column (#1) and the <b>gene-length column</b> (Length / gene length, etc.) are not renamed.<br>After applying, headers show the new name and search uses the new name; searching the <b>old name</b> still matches, with a small "original … matched" note under that header. Renames are keyed on the original column name, so they auto-replay when you reload the same data.',
            'rename.delimHint':       'Split each column name by the delimiter and keep only the chosen segment as the new name; columns with too few segments keep their original name. <b>The gene-length column is not renamed.</b>',

            /* ===== future / placeholder timeline card ===== */
            'future.title':           'Reserved · future analysis features',
            'future.descLead':        'Reserved for future expansion — planned (ranked by current implementation):',
            'future.bullet1':         '· Differential expression (DESeq2 / edgeR style)',
            'future.bullet2':         '· Enrichment analysis (GO / KEGG)',
            'future.bullet3':         '· Sample correlation / PCA / t-SNE',
            'future.bullet4':         '· Custom formulas & derived metrics',
            'future.note':            'Extensions are added as separate JS files (countpal-analysis.js) without affecting the existing logic.',

            /* ===== standalone pages ===== */
            'standalone.backTitle':   'Back to 4-tab full version (same tab)',

            /* ===== row-editor.html (independent row text editor) ===== */
            'rowedit.title':          'Edit row text · CountPal',
            'rowedit.heading':        'Edit row text and re-parse',
            'rowedit.subtitleIdle':   'Waiting for input from main window…',
            'rowedit.subtitleClosed': 'Lost connection to main window, auto-closed',
            'rowedit.help1':          'Use <code>Tab</code> to separate cells; empty lines can be parsed normally.<br>Tip: <code>Ctrl</code>+<code>Enter</code> applies immediately and closes.',
            'rowedit.help2Lead':      'Tip:',
            'rowedit.help2Trail':     'applies immediately and closes.',
            'rowedit.placeholder':    'Separate cells with Tab…',
            'rowedit.previewLabel':   'Preview:',
            'rowedit.cancelBtn':      'Cancel',
            'rowedit.applyBtn':       'Re-parse and replace',
            'rowedit.kbdHint':        'Esc closes · Ctrl+Enter applies',
            'rowedit.rowLoadedFmt':   'Row {n} ({cells} cells)',
            'rowedit.colNamesLabel':  'Columns:',
            'rowedit.colEmpty':       '(empty)',
            'rowedit.previewFmt':     '{cells} cells (Tab-separated) · {len} chars total',

            /* ===== common short labels ===== */
            'common.widthShort':      'W',
            'common.lengthShort':     'L',
            'common.thickShort':      'T',
            'common.labelSegment':    'seg',

            'common.subDragCSV':      'You can also drag a CSV anywhere into this window to open it.',
            'common.filterSampleAd':  'Missing sample names do not raise an error; they are only listed as a hint at the bottom of the card.',
            'common.filterGOIAd':     'Missing genes do not raise an error; they are only listed as a hint at the bottom of the card.',
            'common.lblLowExprLead':  'Hide rows whose counts in every sample column are ≤',
            'common.lblLowExprTrail': '',

            /* ===== panel sub-headers (with info icon "?") ===== */
            'panel.rowName?':        'Row names?',
            'panel.colName?':        'Column names?',
            'panel.download?':       'Download?',
            'panel.cluster?':        'Clustering?',
            'panel.sampleFilter?':   'Sample filter?',
            'panel.geneLengthCol?':  'Gene-length column?',
            'panel.cleanEdit?':      'Clean & edit?',
            'panel.cellSizeBorder?': 'Cell size & border?',
            'panel.goiFilter?':      'GOI filter (genes of interest)?',
            'panel.exprNorm?':       'Expression normalization (CPM / TPM / FPKM)?',

            /* ===== toast / runtime messages ===== */
            // editor (countpal-edit.js)
            'editor.switchedToRaw':   'Switched back to "raw counts"; the editor now shows real values (you can re-pick a normalization on the left after applying).',
            'editor.initFailFmt':     'Editor init failed: {msg}',
            'editor.notOpen':         'Editor is not open',
            'editor.tableEmpty':      'Table is empty — nothing to apply',
            'editor.restored':        'Restored to initial state',
            'editor.notInitialized':  'Editor is not initialized',
            'editor.invalidRow':      'Invalid row index',
            'editor.rowWinBlocked':   'Cannot open the row-editor window (it may be blocked by the browser)',
            'editor.noEmptyRows':     'No empty rows',
            'editor.delEmptyFmt':     'Removed {n} empty row(s)',
            'editor.noDupNames':      'No duplicate row names',
            'editor.delDupFmt':       'Removed {n} duplicate(s)',
            'editor.noTrim':          'No leading/trailing whitespace to clean',
            'editor.trimFmt':         'Trimmed whitespace: {n} cell(s)',
            // rename (countpal-rename.js)
            'rename.noDataToRename':  'Load data first, then you can rename columns',
            'rename.nothingToClear':  'No renames to clear',
            'rename.clearedFmt':      'Cleared {n} rename(s); original column names restored',
            'rename.noDelim':         'Enter a delimiter first',
            'rename.delimNothing':    'No content to write into the draft after delimiter splitting',
            'rename.delimAppliedFmt': 'Extracted segment #{part} by delimiter "{delim}": {n} column(s) → draft updated',
            'rename.draftEmptyExport':'Draft is empty — nothing to export (fill the right column, or use Method 2 to fill it first)',
            'rename.csvEmpty':         'CSV is empty',
            'rename.csvParseFailFmt':  'CSV parse failed: {msg}',
            'norm.needGeneLen':        'TPM / FPKM requires a gene-length column: tick 【Auto-detect】 or 【Manual pick】 in the 【Gene-length column】 card above.',
            // normalize formula tooltips
            'norm.cpmDesc':           'CPM = count ÷ (sum of counts for that sample) × 10⁶. Removes sequencing-depth difference only; does not correct for gene length.',
            'norm.tpmDesc':           'TPM = (reads per kilobase for that gene) ÷ (sum of reads-per-kilobase across the sample) × 10⁶. With equal counts the TPM is lower for longer genes; the per-sample sum of gene TPMs ≈ 10⁶, so values are directly comparable across samples.',
            'norm.fpkmDesc':          'FPKM = count ÷ (gene length / 1000) ÷ (total sample count / 10⁶).',
            'norm.curLenColFmt':      'Current length column: {name}',
            'norm.curLenColOK':       ' (recognized as length column)',
            'norm.curLenColFail':     ' (not recognized as length column — confirm the unit is bp)',
            'norm.curLenColNone':     'Current length column: none selected — tick 【Auto-detect】 or 【Manual pick】 in the 【Gene-length column】 card above.',
            'rename.exportedFmt':     'Exported {n} new column name(s) to CSV',
            'rename.readFileFailed':  'Failed to read the file',
            // analysis-tab3 / tab4
            'analysis.loadDataForGoi':    'Load data first, then set the GOI list',
            'analysis.loadDataForSample': 'Load data first, then filter samples',
            'analysis.allRestored':       'Restored defaults (all selected)',
            'analysis.cleared':           'Samples cleared',
            'analysis.clearedNotice':    'Cleared: all sample columns were removed from the main table and the heatmap',
            'analysis.samplesAppliedFmt': 'Samples applied: kept {n} column(s)',
            'analysis.samplesMissFmt':    'Samples applied: kept {n} column(s), {miss} not found in data',
            'analysis.noHeatmapData':     'No heatmap data to export',
            'analysis.exportFail':        'Export failed: canvas → blob failed',
            'analysis.exportDpiReduced':  'Matrix is large — export resolution reduced to {dpi} dpi',
            // normalize / mapping
            'norm.switchedBackToRaw': 'Data updated, but no usable gene-length column was found — switched back to "raw counts".',
            'mapping.loadFailFmt':    'Failed to load {label} ({file}): {msg}\n{hint}',
            'mapping.fileProtoHint': 'file:// pages cannot read sibling files; open this page via http://localhost (or use CodeBuddy\'s preview).',
            'mapping.filePlaceFmt':  'Place {file} next to index.html (or run make_symbol_mapping.R in the same folder).',
            'mapping.manualSpFmt':   'Manually selected: {label} ({id})',
            'mapping.autoSpFmt':     'Auto-detected: {label} ({id})',
            'mapping.spUnknown':     'Could not detect species (IDs do not look like ENSG/ENSMUSG?) — pick one in the dropdown.',
            'mapping.keepSymbolHint': 'Mapped rows are renamed to Gene Symbol (unmapped rows keep their Ensembl ID)',
            'mapping.keepEnsHint':    'Keeping Ensembl IDs — recommended when the table has no gene-length column (the length map is keyed by ID)',
            'mapping.statusOkFmt':    '✓ Loaded {n} entries ({file})',
            'mapping.statusFailFmt':  '✗ Failed to read ({file})',
            'mapping.statusIdleFmt':  'Not yet loaded — ticking the box reads {file} automatically',
            'mapping.statusNoSp':     'Species not set yet — pick "human / mouse" above',
            'mapping.statusTitleFmt': 'Current status: {line}',
            // main (apply / download / unknown tab)
            'main.unknownTabFmt':    'Unknown tab: {name}',
            'main.lastTab':          'Already the last tab — no next tab to apply to',
            'main.noRowsToApply':    'No data yet — nothing to apply',
            'main.noRowsOrCols':     'After filtering there are no rows or sample columns to send — adjust the current tab',
            'main.noRowsToDownload': 'No data to download',
            // loader / table / editor misc
            'loader.detectedChangeFmt': 'Change detected: {add} new row(s), {chg} row(s) with cell value changes',
            'loader.readFileFailFmt':   'Failed to read the file: {msg}',
            'loader.emptyOrBadCsv':     'File is empty or could not be parsed',
            'loader.noDataRows':        'No data rows below the header',
            'loader.needUrl':           'Enter a data-source URL',
            'loader.urlFailFmt':        'URL load failed: {msg}\nIf you double-clicked a file:// page, or the URL is blocked by CORS, use 【Open file…】 instead.',
            'table.rowsOver5k':         'More than 5,000 rows — auto-switched to 2,000 rows/page to stay smooth',
            'editor.csvDownloaded':     'CSV downloaded',
            // main (restore)
            'main.noSnapImport':        'Original data not loaded — nothing to restore',
            'main.noSnapFmt':           'No data received from {prev} yet — nothing to restore',
            'main.restoreToImport':     'Restore to the originally loaded CSV',
            'main.restoreToFmt':        'Restore to the last data received from {prev}',
            'main.noSnapTipImport':     'No original data loaded',
            'main.noSnapTipFmt':        'No data yet from {prev}',
            'main.lastTabNoTarget':     'Already the last tab — no target to apply to',
            'main.applyFmt':           'Apply current data to {next} and switch',
            'main.labelOriginalCsv':   'Originally loaded CSV',
            'main.labelSnapFmt':       'Last data applied by {prev}',
            // tab labels
            'tab.tabImport':           'Import & pre-process',
            'tab.tabProcess':          'Process',
            'tab.tabAnalysis':         'Analysis',
            'tab.tabPlot':             'Plot',
            // layout auto-length note
            'layout.idReplaceFmt':    'Using "{sym}" as row names and dropping Gene id column "{id}"',
            'layout.idReplaceDupFmt':';{n} duplicate row names were disambiguated with Gene id (e.g. {sample})',
            'layout.dupOnlyFmt':      'Column 1 "{sym}" has {n} duplicate row names — auto-disambiguated (e.g. {sample})',
            'layout.autoOnFmt':       'Auto-detected: {list}',
            'layout.autoOffHint':     'No length column found (column names must contain Length / len / 长度, and the column must be non-negative numbers).',
            // Row names & identifier columns card (Tab 1)
            'idcol.bothLenOff':        'Both identifier columns exist and the table has a gene-length column (auto-detected, but currently disabled): enable Auto-detect in Tab 2 for TPM / FPKM; keep Gene Symbol if you only use CPM or compare expression.',
            'idcol.bothWithLen':       'Both identifier columns exist and a length column was detected: TPM / FPKM are ready; keeping Gene Symbol makes row names easier to read.',
            'idcol.bothNoLen':         'Both identifier columns exist, but there is no gene-length column: keep Gene ID if you need TPM / FPKM (the length map is keyed by ENSG); keep Gene Symbol if you only use CPM or compare expression.',
            'idcol.symOnly':           'Only a Gene Symbol column exists (no Gene ID): row names already use symbols; to look up gene lengths by Ensembl ID, use an original file that still has the Gene ID column.',
            'idcol.idOnly':            'Only a Gene ID column exists: row names already use IDs; to get symbols, apply the biomaRt / org.*.eg.db map files in Tab 2.',
            'idcol.none':              'No Gene ID / Gene Symbol column detected — row names fall back to column 1 as-is.',
            'idcol.dupFmt':            '; {n} duplicate row names were disambiguated with the other identifier (e.g. {sample})',
            'idcol.switchedFmt':       'Row names now use "{name}".',
            'idcol.switchUnavailable': 'That column is no longer usable (row count changed) — reload the data before switching.',
            'idcol.manualEdited':      ' (note: row names were edited manually and no longer match those columns; selecting a column again overwrites them)',
            'layout.manualOnFmt':     'Manual pick: {list}',
            'layout.manualOffHint':   'Manual pick: choose a column from the dropdown on the right as the gene-length column.',
            'layout.manualOptionNone':'— Choose a length column —',
            'layout.manualOptionFmt': '{name} (column {c}{tag})',
            'layout.manualTagSelected': ', selected',
            'layout.manualTagAuto':     ', recognized as length column',
            // goi filter notice + goi toast
            'goi.cleared':          'GOI cleared',
            'goi.appliedAllFmt':    'GOI applied: {n} total',
            'goi.appliedMissFmt':   'GOI applied: {hit} matched, {miss} not found in data',
            'goi.notFoundLabelFmt': 'The following {n} were not found in data:',
            'goi.notFoundTruncFmt': '… and {n} more',
            'goi.aliasHintFmt':     '{name} (also known as {aliases})',
            'goi.ambiguousFmt':     '{name} matches several: {cands} (type a more specific name)',
            // rename / misc
            'rename.nothingToApply': 'No renames to apply',
            'rename.nothingNewName': 'No new names filled in — column names kept as-is.',
            'rename.noRenameSet':    'No renames set.',
            'rename.appliedNFmt':    '{n} column name(s) replaced.',
            'rename.draftFilledFmt':'{n} new name(s) filled in (take effect on Apply)',
            'rename.draftBlankHint':'Type new names in the right column; leave blank to keep the original',
            'rename.colTitleFmt':    'Current: {cur}\nOriginal: {base}',
            'rename.colTitleNewFmt': 'Current: {cur}\nOriginal: {base}',
            'rename.delimEmptyTitle':'Enter a delimiter above, or pick one from the <b>Suggested symbols</b> dropdown.',
            'rename.delimSampleFmt': 'Sample names: {x}',
            'rename.matchFmt':       'Matched and set {n} column(s)',
            'rename.clearFmt':       'Cleared {n} column(s)',
            'rename.unmatchedFmt':   '{n} unmatched row(s) (ignored)',
            'common.delimJoin':      ', ',
            'common.dunhao':         ', ',
            'common.noMatch':        'No match',
            'common.colCountFmt':    '{v} / {t}',
            'common.colCountFmt2':   '{v} / {t} columns',
            'common.colCountFmt3':   '{v} / {t}',   // unit-less
            // table 表格标签 / title
            'len.geneLenColShort': 'Length',
            'len.geneLenColTitle': 'Gene-length column',
            'len.geneLenColHint':  ' (gene-length column)',
            'len.genLenColNote':   '({col} is recognized as a gene-length column; it is not affected by heatmap filters)',

            /* ============================================================
             * HTML attribute copy (title / placeholder / aria-label / data-tt)
             * The **zh value must match index.html verbatim** — the engine
             * looks up whole strings (data-tt via whitespace normalisation).
             * ============================================================ */
            'common.helpTitle':        'User guide',
            'common.dataReady':        'Data ready',
            'step.1':                  'Step 1',
            'step.2':                  'Step 2',
            'step.1Always':            'Step 1 · always on',
            'step.3Ensembl':           'Step 3 · Ensembl tables only',
            'step.4Norm':              'Step 4 · expression normalisation',
            'step.1Sample':            'Step 1 · samples',
            'step.2Goi':               'Step 2 · GOI',
            'step.3Plus':              'Step 3+ · reserved for extensions',

            /* ---- Tab 1 ---- */
            'tip.openFile':            'Open any local CSV file (for a test, pick sample/countpal.csv)',
            'tip.sourceUrl':           'URL of a CSV on the server: same-origin relative/absolute path, or a full http(s) address',
            'tip.dropZone':            'Drop a CSV file anywhere in this window to open it',
            'tt.cleanEditor':          'The table editor now lives in the main view on the right: edit cell by cell, delete rows/columns, and batch-clean the data.\n\n① Selection: click a cell, drag to box-select, Shift+click to extend; click a row number / column header to select the whole row / column; the top-left square selects all (Ctrl+A).\n② Navigation: arrow keys move (Shift extends, Ctrl jumps to first/last), Enter↓, Tab→, Home/End, PageUp/PageDown.\n③ Editing: simply type to overwrite the content; double-click or F2 edits in place; the fx bar edits the content (and writes to many selected cells at once).\n④ Clipboard: Ctrl+C / X / V, and paste straight to/from Excel (TSV); Delete clears the selection.\n⑤ Fill: Ctrl+D fills down, Ctrl+R fills right, or drag the fill handle at the bottom-right of the selection.\n⑥ Rows & columns: insert row ↑/↓, insert column ←, delete row / column (the right-click menu works too).\n⑦ Right-click menu: right-click any row to pick 【Edit row text and re-parse】, edit the raw text of a failed row and re-split it by tabs.\n⑧ History: Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo; 【Restore】 discards all changes at once.\n⑨ Batch clean: 【Delete empty rows】, 【Delete duplicate row names】, 【Trim leading/trailing spaces】.\n⑩ 【Apply】 writes back to the main table (sorting / filtering / normalisation / column sums recompute immediately); 【Download CSV】 saves the result directly.\n\nNote: editing only changes the copy held in your browser — the original file on disk is never modified.',

            /* ---- Tab 2 ---- */
            'tt.geneLenCol':           'Once selected, the column is moved to position 2 and does not take part in column sums; TPM / FPKM use it automatically.\n\n· Auto-detect: recognised automatically when the column name contains Length / len / 长度 and the whole column is non-negative numbers.\n· Manual pick: choose a column from the dropdown (the name need not contain Length, but the content should be gene lengths in bp).\n· Append: append a column from the species-specific mapping by original ENSG / ENSMUSG row names; unmatched rows are blank. The species is shared with the mapping card below.\n· The three modes are mutually exclusive; with none ticked, no gene-length column is used.',
            'tt.appendLen':            'Look up original ENSG / ENSMUSG row names in the species-specific genelength TSV, append gene_length, and move it to position 2. Species is detected automatically or can be selected manually; unmatched rows are blank.',
            'html.appendLenLabel':     'Append gene length column',
            'tt.autoLen':              'When on, the gene-length column is auto-detected: the name contains Length / len / 长度 (e.g. Length, Length (bp), gene length, gene_length, 基因长度) and the whole column holds non-negative numbers. The result is remembered per column name.',
            'tt.manualLen':            'When on, pick a column from the dropdown to serve as the gene-length column. The name need not contain Length, but the content should be non-negative numbers.',
            'tt.renameBtn':            'Opens a window to rename sample columns: the left column shows the current name, the right column takes the new name, and a blank keeps the original (the row-name column / column 1 are not affected). After applying, the header shows the new name and search matches the new name; searching the old name still finds that column, and the header then notes “orig … matched” underneath. Renames are remembered by the original column name.',
            'tt.mapCard':              'The row names in the first column are Ensembl Gene IDs (ENSG… / ENSMUSG…). The page guesses the species from the row-name prefix (human / mouse); you can also force it with the dropdown above.\n\nTick the mapping sources below to replace matched row names with Gene Symbols: the first ticked source is round 1, the second is round 2; each round only handles rows whose current name is still an Ensembl ID, and round 2 catches what round 1 missed.\n\nThe mapping file is produced by r/make_symbol_mapping.R in this directory and lives under maps/ (two-column TSV: ensembl_gene_id ⇥ symbol); the page must be opened over http(s):// to read it.',
            'tt.species':              'Detected from the row-name prefix: ENSG… = human, ENSMUSG… = mouse. Pick one manually here if the guess is wrong; choosing “Auto-detect” re-runs the guess every time data is loaded.',
            'tip.mapHit':              'Rows matched and replaced with a Gene Symbol in this round',
            'tt.normCard':             'Normalisation only changes the sample (count) columns; the row-name column and the gene-length column keep their values.\n\nThe denominator (library size / transcript total) always uses all gene rows (including all-zero and low-expression rows): all-zero rows contribute a count of 0 and no library size, and low-expression rows are real library reads — dropping them first would shrink each sample’s denominator and bias every value upward, so filtering before normalisation is not recommended. If you only want to look at expressed genes, tick 【Hide low-expression rows】 below (a display filter that does not affect the normalised data or the download).\n\nCPM = count ÷ (sum of all counts in this sample) × 10⁶. Removes sequencing-depth difference only; does not correct for gene length.\nTPM = (reads per kilobase for that gene) ÷ (sum of reads-per-kilobase in this sample) × 10⁶\nFPKM = count ÷ (gene length / 1000) ÷ (total count in this sample / 10⁶)',
            'tt.normRaw':              'Keep the raw count values, with no normalisation at all',
            'tt.normCpm':              'counts per million: count ÷ (total count in this sample) × 10⁶. Removes sequencing-depth difference only; no length column needed.',
            'tt.normTpm':              'transcripts per million: scale by transcript length first, then normalise per million (the TPMs of a sample sum to ≈ 10⁶). Needs a gene-length column.',
            'tt.normFpkm':             'fragments per kilobase per million: count ÷ (length / 1000) ÷ (total count in this sample / 10⁶). Needs a gene-length column.',
            'tt.lowExpr':              'Hide rows where “every sample (count) column is at or below the value on the right”. The default 0 removes only rows that are entirely zero (unexpressed); raising the threshold also drops very low expression — a row is kept as soon as any sample exceeds it. The gene-length column is not considered. After switching to CPM / TPM / FPKM the threshold applies to the normalised values (e.g. enter 1 to keep only rows ≥ 1 CPM).',
            'tt.lowExprVal':           'Remove rows whose “value in every sample column is ≤ this number”. The default 0 removes rows that are entirely zero (unexpressed); to filter out very low expression from row counts try 1 / 5 / 10 (the larger the value, the more gets filtered). The gene-length column (Length, etc.) is not considered. After switching to CPM / TPM / FPKM the filter applies to the normalised values.',
            'norm.cardTtBase':         'Normalisation only changes the sample (count) columns; the row-name column and the gene-length column keep their values.\n\nThe denominator (library size / transcript total) always uses all gene rows (including all-zero and low-expression rows): all-zero rows contribute a count of 0 and no library size, and low-expression rows are real library reads — dropping them first would shrink each sample’s denominator and bias every value upward, so filtering before normalisation is not recommended. If you only want to look at expressed genes, tick 【Hide low-expression rows】 below (a display filter that does not affect the normalised data or the download).',

            /* ---- Tab 3 ---- */
            'tt.sampleFilter':         'Keep the sample columns you want for analysis / plotting. Untick a column to drop it from both the main table and the heatmap (row names / the gene-length column are always kept).\n\nPick either method (toggle in the top-right corner of the card):\n  · Paste: paste sample names in the text box (one per line, or separated by comma / space / Tab / newline), then click 【Apply】 or blur the field\n  · Tick: tick / untick the columns to keep (the search box filters them; the toolbar offers select all / none / invert)\n\nCase-insensitive; unknown sample names do not raise an error, they are only listed in a small note at the bottom of the card.\n\nSelect all = no filtering; it stacks with 【Rename columns】 from Tab 2 and shows the new names; the sample filter lives in the current session only and resets to select-all when the data is reloaded.',
            'al.sampleMode':           'How to enter samples',
            'tip.pasteSample':         'Paste sample names: one per line, or separated by comma / full-width comma / space / Tab / newline',
            'ph.sampleListText':       'One sample name per line; mixing separators is fine (comma / ， / space / Tab / newline):\nWT_1\nWT_2 KO_1 KO_2\nTreatA, TreatB \nThen click 【Apply】 or blur the field',
            'ph.sampleSearch':         'Search sample names (live filter)',
            'tip.sampleAll':           'Tick every visible sample column',
            'tip.sampleNone':          'Untick every visible sample column',
            'tip.sampleInvert':        'Invert the tick state of every visible sample column',
            'tip.sampleList':          'Unticking removes that column from the main table and the heatmap',
            'tip.filterApply':         'Apply what this panel holds (pasted text or ticked columns)',
            'tip.filterClear':         'Clear the filter and go back to the default (all ticked)',
            'tt.goiFilter':            'Paste a list of genes of interest (GOI); only the rows of these genes are shown and the rest are hidden.\n\nPick either method (toggle in the top-right corner of the card):\n  · Paste: paste gene names in the text box (one per line, or separated by comma / full-width comma / space / Tab / newline), then click 【Apply】 or blur the field\n  · Tick: tick the row names already present in the data (the search box filters them; the toolbar offers select all / none / invert)\n\nAny mix of separators works, and R-style syntax is accepted:\n  · "GENE1","GENE2"\n  · ("GENE1","GENE2")\n  · c("GENE1","GENE2")\n\nNames are matched in three steps:\n  · Case-insensitive: cd274 = CD274\n  · Ignoring dashes / spaces / underscores: PD-L1 = PDL1 = pdl 1, IL-6 = IL6\n  · Alias table: PDL1 = CD274 (PD-L1, B7-H1…), OCT4 = POU5F1, CD105 = ENG, CD90 = THY1, CD73 = NT5E\n    The table lives in js/countpal-gene-aliases.js and is yours to edit; it works in both directions (type an alias to find the official symbol, and vice versa)\n\nCase-insensitive; unknown genes do not raise an error, they are only listed in a small note at the bottom of the card.\n\nStacks with the sample filter: samples first, then GOI.\n\nClearing the GOI list = no filtering.',
            'al.goiMode':              'How to enter GOI',
            'tip.pasteGoi':            'Paste genes of interest: one per line, or separated by comma / full-width comma / space / Tab / newline; R-style c("A","B") is accepted too',
            'ph.goiText':              'One GOI per line; mixing separators is fine (comma / ， / space / Tab / newline):\nBRCA1\nTP53\nEGFR, MYC\nGATA1 GATA2 GATA3\nR-style is fine too: c("PDL1","IL-6")\nThen click 【Apply】 or blur the field',
            'ph.goiListSearch':        'Search gene names (live filter)',
            'tip.goiAll':              'Tick every visible gene row',
            'tip.goiNone':             'Untick every visible gene row',
            'tip.goiInvert':           'Invert the tick state of every visible gene row',
            'tip.goiList':             'Ticking / unticking stays in sync with the paste panel',
            'tip.goiClear':            'Clear the GOI list = no filtering',
            'analysis.futureHint':     'Extensions are added as separate JS files (<code>countpal-analysis.js</code>); the existing logic is not affected.',

            /* ---- Tab 4 ---- */
            'tip.hmLog':               'Colour the log₂(x + 1) transform of the values; right-skewed data shows up more clearly this way',
            'tip.hmNormZ':             'Subtract the row mean and divide by the row SD (z-score), which makes it easy to compare the relative strength of one gene across samples',
            'tip.hmNorm01':            'Map the smallest value of each row to 0 and the largest to 1 (min-max)',
            'tip.hmNormNone':          'No normalisation; colour by the raw value',
            'tip.hmSortRows':          'Sort by total expression (sum of each row) so the hottest rows sit at the top; off = keep the current main-table order',
            'tip.hmSortCols':          'Sort by total expression (sum of each column) so the hottest columns come first; off = keep the left-to-right order from Tab3 (linked to the "Order source" selector in the Column order card)',
            /* --- Row / Column order (drag-to-reorder cards) --- */
            'hm.rowOrderCard':         'Row order',
            'hm.colOrderCard':         'Column order',
            'hm.rowOrderMode':         'Order source for rows',
            'hm.colOrderMode':         'Order source for columns',
            'hm.rowOrderReset':        'Discard the manual order and go back to the original order from Tab3',
            'hm.colOrderReset':        'Discard the manual order and go back to the left-to-right order from Tab3',
            'hm.orderSrcLabel':        'Order source',
            'hm.orderSrcOrig':         'Original order (from Tab3)',
            'hm.orderSrcSum':          'By total expression',
            'hm.orderSrcManual':       'Manual drag',
            'hm.resetBtn':             'Reset',
            'hm.rowOrderTip':          'Adjust the order of the rows in the heatmap.\n\n· This card hides itself when Row clustering is on (the clustering then decides the order); untick Row clustering and the card comes back.\n\n· Order source: Original order = the GOI hit order from Tab3; By total expression = rows with the highest total expression first; Manual drag = drag the list below.\n\n· Drag a list item to reorder it; the heatmap updates as soon as you drop it.',
            'hm.colOrderTip':          'Adjust the order of the columns (samples) in the heatmap.\n\n· This card hides itself when Column clustering is on (the clustering then decides the order); untick Column clustering and the card comes back.\n\n· Order source: Original order = the left-to-right order of the Tab3 table; By total expression = columns with the highest total expression first; Manual drag = drag the list below.\n\n· Drag a list item to reorder it; the heatmap updates as soon as you drop it.',
            'hm.orderListCount':       '{n} items',
            'hm.orderListTruncated':   '{total} items in total, showing the first {n}',
            'tip.hmBorderOn':          'Whether to draw the thin lines between cells',
            'tip.hmBorderColor':       'Border colour',
            'tip.hmPaletteLabel':      'Pick a palette; choosing Custom reveals the three-colour settings below',
            'tip.hmPalette':           'Pick a gradient palette; the three-colour settings only show for Custom',
            'label.hmPalDiverging':    '—— Diverging (two-sided, suits z-score) ——',
            'label.hmPalSequential':   '—— Sequential (ordered, perceptually uniform) ——',
            'tip.hmGradW':             'Width of the gradient bar (vertical bar = horizontal width, horizontal bar = vertical thickness); 0 = the default 12px',
            'ph.hmGradW':              '0=12',
            'tip.hmGradH':             'Length of the gradient bar (vertical bar = along the heatmap height, horizontal bar = along the heatmap width); 0 = automatic = as long as the matching dimension of the matrix',
            'ph.hmGradH':              '0=auto',
            'tip.hmColLabelsOn':       'Whether to show the name of every column (sample)',
            'ph.hmRowIdent':           'One gene name per line (commas / spaces also work)…',
            'tip.hmClusterToggle':     'Hierarchical clustering (1-Pearson + average linkage) on the z-score matrix; when it clashes with “sort by total expression”, clustering wins',
            'tip.hmRowClusterOn':      'Whether to draw the real dendrogram of the row clustering',
            'tip.hmRowClusterPos':     'Which side of the main matrix the row-clustering ident line sits on (left / right)',
            'tip.hmRowClusterW':       'Horizontal width taken by the row-clustering ident line (CSS px)',
            'tip.hmRowClusterThick':   'Stroke thickness of the row-clustering ident line (CSS px)',
            'tip.hmRowClusterOutside': 'Move the row-clustering ident line further out than the row names (by default the ident line hugs the matrix; when ticked the row names hug the matrix instead)',
            'tip.hmColClusterOn':      'Whether to draw the real dendrogram of the column clustering',
            'tip.hmColClusterPos':     'Which side of the main matrix the column-clustering ident line sits on (top / bottom)',
            'tip.hmColClusterH':       'Vertical height taken by the column-clustering ident line (CSS px)',
            'tip.hmColClusterThick':   'Stroke thickness of the column-clustering ident line (CSS px)',
            'tip.hmColClusterOutside': 'Move the column-clustering ident line further out than the column names (by default the ident line hugs the matrix; when ticked the column names hug the matrix instead)',
            'tip.hmDraw':              'Redraw the heatmap with the current settings',
            'tip.hmDownloadPng':       'Save the current heatmap as a PNG at the given DPI',
            'tt.hmCellSize':           'The width and height of the heatmap body (the cells) can be adjusted separately; with many genes you can squash the cell height to 1px so it reads as a thin stripe.\n\nBorder: the thin lines between cells, with a selectable colour and thickness.',
            'tt.hmGradient':           'Low-mid-high three-colour linear interpolation (mapped onto the z-score or raw value range).\n\nPalettes: 12 publication-ready colour schemes are built in (RdBu/viridis/magma/plasma/inferno/RdYlBu/PiYG/BrBG/PuOr/GnBu/YlOrRd/Greys); the three-colour settings only show for Custom.\n\nPosition: right / bottom / left / top / hidden; the size is adjustable (width / length).',
            'tt.hmGradW':              'The “width” of the gradient bar: horizontal width for a vertical bar, vertical thickness for a horizontal bar. 0 = the default 12px.',
            'tt.hmGradH':              'The “length” of the gradient bar: along the heatmap height for a vertical bar, along the heatmap width for a horizontal bar. 0 = automatic = as long as the matching dimension of the matrix.',
            'tt.hmColLabels':          'Whether to show the name of every column (sample), and where (top / bottom).',
            'tt.hmRowLabels':          'Three display modes:\n· All: every row shows its name.\n· None: a pure grid of cells.\n· Ident line: only the pasted/typed names are drawn with leader lines to their rows; the other rows show no name.\n\nWhatever the mode, you can place the names on the “left” or the “right” of the main matrix.',
            'tt.hmCluster':            'Real hierarchical clustering of rows / columns: 1-Pearson distance on the z-scored matrix, average linkage, producing a real dendrogram.\n\n· Row clustering reorders genes by pattern; column clustering reorders samples by pattern.\n· Ident line (dendrogram): rows / columns each have their own switch, position (left/right or top/bottom), margin width and adjustable line thickness; it can sit on the same side as the row/column names or the opposite side, and the renderer avoids collisions from the inside out.\n· Drawing order: elements are drawn outwards from the heatmap body — clustering ident first, then row/column names, then the ident leader lines, then the gradient.',
            'tt.hmDownload':           'Re-render the current heatmap onto an offscreen canvas at the given DPI and export it as a PNG via toDataURL; the DPI defaults to 300 (print quality).\n\nThe downloaded image matches the on-screen layout exactly (row names / column names / gradient / ident line / dendrogram / border), but its total pixel count scales with the DPI.',

            /* ---- Main toolbar / dialogs ---- */
            'tip.editSearch':          'Search (Ctrl+F)',
            'tip.editFindSuspect':     'Find rows that look mis-parsed (cell count differs from the expected column count)',
            'tip.closeEsc':            'Close (Esc)',
            'ph.searchInput':          'Type what you want to find…',
            'tip.zoomOut':             'Zoom out 10%',
            'tip.zoomReset':           'Click to reset',
            'tip.zoomIn':              'Zoom in 10%',
            'tip.fitView':             'Fit to window',
            'tip.resetView':           'Reset view',

            /* ---- Rename-columns dialog ---- */
            'tip.closeNoSave':         'Close (without saving)',
            'tip.renameModeManual':    'Method 1: type a new name for every column; supports filtering, paging and CSV import/export',
            'tip.renameModeDelim':     'Method 2: split each column name by a delimiter and keep only the chosen segment as the new name (suits names such as sample_1 / S1_DMSO)',
            'tip.renameFilter':        'Filter the columns in this dialog by the current or original column name, which makes it easy to locate the sample you want to change; what you already typed is not affected',
            'ph.renameFilter':         'Filter column names (only columns containing the word are shown)',
            'tip.renamePageSize':      'How many columns each page of this dialog shows',
            'tip.renameExport':        'Export the new column names you have typed as a CSV (left = original name, right = new name)',
            'tip.renameImport':        'Import replacements from a CSV (two columns: original name, new name)',
            'tip.renameDelim':         'Split every column name into segments by this character',
            'ph.renameDelim':          'e.g. _',
            'al.renameDelimCaret':     'Suggested symbols',
            'tip.renameDelimPart':     'Which segment to keep (counting from 1)',
            'tip.renameDelimApply':    'Write the delimiter-based result into the right column (you can switch back to method 1 to keep editing)',
            'tip.renameClear':         'Clear every replacement and restore the original column names',
            'tip.renameApply':         'Replace with the new names typed in the right column (columns left blank keep their original name)',
        },
    };

    /* ---------- 持久化 ---------- */
    var STORAGE_KEY = 'countpal.lang';
    var SUPPORTED = ['zh', 'en'];
    var DEFAULT_LANG = 'zh';

    function readLang() {
        try {
            var v = localStorage.getItem(STORAGE_KEY);
            if (SUPPORTED.indexOf(v) >= 0) return v;
        } catch (_) { /* localStorage 不可用时忽略 */ }
        return DEFAULT_LANG;
    }

    function writeLang(v) {
        try { localStorage.setItem(STORAGE_KEY, v); } catch (_) { /* 忽略 */ }
    }

    /* ---------- 状态 ---------- */
    var _lang = readLang();
    var _listeners = [];
    var _origZhAttr = 'data-i18n-orig-zh';
    var _map = Object.create(null);   // zh → 当前 lang 映射（zh 模式为空对象）
    var _mapNorm = Object.create(null);  // 同上但 key 已归一化空白，供 Pass 2 (元素级 textContent) 用

    /* ---------- 构造映射 ---------- */
    function rebuildMap() {
        _map = Object.create(null);
        _mapNorm = Object.create(null);
        if (_lang === 'zh') return;
        var zhDict = STRINGS.zh;
        var tgtDict = STRINGS[_lang] || STRINGS[DEFAULT_LANG];
        for (var k in zhDict) {
            if (!Object.prototype.hasOwnProperty.call(zhDict, k)) continue;
            var z = zhDict[k];
            var e = tgtDict[k];
            if (z && e && z !== e) {
                _map[z] = e;
                var nz = z.replace(/\s+/g, ' ').trim();
                if (nz) _mapNorm[nz] = e;   // 归一化表：给多行 / 带缩进的提示文案兜底
            }
        }
    }
    rebuildMap();

    /* ---------- API ---------- */
    function t(key, vars) {
        var tbl = STRINGS[_lang] || STRINGS[DEFAULT_LANG];
        var s = (tbl && tbl[key]) || (STRINGS[DEFAULT_LANG] && STRINGS[DEFAULT_LANG][key]) || key;
        if (vars && typeof s === 'string') {
            s = s.replace(/\{(\w+)\}/g, function (_, k) {
                return (vars[k] != null) ? String(vars[k]) : ('{' + k + '}');
            });
        }
        return s;
    }

    function getLang() { return _lang; }

    function setLang(l) {
        if (SUPPORTED.indexOf(l) < 0) {
            console.warn('[CP_I18N] unsupported lang:', l);
            return;
        }
        if (l === _lang) return;
        _lang = l;
        writeLang(l);
        rebuildMap();
        applyTranslations();
        for (var i = 0; i < _listeners.length; i++) {
            try { _listeners[i](l); } catch (e) { console.error(e); }
        }
    }

    function onChange(fn) {
        if (typeof fn === 'function') _listeners.push(fn);
    }

    /* ---------- 单个 text node 翻译单元 ----------
     *  - 已标记 _origZhAttr 的节点：根据当前 lang 决定还原/翻译
     *  - 未标记的节点：仅当 core 在 _map 中才翻译并标记
     *  - zh 模式：_map 为空 → 任何节点走"已标记还原"分支
     * --------------------------------------------------------------------- */
    function isSkipNode(n) {
        var p = n.parentElement;
        if (!p) return true;
        var tag = p.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return true;
        if (p.classList && p.classList.contains('i18n-skip')) return true;
        return false;
    }

    function translateTextNode(n) {
        if (!n || !n.parentElement) return;
        if (isSkipNode(n)) return;
        if (!n.nodeValue || !n.nodeValue.length) return;
        var pe = n.parentElement;
        var origZh = pe.getAttribute(_origZhAttr);
        if (origZh !== null) {
            // 已翻译过：根据当前 lang 决定还原 zh 还是翻译到 tgt
            var leading = (origZh.match(/^\s*/) || [''])[0];
            var trailing = (origZh.match(/\s*$/) || [''])[0];
            var core = origZh.slice(leading.length, origZh.length - trailing.length);
            var translated = _lookup(core);        // zh 模式下 _map 为空 → 回退到 core（原 zh）
            if (translated === undefined) translated = core;
            var newVal = leading + translated + trailing;
            if (n.nodeValue !== newVal) n.nodeValue = newVal;
            // 切回 zh 后清掉标记，避免无谓写入
            if (_lang === 'zh') pe.removeAttribute(_origZhAttr);
        } else {
            // 第一次遍历：只有查得到译文才翻译
            var raw = n.nodeValue;
            var trimmed = raw.trim();
            if (!trimmed) return;
            var hit = _lookup(trimmed);
            if (hit !== undefined) {
                var leading2 = (raw.match(/^\s*/) || [''])[0];
                var trailing2 = (raw.match(/\s*$/) || [''])[0];
                n.nodeValue = leading2 + hit + trailing2;
                pe.setAttribute(_origZhAttr, raw);
            }
        }
    }

    /* ---------- applyTranslations ----------
     *  遍历 DOM text node + 关键 attribute（title / aria-label），应用翻译。
     *  - 排除 <script> / <style> / <noscript> / .i18n-skip
     *  - 整串匹配（trim 后查表），避免子串误伤
     *  - 保留原文本前后空白
     *  - 双向切换：zh ↔ en（依赖 _origZhAttr 缓存原 zh）
     * --------------------------------------------------------------------- */
    var I18N_ATTRS = ['title', 'aria-label', 'placeholder', 'data-tt'];
    var I18N_ATTR_MARKER = 'data-i18n-attr-orig';

    /* 查表：先精确，再归一化兜底（_ws1 见下方 Pass 2 处的定义，函数声明会提升） */
    function _lookup(zhText) {
        if (zhText == null) return undefined;
        if (_map[zhText] !== undefined) return _map[zhText];
        var n = _ws1(zhText);
        if (n && _mapNorm[n] !== undefined) return _mapNorm[n];
        return undefined;
    }

    function _isSkippedEl(el) {
        if (!el) return true;
        if (el.classList && el.classList.contains('i18n-skip')) return true;
        var tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return true;
        return false;
    }

    function translateAttr(el, attr) {
        if (_isSkippedEl(el)) return;
        if (!el.hasAttribute(attr)) return;
        var cur = el.getAttribute(attr);
        if (!cur) return;
        var trimmed = cur.trim();
        if (!trimmed) return;
        var markAttr = I18N_ATTR_MARKER + '-' + attr;
        var origZh = el.getAttribute(markAttr);
        if (origZh !== null) {
            // 已翻译过：按当前 lang 决定
            var translated = _lookup(origZh);
            if (translated === undefined) translated = origZh;
            if (cur !== translated) el.setAttribute(attr, translated);
            if (_lang === 'zh') el.removeAttribute(markAttr);
        } else {
            var hit = _lookup(trimmed);
            if (hit !== undefined) {
                el.setAttribute(attr, hit);
                el.setAttribute(markAttr, cur);
            }
        }
    }

    function _walkerFilter(n) {
        if (!n.nodeValue || !n.nodeValue.length) return NodeFilter.FILTER_REJECT;
        var p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        var tag = p.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return NodeFilter.FILTER_REJECT;
        if (p.classList && p.classList.contains('i18n-skip')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
    }

    function applyTranslations(root) {
        if (!document || !document.createTreeWalker) return;
        root = root || document.body;
        if (!root) return;

        // 0) <html lang> + <title>（在 head 里，不在 body 的 walker 范围内）
        translateDocMeta();

        // 1) text node
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode: _walkerFilter,
        });
        var node;
        while ((node = walker.nextNode())) translateTextNode(node);

        // 2) 关键 attribute（title / aria-label / placeholder / data-tt）
        var sel = '[title], [aria-label], [placeholder], [data-tt], optgroup[label]';
        var els = root.querySelectorAll ? root.querySelectorAll(sel) : [];
        for (var i = 0; i < els.length; i++) {
            if (_isSkippedEl(els[i])) continue;
            for (var j = 0; j < I18N_ATTRS.length; j++) {
                translateAttr(els[i], I18N_ATTRS[j]);
            }
            // <optgroup label="…"> 也要翻译
            if (els[i].tagName === 'OPTGROUP') translateAttr(els[i], 'label');
        }

        // 3) Pass 2: 元素级 textContent 匹配（处理 <b>/<br>/<code> 等分隔的结构化文本）
        //    规则：元素有 children（带子 markup）→ 用 textContent.trim() 查 _map
        //    若命中：把元素内所有 text node 重写为译文（保留 <b>/<code> 等子 markup，但中文清空）
        applyElementTextContent(root);

        // 4) Pass 3: data-i18n 元素级强制翻译（清空内容并写入完整译文，用于含 inline markup 的复杂段落）
        applyDataI18n(root);
    }

    /* ---------- 文档级元信息（<title> / <html lang>） ----------
     * <title> 在 <head> 里，applyTranslations 的 walker 只扫 body → 单独处理。
     * 规则：<title> 的整串文本在 _map 里查到就替换（键即整条 zh 标题）。
     * --------------------------------------------------------------------- */
    var _origTitle = null;
    function translateDocMeta() {
        if (typeof document === 'undefined') return;

        // <html lang>
        try {
            if (document.documentElement) {
                var wantLang = (_lang === 'en') ? 'en' : 'zh-CN';
                if (document.documentElement.getAttribute('lang') !== wantLang) {
                    document.documentElement.setAttribute('lang', wantLang);
                }
            }
        } catch (_) { /* 忽略 */ }

        // <title>
        try {
            var cur = document.title;
            if (!_origTitle) _origTitle = cur;
            if (_lang === 'zh') {
                if (cur !== _origTitle) document.title = _origTitle;
                return;
            }
            var en = _lookup(cur);
            if (en === undefined) en = _lookup(_origTitle);
            if (en !== undefined && document.title !== en) document.title = en;
        } catch (_) { /* 忽略 */ }
    }

    /* ---------- Pass 2: 元素级 textContent 匹配 ----------
     * 解决类似 <p>foo<b>bar</b>baz</p> 中 "foo" / "baz" 不是完整词句的难题。
     * 当且仅当元素完整 textContent 与 _mapNorm 中某 zh 键完全匹配（忽略前后空白），
     * 才进入替换阶段：清空所有直接 text node 的内容（丢弃外层中文），
     * 而让行内的 <b>/<code> 等子 markup 保持已有的（已被 Pass 1 翻译过的）内容。
     *
     * 关于空白：HTML 源码可能缩进，textContent 内部含换行/多空格。
     * 做法：把 textContent 与 _map 的 zh 键都按"连续空白压成单个空格"归一化后比对。
     * 这样 STRINGS.zh 里可以写紧凑写法（甚至包含 \n），HTML 源码可以正常缩进。
     * --------------------------------------------------------------------- */
    function _ws1(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

    var _TC_STASH = 'data-i18n-tc-orig-html';

    function applyElementTextContent(root) {
        if (!root || !root.querySelectorAll) return;
        var tags = 'p,li,h1,h2,h3,h4,h5,h6,div,span,td,th,button,label,a,caption,figcaption';
        var all = root.querySelectorAll(tags);
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (!el || !el.children || el.children.length === 0) continue;        // pass 1 已处理
            if (_isSkippedEl(el)) continue;
            if (el.closest && el.closest('.i18n-skip')) continue;
            if (el.hasAttribute && el.hasAttribute('data-i18n')) continue;       // 交给 pass 3
            var tag = el.tagName;
            if (tag === 'PRE' || tag === 'CODE' || tag === 'SCRIPT' ||
                tag === 'STYLE' || tag === 'SVG' || tag === 'NOSCRIPT') continue;
            var tc = el.textContent;
            if (!tc) continue;
            var nTc = _ws1(tc);
            if (!nTc) continue;
            var translated = _mapNorm[nTc];
            if (translated === undefined) {
                // 查不到译文 —— zh 模式下说明这里被翻过，需要还原原始中文
                if (_lang === 'zh') {
                    var origHtml = el.getAttribute(_TC_STASH);
                    if (origHtml !== null && el.innerHTML !== origHtml) el.innerHTML = origHtml;
                    el.removeAttribute(_TC_STASH);
                }
                continue;
            }

            // 首次翻译前先存一份原始 innerHTML（切回中文时整体还原）
            if (el.getAttribute(_TC_STASH) === null) el.setAttribute(_TC_STASH, el.innerHTML);

            // 收集所有直接 text node，把非最后一个的都清空（避免与子 markup 文本重复），
            // 最后一个 text node 整段重写为译文。
            var textNodes = [];
            for (var j = 0; j < el.childNodes.length; j++) {
                if (el.childNodes[j].nodeType === 3) textNodes.push(el.childNodes[j]);
            }
            if (textNodes.length === 0) continue;
            for (var k = 0; k < textNodes.length - 1; k++) {
                textNodes[k].nodeValue = '';
            }
            textNodes[textNodes.length - 1].nodeValue = translated;
            el.removeAttribute(_origZhAttr);   // 旧的分片缓存已失效，避免下次切语言时误用
        }
    }

    /* ---------- Pass 3: data-i18n 元素级强制翻译 ----------
     * 用法：<p data-i18n="rename.modalDesc">…整段中文…</p>
     * 翻译时：用 STRINGS[lang][key] 的内容整体替换元素内容。
     *   · 译文允许内联 HTML（<b>/<code>/<br>），这样加粗、代码体、换行都能保留；
     *   · 译文内容全部来自本地 STRINGS 常量，不含用户输入，可安全用 innerHTML。
     * 适用于：含较多 inline 元素（<b>/<code>/<br>）的长段落，整体替换比逐节翻译更准确。
     * --------------------------------------------------------------------- */
    function applyDataI18n(root) {
        if (!root || !root.querySelectorAll) return;
        var els = root.querySelectorAll('[data-i18n]');
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (_isSkippedEl(el)) continue;
            if (el.closest && el.closest('.i18n-skip')) continue;
            var key = el.getAttribute('data-i18n');
            if (!key) continue;

            if (_lang === 'zh') {
                // 切回中文：还原首次翻译前保存的原始内容
                var orig = el.getAttribute(_DI_STASH);
                if (orig !== null) {
                    if (el.innerHTML !== orig) el.innerHTML = orig;
                    el.removeAttribute(_DI_STASH);
                }
                continue;
            }

            var en = STRINGS[_lang] && STRINGS[_lang][key];
            if (!en) continue;
            // 首次翻译前保存原始内容，供切回中文时还原
            if (el.getAttribute(_DI_STASH) === null) el.setAttribute(_DI_STASH, el.innerHTML);
            // 译文可含内联 markup（<b>/<code>/<br>）——用 innerHTML 保留样式
            el.innerHTML = en;
        }
    }
    var _DI_STASH = 'data-i18n-orig-html';

    /* ---------- MutationObserver ----------
     *  监听 DOM 变化，处理 countpal.js 运行时动态 setTextContent 的中文字符串
     *  （如 "未启用" / "已载入" / toast / status hint）。
     *  重入防护：translateTextNode 在已翻译节点上若新值与当前值相同，则不会写入
     *  → 不会触发新的 mutation → 无重入。
     * --------------------------------------------------------------------- */
    var _observer = null;

    function _translateSubtree(root) {
        if (!root) return;
        if (root.nodeType === 3) { translateTextNode(root); return; }
        if (root.nodeType !== 1) return;
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode: _walkerFilter,
        });
        var node;
        while ((node = walker.nextNode())) translateTextNode(node);
    }

    function startObserver() {
        if (_observer) return;
        if (typeof window === 'undefined' || !window.MutationObserver) return;
        if (!document.body) return;
        _observer = new MutationObserver(function (muts) {
            for (var i = 0; i < muts.length; i++) {
                var m = muts[i];
                if (m.type === 'characterData') {
                    translateTextNode(m.target);
                } else if (m.type === 'childList') {
                    for (var j = 0; j < m.addedNodes.length; j++) {
                        _translateSubtree(m.addedNodes[j]);
                    }
                }
            }
        });
        _observer.observe(document.body, {
            childList: true,
            characterData: true,
            subtree: true,
        });
    }

    /* ---------- 自动初始化 ---------- */
    function autoInit() {
        if (typeof document === 'undefined') return;
        var onReady = function () {
            applyTranslations();
            startObserver();
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', onReady);
        } else {
            onReady();
        }
    }

    /* ---------- 暴露 ---------- */
    root.CP_I18N = {
        t:                  t,
        getLang:            getLang,
        setLang:            setLang,
        onChange:           onChange,
        applyTranslations:  applyTranslations,
        translateTextNode:  translateTextNode,
        LANG:               _lang,
        SUPPORTED:          SUPPORTED,
    };

    // 启动时自动跑
    autoInit();
})(typeof window !== 'undefined' ? window : this);
