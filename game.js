"use strict";

const spawn = { x: 4.2, z: 11.05, angle: Math.PI, moving: false, sprinting: false };
const player = { ...spawn };
const basket = new Map();
const pressed = new Set();
const miniGameScores = new Map();
const money = new Intl.NumberFormat("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clock = document.querySelector("#time");
const count = document.querySelector("#cart-count");
const progress = document.querySelector("#progress-bar");
const list = document.querySelector("#list");
const quest = document.querySelector("#quest");
const hint = document.querySelector("#hint");
const talkHint = document.querySelector("#talk-hint");
const touchTalk = document.querySelector("#touch-talk");
const queueStatus = document.querySelector("#queue-status");
const { beep, sync: syncAtmosphere, toggle: toggleAtmosphere } = createAtmosphere(document.querySelector("#market-chatter"));
const notice = document.querySelector("#notice");
const primary = document.querySelector("#primary");
const dialog = document.querySelector("#dialog");
const dialogBody = document.querySelector("#dialog-body");
const sceneClock = document.querySelector("#scene-clock");
const sceneActions = document.querySelector("#scene-actions");
const shopperPortrait = document.querySelector("#shopper-portrait");
const shopperAtlas = shopperPortrait.querySelector("img");
const phoneToggle = document.querySelector("#phone-toggle");
const phoneContent = document.querySelector("#phone-content");
const sound = document.querySelector("#sound");
const markers = document.querySelector("#markers");
const levelPicker = document.querySelector("#level-picker");
const levelsPerPage = 3;
const movementKeys = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "ShiftLeft", "ShiftRight"]);
const edgeX = marketPlan.columns * marketPlan.tileX / 2;
const edgeZ = marketPlan.rows * marketPlan.tileZ / 2;
const cartBlocks = [
  ...aisles.map(({ x, z }) => [x - 2.4, x + 2.4, z - .96, z + .96]),
  [checkout.x + 1.05, checkout.x + 3.4, checkout.z - 1.28, checkout.z + 1.28],
  ...marketPlan.counters.map(z => [marketPlan.counterX - 1.34, marketPlan.counterX + 1.34, z - .9, z + .9]),
  ...marketPlan.produce.map(x => [x - .8, x + .8, marketPlan.produceZ - .72, marketPlan.produceZ + .72]),
  ...marketPlan.coolers.map(x => [x - 1.87, x + 1.87, marketPlan.coolerZ - .74, marketPlan.coolerZ + .74]),
  ...marketPlan.bins.map(z => [marketPlan.binX - .74, marketPlan.binX + .74, z - 1.38, z + 1.38])
];

const markerData = [
  ...aisles.map(aisle => ({ ...aisle, y: 3.04, z: aisle.z + .21, className: "", target: aisle })),
  { ...checkout, x: checkout.x + 2.32, y: 3.87, z: checkout.z - .86, accent: "#d8ed81", className: "checkout", target: checkout },
  { x: -15, y: 3.45, z: -13.23, name: "Сільпо", className: "store-logo" },
  { name: "Олекса", className: "player" }
].map(data => {
  const element = document.createElement("span");
  element.className = "marker " + data.className;
  element.textContent = data.name;
  if (data.accent) element.style.setProperty("--marker-color", data.accent);
  markers.append(element);
  return { ...data, element };
});

let levelIndex = 0;
let levelPage = 0;
let run = tutorialRun;
let unlocked = 0;
let bestRanks = {};
try {
  const saved = JSON.parse(localStorage.getItem("oleksa-levels-v1")) || {};
  if (Number.isSafeInteger(saved.unlocked)) unlocked = Math.max(0, saved.unlocked);
  bestRanks = saved.ranks || {};
} catch {
  // The current session can still keep progress when storage is unavailable.
}

let state = "ready";
let deadline = 0;
let checkoutArrival = null;
let receiptTimer = 0;
let scanner = null;
let reportedEmpty = false;
let lastFrame = performance.now();
let previousSecond = 0;
let closest = null;
let noticeTimer = 0;
let isMuted = true;
let market;
let nearbyShopper = null;
const crowd = createCrowd(checkout, claimLastItem);
const shopperLabels = crowd.actors.map(actor => {
  const element = document.createElement("span");
  element.className = "marker shopper-marker";
  element.style.setProperty("--marker-color", actor.coat);
  element.hidden = true;
  markers.append(element);
  return element;
});

const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const currentLevel = () => run;
const needed = () => currentLevel().shopping;
const aisleById = id => aisles.find(aisle => aisle.id === id);
const exactVariant = id => currentLevel().exact[id];
const isCollected = id => basket.has(id) && (exactVariant(id) === undefined || basket.get(id).index === exactVariant(id));
const filled = () => needed().filter(isCollected).length;
const goalName = id => {
  const aisle = aisleById(id);
  return exactVariant(id) === undefined ? aisle.name : aisle.name + " · " + aisle.variants[exactVariant(id)].name;
};
const timeLeft = now => Math.max(0, (deadline - (checkoutArrival ?? now)) / 1000);
const priceText = price => money.format(price) + " ₴";
const levelNumber = index => String(index + 1).padStart(2, "0");
const formatTime = seconds => String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
const discountFor = (aisle, index) => aisle.sales[index] || 0;
const salePrice = (item, discount) => Math.round(item.price * (100 - discount)) / 100;
const questDone = () => currentLevel().quest.type === "report" ? reportedEmpty : basket.has(currentLevel().quest.id);

