// Local validation only: sample the very same decoded canvases passed to the provider.
const { chromium } = require('playwright')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { clips } = require('./clips.json')

async function capture(browser, url, dir, item) {
  const file = path.resolve(dir,item.file)
  assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),item.sha256)
  const dest = path.resolve(dir,path.parse(file).name+'.obs')
  if (fs.existsSync(dest)) throw new Error('Observation already exists: '+dest)
  const page = await browser.newPage()
  try {
    // Expose private decoder to this one test page, not to the shipped bundle.
    await page.route('**/offline/videoFrames.ts*',async route=>{
      const response=await route.fetch()
      await route.fulfill({response,body:await response.text()+'\nexport { frames, MediaPipePoseProvider };'})
    })
    await page.goto(url)
    await page.evaluate(()=>{
      const input=document.createElement('input')
      input.type='file'; input.id='source'; document.body.appendChild(input)
    })
    await page.locator('#source').setInputFiles(file)
    const data=await page.evaluate(async()=>{
      const {frames,openVideo,MediaPipePoseProvider}=await import('/src/apps/spin-tracker/offline/videoFrames.ts')
      const {makeSampler}=await import('/src/apps/spin-tracker/features/visualPeriod.ts')
      const sample=makeSampler()
      const file=document.querySelector('#source').files[0], url=URL.createObjectURL(file)
      const controller=new AbortController(), signal=controller.signal
      const pose=new MediaPipePoseProvider({smoothLandmarks:false})
      try {
        const clip=await openVideo(file,signal)
        await pose.initialize()
        const aspect=clip.width/clip.height, out=[]
        let width, height
        for await (const {canvas,timestamp} of frames({clip,url,first:0,last:clip.times.length-1,signal})) {
          const t=(timestamp-clip.times[0])*1000
          const result=await pose.detect(canvas,{t})
          const image=sample(canvas,aspect)
          width=image.width; height=image.height
          out.push([t,result?.landmarks??null,btoa(String.fromCharCode(...image.data))])
        }
        return {width,height,aspect,out}
      } finally {
        controller.abort(); URL.revokeObjectURL(url); await pose.close()
      }
    })
    assert.equal(data.out.length,item.frames)
    fs.writeFileSync(dest,JSON.stringify(data),{flag:'wx'})
    console.log(item.file,data.out.length)
  } finally { await page.close() }
}

async function main() {
  const url=new URL(process.env.SPIN_URL)
  assert(['localhost','127.0.0.1','[::1]'].includes(url.hostname))
  const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
  try {
    for(const item of clips) await capture(browser,url.href,process.argv[2],item)
  } finally { await browser.close() }
}
main().catch(err=>{console.error(err);process.exitCode=1})
