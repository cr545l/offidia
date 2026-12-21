// ---- 블록 참조 · 끼워 넣기(옵시디언식) -------------------------------------------------------------
// 글 안 블록 링크: [[ 뒤에 #을 치면 블록을 고른다. 고르면 블록 링크 멘션 <a href="#p/P/b/B" data-page="P" data-block="B">(ui-block-menu.js)이 된다.
//   [[페이지#제목]] 그 페이지의 제목 · [[페이지#^글]] 그 페이지의 블록 · [[#제목]] · [[#^글]] 이 페이지 · [[##제목]] · [[^^글]] 문서 전체
// 끼워 넣기(트랜스클루전): ![[ · /끼워 넣기 · 블록 메뉴 "끼워 넣기로 복사" 뒤 붙여 넣기 → { type: 'transclude', page: P, block?: B } 블록.
//   원본을 읽기 전용으로 그대로 비춘다(원본이 바뀌면 곧바로 따라 바뀐다 — live 블록). 비추는 범위(refSection):
//   제목이면 그 제목의 구역(다음의 같은 · 더 높은 제목까지), 다른 블록이면 그 블록과 하위 블록, block이 없으면 페이지 전체.
//   고치려면 원본으로 가거나 "동기화 블록으로 바꾸기"(원본 자리를 동기화 원본으로 묶고 이 자리를 사본으로 — block-synced.js),
//   지금 내용을 그대로 옮겨 두려면 "보통 블록으로 풀기". 내보내기 · 복사(Markdown · HTML)에는 비춘 내용을 펼쳐 넣는다(exportFlatten).
// 블록 백링크: 블록을 가리키는 멘션 · 끼워 넣기가 있으면 그 줄 오른쪽에 수(.ref-badge)를 보이고, 누르면 가리킨 곳 목록(누르면 그 블록으로).
const REF_TYPE = 'transclude'
const REF_MAX_DEPTH = 3 // 끼워 넣기 안의 끼워 넣기는 이 깊이까지만 펼친다
const TC = {
  stack: [], // 지금 그리는 끼워 넣기들의 열쇠(페이지/블록) — 순환을 찾는다
  pages: [], // 지금 그리는 끼워 넣기들이 비추는 페이지
  open: new Set(), // 끼워 넣기 안에서 펼친 토글: '끼워 넣기 블록 id:원본 블록 id'(화면 상태만 — 원본은 그대로)
  ix: null, // 블록 백링크 색인 { doc, rev, map: 블록 id → [{ page, block, kind }] }
}
const refKey = (b) => b.page + '/' + (b.block || '')
/** 블록 i가 비추는 구역 [i, end): 토글이 아닌 제목은 다음의 같은 · 더 높은 제목(같은 들여쓰기)이나 더 얕은 블록 앞까지, 나머지는 그 블록과 하위 블록 */
function refSection(blocks, i) {
  const b = blocks[i]
  if (!b) return [i, i]
  let end = subtreeEnd(blocks, i)
  if (isHeading(b.type) && !b.toggle) {
    const lv = +b.type[1], ind = indentOf(b)
    while (end < blocks.length) {
      const x = blocks[end], xi = indentOf(x)
      if (xi < ind || (xi === ind && isHeading(x.type) && +x.type[1] <= lv)) break
      end++
    }
  }
  return [i, end]
}
/** 끼워 넣기 블록이 비추는 것: { page, i, end, head? } 또는 { page?, err } */
function refTarget(b) {
  const p = pageById(b.page)
  if (!p) return { err: isTrashed(b.page) ? tt('끼워 넣은 페이지가 휴지통에 있습니다') : tt('끼워 넣은 페이지를 찾을 수 없습니다') }
  if (p.db) return { page: p, err: tt('데이터베이스는 끼워 넣을 수 없습니다. 링크된 보기를 쓰세요.') }
  const blocks = p.blocks || []
  if (!b.block) return { page: p, i: 0, end: blocks.length }
  const i = blocks.findIndex((x) => x.id === b.block)
  if (i < 0) return { page: p, err: tt('끼워 넣은 블록을 찾을 수 없습니다') }
  const [s, e] = refSection(blocks, i)
  return { page: p, i: s, end: e, head: blocks[i] }
}
/** 다시 그릴지 견줄 값: 비추는 내용(안의 끼워 넣기까지)이 같으면 같다 */
function refSig(b, depth = 0) {
  const t = refTarget(b)
  if (t.err) return String(cyrb53('e' + (t.page ? t.page.id + t.page.title : '') + t.err))
  const p = t.page, slice = p.blocks.slice(t.i, t.end)
  let s = JSON.stringify([p.title, p.icon, slice])
  if (depth < REF_MAX_DEPTH) for (const x of slice) if (x.type === REF_TYPE) s += refSig(x, depth + 1)
  return String(cyrb53(s))
}
/** 그 페이지 안에서 그 블록을 담은 끼워 넣기가 스스로를 비추게 되는가(같은 페이지의 구역 안에 자기 자신이 있다) */
function refSelfInside(pageId, blockId, hostId) {
  if (pageId !== S.pageId) return false
  const p = pageById(pageId), host = p && p.blocks.findIndex((x) => x.id === hostId)
  if (!p || host < 0) return false
  if (!blockId) return true
  const i = p.blocks.findIndex((x) => x.id === blockId)
  if (i < 0) return false
  const [s, e] = refSection(p.blocks, i)
  return host >= s && host < e
}

