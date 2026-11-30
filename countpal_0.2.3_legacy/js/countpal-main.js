/* =====================================================================
 * CountPal —— bulk RNA-seq 计数矩阵查看器 · 纯原生 JS（拆分后的第 7 份，最后加载）
 *
 * 本份（countpal-main.js）：控件事件绑定与页面启动。
 * 依赖前面 6 份暴露的全部全局函数 / 常量（见各文件头部注释）。
 * ===================================================================== */
'use strict';

/* ---------------- 事件绑定 ---------------- */
function bindEvents() {
    els.loadUrlBtn.addEventListener('click', async () => {
        try { await loadFromUrl(false); } catch (e) { /* 已提示 */ }
    });
    els.openFileBtn.addEventListener('click', () => els.fileInput.click());
    els.fileInput.addEventListener('change', async () => {
        const f = els.fileInput.files && els.fileInput.files[0];
        if (f) { try { await loadFromFileObject(f); } catch (e) { /* 已提示 */ } }
        els.fileInput.value = '';
    });

    // 拖放：把 CSV 拖到本窗口任意位置（包括右侧表格区）都可打开
    const dz = els.dropZone;
    dz.addEventListener('click', () => els.fileInput.click());
    const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    let dragDepth = 0;
    document.addEventListener('dragenter', e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth++;
        dz.classList.add('dragover');
    });
    document.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
    document.addEventListener('dragleave', e => {
        if (!hasFiles(e)) return;
        if (--dragDepth <= 0) { dragDepth = 0; dz.classList.remove('dragover'); }
    });
    document.addEventListener('drop', async e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth = 0;
        dz.classList.remove('dragover');
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) { try { await loadFromFileObject(f); } catch (err) { /* 已提示 */ } }
    });

    // 分页
    els.prevBtn.addEventListener('click', () => { if (state.page > 0) { state.page--; renderTable(); } });
    els.nextBtn.addEventListener('click', () => { state.page++; renderTable(); });
    els.pageSizeSel.addEventListener('change', () => { state.pageSize = +els.pageSizeSel.value; state.page = 0; renderTable(); });
    els.lowExprToggle.addEventListener('change', () => {
        state.lowExprOn = els.lowExprToggle.checked;
        els.lowExprVal.disabled = !state.lowExprOn;
        state.page = 0;
        renderTable();
    });
    els.lowExprVal.addEventListener('input', () => {
        const v = Number(els.lowExprVal.value);
        state.lowExprVal = (els.lowExprVal.value !== '' && isFinite(v) && v >= 0) ? v : 0;
        state.page = 0;
        renderTable();
    });
    // 【基因长度列】互斥复选（auto / manual / append）+ 对应下拉
    els.autoLenToggle.addEventListener('change', () => {
        if (els.autoLenToggle.checked) {
            els.manualLenToggle.checked = false;
            if (els.appendLenToggle) els.appendLenToggle.checked = false;
        }
        setLenMode(els.autoLenToggle.checked ? 'auto' : 'none');
    });
    els.manualLenToggle.addEventListener('change', () => {
        if (els.manualLenToggle.checked) {
            els.autoLenToggle.checked = false;
            if (els.appendLenToggle) els.appendLenToggle.checked = false;
        }
        setLenMode(els.manualLenToggle.checked ? 'manual' : 'none');
    });
    if (els.appendLenToggle) els.appendLenToggle.addEventListener('change', () => {
        onAppendLenToggle(els.appendLenToggle.checked);
    });
    if (els.appendLenSpeciesSel) els.appendLenSpeciesSel.addEventListener('change', () => {
        onSpeciesChange(els.appendLenSpeciesSel.value);
    });
    els.manualLenSel.addEventListener('change', () => {
        setManualLenCol(Number(els.manualLenSel.value));
    });

    // 列名替换弹窗（样本列名 → 新列名）
    els.renameBtn.addEventListener('click', openRenameModal);
    els.renameCloseBtn.addEventListener('click', closeRenameModal);
    els.renameCancelBtn.addEventListener('click', closeRenameModal);
    els.renameApplyBtn.addEventListener('click', applyRenameModal);
    els.renameClearBtn.addEventListener('click', clearRename);
    els.renamePrevBtn.addEventListener('click', () => { state._renamePage--; renderRenameRows(); });
    els.renameNextBtn.addEventListener('click', () => { state._renamePage++; renderRenameRows(); });
    els.renamePageSize.addEventListener('change', () => { state._renamePage = 0; renderRenameRows(); });
    els.renameFilter.addEventListener('input', () => {
        state._renameFilter = els.renameFilter.value.trim().toLowerCase();
        state._renamePage = 0;
        renderRenameRows();
    });
    // 弹窗内输入（事件委托）：写入草稿，不直接改数据
    els.renameTbody.addEventListener('input', e => {
        const t = e.target;
        if (!t || !t.matches || !t.matches('input[type="text"]')) return;
        const base = t.dataset.base;
        if (base == null) return;
        state._renameDraft.set(base, t.value);
        const filled = renameDraftCount();
        els.renameStatus.textContent = filled
            ? CP_I18N.t('rename.draftFilledFmt', { n: filled.toLocaleString('en-US') })
            : CP_I18N.t('rename.draftBlankHint');
    });
    // 方式切换：手动 / 按分隔符
    if (els.renameTabManual) els.renameTabManual.addEventListener('click', () => switchRenameMode('manual'));
    if (els.renameTabDelim)  els.renameTabDelim.addEventListener('click',  () => switchRenameMode('delim'));
    // 方式二控件
    // 分隔符：input + datalist 合成一个。datalist 选中会自动触发 input 事件，无需再单独监听 change
    if (els.renameDelim) els.renameDelim.addEventListener('input', () => {
        state._renameDelim = els.renameDelim.value;
        updateDelimPartOptions();
        renderDelimRows();
    });
    if (els.renameDelimPart) els.renameDelimPart.addEventListener('change', () => {
        state._renameDelimPart = parseInt(els.renameDelimPart.value, 10) || 0;
        renderDelimRows();
    });
    if (els.renameDelimApplyBtn) els.renameDelimApplyBtn.addEventListener('click', applyDelimRename);
    // 方式一：CSV 导入 / 导出
    if (els.renameExportCsvBtn) els.renameExportCsvBtn.addEventListener('click', exportRenameCsv);
    if (els.renameImportCsvBtn) els.renameImportCsvBtn.addEventListener('click', () => {
        if (els.renameImportCsvFile) els.renameImportCsvFile.click();
    });
    if (els.renameImportCsvFile) els.renameImportCsvFile.addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) importRenameCsv(f);
        e.target.value = '';   // 允许再次选择同一文件
    });
    // 点击遮罩空白处 / 按 Esc 关闭（不保存）
    els.renameModal.addEventListener('click', e => { if (e.target === els.renameModal) closeRenameModal(); });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !els.renameModal.hidden) closeRenameModal();
    });

    // 行名来源：勾选即生效（不用【应用】按钮）
    if (els.idSelSym) els.idSelSym.addEventListener('change', () => applyRowNameSource('sym'));
    if (els.idSelId)  els.idSelId.addEventListener('change', () => applyRowNameSource('id'));
    els.mapMartToggle.addEventListener('change', () => onMapToggle('mart', els.mapMartToggle.checked));
    els.mapOrgdbToggle.addEventListener('change', () => onMapToggle('orgdb', els.mapOrgdbToggle.checked));
    els.speciesSel.addEventListener('change', () => { onSpeciesChange().catch(() => {}); });
    if (els.nameKeepSel) els.nameKeepSel.addEventListener('change', onNameKeepChange);
    els.normRaw.addEventListener('change', () => selectNormKind('raw'));
    els.normCpm.addEventListener('change', () => selectNormKind('cpm'));
    els.normTpm.addEventListener('change', () => selectNormKind('tpm'));
    els.normFpkm.addEventListener('change', () => selectNormKind('fpkm'));
    // 基因长度列的指定 / 改换 / 提示都已在【基因长度列】卡片里完成；这里不再维护 lenCol 下拉

    bindEditEvents();          // 表格清洗 / 编辑弹窗（Excel 式编辑）

    // 顶部右上角 ? 按钮已改为 <a target="_blank" href="help.html">，无需 JS 绑定
    els.sourceUrl.addEventListener('keydown', e => { if (e.key === 'Enter') els.loadUrlBtn.click(); });

    // ---- 四 tab 切换 ----
    [['tabImport', 'import'], ['tabProcess', 'process'], ['tabAnalysis', 'analysis'], ['tabPlot', 'plot']]
        .forEach(([k, name]) => {
            const btn = els[k];
            if (btn) btn.addEventListener('click', () => switchTab(name));
        });

    // 分析层 GOI 列表 + 样本筛选（仅在 Tab 3 / Tab 4 使用）
    //   统一 .filter-card 框架：每个卡片右上角 [粘贴] / [勾选] 小开关；
    //   勾选面板顶部有【全选 / 全不选 / 反选】工具条；
    //   粘贴面板失焦或 Ctrl/Cmd+Enter 自动应用。
    //   「应用」按钮 = 提交当前面板的录入；「清空」= 移除当前筛选。
    //   - 样本卡片：第 1 步，默认勾选
    //   - GOI 卡片  ：第 2 步，默认粘贴
    const _sampleCard = cardEls && cardEls.sample;
    const _goiCard    = cardEls && cardEls.goi;
    if (_sampleCard) {
        bindFilterMode(_sampleCard, mode => {
            if (mode === 'check' && typeof rebuildSampleList === 'function') rebuildSampleList();
        });
        setFilterMode(_sampleCard, _sampleCard.dataset.defaultMode || 'check');
    }
    if (_goiCard) {
        bindFilterMode(_goiCard, mode => {
            // 切到勾选面板时重建勾选列表（按当前搜索过滤刷新）
            if (mode === 'check' && typeof rebuildGoiList === 'function') rebuildGoiList();
        });
        setFilterMode(_goiCard, _goiCard.dataset.defaultMode || 'paste');
    }

    // 勾选面板工具条（全选 / 全不选 / 反选）：两个卡片各一份，行为完全一致
    bindFilterCheckToolbar(_sampleCard, els.sampleList, applySampleFromCheck);
    bindFilterCheckToolbar(_goiCard,    els.goiList,    applyGOIFromCheck);

    // 粘贴面板：失焦 / Ctrl+Enter 自动应用；空内容时清空筛选（与手动「清空」一致）
    bindPasteAutoApply(els.sampleListText, applySampleFromPaste, applySampleClear);
    bindPasteAutoApply(els.goiText,        applyGOIFromPaste,    applyGOIClear);

    // 公共按钮：应用 / 清空
    if (els.goiApplyBtn)    els.goiApplyBtn.addEventListener('click',    () => applyGOIFromPaste(true));
    if (els.goiClearBtn)    els.goiClearBtn.addEventListener('click',    () => applyGOIClear());
    if (els.sampleApplyBtn) els.sampleApplyBtn.addEventListener('click', () => applySampleFromPaste(true));
    if (els.sampleClearBtn) els.sampleClearBtn.addEventListener('click', () => applySampleClear());

    // 勾选列表搜索框（实时过滤）：两个卡片各一份
    if (els.goiListSearch)    els.goiListSearch.addEventListener('input',    () => { if (typeof rebuildGoiList    === 'function') rebuildGoiList();    });
    if (els.sampleSearch)     els.sampleSearch.addEventListener('input',     () => { if (typeof rebuildSampleList === 'function') rebuildSampleList(); });

    // 热图控件
    bindHeatmapControls();
}

