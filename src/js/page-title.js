// ---- 제목의 서식 · 멘션 · 링크 (이슈 #19) ------------------------------------------------------
// 모델: 제목은 늘 p.title(일반 글자 한 줄)이다. 사이드바 · 이동 경로 · 검색 · 정렬 · 필터 · 수식 · CSV · AI 도구는 모두 이것만 읽는다.
// 서식(굵게 · 기울임 · 코드 · 색 …) · 페이지/날짜/사람 멘션 · 링크 · 인라인 수식이 있을 때만 p.titleHtml을 더 둔다.
// titleHtml은 본문 블록과 같은 인라인 HTML이고 같은 정화(sanitizeInline)를 거친다. 서식이 없어지면 필드를 지운다.
//  - 규칙: titleHtml의 글자(titlePlainOf) = title. 제목을 일반 글자로 바꾸는 곳(사이드바 이름 바꾸기 · DB 칸 · AI · CSV · 버튼 ·
//    예전 버전 앱)은 titleHtml을 모른 채 title만 바꾼다. 둘이 어긋나면 일반 글자로 고친 것이 이긴다(richTitle은 ''를 주고,
//    refreshRichTitles가 titleHtml을 지운다). 그래서 그런 곳을 하나하나 고치지 않아도 틀린 글자를 보여 주지 않는다.
//  - 멘션한 페이지 · 사람의 이름이 바뀌면 멘션 글자와 title을 함께 고친다(refreshRichTitles — 변경 훅). 제목 안 멘션의 글자는
//    그 페이지의 제목이고, 그 제목에도 멘션이 있으면 펼친다. 서로를 가리키는 고리는 멘션을 뺀 글자로 끊는다(늘어나지 않게).
//  - 데이터베이스 페이지의 제목은 서식 없이 둔다(인라인 데이터베이스의 이름 칸이 글자 입력이다).
const TITLE_PLAIN = new Map() // titleHtml → 글자(같은 제목을 여러 번 그린다)
/** 제목 HTML의 글자(한 줄: 줄바꿈 · <br>은 빈칸) */
function titlePlainOf(html) {
  html = str(html)
  let t = TITLE_PLAIN.get(html)
  if (t !== undefined) return t
  const d = INERT.createElement('div')
  d.innerHTML = html
  for (const br of d.querySelectorAll('br')) br.replaceWith(' ')
  t = d.textContent.replace(/\u200b/g, '').replace(/\r?\n/g, ' ')
  if (TITLE_PLAIN.size > 2000) TITLE_PLAIN.clear()
  TITLE_PLAIN.set(html, t)
  return t
}
/** 요소가 하나라도 있어야 서식 제목이다(글자와 &amp; 같은 문자 참조뿐이면 일반 제목) */
const titleHasMarkup = (html) => /<[a-z]/i.test(str(html))
/** 규칙을 지키는 서식 제목(저장된 HTML) 또는 '' */
function richTitle(p) {
  const html = p && !p.db && typeof p.titleHtml === 'string' ? p.titleHtml : ''
  return html && titlePlainOf(html) === str(p.title) ? html : ''
}
/** 편집기 · 가져오기에서 온 HTML로 제목을 정한다: 정화 · 한 줄 · title도 함께. 서식이 없으면 titleHtml을 지운다. */
function setTitleHtml(p, html) {
  const clean = sanitizeInline(str(html).replace(/<br\s*\/?>/gi, ' ').replace(/\r?\n/g, ' '))
  p.title = titlePlainOf(clean)
  if (titleHasMarkup(clean) && !p.db) p.titleHtml = clean
  else delete p.titleHtml
}
/** 불러올 때(normalizeDoc · normalizeExtras): 규칙을 지키면 정화해 두고, 아니면 버린다 */
function normalizeTitleHtml(page) {
  if (!('titleHtml' in page)) return
  const raw = page.titleHtml
  if (typeof raw !== 'string' || !raw || page.db || titlePlainOf(raw) !== str(page.title)) { delete page.titleHtml; return }
  setTitleHtml(page, raw)
}
/** 페이지 id를 옮기는 곳(가져와 합치기 · 복제 · 템플릿 · 골라 가져오기): fn(html) → 새 html. 규칙이 깨진 서식은 버린다. */
function mapTitleHtml(p, fn) {
  if (!p || !('titleHtml' in p)) return p
  const html = richTitle(p)
  if (!html) { delete p.titleHtml; return p }
  const v = fn(html)
  if (typeof v === 'string' && v !== html) setTitleHtml(p, v)
  return p
}
/** 틀 안에 제목을 넣는다(서식은 그대로). tpl: 이름 자리에 \u0001을 넣은 글 — tt('{name} (사본)', { name: '\u0001' }) */
function setTitleInto(dst, src, tpl) {
  const html = richTitle(src), i = tpl.indexOf('\u0001')
  if (!html || i < 0) { dst.title = i < 0 ? tpl : tpl.slice(0, i) + (src.title || tt('제목 없음')) + tpl.slice(i + 1); delete dst.titleHtml; return }
  setTitleHtml(dst, escapeHtml(tpl.slice(0, i)) + html + escapeHtml(tpl.slice(i + 1)))
}

