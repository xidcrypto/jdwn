# Video Downloader / API Auto-Download — Dokumentasi Resolver

**Diverifikasi:** 7 Des 2026, 23:27–23:30 WIB (Asia/Jakarta)
**Metode verifikasi:** `curl -I -L` + `Range: bytes=0-1023`, cek `Content-Type: video/mp4`, `206 Partial Content`, dan magic bytes `ftyp` (`mp42` / `isom`). Semua link asli di bawah ini lolos ketiganya, kecuali yang ditandai mati.
**Konteks:** lanjutan resolver generik `resolveVideoUrl()` di `~/workspace/code/jdwn-fixed/src/lib/extractor.ts` (bot @viralxvbot). Pola yang sama seperti 10 Nov 2026: slicedrive memakai manifest JSON, CDN aslinya `cdn.aceimg.com`.

---

## 1. Hasil — link asli MP4

| # | Link yang dikasih | Status | Link asli MP4 (terverifikasi) | Ukuran |
|---|---|---|---|---|
| 1 | `https://cdn2.aceimp.com/upload/?f=69fb97fa.mp4` | ❌ **MATI** | — | — |
| 2 | `https://media.twimg.net.co/7eed7623.mp4` | ❌ **MATI** | — | — |
| 3 | `https://cdn2.acemgi.com/v/nlSOz7dRe` | ✅ HIDUP | `https://cdn.aceimg.com/nlSOz7dRe.mp4` | **24.148.418 byte (~23,0 MB)**, `video/mp4`, `ftyp mp42`, Last-Modified 31 Mei 2026 |
| 4 | `https://cdn2.slicedrivp.com/3h5te4r1o5pl.mp4?file=3h5te4r1o5pl.mp4` | ✅ HIDUP | `https://cdn2.slicedrivp.com/videos/3h5te4r1o5pl.mp4` | **44.242.027 byte (~42,2 MB)**, `video/mp4`, `ftyp isom`, Last-Modified 23 Nov 2026 |
| 5 | `https://cdn5.videy.ai.id/401f73a6.mp4` | ✅ HIDUP | `https://cdn2.vdozq.de/8a0lgpwps.mp4` | **5.099.263 byte (~4,9 MB)**, `video/mp4`, `ftyp isom`, Last-Modified 7 Des 2026 06:40 UTC |

Ketiga file hidup masih di bawah batas aman bot Telegram (49 MB), jadi bisa `sendVideo` langsung. Yang 42,2 MB paling mepet — pakai streaming/range, jangan buffer penuh di memori.

### Kenapa #1 dan #2 mati (bukan salah resolver)

- **#1 aceimp:** `cdn2.aceimp.com/upload/?f=69fb97fa.mp4` → `404 Not Found` di `HEAD` (Cloudflare). Varian lain juga 404: `/upload/69fb97fa.mp4`, `/69fb97fa.mp4`. `aceimp.com/upload/?f=…` malah `302` ke iklan `boodka.org/4/…` — ciri file sudah dihapus/expired. Tidak ada MP4 yang bisa dipulihkan dari link ini saja.
  - **JEBAKAN — ditemukan saat pengujian extractor 7 Des 2026:** `GET` (bukan `HEAD`) ke URL yang sama menjawab `200 text/html` dengan `<source src="https://cdn2.videy.co/gzuNxdhX1.mp4">` — itu video **PENGGANTI generik (88.580.353 byte)**, bukan file `69fb97fa.mp4`. Scrape buta akan mengembalikan video orang lain sebagai hasil. Aturan di extractor: `<source>` hanya diterima bila nama file-nya sama dengan ID yang diminta (`69fb97fa` ≠ `gzuNxdhX1` → ditolak, hasil akhir tetap `not_found`). Jangan andalkan `HEAD` saja — `HEAD` 404 tapi `GET` 200 di host ini.
