const API_URL = "https://riizwnn-phising-detector-api.hf.space/predict";

const puffi = (name, alt) =>
  `<img src="puffi/puffi-${name}.svg" alt="${alt}" width="60" height="60">`;

const ICONS = {
  safe: puffi("senang", "Puffi senang"),
  danger: puffi("kaget", "Puffi kaget"),
  loading: puffi("selidik", "Puffi sedang memeriksa"),
  idle: puffi("detektif", "Puffi siap memeriksa"),
  error: puffi("bingung", "Puffi bingung"),
};

const FEATURE_INFO = {
  having_ip_address: {
    title: "Memakai alamat IP",
    desc: "Link berupa deretan angka IP, bukan nama domain",
  },
  url_length: {
    title: "URL terlalu panjang",
    desc: "URL panjang sering dipakai untuk menyembunyikan domain asli",
  },
  shortining_service: {
    title: "Memakai penyingkat link",
    desc: "Link disingkat sehingga tujuan aslinya tersembunyi",
  },
  having_at_symbol: {
    title: "Ada simbol @ di link",
    desc: "Browser mengabaikan teks sebelum @, jadi tujuan aslinya bisa berbeda",
  },
  double_slash_redirecting: {
    title: "Ada \"//\" di tengah link",
    desc: "Tanda // di tengah link bisa mengalihkan ke situs lain",
  },
  prefix_suffix: {
    title: "Ada tanda hubung di domain",
    desc: "Situs tiruan suka meniru merek dengan tanda \"-\"",
  },
  having_sub_domain: {
    title: "Subdomain berlapis",
    desc: "Banyak tingkat subdomain bisa menyamarkan domain aslinya",
  },
  sslfinal_state: {
    title: "Sertifikat HTTPS bermasalah",
    desc: "Koneksi aman gagal dibuat atau penerbitnya tidak dikenal",
  },
  https_token: {
    title: "Kata \"https\" palsu di domain",
    desc: "Domain menyelipkan kata https supaya terlihat aman",
  },
  request_url: {
    title: "Banyak kata pemancing",
    desc: "Ada kata seperti login, verify, atau banking di dalam link",
  },
  abnormal_url: {
    title: "Susunan URL janggal",
    desc: "Nama domain tidak cocok dengan format URL yang wajar",
  },
  dnsrecord: {
    title: "Domain tidak ditemukan",
    desc: "Alamatnya tidak terdaftar di DNS",
  },
};

let activeUrl = "";

const els = {
  domain: document.getElementById("domain"),
  verdictTitle: document.getElementById("verdict-title"),
  rescanBtn: document.getElementById("rescan-btn"),
  heroCard: document.getElementById("hero-card"),
  heroTitle: document.getElementById("hero-title"),
  heroScore: document.getElementById("hero-score"),
  heroCopy: document.getElementById("hero-copy"),
  heroUrl: document.getElementById("hero-url"),
  statusSquircle: document.getElementById("status-squircle"),
  sectionLabel: document.getElementById("section-label"),
  timelineList: document.getElementById("timeline-list"),
  manualForm: document.getElementById("manual-form"),
  manualInput: document.getElementById("manual-url-input"),
};

async function getCurrentTabUrl() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.url || "";
}

function extractHostname(rawUrl) {
  try {
    const normalized = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : `https://${rawUrl}`;
    const u = new URL(normalized);
    return u.hostname.replace(/^www\./, "") || rawUrl;
  } catch {
    return rawUrl || "URL tidak dikenal";
  }
}

function isInternalBrowserUrl(url) {
  return /^(chrome|brave|edge|about|chrome-extension|file):/i.test(url);
}

function setHeroTone(tone) {
  els.heroCard.className = `hero hero--${tone}`;
  els.timelineList.className = `timeline-list timeline-list--${tone}`;
}

