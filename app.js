import {
  MEALS, NUTRIENTS, addRationals, calculateStreaks, createBackup, createEntry, divideRationals,
  calculateNutrients, createFood, createProfile, dateToISO, formatRational, parseDecimal, removeProfile, sumEntries,
  updateEntry, updateProfileGoals, updateProfileName, validateBackup, zeroRational
} from "./core.js";

const TITLES = { diary: "Дневник", foods: "Продукты", history: "История", stats: "Статистика", settings: "Настройки" };
const NUTRIENT_LABELS = { calories: "Калории", protein: "Белки", carbs: "Углеводы", fat: "Жиры" };
const PRODUCT_NUTRIENT_ORDER = ["calories", "protein", "fat", "carbs"];
const ICONS = {
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4 4"/>',
  edit: '<path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m3 4v5m6-5v5"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/>',
  arrowLeft: '<path d="m14 18-6-6 6-6"/>',
  arrowRight: '<path d="m10 18 6-6-6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  trend: '<path d="m4 16 5-5 4 3 7-8"/><path d="M14 6h6v6"/>',
  leaf: '<path d="M20 4c-9 0-15 3-15 10a6 6 0 0 0 6 6c7 0 9-7 9-16Z"/><path d="M4 21c3-5 6-8 12-11"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 12 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>'
};
const database = await openDatabase();
const state = {
  profiles: await readAll("profiles"),
  activeId: null,
  route: "diary",
  date: dateToISO(new Date()),
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  statsRange: 7,
  installPrompt: null,
  pendingEntryMeal: null,
  saveQueue: Promise.resolve()
};

if (!state.profiles.length) {
  const profile = createProfile();
  state.profiles.push(profile);
  await write("profiles", profile);
}
const activeMeta = await read("meta", "activeProfileId");
state.activeId = state.profiles.some((profile) => profile.id === activeMeta?.value)
  ? activeMeta.value : state.profiles[0].id;
await write("meta", { key: "activeProfileId", value: state.activeId });
applyTheme();
render();

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Не удалось включить офлайн-режим", error));
}
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.installPrompt = event;
  document.querySelector("[data-install]")?.removeAttribute("hidden");
});

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("moy-ratsion", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("profiles", { keyPath: "id" });
      request.result.createObjectStore("meta", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readAll(store) {
  return requestPromise(database.transaction(store, "readonly").objectStore(store).getAll());
}

function read(store, key) {
  return requestPromise(database.transaction(store, "readonly").objectStore(store).get(key));
}

function write(store, value) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Не удалось сохранить данные"));
  });
}

function requestPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function profile() {
  return state.profiles.find((item) => item.id === state.activeId);
}

function persist() {
  const snapshot = JSON.parse(JSON.stringify(profile()));
  state.saveQueue = state.saveQueue.catch(() => {}).then(() => write("profiles", snapshot));
  state.saveQueue.catch((error) => showToast(`Не удалось сохранить: ${error.message}`));
  return state.saveQueue;
}

function applyTheme() {
  const theme = profile()?.settings?.theme || "system";
  document.documentElement.dataset.theme = theme;
}

function today() {
  return dateToISO(new Date());
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function formatDate(value, options = { day: "numeric", month: "long", year: "numeric" }) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", options).format(new Date(year, month - 1, day));
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.querySelector(".toast-message").textContent = message;
  toast.classList.toggle("error", /не удалось|ошибка|проверьте/i.test(message));
  toast.classList.add("visible");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove("visible"), 3000);
}

function showDialog(content, title) {
  const dialog = document.querySelector("#dialog");
  if (!dialog.open && !state.dialogReturnFocus) state.dialogReturnFocus = document.activeElement;
  const returnFocus = state.dialogReturnFocus;
  if (dialog.open) dialog.close();
  state.dialogReturnFocus = returnFocus;
  dialog.innerHTML = `<div class="dialog-head"><h2>${title}</h2><button class="icon-button" data-close aria-label="Закрыть">${icon("close", 17)}</button></div>${content}`;
  dialog.showModal();
  requestAnimationFrame(() => dialog.querySelector("input:not([type=hidden]), select, button")?.focus({ preventScroll: true }));
}

function closeDialog() {
  document.querySelector("#dialog").close();
  state.pendingEntryMeal = null;
}

document.querySelector("#dialog").addEventListener("cancel", () => {
  state.pendingEntryMeal = null;
});
document.querySelector("#dialog").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) closeDialog();
});
document.querySelector("#dialog").addEventListener("close", () => {
  if (document.querySelector("#dialog").open) return;
  if (state.dialogReturnFocus?.isConnected) state.dialogReturnFocus.focus({ preventScroll: true });
  state.dialogReturnFocus = null;
  state.pendingBackup = null;
});

function icon(name, size = 20) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

function nutrientValues(nutrients, size = 1) {
  return `<div class="nutrient-grid ${size === 2 ? "two" : ""}">${PRODUCT_NUTRIENT_ORDER.map((key) => `
    <div><span>${key === "calories" ? "Ккал" : NUTRIENT_LABELS[key]}</span><strong>${formatRational(nutrients[key], 2)}</strong></div>`).join("")}</div>`;
}

function entriesFor(date) {
  return profile().entries.filter((entry) => entry.date === date);
}

function render() {
  const date = new Date();
  const hour = date.getHours();
  const greeting = hour < 12 ? "Доброе утро" : hour < 18 ? "Добрый день" : "Добрый вечер";
  document.querySelector("#page-title").textContent = state.route === "diary"
    ? `${greeting}, ${profile().name}`
    : TITLES[state.route];
  document.querySelector("#today-label").textContent = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long", day: "numeric", month: "long"
  }).format(date);
  document.querySelector("#profile-button").innerHTML = `${icon("user", 18)}<span>${escapeHtml(profile().name)}</span>${icon("chevron", 16)}`;
  document.querySelector("#side-profile").innerHTML = `<button data-profiles><span class="avatar">${escapeHtml(profile().name.slice(0, 1).toUpperCase())}</span><span class="profile-copy"><strong>${escapeHtml(profile().name)}</strong><small>Личный профиль</small></span>${icon("chevron", 16)}</button>`;
  document.querySelectorAll("[data-route]").forEach((button) => {
    const active = button.dataset.route === state.route ||
      (button.closest(".bottom-nav") && state.route === "stats" && button.dataset.route === "settings");
    button.classList.toggle("active", active);
  });
  const renderers = { diary: renderDiary, foods: renderFoods, history: renderHistory, stats: renderStats, settings: renderSettings };
  document.querySelector("#content").innerHTML = renderers[state.route]();
}

