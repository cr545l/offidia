// ---- 행 추가·삭제·복제·순서 ------------------------------------------------------------
function insertRowPage(dbId, row, afterId = null, options) {
  const pages = S.doc.pages
  let at
  if (afterId) at = pages.findIndex((p) => p.id === afterId) + 1
  else { const desc = pageDescendants(dbId); at = pages.indexOf(desc.length ? desc[desc.length - 1] : pageById(dbId)) + 1 }
  pages.splice(at, 0, row)
  const dbp = dbPageOf(dbId)
  if (dbp) afterRowInsert(dbp, row, options)
}
/** 새 행. 보기의 단순 필터(같음·포함·체크됨)는 값으로 채워 새 행이 바로 보이게 한다.
 *  preset: 반드시 넣을 값(누른 그룹·날짜). soft: 템플릿·필터가 정하지 않았을 때만 넣을 값(보기의 기본 날짜). */
function addRow(dbId, viewId, { preset = {}, soft = null, edit = false, open = false, tpl = null } = {}) {
  const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId)
  if (!dbp) return null
  const row = newRowPage(dbId)
  templateForNewRow(dbp, row, tpl)
  fillRowFromFilters(dbp, view, row)
  Object.assign(row.props, preset)
  if (soft) for (const [k, v] of Object.entries(soft)) if (row.props[k] == null) row.props[k] = v
  if (DBUI.query.get(dbId)) { DBUI.query.delete(dbId) }
  loadKeep(row.id) // 불러오기 제한 밖(맨 끝)이어도 바로 보이게
  dbCommit(() => { insertRowPage(dbId, row); layTabLink(dbId, viewId, row); autoOnAdd(dbId, row) }) // 레이아웃 탭의 보기에서 만들면 그 행과 잇는다
  // 표는 새 행의 제목 칸을, 칸이 없는 보기(보드·갤러리·목록)는 새 행 페이지를 연다
  if (open || (edit && !startCellEdit(dbId, row.id, 'title'))) openRow(row.id, { dbId, viewId, focusTitle: true })
  return row
}
/** 보기의 단순 필터(같음·포함·체크됨)를 행의 값으로 채운다: 새로 들어온 행이 그 보기에 바로 보이게. "또는"으로 묶인 조건은 채우지 않는다. */
function fillRowFromFilters(dbp, view, row) {
  for (const f of view ? filterAndConds(view) : []) {
    const p = propById(dbp, f.prop)
    if (!p || !f.value && !NO_VALUE_OPS.has(f.op)) continue
    if (f.op === 'is' && (p.type === 'select' || p.type === 'status')) { const ov = str(f.value).startsWith('g:') ? boardColValue(p, f.value) : f.value; if (ov) row.props[p.id] = ov }
    else if (f.op === 'has' && (p.type === 'multi_select' || p.type === 'person')) { const val = filterPersonVal(p, f.value); if (val) row.props[p.id] = [val] } // 나로 거른 보기: 새 행의 담당자는 나
    else if (f.op === 'checked' && p.type === 'checkbox') row.props[p.id] = true
    else if (f.op === 'is' && p.type === 'date') row.props[p.id] = isRelDate(f.value) ? relDateYmd(f.value) : f.value
    else if ((f.op === 'is' || f.op === 'contains') && (p.type === 'text' || p.type === 'url' || p.type === 'email' || p.type === 'phone')) row.props[p.id] = String(f.value)
  }
}
/** 보기 막대에서 만드는 새 행의 맥락 기본값: 캘린더·타임라인은 오늘 날짜(그래야 그 보기에 바로 보인다). */
function barPreset(dbId, viewId) {
  const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId)
  const dp = dbp && view && (view.type === 'calendar' || view.type === 'timeline') ? propById(dbp, view.date) : null
  return dp && dp.type === 'date' ? { [dp.id]: ymd(new Date()) } : {}
}
function newRowFromBar(dbId, viewId) {
  const view = viewOf(dbId, viewId)
  if (view && newRowExtra(dbId, viewId, view)) return null
  if (view && view.type === 'calendar') { const dp = propById(dbPageOf(dbId), view.date); return addRow(dbId, viewId, { preset: dp ? { [dp.id]: ymd(new Date()) } : {}, open: true }) }
  return addRow(dbId, viewId, { edit: true })
}
function deleteRow(rowId) {
  trashRows([rowId]) // 행도 휴지통으로
}
function duplicateRow(rowId) {
  if (!pageById(rowId)) return
  dbCommit(() => dupRowTree(rowId))
}
/** 행을 복제한다(commit 안에서). 하위 항목이 켜져 있으면 자손 행도 함께 복제해 사본 아래에 같은 모양으로 잇는다(노션과 같다).
 *  사본은 저마다 원본 바로 뒤에 놓인다. 같이 복제된 행끼리의 관계(상위·하위·종속성)는 사본끼리 잇고, 그 밖의 관계는 원본과 같은 행을 가리킨다.
 *  반환: 맨 위 사본의 id(없으면 null). */
