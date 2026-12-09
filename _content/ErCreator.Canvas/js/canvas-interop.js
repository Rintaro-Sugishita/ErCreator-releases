        // バイト列(base64)をブラウザでファイルとして保存させる（WASMにはOSのファイル書込が無いため）。
        // 要素にファイルのドラッグ&ドロップを受け付けさせ、最初のファイルをテキストとして .NET に渡す。
        window.erRegisterFileDrop = (el, dotNetRef) => {
            if (!el || el._erDrop) return;
            const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
            el.addEventListener('dragover', stop);
            el.addEventListener('drop', async (e) => {
                stop(e);
                const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
                if (!f) return;
                try { const text = await f.text(); dotNetRef.invokeMethodAsync('OnErmlxFileDropped', text); } catch (err) { }
            });
            el._erDrop = true;
        };

        // 保存ダイアログ(ファイル名・保存先をユーザーが選ぶ)。File System Access API 対応時はネイティブ保存、
        // 非対応(Firefox/Safari等)はダウンロードにフォールバック。戻り値: true=保存 / false=キャンセル。
        window.erSaveFileAs = async (suggestedName, text, mime) => {
            try {
                if (window.showSaveFilePicker) {
                    const handle = await window.showSaveFilePicker({
                        suggestedName: suggestedName,
                        types: [{ description: 'ERML', accept: { [mime || 'application/xml']: ['.ermlx'] } }]
                    });
                    const w = await handle.createWritable();
                    await w.write(text);
                    await w.close();
                    return true;
                }
            } catch (e) {
                if (e && e.name === 'AbortError') return false;   // ユーザーがキャンセル
                console.warn('erSaveFileAs picker failed, fallback to download', e);
            }
            try {   // フォールバック: 既定のダウンロード
                const blob = new Blob([text], { type: mime || 'application/octet-stream' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url; a.download = suggestedName;
                document.body.appendChild(a); a.click(); document.body.removeChild(a);
                URL.revokeObjectURL(url);
                return true;
            } catch (e2) { console.warn('erSaveFileAs download failed', e2); return false; }
        };

        window.erDownloadFile = (fileName, base64, contentType) => {
            const bin = atob(base64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const blob = new Blob([bytes], { type: contentType || 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        };

        // SVG の現在の画面変換行列(getScreenCTM)のスケール(px/ユーザー単位)を返す。
        // ドラッグ/パンの画面px→SVGユーザー座標変換に使う（viewBoxとCSSサイズの不一致・ズームを吸収）。
        window.erSvgScale = (el) => {
            const m = el && el.getScreenCTM ? el.getScreenCTM() : null;
            return m ? { a: m.a, d: m.d } : { a: 1, d: 1 };
        };

        // SVG 要素の実描画ピクセルサイズ（viewBox をこの縦横比に合わせるとレターボックスが出ない）。
        window.erClientSize = (el) => {
            if (!el) return { w: 0, h: 0 };
            const r = el.getBoundingClientRect();
            return { w: r.width, h: r.height };
        };

        // ポインタ捕捉(タッチのドラッグが要素外で途切れないようにする)。未定義のままだったため
        // C# 側の呼び出しは例外(=握り潰され no-op)になっていた。キャンバス/グリッドのドラッグは
        // window リスナー(erBeginDrag)でも追従するが、タッチの保険として捕捉も行う。
        window.erSetPointerCapture = (el, id) => {
            try { if (el && el.setPointerCapture) el.setPointerCapture(id); } catch (_) { }
        };

        // 要素の画面上の位置とサイズ。クライアント座標→ユーザー座標の変換原点に使う
        // （同期 JS が無い BlazorWebView でも使えるよう、非同期で取得して .NET 側にキャッシュする）。
        window.erClientRect = (el) => {
            if (!el) return { x: 0, y: 0, w: 0, h: 0 };
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, w: r.width, h: r.height };
        };

        // Keeps a context menu inside the window. The menu is opened at the click point (data-x/data-y);
        // when it would run past the right edge it opens to the left of the point, past the bottom it opens
        // upward, and if it still does not fit it is pushed in from the edge (its own scrollbar takes over
        // when it is taller than the window). Called after every render of the menu, since an expanded
        // section changes its size.
        window.erFitMenu = (el) => {
            if (!el) return;
            const m = 4, vw = window.innerWidth, vh = window.innerHeight;
            const x = parseFloat(el.dataset.x) || 0, y = parseFloat(el.dataset.y) || 0;
            el.style.maxHeight = (vh - 2 * m) + 'px';
            const w = el.offsetWidth, h = el.offsetHeight;
            let left = x, top = y;
            if (left + w > vw - m) left = x - w;
            if (left < m) left = Math.max(m, vw - m - w);
            if (top + h > vh - m) top = y - h;
            if (top < m) top = Math.max(m, Math.min(y, vh - m - h));
            el.style.left = left + 'px';
            el.style.top = top + 'px';
            el.style.visibility = 'visible';
        };

        // 列グリッドの Excel 風表貼り付け。フォーカス中セルが data-row/data-col を持つとき、
        // paste の clipboardData(同期・権限不要) を読んで C# の OnGridPasteJs へ渡す。
        window.erRegisterGridPaste = (dotNetRef) => {
            const handler = (e) => {
                const el = document.activeElement;
                if (!el || !el.dataset) return;
                const text = (e.clipboardData || window.clipboardData).getData('text');
                if (text == null) return;
                // 隠しキャッチャ(非テキストセル用)にフォーカスがある場合は選択アンカー起点で貼り付け。
                if (el.dataset.catcher !== undefined) {
                    e.preventDefault();
                    dotNetRef.invokeMethodAsync('OnGridPasteAnchorJs', text);
                    return;
                }
                if (el.dataset.row === undefined || el.dataset.col === undefined) return;
                e.preventDefault();
                dotNetRef.invokeMethodAsync('OnGridPasteJs', el.dataset.grid || 'col', text, parseInt(el.dataset.row), parseInt(el.dataset.col));
            };
            document.addEventListener('paste', handler);
            window._erGridPaste = handler;
        };
        // 非テキストセル(checkbox/select)を選んだとき、隠しテキスト入力へフォーカスを移し、
        // 同期の 'paste' イベント(clipboardData・権限不要)が発火するようにする。
        window.erFocusCatcher = () => { try { const c = document.querySelector('.er-paste-catcher'); if (c) c.focus(); } catch (_) { } };

        // グリッドのセル範囲コピー。グリッドセルにフォーカスがあり、そのセル内でテキスト選択が無いとき、
        // Ctrl/Cmd+C の既定コピー(空)を止めて C# の範囲コピーを呼ぶ（既定コピーによる上書きレースを回避）。
        window.erRegisterGridCopy = (dotNetRef) => {
            const inGrid = () => { const el = document.activeElement; return el && ((el.dataset && el.dataset.catcher !== undefined) || (el.closest && el.closest('.er-grid-wrap, table.er-grid'))); };
            // セル内テキスト選択の有無。checkbox/select 等は selectionStart 参照で例外を投げるので try/catch。
            const noInCellText = () => {
                const el = document.activeElement;
                try { return !(el.selectionStart != null && el.selectionEnd != null && el.selectionStart !== el.selectionEnd); }
                catch (_) { return true; }
            };
            const keyHandler = (e) => {
                if ((e.key === 'c' || e.key === 'C') && (e.ctrlKey || e.metaKey) && inGrid() && noInCellText()) {
                    e.preventDefault();
                    // チェックボックス等を含む範囲をドラッグするとセル跨ぎの DOM 選択(HTML)ができ、
                    // 既定コピーが text/html を書いて Excel に枠の図形が入る。DOM 選択を消して防ぐ。
                    try { window.getSelection()?.removeAllRanges(); } catch (_) { }
                    dotNetRef.invokeMethodAsync('OnGridCopyJs');
                }
            };
            // 既定の copy イベント自体も止める(text/plain は C# 側の writeText が担当)。keydown の取りこぼし対策。
            const copyHandler = (e) => { if (inGrid() && noInCellText()) e.preventDefault(); };
            document.addEventListener('keydown', keyHandler);
            document.addEventListener('copy', copyHandler);
            window._erGridCopy = keyHandler;
        };

        // localStorage（列幅など UI 設定の保存）。
        window.erLocalGet = (key) => { try { return localStorage.getItem(key) || ""; } catch (e) { return ""; } };
        window.erLocalSet = (key, val) => { try { localStorage.setItem(key, val); } catch (e) { } };

        // OS クリップボード読み書き（コピー/貼り付けのセッション跨ぎ用。localhost は secure context）。
        window.erClipWrite = async (text) => {
            try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
        };
        window.erClipRead = async () => {
            try { return await navigator.clipboard.readText(); } catch (e) { return ""; }
        };

        // ホイールを passive:false で登録し、ページスクロールを抑えてズームに使う
        // （Blazor の @onwheel:preventDefault は passive 扱いで警告になるため JS 側で登録）。
        window.erRegisterWheel = (el, dotNetRef) => {
            if (!el) return;
            const handler = (e) => {
                e.preventDefault();
                dotNetRef.invokeMethodAsync('OnWheelJs', e.deltaY, e.deltaX, e.shiftKey, e.ctrlKey, e.clientX, e.clientY);
            };
            el.addEventListener('wheel', handler, { passive: false });
            el._erWheel = handler;
            window.__erWheelRef = dotNetRef;   // ホストからの横ホイール中継(erInjectHWheel)用
        };
        window.erUnregisterWheel = (el) => {
            if (el && el._erWheel) { el.removeEventListener('wheel', el._erWheel); el._erWheel = null; }
            window.__erWheelRef = null;
        };

        // Ctrl+A (Cmd+A) anywhere in the page. The canvas handles it itself only while it has the focus;
        // after a toolbar button, a menu or a dialog the focus is on the page body, and the browser selected
        // all the page's text instead. Here: typing fields keep their own select-all; with a dialog open
        // nothing happens; otherwise the canvas selects all its objects (dotNetRef null = editor window:
        // only the text selection is stopped) and takes the focus so Delete / Ctrl+C act on them next.
        window.erRegisterSelectAll = (dotNetRef) => {
            if (window.__erSelAll) document.removeEventListener('keydown', window.__erSelAll, true);
            const editable = (el) => {
                if (!el) return false;
                if (el.isContentEditable) return true;
                const tag = el.tagName;
                if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
                if (tag !== 'INPUT') return false;
                const t = (el.type || 'text').toLowerCase();
                return !['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image'].includes(t);
            };
            window.__erSelAll = (e) => {
                if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || (e.key !== 'a' && e.key !== 'A')) return;
                const t = document.activeElement;
                if (editable(t)) return;                                   // select the field's text
                const surface = document.querySelector('.er-surface');
                if (surface && t && surface.contains(t)) return;          // the canvas's own key handler does it
                e.preventDefault();
                if (!dotNetRef || document.querySelector('.modal-back')) return;
                try { dotNetRef.invokeMethodAsync('OnSelectAllJs'); } catch (_) { }
                try { if (surface) surface.focus({ preventScroll: true }); } catch (_) { }
            };
            document.addEventListener('keydown', window.__erSelAll, true);
        };
        window.erUnregisterSelectAll = () => {
            if (window.__erSelAll) { document.removeEventListener('keydown', window.__erSelAll, true); window.__erSelAll = null; }
        };

        // ウィンドウリサイズを .NET へ通知（キャンバス高さ・下部ドックをビューポート高さに追従させる）。
        window.erRegisterResize = (dotNetRef) => {
            if (window.__erResize) window.removeEventListener('resize', window.__erResize);
            window.__erResize = () => { try { dotNetRef.invokeMethodAsync('OnViewportResize'); } catch (e) { } };
            window.addEventListener('resize', window.__erResize);
        };
        window.erUnregisterResize = () => {
            if (window.__erResize) { window.removeEventListener('resize', window.__erResize); window.__erResize = null; }
        };

        // キャンバスSVGの指定領域(x,y,w,h=ユーザー座標)を PNG 化してクリップボードへコピー。scale=解像度倍率。
        // SVGはベクタなので viewBox を差し替えるだけで全内容が入る。成否を bool で返す。
        // ページ内容の外接矩形から独立した SVG(罫線除外・白背景)を組み立てて文字列で返す。
        window.erBuildStandaloneSvg = (svgEl, x, y, w, h) => {
            const clone = svgEl.cloneNode(true);
            clone.querySelectorAll('[data-ergrid]').forEach(n => n.remove());   // 罫線(メッシュ)は除外(desktop 準拠)
            clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            clone.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
            clone.setAttribute('width', Math.round(w));
            clone.setAttribute('height', Math.round(h));
            clone.setAttribute('font-family', 'sans-serif');   // 独立SVGの既定フォントを明示
            clone.style.background = '#ffffff';
            return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
        };
        // 領域を PNG Blob に描画する(白背景・scale 倍)。コピー/保存/PDF で共有。
        window.erRasterizeSvg = async (svgEl, x, y, w, h, scale) => {
            const xml = window.erBuildStandaloneSvg(svgEl, x, y, w, h);
            const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
            const img = new Image();
            await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(w * scale));
            canvas.height = Math.max(1, Math.round(h * scale));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            return await new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('toBlob null')), 'image/png'));
        };
        const erTriggerDownload = (blob, filename) => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = filename;
            document.body.appendChild(a); a.click();
            setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        };

        window.erCopyCanvasPng = (svgEl, x, y, w, h, scale) => {
            if (!svgEl || w <= 0 || h <= 0 || !navigator.clipboard || !window.ClipboardItem) return false;
            // ClipboardItem に Promise<Blob> を渡し、write を即時呼び出し(ユーザー操作の activation を保持)。
            try {
                const item = new ClipboardItem({ 'image/png': window.erRasterizeSvg(svgEl, x, y, w, h, scale) });
                return navigator.clipboard.write([item]).then(() => true).catch(e => { console.warn('erCopyCanvasPng write', e); return false; });
            } catch (e) { console.warn('erCopyCanvasPng', e); return false; }
        };
        // PNG をファイル保存する。
        window.erSaveCanvasPng = async (svgEl, x, y, w, h, scale, filename) => {
            if (!svgEl || w <= 0 || h <= 0) return false;
            try { const blob = await window.erRasterizeSvg(svgEl, x, y, w, h, scale); erTriggerDownload(blob, filename || 'er-diagram.png'); return true; }
            catch (e) { console.warn('erSaveCanvasPng', e); return false; }
        };
        // SVG(ベクター)をファイル保存する。
        window.erSaveCanvasSvg = (svgEl, x, y, w, h, filename) => {
            if (!svgEl || w <= 0 || h <= 0) return false;
            try {
                const xml = window.erBuildStandaloneSvg(svgEl, x, y, w, h);
                erTriggerDownload(new Blob([xml], { type: 'image/svg+xml' }), filename || 'er-diagram.svg');
                return true;
            } catch (e) { console.warn('erSaveCanvasSvg', e); return false; }
        };
        // PDF をファイル保存する。jsPDF は初回のみ CDN から遅延ロード(オンライン時)。PNG を1ページに敷く。
        const erEnsureJsPdf = async () => {
            if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
            await new Promise((res, rej) => {
                const s = document.createElement('script');
                s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
                s.onload = res; s.onerror = rej; document.head.appendChild(s);
            });
            return window.jspdf.jsPDF;
        };
        window.erSaveCanvasPdf = async (svgEl, x, y, w, h, scale, filename) => {
            if (!svgEl || w <= 0 || h <= 0) return false;
            try {
                const jsPDF = await erEnsureJsPdf();
                const blob = await window.erRasterizeSvg(svgEl, x, y, w, h, scale);
                const dataUrl = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
                const iw = Math.round(w * scale), ih = Math.round(h * scale);
                const pdf = new jsPDF({ orientation: iw >= ih ? 'l' : 'p', unit: 'px', format: [iw, ih] });
                pdf.addImage(dataUrl, 'PNG', 0, 0, iw, ih);
                pdf.save(filename || 'er-diagram.pdf');
                return true;
            } catch (e) { console.warn('erSaveCanvasPdf', e); return false; }
        };

        // 文字列の描画幅を計測（desktop の StringMeasure/FormattedText 相当）。エンティティ箱を内容にフィットさせる計算に使う。
        // font は CSS の font 指定（例 "10.5px monospace"）。同期呼び出し可。
        window.erMeasureText = (() => {
            const ctx = document.createElement('canvas').getContext('2d');
            return (font, text) => { ctx.font = font; return ctx.measureText(text || '').width; };
        })();

        // Batch text measurement: fonts[i]/texts[i] -> widths[i]. Used by desktop (BlazorWebView), whose JS interop
        // is async-only, so that thousands of strings are measured in a single round trip instead of per call.
        window.erMeasureTextBatch = (() => {
            const ctx = document.createElement('canvas').getContext('2d');
            return (fonts, texts) => {
                const n = Math.min(fonts.length, texts.length);
                const out = new Array(n);
                let cur = null;
                for (let i = 0; i < n; i++) {
                    if (fonts[i] !== cur) { cur = fonts[i]; ctx.font = cur; }   // avoid re-parsing the same font
                    out[i] = ctx.measureText(texts[i] || '').width;
                }
                return out;
            };
        })();

        // UI 言語の永続化(web/WebView2 共通の localStorage)。未設定時はブラウザ言語から ja/en を推定。
        window.erGetLang = () => {
            try {
                const v = localStorage.getItem('erLang');
                if (v === 'ja' || v === 'en') return v;
            } catch (e) { }
            return (navigator.language || '').toLowerCase().startsWith('en') ? 'en' : 'ja';
        };
        window.erSetLang = (lang) => {
            try { localStorage.setItem('erLang', lang === 'en' ? 'en' : 'ja'); } catch (e) { }
        };
        // 初回言語選択用: 保存済み値のみ(未設定は null)。/ ブラウザ言語からの推定。/ 保存。
        window.erLangStored = () => {
            try { const v = localStorage.getItem('erLang'); return (v === 'ja' || v === 'en') ? v : null; } catch (e) { return null; }
        };
        window.erLangDetect = () => (navigator.language || '').toLowerCase().startsWith('en') ? 'en' : 'ja';
        window.erLangSave = (lang) => {
            try { localStorage.setItem('erLang', lang === 'en' ? 'en' : 'ja'); } catch (e) { }
        };

        // テーマ(light/dark)。html 要素の data-theme を切り替え、CSS の [data-theme="dark"] で配色する。
        // 保存が無ければ OS の prefers-color-scheme に従う。localStorage 名前空間は erTheme。
        window.erThemeApply = (t) => {
            const dark = t === 'dark';
            try {
                const d = document.documentElement;
                d.setAttribute('data-theme', dark ? 'dark' : 'light');
                // index.html の起動スクリプトが「白い一瞬」対策でインラインの background/colorScheme を
                // 置いている。インラインは CSS より強いので、ここで必ず上書きしないと
                // ダーク→ライトに戻したとき地色とスクロールバーがダークのまま残る。
                d.style.background = dark ? '#1c1f24' : '#ffffff';
                d.style.colorScheme = dark ? 'dark' : 'light';
            } catch (e) { }
            return dark ? 'dark' : 'light';
        };
        window.erThemeInit = () => {
            let t = null;
            try { t = localStorage.getItem('erTheme'); } catch (e) { }
            if (t !== 'dark' && t !== 'light') {
                try { t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e) { t = 'light'; }
            }
            return window.erThemeApply(t);
        };
        window.erThemeSet = (t) => {
            const applied = window.erThemeApply(t);
            try { localStorage.setItem('erTheme', applied); } catch (e) { }
            return applied;
        };

        // 自動保存(Web版): IndexedDB に現在の ermlx を1スロット保存し、リロード後に復元する。
        // オリジン共有(github.io の複数プロジェクトページ)対策で DB 名を名前空間化。失敗しても落ちない。
        window.erAutoDb = () => new Promise((resolve, reject) => {
            try {
                const req = indexedDB.open('ercreator', 1);
                req.onupgradeneeded = () => { try { req.result.createObjectStore('kv'); } catch (_) { } };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            } catch (e) { reject(e); }
        });
        window.erAutoSaveWrite = async (text) => {
            try {
                const db = await window.erAutoDb();
                await new Promise((res, rej) => {
                    const tx = db.transaction('kv', 'readwrite');
                    tx.objectStore('kv').put(text, 'autosave');
                    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
                });
                return true;
            } catch (e) { return false; }
        };
        window.erAutoSaveLoad = async () => {
            try {
                const db = await window.erAutoDb();
                return await new Promise((res, rej) => {
                    const tx = db.transaction('kv', 'readonly');
                    const r = tx.objectStore('kv').get('autosave');
                    r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error);
                });
            } catch (e) { return null; }
        };
        window.erAutoSaveClear = async () => {
            try {
                const db = await window.erAutoDb();
                await new Promise((res, rej) => {
                    const tx = db.transaction('kv', 'readwrite');
                    tx.objectStore('kv').delete('autosave');
                    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
                });
                return true;
            } catch (e) { return false; }
        };
        // タブが隠れる直前(visibilitychange:hidden)に最新を保存するため .NET のフラッシュを呼ぶ。
        window.erRegisterAutoFlush = (dotNetRef) => {
            if (!dotNetRef) return;
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') { try { dotNetRef.invokeMethodAsync('OnAutoFlush'); } catch (_) { } }
            });
        };

        // スプリッターのドラッグを window レベルの pointermove/up で追従する。
        // 要素の setPointerCapture に頼るとカーソルがスプリッターから出た瞬間に途切れる環境
        // (WebView2 で顕著)があるため、pointerdown を起点に window で拾って .NET へ返す。
        // 追従は「1件ずつ・最新位置だけ」送る(背圧制御)。.NET 側の 1 回の処理が 1 フレームより
        // 重い場合(全選択で数百エンティティを動かす等)、pointermove をそのまま全部投げると
        // 呼び出しが詰まり、指より何十フレームも遅れて進む=「ちょっとしか動かない」状態になる。
        // 処理中に届いた移動は最新の 1 点に畳み込み、前の呼び出しが終わってから送る。
        // ネイティブ(HTML5)のドラッグ&ドロップを止める。これが始まるとブラウザが pointercancel を投げ、
        // こちらのドラッグが途中で死ぬ(「ちょっとしか動かせない」＋カーソルがドラッグ禁止の見た目になる)。
        // desktop(WebView2)は OLE ドラッグへ回るため特に出やすい。キャンバス上だけを止める
        // (グリッドの行並べ替えは HTML5 ドラッグを使っているので触らない)。
        document.addEventListener('dragstart', (e) => {
            try { if (e.target && e.target.closest && e.target.closest('.er-surface')) e.preventDefault(); } catch (_) { }
        }, true);

        window.erBeginDrag = (dotNetRef, kind) => {
            if (!dotNetRef) return;
            let pending = null, busy = false, ended = false;
            // ドラッグ中は(どこであれ)ネイティブドラッグを禁止。再描画が重くて応答が遅れた隙に
            // ブラウザがドラッグを開始してしまうのを防ぐ。
            const noDrag = (e) => e.preventDefault();
            window.addEventListener('dragstart', noDrag, true);
            const pump = async () => {
                if (busy || pending === null) return;
                busy = true;
                const p = pending; pending = null;
                try { await dotNetRef.invokeMethodAsync('OnDragMoveJs', kind, p.x, p.y); } catch (_) { }
                busy = false;
                if (pending !== null) pump(); else if (ended) finish();
            };
            // Listeners are attached one round-trip after pointerdown. If the button was already
            // released by then, the pointerup was missed: a move with no button held ends the drag
            // instead of letting the dragged object stick to the cursor.
            const move = (e) => {
                if (e.buttons === 0 && e.pointerType !== 'touch') { end(); return; }
                pending = { x: e.clientX, y: e.clientY }; pump();
            };
            const finish = () => {
                if (busy || pending !== null) return;   // 最後の移動を落とさない
                try { dotNetRef.invokeMethodAsync('OnDragEndJs', kind); } catch (_) { }
            };
            const end = () => {
                window.removeEventListener('pointermove', move, true);
                window.removeEventListener('pointerup', end, true);
                window.removeEventListener('pointercancel', end, true);
                window.removeEventListener('dragstart', noDrag, true);
                ended = true;
                finish();
            };
            window.addEventListener('pointermove', move, true);
            window.addEventListener('pointerup', end, true);
            window.addEventListener('pointercancel', end, true);
        };

        // 横ホイール(チルトホイール/タッチパッドの横スワイプ)の中継口。
        // WPF ホスト(desktop)は WM_MOUSEHWHEEL を WebView2 へ渡さないため、ホスト側で拾って
        // ExecuteScriptAsync からここを呼び、ブラウザの wheel と同じ経路(OnWheelJs)へ流す。
        window.erInjectHWheel = (deltaX) => {
            const ref = window.__erWheelRef;
            if (!ref) return false;
            try { ref.invokeMethodAsync('OnWheelJs', 0, deltaX, false, false, 0, 0); return true; } catch (_) { return false; }
        };

        // ------------------------------------------------------------------
        // 自前ツールチップ。
        // ブラウザ標準の title ツールチップは OS/ブラウザのテーマで描かれ、ページ側の
        // color-scheme を見ない。そのためダークモードでも白い吹き出しが出てしまう
        // (desktop の WebView2 も同じ)。ここで title を横取りして .er-tip を出す。
        //
        // title は読み上げ名にもなるので属性ごと消さずに退避し、離れたら必ず戻す。
        // SVG の図形(エンティティ/リレーション線)は <title> 子要素だと標準ツールチップを
        // 止められないので、Razor 側で data-tip 属性にしてある。
        // ------------------------------------------------------------------
        (function () {
            if (window.__erTips) return;
            window.__erTips = true;

            const DELAY = 450;       // 標準ツールチップと同じくらいの待ち
            const GAP = 14;          // カーソルとの間隔
            let tip = null;          // 吹き出し(初回に作る)
            let host = null;         // いま出ている対象
            let stash = null;        // 退避した title
            let timer = 0;

            const tipText = (el) => {
                const d = el.getAttribute('data-tip');
                if (d) return d;
                const t = el.getAttribute('title');
                return t ? t : '';
            };
            // カーソル直下から親へ、最初に見つかった説明を持つ要素。
            const findHost = (el) => {
                for (let n = el; n && n.getAttribute; n = n.parentElement) {
                    if (tipText(n)) return n;
                }
                return null;
            };

            const place = (x, y) => {
                if (!tip) return;
                const w = tip.offsetWidth, h = tip.offsetHeight;
                const vw = window.innerWidth, vh = window.innerHeight;
                let left = x + GAP, top = y + GAP;
                if (left + w > vw - 4) left = Math.max(4, x - GAP - w);   // 右端で左に出す
                if (top + h > vh - 4) top = Math.max(4, y - GAP - h);     // 下端で上に出す
                tip.style.left = left + 'px';
                tip.style.top = top + 'px';
            };

            const hide = () => {
                clearTimeout(timer); timer = 0;
                if (host && stash !== null) {
                    // Blazor が hover 中に描き直して別の title を入れていたら、そちらを残す。
                    if (!host.hasAttribute('title')) host.setAttribute('title', stash);
                }
                host = null; stash = null;
                if (tip) { tip.classList.remove('on'); tip.style.left = '-9999px'; }
            };

            const show = (el, x, y) => {
                const text = tipText(el);
                if (!text) { hide(); return; }
                if (!tip) {
                    tip = document.createElement('div');
                    tip.className = 'er-tip';
                    tip.setAttribute('role', 'tooltip');
                    document.body.appendChild(tip);
                }
                // 標準ツールチップが二重に出ないよう、表示中だけ title を外す。
                if (el.hasAttribute('title')) { stash = el.getAttribute('title'); el.removeAttribute('title'); }
                host = el;
                tip.textContent = text;
                place(x, y);
                tip.classList.add('on');
            };

            document.addEventListener('pointermove', (e) => {
                if (e.pointerType === 'touch') return;          // タッチはそもそも hover が無い
                if (e.buttons !== 0) { hide(); return; }        // ドラッグ中は出さない(標準ツールチップと同じ)
                const el = e.target && e.target.getAttribute ? findHost(e.target) : null;
                if (el === host && host) { place(e.clientX, e.clientY); return; }
                hide();
                if (!el) return;
                const x = e.clientX, y = e.clientY;
                timer = setTimeout(() => show(el, x, y), DELAY);
            }, true);

            // 操作が始まったら消す(ドラッグ中に貼り付いたままにしない)。
            ['pointerdown', 'wheel', 'keydown', 'blur'].forEach(n =>
                window.addEventListener(n, hide, true));
            document.addEventListener('scroll', hide, true);
        })();