function renderTimeline(items) {
  els.timelineList.replaceChildren();

  items.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "timeline-item";

    const rail = document.createElement("div");
    rail.className = "timeline-rail";

    const dot = document.createElement("span");
    dot.className =
      index === 0 ? "timeline-dot timeline-dot--active" : "timeline-dot";

    const line = document.createElement("span");
    line.className = "timeline-line";

    rail.append(dot, line);

    const content = document.createElement("div");
    content.className = "timeline-content";

    const title = document.createElement("div");
    title.className = "timeline-title";
    title.textContent = item.title;

    const desc = document.createElement("div");
    desc.className = "timeline-desc";
    desc.textContent = item.desc;

    content.append(title, desc);

    if (item.key) {
      const key = document.createElement("div");
      key.className = "timeline-key";
      key.textContent = item.key;
      content.append(key);
    }

    row.append(rail, content);
    els.timelineList.append(row);
  });
}

function setLoadingState(url) {
  els.rescanBtn.disabled = true;
  els.rescanBtn.classList.add("is-loading");
  setHeroTone("neutral");

  els.domain.textContent = extractHostname(url);
  els.verdictTitle.textContent = "Memeriksa…";
  els.heroTitle.textContent = "Puffi lagi memeriksa";
  els.heroScore.textContent = "...";
  els.heroCopy.textContent =
    "Membaca ciri-ciri link dan menghitung peluang phishing.";
  els.heroUrl.textContent = url;
  els.statusSquircle.innerHTML = ICONS.loading;
  els.sectionLabel.textContent = "TAHAP PEMERIKSAAN";

  renderTimeline([
    {
      title: "Memeriksa URL & sertifikat",
      desc: "Mengecek susunan domain, DNS, dan sertifikat HTTPS.",
    },
    {
      title: "Menjalankan model machine learning",
      desc: "Menilai 30 ciri link lewat API Hugging Face Space.",
    },
  ]);
}

function renderInternalPageState(url) {
  els.rescanBtn.disabled = false;
  els.rescanBtn.classList.remove("is-loading");
  setHeroTone("neutral");

  els.domain.textContent = "Halaman browser";
  els.verdictTitle.textContent = "Siap memeriksa";
  els.heroTitle.textContent = "Halaman bawaan browser";
  els.heroScore.textContent = "—";
  els.heroCopy.textContent =
    "Buka situs apa saja atau tempel link di bawah untuk dicek.";
  els.heroUrl.textContent = url || "Tidak ada halaman aktif";
  els.statusSquircle.innerHTML = ICONS.idle;
  els.sectionLabel.textContent = "CARA KERJA";

  renderTimeline([
    {
      title: "Cek otomatis tiap tab",
      desc: "Setiap situs yang kamu buka langsung diperiksa.",
    },
    {
      title: "Cek link manual",
      desc: "Tempel link mencurigakan di bawah tanpa perlu membukanya.",
    },
  ]);
}

