// ---- 데이터베이스 자동화 ---------------------------------------------------------------
// "언제 → 그러면": 행이 추가되거나 속성 값이 바뀌면, 같은 행의 속성 값을 정해 둔 대로 바꾼다.
// 모델(DB의 db 필드, 선택): automations: [{ id, name, off?, trigger, actions }]
//  - trigger: { type: 'add' } | { type: 'edit', prop, to? }   to: 선택·상태는 옵션 id, 체크박스는 true/false (없으면 아무 값)
//  - actions: [{ prop, value } | { prop, now: true } | { prop, clear: true }]
//      value: 선택·상태 = 옵션 id, 다중 선택 = [옵션 id…], 체크박스 = true/false, 숫자 = 수, 날짜 = 'YYYY-MM-DD', 글자류 = 문자열
//      now: 날짜에 실행한 날(오늘) · clear: 값 비우기
// 실행은 그 변경과 같은 commit 안에서 한다(실행 취소 한 번에 함께 되돌아간다). 자동화가 바꾼 값은 다른 자동화를 부르지 않는다.
// "추가" 는 사람이 행을 만들 때(새로 만들기·양식 제출·버튼 블록)만: CSV·가져오기·복제처럼 값을 실어 오는 경우에는 부르지 않는다.
/** 자동화가 값을 정할 수 있는 속성 유형 (함수 선언: 문서 정규화가 이 파일보다 먼저 돌아도 쓸 수 있게) */
function autoTypeOk(t) { return ['select', 'status', 'multi_select', 'checkbox', 'date', 'text', 'number', 'url', 'email', 'phone'].includes(t) }
const AUTO = { busy: false }
const autoList = (dbp) => (dbp && dbp.db && Array.isArray(dbp.db.automations) ? dbp.db.automations : [])
/** normalizeDb에서: 모르는 속성·옵션을 가리키는 조건과 동작은 버리고, 동작이 하나도 없으면 자동화를 지운다. */
function normAutomations(db) {
  if (!Array.isArray(db.automations)) { delete db.automations; return db }
  const props = new Map(db.props.map((p) => [p.id, p]))
  const seen = new Set()
  const out = []
  for (const a of db.automations) {
    if (!isObj(a)) continue
    let id = str(a.id) || 'au'
    while (seen.has(id)) id += '~'
    seen.add(id)
    const t = isObj(a.trigger) ? a.trigger : {}
    let trigger
    if (t.type === 'edit') {
      const p = props.get(t.prop)
      if (!p || READONLY_TYPES.has(p.type)) continue
      trigger = { type: 'edit', prop: p.id }
      const to = autoCond(p, t.to)
      if (to !== undefined) trigger.to = to
    } else trigger = { type: 'add' }
    const actions = (Array.isArray(a.actions) ? a.actions : []).map((x) => autoNormAction(props, x)).filter(Boolean)
    if (!actions.length) continue
    const n = { id, name: str(a.name).slice(0, 120), trigger, actions }
    if (a.off) n.off = true
    out.push(n)
  }
  if (out.length) db.automations = out; else delete db.automations
  return db
}
/** 조건 값: 선택·상태는 있는 옵션 id, 체크박스는 불리언. 나머지(또는 잘못된 값)는 undefined = 아무 값 */
function autoCond(p, to) {
  if ((p.type === 'select' || p.type === 'status') && typeof to === 'string' && (p.options || []).some((o) => o.id === to)) return to
  if (p.type === 'checkbox' && typeof to === 'boolean') return to
  return undefined
}
function autoNormAction(props, x) {
  if (!isObj(x)) return null
  const p = props.get(x.prop)
  if (!p || !autoTypeOk(p.type)) return null
  if (x.clear) return { prop: p.id, clear: true }
  if (x.now) return p.type === 'date' ? { prop: p.id, now: true } : null
  const v = x.value, opts = new Set((p.options || []).map((o) => o.id))
  if (p.type === 'select' || p.type === 'status') return opts.has(v) ? { prop: p.id, value: v } : null
  if (p.type === 'multi_select') { const l = (Array.isArray(v) ? v : []).filter((k) => opts.has(k)); return l.length ? { prop: p.id, value: [...new Set(l)] } : null }
  if (p.type === 'checkbox') return { prop: p.id, value: !!v }
  if (p.type === 'number') return Number.isFinite(Number(v)) && v !== '' && v !== null ? { prop: p.id, value: Number(v) } : null
  if (p.type === 'date') return /^\d{4}-\d{2}-\d{2}/.test(str(v)) ? { prop: p.id, value: str(v) } : null
  return typeof v === 'string' && v ? { prop: p.id, value: v.slice(0, 2000) } : null
}
/** 행이 막 추가되었다(commit 안에서 부른다) */
function autoOnAdd(dbId, row) { autoRun(dbPageOf(dbId), row, (t) => t.type === 'add') }
/** setPropVal 뒤: 값이 정말 바뀌었을 때만. 아직 문서에 들어가지 않은 행(양식이 채우는 중인 새 행)은 건너뛴다. */
function autoOnEdit(row, p, before) {
  if (AUTO.busy || !row || !row.parent) return
  const dbp = dbPageOf(row.parent)
  if (!autoList(dbp).length || pageById(row.id) !== row) return
  const now = propVal(row, p)
  if (JSON.stringify(now === undefined ? null : now) === before) return
  autoRun(dbp, row, (t) => t.type === 'edit' && t.prop === p.id && (t.to === undefined || (p.type === 'checkbox' ? !!now === t.to : now === t.to)))
}
function autoRun(dbp, row, match) {
  const list = autoList(dbp)
  if (AUTO.busy || !list.length) return
  AUTO.busy = true
  try {
    for (const a of list) {
      if (a.off || !match(a.trigger)) continue
      for (const x of a.actions) {
        const p = propById(dbp, x.prop)
        if (!p || !autoTypeOk(p.type)) continue
        setPropVal(row, p, x.clear ? null : x.now ? ymd(new Date()) : Array.isArray(x.value) ? x.value.slice() : x.value)
      }
    }
  } finally { AUTO.busy = false }
}

