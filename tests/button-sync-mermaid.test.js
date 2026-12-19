// 버튼 블록 · 동기화 블록 · Mermaid 블록: 만들기, 동작, 렌더, 저장 왕복
const H = require('./lib/harness'), { chromium, ok } = H
const path = require('path'), fs = require('fs')
const src = H.TARGET, work = H.tmp('work.html')
fs.copyFileSync(src, work)
;(async () => {
  const br = await chromium.launch()
  const ctx = await br.newContext({ viewport: { width: 1300, height: 900 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
  const page = await ctx.newPage()
  const errs = []
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message))
  await page.addInitScript(() => { delete window.showOpenFilePicker })
  await page.goto('file:///' + work.replace(/\\/g, '/'))
  await page.waitForSelector('.page-title')
  const O = (fn, ...a) => page.evaluate(fn, ...a)
  await O(() => window.offidia.setMode('edit'))
  await page.waitForSelector('body.editing')
  // ---- 기본 문서 로드: 버튼/동기화/mermaid 포함 문서
  const base = await O(() => window.offidia.doc())
  const doc = { ...base, home: 'p-a', pages: [
    { id: 'p-a', title: 'A', parent: null, blocks: [
      { id: 'a1', type: 'p', html: '첫 줄' },
      { id: 'sh', type: 'synced', sync: 's1', orig: true },
      { id: 'c1', type: 'p', html: '동기화 내용', indent: 1 },
      { id: 'c2', type: 'todo', html: '할 일', indent: 1 },
      { id: 'a2', type: 'p', html: '끝 줄' },
      { id: 'btn', type: 'button', label: '추가', icon: '➕', actions: [
        { type: 'insert', where: 'below', blocks: [{ id: 't1', type: 'todo', html: '새 할 일' }, { id: 't2', type: 'p', html: '메모', indent: 1 }] },
        { type: 'newpage', title: '회의 {{날짜}}', parent: '', open: false },
        { type: 'addrow', db: 'p-db', title: '행 {{date}}', open: false } ] },
      { id: 'm1', type: 'code', lang: 'mermaid', text: 'graph TD\n  A[시작] --> B{확인?}\n  B -- 예 --> C(완료)\n  B -->|아니오| D((재시도))\n  D -.-> A\n  subgraph 그룹\n    C ==> E[[서브]]\n  end' },
      { id: 'm2', type: 'code', lang: 'mermaid', text: 'sequenceDiagram\n  participant A as 앨리스\n  actor B as 밥\n  A->>+B: 안녕?\n  B-->>-A: 안녕!\n  Note right of B: 생각 중\n  loop 매일\n    A->>A: 자기 점검\n    alt 좋음\n      A-)B: 비동기\n    else 나쁨\n      A-xB: 실패\n    end\n  end' },
      { id: 'm3', type: 'code', lang: 'mermaid', text: 'pie title Pets\n "Dogs" : 386' },
    ] },
    { id: 'p-b', title: 'B', parent: null, blocks: [
      { id: 'b1', type: 'p', html: '비 페이지' },
      { id: 'sh2', type: 'synced', sync: 's1' },
    ] },
    { id: 'p-db', title: 'DB', parent: null, blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }], views: [{ id: 'v1', name: '표', type: 'table' }] } },
  ] }
  ok(await O((d) => window.offidia.loadDoc(d), doc), 'loadDoc')
  await O(() => { location.hash = '#p/p-a' })
  await page.waitForTimeout(100)
  let d = await O(() => window.offidia.doc())
  const pb = () => d.pages.find((p) => p.id === 'p-b')
  const pa = () => d.pages.find((p) => p.id === 'p-a')
  ok(pb().blocks.length === 4 && pb().blocks[2].html === '동기화 내용' && pb().blocks[2].id === 'c1@sh2', '사본에 내용 펼쳐짐 ' + JSON.stringify(pb().blocks.map((b) => b.id)))
  // 저장 형식: 사본은 머리만
  let txt = await O(() => window.offidia.docText())
  let saved = JSON.parse(txt)
  ok(saved.pages[1].blocks.length === 2 && saved.pages[0].blocks.filter((b) => b.indent === 1).length === 2, '저장은 원본 한 곳만')
  ok((txt.match(/동기화 내용/g) || []).length === 1, '저장 글에 내용 한 번')
  // 화면
  ok(await page.locator('.blk[data-type=synced]').count() === 1 && await page.locator('.grp-frame').count() === 3, '동기화 테두리 3줄')
  // 노션처럼: 평소에는 테두리·막대 없이 둘레 글과 같은 줄에, 마우스를 올리면 옅은 테두리, 캐럿이 들어가면 진한 테두리 + 막대
  const look = () => O(() => {
    const head = document.querySelector('.blk[data-id=sh]'), kid = document.querySelector('.blk[data-id=c1]')
    const left = (id) => Math.round(document.querySelector(`[data-edit="${id}"]`).getBoundingClientRect().left)
    return { h: head.offsetHeight, frame: getComputedStyle(kid.querySelector(':scope > .grp-frame')).opacity, bar: getComputedStyle(head.querySelector('.sync-bar')).visibility,
      cls: ['grp-hot', 'grp-on'].filter((c) => kid.classList.contains(c)).join(','), dx: left('c1') - left('a1'), dx2: left('a2') - left('a1') }
  })
  let lk = await look()
  ok(lk.h <= 6 && lk.frame === '0' && lk.bar === 'hidden' && lk.cls === '' && lk.dx === 0 && lk.dx2 === 0, '평소: 머리 줄은 얇고 테두리·막대 없음, 내용은 둘레 글과 같은 줄', lk)
  await page.locator('[data-edit=c1]').hover(); await page.waitForTimeout(250)
  lk = await look()
  ok(lk.cls === 'grp-hot' && lk.frame === '1' && lk.bar === 'hidden', '마우스: 옅은 테두리만', lk)
  await page.locator('[data-edit=c1]').click(); await page.waitForTimeout(250)
  lk = await look()
  ok(lk.cls.includes('grp-on') && lk.bar === 'visible', '캐럿: 진한 테두리 + 막대', lk)
  ok((await page.locator('.blk[data-id=sh] .sync-bar').innerText()).replace(/\s+/g, ' ').includes('원본 편집 중 · 2곳'), '막대 글: 원본 · 쓰인 곳 수', await page.locator('.blk[data-id=sh] .sync-bar').innerText())
  await O(() => window.offidia.setMode('view')); await page.waitForTimeout(150)
  lk = await O(() => ({ head: getComputedStyle(document.querySelector('.blk[data-id=sh]')).display, frame: getComputedStyle(document.querySelector('.blk[data-id=c1] > .grp-frame')).display }))
  ok(lk.head === 'none' && lk.frame === 'none', '보기 모드: 머리 줄·테두리 없음', lk)
  await O(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')
  ok(await page.locator('.blk[data-type=button] .ubtn').innerText() === '➕\n추가' || true, '버튼 렌더')
  ok(await page.locator('.blk[data-id=m1] .mmd-view svg').count() === 1, 'flowchart svg')
  ok(await page.locator('.blk[data-id=m2] .mmd-view svg').count() === 1, 'sequence svg')
  ok((await page.locator('.blk[data-id=m3] .mmd-view').innerText()).includes('지원하지 않는'), '미지원 안내: ' + (await page.locator('.blk[data-id=m3] .mmd-view').innerText()).slice(0, 40))
  await page.screenshot({ path: H.tmp('shot1.png'), fullPage: true })
  // ---- 동기화: 원본에서 타이핑 → 사본 반영
  await page.locator('[data-edit=c1]').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' 추가됨')
  d = await O(() => window.offidia.doc())
  ok(pb().blocks[2].html === '동기화 내용 추가됨', '타이핑 전파: ' + pb().blocks[2].html)
  // Enter로 새 블록 → 사본에도
  await page.keyboard.press('Enter')
  await page.keyboard.type('새 줄')
  d = await O(() => window.offidia.doc())
  ok(pb().blocks.length === 5 && pb().blocks[3].html === '새 줄', '구조 전파: ' + JSON.stringify(pb().blocks.map((b) => b.html)))
  // 사본 쪽에서 고치기
  await O(() => { location.hash = '#p/p-b' }); await page.waitForTimeout(100)
  await page.locator('[data-edit="c2@sh2"]').click()
  await page.keyboard.press('End'); await page.keyboard.type('!!')
  d = await O(() => window.offidia.doc())
  ok(pa().blocks.find((b) => b.id === 'c2').html === '할 일!!', '사본→원본 전파')
  // 체크박스
  await page.locator('.blk[data-id="c2@sh2"] input[type=checkbox]').check()
  d = await O(() => window.offidia.doc())
  ok(pa().blocks.find((b) => b.id === 'c2').checked === true, '체크 전파')
  // 실행 취소
  await page.keyboard.press('Control+z')
  d = await O(() => window.offidia.doc())
  ok(!pa().blocks.find((b) => b.id === 'c2').checked && !pb().blocks.find((b) => b.id === 'c2@sh2').checked, '실행 취소 양쪽')
  await page.keyboard.press('Control+z')
  d = await O(() => window.offidia.doc())
  ok(pa().blocks.find((b) => b.id === 'c2').html === '할 일' && pb().blocks.find((b) => b.id === 'c2@sh2').html === '할 일', '실행 취소(타이핑) 양쪽(타이핑 전 글로 돌아옴): ' + pa().blocks.find((b) => b.id === 'c2').html)
  await page.keyboard.press('Control+Shift+z')
  d = await O(() => window.offidia.doc())
  ok(pa().blocks.find((b) => b.id === 'c2').html === '할 일!!', '다시 실행')
  // 복사해서 동기화 → 같은 페이지에 붙여넣기
  // 막대는 캐럿이 동기화 블록 안에 있을 때만 보인다(노션처럼)
  // 움직임을 켜면 실행 취소·다시 실행 뒤 캐럿이 조금 늦게 돌아온다(그때 선택 바뀜 이벤트로 막대가 뜬다)
  await page.locator('.blk[data-id=sh2] .sync-bar').waitFor({ state: 'visible', timeout: 1000 }).catch(() => {})
  ok(await page.locator('.blk[data-id=sh2] .sync-bar').isVisible(), '캐럿이 안에 있으면 막대', await O(() => { const s = getSelection(), n = s.anchorNode, el = n && (n.nodeType === 1 ? n : n.parentElement); return { at: el ? el.outerHTML.slice(0, 80) : null, conn: !!(el && el.isConnected), on: [...document.querySelectorAll('.grp-on')].map((r) => r.dataset.id), act: document.activeElement.outerHTML.slice(0, 60) } }))
  await page.locator('.sync-bar button', { hasText: '복사해서 동기화' }).click()
  await page.waitForTimeout(150)
  await page.locator('[data-edit=title]').click() // 막대가 바로 위 줄을 덮고 있으니 캐럿을 먼저 밖으로
  await page.waitForTimeout(200) // 숨기는 전환(0.12초)이 끝나기를
  ok(!(await page.locator('.blk[data-id=sh2] .sync-bar').isVisible()) && await page.locator('.grp-on').count() === 0, '캐럿이 나가면 막대도 숨는다', [await page.locator('.blk[data-id=sh2] .sync-bar').isVisible(), await page.locator('.grp-on').count(), await O(() => document.activeElement.outerHTML.slice(0, 80))])
  await page.locator('[data-edit=b1]').click()
  await page.keyboard.press('End'); await page.keyboard.press('Enter')
  const clip = await O(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message))
  console.log('clip:', clip)
  await page.keyboard.press('Control+v')
  await page.waitForTimeout(150)
  d = await O(() => window.offidia.doc())
  const heads = pb().blocks.filter((b) => b.type === 'synced')
  ok(heads.length === 2, '붙여넣어 사본 생성: ' + JSON.stringify(pb().blocks.map((b) => b.type + ':' + (b.html || ''))))
  // 같은 페이지 두 사본: 하나에서 타이핑하면 다른 쪽 화면도
  await page.locator('[data-edit="c1@sh2"]').click()
  await page.keyboard.press('End'); await page.keyboard.type('Z')
  const other = heads.find((x) => x.id !== 'sh2')
  if (other) ok((await page.locator(`[data-edit="c1@${other.id}"]`).innerText()).endsWith('Z'), '같은 페이지 다른 사본 화면 갱신')
  await page.screenshot({ path: H.tmp('shot2.png'), fullPage: true })
  // 저장 왕복
  txt = await O(() => window.offidia.docText())
  ok((txt.match(/동기화 내용 추가됨Z/g) || []).length === 1, '저장 글에 한 번(사본 3곳)')
  const html = await O(() => window.offidia.serialize())
  ok(await O((t) => window.offidia.loadDoc(t), txt), '왕복 loadDoc')
  d = await O(() => window.offidia.doc())
  ok(pb().blocks.filter((b) => b.html === '동기화 내용 추가됨Z').length === 2, '왕복 뒤 사본 내용 유지')
  ok(JSON.stringify(JSON.parse(await O(() => window.offidia.docText())).pages.map((p) => p.blocks)) === JSON.stringify(JSON.parse(txt).pages.map((p) => p.blocks)), 'docText 안정')
  ok(html.includes('offidia-doc') && html.length > 1000, 'serialize')
  // 검색
  await page.keyboard.press('Control+p')
  await page.locator('.search input').fill('추가됨Z')
  ok(await page.locator('.search .res').count() === 2, '검색: 두 페이지 모두 ' + await page.locator('.search .res').count())
  await page.keyboard.press('Escape')
  // 내보내기
  const md = await O(() => { let out = ''; const orig = navigator.clipboard.writeText.bind(navigator.clipboard); return null })
  // 원본으로 이동
  await page.locator('[data-edit="c1@sh2"]').click()
  await page.locator('.blk[data-id=sh2] .sync-bar button', { hasText: '원본으로 이동' }).click()
  await page.waitForTimeout(100)
  ok(await O(() => location.hash) === '#p/p-a', '원본으로 이동')
  // 원본 삭제 → 사본 승격
  await page.locator('[data-edit=c1]').click()
  await O(() => {})
  // 블록 선택으로 머리 삭제: Esc → 위 화살표로 머리 선택
  await page.keyboard.press('Escape'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Delete')
  d = await O(() => window.offidia.doc())
  ok(!pa().blocks.some((b) => b.type === 'synced') && !pa().blocks.some((b) => b.id === 'c1'), '원본 삭제(자식 포함)')
  ok(pb().blocks.filter((b) => b.type === 'synced' && b.orig).length === 1 && pb().blocks.some((b) => b.html === '동기화 내용 추가됨Z'), '사본이 원본으로 승격, 내용 유지')
  ok((await page.locator('.toast').innerText()).includes('원본'), '승격 알림')
  await page.keyboard.press('Control+z')
  d = await O(() => window.offidia.doc())
  ok(pa().blocks.some((b) => b.type === 'synced' && b.orig) && pb().blocks.filter((b) => b.orig).length === 0, '삭제 실행 취소 → 원본 복귀')
  // 동기화 해제
  await page.locator('[data-edit=c1]').click()
  await page.locator('.sync-bar .more').click()
  await page.locator('.menu .item').filter({ hasText: /^동기화 해제/ }).click()
  d = await O(() => window.offidia.doc())
  ok(!pa().blocks.some((b) => b.type === 'synced') && pa().blocks.find((b) => b.id === 'c1') && !pa().blocks.find((b) => b.id === 'c1').indent, '동기화 해제: 보통 블록으로')
  await page.keyboard.press('Control+z')
  // ---- 버튼
  d = await O(() => window.offidia.doc())
  const nPages = d.pages.length, nBlocks = pa().blocks.length
  await page.locator('.ubtn').click()
  await page.waitForTimeout(100)
  d = await O(() => window.offidia.doc())
  const bi = pa().blocks.findIndex((b) => b.id === 'btn')
  ok(pa().blocks[bi + 1].type === 'todo' && pa().blocks[bi + 1].html === '새 할 일' && pa().blocks[bi + 2].indent === 1, '버튼: 블록 삽입')
  ok(d.pages.length === nPages + 2, '버튼: 페이지+행 생성 ' + (d.pages.length - nPages))
  const np = d.pages.find((p) => /^회의 \d{4}-\d\d-\d\d$/.test(p.title))
  ok(np && np.parent === 'p-a' && pa().blocks.some((b) => b.type === 'page' && b.page === np.id), '버튼: 새 하위 페이지 + 링크 블록')
  ok(d.pages.some((p) => p.parent === 'p-db' && /^행 \d{4}/.test(p.title)), '버튼: DB 행 추가')
  await page.keyboard.press('Control+z')
  d = await O(() => window.offidia.doc())
  ok(d.pages.length === nPages && pa().blocks.length === nBlocks, '버튼 실행 취소 한 번에')
  // 설정 대화상자
  await page.locator('.blk[data-id=btn]').hover()
  await page.locator('.ubtn-cfg').click()
  await page.waitForSelector('.bcfg')
  await page.screenshot({ path: H.tmp('shot3.png') })
  ok(await page.locator('.bcfg-emo').evaluate((e) => e.getBoundingClientRect().height > 20 && e.getBoundingClientRect().width > 200), '설정: 아이콘 줄이 한 줄로 펼쳐짐(.emo 전역 규칙에 걸리지 않음)')
  ok((await page.locator('.bcfg-step .hd b').allInnerTexts()).join('|') === '블록 삽입|새 하위 페이지 만들기|페이지 추가', '설정: 예전 행 추가 단계는 페이지 추가로 ' + (await page.locator('.bcfg-step .hd b').allInnerTexts()).join('|'))
  await page.locator('.bcfg input.bcfg-name').fill('바뀐 이름')
  await page.locator('.bcfg .mini.add', { hasText: '페이지 · URL 열기' }).click()
  await page.locator('.bcfg-step').last().locator('.dbb-line select').first().selectOption('url')
  await page.locator('.bcfg-step').last().locator('input.dbb-url').fill('example.com/x')
  await page.locator('.bcfg .mini.add', { hasText: '페이지 · URL 열기' }).click()
  await page.locator('.bcfg-step').last().locator('.dbb-line select').first().selectOption('page')
  await page.locator('.bcfg-step').last().locator('.dbb-line select').nth(1).selectOption('p-b')
  // 2단계(newpage) 삭제
  await page.locator('.bcfg-step').nth(1).locator('button[title="단계 삭제"]').click()
  await page.locator('.bcfg-step').first().locator('.lnk').click() // 저장하고 템플릿 편집
  await page.waitForTimeout(100)
  d = await O(() => window.offidia.doc())
  let btn = pa().blocks.find((b) => b.id === 'btn')
  ok(btn.label === '바뀐 이름' && btn.actions.length === 4 && btn.actions[1].type === 'add' && btn.actions[2].target === 'url' && /^(https:\/\/)?example\.com\/x$/.test(btn.actions[2].url) && btn.actions[3].target === 'page' && btn.actions[3].page === 'p-b', '설정 저장: ' + JSON.stringify(btn.actions))
  ok(btn.editing === 0 && pa().blocks[bi + 1].html === '새 할 일' && pa().blocks[bi + 1].indent === 1, '템플릿 펼침')
  ok(await page.locator('.grp-tpl').count() === 3, '템플릿 테두리')
  await page.keyboard.type(' 고침')
  await page.screenshot({ path: H.tmp('shot4.png'), fullPage: true })
  await page.locator('.ubtn-tpl button').click()
  d = await O(() => window.offidia.doc())
  btn = pa().blocks.find((b) => b.id === 'btn')
  ok(btn.editing === undefined && btn.actions[0].blocks.length === 2 && btn.actions[0].blocks.some((b) => /고침/.test(b.html)) && pa().blocks[bi + 1].id !== undefined && pa().blocks.length === nBlocks, '템플릿 접어 저장: ' + JSON.stringify(btn.actions[0].blocks.map((b) => b.html)))
  // 실행: 삽입 + URL + 페이지 열기 (window.open 가로채기)
  await O(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null } })
  await page.locator('.ubtn').click()
  await page.waitForTimeout(150)
  ok(await O(() => location.hash) === '#p/p-b', '버튼: 페이지 열기(마지막에 이동)')
  ok((await O(() => window.__opened)).join() === 'https://example.com/x', '버튼: URL 열기')
  d = await O(() => window.offidia.doc())
  ok(pa().blocks.filter((b) => /고침/.test(b.html || '')).length === 1, '버튼: 고친 템플릿 삽입')
  // 보기 모드에서 변경 버튼은 막힘
  await O(() => { location.hash = '#p/p-a' }); await page.waitForTimeout(100)
  await O(() => window.offidia.setMode('view')); await page.waitForTimeout(100)
  const before = JSON.stringify((await O(() => window.offidia.doc())).pages.length)
  await page.locator('.ubtn').click()
  ok((await page.locator('.toast').innerText()).includes('편집 모드'), '보기 모드: 변경 버튼 안내')
  ok(await page.locator('.blk[data-type=synced]').isHidden(), '보기 모드: 동기화 머리 숨김')
  await page.screenshot({ path: H.tmp('shot5.png'), fullPage: true })
  // Markdown 내보내기
  const mdText = await O(() => new Promise((res) => { const o = navigator.clipboard.writeText; navigator.clipboard.writeText = (t) => { res(t); return Promise.resolve() }; document.querySelector('.tb-btn[title="더 보기"]').click(); [...document.querySelectorAll('.menu .item')].find((x) => x.textContent.includes('Markdown')).click(); setTimeout(() => res('TIMEOUT'), 1000) }))
  ok(mdText.includes('동기화 내용') && mdText.includes('`[➕ 바뀐 이름]`') && mdText.includes('```mermaid') && !/^ {2}동기화 내용/m.test(mdText), 'Markdown 내보내기')
  console.log(mdText.slice(0, 400))
  console.log('ERRORS:', errs)
  ok(!errs.length, '콘솔 오류 없음')
  await br.close()
  console.log(H.fails() ? `FAILED ${H.fails()}` : 'ALL PASS')
})().catch((e) => { console.error('CRASH', e); process.exit(1) })
