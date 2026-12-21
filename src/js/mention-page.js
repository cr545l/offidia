// ---- 페이지 멘션 ------------------------------------------------------------------
// 글 안의 페이지 링크는 <a href="#p/ID" data-page="ID">제목</a>. 그릴 때 지금 제목·아이콘으로 바꿔 보여 주고,
// 편집 모드에서는 한 덩어리(contenteditable=false)로 다룬다. 이 속성들은 저장할 때 정화로 빠진다.
function decorateMentions(root, edit = S.mode === 'edit') {
  for (const a of root.querySelectorAll('a[data-page]')) {
    if (a.dataset.block) { decorateBlockMention(a, edit); continue }
    const p = pageById(a.dataset.page)
    if (p && a.textContent !== (p.title || tt('제목 없음'))) a.textContent = p.title || tt('제목 없음')
    a.classList.add('mention')
    a.classList.toggle('missing', !p)
    setMentionIcon(a, p)
    a.title = p ? tt('페이지로 이동') : tt('삭제된 페이지')
    if (edit) a.contentEditable = 'false'
  }
}
/** 다른 문서에서 붙여 넣은 멘션 중 이 문서에 없는 페이지는 글자로 남긴다 */
function unwrapMissingMentions(html) {
  if (!str(html).includes('data-page')) return html
  const d = INERT.createElement('div')
  d.innerHTML = html
  for (const a of d.querySelectorAll('a[data-page]')) if (!pageById(a.getAttribute('data-page'))) a.replaceWith(a.textContent)
  return d.innerHTML
}
const pathHint = (p) => ancestors(p).map((q) => q.title || tt('제목 없음')).join(' / ')
let linkCtx = null // { el, id, start, trig, len, miss, block, embed }
/** trig: '[[' · '@' (글 안 멘션) · '![[' (끼워 넣기) · '' (블록: /페이지 링크 · /끼워 넣기).
 *  block: true(이 블록을 페이지 링크로) · 'embed'(끼워 넣기 — block-refs.js) */
