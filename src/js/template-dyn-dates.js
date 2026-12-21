// ---- 템플릿의 움직이는 날짜: 오늘 · 지금 (이슈 #35) ----
// 노션처럼 템플릿 안의 날짜를 "복제하는 날짜(오늘)" · "복제 일시(지금)"로 둘 수 있다. 템플릿으로 행 · 페이지를 만들 때
// (반복 템플릿이 만들 때는 그 회차의 시각) 실제 날짜로 바뀐다.
//  - DB 행 템플릿의 날짜 속성: tpl.dynDates = { [속성 id]: 'today' | 'now' }. 그 속성의 props 값은 비워 둔다.
//  - 본문의 날짜 멘션: <time data-date="넣은 날" data-dyn="today">. data-date는 다른 도구가 읽을 자리 값이고,
//    템플릿 안에서는 "오늘"로 보인다. 템플릿(행 템플릿 · 페이지 템플릿 편집용 페이지) 밖으로 나오면 그 날 그대로 굳는다.
const DYN_DATES = ['today', 'now']
const DYN_DATE_NAMES = { today: tt('오늘'), now: tt('지금') }
const DYN_DATE_HINTS = { today: tt('복제하는 날짜'), now: tt('복제 일시') }
/** 템플릿 행의 움직이는 날짜 종류(없으면 null) */
const dynDateOf = (row, p) => (row && row.tpl && p && p.type === 'date' && isObj(row.dynDates) && DYN_DATES.includes(row.dynDates[p.id]) ? row.dynDates[p.id] : null)
function setDynDate(row, propId, kind) {
  if (DYN_DATES.includes(kind)) {
    if (!isObj(row.dynDates)) row.dynDates = {}
    row.dynDates[propId] = kind
    if (isObj(row.props)) delete row.props[propId]
    setDateUnit(row, propId, null)
  } else if (isObj(row.dynDates)) { delete row.dynDates[propId]; if (!Object.keys(row.dynDates).length) delete row.dynDates }
}
/** 움직이는 날짜 → 그 시각의 날짜 값 */
const dynDateVal = (kind, at = new Date()) => (kind === 'now' ? dateStr(at, true) : dateStr(at, false))
/** 불러올 때: 템플릿이 아니거나 모르는 속성 · 종류는 버린다 */
function normalizeDynDates(row, dateIds) {
  if (!('dynDates' in row)) return
  if (!row.tpl || !isObj(row.dynDates)) { delete row.dynDates; return }
  for (const [k, v] of Object.entries(row.dynDates)) if (!dateIds.has(k) || !DYN_DATES.includes(v)) delete row.dynDates[k]
  if (!Object.keys(row.dynDates).length) delete row.dynDates
}
/** 템플릿 안인가: 행 템플릿, 페이지 템플릿 편집용 페이지, 그 아래 */
function inTemplatePage(p) {
  for (let q = p, n = 0; q && n < 200; q = pageById(q.parent), n++) if (q.tpl || q.tplEdit) return true
  return false
}
/** 글 안의 움직이는 날짜 멘션을 그 시각의 날짜로 굳힌다 */
function resolveDynHtml(html, at = new Date()) {
  if (!str(html).includes('data-dyn')) return html
  const d = INERT.createElement('div')
  d.innerHTML = html
  for (const t of d.querySelectorAll('time[data-dyn]')) {
    const kind = t.getAttribute('data-dyn')
    t.removeAttribute('data-dyn')
    if (!DYN_DATES.includes(kind)) continue
    const iso = dynDateVal(kind, at)
    t.setAttribute('data-date', iso)
    if (t.getAttribute('data-remind') && !validRemind(t.getAttribute('data-remind'), iso)) t.removeAttribute('data-remind')
    t.textContent = fmtDate(iso)
  }
  return d.innerHTML
}
const resolveDynBlocks = (blocks, at) => { for (const b of blocks || []) mapBlockHtml(b, (s) => resolveDynHtml(s, at)); return blocks }
/** 날짜 속성 고르기 맨 위(템플릿에서만): 지금 — 복제 일시 · 오늘 — 복제하는 날짜 */
function dynDateChoices(row, p, onPick) {
  const cur = dynDateOf(row, p)
  return h('div', { class: 'dyn-dates' }, DYN_DATES.slice().reverse().map((k) => h('button', { type: 'button', class: 'pb dyn-date' + (cur === k ? ' on' : ''), dataset: { dyn: k }, onclick: () => onPick(k) },
    h('b', null, DYN_DATE_NAMES[k]), h('span', { class: 'faint' }, ' — ' + DYN_DATE_HINTS[k]))))
}
