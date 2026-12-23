// ---- 즐겨찾기 ------------------------------------------------------------------
// 페이지의 "fav" 필드(양수 = 즐겨찾기 안에서의 순서)로 문서에 저장한다. 없으면 즐겨찾기가 아니다.
const isFav = (p) => !!p && Number(p.fav) > 0
const favPages = () => { const tplEd = tplEditIds(); return S.doc.pages.filter((p) => isFav(p) && !tplEd.has(p.id)).sort((a, b) => a.fav - b.fav) }
function toggleFav(id) {
  const p = pageById(id)
  if (!p) return
  if (S.mode !== 'edit') { toast(tt('즐겨찾기는 편집 모드에서 바꿀 수 있습니다')); return }
  const c = captureCaret()
  const on = !isFav(p)
  commit(() => { if (on) p.fav = favPages().reduce((m, q) => Math.max(m, q.fav), 0) + 1; else delete p.fav }, { focus: c ? [c.key, c.offset] : null })
  toast(on ? tt('즐겨찾기에 추가했습니다') : tt('즐겨찾기에서 제거했습니다'), 1600)
}
/** 여러 페이지를 즐겨찾기에 더하거나(차례대로 끝에) 뺀다. 실행 취소 한 번 */
function setFavs(ids, on) {
  commit(() => {
    let n = favPages().reduce((m, q) => Math.max(m, q.fav), 0)
    for (const p of ids.map(pageById)) { if (!p || isFav(p) === on) continue; if (on) p.fav = ++n; else delete p.fav }
  })
  toast(on ? tt('즐겨찾기에 추가했습니다') : tt('즐겨찾기에서 제거했습니다'), 1600)
}
/** 즐겨찾기 id를 목록의 k번째 자리(끌기 전 기준) 앞으로 옮긴다. */
function reorderFav(id, k) {
  const ids = favPages().map((p) => p.id), from = ids.indexOf(id)
  if (from < 0 || k === from || k === from + 1) return
  ids.splice(from, 1)
  ids.splice(k > from ? k - 1 : k, 0, id)
  commit(() => ids.forEach((pid, i) => { pageById(pid).fav = i + 1 }))
}
/** 즐겨찾기 줄을 위아래로 끌어 순서를 바꾼다. */
function onFavPointerDown(e) {
  if (S.mode !== 'edit' || e.button !== 0) return
  const node = e.target.closest('.tnode[data-fav]')
  if (!node || e.target.closest('.ta, .tw')) return
  const st = { id: node.dataset.id, x0: e.clientX, y0: e.clientY, started: false, to: -1, line: null }
  const move = (ev) => {
    if (!st.started) {
      if (Math.hypot(ev.clientX - st.x0, ev.clientY - st.y0) < 5) return
      st.started = true
      st.line = h('div', { class: 'drop-line' })
      document.body.append(st.line)
      document.body.classList.add('block-dragging')
      closeMenu()
    }
    const rows = $$('.tnode[data-fav]', ui.sideScroll)
    let k = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2 })
    if (k < 0) k = rows.length
    st.to = k
    const ref = (rows[k] || rows[rows.length - 1]).getBoundingClientRect()
    Object.assign(st.line.style, { top: (k < rows.length ? ref.top - 2 : ref.bottom - 2) + 'px', left: ref.left + 24 + 'px', width: Math.max(30, ref.width - 24) + 'px' })
  }
  const done = (ok) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('keydown', key, true)
    if (!st.started) return
    treeDragEnd = Date.now()
    st.line.remove()
    document.body.classList.remove('block-dragging')
    if (ok && st.to >= 0) reorderFav(st.id, st.to)
  }
  const up = () => done(true)
  const cancel = () => done(false)
  const key = (ev) => { if (ev.key === 'Escape' && st.started) { ev.preventDefault(); ev.stopPropagation(); done(false) } }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
  window.addEventListener('keydown', key, true)
}
/** 사이드바 항목을 오른쪽 클릭하면 페이지 메뉴. 보기 모드에서는 문서를 바꾸지 않는 항목만. */
function onSideContext(e) {
  const node = e.target.closest('.tnode')
  const id = node && node.dataset.id
  if (!id || !pageById(id)) return
  e.preventDefault()
  const at = { getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0, height: 0 }) }
  if (!treeSelMenu(node, at)) openPageMenu(id, at)
}
function bindSideEvents() {
  ui.sideScroll.addEventListener('pointerdown', onFavPointerDown)
  ui.sidebar.addEventListener('contextmenu', onSideContext)
  window.addEventListener('storage', (e) => { if (e.key === THEME_KEY) applyTheme() })
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme)
}

