	// ==========================================
// НАСТРОЙКИ SUPABASE
// ==========================================
const SUPABASE_URL = "https://awdruhgpqdhxaxkvstui.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_zYrA-fvzyMl_5CBdOXDBXw_0TGQgSc9";

const LOCAL_STORAGE_KEY = "filament_tracker_spools_v1";
const THEME_STORAGE_KEY = "filament_tracker_theme";

// ==========================================
// РЕГИСТРАЦИЯ PWA (SERVICE WORKER И КНОПКА УСТАНОВКИ)
// ==========================================
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW registration failed:", err);
    });
  });
}

let deferredInstallPrompt = null;
const installPwaBtn = document.getElementById("installPwaBtn");

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installPwaBtn) {
    installPwaBtn.classList.remove("hidden");
  }
});

if (installPwaBtn) {
  installPwaBtn.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === "accepted") {
      installPwaBtn.classList.add("hidden");
    }
    deferredInstallPrompt = null;
  });
}

window.addEventListener("appinstalled", () => {
  if (installPwaBtn) installPwaBtn.classList.add("hidden");
  deferredInstallPrompt = null;
});

// ==========================================
// УПРАВЛЕНИЕ ТЕМОЙ (СВЕТЛАЯ / ТЕМНАЯ)
// ==========================================
const themeToggleBtn = document.getElementById("themeToggleBtn");

function applyTheme(theme) {
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (theme === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
    themeToggleBtn.textContent = "☀️";
    themeToggleBtn.title = "Включить светлую тему";
    if (metaTheme) metaTheme.setAttribute("content", "#1e293b");
  } else {
    document.documentElement.removeAttribute("data-theme");
    themeToggleBtn.textContent = "🌙";
    themeToggleBtn.title = "Включить темную тему";
    if (metaTheme) metaTheme.setAttribute("content", "#2563eb");
  }
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}

const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
if (savedTheme) {
  applyTheme(savedTheme);
} else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
  applyTheme("dark");
} else {
  applyTheme("light");
}

themeToggleBtn.addEventListener("click", () => {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  applyTheme(isDark ? "light" : "dark");
});

// ==========================================
// SUPABASE И ЛОГИКА УЧЕТА КАТУШЕК
// ==========================================
let supabaseClient = null;
let currentUser = null;
let spools = [];

if (
  window.supabase &&
  SUPABASE_URL.startsWith("https://") &&
  SUPABASE_ANON_KEY &&
  !SUPABASE_ANON_KEY.includes("ВСТАВЬТЕ_СЮДА")
) {
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

const form = document.getElementById("addSpoolForm");
const spoolsGrid = document.getElementById("spoolsGrid");
const searchInput = document.getElementById("searchInput");
const filterMaterial = document.getElementById("filterMaterial");
const sortSelect = document.getElementById("sortSelect");

const syncStatusEl = document.getElementById("syncStatus");
const authOpenBtn = document.getElementById("authOpenBtn");

// Модалка списания
const consumeModal = document.getElementById("consumeModal");
const consumeForm = document.getElementById("consumeForm");
const modalSpoolTitle = document.getElementById("modalSpoolTitle");
const consumeSpoolId = document.getElementById("consumeSpoolId");
const gramsUsedInput = document.getElementById("gramsUsed");

// Модалка авторизации
const authModal = document.getElementById("authModal");
const authForm = document.getElementById("authForm");
const loggedInBox = document.getElementById("loggedInBox");
const userEmailDisplay = document.getElementById("userEmailDisplay");
const authError = document.getElementById("authError");

function setSyncBadge(state, text) {
  syncStatusEl.className = "sync-badge " + state;
  syncStatusEl.textContent = text;
}

function loadLocalSpools() {
  const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

function saveLocalSpools() {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(spools));
}

async function loadSpools() {
  if (supabaseClient && currentUser) {
    setSyncBadge("syncing", "Синхронизация...");
    const { data, error } = await supabaseClient
      .from("spools")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Ошибка загрузки из Supabase:", error);
      setSyncBadge("offline", "Ошибка облака");
      spools = loadLocalSpools();
    } else {
      spools = data.map((row) => ({
        id: row.id,
        brand: row.brand,
        material: row.material,
        colorName: row.color_name,
        colorHex: row.color_hex,
        initialWeight: row.initial_weight,
        remainingWeight: row.remaining_weight,
        tempNozzle: row.temp_nozzle || "",
        tempBed: row.temp_bed || "",
        notes: row.notes || "",
        createdAt: new Date(row.created_at).getTime(),
      }));
      saveLocalSpools();
      setSyncBadge("online", "Облако подключено");
    }
  } else {
    spools = loadLocalSpools();
    setSyncBadge("offline", supabaseClient ? "Не выполнен вход" : "Локальный режим");
  }
  render();
}

