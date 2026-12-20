// ---- 사이드바 트리 ----------------------------------------------------------
const expandKey = () => 'offidia:expanded:' + S.doc.docId
function expandAncestors(id) {
  const p = pageById(id)
  if (!p) return
  for (const a of ancestors(p)) S.expanded.add(a.id)
}
function toggleExpand(id, anchor) {
  if (S.expanded.has(id)) S.expanded.delete(id); else S.expanded.add(id)
  lsSet(expandKey(), [...S.expanded])
  if (anchor) moTreeFold(anchor, () => renderTree(false))
  else renderTree()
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
function renderTree(animate = true) {
  const mo = animate ? moTreeBefore() : null // 움직임: 줄들의 이전 자리
  ui.tree.textContent = ''
  const kids = treeKids()
  const cur = curPage(), curDb = cur && cur.parent && dbPageOf(cur.parent) ? cur.parent : null
  // 페이지 구획의 정렬(수동 · 최근 편집)과 표시 개수는 최상위 줄에만 든다(노션처럼). 넘치는 것은 "더 보기"로 라이브러리에서
  const secs = sideSecs(), limit = sideShow('pages', secs)
  let top = kids.get('') || []
  if (sideSort(secs) === 'edited') top = [...top].sort((a, b) => pageStamp(b) - pageStamp(a))
  const more = limit && top.length > limit ? top.length - limit : 0
  if (more) top = top.slice(0, limit)
  const walk = (key, depth) => {
    for (const p of key ? kids.get(key) || [] : top) {
      // 데이터베이스는 행 대신 보기를 펼친다(노션 사이드바처럼). 보기가 보이면 지금 표시는 데이터베이스 줄이 아니라 지금 보기 줄에
      const views = p.db ? p.db.views : null, has = views ? views.length > 0 : kids.has(p.id), open = S.expanded.has(p.id)
      const on = (p.id === S.pageId && !(views && has && open)) || p.id === curDb
      ui.tree.append(h('div', { class: 'tnode' + (on ? ' on' : ''), style: `--d:${depth}`, dataset: { id: p.id },
        onclick: () => { if (Date.now() - treeDragEnd > 300) go(p.id) } },
        h('span', { class: 'tw' + (open ? ' open' : ''), onclick: (e) => { e.stopPropagation(); if (has) toggleExpand(p.id, e.currentTarget.parentElement) } }, has ? svgIcon('chevron-right') : ''),
        h('span', { class: p.icon ? 'ti' : 'ti default-icon' }, pageIcon(p)),
        h('span', { class: 'tt' }, p.title || tt('제목 없음')),
        h('span', { class: 'ta' },
          h('button', { class: 'edit-only', title: tt('하위 페이지 추가'), onclick: (e) => { e.stopPropagation(); addPage(p.id) } }, svgIcon('plus')),
          h('button', { title: tt('페이지 메뉴'), onclick: (e) => { e.stopPropagation(); openPageMenu(p.id, e.currentTarget) } }, svgIcon('ellipsis')))))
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

