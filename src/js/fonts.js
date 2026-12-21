// ---- 글꼴: 문서에 담는 글꼴 · 이 브라우저의 글꼴 (이슈 #36) ------------------------------------------------
// 두 가지를 둔다.
//  1) 문서에 담는 글꼴(doc.fonts): 글꼴 파일(woff2 · woff · ttf · otf)을 자산으로 담아 이 HTML 파일과 함께 다닌다. 어느 컴퓨터에서 열어도
//     같은 글꼴로 보인다. doc.fonts = [{ id, family, weight, italic, src: 'asset:font-…' }] — 같은 family의 파일들(보통 · 굵게 · 기울임)이
//     한 글꼴이 된다. 페이지의 ••• › 스타일에서 고르고(page.font = 'doc:<family>'), 설정 › 일반에서 문서 전체의 기본 글꼴(doc.font)로 둔다.
//  2) 이 브라우저의 글꼴(localStorage, 옵시디언처럼): 화면 · 본문 · 코드 글꼴의 이름. 이 컴퓨터에 깔린 글꼴을 쓰고 문서에는 들어가지 않는다.
//     queryLocalFonts가 있으면(크롬 계열) 깔린 글꼴 목록에서 고를 수 있다.
// 본문 글꼴의 차례: 페이지 스타일(세리프 · 고정폭 · 담은 글꼴) > 문서 기본 글꼴 > 이 브라우저의 본문 글꼴 > 화면 글꼴. 글자마다 앞의 글꼴에 없으면 뒤로 넘어간다.
const FONT_KEY = 'offidia:fonts' // { ui, text, mono }
const FONT_EXT = /\.(woff2|woff|ttf|otf)$/i
const FONT_MIME = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' }
const FONT_WARN = 5e6 // 이보다 큰 글꼴 파일은 문서가 그만큼 커진다고 먼저 묻는다
const FONT_WEIGHTS = [['thin|hairline', 100], ['extra-?light|ultra-?light', 200], ['light', 300], ['medium', 500], ['semi-?bold|demi-?bold', 600],
  ['extra-?bold|ultra-?bold', 800], ['black|heavy', 900], ['bold', 700]]
const FONT_STYLE_WORDS = /[-_ ]?(variable ?font.*|vf|regular|normal|book|roman|italic|oblique|thin|hairline|(extra|ultra|semi|demi)?-?(light|bold)|medium|black|heavy|\[[^\]]*\])$/i

