/**
 * MAPKO'26 — Penerima foto ke Google Drive
 * ----------------------------------------
 * Deploy sebagai Web app:  Execute as: Me   |   Who has access: Anyone
 * Skrip ini hanya menerima fail JPEG dan menyimpannya ke folder di bawah.
 */
var FOLDER_ID = '1Q2GtzddwD1L_2WWZaU2Nwkrh-XUEpWE6';
var MAX_BYTES = 15 * 1024 * 1024; // 15 MB
var NAME_RE = /^MAPKO2026_(biru|kuning)_(potret|landskap)_\d{8}_\d{6}\.jpg$/;

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) return reply_({ ok: false, permanent: true, error: 'Tiada data' });
    var body = JSON.parse(e.postData.contents);
    var name = String(body.filename || '');
    if (!NAME_RE.test(name)) return reply_({ ok: false, permanent: true, error: 'Nama fail tidak sah' });
    if (body.mimeType !== 'image/jpeg') return reply_({ ok: false, permanent: true, error: 'Hanya JPEG diterima' });

    var bytes = Utilities.base64Decode(String(body.data || ''));
    if (bytes.length < 100 || bytes.length > MAX_BYTES) return reply_({ ok: false, permanent: true, error: 'Saiz fail tidak sah' });
    // Tanda tangan JPEG: FF D8 FF (dalam Apps Script, bait ialah nombor bertanda: FF = -1, D8 = -40)
    if (!(bytes[0] === -1 && bytes[1] === -40 && bytes[2] === -1)) {
      return reply_({ ok: false, permanent: true, error: 'Fail bukan JPEG' });
    }

    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      var folder = DriveApp.getFolderById(FOLDER_ID);
      // Elak salinan berganda jika telefon menghantar semula fail yang sama
      var same = folder.getFilesByName(name);
      while (same.hasNext()) {
        var f = same.next();
        if (f.getSize() === bytes.length) return reply_({ ok: true, id: f.getId(), duplicate: true });
      }
      var file = folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
      return reply_({ ok: true, id: file.getId() });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return reply_({ ok: false, error: String(err && err.message || err) });
  }
}

/** Buka pautan /exec dalam pelayar untuk semak skrip aktif. */
function doGet() {
  return reply_({ ok: true, message: "Penerima foto MAPKO'26 aktif" });
}

/** Jalankan SEKALI dalam editor untuk beri kebenaran & semak folder. */
function semakFolder() {
  var folder = DriveApp.getFolderById(FOLDER_ID);
  Logger.log('OK! Foto akan disimpan dalam folder: ' + folder.getName());
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
