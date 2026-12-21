// ---- 버튼·동기화 블록 공통 -------------------------------------------------------
// 두 블록 모두 "머리 블록 + 자식(더 깊이 들여쓴 뒤따르는 블록)" 모양이다. 자식은 페이지의 보통 블록이라
// 편집기의 기존 조작(입력·들여쓰기·끌기·선택·붙여넣기)이 그대로 통한다.
const XTYPE_INIT = {
  button: (b) => { b.label = ''; b.icon = ''; b.actions = [] },
  synced: (b) => { b.sync = uid('s'); b.orig = true },
}
const XTYPE_FIELDS = ['label', 'actions', 'editing', 'sync', 'orig', 'mview']
/** 머리 블록의 자식 구간 [시작, 끝). 페이지에 없으면 null. */
function kidRange(blocks, head) {
  const i = blocks.indexOf(head)
  return i < 0 ? null : [i + 1, subtreeEnd(blocks, i)]
}
/** 슬래시 메뉴에서 버튼·동기화 블록 만들기 */
function slashExtra(t, b, el, empty) {
  let id = null
  commit(() => {
    syncEditable(el)
    const nb = empty ? convertBlock(b, t) : insertAfter(b.id, newBlock(t))
    id = nb.id
    if (t === 'synced') id = insertAfter(nb.id, newBlock('p'), { asChild: true }).id
  })
  if (t === 'button') openButtonConfig(id)
  else focusEditable(id, 0)
}
/** 화면의 묶음 테두리: 동기화 블록과 편집 중인 버튼 템플릿의 머리·자식 줄에 표시를 단다. */
function decorateGroups() {
  if (!ui.blocks) return
  const p = curPage(), edit = S.mode === 'edit'
  for (const f of $$('.grp-frame', ui.blocks)) f.remove()
  let cur = null
  const mark = (row, cls) => {
    row.classList.add(cls, cur.kind)
    if (cur.kind === 'grp-sync') row.dataset.grp = cur.id // 마우스·캐럿에 따라 테두리와 막대를 보인다(syncUiApply)
    row.style.setProperty('--gi', cur.vis) // 화면에서의 들여쓰기(다단의 열 안에서는 모델과 다르다)
    row.append(h('span', { class: 'grp-frame', 'aria-hidden': 'true' }))
    cur.last = row
  }
  const close = () => { if (cur) cur.last.classList.add('grp-last'); cur = null }
  for (const row of blockRows()) { // 다단의 열 안에 든 줄까지 문서 순서로
    row.classList.remove('grp-head', 'grp-in', 'grp-last', 'grp-sync', 'grp-tpl', 'grp-hot', 'grp-on')
    delete row.dataset.grp
    const b = blockById(row.dataset.id, p)
    if (!b) continue
    const ind = indentOf(b)
    if (cur && ind <= cur.ind) close()
    if (cur) { if (!row.parentElement.closest('.blk.grp-in')) mark(row, 'grp-in'); continue } // 묶음 안의 다단: 다단 줄 하나에만 테두리
    const kind = b.type === 'synced' ? 'grp-sync' : b.type === 'button' && b.editing != null && edit ? 'grp-tpl' : null
    if (kind) { cur = { id: b.id, ind, vis: parseFloat(row.style.getPropertyValue('--indent')) || 0, kind, last: row }; mark(row, 'grp-head') }
  }
  close()
  syncUiApply()
}
/** 내보내기·복사용: 동기화 머리 블록은 빼고 자식을 한 단계 내어쓴다. 편집 중인 버튼 템플릿(버튼의 자식)은 뺀다. */
function exportFlatten(list) {
  list = refExpand(list) // 끼워 넣기는 비춘 내용으로(block-refs.js)
  if (!list.some((b) => b.type === 'synced' || (b.type === 'button' && b.editing != null))) return list
  const out = [], heads = []
  let skip = -1
  for (const b of list) {
    const ind = indentOf(b)
    if (skip >= 0) { if (ind > skip) continue; skip = -1 }
    while (heads.length && ind <= heads[heads.length - 1]) heads.pop()
    if (b.type === 'synced') { heads.push(ind); continue }
    if (b.type === 'button' && b.editing != null) skip = ind
    out.push(heads.length ? { ...b, indent: ind - heads.length } : b)
  }
  return out
}

