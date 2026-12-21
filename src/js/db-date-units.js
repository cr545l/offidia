// ---- 날짜 단위: 정확한 날 대신 주 · 월 · 분기 · 연 (이슈 #35) ------------------------------------
// "33주에", "6월 중에", "2026년에" 할 일처럼 날을 정하지 않은 날짜. 노션에는 없고 데이터베이스만으로는 만들 수 없는 기능이다.
// 값은 지금처럼 기간 글자('시작/끝')로 둔다: 필터 · 정렬 · 그룹 · 캘린더 · 타임라인 · 수식 · 내보내기 · 예전 버전이 그대로 읽는다.
// 단위는 행에 따로 적는다: row.dateUnit = { [날짜 속성 id]: 'week' | 'month' | 'quarter' | 'year' }.
//  - 단위는 기간이 그 단위의 정확한 한 칸(그 주 7일 · 그 달 1일~말일 · 그 분기 · 1월 1일~12월 31일, 시각 없음)일 때만 유효하다.
//    캘린더에서 하루 끌기 · 자동화 · 다른 앱처럼 기간이 어긋나면 일반 기간으로 보인다(setPropVal은 그때 표시를 지운다).
//  - 주는 일요일 · 월요일 시작만 있다. 시작 요일은 사람 설정(UI_WEEK_START)이라 문서에는 실제 7일을 적고,
//    번호는 그 7일이 시작하는 요일로 정한다: 월요일 = ISO 주(1월 4일이 든 주가 1주), 일요일 = 1월 1일이 든 주가 1주.
// 글자로 주고받는 모양(CSV · AI · 플러그인 · 붙여넣기): 'YYYY-Www'(ISO 주) · 'YYYY-MM' · 'YYYY-Qn' · 'YYYY'.
const DATE_UNITS = ['week', 'month', 'quarter', 'year']
const DATE_UNIT_NAMES = { week: tt('주', null, 'dateunit'), month: tt('월', null, 'dateunit'), quarter: tt('분기', null, 'dateunit'), year: tt('연', null, 'dateunit') }
const duDate = (s) => { const m = str(s).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null }
const duLastDay = (y, m) => new Date(y, m, 0).getDate() // m: 1~12
/** 그 날이 든 단위 한 칸 → { start, end } ('YYYY-MM-DD'). ws: 주 시작 요일(0 일 · 1 월) */
function unitSpan(unit, day, ws = UI_WEEK_START) {
  const d = duDate(str(day).slice(0, 10))
  if (!d) return null
  const y = d.getFullYear(), m = d.getMonth() + 1
  if (unit === 'week') { const s = plusDays(d, -weekPos(d.getDay(), ws === 1 ? 1 : 0)); return { start: ymd(s), end: ymd(plusDays(s, 6)) } }
  if (unit === 'month') return { start: `${y}-${pad2(m)}-01`, end: `${y}-${pad2(m)}-${pad2(duLastDay(y, m))}` }
  if (unit === 'quarter') { const q0 = Math.floor((m - 1) / 3) * 3 + 1; return { start: `${y}-${pad2(q0)}-01`, end: `${y}-${pad2(q0 + 2)}-${pad2(duLastDay(y, q0 + 2))}` } }
  if (unit === 'year') return { start: `${y}-01-01`, end: `${y}-12-31` }
  return null
}
/** 값이 그 단위의 정확한 한 칸인가 */
function unitFits(unit, v) {
  const r = dateRange(v)
  if (!r || !r.end || r.start.includes('T') || r.end.includes('T')) return false
  const d = duDate(r.start)
  if (!d || (unit === 'week' && d.getDay() > 1)) return false // 주는 일요일 · 월요일에 시작한 7일만
  const s = unitSpan(unit, r.start, d.getDay())
  return !!s && s.start === r.start && s.end === r.end
}
/** 행의 그 날짜 속성 단위(유효할 때만). 없으면 null */
function dateUnitOf(row, p) {
  const u = row && isObj(row.dateUnit) ? row.dateUnit[p.id] : null
  return u && DATE_UNITS.includes(u) && p.type === 'date' && row.props && unitFits(u, row.props[p.id]) ? u : null
}
/** 단위를 적거나(unit) 지운다(null). 행에 아무 단위도 남지 않으면 필드째 없앤다. */
function setDateUnit(row, propId, unit) {
  if (unit && DATE_UNITS.includes(unit)) { if (!isObj(row.dateUnit)) row.dateUnit = {}; row.dateUnit[propId] = unit; return }
  if (!isObj(row.dateUnit) || !(propId in row.dateUnit)) return
  delete row.dateUnit[propId]
  if (!Object.keys(row.dateUnit).length) delete row.dateUnit
}
/** 주 번호와 그 주의 연도. 월요일에 시작하면 ISO, 일요일이면 1월 1일이 든 주가 1주 */
const unitWeek = (start) => { const d = duDate(start); return d.getDay() === 1 ? fxWeekOf(d, 1, 4) : fxWeekOf(d, 0, 6) }
/** 화면 글자: 2027년 33주 · 2027년 6월 · 2027년 3분기 · 2026년 */
function fmtDateUnit(unit, start) {
  const d = duDate(str(start).slice(0, 10))
  if (!d) return ''
  const y = d.getFullYear(), m = d.getMonth() + 1
  if (unit === 'week') { const w = unitWeek(ymd(d)); return tt('{y}년 {w}주', { y: w.year, w: w.week }) }
  if (unit === 'month') return fmtYM(y, m)
  if (unit === 'quarter') return tt('{y}년 {q}분기', { y, q: Math.floor((m - 1) / 3) + 1 })
  if (unit === 'year') return fmtYear(y)
  return ''
}
/** 주고받는 글자: 2027-W33 · 2027-06 · 2027-Q3 · 2026. 일요일에 시작하는 주는 ISO 꼴이 없어 null(기간으로 쓴다) */
function dateUnitIso(unit, start) {
  const d = duDate(str(start).slice(0, 10))
  if (!d) return null
  const y = d.getFullYear(), m = d.getMonth() + 1
  if (unit === 'week') { if (d.getDay() !== 1) return null; const w = fxWeekOf(d, 1, 4); return `${w.year}-W${pad2(w.week)}` }
  if (unit === 'month') return `${y}-${pad2(m)}`
  if (unit === 'quarter') return `${y}-Q${Math.floor((m - 1) / 3) + 1}`
  if (unit === 'year') return String(y)
  return null
}
/** 글자 → { unit, value: '시작/끝' } | null. 2027-W33(ISO 주, 월요일 시작) · 2027-06 · 2027-Q3 · 2026 */
function parseDateUnit(s) {
  s = str(s).trim()
  let m = s.match(/^(\d{4})-?W(\d{1,2})$/i)
  if (m) {
    const y = +m[1], w = +m[2], jan4 = new Date(y, 0, 4), mon = plusDays(jan4, -weekPos(jan4.getDay(), 1))
    const start = plusDays(mon, (w - 1) * 7)
    if (w < 1 || fxWeekOf(start, 1, 4).year !== y) return null // 그해에 없는 주(53주가 없는 해)
    return { unit: 'week', value: ymd(start) + '/' + ymd(plusDays(start, 6)) }
  }
  m = s.match(/^(\d{4})-(\d{1,2})$/)
  if (m && +m[2] >= 1 && +m[2] <= 12) { const r = unitSpan('month', `${m[1]}-${pad2(m[2])}-01`); return { unit: 'month', value: r.start + '/' + r.end } }
  m = s.match(/^(\d{4})-?Q([1-4])$/i)
  if (m) { const r = unitSpan('quarter', `${m[1]}-${pad2((+m[2] - 1) * 3 + 1)}-01`); return { unit: 'quarter', value: r.start + '/' + r.end } }
  m = s.match(/^(\d{4})$/)
  if (m && +m[1] >= 1000) return { unit: 'year', value: `${m[1]}-01-01/${m[1]}-12-31` }
  return null
}
/** 단위 한 칸을 n칸 옮긴 기간 */
function unitShift(unit, start, n) {
  const d = duDate(str(start).slice(0, 10))
  if (!d) return null
  if (unit === 'week') { const s = plusDays(d, 7 * n); return { start: ymd(s), end: ymd(plusDays(s, 6)) } }
  const months = unit === 'month' ? n : unit === 'quarter' ? 3 * n : 12 * n
  return unitSpan(unit, ymd(new Date(d.getFullYear(), d.getMonth() + months, 1)), d.getDay())
}
/** 날짜 속성 값 하나를 행에 넣는다(단위 글자면 기간 + 단위, 아니면 값만 — 단위가 어긋나면 지운다). 자동화 · 수정 시각은 건드리지 않는다. */
function dateValInto(row, p, v) {
  const u = typeof v === 'string' ? parseDateUnit(v) : null
  const val = u ? u.value : normDateVal(v)
  if (!isObj(row.props)) row.props = {}
  if (val) row.props[p.id] = val; else delete row.props[p.id]
  if (isObj(row.dynDates)) setDynDate(row, p.id, null) // 템플릿의 움직이는 날짜(오늘 · 지금) 대신 정한 날짜(또는 비우기)
  if (u) setDateUnit(row, p.id, u.unit)
  else if (isObj(row.dateUnit) && row.dateUnit[p.id] && !(val && unitFits(row.dateUnit[p.id], val))) setDateUnit(row, p.id, null)
}
/** 보이는 글자(단위가 있으면 단위 이름, 아니면 기간) */
const dateValText = (row, p, v) => { const u = dateUnitOf(row, p); return u ? fmtDateUnit(u, dateRange(v).start) : fmtDateRange(v) }
/** 주고받는 글자(CSV · AI): 단위가 있으면 단위 글자(없는 꼴이면 기간), 아니면 기간 */
const dateValIso = (row, p, v) => { const u = dateUnitOf(row, p); return (u && dateUnitIso(u, dateRange(v).start)) || normDateVal(v) || str(v) }
/** 불러온 문서(normalizeDbRows): 모르는 속성 · 단위는 버린다. 유효한지는 읽을 때마다 본다(어긋나도 지우지 않는다 — 다른 버전이 기간을 고쳤다가 되돌릴 수 있다) */
function normalizeDateUnits(row, dateIds) {
  if (!('dateUnit' in row)) return
  if (!isObj(row.dateUnit)) { delete row.dateUnit; return }
  for (const [k, u] of Object.entries(row.dateUnit)) if (!dateIds.has(k) || !DATE_UNITS.includes(u)) delete row.dateUnit[k]
  if (!Object.keys(row.dateUnit).length) delete row.dateUnit
}

