# Slide Notes: Transformasi Praktikum Model Deployment Flask ke Sistem Deteksi Phishing Real-Time

Catatan terstruktur per slide mengenai seluruh perubahan dari notebook awal (`Praktikum_X_Model_Deployment_Flask.ipynb`) hingga implementasi deployment (`train.py`, `app.py`, dan `phising-extension`), lengkap dengan data benchmark aktual dan poin nilai tambah untuk presentasi.

---

## Slide 1 — Judul & Konteks Proyek
- **Judul:** Implementasi & Optimasi Deployment Model Deteksi Website Phishing Berbasis Flask + Chrome Extension
- **Latar belakang:**
  - Mengadaptasi alur deployment model tabular pada `Praktikum_X_Model_Deployment_Flask.ipynb` ke studi kasus keamanan siber (deteksi URL phishing secara real-time).
  - Tidak hanya berhenti di web form lokal, model diintegrasikan ke REST API Flask (`app.py`) dan Chrome Extension (`phising-extension`) yang otomatis memindai setiap tab yang dibuka pengguna.
- **Speaker note:** Tekankan bahwa fokus utama bukan sekadar melatih model dengan akurasi tinggi, tetapi membuat model tersebut **cepat, ringan, terkalibrasi, dan siap produksi (deployment-ready)**.

---

## Slide 2 — Perbandingan Umum: Notebook Awal vs Proyek Phishing Detector

| Aspek | Notebook Awal (`Praktikum_X_Model_Deployment_Flask.ipynb`) | Proyek Sekarang (`train.py` + `app.py` + Extension) |
| :--- | :--- | :--- |
| **Domain Kasus** | Klasifikasi penyakit hati | Deteksi URL website phishing |
| **Dataset** | `hcvdat0.csv` (615 baris, 12 fitur klinis, 4 kelas) | UCI Phishing Dataset (`phishing_dataset.csv`, 11.055 baris, 30 fitur URL/web, 2 kelas: `-1` Phishing, `1` Legitimate) |
| **Preprocessing** | `dropna()`, `LabelEncoder` untuk `Sex`, `label_map` untuk `Category` | `dropna()`, seluruh 30 fitur sudah bernilai diskrit (`-1`, `0`, `1`) sehingga tanpa encoder kategorikal |
| **Artefak Model** | `dt_model.model` (tanpa daftar fitur tersimpan terpisah) | `model.pkl` + `features.pkl` (menjamin urutan 30 kolom identik saat inferensi) |
| **Antarmuka Deployment** | Flask HTML Form (`/tabular/`, `/tabular/result/`) + JSON (`/tabular/predict/`) | Flask REST API (`POST /predict` dengan CORS) + Chrome Extension (`background.js` & `popup.js`) |

---

## Slide 3 — Evolusi Pemilihan Model (Kenapa Tidak Pakai Decision Tree atau Ensemble Berat?)
- **Tahap 1 — Baseline Notebook (`DecisionTreeClassifier`)**
  - *Kelebihan:* sangat ringan (~20 KB–89 KB) dan cepat (`~2 ms`).
  - *Kelemahan untuk deployment:* hanya 1 pohon tunggal (lebih rentan *overfitting*) dan probabilitas cenderung ekstrem (`0%` atau `100%`), kurang informatif untuk skor `confidence` & `risk_level`.
- **Tahap 2 — Ensemble Berat (`VotingClassifier`: RF 300 + ET 300 + GB 200 + `CalibratedClassifierCV cv=3`)**
  - Total menyimpan **2.400 pohon** dalam 1 file.
  - *Masalah deployment:* ukuran membengkak hingga **166,8 MiB** (ditolak GitHub karena > 100 MB), *cold-start* lambat (**1.161,5 ms**), dan latensi per request hampir **1 detik (`993,4 ms`)** — terasa lemot untuk ekstensi browser real-time.
- **Tahap 3 — Solusi Akhir (`HistGradientBoostingClassifier` + `compress=3`)**
  - Menggunakan `HistGradientBoostingClassifier(max_iter=250, learning_rate=0.06, max_leaf_nodes=63, random_state=42)`.
  - Mengalahkan baseline maupun ensemble berat pada akurasi, ROC-AUC, dan kalibrasi probabilitas, dengan ukuran hanya **636,1 KB** dan latensi **12,8 ms/URL**.

---

## Slide 4 — Benchmark Kuantitatif (Bukti Perubahan = Peningkatan)

| Metrik Evaluasi (Holdout 80/20 Stratified) | Baseline Notebook (`DecisionTree`) | Ensemble Lama (`RF+ET+GB+Cal3`) | **Model Deploy Final (`HistGradientBoosting`)** |
| :--- | :---: | :---: | :---: |
| **Accuracy** | `0.9715` (97,15%) | `0.9742` (97,42%) | **`0.9765` (97,65%)** |
| **F1 Score** | `0.9745` | `0.9770` | **`0.9791`** |
| **ROC-AUC** | `0.98047` | `0.99724` | **`0.99753`** |
| **Brier Score** *(lebih rendah = probabilitas lebih akurat)* | `0.02479` | `0.01992` | **`0.01754`** |
| **Ukuran `model.pkl`** | ~20 KB | `166,8 MiB` (`35,13 MB` compressed) | **`636,1 KB` (`651.354` byte)** |
| **Cold-Start Load Time** | `~1,7 ms` | `1.161,5 ms` | **`79,0 ms`** (~15x lebih cepat) |
| **Latensi Inferensi / URL** | `~2,2 ms` | `993,4 ms` | **`12,8 ms`** (~77x lebih cepat) |

