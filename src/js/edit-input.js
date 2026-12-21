// ---- 입력 → 모델 ---------------------------------------------------------------
function readCodeText(el) {
  let out = ''
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) out += c.data
      else if (c.nodeName === 'BR') out += '\n'
      else { if (/^(DIV|P)$/.test(c.nodeName) && out && !out.endsWith('\n')) out += '\n'; walk(c) }
    }
  }
  walk(el)
  if (el.lastChild && el.lastChild.nodeName === 'BR' && out.endsWith('\n')) out = out.slice(0, -1) // 마지막 빈 줄 표시용 <br>(글자 뒤 홀로 붙은 것도 화면엔 줄이 없다)
  return out
}
/** 편집 영역의 DOM을 모델로. 입력 이벤트 없이 DOM을 바꾼 뒤(서식 적용 등)에도 부른다. */
function syncEditable(el) {
  const key = el.dataset.edit
  if (key === 'title') {
    const p = curPage()
    if (el.contentEditable === 'plaintext-only') p.title = el.textContent.replace(/\n/g, ' ') // 데이터베이스 페이지
    else { if (el.innerHTML === '<br>') el.innerHTML = ''; setTitleHtml(p, el.innerHTML) } // 서식 · 멘션(page-title.js)
    refreshRichTitles() // 이 페이지를 제목에서 멘션한 페이지들의 제목도(사이드바를 그리기 전에)
    renderTree(); renderCrumbs(); updateDocTitle(); return
  }
  const [id, part] = key.split(':')
  const b = blockById(id)
  if (!b) return
  if (part === 'caption') { b.caption = sanitizeInline(el.innerHTML); if (b.type === 'code' && !b.caption) delete b.caption; return } // 코드의 빈 캡션은 필드를 두지 않는다(읽을 때의 정규화와 같게)
  if (part && (BLOCK_DEFS[b.type] || {}).sync) { BLOCK_DEFS[b.type].sync(b, key, el); return } // 표의 칸처럼 블록 안의 편집 영역
  if (b.type === 'code') { b.text = readCodeText(el); return }
  if (el.innerHTML === '<br>') el.innerHTML = ''
  b.html = sanitizeInline(el.innerHTML)
}
function onInput(e) {
  if (S.mode !== 'edit' || suppressInput) return
  if (pageLocked()) return
  const el = editableOf(e.target)
  if (!el) return
  const fmt = /^format/.test(e.inputType || '') // Ctrl+B 같은 서식 조작은 타이핑 묶음에 섞지 않고 따로 되돌린다
  if (fmt) endRun()
  beginRun(el.dataset.edit) // 실행 취소 지점은 이 입력이 모델에 들어가기 전
  syncEditable(el)
  noteInput(el.dataset.edit)
  if (fmt) endRun()
  if (el.querySelector('span[data-tex]:not(.imath)')) decorateMath(el) // 글자로 붙여 넣은 수식을 그린다
  if (slash) { updateSlash(); return }
  if (linkCtx) { updateLinkMenu(e.isComposing); return }
  if (emojiCtx && updateEmojiMenu(e.isComposing)) return
  if (e.isComposing) return
  dropZwsp()
  if (el.dataset.edit === 'title') { titleInput(e, el); return }
  const b = blockById(el.dataset.edit)
  if (!b) { // 블록 안의 편집 영역(표의 칸)과 캡션: 입력 중 인라인 서식(`코드` **굵게** $$수식$$ …)만
    if (!(el.dataset.edit.includes(':c:') || el.dataset.edit.endsWith(':caption')) || e.inputType !== 'insertText') return
    const tb = blockById(el.dataset.edit.split(':')[0])
    if (!tb) return
    if (inputAssist(e, el, tb, true)) return // 자동 바꿈 · :이모지
    if (/^[`*~$]$/.test(e.data || '')) { inlineShortcut(el); return }
    if (e.data === '[' || e.data === '@') { // 칸 안의 페이지 멘션 · 날짜 칩
      const off = caretOffset(el), text = el.textContent
      if (e.data === '[' && text.slice(off - 2, off) === '[[') openLinkMenu(el, tb.id, off - 2, '[[')
      else if (e.data === '@' && (off === 1 || /\s/.test(text[off - 2] || ''))) openLinkMenu(el, tb.id, off - 1, '@')
    }
    return
  }
  if (b.type === 'code') { if (!composing) highlightLive(el, b); return }
  if (markdownShortcut(b, el)) return
  if (inputAssist(e, el, b)) return
  if (e.inputType === 'insertText' && /^[`*~$]$/.test(e.data || '') && isRich(b.type)) { inlineShortcut(el); return }
  if (e.inputType === 'insertText' && e.data === '/' && isRich(b.type)) {
    const off = caretOffset(el), before = el.textContent[off - 2]
    if (off === 1 || /\s/.test(before || '')) openSlash(el, b.id, off - 1)
  }
  // [[ 또는 (줄 앞·공백 뒤의) @ → 페이지 링크, ![[ → 끼워 넣기(block-refs.js)
  if (e.inputType === 'insertText' && isRich(b.type) && (e.data === '[' || e.data === '@')) {
    const off = caretOffset(el), text = el.textContent
    if (e.data === '[' && text.slice(off - 3, off) === '![[') openLinkMenu(el, b.id, off - 3, '![[')
    else if (e.data === '[' && text.slice(off - 2, off) === '[[') openLinkMenu(el, b.id, off - 2, '[[')
    else if (e.data === '@' && (off === 1 || /\s/.test(text[off - 2] || ''))) openLinkMenu(el, b.id, off - 1, '@')
  }
}

/** 제목에 치는 중: 인라인 서식(`코드` **굵게** $$수식$$ …) · [[ / @ 멘션. 자동 바꿈(-> →) · :이모지:는 제목에서 하지 않는다(예전과 같게).
 *  데이터베이스 페이지의 제목은 글자만 */
function titleInput(e, el) {
  if (e.inputType !== 'insertText' || el.contentEditable !== 'true') return
  if (/^[`*~$]$/.test(e.data || '')) { inlineShortcut(el); return }
  if (e.data === '[' || e.data === '@') {
    const off = caretOffset(el), text = el.textContent
    if (e.data === '[' && text.slice(off - 2, off) === '[[') openLinkMenu(el, 'title', off - 2, '[[')
    else if (e.data === '@' && (off === 1 || /\s/.test(text[off - 2] || ''))) openLinkMenu(el, 'title', off - 1, '@')
  }
}

// ---- 마크다운 단축키 (줄 맨 앞) -------------------------------------------------
const MD_RULES = [
  [/^#\s/, 'h1'], [/^##\s/, 'h2'], [/^###\s/, 'h3'], [/^[-*+]\s/, 'bullet'], [/^\d+[.)]\s/, 'number'],
  [/^\[\s?\]\s/, 'todo'], [/^\[[xX]\]\s/, 'todo', { checked: true }], [/^>>\s/, 'toggle'], [/^>\s/, 'quote'],
  [/^"\s/, 'quote'], [/^```$/, 'code'], [/^(---|\*\*\*)$/, 'divider'],
]
function markdownShortcut(b, el) {
  if (b.type !== 'p' && b.type !== 'callout') return false
  const text = el.textContent.replace(/ /g, ' ')
  const off = caretOffset(el)
  for (const [re, type, extra] of MD_RULES) {
    const m = text.match(re)
    if (!m || off !== m[0].length) continue
    if (b.type === 'callout') { calloutLineInto(b, el, type, extra, m[0].length); return true } // 콜아웃의 글: 그 줄만 바뀐다(노션)
    commit(() => {
      rangeOf(el, 0, m[0].length).deleteContents()
      b.html = sanitizeInline(el.innerHTML)
      convertBlock(b, type)
      Object.assign(b, extra || {})
      if (type === 'divider') insertAfter(b.id, newBlock('p'))
    }, { focus: type === 'divider' ? null : [b.id, 0] })
    if (type === 'divider') { const next = visibleNeighbor(b.id, 1); if (next) focusEditable(next, 0) }
    return true
  }
  return false
}

/** 인라인 서식 뒤에 임시로 둔 폭 없는 공백을, 그 노드에 진짜 글자가 생기면 치운다. 조합 중에는 부르지 않는다. */
function dropZwsp() {
  const sel = getSelection(), n = sel.focusNode
  if (!sel.isCollapsed || !n || n.nodeType !== 3 || n.data === '​' || !n.data.includes('​')) return
  const off = sel.focusOffset, i = n.data.indexOf('​')
  n.deleteData(i, 1)
  const c = document.createRange()
  c.setStart(n, Math.min(n.length, off - (i < off ? 1 : 0)))
  c.collapse(true)
  sel.removeAllRanges()
  sel.addRange(c)
}
// 입력 중 인라인 마크다운: `코드` **굵게** *기울임* ~~취소선~~ (닫는 기호를 칠 때 바뀐다)
const INLINE_RULES = [[/`([^`]+)`$/, 'code'], [/\*\*([^*]+)\*\*$/, 'b'], [/~~([^~]+)~~$/, 's'], [/(?:^|[^*])\*([^*\s][^*]*)\*$/, 'i'],
  [/\$\$([^$]+)\$\$$/, 'tex']] // $$식$$ → 인라인 수식
function inlineShortcut(el) {
  const sel = getSelection()
  const node = sel.focusNode
  if (!sel.isCollapsed || !node || node.nodeType !== 3 || !el.contains(node)) return
  if (node.parentElement.closest('code')) return
  const before = node.data.slice(0, sel.focusOffset)
  for (const [re, tag] of INLINE_RULES) {
    const m = before.match(re)
    if (!m) continue
    const inner = m[1], len = m[0].length - (tag === 'i' && m[0].length > inner.length + 2 ? 1 : 0)
    const start = sel.focusOffset - len
    domEdit(el, () => {
      const r = document.createRange()
      r.setStart(node, start)
      r.setEnd(node, sel.focusOffset)
      const w = tag === 'tex' ? mathSpan(inner.trim()) : document.createElement(tag)
      if (tag !== 'tex') w.textContent = inner
      r.deleteContents()
      r.insertNode(w)
      // 캐럿을 요소 바깥으로. 요소 바로 뒤(빈 텍스트 노드 포함)에 두면 Chrome이 캐럿을 요소 안으로
      // 정규화하므로, 폭 없는 공백 노드를 두고 그 뒤에 캐럿을 둔다(공백은 저장할 때 제거).
      const after = document.createTextNode('​')
      w.after(after)
      const c = document.createRange()
      c.setStart(after, 1)
      c.collapse(true)
      sel.removeAllRanges()
      sel.addRange(c)
    })
    return
  }
}

