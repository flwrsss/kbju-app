import test from "node:test";
import assert from "node:assert/strict";
import {
  addRationals, calculateNutrients, calculateStreaks, createBackup, createEntry,
  createFood, createProfile, formatRational, parseDecimal, setActiveProfile,
  removeProfile, sumEntries, updateEntry, updateProfileGoals, updateProfileName, validateBackup
} from "../core.js";

const food = (baseAmount, calories = "100") => createFood({
  name: "Тестовый продукт", baseAmount, calories, protein: "10.5", carbs: "20", fat: "3.25"
}, "food-1");

test("расчёт порции учитывает произвольную базу граммов без двоичной погрешности", () => {
  assert.equal(formatRational(calculateNutrients(food("100"), "100").calories), "100");
  assert.equal(formatRational(calculateNutrients(food("100"), "250").calories), "250");
  assert.equal(formatRational(calculateNutrients(food("50"), "100").calories), "200");
  assert.equal(formatRational(calculateNutrients(food("200"), "75").calories), "37,5");
  assert.equal(formatRational(calculateNutrients(food("100"), "250").protein, 2), "26,25");
});

test("десятичный ввод и накопление сохраняют точность до отображения", () => {
  const third = parseDecimal("0,1");
  const total = addRationals(addRationals(third, third), third);
  assert.equal(formatRational(total, 8), "0,3");
});

test("профили создаются, переключаются и не смешивают цели и записи", () => {
  const first = createProfile("Аня", "a");
  const second = createProfile("Борис", "b");
  updateProfileGoals(first, { calories: "1800", protein: "120", carbs: "210", fat: "60" });
  updateProfileName(first, "Аня 2");
  first.entries.push(createEntry(food("100"), "100", "breakfast", "2026-01-01", "entry-a"));
  assert.equal(setActiveProfile([first, second], "b"), "b");
  assert.equal(second.entries.length, 0);
  assert.equal(second.goals.protein, "");
  assert.equal(first.name, "Аня 2");
  assert.deepEqual(removeProfile([first, second], "b"), [first]);
  assert.throws(() => removeProfile([first], "a"), /последний профиль/);
  assert.throws(() => setActiveProfile([first, second], "missing"), /не найден/);
});

test("серия считает один день, последовательность, разрыв и новую серию", () => {
  assert.deepEqual(calculateStreaks(["2026-05-10"], "2026-05-10"), { current: 1, best: 1 });
  assert.deepEqual(calculateStreaks(["2026-05-08", "2026-05-09", "2026-05-10"], "2026-05-10"), { current: 3, best: 3 });
  assert.deepEqual(calculateStreaks(["2026-05-07", "2026-05-09", "2026-05-10"], "2026-05-10"), { current: 2, best: 2 });
  assert.deepEqual(calculateStreaks(["2026-05-06", "2026-05-07", "2026-05-09"], "2026-05-10"), { current: 1, best: 2 });
  assert.deepEqual(calculateStreaks(["2026-05-10", "2026-05-11"], "2026-05-10"), { current: 1, best: 1 });
});

test("резервная копия экспортируется и проходит проверку", () => {
  const profile = createProfile("Аня", "a");
  profile.foods.push(food("100"));
  profile.entries.push(createEntry(profile.foods[0], "125", "lunch", "2026-06-01", "e1"));
  const backup = createBackup([profile], "a");
  assert.equal(validateBackup(JSON.parse(JSON.stringify(backup))).profiles[0].entries[0].nutrients.calories.n, "125");
  assert.throws(() => validateBackup({ ...backup, schemaVersion: 999 }), /версии/);
  assert.throws(() => validateBackup({ ...backup, profiles: [{ ...profile, entries: [{ ...profile.entries[0], nutrients: {} }] }] }), /нутриентов/);
  assert.throws(() => validateBackup({ ...backup, profiles: [{ ...profile, entries: [{ ...profile.entries[0], foodId: "missing" }] }] }), /запись/);
  assert.throws(() => validateBackup({ ...backup, activeProfileId: "absent" }), /отсутствует/);
});

test("запись хранит снимок нутриентов, который не меняется вместе с продуктом", () => {
  const product = createFood({
    name: "Рожки", baseAmount: "100", unit: "г",
    calories: "350", protein: "12", fat: "1.5", carbs: "70"
  }, "pasta");
  assert.equal(formatRational(calculateNutrients(product, "100").calories), "350");
  assert.equal(formatRational(calculateNutrients(product, "150").calories), "525");
  assert.equal(formatRational(calculateNutrients(product, "200").calories), "700");
  assert.equal(formatRational(calculateNutrients(product, "250").calories), "875");
  const entry = createEntry(product, "250", "lunch", "2026-06-01", "e1");
  assert.equal(formatRational(entry.nutrients.calories), "875");
  assert.equal(formatRational(entry.nutrients.protein), "30");
  assert.equal(formatRational(entry.nutrients.fat, 2), "3,75");
  assert.equal(formatRational(entry.nutrients.carbs), "175");

  const changedProduct = createFood({
    name: "Рожки", baseAmount: "100", unit: "г",
    calories: "400", protein: "12", fat: "1.5", carbs: "70"
  }, "pasta");
  assert.equal(formatRational(entry.nutrients.calories), "875");
  const newEntry = createEntry(changedProduct, "250", "lunch", "2026-06-01", "e2");
  assert.equal(formatRational(newEntry.nutrients.calories), "1000");

  const updated = updateEntry(entry, changedProduct, "250", "lunch", "2026-06-02");
  assert.equal(formatRational(updated.nutrients.calories), "875");
  assert.equal(updated.meal, "lunch");
  const resized = updateEntry(entry, changedProduct, "200", "dinner", "2026-06-02");
  assert.equal(formatRational(resized.nutrients.calories), "800");
  assert.equal(formatRational(resized.nutrients.protein), "24");
  assert.equal(formatRational(resized.nutrients.fat), "3");
  assert.equal(formatRational(resized.nutrients.carbs), "140");

  const originalProduct = food("100", "80");
  const originalEntry = createEntry(originalProduct, "150", "dinner", "2026-06-01", "e3");
  originalProduct.nutrients.calories = "999";
  assert.equal(formatRational(originalEntry.nutrients.calories), "120");
  assert.equal(formatRational(sumEntries([originalEntry]).calories), "120");
});
