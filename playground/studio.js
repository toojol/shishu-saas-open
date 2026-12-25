const item = (name, price, qty = 1, eligible = true) => ({ name, price, qty, eligible })
const defaults = {
  promo: {
    items: [item('青柚气泡水', 800, 3), item('海盐苏打饼', 600), item('便携咖啡杯', 1280, 1, false)],
    kind: 'fixed', n: 2, value: 100, threshold: 3000, exclusive: false, member: false,
  },
  refund: {
    items: [item('手冲咖啡豆', 3333), item('陶瓷滤杯', 3333), item('玻璃分享壶', 3334)],
    minus: 1000, coupon: 500, steps: [],
  },
}
const drafts = { ...defaults }
let page = 'pos'
let order
let result
let kind
let steps

function element(tag, text, className = '') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}

function pair(label, value, cls = '') {
  const row = element('div', '', `line ${cls}`)
  row.append(element('span', label), element('b', value))
  return row
}

function addItem(data) {
  const row = $('#item-template').content.firstElementChild.cloneNode(true)
  row.querySelector('.name').value = data.name
  row.querySelector('.price').value = yuan(data.price)
  row.querySelector('.qty').value = data.qty
  row.querySelector('.eligible').checked = data.eligible
  row.querySelector('.remove').onclick = () => {
    row.remove()
    recalculate()
  }
  $('#items').append(row)
  return row
}

function selectKind(next, data) {
  kind = next
  for (const button of document.querySelectorAll('[data-kind]')) {
    button.setAttribute('aria-pressed', String(button.dataset.kind === next))
  }
  $('#group-field').hidden = !['fixed', 'bundle'].includes(kind)
  $('#value-field').hidden = ['half', 'free'].includes(kind)
  $('#threshold-field').hidden = kind !== 'minus'
  $('#value-label').textContent = { fixed: '第 N 件价格（元）', bundle: '每组价格（元）', minus: '减多少元' }[kind] || ''
  $('#value').value = yuan(data?.value ?? ({ bundle: 1800, minus: 500 }[kind] ?? 100))
  $('#group').value = data?.n ?? (kind === 'bundle' ? 3 : 2)
  $('#threshold').value = yuan(data?.threshold ?? 3000)
}

function loadOrder(data) {
  $('#items').replaceChildren()
  data.items.forEach(addItem)
  steps = page === 'refund' ? data.steps : []
  if (page === 'promo') {
    selectKind(data.kind, data)
    $('#exclusive').checked = data.exclusive
    $('#member').checked = data.member
  } else {
    $('#minus').value = yuan(data.minus)
    $('#coupon').value = yuan(data.coupon)
  }
  recalculate()
}

function readOrder() {
  const quantity = value => /^\d{1,2}$/.test(value) ? Number(value) : 0
  const items = Array.from($('#items').children, row => item(
    row.querySelector('.name').value.trim(),
    centsInput(row.querySelector('.price').value),
    quantity(row.querySelector('.qty').value),
    row.querySelector('.eligible').checked,
  ))
  if (page === 'refund') {
    return { items, minus: centsInput($('#minus').value), coupon: centsInput($('#coupon').value), steps }
  }
  return {
    items, kind, member: $('#member').checked, exclusive: $('#exclusive').checked,
    n: $('#group-field').hidden ? 2 : quantity($('#group').value),
    value: $('#value-field').hidden ? 0 : centsInput($('#value').value),
    threshold: kind === 'minus' ? centsInput($('#threshold').value) : 3000,
  }
}

function recalculate() {
  const locked = steps.length > 0
  const count = $('#items').childElementCount
  $('#add-item').disabled = count >= 6 || locked
  $('#penny').disabled = locked
  document.querySelectorAll('#studio .bench input').forEach(field => { field.disabled = locked })
  Array.from($('#items').children).forEach((row, i) => {
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', `商品 ${i + 1}`)
    row.querySelector('.remove').disabled = locked || count === 1
  })
  try {
    order = readOrder()
    result = page === 'promo' ? promoQuote(order) : refundQuote(order)
    drafts[page] = order
  } catch (error) {
    order = null
    $('#invalid').textContent = error.message
    $('#invalid').hidden = false
    $('#result').hidden = $('#split').hidden = true
    $('#gross').textContent = '—'
    $('#pieces').textContent = '请检查输入'
    return
  }
  $('#invalid').hidden = true
  $('#result').hidden = $('#split').hidden = false
  $('#pieces').textContent = `${order.items.length} 款 · ${sum(order.items.map(x => x.qty))} 件`
  $('#gross').textContent = `原价 ${money(result.gross)}`
  if (page === 'promo') renderPromo()
  else renderRefund()
}

