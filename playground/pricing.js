// 自定义算例需要离线即时试算。金额全部为整数分，浏览器回归将生成的调用交给 Java 复核。
const yuan = cents => (cents / 100).toFixed(2)
const sum = values => values.reduce((a, b) => a + b, 0)
const kinds = ['fixed', 'half', 'free', 'bundle', 'minus']

function requireCase(ok, message = '算例格式不正确') {
  if (!ok) throw new Error(message)
}

function centsInput(value) {
  requireCase(/^\d{1,4}(\.\d{1,2})?$/.test(value), '金额范围为 0–9999.99 元，最多两位小数。')
  const [whole, fraction = ''] = value.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

function validateOrder(page, data) {
  const validInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max
  const amount = value => validInt(value, 0, 999999)
  const { items } = data
  requireCase(Array.isArray(items) && validInt(items.length, 1, 6))
  const names = new Set()
  for (const { name, price, qty, eligible } of items) {
    requireCase(typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= 24
      && !/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(name), '每行请填写 1–24 字的商品名。')
    requireCase(!names.has(name), '商品名称不能重复。同款请合并件数，不同规格请分开命名。')
    names.add(name)
    requireCase(validInt(qty, 1, 99), '每款商品限 1–99 件，请填写整数。')
    requireCase(amount(price) && typeof eligible === 'boolean')
  }
  if (page === 'promo') {
    requireCase(kinds.includes(data.kind) && [data.member, data.exclusive].every(v => typeof v === 'boolean'))
    requireCase(validInt(data.n, 2, 99), '每组可选 2–99 件。')
    requireCase(amount(data.value) && amount(data.threshold) && data.threshold > 0, '满减门槛须大于零。')
  } else {
    requireCase(amount(data.minus) && amount(data.coupon) && Array.isArray(data.steps) && data.steps.length <= 594)
    requireCase(data.minus + data.coupon <= sum(items.map(x => x.price * x.qty)), '满减和用券合计不能超过商品总额。')
  }
}

function promoQuote(data) {
  validateOrder('promo', data)
  const { items, kind, n, value, threshold } = data
  const gross = sum(items.map(x => x.price * x.qty))
  const pool = items.filter(x => x.eligible)
  const base = sum(pool.map(x => x.price * x.qty))
  const details = []
  let discount = 0
  let rule
  if (data.exclusive && !data.member) {
    rule = '此活动仅限会员。当前顾客不是会员，按原价结算。'
  } else if (!pool.length) {
    rule = '没有勾选参加活动的商品，全部按原价结算。'
  } else if (kind === 'minus') {
    rule = `参加商品满 ${money(threshold)} 减 ${money(value)}，整单只减一次。`
    if (base >= threshold) {
      discount = Math.min(base, value)
      details.push(`达到门槛，最多抵扣参加商品的合计 ${money(base)}。`)
    } else details.push(`还差 ${money(threshold - base)} 达到门槛。`)
  } else if (kind === 'free' || kind === 'bundle') {
    const size = kind === 'free' ? 3 : n
    rule = kind === 'free' ? '同款每 3 件免 1 件，赠品包含在原单件数中。' : `同款每 ${n} 件收 ${money(value)}，不高于原价。`
    for (const item of pool) {
      const groups = Math.floor(item.qty / size)
      const off = groups * (kind === 'free' ? item.price : Math.max(0, item.price * n - value))
      discount += off
      details.push(`${item.name}：${groups} 组，余 ${item.qty % size} 件，省 ${money(off)}。`)
    }
  } else {
    const half = kind === 'half'
    const size = half ? 2 : n
    rule = `跨商品按单价降序，每 ${size} 件一组，` + (half
      ? '第二件半价，优惠逐件四舍五入到分。' : `第 ${n} 件收 ${money(value)}，不高于原价。`)
    const units = pool.flatMap(item => Array(item.qty).fill(item)).sort((a, b) => b.price - a.price)
    const hits = new Map()
    for (let i = size - 1; i < units.length; i += size) {
      const item = units[i]
      hits.set(item, (hits.get(item) || 0) + 1)
    }
    for (const [item, count] of hits) {
      const off = half ? Math.ceil(item.price / 2) : Math.max(0, item.price - value)
      discount += count * off
      details.push(`${item.name}：${count} 件 × ${money(off)}，共省 ${money(count * off)}。`)
    }
    const rest = units.length % size
    if (rest) details.push(`${rest} 件未成组，还差 ${size - rest} 件。`)
  }
  return { gross, base, discount, paid: gross - discount, rule, details }
}

// 先对累计值取整，再做差。大额订单中乘积可能超过 Number 的安全整数范围。
function shareOf(amount, prefix, total) {
  if (total === 0) return 0
  const numerator = BigInt(amount) * BigInt(prefix)
  return Number((numerator + BigInt(total) / 2n) / BigInt(total))
}

function allocate(bases, off) {
  const total = sum(bases)
  let prefix = 0
  let prior = 0
  return bases.map(base => {
    prefix += base
    const current = shareOf(off, prefix, total)
    const part = current - prior
    prior = current
    return part
  })
}

function refundQuote(data) {
  validateOrder('refund', data)
  const { items, minus, coupon, steps } = data
  const gross = items.map(item => item.price * item.qty)
  const discounts = allocate(gross, minus)
  const vouchers = allocate(gross.map((v, i) => v - discounts[i]), coupon)
  const lines = items.map((item, i) => ({
    ...item, discount: discounts[i], voucher: vouchers[i], returned: 0,
    paid: gross[i] - discounts[i] - vouchers[i],
  }))
  const amounts = steps.map(counts => {
    requireCase(Array.isArray(counts) && counts.length === items.length && counts.some(n => n > 0))
    return sum(lines.map((line, i) => {
      const part = refundPart(line, counts[i])
      line.returned += counts[i]
      return part
    }))
  })
  const paid = sum(gross) - minus - coupon
  return { gross: sum(gross), paid, lines, amounts, remaining: paid - sum(amounts) }
}

function refundPart({ paid, returned, qty }, count) {
  requireCase(Number.isInteger(count) && count >= 0 && count <= qty - returned, '退货件数超过原单剩余件数。')
  return shareOf(paid, returned + count, qty) - shareOf(paid, returned, qty)
}

function promoJava(data, quote) {
  const { items, kind, n, value, threshold, member, exclusive } = data
  const rule = {
    fixed: `everyNthFor(${n}, "${yuan(value)}")`,
    half: 'everySecondHalfOff()',
    free: 'buyTwoGetOne()',
    bundle: `bundle(${n}, "${yuan(value)}")`,
    minus: `spendAndSave("${yuan(threshold)}", "${yuan(value)}")`,
  }[kind]
  return [
    'import com.shishu.open.promo.RetailPricing;',
    'import com.shishu.open.promo.RetailPricing.Promotion;',
    '',
    `var cart = RetailPricing.cart().member(${member});`,
    ...items.map(x => `cart.add(${JSON.stringify(x.name)}, "${yuan(x.price)}", ${x.qty}, ${x.eligible});`),
    `cart.promotion(Promotion.${rule}${exclusive ? '.membersOnly()' : ''});`,
    `System.out.println(cart.calculate().payable()); // ${yuan(quote.paid)}`,
  ]
}

function refundJava(data, quote) {
  return [
    'import com.shishu.open.promo.RefundPlan;',
    'import com.shishu.open.promo.RefundPlan.Item;',
    'import java.util.List;',
    '',
    'var plan = new RefundPlan(List.of(',
    data.items.map(x => `    new Item("${yuan(x.price)}", ${x.qty})`).join(',\n'),
    `), "${yuan(data.minus)}", "${yuan(data.coupon)}");`,
    ...data.steps.map((step, i) => `System.out.println(plan.refund(${step.join(', ')})); // ${yuan(quote.amounts[i])}`),
    `System.out.println(plan.remaining()); // ${yuan(quote.remaining)}`,
  ]
}