function setNotice(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  if (message) noticeTimer = setTimeout(() => { notice.textContent = ""; }, 4200);
}

function togglePhone(open = phoneContent.hidden) {
  phoneContent.hidden = !open;
  phoneToggle.setAttribute("aria-expanded", String(open));
}

function updateList() {
  list.innerHTML = needed().map(id => {
    const aisle = aisleById(id);
    const item = basket.get(id);
    const exact = exactVariant(id);
    const complete = isCollected(id);
    return '<li class="' + (complete ? "done" : item ? "wrong-variant" : "") + '"><span class="product-icon" style="--product-bg:' + aisle.accent + '33" aria-hidden="true">' + aisle.icon +
      '</span><span class="product-name">' + aisle.name +
      (exact === undefined ? '' : '<small>' + aisle.variants[exact].name + '</small>') +
      (item && !complete ? '<small class="wrong-note">Не той варіант</small>' : '') + '</span>' +
      (item?.discount ? '<span class="deal">−' + item.discount + '%</span>' : "") +
      '<span class="box-check" role="img" aria-label="' + (complete ? "У візку" : "Ще потрібно купити") + '">' +
      (complete ? icon("check") : "") + '</span></li>';
  }).join("");
  const collected = filled();
  progress.style.width = (collected / needed().length * 100) + "%";
  count.textContent = collected + "/" + needed().length;
  const complete = questDone();
  quest.classList.toggle("quest-done", complete);
  quest.innerHTML = icon(complete ? "check" : "tag") + '<div><strong>Бонусне завдання</strong><span>' +
    currentLevel().quest.copy + (complete ? ' · виконано' : '') + '</span></div>';
  for (const { element, target } of markerData) {
    if (!target || target === checkout) continue;
    element.classList.toggle("inactive", !needed().includes(target.id) && target.id !== currentLevel().quest.id);
    element.classList.toggle("objective-done", isCollected(target.id) || target.id === currentLevel().quest.id && complete);
    element.classList.toggle("objective-quest", target.id === currentLevel().quest.id && !complete);
  }
}

function updateTimer(seconds) {
  clock.textContent = formatTime(seconds);
  sceneClock.textContent = formatTime(seconds);
  clock.parentElement.classList.toggle("danger", seconds <= 20);
  sceneClock.classList.toggle("danger", seconds <= 20);
  previousSecond = seconds;
}

function updateLevelPicker() {
  const first = levelPage * levelsPerPage;
  const last = Math.min(first + levelsPerPage, Math.max(levelsPerPage, unlocked + 2));
  const cards = Array.from({ length: last - first }, (_, offset) => {
    const index = first + offset;
    const rank = bestRanks[index];
    const locked = index > unlocked;
    const label = index === 0 ? "Навчання" : "Рівень " + levelNumber(index);
    return '<button type="button" data-level="' + index + '" aria-label="' + label +
      (rank ? ', ранг ' + rank : '') + (locked ? ', заблоковано' : '') + '" ' +
      (index === levelIndex ? 'aria-current="step"' : '') +
      (locked || state === "running" ? " disabled" : "") + '><b>' + levelNumber(index) +
      '</b><span>' + (rank || (locked ? "🔒" : index === 0 ? "Навчання" : "Забіг")) + '</span></button>';
  }).join("");
  const lastPage = Math.floor(unlocked / levelsPerPage);
  const label = levelNumber(first) + "–" + levelNumber(last - 1);
  const navButton = (direction, caption, arrow, atEdge) =>
    '<button type="button" data-page-step="' + direction + '" aria-label="' + caption + '"' +
    (atEdge || state === "running" ? ' disabled' : '') + '>' + arrow + '</button>';
  levelPicker.innerHTML = cards + (lastPage ? '<div class="level-pages">' +
    navButton(-1, "Попередні рівні", "‹", levelPage === 0) + '<span>' + label + '</span>' +
    navButton(1, "Наступні рівні", "›", levelPage === lastPage) + '</div>' : '');
}

function stockShelves() {
  const level = currentLevel();
  aisles.forEach((aisle, aisleIndex) => {
    const length = aisle.variants.length;
    const soldOut = (aisleIndex * 2 + level.saleOffset) % length;
    aisle.stock = aisle.variants.map((_, index) => level.empty.includes(aisle.id) || index === soldOut ? 0 : 2 + (index + aisleIndex) % 2);
    const exact = level.exact[aisle.id];
    if (exact !== undefined) aisle.stock[exact] = aisle.id === level.contest ? 1 : 2;
    aisle.sales = aisle.variants.map(() => 0);
    for (const index of aisle.deals) {
      const variant = (index + level.saleOffset) % length;
      aisle.sales[variant] = index % 2 === 0 ? 25 : 20;
    }
    if (level.quest.type === "discount" && aisle.id === level.quest.id) {
      const availableSale = aisle.stock.some((stock, index) => stock && aisle.sales[index]);
      if (!availableSale) aisle.sales[aisle.stock.findIndex(Boolean)] = 25;
    }
  });
}

