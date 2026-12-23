// ---- 블록 종류 등록부 ---------------------------------------------------------
// 기본 블록(글·코드·이미지…)은 아래 함수들에 직접 들어 있고, 그 밖의 블록 종류는 defineBlock으로 등록한다(E4 참고).
// 등록한 종류는 모델 기본값·정화·종류 전환·렌더링·검색·내보내기·슬래시 메뉴·블록 메뉴에 자동으로 걸린다.
//   init(b)            새 블록의 기본 필드를 채운다
//   fields             이 종류만 쓰는 필드 이름(다른 종류로 바꿀 때 지운다)
//   normalize(b, out)  신뢰하지 않는 입력 b를 정화해 out에 채운다
//   render(b, el, ctx) .blk 요소 el 안을 채운다. ctx = { edit, text(html, 편집키, 자리표시, 태그) }
//                      블록 안에 편집 영역을 여럿 두려면 편집키를 "블록id:부분…"으로 주고 sync·keydown을 함께 정의한다(표의 칸)
//   sync(b, key, el)   그런 편집 영역의 DOM → 모델
//   keydown(e, el, b, key)  그런 편집 영역의 키 처리
//   plain(b)           검색용 평문
//   md(b, pad, list)   Markdown 한 덩어리(null이면 건너뜀). list: 함께 내보내는 블록들
//   html(b, list)      다른 앱에 붙여 넣을 HTML
//   live, sig(b)       live가 true면 문서가 바뀔 때 sig(b)가 달라진 줄만 다시 그린다(목차·이동 경로처럼 다른 내용을 비추는 블록).
//                      render에서 el.dataset.sig에 같은 값을 적어 둔다
//   container, renderKids(b, el, blocks, i, end, edit)  container가 true면 자식(더 깊이 들여쓴 블록)을 스스로 배치한다(다단)
//   menu(b)            블록 메뉴(⋮⋮)에 덧붙일 항목들
//   slash              슬래시 메뉴 항목 [{ t, label, hint, icon, kw, 그리고 다음 중 하나:
//                        make(지금 블록) → 새 블록(들) [+ after(만든 블록들)] | convert(블록) 그 블록을 바꾼다 | run(블록, 편집 영역) 직접 처리 }]
// 마우스로 블록 안을 누를 때 사각형 선택이 시작되지 않게 하려면 그 요소에 data-norubber 속성을 준다.
const BLOCK_DEFS = {}
const MORE_SLASH = []
function defineBlock(type, def) {
  BLOCK_DEFS[type] = def
  KNOWN_TYPES.add(type)
  for (const it of def.slash || []) MORE_SLASH.push(it)
}
const isHeading = (t) => t === 'h1' || t === 'h2' || t === 'h3'
/** 접고 펼 수 있는 블록인가: 토글 목록, 토글 제목(제목 블록 + toggle:true). 자식은 더 깊이 들여쓴 뒤따르는 블록. */
const isToggle = (b) => !!b && (b.type === 'toggle' || (!!b.toggle && isHeading(b.type)))

function newBlock(type = 'p', extra = {}) {
  const b = { id: uid('b'), type }
  if (BLOCK_DEFS[type]) { if (BLOCK_DEFS[type].init) BLOCK_DEFS[type].init(b) }
  else if (type === 'code') b.text = ''
  else if (type === 'image') { b.src = ''; b.caption = '' }
  else if (type === 'page') b.page = ''
  else if (type === 'database') b.db = ''
  else if (MEDIA_TYPES.has(type)) mediaDefaults(b, type)
  else if (XTYPE_INIT[type]) XTYPE_INIT[type](b)
  else if (type !== 'divider') b.html = ''
  if (type === 'callout') b.icon = '💡'
  return Object.assign(b, extra)
}
function newPage(title = '', parent = null) {
  return { id: uid('p'), title, icon: '', parent, created: nowIso(), blocks: [newBlock('p')] }
}

