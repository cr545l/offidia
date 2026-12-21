// ---- 보드 ----------------------------------------------------------------------
function boardView(dbp, view, rows, edit) {
  const body = h('div', { class: 'db-body db-board' })
  const gp = propById(dbp, view.group)
  if (!gp) {
    body.append(h('div', { class: 'db-empty' }, tt('그룹으로 나눌 속성이 없습니다. 그룹 메뉴에서 고르세요.')))
    return body
  }
  const sp = propById(dbp, view.subGroup)
  const cols = buildGroups(gp, view.groupCfg || {}, rows, { none: true, emptyFirst: true }).filter((c) => !c.empty || c.rows.length || edit) // 노션처럼 "없음"이 맨 앞
  const shown = visibleProps(dbp, view).filter((p) => p.type !== 'title' && (p.id !== gp.id || byStatusGroup(gp, view.groupCfg))) // 상태 그룹으로 묶으면 카드에 상태(옵션)를 보여 준다
  const colHead = (c) => h('div', { class: 'db-col-h' }, groupLabel(gp, c, true), h('span', { class: 'cnt' }, groupCalcText(dbp, view, c.rows)))
  const colEl = (c, rs, lane) => {
    const col = h('div', { class: 'db-col', dataset: lane ? { col: c.key, sub: lane.key } : { col: c.key } }, !lane && colHead(c))
    const cut = loadCutRows(dbp.id, view, 'b\u0001' + c.key + (lane ? '|' + lane.key : ''), rs) // 불러오기 제한: 열(· 줄)마다
    for (const r of cut.items) col.append(card(dbp, view, r, shown, edit, 'db-card'))
    if (cut.more) col.append(cut.more)
    if (edit) col.append(h('div', { class: 'db-add-row', onclick: () => addRow(dbp.id, view.id, { preset: groupPreset(dbp, view, c.key, lane ? lane.key : undefined), edit: true }) }, ico(tt('+ 새로 만들기'))))
    return col
  }
  if (!sp) { for (const c of cols) body.append(colEl(c, c.rows, null)); return body }
  // 하위 그룹 = 가로 줄(swimlane): 열 머리글은 맨 위에 한 번, 줄마다 같은 열
  body.classList.add('lanes')
  body.append(h('div', { class: 'db-lane-cols hd' }, cols.map((c) => h('div', { class: 'db-col hd' }, colHead(c)))))
  for (const lane of buildGroups(sp, view.subGroupCfg || {}, rows)) {
    const folded = groupFolded(dbp, view, true, lane.key), mine = new Set(lane.rows)
    const le = h('div', { class: 'db-lane' + (folded ? ' folded' : '') }, groupHead(dbp, view, sp, lane, true, lane.key, edit, folded, undefined, lane.key))
    if (!folded) le.append(h('div', { class: 'db-lane-cols' }, cols.map((c) => colEl(c, c.rows.filter((r) => mine.has(r)), lane))))
    body.append(le)
  }
  return body
}
/** 보드 칸 id → 그 칸에 놓인 행의 값(옵션 id). 그룹 칸('g:…')은 이미 그 그룹이면 그대로, 아니면 그룹의 첫 옵션. */
function boardColValue(gp, colId, cur = null) {
  if (!colId) return null
  if (!colId.startsWith('g:')) return colId
  const g = colId.slice(2), o = optOf(gp, cur)
  if (o && statusGroup(o) === g) return cur
  return ((gp.options || []).find((x) => statusGroup(x) === g) || {}).id || null
}
function card(dbp, view, r, shown, edit, cls) {
  const tp = propById(dbp, 'title'), t = h('div', { class: 'ct' }, renderValue(r, tp, { links: false })) // 카드를 누르면 행이 열린다(편집 모드에서는 끌기)
  if (!r.title) t.append(h('span', { class: 'faint' }, tt('제목 없음')))
  const tcopy = copyValueBtn(r, tp) // 줄마다 복사 단추(이슈 #30)
  if (tcopy) t.append(tcopy)
  const el = h('div', { class: cls, dataset: { row: r.id } }, t)
  for (const p of shown) {
    if (isEmptyVal(r, p)) continue
    el.append(h('div', { class: 'cp t-' + p.type, title: p.name }, renderValue(r, p, { view }), copyValueBtn(r, p)))
  }
  hierBadge(dbp, r, el)
  if (edit) el.append(rowMoreBtn(r.id)) // 노션처럼 마우스를 올리면 오른쪽 위에 ⋯(복제·삭제 등)
  if (edit && cls === 'db-card') el.addEventListener('pointerdown', (e) => onCardDown(e, dbp.id, view.id, r.id, el))
  else el.addEventListener('click', (e) => rowClick(e, r.id, el))
  return el
}