/** 이름을 CSS의 글꼴 이름으로: 따옴표로 감싼다 */
const cssFamily = (name) => '"' + String(name).replace(/["\\]/g, '') + '"'
/** 글꼴 파일 이름 → { family, weight, italic }. NotoNaskhArabic-Bold.ttf → Noto Naskh Arabic · 700, Vazirmatn[wght].woff2 → 가변 굵기 */
function fontFileInfo(fileName) {
  let base = String(fileName).replace(FONT_EXT, '')
  const low = base.toLowerCase()
  const variable = /variable|\[.*wght.*\]|[-_]vf$/i.test(base)
  const italic = /italic|oblique/i.test(low)
  let weight = 400
  for (const [re, w] of FONT_WEIGHTS) if (new RegExp('(^|[-_ ])(' + re + ')(italic|oblique)?($|[-_ ])', 'i').test(base) || new RegExp('(' + re + ')(italic)?$', 'i').test(low)) { weight = w; break }
  for (let i = 0; i < 4; i++) base = base.replace(FONT_STYLE_WORDS, '')
  const family = base.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim() || tt('글꼴')
  return { family, weight: variable ? '100 900' : weight, italic }
}

// -- 문서에 담는 글꼴 --
const docFonts = () => (Array.isArray(S.doc && S.doc.fonts) ? S.doc.fonts : [])
/** 담은 글꼴의 이름들(차례대로, 겹치지 않게) */
const docFontFamilies = () => [...new Set(docFonts().map((f) => f.family))]
/** 문서의 fonts · font 필드를 바로잡는다(불러올 때) */
function normalizeDocFonts(doc) {
  if (!Array.isArray(doc.fonts)) { delete doc.fonts; delete doc.font; return }
  doc.fonts = doc.fonts.filter((f) => f && typeof f === 'object' && str(f.family).trim() && str(f.src).startsWith('asset:')).map((f) => ({
    id: str(f.id) || uuid(), family: str(f.family).trim().slice(0, 80),
    weight: f.weight === '100 900' || (Number.isInteger(f.weight) && f.weight >= 100 && f.weight <= 900) ? f.weight : 400, italic: !!f.italic, src: f.src }))
  if (!doc.fonts.length) delete doc.fonts
  if (doc.font != null && (typeof doc.font !== 'string' || !doc.font)) delete doc.font
}
const FONTS_LOADED = new Map() // 글꼴 id → { key: 그린 상태, face: FontFace }
/** 담은 글꼴을 브라우저에 올린다(document.fonts). 바뀐 것만 다시 올리고, 빠진 것은 내린다. renderAll이 부른다 */
function syncDocFonts() {
  const want = new Map(docFonts().map((f) => [f.id, f]))
  for (const [id, x] of FONTS_LOADED) {
    const f = want.get(id)
    if (!f || x.key !== fontKey(f)) { try { document.fonts.delete(x.face) } catch {} FONTS_LOADED.delete(id) }
  }
  for (const f of want.values()) {
    if (FONTS_LOADED.has(f.id)) continue
    const data = resolveSrc(f.src)
    if (!data) continue
    try {
      const face = new FontFace(f.family, fontBytes(data), { weight: String(f.weight), style: f.italic ? 'italic' : 'normal', display: 'swap' })
      document.fonts.add(face)
      FONTS_LOADED.set(f.id, { key: fontKey(f), face })
      face.load().catch(() => { FONTS_LOADED.delete(f.id); try { document.fonts.delete(face) } catch {} })
    } catch {}
  }
  applyFontCss()
}
const fontKey = (f) => [f.family, f.weight, f.italic, f.src].join('|')
/** 글꼴 자산(data: URL)의 바이트 — export.js의 dataUrlBytes */
const fontBytes = (data) => { const x = dataUrlBytes(data); return x ? x.bytes : new Uint8Array(0) }
/** 글꼴 파일을 골라 문서에 담는다(편집 모드). 다 담으면 done() */
function pickDocFonts(done) {
  if (!needEdit()) return
  const inp = h('input', { type: 'file', accept: '.woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf', multiple: true })
  inp.addEventListener('change', async () => {
    const files = Array.from(inp.files || []).filter((f) => FONT_EXT.test(f.name))
    if (!files.length) { if (inp.files && inp.files.length) toast(tt('글꼴 파일(woff2 · woff · ttf · otf)만 담을 수 있습니다')); return }
    const big = files.reduce((n, f) => n + f.size, 0)
    if (big > FONT_WARN) {
      const ok = await modal({ title: tt('큰 글꼴 파일'), body: h('p', null, tt('글꼴 파일 {size}을(를) 이 HTML 파일에 담으면 문서가 그만큼 커지고 저장이 느려집니다. 글꼴은 woff2가 가장 작습니다.', { size: fmtBytes(big) })),
        actions: [{ label: tt('취소'), value: false }, { label: tt('담기'), value: true, primary: true }] })
      if (!ok) return
    }
    const add = []
    for (const file of files) {
      let data
      try { data = await readAsDataURL(file) } catch { toast(tt('‘{name}’을(를) 읽지 못했습니다', { name: file.name })); continue }
      const ext = file.name.match(FONT_EXT)[1].toLowerCase()
      data = 'data:' + FONT_MIME[ext] + ';base64,' + data.slice(data.indexOf(',') + 1)
      const key = 'font-' + cyrb53(data).toString(36)
      if (!S.doc.assets[key] && !docRoom(data.length)) return
      const probe = new FontFace('offidia-probe', fontBytes(data))
      try { await probe.load() } catch { toast(tt('‘{name}’은(는) 읽을 수 있는 글꼴 파일이 아닙니다', { name: file.name })); continue }
      add.push({ key, data, ...fontFileInfo(file.name) })
    }
    if (!add.length) return
    commit(() => {
      const list = docFonts().slice()
      for (const a of add) {
        S.doc.assets[a.key] = a.data
        const src = 'asset:' + a.key
        if (list.some((f) => f.src === src && f.family === a.family)) continue
        list.push({ id: uuid(), family: a.family, weight: a.weight, italic: a.italic, src })
      }
      S.doc.fonts = list
    })
    toast(tt('글꼴 {n}개를 담았습니다', { n: add.length }))
    if (done) done()
  })
  inp.click()
}
/** 담은 글꼴 이름 바꾸기: 그 글꼴을 쓰던 페이지와 문서 기본 글꼴도 함께 */
function renameDocFont(from, to) {
  to = str(to).replace(/["\\]/g, '').trim().slice(0, 80)
  if (!to || to === from || !needEdit()) return false
  commit(() => {
    S.doc.fonts = docFonts().map((f) => (f.family === from ? { ...f, family: to } : f))
    if (S.doc.font === from) S.doc.font = to
    for (const p of S.doc.pages) if (p.font === 'doc:' + from) p.font = 'doc:' + to
  })
  return true
}
/** 담은 글꼴 빼기: 그 글꼴을 쓰던 페이지는 기본 글꼴로 */
function removeDocFont(family) {
  if (!needEdit()) return
  commit(() => {
    S.doc.fonts = docFonts().filter((f) => f.family !== family)
    if (!S.doc.fonts.length) delete S.doc.fonts
    if (S.doc.font === family) delete S.doc.font
    for (const p of S.doc.pages) if (p.font === 'doc:' + family) delete p.font
  })
}
function setDocDefaultFont(family) {
  if (!needEdit()) return
  commit(() => { if (family) S.doc.font = family; else delete S.doc.font })
}
/** 페이지에 쓸 담은 글꼴 이름(page.font = 'doc:<family>'), 없으면 '' */
const pageDocFont = (p) => (p && str(p.font).startsWith('doc:') ? p.font.slice(4) : '')

// -- 이 브라우저의 글꼴 --
const userFonts = () => { const v = lsGet(FONT_KEY, null); return v && typeof v === 'object' ? v : {} }
function setUserFont(kind, name) {
  const v = { ...userFonts() }
  name = str(name).replace(/["\\;{}]/g, '').trim().slice(0, 80)
  if (name) v[kind] = name; else delete v[kind]
  lsSet(FONT_KEY, Object.keys(v).length ? v : null)
  applyFontCss()
}
const FONT_BASE = {} // 바꾸기 전 --font · --mono(화면 언어마다 다르다)
/** 글꼴 CSS를 다시 쓴다: 화면 · 코드 글꼴 변수와 본문 글꼴 */
function applyFontCss() {
  const root = document.documentElement
  let el = document.getElementById('font-css')
  if (!FONT_BASE.font) { const cs = getComputedStyle(root); FONT_BASE.font = cs.getPropertyValue('--font').trim(); FONT_BASE.mono = cs.getPropertyValue('--mono').trim() }
  const u = userFonts(), docDef = S.doc && S.doc.font && docFontFamilies().includes(S.doc.font) ? S.doc.font : ''
  const css = []
  if (u.ui || u.mono) css.push(`html:root{${u.ui ? `--font:${cssFamily(u.ui)},${FONT_BASE.font};` : ''}${u.mono ? `--mono:${cssFamily(u.mono)},${FONT_BASE.mono};` : ''}}`)
  if (docDef || u.text) css.push(`.page{font-family:${[docDef, u.text].filter(Boolean).map(cssFamily).join(',')},var(--font)}`)
  const text = css.join('\n')
  if (!text) { if (el) el.remove(); return }
  if (!el) { el = h('style', { id: 'font-css' }); document.head.append(el) }
  if (el.textContent !== text) el.textContent = text
}
let LOCAL_FONTS = null // 깔린 글꼴 이름들(한 번만 묻는다)
/** 이 컴퓨터에 깔린 글꼴 이름들. queryLocalFonts가 없거나 거절하면 [] */
async function localFontNames() {
  if (LOCAL_FONTS) return LOCAL_FONTS
  if (typeof queryLocalFonts !== 'function') return []
  try { LOCAL_FONTS = [...new Set((await queryLocalFonts()).map((f) => f.family))].sort((a, b) => a.localeCompare(b)) } catch { return [] }
  return LOCAL_FONTS
}
