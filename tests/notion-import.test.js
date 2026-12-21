// 노션 API 가져오기: 가져오기 대화상자 › 노션에서… . api.notion.com과 노션 첨부 파일 저장소(S3)를 가로채 가짜 서버로 돌린다(네트워크를 쓰지 않는다).
// 가짜 서버는 Notion-Version 2026-03-11의 모양을 따른다: 검색(페이지 + 데이터 소스, 커서), 블록 자식(작은 page_size로 커서), 블록 · 페이지 조회,
// 데이터베이스 → data_sources, 데이터 소스 스키마 · 조회, 25개를 넘는 관계형(페이지 속성 항목), 429 + Retry-After, 401.
// 확인하는 것: 시크릿 오류 → 다시 입력, 맨 위 항목 고르기(블록 아래 페이지 · 행 · 인라인 DB는 빠진다), 블록 · 서식 · 멘션 변환, 다단 너비, 동기화 블록,
// 파일 내려받기(자산) · 실패한 파일, 데이터베이스 속성 유형 · 상태 그룹 · 관계형 짝 · 롤업 · ID · 수식 값(날짜 글자 → 날짜), 요청 머리글, 한도 초과 뒤 다시 보내기,
// 보기(GET /views → /views/{id}: 종류 · 정렬 · 필터(상대 날짜, 또는) · 보이는 속성 · 너비 · 순서 · 그룹 · 캘린더 · 타임라인),
// 링크된 보기(빈 "New database" 데이터 소스는 빼고 원본마다 링크된 블록 · 공유하지 않은 원본은 건너뜀), 다른 데이터베이스를 비추는 보기,
// 구성원(GET /users · 값에 딸린 사용자 · 멘션 글자 → 문서의 구성원, 작성자 · 고친 사람 · 사람 속성 · 멘션 · 필터가 같은 구성원을 가리킨다),
// 댓글(GET /comments: 페이지 토론과 답글 · 블록 댓글 · 첨부만 있는 댓글 · 행의 댓글, 쓴 사람),
// 실행 취소 한 번, 시크릿 기억(문서에는 없음), 스크립트 API(only · parent), 중간 중단(문서 그대로) → 이어서 가져오기(IndexedDB에 쌓은 응답 · 파일을 다시 써서
// 요청이 줄고 결과는 처음부터 한 것과 같다, 고르기 화면이 지난번 고른 것을 되살린다, 끝나면 지운다), 남은 시간 · 끝날 시각 글.
const H = require('./lib/harness'), { ok, eq } = H
const TOKEN = 'ntn_test_secret_123'
const IGNORE = /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FILE_NOT_FOUND|status of (401|403|404|429)/
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type, Notion-Version',
  'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS', 'access-control-expose-headers': 'X-Notion-Request-Id, Retry-After' }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const S3 = 'https://prod-files-secure.s3.us-west-2.amazonaws.com/ws-1/'