function stopSceneTasks() {
  clearInterval(receiptTimer);
  scanner = null;
}

function reset(index = levelIndex) {
  stopSceneTasks();
  if (dialog.open) dialog.close();
  checkoutArrival = null;
  Object.assign(player, spawn);
  pressed.clear();
  basket.clear();
  miniGameScores.clear();
  reportedEmpty = false;
  levelIndex = index;
  levelPage = Math.floor(index / levelsPerPage);
  run = createRun(index, run);
  state = "ready";
  deadline = 0;
  closest = null;
  hint.hidden = true;
  talkHint.hidden = true;
  queueStatus.hidden = true;
  touchTalk.hidden = true;
  document.querySelector("#level-kicker").textContent = index === 0 ? "НАВЧАННЯ · 01" : "ЗАБІГ " + levelNumber(index);
  document.querySelector("#hud-level").textContent = "РІВЕНЬ " + levelNumber(index);
  document.querySelector("#level-title").textContent = currentLevel().name;
  document.querySelector("#level-description").textContent = currentLevel().description;
  stockShelves();
  const contest = currentLevel().contest;
  crowd.reset(aisleById(contest), exactVariant(contest));
  market?.refreshStore();
  primary.disabled = !market;
  primary.innerHTML = icon("play") + "<span>Почати забіг</span>";
  togglePhone(true);
  setNotice("");
  updateTimer(currentLevel().duration);
  updateList();
  updateLevelPicker();
}

function start() {
  if (!market || state !== "ready") return;
  state = "running";
  deadline = performance.now() + currentLevel().duration * 1000;
  primary.innerHTML = icon("phone") + "<span>Відкрити / сховати список</span>";
  updateLevelPicker();
  setNotice("Звір сорти в телефоні. E · полиця, F · розмова.");
  beep([440, 587, 740]);
}

function speak(speaker, text) {
  document.querySelector("#speaker").textContent = speaker;
  document.querySelector("#line").textContent = text;
  dialog.dataset.speaker = speaker === "Ніка" ? "nika" : speaker === "Олекса" ? "oleksa" : "shopper";
}

function sceneAction(label, onClick, secondary = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = secondary ? "scene-secondary" : "primary";
  button.textContent = label;
  button.onclick = onClick;
  sceneActions.append(button);
  return button;
}

function openScene(mode, target, title) {
  stopSceneTasks();
  pressed.clear();
  dialog.dataset.scene = mode;
  if (mode === "shopper") {
    const page = Math.floor(target.portraitIndex / 3) + 1;
    const source = "./assets/shoppers-" + page + ".png";
    if (shopperAtlas.getAttribute("src") !== source) shopperAtlas.src = source;
    shopperPortrait.classList.toggle("portrait-mirrored", ![2, 6].includes(target.portraitIndex));
    shopperPortrait.style.setProperty("--shopper-column", target.portraitIndex % 3);
  }
  document.querySelector("#dialog-kicker").textContent = mode === "shelf" ? "ПОЛИЦЯ · ВИБІР ТОВАРУ" : mode === "shopper" ? "РОЗМОВА В МАГАЗИНІ" : mode === "timeout" ? "ЗАБІГ ЗАВЕРШЕНО" : "НІКА · КАСИРКА";
  document.querySelector("#dialog-title").textContent = title;
  document.querySelector("#scene-background").style.backgroundImage = target ? 'url(' + market.sceneBackdrop(target) + ')' : "";
  dialogBody.replaceChildren();
  sceneActions.replaceChildren();
  if (!dialog.open) dialog.showModal();
}

function claimLastItem(shopper, aisle, variant) {
  if (aisle.stock[variant] !== 1) return false;
  aisle.stock[variant] = 0;
  market.refreshStore();
  setNotice(shopper.name + " забрав останній екземпляр · " + goalName(aisle.id) + ".");
  return true;
}

function collectItem(aisle, index) {
  const previous = basket.get(aisle.id);
  if (previous) aisle.stock[previous.index] += 1;
  const item = aisle.variants[index];
  const discount = discountFor(aisle, index);
  basket.set(aisle.id, { ...item, index, category: aisle.name, discount,
    cost: salePrice(item, discount), miniBonus: miniGameScores.get(aisle.id + ":" + index) || 0 });
  market.refreshStore();
  updateList();
  if (filled() === needed().length) {
    setNotice("Усе зі списку зібрано. Каса 01 праворуч.");
  } else if (needed().includes(aisle.id) && !isCollected(aisle.id)) {
    setNotice("У візку інший варіант. Потрібно: " + goalName(aisle.id) + ".");
  } else {
    setNotice(aisle.name + " у візку" + (discount ? " · знижка " + discount + "%" : "") + ".");
  }
  beep(discount ? [523, 659, 784] : [523, 659]);
}

const shopperDistance = actor => Math.hypot(player.x - actor.x, player.z - actor.z);

function talkToShopper() {
  if (dialog.open || expireIfNeeded(performance.now())) return;
  if (nearbyShopper) showShopper(nearbyShopper);
  else setNotice("Підійди ближче до покупця, щоб поговорити.");
}

