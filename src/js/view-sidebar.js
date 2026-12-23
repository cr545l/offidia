// ---- 사이드바 트리 ----------------------------------------------------------
const expandKey = () => 'offidia:expanded:' + S.doc.docId
function expandAncestors(id) {
  const p = pageById(id)
  if (!p) return
  for (const a of ancestors(p)) S.expanded.add(a.id)
}
/** 펼침 화살표를 Alt(맥은 ⌥)를 누른 채 누르면 그 아래까지 한꺼번에 펼치거나 접는다(크롬 개발자 도구 · 맥 Finder의 관례).
 *  Ctrl+클릭은 쓰지 않는다: 보통 여러 개 고르기 · 새 탭에 쓰고, 맥에서는 오른쪽 클릭이다.
 *  구획 머리(페이지 · 즐겨찾기)에서도 같다(sidebar-sections.js toggleSideFold) */
const deepFold = (e) => !!(e && e.altKey)
/** 펼침 집합 set에서 list와 그 아래 줄을 모두 펼치거나(open) 모두 접는다. kidsOf(p) = 사이드바에서 p 아래에 서는 줄들.
 *  데이터베이스는 보기가 있으면 편다(행 대신 보기 줄이 나온다 — kidsOf는 빈 목록). 누른 줄 자신은 부르는 쪽이 따로 편다 */
function foldDeep(set, list, kidsOf, open) {
  const seen = new Set()
  const walk = (rows) => {
    for (const q of rows) {
      if (seen.has(q.id)) continue
      seen.add(q.id)
      const kids = kidsOf(q)
      if (!open) set.delete(q.id)
      else if (q.db ? q.db.views.length > 0 : kids.length > 0) set.add(q.id)
      walk(kids)
    }
  }
  walk(list)
}
const treeKidsOf = (kids) => (q) => kids.get(q.id) || []
/** deep: 그 아래 페이지까지 함께 펼치거나 접는다(Alt+클릭) */
function toggleExpand(id, anchor, deep = false) {
  const open = !S.expanded.has(id)
  if (open) S.expanded.add(id); else S.expanded.delete(id)
  if (deep) { const kids = treeKids(); foldDeep(S.expanded, kids.get(id) || [], treeKidsOf(kids), open) }
  lsSet(expandKey(), [...S.expanded])
  if (anchor) moTreeFold(anchor, () => renderTree(false))
  else renderTree()
}
/** 트리 전체를 펼치거나 접는다(페이지 구획 머리를 Alt+클릭). 그리기는 부르는 쪽이 한다 */
function setTreeExpandedAll(open) {
  if (!open) S.expanded.clear()
  else { const kids = treeKids(); foldDeep(S.expanded, kids.get('') || [], treeKidsOf(kids), true) }
  lsSet(expandKey(), [...S.expanded])
}
/** 사이드바 트리에 서는 페이지들: 부모 id(최상위는 '') → 자식 목록(문서 차례). 데이터베이스의 행과 템플릿 편집용 페이지는 빠진다. */
function treeKids() {
  const dbIds = new Set(S.doc.pages.filter((p) => p.db).map((p) => p.id))
  const kids = new Map()
  for (const p of S.doc.pages) {
    if (dbIds.has(p.parent)) continue // 데이터베이스의 행은 데이터베이스 안에서 보인다
    if (p.tplEdit && tplById(p.tplEdit)) continue // 템플릿 편집용 페이지는 트리에 넣지 않는다(하위 페이지도 함께 빠진다)
    const k = p.parent || ''
    if (!kids.has(k)) kids.set(k, [])
    kids.get(k).push(p)
  }
  return kids
}
/** 트리의 페이지를 위에서 아래로 모두 펼친 차례(접힘과 상관없이). 라이브러리의 페이지 탭이 쓴다 */
function treePages() {
  const kids = treeKids(), out = [], seen = new Set()
  const walk = (key) => { for (const p of kids.get(key) || []) { if (seen.has(p.id)) continue; seen.add(p.id); out.push(p); walk(p.id) } }
  walk('')
  return out
}
const pageStamp = (p) => Date.parse(p.updated || p.created) || 0
/** 페이지 구획에 서는 최상위 줄. 정렬(수동 · 최근 편집)과 표시 개수는 최상위 줄에만 든다(노션처럼).
 *  more = 표시 개수를 넘어 감춘 줄 수("더 보기"로 라이브러리에서 본다) */
