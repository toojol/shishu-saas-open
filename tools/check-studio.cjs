// 先编译 saas-promo 及 saas-core。测试使用实际导出的 Java 调用，不维护另一份预期折扣表。
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')

const root = path.resolve(__dirname, '..')
const entry = pathToFileURL(path.join(root, 'playground/index.html')).href

async function exercise(browser, width) {
  const tab = await browser.newPage({ viewport: { width, height: 844 } })
  const errors = []
  tab.on('pageerror', error => errors.push(error.message))
  tab.on('request', r => { if (r.url().startsWith('http')) errors.push(r.url()) })
  const click = selector => tab.locator(selector).click()
  const fill = (selector, value) => tab.locator(selector).first().fill(value)
  const balance = async expected => {
    assert.equal(await tab.locator('.balance b').innerText(), `¥${expected}`)
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  const share = async () => {
    await click('#share')
    const value = await tab.locator('#address').inputValue()
    assert.match(value, /^#(promo|refund|pos)=1\./)
    await tab.keyboard.press('Escape')
    return value
  }
  await tab.goto(entry)
  await click('#reverse')
  const pos = await share()
  await click('a[href="#promo"]')
  await balance('30.80')
  await click('[data-kind=half]')
  await balance('35.80')
  await click('[data-kind=free]')
  await balance('34.80')
  await click('[data-kind=bundle]')
  await balance('36.80')
  await click('[data-kind=minus]')
  await balance('37.80')
  await click('#exclusive')
  await balance('42.80')
  await click('#member')
  await click('#items .fields:last-child .eligible')
  await fill('#threshold', '42.80')
  await balance('37.80')
  await fill('#items .price', '1.001')
  assert.ok(await tab.locator('#result').isHidden())
  await fill('#items .price', '8')
  await click('#add-item')
  await fill('#items .fields:last-child .name', '青柚气泡水')
  assert.match(await tab.locator('#invalid').innerText(), /重复/)
  await fill('#items .fields:last-child .name', '小杯 "A"')
  await fill('#items .fields:last-child .price', '1.25')
  await balance('39.05')
  const promo = await share()
  await click('#restore')
  await tab.goto(entry + promo)
  await tab.waitForSelector('#items .fields:nth-child(4)')
  await balance('39.05')
  await click('#studio-java')
  assert.match(await tab.locator('#example').inputValue(), /spendAndSave\("42.80", "5.00"\).membersOnly\(\)/)
  await tab.keyboard.press('Escape')

  await click('a[href="#refund"]')
  await tab.waitForSelector('#studio[data-page=refund]')
  await balance('85.00')
  await fill('#coupon', '90.01')
  assert.ok(await tab.locator('#result').isHidden())
  await fill('#coupon', '5')
  await click('#choices .choice:last-child button:last-child')
  await click('#confirm')
  await balance('56.66')
  assert.ok(await tab.locator('#minus').isDisabled())
  const refund = await share()
  await click('#all')
  await click('#confirm')
  await balance('0.00')
  assert.ok(await tab.locator('#confirm').isDisabled())
  await click('#undo')
  await balance('56.66')
  await click('#undo')
  await click('#penny')
  for (const amount of ['9.67', '9.66', '9.67']) {
    await click('#choices button:last-child')
    assert.ok((await tab.locator('#confirm').innerText()).endsWith(`¥${amount}`))
    await click('#confirm')
  }
  await balance('0.00')
  await click('#share')
  await fill('#address', '#refund=1.%')
  await click('#import-case')
  assert.match(await tab.locator('#share-status').innerText(), /未更改/)
  await fill('#address', refund)
  await click('#import-case')
  await balance('56.66')
  await click('#studio-java')
  assert.match(await tab.locator('#example').inputValue(), /plan.refund\(0, 0, 1\)/)
  await tab.keyboard.press('Escape')
  await tab.goto(entry + pos)
  await tab.waitForSelector('#checkout-page:visible')
  assert.match(await tab.locator('#order').innerText(), /苏打饼 → 气泡水/)
  assert.deepEqual(errors, [])
  console.log(`${width}px: promo, partial refunds and all three share formats passed`)
  return tab
}

async function crossCheck(tab) {
  const samples = await tab.evaluate(() => {
    const cases = []
    for (let i = 0; i < 24; i++) {
      const items = [
        item('A "大杯"', i * 101 + 1, i + 1),
        item('B\\杯', i * 57, 4, i % 2 === 0),
        item('C', 3, 2),
      ]
      for (const kind of kinds) {
        const data = { items, kind, member: i % 2 === 0, exclusive: i % 3 === 0,
          n: 2 + i % 5, value: i * 40, threshold: 1000 }
        const result = promoQuote(data)
        cases.push({ code: promoJava(data, result), expected: [yuan(result.paid)] })
      }
      const data = { items, minus: i * 9, coupon: i * 11, steps: [[1, 0, 1], [0, 3, 0], [i, 1, 1]] }
      const quote = refundQuote(data)
      if (quote.remaining !== 0) throw Error('Refund total does not match original')
      cases.push({ code: refundJava(data, quote), expected: [...quote.amounts, quote.remaining].map(yuan) })
    }
    const large = { items: Array.from({ length: 6 }, (_, i) => item(`商品${i}`, 999999 - i, 99)),
      minus: 999999, coupon: 888888, steps: [[66, 21, 5, 0, 0, 1]] }
    const quote = refundQuote(large)
    cases.push({ code: refundJava(large, quote), expected: [...quote.amounts, quote.remaining].map(yuan) })
    return cases
  })
  const imports = new Set()
  const methods = samples.map(({ code }, i) => {
    const body = code.join('\n').split('\n\n')
    imports.add(body[0])
    return `static void test${i}() {\n${body[1]}\n}`
  })
  const dir = mkdtempSync(path.join(tmpdir(), 'shishu-lab-'))
  try {
    const file = path.join(dir, 'Check.java')
    writeFileSync(file, `${Array.from(imports).join('\n')}
class Check {
  ${methods.join('\n')}
  public static void main(String[] args) { ${samples.map((_, i) => `test${i}();`).join(' ')} }
}`)
    const cp = ['saas-core', 'saas-promo'].map(m => path.join(root, 'java', m, 'target/classes')).join(path.delimiter)
    const output = execFileSync('java', ['-Dfile.encoding=UTF-8', '-cp', cp, file], { encoding: 'utf8' })
    assert.deepEqual(output.trim().split(/\r?\n/), samples.flatMap(s => s.expected))
    console.log(`${samples.length} generated Java cases match browser quotes`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const [tab] = await Promise.all([320, 390, 860, 1280].map(width => exercise(browser, width)))
    await crossCheck(tab)
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
