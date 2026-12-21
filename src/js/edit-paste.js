// ---- 붙여넣기 ----------------------------------------------------------------
// 클립보드는 이 순서로 읽는다: ① offidia 블록(JSON, 그대로 복원) ② 노션의 블록 기록(paste-notion.js)
// ③ HTML(구글 문서·웹 페이지 → 블록) ④ 이미지 파일 ⑤ 평문(여러 줄이면 마크다운처럼). 결과가 한 문단이면 캐럿 자리에 글자로 넣는다.
/** rawHtml: 파일 가져오기 — 글 안의 <u> <mark> <br> 같은 인라인 태그를 그대로 살린다(붙여넣기에서는 글자로 둔다). */
function mdInline(s, rawHtml = false) {
  const keep = [] // 코드·수식·이스케이프·링크 주소는 치워 두었다가 마지막에 되돌린다(강조 기호로 읽히지 않게)
  const stash = (html) => '\u0001' + (keep.push(html) - 1) + '\u0001'
  const unstash = (x) => x.replace(/\u0001(\d+)\u0001/g, (m0, n) => keep[+n])
  const tex = (t) => stash(`<span data-tex="${escapeHtml(t)}">${escapeHtml(t)}</span>`) // 수식: $$식$$, $식$
  let out = str(s).replace(/[\u0000\u0001]/g, '')
    .replace(/\\\\|\\`|``(.+?)``|`([^`]+)`/g, (m0, a, b) => (m0 === '\\\\' ? m0 : m0 === '\\`' ? stash('`') : stash('<code>' + escapeHtml(a != null ? a.trim() : b) + '</code>'))) // \` 는 글자 그대로의 백틱
    .replace(/\$\$([^$\n]+)\$\$/g, (m0, t) => (t.trim() ? tex(t.trim()) : m0))
    .replace(/(^|[^\\$\w\u0001])\$(?!\s)([^$\n\u0001]*?[^\s$\\\u0001])\$(?![\d$])/g, (m0, pre, t) => pre + tex(t))
    .replace(/\\([\\`*_{}[\]()#+\-.!~|<>$])/g, (m0, c) => stash(escapeHtml(c)))
    .replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/gi, (m0, u) => stash(`<a href="${escapeHtml(u)}">${escapeHtml(u.replace(/^mailto:/i, ''))}</a>`))
  out = escapeHtml(out)
  if (rawHtml) out = out.replace(/&lt;(\/?)(b|strong|i|em|u|s|del|strike|ins|mark|code)&gt;/gi, '<$1$2>').replace(/&lt;br\s*\/?&gt;/gi, '<br>')
  out = out.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // 글 안의 이미지는 대체 글자만
    .replace(/\[((?:[^[\]]|\[[^[\]]*\])+)\]\(\s*(?:&lt;([^)]*?)&gt;|((?:[^()\s]|\([^()\s]*\))+))(?:\s+(?:&quot;.*?&quot;|'[^']*'))?\s*\)/g, (m0, t, u1, u2) => {
      let u = htmlToText(unstash(u1 != null ? u1 : u2)).trim()
      // "노트.md" 같은 맨 파일 이름이 도메인으로 읽히지 않게(가져오기에서 페이지 링크로 다시 잇는다)
      if (/^(?![a-z][\w+.-]*:|[./#])[^?#]+\.(md|markdown|html?|csv|txt)([?#].*)?$/i.test(u)) u = './' + u
      const href = safeHref(u)
      return href ? stash(`<a href="${escapeHtml(href)}">`) + t + '</a>' : m0
    })
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<b><i>$1</i></b>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^\w*])__([^_]+)__(?!\w)/g, '$1<b>$2</b>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/(^|[^\w_])_([^_\s][^_]*?)_(?!\w)/g, '$1<i>$2</i>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
  return sanitizeInline(unstash(out))
}
const EMOJI_HEAD = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s+/u
/** Markdown 글 → 블록. 붙여넣기(줄마다 한 블록)와 파일 가져오기(opt.join: 이어지는 줄은 한 문단, 프런트매터·HTML 블록)에서 쓴다.
 *  opt.image(주소, 대체 글자) → 이미지 블록의 src (가져오기: zip 안의 상대 경로를 자산으로).
 *  opt.breaks: 이어지는 줄도 줄바꿈으로(옵시디언 기본값 — 빈 줄 없는 줄들은 한 문단 안에서 줄을 바꾼다).
 *  opt.special(줄들, i, opt) → { blocks, last } | null: 코드 블록이 아닌 줄을 먼저 받아 블록으로 바꾼다(옵시디언 콜아웃 · 임베드). last는 쓴 마지막 줄 */
function mdToBlocks(text, opt = {}) {
  const out = []
  const lines = str(text).replace(/\r\n?/g, '\n').split('\n')
  const widths = [] // 지금까지 나온 들여쓰기 폭의 계단. 깊이 = 계단 수 (2칸·4칸·탭 들여쓰기를 모두 받는다)
  const depth = (lead) => {
    while (widths.length && lead < widths[widths.length - 1]) widths.pop()
    if (!widths.length || lead > widths[widths.length - 1]) widths.push(lead)
    return widths.length - 1
  }
  const addAll = (list, lead) => { const d = depth(lead); for (const b of list) { setIndent(b, indentOf(b) + d); out.push(b) } }
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\\\|/g, '\u0001').replace(/\|\s*$/, '').split('|').map((c) => mdInline(c.replace(/\u0001/g, '|').trim(), !!opt.join))
  let prev = null, prevRaw = '' // 빈 줄 없이 바로 앞에서 만든 글 블록(opt.join일 때 이어 붙인다)
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    if (!raw.trim()) { prev = null; continue }
    const ws = raw.match(/^[ \t]*/)[0], lead = ws.replace(/\t/g, '    ').length
    const line = raw.trim()
    let m, b
    if ((m = line.match(/^(`{3,}|~{3,})\s*([^`\s]*)/))) {
      const body = [], close = new RegExp('^\\s*' + m[1][0] + '{' + m[1].length + ',}\\s*$'), cut = new RegExp('^[ \\t]{0,' + ws.length + '}')
      while (++i < lines.length && !close.test(lines[i])) body.push(lines[i].replace(cut, ''))
      let lang = m[2].toLowerCase()
      if (lang in LANG_ALIAS) lang = LANG_ALIAS[lang]
      addAll([newBlock('code', { text: body.join('\n'), lang })], lead)
      prev = null
      continue
    }
    if (opt.special) { const sp = opt.special(lines, i, opt); if (sp) { addAll(sp.blocks, lead); i = sp.last; prev = null; continue } }
    if (line.startsWith('$$')) { // 블록 수식: $$ … $$ (여러 줄 가능)
      const sp = mdSpecialAt(lines, i)
      if (sp && sp.block.type === 'equation') { setIndent(sp.block, 0); addAll([sp.block], lead); i = sp.last; prev = null; continue }
    }
    // 표: htmlToBlocks의 표 변환(표 블록)을 그대로 따라간다
    if (line.includes('|') && i + 1 < lines.length && /\|/.test(lines[i + 1]) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const head = cells(line), rows = []
      i++
      while (i + 1 < lines.length && lines[i + 1].trim() && lines[i + 1].includes('|')) rows.push(cells(lines[++i]))
      const thead = head.some(Boolean) ? `<thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead>` : '' // 머리 칸이 모두 비었으면 머리글 없는 표
      addAll(htmlToBlocks(`<table>${thead}<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`), lead)
      prev = null
      continue
    }
    if (opt.join) {
      // HTML 블록: 노션은 콜아웃을 <aside>로 내보낸다. 그 밖의 태그는 HTML 변환기에 맡긴다.
      if ((m = line.match(/^<(aside|details|table|div|figure|ul|ol|blockquote|pre|p|img|hr)\b/i))) {
        const tag = m[1].toLowerCase(), buf = [raw], end = new RegExp('</' + tag + '\\s*>', 'i')
        if (!/^(img|hr)$/.test(tag) && !end.test(line)) while (++i < lines.length) { buf.push(lines[i]); if (end.test(lines[i])) break }
        let list
        if (tag === 'aside') {
          const kids = mdToBlocks(buf.join('\n').replace(/^\s*<aside[^>]*>/i, '').replace(/<\/aside\s*>\s*$/i, ''), opt)
          const first = kids[0] && kids[0].type === 'p' && !indentOf(kids[0]) ? kids.shift() : null
          let html = first ? first.html : '', icon = ''
          const em = html.match(EMOJI_HEAD)
          if (em) { icon = em[1]; html = html.slice(em[0].length) }
          for (const k of kids) setIndent(k, indentOf(k) + 1)
          list = [newBlock('callout', { html, ...(icon ? { icon } : {}) }), ...kids]
        } else list = htmlToBlocks(buf.join('\n'))
        addAll(list, lead)
        prev = null
        continue
      }
      // 밑줄식 제목 (=== / ---)
      if (prev && !prev.quoted && prev.b.type === 'p' && /^(=+|-+)$/.test(line)) { prev.b.type = line[0] === '=' ? 'h1' : 'h2'; prev = null; continue }
    }
    let join = false // 이 블록에 다음 줄을 이어 붙일 수 있는가
    if ((m = line.match(/^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)$/))) {
      const src = opt.image ? opt.image(m[2], m[1]) : /^(https?:|data:image\/)/i.test(m[2]) ? m[2] : ''
      // 노션은 대체 글자에 파일 이름을 넣는다 — 그건 캡션이 아니다
      b = newBlock('image', { src: str(src), caption: opt.join && m[1] && !/\.\w{2,5}$/.test(m[1]) && !/^(image|untitled)$/i.test(m[1]) ? mdInline(m[1]) : '' })
    }
    else if (/^(-{3,}|\*{3,}|_{3,}|(?:-\s+){2,}-|(?:\*\s+){2,}\*)$/.test(line)) b = newBlock('divider')
    else if ((m = line.match(/^(#{1,6})\s+(.*?)(?:\s+#+)?$/))) b = newBlock('h' + Math.min(3, m[1].length), { html: mdInline(m[2], !!opt.join) })
    else if ((m = line.match(/^(?:[-*+]\s+)?\[([ xX]?)\]\s+(.*)$/))) { b = newBlock('todo', { html: mdInline(m[2], !!opt.join), ...(m[1].trim() ? { checked: true } : {}) }); join = true }
    else if ((m = line.match(/^[-*+•]\s+(.*)$/))) { b = newBlock('bullet', { html: mdInline(m[1], !!opt.join) }); join = true }
    else if ((m = line.match(/^\d+[.)]\s+(.*)$/))) { b = newBlock('number', { html: mdInline(m[1], !!opt.join) }); join = true }
    else if ((m = line.match(/^>\s?(.*)$/))) {
      const inner = mdInline(m[1], !!opt.join)
      if (opt.join && prev && prev.quoted) { prev.b.html = sanitizeInline(prev.b.html + '<br>' + inner); prevRaw = raw; continue } // 이어지는 인용 줄은 한 블록
      const em = opt.join ? (inner + ' ').match(EMOJI_HEAD) : null // "> 💡 …" 는 offidia가 콜아웃을 내보내는 모양(글이 빈 콜아웃은 "> 💡")
      if (em) {
        // 콜아웃: 이어지는 ">" 줄은 모두 콜아웃 안이다. 첫 문단은 콜아웃의 글, 나머지(빈 ">" 줄 뒤 · 목록 · "> >" …)는 안쪽 블록
        const body = [(m[1] + ' ').replace(EMOJI_HEAD, '').slice(0, -1)]
        while (i + 1 < lines.length && /^\s*>/.test(lines[i + 1])) body.push(lines[++i].replace(/^\s*>\s?/, ''))
        const kids = mdToBlocks(body.join('\n'), { ...opt, breaks: true }) // 콜아웃 안 이어지는 줄은 줄바꿈(전에도 <br>로 이었다)
        const first = kids[0] && kids[0].type === 'p' && !indentOf(kids[0]) && body[0].trim() ? kids.shift() : null
        for (const k of kids) setIndent(k, indentOf(k) + 1)
        b = newBlock('callout', { html: first ? first.html : '', icon: em[1] })
        addAll([b, ...kids], lead)
        prev = kids.length ? null : { b, quoted: true }
        prevRaw = lines[i]
        continue
      }
      b = newBlock('quote', { html: inner })
      addAll([b], lead)
      prev = { b, quoted: true }
      prevRaw = raw
      continue
    }
    else {
      const html = mdInline(/\\$/.test(line) ? line.slice(0, -1) : line, !!opt.join)
      if (opt.join && prev) { // 빈 줄 없이 이어지는 줄은 같은 문단. 줄 끝 공백 둘(또는 \)은 줄바꿈.
        prev.b.html = sanitizeInline(prev.b.html + (opt.breaks || /( {2,}|\\)$/.test(prevRaw) ? '<br>' : ' ') + html)
        prevRaw = raw
        continue
      }
      b = newBlock('p', { html })
      join = true
    }
    addAll([b], lead)
    prev = join ? { b } : null
    prevRaw = raw
  }
  return out
}
const CLIP_TYPE = 'application/x-offidia+json'
const imageFiles = (dt) => Array.from((dt && dt.files) || []).filter((f) => f.type.startsWith('image/'))
/** 클립보드 → { blocks } | { files } | { text } | null */
function readClipboard(dt) {
  const synced = syncFromClip(dt)
  if (synced) return { blocks: synced }
  const embed = refFromClip(dt) // "끼워 넣기로 복사"(block-refs.js)
  if (embed) return { blocks: embed }
  const own = dt.getData(CLIP_TYPE)
  if (own) { const list = parseOwnClip(own); if (list && list.length) return { blocks: list } }
  const notion = notionClip(dt) // 노션의 블록 기록(HTML보다 온전하다)
  if (notion) return notion
  const files = imageFiles(dt)
  const html = dt.getData('text/html'), text = dt.getData('text/plain')
  if (html && !fromCodeEditor(html)) {
    const list = htmlToBlocks(notionHtmlFix(html))
    // 웹 페이지에서 "이미지 복사"를 하면 파일과 <img>가 함께 온다. 바이트가 든 파일 쪽이 낫다.
    if (files.length && !list.some((b) => b.type !== 'image')) return { files }
    if (list.length) return { blocks: list }
  }
  if (files.length && !text.trim()) return { files }
  if (text.trim()) return { text }
  return files.length ? { files } : null
}
/** offidia끼리 복사한 블록. 아무 페이지나 이 형식을 흉내 낼 수 있으니 문서를 읽을 때처럼 정화한다. */
function parseOwnClip(json) {
  let raw
  try { raw = JSON.parse(json) } catch { return null }
  if (!isObj(raw) || raw.format !== 'offidia/blocks' || !Array.isArray(raw.blocks)) return null
  const assets = isObj(raw.assets) ? raw.assets : {}, pages = isObj(raw.pages) ? raw.pages : {}
  const list = raw.blocks.filter(isObj).map((b) => {
    let nb = normalizeBlock(b, uid('b'))
    if (typeof nb.html === 'string') nb.html = unwrapMissingMentions(nb.html)
    if (nb.type === 'image' && nb.src.startsWith('asset:')) {
      const k = nb.src.slice(6), data = str(assets[k])
      if (/^data:image\//i.test(data)) S.doc.assets[k] = data
      else if (!S.doc.assets[k]) nb.src = ''
    }
    if (MEDIA_TYPES.has(nb.type)) mediaAdoptClip(nb, assets)
    if (nb.type === 'page' && !pageById(nb.page)) { // 다른 문서의 페이지 링크는 제목 글자로 남긴다
      const info = isObj(pages[nb.page]) ? pages[nb.page] : {}
      nb = normalizeBlock({ type: 'p', indent: nb.indent, color: nb.color, html: escapeHtml(`${iconText(str(info.icon), '📄')} ${str(info.title) || tt('제목 없음')}`) }, nb.id)
    }
    if (nb.type === REF_TYPE && !pageById(nb.page)) { // 다른 문서의 끼워 넣기는 그 페이지 제목 글자로 남긴다
      const info = isObj(pages[nb.page]) ? pages[nb.page] : {}
      nb = normalizeBlock({ type: 'p', indent: nb.indent, html: escapeHtml(`↗ ${str(info.title) || tt('끼워 넣은 페이지')}`) }, nb.id)
    }
    if (nb.type === 'database' && !dbPageOf(nb.db)) {
      const info = isObj(pages[nb.db]) ? pages[nb.db] : {}
      nb = normalizeBlock({ type: 'p', indent: nb.indent, html: escapeHtml(`🗂️ ${str(info.title) || tt('데이터베이스')}`) }, nb.id)
    } else if (nb.type === 'database' && Array.isArray(nb.views)) nb.views = nb.views.filter((v) => !isObj(v) || !v.db || dbPageOf(v.db)) // 링크된 보기: 원본이 이 문서에 없는 탭은 뺀다
    return nb
  })
  // 열이나 토글 안에서 복사한 블록은 깊이 들여쓰여 있다: 가장 얕은 것을 맨 왼쪽으로 당긴다
  const min = list.length ? Math.min(...list.map(indentOf)) : 0
  if (min) for (const nb of list) setIndent(nb, indentOf(nb) - min)
  return list
}
/** VS Code 같은 코드 편집기는 줄마다 색칠한 <div>를 준다. 그런 HTML은 평문(마크다운)으로 읽는 편이 낫다. */
function fromCodeEditor(html) {
  return /white-space:\s*pre/i.test(html.slice(0, 2000)) && !/<(p|h[1-6]|li|table|img|blockquote|pre)[\s>]/i.test(html)
}

