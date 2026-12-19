// ---- 캘린더 ----------------------------------------------------------------------
function calendarView(dbp, view, rows, edit) {
  const body = h('div', { class: 'db-body db-calbox' })
  const dp = propById(dbp, view.date)
  if (!dp || dp.type !== 'date') { body.append(h('div', { class: 'db-empty' }, tt('날짜 속성이 없습니다. ⋯ 보기 설정에서 고르세요.'))); return body }
  const key = dbp.id + ':' + view.id, now = new Date()
  const [Y, M] = DBUI.month.get(key) || [now.getFullYear(), now.getMonth()]
  const go_ = (y, m) => {
    const next = new Date(y, m, 1)
    const delta = (next.getFullYear() - Y) * 12 + next.getMonth() - M
    if (!delta) return
    const root = body.closest('.db')
    DBUI.month.set(key, [next.getFullYear(), next.getMonth()])
    refreshDb(dbp.id, true)
    moEnter(root?.querySelector('.db-cal'), Math.sign(delta) * 12)
  }
  body.append(h('div', { class: 'db-cal-h' }, h('b', { class: 'ym' }, fmtYM(Y, M + 1)),
    h('span', { class: 'sp' }),
    h('button', { title: tt('이전 달'), onclick: () => go_(Y, M - 1) }, '‹'),
    h('button', { onclick: () => go_(now.getFullYear(), now.getMonth()) }, tt('오늘')),
    h('button', { title: tt('다음 달'), onclick: () => go_(Y, M + 1) }, '›')))
  const byDay = new Map()
  for (const r of rows) { // 기간(시작~끝)은 걸친 날마다 넣는다
    const v = propVal(r, dp), d0 = datePart(v), d1 = dateEndPart(v)
    if (!d0) continue
    for (let d = d0, n = 0; d <= d1 && n < 370; d = addDays(d, 1), n++) { if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(r) }
  }
  const spanKey = (r) => { const v = propVal(r, dp), a = datePart(v); return a === dateEndPart(v) ? '9' : '0' + a } // 기간 일정을 위에, 먼저 시작한 것부터(띠가 날마다 같은 줄에 오게)
  for (const list of byDay.values()) list.sort((x, y) => spanKey(x).localeCompare(spanKey(y)))
  const lead = weekPos(new Date(Y, M, 1).getDay()), start = new Date(Y, M, 1 - lead) // 주 시작 요일은 이 브라우저 설정(일요일 · 월요일)
  const weeks = Math.ceil((lead + new Date(Y, M + 1, 0).getDate()) / 7)
  const grid = h('div', { class: 'db-cal' }, [0, 1, 2, 3, 4, 5, 6].map((i) => h('div', { class: 'dow' }, fmtDow(weekDow(i)))))
  const today = ymd(now)
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), k = ymd(d)
    const cell = h('div', { class: 'day' + (d.getMonth() !== M ? ' out' : '') + (k === today ? ' today' : ''), dataset: { date: k } },
      h('div', { class: 'dh' }, h('span', { class: 'dn' }, String(d.getDate())),
        edit && h('button', { class: 'dadd', title: tt('이 날짜에 새로 만들기'), onclick: () => addRow(dbp.id, view.id, { preset: { [dp.id]: k }, edit: true }) }, svgIcon('plus'))))
    for (const r of byDay.get(k) || []) {
      const dv = propVal(r, dp), d0 = datePart(dv), d1 = dateEndPart(dv), span = d0 !== d1
      // 기간 일정은 이어진 띠로: 첫날·주의 첫 칸에만 제목을 쓰고, 사이 칸은 좌우를 붙인다
      const head = !span || k === d0 || i % 7 === 0
      const ev = h('div', { class: 'ev' + (span ? ' span' + (k === d0 ? ' s0' : '') + (k === d1 ? ' s1' : '') : ''), dataset: { row: r.id }, title: (r.title || tt('제목 없음')) + (span ? `\n${fmtDateRange(dv)}` : '') },
        head ? [...(r.icon ? [iconNode(r.icon), ' '] : []), titleView(r, { links: false }) || h('span', { class: 'faint' }, tt('제목 없음'))] : ' ') // h()는 한 단계만 펼친다
      if (edit) ev.addEventListener('pointerdown', (e) => onEventDown(e, dbp.id, view.id, r.id, ev))
      else ev.addEventListener('click', () => openRow(r.id, ev))
      cell.append(ev)
    }
    grid.append(cell)
  }
  body.append(grid)
  const undated = rows.filter((r) => !datePart(propVal(r, dp))).length
  if (undated) body.append(h('div', { class: 'db-count' }, tt('날짜 없는 행 {n}개 (표 보기에서 볼 수 있습니다)', { n: undated })))
  return body
}
const VIEW_RENDER = { table: tableView, board: boardView, list: listView, gallery: galleryView, calendar: calendarView }
