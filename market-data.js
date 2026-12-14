"use strict";

const aisles = [
  { id: "flour", name: "Борошно", icon: "🌾", accent: "#dfae7b",
    variants: [
      ["Пшеничне вищого ґатунку", 48, "#d4a179"], ["Цільнозернове", 62, "#b98082"],
      ["Житнє обдирне", 54, "#a9b780"], ["Кукурудзяне", 69, "#e2be76"], ["Гречане", 77, "#ac8fb7"]
    ], deals: [0, 2] },
  { id: "milk", name: "Молоко", icon: "🥛", accent: "#99beca",
    variants: [
      ["Пастеризоване 2,5%", 48, "#9eb8d5"], ["Пастеризоване 3,2%", 53, "#d9a4b8"],
      ["Безлактозне", 68, "#a7bd89"], ["Пряжене", 61, "#d3a97b"], ["Ультрапастеризоване 1,5%", 49, "#aa9ecb"]
    ], deals: [2] },
  { id: "pasta", name: "Макарони", icon: "🍝", accent: "#d99198",
    variants: [
      ["Спагеті", 65, "#c8808a"], ["Пене", 61, "#d2ab69"], ["Фузілі", 67, "#a9a471"],
      ["Фарфале", 72, "#ad8ac0"], ["Тальятеле", 92, "#85aabd"]
    ], deals: [1] },
  { id: "bread", name: "Хліб", icon: "🍞", accent: "#d3b57c",
    variants: [
      ["Білий пшеничний", 45, "#d5aa7f"], ["Житній на заквасці", 57, "#b58173"],
      ["З насінням", 68, "#a1b57d"], ["Чіабата", 49, "#e1bb7a"], ["Багет", 39, "#bc8c9b"]
    ], deals: [3] },
  { id: "chocolate", name: "Шоколад", icon: "🍫", accent: "#ae93cc",
    variants: [
      ["Молочний", 58, "#aa87c3"], ["Чорний 72%", 74, "#967b93"],
      ["Білий", 65, "#d1ab86"], ["З фундуком", 87, "#b48981"], ["З карамеллю", 79, "#d1a46c"]
    ], deals: [4] },
  { id: "juice", name: "Сік", icon: "🧃", accent: "#9fba83",
    variants: [
      ["Яблучний", 56, "#aabb76"], ["Апельсиновий", 72, "#e5a071"],
      ["Виноградний", 68, "#bc8ac1"], ["Мультифруктовий", 64, "#d3b471"], ["Томатний", 60, "#bf8180"]
    ], deals: [0, 3] },
  { id: "coffee", name: "Кава", icon: "☕", accent: "#c19782",
    variants: [
      ["Арабіка мелена", 154, "#aa776c"], ["Класична розчинна", 119, "#b29b76"],
      ["Темне обсмаження", 182, "#8d829b"], ["Колумбія у зернах", 214, "#72a292"], ["Без кофеїну", 169, "#b294b6"]
    ], deals: [1, 3] },
  { id: "eggs", name: "Яйця", icon: "🥚", accent: "#ddc891",
    variants: [
      ["Курячі С0", 78, "#ddbb87"], ["Курячі С1", 69, "#c4ae9b"], ["Перепелині", 73, "#a6af83"],
      ["Вільний вигул", 98, "#ca93a4"], ["Домашні", 85, "#9aacbd"]
    ], deals: [2] },
  { id: "apples", name: "Яблука", icon: "🍎", accent: "#e28a81",
    variants: [
      ["Гала", 36, "#d88475"], ["Гренні Сміт", 42, "#a1b672"], ["Голден", 38, "#dbb961"],
      ["Фуджі", 49, "#c97e96"], ["Айдаред", 33, "#9a859c"]
    ], deals: [1, 4] },
  { id: "rice", name: "Рис", icon: "🍚", accent: "#c2add3",
    variants: [
      ["Довгозернистий", 68, "#b6a2c8"], ["Басматі", 112, "#8daea7"], ["Для суші", 98, "#d2a0a3"],
      ["Жасмин", 108, "#9785b1"], ["Бурий", 88, "#caa372"]
    ], deals: [0, 3] },
  { id: "cheese", name: "Сир", icon: "🧀", accent: "#e2af67",
    variants: [
      ["Гауда", 108, "#d9ac6f"], ["Чедер", 125, "#d18b64"], ["Моцарела", 91, "#b4b8ce"],
      ["Бринза", 94, "#a4b58a"], ["Камамбер", 149, "#b39ab6"]
    ], deals: [2] },
  { id: "tea", name: "Чай", icon: "🍵", accent: "#9eb991",
    variants: [
      ["Чорний з бергамотом", 74, "#7c9b80"], ["Зелений жасминовий", 88, "#a5b774"], ["М'ятний", 64, "#8eb5ab"],
      ["Каркаде", 59, "#b58197"], ["Обліпиховий", 86, "#d6aa75"]
    ], deals: [0, 3] }
].map((aisle, index) => ({
  ...aisle,
  x: -14 + index % 4 * 7,
  z: -7 + Math.floor(index / 4) * 7,
  variants: aisle.variants.map(([name, price, color]) => ({ name, price, color })),
  stock: [],
  sales: []
}));

