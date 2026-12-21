// ---- 왼쪽 손잡이(＋ ⋮⋮) -------------------------------------------------------
// 블록마다 손잡이를 두지 않고, 마우스가 있는 줄을 따라다니는 손잡이 하나를 둔다.
// 줄 왼쪽 빈 곳으로 마우스를 옮겨도 사라지지 않으므로 손잡이에 닿을 수 있다.
let gutterId = null
/** 화면의 모든 블록 줄(문서 순서). 다단의 열 안에 든 줄도 포함한다. */
const blockRows = () => (ui.blocks ? $$('.blk[data-id]', ui.blocks) : [])
const rowEl = (id) => blockRows().find((r) => r.dataset.id === id) || null
/** 줄 안의 열 상자들(다단 블록). 보통 블록은 빈 배열. 상자의 자식은 모두 블록 줄이다. */
const rowBoxes = (row) => (row.dataset.type === 'columns' ? $$(':scope > .cols > .col', row) : [])
/** 콜아웃 줄 안의 자식 상자(상자 안 글 아래의 블록 줄들). 자식이 없으면 null. */
const calloutBox = (row) => (row.dataset.type === 'callout' && row.querySelector(':scope > .body > .c-main > .c-kids')) || null
const COL_GAP = 46 // 열 사이 틈: 오른쪽 열의 손잡이(＋ ⋮⋮)가 놓이는 자리
/** x 위치의 열. 열 시작 쪽(왼쪽, 오른쪽에서 왼쪽 화면은 오른쪽)의 틈은 그 열에 속한다. */
function boxAtX(boxes, x) {
  let hit = boxes[0]
  const rtl = boxes.length > 1 && isRtlEl(boxes[0].parentElement)
  for (const c of boxes) if (rtl ? x <= c.getBoundingClientRect().right + COL_GAP : x >= c.getBoundingClientRect().left - COL_GAP) hit = c
  return hit
}
/** (x, y) 위치의 블록 줄(위아래 2px 여유). 줄은 위에서 아래로 놓여 있으니 이분 탐색하고, 다단이면 그 열 안으로 들어간다. */
function rowAt(x, y, box = ui.blocks) {
  const rows = box ? box.children : []
  let lo = 0, hi = rows.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, r = rows[mid].getBoundingClientRect()
    if (y < r.top - 2) hi = mid - 1
    else if (y >= r.bottom + 2) lo = mid + 1
    else {
      const boxes = rowBoxes(rows[mid]), kids = calloutBox(rows[mid])
      // 콜아웃: 안쪽 줄 위(그 줄의 손잡이 자리까지)면 그 줄, 상자 왼쪽 바깥이면 콜아웃 — 글 줄이 없는 콜아웃도 통째로 잡을 수 있게
      const inKids = kids && x >= kids.getBoundingClientRect().left - 52 // 안쪽 줄의 손잡이는 줄 왼쪽 48px에 놓인다
      return (boxes.length && rowAt(x, y, boxAtX(boxes, x))) || (inKids && rowAt(x, y, kids)) || rows[mid]
    }
  }
  return null
}
/** y에 가장 가까운 줄: 블록 사이의 틈이나 페이지 위아래에서도 하나를 고른다. x를 주면 다단의 열 안까지 들어간다. */
function rowNear(y, x = null, box = ui.blocks) {
  const rows = box ? Array.from(box.children) : []
  let best = rows[0] || null
  for (const r of rows) { if (r.getBoundingClientRect().top - 2 <= y) best = r; else break }
  const boxes = best && x != null ? rowBoxes(best) : [], kids = best && x != null ? calloutBox(best) : null
  return (boxes.length && rowNear(y, x, boxAtX(boxes, x))) || (kids && y >= kids.getBoundingClientRect().top - 2 && rowNear(y, x, kids)) || best
}
function onScrollerMove(e) {
  if (S.mode !== 'edit' || e.buttons || BD || !ui.blocks) return
  if (pageLocked()) return hideGutter()
  const box = ui.blocks.getBoundingClientRect()
  // 손잡이는 화면 방향의 시작 쪽 여백에 뜬다(아랍어 · 히브리어 화면은 오른쪽)
  if (UI_RTL ? e.clientX < box.left - 48 || e.clientX > box.right + 96 : e.clientX < box.left - 96 || e.clientX > box.right + 48) return hideGutter()
  // 열 사이 틈의 시작 쪽 가장자리는 너비 조절 자리: 다음 열 블록의 손잡이를 띄우지 않는다
  const rz = e.target.closest ? e.target.closest('.col-rz') : null
  if (rz) { const rr = rz.getBoundingClientRect(); if (UI_RTL ? rr.right - e.clientX < 9 : e.clientX - rr.left < 9) return hideGutter() }
  const row = rowAt(e.clientX, e.clientY)
  if (row) showGutter(row, e); else hideGutter()
}
function showGutter(row, at = null) {
  const b = blockById(row.dataset.id)
  if (!b) return hideGutter()
  syncHover(row)
  const boxes = rowBoxes(row), sc = ui.scroller.getBoundingClientRect()
  if (boxes.length && at) {
    // 다단 자체의 손잡이: 첫 열의 블록들 아래 빈 곳에 마우스가 있을 때, 다단 왼쪽의 마우스 높이에 둔다.
    // (열 안 블록의 손잡이 자리와 겹치지 않아야 마우스를 손잡이로 옮겨도 다단을 계속 가리킨다.
    //  다른 열의 빈 곳에서는 숨긴다 — 그 왼쪽 틈은 열 너비를 조절하는 자리다.)
    if (boxAtX(boxes, at.clientX) !== boxes[0]) return hideGutter()
    if (gutterId === b.id && !ui.gutter.hidden && ui.gutter.dataset.at === b.id) return
    gutterId = b.id
    ui.gutter.dataset.at = b.id
    ui.gutter.style.top = Math.round(at.clientY - 12 - sc.top + ui.scroller.scrollTop) + 'px'
    ui.gutter.style.left = Math.round(gutterX(row, 0, sc) - sc.left + ui.scroller.scrollLeft) + 'px'
    ui.gutter.hidden = false
    return
  }
  delete ui.gutter.dataset.at
  gutterId = b.id
  const scale = getViewerZoom() / 100
  let mid = row.getBoundingClientRect().top + 14 * scale
  // 첫 줄 글자의 가운데에 맞춘다(제목은 글자가 크고 콜아웃은 안쪽 여백이 있다)
  const t = b.type !== 'code' && b.type !== 'image' && row.querySelector(':scope > .txt, :scope > .body > .txt, :scope > .body > .c-main > .txt')
  const ic = !t && b.type === 'callout' && row.querySelector(':scope > .body > .c-icon') // 글 없는 콜아웃: 아이콘 줄에
  if (ic) { const r = ic.getBoundingClientRect(); mid = r.top + r.height / 2 }
  else if (b.type === 'synced') mid = row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2 // 동기화 블록 전체의 손잡이: 테두리 윗변에
  else if (t) { const cs = getComputedStyle(t); mid = t.getBoundingClientRect().top + (parseFloat(cs.paddingTop) + (parseFloat(cs.lineHeight) || 24) / 2) * scale }
  // 들여쓰기는 블록 방향의 시작 쪽에 생긴다: 블록과 화면의 방향이 같을 때만 손잡이를 들여쓴 자리로 옮긴다
  const ind = isRtlEl(row) === UI_RTL ? (parseFloat(row.style.getPropertyValue('--indent')) || 0) * 26 * scale : 0
  const left = gutterX(row, ind, sc)
  ui.gutter.style.top = Math.round(mid - 12 - sc.top + ui.scroller.scrollTop) + 'px'
  ui.gutter.style.left = Math.round(left - sc.left + ui.scroller.scrollLeft) + 'px'
  ui.gutter.hidden = false
}
/** 손잡이(+ ⋮⋮, 너비 44)의 왼쪽 x: 화면 방향의 시작 쪽 바깥(왼쪽에서 오른쪽 화면은 블록 왼쪽, 아랍어 · 히브리어 화면은 오른쪽) */
function gutterX(row, ind, sc) {
  const r = row.getBoundingClientRect()
  return UI_RTL ? Math.min(sc.right - 46, r.right - ind + 4) : Math.max(sc.left + 2, r.left + ind - 48)
}
function hideGutter() {
  if (!ui.gutter || BD) return
  syncHover(null)
  ui.gutter.hidden = true
  gutterId = null
}
/** ＋: 아래(Alt+클릭이면 위)에 새 블록을 만들고 블록 고르기 메뉴를 연다. */
function onGutterAdd(e) {
  const b = gutterId && blockById(gutterId)
  if (!b) return
  const blocks = curPage().blocks, i = blockIndex(b.id)
  const nb = newBlock('p', { html: '/' })
  setIndent(nb, indentOf(b))
  clearBlockSel()
  commit(() => blocks.splice(e.altKey ? i : subtreeEnd(blocks, i), 0, nb))
  const el = editableEl(nb.id)
  if (!el) return
  setCaret(el, 1)
  openSlash(el, nb.id, 0, true)
}

