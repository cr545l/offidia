// ---- 단순 표 ---------------------------------------------------------------------
// 모델: { type:'table', rows:[[칸 html, …], …], hrow?:true(머리글 행), hcol?:true(머리글 열), bg?:[[색 이름|'', …], …],
//        colW?:[열 너비 px|null, …](칸 경계를 끌어 정한 너비. null은 저절로) }
// bg는 rows와 같은 모양이고 색 이름은 블록 색과 같다('red'는 글자 색, 'red_bg'는 배경 색). 칸의 편집 키는 "블록id:c:행:열".
const TBL_MAX_COLS = 60, TBL_MAX_ROWS = 1000, TBL_MIN_W = 60, TBL_MAX_W = 1200
const tblKey = (id, r, c) => `${id}:c:${r}:${c}`
function tblBg(b) { return b.bg || (b.bg = b.rows.map((r) => r.map(() => ''))) }
function tblInsertRow(b, at, copy = -1) {
  if (b.rows.length >= TBL_MAX_ROWS) return
  const n = b.rows[0].length
  b.rows.splice(at, 0, copy >= 0 ? b.rows[copy].slice() : Array(n).fill(''))
  if (b.bg) b.bg.splice(at, 0, copy >= 0 ? b.bg[copy].slice() : Array(n).fill(''))
}
function tblInsertCol(b, at, copy = -1) {
  if (b.rows[0].length >= TBL_MAX_COLS) return
  for (const r of b.rows) r.splice(at, 0, copy >= 0 ? r[copy] : '')
  if (b.bg) for (const r of b.bg) r.splice(at, 0, copy >= 0 ? r[copy] : '')
  if (b.colW) b.colW.splice(at, 0, copy >= 0 ? b.colW[copy] : null)
}
function tblDeleteRow(b, r) { if (b.rows.length < 2) return; b.rows.splice(r, 1); if (b.bg) b.bg.splice(r, 1) }
function tblDeleteCol(b, c) { if (b.rows[0].length < 2) return; for (const r of [...b.rows, ...(b.bg || []), ...(b.colW ? [b.colW] : [])]) r.splice(c, 1) }
function tblMoveRow(b, from, to) { for (const a of [b.rows, ...(b.bg ? [b.bg] : [])]) a.splice(to, 0, a.splice(from, 1)[0]) }
function tblMoveCol(b, from, to) { for (const r of [...b.rows, ...(b.bg || []), ...(b.colW ? [b.colW] : [])]) r.splice(to, 0, r.splice(from, 1)[0]) }
/** 표를 고친다(실행 취소 한 번). focus: 고친 뒤 캐럿을 둘 [행, 열]. */
function tblEdit(id, fn, focus = null) {
  const b = blockById(id)
  if (!b || b.type !== 'table') return
  commit(() => {
    fn(b)
    if (b.bg && !b.bg.some((r) => r.some(Boolean))) delete b.bg
    if (b.colW && !b.colW.some(Boolean)) delete b.colW
  }, { focus: focus ? [tblKey(id, focus[0], focus[1]), 'end'] : null })
}
function openTblMenu(id, kind, r, c, rect) {
  const b = blockById(id)
  if (!b) return
  const nR = b.rows.length, nC = b.rows[0].length
  const paint = (cells) => () => openMenu(rect, colorItems((col) => tblEdit(id, (t) => { const bg = tblBg(t); for (const [y, x] of cells(t)) bg[y][x] = col || '' })), { keyboard: true })
  const rowItems = [
    { label: tt('위에 행 삽입'), icon: '↑', action: () => tblEdit(id, (t) => tblInsertRow(t, r), [r, c]) },
    { label: tt('아래에 행 삽입'), icon: '↓', action: () => tblEdit(id, (t) => tblInsertRow(t, r + 1), [r + 1, c]) },
    { label: tt('행 복제'), icon: '⧉', action: () => tblEdit(id, (t) => tblInsertRow(t, r + 1, r)) },
    r > 0 && { label: tt('행을 위로'), icon: '⇡', action: () => tblEdit(id, (t) => tblMoveRow(t, r, r - 1), [r - 1, c]) },
    r < nR - 1 && { label: tt('행을 아래로'), icon: '⇣', action: () => tblEdit(id, (t) => tblMoveRow(t, r, r + 1), [r + 1, c]) },
    { label: tt('행 색'), icon: '🎨', action: paint((t) => t.rows[r].map((_, x) => [r, x])) },
    { label: tt('행 내용 지우기'), icon: '⌫', action: () => tblEdit(id, (t) => { t.rows[r] = t.rows[r].map(() => '') }) },
    nR > 1 && { label: tt('행 삭제'), icon: '🗑', danger: true, action: () => tblEdit(id, (t) => tblDeleteRow(t, r)) },
  ]
  const colItems = [
    { label: tt('왼쪽에 열 삽입'), icon: '←', action: () => tblEdit(id, (t) => tblInsertCol(t, c), [r, c]) },
    { label: tt('오른쪽에 열 삽입'), icon: '→', action: () => tblEdit(id, (t) => tblInsertCol(t, c + 1), [r, c + 1]) },
    { label: tt('열 복제'), icon: '⧉', action: () => tblEdit(id, (t) => tblInsertCol(t, c + 1, c)) },
    c > 0 && { label: tt('열을 왼쪽으로'), icon: '⇠', action: () => tblEdit(id, (t) => tblMoveCol(t, c, c - 1), [r, c - 1]) },
    c < nC - 1 && { label: tt('열을 오른쪽으로'), icon: '⇢', action: () => tblEdit(id, (t) => tblMoveCol(t, c, c + 1), [r, c + 1]) },
    { label: tt('열 색'), icon: '🎨', action: paint((t) => t.rows.map((_, y) => [y, c])) },
    { label: tt('열 내용 지우기'), icon: '⌫', action: () => tblEdit(id, (t) => { for (const row of t.rows) row[c] = '' }) },
    nC > 1 && { label: tt('열 삭제'), icon: '🗑', danger: true, action: () => tblEdit(id, (t) => tblDeleteCol(t, c)) },
  ]
  const items = kind === 'row' ? [{ section: tt('{n}번째 행', { n: r + 1 }) }, ...rowItems]
    : kind === 'col' ? [{ section: tt('{n}번째 열', { n: c + 1 }) }, ...colItems]
      : [{ section: tt('칸') }, { label: tt('칸 색'), icon: '🎨', hint: tt('글자 색 · 배경 색'), action: paint(() => [[r, c]]) }, { section: tt('행') }, ...rowItems, { section: tt('열') }, ...colItems]
  openMenu(rect, [...items, { section: tt('표 옵션') }, ...tblOptionItems(id)].filter(Boolean), { keyboard: true })
}
function tblOptionItems(id) {
  const b = blockById(id)
  const flip = (k) => () => tblEdit(id, (t) => { if (t[k]) delete t[k]; else t[k] = true })
  return [
    { label: tt('머리글 행') + (b.hrow ? '  ✓' : ''), icon: '▔', hint: tt('첫 행을 머리글로'), action: flip('hrow') },
    { label: tt('머리글 열') + (b.hcol ? '  ✓' : ''), icon: '▏', hint: tt('첫 열을 머리글로'), action: flip('hcol') },
  ]
}
/** 편집 모드의 표 도구: 행·열 손잡이(누르면 메뉴, 끌면 순서 이동), 오른쪽 · 아래 · 모서리의 ＋ 막대(tblAddDown), 칸 오른쪽 클릭 메뉴. */
let tblDragging = false
function tblControls(b, wrap, table) {
  const id = b.id
  const rh = h('div', { class: 'tbl-h tbl-rh', title: tt('클릭: 행 메뉴\n끌기: 행 옮기기'), hidden: true }, svgIcon('grip-vertical'))
  const ch = h('div', { class: 'tbl-h tbl-ch', title: tt('클릭: 열 메뉴\n끌기: 열 옮기기'), hidden: true }, svgIcon('grip-horizontal'))
  let cur = [0, 0] // 손잡이가 가리키는 [행, 열]
  const place = (td) => {
    const w = wrap.getBoundingClientRect(), q = td.getBoundingClientRect(), t = table.getBoundingClientRect()
    cur = [+td.dataset.r, +td.dataset.c]
    Object.assign(rh.style, { left: Math.max(0, t.left - w.left) - 7 + 'px', top: q.top - w.top + q.height / 2 - 11 + 'px' })
    Object.assign(ch.style, { left: Math.max(0, Math.min(w.width - 28, q.left - w.left + q.width / 2 - 14)) + 'px', top: t.top - w.top - 7 + 'px' })
    rh.hidden = ch.hidden = false
  }
  const cellOf = (e) => { const td = e.target.closest ? e.target.closest('th,td') : null; return td && table.contains(td) ? td : null }
  wrap.addEventListener('mousemove', (e) => { const td = !tblDragging && cellOf(e); if (td) place(td) })
  wrap.addEventListener('mouseleave', () => { if (!tblDragging && !wrap.contains(document.activeElement)) rh.hidden = ch.hidden = true })
  table.addEventListener('focusin', (e) => { const td = cellOf(e); if (td) place(td) })
  table.addEventListener('contextmenu', (e) => {
    const td = cellOf(e)
    if (!td) return
    if (tselContextMenu(e, id, td)) return // 고른 칸 여럿: 그 칸들의 메뉴
    e.preventDefault()
    openTblMenu(id, 'cell', +td.dataset.r, +td.dataset.c, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY })
  })
  rh.addEventListener('pointerdown', (e) => tblHandleDown(e, id, 'row', cur, table, rh))
  ch.addEventListener('pointerdown', (e) => tblHandleDown(e, id, 'col', cur, table, ch))
  // 열 너비(노션처럼): 칸의 오른쪽 경계에 마우스를 대면 세로 선이 뜨고, 끌면 그 열의 너비가 바뀐다
  const rz = h('div', { class: 'tbl-rz', title: tt('끌어서 너비 조절\n더블클릭해서 내용에 맞추기'), hidden: true })
  let rzCol = -1
  const rzAt = (x) => {
    const cell = table.rows[0] && table.rows[0].cells[x]
    if (!cell) { rz.hidden = true; rzCol = -1; return }
    const w = wrap.getBoundingClientRect(), q = cell.getBoundingClientRect(), t = table.getBoundingClientRect()
    rzCol = x
    Object.assign(rz.style, { left: (isRtlEl(table) ? q.left : q.right) - w.left - 4 + 'px', top: t.top - w.top + 'px', height: t.height + 'px' })
    rz.hidden = false
  }
  table.addEventListener('mousemove', (e) => {
    if (tblDragging) return
    const cells = table.rows[0] ? Array.from(table.rows[0].cells) : []
    const rtl = isRtlEl(table) // 오른쪽에서 왼쪽 화면: 열의 끝 쪽 경계는 왼쪽
    const x = cells.findIndex((c) => { const q = c.getBoundingClientRect(); return Math.abs(e.clientX - (rtl ? q.left : q.right)) <= 4 })
    if (x >= 0) rzAt(x); else if (!rz.matches(':hover')) rz.hidden = true
  })
  wrap.addEventListener('mouseleave', () => { if (!tblDragging) rz.hidden = true })
  rz.addEventListener('pointerdown', (e) => tblResizeDown(e, id, rzCol, table, () => rzAt(rzCol)))
  rz.addEventListener('dblclick', (e) => { e.preventDefault(); tblFitCol(id, rzCol, table) })
  wrap.append(rh, ch, rz, tblAddBar(id, table, 'col'), tblAddBar(id, table, 'row'), tblAddBar(id, table, 'both'))
}
/** 열 경계 끌기: 끄는 동안은 그 열의 칸들만 넓히고 좁히고, 놓으면 colW에 적는다(실행 취소 한 번). Esc는 취소. */
function tblResizeDown(e, id, x, table, follow) {
  if (e.button !== 0 || x < 0) return
  e.preventDefault()
  hideTip()
  const cells = Array.from(table.rows, (r) => r.cells[x]).filter(Boolean)
  if (!cells.length) return
  const orig = cells.map((c) => c.getAttribute('style'))
  const w0 = Math.round(cells[0].getBoundingClientRect().width), x0 = e.clientX, rtl = isRtlEl(table)
  let w = w0
  tblDragging = true
  document.body.classList.add('tbl-resizing', 'tbl-resizing-col')
  const move = (ev) => {
    w = Math.round(Math.max(TBL_MIN_W, Math.min(TBL_MAX_W, w0 + (rtl ? x0 - ev.clientX : ev.clientX - x0))))
    for (const c of cells) Object.assign(c.style, { width: w + 'px', minWidth: w + 'px', maxWidth: w + 'px' })
    follow()
  }
  const done = (ok) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('keydown', esc, true)
    tblDragging = false
    document.body.classList.remove('tbl-resizing', 'tbl-resizing-col')
    if (ok && Math.abs(w - w0) >= 2) { tblEdit(id, (t) => { const cw = t.colW || (t.colW = t.rows[0].map(() => null)); cw[x] = w }); return }
    cells.forEach((c, i) => { if (orig[i] == null) c.removeAttribute('style'); else c.setAttribute('style', orig[i]) })
    follow()
  }
  const up = () => done(true)
  const cancel = () => done(false)
  const esc = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); done(false) } }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
  window.addEventListener('keydown', esc, true)
}
/** 열 경계 더블클릭: 그 열을 가장 긴 줄에 맞춘다(엑셀처럼, 끌기와 같은 60~1200px). 빈 열은 저절로(colW null)로 되돌린다.
 *  칸의 글 상자(.txt)를 잠시 max-content로 풀어 줄바꿈 없는 너비를 잰다. */
