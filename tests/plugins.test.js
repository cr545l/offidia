// 플러그인(이슈 #32): 설치(설정 › 플러그인) · 파일 형식(플러그인 블록) · 격리된 틀(키 · 화면 · 네트워크에 닿지 못함) · 권한 ·
// 슬래시 · 명령 · 플러그인 블록(데이터 · 마지막 모습 · 실행 취소) · 허용(브라우저마다) · 안전 모드 · 끄기 · 제거 · 다른 주소로 옮겨 가면 멈춤 ·
// 외부 편집으로 들어온 플러그인 · 업데이트 · 큰 문서 · build.mjs --keep-doc 보존 · manifest 검사 · CSS 검사
const fs = require('fs'), path = require('path'), http = require('http'), { spawnSync } = require('child_process')
const H = require('./lib/harness'), { ok, eq } = H

const TAG = '<script type="application/offidia' + '+plugin"'
const count = (s, sub) => s.split(sub).length - 1
const PROBE_MAIN = `
offidia.commands.add({ id: 'probe', name: 'Run probe', async run() {
  const r = {}
  try { localStorage.getItem('offidia:ai-settings'); r.ls = 'open' } catch (e) { r.ls = 'blocked' }
  try { r.parent = window.parent.document ? 'open' : 'none' } catch (e) { r.parent = 'blocked' }
  try { r.top = window.top.location.href ? 'open' : 'none' } catch (e) { r.top = 'blocked' }
  try { await fetch(self.NET_URL); r.net = 'open' } catch (e) { r.net = 'blocked' }
  try { r.pages = (await offidia.doc.pages()).length } catch (e) { r.pages = 'err ' + e.message }
  try { await offidia.doc.appendBlocks('x', []); r.write = 'open' } catch (e) { r.write = e.message }
  await offidia.ui.toast('PROBE ' + JSON.stringify(r))
} })
offidia.commands.add({ id: 'leave', name: 'Leave', run() { location.href = 'about:blank' } })
offidia.blocks.define('counter', { name: 'Counter', icon: 'plus', data: { n: 0 }, render(el, ctx) {
  const b = document.createElement('button'); b.id = 'inc'; b.textContent = 'n=' + ctx.data.n; b.style.height = '30px'
  b.onclick = () => { const n = (ctx.data.n || 0) + 1; b.textContent = 'n=' + n; ctx.update({ n }, { text: 'Counter: ' + n }) }
  el.append(b)
}, update(el, ctx) { el.querySelector('#inc').textContent = 'n=' + ctx.data.n } })
offidia.slash.add({ id: 'counter', label: 'Counter block', block: 'counter', keywords: 'probe counter' })
`
const PROBE = { manifest: { id: 'probe', name: 'Probe', version: '1.0.0', author: 'Tests', description: 'Checks the sandbox </script> <!-- x', permissions: ['doc:read'] },
  main: PROBE_MAIN, styles: '.plg-probe-mark{outline:1px solid red}' }