- **Validasi Tambahan (5-Fold Stratified Cross-Validation pada model final):**
  - CV Accuracy: **`0.9720 ± 0.0016`**
  - CV F1 Score: **`0.9750 ± 0.0014`**
  - CV ROC-AUC: **`0.99695 ± 0.00062`**
- **Speaker note:** Angka `std` yang sangat kecil (`± 0.0016`) membuktikan model konsisten dan tidak bergantung pada satu pembagian data saja.

---

## Slide 5 — Perubahan Engineering pada Pipeline Training (`train.py`)
1. **Local Dataset Caching (`load_dataset`)**
   - Notebook mengunduh ulang CSV lewat `wget`/`gdown` di Colab.
   - `train.py` mengecek cache lokal `phishing_dataset.csv`; jika belum ada otomatis mengunduh dari repositori UCI, jika sudah ada langsung membaca lokal (cepat & *reproducible* untuk re-training/CI).
2. **Evaluasi Standar Produksi (`evaluate_model`)**
   - Mengganti split biasa (`random_state=0`) menjadi **Stratified 80/20 Split** + **5-Fold Stratified CV**.
   - Mengukur metrik kalibrasi (**Brier Score**) selain Accuracy/F1/ROC-AUC, karena `app.py` memakai probabilitas mentah untuk menentukan `confidence` dan `risk_level`.
3. **Kompresi Artefak (`joblib.dump(..., compress=3)`)**
   - Menekan ukuran file agar muat di GitHub (< 100 MB tanpa Git LFS), mempercepat build Docker/deploy cloud, dan menghemat RAM saat startup.
4. **Automated Deployment Contract Check (`verify_deployment_contract`)**
   - Notebook hanya menguji `loaded_model.predict(contoh)`.
   - `train.py` otomatis memvalidasi: urutan 30 fitur (`features.pkl`), keberadaan kelas `[-1, 1]` yang dibutuhkan `app.py`, ukuran artefak, waktu muat, dan rata-rata latensi 20x inferensi.

---

## Slide 6 — Arsitektur Integrasi Deployment (`app.py` & Chrome Extension)
- **Alur kerja sistem end-to-end:**
  1. **Chrome Extension (`background.js`):** Mendeteksi perubahan tab (`chrome.tabs.onUpdated`), mengirim URL aktif ke `POST http://127.0.0.1:5000/predict`.
  2. **Backend Flask (`app.py`):**
     - `normalize_url()` & `extract_features()` mengekstrak 30 fitur URL/SSL/DNS.
     - Menyelaraskan urutan kolom via `features.pkl` (`X = X[feature_names]`).
     - Memprediksi kelas (`-1` / `1`) dan probabilitas phishing (`confidence`) menggunakan `model.pkl`.
     - **Hybrid Safeguard (`hard_rule_check`):** Jika indikator risiko URL sangat tinggi (`red_flags >= 5`), sistem memaksa status `PHISHING` dengan `confidence >= 92%`.
  3. **Response & UI (`popup.js` & badge):**
     - Mengembalikan JSON berisi `prediction`, `is_phishing`, `confidence`, `risk_level` (`LOW`/`MEDIUM`/`HIGH`), `feature_count`, dan `suspicious_features`.
     - Extension menampilkan badge merah (`!`) atau hijau (`SAFE`) serta rincian fitur mencurigakan di popup.

---

## Slide 7 — Hasil Pengujian Endpoint `/predict` (Dengan Model Baru)
1. **URL Aman:** `https://www.google.com`
   - Status: `200 OK` | `prediction`: **`LEGITIMATE`** | `confidence`: **`0.0%`** | `risk_level`: **`LOW`**
2. **URL Phishing Berbasis IP:** `http://192.0.2.15/login-verify-account-https`
   - Status: `200 OK` | `prediction`: **`PHISHING`** | `confidence`: **`92.0%`** | `risk_level`: **`HIGH`**
   - Fitur terdeteksi: `having_ip_address`, `having_sub_domain`, `sslfinal_state`, `request_url`
3. **URL Phishing Lookalike Domain:** `https://login-bca-verify.example.com/auth`
   - Status: `200 OK` | `prediction`: **`PHISHING`** | `confidence`: **`99.32%`** | `risk_level`: **`HIGH`**
   - Fitur terdeteksi: `prefix_suffix`, `sslfinal_state`, `dnsrecord` *(murni terdeteksi model ML tanpa memicu `hard_rule_check`)*

---

## Slide 8 — Poin Plus Utama untuk Ditekankan Saat Presentasi
- **Bukan sekadar *copy-paste* praktikum:** Konsep serialization/deserialization (`joblib`) dan serving Flask dari notebook berhasil diadaptasi ke problem nyata berbasis browser extension.
- **Sadar akan metrik deployment, bukan hanya akurasi:** Mempertimbangkan **ukuran model (`636,1 KB`)**, **cold-start (`79 ms`)**, **latensi real-time (`12,8 ms`)**, dan **kalibrasi probabilitas (Brier Score `0.01754`)**.
- **Pendekatan *Defense-in-Depth*:** Menggabungkan Machine Learning (`HistGradientBoostingClassifier`) dengan lapisan aturan heuristik (`hard_rule_check`) di API Flask.
- **Reproducible & Aman Saat Deploy:** Tersedia cache dataset lokal, validasi silang 5-Fold CV, serta pengecekan kontrak skema (`features.pkl` + `classes_`) otomatis setiap selesai training.
