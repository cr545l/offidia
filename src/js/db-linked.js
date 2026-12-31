// ---- 링크된 데이터베이스 보기 -------------------------------------------------------------
// 링크된 보기 = views 배열을 가진 database 블록: { type: 'database', db: 원본 DB 페이지 id, views: [...] }.
// 속성 구조와 행은 원본과 함께 쓰고, 보기 묶음(보기 종류·필터·정렬·숨김·열 너비·순서)만 이 블록의 것이다.
// 보기마다 원본이 다를 수 있다: 보기의 db가 그 탭의 원본(노션의 "여러 데이터베이스를 탭으로 보여 주는 링크된 보기"). 없으면 블록의 db.
// 보기 id는 같은 원본 안에서 유일해야 한다(viewOf가 원본 + id로 찾는다) — 블록을 복제하면 linkedFix가 새 id를 준다.
// 데이터베이스 레이아웃의 탭(db.layout.tabs — db-row-layout.js)도 같은 모양 { id, db, views }이라 여기 함수들이 함께 찾는다.
/** 링크된 보기 블록 b의 보기 v가 보여 주는 원본 DB id */
const viewSrc = (b, v) => (isObj(v) && str(v.db)) || b.db
/** database 블록이 지금 보여 주는 DB 페이지: 링크된 보기면 지금 탭의 원본(없으면 블록의 원본 → 남아 있는 아무 탭의 원본) */
function blockDb(b) {
  if (!Array.isArray(b.views) || !b.views.length) return dbPageOf(b.db)
  const id = DBUI.view.get(b.id), v = b.views.find((x) => x.id === id) || b.views[0]
  return dbPageOf(viewSrc(b, v)) || dbPageOf(b.db) || b.views.map((x) => dbPageOf(viewSrc(b, x))).find(Boolean) || null
}
function linkedBlock(lk) {
  if (!lk) return null
  for (const p of S.doc.pages) for (const b of p.blocks) if (b.id === lk) return b.type === 'database' && Array.isArray(b.views) ? b : null
  return layTabById(lk) // 데이터베이스 레이아웃의 탭
}
function linkedBlocksOf(dbId) {
  const out = []
  for (const p of S.doc.pages) for (const b of p.blocks) if (b.type === 'database' && Array.isArray(b.views) && (b.db === dbId || b.views.some((v) => viewSrc(b, v) === dbId))) out.push(b)
  for (const t of layTabsAll(true)) if (t.db === dbId || t.views.some((v) => viewSrc(t, v) === dbId)) out.push(t)
  return out
}
/** 링크된 블록 b에서 dbId를 보여 주는 보기들 */
const linkedViewsIn = (b, dbId) => b.views.filter((v) => viewSrc(b, v) === dbId)
function linkedView(dbId, viewId) {
  for (const b of linkedBlocksOf(dbId)) { const v = b.views.find((x) => x.id === viewId && viewSrc(b, x) === dbId); if (v) return v }
  return null
}
/** 이 자리(lk: 링크된 블록 id, 없으면 원본)의 보기 목록(탭). 링크된 보기는 원본이 다른 탭도 함께 */
function dbViews(dbp, lk) {
  const b = linkedBlock(lk)
  return b && b.views.some((v) => viewSrc(b, v) === dbp.id) ? b.views : dbp.db.views
}
/** 원본의 보기 + 모든 링크된 보기 중 이 원본을 보여 주는 것(속성을 지우거나 바꿀 때 함께 손본다) */
const dbAllViews = (dbp) => [...dbp.db.views, ...linkedBlocksOf(dbp.id).flatMap((b) => linkedViewsIn(b, dbp.id))]
/** 이 보기가 들어 있는 보기 목록(배열) */
function viewList(dbId, viewId) {
  const d = dbPageOf(dbId)
  if (!d) return []
  if (d.db.views.some((v) => v.id === viewId)) return d.db.views
  for (const b of linkedBlocksOf(dbId)) if (linkedViewsIn(b, dbId).some((v) => v.id === viewId)) return b.views
  return d.db.views
}
/** 그 목록의 "지금 보기" 열쇠(DBUI.view): 링크된 블록 id 또는 DB id */
function viewKey(dbId, viewId) {
  const d = dbPageOf(dbId)
  if (d && !d.db.views.some((v) => v.id === viewId)) for (const b of linkedBlocksOf(dbId)) if (linkedViewsIn(b, dbId).some((v) => v.id === viewId)) return b.id
  return dbId
}
/** 그 보기를 그린 DB 화면의 선택자(같은 DB가 원본·링크된 보기로 여러 군데 있을 수 있다) */
const dbRootSel = (dbId, viewId) => `.db[data-db="${CSS.escape(dbId)}"]` + (viewId ? `[data-view="${CSS.escape(viewId)}"]` : '')
const lkOf = (el) => { const r = el && el.closest && el.closest('.db'); return r ? r.dataset.lk || '' : '' }
/** database 블록을 그릴 때: 링크된 보기면 블록 id(아니면 ''). 문서는 바꾸지 않는다(보기 id 손질은 linkedFix가 변경·정규화 때 한다). */
const linkedKey = (b) => (Array.isArray(b.views) ? b.id : '')
/**
 * 링크된 보기의 보기 묶음을 손본다: 비었으면 표 보기 하나를 넣고, 같은 DB의 원본·다른 링크된 블록과 보기 id가 겹치면(블록 복제·붙여넣기)
 * 뒤에 오는 쪽에 새 id를 준다. 새 id는 '원래id~번호'로 문서 내용에서 결정된다(같은 문서를 다시 정규화해도 같은 결과).
 * 그릴 때가 아니라 문서가 바뀔 때(changeHooks)와 정규화(normalizeDoc) 때 부른다 — 읽기만 하는 화면이 문서를 바꾸지 않게. 반환: 바꿨는지
 */
