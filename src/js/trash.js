// ---- 휴지통 --------------------------------------------------------------------
const TRASH_DAYS_DEFAULT = 30
let trashSweepAt = 0
const trashDays = () => { const n = S.doc.trashDays; return Number.isFinite(n) && n >= 0 ? n : TRASH_DAYS_DEFAULT }
function setTrashDays(n) {
  n = Math.max(0, Math.min(3650, Math.floor(Number(n)) || 0))
  if (n === TRASH_DAYS_DEFAULT) delete S.doc.trashDays; else S.doc.trashDays = n
  quietTouch()
  return n
}
/** commit 안에서 부른다. 페이지와 그 아래(하위 페이지, DB, DB 행)를 통째로 휴지통에 넣고 항목을 돌려준다. */
function trashPages(id) {
  const p = pageById(id)
  if (!p) return null
  const doomed = [p, ...pageDescendants(id)]
  const ids = new Set(doomed.map((q) => q.id))
  const entry = { id: uid('t'), at: nowIso(), root: id, from: p.parent || null,
    pos: S.doc.pages.filter((q) => q.parent === p.parent).indexOf(p), pages: doomed }
  S.doc.pages = S.doc.pages.filter((q) => !ids.has(q.id))
  if (!S.doc.pages.length) S.doc.pages.push(newPage(tt('새 페이지')))
  if (ids.has(S.doc.home)) { S.doc.home = S.doc.pages[0].id; entry.home = true }
  setExtra('trash', [entry, ...trashOf()])
  for (const q of doomed) { clearTimeout(H.dirty.get(q.id)); H.dirty.delete(q.id) }
  return entry
}
function trashToast(entries, many = (n) => tt('{n}개 행', { n })) {
  entries = entries.filter(Boolean)
  if (!entries.length) return
  const first = entries[0].pages[0], n = entries.length === 1 ? entries[0].pages.length - 1 : 0
  const what = entries.length > 1 ? many(entries.length) : n ? tt('“{title}” 외 {n}개', { title: titleOf(first), n }) : `“${titleOf(first)}”`
  toastAction(tt('{what}을(를) 휴지통으로 옮겼습니다', { what }), tt('되돌리기'), () => restoreTrash(entries.map((e) => e.id)))
}
/** 페이지 하나를 휴지통으로(묻지 않는다 — 되돌릴 수 있으므로). 보고 있던 페이지면 부모(없으면 시작 페이지)로 간다. */
function trashPage(id) {
  const p = pageById(id)
  if (!p) return null
  const doomed = new Set([id, ...pageDescendants(id).map((d) => d.id)])
  let entry
  commit(() => { entry = trashPages(id) }, { render: false })
  go(doomed.has(S.pageId) ? (p.parent && pageById(p.parent) ? p.parent : S.doc.home) : S.pageId, { replace: true })
  trashToast([entry])
  return entry
}
/** 사이드바에서 고른 페이지 여러 개를 휴지통으로(페이지마다 항목 하나). commit은 한 번. ids에 서로의 하위 페이지가 없어야 한다(treeSelRoots).
 *  보고 있던 페이지도 들어갔으면 남아 있는 부모(없으면 시작 페이지)로 간다. */