function showShopper(actor) {
  openScene("shopper", actor, actor.name);
  if (actor.holding) {
    const card = document.createElement("section");
    card.className = "shopper-card";
    const heading = document.createElement("h3");
    heading.textContent = "Останній екземпляр у кошику";
    const item = document.createElement("p");
    item.textContent = goalName(actor.holding.aisle.id);
    card.append(heading, item);
    dialogBody.append(card);
  }

  speak(actor.name, actor.holding ? "А, тобі теж треба саме цей варіант? Я можу взяти інший, якщо знайдеться заміна." : actor.line);
  if (actor.holding) sceneAction("Домовитися про товар", () => haggle(actor));
  sceneAction("Запитати про магазин", () => speak(actor.name, actor.tip), Boolean(actor.holding));
  sceneAction("Повернутись у зал", () => dialog.close(), true);
}

function haggle(actor) {
  if (!actor.holding || expireIfNeeded(performance.now())) return;
  const { aisle, variant } = actor.holding;
  const alternate = aisle.variants.find((_, index) => index !== variant && aisle.stock[index] > 0);
  const plannedChoice = alternate?.name ?? "Підшукати заміну в іншому відділі";
  const rounds = [
    {
      question: "Мені треба щось замість цього. Як почнемо?",
      choices: ["Поясню, чому мені потрібен цей сорт, і допоможу знайти заміну.", "Попросити віддати товар без розмови.", "Запропонувати піти без покупок."],
      answer: 0
    },
    {
      question: "Я бачив на полиці «" + plannedChoice + "». Цей варіант мені підходить.",
      choices: [aisle.variants[variant].name, "Порадити вибрати щось навмання.", plannedChoice],
      answer: 2
    },
    {
      question: "Домовились про заміну. Що далі?",
      choices: ["Запропонувати путівку в інший магазин.", "Подякувати й забрати товар у свій візок.", "Змінити умови в останню мить."],
      answer: 1
    }
  ];
  let round = 0;
  let score = 0;
  const minimum = levelIndex === 0 ? 2 : 3;

  function prompt() {
    sceneActions.replaceChildren();
    sceneAction("Вийти з розмови", () => showShopper(actor), true);
    dialogBody.replaceChildren();
    const panel = document.createElement("section");
    panel.className = "shopper-card negotiation";
    const heading = document.createElement("h3");
    heading.textContent = "Домовленість · " + (round + 1) + " / " + rounds.length;
    const progressLine = document.createElement("p");
    progressLine.textContent = "Вдалі відповіді: " + score + " · потрібно " + minimum;
    panel.append(heading, progressLine);

    const { question, choices, answer } = rounds[round];
    speak(actor.name, question);
    choices.forEach((choice, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "scene-secondary";
      button.textContent = choice;
      button.onclick = () => {
        if (expireIfNeeded(performance.now())) return;
        score += Number(index === answer);
        round += 1;
        if (round < rounds.length) {
          prompt();
          return;
        }
        finishNegotiation();
      };
      panel.append(button);
    });
    dialogBody.append(panel);
    panel.querySelector("button").focus();
  }

  function finishNegotiation() {
    dialogBody.replaceChildren();
    sceneActions.replaceChildren();
    if (score >= minimum) {
      actor.holding = null;
      collectItem(aisle, variant);
      speak(actor.name, "Домовились! Забирай «" + aisle.variants[variant].name + "». Дякую за допомогу.");
      sceneAction("Повернутися в зал", () => dialog.close()).focus();
      return;
    }
    deadline -= 5000;
    if (expireIfNeeded(performance.now())) return;
    speak(actor.name, "Поки не домовились. Можемо спробувати ще раз. Розмова коштувала п’ять секунд.");
    sceneAction("Спробувати ще", () => haggle(actor)).focus();
    sceneAction("Повернутися в зал", () => dialog.close(), true);
  }

  prompt();
}

function updateSocial() {
  nearbyShopper = null;
  if (state === "running" && !dialog.open) {
    let bestDistance = 2.08;
    for (const actor of crowd.actors) {
      const distance = shopperDistance(actor);
      if (distance < bestDistance) {
        bestDistance = distance;
        nearbyShopper = actor;
      }
    }
    if (crowd.ahead !== null && Math.hypot(player.x - checkout.x, player.z - checkout.z) > 5) {
      crowd.leave();
      setNotice("Ти вийшов із черги.");
    }
  }
  talkHint.hidden = !nearbyShopper;
  touchTalk.hidden = !nearbyShopper;
  if (nearbyShopper && talkHint.dataset.shopper !== nearbyShopper.id) {
    talkHint.dataset.shopper = nearbyShopper.id;
    talkHint.innerHTML = "<kbd>F</kbd> Розмова · " + nearbyShopper.name;
  }
  const ahead = crowd.ahead;
  queueStatus.hidden = ahead === null || state !== "running" || dialog.open;
  const label = ahead === 0 ? "Твоя черга, натисни E" : "Каса 01 · попереду " + ahead;
  if (!queueStatus.hidden && queueStatus.textContent !== label) {
    queueStatus.textContent = label;
    if (ahead === 0) beep([587, 740]);
  }

  crowd.actors.forEach((actor, index) => {
    const label = shopperLabels[index];
    label.hidden = (!actor.holding && actor !== nearbyShopper) || state !== "running";
    if (label.hidden) return;
    const text = actor.holding ? actor.name + " · останній товар" : actor.name;
    if (label.textContent !== text) label.textContent = text;
    label.classList.toggle("holding-last", Boolean(actor.holding));
    const [x, y] = market.project(actor.x, 2.3, actor.z);
    label.style.left = x + "px";
    label.style.top = y + "px";
  });
}

