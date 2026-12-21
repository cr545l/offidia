// ---- 키 처리 -----------------------------------------------------------------
// Ctrl+Alt+숫자: 노션과 같은 블록 전환 단축키
const TURN_KEYS = { 0: 'p', 1: 'h1', 2: 'h2', 3: 'h3', 4: 'todo', 5: 'bullet', 6: 'number', 7: 'toggle', 8: 'code' }
const KEYS_MAC = /Mac|iPhone|iPad/i.test(navigator.platform)
/** Ctrl+Alt가 글자를 치는 키인가: Windows·Linux는 AltGr를 Ctrl+Alt로 알린다(폴란드어 ń ł ś, 독일어 { [ ] } @ €, 프랑스어 # ~ …).
 *  그 키는 단축키로 쓰지 않고 글자를 치게 둔다. Mac의 ⌘⌥ · ⌃⌥는 글자를 치지 않는다. */
function altGrText(e) {
  if (KEYS_MAC || !e.ctrlKey || !e.altKey || e.metaKey) return false
  const k = e.key || ''
  if ([...k].length !== 1 || /^[a-z0-9]$/i.test(k)) return false // 글자가 아니거나(Dead · Process …) 키에 적힌 글자 그대로
  if (e.getModifierState && e.getModifierState('AltGraph')) return true
  // AltGraph를 알리지 않는 브라우저: 라틴 글자 · 기호면 AltGr로 친 글자다.
  // 키릴 · 한글 · 가나 같은 다른 문자는 Ctrl+Alt가 글자를 못 만들어 그 키의 원래 글자가 돌아온 것이다(단축키로 쓴다).
  return !(/\p{L}/u.test(k) && !/\p{Script=Latin}/u.test(k))
}
/** 선택의 끝점(focus)이 편집 영역 안 몇 번째 글자에 있는가. 영역 밖이면 -1. */
function focusOffset(el) {
  const s = getSelection()
  if (!s.rangeCount || !el.contains(s.focusNode)) return -1
  const r = document.createRange()
  r.selectNodeContents(el)
  r.setEnd(s.focusNode, s.focusOffset)
  return r.toString().length
}
function onKeydown(e) {
  if (S.mode !== 'edit' || e.isComposing || e.keyCode === 229) return
  if (pageLocked()) return
  const el = editableOf(e.target)
  if (!el) return
  if (!e.ctrlKey && !e.metaKey) hideGutter() // 입력하는 동안 손잡이는 숨긴다(마우스를 움직이면 다시 나타남)
  if (menuKeydown(e)) return
  const key = el.dataset.edit
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey
  if (key === 'title') return titleKeydown(e, el)
  const [id, part] = key.split(':')
  const b = blockById(id)
  if (!b) return
  if (part === 'caption') {
    if (e.key === 'Backspace' && undoAutoText(el)) { e.preventDefault(); return }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const nb = newBlock('p'); commit(() => insertAfter(b.id, nb), { focus: [nb.id, 0] }) }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') arrowNav(e, el)
    else if (e.key === 'Escape') { e.preventDefault(); selectBlocks([b.id]) }
    return
  }
  if (part && (BLOCK_DEFS[b.type] || {}).keydown) return BLOCK_DEFS[b.type].keydown(e, el, b, key)
  if ((e.ctrlKey || e.metaKey) && e.altKey && /^Digit\d$/.test(e.code) && !altGrText(e)) {
    const t = TURN_KEYS[e.code.slice(5)]
    if (t && b.type === 'callout') { e.preventDefault(); if (t !== 'p') calloutLineInto(b, el, t) } // 콜아웃의 글: 그 줄만 바뀐다(노션)
    else if (t) { e.preventDefault(); turnInto([b.id], t, { focusText: true }) }
    return
  }
  // Shift+↑/↓ 를 블록의 처음/끝에서 누르면 블록 선택으로 넘어간다
  if (e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !slash && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const up = e.key === 'ArrowUp'
    if (focusOffset(el) === (up ? 0 : el.textContent.length)) {
      e.preventDefault()
      selectRange(b.id, visibleNeighbor(b.id, up ? -1 : 1) || b.id)
      return
    }
  }
  if (mod) {
    const k = e.key.toLowerCase()
    if (k === 'a') {
      // 첫 번째 Ctrl+A는 이 블록의 글을, 이미 다 골랐거나 빈 블록이면 페이지의 모든 블록을 고른다
      const len = el.textContent.length
      if (!len || (!getSelection().isCollapsed && caretOffset(el, 'start') === 0 && caretOffset(el, 'end') === len)) { e.preventDefault(); selectAllBlocks() }
      return
    }
    if (e.key === 'Enter' && (b.type === 'todo' || isToggle(b))) {
      e.preventDefault()
      if (isToggle(b)) toggleOpen(b.id)
      else commit(() => { if (b.checked) delete b.checked; else b.checked = true }, { focus: [b.id, caretOffset(el)] })
      return
    }
    if (b.type !== 'code') {
      if (e.shiftKey && k === 'e') { e.preventDefault(); inlineMathCommand(); return }
      if (k === 'e') { e.preventDefault(); toggleInline('code'); return }
      if (k === 'k' && !getSelection().isCollapsed) { e.preventDefault(); e.stopPropagation(); startLink(); return }
      if (e.shiftKey && (k === 's' || k === 'x')) { e.preventDefault(); document.execCommand('strikeThrough'); return }
      if (e.shiftKey && k === 'h') { e.preventDefault(); toggleInline('mark'); return }
    } else if (['b', 'i', 'u'].includes(k)) { e.preventDefault(); return }
    if (k === 'd') { e.preventDefault(); duplicateBlock(b.id); return }
    if (e.shiftKey && k === 'm') { e.preventDefault(); cmShortcut(b.id, el); return }
    if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveBlockBy(b.id, e.key === 'ArrowUp' ? -1 : 1); return }
  }
  if (e.key === 'Backspace' && undoAutoText(el)) { e.preventDefault(); return }
  switch (e.key) {
    case 'Enter': return onEnter(e, el, b)
    case 'Backspace': return onBackspace(e, el, b)
    case 'Delete': return onDelete(e, el, b)
    case 'Tab': return onTab(e, el, b)
    case 'ArrowUp': case 'ArrowDown': return arrowNav(e, el)
    case 'ArrowLeft': case 'ArrowRight': return arrowLR(e, el)
    case 'Escape': e.preventDefault(); selectBlocks([b.id]); return // 노션처럼: Esc는 지금 블록을 선택한다
  }
}
function titleKeydown(e, el) {
  if (e.key === 'Escape') { el.blur(); return }
  if (curPage().db) { if (e.key === 'Enter') { e.preventDefault(); el.blur() } return }
  if ((e.ctrlKey || e.metaKey) && !e.altKey) { // 서식(page-title.js): 표의 칸과 같은 단축키. 제목은 이미 굵어서 굵게는 <b>로 감싼다
    const k = e.key.toLowerCase()
    if (e.shiftKey && k === 'e') { e.preventDefault(); inlineMathCommand(); return }
    if (k === 'e') { e.preventDefault(); toggleInline('code'); return }
    if (k === 'b' && !e.shiftKey) { e.preventDefault(); toggleInline('b'); return }
    if (k === 'k' && !getSelection().isCollapsed) { e.preventDefault(); e.stopPropagation(); startLink(); return }
    if (e.shiftKey && (k === 's' || k === 'x')) { e.preventDefault(); document.execCommand('strikeThrough'); return }
    if (e.shiftKey && k === 'h') { e.preventDefault(); toggleInline('mark'); return }
  }
  if (e.key === 'Enter' || (e.key === 'ArrowDown' && onEdgeLine(el, 1))) {
    e.preventDefault()
    const blocks = curPage().blocks
    if (e.key === 'Enter' || !blocks.length) {
      const first = blocks[0]
      if (first && isRich(first.type) && !htmlToText(first.html)) { focusEditable(first.id, 0); return }
      const nb = newBlock('p')
      commit(() => blocks.unshift(nb), { focus: [nb.id, 0] })
      return
    }
    const list = editables()
    if (list[1]) focusAtX(list[1], null, false)
  }
}
function onEnter(e, el, b) {
  if (b.type === 'code') {
    e.preventDefault()
    if (e.shiftKey || e.ctrlKey || e.metaKey) { const nb = newBlock('p'); commit(() => insertAfter(b.id, nb), { focus: [nb.id, 0] }) }
    else codeInsert(el, b, '\n', { indent: true })
    return
  }
  if (e.shiftKey) {
    const tail = el.textContent.slice(caretOffset(el))
    if ((tail === '' || tail === '\u200b') && !edgeLineBreak(el, true)) {
      const sel = getSelection()
      if (!sel.rangeCount || !el.contains(sel.focusNode)) return
      e.preventDefault()
      domEdit(el, () => {
        const range = sel.getRangeAt(0)
        if (tail) range.setEnd(el, el.childNodes.length)
        range.deleteContents()
        // 끝 줄의 캐럿을 세우기 위해 Chromium이 넣는 두 번째 줄바꿈을 폭 없는 공백으로 대신한다.
        const line = document.createTextNode('\n\u200b')
        range.insertNode(line)
        sel.collapse(line, 1)
      })
    }
    return
  }
  e.preventDefault()
  if (slash) closeSlash()
  const text = el.textContent
  // 콜아웃 안 마지막 빈 줄에서 Enter: 그 줄이 콜아웃 밖(바로 아래)으로 나간다(노션)
  if (b.type === 'p' && !text.trim() && !el.querySelector('br') && calloutLastLine(b)) {
    commit(() => setIndent(b, indentOf(b) - 1), { focus: [b.id, 0] })
    return
  }
  // 빈 목록 항목에서 Enter: 내어쓰기, 이미 맨 왼쪽이면 문단으로
  if (LIST_TYPES.has(b.type) && !text.trim() && !el.querySelector('br')) {
    if (canShift(b.id, -1)) commit(() => shiftIndent(b.id, -1), { focus: [b.id, 0] })
    else commit(() => convertBlock(b, 'p'), { focus: [b.id, 0] })
    return
  }
  const sel = getSelection()
  const cur = sel.getRangeAt(0)
  if (b.type === 'callout') { calloutEnter(el, b, cur); return }
  // 내용이 있는 블록 맨 앞에서 Enter: 위에 빈 블록을 넣고 캐럿은 그대로
  if (cur.collapsed && caretOffset(el) === 0 && text) {
    const nb = newBlock(LIST_TYPES.has(b.type) && b.type !== 'toggle' ? b.type : 'p')
    setIndent(nb, indentOf(b))
    commit(() => insertBlocksAt(blockIndex(b.id), [nb]), { focus: [b.id, 0] })
    return
  }
  if (!cur.collapsed) cur.deleteContents()
  const tail = document.createRange()
  tail.setStart(cur.startContainer, cur.startOffset)
  tail.setEnd(el, el.childNodes.length)
  const box = document.createElement('div')
  box.append(tail.extractContents())
  const before = sanitizeInline(el.innerHTML), after = sanitizeInline(box.innerHTML)
  const asChild = isToggle(b) && b.open
  const nextType = asChild ? 'p' : ({ bullet: 'bullet', number: 'number', todo: 'todo', toggle: 'toggle' })[b.type] || 'p'
  const nb = newBlock(nextType, { html: after })
  commit(() => {
    b.html = before
    if (isToggle(b) && !b.open) {
      const blocks = curPage().blocks, end = subtreeEnd(blocks, blockIndex(b.id))
      setIndent(nb, indentOf(b))
      blocks.splice(end, 0, nb)
    } else insertAfter(b.id, nb, { asChild })
  }, { focus: [nb.id, 0] })
}
// ---- 콜아웃 안의 줄 -------------------------------------------------------------
// 노션의 콜아웃에는 제 글이 없고 내용이 모두 안쪽 블록이다. offidia 콜아웃의 글은 상자 안 첫 줄이라, 그 줄에서의 편집을
// 노션에서 첫 줄 블록을 편집한 결과와 같게 만든다(글이 비고 안쪽 블록이 있으면 그 줄은 그리지 않는다 — calloutTitled).
/** b가 콜아웃의 마지막 안쪽 블록인가(그 아래에 같은 콜아웃 안의 블록이 없다). */
function calloutLastLine(b) {
  const c = calloutOf(b.id)
  if (!c) return false
  const blocks = curPage().blocks
  return subtreeEnd(blocks, blocks.indexOf(c)) === blockIndex(b.id) + 1
}
/** 콜아웃의 글에서 Enter: 캐럿 뒤의 글로 상자 안 다음 줄을 만든다. 빈 콜아웃이면 그 줄이 밖으로 나간다(콜아웃은 빈 채로 남는다).
 *  첫 줄 맨 앞이면 위에 빈 줄을 둔다 — 글을 비우고 빈 줄과 글을 안쪽 블록 두 개로. */
