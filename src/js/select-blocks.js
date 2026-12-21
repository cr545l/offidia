// ---- 블록 선택 ---------------------------------------------------------------
// BS.ids: 고른 블록(화면 순서). 블록을 고르면 그 자식(더 깊이 들여쓴 뒤따르는 블록)도 함께 고른 것으로 친다.
// 고르는 동안에는 보이지 않는 textarea(sink)가 포커스를 갖고, 키와 복사·잘라내기·붙여넣기를 거기서 받는다.
const BS = { ids: [], anchor: null, focus: null }
let sink = null
/** 선택이 덮는 모델 구간 [시작, 끝) 목록. 맞닿은 구간은 합친다. */
function selRanges() {
  const p = curPage()
  if (!p || !BS.ids.length) return []
  const out = []
  for (const i of BS.ids.map((id) => blockIndex(id, p)).filter((i) => i >= 0).sort((a, b) => a - b)) {
    const last = out[out.length - 1]
    if (last && i < last[1]) continue // 앞 블록의 자식
    const end = subtreeEnd(p.blocks, i)
    if (last && i === last[1]) last[1] = end; else out.push([i, end])
  }
  return out
}
/** 고른 블록 가운데 다른 고른 블록의 자식이 아닌 것: 전환·색·들여쓰기의 대상. */
function selHeads() {
  const p = curPage()
  if (!p) return []
  const out = []
  let end = -1
  for (const i of BS.ids.map((id) => blockIndex(id, p)).filter((i) => i >= 0).sort((a, b) => a - b)) {
    if (i < end) continue
    out.push(p.blocks[i].id)
    end = subtreeEnd(p.blocks, i)
  }
  return out
}
function selCovered() {
  const s = new Set(), blocks = curPage() ? curPage().blocks : []
  for (const [a, b] of selRanges()) for (let i = a; i < b; i++) s.add(blocks[i].id)
  return s
}
const selectedBlocks = () => { const blocks = curPage().blocks; return selRanges().flatMap(([a, b]) => blocks.slice(a, b)) }
function paintBlockSel() {
  if (!ui.blocks) return
  const on = selCovered()
  for (const row of blockRows()) row.classList.toggle('bsel', on.has(row.dataset.id))
  paintTblSel() // 블록을 다시 그린 뒤 단순 표의 고른 칸
  syncUiUpdate()
}
function focusSink() {
  if (!sink) {
    sink = h('textarea', { class: 'sel-sink', 'aria-hidden': 'true', tabindex: '-1', spellcheck: 'false' })
    document.body.append(sink)
    bindSink(sink)
  }
  sink.value = ' '
  sink.focus({ preventScroll: true })
  sink.select()
}
function bindSink(s) {
  s.addEventListener('copy', (e) => { if (!BS.ids.length) return; e.preventDefault(); writeClipboard(e.clipboardData, selectedBlocks()) })
  s.addEventListener('cut', (e) => {
    if (!BS.ids.length) return
    e.preventDefault()
    writeClipboard(e.clipboardData, selectedBlocks())
    if (S.mode === 'edit' && !pageLocked()) deleteSelection()
  })
  s.addEventListener('paste', (e) => { e.preventDefault(); if (S.mode === 'edit' && BS.ids.length && !pageLocked()) pasteIntoSelection(e.clipboardData) })
  s.addEventListener('beforeinput', (e) => { if (!/Composition/.test(e.inputType)) e.preventDefault() })
  s.addEventListener('compositionend', () => { s.value = ' '; s.select() })
  s.addEventListener('blur', () => setTimeout(() => {
    if (document.hasFocus() && document.activeElement !== s && document.activeElement !== blockCmd?.input) clearBlockSel()
  }, 0))
}
function selectBlocks(ids, { anchor, focus, keepFocus = false, scroll = true } = {}) {
  ids = ids.filter((id) => blockById(id))
  if (!ids.length) return clearBlockSel()
  endRun(); closeSlash(); hideFmt()
  tselClear()
  BS.ids = ids
  BS.anchor = anchor && blockById(anchor) ? anchor : ids[0]
  BS.focus = focus && blockById(focus) ? focus : ids[ids.length - 1]
  paintBlockSel()
  if (!keepFocus) focusSink()
  if (scroll) { const row = rowEl(BS.focus); if (row) row.scrollIntoView({ block: 'nearest' }) }
}
/** 화면에 보이는 a부터 b까지를 고른다. */
function selectRange(a, b, opts = {}) {
  const rows = blockRows(), i = rows.findIndex((r) => r.dataset.id === a), j = rows.findIndex((r) => r.dataset.id === b)
  if (i < 0 || j < 0) return
  selectBlocks(rows.slice(Math.min(i, j), Math.max(i, j) + 1).map((r) => r.dataset.id), { anchor: a, focus: b, ...opts })
}
function selectAllBlocks() { selectBlocks(blockRows().map((r) => r.dataset.id), { scroll: false }) }
function clearBlockSel() {
  if (!BS.ids.length) return
  BS.ids = []
  BS.anchor = BS.focus = null
  paintBlockSel()
  if (sink && document.activeElement === sink) sink.blur()
}
function blockSelKeydown(e) {
  if (!BS.ids.length || S.mode !== 'edit' || e.isComposing || e.keyCode === 229) return false
  const k = e.key, mod = (e.ctrlKey || e.metaKey) && !e.altKey, low = k.length === 1 ? k.toLowerCase() : k
  const ro = pageLocked() // 잠긴 페이지: 고르기·복사·이동만 되고, 블록을 바꾸는 키는 삼킨다
  if ((e.ctrlKey || e.metaKey) && e.altKey && /^Digit\d$/.test(e.code) && !altGrText(e)) {
    e.preventDefault()
    const t = TURN_KEYS[e.code.slice(5)]
    if (t && !ro) { turnInto(selHeads(), t); focusSink() }
    return true
  }
  if (mod) {
    if (low === 'c' || low === 'x' || low === 'v') return true // 기본 동작 → sink의 copy/cut/paste 이벤트
    if (low === 'a') { e.preventDefault(); selectAllBlocks(); return true }
    if (low === 'd') { e.preventDefault(); if (!ro) duplicateSelection(); return true }
    if (e.shiftKey && low === 'm') { e.preventDefault(); cmOpenForBlock(selHeads()[0]); return true }
    if (e.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); if (!ro) moveSelection(k === 'ArrowUp' ? -1 : 1); return true }
    return false
  }
  const rows = blockRows(), cov = selCovered()
  const on = rows.map((r, i) => (cov.has(r.dataset.id) ? i : -1)).filter((i) => i >= 0)
  switch (k) {
    case 'Escape': e.preventDefault(); clearBlockSel(); return true
    case 'Enter': {
      e.preventDefault()
      const id = BS.focus
      const b = blockById(id)
      clearBlockSel()
      if (b && b.type === 'page') { rowEl(id)?.querySelector('.plink')?.click(); return true }
      const el = editableEl(id)
      if (el && el.isContentEditable) setCaret(el, 'end')
      return true
    }
    case 'Backspace': case 'Delete': e.preventDefault(); if (!ro) deleteSelection(); return true
    case 'Tab': e.preventDefault(); if (!ro) indentSelection(e.shiftKey ? -1 : 1); return true
    case 'ArrowUp': case 'ArrowDown': {
      e.preventDefault()
      const up = k === 'ArrowUp'
      if (e.shiftKey) {
        const fi = rows.findIndex((r) => r.dataset.id === BS.focus), n = rows[fi + (up ? -1 : 1)]
        if (n) selectRange(BS.anchor, n.dataset.id)
      } else if (on.length) {
        const n = rows[up ? on[0] - 1 : on[on.length - 1] + 1]
        if (n) selectBlocks([n.dataset.id])
      }
      return true
    }
  }
  if (k.length === 1 && (!e.altKey || altGrText(e))) { e.preventDefault(); return true } // 글자 입력은 무시(AltGr로 친 글자도)
  return false
}
function deleteSelection() {
  const ranges = selRanges()
  if (!ranges.length) return
  const rows = blockRows(), cov = selCovered()
  const fi = rows.findIndex((r) => cov.has(r.dataset.id))
  const prev = fi > 0 ? rows[fi - 1].dataset.id : null
  const blocks = curPage().blocks
  commit(() => {
    BS.ids = [] // 실행 취소 지점에는 고른 블록이 남아야 한다(되돌리면 다시 골라진다)
    for (const [a, b] of ranges.slice().reverse()) blocks.splice(a, b - a)
    if (!blocks.length) blocks.push(newBlock('p'))
  })
  const el = prev && editableEl(prev)
  if (el && el.isContentEditable) setCaret(el, 'end')
  else if (sink && document.activeElement === sink) sink.blur()
}
const cloneBlocks = (list) => list.map((b) => ({ ...JSON.parse(JSON.stringify(b)), id: uid('b') }))
function duplicateSelection() {
  const ranges = selRanges()
  if (!ranges.length) return
  const blocks = curPage().blocks, heads = new Set(selHeads())
  const src = ranges.flatMap(([a, b]) => blocks.slice(a, b)), copies = cloneBlocks(src)
  cmStripBlocks(copies)
  const newHeads = copies.filter((c, i) => heads.has(src[i].id)).map((c) => c.id)
  BS.ids = []
  commit(() => blocks.splice(ranges[ranges.length - 1][1], 0, ...copies))
  selectBlocks(newHeads)
}
function indentSelection(d) {
  const heads = selHeads()
  if (!heads.some((id) => canShift(id, d))) return
  commit(() => { for (const id of heads) if (canShift(id, d)) shiftIndent(id, d) })
}
function moveSelection(dir) {
  const ranges = selRanges()
  if (ranges.length === 1) moveChunk(ranges[0][0], ranges[0][1], dir)
}
/** 블록을 클립보드에: offidia끼리는 JSON 그대로(이미지 포함), 다른 앱에는 HTML과 Markdown. */
function writeClipboard(dt, list) {
  if (!list.length) return
  const assets = {}, pages = {}
  for (const b of list) {
    const k = b.type === 'image' && str(b.src).startsWith('asset:') ? b.src.slice(6) : null
    if (k && S.doc.assets[k]) assets[k] = S.doc.assets[k]
    mediaClipAssets(b, assets)
    if (b.type === 'page' || b.type === REF_TYPE) { const p = pageById(b.page); if (p) pages[b.page] = { title: p.title, icon: p.icon } }
    if (b.type === 'database') { const p = pageById(b.db); if (p) pages[b.db] = { title: p.title, icon: p.icon } }
  }
  dt.setData(CLIP_TYPE, JSON.stringify({ format: 'offidia/blocks', blocks: list, assets, pages }))
  dt.setData('text/html', blocksToHtml(list))
  dt.setData('text/plain', blocksToMarkdown(list))
}
function pasteIntoSelection(dt) {
  const r = readClipboard(dt), ranges = selRanges()
  if (!r || !ranges.length) return
  cmStripPasted(r)
  const blocks = curPage().blocks, [a, end] = ranges[ranges.length - 1]
  if (r.files) { insertImages(r.files, blocks[end - 1].id); return }
  const list = r.blocks || mdToBlocks(r.text)
  if (!list.length) return
  const base = indentOf(blocks[a]), min = Math.min(...list.map(indentOf))
  for (const nb of list) setIndent(nb, indentOf(nb) - min + base)
  BS.ids = []
  commit(() => blocks.splice(end, 0, ...list))
  selectBlocks(list.map((b) => b.id))
  afterPasteImages(list)
}