// ---- 화면: DB 막대의 ⚡ 단추, 목록 팝오버, 편집 팝오버 -------------------------------------------
function autoBarButton(dbp, edit) {
  if (!edit || dbLocked(dbp.id)) return null
  const n = autoList(dbp).filter((a) => !a.off).length
  return h('button', { class: 'db-auto' + (n ? ' on' : ''), title: tt('자동화'), onclick: (e) => openAutomations(dbp.id, e.currentTarget) }, svgIcon('zap'), n ? ' ' + n : null)
}
const autoPropName = (dbp, id) => { const p = propById(dbp, id); return p ? p.name : tt('(없는 속성)') }
function autoValueText(dbp, x) {
  const p = propById(dbp, x.prop)
  if (!p) return ''
  if (x.clear) return tt('비우기')
  if (x.now) return tt('오늘')
  const opt = (id) => ((p.options || []).find((o) => o.id === id) || {}).name || '?'
  if (p.type === 'select' || p.type === 'status') return opt(x.value)
  if (p.type === 'multi_select') return x.value.map(opt).join(', ')
  if (p.type === 'checkbox') return x.value ? tt('체크', null, 'state') : tt('체크 해제', null, 'state')
  return String(x.value)
}
function autoSummary(dbp, a) {
  const t = a.trigger
  let when = tt('페이지가 추가되면')
  if (t.type === 'edit') {
    const p = propById(dbp, t.prop), prop = autoPropName(dbp, t.prop)
    if (t.to === undefined) when = tt('“{prop}” 바뀌면', { prop })
    else {
      const value = p && p.type === 'checkbox' ? (t.to ? tt('체크', null, 'state') : tt('체크 해제', null, 'state')) : String((((p && p.options) || []).find((o) => o.id === t.to) || {}).name)
      when = tt('“{prop}” → {value} 바뀌면', { prop, value })
    }
  }
  return when + ' · ' + a.actions.map((x) => `${autoPropName(dbp, x.prop)} = ${autoValueText(dbp, x)}`).join(', ')
}
/** 자동화 목록 */
function openAutomations(dbId, anchor) {
  if (dbLockGuard(dbId)) return
  openPop(anchor, () => {
    const dbp = dbPageOf(dbId)
    if (!dbp) return null
    const list = autoList(dbp)
    const box = h('div', { class: 'auto-pop' }, h('div', { class: 'sec' }, ico(tt('⚡ 자동화'))))
    if (!list.length) box.append(h('div', { class: 'auto-empty' }, tt('행이 추가되거나 속성이 바뀌면 다른 속성 값을 자동으로 바꿉니다.')))
    for (const a of list) {
      const ck = h('input', { type: 'checkbox', title: a.off ? tt('꺼짐') : tt('켜짐') })
      ck.checked = !a.off
      ck.addEventListener('change', () => popCommit(() => { const x = autoById(dbId, a.id); if (!x) return; if (ck.checked) delete x.off; else x.off = true }))
      box.append(h('div', { class: 'auto-item' + (a.off ? ' off' : '') }, ck,
        h('div', { class: 'auto-txt', onclick: () => openAutoEdit(dbId, a.id, anchor) }, h('b', null, a.name || tt('이름 없는 자동화')), h('small', null, autoSummary(dbp, a))),
        popBtn('✎', () => openAutoEdit(dbId, a.id, anchor), 'icon'),
        popBtn('🗑', () => popCommit(() => { const d = dbPageOf(dbId); d.db.automations = autoList(d).filter((x) => x.id !== a.id); if (!d.db.automations.length) delete d.db.automations }), 'icon danger')))
    }
    box.append(h('div', { class: 'acts' }, popBtn(tt('+ 새 자동화'), () => {
      const d = dbPageOf(dbId), first = d.db.props.find((p) => autoTypeOk(p.type))
      if (!first) { toast(tt('자동화로 바꿀 수 있는 속성(선택·상태·체크박스·날짜·글자·숫자 등)이 없습니다. 먼저 속성을 추가하세요.')); return }
      const a = { id: uid('au'), name: '', trigger: { type: 'add' }, actions: [autoDefaultAction(first)] }
      commit(() => { const x = dbPageOf(dbId); if (!Array.isArray(x.db.automations)) x.db.automations = []; x.db.automations.push(a) })
      openAutoEdit(dbId, a.id, anchor)
    })))
    return box
  }, { cls: 'wide', sheet: true })
}
const autoById = (dbId, id) => autoList(dbPageOf(dbId)).find((a) => a.id === id) || null
function autoDefaultAction(p) {
  if (p.type === 'select' || p.type === 'status') return p.options && p.options.length ? { prop: p.id, value: p.options[0].id } : { prop: p.id, clear: true }
  if (p.type === 'multi_select') return p.options && p.options.length ? { prop: p.id, value: [p.options[0].id] } : { prop: p.id, clear: true }
  if (p.type === 'checkbox') return { prop: p.id, value: true }
  if (p.type === 'date') return { prop: p.id, now: true }
  return { prop: p.id, clear: true }
}
/** 자동화 하나 편집: 이름, 언제(추가 · 속성 변경[+값]), 그러면(속성 = 값 …) */
function openAutoEdit(dbId, autoId, anchor) {
  const up = (fn, e) => popCommitDt(e, () => { const a = autoById(dbId, autoId); if (a) fn(a, dbPageOf(dbId)) }) // e: 날짜 칸에 친 change(ui-datetime.js)
  openPop(anchor, () => {
    const dbp = dbPageOf(dbId), a = autoById(dbId, autoId)
    if (!dbp || !a) return null
    const box = h('div', { class: 'auto-pop auto-edit' })
    const name = h('input', { type: 'text', class: 'auto-name', value: a.name, placeholder: tt('자동화 이름'), 'aria-label': tt('자동화 이름') })
    bindTextCommit(name, () => (autoById(dbId, autoId) || {}).name || '', (v) => { const x = autoById(dbId, autoId); if (x) x.name = v.trim().slice(0, 120) })
    box.append(name, h('div', { class: 'sec' }, tt('언제')))
    const trigProps = dbp.db.props.filter((p) => !READONLY_TYPES.has(p.type))
    const t = a.trigger
    box.append(h('label', { class: 'row' }, h('span', { class: 'lb' }, tt('트리거')),
      popSel([['add', tt('페이지가 추가되면')], ['edit', tt('속성 값이 바뀌면')]], t.type, (v) => up((x) => {
        x.trigger = v === 'edit' ? { type: 'edit', prop: (trigProps.find((p) => p.type !== 'title') || trigProps[0]).id } : { type: 'add' }
      }))))
    if (t.type === 'edit') {
      const tp = propById(dbp, t.prop)
      box.append(h('label', { class: 'row' }, h('span', { class: 'lb' }, tt('속성')),
        popSel(trigProps.map((p) => [p.id, p.name, DB_TYPES[p.type].icon]), t.prop, (v) => up((x) => { x.trigger = { type: 'edit', prop: v } }))))
      if (tp && (tp.type === 'select' || tp.type === 'status' || tp.type === 'checkbox')) {
        const pairs = tp.type === 'checkbox' ? [['', tt('아무 값')], ['1', tt('체크됨')], ['0', tt('체크 해제됨')]] : [['', tt('아무 값')], ...(tp.options || []).map((o) => [o.id, o.name || tt('(이름 없음)')])]
        const cur = t.to === undefined ? '' : tp.type === 'checkbox' ? (t.to ? '1' : '0') : t.to
        box.append(h('label', { class: 'row' }, h('span', { class: 'lb' }, tt('바뀐 값')), popSel(pairs, cur, (v) => up((x) => {
          if (!v) delete x.trigger.to; else x.trigger.to = tp.type === 'checkbox' ? v === '1' : v
        }))))
      }
    }
    box.append(h('div', { class: 'sec' }, tt('그러면 (이 행의 속성을 바꿉니다)')))
    const actProps = dbp.db.props.filter((p) => autoTypeOk(p.type))
    a.actions.forEach((x, i) => {
      const p = propById(dbp, x.prop)
      const setAct = (fn, e) => up((y) => { const act = y.actions[i]; if (act) fn(act, y) }, e)
      box.append(h('div', { class: 'row auto-act' },
        popSel(actProps.map((q) => [q.id, q.name, DB_TYPES[q.type].icon]), x.prop, (v) => up((y) => { y.actions[i] = autoDefaultAction(propById(dbPageOf(dbId), v)) })),
        h('span', { class: 'auto-eq' }, '='),
        p ? autoValueInput(p, x, setAct) : null,
        popBtn('✕', () => up((y) => { if (y.actions.length > 1) y.actions.splice(i, 1) }), 'icon')))
    })
    box.append(h('div', { class: 'acts' },
      popBtn(tt('+ 동작 추가'), () => up((y) => { const used = new Set(y.actions.map((q) => q.prop)); const p = actProps.find((q) => !used.has(q.id)) || actProps[0]; if (p) y.actions.push(autoDefaultAction(p)) })),
      popBtn(tt('← 자동화 목록'), () => openAutomations(dbId, anchor))))
    return box
  }, { cls: 'wide', focus: a0Name(dbId, autoId), sheet: true })
}
const a0Name = (dbId, autoId) => ((autoById(dbId, autoId) || {}).name ? null : '.auto-name')
/** 동작의 값 고르기: 유형마다 다른 입력 */
function autoValueInput(p, x, setAct) {
  if (p.type === 'select' || p.type === 'status' || p.type === 'multi_select') {
    const cur = x.clear ? '' : p.type === 'multi_select' ? (x.value || [])[0] || '' : x.value || ''
    return popSel([['', tt('(비우기)')], ...(p.options || []).map((o) => [o.id, o.name || tt('(이름 없음)')])], cur, (v) => setAct((act) => {
      delete act.value; delete act.clear; delete act.now
      if (!v) act.clear = true; else act.value = p.type === 'multi_select' ? [v] : v
    }))
  }
  if (p.type === 'checkbox') return popSel([['1', tt('체크', null, 'state')], ['0', tt('체크 해제', null, 'state')]], x.value ? '1' : '0', (v) => setAct((act) => { delete act.clear; act.value = v === '1' }))
  if (p.type === 'date') {
    const mode = x.now ? 'now' : x.clear ? 'clear' : 'fixed'
    const sel = popSel([['now', tt('오늘(실행한 날)')], ['clear', tt('비우기')], ['fixed', tt('정한 날짜…')]], mode, (v) => setAct((act) => {
      delete act.value; delete act.clear; delete act.now
      if (v === 'now') act.now = true; else if (v === 'clear') act.clear = true; else act.value = ymd(new Date())
    }))
    if (mode !== 'fixed') return sel
    const di = h('input', { type: 'date', value: str(x.value).slice(0, 10) })
    di.addEventListener('change', (e) => { if (DATE_RE.test(di.value)) setAct((act) => { act.value = di.value }, e) }) // 연도 칸은 여섯 자리까지 받는다
    return h('span', { class: 'auto-date' }, sel, di)
  }
  const input = h('input', { type: 'text', value: x.clear ? '' : String(x.value ?? ''), placeholder: tt('(비우기)'), inputmode: p.type === 'number' ? 'decimal' : null })
  const apply = () => setAct((act) => {
    const v = input.value.trim()
    delete act.value; delete act.clear
    if (!v) act.clear = true
    else if (p.type === 'number') { const n = Number(v.replace(/,/g, '')); if (Number.isFinite(n)) act.value = n; else act.clear = true }
    else act.value = v
  })
  input.addEventListener('change', apply)
  input.addEventListener('keydown', (e) => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { e.preventDefault(); apply() } })
  return input
}
