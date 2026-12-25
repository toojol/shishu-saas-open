// 只在测试时需要 playwright-core 和 Chrome。页面本身无需安装任何依赖。
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { pathToFileURL } = require('node:url')
const path = require('node:path')

async function verify(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'zh-CN' })
  const errors = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', r => errors.push(r.url()))
  page.on('request', r => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  // 不改动本机剪贴板，同时验证无权限时仍可手动复制。
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => {
        if (window.denyCopy) throw new Error('Copy denied')
        window.copied = text
      } },
    })
  })
  await page.goto(pathToFileURL(path.resolve(__dirname, '../playground/index.html')).href)
  const click = selector => page.locator(selector).click()
  const due = () => page.locator('#due').textContent()
  const fits = async () => assert.ok(await page.locator('dialog[open]').evaluate(el =>
    el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth))
  assert.equal(await due(), '¥9.00')
  await click('#show-product')
  assert.equal(await page.locator('#scene').getAttribute('src'), width <= 550 ? 'media/ticket.webp' : 'media/approved.webp')
  assert.equal(await page.locator('#scenes button').count(), 6)
  for (const button of await page.locator('#scenes button').all()) {
    await button.click()
    await page.locator('#scene').evaluate(img => img.decode())
    assert.equal(await page.locator('#scene').getAttribute('src'), await page.locator('#original-image').getAttribute('href'))
    await fits()
  }
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.locator('#scene').getAttribute('src'), 'media/approved.webp')
  await click('#inquire')
  await fits()
  assert.match(await page.locator('#feishu').getAttribute('href'), /^https:\/\/www\.feishu\.cn\/invitation\//)
  await page.locator('#business img').evaluate(img => img.decode())
  await page.keyboard.press('Escape')
  await click('#contact')
  await click('#business .dismiss')
  await click('#show-java')
  await fits()
  await click('#copy')
  assert.equal(await page.evaluate(() => window.copied), await page.locator('#example').inputValue())
  await page.evaluate(() => { window.denyCopy = true })
  await click('#copy')
  assert.ok(await page.locator('#example').evaluate(el => el.selectionStart === 0 && el.selectionEnd === el.value.length))
  await page.keyboard.press('Escape')
  await click('#reverse')
  assert.match(await page.locator('#order').textContent(), /苏打饼 → 气泡水/)
  assert.equal(await due(), '¥9.00')
  await click('#checkout')
  await page.keyboard.press('Escape')
  await click('#checkout')
  await click('#next')
  assert.equal(await due(), '¥0.00')
  await click('[data-add="1"]')
  await click('[data-add="0"]')
  await click('.item:first-child .stepper button:first-child')
  assert.equal(await due(), '¥8.00')
  await click('#reset')
  assert.equal(await due(), '¥9.00')

  const checked = await page.evaluate(() => {
    const $ = s => document.querySelector(s)
    const cents = node => Number(node.textContent.replace(/[¥.]/g, ''))
    let tested = 0
    for (let a = 0; a <= 3; a++) {
      for (let b = 0; b <= 3; b++) {
        $('#clear').click()
        for (let i = 0; i < b; i++) $('[data-add="1"]').click()
        for (let i = 0; i < a; i++) $('[data-add="0"]').click()
        for (const mode of ['regular', 'half', 'fixed']) {
          $(`[data-mode="${mode}"]`).click()
          const expected = prices[`${a}:${b}`][mode]
          function check(condition, source) {
            if (!condition) throw Error(`${a}:${b} ${mode} ${source}`)
          }
          check($('#checkout').disabled === (a + b === 0), 'empty')
          check($('[data-add="0"]').disabled === (a === 3), 'drink limit')
          check($('[data-add="1"]').disabled === (b === 3), 'biscuit limit')
          check(cents($('#due')) === expected, 'due')
          $('#show-java').click()
          const code = $('#example').value
          check(code.endsWith(`// ${(expected / 100).toFixed(2)}`), 'Java expected price')
          check(code.includes('everySecondHalfOff()') === (mode === 'half'), 'Java half')
          check(code.includes('everySecondFor("1.00")') === (mode === 'fixed'), 'Java fixed')
          check(code.includes(`cart.add("青柚气泡水", "8.00", ${a})`) === !!a, 'Java drink count')
          check(code.includes(`cart.add("海盐苏打饼", "6.00", ${b})`) === !!b, 'Java biscuit count')
          $('#java .dismiss').click()
          const units = Array.from(document.querySelectorAll('#units b'))
          check(units.length === a + b && units.reduce((sum, el) => sum + cents(el), 0) === expected, 'unit prices')
          $('#reverse').click()
          check(cents($('#due')) === expected, 'scan order')
          check(document.documentElement.scrollWidth <= innerWidth, 'horizontal overflow')
          if (a + b) {
            $('#checkout').click()
            $('#checkout').click()
            check(cents($('#receipt .line:last-child b')) === expected, 'receipt')
            $('#edit').click()
          }
          tested++
        }
      }
    }
    return tested
  })
  assert.equal(checked, 48)
  assert.deepEqual(errors, [])
  console.log(`${width}px: ${checked} offline cases passed`)
  await page.close()
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    await Promise.all([320, 390, 860, 1280].map(width => verify(browser, width)))
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
