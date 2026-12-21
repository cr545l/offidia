// ---- 유형별 덧필드 (수식·관계형·롤업·버튼·ID) ------------------------------------------------
//  수식   { expr }                                   식은 글자 그대로 저장하고 볼 때마다 계산한다
//  관계형 { db: 대상 DB 페이지 id, pair?: 대상 DB의 짝 속성 id }  값 = 대상 행 id 배열. pair가 있으면 양방향으로 맞춘다
//  롤업   { rel: 이 DB의 관계형 속성 id, target: 대상 DB의 속성 id, calc: ROLLUP_CALCS의 키 }
//  파일   값 = [{ name, src: 'asset:키' | 주소 | 상대 경로, type?, size? }]
//  버튼   { label?, action: { steps: [단계…] } }          단계 모양은 db-button-steps.js
//  ID     { prefix, next }                           값 = 번호(행마다 고유). 글자는 "접두사-번호"
//  날짜   값 = 'YYYY-MM-DD' | 'YYYY-MM-DDTHH:mm' | '시작/끝'(기간)
//  상태   옵션마다 group: 'todo' | 'doing' | 'done'
const PROP_EXTRA_KEYS = ['expr', 'db', 'pair', 'rel', 'target', 'calc', 'label', 'action', 'prefix', 'next']
const cleanPrefix = (s) => str(s).replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 12)
function normalizePropExtra(out, p) {
  switch (out.type) {
    case 'formula': out.expr = str(p.expr); break
    case 'relation': out.db = str(p.db); if (str(p.pair)) out.pair = p.pair; else delete out.pair; break
    case 'rollup': out.rel = str(p.rel); out.target = str(p.target) || 'title'; out.calc = ROLLUP_CALCS[p.calc] ? p.calc : 'show'; break
    case 'button': out.label = str(p.label); out.action = normAction(p.action); break
    case 'unique_id': out.prefix = cleanPrefix(p.prefix); out.next = Number.isInteger(p.next) && p.next > 0 ? p.next : 1; break
  }
}
/** 버튼 동작 { steps } — 모양과 예전 모양 { kind, sets, url } 바꾸기는 db-button-steps.js */
function normAction(a) { return btnNormAction(a) }
/** 유형을 막 바꿨거나 새로 만든 속성의 덧필드 기본값 */
function initPropExtra(dbp, p) {
  switch (p.type) {
    case 'formula': p.expr = ''; break
    case 'relation': p.db = dbp.id; break
    case 'rollup': { const rel = dbp.db.props.find((x) => x.type === 'relation'); p.rel = rel ? rel.id : ''; p.target = 'title'; p.calc = 'show'; break }
    case 'button': p.label = ''; p.action = normAction(null); break
    case 'unique_id': p.prefix = ''; p.next = 1; break
  }
}
/** 불러온 문서의 행 값 다듬기(normalizeDoc 끝에서): 파일·관계형 값의 모양, 빠졌거나 겹친 ID 번호를 채운다. */
function normalizeDbRows(doc) {
  for (const d of doc.pages) {
    if (!d.db) continue
    // 날짜: 예전·바깥 모양({ start, end } · [시작, 끝])은 '시작/끝' 글자로
    for (const p of d.db.props) if (p.type === 'date') for (const r of doc.pages) if (r.parent === d.id && isObj(r.props) && r.props[p.id] != null && typeof r.props[p.id] !== 'string') { const nv = normDateVal(r.props[p.id]); if (nv) r.props[p.id] = nv; else delete r.props[p.id] }
    // 날짜 단위(주 · 월 · 분기 · 연 — db-date-units.js): 모르는 속성 · 단위는 버린다
    const dateIds = new Set(d.db.props.filter((p) => p.type === 'date').map((p) => p.id))
    for (const r of doc.pages) if (r.parent === d.id) { if ('dateUnit' in r) normalizeDateUnits(r, dateIds); if ('dynDates' in r) normalizeDynDates(r, dateIds); if ('repeat' in r) normalizeRepeat(r) } // 템플릿의 오늘 · 지금(template-dyn-dates.js) · 복제 주기(db-template-repeat.js)
    const special = d.db.props.filter((p) => p.type === 'files' || p.type === 'relation' || p.type === 'unique_id')
    // 예전 버전에서 지정한 기본값은 한 번만 채운다. 이후 사용자가 비운 상태는 다시 열어도 유지한다.
    const defaults = d.db.props.filter((p) => p.type === 'status' && p.defaultOption && p.defaultBackfilled !== p.defaultOption)
    if (!special.length && !defaults.length) continue
    const rows = doc.pages.filter((r) => r.parent === d.id)
    for (const p of defaults) backfillStatusDefault(p, rows)
    for (const p of special) {
      const used = new Set(), todo = []
      for (const r of rows) {
        const v = isObj(r.props) ? r.props[p.id] : undefined
        if (p.type === 'unique_id' && r.tpl) { if (v !== undefined) delete r.props[p.id]; continue } // 행 템플릿은 번호가 없다
        if (p.type === 'unique_id') {
          if (Number.isInteger(v) && v > 0 && !used.has(v)) used.add(v); else todo.push(r)
          continue
        }
        if (v === undefined) continue
        const nv = p.type === 'files' ? normFiles(v) : [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x))]
        if (nv.length) r.props[p.id] = nv; else delete r.props[p.id]
      }
      if (p.type !== 'unique_id') continue
      let next = Math.max(p.next, used.size ? Math.max(...used) + 1 : 1)
      for (const r of todo) { if (!isObj(r.props)) r.props = {}; r.props[p.id] = next++ }
      p.next = next
    }
  }
}

