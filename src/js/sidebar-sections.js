// ---- 사이드바 구획: 즐겨찾기 · 최근 · 페이지 -------------------------------------------------
// 노션 사이드바처럼 구획마다 머리 줄이 있다. 머리를 누르면 구획을 접고 펴고(Alt+클릭이면 안의 페이지까지 모두), 마우스를 올리면 오른쪽에
// 모두 접기/펼치기(페이지 · 즐겨찾기: 펼친 줄이 있으면 접기, 없으면 펼치기 — 옵시디언 탐색기 머리처럼) · ↗(라이브러리에서 열기) · •••(구획 메뉴) ·
// +(페이지 구획: 새 페이지)가 나온다. 최근 구획의 줄은 펼치지 않으므로 모두 접기/펼치기가 없다. 구획 메뉴는 정렬(페이지 구획: 수동 · 최근 편집),
// 표시 개수(넘치면 "더 보기" 줄이 라이브러리로 간다), 위로 · 아래로 이동, 사이드바에서 숨기기. 숨긴 구획은 라이브러리에서 다시 추가한다.
// 구획 설정과 접힘은 문서가 아니라 이 브라우저에 기억한다(사람마다 다른 사이드바 — 파일은 바뀌지 않는다).
const SIDE_SECS = ['fav', 'recent', 'pages']
const SIDE_SEC_KEY = 'offidia:side-secs' // { order: ['pages', 'fav', 'recent'], hide: { recent: true }, show: { pages: 10 }, sort: { pages: 'edited' } }
const SIDE_FOLD_KEY = 'offidia:side-fold' // { fav: true, recent: true, pages: true } = 접힘
const SIDE_SHOW_DEFAULT = { fav: 0, recent: 5, pages: 0 } // 0 = 모두
const SIDE_SHOW_CHOICES = [5, 10, 15, 20, 0]
const sideSecName = (key) => (key === 'fav' ? tt('즐겨찾기') : key === 'recent' ? tt('최근') : tt('페이지'))
const sideObj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
function sideSecs() {
  const v = sideObj(lsGet(SIDE_SEC_KEY, null))
  const order = (Array.isArray(v.order) ? v.order : []).filter((k, i, a) => SIDE_SECS.includes(k) && a.indexOf(k) === i)
  for (const k of SIDE_SECS) if (!order.includes(k)) order.push(k)
  return { order, hide: { ...sideObj(v.hide) }, show: { ...sideObj(v.show) }, sort: { ...sideObj(v.sort) } }
}
/** 구획 설정을 고친다: fn이 받은 설정을 바꾸면 기본값과 같은 것은 빼고 적는다(모두 기본이면 지운다). */
function setSideSecs(fn) {
  const c = sideSecs()
  fn(c)
  const out = {}
  if (c.order.join() !== SIDE_SECS.join()) out.order = c.order
  for (const k of ['hide', 'show', 'sort']) {
    const o = Object.fromEntries(Object.entries(c[k]).filter(([, v]) => v != null && v !== false))
    if (Object.keys(o).length) out[k] = o
  }
  lsSet(SIDE_SEC_KEY, Object.keys(out).length ? out : null)
}
const sideShow = (key, c = sideSecs()) => { const n = c.show[key]; return Number.isInteger(n) && n >= 0 ? n : SIDE_SHOW_DEFAULT[key] }
const sideSort = (c = sideSecs()) => (c.sort.pages === 'edited' ? 'edited' : 'manual')
const sideFolds = () => sideObj(lsGet(SIDE_FOLD_KEY, {}))
/** 최근 구획의 페이지: 지금 페이지 · 행 템플릿 · 템플릿 편집용 페이지는 빼고 최근에 본 차례로 */
function sideRecentPages() {
  const tplEd = tplEditIds()
  return recentIds().filter((id) => id !== S.pageId && !(pageById(id) || {}).tpl && !tplEd.has(id)).map(pageById)
}
/** 구획이 사이드바에 보일 것이 있는가(즐겨찾기 · 최근은 비면 머리째 숨는다) */
const sideSecHasRows = (key) => (key === 'fav' ? favPages().length > 0 : key === 'recent' ? sideRecentPages().length > 0 : true)