- **#2 twimg.net.co:** `404 Not Found`. Domain `media.twimg.net.co` itu **tiruan** `media.twimg.com` (Twitter/X asli). URL video Twitter asli bentuknya `video.twimg.com/ext_tw_video/<id>/pu/vid/…mp4`, bukan `/<hash>.mp4` polos — dan `video.twimg.com/7eed7623.mp4` menjawab `400 Bad Request`. Tidak bisa di-resolve.

---

## 2. Cara resolve per host

### 2.1 Acemgi / Aceimg — halaman `/v/<id>` → `<source>` langsung

```
GET https://cdn2.acemgi.com/v/nlSOz7dRe
→ HTML, di dalamnya:
  <video id="main-video" …>
    <source src="https://cdn.aceimg.com/nlSOz7dRe.mp4" type="video/mp4">
```

Aturan: ambil `id` dari path `/v/<id>`, kandidat MP4 = `https://cdn.aceimg.com/<id>.mp4`, lalu verifikasi dengan `Range: bytes=0-0` (harus `206` + `video/mp4`). Keluarga host yang sama: `cdn.aceimg.com`, `cdn.aceimgg.com`, `cdn.aaceimg.com`, `cdn.aceimmg.com` — semuanya muncul sebagai `cdn` di manifest videy (lihat 2.3).

⚠️ **Jangan ikuti tombol Download di halaman ini.** `btn-download` di JS-nya mengarah ke iklan `https://uplcm.com/4/10564270`, bukan ke file.

### 2.2 Slicedrivp — halaman player → path relatif `videos/<id>.mp4`, WAJIB `Referer`

```
GET https://cdn2.slicedrivp.com/3h5te4r1o5pl.mp4?file=3h5te4r1o5pl.mp4
  Header wajib: Referer: https://slicedrive.com/
    (atau Referer: <URL halaman itu sendiri>)
→ HTML, di dalamnya:
  <source src="videos/3h5te4r1o5pl.mp4" type="video/mp4">
→ MP4 asli = new URL("videos/3h5te4r1o5pl.mp4", <URL halaman>)
           = https://cdn2.slicedrivp.com/videos/3h5te4r1o5pl.mp4
```

**Tanpa `Referer` → `403 Forbidden` + halaman reCAPTCHA** (`/.lsrecap/recaptcha`, sitekey `6LewU34UAAAAAHvXqFOcQlm8z1MP1xpGAZCYEeZY`). Ini teruji berulang: dengan Referer = `200` + player, tanpa Referer = `403` + captcha (3x percobaan, konsisten). `HEAD` saja juga `403` — pakai `GET` dengan `Range` untuk verifikasi.

⚠️ **Jebakan di player:** ada JS `timeupdate` yang me-redirect ke `https://asiafilm.org/4/57c2a84c…` saat video mencapai detik ke-8 dan ke-40. Itu hanya di halaman player, **bukan** di file MP4 — downloader yang ambil MP4 langsung tidak kena.

### 2.3 Videy clone (`cdn5.videy.ai.id`) — halaman shell → manifest `/floki.json`

Halaman `https://cdn5.videy.ai.id/401f73a6.mp4` **tidak** berisi URL video sama sekali (`<video id="player">` kosong, 0x `.mp4` di HTML). JS-nya yang bekerja:

```js
const JSON_URL = '/floki.json';
// id = nama file dari pathname, mis. "401f73a6.mp4"
const data = await (await fetch(JSON_URL + '?t=' + Date.now(), {cache:'no-store'})).json();
const list = data.videos.filter(v => v && v.id != null && typeof v.cdn === 'string');
const selected = list.find(v => String(v.id) === id);   // id = "401f73a6.mp4"
const mediaUrl = selected.cdn;                          // → video.src = mediaUrl
```

Langkah resolve:

```
1. GET https://cdn5.videy.ai.id/floki.json?t=<timestamp>
   → application/json, 563.717 byte, 3.818 entri (dicek 7 Des 2026)
   → {"videos": [{"id": "401f73a6.mp4",
                   "cdn": "https://cdn2.vdozq.de/8a0lgpwps.mp4",
                   "player_format": "path"}, …]}
2. Cari entri dengan id == "<nama-file>.mp4" persis (termasuk .mp4).
3. Ambil field "cdn" — itulah MP4 asli. Verifikasi Range 206.
```

