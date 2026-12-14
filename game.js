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
const notice = document.querySelector("#notice");
const primary = document.querySelector("#primary");
const dialog = document.querySelector("#dialog");
const dialogBody = document.querySelector("#dialog-body");
const sceneClock = document.querySelector("#scene-clock");
const sceneActions = document.querySelector("#scene-actions");
const phoneToggle = document.querySelector("#phone-toggle");
const phoneContent = document.querySelector("#phone-content");
const sound = document.querySelector("#sound");
const markers = document.querySelector("#markers");
const levelPicker = document.querySelector("#level-picker");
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
let unlocked = 0;
let bestRanks = {};
try {
  const saved = JSON.parse(localStorage.getItem("oleksa-levels-v1")) || {};
  if (Number.isInteger(saved.unlocked)) unlocked = Math.min(levels.length - 1, Math.max(0, saved.unlocked));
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
let audioContext;
let market;

const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const currentLevel = () => levels[levelIndex];
const needed = () => currentLevel().shopping;
const filled = () => needed().filter(id => basket.has(id)).length;
const timeLeft = now => Math.max(0, (deadline - (checkoutArrival ?? now)) / 1000);
const priceText = price => money.format(price) + " ₴";
const levelNumber = index => String(index + 1).padStart(2, "0");
const formatTime = seconds => String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
const discountFor = (aisle, index) => aisle.sales[index] || 0;
const salePrice = (item, discount) => Math.round(item.price * (100 - discount)) / 100;
const questDone = () => currentLevel().quest.type === "report" ? reportedEmpty : basket.has(currentLevel().quest.id);

function beep(notes) {
  if (isMuted) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  audioContext ??= new Audio();
  if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
  notes.forEach((note, index) => {
    const start = audioContext.currentTime + index * .09;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = note;
    gain.gain.setValueAtTime(.001, start);
    gain.gain.exponentialRampToValueAtTime(.11, start + .019);
    gain.gain.exponentialRampToValueAtTime(.001, start + .11);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + .12);
  });
}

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
    const aisle = aisles.find(item => item.id === id);
    const item = basket.get(id);
    return '<li class="' + (item ? "done" : "") + '"><span class="product-icon" style="--product-bg:' + aisle.accent + '33" aria-hidden="true">' + aisle.icon +
      '</span><span class="product-name">' + aisle.name + '</span>' +
      (item?.discount ? '<span class="deal">−' + item.discount + '%</span>' : "") +
      '<span class="box-check" role="img" aria-label="' + (item ? "У візку" : "Ще потрібно купити") + '">' +
      (item ? icon("check") : "") + '</span></li>';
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
    element.classList.toggle("objective-done", basket.has(target.id) || target.id === currentLevel().quest.id && complete);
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
  levelPicker.innerHTML = levels.map((level, index) => {
    const rank = bestRanks[index];
    return '<button type="button" data-level="' + index + '" aria-label="' + level.name +
      (index > unlocked ? ', заблоковано' : '') + '" ' + (index === levelIndex ? 'aria-current="step"' : '') +
      (index > unlocked || state === "running" ? " disabled" : "") + '><b>' + levelNumber(index) +
      '</b><span>' + (rank ? rank : index > unlocked ? "🔒" : "Забіг") + '</span></button>';
  }).join("");
}

function stockShelves(randomize) {
  const level = currentLevel();
  const shift = randomize ? 1 + Math.floor(Math.random() * 4) : 0;
  aisles.forEach((aisle, aisleIndex) => {
    const length = aisle.variants.length;
    const soldOut = (aisleIndex * 2 + level.saleOffset + shift) % length;
    aisle.stock = aisle.variants.map((_, index) => !level.empty.includes(aisle.id) && index !== soldOut);
    aisle.sales = aisle.variants.map(() => 0);
    for (const index of aisle.deals) {
      const variant = (index + level.saleOffset + shift) % length;
      aisle.sales[variant] = index % 2 === 0 ? 25 : 20;
    }
    if (level.quest.type === "discount" && aisle.id === level.quest.id) {
      const availableSale = aisle.stock.some((stock, index) => stock && aisle.sales[index]);
      if (!availableSale) aisle.sales[(soldOut + 1) % length] = 25;
    }
  });
}

