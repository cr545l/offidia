// ---- 파일 형식: 문서 블록 찾기 / 텍스트 splice --------------------------------
// 정규식 대신 indexOf: 앞에 공백을 붙인 정확한 id 속성으로 찾아 data-id 같은 유사품과 헷갈리지 않는다.
const DOC_ATTR = ` id="${DOC_BLOCK_ID}"`
function locateDocBlock(html) {
  const at = html.indexOf(DOC_ATTR)
  if (at < 0) return null
  const start = html.indexOf('>', at + DOC_ATTR.length)
  if (start < 0) return null
  const end = html.indexOf(SCRIPT_CLOSE, start + 1)
  if (end < 0) return null
  return { start: start + 1, end }
}
/** HTML 문자열에서 문서 블록 본문. 블록이 비었으면 '', 블록이 아예 없으면 null. */
function extractDocBlock(html) {
  const l = locateDocBlock(html)
  return l ? html.slice(l.start, l.end).replace(/\r\n/g, '\n').trim() : null
}
/** 셸 텍스트의 문서 블록과 <title>만 바꾼다. 나머지 바이트(앱 코드)는 그대로. */
function spliceDoc(html, body, title) {
  const l = locateDocBlock(html)
  if (!l) throw new Error(tt('#{id} 블록을 찾을 수 없습니다', { id: DOC_BLOCK_ID }))
  return retitle(html.slice(0, l.start) + '\n' + body + '\n' + html.slice(l.end), title)
}
/** HTML의 <title>(문서 블록보다 앞의 첫 것 — 앱 코드 안의 내보내기용 <title>은 그 뒤에 있다)을 문서 제목으로 */
function retitle(html, title) {
  const l = locateDocBlock(html), t0 = html.indexOf('<title>'), t1 = t0 < 0 ? -1 : html.indexOf('</title>', t0)
  return t0 >= 0 && t1 > t0 && (!l || t0 < l.start) ? html.slice(0, t0 + 7) + escapeHtml(title) + html.slice(t1) : html
}
let pristineHtml = ''
/** 부팅 때 복제한 셸(PRISTINE)을 문서 블록이 빈 HTML 글로. 파일 핸들 없이 저장할 때 여기에 문서를 넣는다. 셸은 바뀌지 않으므로 한 번만 만든다 */
// Android 앱의 화면은 앱 전용 HTML(mobile/build.mjs가 viewer.js에 기대게 바꾼 것)이라 다른 곳에서 열리지 않는다: 함께 담아 둔 데스크톱 HTML을 쓴다
function pristineShell() {
  if (!pristineHtml && window.offidiaMobile) {
    const html = window.offidiaMobile.desktopHtml()
    if (!html) throw new Error(tt('내보낼 HTML을 읽을 수 없습니다.'))
    pristineHtml = splitDocHtml(html).shell
  }
  if (!pristineHtml) {
    const clone = PRISTINE.cloneNode(true)
    for (const el of clone.querySelectorAll('[data-transient]')) el.remove()
    clone.getElementById(DOC_BLOCK_ID).textContent = ''
    pristineHtml = '<!DOCTYPE html>\n' + clone.documentElement.outerHTML + '\n'
  }
  return pristineHtml
}
/** 핸들 없이 저장할 때: 부팅 시 복제한 셸에 문서를 넣은 HTML 글. 아주 큰 문서는 글 하나가 될 수 없다(RangeError): 쓰는 곳은 docOutData로 Blob을 받는다 */
function serializeFromPristine(doc) { return docOutText(docOut(pristineShell(), doc)) }

