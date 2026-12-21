// ---- 페이지 ----------------------------------------------------------------
function renderPage() {
  const mo = moPageBefore(ui.page) // 움직임: 블록 · 행 · 머리 요소의 이전 자리
  const head = headBefore()
  headHover = head.hover
  try { renderPageBody() } finally { headHover = false }
  // 페이지 바로 아래 상자(블록 묶음 · 속성 · 전체 페이지 DB 등)도 한 덩어리로 미끄러지게 열쇠를 단다.
  // 머리(.page-head)와 댓글(.cm-page)은 안의 요소가 따로 움직이므로 상자 자체에는 달지 않는다.
  for (const el of ui.page.children) if (!el.dataset.mo && !el.matches('.page-head, .cm-page')) el.dataset.mo = 'x:' + (el.classList[0] || el.tagName)
  if (head.hover) headHoverKeep()
  moPageAfter(ui.page, mo) // 같은 페이지면 남은 것은 미끄러지고 새것은 떠오른다
  headIconAfter(head)
}
// 머리 연출: 같은 페이지에서 아이콘이 새로 생기거나 바뀌면 튀어 오르고, 지우면 사본이 오그라들며 사라진다.
const HEAD_SEEN = new WeakMap() // 페이지 상자 → 지난번에 그린 { doc, id, icon } (문서를 새로 불러오면 연출하지 않는다)
let headHover = false // renderPage가 그리는 동안: 이전 머리 위에 마우스가 있었다(새 머리를 .hover로 만든다)
function headBefore() {
  const old = ui.page.querySelector(':scope > .page-head'), el = old && old.querySelector(':scope > .page-icon')
  return { seen: HEAD_SEEN.get(ui.page), el, rect: el && moOn() ? el.getBoundingClientRect() : null,
    hover: !!old && (old.matches(':hover') || old.classList.contains('hover')) }
}
/** 마우스가 머리 위에 있는 채로 다시 그리면, 새 머리는 브라우저가 :hover를 다시 잴 때까지 올라가 있지 않은 것으로 그려져
 *  단추 줄이 꺼졌다 다시 켜진다. 그래서 새 머리는 처음부터 .hover로 만들고(그리는 중에 스타일을 재도 켜진 채로),
 *  마우스가 움직이면(그때는 :hover가 맞다) 걷는다. */