/** 메뉴(멘션 · 이모지 · 사람)가 글을 넣을 자리가 아직 있는가: 블록 id 또는 'title'(지금 페이지의 제목) */
const editTargetOk = (id) => (id === 'title' ? !!curPage() : !!blockById(id))

// ---- 멘션 글자 새로 고침 -------------------------------------------------------------------
/** 멘션을 뺀 제목 글자(서로를 가리키는 고리를 끊을 때) */
function bareTitleText(t) {
  const html = richTitle(t)
  if (!html) return str(t.title).trim()
  const d = INERT.createElement('div')
  d.innerHTML = html
  for (const a of d.querySelectorAll('a[data-page]:not([data-block])')) a.remove()
  return titlePlainOf(d.innerHTML).trim()
}
/** 제목 안 페이지 멘션의 글자: 그 페이지의 지금 제목(그 제목의 멘션도 펼친다). seen: 펼치는 중인 페이지들 */
function titleMentionText(t, seen) {
  if (seen.has(t.id)) return bareTitleText(t) || tt('제목 없음')
  const html = richTitle(t)
  if (!html || !html.includes('data-page')) return t.title || tt('제목 없음')
  return titlePlainOf(liveTitleHtml(t, html, new Set(seen).add(t.id))) || tt('제목 없음')
}
/** html의 멘션 글자를 지금 이름으로: 페이지 제목 · 사람 이름 · 날짜(온전한 날짜 글자) */
function liveTitleHtml(p, html, seen) {
  const d = INERT.createElement('div')
  d.innerHTML = html
  for (const a of d.querySelectorAll('a[data-page]:not([data-block])')) {
    const t = pageById(a.getAttribute('data-page'))
    if (!t || t.id === p.id) continue // 없는 페이지는 마지막 이름 그대로, 자기 자신도 그대로(고칠 때마다 길어진다)
    const s = titleMentionText(t, seen)
    if (a.textContent !== s) a.textContent = s
  }
  for (const s of d.querySelectorAll('span[data-person]')) {
    const q = personById(s.getAttribute('data-person'))
    const l = q ? '@' + personLabel(q) : ''
    if (l && s.textContent !== l) s.textContent = l
  }
  for (const el of d.querySelectorAll('time[data-date]')) {
    const iso = validDateAttr(el.getAttribute('data-date'))
    if (iso && el.textContent !== fmtDate(iso)) el.textContent = fmtDate(iso)
  }
  return d.innerHTML
}
/** 문서가 바뀔 때마다(변경 훅): 일반 글자로 고친 제목의 서식은 버리고, 멘션 글자는 지금 이름으로. 바꿨으면 true */
function refreshRichTitles() {
  if (!S.doc) return false
  let changed = false
  for (const p of S.doc.pages) {
    if (!('titleHtml' in p)) continue
    const html = richTitle(p)
    if (!html) { delete p.titleHtml; changed = true; continue }
    if (!/data-(page|person|date)=/.test(html)) continue
    const next = liveTitleHtml(p, html, new Set([p.id]))
    if (next !== html) { p.titleHtml = next; p.title = titlePlainOf(next); changed = true }
  }
  return changed
}
changeHooks.push(refreshRichTitles)

// ---- 그리기 -----------------------------------------------------------------------------
/** 인라인 HTML을 담은 el을 꾸민다(멘션 · 수식 · 날짜 · 사람). 본문 블록의 글과 같다. */
function decorateInline(el, edit) {
  if (el.querySelector('a[data-page]')) decorateMentions(el, edit)
  if (el.querySelector('span[data-tex]')) decorateMath(el, edit)
  if (el.querySelector('time[data-date]')) decorateDates(el, edit)
  if (el.querySelector('span[data-person]')) decoratePeople(el, edit)
}
/** 제목을 el에 그린다: 서식 제목이면 정화한 HTML을 꾸며서, 아니면 글자 */
function fillTitle(el, p, edit = false) {
  const html = richTitle(p)
  if (!html) { el.textContent = (p && p.title) || ''; return }
  el.innerHTML = sanitizeInline(html)
  decorateInline(el, edit)
}
/** 표 · 목록 · 카드에 보일 제목: 서식 제목이면 꾸민 노드, 아니면 글자.
 *  links: false면 멘션 · 링크를 누를 수 없다(카드 전체가 눌리거나 끌리는 곳 — 누르면 행이 열린다) */
function titleView(p, { links = true } = {}) {
  if (!richTitle(p)) return (p && p.title) || ''
  const sp = h('span', { class: 'txt rt' + (links ? '' : ' nolink') })
  fillTitle(sp, p, false)
  if (!links) for (const a of sp.querySelectorAll('a')) a.tabIndex = -1
  return sp
}
