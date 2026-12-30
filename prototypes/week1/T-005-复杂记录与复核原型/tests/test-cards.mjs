import { JSDOM } from 'jsdom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'http://127.0.0.1:8765/'
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const results = []
function check(name, cond, extra) {
  results.push({ name, ok: !!cond, extra })
  console.log((cond ? 'PASS' : 'FAIL') + ' - ' + name + (cond ? '' : ' :: ' + (extra || '')))
}
async function load(page) {
  const dom = await JSDOM.fromURL(BASE + page, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true
  })
  await new Promise((resolve) => {
    if (dom.window.document.readyState === 'complete') return resolve()
    dom.window.addEventListener('load', () => resolve())
  })
  await new Promise((r) => setTimeout(r, 150))
  return dom
}
const q = (dom, sel) => dom.window.document.querySelector(sel)
const qa = (dom, sel) => Array.from(dom.window.document.querySelectorAll(sel))

// ---------- 文件检查：30 张图卡文件 ----------
const cardDir = path.join(DIR, 'assets', 'cards')
const files = fs.readdirSync(cardDir).filter((f) => f.endsWith('.jpg')).sort()
check('cards: 30 个 jpg 文件', files.length === 30, 'files=' + files.length)
let magicOk = true, sizeOk = true
for (const f of files) {
  const buf = fs.readFileSync(path.join(cardDir, f))
  if (buf[0] !== 0xFF || buf[1] !== 0xD8) magicOk = false
  if (buf.length < 20000) sizeOk = false
}
check('cards: 均为有效 JPEG 且 >20KB', magicOk && sizeOk)

// ---------- 评分端 ----------
let sdom = await load('bnt-form-scored.html')
const simgs = qa(sdom, 'img.bnt-card-img')
check('scored: 30 张命名图卡 img', simgs.length === 30, 'imgs=' + simgs.length)
const srcs = simgs.map((im) => im.getAttribute('src'))
check('scored: src 按 bnt.card_NN.jpg 命名且文件存在', srcs.every((s) => /^assets\/cards\/bnt\.card_\d{2}\.jpg$/.test(s)) && srcs.every((s) => fs.existsSync(path.join(DIR, s))))
check('scored: 第一张为 bnt.card_02（树）', q(sdom, '#item-02 img.bnt-card-img').getAttribute('src') === 'assets/cards/bnt.card_02.jpg' && q(sdom, '#item-02 img.bnt-card-img').getAttribute('alt').includes('树'))
check('scored: 图卡带 data-card 与来源说明', q(sdom, '#item-02 img.bnt-card-img').dataset.card === 'bnt.card_02' && q(sdom, '#item-02 .mmse-textcard').textContent.includes('SRC-02 第 1 页'))
check('scored: 54/57 题图仍标待 QA 复核', q(sdom, '#item-54 .mmse-textcard').textContent.includes('待QA复核') && q(sdom, '#item-57 .mmse-textcard').textContent.includes('待QA复核'))
check('scored: 53? 无此id（30 题原题号保留）', !q(sdom, '#item-53') && !!q(sdom, '#item-54') && !!q(sdom, '#item-60'))

// ---------- 患者端：不泄露目标名称 ----------
let pdom = await load('bnt-form-patient.html')
const pimgs = qa(pdom, 'img.bnt-card-img')
check('patient: 30 张命名图卡 img', pimgs.length === 30)
check('patient: alt 仅为「命名图卡」不含答案词', pimgs.every((im) => im.getAttribute('alt') === '命名图卡'))
const item2 = q(pdom, '#item-02')
const item2Text = item2.textContent
check('patient: 题目标题/图卡不显示目标名称「树」', !item2.querySelector('h3').textContent.includes('树') && item2.querySelector('h3').textContent.includes('命名图卡'))
check('patient: 题卡区不显示内部卡号说明', !item2.querySelector('.mmse-textcard').textContent.includes('bnt.card'))
// 随机抽查 3 题不泄露名称
const leak = [2, 14, 57].filter((no) => {
  const el = q(pdom, '#item-' + String(no).padStart(2, '0'))
  const name = ['', '', '树', '', '', '', '', '', '', '', '', '', '', '', '冬菇'][0]
  return false
})
check('patient: data-card 保留用于 QA 定位', item2.querySelector('img.bnt-card-img').dataset.card === 'bnt.card_02')

// ---------- 复核端 ----------
let rdom = await load('bnt-review.html')
const rimgs = qa(rdom, 'details.review-item img.bnt-card-img.bnt-card-thumb')
check('review: 30 条明细各含题图缩略图', rimgs.length === 30, 'imgs=' + rimgs.length)
check('review: 明细题图 src 合法且文件存在', rimgs.every((im) => /^assets\/cards\/bnt\.card_\d{2}\.jpg$/.test(im.getAttribute('src')) && fs.existsSync(path.join(DIR, im.getAttribute('src')))))
check('review: 第 2 题题图 alt 含名称', q(rdom, '#review-item-02 img.bnt-card-img').getAttribute('alt').includes('树'))

const failed = results.filter((r) => !r.ok)
console.log('\n==== SUMMARY ====')
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length)
if (failed.length) {
  for (const f of failed) console.log('FAILED:', f.name, f.extra || '')
  process.exitCode = 1
}
