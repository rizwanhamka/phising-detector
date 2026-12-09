const API_URL = "http://127.0.0.1:5001/predict";

const ICONS = {
  safe: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2L4 5.5V11.5C4 16.8 7.4 21.6 12 23C16.6 21.6 20 16.8 20 11.5V5.5L12 2Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12.2L11.2 14.4L15.5 9.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  danger: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9v4M12 17h.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  loading: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 3V6M12 18V21M4.93 4.93L7.05 7.05M16.95 16.95L19.07 19.07M3 12H6M18 12H21M4.93 19.07L7.05 16.95M16.95 7.05L19.07 4.93" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
};

const FEATURE_INFO = {
  having_ip_address: {
    title: "IP Address in Hostname",
    desc: "Uses a raw IP address instead of a registered domain",
  },
  url_length: {
    title: "Unusually Long URL",
    desc: "Excessive URL length often hides redirect parameters",
  },
  shortining_service: {
    title: "URL Shortener Detected",
    desc: "Shortened link masks the real destination address",
  },
  having_at_symbol: {
    title: "Contains @ Symbol",
    desc: "Browsers ignore text before @ to disguise the host",
  },
  double_slash_redirecting: {
    title: "Double-Slash Redirect",
    desc: "Unexpected // in path may redirect to another site",
  },
  prefix_suffix: {
    title: "Hyphenated Domain",
    desc: "Dash in domain name is commonly used to spoof brands",
  },
  having_sub_domain: {
    title: "Excessive Subdomains",
    desc: "Multiple nested subdomains mimic legitimate domains",
  },
  sslfinal_state: {
    title: "Unverified SSL Certificate",
    desc: "No trusted HTTPS certificate issuer could be verified",
  },
  https_token: {
    title: "Misleading HTTPS Token",
    desc: "Domain contains 'https' text to appear trustworthy",
  },
  request_url: {
    title: "Credential-Phishing Keywords",
    desc: "URL contains sensitive terms like login, verify, or banking",
  },
  abnormal_url: {
    title: "Abnormal URL Structure",
    desc: "Hostname does not match the expected URL format",
  },
  dnsrecord: {
    title: "Missing DNS Record",
    desc: "Domain could not be resolved via DNS lookup",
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
    return rawUrl || "Unknown URL";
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
  els.verdictTitle.textContent = "Scanning";
  els.heroTitle.textContent = "Analyzing URL";
  els.heroScore.textContent = "...";
  els.heroCopy.textContent =
    "Extracting URL features and running ML ensemble prediction.";
  els.heroUrl.textContent = url;
  els.statusSquircle.innerHTML = ICONS.loading;
  els.sectionLabel.textContent = "SECURITY CHECKS";

  renderTimeline([
    {
      title: "Inspecting URL & SSL",
      desc: "Checking hostname structure, DNS record, and certificate.",
    },
    {
      title: "Running ML Ensemble",
      desc: "Evaluating 30 features via Flask API on localhost:5001.",
    },
  ]);
}

function renderInternalPageState(url) {
  els.rescanBtn.disabled = false;
  els.rescanBtn.classList.remove("is-loading");
  setHeroTone("neutral");

  els.domain.textContent = "Browser page";
  els.verdictTitle.textContent = "Ready to Scan";
  els.heroTitle.textContent = "Internal Browser Page";
  els.heroScore.textContent = "—";
  els.heroCopy.textContent =
    "Open any website or type a URL below to check it for phishing signals.";
  els.heroUrl.textContent = url || "No active webpage";
  els.statusSquircle.innerHTML = ICONS.safe;
  els.sectionLabel.textContent = "HOW IT WORKS";

  renderTimeline([
    {
      title: "Automatic Tab Protection",
      desc: "Every website you visit is scanned automatically in real time.",
    },
    {
      title: "Manual URL Testing",
      desc: "Paste any suspicious link below to test without visiting it.",
    },
  ]);
}

function renderResult(data) {
  els.rescanBtn.disabled = false;
  els.rescanBtn.classList.remove("is-loading");

  const confidence =
    typeof data.confidence === "number" ? `${data.confidence.toFixed(1)}% risk` : "—";
  const suspicious = Array.isArray(data.suspicious_features)
    ? data.suspicious_features
    : [];
  const counts = data.feature_count || { safe: 0, warning: 0, suspicious: 0 };

  els.domain.textContent = extractHostname(data.url);
  els.heroUrl.textContent = data.url;
  els.heroScore.textContent = confidence;

  if (data.is_phishing || data.risk_level === "HIGH") {
    setHeroTone("danger");
    els.verdictTitle.textContent = "Phishing Risk";
    els.heroTitle.textContent = "High Risk Detected";
    els.heroCopy.textContent =
      "Do not enter passwords, OTPs, or payment details on this page.";
    els.statusSquircle.innerHTML = ICONS.danger;
    els.sectionLabel.textContent = `SUSPICIOUS SIGNALS (${suspicious.length})`;

    if (suspicious.length > 0) {
      renderTimeline(
        suspicious.map((key) => {
          const info = FEATURE_INFO[key];
          return {
            title: info ? info.title : key.replace(/_/g, " "),
            desc: info ? info.desc : "Flagged as a suspicious phishing indicator",
            key,
          };
        }),
      );
    } else {
      renderTimeline([
        {
          title: "High Phishing Probability",
          desc: "Ensemble model classified this URL pattern as phishing.",
        },
      ]);
    }
    return;
  }

  if (data.risk_level === "MEDIUM") {
    setHeroTone("warning");
    els.verdictTitle.textContent = "Use Caution";
    els.heroTitle.textContent = "Medium Risk";
    els.heroCopy.textContent =
      "Some unusual patterns were found. Verify the domain before signing in.";
    els.statusSquircle.innerHTML = ICONS.danger;
    els.sectionLabel.textContent =
      suspicious.length > 0
        ? `SUSPICIOUS SIGNALS (${suspicious.length})`
        : "SECURITY CHECKS";

    const items =
      suspicious.length > 0
        ? suspicious.map((key) => {
            const info = FEATURE_INFO[key];
            return {
              title: info ? info.title : key.replace(/_/g, " "),
              desc: info ? info.desc : "Flagged as a suspicious indicator",
              key,
            };
          })
        : [
            {
              title: "Moderate Risk Score",
              desc: `${counts.safe} safe · ${counts.warning} neutral · ${counts.suspicious} suspicious`,
            },
          ];
    renderTimeline(items);
    return;
  }

  // Legitimate / Safe state
  setHeroTone("safe");
  els.verdictTitle.textContent = "Safe Site";
  els.heroTitle.textContent = "Legitimate URL";
  els.heroCopy.textContent =
    "No phishing signals found. Safe to browse and interact with this page.";
  els.statusSquircle.innerHTML = ICONS.safe;
  els.sectionLabel.textContent = "SECURITY CHECKS";

  const hasSslIssue = suspicious.includes("sslfinal_state");
  renderTimeline([
    {
      title: "SSL & Domain Identity",
      desc: hasSslIssue
        ? "Hostname looks clean · SSL could not be verified locally"
        : "Trusted certificate · Clean hostname",
    },
    {
      title: "URL Structure",
      desc: "No IP host, shortener, or spoofed keywords",
    },
    {
      title: "ML Ensemble Analysis",
      desc: `${counts.safe} safe ${counts.safe === 1 ? "signal" : "signals"} · ${counts.suspicious} suspicious ${counts.suspicious === 1 ? "feature" : "features"}`,
    },
  ]);
}

function renderApiError(url) {
  els.rescanBtn.disabled = false;
  els.rescanBtn.classList.remove("is-loading");
  setHeroTone("danger");

  els.domain.textContent = extractHostname(url);
  els.verdictTitle.textContent = "API Offline";
  els.heroTitle.textContent = "Cannot Reach Flask Server";
  els.heroScore.textContent = "Offline";
  els.heroCopy.textContent =
    "Start the local Flask server (python app.py on port 5001), then click Rescan.";
  els.heroUrl.textContent = url || API_URL;
  els.statusSquircle.innerHTML = ICONS.danger;
  els.sectionLabel.textContent = "TROUBLESHOOTING";

  renderTimeline([
    {
      title: "Run Backend API",
      desc: "Execute python app.py inside the project virtual environment.",
    },
    {
      title: "Verify Endpoint",
      desc: "Ensure server is listening at http://127.0.0.1:5001/predict.",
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