function renderDiary() {
  const date = state.date;
  const p = profile();
  const entries = entriesFor(date);
  const totals = sumEntries(entries);
  const future = date > today();
  const isClosed = p.closedDays.includes(date);
  const criteria = p.settings.criteria;
  const calorieTotal = Number(totals.calories.n) / Number(totals.calories.d);
  const calorieGoal = decimalNumber(p.goals.calories);
  const calorieRatio = calorieGoal ? calorieTotal / calorieGoal * 100 : 0;
  const calorieProgress = Math.min(100, calorieRatio);
  const criterionMessage = calorieGoal && criteria.caloriesMinPercent !== "" && criteria.caloriesMaxPercent !== ""
    ? (() => {
      const percent = calorieRatio;
      const min = decimalNumber(criteria.caloriesMinPercent);
      const max = decimalNumber(criteria.caloriesMaxPercent);
      return percent < min ? "Ниже вашего диапазона" : percent > max ? "Выше вашего диапазона" : "В вашем диапазоне";
    })()
    : "Настройте цели и критерий дня";
  const streak = calculateStreaks(p.closedDays, today());
  const dateControl = `<div class="date-control"><button class="icon-button" data-date-step="-1" aria-label="Предыдущий день">${icon("arrowLeft", 18)}</button><button class="date-pill" data-date-open>${icon("calendar", 17)}<span>${formatDate(date, { day: "numeric", month: "short" })}</span></button><input id="diary-date" type="date" value="${date}" aria-label="Выбрать дату дневника"><button class="icon-button" data-date-step="1" aria-label="Следующий день">${icon("arrowRight", 18)}</button></div>`;
  const macros = [
    ["protein", "Белки", "protein"],
    ["fat", "Жиры", "fat"],
    ["carbs", "Углеводы", "carbs"]
  ].map(([key, label, color]) => {
    const target = decimalNumber(p.goals[key]);
    const actual = Number(totals[key].n) / Number(totals[key].d);
    const progress = target ? Math.min(100, actual / target * 100) : 0;
    return `<div class="macro-row ${color}"><div class="macro-copy"><span>${label}</span><strong>${formatRational(totals[key], 2)} <small>${target ? `/ ${escapeHtml(p.goals[key])} г` : "г"}</small></strong></div><div class="progress-track"><span style="width:${progress}%"></span></div>${target ? `<small class="macro-percent">${Math.round(actual / target * 100)}%</small>` : `<small class="macro-percent">Цель не задана</small>`}</div>`;
  }).join("");
  const summary = `<section class="overview-card" aria-label="Сводка за день">
    <div class="calorie-overview"><div class="section-kicker">${icon("spark", 15)}<span>КАЛОРИИ СЕГОДНЯ</span></div>
      <div class="calorie-main"><div class="calorie-number">${formatRational(totals.calories, 0)}<span>ккал</span></div>
        <div class="calorie-ring ${calorieGoal ? "" : "no-goal"}" style="--ring-value:${calorieProgress}%" role="img" aria-label="${formatRational(totals.calories, 0)} из ${calorieGoal ? escapeHtml(p.goals.calories) : "цель не задана"} килокалорий"><div><strong>${calorieGoal ? `${Math.round(calorieRatio)}%` : "—"}</strong><small>${calorieGoal ? "цели" : "нет цели"}</small></div></div>
      </div>
      <div class="calorie-caption">${calorieGoal ? `<span>из <strong>${escapeHtml(p.goals.calories)} ккал</strong></span>` : `<span class="goal-missing">Цель не задана · <button class="text-button" data-route="settings">Настроить</button></span>`}</div>
      <div class="progress-track calorie-track"><span style="width:${calorieProgress}%"></span></div>
    </div>
    <div class="overview-aside"><div class="streak-card"><span class="streak-flame" aria-hidden="true">🔥</span><div><strong>${streak.current} <small>${streak.current === 1 ? "день" : "дней"}</small></strong><span>Текущая серия · лучшая ${streak.best}</span></div><button class="icon-button streak-info" data-route="history" aria-label="Открыть историю">${icon("arrowRight", 17)}</button></div>
      <div class="macro-list">${macros}</div>
      <div class="day-status"><span class="status-dot ${isClosed ? "done" : ""}"></span><span>${future ? "Будущий день" : isClosed ? "День закрыт вручную" : criterionMessage}</span><button class="text-button" data-close-day ${future ? "disabled" : ""}>${future ? "" : isClosed ? "Открыть" : "Закрыть день"}</button></div>
    </div>
  </section>`;
  const mealGroups = MEALS.map(([key, label]) => {
    const mealEntries = entries.filter((entry) => entry.meal === key);
    const mealTotal = sumEntries(mealEntries);
    return `<section class="meal-group"><div class="meal-heading"><div class="meal-title"><span class="meal-marker ${key}"></span><h3>${label}</h3></div><div class="meal-heading-actions"><strong>${mealEntries.length ? `${formatRational(mealTotal.calories, 0)} <small>ккал</small>` : ""}</strong><button class="add-button" data-add-entry="${key}" aria-label="Добавить в раздел «${label}»">${icon("plus", 18)}</button></div></div>
      ${mealEntries.length ? `<div class="meal-entries">${mealEntries.map((entry) => `<article class="entry-row"><div class="entry-main"><strong>${escapeHtml(entry.name)}</strong><span>${escapeHtml(entry.amount)} ${escapeHtml(entry.unit)}</span></div><strong class="entry-calories">${formatRational(entry.nutrients.calories, 0)} <small>ккал</small></strong><div class="entry-actions"><button data-edit-entry="${escapeHtml(entry.id)}" aria-label="Изменить ${escapeHtml(entry.name)}">${icon("edit", 17)}</button><button data-delete-entry="${escapeHtml(entry.id)}" aria-label="Удалить ${escapeHtml(entry.name)}">${icon("trash", 17)}</button></div></article>`).join("")}</div>` : `<p class="meal-empty">Пока нет записей</p>`}
    </section>`;
  }).join("");
  const mealContent = entries.length
    ? `<section class="meal-list"><div class="meal-list-heading"><div><h2>Сегодняшнее питание</h2><p>${entries.length} ${entries.length === 1 ? "запись" : entries.length < 5 ? "записи" : "записей"} за день</p></div><button class="primary-button add-meal-button" data-add-entry="breakfast">${icon("plus", 18)}Добавить еду</button></div>${mealGroups}</section>`
    : `<section class="empty-diary"><div class="empty-illustration">${icon("leaf", 27)}</div><div><h2>Сегодня пока ничего нет</h2><p>Добавьте первую запись — дневник посчитает КБЖУ за вас.</p></div><button class="primary-button" data-add-entry="breakfast">${icon("plus", 18)}Добавить еду</button></section>`;
  return `<div class="page-toolbar diary-toolbar"><div><p class="eyebrow">ВАШ ДНЕВНОЙ РАЦИОН</p><h2>${date === today() ? "Сегодня" : formatDate(date)}</h2></div>${dateControl}</div>${summary}${mealContent}`;
}