// ---- 큰 문서: 그림 · 파일은 문서 블록 밖의 자산 블록에 -------------------------------------------
// 문서는 언제나 HTML 파일 하나다. 그런데 브라우저(V8)의 문자열은 536,870,888자를 넘을 수 없어서, 그림 · 파일까지 문서 JSON 하나(와 그것을 담은
// HTML 글 하나)에 넣으면 그 크기에서 저장도 읽기도 막힌다. 그래서 쓰는 자산이 DOC_LIMIT.inline을 넘는 문서는 자산을 하나씩 문서 블록 바로 뒤의
// 자산 블록에 담는다(작은 문서는 지금처럼 문서 JSON의 "assets"에 — 사람과 AI가 블록 하나만 보면 되게):
//   [문서 블록]  script type="application/offidia+json" id=offidia-doc  { … "assets"가 없다 … }
//   [자산 블록]  script type="application/offidia+asset" data-key="img-1"  data:image/webp;base64,…   ← 자산 하나에 블록 하나, 안에 빈칸 없이
//   (태그는 ASSET_TAG · assetBlock이 쓰는 그대로다. 이 주석에 태그를 그대로 적으면 앱의 script가 거기서 닫힌다)
// 블록 하나는 자산 하나 크기라 상한에 닿지 않는다. 저장은 조각을 Blob으로 이어 붙여 쓰고(docOutBlob — 문자열 하나로 합치지 않는다),
// 파일에서 읽을 때도 큰 파일은 조각으로 읽는다(readDocFile). 부팅 때는 DOM에서 하나씩 읽는다(core-base.js의 BOOT_ASSETS).
// 자산 블록은 문서 블록 바로 뒤에 이어 둔다(사이에는 빈칸 · 줄바꿈만): 읽는 쪽은 거기서만 찾는다. 자산 안의 "<"는 %3C로 적는다(데이터 URL에서 같은 뜻).
// 그래서 문서 크기를 막는 것은 이제 메모리다(DOC_LIMIT.max).
const ASSET_TAG = '<scr' + 'ipt type="' + ASSET_TYPE + '"'
const attrText = (s) => s.replace(/&(quot|lt|gt|amp);/g, (m, e) => ({ quot: '"', lt: '<', gt: '>', amp: '&' })[e])
const assetKeyOf = (tag) => { const m = / data-key="([^"]*)"/.exec(tag); return m ? attrText(m[1]) : '' }
/** 자산 블록 하나(앞에 줄바꿈). 자산 안의 "<"는 %3C로: 블록이 스스로 닫히거나 HTML 파서가 다른 상태로 빠지지 않게 */
const assetBlock = (k, v) => '\n' + ASSET_TAG + ' data-key="' + escapeHtml(k) + '">' + (v.indexOf('<') < 0 ? v : v.replace(/</g, '%3C')) + SCRIPT_CLOSE

// ---- 플러그인 블록: 문서와 함께 다니는 플러그인(plugins-core.js · plugins-runtime.js) ----------------------------
//   [플러그인 블록]  script type="application/offidia+plugin" data-id data-version data-sha256 [data-off]  {"manifest":…,"main":…,"styles":…}
//   플러그인 하나에 블록 하나. 자산 블록 뒤에 이어 둔다(예전 앱은 이 블록을 모르므로 자산 블록을 다 읽은 뒤에 와야 한다 — 예전 앱은 셸의 일부로 보고 그대로 둔다).
//   내용은 "<"를 \u003c로 적은 JSON이라 블록이 스스로 닫히지 않는다. data-sha256은 사람이 보라고 적고, 앱은 읽을 때 내용으로 다시 계산한다.
//   data-off: 이 문서에서 끈 플러그인. 문서 JSON(#offidia-doc)에는 들어가지 않는다: 문서를 고치는 길(AI 에이전트 · 외부 편집 · 가져오기)로는 코드가 들어오지 못한다.
// PLG.list: 지금 문서의 플러그인 [{ id, manifest, main, styles, text(정규 JSON), sha, off }]. 저장(docOut)은 언제나 이 목록을 쓴다
const PLG = { list: [] }
const PLUGIN_TAG = '<scr' + 'ipt type="' + PLUGIN_TYPE + '"'
const pluginBlock = (p) => '\n' + PLUGIN_TAG + ' data-id="' + escapeHtml(p.id) + '" data-version="' + escapeHtml(p.manifest.version) + '" data-sha256="' + p.sha + '"'
  + (p.off ? ' data-off' : '') + '>' + p.text + SCRIPT_CLOSE
const pluginBlocks = (list) => list.map(pluginBlock).join('')
/** 플러그인 블록들을 견줄 열쇠(켬/끔 + 내용). 읽은 것([{ off, text }])과 목록(PLG.list) 모두 받는다 */
const pluginKey = (arr) => (arr || []).map((p) => (p.off ? '0' : '1') + p.text.trim()).join('\n')
const pluginOffOf = (tag) => / data-off(?=[\s>=/])/.test(tag)
/**
 * HTML 글 → { body, assets, plugins, shell }. body: 문서 블록의 글(블록이 없으면 null, 비었으면 ''), assets: 자산 블록들(키 → 데이터 URL),
 * plugins: 플러그인 블록들 [{ off, text }], shell: 문서 블록을 비우고 자산 · 플러그인 블록을 뺀 HTML(저장할 때 여기에 문서를 다시 넣는다 — docOut).
 * 블록이 없으면 shell은 받은 글 그대로.
 */