const T0 = '2026-01-02T03:04:05.000Z', T1E = '2026-02-03T04:05:06.000Z'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`
const dl = (id) => String(id).replace(/-/g, '')
const KIM = U(900), LEE = U(901), GUEST = U(902), H1 = U(50) // 구성원: Kim · Lee는 작업 공간 구성원(GET /users), Guest는 손님(멘션 글자 · 댓글 표시 이름으로만 이름을 안다)

// ---- 가짜 노션 작업 공간 ----
const HOME = U(1), CHILD = U(2), COLPAGE = U(3), LOOSE = U(4)
const DB_TASKS = U(10), DS_TASKS = U(11), DB_PROJ = U(12), DS_PROJ = U(13), DS_HIDDEN = U(14)
const RT1 = U(20), RT2 = U(21), RT3 = U(22), RP1 = U(30), RP2 = U(31)
const DB_LINK = U(40), DS_GHOST = U(41), DB_LINK2 = U(42), DS_GHOST2 = U(43), DB_NOTES = U(44), DS_NOTES = U(45)
const ann = (a = {}) => ({ bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default', ...a })
const rt = (content, a = {}, link = null) => ({ type: 'text', text: { content, link: link ? { url: link } : null }, annotations: ann(a), plain_text: content, href: link })
const men = (mention, plain) => ({ type: 'mention', mention, annotations: ann(), plain_text: plain, href: null })
const eqn = (expression) => ({ type: 'equation', equation: { expression }, annotations: ann(), plain_text: expression, href: null })
const hosted = (name) => ({ type: 'file', file: { url: S3 + name + '?X-Amz-Signature=abc', expiry_time: '2026-12-12T08:00:00.000Z' } })
const BLOCKS = {}, CHILDREN = {}, PAGES = {}
let bseq = 0
function setKids(pid, kids, ptype) { CHILDREN[dl(pid)] = kids; for (const k of kids) k.parent = { type: ptype, [ptype]: pid } }
function B(type, data = {}, kids = null, extra = {}) {
  const id = extra.id || U(1000 + ++bseq)
  const b = { object: 'block', id, type, [type]: data, has_children: !!(kids && kids.length), in_trash: false, created_time: T0, last_edited_time: T0, ...extra }
  BLOCKS[dl(id)] = b
  if (kids) setKids(id, kids, 'block_id')
  return b
}
const para = (text, kids, color) => B('paragraph', { rich_text: typeof text === 'string' ? [rt(text)] : text, color: color || 'default' }, kids)
function pageObj(id, parent, title, extra = {}) {
  const p = { object: 'page', id, parent, created_time: T0, last_edited_time: T1E, created_by: { object: 'user', id: KIM }, last_edited_by: { object: 'user', id: LEE }, in_trash: false, icon: null, cover: null,
    properties: { title: { id: 'title', type: 'title', title: [rt(title)] } }, url: 'https://www.notion.so/' + dl(id), ...extra }
  PAGES[dl(id)] = p
  return p
}
const syncOrig = B('synced_block', { synced_from: null }, [para('Synced text')])
const col1 = B('column', { width_ratio: 0.25 }, [para('Left')])
const col2 = B('column', { width_ratio: 0.75 }, [para('Right'), B('child_page', { title: 'Column Page' }, null, { id: COLPAGE })])
setKids(HOME, [
  B('heading_1', { rich_text: [rt('Welcome')], color: 'blue', is_toggleable: false }, null, { id: H1 }),
  para([rt('Bold', { bold: true }), rt(' and '), rt('code', { italic: true, code: true }), rt(' '), rt('site', {}, 'https://example.com/'), rt(' '),
    rt('child link', {}, '/' + dl(CHILD)), rt(' '), men({ type: 'page', page: { id: CHILD } }, 'Child'), rt(' '),
    men({ type: 'date', date: { start: '2026-03-01', end: '2026-03-05', time_zone: null } }, 'March 1, 2026 → March 5, 2026'), rt(' '), eqn('E=mc^2'), rt(' '),
    men({ type: 'user', user: { object: 'user', id: U(900) } }, '@Kim'), rt(' '), rt('red', { color: 'red_background' }), rt(' '),
    rt('nowhere', {}, 'https://www.notion.so/Gone-' + dl(U(999)))]),
  B('bulleted_list_item', { rich_text: [rt('Item A')], color: 'default' }, [B('bulleted_list_item', { rich_text: [rt('Item A.1')], color: 'default' })]),
  B('numbered_list_item', { rich_text: [rt('One')], color: 'default' }),
  B('to_do', { rich_text: [rt('Done task')], checked: true, color: 'default' }),
  B('toggle', { rich_text: [rt('More')], color: 'default' }, [para('Hidden')]),
  B('heading_2', { rich_text: [rt('Toggle H')], color: 'default', is_toggleable: true }, [para('Under H')]),
  B('quote', { rich_text: [rt('Quote')], color: 'default' }),
  B('callout', { rich_text: [rt('Note')], icon: { type: 'emoji', emoji: '⚠️' }, color: 'gray_background' }, [para('Callout child')]),
  B('code', { rich_text: [rt('print(1)')], language: 'python', caption: [rt('cap')] }),
  B('code', { rich_text: [rt('graph TD; A-->B')], language: 'mermaid', caption: [] }),
  B('equation', { expression: 'a^2+b^2=c^2' }),
  B('divider', {}),
  B('table_of_contents', { color: 'default' }),
  B('breadcrumb', {}),
  B('image', { caption: [rt('pic')], ...hosted('img1.png') }),
  B('image', { caption: [], type: 'external', external: { url: 'https://example.com/ext.png' } }),
  B('video', { caption: [], type: 'external', external: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } }),
  B('pdf', { caption: [rt('the pdf')], ...hosted('doc.pdf') }),
  B('bookmark', { url: 'https://example.org/', caption: [rt('bm')] }),
  B('embed', { url: 'https://example.net/widget', caption: [] }),
  B('table', { table_width: 2, has_column_header: true, has_row_header: false }, [
    B('table_row', { cells: [[rt('H1')], [rt('H2')]] }), B('table_row', { cells: [[rt('a')], [rt('b')]] }), B('table_row', { cells: [[rt('c')], [rt('d', { bold: true })]] })]),
  B('column_list', {}, [col1, col2]),
  syncOrig,
  B('child_page', { title: 'Child' }, null, { id: CHILD }),
  B('child_database', { title: 'Tasks' }, null, { id: DB_TASKS }),
  B('link_to_page', { type: 'page_id', page_id: CHILD }),
  B('unsupported', { block_type: 'form' }),
  B('file', { caption: [], name: 'expired.bin', ...hosted('expired.bin') }),
], 'page_id')
// Child에는 링크된 보기 둘: Tasks · Projects를 탭으로 보여 주는 것, 공유하지 않은 데이터 소스를 보여 주는 것
setKids(CHILD, [B('synced_block', { synced_from: { type: 'block_id', block_id: syncOrig.id } }, [para('Synced text')]), para([rt('Child body '), men({ type: 'user', user: { object: 'user', id: GUEST } }, '@Guest')]),
  B('child_database', { title: '' }, null, { id: DB_LINK }), B('child_database', { title: '' }, null, { id: DB_LINK2 })], 'page_id')
// 전체 페이지 데이터베이스(is_inline: false): 부모 페이지에는 링크만 남는다
setKids(COLPAGE, [para('In column'), B('child_database', { title: 'Notes' }, null, { id: DB_NOTES })], 'page_id')
// 예전 템플릿 버튼(template: 안의 블록이 템플릿) · 지금의 버튼 블록(API는 unsupported로만 준다)
setKids(LOOSE, [para('Loose body'), B('template', { rich_text: [rt('Add task')] }, [B('to_do', { rich_text: [rt('New task')], checked: false, color: 'default' }), para('Notes', [para('Deep')]),
  para([rt('See '), men({ type: 'page', page: { id: CHILD } }, 'Child')])]),
  B('unsupported', { block_type: 'button' })], 'page_id')
pageObj(HOME, { type: 'workspace', workspace: true }, 'Home', { icon: { type: 'emoji', emoji: '🏠' }, cover: { type: 'external', external: { url: 'https://example.com/home-cover.jpg' } } })
pageObj(CHILD, { type: 'page_id', page_id: HOME }, 'Child', { icon: hosted('icon.png'), cover: { type: 'external', external: { url: 'https://example.com/cover.jpg' } }, last_edited_by: { object: 'user', id: GUEST } })
// 노션 기본 아이콘: 지금 모양({type:'icon'}), 예전 모양(notion.so/icons 주소), 비슷한 것이 없는 이름
pageObj(COLPAGE, { type: 'block_id', block_id: col2.id }, 'Column Page', { icon: { type: 'icon', icon: { name: 'graduate', color: 'lightgray' } } })
pageObj(LOOSE, { type: 'workspace', workspace: true }, 'Loose', { icon: { type: 'external', external: { url: 'https://www.notion.so/icons/document_blue.svg?mode=light' } } })
const ODD_ICON = { type: 'icon', icon: { name: 'qqzx-blorp', color: 'red' } }
// 데이터베이스
const DSPROPS_TASKS = {
  Name: { id: 'title', name: 'Name', type: 'title', title: {} },
  Status: { id: 'st%3A', name: 'Status', type: 'status', status: { options: [{ id: 's1', name: 'Not started', color: 'default' }, { id: 's2', name: 'In progress', color: 'blue' }, { id: 's3', name: 'Done', color: 'green' }],
    groups: [{ id: 'g1', name: 'To-do', color: 'gray', option_ids: ['s1'] }, { id: 'g2', name: 'In progress', color: 'blue', option_ids: ['s2'] }, { id: 'g3', name: 'Complete', color: 'green', option_ids: ['s3'] }] } },
  Tags: { id: 'tg', name: 'Tags', type: 'multi_select', multi_select: { options: [{ id: 't1', name: 'red', color: 'red' }, { id: 't2', name: 'ux', color: 'purple' }] } },
  Due: { id: 'du', name: 'Due', type: 'date', date: {} },
  Done: { id: 'dn', name: 'Done', type: 'checkbox', checkbox: {} },
  Est: { id: 'es', name: 'Est', type: 'number', description: null, number: { format: 'number_with_commas' } },
  Link: { id: 'ln', name: 'Link', type: 'url', url: {} },
  Owner: { id: 'ow', name: 'Owner', type: 'people', people: {} },
  Attach: { id: 'at', name: 'Attach', type: 'files', files: {} },
  Score: { id: 'sc', name: 'Score', type: 'formula', formula: { expression: 'prop("Est") * 2' } },
  Project: { id: 'pr', name: 'Project', type: 'relation', relation: { data_source_id: DS_PROJ, database_id: DB_PROJ, type: 'dual_property', dual_property: { synced_property_id: 'tk', synced_property_name: 'Tasks' } } },
  'Proj count': { id: 'pc', name: 'Proj count', type: 'rollup', rollup: { relation_property_id: 'pr', relation_property_name: 'Project', rollup_property_id: 'title', rollup_property_name: 'Name', function: 'count' } },
  ID: { id: 'id', name: 'ID', type: 'unique_id', unique_id: { prefix: 'T' } },
  Note: { id: 'nt', name: 'Note', type: 'rich_text', description: ' What went well\nand why ', rich_text: {} },
  Created: { id: 'cr', name: 'Created', type: 'created_time', created_time: {} },
  Kind: { id: 'kd', name: 'Kind', type: 'select', select: { options: [{ id: 'k1', name: 'Bug', color: 'red' }] } },
  Btn: { id: 'bt', name: 'Btn', type: 'button', button: {} },
  When: { id: 'wh', name: 'When', type: 'formula', formula: { expression: 'prop("Project").map(current.prop("Due"))' } },
  Author: { id: 'au', name: 'Author', type: 'created_by', created_by: {} },
}
const DSPROPS_PROJ = {
  Name: { id: 'title', name: 'Name', type: 'title', title: {} },
  Tasks: { id: 'tk', name: 'Tasks', type: 'relation', relation: { data_source_id: DS_TASKS, database_id: DB_TASKS, type: 'dual_property', dual_property: { synced_property_id: 'pr', synced_property_name: 'Project' } } },
  Hidden: { id: 'hd', name: 'Hidden', type: 'relation', relation: { data_source_id: DS_HIDDEN, database_id: U(15), type: 'single_property', single_property: {} } },
  Total: { id: 'tt', name: 'Total', type: 'rollup', rollup: { relation_property_id: 'hd', relation_property_name: 'Hidden', rollup_property_id: 'x', rollup_property_name: 'X', function: 'sum' } },
}
const P = (type, value, id) => ({ id: id || type, type, [type]: value })
function row(id, ds, db, title, props, extra = {}) {
  return pageObj(id, { type: 'data_source_id', data_source_id: ds, database_id: db }, title, { properties: { Name: P('title', title ? [rt(title)] : [], 'title'), ...props }, ...extra })
}
const ROWS_TASKS = [
  row(RT1, DS_TASKS, DB_TASKS, 'Write spec', { Status: P('status', { id: 's2', name: 'In progress', color: 'blue' }), Tags: P('multi_select', [{ id: 't1', name: 'red', color: 'red' }, { id: 't2', name: 'ux', color: 'purple' }]),
    Due: P('date', { start: '2026-04-01', end: null, time_zone: null }), Done: P('checkbox', false), Est: P('number', 1200), Link: P('url', 'https://example.com/spec'),
    Owner: P('people', [{ object: 'user', id: U(900), name: 'Kim' }]), Attach: P('files', [{ name: 'a.txt', ...hosted('a.txt') }]),
    Score: P('formula', { type: 'number', number: 2400 }), Project: { id: 'pr', type: 'relation', relation: [{ id: RP1 }], has_more: false },
    'Proj count': P('rollup', { type: 'number', number: 1, function: 'count' }), ID: P('unique_id', { number: 1, prefix: 'T' }), Note: P('rich_text', [rt('note 1')]),
    Created: P('created_time', T0), Kind: P('select', { id: 'k1', name: 'Bug', color: 'red' }), Btn: P('button', {}), When: P('formula', { type: 'string', string: '@April 1, 2026' }) }, { icon: { type: 'emoji', emoji: '📝' } }),
  row(RT2, DS_TASKS, DB_TASKS, 'Ship', { Status: P('status', { id: 's3', name: 'Done', color: 'green' }), Due: P('date', { start: '2026-04-02T09:30:00.000+09:00', end: null, time_zone: null }),
    Done: P('checkbox', true), Score: P('formula', { type: 'number', number: null }), Project: { id: 'pr', type: 'relation', relation: [{ id: RP1 }], has_more: true },
    ID: P('unique_id', { number: 2, prefix: 'T' }), Owner: P('people', []), When: P('formula', { type: 'string', string: '@April 2, 2026 3:30 PM' }) }),
  row(RT3, DS_TASKS, DB_TASKS, '', { Status: P('status', null), Project: { id: 'pr', type: 'relation', relation: [], has_more: false }, ID: P('unique_id', { number: 3, prefix: 'T' }),
    Owner: P('people', [{ object: 'user', id: U(901) }]) }),
]
const ROWS_PROJ = [
  row(RP1, DS_PROJ, DB_PROJ, 'Alpha', { Tasks: { id: 'tk', type: 'relation', relation: [{ id: RT1 }, { id: RT2 }], has_more: false }, Hidden: { id: 'hd', type: 'relation', relation: [{ id: LOOSE }], has_more: false },
    Total: P('rollup', { type: 'number', number: 5, function: 'sum' }) }),
  row(RP2, DS_PROJ, DB_PROJ, 'Beta', { Tasks: { id: 'tk', type: 'relation', relation: [{ id: RT2 }], has_more: false } }),
]
setKids(RT1, [para('Row body')], 'page_id')
const DBS = {
  [dl(DB_TASKS)]: { object: 'database', id: DB_TASKS, title: [rt('Tasks')], parent: { type: 'page_id', page_id: HOME }, is_inline: true, in_trash: false, icon: { type: 'emoji', emoji: '✅' }, cover: null,
    created_time: T0, last_edited_time: T1E, data_sources: [{ id: DS_TASKS, name: 'Tasks' }] },
  [dl(DB_PROJ)]: { object: 'database', id: DB_PROJ, title: [rt('Projects')], parent: { type: 'workspace', workspace: true }, is_inline: false, in_trash: false, icon: ODD_ICON, cover: null,
    created_time: T0, last_edited_time: T1E, data_sources: [{ id: DS_PROJ, name: 'Projects' }] },
  // 링크된 보기의 컨테이너: 노션이 만들어 둔 빈 데이터 소스("New database")만 data_sources에 있다
  [dl(DB_NOTES)]: { object: 'database', id: DB_NOTES, title: [rt('Notes')], parent: { type: 'page_id', page_id: COLPAGE }, is_inline: false, in_trash: false, icon: null, cover: null,
    created_time: T0, last_edited_time: T1E, data_sources: [{ id: DS_NOTES, name: 'Notes' }] },
  [dl(DB_LINK)]: { object: 'database', id: DB_LINK, title: [], parent: { type: 'page_id', page_id: CHILD }, is_inline: true, in_trash: false, icon: null, cover: null,
    created_time: T0, last_edited_time: T1E, data_sources: [{ id: DS_GHOST, name: 'New database' }] },
  [dl(DB_LINK2)]: { object: 'database', id: DB_LINK2, title: [], parent: { type: 'page_id', page_id: CHILD }, is_inline: true, in_trash: false, icon: null, cover: null,
    created_time: T0, last_edited_time: T1E, data_sources: [{ id: DS_GHOST2, name: 'New database' }] },
}
const DSS = {
  [dl(DS_TASKS)]: { object: 'data_source', id: DS_TASKS, title: [rt('Tasks')], parent: { type: 'database_id', database_id: DB_TASKS }, database_parent: { type: 'page_id', page_id: HOME },
    properties: DSPROPS_TASKS, in_trash: false, icon: { type: 'emoji', emoji: '✅' } },
  [dl(DS_PROJ)]: { object: 'data_source', id: DS_PROJ, title: [rt('Projects')], parent: { type: 'database_id', database_id: DB_PROJ }, database_parent: { type: 'workspace', workspace: true },
    properties: DSPROPS_PROJ, in_trash: false, icon: ODD_ICON },
}
const GHOST = (id, db) => ({ object: 'data_source', id, title: [rt('New database')], parent: { type: 'database_id', database_id: db }, database_parent: { type: 'page_id', page_id: CHILD },
  properties: { Name: { id: 'title', name: 'Name', type: 'title', title: {} } }, in_trash: false, icon: null })
DSS[dl(DS_GHOST)] = GHOST(DS_GHOST, DB_LINK)
DSS[dl(DS_GHOST2)] = GHOST(DS_GHOST2, DB_LINK2)
DSS[dl(DS_NOTES)] = { object: 'data_source', id: DS_NOTES, title: [rt('Notes')], parent: { type: 'database_id', database_id: DB_NOTES }, database_parent: { type: 'page_id', page_id: COLPAGE },
  properties: { Name: { id: 'title', name: 'Name', type: 'title', title: {} } }, in_trash: false, icon: null }
const QUERY = { [dl(DS_TASKS)]: ROWS_TASKS, [dl(DS_PROJ)]: ROWS_PROJ, [dl(DS_GHOST)]: [], [dl(DS_GHOST2)]: [], [dl(DS_NOTES)]: [] }
// 보기(GET /views?database_id → { object: 'view', id } 목록, GET /views/{id} → 보기). 필터 · 정렬은 속성 이름이나 id로 가리킨다
const VIEWS = {}, DBVIEWS = {}
function V(db, ds, name, type, cfg = {}, more = {}) {
  const id = U(2000 + Object.keys(VIEWS).length)
  VIEWS[dl(id)] = { object: 'view', id, parent: { type: 'database_id', database_id: db }, data_source_id: ds, name, type, filter: null, sorts: [], quick_filters: null,
    configuration: { type, ...cfg }, created_time: T0, last_edited_time: T1E, url: 'https://www.notion.so/' + dl(db) + '?v=' + dl(id), ...more }
  ;(DBVIEWS[dl(db)] = DBVIEWS[dl(db)] || []).push(id)
}
V(DB_TASKS, DS_TASKS, 'All', 'table', { properties: [{ property_id: 'st%3A', property_name: 'Status', visible: true, width: 120 }, { property_id: 'title', property_name: 'Name', visible: true, width: 300 },
  { property_id: 'tg', property_name: 'Tags', visible: false }, { property_id: 'du', property_name: 'Due', visible: true }], wrap_cells: true },
  { sorts: [{ property: 'Due', direction: 'descending' }], filter: { or: [{ property: 'Due', date: { after: 'one_week_ago' } }, { property: 'dn', checkbox: { equals: false } }] } })
V(DB_TASKS, DS_TASKS, 'Board', 'board', { group_by: { type: 'status', property_id: 'st%3A', group_by: 'group', sort: { type: 'manual' }, hide_empty_groups: false }, properties: [{ property_id: 'tg', visible: true }] },
  { filter: { and: [{ property: 'Kind', select: { equals: 'Bug' } }, { property: 'Est', number: { greater_than: 10 } }, { property: 'Owner', people: { contains: U(900) } }, { property: 'Owner', people: { contains: 'me' } }] } })
V(DB_TASKS, DS_TASKS, 'Cal', 'calendar', { date_property_id: 'du', view_range: 'month' }, { filter: { property: 'Due', date: { past_month: {} } } })
V(DB_TASKS, DS_TASKS, 'By project', 'table', { group_by: { type: 'relation', property_id: 'pr', sort: { type: 'ascending' }, hide_empty_groups: true } })
V(DB_TASKS, DS_TASKS, 'Places', 'map', {})
V(DB_TASKS, DS_TASKS, 'Plan', 'timeline', { date_property_id: 'du', preference: { zoom_level: 'week' }, show_table: true, table_properties: [{ property_id: 'st%3A', visible: true }, { property_id: 'title', visible: true }] })
V(DB_TASKS, DS_TASKS, 'Weeks', 'list', { group_by: { type: 'date', property_id: 'du', group_by: 'week', start_day_of_week: 1, sort: { type: 'ascending' } } }) // 노션 보기의 "한 주를 시작할 요일"(이슈 #31)
V(DB_PROJ, DS_PROJ, 'Projects', 'table', {})
V(DB_PROJ, DS_TASKS, 'Tasks of projects', 'table', {}) // 다른 데이터베이스(Tasks)를 비추는 보기
V(DB_LINK, DS_TASKS, 'Open tasks', 'table', {}, { filter: { property: 'Status', status: { does_not_equal: 'Done' } }, sorts: [{ property: 'Name', direction: 'ascending' }] })
V(DB_LINK, DS_PROJ, 'Project list', 'list', { properties: [{ property_id: 'tk', visible: true }] })
V(DB_LINK2, DS_HIDDEN, 'Secret', 'table', {})
V(DB_NOTES, DS_NOTES, 'All notes', 'table', {})
const SEARCH = [PAGES[dl(HOME)], PAGES[dl(CHILD)], DSS[dl(DS_TASKS)], PAGES[dl(COLPAGE)], PAGES[dl(LOOSE)], ...ROWS_TASKS, DSS[dl(DS_PROJ)], ...ROWS_PROJ, DSS[dl(DS_GHOST)]]
const ME = { object: 'user', id: U(800), type: 'bot', name: 'offidia import', bot: { owner: { type: 'workspace', workspace: true }, workspace_name: 'Test WS' } }
const USERS = [ // 손님(GUEST)은 목록에 없다
  { object: 'user', id: KIM, type: 'person', name: 'Kim', avatar_url: 'https://example.com/kim.png', person: { email: 'kim@example.com' } },
  { object: 'user', id: LEE, type: 'person', name: 'Lee', avatar_url: null, person: { email: 'lee@example.com' } }, ME]
// 댓글(GET /comments?block_id): 페이지 토론(답글 하나), 제목 블록의 토론(손님 · 첨부만 있는 답글), 행의 댓글. 블록 id로 물어야 블록 댓글이 온다
const cmt = (n, parent, disc, by, text, at, extra = {}) => ({ object: 'comment', id: U(3000 + n), parent, discussion_id: U(3100 + disc), created_time: at, last_edited_time: at,
  created_by: { object: 'user', id: by }, rich_text: text ? [rt(text)] : [], attachments: [], display_name: { type: 'user', resolved_name: '' }, ...extra })
const COMMENTS = {
  [dl(HOME)]: [cmt(2, { type: 'page_id', page_id: HOME }, 0, LEE, 'Thanks!', '2026-01-04T00:00:00.000Z'), cmt(1, { type: 'page_id', page_id: HOME }, 0, KIM, 'Looks good', '2026-01-03T00:00:00.000Z')],
  [dl(H1)]: [cmt(3, { type: 'block_id', block_id: H1 }, 1, GUEST, 'Rename this?', '2026-01-05T00:00:00.000Z', { display_name: { type: 'user', resolved_name: 'Guest' } }),
    cmt(4, { type: 'block_id', block_id: H1 }, 1, KIM, '', '2026-01-06T00:00:00.000Z', { attachments: [{ category: 'image', file: { url: S3 + 'shot.png', expiry_time: '2026-12-12T08:00:00.000Z' } }] })],
  [dl(RT1)]: [cmt(5, { type: 'page_id', page_id: RT1 }, 2, LEE, 'Row note', '2026-01-07T00:00:00.000Z')],
}

function fakeNotion() {
  const N = { log: [], once429: new Set(), delay: new Map() }
  const json = (route, status, body, extra = {}) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) })
  const err = (route, status, code, message) => json(route, status, { object: 'error', status, code, message })
  const list = (all, cursor, size) => { const s = cursor ? Number(cursor) : 0, res = all.slice(s, s + size), more = s + size < all.length; return { object: 'list', results: res, has_more: more, next_cursor: more ? String(s + size) : null } }
  N.handle = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const hdr = req.headers(), path = url.pathname, key = `${method} ${path}`
    N.log.push({ key, auth: hdr.authorization || '', ver: hdr['notion-version'] || '', at: Date.now() })
    const wait = N.delay.get(key)
    if (wait) await sleep(wait)
    if (hdr.authorization !== 'Bearer ' + TOKEN) return err(route, 401, 'unauthorized', 'API token is invalid.')
    if (N.once429.has(key)) { N.once429.delete(key); return json(route, 429, { object: 'error', status: 429, code: 'rate_limited', message: 'Rate limited' }, { 'retry-after': '1' }) }
    const body = (() => { try { return JSON.parse(req.postData() || '{}') } catch { return {} } })()
    let m
    if (key === 'GET /v1/users/me') return json(route, 200, ME)
    if (key === 'GET /v1/users') return json(route, 200, list(USERS, url.searchParams.get('start_cursor'), 2))
    if (key === 'GET /v1/comments') return json(route, 200, list(COMMENTS[dl(url.searchParams.get('block_id') || '')] || [], url.searchParams.get('start_cursor'), 1))
    if (key === 'POST /v1/search') return json(route, 200, list(SEARCH, body.start_cursor, Math.min(4, body.page_size || 100)))
    if (method === 'GET' && (m = path.match(/^\/v1\/blocks\/([\w-]+)\/children$/))) {
      const id = dl(m[1])
      if (!CHILDREN[id] && !PAGES[id] && !BLOCKS[id]) return err(route, 404, 'object_not_found', 'Could not find block')
      return json(route, 200, list(CHILDREN[id] || [], url.searchParams.get('start_cursor'), Math.min(3, Number(url.searchParams.get('page_size')) || 100)))
    }
    if (method === 'GET' && (m = path.match(/^\/v1\/blocks\/([\w-]+)$/))) { const b = BLOCKS[dl(m[1])]; return b ? json(route, 200, b) : err(route, 404, 'object_not_found', 'Could not find block') }
    if (method === 'GET' && (m = path.match(/^\/v1\/pages\/([\w-]+)\/properties\/([^/]+)$/))) {
      if (dl(m[1]) === dl(RT2) && decodeURIComponent(m[2]) === 'pr') return json(route, 200, { object: 'list', results: [RP1, RP2].map((id) => ({ object: 'property_item', id: 'pr', type: 'relation', relation: { id } })), has_more: false, next_cursor: null, type: 'property_item' })
      return err(route, 404, 'object_not_found', 'no property')
    }
    if (method === 'GET' && (m = path.match(/^\/v1\/pages\/([\w-]+)$/))) { const p = PAGES[dl(m[1])]; return p ? json(route, 200, p) : err(route, 404, 'object_not_found', 'Could not find page') }
    if (method === 'GET' && (m = path.match(/^\/v1\/databases\/([\w-]+)$/))) { const d = DBS[dl(m[1])]; return d ? json(route, 200, d) : err(route, 404, 'object_not_found', 'Could not find database') }
    if (key === 'GET /v1/views') { const ids = DBVIEWS[dl(url.searchParams.get('database_id') || '')] || []; return json(route, 200, list(ids.map((id) => ({ object: 'view', id })), url.searchParams.get('start_cursor'), 2)) }
    if (method === 'GET' && (m = path.match(/^\/v1\/views\/([\w-]+)$/))) { const v = VIEWS[dl(m[1])]; return v ? json(route, 200, v) : err(route, 404, 'object_not_found', 'Could not find view') }
    if (method === 'GET' && (m = path.match(/^\/v1\/data_sources\/([\w-]+)$/))) { const d = DSS[dl(m[1])]; return d ? json(route, 200, d) : err(route, 404, 'object_not_found', 'Could not find data source') }
    if (method === 'POST' && (m = path.match(/^\/v1\/data_sources\/([\w-]+)\/query$/))) { const rows = QUERY[dl(m[1])]; return rows ? json(route, 200, list(rows, body.start_cursor, 2)) : err(route, 404, 'object_not_found', 'Could not find data source') }
    return err(route, 404, 'object_not_found', 'unknown ' + key)
  }
  N.files = async (route) => {
    const url = new URL(route.request().url()), name = url.pathname.split('/').pop()
    N.log.push({ key: 'S3 ' + name, at: Date.now() })
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD' } })
    const types = { 'img1.png': 'image/png', 'icon.png': 'image/png', 'doc.pdf': 'application/pdf', 'a.txt': 'text/plain' }
    if (!types[name]) return route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/xml' }, body: '<Error><Code>AccessDenied</Code></Error>' })
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': types[name] }, body: /png$/.test(name) ? PNG : name === 'doc.pdf' ? Buffer.from('%PDF-1.4 test') : Buffer.from('hello') })
  }
  return N
}

;(async () => {
  const N = fakeNotion()
  const T = await H.open({ kind: 'empty+hook', edit: true, ignore: IGNORE, timeout: 15000 })
  const { page, ctx } = T
  // 그 밖의 바깥 주소(그림 · 커버 · 임베드)는 네트워크 없이 빈 응답으로. 경로는 나중에 건 것이 먼저 걸린다
  await ctx.route(/^https?:\/\//, (route) => route.fulfill({ status: 200, headers: { 'content-type': /\.(png|jpe?g)(\?|$)/.test(route.request().url()) ? 'image/png' : 'text/html' }, body: /\.(png|jpe?g)(\?|$)/.test(route.request().url()) ? PNG : '' }))
  await ctx.route(/^https:\/\/api\.notion\.com\//, N.handle)
  await ctx.route(/^https:\/\/prod-files-secure\.s3\.us-west-2\.amazonaws\.com\//, N.files)
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const doc = () => page.evaluate(() => window.offidia.doc())
  const btn = (text) => page.locator('.modal .acts button', { hasText: text })
  const modalTitle = (t) => page.waitForFunction((x) => [...document.querySelectorAll('.modal h2')].some((h) => h.textContent === x), t, { timeout: 20000 })
  await ev('NOTION_PACE.gap = 0')
  const n0 = (await doc()).pages.length
  N.once429.add(`POST /v1/data_sources/${dl(DS_TASKS)}/query`)

  // ---- 대화상자: 가져오기 › 노션에서… › 시크릿(틀림 → 다시) › 고르기 ----
  await ev('openImportDialog()')
  await btn('노션에서').click()
  await page.waitForSelector('.modal .ni-token')
  ok(await page.$eval('.ni-keep', (e) => !e.checked), 'token dialog: remember is off by default')
  await page.fill('.ni-token', 'ntn_wrong')
  await btn('다음').click()
  await page.waitForSelector('.modal .cl-keyerr')
  ok(/시크릿/.test(await page.textContent('.modal .cl-keyerr')), 'wrong secret: dialog comes back with the reason', await page.textContent('.modal .cl-keyerr'))
  eq('wrong secret: nothing remembered', await page.evaluate(() => localStorage.getItem('offidia:notion')), null)
  await page.fill('.ni-token', TOKEN)
  await page.check('.ni-keep')
  await page.press('.ni-token', 'Enter')
  await page.waitForSelector('.modal .ni-list')
  const items = await page.$$eval('.ni-item', (els) => els.map((e) => [e.querySelector('.ni-name').textContent, e.querySelector('.ni-kind').textContent]))
  eq('pick: only top-level items (pages under blocks, rows and inline DBs are inside them)', items, [['Home', '페이지'], ['Loose', '페이지'], ['Projects', '데이터베이스']])
  ok(/Test WS/.test(await page.textContent('.modal .ni-form')), 'pick: shows the workspace name')
  ok(N.log.some((x) => x.key === `GET /v1/blocks/${dl(col2.id)}`), 'scan: resolves a page whose parent is a column block')
  await btn('가져오기').click()
  await modalTitle('노션 가져오기 완료')
  const summary = await page.textContent('.modal')
  ok(/페이지 4개/.test(summary) && /데이터베이스 3개\(행 5개\)/.test(summary) && /파일 4개/.test(summary) && /구성원 3명/.test(summary) && /댓글 5개/.test(summary), 'summary: counts pages · databases · rows · files · members · comments', summary)
  ok(/댓글 첨부 파일 1개/.test(summary) && !/사용자 정보 읽기 권한/.test(summary), 'summary: comment attachment not imported · no missing-capability note', summary)
  ok(/form/.test(summary) && /expired\.bin/.test(summary) && /Btn — 노션 API가 버튼 동작을 알려 주지 않아/.test(summary) && /Loose — 버튼 블록\(노션 API가/.test(summary), 'summary: lists skipped block · failed file · empty button property · button block', summary)
  ok(/노션 기본 아이콘 2개/.test(summary) && /qqzx-blorp/.test(summary), 'summary: counts native icons and lists the one with no match', summary)
  ok(/Places.*map 보기는 표 보기로/.test(summary) && /Board.*옮기지 못한 조건이 있습니다\(필터\)/.test(summary), 'summary: view type fallback · dropped filter condition', summary)
  ok(/Tasks of projects.*다른 데이터베이스를 보여 주는 보기/.test(summary), 'summary: a view of another database inside a database is listed', summary)
  ok(/Child › 링크된 보기 — 원본 데이터베이스를 읽지 못했습니다/.test(summary), 'summary: linked view whose source is not shared', summary)
  await btn('확인').click()

  // ---- 요청 ----
  const api = N.log.filter((x) => !x.key.startsWith('S3 '))
  ok(api.filter((x) => x.auth === 'Bearer ' + TOKEN).every((x) => x.ver === '2026-03-11') && api.some((x) => x.auth === 'Bearer ' + TOKEN), 'requests: Notion-Version 2026-03-11 with the bearer secret', [...new Set(api.map((x) => x.ver))])
  const q = N.log.filter((x) => x.key === `POST /v1/data_sources/${dl(DS_TASKS)}/query`)
  ok(q.length >= 3 && q[1].at - q[0].at >= 900, 'rate limit: 429 → waits Retry-After and sends again (then pages through)', q.map((x) => x.at - q[0].at))
  ok(N.log.filter((x) => x.key === 'POST /v1/search').length === Math.ceil(SEARCH.length / 4), 'search: follows next_cursor to the end')

  // ---- 문서: 페이지 나무 ----
  const d = await doc()
  const byTitle = (t) => d.pages.filter((p) => p.title === t)
  const one = (t) => byTitle(t)[0]
  const home = one('Home'), child = one('Child'), colp = one('Column Page'), tasks = one('Tasks'), projects = one('Projects'), loose = one('Loose')
  ok(home && child && colp && tasks && projects && loose, 'pages: all imported', d.pages.map((p) => p.title))
  eq('pages: count added', d.pages.length - n0, 12)
  ok(home.parent === null && loose.parent === null && projects.parent === null, 'tree: roots are top-level')
  ok(child.parent === home.id && colp.parent === home.id && tasks.parent === home.id, 'tree: sub-pages and inline DB under Home', [child.parent, colp.parent, tasks.parent, home.id])
  eq('look: emoji icon and external cover', [home.icon, home.cover], ['🏠', 'https://example.com/home-cover.jpg'])
  eq('look: native Notion icons become line icons (lightgray → gray, old URL form, no match → none)', [colp.icon, loose.icon, projects.icon], ['icon:graduation-cap:gray', 'icon:file-text:blue', ''])
  ok(/^asset:img-/.test(child.icon) && d.assets[child.icon.slice(6)] && /^data:image\/png/.test(d.assets[child.icon.slice(6)]), 'look: hosted icon is downloaded into an asset', child.icon)
  eq('look: created / edited time from Notion', [home.created, home.updated], [T0, T1E])

  // ---- 블록 ----
  const hb = home.blocks
  const find = (fn) => hb.find(fn)
  const h1 = find((b) => b.type === 'h1')
  eq('block: heading with color', [h1 && h1.html, h1 && h1.color], ['Welcome', 'blue'])
  const rich = hb[1]
  ok(rich.type === 'p' && rich.html.includes('<b>Bold</b>') && rich.html.includes('<i><code>code</code></i>') && rich.html.includes('<a href="https://example.com/">site</a>'), 'rich: bold · italic code · link', rich.html)
  ok(rich.html.includes(`<a href="#p/${child.id}" data-page="${child.id}">Child</a>`) && rich.html.split(`data-page="${child.id}"`).length === 3, 'rich: page link and page mention → page mentions', rich.html)
  ok(rich.html.includes('<time data-date="2026-03-01">') && rich.html.includes('<time data-date="2026-03-05">'), 'rich: date range mention → two date chips', rich.html)
  ok(rich.html.includes('<span data-tex="E=mc^2">') && rich.html.includes('@Kim') && rich.html.includes('<span data-color="red_bg">red</span>'), 'rich: inline equation · user mention text · background color', rich.html)
  ok(rich.html.includes(`<a href="https://www.notion.so/${dl(U(999))}">nowhere</a>`), 'rich: link to a page not imported stays a Notion link', rich.html)
  const ix = (fn) => hb.findIndex(fn)
  const ia = ix((b) => b.html === 'Item A')
  eq('nesting: child list item is indented', [hb[ia].type, hb[ia + 1].html, hb[ia + 1].indent], ['bullet', 'Item A.1', 1])
  ok(find((b) => b.type === 'number' && b.html === 'One') && find((b) => b.type === 'todo' && b.checked && b.html === 'Done task'), 'block: numbered and checked to-do')
  const tg = ix((b) => b.type === 'toggle')
  eq('block: toggle with child', [hb[tg].html, hb[tg + 1].html, hb[tg + 1].indent], ['More', 'Hidden', 1])
  const th = ix((b) => b.type === 'h2')
  eq('block: toggle heading with child', [hb[th].toggle, hb[th + 1].html, hb[th + 1].indent], [true, 'Under H', 1])
  const co = ix((b) => b.type === 'callout')
  eq('block: callout icon · color · child', [hb[co].icon, hb[co].color, hb[co].html, hb[co + 1].indent], ['⚠️', 'gray_bg', 'Note', 1])
  const code = find((b) => b.type === 'code' && b.lang === 'python')
  eq('block: code language and caption', [code && code.text, code && code.caption], ['print(1)', 'cap'])
  ok(find((b) => b.type === 'code' && b.lang === 'mermaid'), 'block: mermaid code stays mermaid')
  ok(find((b) => b.type === 'equation' && b.tex === 'a^2+b^2=c^2') && find((b) => b.type === 'divider') && find((b) => b.type === 'toc') && find((b) => b.type === 'breadcrumb'), 'block: equation · divider · toc · breadcrumb')
  const imgs = hb.filter((b) => b.type === 'image')
  ok(imgs.length === 2 && /^asset:img-/.test(imgs[0].src) && imgs[0].caption === 'pic' && imgs[1].src === 'https://example.com/ext.png', 'block: hosted image → asset, external image → link', imgs)
  ok(find((b) => b.type === 'embed' && /youtube\.com/.test(b.url)), 'block: YouTube video → embed')
  const pdf = find((b) => b.type === 'pdf')
  ok(pdf && /^asset:file-/.test(pdf.src) && pdf.name === 'doc.pdf' && pdf.caption === 'the pdf' && /^data:application\/pdf/.test(d.assets[pdf.src.slice(6)]), 'block: hosted pdf → asset with name', pdf)
  ok(find((b) => b.type === 'bookmark' && b.url === 'https://example.org/' && b.caption === 'bm') && find((b) => b.type === 'embed' && b.url === 'https://example.net/widget'), 'block: bookmark · embed')
  const tbl = find((b) => b.type === 'table')
  eq('block: table rows and header', tbl && [tbl.rows, !!tbl.hrow], [[['H1', 'H2'], ['a', 'b'], ['c', '<b>d</b>']], true])
  const ci = ix((b) => b.type === 'columns')
  const cols = hb.slice(ci, ci + 6).map((b) => [b.type, b.indent || 0, b.w || 1, b.html || b.page || ''])
  eq('block: columns with width ratios and page inside', cols, [['columns', 0, 1, ''], ['column', 1, 0.5, ''], ['p', 2, 1, 'Left'], ['column', 1, 1.5, ''], ['p', 2, 1, 'Right'], ['page', 2, 1, colp.id]])
  const so = ix((b) => b.type === 'synced')
  const cs = child.blocks.findIndex((b) => b.type === 'synced')
  ok(so >= 0 && hb[so].orig && hb[so + 1].html === 'Synced text' && cs >= 0 && !child.blocks[cs].orig && child.blocks[cs].sync === hb[so].sync, 'block: synced original and copy share one group', [hb[so], child.blocks[cs]])
  ok(find((b) => b.type === 'page' && b.page === child.id) && find((b) => b.type === 'database' && b.db === tasks.id), 'block: child page and inline database')
  const notes = one('Notes')
  eq('block: full-page database → link to its page (not spread inline in the parent)', [notes && notes.parent === colp.id, !!(notes && notes.db), colp.blocks.map((b) => b.type + ':' + (b.page || b.db || '') === 'page:' + (notes && notes.id) ? 'link' : b.type)],
    [true, true, ['p', 'link']])
  ok(find((b) => b.type === 'p' && b.html === `<a href="#p/${child.id}" data-page="${child.id}">Child</a>`), 'block: link_to_page → page mention')
  ok(!hb.some((b) => b.type === 'file'), 'block: file that failed to download is left out')

  // ---- 데이터베이스 ----
  const props = Object.fromEntries(tasks.db.props.map((p) => [p.name, p]))
  const pprops = Object.fromEntries(projects.db.props.map((p) => [p.name, p]))
  eq('db: property types', ['Name', 'Status', 'Tags', 'Due', 'Done', 'Est', 'Link', 'Owner', 'Attach', 'Score', 'Project', 'Proj count', 'ID', 'Note', 'Created', 'Kind', 'Author'].map((n) => props[n] && props[n].type),
    ['title', 'status', 'multi_select', 'date', 'checkbox', 'number', 'url', 'person', 'files', 'number', 'relation', 'rollup', 'unique_id', 'text', 'created_time', 'select', 'created_by'])
  ok(props.Btn && props.Btn.type === 'button' && !props.Btn.action.steps.length && !d.pages.some((q) => q.parent === tasks.id && q.props && props.Btn.id in q.props), 'db: button property kept as an empty button (no row values)', props.Btn)
  const tb = loose.blocks.find((b) => b.type === 'button'), tpl = tb && tb.actions[0]
  eq('block: old template button → button block inserting its children', [loose.blocks.map((b) => b.type), tb && tb.label, tpl && tpl.type, tpl && tpl.where, tpl && tpl.blocks.slice(0, 3).map((b) => [b.type, b.html, b.indent || 0])],
    [['p', 'button'], 'Add task', 'insert', 'below', [['todo', 'New task', 0], ['p', 'Notes', 0], ['p', 'Deep', 1]]])
  ok(tpl && tpl.blocks[3] && tpl.blocks[3].html.includes(`data-page="${child.id}"`) && !tpl.blocks[3].html.includes('data-notion'), 'block: a page mention inside the template points to the imported page', tpl && tpl.blocks[3])
  eq('db: status groups and colors', props.Status.options.map((o) => [o.name, o.group, o.color]), [['Not started', 'todo', 'default'], ['In progress', 'doing', 'blue'], ['Done', 'done', 'green']])
  eq('db: property description (이슈 #29) — string kept, null → none', [props.Note.desc, 'desc' in props.Est, 'desc' in props.Name], ['What went well\nand why', false, false])
  eq('db: number format · ID prefix and next', [props.Est.format, props.ID.prefix, props.ID.next], ['comma', 'T', 4])
  ok(props.Project.db === projects.id && props.Project.pair === pprops.Tasks.id && pprops.Tasks.type === 'relation' && pprops.Tasks.pair === props.Project.id, 'db: dual relation keeps its pair', [props.Project, pprops.Tasks])
  eq('db: rollup through the relation', [props['Proj count'].rel, props['Proj count'].target, props['Proj count'].calc], [props.Project.id, 'title', 'count'])
  eq('db: relation to a data source not shared → text · its rollup → value', [pprops.Hidden.type, pprops.Total.type], ['text', 'number'])
  ok(!JSON.stringify(d.pages).includes('"nid"'), 'db: no import bookkeeping left in the document')
  const rows = d.pages.filter((p) => p.parent === tasks.id), [r1, r2, r3] = rows
  eq('rows: order and titles', rows.map((r) => r.title), ['Write spec', 'Ship', ''])
  const opt = (p, name) => (p.options.find((o) => o.name === name) || {}).id
  const ppl = d.people || [], who = (n) => ppl.find((x) => x.name === n) || {}
  const v1 = r1.props
  eq('row values: status · tags · date · checkbox · number · url · people · formula · ID · text · select',
    [v1[props.Status.id], v1[props.Tags.id], v1[props.Due.id], v1[props.Done.id], v1[props.Est.id], v1[props.Link.id], v1[props.Owner.id], v1[props.Score.id], v1[props.ID.id], v1[props.Note.id], v1[props.Kind.id]],
    [opt(props.Status, 'In progress'), [opt(props.Tags, 'red'), opt(props.Tags, 'ux')], '2026-04-01', undefined, 1200, 'https://example.com/spec', [who('Kim').id], 2400, 1, 'note 1', opt(props.Kind, 'Bug')])
  ok(Array.isArray(v1[props.Attach.id]) && v1[props.Attach.id][0].name === 'a.txt' && /^asset:file-/.test(v1[props.Attach.id][0].src), 'row values: hosted file property → asset', v1[props.Attach.id])
  eq('row values: relation → row ids', v1[props.Project.id], [one('Alpha').id])
  const localDue = await page.evaluate(() => { const x = new Date('2026-04-02T09:30:00.000+09:00'), p = (n) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}` })
  eq('row values: time with offset → local time · checked · empty formula left out', [r2.props[props.Due.id], r2.props[props.Done.id], props.Score.id in r2.props], [localDue, true, false])
  eq('row values: relation over 25 (has_more) is read in full', r2.props[props.Project.id], [one('Alpha').id, one('Beta').id])
  eq('row values: untitled row · person known only by id (name from GET /users)', [r3.title, r3.props[props.Owner.id], r3.props[props.ID.id]], ['', [who('Lee').id], 3])
  eq('row: icon · body · created', [r1.icon, r1.blocks.map((b) => b.html), r1.created], ['📝', ['Row body'], T0])
  const alpha = one('Alpha')
  eq('row values (other DB): relation back · text for the unshared relation · rollup value', [alpha.props[pprops.Tasks.id], alpha.props[pprops.Hidden.id], alpha.props[pprops.Total.id]], [[r1.id, r2.id], 'Loose', 5])
  eq('db: icon', tasks.icon, '✅')
  eq('formula: date text → date property', [props.When.type, r1.props[props.When.id], r2.props[props.When.id]], ['date', '2026-04-01', '2026-04-02T15:30'])

  // ---- 보기 ----
  const tv = tasks.db.views, vb = (name) => tv.find((v) => v.name === name)
  eq('views: names and types in Notion order (map → table)', tv.map((v) => [v.name, v.type]), [['All', 'table'], ['Board', 'board'], ['Cal', 'calendar'], ['By project', 'table'], ['Places', 'table'], ['Plan', 'timeline'], ['Weeks', 'list']])
  const all = vb('All')
  eq('view: sort by name', all.sorts, [{ prop: props.Due.id, desc: true }])
  eq('view: "or" filter with a relative date and a checkbox (by property id)', [all.filterOp, all.filters], ['or', [{ prop: props.Due.id, op: 'after', value: 'one_week_ago' }, { prop: props.Done.id, op: 'unchecked', value: '' }]])
  eq('view: hidden · widths · column order', [all.hidden, all.widths, all.order], [[props.Tags.id], { [props.Status.id]: 120, title: 300 }, [props.Status.id, 'title', props.Tags.id, props.Due.id]])
  const bd = vb('Board')
  eq('view: board grouped by status group', [bd.group, bd.groupCfg], [props.Status.id, { by: 'group' }])
  eq('view: board filter keeps what it can (the person condition → member, "me" is dropped)', bd.filters, [{ prop: props.Kind.id, op: 'is', value: opt(props.Kind, 'Bug') }, { prop: props.Est.id, op: 'gt', value: 10 }, { prop: props.Owner.id, op: 'has', value: who('Kim').id }])
  ok(bd.hidden.includes(props.Status.id) && !bd.hidden.includes(props.Tags.id), 'view: cards show only the properties turned on', bd.hidden)
  eq('view: calendar date · past month → two relative conditions', [vb('Cal').date, vb('Cal').filters], [props.Due.id, [{ prop: props.Due.id, op: 'on_after', value: 'one_month_ago' }, { prop: props.Due.id, op: 'on_before', value: 'today' }]])
  eq('view: grouped by relation, ascending, empty groups hidden', [vb('By project').group, vb('By project').groupCfg], [props.Project.id, { sort: 'asc', hideEmpty: true }])
  const pl = vb('Plan')
  eq('view: timeline date · zoom · table columns', [pl.date, pl.timeline.unit, pl.timeline.cols], [props.Due.id, 'week', [props.Status.id]])
  eq('view: grouped by week starting on Monday (start_day_of_week 1)', [vb('Weeks').group, vb('Weeks').groupCfg], [props.Due.id, { by: 'week', weekStart: 1, sort: 'asc' }])
  eq('views: other database keeps only its own views', projects.db.views.map((v) => v.name), ['Projects'])

  // ---- 구성원 · 작성자 · 멘션 · 댓글 ----
  eq('people: only the members the import points at, linked by Notion id (guest named by the mention)', ppl.map((x) => [x.name, x.notion, x.email || '']).sort(),
    [['Guest', dl(GUEST), ''], ['Kim', dl(KIM), 'kim@example.com'], ['Lee', dl(LEE), 'lee@example.com']])
  ok(/^(asset:img-|https:\/\/example\.com\/kim\.png$)/.test(who('Kim').avatar || '') && !who('Lee').avatar, 'people: avatar (downloaded, else its address) · none when Notion has none', ppl)
  eq('author: page created by · last edited by (stamped with the edit time) → members', [home.by, home.editor, child.editor.id, r1.by], [who('Kim').id, { id: who('Lee').id, at: T1E }, who('Guest').id, who('Kim').id])
  ok(rich.html.includes(`<span data-person="${who('Kim').id}">@Kim</span>`), 'mention: user mention → person mention of the member', rich.html)
  ok(child.blocks.some((b) => String(b.html || '').includes(`<span data-person="${who('Guest').id}">@Guest</span>`)), 'mention: guest (not in GET /users) is named by the mention text')
  const thr = (p) => (p.comments || []).map((t) => [t.block || '', t.items.map((c) => [c.text, c.by, c.created])])
  eq('comments: page discussion with its reply in time order · heading block discussion (guest, attachment only)', thr(home),
    [['', [['Looks good', who('Kim').id, '2026-01-03T00:00:00.000Z'], ['Thanks!', who('Lee').id, '2026-01-04T00:00:00.000Z']]],
      [h1.id, [['Rename this?', who('Guest').id, '2026-01-05T00:00:00.000Z'], ['(첨부 파일)', who('Kim').id, '2026-01-06T00:00:00.000Z']]]])
  eq('comments: on a database row', thr(r1), [['', [['Row note', who('Lee').id, '2026-01-07T00:00:00.000Z']]]])
  ok(N.log.some((x) => x.key === 'GET /v1/comments') && !thr(child).length, 'comments: asked per page and block · none where Notion has none')

  // ---- 링크된 보기 ----
  ok(!d.pages.some((p) => p.title === 'New database'), 'linked view: the empty "New database" source is not imported', d.pages.map((p) => p.title))
  const lks = child.blocks.filter((b) => b.type === 'database')
  eq('linked view: one linked block whose tabs show different sources, in tab order', lks.map((b) => [b.db, b.views.map((v) => [v.name, v.type, v.db || null])]),
    [[tasks.id, [['Open tasks', 'table', null], ['Project list', 'list', projects.id]]]])
  eq('linked view: its own filter and sort', [lks[0].views[0].filters, lks[0].views[0].sorts], [[{ prop: props.Status.id, op: 'is_not', value: opt(props.Status, 'Done') }], [{ prop: 'title', desc: false }]])
  ok(new Set([...tv, ...lks.flatMap((b) => b.views)].map((v) => v.id)).size === tv.length + 2, 'linked view: view ids are unique in the document')

  // ---- 화면 ----
  ok(await page.evaluate(() => location.hash), 'opens the first imported page')
  await page.waitForSelector('.blk')
  ok(await page.evaluate(() => document.querySelectorAll('.blocks .blk').length > 20), 'render: Home page draws its blocks')
  eq('render: person mention · page discussion authors · last edited by in the page meta', await page.evaluate(() => [
    [...document.querySelectorAll('.blocks .txt span.pmention')].map((s) => s.textContent),
    [...document.querySelectorAll('.cm-page .cm-meta .person .pn')].map((s) => s.textContent),
    (document.querySelector('.page-meta .person .pn') || {}).textContent]), [['@Kim'], ['Kim', 'Lee'], 'Lee'])
  await page.evaluate((id) => { location.hash = '#p/' + id }, tasks.id)
  await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.querySelectorAll('.db-table .db-tr[data-row]').length === 2), 'render: the first view filters its rows (due after a week ago or not done)', await page.evaluate(() => document.querySelectorAll('.db-table .db-tr[data-row]').length))
  // 또는(or)으로 묶인 필터는 "규칙 n개" 칩 하나로 접히고, 전체 식은 칩의 툴팁에 보인다
  ok(/1주 전/.test(await page.evaluate(() => (document.querySelector('.db .db-chip.grp') || {}).title || '')), 'render: the relative date shows in the filter bar', await page.evaluate(() => (document.querySelector('.db .db-chips') || {}).outerHTML))
  ok(await page.evaluate(() => [...document.querySelectorAll('.db-table .db-tr[data-row] .person .pn')].some((s) => s.textContent === 'Kim')), 'render: person cells show the member chip')
  await page.evaluate((id) => { location.hash = '#p/' + id }, child.id)
  await page.waitForTimeout(300)
  const lkState = () => page.evaluate(() => [...document.querySelectorAll('.blocks .db[data-lk]')].map((el) => [el.dataset.db, (el.querySelector('.db-linked-title') || {}).textContent,
    [...el.querySelectorAll('.db-tab[data-view]')].map((t) => (t.classList.contains('on') ? '*' : '') + t.textContent), [...el.querySelectorAll('[data-row]')].length > 0]))
  eq('render: the linked view is one block with both tabs, the first shows its source', await lkState(), [[tasks.id, 'Tasks', ['*Open tasks', 'Project list'], true]])
  await page.click('.blocks .db[data-lk] .db-tab[data-view]:not(.on)')
  await page.waitForTimeout(200)
  eq('render: the other tab switches the block to its own source', await lkState(), [[projects.id, 'Projects', ['Open tasks', '*Project list'], true]])
  const plId = lks[0].views[1].id
  eq('linked view: the tab is found under its own source', await page.evaluate(({ db, v }) => [!!window.__ev(`viewOf(${JSON.stringify(db)}, ${JSON.stringify(v)})`), window.__ev(`dbAllViews(dbPageOf(${JSON.stringify(db)})).some((x) => x.id === ${JSON.stringify(v)})`), window.__ev(`viewKey(${JSON.stringify(db)}, ${JSON.stringify(v)})`)], { db: projects.id, v: plId }),
    [true, true, lks[0].id])
  await page.click('.blocks .db[data-lk] .db-tab.add')
  await page.click('.menu .item:has-text("보드")')
  await page.waitForTimeout(200)
  const added = (await doc()).pages.find((p) => p.id === child.id).blocks.find((b) => b.id === lks[0].id).views
  eq('linked view: a view added on that tab gets its source', added.map((v) => [v.type, v.db || null]), [['table', null], ['list', projects.id], ['board', projects.id]])
  eq('render: the added tab shows that source', (await lkState())[0].slice(0, 3), [projects.id, 'Projects', ['Open tasks', 'Project list', '*보드']])
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200)
  await page.click('.blocks .db[data-lk] .db-tab[data-view]:first-child')
  await page.waitForTimeout(200)
  eq('render: back to the first tab', (await lkState())[0].slice(0, 3), [tasks.id, 'Tasks', ['*Open tasks', 'Project list']])

  // ---- 시크릿: 기억은 이 브라우저에만 ----
  eq('secret: remembered in localStorage when asked', await page.evaluate(() => JSON.parse(localStorage.getItem('offidia:notion') || 'null')), { token: TOKEN })
  ok(!(await page.evaluate(() => window.offidia.serialize())).includes(TOKEN), 'secret: never in the saved file')
  await ev('void notionImportFlow()')
  await page.waitForSelector('.modal .ni-token')
  eq('secret: next time the dialog is filled in', await page.evaluate(() => [document.querySelector('.ni-token').value, document.querySelector('.ni-keep').checked]), [TOKEN, true])
  await btn('취소').click()

  // ---- 실행 취소 한 번 ----
  await page.evaluate(() => document.activeElement && document.activeElement.blur())
  await page.keyboard.press('Control+z'); await page.waitForTimeout(250)
  eq('undo: one step removes the whole import', (await doc()).pages.length, n0)
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(250)
  eq('redo: brings it back', (await doc()).pages.length, n0 + 12)

  // ---- 스크립트 API: only · parent ----
  const homeId = home.id
  const pApi = page.evaluate(({ tok, id, parent }) => window.offidia.importNotion({ token: tok, only: [id], parent }), { tok: TOKEN, id: LOOSE, parent: homeId })
  await page.evaluate((id) => { location.hash = '#p/' + id }, homeId)
  await modalTitle('노션 가져오기 완료')
  await btn('확인').click()
  const res = await pApi
  ok(res && res.pages === 1 && res.databases === 0 && res.icons === 1 && res.requests > 0, 'api: importNotion({ only }) imports just that page', res)
  const d2 = await doc(), looses = d2.pages.filter((p) => p.title === 'Loose')
  const sub = looses.find((p) => p.parent === homeId)
  ok(looses.length === 2 && sub, 'api: parent puts it under the given page', looses.map((p) => p.parent))
  const hb2 = d2.pages.find((p) => p.id === homeId).blocks
  ok(sub && hb2[hb2.length - 1].type === 'page' && hb2[hb2.length - 1].page === sub.id, 'api: parent page gets a link block to it')

  // ---- 남은 시간 글 ----
  // 남은 시간: 페이지(10초씩) · 행(1초씩) 따로 잰 평균 × 남은 수. 끝날 시각은 천천히 따라가고 글은 3초마다
  const TC = await page.evaluate(() => new Date(2026, 0, 1, 15, 0).getTime())
  await ev(`window.__eta = { n: 20, est: 70, estK: { page: 30, row: 40 }, nK: { page: 10, row: 10 }, rate: { page: [100000, 10], row: [10000, 10] }, replayed: 0, eta: { end: 0, at: 0, shown: 0, text: '' } }`)
  const clock = (ms) => page.evaluate((t) => new Date(t).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }), ms)
  eq('eta: pages and rows are timed apart → time left and clock time', await ev(`notionEta(window.__eta, ${TC})`), `20 / 70개 · 남은 시간 약 4분 · ${await clock(TC + 230000)}쯤 끝남`)
  await ev('window.__eta.rate.row = [100000, 10]') // 행이 갑자기 열 배 느려짐 → 목표는 20 × 10초 + 30 × 10초 ≈ 8분
  eq('eta: the text holds for 3 seconds', await ev(`notionEta(window.__eta, ${TC + 1000})`), `20 / 70개 · 남은 시간 약 4분 · ${await clock(TC + 230000)}쯤 끝남`)
  ok(/남은 시간 약 4분 · /.test(await ev(`notionEta(window.__eta, ${TC + 3000})`)), 'eta: a sudden change does not jump the estimate at once', await ev('window.__eta.eta.text'))
  ok(/남은 시간 약 8분 · /.test(await ev(`notionEta(window.__eta, ${TC + 300000})`)), 'eta: it settles on the new pace', await ev('window.__eta.eta.text'))
  eq('eta: too few items yet', await ev('notionEta({ n: 3, est: 9, estK: { page: 9, row: 0 }, nK: { page: 3, row: 0 }, rate: { page: [3, 2], row: [0, 0] }, replayed: 0, eta: {} })'), '3 / 9개 · 남은 시간을 재는 중…')
  eq('eta: while reusing saved responses', await ev('notionEta({ n: 3, est: 9, estK: { page: 9, row: 0 }, nK: { page: 3, row: 0 }, rate: { page: [0, 0], row: [0, 0] }, replayed: 40, eta: {} })'), '3 / 9개 · 읽어 둔 응답 40개를 다시 쓰는 중(이어서 가져오기)')
  eq('eta: past the estimate', await ev('notionEta({ n: 12, est: 9, rate: { page: [0, 0], row: [0, 0] }, replayed: 0, eta: {} })'), '12 / 12개 · 거의 다 읽었습니다')
  eq('eta: durations are rounded more when long', await ev('[20000, 5, 23, 90, 125, 120].map((m) => notionDur(m > 1000 ? m : m * 60000))'), ['1분 안', '5분', '25분', '1시간 30분', '2시간 10분', '2시간'])
  const staleCase = (exp, files) => ev(`notionStale({ results: [{ image: { file: { url: 'https://s3.example/x.png?sig=1', expiry_time: '${exp}' } } }] }, new Set(${JSON.stringify(files)}))`)
  eq('resume: a saved response with an expired file link is asked again unless that file was saved', [await staleCase('2000-01-01T00:00:00Z', []), await staleCase('2000-01-01T00:00:00Z', ['https://s3.example/x.png']), await staleCase('2999-01-01T00:00:00Z', [])], [true, false, false])

  // ---- 중간 중단: 문서는 그대로, 읽은 것은 남는다 ----
  const idbCount = () => page.evaluate(() => new Promise((resolve) => {
    const r = indexedDB.open('offidia-notion')
    r.onsuccess = () => {
      const db = r.result, names = ['res', 'file', 'run'].filter((n) => db.objectStoreNames.contains(n))
      if (!names.length) { db.close(); resolve({ res: 0, file: 0, run: 0 }); return }
      const tx = db.transaction(names), out = { res: 0, file: 0, run: 0 }
      for (const n of names) { const q = tx.objectStore(n).count(); q.onsuccess = () => { out[n] = q.result } }
      tx.oncomplete = () => { db.close(); resolve(out) }
    }
    r.onerror = () => resolve(null)
  }))
  const toastText = () => page.evaluate(() => (document.querySelector('.toast:not([hidden])') || {}).textContent || '')
  const apiSince = (i) => N.log.slice(i).map((x) => x.key).filter((k) => !k.startsWith('S3 ') && k !== 'GET /v1/users/me' && k !== 'POST /v1/search')
  const QKEY = `POST /v1/data_sources/${dl(DS_TASKS)}/query`
  const n2 = d2.pages.length
  N.delay.set(QKEY, 3000)
  let mark = N.log.length
  const pCancel = page.evaluate(({ tok, id }) => window.offidia.importNotion({ token: tok, only: [id] }), { tok: TOKEN, id: HOME })
  await page.waitForFunction(() => [...document.querySelectorAll('.modal h2')].some((h) => h.textContent === '노션에서 가져오는 중'))
  for (let i = 0; i < 200 && !N.log.slice(mark).some((x) => x.key === QKEY); i++) await sleep(25)
  const eta = await page.evaluate(() => (document.querySelector('.modal .x-eta') || {}).textContent || '')
  ok(/^\d+ \/ 8개 · /.test(eta), 'eta: shown under the bar, counting the pages · data sources · rows under the picked page (8)', eta)
  ok(await btn('중단').count() === 1, 'stop: the button says stop (resumable)')
  await btn('중단').click()
  eq('stop: importNotion resolves null', await pCancel, null)
  eq('stop: document unchanged', (await doc()).pages.length, n2)
  ok(/중단.*이어서/.test(await toastText()), 'stop: says it can resume', await toastText())
  ok(!(await page.$('.modal-back')), 'stop: no dialog left open')
  const kept = await idbCount()
  ok(kept && kept.run === 1 && kept.res > 10 && kept.file >= 2, 'stop: responses · files · the run are kept in IndexedDB', kept)
  const firstRun = apiSince(mark)
  N.delay.delete(QKEY)

  // ---- 고르기 화면: 지난번 가져오기를 되살린다(시작하지 않고 닫아도 남는다) ----
  await ev('openImportDialog()')
  await btn('노션에서').click()
  await page.waitForSelector('.modal .ni-token')
  await page.press('.ni-token', 'Enter')
  await page.waitForSelector('.modal .ni-list')
  const again = await page.evaluate(() => [document.querySelector('.ni-again') ? document.querySelector('.ni-again').textContent : '', !!(document.querySelector('.ni-resume') || {}).checked,
    [...document.querySelectorAll('.ni-item input')].map((x) => x.checked)])
  ok(/중단한 가져오기가 있습니다/.test(again[0]) && /\d+ \/ 8개까지 읽었습니다/.test(again[0]) && /읽어 둔 응답 \d+개 · 파일 \d+개/.test(again[0]), 'pick: tells about the stopped import and how far it got', again[0])
  eq('pick: resume is on, and the stopped import\'s items are picked', [again[1], again[2]], [true, [true, false, false]])
  await btn('취소').click()
  eq('pick: closing it keeps what was read', (await idbCount()).run, 1)

  // ---- 이어서 가져오기 ----
  mark = N.log.length
  const pRes = page.evaluate(({ tok, id }) => window.offidia.importNotion({ token: tok, only: [id] }), { tok: TOKEN, id: HOME })
  await modalTitle('노션 가져오기 완료')
  await btn('확인').click()
  const resumed = await pRes, resumedApi = apiSince(mark)
  const viewKeys = firstRun.filter((k) => /^GET \/v1\/views\/\w/.test(k)) // 보기 하나씩(목록은 로그 키에 데이터베이스 id가 없어 뺀다)
  ok(viewKeys.length >= 7 && viewKeys.every((k) => !resumedApi.includes(k)), 'resume: what was read before the stop is not asked again', viewKeys.filter((k) => resumedApi.includes(k)))
  ok(resumedApi.includes(QKEY), 'resume: goes on from where it stopped')
  for (let i = 0; i < 40 && (await idbCount()).res; i++) await sleep(50)
  eq('resume: cleared after it finishes', await idbCount(), { res: 0, file: 0, run: 0 })

  // ---- 처음부터 다시: 결과가 같다 ----
  mark = N.log.length
  const pFresh = page.evaluate(({ tok, id }) => window.offidia.importNotion({ token: tok, only: [id] }), { tok: TOKEN, id: HOME })
  await modalTitle('노션 가져오기 완료')
  await btn('확인').click()
  const fresh = await pFresh, freshApi = apiSince(mark)
  ok(resumedApi.length < freshApi.length - 10, 'resume: far fewer Notion requests than a full import', [resumedApi.length, freshApi.length])
  const counts = (r) => r && [r.pages, r.databases, r.rows, r.files, r.icons, r.skipped.length]
  eq('resume: same result as a full import', counts(resumed), counts(fresh))
  const d3 = await doc(), homes = d3.pages.filter((p) => p.title === 'Home' && p.parent == null).slice(-2)
  const shape = (pg) => pg.blocks.map((b) => b.type + (b.src ? ':' + b.src : '') + (b.type === 'database' ? ':' + d3.pages.filter((x) => x.parent === b.db).map((x) => x.title).join('|') : ''))
  ok(homes.length === 2 && JSON.stringify(shape(homes[0])) === JSON.stringify(shape(homes[1])), 'resume: the resumed page is block for block the same (files too)', homes.map(shape))

  // ---- 접어 두고 편집하기 · 가져오는 중 미리 보기 ----
  await page.evaluate((id) => { location.hash = '#p/' + id }, homeId)
  await page.waitForTimeout(200)
  const nBefore = (await doc()).pages.length
  N.delay.set(QKEY, 2500)
  const pFold = page.evaluate(({ tok, id }) => window.offidia.importNotion({ token: tok, only: [id] }), { tok: TOKEN, id: HOME })
  await page.waitForFunction(() => [...document.querySelectorAll('.modal h2')].some((h) => h.textContent === '노션에서 가져오는 중'))
  await page.click('.modal .imp-fold')
  ok(!(await page.$('.modal-back')) && await page.isVisible('.imp-pill'), 'fold: the window becomes a small bar and the document is usable')
  eq('fold: a second import while one runs is refused and shows the running one', await page.evaluate((tok) => window.offidia.importNotion({ token: tok }), TOKEN), null)
  ok(await page.$('.modal-back') && !(await page.$('.imp-pill')), 'fold: … by opening its window again')
  await page.click('.modal .imp-fold')
  await page.click('[data-edit="title"]')
  await page.keyboard.press('End')
  await page.keyboard.type(' Z')
  await page.click('.imp-pill .imp-pv')
  await page.waitForSelector('.modal.ipv')
  await page.waitForFunction(() => /Child/.test((document.querySelector('.ipv-tree') || {}).textContent || ''))
  const pv = await page.evaluate(() => ({ head: document.querySelector('.ipv-view h1').textContent, busy: !!document.querySelector('.ipv-tree .ipv-item .ipv-busy'),
    icon: !!document.querySelector('.ipv-tree .ipv-item img[src^="data:image"]'), extra: window.__ev('EXTRA_ASSETS !== null') }))
  ok(/Home/.test(pv.head) && pv.busy && pv.icon && pv.extra, 'preview: tree of what was read so far, the page still being read is marked, icons not yet in the document show', pv)
  await page.click('.ipv-view .ipv-link:has-text("Child")')
  await page.waitForTimeout(100)
  const pvChild = await page.evaluate(() => [document.querySelector('.ipv-view h1').textContent, document.querySelector('.ipv-view').textContent.includes('Child body'), !!document.querySelector('.ipv-item.on')])
  ok(/Child/.test(pvChild[0]) && pvChild[1] && pvChild[2], 'preview: a sub-page line opens that page, read-only', pvChild)
  await page.keyboard.press('Escape')
  ok(!(await page.$('.modal.ipv')) && await ev('EXTRA_ASSETS === null'), 'preview: closes with Esc')
  await page.waitForSelector('.imp-pill.done', { timeout: 20000 })
  N.delay.delete(QKEY)
  eq('fold: when done it does not move away from the page being edited', await page.evaluate(() => location.hash), '#p/' + homeId)
  const dF = await doc()
  ok(dF.pages.length > nBefore && dF.pages.find((p) => p.id === homeId).title === 'Home Z', 'fold: the import went in and the edit made meanwhile is kept', [dF.pages.length, nBefore, dF.pages.find((p) => p.id === homeId).title])
  await page.evaluate(() => document.activeElement && document.activeElement.blur())
  await page.keyboard.press('Control+z'); await page.waitForTimeout(250)
  const dU = await doc()
  eq('fold: one undo removes just the import, not the edit', [dU.pages.length, dU.pages.find((p) => p.id === homeId).title], [nBefore, 'Home Z'])
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(250)
  const folded = await pFold
  eq('fold: importNotion resolves when done, with the same result', counts(folded), counts(fresh))
  await page.click('.imp-pill .imp-main')
  await modalTitle('노션 가져오기 완료')
  await btn('열기').click()
  await page.waitForTimeout(200)
  const at = await page.evaluate(() => location.hash.slice(3))
  ok(at !== homeId && (await doc()).pages.find((p) => p.id === at && p.title === 'Home'), 'fold: the result lets you open the imported page', at)
  await page.evaluate(() => { location.hash = '' })

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 5))
  await T.browser.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
