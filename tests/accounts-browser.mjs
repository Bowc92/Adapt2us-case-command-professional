import {pathToFileURL} from 'node:url'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
import {localServer,storage} from '../server.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_PATH?pathToFileURL(process.env.PLAYWRIGHT_PATH):'playwright-core')
const db=storage(':memory:',{accounts:true})
const server=localServer(db)
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({channel:'chrome',headless:true})
const errors=[]
const pass=randomBytes(24).toString('hex')
async function signup(handle,code,width) {
  const p=await browser.newPage({viewport:{width,height:850}})
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(12000)
  await p.goto(base)
  await p.locator('.login .link').click()
  await p.locator('[name=code]').fill(code)
  await p.locator('[name=handle]').fill(handle)
  await p.locator('[name=password]').fill(pass)
  await p.locator('.login .primary').click()
  await p.locator('.stats').waitFor()
  return p
}
const click=(p,k)=>p.locator('[data-action="'+k+'"]:visible').first().click()
const submit=async p=>{
  await p.locator('dialog [type=submit]').click()
  await p.locator('dialog').waitFor({state:'hidden'})
}
try {
  const admin=await signup('admin',db.auth.bootstrap(),1380)
  await click(admin,'new')
  await admin.locator('dialog [name=title]').fill('Limited matter')
  await admin.locator('dialog [name=client]').fill('Example client')
  await submit(admin)
  await admin.locator('nav [data-id=team]').click()
  await click(admin,'invite')
  await admin.locator('[name=name]').fill('Test assistant')
  await admin.locator('dialog [type=submit]').click()
  const code=await admin.locator('#inviteCode').inputValue()
  await click(admin,'cancel')
  const staff=await signup('assistant',code,390)
  assert.equal(await staff.locator('main .record').count(),0)
  assert.equal(await staff.locator('nav [data-id=team]').count(),0)
  await admin.locator('.seat').filter({hasText:'Test assistant'}).locator('[data-action=release]').waitFor()
  await admin.locator('nav [data-id=overview]').click()
  await admin.locator('main .record').click()
  await admin.locator('[data-id=Team]').click()
  await click(admin,'grant')
  await admin.locator('[name=role]').selectOption('Staff')
  await submit(admin)
  await staff.locator('main .record').waitFor()
  assert.equal(await staff.locator('main .record').count(),1)
  await admin.locator('nav [data-id=team]').click()
  await click(admin,'release')
  await submit(admin)
  await staff.locator('.login').waitFor()
  assert.equal(await staff.getByText('Limited matter').count(),0)
  await click(admin,'profile')
  await click(admin,'logout')
  await admin.locator('.login').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS local owner and invited colleague in separate Chrome contexts, grant, release, logout')
} finally {await browser.close();server.close();db.close()}
