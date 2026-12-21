// ---- 내보내기 대화상자: offidia 문서 · Markdown · HTML · PDF --------------------------------------------
// 범위(이 페이지 / 하위 페이지 포함 / 전체) × 형식. offidia 문서는 언제나 HTML 파일 하나(앱 + 고른 페이지 — exportDoc).
// Markdown · 읽기 전용 HTML은 여러 파일이면 zip으로: 하위 페이지는 "부모 이름/" 폴더에,
// 이미지는 그 페이지의 폴더에, 데이터베이스는 .csv + 행 페이지. 페이지끼리의 링크는 상대 경로가 된다.
const EXPORT_KEY = 'offidia:export'
const exportName = (s) => str(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').slice(0, 80).replace(/^[\s.]+|[\s.]+$/g, '') || tt('제목 없음')
const encSeg = (s) => s.replace(/[^\p{L}\p{N}._~-]/gu, (c) => { try { return encodeURIComponent(c).replace(/[!'()*]/g, (x) => '%' + x.charCodeAt(0).toString(16).toUpperCase()) } catch { return '_' } })
function relPath(from, to) {
  const a = from.split('/').slice(0, -1), b = to.split('/')
  let i = 0
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++
  return [...a.slice(i).map(() => '..'), ...b.slice(i).map(encSeg)].join('/')
}
const IMG_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif' }
function dataUrlBytes(url) {
  const m = /^data:([^;,]*)[^,]*?(;base64)?,/i.exec(str(url))
  if (!m) return null
  const body = url.slice(m[0].length)
  let bytes
  try {
    if (m[2]) { const bin = atob(body); bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) }
    else bytes = utf8(decodeURIComponent(body))
  } catch { return null }
  const type = m[1].toLowerCase()
  return { bytes, ext: Object.keys(IMG_EXT).find((k) => IMG_EXT[k] === type) || 'bin' }
}
function exportOpts(o) {
  o = isObj(o) ? o : {}
  const format = ['offidia', 'md', 'html', 'pdf'].includes(o.format) ? o.format : 'md'
  return { format, scope: ['page', 'subtree', 'all'].includes(o.scope) ? o.scope : 'page', images: o.images !== false, csv: o.csv != null ? !!o.csv : format === 'md',
    page: typeof o.page === 'string' && pageById(o.page) ? o.page : null, linked: !!o.linked }
}
/** 내보낼 기준 페이지: o.page(페이지 메뉴에서 고른 페이지)가 있으면 그 페이지, 없으면 지금 페이지 */
const exportRoot = (o) => (o && o.page && pageById(o.page)) || curPage()
/** 내보낼 페이지들. linked면 그 페이지들이 링크한 페이지(exportLinked)를 뒤에 더한다(전체 작업 공간에는 이미 다 있다). */
function exportSet(scope, cur = curPage(), linked = false) {
  const noTpl = (list) => list.filter((p) => !p.tpl || p === cur) // 행 템플릿은 내보내지 않는다(기준 페이지가 템플릿일 때만)
  const tplEd = tplEditIds() // 템플릿 편집용 페이지는 전체 내보내기에 넣지 않는다(그 페이지를 열어 두고 내보낼 때만)
  if (scope === 'all') return noTpl(S.doc.pages).filter((p) => !tplEd.has(p.id) || tplEd.has(cur.id))
  const set = scope === 'subtree' ? noTpl([cur, ...pageDescendants(cur.id)]) : [cur]
  return linked ? [...set, ...exportLinked(set)] : set
}
/** "링크된 페이지도 함께": set의 본문이 멘션(a[data-page]) · 페이지 링크 블록으로 가리키는 다른 페이지. 한 단계만이다 —
 *  더한 페이지가 다시 가리키는 페이지는 넣지 않는다(그 링크는 내보낼 때 글자로 남는다). 행 템플릿 · 템플릿 편집용 페이지는 뺀다.
 *  차례는 본문에서 처음 나온 차례. 대화상자의 미리 보기와 실제 내보내기가 같은 목록을 쓴다. */
function exportLinked(set) {
  const have = new Set(set.map((p) => p.id)), tplEd = tplEditIds(), out = []
  const add = (id) => {
    const q = id ? pageById(id) : null
    if (!q || have.has(q.id) || q.tpl || tplEd.has(q.id)) return
    have.add(q.id)
    out.push(q)
  }
  const d = INERT.createElement('div')
  const scan = (html) => { // mapBlockHtml에 넘기지만 같은 글을 돌려주므로 블록은 바뀌지 않는다
    if (html.includes('data-page')) { d.innerHTML = html; for (const a of d.querySelectorAll('a[data-page]')) add(a.getAttribute('data-page')) }
    return html
  }
  for (const p of set) {
    scan(richTitle(p)) // 제목 안 멘션(page-title.js)
    for (const b of p.blocks || []) {
      if (b.type === 'page') add(b.page)
      mapBlockHtml(b, scan) // 글 · 캡션 · 표의 칸(exportRelink가 링크를 바꾸는 자리와 같다)
    }
  }
  return out
}
/** 글 안의 멘션을 내보낼 링크로: link(id)가 주소를 주면 보통 링크, 아니면 제목 글자만 */
function exportRelink(html, link) {
  html = str(html)
  if (!html.includes('data-page')) return html
  const d = INERT.createElement('div')
  d.innerHTML = html
  for (const a of d.querySelectorAll('a[data-page]')) {
    const p = pageById(a.getAttribute('data-page')), href = p ? link(p.id) : null
    const text = p ? p.title || tt('제목 없음') : a.textContent
    if (!href) { a.replaceWith(text); continue }
    const n = INERT.createElement('a')
    n.setAttribute('href', href)
    n.textContent = text
    a.replaceWith(n)
  }
  return d.innerHTML
}
/** 모든 행·모든 속성(보기의 필터·숨김과 상관없이). 값은 다시 가져올 수 있는 모양으로. */
function exportCsvAll(dbp) {
  const props = dbp.db.props.filter((p) => p.type !== 'button') // 버튼에는 값이 없다
  const cell = (s) => (/[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s)
  const text = (r, p) => {
    const v = propVal(r, p), t = effType(p) // csvOf와 같은 규칙(수식·롤업은 결과 유형으로)
    if (t === 'checkbox') return v ? 'Yes' : 'No'
    if (t === 'date') return (p.type === 'date' && dateUnitOf(r, p) && dateUnitIso(dateUnitOf(r, p), dateRange(v).start)) || str(v).replace('/', ' → ') // 기간은 "시작 → 끝" (가져올 때 다시 기간으로 읽는다), 단위 날짜는 2027-W33 · 2027-06 · 2027-Q3 · 2026
    if (t === 'number') return v == null ? '' : String(v) + (p.type === 'rollup' && str(p.calc).startsWith('percent') ? '%' : '')
    if (t === 'files') return v.map((f) => (f.src.startsWith('asset:') ? f.name : f.src)).join(', ')
    return valText(r, p)
  }
  return [props.map((p) => cell(p.name)).join(','), ...dbRows(dbp).map((r) => props.map((p) => cell(text(r, p))).join(','))].join('\r\n')
}
/** Markdown용 블록 사본: 멘션·페이지 링크·이미지·데이터베이스를 파일 사이의 상대 경로로 바꿔 기존 변환기(blocksToMarkdown)에 넘긴다 */
function exportMdBlocks(p, ctx) {
  const para = (b, html) => ({ id: b.id, type: 'p', html, ...(b.indent ? { indent: b.indent } : {}) })
  const a = (href, text) => (href ? `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>` : escapeHtml(text))
  const out = []
  for (const b of refExpand(p.blocks)) { // 끼워 넣기는 비춘 내용으로(block-refs.js) — 그 안의 링크도 아래에서 바꾼다
    const c = { ...b }
    if (c.type === 'table' && Array.isArray(c.rows)) c.rows = c.rows.map((r) => (Array.isArray(r) ? r.slice() : r))
    mapBlockHtml(c, (s) => exportRelink(s, ctx.link)) // 글·캡션·표의 칸
    if (c.type === 'breadcrumb') { out.push(para(b, crumbTrail(p).map((q) => a(q === p ? null : ctx.link(q.id), q.title || tt('제목 없음'))).join(' / '))); continue } // 이동 경로는 그 페이지 기준으로
    if (c.type === 'image') {
      if (!c.src) continue
      if (c.src.startsWith('asset:')) { c.src = ctx.asset(c.src.slice(6)); if (!c.src) continue }
    } else if (MEDIA_TYPES.has(c.type) && str(c.src).startsWith('asset:')) {
      const rel = ctx.asset(c.src.slice(6), c.name) // 담긴 파일을 꺼내 상대 경로 링크로(빼고 내보낼 때는 이름만 남는다)
      if (rel) { if (!c.name) c.name = MEDIA_META[c.type].label; c.src = rel }
    } else if (c.type === 'page') {
      const q = pageById(c.page)
      out.push(para(b, q ? a(ctx.link(q.id), q.title || tt('제목 없음')) : tt('삭제된 페이지')))
      continue
    } else if (c.type === 'database') {
      const d = dbPageOf(c.db), href = d ? ctx.dbLink(d.id) : null
      if (href) { out.push(para(b, a(href, d.title || tt('데이터베이스')))); continue }
    }
    out.push(c)
  }
  return out
}
/** 태그 → 프런트매터(옵시디언과 같은 tags 목록). 태그가 없으면 '' */
function exportTagsYaml(p) {
  const tags = pageTags(p)
  if (!tags.length) return ''
  const item = (t) => '  - ' + (/^[\p{L}_][\p{L}\p{N}_/.-]*(?: [\p{L}\p{N}_/.-]+)*$/u.test(t) && !/^(true|false|null|yes|no|on|off)$/i.test(t) ? t : JSON.stringify(t))
  return '---\ntags:\n' + tags.map(item).join('\n') + '\n---\n\n'
}
function exportPageMd(p, ctx) {
  const head = exportTagsYaml(p) + '# ' + (richTitle(p) ? inlineMd(exportRelink(richTitle(p), (id) => (ctx && ctx.link ? ctx.link(id) : null))) : p.title || tt('제목 없음')) + '\n\n' // 서식 제목은 Markdown 서식 · 링크로
  if (p.db) return head + dbToMarkdown(p) + '\n'
  const dbp = isRowPage(p) ? dbPageOf(p.parent) : null // 행의 속성은 노션처럼 "이름: 값" 줄로
  // 파일 속성: 파일에 담긴 것은 zip 안의 파일로 꺼내 링크한다(이미지를 빼고 내보내면 이름만)
  const val = (q) => (q.type === 'files' ? fileList(p, q).map((f) => { const href = f.src.startsWith('asset:') ? (ctx && ctx.asset ? ctx.asset(f.src.slice(6), f.name) : null) : f.src; return href ? `[${f.name}](${href})` : f.name }).join(', ') : valText(p, q).replace(/\n/g, ' '))
  const props = dbp ? dbp.db.props.filter((q) => q.type !== 'title' && q.type !== 'button' && !isEmptyVal(p, q)).map((q) => `${q.name}: ${val(q)}`).join('\n') : ''
  mdRawTags = true
  try { return head + (props ? props + '\n\n' : '') + blocksToMarkdown(exportMdBlocks(p, ctx)) + '\n' } finally { mdRawTags = false }
}

// 읽기 전용 HTML: 편집기 없이 내용과 스타일만. 인쇄(PDF)도 같은 마크업을 쓴다. 클래스 이름(page-title, page-body,
// collection-content …)은 노션의 HTML 내보내기와 맞춰서, 다시 가져올 때 같은 변환기를 탄다.
/** 선 아이콘의 색: 글자 색 이름 → 글자 색 변수(밝은 · 어두운 화면 모두 exportCss 의 변수를 따른다) */
const exportIconCss = () => COLOR_NAMES.map((c) => '.xdoc svg.icon-svg[data-c=' + c + ']{color:var(--t-' + c + ')}').join('')
/** 제목 아래 태그 줄. data-tag는 다시 가져올 때 읽는다(import.js importReadHtml) */
const exportTagsHtml = (p) => (pageTags(p).length ? '<div class="page-tags">' + pageTags(p).map((t) => '<span class="tag" data-tag="' + escapeHtml(t) + '" data-c="' + tagColor(t) + '">' + escapeHtml(t) + '</span>').join('') + '</div>' : '')
const exportTagCss = () => '.xdoc .page-tags{display:flex;flex-wrap:wrap;gap:4px;margin:-10px 0 20px}.xdoc .page-tags .tag{border-radius:3px;padding:0 6px;font-size:.85em;line-height:1.6;background:var(--soft)}'
  + COLOR_NAMES.map((c) => '.xdoc .page-tags .tag[data-c=' + c + ']{background:var(--b-' + c + ')}').join('')
function exportCss() {
  const vars = (k) => COLOR_NAMES.map((c) => `--t-${c}:${PALETTE.t[c][k]};--b-${c}:${PALETTE.b[c][k]}`).join(';')
  return `.xdoc{--fg:#37352f;--muted:#787774;--pgi:${PI_HEX[''][0]};--line:#e3e2de;--soft:#f7f6f3;--bg:#fff;--accent:#0b6bcb;${vars(0)};margin:0;background:var(--bg);color:var(--fg);font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif;-webkit-text-size-adjust:100%}
@media screen and (prefers-color-scheme:dark){.xdoc:not(.print-root){--fg:#e3e2e0;--muted:#9b9a97;--pgi:${PI_HEX[''][1]};--line:#373737;--soft:#252525;--bg:#191919;--accent:#6aa9e9;${vars(1)}}}
.xdoc *{box-sizing:border-box}
.xdoc .xp{max-width:780px;margin:0 auto;padding:56px 28px 96px}
.xdoc .xcrumbs{font-size:13px;color:var(--muted);margin-bottom:22px}
.xdoc .xcrumbs a{color:inherit;text-decoration:none}.xdoc .xcrumbs a:hover{text-decoration:underline}
.xdoc .page-header-icon{font-size:56px;line-height:1.15;margin-bottom:4px}
.xdoc img.icon-img{width:1em;height:1em;object-fit:cover;border-radius:.15em;vertical-align:-.12em}
.xdoc svg.icon-svg{width:1em;height:1em;vertical-align:-.12em;color:var(--pgi)}
${exportIconCss()}
${exportTagCss()}
.xdoc .page-cover-image{display:block;width:100%;height:220px;object-fit:cover;border-radius:6px;margin-bottom:18px;break-inside:avoid}
.xdoc video,.xdoc audio{max-width:100%}
.xdoc .page-title{font-size:38px;line-height:1.2;margin:0 0 20px;font-weight:700}
.xdoc h1,.xdoc h2,.xdoc h3{line-height:1.3;margin:1.4em 0 .25em;font-weight:600;break-after:avoid}
.xdoc h1{font-size:1.85em}.xdoc h2{font-size:1.45em}.xdoc h3{font-size:1.2em}
.xdoc p{margin:.3em 0;min-height:1.65em;white-space:pre-wrap;word-break:break-word}
.xdoc a{color:var(--accent)}
.xdoc ul,.xdoc ol{margin:.15em 0;padding-left:1.6em}.xdoc li{margin:.15em 0;white-space:pre-wrap;word-break:break-word}
.xdoc ul.todo{list-style:none;padding-left:.2em}.xdoc ul.todo>li{position:relative;padding-left:1.6em}
.xdoc ul.todo>li>input{position:absolute;left:0;top:.38em;margin:0;width:1em;height:1em}
.xdoc ul.todo>li.done>span{color:var(--muted);text-decoration:line-through}
.xdoc .kids{margin-left:1.6em}
.xdoc blockquote{margin:.5em 0;padding:.1em 0 .1em 1em;border-left:3px solid var(--fg);white-space:pre-wrap}
.xdoc .callout{display:flex;gap:.7em;margin:.5em 0;padding:.9em 1em;border-radius:6px;background:var(--soft);break-inside:avoid}
.xdoc .callout>.icon{flex:none;font-size:1.2em;line-height:1.4}.xdoc .callout>div:last-child{flex:1;min-width:0}.xdoc .callout p:first-child{margin-top:0}
.xdoc details{margin:.2em 0}.xdoc summary{cursor:pointer;white-space:pre-wrap}.xdoc details>.kids{margin-left:1.1em}
.xdoc pre{margin:.6em 0;padding:1em 1.1em;border-radius:6px;background:var(--soft);overflow-x:auto;font:14px/1.55 ui-monospace,SFMono-Regular,Consolas,"D2Coding",monospace;tab-size:2;break-inside:avoid}
.xdoc code{font-family:ui-monospace,SFMono-Regular,Consolas,"D2Coding",monospace}
.xdoc :not(pre)>code{background:var(--soft);border-radius:4px;padding:.12em .35em;font-size:.88em;color:#c7254e}
.xdoc mark{background:#fbecaa;color:inherit;border-radius:2px}
.xdoc hr{border:0;border-top:1px solid var(--line);margin:1em 0}
.xdoc figure{margin:.8em 0;break-inside:avoid}.xdoc figure img{max-width:100%;height:auto;border-radius:4px;display:block}
.xdoc figcaption{font-size:.86em;color:var(--muted);margin-top:.35em}
.xdoc .plink a{color:inherit;font-weight:500;text-decoration:none;border-bottom:1px solid var(--line)}
.xdoc .xdb{margin:.8em 0;overflow-x:auto}.xdoc .xdb-title{font-weight:600;margin-bottom:.3em}
.xdoc table{border-collapse:collapse;font-size:.92em;width:100%}
.xdoc th,.xdoc td{border:1px solid var(--line);padding:.4em .65em;text-align:left;vertical-align:top}
.xdoc th{background:var(--soft);font-weight:500;color:var(--muted);white-space:nowrap}.xdoc tr{break-inside:avoid}
.xdoc table.properties{width:auto;margin:0 0 1.2em;font-size:.9em}.xdoc table.properties th,.xdoc table.properties td{border:0;padding:.2em 1.2em .2em 0;background:none}
.xdoc table.simple-table{width:auto;margin:.6em 0;font-size:1em}.xdoc table.simple-table th{color:inherit;font-weight:600;white-space:normal}.xdoc table.simple-table td,.xdoc table.simple-table th{min-width:5em;white-space:pre-wrap}
.xdoc .column-list{display:flex;gap:2.4em;align-items:flex-start}.xdoc .column{min-width:0;flex:1 1 0}
.xdoc details.toggle-heading>summary>h1,.xdoc details.toggle-heading>summary>h2,.xdoc details.toggle-heading>summary>h3{display:inline;margin:0}.xdoc details.toggle-heading>summary{margin:1.2em 0 .25em}
.xdoc nav.table_of_contents{display:flex;flex-direction:column;margin:.5em 0}.xdoc nav.table_of_contents a{color:var(--muted);padding:.12em 0}
.xdoc .xcrumb-block{font-size:.9em;color:var(--muted)}.xdoc .xcrumb-block a{color:inherit}
.xdoc .equation{text-align:center;margin:.8em 0;font-size:1.15em;overflow-x:auto;break-inside:avoid}.xdoc .tex-err{color:#c0392b}
@media (max-width:640px){.xdoc .column-list{flex-direction:column;gap:0}}
${COLOR_NAMES.map((c) => `.xdoc [data-color=${c}]{color:var(--t-${c})}.xdoc [data-color=${c}_bg]{background:var(--b-${c})}`).join('')}
.xdoc div[data-color$=_bg],.xdoc p[data-color$=_bg],.xdoc li[data-color$=_bg],.xdoc h1[data-color$=_bg],.xdoc h2[data-color$=_bg],.xdoc h3[data-color$=_bg]{border-radius:4px;padding-left:.3em;padding-right:.3em}
.xdoc .tk-comment{color:#708090}.xdoc .tk-keyword,.xdoc .tk-meta{color:#0077aa}.xdoc .tk-string,.xdoc .tk-attr,.xdoc .tk-builtin{color:#669900}.xdoc .tk-number,.xdoc .tk-literal,.xdoc .tk-property,.xdoc .tk-tag{color:#990055}.xdoc .tk-function,.xdoc .tk-type{color:#dd4a68}.xdoc .tk-variable{color:#ee9900}
@media print{.xdoc{background:#fff}.xdoc .xp{max-width:none;padding:0}.xdoc .xp+.xp{break-before:page}.xdoc .xcrumbs{display:none}.xdoc pre{white-space:pre-wrap;word-break:break-all}.xdoc a{color:inherit}}
@page{margin:18mm 16mm}`
}
/** 속성 값 하나 → HTML. 파일은 링크(파일에 담긴 것은 "이미지 포함"일 때 data: 주소로 함께), 관계형은 함께 내보내는 행으로 가는 링크. */
function exportValHtml(r, p, ctx) {
  if (p.type === 'files') return fileList(r, p).map((f) => {
    const own = f.src.startsWith('asset:'), href = own ? (ctx.images ? str(S.doc.assets[f.src.slice(6)]) : '') : /^https?:/i.test(f.src) || !/^[a-z][\w+.-]*:/i.test(f.src) ? f.src : ''
    const n = escapeHtml(f.name)
    return href ? `<a href="${escapeHtml(href)}"${own ? ` download="${n}"` : ''}>${n}</a>` : n
  }).join(', ')
  if (p.type === 'relation') return relRows(r, p).map((q) => { const href = ctx.link(q.id), t = escapeHtml(q.title || tt('제목 없음')); return href ? `<a href="${escapeHtml(href)}">${t}</a>` : t }).join(', ')
  return escapeHtml(valText(r, p))
}
function exportDbHtml(dbp, ctx, lk = '') {
  const view = activeView(dbp, lk), props = visibleProps(dbp, view).filter((p) => p.type !== 'button'), rows = viewRows(dbp, view, '')
  const td = (r, p) => {
    if (p.type !== 'title') return `<td>${exportValHtml(r, p, ctx)}</td>`
    const t = escapeHtml(valText(r, p))
    const href = ctx.link(r.id)
    return `<td class="cell-title">${href ? `<a href="${escapeHtml(href)}">${t || escapeHtml(tt('제목 없음'))}</a>` : t}</td>`
  }
  return `<table class="collection-content"><thead><tr>${props.map((p) => `<th>${escapeHtml(p.name)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${props.map((p) => td(r, p)).join('')}</tr>`).join('')}</tbody></table>`
}
/** 아이콘: 이모지는 글자로, 이미지 아이콘은 <img>(이미지를 빼고 내보낼 때는 fallback 글자), 선 아이콘은 <svg>.
 *  선 아이콘은 data-icon 에 값을 남겨 offidia 로 다시 가져올 때 그대로 살린다 */
function exportIcon(icon, fallback, ctx) {
  if (isPageIcon(icon)) {
    const c = pageIconOf(icon).color
    return pageIconSvg(icon, { attrs: 'class="icon-svg"' + (c ? ' data-c="' + c + '"' : '') + ' data-icon="' + escapeHtml(icon) + '"' }) || escapeHtml(fallback)
  }
  if (!isIconImg(icon)) return escapeHtml(icon || fallback)
  const src = str(icon).startsWith('asset:') && !ctx.images ? '' : safeSrc(resolveSrc(icon))
  return src ? `<img class="icon-img" src="${escapeHtml(src)}" alt="">` : escapeHtml(fallback)
}
/** 커버: 이미지만(단색·그라데이션 프리셋은 내보내지 않는다) */
function exportCover(p, ctx) {
  const c = str(p.cover)
  if (!c || c.startsWith('preset:') || (c.startsWith('asset:') && !ctx.images)) return ''
  const src = safeSrc(resolveSrc(c))
  return src ? `<img class="page-cover-image" src="${escapeHtml(src)}" alt="" style="object-position:center ${Number.isFinite(Number(p.coverPos)) ? Number(p.coverPos) : 50}%">` : ''
}
const exportNotionColor = (c) => c.replace(/_bg$/, '_background') // 노션식 클래스 이름: 다시 가져올 때 색으로 읽힌다
/** 글 안의 인라인 HTML → 내보낼 HTML: 멘션은 내보낸 페이지로 가는 링크, 색은 노션식 클래스, 수식은 MathML */
function exportInlineHtml(html, ctx) {
  return exportRelink(html, ctx.link).replace(/<span data-color="([a-z_]+)">/g, (m0, c) => `<span data-color="${c}" class="highlight-${exportNotionColor(c)}">`)
    .replace(/<span data-tex="([^"]*)">[^<]*<\/span>/g, (m0, t) => `<span class="imath" data-tex="${t}">${texToMathML(htmlToText(t), false)}</span>`) // 글 안의 수식은 MathML로
}
function exportBlocksHtml(blocks, ctx) {
  // 들여쓰기 → 나무: 더 깊이 들여쓴 뒤따르는 블록이 자식
  const root = { kids: [] }, stack = [{ ind: -1, node: root }]
  for (const b of blocks) {
    const ind = indentOf(b)
    while (stack.length > 1 && stack[stack.length - 1].ind >= ind) stack.pop()
    const node = { b, kids: [] }
    stack[stack.length - 1].node.kids.push(node)
    stack.push({ ind, node })
  }
  const nc = exportNotionColor
  const inline = (html) => exportInlineHtml(html, ctx)
  const anchors = blocks.some((b) => b.type === 'toc') // 목차가 있으면 제목에 닻(id)을 단다
  const col = (b, cls = '') => { const c = [cls, b.color ? 'block-color-' + nc(b.color) : ''].filter(Boolean).join(' '); return (b.color ? ` data-color="${b.color}"` : '') + (c ? ` class="${c}"` : '') }
  const kids = (n) => (n.kids.length ? `<div class="kids">${list(n.kids)}</div>` : '')
  const item = (n) => {
    const b = n.b, sub = n.kids.length ? list(n.kids) : ''
    if (b.type === 'todo') return `<li${col(b, b.checked ? 'done' : '')}><input type="checkbox" disabled${b.checked ? ' checked' : ''}><span>${inline(b.html)}</span>${sub}</li>`
    return `<li${col(b)}>${inline(b.html)}${sub}</li>`
  }
  function list(nodes) {
    let out = ''
    for (let i = 0; i < nodes.length; i++) {
      const t = nodes[i].b.type
      if (t !== 'bullet' && t !== 'number' && t !== 'todo') { out += one(nodes[i]); continue }
      let j = i
      while (j < nodes.length && nodes[j].b.type === t) j++
      const tag = t === 'number' ? 'ol' : 'ul'
      out += `<${tag}${t === 'todo' ? ' class="todo"' : ''}>${nodes.slice(i, j).map(item).join('')}</${tag}>`
      i = j - 1
    }
    return out
  }
  function one(n) {
    const b = n.b
    switch (b.type) {
      case 'h1': case 'h2': case 'h3': {
        const hd = `<${b.type}${anchors ? ` id="b-${escapeHtml(b.id)}"` : ''}${col(b)}>${inline(b.html)}</${b.type}>`
        return b.toggle ? `<details class="toggle-heading"${b.open || ctx.openAll ? ' open' : ''}><summary>${hd}</summary>${kids(n)}</details>` : hd + kids(n) // 토글 제목
      }
      case 'table': { // 단순 표: 머리글 행·열은 <th>, 칸 색은 data-color
        const rows = Array.isArray(b.rows) ? b.rows : []
        const cell = (c, y, x) => { const t = (b.hrow && y === 0) || (b.hcol && x === 0) ? 'th' : 'td', bg = validColor(((b.bg || [])[y] || [])[x]); return `<${t}${bg ? ` data-color="${bg}"` : ''}>${inline(c)}</${t}>` }
        return `<table${col(b, 'simple-table')}><tbody>${rows.map((r, y) => `<tr>${r.map((c, x) => cell(c, y, x)).join('')}</tr>`).join('')}</tbody></table>` + kids(n)
      }
      case 'columns': return `<div class="column-list">${n.kids.map((k) => (k.b.type === 'column' ? `<div class="column" style="flex:${Number(k.b.w) > 0 ? Number(k.b.w) : 1} 1 0">${list(k.kids)}</div>` : one(k))).join('')}</div>` // 다단
      case 'column': return list(n.kids)
      case 'toc': {
        const es = tocEntries(blocks), top = Math.min(3, ...es.map((e) => e.level))
        return (es.length ? `<nav class="table_of_contents">${es.map((e) => `<a href="#b-${escapeHtml(e.id)}" style="margin-left:${(e.level - top) * 1.4}em">${escapeHtml(e.text)}</a>`).join('')}</nav>` : '') + kids(n)
      }
      case 'breadcrumb': {
        const trail = ctx.page ? crumbTrail(ctx.page) : []
        return (trail.length ? `<p class="xcrumb-block">${trail.map((q) => { const href = ctx.link(q.id), t = escapeHtml(`${iconText(q.icon, q.db ? '🗂️' : '📄')} ${q.title || tt('제목 없음')}`); return href && q !== ctx.page ? `<a href="${escapeHtml(href)}">${t}</a>` : t }).join(' / ')}</p>` : '') + kids(n)
      }
      case 'equation': return (b.tex ? `<div class="equation" data-tex="${escapeHtml(b.tex)}">${texToMathML(b.tex, true)}</div>` : '') + kids(n)
      case 'quote': return `<blockquote${col(b)}>${inline(b.html)}${kids(n)}</blockquote>`
      case 'callout': return `<div${col(b, 'callout')}><div class="icon">${exportIcon(b.icon, '💡', ctx)}</div><div><p>${inline(b.html)}</p>${kids(n)}</div></div>`
      case 'toggle': return `<details${col(b)}${b.open || ctx.openAll ? ' open' : ''}><summary>${inline(b.html)}</summary>${kids(n)}</details>`
      case 'code': return `<pre${col(b)}${b.wrap ? ' style="white-space:pre-wrap"' : ''}><code${b.lang ? ` class="language-${escapeHtml(b.lang)}"` : ''}>${hlHtml(b.text || '', b.lang).replace(/<br>$/, '\n')}</code></pre>` + (b.caption ? `<p class="code-cap"><small>${inline(b.caption)}</small></p>` : '') + kids(n)
      case 'divider': return '<hr>' + kids(n)
      case 'image': {
        const asset = str(b.src).startsWith('asset:'), src = asset && !ctx.images ? '' : resolveSrc(b.src)
        if (!src) return kids(n)
        return `<figure${b.align ? ` style="text-align:${b.align}"` : ''}><img src="${escapeHtml(src)}" alt="${escapeHtml(htmlToText(b.caption))}"${imageExportAttrs(b)}>${b.caption ? `<figcaption>${inline(b.caption)}</figcaption>` : ''}</figure>` + kids(n)
      }
      case 'page': {
        const q = pageById(b.page), href = q ? ctx.link(q.id) : null
        const text = escapeHtml(q ? `${iconText(q.icon, q.db ? '🗂️' : '📄')} ${q.title || tt('제목 없음')}` : '⚠️ ' + tt('삭제된 페이지'))
        return `<p class="plink">${href ? `<a href="${escapeHtml(href)}">${text}</a>` : text}</p>` + kids(n)
      }
      case 'database': {
        const d = blockDb(b) // 링크된 보기는 지금 탭의 원본
        if (!d) return kids(n)
        const href = ctx.link(d.id), title = escapeHtml(d.title || '')
        return `<div class="xdb">${title ? `<div class="xdb-title">${href ? `<a href="${escapeHtml(href)}">${title}</a>` : title}</div>` : ''}${exportDbHtml(d, ctx, Array.isArray(b.views) ? b.id : '')}</div>` + kids(n)
      }
      case 'synced': return list(n.kids) // 동기화 블록: 머리 줄은 빼고 내용만
      case 'video': case 'audio': case 'file': case 'pdf': {
        // 파일에 담긴 미디어: "이미지 포함"이면 data: 주소로 함께 담는다(아니면 이름만)
        const data = ctx.images && str(b.src).startsWith('asset:') ? S.doc.assets[b.src.slice(6)] : ''
        return `<div${col(b)}>${mediaHtml(data ? { ...b, src: data, name: b.name || MEDIA_META[b.type].label } : b)}</div>` + kids(n)
      }
      default:
        // 다른 곳에서 더해진 블록 종류는 클립보드용 변환기(blocksToHtml)에 맡긴다
        if (KNOWN_TYPES.has(b.type) && !TEXT_TYPES.has(b.type)) return `<div${col(b)}>${blocksToHtml([{ ...b, indent: 0 }])}</div>` + kids(n)
        return `<p${col(b)}>${inline(b.html)}</p>` + kids(n)
    }
  }
  return list(root.kids)
}
/** 페이지 하나 → <article>. ctx: { link(id) → 주소|null, images, openAll(토글 모두 펼침), crumbs } */
function exportPageHtml(p, ctx) {
  const trail = ctx.crumbs ? ancestors(p).map((q) => { const href = ctx.link(q.id); return href ? `<a href="${escapeHtml(href)}">${escapeHtml(q.title || tt('제목 없음'))}</a>` : '' }).filter(Boolean) : []
  const dbp = isRowPage(p) ? dbPageOf(p.parent) : null
  const props = dbp ? dbp.db.props.filter((q) => q.type !== 'title' && q.type !== 'button' && !isEmptyVal(p, q)) : []
  return `<article class="xp" id="x-${escapeHtml(p.id)}">${trail.length ? `<nav class="xcrumbs">${trail.join(' / ')}</nav>` : ''}<header>`
    + exportCover(p, ctx)
    + (p.icon ? `<div class="page-header-icon"><span class="icon">${exportIcon(p.icon, '', ctx)}</span></div>` : '')
    + `<h1 class="page-title">${richTitle(p) ? exportInlineHtml(richTitle(p), ctx) : escapeHtml(p.title || tt('제목 없음'))}</h1>` // 서식 제목(page-title.js)
    + exportTagsHtml(p)
    + (props.length ? `<table class="properties"><tbody>${props.map((q) => `<tr><th>${escapeHtml(q.name)}</th><td>${exportValHtml(p, q, ctx)}</td></tr>`).join('')}</tbody></table>` : '')
    + `</header><div class="page-body">${p.db ? exportDbHtml(p, ctx) : exportBlocksHtml(refExpand(p.blocks), { ...ctx, page: p })}</div></article>`
}
function exportHtmlDoc(title, body) {
  return `<!DOCTYPE html>\n<html lang="${UI_LANG}">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="generator" content="offidia export">\n<title>${escapeHtml(title)}</title>\n<style>\n${exportCss()}\n</style>\n</head>\n<body class="xdoc">\n${body}\n</body>\n</html>\n`
}
/** 내보낼 파일 목록 [{ name: '폴더/파일', data: 문자열 | Uint8Array }] (offidia 문서 · Markdown · HTML) */
function exportBuild(o) {
  if (o.format === 'offidia') { const f = exportDocFile(o); return [{ name: f.name, data: docOutText(f.out) }] } // 큰 문서는 글 하나가 될 수 없다: 내려받기는 runExport가 Blob으로
  const cur = exportRoot(o), set = exportSet(o.scope, cur, o.linked)
  const csvOnly = new Set() // "이 페이지"만 낼 때: 이 페이지에 놓인 데이터베이스는 CSV만 곁들인다
  if (o.scope === 'page' && o.csv) for (const b of cur.blocks) { const d = b.type === 'database' ? dbPageOf(b.db) : null; if (d && !set.includes(d)) { set.push(d); csvOnly.add(d.id) } }
  const ids = new Set(set.map((p) => p.id))
  const path = new Map(), stem = new Map(), taken = new Set()
  const place = (p, dir) => {
    const base = exportName(p.title)
    let name = base, n = 1
    while (taken.has((dir + name).toLowerCase())) name = `${base} (${++n})`
    taken.add((dir + name).toLowerCase())
    stem.set(p.id, dir + name)
    path.set(p.id, dir + name + (p.db && (csvOnly.has(p.id) || (o.csv && o.format === 'md')) ? '.csv' : '.' + o.format))
    for (const c of set) if (c.parent === p.id) place(c, dir + name + '/')
  }
  for (const p of set) if (!p.parent || !ids.has(p.parent)) place(p, '')
  const files = [], seen = new Set()
  const add = (name, data) => { if (!seen.has(name)) { seen.add(name); files.push({ name, data }) } }
  for (const p of set) {
    const me = path.get(p.id)
    const ctx = {
      images: o.images, crumbs: true,
      link: (id) => (path.has(id) ? relPath(me, path.get(id)) : null),
      dbLink: (id) => (path.has(id) && path.get(id).endsWith('.csv') ? relPath(me, path.get(id)) : null),
      asset: (key, file) => {
        const d = o.images ? dataUrlBytes(S.doc.assets[key]) : null
        if (!d) return null
        const fx = extOf(file) // 미디어 파일은 원래 이름의 확장자를 따른다
        const name = `${stem.get(p.id)}/${key.replace(/[^\w.-]+/g, '_')}.${d.ext === 'bin' && /^[a-z0-9]{1,8}$/.test(fx) ? fx : d.ext}`
        add(name, d.bytes)
        return relPath(me, name)
      },
    }
    if (p.db && me.endsWith('.csv')) { add(me, '﻿' + exportCsvAll(p)); continue }
    if (o.format === 'md') { add(me, exportPageMd(p, ctx)); continue }
    add(me, exportHtmlDoc(p.title || tt('제목 없음'), exportPageHtml(p, ctx)))
    if (p.db && o.csv) add(stem.get(p.id) + '.csv', '﻿' + exportCsvAll(p))
  }
  return files
}
// ---- offidia 문서로: 고른 페이지만 담은 HTML 파일 하나(앱 + 문서) ----------------------------------------------------
// 지금 보는 화면 그대로 열리고(받은 쪽에서도 보기 모드로 시작한다), 다시 편집하거나 다른 offidia 문서로 가져올 수 있다. zip이 아니다.
// 새 문서를 쓰는 길은 문서 나누기(doc-split.js)와 같다: 셸은 pristineShell, 정리는 offidiaSubset — 담지 않은 페이지로 가는 멘션 · 링크는
// 글자, 하위 페이지 줄은 뺀다, 대상 데이터베이스를 담지 않은 관계형은 이어진 행 제목을 적은 텍스트. 새 docId라 이 문서의 임시본과 섞이지 않는다.
// 휴지통 · 버전 기록은 담지 않는다.
/** 담을 페이지: set + 그 페이지에 놓인 데이터베이스(링크된 보기의 원본까지)와 데이터베이스 안(행 · 행 템플릿 · 행의 하위 페이지).
 *  행만 담기고 그 데이터베이스가 빠지면 데이터베이스는 자리 표시(속성 · 보기만)로 둔다 — 행의 속성이 보이게. → { ids, stubs } */
function exportDocIds(set) {
  const ids = new Set(), dbs = new Set(), stubs = new Set(), todo = []
  const add = (p) => { if (p && !ids.has(p.id)) { ids.add(p.id); todo.push(p) } }
  const addDb = (id) => {
    const d = dbPageOf(id)
    if (!d || dbs.has(d.id)) return
    dbs.add(d.id)
    add(d)
    for (const q of pageDescendants(d.id)) add(q)
  }
  for (const p of set) add(p)
  while (todo.length) {
    const p = todo.pop()
    if (p.db) addDb(p.id)
    for (const b of p.blocks || []) if (b.type === 'database') {
      addDb(b.db)
      if (Array.isArray(b.views)) for (const v of b.views) if (isObj(v) && v.db) addDb(v.db)
    }
  }
  for (const id of ids) { const p = pageById(id); if (isRowPage(p) && !ids.has(p.parent)) stubs.add(p.parent) }
  return { ids, stubs }
}
/** offidia 문서로 내보낼 문서(정리한 문서 객체). 제목 · 첫 페이지는 기준 페이지, 전체 작업 공간이면 이 문서의 것(페이지 템플릿까지) */
function exportDoc(o) {
  const root = exportRoot(o), all = o.scope === 'all'
  const { ids, stubs } = exportDocIds(exportSet(o.scope, root, o.linked))
  for (const id of stubs) ids.add(id)
  const pages = S.doc.pages.map((p) => (stubs.has(p.id) ? splitStubPage(p, 'up', null) : p)) // 이름은 담지 않는 페이지 것도 쓴다(관계형 → 글자)
  const sub = offidiaSubset({ ...S.doc, docId: uuid(), title: all ? S.doc.title : root.title || tt('제목 없음'), home: all ? S.doc.home : root.id, modified: nowIso(), pages },
    ids, { emojis: true, templates: all }, { skipped: [] })
  const icon = str(S.doc.icon), key = icon.startsWith('asset:') ? icon.slice(6) : '' // 문서 아이콘으로 올린 그림은 offidiaSubset이 세지 않는다
  if (key && S.doc.assets[key]) sub.assets[key] = S.doc.assets[key]
  return sub
}
/** → { name: '제목.html', out: docOut(글 · Blob은 docOutText · docOutData로), doc } */
function exportDocFile(o) {
  const doc = exportDoc(o)
  return { name: fileSafe(doc.title) + '.html', out: docOut(pristineShell(), doc, plgUsedIn(doc)), doc } // 플러그인은 담는 페이지가 쓰는 것만(plugins-core.js)
}

/** PDF: 인쇄용 사본을 만들어 브라우저 인쇄 창을 연다. 화면의 앱은 인쇄에서 빠지고 사본만 찍힌다(하위 페이지는 새 쪽에서 이어진다). */
let printRoot = null
function endPrint() {
  if (!printRoot) return
  document.title = printRoot.dataset.title
  printRoot.remove()
  printRoot = null
  document.body.classList.remove('x-printing')
}
async function exportPdf(o) {
  endPrint()
  await pageIconsReady()
  const root = exportRoot(o), set = exportSet(o.scope, root, o.linked), ids = new Set(set.map((p) => p.id))
  const ctx = { images: o.images, openAll: true, link: (id) => (ids.has(id) ? '#x-' + encodeURIComponent(id) : null) }
  printRoot = h('div', { class: 'xdoc print-root', 'data-transient': true, dataset: { title: document.title } })
  printRoot.innerHTML = `<style>${exportCss()}</style>` + set.map((p) => exportPageHtml(p, ctx)).join('')
  document.body.append(printRoot)
  document.body.classList.add('x-printing')
  await Promise.all($$('img', printRoot).map((img) => img.decode().catch(() => {})))
  if (!printRoot) return
  document.title = o.scope === 'all' ? S.doc.title : root.title || tt('제목 없음') // "PDF로 저장"의 기본 파일 이름
  window.addEventListener('afterprint', endPrint, { once: true })
  window.print()
}
async function runExport(o) {
  o = exportOpts(o)
  try {
    if (o.format === 'pdf') { await exportPdf(o); return }
    if (o.format === 'offidia') {
      const f = exportDocFile(o)
      saveText(f.name, await docOutData(f.out), 'text/html')
      toast(tt('{name} 파일로 내보냈습니다', { name: f.name }))
      return
    }
    await pageIconsReady() // 선 아이콘의 SVG 글을 쓰려면 묶음이 풀려 있어야 한다
    const files = exportBuild(o)
    if (files.length === 1) {
      const f = files[0], ext = f.name.split('.').pop()
      saveText(f.name.split('/').pop(), f.data, ext === 'html' ? 'text/html' : ext === 'csv' ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8')
      toast(tt('{name} 파일로 내보냈습니다', { name: f.name.split('/').pop() }))
      return
    }
    const name = fileSafe(o.scope === 'all' ? S.doc.title : exportRoot(o).title || tt('제목 없음')) + '.zip'
    saveText(name, await zipBuild(files), 'application/zip')
    toast(tt('파일 {n}개를 {name}으로 내보냈습니다', { n: files.length, name }))
  } catch (err) { toast(tt('내보내지 못했습니다: {error}', { error: err && err.message ? err.message : err }), 6000) }
}
/** 내보내기 대화상자. pageId를 주면(사이드바 페이지 메뉴) 그 페이지를 기준으로 하고, 범위는 그 페이지 · 하위 페이지 포함만 고른다. */
function openExportDialog(pageId) {
  const one = typeof pageId === 'string' && pageById(pageId) ? pageId : null
  const saved = lsGet(EXPORT_KEY, {}), cur = one ? pageById(one) : curPage()
  const pick = (list, val) => { const s = h('select', null, list.map(([v, l]) => h('option', { value: v }, l))); s.value = list.some(([v]) => v === val) ? val : list[0][0]; return s }
  const format = pick([['offidia', tt('offidia 문서 (HTML 파일 하나)')], ['md', tt('Markdown 및 CSV')], ['html', tt('HTML (읽기 전용)')], ['pdf', tt('PDF (인쇄)')]], saved.format)
  const scope = pick([['page', tt('이 페이지 — {title}', { title: cur.title || tt('제목 없음') })], ['subtree', tt('하위 페이지 포함 ({n}쪽)', { n: pageDescendants(cur.id).length + 1 })],
    !one && ['all', tt('전체 작업 공간 ({n}쪽)', { n: S.doc.pages.length })]].filter(Boolean), saved.scope)
  const images = h('input', { type: 'checkbox' }), csv = h('input', { type: 'checkbox' })
  images.checked = saved.images !== false
  // 링크된 페이지도 함께: 켜면 함께 나갈 페이지를 바로 아래에 보인다(범위를 바꾸면 다시 센다)
  const linked = h('input', { type: 'checkbox' }), linkedHint = h('small', { class: 'x-hint' })
  let wantLinked = !!saved.linked, linkedList = []
  const linkedRow = h('label', { class: 'x-row x-linked-row' }, h('span', null, tt('링크된 페이지도 함께'), linkedHint), linked)
  const linkedBox = h('div', { class: 'x-linked' })
  const syncLinked = () => {
    const all = scope.value === 'all'
    linkedList = all ? [] : exportLinked(exportSet(scope.value, cur))
    linkedRow.hidden = all
    linked.disabled = !linkedList.length
    linked.checked = wantLinked && !!linkedList.length
    linkedHint.textContent = linkedList.length ? tt('+{n}쪽', { n: linkedList.length }) : tt('없음')
    linkedBox.hidden = all || !linked.checked
    if (linkedBox.hidden) { linkedBox.textContent = ''; return }
    linkedBox.replaceChildren(
      h('div', { class: 'x-linked-list' }, linkedList.map((p) => {
        const path = ancestors(p).map((q) => q.title || tt('제목 없음')).join(' / ')
        return h('div', { class: 'x-linked-item', dataset: { id: p.id } }, h('span', { class: 'ic' }, pageIcon(p)), h('span', { class: 'tt' }, p.title || tt('제목 없음')), path ? h('small', null, path) : null)
      })),
      h('p', { class: 'x-note' }, tt('본문의 멘션과 페이지 링크로 이어진 페이지를 한 단계까지 담습니다. 그 페이지에서 다시 링크한 페이지는 글자로 남습니다.')))
  }
  linked.addEventListener('change', () => { wantLinked = linked.checked; syncLinked() })
  scope.addEventListener('change', syncLinked)
  syncLinked()
  const csvOn = { md: saved.csvMd !== false, html: !!saved.csvHtml }
  const imagesRow = h('label', { class: 'x-row' }, h('span', null, tt('이미지 포함')), images)
  const csvRow = h('label', { class: 'x-row' }, h('span', null, tt('데이터베이스는 CSV로')), csv)
  const note = h('p', { class: 'x-note' })
  const sync = () => {
    const f = format.value
    imagesRow.hidden = f === 'offidia' // offidia 문서는 그림까지 문서 그대로
    csvRow.hidden = f === 'pdf' || f === 'offidia'
    csv.checked = !!csvOn[f]
    note.textContent = f === 'offidia' ? tt('지금 화면 그대로 열리는 offidia 파일 하나로 받습니다. 고른 페이지와 그 안의 데이터베이스만 담기고, 받은 사람도 브라우저로 열어 보거나 편집할 수 있습니다. 담지 않은 페이지로 가는 링크는 글자로 남습니다.')
      : f === 'md' ? tt('한 페이지는 .md 파일 하나로, 여러 페이지나 이미지·CSV가 있으면 폴더 구조를 담은 zip으로 받습니다. 페이지 사이의 링크는 상대 경로가 됩니다.')
        : f === 'html' ? tt('편집기 없이 내용과 스타일만 담은 HTML입니다(이미지는 파일 안에 내장). 여러 페이지는 zip으로 받습니다. 화면 그대로 파일 하나에 담으려면 “offidia 문서”를 고르세요.')
          : tt('브라우저의 인쇄 창이 열립니다. 대상에서 “PDF로 저장”을 고르세요. 하위 페이지는 새 쪽에서 이어 붙이고, 접힌 토글은 펼쳐서 찍습니다.')
  }
  format.addEventListener('change', sync)
  csv.addEventListener('change', () => { csvOn[format.value] = csv.checked })
  sync()
  const body = h('div', { class: 'x-form' },
    h('label', { class: 'x-row' }, h('span', null, tt('형식')), format),
    h('label', { class: 'x-row' }, h('span', null, tt('범위', null, 'scope')), scope),
    linkedRow, linkedBox,
    imagesRow, csvRow, note)
  modal({ title: tt('내보내기'), body, actions: [{ label: tt('취소') }, { label: tt('내보내기'), primary: true, run: () => {
    // 페이지 메뉴에서 고른 범위는 문서 메뉴의 "전체 작업 공간" 기억을 덮지 않는다
    lsSet(EXPORT_KEY, { format: format.value, scope: one && saved.scope === 'all' ? 'all' : scope.value, images: images.checked, csvMd: csvOn.md, csvHtml: csvOn.html, linked: wantLinked })
    return { format: format.value, scope: scope.value, images: images.checked, csv: !!csvOn[format.value], page: cur.id, linked: scope.value !== 'all' && linked.checked }
  } }] }).then((o) => { if (o) runExport(o) })
}