// ---- 그리기 -----------------------------------------------------------------------------------
/** 끼워 넣기 안의 블록: 원본 블록 그대로(펼친 토글만 화면 상태로 바꾼 사본) */
function refView(b, slice) {
  return slice.map((x) => (isToggle(x) && TC.open.has(b.id + ':' + x.id) ? { ...x, open: !x.open } : x))
}
function refRender(b, el, edit) {
  const t = refTarget(b), key = refKey(b), p = t.page
  el.dataset.sig = refSig(b)
  const src = p ? '#p/' + p.id + (t.head ? '/b/' + t.head.id : '') : null
  const what = t.head ? blockLabel(t.head) : ''
  const head = h('div', { class: 'tc-head' },
    h('a', { class: 'tc-src', href: src || '#', title: tt('원본으로 이동'), onclick: (e) => { if (!src) e.preventDefault() } },
      h('span', { class: 'tc-ic' }, p ? pageIcon(p) : svgIcon('triangle-alert')),
      h('span', { class: 'tc-pt' }, p ? p.title || tt('제목 없음') : tt('찾을 수 없는 페이지')),
      what && h('span', { class: 'tc-sep' }, '›'), what && h('span', { class: 'tc-bt' }, what)),
    edit && h('button', { class: 'tc-more', type: 'button', title: tt('더 보기'), 'aria-label': tt('더 보기'), onmousedown: (e) => e.preventDefault(),
      onclick: (e) => { e.stopPropagation(); openMenu(e.currentTarget.getBoundingClientRect(), refMenuItems(b), { keyboard: true }) } }, svgIcon('ellipsis')))
  const body = h('div', { class: 'tc-body' })
  const rootPage = (curPage() || {}).id
  const cycle = !t.err && (TC.stack.includes(key) || (!b.block && (p.id === rootPage || TC.pages.includes(p.id))))
  if (t.err) body.append(h('div', { class: 'tc-note' }, svgIcon('triangle-alert'), t.err))
  else if (cycle) body.append(h('div', { class: 'tc-note' }, svgIcon('refresh-cw'), tt('자기 자신을 끼워 넣어서 여기서는 펼치지 않습니다')))
  else if (TC.stack.length >= REF_MAX_DEPTH) body.append(h('div', { class: 'tc-note' }, tt('끼워 넣기가 너무 깊어 여기서는 펼치지 않습니다')))
  else if (t.end <= t.i) body.append(h('div', { class: 'tc-note' }, tt('빈 페이지')))
  else {
    TC.stack.push(key); TC.pages.push(p.id)
    try {
      const view = refView(b, p.blocks.slice(t.i, t.end))
      renderRange(body, view, 0, view.length, indentOf(view[0]), false)
    } finally { TC.stack.pop(); TC.pages.pop() }
    refInert(body, b)
  }
  el.append(h('div', { class: 'body tc' + (t.err || cycle ? ' tc-bad' : ''), 'data-norubber': '' }, head, body))
}
/** 끼워 넣은 줄을 화면의 블록 줄과 떼어 놓는다: id · 편집 영역 표시를 걷고(손잡이 · 선택 · 캐럿이 원본 줄로 헷갈리지 않게), 댓글 표시는 뺀다.
 *  토글은 이 자리에서만 펼치고 접는다(원본은 그대로) */