// ---- 버튼 블록 ----------------------------------------------------------------
// { type: 'button', label, icon, actions: [단계…], editing?: 템플릿을 펼쳐 편집 중인 단계 번호 }
// 단계는 노션의 버튼 블록처럼 위에서부터 차례로 실행한다. 모든 단계는 id가 있다(뒤 단계가 "N단계에서 만든 페이지"로 가리킨다).
//   insert  { where: 'below'|'above', blocks: [블록…] }   버튼 위/아래에 블록 묶음 넣기(노션의 템플릿 버튼)
//   newpage { title, parent, open }                          하위 페이지 만들기(parent가 DB면 행)
//   그리고 버튼 속성과 같은 단계(db-button-steps.js): add(속성 값을 정해 페이지 추가) · edit(속성 편집 — 이 페이지 · 만든 페이지 ·
//   조건에 맞는 DB의 페이지) · open(페이지 · 만든 페이지 · URL) · confirm(확인 창) · icon. "이 페이지"는 버튼이 있는 페이지다.
// 예전 단계 { type: 'url', url } · { type: 'open', page } · { type: 'addrow', db, title, open }는 불러올 때 위 모양으로 바꾼다.
// 문서를 바꾸는 단계는 확인 창 사이마다 합쳐 실행 취소 한 번. 페이지 이동은 맨 끝에 한 번.
// 삽입 템플릿은 "템플릿 편집" 동안 버튼의 자식 블록으로 펼쳐 두고(editing), 완료하면 단계의 blocks로 접어 넣는다.
const BTN_BLOCK_STEPS = {
  insert: { label: tt('블록 삽입'), make: () => ({ type: 'insert', where: 'below', blocks: [] }) },
  newpage: { label: tt('새 하위 페이지 만들기'), make: () => ({ type: 'newpage', title: '', parent: '', open: true }) },
}
const BTN_BLOCK_TYPES = new Set(['insert', 'newpage', 'add', 'edit', 'open', 'confirm', 'icon'])
/** 제목 틀에 쓰는 날짜 자리 표시(btnFill은 한국어·영어 둘 다 알아듣는다). 안내에는 화면 언어의 것을 보인다. */
const BTN_DATE_TAG = UI_LANG === 'ko' ? '{{날짜}}' : '{{date}}' // i18n-ignore — 입력 키워드
function normalizeButton(out) {
  delete out.html
  out.label = str(out.label)
  out.icon = str(out.icon)
  // 예전 단계를 새 모양으로(addrow는 두 단계가 될 수 있어 편집 중인 단계 번호도 옮긴다)
  const list = []
  let editing = -1
  ;(Array.isArray(out.actions) ? out.actions : []).forEach((a, i) => {
    if (!isObj(a)) return
    if (i === out.editing) editing = list.length
    if (a.type === 'url') list.push({ id: a.id, type: 'open', target: 'url', url: safeHref(a.url) || '' })
    else if (a.type === 'open' && !a.target) list.push({ ...a, target: 'page' })
    else if (a.type === 'addrow') {
      const add = { id: a.id, type: 'add', db: a.db, sets: str(a.title) ? [{ prop: 'title', value: str(a.title) }] : [] }
      list.push(add)
      if (a.open) list.push({ type: 'open', target: 'made', from: add, how: 'full' })
    } else if (BTN_BLOCK_TYPES.has(a.type)) list.push(a)
  })
  const seen = new Set(), ids = list.map((a, i) => {
    let id = str(a.id).slice(0, 40) || 's' + (i + 1)
    while (seen.has(id)) id += '~'
    seen.add(id)
    return id
  })
  out.actions = list.map((a, i) => {
    const id = ids[i]
    if (a.type === 'insert') return { id, type: 'insert', where: a.where === 'above' ? 'above' : 'below', blocks: (Array.isArray(a.blocks) ? a.blocks : []).filter(isObj).map((t) => normalizeBlock(t, str(t.id) || uid('b'))) }
    if (a.type === 'newpage') return { id, type: 'newpage', title: str(a.title), parent: str(a.parent), open: a.open !== false }
    return btnNormStep({ ...a, id, ...(isObj(a.from) ? { from: ids[list.indexOf(a.from)] } : null) }, i, new Set())
  })
  if (editing >= 0 && out.actions[editing] && out.actions[editing].type === 'insert') out.editing = editing; else delete out.editing
}
const buttonText = (b) => (b.icon ? b.icon + ' ' : '') + (b.label || tt('새 버튼'))
/** 보기 모드에서는 펼쳐 둔 템플릿(버튼의 자식)을 숨긴다. */
const tplHidden = (b, edit) => !edit && b.type === 'button' && b.editing != null
/** 제목 틀의 {{날짜}} · {{시간}} 을 지금 값으로 */
const btnFill = (s) => str(s).replace(/\{\{\s*(날짜|date|시간|time)\s*\}\}/gi, (m0, k) => {
  const d = new Date(), z = (n) => String(n).padStart(2, '0')
  return /날짜|date/i.test(k) ? `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}` : `${z(d.getHours())}:${z(d.getMinutes())}`
})
/** 버튼 블록이 있는 페이지의 DB("이 페이지"가 행일 때만) */
const btnBlockDb = (page) => (page && isRowPage(page) ? dbPageOf(page.parent) : null)
function buttonRender(el, b, edit) {
  const acts = b.actions || [], dbp = btnBlockDb(curPage())
  const body = h('div', { class: 'body' },
    h('button', { class: 'ubtn', title: acts.map((a, i) => `${i + 1}. ${btnStepText(dbp, acts, a)}`).join('\n') || null, onclick: () => runButton(b.id) },
      b.icon ? h('span', null, emojiNode(b.icon)) : null, h('span', null, b.label || tt('새 버튼'))))
  if (edit) body.append(h('button', { class: 'ubtn-cfg', title: tt('버튼 설정'), onclick: () => openButtonConfig(b.id) }, svgIcon('settings')))
  if (edit && b.editing != null) body.append(h('span', { class: 'ubtn-tpl' }, tt('{step}단계의 템플릿 편집 중 — 아래 블록들이 버튼을 누를 때 삽입됩니다', { step: b.editing + 1 }),
    h('button', { onclick: () => commit(() => tplFinish(curPage(), b)) }, tt('완료'))))
  el.append(body)
}
/** 펼쳐 둔 템플릿(버튼의 자식)을 단계에 담을 모양으로. 동기화 블록은 참조(머리 블록)만 담는다. */
function tplPack(page, b) {
  const blocks = page.blocks, r = kidRange(blocks, b), base = indentOf(b) + 1
  const slice = blocks.slice(r[0], r[1]), inSlice = new Set(slice), out = []
  let skip = -1, lift = -1
  for (const s of slice) {
    const ind = indentOf(s)
    if (skip >= 0) { if (ind > skip) continue; skip = -1 }
    if (lift >= 0 && ind <= lift) lift = -1
    const c = JSON.parse(JSON.stringify(s))
    setIndent(c, ind - base - (lift >= 0 ? 1 : 0))
    if (s.type === 'synced') {
      // 다른 곳에도 있는 동기화 블록이면 참조만, 이 템플릿에만 있으면 보통 블록으로 풀어 담는다(내용을 잃지 않게)
      if (syncFind(S.doc, s.sync).some((x) => !inSlice.has(x.head))) { delete c.orig; out.push(c); skip = ind } else lift = ind
      continue
    }
    out.push(c)
  }
  return out.length === 1 && out[0].type === 'p' && !out[0].html ? [] : out
}
function tplStart(page, b, idx) {
  if (b.editing != null) tplFinish(page, b)
  const a = b.actions[idx]
  if (!a || a.type !== 'insert') return null
  const kids = cloneBlocks(a.blocks && a.blocks.length ? a.blocks : [newBlock('p')])
  for (const k of kids) setIndent(k, indentOf(k) + indentOf(b) + 1)
  page.blocks.splice(page.blocks.indexOf(b) + 1, 0, ...kids)
  b.editing = idx
  return kids[0].id
}
function tplFinish(page, b) {
  const a = b.actions && b.actions[b.editing], r = kidRange(page.blocks, b)
  if (!r) return
  if (a && a.type === 'insert') a.blocks = tplPack(page, b)
  page.blocks.splice(r[0], r[1] - r[0])
  delete b.editing
}
/** 버튼 블록에만 있는 단계(btnStep이 commit 안에서 부른다). ctx.host = { page, block, below, focusId, goTo, pages, tame? }
 *  below: 이번 실행에서 버튼 아래에 이미 넣은 블록 수(단계 순서대로 쌓이게) */