function stopSceneTasks() {
  clearInterval(receiptTimer);
  scanner = null;
}

function reset(index = levelIndex, randomize = false) {
  stopSceneTasks();
  if (dialog.open) dialog.close();
  checkoutArrival = null;
  Object.assign(player, spawn);
  pressed.clear();
  basket.clear();
  miniGameScores.clear();
  reportedEmpty = false;
  levelIndex = index;
  state = "ready";
  deadline = 0;
  closest = null;
  hint.hidden = true;
  document.querySelector("#level-kicker").textContent = "ЗАБІГ " + levelNumber(index);
  document.querySelector("#hud-level").textContent = "РІВЕНЬ " + levelNumber(index);
  document.querySelector("#level-title").textContent = currentLevel().name;
  document.querySelector("#level-description").textContent = currentLevel().description;
  stockShelves(randomize);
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
  setNotice("Підійди до полиці й натисни E.");
  beep([440, 587, 740]);
}

function speak(speaker, text) {
  document.querySelector("#speaker").textContent = speaker;
  document.querySelector("#line").textContent = text;
  dialog.dataset.speaker = speaker === "Ніка" ? "nika" : "oleksa";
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
  document.querySelector("#dialog-kicker").textContent = mode === "shelf" ? "ПОЛИЦЯ · ВИБІР ТОВАРУ" : mode === "timeout" ? "ЗАБІГ ЗАВЕРШЕНО" : "НІКА · КАСИРКА";
  document.querySelector("#dialog-title").textContent = title;
  document.querySelector("#scene-background").style.backgroundImage = target ? 'url(' + market.sceneBackdrop(target) + ')' : "";
  dialogBody.replaceChildren();
  sceneActions.replaceChildren();
  if (!dialog.open) dialog.showModal();
}