function tblFitCol(id, x, table) {
  if (x < 0) return
  const boxes = Array.from(table.rows, (r) => r.cells[x] && r.cells[x].querySelector('.txt')).filter(Boolean)
  if (!boxes.length) return
  const cell = boxes[0].parentElement, from = cell.getBoundingClientRect().width
  const frame = from - boxes[0].getBoundingClientRect().width // 칸 테두리 몫
  const orig = boxes.map((t) => t.style.width)
  for (const t of boxes) t.style.width = 'max-content'
  const need = boxes.reduce((m, t) => Math.max(m, t.getBoundingClientRect().width), 0)
  boxes.forEach((t, i) => { t.style.width = orig[i] })
  const b = blockById(id)
  if (!b || !b.rows[0] || !(x < b.rows[0].length)) return
  const w = b.rows.every((r) => tblEmpty(r[x])) ? null : Math.round(Math.max(TBL_MIN_W, Math.min(TBL_MAX_W, Math.ceil(need + frame))))
  if (((b.colW && b.colW[x]) || null) === w) return
  moStill(() => tblEdit(id, (t) => { const cw = t.colW || (t.colW = t.rows[0].map(() => null)); cw[x] = w }))
  // 다시 그린 표에서 그 열의 칸들이 이전 너비에서 새 너비로(저절로 돌아간 열은 그려진 너비로) 늘거나 준다.
  // 줄이 펴지며 표가 낮아지는 만큼 아래 블록은 매 프레임 따라 올라온다(moStill로 자리 옮김을 겹치지 않는다)
  for (const t of document.querySelectorAll(`.blk[data-id="${CSS.escape(id)}"] .tbl`)) {
    const cells = Array.from(t.rows, (r) => r.cells[x]).filter(Boolean)
    if (cells.length) moColWidth(cells, from, cells[0].getBoundingClientRect().width, { props: ['width', 'minWidth', 'maxWidth'] })
  }
}
// ---- ＋ 막대(노션처럼): 누르면 하나 더하고, 끌면 끈 만큼 열 · 행을 더하거나 끝의 빈 열 · 행을 지운다 ------------------
// 끄는 동안은 화면의 표만 늘리고 줄여 보여 주고(빈 칸을 붙이고, 지울 것은 숨긴다), 놓을 때 모델을 한 번에 고친다(실행 취소 한 번).
// 지우는 것은 맨 끝에서부터 내용이 없는 열 · 행만 — 내용이 있는 곳에서 멈춘다. 첫 열 · 첫 행은 남긴다.
const TBL_ADD = {
  col: { label: tt('열 추가'), tip: tt('새로운 열을 추가하려면 <b>클릭</b>하세요<br>열을 추가하거나 제거하려면 <b>드래그</b>하세요.') },
  row: { label: tt('행 추가'), tip: tt('새로운 행을 추가하려면 <b>클릭</b>하세요<br>행을 추가하거나 제거하려면 <b>드래그</b>하세요.') },
  both: { label: tt('행과 열 추가'), tip: tt('행과 열을 하나씩 추가하려면 <b>클릭</b>하세요<br>행과 열을 추가하거나 제거하려면 <b>드래그</b>하세요.') },
}
function tblAddBar(id, table, kind) {
  const bar = h('div', { class: 'tbl-add tbl-add-' + kind, role: 'button', 'aria-label': TBL_ADD[kind].label }, svgIcon('plus'))
  hoverTip(bar, TBL_ADD[kind].tip)
  bar.addEventListener('pointerdown', (e) => tblAddDown(e, id, kind, table, bar))
  return bar
}
const tblEmpty = (html) => !html || !htmlToText(html).trim()
function tblAddDown(e, id, kind, table, bar) {
  const b = blockById(id)
  if (e.button !== 0 || !b) return
  e.preventDefault()
  hideTip()
  const nR = b.rows.length, nC = b.rows[0].length
  let minC = nC, minR = nR
  while (minC > 1 && b.rows.every((r) => tblEmpty(r[minC - 1]))) minC--
  while (minR > 1 && b.rows[minR - 1].every(tblEmpty)) minR--
  const rows = () => Array.from(table.tBodies[0].rows)
  const last = rows()[nR - 1], stepY = Math.max(24, last ? last.getBoundingClientRect().height : 37)
  const lastCell = rows()[0] && rows()[0].cells[nC - 1], stepX = Math.max(60, lastCell ? lastCell.getBoundingClientRect().width : 120)
  const x0 = e.clientX, y0 = e.clientY
  let started = false, tc = nC, tr = nR
  // 미리 보는 칸도 진짜 칸과 같은 꼴(글 상자 · 머리글 · 열 너비)로 — 빈 td는 높이가 없어 새 행이 보이지 않는다
  const newCell = (y, x) => {
    const w = b.colW && b.colW[x]
    return h((b.hrow && y === 0) || (b.hcol && x === 0) ? 'th' : 'td', { class: 'tbl-new', style: w ? `width:${w}px;min-width:${w}px;max-width:${w}px` : null }, h('div', { class: 'txt' }))
  }
  const preview = () => {
    for (const x of table.querySelectorAll('.tbl-new')) x.remove()
    rows().forEach((row, y) => {
      row.hidden = y >= tr
      Array.from(row.cells).forEach((cell, x) => { cell.hidden = x >= tc })
      for (let x = nC; x < tc; x++) row.append(newCell(y, x))
    })
    for (let y = nR; y < tr; y++) table.tBodies[0].append(h('tr', { class: 'tbl-new' }, Array.from({ length: tc }, (_, x) => newCell(y, x))))
    const sc = table.closest('.tbl-scroll')
    if (sc && tc > nC) sc.scrollLeft = isRtlEl(sc) ? -sc.scrollWidth : sc.scrollWidth // 늘어난 열이 보이게(오른쪽에서 왼쪽이면 끝이 왼쪽)
  }
  const sx = isRtlEl(table) ? -1 : 1 // 오른쪽에서 왼쪽 화면: 왼쪽으로 끌어야 열이 늘어난다
  const move = (ev) => {
    const dx = sx * (ev.clientX - x0), dy = ev.clientY - y0
    if (!started) {
      if (Math.hypot(dx, dy) < 4) return
      started = tblDragging = true
      bar.classList.add('drag')
      document.body.classList.add('tbl-resizing', 'tbl-resizing-' + kind)
    }
    const c = kind === 'row' ? nC : Math.max(minC, Math.min(TBL_MAX_COLS, nC + Math.round(dx / stepX)))
    const r = kind === 'col' ? nR : Math.max(minR, Math.min(TBL_MAX_ROWS, nR + Math.round(dy / stepY)))
    if (c !== tc || r !== tr) { tc = c; tr = r; preview() }
  }
  const done = (ok) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('keydown', esc, true)
    if (!started) { // 누르기: 하나 더한다
      if (!ok) return
      if (kind === 'col') tblEdit(id, (t) => tblInsertCol(t, nC), [0, nC])
      else if (kind === 'row') tblEdit(id, (t) => tblInsertRow(t, nR), [nR, 0])
      else tblEdit(id, (t) => { tblInsertCol(t, nC); tblInsertRow(t, nR) }, [nR, 0])
      return
    }
    tblDragging = false
    bar.classList.remove('drag')
    document.body.classList.remove('tbl-resizing', 'tbl-resizing-' + kind)
    tc = ok ? tc : nC; tr = ok ? tr : nR
    if (tc === nC && tr === nR) { tr = nR; tc = nC; preview(); return }
    tblEdit(id, (t) => {
      while (t.rows[0].length < tc) tblInsertCol(t, t.rows[0].length)
      while (t.rows[0].length > tc) tblDeleteCol(t, t.rows[0].length - 1)
      while (t.rows.length < tr) tblInsertRow(t, t.rows.length)
      while (t.rows.length > tr) tblDeleteRow(t, t.rows.length - 1)
    })
  }
  const up = () => done(true)
  const cancel = () => done(false)
  const esc = (ev) => { if (ev.key === 'Escape' && started) { ev.preventDefault(); ev.stopPropagation(); done(false) } }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
  window.addEventListener('keydown', esc, true)
}
function tblHandleDown(e, id, kind, [r, c], table, handle) {
  if (e.button !== 0) return
  e.preventDefault()
  const index = kind === 'row' ? r : c, x0 = e.clientX, y0 = e.clientY
  let started = false, to = index, line = null
  const move = (ev) => {
    if (!started) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return
      started = tblDragging = true
      closeMenu()
      line = h('div', { class: 'drop-line' })
      document.body.append(line)
      document.body.classList.add('block-dragging')
    }
    const rects = (kind === 'row' ? Array.from(table.rows) : Array.from(table.rows[0].cells)).map((x) => x.getBoundingClientRect())
    const t = table.getBoundingClientRect(), pos = kind === 'row' ? ev.clientY : ev.clientX
    let g = rects.length
    const rtl = kind !== 'row' && isRtlEl(table) // 오른쪽에서 왼쪽 화면: 열은 오른쪽부터 놓인다
    for (let k = 0; k < rects.length; k++) { const q = rects[k]; if (kind === 'row' ? pos < q.top + q.height / 2 : rtl ? pos > q.left + q.width / 2 : pos < q.left + q.width / 2) { g = k; break } }
    to = g > index ? g - 1 : g
    const edge = g < rects.length ? (kind === 'row' ? rects[g].top : rtl ? rects[g].right : rects[g].left) : (kind === 'row' ? rects[g - 1].bottom : rtl ? rects[g - 1].left : rects[g - 1].right)
    Object.assign(line.style, kind === 'row' ? { left: t.left + 'px', top: edge - 2 + 'px', width: t.width + 'px', height: '4px' }
      : { left: edge - 2 + 'px', top: t.top + 'px', width: '4px', height: t.height + 'px' })
  }
  const done = (ok) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    if (!started) { if (ok) openTblMenu(id, kind, r, c, handle.getBoundingClientRect()); return }
    tblDragging = false
    line.remove()
    document.body.classList.remove('block-dragging')
    if (ok && to !== index) tblEdit(id, (t) => (kind === 'row' ? tblMoveRow : tblMoveCol)(t, index, to))
  }
  const up = () => done(true)
  const cancel = () => done(false)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
}
/** 칸 안의 키: Tab/Shift+Tab과 방향키로 칸 이동, Enter는 아래 칸(마지막 행이면 새 행), Shift+Enter는 칸 안 줄바꿈. */
function tblKeydown(e, el, b, key) {
  const parts = key.split(':'), r = +parts[2], c = +parts[3], nR = b.rows.length, nC = b.rows[0].length
  const cell = (y, x) => editableEl(tblKey(b.id, y, x))
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const k = e.key.toLowerCase()
    if (e.shiftKey && k === 'e') { e.preventDefault(); inlineMathCommand() }
    else if (k === 'e') { e.preventDefault(); toggleInline('code') }
    else if (k === 'k' && !getSelection().isCollapsed) { e.preventDefault(); e.stopPropagation(); startLink() }
    else if (e.shiftKey && (k === 's' || k === 'x')) { e.preventDefault(); document.execCommand('strikeThrough') }
    else if (e.shiftKey && k === 'h') { e.preventDefault(); toggleInline('mark') }
    else if (k === 'd') e.preventDefault()
    return
  }
  /** 표 바깥의 이웃 편집 영역 */
  const outside = (dir) => { const list = editables(); return dir < 0 ? list[list.indexOf(cell(0, 0)) - 1] : list[list.indexOf(cell(nR - 1, nC - 1)) + 1] }
  switch (e.key) {
    case 'Tab': {
      e.preventDefault()
      let y = r, x = c + (e.shiftKey ? -1 : 1)
      if (x >= nC) { x = 0; y++ } else if (x < 0) { x = nC - 1; y-- }
      if (y < 0) return
      if (y >= nR) { commit(() => tblInsertRow(b, nR), { focus: [tblKey(b.id, nR, 0), 0] }); return } // 마지막 칸에서 Tab: 새 행
      const t = cell(y, x)
      if (t) setCaret(t, 'end')
      return
    }
    case 'Enter': {
      if (e.shiftKey) return // 칸 안 줄바꿈
      e.preventDefault()
      if (r + 1 >= nR) { commit(() => tblInsertRow(b, nR), { focus: [tblKey(b.id, nR, c), 0] }); return }
      const t = cell(r + 1, c)
      if (t) setCaret(t, 'end')
      return
    }
    case 'ArrowUp': case 'ArrowDown': {
      if (e.shiftKey && !e.altKey && tselArrowFromCell(e, el, b, r, c)) return // 글의 처음·끝에서 Shift: 칸 범위 선택
      if (e.shiftKey || e.altKey) return
      const up = e.key === 'ArrowUp'
      if (!onEdgeLine(el, up ? -1 : 1)) return
      const t = up ? (r > 0 ? cell(r - 1, c) : outside(-1)) : (r < nR - 1 ? cell(r + 1, c) : outside(1))
      if (!t) return
      e.preventDefault()
      const cr = caretRect()
      focusAtX(t, cr ? cr.left : null, up)
      return
    }
    case 'ArrowLeft': case 'ArrowRight':
      if (e.shiftKey && !e.altKey && tselArrowFromCell(e, el, b, r, c)) return
      return arrowLR(e, el)
    case 'Escape': e.preventDefault(); selectBlocks([b.id]); return
  }
}
defineBlock('table', {
  fields: ['rows', 'hrow', 'hcol', 'bg', 'colW'],
  init(b) { b.rows = [['', ''], ['', ''], ['', '']] },
  normalize(b, out) {
    const src = (Array.isArray(b.rows) ? b.rows : []).filter(Array.isArray).slice(0, TBL_MAX_ROWS)
    const n = Math.max(1, Math.min(TBL_MAX_COLS, src.reduce((m, r) => Math.max(m, r.length), 0)))
    if (!src.length) src.push([])
    out.rows = src.map((r) => Array.from({ length: n }, (_, c) => sanitizeInline(r[c] == null || typeof r[c] === 'object' ? '' : String(r[c]))))
    const bg = Array.isArray(b.bg) ? out.rows.map((r, y) => r.map((_, x) => validColor(Array.isArray(b.bg[y]) ? b.bg[y][x] : '') || '')) : null
    if (bg && bg.some((r) => r.some(Boolean))) out.bg = bg; else delete out.bg
    if (b.hrow) out.hrow = true; else delete out.hrow
    if (b.hcol) out.hcol = true; else delete out.hcol
    const cw = Array.isArray(b.colW) ? out.rows[0].map((_, x) => { const v = Math.round(Number(b.colW[x])); return v >= TBL_MIN_W ? Math.min(TBL_MAX_W, v) : null }) : null
    if (cw && cw.some(Boolean)) out.colW = cw; else delete out.colW
  },
  render(b, el, { edit, text }) {
    const width = (x) => { const w = b.colW && b.colW[x]; return w ? `width:${w}px;min-width:${w}px;max-width:${w}px` : '' }
    const paint = (y, x) => { const col = b.bg && b.bg[y] && b.bg[y][x]; return [col ? (col.endsWith('_bg') ? `background:var(--b-${col.slice(0, -3)})` : `color:var(--t-${col})`) : '', width(x)].filter(Boolean).join(';') || null }
    const table = h('table', { class: 'tbl' }, h('tbody', null, b.rows.map((row, y) => h('tr', null, row.map((html, x) =>
      h((b.hrow && y === 0) || (b.hcol && x === 0) ? 'th' : 'td', { style: paint(y, x), dataset: { r: y, c: x } }, text(html, tblKey(b.id, y, x), '')))))))
    const wrap = h('div', { class: 'tbl-wrap', 'data-norubber': '' }, h('div', { class: 'tbl-scroll' }, table))
    if (edit) tblControls(b, wrap, table)
    el.append(h('div', { class: 'body' }, wrap))
  },
  sync(b, key, el) {
    const parts = key.split(':'), row = b.rows[+parts[2]]
    if (parts[1] !== 'c' || !row || !(+parts[3] < row.length)) return
    if (el.innerHTML === '<br>') el.innerHTML = ''
    row[+parts[3]] = sanitizeInline(el.innerHTML)
  },
  keydown: tblKeydown,
  plain: (b) => b.rows.map((r) => r.map(htmlToText).join(' ')).join(' '),
  md(b) { // GFM 파이프 표. 머리글 행이 없으면 빈 머리글 줄을 둔다(붙여 넣을 때 다시 걷어낸다).
    const cell = (html) => inlineMd(html).replace(/\|/g, '\\|').replace(/\s*\n/g, '<br>')
    const line = (r) => `| ${r.map(cell).join(' | ')} |`
    const n = b.rows[0].length
    return [b.hrow ? line(b.rows[0]) : `| ${Array(n).fill(' ').join(' | ')} |`, `| ${Array(n).fill('---').join(' | ')} |`, ...(b.hrow ? b.rows.slice(1) : b.rows).map(line)].join('\n')
  },
  html: (b) => `<table>${b.rows.map((row, y) => `<tr>${row.map((c, x) => { const t = (b.hrow && y === 0) || (b.hcol && x === 0) ? 'th' : 'td'; return `<${t}>${c}</${t}>` }).join('')}</tr>`).join('')}</table>`,
  menu: (b) => tblOptionItems(b.id),
  slash: [{ t: 'table', label: tt('표'), hint: tt('단순 표 (행·열을 자유롭게)'), icon: '▦', kw: 'table simple grid 표 테이블 단순 행 열', make: () => newBlock('table') }],
})
/** Markdown 붙여넣기의 여러 줄짜리 블록: 파이프 표, $$ 블록 수식. lines[i]에서 시작하면 { block, last(마지막 줄 번호) }. */
function mdSpecialAt(lines, i) {
  const line = lines[i].trim()
  const ind = Math.floor(lines[i].match(/^\s*/)[0].replace(/\t/g, '  ').length / 2)
  const done = (block, last) => { setIndent(block, ind); return { block, last } }
  if (line.startsWith('$$')) {
    const one = line.match(/^\$\$(.+)\$\$$/)
    if (one) return one[1].trim() ? done(newBlock('equation', { tex: one[1].trim() }), i) : null
    const body = [line.slice(2)]
    let j = i + 1
    while (j < lines.length && !lines[j].trim().endsWith('$$')) body.push(lines[j++])
    if (j >= lines.length) return null
    body.push(lines[j].trim().slice(0, -2))
    return done(newBlock('equation', { tex: body.join('\n').trim() }), j)
  }
  const sep = lines[i + 1]
  if (!line.includes('|') || sep == null || !/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(sep) || !(sep.includes('|') || line.startsWith('|'))) return null
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
  const toHtml = (c) => mdInline(c.replace(/<br\s*\/?>/gi, '\n')).replace(/\n/g, '<br>')
  const head = cells(line), rows = []
  let j = i + 2
  while (j < lines.length && lines[j].trim() && lines[j].includes('|')) rows.push(cells(lines[j++]))
  const hasHead = head.some(Boolean)
  const all = [...(hasHead ? [head] : []), ...rows]
  if (!all.length) return null
  const b = newBlock('table', { rows: all.map((r) => r.map(toHtml)) })
  if (hasHead) b.hrow = true
  return done(normalizeBlock(b, b.id), j - 1)
}