// ---- 마우스로 고르기: Shift+클릭, 글자를 다른 블록까지 끌기, 빈 곳에서 끌기(사각형) ------------
function onScrollerMouseDown(e) {
  if (S.mode !== 'edit' || e.button !== 0 || BD) return
  const cur = curPage()
  if (pageLocked() && !(cur && cur.db && !trashedPage(cur.id))) return // 잠긴 전체 페이지 DB는 행(값)을 고칠 수 있어 행 고르기는 된다
  const t = e.target, sc = ui.scroller
  if (ui.gutter.contains(t)) {
    // 노션처럼 줄 바로 왼쪽에서 끌기 시작해도 사각형 선택이 되게: ＋에서 끌면 사각형, 그냥 떼면 ＋ 클릭.
    // (⋮⋮에서 끌면 블록 옮기기 — onHandleDown)
    if (t.closest('.g-add')) startRubber(e)
    return
  }
  if (t === sc && (isRtlEl(sc) ? e.clientX < sc.getBoundingClientRect().left + sc.offsetWidth - sc.clientWidth : e.clientX > sc.getBoundingClientRect().left + sc.clientWidth)) return // 스크롤 막대(오른쪽에서 왼쪽 화면은 왼쪽)
  const toggleId = blockToggleClickId(e)
  if (toggleId) {
    e.preventDefault()
    const ids = BS.ids.includes(toggleId) ? BS.ids.filter((id) => id !== toggleId) : [...BS.ids, toggleId]
    selectBlocks(ids, { focus: ids.includes(toggleId) ? toggleId : undefined, scroll: false })
    return
  }
  const ed = editableOf(t)
  if (ed && ui.page.contains(ed)) {
    const row = ed.closest('.blk'), id = row ? row.dataset.id : null
    const cell = id && tblCellOf(ed) // 단순 표의 칸: 다른 칸까지 끌거나 Shift+클릭하면 칸 범위 선택
    if (e.shiftKey && id) {
      if (cell && !BS.ids.length && tselShiftClick(e, id, cell)) return
      const c = !BS.ids.length && captureCaret()
      const from = BS.ids.length ? BS.anchor : c && c.key !== 'title' ? c.key.split(':')[0] : null
      if (from && from !== id && rowEl(from)) { e.preventDefault(); selectRange(from, id); return }
    }
    if (BS.ids.length) clearBlockSel()
    if (id) watchTextDrag(id, cell)
    return
  }
  if (t.closest('.db,.db-props')) {
    if (BS.ids.length) clearBlockSel()
    if (dbRubberOk(t)) startRubber(e) // DB 안의 빈 곳(표 줄의 오른쪽 빈자리, 체크박스 칸, 보기 바탕)에서 끌면 행 고르기
    return
  }
  if (rubberOk(t)) startRubber(e)
}
/** DB 안에서 사각형 선택을 시작해도 되는 곳.
 *  표: 빈 곳(표 줄의 오른쪽 빈자리, 체크박스 칸, 보기 바탕)만 — 칸에서 끌면 칸 범위 선택이다(db-cellsel.js).
 *  그 밖의 보기(보드·갤러리·목록·피드·캘린더·타임라인)는 노션처럼 단추·입력·링크가 아니면 어디서나: 날짜 칸, 열 머리, 카드 사이,
 *  옮길 수 없는 항목(그룹 없는 목록·갤러리, 피드 카드) 위. 끌어서 옮기는 항목(보드 카드·일정·막대·그룹 안 항목)은
 *  그 끌기가 pointerdown에서 먼저 받아 여기까지 오지 않는다. */