// ---- 날짜 고르기 창의 단위 줄 ----
/** 날짜 · 주 · 월 · 분기 · 연 단추. unit: 지금 단위(null = 정확한 날짜). onPick(unit|null) */
function dateUnitSeg(unit, onPick) {
  const b = (u, label) => h('button', { type: 'button', class: (unit || null) === u ? 'on' : '', 'aria-pressed': String((unit || null) === u), onmousedown: (e) => e.preventDefault(), onclick: () => { if ((unit || null) !== u) onPick(u) } }, label)
  return h('div', { class: 'dunit-seg', role: 'group', 'aria-label': tt('날짜 단위') }, b(null, tt('날짜', null, 'dateunit')), ...DATE_UNITS.map((u) => b(u, DATE_UNIT_NAMES[u])))
}
/** 단위 날짜의 고르기: ‹ 2027년 33주 › · 그 단위가 든 날 고르기(달력) · 이번 주 · 지우기. put(값|'', unit) */
function dateUnitPicker(unit, r, put) {
  const cur = r && r.start ? r : unitSpan(unit, ymd(new Date()))
  const go = (n) => { const s = unitShift(unit, cur.start, n); if (s) put(s.start + '/' + s.end, unit) }
  const day = h('input', { type: 'date', class: 'dq', value: r && r.start ? r.start.slice(0, 10) : '', 'aria-label': tt('이 날이 든 {unit}', { unit: DATE_UNIT_NAMES[unit] }) })
  // 달력에서 고르면 곧바로, 칸에 글자로 치는 동안은 두었다가(연도를 치는 중에는 "0002"년 같은 값이 지나간다) Enter · 칸을 떠날 때 고른다
  const pick = () => { const s = DATE_RE.test(day.value) && unitSpan(unit, day.value); if (s && (!r || !r.start || s.start !== r.start)) put(s.start + '/' + s.end, unit) }
  day.addEventListener('change', (e) => { if (!dtTyped(e)) pick() })
  day.addEventListener('blur', pick)
  day.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); pick() } })
  const now = unitSpan(unit, ymd(new Date()))
  const nowLabel = { week: tt('이번 주'), month: tt('이번 달'), quarter: tt('이번 분기'), year: tt('올해') }[unit]
  return [
    h('div', { class: 'row dunit-nav' },
      popBtn('‹', () => go(-1), 'x'),
      h('span', { class: 'dunit-label' }, r && r.start ? fmtDateUnit(unit, cur.start) : h('span', { class: 'faint' }, tt('날짜 없음'))),
      popBtn('›', () => go(1), 'x')),
    h('div', { class: 'row dunit-day' }, day),
    h('div', { class: 'faint dunit-span' }, r && r.start ? fmtDateRange(cur.start + '/' + cur.end) : ''),
    h('div', { class: 'row' }, popBtn(nowLabel, () => put(now.start + '/' + now.end, unit)), popBtn(tt('지우기'), () => put('', null))),
  ]
}
