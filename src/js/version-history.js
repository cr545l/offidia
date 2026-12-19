// ---- 버전 기록 ------------------------------------------------------------------
// 자동 스냅샷: 편집이 이어지면 첫 변경 뒤 HIST_EVERY마다, 그리고 페이지를 떠나거나 편집을 마치거나 탭을 가릴 때 — 마지막
// 버전과 내용이 다를 때만. 세션에서 페이지를 처음 고칠 때는 고치기 전 모습도(마지막 버전과 다르면) 남긴다.
// 데이터베이스 페이지(행 목록)는 대상이 아니다. 행 페이지는 보통 페이지처럼 기록된다(속성 값 포함).
// 스냅샷은 실행 취소 스택과 무관하게 쌓이고(quietTouch), 자산은 다시 담지 않고 asset:키로 가리킨다.
const HIST_MAX = 50 // 페이지당 최대 개수
const HIST_EVERY = 10 * 60 * 1000
// 용량 상한(글자 수로 어림): 스냅샷은 페이지 전체를 담으므로 큰 페이지를 오래 고치면 파일이 페이지 크기 × 개수만큼 커진다.
const HIST_PAGE_BYTES = 1.5e6 // 페이지 하나의 기록
const HIST_ALL_BYTES = 6e6 // 문서 전체의 기록
const HIST_SIZE = new WeakMap() // 스냅샷은 고치지 않고 새로 만들므로 크기를 기억해 둔다
const snapSize = (s) => { let n = HIST_SIZE.get(s); if (n == null) { n = JSON.stringify(s).length; HIST_SIZE.set(s, n) } return n }
const HIST_KINDS = { auto: tt('자동 저장'), manual: tt('직접 저장'), restore: tt('복원 전') } // 키(kind)만 문서에 저장되고 값은 화면 글
const H = { open: null, dirty: new Map() } // open: 지금 연 페이지의 { id, key, at, used } · dirty: 페이지 id → 타이머
const histKey = (p) => JSON.stringify([p.title || '', p.icon || '', p.blocks || [], p.props || null, richTitle(p) || null]) // 제목 서식만 바뀌어도 새 버전
const histOf = (pageId) => historyOf().filter((s) => s.page === pageId)
const histPage = (id) => { const p = pageById(id); return p && !p.db && !tplEditIds().has(p.id) ? p : null } // DB 페이지와 템플릿 편집용 페이지는 기록하지 않는다
const histBytes = () => { const all = histForSave(S.doc); return all.length ? new Blob([JSON.stringify(all)]).size : 0 }
const blankState = (st) => !st.title && (st.blocks || []).every((b) => b.type === 'p' && !b.html)
/** 솎아내기: 하루가 지난 자동 버전은 날마다 하나, 30일이 지난 것은 주마다 하나만 남긴다. 그래도 개수(HIST_MAX)나 용량(HIST_PAGE_BYTES)이
 *  넘치면 오래된 것부터(직접 저장한 것은 나중에, 가장 최근 둘은 남긴다). 문서 전체 용량(HIST_ALL_BYTES)이 넘치면 다른 페이지의 오래된 것도 지운다. */
