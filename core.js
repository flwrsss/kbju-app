export const NUTRIENTS = ["calories", "protein", "carbs", "fat"];
export const MEALS = [
  ["breakfast", "Завтрак"],
  ["lunch", "Обед"],
  ["dinner", "Ужин"],
  ["snack", "Перекус"]
];
export const SCHEMA_VERSION = 1;

const gcd = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a || 1n;
};

function rational(numerator, denominator = 1n) {
  if (denominator === 0n) throw new Error("Деление на ноль");
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  const divisor = gcd(numerator, denominator);
  return { n: String(numerator / divisor), d: String(denominator / divisor) };
}

export function parseDecimal(value) {
  const text = String(value).trim().replace(",", ".");
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Error("Введите неотрицательное десятичное число");
  const fraction = match[2] || "";
  return rational(BigInt(match[1] + fraction), 10n ** BigInt(fraction.length));
}

export function addRationals(left, right) {
  return rational(BigInt(left.n) * BigInt(right.d) + BigInt(right.n) * BigInt(left.d), BigInt(left.d) * BigInt(right.d));
}

export function multiplyRationals(left, right) {
  return rational(BigInt(left.n) * BigInt(right.n), BigInt(left.d) * BigInt(right.d));
}

export function divideRationals(left, right) {
  if (BigInt(right.n) === 0n) throw new Error("Деление на ноль");
  return rational(BigInt(left.n) * BigInt(right.d), BigInt(left.d) * BigInt(right.n));
}

export function formatRational(value, digits = 1) {
  const numerator = BigInt(value.n);
  const denominator = BigInt(value.d);
  const scale = 10n ** BigInt(digits);
  const rounded = (numerator * scale * 2n + denominator) / (denominator * 2n);
  const whole = rounded / scale;
  const fraction = String(rounded % scale).padStart(digits, "0").replace(/0+$/, "");
  return fraction ? `${whole},${fraction}` : String(whole);
}

export function zeroRational() {
  return { n: "0", d: "1" };
}

export function createProfile(name = "Мой профиль", id = crypto.randomUUID()) {
  return {
    id,
    name: name.trim() || "Новый профиль",
    createdAt: new Date().toISOString(),
    goals: { calories: "", protein: "", carbs: "", fat: "" },
    settings: { criteria: { caloriesMinPercent: "", caloriesMaxPercent: "" } },
    foods: [],
    entries: [],
    closedDays: [],
    recentFoodIds: []
  };
}

export function updateProfileName(profile, name) {
  const cleaned = String(name).trim();
  if (!cleaned) throw new Error("Имя профиля не может быть пустым");
  profile.name = cleaned;
  return profile;
}

export function updateProfileGoals(profile, goals) {
  const next = Object.fromEntries(NUTRIENTS.map((key) => {
    const value = String(goals[key] ?? "").trim();
    if (value !== "") parseDecimal(value);
    return [key, value];
  }));
  profile.goals = next;
  return profile;
}

export function removeProfile(profiles, profileId) {
  if (!profiles.some((profile) => profile.id === profileId)) throw new Error("Профиль не найден");
  if (profiles.length === 1) throw new Error("Нельзя удалить последний профиль");
  return profiles.filter((profile) => profile.id !== profileId);
}

export function createFood(input, id = crypto.randomUUID()) {
  const food = {
    id,
    name: input.name.trim(),
    baseAmount: String(input.baseAmount).trim(),
    unit: (input.unit || "г").trim(),
    nutrients: Object.fromEntries(NUTRIENTS.map((key) => [key, String(input[key]).trim()]))
  };
  validateFood(food);
  return food;
}

export function calculateNutrients(food, amount) {
  const quantity = parseDecimal(amount);
  const base = parseDecimal(food.baseAmount);
  if (BigInt(base.n) === 0n) throw new Error("Базовое количество должно быть больше нуля");
  return Object.fromEntries(NUTRIENTS.map((key) => [
    key,
    divideRationals(multiplyRationals(parseDecimal(food.nutrients[key]), quantity), base)
  ]));
}

export function createEntry(food, amount, meal, date, id = crypto.randomUUID()) {
  if (!MEALS.some(([key]) => key === meal)) throw new Error("Неизвестный тип приёма пищи");
  if (!isISODate(date)) throw new Error("Некорректная дата");
  const quantity = String(amount).trim();
  if (BigInt(parseDecimal(quantity).n) === 0n) throw new Error("Количество должно быть больше нуля");
  return {
    id,
    foodId: food.id,
    date,
    meal,
    name: food.name,
    amount: quantity,
    unit: food.unit,
    nutrients: calculateNutrients(food, quantity)
  };
}

export function updateEntry(entry, food, amount, meal, date) {
  const quantity = String(amount).trim();
  if (!MEALS.some(([key]) => key === meal)) throw new Error("Неизвестный тип приёма пищи");
  if (!isISODate(date)) throw new Error("Некорректная дата");
  if (BigInt(parseDecimal(quantity).n) === 0n) throw new Error("Количество должно быть больше нуля");
  if (entry.foodId === food.id && entry.amount === quantity) {
    return { ...entry, date, meal };
  }
  return createEntry(food, quantity, meal, date, entry.id);
}

export function sumEntries(entries) {
  return Object.fromEntries(NUTRIENTS.map((nutrient) => [
    nutrient,
    entries.reduce((sum, entry) => addRationals(sum, entry.nutrients[nutrient]), zeroRational())
  ]));
}

