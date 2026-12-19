// ---- 표 칸 범위 선택 ------------------------------------------------------------------
// 노션처럼: 칸을 눌러 다른 칸까지 끌거나 Shift+클릭하면 칸 범위를 고른다. 고른 칸은 옅게 칠하고, 처음 고른 칸(anchor)에만 테두리를 두른다.
//   Delete·Backspace 값 비우기 · Ctrl+C/X/V 복사·잘라내기·붙여넣기(탭으로 나눈 글) · Ctrl+D 처음 칸 값으로 채우기 ·
//   화살표로 옮기기(Shift: 넓히기) · Esc 해제. 노션처럼 Enter는 처음 칸 하나만, 고른 칸을 누르면 그 칸 하나만 편집한다(범위는 풀린다).
// 행 선택(DBSEL)처럼 화면 상태라 문서에 넣지 않는다. 행 선택·블록 선택과는 하나만 켜진다.
const CSEL = { db: '', lk: '', inPage: true, anchor: null, focus: null } // anchor·focus: { row, prop }
let cselLast = null // 마지막으로 누른 칸: Shift+클릭 범위의 시작점 { db, lk, inPage, row, prop }
let cselPaintQueued = false
const cselOn = () => !!(CSEL.anchor && CSEL.focus)
const cselKeyOf = (root) => ({ db: root.dataset.db, lk: root.dataset.lk || '', inPage: ui.page.contains(root) })
const cselSame = (a, b) => !!(a && b && a.db === b.db && a.lk === b.lk && a.inPage === b.inPage)
const cselTyping = (t) => !!t && t !== sink && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))
const CELL_SEL = '.db-table .db-td[data-row][data-prop]'

/** 고른 범위가 있는 표 본문(같은 DB가 여러 곳에 보이면 고른 그 자리) */
function cselBody() {
  if (!cselOn()) return null
  for (const root of document.querySelectorAll(`.db[data-db="${CSS.escape(CSEL.db)}"]`)) {
    if (!cselSame(cselKeyOf(root), CSEL)) continue
    const body = root.querySelector(':scope > .db-body.db-table')
    if (body) return body
  }
  return null
}
/** 범위: 화면 순서의 행 줄(trs)과 열(props). 끝점이 화면에서 사라졌으면 null */
function cselRange(body = cselBody()) {
  if (!body || !cselOn()) return null
  const trs = Array.from(body.querySelectorAll('.db-tr[data-row]'))
  const props = Array.from(body.querySelectorAll(':scope > .db-thead > .db-th[data-prop]'), (th) => th.dataset.prop)
  const ri = (id) => trs.findIndex((tr) => tr.dataset.row === id)
  const a = ri(CSEL.anchor.row), b = ri(CSEL.focus.row), c = props.indexOf(CSEL.anchor.prop), d = props.indexOf(CSEL.focus.prop)
  if (a < 0 || b < 0 || c < 0 || d < 0) return null
  const r0 = Math.min(a, b), c0 = Math.min(c, d)
  return { body, trs: trs.slice(r0, Math.max(a, b) + 1), props: props.slice(c0, Math.max(c, d) + 1), allTrs: trs, allProps: props, r0, c0 }
}
const cselRowIds = (r) => [...new Set(r.trs.map((tr) => tr.dataset.row))]
const cselCell = (tr, propId) => tr && tr.querySelector(`:scope > .db-td[data-prop="${CSS.escape(propId)}"]`)
const cselKey = () => ({ db: CSEL.db, lk: CSEL.lk, inPage: CSEL.inPage })

