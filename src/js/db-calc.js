// ---- 열 계산 --------------------------------------------------------------------
// view.calc = { 속성 id: 계산 이름 } (표 맨 아래 줄과 그룹마다). view.colCalc = { prop, fn } (보드 열·그룹 머리글; 없으면 행 개수).
const CALCS = {
  count_all: { label: tt('전체 개수'), short: tt('개수'), sec: tt('개수') },
  count_values: { label: tt('값 개수'), short: tt('값', null, 'calc'), sec: tt('개수') },
  unique: { label: tt('고유 값 개수'), short: tt('고유', null, 'calc'), sec: tt('개수') },
  empty: { label: tt('빈 값 개수'), short: tt('빈 값'), sec: tt('개수') },
  not_empty: { label: tt('비어 있지 않은 값 개수'), short: tt('채워짐', null, 'calc'), sec: tt('개수') },
  percent_empty: { label: tt('빈 값 비율'), short: tt('빈 값'), sec: tt('비율') },
  percent_not_empty: { label: tt('비어 있지 않은 값 비율'), short: tt('채워짐', null, 'calc'), sec: tt('비율') },
  sum: { label: tt('합계'), sec: tt('숫자'), kind: 'number' },
  average: { label: tt('평균'), sec: tt('숫자'), kind: 'number' },
  median: { label: tt('중앙값'), sec: tt('숫자'), kind: 'number' },
  min: { label: tt('최소'), sec: tt('숫자'), kind: 'number' },
  max: { label: tt('최대'), sec: tt('숫자'), kind: 'number' },
  range: { label: tt('범위'), sec: tt('숫자'), kind: 'number' },
  earliest: { label: tt('가장 이른 날짜'), short: tt('처음', null, 'calc'), sec: tt('날짜'), kind: 'date' },
  latest: { label: tt('가장 늦은 날짜'), short: tt('마지막', null, 'calc'), sec: tt('날짜'), kind: 'date' },
  date_range: { label: tt('날짜 범위'), short: tt('기간', null, 'calc'), sec: tt('날짜'), kind: 'date' },
  checked: { label: tt('체크됨 개수'), short: tt('체크됨'), sec: tt('체크박스'), kind: 'checkbox' },
  unchecked: { label: tt('체크 안 됨 개수'), short: tt('체크 안 됨'), sec: tt('체크박스'), kind: 'checkbox' },
  percent_checked: { label: tt('체크됨 비율'), short: tt('체크됨'), sec: tt('체크박스'), kind: 'checkbox' },
  percent_unchecked: { label: tt('체크 안 됨 비율'), short: tt('체크 안 됨'), sec: tt('체크박스'), kind: 'checkbox' },
}
/** 그 속성에 쓸 수 있는 계산들. 체크박스는 "빈 값"이 곧 "체크 안 됨"이라 체크박스용만 낸다. */
function calcsFor(p) {
  if (p.type === 'button') return [] // 버튼에는 값이 없다
  const kind = opKind(p)
  return Object.keys(CALCS).filter((id) => { const k = CALCS[id].kind; return k ? k === kind : kind !== 'checkbox' || id === 'count_all' })
}
const calcDefault = (p) => ({ number: 'sum', checkbox: 'checked' }[opKind(p)] || 'count_values')
const hasCalc = (view) => isObj(view.calc) && Object.keys(view.calc).length > 0
function calcValue(p, rows, fn) {
  const n = rows.length
  const pct = (a) => (n ? Math.round((a / n) * 1000) / 10 : 0) + '%'
  const filled = () => rows.filter((r) => !isEmptyVal(r, p))
  const num = (x) => fmtNumber(+x.toPrecision(12), p.format)
  switch (fn) {
    case 'count_all': return String(n)
    case 'count_values': return String(filled().reduce((a, r) => { const v = propVal(r, p); return a + (Array.isArray(v) ? v.length : 1) }, 0))
    case 'unique': {
      const set = new Set()
      for (const r of filled()) { const v = propVal(r, p); if (Array.isArray(v)) for (const x of v) set.add(isObj(x) ? JSON.stringify(x) : String(x)); else set.add(valText(r, p)) }
      return String(set.size)
    }
    case 'empty': return String(n - filled().length)
    case 'not_empty': return String(filled().length)
    case 'percent_empty': return pct(n - filled().length)
    case 'percent_not_empty': return pct(filled().length)
    case 'checked': return String(rows.filter((r) => !!propVal(r, p)).length)
    case 'unchecked': return String(rows.filter((r) => !propVal(r, p)).length)
    case 'percent_checked': return pct(rows.filter((r) => !!propVal(r, p)).length)
    case 'percent_unchecked': return pct(rows.filter((r) => !propVal(r, p)).length)
    case 'earliest': case 'latest': case 'date_range': {
      const ds = rows.map((r) => dateOf(r, p)).filter(Boolean).sort(), de = rows.map((r) => dateEndOf(r, p)).filter(Boolean).sort() // 기간은 시작 ~ 끝
      if (!ds.length) return ''
      if (fn !== 'date_range') return fmtDate(fn === 'earliest' ? ds[0] : de[de.length - 1])
      const t = (d) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd) }
      return tt('{n}일', { n: Math.round((t(de[de.length - 1]) - t(ds[0])) / 864e5) })
    }
    default: {
      const xs = rows.map((r) => numOf(r, p)).filter((x) => x !== null).sort((a, b) => a - b)
      if (!xs.length) return ''
      const sum = xs.reduce((a, b) => a + b, 0), mid = xs.length >> 1
      switch (fn) {
        case 'sum': return num(sum)
        case 'average': return num(Math.round((sum / xs.length) * 1e4) / 1e4)
        case 'median': return num(xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2)
        case 'min': return num(xs[0])
        case 'max': return num(xs[xs.length - 1])
        case 'range': return num(xs[xs.length - 1] - xs[0])
        default: return ''
      }
    }
  }
}
/** 보드 열·그룹 머리글의 숫자: 고른 계산이 없으면 행 개수 */
function groupCalcText(dbp, view, rows) {
  const cc = view.colCalc, p = cc && propById(dbp, cc.prop), def = p && CALCS[cc.fn]
  return def ? `${def.short || def.label} ${calcValue(p, rows, cc.fn) || '–'}` : String(rows.length)
}
/** 표의 계산 줄(맨 아래 = 보이는 행 전체, 그룹 끝 = 그 그룹의 행) */
function calcRow(dbp, view, props, rows, edit, cls = '') {
  const tr = h('div', { class: 'db-tr db-calc' + (cls ? ' ' + cls : '') }, h('div', { class: 'db-gut' }))
  for (const p of props) {
    const fn = (view.calc || {})[p.id], def = fn && CALCS[fn]
    tr.append(h('div', { class: 'db-tf' + (edit ? ' ed' : ''), style: `width:${colW(view, p)}px`, dataset: { prop: p.id }, title: def ? `${p.name}: ${def.label}` : edit ? tt('눌러서 계산 고르기') : null,
      onclick: edit ? (e) => openCalcMenu(dbp.id, view.id, p.id, e.currentTarget) : null },
    def ? [h('span', { class: 'cl' }, def.short || def.label), h('b', null, calcValue(p, rows, fn) || '–')] : edit ? h('span', { class: 'ch' }, tt('계산')) : null))
  }
  return tr
}
function openCalcMenu(dbId, viewId, propId, anchor) {
  const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId), p = dbp && propById(dbp, propId)
  if (!p || !view || viewLockGuard(dbId, viewId)) return
  const cur = (view.calc || {})[propId] || ''
  const set = (fn) => dbCommit(() => {
    const v = viewOf(dbId, viewId)
    if (!v) return
    if (!isObj(v.calc)) v.calc = {}
    if (fn) v.calc[propId] = fn; else delete v.calc[propId]
    if (!Object.keys(v.calc).length) delete v.calc
  })
  const items = [{ label: tt('없음'), icon: cur ? '' : '✓', action: () => set('') }]
  let sec = ''
  for (const id of calcsFor(p)) {
    if (CALCS[id].sec !== sec) { sec = CALCS[id].sec; items.push({ section: sec }) }
    items.push({ label: CALCS[id].label, icon: cur === id ? '✓' : '', action: () => set(id) })
  }
  openMenu(anchor.getBoundingClientRect(), items, { keyboard: true, sheet: true })
}
/** 보기의 필터·그룹·계산이 가리키는 속성·옵션이 없어졌거나 유형이 바뀌었으면 정리한다(commit 안이나 정규화에서 부른다) */
function dbViewFix(db, v) {
  const byId = new Map(db.props.map((p) => [p.id, p]))
  if (!byId.has(v.freezeCol)) delete v.freezeCol
  if (v.wrapCols) {
    v.wrapCols = v.wrapCols.filter((id) => byId.has(id))
    if (!v.wrapCols.length) delete v.wrapCols
  }
  if (v.statusCheck) { // 상태를 체크박스로: 상태 속성만(유형을 바꾸면 풀린다)
    v.statusCheck = v.statusCheck.filter((id) => (byId.get(id) || {}).type === 'status')
    if (!v.statusCheck.length) delete v.statusCheck
  }
  // 수식·롤업의 결과 유형은 행의 값을 계산해 봐야 안다. 문서를 읽어 들이는 중(아직 S.doc에 없는 DB)에는 알 수 없으므로 그 속성의 조건·계산은 그대로 둔다.
  const live = !!(S.doc && Array.isArray(S.doc.pages) && S.doc.pages.some((d) => d.db && d.db.props === db.props))
  const unsure = (p) => !live && (p.type === 'formula' || p.type === 'rollup')
  v.filters = filterPrune(Array.isArray(v.filters) ? v.filters : [], (f) => {
    const p = byId.get(f.prop)
    if (!p) return false
    if (unsure(p)) return true
    const kind = opKind(p), ops = FILTER_OPS[kind]
    if (ops && !ops.some(([k]) => k === f.op)) return false
    if (p.type === 'status' && /^g:(todo|doing|done)$/.test(str(f.value))) return true // 상태 그룹으로 거르기
    if (PERSON_TYPES.has(p.type)) return true // 구성원은 문서 단위다(읽어 들이는 중에는 S.doc이 다른 문서): 없는 사람이면 아무 행도 맞지 않을 뿐
    return !((kind === 'option' || kind === 'multi') && f.value && !optOf(p, f.value))
  })
  if (!byId.has(v.group)) delete v.group
  if (!v.group || v.subGroup === v.group || !byId.has(v.subGroup)) delete v.subGroup
  if (!v.group) delete v.groupCfg
  if (!v.subGroup) delete v.subGroupCfg
  if (isObj(v.calc)) {
    for (const [k, fn] of Object.entries(v.calc)) { const p = byId.get(k); if (!p || (unsure(p) ? !CALCS[fn] : !calcsFor(p).includes(fn))) delete v.calc[k] }
    if (!Object.keys(v.calc).length) delete v.calc
  } else delete v.calc
  const cp = isObj(v.colCalc) && byId.get(v.colCalc.prop)
  if (!cp || !calcsFor(cp).includes(v.colCalc.fn)) delete v.colCalc
}
function normGroupCfg(c) {
  if (!isObj(c)) return null
  const out = {}
  if (typeof c.by === 'string' && c.by) out.by = c.by
  if (Number.isFinite(c.step) && c.step > 0) out.step = c.step
  if (c.weekStart === 1 && c.by === 'week') out.weekStart = 1
  if (c.sort === 'asc' || c.sort === 'desc') out.sort = c.sort
  if (c.hideEmpty) out.hideEmpty = true
  for (const k of ['collapsed', 'hidden']) { const a = (Array.isArray(c[k]) ? c[k] : []).filter((x) => typeof x === 'string'); if (a.length) out[k] = a }
  return Object.keys(out).length ? out : null
}
/** 정규화: 그룹·하위 그룹·계산 필드(필터는 normFilterNodes) */
function normViewGroupCalc(v, props) {
  for (const k of ['groupCfg', 'subGroupCfg']) { const c = normGroupCfg(v[k]); if (c) v[k] = c; else delete v[k] }
  if (typeof v.subGroup !== 'string') delete v.subGroup
  if (isObj(v.calc)) v.calc = Object.fromEntries(Object.entries(v.calc).filter(([, fn]) => typeof fn === 'string')); else delete v.calc
  if (isObj(v.colCalc)) v.colCalc = { prop: str(v.colCalc.prop), fn: str(v.colCalc.fn) }; else delete v.colCalc
  dbViewFix({ props }, v)
}

