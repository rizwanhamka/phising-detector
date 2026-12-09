// Phishing Detector — frontend
// Default: backend Flask lokal (app.py temen, jalan di port 5001 karena 5000 dipakai AirPlay macOS).
// Ganti alamat API: index.html?api=https://alamat-lain/predict
// Tanpa backend (mock): index.html?mock   |   Uji layar error: index.html?mock=error
const params = new URLSearchParams(location.search);
const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
const DEFAULT_API = isLocal
  ? 'http://127.0.0.1:5001/predict'
  : 'https://riizwnn-phising-detector-api.hf.space/predict';
const API_URL = params.has('mock') ? null : params.get('api') || DEFAULT_API;
const MIN_LOADING_MS = 2400;

const $ = (s) => document.querySelector(s);
const layar = $('#layar'), hasil = $('#hasil'), form = $('#form'), input = $('#url');
const ASET = (n) => `assets/puffi-${n}.svg`;

// Hanya fitur yang benar-benar dihitung backend (app.py). Sisanya hardcoded, jadi tidak ditampilkan.
// [judul bahaya, judul waspada, judul aman], [alasan bahaya, alasan waspada, alasan aman]
const FITUR = {
  having_ip_address: [['Memakai alamat IP', 'Alamat IP terselip', 'Tidak memakai alamat IP'],
    ['Link berupa deretan angka IP, bukan nama domain. Situs resmi hampir tidak pernah begini.', 'Ada pola mirip alamat IP di dalam link.', 'Link memakai nama domain, bukan deretan angka IP.']],
  url_length: [['URL terlalu panjang', 'URL cukup panjang', 'Panjang link wajar'],
    ['Lebih dari 75 karakter. URL panjang sering dipakai untuk menyembunyikan domain asli.', 'Antara 54–75 karakter. Belum tentu bahaya, tapi perlu dicek.', 'Kurang dari 54 karakter, tidak ada yang disembunyikan.']],
  shortining_service: [['Memakai penyingkat link', '', 'Bukan link pendek'],
    ['Link disingkat (bit.ly, s.id, dll.) sehingga tujuan aslinya tersembunyi.', '', 'Tujuan link terlihat jelas, tidak disingkat.']],
  having_at_symbol: [['Ada simbol @ di link', '', 'Tidak ada simbol @'],
    ['Browser mengabaikan semua teks sebelum @, jadi tujuan aslinya bisa berbeda.', '', 'Tidak ada trik simbol @ di dalam link.']],
  double_slash_redirecting: [['Ada "//" di tengah link', '', 'Tidak ada pengalihan "//"'],
    ['Tanda "//" di tengah link bisa mengalihkan kamu ke situs lain.', '', 'Tidak ada tanda pengalihan di tengah link.']],
  prefix_suffix: [['Ada tanda hubung di domain', '', 'Domain tanpa tanda hubung'],
    ['Situs tiruan suka meniru merek dengan tanda "-", misalnya bank-login-aman.com.', '', 'Nama domain tidak memakai tanda "-".']],
  having_sub_domain: [['Subdomain berlapis', 'Ada subdomain', 'Subdomain wajar'],
    ['Banyak tingkat subdomain bisa menyamarkan domain aslinya.', 'Ada satu subdomain tambahan. Pastikan domain utamanya benar.', 'Susunan domain sederhana.']],
  sslfinal_state: [['Sertifikat HTTPS bermasalah', 'Sertifikat HTTPS meragukan', 'Sertifikat HTTPS valid'],
    ['Koneksi aman gagal dibuat atau penerbit sertifikatnya tidak dikenal.', 'Situs memakai HTTPS, tapi penerbitnya kurang dikenal.', 'Sertifikat diterbitkan oleh penerbit tepercaya.']],
  domain_registration_length: [['Masa daftar domain singkat', 'Masa daftar domain belum diketahui', 'Domain terdaftar lama'],
    ['Domain hanya didaftarkan sebentar, ciri khas situs sekali pakai.', 'Data pendaftaran domain tidak bisa dipastikan.', 'Domain didaftarkan untuk waktu yang lama.']],
  https_token: [['Kata "https" di nama domain', '', 'Nama domain wajar'],
    ['Domain menyelipkan kata "https" supaya terlihat aman.', '', 'Tidak ada kata "https" palsu di nama domain.']],
  request_url: [['Konten diambil dari situs lain', 'Sebagian konten dari luar', 'Konten dari situs sendiri'],
    ['Sebagian besar gambar dan skrip diambil dari domain lain.', 'Sebagian konten diambil dari domain lain.', 'Konten halaman berasal dari domain yang sama.']],
  abnormal_url: [['Identitas domain janggal', '', 'Identitas domain cocok'],
    ['Nama domain tidak cocok dengan data pemiliknya.', '', 'Nama domain cocok dengan data pemiliknya.']],
  age_of_domain: [['Domain masih baru', 'Domain belum dikenal', 'Domain sudah lama'],
    ['Domain baru dibuat. Situs phishing biasanya berumur pendek.', 'Umur domain tidak bisa dipastikan.', 'Domain sudah berumur lebih dari 6 bulan.']],
  dnsrecord: [['Domain tidak ditemukan', '', 'Domain terdaftar di DNS'],
    ['Alamatnya tidak terdaftar di DNS. Situs phishing biasanya cepat menghilang.', '', 'Domain bisa ditemukan di DNS.']],
};