function showShelf(aisle) {
  const saved = basket.get(aisle.id);
  const side = currentLevel().quest.id === aisle.id ? currentLevel().quest.type : null;
  const relevant = needed().includes(aisle.id) || side === "discount";
  const empty = !aisle.stock.some(Boolean);
  const exact = exactVariant(aisle.id);
  const holder = crowd.actors.find(actor => actor.holding?.aisle === aisle);
  const variants = aisle.variants;
  let selected = saved?.index ?? null;
  openScene("shelf", aisle, aisle.name);
  dialogBody.innerHTML = (exact === undefined ? '' : '<div class="exact-order">У списку · ' + variants[exact].name + '</div>') +
    '<div class="variants" role="group" aria-label="Варіанти товару">' + variants.map((item, index) => {
    const discount = discountFor(aisle, index);
    const owned = saved?.index === index;
    const inStock = aisle.stock[index] > 0;
    const buyer = holder?.holding.variant === index ? holder.name : null;
    const status = owned ? "У твоєму візку" : buyer ? "Останній екземпляр забрав покупець · " + buyer :
      !inStock ? "Немає в наявності" : side === "discount" && !discount ? "Без знижки" :
      aisle.stock[index] === 1 ? "Останній на полиці" : "";
    const buyable = relevant && (owned || inStock) && (side !== "discount" || discount);
    return '<button type="button" class="variant' + (exact === index ? ' requested-variant' : '') +
      '" aria-pressed="false" data-variant="' + index +
      '"' + (buyable ? "" : " disabled") + '><span class="variant-mark" style="--swatch:' + item.color +
      '" aria-hidden="true">' + aisle.icon + '</span><span class="variant-text">' + item.name +
      (status ? '<small>' + status + '</small>' : '') + '</span><span class="variant-price">' +
      (owned || inStock ? priceText(salePrice(item, discount)) : '—') +
      (discount && (owned || inStock) ? '<small>−' + discount + '%</small>' : "") + "</span></button>";
  }).join("") + '</div><div id="scanner-panel" class="scanner-panel" hidden></div>';
  const buttons = [...dialogBody.querySelectorAll("[data-variant]")];
  const scanPanel = document.querySelector("#scanner-panel");
  const key = () => aisle.id + ":" + selected;
  let buyButton;
  let gameButton;

  function updateChoice() {
    scanner = null;
    scanPanel.hidden = true;
    buttons.forEach((button, index) => {
      button.classList.toggle("selected", selected === index);
      button.setAttribute("aria-pressed", String(selected === index));
    });
    if (!buyButton) return;
    buyButton.disabled = selected === null;
    gameButton.hidden = selected === null || (aisle.id !== "apples" && !discountFor(aisle, selected)) || miniGameScores.has(key());
    if (selected !== null) {
      const bonus = miniGameScores.get(key());
      speak("Олекса", variants[selected].name + ". " + (exact !== undefined && exact !== selected ? "У списку інший варіант. Цей не зарахується." : bonus ? "Чудово. Ще +" + bonus + " балів." : aisle.id === "apples" ? "Можу зважити яблука для бонусу." :
        discountFor(aisle, selected) ? "Є знижка. Можу перевірити штрихкод." : "Беру цей варіант?"));
    }
  }

  if (relevant && !empty) {
    buyButton = sceneAction(saved ? "Замінити у візку" : "Покласти у візок", () => {
      if (selected === null || expireIfNeeded(performance.now())) return;
      const existing = basket.get(aisle.id);
      if (existing?.index === selected) {
        basket.set(aisle.id, { ...existing, miniBonus: miniGameScores.get(key()) || existing.miniBonus });
        dialog.close();
        return;
      }
      if (aisle.stock[selected] < 1) {
        showShelf(aisle);
        return;
      }
      aisle.stock[selected] -= 1;
      collectItem(aisle, selected);
      dialog.close();
    });
    gameButton = sceneAction(aisle.id === "apples" ? "Гра: ваги" : "Гра: сканер", () => {
      if (aisle.id === "apples") {
        if (selected === null || expireIfNeeded(performance.now())) return;
        gameButton.hidden = true;
        const targetWeight = [370, 430, 500, 550, 610][selected];
        showScale(scanPanel, targetWeight, () => {
          miniGameScores.set(key(), 5);
          updateChoice();
          speak("Олекса", "Рівно " + targetWeight + " г. Ще +5 балів.");
          buyButton.focus();
          beep([659, 880]);
        });
        return;
      }
      if (selected === null || expireIfNeeded(performance.now())) return;
      scanPanel.hidden = false;
      gameButton.hidden = true;
      const position = .55 + selected * .035;
      const zone = { from: position, to: position + .21 };
      scanPanel.innerHTML = '<div><strong>Сканер штрихкоду</strong><span>Зупини риску в зеленій зоні · +5 балів</span></div>' +
        '<div class="scan-track" aria-hidden="true"><span class="scan-zone" style="left:' + zone.from * 100 +
        '%;width:' + (zone.to - zone.from) * 100 + '%"></span><i></i></div><button class="scene-secondary" type="button">Сканувати</button>';
      const stop = scanPanel.querySelector("button");
      scanner = { ...zone, began: performance.now(), cursor: scanPanel.querySelector("i") };
      stop.focus();
      stop.onclick = () => {
        const now = performance.now();
        if (!scanner || expireIfNeeded(now)) return;
        const x = scannerPosition(now);
        const hit = x >= scanner.from && x <= scanner.to;
        miniGameScores.set(key(), hit ? 5 : 0);
        updateChoice();
        speak("Олекса", hit ? "Точно в ціль! +5 балів за сканування." : "Проскочив повз мітку. Товар усе одно можна взяти.");
        buyButton.focus();
        beep(hit ? [659, 880] : [330]);
      };
    }, true);
  } else if (empty && side === "report" && !reportedEmpty) {
    sceneAction("Повідомити про відсутність", () => {
      if (expireIfNeeded(performance.now())) return;
      reportedEmpty = true;
      updateList();
      speak("Олекса", "Готово. У телефоні позначив, що цього товару сьогодні немає.");
      sceneActions.replaceChildren();
      sceneAction("Повернутися до покупок", () => dialog.close()).focus();
      beep([523, 784]);
    });
  } else {
    sceneAction("Повернутися до покупок", () => dialog.close());
  }

  if (holder && exact === holder.holding.variant) {
    sceneAction("Поговорити · " + holder.name, () => {
      if (shopperDistance(holder) <= 4.25) showShopper(holder);
      else {
        dialog.close();
        setNotice("Знайди в проході позначку «" + holder.name + "» і натисни F.");
      }
    }, true);
  }
  for (const button of buttons) {
    button.onclick = () => {
      if (expireIfNeeded(performance.now())) return;
      selected = Number(button.dataset.variant);
      updateChoice();
    };
  }
  speak("Олекса", holder && exact === holder.holding.variant ? holder.name + " забрав останній екземпляр. Може, домовимось?" :
    empty ? "Порожня полиця. Тут сьогодні нічого не залишилося." : side === "discount" ? "У повідомленні просили взяти тільки за акцією." :
    relevant ? "Погляньмо, що є на полиці." : "Цього немає в сьогоднішньому списку.");
  updateChoice();
}

