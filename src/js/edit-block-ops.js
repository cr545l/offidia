// ===================================================================
// D. 편집: 입력 반영, 키 처리, 마크다운 단축키, 붙여넣기, 블록/페이지 조작
// ===================================================================

// ---- 블록 조작 ---------------------------------------------------------------
/** 타입 바꾸기. 리치 텍스트끼리는 html을 그대로, 코드와는 평문으로 오간다. */
function convertBlock(b, type) {
  const fromCode = b.type === 'code'
  const plain = fromCode ? b.text || '' : null
  const html = fromCode ? escapeHtml(plain).replace(/\n/g, '<br>') : b.html
  const keepToggle = isToggle(b) && isHeading(b.type) && isHeading(type), wasOpen = !!b.open // 토글 제목끼리는 토글을 유지
  for (const k of ['html', 'text', 'lang', 'checked', 'open', 'icon', 'src', 'caption', 'page', 'db', 'views', 'toggle', ...((BLOCK_DEFS[b.type] || {}).fields || [])]) delete b[k]
  for (const k of ['wrap', 'width', 'align']) delete b[k]
  if (MEDIA_TYPES.has(b.type)) for (const k of MEDIA_KEYS) delete b[k]
  for (const k of XTYPE_FIELDS) delete b[k]
  b.type = type
  if (keepToggle) { b.toggle = true; if (wasOpen) b.open = true }
  if (BLOCK_DEFS[type]) { if (BLOCK_DEFS[type].init) BLOCK_DEFS[type].init(b) }
  else if (type === 'code') { b.text = fromCode ? plain : htmlToText(html || ''); b.lang = lastCodeLang() }
  else if (type === 'divider') { /* 내용 없음 */ }
  else if (type === 'image') { b.src = ''; b.caption = '' }
  else if (type === 'page') b.page = ''
  else if (type === 'database') b.db = ''
  else if (MEDIA_TYPES.has(type)) mediaDefaults(b, type)
  else b.html = html || ''
  if (type === 'callout') b.icon = '💡'
  if (type === 'toggle') b.open = true
  if (XTYPE_INIT[type]) { delete b.html; XTYPE_INIT[type](b) }
  return b
}
function insertBlocksAt(index, list) { curPage().blocks.splice(index, 0, ...list) }
function insertAfter(id, nb, { asChild = false } = {}) {
  const blocks = curPage().blocks
  const i = blockIndex(id)
  setIndent(nb, indentOf(blocks[i]) + (asChild ? 1 : 0))
  const isBox = (BLOCK_DEFS[blocks[i].type] || {}).container // 다단 뒤에 넣을 때는 그 안의 열들을 건너뛴다
  blocks.splice(isBox ? subtreeEnd(blocks, i) : i + 1, 0, nb)
  return nb
}
function removeBlock(id) { const i = blockIndex(id); if (i >= 0) curPage().blocks.splice(i, 1) }
/** 블록 id의 부모가 콜아웃이면 그 콜아웃(아니면 null). */
function calloutOf(id) {
  const blocks = curPage().blocks, i = blockIndex(id)
  if (i < 0) return null
  const ind = indentOf(blocks[i])
  for (let j = i - 1; j >= 0; j--) if (indentOf(blocks[j]) < ind) return blocks[j].type === 'callout' ? blocks[j] : null
  return null
}
/** 글도 안쪽 블록도 없는 콜아웃을 지운다(노션: 콜아웃의 마지막 줄을 Backspace로 지우면 콜아웃도 사라진다). */
function dropEmptyCallout(c) {
  const blocks = curPage().blocks, i = blocks.indexOf(c)
  if (i >= 0 && subtreeEnd(blocks, i) === i + 1 && !calloutTitled(c)) blocks.splice(i, 1)
}
/** Backspace·Delete로 블록을 지운다. 콜아웃의 글이면 글만 비운다. 그래서 빈 콜아웃이 남으면 그것도 지운다. */
function eraseLine(b) {
  const box = b.type === 'callout' ? b : calloutOf(b.id)
  if (b.type === 'callout') b.html = ''
  else removeBlock(b.id)
  if (box) dropEmptyCallout(box)
}
function canShift(id, d) {
  const blocks = curPage().blocks, i = blockIndex(id)
  if (i < 0) return false
  const cur = indentOf(blocks[i])
  if (d > 0) {
    if (!(i > 0 && cur + 1 <= indentOf(blocks[i - 1]) + 1 && cur < 8)) return false
    let j = i - 1
    while (j >= 0 && indentOf(blocks[j]) > cur) j--
    return !(j >= 0 && indentOf(blocks[j]) === cur && (BLOCK_DEFS[blocks[j].type] || {}).container) // 다단 바로 아래로는 들여쓰지 않는다
  }
  return visIndentOf(blocks[i], blocks) > 0 // 열 안에서는 열의 왼쪽 끝까지만
}
function shiftIndent(id, d) {
  if (!canShift(id, d)) return false
  const blocks = curPage().blocks, i = blockIndex(id)
  const end = subtreeEnd(blocks, i)
  for (let j = i; j < end; j++) setIndent(blocks[j], indentOf(blocks[j]) + d)
  return true
}
function duplicateBlock(id) {
  const blocks = curPage().blocks, i = blockIndex(id), end = subtreeEnd(blocks, i)
  const copy = blocks.slice(i, end).map((b) => ({ ...JSON.parse(JSON.stringify(b)), id: uid('b') }))
  cmStripBlocks(copy)
  commit(() => blocks.splice(end, 0, ...copy), { focus: [copy[0].id, 'end'] })
}
function deleteBlock(id) {
  const blocks = curPage().blocks, i = blockIndex(id)
  if (i < 0) return
  const prev = visibleNeighbor(id, -1)
  commit(() => {
    blocks.splice(i, 1)
    if (!blocks.length) blocks.push(newBlock('p'))
  }, { focus: prev ? [prev, 'end'] : null })
}
/** blocks[i, end) 덩어리를 이웃 블록(과 그 자식) 너머로 한 칸 옮긴다. 옮겼으면 true. */
function moveChunk(i, end, dir) {
  const blocks = curPage().blocks, chunk = blocks.slice(i, end), ind = indentOf(blocks[i])
  if (dir < 0) {
    let j = i - 1
    while (j >= 0 && indentOf(blocks[j]) > ind) j--
    if (j < 0 || (indentOf(blocks[j]) < ind && visIndentOf(blocks[i], blocks) === 0)) return false // 열의 첫 블록은 열 밖으로 나가지 않는다
    commit(() => { blocks.splice(i, chunk.length); blocks.splice(j, 0, ...chunk) })
  } else {
    if (end >= blocks.length || (indentOf(blocks[end]) < ind && visIndentOf(blocks[i], blocks) === 0)) return false
    const nEnd = subtreeEnd(blocks, end)
    commit(() => { blocks.splice(i, chunk.length); blocks.splice(nEnd - chunk.length, 0, ...chunk) })
  }
  return true
}
function moveBlockBy(id, dir) {
  const blocks = curPage().blocks, i = blockIndex(id), el = editableEl(id)
  const off = el ? caretOffset(el) : 'end'
  if (moveChunk(i, subtreeEnd(blocks, i), dir)) focusEditable(id, off)
}
/** 화면에 보이는 이웃 블록의 id (숨은 토글 자식은 건너뜀). */
function visibleNeighbor(id, dir) {
  // 다단 껍데기와 글 줄이 없는 콜아웃(안쪽 블록만 보인다)은 건너뛴다(피드 안의 줄은 data-id가 없다)
  const rows = $$('.blk[data-id]', ui.blocks).filter((r) => r.dataset.id === id || !((BLOCK_DEFS[r.dataset.type] || {}).container || r.classList.contains('c-notitle')))
  const i = rows.findIndex((r) => r.dataset.id === id)
  const r = rows[i + dir]
  return r ? r.dataset.id : null
}