export function setActiveProfile(profiles, profileId) {
  if (!profiles.some((profile) => profile.id === profileId)) throw new Error("Профиль не найден");
  return profileId;
}

export function calculateStreaks(closedDays, today) {
  const dates = [...new Set(closedDays.filter((date) => date <= today))].sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const date of dates) {
    const current = Date.parse(`${date}T00:00:00Z`);
    const prior = previous && Date.parse(`${previous}T00:00:00Z`);
    run = prior && (current - prior) === 86400000 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  const lastClosed = dates.at(-1);
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayISO = `${yesterday.getUTCFullYear()}-${String(yesterday.getUTCMonth() + 1).padStart(2, "0")}-${String(yesterday.getUTCDate()).padStart(2, "0")}`;
  const continues = lastClosed === today || (lastClosed && lastClosed === yesterdayISO);
  let current = 0;
  if (continues) {
    let expected = lastClosed;
    for (let index = dates.length - 1; index >= 0; index--) {
      if (dates[index] !== expected) break;
      current++;
      const previousDate = new Date(`${expected}T00:00:00Z`);
      previousDate.setUTCDate(previousDate.getUTCDate() - 1);
      expected = `${previousDate.getUTCFullYear()}-${String(previousDate.getUTCMonth() + 1).padStart(2, "0")}-${String(previousDate.getUTCDate()).padStart(2, "0")}`;
    }
  }
  return { current, best };
}

export function dateToISO(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function createBackup(profiles, activeProfileId) {
  return { schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), activeProfileId, profiles };
}

export function validateBackup(data) {
  if (!data || typeof data !== "object" || data.schemaVersion !== SCHEMA_VERSION ||
      !Array.isArray(data.profiles) || data.profiles.length === 0 ||
      typeof data.activeProfileId !== "string") {
    throw new Error("Файл не является резервной копией поддерживаемой версии");
  }
  const ids = new Set();
  for (const profile of data.profiles) {
    if (!profile || typeof profile.id !== "string" || !profile.id || ids.has(profile.id) ||
        typeof profile.name !== "string" || !profile.name.trim() || !profile.goals ||
        !profile.settings?.criteria || !Array.isArray(profile.foods) ||
        !Array.isArray(profile.entries) || !Array.isArray(profile.closedDays) ||
        !Array.isArray(profile.recentFoodIds)) {
      throw new Error("Повреждён профиль в резервной копии");
    }
    if (profile.settings.theme !== undefined && !["system", "light", "dark"].includes(profile.settings.theme)) {
      throw new Error("Неизвестная тема профиля");
    }
    ids.add(profile.id);
    const foodIds = new Set();
    profile.foods.forEach((food) => {
      validateFood(food);
      if (foodIds.has(food.id)) throw new Error("Повторяется идентификатор продукта");
      foodIds.add(food.id);
    });
    const entryIds = new Set();
    for (const entry of profile.entries) {
      if (!entry || typeof entry.id !== "string" || !entry.id || entryIds.has(entry.id) ||
          typeof entry.foodId !== "string" || typeof entry.name !== "string" || !entry.name.trim() ||
          typeof entry.unit !== "string" || !isISODate(entry.date) ||
          !foodIds.has(entry.foodId) || !MEALS.some(([key]) => key === entry.meal) || !entry.nutrients) {
        throw new Error("Повреждена запись дневника");
      }
      entryIds.add(entry.id);
      if (BigInt(parseDecimal(entry.amount).n) === 0n) throw new Error("Количество записи должно быть больше нуля");
      for (const nutrient of NUTRIENTS) {
        validateRational(entry.nutrients[nutrient]);
        if (BigInt(entry.nutrients[nutrient].n) < 0n) throw new Error("Нутриенты не могут быть отрицательными");
      }
    }
    for (const nutrient of NUTRIENTS) {
      if (profile.goals[nutrient] !== "") parseDecimal(profile.goals[nutrient]);
    }
    const minText = profile.settings.criteria.caloriesMinPercent;
    const maxText = profile.settings.criteria.caloriesMaxPercent;
    if ((minText === "") !== (maxText === "")) throw new Error("Заполните обе границы критерия");
    if (minText !== "") {
      const min = parseDecimal(minText);
      const max = parseDecimal(maxText);
      if (BigInt(min.n) * BigInt(max.d) > BigInt(max.n) * BigInt(min.d)) {
        throw new Error("Минимальный критерий не может быть больше максимального");
      }
    }
    if (new Set(profile.closedDays).size !== profile.closedDays.length ||
        profile.closedDays.some((date) => !isISODate(date)) ||
        profile.recentFoodIds.some((id) => typeof id !== "string")) {
      throw new Error("Повреждены календарь или недавние продукты");
    }
  }
  if (!ids.has(data.activeProfileId)) throw new Error("Активный профиль отсутствует в резервной копии");
  return data;
}

function validateRational(value) {
  if (!value || !/^-?\d+$/.test(value.n) || !/^[1-9]\d*$/.test(value.d)) {
    throw new Error("Повреждены значения нутриентов");
  }
}

function validateFood(food) {
  if (!food || typeof food.id !== "string" || !food.id || typeof food.name !== "string" || !food.name.trim() ||
      typeof food.unit !== "string") throw new Error("Повреждён продукт");
  if (BigInt(parseDecimal(food.baseAmount).n) === 0n) throw new Error("База продукта должна быть больше нуля");
  for (const nutrient of NUTRIENTS) parseDecimal(food.nutrients?.[nutrient]);
}

function isISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
