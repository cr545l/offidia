// ---- 반복 템플릿: 복제 주기 (이슈 #35, 노션의 "Repeat") ----
// DB 행 템플릿에 주기를 정하면 그 시각마다 템플릿으로 새 행을 만든다. 서버가 없으므로 문서를 연 동안(보기 · 편집 모드 모두)
// 확인하고, 닫혀 있던 동안 지난 회차는 열 때 모두 만든다(각 행의 오늘 · 지금은 그 회차의 시각 — template-dyn-dates.js).
//
// tpl.repeat = {
//   every: 1~99, unit: 'day' | 'week' | 'month' | 'year',
//   days: [요일 0(일)~6]            — 주: 고른 요일(월~일 단추)
//   on: { n: 1~31 | -1, dow: null | 0~6 } — 개월: 지정 날짜. dow 없으면 n일(-1 = 마지막 날, 짧은 달은 마지막 날),
//                                     dow가 있으면 n번째(1~4, -1 = 마지막) 그 요일
//   time: '' (자정 전후 = 자정~오전 3시, 자정에 만든다) | 'HH:MM'(오전 3:15 ~ 오후 11:45, 15분 간격)
//   start: 'YYYY-MM-DD' — 시작 시간(이 날부터), end?: { count: n } | { date: 'YYYY-MM-DD' }, tz: IANA 시간대
//   since: 저장한 시각(ISO) — 그보다 앞선 회차는 만들지 않는다(지난 날을 시작으로 골라도 한꺼번에 쏟아지지 않게)
//   last?: 마지막으로 처리한 회차의 날, runs?: 만든 횟수 — 실행기가 적는다
// }
// 실행기는 실행 취소 단계를 만들지 않는다(checkpoint 없음). 만든 행의 id는 템플릿 id + 회차 날짜라, 실행 취소로 이전 상태가
// 돌아오면 같은 행을 같은 id로 다시 만든다(되풀이해 쌓이지 않는다).
const RP_UNITS = ['day', 'week', 'month', 'year']
const RP_UNIT_NAMES = { day: tt('일', null, 'repeat-unit'), week: tt('주', null, 'repeat-unit'), month: tt('개월', null, 'repeat-unit'), year: tt('년', null, 'repeat-unit') }
const RP_MAX_CATCHUP = 400 // 한 번에 만들 회차 수의 한도(오래 닫혀 있던 매일 템플릿도 1년 남짓)
const RPT = { busy: false, t: 0, tick: 0, seen: new Map() } // seen: 설정 시각이 없는 주기를 처음 확인한 때(템플릿 id → ISO)
const rpHereZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }
const rpZoneOk = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true } catch { return false } }
const rpFmts = new Map()
/** 그 시각이 tz에서 몇 년 몇 월 며칠 몇 시인지 */
function rpZoneParts(t, tz) {
  let f = rpFmts.get(tz)
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); rpFmts.set(tz, f) }
  const o = {}
  for (const p of f.formatToParts(new Date(t))) o[p.type] = p.value
  return { y: +o.year, m: +o.month, d: +o.day, hh: +o.hour % 24, mm: +o.minute, ss: +o.second }
}
const rpOffset = (t, tz) => { const p = rpZoneParts(t, tz); return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - Math.floor(t / 1000) * 1000 }
/** tz의 벽시계 'YYYY-MM-DD' + 'HH:MM' → 그 시각(ms). 서머타임으로 없는 시각은 앞으로 밀린다 */
function rpInstant(date, time, tz) {
  const [y, m, d] = date.split('-').map(Number), [hh, mm] = (time || '00:00').split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  const t = guess - rpOffset(guess, tz)
  return guess - rpOffset(t, tz)
}
/** 시간대의 이름: 도시 (GMT+9:00) */
function rpZoneLabel(tz, t = Date.now()) {
  const off = Math.round(rpOffset(t, tz) / 60000), a = Math.abs(off)
  const city = tz.split('/').pop().replace(/_/g, ' ')
  return `${city} (GMT${off < 0 ? '-' : '+'}${Math.floor(a / 60)}:${pad2(a % 60)})`
}
// 벽시계 날짜 계산(시간대와 상관없이 UTC 날 수로)
const rpDay = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5 }
const rpStr = (n) => { const d = new Date(n * 864e5); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}` }
const rpDow = (s) => new Date(rpDay(s) * 864e5).getUTCDay()
const rpLast = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate() // m: 1~12
/** 그 달의 회차 날(없으면 null) */
function rpMonthDay(y, m, on) {
  const last = rpLast(y, m)
  if (on.dow == null) return `${y}-${pad2(m)}-${pad2(on.n === -1 ? last : Math.min(on.n, last))}`
  if (on.n === -1) { const ld = rpDow(`${y}-${pad2(m)}-${pad2(last)}`); return `${y}-${pad2(m)}-${pad2(last - ((ld - on.dow + 7) % 7))}` }
  const fd = rpDow(`${y}-${pad2(m)}-01`), d = 1 + ((on.dow - fd + 7) % 7) + 7 * (on.n - 1)
  return d <= last ? `${y}-${pad2(m)}-${pad2(d)}` : null
}
/** from(그 날 포함) 뒤의 회차 날들을 차례로. 시작일 · 종료일(날짜)은 지키고, 횟수는 부르는 쪽이 센다 */
function* rpDates(rp, from) {
  const start = rpDay(rp.start), f = Math.max(start, rpDay(from || rp.start)), endD = rp.end && rp.end.date ? rpDay(rp.end.date) : Infinity
  const ok = (n) => n >= f && n >= start
  let guard = 0
  if (rp.unit === 'day') {
    for (let n = start + Math.max(0, Math.ceil((f - start) / rp.every)) * rp.every; n <= endD && guard++ < 1e5; n += rp.every) yield rpStr(n)
  } else if (rp.unit === 'week') {
    const days = rp.days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) // 월요일부터
    if (!days.length) return
    const mon0 = start - ((rpDow(rp.start) + 6) % 7)
    for (let w = Math.max(0, Math.floor((f - mon0) / 7 / rp.every)) * rp.every; guard++ < 1e5; w += rp.every) {
      for (const d of days) { const n = mon0 + w * 7 + ((d + 6) % 7); if (n > endD) return; if (ok(n)) yield rpStr(n) }
    }
  } else if (rp.unit === 'month') {
    const [sy, sm] = rp.start.split('-').map(Number), fy = +rpStr(f).slice(0, 4), fm = +rpStr(f).slice(5, 7)
    for (let k = Math.max(0, Math.floor(((fy - sy) * 12 + fm - sm) / rp.every)) * rp.every; guard++ < 1e5; k += rp.every) {
      const y = sy + Math.floor((sm - 1 + k) / 12), m = ((sm - 1 + k) % 12) + 1, s = rpMonthDay(y, m, rp.on)
      if (!s) continue
      const n = rpDay(s)
      if (n > endD) return
      if (ok(n)) yield s
    }
  } else if (rp.unit === 'year') {
    const [sy, sm, sd] = rp.start.split('-').map(Number), fy = +rpStr(f).slice(0, 4)
    for (let y = sy + Math.max(0, Math.floor((fy - sy) / rp.every)) * rp.every; guard++ < 1e5; y += rp.every) {
      const s = `${y}-${pad2(sm)}-${pad2(Math.min(sd, rpLast(y, sm)))}`, n = rpDay(s)
      if (n > endD) return
      if (ok(n)) yield s
    }
  }
}
/** 회차를 찾기 시작할 날: 마지막 처리 다음 날, 저장한 날(그 앞은 만들지 않는다) 중 늦은 쪽 */
function rpFrom(rp) {
  let f = rp.last ? rpStr(rpDay(rp.last) + 1) : rp.start
  const s = Date.parse(rp.since)
  if (s) { const p = rpZoneParts(s, rp.tz), sd = `${p.y}-${pad2(p.m)}-${pad2(p.d)}`; if (sd > f) f = sd }
  return f
}
/** 지금(now)까지 처리할 회차: [{ date, skip }] — skip은 저장한 시각보다 앞이라 만들지 않고 넘기는 것 */
function rpDue(rp, now) {
  const out = [], since = Date.parse(rp.since) || 0, count = rp.end && rp.end.count
  let runs = rp.runs || 0
  for (const date of rpDates(rp, rpFrom(rp))) {
    const at = rpInstant(date, rp.time, rp.tz)
    if (at > now || out.length >= RP_MAX_CATCHUP) break
    if (at < since) { out.push({ date, skip: true }); continue }
    if (count && runs >= count) break
    runs++
    out.push({ date, at })
  }
  return out
}
/** 다음 회차 { date, at } — 없으면 null("이 자동화는 절대 실행되지 않습니다") */
function rpNext(rp, now = Date.now()) {
  const since = Date.parse(rp.since) || 0, count = rp.end && rp.end.count
  let runs = rp.runs || 0, i = 0
  for (const date of rpDates(rp, rpFrom(rp))) {
    if (++i > 5000) break
    const at = rpInstant(date, rp.time, rp.tz)
    if (at < since) continue
    if (count && runs >= count) return null
    if (at > now) return { date, at }
    runs++ // 지났지만 아직 처리하지 않은 회차(곧 실행기가 만든다)
  }
  return null
}
const RP_TIME_RE = /^([01]\d|2[0-3]):(00|15|30|45)$/
/** 믿을 수 없는 값 → 주기(아니면 null) */
function normRepeat(raw) {
  if (!isObj(raw) || !RP_UNITS.includes(raw.unit)) return null
  const every = Math.min(99, Math.max(1, Math.floor(+raw.every) || 1))
  const start = validDateAttr(str(raw.start).slice(0, 10)) ? str(raw.start).slice(0, 10) : null
  if (!start) return null
  const rp = { every, unit: raw.unit, time: RP_TIME_RE.test(str(raw.time)) && raw.time >= '03:15' ? raw.time : '', start, tz: rpZoneOk(str(raw.tz)) && str(raw.tz) ? str(raw.tz) : rpHereZone() }
  if (rp.unit === 'week') rp.days = [...new Set((Array.isArray(raw.days) ? raw.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
  if (rp.unit === 'month') {
    const on = isObj(raw.on) ? raw.on : {}, dow = Number.isInteger(on.dow) && on.dow >= 0 && on.dow <= 6 ? on.dow : null
    const n = on.n === -1 ? -1 : Math.floor(+on.n)
    rp.on = { n: n === -1 || (n >= 1 && n <= (dow == null ? 31 : 4)) ? n : +start.slice(8), dow }
  }
  if (isObj(raw.end)) {
    if (Number.isInteger(raw.end.count) && raw.end.count > 0) rp.end = { count: Math.min(9999, raw.end.count) }
    else if (validDateAttr(str(raw.end.date))) rp.end = { date: raw.end.date }
  }
  if (str(raw.since) && !Number.isNaN(Date.parse(raw.since))) rp.since = raw.since
  if (validDateAttr(str(raw.last))) rp.last = raw.last
  if (Number.isInteger(raw.runs) && raw.runs > 0) rp.runs = raw.runs
  return rp
}
/** 불러올 때(normalizeDbRows): 템플릿이 아닌 페이지의 주기는 지우고, 템플릿의 주기는 정리한다 */
function normalizeRepeat(row) {
  if (!('repeat' in row)) return
  const rp = row.tpl ? normRepeat(row.repeat) : null
  if (rp && !(isObj(row.repeat) && str(row.repeat.tz))) delete rp.tz // 시간대를 적지 않은 주기 = 보는 사람의 현재 시간대(정리만으로 문서를 바꾸지 않게)
  if (rp) row.repeat = rp; else delete row.repeat
}
const RP_DOW_SHORT = () => [0, 1, 2, 3, 4, 5, 6].map((d) => fmtDow(d))
const rpDowName = (d) => new Intl.DateTimeFormat(UI_DATE_LOCALE, { weekday: 'long' }).format(new Date(2024, 0, 7 + d)) // 2024-01-07은 일요일
const RP_NTH = (n) => (n === -1 ? tt('마지막') : [tt('1번째'), tt('2번째'), tt('3번째'), tt('4번째')][n - 1] || '')
/** 프리셋: [키, 이름, 주기 만들기(시작일)] */
const RP_PRESETS = [
  ['day', tt('일', null, 'repeat-preset'), () => ({ every: 1, unit: 'day' })],
  ['weekday', tt('주중'), () => ({ every: 1, unit: 'week', days: [1, 2, 3, 4, 5] })],
  ['week', tt('주', null, 'repeat-preset'), (s) => ({ every: 1, unit: 'week', days: [rpDow(s)] })],
  ['2week', tt('2주'), (s) => ({ every: 2, unit: 'week', days: [rpDow(s)] })],
  ['month', tt('월', null, 'repeat-preset'), (s) => ({ every: 1, unit: 'month', on: { n: +s.slice(8), dow: null } })],
  ['3month', tt('3개월'), (s) => ({ every: 3, unit: 'month', on: { n: +s.slice(8), dow: null } })],
  ['6month', tt('6개월'), (s) => ({ every: 6, unit: 'month', on: { n: +s.slice(8), dow: null } })],
  ['year', tt('년', null, 'repeat-preset'), () => ({ every: 1, unit: 'year' })],
]
/** 짧은 설명: 매일 · 주중 · 매주 월요일 · 2주마다 월, 수 · 매월 15일 · 3개월마다 마지막 금요일 · 매년 */
function rpSummary(rp) {
  if (!rp) return tt('사용 안 함')
  const days = (rp.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  if (rp.unit === 'week' && rp.every === 1 && days.join() === '1,2,3,4,5') return tt('주중')
  const what = rp.unit === 'week' ? (days.length === 1 ? rpDowName(days[0]) : days.map((d) => fmtDow(d)).join(', '))
    : rp.unit === 'month' ? (rp.on.dow == null ? (rp.on.n === -1 ? tt('마지막 날') : tt('{n}일', { n: rp.on.n }, 'month-day')) : RP_NTH(rp.on.n) + ' ' + rpDowName(rp.on.dow)) : ''
  const each = rp.every === 1 ? { day: tt('매일'), week: tt('매주'), month: tt('매월'), year: tt('매년') }[rp.unit]
    : tt('{n}{unit}마다', { n: rp.every, unit: RP_UNIT_NAMES[rp.unit] })
  return what ? tt('{each} {what}', { each, what }, 'repeat-summary') : each
}
const rpTimeText = (time) => (time ? timeLabel(time) : tt('자정~오전 3시'))
/** "다음 주기" 글: 내일 오전 9:00 · 2027년 1월 5일 자정~오전 3시 (그 시간대의 벽시계) */
function rpNextText(rp, now = Date.now()) {
  const nx = rpNext(rp, now)
  if (!nx) return null
  const p = rpZoneParts(now, rp.tz)
  return dateLabel(nx.date, new Date(p.y, p.m - 1, p.d)) + ' ' + rpTimeText(rp.time) + (rp.tz !== rpHereZone() ? ` (${rpZoneLabel(rp.tz, nx.at)})` : '')
}
/** 회차의 벽시계 시각을 이 브라우저의 Date로(템플릿의 오늘 · 지금이 그 날 · 그 시각이 되게) */
const rpWallDate = (date, time) => { const [y, m, d] = date.split('-').map(Number), [hh, mm] = (time || '00:00').split(':').map(Number); return new Date(y, m - 1, d, hh, mm) }
const rpRowId = (tplId, date) => `${tplId}-r${date.replace(/-/g, '')}`
/** 템플릿 한 회차 → 새 행(문서에 넣고 "페이지 추가" 자동화까지) */
function rpMakeRow(t, date, time) {
  const dbp = dbPageOf(t.parent), id = rpRowId(t.id, date)
  if (!dbp || pageById(id)) return null
  const at = rpWallDate(date, time)
  const row = newRowPage(dbp.id)
  row.id = id
  row.title = t.title || ''
  const rich = richTitle(t)
  if (rich) setTitleHtml(row, resolveDynHtml(rich, at)) // 제목 속 오늘 멘션도 그 날로
  applyTemplate(row, t, at)
  row.repeatOf = t.id // 어느 반복 템플릿이 만들었는지(id에도 들어 있지만 템플릿 id가 바뀌어도 남게)
  insertRowPage(dbp.id, row)
  autoOnAdd(dbp.id, row)
  return row
}
/** 주기가 된 템플릿마다 행을 만든다. 반환: 만든 행 수. now는 테스트용 */
function repeatTick(now = Date.now()) {
  // 보기 모드는 문서를 읽기만 한다(저장할 곳이 없을 수도 있다): 편집 모드에 들어오면 그때 밀린 회차를 만든다(setMode)
  if (typeof S === 'undefined' || !S.doc || S.mode !== 'edit' || RPT.busy || !Array.isArray(S.doc.pages) || !ui.page) return 0
  const tpls = S.doc.pages.filter((p) => p.tpl && p.repeat && dbPageOf(p.parent))
  if (!tpls.length) return 0
  let made = 0, changed = false
  const dbs = new Set()
  RPT.busy = true
  try {
    for (const t of tpls) {
      const rp = normRepeat(t.repeat)
      if (!rp) continue
      // 설정 시각이 없는 주기(시작 문서 · 손으로 쓴 문서): 편집 모드에서 처음 확인한 때부터 센다 — 늦게 열어도 지난 회차를 한꺼번에 만들지 않는다.
      // 문서에는 회차를 만들 때 함께 적는다(그전에는 문서를 바꾸지 않는다: 열기만 한 시작 문서는 그대로)
      if (!rp.since) { if (!RPT.seen.has(t.id)) RPT.seen.set(t.id, new Date(now).toISOString()); rp.since = RPT.seen.get(t.id) }
      const due = rpDue(rp, now)
      if (!due.length) continue
      for (const d of due) {
        rp.last = d.date
        if (d.skip) continue
        rp.runs = (rp.runs || 0) + 1
        if (rpMakeRow(t, d.date, rp.time)) { made++; dbs.add(t.parent) }
      }
      t.repeat = rp
      changed = true
    }
  } finally { RPT.busy = false }
  if (changed) {
    touched(null)
    dbCacheClear()
    for (const id of dbs) refreshDb(id, true)
  }
  return made
}
// 문서를 연 동안: 30초마다, 다시 볼 때, 문서가 바뀐 뒤(다른 문서를 열거나 실행 취소한 뒤 포함) 확인한다
changeHooks.push(() => { if (RPT.busy) return; clearTimeout(RPT.t); RPT.t = setTimeout(() => repeatTick(), 400) })
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => repeatTick(), 0) })
RPT.tick = setInterval(() => repeatTick(), 30000)
setTimeout(() => repeatTick(), 0)

// ---- 고르기 메뉴 · 주기 편집 창 ----
/** 템플릿 ⋯ 메뉴 · 템플릿 띠의 "복제 주기": 사용 안 함 · 프리셋 · 주기 편집… · 반복 취소 */
function openRepeatMenu(tplId, anchor) {
  const t = pageById(tplId)
  if (!t || !t.tpl || dbLockGuard(t.parent)) return
  const rp = normRepeat(t.repeat), start = rpTomorrow()
  openMenu(anchor, [
    { section: tt('복제 주기') },
    { label: tt('사용 안 함'), checked: !rp, action: () => { if (rp) setRepeat(tplId, null) } },
    ...RP_PRESETS.map(([k, name, make]) => ({ label: name, action: () => repeatDialog(tplId, { ...make(start), start }) })),
    rp ? { label: tt('주기 편집…'), icon: 'pencil', hint: rpSummary(rp), action: () => repeatDialog(tplId) } : null,
  ].filter(Boolean), { keyboard: true, sheet: true })
}
const rpTomorrow = () => ymd(plusDays(new Date(), 1))
function setRepeat(tplId, rp) {
  commit(() => {
    const t = pageById(tplId)
    if (!t) return
    if (rp) t.repeat = { ...normRepeat(rp), since: nowIso(), last: undefined, runs: undefined }
    else delete t.repeat
    if (t.repeat) t.repeat = normRepeat(t.repeat)
  })
  if (rp) setTimeout(() => repeatTick(), 0)
}
/** 주기 편집 창(노션의 "주기 편집"). preset이 있으면 그 값으로 시작한다 */
function repeatDialog(tplId, preset = null) {
  const t = pageById(tplId)
  if (!t || !t.tpl) return
  const cur = normRepeat(t.repeat)
  const base = normRepeat({ time: '', tz: rpHereZone(), start: rpTomorrow(), ...(cur || {}), ...(preset || {}) }) || normRepeat({ every: 1, unit: 'day', start: rpTomorrow() })
  const draft = { ...base, days: base.days || [rpDow(base.start)], on: base.on || { n: +base.start.slice(8), dow: null } }
  delete draft.last; delete draft.runs; delete draft.since
  const first = JSON.stringify(normRepeat(draft))
  const sel = btnSel
  const out = () => normRepeat(draft)
  const body = h('div', { class: 'rp-body' })
  const foot = h('div', { class: 'rp-next' })
  const paint = () => {
    const rows = []
    const n = h('input', { type: 'number', class: 'rp-every', min: '1', max: '99', value: String(draft.every), 'aria-label': tt('간격') })
    n.addEventListener('input', () => { const v = Math.floor(+n.value); if (v >= 1 && v <= 99) { draft.every = v; paintFoot() } })
    rows.push(h('div', { class: 'bcfg-row' }, h('span', { class: 'rp-lb' }, tt('매')), n, sel(draft.unit, RP_UNITS.map((u) => [u, RP_UNIT_NAMES[u]]), (v) => { draft.unit = v; paint() })))
    if (draft.unit === 'week') {
      const order = [1, 2, 3, 4, 5, 6, 0]
      rows.push(h('div', { class: 'bcfg-row rp-days', role: 'group', 'aria-label': tt('요일') }, order.map((d) => h('button', { type: 'button', class: 'rp-day' + (draft.days.includes(d) ? ' on' : ''), 'aria-pressed': String(draft.days.includes(d)), dataset: { d },
        onclick: () => { draft.days = draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d]; paint() } }, fmtDow(d)))))
    }
    if (draft.unit === 'month') {
      const byDay = draft.on.dow == null
      const nOpts = byDay ? [...Array.from({ length: 31 }, (_, i) => [String(i + 1), tt('{n}일', { n: i + 1 }, 'month-day')]), ['-1', tt('마지막 날')]] : [...[1, 2, 3, 4].map((i) => [String(i), RP_NTH(i)]), ['-1', RP_NTH(-1)]]
      rows.push(h('div', { class: 'bcfg-row' }, h('span', { class: 'rp-lb' }, tt('지정 날짜')),
        sel(String(draft.on.n), nOpts, (v) => { draft.on.n = +v; paintFoot() }),
        sel(byDay ? 'day' : String(draft.on.dow), [['day', tt('일', null, 'month-day-kind')], ...[0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), rpDowName(d)])], (v) => {
          if (v === 'day') draft.on = { n: draft.on.n === -1 ? -1 : Math.min(draft.on.n, 31), dow: null }
          else draft.on = { n: draft.on.n === -1 || draft.on.n > 4 ? (draft.on.n === -1 ? -1 : 1) : draft.on.n, dow: +v }
          paint()
        })))
    }
    const times = [['', tt('자정 전후') + ' — ' + tt('자정~오전 3시')]]
    for (let m = 3 * 60 + 15; m < 24 * 60; m += 15) { const k = `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`; times.push([k, timeLabel(k)]) }
    rows.push(h('div', { class: 'bcfg-row' }, h('span', { class: 'rp-lb' }, tt('시간')), sel(draft.time, times, (v) => { draft.time = v; paintFoot() }, 'rp-time')))
    const sd = h('input', { type: 'date', class: 'rp-start', value: draft.start, 'aria-label': tt('시작 시간') })
    sd.addEventListener('change', () => { if (validDateAttr(sd.value)) { draft.start = sd.value; paintFoot() } })
    rows.push(h('div', { class: 'bcfg-row' }, h('span', { class: 'rp-lb' }, tt('시작 시간')), sd))
    const endKind = draft.end ? (draft.end.count ? 'count' : 'date') : ''
    const endRow = h('div', { class: 'bcfg-row' }, h('span', { class: 'rp-lb' }, tt('종료일')),
      sel(endKind, [['', tt('없음')], ['count', tt('실행 횟수')], ['date', tt('특정 날짜')]], (v) => {
        draft.end = v === 'count' ? { count: 10 } : v === 'date' ? { date: ymd(plusDays(isoToDate(draft.start), 30)) } : undefined
        paint()
      }, 'rp-end'))
    if (endKind === 'count') {
      const c = h('input', { type: 'number', class: 'rp-count', min: '1', max: '9999', value: String(draft.end.count), 'aria-label': tt('실행 횟수') })
      c.addEventListener('input', () => { const v = Math.floor(+c.value); if (v >= 1) { draft.end = { count: Math.min(9999, v) }; paintFoot() } })
      endRow.append(c, h('span', { class: 'faint' }, tt('회 실행 후')))
    } else if (endKind === 'date') {
      const ed = h('input', { type: 'date', class: 'rp-until', value: draft.end.date, 'aria-label': tt('종료일') })
      ed.addEventListener('change', () => { if (validDateAttr(ed.value)) { draft.end = { date: ed.value }; paintFoot() } })
      endRow.append(ed)
    }
    rows.push(endRow)
    rows.push(h('div', { class: 'bcfg-row' }, h('span', { class: 'rp-lb' }, tt('시간대')), zoneSel()))
    body.replaceChildren(...rows)
    paintFoot()
  }
  const zoneSel = () => {
    const here = rpHereZone()
    let list = []
    try { list = Intl.supportedValuesOf('timeZone') } catch { list = [] }
    if (!list.includes(here)) list.unshift(here)
    if (!list.includes(draft.tz)) list.unshift(draft.tz)
    const opts = [[here, tt('현재 시간대') + ' — ' + rpZoneLabel(here)], ...list.filter((z) => z !== here).map((z) => [z, z.replace(/_/g, ' ') + ' — ' + rpZoneLabel(z).replace(/^.*\(/, '(')])]
    return sel(draft.tz, opts, (v) => { draft.tz = v; paintFoot() }, 'rp-tz')
  }
  const paintFoot = () => {
    const rp = out(), txt = rp && rpNextText({ ...rp, since: nowIso() })
    foot.replaceChildren(txt ? h('span', null, tt('다음 주기: {when}', { when: txt })) : h('span', { class: 'rp-never' }, tt('이 자동화는 절대 실행되지 않습니다.')),
      txt ? h('div', { class: 'rp-how' }, tt('그때마다 이 템플릿으로 새 페이지를 만듭니다. 문서를 편집하는 동안 만들고, 닫혀 있던 동안 지난 회차는 다음에 편집할 때 만듭니다.')) : null)
  }
  const dirty = () => JSON.stringify(out()) !== first || !cur
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true) }
  const tryClose = async () => {
    if (!dirty()) return close()
    const ok = await modal({ title: tt('저장되지 않은 변경 사항을 삭제할까요?'), body: '', actions: [{ label: tt('취소'), value: false }, { label: tt('삭제'), value: true, danger: true }] })
    if (ok) close()
  }
  const onKey = (e) => { if (e.key === 'Escape' && document.body.lastElementChild === back) { e.preventDefault(); e.stopPropagation(); void tryClose() } }
  const save = () => { const rp = out(); if (!rp) return; close(); setRepeat(tplId, rp) }
  const box = h('div', { class: 'modal bcfg rp-dlg', role: 'dialog', 'aria-modal': 'true' },
    h('h2', null, svgIcon('repeat'), ' ', tt('주기 편집')),
    body, foot,
    h('div', { class: 'acts' },
      cur ? h('button', { type: 'button', class: 'danger rp-off', onclick: () => { close(); setRepeat(tplId, null) } }, tt('반복 취소')) : null,
      h('span', { class: 'grow' }),
      h('button', { type: 'button', onclick: () => void tryClose() }, tt('취소')),
      h('button', { type: 'button', class: 'primary rp-save', onclick: save }, tt('저장하기'))))
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) void tryClose() } }, box)
  paint()
  closeMenu(); closePop()
  document.body.append(back)
  document.addEventListener('keydown', onKey, true)
  const f = box.querySelector('.rp-save')
  if (f) f.focus()
  return { close, draft }
}
