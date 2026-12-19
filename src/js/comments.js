// ---- 댓글 -------------------------------------------------------------------
// 혼자 쓰는 메모용 댓글. 페이지의 comments 필드에 스레드로 저장한다(없으면 필드도 없다 — 예전 문서와 호환).
//   comments: [{ id, block?, inline?, quote?, resolved?, items: [{ id, text, created, edited?, by? }] }]
//   · by: 쓴 사람(구성원 id — people.js). 다른 앱에서 가져온 댓글에만 있다. 이 앱에서 쓴 댓글은 없다.
//   · block이 없으면 페이지 토론, block만 있으면 블록 댓글.
//   · inline이면 글 일부 댓글: 글 안의 <span data-comment="스레드 id">가 자리를 표시하고(해결되면 data-resolved가 붙는다)
//     block은 그 표시가 있는 블록을 따라간다.
// 블록이나 표시한 글이 사라지면 스레드도 지운다(cmPrune, 변경마다). 실행 취소는 페이지 통째로 되돌리므로 댓글도 함께 돌아온다.
// 복제·붙여넣기한 블록에는 댓글이 따라가지 않고, 다른 페이지로 옮기면 함께 간다. Markdown 내보내기에는 넣지 않는다.
function commentMark(el) {
  const v = el.getAttribute('data-comment')
  return v && /^[\w~.-]+$/.test(v) ? v : null
}
function normalizeComments(raw) {
  if (!Array.isArray(raw)) return null
  const seen = new Set(), out = []
  for (const t of raw) {
    if (!isObj(t) || !/^[\w~.-]+$/.test(str(t.id)) || seen.has(t.id)) continue
    const items = (Array.isArray(t.items) ? t.items : []).filter((c) => isObj(c) && str(c.text).trim()).map((c, i) => {
      const o = { ...c, id: str(c.id) || `${t.id}-${i}`, text: str(c.text), created: str(c.created) }
      if (str(c.edited)) o.edited = c.edited; else delete o.edited
      return o
    })
    if (!items.length) continue
    seen.add(t.id)
    const th = { ...t, items }
    if (str(t.block)) th.block = t.block; else delete th.block
    if (t.inline) th.inline = true; else delete th.inline
    if ('quote' in t) th.quote = str(t.quote)
    if (t.resolved) th.resolved = typeof t.resolved === 'string' ? t.resolved : true; else delete th.resolved
    out.push(th)
  }
  return out.length ? out : null
}
const cmKind = (t) => (t.inline ? 'inline' : t.block ? 'block' : 'page')
const cmFind = (page, tid) => (page && Array.isArray(page.comments) ? page.comments.find((t) => t.id === tid) : null) || null
function cmTime(iso) {
  const d = new Date(iso)
  return iso && !isNaN(d) ? d.toLocaleString(UI_DATE_LOCALE, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
}
/** 글 안의 댓글 표시: 스레드 id → 그 표시가 있는 첫 블록 id */
function cmMarks(page) {
  const map = new Map()
  for (const b of page.blocks) for (const s of blockHtmls(b)) {
    if (!s.includes('data-comment="')) continue
    for (const m of s.matchAll(/data-comment="([^"]+)"/g)) if (!map.has(m[1])) map.set(m[1], b.id)
  }
  return map
}
/** 자리가 살아 있는 스레드만(블록이 있고, 글 일부 댓글이면 표시가 남아 있는 것). */
function cmThreads(page) {
  const list = page && Array.isArray(page.comments) ? page.comments : []
  if (!list.length) return []
  const ids = new Set(page.blocks.map((b) => b.id)), marks = cmMarks(page)
  return list.filter((t) => {
    if (!t.inline) return !t.block || ids.has(t.block)
    const at = marks.get(t.id)
    if (at) t.block = at
    return !!at
  })
}
/** html에서 댓글 표시를 걷어낸다(drop(id)가 참인 것만). */
function cmEditMarks(html, fn) {
  if (typeof html !== 'string' || !html.includes('data-comment')) return html
  const d = INERT.createElement('div')
  d.innerHTML = html
  for (const s of d.querySelectorAll('span[data-comment]')) fn(s, s.getAttribute('data-comment'))
  return d.innerHTML
}
function cmUnmark(s) {
  if (s.hasAttribute('data-color')) { s.removeAttribute('data-comment'); s.removeAttribute('data-resolved') } else s.replaceWith(...s.childNodes)
}
const cmStripMarks = (html, drop = () => true) => cmEditMarks(html, (s, id) => { if (drop(id)) cmUnmark(s) })
function cmStripBlocks(list, drop) {
  for (const b of list) mapBlockHtml(b, (s) => (s.includes('data-comment') ? cmStripMarks(s, drop) : s))
}
function cmStripPage(p) { delete p.comments; cmStripBlocks(p.blocks || []) }
function cmStripPasted(r) { if (r && r.blocks) cmStripBlocks(r.blocks) }
/** 자리를 잃은 스레드와 스레드 없는 표시를 치운다. */
function cmPrune(page) {
  if (!page || !Array.isArray(page.blocks)) return
  if ('comments' in page) {
    const live = cmThreads(page)
    if (live.length) { if (live.length !== page.comments.length) page.comments = live } else delete page.comments
  }
  const known = new Set((page.comments || []).map((t) => t.id))
  // 동기화 블록 안의 글은 다른 페이지의 자리와 같은 글이다: 스레드가 문서 어딘가에 있으면 표시를 둔다
  // (여기서 걷어내면 동기화가 원본 쪽 표시까지 지워 그 댓글이 사라진다)
  let docKnown = null
  const anywhere = (id) => (docKnown || (docKnown = new Set(S.doc.pages.flatMap((q) => (Array.isArray(q.comments) ? q.comments.map((t) => t.id) : []))))).has(id)
  page.blocks.forEach((b, i) => {
    if (!blockHtmls(b).some((s) => s.includes('data-comment'))) return
    const shared = !!syncOwner(page.blocks, i)
    cmStripBlocks([b], (id) => !known.has(id) && !(shared && anywhere(id)))
  })
}
changeHooks.push(() => cmPrune(curPage()))
function cmMoveThreads(from, to, moved) {
  if (!Array.isArray(from.comments) || !from.comments.length) return
  const ids = new Set(moved.map((b) => b.id)), marks = cmMarks({ blocks: moved })
  const gone = from.comments.filter((t) => (t.inline ? marks.has(t.id) : !!t.block && ids.has(t.block)))
  if (!gone.length) return
  from.comments = from.comments.filter((t) => !gone.includes(t))
  if (!from.comments.length) delete from.comments
  to.comments = [...(Array.isArray(to.comments) ? to.comments : []), ...gone]
}
const cmSearchText = (p) => (Array.isArray(p.comments) ? ' ' + p.comments.flatMap((t) => t.items.map((c) => c.text)).join(' ') : '')
function cmCountHint() {
  const n = cmThreads(curPage()).filter((t) => !t.resolved).length
  return n ? tt('열린 댓글 {n}개', { n }) : tt('이 페이지의 댓글')
}

// 모델 조작: 모두 commit 안에서 부른다. 페이지와 스레드는 id로 다시 찾는다(실행 취소로 객체가 바뀌어도 되게).
function cmAdd(page, target, text) {
  const t = { id: uid('cm'), ...target, items: [{ id: uid('ci'), text, created: nowIso() }] }
  if (!Array.isArray(page.comments)) page.comments = []
  page.comments.push(t)
  return t
}
function cmSetResolved(page, t, on) {
  if (on) t.resolved = nowIso(); else delete t.resolved
  if (!t.inline) return
  for (const b of page.blocks) mapBlockHtml(b, (x) => (x.includes(`data-comment="${t.id}"`) ? cmEditMarks(x, (s, id) => { if (id === t.id) s.toggleAttribute('data-resolved', !!on) }) : x))
}
function cmRemoveThread(page, t) {
  page.comments = page.comments.filter((x) => x !== t)
  if (!page.comments.length) delete page.comments
  if (t.inline) cmStripBlocks(page.blocks, (id) => id === t.id)
}
/** 스레드 하나를 고친다: fn(page, thread). 실행 취소 한 번. 열려 있는 댓글 팝오버도 다시 그린다. */
function cmDo(pageId, tid, fn) {
  const ok = () => { const p = pageById(pageId); return p && (!tid || cmFind(p, tid)) ? p : null }
  if (!ok()) return
  commit(() => { const p = ok(); fn(p, tid ? cmFind(p, tid) : null) })
  if (cmPopOpen()) rebuildPop()
}

// 화면
// pop: 열린 스레드 팝오버의 상태, editing: 고치는 중인 댓글 "스레드/댓글",
// compose: 제목 위 "댓글 추가"로 연 페이지 댓글 칸의 페이지 id, focusNew: 다음 그리기에서 그 칸에 초점을 준다
const CM = { pop: null, editing: null, tab: 'open', compose: null, focusNew: false }
const cmPopOpen = () => !!pop && pop.cls.includes('cm-pop')
const cmBtn = (label, onclick, title, cls = '') => h('button', { class: 'cm-btn ' + cls, type: 'button', title, onmousedown: (e) => e.preventDefault(), onclick }, ico(label))
/** 댓글 입력 칸: Enter로 보내고 Shift+Enter로 줄을 바꾼다. 칸 안의 입력·실행 취소는 문서 편집기로 새지 않게 한다. */
function cmInput(value, ph, onEnter, onEsc) {
  const ta = h('textarea', { class: 'cm-input', rows: '1', placeholder: ph, spellcheck: 'false' })
  ta.value = value
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(180, ta.scrollHeight + 2) + 'px' }
  ta.addEventListener('input', (e) => { e.stopPropagation(); grow() })
  ta.addEventListener('beforeinput', (e) => e.stopPropagation())
  ta.addEventListener('paste', (e) => e.stopPropagation())
  ta.addEventListener('focus', grow)
  ta.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); onEnter() }
    else if (e.key === 'Escape' && onEsc) { e.preventDefault(); e.stopPropagation(); onEsc() }
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && ['z', 'y'].includes(e.key.toLowerCase())) e.stopPropagation()
  })
  return ta
}
function cmComposer(ph, onSubmit, icon = '') {
  const send = () => { const v = ta.value.trim(); if (!v) return; ta.value = ''; onSubmit(v) }
  const ta = cmInput('', ph, send, () => { if (cmPopOpen() && pop.el.contains(ta)) closePop(); else ta.blur() })
  return h('div', { class: 'cm-compose' + (icon ? ' has-ic' : '') }, icon ? h('span', { class: 'cm-ic' }, svgIcon(icon)) : null, ta, h('div', { class: 'cm-row' }, cmBtn(tt('보내기'), send, 'Enter', 'primary')))
}
/** 편집 상태처럼 모델이 안 바뀌는 화면 변화 뒤: 팝오버와 페이지 토론을 다시 그린다. */
function cmRefresh() {
  if (cmPopOpen()) rebuildPop()
  const old = $('.cm-page', ui.page), p = curPage()
  if (!old || !p) return
  const fresh = cmRenderPageDiscussion(p, S.mode === 'edit')
  // 쓰던 페이지 댓글 칸은 그대로 옮겨 둔다(적던 글과 초점이 남게)
  const oldC = old.querySelector(':scope > .cm-compose'), newC = fresh && fresh.querySelector(':scope > .cm-compose')
  if (oldC && newC) newC.replaceWith(oldC)
  if (fresh) old.replaceWith(fresh); else old.remove()
}
function cmItemEl(pageId, t, c, edit, first) {
  const key = t.id + '/' + c.id
  if (edit && CM.editing === key) {
    const save = () => {
      const v = ta.value.trim()
      CM.editing = null
      if (!v || v === c.text) return cmRefresh()
      cmDo(pageId, t.id, (p, th) => { const it = th.items.find((x) => x.id === c.id); if (it) { it.text = v; it.edited = nowIso() } })
    }
    const cancel = () => { CM.editing = null; cmRefresh() }
    const ta = cmInput(c.text, tt('댓글'), save, cancel)
    setTimeout(() => { if (document.contains(ta)) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length) } }, 0)
    return h('div', { class: 'cm-item' }, ta, h('div', { class: 'cm-row' }, cmBtn(tt('취소'), cancel, 'Esc'), cmBtn(tt('저장'), save, 'Enter', 'primary')))
  }
  const acts = edit ? h('span', { class: 'cm-acts' },
    first && !t.resolved ? cmBtn(tt('✓ 해결'), () => {
      const mine = CM.pop && CM.pop.tid === t.id
      cmDo(pageId, t.id, (p, th) => cmSetResolved(p, th, true))
      if (mine && cmPopOpen()) closePop()
    }, tt('해결하고 숨기기 (댓글 보기에서 다시 열 수 있어요)'), 'keep') : null,
    first && t.resolved ? cmBtn(tt('↺ 다시 열기'), () => cmDo(pageId, t.id, (p, th) => cmSetResolved(p, th, false)), null, 'keep') : null,
    cmBtn(tt('편집'), () => { CM.editing = key; cmRefresh() }),
    cmBtn(tt('삭제'), () => cmDo(pageId, t.id, (p, th) => {
      th.items = th.items.filter((x) => x.id !== c.id)
      if (!th.items.length) cmRemoveThread(p, th)
    }), t.items.length === 1 ? tt('댓글과 스레드 삭제') : tt('댓글 삭제'), 'danger')) : null
  return h('div', { class: 'cm-item' },
    h('div', { class: 'cm-meta' }, c.by ? personChip(str(c.by), 'cm-by') : null, h('span', null, cmTime(c.created) + (c.edited ? ' · ' + tt('편집됨') : '')), acts),
    h('div', { class: 'cm-text' }, c.text))
}
function cmThreadEl(pageId, t, edit, { quote = true } = {}) {
  const box = h('div', { class: 'cm-thread' + (t.resolved ? ' resolved' : ''), dataset: { thread: t.id } })
  if (quote && t.inline && t.quote) box.append(h('div', { class: 'cm-quote' }, t.quote))
  t.items.forEach((c, i) => box.append(cmItemEl(pageId, t, c, edit, i === 0)))
  if (t.resolved) box.append(h('div', { class: 'cm-foot' }, ico(tt('✓ 해결됨') + (typeof t.resolved === 'string' && cmTime(t.resolved) ? ' · ' + cmTime(t.resolved) : ''))))
  else if (edit) box.append(cmComposer(tt('답글 달기…'), (text) => cmDo(pageId, t.id, (p, th) => th.items.push({ id: uid('ci'), text, created: nowIso() }))))
  return box
}