function refInert(body, b) {
  const mine = (n) => n.closest('.tc-body') === body // 안쪽 끼워 넣기는 그쪽이 이미 했다
  for (const n of body.querySelectorAll('[data-id]')) if (mine(n)) { n.dataset.refId = n.dataset.id; delete n.dataset.id }
  for (const n of body.querySelectorAll('[data-edit]')) n.removeAttribute('data-edit')
  for (const n of body.querySelectorAll('[contenteditable]')) n.removeAttribute('contenteditable')
  for (const n of body.querySelectorAll('.cm-badge, .ref-badge, .sync-bar')) if (mine(n)) n.remove()
  for (const mk of body.querySelectorAll('.blk > .marker')) {
    const row = mk.parentElement
    if (!mine(row) || !(row.dataset.type === 'toggle' || row.hasAttribute('data-toggle'))) continue
    const fresh = mk.cloneNode(true) // 원본 줄의 펼치기 동작을 떼어 낸다
    fresh.addEventListener('click', (e) => {
      e.stopPropagation()
      const k = b.id + ':' + row.dataset.refId
      if (TC.open.has(k)) TC.open.delete(k); else TC.open.add(k)
      const host = body.closest('.blk[data-id]'), hb = host && blockById(host.dataset.id)
      if (hb) refreshRow(hb)
    })
    mk.replaceWith(fresh)
  }
}