function updateStats() {
  document.getElementById("statSpools").textContent = spools.length;

  const totalGrams = spools.reduce((acc, s) => acc + Number(s.remainingWeight), 0);
  document.getElementById("statTotalWeight").textContent =
    totalGrams >= 1000 ? `${(totalGrams / 1000).toFixed(2)} кг` : `${totalGrams} г`;

  const lowCount = spools.filter((s) => s.remainingWeight > 0 && s.remainingWeight < 200).length;
  document.getElementById("statLowSpools").textContent = lowCount;

  if (spools.length === 0) {
    document.getElementById("statTopMaterial").textContent = "—";
    return;
  }

  const counts = {};
  spools.forEach((s) => {
    counts[s.material] = (counts[s.material] || 0) + 1;
  });
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  document.getElementById("statTopMaterial").textContent = top;
}

function getFilteredSpools() {
  const query = searchInput.value.trim().toLowerCase();
  const mat = filterMaterial.value;
  const sort = sortSelect.value;

  let list = spools.filter((s) => {
    const matchesMat = mat === "ALL" || s.material === mat;
    const matchesQuery =
      s.brand.toLowerCase().includes(query) ||
      s.colorName.toLowerCase().includes(query) ||
      (s.notes && s.notes.toLowerCase().includes(query));
    return matchesMat && matchesQuery;
  });

  if (sort === "weightAsc") {
    list.sort((a, b) => a.remainingWeight - b.remainingWeight);
  } else if (sort === "weightDesc") {
    list.sort((a, b) => b.remainingWeight - a.remainingWeight);
  } else if (sort === "brand") {
    list.sort((a, b) => a.brand.localeCompare(b.brand));
  } else {
    list.sort((a, b) => b.createdAt - a.createdAt);
  }

  return list;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function render() {
  updateStats();
  const list = getFilteredSpools();

  if (list.length === 0) {
    spoolsGrid.innerHTML = `<div class="empty-state">Катушки не найдены. Добавьте первую катушку через форму выше.</div>`;
    return;
  }

  spoolsGrid.innerHTML = list
    .map((s) => {
      const pct = Math.max(0, Math.min(100, Math.round((s.remainingWeight / s.initialWeight) * 100)));
      let barClass = "";
      if (pct <= 15) barClass = "critical";
      else if (pct <= 30) barClass = "low";

      return `
        <article class="spool-card">
          <div class="spool-header">
            <div class="spool-title-wrap">
              <span class="color-dot" style="background:${escapeHtml(s.colorHex)}"></span>
              <div>
                <div class="spool-brand">${escapeHtml(s.brand)}</div>
                <div class="spool-color-name">${escapeHtml(s.colorName)}</div>
              </div>
            </div>
            <span class="badge">${escapeHtml(s.material)}</span>
          </div>

          <div>
            <div class="weight-info">
              <span>Остаток: <strong>${s.remainingWeight} г</strong> из ${s.initialWeight} г</span>
              <span>${pct}%</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${barClass}" style="width:${pct}%"></div>
            </div>
          </div>

          <div class="spool-meta">
            ${s.tempNozzle ? `<span>🌡 Сопло: ${escapeHtml(s.tempNozzle)}°C</span>` : ""}
            ${s.tempBed ? `<span>🛏 Стол: ${escapeHtml(s.tempBed)}°C</span>` : ""}
          </div>

          ${s.notes ? `<div class="spool-notes">${escapeHtml(s.notes)}</div>` : ""}

          <div class="spool-actions">
            <button class="btn btn-primary" onclick="openConsumeModal('${s.id}')">Списать расход</button>
            <button class="btn btn-danger" onclick="deleteSpool('${s.id}')">Удалить</button>
          </div>
        </article>
      `;
    })
    .join("");
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const initialWeight = Number(document.getElementById("initialWeight").value);
  const remainingWeight = Number(document.getElementById("remainingWeight").value);

  const newSpool = {
    id: crypto.randomUUID(),
    brand: document.getElementById("brand").value.trim(),
    material: document.getElementById("material").value,
    colorName: document.getElementById("colorName").value.trim(),
    colorHex: document.getElementById("colorHex").value,
    initialWeight,
    remainingWeight: Math.min(remainingWeight, initialWeight),
    tempNozzle: document.getElementById("tempNozzle").value.trim(),
    tempBed: document.getElementById("tempBed").value.trim(),
    notes: document.getElementById("notes").value.trim(),
    createdAt: Date.now(),
  };

  if (supabaseClient && currentUser) {
    setSyncBadge("syncing", "Сохранение...");
    const { data, error } = await supabaseClient
      .from("spools")
      .insert([
        {
          user_id: currentUser.id,
          brand: newSpool.brand,
          material: newSpool.material,
          color_name: newSpool.colorName,
          color_hex: newSpool.colorHex,
          initial_weight: newSpool.initialWeight,
          remaining_weight: newSpool.remainingWeight,
          temp_nozzle: newSpool.tempNozzle,
          temp_bed: newSpool.tempBed,
          notes: newSpool.notes,
        },
      ])
      .select()
      .single();

    if (error) {
      alert("Ошибка сохранения в облако: " + error.message);
      setSyncBadge("offline", "Ошибка сохранения");
      return;
    }
    newSpool.id = data.id;
    setSyncBadge("online", "Облако подключено");
  }

  spools.unshift(newSpool);
  saveLocalSpools();
  form.reset();
  document.getElementById("initialWeight").value = 1000;
  document.getElementById("remainingWeight").value = 1000;
  document.getElementById("colorHex").value = "#2563eb";
  render();
});

