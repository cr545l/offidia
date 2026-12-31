// ---- 하위 항목 · 종속성 ------------------------------------------------------------------
// DB 수준(선택 필드 — 없으면 꺼짐. 1.3.0 문서와 호환):
//  - db.subitems = { parent: 속성 id, children: 속성 id }   자기 DB를 향한 양방향 관계형 쌍(상위 항목 / 하위 항목)
//  - db.deps = { blockedBy: 속성 id(선행 항목), blocking: 속성 id(후행 항목), shift: 'overlap' | 'gap' | 'none', weekends: true면 주말 건너뛰기, date?: 날짜 속성 id }
// 보기 수준: view.sub = 'parents' | 'flat'(없으면 중첩해서 표시) · view.subOpen = [펼친 행 id] · view.timeline.deps === false면 화살표 숨김
// 값은 관계형 값 그대로다. 상위 항목은 하나뿐이고 순환은 만들 수 없다(setRelation → hierGuard).
// 설정이 가리키는 속성 쌍이 없어지거나 짝이 풀리면 기능은 저절로 꺼진다(subCfg·depCfg가 null).
const HIER = { key: null, sub: new Map(), open: new Map() } // 계산 캐시(문서가 바뀌면 버린다) · 문서에 넣지 않는 펼침 상태(보기 모드·잠긴 보기)
const SUB_MODES = [['nested', tt('중첩해서 표시')], ['parents', tt('상위 항목만')], ['flat', tt('평면 목록')]]
const SUB_NEST_VIEWS = new Set(['table', 'list', 'timeline'])
const SUB_INDENT = 18
const DEP_SHIFTS = [['overlap', tt('겹칠 때만 이동')], ['gap', tt('간격 유지하며 이동')], ['none', tt('이동 안 함')]]
Object.assign(ROLLUP_CALCS, { percent_done: tt('완료 비율') })
/** 자기 DB를 향하고 서로 짝인 관계형 속성 둘 → [a, b]. 아니면 null. */
function hierPair(dbp, aId, bId) {
  const a = dbp && propById(dbp, aId), b = dbp && propById(dbp, bId)
  return a && b && a !== b && a.type === 'relation' && b.type === 'relation' && a.db === dbp.id && b.db === dbp.id && a.pair === b.id && b.pair === a.id ? [a, b] : null
}
/** 하위 항목 설정 → { pp: 상위 항목 속성, cp: 하위 항목 속성 }. 꺼져 있으면 null. */
function subCfg(dbp) {
  const s = dbp && dbp.db && dbp.db.subitems, pr = isObj(s) ? hierPair(dbp, s.parent, s.children) : null
  return pr ? { pp: pr[0], cp: pr[1] } : null
}
/** 종속성 설정 → { bp: 선행 항목 속성, sp: 후행 항목 속성, shift, weekends }. 꺼져 있으면 null. */
function depCfg(dbp) {
  const s = dbp && dbp.db && dbp.db.deps, pr = isObj(s) ? hierPair(dbp, s.blockedBy, s.blocking) : null
  return pr ? { bp: pr[0], sp: pr[1], shift: DEP_SHIFTS.some(([k]) => k === s.shift) ? s.shift : 'overlap', weekends: !!s.weekends } : null
}
/** normalizeDb에서: 설정이 가리키는 속성이 관계형으로 남아 있을 때만 둔다(짝·대상은 읽을 때 subCfg·depCfg가 본다). */
function hierNormDb(db) {
  const rel = (id) => typeof id === 'string' && db.props.some((p) => p.id === id && p.type === 'relation')
  const s = db.subitems, d = db.deps
  if (isObj(s) && rel(s.parent) && rel(s.children) && s.parent !== s.children) db.subitems = { ...s }; else delete db.subitems
  if (isObj(d) && rel(d.blockedBy) && rel(d.blocking) && d.blockedBy !== d.blocking) {
    db.deps = { ...d, shift: DEP_SHIFTS.some(([k]) => k === d.shift) ? d.shift : 'overlap', weekends: !!d.weekends }
    if (!db.props.some((p) => p.id === d.date && p.type === 'date')) delete db.deps.date
  } else delete db.deps
  for (const v of db.views) {
    if (v.sub !== 'parents' && v.sub !== 'flat') delete v.sub
    const open = Array.isArray(v.subOpen) ? [...new Set(v.subOpen.filter((x) => typeof x === 'string' && x))] : []
    if (open.length) v.subOpen = open; else delete v.subOpen
  }
  return db
}
/** 속성을 지우거나 유형을 바꿀 때(commit 안에서): 그 속성을 쓰던 설정을 끈다. */
function hierDropProp(dbp, propId) {
  const db = dbp && dbp.db
  if (!db || (!isObj(db.subitems) && !isObj(db.deps))) return
  if (isObj(db.subitems) && (db.subitems.parent === propId || db.subitems.children === propId)) { delete db.subitems; for (const v of dbAllViews(dbp)) { delete v.sub; delete v.subOpen } }
  if (isObj(db.deps)) {
    if (db.deps.blockedBy === propId || db.deps.blocking === propId) delete db.deps
    else if (db.deps.date === propId) delete db.deps.date
  }
  dbCacheClear()
}
/** 하위 항목 트리 → { cfg, up: Map(행 id → 상위 행 id), kids: Map(행 id → [하위 행]) }. 꺼져 있으면 null. 순환은 끊어 읽는다. */
function subTree(dbp) {
  const c = dbCache()
  if (HIER.key !== c.vals) { HIER.key = c.vals; HIER.sub = new Map() }
  if (HIER.sub.has(dbp.id)) return HIER.sub.get(dbp.id)
  const cfg = subCfg(dbp)
  let t = null
  if (cfg) {
    const up = new Map(), kids = new Map(), rows = dbRows(dbp)
    for (const r of rows) { const id = relIds(r, cfg.pp).find((x) => x !== r.id); if (id) up.set(r.id, id) }
    for (const r of rows) { const seen = new Set([r.id]); for (let q = up.get(r.id); q; q = up.get(q)) { if (seen.has(q)) { up.delete(r.id); break } seen.add(q) } }
    for (const r of rows) { const u = up.get(r.id); if (!u) continue; if (!kids.has(u)) kids.set(u, []); kids.get(u).push(r) }
    t = { cfg, up, kids }
  }
  HIER.sub.set(dbp.id, t)
  return t
}
/** 조상 행 id들(가까운 것부터) */
function subAncestors(dbp, rowId) {
  const t = subTree(dbp), out = []
  if (t) for (let u = t.up.get(rowId); u && !out.includes(u); u = t.up.get(u)) out.push(u)
  return out
}
/** 자손 행 id들(Set) */
function subDescIds(dbp, rowId) {
  const t = subTree(dbp), out = new Set()
  if (!t) return out
  const walk = (id) => { for (const k of t.kids.get(id) || []) if (!out.has(k.id)) { out.add(k.id); walk(k.id) } }
  walk(rowId)
  return out
}
/** "완료"를 읽을 속성: 첫 상태 속성(완료 그룹), 없으면 첫 체크박스 */
const doneProp = (dbp) => dbp.db.props.find((p) => p.type === 'status') || dbp.db.props.find((p) => p.type === 'checkbox') || null
function valDone(row, p) {
  if (!p || !row) return false
  if (p.type === 'status') { const o = optOf(p, propVal(row, p)); return !!o && statusGroup(o) === 'done' }
  return effType(p) === 'checkbox' ? !!propVal(row, p) : !isEmptyVal(row, p)
}
/** 이 보기의 표시 방식: 'nested' | 'parents' | 'flat' (하위 항목이 꺼져 있으면 '') */
function subMode(dbp, view) {
  if (!subCfg(dbp)) return ''
  return view && (view.sub === 'parents' || view.sub === 'flat') ? view.sub : 'nested'
}
/** viewRows 끝에서: "상위 항목만"이면 상위가 있는 행을 뺀다(모든 레이아웃·CSV·옆 창의 이전/다음에 같이 적용). */
function subViewRows(dbp, view, rows) {
  if (!view || view.sub !== 'parents') return rows
  const t = subTree(dbp)
  return t ? rows.filter((r) => !t.up.has(r.id)) : rows
}
/** 펼침 상태를 문서에 넣지 않는 경우: 보기 모드, 잠긴 보기 */
const subLocal = (dbId, viewId) => S.mode !== 'edit' || viewLocked(dbId, viewId)
function subOpenSet(dbp, view) {
  const set = new Set(Array.isArray(view.subOpen) ? view.subOpen : [])
  if (subLocal(dbp.id, view.id)) { const pre = `${dbp.id}:${view.id}:`; for (const [k, on] of HIER.open) if (k.startsWith(pre)) { if (on) set.add(k.slice(pre.length)); else set.delete(k.slice(pre.length)) } }
  return set
}
/** 펼치기/접기. 편집 모드에서는 보기에 저장하고, 보기 모드·잠긴 보기에서는 화면에서만 바꾼다.
 *  저장은 하지만 실행 취소 단계는 만들지 않는다(펼침은 보기 상태다 — Ctrl+Z가 펼침을 되감느라 내용 변경을 건너뛰지 않게).
 *  휴지통에 있는 행의 id는 남겨 둔다(복원하면 펼쳐진 채로 돌아온다). 영구 삭제된 행의 id만 치운다. */
