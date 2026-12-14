"use strict";

const shopperProfiles = [
  { name: "Марта", coat: "#bd6c82", skin: "#e9b79a", hair: "#76494e", style: "long",
    line: "Заходила по хліб, а тепер маю цілий кошик. У тебе теж так?", tip: "Рис, сир і чай стоять у ближньому ряду." },
  { name: "Данило", coat: "#68a39a", skin: "#c8896f", hair: "#44313b", style: "cap",
    line: "Я нарешті вивчив, де тут кава. Хоча дивлюсь на цінники довше, ніж шукаю полицю.", tip: "Знижки позначені зеленими цінниками. А от конкретний сорт краще звірити з телефоном." },
  { name: "Леся", coat: "#d4a365", skin: "#efc5aa", hair: "#a46543", style: "long",
    line: "Вечерю можна вигадати на ходу, якщо спочатку подивитися, що є в наявності.", tip: "Молоко й борошно у дальньому ряду. А якщо потрібна порада, спитай когось у проході." },
  { name: "Остап", coat: "#829bd0", skin: "#d69879", hair: "#45364e", style: "cap",
    line: "Обіцяв купити лише чай. Але я ж не обіцяв, що не буду дивитися на шоколад.", tip: "Ярлик із назвою товару в телефоні іноді уточнює сорт. Перевір, перш ніж стати в чергу." },
  { name: "Софія", coat: "#9e7cb8", skin: "#ecc2ad", hair: "#58404e", style: "long",
    line: "Ніка сьогодні сама за касою. Зате кожного пам’ятає, навіть якщо просто прийшов по сік.", tip: "Коли все зібрав, натисни E біля каси, щоб зайняти місце у черзі." },
  { name: "Тарас", coat: "#8ea671", skin: "#ce967a", hair: "#645147", style: "short",
    line: "Поки я порівнював ціни, сусід забрав останню пачку. Буває!", tip: "Якщо покупець забрав потрібний товар, можна запропонувати йому інший варіант." },
  { name: "Іра", coat: "#bf817c", skin: "#e2ad90", hair: "#a15d44", style: "long",
    line: "На вечерю готую для друзів. Вони ще сперечаються про десерт.", tip: "Перевір верхню частину списку в телефоні. Для деяких покупок є точна назва." },
  { name: "Богдан", coat: "#6491a8", skin: "#dda381", hair: "#41323a", style: "cap",
    line: "Я тут після роботи. Думав, що всі вже розійшлися.", tip: "Черга рухається сама. Залишайся біля каси, якщо вже зайняв місце." },
  { name: "Юля", coat: "#ab8d60", skin: "#e2b090", hair: "#715047", style: "long",
    line: "Після довгого дня тут навіть музика якась заспокійлива.", tip: "Спочатку збери обов’язковий список. Завдання внизу телефону дає додаткові бали." }
];

const walkRoutes = [
  [[-16.8, 9.55], [-16.8, 2.55], [-10.55, 2.55], [-10.55, 9.55]],
  [[-6.8, -4.65], [-3.55, -4.65], [-3.55, 2.6], [-7.4, 2.6], [-10.65, 2.6], [-10.65, -4.65]],
  [[7.15, 9.3], [10.55, 9.3], [10.55, 2.45], [7.15, 2.45], [3.6, 2.45], [3.6, 9.3]],
  [[-2.8, -10.0], [3.55, -10.0], [3.55, -4.35], [.8, -4.35], [-3.4, -4.35], [-3.4, -10.0]],
  [[8.8, -10.2], [10.72, -10.2], [10.72, -4.65], [6.9, -4.65], [3.45, -4.65], [3.45, -10.2]]
];

