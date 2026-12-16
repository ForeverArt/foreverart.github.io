// Run from this directory. The browser and media files are external to the SPA.
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { clips } = require('./clips.json')
const dir = process.argv[2]
const target = process.env.SPIN_URL || 'https://app.foreverart.vip/spin-tracker'
const cached = process.argv.includes('--from-logs')

async function analyze(browser, file) {
  const page = await browser.newPage()
  const errors = []
  try {
    page.on('pageerror', e => errors.push(e.message))
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()) })
    await page.route('**/*', route => ['GET','HEAD'].includes(route.request().method()) ? route.continue() : route.abort())
    await page.goto(target)
    const assets = await page.locator('script[src]').evaluateAll(nodes => nodes.map(n => n.src))
    await page.getByLabel('选择本地视频').setInputFiles(file)
    await page.locator('.st-position').waitFor()
    await page.locator('.st-video-action select').selectOption('auto')
    await page.getByRole('button', {name:'逐帧分析',exact:true}).click()
    await page.locator('.st-analysis-result, .st-segment [role=alert]').first().waitFor({timeout:720000})
    await page.getByRole('button', {name:'加入训练记录',exact:true}).click()
    const session = await page.evaluate(() => JSON.parse(localStorage.getItem('spin-history-v1'))[0])
    return { assets, session, errors }
  } finally { await page.close() }
}

function score(clip, run) {
  const { session, errors, assets } = run
  assert.deepEqual(errors, [])
  assert.equal(session.stretch, 1)
  assert.equal(session.plan.action, 'auto')
  const [, processed, indexed, detected] = session.note.match(/解码 (\d+)\/(\d+) 帧 · 肩髋可见 (\d+) 帧/).map(Number)
  assert.equal(indexed, clip.frames)
  assert.equal(processed, indexed)
  const groups = []
  const turns = session.turns.map((t, i) => {
    if (session.turns[i-1]?.end !== t.start) groups.push(0)
    groups[groups.length-1]++
    return { startMs:Math.round(t.start), endMs:Math.round(t.end), rpm:+t.rpm.toFixed(1), shape:t.form?.shape ?? 'unknown', foot:t.form?.foot ?? 'unknown', evidence:t.evidence, basis:t.form?.basis }
  })
  const windows = clip.windows.map(({marks, label}) => {
    assert(marks.length >= 2 && marks.every((f,i) => f>=0 && f<clip.frames && (!i || f>marks[i-1])))
    const first = marks[0], last = marks.at(-1)
    const expected = marks.length-1
    // A falling shoulder edge can occur at a different phase from the manual anchor.
    const inside = turns.filter(t => {
      const middle = (t.startMs+t.endMs)*clip.fps/2000
      return middle>=first && middle<last
    })
    const observed = inside.length
    const rpm = 60*clip.fps*expected/(last-first)
    const detectedRpm = observed ? 60000*observed / inside.reduce((n,t) => n+t.endMs-t.startMs,0) : null
    const confirmed = inside.filter(t=>!t.evidence || t.evidence.corroborated)
    const verifiedRpm = confirmed.length ? 60000*confirmed.length / confirmed.reduce((n,t)=>n+t.endMs-t.startMs,0) : null
    return {label,first,last,expected,observed,confirmed:confirmed.length,referenceRpm:+rpm.toFixed(1),reportedRpm:detectedRpm === null ? null : +detectedRpm.toFixed(1),verifiedRpm:verifiedRpm===null?null:+verifiedRpm.toFixed(1)}
  })
  const unexpected = turns.filter(t => clip.negative?.some(([a,b]) => t.startMs*clip.fps/1000>=a && t.endMs*clip.fps/1000<=b))
  return {file:clip.file, assets, processed, detected, groups, windows, negativeHits:unexpected.length, turns}
}

async function main() {
  assert(dir, 'Usage: node evaluate.cjs MEDIA_DIRECTORY [--from-logs]')
  const browser = cached ? null : await require('playwright').chromium.launch({args:['--enable-unsafe-swiftshader']})
  try {
    const reports = []
    for (const clip of clips) {
      const file = path.resolve(dir,clip.file)
      assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),clip.sha256,clip.file)
      const run = cached ? JSON.parse(fs.readFileSync(path.join(dir,path.parse(file).name+'.json'),'utf8')) : await analyze(browser,file)
      reports.push(score(clip,run))
    }
    const total = (rows,fn) => rows.reduce((n,v)=>n+fn(v),0)
    const windows = reports.flatMap(r=>r.windows)
    const summary = {
      clips:reports.length, frames:total(reports,r=>r.processed), visible:total(reports,r=>r.detected),
      fullClipTurns:total(reports,r=>r.turns.length), referenceWindows:windows.length,
      referenceTurns:total(windows,w=>w.expected), windowTurns:total(windows,w=>w.observed),
      confirmed:total(windows,w=>w.confirmed), absoluteCountError:total(windows,w=>Math.abs(w.expected-w.confirmed)),
      speedCoverage:windows.filter(w=>w.reportedRpm!==null).length,
      negativeHits:total(reports,r=>r.negativeHits), classified:total(reports,r=>r.turns.filter(t=>t.shape!=='unknown').length),
    }
    console.table(reports.flatMap(r=>r.windows.map(w=>({file:r.file,first:w.first,last:w.last,expected:w.expected,observed:w.observed,rpm:w.referenceRpm,reported:w.reportedRpm}))))
    console.log(summary)
    const output = process.env.SPIN_RESULT || path.join(dir,'results.json')
    fs.writeFileSync(output,JSON.stringify({target,summary,reports},null,2)+'\n')
  } finally { await browser?.close() }
}
module.exports = { score }
if (require.main === module) main().catch(e=>{console.error(e);process.exitCode=1})
