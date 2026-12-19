// ---- 차트 · 양식 · 타임라인 보기: 공용 -------------------------------------------------
// 보기에 붙는 필드(모두 선택. 없으면 읽을 때 기본값을 쓴다 — 1.3.0 문서와 호환):
//  - 차트:     view.chart = { kind, x, xUnit, weekStart, y, agg, group, sort, omitEmpty, legend, values, grid, palette, height } (weekStart 1 = 주 단위가 월요일 시작)
//  - 양식:     view.form = { title, desc, fields: [{ prop, label?, desc?, required? }] }
//  - 타임라인: view.date(시작 날짜 속성) · view.group(그룹, 선택) · view.timeline = { end, unit, cols: [속성 id], table }
//  보기 상태(양식의 구성/작성 모드와 입력 중인 값, 타임라인 스크롤 위치)는 문서에 넣지 않는다.
Object.assign(VIEW_TYPES, { chart: { label: tt('차트'), icon: 'chart-column' }, form: { label: tt('양식'), icon: 'clipboard-list' }, timeline: { label: tt('타임라인'), icon: 'chart-gantt' } })
/** 슬래시 메뉴로 새 DB를 만들 때 보기 종류별로 같이 만드는 속성 */
const DB_SEED_PROPS = {
  chart: () => [{ id: uid('c'), name: tt('상태'), type: 'status', options: statusDefault() }],
  timeline: () => [{ id: uid('c'), name: tt('날짜'), type: 'date' }],
}
const VX = { form: new Map(), tl: new Map(), full: null }
const SVGNS = 'http://www.w3.org/2000/svg'
function sv(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag)
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v)
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid))
  return el
}
/** 요소가 화면에 붙어 너비가 정해졌을 때, 그리고 너비가 바뀔 때마다 fn(너비). 떼어진 요소는 관찰을 그만둔다. */
const sizeCbs = new WeakMap()
const sizeObs = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => {
  for (const en of entries) {
    const el = en.target, rec = sizeCbs.get(el)
    if (!rec) { sizeObs.unobserve(el); continue }
    if (!el.isConnected) { if (rec.seen) { sizeObs.unobserve(el); sizeCbs.delete(el) } continue }
    rec.seen = true
    const w = Math.floor(en.contentRect.width)
    if (w > 0 && w !== rec.w) { rec.w = w; rec.fn(w) }
  }
}) : null
function onSized(el, fn) {
  if (!sizeObs) { setTimeout(() => fn(el.clientWidth || 640), 0); return }
  sizeCbs.set(el, { fn, w: -1, seen: false })
  sizeObs.observe(el)
}
/**
 * 날짜 값 → { start, end }. 날짜 속성이 기간(시작~끝)을 가지게 되어도 보기 쪽은 여기만 거친다.
 * 받아들이는 모양: 'YYYY-MM-DD[THH:MM]' · { start, end } · [시작, 끝] · '시작/끝' · '시작~끝'
 */