Catatan penting:

- `floki.json` itu **per-host**, bukan global: ambil dari origin yang sama dengan link (`https://cdn5.videy.ai.id/floki.json`, bukan `videy.co`). Isinya cache 4 jam (`Cache-Control: max-age=14400`), jadi cache hasil lookup per id selama itu, jangan fetch ulang tiap request.
- Host `cdn` di manifest bermacam-macam: `cdn.videy.co` (2.721), `cdn.aceimg.com` (676), `cdn2.vdozq.de` (188), `cdn2.slicedrive.com` (139), `cdn.slicedrive.com` (71), `cdn2.slicedrivi.com`, `cdn2.slicedrivp.com`, dll. Jadi setelah dapat `cdn`, jalankan lagi verifikasi generik (Range + content-type), jangan percaya host-nya.
- Tombol "⬇ Download Video" di halaman ini mengarah ke iklan `auctionr.org/4/…`, dan play pertama me-redirect ke `play-redirect.php` / Shopee (`shopee.php`). Abaikan — ambil `cdn` dari JSON saja.

### 2.4 Aturan umum (fallback, sudah ada di `extractGeneric()`)

1. Kalau URL berakhiran `.mp4/.m3u8/.webm/.mov` → coba langsung sebagai MP4: `GET` dengan `Range: bytes=0-0`, terima kalau `206`/`200` + `Content-Type: video/*`.
2. Kalau bukan file langsung → fetch HTML, cari berurutan: `<video>/<source src>`, `og:video`, lalu regex URL `https://….(mp4|m3u8|webm)` di HTML.
3. Kalau host cocok pola manifest (`videy*.ai.id`, `*.videy.co`, `slicedrive.*`) → lookup manifest JSON dulu (`floki.json` / `videos.json`), baru fallback ke (2).
4. Selalu kirim `User-Agent` browser + `Referer: <URL halaman>` saat fetch MP4/play­er (slicedrivp membutuhkannya; aceimg/vdozq tidak, tapi tidak merugikan). Untuk halaman acemgi, halaman itu sendiri memakai `<meta name="referrer" content="no-referrer">` — ikuti itu hanya untuk browser, downloader server tetap kirim Referer halaman.

---

## 3. API auto-download (spesifikasi)

### `POST /api/resolve` — ubah link apa pun jadi MP4 asli

Request:

```json
{ "url": "https://cdn5.videy.ai.id/401f73a6.mp4" }
```

Response sukses (200):

```json
{
  "status": "ok",
  "source": "videy-floki",
  "input_url": "https://cdn5.videy.ai.id/401f73a6.mp4",
  "video_id": "401f73a6.mp4",
  "direct_url": "https://cdn2.vdozq.de/8a0lgpwps.mp4",
  "content_type": "video/mp4",
  "size_bytes": 5099263,
  "accept_ranges": true,
  "verified_at": "2026-12-07T16:29:14Z",
  "method": "floki.json lookup on same origin, id == filename",
  "warnings": ["tombol Download di halaman adalah iklan, diabaikan"]
}
```

Response gagal (200 dengan `status`, atau 404/422 — pilih satu, konsisten):

```json
{
  "status": "not_found",
  "source": "aceimp",
  "input_url": "https://cdn2.aceimp.com/upload/?f=69fb97fa.mp4",
  "direct_url": null,
  "error": "CDN menjawab 404; file kemungkinan dihapus/expired. Varian /upload/<id>.mp4 juga 404; host non-CDN me-redirect ke iklan."
}
```

`source` yang dipakai: `direct` | `acemgi` | `slicedrivp` | `videy-floki` | `slicedrive` | `filecoster` | `generic-html` | `unknown`.

### `GET /api/download?url=<url-encoded>` — stream MP4 asli