function cselSet(key, anchor, focus, { sinkFocus = true } = {}) {
  if (DBSEL.ids.size) {
    // 끄는 중(sinkFocus=false)에는 작업 막대를 그대로 둔다: 막대가 사라지면 표가 위로 밀려 마우스 아래 칸이 바뀐다. 끝나면 queueSelBar.
    if (sinkFocus) clearRowSel()
    else { DBSEL.ids.clear(); DBSEL.anchor = null; for (const el of document.querySelectorAll('.db')) { const b = el.querySelector(':scope > .db-body'); if (b) paintRowSel(b, el.dataset.db) } }
  }
  if (BS.ids.length) clearBlockSel()
  tselClear() // 단순 표의 고른 칸
  Object.assign(CSEL, { db: key.db, lk: key.lk, inPage: key.inPage, anchor, focus })
  paintCellSel()
  if (sinkFocus && cselOn()) focusSink() // 키·복사·붙여넣기를 받는 곳(블록 선택과 같은 sink)
}
function cselClear() {
  if (!cselOn()) return false
  CSEL.anchor = CSEL.focus = null
  paintCellSel()
  return true
}
function paintCellSel() {
  for (const el of document.querySelectorAll('.db-td.csel')) el.classList.remove('csel', 'ca')
  for (const el of document.querySelectorAll('.db-table.has-csel')) el.classList.remove('has-csel')
  if (!cselOn()) return
  const r = S.mode === 'edit' && cselRange()
  if (!r) { CSEL.anchor = CSEL.focus = null; return } // 보기를 바꿨거나 행이 걸러졌다
  r.body.classList.add('has-csel')
  for (const tr of r.trs) for (const pid of r.props) cselCell(tr, pid)?.classList.add('csel')
  // 노션처럼 범위 둘레가 아니라 처음 고른 칸에만 테두리(Enter · Ctrl+D가 이 칸을 쓴다)
  cselCell(r.trs.find((tr) => tr.dataset.row === CSEL.anchor.row), CSEL.anchor.prop)?.classList.add('ca')
}
/** 보기를 다시 그린 뒤(본문이 문서에 붙은 다음) 고른 칸을 다시 칠한다 */
function queueCellPaint() {
  if (cselPaintQueued || !cselOn()) return
  cselPaintQueued = true
  queueMicrotask(() => { cselPaintQueued = false; paintCellSel() })
}
/** 이 마우스 누름이 끝난 뒤 따라오는 click 하나를 삼킨다(칸 편집기가 열리지 않게) */
function cselSwallowClick() {
  const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault() }
  window.addEventListener('click', swallow, true)
  window.addEventListener('mouseup', () => setTimeout(() => window.removeEventListener('click', swallow, true), 0), { capture: true, once: true })
}

// ---- 마우스 ----
function bindCellSel() {
  // 캡처 단계: 칸 편집기(editCell)가 다른 칸 누름을 가로채기 전에 본다
  document.addEventListener('mousedown', cselMouseDown, true)
  document.addEventListener('copy', (e) => cselClip(e, false))
  document.addEventListener('cut', (e) => cselClip(e, true))
  document.addEventListener('paste', cselPasteEvent)
}
function cselMouseDown(e) {
  if (e.button !== 0 || !e.target.closest) return
  const t = e.target
  if (t.closest('.dbpop, .menu, .modal-back')) return // 칸 편집 팝오버·메뉴 안
  const td = S.mode === 'edit' ? t.closest(CELL_SEL) : null
  // 칸의 복사 단추(.db-copy — 칸에 올리면 뜬다)는 칸으로 친다: 거기서 눌러 다른 칸으로 끌어도 범위가 잡히고, 제자리에서 떼면 복사(클릭)
  if (!td || t.closest('a, button:not(.db-copy), input, textarea, select')) { cselClear(); return }
  const root = td.closest('.db'), key = cselKeyOf(root), at = { row: td.dataset.row, prop: td.dataset.prop }
  if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    const from = cselOn() && cselSame(CSEL, key) ? CSEL.anchor : cselSame(cselLast, key) ? { row: cselLast.row, prop: cselLast.prop } : at
    cselLast = { ...key, ...from }
    cselSwallowClick()
    cselSet(key, from, at)
    return
  }
  cselClear() // 노션처럼 고른 칸 안을 눌러도 범위를 푼다: 떼면 누른 칸 하나만 편집(bindValueCell)
  cselLast = { ...key, ...at }
  cselWatchDrag(e, key, at)
}
/** 칸에서 누른 채 다른 칸에 닿으면 범위 선택이 된다. 그 전에 떼면 보통 클릭(칸 편집). */
function cselWatchDrag(e, key, at) {
  const sc = e.target.closest('.scroller')
  let active = false, lx = e.clientX, ly = e.clientY
  const update = () => {
    const el = document.elementFromPoint(lx, ly), over = el && el.closest && el.closest(CELL_SEL)
    const root = over && over.closest('.db')
    if (!root || !cselSame(cselKeyOf(root), key)) return
    const to = { row: over.dataset.row, prop: over.dataset.prop }
    if (!active) {
      if (to.row === at.row && to.prop === at.prop) return
      active = true
      document.body.classList.add('cell-dragging')
      closePop(); closeMenu(); hideFmt()
      const a = document.activeElement
      if (a && a.classList && a.classList.contains('db-cell-input')) a.blur() // 누를 때 열린 칸 편집을 닫는다
    }
    const s = getSelection()
    if (s.rangeCount) s.removeAllRanges()
    if (!cselOn() || CSEL.focus.row !== to.row || CSEL.focus.prop !== to.prop || CSEL.anchor.row !== at.row || CSEL.anchor.prop !== at.prop) cselSet(key, at, to, { sinkFocus: false })
  }
  const move = (ev) => {
    if (!(ev.buttons & 1)) return up()
    lx = ev.clientX; ly = ev.clientY
    update()
    if (active) autoScrollAt(ly, update, sc)
  }
  const up = () => {
    window.removeEventListener('mousemove', move, true)
    window.removeEventListener('mouseup', up, true)
    stopAutoScroll()
    if (!active) return
    document.body.classList.remove('cell-dragging')
    queueSelBar() // 끄는 동안 미뤄 둔 행 선택 막대 정리
    const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault() }
    window.addEventListener('click', swallow, true)
    setTimeout(() => window.removeEventListener('click', swallow, true), 0)
    if (cselOn()) focusSink()
  }
  window.addEventListener('mousemove', move, true)
  window.addEventListener('mouseup', up, true)
}

