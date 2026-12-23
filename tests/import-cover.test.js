// 이슈 #39: Markdown 프런트매터의 banner(없으면 cover)를 페이지 커버로. 웹 주소 · 묶음 안의 그림 · 세로 위치(banner_y), 데이터베이스 행, 커버가 아닌 값
const H = require('./lib/harness'), { ok, eq } = H
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const b64 = (s) => Buffer.from(s).toString('base64')
const note = (fm) => b64(`---\n${fm}\n---\nbody`)
const NOTES = {
  Web: 'banner: https://example.com/a.png?w=1#x\nbanner_y: 0.25', Quoted: 'Banner: "[[pic.png]]"', Bare: 'banner: [[pic.png]]', Embed: 'banner: "![[pic.png|300]]"',
  Rel: 'banner: ../img/my%20pic.png', Md: 'banner: "![alt](https://example.com/b.png)"', Cover: 'cover: https://example.com/c.png', Both: 'cover: https://example.com/c.png\nbanner: https://example.com/a.png',
  Fallback: 'banner: \ncover: https://example.com/c.png', Hard: 'cover: hardcover', Js: 'banner: javascript:alert(1)', Missing: 'banner: "[[none.png]]"', Data: `banner: data:image/png;base64,${PNG}`, None: 'title2: x',
}
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', edit: true })
  await page.route('https://example.com/**', (r) => r.fulfill({ contentType: 'image/png', body: Buffer.from(PNG, 'base64') }))
  await page.evaluate(() => { setInterval(() => { const b = [...document.querySelectorAll('.modal .acts button')].find((x) => x.textContent === '확인'); if (b) b.click() }, 50) })
  const run = (files) => page.evaluate(async (files) => {
    const n = window.offidia.doc().pages.length
    const r = await window.offidia.importFiles(Object.entries(files).map(([path, data]) => {
      const f = new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], path.split('/').pop())
      if (path.includes('/')) Object.defineProperty(f, 'webkitRelativePath', { value: path })
      return f
    }))
    return { r, pages: window.offidia.doc().pages.slice(n) }
  }, files)

  for (const vault of [true, false]) {
    const at = vault ? 'vault' : 'folder'
    const files = { [`V/img/pic.png`]: PNG, [`V/img/my pic.png`]: PNG, ...(vault ? { 'V/.obsidian/app.json': b64('{}') } : {}) }
    for (const [k, fm] of Object.entries(NOTES)) files[`V/notes/${k}.md`] = note(fm)
    const { r, pages } = await run(files)
    const c = (t) => { const p = pages.find((x) => x.title === t); return p ? p.cover || '' : 'no page' }
    eq(at + ': 웹 주소는 링크로, banner_y는 세로 위치로', [c('Web'), pages.find((p) => p.title === 'Web').coverPos], ['https://example.com/a.png?w=1#x', 25])
    if (vault) ok(['Quoted', 'Bare', 'Embed'].every((t) => c(t).startsWith('asset:')), at + ': [[그림]] · ![[그림]]은 문서에 담는다', ['Quoted', 'Bare', 'Embed'].map(c))
    ok(c('Rel').startsWith('asset:') && c('Data').startsWith('asset:'), at + ': 상대 경로 · data 주소도 담는다', [c('Rel'), c('Data')])
    eq(at + ': Markdown 그림 · cover · 둘 다(banner 먼저) · 빈 banner', ['Md', 'Cover', 'Both', 'Fallback'].map(c), ['b', 'c', 'a', 'c'].map((x) => `https://example.com/${x}.png`))
    eq(at + ': 커버가 아닌 값은 넘긴다', ['Hard', 'Js', 'Missing', 'None'].map(c), ['', '', '', ''])
    ok(r.skipped.some((s) => /none\.png/.test(s)) && !r.skipped.some((s) => /hardcover/.test(s)), at + ': 없는 그림만 알린다', r.skipped)
  }

  // 화면: 가져온 페이지에 커버가 보인다
  const one = await run({ 'Solo.md': note('banner: https://example.com/a.png') })
  await page.evaluate((id) => window.__ev(`go(${JSON.stringify(id)})`), one.pages[0].id)
  await page.waitForFunction(() => { const i = document.querySelector('.page-cover img'); return i && i.naturalWidth > 0 })
  ok(true, 'file: 커버 그림이 보인다')

  // 데이터베이스 행: CSV의 행 본문, 옵시디언 베이스의 행
  const csv = await run({ 'X/DB.csv': b64('Name,Kind\nRow1,a\nRow2,b\n'), 'X/DB/Row1.md': b64('---\nbanner: https://example.com/a.png\n---\n# Row1\nbody') })
  eq('csv: 행의 커버', csv.pages.find((p) => p.title === 'Row1').cover, 'https://example.com/a.png')
  const base = await run({ 'W/.obsidian/app.json': b64('{}'), 'W/p.png': PNG, 'W/n/N1.md': note('banner: "[[p.png]]"\nkind: a'), 'W/n/N2.md': note('kind: b'),
    'W/B.base': b64('filters:\n  and:\n    - file.inFolder("n")\nviews:\n  - type: cards\n    name: Cards\n    image: note.banner\n') })
  const n1 = base.pages.find((p) => p.title === 'N1' && p.parent && base.pages.find((q) => q.id === p.parent && q.db))
  ok(n1 && String(n1.cover).startsWith('asset:'), 'base: 행의 커버', n1 && n1.cover)
  ok(!base.r.skipped.some((s) => /카드 그림/.test(s)), 'base: 카드 그림이 banner면 못 옮겼다고 하지 않는다', base.r.skipped)
  eq('오류 없음', errs || [], [])
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.log('FAIL 예외 ' + (e && e.stack || e)); process.exit(1) })