function showScale(panel, target, onSuccess) {
  let weight = 0;
  panel.hidden = false;
  panel.innerHTML = '<div class="scale-heading"><strong>Ваги · потрібно ' + target + ' г</strong>' +
    '<span>Додавай яблука, поки вага не збіжиться · +5 балів</span></div>' +
    '<output class="scale-value" aria-live="polite">0 г</output><div class="scale-weights"></div>';
  const output = panel.querySelector("output");
  const weights = panel.querySelector(".scale-weights");
  [120, 180, 250, 0].forEach(amount => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "scene-secondary";
    button.textContent = amount ? "+" + amount + " г" : "Скинути";
    button.onclick = () => {
      if (expireIfNeeded(performance.now())) return;
      weight = amount ? weight + amount : 0;
      output.textContent = weight + " г" + (weight > target ? " · забагато" : "");
      if (weight === target) onSuccess();
    };
    weights.append(button);
  });
  weights.querySelector("button").focus();
}

function scannerPosition(now) {
  const cycle = (now - scanner.began) / 790 % 2;
  return 1 - Math.abs(cycle - 1);
}

function receiptLine(label, value) {
  return "<div><dt>" + label + "</dt><dd>" + value + "</dd></div>";
}

function checkoutBasket(now) {
  const missing = needed().filter(id => !isCollected(id));
  if (missing.length === 0) {
    if (crowd.join() > 0) {
      setNotice("Місце у черзі зайнято. Коли Ніка покличе, натисни E.");
      return;
    }
    checkoutArrival = now;
  }
  openScene("checkout", checkout, "Каса 01");
  if (missing.length) {
    speak("Ніка", "Ще не все, Олексо. Залишилося взяти " +
      missing.map(goalName).join(", ") + ".");
    sceneAction("Повернутися в зал", () => dialog.close());
    return;
  }

  speak("Ніка", "Олекса, шо ти купив? Викладай покупки на стрічку.");
  sceneAction("Викласти покупки", () => {
    const items = [...basket.values()];
    let scanned = 0;
    let subtotal = 0;
    speak("Ніка", "Зараз просканую. Погляньмо, що в тебе у візку.");
    sceneActions.replaceChildren();
    dialogBody.innerHTML = '<section class="register"><h3>Покупки</h3><dl class="receipt" id="register-items"></dl>' +
      '<div class="register-total"><span>До сплати</span><strong>0,00 ₴</strong></div></section>';
    const registerList = document.querySelector("#register-items");
    const total = dialogBody.querySelector(".register-total strong");
    receiptTimer = setInterval(() => {
      if (!dialog.open || state !== "running") {
        clearInterval(receiptTimer);
        return;
      }
      const item = items[scanned++];
      registerList.insertAdjacentHTML("beforeend", receiptLine(item.category + " · " + item.name, priceText(item.cost)));
      subtotal += item.cost;
      total.textContent = priceText(subtotal);
      beep([900]);
      if (scanned < items.length) return;
      clearInterval(receiptTimer);
      speak("Ніка", questDone() ? "Усе пробила. І бонусне завдання виконано, гарно!" : "Готово. Можеш оплачувати.");
      sceneAction("Оплатити", () => finish(true, checkoutArrival)).focus();
    }, 180);
  });
}

