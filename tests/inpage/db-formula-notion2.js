(async () => {
  // 노션 수식 2.0(이슈 #10): 목록 · current · index · 관계형 행(current.prop) · 사람 · style · link 와 그 밖의 함수
  const E = window.__ev
  const out = []
  const ok = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); out.push((g === w ? 'ok   ' : 'FAIL ') + name + (g === w ? '' : ` got ${g} want ${w}`)) }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.from(r.querySelectorAll(s))
  const doc = { format: 'offidia/notes', version: 1, title: 't', home: 'h',
    people: [{ id: 'u1', name: '김민수', email: 'minsu@example.com' }, { id: 'u2', name: 'Lee', email: 'lee@example.com' }],
    pages: [
      { id: 'h', title: 'home', blocks: [{ id: 'b1', type: 'database', db: 'P' }, { id: 'b2', type: 'database', db: 'T' }] },
      { id: 'P', title: '프로젝트', parent: 'h', blocks: [], db: { props: [
        { id: 'title', name: '이름', type: 'title' },
        { id: 'rel', name: '작업', type: 'relation', db: 'T', pair: 'rp' },
        { id: 'fr', name: '끝난 작업', type: 'formula', expr: 'prop("작업").filter(current.prop("상태") == "완료")' },
        { id: 'fs', name: '꾸밈', type: 'formula', expr: 'style(prop("이름"), "b", "red") + " " + link("열기", "https://example.com")' },
        { id: 'fc', name: '고리', type: 'formula', expr: 'prop("작업").map(current.prop("역"))' },
      ], views: [{ id: 'v1', type: 'table' }] } },
      { id: 'p1', title: '알파', parent: 'P', blocks: [], props: { rel: ['t1', 't2'] } },
      { id: 'p2', title: '베타', parent: 'P', blocks: [], props: {} },
      { id: 'T', title: '작업', parent: 'h', blocks: [], db: { props: [
        { id: 'title', name: '이름', type: 'title' },
        { id: 'st', name: '상태', type: 'status', options: [{ id: 'o1', name: '진행 중', color: 'blue' }, { id: 'o2', name: '완료', color: 'green' }] },
        { id: 'n', name: '시간', type: 'number' },
        { id: 'who', name: '담당', type: 'person' },
        { id: 'cb', name: '만든 사람', type: 'created_by' },
        { id: 'rp', name: '프로젝트', type: 'relation', db: 'P', pair: 'rel' },
        { id: 'f2', name: '두배', type: 'formula', expr: 'prop("시간") * 2' },
        { id: 'back', name: '역', type: 'formula', expr: 'prop("프로젝트").map(current.prop("고리"))' },
      ], views: [{ id: 'v1', type: 'table' }] } },
      { id: 't1', title: '작업1', parent: 'T', by: 'u1', blocks: [], props: { st: 'o2', n: 3, who: ['u1', 'u2'], rp: ['p1'] } },
      { id: 't2', title: '작업2', parent: 'T', by: 'u2', blocks: [], props: { st: 'o1', n: 5, who: ['u2'], rp: ['p1'] } },
    ] }
  ok('loadDoc', window.offidia.loadDoc(doc), true)
  E('setMode("edit")')
  const fx = (expr, row = 'p1', db = 'P') => E(`(() => { const dbp = dbPageOf('${db}'); const f = fxCompile(${JSON.stringify(expr)}); if (f.err) return 'ERR ' + f.err; try { return fxOut(fxEval(f.ast, { row: pageById('${row}'), dbp })) } catch (e) { return 'ERR ' + e.message } })()`)
  const raw = (expr, row = 'p1', db = 'P', then = 'v') => E(`(() => { const f = fxCompile(${JSON.stringify(expr)}); const v = fxEval(f.ast, { row: pageById('${row}'), dbp: dbPageOf('${db}') }); return ${then} })()`)
  const isErr = (v) => String(v).startsWith('ERR')
  // ---- 목록 · current · index (노션 도움말의 예)
  ok('list literal', fx('[1, 2, 3].map(current * 2)'), '2, 4, 6')
  ok('empty list', fx('[].length()'), 0)
  ok('map index', fx('map([1, 2, 3], current + index)'), '1, 3, 5')
  ok('filter', fx('filter([1, 2, 3], current > 1)'), '2, 3')
  ok('find', fx('find(["a", "b", "c"], current == "b")'), 'b')
  ok('findIndex', fx('findIndex([1, 2, 3], current > 1)'), 1)
  ok('findIndex none', fx('findIndex([1, 2, 3], current > 100)'), -1)
  ok('some every', fx('some([1, 2, 3], current == 2) and every([1, 2, 3], current > 0)'), true)
  ok('filter index', fx('[5, 6, 7].filter(index != 1)'), '5, 7')
  ok('nested current', fx('[[1, 2], [3]].map(current.map(current * 10).join("+")).join(" | ")'), '10+20 | 30')
  ok('reverse', fx('reverse(["green", "eggs", "ham"])'), 'ham, eggs, green')
  ok('unique', fx('unique([1, 1, 2])'), '1, 2')
  ok('includes list', fx('includes(["a", "b", "c"], "b") and not includes([1, 2], 3)'), true)
  ok('concat lists', fx('concat([1, 2], [3, 4]).length()'), 4)
  ok('at negative', fx('at([1, 2, 3], -1)'), 3)
  ok('sum list', fx('sum([1, 2, 3], 4, 5)'), 15)
  ok('split', fx('split("apple,pear,orange", ",").length()'), 3)
  ok('split first', fx('"T-12".split("-").first()'), 'T')
  ok('match', fx('match("Notion 123 Notion 456", "\\\\d+")'), '123, 456')
  ok('let/lets examples', fx('let(radius, 4, round(pi() * radius ^ 2)) + lets(a, "Hello", b, "world", " " + a + " " + b)'), '50 Hello world')
  ok('math functions', fx('add(5, 10) + subtract(5, 10) + multiply(5, 10) + divide(5, 10)'), 60.5)
  ok('add text', fx('add("a", 1)'), 'a1')
  ok('equal unequal', fx('equal(1, 1) and unequal(1, 2)'), true)
  ok('=== !==', fx('1 === 1 and 1 !== 2'), true)
  ok('week', fx('week(parseDate("2023-01-02")) * 100 + week(parseDate("2026-12-17"))'), 151)
  // ---- formatDate 주 번호 · 그 밖의 moment 토큰(이슈 #28). 기대값은 한국어 노션에서 같은 식으로 얻은 값(2026-12-19)
  const tok = 'W|WW|Wo|w|ww|wo|GGGG|GG|gggg|Q|Do|DDD|DDDD|E|e|k|kk|SSS|MMM|dd|dddd'
  ok('formatDate tokens 12-19', fx(`formatDate(parseDate("2026-12-19"), "${tok}")`), 'W|51|51주|w|51|51주|2026|26|2026|4|19일|353|353|6|6|24|24|000|12월|토|토요일')
  ok('formatDate tokens 12-20 sunday', fx(`formatDate(parseDate("2026-12-20"), "${tok}")`), 'W|51|51주|w|52|52주|2026|26|2026|4|20일|354|354|7|0|24|24|000|12월|일|일요일')
  ok('formatDate tokens year edge', fx(`formatDate(parseDate("2027-01-01"), "${tok}")`), 'W|53|53주|w|01|1주|2026|26|2026|1|1일|1|001|5|5|24|24|000|1월|금|금요일')
  ok('formatDate tokens 2021-01-03', fx(`formatDate(parseDate("2021-01-03"), "${tok}")`), 'W|53|53주|w|02|2주|2020|20|2020|1|3일|3|003|7|0|24|24|000|1월|일|일요일')
  ok('formatDate time tokens', fx('formatDate(dateAdd(dateAdd(parseDate("2026-01-05"), 15, "hours"), 4, "minutes"), "W|WW|[WW]|w|ww|h|hh|M|Mo|Qo|d|do|DDDo|S|SS|YY|H|HH|k|m|mm|s|ss|D|DD")'), 'W|02|WW|w|02|3|03|1|1월|1|1|1일|5일|0|00|26|15|15|15|4|04|0|00|5|05')
  const at1504 = 'dateAdd(dateAdd(parseDate("2026-01-05"), 15, "hours"), 4, "minutes")'
  ok('formatDate long formats · meridiem', fx(`formatDate(${at1504}, "A|a|LT|LTS|L|l|LL|ll|LLL|lll|LLLL|llll")`), '오후|오후|오후 3:04|오후 3:04:00|2026.01.05.|2026.01.05.|2026년 1월 5일|2026년 1월 5일|2026년 1월 5일 오후 3:04|2026년 1월 5일 오후 3:04|2026년 1월 5일 월요일 오후 3:04|2026년 1월 5일 월요일 오후 3:04')
  ok('formatDate midnight', fx('formatDate(dateAdd(parseDate("2026-12-20"), 30, "minutes"), "LT|A a|h|k|kk")'), '오전 12:30|오전 오전|12|24|24')
  // 노션이 글자 그대로 두는 토큰 · 한 덩어리로 읽는 토큰 · \ 이스케이프
  ok('formatDate notion literals', fx(`formatDate(${at1504}, "Y|YYYYY|YYYYYY|gg|ggggg|GGGGG|SSSS|SSSSSSSSS|Hmm|hmm|Hmmss|hmmss|MMMMM|WWW|DDDDD|ddddd|zzz")`), '2026|YYYYY|+002026|26|ggggg|GGGGG|000|000|Hmm|hmm|Hmmss|hmmss|1월|02W|0055|월요일1|' + E('fxTzName(new Date(2026, 0, 5)).repeat(2)'))
  ok('formatDate escape', fx(`formatDate(${at1504}, "\\\\YYYY|\\\\MM|\\\\LL|[a]|[LT]")`), 'YYYY|MM|LL|a|LT')
  ok('formatDate X x',fx('toNumber(formatDate(parseDate("2026-12-19"), "X")) * 1000 == timestamp(parseDate("2026-12-19")) and toNumber(formatDate(parseDate("2026-12-19"), "x")) == timestamp(parseDate("2026-12-19"))'), true)
  ok('formatDate Z ZZ', fx('test(formatDate(now(), "Z ZZ"), "^[+-]\\\\d\\\\d:\\\\d\\\\d [+-]\\\\d{4}$")'), true)
  ok('formatDate issue #28 example', fx('parseDate("2026-12-19").formatDate("MM(MMM)").upper().style("purple", "b") + "_W".style("gray") + parseDate("2026-12-19").formatDate("WW").style("purple")'), '12(12월)_W51')
  ok('comment', fx('1 + /* 메모 */ 2 /* 끝 */'), 3)
  ok('comment unclosed', isErr(fx('1 /* 메모')), true)
  ok('current outside', isErr(fx('current + 1')), true)
  ok('index outside', isErr(fx('index')), true)
  // ---- 관계형: 페이지 목록 · current.prop
  ok('relation as text', fx('prop("작업")'), '작업1, 작업2')
  ok('relation length', fx('prop("작업").length()'), 2)
  ok('relation empty', fx('empty(prop("작업"))', 'p2'), true)
  ok('relation contains title', fx('contains(prop("작업"), "작업1") and includes(prop("작업"), "작업2")'), true)
  ok('current.prop map', fx('prop("작업").map(current.prop("상태"))'), '완료, 진행 중')
  ok('current.prop filter', fx('prop("작업").filter(current.prop("상태") == "완료").length()'), 1)
  ok('notion guide example', fx('prop("작업").map(current.prop("상태")).filter(current == "완료").length()'), 1)
  ok('notion !== example', fx('prop("작업").filter(current.prop("상태") !== "완료").map(current.prop("이름")).join(", ")'), '작업2')
  ok('sum over relation', fx('sum(prop("작업").map(current.prop("시간")))'), 8)
  ok('formula over relation', fx('sum(prop("작업").map(current.prop("두배")))'), 16)
  ok('sort by key', fx('prop("작업").sort(current.prop("시간")).reverse().map(current.prop("이름"))'), '작업2, 작업1')
  ok('id', fx('id(prop("작업").first()) + "/" + id()'), 't1/p1')
  ok('id of empty', fx('id(prop("작업").first())', 'p2'), null)
  ok('unique pages', fx('unique(concat(prop("작업"), prop("작업"))).length()'), 2)
  ok('page equality', fx('prop("작업").first() == prop("작업").at(0) and prop("작업").first() != prop("작업").last()'), true)
  ok('current.prop unknown', isErr(fx('prop("작업").map(current.prop("없음"))')), true)
  ok('prop with two names', isErr(fx('prop("이름", "작업")')), true)
  ok('back relation', fx('prop("프로젝트").map(current.prop("이름") + ":" + current.prop("작업").length())', 't1', 'T'), '알파:2')
  ok('cycle across relation → empty', [E(`valText(pageById('p1'), propById(dbPageOf('P'), 'fc'))`), E(`valText(pageById('t1'), propById(dbPageOf('T'), 'back'))`)], ['', ''])
  // ---- 사람
  ok('person names', fx('prop("담당")', 't1', 'T'), '김민수, Lee')
  ok('person name()', fx('prop("담당").map(current.name()).join("/")', 't1', 'T'), '김민수/Lee')
  ok('person email()', fx('prop("담당").map(email(current)).join(", ")', 't1', 'T'), 'minsu@example.com, lee@example.com')
  ok('person == name', fx('prop("담당") == "Lee"', 't2', 'T'), true)
  ok('person contains', fx('contains(prop("담당"), "Lee")', 't1', 'T'), true)
  ok('created_by single', fx('prop("만든 사람").name() + " " + prop("만든 사람").email()', 't2', 'T'), 'Lee lee@example.com')
  ok('nested people in relation', fx('prop("작업").map(current.prop("담당").map(current.name()).join("/"))'), '김민수/Lee, Lee')
  // ---- style · unstyle · link
  ok('style text', fx('style("Notion", "b", "red")'), 'Notion')
  ok('style parts', raw('style("Notion", "b", "u", "blue", "gray_background")', 'p1', 'P', 'v.parts'), [{ t: 'Notion', b: true, u: true, color: 'blue', bg: 'gray' }])
  ok('style node', raw('style("Notion", "b", "red")', 'p1', 'P', 'fxNode(v).outerHTML'), '<span class="fxr"><span data-color="red"><b>Notion</b></span></span>')
  ok('style + text', raw('style("A", "b") + "B"', 'p1', 'P', 'fxNode(v).outerHTML'), '<span class="fxr"><b>A</b>B</span>')
  ok('style code bg', raw('style("x", "c", "red_background")', 'p1', 'P', 'fxNode(v).outerHTML'), '<span class="fxr"><span data-color="red_bg"><code>x</code></span></span>')
  ok('unstyle one', raw('unstyle(style("a", "b", "i"), "b")', 'p1', 'P', 'v.parts'), [{ t: 'a', i: true }])
  ok('unstyle all', raw('unstyle(style("a", "b"))', 'p1', 'P', 'typeof v + ":" + v'), 'string:a')
  ok('upper keeps style', raw('style("ab", "b").upper()', 'p1', 'P', 'v.parts'), [{ t: 'AB', b: true }])
  ok('style list', raw('["x", "y"].style("i")', 'p1', 'P', 'fxNode(v).outerHTML'), '<span class="fxr"><i>x</i>, <i>y</i></span>')
  ok('style unknown', isErr(fx('style("a", "rainbow")')), true)
  ok('styled == text', fx('style("a", "b") == "a" and length(style("abc", "i")) == 3'), true)
  ok('link', raw('link("Notion", "https://notion.so")', 'p1', 'P', 'fxNode(v).outerHTML'), '<span class="fxr"><a href="https://notion.so" target="_blank" rel="noopener">Notion</a></span>')
  ok('link blocks js:', raw('link("x", "javascript:alert(1)")', 'p1', 'P', 'fxNode(v).outerHTML'), '<span class="fxr">x</span>')
  ok('plain → no node', raw('"x"', 'p1', 'P', 'fxNode(v)'), null)
  // ---- 칸에 그리기 · 유형 · 편집기 검사
  E('go("h")'); await sleep(60)
  const cell = (db, row, prop) => $(`.db[data-db="${db}"] [data-row="${row}"][data-prop="${prop}"]`)
  ok('page chips in cell', $$('a.db-rel', cell('P', 'p1', 'fr')).map((a) => [a.getAttribute('href'), a.textContent.trim()]), [['#p/t1', '작업1']])
  ok('page chips kind', E(`effType(propById(dbPageOf('P'), 'fr'))`), 'text')
  ok('page chips text', E(`valText(pageById('p1'), propById(dbPageOf('P'), 'fr'))`), '작업1')
  const fs = cell('P', 'p1', 'fs')
  ok('styled cell', [!!(fs && $('.fxr [data-color="red"] b', fs)), fs && $('.fxr a', fs).getAttribute('href'), fs && fs.textContent], [true, 'https://example.com', '알파 열기'])
  ok('styled cell color', !!fs && getComputedStyle($('.fxr [data-color="red"]', fs)).color !== getComputedStyle(fs).color, true)
  ok('formulaCheck relation', E(`formulaCheck(dbPageOf('P'), 'prop("작업").map(current.prop("상태"))').sample`), '첫 행: 완료, 진행 중')
  ok('formulaCheck index ok', E(`formulaCheck(dbPageOf('P'), 'map([1], index)').sample`), '첫 행: 0')
  ok('formulaCheck index outside', String(E(`formulaCheck(dbPageOf('P'), 'index + 1').error`)).includes('map'), true)
  ok('formulaCheck map needs expr', !!E(`formulaCheck(dbPageOf('P'), 'map([1])').error`), true)
  ok('formulaCheck findIndex', E(`formulaCheck(dbPageOf('P'), 'findIndex(prop("작업"), current.prop("시간") > 4)').sample`), '첫 행: 1')
  // ---- 속성 이름 바꾸기: current.prop("…")은 다른 DB라 그대로
  ok('rename skips current.prop', E(`fxRenameProp('prop("상태") + current.prop("상태") + 상태', '상태', '단계')`), 'prop("단계") + current.prop("상태") + prop("단계")')
  ok('rename keeps index var', E(`fxRenameProp('map([1], index) + index', 'index', '번호')`), 'map([1], index) + index')
  // ---- 버튼: 수식의 페이지 · 사람 값은 id로 옮긴다
  ok('button relation from pages', E(`btnFromFx(fxEval(fxCompile('prop("작업").reverse()').ast, { row: pageById('p1'), dbp: dbPageOf('P') }), propById(dbPageOf('P'), 'rel')).list`), ['t2', 't1'])
  ok('button person from people', E(`btnFromFx(fxEval(fxCompile('prop("담당")').ast, { row: pageById('t1'), dbp: dbPageOf('T') }), propById(dbPageOf('T'), 'who')).list`), ['u1', 'u2'])
  return out.join('\n')
})()
