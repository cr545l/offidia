// ---- 서식 도구 ---------------------------------------------------------------
let fmtEl = null, fmtLink = null, suppressInput = false
function hideFmt() {
  if (fmtEl) { fmtEl.remove(); fmtEl = null }
  document.body.classList.remove('fmt-mobile-dock')
  fmtLink = null
}
/** 터치 기기에서는 안드로이드 시스템 선택 메뉴(복사·붙여넣기)가 선택 영역 바로 위·아래에 떠서
 *  DOM 서식 도구(z-index로 가릴 수 없음)를 덮는다. 보이는 화면 아래에 붙여 피한다. */
const fmtMobileDock = () => touchFirst()
function fmtBarPlace() {
  if (!fmtEl || !fmtEl.classList.contains('fmt-dock')) return
  const v = viewBox(), main = ui.main.getBoundingClientRect()
  const bot = document.body.classList.contains('botbar-on') ? 28 : 0
  const left = Math.max(v.left, main.left), right = Math.min(v.right, main.right)
  fmtEl.style.left = Math.round(left) + 'px'
  fmtEl.style.width = Math.round(Math.max(80, right - left)) + 'px'
  fmtEl.style.top = Math.round(Math.max(v.top, v.bottom - fmtEl.offsetHeight - bot)) + 'px'
  fmtEl.style.bottom = ''
}
/** 사이드바 열기·너비 조절·오른쪽 사이드바·배너에 따라 붙인 도구의 자리를 계속 맞춘다 */
let fmtDockObs = null
function fmtDockObserve() {
  if (fmtDockObs || typeof ResizeObserver !== 'function') return
  fmtDockObs = new ResizeObserver(() => fmtBarPlace())
  fmtDockObs.observe(ui.main)
  const mo = new MutationObserver(() => fmtBarPlace())
  mo.observe(ui.banner, { attributes: true, attributeFilter: ['hidden'] })
  mo.observe(ui.remindBanner, { attributes: true, attributeFilter: ['hidden'] })
}
/** 입력 이벤트 없이(또는 이벤트를 무시하고) DOM을 바꾸는 서식 조작: 실행 취소 한 번. */
function domEdit(el, fn) {
  endRun()
  checkpoint()
  suppressInput = true
  try { fn() } finally { suppressInput = false }
  syncEditable(el)
  touched()
}
function selectionEditable() {
  const sel = getSelection()
  if (!sel.rangeCount) return null
  const el = editableOf(sel.getRangeAt(0).commonAncestorContainer)
  return el && ui.page.contains(el) ? el : null
}
function insideTag(tag) {
  const sel = getSelection()
  if (!sel.rangeCount) return null
  const n = sel.getRangeAt(0).commonAncestorContainer
  const e = (n.nodeType === 1 ? n : n.parentElement)
  const hit = e && e.closest(tag)
  return hit && selectionEditable() && selectionEditable().contains(hit) ? hit : null
}
function toggleInline(tag) {
  const el = selectionEditable()
  if (!el) return
  const sel = getSelection(), r = sel.getRangeAt(0)
  const hit = insideTag(tag)
  domEdit(el, () => {
    if (hit) { hit.replaceWith(...hit.childNodes); return }
    if (r.collapsed) return
    const w = document.createElement(tag)
    w.append(r.extractContents())
    for (const x of w.querySelectorAll(tag)) x.replaceWith(...x.childNodes)
    r.insertNode(w)
    sel.selectAllChildren(w)
  })
  updateFmt()
}
function updateFmt() {
  if (fmtLink) return
  const sel = getSelection()
  if (S.mode !== 'edit' || !sel.rangeCount || sel.isCollapsed) return hideFmt()
  if (pageLocked()) return hideFmt()
  const el = selectionEditable()
  if (!el || el.contentEditable === 'plaintext-only') return hideFmt() // 데이터베이스 페이지의 제목 · 코드처럼 글자만 받는 곳
  const rect = sel.getRangeAt(0).getBoundingClientRect()
  if (!rect.width && !rect.height) return hideFmt()
  const dock = fmtMobileDock()
  if (!fmtEl) {
    fmtEl = h('div', { class: 'fmtbar' + (dock ? ' fmt-dock' : ''),
      onmousedown: (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault() },
      // 터치에서는 pointerdown 기본 동작(포커스·선택 해제)을 막아야 단추를 눌러도 고른 글이 남는다
      onpointerdown: (e) => { if (e.target.tagName !== 'INPUT' && fmtEl.classList.contains('fmt-dock')) e.preventDefault() } })
    document.body.append(fmtEl)
  }
  fmtEl.classList.toggle('fmt-dock', dock)
  document.body.classList.toggle('fmt-mobile-dock', dock)
  // mousedown은 막아 선택을 지키고, 동작은 click에서 한다(메뉴를 여는 버튼이 문서의 mousedown에 바로 닫히지 않게)
  // 글 단추(B · I · U · S)는 글자로, 기호는 아이콘으로, 끝의 ' ▾'는 펼침 화살표 아이콘으로
  const face = (label) => {
    const dd = / ▾$/.test(label), l = dd ? label.slice(0, -2) : label
    const body = iconName(l) && !/^[A-Z]$/.test(l) ? svgIcon(iconName(l)) : ico(l)
    return dd ? [body, svgIcon('chevron-down', 'dd')] : body
  }
  const cmd = (label, title, style, on, run) => h('button', { title, style, class: on ? 'on' : null, onmousedown: (e) => e.preventDefault(), onclick: (e) => run(e.currentTarget) }, face(label))
  const exec = (c) => () => { document.execCommand(c); updateFmt() }
  // 페이지 제목은 글꼴이 이미 굵어서 execCommand('bold')가 굵게를 풀어 버린다: <b>로 감싸고 푼다(page-title.js)
  const inTitle = el.dataset.edit === 'title'
  const b = blockById(el.dataset.edit.split(':')[0])
  const turnable = !!b && !el.dataset.edit.includes(':') && isRich(b.type)
  const kind = turnable && SLASH_ITEMS.find((it) => it.t === b.type)
  fmtEl.replaceChildren(...[
    turnable && cmd((kind ? kind.label : tt('텍스트')) + ' ▾', tt('블록 전환 (Ctrl+Alt+0~8)'), 'font-size:13px;color:var(--muted)', false, (btn) => openTurnMenu(b.id, btn)),
    turnable && h('span', { class: 'sep' }),
    inTitle ? cmd('B', tt('굵게 (Ctrl+B)'), 'font-weight:700', !!insideTag('b'), () => toggleInline('b'))
      : cmd('B', tt('굵게 (Ctrl+B)'), 'font-weight:700', document.queryCommandState('bold'), exec('bold')),
    cmd('I', tt('기울임 (Ctrl+I)'), 'font-style:italic;font-family:Georgia,serif', document.queryCommandState('italic'), exec('italic')),
    cmd('U', tt('밑줄 (Ctrl+U)'), 'text-decoration:underline', document.queryCommandState('underline'), exec('underline')),
    cmd('S', tt('취소선 (Ctrl+Shift+S)'), 'text-decoration:line-through', document.queryCommandState('strikeThrough'), exec('strikeThrough')),
    cmd('</>', tt('코드 (Ctrl+E)'), 'font-family:var(--mono);font-size:12px', !!insideTag('code'), () => toggleInline('code')),
    cmd('🖍', tt('형광펜 (Ctrl+Shift+H)'), null, !!insideTag('mark'), () => toggleInline('mark')),
    cmd(tt('🔗 링크'), tt('링크 (Ctrl+K)'), null, !!insideTag('a'), () => startLink()),
    (turnable || (!!b && el.dataset.edit.includes(':c:'))) && cmd('💬', tt('댓글 (Ctrl+Shift+M)'), null, false, () => cmStartInline()),
    cmd('√x', tt('수식으로 (Ctrl+Shift+E) — 고른 글자를 TeX 수식으로'), 'font-family:Georgia,serif;font-style:italic', false, () => inlineMathCommand()),
    h('span', { class: 'sep' }),
    cmd('A ▾', tt('글자 색 · 배경 색'), 'font-weight:600', !!insideTag('span[data-color]'),
      (btn) => openMenu(btn.getBoundingClientRect(), colorItems(applyInlineColor), { keyboard: true })),
  ].filter(Boolean))
  if (dock) {
    fmtBarPlace()
  } else {
    const w = fmtEl.offsetWidth, ht = fmtEl.offsetHeight
    const v = viewBox()
    let y = rect.top - ht - 8
    if (y < v.top + 8) y = rect.bottom + 8
    fmtEl.style.width = ''
    fmtEl.style.left = Math.max(v.left + 8, Math.min(rect.left + rect.width / 2 - w / 2, v.right - w - 8)) + 'px'
    fmtEl.style.top = y + 'px' // 위아래로는 화면 안에 가두지 않는다: 고른 글이 스크롤로 사라지면 함께 사라진다
  }
}
function startLink() {
  const el = selectionEditable(), sel = getSelection()
  if (!el || !sel.rangeCount || sel.isCollapsed) return
  const range = sel.getRangeAt(0).cloneRange()
  const existing = insideTag('a')
  if (!fmtEl) updateFmt()
  if (!fmtEl) return
  fmtLink = { range, el }
  const input = h('input', { placeholder: tt('링크 주소 또는 페이지 검색 (비우면 링크 제거)'), spellcheck: 'false' })
  input.value = existing ? existing.getAttribute('href') || '' : ''
  // 제목이 맞는 페이지를 아래에 보인다: 고르면 그 페이지로 가는 보통 링크(#p/ID — 글자는 그대로, 멘션이 아니다)
  const list = h('div', { class: 'lnk-sug fmt-sug', role: 'listbox' })
  const sug = linkSuggest(input, list, (p) => apply('#p/' + p.id))
  input.addEventListener('input', () => sug.refresh())
  const back = () => { el.focus({ preventScroll: true }); sel.removeAllRanges(); sel.addRange(range) }
  let done = false
  const apply = (to) => {
    if (done) return
    done = true
    const url = typeof to === 'string' ? to : input.value.trim()
    fmtLink = null
    back()
    domEdit(el, () => {
      if (!url) { if (existing) existing.replaceWith(...existing.childNodes); else document.execCommand('unlink') }
      else { const href = safeHref(url); if (href) document.execCommand('createLink', false, href) }
    })
    hideFmt()
  }
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return
    if (sug.key(e)) return
    if (e.key === 'Enter') { e.preventDefault(); apply() }
    else if (e.key === 'Escape') { e.preventDefault(); fmtLink = null; back(); updateFmt() }
  })
  // 아래에 붙인 도구는 pointerdown 기본 동작을 막으므로 '적용'은 pointerdown에서 실행하고, 키보드 활성화는 click에서 받는다
  const applyBtn = h('button', { type: 'button',
    onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); apply() },
    onclick: (e) => { e.preventDefault(); apply() } }, tt('적용'))
  fmtEl.replaceChildren(input, applyBtn, list)
  if (fmtEl.classList.contains('fmt-dock')) fmtBarPlace()
  else clampFloat(fmtEl)
  input.focus()
}
