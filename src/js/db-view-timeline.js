// ---- 타임라인 보기 ----------------------------------------------------------------------
// 날짜 속성으로 행을 가로 막대로 놓는다. 끝 날짜: (a) 날짜 값의 끝 → (b) 보기의 "끝 날짜 속성" → (c) 하루.
const TL_UNITS = {
  day: { label: tt('일', null, 'unit'), ppd: 36, pad: 21, max: 1500 }, week: { label: tt('주', null, 'unit'), ppd: 14, pad: 56, max: 5000 }, month: { label: tt('월', null, 'unit'), ppd: 5, pad: 150, max: 20000 },
  quarter: { label: tt('분기', null, 'unit'), ppd: 2, pad: 365, max: 40000 }, year: { label: tt('년', null, 'unit'), ppd: 0.7, pad: 1095, max: 90000 },
}
const TL_ROW = 34, TL_TITLE_W = 220, TL_COL_W = 130
function tlCfg(dbp, view) {
  const t = isObj(view.timeline) ? view.timeline : {}
  const ep = t.end && t.end !== view.date ? propById(dbp, t.end) : null
  return { unit: TL_UNITS[t.unit] ? t.unit : 'month', end: ep && ep.type === 'date' ? ep.id : '', table: t.table !== false,
    cols: (Array.isArray(t.cols) ? t.cols : []).filter((id) => { const p = propById(dbp, id); return p && p.type !== 'title' }) }
}
function tlState(dbId, viewId) {
  const k = dbId + ':' + viewId
  if (!VX.tl.has(k)) VX.tl.set(k, { left: null, from: null, to: null, unit: null })
  return VX.tl.get(k)
}
/** 행의 기간(날 번호). 시작이 없으면 null */
function tlSpan(row, dp, ep) {
  const r = dateRangeOf(propVal(row, dp)), s = dayNum(datePart(r.start))
  if (s == null) return null
  let e = dayNum(datePart(r.end))
  const own = e != null
  if (!own && ep) e = dayNum(datePart(dateRangeOf(propVal(row, ep)).start))
  if (e == null || e < s) e = s
  return { s, e, own, resizable: own || !!ep || dp.type === 'date' } // 끝 날짜 속성이 없어도 날짜 값 자체가 기간('시작/끝')이 될 수 있다
}
/** 막대를 옮기거나 늘인 결과를 값에 쓴다(값의 모양과 시간 부분은 지킨다) */
function tlSetSpan(row, dp, ep, s, e) {
  const v = propVal(row, dp), r = dateRangeOf(v)
  const start = keepTime(r.start, dayStr(s))
  if (r.end) { setPropVal(row, dp, withDateRange(v, start, e > s || str(r.end).includes('T') ? keepTime(r.end, dayStr(e)) : '')); return }
  if (!ep && e > s && dp.type === 'date') { setPropVal(row, dp, withDateRange(v, start, dayStr(e))); return } // 막대를 늘이면 값이 기간이 된다
  setPropVal(row, dp, withDateRange(v, start, ''))
  if (!ep) return
  const ov = propVal(row, ep), had = !!datePart(dateRangeOf(ov).start)
  if (had || e > s) setPropVal(row, ep, withDateRange(ov, keepTime(dateRangeOf(ov).start, dayStr(e)), ''))
}
function tlFloor(n, unit) {
  const d = dayDate(n), y = d.getUTCFullYear(), m = d.getUTCMonth()
  if (unit === 'week') return n - weekPos(d.getUTCDay()) // 주 눈금은 이 브라우저의 주 시작 요일부터
  if (unit === 'month') return Math.round(Date.UTC(y, m, 1) / 864e5)
  if (unit === 'quarter') return Math.round(Date.UTC(y, m - (m % 3), 1) / 864e5)
  if (unit === 'year') return Math.round(Date.UTC(y, 0, 1) / 864e5)
  return n
}
function tlNext(n, unit) {
  const d = dayDate(n), y = d.getUTCFullYear(), m = d.getUTCMonth()
  if (unit === 'week') return n + 7
  if (unit === 'month') return Math.round(Date.UTC(y, m + 1, 1) / 864e5)
  if (unit === 'quarter') return Math.round(Date.UTC(y, m + 3, 1) / 864e5)
  if (unit === 'year') return Math.round(Date.UTC(y + 1, 0, 1) / 864e5)
  return n + 1
}
const tlFmt = (n) => { const d = dayDate(n); return fmtMD(d.getUTCMonth() + 1, d.getUTCDate()) }
function timelineView(dbp, view, rows, edit) {
  const body = h('div', { class: 'db-body db-tl' })
  const dbId = dbp.id, viewId = view.id, dp = propById(dbp, view.date)
  if (!dp || dp.type !== 'date') { body.append(h('div', { class: 'db-empty' }, tt('날짜 속성이 없습니다. ⋯ 보기 설정에서 고르세요.'))); return body }
  const c = tlCfg(dbp, view), st = tlState(dbId, viewId), ep = c.end ? propById(dbp, c.end) : null
  const local = !edit || viewLocked(dbId, viewId) // 보기 모드·잠긴 보기: 눈금 단위는 화면에서만 바꾼다
  const unit = local && st.unit && TL_UNITS[st.unit] ? st.unit : c.unit, U = TL_UNITS[unit], ppd = U.ppd
  const today = dayNum(ymd(new Date()))
  const items = rows.map((r) => ({ r, span: tlSpan(r, dp, ep) }))
  let lo = today, hi = today
  for (const it of items) if (it.span) { lo = Math.min(lo, it.span.s); hi = Math.max(hi, it.span.e) }
  if (st.from != null) lo = Math.min(lo, st.from)
  if (st.to != null) hi = Math.max(hi, st.to)
  lo -= U.pad; hi += U.pad
  if (hi - lo > U.max) { const f = st.left != null ? Math.round(st.left) : today; lo = Math.max(lo, f - U.max / 2); hi = Math.min(hi, lo + U.max); lo = Math.min(lo, today - 7); hi = Math.max(hi, today + 7) }
  lo = tlFloor(lo, unit); hi = tlNext(tlFloor(hi, unit), unit) - 1
  const W = Math.round((hi - lo + 1) * ppd), X = (n) => (n - lo) * ppd
  const cols = c.table ? c.cols.map((id) => propById(dbp, id)) : []
  const sideW = c.table ? TL_TITLE_W + cols.length * TL_COL_W : 0
  const gp = propById(dbp, view.group) || null // 그룹화 설정(그룹 팝오버)은 다른 보기와 같이 쓴다

  // 도구 줄: 눈금 단위, 이전/오늘/다음
  const sc = h('div', { class: 'tl-scroll' })
  const viewW = () => Math.max(60, sc.clientWidth - sideW)
  const setUnit = (u) => {
    if (u === unit) return
    const center = lo + (sc.scrollLeft + viewW() / 2) / ppd
    st.left = center - viewW() / 2 / TL_UNITS[u].ppd
    if (!local) { st.unit = null; dbCommit(() => { const v = viewOf(dbId, viewId); if (v) v.timeline = { ...(isObj(v.timeline) ? v.timeline : {}), unit: u } }) }
    else { st.unit = u; refreshDb(dbId, true) }
  }
  const page = (dir) => {
    const stepDays = viewW() * 0.8 / ppd, left = lo + sc.scrollLeft / ppd + dir * stepDays
    if (left < lo || left + viewW() / ppd > hi + 1) { st.left = left; if (dir < 0) st.from = Math.floor(left) + U.pad; else st.to = Math.ceil(left + viewW() / ppd) - U.pad; refreshDb(dbId, true) }
    else sc.scrollTo({ left: X(left), behavior: moOn() ? 'smooth' : 'instant' })
  }
  const toToday = () => sc.scrollTo({ left: X(today + 0.5) - viewW() / 2, behavior: moOn() ? 'smooth' : 'instant' })
  body.append(h('div', { class: 'tl-bar' },
    h('div', { class: 'seg' }, Object.entries(TL_UNITS).map(([u, x]) => h('button', { class: 'tl-unit' + (u === unit ? ' on' : ''), type: 'button', dataset: { unit: u }, onclick: () => setUnit(u) }, x.label))),
    h('span', { class: 'sp' }),
    h('button', { class: 'tl-nav', type: 'button', title: tt('이전'), onclick: () => page(-1) }, '‹'),
    h('button', { class: 'tl-nav tl-today', type: 'button', onclick: toToday }, tt('오늘')),
    h('button', { class: 'tl-nav', type: 'button', title: tt('다음'), onclick: () => page(1) }, '›')))

  const inner = h('div', { class: 'tl-inner', style: `width:${sideW + W}px;--tls:${sideW}px` })
  // 눈금
  const scale = h('div', { class: 'tl-scale', style: `width:${W}px` }), grid = h('div', { class: 'tl-grid', style: `left:${sideW}px;width:${W}px` })
  const topUnit = unit === 'day' || unit === 'week' ? 'month' : unit === 'year' ? null : 'year'
  if (topUnit) for (let n = tlFloor(lo, topUnit); n <= hi; n = tlNext(n, topUnit)) {
    const d = dayDate(n), x = Math.max(0, X(n))
    scale.append(h('div', { class: 'tl-top', style: `left:${x}px;width:${X(Math.min(hi + 1, tlNext(n, topUnit))) - x}px` }, h('span', null, topUnit === 'month' ? fmtYM(d.getUTCFullYear(), d.getUTCMonth() + 1) : fmtYear(d.getUTCFullYear()))))
    if (n > lo) grid.append(h('i', { class: 'major', style: `left:${X(n)}px` }))
  }
  for (let n = lo; n <= hi; n = tlNext(n, unit)) {
    const d = dayDate(n), nx = tlNext(n, unit)
    const label = unit === 'day' ? String(d.getUTCDate()) : unit === 'week' ? tt('{day}일', { day: d.getUTCDate() }) : unit === 'month' ? fmtMonth(d.getUTCMonth() + 1) : unit === 'quarter' ? tt('{q}분기', { q: Math.floor(d.getUTCMonth() / 3) + 1 }) : `${d.getUTCFullYear()}`
    const cur = today >= n && today < nx
    scale.append(h('div', { class: 'tl-low' + (cur ? ' cur' : ''), style: `left:${X(n)}px;width:${X(nx) - X(n)}px` }, label))
    if (n > lo) grid.append(h('i', { style: `left:${X(n)}px` }))
    if (unit === 'day' && (d.getUTCDay() === 0 || d.getUTCDay() === 6)) grid.append(h('i', { class: 'wk', style: `left:${X(n)}px;width:${ppd}px` }))
  }
  grid.append(h('i', { class: 'now', title: tt('오늘'), style: `left:${X(today + 0.5)}px` }))
  const headCell = (cell, p) => { const di = propDescMark(cell, p, 'top', false); if (di) cell.append(di); return cell } // 속성 설명 ⓘ(이슈 #29) — 이 머리는 눌러도 메뉴가 없어 ⓘ를 누르면 설명
  const sideHead = c.table ? h('div', { class: 'tl-side tl-sh', style: `width:${sideW}px` }, headCell(h('div', { class: 'tl-c', style: `width:${TL_TITLE_W}px` }, propById(dbp, 'title').name), propById(dbp, 'title')),
    cols.map((p) => headCell(h('div', { class: 'tl-c', style: `width:${TL_COL_W}px`, title: p.name }, h('span', { class: 'pi' }, typeIcon(p.type)), ' ', p.name), p))) : null
  inner.append(h('div', { class: 'tl-hrow' }, sideHead, scale), grid)

  const ctx = { dbId, viewId, lo, ppd, sc }
  const dayAt = (track, clientX) => lo + Math.floor((clientX - track.getBoundingClientRect().left) / ppd)
  const rowEl = (it, color) => {
    const r = it.r, sp = it.span
    const track = h('div', { class: 'tl-track', style: `width:${W}px` })
    if (sp) {
      const bar = h('div', { class: 'tl-barx' + (edit ? ' ed' : ''), dataset: { row: r.id }, title: `${r.title || tt('제목 없음')}\n${tlFmt(sp.s)}${sp.e > sp.s ? ' → ' + tlFmt(sp.e) : ''}`,
        style: `left:${X(sp.s)}px;width:${Math.max(8, (sp.e - sp.s + 1) * ppd)}px` + (color && color !== 'default' ? `;--pc:var(--t-${color})` : '') },
      edit && sp.resizable && h('i', { class: 'rz l', dataset: { rz: 'l' } }),
      h('span', { class: 'tl-bt' }, r.icon ? [iconNode(r.icon), ' '] : '', titleView(r, { links: false }) || h('span', { class: 'faint' }, tt('제목 없음'))),
      edit && sp.resizable && h('i', { class: 'rz r', dataset: { rz: 'r' } }))
      if (edit) bar.addEventListener('pointerdown', (e) => tlDrag(e, ctx, r.id, bar, sp))
      else bar.addEventListener('click', (e) => rowClick(e, r.id, bar))
      track.append(bar)
    } else if (edit) {
      track.classList.add('empty')
      track.title = tt('눌러서 날짜 정하기')
      track.addEventListener('click', (e) => { const n = dayAt(track, e.clientX); dbCommit(() => { const d = dbPageOf(dbId), row = pageById(r.id), p = d && propById(d, view.date); if (row && p) setPropVal(row, p, dayStr(n)) }) })
    }
    let side = null
    if (c.table) {
      const tp = propById(dbp, 'title'), tc = h('div', { class: 'tl-c title' + (edit ? ' ed' : ''), style: `width:${TL_TITLE_W}px` }, renderValue(r, tp))
      if (!r.title) tc.append(h('span', { class: 'faint' }, tt('제목 없음')))
      const tcopy = copyValueBtn(r, tp)
      if (tcopy) tc.append(tcopy)
      tc.append(h('button', { class: 'db-open', title: tt('페이지로 열기'), onclick: (e) => { e.stopPropagation(); openRow(r.id, e.currentTarget) } }, tt('열기')))
      bindValueCell(tc, dbId, r.id, 'title')
      side = h('div', { class: 'tl-side', style: `width:${sideW}px` }, tc, cols.map((p) => {
        const td = h('div', { class: 'tl-c' + (edit && editableProp(p) ? ' ed' : '') + ' t-' + p.type, style: `width:${TL_COL_W}px` }, renderValue(r, p, { view }), copyValueBtn(r, p))
        bindValueCell(td, dbId, r.id, p.id)
        return td
      }))
    }
    return h('div', { class: 'tl-row', dataset: { row: r.id } }, side, track)
  }
  const addEl = (preset) => {
    const ghost = h('div', { class: 'tl-ghost', hidden: true }, svgIcon('plus'))
    const track = h('div', { class: 'tl-track add', style: `width:${W}px`, title: tt('눌러서 이 날짜에 새로 만들기') }, ghost)
    const add = (n) => addRow(dbId, viewId, { preset: { ...preset, [dp.id]: dayStr(n) }, edit: true })
    track.addEventListener('pointermove', (e) => { const n = dayAt(track, e.clientX); ghost.hidden = false; ghost.style.left = X(n) + 'px'; ghost.style.width = Math.max(18, ppd) + 'px'; ghost.title = tlFmt(n) })
    track.addEventListener('pointerleave', () => { ghost.hidden = true })
    track.addEventListener('click', (e) => add(dayAt(track, e.clientX)))
    return h('div', { class: 'tl-row addrow' }, c.table ? h('div', { class: 'tl-side', style: `width:${sideW}px` }, h('div', { class: 'tl-c tl-new', style: `width:${sideW}px`, onclick: () => add(today) }, ico(tt('+ 새로 만들기')))) : null, track)
  }
  // 처음 불러오기(db-render.js loadCut): 그룹마다 "↓ 더 불러오기" 줄. 그룹 머리줄처럼 왼쪽 칸에 둔다
  const moreEl = (cut) => cut.more && h('div', { class: 'tl-row tl-more' }, h('div', { class: 'tl-side' + (c.table ? '' : ' bare'), style: c.table ? `width:${sideW}px` : null }, cut.more), h('div', { class: 'tl-track', style: `width:${c.table ? W : 0}px` }))
  if (gp) {
    const itemOf = new Map(items.map((it) => [it.r, it]))
    for (const g of buildGroups(gp, view.groupCfg || {}, rows)) {
      if (!g.rows.length && (g.empty || !edit)) continue
      const folded = groupFolded(dbp, view, false, g.key)
      const lab = [h('button', { class: 'tg', type: 'button', title: folded ? tt('펴기') : tt('접기'), 'aria-expanded': String(!folded), onclick: () => toggleGroupFold(dbId, viewId, false, g.key) }, folded ? '▸' : '▾'),
        groupLabel(gp, g, true), h('span', { class: 'cnt' }, groupCalcText(dbp, view, g.rows))]
      inner.append(h('div', { class: 'tl-row tl-g' + (folded ? ' folded' : ''), dataset: { group: g.key } }, h('div', { class: 'tl-side tl-gl', style: c.table ? `width:${sideW}px` : null }, lab), h('div', { class: 'tl-track', style: `width:${c.table ? W : 0}px` })))
      if (folded) continue
      const cut = loadCutSeq(dbId, view, 'g\u0001' + g.key, subSeq(dbp, view, g.rows, false))
      for (const s of cut.items) inner.append(subEl(dbp, view, s, (r) => rowEl(itemOf.get(r), g.opt ? g.opt.color : ''), edit))
      if (cut.more) inner.append(moreEl(cut))
      if (edit) inner.append(addEl(groupPreset(dbp, view, g.key)))
    }
  } else {
    const itemOf = new Map(items.map((it) => [it.r, it]))
    const cut = loadCutSeq(dbId, view, '', subSeq(dbp, view, rows, true))
    for (const s of cut.items) inner.append(subEl(dbp, view, s, (r) => rowEl(itemOf.get(r) || { r, span: tlSpan(r, dp, ep) }, ''), edit))
    if (cut.more) inner.append(moreEl(cut))
    if (edit) inner.append(addEl({}))
  }
  if (!items.length && !edit) inner.append(h('div', { class: 'db-empty' }, tt('행이 없습니다')))
  sc.append(inner)
  body.append(sc)
  const undated = items.filter((it) => !it.span).length
  body.append(h('div', { class: 'db-count' }, tt('개수 {n}', { n: rows.length }) + (undated ? ' · ' + tt('날짜 없는 행 {n}개', { n: undated }) : '') + (edit ? ' · ' + tt('막대를 끌어 날짜를 옮깁니다') : '')))
  // 스크롤 위치: 다시 그려도 보던 날짜를 지킨다. 처음엔 오늘이 가운데.
  let placed = false
  onSized(sc, () => {
    if (placed) return
    placed = true
    sc.scrollLeft = st.left != null ? X(st.left) : X(today + 0.5) - viewW() / 2
    sc.addEventListener('scroll', () => { st.left = lo + sc.scrollLeft / ppd }, { passive: true })
    tlFitLabels(inner)
  })
  depDecorate(dbp, view, inner, { edit, sideW, W, dp, ep }) // 종속성 화살표
  return body
}
/** 이름이 막대보다 길면 막대 오른쪽 바깥에 적는다(노션처럼). 너비를 한꺼번에 잰 뒤 한꺼번에 표시한다. */
function tlFitLabels(inner) {
  const bars = Array.from(inner.querySelectorAll('.tl-barx'))
  const ws = bars.map((bar) => { const t = bar.querySelector('.tl-bt'); return t ? t.offsetWidth : 0 })
  bars.forEach((bar, i) => { bar._tw = ws[i]; tlFitLabel(bar) })
}
function tlFitLabel(bar) { if (bar._tw != null) bar.classList.toggle('out', bar._tw + 16 > (parseFloat(bar.style.width) || bar.offsetWidth)) }
/** 막대 끌기: 가운데는 옮기기, 양 끝(.rz)은 길이 조절. 움직이지 않고 떼면 행 페이지 열기. Esc로 취소. */
function tlDrag(e, ctx, rowId, bar, sp) {
  if (e.button !== 0) return
  e.preventDefault(); e.stopPropagation()
  closePop(); closeMenu()
  const mode = e.target.dataset && e.target.dataset.rz ? e.target.dataset.rz : 'move'
  const { lo, ppd, sc } = ctx, x0 = e.clientX, sl0 = sc.scrollLeft
  let moved = false, s = sp.s, en = sp.e, lx = x0, raf = 0, depRaf = 0
  const tip = h('span', { class: 'tl-dtip' })
  const inner = bar.closest('.tl-inner')
  const redrawDeps = () => { depRaf = 0; if (inner && inner._depDraw) inner._depDraw() } // 종속성 화살표가 막대를 따라오게(프레임마다 한 번)
  const apply = () => {
    const dd = Math.round((lx - x0 + sc.scrollLeft - sl0) / ppd)
    s = sp.s; en = sp.e
    if (mode === 'move') { s += dd; en += dd } else if (mode === 'l') s = Math.min(sp.e, sp.s + dd); else en = Math.max(sp.s, sp.e + dd)
    bar.style.left = (s - lo) * ppd + 'px'
    bar.style.width = Math.max(8, (en - s + 1) * ppd) + 'px'
    tlFitLabel(bar)
    tip.textContent = tlFmt(s) + (en > s ? ' → ' + tlFmt(en) : '')
    if (inner && inner._depDraw && !depRaf) depRaf = requestAnimationFrame(redrawDeps)
  }
  const tick = () => { // 가장자리에서는 가로로 스크롤
    raf = 0
    const r = sc.getBoundingClientRect(), v = lx > r.right - 36 ? 12 : lx < r.left + 36 + (sc.querySelector('.tl-side') ? sc.querySelector('.tl-side').offsetWidth : 0) && lx >= r.left ? -12 : 0
    if (!v || !moved) return
    const before = sc.scrollLeft
    sc.scrollLeft += v
    if (sc.scrollLeft !== before) { apply(); raf = requestAnimationFrame(tick) }
  }
  const move = (ev) => {
    lx = ev.clientX
    if (!moved) { if (Math.abs(lx - x0) < 4) return; moved = true; bar.classList.add('drag'); bar.append(tip); document.body.classList.add(mode === 'move' ? 'db-dragging' : 'db-resizing') }
    apply()
    if (!raf) raf = requestAnimationFrame(tick)
  }
  const end = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', key, true)
    cancelAnimationFrame(raf); cancelAnimationFrame(depRaf); depRaf = 0
    document.body.classList.remove('db-dragging', 'db-resizing')
    bar.classList.remove('drag'); tip.remove()
  }
  const up = (ev) => {
    end()
    if (!moved) { if (mode === 'move') rowClick(ev, rowId, bar); return }
    if (s === sp.s && en === sp.e) { apply(); cancelAnimationFrame(depRaf); redrawDeps(); return }
    dbCommit(() => {
      const d = dbPageOf(ctx.dbId), v = viewOf(ctx.dbId, ctx.viewId), row = pageById(rowId), dp = d && v && propById(d, v.date)
      if (!row || !dp) return
      const c = tlCfg(d, v)
      tlSetSpan(row, dp, c.end ? propById(d, c.end) : null, s, en)
    })
  }
  const key = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(); bar.style.left = (sp.s - lo) * ppd + 'px'; bar.style.width = Math.max(8, (sp.e - sp.s + 1) * ppd) + 'px'; tlFitLabel(bar); redrawDeps() } }
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', key, true)
}
function timelineSettings(box, dbp, view, dbId, viewId) {
  const c = tlCfg(dbp, view), props = dbp.db.props
  const setT = (patch) => popCommit(() => { const v = viewOf(dbId, viewId); if (v) v.timeline = { ...(isObj(v.timeline) ? v.timeline : {}), ...patch } })
  const ds = props.filter((p) => p.type === 'date')
  box.append(h('div', { class: 'sec' }, tt('타임라인')),
    setRow(tt('날짜 기준'), popSel(propPairs(ds), view.date, (d) => popCommit(() => { const v = viewOf(dbId, viewId); v.date = d; if (v.timeline && v.timeline.end === d) delete v.timeline.end }))),
    setRow(tt('끝 날짜'), popSel([['', tt('없음 (하루 또는 값의 기간)')], ...propPairs(ds.filter((p) => p.id !== view.date))], c.end, (end) => setT({ end }))),
    setRow(tt('눈금 단위'), popSel(Object.entries(TL_UNITS).map(([u, x]) => [u, x.label]), c.unit, (unit) => setT({ unit }))),
    setToggle(tt('왼쪽 표 보이기'), c.table, (table) => setT({ table })))
  if (!ds.some((p) => p.id !== view.date)) box.append(h('div', { class: 'faint pad' }, tt('끝 날짜로 쓸 두 번째 날짜 속성이 없습니다. 날짜 속성을 하나 더 만들면 막대 길이를 조절할 수 있습니다.')))
  const others = props.filter((p) => p.type !== 'title')
  if (c.table && others.length) {
    box.append(h('div', { class: 'sec' }, tt('표에 표시할 속성')))
    for (const p of others) box.append(setToggle([h('span', { class: 'pi' }, typeIcon(p.type)), p.name], c.cols.includes(p.id), (on) => setT({ cols: on ? [...c.cols, p.id] : c.cols.filter((x) => x !== p.id) })))
  }
}
function formSettings(box, dbp, view, dbId) {
  box.append(h('div', { class: 'faint pad' }, tt('질문은 양식의 "구성" 모드에서 고르고 순서를 바꿉니다. 제출한 응답은 이 데이터베이스의 행이 됩니다(지금 {n}개).', { n: dbRows(dbp).length })))
}
const VIEW_SETTINGS = { chart: chartSettings, form: formSettings, timeline: timelineSettings }
Object.assign(VIEW_RENDER, { chart: chartView, form: formView, timeline: timelineView })

