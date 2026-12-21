// 시작 문서(파일에 든 실제 문서)로 전체 내보내기 → zip → 다시 가져오기 → 실행 취소, 그리고 인쇄(PDF) 화면.
const H = require('./lib/harness'), { ok } = H
;(async () => {
  const { browser, page, errs } = await H.open({ viewport: { width: 900, height: 1100 }, edit: true, timeout: 20000 })
  await page.waitForSelector('.blk')
  const count = () => page.evaluate(() => window.offidia.doc().pages.length)
  const n0 = await count()
  ok(n0 > 1, 'start doc has pages', n0)
  for (const format of ['md', 'html']) {
    const r = await page.evaluate(async (format) => {
      const files = window.offidia.exportFiles({ format, scope: 'all' })
      const zip = await window.offidia.zip(files)
      const p = window.offidia.importFiles([new File([zip], 'all.zip')])
      const t = setInterval(() => { const b = [...document.querySelectorAll('.modal .acts button')].find((x) => x.textContent === '확인'); if (b) b.click() }, 50)
      const res = await p
      clearInterval(t)
      return { files: files.length, names: files.map((f) => f.name).slice(0, 5), res: res && { ...res, skipped: (res.skipped || []).slice(0, 5) }, pages: window.offidia.doc().pages.length }
    }, format)
    const nt = await page.evaluate(() => window.offidia.doc().pages.filter((p) => p.tpl).length) // 행 템플릿은 파일로 내보내지 않는다
    ok(r.files >= n0 - nt && r.files > 0, `${format}: export all gives files`, r)
    ok(r.res && r.res.pages > 0 && r.pages === n0 + r.res.pages + r.res.databases + r.res.rows, `${format}: zip import adds the reported pages · databases · rows`, r)
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200)
    ok((await count()) === n0, `${format}: undo removes the imported pages`, await count())
  }
  await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1 } })
  await page.evaluate(() => window.offidia.export({ format: 'pdf', scope: 'subtree' }))
  await page.waitForSelector('.print-root article', { state: 'attached' })
  await page.emulateMedia({ media: 'print' })
  await page.screenshot({ path: H.tmp('shot-print.png'), fullPage: false })
  const pr = await page.evaluate(() => ({ articles: document.querySelectorAll('.print-root article').length, text: document.querySelector('.print-root article').textContent.trim().length, printed: window.__printed || 0 }))
  ok(pr.articles >= 1 && pr.text > 0, 'pdf: print view has the page articles', pr)
  ok(!errs.length, 'no console errors', errs.slice(0, 5))
  await browser.close(); process.exit(H.fails() ? 1 : 0)
})()
