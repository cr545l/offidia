// ---- 새 행 템플릿 ---------------------------------------------------------------------
// 템플릿 = DB 아래의 페이지에 tpl: true. 행처럼 속성 값(props)과 본문(blocks)을 가지지만 보기에는 나오지 않는다(dbRows가 뺀다).
// 편집은 행 페이지 편집기 그대로. 기본 템플릿은 db.defaultTemplate(템플릿 페이지 id) — 새 행을 만들 때마다 적용된다.
const dbTemplates = (dbp) => S.doc.pages.filter((q) => q.parent === dbp.id && q.tpl)
const rowBodyEmpty = (row) => !(row.blocks || []).length || (row.blocks.length === 1 && row.blocks[0].type === 'p' && !htmlToText(row.blocks[0].html))
/** 블록 복제: 새 id (링크된 보기의 보기 id도 새로) */
function cloneRowBlocks(list, at = null) {
  const out = JSON.parse(JSON.stringify(list || [])).map((b) => {
    b.id = uid('b')
    if (b.type === 'database' && Array.isArray(b.views)) for (const v of b.views) v.id = uid('v')
    return b
  })
  return at ? resolveDynBlocks(out, at) : out // 템플릿으로 만들 때: 움직이는 날짜 멘션을 그 시각으로(template-dyn-dates.js)
}
/** 템플릿의 아이콘·속성 값(행에 아직 없는 것)·본문(행 본문이 비었을 때)을 행에 복제한다.
 *  at: 템플릿의 오늘 · 지금이 가리킬 시각(반복 템플릿은 그 회차, 아니면 지금) */
