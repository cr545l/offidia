// ---- 옵시디언 베이스(.base) → offidia 데이터베이스 ----------------------------------------------------------------------
// 베이스는 데이터가 아니라 볼트의 노트를 고르는 질의다(YAML: filters · formulas · properties · views). 고른 노트를 행으로 옮겨 데이터베이스를 만든다
// (2026-12-12 사용자 결정: 노트는 한 데이터베이스의 행으로만 들어간다).
//  - 같은 노트를 고르는 베이스들은 데이터베이스 하나로 합친다(행 = 고른 노트의 합). 가장 많이 고르는 베이스(주 베이스) 자리에 데이터베이스가 생기고
//    그 보기들이 데이터베이스의 보기가 된다. 다른 베이스는 제 자리에서 링크된 보기(그 베이스의 필터 + 보기 필터)가 된다.
//  - 행을 정하는 것은 베이스 필터 중 시각(now · today · file.mtime)과 this(넣은 노트)에 기대지 않는 조건이다. 기대는 조건은 보기 필터로 간다
//    (예: 마감일 < today() → "마감일이 오늘 이전", file.mtime → 최종 편집 일시, this → 넣은 노트의 이름 · 속성 값).
//  - 그런 조건뿐이거나 필터가 없어 볼트 전체를 고르는 베이스는 노트를 옮기지 않는다: 가져올 때 고른 노트가 다 데이터베이스에 있으면 그 위의
//    링크된 보기, 아니면 사본 행 데이터베이스(속성 값 · 고친 시각 · 원본 링크를 복사 — 2026-12-12 사용자 결정).
//  - 필터는 offidia 필터로 옮긴다. 데이터베이스의 모든 행에 참인 조건은 뺀다(대개 file.inFolder). 폴더 · 링크 조건은 숨긴 열(폴더 · 링크)로,
//    파일 시각은 최종 편집 · 생성 일시 열로(페이지 시각 = 파일의 고친 시각). 옮기지 못한 것은 건너뛴 항목에 적는다.
//  - 넣는 곳: .base 파일 → 그 자리의 페이지(데이터베이스 · 링크된 보기), ![[X.base]] · ![[X.base#보기]] → 데이터베이스 블록,
//    ```base 코드 블록 → 그 자리의 데이터베이스(또는 링크된 보기)
//  - 속성 유형: .obsidian/types.json이 있으면 그것, 없으면 값으로 짐작한다. 묶어 보는(groupBy) 글 속성은 선택으로.

// ---- YAML(흔히 쓰는 부분): 블록 맵 · 목록, 흐름 [..] · {..}, 따옴표 글, 숫자 · 참거짓 · null, | > 블록 글 ----
function obsYaml(text) {
  const L = str(text).replace(/\r/g, '').replace(/\t/g, '  ').split('\n')
  let i = 0
  const ind = (l) => l.length - l.trimStart().length
  const skip = () => { while (i < L.length && /^\s*(#.*)?$/.test(L[i])) i++ }
  const isItem = (l) => /^\s*-(\s|$)/.test(l)
  const KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#'"[\]{}(),][^#'"()]*?)[ \t]*:(?:[ \t]+(.*)|[ \t]*)$/
  const dq = (s) => { try { return JSON.parse('"' + s + '"') } catch { return s } }
  const scalar = (s) => {
    s = str(s).trim()
    let m
    if ((m = s.match(/^"((?:[^"\\]|\\.)*)"/))) return dq(m[1])
    if ((m = s.match(/^'((?:[^']|'')*)'/))) return m[1].replace(/''/g, "'")
    s = s.replace(/\s+#.*$/, '')
    if (/^(~|null|Null|NULL)?$/.test(s)) return null
    if (/^(true|True|TRUE)$/.test(s)) return true
    if (/^(false|False|FALSE)$/.test(s)) return false
    if (/^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s)
    return s
  }
  const flow = (s) => {
    let k = 0
    const ws = () => { while (k < s.length && /\s/.test(s[k])) k++ }
    const atom = (key) => {
      ws()
      const q = s[k]
      if (q === '"' || q === "'") {
        let j = k + 1, buf = ''
        while (j < s.length) {
          if (q === "'" && s[j] === "'" && s[j + 1] === "'") { buf += "'"; j += 2; continue }
          if (q === '"' && s[j] === '\\') { buf += s.slice(j, j + 2); j += 2; continue }
          if (s[j] === q) break
          buf += s[j++]
        }
        k = j + 1
        return q === '"' ? dq(buf) : buf
      }
      let j = k
      while (j < s.length && !(key ? /[,:}\]]/ : /[,}\]]/).test(s[j])) j++
      const raw = s.slice(k, j)
      k = j
      return scalar(raw)
    }
    const val = () => {
      ws()
      if (s[k] === '[') {
        k++
        const out = []
        for (;;) { ws(); if (k >= s.length || s[k] === ']') { k++; return out } out.push(val()); ws(); if (s[k] === ',') k++ }
      }
      if (s[k] === '{') {
        k++
        const out = {}
        for (;;) { ws(); if (k >= s.length || s[k] === '}') { k++; return out } const key = String(atom(true)); ws(); if (s[k] === ':') k++; out[key] = val(); ws(); if (s[k] === ',') k++ }
      }
      return atom(false)
    }
    return val()
  }
  const value = (s, n) => {
    const t = s.trim()
    if (/^[|>][+-]?\d*$/.test(t)) {
      const buf = []
      let base = -1
      while (i < L.length && (!L[i].trim() || ind(L[i]) > n)) { if (L[i].trim() && base < 0) base = ind(L[i]); buf.push(L[i]); i++ }
      const out = buf.map((l) => l.slice(Math.max(0, base)))
      while (out.length && !out[out.length - 1].trim()) out.pop()
      return t[0] === '|' ? out.join('\n') : out.join(' ').replace(/\s+/g, ' ').trim()
    }
    return t[0] === '[' || t[0] === '{' ? flow(t) : scalar(t)
  }
  const block = (min) => { skip(); if (i >= L.length || ind(L[i]) < min) return null; return isItem(L[i]) ? seq(ind(L[i])) : map(ind(L[i])) }
  const map = (n) => {
    const out = {}
    for (;;) {
      skip()
      if (i >= L.length || ind(L[i]) !== n || isItem(L[i])) break
      const m = L[i].slice(n).match(KEY)
      if (!m) break
      i++
      const key = String(scalar(m[1]))
      if (m[2] == null || !m[2].trim() || m[2].trim()[0] === '#') {
        skip()
        out[key] = i < L.length && ind(L[i]) === n && isItem(L[i]) ? seq(n) : block(n + 1)
      } else out[key] = value(m[2], n)
    }
    return out
  }
  const seq = (n) => {
    const out = []
    for (;;) {
      skip()
      if (i >= L.length || ind(L[i]) !== n || !isItem(L[i])) break
      const after = L[i].slice(n + 1), body = after.trimStart(), pad = n + 1 + (after.length - body.length)
      if (!body || body[0] === '#') { i++; out.push(block(n + 1)); continue }
      if (KEY.test(body) || isItem(body)) { L[i] = ' '.repeat(pad) + body; out.push(isItem(body) ? seq(pad) : map(pad)); continue }
      i++
      out.push(value(body, n))
    }
    return out
  }
  try { return block(0) } catch { return null }
}