window.deleteSpool = async function (id) {
  if (!confirm("Удалить эту катушку из базы?")) return;

  if (supabaseClient && currentUser) {
    setSyncBadge("syncing", "Удаление...");
    const { error } = await supabaseClient.from("spools").delete().eq("id", id);
    if (error) {
      alert("Ошибка удаления в облаке: " + error.message);
      setSyncBadge("offline", "Ошибка облака");
      return;
    }
    setSyncBadge("online", "Облако подключено");
  }

  spools = spools.filter((s) => s.id !== id);
  saveLocalSpools();
  render();
};

window.openConsumeModal = function (id) {
  const spool = spools.find((s) => s.id === id);
  if (!spool) return;

  consumeSpoolId.value = id;
  modalSpoolTitle.textContent = `${spool.brand} — ${spool.colorName} (${spool.material}). Остаток: ${spool.remainingWeight} г`;
  gramsUsedInput.value = "";
  consumeModal.classList.remove("hidden");
  gramsUsedInput.focus();
};

function closeConsumeModal() {
  consumeModal.classList.add("hidden");
}

document.getElementById("cancelModalBtn").addEventListener("click", closeConsumeModal);
document.getElementById("closeModalBackdrop").addEventListener("click", closeConsumeModal);

consumeForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = consumeSpoolId.value;
  const used = Number(gramsUsedInput.value);

  const spool = spools.find((s) => s.id === id);
  if (spool && used > 0) {
    const updatedWeight = Math.max(0, spool.remainingWeight - used);

    if (supabaseClient && currentUser) {
      setSyncBadge("syncing", "Обновление...");
      const { error } = await supabaseClient
        .from("spools")
        .update({ remaining_weight: updatedWeight })
        .eq("id", id);

      if (error) {
        alert("Ошибка обновления в облаке: " + error.message);
        setSyncBadge("offline", "Ошибка облака");
        return;
      }
      setSyncBadge("online", "Облако подключено");
    }

    spool.remainingWeight = updatedWeight;
    saveLocalSpools();
    render();
  }
  closeConsumeModal();
});