function subToggle(dbId, viewId, rowId, force = null) {
  const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId)
  if (!dbp || !view) return
  const open = force != null ? !!force : !subOpenSet(dbp, view).has(rowId)
  if (subLocal(dbId, viewId)) { HIER.open.set(`${dbId}:${viewId}:${rowId}`, open); refreshDb(dbId, true); return }
  closeMenu(); endRun()
  subOpenWrite(view, (set) => { if (open) set.add(rowId); else set.delete(rowId) })
  touched()
  refreshDb(dbId, true)
}
/** 보기의 subOpen을 고친다: 살아 있거나 휴지통에 있는 행의 id만 남긴다. */
function subOpenWrite(v, fn) {
  const set = new Set((Array.isArray(v.subOpen) ? v.subOpen : []).filter((id) => pageById(id) || isTrashed(id)))
  fn(set)
  if (set.size) v.subOpen = [...set]; else delete v.subOpen
}
/** 보기 본문에 놓을 차례. 중첩해서 보여 주는 보기면 [{ r, depth, kids, open, ghost, canAdd } | { add: 상위 행 id, depth }], 아니면 [{ r, plain: true }].
 *  rows: 필터·정렬을 거친 행. 형제끼리의 순서는 rows의 순서를 따른다(정렬이 단계마다 적용된다).
 *  ghostOk: 조건에 맞지 않아 빠진 조상을 맥락으로(흐리게) 끼워 넣는다 — 그룹 안에서는 끼우지 않고, 상위가 다른 그룹에 있는 행은 그 그룹의 맨 위 단계에 놓는다.
 *  o.add: 펼친 행 아래에 "+ 새 하위 항목" 줄. o.all: 모두 펼친다(내보내기). */