function renderPromo() {
  $('#totals').replaceChildren(
    pair('商品合计', money(result.gross)),
    pair('其中参加活动', money(result.base)),
    pair('优惠', money(-result.discount), 'discount'),
    pair('应收', money(result.paid), 'balance'),
  )
  $('#reason').replaceChildren(
    element('h3', result.discount ? '优惠怎么算？' : '为什么没有优惠？'),
    element('p', result.rule, 'note'),
    ...result.details.map(text => element('p', text)),
  )
}

function renderRefund() {
  $('#totals').replaceChildren(
    pair('原单实付', money(result.paid)),
    pair(`已退 ${steps.length} 笔`, money(sum(result.amounts))),
    pair('剩余可退', money(result.remaining), 'balance'),
  )
  const breakdown = $('#breakdown')
  const choices = $('#choices')
  breakdown.replaceChildren()
  choices.replaceChildren()
  const selected = result.lines.map(() => 0)
  const complete = result.lines.every(x => x.returned === x.qty)
  function preview() {
    const total = sum(result.lines.map((line, i) => refundPart(line, selected[i])))
    $('#confirm').disabled = !sum(selected)
    $('#confirm').textContent = complete ? '已全部退完' : `模拟退款　${money(total)}`
    $('#refund-tip').textContent = complete ? '本单已结清，可撤销上一笔重试。' : steps.length
      ? '原单已锁定。撤销全部退款后可继续编辑。' : '点 ＋ 选择要退的件数，不会发起真实退款。'
  }
  const setCounts = result.lines.map((line, i) => {
    const split = element('div', '', 'split-line')
    split.append(pair(`${line.name} × ${line.qty}`, `实付 ${money(line.paid)}`),
      element('small', `原价 ${money(line.qty * line.price)}　满减 ${money(line.discount)}　用券 ${money(line.voucher)}`))
    breakdown.append(split)
    const left = line.qty - line.returned
    const row = element('div', '', 'line choice')
    const info = element('div', line.name)
    const note = element('small', '')
    info.append(note)
    const controls = element('div', '', 'stepper')
    const minus = element('button', '−')
    const plus = element('button', '+')
    const number = element('b', '0')
    minus.setAttribute('aria-label', `少退一件${line.name}`)
    plus.setAttribute('aria-label', `多退一件${line.name}`)
    controls.append(minus, number, plus)
    row.append(info, controls)
    choices.append(row)
    function set(n) {
      selected[i] = n
      number.textContent = n
      minus.disabled = n === 0
      plus.disabled = n === left
      note.textContent = left === 0 ? '已退完' : n
        ? `选 ${n} / ${left} 件 · 退 ${money(refundPart(line, n))}`
        : `可退 ${left} 件 · 下一件 ${money(refundPart(line, 1))}`
    }
    minus.onclick = () => { set(selected[i] - 1); preview() }
    plus.onclick = () => { set(selected[i] + 1); preview() }
    set(0)
    return () => set(left)
  })
  $('#all').disabled = complete
  $('#all').onclick = () => { setCounts.forEach(set => set()); preview() }
  $('#confirm').onclick = () => {
    steps = [...steps, selected]
    recalculate()
  }
  $('#undo').disabled = !steps.length
  const history = $('#history')
  history.replaceChildren()
  if (!steps.length) history.append(element('p', '还没有退款记录。', 'muted'))
  steps.forEach((counts, i) => {
    const detail = counts.map((n, j) => n ? `${order.items[j].name} × ${n}` : '').filter(Boolean)
    history.prepend(pair(`第 ${i + 1} 笔 · ${detail.join('、')}`, money(result.amounts[i])))
  })
  preview()
}