const SARAN_BAHAYA = ['Jangan login atau mengisi data di link ini', 'Jangan bagikan password, OTP, atau nomor kartu', 'Buka situs resminya dengan mengetik alamatnya sendiri', 'Beri tahu pengirimnya bahwa link ini berbahaya'];
const SARAN_AMAN = ['Cek lagi ejaan domain sebelum login', 'Pastikan ada ikon gembok di address bar', 'Curigai situs yang tiba-tiba minta OTP'];

// ---------- Validasi ----------
function normalisasi(teks) {
  const t = teks.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : 'https://' + t);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') || u.hostname.endsWith('.')) return null;
    return u.href;
  } catch { return null; }
}

// ---------- Mock: meniru bentuk respons POST /predict ----------
const DIKENAL = ['google.com', 'github.com', 'youtube.com', 'ugm.ac.id', 'wikipedia.org', 'instagram.com', 'tokopedia.com', 'shopee.co.id', 'bca.co.id', 'detik.com'];
function mockPredict(url) {
  if (params.get('mock') === 'error') throw new Error('mock error');
  const u = new URL(url), host = u.hostname.replace(/^www\./, '');
  const dikenal = DIKENAL.some((d) => host === d || host.endsWith('.' + d));
  const titik = host.split('.').length - 1;
  const f = {
    having_ip_address: /^\d+(\.\d+){3}$/.test(host) ? -1 : 1,
    url_length: url.length < 54 ? 1 : url.length <= 75 ? 0 : -1,
    shortining_service: /^(bit\.ly|s\.id|tinyurl\.com|t\.co|goo\.gl|cutt\.ly)$/.test(host) ? -1 : 1,
    having_at_symbol: url.includes('@') ? -1 : 1,
    double_slash_redirecting: url.lastIndexOf('//') > 7 ? -1 : 1,
    prefix_suffix: host.includes('-') ? -1 : 1,
    having_sub_domain: titik <= 1 || dikenal ? 1 : titik === 2 ? 0 : -1,
    sslfinal_state: u.protocol === 'https:' && dikenal ? 1 : u.protocol === 'https:' ? 0 : -1,
    domain_registration_length: dikenal ? 1 : 0,
    https_token: host.includes('https') ? -1 : 1,
    request_url: 1,
    abnormal_url: 1,
    age_of_domain: dikenal ? 1 : 0,
    dnsrecord: 1,
  };
  const kata = (url.match(/secure|account|update|verif|login|confirm|bank|signin|password/gi) || []).length;
  if (kata >= 3) { f.sslfinal_state = -1; f.dnsrecord = -1; }
  const v = Object.values(f);
  const bahaya = v.filter((x) => x === -1).length, waspada = v.filter((x) => x === 0).length;
  const conf = Math.min(97, Math.max(3, 4 + bahaya * 16 + waspada * 5 + kata * 2));
  return {
    url, is_phishing: conf >= 50, confidence: conf,
    risk_level: conf >= 80 ? 'HIGH' : conf >= 50 ? 'MEDIUM' : 'LOW',
    features: f,
  };
}

async function periksaAPI(url) {
  if (!API_URL) return mockPredict(url);
  const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || res.status);
  return data;
}

// ---------- Alur layar ----------
let urlTerakhir = '';
const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));

function setMode(mode) {
  layar.dataset.mode = mode;
  $('#maskot').src = ASET({ awal: 'detektif', invalid: 'bingung', loading: 'selidik', error: 'bingung' }[mode]);
  $('#sub').textContent = mode === 'invalid' ? 'Hmm, itu belum berbentuk link.' : 'Belum yakin link-nya aman?';
  $('#judul').textContent = mode === 'invalid' ? 'Tempel lagi, ya' : 'Kita bantu periksa';
  $('#pesan-error').hidden = mode !== 'invalid';
  input.setAttribute('aria-invalid', mode === 'invalid');
  hasil.hidden = true; layar.hidden = false;
}

async function animasiTahap(signal) {
  const li = [...document.querySelectorAll('#tahap li')];
  for (let i = 0; i <= li.length; i++) {
    if (signal.stop) return;
    li.forEach((el, j) => { el.className = j < i ? 'selesai' : j === i ? 'jalan' : ''; });
    $('#bar-isi').style.width = `${(i / li.length) * 100}%`;
    await tunggu(MIN_LOADING_MS / li.length);
  }
}