/** 구획 상자: 머리 줄과 그 아래 줄들을 담는다. 접기 움직임(moTreeFold)이 잡는 뿌리라 한 번 만들어 계속 쓴다 */
function sideSecBox(key) {
  return h('div', { class: 'side-sec' + (key === 'pages' ? '' : ' side-top'), dataset: { sec: key } })
}
/** 구획 머리 줄: 이름(+접힘 화살표) · 마우스를 올리면 나오는 단추들 */
function sideHead(key) {
  const shut = !!sideFolds()[key], fs = sideFoldState(key)
  const btn = (icon, title, fn, cls) => h('button', { type: 'button', class: cls, title, 'aria-label': title, 'aria-haspopup': cls === 'sl-menu' ? 'menu' : null,
    onclick: (e) => { e.stopPropagation(); fn(e.currentTarget) } }, typeof icon === 'string' ? svgIcon(icon) : icon)
  return h('div', { class: 'side-label', dataset: { sec: key }, onclick: (e) => toggleSideFold(key, e.currentTarget, deepFold(e)) },
    h('button', { type: 'button', class: 'sl-name', 'aria-expanded': String(!shut), title: shut ? tt('펼치기') : tt('접기') },
      sideSecName(key), h('span', { class: 'fold' + (shut ? ' shut' : '') }, svgIcon('chevron-down'))),
    h('span', { class: 'sl-a' },
      (fs.can || fs.any) && btn(fs.any ? svgIcon('chevrons-down-up') : svgIcon('chevrons-up-down'), fs.any ? tt('모두 접기') : tt('모두 펼치기'), () => toggleSideAll(key), 'sl-fold-all'),
      btn('arrow-up-right', tt('라이브러리에서 열기'), () => openLibrary(key)),
      btn('ellipsis', tt('구획 메뉴'), (b) => openSideSecMenu(key, b), 'sl-menu'),
      key === 'pages' && btn('plus', tt('새 페이지'), () => sideNewPage(), 'edit-only')))
}
/** 표시 개수를 넘어 감춘 줄이 있을 때 구획 끝에 서는 줄: 누르면 라이브러리에서 그 구획을 모두 본다 */
function sideMore(key, n) {
  return h('div', { class: 'side-more', role: 'button', tabindex: '0', title: tt('라이브러리에서 모두 보기'),
    onclick: () => openLibrary(key), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLibrary(key) } } },
  h('span', { class: 'tw' }), h('span', { class: 'ti' }, svgIcon('ellipsis')), h('span', { class: 'tt' }, tt('{n}개 더 보기', { n })))
}
/** 구획 머리를 누르면 구획을 접고 편다. deep(Alt+클릭)이면 안의 페이지까지 함께: 펼 때는 모두 펼치고 접을 때는 모두 접는다 */
function toggleSideFold(key, anchor, deep = false) {
  const f = sideFolds(), open = !!f[key]
  if (open) delete f[key]; else f[key] = true
  lsSet(SIDE_FOLD_KEY, Object.keys(f).length ? f : null)
  if (deep && key === 'pages') { setTreeExpandedAll(open); moTreeFold(anchor, () => renderTree(false)); return }
  if (deep && key === 'fav' && favOpen) { foldDeep(favOpen, favPages(), favKidsMap(), open); saveFavOpen() }
  moTreeFold(anchor, renderSideSecs)
}
/** 구획 안 줄들의 펼침: can = 모두 펼치기로 펼 줄이 있다(하위 페이지가 있는 줄 · 보기가 있는 데이터베이스), any = 지금 펼친 줄이 있다.
 *  머리의 모두 접기/펼치기 단추가 쓴다. 최근 구획의 줄은 펼치지 않는다 */