const tutorialRun = {
  name: "Вечеря вдома", duration: 140,
  description: "Звір сорти в телефоні, збери покупки й розрахуйся на касі.",
  shopping: ["flour", "milk", "pasta", "juice", "bread"],
  exact: { flour: 2, pasta: 1 }, contest: "flour",
  quest: { id: "coffee", type: "discount", copy: "Кава, тільки зі знижкою" },
  empty: [], saleOffset: 0
};

const earlyDifficulties = [
  { duration: 155, itemCount: 6, exactCount: 3 },
  { duration: 130, itemCount: 8, exactCount: 4 }
];

function runDifficulty(levelIndex) {
  const early = earlyDifficulties[levelIndex - 1];
  if (early) return early;
  const steps = Math.min(levelIndex - 3, 8);
  return {
    duration: Math.max(125, 145 - steps * 3),
    itemCount: Math.min(aisles.length - 2, 9 + Math.floor(steps / 2)),
    exactCount: Math.min(7, 5 + Math.floor(steps / 2))
  };
}

const shoppingScenarios = [
  { name: "Сніданок на завтра", staples: ["bread", "eggs", "milk", "coffee", "apples", "cheese"] },
  { name: "Гості на порозі", staples: ["juice", "pasta", "cheese", "chocolate", "tea", "bread"] },
  { name: "Вечеря після роботи", staples: ["rice", "pasta", "cheese", "eggs", "juice", "bread"] },
  { name: "Щось до чаю", staples: ["tea", "chocolate", "flour", "milk", "apples", "eggs"] }
];

function shuffle(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function createRun(levelIndex, previous, random = Math.random) {
  if (levelIndex === 0) return tutorialRun;
  const level = runDifficulty(levelIndex);

  const scenario = shoppingScenarios[Math.floor(random() * shoppingScenarios.length)];
  const favourites = shuffle(scenario.staples, random).slice(0, 3);
  const remaining = shuffle(aisles.map(aisle => aisle.id).filter(id => !favourites.includes(id)), random);
  const shopping = [...favourites, ...remaining.slice(0, level.itemCount - favourites.length)];
  if (previous?.shopping.length === shopping.length && shopping.every(id => previous.shopping.includes(id))) {
    shopping[shopping.length - 1] = remaining[level.itemCount - favourites.length];
  }
  const exact = Object.fromEntries(shuffle(shopping, random).slice(0, level.exactCount).map(id => {
    const aisle = aisles.find(item => item.id === id);
    return [id, Math.floor(random() * aisle.variants.length)];
  }));
  const contest = shuffle(Object.keys(exact), random)[0];
  const bonusChoices = aisles.filter(aisle => !shopping.includes(aisle.id));
  const bonus = bonusChoices[Math.floor(random() * bonusChoices.length)];
  const report = random() < .5;

  return {
    ...level,
    name: scenario.name,
    description: "У телефоні " + level.itemCount + " покупок, з них " + level.exactCount + " з точним варіантом.",
    shopping, exact, contest,
    quest: { id: bonus.id, type: report ? "report" : "discount",
      copy: report ? "Перевір наявність · " + bonus.name : bonus.name + ", тільки зі знижкою" },
    empty: report ? [bonus.id] : [],
    saleOffset: Math.floor(random() * 5)
  };
}

const checkout = { id: "checkout", x: 14.25, z: 8.85, name: "Каса 01" };
const marketPlan = {
  columns: 34, rows: 22, tileX: 1.2, tileZ: 1.25,
  counters: [-8.5, -4.9, -1.3, 2.3], counterX: 16.15,
  produce: [-16.5, -14.8, -13.1], produceZ: 11.22,
  coolers: [-15.4, -11.45, -7.5, -3.55, .4, 4.35, 8.3, 12.25, 16.2], coolerZ: -12.35,
  bins: [-9.35, -5.67, -1.99, 1.69, 5.37, 9.05], binX: -19.28
};
