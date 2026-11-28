/* MAPKO'26 Photobooth — SK Sahabat II
   Kod biasa (tiada "build step"). Semua teks skrin dalam Bahasa Melayu. */
(function () {
  'use strict';

  var CONFIG = window.MAPKO_CONFIG || {};
  var UPLOAD_URL = (CONFIG.UPLOAD_URL || '').trim();
  var UPLOAD_READY = /^https:\/\/script\.google(usercontent)?\.com\/.+/.test(UPLOAD_URL);

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  var ua = navigator.userAgent || '';
  var IS_IOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var IS_STANDALONE = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

  // Kedudukan slider zum yang bermaksud "penuhkan tetingkap"
  var ZOOM_FILL = 400, ZOOM_MAX_TIMES = 3;

  var state = {
    colour: 'biru',
    orient: 'potret',
    frames: {},          // cache: { 'biru-potret': {img, win} }
    stream: null,
    facing: 'user',
    mirror: true,
    still: null,         // gambar dari Galeri (jika ada)
    busy: false,
    raf: 0,
    result: null         // { blob, name, url }
  };

  // ------------------------------------------------------------------
  //  Warna (tema)
  // ------------------------------------------------------------------
  function setColour(c, save) {
    state.colour = c === 'kuning' ? 'kuning' : 'biru';
    document.documentElement.dataset.theme = state.colour;
    $$('.colour-btn').forEach(function (b) { b.setAttribute('aria-checked', String(b.dataset.colour === state.colour)); });
    $$('[data-thumb]').forEach(function (img) { img.src = frameSrc(state.colour, img.dataset.thumb); });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = state.colour === 'kuning' ? '#f7c21e' : '#0a2463';
    if (save) { try { localStorage.setItem('mapko-warna', state.colour); } catch (e) {} }
  }
  function frameSrc(colour, orient) { return 'frames/' + colour + '-' + orient + '.webp'; }

  // ------------------------------------------------------------------
  //  Bingkai: muat gambar & cari "tetingkap" lut sinar secara automatik
  // ------------------------------------------------------------------
  function loadFrame(colour, orient) {
    var key = colour + '-' + orient;
    if (state.frames[key]) return state.frames[key].promise;
    var entry = state.frames[key] = {};
    entry.promise = new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        entry.img = img;
        entry.win = findWindow(img);
        resolve(entry);
      };
      img.onerror = function () { delete state.frames[key]; reject(new Error('Bingkai gagal dimuat')); };
      img.src = frameSrc(colour, orient);
    });
    return entry.promise;
  }

  // Cari kotak tetingkap: kawasan lut sinar yang bersambung dengan titik tengah bingkai.
  function findWindow(img) {
    var w = img.naturalWidth, h = img.naturalHeight;
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    var a = cx.getImageData(0, 0, w, h).data;
    var seen = new Uint8Array(w * h);
    var start = (h >> 1) * w + (w >> 1);
    // jika tengah tidak lut sinar, cari piksel lut sinar terdekat pada garisan tengah
    if (a[start * 4 + 3] >= 128) {
      for (var d = 1; d < w / 2; d++) {
        if (a[(start + d) * 4 + 3] < 128) { start += d; break; }
        if (a[(start - d) * 4 + 3] < 128) { start -= d; break; }
      }
    }
    var minX = w, minY = h, maxX = 0, maxY = 0;
    var stack = new Int32Array(w * h); var sp = 0;
    stack[sp++] = start; seen[start] = 1;
    while (sp) {
      var p = stack[--sp];
      var x = p % w, y = (p - x) / w;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x > 0 && !seen[p - 1] && a[(p - 1) * 4 + 3] < 128) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < w - 1 && !seen[p + 1] && a[(p + 1) * 4 + 3] < 128) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && !seen[p - w] && a[(p - w) * 4 + 3] < 128) { seen[p - w] = 1; stack[sp++] = p - w; }
      if (y < h - 1 && !seen[p + w] && a[(p + w) * 4 + 3] < 128) { seen[p + w] = 1; stack[sp++] = p + w; }
    }
    if (maxX <= minX) return { x: 0, y: 0, w: w, h: h };
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  // ------------------------------------------------------------------
  //  Lukis foto + bingkai. SATU fungsi untuk pratonton DAN foto akhir,
  //  jadi foto yang disimpan sama seperti pratonton.
  // ------------------------------------------------------------------
  var CAN_FILTER = (function () {
    try { var t = document.createElement('canvas').getContext('2d'); return typeof t.filter === 'string' && (t.filter = 'blur(2px)', t.filter === 'blur(2px)'); }
    catch (e) { return false; }
  })();
  var blurSmall = document.createElement('canvas');

  function zoomScale(t, contain, cover) {
    var lc = Math.log(contain), lv = Math.log(cover), lm = Math.log(cover * ZOOM_MAX_TIMES);
    if (t <= ZOOM_FILL) return Math.exp(lc + (lv - lc) * (t / ZOOM_FILL));
    return Math.exp(lv + (lm - lv) * ((t - ZOOM_FILL) / (1000 - ZOOM_FILL)));
  }

  function compose(ctx, outW, outH, frame, src, sw, sh, zoomT, mirror) {
    var k = outW / frame.img.naturalWidth;
    var R = { x: frame.win.x * k, y: frame.win.y * k, w: frame.win.w * k, h: frame.win.h * k };
    ctx.clearRect(0, 0, outW, outH);
    ctx.fillStyle = '#000';
    ctx.fillRect(R.x, R.y, R.w, R.h);
    if (src && sw && sh) {
      var cover = Math.max(R.w / sw, R.h / sh);
      var contain = Math.min(R.w / sw, R.h / sh);
      var s = zoomScale(zoomT, contain, cover);
      var dw = sw * s, dh = sh * s;
      var dx = R.x + (R.w - dw) / 2, dy = R.y + (R.h - dh) / 2;
      ctx.save();
      ctx.beginPath(); ctx.rect(R.x, R.y, R.w, R.h); ctx.clip();
      if (mirror) { ctx.translate(2 * (R.x + R.w / 2), 0); ctx.scale(-1, 1); }
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      // Ruang kosong di tepi → isi dengan salinan kabur
      if (dw < R.w - 0.5 || dh < R.h - 0.5) {
        var bw = sw * cover * 1.08, bh = sh * cover * 1.08;
        var bx = R.x + (R.w - bw) / 2, by = R.y + (R.h - bh) / 2;
        var blurPx = Math.max(R.w, R.h) * 0.025;
        if (CAN_FILTER) {
          ctx.filter = 'blur(' + blurPx.toFixed(1) + 'px) brightness(0.8)';
          ctx.drawImage(src, bx, by, bw, bh);
          ctx.filter = 'none';
        } else {
          var tw = 40, th = Math.max(1, Math.round(40 * bh / bw));
          blurSmall.width = tw; blurSmall.height = th;
          var bc = blurSmall.getContext('2d');
          bc.imageSmoothingEnabled = true; bc.imageSmoothingQuality = 'high';
          bc.drawImage(src, 0, 0, tw, th);
          ctx.drawImage(blurSmall, bx, by, bw, bh);
          ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(bx, by, bw, bh);
        }
      }
      ctx.drawImage(src, dx, dy, dw, dh);
      ctx.restore();
    }
    ctx.drawImage(frame.img, 0, 0, outW, outH);
  }

  // ------------------------------------------------------------------
  //  Navigasi skrin
  // ------------------------------------------------------------------
  function show(id) {
    $$('.screen').forEach(function (s) { s.classList.toggle('active', s.id === id); });
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------------
  //  Kamera
  // ------------------------------------------------------------------
  var video = document.createElement('video');
  video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.muted = true; video.autoplay = true;
  var preview = $('#preview');
  var pctx = preview.getContext('2d');
  var zoom = $('#zoom');

  function camMsg(text) { var m = $('#cam-msg'); m.textContent = text || ''; m.hidden = !text; }

  function stopCamera() {
    if (state.stream) { state.stream.getTracks().forEach(function (t) { t.stop(); }); state.stream = null; }
    video.srcObject = null;
  }

  function startCamera() {
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      camMsg('Kamera tidak disokong pada pelayar ini. Sila guna butang Galeri untuk memilih foto.');
      return Promise.resolve();
    }
    camMsg('');
    // Minta gambar asli 4:3 kamera. JANGAN paksa bentuk tinggi (telefon akan potong → nampak zum).
    var constraints = {
      audio: false,
      video: {
        facingMode: { ideal: state.facing },
        width: { ideal: 1920 },
        height: { ideal: 1440 }
      }
    };
    return navigator.mediaDevices.getUserMedia(constraints).then(function (stream) {
      if (!$('#screen-camera').classList.contains('active')) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      state.stream = stream;
      var track = stream.getVideoTracks()[0];
      var settings = track && track.getSettings ? track.getSettings() : {};
      var facing = settings.facingMode || state.facing;
      state.mirror = facing !== 'environment';
      video.srcObject = stream;
      var p = video.play(); if (p && p.catch) p.catch(function () {});
      updateSwitchButton();
    }).catch(function (err) {
      console.warn(err);
      var name = err && err.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        camMsg('Akses kamera tidak dibenarkan. Benarkan kamera dalam tetapan pelayar, atau guna butang Galeri.');
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        camMsg('Kamera tidak dijumpai. Sila guna butang Galeri untuk memilih foto.');
      } else {
        camMsg('Kamera tidak dapat dibuka. Cuba tutup aplikasi lain yang guna kamera, atau guna butang Galeri.');
      }
    });
  }

  function updateSwitchButton() {
    var btn = $('#btn-switch');
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (list) {
      var cams = list.filter(function (d) { return d.kind === 'videoinput'; });
      btn.disabled = cams.length < 2;
    }).catch(function () {});
  }

  function sizePreview() {
    var f = currentFrame(); if (!f) return;
    var stage = $('#stage');
    var availW = stage.clientWidth - 20, availH = stage.clientHeight - 4;
    var fw = f.img.naturalWidth, fh = f.img.naturalHeight;
    var s = Math.min(availW / fw, availH / fh);
    var cssW = Math.max(50, Math.floor(fw * s)), cssH = Math.max(50, Math.floor(fh * s));
    preview.style.width = cssW + 'px'; preview.style.height = cssH + 'px';
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var pw = Math.min(fw, Math.round(cssW * dpr));
    preview.width = pw; preview.height = Math.round(pw * fh / fw);
  }

  function currentFrame() { var e = state.frames[state.colour + '-' + state.orient]; return e && e.img ? e : null; }

  function currentSource() {
    if (state.still) return { el: state.still, w: state.still.naturalWidth || state.still.width, h: state.still.naturalHeight || state.still.height, mirror: false };
    if (video.readyState >= 2 && video.videoWidth) return { el: video, w: video.videoWidth, h: video.videoHeight, mirror: state.mirror };
    return null;
  }

  function loop() {
    state.raf = requestAnimationFrame(loop);
    var f = currentFrame(); if (!f || state.freeze) return;
    var src = currentSource();
    compose(pctx, preview.width, preview.height, f, src && src.el, src && src.w, src && src.h, +zoom.value, src && src.mirror);
  }

  function openCamera(orient) {
    state.orient = orient;
    state.still = null; state.freeze = false;
    zoom.value = ZOOM_FILL;
    $('#cam-title').textContent = (state.colour === 'biru' ? 'Biru' : 'Kuning') + ' · ' + (orient === 'potret' ? 'Potret' : 'Landskap');
    setStillMode(false);
    show('screen-camera');
    loadFrame(state.colour, orient).then(function () {
      sizePreview();
      cancelAnimationFrame(state.raf); loop();
    }).catch(function () { camMsg('Bingkai gagal dimuat. Sila semak sambungan internet dan cuba lagi.'); });
    startCamera();
  }

  function leaveCamera() {
    cancelAnimationFrame(state.raf);
    stopCamera();
  }

  function setStillMode(on) {
    $('#btn-back-live').hidden = !on;
    $('#btn-shutter').setAttribute('aria-label', on ? 'Guna foto ini' : 'Ambil gambar');
    $('#btn-shutter').classList.toggle('use-photo', on);
  }

  // Kiraan detik 3-2-1 → kilat → tangkap
  function countdown() {
    return new Promise(function (resolve) {
      var el = $('#countdown'); var n = 3;
      function tick() {
        if (n === 0) { el.innerHTML = ''; el.classList.remove('pop'); resolve(); return; }
        el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
        el.innerHTML = '<span>' + n + '</span>';
        n--; setTimeout(tick, 1000);
      }
      tick();
    });
  }
  function flash() {
    var f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }

  function capture() {
    if (state.busy) return;
    var f = currentFrame();
    if (!f) return;
    var usingStill = !!state.still;
    if (!usingStill && !currentSource()) { toast('Kamera belum sedia. Tunggu sebentar atau guna Galeri.'); return; }
    state.busy = true;
    $('#btn-shutter').disabled = true;
    var wait = usingStill ? Promise.resolve() : countdown();
    wait.then(function () {
      var src = currentSource();
      if (!src) throw new Error('Tiada gambar');
      // Salin bingkai video sekarang (resolusi penuh)
      var snap = document.createElement('canvas'); snap.width = src.w; snap.height = src.h;
      snap.getContext('2d').drawImage(src.el, 0, 0, src.w, src.h);
      state.freeze = true;
      if (!usingStill) flash();
      // Foto akhir: saiz penuh bingkai, fungsi lukis yang SAMA dengan pratonton
      var out = document.createElement('canvas');
      out.width = f.img.naturalWidth; out.height = f.img.naturalHeight;
      compose(out.getContext('2d'), out.width, out.height, f, snap, src.w, src.h, +zoom.value, src.mirror);
      return new Promise(function (res) { out.toBlob(res, 'image/jpeg', 0.92); });
    }).then(function (blob) {
      if (!blob) throw new Error('Gagal menjana foto');
      var name = makeFileName(state.colour, state.orient, new Date());
      showResult(blob, name);
      enqueueUpload(name, blob);
    }).catch(function (e) {
      console.error(e);
      toast('Maaf, foto gagal diambil. Sila cuba lagi.');
      state.freeze = false;
    }).then(function () {
      state.busy = false;
      $('#btn-shutter').disabled = false;
    });
  }

  function pad(n, l) { n = String(n); while (n.length < (l || 2)) n = '0' + n; return n; }
  function makeFileName(colour, orient, d) {
    return 'MAPKO2026_' + colour + '_' + orient + '_' +
      d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' +
      pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.jpg';
  }

  // Galeri
  function pickFromGallery(file) {
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|heic|heif|webp|gif)$/i.test(file.name)) { toast('Sila pilih fail gambar.'); return; }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      state.still = img; state.freeze = false;
      zoom.value = ZOOM_FILL;
      stopCamera(); camMsg('');
      setStillMode(true);
      toast('Laraskan zum, kemudian tekan butang bulat untuk guna foto ini.');
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast('Gambar ini tidak dapat dibuka. Cuba gambar lain (JPG/PNG).'); };
    img.src = url;
  }

  // ------------------------------------------------------------------
  //  Skrin keputusan + simpan
  // ------------------------------------------------------------------
  function canShareFiles() {
    try {
      var f = new File([new Blob(['x'], { type: 'image/jpeg' })], 'x.jpg', { type: 'image/jpeg' });
      return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [f] }));
    } catch (e) { return false; }
  }

  function showResult(blob, name) {
    if (state.result && state.result.url) URL.revokeObjectURL(state.result.url);
    var url = URL.createObjectURL(blob);
    state.result = { blob: blob, name: name, url: url };
    $('#result-img').src = url;
    $('#save-msg').hidden = true;
    var ios = IS_IOS;
    $('#btn-save-label').textContent = ios ? 'Simpan ke Foto' : 'Muat Turun';
    $('#btn-save').querySelector('use').setAttribute('href', ios ? '#i-share' : '#i-download');
    $('#ios-save-tip').hidden = !ios;
    leaveCamera();
    show('screen-result');
    renderStatusFor(name);
  }

  function saveResult() {
    var r = state.result; if (!r) return;
    if (IS_IOS) {
      var file = new File([r.blob], r.name, { type: 'image/jpeg' });
      if (canShareFiles()) {
        navigator.share({ files: [file], title: "MAPKO'26" }).catch(function (e) {
          if (e && e.name === 'AbortError') return;
          iosFallback();
        });
      } else {
        iosFallback();
      }
      return;
    }
    var a = document.createElement('a');
    a.href = r.url; a.download = r.name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    toast('Foto dimuat turun: ' + r.name);
  }
  function iosFallback() {
    var m = $('#save-msg');
    m.innerHTML = 'Tekan <b>lama</b> pada foto di atas, kemudian pilih <b>“Save to Photos”</b> (Simpan ke Foto).';
    m.hidden = false;
  }

  var toastTimer;
  function toast(text) {
    var t = $('#toast'); t.textContent = text; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  // ------------------------------------------------------------------
  //  Muat naik ke Google Drive (dengan baris gilir luar talian)
  // ------------------------------------------------------------------
  var DB_NAME = 'mapko26', STORE = 'uploads';
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no idb')); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE, { keyPath: 'name' }); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbp;
  }
  function idb(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var tx = d.transaction(STORE, mode); var st = tx.objectStore(STORE);
        var r = fn(st);
        tx.oncomplete = function () { resolve(r && r.result); };
        tx.onerror = tx.onabort = function () { reject(tx.error); };
      });
    });
  }
  var memQueue = {}; // cadangan jika IndexedDB tiada
  function qPut(item) { return idb('readwrite', function (s) { return s.put(item); }).catch(function () { memQueue[item.name] = item; }); }
  function qDel(name) { delete memQueue[name]; return idb('readwrite', function (s) { return s.delete(name); }).catch(function () {}); }
  function qAll() {
    return idb('readonly', function (s) { return s.getAll(); }).then(function (list) {
      return (list || []).concat(Object.keys(memQueue).map(function (k) { return memQueue[k]; }));
    }).catch(function () { return Object.keys(memQueue).map(function (k) { return memQueue[k]; }); });
  }

  var uploadStatus = {}; // name -> 'saving' | 'saved' | 'waiting' | 'error'
  var uploading = false, retryTimer = null;

  function enqueueUpload(name, blob) {
    if (!UPLOAD_READY) { uploadStatus[name] = 'noconfig'; renderStatusFor(name); return; }
    uploadStatus[name] = navigator.onLine === false ? 'waiting' : 'saving';
    renderStatusFor(name);
    blob.arrayBuffer().then(function (buf) {
      return qPut({ name: name, type: 'image/jpeg', data: buf, created: Date.now() });
    }).then(processQueue);
  }

  function toBase64(buf) {
    var bytes = new Uint8Array(buf), chunk = 0x8000, s = '';
    for (var i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(s);
  }

  function processQueue() {
    if (!UPLOAD_READY || uploading) return Promise.resolve();
    uploading = true;
    return qAll().then(function (items) {
      items.sort(function (a, b) { return a.created - b.created; });
      var chain = Promise.resolve(), failed = false;
      items.forEach(function (item) {
        chain = chain.then(function () {
          if (failed) { uploadStatus[item.name] = 'waiting'; renderStatusFor(item.name); return; }
          if (navigator.onLine === false) { failed = true; uploadStatus[item.name] = 'waiting'; renderStatusFor(item.name); return; }
          uploadStatus[item.name] = 'saving'; renderStatusFor(item.name);
          return uploadOne(item).then(function () {
            uploadStatus[item.name] = 'saved'; renderStatusFor(item.name);
            return qDel(item.name);
          }, function (err) {
            console.warn('Muat naik gagal', item.name, err);
            failed = true;
            uploadStatus[item.name] = err && err.permanent ? 'error' : 'waiting';
            if (err && err.permanent) return qDel(item.name);
            renderStatusFor(item.name);
          });
        });
      });
      return chain.then(function () {
        if (failed) scheduleRetry();
      });
    }).catch(function (e) { console.warn(e); scheduleRetry(); })
      .then(function () { uploading = false; updateQueueNote(); });
  }

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(processQueue, 20000);
  }

  function uploadOne(item) {
    var body = JSON.stringify({ filename: item.name, mimeType: 'image/jpeg', data: toBase64(item.data) });
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 90000);
    return fetch(UPLOAD_URL, {
      method: 'POST',
      // text/plain = tiada "preflight" CORS (Apps Script tidak menyokongnya)
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: body,
      redirect: 'follow',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      clearTimeout(timer);
      return res.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) {}
        if (res.ok && j && j.ok) return j;
        var err = new Error((j && j.error) || ('HTTP ' + res.status));
        if (j && j.ok === false && j.permanent) err.permanent = true;
        throw err;
      });
    }, function (e) { clearTimeout(timer); throw e; });
  }

  var STATUS_TEXT = {
    saving: '⏳ Menyimpan ke Google Drive…',
    saved: '✅ Disimpan ke Google Drive',
    waiting: '📶 Menunggu internet — foto disimpan dalam peranti dan akan dimuat naik secara automatik.',
    error: '⚠️ Foto ini ditolak oleh Google Drive. Sila muat turun foto anda.',
    noconfig: 'ℹ️ Simpanan Google Drive belum disediakan (lihat README).'
  };
  function renderStatusFor(name) {
    updateQueueNote();
    if (!state.result || state.result.name !== name) return;
    var st = uploadStatus[name] || '';
    var el = $('#upload-status');
    el.className = 'status ' + st;
    el.textContent = STATUS_TEXT[st] || '';
  }
  function updateQueueNote() {
    qAll().then(function (items) {
      var n = items.length, el = $('#home-queue');
      el.hidden = !UPLOAD_READY || n === 0;
      el.textContent = n === 1 ? '📤 1 foto menunggu untuk dimuat naik ke Google Drive.' : '📤 ' + n + ' foto menunggu untuk dimuat naik ke Google Drive.';
    });
  }

  window.addEventListener('online', function () { processQueue(); });
  window.addEventListener('offline', function () {
    Object.keys(uploadStatus).forEach(function (k) { if (uploadStatus[k] === 'saving') { uploadStatus[k] = 'waiting'; renderStatusFor(k); } });
  });

  // ------------------------------------------------------------------
  //  Pasang aplikasi (PWA)
  // ------------------------------------------------------------------
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredPrompt = e;
    $('#btn-install').hidden = false;
  });
  window.addEventListener('appinstalled', function () { $('#btn-install').hidden = true; toast('Aplikasi berjaya dipasang!'); });
  $('#btn-install').addEventListener('click', function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function () { deferredPrompt = null; $('#btn-install').hidden = true; });
  });
  if (IS_IOS && !IS_STANDALONE) $('#ios-install-tip').hidden = false;

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn(e); }); });
  }

  // ------------------------------------------------------------------
  //  Butang & acara
  // ------------------------------------------------------------------
  $$('.colour-btn').forEach(function (b) { b.addEventListener('click', function () { setColour(b.dataset.colour, true); }); });
  $$('.frame-btn').forEach(function (b) { b.addEventListener('click', function () { openCamera(b.dataset.orient); }); });
  $('#btn-cam-back').addEventListener('click', function () { leaveCamera(); show('screen-home'); });
  $('#btn-shutter').addEventListener('click', capture);
  $('#btn-switch').addEventListener('click', function () {
    if (state.still) { state.still = null; setStillMode(false); }
    state.facing = state.facing === 'user' ? 'environment' : 'user';
    startCamera();
  });
  $('#btn-gallery').addEventListener('click', function () { $('#file-input').value = ''; $('#file-input').click(); });
  $('#file-input').addEventListener('change', function (e) { pickFromGallery(e.target.files && e.target.files[0]); });
  $('#btn-back-live').addEventListener('click', function () { state.still = null; setStillMode(false); zoom.value = ZOOM_FILL; startCamera(); });
  $('#btn-zoom-reset').addEventListener('click', function () { zoom.value = ZOOM_FILL; });
  $('#btn-save').addEventListener('click', saveResult);
  $('#btn-retake').addEventListener('click', function () { openCamera(state.orient); });
  $('#btn-res-home').addEventListener('click', function () { show('screen-home'); });

  window.addEventListener('resize', function () { if ($('#screen-camera').classList.contains('active')) sizePreview(); });
  document.addEventListener('visibilitychange', function () {
    var onCam = $('#screen-camera').classList.contains('active');
    if (document.hidden) { if (onCam) stopCamera(); }
    else {
      if (onCam && !state.still && !state.busy) startCamera();
      processQueue();
    }
  });

  // Mula
  var saved = null; try { saved = localStorage.getItem('mapko-warna'); } catch (e) {}
  setColour(saved || 'biru', false);
  // pramuat semua bingkai supaya berfungsi luar talian
  ['biru', 'kuning'].forEach(function (c) { ['potret', 'landskap'].forEach(function (o) { loadFrame(c, o).catch(function () {}); }); });
  processQueue();
  updateQueueNote();

  // untuk ujian automatik
  window.__mapko = { state: state, findWindow: findWindow, makeFileName: makeFileName, processQueue: processQueue, uploadStatus: uploadStatus };
})();