function normalizeBlock(b, id) {
  const type = str(b.type) || 'p'
  const out = { ...b, id, type }
  const ind = Math.floor(Number(b.indent) || 0)
  if (ind > 0) out.indent = Math.min(8, ind); else delete out.indent
  if (BLOCK_DEFS[type]) { delete out.html; if (BLOCK_DEFS[type].normalize) BLOCK_DEFS[type].normalize(b, out) }
  else if (type === 'code') { out.text = typeof b.text === 'string' ? b.text : htmlToText(b.html); delete out.html; out.lang = str(b.lang) }
  else if (type === 'image') { out.src = safeSrc(b.src); out.caption = sanitizeInline(b.caption) }
  else if (type === 'page') out.page = str(b.page)
  else if (type === 'database') { out.db = str(b.db); delete out.html }
  else if (MEDIA_TYPES.has(type)) normalizeMedia(out, b)
  else if (type === 'button') normalizeButton(out)
  else if (type === 'synced') normalizeSynced(out)
  else if (type !== 'divider') out.html = sanitizeInline(b.html)
  if (type === 'code' || type === 'image') normalizeMediaProps(out, b)
  if (type === 'todo') { if (b.checked) out.checked = true; else delete out.checked }
  if (type === 'toggle') { if (b.open) out.open = true; else delete out.open }
  if (isHeading(type)) { if (b.toggle) { out.toggle = true; if (b.open) out.open = true; else delete out.open } else delete out.toggle }
  if (type === 'callout') out.icon = str(b.icon) || '💡'
  const color = validColor(b.color)
  if (color) out.color = color; else delete out.color
  if (TEXT_DIRS.includes(b.dir)) out.dir = b.dir; else delete out.dir // 글 방향(text-dir.js) — 없으면 자동
  return out
}