function sideFoldState(key) {
  if (key === 'pages') {
    const kids = treeKids(), pages = treePages()
    const has = (p) => (p.db ? p.db.views.length > 0 : kids.has(p.id))
    return { can: pages.some(has), any: pages.some((p) => S.expanded.has(p.id) && has(p)) }
  }
  if (key !== 'fav' || !favOpen) return { can: false, any: false }
  const kidsOf = favKidsMap(), seen = new Set()
  let can = false, any = false
  const walk = (list) => {
    for (const p of list) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
      const k = kidsOf(p)
      const has = p.db ? p.db.views.length > 0 : k.length > 0
      if (has) can = true
      if (has && favOpen.has(p.id)) any = true
      walk(k)
    }
  }
  walk(favPages())
  return { can, any }
}
/** 머리의 모두 접기/펼치기: 펼친 줄이 있으면 모두 접고, 없으면 모두 편다(접힌 구획이면 구획도 편다). 데이터베이스는 보기 줄을 편다 */
function toggleSideAll(key) {
  const open = !sideFoldState(key).any
  const f = sideFolds()
  if (open && f[key]) { delete f[key]; lsSet(SIDE_FOLD_KEY, Object.keys(f).length ? f : null) }
  const focused = document.activeElement?.closest?.(`.side-label[data-sec="${key}"] .sl-fold-all`)
  if (key === 'pages') { setTreeExpandedAll(open); renderTree(false) } // 많을 수 있어 움직임 없이
  else {
    if (open) foldDeep(favOpen, favPages(), favKidsMap(), true); else favOpen.clear()
    saveFavOpen()
    renderSideSecs()
  }
  if (focused) $(`.side-label[data-sec="${key}"] .sl-fold-all`, ui.sideScroll)?.focus() // 다시 그린 머리의 같은 단추로
}
/** 페이지 구획 머리의 +: 최상위에 새 페이지(보기 모드면 편집 모드로 들어가서). 접혀 있으면 편다 */
async function sideNewPage() {
  if (S.mode !== 'edit') await enterEdit()
  if (S.mode !== 'edit') return
  const f = sideFolds()
  if (f.pages) { delete f.pages; lsSet(SIDE_FOLD_KEY, Object.keys(f).length ? f : null) }
  if (sideNarrow()) setSideHidden(true)
  addPage(null)
}
function moveSideSec(key, d) {
  setSideSecs((c) => {
    const shown = c.order.filter((k) => !c.hide[k] && sideSecHasRows(k)) // 보이는 구획 사이에서 한 칸
    const other = shown[shown.indexOf(key) + d]
    if (!other) return
    c.order.splice(c.order.indexOf(key), 1)
    c.order.splice(c.order.indexOf(other) + (d > 0 ? 1 : 0), 0, key)
  })
  renderSideSecs()
}
function setSideSecHidden(key, hidden) {
  setSideSecs((c) => { c.hide[key] = hidden || null })
  renderSideSecs()
}
function hideSideSec(key) {
  setSideSecHidden(key, true)
  toastAction(tt('“{name}” 구획을 사이드바에서 숨겼습니다. 라이브러리에서 다시 추가할 수 있습니다.', { name: sideSecName(key) }), tt('되돌리기'), () => setSideSecHidden(key, false))
}
const sideShowLabel = (n) => (n ? tt('{n}개', { n }) : tt('모두'))
/** 구획 메뉴(•••). 정렬 · 표시는 같은 자리에 고르기 메뉴를 다시 연다 */
function openSideSecMenu(key, anchor) {
  const rect = anchor.getBoundingClientRect()
  const c = sideSecs(), shown = c.order.filter((k) => !c.hide[k] && sideSecHasRows(k)), i = shown.indexOf(key)
  // 메뉴가 떠 있는 동안 머리 줄을 켜 둔다(고르기 메뉴로 바뀌어도 · 머리 줄을 다시 그렸으면 새 단추에)
  const btn = () => $(`.side-label[data-sec="${key}"] .sl-menu`, ui.sideScroll)
  const sub = (items) => {
    const m = openMenu(rect, items, { keyboard: true, cls: 'side-sec-menu', onClose: () => { const b = btn(); if (b) b.setAttribute('aria-expanded', 'false') } })
    const b = m && btn()
    if (b) b.setAttribute('aria-expanded', 'true')
  }
  const sorts = [['manual', tt('수동')], ['edited', tt('최근 편집')]]
  const sortMenu = () => sub(sorts.map(([v, label]) => ({ label, checked: sideSort() === v,
    action: () => { setSideSecs((s) => { s.sort.pages = v === 'manual' ? null : v }); renderTree() } })))
  const showMenu = () => sub(SIDE_SHOW_CHOICES.map((n) => ({ label: sideShowLabel(n), checked: sideShow(key) === n,
    action: () => { setSideSecs((s) => { s.show[key] = n === SIDE_SHOW_DEFAULT[key] ? null : n }); renderTree() } })))
  sub([
    key === 'pages' && { label: tt('정렬'), icon: 'arrow-up-down', hint: sorts.find(([v]) => v === sideSort(c))[1], action: sortMenu },
    { label: tt('표시', null, 'count'), icon: 'list', hint: sideShowLabel(sideShow(key, c)), action: showMenu },
    { label: tt('위로 이동'), icon: 'arrow-up', off: i <= 0, action: () => moveSideSec(key, -1) },
    { label: tt('아래로 이동'), icon: 'arrow-down', off: i < 0 || i >= shown.length - 1, action: () => moveSideSec(key, 1) },
    { label: tt('사이드바에서 숨기기'), icon: 'eye-off', action: () => hideSideSec(key) },
  ].filter(Boolean))
}