function dateRangeOf(v) {
  let s = '', e = ''
  if (isObj(v)) { s = str(v.start) || str(v.from) || str(v.date); e = str(v.end) || str(v.to) }
  else if (Array.isArray(v)) { s = str(v[0]); e = str(v[1]) }
  else { const r = /^\d{4}-\d{2}-\d{2}[^\s~/→]*(\/\d{4}-\d{2}-\d{2}\S*)?$/.test(str(v)) ? dateRange(v) : null // 날짜 속성의 기간 값('시작/끝')은 dateRange와 같은 규칙으로
    if (r) return r
    const m = str(v).match(/^(\d{4}-\d{2}-\d{2}[^\s~/]*)\s*(?:~|\/|→)\s*(\d{4}-\d{2}-\d{2}\S*)$/); if (m) { s = m[1]; e = m[2] } else s = str(v) }
  if (e && datePart(e) < datePart(s)) e = ''
  return { start: s, end: e }
}
/** 원래 값의 모양을 지키면서 시작/끝을 바꾼 값 */
function withDateRange(old, start, end) {
  if (isObj(old)) { const o = { ...old, start }; if (end) o.end = end; else delete o.end; return o }
  if (Array.isArray(old)) return end ? [start, end] : [start]
  const m = str(old).match(/^\d{4}-\d{2}-\d{2}[^\s~/]*(\s*(?:~|\/|→)\s*)\d{4}-/)
  return end ? start + (m ? m[1] : '/') + end : start // 날짜 속성의 기간은 '시작/끝'
}
const dayNum = (s) => { const m = str(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : null }
const dayDate = (n) => new Date(n * 864e5)
const dayStr = (n) => { const d = dayDate(n); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}` }
/** 날짜를 옮길 때 시간 부분('T09:00')은 지킨다 */
const keepTime = (old, d) => { const m = str(old).match(/^\d{4}-\d{2}-\d{2}(T[\d:.]+)$/); return d + (m ? m[1] : '') }
const hasOptions = (p) => !!p && Array.isArray(p.options)
const groupableProp = (p) => hasOptions(p) && p.type !== 'multi_select'

function normalizeViewExtra(v, ids) {
  if (isObj(v.chart)) {
    const c = { ...v.chart }
    for (const k of ['x', 'group']) if (c[k] && !ids.has(c[k])) delete c[k]
    if (c.y && c.y !== 'count' && !ids.has(c.y)) delete c.y
    if (c.weekStart !== 1) delete c.weekStart
    v.chart = c
  } else delete v.chart
  if (isObj(v.form)) {
    const f = { ...v.form }
    if (Array.isArray(f.fields)) {
      const seen = new Set()
      f.fields = f.fields.filter((q) => isObj(q) && ids.has(q.prop) && !seen.has(q.prop) && seen.add(q.prop)).map((q) => ({ ...q, prop: q.prop }))
    } else delete f.fields
    v.form = f
  } else delete v.form
  if (isObj(v.timeline)) {
    const t = { ...v.timeline }
    if (t.end && !ids.has(t.end)) delete t.end
    t.cols = (Array.isArray(t.cols) ? t.cols : []).filter((x) => ids.has(x) && x !== 'title')
    v.timeline = t
  } else delete v.timeline
}
function initViewExtra(v, props) {
  if (v.type === 'timeline') {
    const ds = props.filter((p) => p.type === 'date')
    if (ds[0]) v.date = ds[0].id
    v.timeline = { unit: 'month', cols: [] }
    if (ds[1]) v.timeline.end = ds[1].id
  }
}
function ensureViewDepsExtra(db, v) {
  if (v.type === 'timeline' && !db.props.some((p) => p.id === v.date && p.type === 'date')) {
    let d = db.props.find((p) => p.type === 'date')
    if (!d) { d = { id: uid('c'), name: tt('날짜'), type: 'date' }; db.props.push(d) }
    v.date = d.id
  }
}
function viewDropPropExtra(v, propId) {
  if (v.chart) { if (v.chart.x === propId) delete v.chart.x; if (v.chart.y === propId) delete v.chart.y; if (v.chart.group === propId) delete v.chart.group }
  if (v.form && Array.isArray(v.form.fields)) v.form.fields = v.form.fields.filter((q) => q.prop !== propId)
  if (v.timeline) { if (v.timeline.end === propId) delete v.timeline.end; if (Array.isArray(v.timeline.cols)) v.timeline.cols = v.timeline.cols.filter((x) => x !== propId) }
}
/** 보기 막대의 "새로 만들기": 처리했으면 true */
function newRowExtra(dbId, viewId, view) {
  if (view.type === 'timeline') {
    const dp = propById(dbPageOf(dbId), view.date)
    addRow(dbId, viewId, { preset: dp ? { [dp.id]: ymd(new Date()) } : {}, edit: true })
    return true
  }
  if (view.type === 'form') { const st = formState(dbId, viewId); st.mode = 'fill'; st.done = false; refreshDb(dbId, true); focusForm(document.querySelector(`${dbRootSel(dbId, viewId)} .fm-card`)); return true }
  return false
}
/** 보기 설정 팝오버: 새 보기 종류의 설정 줄. "속성 표시" 목록은 이 보기들에서 뜻이 없어 뺀다. */
function viewSettingsExtra(box, dbId, viewId) {
  const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId)
  if (!dbp || !view || !VIEW_SETTINGS[view.type]) return
  for (const el of Array.from(box.children)) if (el.classList.contains('ptog') || (el.classList.contains('sec') && el.textContent === tt('속성 표시'))) el.remove()
  VIEW_SETTINGS[view.type](box, dbp, view, dbId, viewId)
}
const setRow = (label, control) => h('label', { class: 'row' }, h('span', { class: 'lb' }, label), control)
function setToggle(label, on, onchange) {
  const ck = h('input', { type: 'checkbox' })
  ck.checked = !!on
  ck.addEventListener('change', () => onchange(ck.checked))
  return h('label', { class: 'row xtog' }, ck, label)
}
const propPairs = (props) => props.map((p) => [p.id, p.name, (DB_TYPES[p.type] || {}).icon])