function headHoverKeep() {
  const head = ui.page.querySelector(':scope > .page-head.hover')
  if (!head) return
  const off = () => { clearTimeout(timer); document.removeEventListener('pointermove', off, true); head.classList.remove('hover') }
  const timer = setTimeout(off, 700)
  document.addEventListener('pointermove', off, true)
}
function headIconAfter(before) {
  const p = curPage()
  if (!p) return
  HEAD_SEEN.set(ui.page, { doc: S.doc, id: p.id, icon: p.icon || '' })
  const was = before.seen
  if (!was || was.doc !== S.doc || was.id !== p.id || was.icon === (p.icon || '') || !moOn()) return
  const el = ui.page.querySelector(':scope > .page-head > .page-icon')
  if (el) moAnim(el, [{ scale: was.icon ? 0.7 : 0.4 }, { scale: 1 }], { duration: MO_TICK.ms, easing: MO_TICK.easing })
  else if (before.el && before.rect && before.rect.width) moGhost(before.el, before.rect)
}
function renderPageBody() {
  const p = curPage(), edit = S.mode === 'edit' && !pageLocked(p)
  mediaStash(ui.page)
  ui.page.textContent = ''
  ui.page.classList.toggle('db-page', !!p.db)
  const owner = isRowPage(p) ? dbPageOf(p.parent) : null
  ui.page.classList.toggle('with-panel', !!owner && rowPanelOn(owner)) // 행 페이지: 레이아웃의 오른쪽 세부 정보 패널
  if (owner && rowPanelOn(owner)) rowPanelFit(ui.page)
  if (pageHeadExtras(p)) return
  if (CM.compose && CM.compose !== p.id) CM.compose = null
  // 머리: 아이콘 · 단추 줄 · 제목 · 수정 시각 · 백링크. 단추 줄은 이 안에 마우스가 있을 때만 보인다.
  const head = h('div', { class: 'page-head' + (headHover ? ' hover' : '') })
  const pickIcon = (anchor) => openEmojiPicker(anchor, (em) => commit(() => { p.icon = em }), { onRemove: p.icon ? () => commit(() => { p.icon = '' }) : null })
  if (p.icon) head.append(h('div', { class: 'page-icon', dataset: { mo: 'icon' }, title: edit ? tt('아이콘 바꾸기') : null, onclick: edit ? (e) => pickIcon(e.currentTarget) : null }, iconNode(p.icon)))
  const tools = pageTools(p, edit, pickIcon)
  if (tools) head.append(tools)
  ui.page.append(head)
  applyPageLook(p, edit)
  // 제목: 서식 · 멘션 · 링크를 담는다(page-title.js). 데이터베이스 페이지의 제목은 글자만
  const title = h('h1', { class: 'page-title txt', dataset: { mo: 'title' }, 'data-edit': 'title', 'data-ph': tt('제목 없음'), spellcheck: 'false' })
  fillTitle(title, p, edit)
  autoDirEl(title) // 아랍어 · 히브리어 제목은 오른쪽에서 왼쪽(text-dir.js)
  if (edit) title.contentEditable = p.db ? 'plaintext-only' : 'true'
  head.append(title)
  const tags = renderPageTags(p, edit) // 제목 아래 태그 줄(page-tags.js)
  if (tags) head.append(tags)
  if (owner) rowPageHead(head, p, owner, edit) // 세부 정보 보기/숨기기 · 제목 아래 고정 속성
  if (p.updated && !p.db) { const ed = pageEditor(p); head.append(h('div', { class: 'page-meta', dataset: { mo: 'meta' } }, tt('마지막 수정 {time}', { time: new Date(p.updated).toLocaleString(UI_DATE_LOCALE) }), ed ? [' · ', personChip(ed, 'sm')] : null)) }
  const backlinks = renderBacklinks(p)
  if (backlinks) head.append(backlinks)
  const discussion = cmRenderPageDiscussion(p, edit)
  if (discussion && !owner) { ui.page.append(discussion); cmAfterAppend(discussion) } // 행 페이지는 레이아웃이 정한 자리(속성 아래)에
  ui.blocks = h('div', { class: 'blocks' })
  if (p.db) { // 전체 페이지 데이터베이스: 블록 대신 보기
    ui.page.append(renderDb(p, { full: true }))
    ui.blocks.hidden = true
    ui.page.append(ui.blocks)
    hideGutter()
    return
  }
  if (owner && p.tpl) ui.page.append(templateBanner(p, owner))
  if (owner) { rowPageBody(p, owner, edit, discussion); return } // 행 페이지: 데이터베이스 레이아웃(db-row-layout.js)
  ui.page.append(ui.blocks)
  renderBlocks()
  renderTplHint(p, edit)
}
/** 제목 위 단추 줄: 아이콘 추가 · 커버 추가 · 태그 추가 · 댓글 추가 · 백링크. 머리에 마우스를 올렸을 때만 보인다(CSS).
 *  편집 모드에서는 비어 있어도 자리를 지킨다(단추가 생기고 없어져도 제목이 움직이지 않게). 아이콘이 있으면 아이콘을 눌러 피커의 '제거'로 지운다. */
function pageTools(p, edit, pickIcon) {
  const btn = (key, icon, label, onclick) => h('button', { type: 'button', dataset: { mo: 'tool:' + key }, onclick }, withIcon(icon, label))
  const kids = [
    edit && !p.icon && btn('icon', 'smile-plus', tt('아이콘 추가'), (e) => pickIcon(e.currentTarget)),
    edit && !p.cover && btn('cover', 'image', tt('커버 추가'), () => commit(() => { p.cover = randomCover() })),
    edit && !pageTags(p).length && btn('tags', 'tag', tt('태그 추가'), () => openTagRow(p)),
    edit && cmPageComposeOn(p) && btn('comment', 'message-square', tt('댓글 추가'), () => cmOpenPageCompose(p.id)),
    edit && isRowPage(p) && !p.tpl && !dbLocked(p.parent) && btn('layout', 'layout-template', tt('레이아웃 사용자 지정'), () => openRowLayout(p.parent)),
    blToolButton(p),
  ].filter(Boolean)
  if (!kids.length && S.mode !== 'edit') return null
  return h('div', { class: 'page-tools' }, kids)
}

