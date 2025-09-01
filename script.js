const ENDPOINT = "https://docs.google.com/spreadsheets/d/1gByqN7XJ6BW9mjccA4j_jJtp5e3mFZfJsWZPaoy4wWc/edit?gid=1068756211#gid=1068756211";

const state = {
  deviceId: null,
  name: "",
  centerAfdel: "",
  found: Array(24).fill(false),
  scanning: false,
  stream: null,
  detector: null,
  raf: 0
};

// ---- storage ----
function load() {
  const raw = localStorage.getItem("nissejagt_state_v1");
  if (!raw) return;
  try {
    const s = JSON.parse(raw);
    state.deviceId   = s.deviceId   || null;
    state.name       = s.name       || "";
    state.centerAfdel = s.centerAfdel || "";
    if (Array.isArray(s.found)) {
      state.found = s.found.slice(0, 24).concat(Array(24).fill(false)).slice(0, 24);
    }
  } catch {}
}

function save() {
  localStorage.setItem(
    "nissejagt_state_v1",
    JSON.stringify({
      deviceId:   state.deviceId,
      name:       state.name,
      centerAfdel: state.centerAfdel,
      found:      state.found
    })
  );
}

function ensureDeviceId() {
  if (!state.deviceId) {
    state.deviceId =
      crypto?.randomUUID?.() ||
      (Math.random().toString(36).slice(2) + Date.now().toString(36));
    save();
  }
}

// ---- UI refs ----
const userBadge     = document.getElementById("userBadge");
const loginView     = document.getElementById("loginView");
const homeView      = document.getElementById("homeView");
const greeting      = document.getElementById("greeting");
const progressBar   = document.getElementById("progressBar");
const progressText  = document.getElementById("progressText");
const gridEl        = document.getElementById("grid");
const scanToggleBtn = document.getElementById("scanToggleBtn");
const syncBtn       = document.getElementById("syncBtn");
const logoutBtn     = document.getElementById("logoutBtn");
const video         = document.getElementById("video");
const overlay       = document.getElementById("overlay");
const ctx           = overlay.getContext("2d");

// ---- login / logout ----
document.getElementById("loginBtn").addEventListener("click", () => {
  const name        = document.getElementById("nameInput").value.trim();
  const centerAfdel = document.getElementById("centerInput").value.trim();
  if (!name || !centerAfdel) return;

  state.name        = name;
  state.centerAfdel = centerAfdel;

  ensureDeviceId();
  save();
  showHome();
});

logoutBtn.addEventListener("click", () => {
  stopScanner();
  state.name        = "";
  state.centerAfdel = "";
  state.found       = Array(24).fill(false);
  save();

  userBadge.textContent = "";
  loginView.classList.remove("hidden");
  homeView.classList.add("hidden");
});

// ---- navigation / rendering ----
scanToggleBtn.addEventListener("click", () => {
  if (state.scanning) stopScanner();
  else startScanner();
});

syncBtn.addEventListener("click", () => {
  // valgfrit – ikke nødvendigt til X’er pr. nisse
});

function showHome() {
  greeting.textContent = `Hej ${state.name} — Glædelig jul!`;
  userBadge.textContent = `${state.name} (${state.centerAfdel})`;

  loginView.classList.add("hidden");
  homeView.classList.remove("hidden");

  renderGrid();
  updateProgress();
}

function renderGrid() {
  gridEl.innerHTML = "";

  for (let i = 1; i <= 24; i++) {
    const ok = !!state.found[i - 1];
    const tile = document.createElement("div");
    tile.className = "tile" + (ok ? " ok" : "");
    tile.innerHTML = `
      <h4>NISSE${String(i).padStart(2, "0")}</h4>
      <div class="small">${ok ? "✅ Fundet" : "—"}</div>
    `;
    tile.addEventListener("click", () => {
      state.found[i - 1] = !state.found[i - 1];
      save();
      renderGrid();
      updateProgress();
      uploadState(i, state.found[i - 1]); // send X/blank for Nisse i
    });
    gridEl.appendChild(tile);
  }
}

