// ---- 다단 (2~5열) ------------------------------------------------------------------
// 모델과 구조 규칙은 위의 "다단의 구조 바로잡기" 참고. 열 표시(column)는 화면에서 블록 줄이 아니라 상자(.col)가 된다.
function makeColumns(n) {
  const out = [newBlock('columns')]
  for (let k = 0; k < n; k++) out.push(newBlock('column', { indent: 1 }), newBlock('p', { indent: 2 }))
  return out
}
/** 열 사이 틈을 끌어 양옆 두 열의 너비 비율(w)을 바꾼다. */
function onColResize(e) {
  if (e.button !== 0 || S.mode !== 'edit') return
  const rz = e.currentTarget, ea = rz.previousElementSibling, eb = rz.nextElementSibling
  const a = blockById(ea.dataset.col), b = blockById(eb.dataset.col)
  if (!a || !b) return
  e.preventDefault()
  const wa = ea.getBoundingClientRect().width, wb = eb.getBoundingClientRect().width, total = (a.w || 1) + (b.w || 1), x0 = e.clientX
  const rtl = isRtlEl(ea.parentElement) // 오른쪽에서 왼쪽 화면은 첫 열이 오른쪽: 왼쪽으로 끌면 앞 열이 넓어진다
  let na = a.w || 1, nb = b.w || 1
  document.body.classList.add('col-resizing')
  hideGutter()
  const move = (ev) => {
    const d = Math.max(Math.min(0, 60 - wa), Math.min(Math.max(0, wb - 60), rtl ? x0 - ev.clientX : ev.clientX - x0))
    na = total * (wa + d) / (wa + wb)
    nb = total - na
    ea.style.flex = `${na} 1 0`
    eb.style.flex = `${nb} 1 0`
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    document.body.classList.remove('col-resizing')
    const round = (v) => Math.round(v * 1000) / 1000
    if (Math.abs(na - (a.w || 1)) > 0.004) commit(() => { a.w = round(na); b.w = round(nb) })
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
/** 끌어 놓아 열 만들기. t.side: 그 블록 옆에 새 다단을 만든다. t.cols: 있는 다단에 새 열을 끼운다(t.before 열 앞, 없으면 맨 끝). */
/** commit 안에서: 끌어 온 블록(moved)으로 새 열을 만든다. rest = 옮기는 블록을 뺀 나머지.
 *  t.side = 그 블록과 나란히 새 다단(t.left면 끌어 온 블록이 왼쪽 열), t.cols = 그 다단의 t.before 열 앞(없으면 맨 끝)에 새 열. */
function spliceNewColumn(blocks, moved, rest, t) {
  const m0 = indentOf(moved[0])
  const col = (ind) => newBlock('column', { indent: ind })
  const i = rest.findIndex((b) => b.id === (t.side || t.cols))
  if (i < 0) return
  const d = indentOf(rest[i]), end = subtreeEnd(rest, i)
  for (const m of moved) setIndent(m, indentOf(m) - m0 + d + 2)
  if (t.side) {
    const box = newBlock('columns'), here = rest.slice(i, end)
    setIndent(box, d)
    for (const x of here) setIndent(x, indentOf(x) + 2)
    const stay = [col(d + 1), ...here], come = [col(d + 1), ...moved]
    blocks.splice(0, blocks.length, ...rest.slice(0, i), box, ...(t.left ? [...come, ...stay] : [...stay, ...come]), ...rest.slice(end))
  } else {
    let at = t.before ? rest.findIndex((b) => b.id === t.before) : -1
    if (at < 0) at = end
    blocks.splice(0, blocks.length, ...rest.slice(0, at), col(d + 1), ...moved, ...rest.slice(at))
  }
}
defineBlock('columns', {
  container: true,
  render(b, el) { el.append(h('div', { class: 'cols' })) },
  /** 자식 배치: 열 표시마다 상자를 만들고 그 열의 블록을 안에 그린다. */
  renderKids(b, el, blocks, i, end, edit) {
    const wrap = el.firstChild
    while (i < end) {
      const c = blocks[i], stop = Math.min(end, subtreeEnd(blocks, i))
      if (c.type === 'column') {
        if (wrap.children.length) wrap.append(h('div', { class: 'col-rz', 'data-norubber': '', title: edit ? tt('끌어서 열 너비 조절') : null, onpointerdown: edit ? onColResize : null }))
        const box = h('div', { class: 'col', dataset: { col: c.id }, style: `flex:${c.w || 1} 1 0` })
        wrap.append(box)
        renderRange(box, blocks, i + 1, stop, indentOf(c) + 1, edit)
      }
      i = stop
    }
  },
  slash: [2, 3, 4, 5].map((n) => ({ t: 'cols' + n, label: tt('{n}열', { n }), hint: tt('블록을 {n}개의 열로 나란히', { n }), icon: '▯'.repeat(Math.min(n, 3)), kw: `columns column ${n} 다단 단 열 나란히 컬럼`, make: () => makeColumns(n) })),
})
defineBlock('column', {
  fields: ['w'],
  normalize(b, out) { const w = Number(b.w); if (w > 0 && Number.isFinite(w) && w !== 1) out.w = Math.round(w * 1000) / 1000; else delete out.w },
  render() { /* 다단이 직접 그린다 */ },
})