function splitDocHtml(html) {
  const l = locateDocBlock(html)
  if (!l) return { body: null, assets: {}, plugins: [], shell: html }
  const after = l.end + SCRIPT_CLOSE.length, assets = {}, plugins = []
  let i = after
  for (;;) {
    let j = i
    while (j < html.length && html.charCodeAt(j) <= 32) j++
    const asset = html.startsWith(ASSET_TAG, j)
    if (!asset && !html.startsWith(PLUGIN_TAG, j)) break
    const gt = html.indexOf('>', j), end = gt < 0 ? -1 : html.indexOf(SCRIPT_CLOSE, gt + 1)
    if (end < 0) break
    const tag = html.slice(j, gt + 1), v = html.slice(gt + 1, end)
    if (asset) { const k = assetKeyOf(tag); if (k && v) assets[k] = assetTrim(v) }
    else if (v.trim()) plugins.push({ off: pluginOffOf(tag), text: v.trim() })
    i = end + SCRIPT_CLOSE.length
  }
  return { body: html.slice(l.start, l.end).replace(/\r\n/g, '\n').trim(), assets, plugins, shell: html.slice(0, l.start) + html.slice(l.end, after) + html.slice(i) }
}
// whole: 이보다 큰 파일은 글 하나로 읽지 않고 조각(chunk)으로 훑는다. 글 하나로 읽으면 파일 크기만큼의 글이 한꺼번에 생기고, 문자열 상한을 넘는 파일은 읽을 수조차 없다
const DOC_READ = { whole: 64e6, chunk: 16 << 20 }
/**
 * 파일 → splitDocHtml과 같은 { body, assets, shell }. file: File · Blob, 클라우드 · 서버 핸들의 파일 정보(text() · blob()), 또는 글.
 * o.assets === false면 자산 블록은 건너뛴다(어느 문서인지만 볼 때). 큰 파일에서 문서 블록을 못 찾으면 shell은 null.
 */
