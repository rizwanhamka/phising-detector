# Phishing Detector

Sistem deteksi URL phishing berbasis machine learning, terdiri dari REST API Flask, aplikasi web, dan ekstensi Chrome dengan maskot **Puffi**.

> Hasil berasal dari model machine learning dan aturan heuristik, jadi bisa keliru. Tetap periksa alamat situs sebelum memasukkan data pribadi.

## Fitur

- **API `POST /predict`**: menerima URL, mengembalikan prediksi, peluang phishing, tingkat risiko, dan rincian fitur.
- **Aplikasi web** (`web/`): tempel link, lalu lihat hasil beserta penjelasan dan saran.
- **Ekstensi Chrome** (`phising-extension/`): memeriksa tab secara otomatis dan menyediakan pemeriksaan link manual.
- **UI Gradio** (`hf_app.py`): antarmuka untuk Hugging Face Spaces yang juga melayani `/predict`.

## Cara Kerja

1. URL dinormalisasi (ditambah `https://` jika tanpa skema).
2. Backend menyusun 30 fitur dari susunan URL, sertifikat SSL, dan DNS.
3. Model `HistGradientBoostingClassifier` menghitung peluang phishing.
4. Aturan tambahan (`hard_rule_check`) menandai URL sebagai phishing dengan skor minimal 92% jika indikator bahayanya cukup banyak.

| Skor phishing | Tingkat risiko |
| --- | --- |
| 80 ke atas | `HIGH` |
| 50 sampai di bawah 80 | `MEDIUM` |
| Di bawah 50 | `LOW` |

## Struktur Proyek

```
.
├── app.py                  # REST API Flask dan ekstraksi fitur
├── hf_app.py               # UI Gradio + proxy /predict
├── train.py                # Pelatihan dan evaluasi model
├── model.pkl               # Model terlatih
├── features.pkl            # Urutan fitur model
├── phishing_dataset.csv    # Dataset (11.055 baris)
├── requirements.txt
├── render.yaml             # Konfigurasi deploy Render
├── vercel.json             # Konfigurasi deploy web di Vercel
├── web/                    # Frontend
├── phising-extension/      # Ekstensi Chrome (Manifest V3)
├── SLIDE_NOTES.md          # Catatan presentasi
└── Praktikum_X_Model_Deployment_Flask.ipynb   # Notebook praktikum acuan
```

## Menjalankan Secara Lokal

Disarankan memakai Python 3.12.

```bash
git clone https://github.com/rizwanhamka/phising-detector.git
cd phising-detector

python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

python app.py
```

API berjalan di `http://127.0.0.1:5001`. Port dapat diubah lewat variabel `PORT`.

> `python app.py` mengaktifkan mode debug secara default dan dapat diakses dari jaringan lokal. Gunakan `FLASK_DEBUG=false` jika tidak sedang mengembangkan.

### Aplikasi web

Di terminal lain:

```bash
python -m http.server 8000 -d web
```

Buka `http://127.0.0.1:8000`. Saat dibuka dari localhost, web otomatis memakai API lokal.

| Parameter | Fungsi |
| --- | --- |
| `?api=https://alamat/predict` | Memakai alamat API lain |
| `?mock` | Mencoba tampilan tanpa backend (hasil tiruan) |
| `?mock=error` | Menguji tampilan error |

### Ekstensi Chrome

1. Buka `chrome://extensions`.
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked**, lalu pilih folder `phising-extension`.

Ekstensi memakai API di `https://riizwnn-phising-detector-api.hf.space/predict`. Untuk memakai API lokal, ubah `API_URL` di `background.js` dan `popup.js`, lalu tambahkan `http://127.0.0.1:5001/*` ke `host_permissions` di `manifest.json`.

> **Privasi:** ekstensi mengirim URL lengkap setiap halaman yang dibuka ke server API tersebut.

## Dokumentasi API

### `POST /predict`

```bash
curl -X POST http://127.0.0.1:5001/predict \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com"}'
```

Field pada respons:

| Field | Keterangan |
| --- | --- |
| `url` | URL setelah dinormalisasi |
| `prediction` | `PHISHING` atau `LEGITIMATE` |
| `is_phishing` | `true` atau `false` |
| `confidence` | Peluang phishing (0–100), bukan keyakinan terhadap label |
| `risk_level` | `LOW`, `MEDIUM`, atau `HIGH` |
| `feature_count` | Jumlah fitur `safe`, `warning`, `suspicious` |
| `suspicious_features` | Fitur bernilai `-1` |
| `warning_features` | Fitur bernilai `0` |
| `features` | Nilai seluruh 30 fitur |

Jika field `url` tidak ada, API membalas status `400`.

### `GET /`

Mengembalikan pesan singkat untuk memastikan API aktif.

## Model

Dataset: [UCI Phishing Websites](https://archive.ics.uci.edu/dataset/327/phishing+websites), 11.055 baris dengan 30 fitur. Label `-1` berarti phishing dan `1` berarti sah.

Perbandingan pada data uji (split 80/20 stratified):

| Metrik | Decision Tree (baseline) | HistGradientBoosting (dipakai) |
| --- | --- | --- |
| Accuracy | 97,15% | **97,65%** |
| F1 (kelas `1`, sah) | 0,9745 | **0,9791** |
| ROC-AUC | 0,98047 | **0,99753** |
| Brier score (lebih kecil lebih baik) | 0,02479 | **0,01754** |

Validasi silang 5-fold: accuracy 0,9720 ± 0,0016 dan ROC-AUC 0,99695 ± 0,00062.

Melatih ulang model (menimpa `model.pkl` dan `features.pkl`):

```bash
python train.py
```

## Keterbatasan

Metrik di atas diukur pada dataset UCI, **bukan** pada URL nyata yang diproses `app.py`. Akurasi di lapangan belum diukur dan kemungkinan lebih rendah, karena:

- Banyak dari 30 fitur (misalnya `web_traffic`, `page_rank`, `iframe`, `redirect`) diisi nilai tetap. Isi halaman tidak dibaca.
- `age_of_domain` dan `domain_registration_length` tidak memakai data WHOIS, hanya daftar kecil domain tepercaya.
- `request_url` hanya mencari kata seperti `login` atau `verify` di URL.
- `sslfinal_state` bergantung pada koneksi dari server ke situs tujuan.

## Deployment

- **Backend di Render:** `render.yaml` menjalankan `app.py` dengan Gunicorn.
- **Frontend di Vercel:** `vercel.json` menyajikan folder `web/`.
- **Hugging Face Spaces:** `hf_app.py` menyediakan UI Gradio dan endpoint `/predict`.