function calloutEnter(el, b, cur) {
  if (!cur.collapsed) cur.deleteContents()
  const tail = document.createRange()
  tail.setStart(cur.startContainer, cur.startOffset)
  tail.setEnd(el, el.childNodes.length)
  const box = document.createElement('div')
  box.append(tail.extractContents())
  const before = sanitizeInline(el.innerHTML), after = sanitizeInline(box.innerHTML)
  const blocks = curPage().blocks, i = blockIndex(b.id), kids = subtreeEnd(blocks, i) > i + 1
  const blank = (html) => !htmlToText(html).replace(/[\s\u200b]/g, '')
  const nb = newBlock('p', { html: after })
  if (!blank(before)) {
    commit(() => { b.html = before; insertAfter(b.id, nb, { asChild: true }) }, { focus: [nb.id, 0] })
    return
  }
  if (blank(after) && !kids) {
    commit(() => { b.html = ''; insertAfter(b.id, nb) }, { focus: [nb.id, 0] })
    return
  }
  const gap = newBlock('p')
  commit(() => { b.html = ''; insertAfter(b.id, nb, { asChild: true }); insertAfter(b.id, gap, { asChild: true }) }, { focus: [nb.id, 0] })
}
/** 콜아웃의 글(상자 안 첫 줄)을 다른 종류로: 그 줄만 바뀐다 — 글을 안쪽 첫 블록으로 옮겨 바꾸고 콜아웃의 글은 비운다.
 *  cut: 줄 앞에서 지울 글자 수(마크다운 단축키의 "- " 같은 표시). */