/* ---------------- 启动 ---------------- */
function init() {
    cacheEls();
    cacheCards();
    bindEvents();
    bindBottomActions();
    if (typeof initDelimDropdown === 'function') initDelimDropdown();
    initTooltips();          // 悬停提示（data-tt）：卡片说明、映射源状态等
    if (els.autoLenToggle) els.autoLenToggle.checked = state.autoLenOn;

    // —— 时间轴卡片初始配色 —— 没有任何数据 = 全部 pending，载入后再由各模块切换
    setCardApplied('load', false);          // 数据源 = 待载入
    // 基因长度列卡片 = auto / manual / append 任一启用即认为已配好（默认 auto 开）
    setCardApplied('autoLen', state.autoLenOn || state.manualLenOn || state.appendLenOn);
    setCardApplied('clean', false);         // 清洗与编辑 = 暂未做过
    setCardApplied('stats', false);         // 统计概览 = 待数据
    setCardApplied('rename', false);        // 列名替换 = 暂未应用
    setCardApplied('map', false);           // Ensembl → Symbol = 暂未启用
    setCardDisabled('map', true);           // 无 Ensembl 数据前一直灰显
    setCardApplied('norm', false);          // 表达量换算 = 当前 raw
    setCardApplied('goi', false);           // GOI 筛选 = 暂未启用
    setCardApplied('sample', false);        // 样本筛选 = 全选 = 视为未应用（不过滤）
    setCardApplied('heatmap', false);       // 热图 = 默认参数 = 视为未应用

    // 顶部状态徽章
    if (els.loadBadge) {
        els.loadBadge.textContent = CP_I18N.t('common.unloaded');
        els.loadBadge.classList.remove('badge-ok', 'badge-warn', 'badge-new');
        els.loadBadge.classList.add('badge-idle');
    }
    if (els.loadInfo) els.loadInfo.textContent = CP_I18N.t('src.notLoaded');

    state.tabUIDefaults = Object.fromEntries(TAB_ORDER.map(tab => [tab, captureTabUI(tab)]));

    // 首次进入按 ?tab=… 决定显示哪个 tab（便于直链）
    const params = new URLSearchParams(location.search);
    const t = params.get('tab');
    const valid = ['import', 'process', 'analysis', 'plot'];
    switchTab(valid.includes(t) ? t : (state.activeTab || 'import'));
    // 自动载入（用于深度链接 / 测试）
    const autoUrl = params.get('autoload');
    if (autoUrl) {
        setTimeout(() => {
            if (els.sourceUrl) els.sourceUrl.value = autoUrl;
            if (els.loadUrlBtn) els.loadUrlBtn.click();
        }, 200);
    }
}

