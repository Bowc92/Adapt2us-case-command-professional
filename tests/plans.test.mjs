import {test} from 'node:test'
import assert from 'node:assert/strict'
import {amount,catalog,included,range,price} from '../web/plans.mjs'
import {view,command} from '../web/workflow.mjs'
import {sample,demoSession} from '../web/sample.mjs'
import {storage} from '../server.mjs'
const mgr=demoSession()
function edit(f,action,values={},s=mgr) {
  return command(f,s,{action,version:f.office.version,...values})
}
function change(f,plan) {
  return edit(f,'plan',{plan,cycle:'Annual'})
}
test('USD price display and annual totals use integer cents',()=>{
  assert.equal(catalog.checkout,false)
  assert.deepEqual(catalog.plans.map(p=>price(amount(p,'Monthly'))),['$199.99','$349.99','$500.00'])
  assert.deepEqual(catalog.plans.map(p=>price(amount(p,'Annual'))),['$2,399.88','$4,199.88','$6,000.00'])
  assert.deepEqual(catalog.plans.map(range),['1–3 users','4–10 users','11+ users'])
  assert.equal(included('essentials','documents'),false)
  assert.equal(included('professional','documents'),true)
  assert.equal(included('professional','reports'),false)
  assert.equal(included('enterprise','reports'),true)
  assert.equal(included('other','calendar'),false)
})
test('user creation, seat allocation and matter grants are independent',()=>{
  const f=sample()
  const user={name:'Sample staff',position:'Paralegal'}
  assert.throws(()=>edit(f,'person',user,demoSession('jl')),{status:403})
  edit(f,'person',user)
  const id=f.people.at(-1).id,session=demoSession(id)
  assert.throws(()=>view(f,session),{status:403})
  const grant={action:'grant',matter:'sample-0',person:id,role:'Staff',version:1}
  assert.throws(()=>command(f,mgr,grant),{status:409})
  edit(f,'seat')
  const seat=f.office.seats.at(-1).id
  edit(f,'assign',{id:seat,person:id})
  assert.equal(view(f,session).matters.length,0)
  assert.equal(view(f,session).office,null)
  command(f,mgr,grant)
  assert.equal(view(f,session).matters.length,1)
  assert.throws(()=>edit(f,'assign',{id:seat,person:id}),{status:409})
  assert.throws(()=>edit(f,'removeSeat',{id:seat}),{status:409})
  edit(f,'release',{id:seat})
  assert.throws(()=>view(f,session),{status:403})
  assert.throws(()=>edit(f,'release',{id:'seat-am'}),{status:403})
  edit(f,'removeSeat',{id:seat})
  assert.equal(f.office.seats.length,4)
  assert.equal(f.office.audit.length,5)
})
test('sample limits, downgrade safeguards and document gates',()=>{
  const f=sample()
  for(let i=4;i<10;i++) edit(f,'seat')
  assert.throws(()=>edit(f,'seat'),{status:409})
  assert.throws(()=>change(f,'essentials'),{status:409})
  assert.equal(f.office.seats.length,10)
  edit(f,'release',{id:'seat-rd'})
  change(f,'essentials')
  assert.equal(f.office.seats.length,3)
  assert.throws(()=>edit(f,'seat'),{status:409})
  for(const action of ['draft','review','report']) assert.throws(()=>command(f,mgr,{action,matter:'sample-0',version:1}),{status:403})
  assert.equal(view(f,mgr).matters[0].documents.length,1)
  edit(f,'release',{id:'seat-sk'})
  edit(f,'removeSeat',{id:'seat-sk'})
  edit(f,'release',{id:'seat-jl'})
  edit(f,'removeSeat',{id:'seat-jl'})
  assert.equal(f.office.seats.length,1)
  change(f,'professional')
  assert.equal(f.office.seats.length,4)
  assert.equal(f.office.cycle,'Annual')
  const payload={action:'draft',title:'Draft',body:'Review',matter:'sample-0',version:1}
  command(f,mgr,payload)
  assert.throws(()=>command(f,mgr,{action:'report'}),{status:403})
  change(f,'enterprise')
  assert.equal(f.office.seats.length,11)
  edit(f,'seat')
  assert.equal(f.office.seats.length,12)
  const totals=command(f,mgr,{action:'report'})
  assert.equal(totals.pending,4)
  assert.equal(totals.minutes,480)
  assert.equal(totals.billable,450)
  assert.equal(JSON.stringify(totals).includes('Hayes'),false)
})
test('SQLite persists sample administration and denies reports to other roles',()=>{
  const db=storage(':memory:')
  try {
    const p={action:'plan',plan:'enterprise',cycle:'Monthly',version:0}
    db.run(mgr,p)
    assert.equal(db.run(mgr).workspace.office.plan,'enterprise')
    assert.throws(()=>db.run(mgr,p),{status:409})
    assert.throws(()=>db.run(demoSession('jl'),{action:'report'}),{status:403})
    assert.equal(db.run(mgr,{action:'report'}).result.Active,8)
  } finally {db.close()}
})