const DB_RUBBER = '.db-body:not(.db-form, .db-chart), .db-tr[data-row], .db-gut:not(.db-rh), .db-col'
const DB_RUBBER_VIEWS = '.db-board, .db-gallery, .db-gallery-g, .db-list, .db-feed, .db-calbox, .db-tl'
const DB_RUBBER_NOT = 'button, a[href], input, select, textarea, label, [contenteditable="true"], .tl-side, .tl-dot, .tl-dep'
function dbRubberOk(t) {
  const root = t.closest('.db')
  if (!root || !ui.page.contains(root) || t.closest('.db-props')) return false
  if (t.matches(DB_RUBBER)) return true
  const body = t.closest('.db-body')
  return !!body && body.parentElement === root && body.matches(DB_RUBBER_VIEWS) && !t.closest(DB_RUBBER_NOT)
}
/** 표가 아닌 보기의 빈 곳(항목이 아닌 곳)을 눌렀다 뗐는가 — 노션처럼 고른 행을 푼다 */
function dbEmptyClick(t, e) {
  const body = t.closest('.db-body')
  return !!body && body.matches(DB_RUBBER_VIEWS) && !(e.ctrlKey || e.metaKey || e.shiftKey)
    && !t.closest('.db-card, .db-gcard, .db-li, .db-fcard, .ev, .tl-barx, ' + DB_RUBBER_NOT)
}
/** 사각형이 행을 고를 DB: 전체 페이지 DB는 언제나, 인라인 DB는 그 안에서 시작했거나 본문 칸 바깥 여백에서 행 높이에 맞춰 시작했을 때. */
function rubberDbRoot(e) {
  if (S.mode !== 'edit') return null
  const own = e.target.closest && e.target.closest('.db')
  if (own) return ui.page.contains(own) ? own : null
  const full = ui.page.querySelector(':scope > .db')
  if (full) return full
  if (!ui.blocks || ui.blocks.hidden) return null
  const b = ui.blocks.getBoundingClientRect()
  if (e.clientX >= b.left && e.clientX <= b.right) return null // 본문 칸 안의 빈 곳: 블록 고르기
  for (const root of ui.blocks.querySelectorAll('.db')) {
    const body = root.querySelector(':scope > .db-body')
    if (!body || !body.querySelector(ROW_EL)) continue
    const r = body.getBoundingClientRect()
    if (e.clientY >= r.top && e.clientY <= r.bottom) return root
  }
  return null
}
/** 사각형 선택을 시작해도 되는 빈 곳: 스크롤 영역 안에서 글·버튼·링크·체크박스·이미지가 아닌 곳. */
function blockToggleClickId(e) {
  const mac = /Mac/i.test(navigator.platform)
  const toggle = e.shiftKey && !e.ctrlKey && (mac ? e.metaKey && !e.altKey : e.altKey && !e.metaKey)
  if (!toggle || S.mode !== 'edit' || pageLocked() || e.target.closest('.db,input,button,select,textarea')) return null
  return e.target.closest('.blk')?.dataset.id
}
const NO_RUBBER = 'input,button,a,select,textarea,summary,[contenteditable],figure,img,.c-icon,.lang,.page-icon,.page-tools,.add-hint,.db,.db-props,.backlinks,[data-norubber]'
function rubberOk(t) { return t.nodeType === 1 && ui.scroller.contains(t) && !t.closest(NO_RUBBER) }
/** 블록 안에서 시작한 글자 선택이 다른 블록에 닿으면 블록 선택으로 바꾼다(편집 영역은 블록마다 따로라서).
 *  cell: 단순 표의 칸에서 시작했으면 그 칸. 같은 표의 다른 칸에 닿으면 칸 범위 선택이 되고, 표 밖의 블록에 닿으면 블록 선택. */