/* 各侧栏的控件、卡片样式和展示状态随 Tab 独立保存；这里只读写 DOM，不触发控件事件。 */
function captureTabUI(name) {
    const panel = document.getElementById('panel' + name[0].toUpperCase() + name.slice(1));
    if (!panel) return null;
    return {
        controls: Array.from(panel.querySelectorAll('input[id], textarea[id], select[id]')).map(el => ({
            id: el.id, value: el.value, checked: el.checked, disabled: el.disabled
        })),
        cards: Array.from(panel.querySelectorAll('.timeline-card')).map(el => ({
            key: el.dataset.card, applied: el.dataset.applied === 'true',
            disabled: el.classList.contains('is-disabled')
        })),
        modes: Array.from(panel.querySelectorAll('.filter-card')).map(el => ({
            key: el.dataset.card,
            mode: el.querySelector('.mode-opt.is-active')?.dataset.mode || el.dataset.defaultMode
        })),
        notices: Array.from(panel.querySelectorAll('.filter-notice')).map(el => ({
            card: el.closest('.filter-card')?.dataset.card, html: el.innerHTML,
            hidden: el.hidden, className: el.className
        })),
        cardInfo: Array.from(panel.querySelectorAll('.timeline-card')).map(el => ({
            key: el.dataset.card, html: el.querySelector('.card-info')?.innerHTML || ''
        })),
        pageSize: els.pageSizeSel ? els.pageSizeSel.value : 200
    };
}
function restoreTabUI(name, ui) {
    if (!ui) return;
    const panel = document.getElementById('panel' + name[0].toUpperCase() + name.slice(1));
    for (const item of ui.controls) {
        const el = item.id && document.getElementById(item.id);
        if (!el || !panel || !panel.contains(el)) continue;
        el.value = item.value;
        if ('checked' in el) el.checked = item.checked;
        el.disabled = item.disabled;
    }
    for (const item of ui.cards) {
        if (!panel) continue;
        const card = panel.querySelector(`.timeline-card[data-card="${item.key}"]`);
        if (!card) continue;
        // 跳过 stats：它是派生卡（完全由 state.rows.length 决定），
        //   applySnapshot 末尾会强制刷一次；tabUI 里 capture 的 applied 值不能用来恢复
        //   （否则 applySnapshot 刚设好的 true 会被这里打回 false）。
        if (item.key === 'stats') continue;
        card.dataset.applied = item.applied ? 'true' : 'false';
        card.classList.toggle('is-applied', item.applied);
        card.classList.toggle('is-pending', !item.applied);
        card.dataset.disabled = item.disabled ? 'true' : 'false';
        card.classList.toggle('is-disabled', item.disabled);
    }
    for (const item of ui.modes) {
        const card = panel && panel.querySelector(`.filter-card[data-card="${item.key}"]`);
        if (!card) continue;
        card.querySelectorAll('.mode-opt').forEach(el => {
            const active = el.dataset.mode === item.mode;
            el.classList.toggle('is-active', active);
            el.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        card.querySelectorAll('.filter-pane').forEach(el => { el.hidden = el.dataset.pane !== item.mode; });
    }
    for (const item of ui.notices) {
        const el = panel && panel.querySelector(`.filter-card[data-card="${item.card}"] .filter-notice`);
        if (el) { el.innerHTML = item.html; el.hidden = item.hidden; el.className = item.className; }
    }
    for (const item of ui.cardInfo) {
        const card = panel && panel.querySelector(`.timeline-card[data-card="${item.key}"]`);
        const el = card && card.querySelector('.card-info');
        if (el) el.innerHTML = item.html;
    }
    if (name === state.activeTab) {
        els.pageSizeSel.value = ui.pageSize;
        state.pageSize = +ui.pageSize;
    }
    // 热图卡：restoreTabUI 不会同步 div[hidden]，让行名 ident 显隐跟随 rowLabelsMode
    if (name === 'plot' && window.cpAnalysis && cpAnalysis.syncHeatmapRowIdentBox) {
        cpAnalysis.syncHeatmapRowIdentBox();
    }
}
function resetTab(name) {
    state.tabSnapshots[name] = null;
    state.tabUI[name] = null;
    state.receivedData[name] = null;
    if (name === state.activeTab) clearTabState();
    restoreTabUI(name, state.tabUIDefaults[name]);
    if (name === 'analysis') {
        els.goiList.innerHTML = '';
        els.sampleList.innerHTML = '';
        els.goiInfo.textContent = CP_I18N.t('process.disabled');
        els.sampleCount.textContent = CP_I18N.t('common.colCountFmt');
    }
    if (name === 'plot') {
        els.hmInfo.textContent = '';
        const ctx = els.heatmapCanvas.getContext('2d');
        ctx.clearRect(0, 0, els.heatmapCanvas.width, els.heatmapCanvas.height);
    }
    if (name === 'process') {
        els.renameInfo.textContent = CP_I18N.t('rename.renameInfoEmpty');
        els.normStatusTxt.textContent = '';
        els.normInfoTxt.textContent = '';
        els.mapInfoTxt.textContent = '';
        updateAutoLenInfo();
        // normLenSel 旧版本是 norm 卡片里的"基因长度列"下拉，已挪到【基因长度列】卡片；
        //   这里保守判空，避免 tab 切换在历史快照恢复时被残影 DOM 触发异常。
        if (els.normLenSel) els.normLenSel.replaceChildren();
        els.mapCard.hidden = true;
        els.normCard.hidden = true;
        els.renameModal.hidden = true;
        state._renameDraft = new Map();
        state._renamePage = 0;
        state._renameFilter = '';
        state._renameMode = 'manual';
        state._renameDelim = '';
        state._renameDelimPart = 0;
        els.renameFilter.value = '';
        if (els.renameDelim) els.renameDelim.value = '';
        if (els.renameDelimPart) els.renameDelimPart.replaceChildren();
        switchRenameMode('manual');
    }
}

/* ---------------- 四 tab 切换 ---------------- */
function switchTab(name) {
    const tabs = { import: 'tabImport', process: 'tabProcess', analysis: 'tabAnalysis', plot: 'tabPlot' };
    const panels = { import: 'panelImport', process: 'panelProcess', analysis: 'panelAnalysis', plot: 'panelPlot' };
    if (!tabs[name]) return;

    const from = state.activeTab;

    if (from && from !== name) {
        if (from === 'import' && state.edit && state.edit.open && state.edit.dirty) commitEditorToState();
        if (els.pageSizeSel) state.pageSize = +els.pageSizeSel.value;
        if (state.rows && state.rows.length) state.tabSnapshots[from] = cloneTabData();
        state.tabUI[from] = captureTabUI(from);
    }

    state.activeTab = name;

    // —— 切到后：加载目标 tab 的数据。
    //   有快照 = 该 tab 已经接收过「应用」数据，恢复之；
    //   无快照 = 该 tab 还没从上一个 tab 接收过数据，清空主表（保持「无数据」视图）。
    if (state.tabSnapshots[name]) {
        applySnapshot(state.tabSnapshots[name]);
    } else {
        clearTabState();
    }
    restoreTabUI(name, state.tabUI[name] || state.tabUIDefaults[name]);
    if (els.pageSizeSel) els.pageSizeSel.value = state.pageSize;

    // 清除格式化缓存，确保每个 Tab 独立计算（Tab 3 的小数检测）
    delete state._hasDecimalCache;
    
    // 长度列索引随工作快照恢复；不在导航时重新运行数据识别。

    for (const k of Object.keys(tabs)) {
        const btn = els[tabs[k]], panel = els[panels[k]];
        const active = k === name;
        if (btn) {
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        }
        if (panel) panel.classList.toggle('active', active);
    }
    // 主区：根据 tab 切换 editor ↔ table ↔ canvas
    //   Tab 1（import）→ 表格编辑器（内联在右侧主视图）
    //   Tab 2/3        → 只读数据表
    //   Tab 4（plot）  → 热图 canvas
    if (els.mainEdit) els.mainEdit.hidden = (name !== 'import');
    if (els.mainTable) els.mainTable.hidden = (name === 'plot' || name === 'import');
    if (els.mainCanvas) els.mainCanvas.hidden = (name !== 'plot');
    // 三张 statsCard 各自归属一个 tab（Tab 1/2/3），切到哪个 tab 就只显示那一张；
    //   Tab 4（plot）三张都隐藏。
    const _hasRows = !!(state.rows && state.rows.length);
    if (els.statsCard)         els.statsCard.hidden         = (name !== 'import'  || !_hasRows);
    if (els.statsCardProcess)  els.statsCardProcess.hidden  = (name !== 'process' || !_hasRows);
    if (els.statsCardAnalysis) els.statsCardAnalysis.hidden = (name !== 'analysis'|| !_hasRows);
    // 切到 Tab 1 时：若已加载数据且编辑器尚未填充，则填充一次（避免来回切 tab 时丢失未保存的修改）
    if (name === 'import' && state.rows && state.rows.length && !state.edit.open) {
        openEditModal();
    } else if (name === 'import' && state.rows && state.rows.length) {
        // 编辑器已开过、用户切到其他 tab 又切回来：仅把内联容器显示出来，保留工作副本
        if (els.mainEdit) els.mainEdit.hidden = false;
        if (els.editEmpty) els.editEmpty.hidden = true;
    } else if (name === 'import' && (!state.rows || !state.rows.length)) {
        // Tab 1 暂未加载数据：保持 mainEdit 容器可见，editEmpty（position:absolute; inset:0）
        //   会自动覆盖整个区域显示「未加载数据」空状态；
        //   之前写 mainEdit.hidden = true 是错的：editEmpty 是 mainEdit 的子节点，
        //   父级 hidden 后空状态也跟着不可见，右侧变成一片空白。
        if (els.mainEdit) els.mainEdit.hidden = false;
        if (els.editEmpty) els.editEmpty.hidden = false;
        els.tableCard && (els.tableCard.hidden = true);
    }
    // 切到 process/analysis：全量重渲染表格区（统计 / 表头 / 表体 / 分页）。
    //   之前只调 renderTable()，thead 不会重建 → 上游新应用过来的列名要等用户点一下
    //   排序（间接触发 renderHeader）才出现。这里一次性把三块都重画。
    if (name === 'process' || name === 'analysis') {
        if (typeof renderStats  === 'function') renderStats();
        if (typeof renderHeader === 'function') renderHeader();
        if (typeof renderTable  === 'function') renderTable();
        // Tab 2/3 根据数据状态显示 / 隐藏 tableCard
        const hasRows = !!(state.rows && state.rows.length);
        if (els.tableCard) els.tableCard.hidden = !hasRows;
        // 三个 statsCard 各自的 hidden 已在上面通用块里设置（每个 tab 只显示自己那张）
    }
    if (name === 'import') {
        if (typeof updateEditPanel === 'function') updateEditPanel();
        if (typeof updateIdCard === 'function') updateIdCard();
    }
    if (name === 'process') {
        updateRenameInfo();
        updateAutoLenInfo();
        updateMapCard();
        updateNormCard();
        if (state.appendLenOn && state.appendLenStats && state.appendLenStats.loading) {
            appendGeneLengthColumn();
        }
    }
    // 切到 Tab 3/4：列名 / 行名可能已变（替换、剥离长度列、换数据）→ 重建筛选勾选列表
    if (name === 'analysis' || name === 'plot') {
        try {
            // 优先用新命名空间（拆分后）；回退到旧命名空间（兼容）
            const ns = window.cpAnalysisTab3 || window.cpAnalysis || {};
            if (typeof ns.rebuildSampleList === 'function') ns.rebuildSampleList();
            if (name === 'analysis' && typeof ns.rebuildGoiList === 'function') ns.rebuildGoiList();
        } catch (e) { console.warn('rebuild filter lists failed:', e); }
    }
    // 切到 Tab 4 时：重绘热图（若已加载数据）
    if (name === 'plot') {
        // wrap 从 display:none 变回 flex 时 clientWidth = 0，下一帧重画一次
        requestAnimationFrame(() => drawHeatmap());
    }
    // 切 tab 后：刷新底部按钮可用状态（CSV / 还原 / 应用 的启用与否可能变化）
    refreshBottomActions();
}

// 语言切换时重画所有动态文案（按钮 title、表格头标签等由 JS 拼接出来的部分）
if (window.CP_I18N && typeof CP_I18N.onChange === 'function') {
    CP_I18N.onChange(function () {
        try { refreshBottomActions(); } catch (e) { console.error(e); }
        try { if (typeof refreshLoadStatus === 'function') refreshLoadStatus(); } catch (e) { console.error(e); }
        try { if (typeof updateAutoLenInfo === 'function') updateAutoLenInfo(); } catch (e) { console.error(e); }
        // 表格头 / GOI / 样本 等也含 CP_I18N.t() 拼接，触发一次空切也只重画一次；
        // 用 setTimeout(0) 让 setLang 内部的 applyTranslations 先跑完，再触发 re-render
        setTimeout(function () {
            try {
                if (typeof renderTable === 'function') renderTable();
                if (typeof drawHeatmap === 'function') drawHeatmap();
                // Tab 3 的 GOI / 样本 空态提示里也拼接过 CP_I18N.t()，需刷新
                if (state && state.activeTab === 'analysis') {
                    if (typeof window.rebuildGoiList === 'function')    window.rebuildGoiList();
                    if (typeof window.rebuildSampleList === 'function') window.rebuildSampleList();
                    if (typeof updateGoiInfo === 'function') updateGoiInfo();
                }
            } catch (e) { console.error(e); }
        }, 0);
    });
}

document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', init)
    : init();

/* =====================================================================
 * 五、Tab 数据流：应用 / 还原 / 下载 CSV
 * 每个 sidebar 底部的 [下载 CSV / 还原 / 应用 →] 三个按钮统一绑定。
 * 设计：state.tabSnapshots[N] = 上次「应用」时本 tab 数据的深克隆；
 *       state.originalSnapshot  = 第一次载入的原始 CSV（仅用于 Tab 1 的【还原】）。
 * ===================================================================== */
function bindBottomActions() {
    const box = document.getElementById('mainBottomActions');
    if (!box) return;
    const csvBtn     = box.querySelector('#mBtnCsv');
    const restoreBtn = box.querySelector('#mBtnRestore');
    const applyBtn   = box.querySelector('#mBtnApply');
    if (csvBtn)     csvBtn.addEventListener('click',     () => downloadCurrentTabCsv(state.activeTab));
    if (restoreBtn) restoreBtn.addEventListener('click', () => restoreTabFromPrev(state.activeTab));
    if (applyBtn)   applyBtn.addEventListener('click',   () => applyTabToNext(state.activeTab));
    refreshBottomActions();
}

function refreshBottomActions() {
    const box = document.getElementById('mainBottomActions');
    if (!box) return;
    const i = TAB_ORDER.indexOf(state.activeTab);
    const hasRows = !!(state.rows && state.rows.length);
    const csvBtn     = box.querySelector('#mBtnCsv');
    const restoreBtn = box.querySelector('#mBtnRestore');
    const applyBtn   = box.querySelector('#mBtnApply');
    
    // Tab 4（plot）没有表格，隐藏整个按钮组
    if (state.activeTab === 'plot') {
        box.style.display = 'none';
        return;
    }
    box.style.display = '';  // 恢复默认（CSS 里定义的 flex）

    // 编辑器分页器：只在 Tab 1 且有数据时显示（它挂在底部操作条最右侧）
    const pager = box.querySelector('#editPager');
    if (pager) pager.hidden = (state.activeTab !== 'import' || !hasRows);

    if (csvBtn) csvBtn.disabled = !hasRows;
    // 还原：Tab 1 用 originalSnapshot；Tab N>=2 用上一个 tab 的快照
    if (restoreBtn) {
        const hasSnap = (i === 0) ? !!state.originalSnapshot : !!state.receivedData[state.activeTab];
        restoreBtn.disabled = !hasSnap;
        restoreBtn.title = hasSnap
            ? (i === 0
                ? CP_I18N.t('main.restoreToImport')
                : CP_I18N.t('main.restoreToFmt', { prev: tTabLabel(TAB_ORDER[i - 1]) }))
            : (i === 0
                ? CP_I18N.t('main.noSnapTipImport')
                : CP_I18N.t('main.noSnapTipFmt', { prev: tTabLabel(TAB_ORDER[i - 1]) }));
    }
    // 应用：最后一个 tab 没有「下一个」
    if (applyBtn) {
        const isLast = (i === TAB_ORDER.length - 1);
        applyBtn.disabled = !hasRows || isLast;
        applyBtn.textContent = CP_I18N.t('common.apply');
        applyBtn.title = isLast
        ? CP_I18N.t('main.lastTabNoTarget')
        : CP_I18N.t('main.applyFmt', { next: tTabLabel(TAB_ORDER[i + 1]) });
    }
}

/* 物化当前 Tab 的完整处理结果：所有可见行列（含排序），不受当前页码限制。
 * 卡片配置、筛选条件、样本勾选及排序规则本身都不进入 payload。
 *   可显式指定 destTab（applyTabToNext 已知 nextName，传入可避免 process→analysis
 *   漏剥长度列；不传则等价于按当前 tab 算）。 */
function buildAppliedData(destTab) {
    const tab = state.activeTab;
    const target = destTab || tab;
    // 是否要在物化时剥离长度列 / 应用样本筛选：取决于目标 tab 而不是当前 tab
    const stripLenCols = (target === 'analysis' || target === 'plot');
    const indices = tab === 'import' ? state.rows.map((_, i) => i) : visibleIndices().indices.sort(cmpRows);
    const sortCol = state.sort.col;
    if (tab !== 'import' && sortCol > 0 && sortCol < state.header.length) indices.sort(cmpRows);
    const cols = [0];
    for (let c = 1; c < state.header.length; c++) {
        if (stripLenCols && state.geneLenCols.has(c)) continue;
        if (stripLenCols && state.sampleMask && !state.sampleMask.has(c)) continue;
        cols.push(c);
    }
    if (tab === 'process' || tab === 'analysis') {
        const ordered = cols.slice(1).sort((a, b) => naturalSort(String(state.header[a]), String(state.header[b])));
        cols.splice(1, cols.length - 1, ...ordered);
    }
    return {
        header: cols.map(c => state.header[c]),
        rows: indices.map(i => cols.map(c => state.rows[i][c]))
    };
}

/* 把当前 tab 的纯数据发送到下一个 tab（并自动跳转）。
 * Tab 1 特殊：若编辑器开着且有未保存修改，先把编辑器数据写回主表再发送。 */
function applyTabToNext(name) {
    const idx = TAB_ORDER.indexOf(name);
    if (idx < 0) { toast(CP_I18N.t('main.unknownTabFmt', { name }), 'err'); return; }
    if (idx >= TAB_ORDER.length - 1) { toast(CP_I18N.t('main.lastTab'), 'warn'); return; }
    if (name !== state.activeTab) return;
    if (name === 'import' && state.edit && state.edit.open && state.edit.dirty) commitEditorToState();
    if (!state.rows || !state.rows.length) { toast(CP_I18N.t('main.noRowsToApply'), 'warn'); return; }
    const nextName = TAB_ORDER[idx + 1];
    const payload = buildAppliedData(nextName);
    if (!payload.rows.length || payload.header.length < 2) {
        toast(CP_I18N.t('main.noRowsOrCols'), 'warn');
        return;
    }
    // 导航只恢复本 Tab 工作副本；上游重新应用时仅重置直接接收方。
    resetTab(nextName);
    state.receivedData[nextName] = clonePureData(payload);
    state.tabSnapshots[nextName] = createTabSnapshot(payload);
    if (nextName === 'process') {
        state.tabSnapshots[nextName].isEnsGene = isEnsGeneTable(payload.rows);
        state.tabSnapshots[nextName].local.speciesDetected = detectEnsSpecies(payload.rows.map(row => String(row[0] ?? '')));
        const lenCols = new Set(detectGeneLenCols(payload.header, payload.rows));
        state.tabSnapshots[nextName].local.geneLenKeys = detectLenKeys(payload.header, payload.rows);
        state.tabSnapshots[nextName].geneLenCols = lenCols;
        state.tabSnapshots[nextName].autoLenCols = new Set(lenCols);
    }
    switchTab(nextName);
    toast(CP_I18N.t('main.appliedFmt', {
        from: tTabLabel(name),
        to: tTabLabel(nextName),
        rows: state.rows.length.toLocaleString('en-US'),
        cols: state.header.length
    }), 'ok');
}

/* 还原：Tab 1 = 回到原始 CSV；Tab N>=2 = 回到上一个 tab 应用的快照 */
function restoreTabFromPrev(name) {
    const idx = TAB_ORDER.indexOf(name);
    if (idx < 0) { toast(CP_I18N.t('main.unknownTabFmt', { name }), 'err'); return; }
    let snap, label;
    if (idx === 0) {
        snap = state.originalSnapshot;
        label = CP_I18N.t('main.labelOriginalCsv');
    } else {
        snap = state.receivedData[name];
        label = CP_I18N.t('main.labelSnapFmt', { prev: tTabLabel(TAB_ORDER[idx - 1]) });
    }
    if (!snap) {
        toast(idx === 0
            ? CP_I18N.t('main.noSnapImport')
            : CP_I18N.t('main.noSnapFmt', { prev: TAB_LABELS[TAB_ORDER[idx - 1]] }), 'warn');
        return;
    }
    if (idx === 0) {
        applySnapshot(snap);
        restoreTabUI(name, state.tabUIDefaults[name]);
    } else {
        const payload = clonePureData(snap);
        resetTab(name);
        state.receivedData[name] = clonePureData(payload);
        applySnapshot(createTabSnapshot(payload));
        if (name === 'process') {
            state.isEnsGene = isEnsGeneTable(state.rows);
            state.speciesDetected = detectEnsSpecies(state.nameBase);
            state.geneLenKeys = detectLenKeys(state.header, state.rows);
            syncGeneLenCols();
        }
    }
    refreshAfterRestore(name);
    state.tabSnapshots[name] = cloneTabData();
    refreshBottomActions();
    toast(CP_I18N.t('main.restoredFmt', {
        tab: name,
        from: label,
        rows: state.rows.length.toLocaleString('en-US'),
        cols: state.header.length
    }), 'ok');
}

/* 还原后：触发与首次载入同等的全套刷新 */
function refreshAfterRestore(name) {
    if (name === 'import') {
        updateAutoLenInfo();
        if (typeof updateIdCard === 'function') updateIdCard();
    }
    if (typeof computeDiff === 'function') computeDiff();
    if (typeof renderStats === 'function') renderStats();
    if (typeof renderHeader === 'function') renderHeader();
    if (typeof renderTable === 'function') renderTable();
    if (name === 'process') {
        updateRenameInfo();
        updateAutoLenInfo();
        updateMapCard();
        updateNormCard();
        if (state.appendLenOn && state.appendLenStats && state.appendLenStats.loading) {
            appendGeneLengthColumn();
        }
    }
    if (name === 'analysis') {
        updateGoiInfo();
        rebuildGoiList();
        rebuildSampleList();
    }
    if (name === 'plot') drawHeatmap();
    // 若当前在 Tab 1 且编辑器开着：也把编辑器重新填回新数据
    if (name === 'import' && state.edit && state.edit.open) {
        state.edit.dirty = false;
        openEditModal();
    }
    // 切到目标 tab（如果当前不在）
    if (state.activeTab !== name && typeof switchTab === 'function') switchTab(name);
}

/* 把当前 state 序列化为 CSV 并下载（与现有 downloadNormCsv 同等编码） */
function downloadCurrentTabCsv(name) {
    if (!state.rows || !state.rows.length || !state.header.length) {
        toast(CP_I18N.t('main.noRowsToDownload'), 'warn');
        return;
    }
    const q = v => {
        v = String(v == null ? '' : v);
        return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    const lines = [state.header.map(q).join(',')];
    for (const r of state.rows) lines.push(r.map(q).join(','));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const src = String(state.sourceName || 'countpal');
    const fname = src.split(/[\\/]/).pop() || 'countpal';
    const base = fname.replace(/\.[^.]+$/, '') || fname;
    const tabTag = name && name !== 'import' ? `_${name}` : '';
    a.download = `${base}${tabTag}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 100);
    toast(CP_I18N.t('main.downloadFmt', {
        name: `${base}${tabTag}.csv`,
        rows: state.rows.length.toLocaleString('en-US'),
        cols: state.header.length
    }), 'ok');
}