/** 블록이 가진 인라인 html 조각들: 글, 캡션, 표의 칸. (댓글 표시·멘션·링크를 찾을 때 쓴다) */
function blockHtmls(b) {
  const out = []
  if (typeof b.html === 'string') out.push(b.html)
  if (typeof b.caption === 'string') out.push(b.caption)
  if (b.type === 'table' && Array.isArray(b.rows)) for (const r of b.rows) if (Array.isArray(r)) for (const c of r) if (typeof c === 'string' && c) out.push(c)
  return out
}
/** 그 조각들을 fn(html)의 결과로 바꾼다(문자열이 아닌 결과는 무시). */
function mapBlockHtml(b, fn) {
  const put = (o, k) => { if (typeof o[k] === 'string' && o[k]) { const v = fn(o[k]); if (typeof v === 'string' && v !== o[k]) o[k] = v } }
  put(b, 'html'); put(b, 'caption')
  if (b.type === 'table' && Array.isArray(b.rows)) for (const r of b.rows) if (Array.isArray(r)) for (let i = 0; i < r.length; i++) put(r, i)
  return b
}
const DOC_ICON_DEFAULT = '📒'
/** 신뢰하지 않는 JSON → 문서. 모르는 필드는 보존한다(형식은 덧붙이기만). 문서가 아니면 null. */
function normalizeDoc(raw) {
  if (!isObj(raw) || !Array.isArray(raw.pages)) return null
  if (raw.format && raw.format !== FORMAT) return null
  const doc = { ...raw, format: FORMAT, version: Number.isInteger(raw.version) ? raw.version : 1 }
  doc.docId = str(raw.docId) || uuid()
  doc.title = str(raw.title) || tt('내 노트')
  // 문서 아이콘: 페이지 아이콘과 같은 형식(이모지 | 'asset:키' | 주소). 필드가 없으면(새 문서 · 예전 문서) 기본 아이콘, ""이면 아이콘 없음
  doc.icon = typeof raw.icon === 'string' ? raw.icon : DOC_ICON_DEFAULT
  doc.assets = {}
  // 자산: 이미지·미디어, 그리고 데이터베이스의 파일 속성에 담은 파일(data: 주소)
  if (isObj(raw.assets)) for (const [k, v] of Object.entries(raw.assets)) if (validAssetData(str(v))) doc.assets[k] = v
  normalizeDocFonts(doc) // 문서에 담은 글꼴(fonts.js)
  // id는 페이지와 블록을 통틀어 유일하다. 중복은 바이트로부터 결정적으로 고친다.
  const seen = new Set()
  const fixId = (id, fallback) => {
    let v = str(id) || fallback
    if (seen.has(v)) { let n = 1; while (seen.has(`${v}~${n}`)) n++; v = `${v}~${n}` }
    seen.add(v)
    return v
  }
  doc.pages = raw.pages.filter(isObj).map((p, i) => {
    const page = { ...p, id: fixId(p.id, `p${i}`), title: str(p.title), icon: str(p.icon), parent: str(p.parent) || null }
    page.blocks = (Array.isArray(p.blocks) ? p.blocks : []).filter(isObj).map((b, j) => normalizeBlock(b, fixId(b.id, `${page.id}-b${j}`)))
    tidyColumns(page.blocks)
    if ('db' in p) { const db = normalizeDb(p.db); if (db) page.db = db; else delete page.db }
    if ('props' in p) { if (isObj(p.props)) page.props = { ...p.props }; else delete page.props }
    if ('comments' in p) { const cm = normalizeComments(p.comments); if (cm) page.comments = cm; else delete page.comments }
    normalizePageLook(page)
    normalizePageTags(page)
    normalizeTitleHtml(page) // 제목의 서식(page-title.js) — db를 정한 뒤에
    return page
  })
  const byId = new Map(doc.pages.map((p) => [p.id, p]))
  for (const p of doc.pages) if (p.parent && (!byId.has(p.parent) || p.parent === p.id)) p.parent = null
  for (const p of doc.pages) { // 부모 순환 끊기
    const chain = new Set([p.id])
    for (let q = byId.get(p.parent); q; q = byId.get(q.parent)) {
      if (chain.has(q.id)) { p.parent = null; break }
      chain.add(q.id)
    }
  }
  normalizeExtras(doc, raw, fixId) // 휴지통 · 페이지 템플릿 · 버전 기록
  normalizeEmojis(doc) // 사용자 이모지
  normalizePeople(doc) // 구성원(가져온 작성자 · 멘션 · 사람 속성 · 댓글 작성자가 가리킨다)
  normalizeDbExtras(doc, byId) // 링크된 보기(블록의 views), 새 행 템플릿
  normalizePluginData(doc) // 플러그인의 문서 설정(plugins-core.js)
  if (!doc.pages.length) doc.pages.push(newPage(tt('새 페이지')))
  syncEnforce(doc, syncState(doc)) // 동기화 블록: 사본에 원본 내용을 펼친다
  linkedFix(doc) // 링크된 보기: 빈 보기 묶음·겹친 보기 id
  if (!byId.has(doc.home)) doc.home = doc.pages[0].id
  normalizeDbRows(doc)
  return doc
}
/** 문서 JSON 글 → 문서. 배포본의 시작 문서 그대로면 지금 언어로 옮긴다(demoLocalize): 부팅 · 파일 연결 · 외부 변경 어디서 읽어도 같은 문서가 된다.
 *  assets: 문서 블록 밖의 자산 블록에서 읽은 자산(큰 문서 — core-fileformat.js). 문서 JSON에 같은 키가 있으면 그쪽이 앞선다. */
function parseDocText(text, assets) {
  try {
    const raw = JSON.parse(text)
    if (assets && isObj(raw) && Object.keys(assets).length) raw.assets = { ...assets, ...(isObj(raw.assets) ? raw.assets : null) }
    const doc = normalizeDoc(demoLocalize(text, raw))
    if (doc && doc.docId === DEMO_DOC_ID && demoPristine(text)) { doc.docId = demoDocId(); markStarter(doc) } // 배포본마다 같은 docId를 쓰지 않게(i18n.js)
    return doc
  } catch { return null }
}
/** 이 HTML 파일이 열릴 때 담고 있던 문서(문서 블록 + 자산 블록). 블록이 비었거나 읽을 수 없으면 null */
const bootDoc = () => (BOOT_BLOCK ? parseDocText(BOOT_BLOCK, BOOT_ASSETS) : null)