$('#add-item').onclick = () => {
  const row = addItem(item('', 0))
  row.querySelector('.name').focus()
  recalculate()
}
$('#studio .bench').oninput = recalculate
$('#restore').onclick = () => loadOrder(defaults[page])
$('#penny').onclick = () => loadOrder({ items: [item('挂耳咖啡', 1000, 3)], minus: 100, coupon: 0, steps: [] })
$('#undo').onclick = () => {
  steps = steps.slice(0, -1)
  recalculate()
}
document.querySelectorAll('[data-kind]').forEach(button => {
  button.onclick = () => {
    if (button.dataset.kind !== kind) selectKind(button.dataset.kind)
    recalculate()
  }
})
$('#studio-java').onclick = () => showJava(page === 'promo' ? promoJava(order, result) : refundJava(order, result))

// 只在用户主动分享时序列化。离线不复制本机文件路径；导入只读片段，不跳转到外部地址。
function caseHash() {
  const data = page === 'pos' ? { mode, scans } : order
  return data ? `#${page}=1.${encodeURIComponent(JSON.stringify(data))}` : ''
}

function openRoute(hash) {
  requireCase(hash.length <= 32768)
  const match = /^#(pos|promo|refund)(?:=1\.(.+))?$/.exec(hash || '#pos')
  requireCase(match)
  const [, next, payload] = match
  const data = payload ? JSON.parse(decodeURIComponent(payload)) : null
  if (payload) {
    requireCase(data && typeof data === 'object')
    if (next === 'pos') {
      requireCase(Object.hasOwn(offers, data.mode) && typeof data.mode === 'string' &&
        Array.isArray(data.scans) && data.scans.length <= 6 &&
        data.scans.every(id => id === 0 || id === 1) && quote(data.scans))
      scans = data.scans
      mode = data.mode
      update()
    } else if (next === 'promo') promoQuote(data)
    else refundQuote(data)
  }
  page = next
  document.querySelectorAll('#labs a').forEach(a => {
    if (a.hash === `#${page}`) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  })
  $('#checkout-page').hidden = page !== 'pos'
  $('#studio').hidden = page === 'pos'
  if (page !== 'pos') {
    const refund = page === 'refund'
    $('#studio').dataset.page = page
    $('#studio-title').textContent = refund ? '分几次退，最后一分怎么算？' : '换成你的商品，算一笔优惠'
    $('#studio-lead').textContent = refund ? '改原单、选退货件数，逐笔核对退款和余额。' : '改名称、单价和件数，再勾选参加活动的商品。'
    $('#result-title').textContent = refund ? '退款试算' : '本单试算'
    loadOrder(data || drafts[page])
  }
  window.scrollTo(0, 0)
}

function shareCase(status = '') {
  const url = new URL(location.href)
  url.hash = ''
  url.search = ''
  const local = url.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const hash = caseHash()
  $('#sharing-note').textContent = (local
    ? '对方在实验室点「分享算例」，粘贴算例码即可打开。'
    : '打开链接可复现当前算例。') + ' 仅包含已确认的操作。商品名和金额可见，请勿填写真实客户信息。'
  $('#address').value = hash && (local ? hash : url.href + hash)
  $('#address').onfocus = () => $('#address').select()
  $('#copy-link').textContent = local ? '复制算例码' : '复制链接'
  $('#copy-link').disabled = !hash
  $('#share-status').textContent = status || (!hash ? '请先修正输入，或粘贴已有算例。' : '')
  $('#sharing').showModal()
}
$('#share').onclick = () => shareCase()
$('#copy-link').onclick = () => copyField($('#address'), $('#share-status'), '已复制，可发给对方复现。')
$('#import-case').onclick = () => {
  const value = $('#address').value.trim()
  const hash = value.slice(value.indexOf('#'))
  try {
    requireCase(hash.includes('=1.'))
    openRoute(hash)
    $('#sharing').close()
    if (location.hash !== `#${page}`) location.hash = page
  } catch {
    $('#share-status').textContent = '算例不完整或数据越界，原单未更改。'
  }
}
function navigate() {
  try {
    openRoute(location.hash)
  } catch {
    shareCase('无法打开这个算例，请检查链接或重新粘贴。')
  }
}
window.addEventListener('hashchange', navigate)
navigate()