// 페이지 토론: 제목 아래. 열린 스레드는 늘 보이고, 새 댓글 칸은 제목 위 단추 줄의 "댓글 추가"를 눌렀을 때만 열린다.
// 페이지 사용자 지정에서 페이지 맨 위 댓글을 숨기면 그 단추가 빠진다(열린 스레드는 그대로 보인다).
const cmPageComposeOn = (p) => p.discussion !== 'off' && !rowDiscussOff(p)
function cmRenderPageDiscussion(p, edit) {
  if (!edit && CM.compose === p.id) CM.compose = null
  if (rowDiscussOff(p)) return null // 데이터베이스 레이아웃이 페이지 토론을 숨겼다(db-row-layout.js)
  const list = cmThreads(p).filter((t) => cmKind(t) === 'page' && !t.resolved)
  const compose = edit && CM.compose === p.id
  if (!list.length && !compose) return null
  // contenteditable=false: 빈 곳에서 끌어도 블록 사각형 선택이 시작되지 않는다(NO_RUBBER)
  const box = h('div', { class: 'cm-page', contenteditable: 'false' })
  for (const t of list) { const el = cmThreadEl(p.id, t, edit); el.dataset.mo = 'cm:' + t.id; box.append(el) }
  if (compose) box.append(cmPageComposer(p.id))
  return box
}
function cmPageComposer(pageId) {
  const el = cmComposer(tt('댓글 추가…'), (text) => { CM.compose = null; cmDo(pageId, null, (page) => cmAdd(page, {}, text)) }, 'message-square')
  el.dataset.mo = 'cm-new' // 움직임: 열면 떠오르고 아래 글은 미끄러져 내려간다
  const ta = el.querySelector('.cm-input')
  // 비운 채로 초점이 나가면 접는다. 누른 곳에 글자 커서가 먼저 놓이도록 한 박자 뒤에.
  ta.addEventListener('blur', () => setTimeout(() => {
    if (ta.isConnected && document.activeElement !== ta && !ta.value.trim() && CM.compose === pageId) cmClosePageCompose()
  }, 0))
  return el
}
/** 제목 위 "댓글 추가": 제목 아래에 새 댓글 칸을 열고 초점을 준다(이미 열려 있으면 초점만) */
function cmOpenPageCompose(pageId) {
  const cur = ui.page.querySelector('.cm-page > .cm-compose .cm-input')
  if (CM.compose === pageId && cur) { cur.focus({ preventScroll: true }); return }
  CM.compose = pageId
  CM.focusNew = true // renderPageBody가 칸을 붙이자마자 초점을 준다(자리를 재기 전에 — 보내기 줄까지 그린 크기로 미끄러지게)
  try { renderPage() } finally { CM.focusNew = false }
}
/** renderPageBody가 페이지 토론을 붙인 뒤 부른다 */
function cmAfterAppend(box) {
  if (!CM.focusNew) return
  CM.focusNew = false
  const ta = box.querySelector(':scope > .cm-compose .cm-input')
  if (ta) ta.focus({ preventScroll: true })
}
function cmClosePageCompose() {
  CM.compose = null
  const el = ui.page.querySelector('.cm-page > .cm-compose')
  if (!el) return
  const box = el.parentElement, rect = moOn() ? el.getBoundingClientRect() : null
  moPageShift(ui.page, () => { el.remove(); if (!box.children.length) box.remove() })
  if (rect && rect.height) moGhost(el, rect) // 칸은 사본으로 흐려지며 사라지고, 아래 글은 미끄러져 올라온다
}
// 블록 오른쪽 말풍선: 열린 블록 댓글의 개수
function cmDecorateRow(el, b) {
  const p = curPage()
  if (!p || !Array.isArray(p.comments)) return
  let n = 0
  for (const t of p.comments) if (!t.inline && t.block === b.id && !t.resolved) n += t.items.length
  if (!n) return
  el.append(h('button', { class: 'cm-badge', type: 'button', tabindex: '-1', contenteditable: 'false', title: tt('댓글 {n}개', { n }),
    onmousedown: (e) => e.preventDefault(), onclick: (e) => { e.stopPropagation(); cmOpenForBlock(b.id, e.currentTarget) } }, svgIcon('message-square'), h('span', null, String(n))))
}
// 스레드 팝오버. 상태 st: { kind: 'block'|'inline', block, tid, start?, end?, quote? } — tid가 없으면 새 댓글을 쓰는 중.
function cmOpenThreadPop(anchor, st, focus) {
  CM.pop = st
  CM.editing = null
  const opened = openPop(anchor, cmBuildPop, { cls: 'cm-pop', focus: focus && S.mode === 'edit' ? '.cm-compose .cm-input' : null,
    onClose: () => { if (CM.pop === st) CM.pop = null; cmClearPending() } })
  if (!opened && CM.pop === st) CM.pop = null
  return opened
}
function cmBuildPop() {
  const st = CM.pop, page = curPage(), edit = S.mode === 'edit'
  if (!st || !page) return null
  const live = cmThreads(page)
  const t = st.tid ? live.find((x) => x.id === st.tid) : st.kind === 'block' ? live.find((x) => cmKind(x) === 'block' && x.block === st.block && !x.resolved) : null
  if (t) { st.tid = t.id; return h('div', null, cmThreadEl(page.id, t, edit)) }
  if (st.tid || !edit || !blockById(st.block, page)) return null // 스레드가 사라졌다(삭제, 실행 취소)
  return h('div', null, st.quote ? h('div', { class: 'cm-quote' }, st.quote) : null, cmComposer(tt('댓글 추가…'), (text) => cmSubmitNew(st, text)))
}
function cmSubmitNew(st, text) {
  const page = curPage()
  if (!page || !blockById(st.block, page)) return closePop()
  if (st.kind === 'inline') {
    const el = editableEl(st.key || st.block)
    if (!el || el.textContent.length < st.end) { closePop(); toast(tt('댓글을 달 글을 찾을 수 없습니다')); return }
    cmClearPending()
    commit(() => {
      const t = cmAdd(page, { block: st.block, inline: true, quote: st.quote }, text)
      cmWrapRange(el, st.start, st.end, t.id)
      syncEditable(el)
      st.tid = t.id
    })
  } else commit(() => { st.tid = cmAdd(page, { block: st.block }, text).id })
  if (cmPopOpen()) rebuildPop()
}
/** 편집 영역의 글자 구간 [a, b)를 댓글 표시로 감싼다(글자 노드마다 따로: 다른 서식 태그를 가로질러도 된다). */
function cmWrapRange(el, a, b, id) {
  const r = rangeOf(el, a, b), parts = []
  for (const t of textNodes(el)) {
    if (!r.intersectsNode(t)) continue
    const s = t === r.startContainer ? r.startOffset : 0, e = t === r.endContainer ? r.endOffset : t.length
    if (e > s) parts.push([t, s, e])
  }
  for (const [t, s, e] of parts) {
    let mid = t
    if (e < mid.length) mid.splitText(e)
    if (s > 0) mid = mid.splitText(s)
    const w = document.createElement('span')
    w.setAttribute('data-comment', id)
    mid.replaceWith(w)
    w.append(mid)
  }
}
// 새 글 일부 댓글을 쓰는 동안 고른 글을 칠해 둔다(CSS Custom Highlight API가 있으면)
function cmSetPending(el, a, b) {
  try { if (window.Highlight && CSS.highlights) CSS.highlights.set('cm-pending', new Highlight(rangeOf(el, a, b))) } catch { /* 없어도 된다 */ }
}
function cmClearPending() { try { if (window.CSS && CSS.highlights) CSS.highlights.delete('cm-pending') } catch { /* 무시 */ } }
/** 블록 댓글: 열린 스레드가 있으면 보여 주고(답글), 없으면 새로 쓴다. */
function cmOpenForBlock(bid, anchor) {
  if (!bid || !blockById(bid)) return
  const row = rowEl(bid)
  anchor = anchor || (row && (row.querySelector(':scope > .cm-badge') || row))
  if (anchor) cmOpenThreadPop(anchor, { kind: 'block', block: bid, tid: null }, true)
}
/** 서식 도구의 💬: 고른 글에 댓글. 보내기 전에는 문서를 바꾸지 않는다. */
function cmStartInline() {
  const el = selectionEditable(), sel = getSelection()
  if (!el || !sel.rangeCount || sel.isCollapsed) return
  const key = el.dataset.edit, b = blockById(key.split(':')[0])
  if (!b || !(key === b.id ? isRich(b.type) : key.includes(':c:'))) return // 글 블록, 그리고 표의 칸
  const start = caretOffset(el, 'start'), end = caretOffset(el, 'end')
  if (end <= start) return
  const rect = sel.getRangeAt(0).getBoundingClientRect()
  const quote = sel.toString().replace(/\s+/g, ' ').trim().slice(0, 120)
  hideFmt()
  if (cmOpenThreadPop({ getBoundingClientRect: () => rect }, { kind: 'inline', block: b.id, key, start, end, quote, tid: null }, true)) cmSetPending(el, start, end)
}
/** Ctrl+Shift+M: 글을 골랐으면 그 글에, 아니면 블록에 댓글. */
function cmShortcut(bid, el) {
  const b = blockById(bid)
  if (b && ((isRich(b.type) && el.dataset.edit === bid) || el.dataset.edit.startsWith(bid + ':c:')) && !getSelection().isCollapsed) cmStartInline()
  else cmOpenForBlock(bid)
}
/** 글 안의 댓글 표시를 누르면 스레드를 연다. 캐럿과 나머지 클릭 처리는 그대로 둔다(항상 false). */
function cmClick(e) {
  let m = e.target.closest ? e.target.closest('.txt span[data-comment]') : null
  while (m && m.hasAttribute('data-resolved')) m = m.parentElement && m.parentElement.closest('.txt span[data-comment]')
  if (!m || e.target.closest('a[href]') || !getSelection().isCollapsed) return false
  const id = m.getAttribute('data-comment')
  const t = cmThreads(curPage()).find((x) => x.id === id && !x.resolved)
  if (t) cmOpenThreadPop(m, { kind: 'inline', block: t.block, tid: id }, false)
  return false
}
// 댓글 보기 패널(더 보기 메뉴): 이 페이지의 열린 댓글과 해결된 댓글. 위치를 누르면 그리로 간다.
function cmOpenPanel(anchor) {
  CM.pop = null
  CM.editing = null
  openPop(anchor, cmBuildPanel, { cls: 'cm-pop cm-panel' })
}
function cmWhere(page, t) {
  if (cmKind(t) === 'page') return tt('📄 페이지 토론')
  const b = blockById(t.block, page)
  if (!t.inline) return '💬 ' + (b ? blockLabel(b) : tt('블록'))
  let cur = ''
  for (const x of page.blocks) for (const part of blockHtmls(x)) cmEditMarks(part, (s, id) => { if (id === t.id && !s.querySelector('span[data-comment="' + t.id + '"]')) cur += s.textContent })
  return '🖍 “' + (cur.replace(/\s+/g, ' ').trim().slice(0, 80) || t.quote || '') + '”'
}
function cmGoTo(t) {
  closePop()
  if (cmKind(t) !== 'page') { jumpToBlock(t.block); return }
  ui.scroller.scrollTop = 0
  const box = $('.cm-page', ui.page)
  if (box) { box.classList.remove('blk-flash'); void box.offsetWidth; box.classList.add('blk-flash'); setTimeout(() => box.classList.remove('blk-flash'), 1700) }
}
function cmBuildPanel() {
  const page = curPage(), edit = S.mode === 'edit'
  if (!page) return null
  const order = (t) => (t.block ? blockIndex(t.block, page) + 1 : 0)
  const all = cmThreads(page).slice().sort((a, b) => order(a) - order(b))
  const open = all.filter((t) => !t.resolved), done = all.filter((t) => t.resolved)
  const list = CM.tab === 'resolved' ? done : open
  const tab = (k, label, n) => h('button', { class: 'cm-tab' + (CM.tab === k ? ' on' : ''), type: 'button', onmousedown: (e) => e.preventDefault(),
    onclick: () => { CM.tab = k; CM.editing = null; rebuildPop() } }, `${label} ${n}`)
  return h('div', null,
    h('div', { class: 'cm-tabs' }, tab('open', tt('열린 댓글'), open.length), tab('resolved', tt('해결된 댓글'), done.length)),
    list.length ? list.map((t) => h('div', { class: 'cm-entry' },
      h('button', { class: 'cm-where', type: 'button', title: tt('이 위치로 이동'), onclick: () => cmGoTo(t) }, cmWhere(page, t)),
      cmThreadEl(page.id, t, edit, { quote: false })))
      : h('div', { class: 'cm-empty' }, CM.tab === 'resolved' ? tt('해결된 댓글이 없습니다') : tt('열린 댓글이 없습니다. 블록 메뉴(⋮⋮)의 “댓글”이나 Ctrl+Shift+M으로 남겨 보세요.')))
}

