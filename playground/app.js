// 只允许选择 Java 导出过的购物车，页面不再实现第二套折扣算法。
const products = [
  { name: '青柚气泡水', short: '气泡水', image: 'drink.svg', price: prices['1:0'].regular },
  { name: '海盐苏打饼', short: '苏打饼', image: 'biscuit.svg', price: prices['0:1'].regular },
]
const offers = { regular: '不参加活动', half: '第二件半价', fixed: '第二件 1 元' }
const $ = (selector) => document.querySelector(selector)
const money = (cents) => `${cents < 0 ? '−' : ''}¥${(Math.abs(cents) / 100).toFixed(2)}`
const count = (ids, id) => ids.filter((item) => item === id).length
const quote = (ids) => prices[`${count(ids, 0)}:${count(ids, 1)}`]
const dialog = $('#receipt-dialog')
let scans = [0, 1]
let mode = 'fixed'

const rows = products.map((product, id) => {
  const row = document.createElement('div')
  row.className = 'item'
  row.innerHTML = `
    <img src="${product.image}" width="48" height="48" alt="">
    <div><strong>${product.name}</strong><small>${money(product.price)} / 件</small></div>
    <div class="stepper">
      <button aria-label="减少一件${product.name}">−</button>
      <b></b>
      <button aria-label="增加一件${product.name}">+</button>
    </div>
    <strong class="subtotal"></strong>`
  const [minus, plus] = row.querySelectorAll('button')
  const add = $(`[data-add="${id}"]`)
  add.onclick = plus.onclick = () => {
    if (!quote([...scans, id])) return
    scans.push(id)
    update()
  }
  minus.onclick = () => {
    const index = scans.lastIndexOf(id)
    if (index < 0) return
    scans.splice(index, 1)
    update()
    if (row.hidden) add.focus({ preventScroll: true })
  }
  $('#rows').append(row)
  return () => {
    const qty = count(scans, id)
    row.hidden = !qty
    if (scans[0] === id && row !== $('#rows').firstElementChild) $('#rows').prepend(row)
    row.querySelector('b').textContent = qty
    row.querySelector('.subtotal').textContent = money(qty * product.price)
    add.disabled = plus.disabled = !quote([...scans, id])
    add.querySelector('i').textContent = add.disabled ? '已满' : '+'
  }
})

function explain() {
  const sorted = [...scans].sort((a, b) => products[b].price - products[a].price)
  const list = $('#units')
  list.replaceChildren()
  if (!sorted.length) {
    $('#rule').textContent = '选两件商品就能比较活动，饮料和饼干也可以凑成一组。'
    return
  }
  $('#rule').textContent = mode === 'regular' ? '不计算折扣，每件按原价计入小票。'
    : sorted.length === 1 ? '还差一件。再加任意一款，两件中较便宜的那件享优惠。'
    : `按单价从高到低，两件一组，${offers[mode]}。与扫码顺序无关。`
  let previous = 0
  sorted.forEach((id, index) => {
    // 高价在先时，追加较便宜的商品不改变之前的配对。相邻前缀的应收之差就是该件实付。
    const total = quote(sorted.slice(0, index + 1))[mode]
    const paid = total - previous
    previous = total
    const product = products[id]
    const unit = document.createElement('li')
    const discounted = paid < product.price
    if (discounted) unit.className = 'deal'
    unit.innerHTML = `<span>${product.short}</span>
      ${discounted ? `<del>${money(product.price)}</del>` : ''}<b>${money(paid)}</b>`
    list.append(unit)
  })
}

function update() {
  const values = quote(scans)
  const discount = values.regular - values[mode]
  rows.forEach((render) => render())
  $('#count').textContent = `${scans.length} 件`
  $('#original').textContent = money(values.regular)
  $('#offer-name').textContent = offers[mode]
  $('#saved').textContent = money(-discount)
  $('#due').textContent = money(values[mode])
  $('#checkout').disabled = $('#clear').disabled = scans.length === 0
  $('#empty').hidden = scans.length > 0
  $('#order').textContent = scans.length ? '扫码：' + scans.map((id) => products[id].short).join(' → ') : '尚未扫码'
  $('#reverse').disabled = new Set(scans).size < 2
  document.querySelectorAll('[data-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
    button.querySelector('b').textContent = money(values[button.dataset.mode])
  })
  explain()
  $('#status').textContent = `${$('#order').textContent}。${offers[mode]}，应收 ${money(values[mode])}。`
}