1. Panggil resolve internal (seksi 3 di atas). Kalau gagal → teruskan error JSON, jangan redirect ke halaman iklan.
2. Kalau sukses → `302` ke `direct_url` **atau** proxy-stream dengan header ini (pilih proxy-stream kalau kliennya Telegram/bot yang butuh `Referer`):
   - `GET <direct_url>` dengan `Range` dari klien diteruskan apa adanya, `Referer: <input_url>`, `User-Agent` browser.
   - Teruskan `Content-Type`, `Content-Length`/`Content-Range`, `Accept-Ranges: bytes` dari upstream.
   - Jangan buffer file penuh; stream chunk. Timeout baca 120 dtk (file 42 MB di ~500 KB/dtk ≈ 85 dtk — ini pelajaran 10 Nov: timeout bot 30 dtk terlalu pendek).
3. Batas: tolak `size_bytes > 50 MB` untuk jalur Telegram `sendVideo` (kirim sebagai link saja, seperti aturan bot sekarang: batas aman 49 MB); jalur `GET /api/download` boleh melayani file lebih besar via stream.

### Error & retry

| Gejala | Artinya | Aksi |
|---|---|---|
| `404` dari CDN | File dihapus/expired | Kembalikan `not_found`, jangan retry |
| `403` + HTML berisi `lsrecap`/`recaptcha` | Kurang `Referer` (slicedrivp) | Retry 1x dengan `Referer: <input_url>`; kalau masih 403, kembalikan `captcha_required` |
| `403` intermiten dari `cdn.aceimg.com` | Rate-limit sesaat (pernah terjadi 10 Nov) | Retry 1x setelah jeda 2–5 dtk |
| Timeout > 20 dtk saat fetch halaman | CDN lambat | Timeout halaman 20 dtk, timeout stream 120 dtk; jangan retry buta |
| `Content-Type: text/html` padahal URL `.mp4` | Itu halaman player, bukan file | Lanjut ke parser HTML/manifest, jangan unduh HTML sebagai video |

---

## 4. Contoh pemakaian

### curl — cek cepat (dipakai untuk verifikasi di atas)

```bash
# 1. Apakah ini MP4 langsung? (harus 206 + video/mp4)
curl -sI -L -A "Mozilla/5.0" -H "Range: bytes=0-1023" \
  "https://cdn.aceimg.com/nlSOz7dRe.mp4"

# 2. Slicedrivp — tanpa Referer = 403 captcha, dengan Referer = 200 player
curl -sL -A "Mozilla/5.0" -H "Referer: https://slicedrive.com/" \
  "https://cdn2.slicedrivp.com/3h5te4r1o5pl.mp4?file=3h5te4r1o5pl.mp4" \
  | grep -o 'src="[^"]*\.mp4"'
# → src="videos/3h5te4r1o5pl.mp4"
# MP4 asli: https://cdn2.slicedrivp.com/videos/3h5te4r1o5pl.mp4

# 3. Videy clone — lookup manifest
curl -s "https://cdn5.videy.ai.id/floki.json" \
  | python3 -c "import json,sys; d=json.load(sys.stdin); \
    print([v for v in d['videos'] if v['id']=='401f73a6.mp4'])"
# → [{'id': '401f73a6.mp4', 'cdn': 'https://cdn2.vdozq.de/8a0lgpwps.mp4', …}]

# 4. Unduh MP4 asli
curl -L -A "Mozilla/5.0" -H "Referer: https://cdn5.videy.ai.id/401f73a6.mp4" \
  -o 401f73a6.mp4 "https://cdn2.vdozq.de/8a0lgpwps.mp4"
```

### Node (TypeScript) — tambahan untuk `resolveVideoUrl()` di `extractor.ts`

