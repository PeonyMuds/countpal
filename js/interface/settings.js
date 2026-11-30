/* ============================================================================
 *  countpal-settings.js
 *  ----------------------------------------------------------------------------
 *  运行时注入：
 *    1) "⚙ 设置"按钮 → 插入 header.tabbar 末尾（在 #helpBtn 之后）
 *    2) Popup 菜单（语言切换）→ 首次点击时创建并定位
 *
 *  行为：
 *    - 点击按钮 → 切换 popup 显示
 *    - 点击 popup 外部 / 按 ESC → 关闭
 *    - 点击语言项 → setLang + applyTranslations(整页 DOM) + 重渲 popup + 广播
 *
 *  依赖：countpal-i18n.js（必须先加载，提供 window.CP_I18N）
 *
 *  独立运行：未找到 header.tabbar 时静默 no-op（页面无 tabbar 时不报错）
 * ========================================================================== */
(function () {
    'use strict';

    var I = window.CP_I18N;
    if (!I) {
        console.warn('[countpal-settings] countpal-i18n.js not loaded — skipping.');
        return;
    }

    var BTN_ID  = 'settingsBtn';
    var POPUP_CLASS = 'cp-settings-popup';

    /* ---------- popup HTML ---------- */
    function renderPopupHTML() {
        var cur = I.getLang();
        return (
            '<div class="cp-pop-section">' +
                '<div class="cp-pop-title">' + esc(I.t('settings.menu.lang')) + '</div>' +
                renderItem('zh', 'lang.zh', cur) +
                renderItem('en', 'lang.en', cur) +
            '</div>' +
            '<div class="cp-pop-section cp-pop-preferences">' +
                '<button type="button" class="cp-pop-item" data-preferences-open>' +
                    '<span class="cp-pop-label">Preferences</span>' +
                    '<span class="cp-pop-arrow" aria-hidden="true">›</span>' +
                '</button>' +
            '</div>'
        );
    }

    function renderItem(lang, labelKey, cur) {
        var active = lang === cur;
        return (
            '<button type="button" class="cp-pop-item' + (active ? ' active' : '') +
                '" data-lang="' + lang + '">' +
                '<span class="cp-pop-radio" aria-hidden="true"></span>' +
                '<span class="cp-pop-label">' + esc(I.t(labelKey)) + '</span>' +
            '</button>'
        );
    }

    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
        });
    }

    /* ---------- Preferences / download behavior ---------- */
    var DIRECTORY_DB = 'countpal-preferences';
    var DIRECTORY_STORE = 'preferences';
    var DIRECTORY_KEY = 'workingDirectory';
    var IMAGE_DPI_KEY = 'imageDpi';
    var DEFAULT_IMAGE_DPI = 600;
    var workingDirectory = null;
    var directoryPromise = null;
    var imageDpi = null;
    var imageDpiPromise = null;
    var preferencesOverlay = null;
    var preferencesLastFocus = null;
    var storageRefreshSerial = 0;

    var LICENSE_TEXT = `CountPal and all sub-tools under CountPal are considered one complete, integrated software tool, and all are covered by this license.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

    function openDirectoryDb() {
        return new Promise(function (resolve, reject) {
            if (!window.indexedDB) {
                reject(new Error('IndexedDB is unavailable in this browser.'));
                return;
            }
            var request = indexedDB.open(DIRECTORY_DB, 1);
            request.onupgradeneeded = function () {
                var db = request.result;
                if (!db.objectStoreNames.contains(DIRECTORY_STORE)) db.createObjectStore(DIRECTORY_STORE);
            };
            request.onsuccess = function () { resolve(request.result); };
            request.onerror = function () { reject(request.error || new Error('Could not open preferences storage.')); };
            request.onblocked = function () { reject(new Error('Preferences storage is blocked by another tab.')); };
        });
    }

    function withDirectoryStore(mode, action) {
        return openDirectoryDb().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction(DIRECTORY_STORE, mode);
                var request = action(tx.objectStore(DIRECTORY_STORE));
                var result;
                request.onsuccess = function () { result = request.result; };
                tx.oncomplete = function () { db.close(); resolve(result); };
                tx.onerror = function () { db.close(); reject(tx.error || request.error); };
                tx.onabort = function () { db.close(); reject(tx.error || new Error('Preferences storage transaction was aborted.')); };
            });
        });
    }

    function getWorkingDirectory() {
        if (workingDirectory) return Promise.resolve(workingDirectory);
        if (!directoryPromise) {
            directoryPromise = (async function () {
                try {
                    var handle = await withDirectoryStore('readonly', function (store) { return store.get(DIRECTORY_KEY); });
                    workingDirectory = handle || null;
                    return workingDirectory;
                } catch (err) {
                    console.warn('[countpal] Could not restore the working directory:', err);
                    return null;
                } finally {
                    directoryPromise = null;
                }
            })();
        }
        return directoryPromise;
    }

    function ensureDirectoryPermission(handle) {
        if (!handle) return Promise.resolve(false);
        var options = { mode: 'readwrite' };
        return Promise.resolve()
            .then(function () {
                if (typeof handle.queryPermission !== 'function') return 'granted';
                return handle.queryPermission(options);
            })
            .then(function (permission) {
                if (permission === 'granted') return true;
                if (permission === 'denied' || typeof handle.requestPermission !== 'function') return false;
                return handle.requestPermission(options).then(function (result) { return result === 'granted'; });
            });
    }

    async function chooseWorkingDirectory() {
        if (typeof window.showDirectoryPicker !== 'function') {
            throw new Error('This browser does not support direct folder access. Use a current Chromium-based browser, or continue with browser downloads.');
        }
        var handle = await window.showDirectoryPicker({ id: 'countpal-working-directory', mode: 'readwrite' });
        if (!await ensureDirectoryPermission(handle)) throw new Error('Write permission was not granted for the selected folder.');
        await withDirectoryStore('readwrite', function (store) { return store.put(handle, DIRECTORY_KEY); });
        workingDirectory = handle;
        return handle;
    }

    async function clearWorkingDirectory() {
        await withDirectoryStore('readwrite', function (store) { return store.delete(DIRECTORY_KEY); });
        workingDirectory = null;
    }

    function normalizeImageDpi(value) {
        if (value == null || String(value).trim() === '') return DEFAULT_IMAGE_DPI;
        var parsed = Number(value);
        if (!isFinite(parsed)) return DEFAULT_IMAGE_DPI;
        return Math.min(600, Math.max(72, Math.round(parsed)));
    }

    function getImageDpi() {
        if (imageDpi !== null) return Promise.resolve(imageDpi);
        if (!imageDpiPromise) {
            imageDpiPromise = (async function () {
                try {
                    var saved = await withDirectoryStore('readonly', function (store) { return store.get(IMAGE_DPI_KEY); });
                    imageDpi = normalizeImageDpi(saved);
                    return imageDpi;
                } catch (err) {
                    console.warn('[countpal] Could not restore the image DPI:', err);
                    return DEFAULT_IMAGE_DPI;
                } finally {
                    imageDpiPromise = null;
                }
            })();
        }
        return imageDpiPromise;
    }

    async function setImageDpi(value) {
        var normalized = normalizeImageDpi(value);
        await withDirectoryStore('readwrite', function (store) { return store.put(normalized, IMAGE_DPI_KEY); });
        imageDpi = normalized;
        return normalized;
    }

    function safeFileName(filename) {
        var name = String(filename || 'countpal-export').split(/[\\/]/).pop();
        name = name.replace(/[<>:"|?*\x00-\x1F]/g, '_').trim();
        return name || 'countpal-export';
    }

    function browserDownload(blob, filename) {
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    }

    var downloadNotificationSequence = 0;

    function beginDownloadNotification(filename, size) {
        var host = document.getElementById('cpDownloadNotifications');
        if (!host) {
            host = document.createElement('div');
            host.id = 'cpDownloadNotifications';
            host.className = 'cp-download-notifications';
            host.setAttribute('aria-label', 'File export notifications');
            document.body.appendChild(host);
        }

        var card = document.createElement('section');
        card.id = 'cpDownloadNotification' + (++downloadNotificationSequence);
        card.className = 'cp-download-card is-pending';
        card.setAttribute('role', 'status');
        card.setAttribute('aria-live', 'polite');
        card.setAttribute('aria-atomic', 'true');

        var indicator = document.createElement('span');
        indicator.className = 'cp-download-indicator';
        indicator.setAttribute('aria-hidden', 'true');

        var content = document.createElement('div');
        content.className = 'cp-download-content';
        var title = document.createElement('div');
        title.className = 'cp-download-name';
        title.textContent = filename;
        title.title = filename;
        var detail = document.createElement('div');
        detail.className = 'cp-download-detail';
        var progress = document.createElement('div');
        progress.className = 'cp-download-progress';
        progress.setAttribute('aria-hidden', 'true');
        content.appendChild(title);
        content.appendChild(detail);
        content.appendChild(progress);

        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'cp-download-close';
        close.setAttribute('aria-label', 'Dismiss notification for ' + filename);
        close.title = 'Dismiss';
        close.textContent = '×';

        card.appendChild(indicator);
        card.appendChild(content);
        card.appendChild(close);
        host.insertBefore(card, host.firstChild);

        var timer = 0;
        var dismissDelay = 0;
        var settled = false;
        var dismissed = false;
        var hovered = false;
        var sizeText = formatBytes(size);

        function clearTimer() {
            if (timer) window.clearTimeout(timer);
            timer = 0;
        }

        function dismiss() {
            if (dismissed) return;
            dismissed = true;
            clearTimer();
            card.classList.add('is-leaving');
            window.setTimeout(function () {
                if (card.parentNode) card.parentNode.removeChild(card);
            }, 160);
        }

        function scheduleDismiss(delay) {
            clearTimer();
            dismissDelay = delay;
            if (!dismissed && !hovered && !card.contains(document.activeElement)) {
                timer = window.setTimeout(dismiss, delay);
            }
        }

        function update(message) {
            if (dismissed) return;
            detail.textContent = message + ' · ' + sizeText;
        }

        function settle(kind, message) {
            if (dismissed) return;
            settled = true;
            card.classList.remove('is-pending', 'is-success', 'is-error');
            card.classList.add(kind === 'error' ? 'is-error' : 'is-success');
            card.setAttribute('role', kind === 'error' ? 'alert' : 'status');
            card.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
            indicator.textContent = kind === 'error' ? '!' : '✓';
            update(message);
            scheduleDismiss(kind === 'error' ? 12000 : 8000);
        }

        close.addEventListener('click', dismiss);
        card.addEventListener('mouseenter', function () {
            hovered = true;
            clearTimer();
        });
        card.addEventListener('mouseleave', function () {
            hovered = false;
            if (settled && !dismissed) scheduleDismiss(dismissDelay || 8000);
        });
        card.addEventListener('focusin', clearTimer);
        card.addEventListener('focusout', function (event) {
            if (settled && !hovered && !card.contains(event.relatedTarget)) scheduleDismiss(dismissDelay || 8000);
        });
        update('Preparing export');

        return {
            update: update,
            success: function (message) { settle('success', message); },
            error: function (message) { settle('error', message); }
        };
    }

    async function saveBlob(blob, filename) {
        var outName = safeFileName(filename);
        var notification = beginDownloadNotification(outName, blob && blob.size);
        var usedBrowserFallback = false;
        try {
            var directory = await getWorkingDirectory();
            if (directory) {
                try {
                    notification.update('Checking access to “' + directory.name + '”');
                    if (!await ensureDirectoryPermission(directory)) throw new Error('Working-directory permission was not granted.');
                    notification.update('Saving to “' + directory.name + '”');
                    var fileHandle = await directory.getFileHandle(outName, { create: true });
                    var writable = await fileHandle.createWritable();
                    try {
                        await writable.write(blob);
                        await writable.close();
                    } catch (writeError) {
                        try { await writable.abort(); } catch (_) { /* already closed or unavailable */ }
                        throw writeError;
                    }
                    notification.success('Saved to “' + directory.name + '”');
                    return { location: 'working-directory', directory: directory.name, filename: outName };
                } catch (err) {
                    usedBrowserFallback = true;
                    console.warn('[countpal] Working-directory export failed; using browser download:', err);
                    notification.update('Folder unavailable; switching to browser download');
                }
            } else {
                notification.update('Preparing browser download');
            }
            browserDownload(blob, outName);
            notification.success(usedBrowserFallback
                ? 'Folder write failed; handed to your browser instead'
                : 'Download handed to your browser');
            return { location: 'browser-download', filename: outName };
        } catch (err) {
            notification.error('Export failed: ' + (err && err.message ? err.message : String(err)));
            throw err;
        }
    }

    window.CountPalStorage = {
        saveBlob: saveBlob,
        chooseWorkingDirectory: chooseWorkingDirectory,
        clearWorkingDirectory: clearWorkingDirectory,
        getWorkingDirectory: getWorkingDirectory,
        getImageDpi: getImageDpi,
        setImageDpi: setImageDpi
    };

    function formatBytes(value) {
        var bytes = Number(value);
        if (!isFinite(bytes) || bytes < 0) return 'Unavailable';
        if (bytes === 0) return '0 B';
        var units = ['B', 'KB', 'MB', 'GB', 'TB'];
        var index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
        var amount = bytes / Math.pow(1024, index);
        return amount.toFixed(index === 0 || amount >= 10 ? 0 : 1) + ' ' + units[index];
    }

    function ensurePreferences() {
        if (preferencesOverlay) return preferencesOverlay;
        var overlay = document.createElement('div');
        overlay.className = 'cp-preferences';
        overlay.hidden = true;
        overlay.innerHTML =
            '<section class="cp-preferences-dialog" role="dialog" aria-modal="true" aria-labelledby="cpPreferencesTitle">' +
                '<header class="cp-preferences-titlebar">' +
                    '<div class="cp-preferences-title" id="cpPreferencesTitle">Preferences</div>' +
                    '<button type="button" class="cp-preferences-close" data-preferences-close aria-label="Close preferences">×</button>' +
                '</header>' +
                '<aside class="cp-preferences-nav">' +
                    '<button type="button" class="cp-preferences-nav-item active" data-pref-view="storage" aria-current="page">Storage</button>' +
                    '<button type="button" class="cp-preferences-nav-item" data-pref-view="downloads">Download Behavior</button>' +
                    '<button type="button" class="cp-preferences-nav-item" data-pref-view="license">LICENSE</button>' +
                '</aside>' +
                '<div class="cp-preferences-body">' +
                    '<section class="cp-preferences-panel" data-pref-panel="storage" aria-labelledby="cpStorageTitle">' +
                        '<div class="cp-preferences-heading"><h2 id="cpStorageTitle">Storage</h2><p>Review browser storage usage for this site.</p></div>' +
                        '<section class="cp-pref-card">' +
                            '<h3>Browser storage</h3>' +
                            '<div class="cp-storage-summary"><strong id="cpStorageSummary">Checking…</strong><span id="cpStoragePercent"></span></div>' +
                            '<div class="cp-storage-meter" id="cpStorageMeter" role="progressbar" aria-label="Storage used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="cpStorageMeterFill"></span></div>' +
                            '<dl class="cp-storage-details">' +
                                '<div><dt>Used by this site</dt><dd id="cpStorageUsed">—</dd></div>' +
                                '<div><dt>Browser quota</dt><dd id="cpStorageQuota">—</dd></div>' +
                                '<div><dt>Persistent storage</dt><dd id="cpStoragePersistent">—</dd></div>' +
                            '</dl>' +
                            '<p class="cp-pref-note">Usage is reported by the browser for this site. Files in the working directory are not included.</p>' +
                        '</section>' +
                    '</section>' +
                    '<section class="cp-preferences-panel" data-pref-panel="downloads" aria-labelledby="cpDownloadsTitle" hidden>' +
                        '<div class="cp-preferences-heading"><h2 id="cpDownloadsTitle">Download Behavior</h2><p>Set image resolution and choose where downloads and exports are saved.</p></div>' +
                        '<section class="cp-pref-card">' +
                            '<h3>Image downloads</h3>' +
                            '<div class="cp-pref-setting"><label for="cpImageDpi">PNG resolution (DPI)</label><input class="cp-pref-number" type="number" id="cpImageDpi" min="72" max="600" step="1" value="600"></div>' +
                            '<p class="cp-pref-note">Used for PNG downloads across CountPal. The default is 600 DPI. Very large images may be exported at a lower resolution to fit browser canvas limits.</p>' +
                            '<p class="cp-pref-status" id="cpImageDpiStatus" role="status" aria-live="polite"></p>' +
                        '</section>' +
                        '<section class="cp-pref-card">' +
                            '<h3>Working directory</h3>' +
                            '<div class="cp-working-directory"><span class="cp-working-directory-label">Current destination</span><strong id="cpWorkingDirectory">Browser default (usually Downloads)</strong></div>' +
                            '<p id="cpWorkingDirectoryDescription">No working directory is selected. Downloads and exports use the browser’s download destination.</p>' +
                            '<div class="cp-pref-actions"><button type="button" class="btn btn-primary cp-pref-button" id="cpChooseWorkingDirectory">Choose folder…</button><button type="button" class="btn cp-pref-button" id="cpClearWorkingDirectory" disabled>Clear</button></div>' +
                            '<p class="cp-pref-note" id="cpDirectorySupport"></p>' +
                            '<p class="cp-pref-status" id="cpStorageStatus" role="status" aria-live="polite"></p>' +
                        '</section>' +
                    '</section>' +
                    '<section class="cp-preferences-panel" data-pref-panel="license" aria-labelledby="cpLicenseTitle" hidden>' +
                        '<div class="cp-preferences-heading"><h2 id="cpLicenseTitle">LICENSE</h2><p>CountPal is distributed under the MIT License.</p></div>' +
                        '<div class="cp-license-card"><div class="cp-license-meta"><span class="cp-license-badge">MIT License</span><span class="cp-license-copyright">Copyright © 2026 WEI Shengnan</span></div><pre id="cpLicenseText"></pre></div>' +
                    '</section>' +
                '</div>' +
            '</section>';
        document.body.appendChild(overlay);
        overlay.querySelector('#cpLicenseText').textContent = LICENSE_TEXT;
        preferencesOverlay = overlay;

        overlay.addEventListener('click', async function (event) {
            if (event.target === overlay || event.target.closest('[data-preferences-close]')) {
                closePreferences();
                return;
            }
            var nav = event.target.closest('[data-pref-view]');
            if (nav) {
                switchPreference(nav.getAttribute('data-pref-view'));
                return;
            }
            if (event.target.closest('#cpChooseWorkingDirectory')) {
                setStorageStatus('Opening the folder picker…');
                try {
                    var handle = await chooseWorkingDirectory();
                    await refreshStoragePanel();
                    setStorageStatus('Working directory set to “' + handle.name + '”. Future downloads and exports will be saved there.');
                } catch (err) {
                    if (err && err.name === 'AbortError') setStorageStatus('');
                    else setStorageStatus((err && err.message) || String(err), true);
                }
                return;
            }
            if (event.target.closest('#cpClearWorkingDirectory')) {
                try {
                    await clearWorkingDirectory();
                    await refreshStoragePanel();
                    setStorageStatus('Working directory cleared. Downloads and exports now use the browser’s download destination.');
                } catch (err) {
                    setStorageStatus((err && err.message) || String(err), true);
                }
            }
        });

        overlay.addEventListener('change', async function (event) {
            if (event.target.id !== 'cpImageDpi') return;
            var input = event.target;
            var status = overlay.querySelector('#cpImageDpiStatus');
            status.classList.remove('is-error');
            try {
                var saved = await setImageDpi(input.value);
                input.value = String(saved);
                status.textContent = 'Image resolution saved: ' + saved + ' DPI.';
            } catch (err) {
                input.value = String(await getImageDpi());
                status.textContent = (err && err.message) || String(err);
                status.classList.add('is-error');
            }
        });

        overlay.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                closePreferences();
                return;
            }
            if (event.key !== 'Tab') return;
            var focusable = Array.prototype.filter.call(
                overlay.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'),
                function (element) { return element.offsetParent !== null; }
            );
            if (!focusable.length) return;
            var first = focusable[0];
            var last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        });
        return overlay;
    }

    function switchPreference(name) {
        var overlay = ensurePreferences();
        var selected = /^(storage|downloads|license)$/.test(name) ? name : 'storage';
        overlay.querySelectorAll('[data-pref-view]').forEach(function (button) {
            var active = button.getAttribute('data-pref-view') === selected;
            button.classList.toggle('active', active);
            if (active) button.setAttribute('aria-current', 'page');
            else button.removeAttribute('aria-current');
        });
        overlay.querySelectorAll('[data-pref-panel]').forEach(function (panel) {
            panel.hidden = panel.getAttribute('data-pref-panel') !== selected;
        });
        if (selected !== 'license') refreshStoragePanel();
    }

    function openPreferences() {
        var overlay = ensurePreferences();
        preferencesLastFocus = document.activeElement;
        overlay.hidden = false;
        document.body.classList.add('cp-preferences-open');
        switchPreference('storage');
        var active = overlay.querySelector('[data-pref-view="storage"]');
        if (active) active.focus();
    }

    function closePreferences() {
        if (!preferencesOverlay) return;
        preferencesOverlay.hidden = true;
        document.body.classList.remove('cp-preferences-open');
        storageRefreshSerial++;
        if (preferencesLastFocus && preferencesLastFocus.isConnected) preferencesLastFocus.focus();
        preferencesLastFocus = null;
    }

    function setStorageStatus(message, isError) {
        if (!preferencesOverlay) return;
        var status = preferencesOverlay.querySelector('#cpStorageStatus');
        status.textContent = message || '';
        status.classList.toggle('is-error', !!isError);
    }

    async function refreshStoragePanel() {
        if (!preferencesOverlay) return;
        var overlay = preferencesOverlay;
        var serial = ++storageRefreshSerial;
        var summary = overlay.querySelector('#cpStorageSummary');
        summary.textContent = 'Checking…';
        var settings = await Promise.all([getWorkingDirectory(), getImageDpi()]);
        if (serial !== storageRefreshSerial || overlay.hidden) return;
        var directory = settings[0];

        overlay.querySelector('#cpImageDpi').value = String(settings[1]);
        overlay.querySelector('#cpWorkingDirectory').textContent = directory ? directory.name : 'Browser default (usually Downloads)';
        overlay.querySelector('#cpWorkingDirectoryDescription').textContent = directory
            ? 'Downloads and exports are written directly to the selected working directory. The browser only exposes the folder name, not its full path.'
            : 'No working directory is selected. Downloads and exports use the browser’s download destination.';
        overlay.querySelector('#cpClearWorkingDirectory').disabled = !directory;
        var supported = typeof window.showDirectoryPicker === 'function';
        overlay.querySelector('#cpChooseWorkingDirectory').disabled = !supported;
        overlay.querySelector('#cpDirectorySupport').textContent = supported
            ? 'Folder access is saved for future visits. The browser may ask for write permission again.'
            : 'Direct folder access is unavailable in this browser. Downloads will continue to use the browser’s download destination.';

        try {
            if (!navigator.storage || typeof navigator.storage.estimate !== 'function') {
                throw new Error('Storage estimates are not available in this browser.');
            }
            var estimate = await navigator.storage.estimate();
            var persisted = typeof navigator.storage.persisted === 'function' ? await navigator.storage.persisted() : null;
            if (serial !== storageRefreshSerial || overlay.hidden) return;
            var usage = Number(estimate.usage) || 0;
            var quota = Number(estimate.quota) || 0;
            var percent = quota > 0 ? Math.min(100, usage / quota * 100) : 0;
            summary.textContent = formatBytes(usage) + (quota > 0 ? ' of ' + formatBytes(quota) : '');
            overlay.querySelector('#cpStoragePercent').textContent = quota > 0 ? percent.toFixed(percent > 0 && percent < 1 ? 1 : 0) + '% used' : '';
            overlay.querySelector('#cpStorageUsed').textContent = formatBytes(usage);
            overlay.querySelector('#cpStorageQuota').textContent = quota > 0 ? formatBytes(quota) : 'Unavailable';
            overlay.querySelector('#cpStoragePersistent').textContent = persisted == null ? 'Not reported' : (persisted ? 'Enabled' : 'Not enabled');
            overlay.querySelector('#cpStorageMeterFill').style.width = percent + '%';
            overlay.querySelector('#cpStorageMeter').setAttribute('aria-valuenow', String(Math.round(percent)));
        } catch (err) {
            if (serial !== storageRefreshSerial || overlay.hidden) return;
            summary.textContent = 'Storage usage unavailable';
            overlay.querySelector('#cpStoragePercent').textContent = '';
            overlay.querySelector('#cpStorageUsed').textContent = 'Unavailable';
            overlay.querySelector('#cpStorageQuota').textContent = 'Unavailable';
            overlay.querySelector('#cpStoragePersistent').textContent = 'Unavailable';
            overlay.querySelector('#cpStorageMeterFill').style.width = '0%';
        }
    }

    /* ---------- 入口 ---------- */
    function init() {
        // 工具页用 header.tabbar；hub 页用 [data-settings-host]（没有 tabbar）
        var header = document.querySelector('header.tabbar') || document.querySelector('[data-settings-host]');
        if (!header) return; // 没有 tabbar 的页面（如 help.html）暂不注入
        if (document.getElementById(BTN_ID)) return; // 已注入

        // 1) 按钮
        var btn = document.createElement('a');
        btn.id = BTN_ID;
        btn.className = 'help-icon settings-btn';
        btn.href = 'javascript:void(0)';
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.title = I.t('settings.title');
        btn.setAttribute('aria-label', I.t('settings.title'));
        btn.innerHTML = '<span aria-hidden="true">⚙</span>';

        // 插入到 #helpBtn 之后（DOM 末尾）
        var help = header.querySelector('#helpBtn');
        if (help && help.parentNode) {
            help.parentNode.insertBefore(btn, help.nextSibling);
        } else {
            header.appendChild(btn);
        }

        // 2) popup
        var popup = document.createElement('div');
        popup.className = POPUP_CLASS;
        popup.setAttribute('role', 'menu');
        popup.hidden = true;
        // popup 自身标 i18n-skip——它由我们自己 rerender，不用 i18n 覆盖
        popup.classList.add('i18n-skip');
        document.body.appendChild(popup);

        function rerenderPopup() { popup.innerHTML = renderPopupHTML(); }
        rerenderPopup();

        // 3) 定位 popup（按钮正下方，靠右对齐）
        function positionPopup() {
            var r = btn.getBoundingClientRect();
            var top  = r.bottom + 6;
            var right = window.innerWidth - r.right;
            popup.style.top  = top + 'px';
            popup.style.right = right + 'px';
            popup.style.left = 'auto';
        }

        // 4) 切换显示
        function togglePopup(force) {
            var show = (typeof force === 'boolean') ? force : popup.hidden;
            if (show) {
                rerenderPopup();
                positionPopup();
                popup.hidden = false;
                btn.setAttribute('aria-expanded', 'true');
            } else {
                popup.hidden = true;
                btn.setAttribute('aria-expanded', 'false');
            }
        }

        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            togglePopup();
        });

        // 5) 外部点击关闭
        document.addEventListener('click', function (e) {
            if (popup.hidden) return;
            if (popup.contains(e.target) || btn.contains(e.target)) return;
            togglePopup(false);
        });

        // 6) ESC 关闭
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !popup.hidden) togglePopup(false);
        });

        // 7) popup 内语言切换 / Preferences 入口
        popup.addEventListener('click', function (e) {
            if (e.target.closest('[data-preferences-open]')) {
                togglePopup(false);
                openPreferences();
                return;
            }
            var item = e.target.closest('[data-lang]');
            if (!item) return;
            var lang = item.getAttribute('data-lang');
            I.setLang(lang);
            // setLang 会广播 onChange，下面的 listener 会做 rerender + 整页翻译
        });

        // 8) 语言变化订阅：刷新 popup + 整页 DOM 翻译
        I.onChange(function (lang) {
            rerenderPopup();
            btn.title = I.t('settings.title');
            btn.setAttribute('aria-label', I.t('settings.title'));
            // 整页 text node 翻译（zh 模式 no-op；en 模式替换所有匹配）
            if (typeof I.applyTranslations === 'function') {
                I.applyTranslations();
            }
        });

        // 9) 窗口大小变化时重定位（防止 popup 漂浮）
        window.addEventListener('resize', function () {
            if (!popup.hidden) positionPopup();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