// ---- 블록 메뉴 · 바꾸기 ----------------------------------------------------------------------------
function refMenuItems(b) {
  const t = refTarget(b)
  return [
    t.page && { label: tt('원본으로 이동'), icon: 'arrow-up-right', action: () => refGo(t.page.id, t.head ? t.head.id : null) },
    !t.err && b.block && { label: tt('동기화 블록으로 바꾸기'), icon: 'refresh-cw', hint: tt('여기서 고쳐도 원본이 함께 바뀝니다'), action: () => refToSynced(b.id) },
    !t.err && { label: tt('보통 블록으로 풀기'), icon: 'unlink', hint: tt('지금 내용을 이 자리에 복사합니다'), action: () => refUnwrap(b.id) },
  ].filter(Boolean)
}
/** 그 페이지(의 그 블록)로 간다 */
function refGo(pid, bid) {
  if (pid === S.pageId && !PEEK) { if (bid) jumpToBlock(bid); return }
  location.hash = '#p/' + pid + (bid ? '/b/' + bid : '')
}
/** 비추던 내용을 사본으로 바꿔 놓는다(새 id). 안의 끼워 넣기는 그대로 끼워 넣기로 남는다 */
function refUnwrap(id) {
  const b = blockById(id), t = b && refTarget(b)
  if (!t || t.err) return
  const slice = t.page.blocks.slice(t.i, t.end).filter((x) => !String(x.id).includes('@')) // 동기화 사본의 자식은 머리 블록이 다시 채운다
  const base = slice.length ? Math.min(...slice.map(indentOf)) : 0
  const copies = cloneBlocks(slice).map((c, k) => {
    setIndent(c, indentOf(slice[k]) - base + indentOf(b))
    if (c.type === 'synced') delete c.orig // 같은 묶음의 사본이 된다
    if (c.type === 'database' && !Array.isArray(c.views)) { c.views = [] } // 데이터베이스를 하나 더 갖지 않는다: 링크된 보기로
    return c
  })
  cmStripBlocks(copies)
  BS.ids = []
  commit(() => {
    const blocks = curPage().blocks, i = blocks.indexOf(b)
    if (i >= 0) blocks.splice(i, 1, ...copies)
  })
}
/** 원본 자리를 동기화 원본으로 묶고 이 자리를 그 사본으로 바꾼다 — 이제 어느 쪽에서 고쳐도 함께 바뀐다 */
function refToSynced(id) {
  const b = blockById(id), t = b && refTarget(b)
  if (!t || t.err || !b.block) return
  const p = t.page, blocks = p.blocks, first = blocks[t.i]
  const slice = blocks.slice(t.i, t.end)
  if (first.type !== 'synced') {
    if (syncOwner(blocks, t.i) || slice.some((x) => x.type === 'synced')) { toast(tt('동기화 블록 안의 블록은 바꿀 수 없습니다. 원본의 동기화 블록을 복사해 붙여 넣으세요.')); return }
    if (slice.some((x) => indentOf(x) >= 8)) { toast(tt('너무 깊이 들여쓴 블록이 있어 동기화 블록으로 묶을 수 없습니다')); return }
    if (p.id === S.pageId && blocks.indexOf(b) >= t.i && blocks.indexOf(b) < t.end) { toast(tt('자기 자신을 끼워 넣은 블록은 바꿀 수 없습니다')); return }
  }
  BS.ids = []
  commit(() => {
    let sid
    if (first.type === 'synced') sid = first.sync
    else {
      const head = newBlock('synced')
      head.orig = true
      sid = head.sync = 's-' + head.id
      setIndent(head, Math.min(...slice.map(indentOf)))
      for (const x of slice) setIndent(x, indentOf(x) + 1)
      blocks.splice(t.i, 0, head)
    }
    const cur = blockById(id)
    if (!cur) return
    convertBlock(cur, 'synced')
    cur.sync = sid
    delete cur.orig
  })
  toast(tt('동기화 블록으로 바꿨습니다. 이제 어느 쪽에서 고쳐도 함께 바뀝니다.'), 4000)
}

// ---- 끼워 넣기 복사 · 붙여 넣기 -------------------------------------------------------------
/** 블록 메뉴 "끼워 넣기로 복사": 붙여 넣을 곳에서 Ctrl+V를 누르면 이 블록을 비추는 끼워 넣기가 생긴다 */
function refCopyEmbed() {
  const id = selHeads()[0]
  if (id) copyText('offidia-embed:' + S.pageId + '/' + id, tt('끼워 넣기로 복사했습니다. 붙여 넣을 곳에서 Ctrl+V를 누르세요.'))
}
/** 클립보드에 "끼워 넣기로 복사" 표식이 있고 그 블록이 이 문서에 있으면 끼워 넣기 블록 하나 */
function refFromClip(dt) {
  const m = /^offidia-embed:([^/\s]+)\/(\S+)$/.exec(str(dt.getData('text/plain')).trim())
  const p = m && pageById(m[1])
  if (!p || !blockById(m[2], p)) return null
  return [newBlock(REF_TYPE, { page: m[1], block: m[2] })]
}

// ---- [[ · ![[ 메뉴의 블록 고르기 ---------------------------------------------------------------
const REF_SKIP = new Set(['divider', 'synced', 'columns', 'column', REF_TYPE, 'toc', 'breadcrumb'])
const refHasText = (b) => !!blockPlain(b).trim()
/** 블록 링크로 고를 수 있는 블록: 동기화 사본의 자식 · 틀 블록은 빼고, 글이 없는 글 블록도 뺀다 */
const refPickable = (b) => !String(b.id).includes('@') && !REF_SKIP.has(b.type) && (refHasText(b) || !isRich(b.type))
const refBlockIcon = (b) => (isHeading(b.type) ? 'heading-' + b.type[1] : { todo: 'square-check', bullet: 'list', number: 'list-ordered', code: 'code', image: 'image',
  quote: 'quote', callout: 'lightbulb', table: 'table', database: 'database', page: 'file-text', equation: 'sigma' }[b.type] || 'text')