function thinHistory(list, pageId) {
  const mine = list.filter((s) => s.page === pageId)
  const now = Date.now(), DAY = 864e5, drop = new Set(), seen = new Set()
  for (let i = mine.length - 1; i >= 0; i--) {
    const s = mine[i], t = Date.parse(s.at) || 0, age = now - t
    if (s.kind === 'manual' || age < DAY) continue
    const bucket = age < 30 * DAY ? 'd' + ymd(new Date(t)) : 'w' + Math.floor(t / (7 * DAY))
    if (seen.has(bucket)) drop.add(s); else seen.add(bucket)
  }
  const left = mine.filter((s) => !drop.has(s))
  for (const pick of [(s) => s.kind !== 'manual', () => true]) {
    while (left.length > HIST_MAX) { const i = left.findIndex(pick); if (i < 0) break; drop.add(left[i]); left.splice(i, 1) }
  }
  let bytes = left.reduce((a, s) => a + snapSize(s), 0)
  for (const pick of [(s) => s.kind !== 'manual', () => true]) {
    while (bytes > HIST_PAGE_BYTES && left.length > 2) { const i = left.slice(0, -2).findIndex(pick); if (i < 0) break; bytes -= snapSize(left[i]); drop.add(left[i]); left.splice(i, 1) }
  }
  let out = drop.size ? list.filter((s) => !drop.has(s)) : list
  let all = out.reduce((a, s) => a + snapSize(s), 0)
  if (all > HIST_ALL_BYTES) {
    const last = new Map() // 페이지마다 가장 최근 것은 남긴다
    for (const s of out) last.set(s.page, s)
    const gone = new Set()
    for (const pick of [(s) => s.kind !== 'manual', () => true]) {
      for (const s of [...out].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) {
        if (all <= HIST_ALL_BYTES) break
        if (gone.has(s) || last.get(s.page) === s || !pick(s)) continue
        gone.add(s); all -= snapSize(s)
      }
    }
    if (gone.size) out = out.filter((s) => !gone.has(s))
  }
  return out
}
/** 스냅샷 하나를 쌓는다(저장 예약은 부르는 쪽이). 마지막 버전과 같으면 쌓지 않고 null. */
function pushSnapshot(pageId, kind, state, at = nowIso()) {
  const mine = histOf(pageId), last = mine[mine.length - 1]
  if (last && histKey(last) === histKey(state)) {
    if (kind !== 'manual' || last.kind === 'manual') return null
    const up = { ...last, kind: 'manual' } // 같은 내용을 직접 저장: 솎아내지 않게 표시만 바꾼다
    setExtra('history', historyOf().map((s) => (s === last ? up : s)))
    return up
  }
  const snap = { id: uid('h'), page: pageId, at, kind, title: state.title || '', icon: state.icon || '', blocks: cloneJson(state.blocks || []) }
  if (state.props) snap.props = cloneJson(state.props)
  if (richTitle(state)) snap.titleHtml = richTitle(state) // 제목의 서식(page-title.js)
  setExtra('history', thinHistory([...historyOf(), snap], pageId))
  return snap
}
function addSnapshot(p, kind) {
  const snap = pushSnapshot(p.id, kind, p)
  if (snap) quietTouch()
  return snap
}
function dropSnapshots(pred) {
  if (!needEdit()) return false
  const left = historyOf().filter((s) => !pred(s))
  if (left.length === historyOf().length) return false
  setExtra('history', left)
  quietTouch()
  return true
}
/** 밀린 자동 스냅샷을 지금 남긴다. */
function histFlush(pageId) {
  if (!H.dirty.has(pageId)) return
  clearTimeout(H.dirty.get(pageId))
  H.dirty.delete(pageId)
  const p = histPage(pageId)
  if (p && !blankState(p)) addSnapshot(p, 'auto')
}
const histFlushSoon = (pageId) => setTimeout(() => histFlush(pageId), 0) // 그리는 도중에는 문서를 건드리지 않는다
/** renderPage 때마다: 페이지가 바뀌었으면 떠난 페이지의 스냅샷을 남기고, 새로 연 페이지의 고치기 전 모습을 기억한다. */
function histOnOpen(p) {
  const id = isLivePage(p) && !p.db ? p.id : null
  if (H.open && H.open.id === id) { if (id && !H.open.used) H.open.key = histKey(p) }
  else {
    const prev = H.open
    H.open = id ? { id, key: histKey(p), at: p.updated || p.created || nowIso(), used: false } : { id: null }
    if (prev && prev.id && H.dirty.has(prev.id)) histFlushSoon(prev.id)
  }
  if (S.mode !== 'edit') for (const k of [...H.dirty.keys()]) histFlushSoon(k)
}
/** 변경이 있을 때마다(changeHooks) */
function histOnChange() {
  const p = histPage(S.pageId)
  if (S.mode !== 'edit' || !p) return
  const o = H.open
  if (o && o.id === p.id && !o.used) {
    o.used = true
    try {
      const [title, icon, blocks, props] = JSON.parse(o.key)
      const before = { title, icon, blocks, props: props || undefined }
      if (!blankState(before)) pushSnapshot(p.id, 'auto', before, o.at)
    } catch { /* 무시 */ }
  }
  if (!H.dirty.has(p.id)) H.dirty.set(p.id, setTimeout(() => histFlush(p.id), HIST_EVERY))
}
document.addEventListener('visibilitychange', () => { if (document.hidden && S.doc) for (const k of [...H.dirty.keys()]) histFlush(k) })
function saveVersionNow(pageId = S.pageId) {
  const p = histPage(pageId)
  if (!p) { toast(tt('이 페이지는 버전 기록을 남길 수 없습니다')); return null }
  if (!needEdit()) return null
  endRun()
  clearTimeout(H.dirty.get(p.id)); H.dirty.delete(p.id)
  const snap = addSnapshot(p, 'manual')
  toast(snap ? tt('지금 버전을 저장했습니다') : tt('이미 저장된 버전과 같습니다'))
  return snap || histOf(p.id).pop() || null
}
/** 이 버전으로 복원(실행 취소 가능). 복원 전의 지금 상태도 버전으로 남긴다. */
function restoreVersion(snapId) {
  const s = historyOf().find((x) => x.id === snapId), p = s && histPage(s.page)
  if (!s || !p || !needEdit()) return false
  if (pageLocked(p)) { toast(tt('잠긴 페이지입니다. 잠금을 해제한 뒤 복원하세요.')); return false }
  endRun()
  if (!blankState(p) && pushSnapshot(p.id, 'restore', p)) quietTouch()
  const taken = new Set() // 그사이 다른 페이지로 옮겨 간 블록과 id가 겹치지 않게
  for (const q of S.doc.pages) { taken.add(q.id); if (q !== p) for (const b of q.blocks) taken.add(b.id) }
  const blocks = cloneJson(s.blocks).map((b) => (taken.has(b.id) ? { ...b, id: uid('b') } : b))
  // 동기화 블록: 다른 페이지에도 자리가 있는 묶음은 지금 내용을 그대로 둔다(옛 내용이 다른 페이지까지 번지지 않게)
  const st = syncState(S.doc), holder = { blocks }
  for (const head of blocks.filter((b) => b.type === 'synced')) {
    const canon = st.canon.get(head.sync)
    if (canon !== undefined && syncFind(S.doc, head.sync).some((x) => x.page !== p)) { delete head.orig; syncFill(holder, head, JSON.parse(canon)) }
  }
  commit(() => {
    p.title = s.title
    if (richTitle(s)) p.titleHtml = richTitle(s); else delete p.titleHtml
    p.icon = s.icon
    p.blocks = holder.blocks
    if (s.props && isRowPage(p)) restoreRowProps(p, cloneJson(s.props))
  }, { render: false })
  clearTimeout(H.dirty.get(p.id)); H.dirty.delete(p.id)
  if (S.pageId === p.id) renderAll(); else go(p.id)
  toast(tt('{when} 버전으로 복원했습니다. Ctrl+Z로 되돌릴 수 있습니다.', { when: fmtWhen(s.at) }), 4000)
  return true
}
/** 버전 복원: 행의 속성 값을 옛 값으로. 지금 없는 속성의 값은 버리고, ID 번호는 지금 것을 지키고, 관계형은 상대 쪽(양방향)도 함께 맞춘다. */
function restoreRowProps(row, old) {
  const d = dbPageOf(row.parent)
  if (!d) { row.props = old; return }
  const cur = isObj(row.props) ? row.props : {}, next = {}
  for (const x of d.db.props) {
    if (x.type === 'unique_id') { if (cur[x.id] != null) next[x.id] = cur[x.id] }
    else if (x.type === 'relation') { if (cur[x.id] != null) next[x.id] = cur[x.id] }
    else if (old[x.id] != null) next[x.id] = old[x.id]
  }
  row.props = next
  for (const x of d.db.props) if (x.type === 'relation') setRelation(row, x, Array.isArray(old[x.id]) ? old[x.id] : [])
  dbCacheClear()
}
const blockSig = (b) => JSON.stringify({ ...b, open: undefined })
/**
 * 옛 버전과 지금을 블록 단위로 견준다. 반환: [{ b, d }] — 옛 버전의 순서에 지금만 있는 블록을 끼워 넣은 목록.
 * d: '' 같음 · 'chg' 내용이 다름 · 'add' 옛 버전에만 있음(그 뒤 삭제됨 — 복원하면 되살아난다) · 'del' 지금만 있음(그 뒤 추가됨 — 복원하면 사라진다)
 */
