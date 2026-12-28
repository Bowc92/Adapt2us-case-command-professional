// Synthetic input only. The public sample never submits a firm or file to a server.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {localServer,storage} from '../server.mjs'
import {demoSession} from '../web/sample.mjs'

const lib=await import(process.env.PLAYWRIGHT_PATH?pathToFileURL(process.env.PLAYWRIGHT_PATH):'playwright-core')
const browserName=process.env.CCP_BROWSER||'chrome'
const remote=process.argv[2]
if(remote&&remote!=='https://ccp.adapt2us.com/') throw Error('Unexpected preview host')
const screenshots=process.env.CCP_SCREENSHOTS
if(screenshots) await mkdir(screenshots,{recursive:true})
const browser=browserName==='webkit'?await lib.webkit.launch({headless:true}):
  await lib.chromium.launch({headless:true,channel:browserName})
const marker='Generated contents for local comparison'
const sample={name:'not-sent.txt',mimeType:'text/plain',buffer:Buffer.from(marker)}
const sha=createHash('sha256').update(sample.buffer).digest('hex')
async function run(width,sqlite=false) {
  const db=sqlite?storage(':memory:'):null
  const server=remote?null:localServer(db,demoSession())
  if(server)await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const base=remote||'http://127.0.0.1:'+server.address().port+'/'
  const page=await browser.newPage({viewport:{width,height:840},hasTouch:width<800,acceptDownloads:true})
  const errors=[],requests=[]
  page.setDefaultTimeout(16000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  page.on('request',r=>requests.push([r.method(),r.url(),r.postData()]))
  const find=s=>page.locator(s)
  const byAction=k=>find('[data-action="'+k+'"]:visible')
  const click=k=>byAction(k).first().click()
  const field=name=>find('dialog [name="'+name+'"]')
  const submit=async()=>{
    await find('dialog button[type=submit]').click()
    await find('dialog').waitFor({state:'hidden'})
  }
  const fits=async label=>{
    const dims=await page.evaluate(()=>{
      const doc=document.documentElement
      return [doc.scrollWidth<=innerWidth,...[...document.querySelectorAll('dialog[open],.evidence,.evidence-filters,.evidence-list button')].map(el=>el.scrollWidth<=el.clientWidth+1)]
    })
    assert.ok(dims.every(Boolean),label+' page or component overflow at '+width)
    if(screenshots)await page.screenshot({path:join(screenshots,[browserName,width,label].join('-')+'.png'),fullPage:true})
  }
  const openMatter=async()=>{
    await find('main [data-action=matter][data-id=sample-0]').first().click()
    await find('.tabs [data-id=Evidence]').click()
    await find('.evidence-list').waitFor()
  }
  const changeUser=async id=>{
    await click('profile')
    await find('dialog [data-action=persona][data-id='+id+']').click()
    await find('dialog').waitFor({state:'hidden'})
  }
  const download=async format=>{
    await click('evidence-index')
    assert.doesNotMatch(await find('dialog').innerText(),/Private memo|not-sent|Fictional custodian|Private reason|Interview notes|Schedule change email/)
    await field('format').selectOption(format)
    await field('confirmed').check()
    await fits('index')
    const [file]=await Promise.all([page.waitForEvent('download'),submit()])
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'evidence-index')
    assert.equal(file.suggestedFilename(),'CC-1010-sample-index.'+format)
    const data=await readFile(await file.path(),'utf8')
    assert.ok(!data.includes(sha))
    assert.doesNotMatch(data,/Private memo|not-sent|Fictional custodian|Private reason|Interview notes|Schedule change email|Jordan Hayes|Earlier title/)
    return data
  }
  try {
    await page.goto(base,{waitUntil:'networkidle'})
    if(remote&&new URL(page.url()).origin!==new URL(remote).origin)throw Error('Access is gated. Run the fictional sample locally instead.')
    await find('.stats').waitFor()
    requests.length=0
    if(!sqlite)await changeUser('sk')
    await openMatter()
    await fits('timeline')
    assert.equal(await byAction('evidence-view').count(),3)
    await find('#evidence-status').selectOption('Withheld')
    assert.equal(await byAction('evidence-view').count(),1)
    await find('#evidence-search').fill('no such item')
    assert.equal(await byAction('evidence-view').count(),0)
    await find('#evidence-search').fill('')
    await find('#evidence-status').selectOption('All')
    await click('evidence-add')
    await field('title').fill('Earlier title')
    await field('day').fill('2018-02-17')
    await field('description').fill('Approved description')
    await field('source').fill('Fictional custodian')
    await field('notes').fill('Private memo')
    await find('#evidence-file').setInputFiles({...sample,buffer:Buffer.alloc(0)})
    await find('dialog button[type=submit]').click()
    await find('dialog .error').filter({hasText:'nonempty'}).waitFor()
    await find('#evidence-file').setInputFiles(sample)
    await fits('add')
    await submit()
    assert.equal(await byAction('evidence-view').count(),4)
    const item=byAction('evidence-view').filter({hasText:'E-004'})
    assert.ok(await item.evaluate(el=>el===document.activeElement))
    await item.click()
    await find('dialog code').filter({hasText:sha}).waitFor()
    await find('#compare-file').setInputFiles(sample)
    await find('#comparison').filter({hasText:'matches.'}).waitFor()
    await find('#compare-file').setInputFiles({...sample,buffer:Buffer.from('other')})
    await find('#comparison').filter({hasText:'does not match'}).waitFor()
    if(!sqlite) {
      assert.equal(await byAction('evidence-approve').count(),0)
      assert.equal(await byAction('evidence-index').count(),0)
    }
    await fits('detail')
    await click('evidence-edit')
    await field('title').fill('Corrected <em>entry</em>')
    await field('reason').fill('Private reason')
    await submit()
    assert.ok(await item.evaluate(el=>el===document.activeElement))
    assert.equal(await find('main em').count(),0)
    if(!sqlite) {
      await changeUser('am')
      await click('alerts')
      await find('dialog [data-action=openRegister]').first().click()
    }
    await item.click()
    await find('dialog summary').click()
    assert.match(await find('dialog').innerText(),/Earlier title/)
    await click('evidence-approve')
    await field('reason').fill('Private reason')
    await field('confirmed').check()
    await fits('review')
    await submit()
    assert.ok(await item.evaluate(el=>el===document.activeElement))
    await find('#evidence-search').fill('Corrected')
    assert.equal(await byAction('evidence-view').count(),1)
    const json=JSON.parse(await download('json'))
    assert.deepEqual(json.entries.map(e=>e.number),['E-004','E-001'])
    assert.equal(json.entries[0].title,'Corrected <em>entry</em>')
    await find('#evidence-status').selectOption('Approved')
    await item.click()
    assert.equal(await byAction('evidence-edit').count(),0)
    await click('evidence-hold')
    await field('reason').fill('Withhold for now')
    await field('confirmed').check()
    await submit()
    assert.ok(await find('#evidence-search').evaluate(el=>el===document.activeElement))
    assert.equal(await item.count(),0)
    const text=await download('txt')
    assert.match(text,/Shift roster/)
    assert.doesNotMatch(text,/Corrected|E-004/)
    if(!sqlite) {
      await changeUser('rd')
      await find('main [data-action=matter][data-id=sample-0]').first().click()
      assert.equal(await find('.tabs [data-id=Evidence]').count(),0)
      await find('.tabs [data-id=Activity]').click()
      assert.doesNotMatch(await find('main').innerText(),/Corrected|E-004|Withhold|evidence/i)
    }
    for(const [method,url,body] of requests) {
      const path=new URL(url)
      assert.equal(path.origin,new URL(base).origin)
      if(sqlite&&method==='POST'&&path.pathname==='/api/v1/workspace'){
        assert.ok(!body.includes(sample.name)&&!body.includes(marker)&&!body.includes(sample.buffer.toString('base64')))
      }else{
        assert.equal(method,'GET')
        assert.ok(['/mark.svg','/favicon.ico','/adapt2us-192.png'].includes(path.pathname)&&!path.search,'Unexpected traffic during edits')
      }
    }
    await page.reload()
    await find('.stats').waitFor()
    await openMatter()
    assert.equal(await byAction('evidence-view').count(),sqlite?4:3)
    assert.deepEqual(errors,[])
    console.log('PASS',browserName,width,sqlite?'SQLite':remote?'live fictional sample':'static sample','review, comparison, correction, downloads, revocation, reload')
  } catch(e) {
    console.error(width,errors,await find('dialog .error').allTextContents())
    throw e
  } finally {await page.close();server?.close();db?.close()}
}
try {
  for(const width of [1440,768,390,320])await run(width)
  if(!remote)await run(1280,true)
} finally {await browser.close()}
