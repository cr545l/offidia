// 노션 대비 빈틈 채우기: 피드 보기 · 갤러리 카드 크기 · 페이지 사용자 지정(백링크·페이지 댓글) · DB 자동화 ·
// Word(.docx)·Evernote(.enex) 가져오기 · 사용자 이모지
const H = require('./lib/harness'), { ok, eq } = H
const fs = require('fs'), path = require('path'), crypto = require('crypto')

// ---- 테스트용 파일: 저장 방식(압축 없음) zip, docx, enex ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function zipStore(files) {
  const parts = [], central = []
  let off = 0
  for (const [name, data] of Object.entries(files)) {
    const nb = Buffer.from(name, 'utf8'), db = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8'), crc = crc32(db)
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(db.length, 18); lh.writeUInt32LE(db.length, 22); lh.writeUInt16LE(nb.length, 26)
    parts.push(lh, nb, db)
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(db.length, 20); ch.writeUInt32LE(db.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42)
    central.push(ch, nb)
    off += 30 + nb.length + db.length
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16)
  return Buffer.concat([...parts, cd, end])
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8DwnwEIGBkZGRkYGAAvBwME1pV1RwAAAABJRU5ErkJggg==', 'base64')
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
const P = (style, runs, num) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${num ? `<w:numPr><w:ilvl w:val="${num[1]}"/><w:numId w:val="${num[0]}"/></w:numPr>` : ''}</w:pPr>${runs}</w:p>`
const R = (t, pr = '') => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`
const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>
${P('Title', R('워드 제목'))}
${P('Heading1', R('첫 장'))}
${P('', R('보통 ') + R('굵게', '<w:b/>') + R(' ') + R('기울임', '<w:i/>') + R(' ') + R('밑줄', '<w:u w:val="single"/>') + R(' ') + R('취소', '<w:strike/>') + R(' ') + R('형광', '<w:highlight w:val="yellow"/>') + R(' ') + `<w:hyperlink r:id="rId5">${R('링크')}</w:hyperlink>`)}
${P('', '')}
${P('', R('글머리 1'), [1, 0])}
${P('', R('글머리 1-1'), [1, 1])}
${P('', R('글머리 2'), [1, 0])}
${P('', R('번호 1'), [2, 0])}
${P('', R('번호 2'), [2, 0])}
<w:tbl><w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc>${P('', R('이름'))}</w:tc><w:tc>${P('', R('값'))}</w:tc></w:tr><w:tr><w:tc>${P('', R('가'))}</w:tc><w:tc>${P('', R('1'))}</w:tc></w:tr></w:tbl>
${P('', `<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId6"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`)}
${P('HTMLPreformatted', R('let a = 1'))}
${P('HTMLPreformatted', R('let b = 2'))}
${P('Quote', R('인용한 글'))}
<w:sectPr/></w:body></w:document>`
const DOCX = zipStore({
  '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  'word/document.xml': docXml,
  'word/_rels/document.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="hyperlink" Target="https://example.com/a" TargetMode="External"/><Relationship Id="rId6" Type="image" Target="media/image1.png"/></Relationships>',
  'word/styles.xml': `<?xml version="1.0"?><w:styles ${W}><w:style w:styleId="Title"><w:name w:val="Title"/></w:style><w:style w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="Quote"><w:name w:val="Quote"/></w:style><w:style w:styleId="HTMLPreformatted"><w:name w:val="HTML Preformatted"/></w:style></w:styles>`,
  'word/numbering.xml': `<?xml version="1.0"?><w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
  'word/media/image1.png': PNG,
  'docProps/core.xml': '<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>워드 문서</dc:title></cp:coreProperties>',
})
const md5 = crypto.createHash('md5').update(PNG).digest('hex')
const ENEX = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">
<en-export><note><title>장보기</title><content><![CDATA[<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd"><en-note><div>오늘 살 것</div><div><en-todo checked="true"/>우유</div><div><en-todo checked="false"/>빵</div><div><en-media hash="${md5}" type="image/png"/></div><div style="-en-codeblock:true"><div>x = 1</div><div>y = 2</div></div></en-note>]]></content>
<resource><data encoding="base64">${PNG.toString('base64')}</data><mime>image/png</mime><resource-attributes><file-name>pic.png</file-name></resource-attributes></resource></note>
<note><title>두 번째 노트</title><content><![CDATA[<en-note><div><b>굵은</b> 글</div></en-note>]]></content></note></en-export>`

;(async () => {
  fs.writeFileSync(H.tmp('보고서.docx'), DOCX)
  fs.writeFileSync(H.tmp('노트북.enex'), ENEX)
  const { browser, page, errs } = await H.open({ edit: true })
  const ev = (f, a) => page.evaluate(f, a)
  const doc = () => ev(() => window.offidia.doc())
  const load = async (d, at = d.home) => { await ev(([d, at]) => { window.offidia.loadDoc(d); location.hash = '#p/' + at }, [d, at]); await page.waitForTimeout(80) }
  const pageOf = async (id) => (await doc()).pages.find((p) => p.id === id)
  const byTitle = async (t) => (await doc()).pages.find((p) => p.title === t)

  // ---------- 데이터베이스 준비: 상태 · 체크박스 · 날짜 · 글 ----------
  const DB = {
    format: 'offidia/notes', version: 1, title: '빈틈', home: 'home',
    pages: [
      { id: 'home', title: '홈', parent: null, blocks: [{ id: 'hb1', type: 'p', html: '여기에 DB' }, { id: 'hb2', type: 'database', db: 'db1' }] },
      { id: 'db1', title: '일', parent: 'home', blocks: [], db: {
        props: [{ id: 'title', name: '이름', type: 'title' },
          { id: 'st', name: '상태', type: 'status', options: [{ id: 'o1', name: '시작 전', color: 'default', group: 'todo' }, { id: 'o2', name: '진행 중', color: 'blue', group: 'doing' }, { id: 'o3', name: '완료', color: 'green', group: 'done' }] },
          { id: 'ck', name: '끝', type: 'checkbox' }, { id: 'dt', name: '끝낸 날', type: 'date' }, { id: 'tx', name: '메모', type: 'text' }],
        views: [{ id: 'v1', name: '표', type: 'table' }, { id: 'v2', name: '피드', type: 'feed' }, { id: 'v3', name: '갤러리', type: 'gallery' }] } },
      { id: 'r1', title: '첫 일', parent: 'db1', props: { st: 'o1' }, blocks: [{ id: 'r1b1', type: 'h2', html: '본문 제목' }, { id: 'r1b2', type: 'bullet', html: '항목 하나' }, { id: 'r1b3', type: 'p', html: '링크 <a href="#p/home" data-page="home">홈</a>' }] },
      { id: 'r2', title: '둘째 일', parent: 'db1', props: { st: 'o2', tx: '메모 글' }, blocks: [] },
    ],
  }
  await load(DB)
  const dbRoot = '.blk[data-type=database] .db'

  // ---------- 피드 보기 ----------
  await page.click(`${dbRoot} .db-tab:has-text("피드")`)
  await page.waitForSelector(`${dbRoot} .db-feed .db-fcard`)
  eq('피드: 카드 2장', await page.locator(`${dbRoot} .db-fcard`).count(), 2)
  ok((await page.textContent(`${dbRoot} .db-fcard[data-row="r1"] .fd-body`)).includes('본문 제목'), '피드: 본문을 그린다')
  ok(await ev(() => { const b = document.querySelector('.db-fcard[data-row="r1"] .fd-body'); return b.inert && !b.querySelector('[data-id]') && !b.querySelector('[contenteditable]') }), '피드: 본문은 읽기 전용(data-id·contenteditable 없음, inert)')
  ok(await ev(() => !document.querySelector('.db-fcard[data-row="r2"] .fd-body')), '피드: 빈 본문은 그리지 않는다')
  ok((await page.textContent(`${dbRoot} .db-fcard[data-row="r2"] .fd-props`)).includes('메모 글'), '피드: 값 있는 속성 표시')
  ok(await ev(() => { const rows = [...document.querySelectorAll('.blocks .blk[data-id]')].map((r) => r.dataset.id); return rows.includes('hb1') && !rows.includes('r1b1') }), '피드 안의 줄은 지금 페이지 블록으로 세지 않음')
  // 블록 선택(Ctrl+A 두 번)이 피드 줄을 잡지 않는다
  await page.click('.blk[data-id="hb1"] .txt')
  await page.keyboard.press('Control+a'); await page.keyboard.press('Control+a')
  ok(await ev(() => !document.querySelector('.fd-body .bsel')), '전체 블록 선택에 피드 줄이 섞이지 않음')
  await page.keyboard.press('Escape')
  // 보기 설정: 본문 숨기기
  await page.click(`${dbRoot} .db-tab.on`)
  await page.waitForSelector('.dbpop .vpop')
  await page.click('.dbpop [data-setting="layout"]')
  await page.click('.dbpop label:has-text("페이지 본문 보이기") input')
  await page.waitForTimeout(60)
  eq('피드: 본문 숨기기 저장', (await pageOf('db1')).db.views.find((v) => v.id === 'v2').feed, { body: false })
  ok(await ev(() => !document.querySelector('.db-feed .fd-body')), '피드: 본문 숨김 반영')
  await page.keyboard.press('Escape')
  // 카드 누르면 행 열기
  await page.click(`${dbRoot} .db-fcard[data-row="r2"] .fd-head`)
  await page.waitForFunction(() => [...document.querySelectorAll('.page-title')].some((t) => t.textContent === '둘째 일'))
  ok(true, '피드: 카드를 누르면 행이 열린다')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)

  // ---------- 갤러리 카드 크기 ----------
  await load(DB)
  await page.click(`${dbRoot} .db-tab:has-text("갤러리")`)
  await page.waitForSelector(`${dbRoot} .db-gallery .db-gcard`)
  const w0 = await ev(() => document.querySelector('.db-gallery .db-gcard').getBoundingClientRect().width)
  await page.click(`${dbRoot} .db-tab.on`)
  await page.waitForSelector('.dbpop .vpop')
  await page.click('.dbpop [data-setting="layout"]')
  await page.selectOption('.dbpop label:has-text("카드 크기") select', 'small')
  await page.waitForTimeout(60)
  eq('갤러리: 카드 크기 저장', (await pageOf('db1')).db.views.find((v) => v.id === 'v3').card, 'small')
  await page.keyboard.press('Escape')
  const w1 = await ev(() => document.querySelector('.db-gallery .db-gcard').getBoundingClientRect().width)
  ok(w1 < w0, '갤러리: 작게 하면 카드가 좁아진다', [w0, w1])

  // ---------- 자동화 ----------
  await load(DB)
  await page.click(`${dbRoot} .db-tab:has-text("표")`) // 보기 선택은 화면 상태라 앞의 갤러리가 남아 있다
  await page.waitForSelector(`${dbRoot} .db-table`)
  ok(await page.isVisible(`${dbRoot} .db-auto`), '자동화: DB 막대에 ⚡ 단추')
  await page.click(`${dbRoot} .db-auto`)
  await page.waitForSelector('.dbpop .auto-pop')
  await page.click('.dbpop .pb:has-text("새 자동화")')
  await page.waitForSelector('.dbpop .auto-edit')
  await page.fill('.dbpop .auto-name', '완료 처리')
  await page.keyboard.press('Enter')
  await page.selectOption('.dbpop .auto-edit label:has(.lb:text-is("트리거")) select', 'edit')
  await page.selectOption('.dbpop .auto-edit label:has(.lb:text-is("속성")) select', 'ck')
  await page.selectOption('.dbpop .auto-edit label:has(.lb:text-is("바뀐 값")) select', '1')
  await page.selectOption('.dbpop .auto-act select >> nth=0', 'st')
  await page.selectOption('.dbpop .auto-act select >> nth=1', 'o3')
  await page.click('.dbpop .pb:has-text("동작 추가")')
  await page.selectOption('.dbpop .auto-act >> nth=1 >> select >> nth=0', 'dt')
  await page.waitForTimeout(60)
  let au = (await pageOf('db1')).db.automations
  eq('자동화: 모델', au && au.map((a) => ({ name: a.name, trigger: a.trigger, actions: a.actions })), [{ name: '완료 처리', trigger: { type: 'edit', prop: 'ck', to: true }, actions: [{ prop: 'st', value: 'o3' }, { prop: 'dt', now: true }] }])
  await page.keyboard.press('Escape')
  // 체크하면 상태 = 완료, 날짜 = 오늘
  const today = await ev(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  await page.click(`${dbRoot} .db-table [data-row="r1"][data-prop="ck"]`)
  await page.waitForTimeout(80)
  let r1 = await pageOf('r1')
  ok(r1.props.ck === true && r1.props.st === 'o3' && r1.props.dt === today, '자동화: 체크 → 상태 완료 · 오늘 날짜', r1.props)
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(80)
  r1 = await pageOf('r1')
  ok(!r1.props.ck && r1.props.st === 'o1' && !r1.props.dt, '자동화: 실행 취소 한 번에 함께 되돌아감', r1.props)
  // 다른 값으로 바뀔 때(체크 해제)는 실행하지 않는다
  await ev(() => { const d = window.offidia.doc(); const r = d.pages.find((p) => p.id === 'r2'); r.props.ck = true; window.offidia.loadDoc(d); location.hash = '#p/home' })
  await page.waitForTimeout(80)
  await page.click(`${dbRoot} .db-table [data-row="r2"][data-prop="ck"]`)
  await page.waitForTimeout(80)
  const r2 = await pageOf('r2')
  ok(!r2.props.ck && r2.props.st === 'o2', '자동화: 조건 값이 아니면 실행 안 함', r2.props)
  // 페이지 추가 트리거 + 끄기
  await ev(() => { const d = window.offidia.doc(); d.pages.find((p) => p.id === 'db1').db.automations.push({ id: 'a2', name: '새 일', trigger: { type: 'add' }, actions: [{ prop: 'tx', value: '자동 메모' }] }); window.offidia.loadDoc(d); location.hash = '#p/home' })
  await page.waitForTimeout(80)
  await page.click(`${dbRoot} .db-new`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(80)
  let rows = (await doc()).pages.filter((p) => p.parent === 'db1')
  ok(rows.length === 3 && rows.some((r) => r.props && r.props.tx === '자동 메모' && r.id !== 'r1' && r.id !== 'r2'), '자동화: 새 행 → 메모 채움', rows.map((r) => r.props))
  await page.click(`${dbRoot} .db-auto`)
  await page.waitForSelector('.dbpop .auto-item')
  eq('자동화: 목록 2개', await page.locator('.dbpop .auto-item').count(), 2)
  await page.click('.dbpop .auto-item:has-text("새 일") input[type=checkbox]')
  await page.waitForTimeout(60)
  ok((await pageOf('db1')).db.automations.find((a) => a.id === 'a2').off === true, '자동화: 끄기 저장')
  await page.keyboard.press('Escape')
  await page.click(`${dbRoot} .db-new`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(80)
  rows = (await doc()).pages.filter((p) => p.parent === 'db1')
  ok(rows.length === 4 && rows.filter((r) => r.props && r.props.tx === '자동 메모').length === 1, '자동화: 꺼진 자동화는 실행 안 함')
  // 정규화: 없는 속성을 가리키는 동작은 버린다, 다시 정규화해도 같다
  const norm = await ev(() => { const d = window.offidia.doc(); const db = d.pages.find((p) => p.id === 'db1').db; db.automations.push({ id: 'bad', trigger: { type: 'edit', prop: 'nope' }, actions: [{ prop: 'st', value: 'o1' }] }, { id: 'bad2', trigger: { type: 'add' }, actions: [{ prop: 'nope', value: 1 }] }); window.offidia.loadDoc(d); const a = window.offidia.doc(); window.offidia.loadDoc(a); return [a.pages.find((p) => p.id === 'db1').db.automations.map((x) => x.id), JSON.stringify(window.offidia.doc().pages.find((p) => p.id === 'db1').db) === JSON.stringify(a.pages.find((p) => p.id === 'db1').db)] })
  eq('자동화: 잘못된 자동화는 정규화에서 빠짐 · 멱등', norm, [[(await pageOf('db1')).db.automations[0].id, 'a2'], true])

  // ---------- 페이지 사용자 지정: 백링크 · 페이지 댓글 ----------
  await load({ format: 'offidia/notes', version: 1, title: 't', home: 'a', pages: [
    { id: 'a', title: 'A', parent: null, blocks: [{ id: 'ab', type: 'p', html: '본문' }] },
    { id: 'b', title: 'B', parent: null, blocks: [{ id: 'bb', type: 'p', html: '<a href="#p/a" data-page="a">A</a> 링크' }] }] })
  // 제목 위 단추 줄: 아이콘 추가 · 커버 추가 · 댓글 추가 · 백링크가 한 줄에, 머리(제목 근처)에 마우스를 올렸을 때만 보인다
  const toolsShown = () => ev(() => [...document.querySelectorAll('.page-head .page-tools button')].map((b) => getComputedStyle(b).opacity === '1'))
  eq('단추 줄: 한 줄에 모두', await ev(() => [...document.querySelectorAll('.page-head .page-tools button')].map((b) => b.textContent.trim())), ['아이콘 추가', '커버 추가', '태그 추가', '댓글 추가', '백링크 1개'])
  await page.mouse.move(5, 890); await page.waitForTimeout(250)
  ok((await toolsShown()).every((v) => !v), '단추 줄: 평소에는 숨김')
  await page.hover('.blk[data-id="ab"] .txt'); await page.waitForTimeout(250)
  ok((await toolsShown()).every((v) => !v), '단추 줄: 본문 위에서는 숨김')
  await page.hover('.page-title'); await page.waitForTimeout(500) // 움직임을 켜면 차례로 떠오르는 데 0.33초
  ok((await toolsShown()).every((v) => v), '단추 줄: 제목에 올리면 보임')
  ok(!(await page.isVisible('.backlinks')), '백링크: 기본은 접혀 단추 줄에만')
  ok(!(await page.isVisible('.cm-page')), '페이지 댓글 칸: 기본은 닫힘')
  // 백링크 단추로 펼치면 제목 아래 목록(머리 단추로 다시 접는다)
  await page.click('.page-tools .bl-tool')
  ok(await page.isVisible('.backlinks .bl-list') && (await page.locator('.page-tools .bl-tool').count()) === 0, '백링크: 단추로 펼침 → 목록, 단추는 목록 머리로')
  await page.click('.backlinks .bl-toggle')
  ok(!(await page.isVisible('.backlinks')) && (await page.locator('.page-tools .bl-tool').count()) === 1, '백링크: 목록 머리로 다시 접음')
  // 댓글 추가: 칸이 열리고, 비운 채로 다른 곳을 누르면 닫힌다
  await page.hover('.page-title')
  await page.click('.page-tools button:has-text("댓글 추가")')
  ok(await ev(() => !!document.activeElement.closest('.cm-page > .cm-compose')), '댓글 추가: 제목 아래 칸이 열리고 초점')
  await page.click('.blk[data-id="ab"] .txt'); await page.waitForTimeout(80)
  ok(!(await page.isVisible('.cm-page')), '댓글 추가: 비운 채로 나가면 닫힘')
  await page.click('button[title="더 보기"]')
  await page.click('.menu .item:has-text("페이지 사용자 지정")')
  await page.click('.menu .item:has-text("펼쳐 두기")')
  eq('백링크: 펼쳐 두기 저장', (await pageOf('a')).backlinks, 'open')
  ok(await page.isVisible('.backlinks .bl-list') && (await page.locator('.page-tools .bl-tool').count()) === 0, '백링크: 펼쳐 두기 → 목록 보임, 단추 줄에는 없음')
  await page.click('.menu .item:has-text("숨기기") >> nth=0')
  ok(!(await page.isVisible('.backlinks')) && (await page.locator('.page-tools .bl-tool').count()) === 0, '백링크: 숨기기')
  await page.click('.menu .item:has-text("숨기기") >> nth=1')
  eq('페이지 댓글 숨기기 저장', (await pageOf('a')).discussion, 'off')
  ok((await page.locator('.page-tools button:has-text("댓글 추가")').count()) === 0, '페이지 댓글 숨김 → 댓글 추가 단추 없음')
  await page.keyboard.press('Escape')
  const rt = await ev(() => { const d = window.offidia.doc(); d.pages[0].backlinks = 'weird'; d.pages[0].discussion = 'on'; window.offidia.loadDoc(d); const p = window.offidia.doc().pages[0]; return [p.backlinks, p.discussion] })
  eq('페이지 사용자 지정: 모르는 값은 정규화에서 빠짐', rt, [null, null].map(() => undefined))

  // ---------- Word · Evernote 가져오기 ----------
  await load({ format: 'offidia/notes', version: 1, title: '빈', home: 'z', pages: [{ id: 'z', title: '빈 페이지', parent: null, blocks: [{ id: 'zb', type: 'p', html: '' }] }] })
  await page.click('.ws-name')
  await page.click('.menu .item:has-text("가져오기")')
  await page.waitForSelector('.modal .x-form')
  ok((await page.textContent('.modal .x-form')).includes('Word (.docx)'), '가져오기 안내에 Word · Evernote')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.modal .acts button.primary')])
  await chooser.setFiles([H.tmp('보고서.docx'), H.tmp('노트북.enex')])
  await page.waitForSelector('.modal:has-text("가져오기 완료")')
  const doneText = await page.textContent('.modal')
  await ev(() => { const b = [...document.querySelectorAll('.modal .acts button')].find((x) => x.textContent === '확인'); if (b) b.click() })
  const wd = await byTitle('워드 문서')
  ok(!!wd, 'Word: 문서 제목(속성)으로 페이지', doneText)
  if (wd) {
    const t = (b) => (b.html || b.text || '').replace(/<[^>]+>/g, '')
    const types = wd.blocks.map((b) => b.type + (b.indent ? '@' + b.indent : '')).join(',')
    eq('Word: 블록 구조', types, 'h1,h1,p,bullet,bullet@1,bullet,number,number,table,image,code,quote')
    const para = wd.blocks[2].html
    ok(/<b>굵게<\/b>/.test(para) && /<i>기울임<\/i>/.test(para) && /<u>밑줄<\/u>/.test(para) && /<s>취소<\/s>/.test(para) && /<mark>형광<\/mark>/.test(para) && /<a href="https:\/\/example\.com\/a">링크<\/a>/.test(para), 'Word: 인라인 서식과 링크', para)
    const tb = wd.blocks.find((b) => b.type === 'table')
    ok(tb && tb.hrow && JSON.stringify(tb.rows) === JSON.stringify([['이름', '값'], ['가', '1']]), 'Word: 표(머리글 행)', tb)
    const im = wd.blocks.find((b) => b.type === 'image')
    ok(im && /^asset:/.test(im.src), 'Word: 그림은 자산으로', im)
    const code = wd.blocks.find((b) => b.type === 'code')
    eq('Word: 이어진 코드 문단은 코드 블록 하나', code && code.text, 'let a = 1\nlet b = 2')
    eq('Word: 제목 스타일 글', t(wd.blocks[0]), '워드 제목')
  }
  const nb = await byTitle('노트북'), n1 = await byTitle('장보기'), n2 = await byTitle('두 번째 노트')
  ok(nb && n1 && n2 && n1.parent === nb.id && n2.parent === nb.id, 'Evernote: 노트북 페이지 아래에 노트들', [nb && nb.id, n1 && n1.parent, n2 && n2.parent])
  if (n1) {
    const todos = n1.blocks.filter((b) => b.type === 'todo')
    ok(todos.length === 2 && todos[0].checked === true && !todos[1].checked && /우유/.test(todos[0].html) && /빵/.test(todos[1].html), 'Evernote: 할 일 상자', todos)
    const im = n1.blocks.find((b) => b.type === 'image')
    ok(im && /^asset:/.test(im.src), 'Evernote: 첨부 그림(MD5 해시로 찾기)', n1.blocks.map((b) => b.type))
    const code = n1.blocks.find((b) => b.type === 'code')
    eq('Evernote: 코드 블록', code && code.text, 'x = 1\ny = 2')
  }
  if (n2) ok(/<b>굵은<\/b>/.test(n2.blocks[0].html), 'Evernote: 서식', n2.blocks)
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(100)
  ok((await doc()).pages.length === 1, '가져오기: 실행 취소 한 번으로 복구')

  // ---------- 사용자 이모지 ----------
  fs.writeFileSync(H.tmp('logo.png'), PNG)
  await load({ format: 'offidia/notes', version: 1, title: 'e', home: 'e1', pages: [{ id: 'e1', title: '이모지', parent: null, blocks: [{ id: 'eb', type: 'p', html: '' }] }] })
  await page.hover('.page-title')
  await page.click('.page-tools button:has-text("아이콘 추가")')
  await page.waitForSelector('.menu.epick .ep-custom .ep-add')
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.menu.epick .ep-custom .ep-add')])
  await fc.setFiles(H.tmp('logo.png'))
  await page.waitForSelector('.dbpop .pq')
  eq('사용자 이모지: 파일 이름으로 이름 제안', await page.inputValue('.dbpop .pq'), 'logo')
  await page.fill('.dbpop .pq', '회사로고')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(80)
  let d = await doc()
  ok(Array.isArray(d.emojis) && d.emojis.length === 1 && d.emojis[0].name === '회사로고' && /^asset:/.test(d.emojis[0].src) && d.assets[d.emojis[0].src.slice(6)], '사용자 이모지: 문서에 저장', d.emojis)
  await page.hover('.page-title')
  await page.click('.page-tools button:has-text("아이콘 추가")')
  await page.waitForSelector('.menu.epick input')
  await page.keyboard.type('회사')
  await page.waitForSelector('.menu.epick .ep-custom button[data-emoji="회사로고"]')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(80)
  d = await doc()
  ok(d.pages[0].icon === d.emojis[0].src && (await page.isVisible('.page-icon img')), '사용자 이모지: 검색해서 페이지 아이콘으로')
  // 저장본에 자산이 남는다(아이콘에서 지워도 이모지 목록이 쓰므로)
  await ev(() => { const x = window.offidia.doc(); x.pages[0].icon = ''; window.offidia.loadDoc(x) })
  const kept = await ev(() => { const html = window.offidia.serialize(); const key = window.offidia.doc().emojis[0].src.slice(6); return html.includes('"' + key + '"') })
  ok(kept, '사용자 이모지: 아이콘으로 안 써도 저장본에 그림 자산 유지')
  // 오른쪽 클릭 → 삭제
  await page.hover('.page-title')
  await page.click('.page-tools button:has-text("아이콘 추가")')
  await page.waitForSelector('.menu.epick .ep-custom button[data-emoji]')
  await page.click('.menu.epick .ep-custom button[data-emoji]', { button: 'right' })
  await page.click('.menu .item:has-text("삭제")')
  ok(!(await doc()).emojis, '사용자 이모지: 삭제')

  ok(errs.length === 0, '페이지 오류 없음', errs)
  await browser.close()
  process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.log('FAIL 예외: ' + (e && e.stack || e)); process.exit(1) })
