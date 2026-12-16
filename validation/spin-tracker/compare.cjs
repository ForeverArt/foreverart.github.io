// Paired test: both engines see the exact same model outputs and timestamps.
// Frames and landmarks stay in the supplied scratch directory, never the report.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {createRequire} = require('node:module')
const {pathToFileURL} = require('node:url')
const assert = require('node:assert/strict')
const {clips} = require('./clips.json')
const {score} = require('./evaluate.cjs')
const root = path.resolve(__dirname,'../../web')
const web = createRequire(path.join(root,'package.json'))
const stride = Number(process.env.SPIN_STRIDE ?? 1)
assert(Number.isSafeInteger(stride) && stride>=1)

async function compare(dir) {
  const {createServer} = await import(pathToFileURL(web.resolve('vite/package.json').replace(/package.json$/, 'dist/node/index.js')).href)
  const server = await createServer({root,logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
  const load = mod => server.ssrLoadModule(`/src/apps/spin-tracker/${mod}.ts`)
  try {
    const {TurnDetector,observe} = await load('features/turns')
    const {SpinEngine} = await load('pipeline/spinEngine')
    const rows = []
    for (const clip of clips) {
      const {file,fps,frames} = clip
      const hash = createHash('sha256').update(fs.readFileSync(path.join(dir,file))).digest('hex')
      assert.equal(hash,clip.sha256,file)
      const cache = fs.readFileSync(path.join(dir,path.parse(file).name+'.obs'))
      const {out,width,height,aspect} = JSON.parse(cache)
      assert.equal(out.length,frames)
      const old = new TurnDetector(), engine = new SpinEngine()
      const baseline=[], next=[]
      let visible=0
      for (const [i,[t,p,gray]] of out.entries()) {
        const image = {width,height,data:Buffer.from(gray,'base64')}
        if (i%stride) { engine.pushImage(t,image); continue }
        const obs=observe(p,aspect)
        if (obs) visible++
        const turn=old.push(t,obs)
        if(turn) baseline.push(turn)
        next.push(...engine.push(t,p,aspect,image,obs))
      }
      function measure(turns) {
        const note = `解码 ${frames}/${frames} 帧 · 肩髋可见 ${visible} 帧`
        const report = score(clip,{errors:[],session:{turns,stretch:1,plan:{action:'auto'},note}})
        return {groups:report.groups,negativeHits:report.negativeHits,windows:report.windows.map(w=>({
          start:w.first,end:w.last,reference:w.expected,rpm:w.referenceRpm,raw:w.observed,confirmed:w.confirmed,estimate:w.verifiedRpm
        }))}
      }
      rows.push({file,fps,frames,poseFrames:Math.ceil(frames/stride),visible,observationSHA256:createHash('sha256').update(cache).digest('hex'),before:measure(baseline),after:measure(next)})
    }
    function totals(key) {
      const windows = rows.flatMap(r=>r[key].windows)
      const speeds = windows.filter(w=>w.estimate!==null)
      const sum = (list,fn)=>list.reduce((n,w)=>n+fn(w),0)
      return {
        windows:windows.length,reference:sum(windows,w=>w.reference),raw:sum(windows,w=>w.raw),confirmed:sum(windows,w=>w.confirmed),
        absCountError:sum(windows,w=>Math.abs(w.reference-w.confirmed)),
        withinOne:windows.filter(w=>Math.abs(w.reference-w.confirmed)<=1).length,
        speedWindows:speeds.length,
        meanRelativeSpeedErrorPct:speeds.length ? +(sum(speeds,w=>Math.abs(w.estimate/w.rpm-1))*100/speeds.length).toFixed(1) : null,
        negativeHits:sum(rows,r=>r[key].negativeHits),
      }
    }
    const summary={before:totals('before'),after:totals('after')}
    console.table(summary)
    fs.writeFileSync(process.env.SPIN_RESULT||path.join(dir,`comparison-${stride}.json`),JSON.stringify({stride,summary,rows},null,2)+'\n')
  } finally { await server.close() }
}
compare(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1})