function trashPageList(ids) {
  const cur = curPage(), chain = cur ? [cur, ...ancestors(cur).reverse()] : []
  const entries = []
  commit(() => { for (const id of ids) { const e = trashPages(id); if (e) entries.push(e) } }, { render: false })
  const left = chain.find((p) => pageById(p.id))
  go(left ? left.id : S.doc.home, { replace: true })
  trashToast(entries, (n) => tt('페이지 {n}개', { n }))
  return entries
}
/** DB 행 여러 개를 휴지통으로(행마다 항목 하나 — 따로 복원할 수 있게). commit은 한 번. */
function trashRows(ids) {
  const entries = []
  dbCommit(() => { for (const id of ids) { const e = trashPages(id); if (e) entries.push(e) } })
  trashToast(entries)
  return entries
}
/** 원래 자리로 복원. 원래 부모가 없으면(지워졌거나 휴지통에 있으면) 최상위로. 실행 취소 한 번. */
function restoreTrash(entryIds, { open = false } = {}) {
  const set = new Set(entryIds)
  const entries = trashOf().filter((t) => set.has(t.id)) // 새것이 앞: 나중에 지운 것부터 되돌려야 형제 사이의 자리가 맞는다
  if (!entries.length) { toast(tt('이미 복원했거나 영구 삭제한 항목입니다')); return false }
  if (!needEdit()) return false
  const viewing = entries.some((t) => t.pages.some((p) => p.id === S.pageId))
  let lost = 0
  depHold = true // 돌아온 행은 지울 때의 날짜 그대로: 종속성 자동 이동으로 다른 행을 밀지 않는다
  try { commit(() => {
    for (const entry of entries) {
      const list = cloneJson(entry.pages), root = list[0] // 사본을 넣는다(휴지통 항목은 실행 취소 스냅샷이 들고 있다)
      const parent = entry.from && pageById(entry.from) ? entry.from : null
      if (entry.from && !parent) lost++
      root.parent = parent
      const pages = S.doc.pages, sibs = pages.filter((q) => q.parent === parent)
      let at
      if (parent === entry.from && entry.pos >= 0 && sibs[entry.pos]) at = pages.indexOf(sibs[entry.pos])
      else if (sibs.length) { const last = sibs[sibs.length - 1], d = pageDescendants(last.id); at = pages.indexOf(d.length ? d[d.length - 1] : last) + 1 }
      else at = parent ? pages.indexOf(pageById(parent)) + 1 : pages.length
      pages.splice(at, 0, ...list)
      if (parent && !dbPageOf(parent)) S.expanded.add(parent)
      dbCacheClear()
      afterRowsRestored(list)
    }
    setExtra('trash', trashOf().filter((t) => !set.has(t.id)))
    lsSet(expandKey(), [...S.expanded])
  }, { render: false }) } finally { depHold = false }
  const root = entries[0].pages[0]
  if (open && !viewing && entries.length === 1) go(root.id); else renderAll()
  const what = entries.length > 1 ? tt('{n}개 항목', { n: entries.length }) : `“${titleOf(root)}”`
  toast(lost ? tt('{what}을(를) 복원했습니다. 원래 위치가 없어 최상위에 두었습니다.', { what }) : tt('{what}을(를) 복원했습니다', { what }), 3500)
  return true
}
/** 휴지통 항목을 지운다(저장·실행 취소 처리는 부르는 쪽이). 딸린 댓글은 페이지와 함께, 자산과 버전 기록은 저장할 때 빠진다. */
function dropTrashEntries(ids) {
  const set = new Set(ids)
  const gone = trashOf().filter((t) => set.has(t.id)), n = gone.length
  if (n) {
    setExtra('trash', trashOf().filter((t) => !set.has(t.id)))
    purgeRelations(new Set(gone.flatMap((t) => t.pages.map((p) => p.id)))) // 이제 되살릴 수 없다: 그 행을 가리키던 관계 값을 치운다
    dbCacheClear()
  }
  return n
}
/** 영구 삭제(사용자가 고른 것). */
function purgeTrash(ids) {
  if (!needEdit()) return false
  commit(() => dropTrashEntries(ids), { render: false })
  if (!curPage()) go(S.doc.home, { replace: true }); else renderAll()
  return true
}
/** 기한이 지난 항목을 조용히 지운다. 지운 개수를 돌려준다(저장 예약은 부르는 쪽이). */
function autoPurgeTrash() {
  const days = trashDays()
  if (!days || !S.doc.trash) return 0
  const limit = Date.now() - days * 864e5
  const old = trashOf().filter((t) => Date.parse(t.at) < limit && !t.pages.some((p) => p.id === S.pageId))
  const ids = new Set(old.flatMap((t) => t.pages.map((p) => p.id)))
  const n = dropTrashEntries(old.map((t) => t.id))
  if (n && S.doc.history) setExtra('history', historyOf().filter((s) => !ids.has(s.page)))
  return n
}
function trashFromLabel(entry) {
  if (!entry.from) return tt('최상위')
  const q = pageById(entry.from)
  if (q) return [...ancestors(q), q].map(titleOf).join(' / ')
  const t = trashedPage(entry.from)
  return t ? tt('{title} (휴지통에 있음)', { title: titleOf(t) }) : tt('없어진 페이지')
}
function confirmPurge(entries) {
  const one = entries.length === 1 ? entries[0] : null
  const n = entries.reduce((a, t) => a + t.pages.length, 0)
  const body = !one ? tt('휴지통의 페이지 {n}개를 모두 영구 삭제할까요? 댓글과 버전 기록도 함께 지워지며 휴지통에서 다시 꺼낼 수 없습니다.', { n })
    : one.pages.length > 1 ? tt('“{title}”와 하위 페이지 {n}개를 영구 삭제할까요? 댓글과 버전 기록도 함께 지워지며 휴지통에서 다시 꺼낼 수 없습니다.', { title: titleOf(one.pages[0]), n: one.pages.length - 1 })
      : tt('“{title}”를 영구 삭제할까요? 댓글과 버전 기록도 함께 지워지며 휴지통에서 다시 꺼낼 수 없습니다.', { title: titleOf(one.pages[0]) })
  return modal({ title: one ? tt('영구 삭제') : tt('휴지통 비우기'), body,
    actions: [{ label: tt('취소') }, { label: tt('영구 삭제'), value: true, danger: true }] })
}
function openTrash() {
  if (S.mode === 'edit' && autoPurgeTrash()) { quietTouch(); renderAll() }
  const P = openPanel(tt('🗑 휴지통'))
  const q = h('input', { type: 'search', class: 'xp-in grow', placeholder: tt('삭제한 페이지 검색 (제목 · 내용)'), spellcheck: 'false' })
  const after = (n) => tt('{n}일 뒤 자동 정리', { n })
  const opts = [[0, tt('자동 정리 안 함')], [7, after(7)], [30, after(30)], [90, after(90)], [365, tt('1년 뒤 자동 정리')]]
  if (!opts.some(([v]) => v === trashDays())) opts.push([trashDays(), after(trashDays())])
  const days = h('select', { class: 'xp-in', title: tt('휴지통에 들어간 지 이만큼 지난 페이지는 영구 삭제합니다') }, opts.map(([v, l]) => h('option', { value: String(v) }, l)))
  days.value = String(trashDays())
  days.addEventListener('change', () => {
    if (!needEdit()) { days.value = String(trashDays()); return }
    setTrashDays(Number(days.value))
    if (autoPurgeTrash()) { quietTouch(); renderAll() }
    paint()
  })
  const list = h('div', { class: 'xp-list' })
  const empty = h('button', { class: 'xb danger', onclick: async () => {
    const all = trashOf()
    if (!all.length || !needEdit() || !(await confirmPurge(all))) return
    purgeTrash(all.map((t) => t.id)); paint()
  } }, tt('휴지통 비우기'))
  const paint = () => {
    const ql = q.value.trim().toLowerCase(), keep = trashDays()
    const all = trashOf()
    const hits = all.filter((t) => !ql || t.pages.some((p) => titleOf(p).toLowerCase().includes(ql) || p.blocks.some((b) => blockPlain(b).toLowerCase().includes(ql))))
    empty.disabled = !all.length
    list.textContent = ''
    if (!hits.length) { list.append(h('div', { class: 'xp-empty' }, all.length ? tt('결과 없음') : tt('휴지통이 비어 있습니다'))); return }
    for (const t of hits) {
      const root = t.pages[0], n = t.pages.length - 1
      const left = keep ? Math.ceil((Date.parse(t.at) + keep * 864e5 - Date.now()) / 864e5) : null
      const kind = root.db ? tt('데이터베이스') : dbPageOf(t.from) || (trashedPage(t.from) || {}).db ? tt('행') : ''
      list.append(h('div', { class: 'xp-row' },
        h('span', { class: 'ic' }, pageIcon(root)),
        h('a', { class: 'main', href: '#p/' + root.id, title: tt('열어 보기(읽기 전용)'), onclick: () => P.close() },
          h('b', null, titleOf(root) + (kind ? ` · ${kind}` : '') + (n ? ' · ' + tt('하위 {n}개', { n }) : '')),
          h('small', null, tt('원래 위치: {from} · 삭제: {when}', { from: trashFromLabel(t), when: fmtWhen(t.at) }) + (left == null ? '' : ' · ' + (left > 0 ? tt('{n}일 뒤 정리', { n: left }) : tt('곧 정리'))))),
        h('button', { class: 'xb', onclick: () => { restoreTrash([t.id]); paint() } }, tt('복원')),
        h('button', { class: 'xb danger', onclick: async () => { if (needEdit() && (await confirmPurge([t]))) { purgeTrash([t.id]); paint() } } }, tt('영구 삭제'))))
    }
  }
  q.addEventListener('input', paint)
  P.body.append(h('div', { class: 'xp-bar' }, q, days, empty), list)
  paint()
  q.focus()
}
/** 휴지통에 있는 페이지를 주소로 열었을 때: 안내 띠 + 읽기 전용 본문 */
function renderTrashView(p) {
  const entry = trashEntryOf(p.id), edit = S.mode === 'edit'
  const root = entry.pages[0]
  ui.page.classList.remove('db-page')
  ui.page.append(h('div', { class: 'x-banner' }, h('span', null, svgIcon('trash-2')),
    h('span', { class: 'grow' }, tt('이 페이지는 휴지통에 있습니다 (삭제: {when}).', { when: fmtWhen(entry.at) }) + (root !== p ? ' ' + tt('상위 페이지 “{title}”와 함께 삭제되었습니다.', { title: titleOf(root) }) : '') + (edit ? '' : ' ' + tt('편집 모드에서 복원하거나 영구 삭제할 수 있습니다.'))),
    edit && h('button', { class: 'primary', onclick: () => restoreTrash([entry.id]) }, root !== p ? tt('함께 복원') : tt('복원')),
    edit && h('button', { class: 'danger', onclick: async () => { if (await confirmPurge([entry])) purgeTrash([entry.id]) } }, tt('영구 삭제')),
    h('button', { onclick: openTrash }, tt('휴지통'))))
  if (p.icon) ui.page.append(h('div', { class: 'page-icon' }, iconNode(p.icon)))
  const t = h('h1', { class: 'page-title txt', 'data-ph': tt('제목 없음') })
  fillTitle(t, p, false) // 서식 제목(page-title.js)
  ui.page.append(t)
  if (p.db) {
    const rows = entry.pages.filter((q) => q.parent === p.id && !q.tpl)
    ui.page.append(h('div', { class: 'db-missing' }, ...withIcon('database', tt('데이터베이스 — 행 {n}개가 함께 휴지통에 있습니다. 복원하면 다시 보기로 보입니다.', { n: rows.length }))),
      h('div', { class: 'blocks' }, rows.map((r) => h('div', { class: 'blk', dataset: { type: 'page' } },
        h('div', { class: 'body' }, h('a', { class: 'plink', href: '#p/' + r.id }, h('span', null, pageIcon(r)), h('span', null, titleOf(r))))))))
  } else ui.page.append(roBlocks(p.blocks))
  ui.blocks = h('div', { class: 'blocks', hidden: true }) // 편집 도구(손잡이·선택)가 건드릴 블록이 없게 빈 채로 둔다
  ui.page.append(ui.blocks)
  hideGutter()
}

