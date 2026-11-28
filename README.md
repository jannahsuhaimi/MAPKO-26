# MAPKO'26 Photobooth

Photobooth app for **Majlis Apresiasi Kokurikulum 2026 (MAPKO'26)**, SK Sahabat II, Lahad Datu.

Guests open a link, choose a colour (**Biru / Kuning**) and a frame (**Potret / Landskap**), then take a photo.
Every photo is also sent to your Google Drive folder automatically.

![Preview of the 4 frames](docs/screenshots/pratonton-bingkai.jpg)

---

## What you need to do (only once)

There are 4 parts. Do them in this order. Each takes about 5 minutes.

### Part 1 – Make the Google Drive "receiver" (Google Apps Script)

This is a small program that lives in **your** Google account. It receives each photo and puts it in your folder.

1. On a computer, open <https://script.google.com> and sign in with the **same Google account that owns the Drive folder**.
2. Click **New project** (top left).
3. You will see some text like `function myFunction() { }`. **Delete all of it.**
4. Open the file [`apps-script/Code.gs`](apps-script/Code.gs) in this project, copy **everything** in it, and paste it into the empty editor.
5. Click the 💾 **Save** icon. If it asks for a name, type `MAPKO26 Uploader`.
6. **Give permission (one time):**
   - At the top, find the drop-down that shows a function name. Choose **`semakFolder`**.
   - Click **▶ Run**.
   - A window says *"Authorization required"*. Click **Review permissions**, choose your account.
   - If you see *"Google hasn't verified this app"*, click **Advanced**, then **Go to MAPKO26 Uploader (unsafe)**. This is safe because it is your own script.
   - Click **Allow**.
   - At the bottom, the log should say `OK! Foto akan disimpan dalam folder: ...`.
7. **Publish it as a web app:**
   - Click the blue **Deploy** button (top right), then **New deployment**.
   - Click the ⚙️ gear next to "Select type" and choose **Web app**.
   - **Description:** `MAPKO26`
   - **Execute as:** **Me** (your email)
   - **Who has access:** **Anyone**
   - Click **Deploy**. If it asks for permission again, allow it.
8. Google shows a **Web app URL** that ends with **`/exec`**. Click **Copy** and keep it somewhere (for example, in Notepad).

> To check it works: paste that `/exec` link into a browser. You should see
> `{"ok":true,"message":"Penerima foto MAPKO'26 aktif"}`.

**The receiver only accepts JPEG photos with the correct MAPKO2026 file names**, and saves them only into the folder
`1Q2GtzddwD1L_2WWZaU2Nwkrh-XUEpWE6`.

### Part 2 – Put the `/exec` link into the app

1. Open the file **`config.js`**. On GitHub, click the file, then click the ✏️ pencil icon (**Edit this file**).
2. Find this line:
   ```
   UPLOAD_URL: ''
   ```
3. Paste your link **between the two `'` marks**, like this:
   ```
   UPLOAD_URL: 'https://script.google.com/macros/s/AKfycb...long-code.../exec'
   ```
4. Click **Commit changes…** and then **Commit changes** again.

### Part 3 – Put the app online for free (GitHub Pages)

1. Open your repository on GitHub: `https://github.com/jannahsuhaimi/MAPKO-26`.
   (If the files are not there yet, see **"Uploading the files to GitHub"** below.)
2. Click **Settings** (top menu), then **Pages** (left menu).
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Under **Branch**, choose **`main`** and **`/ (root)`**, then click **Save**.
5. Wait 1–2 minutes and refresh the page. At the top, GitHub shows
   **"Your site is live at https://jannahsuhaimi.github.io/…/"**. **That is the link you give to guests.**
   You can turn it into a QR code with any free QR website and print it.

### Part 4 – Test it yourself

1. Open the link on your phone.
2. Allow the camera when asked.
3. Take a photo. Under the photo you should see **"✅ Disimpan ke Google Drive"**.
4. Check your Google Drive folder. The photo should be there, with a name like
   `MAPKO2026_biru_potret_20261128_101530.jpg`.

---

## Installing the app on phones (for guests)

After the first visit, the app also works **without internet**.

| Device | What to do |
|---|---|
| **Android (Chrome)** | Tap the **"Pasang Aplikasi"** button on the home screen of the app. Or open the ⋮ menu and tap **Install app / Add to Home screen**. |
| **iPhone / iPad (Safari)** | Tap the **Share** button (square with an arrow ⬆) at the bottom, scroll down, and tap **Add to Home Screen**. The app shows this tip on iPhone too. |
| **Windows (Chrome / Edge)** | Click **"Pasang Aplikasi"**, or the small install icon at the right end of the address bar. |

## How guests use it

1. **Pilih warna:** Biru or Kuning. The app remembers the last choice.
2. **Pilih bingkai:** Potret (tall) or Landskap (wide).
3. **Camera screen:**
   - The round button starts a **3-second countdown**, then the flash goes off and the photo is taken.
   - **Tukar** switches between the front and back camera.
   - **Galeri** lets you choose an existing photo.
   - The **zoom slider** starts at "fill the window". Slide left to see the whole picture. The empty space is filled with a blurred copy. **Penuh** puts the slider back to "fill".
4. **Result screen:**
   - **Android / Windows:** **Muat Turun** downloads the photo.
   - **iPhone:** **Simpan ke Foto** opens the Share menu. Tap **Save Image** and the photo goes to the **Photos** app.
   - **Ambil Semula** goes back to take another photo.
   - The status box shows: **Menyimpan…** (sending), **Disimpan ke Google Drive** (done), or **Menunggu internet** (no internet).

**No internet?** The photo is kept on the phone and sent to Google Drive by itself when the internet comes back, while the app is open. Unsent photos are listed on the home screen.

---

## Uploading the files to GitHub (if needed)

If the repository on GitHub is still empty:

1. Download the project ZIP that was given to you and **unzip** it.
2. Open `https://github.com/jannahsuhaimi/MAPKO-26` and click **Add file → Upload files**
   (on an empty repository, click **"uploading an existing file"**).
3. Open the unzipped folder, select **everything inside it** (all files and folders), and drag it onto the GitHub page.
4. Click **Commit changes**.

> Make sure `index.html` is at the top level of the repository, **not inside another folder**.

## Changing the frames later

The frames are in the `frames/` folder:
`biru-potret.webp`, `biru-landskap.webp`, `kuning-potret.webp`, `kuning-landskap.webp`.

- A new frame must be a **PNG or WebP with a real see-through (transparent) middle**. The app finds the see-through window by itself.
- Keep the same file names. Potret should be about 3:4 (for example 1086×1448) and Landskap about 4:3 (for example 1448×1086).
- After replacing a frame, open `sw.js` and change `mapko26-v1` to `mapko26-v2`. This makes phones download the new frame.

## Problems?

| Problem | Fix |
|---|---|
| "Akses kamera tidak dibenarkan" | The guest pressed "Don't allow". **iPhone:** Settings → Safari → Camera → Allow. **Android:** tap the 🔒 lock next to the address → Permissions → Camera → Allow. Or use **Galeri**. |
| Status says "Simpanan Google Drive belum disediakan" | The `/exec` link is missing from `config.js` (Part 2). |
| Status stays at "Menunggu internet" with internet on | Open the `/exec` link in a browser to check it works. Check that **Who has access** is **Anyone**. If you edited the script, use **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The link stays the same. |
| Camera does not open at all | The site must be opened through the **https://…github.io** link, not as a file on your computer. |

## Files in this project

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The app |
| `config.js` | **Your settings** (the Google `/exec` link) |
| `manifest.webmanifest`, `sw.js` | Make it installable and work offline |
| `frames/` | The 4 frames |
| `icons/` | App icon and school logo |
| `apps-script/Code.gs` | The Google Drive receiver (copy into script.google.com) |
| `docs/` | Screenshots and sample photos from testing |