function createCrowd(register, onClaim) {
  const actors = shopperProfiles.map((profile, index) => ({
    ...profile, id: "shopper-" + index, portraitIndex: index, speed: 1.55 + index % 4 * .21,
    x: 0, z: 0, angle: 0, moving: false, route: [],
    next: 0, wait: 0, kind: "roam", holding: null
  }));
  const rival = actors[5];
  const cashiersLine = actors.slice(6);
  const queueXs = [14.65, 13.44, 12.23];
  const lineZ = register.z - .42;
  let queue = [];
  let nextCheckout = 0;
  let planned = null;
  let raceTime = 0;
  let ticket = null;

  function send(actor, route, place = false) {
    actor.route = route;
    actor.next = place && route.length > 1 ? 1 : 0;
    actor.wait = 0;
    if (place) [actor.x, actor.z] = route[0];
  }

  function reset(aisle, variant) {
    queue = [...cashiersLine];
    nextCheckout = 4500;
    raceTime = 0;
    ticket = null;
    planned = { aisle, variant, entered: false };
    actors.forEach(actor => {
      actor.kind = "roam";
      actor.holding = null;
      actor.angle = Math.PI / 2;
      actor.moving = false;
    });
    walkRoutes.forEach((route, index) => send(actors[index], route, true));
    send(rival, [[aisle.x + 3.5, aisle.z + 3.5]], true);
    cashiersLine.forEach((actor, index) => {
      actor.kind = "queue";
      send(actor, [[queueXs[index], lineZ]], true);
    });
  }

  function step(actor, delta) {
    actor.moving = false;
    if (!actor.route.length) return false;
    if (actor.wait > 0) {
      actor.wait -= delta;
      return false;
    }
    const [x, z] = actor.route[actor.next];
    const dx = x - actor.x;
    const dz = z - actor.z;
    const distance = Math.hypot(dx, dz);
    const stride = actor.speed * delta;
    if (distance > stride) {
      actor.x += dx / distance * stride;
      actor.z += dz / distance * stride;
      const turn = Math.atan2(dx, dz) - actor.angle;
      actor.angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 12);
      actor.moving = true;
      return false;
    }
    actor.x = x;
    actor.z = z;
    actor.next += 1;
    if (actor.next < actor.route.length) {
      actor.wait = actor.kind === "roam" ? .35 + actor.speed / 4 : 0;
      return false;
    }
    if (actor.kind === "roam" && actor.route.length > 1) {
      actor.next = 0;
      actor.wait = .8;
      return false;
    }
    actor.route = [];
    return true;
  }

  function lineUp() {
    queue.forEach((actor, index) => {
      const slot = index + (ticket !== null && index >= ticket ? 1 : 0);
      send(actor, [[queueXs[0] - 1.21 * slot, lineZ]]);
    });
  }

  function updateQueue() {
    if (queue.length < 3) {
      const returning = cashiersLine.find(actor => actor.kind === "exit" && actor.route.length === 0 && raceTime >= actor.rejoinAt);
      if (returning) {
        returning.kind = "queue";
        queue.push(returning);
        lineUp();
      }
    }
    if (raceTime < nextCheckout || ticket === 0 || queue[0]?.route.length) return;
    const served = queue.shift();
    if (!served) return;
    if (ticket !== null) ticket = Math.max(0, ticket - 1);
    served.kind = "exit";
    served.rejoinAt = raceTime + 4200;
    send(served, [[14.65, lineZ + 2.05], [17.1, lineZ + 2.75], [13.2, lineZ + 3.15], [10.5, lineZ + 1.3]]);
    lineUp();
    nextCheckout = raceTime + 4900;
  }

  function update(delta, running) {
    if (running) {
      raceTime += delta * 1000;
      if (!planned.entered && raceTime >= 14000) {
        planned.entered = true;
        const { aisle } = planned;
        rival.kind = "claim";
        send(rival, [[aisle.x + 3.5, aisle.z + 2.35], [aisle.x, aisle.z + 2.35]]);
      }
      updateQueue();
    }
    for (const actor of actors) {
      if (!step(actor, delta)) continue;
      if (actor.kind === "claim") {
        const { aisle, variant } = planned;
        if (onClaim(actor, aisle, variant)) actor.holding = { aisle, variant };
        const z = aisle.z + 2.35;
        const turn = z + (aisle.x === -14 && aisle.z === 7 ? .55 : 1.55);
        actor.kind = "roam";
        send(actor, [[aisle.x + 2.25, z], [aisle.x + 2.25, turn], [aisle.x - 1.6, turn], [aisle.x - 1.6, z]]);
      } else if (actor.kind === "queue") {
        actor.angle = Math.PI / 2;
      }
    }
  }

  function join() {
    if (ticket === null) ticket = queue.length;
    return ticket;
  }

  function leave() {
    if (ticket === null) return;
    ticket = null;
    lineUp();
  }

  return {
    actors, reset, update, join, leave,
    get ahead() { return ticket; }
  };
}