// ---- 계산 값 캐시 ---------------------------------------------------------------------
// 수식·롤업은 저장하지 않고 계산한다. 문서가 바뀔 때(S.rev)까지 결과를 기억해 두고, 순환 참조는 stack으로 끊는다.
const DBC = { rev: -1, doc: null, pages: null, vals: new Map(), kinds: new Map(), map: null, stack: new Set() }
function dbCache() {
  if (DBC.rev !== S.rev || DBC.doc !== S.doc || DBC.pages !== S.doc.pages) Object.assign(DBC, { rev: S.rev, doc: S.doc, pages: S.doc.pages, vals: new Map(), kinds: new Map(), map: null })
  return DBC
}
/** commit 안에서 모델을 고친 뒤 곧바로 계산 값을 다시 읽어야 할 때 */
const dbCacheClear = () => { DBC.rev = -1 }
function pageMap() { const c = dbCache(); return c.map || (c.map = new Map(S.doc.pages.map((p) => [p.id, p]))) }

// ---- 날짜 기간 ------------------------------------------------------------------------
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/
const dateStr = (d, time) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` + (time ? `T${pad2(d.getHours())}:${pad2(d.getMinutes())}` : '')
function normDatePart(s) {
  s = str(s).trim()
  if (/Z$|[+-]\d\d:\d\d$/.test(s)) { const d = new Date(s); return Number.isNaN(+d) ? '' : dateStr(d, true) }
  const m = s.match(DATE_RE)
  return m ? m[0] : ''
}
/** 날짜 값 → { start, end } (end는 기간이 아니면 ''). 날짜가 아니면 null. */
function dateRange(v) {
  // 예전·바깥 모양({ start, end } · [시작, 끝])도 읽는다. 값을 쓸 때는 normDateVal이 '시작/끝' 글자로 바꾼다.
  if (Array.isArray(v)) v = str(v[0]) + (v[1] ? '/' + str(v[1]) : '')
  else if (isObj(v)) { const a = str(v.start) || str(v.from) || str(v.date), b = str(v.end) || str(v.to); v = a + (a && b ? '/' + b : '') }
  const s = str(v), i = s.indexOf('/')
  const start = normDatePart(i < 0 ? s : s.slice(0, i))
  if (!start) return null
  const end = i < 0 ? '' : normDatePart(s.slice(i + 1))
  return end && end < start ? { start: end, end: start } : { start, end }
}
const normDateVal = (v) => {
  const u = typeof v === 'string' ? parseDateUnit(v) : null // 단위 글자(2027-W33 · 2027-06 · 2027-Q3 · 2026)는 그 기간으로 — 단위는 setPropVal · dateValInto가 적는다
  if (u) return u.value
  const r = dateRange(v)
  return r ? r.start + (r.end ? '/' + r.end : '') : ''
}
/** 기간의 마지막 날(기간이 아니면 그 날) */
function dateEndPart(v) { const s = str(v), i = s.indexOf('/'); return (i > 0 && datePart(s.slice(i + 1))) || datePart(s) }
function addDays(s, n) { const m = str(s).match(DATE_RE); return m ? ymd(new Date(+m[1], +m[2] - 1, +m[3] + n)) + s.slice(10) : s }
/** 기간 전체를 n일 옮긴다(시각과 길이는 그대로) */
function shiftDateVal(v, n) { const r = dateRange(v); return r ? addDays(r.start, n) + (r.end ? '/' + addDays(r.end, n) : '') : v }
const dayDiff = (a, b) => Math.round((Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)) - Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10))) / 864e5)
/** "2026년 12월 1일 → 12월 5일" (같은 해면 끝의 해를, 같은 날이면 끝의 날짜를 줄인다) */
function fmtDateRange(v) {
  const r = dateRange(v)
  if (!r) return fmtDate(v)
  if (!r.end) return fmtDate(r.start)
  let b = fmtDate(r.end)
  if (r.start.slice(0, 10) === r.end.slice(0, 10) && r.end.length > 10) b = r.end.slice(11)
  else if (r.start.slice(0, 4) === r.end.slice(0, 4)) b = b.replace(/^\d+년 /, '')
  return `${fmtDate(r.start)} → ${b}`
}
/** 글자 → 날짜 값. "A → B", "A ~ B", "A/B" 는 기간. */
function parseDateRangeLoose(s) {
  s = str(s).trim()
  const u = parseDateUnit(s) // 단위 글자는 그 기간(db-date-units.js)
  if (u) return u.value
  const m = s.match(/^(.+?)\s*(?:→|->|~|–|—|\/(?=\d{4}-\d{2}-\d{2}))\s*(.+)$/)
  if (m) {
    const a = parseDateTimeLoose(m[1])
    let b = parseDateTimeLoose(m[2])
    if (a && !b) { // 끝을 줄여 쓴 꼴: "12월 5일"(같은 해), "10:30"(같은 날)
      const md = m[2].match(/^(\d{1,2})월\s*(\d{1,2})일(?:\s+(\d{1,2}):(\d{2}))?/), hm = m[2].match(/^(\d{1,2}):(\d{2})$/)
      if (md) b = `${a.slice(0, 4)}-${pad2(md[1])}-${pad2(md[2])}` + (md[3] ? `T${pad2(md[3])}:${md[4]}` : '')
      else if (hm) b = `${a.slice(0, 10)}T${pad2(hm[1])}:${hm[2]}`
    }
    if (a && b) return normDateVal(a + '/' + b)
  }
  return parseDateTimeLoose(s)
}
/** parseDateLoose + "2026년 12월 1일 09:00"의 시각 */
function parseDateTimeLoose(s) {
  const m = str(s).trim().match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s+(\d{1,2}):(\d{2})/)
  return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}T${pad2(m[4])}:${m[5]}` : parseDateLoose(s)
}

// ---- ID(자동 번호) ---------------------------------------------------------------------
/** rows에 새 번호를 매긴다(이미 있던 번호는 버린다). only를 주면 그 ID 속성만. */
function assignUniqueIds(dbp, rows, only = null) {
  const mine = new Set(rows)
  for (const p of dbp.db.props) {
    if (p.type !== 'unique_id' || (only && p !== only)) continue
    let next = Number.isInteger(p.next) && p.next > 0 ? p.next : 1
    for (const r of dbRows(dbp)) { const n = r.props && r.props[p.id]; if (!mine.has(r) && Number.isInteger(n) && n >= next) next = n + 1 }
    for (const e of trashOf()) for (const r of e.pages) { const n = r.parent === dbp.id && r.props && r.props[p.id]; if (Number.isInteger(n) && n >= next) next = n + 1 } // 휴지통에 있는 행의 번호도 다시 쓰지 않는다
    for (const r of rows) { if (!isObj(r.props)) r.props = {}; r.props[p.id] = next++ }
    p.next = next
  }
}