function renderFoods() {
  const foods = profile().foods;
  const recent = profile().recentFoodIds.map((id) => foods.find((food) => food.id === id)).filter(Boolean);
  return `<div class="page-toolbar"><div><p class="eyebrow">ВАША БАЗА</p><h2>Мои продукты</h2><p class="muted">Пищевая ценность для выбранной базы — отдельно от съеденной порции.</p></div><button class="primary-button" data-add-food>${icon("plus", 18)}Новый продукт</button></div>
    <label class="search-box">${icon("search", 18)}<input id="food-search" type="search" placeholder="Найти продукт" autocomplete="off" aria-label="Поиск продуктов"></label>
    ${recent.length ? `<div class="recent-line"><span>Недавние:</span>${recent.slice(0, 5).map((food) => `<button class="chip" data-quick-food="${escapeHtml(food.id)}">${escapeHtml(food.name)}</button>`).join("")}</div>` : ""}
    <div id="food-list" class="food-list">${foodCards(foods)}</div>`;
}

function foodCards(foods) {
  return foods.length ? foods.map((food) => `<article class="food-card" data-food-card data-search="${escapeHtml(food.name.toLocaleLowerCase("ru"))}">
    <div class="food-heading"><div><span class="food-calories">${escapeHtml(food.nutrients.calories)} <small>ккал</small></span><h3>${escapeHtml(food.name)}</h3><span>на ${escapeHtml(food.baseAmount)} ${escapeHtml(food.unit)}</span></div><div class="entry-actions"><button data-edit-food="${escapeHtml(food.id)}" aria-label="Изменить ${escapeHtml(food.name)}">${icon("edit", 17)}</button><button data-delete-food="${escapeHtml(food.id)}" aria-label="Удалить ${escapeHtml(food.name)}">${icon("trash", 17)}</button></div></div>
    <div class="food-macros"><span>Б <b>${escapeHtml(food.nutrients.protein)} г</b></span><span>Ж <b>${escapeHtml(food.nutrients.fat)} г</b></span><span>У <b>${escapeHtml(food.nutrients.carbs)} г</b></span></div>
    <button class="text-button quick-add" data-quick-food="${escapeHtml(food.id)}">${icon("plus", 16)}Добавить в дневник</button></article>`).join("")
    : `<div class="empty-card"><div class="empty-illustration">${icon("leaf", 27)}</div><h3>Продуктов пока нет</h3><p>Создайте первый продукт с пищевой ценностью на выбранную базу.</p><button class="primary-button" data-add-food>${icon("plus", 18)}Создать продукт</button></div>`;
}