// ---- 식(베이스의 필터 · 수식): 읽기 ----
function obsTokens(src) {
  const out = [], re = /\s*(?:(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([\p{L}_$][\p{L}\p{N}_$]*)|(==|!=|>=|<=|&&|\|\||[-+*/%<>!().,[\]]))/uy
  src = str(src)
  let k = 0
  while (k < src.length) {
    re.lastIndex = k
    const m = re.exec(src)
    if (!m) { if (!src.slice(k).trim()) break; throw new Error('expr') }
    k = re.lastIndex
    if (m[1] != null) out.push({ k: 'num', v: Number(m[1]) })
    else if (m[2] != null) { let v = m[2].slice(1, -1); if (m[2][0] === '"') { try { v = JSON.parse(m[2]) } catch { /* 그대로 */ } } else v = v.replace(/\\(.)/g, '$1'); out.push({ k: 'str', v }) }
    else if (m[3] != null) out.push({ k: 'id', v: m[3] })
    else out.push({ k: 'op', v: m[4] })
  }
  return out
}
/** 식 글 → 나무: lit · list · id · get(o, k) · call(f, args) · un(op, a) · bin(op, a, b) */
function obsParse(src) {
  const T = obsTokens(src)
  let k = 0
  const eat = (v) => (T[k] && T[k].k === 'op' && T[k].v === v ? (k++, true) : false)
  const need = (v) => { if (!eat(v)) throw new Error('expr') }
  const items = (end) => { const out = []; if (eat(end)) return out; do out.push(or()); while (eat(',')); need(end); return out }
  const primary = () => {
    const t = T[k++]
    if (!t) throw new Error('expr')
    if (t.k === 'num' || t.k === 'str') return { t: 'lit', v: t.v }
    if (t.k === 'id') return t.v === 'true' ? { t: 'lit', v: true } : t.v === 'false' ? { t: 'lit', v: false } : t.v === 'null' ? { t: 'lit', v: null } : { t: 'id', n: t.v }
    if (t.v === '(') { const e = or(); need(')'); return e }
    if (t.v === '[') return { t: 'list', items: items(']') }
    throw new Error('expr')
  }
  const post = () => {
    let e = primary()
    for (;;) {
      if (eat('.')) { const t = T[k++]; if (!t || t.k !== 'id') throw new Error('expr'); e = { t: 'get', o: e, k: t.v } }
      else if (eat('[')) { const key = or(); need(']'); e = { t: 'get', o: e, k: key.t === 'lit' ? key.v : key } }
      else if (eat('(')) e = { t: 'call', f: e, args: items(')') }
      else return e
    }
  }
  const unary = () => (eat('!') ? { t: 'un', op: '!', a: unary() } : eat('-') ? { t: 'un', op: '-', a: unary() } : post())
  const bin = (next, ops) => () => {
    let a = next()
    for (;;) { const t = T[k]; if (t && t.k === 'op' && ops.includes(t.v)) { k++; a = { t: 'bin', op: t.v, a, b: next() } } else return a }
  }
  const mul = bin(unary, ['*', '/', '%']), add = bin(mul, ['+', '-']), cmp = bin(add, ['==', '!=', '>', '<', '>=', '<=']), and = bin(cmp, ['&&']), or = bin(and, ['||'])
  const e = or()
  if (k < T.length) throw new Error('expr')
  return e
}
/** 베이스의 필터(글 하나 또는 and · or · not 묶음) → 식 나무(없으면 null). not은 "어느 것도 아님" */
function obsFilterAst(f) {
  if (f == null) return null
  if (typeof f === 'string') return f.trim() ? obsParse(f) : null
  if (typeof f === 'boolean') return { t: 'lit', v: f }
  if (isObj(f)) {
    const list = (x) => (Array.isArray(x) ? x : [x]).map(obsFilterAst).filter(Boolean)
    const join = (xs, op) => xs.reduce((a, b) => (a ? { t: 'bin', op, a, b } : b), null)
    if (f.and != null) return join(list(f.and), '&&')
    if (f.or != null) return join(list(f.or), '||') || { t: 'lit', v: false }
    if (f.not != null) { const x = join(list(f.not), '||'); return x ? { t: 'un', op: '!', a: x } : null }
  }
  throw new Error('filter')
}
const obsAnd = (list) => list.filter(Boolean).reduce((a, b) => (a ? { t: 'bin', op: '&&', a, b } : b), null)
/** 맨 위 "그리고"로 이어진 조건들 */
const obsConj = (e) => (!e ? [] : e.t === 'bin' && e.op === '&&' ? [...obsConj(e.a), ...obsConj(e.b)] : [e])
/** 식 안에 test가 참인 마디가 있는가 */
function obsUses(e, test) {
  if (!isObj(e) || !e.t) return false
  if (test(e)) return true
  return [e.a, e.b, e.o, e.f, isObj(e.k) ? e.k : null].some((x) => obsUses(x, test)) || (e.args || []).some((x) => obsUses(x, test)) || (e.items || []).some((x) => obsUses(x, test))
}
const obsThis = (e) => e.t === 'id' && e.n === 'this'
const obsFileTime = (e) => e.t === 'get' && (e.k === 'mtime' || e.k === 'ctime')
/** 시각이나 this(넣은 노트)에 따라 결과가 바뀌는 식인가 */
const obsDynamic = (e) => obsUses(e, (x) => obsThis(x) || obsFileTime(x) || (x.t === 'call' && x.f.t === 'id' && (x.f.n === 'now' || x.f.n === 'today')))
/** 폴더 · 경로를 묻는 식인가(file.inFolder · file.folder · file.path) */
const obsFolderish = (e) => obsUses(e, (x) => x.t === 'get' && x.o.t === 'id' && x.o.n === 'file' && (x.k === 'inFolder' || x.k === 'folder' || x.k === 'path'))

// ---- 식: 값 구하기(노트 하나에 대해) ----
// cx: { me: 노트 정보, self: this의 정보(없으면 null), base: { formulas }, depth }. 노트 정보: { name, basename, path, folder, ext, props, tags(소문자), links(소문자 이름) }
// 날짜는 { $d: ms }. 할 수 없는 것(파일 시각 · 모르는 함수)은 obsNo()로 던진다 — 부른 쪽이 "해석할 수 없음"으로 받는다
function obsNo() { const e = new Error('unsupported'); e.obs = true; throw e }
const obsIsDate = (v) => isObj(v) && typeof v.$d === 'number'
function obsDateOf(v) {
  if (obsIsDate(v)) return v.$d
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null
  const t = new Date(v.length === 10 ? v + 'T00:00:00' : v.replace(' ', 'T')).getTime()
  return Number.isNaN(t) ? null : t
}
/** "[[노트|별칭]]" → 노트 이름(링크가 아니면 그대로) */
function obsLinkText(v) {
  const m = typeof v === 'string' && v.match(/^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/)
  return m ? m[1].trim().split('/').pop().replace(/\.md$/i, '') : v
}
/** 링크 · 경로 · 이름 → 노트 이름(폴더 · .md · #제목 · 별칭을 뗀다) */
const obsLinkName = (s) => str(obsLinkText(str(s))).split('#')[0].split('/').pop().replace(/\.md$/i, '').trim()
/** "1 week" · "7d" · "1M" → { n, unit: y M w d h m s } */
function obsDur(s) {
  const m = str(s).trim().match(/^([-+]?\d+(?:\.\d+)?)\s*(y|years?|M|months?|w|weeks?|d|days?|h|hours?|m|minutes?|s|seconds?)$/)
  if (!m) return null
  const u = m[2]
  return { n: Number(m[1]), unit: u === 'M' || /^month/.test(u) ? 'M' : u === 'm' || /^minute/.test(u) ? 'm' : u[0] }
}
function obsShift(ms, d, sign) {
  const x = new Date(ms), n = d.n * sign
  if (d.unit === 'y') x.setFullYear(x.getFullYear() + n)
  else if (d.unit === 'M') x.setMonth(x.getMonth() + n)
  else x.setTime(x.getTime() + n * { w: 6048e5, d: 864e5, h: 36e5, m: 6e4, s: 1e3 }[d.unit])
  return x.getTime()
}
const obsTruthy = (v) => (Array.isArray(v) ? v.length > 0 : !!v)
const obsProp = (me, k) => (me && Object.hasOwn(me.props, k) ? me.props[k] : null)
function obsEq(a, b) {
  const nm = (x) => (isObj(x) && (x.$this || x.$file) ? (x.$this || x.$file).basename : obsLinkText(x)) // this · 파일 = 그 노트의 이름(링크와 견준다)
  a = nm(a); b = nm(b)
  if (obsIsDate(a) || obsIsDate(b)) { const x = obsDateOf(a), y = obsDateOf(b); return x != null && x === y }
  if (typeof a === 'number' && typeof b === 'string' && b.trim() && !Number.isNaN(Number(b))) return a === Number(b)
  if (typeof b === 'number' && typeof a === 'string' && a.trim() && !Number.isNaN(Number(a))) return b === Number(a)
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => obsEq(x, b[i]))
  return a === b
}
function obsBin(op, a, b) {
  if (op === '==') return obsEq(a, b)
  if (op === '!=') return !obsEq(a, b)
  if (op === '+' || op === '-') {
    if (!obsIsDate(a) && typeof a === 'string' && OBS_DATE_RE.test(a.trim()) && typeof b === 'string' && obsDur(b)) a = { $d: obsDateOf(a.trim()) } // 날짜 속성(글로 읽힌다) ± 기간
    if (obsIsDate(a)) {
      const d = typeof b === 'string' ? obsDur(b) : null
      if (d) return { $d: obsShift(a.$d, d, op === '+' ? 1 : -1) }
      if (op === '-' && obsIsDate(b)) return a.$d - b.$d
      obsNo()
    }
    if (typeof a === 'number' && typeof b === 'number') return op === '+' ? a + b : a - b
    if (op === '+' && (typeof a === 'string' || typeof b === 'string')) return str(a) + str(b)
    obsNo()
  }
  if (op === '*' || op === '/' || op === '%') { if (typeof a === 'number' && typeof b === 'number') return op === '*' ? a * b : op === '/' ? a / b : a % b; obsNo() }
  let x = a, y = b
  if (obsIsDate(a) || obsIsDate(b)) { x = obsDateOf(a); y = obsDateOf(b) }
  else if (typeof a === 'number' && typeof b === 'string') y = b.trim() ? Number(b) : null
  else if (typeof b === 'number' && typeof a === 'string') x = a.trim() ? Number(a) : null
  if (x == null || y == null || Number.isNaN(x) || Number.isNaN(y)) return false
  return op === '>' ? x > y : op === '<' ? x < y : op === '>=' ? x >= y : x <= y
}
function obsGet(o, k, cx) {
  if (o == null) return null
  if (o.$file) {
    const f = o.$file
    if (['name', 'basename', 'path', 'folder', 'ext', 'tags', 'links'].includes(k)) return f[k]
    if (k === 'properties') return f.props
    if ((k === 'mtime' || k === 'ctime') && f.mtime) return { $d: f.mtime } // 만든 시각은 브라우저가 알 수 없어 고친 시각으로
    obsNo()
  }
  if (o.$note) return obsProp(o.$note, k)
  if (o.$this) return k === 'file' ? { $file: o.$this } : obsProp(o.$this, k)
  if (o.$formula) {
    const src = cx.base && cx.base.formulas && cx.base.formulas[k]
    if (typeof src !== 'string' || (cx.depth || 0) > 8) obsNo()
    return obsEval(obsParse(src), { ...cx, depth: (cx.depth || 0) + 1 })
  }
  if (obsIsDate(o)) { const d = new Date(o.$d); if (k === 'year') return d.getFullYear(); if (k === 'month') return d.getMonth() + 1; if (k === 'day') return d.getDate(); obsNo() }
  if ((typeof o === 'string' || Array.isArray(o)) && k === 'length') return o.length
  if (Array.isArray(o) && typeof k === 'number') return o[k] == null ? null : o[k]
  if (isObj(o)) return Object.hasOwn(o, k) ? o[k] : null
  obsNo()
}
function obsCall(e, cx) {
  const args = () => e.args.map((a) => obsEval(a, cx))
  if (e.f.t === 'id') {
    const a = args()
    switch (e.f.n) {
      case 'now': return { $d: Date.now() }
      case 'today': { const d = new Date(); d.setHours(0, 0, 0, 0); return { $d: d.getTime() } }
      case 'date': { const t = obsDateOf(a[0]); return t == null ? null : { $d: t } }
      case 'if': return obsTruthy(a[0]) ? a[1] : a.length > 2 ? a[2] : null
      case 'list': return Array.isArray(a[0]) ? a[0] : [a[0]]
      case 'number': { const n = obsIsDate(a[0]) ? a[0].$d : typeof a[0] === 'boolean' ? +a[0] : Number(a[0]); return Number.isFinite(n) ? n : null }
      case 'min': return Math.min(...a)
      case 'max': return Math.max(...a)
      case 'link': return obsLinkText(str(a[0]))
    }
    obsNo()
  }
  if (e.f.t !== 'get' || typeof e.f.k !== 'string') obsNo()
  const o = obsEval(e.f.o, cx), m = e.f.k, a = args()
  if (o && o.$file) {
    const f = o.$file
    if (m === 'inFolder') { const d = str(a[0]).replace(/^\/+|\/+$/g, ''); return !d || f.folder === d || f.folder.startsWith(d + '/') }
    if (m === 'hasTag') return a.some((t) => { t = str(t).replace(/^#/, '').toLowerCase(); return f.tags.some((x) => x === t || x.startsWith(t + '/')) })
    if (m === 'hasLink') { const t = a[0] && a[0].$file ? a[0].$file.basename : str(obsLinkText(str(a[0]))).split('/').pop().replace(/\.md$/i, ''); return f.links.includes(t.toLowerCase()) }
    if (m === 'hasProperty') return Object.hasOwn(f.props, str(a[0]))
    if (m === 'asLink') return f.basename
    obsNo()
  }
  if (m === 'toString') return o == null ? '' : String(obsIsDate(o) ? new Date(o.$d).toISOString() : o)
  if (o == null) { if (m === 'isEmpty') return true; if (/^(contains|startsWith|endsWith)/.test(m)) return false; obsNo() }
  if (m === 'isEmpty') return typeof o === 'string' || Array.isArray(o) ? !o.length : false
  if (Array.isArray(o)) {
    const has = (x) => o.some((y) => obsEq(y, x))
    if (m === 'contains') return has(a[0])
    if (m === 'containsAll') return a.every(has)
    if (m === 'containsAny') return a.some(has)
    if (m === 'join') return o.map((x) => str(obsLinkText(x))).join(a.length ? str(a[0]) : ', ')
    obsNo()
  }
  if (typeof o === 'string') {
    const x = str(a[0])
    switch (m) {
      case 'contains': return o.includes(x)
      case 'containsAll': return a.every((y) => o.includes(str(y)))
      case 'containsAny': return a.some((y) => o.includes(str(y)))
      case 'startsWith': return o.startsWith(x)
      case 'endsWith': return o.endsWith(x)
      case 'lower': return o.toLowerCase()
      case 'upper': return o.toUpperCase()
      case 'trim': return o.trim()
    }
    obsNo()
  }
  if (obsIsDate(o) && m === 'date') { const d = new Date(o.$d); d.setHours(0, 0, 0, 0); return { $d: d.getTime() } }
  obsNo()
}
function obsEval(e, cx) {
  switch (e.t) {
    case 'lit': return e.v
    case 'list': return e.items.map((x) => obsEval(x, cx))
    case 'id':
      if (e.n === 'file') return { $file: cx.me }
      if (e.n === 'note') return { $note: cx.me }
      if (e.n === 'formula') return { $formula: true }
      if (e.n === 'this') { if (!cx.self) obsNo(); return { $this: cx.self } }
      return obsProp(cx.me, e.n)
    case 'get': return obsGet(obsEval(e.o, cx), isObj(e.k) ? obsEval(e.k, cx) : e.k, cx)
    case 'call': return obsCall(e, cx)
    case 'un': { const a = obsEval(e.a, cx); if (e.op === '!') return !obsTruthy(a); if (typeof a === 'number') return -a; obsNo() }
    // eslint-disable-next-line no-fallthrough
    case 'bin':
      if (e.op === '&&') return obsTruthy(obsEval(e.a, cx)) && obsTruthy(obsEval(e.b, cx))
      if (e.op === '||') return obsTruthy(obsEval(e.a, cx)) || obsTruthy(obsEval(e.b, cx))
      return obsBin(e.op, obsEval(e.a, cx), obsEval(e.b, cx))
  }
  obsNo()
}

// ---- 식 → offidia 필터 ----
const OBS_NEG = { is: 'is_not', is_not: 'is', contains: 'not_contains', not_contains: 'contains', has: 'has_not', has_not: 'has', empty: 'not_empty', not_empty: 'empty',
  checked: 'unchecked', unchecked: 'checked', eq: 'ne', ne: 'eq', gt: 'le', le: 'gt', lt: 'ge', ge: 'lt', before: 'on_after', on_after: 'before', after: 'on_before', on_before: 'after' }
const OBS_REL = { '-1d': 'yesterday', '1d': 'tomorrow', '-1w': 'one_week_ago', '1w': 'one_week_from_now', '-7d': 'one_week_ago', '7d': 'one_week_from_now',
  '-1M': 'one_month_ago', '1M': 'one_month_from_now', '-1y': 'one_year_ago', '1y': 'one_year_from_now', '-12M': 'one_year_ago', '12M': 'one_year_from_now' }
/** 식이 상수인가: 값(글 · 수 · 참거짓 · null · 목록) 또는 날짜 { rel | date }. 아니면 undefined. lost: 오늘 기준 상대 날짜를 날짜 하나로 굳혔을 때 */
function obsConst(e, T) {
  if (!e) return undefined
  if (e.t === 'lit') return e.v
  const self = T && T.self
  if (self) { // this(넣은 노트 · 베이스 파일): 그 노트의 이름 · 속성 값
    const isThis = (x) => x && x.t === 'id' && x.n === 'this'
    if (isThis(e)) return self.basename
    if (e.t === 'get' && isThis(e.o) && typeof e.k === 'string') {
      if (e.k === 'file') return self.basename
      const v = obsProp(self, e.k)
      return v == null || typeof v !== 'object' || (Array.isArray(v) && v.every((x) => x == null || typeof x !== 'object')) ? v : undefined
    }
    if (e.t === 'get' && e.o.t === 'get' && isObj(e.o.o) && isThis(e.o.o) && e.o.k === 'file' && typeof e.k === 'string') return e.k === 'name' ? self.basename : ['basename', 'path', 'folder', 'ext'].includes(e.k) ? self[e.k] : undefined
    if (e.t === 'call' && e.f.t === 'get' && e.f.k === 'asLink' && !e.args.length) return obsConst(e.f.o, T)
  }
  if (e.t === 'list') { const xs = e.items.map((x) => obsConst(x, T)); return xs.every((x) => x !== undefined && !isObj(x)) ? xs : undefined }
  if (e.t === 'un' && e.op === '-' && e.a.t === 'lit' && typeof e.a.v === 'number') return -e.a.v
  if (e.t === 'call' && e.f.t === 'id') {
    if ((e.f.n === 'today' || e.f.n === 'now') && !e.args.length) return { rel: 'today' }
    if (e.f.n === 'date' && e.args.length === 1 && e.args[0].t === 'lit') { const d = normDatePart(str(e.args[0].v).replace(' ', 'T')); return d ? { date: d } : undefined }
    if (e.f.n === 'link' && e.args[0] && e.args[0].t === 'lit') return obsLinkText(str(e.args[0].v))
  }
  if (e.t === 'bin' && (e.op === '+' || e.op === '-')) {
    const base = obsConst(e.a, T), d = e.b.t === 'lit' ? obsDur(e.b.v) : null
    if (!isObj(base) || !d) return undefined
    if (base.rel === 'today') {
      const key = (e.op === '-' ? '-' : '') + d.n + d.unit
      if (OBS_REL[key]) return { rel: OBS_REL[key] }
      if (T) T.frozen = true
      const t = new Date(); t.setHours(0, 0, 0, 0)
      return { date: ymd(new Date(obsShift(t.getTime(), d, e.op === '-' ? -1 : 1))) }
    }
    if (base.date) return { date: ymd(new Date(obsShift(obsDateOf(base.date), d, e.op === '-' ? -1 : 1))) }
  }
  return undefined
}
/** 식 → offidia 필터 노드. T: { prop(이름) → 속성, opt(속성, 이름) → 옵션 id, typeOf(id) → 유형, frozen } . 옮길 수 없으면 null */
function obsToFilter(e, T) {
  if (!e) return null
  if (e.t === 'bin' && (e.op === '&&' || e.op === '||')) {
    const a = obsToFilter(e.a, T), b = obsToFilter(e.b, T)
    if (e.op === '&&') { if (!a || !b) T.lost = true; if (!a || !b) return a || b }
    else if (!a || !b) return null
    const g = e.op === '&&' ? 'and' : 'or', items = []
    for (const x of [a, b]) if (x.group === g) items.push(...x.items); else items.push(x)
    return { group: g, items }
  }
  if (e.t === 'un' && e.op === '!') { const x = obsToFilter(e.a, T); return x ? obsNegate(x, T) : null }
  if (e.t === 'lit' && e.v === true) return null
  const ref = (x) => {
    if (!x) return null
    if (x.t === 'id' && !['file', 'note', 'this', 'formula'].includes(x.n)) return T.prop(x.n)
    if (x.t === 'get' && x.o.t === 'id' && typeof x.k === 'string') {
      if (x.o.n === 'note') return T.prop(x.k)
      if (x.o.n === 'file') return T.prop('file.' + x.k)
    }
    return null
  }
  if (e.t === 'bin' && ['==', '!=', '>', '<', '>=', '<='].includes(e.op)) {
    let p = ref(e.a), v = obsConst(e.b, T), op = e.op
    if (!p) { p = ref(e.b); v = obsConst(e.a, T); op = { '>': '<', '<': '>', '>=': '<=', '<=': '>=' }[op] || op }
    return p && v !== undefined ? obsCond(p, op, v, T) : null
  }
  if (e.t === 'call' && e.f.t === 'get' && typeof e.f.k === 'string') {
    const m = e.f.k, vals = e.args.map((x) => obsConst(x, T))
    if (e.f.o.t === 'id' && e.f.o.n === 'file') {
      if (m === 'inFolder') { // 폴더 속성(데이터베이스의 행이 여러 폴더에서 왔을 때 만든다): 그 폴더이거나 그 아래
        const p = T.prop('file.folder'), d = typeof vals[0] === 'string' ? vals[0].replace(/^\/+|\/+$/g, '') : null
        return p && d ? { group: 'or', items: [{ prop: p.id, op: 'is', value: d }, { prop: p.id, op: 'starts', value: d + '/' }] } : null
      }
      if (m === 'hasTag') { const p = T.prop('file.tags'); if (!p || !vals.length || vals.some((x) => typeof x !== 'string')) return null; return obsAny(vals.map((x) => obsCond(p, 'contains', x.replace(/^#/, ''), T)), 'or') }
      if (m === 'hasProperty') { const p = typeof vals[0] === 'string' && T.prop(vals[0]); return p ? { prop: p.id, op: 'not_empty', value: '' } : null }
      if (m === 'hasLink') { const p = T.prop('file.links'); return p && typeof vals[0] === 'string' && vals[0].trim() ? obsCond(p, 'contains', obsLinkName(vals[0]), T) : null } // 숨긴 링크 속성
      return null
    }
    const p = ref(e.f.o)
    if (!p) return null
    if (m === 'isEmpty') return { prop: p.id, op: 'empty', value: '' }
    if ((m === 'contains' || m === 'containsAny' || m === 'containsAll') && vals.length && vals.every((x) => typeof x === 'string' || typeof x === 'number'))
      return obsAny(vals.map((x) => obsCond(p, 'contains', String(x), T)), m === 'containsAll' ? 'and' : 'or')
    if (m === 'startsWith' && typeof vals[0] === 'string' && (p.type === 'text' || p.type === 'title')) return { prop: p.id, op: 'starts', value: vals[0] }
    return null
  }
  const p = ref(e) // 체크박스 하나: done · !done
  return p && p.type === 'checkbox' ? { prop: p.id, op: 'checked', value: '' } : null
}
const obsAny = (xs, g) => (xs.some((x) => !x) ? null : xs.length === 1 ? xs[0] : { group: g, items: xs })
function obsNegate(x, T) {
  if (x.group) { const items = x.items.map((y) => obsNegate(y, T)); return items.every(Boolean) ? { group: x.group === 'and' ? 'or' : 'and', items } : null }
  if (x.op === 'is' && /^(date|created_time|last_edited_time)$/.test(T.typeOf(x.prop))) return { group: 'or', items: [{ ...x, op: 'before' }, { ...x, op: 'after' }] }
  return OBS_NEG[x.op] ? { ...x, op: OBS_NEG[x.op] } : null
}
/** 속성 p · 비교 op(== != > < >= <= contains) · 값 v → 조건 하나 */
function obsCond(p, op, v, T) {
  const one = (o, value = '') => ({ prop: p.id, op: o, value })
  if (v === null || (v === '' && (op === '==' || op === '!='))) return op === '==' ? one('empty') : op === '!=' ? one('not_empty') : null
  switch (p.type) {
    case 'checkbox': return typeof v === 'boolean' && (op === '==' || op === '!=') ? one(v === (op === '==') ? 'checked' : 'unchecked') : null
    case 'number': {
      const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
      const o = { '==': 'eq', '!=': 'ne', '>': 'gt', '<': 'lt', '>=': 'ge', '<=': 'le' }[op]
      return o && Number.isFinite(n) ? one(o, n) : null
    }
    case 'date': case 'created_time': case 'last_edited_time': {
      const d = isObj(v) ? v.rel || v.date : typeof v === 'string' ? normDatePart(v) : ''
      const o = { '==': 'is', '>': 'after', '<': 'before', '>=': 'on_after', '<=': 'on_before' }[op]
      if (op === '!=' && d) return { group: 'or', items: [one('before', d), one('after', d)] }
      return o && d ? one(o, d) : null
    }
    case 'select': case 'status': {
      if (op !== '==' && op !== '!=' || typeof v !== 'string' && typeof v !== 'number') return null
      return one(op === '==' ? 'is' : 'is_not', T.opt(p, obsCellText(v)))
    }
    case 'multi_select': {
      if (op === 'contains' && (typeof v === 'string' || typeof v === 'number')) return one('has', T.opt(p, obsCellText(v)))
      return null
    }
    default: {
      if (typeof v !== 'string' && typeof v !== 'number') return null
      const o = { '==': 'is', '!=': 'is_not', contains: 'contains' }[op]
      return o ? one(o, p.type === 'title' ? obsCellText(v).replace(/\.md$/i, '') : obsCellText(v)) : null
    }
  }
}

// ---- 속성 값 ----
/** 속성 값 → 글(링크는 별칭 또는 노트 이름, 목록은 쉼표로) */
function obsCellText(v) {
  if (v == null) return ''
  if (Array.isArray(v)) return v.map(obsCellText).filter(Boolean).join(', ')
  if (isObj(v)) return JSON.stringify(v)
  return String(v).replace(/\[\[([^\]|]+?)(?:\|([^\]]+))?\]\]/g, (m0, t, alias) => alias || t.split('/').pop().replace(/\.md$/i, '').replace(/#.*$/, '')).trim()
}
const OBS_DATE_RE = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/
/** 속성 유형: types.json(옵시디언이 정한 것) → 없으면 값으로 짐작. grouped: 보기에서 묶어 보는 속성(글이면 선택으로) */
function obsPropType(type, vals, grouped) {
  if (type === 'number') return 'number'
  if (type === 'checkbox') return 'checkbox'
  if (type === 'date' || type === 'datetime') return 'date'
  if (type === 'multitext' || type === 'tags' || type === 'aliases') return 'multi_select'
  const xs = vals.filter((v) => v != null && v !== '')
  if (!type && xs.length) {
    if (xs.every((v) => typeof v === 'number')) return 'number'
    if (xs.every((v) => typeof v === 'boolean')) return 'checkbox'
    if (xs.every((v) => typeof v === 'string' && OBS_DATE_RE.test(v.trim()))) return 'date'
    if (xs.some(Array.isArray)) return 'multi_select'
  }
  const ss = xs.map(obsCellText)
  const few = ss.length >= 3 && new Set(ss).size <= Math.min(10, ss.length / 2) && ss.every((s) => s.length <= 40 && !s.includes('\n'))
  return grouped || few ? 'select' : 'text'
}
function obsCellVal(p, v, T) {
  if (v == null || v === '') return undefined
  switch (p.type) {
    case 'number': { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) && String(v).trim() !== '' ? n : undefined }
    case 'checkbox': return v === true || v === 'true' ? true : undefined
    case 'date': { const m = str(Array.isArray(v) ? v[0] : v).trim().replace(' ', 'T').match(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/); return m ? m[0] : undefined }
    case 'select': { const s = obsCellText(v); return s ? T.opt(p, s) : undefined }
    case 'multi_select': { const ids = [...new Set((Array.isArray(v) ? v : [v]).map((x) => obsCellText(x).replace(/^#/, '')).filter(Boolean).map((x) => T.opt(p, x)))]; return ids.length ? ids : undefined }
    default: return obsCellText(v) || undefined
  }
}

// ---- 노트 정보(읽을 때 모은다): 프런트매터 속성 · 태그 · 링크 ----
function obsNoteInfo(yaml, body) {
  const y = yaml ? obsYaml(yaml) : null, props = isObj(y) ? y : {}
  const tags = new Map() // 소문자 → 처음 본 모양
  const add = (t) => { t = str(t).replace(/^#/, '').trim(); if (t && !tags.has(t.toLowerCase())) tags.set(t.toLowerCase(), t) }
  const fm = props.tags != null ? props.tags : props.tag
  for (const t of Array.isArray(fm) ? fm : typeof fm === 'string' ? fm.split(/[,\s]+/) : []) add(t)
  const text = str(body).replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g, ' ')
  for (const m of text.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) add(m[1])
  const links = new Map() // 소문자 → 처음 본 모양(본문과 프런트매터 값의 [[링크]])
  const link = (x) => { x = obsLinkName(x); if (x && !links.has(x.toLowerCase())) links.set(x.toLowerCase(), x) }
  for (const m of text.matchAll(/\[\[([^\]|#^\n]+)/g)) link(m[1])
  for (const m of text.matchAll(/\]\(([^)\s]+?\.md)\)/gi)) { try { link(decodeURIComponent(m[1])) } catch { /* 건너뜀 */ } }
  for (const v of Object.values(props)) for (const x of Array.isArray(v) ? v : [v]) if (typeof x === 'string') for (const m of x.matchAll(/\[\[([^\]|#^\n]+)/g)) link(m[1])
  return { props, tags: [...tags.values()], links: [...links.values()] }
}

// ---- 계획: 읽은 나무에서 베이스를 풀어 데이터베이스 · 행 · 보기를 정한다(문서는 아직 그대로) ----
// 베이스가 보이는 자리(occurrence): .base 파일, 노트의 ![[X.base#보기]], 노트의 ```base 블록. 자리마다 show를 정한다:
//   { own: D } — 이 자리가 데이터베이스 D 자체(.base 파일 → 데이터베이스 페이지, 노트 안 → 인라인 데이터베이스)
//   { link: [D…] } — D들 위의 링크된 보기(이 베이스의 필터 · 보기)
// 데이터베이스는 두 가지다. 노트를 소유하는 베이스(행을 정하는 조건이 있는 것)는 고른 노트를 행으로 옮긴다(같은 노트를 고르는 베이스끼리 하나로).
// 소유하지 않는 베이스(this · 시각뿐이거나 볼트 전체)는 고른 노트가 모두 데이터베이스에 있으면 그 위의 링크된 보기, 아니면 사본 행 데이터베이스
// (2026-12-12 사용자 결정: 노트는 제자리, 가져올 때 고른 노트를 행으로 복사 — 속성 값 · 고친 시각 · 원본 링크). this를 쓰면 자리마다 따로 만든다.
/** nodes: 읽은 나무, root: 볼트 맨 위 경로(묶음 안), types: types.json의 유형. 돌려주는 계획은 o.obsPlan(넣을 때 obsBasesApply) */
function obsBasesPlan(nodes, o, R, root, types) {
  const rel = (p) => (root && p.startsWith(root + '/') ? p.slice(root.length + 1) : p)
  const up = (nd) => (nd.upKey != null ? nd.upKey : dirOf(nd.key))
  const notes = [...nodes.values()].filter((nd) => nd.kind === 'md' && nd.obs)
  const infoOf = (nd) => {
    if (nd.src) return infoOf(nd.src) // 사본 행: 원본 노트
    if (nd.info) return nd.info
    const path = rel(nd.path), name = path.split('/').pop(), ext = extOf(name), ob = nd.obs
    nd.info = { name, basename: ext ? name.slice(0, -ext.length - 1) : name, path, folder: dirOf(path), ext, mtime: nd.mtime || 0,
      props: ob ? ob.props : {}, tags: ob ? ob.tags.map((t) => t.toLowerCase()) : [], tagNames: ob ? ob.tags : [],
      links: ob ? ob.links.map((t) => t.toLowerCase()) : [], linkNames: ob ? ob.links : [] }
    return nd.info
  }
  // 1) 베이스와 그 자리들
  const bases = [], occs = []
  const make = (spec, title, extra) => {
    const B = { title, spec, ...extra, err: '' }
    try {
      if (!isObj(spec)) throw new Error(tt('YAML을 읽지 못했습니다'))
      B.global = obsFilterAst(spec.filters)
      B.views = (Array.isArray(spec.views) ? spec.views : []).filter(isObj).map((v) => ({ raw: v, name: str(v.name).trim(), filter: obsFilterAst(v.filters) }))
      if (!B.views.length) B.views.push({ raw: { type: 'table' }, name: '', filter: null })
      B.formulas = isObj(spec.formulas) ? spec.formulas : {}
      B.display = isObj(spec.properties) ? spec.properties : {}
    } catch (e) { B.err = e && e.message === 'expr' ? tt('필터 식을 읽지 못했습니다') : (e && e.message) || String(e) }
    bases.push(B)
    return B
  }
  for (const nd of nodes.values()) {
    if (nd.kind !== 'base') continue
    nd.base = make(nd.spec, nd.title, { node: nd, self: infoOf(nd) })
    occs.push({ B: nd.base, self: nd.base.self, node: nd, first: '' })
  }
  const baseNodes = [...nodes.values()].filter((nd) => nd.kind === 'base')
  const findBase = (nd, path) => {
    const exact = nodes.get(importPath(nd.dir, path)) || nodes.get(importPath(root, path))
    if (exact && exact.kind === 'base') return exact.base
    const name = path.split('/').pop().toLowerCase()
    const hit = baseNodes.filter((x) => x.path.split('/').pop().toLowerCase() === name)
    return hit.length ? hit[0].base : null
  }
  for (const nd of notes) {
    for (const b of nd.blocks) {
      if (b.type === 'code' && /^base$/i.test(str(b.lang))) {
        const y = obsYaml(b.text), spec = y == null && !b.text.replace(/#.*$/gm, '').trim() ? {} : y
        const v0 = isObj(spec) && Array.isArray(spec.views) && isObj(spec.views[0]) ? str(spec.views[0].name).trim() : ''
        const B = make(spec, v0 || nd.title, { host: nd, self: infoOf(nd) })
        b._obsOcc = { B, self: infoOf(nd), host: nd, inline: true, first: '' }
        occs.push(b._obsOcc)
      } else if (b._obsEmbed) {
        const B = findBase(nd, b._obsEmbed.path)
        b._obsOcc = B ? { B, self: infoOf(nd), host: nd, first: b._obsEmbed.view } : { missing: b._obsEmbed.path }
        if (B) occs.push(b._obsOcc)
      }
    }
  }
  const ctxOf = (B, nd, self = B.self) => ({ me: infoOf(nd), self, base: B, depth: 0 })
  const dbs = []
  let seq = 0
  const dbNode = (occ, title) => { // 자리에 데이터베이스 노드: .base 파일은 그 노드, 노트 안이면 그 노트의 하위
    if (occ.node) { occ.node.kind = 'obsdb'; occ.node.title = title; return occ.node }
    const key = occ.host.key + '/\u0000base' + ++seq
    const node = { key, kind: 'obsdb', title, upKey: occ.host.key, dir: occ.host.dir, blocks: [], order: [], read: true }
    nodes.set(key, node)
    return node
  }
  // 2) 노트를 소유하는 베이스: 행을 정하는 조건(시각 · this에 기대지 않는 것)과 고른 노트
  for (const B of bases) {
    if (B.err) continue
    let member = null
    if (B.global) { const s = obsConj(B.global).filter((c) => !obsDynamic(c)); member = s.length ? obsAnd(s) : null }
    else if (B.views.every((v) => v.filter)) {
      const parts = B.views.map((v) => obsConj(v.filter).filter((c) => !obsDynamic(c)))
      if (parts.every((p) => p.length)) member = parts.map(obsAnd).reduce((a, b) => ({ t: 'bin', op: '||', a, b }))
    }
    B.M = []
    if (member) {
      try { B.M = notes.filter((nd) => obsTruthy(obsEval(member, ctxOf(B, nd)))) } catch (e) { if (!e.obs) throw e; member = null; B.M = [] }
    }
    B.anchor = !!member && B.M.length > 0 && !(B.M.length === notes.length && notes.length > 3)
  }
  // 3) 같은 노트를 고르는 베이스 → 데이터베이스 하나(행 = 합). 주 베이스 = 가장 많이 고르는 것(같으면 .base 파일, 경로 순)
  const anchors = bases.filter((B) => B.anchor)
  const parent = new Map(anchors.map((B) => [B, B]))
  const find = (B) => { while (parent.get(B) !== B) B = parent.get(B); return B }
  const owner = new Map()
  for (const B of anchors) for (const nd of B.M) { if (owner.has(nd)) parent.set(find(B), find(owner.get(nd))); else owner.set(nd, B) }
  const groups = new Map()
  for (const B of anchors) { const r = find(B); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(B) }
  for (const list of groups.values()) {
    list.sort((a, b) => b.M.length - a.M.length || (a.node ? 0 : 1) - (b.node ? 0 : 1) || cmpText(a.title, b.title))
    const main = list[0], home = occs.find((x) => x.B === main && (main.node ? x.node === main.node : x.inline))
    const D = { main, bases: list, viewers: [], self: main.self, first: '', rows: [], node: dbNode(home, main.title) }
    home.show = { own: D }
    for (const B of list) B.D = D
    // 데이터베이스 자리의 조상인 노트는 행이 되지 못한다(제 안에 든 데이터베이스의 행이 되면 고리가 생긴다)
    const anc = new Set()
    for (let k = up(D.node); k; k = nodes.get(k) ? up(nodes.get(k)) : '') { if (anc.has(k)) break; anc.add(k) }
    const seen = new Set()
    for (const B of list) for (const nd of B.M) {
      if (seen.has(nd)) continue
      seen.add(nd)
      if (anc.has(nd.key)) { R.skipped.push(tt('{note} — 베이스 “{base}”의 데이터베이스를 품은 노트라 행으로 옮기지 않았습니다', { note: nd.title, base: main.title })); continue }
      D.rows.push(nd)
    }
    for (const nd of D.rows) { nd.upKey = D.node.key; nd.obsRow = D }
    dbs.push(D)
  }
  for (const x of occs) if (!x.show && x.B.D) x.show = { link: [x.B.D] }
  // 행을 옮겨 비게 된 폴더는 뺀다
  for (let changed = true; changed;) {
    changed = false
    const used = new Set([...nodes.values()].map(up))
    for (const [k, nd] of nodes) if (nd.kind === 'folder' && !used.has(k)) { nodes.delete(k); changed = true }
  }
  // 4) 노트를 소유하지 않는 베이스: 가져올 때 고르는 노트 → 모두 데이터베이스의 행이면 링크된 보기, 아니면 사본 행 데이터베이스
  const selOf = (B) => obsAnd([B.global, B.views.every((v) => v.filter) ? B.views.map((v) => v.filter).reduce((a, b) => ({ t: 'bin', op: '||', a, b })) : null])
  const pick = (B, self) => { // 값을 구할 수 없는 조건(모르는 함수 · 수식)은 빼고 고른다(더 많이 고른다)
    const keep = []
    for (const c of obsConj(selOf(B))) {
      try { for (const nd of notes) obsEval(c, ctxOf(B, nd, self)); keep.push(c) } catch (e) { if (!e.obs) throw e; B.loose = true }
    }
    const e = obsAnd(keep)
    return e ? notes.filter((nd) => obsTruthy(obsEval(e, ctxOf(B, nd, self)))) : notes.slice()
  }
  const snapshot = (B, M, occ) => {
    const node = dbNode(occ, B.title)
    const S = { main: B, bases: [B], viewers: [], self: occ.self, first: occ.first || '', snap: true, node, rows: [] }
    M.forEach((nd, i) => {
      const c = { key: node.key + '/\u0000copy' + i, kind: 'obscopy', title: nd.title, icon: nd.icon || '', upKey: node.key, dir: nd.dir, blocks: [], order: [], read: true, src: nd, mtime: nd.mtime }
      nodes.set(c.key, c)
      S.rows.push(c)
    })
    dbs.push(S)
    return S
  }
  const linkTo = (M) => { const Ds = [...new Set(M.map((nd) => nd.obsRow))]; return M.length && Ds.every(Boolean) ? Ds : null }
  for (const B of bases) {
    if (B.err || B.anchor) continue
    const mine = occs.filter((x) => x.B === B)
    if (!mine.length) continue
    const byThis = obsUses(B.global, obsThis) || B.views.some((v) => obsUses(v.filter, obsThis))
    if (!byThis) { // 어디에 넣어도 결과가 같다: 데이터베이스 하나, 다른 자리는 그 위의 링크된 보기
      const M = pick(B, B.self), Ds = linkTo(M)
      if (Ds) { for (const x of mine) x.show = { link: Ds }; for (const D of Ds) D.viewers.push(B); continue }
      const home = mine.find((x) => x.node) || mine.find((x) => x.inline) || mine[0], S = snapshot(B, M, home)
      for (const x of mine) x.show = x === home ? { own: S } : { link: [S] }
    } else for (const x of mine) { // 넣은 노트마다 결과가 다르다
      const M = pick(B, x.self), Ds = linkTo(M)
      if (Ds) { x.show = { link: Ds }; for (const D of Ds) D.viewers.push(B) } else x.show = { own: snapshot(B, M, x) }
    }
    if (B.loose) R.skipped.push(tt('베이스 “{base}” — 가져올 수 없는 조건은 빼고 노트를 골랐습니다', { base: B.title }))
  }
  // 5) 데이터베이스마다 속성 · 행 값
  for (const D of dbs) obsPlanProps(D, types, infoOf)
  for (const nd of baseNodes) if (nd.kind === 'base') nd.kind = 'obsbase' // 데이터베이스가 아닌 .base 파일 → 링크된 보기를 담은 페이지
  o.obsPlan = { bases, occs, dbs, ctxOf, notes, infoOf }
}
/** 데이터베이스 D의 속성(행들의 프런트매터 + 보기가 보여 주는 파일 열 + 필터에 쓰는 숨긴 열)과 행 값 */
function obsPlanProps(D, types, infoOf) {
  const viewers = [...new Set([...D.bases, ...D.viewers])]
  const keys = new Map() // 프런트매터 이름 → 값들
  for (const nd of D.rows) for (const [k, v] of Object.entries(infoOf(nd).props)) {
    if (/^(aliases|alias|cssclasses|cssclass|tags|tag|position)$/.test(k) || (isObj(v) && !Array.isArray(v))) continue
    if (!keys.has(k)) keys.set(k, [])
    keys.get(k).push(v)
  }
  const norm = (x) => str(x).replace(/^note\./, '')
  const grouped = new Set(), shown = []
  for (const B of viewers) for (const v of B.views) {
    const g = isObj(v.raw.groupBy) ? norm(v.raw.groupBy.property) : ''
    if (g) grouped.add(g)
    for (const x of Array.isArray(v.raw.order) ? v.raw.order : []) shown.push(norm(x))
  }
  const disp = (k) => { for (const B of viewers) { const d = B.display[k] || B.display['note.' + k]; if (isObj(d) && str(d.displayName).trim()) return str(d.displayName).trim() } return '' }
  const props = [{ id: 'title', name: disp('file.name') || disp('file.basename') || tt('이름'), type: 'title' }], byKey = new Map([['file.name', props[0]], ['file.basename', props[0]]])
  const names = new Set([props[0].name])
  D.aux = [] // 필터를 옮기려고 만든 열: 보기에서 숨긴다
  const addProp = (key, name, type, aux = false) => {
    let nm = name, n = 2
    while (names.has(nm)) nm = name + ' ' + n++
    names.add(nm)
    const p = { id: uid('c'), name: nm, type, ...(OPTION_TYPES.has(type) ? { options: [] } : {}) }
    props.push(p)
    byKey.set(key, p)
    if (aux && !shown.includes(key)) D.aux.push(p.id)
    return p
  }
  // 보기가 보여 주는 순서대로(값이 없는 열도 만든다), 그다음 나머지
  const order = [...new Set([...shown.filter((k) => keys.has(k) || !/^(file|formula|this)\./.test(k)), ...keys.keys()])]
  for (const k of order) addProp(k, disp(k) || k, obsPropType(types[k], keys.get(k) || [], grouped.has(k)))
  const asks = (test) => viewers.some((B) => obsUses(B.global, test) || B.views.some((v) => obsUses(v.filter, test)))
  const fileGet = (...ks) => (x) => x.t === 'get' && x.o.t === 'id' && x.o.n === 'file' && ks.includes(x.k)
  if (D.rows.some((nd) => infoOf(nd).tags.length) || shown.includes('file.tags') || asks(fileGet('hasTag', 'tags'))) addProp('file.tags', disp('file.tags') || disp('tags') || 'tags', 'multi_select')
  const folderAsk = asks(fileGet('inFolder', 'folder', 'path')) && new Set(D.rows.map((nd) => infoOf(nd).folder)).size > 1
  if (shown.includes('file.folder') || folderAsk) D.folder = addProp('file.folder', disp('file.folder') || tt('폴더'), 'text', true)
  if (shown.includes('file.path')) addProp('file.path', disp('file.path') || tt('경로'), 'text')
  if (shown.includes('file.links') || asks(fileGet('hasLink', 'links'))) addProp('file.links', disp('file.links') || tt('링크'), 'multi_select', true)
  if (shown.includes('file.mtime') || asks(fileGet('mtime'))) addProp('file.mtime', disp('file.mtime') || tt('수정 일시'), 'last_edited_time', true)
  if (shown.includes('file.ctime') || asks(fileGet('ctime'))) addProp('file.ctime', disp('file.ctime') || tt('만든 일시'), 'created_time', true)
  const T = {
    prop: (k) => byKey.get(k === 'tags' || k === 'file.tags' ? 'file.tags' : norm(k)) || null,
    opt: (p, name) => {
      name = str(name).trim()
      let x = p.options.find((q) => q.name === name) || p.options.find((q) => q.name.toLowerCase() === name.toLowerCase())
      if (!x) { x = { id: uid('o'), name, color: COLOR_NAMES[p.options.length % COLOR_NAMES.length] }; p.options.push(x) }
      return x.id
    },
    typeOf: (id) => (props.find((p) => p.id === id) || {}).type,
  }
  D.props = props; D.T = T
  D.values = new Map()
  for (const nd of D.rows) {
    const info = infoOf(nd), vals = {}
    for (const [k, p] of byKey) {
      if (p.type === 'title' || READONLY_TYPES.has(p.type)) continue // 시각 열은 페이지의 만든 · 고친 시각
      const v = k === 'file.tags' ? info.tagNames : k === 'file.links' ? info.linkNames : k === 'file.folder' ? info.folder : k === 'file.path' ? info.path : info.props[k]
      const c = obsCellVal(p, v, T)
      if (c !== undefined) vals[p.id] = c
    }
    D.values.set(nd, vals)
  }
}
const OBS_VIEW = { table: 'table', cards: 'gallery', list: 'list', kanban: 'board', board: 'board' }
/** 시각(now · today · 파일 시각)에 기대는 식: 가져온 뒤에도 결과가 바뀌어 보기 필터로 남긴다 */
const obsTimely = (e) => obsUses(e, (x) => obsFileTime(x) || (x.t === 'call' && x.f.t === 'id' && (x.f.n === 'now' || x.f.n === 'today')))
/** 베이스 B의 보기 하나 → offidia 보기(데이터베이스 D 위). self: this(넣은 자리의 노트). 옮기지 못한 것은 lost에 */
function obsViewOf(B, bv, D, ctxOf, lost, self) {
  const raw = bv.raw, T = D.T, P = (x) => T.prop(str(x))
  let type = OBS_VIEW[str(raw.type)] || 'table'
  if (!OBS_VIEW[str(raw.type)] && raw.type) lost.push(tt('{type} 보기는 표로', { type: str(raw.type) }))
  const v = makeView(type, D.props)
  v.name = bv.name || VIEW_TYPES[type].label
  const order = (Array.isArray(raw.order) ? raw.order : []).map((x) => ({ key: str(x), p: P(x) }))
  const miss = order.filter((x) => !x.p).map((x) => x.key)
  if (miss.length) lost.push(tt('열 {cols}', { cols: miss.join(', ') }))
  if (order.some((x) => x.p)) {
    const ids = ['title', ...order.filter((x) => x.p).map((x) => x.p.id)]
    v.order = [...new Set(ids)]
    v.hidden = D.props.filter((p) => p.type !== 'title' && !ids.includes(p.id)).map((p) => p.id)
  } else if (D.aux.length) v.hidden = D.aux.slice() // 필터를 위해 만든 열은 숨겨 둔다
  for (const s of Array.isArray(raw.sort) ? raw.sort : []) {
    const p = isObj(s) && P(s.property)
    if (p) v.sorts.push({ prop: p.id, desc: /^desc/i.test(str(s.direction)) }); else lost.push(tt('정렬'))
  }
  if (isObj(raw.groupBy)) {
    const p = P(raw.groupBy.property)
    if (p) { v.group = p.id; v.groupCfg = { sort: /^desc/i.test(str(raw.groupBy.direction)) ? 'desc' : 'asc' } } else lost.push(tt('그룹'))
  } else if (type !== 'board') delete v.group
  if (type === 'board' && !(v.group && OPTION_TYPES.has(T.typeOf(v.group)))) {
    const g = D.props.find((p) => p.type === 'select' || p.type === 'status')
    if (g) v.group = g.id; else { v.type = type = 'table'; delete v.group; lost.push(tt('보드는 묶을 선택 속성이 없어 표로')) }
  }
  if (isObj(raw.columnSize)) for (const [k, w] of Object.entries(raw.columnSize)) { const p = P(k); if (p && Number.isFinite(Number(w))) v.widths[p.id] = Math.round(Number(w)) }
  if (raw.image && !/^(note\.)?(banner|cover)$/i.test(str(raw.image))) lost.push(tt('카드 그림'))
  // 필터: 베이스 필터 + 보기 필터. 이 데이터베이스의 모든 행에 참인 조건(시각에 기대지 않는 것)은 뺀다
  const all = obsConj(obsAnd([B.global, bv.filter])).filter((c) => {
    if (obsTimely(c)) return true
    try { return !D.rows.every((nd) => obsTruthy(obsEval(c, ctxOf(B, nd, self)))) } catch { return true }
  })
  if (all.length) {
    const TT = { ...T, self, lost: false, frozen: false }
    const f = obsToFilter(obsAnd(all), TT)
    if (!f) lost.push(tt('필터'))
    else {
      if (TT.lost) lost.push(tt('필터 일부'))
      if (TT.frozen) lost.push(tt('오늘 기준 날짜는 가져온 날로 고정'))
      if (f.group) { v.filters = f.items; if (f.group === 'or') v.filterOp = 'or' } else v.filters = [f]
    }
  }
  return v
}
/** 베이스 B의 보기들(데이터베이스 D 위). first: 맨 앞에 둘 보기 이름(임베드의 #보기), self: this */
function obsViewsOf(B, D, ctxOf, R, first = '', self = B.self) {
  const list = first ? [...B.views.filter((v) => v.name === first), ...B.views.filter((v) => v.name !== first)] : B.views
  return list.map((bv) => {
    const lost = [], v = obsViewOf(B, bv, D, ctxOf, lost, self)
    if (lost.length && !B.reported) R.skipped.push(tt('베이스 “{base}” › 보기 “{view}” — 옮기지 못한 것: {what}', { base: B.title, view: v.name, what: [...new Set(lost)].join(' · ') }))
    return v
  })
}
/** 넣기: 계획대로 데이터베이스 속성 · 행 값 · 보기를 채우고, 베이스 자리(페이지 · 임베드 · ```base 블록)를 데이터베이스 블록으로 바꾼다.
 *  importApply가 페이지를 만들고 부모를 정한 뒤, 본문을 고치기 전에 부른다 */
function obsBasesApply(plan, R) {
  const { occs, dbs, ctxOf, notes } = plan
  const propsOf = (id) => { const D = dbs.find((x) => x.node.page.id === id); return D ? D.node.page.db.props : [] }
  const mention = (nd) => `<a href="#p/${nd.page.id}" data-page="${nd.page.id}">${escapeHtml(nd.page.title || tt('제목 없음'))}</a>`
  for (const D of dbs) {
    for (const nd of D.rows) { nd.page.props = D.values.get(nd) || {}; nd.isRow = true }
    if (D.snap) for (const c of D.rows) c.blocks = [newBlock('p', { html: escapeHtml(tt('원본:')) + ' ' + mention(c.src) })] // 사본 행: 원래 노트로
    const views = obsViewsOf(D.main, D, ctxOf, R, D.first, D.self)
    D.main.reported = true
    D.node.page.blocks = []
    D.node.page.db = normalizeDb({ props: D.props, views })
    R.dbs++
    R.rows += D.rows.length
  }
  const fail = (msg) => [newBlock('p', { html: escapeHtml(msg) })]
  /** 베이스 자리 하나 → 블록들 */
  const blocksFor = (occ) => {
    if (occ.missing) return fail(tt('옵시디언 베이스 “{base}”를 찾지 못했습니다', { base: occ.missing }))
    const B = occ.B
    if (B.err) return fail(tt('옵시디언 베이스 “{base}”를 옮기지 못했습니다: {error}', { base: B.title, error: B.err }))
    if (occ.show.own) return [{ id: uid('b'), type: 'database', db: occ.show.own.node.page.id }] // 노트 안의 인라인 데이터베이스
    const Ds = occ.show.link, views = []
    for (const D of Ds) for (const v of obsViewsOf(B, D, ctxOf, R, occ.first, occ.self)) { if (Ds.length > 1) v.name += ' · ' + (D.node.page.title || tt('데이터베이스')); v.db = D.node.page.id; views.push(v) }
    B.reported = true
    return [{ id: uid('b'), type: 'database', db: views[0].db, views: normLinkedViews({ db: views[0].db, views }, propsOf) }]
  }
  for (const x of occs) {
    if (!x.node || x.node.kind !== 'obsbase') continue
    if (x.B.err) R.skipped.push(tt('{path} — 옵시디언 베이스를 옮기지 못했습니다: {error}', { path: x.node.path, error: x.B.err }))
    x.node.blocks = blocksFor(x)
  }
  for (const nd of notes) {
    if (!nd.blocks.some((b) => b._obsOcc)) continue
    nd.blocks = nd.blocks.flatMap((b) => (b._obsOcc ? blocksFor(b._obsOcc).map((x) => (b.indent ? { ...x, indent: b.indent } : x)) : [b]))
  }
}
