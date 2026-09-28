// Генератор иконки: рисуем медвежонка на песочном фоне и кодируем PNG вручную.
// Внешних библиотек нет, поэтому: свой растеризатор примитивов + свой PNG-энкодер.
const zlib = require('zlib')
const fs = require('fs')

const SS = 4 // суперсэмплинг: рисуем в 4 раза крупнее и уменьшаем — так получаются гладкие края
const S = 512
const W = S * SS

const buf = Buffer.alloc(W * W * 3)

const px = (x, y, [r, g, b]) => {
  if (x < 0 || y < 0 || x >= W || y >= W) return
  const i = (y * W + x) * 3
  buf[i] = r; buf[i + 1] = g; buf[i + 2] = b
}

// --- примитивы (координаты в пространстве 512, масштабируются внутри) ---
const sc = (v) => Math.round(v * SS)

function gradientBg(top, bottom) {
  for (let y = 0; y < W; y++) {
    const t = y / (W - 1)
    const c = [0, 1, 2].map((i) => Math.round(top[i] + (bottom[i] - top[i]) * t))
    for (let x = 0; x < W; x++) px(x, y, c)
  }
}

function rect(x0, y0, x1, y1, c) {
  for (let y = sc(y0); y < sc(y1); y++) for (let x = sc(x0); x < sc(x1); x++) px(x, y, c)
}

function roundRect(x0, y0, x1, y1, r, c) {
  const [X0, Y0, X1, Y1, R] = [sc(x0), sc(y0), sc(x1), sc(y1), sc(r)]
  for (let y = Y0; y < Y1; y++) {
    for (let x = X0; x < X1; x++) {
      const dx = x < X0 + R ? X0 + R - x : x > X1 - R - 1 ? x - (X1 - R - 1) : 0
      const dy = y < Y0 + R ? Y0 + R - y : y > Y1 - R - 1 ? y - (Y1 - R - 1) : 0
      if (dx * dx + dy * dy <= R * R) px(x, y, c)
    }
  }
}

function ellipse(cx, cy, rx, ry, c) {
  const [CX, CY, RX, RY] = [sc(cx), sc(cy), sc(rx), sc(ry)]
  for (let y = CY - RY; y <= CY + RY; y++) {
    for (let x = CX - RX; x <= CX + RX; x++) {
      const dx = (x - CX) / RX, dy = (y - CY) / RY
      if (dx * dx + dy * dy <= 1) px(x, y, c)
    }
  }
}

const circle = (cx, cy, r, c) => ellipse(cx, cy, r, r, c)

/** Линия с круглыми торцами: полоса-полигон плюс кружок на каждом конце. */
function line(x0, y0, x1, y1, w, c) {
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.hypot(dx, dy) || 1
  const nx = (-dy / len) * (w / 2)
  const ny = (dx / len) * (w / 2)
  polygon([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], c)
  circle(x0, y0, w / 2, c)
  circle(x1, y1, w / 2, c)
}

function polygon(pts, c) {
  const P = pts.map(([x, y]) => [sc(x), sc(y)])
  const ys = P.map((p) => p[1])
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
    const xs = []
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, yi] = P[i], [xj, yj] = P[j]
      if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) / (yj - yi)) * (xj - xi))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) px(x, y, c)
    }
  }
}

// --- палитра ---
// Те же цвета, что в src/components/kids/BearMark.tsx: знак один и тот же.
const SAND_TOP = [247, 235, 219]
const SAND_BOT = [233, 214, 190]
const FUR = [224, 122, 95]
const FUR_DARK = [194, 85, 60]
const CREAM = [251, 244, 234]
const INK = [61, 58, 54]

// --- сцена ---
// Вся геометрия маскота лежит внутри безопасной зоны maskable-иконки — круга
// радиусом 205 (80% от половины стороны) с центром в 256,256. Android обрезает
// иконку по форме своей темы, и всё, что выходит за круг, может быть срезано.
gradientBg(SAND_TOP, SAND_BOT)

// голова
roundRect(118, 168, 394, 416, 124, FUR)

// уши: диск цвета фона выедает вырез в голове, поверх него — само ухо
for (const cx of [152, 360]) {
  circle(cx, 170, 70, SAND_TOP)
  circle(cx, 170, 58, FUR)
  circle(cx, 170, 26, FUR_DARK)
}

// морда
ellipse(256, 338, 86, 64, CREAM)
circle(204, 272, 20, INK)
circle(308, 272, 20, INK)
ellipse(256, 318, 28, 20, INK)
line(256, 338, 256, 358, 9, INK)
line(256, 358, 232, 349, 9, INK)
line(256, 358, 280, 349, 9, INK)

// --- уменьшение с усреднением по площади ---
function downsample(size) {
  const out = Buffer.alloc(size * size * 3)
  const step = W / size
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const x0 = Math.floor(x * step), x1 = Math.floor((x + 1) * step)
      const y0 = Math.floor(y * step), y1 = Math.floor((y + 1) * step)
      let r = 0, g = 0, b = 0, n = 0
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * W + sx) * 3
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; n++
        }
      }
      const o = (y * size + x) * 3
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n
    }
  }
  return out
}

// --- PNG-энкодер (RGB8, без фильтров) ---
function crc32(b) {
  let c, crc = 0xffffffff
  for (let n = 0; n < b.length; n++) {
    c = (crc ^ b[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = c ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

function writePng(path, rgb, size) {
  const raw = Buffer.alloc(size * (size * 3 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  fs.writeFileSync(path, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]))
  console.log(path, size + 'x' + size, fs.statSync(path).size + ' байт')
}

const out = process.argv[2] || '.'
writePng(`${out}/icon-512.png`, downsample(512), 512)
writePng(`${out}/icon-192.png`, downsample(192), 192)