// ---- 그리기 ---------------------------------------------------------------------------------------
const favOpenKey = () => 'offidia:fav-open:' + S.doc.docId
let favOpen = null // 즐겨찾기 · 최근 구획 안에서 펼친 페이지
const saveFavOpen = () => lsSet(favOpenKey(), favOpen.size ? [...favOpen] : null)
const favKidsOf = (p) => (p.db ? [] : childPages(p.id)) // 데이터베이스는 행 대신 보기를 펼친다(트리와 같게)
/** favKidsOf와 같되 부모 → 자식 표를 한 번 만들어 쓴다(하위를 모두 도는 곳: childPages를 줄마다 부르면 페이지 수의 제곱) */
function favKidsMap() {
  const m = new Map()
  for (const p of S.doc.pages) { const k = p.parent || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(p) }
  return (p) => (p.db ? [] : m.get(p.id) || [])
}
/** 구획들을 다시 그린다: 즐겨찾기 · 최근은 줄을 새로 만들고, 페이지 구획은 머리만 바꾸고 트리(renderTree가 그린다)를 붙이거나 뗀다.
 *  renderTree 끝에서, 그리고 구획을 접고 펴거나 설정을 바꿀 때 부른다. */
function renderSideSecs() {
  if (!ui.sideScroll) return
  if (!favOpen || favOpen.doc !== S.doc.docId) { favOpen = new Set(lsGet(favOpenKey(), [])); favOpen.doc = S.doc.docId }
  const c = sideSecs(), fold = sideFolds()
  const node = (out, p, depth, top) => {
    const views = p.db ? p.db.views : null, kids = favKidsOf(p)
    const has = top !== null && (views ? views.length : kids.length) > 0, open = has && favOpen.has(p.id)
    out.push(h('div', { class: 'tnode' + (p.id === S.pageId && !(views && open) ? ' on' : ''), style: `--d:${depth}`, dataset: top ? { id: p.id, fav: '1' } : { id: p.id },
      onclick: () => { if (Date.now() - treeDragEnd > 300) go(p.id) } },
      h('span', { class: 'tw' + (open ? ' open' : ''), onclick: (e) => {
        if (!has) return
        e.stopPropagation()
        const opening = !favOpen.has(p.id)
        if (opening) favOpen.add(p.id); else favOpen.delete(p.id)
        if (deepFold(e)) foldDeep(favOpen, kids, favKidsMap(), opening) // Alt+클릭: 그 아래까지 함께
        saveFavOpen()
        moTreeFold(e.currentTarget.parentElement, renderSideSecs)
      } }, has ? svgIcon('chevron-right') : ''),
      h('span', { class: 'ti' }, pageIcon(p)),
      h('span', { class: 'tt' }, p.title || tt('제목 없음')),
      h('span', { class: 'ta' },
        h('button', { title: tt('페이지 메뉴'), onclick: (e) => { e.stopPropagation(); openPageMenu(p.id, e.currentTarget) } }, svgIcon('ellipsis')))))
    if (open && views) out.push(...treeViewRows(p, depth + 1))
    else if (open && depth < 12) for (const k of kids) node(out, k, depth + 1, false)
  }
  const shown = []
  for (const key of c.order) {
    if (c.hide[key]) continue
    const box = ui.sideSec[key]
    if (key === 'pages') {
      const head = sideHead('pages'), old = box.firstElementChild
      if (old && old.matches('.side-label')) old.replaceWith(head); else box.prepend(head)
      // 트리는 그 자리에 두고 붙이거나 떼기만 한다(접기 움직임 상자 안에 있으면 그대로)
      if (fold.pages) { if (ui.tree.parentNode === box) ui.tree.remove() } else if (!box.contains(ui.tree)) box.append(ui.tree)
      shown.push(box)
      continue
    }
    const all = key === 'fav' ? favPages() : sideRecentPages()
    if (!all.length) continue
    const n = sideShow(key, c), list = n ? all.slice(0, n) : all, out = [sideHead(key)]
    if (!fold[key]) {
      for (const p of list) node(out, p, 0, key === 'fav' ? true : null)
      if (list.length < all.length) out.push(sideMore(key, all.length - list.length))
    }
    box.replaceChildren(...out)
    shown.push(box)
  }
  const sc = ui.sideScroll, top = sc.scrollTop
  if (shown.length !== sc.children.length || shown.some((b, i) => sc.children[i] !== b)) sc.replaceChildren(...shown)
  sc.scrollTop = top
  if (ui.favBtn) {
    const on = isFav(curPage())
    ui.favBtn.classList.toggle('on', on)
    ui.favBtn.title = on ? tt('즐겨찾기에서 제거') : tt('즐겨찾기에 추가')
  }
  treeSelSync() // 고른 페이지 줄(tree-select.js)
}
