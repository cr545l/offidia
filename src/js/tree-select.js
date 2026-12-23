// ---- 사이드바에서 페이지 여러 개 고르기 --------------------------------------------------
// 편집 모드의 페이지 구획에서 Ctrl(맥은 ⌘)+클릭은 하나씩, Shift+클릭은 범위로 고른다. 고른 줄의 메뉴(⋯ · 오른쪽 클릭)가 고른 페이지 모두에 든다.
// 고르기는 화면 상태다(문서에 넣지 않는다). 보이는 줄만 고른 채로 둔다: 접거나 지워지거나 동기화로 사라진 줄은 고르기에서 빠진다(treeSelSync).
// 하위 페이지는 늘 부모를 따라가므로, 부모와 함께 고른 하위 페이지는 따로 옮기거나 지우지 않는다(treeSelRoots).
// base = 기준 줄(anchor)을 누를 때까지 고른 것: Shift+클릭을 다시 하면 범위만 바뀐다
const TREESEL = { doc: '', ids: new Set(), base: new Set(), anchor: null }
const treeRowIds = () => $$('.tnode[data-id]', ui.tree).map((n) => n.dataset.id)
function treeSelPaint() {
  for (const n of $$('.tnode[data-id]', ui.tree)) n.classList.toggle('sel', TREESEL.ids.has(n.dataset.id))
}
function treeSelClear() {
  if (!TREESEL.ids.size) { TREESEL.anchor = null; return false }
  TREESEL.ids.clear(); TREESEL.base.clear(); TREESEL.anchor = null
  treeSelPaint()
  return true
}
/** 사이드바를 다시 그린 뒤(renderSideSecs 끝): 보이지 않게 된 줄을 고르기에서 빼고 다시 칠한다 */
function treeSelSync() {
  if (!TREESEL.ids.size) return
  if (S.mode !== 'edit' || TREESEL.doc !== S.doc.docId || !ui.sideScroll.contains(ui.tree)) { treeSelClear(); return }
  const shown = new Set(treeRowIds())
  for (const set of [TREESEL.ids, TREESEL.base]) for (const id of [...set]) if (!shown.has(id)) set.delete(id)
  if (!shown.has(TREESEL.anchor)) TREESEL.anchor = null
  treeSelPaint()
}
function treeSelPick(id, range, add) {
  if (TREESEL.doc !== S.doc.docId) { treeSelClear(); TREESEL.doc = S.doc.docId }
  const order = treeRowIds(), to = order.indexOf(id)
  if (range) {
    if (!TREESEL.anchor) TREESEL.anchor = order.includes(S.pageId) ? S.pageId : id // 기준이 없으면 지금 페이지부터
    const from = order.indexOf(TREESEL.anchor)
    TREESEL.ids = new Set(add ? TREESEL.ids : TREESEL.base)
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) TREESEL.ids.add(order[i])
  } else {
    if (!TREESEL.ids.delete(id)) TREESEL.ids.add(id)
    TREESEL.anchor = id
    TREESEL.base = new Set(TREESEL.ids)
  }
  treeSelPaint()
}
/** 사이드바 클릭을 줄보다 먼저 본다(capture): 고르기 클릭이면 페이지를 열지 않고, 보통 클릭이면 고르기를 푼다 */
function onTreeSelClick(e) {
  const node = e.target.closest('.tnode')
  if (!node || e.target.closest('.tw, .ta')) return
  if (S.mode === 'edit' && !e.altKey && (e.ctrlKey || e.metaKey || e.shiftKey) && node.dataset.id && ui.tree.contains(node)) {
    e.preventDefault(); e.stopPropagation()
    if (Date.now() - treeDragEnd > 300) treeSelPick(node.dataset.id, e.shiftKey, e.ctrlKey || e.metaKey)
    return
  }
  treeSelClear()
}
function bindTreeSel() {
  ui.sidebar.addEventListener('click', onTreeSelClick, true)
  ui.scroller.addEventListener('pointerdown', treeSelClear) // 본문을 누르면 푼다
}
/** 고른 페이지들(사이드바에 보이는 차례) */
const treeSelIds = () => treeRowIds().filter((id) => TREESEL.ids.has(id) && pageById(id))
/** ids에서 다른 고른 페이지 아래에 있는 것을 뺀다 */
function treeSelRoots(ids) {
  const set = new Set(ids)
  return ids.filter((id) => pageById(id) && !ancestors(pageById(id)).some((a) => set.has(a.id)))
}
/** 줄 node의 페이지 메뉴를 열 때: 여러 개를 고른 줄이면 고른 페이지 모두의 메뉴를 열고 true. 고르지 않은 줄이면 고르기를 푼다 */
function treeSelMenu(node, anchor) {
  if (!TREESEL.ids.size) return false
  const id = node && ui.tree.contains(node) ? node.dataset.id : ''
  if (!id || !TREESEL.ids.has(id)) { treeSelClear(); return false }
  const ids = treeSelIds()
  if (ids.length < 2) return false
  const fav = ids.every((x) => isFav(pageById(x)))
  openMenu(anchor.getBoundingClientRect(), [
    { section: tt('페이지 {n}개', { n: ids.length }) },
    { label: tt('옮기기'), icon: '↪', hint: tt('다른 페이지 아래로'), action: () => openMovePop(treeSelRoots(ids), node) },
    { label: fav ? tt('즐겨찾기에서 제거') : tt('즐겨찾기에 추가'), icon: fav ? '★' : '☆', action: () => setFavs(ids, !fav) },
    { label: tt('선택 해제'), icon: 'x', hint: 'Esc', action: treeSelClear },
    { label: tt('삭제'), icon: '🗑', danger: true, action: () => deletePages(ids) },
  ], { keyboard: true })
  return true
}
/** 여러 페이지를 휴지통으로. 잠긴 페이지가 있으면 한 번만 묻는다 */
async function deletePages(ids) {
  const locked = ids.filter((id) => pageLocked(pageById(id))).length
  if (locked) {
    const ok = await modal({ title: tt('잠긴 페이지 삭제'),
      body: tt('고른 페이지 가운데 {n}개가 잠겨 있습니다. 모두 휴지통으로 옮길까요? 휴지통에서 복원하면 잠긴 채로 돌아옵니다.', { n: locked }),
      actions: [{ label: tt('취소') }, { label: tt('휴지통으로'), value: true, danger: true }] })
    if (!ok || S.mode !== 'edit') return
  }
  trashPageList(treeSelRoots(ids))
}