function subSeq(dbp, view, rows, ghostOk, o = {}) {
  const nest = view && SUB_NEST_VIEWS.has(view.type) && !(view.type === 'timeline' && isObj(view.timeline) && view.timeline.table === false) // 왼쪽 표를 끈 타임라인은 토글을 둘 곳이 없어 평면으로
  const t = nest && subMode(dbp, view) === 'nested' ? subTree(dbp) : null
  if (!t) return rows.map((r) => ({ r, plain: true }))
  const pm = pageMap(), inSet = new Set(rows.map((r) => r.id)), ord = new Map(rows.map((r, i) => [r.id, i])), ghosts = new Set()
  if (ghostOk) rows.forEach((r, i) => { for (let u = t.up.get(r.id); u && !inSet.has(u); u = t.up.get(u)) { if (!pm.get(u)) break; ghosts.add(u); if (!ord.has(u)) ord.set(u, i - 0.5) } })
  const shown = (id) => inSet.has(id) || ghosts.has(id)
  const byOrd = (a, b) => ord.get(a.id) - ord.get(b.id)
  const openSet = subOpenSet(dbp, view), force = !!o.all || !!(DBUI.query.get(dbp.id) || '').trim()
  const out = []
  const walk = (r, depth, seen) => {
    const ghost = ghosts.has(r.id), kids = (t.kids.get(r.id) || []).filter((k) => shown(k.id) && !seen.has(k.id)).sort(byOrd)
    const open = kids.length ? force || ghost || openSet.has(r.id) : !!o.add && !ghost && openSet.has(r.id)
    out.push({ r, depth, kids: kids.length, open, ghost, canAdd: !!o.add && !ghost })
    if (!open) return
    seen.add(r.id)
    for (const k of kids) walk(k, depth + 1, seen)
    if (o.add && !ghost) out.push({ add: r.id, depth: depth + 1 })
  }
  const roots = [...rows.filter((r) => !shown(t.up.get(r.id))), ...[...ghosts].filter((id) => !shown(t.up.get(id))).map((id) => pm.get(id))].sort(byOrd)
  for (const r of roots) walk(r, 0, new Set())
  return out
}
/** subSeq의 한 항목을 그린다: 행(mk로 만든 요소에 들여쓰기·▸ 토글을 끼운다) 또는 "+ 새 하위 항목" 줄 */
function subEl(dbp, view, s, mk, edit) {
  if (s.add) return h('div', { class: 'db-sub-add', style: `--sd:${s.depth}`, dataset: { sub: s.add }, onclick: () => subAddChild(dbp.id, view.id, s.add) }, ico(tt('+ 새 하위 항목')))
  const el = mk(s.r)
  if (view.type === 'list') { const m = hierMarks(s.r), lt = m && el.querySelector('.lt'); if (lt) lt.append(m) }
  if (s.plain) return el
  el.dataset.depth = s.depth
  if (s.ghost) { el.classList.add('sub-ghost'); if (!el.title) el.title = tt('조건에 맞지 않지만, 맞는 하위 항목이 있어 보여 줍니다') }
  const tg = s.kids || (edit && s.canAdd)
    ? h('button', { class: 'db-sub-tg' + (s.kids ? '' : ' none'), type: 'button', title: s.open ? tt('하위 항목 접기') : s.kids ? tt('하위 항목 {n}개 펼치기', { n: s.kids }) : tt('하위 항목 추가'), 'aria-expanded': String(!!s.open),
      onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); e.preventDefault(); subToggle(dbp.id, view.id, s.r.id) } }, svgIcon(s.open ? 'chevron-down' : 'chevron-right'))
    : h('span', { class: 'db-sub-tg' })
  const host = view.type === 'list' ? el : el.querySelector('.db-td.title, .tl-c.title')
  if (host) host.prepend(h('span', { class: 'db-sub-ind', style: `width:${s.depth * SUB_INDENT}px` }), tg)
  return el
}
/** 상위 항목 바꾸기(commit 안에서). parentId가 없으면 최상위로. 자기 자신·자손 아래로는 옮기지 않는다 → false. */
function subSetParent(dbp, row, parentId) {
  const cfg = subCfg(dbp)
  if (!cfg || !row) return false
  if (parentId && (parentId === row.id || subDescIds(dbp, row.id).has(parentId) || !pageById(parentId))) return false
  setRelation(row, cfg.pp, parentId ? [parentId] : [])
  row.updated = nowIso()
  return true
}
/** 새 하위 항목 행을 만든다(commit 안에서). 형제들 뒤(없으면 상위 행 바로 뒤)에 놓는다. */
function subNewChild(dbId, parentId, title = '') {
  const dbp = dbPageOf(dbId), cfg = subCfg(dbp), parent = pageById(parentId)
  if (!cfg || !parent || parent.parent !== dbId) return null
  const row = newRowPage(dbId), ks = (subTree(dbp).kids.get(parentId) || [])
  row.title = title
  templateForNewRow(dbp, row, null)
  row.props[cfg.pp.id] = [parentId]
  insertRowPage(dbId, row, ks.length ? ks[ks.length - 1].id : parentId)
  return row
}
/** 보기에서 "+ 새 하위 항목": 상위를 펼치고 새 행의 제목 칸을 연다(보기의 단순 필터 값도 채운다 — addRow). */
function subAddChild(dbId, viewId, parentId) {
  const dbp = dbPageOf(dbId), cfg = subCfg(dbp), view = viewId ? viewOf(dbId, viewId) : null
  if (!cfg || !pageById(parentId)) return null
  if (view && SUB_NEST_VIEWS.has(view.type) && subMode(dbp, view) === 'nested' && !subOpenSet(dbp, view).has(parentId)) subToggle(dbId, viewId, parentId, true)
  return addRow(dbId, viewId, { preset: { [cfg.pp.id]: [parentId] }, edit: true })
}
/** 행 메뉴(⋮⋮)에 보태는 항목 */
function subRowMenu(rowId, anchor) {
  const row = pageById(rowId), dbp = row && dbPageOf(row.parent), t = dbp && subTree(dbp)
  if (!t) return []
  const root = anchor && anchor.closest ? anchor.closest('.db') : null, viewId = root ? root.dataset.view || '' : ''
  const out = [{ label: tt('하위 항목 추가'), icon: '↳', action: () => subAddChild(dbp.id, viewId, rowId) }]
  if (t.up.has(rowId)) out.push({ label: tt('최상위 항목으로'), icon: '⤒', action: () => dbCommit(() => { const d = dbPageOf(dbp.id), r = pageById(rowId); if (d && r) subSetParent(d, r, null) }) })
  return out
}
/** setRelation에서: 하위 항목·종속성 속성에 넣을 수 있는 값만 남긴다.
 *  상위 항목은 하나(새로 고른 것) · 자기 자신과 자손은 상위가 될 수 없다 · 하위로 들이는 행은 예전 상위에서 뗀다 · 종속성은 순환을 만들지 않는다. */
