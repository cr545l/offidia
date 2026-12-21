// ---- 손잡이로 끌어 옮기기 -------------------------------------------------------
// 고른 블록이 있으면 그 전부를, 없으면 손잡이의 블록(과 자식)을 옮긴다. 가로로 끌면 들여쓰기가 바뀌고,
// 사이드바의 페이지 위에 놓으면 그 페이지 끝으로 옮긴다. 인라인 데이터베이스의 본문이나 사이드바의 데이터베이스에
// 놓으면 블록마다 그 DB의 행이 된다(moveBlocksToDb). Esc로 취소. 끌지 않고 떼면 블록 메뉴.
let BD = null
function onHandleDown(e) {
  if (e.button !== 0 || S.mode !== 'edit' || !gutterId) return
  e.preventDefault()
  const st = { id: gutterId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false, target: null }
  const move = (ev) => {
    st.x = ev.clientX
    st.y = ev.clientY
    if (!st.started) { if (Math.hypot(st.x - st.x0, st.y - st.y0) < 4) return; beginBlockDrag(st) }
    dragUpdate(st)
  }
  const done = (ok) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('keydown', key, true)
    if (st.started) endBlockDrag(st, ok)
  }
  const up = () => { const dragged = st.started; done(true); if (!dragged) handleClick(st.id) }
  const cancel = () => done(false)
  const key = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); done(false) } }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
  window.addEventListener('keydown', key, true)
}
function handleClick(id) {
  if (!selCovered().has(id)) selectBlocks([id], { scroll: false }); else focusSink()
  openBlockMenu(ui.gutter.querySelector('.g-handle'))
}
function beginBlockDrag(st) {
  if (!selCovered().has(st.id)) selectBlocks([st.id], { keepFocus: true, scroll: false })
  closeMenu(); hideFmt()
  st.started = true
  BD = st
  const blocks = curPage().blocks
  st.ranges = selRanges()
  st.blocks = st.ranges.flatMap(([a, b]) => blocks.slice(a, b))
  st.moved = new Set(st.blocks.map((x) => x.id))
  const inMoved = (r) => { const up = r.parentElement.closest('.blk'); return !!up && st.moved.has(up.dataset.id) } // 다단을 옮길 때 그 안의 줄은 따로 세지 않는다
  const rows = blockRows(), dragRows = rows.filter((r) => st.moved.has(r.dataset.id) && !inMoved(r))
  st.rows = rows.filter((r) => !st.moved.has(r.dataset.id))
  st.hasBox = blocks.some((x) => st.moved.has(x.id) && (BLOCK_DEFS[x.type] || {}).container)
  for (const r of dragRows) r.classList.add('dragging')
  st.ghost = h('div', { class: 'drag-ghost', style: `width:${Math.min(ui.blocks.offsetWidth, 600)}px` })
  for (const r of dragRows.slice(0, 5)) {
    const c = r.cloneNode(true)
    c.classList.remove('bsel', 'dragging')
    for (const x of c.querySelectorAll('[contenteditable],[data-edit]')) { x.removeAttribute('contenteditable'); x.removeAttribute('data-edit') }
    st.ghost.append(c)
  }
  if (dragRows.length > 5) st.ghost.append(h('div', { class: 'ghost-more' }, tt('외 {n}개', { n: dragRows.length - 5 })))
  st.line = h('div', { class: 'drop-line', hidden: true })
  document.body.append(st.ghost, st.line)
  document.body.classList.add('block-dragging')
  ui.gutter.classList.add('active')
}
let treeDropEl = null
function setTreeDrop(node) {
  if (treeDropEl === node) return
  if (treeDropEl) treeDropEl.classList.remove('drop-in')
  treeDropEl = node
  if (node) node.classList.add('drop-in')
}
function dragUpdate(st) {
  st.ghost.style.transform = `translate(${st.x + 12}px, ${st.y + 8}px)`
  const hit = document.elementFromPoint(st.x, st.y)
  const node = hit && hit.closest ? hit.closest('.tnode[data-id]') : null
  clearBlockDbDrop()
  if (node && node.dataset.id !== S.pageId) { // 사이드바의 다른 페이지로
    st.target = { page: node.dataset.id }
    setTreeDrop(node)
    st.line.hidden = true
    stopAutoScroll()
    return
  }
  setTreeDrop(null)
  if (!st.rows.length || (hit && ui.sidebar.contains(hit))) { st.target = null; st.line.hidden = true; return }
  // 인라인 데이터베이스의 본문 위: 블록을 그 DB의 행으로. 머리·보기 막대 위는 아래처럼 DB 블록의 앞뒤 자리이고,
  // 오른쪽 끝 40px은 다른 블록처럼 옆에 새 열을 만드는 자리로 남긴다.
  const dbBody = hit && hit.closest ? hit.closest('.db > .db-body') : null
  const dbBlk = dbBody && dbBody.closest('.blk')
  if (dbBody && ui.blocks.contains(dbBody) && !inMovedRow(st, dbBody) && !sideEndAt(st, dbBlk.getBoundingClientRect(), 40)
    && !(dbBlk.parentElement === ui.blocks && sideLeftAt(st, dbBlk.getBoundingClientRect())) // 표의 고르기 칸(왼쪽 바깥)은 왼쪽에 새 열을 만드는 자리
    && blocksCanEnterDb(st.blocks, dbPageOf(dbBody.parentElement.dataset.db))) {
    st.target = blockDropOnDb(dbBody, st.x, st.y, st.line)
    autoScrollAt(st.y, () => dragUpdate(st))
    return
  }
  blockDropAt(st, hit, () => dragUpdate(st))
}
/** 블록의 왼쪽 바깥, 손잡이보다 더 왼쪽까지 끌어 왔는가: 그 블록 왼쪽에 새 열을 만든다. 세로로만 옮길 때 손잡이 언저리에서
 *  흔들려도 켜지지 않게, 끌기 시작한 자리보다 20px 넘게 왼쪽이어야 한다. 좁은 창에서는 본문 왼쪽 끝 가까이까지를 본다. */
