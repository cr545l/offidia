// ---- 새 데이터베이스 창 (이슈 #35, 노션처럼) ----
// 사이드바 "새 데이터베이스": 빈 데이터베이스 · 기존 데이터 소스(다른 DB를 새 페이지의 링크된 보기로) · 템플릿.
// 템플릿을 고르면 두 단계로 맞춘다 — 1. 켜거나 끌 기능(속성), 2. 표시 방법(보기). 오른쪽은 고른 대로 만든 미리 보기.
// 템플릿이 만드는 것은 보통 DB 그대로다(속성 · 보기 · 기본 행 템플릿 · 샘플 행). 샘플 행은 db.sampleRows에 적어 두고,
// DB 위 "시작하기" 띠에서 한 번에 지울 수 있다(노션의 "샘플 페이지 삭제하기").
const TASK_FEATURES = [['priority', tt('우선순위'), true], ['kind', tt('작업 유형'), true], ['effort', tt('노력 수준'), true], ['desc', tt('설명'), true],
  ['updated', tt('업데이트 시간'), false], ['overdue', tt('기한 경과'), false], ['files', tt('파일 첨부'), false]]
const TASK_VIEWS = [['all', tt('모든 작업'), 'table', true], ['status', tt('상태별'), 'board', true], ['mine', tt('내 작업'), 'table', true], ['check', tt('체크리스트'), 'list', false]]
const DB_TEMPLATES = [
  { id: 'tasks', name: tt('작업 트래커'), desc: tt('나만의 방식으로 작업을 체계적으로 관리하세요.'), icon: 'icon:circle-check:green', features: TASK_FEATURES, views: TASK_VIEWS, build: buildTaskTracker },
]
/** 작업 트래커(노션 실측 12-21): feat · views = 켠 키들. 반환: [DB 페이지, 기본 템플릿, ...샘플 행] — 문서에 넣는 것은 부르는 쪽 */
function buildTaskTracker(feat, vset, parent = null) {
  const o = (name, color, group) => ({ id: uid('o'), name, color, ...(group ? { group } : {}) })
  const st = [o(tt('시작 전'), 'default', 'todo'), o(tt('진행 중'), 'blue', 'doing'), o(tt('완료'), 'green', 'done')]
  const pri = [o(tt('높음'), 'red'), o(tt('보통', null, 'priority'), 'yellow'), o(tt('낮음'), 'green')]
  const kind = [o('🐞 ' + tt('버그'), 'orange'), o('💬 ' + tt('기능 요청'), 'green'), o('💅 ' + tt('다듬기'), 'pink')]
  const eff = [o(tt('작게'), 'green'), o(tt('보통', null, 'effort'), 'yellow'), o(tt('크게'), 'red')]
  const P = {
    title: { id: 'title', name: tt('작업 이름'), type: 'title' },
    status: { id: uid('c'), name: tt('상태'), type: 'status', options: st, defaultOption: st[0].id },
    assignee: { id: uid('c'), name: tt('담당자'), type: 'person' },
    due: { id: uid('c'), name: tt('마감일'), type: 'date' },
  }
  if (feat.has('priority')) P.priority = { id: uid('c'), name: tt('우선순위'), type: 'select', options: pri }
  if (feat.has('kind')) P.kind = { id: uid('c'), name: tt('작업 유형'), type: 'multi_select', options: kind }
  if (feat.has('desc')) P.desc = { id: uid('c'), name: tt('설명'), type: 'text' }
  if (feat.has('files')) P.files = { id: uid('c'), name: tt('파일 첨부'), type: 'files' }
  if (feat.has('overdue')) P.overdue = { id: uid('c'), name: tt('기한 경과'), type: 'formula', expr: `if(not empty(prop("${P.due.name}")) and prop("${P.due.name}") < now(), "⏰ ${tt('기한 지남')}", "")` }
  if (feat.has('updated')) P.updated = { id: uid('c'), name: tt('업데이트 시간'), type: 'last_edited_time' }
  if (feat.has('effort')) P.effort = { id: uid('c'), name: tt('노력 수준'), type: 'select', options: eff }
  // 모든 작업의 열 순서(노션): 이름 · 상태 · 담당자 · 마감일 · 우선순위 · 작업 유형 · 설명 · 파일 첨부 · 기한 경과 · 업데이트 시간 · 노력 수준
  const props = ['title', 'status', 'assignee', 'due', 'priority', 'kind', 'desc', 'files', 'overdue', 'updated', 'effort'].map((k) => P[k]).filter(Boolean)
  const ids = (...ks) => ks.map((k) => P[k] && P[k].id).filter(Boolean)
  const hideAllBut = (...ks) => { const keep = new Set(ids(...ks)); return props.filter((p) => p.type !== 'title' && !keep.has(p.id)).map((p) => p.id) }
  const views = []
  const view = (type, name, extra = {}) => views.push({ ...makeView(type, props), name, ...extra })
  if (vset.has('all')) view('table', tt('모든 작업'))
  if (vset.has('status')) view('board', tt('상태별'), { group: P.status.id, hidden: hideAllBut('assignee', 'priority', 'kind') })
  if (vset.has('mine')) view('table', tt('내 작업'), { hidden: hideAllBut('assignee', 'due', 'overdue', 'status'), order: ids('title', 'assignee', 'due', 'overdue', 'status'), filters: [{ prop: P.assignee.id, op: 'has', value: ME }] })
  if (vset.has('check')) view('list', tt('체크리스트'), { hidden: hideAllBut('status'), statusCheck: [P.status.id] })
  if (!views.length) view('table', tt('모든 작업'))
  const icon = 'icon:circle-check:green'
  const dbp = newPage(tt('작업 트래커'), parent)
  dbp.blocks = []
  dbp.icon = icon
  dbp.db = normalizeDb({ props, views })
  const body = () => [newBlock('h2', { html: escapeHtml(tt('작업 설명')) }), newBlock('p', { html: escapeHtml(tt('작업에 대한 개요와 관련 상세정보를 제공하세요.')) }), newBlock('p'),
    newBlock('h2', { html: escapeHtml(tt('하위 작업')) }), newBlock('todo'), newBlock('todo'), newBlock('todo'), newBlock('p'),
    newBlock('h2', { html: escapeHtml(tt('지원 파일')) }), newBlock('pdf'), newBlock('embed'), newBlock('embed')]
  const tpl = newRowPage(dbp.id)
  Object.assign(tpl, { tpl: true, title: tt('신규 작업'), icon, blocks: body() })
  dbp.db.defaultTemplate = tpl.id
  const day = (n) => ymd(plusDays(new Date(), n))
  const rows = [
    [tt('웹사이트 카피 개선'), st[2], day(-7), pri[0], kind[2], eff[1]],
    [tt('도움말 센터 및 자주 묻는 질문 업데이트'), st[1], day(3), pri[1], kind[1], eff[0]],
    [tt('릴리스 노트 게시'), st[0], day(10), pri[2], kind[1], eff[0]],
  ].map(([title, s, due, pr, k, ef]) => {
    const r = newRowPage(dbp.id)
    Object.assign(r, { title, icon, blocks: body() })
    r.props[P.status.id] = s.id
    r.props[P.due.id] = due
    if (P.priority) r.props[P.priority.id] = pr.id
    if (P.kind) r.props[P.kind.id] = [k.id]
    if (P.effort) r.props[P.effort.id] = ef.id
    if (meId()) r.props[P.assignee.id] = [meId()] // 노션은 만든 사람. "내 작업" 보기에 바로 보이게
    return r
  })
  dbp.db.sampleRows = rows.map((r) => r.id)
  return [dbp, tpl, ...rows]
}
/** 사이드바 › 새 데이터베이스 */
function openNewDbDialog() {
  closeMenu(); closePop()
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true) }
  const onKey = (e) => { if (e.key === 'Escape' && document.body.lastElementChild === back) { e.preventDefault(); e.stopPropagation(); close() } }
  const box = h('div', { class: 'modal ndb', role: 'dialog', 'aria-modal': 'true', 'aria-label': tt('새 데이터베이스') })
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close() } }, box)
  const tile = (icon, name, desc, on, cls) => h('button', { type: 'button', class: 'ndb-start ' + cls, onclick: on }, h('span', { class: 'ic' }, svgIcon(icon)), h('b', null, name), h('span', { class: 'faint' }, desc))
  const home = () => {
    box.replaceChildren(
      h('h2', null, tt('새 데이터베이스')),
      h('div', { class: 'ndb-starts' },
        tile('table', tt('빈 데이터베이스'), tt('속성과 보기를 직접 만듭니다'), () => { close(); addRootDatabase() }, 'blank'),
        tile('database', tt('기존 데이터 소스'), tt('이미 있는 데이터베이스를 새 보기로 봅니다'), (e) => pickSource(e.currentTarget), 'source')),
      h('div', { class: 'ndb-sec' }, tt('템플릿')),
      h('div', { class: 'ndb-tpls' }, DB_TEMPLATES.map((t) => h('button', { type: 'button', class: 'ndb-tpl', dataset: { tpl: t.id }, onclick: () => customize(t, 0) },
        h('span', { class: 'ic' }, iconNode(t.icon)), h('b', null, t.name), h('span', { class: 'faint' }, t.desc)))),
      h('div', { class: 'acts' }, h('button', { type: 'button', onclick: close }, tt('취소'))))
    const f = box.querySelector('.ndb-start')
    if (f) f.focus()
  }
  const pickSource = (anchor) => {
    const dbs = S.doc.pages.filter((p) => p.db && !isTrashed(p.id))
    if (!dbs.length) { toast(tt('링크할 데이터베이스가 없습니다.')); return }
    openMenu(anchor.getBoundingClientRect(), [{ section: tt('데이터 소스 고르기') }, ...dbs.map((d) => ({
      label: d.title || tt('제목 없음'), icon: pageIcon(d), hint: ancestors(d).map((a) => a.title || tt('제목 없음')).join(' / ') || null,
      action: () => {
        const src = dbPageOf(d.id)
        if (!src) return
        close()
        const pg = newPage(src.title || tt('제목 없음'), null)
        pg.icon = src.icon || ''
        pg.blocks = [newBlock('database', { db: src.id, views: [makeView('table', src.db.props)] })]
        commit(() => S.doc.pages.push(pg), { render: false })
        go(pg.id, { focusTitle: 'select' })
      } }))], { keyboard: true, cls: 'menu-over', sheet: true }) // 창 위로
  }
  const customize = (t, step, state = null) => {
    state = state || { feat: new Set(t.features.filter((f) => f[2]).map((f) => f[0])), views: new Set(t.views.filter((v) => v[3]).map((v) => v[0])), show: '' }
    const prev = h('div', { class: 'ndb-prev', 'aria-hidden': 'true' })
    const paint = () => prev.replaceChildren(step === 0 ? ndbTablePreview(t.build(state.feat, new Set(['all'])), null) : ndbViewsPreview(t, state))
    const list = step === 0 ? t.features : t.views
    const set = step === 0 ? state.feat : state.views
    const toggles = list.map(([k, name, type]) => h('div', { class: 'ndb-tg', dataset: { k } }, // 기능: [키, 이름, 기본값] · 보기: [키, 이름, 보기 종류, 기본값]
      step === 1 ? h('span', { class: 'ic' }, svgIcon(VIEW_TYPES[type].icon)) : null, h('span', { class: 'nm' }, name),
      stSwitch(set.has(k), (on) => { if (on) set.add(k); else set.delete(k); state.show = on ? k : ''; paint() }, { label: name })))
    box.replaceChildren(
      h('div', { class: 'ndb-head' }, h('span', { class: 'ic' }, iconNode(t.icon)), h('h2', null, step === 0 ? tt('{name} 사용자 지정', { name: t.name }) : t.name)),
      h('p', { class: 'ndb-lead' }, step === 0 ? tt('켜거나 끌 기능을 선택하세요.') : tt('원하는 {name} 표시 방법을 선택하세요.', { name: t.name })),
      h('div', { class: 'ndb-cust' }, h('div', { class: 'ndb-tgs' }, toggles), prev),
      h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'ndb-back', onclick: () => (step ? customize(t, 0, state) : home()) }, tt('뒤로')),
        h('span', { class: 'grow' }),
        h('span', { class: 'faint ndb-step' }, `${step + 1} / 2`),
        h('button', { type: 'button', class: 'primary ndb-next', onclick: () => (step ? finish(t, state) : customize(t, 1, state)) }, step ? tt('완료') : tt('다음'))))
    paint()
    const f = box.querySelector('.ndb-next')
    if (f) f.focus()
  }
  const finish = (t, state) => {
    close()
    const pages = t.build(state.feat, state.views, null)
    commit(() => S.doc.pages.push(...pages), { render: false })
    go(pages[0].id)
  }
  home()
  document.body.append(back)
  document.addEventListener('keydown', onKey, true)
  return { close }
}
/** 미리 보기 칸 하나(문서에 넣지 않은 행이라 renderValue를 쓰지 않는다) */
function ndbCell(dbp, r, p) {
  const v = p.type === 'title' ? r.title : (r.props || {})[p.id]
  if (p.type === 'title') return h('span', { class: 'tv' }, iconNode(r.icon), ' ', v)
  if (p.type === 'select' || p.type === 'status') { const o = optOf(p, v); return o ? pill(o, p.type === 'status') : '' }
  if (p.type === 'multi_select') return h('span', { class: 'pills' }, (v || []).map((id) => optOf(p, id)).filter(Boolean).map((o) => pill(o)))
  if (p.type === 'date') return v ? fmtDateRange(v) : ''
  if (p.type === 'formula') { // 기한 경과: 마감일이 지났는가
    const due = dbp.db.props.find((q) => q.type === 'date'), d = due && (r.props || {})[due.id]
    return d && d < ymd(new Date()) ? '⏰ ' + tt('기한 지남') : ''
  }
  if (p.type === 'last_edited_time') return h('span', { class: 'faint' }, fmtDate(ymd(new Date())))
  return ''
}
/** 1단계 미리 보기: 모든 작업 표 */
function ndbTablePreview(pages, view) {
  const dbp = pages[0], v = view || dbp.db.views[0], rows = pages.filter((p) => p.parent === dbp.id && !p.tpl)
  const hidden = new Set(v.hidden || []), order = Array.isArray(v.order) && v.order.length ? v.order : dbp.db.props.map((p) => p.id)
  const props = [...order.map((id) => propById(dbp, id)).filter(Boolean), ...dbp.db.props.filter((p) => !order.includes(p.id))].filter((p) => !hidden.has(p.id))
  return h('div', { class: 'ndb-pv' },
    h('div', { class: 'ndb-pv-title' }, iconNode(dbp.icon), ' ', dbp.title),
    h('table', { class: 'ndb-pv-table' },
      h('tr', null, props.map((p) => h('th', null, h('span', { class: 'pi' }, typeIcon(p.type)), ' ', p.name))),
      rows.map((r) => h('tr', null, props.map((p) => h('td', { class: 't-' + p.type }, ndbCell(dbp, r, p)))))))
}
/** 2단계 미리 보기: 켠 보기 탭 + 방금 고른(없으면 첫) 보기의 모양 */
function ndbViewsPreview(t, state) {
  const on = t.views.filter((v) => state.views.has(v[0]))
  if (!on.length) return h('div', { class: 'ndb-pv faint' }, tt('보기를 하나 이상 켜세요. 모두 끄면 표 보기 하나로 만듭니다.'))
  const pages = t.build(state.feat, state.views), dbp = pages[0]
  const k = state.show && state.views.has(state.show) ? state.show : on[0][0], idx = on.findIndex((v) => v[0] === k), view = dbp.db.views[idx]
  const rows = pages.filter((p) => p.parent === dbp.id && !p.tpl)
  const tabs = h('div', { class: 'ndb-pv-tabs' }, on.map((v, i) => h('span', { class: 'ndb-pv-tab' + (i === idx ? ' on' : '') }, svgIcon(VIEW_TYPES[v[2]].icon), ' ', v[1])))
  let shape
  if (view.type === 'board') {
    const sp = propById(dbp, view.group)
    shape = h('div', { class: 'ndb-pv-board' }, sp.options.map((o) => h('div', { class: 'col' }, h('div', { class: 'hd' }, pill(o, true)),
      rows.filter((r) => r.props[sp.id] === o.id).map((r) => h('div', { class: 'card' }, r.title)))))
  } else if (view.type === 'list') {
    const sp = propById(dbp, (view.statusCheck || [])[0])
    shape = h('div', { class: 'ndb-pv-list' }, rows.map((r) => { const c = h('input', { type: 'checkbox', tabindex: '-1' }), g = sp && statusGroup(optOf(sp, r.props[sp.id])); c.checked = g === 'done'; c.indeterminate = g === 'doing'; return h('div', { class: 'li' }, c, ' ', iconNode(r.icon), ' ', r.title) }))
  } else {
    shape = ndbTablePreview(pages, view)
    if ((view.filters || []).some((f) => f.value === ME)) shape.prepend(h('div', { class: 'ndb-pv-chip' }, svgIcon('list-filter'), ' ', tt('{prop}: 나', { prop: (propById(dbp, view.filters[0].prop) || {}).name || '' })))
  }
  return h('div', { class: 'ndb-pv' }, tabs, shape)
}
/** DB 위 "시작하기" 띠: 템플릿의 샘플 행이 남아 있으면(편집 모드) */
function dbSampleBar(dbp, edit) {
  const ids = Array.isArray(dbp.db.sampleRows) ? dbp.db.sampleRows.filter((id) => { const r = pageById(id); return r && r.parent === dbp.id && !isTrashed(id) }) : []
  if (!edit || !ids.length || dbLocked(dbp.id)) return null
  return h('div', { class: 'db-sample-bar' }, svgIcon('sparkles'), h('b', null, tt('시작하기')),
    h('button', { type: 'button', class: 'xb', onclick: () => {
      const entries = []
      dbCommit(() => { for (const id of ids) { const e = trashPages(id); if (e) entries.push(e) } const d = dbPageOf(dbp.id); if (d) delete d.db.sampleRows })
      trashToast(entries)
    } }, svgIcon('trash-2'), tt('샘플 페이지 삭제하기')),
    h('span', { class: 'grow' }),
    h('button', { type: 'button', class: 'x', title: tt('닫기'), 'aria-label': tt('닫기'), onclick: () => dbCommit(() => { const d = dbPageOf(dbp.id); if (d) delete d.db.sampleRows }) }, svgIcon('x')))
}