document.getElementById("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(spools, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `filament-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("importInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const imported = JSON.parse(event.target.result);
      if (!Array.isArray(imported)) throw new Error("Неверный формат");

      if (supabaseClient && currentUser) {
        if (!confirm(`Загрузить ${imported.length} катушек из файла в облачную базу?`)) return;
        setSyncBadge("syncing", "Импорт в облако...");
        const rows = imported.map((s) => ({
          user_id: currentUser.id,
          brand: s.brand || "Без бренда",
          material: s.material || "PLA",
          color_name: s.colorName || "Без цвета",
          color_hex: s.colorHex || "#2563eb",
          initial_weight: Number(s.initialWeight) || 1000,
          remaining_weight: Number(s.remainingWeight) || 0,
          temp_nozzle: s.tempNozzle || "",
          temp_bed: s.tempBed || "",
          notes: s.notes || "",
        }));
        const { error } = await supabaseClient.from("spools").insert(rows);
        if (error) throw error;
        await loadSpools();
      } else {
        spools = imported;
        saveLocalSpools();
        render();
      }
      alert("База успешно импортирована!");
    } catch (err) {
      alert("Ошибка импорта: " + err.message);
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});

function openAuthModal() {
  authError.classList.add("hidden");
  if (!supabaseClient) {
    authError.textContent = "В файле app.js не указан SUPABASE_ANON_KEY!";
    authError.classList.remove("hidden");
  }

  if (currentUser) {
    authForm.classList.add("hidden");
    loggedInBox.classList.remove("hidden");
    userEmailDisplay.textContent = currentUser.email;
  } else {
    authForm.classList.remove("hidden");
    loggedInBox.classList.add("hidden");
  }
  authModal.classList.remove("hidden");
}

function closeAuthModal() {
  authModal.classList.add("hidden");
}

authOpenBtn.addEventListener("click", openAuthModal);
document.getElementById("cancelAuthBtn").addEventListener("click", closeAuthModal);
document.getElementById("closeAuthBackdrop").addEventListener("click", closeAuthModal);

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!supabaseClient) return;

  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;

  authError.classList.add("hidden");
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

  if (error) {
    authError.textContent = "Ошибка входа: " + error.message;
    authError.classList.remove("hidden");
    return;
  }

  currentUser = data.user;
  authOpenBtn.textContent = "Облако ✓";
  closeAuthModal();
  await loadSpools();
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  if (supabaseClient) {
    await supabaseClient.auth.signOut();
  }
  currentUser = null;
  authOpenBtn.textContent = "Войти / Облако";
  closeAuthModal();
  await loadSpools();
});

document.getElementById("syncNowBtn").addEventListener("click", async () => {
  closeAuthModal();
  await loadSpools();
});

searchInput.addEventListener("input", render);
filterMaterial.addEventListener("change", render);
sortSelect.addEventListener("change", render);

async function initApp() {
  if (supabaseClient) {
    const { data } = await supabaseClient.auth.getSession();
    if (data && data.session) {
      currentUser = data.session.user;
      authOpenBtn.textContent = "Облако ✓";
    }
  }
  await loadSpools();
}

initApp();
