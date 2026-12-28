import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
import {storage,localServer} from '../server.mjs'

const {chromium,webkit}=await import(process.env.PLAYWRIGHT_PATH?pathToFileURL(process.env.PLAYWRIGHT_PATH):'playwright-core')
for(const [engine,channel,width] of [[chromium,'chrome',1440],[webkit,undefined,390],[chromium,'msedge',768],[chromium,'chrome',320]]){
  const db=storage(':memory:',{accounts:true}),server=localServer(db)
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const base='http://127.0.0.1:'+server.address().port
  const browser=await engine.launch({channel,headless:true})
  const page=await browser.newPage({viewport:{width,height:width<400?820:950},hasTouch:width<800})
  const errors=[]
  page.setDefaultTimeout(14000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(new URL(r.url()).origin!==base)errors.push('Unexpected origin')})
  const button=name=>page.getByRole('button',{name,exact:true})
  const field=name=>page.locator('[name="'+name+'"]')
  const quote=page.locator('.seat-quote strong')
  const layout=async where=>{
    const overloaded=await page.evaluate(()=>{
      const results=[]
      if(document.documentElement.scrollWidth>innerWidth+1)results.push('document')
      for(const el of document.querySelectorAll('form,fieldset,dialog[open],.seat-fields,.seat-quote,form button,form select,.firm')){
        if(el.scrollWidth>el.clientWidth+1)results.push(el.className||el.nodeName)
      }
      return results
    })
    assert.deepEqual(overloaded,[],where+' at '+width)
    if(process.env.CCP_SCREENSHOTS&&['setup','settings'].includes(where))
      await page.screenshot({path:join(process.env.CCP_SCREENSHOTS,'practice-'+where+'-'+width+'.png'),fullPage:true})
  }
  try{
    const pass=randomBytes(25).toString('hex')
    const code=db.auth.bootstrap()
    await page.goto(base)
    await page.getByRole('heading',{name:'Set up your practice'}).waitFor()
    assert.equal(await page.evaluate(()=>document.activeElement.tagName),'H1')
    await layout('setup')
    await field('firm').fill('Birch & Wren')
    await field('administrator').fill('Jamie L. Rivers')
    await field('plan').selectOption('enterprise')
    assert.equal(await field('seats').inputValue(),'11')
    for(const [seats,plan,monthly,annual] of [[1,'essentials','$199.99','$2,399.88'],[3,'essentials','$199.99','$2,399.88'],
      [4,'professional','$349.99','$4,199.88'],[10,'professional','$349.99','$4,199.88'],[11,'enterprise','$500.00','$6,000.00']]){
      await field('seats').fill(String(seats))
      assert.equal(await field('plan').inputValue(),plan)
      await page.getByRole('radio',{name:'Monthly'}).check()
      assert.equal(await quote.innerText(),monthly)
      await page.getByRole('radio',{name:'Annual'}).check()
      assert.equal(await quote.innerText(),annual)
    }
    await field('seats').fill('0')
    assert.equal(await quote.innerText(),'Check seats')
    await field('seats').fill('2')
    await field('firm').fill('Bad <name>')
    await button('Continue').click()
    await page.getByRole('alert').filter({hasText:'two letters'}).waitFor()
    await field('firm').fill('Birch & Wren')
    await button('Continue').click()
    await button('Back to practice details').click()
    assert.equal(await field('administrator').inputValue(),'Jamie L. Rivers')
    assert.equal(await quote.innerText(),'$2,399.88')
    await button('Continue').click()
    assert.match(await page.locator('#firm-plan').innerText(),/Essentials · 2 seats · \$2,399\.88/)
    await layout('account')
    await field('code').fill('  '+code+' ')
    await field('handle').fill('firstpartner')
    await field('password').fill(pass)
    await button('Create local account').click()
    await page.locator('.stats').waitFor()
    assert.equal(await page.locator('.firm').textContent(),'Birch & Wren')
    assert.ok((await page.locator('.profile').textContent()).includes('Jamie L. Rivers'))
    await button('Preview profile').click()
    await button('Practice & seats').click()
    const save=button('Save practice settings')
    await save.waitFor()
    await layout('settings')
    await field('confirm').check()
    await field('firm').fill('Fictional Cedar Partners')
    assert.ok(!await field('confirm').isChecked())
    await field('seats').fill('12')
    assert.equal(await quote.innerText(),'$6,000.00')
    await field('confirm').check()
    await save.click()
    await page.locator('.row.seat').nth(11).waitFor()
    assert.equal(await page.locator('.row.seat').count(),12)
    assert.equal(await page.locator('.firm').textContent(),'Fictional Cedar Partners')
    assert.match(await page.locator('main').innerText(),/Enterprise · Annual/)
    await layout('saved')
    await button('Preview profile').click()
    await button('Practice & seats').click()
    await field('seats').fill('3')
    await page.getByRole('radio',{name:'Monthly'}).check()
    await field('confirm').check()
    await save.click()
    await page.getByText('Essentials · Monthly',{exact:true}).waitFor()
    assert.equal(await page.locator('.row.seat').count(),3)
    assert.match(await page.locator('main').innerText(),/Updated practice and seats/)
    assert.deepEqual(errors,[])
    console.log('PASS',channel||engine.name(),width,'setup, keyboard focus, 6 prices, boundaries, recovery, customized practice, resize 2 → 12 → 3, audit, layout and loopback only')
  }finally{await browser.close();server.close();db.close()}
}
