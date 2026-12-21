// ---- QR 코드(기기 간 동기화의 짝짓기 — sync-p2p.js) -------------------------------------------------------
// 바이트 모드 · 오류 정정 M · 버전 1~10(최대 213바이트)만 만드는 작은 인코더. 표(블록 수 · 정정 코드 수)와 배치는 ISO/IEC 18004를 따른다.
// 마스크는 여덟 가지를 다 그려 보고 벌점(같은 색 줄 · 2×2 칸 · 찾기 무늬 닮음 · 검은 비율)이 가장 낮은 것을 고른다.
const QR_ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26] // 블록 하나의 정정 코드 수(버전별)
const QR_BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5] // 정정 블록 수
/** 글 → 모듈 표(행마다 불리언 배열, true = 검은 칸). 너무 길면 던진다 */
function qrEncode(text) {
  const data = Array.from(new TextEncoder().encode(text))
  let ver = 1
  const raw = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36 } return r }
  const cap = (v) => Math.floor(raw(v) / 8) - QR_ECC_M[v] * QR_BLOCKS_M[v]
  const need = (v) => 4 + (v < 10 ? 8 : 16) + data.length * 8
  while (ver <= 10 && need(ver) > cap(ver) * 8) ver++
  if (ver > 10) throw new Error('QR: too long')
  // 비트열: 모드(0100) · 길이 · 바이트 · 끝 표시 · 채움
  const bits = []
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1) }
  put(4, 4); put(data.length, ver < 10 ? 8 : 16); for (const b of data) put(b, 8)
  const capBits = cap(ver) * 8
  put(0, Math.min(4, capBits - bits.length))
  put(0, (8 - (bits.length % 8)) % 8)
  for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) put(pad, 8)
  const words = []
  for (let i = 0; i < bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0))
  // 리드-솔로몬(GF(256), 0x11D) · 블록 나누기 · 엮기
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x } return z }
  const eccLen = QR_ECC_M[ver], nb = QR_BLOCKS_M[ver], rawWords = Math.floor(raw(ver) / 8)
  const div = new Array(eccLen).fill(0); div[eccLen - 1] = 1
  for (let i = 0, root = 1; i < eccLen; i++) { for (let j = 0; j < eccLen; j++) { div[j] = mul(div[j], root); if (j + 1 < eccLen) div[j] ^= div[j + 1] } root = mul(root, 2) }
  const rem = (d) => { const r = new Array(eccLen).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f) }) } return r }
  const shortN = nb - (rawWords % nb), shortLen = Math.floor(rawWords / nb), blocks = []
  for (let i = 0, k = 0; i < nb; i++) {
    const d = words.slice(k, k + shortLen - eccLen + (i < shortN ? 0 : 1)); k += d.length
    const e = rem(d); if (i < shortN) d.push(0)
    blocks.push(d.concat(e))
  }
  const cw = []
  for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= shortN) cw.push(b[i]) })
  // 기능 무늬
  const size = ver * 4 + 17
  const mod = Array.from({ length: size }, () => new Array(size).fill(false)), fn = Array.from({ length: size }, () => new Array(size).fill(false))
  const set = (x, y, d) => { mod[y][x] = d; fn[y][x] = true }
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, dist = Math.max(Math.abs(dx), Math.abs(dy))
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, dist !== 2 && dist !== 4)
    }
  }
  if (ver > 1) {
    const n = Math.floor(ver / 7) + 2, step = Math.ceil((size - 13) / (n * 2 - 2)) * 2, pos = [6]
    for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p)
    pos.forEach((a, i) => pos.forEach((b, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }))
  }
  const format = (mask) => {
    const d = (0 << 3) | mask // M = 00
    let r = d
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537)
    const b = ((d << 10) | r) ^ 0x5412, g = (i) => ((b >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, g(i))
    set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, g(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i))
    set(8, size - 8, true)
  }
  format(0) // 자리를 기능 칸으로 잡아 둔다
  if (ver >= 7) {
    let r = ver
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25)
    const b = (ver << 12) | r
    for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) === 1, a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, d); set(c, a, d) }
  }
  // 데이터 칸: 오른쪽 아래에서 두 줄씩 지그재그
  for (let right = size - 1, i = 0; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - v : v
      if (!fn[y][x] && i < cw.length * 8) { mod[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++ }
    }
  }
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0]
  const flip = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASK[m](x, y)) mod[y][x] = !mod[y][x] }
  const penalty = () => {
    let p = 0, dark = 0
    const line = (get) => {
      for (let a = 0; a < size; a++) {
        let run = 1, s = ''
        for (let b = 0; b < size; b++) {
          const v = get(a, b); s += v ? '1' : '0'
          if (b > 0 && v === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++ } else run = 1
        }
        for (let k = s.indexOf('1011101'); k >= 0; k = s.indexOf('1011101', k + 1)) {
          if (s.slice(Math.max(0, k - 4), k) === '0000' || s.slice(k + 7, k + 11) === '0000' || k < 4 || k + 11 > size) p += 40
        }
      }
    }
    line((a, b) => mod[a][b]); line((a, b) => mod[b][a])
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (mod[y][x]) dark++
      if (x < size - 1 && y < size - 1 && mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] && mod[y][x] === mod[y + 1][x + 1]) p += 3
    }
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10
  }
  let best = 0, low = Infinity
  for (let m = 0; m < 8; m++) { flip(m); format(m); const s = penalty(); if (s < low) { low = s; best = m } flip(m) }
  flip(best); format(best)
  return mod
}
/** 글 → QR 코드 SVG 요소(검은 칸 하나하나를 path 하나로, 둘레에 조용한 여백 4칸) */
function qrSvg(text, px = 4) {
  const m = qrEncode(text), n = m.length, q = 4, w = (n + q * 2) * px
  let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x + q} ${y + q}h1v1h-1z`
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 0 ${n + q * 2} ${n + q * 2}`); svg.setAttribute('width', w); svg.setAttribute('height', w)
  svg.setAttribute('shape-rendering', 'crispEdges'); svg.setAttribute('role', 'img')
  svg.innerHTML = `<rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${d}"/>`
  return svg
}