function expireIfNeeded(now) {
  if (state === "running" && checkoutArrival === null && now >= deadline) {
    finish(false, now);
    return true;
  }
  return state !== "running";
}

function finish(success, now) {
  const time = timeLeft(now);
  const elapsed = Math.min(currentLevel().duration, Math.ceil(currentLevel().duration - time));
  const purchases = [...basket.values()];
  const discounts = purchases.filter(item => item.discount).length * 6;
  const miniPoints = purchases.reduce((sum, item) => sum + item.miniBonus, 0);
  const saved = purchases.reduce((sum, item) => sum + item.price - item.cost, 0);
  const sideBonus = questDone() ? 14 : 0;
  const speed = Math.max(0, Math.floor(time / currentLevel().duration * 100));
  const points = speed + discounts + miniPoints + sideBonus;
  const rank = points >= 105 ? "S" : points >= 83 ? "A" : points >= 58 ? "B" : "C";
  const next = levelIndex + 1;
  checkoutArrival = null;
  crowd.leave();
  queueStatus.hidden = true;
  state = "finished";
  if (success) {
    unlocked = Math.max(unlocked, next);
    if (!bestRanks[levelIndex] || "SABC".indexOf(rank) < "SABC".indexOf(bestRanks[levelIndex])) {
      bestRanks[levelIndex] = rank;
    }
    try {
      localStorage.setItem("oleksa-levels-v1", JSON.stringify({ unlocked, ranks: bestRanks }));
    } catch {
      // Keep the unlock and record in memory for this session.
    }
  }
  hint.hidden = true;
  primary.innerHTML = icon("reset") + "<span>Повторити забіг</span>";
  updateTimer(Math.ceil(time));
  updateLevelPicker();
  setNotice("");
  openScene(success ? "result" : "timeout", success ? checkout : null, success ? "Покупки пробито!" : "Час вийшов!");
  speak(success ? "Ніка" : "Олекса", success ? "Чек твій. Можеш почати наступний забіг або покращити свій ранг." :
    "Треба спробувати ще раз.");
  dialogBody.innerHTML = '<section class="register results">' +
    (success ? '<div class="rank" aria-label="Ранг ' + rank + '">' + rank + '</div>' : "") +
    '<dl class="receipt">' + receiptLine("Час", formatTime(elapsed)) + receiptLine("Зі списку", filled() + " / " + needed().length) +
    (success ? receiptLine("Заощаджено", priceText(saved)) + receiptLine("За швидкість", speed + " б.") +
      receiptLine("За знижки", "+" + discounts + " б.") + receiptLine("За мініігри", "+" + miniPoints + " б.") +
      receiptLine("За завдання", "+" + sideBonus + " б.") + receiptLine("Результат", points + " б.") : "") + '</dl></section>';
  if (success) sceneAction("Наступний забіг", () => { reset(next); start(); });
  sceneAction("Повторити забіг", () => { reset(levelIndex); start(); }, success);
  sceneActions.querySelector("button").focus();
  beep(success ? [523, 659, 784, 1047] : [392, 330, 262]);
}

function interact() {
  if (dialog.open) return;
  if (state === "ready") {
    start();
    return;
  }
  const now = performance.now();
  if (expireIfNeeded(now)) return;
  if (!closest) {
    setNotice("Підійди ближче до полиці або каси.");
    return;
  }
  if (closest === checkout) checkoutBasket(now);
  else showShelf(closest);
}

function blocked(x, z, radius) {
  if (Math.abs(x) > edgeX - .29 - radius || Math.abs(z) > edgeZ - .29 - radius) return true;
  return cartBlocks.some(([left, right, back, front]) =>
    x > left - radius && x < right + radius && z > back - radius && z < front + radius);
}

function move(delta, now) {
  player.moving = false;
  if (state !== "running" || dialog.open || expireIfNeeded(now)) return;
  const horizontal = Number(pressed.has("KeyD") || pressed.has("ArrowRight")) -
    Number(pressed.has("KeyA") || pressed.has("ArrowLeft"));
  const vertical = Number(pressed.has("KeyS") || pressed.has("ArrowDown")) -
    Number(pressed.has("KeyW") || pressed.has("ArrowUp"));
  if (!horizontal && !vertical) return;
  const [axisX, , axisZ] = market.right;
  const vectorLength = Math.hypot(horizontal, vertical);
  const x = (axisX * horizontal - axisZ * vertical) / vectorLength;
  const z = (axisZ * horizontal + axisX * vertical) / vectorLength;
  const desired = Math.atan2(x, z);
  const angleDelta = Math.atan2(Math.sin(desired - player.angle), Math.cos(desired - player.angle));
  player.angle += angleDelta * Math.min(1, delta * 17);
  player.sprinting = pressed.has("ShiftLeft") || pressed.has("ShiftRight");
  const distance = delta * (player.sprinting ? 7.3 : 4.9);
  const nextX = player.x + x * distance;
  const nextZ = player.z + z * distance;
  if (!blocked(nextX, player.z, .43)) {
    player.x = nextX;
    player.moving ||= x !== 0;
  }
  if (!blocked(player.x, nextZ, .43)) {
    player.z = nextZ;
    player.moving ||= z !== 0;
  }
}

