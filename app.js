const STORAGE_KEY = "filament_tracker_spools_v1";

let spools = loadSpools();
let activeDeductId = null;

const spoolForm = document.getElementById("spoolForm");
const spoolsList = document.getElementById("spoolsList");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const filterMaterial = document.getElementById("filterMaterial");
const sortBy = document.getElementById("sortBy");

const statTotalSpools = document.getElementById("statTotalSpools");
const statTotalWeight = document.getElementById("statTotalWeight");
const statLowSpools = document.getElementById("statLowSpools");

const deductDialog = document.getElementById("deductDialog");
const deductForm = document.getElementById("deductForm");
const deductSpoolTitle = document.getElementById("deductSpoolTitle");
const deductAmount = document.getElementById("deductAmount");
const cancelDeductBtn = document.getElementById("cancelDeductBtn");

const exportBtn = document.getElementById("exportBtn");
const importInput = document.getElementById("importInput");

function loadSpools() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : getInitialDemoData();
  } catch {
    return [];
  }
}

function saveSpools() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(spools));
}

function getInitialDemoData() {
  return [
    {
      id: crypto.randomUUID(),
      brand: "Bestfilament",
      material: "PETG",
      colorName: "Черный",
      colorHex: "#1f2937",
      initialWeight: 1000,
      remainingWeight: 740,
      tempNozzle: "235",
      tempBed: "75",
      notes: "Основной для функциональных деталей",
      createdAt: Date.now() - 100000
    },
    {
      id: crypto.randomUUID(),
      brand: "eSUN",
      material: "PLA",
      colorName: "Белый",
      colorHex: "#f8fafc",
      initialWeight: 1000,
      remainingWeight: 165,
      tempNozzle: "210",
      tempBed: "60",
      notes: "Почти закончился, заказать новую",
      createdAt: Date.now()
    }
  ];
}

function updateStats() {
  const totalCount = spools.length;
  const totalGrams = spools.reduce((acc, s) => acc + Number(s.remainingWeight || 0), 0);
  const lowCount = spools.filter((s) => Number(s.remainingWeight) < 200).length;

  statTotalSpools.textContent = totalCount;
  statTotalWeight.textContent = `${totalGrams} г`;
  statLowSpools.textContent = lowCount;
}

function getFilteredSpools() {
  const query = searchInput.value.trim().toLowerCase();
  const mat = filterMaterial.value;
  const sort = sortBy.value;

  let filtered = spools.filter((s) => {
    const matchesMat = mat === "ALL" || s.material === mat;
    const haystack = `${s.brand} ${s.colorName} ${s.material} ${s.notes || ""}`.toLowerCase();
    const matchesQuery = !query || haystack.includes(query);
    return matchesMat && matchesQuery;
  });

  filtered.sort((a, b) => {
    if (sort === "weightAsc") return a.remainingWeight - b.remainingWeight;
    if (sort === "weightDesc") return b.remainingWeight - a.remainingWeight;
    if (sort === "brand") return a.brand.localeCompare(b.brand, "ru");
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  return filtered;
}

function render() {
  updateStats();
  const items = getFilteredSpools();
  spoolsList.innerHTML = "";

  if (items.length === 0) {
    emptyState.hidden = false;
    return;
  }
  emptyState.hidden = true;

  items.forEach((spool) => {
    const pct = Math.max(0, Math.min(100, Math.round((spool.remainingWeight / spool.initialWeight) * 100)));
    let barClass = "progress-bar";
    if (pct <= 15) barClass += " progress-bar--critical";
    else if (pct <= 30) barClass += " progress-bar--low";

    const card = document.createElement("article");
    card.className = "spool-card";
    card.innerHTML = `
      <div class="spool-card__header">
        <span class="swatch" style="background-color: ${escapeHtml(spool.colorHex)}"></span>
        <div>
          <div class="spool-card__title">${escapeHtml(spool.brand)} — ${escapeHtml(spool.colorName)}</div>
          <span class="badge">${escapeHtml(spool.material)}</span>
        </div>
      </div>

      <div>
        <div style="display:flex; justify-content:space-between; font-size:0.9rem; margin-bottom:4px;">
          <span>Остаток: <strong>${spool.remainingWeight} г</strong> из ${spool.initialWeight} г</span>
          <span>${pct}%</span>
        </div>
        <div class="progress-wrap">
          <div class="${barClass}" style="width: ${pct}%"></div>
        </div>
      </div>

      <div class="spool-card__meta">
        ${spool.tempNozzle || spool.tempBed ? `<span>Температура: сопло ${escapeHtml(spool.tempNozzle || "—")}°C / стол ${escapeHtml(spool.tempBed || "—")}°C</span>` : ""}
        ${spool.notes ? `<span>Заметка: ${escapeHtml(spool.notes)}</span>` : ""}
      </div>

      <div class="spool-card__actions">
        <button class="btn btn--primary btn--sm" data-action="deduct" data-id="${spool.id}">Списать расход</button>
        <button class="btn btn--danger btn--sm" data-action="delete" data-id="${spool.id}">Удалить</button>
      </div>
    `;
    spoolsList.appendChild(card);
  });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

spoolForm.addEventListener("submit", (e) => {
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
    createdAt: Date.now()
  };

  spools.unshift(newSpool);
  saveSpools();
  spoolForm.reset();
  document.getElementById("initialWeight").value = "1000";
  document.getElementById("remainingWeight").value = "1000";
  document.getElementById("colorHex").value = "#2563eb";
  render();
});

spoolsList.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;

  const id = btn.dataset.id;
  const action = btn.dataset.action;
  const spool = spools.find((s) => s.id === id);
  if (!spool) return;

  if (action === "delete") {
    if (confirm(`Удалить катушку ${spool.brand} (${spool.colorName})?`)) {
      spools = spools.filter((s) => s.id !== id);
      saveSpools();
      render();
    }
  } else if (action === "deduct") {
    activeDeductId = id;
    deductSpoolTitle.textContent = `${spool.brand} ${spool.material} (${spool.colorName}) — доступно ${spool.remainingWeight} г`;
    deductAmount.value = "";
    deductAmount.max = spool.remainingWeight;
    deductDialog.showModal();
  }
});

deductForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const amount = Number(deductAmount.value);
  const spool = spools.find((s) => s.id === activeDeductId);
  if (spool && amount > 0) {
    spool.remainingWeight = Math.max(0, spool.remainingWeight - amount);
    saveSpools();
    render();
  }
  deductDialog.close();
});

cancelDeductBtn.addEventListener("click", () => {
  deductDialog.close();
});

searchInput.addEventListener("input", render);
filterMaterial.addEventListener("change", render);
sortBy.addEventListener("change", render);

exportBtn.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(spools, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `filament-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

importInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (Array.isArray(parsed)) {
        spools = parsed;
        saveSpools();
        render();
      } else {
        alert("Неверный формат файла резервной копии.");
      }
    } catch {
      alert("Ошибка чтения JSON-файла.");
    }
    importInput.value = "";
  };
  reader.readAsText(file);
});

render();