function sideLeftAt(st, q) {
  // 오른쪽에서 왼쪽 화면(아랍어 · 히브리어)은 다단이 오른쪽부터 놓인다: 시작 쪽 = 오른쪽 바깥
  if (isRtlEl(ui.blocks)) return st.x > Math.min(q.right + 30, ui.scroller.getBoundingClientRect().right - 10) && (st.fromSide || st.x > st.x0 + 20)
  return st.x < Math.max(q.left - 30, ui.scroller.getBoundingClientRect().left + 10) && (st.fromSide || st.x < st.x0 - 20)
}
/** 블록의 끝 쪽 가장자리(왼쪽에서 오른쪽 화면은 오른쪽 끝 pad px, 오른쪽에서 왼쪽 화면은 왼쪽 끝) 안에 있는가: 그 옆(끝 쪽)에 새 열을 만든다 */
const sideEndAt = (st, q, pad) => (isRtlEl(ui.blocks) ? st.x < q.left + pad : st.x > q.right - pad)
/** 새 열을 끼울 자리를 보여 줄 세로선의 x: 시작 쪽 바깥 · 끝 쪽 바깥 */
const sideStartX = (q) => (isRtlEl(ui.blocks) ? q.right + 4 : q.left - 4)
const sideEndX = (q) => (isRtlEl(ui.blocks) ? q.left - 2 : q.right + 2)
/** 본문 위 (st.x, st.y)에 놓을 자리를 찾아 st.target과 놓을 선(st.line)을 정한다. 블록 끌기와 사이드바의 페이지 끌기가 함께 쓴다.
 *  st = { x, y, x0, moved: 옮기는 블록 id의 Set, hasBox, line, fromSide?: 사이드바에서 끌어 옴 }. again = 자동 스크롤로 화면이 움직이면 다시 부를 것.
 *  st.target: { before, after, indent, tail } = 줄 사이, { side, left? } = 그 블록과 나란히 새 다단, { cols, before } = 그 다단에 새 열 */
