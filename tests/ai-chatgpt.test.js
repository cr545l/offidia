// Android 앱의 ChatGPT 로그인: API 키 없이 사용자의 ChatGPT 요금제로 AI 채팅을 쓴다. 앱 묶음(mobile/build.mjs)을 가짜 네이티브(OffidiaChatGpt)로 띄워
// 설정의 로그인 · 로그아웃, 모델 목록, 스트리밍과 도구 호출의 모양, 멈춤, 한도 · 만료 오류를 본다. 답의 모양은 실제 API(2026-12-30)에서 옮겼다.
// 네이티브 쪽(OffidiaChatGpt.java)의 로그인 · 암호화 · 토큰 갱신은 여기서 보지 못한다.
const { spawnSync } = require('child_process')
const path = require('path')
const H = require('./lib/harness'), { ok, eq } = H
;(async () => {
  const www = path.join(H.dir, 'www-chatgpt')
  const built = spawnSync(process.execPath, [path.join(H.ROOT, 'mobile', 'build.mjs'), www], { encoding: 'utf8' })
  ok(built.status === 0, '앱 묶음을 만든다', built.stderr)
  const doc = { format: 'offidia/notes', version: 1, docId: 'doc-a', title: '가', home: 'home', pages: [{ id: 'home', title: '홈', icon: '', parent: null, blocks: [{ id: 'b0', type: 'p', html: '첫 줄' }] }] }
  const browser = await H.chromium.launch()
  const context = await browser.newContext({ viewport: { width: 400, height: 800 }, locale: 'ko-KR' })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errs = H.watchErrors(page)
  const direct = []
  page.on('request', (r) => { if (/openai\.com/.test(r.url())) direct.push(r.url()) })
  await page.addInitScript(({ doc }) => {
    const N = window.__native = { listeners: {}, requests: [], aborts: [], signIns: [], queue: [], prefs: { 'offidia-library': JSON.stringify({ documents: [{ id: 'A', docId: 'doc-a', title: '가', snapshot: 'sa' }], active: 'A', settings: {}, auto: false }) },
      files: { 'library/sa.json': JSON.stringify(doc) }, account: { signedIn: false, email: '' } }
    const status = async () => ({ on: false, allowed: false, canAsk: false, exact: false })
    const models = { models: [{ slug: 'gpt-6.3-astra', visibility: 'list', input_modalities: ['text', 'image'] }, { slug: 'gpt-6-luna', visibility: 'list', input_modalities: ['text'] }, { slug: 'gpt-reserve', visibility: 'hide', input_modalities: ['text'] }] }
    const emit = (id, type, x = {}) => N.listeners.http({ id, type, ...x })
    /** 답 하나를 사건들로: 한글이 조각 사이에서 끊기게 바이트로 잘게 나눈다 */
    const answer = async (id, status, contentType, text, hold) => {
      emit(id, 'head', { status, contentType })
      const bytes = new TextEncoder().encode(text)
      for (let i = 0; i < bytes.length; i += 100) { emit(id, 'data', { data: btoa(String.fromCharCode(...bytes.slice(i, i + 100))) }); await 0 }
      if (!hold) emit(id, 'end')
    }
    const sse = (events) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')
    window.Capacitor = { Plugins: {
      App: { addListener: async (n, f) => { N.listeners[n] = f } },
      Preferences: { get: async ({ key }) => ({ value: N.prefs[key] ?? null }), set: async ({ key, value }) => { N.prefs[key] = value } },
      Filesystem: { readFile: async ({ path }) => { if (!(path in N.files)) throw new Error('missing ' + path); return { data: N.files[path] } }, writeFile: async ({ path, data }) => { N.files[path] = data }, deleteFile: async ({ path }) => { delete N.files[path] } },
      CapacitorHttp: {}, OffidiaCredentials: {}, OffidiaUpdate: { source: async () => ({ source: 'apk' }), check: async () => ({}) },
      OffidiaReminders: { addListener: async () => {}, status, known: async () => ({ stamps: {} }), setChannelName: async () => {}, put: async () => {}, request: status, setOn: status, openSettings: async () => {} },
      OffidiaChatGpt: {
        addListener: async (n, f) => { N.listeners[n] = f }, status: async () => ({ ...N.account }),
        signIn: (o) => new Promise((resolve, reject) => { N.signIns.push(o); N.finish = (account) => resolve({ ...(N.account = account) }); N.fail = (code) => reject(Object.assign(new Error('x'), { code })) }),
        cancelSignIn: async () => N.fail('canceled'), signOut: async () => ({ ...(N.account = { signedIn: false, email: N.account.email }), revoked: N.revoked !== false }),
        abort: async ({ id }) => { N.aborts.push(id) },
        request: async ({ id, path, body }) => {
          N.requests.push({ id, path, body: body ? JSON.parse(body) : null })
          if (path === '/models') { setTimeout(() => answer(id, 200, 'application/json', JSON.stringify(models))); return }
          const r = N.queue.shift() || { text: '(대본 없음)' }
          setTimeout(() => {
            if (r.gone) { emit(id, 'error', { code: 'signed_out', message: 'expired' }); return }
            if (r.http) { answer(id, r.http[0], 'application/json', JSON.stringify(r.http[1])); return }
            const items = [{ type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'enc-1' }]
            if (r.call) items.push({ type: 'function_call', id: 'fc_1', call_id: 'call_1', namespace: 'offidia', name: r.call[0], arguments: JSON.stringify(r.call[1]), status: 'completed' })
            const events = [{ type: 'response.created', response: {} }, ...((r.text || '').match(/[\s\S]{1,3}/g) || []).map((delta) => ({ type: 'response.output_text.delta', delta })), ...items.map((item) => ({ type: 'response.output_item.done', item }))]
            events.push(r.failed ? { type: 'response.failed', response: { error: { code: r.failed, message: 'raw message' } } } : { type: 'response.completed', response: { output: items } })
            answer(id, 200, '', sse(r.hold ? events.slice(0, 4) : events), r.hold) // 실제 답에도 content-type이 없다
          })
        },
      },
    } }
  }, { doc })
  const w = (ms = 150) => page.waitForTimeout(ms), ev = (f, a) => page.evaluate(f, a)
  await page.goto('file:///' + path.join(www, 'index.html').replace(/\\/g, '/')); await page.waitForSelector('#app .page'); await w(500)

  // ---- 설정: 로그인 ----
  const sec = '.ai-prov[data-provider="chatgpt"]', btn = sec + ' .ai-login'
  const text = (s) => page.locator(s).innerText()
  const openAi = async () => { await page.keyboard.press('Control+,'); await page.waitForSelector('.st-full'); await page.click('.st-item[data-page="ai"]'); await page.waitForSelector(sec) }
  await openAi()
  eq('로그인하기 전', [await text(sec + ' .ai-state'), await text(btn), await page.locator(sec + ' .ai-key').count()], ['로그인하지 않음', 'ChatGPT로 로그인', 0])
  eq('로그인하기 전에는 요청하지 않는다', await ev(() => window.__native.requests.length), 0)
  await page.click(btn); await w()
  eq('기다리는 동안은 취소 단추', await text(btn), '취소')
  await page.click(btn); await w()
  eq('취소', [await text(btn), await text(sec + ' .ai-msg')], ['ChatGPT로 로그인', '로그인을 취소했습니다'])
  await page.click(btn); await w(); await ev(() => window.__native.fail('plan')); await w()
  ok(/허용해야/.test(await text(sec + ' .ai-msg')), '요금제 사용을 허용하지 않으면 알린다')
  await page.click(btn); await w(); await ev(() => window.__native.finish({ signedIn: true, email: 'me@example.test' })); await w(300)
  eq('로그인', [await text(sec + ' .ai-state'), await text(btn)], ['me@example.test(으)로 로그인함', '로그아웃'])
  ok(/요금제의 사용 한도를 씁니다/.test(await text(sec + ' .ai-msg')), '요금제 한도를 쓴다고 알린다')
  eq('모델: 감춘 것은 빼고 받은 차례대로', await page.locator(sec + ' datalist option').evaluateAll((l) => l.map((o) => o.value)), ['gpt-6.3-astra', 'gpt-6-luna'])
  eq('기본 모델은 첫 모델', await page.getAttribute(sec + ' .ai-model', 'placeholder'), '비워 두면 gpt-6.3-astra')
  ok(!/me@example|token/i.test(await ev(() => JSON.stringify(localStorage))), '로그인 정보는 웹 저장소에 적지 않는다')
  await ev(() => window.__native.queue.push({ call: ['ping', {}] })); await page.click(sec + ' .ai-probe'); await w(300)
  ok(/도구를 씁니다/.test(await text(sec + ' .ai-msg')), '도구 직접 확인', await text(sec + ' .ai-msg'))
  for (let i = 0; i < 3 && await page.locator('.st-full').count(); i++) { await page.keyboard.press('Escape'); await w(300) } // 좁은 화면에서는 분류 목록을 거쳐 닫힌다

  // ---- 채팅 ----
  await page.keyboard.press('Control+j'); await page.waitForSelector('.ai-input')
  const idle = () => page.waitForFunction(() => document.querySelector('.ai-a') && !document.querySelector('.ai-a.busy'))
  const send = async (t) => { await page.fill('.ai-input', t); await page.press('.ai-input', 'Enter'); await w(100) }
  ok(/^ChatGPT · gpt-6\.3-astra/.test(await text('.ai-model-btn')), '모델 단추', await text('.ai-model-btn'))
  ok(/ChatGPT 요금제 사용/.test(await page.getAttribute('.ai-model-btn', 'title')), '요금제를 쓰는 중임을 보인다')
  await ev(() => window.__native.queue.push({ call: ['list_pages', {}] }, { text: '페이지는 “홈” 하나입니다. 끝까지 받았습니다.' }))
  await send('페이지 목록'); await idle(); await w(300)
  const rq = (await ev(() => window.__native.requests)).filter((r) => r.path === '/responses').slice(1)
  eq('도구를 부르고 이어서 답한다', rq.length, 2)
  eq('요청의 모양', [rq[0].body.model, rq[0].body.stream, rq[0].body.store, rq[0].body.tools.length, rq[0].body.tools[0].type, rq[0].body.tools[0].name], ['gpt-6.3-astra', true, false, 1, 'namespace', 'offidia'])
  ok(rq[0].body.tools[0].tools.some((t) => t.type === 'function' && t.name === 'list_pages'), '도구는 이름 공간 안에')
  eq('다음 단계에 받은 항목과 결과를 돌려준다', rq[1].body.input.slice(-3).map((x) => [x.type, x.namespace || x.encrypted_content || x.call_id]), [['reasoning', 'enc-1'], ['function_call', 'offidia'], ['function_call_output', 'call_1']])
  const log = () => page.locator('.ai-a').last().innerText()
  ok((await log()).includes('페이지는 “홈” 하나입니다. 끝까지 받았습니다.'), '조각 사이에서 끊긴 한글도 그대로', await log())
  await ev(() => window.__native.queue.push({ text: '둘째 답' })); await send('다시'); await idle()
  const old = (await ev(() => window.__native.requests)).pop().body.input.filter((x) => x.type === 'function_call')
  eq('지난 질문의 도구 호출에도 이름 공간', old.map((x) => [x.name, x.namespace]), [['list_pages', 'offidia']])

  // ---- 멈춤 · 오류 ----
  await ev(() => window.__native.queue.push({ text: '길게 이어지는 답', hold: true })); await send('길게'); await w(200)
  await page.click('.ai-send'); await idle()
  eq('멈추면 네이티브 요청도 끊는다', await ev(() => { const N = window.__native; return N.aborts.includes(N.requests[N.requests.length - 1].id) }), true)
  await ev(() => window.__native.queue.push({ failed: 'subscription_sharing_usage_limit_exceeded' })); await send('한도'); await idle(); await w()
  ok(/사용 한도에 도달했습니다/.test(await log()), '스트림 도중의 한도 오류', await log())
  await ev(() => window.__native.queue.push({ http: [403, { error: { code: 'subscription_sharing_user_not_eligible', message: 'no' } }] })); await send('자격'); await idle(); await w()
  ok(/다른 앱에 쓸 수 없습니다/.test(await log()), 'HTTP 오류의 코드', await log())
  await ev(() => window.__native.queue.push({ http: [503, { detail: 'direct routing unavailable' }] })); await send('경로'); await idle(); await w()
  ok(/direct routing unavailable/.test(await log()), 'detail만 있는 오류', await log())
  await ev(() => window.__native.queue.push({ gone: true })); await send('만료'); await idle(); await w()
  ok(/다시 로그인하세요/.test(await log()), '로그인이 끝나면 다시 로그인하라고', await log())

  // ---- 로그아웃 ----
  await openAi()
  eq('끝난 로그인은 설정에서도 로그아웃 상태', [await text(sec + ' .ai-state'), await page.locator(sec + ' .ai-account button').allInnerTexts()], ['로그인하지 않음', ['ChatGPT로 로그인', '다른 계정으로 로그인']])
  await page.click(sec + ' .ai-account button:nth-child(2)'); await w()
  eq('다른 계정', await ev(() => window.__native.signIns.pop().other), true)
  await ev(() => window.__native.finish({ signedIn: true, email: 'b@example.test' })); await w(300)
  await ev(() => { window.__native.revoked = false }); await page.click(btn); await w()
  ok(/OpenAI에 알리지 못했습니다/.test(await text(sec + ' .ai-msg')), '원격 해제를 확인하지 못하면 알린다')
  eq('웹 쪽에서 OpenAI로 바로 보낸 요청이 없다', direct, [])
  ok(!errs.length, 'no console errors', errs.slice(0, 10))

  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
