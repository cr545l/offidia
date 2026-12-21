// ---- 블록 메뉴 (⋮⋮ 손잡이를 눌렀을 때) — 고른 블록 전부에 적용 ---------------------------
function openBlockMenu(anchor) {
  const heads = selHeads()
  if (!heads.length) return
  const one = heads.length === 1 ? blockById(heads[0]) : null
  const rect = anchor.getBoundingClientRect()
  const turn = SLASH_ITEMS.filter((it) => TEXT_TYPES.has(it.t) || it.t === 'code')
    .map((it) => ({ label: it.label, icon: it.icon, action: () => { turnInto(selHeads(), it.t); focusSink() } }))
    .concat(TOGGLE_TURNS.map((it) => ({ label: it.label, icon: it.icon, action: () => { turnIntoToggleHeading(selHeads(), it.t); focusSink() } })))
  openMenu(rect, [
    heads.length > 1 && { section: tt('블록 {n}개', { n: heads.length }) },
    { label: tt('삭제'), icon: '🗑', hint: 'Delete', danger: true, action: deleteSelection },
    { label: tt('복제'), icon: '⧉', hint: 'Ctrl+D', action: duplicateSelection },
    { label: tt('위로 이동'), icon: '↑', hint: 'Ctrl+Shift+↑', action: () => moveSelection(-1) },
    { label: tt('아래로 이동'), icon: '↓', hint: 'Ctrl+Shift+↓', action: () => moveSelection(1) },
    { label: tt('색'), icon: '🎨', hint: tt('글자 색 · 배경 색'), action: () => openMenu(rect, colorItems((c) => setBlockColor(selHeads(), c)), { keyboard: true }) },
    ...textDirMenuItems(heads, rect),
    { label: tt('댓글'), icon: '💬', hint: 'Ctrl+Shift+M', action: () => cmOpenForBlock(selHeads()[0]) },
    { label: tt('블록 링크 복사'), icon: '🔗', action: copyBlockLink },
    { label: tt('끼워 넣기로 복사'), icon: 'copy', hint: tt('붙여 넣은 곳에서 이 블록을 그대로 비춥니다'), action: refCopyEmbed },
    { label: tt('옮기기'), icon: '↪', hint: tt('다른 페이지로'), action: () => openMoveTo(rect) },
    { label: tt('페이지로 전환'), icon: '📄', hint: tt('하위 블록은 그 페이지의 본문으로'), action: () => blocksToPage(selHeads()) },
    one && one.type === 'image' && { label: tt('이미지 바꾸기'), icon: '🖼', action: () => pickImages((f) => f[0] && setImage(one.id, f[0])) },
    one && one.type === 'image' && isRemote(one.src) && { label: tt('파일에 담기'), icon: '⬇', hint: tt('외부 이미지를 이 파일 안으로'), action: () => embedRemoteImages([one.src]) },
    ...imageMenuItems(one), ...codeMenuItems(one),
    ...mediaMenuItems(one),
    one && one.type === 'button' && { label: tt('버튼 설정'), icon: '⚙', hint: tt('이름 · 아이콘 · 동작'), action: () => openButtonConfig(one.id) },
    ...syncMenuItems(one, heads),
    ...(one ? blockMenuExtras(one) : []),
    { section: tt('전환') }, ...turn,
    pageTurnItem(selHeads),
  ].filter(Boolean), { keyboard: true })
}

