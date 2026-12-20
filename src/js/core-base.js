// ===================================================================
// A. 기반: 유틸, 파일 형식(splice), 정화(sanitize), 모델, 시작 문서
// ===================================================================
const FORMAT = 'offidia/notes'
const DOC_BLOCK_ID = 'offidia-doc'
// 이 코드는 script 요소 안에 실려 있으므로 닫는 태그를 문자열 그대로 쓰면 안 된다.
const SCRIPT_CLOSE = '</scr' + 'ipt>'
const APP_NAME = 'offidia'
// 앱 버전 '주.부.리비전'. 소스에는 틀만 두고 빌드(tools/assemble.mjs)가 x 를 리비전 수(git rev-list --count HEAD)로 바꿔 넣는다.
// 릴리즈 태그는 v<버전>이고, 업데이트(app-update.js)는 받은 파일의 이 줄로 버전을 확인한다. 주 · 부 번호만 손으로 고친다.
const APP_VERSION = '1.4.x'

// 큰 문서는 그림 · 파일을 문서 블록 바로 뒤의 자산 블록에 하나씩 담는다(core-fileformat.js의 머리 주석). 셸을 복제하기 전에 읽고 DOM에서 뗀다:
// 복제한 셸(PRISTINE)과 화면의 DOM이 자산을 한 벌씩 더 붙잡지 않게. 읽는 자리는 파일에서 읽을 때(splitDocHtml)와 같다: 문서 블록 바로 뒤에 이어진 것만.
const ASSET_TYPE = 'application/offidia' + '+asset' // 이 코드 안에 블록의 첫머리가 그대로 적히지 않게 나눠 쓴다
// 플러그인 블록(plugins-core.js): 이 문서에 설치한 플러그인 하나에 블록 하나. 자산 블록과 같이 문서 블록 뒤에 이어 두고, 저장할 때마다 앱이 다시 쓴다
const PLUGIN_TYPE = 'application/offidia' + '+plugin'
const assetTrim = (v) => (v.charCodeAt(0) <= 32 || v.charCodeAt(v.length - 1) <= 32 ? v.trim() : v) // 빈칸이 없으면 그대로(큰 글을 베끼지 않는다)
const BOOT_PLUGINS = [] // 부팅 때 읽은 플러그인 블록 [{ off, text }] — plugins-core.js가 읽어 들인다
const BOOT_ASSETS = (() => {
  const out = {}, block = document.getElementById(DOC_BLOCK_ID)
  for (let el = block && block.nextElementSibling; el && el.localName === 'script';) {
    const type = el.getAttribute('type')
    if (type !== ASSET_TYPE && type !== PLUGIN_TYPE) break
    const next = el.nextElementSibling, v = el.textContent, gap = el.previousSibling
    if (type === ASSET_TYPE) { const k = el.getAttribute('data-key'); if (k && v) out[k] = assetTrim(v) }
    else if (v.trim()) BOOT_PLUGINS.push({ off: el.hasAttribute('data-off'), text: v.trim() })
    if (gap && gap.nodeType === 3 && !gap.data.trim()) gap.remove() // 블록 앞의 줄바꿈도: 셸에 남으면 저장할 때마다 빈 줄이 는다
    el.remove()
    el = next
  }
  return out
})()
// 부팅 직후, 런타임이 DOM을 바꾸기 전에 셸을 복제해 둔다.
// 파일 핸들이 없을 때(다운로드 저장)만 쓰는 대체 경로다. 핸들이 있으면 디스크의 실제 바이트에 splice한다.
const PRISTINE = document.cloneNode(true)
const BOOT_BLOCK = (document.getElementById(DOC_BLOCK_ID)?.textContent || '').trim()
const FILE_NAME = (() => { try { return decodeURIComponent(location.pathname.split('/').pop() || '') } catch { return '' } })()

const $ = (sel, root = document) => root.querySelector(sel)
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v) => (typeof v === 'string' ? v : '')
const nowIso = () => new Date().toISOString()
const uid = (p = 'b') => p + '-' + Math.random().toString(36).slice(2, 10)
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16) }))
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** 작은 엘리먼트 빌더. style은 문자열, on* 은 이벤트, dataset은 객체. */
function h(tag, props, ...kids) {
  const el = document.createElement(tag)
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k === 'html') el.innerHTML = v
    else if (k === 'text') el.textContent = v
    else if (k === 'dataset') Object.assign(el.dataset, v)
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid))
  return el
}

function cyrb53(s, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677) }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