function watchTextDrag(id, cell = null) {
  let active = false, cells = false, lastY = 0, lastX = null
  const table = cell && cell.closest('table'), at = cell && tblCellPos(cell)
  const update = () => {
    const row = rowNear(lastY, lastX)
    if (table && !active) {
      const over = table.isConnected && tblCellAt(lastX, lastY, table)
      if (over) {
        const to = tblCellPos(over)
        if (!cells && to[0] === at[0] && to[1] === at[1]) return
        if (!cells) {
          cells = true
          document.body.classList.add('tbl-cell-dragging')
          hideGutter(); closeMenu()
          const a = document.activeElement
          if (a && cell.contains(a)) a.blur() // 누를 때 잡힌 캐럿을 치운다
        }
        const s = getSelection()
        if (s.rangeCount) s.removeAllRanges()
        if (!tselOn() || TSEL.id !== id || TSEL.focus[0] !== to[0] || TSEL.focus[1] !== to[1]) tselSet(id, at, to, { sinkFocus: false })
        return
      }
      if (row && row.dataset.id === id) return // 표 둘레(손잡이 · 빈 여백): 지금 고른 것을 그대로 둔다
      if (cells) { cells = false; document.body.classList.remove('tbl-cell-dragging'); tselClear() }
    }
    if (!active) {
      if (!row || row.dataset.id === id) return
      active = true
      document.body.classList.add('sel-dragging')
      hideGutter()
    }
    if (row) selectRange(id, row.dataset.id, { keepFocus: true, scroll: false })
    const s = getSelection()
    if (s.rangeCount) s.removeAllRanges()
  }
  const move = (ev) => {
    if (!(ev.buttons & 1)) return stop()
    lastY = ev.clientY
    lastX = ev.clientX
    update()
    if (active || cells) autoScrollAt(lastY, update)
  }
  const stop = () => {
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', stop)
    stopAutoScroll()
    if (cells) {
      document.body.classList.remove('tbl-cell-dragging')
      if (tselOn()) tselSet(TSEL.id, TSEL.anchor, TSEL.focus) // 키·복사를 받게(끄는 동안 미뤄 둔 DB 행 선택도 푼다)
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault() }
      window.addEventListener('click', swallow, true)
      setTimeout(() => window.removeEventListener('click', swallow, true), 0)
      return
    }
    if (!active) return
    document.body.classList.remove('sel-dragging')
    if (BS.ids.length) focusSink()
  }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', stop)
}
/** 빈 곳에서 끌면 사각형이 닿는 줄을 고른다. 끌지 않고 떼면 선택을 푼다. */
function startRubber(e) {
  e.preventDefault() // 글자 선택이 시작되지 않게(편집 중인 블록의 포커스도 그대로 둔다)
  const sc = ui.scroller, x0 = e.clientX, y0 = e.clientY - sc.getBoundingClientRect().top + sc.scrollTop
  const had = BS.ids.length > 0
  // DB 행 고르기: 전체 페이지 DB는 늘, 인라인 DB는 사각형이 그 DB 안에 머무는 동안(밖으로 나가면 DB 블록째 고르는 블록 선택)
  const dbRoot = rubberDbRoot(e), fullDb = !!dbRoot && dbRoot.parentElement === ui.page
  const rowBase = dbRoot && (e.ctrlKey || e.metaKey || e.shiftKey) && DBSEL.db === dbRoot.dataset.db && DBSEL.lk === (dbRoot.dataset.lk || '') ? [...DBSEL.ids] : null
  let x = x0, y = e.clientY, box = null, rowsOn = false
  const update = () => {
    const r = sc.getBoundingClientRect(), top0 = y0 + r.top - sc.scrollTop
    const top = Math.min(top0, y), bottom = Math.max(top0, y), left = Math.min(x0, x), right = Math.max(x0, x)
    const vt = Math.max(r.top, top), vb = Math.min(r.bottom, bottom)
    Object.assign(box.style, { left: left + 'px', top: vt + 'px', width: right - left + 'px', height: Math.max(0, vb - vt) + 'px' })
    if (dbRoot && dbRoot.isConnected) {
      const dr = dbRoot.getBoundingClientRect()
      if (fullDb || (top >= dr.top && bottom <= dr.bottom)) {
        if (BS.ids.length) { BS.ids = []; paintBlockSel() }
        rubberSelectRows(dbRoot, { top, bottom, left, right }, rowBase)
        rowsOn = true
        return
      }
      if (rowsOn) { rubberSelectRows(dbRoot, null, rowBase); rowsOn = false }
    }
    const ids = []
    const scan = (box, inCol) => {
      for (const row of box.children) {
        const rr = row.getBoundingClientRect()
        if (!(rr.bottom >= top && rr.top <= bottom) || (inCol && !(rr.right >= left && rr.left <= right))) continue
        const boxes = rowBoxes(row), kids = calloutBox(row), whole = top <= rr.top && bottom >= rr.bottom
        // 다단: 사각형이 통째로 덮으면 다단 자체를, 일부만 닿으면 닿은 열 안의 줄을 고른다
        if (boxes.length && !whole) boxes.forEach((c) => scan(c, true))
        // 콜아웃: 안쪽 블록에만 닿으면 그 블록들을, 첫 줄(글·아이콘)까지 닿으면 콜아웃을
        else if (kids && !whole && top >= kids.getBoundingClientRect().top) scan(kids, inCol)
        else ids.push(row.dataset.id)
      }
    }
    scan(ui.blocks, false)
    if (ids.length) selectBlocks(ids, { keepFocus: true, scroll: false })
    else if (BS.ids.length) { BS.ids = []; paintBlockSel() }
  }
  const move = (ev) => {
    x = ev.clientX
    y = ev.clientY
    if (!box) {
      if (Math.abs(x - x0) + Math.abs(y - e.clientY) < 5) return
      box = h('div', { class: 'rubber' })
      document.body.append(box)
      document.body.classList.add('sel-dragging')
      hideGutter(); closeMenu(); hideFmt()
    }
    update()
    autoScrollAt(y, update)
  }
  const up = () => {
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', up)
    stopAutoScroll()
    if (!box) { // 끌지 않고 뗐다: 고른 것을 푼다(표 안 빈자리 — 체크박스 옆 등 — 를 누른 것이면 고른 행은 둔다. 다른 보기의 빈 곳은 푼다)
      if (had) clearBlockSel()
      if (!e.target.closest('.db') || dbEmptyClick(e.target, e)) clearRowSel()
      cselClear()
      return
    }
    box.remove()
    document.body.classList.remove('sel-dragging')
    if (BS.ids.length) focusSink()
    if (dbRoot) {
      paintAllRowSel() // 끄는 동안 미뤄 둔 작업 막대
      const a = document.activeElement
      if (DBSEL.ids.size && a && a !== document.body && ui.page.contains(a)) a.blur() // Delete가 글 편집이 아니라 고른 행 삭제로 가게
    }
    // 끌기를 끝낸 뒤 따라오는 click이 "빈 곳 클릭 → 새 블록"으로 처리되지 않게 한 번 삼킨다
    const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault() }
    window.addEventListener('click', swallow, true)
    setTimeout(() => window.removeEventListener('click', swallow, true), 0)
  }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', up)
}
// 끄는 동안 마우스가 스크롤 영역 위·아래 끝에 가까우면 저절로 스크롤한다
// sc: 끌기가 시작된 쪽의 스크롤 영역(옆 창이 열려 있을 때 뒤 화면에서 끌면 뒤 화면). 없으면 편집 영역.
const AS = { v: 0, raf: 0, cb: null, sc: null }
function autoScrollAt(y, cb, sc = null) {
  AS.sc = sc && sc.isConnected ? sc : ui.scroller
  const r = AS.sc.getBoundingClientRect(), edge = 48
  const v = y < r.top + edge ? -(r.top + edge - y) / 3 : y > r.bottom - edge ? (y - r.bottom + edge) / 3 : 0
  AS.v = Math.max(-40, Math.min(40, Math.round(v)))
  AS.cb = cb
  if (AS.v && !AS.raf) AS.raf = requestAnimationFrame(stepAutoScroll)
}
function stepAutoScroll() {
  AS.raf = 0
  if (!AS.v) return
  const sc = AS.sc || ui.scroller, before = sc.scrollTop
  sc.scrollTop += AS.v
  if (sc.scrollTop !== before && AS.cb) AS.cb()
  AS.raf = requestAnimationFrame(stepAutoScroll)
}
function stopAutoScroll() { AS.v = 0; AS.cb = null; AS.sc = null; cancelAnimationFrame(AS.raf); AS.raf = 0 }