;(async () => {
  // 바깥 주소 대신 쓰는 작은 서버(CORS 허용): 'net:' 권한이 없으면 막히고 있으면 닿는지 본다
  const server = http.createServer((req, res) => { res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'text/plain' }); res.end('pong') })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const NET = 'http://127.0.0.1:' + server.address().port
  const probe = (perms) => ({ ...PROBE, main: 'self.NET_URL = ' + JSON.stringify(NET + '/ping') + '\n' + PROBE_MAIN, manifest: { ...PROBE.manifest, permissions: perms } })

  // 틀 안에서 막힌 요청(CSP) · 막힌 접근은 브라우저가 콘솔에 남긴다: 그것이 이 테스트가 확인하는 동작이다
  const IGNORE = /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FILE_NOT_FOUND|Content Security Policy|Refused to connect|sandboxed|cross-origin frame/
  const T = await H.open({ kind: 'empty+hook', edit: true, ignore: IGNORE })
  const { page } = T
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const toastText = async (re) => { await page.waitForFunction((r) => new RegExp(r).test(document.querySelector('.toast')?.textContent || ''), re.source); return page.locator('.toast').textContent() }

  // ---- 1. 설정 › 플러그인에서 파일로 설치(검토 창) ----
  const bundleFile = H.tmp('probe.offidia-plugin.json')
  fs.writeFileSync(bundleFile, JSON.stringify(probe(['doc:read'])))
  await page.keyboard.press('Control+,')
  await page.locator('.st-item[data-page="plugins"]').click()
  ok(await page.locator('.st-row[data-key="plg-none"]').isVisible(), 'settings: empty list says no plugins')
  await page.locator('.st-sec-end button', { hasText: '설치…' }).click()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.menu .item', { hasText: '파일에서…' }).click()])
  await chooser.setFiles(bundleFile)
  await page.locator('.modal h2', { hasText: '플러그인 설치' }).waitFor()
  const review = await page.locator('.plg-review').textContent()
  ok(review.includes('Probe') && review.includes('문서의 모든 페이지와 내용을 읽습니다') && review.includes('격리된 틀'), 'review: shows name, permissions and the sandbox note', review)
  ok(/코드 sha256: [0-9a-f]{64}/.test(review), 'review: shows the code sha256')
  await page.locator('.modal .acts button', { hasText: '설치' }).click()
  await page.waitForFunction(() => window.__ev('PLR.hosts.get("probe")?.ready === true'))
  ok(await page.locator('.st-row[data-key="plg-probe"] .plg-state[data-state="run"]').isVisible(), 'settings: the installed plugin is running')
  await page.keyboard.press('Escape')

  // ---- 2. 파일 형식 ----
  const html = await page.evaluate(() => window.offidia.serialize())
  eq('format: one plugin block', count(html, TAG), 1)
  const docEnd = html.indexOf('</script>', html.indexOf('id="offidia-doc"'))
  ok(html.slice(docEnd + 9).startsWith('\n' + TAG), 'format: the plugin block comes right after the document block')
  const blk = html.slice(html.indexOf(TAG), html.indexOf('</script>', html.indexOf(TAG)) + 9)
  const body = blk.slice(blk.indexOf('>') + 1, -9)
  ok(!body.includes('<') && JSON.parse(body).manifest.id === 'probe', 'format: the block is JSON with "<" escaped', blk.slice(0, 200))
  const sha = await ev('PLG.list[0].sha')
  ok(blk.includes('data-id="probe"') && blk.includes('data-version="1.0.0"') && blk.includes(`data-sha256="${sha}"`), 'format: id, version and sha256 attributes')
  ok(!JSON.parse(await page.evaluate(() => window.offidia.docText())).plugins && !(await page.evaluate(() => window.offidia.docText())).includes('Checks the sandbox'), 'format: plugin code is not in the document JSON')
  eq('format: splitDocHtml reads it back and the shell has no plugin block', await ev(`(() => { const r = splitDocHtml(${JSON.stringify(html)}); return [r.plugins.length, r.shell.includes(${JSON.stringify(TAG)}), pluginKey(r.plugins) === pluginKey(PLG.list)] })()`), [1, false, true])
  ok(await page.locator('style[data-plg="probe"]').count() === 1, 'styles: the plugin CSS is applied to the app')

  // ---- 3. 격리 · 권한 ----
  await ev(`plgRunCommand('probe', 'probe')`)
  const t1 = await toastText(/PROBE /)
  const r1 = JSON.parse(t1.slice(t1.indexOf('{')))
  eq('sandbox: no localStorage (AI keys, tokens)', r1.ls, 'blocked')
  eq('sandbox: no access to the offidia page', [r1.parent, r1.top], ['blocked', 'blocked'])
  eq('sandbox: network is closed without a net: permission', r1.net, 'blocked')
  eq('permission doc:read: the plugin can list pages', typeof r1.pages, 'number')
  ok(/doc:write/.test(r1.write), 'permission: writing without doc:write is refused with a hint', r1.write)

  // ---- 4. 슬래시 → 플러그인 블록 · 데이터 · 마지막 모습 · 실행 취소 ----
  await page.locator('.blk .txt[contenteditable="true"]').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/Counter')
  await page.locator('.menu-slash .item', { hasText: 'Counter block' }).waitFor()
  ok(await page.locator('.menu-slash .sec', { hasText: '플러그인' }).count() === 0, 'slash: filtered list has no section header')
  await page.keyboard.press('Enter')
  const frame = page.frameLocator('.blk[data-type="plugin"] iframe.plg-frame')
  await frame.locator('#inc').waitFor()
  eq('block: the plugin renders inside its frame', await frame.locator('#inc').textContent(), 'n=0')
  eq('block: frame is sandboxed without allow-same-origin', await page.locator('.blk[data-type="plugin"] iframe').getAttribute('sandbox'), 'allow-scripts')
  await frame.locator('#inc').click()
  await page.waitForFunction(() => window.__ev(`curPage().blocks.find((b) => b.type === 'plugin')?.data?.n === 1`))
  eq('block: ctx.update stores data and the snapshot', await ev(`(() => { const b = curPage().blocks.find((b) => b.type === 'plugin'); return [b.plugin, b.kind, b.data, b.snap] })()`), ['probe', 'counter', { n: 1 }, { text: 'Counter: 1' }])
  const h1 = await page.locator('.blk[data-type="plugin"] iframe').evaluate((f) => f.getBoundingClientRect().height)
  ok(h1 >= 24 && h1 < 80, 'block: the frame height follows its content', h1)
  await page.locator('.blk[data-type="plugin"] iframe').evaluate((f) => { f.dataset.mark = 'same' })
  await page.keyboard.press('Escape')
  await ev('undo()')
  await page.waitForFunction(() => window.__ev(`curPage().blocks.find((b) => b.type === 'plugin')?.data?.n === 0`))
  await page.waitForFunction(() => { const f = document.querySelector('.blk[data-type="plugin"] iframe'); return f && f.contentWindow && true })
  await page.waitForTimeout(150)
  eq('block: undo sends the old data back into the same frame', [await frame.locator('#inc').textContent(), await page.locator('.blk[data-type="plugin"] iframe').getAttribute('data-mark')], ['n=0', 'same'])
  await ev('redo()')
  await page.waitForTimeout(150)
  eq('block: redo', await frame.locator('#inc').textContent(), 'n=1')
  eq('block: search text and Markdown use the snapshot', await ev(`[blockPlain(curPage().blocks.find((b) => b.type === 'plugin')), pageToMarkdown(curPage()).includes('Counter: 1')]`), ['Counter: 1', true])

  // ---- 5. 다시 열기: 같은 브라우저(허용 기억) ----
  const saved = await page.evaluate(() => window.offidia.serialize())
  const file2 = H.tmp('saved.html')
  fs.writeFileSync(file2, saved)
  const P2 = await T.ctx.newPage()
  const errs2 = H.watchErrors(P2, { ignore: IGNORE })
  await P2.goto(H.url(file2))
  await P2.waitForFunction(() => !!window.offidia)
  await P2.waitForFunction(() => !!document.querySelector('.blk[data-type="plugin"] iframe.plg-frame'))
  eq('reopen: the plugin runs from the file (trusted in this browser)', await P2.frameLocator('.blk[data-type="plugin"] iframe').locator('#inc').textContent(), 'n=1')
  ok(!errs2.length, 'reopen: no console errors', errs2)
  await P2.close()

  // ---- 6. 다른 브라우저: 허용 전에는 돌지 않고 마지막 모습만, 검토 후 허용 ----
  const ctx3 = await T.browser.newContext({ viewport: { width: 1300, height: 900 } })
  await ctx3.addInitScript(H.noPicker)
  const P3 = await ctx3.newPage()
  const errs3 = H.watchErrors(P3, { ignore: IGNORE })
  await P3.goto(H.url(file2))
  await P3.waitForFunction(() => !!window.offidia)
  await P3.waitForSelector('.blk[data-type="plugin"] .plg-fallback')
  eq('untrusted: no frame runs', await P3.locator('iframe.plg-frame').count(), 0)
  const fb = await P3.locator('.blk[data-type="plugin"] .plg-fallback').textContent()
  ok(fb.includes('Counter: 1') && fb.includes('아직 허용하지 않은'), 'untrusted: the block shows its snapshot and why', fb)
  await P3.waitForFunction(() => /허용하지 않은 플러그인이 1개/.test(document.querySelector('.toast')?.textContent || ''))
  ok(true, 'untrusted: a notice offers to review')
  await P3.locator('.toast .toast-act').click()
  await P3.locator('.st-row[data-key="plg-probe"] .plg-state[data-state="untrusted"]').waitFor()
  await P3.locator('.st-row[data-key="plg-probe"] button', { hasText: '검토 후 허용…' }).click()
  await P3.locator('.modal h2', { hasText: '플러그인 허용' }).waitFor()
  await P3.locator('.modal .acts button', { hasText: '허용' }).click()
  await P3.waitForFunction(() => !!document.querySelector('.blk[data-type="plugin"] iframe.plg-frame'))
  eq('allow: after review the plugin runs in this browser', await P3.frameLocator('.blk[data-type="plugin"] iframe').locator('#inc').textContent(), 'n=1')
  ok(!errs3.length, 'untrusted → allow: no console errors', errs3)
  // 안전 모드: 주소의 ?plugins=off
  await P3.goto(H.url(file2) + '?plugins=off')
  await P3.waitForFunction(() => !!window.offidia)
  await P3.waitForSelector('.blk[data-type="plugin"] .plg-fallback')
  ok((await P3.locator('.plg-fallback').textContent()).includes('안전 모드') && (await P3.locator('iframe.plg-frame').count()) === 0, 'safe mode: ?plugins=off runs nothing')
  await ctx3.close()

  // ---- 7. 다른 주소로 옮겨 가면 멈춘다 ----
  await ev(`plgRunCommand('probe', 'leave')`)
  await page.waitForFunction(() => window.__ev('PLR.errors.has("probe")'))
  eq('navigation: the plugin is stopped and its frames are gone', await ev(`[PLR.hosts.has('probe'), document.querySelectorAll('iframe.plg-frame').length, plgState(PLG.list[0])]`), [false, 0, 'stopped'])
  ok((await page.locator('.blk[data-type="plugin"] .plg-fallback').textContent()).includes('옮겨 가려 해서'), 'navigation: the block says why')
  await page.keyboard.press('Control+,')
  await page.locator('.st-row[data-key="plg-probe"] button', { hasText: '다시 시작' }).click()
  await page.waitForFunction(() => window.__ev('PLR.hosts.get("probe")?.ready === true'))
  ok(true, 'navigation: restart from settings')

  // ---- 8. 업데이트(같은 id): 늘어난 권한을 표시, 네트워크 권한이 실제로 열린다 ----
  const upd = probe(['doc:read', 'net:' + NET])
  upd.manifest.version = '1.1.0'
  fs.writeFileSync(bundleFile, JSON.stringify(upd))
  await page.locator('.st-sec-end button', { hasText: '설치…' }).click()
  const [ch2] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.menu .item', { hasText: '파일에서…' }).click()])
  await ch2.setFiles(bundleFile)
  await page.locator('.modal h2', { hasText: '플러그인 업데이트' }).waitFor()
  const rv2 = await page.locator('.plg-review').textContent()
  ok(rv2.includes('1.0.0 → 1.1.0') && rv2.includes('새 권한') && rv2.includes(NET), 'update: shows the version change and the new permission', rv2)
  await page.locator('.modal .acts button', { hasText: '업데이트' }).click()
  await page.waitForFunction(() => window.__ev('PLR.hosts.get("probe")?.ready === true && PLG.list[0].manifest.version === "1.1.0"'))
  await page.keyboard.press('Escape')
  await ev(`plgRunCommand('probe', 'probe')`)
  const t2 = await toastText(/PROBE .*"net":"open"/)
  ok(t2.includes('"net":"open"') && t2.includes('"ls":"blocked"'), 'net permission: only the declared origin opens', t2)
  eq('update: still one plugin block, block data kept', [count(await page.evaluate(() => window.offidia.serialize()), TAG), await ev(`curPage().blocks.find((b) => b.type === 'plugin').data`)], [1, { n: 1 }])

  // ---- 9. 업데이트(새 앱)와 사본은 플러그인 블록을 옮긴다 ----
  const fresh = fs.readFileSync(H.TARGET, 'utf8')
  const moved = await ev(`docOutText(docOut(${JSON.stringify(fresh)}, S.doc))`)
  eq('app update: the new app keeps the plugin block', [count(moved, TAG), count(fresh, TAG)], [1, 0])
  // 안드로이드 앱(mobile/build.mjs portable)은 플러그인을 설치 · 제거하지 않는다: 써 넣는 파일에 있던 플러그인 블록을 그대로 둔다
  eq('mobile write-back: keeps the plugin blocks of the file it writes to', await ev(`(() => { const own = PLG.list; PLG.list = []
    try { const out = docOutText(docOut(${JSON.stringify(moved)}, S.doc, plgListOf(splitDocHtml(${JSON.stringify(moved)}).plugins))); return [out.split(${JSON.stringify(TAG)}).length - 1, pluginKey(splitDocHtml(out).plugins) === pluginKey(own)] }
    finally { PLG.list = own } })()`), [1, true])
  // 페이지 내보내기 · 문서 나누기: 그 부분이 쓰는 플러그인만(블록이나 설정이 있는 것)
  eq('export: only plugins the pages use', await ev(`[plgUsedIn({ pages: [{ blocks: [{ type: 'p' }] }] }).length, plgUsedIn({ pages: [{ blocks: [{ type: 'plugin', plugin: 'probe' }] }] }).map((p) => p.id),
    plgUsedIn({ pages: [], pluginData: { probe: { a: 1 } } }).map((p) => p.id), plgUsedIn({ pages: [], templates: [{ pages: [{ blocks: [{ type: 'plugin', plugin: 'probe' }] }] }] }).length]`), [0, ['probe'], ['probe'], 1])
  const pageExport = await ev(`(() => { const o = exportDocFile({ scope: 'page' }).out; return [docOutText(o).split(${JSON.stringify(TAG)}).length - 1] })()`)
  eq('export: a page with a plugin block carries that plugin', pageExport, [1])

  // ---- 10. 끄기 · 제거 ----
  await page.keyboard.press('Control+,')
  await page.locator('.st-row[data-key="plg-probe"] .st-sw').click()
  await page.waitForFunction(() => window.__ev('!PLR.hosts.has("probe") && PLG.list[0].off === true'))
  ok((await page.evaluate(() => window.offidia.serialize())).includes('data-off>'), 'off: written as data-off on the block')
  await page.locator('.st-row[data-key="plg-probe"] .st-sw').click()
  await page.waitForFunction(() => window.__ev('PLR.hosts.get("probe")?.ready === true'))
  await page.locator('.st-row[data-key="plg-probe"] button', { hasText: '제거' }).click()
  await page.locator('.modal .acts button.danger', { hasText: '제거' }).click()
  await page.waitForFunction(() => window.__ev('PLG.list.length === 0'))
  await page.keyboard.press('Escape')
  eq('remove: no plugin block, no frames, no styles', [count(await page.evaluate(() => window.offidia.serialize()), TAG), await page.locator('iframe.plg-frame').count(), await page.locator('style[data-plg]').count()], [0, 0, 0])
  ok((await page.locator('.blk[data-type="plugin"] .plg-fallback').textContent()).includes('Counter: 1'), 'remove: the block keeps its last look')

  // ---- 11. 외부 편집(코딩 에이전트)이 플러그인 블록을 넣으면: 받아들이되 허용 전에는 돌지 않는다 ----
  await ev(`window.__mkFile = (name, data, mod = 1000) => {
    const st = { data: new Blob([data]), mod, writes: 0 }
    window.__st = st
    return { kind: 'file', name, queryPermission: async () => 'granted', requestPermission: async () => 'granted',
      getFile: async () => new File([st.data], name, { lastModified: st.mod }),
      createWritable: async () => { const parts = []; return { write: async (d) => { parts.push(d) }, close: async () => { st.data = new Blob(parts); st.mod += 1000; st.writes++ }, abort: async () => {} } } }
  }; 'ok'`)
  eq('disk: attached to a fake file', await ev(`adopt(__mkFile('ext.html', pristineShell()), false)`), true)
  await ev('S.rev++; flush()')
  await page.waitForFunction(() => window.__ev('__st.writes > 0 && !dirty()'))
  const extBundle = probe([]); extBundle.manifest.id = 'from-agent'; extBundle.manifest.name = 'From agent'
  const extRec = await ev(`(() => { const r = plgRecord(${JSON.stringify(extBundle)}); return { text: r.text, sha: r.sha } })()`)
  await ev(`(async () => { const t = await __st.data.text(); const i = t.indexOf('</script>', t.indexOf('id="offidia-doc"')) + 9
    __st.data = new Blob([t.slice(0, i) + '\\n' + ${JSON.stringify(TAG)} + ' data-id="from-agent">' + ${JSON.stringify(extRec.text)} + '</scr' + 'ipt>' + t.slice(i)]); __st.mod += 5000 })()`)
  await page.waitForFunction(() => window.__ev('PLG.list.some((p) => p.id === "from-agent")'), null, { timeout: 8000 })
  eq('disk: an added plugin block is adopted but not run', await ev(`[plgState(plgById('from-agent')), PLR.hosts.has('from-agent'), dirty()]`), ['untrusted', false, false])
  ok(/플러그인이 바뀌었습니다|허용하지 않은 플러그인/.test(await page.locator('.toast').textContent()), 'disk: tells the user')
  await ev('disconnect(false)')

  // ---- 12. 큰 문서: 자산 블록 뒤에 플러그인 블록 · 조각 읽기 ----
  await ev(`plgTrust(plgById('from-agent').sha); plgSync(); 'ok'`)
  await ev(`DOC_LIMIT.inline = 10; S.doc.assets['img-a'] = 'data:image/png;base64,' + 'A'.repeat(400); curPage().blocks.push(newBlock('image', { src: 'asset:img-a' })); touched(); renderAll(); 'ok'`)
  const bigText = await page.evaluate(() => window.offidia.serialize())
  const a1 = bigText.indexOf('<script type="application/offidia+asset"'), p1 = bigText.indexOf(TAG)
  ok(a1 > 0 && p1 > a1, 'big: plugin blocks come after the asset blocks', [a1, p1])
  eq('big: chunked reading finds both', await ev(`(async () => { DOC_READ.whole = 100; DOC_READ.chunk = 256; const r = await readDocFile(new Blob([${JSON.stringify(bigText)}])); DOC_READ.whole = 64e6; DOC_READ.chunk = 16 << 20; return [Object.keys(r.assets), r.plugins.length, r.shell.includes(${JSON.stringify(TAG)})] })()`), [['img-a'], 1, false])

  // ---- 13. build.mjs --keep-doc 은 플러그인 블록을 보존한다 ----
  const kept = H.tmp('kept', 'offidia.html')
  fs.mkdirSync(path.dirname(kept), { recursive: true })
  fs.writeFileSync(kept, bigText)
  const b = spawnSync(process.execPath, [path.join(H.ROOT, 'tools', 'build.mjs'), '--keep-doc', '--out', kept], { cwd: H.ROOT, encoding: 'utf8', timeout: 120000 })
  const keptText = fs.readFileSync(kept, 'utf8')
  ok(b.status === 0 && count(keptText, TAG) === 1 && keptText.includes(extRec.text), 'build --keep-doc: keeps the plugin block', (b.stdout || '') + (b.stderr || ''))

  // ---- 14. manifest 검사 · CSS 검사 ----
  const bad = async (m) => ev(`(() => { try { plgRecord({ manifest: ${JSON.stringify(m)}, main: 'x' }); return 'ok' } catch (e) { return e.name } })()`)
  eq('manifest: bad id', await bad({ id: 'Bad Id', name: 'x', version: '1.0.0' }), 'PluginError')
  eq('manifest: bad version', await bad({ id: 'a-b', name: 'x', version: '1' }), 'PluginError')
  eq('manifest: unknown permission', await bad({ id: 'a-b', name: 'x', version: '1.0.0', permissions: ['fs:all'] }), 'PluginError')
  eq('manifest: net must be https (or localhost)', await bad({ id: 'a-b', name: 'x', version: '1.0.0', permissions: ['net:http://evil.example'] }), 'PluginError')
  eq('manifest: newer plugin API', await bad({ id: 'a-b', name: 'x', version: '1.0.0', api: 99 }), 'PluginError')
  eq('manifest: good', await bad({ id: 'a-b', name: 'x', version: '1.0.0', permissions: ['doc:write', 'net:https://*.example.com'] }), 'ok')
  eq('css: external loads are refused', await ev(`[
    plgSafeCss('a{color:red}') !== null, plgSafeCss('a{background:url(https://x.example/a.png)}'), plgSafeCss('@import "x.css";'),
    plgSafeCss('a{background:u\\\\72l(https://x)}'), plgSafeCss('a{background-image:image-set("https://x" 1x)}'), plgSafeCss('a{background:url(data:image/png;base64,AA)}') !== null]`),
  [true, null, null, null, null, true])
  eq('sha256: matches the standard', await ev(`sha256Hex('abc')`), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')

  ok(!T.errs.length, 'no console errors', T.errs)
  server.close()
  await H.closeAll()
})().catch(async (e) => { H.bump('exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