function treeTopRows(kids = treeKids(), secs = sideSecs()) {
  const limit = sideShow('pages', secs)
  let top = kids.get('') || []
  if (sideSort(secs) === 'edited') top = [...top].sort((a, b) => pageStamp(b) - pageStamp(a))
  const more = limit && top.length > limit ? top.length - limit : 0
  return { top: more ? top.slice(0, limit) : top, more }
}
function renderTree(animate = true) {
  const mo = animate ? moTreeBefore() : null // 움직임: 줄들의 이전 자리
  ui.tree.textContent = ''
  const kids = treeKids()
  const cur = curPage(), curDb = cur && cur.parent && dbPageOf(cur.parent) ? cur.parent : null
  const { top, more } = treeTopRows(kids)
  const walk = (key, depth) => {
    for (const p of key ? kids.get(key) || [] : top) {
      // 데이터베이스는 행 대신 보기를 펼친다(노션 사이드바처럼). 보기가 보이면 지금 표시는 데이터베이스 줄이 아니라 지금 보기 줄에
      const views = p.db ? p.db.views : null, has = views ? views.length > 0 : kids.has(p.id), open = S.expanded.has(p.id)
      const on = (p.id === S.pageId && !(views && has && open)) || p.id === curDb
      ui.tree.append(h('div', { class: 'tnode' + (on ? ' on' : ''), style: `--d:${depth}`, dataset: { id: p.id },
        onclick: () => { if (Date.now() - treeDragEnd > 300) go(p.id) } },
        h('span', { class: 'tw' + (open ? ' open' : ''), onclick: (e) => { e.stopPropagation(); if (has) toggleExpand(p.id, e.currentTarget.parentElement, deepFold(e)) } }, has ? svgIcon('chevron-right') : ''),
        h('span', { class: p.icon ? 'ti' : 'ti default-icon' }, pageIcon(p)),
        h('span', { class: 'tt' }, p.title || tt('제목 없음')),
        h('span', { class: 'ta' },
          h('button', { class: 'edit-only', title: tt('하위 페이지 추가'), onclick: (e) => { e.stopPropagation(); addPage(p.id) } }, svgIcon('plus')),
          h('button', { title: tt('페이지 메뉴'), onclick: (e) => { e.stopPropagation(); if (!treeSelMenu(e.currentTarget.closest('.tnode'), e.currentTarget)) openPageMenu(p.id, e.currentTarget) } }, svgIcon('ellipsis')))))
      if (has && open) { if (views) ui.tree.append(...treeViewRows(p, depth + 1)); else walk(p.id, depth + 1) }
    }
  }
  walk('', 0)
  if (more) ui.tree.append(sideMore('pages', more))
  renderSideSecs()
  markReminderTree()
  moTreeAfter(mo)
}
/** 데이터베이스 p의 보기 줄들. 누르면 그 데이터베이스를 그 보기로 연다. 그 데이터베이스를 보고 있으면 지금 보기 줄이 켜진다.
 *  페이지가 아니므로 data-id가 없다(끌기 · 페이지 메뉴 · 알림 점의 대상이 아니다) */