```ts
// Pola yang sama dengan extractGeneric() yang sudah ada; tambahkan 3 cabang ini
// sebelum fallback HTML generik.

async function resolveVideyFloki(input: URL): Promise<string | null> {
  const id = input.pathname.split('/').filter(Boolean).pop(); // "401f73a6.mp4"
  if (!id) return null;
  const res = await fetch(new URL('/floki.json?t=' + Date.now(), input.origin), {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const data = await res.json() as { videos?: { id: string; cdn: string }[] };
  return data.videos?.find(v => String(v.id) === id)?.cdn ?? null;
}

async function resolveSlicedrivp(input: URL): Promise<string | null> {
  const html = await fetchText(input.toString(), {
    headers: { Referer: input.toString() }, // WAJIB — tanpa ini 403 + reCAPTCHA
  });
  const m = html.match(/<source[^>]+src="([^"]+\.mp4[^"]*)"/i);
  return m ? new URL(m[1], input.toString()).toString() : null;
}

async function resolveAcemgi(input: URL): Promise<string | null> {
  // /v/<id> → https://cdn.aceimg.com/<id>.mp4 (juga terbaca dari <source> di HTML)
  const id = input.pathname.split('/').filter(Boolean).pop();
  if (!id) return null;
  const candidate = `https://cdn.aceimg.com/${id}.mp4`;
  return (await isVideo(candidate)) ? candidate : null;
}
// Setelah dapat kandidat dari cabang mana pun: verifikasi Range 0-0
// (206 + video/*) sebelum dikembalikan — persis seperti yang sudah dilakukan
// resolveVideoUrl() sekarang.
```

### Python — resolver minimal (tanpa dependensi)

```python
import json, re, urllib.request

UA = {"User-Agent": "Mozilla/5.0", "Referer": "https://slicedrive.com/"}

def is_video(url):
    req = urllib.request.Request(url, headers={**UA, "Range": "bytes=0-0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status in (200, 206) and r.headers.get_content_type().startswith("video/")
    except Exception:
        return False

def resolve(url):
    if "acemgi.com/v/" in url:
        vid = url.rstrip("/").split("/")[-1]
        cand = f"https://cdn.aceimg.com/{vid}.mp4"
        return cand if is_video(cand) else None
    if "slicedrivp.com" in url:
        req = urllib.request.Request(url, headers=UA)
        html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", "ignore")
        m = re.search(r'<source[^>]+src="([^"]+\.mp4[^"]*)"', html)
        if m:
            from urllib.parse import urljoin
            return urljoin(url, m.group(1))
        return None
    if "videy.ai.id" in url:
        vid = url.rstrip("/").split("/")[-1]  # "401f73a6.mp4"
        origin = "/".join(url.split("/")[:3])
        data = json.load(urllib.request.urlopen(origin + "/floki.json", timeout=20))
        hit = next((v for v in data["videos"] if str(v["id"]) == vid), None)
        return hit["cdn"] if hit else None
    return url if is_video(url) else None
```

---

## 5. Yang TIDAK boleh dilakukan downloader

- Jangan klik/ikuti tombol **Download** di halaman player — di acemgi itu iklan `uplcm.com`, di videy itu `auctionr.org`. File aslinya tidak lewat situ.
- Jangan jalankan JS redirect player (slicedrivp detik 8/40 → `asiafilm.org`; videy play pertama → `play-redirect.php`/Shopee). Ambil MP4 langsung.
- Jangan kirim URL `.mp4` mentah ke Telegram tanpa verifikasi `Range` dulu — URL `.mp4` bisa ternyata halaman HTML (videy, slicedrivp), dan Telegram akan gagal.
- Jangan jadikan `floki.json` global: tiap host videy-clone punya manifest sendiri di origin-nya.

---

## 6. Riwayat terkait

- 10 Nov 2026: `resolveVideoUrl()` generik dibuat; slicedrive `cdn2.slicedrive.cloud/#/k3408Tk.mp4` → manifest `videos.json` (3.485 entri) → `https://cdn.aceimg.com/1Lo3YED8T.mp4` (Range 206). Pola manifest yang sama dipakai lagi di sini untuk videy (`floki.json`, 3.818 entri).
- Bot: @viralxvbot, maks 50 MB (aman 49 MB), rate limit 5/menit, timeout stream 120 dtk.