/** docId를 주지 않으면 새로 만든다. 빈 셸은 파일 위치에서 얻은 id를 줘서, 저장 전 새로고침해도
 *  같은 문서로 인식되게 한다(임시본, 기억한 파일 핸들이 docId로 찾아지므로). */
const starterDoc = (docId = uuid()) => markStarter(starterMake(docId))
function starterMake(docId) {
  const home = 'p-start', demo = 'p-demo'
  const B = (type, html, extra) => Object.assign(newBlock(type), type === 'code' ? { text: html } : type === 'page' ? { page: html } : { html }, extra)
  return normalizeDoc({
    format: FORMAT, version: 1, docId, title: tt('내 노트'), home, modified: nowIso(),
    pages: [
      { id: home, title: tt('시작하기'), icon: '👋', parent: null, created: nowIso(), blocks: [
        B('p', tt('offidia는 <b>HTML 파일 하나</b>가 곧 노트 앱입니다. 문서와 뷰어, 편집기가 모두 이 파일 안에 들어 있어요.')),
        B('callout', tt('오른쪽 위 <b>편집</b> 버튼을 누르고 지금 열려 있는 이 HTML 파일을 선택하면, 이후의 모든 변경이 이 파일에 실시간으로 저장됩니다. (Chrome · Edge)'), { icon: '✏️' }),
        B('h2', tt('편집 모드에서')),
        B('bullet', tt('<code>/</code> 를 입력하면 블록 메뉴가 열립니다.')),
        B('bullet', tt('줄 맨 앞에서 <code>#</code> <code>-</code> <code>1.</code> <code>[]</code> <code>&gt;</code> <code>```</code> <code>---</code> 를 입력하면 마크다운처럼 바뀝니다.')),
        B('bullet', tt('글자를 선택하면 서식 도구가 나타납니다. <code>Ctrl+B</code> <code>Ctrl+I</code> <code>Ctrl+U</code> <code>Ctrl+E</code>(코드) <code>Ctrl+K</code>(링크)')),
        B('bullet', tt('<code>Tab</code> · <code>Shift+Tab</code> 으로 들여쓰고, 줄 왼쪽의 ⋮⋮ 손잡이를 끌어 블록을 옮깁니다. 손잡이를 누르면 메뉴(삭제·복제·전환·색)가 열립니다.')),
        B('bullet', tt('<code>Esc</code> 로 지금 블록을 선택하고, 빈 곳에서 끌거나 글자를 다른 블록까지 끌면 여러 블록이 선택됩니다. 선택한 블록은 한꺼번에 옮기고 복사·삭제할 수 있어요.')),
        B('bullet', tt('<code>[[</code> 나 <code>@</code> 로 다른 페이지를 링크합니다. 링크된 페이지의 제목 위에 <b>백링크</b>가 나와요.')),
        B('bullet', tt('<code>/표</code> <code>/보드</code> <code>/캘린더</code> 로 데이터베이스를 만듭니다. 행은 각각 페이지이고 속성(선택·날짜·숫자…)을 가집니다.')),
        B('bullet', tt('<code>Ctrl+Z</code> 실행 취소 · <code>Ctrl+Shift+Z</code> 다시 실행 · <code>Ctrl+P</code> 페이지 검색 · <code>Ctrl+S</code> 바로 저장')),
        B('h2', tt('실시간 파일 저장')),
        B('number', tt('편집 모드에 처음 들어갈 때 한 번, 이 HTML 파일을 골라 쓰기 권한을 줍니다.')),
        B('number', tt('입력할 때마다 잠시 뒤 파일의 <b>문서 블록만</b> 다시 씁니다. 앱 코드는 바이트 그대로 둡니다.')),
        B('number', tt('다른 프로그램이 파일을 고치면 감지해서 다시 불러옵니다. 양쪽이 모두 바뀌었으면 어느 쪽을 남길지 묻습니다.')),
        B('todo', tt('HTML 파일 하나로 노트 쓰기'), { checked: true }),
        B('todo', tt('하위 페이지 만들어 보기')),
        B('toggle', tt('Firefox · Safari에서는?')),
        B('p', tt('파일에 직접 쓰는 API(File System Access)가 없어서 <code>Ctrl+S</code> 로 새 파일을 내려받습니다. 저장 전 변경은 이 브라우저에 임시로 보관됩니다.'), { indent: 1 }),
        B('page', demo),
      ] },
      { id: demo, title: tt('블록 둘러보기'), icon: '🧩', parent: home, created: nowIso(), blocks: [
        B('p', tt('<b>굵게</b>, <i>기울임</i>, <u>밑줄</u>, <s>취소선</s>, <code>코드</code>, <mark>형광펜</mark>, <a href="https://example.com">링크</a>.')),
        B('quote', tt('단순한 것이 오래 간다.')),
        B('divider'),
        B('h3', tt('목록')),
        B('bullet', tt('항목 하나')),
        B('bullet', tt('중첩된 항목'), { indent: 1 }),
        B('bullet', tt('더 깊이'), { indent: 2 }),
        B('number', tt('첫째')),
        B('number', tt('둘째')),
        B('h3', tt('코드')),
        B('code', tt('function hello(name) {\n  return `안녕, ${name}!`\n}'), { lang: 'javascript' }),
        B('callout', tt('콜아웃은 눈에 띄어야 하는 내용을 담습니다.'), { icon: '💡' }),
        B('h3', tt('데이터베이스')),
        Object.assign(newBlock('database'), { db: 'p-books' }),
      ] },
      { id: 'p-books', title: tt('읽을 책'), icon: '', parent: demo, created: nowIso(), blocks: [], db: {
        props: [
          { id: 'title', name: tt('이름'), type: 'title' },
          { id: 'c-state', name: tt('상태'), type: 'status', options: [{ id: 'o-todo', name: tt('읽을 예정'), color: 'default' }, { id: 'o-doing', name: tt('읽는 중'), color: 'blue' }, { id: 'o-done', name: tt('다 읽음'), color: 'green' }] },
          { id: 'c-tags', name: tt('분야'), type: 'multi_select', options: [{ id: 'o-sci', name: tt('과학'), color: 'purple' }, { id: 'o-essay', name: tt('에세이'), color: 'orange' }, { id: 'o-dev', name: tt('개발'), color: 'blue' }] },
          { id: 'c-score', name: tt('평점'), type: 'number' },
          { id: 'c-date', name: tt('시작한 날'), type: 'date' },
        ],
        views: [{ id: 'v-table', name: tt('표'), type: 'table' }, { id: 'v-board', name: tt('보드'), type: 'board', group: 'c-state' }, { id: 'v-cal', name: tt('캘린더'), type: 'calendar', date: 'c-date' }],
      } },
      { id: 'p-book1', title: tt('요리의 과학'), icon: '🍳', parent: 'p-books', created: nowIso(), props: { 'c-state': 'o-doing', 'c-tags': ['o-sci'], 'c-score': 4, 'c-date': new Date().toISOString().slice(0, 10) },
        blocks: [B('p', tt('행은 페이지입니다. 여기에 메모를 남기세요.'))] },
      { id: 'p-book2', title: tt('느리게 걷기'), icon: '', parent: 'p-books', created: nowIso(), props: { 'c-state': 'o-done', 'c-tags': ['o-essay'], 'c-score': 5 }, blocks: [] },
      { id: 'p-book3', title: tt('작은 프로그램의 설계'), icon: '', parent: 'p-books', created: nowIso(), props: { 'c-state': 'o-todo', 'c-tags': ['o-dev', 'o-sci'] }, blocks: [] },
    ],
  })
}