function showShelf(aisle) {
  const saved = basket.get(aisle.id);
  const side = currentLevel().quest.id === aisle.id ? currentLevel().quest.type : null;
  const relevant = needed().includes(aisle.id) || side === "discount";
  const empty = !aisle.stock.some(Boolean);
  const variants = aisle.variants;
  let selected = saved?.index ?? null;
  openScene("shelf", aisle, aisle.name);
  dialogBody.innerHTML = '<div class="variants" role="group" aria-label="Варіанти товару">' + variants.map((item, index) => {
    const discount = discountFor(aisle, index);
    const status = !aisle.stock[index] ? "Немає в наявності" : side === "discount" && !discount ? "Без знижки" : "";
    const buyable = relevant && aisle.stock[index] && (side !== "discount" || discount);
    return '<button type="button" class="variant" aria-pressed="false" data-variant="' + index +
      '"' + (buyable ? "" : " disabled") + '><span class="variant-mark" style="--swatch:' + item.color +
      '" aria-hidden="true">' + aisle.icon + '</span><span class="variant-text">' + item.name +
      (status ? '<small>' + status + '</small>' : '') + '</span><span class="variant-price">' +
      (aisle.stock[index] ? priceText(salePrice(item, discount)) : '—') +
      (aisle.stock[index] && discount ? '<small>−' + discount + '%</small>' : "") + "</span></button>";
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
      speak("Олекса", variants[selected].name + ". " + (bonus ? "Чудово. Ще +" + bonus + " балів." : aisle.id === "apples" ? "Можу зважити яблука для бонусу." :
        discountFor(aisle, selected) ? "Є знижка. Можу перевірити штрихкод." : "Беру цей варіант?"));
    }
  }

  if (relevant && !empty) {
    buyButton = sceneAction(saved ? "Замінити у візку" : "Покласти у візок", () => {
      if (selected === null || expireIfNeeded(performance.now())) return;
      const item = variants[selected];
      const discount = discountFor(aisle, selected);
      basket.set(aisle.id, { ...item, index: selected, category: aisle.name, discount,
        cost: salePrice(item, discount), miniBonus: miniGameScores.get(key()) || 0 });
      updateList();
      dialog.close();
      setNotice(filled() === needed().length ? "Усе зі списку зібрано. Каса 01 праворуч." :
        aisle.name + " у візку" + (discount ? " · знижка " + discount + "%" : "") + ".");
      beep(discount ? [523, 659, 784] : [523, 659]);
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
    sceneAction("Повідомити, що яєць немає", () => {
      if (expireIfNeeded(performance.now())) return;
      reportedEmpty = true;
      updateList();
      speak("Олекса", "Готово. У телефоні позначив, що яєць немає.");
      sceneActions.replaceChildren();
      sceneAction("Повернутися до покупок", () => dialog.close()).focus();
      beep([523, 784]);
    });
  } else {
    sceneAction("Повернутися до покупок", () => dialog.close());
  }

  for (const button of buttons) {
    button.onclick = () => {
      if (expireIfNeeded(performance.now())) return;
      selected = Number(button.dataset.variant);
      updateChoice();
    };
  }
  speak("Олекса", empty ? "Порожня полиця. Тут сьогодні нічого не залишилося." :
    side === "discount" ? "У повідомленні просили взяти тільки за акцією." :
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
  const missing = needed().filter(id => !basket.has(id));
  if (missing.length === 0) checkoutArrival = now;
  openScene("checkout", checkout, "Каса 01");
  if (missing.length) {
    speak("Ніка", "Ще не все, Олексо. Залишилося взяти " +
      missing.map(id => aisles.find(aisle => aisle.id === id).name.toLowerCase()).join(", ") + ".");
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
      registerList.insertAdjacentHTML("beforeend", receiptLine(item.category, priceText(item.cost)));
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
  state = "finished";
  if (success) {
    unlocked = Math.max(unlocked, Math.min(next, levels.length - 1));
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
  speak(success ? "Ніка" : "Олекса", success ? (next < levels.length ? "Чек твій. Наступний список уже в телефоні." :
    "Усі три забіги позаду. Можеш повернутися й покращити ранг.") : "Треба спробувати ще раз.");
  dialogBody.innerHTML = '<section class="register results">' +
    (success ? '<div class="rank" aria-label="Ранг ' + rank + '">' + rank + '</div>' : "") +
    '<dl class="receipt">' + receiptLine("Час", formatTime(elapsed)) + receiptLine("Зі списку", filled() + " / " + needed().length) +
    (success ? receiptLine("Заощаджено", priceText(saved)) + receiptLine("За швидкість", speed + " б.") +
      receiptLine("За знижки", "+" + discounts + " б.") + receiptLine("За мініігри", "+" + miniPoints + " б.") +
      receiptLine("За завдання", "+" + sideBonus + " б.") + receiptLine("Результат", points + " б.") : "") + '</dl></section>';
  if (success && next < levels.length) {
    sceneAction("Наступний забіг", () => { reset(next); start(); });
  }
  sceneAction("Повторити забіг", () => { reset(levelIndex, true); start(); }, success && next < levels.length);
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
  market.render(player, [...basket.values()], now);
  updateInteraction();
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
  } else if (!event.repeat && event.code === "KeyP") {
    event.preventDefault();
    togglePhone();
  }
});
window.addEventListener("keyup", event => pressed.delete(event.code));
window.addEventListener("blur", () => pressed.clear());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pressed.clear();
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
  const button = event.target.closest("[data-level]");
  if (button && !button.disabled) reset(Number(button.dataset.level));
});
document.querySelector("#restart").onclick = () => reset(levelIndex, state !== "ready");
primary.onclick = () => {
  if (state === "finished") reset(levelIndex, true);
  if (state === "ready") start();
  else if (state === "running") togglePhone();
};
sound.onclick = () => {
  isMuted = !isMuted;
  const label = isMuted ? "Увімкнути звук" : "Вимкнути звук";
  sound.innerHTML = icon(isMuted ? "mute" : "sound");
  sound.title = label;
  sound.setAttribute("aria-label", label);
  sound.setAttribute("aria-pressed", String(!isMuted));
  if (!isMuted) beep([523, 659]);
};

try {
  stockShelves(false);
  market = window.createMarket(document.querySelector("#world"), aisles, checkout, marketPlan);
} catch (error) {
  document.querySelector("#stage-error").hidden = false;
  console.error(error);
}
reset();
if (market) requestAnimationFrame(frame);