async function periksa(url) {
  urlTerakhir = url;
  setMode('loading');
  const signal = { stop: false };
  const anim = animasiTahap(signal);
  try {
    const [data] = await Promise.all([periksaAPI(url), tunggu(MIN_LOADING_MS)]);
    await anim;
    tampilkanHasil(data);
  } catch (e) {
    console.error(e);
    signal.stop = true;
    setMode('error');
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const url = normalisasi(input.value);
  if (!url) { setMode('awal'); requestAnimationFrame(() => setMode('invalid')); input.focus(); return; }
  periksa(url);
});
input.addEventListener('input', () => { if (layar.dataset.mode === 'invalid') setMode('awal'); });
$('#coba-lagi').addEventListener('click', () => periksa(urlTerakhir));
$('#lagi').addEventListener('click', () => {
  input.value = ''; setMode('awal'); window.scrollTo(0, 0); input.focus();
});

// ---------- Render hasil ----------
function nilaiFitur(key, url) {
  if (key === 'url_length') return `${url.length} karakter`;
  if (key === 'having_sub_domain') {
    const host = new URL(url).hostname;
    if (/^\d+(\.\d+){3}$/.test(host)) return '';
    const n = host.replace(/^www\./, '').split('.').length - 2;
    return n > 0 ? `${n} tingkat` : '';
  }
  return '';
}

function kartu(key, v, url) {
  const [judul, alasan] = FITUR[key];
  const i = v === -1 ? 0 : v === 0 ? 1 : 2;
  const el = $('#tpl-kartu').content.firstElementChild.cloneNode(true);
  el.classList.add(['bahaya', 'waspada', 'aman'][i]);
  el.querySelector('.kartu-ikon').textContent = ['!', '?', '✓'][i];
  el.querySelector('h4').textContent = judul[i] || judul[0];
  el.querySelector('.kartu-alasan').textContent = alasan[i] || alasan[0];
  el.querySelector('.kartu-nilai').textContent = nilaiFitur(key, url);
  return el;
}

function isiGrup(sel, items) {
  const g = $(sel), grid = g.querySelector('.grid');
  grid.replaceChildren(...items);
  g.hidden = items.length === 0;
}

function tampilkanHasil(d) {
  const bahaya = d.is_phishing;
  const url = d.url;
  const fitur = Object.entries(d.features).filter(([k]) => k in FITUR);
  const per = (v) => fitur.filter(([, x]) => x === v).map(([k, x]) => kartu(k, x, url));
  const kB = per(-1), kW = per(0), kA = per(1);

  hasil.classList.toggle('bahaya', bahaya);
  $('#hasil-maskot').src = ASET(bahaya ? 'kaget' : 'senang');
  $('#hasil-judul').textContent = bahaya ? 'Awas, ini umpan phishing!' : 'Aman, bukan umpan!';

  const host = new URL(url).hostname, i = url.indexOf(host);
  const span = $('#hasil-url'), b = document.createElement('b');
  b.textContent = host;
  span.replaceChildren(url.slice(0, i), b, url.slice(i + host.length));
  span.parentElement.title = url;

  $('#skor-angka').textContent = `${Math.round(d.confidence)}%`;
  $('#skor-risiko').textContent = {
    HIGH: 'Risiko tinggi. Jangan isi data apa pun di situs ini.',
    MEDIUM: 'Risiko sedang. Lebih baik jangan login dulu.',
    LOW: 'Risiko rendah. Tetap cek ejaan domain sebelum login.',
  }[d.risk_level] || '';
  $('#n-bahaya').textContent = kB.length;
  $('#n-waspada').textContent = kW.length;
  $('#n-aman').textContent = kA.length;

  $('#ciri-judul').textContent = kB.length + kW.length ? 'Kenapa Puffi curiga?' : 'Apa saja yang Puffi periksa?';
  isiGrup('#grup-bahaya', kB);
  isiGrup('#grup-waspada', kW);
  isiGrup('#grup-aman', kA);
  const amanSaja = kB.length + kW.length === 0;
  $('#aman-ringkas').textContent = amanSaja ? `${kA.length} ciri terlihat aman` : `${kA.length} ciri lain terlihat aman`;
  $('#grup-aman').open = amanSaja;

  $('#saran-judul').textContent = bahaya ? 'Yang sebaiknya kamu lakukan' : 'Tips biar tetap aman';
  $('#saran-list').replaceChildren(...(bahaya ? SARAN_BAHAYA : SARAN_AMAN).map((t) => {
    const li = document.createElement('li'); li.textContent = t; return li;
  }));

  layar.hidden = true; hasil.hidden = false;
  window.scrollTo(0, 0);
}

setMode('awal');