function treeViewRows(p, depth) {
  const cur = p.id === S.pageId ? activeView(p) : null
  return p.db.views.map((v) => h('div', { class: 'tnode tview' + (v === cur ? ' on' : ''), style: `--d:${depth}`, dataset: { db: p.id, view: v.id },
    onclick: () => openDbView(p.id, v.id) },
    h('span', { class: 'tw' }),
    h('span', { class: 'ti' }, h('span', { class: 'tv-dot' })),
    h('span', { class: 'tt' }, v.name || viewTypeLabel(v))))
}
/** 데이터베이스를 그 보기로 연다(사이드바의 보기 줄). 이미 보고 있으면 탭만 바꾼다 */
function openDbView(dbId, viewId) {
  if (!dbPageOf(dbId)) return
  DBUI.view.set(dbId, viewId)
  if (S.pageId !== dbId) go(dbId)
  else refreshDb(dbId) // 표시는 refreshDb가 markTreeViews로 맞춘다
}
/** 데이터베이스 화면에서 탭을 바꾸면 사이드바의 보기 줄 표시도 따라간다(다시 그리지 않고 표시만) */
function markTreeViews() {
  for (const row of $$('.tnode.tview', ui.sidebar)) {
    const d = row.dataset.db === S.pageId ? dbPageOf(row.dataset.db) : null
    row.classList.toggle('on', !!d && activeView(d).id === row.dataset.view)
  }
}
/** 명령 "사이드바에서 지금 페이지 찾기"(Ctrl+P에서 > — 옵시디언 명령 팔레트의 Reveal current file in navigation):
 *  사이드바가 닫혀 있으면 열고, 지금 페이지의 줄이 보이게 조상과 구획을 펴고, 화면 밖이면 그 줄을 가운데로 스크롤해 잠깐 깜빡인다. 데이터베이스의 행(과 그 아래)은 트리에 없으니 그 데이터베이스 줄을 찾는다.
 *  줄이 표시 개수로 감춰졌거나 페이지 구획을 숨겼으면 라이브러리의 페이지 탭에서 그 줄을 보인다("더 보기"와 같은 길) */
function revealCurPage() {
  const cur = pageById(S.pageId), kids = treeKids()
  const chain = cur ? [...ancestors(cur), cur] : []
  let target = null
  for (const q of chain) {
    if (q.tplEdit && tplById(q.tplEdit)) { target = null; break } // 템플릿 편집용 페이지(와 그 아래)는 트리에 없다
    if (dbPageOf(q.parent)) break // 데이터베이스의 행: 트리에는 그 데이터베이스까지
    target = q
  }
  if (!target || !(kids.get('') || []).includes(chain[0])) { toast(tt('지금 페이지는 사이드바의 페이지 목록에 없습니다')); return }
  const secs = sideSecs()
  if (secs.hide.pages || !treeTopRows(kids, secs).top.includes(chain[0])) { openLibrary('pages', target.id); return }
  if (document.body.classList.contains('side-hidden') && !sidePeeking()) setSideHidden(false) // 좁은 창이면 본문 위에 덮어 연다
  const f = sideFolds()
  if (f.pages) { delete f.pages; lsSet(SIDE_FOLD_KEY, Object.keys(f).length ? f : null) }
  for (const a of ancestors(target)) S.expanded.add(a.id)
  lsSet(expandKey(), [...S.expanded])
  renderTree(false) // 움직임 없이: 줄 자리를 바로 재서 스크롤한다
  // 데이터베이스를 펼쳐 둔 채 보고 있으면 표시는 지금 보기 줄에 있다
  const row = (target === cur && $('.tnode.tview.on', ui.tree)) || $(`.tnode[data-id="${CSS.escape(target.id)}"]`, ui.tree)
  if (!row) return
  const sc = ui.sideScroll, r = row.getBoundingClientRect(), b = sc.getBoundingClientRect()
  if (r.top < b.top || r.bottom > b.bottom) sc.scrollTo({ top: sc.scrollTop + r.top - b.top - (sc.clientHeight - r.height) / 2, behavior: moOn() ? 'smooth' : 'instant' })
  row.classList.remove('flash')
  void row.offsetWidth // 이어 누르면 깜빡임을 처음부터
  row.classList.add('flash')
  setTimeout(() => row.classList.remove('flash'), 1400)
}
const pageIcon = (p) => iconNode(p.icon || defaultPageIcon(p))
function renderCrumbs() {
  const p = curPage()
  ui.crumbs.textContent = ''
  const trail = [...ancestors(p), p]
  trail.forEach((q, i) => {
    if (i) ui.crumbs.append(h('span', { class: 'sep' }, '/'))
    ui.crumbs.append(h('a', { href: '#p/' + q.id }, q.icon ? [iconNode(q.icon), ' '] : null, q.title || tt('제목 없음')))
  })
}

