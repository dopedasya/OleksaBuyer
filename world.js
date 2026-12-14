"use strict";

window.createMarket = function createMarket(canvas, aisles, checkout, plan) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) throw new Error("WebGL unavailable");

  function shader(type, source) {
    const shaderObject = gl.createShader(type);
    gl.shaderSource(shaderObject, source);
    gl.compileShader(shaderObject);
    if (!gl.getShaderParameter(shaderObject, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shaderObject));
    }
    return shaderObject;
  }

  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, `
    attribute vec3 position;
    attribute vec4 color;
    uniform vec3 origin;
    uniform vec3 right;
    uniform vec3 up;
    uniform vec3 toward;
    uniform vec2 size;
    varying vec4 pigment;
    void main() {
      vec3 point = position - origin;
      gl_Position = vec4(dot(right, point) / size.x, dot(up, point) / size.y, -dot(toward, point) / 60.0, 1.0);
      pigment = color;
    }
  `));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying vec4 pigment;
    void main() { gl_FragColor = pigment; }
  `));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  const positions = gl.getAttribLocation(program, "position");
  const colors = gl.getAttribLocation(program, "color");
  gl.enableVertexAttribArray(positions);
  gl.enableVertexAttribArray(colors);
  const uniforms = Object.fromEntries(["origin", "right", "up", "toward", "size"].map(
    name => [name, gl.getUniformLocation(program, name)]
  ));
  const fixedBuffer = gl.createBuffer();
  const actorBuffer = gl.createBuffer();
  const colorCache = new Map();
  const right = [.932, 0, -.3625];
  const up = [-.219, .797, -.563];
  const toward = [.289, .604, .743];
  const origin = [0, 1.03, 0];
  const captures = new Map();
  const halfStoreX = plan.columns * plan.tileX / 2;
  const halfStoreZ = plan.rows * plan.tileZ / 2;
  let width = 0;
  let height = 0;
  let halfWidth = 1;
  let halfHeight = 1;
  let pixelRatio = 0;

  function color(hex) {
    if (!colorCache.has(hex)) {
      const number = parseInt(hex.slice(1), 16);
      colorCache.set(hex, [(number >> 16) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255]);
    }
    return colorCache.get(hex);
  }

  function vertex(mesh, point, pigment, shade, alpha) {
    mesh.push(...point, pigment[0] * shade, pigment[1] * shade, pigment[2] * shade, alpha);
  }

  function face(mesh, corners, hex, shade, alpha = 1) {
    const pigment = color(hex);
    const order = corners.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
    for (const index of order) vertex(mesh, corners[index], pigment, shade, alpha);
  }

  const boxFaces = [
    [[4, 7, 6, 5], 1.04], [[0, 1, 2, 3], .62], [[3, 2, 6, 7], .88],
    [[0, 4, 5, 1], .75], [[1, 5, 6, 2], .71], [[0, 3, 7, 4], .94]
  ];

  function box(mesh, x, y, z, w, h, d, hex, transform) {
    const points = [
      [-w, -h, -d], [w, -h, -d], [w, -h, d], [-w, -h, d],
      [-w, h, -d], [w, h, -d], [w, h, d], [-w, h, d]
    ].map(([a, b, c]) => {
      const point = [x + a / 2, y + b / 2, z + c / 2];
      return transform ? transform(point) : point;
    });
    for (const [indices, shade] of boxFaces) face(mesh, indices.map(index => points[index]), hex, shade);
  }

  function cylinder(mesh, x, y, z, radius, h, hex, transform, sides = 10) {
    const circle = Array.from({ length: sides }, (_, i) => {
      const angle = i * Math.PI * 2 / sides;
      return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
    });
    const at = (a, b, c) => transform ? transform([a, b, c]) : [a, b, c];
    circle.forEach(([a, c], i) => {
      const [b, d] = circle[(i + 1) % sides];
      const top = y + h / 2;
      const bottom = y - h / 2;
      face(mesh, [at(x, top, z), at(a, top, c), at(b, top, d)], hex, 1);
      face(mesh, [at(a, bottom, c), at(b, bottom, d), at(b, top, d), at(a, top, c)],
        hex, .86 + .14 * Math.cos(i * Math.PI * 2 / sides + .7));
    });
  }

  function shadow(mesh, x, z, w, d, alpha = .24) {
    for (let i = 0; i < 18; i += 1) {
      const a = i * Math.PI / 9;
      const b = (i + 1) * Math.PI / 9;
      face(mesh, [[x, .008, z], [x + Math.cos(a) * w, .008, z + Math.sin(a) * d],
        [x + Math.cos(b) * w, .008, z + Math.sin(b) * d]], "#634761", 1, alpha);
    }
  }

  function transform(x, z, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return ([a, y, b]) => [x + c * a + s * b, y, z - s * a + c * b];
  }

  function person(mesh, x, z, angle, stride, cashier = false, shopper) {
    const at = transform(x, z, angle);
    const part = (...args) => box(mesh, ...args, at);
    const skin = shopper?.skin ?? (cashier ? "#ebc1c1" : "#e6b392");
    const hair = shopper?.hair ?? (cashier ? "#302139" : "#735344");
    const hoodie = shopper?.coat ?? (cashier ? "#35253e" : "#302e39");
    for (const side of [-1, 1]) {
      const offset = stride * side;
      part(side * .17, .37 + Math.abs(offset) * .3, offset, .25, .64, .28, cashier ? "#3e314c" : "#55525c");
      part(side * .17, .12 + Math.abs(offset) * .3, offset + .07, .28, .19, .42, "#2b2536");
      if (!cashier) part(side * .17, .052 + Math.abs(offset) * .3, offset + .08, .28, .056, .43, "#d0c6ca");
      part(side * .42, 1.09, cashier ? .12 : .17 + offset * .38, .19, .53, .23, hoodie);
      part(side * .42, .84, cashier ? .22 : .31 + offset * .38, .18, .19, .22, skin);
    }
    part(0, 1.05, 0, .65, .65, .42, hoodie);
    part(0, .79, cashier ? 0 : .205, cashier ? .7 : .32, .19, cashier ? .46 : .034, cashier ? "#4a2c56" : "#403c47");
    part(0, 1.35, -.11, .54, .22, .37, cashier ? "#66447e" : "#3b3945");
    part(0, 1.45, 0, .21, .21, .19, skin);
    if (cashier) part(0, 1.44, .074, .25, .055, .12, "#241b2a");
    part(0, 1.68, 0, .49, .43, .43, skin);
    part(0, 1.9, -.035, .55, .18, .48, hair);
    part(0, 1.97, -.06, .43, .08, .38, hair);
    part(-.1, 1.84, .205, .31, .13, .064, hair);
    part(.18, 1.87, .205, .14, .092, .062, hair);
    for (const side of [-1, 1]) {
      part(side * .235, cashier ? 1.64 : 1.77, -.071, .12, cashier ? .54 : .24, .29, hair);
      part(side * .11, 1.69, .217, .068, .047, .026, "#392937");
      if (cashier) part(side * .107, 1.73, .223, .093, .025, .018, "#483052");
    }
    part(0, 1.55, .217, .096, .025, .023, cashier ? "#722f5d" : "#ad7465");
    if (shopper) {
      if (shopper.style === "long") {
        part(0, 1.62, -.2, .55, .53, .16, hair);
        part(-.24, 1.53, -.04, .10, .46, .16, hair);
      }
      if (shopper.style === "cap") {
        part(0, 1.95, -.03, .57, .12, .51, hoodie);
        part(0, 1.90, .27, .48, .055, .23, hoodie);
      }
      if (shopper.holding) {
        part(.49, .69, .34, .25, .36, .26, shopper.holding.aisle.variants[shopper.holding.variant].color);
        part(.49, .72, .478, .14, .08, .018, "#f5e6d1");
      } else {
        part(.48, .57, .17, .25, .33, .3, "#c5a786");
        part(.48, .77, .17, .055, .15, .06, "#8b6c6c");
      }
    } else if (!cashier) {
      part(-.105, 1.23, .216, .024, .23, .022, "#64616a");
      part(.105, 1.245, .216, .024, .2, .022, "#64616a");
    } else {
      part(-.2, 1.16, .216, .12, .067, .02, "#b197c9");
    }
  }

  function cart(mesh, x, z, angle, items) {
    const at = transform(x, z, angle);
    const part = (...args) => box(mesh, ...args, at);
    const metal = "#c3b6ca";
    const purple = "#a785cf";
    for (const a of [-.4, .4]) {
      for (const b of [.81, 1.61]) {
        part(a, .14, b, .13, .25, .24, "#3c3048");
        part(a, .32, b, .06, .25, .056, metal);
      }
      part(a, .31, 1.21, .08, .077, .93, metal);
      part(a, .69, 1.24, .051, .052, 1.03, metal);
      part(a, 1.04, 1.24, .057, .059, 1.03, purple);
      part(a, .92, .6, .055, .27, .052, metal);
      for (let b = .77; b < 1.76; b += .15) part(a, .86, b, .034, .35, .028, metal);
    }
    for (const b of [.735, 1.75]) {
      part(0, 1.04, b, .84, .06, .053, purple);
      for (let a = -.3; a < .4; a += .15) part(a, .86, b, .029, .35, .035, metal);
    }
    part(0, .71, 1.24, .82, .077, 1.02, "#9a81b0");
    part(0, 1.04, .59, .91, .075, .076, "#d9e982");
    items.forEach((item, index) => {
      const a = (index % 3 - 1) * .24;
      const b = 1.02 + Math.floor(index / 3) * .36;
      part(a, .91, b, .2, .36, .24, item.color);
      part(a, .92, b + .125, .14, .10, .012, "#f5e7db");
    });
  }

  function packet(mesh, x, y, z, colorHex, shape, size) {
    if ([1, 5, 6, 11].includes(shape)) {
      cylinder(mesh, x, y + .3 * size, z, .137 * size, .60 * size, colorHex, null, 8);
      cylinder(mesh, x, y + .63 * size, z, .089 * size, .09 * size, "#f3e7da", null, 8);
      box(mesh, x, y + .28 * size, z + .131 * size, .165 * size, .20 * size, .017, "#f4e7d9");
      return;
    }
    box(mesh, x, y + .32 * size, z, .29 * size, .64 * size, .35 * size, colorHex);
    box(mesh, x, y + .35 * size, z + .18 * size, .20 * size, .19 * size, .015, "#f5e8d8");
    box(mesh, x, y + .53 * size, z - .18 * size, .22 * size, .05 * size, .015, "#e1cbd8");
  }

  function shelf(mesh, aisle, shape) {
    const { x, z, variants, accent, stock, sales } = aisle;
    shadow(mesh, x + .27, z + .25, 2.65, 1.23);
    box(mesh, x, .21, z, 4.7, .42, 1.78, "#595061");
    box(mesh, x, 1.47, z, 4.63, 2.85, .115, "#6e5d73");
    for (const end of [-2.31, 2.31]) {
      box(mesh, x + end, 1.45, z, .14, 2.9, 1.7, "#8a748b");
      box(mesh, x + end + .07, 1.5, z, .027, 2.26, 1.42, accent);
      box(mesh, x + end + .095, 1.39, z, .029, 1.43, 1.16, "#e2cdd5");
      box(mesh, x + end + .115, 1.84, z, .032, .12, .72, accent);
      box(mesh, x + end + .115, 1.58, z, .032, .06, .82, "#ad93ab");
      box(mesh, x + end + .115, 1.43, z, .032, .06, .67, "#ad93ab");
    }
    for (const y of [.47, 1.22, 1.98, 2.78]) {
      box(mesh, x, y, z, 4.73, .14, 1.83, "#ac93a8");
      for (const side of [-1, 1]) box(mesh, x, y + .027, z + side * .928, 4.72, .12, .047, y === 2.78 ? accent : "#e2cad4");
    }
    for (const [index, item] of variants.entries()) {
      if (!stock[index]) continue;
      if (stock[index] === 1) {
        const p = x - 1.7 + index * .85;
        packet(mesh, p, 1.30, z + .58, item.color, shape, 1);
        box(mesh, p, 1.20, z + .975, .38, .15, .055, "#edb168");
        box(mesh, p, 1.206, z + 1.007, .17, .035, .008, "#774b4e");
        continue;
      }
      for (const offset of [-.25, .14]) {
        for (const [row, y] of [.55, 1.30, 2.06].entries()) {
          const p = x - 1.7 + index * .85 + offset;
          packet(mesh, p, y, z + .58, item.color, shape, .89 + (row + index) % 3 * .08);
          packet(mesh, p, y, z - .55, item.color, shape, .87);
        }
      }
      for (const y of [.47, 1.22, 1.98]) {
        box(mesh, x - 1.72 + index * .85, y + .026, z + .956, .36, .088, .016, "#f9eee6");
      }
    }
    for (const [index, sale] of sales.entries()) {
      if (!sale || stock[index] < 2) continue;
      box(mesh, x - 1.72 + index * .85, 1.2, z + .99, .43, .19, .076, "#e7fa77");
      box(mesh, x - 1.72 + index * .85, 1.2, z + 1.031, .21, .042, .009, "#62533e");
    }
  }

  function buildStore() {
    const mesh = [];
    const spanX = halfStoreX * 2;
    const spanZ = halfStoreZ * 2;
    const wallX = -halfStoreX + .15;
    const wallZ = -halfStoreZ + .14;
    box(mesh, 0, -.53, 0, spanX, .84, spanZ, "#79647d");
    box(mesh, 0, -.15, 0, spanX + .24, .2, spanZ + .23, "#ba9faf");
    box(mesh, 0, -.058, 0, spanX + .1, .1, spanZ + .1, "#a992a8");
    const floor = ["#eddccd", "#e6d5ce", "#e4d1cc", "#f0ded1", "#ebd6cc"];
    for (let i = 0; i < plan.columns; i += 1) {
      for (let j = 0; j < plan.rows; j += 1) {
        const outside = i < 1 || i === plan.columns - 1 || j < 1 || j === plan.rows - 1;
        box(mesh, (i + .5) * plan.tileX - halfStoreX, -.02, (j + .5) * plan.tileZ - halfStoreZ, 1.176, .04, 1.225,
          outside ? (i + j) % 2 ? "#c99ca3" : "#d5aeb1" : floor[(i * 7 + j * 3 + i * j) % floor.length]);
      }
    }
    box(mesh, 0, 1.92, wallZ, spanX, 3.84, .24, "#bfa1bb");
    box(mesh, wallX, 1.92, -1.3, .26, 3.84, spanZ - 2.6, "#d2b3c4");
    box(mesh, 0, 3.83, wallZ, spanX + .1, .18, .34, "#ead4d9");
    box(mesh, wallX, 3.83, -1.28, .35, .18, spanZ - 2.5, "#ead4d9");
    for (const y of [.43, 1.14, 3.28]) {
      box(mesh, 0, y, wallZ + .15, spanX - .1, y === 1.14 ? .19 : .09, .1, y === 1.14 ? "#a974a3" : "#e2c7d2");
      box(mesh, wallX + .15, y, -1.4, .09, y === 1.14 ? .19 : .09, spanZ - 3, y === 1.14 ? "#a974a3" : "#e2c7d2");
    }
    for (const x of [-16.9, -12, -7.1, -2.2, 2.7, 7.6, 12.5, 17.4]) {
      box(mesh, x, 2.32, wallZ + .20, 3.96, 1.58, .13, "#8b6e9a");
      for (const offset of [-.96, .96]) {
        box(mesh, x + offset, 2.32, wallZ + .28, 1.81, 1.34, .08, "#a8b6c8");
        box(mesh, x + offset - .39, 2.53, wallZ + .33, .12, .9, .024, "#cfceda");
        box(mesh, x + offset + .55, 2.52, wallZ + .33, .052, .92, .024, "#bfc6d2");
      }
    }
    for (const z of [-10.2, -6.25, -2.3, 1.65, 5.6, 9.55]) {
      box(mesh, wallX + .22, 2.31, z, .14, 1.46, 2.86, "#946d98");
      box(mesh, wallX + .30, 2.31, z, .09, 1.24, 2.58, "#a5b8c6");
      box(mesh, wallX + .355, 2.31, z, .035, 1.24, .08, "#d2c0d1");
    }
    for (const x of [-17.4, -12.4, -7.4, -2.4, 2.6, 7.6, 12.6, 17.6]) {
      box(mesh, x, 3.76, wallZ + .60, 2.8, .15, .34, "#806481");
      box(mesh, x, 3.67, wallZ + .62, 2.5, .05, .24, "#fff0ce");
    }
    box(mesh, -1.75, .015, 10.2, 30.2, .028, .13, "#c899aa");
    for (const x of [-11, -8, -5, -2, 1, 4, 7, 10, 13]) {
      box(mesh, x, .019, 10.68, .76, .026, .085, "#f9ece0");
    }
    box(mesh, checkout.x, .021, checkout.z, 2.35, .023, 2.46, "#ad829e");
    box(mesh, checkout.x, .037, checkout.z, 2.1, .015, 2.20, "#b991ae");
    for (const offset of [-.4, -.13, .14, .41]) {
      box(mesh, checkout.x, .051, checkout.z + offset, 1.69, .018, .053, "#d1adc0");
    }

    aisles.forEach((aisle, i) => shelf(mesh, aisle, i));

    for (const z of plan.counters) {
      shadow(mesh, plan.counterX + .15, z + .25, 1.75, 1.22);
      box(mesh, plan.counterX, .52, z, 2.53, .97, 1.74, "#806989");
      box(mesh, plan.counterX, 1.06, z, 2.63, .16, 1.78, "#b08faa");
      box(mesh, plan.counterX, 1.155, z, 2.32, .057, 1.48, "#514456");
      box(mesh, plan.counterX - 1.06, 1.36, z, .29, .49, 1.2, "#c5a3bc");
      for (let i = 0; i < 9; i += 1) {
        box(mesh, plan.counterX - .68 + i * .197, 1.187, z, .022, .023, 1.27, "#76637b");
      }
    }

    const registerX = checkout.x + 1.73;
    shadow(mesh, checkout.x + 1.12, checkout.z, 2.75, 1.31);
    box(mesh, registerX, .57, checkout.z, 1.2, 1.09, 2.36, "#8f6ba4");
    box(mesh, registerX, 1.17, checkout.z, 1.35, .16, 2.48, "#d7b7cc");
    box(mesh, registerX, 1.27, checkout.z + .31, 1.04, .064, 1.53, "#483c50");
    box(mesh, registerX + .11, 1.46, checkout.z - .58, .72, .43, .19, "#40334b");
    box(mesh, registerX + .11, 1.46, checkout.z - .473, .61, .31, .028, "#b5d593");
    box(mesh, registerX - .13, 1.33, checkout.z + 1.05, .27, .09, .21, "#aabd87");
    box(mesh, registerX + .59, 2.38, checkout.z - .92, .11, 2.52, .11, "#7c5f8a");
    box(mesh, registerX + .59, 3.54, checkout.z - .92, .48, .35, .4, "#e0ef8b");
    box(mesh, registerX + .59, 3.57, checkout.z - .694, .25, .075, .038, "#59476b");

    for (const [index, x] of plan.produce.entries()) {
      const z = plan.produceZ;
      shadow(mesh, x + .15, z, 1.01, .86);
      box(mesh, x, .44, z, 1.5, .82, 1.34, "#af817c");
      box(mesh, x, .86, z, 1.59, .19, 1.42, "#dfaf96");
      box(mesh, x, .99, z, 1.39, .07, 1.22, "#725669");
      for (let i = 0; i < 4; i += 1) {
        for (let j = 0; j < 3; j += 1) {
          const px = x - .46 + i * .3 + j % 2 * .035;
          const pz = z - .33 + j * .32;
          const skins = [["#f2b36e", "#e29557"], ["#9aaf6a", "#bfcc77"], ["#dc777a", "#f49589"]];
          cylinder(mesh, px, 1.12, pz, .128, .19, skins[index][(i + j) % 2], null, 7);
          cylinder(mesh, px, 1.24, pz, .024, .056, "#65734f", null, 5);
        }
      }
    }

    for (const x of plan.coolers) {
      shadow(mesh, x, plan.coolerZ + .12, 1.78, .76);
      box(mesh, x, .44, plan.coolerZ, 3.6, .81, 1.35, "#8c7b9b");
      box(mesh, x, .89, plan.coolerZ, 3.7, .13, 1.44, "#c1bbc8");
      box(mesh, x, .976, plan.coolerZ, 3.46, .057, 1.22, "#9eb3be");
      box(mesh, x, .999, plan.coolerZ, .06, .042, 1.2, "#dbc9d2");
      box(mesh, x, .56, plan.coolerZ + .712, 3.44, .17, .11, "#b3a0b5");
    }
    for (const z of plan.bins) {
      box(mesh, plan.binX, .56, z, 1.37, 1.05, 2.6, "#a98c9d");
      box(mesh, plan.binX, 1.11, z, 1.44, .16, 2.73, "#dcc0c3");
      for (let i = 0; i < 5; i += 1) {
        box(mesh, plan.binX + .07, 1.31, z - .98 + i * .49, .88, .26, .37,
          ["#c09eb9", "#b8c88b", "#d0a89e"][i % 3]);
      }
    }
    return mesh;
  }

  let fixedLength = 0;
  function refreshStore() {
    captures.clear();
    const store = buildStore();
    fixedLength = store.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, fixedBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(store), gl.STATIC_DRAW);
  }
  refreshStore();

  function resize() {
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    const nextRatio = Math.min(window.devicePixelRatio || 1, 2);
    if (!nextWidth || !nextHeight || (width === nextWidth && height === nextHeight && pixelRatio === nextRatio)) return;
    width = nextWidth;
    height = nextHeight;
    pixelRatio = nextRatio;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const aspect = width / height;
    halfHeight = Math.max(16.7, 25.35 / aspect);
    halfWidth = halfHeight * aspect;
    setView(right, up, toward, origin, halfWidth, halfHeight);
  }

  function setView(right, up, toward, origin, halfWidth, halfHeight) {
    gl.uniform3fv(uniforms.right, right);
    gl.uniform3fv(uniforms.up, up);
    gl.uniform3fv(uniforms.toward, toward);
    gl.uniform3fv(uniforms.origin, origin);
    gl.uniform2f(uniforms.size, halfWidth, halfHeight);
  }

  function draw(buffer, length, vertices) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (vertices) gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(positions, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(colors, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(gl.TRIANGLES, 0, length);
  }

  function render(player, items, now, shoppers) {
    resize();
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    draw(fixedBuffer, fixedLength);
    const actors = [];
    for (const [index, shopper] of shoppers.entries()) {
      const stride = shopper.moving ? Math.sin(now / 102 + index * 1.22) * .17 : 0;
      shadow(actors, shopper.x, shopper.z + .09, .41, .37, .20);
      person(actors, shopper.x, shopper.z, shopper.angle, stride, false, shopper);
    }
    const walk = player.moving ? Math.sin(now / (player.sprinting ? 56 : 77)) * .22 : 0;
    shadow(actors, player.x, player.z + .11, .63, .51, .25);
    shadow(actors, player.x + Math.sin(player.angle) * 1.25, player.z + Math.cos(player.angle) * 1.25, .65, .62, .23);
    person(actors, checkout.x + 2.88, checkout.z - .47, -1.02, 0, true);
    person(actors, player.x, player.z, player.angle, walk);
    cart(actors, player.x, player.z, player.angle, items);
    draw(actorBuffer, actors.length / 7, actors);
  }

  function sceneBackdrop(target) {
    const shopper = target.id.startsWith("shopper-");
    if (!shopper && captures.has(target.id)) return captures.get(target.id);
    resize();
    const center = [target.x + (target.id === "checkout" ? .6 : 0), 1.7, target.z - .15];
    const sceneWidth = Math.max(5.4, width / height * 3.35);
    const sceneHeight = sceneWidth * height / width;
    setView([.985, 0, -.174], [-.058, .943, -.327], [.164, .333, .929], center, sceneWidth, sceneHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    draw(fixedBuffer, fixedLength);
    const picture = canvas.toDataURL("image/webp", .88);
    setView(right, up, toward, origin, halfWidth, halfHeight);
    if (!shopper) captures.set(target.id, picture);
    return picture;
  }

  function project(x, y, z) {
    const [a, b, c] = [x - origin[0], y - origin[1], z - origin[2]];
    return [
      (1 + (a * right[0] + b * right[1] + c * right[2]) / halfWidth) * width / 2,
      (1 - (a * up[0] + b * up[1] + c * up[2]) / halfHeight) * height / 2
    ];
  }

  return { render, project, right, refreshStore, sceneBackdrop };
};