function renderResult(data) {
  els.rescanBtn.disabled = false;
  els.rescanBtn.classList.remove("is-loading");

  const confidence =
    typeof data.confidence === "number" ? `${data.confidence.toFixed(1)}% risiko` : "—";
  const suspicious = Array.isArray(data.suspicious_features)
    ? data.suspicious_features
    : [];
  const counts = data.feature_count || { safe: 0, warning: 0, suspicious: 0 };

  els.domain.textContent = extractHostname(data.url);
  els.heroUrl.textContent = data.url;
  els.heroScore.textContent = confidence;

  if (data.is_phishing || data.risk_level === "HIGH") {
    setHeroTone("danger");
    els.verdictTitle.textContent = "Awas, phishing!";
    els.heroTitle.textContent = "Risiko tinggi";
    els.heroCopy.textContent =
      "Jangan isi password, OTP, atau data kartu di halaman ini.";
    els.statusSquircle.innerHTML = ICONS.danger;
    els.sectionLabel.textContent = `CIRI MENCURIGAKAN (${suspicious.length})`;

    if (suspicious.length > 0) {
      renderTimeline(
        suspicious.map((key) => {
          const info = FEATURE_INFO[key];
          return {
            title: info ? info.title : key.replace(/_/g, " "),
            desc: info ? info.desc : "Ditandai sebagai ciri phishing",
            key,
          };
        }),
      );
    } else {
      renderTimeline([
        {
          title: "Peluang phishing tinggi",
          desc: "Model menilai pola link ini sebagai phishing.",
        },
      ]);
    }
    return;
  }

  if (data.risk_level === "MEDIUM") {
    setHeroTone("warning");
    els.verdictTitle.textContent = "Hati-hati";
    els.heroTitle.textContent = "Risiko sedang";
    els.heroCopy.textContent =
      "Ada pola yang janggal. Cek lagi domainnya sebelum login.";
    els.statusSquircle.innerHTML = ICONS.danger;
    els.sectionLabel.textContent =
      suspicious.length > 0
        ? `CIRI MENCURIGAKAN (${suspicious.length})`
        : "SECURITY CHECKS";

    const items =
      suspicious.length > 0
        ? suspicious.map((key) => {
            const info = FEATURE_INFO[key];
            return {
              title: info ? info.title : key.replace(/_/g, " "),
              desc: info ? info.desc : "Ditandai sebagai ciri mencurigakan",
              key,
            };
          })
        : [
            {
              title: "Skor risiko sedang",
              desc: `${counts.safe} aman · ${counts.warning} netral · ${counts.suspicious} mencurigakan`,
            },
          ];
    renderTimeline(items);
    return;
  }

  // Legitimate / Safe state
  setHeroTone("safe");
  els.verdictTitle.textContent = "Aman!";
  els.heroTitle.textContent = "Bukan umpan phishing";
  els.heroCopy.textContent =
    "Puffi nggak menemukan tanda phishing. Aman untuk dibuka.";
  els.statusSquircle.innerHTML = ICONS.safe;
  els.sectionLabel.textContent = "HASIL PEMERIKSAAN";

  const hasSslIssue = suspicious.includes("sslfinal_state");
  renderTimeline([
    {
      title: "Sertifikat & identitas domain",
      desc: hasSslIssue
        ? "Domain terlihat bersih · sertifikat belum bisa dicek"
        : "Sertifikat tepercaya · domain bersih",
    },
    {
      title: "Susunan URL",
      desc: "Tanpa alamat IP, penyingkat link, atau kata palsu",
    },
    {
      title: "Analisis model ML",
      desc: `${counts.safe} ciri aman · ${counts.suspicious} ciri mencurigakan`,
    },
  ]);
}

function renderApiError(url) {
  els.rescanBtn.disabled = false;
  els.rescanBtn.classList.remove("is-loading");
  setHeroTone("danger");

  els.domain.textContent = extractHostname(url);
  els.verdictTitle.textContent = "Server mati";
  els.heroTitle.textContent = "Puffi belum bisa memeriksa";
  els.heroScore.textContent = "Offline";
  els.heroCopy.textContent =
    "Gagal menghubungi API Hugging Face Space. Cek koneksi internet lalu klik Cek ulang.";
  els.heroUrl.textContent = url || API_URL;
  els.statusSquircle.innerHTML = ICONS.error;
  els.sectionLabel.textContent = "CARA MEMPERBAIKI";

  renderTimeline([
    {
      title: "Cek koneksi internet",
      desc: "Pastikan browser terhubung ke internet dan Space tidak sedang sleep.",
    },
    {
      title: "Cek alamat API",
      desc: "Pastikan endpoint aktif di https://riizwnn-phising-detector-api.hf.space/predict.",
    },
  ]);
}

async function analyzeUrl(url) {
  if (!url) return;
  activeUrl = url.trim();

  if (isInternalBrowserUrl(activeUrl)) {
    renderInternalPageState(activeUrl);
    return;
  }

  setLoadingState(activeUrl);

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: activeUrl }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    if (data.error) {
      throw new Error(data.error);
    }

    renderResult(data);
  } catch (err) {
    console.error("Phishing Detector API error:", err);
    renderApiError(activeUrl);
  }
}

els.rescanBtn.addEventListener("click", async () => {
  const target = activeUrl || (await getCurrentTabUrl());
  analyzeUrl(target);
});

els.manualForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = els.manualInput.value.trim();
  if (!value) return;
  analyzeUrl(value);
  els.manualInput.value = "";
});

(async () => {
  const tabUrl = await getCurrentTabUrl();
  analyzeUrl(tabUrl);
})();