function updateInteraction() {
  let best = Infinity;
  closest = null;
  if (state === "running") {
    for (const target of [...aisles, checkout]) {
      const dx = Math.abs(player.x - target.x);
      const dz = Math.abs(player.z - target.z);
      const distance = Math.hypot(dx, dz);
      const allowed = target === checkout ? distance < 1.68 : dz < 2.27 && dx < 2.82;
      if (allowed && distance < best) {
        best = distance;
        closest = target;
      }
    }
  }
  hint.hidden = !closest;
  if (closest && hint.dataset.target !== closest.id) {
    hint.dataset.target = closest.id;
    hint.innerHTML = "<kbd>E</kbd>" + (closest === checkout ? "Підійти до касирки" : "Вибрати · " + closest.name);
  }
}

function frame(now) {
  const delta = Math.min((now - lastFrame) / 1000, .05);
  lastFrame = now;
  if (state === "running" && !expireIfNeeded(now)) {
    const seconds = Math.ceil(timeLeft(now));
    if (seconds !== previousSecond) updateTimer(seconds);
  }
  if (scanner) scanner.cursor.style.left = scannerPosition(now) * 100 + "%";
  move(delta, now);
  if (!dialog.open && state !== "finished") crowd.update(delta, state === "running");
  market.render(player, [...basket.values()], now, crowd.actors);
  updateInteraction();
  updateSocial();
  for (const marker of markerData) {
    const isPlayer = marker.className === "player";
    const [x, y] = market.project(isPlayer ? player.x : marker.x, isPlayer ? 2.25 : marker.y, isPlayer ? player.z : marker.z);
    marker.element.style.left = x + "px";
    marker.element.style.top = y + "px";
    marker.element.classList.toggle("close", Boolean(closest && closest === marker.target));
  }
  requestAnimationFrame(frame);
}

window.addEventListener("keydown", event => {
  if (dialog.open || event.ctrlKey || event.metaKey || event.altKey) return;
  if (movementKeys.has(event.code)) {
    event.preventDefault();
    pressed.add(event.code);
  } else if (!event.repeat && event.code === "KeyE") {
    event.preventDefault();
    interact();
  } else if (!event.repeat && event.code === "KeyF") {
    event.preventDefault();
    talkToShopper();
  } else if (!event.repeat && event.code === "KeyP") {
    event.preventDefault();
    togglePhone();
  }
});
window.addEventListener("keyup", event => pressed.delete(event.code));
window.addEventListener("blur", () => pressed.clear());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pressed.clear();
  syncAtmosphere();
});
document.querySelectorAll("[data-move]").forEach(button => {
  button.addEventListener("pointerdown", event => {
    pressed.add(button.dataset.move);
    button.setPointerCapture(event.pointerId);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(type, () => pressed.delete(button.dataset.move));
  }
});
document.querySelector("#touch-action").onclick = interact;
touchTalk.onclick = talkToShopper;
document.querySelector("#close-dialog").onclick = () => dialog.close();
dialog.addEventListener("close", () => {
  if (dialog.open) return;
  stopSceneTasks();
  if (state === "running" && checkoutArrival !== null) {
    deadline += performance.now() - checkoutArrival;
    checkoutArrival = null;
  }
  if (state === "finished") primary.focus({ preventScroll: true });
});
phoneToggle.onclick = () => togglePhone();
levelPicker.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  if (button.dataset.pageStep) {
    const step = Number(button.dataset.pageStep);
    levelPage += step;
    updateLevelPicker();
    const next = levelPicker.querySelector('[data-page-step="' + step + '"]:enabled');
    (next || levelPicker.querySelector("[data-level]:enabled"))?.focus();
    return;
  }
  const index = Number(button.dataset.level);
  if (index !== levelIndex) reset(index);
});
document.querySelector("#restart").onclick = () => reset(levelIndex);
primary.onclick = () => {
  if (state === "finished") reset(levelIndex);
  if (state === "ready") start();
  else if (state === "running") togglePhone();
};
sound.onclick = () => {
  isMuted = !isMuted;
  toggleAtmosphere(!isMuted);
  const label = isMuted ? "Увімкнути звук і музику" : "Вимкнути звук і музику";
  sound.innerHTML = icon(isMuted ? "mute" : "sound");
  sound.title = label;
  sound.setAttribute("aria-label", label);
  sound.setAttribute("aria-pressed", String(!isMuted));
  if (!isMuted) beep([523, 659]);
};

try {
  stockShelves();
  market = window.createMarket(document.querySelector("#world"), aisles, checkout, marketPlan);
} catch (error) {
  document.querySelector("#stage-error").hidden = false;
  console.error(error);
}
reset(unlocked);
if (market) requestAnimationFrame(frame);