function diffBlocks(oldList, curList) {
  const cur = new Map(curList.map((b, i) => [b.id, i])), old = new Set(oldList.map((b) => b.id))
  const out = []
  let k = 0
  const curOnly = (to) => { for (; k < to; k++) if (!old.has(curList[k].id)) out.push({ b: curList[k], d: 'del' }) }
  for (const b of oldList) {
    const i = cur.get(b.id)
    if (i === undefined) { out.push({ b, d: 'add' }); continue }
    if (i >= k) { curOnly(i); k = i + 1 }
    out.push({ b, d: blockSig(b) === blockSig(curList[i]) ? '' : 'chg' })
  }
  curOnly(curList.length)
  return out
}
const DIFF_LABEL = { add: tt('지금은 없는 블록 — 복원하면 되살아납니다'), del: tt('이 버전에는 없던 블록 — 복원하면 사라집니다'), chg: tt('지금과 내용이 다른 블록') }
function openHistory(pageId = S.pageId) {
  const p = histPage(pageId)
  if (!p) { toast(isTrashView() ? tt('휴지통의 페이지입니다. 복원한 뒤 버전 기록을 보세요.') : tt('데이터베이스 페이지는 버전 기록을 지원하지 않습니다(행 페이지는 지원합니다)')); return }
  if ($('.modal.xp.wide')) return
  if (S.mode === 'edit') { endRun(); histFlush(p.id) } // 지금까지 고친 것을 먼저 버전으로
  const P = openPanel(tt('🕘 버전 기록 — {title}', { title: titleOf(p) }), 'wide')
  let sel = null, showDiff = true
  const listEl = h('div', { class: 'hist-list' }), view = h('div', { class: 'hist-view' }), foot = h('div', { class: 'xp-bar hist-foot' })
  const edit = () => S.mode === 'edit'
  const paint = () => {
    const mine = histOf(p.id).slice().sort((a, b) => str(b.at).localeCompare(str(a.at)))
    if (sel && !mine.some((s) => s.id === sel)) sel = null
    const cur = sel ? mine.find((s) => s.id === sel) : null
    const item = (id, top, sub) => h('div', { class: 'hist-item' + (sel === id ? ' on' : ''), dataset: { snap: id || '' }, onclick: () => { sel = id; paint() } }, top, h('small', null, sub))
    listEl.textContent = ''
    listEl.append(
      h('button', { class: 'xb primary', style: 'width:100%;margin-bottom:8px', disabled: !edit(), title: edit() ? shortcutLabel('Ctrl+Alt+S') : tt('편집 모드에서만 할 수 있습니다'),
        onclick: () => { const s = saveVersionNow(p.id); if (s) sel = s.id; paint() } }, ico(tt('📌 지금 버전 저장'))),
      item(null, tt('현재'), tt('지금 페이지의 모습')),
      ...mine.map((s) => item(s.id, fmtWhen(s.at), `${HIST_KINDS[s.kind] || HIST_KINDS.auto} · ` + tt('블록 {n}개', { n: s.blocks.length }))))
    if (!mine.length) listEl.append(h('div', { class: 'xp-empty' }, tt('저장된 버전이 없습니다. 편집을 이어가면 10분마다, 그리고 페이지를 떠날 때 자동으로 쌓입니다.')))
    view.textContent = ''
    const state = cur || p
    const rows = cur && showDiff ? diffBlocks(cur.blocks, p.blocks) : state.blocks.map((b) => ({ b, d: '' }))
    const count = (d) => rows.filter((r) => r.d === d).length
    const titleChanged = !!cur && showDiff && (cur.title !== p.title || cur.icon !== p.icon)
    const marks = new Map(rows.map((r) => [r.b, r.d]))
    const toggle = h('input', { type: 'checkbox' })
    toggle.checked = showDiff
    toggle.addEventListener('change', () => { showDiff = toggle.checked; paint() })
    view.append(h('div', { class: 'xp-bar' },
      h('b', { class: 'grow' }, cur ? `${fmtWhen(cur.at)} · ${HIST_KINDS[cur.kind] || ''}` : tt('현재')),
      cur && h('label', { class: 'hist-toggle' }, toggle, tt('현재와의 차이 강조')),
      cur && h('button', { class: 'xb primary', disabled: !edit(), title: edit() ? tt('지금 상태를 버전으로 남긴 뒤 이 버전의 내용으로 바꿉니다') : tt('편집 모드에서만 할 수 있습니다'),
        onclick: () => { if (restoreVersion(cur.id)) P.close() } }, tt('이 버전으로 복원')),
      cur && h('button', { class: 'xb danger', disabled: !edit(), onclick: () => { dropSnapshots((s) => s.id === cur.id); paint() } }, tt('삭제'))))
    if (cur && showDiff) view.append(h('div', { class: 'hist-legend' },
      h('span', { class: 'd-add' }, tt('지금은 없음 {n}', { n: count('add') })), h('span', { class: 'd-del' }, tt('이 버전엔 없음 {n}', { n: count('del') })), h('span', { class: 'd-chg' }, tt('내용 다름 {n}', { n: count('chg') })),
      h('em', null, count('add') + count('del') + count('chg') || titleChanged ? tt('— 이 버전과 지금이 다른 블록입니다(복원하면 초록은 되살아나고 빨강은 사라집니다)') : tt('— 지금과 같은 내용입니다'))))
    view.append(h('div', { class: 'hist-prev' },
      h('h1', { class: titleChanged ? 'd-chg' : null, title: titleChanged ? tt('지금 제목: {title}', { title: (iconText(p.icon) ? iconText(p.icon) + ' ' : '') + titleOf(p) }) : null }, state.icon ? [iconNode(state.icon), ' '] : null, titleView(state) || tt('제목 없음')),
      roBlocks(rows.map((r) => r.b), (el, b) => { const d = marks.get(b); if (d) { el.classList.add('d-' + d); el.title = DIFF_LABEL[d] } })))
    const all = histForSave(S.doc)
    foot.textContent = ''
    foot.append(h('span', { class: 'grow' }, tt('이 페이지 {n}개(최대 {max}개) · 문서 전체 기록 {total}개, {size} (이미지 같은 자산은 다시 담지 않습니다)', { n: mine.length, max: HIST_MAX, total: all.length, size: fmtBytes(histBytes()) })),
      h('button', { class: 'xb', disabled: !edit() || !mine.length, onclick: async () => {
        if (await modal({ title: tt('이 페이지의 기록 지우기'), body: tt('“{title}”의 저장된 버전 {n}개를 모두 지울까요? 페이지의 지금 내용은 그대로입니다.', { title: titleOf(p), n: mine.length }), actions: [{ label: tt('취소') }, { label: tt('지우기'), value: true, danger: true }] })) { dropSnapshots((s) => s.page === p.id); paint() }
      } }, tt('이 페이지 기록 지우기')),
      h('button', { class: 'xb danger', disabled: !edit() || !all.length, onclick: async () => {
        if (await modal({ title: tt('기록 모두 지우기'), body: tt('문서의 모든 페이지에 저장된 버전 {n}개({size})를 지울까요? 페이지의 지금 내용은 그대로이고 파일 크기가 줄어듭니다.', { n: all.length, size: fmtBytes(histBytes()) }), actions: [{ label: tt('취소') }, { label: tt('모두 지우기'), value: true, danger: true }] })) { dropSnapshots(() => true); paint() }
      } }, tt('기록 모두 지우기')))
  }
  P.body.append(h('div', { class: 'hist' }, listEl, view), foot)
  const first = histOf(p.id).slice().sort((a, b) => str(b.at).localeCompare(str(a.at)))[0]
  sel = first ? first.id : null
  paint()
}