function btnBlockStep(ctx, s) {
  const H = ctx.host, page = H && H.page, b = H && H.block
  const blocks = page ? page.blocks : [], at = blocks.indexOf(b)
  if (at < 0) { ctx.skipped++; return }
  if (s.type === 'insert') {
    const list = cloneBlocks(b.editing != null && b.actions[b.editing] === s ? tplPack(page, b) : s.blocks || [])
    if (H.tame) H.tame(list)
    if (!list.length) { ctx.skipped++; return }
    for (const nb of list) setIndent(nb, indentOf(nb) + indentOf(b))
    if (s.where === 'above') blocks.splice(at, 0, ...list)
    else { blocks.splice(subtreeEnd(blocks, at) + H.below, 0, ...list); H.below += list.length }
    const first = list.find((x) => isRich(x.type) || x.type === 'code')
    if (first && !H.focusId) H.focusId = first.id
  } else if (s.type === 'newpage') {
    const parentId = s.parent && pageById(s.parent) ? s.parent : page.id
    const np = dbPageOf(parentId) ? newRowPage(parentId) : newPage('', parentId)
    np.title = btnFill(s.title)
    insertRowPage(parentId, np)
    if (parentId === page.id) { const lb = newBlock('page', { page: np.id }); setIndent(lb, indentOf(b)); blocks.splice(subtreeEnd(blocks, at) + H.below++, 0, lb) }
    S.expanded.add(parentId)
    H.pages.push(np.id)
    if (s.open !== false) H.goTo = np.id
  }
}
const btnBlockHost = (page, b) => ({ page, block: b, below: 0, focusId: null, goTo: null, pages: [] })
async function runButton(id) {
  const page = curPage(), b = blockById(id)
  if (!b || b.type !== 'button' || BTN_BUSY) return
  const acts = b.actions || [], edit = S.mode === 'edit'
  if (!acts.length) { if (edit) openButtonConfig(id); else toast(tt('아직 동작이 없는 버튼입니다')); return }
  const changes = acts.some(btnStepChanges)
  if (changes && !edit) { toast(tt('문서를 바꾸는 버튼입니다. 편집 모드에서 눌러 주세요.'), 3500); return }
  if (changes && pageLocked(page)) { toast(tt('잠긴 페이지입니다. 문서를 바꾸는 버튼을 쓰려면 잠금을 해제하세요'), 3500); return }
  if (changes) clearBlockSel()
  const host = btnBlockHost(page, b)
  BTN_BUSY = true
  let r
  try { r = await btnRun(btnBlockDb(page), page, acts, host) } finally { BTN_BUSY = false }
  if (host.pages.length) lsSet(expandKey(), [...S.expanded])
  for (const u of r.urls) window.open(u, '_blank', 'noopener')
  if (r.open) btnOpenPage(r.open.id, r.open.how || 'full')
  else if (host.goTo) go(host.goTo)
  else if (host.focusId && !r.stopped) focusEditable(host.focusId, 'end')
  if (r.skipped) toast(tt('{n}개 단계는 대상이 없거나 비어 있어 건너뛰었습니다', { n: r.skipped }), 3500)
  else if (r.made.length && !r.open && !host.goTo) toast(tt('행 {n}개를 추가했습니다', { n: r.made.length }))
}
/** 버튼 설정: 이름 · 아이콘 · 단계(버튼 속성과 같은 창에 블록 삽입 · 하위 페이지 만들기를 더한다) */
function openButtonConfig(id) {
  const b0 = blockById(id)
  if (!b0 || b0.type !== 'button' || S.mode !== 'edit' || $('.modal-back')) return
  closeMenu(); hideFmt(); clearBlockSel()
  if (b0.editing != null) commit(() => tplFinish(curPage(), b0))
  const page = curPage(), dbp = btnBlockDb(page)
  const draft = { label: b0.label || '', icon: b0.icon || '' }
  const pages = () => S.doc.pages.filter((p) => !isRowPage(p) && !p.tpl && !isTrashed(p.id)).map((p) => [p.id, btnPathName(p)])
  const chk = (value, label, on) => {
    const c = h('input', { type: 'checkbox', onchange: () => on(c.checked) })
    c.checked = !!value
    return h('label', { class: 'chk' }, c, label)
  }
  const line = (label, ...kids) => h('div', { class: 'dbb-line' }, h('span', { class: 'dbb-lb' }, label), ...kids)
  const extra = {
    insert: { ...BTN_BLOCK_STEPS.insert, render: (s, i, args, ui) => args.append(
      line(tt('넣을 곳'), ui.sel(s.where, [['below', tt('버튼 아래에')], ['above', tt('버튼 위에')]], (v) => { s.where = v }),
        h('span', { class: 'dbb-hint' }, tt('템플릿 블록 {n}개', { n: (s.blocks || []).length })), ui.btn(tt('저장하고 템플릿 편집…'), () => ui.save(i), 'mini lnk'))) },
    newpage: { ...BTN_BLOCK_STEPS.newpage, render: (s, i, args, ui) => args.append(
      line(tt('제목'), ui.inp(s.title, tt('제목 (비워 두면 제목 없음 · {tag} 사용 가능)', { tag: BTN_DATE_TAG }), (v) => { s.title = v }, 'dbb-val')),
      line(tt('넣을 곳'), ui.sel(s.parent, [['', tt('이 페이지 아래')], ...pages()], (v) => { s.parent = v }), chk(s.open !== false, tt('만든 뒤 열기'), (v) => { s.open = v }))) },
  }
  /** 저장. tpl이 숫자면 그 단계의 템플릿을 페이지에 펼쳐 편집을 시작한다. */
  const finish = (steps, tpl = null) => {
    const b = blockById(id)
    if (!b) return
    const n = { label: draft.label.trim(), icon: draft.icon.trim(), actions: steps }
    normalizeButton(n)
    let focusId = null
    commit(() => {
      Object.assign(b, n)
      if (tpl != null) focusId = tplStart(curPage(), b, tpl)
    })
    if (focusId) focusEditable(focusId, 'end')
  }
  const iconIn = btnInp(draft.icon, '🙂', (v) => { draft.icon = v }, 'bcfg-icon')
  iconIn.maxLength = 8
  const nameIn = btnInp(draft.label, tt('새 버튼'), (v) => { draft.label = v }, 'bcfg-name')
  btnStepsDialog({
    title: tt('버튼 설정'),
    head: [h('div', { class: 'bcfg-row' }, iconIn, nameIn),
      h('div', { class: 'bcfg-row bcfg-emo' }, ['', '▶️', '➕', '✅', '📝', '📄', '🔗', '⭐', '🚀', '🗓️', '📌'].map((em) =>
        btnBtn(em || '∅', () => { draft.icon = em; iconIn.value = em }, 'mini', em ? null : tt('아이콘 없음'))))],
    steps: b0.actions || [], dbId: dbp ? dbp.id : '', block: true, extra,
    kinds: ['insert', 'add', 'edit', 'newpage', 'open', 'confirm', 'icon'], focus: nameIn,
    onSave: finish,
  })
}