function hierGuard(row, p, ids) {
  const dbp = dbPageOf(row.parent)
  if (!dbp || p.db !== dbp.id || !ids.length || (!isObj(dbp.db.subitems) && !isObj(dbp.db.deps))) return ids
  const old = Array.isArray(row.props[p.id]) ? row.props[p.id] : [], sub = subCfg(dbp), dep = depCfg(dbp)
  if (sub && p === sub.pp) {
    const ban = subDescIds(dbp, row.id)
    ids = ids.filter((id) => id !== row.id && !ban.has(id))
    const fresh = ids.filter((id) => !old.includes(id))
    return ids.length > 1 ? [fresh.length ? fresh[fresh.length - 1] : ids[0]] : ids
  }
  if (sub && p === sub.cp) {
    const ban = new Set([row.id, ...subAncestors(dbp, row.id)])
    ids = ids.filter((id) => !ban.has(id))
    for (const id of ids) {
      if (old.includes(id)) continue
      const c = pageById(id), ups = c && isObj(c.props) && Array.isArray(c.props[sub.pp.id]) ? c.props[sub.pp.id] : []
      for (const u of ups) { const o = u !== row.id && pageById(u); if (o) relListEdit(o, sub.cp, id, false) }
      if (ups.length) delete c.props[sub.pp.id]
    }
    return ids
  }
  if (dep && (p === dep.bp || p === dep.sp)) return ids.filter((id) => id !== row.id && (old.includes(id) || !(p === dep.bp ? depReaches(dbp, dep, row.id, id) : depReaches(dbp, dep, id, row.id))))
  return ids
}
/** afterRowInsert에서(복제·가져오기로 들어온 행): 상위는 하나만, 이미 다른 상위가 있는 행은 하위로 데려오지 않는다(사본이 원본의 하위 항목을 빼앗지 않게). */
function hierOnInsert(dbp, row) {
  const sub = isObj(dbp.db.subitems) ? subCfg(dbp) : null
  if (!sub) return
  const ups = row.props[sub.pp.id], ks = row.props[sub.cp.id]
  if (Array.isArray(ups)) { const one = ups.filter((id) => id !== row.id && pageById(id)).slice(0, 1); if (one.length) row.props[sub.pp.id] = one; else delete row.props[sub.pp.id] }
  if (Array.isArray(ks)) {
    const keep = ks.filter((id) => { const c = id !== row.id && pageById(id); return c && !(isObj(c.props) && Array.isArray(c.props[sub.pp.id]) && c.props[sub.pp.id].some((x) => x !== row.id && pageById(x))) })
    if (keep.length) row.props[sub.cp.id] = keep; else delete row.props[sub.cp.id]
  }
}
/** 하위 항목이 켜진 표에서 행 끌기를 맡는가 */
function subDragOn(dbId, viewId) {
  const d = dbPageOf(dbId), v = viewOf(dbId, viewId)
  return !!d && !!v && v.type === 'table' && subMode(d, v) === 'nested'
}
/** 표 행 끌기(하위 항목): 행의 가운데에 놓으면 그 행의 하위로, 위·아래 가장자리에 놓으면 그 행과 같은 단계로(정렬이 없으면 순서도). 자기 자손 쪽으로는 놓을 수 없다. */
function onSubRowDrag(e, dbId, viewId, rowId, tr) {
  const table = tr.closest('.db-table'), src = tr.closest('.db-grp.leaf'), from = src ? { g: src.dataset.g, s: src.dataset.s } : null
  let moved = false
  if (src) window.addEventListener('pointerup', () => { if (moved) DBG.dragAt = Date.now() }, { once: true, capture: true })
  const clear = () => { for (const c of table.querySelectorAll('.sub-drop')) c.classList.remove('sub-drop') }
  window.addEventListener('pointerup', clear, { once: true })
  dbDrag(e, {
    ghost: () => (pageById(rowId) || {}).title || tt('제목 없음'),
    click: () => rowMenu(rowId, tr.querySelector('.db-rh')),
    locate: (x, y, line) => {
      moved = true
      clear()
      line.hidden = true
      const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId)
      if (!dbp || !view) return null
      const rows = Array.from(table.querySelectorAll('.db-tr[data-row]'))
      if (!rows.length) return null
      let i = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return y >= b.top && y < b.bottom }), zone = 'into'
      if (i < 0) { if (y < rows[rows.length - 1].getBoundingClientRect().bottom) return null; i = rows.length - 1; zone = 'root' } // 맨 아래 빈 곳: 최상위로, 맨 뒤에
      else { const b = rows[i].getBoundingClientRect(), f = (y - b.top) / b.height; zone = f < 0.28 ? 'before' : f > 0.72 ? 'after' : 'into' }
      let ref = rows[i]
      const next = rows[i + 1]
      if (zone === 'after' && next && +next.dataset.depth > +ref.dataset.depth) { ref = next; zone = 'before' } // 펼친 행의 아래 가장자리 = 첫 하위 항목 앞
      const refId = ref.dataset.row
      if (zone !== 'root' && (refId === rowId || subDescIds(dbp, rowId).has(refId))) return null
      const b = ref.getBoundingClientRect(), tb = table.getBoundingClientRect(), tc = ref.querySelector('.db-td.title')
      if (zone === 'into') ref.classList.add('sub-drop')
      else { const left = Math.max(tb.left, (tc ? tc.getBoundingClientRect().left : b.left) + (zone === 'root' ? 0 : (+ref.dataset.depth || 0) * SUB_INDENT)); showLine(line, { left, width: Math.max(40, Math.min(tb.right, b.right) - left) }, zone === 'before' ? b.top : b.bottom) }
      const grp = ref.closest('.db-grp.leaf')
      return { ref: refId, zone, g: grp ? grp.dataset.g : undefined, s: grp ? grp.dataset.s : undefined, grouped: !!grp }
    },
    drop: (t) => dbCommit(() => subDrop(dbId, viewId, rowId, t, from)),
  })
}
function subDrop(dbId, viewId, rowId, t, from) {
  const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId), row = pageById(rowId), ref = pageById(t.ref), tree = dbp && subTree(dbp)
  if (!tree || !view || !row || !ref) return
  if (t.grouped && from) groupDrop(dbp, view, row, t, from)
  const parent = t.zone === 'into' ? ref.id : t.zone === 'root' ? null : tree.up.get(ref.id) || null
  if (!subSetParent(dbp, row, parent)) return
  if (!view.sorts.length) {
    if (t.zone === 'into') { const ks = (subTree(dbp).kids.get(ref.id) || []).filter((k) => k.id !== rowId); moveRowPage(rowId, ks.length ? ks[ks.length - 1].id : ref.id, true) }
    else if (t.zone === 'root') { const all = dbRows(dbp).filter((r) => r.id !== rowId); if (all.length) moveRowPage(rowId, all[all.length - 1].id, true) }
    else moveRowPage(rowId, ref.id, t.zone === 'after')
  }
  if (t.zone === 'into' && !subLocal(dbId, viewId)) subOpenWrite(view, (set) => set.add(ref.id))
  dbCacheClear()
}
/** 제목 옆 표시: ⛔ 차단됨(끝나지 않은 선행 항목이 있다) */
function hierMarks(row) {
  const dbp = row && row.parent ? dbPageOf(row.parent) : null
  if (!dbp || !isObj(dbp.db.deps)) return null
  const bl = depBlockers(dbp, row)
  return bl.length ? h('span', { class: 'db-blocked', title: tt('차단됨 — 끝나지 않은 선행 항목: {items}', { items: bl.map((r) => r.title || tt('제목 없음')).join(', ') }) }, svgIcon('ban')) : null
}
/** 보드·갤러리 카드의 하위 항목 배지: "↳ 완료/전체"와 진행 막대(완료를 읽을 속성이 없으면 개수만) */
function hierBadge(dbp, r, el) {
  const t = isObj(dbp.db.subitems) ? subTree(dbp) : null, ks = t && t.kids.get(r.id)
  if (!ks || !ks.length) return
  const dp = doneProp(dbp), done = dp ? ks.filter((k) => valDone(k, dp)).length : 0
  el.append(h('div', { class: 'cp sub-badge', title: dp ? tt('하위 항목 {total}개 중 {done}개 완료', { total: ks.length, done }) : tt('하위 항목 {n}개', { n: ks.length }) }, '↳ ', dp ? `${done}/${ks.length}` : String(ks.length),
    dp ? h('i', { class: 'bar' }, h('b', { style: `width:${Math.round((done / ks.length) * 100)}%` })) : null))
}
/** 행 페이지(옆 창 포함)의 속성 영역: 상위 경로 · 하위 항목(진행률, 추가) · 차단됨 */
function hierRowPanel(box, row, dbp, edit) {
  if (row.tpl || (!isObj(dbp.db.subitems) && !isObj(dbp.db.deps))) return
  const pm = pageMap(), t = subTree(dbp)
  const chip = (r, mark) => h('a', { class: 'db-rel', href: '#p/' + r.id, title: tt('이 행 열기'), onclick: (e) => relChipClick(e, r.id) }, mark || '', pageIcon(r), ' ', r.title || tt('제목 없음'))
  const line = (cls, icon, name, kids) => h('div', { class: 'db-prop db-hier ' + cls }, h('div', { class: 'k' }, h('span', { class: 'pi' }, uiIcon(icon)), h('span', { class: 'pn' }, name)), h('div', { class: 'v' }, [kids].flat(3)))
  if (t) {
    const ups = subAncestors(dbp, row.id).reverse().map((id) => pm.get(id)).filter(Boolean)
    if (ups.length) box.append(line('up', '↰', tt('상위 경로'), ups.flatMap((r, i) => [i ? h('span', { class: 'faint' }, '›') : null, chip(r)])))
    const ks = t.kids.get(row.id) || [], dp = doneProp(dbp), done = dp ? ks.filter((k) => valDone(k, dp)).length : 0
    if (ks.length || edit) box.append(line('kids', '↳', tt('하위 항목 진행'), [
      ks.length ? h('span', { class: 'faint sum' }, dp ? tt('{done}/{total} 완료 ({pct}%)', { done, total: ks.length, pct: Math.round((done / ks.length) * 100) }) : tt('{n}개', { n: ks.length })) : null,
      ks.map((k) => chip(k, dp ? h('span', { class: 'dn' }, svgIcon(valDone(k, dp) ? 'circle-check' : 'circle')) : null)),
      edit ? h('button', { class: 'db-sub-new', type: 'button', onclick: (e) => subAddFromPage(dbp.id, row.id, e.currentTarget) }, ico(tt('+ 하위 항목 추가'))) : null]))
  }
  const bl = depBlockers(dbp, row)
  if (bl.length) box.append(line('blocked', '⛔', tt('차단됨'), [h('span', { class: 'faint' }, tt('끝나지 않은 선행 항목')), bl.map((r) => chip(r))]))
}
function subAddFromPage(dbId, parentId, anchor) {
  promptPop(anchor.getBoundingClientRect(), tt('새 하위 항목 이름'), '', (name) => commit(() => subNewChild(dbId, parentId, name.trim())), true)
}
/** 진행률 롤업(하위 항목의 완료 비율)을 만든다(commit 안에서). 완료를 읽을 상태·체크박스 속성이 없으면 체크박스 "완료"를 만든다. */
function subAddProgress(dbp) {
  const cfg = subCfg(dbp)
  if (!cfg) return null
  let dp = doneProp(dbp)
  if (!dp) { dp = { id: uid('c'), name: hierName(dbp, tt('완료')), type: 'checkbox' }; dbp.db.props.push(dp) }
  const p = { id: uid('c'), name: hierName(dbp, tt('진행률')), type: 'rollup', rel: cfg.cp.id, target: dp.id, calc: 'percent_done', format: 'number' }
  dbp.db.props.push(p)
  dbCacheClear()
  return p
}
function hierName(dbp, base) {
  const names = new Set(dbp.db.props.map((p) => p.name))
  let n = base
  for (let i = 2; names.has(n); i++) n = `${base} ${i}`
  return n
}
/** 켤 때 고를 수 있는 기존 속성: 이 DB를 향한 관계형(짝이 없거나, 짝도 이 DB의 다른 속성) 가운데 다른 쪽 기능이 쓰지 않는 것 */
function hierCandidates(dbp, kind) {
  const other = kind === 'subitems' ? depCfg(dbp) : subCfg(dbp), used = new Set(other ? Object.values(other).filter(isObj).map((p) => p.id) : [])
  return dbp.db.props.filter((p) => { if (p.type !== 'relation' || p.db !== dbp.id || used.has(p.id)) return false; const q = pairOf(p); return !p.pair || (!!q && q !== p && q.db === dbp.id && q.pair === p.id && !used.has(q.id)) })
}
/** 켜기(commit 안에서). kind: 'subitems' | 'deps'. pick: 기존 관계형 속성 id(상위 항목 / 선행 항목으로 쓴다). 없으면 속성 쌍을 새로 만든다. */
function hierEnable(dbp, kind, pick = '') {
  if (!dbp) return
  const sub = kind === 'subitems', names = sub ? [tt('상위 항목'), tt('하위 항목')] : [tt('선행 항목'), tt('후행 항목')]
  let a = (pick && hierCandidates(dbp, kind).find((p) => p.id === pick)) || null, b = a ? pairOf(a) : null
  if (a && !b) { delete a.pair; pairRelation(dbp, a); b = pairOf(a) }
  if (!a || !b) {
    a = { id: uid('c'), name: hierName(dbp, names[0]), type: 'relation', db: dbp.id }
    b = { id: uid('c'), name: hierName(dbp, names[1]), type: 'relation', db: dbp.id, pair: a.id }
    a.pair = b.id
    dbp.db.props.push(a, b)
    if (sub) for (const v of dbAllViews(dbp)) v.hidden = [...v.hidden, a.id, b.id] // 중첩으로 보이므로 열은 숨겨 둔다(보기 설정에서 켤 수 있다)
  }
  if (sub) {
    dbp.db.subitems = { parent: a.id, children: b.id }
    dbCacheClear()
    for (const r of dbRows(dbp)) { const ids = relIds(r, a); if (ids.length > 1 || ids.includes(r.id)) setRelation(r, a, ids.filter((x) => x !== r.id).slice(0, 1)) } // 상위는 하나만
  } else dbp.db.deps = { blockedBy: a.id, blocking: b.id, shift: 'overlap', weekends: false }
  dbCacheClear()
}
/** 끄기(commit 안에서). remove면 속성 쌍도 지운다. */
function hierDisable(dbp, kind, remove) {
  if (!dbp) return
  const sub = kind === 'subitems', cfg = sub ? subCfg(dbp) : depCfg(dbp), ids = cfg ? (sub ? [cfg.pp.id, cfg.cp.id] : [cfg.bp.id, cfg.sp.id]) : []
  delete dbp.db[kind]
  if (sub) for (const v of dbAllViews(dbp)) { delete v.sub; delete v.subOpen }
  if (remove) for (const id of ids) if (propById(dbp, id)) deleteProp(dbp.id, id)
  dbCacheClear()
}
/** 보기 설정 팝오버의 두 줄: 하위 항목 · 종속성 */
function hierSettingsRows(box, dbId, viewId, at) {
  const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId)
  if (!dbp || !view) return
  const anchor = { getBoundingClientRect: () => at }, sub = subCfg(dbp), dep = depCfg(dbp)
  const lab = (pairs, k) => (pairs.find(([x]) => x === k) || ['', ''])[1]
  box.append(popBtn(tt('↳ 하위 항목: {mode}', { mode: sub ? lab(SUB_MODES, subMode(dbp, view)) : tt('꺼짐') }), () => openSubPop(dbId, viewId, anchor), 'hier-sub'),
    popBtn(withIcon('route', tt('종속성: {mode}', { mode: dep ? lab(DEP_SHIFTS, dep.shift) : tt('꺼짐') })), () => openDepPop(dbId, viewId, anchor), 'hier-dep'))
}
function hierOffUI(box, dbId, kind, hint, label, pickLabel) {
  const cands = hierCandidates(dbPageOf(dbId), kind)
  let pick = ''
  box.append(h('div', { class: 'faint pad hint' }, hint))
  if (cands.length) box.append(setRow(pickLabel, popSel([['', tt('새 속성 쌍 만들기')], ...cands.map((p) => [p.id, p.name, 'arrow-left-right'])], '', (v) => { pick = v })))
  box.append(popBtn(label, () => { if (dbLockGuard(dbId)) return; popCommit(() => hierEnable(dbPageOf(dbId), kind, pick)) }, 'wide hier-on'))
}
function hierOffBtns(dbId, kind) {
  const off = (remove) => { if (dbLockGuard(dbId)) return; popCommit(() => hierDisable(dbPageOf(dbId), kind, remove)) }
  return h('div', { class: 'acts' }, popBtn(tt('끄기 (속성은 남김)'), () => off(false), 'hier-off'), popBtn(tt('🗑 끄고 속성 쌍 삭제'), () => off(true), 'danger hier-del'))
}
function openSubPop(dbId, viewId, anchor) {
  openPop(anchor, () => {
    const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId)
    if (!dbp || !view) return null
    const box = h('div', { class: 'hpop' }, h('div', { class: 'sec' }, tt('하위 항목'))), cfg = subCfg(dbp)
    if (!cfg) { hierOffUI(box, dbId, 'subitems', tt('행 아래에 행을 중첩합니다. 이 데이터베이스를 향한 양방향 관계형 속성 쌍(상위 항목 / 하위 항목)으로 저장합니다.'), tt('하위 항목 켜기'), tt('상위 항목 속성')); return box }
    const V = (fn) => { if (viewLockGuard(dbId, viewId)) { rebuildPop(); return } popCommit(() => { const v = viewOf(dbId, viewId); if (v) fn(v) }) }
    box.append(setRow(tt('이 보기에서'), popSel(SUB_MODES, subMode(dbp, view), (m) => V((v) => { if (m === 'nested') delete v.sub; else v.sub = m }))))
    if (subMode(dbp, view) === 'nested') {
      if (SUB_NEST_VIEWS.has(view.type)) box.append(h('div', { class: 'row' },
        popBtn(tt('모두 펼치기'), () => V((v) => subOpenWrite(v, (set) => { for (const id of subTree(dbPageOf(dbId)).kids.keys()) set.add(id) })), 'hier-open'),
        popBtn(tt('모두 접기'), () => V((v) => { delete v.subOpen }), 'hier-close')))
      else box.append(h('div', { class: 'faint pad hint' }, tt('이 레이아웃에서는 중첩하지 않고 따로 보여 줍니다(보드·갤러리 카드에는 하위 항목 수와 진행률 배지가 붙습니다).')))
    }
    box.append(h('div', { class: 'faint pad hint' }, tt('속성: {parent}(상위) · {child}(하위). 표에서 행을 다른 행 위로 끌면 그 행의 하위 항목이 됩니다. 필터에 맞는 하위 항목의 상위는 맞지 않아도 흐리게 보여 줍니다.', { parent: cfg.pp.name, child: cfg.cp.name })))
    const has = dbp.db.props.some((p) => p.type === 'rollup' && p.rel === cfg.cp.id && p.calc === 'percent_done')
    box.append(popBtn(has ? tt('◔ 진행률 롤업이 있습니다') : tt('◔ 진행률 롤업 추가 (하위 항목 완료 비율)'), () => { if (has || dbLockGuard(dbId)) return; popCommit(() => subAddProgress(dbPageOf(dbId))) }, 'wide hier-prog'))
    box.append(hierOffBtns(dbId, 'subitems'))
    return box
  }, { cls: 'wide', sheet: true })
}
function openDepPop(dbId, viewId, anchor) {
  openPop(anchor, () => {
    const dbp = dbPageOf(dbId), view = viewOf(dbId, viewId)
    if (!dbp || !view) return null
    const box = h('div', { class: 'hpop' }, h('div', { class: 'sec' }, tt('종속성'))), cfg = depCfg(dbp)
    if (!cfg) { hierOffUI(box, dbId, 'deps', tt('어떤 항목이 끝나야 다음 항목을 시작할 수 있는지 잇습니다. 이 데이터베이스를 향한 양방향 관계형 속성 쌍(선행 항목 / 후행 항목)으로 저장하고, 타임라인 보기에 화살표로 그립니다.'), tt('종속성 켜기'), tt('선행 항목 속성')); return box }
    const D = (fn) => { if (dbLockGuard(dbId)) { rebuildPop(); return } popCommit(() => { const d = dbPageOf(dbId); if (d && isObj(d.db.deps)) fn(d.db.deps) }) }
    const dates = dbp.db.props.filter((p) => p.type === 'date'), dd = depDates(dbp)
    box.append(setRow(tt('날짜 자동 이동'), popSel(DEP_SHIFTS, cfg.shift, (m) => D((d) => { d.shift = m }))),
      setToggle(tt('주말 건너뛰기'), cfg.weekends, (on) => D((d) => { d.weekends = !!on })),
      setRow(tt('날짜 기준'), popSel([['', dd ? tt('자동 ({name})', { name: dd.dp.name }) : tt('자동')], ...dates.map((p) => [p.id, p.name])], propById(dbp, dbp.db.deps.date) ? dbp.db.deps.date : '', (id) => D((d) => { if (id) d.date = id; else delete d.date }))))
    if (view.type === 'timeline') box.append(setToggle(tt('이 보기에 화살표 보이기'), !(isObj(view.timeline) && view.timeline.deps === false), (on) => {
      if (viewLockGuard(dbId, viewId)) { rebuildPop(); return }
      popCommit(() => { const v = viewOf(dbId, viewId); if (!v) return; v.timeline = { ...(isObj(v.timeline) ? v.timeline : {}) }; if (on) delete v.timeline.deps; else v.timeline.deps = false })
    }))
    box.append(h('div', { class: 'faint pad hint' }, tt('속성: {pred}(선행) · {succ}(후행). 타임라인에서 막대 끝의 점을 끌어 다른 행에 놓으면 이어지고, 화살표를 누르면 끊깁니다. 선행 항목의 날짜가 바뀌면 후행 항목이 따라 옮겨집니다(실행 취소 한 번). 후행이 선행이 끝나기 전에 시작하면 화살표가 빨갛게 됩니다.', { pred: cfg.bp.name, succ: cfg.sp.name })
      + (doneProp(dbp) ? '' : ' ' + tt('상태나 체크박스 속성이 있으면 끝나지 않은 선행 항목이 있는 행에 ⛔를 붙입니다.'))))
    box.append(hierOffBtns(dbId, 'deps'))
    return box
  }, { cls: 'wide', sheet: true })
}
// 종속성 ------------------------------------------------------------------------------------
/** 후행 방향으로 from에서 to에 닿는가(순환 검사) */
function depReaches(dbp, cfg, from, to) {
  const pm = pageMap(), seen = new Set(), stack = [from]
  while (stack.length) {
    const id = stack.pop()
    if (id === to) return true
    if (seen.has(id)) continue
    seen.add(id)
    const r = pm.get(id)
    if (r) for (const n of relIds(r, cfg.sp)) stack.push(n)
  }
  return false
}
/** 끝나지 않은 선행 항목들(이 행이 이미 끝났거나, 완료를 읽을 속성이 없으면 []) */
function depBlockers(dbp, row) {
  const cfg = depCfg(dbp), dp = cfg && doneProp(dbp)
  if (!dp || valDone(row, dp)) return []
  return relRows(row, cfg.bp).filter((r) => r && !valDone(r, dp))
}
/** 자동 이동에 쓰는 날짜: { dp: 시작(기간) 날짜 속성, ep: 끝 날짜 속성 | null }. db.deps.date → 첫 타임라인 보기의 날짜 → 첫 날짜 속성. */
function depDates(dbp) {
  const isDate = (p) => !!p && p.type === 'date'
  const tls = dbAllViews(dbp).filter((v) => v.type === 'timeline' && isDate(propById(dbp, v.date)))
  let dp = propById(dbp, str((dbp.db.deps || {}).date))
  if (!isDate(dp)) dp = tls.length ? propById(dbp, tls[0].date) : dbp.db.props.find(isDate)
  if (!dp) return null
  const tv = tls.find((v) => v.date === dp.id), c = tv ? tlCfg(dbp, tv) : null
  return { dp, ep: c && c.end ? propById(dbp, c.end) : null }
}
/** commit 앞에서: 자동 이동이 켜진 DB마다 행의 기간(날 번호)을 적어 둔다. 해당 DB가 없으면 null. */
function depWatch() {
  let out = null
  if (!S.doc || !Array.isArray(S.doc.pages)) return out
  for (const d of S.doc.pages) {
    if (!d.db || !isObj(d.db.deps)) continue
    const cfg = depCfg(d), dd = cfg && cfg.shift !== 'none' ? depDates(d) : null
    if (!dd) continue
    const spans = new Map(), preds = new Map(), bid = cfg.bp.id
    for (const r of dbRows(d)) {
      const sp = tlSpan(r, dd.dp, dd.ep); if (sp) spans.set(r.id, sp)
      const bv = r.props && r.props[bid]; preds.set(r.id, Array.isArray(bv) && bv.length ? bv.slice() : null) // 선행 항목(새로 이어진 것을 가려내려고)
    }
    if (!out) out = new Map()
    out.set(d.id, { dp: dd.dp.id, ep: dd.ep ? dd.ep.id : '', spans, preds })
  }
  return out
}
/** commit 뒤에서: 기간이 바뀐 행의 후행 항목들을 설정대로 옮긴다(같은 실행 취소 단계). */
let depHold = false // 휴지통 복원처럼 날짜를 그대로 되돌려야 하는 변경: 후행 항목을 옮기지 않는다
function depSettle(before) {
  if (!before || depHold) return
  dbCacheClear()
  for (const [dbId, b] of before) {
    const d = dbPageOf(dbId), cfg = d && depCfg(d), dd = cfg && cfg.shift !== 'none' ? depDates(d) : null
    if (!dd || dd.dp.id !== b.dp || (dd.ep ? dd.ep.id : '') !== b.ep) continue
    const delta = new Map() // 직접 바뀐 행 → 끝 날짜가 옮겨진 날 수
    for (const r of dbRows(d)) {
      const sp = tlSpan(r, dd.dp, dd.ep), o = b.spans.get(r.id)
      if (!sp) continue
      if (!o) delta.set(r.id, 0)
      else if (sp.s !== o.s || sp.e !== o.e) delta.set(r.id, sp.e - o.e)
    }
    if (delta.size) depCascade(d, cfg, dd, delta)
    // 새로 이어진 종속성(타임라인의 점 끌기 · 관계형 칸에서 고르기 · 일괄 편집): 후행이 선행과 겹치면 선행 다음으로 옮긴다.
    // 새로 이은 후행만 옮긴다 — 그 선행에 이미 있던 다른 후행은 그대로 둔다(skip). 새로 생긴 행(복제·가져오기)은 치지 않는다.
    const link = new Map(), fresh = new Set()
    for (const r of dbRows(d)) {
      if (!b.preds.has(r.id)) continue
      const was = b.preds.get(r.id)
      for (const pid of relIds(r, cfg.bp)) if (!(was && was.includes(pid))) { link.set(pid, 0); fresh.add(r.id) }
    }
    if (!link.size) continue
    const pm = pageMap(), skip = new Set()
    for (const pid of link.keys()) { const pr = pm.get(pid); if (pr) for (const sid of relIds(pr, cfg.sp)) if (!fresh.has(sid)) skip.add(sid) }
    depCascade(d, cfg, dd, link, skip)
  }
}
const depWorkday = (n) => { const w = dayDate(n).getUTCDay(); return w !== 0 && w !== 6 }
/** delta(움직인 행 → 끝 날짜 변화)에서 시작해 후행 항목을 선행 → 후행 차례로 옮긴다. 직접 바뀐 행과 skip의 행은 건드리지 않는다. 옮긴 행 수를 돌려준다. */
function depCascade(dbp, cfg, dd, delta, skip = null) {
  const user = new Set(delta.keys()), pm = pageMap(), order = [], seen = new Set()
  const visit = (id) => { if (seen.has(id)) return; seen.add(id); const r = pm.get(id); if (r) for (const n of relIds(r, cfg.sp)) visit(n); order.push(id) }
  for (const id of user) visit(id)
  order.reverse() // 위상 순서(순환은 먼저 만난 쪽에서 끊긴다)
  let moved = 0
  for (const id of order) {
    if (user.has(id) || (skip && skip.has(id))) continue
    const row = pm.get(id), sq = row && tlSpan(row, dd.dp, dd.ep)
    if (!sq) continue
    const preds = relRows(row, cfg.bp).map((p) => ({ p, sp: p && tlSpan(p, dd.dp, dd.ep) })).filter((x) => x.sp)
    const hot = preds.filter((x) => delta.has(x.p.id))
    if (!hot.length) continue
    let ns = sq.s
    if (cfg.shift === 'gap') ns += Math.max(...preds.map((x) => delta.get(x.p.id) || 0)) // 간격 유지: 선행이 옮겨진 만큼(여럿이면 가장 늦게 미는 쪽)
    for (const x of hot) if (ns <= x.sp.e) ns = x.sp.e + 1 // 겹치면 선행이 끝난 다음 날로
    if (cfg.weekends) while (!depWorkday(ns)) ns++
    if (ns === sq.s) continue
    let ne = ns + (sq.e - sq.s)
    if (cfg.weekends) { // 일하는 날 수를 지킨다
      let work = 0
      for (let n = sq.s + 1; n <= sq.e; n++) if (depWorkday(n)) work++
      for (ne = ns; work > 0;) { ne++; if (depWorkday(ne)) work-- }
    }
    tlSetSpan(row, dd.dp, dd.ep, ns, ne)
    delta.set(id, ne - sq.e)
    moved++
  }
  if (moved) { dbCacheClear(); toast(tt('종속성에 따라 {n}개 항목의 날짜를 옮겼습니다', { n: moved }), 2200) }
  return moved
}
/** 종속성 잇기: pred가 끝나야 succ를 시작한다. 겹치면(자동 이동이 켜져 있을 때) succ를 pred 다음으로 옮긴다. */
function depLink(dbId, predId, succId) {
  const dbp = dbPageOf(dbId), cfg = dbp && depCfg(dbp), a = pageById(predId), b = pageById(succId)
  if (!cfg || !a || !b || a === b || a.parent !== dbId || b.parent !== dbId) return false
  if (relIds(b, cfg.bp).includes(predId)) { toast(tt('이미 이어져 있습니다')); return false }
  if (depReaches(dbp, cfg, succId, predId)) { toast(tt('순환하는 종속성은 만들 수 없습니다')); return false }
  dbCommit(() => {
    const d = dbPageOf(dbId), c = d && depCfg(d), x = pageById(predId), y = pageById(succId)
    if (!c || !x || !y) return
    setRelation(y, c.bp, [...relIds(y, c.bp), predId])
    y.updated = nowIso() // 겹치는 후행을 선행 다음으로 옮기는 일과 그 뒤의 연쇄는 commit의 depSettle이 맡는다(새로 이어진 종속성)
  })
  return true
}
function depUnlink(dbId, predId, succId) {
  dbCommit(() => {
    const d = dbPageOf(dbId), c = d && depCfg(d), y = pageById(succId)
    if (!c || !y) return
    setRelation(y, c.bp, relIds(y, c.bp).filter((id) => id !== predId))
    y.updated = nowIso()
  })
  toast(tt('종속성을 끊었습니다 (Ctrl+Z로 되돌리기)'), 1800)
}
/** 화살표 길: 선행 막대의 오른쪽 끝 → 후행 막대의 왼쪽 끝(직각으로 꺾는다) */
function depPath(x1, y1, x2, y2) {
  const k = 10, r = (n) => Math.round(n * 10) / 10
  if (x2 - k >= x1 + k) return `M${r(x1)},${r(y1)}H${r(x1 + k)}V${r(y2)}H${r(x2)}`
  const my = y1 + (y2 >= y1 ? 1 : -1) * (TL_ROW / 2)
  return `M${r(x1)},${r(y1)}H${r(x1 + k)}V${r(my)}H${r(x2 - k)}V${r(y2)}H${r(x2)}`
}
/** 타임라인을 그린 뒤: 종속성 화살표(SVG)와, 편집 모드면 막대 끝의 점(끌어서 잇기). g: { edit, sideW, W, dp, ep } */
function depDecorate(dbp, view, inner, g) {
  const cfg = depCfg(dbp)
  if (!cfg || (isObj(view.timeline) && view.timeline.deps === false)) return
  const dbId = dbp.id, svg = sv('svg', { class: 'tl-deps', style: `left:${g.sideW}px;width:${g.W}px;height:0` })
  inner.append(svg)
  const draw = () => {
    if (!inner.isConnected) return
    const d = dbPageOf(dbId), c = d && depCfg(d), ib = inner.getBoundingClientRect(), geo = new Map(), pm = pageMap()
    if (!c) return
    for (const bar of inner.querySelectorAll('.tl-barx[data-row]')) {
      const r = bar.getBoundingClientRect()
      geo.set(bar.dataset.row, { x1: r.left - ib.left - g.sideW, x2: r.right - ib.left - g.sideW, y: r.top - ib.top + r.height / 2, bar })
    }
    svg.style.height = inner.offsetHeight + 'px'
    svg.replaceChildren()
    for (const el of inner.querySelectorAll('.tl-dot')) el.remove()
    for (const [id, a] of geo) {
      const row = pm.get(id)
      if (!row) continue
      const sa = tlSpan(row, g.dp, g.ep)
      for (const sid of relIds(row, c.sp)) {
        const b = geo.get(sid), nx = pm.get(sid)
        if (!b || !nx) continue
        const sb = tlSpan(nx, g.dp, g.ep), bad = !!sa && !!sb && sb.s <= sa.e, path = depPath(a.x2, a.y, b.x1, b.y)
        const grp = sv('g', { class: 'tl-dep' + (bad ? ' bad' : ''), 'data-from': id, 'data-to': sid },
          sv('title', null, `${row.title || tt('제목 없음')} → ${nx.title || tt('제목 없음')}` + (bad ? '\n' + tt('후행 항목이 선행 항목이 끝나기 전에 시작합니다') : '') + (g.edit ? '\n' + tt('눌러서 종속성 끊기') : '')),
          sv('path', { class: 'hit', d: path }), sv('path', { class: 'ln', d: path }), sv('path', { class: 'hd', d: `M${Math.round(b.x1 * 10) / 10},${Math.round(b.y * 10) / 10}l-6,-4v8z` }))
        if (g.edit) grp.addEventListener('click', (e) => { e.stopPropagation(); depUnlink(dbId, id, sid) })
        svg.append(grp)
      }
      if (g.edit) {
        const dot = h('i', { class: 'tl-dot', title: tt('끌어서 다른 행에 놓으면 종속성을 만듭니다 (이 항목 → 놓은 항목)'), dataset: { row: id }, style: `left:${Math.round(a.x2 + 3)}px` })
        dot.addEventListener('pointerdown', (e) => depDotDrag(e, dbId, id, inner, svg, a))
        a.bar.parentNode.append(dot)
      }
    }
  }
  inner._depDraw = draw // 막대를 끄는 동안 다시 그린다(tlDrag)
  onSized(inner, draw)
}
/** 막대 끝의 점 끌기: 다른 행 위에 놓으면 종속성(이 행 → 놓은 행)을 만든다. Esc로 취소. */
function depDotDrag(e, dbId, rowId, inner, svg, a) {
  if (e.button !== 0) return
  e.preventDefault(); e.stopPropagation()
  closePop(); closeMenu()
  const line = sv('path', { class: 'tl-dep-new' })
  svg.append(line)
  let target = null
  const clear = () => { for (const el of inner.querySelectorAll('.tl-row.dep-on')) el.classList.remove('dep-on') }
  const move = (ev) => {
    const r = svg.getBoundingClientRect()
    line.setAttribute('d', `M${a.x2},${a.y}L${ev.clientX - r.left},${ev.clientY - r.top}`)
    clear()
    const el = document.elementFromPoint(ev.clientX, ev.clientY), row = el && el.closest ? el.closest('.tl-row[data-row]') : null
    target = row && inner.contains(row) && row.dataset.row !== rowId ? row.dataset.row : null
    if (target) row.classList.add('dep-on')
  }
  const end = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', key, true)
    document.body.classList.remove('db-dragging')
    line.remove(); clear()
  }
  const up = () => { end(); if (target) depLink(dbId, rowId, target) }
  const key = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); target = null; end() } }
  document.body.classList.add('db-dragging')
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', key, true)
}