function openLinkMenu(el, id, start, trig, block = false) {
  const embed = trig === '![[' || block === 'embed'
  const ctx = { el, id, start, trig, len: trig.length, miss: 0, block: block === true, embed }
  openMenu(caretRect() || el.getBoundingClientRect(), linkItems('', ctx), { keyboard: true, onClose: () => { if (linkCtx === ctx) linkCtx = null } })
  linkCtx = ctx
}
/** composingNow: 한글 조합 중(ㅂ→브→블)에는 못 찾아도 세지 않는다 */
function updateLinkMenu(composingNow = false) {
  const ctx = linkCtx
  if (!ctx || !document.contains(ctx.el)) return closeMenu()
  const off = caretOffset(ctx.el), text = ctx.el.textContent
  if (off < ctx.start + ctx.len || text.slice(ctx.start, ctx.start + ctx.len) !== ctx.trig) return closeMenu()
  const q = text.slice(ctx.start + ctx.len, off)
  if (q.length > (/[#^]/.test(q) ? 120 : 40) || /\n/.test(q) || (ctx.trig === '@' && /^\s/.test(q))) return closeMenu() // 블록 고르기(페이지#제목)는 더 길다
  const items = linkItems(q, ctx)
  ctx.miss = items.some((it) => it.page || it.date || it.person) ? 0 : composingNow ? ctx.miss : ctx.miss + 1
  if (ctx.trig === '@' && ctx.miss > 2) return closeMenu() // 이메일·일반 글자의 @
  fillMenu(items)
}
/** 제목으로 페이지 찾기: 같음 → 앞부분 → 들어 있음, 같은 점수는 최근에 바뀐 차례. q가 비면 최근 차례. 행 템플릿 · 템플릿 편집용 페이지는 뺀다 */
function pageMatches(q, n = 8) {
  const ql = str(q).trim().toLowerCase()
  const score = (p) => { const t = (p.title || tt('제목 없음')).toLowerCase(); return !ql ? 0 : t === ql ? 3 : t.startsWith(ql) ? 2 : t.includes(ql) ? 1 : -1 }
  const tplEd = tplEditIds()
  return S.doc.pages.filter((p) => !p.tpl && !tplEd.has(p.id)).map((p) => [p, score(p)]).filter(([, s]) => s >= 0)
    .sort((a, b) => b[1] - a[1] || str(b[0].updated || b[0].created).localeCompare(str(a[0].updated || a[0].created)))
    .slice(0, n).map(([p]) => p)
}
function linkItems(q, ctx) {
  const refs = refLinkItems(q, ctx) // [[페이지#제목] · [[#^블록] …: 블록 고르기(block-refs.js)
  if (refs) return refs
  const ql = q.trim().toLowerCase()
  const found = pageMatches(q, 8).filter((p) => !ctx.embed || !p.db)
  const out = [{ section: ctx.embed ? tt('끼워 넣을 페이지') : ctx.block ? tt('페이지 링크 블록') : tt('페이지 링크') },
    ...found.map((p) => ({ page: p.id, label: p.title || tt('제목 없음'), icon: pageIcon(p), hint: pathHint(p) || null, action: () => (ctx.embed ? refEmbedPick(ctx, p.id) : pickLink(ctx, p.id)) }))]
  if (ctx.embed) {
    out.push({ section: tt('블록을 끼워 넣으려면 페이지 이름 뒤에 # (제목) · #^ (블록)') })
    return out
  }
  if (ctx.trig === '@') {
    const days = mentionDateItems(q, ctx)
    if (days.length) out.unshift({ section: tt('날짜') }, ...days)
    const people = personLinkItems(q, ctx) // 문서의 구성원
    if (people.length) out.unshift(...people)
  }
  if (ql) out.push({ section: tt('새로 만들기') }, { label: tt('“{title}” 새 페이지', { title: q.trim() }), icon: '＋', hint: tt('이 페이지 아래에 만들고 링크'), action: () => pickLink(ctx, null, q.trim()) })
  return out
}
function addLinkedPage(np) {
  const pages = S.doc.pages, desc = pageDescendants(S.pageId)
  pages.splice(pages.indexOf(desc.length ? desc[desc.length - 1] : curPage()) + 1, 0, np)
  S.expanded.add(S.pageId)
  lsSet(expandKey(), [...S.expanded])
}
function pickLink(ctx, pageId, newTitle = '') {
  const el = ctx.el, b = ctx.id === 'title' ? null : blockById(ctx.id)
  if (!editTargetOk(ctx.id) || !document.contains(el)) return
  const end = Math.max(caretOffset(el), ctx.start + ctx.len)
  const np = pageId ? null : newPage(newTitle, S.pageId)
  const id = pageId || np.id
  if (ctx.block) { // 블록 자체를 페이지 링크로
    rangeOf(el, ctx.start, end).deleteContents()
    const empty = !el.textContent.trim()
    commit(() => {
      if (np) addLinkedPage(np)
      syncEditable(el)
      if (empty) { convertBlock(b, 'page'); b.page = id } else insertAfter(b.id, newBlock('page', { page: id }))
    })
    return
  }
  domEdit(el, () => {
    if (np) addLinkedPage(np)
    const r = rangeOf(el, ctx.start, end)
    r.deleteContents()
    const a = document.createElement('a')
    a.setAttribute('href', '#p/' + id)
    a.setAttribute('data-page', id)
    a.textContent = (np || pageById(id)).title || tt('제목 없음')
    const sp = document.createTextNode(' ') // 멘션 뒤에 캐럿이 설 자리
    r.insertNode(sp)
    r.insertNode(a)
    decorateMentions(el)
    const c = document.createRange()
    c.setStart(sp, 1)
    c.collapse(true)
    getSelection().removeAllRanges()
    getSelection().addRange(c)
  })
  if (np) renderTree()
}