async function readDocFile(file, o = {}) {
  const r = await readDocRaw(file, o)
  // 암호로 잠근 문서(doc-crypt.js): 풀어서 평문을 돌려준다. o.ask === false면 모르는 키를 묻지 않고, o.adopt면 푼 키로 이 문서를 저장한다
  return encIs(r.body) ? encOpenRead(r, { ...o, name: o.name || (file && typeof file.name === 'string' ? file.name : '') }) : r
}
async function readDocRaw(file, o) {
  if (typeof file === 'string') return splitDocHtml(file)
  let blob = file
  if (!(file instanceof Blob)) {
    if (typeof file.blob === 'function' && !(file.size > 0 && file.size <= DOC_READ.whole)) blob = await file.blob()
    else return splitDocHtml(typeof file.text === 'function' ? await file.text() : new TextDecoder().decode(await file.arrayBuffer()))
  }
  return blob.size <= DOC_READ.whole ? splitDocHtml(await blob.text()) : scanDocBlob(blob, o.assets !== false)
}
/** 큰 파일을 조각으로 훑어 문서 블록 · 자산 블록 · 셸을 찾는다. 찾는 표시는 모두 ASCII라 바이트로 찾고, 찾은 구간만 글로 바꾼다 */
async function scanDocBlob(blob, want) {
  const N = blob.size, dec = new TextDecoder()
  const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0))
  const A = bytes(DOC_ATTR), GT = bytes('>'), CL = bytes(SCRIPT_CLOSE), TAG = bytes(ASSET_TAG), PTAG = bytes(PLUGIN_TAG)
  let cs = 0, cu = new Uint8Array(0) // 읽어 둔 조각: 파일의 [cs, cs + cu.length)
  const load = async (pos) => { cs = pos; cu = new Uint8Array(await blob.slice(pos, Math.min(N, pos + DOC_READ.chunk)).arrayBuffer()) }
  const has = (pos, n) => pos >= cs && pos + n <= cs + cu.length
  const text = (a, b) => (has(a, b - a) ? dec.decode(cu.subarray(a - cs, b - cs)) : blob.slice(a, b).text())
  /** pos부터 바이트열 P가 처음 나오는 파일 위치. 없으면 -1 */
  async function find(P, pos) {
    if (pos >= N) return -1
    if (!has(pos, P.length)) await load(pos)
    for (;;) {
      let i = pos - cs, next = cs + cu.length
      for (;;) {
        i = cu.indexOf(P[0], i)
        if (i < 0) break
        if (i + P.length > cu.length) { next = cs + i; break } // 조각 끝에 걸쳤다: 거기서부터 다시 읽는다
        let t = 1
        while (t < P.length && cu[i + t] === P[t]) t++
        if (t === P.length) return cs + i
        i++
      }
      if (cs + cu.length >= N) return -1
      pos = next
      await load(pos)
    }
  }
  async function startsAt(P, pos) {
    if (pos + P.length > N) return false
    if (!has(pos, P.length)) await load(pos)
    for (let t = 0; t < P.length; t++) if (cu[pos - cs + t] !== P[t]) return false
    return true
  }
  async function skipSpace(pos) {
    for (; pos < N; pos++) { if (!has(pos, 1)) await load(pos); if (cu[pos - cs] > 32) break }
    return pos
  }
  const none = { body: null, assets: {}, plugins: [], shell: null }
  const a = await find(A, 0), g = a < 0 ? -1 : await find(GT, a + A.length), end = g < 0 ? -1 : await find(CL, g + 1)
  if (end < 0) return none
  const start = g + 1, body = (await text(start, end)).replace(/\r\n/g, '\n').trim(), assets = {}, plugins = []
  let i = end + CL.length
  for (;;) {
    const j = await skipSpace(i)
    const asset = await startsAt(TAG, j)
    if (!asset && !(await startsAt(PTAG, j))) break
    const gt = await find(GT, j), e = gt < 0 ? -1 : await find(CL, gt + 1)
    if (e < 0) break
    if (asset) { if (want) { const k = assetKeyOf(await text(j, gt + 1)), v = e > gt + 1 ? await text(gt + 1, e) : ''; if (k && v) assets[k] = assetTrim(v) } }
    else { const tag = await text(j, gt + 1), v = e > gt + 1 ? (await text(gt + 1, e)).trim() : ''; if (v) plugins.push({ off: pluginOffOf(tag), text: v }) } // 플러그인은 작다: 늘 읽는다
    i = e + CL.length
  }
  return { body, assets, plugins, shell: (await text(0, start)) + SCRIPT_CLOSE + (await text(i, N)) }
}

// ---- 저장할 HTML 만들기 ----
/**
 * 셸에 문서를 넣을 준비. shell: 이 문서를 담을 HTML(문서 블록이 비었거나, 받은 새 앱처럼 다른 문서가 들어 있어도 된다 — 비우고 쓴다).
 * enc: 암호화(doc-crypt.js의 ENC — 기본은 지금 문서의 것). 있으면 docOutData가 암호화하고, <title>은 문서 제목 대신 ENC_TITLE, 자산은 늘 자산 블록에.
 * 돌려주는 값: { big(자산을 자산 블록에), shell(문서 블록을 비우고 제목을 바꾼 셸 — F.shell), pre · post(문서 블록의 앞 · 닫는 태그 뒤),
 *   body(문서 블록의 글), keys · assets(자산 블록에 담을 것), lastAssets(파일과 견줄 자산 블록들), plugins · pluginKey(플러그인 블록들의 글 · 견줄 열쇠),
 *   size(문서의 글자 수: 글 + 자산 + 플러그인) }
 * plugins: 담을 플러그인(기본은 지금 문서의 것 — 업데이트 · 사본 · 내보내기 · 클라우드도 플러그인을 함께 옮긴다).
 * 글로 합치기는 docOutText, 저장할 데이터(작으면 글, 크면 Blob)는 docOutData.
 */