// ---- 블록 링크 · 다른 페이지로 옮기기 · 페이지로 전환 ---------------------------------
// 블록 링크는 페이지 링크를 늘린 것: #p/페이지 id/b/블록 id. 열면 그 블록으로 스크롤하고 잠깐 강조한다.
// 글 안의 블록 링크(멘션)는 <a href="#p/P/b/B" data-page="P" data-block="B">블록 글</a>.
let pendingJump = null // { page, block }: 해시에서 읽은, 아직 가지 않은 블록
function blockLinkFromHash(raw) {
  const m = /^(.+)\/b\/(.+)$/.exec(raw)
  if (!m || !pageById(m[1])) return null
  pendingJump = { page: m[1], block: m[2] }
  return m[1]
}
function flushBlockJump(pageId) {
  const j = pendingJump
  pendingJump = null
  if (!j || j.page !== S.pageId) return
  // 블록 부분은 주소에서 뗀다: 같은 링크를 다시 눌러도 hashchange가 난다. 행을 창으로 열어 둔 동안에는 주소가 뒤 페이지에 머문다(syncPeek)
  if (pageId && !PEEK) setHash(pageId, true)
  jumpToBlock(j.block)
}
/** 지금 페이지의 블록으로 스크롤하고 잠깐 강조한다. 닫힌 토글 안에 있으면 펼친다(화면 상태만). */
function jumpToBlock(id) {
  const p = curPage(), i = p ? blockIndex(id, p) : -1
  if (p && p.db) return false
  if (i < 0) { toast(tt('링크한 블록을 찾을 수 없습니다')); return false }
  let ind = indentOf(p.blocks[i]), opened = false
  for (let j = i - 1; j >= 0 && ind > 0; j--) {
    const a = p.blocks[j]
    if (indentOf(a) >= ind) continue
    ind = indentOf(a)
    if (isToggle(a) && !a.open) { a.open = true; opened = true }
  }
  if (opened) renderBlocks()
  const row = rowEl(id)
  if (!row) return false
  row.scrollIntoView({ block: 'center' })
  row.classList.remove('blk-flash')
  void row.offsetWidth
  row.classList.add('blk-flash')
  setTimeout(() => row.classList.remove('blk-flash'), 1700)
  return true
}
const blockLinkUrl = (pageId, blockId) => location.href.split('#')[0] + '#p/' + encodeURIComponent(pageId) + '/b/' + encodeURIComponent(blockId)
function copyBlockLink() {
  const id = selHeads()[0]
  if (id) copyText(blockLinkUrl(S.pageId, id), tt('블록 링크를 복사했습니다'))
}
/** 정화: 블록 링크 멘션의 속성이 href와 맞을 때만 남긴다. */
function blockLinkAttrs(a, href) {
  const m = /^#p\/(.+)\/b\/(.+)$/.exec(href)
  return m && a.getAttribute('data-page') === m[1] && a.getAttribute('data-block') === m[2] ? { page: m[1], block: m[2] } : null
}
function blockLabel(b) {
  if (b.type === REF_TYPE) { const t = refTarget(b); return t.head ? blockLabel(t.head) : t.page ? t.page.title || tt('제목 없음') : tt('블록') } // 끼워 넣기: 비추는 것
  const q = b.type === 'page' || b.type === 'database' ? pageById(b.page || b.db) : null
  const t = (q ? q.title || '' : blockPlain(b)).replace(/\s+/g, ' ').trim()
  return t.length > 60 ? t.slice(0, 60) + '…' : t || tt('블록')
}
function decorateBlockMention(a, edit) {
  const p = pageById(a.dataset.page), b = p ? blockById(a.dataset.block, p) : null
  if (b && a.textContent !== blockLabel(b)) a.textContent = blockLabel(b)
  a.classList.add('mention', 'blockref')
  a.classList.toggle('missing', !b)
  a.dataset.icon = b ? '↗' : '⚠️'
  a.title = b ? tt('“{title}” 페이지의 블록으로 이동', { title: p.title || tt('제목 없음') }) : tt('삭제된 블록')
  if (edit) a.contentEditable = 'false'
}
/** 이 문서의 블록 링크를 글 안에 붙여 넣으면 블록 링크 멘션이 된다. 처리했으면 true. */
function pasteBlockLink(dt, el, b) {
  if (!isRich(b.type)) return false
  const m = /^(\S*?)#p\/(\S+)\/b\/(\S+)$/.exec(dt.getData('text/plain').trim())
  if (!m || (m[1] && m[1] !== location.href.split('#')[0])) return false
  let pid, bid
  try { pid = decodeURIComponent(m[2]); bid = decodeURIComponent(m[3]) } catch { return false }
  const p = pageById(pid), target = p ? blockById(bid, p) : null
  if (!target) return false
  const sel = getSelection()
  if (!sel.rangeCount) return false
  domEdit(el, () => {
    const r = sel.getRangeAt(0)
    r.deleteContents()
    const a = refMentionNode(pid, bid, target)
    const sp = document.createTextNode(' ') // 멘션 뒤에 캐럿이 설 자리
    r.insertNode(sp)
    r.insertNode(a)
    decorateMentions(el)
    const c = document.createRange()
    c.setStart(sp, 1)
    c.collapse(true)
    sel.removeAllRanges()
    sel.addRange(c)
  })
  return true
}
/** 블록이 다른 페이지로 간 뒤: 딸린 하위 페이지·인라인 데이터베이스와 댓글을 함께 옮긴다(commit 안에서 부른다). */
function afterBlocksMoved(from, to, moved) {
  if (!from || !to || from === to) return
  for (const b of moved) {
    const c = pageById(b.type === 'page' ? b.page : b.type === 'database' && !Array.isArray(b.views) ? b.db : '') // 링크된 보기는 원본 DB를 데려가지 않는다
    if (c && c.parent === from.id && c.id !== to.id && !pageDescendants(c.id).includes(to)) c.parent = to.id
  }
  cmMoveThreads(from, to, moved)
}
/** 블록 메뉴 "옮기기": 페이지를 찾아 고르면 고른 블록(하위 블록 포함)을 그 페이지 끝으로 옮긴다. */
function openMoveTo(rect) {
  const ids = selHeads()
  if (!ids.length || pageLocked()) return
  const input = h('input', { type: 'text', class: 'pq', placeholder: tt('옮길 페이지 검색'), spellcheck: 'false' })
  const listEl = h('div', { class: 'olist' })
  let found = [], active = 0
  const pick = (p) => {
    closePop()
    if (!p || !pageById(p.id)) return
    const blocks = curPage().blocks
    const ranges = ids.map((id) => blockIndex(id)).filter((i) => i >= 0).sort((a, b) => a - b).map((i) => [i, subtreeEnd(blocks, i)])
    if (ranges.length) moveBlocksToPage(ranges, p.id)
  }
  const paint = () => Array.from(listEl.children).forEach((el, i) => el.classList.toggle('active', i === active))
  const fill = () => {
    const q = input.value.trim().toLowerCase()
    found = S.doc.pages.filter((p) => p.id !== S.pageId && !p.db && !p.tpl && !pageLocked(p) && (!q || (p.title || tt('제목 없음')).toLowerCase().includes(q)))
      .sort((a, b) => str(b.updated || b.created).localeCompare(str(a.updated || a.created))).slice(0, 30)
    active = 0
    listEl.replaceChildren(...found.map((p, i) => h('div', { class: 'oi', onmousedown: (e) => e.preventDefault(), onclick: () => pick(p), onmousemove: () => { if (active !== i) { active = i; paint() } } },
      h('span', null, pageIcon(p)),
      h('span', { style: 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, p.title || tt('제목 없음'),
        pathHint(p) ? h('small', { style: 'color:var(--faint);margin-left:6px' }, pathHint(p)) : null))))
    if (!found.length) listEl.append(h('div', { class: 'pad', style: 'color:var(--faint)' }, tt('옮길 수 있는 페이지가 없습니다')))
    paint()
  }
  input.addEventListener('input', fill)
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!found.length) return
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length
      paint()
      listEl.children[active].scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') { e.preventDefault(); pick(found[active]) }
  })
  fill()
  const body = h('div', null, h('div', { class: 'sec' }, tt('블록 {n}개를 옮길 페이지', { n: ids.length })), input, listEl)
  openPop({ getBoundingClientRect: () => rect }, () => body, { focus: '.pq' })
}
/** 블록을 하위 페이지로: 블록의 글이 제목, 하위 블록이 그 페이지의 본문이 되고 원래 자리에는 하위 페이지 블록이 남는다. */
function blocksToPage(ids) {
  const page = curPage()
  if (!page || page.db || pageLocked(page)) return
  const blocks = page.blocks
  const heads = ids.map((id) => blockById(id)).filter((b) => b && (isRich(b.type) || b.type === 'code'))
  if (!heads.length) { toast(tt('글이 있는 블록만 페이지로 바꿀 수 있습니다')); return }
  BS.ids = []
  commit(() => {
    for (const b of heads) {
      const i = blocks.indexOf(b), ind = indentOf(b)
      const kids = blocks.splice(i + 1, subtreeEnd(blocks, i) - i - 1)
      for (const k of kids) setIndent(k, indentOf(k) - ind - 1)
      const np = newPage(blockTitleText(b), page.id)
      if (kids.length) np.blocks = kids
      addLinkedPage(np)
      convertBlock(b, 'page')
      b.page = np.id
      afterBlocksMoved(page, np, kids)
    }
  })
  selectBlocks(heads.map((b) => b.id).filter((id) => rowEl(id)), { scroll: false }) // 캐럿이 있던 블록이 사라지므로 바뀐 블록을 고른다
  toast(heads.length > 1 ? tt('블록 {n}개를 페이지로 바꿨습니다', { n: heads.length }) : tt('블록을 페이지로 바꿨습니다'))
}
/** 블록이 페이지(또는 DB 행)가 될 때의 제목: 글 블록은 그 글, 코드는 첫 줄 */
const blockTitleText = (b) => (b.type === 'code' ? (b.text || '').split('\n')[0] : htmlToText(b.html || '')).replace(/\s+/g, ' ').trim()
const pageTurnItem = (getIds) => ({ label: tt('페이지', null, 'turn'), icon: '📄', action: () => blocksToPage(getIds()) })