// ---- 값 바꾸기 ----
/** Ctrl+D(노션처럼): 고른 범위의 다른 칸을 처음 고른 칸(anchor) 줄의 값으로 채운다. 열마다 따로, 실행 취소 한 번. */
function cselFillFromAnchor(r) {
  const dbId = CSEL.db, dbp = dbPageOf(dbId), src = pageById(CSEL.anchor.row)
  const ids = cselRowIds(r).filter((id) => id !== CSEL.anchor.row)
  const props = dbp ? r.props.map((id) => propById(dbp, id)).filter((p) => p && editableProp(p) && p.type !== 'button') : []
  if (!src || !ids.length || !props.length) return
  dbCommit(() => {
    const d = dbPageOf(dbId)
    for (const p0 of props) {
      const p = propById(d, p0.id)
      if (!p) continue
      const v = propVal(src, p) ?? null
      for (const id of ids) { const row = pageById(id); if (row) setPropVal(row, p, v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v) }
    }
  })
}
const emptyValOf = (p) => (p.type === 'title' ? '' : ['multi_select', 'person', 'relation', 'files'].includes(p.type) ? [] : null)
function cselClearValues(r) {
  const dbId = CSEL.db, dbp = dbPageOf(dbId)
  if (!dbp) return
  const ids = cselRowIds(r), props = r.props.map((id) => propById(dbp, id)).filter((p) => p && editableProp(p) && p.type !== 'button')
  if (!props.length || !ids.some((id) => { const row = pageById(id); return row && props.some((p) => !isEmptyVal(row, p)) })) return
  dbCommit(() => {
    const d = dbPageOf(dbId)
    for (const id of ids) {
      const row = pageById(id)
      if (row) for (const p0 of props) { const p = propById(d, p0.id); if (p && !isEmptyVal(row, p)) setPropVal(row, p, emptyValOf(p)) }
    }
  })
}

// ---- 키 ----
/** dbKeydown 맨 앞에서: 고른 칸이 있을 때의 키. 처리했으면 true. */
function cselKeydown(e) {
  if (!cselOn() || S.mode !== 'edit' || e.isComposing || e.keyCode === 229 || cselTyping(e.target)) return false
  const r = cselRange()
  if (!r) { cselClear(); return false }
  const k = e.key, key = cselKey()
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const low = k.length === 1 ? k.toLowerCase() : k
    if (low === 'c' || low === 'x' || low === 'v') { if (document.activeElement !== sink) focusSink(); return true } // 기본 동작 → copy·cut·paste 이벤트
    if (low === 'd') { e.preventDefault(); cselFillFromAnchor(r); return true }
    if (low === 'a') { // 표의 모든 칸
      e.preventDefault()
      const last = r.allTrs[r.allTrs.length - 1]
      cselSet(key, { row: r.allTrs[0].dataset.row, prop: r.allProps[0] }, { row: last.dataset.row, prop: r.allProps[r.allProps.length - 1] })
      return true
    }
    return false
  }
  if (e.altKey) return false
  switch (k) {
    case 'Escape': e.preventDefault(); cselClear(); return true
    case 'Delete': case 'Backspace': e.preventDefault(); cselClearValues(r); return true
    case 'Enter': { // 노션처럼 여러 칸을 골랐어도 처음 고른 칸 하나만 편집한다
      e.preventDefault()
      const tr = r.trs.find((x) => x.dataset.row === CSEL.anchor.row), cell = cselCell(tr, CSEL.anchor.prop)
      if (!cell) return true
      const dbId = CSEL.db
      cselClear()
      editCell(dbId, cell.dataset.row, cell.dataset.prop, cell)
      return true
    }
    case 'ArrowUp': case 'ArrowDown': case 'ArrowLeft': case 'ArrowRight': case 'Tab': {
      e.preventDefault()
      const back = k === 'ArrowLeft' || (k === 'Tab' && e.shiftKey)
      const dr = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0, dc = back ? -1 : k === 'ArrowRight' || k === 'Tab' ? 1 : 0
      const fi = r.allTrs.findIndex((x) => x.dataset.row === CSEL.focus.row), fc = r.allProps.indexOf(CSEL.focus.prop)
      const ni = Math.max(0, Math.min(r.allTrs.length - 1, fi + dr)), nc = Math.max(0, Math.min(r.allProps.length - 1, fc + dc))
      const to = { row: r.allTrs[ni].dataset.row, prop: r.allProps[nc] }
      cselSet(key, e.shiftKey && k !== 'Tab' ? CSEL.anchor : to, to)
      cselCell(r.allTrs[ni], to.prop)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      return true
    }
  }
  return false
}