function renderBlocks() {
  const p = curPage(), edit = S.mode === 'edit' && !pageLocked(p)
  const mo = moBlocksBefore(ui.blocks) // 움직임: 그리기 전 자리
  mediaStash(ui.blocks)
  ui.blocks.textContent = ''
  if (edit && !p.blocks.length) p.blocks.push(newBlock('p'))
  renderRange(ui.blocks, p.blocks, 0, p.blocks.length, 0, edit)
  decorateGroups()
  paintBlockSel()
  hideGutter()
  moBlocksAfter(ui.blocks, mo) // 움직임: 남은 블록은 미끄러지고 새 블록은 떠오른다
}
/** blocks[i, end)를 box 안에 그린다. base: 이 상자의 맨 왼쪽에 해당하는 들여쓰기(다단의 열 안에서는 0이 아니다).
 *  동기화 블록의 내용은 머리 블록과 같은 깊이로 그린다(노션처럼 둘레의 글과 줄이 맞는다. 모델에서는 머리의 자식이다). */
function renderRange(box, blocks, i, end, base, edit) {
  let hideBelow = -1 // 닫힌 토글의 들여쓰기. 그보다 깊은 블록은 숨긴다.
  let syncAt = -1 // 열려 있는 동기화 머리 블록의 들여쓰기
  const counters = []
  while (i < end) {
    const b = blocks[i], ind = indentOf(b)
    if (syncAt >= 0 && ind <= syncAt) { counters.length = Math.min(counters.length, Math.max(0, syncAt - base)); syncAt = -1 }
    const vis = Math.max(0, ind - base - (syncAt >= 0 ? 1 : 0))
    if (hideBelow >= 0) { if (ind > hideBelow) { i++; continue } hideBelow = -1 }
    counters.length = vis + 1
    counters[vis] = b.type === 'number' ? (counters[vis] || 0) + 1 : 0
    const el = renderBlock(b, counters[vis], edit, vis)
    box.append(el)
    const def = BLOCK_DEFS[b.type]
    if (def && def.container) { // 자식을 스스로 배치하는 블록(다단)
      const stop = Math.min(end, subtreeEnd(blocks, i))
      def.renderKids(b, el, blocks, i + 1, stop, edit)
      i = stop
      continue
    }
    if (b.type === 'callout') { // 콜아웃: 자식은 상자 안, 글 아래에
      const stop = Math.min(end, subtreeEnd(blocks, i))
      calloutKids(b, el, blocks, i + 1, stop, edit)
      i = stop
      continue
    }
    if (isToggle(b) && !b.open) hideBelow = ind
    if (tplHidden(b, edit)) hideBelow = ind
    if (b.type === 'synced') syncAt = ind
    i++
  }
}
/** 콜아웃의 글이 있는가. 노션의 콜아웃에는 제 글이 없고 내용이 모두 안쪽 블록이다. offidia는 콜아웃의 글을 상자 안 첫 줄로 보이고,
 *  글이 비었는데 안쪽 블록이 있으면 그 줄을 그리지 않는다(노션에서 가져온 "첫 줄이 제목인 콜아웃"이 노션처럼 보이게). */
const calloutTitled = (b) => !!htmlToText(b.html || '').replace(/[\s\u200b]/g, '')
/** 콜아웃의 자식 blocks[i, end)를 상자 안(.c-main) 글 아래에 그린다. 자식은 콜아웃 왼쪽 끝을 기준으로 들인다. */
function calloutKids(b, el, blocks, i, end, edit) {
  const main = el.querySelector(':scope > .body > .c-main')
  if (!main || end <= i) return
  const box = h('div', { class: 'c-kids' })
  main.append(box)
  renderRange(box, blocks, i, end, indentOf(b) + 1, edit)
  el.classList.add('has-kids')
  if (!calloutTitled(b)) { const t = main.querySelector(':scope > .txt'); if (t) t.remove(); el.classList.add('c-notitle') }
}
/** 상자 안의 들여쓰기: 다단의 열 안에 있으면 그 열을 기준으로 센다(편집 규칙도 이 값을 쓴다). */
function visIndentOf(b, blocks = curPage().blocks) {
  return boxIndentOf(b, blocks, false)
}
/** 화면에 그리는 들여쓰기: visIndentOf에서 동기화 블록 안이면 한 단계 덜 들인다(renderRange와 같은 규칙). */
function drawIndentOf(b, blocks = curPage().blocks) {
  return boxIndentOf(b, blocks, true)
}
function boxIndentOf(b, blocks, draw) {
  let ind = indentOf(b), shift = 0
  const all = ind
  for (let j = blocks.indexOf(b) - 1; j >= 0 && ind > 0; j--) {
    const x = blocks[j], ix = indentOf(x)
    if (ix >= ind) continue
    if (x.type === 'column' || x.type === 'callout') return all - ix - 1 - shift // 상자(다단의 열 · 콜아웃) 안에서는 상자의 왼쪽 끝부터 센다
    if (draw && x.type === 'synced') shift++
    ind = ix
  }
  return all - shift
}