function applyTemplate(row, tpl, at = new Date()) {
  if (tpl.icon && !row.icon) row.icon = tpl.icon
  if (!isObj(row.props)) row.props = {}
  const dbp = dbPageOf(tpl.parent)
  for (const [k, v] of Object.entries(isObj(tpl.props) ? tpl.props : {})) {
    if (row.props[k] != null) continue
    const p = dbp && propById(dbp, k)
    if (p && !editableProp(p)) continue // ID 번호 같은 읽기 전용 값은 복제하지 않는다
    if (p && p.type === 'relation') setRelation(row, p, v) // 양방향이면 상대 쪽에도 적는다
    else row.props[k] = JSON.parse(JSON.stringify(v))
    if (p && p.type === 'date' && dateUnitOf(tpl, p)) setDateUnit(row, k, tpl.dateUnit[k]) // 날짜 단위도(db-date-units.js)
  }
  for (const p of dbp ? dbp.db.props : []) { const dy = dynDateOf(tpl, p); if (dy && row.props[p.id] == null) row.props[p.id] = dynDateVal(dy, at) } // 오늘 · 지금
  if (!rowBodyEmpty(tpl) && rowBodyEmpty(row)) row.blocks = cloneRowBlocks(tpl.blocks, at)
  row.updated = nowIso()
}
/** addRow에서: tpl — 템플릿 id, 'none'(빈 페이지), 없으면 기본 템플릿 */
function templateForNewRow(dbp, row, tpl) {
  if (tpl === 'none') return
  const t = pageById(tpl || dbp.db.defaultTemplate)
  if (t && t.tpl && t.parent === dbp.id) applyTemplate(row, t)
}
/** "새로 만들기" 옆 ▾: 템플릿 목록 · 빈 페이지 · 새 템플릿 */
function openTemplateMenu(dbId, viewId, anchor) {
  const rect = anchor.getBoundingClientRect()
  openPop({ getBoundingClientRect: () => rect }, () => {
    const dbp = dbPageOf(dbId)
    if (!dbp) return null
    const box = h('div', { class: 'tpop' }, h('div', { class: 'sec' }, tt('템플릿으로 새로 만들기')))
    const list = dbTemplates(dbp)
    for (const t of list) {
      box.append(h('div', { class: 'row' },
        popBtn([h('span', null, iconNode(t.icon || defaultPageIcon())), h('span', { class: 'tn' }, t.title || tt('제목 없는 템플릿')), dbp.db.defaultTemplate === t.id ? h('span', { class: 'pill' }, tt('기본')) : null,
          t.repeat ? h('span', { class: 'tpl-rp', title: tt('복제 주기') + ': ' + rpSummary(normRepeat(t.repeat)) }, svgIcon('repeat')) : null],
          () => { closePop(); addRow(dbId, viewId, { tpl: t.id, open: true, soft: barPreset(dbId, viewId) }) }, 'grow'),
        popBtn('⋯', (e) => templateActions(dbId, viewId, t.id, e.currentTarget.getBoundingClientRect(), rect), 'x')))
    }
    if (!list.length) box.append(h('div', { class: 'faint pad' }, tt('템플릿이 없습니다. 속성 값과 본문을 미리 채운 템플릿을 만들어 보세요.')))
    box.append(h('div', { class: 'acts' },
      popBtn(tt('📄 빈 페이지'), () => { closePop(); addRow(dbId, viewId, { tpl: 'none', open: true, soft: barPreset(dbId, viewId) }) }),
      popBtn(tt('+ 새 템플릿'), () => newTemplate(dbId, viewId))))
    return box
  }, { cls: 'wide', sheet: true })
}
function templateActions(dbId, viewId, tplId, r, back) {
  if (dbLockGuard(dbId)) return
  const reopen = () => openTemplateMenu(dbId, viewId, { getBoundingClientRect: () => back })
  const isDefault = (dbPageOf(dbId) || { db: {} }).db.defaultTemplate === tplId
  const rp = normRepeat((pageById(tplId) || {}).repeat)
  closePop()
  openMenu(r, [
    { label: tt('복제 주기'), icon: 'repeat', hint: rpSummary(rp), action: () => openRepeatMenu(tplId, r) }, // db-template-repeat.js
    { label: tt('편집'), icon: '✎', action: () => openRow(tplId, { dbId, viewId }) },
    { label: tt('복제'), icon: '⧉', action: () => {
      const src = pageById(tplId)
      if (!src) return
      const copy = { ...JSON.parse(JSON.stringify(src)), id: uid('p'), title: tt('{name} (사본)', { name: src.title || tt('제목 없는 템플릿') }), created: nowIso(), updated: nowIso() }
      copy.blocks = cloneRowBlocks(copy.blocks)
      delete copy.repeat // 복제 주기는 따라가지 않는다(같은 행이 두 번씩 생기지 않게)
      dbCommit(() => insertRowPage(dbId, copy, tplId))
      reopen()
    } },
    { label: isDefault ? tt('기본 템플릿 해제') : tt('기본 템플릿으로 지정'), icon: '★', hint: isDefault ? null : tt('새 행을 만들 때마다 적용'), action: () => {
      dbCommit(() => { const d = dbPageOf(dbId); if (!d) return; if (isDefault) delete d.db.defaultTemplate; else d.db.defaultTemplate = tplId })
      reopen()
    } },
    { label: tt('삭제'), icon: '🗑', danger: true, action: () => {
      const doomed = new Set([tplId, ...pageDescendants(tplId).map((p) => p.id)])
      dbCommit(() => {
        purgeRelations(doomed)
        S.doc.pages = S.doc.pages.filter((p) => !doomed.has(p.id))
        const d = dbPageOf(dbId)
        if (d && d.db.defaultTemplate === tplId) delete d.db.defaultTemplate
      })
      reopen()
    } },
  ], { keyboard: true, sheet: true })
}
function newTemplate(dbId, viewId) {
  if (dbLockGuard(dbId)) return
  const t = newRowPage(dbId)
  t.tpl = true
  t.title = tt('새 템플릿')
  closePop()
  dbCommit(() => insertRowPage(dbId, t))
  openRow(t.id, { dbId, viewId, focusTitle: true })
}
/** 템플릿 페이지 맨 위의 안내 */
function templateBanner(p, dbp) {
  // 데이터베이스 링크가 문장 가운데 들어간다: 번역된 글을 {db} 자리에서 나눠 그 사이에 링크를 끼운다(언어마다 자리가 다르다)
  const [pre, post] = tt('{db} 데이터베이스의 템플릿입니다. 이 템플릿으로 만든 행은 여기의 속성 값과 본문을 복제해 시작합니다. 제목은 템플릿 이름입니다.').split('{db}')
  const rp = normRepeat(p.repeat), next = rp && rpNextText(rp)
  const rpBtn = S.mode === 'edit' && !dbLocked(dbp.id)
    ? h('button', { type: 'button', class: 'db-tpl-repeat' + (rp ? ' on' : ''), onclick: (e) => openRepeatMenu(p.id, e.currentTarget.getBoundingClientRect()) }, svgIcon('repeat'), tt('복제 주기'), ': ', rpSummary(rp), svgIcon('chevron-down'))
    : rp ? h('span', { class: 'db-tpl-repeat on' }, svgIcon('repeat'), tt('복제 주기'), ': ', rpSummary(rp)) : null // 보기 모드: 무엇인지 같은 말로
  return h('div', { class: 'db-tpl-banner' }, h('div', null, svgIcon('layout-template'), ' ', pre || null, h('a', { href: '#p/' + dbp.id }, dbp.title || tt('제목 없음')), post || null),
    rpBtn || rp ? h('div', { class: 'db-tpl-rp' }, rpBtn, rp ? h('span', { class: next ? 'faint' : 'rp-never' }, next ? tt('다음 주기: {when}', { when: next }) : tt('이 자동화는 절대 실행되지 않습니다.')) : null) : null)
}
/** 빈 행 페이지의 본문 자리: 템플릿 고르기 */
function appendTemplateHint(p, dbp, edit) {
  if (!edit || p.tpl || !rowBodyEmpty(p) || rowLayout(dbp).tpl === false) return // 레이아웃의 "데이터베이스 템플릿"을 끄면 보이지 않는다
  const list = dbTemplates(dbp)
  if (!list.length) return
  ui.page.append(h('div', { class: 'db-tpl-hint' }, h('div', { class: 'faint' }, tt('빈 페이지입니다. 그대로 입력하거나 템플릿을 고르세요.')),
    list.map((t) => h('button', { type: 'button', onclick: () => commit(() => { const r = pageById(p.id), x = pageById(t.id); if (r && x) applyTemplate(r, x) }) },
      h('span', null, iconNode(t.icon || defaultPageIcon())), t.title || tt('제목 없는 템플릿')))))
}