function calloutLineInto(b, el, type, extra = null, cut = 0) {
  const nb = newBlock('p')
  commit(() => {
    if (cut) rangeOf(el, 0, cut).deleteContents()
    nb.html = sanitizeInline(el.innerHTML)
    b.html = ''
    convertBlock(nb, type)
    Object.assign(nb, extra || {})
    insertAfter(b.id, nb, { asChild: true })
    if (type === 'divider') insertAfter(nb.id, newBlock('p'))
  }, { focus: type === 'divider' ? null : [nb.id, 0] })
  if (type === 'divider') { const next = visibleNeighbor(nb.id, 1); if (next) focusEditable(next, 0) }
}
function edgeLineBreak(el, end) {
  if (!el.querySelector('br')) return null
  const sel = getSelection()
  if (!el.contains(sel.focusNode)) return null
  const rest = document.createRange()
  rest.selectNodeContents(el)
  if (end) rest.setStart(sel.focusNode, sel.focusOffset)
  else rest.setEnd(sel.focusNode, sel.focusOffset)
  const breaks = [...el.querySelectorAll('br')]
  if (!end) breaks.reverse()
  return breaks.find((br) => {
    const siblings = [...br.parentNode.childNodes]
    return rest.comparePoint(br.parentNode, siblings.indexOf(br) + (end ? 0 : 1)) === 0
  })
}
function onBackspace(e, el, b) {
  const sel = getSelection()
  if (!sel.isCollapsed || caretOffset(el) !== 0 || edgeLineBreak(el, false)) return
  if (b.type === 'code') {
    if (el.textContent) return
    e.preventDefault()
    commit(() => convertBlock(b, 'p'), { focus: [b.id, 0] })
    return
  }
  e.preventDefault()
  // 콜아웃의 글은 상자 안 첫 줄: 종류를 바꾸거나 내어쓰지 않고 앞 블록에 잇는다(노션). 지울 때는 글만 비운다(eraseLine).
  const line = b.type === 'callout'
  if (!line && b.type !== 'p' && isRich(b.type)) { commit(() => convertBlock(b, 'p'), { focus: [b.id, 0] }); return }
  if (!line && canShift(b.id, -1)) { commit(() => shiftIndent(b.id, -1), { focus: [b.id, 0] }); return }
  const prevId = visibleNeighbor(b.id, -1)
  if (!prevId) {
    if (!el.textContent && curPage().blocks.length > 1) commit(() => eraseLine(b), { focus: ['title', 'end'] })
    else focusEditable('title', 'end')
    return
  }
  const pb = blockById(prevId)
  if (BLOCK_DEFS[pb.type]) { // 표·수식 같은 블록은 바로 지우지 않고 먼저 선택한다(한 번 더 누르면 지워진다)
    if (!el.textContent && curPage().blocks.length > 1 && subtreeEnd(curPage().blocks, blockIndex(b.id)) === blockIndex(b.id) + 1) commit(() => eraseLine(b))
    selectBlocks([pb.id])
    return
  }
  if (!isRich(pb.type) && pb.type !== 'code') { commit(() => eraseLine(pb), { focus: [b.id, 0] }); return }
  const prevEl = editableEl(pb.id)
  if (pb.type === 'code') {
    if (!el.textContent) commit(() => eraseLine(b), { focus: [pb.id, 'end'] })
    else focusEditable(pb.id, 'end')
    return
  }
  const off = prevEl ? prevEl.textContent.length : 0
  commit(() => { pb.html = sanitizeInline((pb.html || '') + (b.html || '')); eraseLine(b) }, { focus: [pb.id, off] })
}
function onDelete(e, el, b) {
  const sel = getSelection()
  const off = caretOffset(el)
  if (!sel.isCollapsed || b.type === 'code' || el.textContent.slice(off).replace(/^\u200b$/, '') !== '') return
  const br = edgeLineBreak(el, true)
  if (br) { e.preventDefault(); domEdit(el, () => br.remove()); return }
  const nextId = visibleNeighbor(b.id, 1)
  if (!nextId) return
  const nb = blockById(nextId)
  e.preventDefault()
  if (BLOCK_DEFS[nb.type]) { selectBlocks([nb.id]); return }
  if (!isRich(nb.type)) { if (nb.type !== 'code') commit(() => eraseLine(nb), { focus: [b.id, off] }); return }
  commit(() => { b.html = sanitizeInline((b.html || '') + (nb.html || '')); eraseLine(nb) }, { focus: [b.id, off] })
}
function onTab(e, el, b) {
  e.preventDefault()
  if (b.type === 'code') { if (!e.shiftKey) codeInsert(el, b, '  '); return }
  if (b.type === 'callout') return // 콜아웃의 글은 상자 안 첫 줄: 들일 앞 줄도, 나갈 곳도 없다(노션). 콜아웃째 들이려면 블록을 골라서

  const off = caretOffset(el), d = e.shiftKey ? -1 : 1
  if (canShift(b.id, d)) commit(() => shiftIndent(b.id, d), { focus: [b.id, off] })
}
function arrowNav(e, el) {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || slash) return
  const up = e.key === 'ArrowUp'
  if (!onEdgeLine(el, up ? -1 : 1)) return
  const list = editables(), i = list.indexOf(el), target = list[i + (up ? -1 : 1)]
  if (!target) return
  e.preventDefault()
  const c = caretRect()
  focusAtX(target, c ? c.left : null, up)
}
function arrowLR(e, el) {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !getSelection().isCollapsed) return
  // 오른쪽에서 왼쪽 블록(아랍어 · 히브리어)에서는 →가 글의 앞쪽이다
  const back = (e.key === 'ArrowLeft') !== isRtlEl(el), off = caretOffset(el)
  if (back ? off !== 0 : off !== el.textContent.length) return
  const list = editables(), target = list[list.indexOf(el) + (back ? -1 : 1)]
  if (!target) return
  e.preventDefault()
  setCaret(target, back ? 'end' : 0)
}