function updateProgress() {
  const c = state.found.filter(Boolean).length;
  const pct = Math.round((c / 24) * 100);
  progressBar.style.width = pct + "%";
  progressText.textContent = `${c}/24`;
}

// ---- scanning ----
function supported() {
  return "BarcodeDetector" in window;
}

function parseCode(raw) {
  const up = String(raw).toUpperCase();
  try {
    const u = new URL(up);
    const q =
      u.searchParams.get("elf") ||
      u.searchParams.get("NISSE") ||
      u.searchParams.get("ELF");
    if (q) {
      const m = q.match(/(\d{1,2})/);
      if (m) return parseInt(m[1], 10);
    }
  } catch {}

  let m = up.match(/(NISSE|ELF)[-_]?(\d{1,2})/);
  if (m) return parseInt(m[2], 10);

  const digits = up.replace(/\D+/g, "");
  if (digits) return parseInt(digits, 10);

  return null;
}

let lastScan = 0;

async function startScanner() {
  if (!supported()) {
    alert("Din browser understøtter ikke BarcodeDetector. Brug Chrome på Android, eller markér manuelt ved at trykke på felterne.");
    return;
  }

  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" }
    });
    video.srcObject = state.stream;
    await video.play();

    overlay.width  = video.videoWidth  || 640;
    overlay.height = video.videoHeight || 480;

    state.detector = new BarcodeDetector({ formats: ["qr_code"] });
    state.scanning = true;

    scanToggleBtn.textContent = "Stop scanning";
    document.getElementById("scanner").classList.remove("hidden");

    loop();
  } catch (e) {
    console.error(e);
    alert("Kunne ikke starte kamera. Tjek tilladelser/HTTPS.");
  }
}

function stopScanner() {
  state.scanning = false;
  scanToggleBtn.textContent = "Start scanning";
  document.getElementById("scanner").classList.add("hidden");

  if (state.raf) cancelAnimationFrame(state.raf);
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  ctx.clearRect(0, 0, overlay.width, overlay.height);
}

async function loop() {
  if (!state.scanning) return;

  try {
    const codes = await state.detector.detect(video);
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    if (codes && codes.length > 0) {
      const c   = codes[0];
      const box = c.boundingBox;

      if (box) {
        ctx.strokeStyle = "#d32f2f";
        ctx.lineWidth = 3;
        ctx.strokeRect(box.x, box.y, box.width, box.height);
      }

      const now = Date.now();
      if (now - lastScan > 1000) {
        lastScan = now;
        const id = parseCode(c.rawValue);

        if (id && id >= 1 && id <= 24) {
          if (!state.found[id - 1]) {
            state.found[id - 1] = true;
            save();
            renderGrid();
            updateProgress();
          }
          uploadState(id, true); // sæt X ved scan
        }
      }
    }
  } catch {
    // ignorer midlertidige fejl
  }

  state.raf = requestAnimationFrame(loop);
}

// ---- backend-kald (X / blank pr. nisse) ----
async function uploadState(codeNumber, isFound) {
  if (!ENDPOINT || ENDPOINT.includes("docs.google.com")) {
    console.warn("ENDPOINT skal være din Apps Script Web App URL, ikke selve Sheets-URL'en.");
    return;
  }

  ensureDeviceId();

  const payload = {
    name:        state.name,
    centerAfdel: state.centerAfdel,
    codeNumber:  codeNumber,  // 1..24
    isFound:     !!isFound    // true = skriv "X", false = slet
  };

  try {
    await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch (e) {
    console.warn("Sync fejl:", e);
  }
}

// ---- boot ----
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("service-worker.js").catch(() => {});
}

load();
ensureDeviceId();
if (state.name && state.centerAfdel) {
  showHome();
} else {
  loginView.classList.remove("hidden");
}