function dupRowTree(rowId) {
  const src = pageById(rowId), dbp = src && dbPageOf(src.parent)
  if (!src) return null
  const t = dbp && !src.tpl ? subTree(dbp) : null, desc = t ? subDescIds(dbp, rowId) : new Set()
  const srcs = [src, ...S.doc.pages.filter((p) => desc.has(p.id))], idMap = new Map(srcs.map((p) => [p.id, uid('p')])), now = nowIso()
  const self = dbp ? dbp.db.props.filter((p) => p.type === 'relation' && p.db === dbp.id) : []
  const copies = srcs.map((p) => {
    const c = { ...JSON.parse(JSON.stringify(p)), id: idMap.get(p.id), created: now, updated: now }
    c.blocks = cloneRowBlocks(c.blocks)
    cmStripPage(c)
    if (srcs.length > 1 && isObj(c.props)) for (const q of self) if (Array.isArray(c.props[q.id])) c.props[q.id] = c.props[q.id].map((id) => idMap.get(id) || id)
    return c
  })
  for (const c of copies) loadKeep(c.id) // 원본 바로 뒤에 들어간다: 원본이 불러온 마지막 행이어도 사본이 보이게
  if (!dbp || copies.length === 1) { insertRowPage(src.parent, copies[0], rowId, { fillDefaults: false }); return copies[0].id }
  // 서로를 가리키므로 먼저 모두 문서에 넣고, 그다음에 번호·양방향 관계를 맞춘다
  srcs.forEach((p, i) => { S.doc.pages.splice(S.doc.pages.indexOf(p) + 1, 0, copies[i]) })
  dbCacheClear()
  for (const c of copies) afterRowInsert(dbp, c, { fillDefaults: false })
  for (const v of dbAllViews(dbp)) if (Array.isArray(v.subOpen)) { const add = v.subOpen.filter((id) => idMap.has(id)).map((id) => idMap.get(id)); if (add.length) v.subOpen = [...v.subOpen, ...add] } // 펼침 상태도 사본에
  return copies[0].id
}
function moveRowPage(rowId, refId, after) {
  const pages = S.doc.pages, i = pages.findIndex((p) => p.id === rowId)
  if (i < 0 || rowId === refId) return
  const [row] = pages.splice(i, 1)
  const j = pages.findIndex((p) => p.id === refId)
  if (j < 0) { pages.splice(i, 0, row); return }
  pages.splice(after ? j + 1 : j, 0, row)
}
/** 행 메뉴: 표의 ⋮⋮ 손잡이, 카드·목록 항목의 ⋯ 단추, 행 오른쪽 클릭(어느 보기든)이 연다. rect는 메뉴를 펼칠 자리(없으면 anchor의 자리).
 *  여러 행을 골라 둔 채 그 가운데 한 행에서 열면 고른 행 전부에 대한 메뉴다(노션과 같다). */
function rowMenu(rowId, anchor, rect = anchor.getBoundingClientRect()) {
  if (DBSEL.ids.size > 1 && DBSEL.ids.has(rowId)) { selRowsMenu(rect); return }
  openMenu(rect, [
    { label: tt('열기'), icon: '◧', action: () => openRow(rowId, anchor) },
    { label: tt('전체 페이지로 열기'), icon: '↗', action: () => { dropPeek(); go(rowId) } },
    { label: tt('링크 복사'), icon: '🔗', action: () => copyText(pageUrl(rowId), tt('페이지 링크를 복사했습니다')) },
    { label: tt('복제'), icon: '⧉', action: () => duplicateRow(rowId) },
    ...subRowMenu(rowId, anchor),
    { label: tt('삭제'), icon: '🗑', danger: true, action: () => deleteRow(rowId) },
  ], { keyboard: true, sheet: true })
}
/** 카드·목록 항목·피드 카드의 ⋯ 단추(편집 모드에서 마우스를 올리면 보인다). 누르면 행 메뉴. */
function rowMoreBtn(rowId) {
  return h('button', { class: 'db-more', type: 'button', title: tt('더 보기'), 'aria-label': tt('더 보기'),
    onpointerdown: (e) => e.stopPropagation(), // 카드 끌기·사각형 선택을 시작하지 않는다
    onclick: (e) => { e.stopPropagation(); const b = e.currentTarget; rowMenu(rowId, b.closest('[data-row]') || b, b.getBoundingClientRect()) } }, svgIcon('ellipsis'))
}
/** 행 오른쪽 클릭: 표의 행·보드 카드·갤러리 카드·목록 항목·피드 카드·캘린더 일정·타임라인 막대와 줄에서 행 메뉴를 연다.
 *  편집 중인 칸·링크 위에서는 브라우저 메뉴를 그대로 둔다. */
function onRowContextMenu(e) {
  const t = e.target instanceof Element ? e.target : null
  if (S.mode !== 'edit' || !t || t.closest('input, textarea, select, [contenteditable="true"], a[href]')) return
  const el = t.closest(ROW_EL), root = el && el.closest('.db')
  if (!root || !pageById(el.dataset.row)) return
  e.preventDefault()
  closePop()
  const x = e.clientX, y = e.clientY
  rowMenu(el.dataset.row, el, { left: x, top: y, right: x, bottom: y, width: 0, height: 0 })
}