function blockDropAt(st, hit, again) {
  // 놓을 상자를 찾는다: 페이지 → (마우스가 다단 위에 있으면) 그 열. 다단을 옮기는 중에는 다른 다단 안으로 넣지 않는다.
  const free = (el) => Array.from(el.children).filter((r) => !st.moved.has(r.dataset.id))
  let boxEl = ui.blocks, rows = free(boxEl), base = 0, tailOf = null, side = null
  for (let guard = 0; guard < 6; guard++) {
    const over = rows.find((r) => { const q = r.getBoundingClientRect(); return st.y >= q.top && st.y < q.bottom })
    if (!over) break
    const boxes = st.hasBox ? [] : rowBoxes(over), q = over.getBoundingClientRect()
    // 콜아웃: 글 줄의 아래 절반부터는 상자 안(안쪽 블록 사이)에 놓는다. 맨 바깥 콜아웃의 양옆 끝은 아래처럼 새 열 자리.
    const kids = calloutBox(over)
    if (kids && !(boxEl === ui.blocks && !st.hasBox && (sideEndAt(st, q, 40) || sideLeftAt(st, q)))) {
      const tl = over.querySelector(':scope > .body > .c-main > .txt'), tr = tl && tl.getBoundingClientRect()
      const c = blockById(over.dataset.id)
      if (c && st.y >= (tr ? tr.top + tr.height / 2 : kids.getBoundingClientRect().top - 4)) {
        boxEl = kids; rows = free(kids); base = indentOf(c) + 1; tailOf = c.id
        continue
      }
    }
    if (!boxes.length) {
      // 맨 바깥 블록의 오른쪽 끝이나 왼쪽 바깥으로 끌면 그 옆에 새 열을 만든다(다단 만들기)
      if (boxEl === ui.blocks && !st.hasBox && over.dataset.type !== 'columns' && !indentOf(blockById(over.dataset.id))) {
        if (sideEndAt(st, q, 40)) side = { side: over.dataset.id, rect: q, x: sideEndX(q) }
        else if (sideLeftAt(st, q)) side = { side: over.dataset.id, left: true, rect: q, x: sideStartX(q) }
      }
      break
    }
    // 다단 위: 왼쪽 바깥이면 맨 앞에, 열 사이 틈이나 오른쪽 끝이면 그 자리에 새 열을 끼우고, 아니면 그 열 안으로
    if (boxes.length < 5 && sideLeftAt(st, q)) { side = { cols: over.dataset.id, before: boxes[0].dataset.col, rect: q, x: sideStartX(q) }; break }
    const gap = hit && hit.closest ? hit.closest('.col-rz') : null
    if (boxes.length < 5 && gap && gap.closest('.blk') === over && Math.abs(st.x - st.x0) > 30) {
      const gr = gap.getBoundingClientRect()
      side = { cols: over.dataset.id, before: gap.nextElementSibling.dataset.col, rect: q, x: gr.left + gr.width / 2 }
      break
    }
    if (boxes.length < 5 && sideEndAt(st, q, 12)) { side = { cols: over.dataset.id, before: null, rect: q, x: sideEndX(q) }; break }
    boxEl = boxAtX(boxes, st.x)
    const colBlock = blockById(boxEl.dataset.col)
    if (!colBlock) break
    rows = free(boxEl); base = indentOf(colBlock) + 1; tailOf = colBlock.id
  }
  if (side) {
    st.target = side
    Object.assign(st.line.style, { top: side.rect.top + 'px', left: side.x - 2 + 'px', width: '4px', height: side.rect.height + 'px' })
    st.line.hidden = false
    autoScrollAt(st.y, again)
    return
  }
  // 들여쓰기는 블록 방향의 시작 쪽에 생긴다: 오른쪽에서 왼쪽 블록(아랍어 · 히브리어)은 왼쪽으로 끌어야 안으로 들어간다
  const rtlAt = (row) => isRtlEl(row)
  let dx = st.x - st.x0
  let g = rows.length, inside = false
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], r = row.getBoundingClientRect(), edge = Math.min(8, r.height / 4), rtl = rtlAt(row)
    const ind = (parseFloat(row.style.getPropertyValue('--indent')) || 0) * 26
    const into = rtl ? st.x - st.x0 < -30 && st.x <= r.right - ind - 26 && st.x > r.left : dx > 30 && st.x >= r.left + ind + 26 && st.x < r.right
    // 블록 안쪽으로 끌면 높이의 절반보다 위에 있어도 그 블록의 자식 자리를 가리킨다.
    if (into && st.y >= r.top + edge && st.y < r.bottom - edge
      && row.dataset.type !== 'database' && !(BLOCK_DEFS[row.dataset.type] || {}).container && !calloutBox(row)) {
      g = i + 1
      inside = true
      break
    }
    if (st.y < r.top + r.height / 2) { g = i; break }
  }
  const A = rows[g - 1], B = rows[g], ba = A ? blockById(A.dataset.id) : null
  const rtl = (A || B) ? rtlAt(A || B) : isRtlEl(boxEl)
  if (rtl) dx = -dx
  // 놓을 수 있는 들여쓰기: 위 블록의 자식(+1)까지, 아래 블록이 위 블록의 자식이면 그 깊이 이상.
  // 줄 사이에 놓을 때 기본은 위 블록과 같은 깊이. 오른쪽으로 60px 넘게 끌면 한 단계 안으로, 왼쪽으로 끌면 바깥으로
  // (대각선으로 글자 쪽을 향해 끄는 정도로는 들여쓰기가 바뀌지 않게 여유를 둔다).
  const ia = ba ? indentOf(ba) : base
  const hi = ba ? ia + ((BLOCK_DEFS[ba.type] || {}).container ? 0 : 1) : base
  const lo = B ? Math.max(base, Math.min(indentOf(blockById(B.dataset.id)), hi)) : base
  const step = dx > 60 ? 1 + Math.floor((dx - 60) / 40) : dx < -30 ? -(1 + Math.floor((-dx - 30) / 30)) : 0
  const d = Math.max(lo, Math.min(hi, 8, ia + (inside ? 1 : step)))
  // tail: 아래 블록이 없을 때 그 뒤에 놓을 블록(상자의 마지막 줄, 빈 열이면 열 자신)
  st.target = { before: B ? B.dataset.id : null, after: A ? A.dataset.id : null, indent: d, tail: B ? null : A ? A.dataset.id : tailOf }
  const box = boxEl.getBoundingClientRect(), dv = d - base - (A ? syncShiftAt(curPage().blocks, blockIndex(A.dataset.id), d) : 0)
  const y = B ? B.getBoundingClientRect().top - 3 : A ? A.getBoundingClientRect().bottom + 1 : box.top
  Object.assign(st.line.style, { top: y + 'px', left: box.left + (rtl ? 0 : dv * 26) + 'px', width: Math.max(40, box.width - dv * 26) + 'px', height: '' })
  st.line.hidden = false
  autoScrollAt(st.y, again)
}
/** el이 옮기는 블록(또는 그 안)에 있는지 */
function inMovedRow(st, el) {
  for (let r = el.closest('.blk'); r; r = r.parentElement && r.parentElement.closest('.blk')) if (st.moved.has(r.dataset.id)) return true
  return false
}
function endBlockDrag(st, ok) {
  stopAutoScroll()
  BD = null
  st.ghost.remove()
  st.line.remove()
  setTreeDrop(null)
  clearBlockDbDrop()
  document.body.classList.remove('block-dragging')
  ui.gutter.classList.remove('active')
  for (const r of blockRows()) r.classList.remove('dragging')
  const t = ok ? st.target : null
  if (t && t.page) moveBlocksToPage(st.ranges, t.page)
  else if (t && t.db) moveBlocksToDb(st.ranges, t)
  else if (t) moveBlocksTo(st.ranges, t)
  else focusSink()
}
function moveBlocksTo(ranges, t) {
  const blocks = curPage().blocks
  const moved = ranges.flatMap(([a, b]) => blocks.slice(a, b)), set = new Set(moved)
  const rest = blocks.filter((b) => !set.has(b))
  if (t.side || t.cols ? !rest.some((b) => b.id === (t.side || t.cols))
    : t.indent === indentOf(moved[0]) && blockMoveOrder(rest, moved, t).every((b, i) => b === blocks[i])) { focusSink(); return } // 제자리
  commit(() => placeBlocks(blocks, moved, rest, t))
  focusSink()
}
/** rest(옮기는 블록을 뺀 나머지) 사이 t의 자리에 moved를 끼운 순서 */
function blockMoveOrder(rest, moved, t) {
  const tailAt = !t.before && t.tail ? rest.findIndex((b) => b.id === t.tail) : -1
  let at = t.before ? rest.findIndex((b) => b.id === t.before) : tailAt >= 0 ? subtreeEnd(rest, tailAt) : rest.length
  if (at < 0) at = rest.length
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)]
}
/** commit 안에서: moved를 t(blockDropAt의 자리)에 놓아 blocks(지금 페이지의 블록 배열)를 바꾼다. moved는 blocks에 없던 새 블록이어도 된다. */
function placeBlocks(blocks, moved, rest, t) {
  if (t.side || t.cols) return spliceNewColumn(blocks, moved, rest, t)
  const next = blockMoveOrder(rest, moved, t), delta = t.indent - indentOf(moved[0])
  const opener = t.after ? rest.find((b) => b.id === t.after) : null
  for (const m of moved) setIndent(m, indentOf(m) + delta)
  blocks.splice(0, blocks.length, ...next)
  if (opener && isToggle(opener) && !opener.open && t.indent > indentOf(opener)) opener.open = true // 닫힌 토글 안으로 넣으면 펼친다
}
function moveBlocksToPage(ranges, pageId) {
  const target = pageById(pageId)
  if (!target) return
  if (target.db) return moveBlocksToDb(ranges, { db: target.id }) // 데이터베이스: 블록마다 행으로(DB 잠금은 행을 막지 않는다)
  if (pageLocked() || pageLocked(target)) { toast(tt('잠긴 페이지입니다. 블록을 옮기려면 잠금을 해제하세요')); return }
  const blocks = curPage().blocks
  const moved = ranges.flatMap(([a, b]) => blocks.slice(a, b)), set = new Set(moved), base = indentOf(moved[0])
  BS.ids = []
  commit(() => {
    const keep = blocks.filter((b) => !set.has(b))
    blocks.splice(0, blocks.length, ...(keep.length ? keep : [newBlock('p')]))
    for (const m of moved) setIndent(m, indentOf(m) - base)
    const tb = target.blocks
    if (tb.length === 1 && tb[0].type === 'p' && !htmlToText(tb[0].html)) tb.length = 0
    tb.push(...moved)
    afterBlocksMoved(curPage(), target, moved)
    target.updated = nowIso()
  })
  toast(tt('블록 {n}개를 “{title}” 페이지로 옮겼습니다', { n: moved.length, title: target.title || tt('제목 없음') }))
}