// ---- 복사 · 잘라내기 · 붙여넣기: 탭으로 나눈 글(스프레드시트와 주고받는다) ----
const cellClipText = (row, p) => (row && p ? valText(row, p).replace(/[\t\r\n]+/g, ' ') : '')
function cselClip(e, cut) {
  if (!cselOn() || BS.ids.length || cselTyping(e.target) || !e.clipboardData) return
  const r = cselRange()
  if (!r) return
  e.preventDefault()
  const dbp = dbPageOf(CSEL.db), props = r.props.map((id) => dbp && propById(dbp, id))
  const grid = r.trs.map((tr) => { const row = pageById(tr.dataset.row); return props.map((p) => cellClipText(row, p)) })
  e.clipboardData.setData('text/plain', grid.map((cells) => cells.join('\t')).join('\n'))
  e.clipboardData.setData('text/html', '<table>' + grid.map((cells) => '<tr>' + cells.map((c) => '<td>' + escapeHtml(c) + '</td>').join('') + '</tr>').join('') + '</table>')
  if (cut && S.mode === 'edit') cselClearValues(r)
}
function cselPasteEvent(e) {
  if (!cselOn() || S.mode !== 'edit' || BS.ids.length || cselTyping(e.target) || !e.clipboardData) return
  const r = cselRange()
  if (!r) return
  e.preventDefault()
  const text = e.clipboardData.getData('text/plain')
  if (text) cselPaste(text, r)
}
/** 붙여넣기: 값 하나면 고른 칸 전부에, 여러 칸이면 고른 범위의 왼쪽 위부터 채운다(보이는 열, 표의 행까지만).
 *  불러오기 제한으로 아래 행이 가려져 있으면 붙일 줄 수만큼 먼저 불러온다(가려진 행을 건너뛰고 다음 그룹에 붙지 않게). */
function cselPaste(text, r) {
  const dbId = CSEL.db, key = cselKey()
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((l) => l.split('\t'))
  const one = lines.length === 1 && lines[0].length === 1
  if (!one) r = cselLoadFor(r, lines.length) || r
  const nr = one ? r.trs.length : Math.min(lines.length, r.allTrs.length - r.r0)
  const nc = one ? r.props.length : Math.min(Math.max(...lines.map((l) => l.length)), r.allProps.length - r.c0)
  const rows = r.allTrs.slice(r.r0, r.r0 + nr).map((tr) => tr.dataset.row), props = r.allProps.slice(r.c0, r.c0 + nc)
  if (!rows.length || !props.length) return
  dbCommit(() => {
    const d = dbPageOf(dbId)
    if (!d) return
    rows.forEach((id, i) => {
      const row = pageById(id)
      if (row) props.forEach((pid, j) => {
        const p = propById(d, pid), raw = one ? lines[0][0] : lines[i]?.[j]
        if (p && editableProp(p) && p.type !== 'button' && raw != null) setPropVal(row, p, p.type === 'title' ? raw.trim() : fromText(p, raw))
      })
    })
  })
  cselSet(key, { row: rows[0], prop: props[0] }, { row: rows[rows.length - 1], prop: props[props.length - 1] })
}
/** count줄을 붙일 자리 사이에 "더 불러오기"(db-render.js loadMoreRow)가 있으면 — 그룹 끝에서 가려진 행을 건너뛰거나 표 끝에서 잘리지 않게 —
 *  그 단추들을 count개만큼 넓혀 다시 그린다. 돌려줌: 새 본문의 범위(넓힐 것이 없으면 null) */
function cselLoadFor(r, count) {
  const F = Node.DOCUMENT_POSITION_FOLLOWING, start = r.allTrs[r.r0], over = r.r0 + count > r.allTrs.length
  const end = r.allTrs[Math.min(r.r0 + count, r.allTrs.length) - 1]
  const hit = Array.from(r.body.querySelectorAll('.db-load-more'))
    .filter((b) => b._load && start.compareDocumentPosition(b) & F && (over || !(end.compareDocumentPosition(b) & F)))
  if (!hit.length) return null
  for (const b of hit) DB_LOAD.set(b._load.key, b._load.n + count)
  refreshDb(CSEL.db, true)
  return cselRange()
}