function linkedFix(doc) {
  let changed = false
  const pages = new Map(doc.pages.map((p) => [p.id, p])), byDb = new Map()
  const base = (id) => str(id).split('@')[0] // 동기화 사본의 블록 id는 '원본id@머리id'
  const tabs = layTabsIn(doc), tids = new Set()
  for (const t of tabs) { // 레이아웃 탭 id는 문서 안에서 하나뿐이어야 한다(linkedBlock이 id로 찾는다 — DB를 복제하면 겹친다)
    if (tids.has(t.id)) { let n = 1; while (tids.has(`${t.id}~${n}`)) n++; t.id = `${t.id}~${n}`; changed = true }
    tids.add(t.id)
  }
  const holders = []
  for (const p of doc.pages) for (const b of p.blocks || []) if (b.type === 'database' && Array.isArray(b.views)) holders.push(b)
  for (const b of [...holders, ...tabs]) {
    if (!b.views.length) { const d = pages.get(b.db); if (!d || !d.db) continue; b.views.push(makeView('table', d.db.props, 'v0')); changed = true }
    for (const v of b.views) {
      const d = pages.get(viewSrc(b, v)) // 보기 id는 원본마다 따로 센다(탭마다 원본이 다를 수 있다)
      if (!d || !d.db) continue
      let seen = byDb.get(d.id) // 보기 id → 그 id를 먼저 가진 링크된 블록(원본 DB의 보기면 null)
      if (!seen) { seen = new Map(d.db.views.map((x) => [x.id, null])); byDb.set(d.id, seen) }
      if (!seen.has(v.id)) { seen.set(v.id, b); continue }
      const owner = seen.get(v.id)
      // 동기화 블록의 같은 자리(원본·사본)는 보기도 같은 것이다: id를 그대로 둔다(새로 주면 사본끼리 id를 주고받으며 계속 바뀐다)
      if (owner === b || (owner && base(owner.id) === base(b.id))) continue
      let n = 1
      while (seen.has(`${v.id}~${n}`)) n++
      v.id = `${v.id}~${n}`
      seen.set(v.id, b)
      changed = true
    }
  }
  return changed
}
changeHooks.push(() => { linkedFix(S.doc) }) // 동기화 맞춤(맨 앞 훅) 뒤, 다시 그리기 전
function tagDbRoot(root, opts, view) {
  root.dataset.view = view.id
  if (opts.lk) { root.dataset.lk = opts.lk; root.classList.add('linked') }
}
function linkedTitle(dbp) {
  return h('a', { class: 'db-title db-linked-title', href: '#p/' + dbp.id, title: tt('원본 데이터베이스로 이동 — 이 블록은 링크된 보기입니다(행과 속성은 원본과 같고, 필터·정렬·보기는 따로)') },
    h('span', { class: 'lk' }, svgIcon('arrow-up-right')), dbp.title || tt('제목 없음'))
}
/** 슬래시 "링크된 데이터베이스 보기": 기존 DB를 골라 이 자리에 자체 보기 묶음으로 보여 준다. */
function linkedFromSlash(b, el, empty) {
  const blockId = b.id, rect = caretRect() || el.getBoundingClientRect()
  syncEditable(el); touched()
  const dbs = S.doc.pages.filter((p) => p.db)
  if (!dbs.length) { toast(tt('링크할 데이터베이스가 없습니다. 먼저 /표 로 데이터베이스를 만드세요.')); return }
  openMenu(rect, [{ section: tt('링크할 데이터베이스 고르기') }, ...dbs.map((d) => ({
    label: d.title || tt('제목 없음'), icon: pageIcon(d), hint: ancestors(d).map((a) => a.title || tt('제목 없음')).join(' / ') || null,
    action: () => {
      const blk = blockById(blockId), src = dbPageOf(d.id)
      if (!blk || !src) return
      const views = [makeView('table', src.db.props)]
      commit(() => {
        if (empty && isRich(blk.type) && !htmlToText(blk.html)) { convertBlock(blk, 'database'); blk.db = src.id; blk.views = views }
        else insertAfter(blk.id, newBlock('database', { db: src.id, views }))
      })
    } }))], { keyboard: true, sheet: true })
}
/** 링크된 보기 블록의 보기들 → 각 보기의 원본 속성(propsOf(원본 id))에 맞춰 정규화한 새 목록. 원본이 블록과 같으면 보기의 db는 뺀다 */
function normLinkedViews(b, propsOf) {
  const list = (Array.isArray(b.views) ? b.views : []).filter(isObj)
  if (!list.length) return normalizeDb({ props: propsOf(b.db), views: [] }).views
  const groups = new Map(), out = new Array(list.length), seen = new Set()
  list.forEach((v, i) => { const src = viewSrc(b, v); if (!groups.has(src)) groups.set(src, []); groups.get(src).push(i) })
  for (const [src, idx] of groups) {
    const vs = normalizeDb({ props: propsOf(src), views: idx.map((i) => list[i]) }).views
    idx.forEach((i, k) => { const v = vs[k]; if (src === b.db) delete v.db; else v.db = src; out[i] = v })
  }
  for (const v of out) { while (seen.has(v.id)) v.id += '~'; seen.add(v.id) }
  return out
}
/** normalizeDoc에서: 링크된 보기(블록의 views)와 템플릿 표시(tpl, defaultTemplate)를 정규화한다. */
function normalizeDbExtras(doc, byId) {
  for (const p of doc.pages) {
    const owner = byId.get(p.parent)
    if (p.tpl && owner && owner.db) p.tpl = true; else delete p.tpl
    for (const b of p.blocks) {
      if (b.type !== 'database' || !('views' in b)) continue
      if (!Array.isArray(b.views)) { delete b.views; continue }
      b.views = normLinkedViews(b, (id) => { const d = byId.get(id) || trashedIn(doc, id); return d && d.db ? d.db.props : [] }) // 원본이 휴지통에 있어도 보기 설정을 잃지 않게
    }
  }
  for (const t of layTabsIn(doc)) t.views = normLinkedViews(t, (id) => { const d = byId.get(id) || trashedIn(doc, id); return d && d.db ? d.db.props : [] }) // 데이터베이스 레이아웃의 탭
  for (const p of doc.pages) {
    if (!p.db || !('defaultTemplate' in p.db)) continue
    const t = byId.get(p.db.defaultTemplate)
    if (!(t && t.tpl && t.parent === p.id)) delete p.db.defaultTemplate
  }
}

