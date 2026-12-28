import {pathToFileURL} from 'node:url'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
import {storage,localServer} from '../server.mjs'
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_PATH?pathToFileURL(process.env.PLAYWRIGHT_PATH):'playwright-core')
const secret=()=>randomBytes(22).toString('hex')
for(const [engine,channel,width] of [[chromium,'chrome',1360],[webkit,undefined,390],[chromium,'msedge',320]]){
  const db=storage(':memory:',{accounts:true}),server=localServer(db)
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const base='http://127.0.0.1:'+server.address().port
  const browser=await engine.launch({channel,headless:true})
  const errors=[],pass=secret(),next=secret()
  const fresh=async()=>{
    const page=await browser.newPage({viewport:{width,height:810},hasTouch:width<800})
    page.setDefaultTimeout(14500)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(new URL(r.url()).origin!==base)errors.push('Unexpected origin')})
    await page.goto(base)
    return page
  }
  async function signIn(page,password,ok=true) {
    await page.locator('.login [name=handle]').fill('owner')
    await page.locator('.login [name=password]').fill(password)
    await page.locator('.login .primary').click()
    if(ok) await page.locator('.stats').waitFor()
    else await page.locator('.login .error').filter({hasText:'Check your username'}).waitFor()
  }
  const fits=async page=>assert.ok(await page.evaluate(()=>{
    const box=document.querySelector('dialog')
    return document.documentElement.scrollWidth<=innerWidth&&box.scrollWidth<=box.clientWidth+1
  }))
  try{
    const first=await fresh()
    await first.getByRole('button',{name:'Continue'}).click()
    await first.locator('[name=code]').fill(db.auth.bootstrap())
    await signIn(first,pass)
    const second=await fresh()
    await signIn(second,pass)
    const get=s=>first.locator('dialog '+s)
    async function settings(){
      await first.locator('[data-action=profile]').click()
      await get('#local-settings').click()
      await get('#local-change').waitFor()
      await fits(first)
    }
    await settings()
    assert.equal(await get('#local-user').innerText(),'owner')
    assert.match(await get('#session-state').innerText(),/1 other active/)
    await get('#local-revoke').click()
    await get('[name=confirm]').check()
    await get('[type=submit]').click()
    await get('#session-state').filter({hasText:'Other sessions ended'}).waitFor()
    await second.locator('.login').waitFor()
    assert.equal(await get('#local-revoke').count(),0)
    await get('details summary').click()
    assert.match(await get('#account-events').innerText(),/Signed out other sessions/)
    await fits(first)
    await first.keyboard.press('Escape')
    await signIn(second,pass)
    await settings()
    await get('#local-change').click()
    await fits(first)
    const field=k=>get('[name="'+k+'"]')
    await field('password').fill(secret())
    await field('nextPassword').fill(next)
    await field('repeat').fill(secret())
    await field('confirm').check()
    await get('[type=submit]').click()
    await get('.error').filter({hasText:'must match'}).waitFor()
    await field('repeat').fill(next)
    await get('[type=submit]').click()
    await get('.error').filter({hasText:'current test passphrase'}).waitFor()
    assert.equal(await field('password').inputValue(),'')
    await field('password').fill(pass)
    await get('[type=submit]').click()
    await first.locator('.login [role=status]').filter({hasText:'All sessions ended'}).waitFor()
    await second.locator('.login').waitFor()
    await signIn(first,pass,false)
    await signIn(first,next)
    await settings()
    await get('details summary').click()
    assert.match(await get('#account-events').innerText(),/Changed test passphrase/)
    assert.deepEqual(errors,[])
    console.log('PASS',channel||engine.name(),width,'two separate sessions, sign out others, mismatch, change and sign back in, history and layout')
  }finally{await browser.close();server.close();db.close()}
}