function docOut(shell, doc, plugins = PLG.list, enc = encOn() ? { ...ENC } : null) { // ENC는 사본으로: 저장하는 동안 암호가 바뀌어도 문서 블록과 자산이 같은 키로 잠기게
  const sh = retitle(splitDocHtml(shell).shell, enc ? ENC_TITLE : doc.title), l = locateDocBlock(sh)
  if (!l) throw new Error(tt('#{id} 블록을 찾을 수 없습니다', { id: DOC_BLOCK_ID }))
  const d = syncStripped(doc), keys = docAssetKeys(d)
  let total = 0
  for (const k of keys) total += d.assets[k].length
  const big = enc ? keys.length > 0 : total > DOC_LIMIT.inline, body = docTextOf(d, big ? [] : keys), lastAssets = {}, pl = pluginBlocks(plugins)
  if (big) for (const k of keys) lastAssets[k] = d.assets[k]
  return { big, shell: sh, pre: sh.slice(0, l.start), post: sh.slice(l.end + SCRIPT_CLOSE.length), body, keys: big ? keys : [], assets: d.assets, lastAssets,
    plugins: pl, pluginKey: pluginKey(plugins), size: body.length + (big ? total : 0) + pl.length, enc, docId: d.docId }
}
/** docOut → HTML 글 하나. 아주 큰 문서는 글 하나가 될 수 없다(RangeError). 늘 평문이다(암호화는 비동기 — docOutData) */
function docOutText(o) {
  let s = o.pre + '\n' + o.body + '\n' + SCRIPT_CLOSE
  for (const k of o.keys) s += assetBlock(k, o.assets[k])
  return s + o.plugins + o.post
}
/** docOut → 저장할 데이터: 작은 문서는 글(지금까지와 같다), 큰 문서는 Blob. 파일 쓰기 · 내려받기 · 올리기가 둘 다 받는다 */
async function docOutData(o) { return o.enc ? encOutData(o) : o.big ? docOutBlob(o) : docOutText(o) }
// 자산 키 → { v: 자산, b: 그 자산 블록의 Blob }. 큰 문서는 저장할 때마다 파일 전체를 다시 쓰는데, 바뀌지 않은 자산은 지난번 Blob을 다시 써서
// 글을 바이트로 바꾸고 브라우저에 넘기는 일을 되풀이하지 않는다(파일에 쓰는 일은 브라우저가 Blob에서 바로 한다)
const ASSET_BLOBS = new Map()
async function docOutBlob(o) {
  const parts = [o.pre, '\n' + o.body + '\n' + SCRIPT_CLOSE], used = new Set()
  let fresh = 0
  try {
    for (const k of o.keys) {
      const v = o.assets[k]
      let c = ASSET_BLOBS.get(k)
      if (c && c.v === v) c.v = v // 같은 내용(다시 읽어 새로 생긴 글일 수 있다): 새 글을 붙잡아 옛 글이 풀리게
      else {
        c = { v, b: new Blob([assetBlock(k, v)]) }
        ASSET_BLOBS.set(k, c)
        // 새로 만든 것이 쌓이면 브라우저가 다 받아 갈 때까지 기다린다: 넘기려고 만든 바이트 사본이 한꺼번에 메모리에 쌓이지 않게
        if ((fresh += v.length) >= 64e6) { fresh = 0; await c.b.slice(0, 1).arrayBuffer() }
      }
      parts.push(c.b); used.add(k)
    }
  } catch (err) { ASSET_BLOBS.clear(); throw err }
  for (const k of [...ASSET_BLOBS.keys()]) if (!used.has(k)) ASSET_BLOBS.delete(k)
  parts.push(o.plugins + o.post)
  return new Blob(parts, { type: 'text/html' })
}
/** 저장할 데이터(글 · Blob)의 바이트 수 */
const outBytes = (data) => (typeof data === 'string' ? new TextEncoder().encode(data).length : data.size)

// 문서 하나에 담을 수 있는 크기(문서 JSON의 글과 그림 · 파일의 글자 수). 큰 문서는 자산을 따로 담아(위) 문자열 하나의 상한에 묶이지 않으므로 남는 한계는
// 메모리다: 문서 전체가 이 탭의 메모리에 올라와 있어야 하고, 넣고 바꾸고 저장하는 동안 잠깐씩 사본이 생긴다. 그래서 탭의 자바스크립트 메모리 상한
// (Chrome의 performance.memory.jsHeapSizeLimit, 64비트에서 약 4GB)의 절반, 알 수 없으면 1GB로 두고 2GB를 넘기지 않는다. 넘기 전에 나누기로 이끈다(doc-split.js).
// part: 나눠 만든 새 문서를 이만큼까지만 채운다(뒤에 더 쓸 자리). warn: 편집 중 이만큼이 되면 알린다. inline: 쓰는 자산이 이보다 크면 자산 블록에 담는다(위)
const DOC_LIMIT = { max: (() => { const m = (performance.memory && performance.memory.jsHeapSizeLimit) || 0; return m ? Math.min(2e9, Math.max(5e8, Math.floor(m / 2))) : 1e9 })(),
  part: 0.8, warn: 0.85, inline: 64e6 }