const roman = (n) => [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v } return s }, '')
const numLabel = (n, ind) => (ind % 3 === 1 ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : ind % 3 === 2 ? roman(n) : n) + '.'
let EXTRA_ASSETS = null // 가져오는 중 미리 보기: 아직 문서에 넣지 않은 자산(열쇠 → 데이터)
const assetData = (key) => S.doc.assets[key] || (EXTRA_ASSETS && EXTRA_ASSETS[key]) || ''
function resolveSrc(src) {
  if (!src) return ''
  if (src.startsWith('asset:')) return assetData(src.slice(6))
  return src
}

function renderBlock(b, num, edit, vis) {
  const ind = vis == null ? drawIndentOf(b) : vis
  const el = h('div', { class: 'blk', dataset: { id: b.id, type: b.type }, style: `--indent:${ind}` })
  if (b.color) {
    const bg = b.color.endsWith('_bg'), name = bg ? b.color.slice(0, -3) : b.color
    if (bg) { el.dataset.bg = name; el.style.setProperty('--bgc', `var(--b-${name})`) }
    else { el.dataset.fg = name; el.style.setProperty('--tc', `var(--t-${name})`) }
  }
  const text =(html, key, ph, tag = 'div') => {
    const t = h(tag, { class: 'txt', 'data-edit': key, 'data-ph': ph || '' })
    t.innerHTML = html || ''
    if (edit) t.contentEditable = 'true'
    if (html && html.includes('data-page')) decorateMentions(t, edit)
    if (html && html.includes('data-tex')) decorateMath(t, edit)
    if (html && html.includes('data-date')) decorateDates(t, edit)
    if (html && html.includes('data-person')) decoratePeople(t, edit)
    return t
  }
  switch (b.type) {
    case 'bullet':
      el.append(h('div', { class: 'marker' }, ['•', '◦', '▪'][ind % 3]), text(b.html, b.id, PH.bullet)); break
    case 'number':
      el.append(h('div', { class: 'marker' }, numLabel(num || 1, ind)), text(b.html, b.id, PH.number)); break
    case 'todo': {
      const cb = h('input', { type: 'checkbox', disabled: !edit, 'aria-label': tt('완료') })
      cb.checked = !!b.checked
      cb.addEventListener('change', () => commit(() => { if (cb.checked) b.checked = true; else delete b.checked }))
      el.append(h('div', { class: 'marker' }, cb), text(b.html, b.id, PH.todo))
      if (b.checked) el.classList.add('done')
      break
    }
    case 'toggle':
      el.append(h('div', { class: 'marker', title: tt('펼치기/접기'), onclick: () => toggleOpen(b.id) }, svgIcon('play', 'tri')), text(b.html, b.id, PH.toggle))
      if (b.open) el.classList.add('open')
      break
    case 'callout': // 자식(더 깊이 들여쓴 블록)은 renderRange가 .c-main 안 글 아래에 그린다(calloutKids)
      el.append(h('div', { class: 'body' },
        h('div', { class: 'c-icon', onclick: edit ? (e) => openEmojiPicker(e.currentTarget, (em) => commit(() => { b.icon = em })) : null }, iconNode(b.icon || '💡')),
        h('div', { class: 'c-main' }, text(b.html, b.id, PH.callout))))
      break
    case 'code': {
      const t = h('div', { class: 'txt', 'data-edit': b.id, spellcheck: 'false' })
      t.innerHTML = hlHtml(b.text || '', b.lang)
      if (edit) t.contentEditable = 'plaintext-only'
      el.append(h('div', { class: 'body' },
        h('button', { class: 'lang', tabindex: '-1', onclick: edit ? (e) => openLangMenu(b.id, e.currentTarget) : null }, b.lang || 'plain text'), t))
      codeExtras(el, b, edit, text)
      if (isMermaid(b)) mermaidAttach(el, b, edit)
      break
    }
    case 'button': buttonRender(el, b, edit); break
    case 'synced': syncRender(el, b, edit); break
    case 'divider':
      el.append(h('div', { class: 'body' }, h('hr'))); break
    case 'image': {
      const src = resolveSrc(b.src)
      if (!src) {
        if (edit) el.append(h('div', { class: 'body add-hint', style: 'background:var(--callout);border-radius:6px;padding:14px;cursor:pointer',
          onclick: () => pickImages((files) => files[0] && setImage(b.id, files[0])) }, ico(tt('🖼 이미지 추가 — 클릭해서 파일을 고르세요'))))
        break
      }
      const img = h('img', { src, alt: htmlToText(b.caption), loading: 'lazy', referrerpolicy: 'no-referrer' })
      const fig = h('figure', null, img)
      if (isRemote(b.src)) {
        // 다른 사이트의 이미지: 이 파일에 담기지 않았다. 원본이 사라지거나 만료되면 보이지 않는다.
        img.addEventListener('error', () => img.replaceWith(h('div', { class: 'img-missing' }, tt('🖼 이미지를 불러올 수 없습니다'), h('small', null, b.src))))
        if (edit) fig.append(h('div', { class: 'img-remote' }, h('span', null, isSignedUrl(b.src) ? tt('⏳ 임시 주소 이미지 — 곧 만료되어 안 보이게 됩니다. 원본 이미지를 복사해 붙여넣거나 파일로 고르세요') : tt('🔗 외부 링크 이미지 — 이 파일에 담기지 않았습니다')),
          h('button', { onclick: () => embedRemoteImages([b.src]) }, tt('파일에 담기')),
          h('button', { onclick: () => pickImages((f) => f[0] && setImage(b.id, f[0])) }, tt('파일에서 고르기'))))
      }
      if (edit || b.caption) fig.append(text(b.caption, b.id + ':caption', tt('캡션'), 'figcaption'))
      imageExtras(el, fig, img, b, edit)
      el.append(fig)
      break
    }
    case 'bookmark': case 'video': case 'audio': case 'file': case 'pdf': case 'embed': renderMedia(el, b, edit, text); break
    case 'database': {
      const d = blockDb(b)
      el.append(h('div', { class: 'body' }, d ? renderDb(d, { inline: true, lk: linkedKey(b) }) : h('div', { class: 'db-missing' }, Array.isArray(b.views) ? tt('⚠️ 원본 데이터베이스가 삭제되어 링크된 보기를 보여 줄 수 없습니다. 이 블록을 지우거나, 실행 취소로 원본을 되살리세요.') : tt('⚠️ 삭제된 데이터베이스'))))
      break
    }
    case 'page': {
      const target = pageById(b.page)
      el.append(h('div', { class: 'body' }, h('a', { class: 'plink', href: '#p/' + b.page },
        h('span', null, target ? pageIcon(target) : '⚠️'),
        h('span', null, target ? target.title || tt('제목 없음') : isTrashed(b.page) ? tt('삭제된 페이지 — {title} (휴지통)', { title: titleOf(trashedPage(b.page)) }) : tt('삭제된 페이지')))))
      break
    }
    default: {
      const def = BLOCK_DEFS[b.type]
      if (def && def.render) { def.render(b, el, { edit, text }); break }
      if (isToggle(b)) { // 토글 제목
        el.dataset.toggle = ''
        el.append(h('div', { class: 'marker', title: tt('펼치기/접기'), onclick: () => toggleOpen(b.id) }, svgIcon('play', 'tri')))
        if (b.open) el.classList.add('open')
      }
      el.append(text(b.html, b.id, PH[b.type] || ''))
    }
  }
  applyBlockDir(el, b) // 글 방향(text-dir.js): 아랍어 · 히브리어 블록은 오른쪽에서 왼쪽
  cmDecorateRow(el, b)
  refDecorateRow(el, b) // 이 블록을 가리키는 곳의 수(block-refs.js)
  return el
}

function toggleOpen(id) {
  const b = blockById(id)
  if (!b) return
  if (pageLocked()) { if (b.open) delete b.open; else b.open = true; renderBlocks(); return } // 잠긴 페이지: 화면 상태만
  if (S.mode === 'edit') commit(() => { if (b.open) delete b.open; else b.open = true }, { focus: [id, 'end'] })
  else { if (b.open) delete b.open; else b.open = true; renderBlocks() } // 보기 모드: 화면 상태만
}

