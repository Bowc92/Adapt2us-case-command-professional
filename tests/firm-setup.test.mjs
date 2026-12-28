import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {storage,localServer} from '../server.mjs'
import {catalog} from '../web/plans.mjs'
import {batch} from '../accounts.mjs'

const password=randomBytes(25).toString('hex')
const setup={firm:'  Birch   & Wren   ',administrator:'Tést Partner',plan:'essentials',seats:2,cycle:'Annual'}
function practice(t) {
  const dir=mkdtempSync(join(tmpdir(),'professional-setup-')),path=join(dir,'practice.sqlite')
  const db=storage(path,{accounts:true}),raw=new DatabaseSync(path),connections=[db,raw]
  t.after(()=>{for(const c of connections)c.close();rmSync(dir,{recursive:true,force:true})})
  const joinUser=(code,handle='admin',settings)=>db.auth.authenticate({action:'join',handle,password,code,setup:settings})
  const update=(secret,p={})=>{
    const {practice,context}=db.auth.details(secret)
    return db.auth.updatePractice(secret,{...practice,context,confirmed:true,...p})
  }
  return {raw,db,joinUser,update,path,connections}
}
test('first sign-in binds a fictional firm, administrator and plan atomically and survives reopen',async t=>{
  const {db,raw,joinUser,path,connections}=practice(t)
  const code=db.auth.bootstrap()
  assert.equal(db.auth.needsSetup(),true)
  await assert.rejects(joinUser(code,'admin',{...setup,plan:'professional'}),{status:400})
  await assert.rejects(joinUser(code,'admin',{...setup,administrator:'\u0000'}),{status:400})
  raw.exec("CREATE TRIGGER stop_setup BEFORE INSERT ON logins BEGIN SELECT RAISE(ABORT,'interrupt'); END;")
  await assert.rejects(joinUser(code,'admin',setup),/interrupt/)
  raw.exec('DROP TRIGGER stop_setup')
  for(const table of ['logins','changes','sessions'])assert.equal(raw.prepare('SELECT COUNT(*) n FROM '+table).get().n,0)
  assert.equal(db.auth.needsSetup(),true)
  const owner=await joinUser(code,'admin',setup)
  assert.equal(db.auth.needsSetup(),false)
  assert.equal(db.auth.bootstrap(),null)
  const {workspace:w}=db.run(owner)
  assert.equal(w.user.name,'Tést Partner')
  assert.equal(w.name,'Birch & Wren')
  assert.equal(w.office.manager,w.user.id)
  assert.equal(w.office.cycle,'Annual')
  assert.equal(w.office.plan,'essentials')
  assert.equal(w.office.seats.length,2)
  assert.equal(w.office.audit[0].action,'Set up local practice')
  assert.equal(w.office.seats.filter(s=>s.holder).length,1)
  assert.equal(w.matters.length,0)
  const next=storage(path,{accounts:true})
  connections.push(next)
  const again=await next.auth.authenticate({action:'login',handle:'admin',password})
  assert.deepEqual(next.run(again).workspace,w)
  await assert.rejects(joinUser(code,'again',setup),{status:400})
})
test('both cycles, all seat boundaries, retained grants and pending reservations across plan changes',async t=>{
  const {db,raw,joinUser,update}=practice(t)
  const owner=await joinUser(db.auth.bootstrap(),'admin',setup)
  const office=()=>db.run(owner).workspace.office
  const invite=name=>db.run(owner,{action:'invite',name,position:'Paralegal',version:office().version}).result
  const resize=(seats,cycle='Monthly')=>update(owner,{seats,cycle,plan:catalog.plans.find(p=>!p.max||p.max>=seats).id})
  for(const cycle of ['Monthly','Annual'])for(const seats of [1,2,3,4,9,10,11,25,2]){
    const info=resize(seats,cycle)
    assert.equal(info.practice.seats,seats)
    assert.equal(info.practice.cycle,cycle)
    assert.equal(info.practice.plan,seats<4?'essentials':seats<11?'professional':'enterprise')
    assert.equal(new Set(office().seats.map(s=>s.id)).size,seats)
  }
  const item=invite('First sample')
  await assert.rejects(joinUser(item.code,'first',setup),{status:403})
  const staff=await joinUser(item.code,'first')
  assert.equal(db.auth.details(staff).practice,undefined)
  assert.throws(()=>update(staff,{...db.auth.details(owner).practice,firm:'Other'}),{status:403})
  const user=db.run(staff).workspace.user.id
  const matter=db.run(owner,{action:'new',title:'Fictional',client:'Sample client',opposing:'',reference:'',court:'',practice:'Other'}).result.id
  db.run(owner,{action:'grant',matter,person:user,role:'Staff',version:1})
  resize(12)
  const occupied=office().seats.find(s=>s.holder===user)
  db.run(owner,{action:'release',id:occupied.id,version:office().version})
  db.run(owner,{action:'assign',person:user,id:office().seats.at(-1).id,version:office().version})
  const again=await db.auth.authenticate({action:'login',handle:'first',password})
  const prior=db.run(again).workspace
  const next=invite('Second sample')
  assert.equal(db.auth.details(owner).practice.reserved,3)
  const before=office()
  assert.throws(()=>resize(2),{status:400})
  assert.deepEqual(office(),before)
  raw.exec("CREATE TRIGGER stop_resize BEFORE INSERT ON account_events WHEN NEW.action LIKE 'Updated%' BEGIN SELECT RAISE(ABORT,'interrupt'); END;")
  assert.throws(()=>resize(3),/interrupt/)
  raw.exec('DROP TRIGGER stop_resize')
  assert.deepEqual(office(),before)
  resize(3)
  assert.deepEqual(office().seats,before.seats.filter(s=>s.holder||s.invitation))
  assert.equal(db.run(again).workspace.seatAssignment,prior.seatAssignment)
  assert.equal(db.run(again).workspace.matters[0].id,matter)
  assert.equal(db.run(await joinUser(next.code,'second')).workspace.matters.length,0)
  assert.equal(office().seats.length,3)
  assert.throws(()=>db.run(staff),{status:401})
})
test('resizing requires fresh context, confirmation, bounded changes, current version and valid names',async t=>{
  const {db,raw,joinUser,update}=practice(t)
  const owner=await joinUser(db.auth.bootstrap(),'admin',setup)
  const original=db.auth.details(owner).practice
  for(const p of [{firm:'A'},{firm:'Field\nTeam'},{firm:'<>bad'},{firm:'A'.repeat(61)},{firm:'Okay',administrator:'New user'},
    {seats:-1},{seats:1.01},{seats:'1'},{seats:0},{seats:10},{seats:3,plan:'enterprise'},
    {seats:original.seats+batch+1,plan:'enterprise'},{cycle:'Quarterly'},{confirmed:false},{seats:2}]){
    assert.throws(()=>update(owner,p),{status:400})
  }
  assert.throws(()=>update(owner,{context:'other-session',firm:'Other'}),{status:409})
  assert.deepEqual(db.auth.details(owner).practice,original)
  db.run(owner,{action:'invite',name:'Reserved seat',position:'Partner',version:original.version})
  assert.throws(()=>update(owner,{...original,firm:'Older'}),{status:409})
  const next=update(owner,{firm:'Fictional & Co.'})
  assert.equal(next.practice.reserved,2)
  const record=raw.prepare('SELECT data FROM firms').get()
  const value=JSON.parse(record.data)
  value.office.invitations[0].expires=Date.now()-1
  raw.prepare('UPDATE firms SET data=?').run(JSON.stringify(value))
  assert.equal(update(owner,{seats:1}).practice.seats,1)
  assert.equal(db.run(owner).workspace.office.invitations[0].status,'Expired')
  assert.equal(update(owner,{seats:1+batch,plan:'enterprise'}).practice.seats,1+batch)
  assert.equal(update(owner,{seats:2+batch}).practice.seats,2+batch)
})
test('local practice setup flags and changes stay behind the local account boundary',async t=>{
  const {db}=practice(t)
  const run=async store=>{
    const server=localServer(store)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    t.after(()=>server.close())
    return 'http://127.0.0.1:'+server.address().port
  }
  const preview=await run(null)
  assert.equal((await fetch(preview+'/account.css')).status,404)
  assert.ok(!(await (await fetch(preview)).text()).includes('data-setup'))
  const origin=await run(db)
  const html=async()=>await (await fetch(origin)).text()
  const initial=await html()
  assert.match(initial,/data-setup="true"/)
  const headers={origin,'Content-Type':'application/json','X-Demo-Session':initial.match(/data-local="(.*?)"/)[1]}
  const api=origin+'/api/v1/account'
  const send=(body,extra={})=>fetch(api,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)})
  const result=await send({action:'join',handle:'owner',password,setup,code:db.auth.bootstrap()})
  assert.equal(result.status,200)
  assert.match(await html(),/data-setup="false"/)
  headers.cookie=result.headers.get('set-cookie').split(';')[0]
  const {context,practice:state}=await (await fetch(api,{headers})).json()
  const body={...state,context,action:'updatePractice',seats:3,confirmed:true}
  assert.equal((await send(body,{origin:'https://example.org'})).status,403)
  assert.equal((await send(body,{cookie:''})).status,401)
  assert.equal((await send(body,{'X-Demo-Session':'other'})).status,403)
  assert.equal((await send({...body,context:undefined})).status,409)
  assert.equal((await send(body)).status,200)
  assert.equal((await send(body)).status,409)
})