document.querySelectorAll('[data-mode]').forEach((button) => {
  button.onclick = () => {
    mode = button.dataset.mode
    update()
  }
})
$('#reverse').onclick = () => {
  scans.reverse()
  // 回文序列反转后没变化时，改为将第一件放到最后。
  if (scans.every((id, i) => id === scans[scans.length - i - 1])) scans.push(scans.shift())
  update()
}
$('#clear').onclick = () => {
  scans = []
  update()
}
$('#reset').onclick = () => {
  scans = [0, 1]
  mode = 'fixed'
  update()
}
$('#checkout').onclick = () => {
  if (dialog.open || !scans.length) return
  const values = quote(scans)
  const line = (label, cents) => `<div class="line"><span>${label}</span><b>${money(cents)}</b></div>`
  const items = [...new Set(scans)].map((id) => {
    const qty = count(scans, id)
    return line(`${products[id].name} × ${qty}`, products[id].price * qty)
  })
  $('#receipt').innerHTML = items.join('') + line('商品合计', values.regular)
    + line(offers[mode], values[mode] - values.regular) + line('应收', values[mode])
  dialog.showModal()
}
$('#close').onclick = $('#edit').onclick = () => dialog.close()
$('#next').onclick = () => {
  dialog.close()
  scans = []
  update()
  $('[data-add]').focus()
}
update()

document.querySelectorAll('.dismiss').forEach((button) => {
  button.onclick = () => button.closest('dialog').close()
})

const scenes = [
  ['approved', '落秤收银', '四件商品合计 18.71 元，整单优惠 1.71 元，应收 17 元。'],
  ['ticket', '会员小票', '收银台实收 17 元，会员可在小票中核对商品、优惠和积分。'],
  ['admin', '门里工作台', '在经营后台查看今日实收、客单价和门店待办。'],
  ['today', '口袋作业', '店员在手机上查看库存预警，进入收货、盘点和补货。'],
  ['consign', '联营对账', '按联营商核对销售额、扣点金额与结算金额。'],
  ['margin', '毛利分析', '对照销售与成本趋势，查看毛利额和毛利率的变化。'],
]

function showScene(index) {
  const [image, label, description] = scenes[index]
  const src = `media/${image}.webp`
  $('#full-image').href = $('#original-image').href = $('#scene').src = src
  $('#scene').alt = `市枢商业版 · ${label}，打开原图`
  $('#description').textContent = description
  Array.from($('#scenes').children).forEach((button, i) => {
    button.setAttribute('aria-pressed', String(i === index))
  })
}

scenes.forEach(([, label], index) => {
  const button = document.createElement('button')
  button.textContent = label
  button.onclick = () => showScene(index)
  $('#scenes').append(button)
})
$('#product').onkeydown = (event) => {
  if (!['ArrowRight', 'ArrowLeft'].includes(event.key)) return
  event.preventDefault()
  const buttons = Array.from($('#scenes').children)
  const current = buttons.indexOf($('#scenes [aria-pressed=true]'))
  const next = (current + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
  buttons[next].focus()
  showScene(next)
}
$('#show-product').onclick = () => {
  // 窄屏优先展示竖版小票，桌面先展示同笔交易的收银台。
  showScene(matchMedia('(max-width: 550px)').matches ? 1 : 0)
  $('#product').showModal()
}
$('#inquire').onclick = $('#contact').onclick = () => {
  $('#product').close()
  $('#business').showModal()
}

$('#show-java').onclick = () => {
  const lines = [
    'import com.shishu.open.promo.RetailPricing;',
    'import com.shishu.open.promo.RetailPricing.Promotion;',
    '',
    'var cart = RetailPricing.cart();',
  ]
  for (const id of new Set(scans)) {
    const { name, price } = products[id]
    lines.push(`cart.add("${name}", "${(price / 100).toFixed(2)}", ${count(scans, id)});`)
  }
  if (mode === 'fixed') lines.push('cart.promotion(Promotion.everySecondFor("1.00"));')
  if (mode === 'half') lines.push('cart.promotion(Promotion.everySecondHalfOff());')
  lines.push('var result = cart.calculate();', `System.out.println(result.payable()); // ${(quote(scans)[mode] / 100).toFixed(2)}`)
  showJava(lines)
}

function showJava(lines) {
  $('#example').value = lines.join('\n')
  $('#copy-status').textContent = ''
  $('#java').showModal()
}

async function copyField(field, status, success) {
  try {
    await navigator.clipboard.writeText(field.value)
    status.textContent = success
  } catch {
    field.focus()
    field.select()
    status.textContent = '已选中内容，请手动复制。'
  }
}
$('#copy').onclick = () => copyField($('#example'), $('#copy-status'), '已复制本单代码')