/**
 * 링크 메뉴의 검색어가 블록을 고르는 모양이면 그 항목들, 아니면 null(페이지 고르기 그대로).
 * 'Title#q' 그 페이지의 제목 · 'Title#^q' 그 페이지의 블록 · '#q' · '#^q' 이 페이지 · '##q' 모든 제목 · '^^q' 모든 블록
 */
function refLinkItems(q, ctx) {
  if (ctx.trig !== '[[' && !ctx.embed) return null
  let mode, page = null, text
  const all = /^(##|\^\^)([\s\S]*)$/.exec(q)
  if (all) { mode = all[1] === '##' ? 'heads' : 'blocks'; text = all[2] }
  else {
    const k = q.indexOf('#')
    if (k < 0) return null
    const name = q.slice(0, k).trim(), rest = q.slice(k + 1)
    page = name ? S.doc.pages.find((p) => (p.title || '').trim().toLowerCase() === name.toLowerCase()) || pageMatches(name, 1)[0] || null : curPage()
    mode = rest.startsWith('^') ? 'blocks' : 'heads'
    text = mode === 'blocks' ? rest.slice(1) : rest
    if (!page) return [{ section: ctx.embed ? tt('끼워 넣을 블록') : tt('블록 링크') }]
    if (page.db) return [{ section: tt('데이터베이스에는 고를 블록이 없습니다') }]
  }
  const ql = text.trim().toLowerCase(), tplEd = tplEditIds()
  const pages = page ? [page] : S.doc.pages.filter((p) => !p.tpl && !tplEd.has(p.id) && !p.db)
  const hits = []
  for (const p of pages) {
    for (const b of p.blocks || []) {
      if (mode === 'heads' ? !isHeading(b.type) || String(b.id).includes('@') : !refPickable(b)) continue
      const t = blockPlain(b).replace(/\s+/g, ' ').trim().toLowerCase()
      const score = !ql ? 0 : t === ql ? 3 : t.startsWith(ql) ? 2 : t.includes(ql) ? 1 : -1
      if (score < 0) continue
      hits.push({ p, b, score })
    }
    if (hits.length > 400) break
  }
  if (!page) hits.sort((a, b) => b.score - a.score)
  const label = (b) => blockLabel(b)
  const sec = ctx.embed ? tt('끼워 넣을 블록') : tt('블록 링크')
  const where = page ? (page.id === S.pageId ? tt('이 페이지') : page.title || tt('제목 없음')) : mode === 'heads' ? tt('모든 페이지의 제목') : tt('모든 페이지의 블록')
  return [{ section: sec + ' · ' + where },
    ...hits.slice(0, 24).map(({ p, b }) => ({ page: p.id, label: label(b), icon: refBlockIcon(b), hint: page ? null : p.title || tt('제목 없음'),
      action: () => (ctx.embed ? refEmbedPick(ctx, p.id, b.id) : refMentionPick(ctx, p.id, b.id)) }))]
}
/** 블록 링크 멘션 하나(글 안에 넣을 <a>) */
function refMentionNode(pid, bid, target) {
  const a = document.createElement('a')
  a.setAttribute('href', `#p/${pid}/b/${bid}`)
  a.setAttribute('data-page', pid)
  a.setAttribute('data-block', bid)
  a.textContent = blockLabel(target)
  return a
}
/** 링크 메뉴에서 블록을 골랐다: 친 [[… 를 블록 링크 멘션으로 바꾼다 */
function refMentionPick(ctx, pid, bid) {
  const el = ctx.el, p = pageById(pid), target = p && blockById(bid, p)
  if (!target || !editTargetOk(ctx.id) || !document.contains(el)) return
  const end = Math.max(caretOffset(el), ctx.start + ctx.len)
  domEdit(el, () => {
    const r = rangeOf(el, ctx.start, end)
    r.deleteContents()
    const a = refMentionNode(pid, bid, target), sp = document.createTextNode(' ') // 멘션 뒤에 캐럿이 설 자리
    r.insertNode(sp)
    r.insertNode(a)
    decorateMentions(el)
    const c = document.createRange()
    c.setStart(sp, 1)
    c.collapse(true)
    getSelection().removeAllRanges()
    getSelection().addRange(c)
  })
}
/** 끼워 넣을 것을 골랐다(블록을 주지 않으면 페이지 전체): 친 ![[… 를 지우고, 줄이 비면 그 줄을, 아니면 아래에 끼워 넣기 블록을 둔다 */
function refEmbedPick(ctx, pid, bid = null) {
  const el = ctx.el, b = blockById(ctx.id)
  if (!b || !document.contains(el)) return
  const p = pageById(pid)
  if (!p) return
  if (p.db) { toast(tt('데이터베이스는 끼워 넣을 수 없습니다. 링크된 보기를 쓰세요.')); return }
  if (refSelfInside(pid, bid, b.id)) { toast(tt('자기 자신은 끼워 넣을 수 없습니다')); return }
  const end = Math.max(caretOffset(el), ctx.start + ctx.len)
  rangeOf(el, ctx.start, end).deleteContents()
  const empty = !el.textContent.trim() && isRich(b.type)
  let next = null
  commit(() => {
    syncEditable(el)
    let nb
    if (empty) { convertBlock(b, REF_TYPE); b.page = pid; if (bid) b.block = bid; nb = b } else nb = insertAfter(b.id, newBlock(REF_TYPE, bid ? { page: pid, block: bid } : { page: pid }))
    const blocks = curPage().blocks, i = blocks.indexOf(nb)
    if (i === blocks.length - 1) { next = newBlock('p'); setIndent(next, indentOf(nb)); blocks.push(next) } // 끝에 두면 이어 쓸 빈 줄
  }, { focus: null })
  if (next) focusBlock(next.id)
}

// ---- 블록 백링크 -------------------------------------------------------------------------------
/** 블록 id → 그 블록을 가리키는 곳 [{ page, block(가리킨 블록, 제목이면 null), kind: 'link'|'embed' }]. 문서가 바뀔 때만 다시 센다 */
function refIndex() {
  const ix = TC.ix
  if (ix && ix.doc === S.doc && ix.rev === S.rev) return ix.map
  const map = new Map(), tplEd = tplEditIds(), RE = /href="#p\/[^"/]+\/b\/([^"]+)"/g
  const add = (bid, page, block, kind) => {
    let list = map.get(bid)
    if (!list) map.set(bid, (list = []))
    if (!list.some((x) => x.page === page && x.block === block && x.kind === kind)) list.push({ page, block, kind })
  }
  for (const p of S.doc.pages) {
    if (p.tpl || tplEd.has(p.id)) continue
    for (const b of p.blocks || []) {
      if (String(b.id).includes('@')) continue // 동기화 사본의 자식: 원본 자리에서 센다
      if (b.type === REF_TYPE && b.block) add(b.block, p, b, 'embed')
      for (const s of blockHtmls(b)) if (s.includes('/b/')) for (const m of s.matchAll(RE)) add(m[1], p, b, 'link')
    }
    const rt = richTitle(p)
    if (rt && rt.includes('/b/')) for (const m of rt.matchAll(RE)) add(m[1], p, null, 'link')
  }
  TC.ix = { doc: S.doc, rev: S.rev, map }
  return map
}
/** 블록 줄에 백링크 수(renderBlock 끝에서). 끼워 넣은 줄에는 달지 않는다 */
function refDecorateRow(el, b) {
  if (TC.stack.length || !S.doc || String(b.id).includes('@')) return
  const list = refIndex().get(b.id)
  if (!list || !list.length) return
  if (el.querySelector(':scope > .cm-badge')) el.classList.add('has-cm')
  el.append(h('button', { class: 'ref-badge', type: 'button', tabindex: '-1', contenteditable: 'false', title: tt('이 블록을 가리키는 곳 {n}개', { n: list.length }),
    onmousedown: (e) => e.preventDefault(), onclick: (e) => { e.stopPropagation(); refBadgeMenu(e.currentTarget, b) } },
  svgIcon('arrow-down-left'), h('span', null, String(list.length))))
}
function refBadgeMenu(anchor, b) {
  const list = refIndex().get(b.id) || []
  openMenu(anchor.getBoundingClientRect(), [{ section: tt('이 블록을 가리키는 곳') },
    ...list.map((x) => ({ icon: pageIcon(x.page), label: x.page.title || tt('제목 없음'),
      hint: (x.kind === 'embed' ? tt('끼워 넣음') : tt('링크')) + (x.block ? ' · ' + blockLabel(x.block) : ' · ' + tt('제목')),
      action: () => refGo(x.page.id, x.block ? x.block.id : null) }))], { keyboard: true })
}
/** 페이지 백링크 목록의 한 페이지 q 안에서 id를 가리키는 블록들(글 조각을 보일 자리) */
function refBacklinkSpots(q, id) {
  const needle = `href="#p/${id}"`, part = `href="#p/${id}/b/`
  return (q.blocks || []).filter((b) => !String(b.id).includes('@') && ((b.type === REF_TYPE && b.page === id) ||
    blockHtmls(b).some((s) => s.includes(needle) || s.includes(part))))
}

// ---- 내보내기 · 복사: 끼워 넣기를 비춘 내용으로 펼친다 ---------------------------------------------
/** list 안의 끼워 넣기를 원본 블록의 사본으로 바꾼 목록(바꿀 것이 없으면 list 그대로). 펼 수 없으면 원본 링크 한 줄 */
function refExpand(list, depth = 0, seen = []) {
  if (!list.some((b) => b.type === REF_TYPE)) return list
  const out = []
  for (const b of list) {
    if (b.type !== REF_TYPE) { out.push(b); continue }
    const t = refTarget(b), key = refKey(b)
    if (t.err || depth >= REF_MAX_DEPTH || seen.includes(key)) {
      const title = t.page ? t.page.title || tt('제목 없음') : tt('찾을 수 없는 페이지')
      out.push({ id: b.id, type: 'p', html: t.page ? `<a href="#p/${t.page.id}" data-page="${t.page.id}">${escapeHtml(title)}</a>` : escapeHtml(t.err || title), ...(b.indent ? { indent: b.indent } : {}) })
      continue
    }
    const slice = t.page.blocks.slice(t.i, t.end), base = slice.length ? Math.min(...slice.map(indentOf)) : 0
    const copies = slice.map((x) => {
      const c = { ...x, id: x.id + '~' + b.id }
      const ind = indentOf(x) - base + indentOf(b)
      if (ind) c.indent = Math.min(8, ind); else delete c.indent
      return c
    })
    out.push(...refExpand(copies, depth + 1, [...seen, key]))
  }
  return out
}

defineBlock(REF_TYPE, {
  fields: ['page', 'block'],
  init(b) { b.page = '' },
  normalize(b, out) {
    out.page = str(b.page)
    if (str(b.block)) out.block = str(b.block); else delete out.block
  },
  live: true,
  sig: (b) => refSig(b),
  render(b, el, ctx) { refRender(b, el, ctx.edit) },
  plain: () => '', // 검색에는 원본 자리만 나온다
  // 복사 · 내보내기는 exportFlatten · exportMdBlocks · exportPageHtml이 미리 펼친다. 여기는 그 밖에서 이 블록 하나만 바꿀 때
  md: (b) => blocksToMarkdown(refExpand([b])),
  html: (b) => blocksToHtml(refExpand([b])),
  menu: (b) => refMenuItems(b),
  slash: [{ t: REF_TYPE, label: tt('끼워 넣기'), hint: tt('다른 페이지나 블록을 그대로 비춥니다'), icon: 'copy',
    kw: 'embed transclude transclusion block reference include 끼워 넣기 임베드 블록 참조 트랜스클루전 포함', // i18n-ignore
    run: (b, el) => { syncEditable(el); touched(); openLinkMenu(el, b.id, caretOffset(el), '', 'embed') } }],
})