function renderHistory() {
  const p = profile();
  const year = state.month.getFullYear();
  const month = state.month.getMonth();
  const firstDay = new Date(year, month, 1);
  const offset = (firstDay.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const days = Array.from({ length: offset }, () => `<span class="calendar-blank"></span>`);
  for (let day = 1; day <= count; day++) {
    const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const future = date > today();
    const closed = p.closedDays.includes(date) && !future;
    const selected = date === state.date;
    const hasEntries = p.entries.some((entry) => entry.date === date);
    days.push(`<button class="calendar-day ${closed ? "closed" : ""} ${hasEntries ? "has-records" : ""} ${selected ? "selected" : ""} ${future ? "future" : ""}" data-select-date="${date}" aria-label="${formatDate(date)}${future ? ", будущий день" : closed ? ", день закрыт" : hasEntries ? ", есть записи" : ""}"><span>${day}</span>${closed ? `<i class="calendar-flame" aria-hidden="true">🔥</i>` : hasEntries ? `<i class="calendar-record" aria-hidden="true"></i>` : ""}</button>`);
  }
  const entries = entriesFor(state.date);
  const totals = sumEntries(entries);
  return `<div class="page-toolbar"><div><p class="eyebrow">КАЛЕНДАРЬ</p><h2>История питания</h2><p class="muted">Отмечайте дни вручную и возвращайтесь к записям.</p></div><div class="streak-stat"><span aria-hidden="true">🔥</span><b>${calculateStreaks(p.closedDays, today()).best}</b><span>лучшая серия · дней</span></div></div>
    <section class="card calendar"><div class="calendar-header"><button class="icon-button" data-month-step="-1" aria-label="Предыдущий месяц">${icon("arrowLeft", 18)}</button><h3>${new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(state.month)}</h3><button class="icon-button" data-month-step="1" aria-label="Следующий месяц">${icon("arrowRight", 18)}</button></div>
    <div class="calendar-grid weekdays">${["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day) => `<span>${day}</span>`).join("")}</div><div class="calendar-grid">${days.join("")}</div><div class="calendar-legend"><span><i class="legend-flame">🔥</i> День закрыт вручную</span><span><i class="calendar-record"></i> Есть записи</span></div></section>
    <section class="card history-day"><div class="history-heading"><div><span class="eyebrow">ВЫБРАННЫЙ ДЕНЬ</span><h3>${formatDate(state.date)}</h3></div><div class="copy-controls"><label>Скопировать в<input id="copy-target-date" type="date" value="${today()}"></label><button class="secondary-button" data-copy-day ${entries.length ? "" : "disabled"}>Скопировать записи</button></div></div>
    ${entries.length ? `<div class="history-total">${nutrientValues(totals)}</div>${entries.map((entry) => `<div class="history-entry"><span>${escapeHtml(entry.name)} · ${escapeHtml(entry.amount)} ${escapeHtml(entry.unit)}</span><b>${formatRational(entry.nutrients.calories, 2)} ккал</b></div>`).join("")}` : `<p class="muted">За этот день записей нет.</p>`}
    </section>`;
}

function renderStats() {
  const options = [7, 30, 90, 0];
  const entries = profile().entries;
  const end = new Date(`${today()}T12:00:00`);
  const days = options[state.statsRange === 0 ? 3 : options.indexOf(state.statsRange)] || 7;
  let dates = state.statsRange === 0
    ? [...new Set(entries.map((entry) => entry.date))].sort().filter((date) => date <= today())
    : Array.from({ length: days }, (_, index) => {
      const date = new Date(end);
      date.setDate(end.getDate() - (days - index - 1));
      return dateToISO(date);
    });
  let records = dates.map((date) => ({ date, totals: sumEntries(entries.filter((entry) => entry.date === date)) }));
  if (state.statsRange === 0) {
    const monthly = new Map();
    entries.filter((entry) => entry.date <= today()).forEach((entry) => {
      const month = entry.date.slice(0, 7);
      monthly.set(month, [...(monthly.get(month) || []), entry]);
    });
    records = [...monthly].sort(([left], [right]) => left.localeCompare(right))
      .map(([date, monthEntries]) => ({ date, totals: sumEntries(monthEntries) }));
  }
  const max = Math.max(state.statsRange === 0 ? 0 : decimalNumber(profile().goals.calories), ...records.map(({ totals }) => Number(formatRational(totals.calories, 0).replace(",", "."))), 1);
  const rangeLabel = state.statsRange === 0 ? "За всё время" : `Последние ${state.statsRange} дней`;
  const averageCalories = records.length
    ? divideRationals(records.reduce((sum, item) => addRationals(sum, item.totals.calories), zeroRational()), parseDecimal(String(records.length)))
    : zeroRational();
  const chart = records.length ? `<div class="chart-scroll"><div class="bar-chart">${records.map(({ date, totals }) => {
    const amount = Number(formatRational(totals.calories, 0).replace(",", "."));
    const height = amount ? Math.max(3, amount / max * 100) : 2;
    const label = state.statsRange === 0
      ? new Intl.DateTimeFormat("ru-RU", { month: "short", year: "2-digit" }).format(new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, 1))
      : formatDate(date, { day: "numeric", month: "short" });
    const fullLabel = state.statsRange === 0
      ? new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, 1))
      : formatDate(date);
    return `<div class="bar-column" title="${fullLabel}: ${formatRational(totals.calories)} ккал"><span>${amount ? formatRational(totals.calories, 0) : ""}</span><i style="height:${height}%"></i><small>${label}</small></div>`;
  }).join("")}</div></div>` : `<div class="empty-card"><h3>Пока нет данных</h3><p>Добавьте записи в дневник, чтобы увидеть статистику.</p></div>`;
  const totalsAll = sumEntries(entries.filter((entry) => entry.date <= today()));
  const rangeStart = state.statsRange === 0 ? "" : dateToISO(new Date(end.getFullYear(), end.getMonth(), end.getDate() - state.statsRange + 1));
  const closedInRange = profile().closedDays.filter((date) => date <= today() && (state.statsRange === 0 || date >= rangeStart)).length;
  const avgProtein = records.length
    ? divideRationals(records.reduce((sum, item) => addRationals(sum, item.totals.protein), zeroRational()), parseDecimal(String(records.length)))
    : zeroRational();
  const streaks = calculateStreaks(profile().closedDays, today());
  const averageLabel = state.statsRange === 0 ? "ккал за месяц" : "ккал в день";
  const chartTitle = state.statsRange === 0 ? "Калории по месяцам" : "Калории по дням";
  return `<div class="page-toolbar"><div><p class="eyebrow">ВАШИ ПРИВЫЧКИ</p><h2>Статистика</h2><p class="muted">Динамика питания профиля «${escapeHtml(profile().name)}».</p></div></div>
    <div class="range-tabs">${options.map((value, index) => `<button data-stats-range="${value}" class="${state.statsRange === value ? "active" : ""}">${["7 дней", "30 дней", "90 дней", "Всё время"][index]}</button>`).join("")}</div>
    <div class="stats-overview"><article class="stat-tile"><span>Средние калории</span><strong>${formatRational(averageCalories, 0)}</strong><small>ккал ${state.statsRange === 0 ? "за месяц" : "в день"}</small></article><article class="stat-tile protein"><span>Средний белок</span><strong>${formatRational(avgProtein, 0)}</strong><small>г ${state.statsRange === 0 ? "за месяц" : "в день"}</small></article><article class="stat-tile"><span>Закрыто дней</span><strong>${closedInRange}</strong><small>${rangeLabel.toLocaleLowerCase("ru")}</small></article><article class="stat-tile streak"><span>Текущая серия</span><strong>${streaks.current} <small>🔥</small></strong><small>Лучшая: ${streaks.best} дней</small></article></div>
    <section class="card chart-card"><div class="chart-heading"><div><span class="eyebrow">${rangeLabel.toLocaleUpperCase("ru")}</span><h3>${chartTitle}</h3></div><div class="average"><b>${formatRational(averageCalories, 0)}</b><span>${averageLabel}</span></div></div>${chart}<div class="chart-caption"><span><i></i> ${state.statsRange === 0 ? "Итого за месяц" : "Фактические калории"}</span><span>${state.statsRange === 0 ? "Все месяцы с записями" : `Цель: ${escapeHtml(profile().goals.calories || "не задана")} ккал`}</span></div></section>
    <section class="card"><span class="eyebrow">СУММАРНО ЗА ВСЁ ВРЕМЯ</span><h3 class="section-title">Учтённые нутриенты</h3>${nutrientValues(totalsAll, 2)}</section>`;
}

function renderSettings() {
  const p = profile();
  const criteria = p.settings.criteria;
  return `<div class="page-toolbar"><div><p class="eyebrow">ВАШИ ДАННЫЕ И ЦЕЛИ</p><h2>Настройки</h2></div><button class="secondary-button" data-profiles>${icon("user", 17)}Управление профилями</button></div>
    <section class="card settings-profile-row"><span class="avatar">${escapeHtml(p.name.slice(0, 1).toUpperCase())}</span><div><strong>${escapeHtml(p.name)}</strong><small>Данные хранятся на этом устройстве</small></div><button class="secondary-button" data-profiles>Изменить</button></section>
    <form id="goals-form" class="card settings-form"><span class="eyebrow">ЦЕЛИ НА ДЕНЬ</span><p class="muted">Задайте собственные значения. Приложение не рассчитывает цели автоматически.</p>
      <div class="form-grid">${NUTRIENTS.map((key) => `<label>${NUTRIENT_LABELS[key]}, ${key === "calories" ? "ккал" : "г"}<input name="${key}" inputmode="decimal" value="${escapeHtml(p.goals[key])}" required></label>`).join("")}</div>
      <div class="form-actions"><button class="primary-button">Сохранить цели</button></div>
    </form>
    <form id="criteria-form" class="card settings-form"><span class="eyebrow">КРИТЕРИЙ ДНЯ</span><h3 class="section-title">Диапазон калорий</h3><p class="muted">Личный ориентир для сравнения. На закрытие дня и серию влияет только ваше действие.</p>
      <div class="form-grid two-col"><label>Минимум от цели, %<input name="caloriesMinPercent" inputmode="decimal" value="${escapeHtml(criteria.caloriesMinPercent)}" required></label><label>Максимум от цели, %<input name="caloriesMaxPercent" inputmode="decimal" value="${escapeHtml(criteria.caloriesMaxPercent)}" required></label></div>
      <div class="form-actions"><button class="primary-button">Сохранить критерий</button></div>
    </form>
    <section class="card settings-form"><span class="eyebrow">ВНЕШНИЙ ВИД</span><label class="setting-row">Цветовая тема<select id="theme-select"><option value="system" ${(!p.settings.theme || p.settings.theme === "system") ? "selected" : ""}>Системная</option><option value="light" ${p.settings.theme === "light" ? "selected" : ""}>Светлая</option><option value="dark" ${p.settings.theme === "dark" ? "selected" : ""}>Тёмная</option></select></label>
      <button class="secondary-button" data-install ${state.installPrompt ? "" : "hidden"}>Установить приложение</button></section>
    <section class="card settings-form"><span class="eyebrow">РЕЗЕРВНАЯ КОПИЯ</span><h3 class="section-title">Не теряйте свои записи</h3><p class="muted">Копия содержит все профили, продукты, цели и историю. Храните файл в надёжном месте.</p>
      <div class="backup-actions"><button class="secondary-button" data-export-backup>Скачать JSON-копию</button><label class="secondary-button file-button">Восстановить из копии<input id="import-backup" type="file" accept=".json,application/json" hidden></label><button class="secondary-button" data-export-csv>Экспортировать CSV</button></div>
      <p class="fine-print">Экспорт CSV открывается в Excel, Numbers и LibreOffice. Файл XLSX без сторонних библиотек не создаётся.</p>
    </section>
    <section class="card settings-navigation"><button class="settings-link" data-route="stats"><span>${icon("trend", 19)}Статистика</span>${icon("arrowRight", 17)}</button><button class="settings-link" data-route="history"><span>${icon("calendar", 19)}Календарь и история</span>${icon("arrowRight", 17)}</button></section>
    <section class="card privacy-card"><span>${icon("leaf", 22)}</span><div><h3>Данные остаются у вас</h3><p>Приложение работает локально. Нет аккаунта, сервера, рекламы и платных функций. Регулярно сохраняйте резервную копию.</p></div></section>`;
}

function openFoodForm(foodId = "") {
  const food = profile().foods.find((item) => item.id === foodId);
  const value = (key, fallback = "") => escapeHtml(food ? food[key] : fallback);
  showDialog(`<form id="food-form" data-id="${escapeHtml(food?.id || "")}" class="dialog-form">
    <label>Название<input name="name" value="${value("name")}" maxlength="80" required autofocus></label>
    <section class="food-nutrition-section">
      <span class="eyebrow">ПИЩЕВАЯ ЦЕННОСТЬ ПРОДУКТА</span>
      <label class="base-amount-label">Пищевая ценность на
        <span class="base-amount-fields"><input name="baseAmount" inputmode="decimal" aria-label="Базовое количество" value="${value("baseAmount", "100")}" required><input name="unit" aria-label="Единица базы" value="${value("unit", "г")}" maxlength="12" required></span>
      </label>
      <p class="muted compact">Укажите значения именно для этой базы. Съеденное количество вы зададите отдельно в дневнике.</p>
    </section>
    <div class="form-grid">${PRODUCT_NUTRIENT_ORDER.map((key) => `<label>${key === "calories" ? "Калории, ккал" : `${NUTRIENT_LABELS[key]}, г`}<input name="${key}" inputmode="decimal" value="${escapeHtml(food?.nutrients[key] || "")}" required></label>`).join("")}</div>
    <div class="form-actions"><button type="button" class="secondary-button" data-close>Отмена</button><button class="primary-button">Сохранить продукт</button></div></form>`, food ? "Изменить продукт" : "Новый продукт");
  if (food) {
    const form = document.querySelector("#food-form");
    NUTRIENTS.forEach((key) => { form.elements[key].value = food.nutrients[key]; });
  }
}

function openEntryForm(meal, entryId = "") {
  const p = profile();
  const entry = p.entries.find((item) => item.id === entryId);
  if (entry && !p.foods.some((food) => food.id === entry.foodId)) {
    showToast("Исходный продукт отсутствует в базе: запись сохранена, но изменить её нельзя.");
    return;
  }
  if (!p.foods.length) {
    state.pendingEntryMeal = meal;
    openFoodForm();
    return;
  }
  const selectedFoodId = entry && p.foods.some((food) => food.id === entry.foodId) ? entry.foodId : p.foods[0].id;
  showDialog(`<form id="entry-form" data-id="${escapeHtml(entry?.id || "")}" data-meal="${entry?.meal || meal}" class="dialog-form">
    <label>Приём пищи<select name="meal">${MEALS.map(([key, label]) => `<option value="${key}" ${(entry?.meal || meal) === key ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <label class="product-picker">Продукт
      <span class="search-box compact-search">⌕ <input id="entry-search" type="search" placeholder="Найти продукт" autocomplete="off"></span>
      <select name="foodId" aria-label="Выберите продукт">${p.foods.map((food) => `<option value="${escapeHtml(food.id)}" ${food.id === selectedFoodId ? "selected" : ""}>${escapeHtml(food.name)}</option>`).join("")}</select>
    </label>
    <div id="product-reference" class="product-reference"></div>
    <label class="eaten-amount-label">Съедено, ${escapeHtml(p.foods.find((food) => food.id === selectedFoodId).unit)}
      <input name="amount" inputmode="decimal" aria-label="Съеденное количество" value="${escapeHtml(entry?.amount || "100")}" required>
      <small class="muted compact">Количество вводится в единице выбранного продукта.</small>
    </label>
    <div class="quick-portions">${["50", "100", "150", "200"].map((amount) => `<button type="button" class="chip" data-portion="${amount}">${amount} ${escapeHtml(p.foods.find((food) => food.id === selectedFoodId).unit)}</button>`).join("")}</div>
    <div id="entry-preview" class="preview-box"></div>
    <div class="form-actions"><button type="button" class="secondary-button" data-close>Отмена</button><button class="primary-button">${entry ? "Сохранить изменения" : "Добавить в дневник"}</button></div>
  </form>`, entry ? "Изменить запись" : "Добавить в дневник");
  updateEntryPreview();
}

function updateEntryPreview() {
  const form = document.querySelector("#entry-form");
  if (!form) return;
  const food = profile().foods.find((item) => item.id === form.elements.foodId.value);
  const amount = form.elements.amount.value;
  const original = profile().entries.find((entry) => entry.id === form.dataset.id);
  const amountLabel = form.querySelector(".eaten-amount-label");
  if (food) amountLabel.firstChild.textContent = `Съедено, ${food.unit}`;
  const buttons = form.querySelectorAll("[data-portion]");
  buttons.forEach((button) => { button.textContent = `${button.dataset.portion} ${food?.unit || "г"}`; });
  try {
    const unchangedSnapshot = original && original.foodId === food?.id && original.amount === amount.trim();
    const calculated = unchangedSnapshot ? original.nutrients :
      Object.fromEntries(NUTRIENTS.map((key) => [key, calculateValue(food, amount, key)]));
    document.querySelector("#product-reference").innerHTML = `<span class="eyebrow">ПИЩЕВАЯ ЦЕННОСТЬ ПРОДУКТА</span><strong>${escapeHtml(food.name)}</strong><span>На ${escapeHtml(food.baseAmount)} ${escapeHtml(food.unit)}: ${formatRational(parseDecimal(food.nutrients.calories), 2)} ккал · Б ${escapeHtml(food.nutrients.protein)} · Ж ${escapeHtml(food.nutrients.fat)} · У ${escapeHtml(food.nutrients.carbs)}</span>`;
    document.querySelector("#entry-preview").innerHTML = `<span class="eyebrow">ИТОГО В ПОРЦИИ</span><strong class="portion-calories">${formatRational(calculated.calories, 2)} <small>ккал</small></strong><div class="portion-macros"><span>Б <b>${formatRational(calculated.protein, 2)} г</b></span><span>Ж <b>${formatRational(calculated.fat, 2)} г</b></span><span>У <b>${formatRational(calculated.carbs, 2)} г</b></span></div>`;
  } catch {
    document.querySelector("#product-reference").innerHTML = food ? `<span class="eyebrow">ПИЩЕВАЯ ЦЕННОСТЬ ПРОДУКТА</span><strong>${escapeHtml(food.name)}</strong><span>На ${escapeHtml(food.baseAmount)} ${escapeHtml(food.unit)}: ${formatRational(parseDecimal(food.nutrients.calories), 2)} ккал · Б ${escapeHtml(food.nutrients.protein)} · Ж ${escapeHtml(food.nutrients.fat)} · У ${escapeHtml(food.nutrients.carbs)}</span>` : "";
    document.querySelector("#entry-preview").innerHTML = `<span class="muted">Введите съеденное количество — КБЖУ рассчитаются автоматически.</span>`;
  }
}

function calculateValue(food, amount, key) {
  if (!food || !amount) throw new Error("Пустое количество");
  return calculateNutrients(food, amount)[key];
}

function decimalNumber(value) {
  if (!value) return 0;
  const decimal = parseDecimal(value);
  return Number(decimal.n) / Number(decimal.d);
}

function openProfilesDialog() {
  showDialog(`<div class="profile-list">${state.profiles.map((item) => `<div class="profile-option"><button data-pick-profile="${escapeHtml(item.id)}" class="${item.id === state.activeId ? "selected" : ""}"><span class="avatar">${escapeHtml(item.name.slice(0, 1).toUpperCase())}</span><span>${escapeHtml(item.name)}${item.id === state.activeId ? "<small>Текущий профиль</small>" : ""}</span></button><button data-rename-profile="${escapeHtml(item.id)}" aria-label="Переименовать профиль">${icon("edit", 16)}</button>${state.profiles.length > 1 ? `<button data-delete-profile="${escapeHtml(item.id)}" aria-label="Удалить профиль">${icon("trash", 16)}</button>` : ""}</div>`).join("")}</div>
    <form id="profile-form" class="profile-create"><label>Имя нового профиля<input name="name" maxlength="40" placeholder="Например, Алексей" required></label><button class="primary-button">${icon("plus", 17)}Создать профиль</button></form>
    <p class="fine-print">У каждого профиля отдельные цели, продукты, записи, настройки и серии.</p>`, "Профили на этом устройстве");
}

function openRenameProfileDialog(selected) {
  showDialog(`<form id="rename-profile-form" data-id="${escapeHtml(selected.id)}" class="dialog-form"><label>Имя профиля<input name="name" value="${escapeHtml(selected.name)}" maxlength="40" required></label><div class="form-actions"><button type="button" class="secondary-button" data-close>Отмена</button><button class="primary-button">Сохранить</button></div></form>`, "Переименовать профиль");
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  const rows = [["Дата", "Приём пищи", "Продукт", "Количество", "Единица", "Ккал", "Белки, г", "Углеводы, г", "Жиры, г"]];
  for (const entry of profile().entries.slice().sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([entry.date, MEALS.find(([key]) => key === entry.meal)?.[1] || entry.meal, entry.name, entry.amount, entry.unit,
      ...NUTRIENTS.map((key) => formatRational(entry.nutrients[key], 4).replace(",", "."))]);
  }
  const csv = "\uFEFF" + rows.map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  download(`dnevnik-pitaniya-${profile().id}.csv`, csv, "text/csv;charset=utf-8");
}

function toggleCloseDay() {
  const days = profile().closedDays;
  const index = days.indexOf(state.date);
  if (index >= 0) days.splice(index, 1);
  else days.push(state.date);
  persist();
  render();
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("button, a[data-route], [data-close], .file-button");
  if (!target) return;
  if (target.dataset.route) {
    if (target.tagName === "A") event.preventDefault();
    state.route = target.dataset.route;
    render();
    document.querySelector("#content").focus({ preventScroll: true });
  } else if (target.matches("#profile-button, [data-profiles]")) {
    openProfilesDialog();
  } else if (target.matches("[data-close]")) closeDialog();
  else if (target.hasAttribute("data-add-food")) openFoodForm();
  else if (target.dataset.editFood) openFoodForm(target.dataset.editFood);
  else if (target.dataset.addEntry !== undefined) openEntryForm(target.dataset.addEntry);
  else if (target.dataset.editEntry) {
    const entry = profile().entries.find((item) => item.id === target.dataset.editEntry);
    if (entry) openEntryForm(entry.meal, entry.id);
  } else if (target.dataset.deleteEntry) {
    profile().entries = profile().entries.filter((entry) => entry.id !== target.dataset.deleteEntry);
    await persist(); render(); showToast("Запись удалена.");
  } else if (target.dataset.deleteFood) {
    const food = profile().foods.find((item) => item.id === target.dataset.deleteFood);
    const referenced = profile().entries.some((entry) => entry.foodId === food?.id);
    if (referenced) {
      showToast("Сначала удалите записи этого продукта. Их снимки останутся в истории.");
    } else if (food) {
      showDialog(`<p class="muted">Продукт «${escapeHtml(food.name)}» будет удалён из базы.</p><div class="form-actions"><button class="secondary-button" data-close>Отмена</button><button class="primary-button danger-button" data-confirm-delete-food="${escapeHtml(food.id)}">Удалить продукт</button></div>`, "Удалить продукт?");
    }
  } else if (target.dataset.closeDay !== undefined && state.date > today()) {
    showToast("Будущую дату нельзя закрыть.");
  } else if (target.dataset.closeDay !== undefined) toggleCloseDay();
  else if (target.dataset.dateStep) {
    const date = new Date(`${state.date}T12:00:00`);
    date.setDate(date.getDate() + Number(target.dataset.dateStep));
    state.date = dateToISO(date); render();
  } else if (target.dataset.dateOpen !== undefined) {
    const picker = document.querySelector("#diary-date");
    if (typeof picker.showPicker === "function") picker.showPicker();
    else picker.click();
  } else if (target.dataset.selectDate) {
    state.date = target.dataset.selectDate; render();
  } else if (target.dataset.monthStep) {
    state.month.setMonth(state.month.getMonth() + Number(target.dataset.monthStep)); render();
  } else if (target.dataset.copyDay !== undefined) {
    const targetDate = document.querySelector("#copy-target-date").value;
    if (!targetDate) return showToast("Выберите дату для копирования.");
    if (targetDate === state.date) return showToast("Выберите другую дату для копирования.");
    const copied = entriesFor(state.date).map((entry) => ({ ...entry, id: crypto.randomUUID(), date: targetDate }));
    profile().entries.push(...copied);
    state.date = targetDate;
    await persist(); render(); showToast("Записи скопированы с новыми идентификаторами.");
  } else if (target.dataset.statsRange !== undefined) {
    state.statsRange = Number(target.dataset.statsRange); render();
  } else if (target.dataset.quickFood) {
    if (state.route !== "diary") state.route = "diary";
    openEntryForm("snack");
    const select = document.querySelector("#entry-form select[name=foodId]");
    if (select) { select.value = target.dataset.quickFood; updateEntryPreview(); }
    render();
  } else if (target.dataset.portion) {
    const form = document.querySelector("#entry-form");
    form.elements.amount.value = target.dataset.portion;
    updateEntryPreview();
  } else if (target.dataset.exportBackup) {
    download(`moy-ratsion-backup-${today()}.json`, JSON.stringify(createBackup(state.profiles, state.activeId), null, 2), "application/json");
    showToast("Резервная копия подготовлена.");
  } else if (target.dataset.exportCsv) exportCsv();
  else if (target.dataset.install !== undefined && state.installPrompt) {
    await state.installPrompt.prompt();
    state.installPrompt = null;
  } else if (target.dataset.pickProfile) {
    state.activeId = target.dataset.pickProfile;
    await write("meta", { key: "activeProfileId", value: state.activeId });
    closeDialog(); applyTheme(); render();
  } else if (target.dataset.renameProfile) {
    const selected = state.profiles.find((item) => item.id === target.dataset.renameProfile);
    if (selected) openRenameProfileDialog(selected);
  } else if (target.dataset.deleteProfile) {
    const selected = state.profiles.find((item) => item.id === target.dataset.deleteProfile);
    if (selected) {
      showDialog(`<p class="muted">Профиль «${escapeHtml(selected.name)}» и все его продукты, цели и записи будут удалены без возможности восстановления.</p><div class="form-actions"><button class="secondary-button" data-close>Отмена</button><button class="primary-button danger-button" data-confirm-delete-profile="${escapeHtml(selected.id)}">Удалить профиль</button></div>`, "Удалить профиль?");
    }
  } else if (target.dataset.confirmDeleteFood) {
    const foodId = target.dataset.confirmDeleteFood;
    profile().foods = profile().foods.filter((item) => item.id !== foodId);
    await persist(); closeDialog(); render(); showToast("Продукт удалён.");
  } else if (target.dataset.confirmDeleteProfile) {
    const id = target.dataset.confirmDeleteProfile;
    try {
      await state.saveQueue.catch(() => {});
      await deleteStoredProfile(id);
      state.profiles = removeProfile(state.profiles, id);
      if (state.activeId === id) state.activeId = state.profiles[0].id;
      await write("meta", { key: "activeProfileId", value: state.activeId });
      closeDialog(); applyTheme(); render(); showToast("Профиль удалён.");
    } catch (error) {
      showToast(`Не удалось удалить профиль: ${error.message}`);
    }
  } else if (target.dataset.confirmRestore !== undefined) {
    const backup = state.pendingBackup;
    state.pendingBackup = null;
    if (backup) {
      try {
        await replaceAllData(backup);
        closeDialog(); showToast("Данные восстановлены.");
      } catch (error) {
        showToast(`Не удалось восстановить копию: ${error.message}`);
      }
    }
  }
});

function deleteStoredProfile(id) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction("profiles", "readwrite");
    tx.objectStore("profiles").delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Не удалось удалить данные профиля"));
  });
}

document.addEventListener("change", async (event) => {
  const target = event.target;
  if (target.id === "diary-date") { state.date = target.value; render(); }
  if (target.matches("#entry-form select, #entry-form input[name=amount]")) updateEntryPreview();
  if (target.id === "theme-select") {
    profile().settings.theme = target.value;
    applyTheme(); await persist(); showToast("Тема сохранена.");
  }
  if (target.id === "import-backup" && target.files[0]) {
    try {
      const parsed = JSON.parse(await target.files[0].text());
      const backup = validateBackup(parsed);
      state.pendingBackup = backup;
      showDialog(`<p class="muted">Текущие локальные профили будут заменены данными из копии (${backup.profiles.length} проф.). Перед продолжением убедитесь, что у вас сохранена актуальная резервная копия.</p><div class="form-actions"><button type="button" class="secondary-button" data-close>Отмена</button><button type="button" class="primary-button danger-button" data-confirm-restore>Заменить данные</button></div>`, "Восстановить резервную копию?");
    } catch (error) {
      showToast(`Не удалось восстановить копию: ${error.message}`);
    } finally { target.value = ""; }
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "entry-search") {
    const term = event.target.value.toLocaleLowerCase("ru");
    const select = document.querySelector("#entry-form select[name=foodId]");
    [...select.options].forEach((option) => { option.hidden = !option.text.toLocaleLowerCase("ru").includes(term); });
    if (select.selectedOptions[0]?.hidden) select.value = [...select.options].find((option) => !option.hidden)?.value || "";
    updateEntryPreview();
  }
  if (event.target.id === "food-search") {
    const term = event.target.value.trim().toLocaleLowerCase("ru");
    document.querySelectorAll("[data-food-card]").forEach((card) => { card.hidden = !card.dataset.search.includes(term); });
  }
  if (event.target.matches("#entry-form input[name=amount]")) updateEntryPreview();
});

document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (form.id === "food-form") {
    event.preventDefault();
    try {
      const input = Object.fromEntries(new FormData(form));
      const created = createFood(input, form.dataset.id || crypto.randomUUID());
      const index = profile().foods.findIndex((food) => food.id === created.id);
      if (index < 0) profile().foods.push(created);
      else profile().foods[index] = created;
      const pendingMeal = state.pendingEntryMeal;
      state.pendingEntryMeal = null;
      await persist(); closeDialog(); render();
      if (pendingMeal) openEntryForm(pendingMeal);
      else showToast("Продукт сохранён.");
    } catch (error) { showToast(`Проверьте данные: ${error.message}`); }
  } else if (form.id === "entry-form") {
    event.preventDefault();
    try {
      const food = profile().foods.find((item) => item.id === form.elements.foodId.value);
      const currentEntry = profile().entries.find((item) => item.id === form.dataset.id);
      const entry = currentEntry
        ? updateEntry(currentEntry, food, form.elements.amount.value, form.elements.meal.value, state.date)
        : createEntry(food, form.elements.amount.value, form.elements.meal.value, state.date, crypto.randomUUID());
      const index = profile().entries.findIndex((item) => item.id === entry.id);
      if (index < 0) profile().entries.push(entry);
      else profile().entries[index] = entry;
      profile().recentFoodIds = [food.id, ...profile().recentFoodIds.filter((id) => id !== food.id)].slice(0, 12);
      await persist(); closeDialog(); state.route = "diary"; render(); showToast("Запись сохранена.");
    } catch (error) { showToast(`Проверьте данные: ${error.message}`); }
  } else if (form.id === "goals-form") {
    event.preventDefault();
    try {
      const goals = Object.fromEntries(new FormData(form));
      NUTRIENTS.forEach((key) => parseDecimal(goals[key]));
      updateProfileGoals(profile(), goals);
      await persist(); render(); showToast("Цели сохранены.");
    } catch (error) { showToast(`Проверьте цели: ${error.message}`); }
  } else if (form.id === "criteria-form") {
    event.preventDefault();
    try {
      const criteria = Object.fromEntries(new FormData(form));
      parseDecimal(criteria.caloriesMinPercent);
      parseDecimal(criteria.caloriesMaxPercent);
      if (Number(criteria.caloriesMinPercent.replace(",", ".")) > Number(criteria.caloriesMaxPercent.replace(",", "."))) {
        throw new Error("Минимум не может быть больше максимума");
      }
      profile().settings.criteria = criteria;
      await persist(); render(); showToast("Критерий сохранён.");
    } catch (error) { showToast(`Проверьте критерий: ${error.message}`); }
  } else if (form.id === "profile-form") {
    event.preventDefault();
    const created = createProfile(new FormData(form).get("name"));
    state.profiles.push(created);
    state.activeId = created.id;
    await write("profiles", created);
    await write("meta", { key: "activeProfileId", value: state.activeId });
    closeDialog(); applyTheme(); render(); showToast("Профиль создан.");
  } else if (form.id === "rename-profile-form") {
    event.preventDefault();
    try {
      await state.saveQueue.catch(() => {});
      const selected = state.profiles.find((item) => item.id === form.dataset.id);
      if (!selected) throw new Error("Профиль не найден");
      updateProfileName(selected, new FormData(form).get("name"));
      await write("profiles", selected);
      closeDialog(); render(); showToast("Имя профиля обновлено.");
    } catch (error) {
      showToast(`Не удалось изменить имя профиля: ${error.message}`);
    }
  }
});

async function replaceAllData(backup) {
  await state.saveQueue.catch(() => {});
  await new Promise((resolve, reject) => {
    const tx = database.transaction(["profiles", "meta"], "readwrite");
    const profiles = tx.objectStore("profiles");
    profiles.clear();
    backup.profiles.forEach((item) => profiles.put(item));
    tx.objectStore("meta").put({ key: "activeProfileId", value: backup.activeProfileId });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Не удалось заменить данные"));
  });
  state.profiles = backup.profiles;
  state.activeId = backup.activeProfileId;
  applyTheme(); render();
}