/** 문서 JSON 텍스트. 페이지 하나가 한 덩어리, 블록 하나가 한 줄 — 사람과 AI가 읽고 diff하기 쉽게. noAssets: 자산은 빼고(자산 블록에 담을 때 · 견줄 때) */
function docText(doc, noAssets) {
  const d = syncStripped(doc) // 동기화 블록의 내용은 원본 한 곳에만 쓴다
  return docTextOf(d, noAssets ? [] : docAssetKeys(d))
}
/** 문서 JSON 텍스트(동기화 블록을 걷어 낸 문서 d, 담을 자산 keys) */
function docTextOf(d, keys) {
  const { format: _f, version, pages, assets, ...rest } = d
  const head = { format: FORMAT, version: version || 1, ...rest }
  const L = ['{']
  for (const [k, v] of Object.entries(head)) if (v !== undefined && !X_KEYS.includes(k)) L.push(`  ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
  L.push('  "pages": [')
  pages.forEach((p, i) => {
    const { blocks, ...meta } = p
    L.push('    ' + JSON.stringify(meta).slice(0, -1) + ', "blocks": [')
    blocks.forEach((b, j) => L.push('      ' + JSON.stringify(b) + (j < blocks.length - 1 ? ',' : '')))
    L.push('    ]}' + (i < pages.length - 1 ? ',' : ''))
  })
  L.push('  ]' + (keys.length ? ',' : ''))
  if (keys.length) {
    L.push('  "assets": {')
    keys.forEach((k, i) => L.push(`    ${JSON.stringify(k)}: ${JSON.stringify(assets[k])}` + (i < keys.length - 1 ? ',' : '')))
    L.push('  }')
  }
  docTextExtras(L, d) // 휴지통 · 템플릿 · 버전 기록
  L.push('}')
  // "<" 이스케이프: 문서 블록 안에 닫는 script 태그가 절대 생길 수 없다.
  return L.join('\n').replace(/</g, '\\u003c')
}
function usedAssets(doc) {
  const used = new Set()
  const re = /"asset:([^"\\]+)"/g
  const s = JSON.stringify(doc.pages) + extraAssetText(doc) + (doc.emojis ? JSON.stringify(doc.emojis) : '') // 사용자 이모지의 그림도 쓰는 자산
    + (doc.icon ? JSON.stringify(doc.icon) : '') // 문서 아이콘으로 올린 그림
    + (doc.people ? JSON.stringify(doc.people) : '') // 구성원 얼굴
    + (doc.fonts ? JSON.stringify(doc.fonts) : '') // 문서에 담은 글꼴(fonts.js)
  let m
  while ((m = re.exec(s))) used.add(m[1])
  return used
}
/** 저장할 자산의 키(쓰는 것만, 문서에 든 차례) */
function docAssetKeys(doc) { const used = usedAssets(doc); return Object.keys(doc.assets || {}).filter((k) => used.has(k)) }
/** 저장할 자산의 글자 수 합 */
function docAssetTotal(doc) { let n = 0; for (const k of docAssetKeys(doc)) n += doc.assets[k].length; return n }
/** 저장하면 같은 문서인가: 문서 JSON의 글과 쓰는 자산. 큰 자산을 글 하나로 합치지 않고 하나씩 견준다(자산의 차례는 보지 않는다) */
function docSame(a, b) {
  const x = syncStripped(a), y = syncStripped(b)
  if (docTextOf(x, []) !== docTextOf(y, [])) return false
  const kx = docAssetKeys(x), ky = docAssetKeys(y)
  return kx.length === ky.length && kx.every((k) => y.assets[k] === x.assets[k])
}
/** 두 자산 묶음(키 → 데이터)이 같은가 */
function sameAssets(a, b) {
  a = a || {}; b = b || {}
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] === a[k])
}
