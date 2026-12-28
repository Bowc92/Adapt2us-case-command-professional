import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join as joinPath} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {storage,localServer} from '../server.mjs'
import {sample,demoSession} from '../web/sample.mjs'
import {command,view} from '../web/workflow.mjs'

const password=randomBytes(25).toString('hex')
const invite={action:'invite',position:'Paralegal',name:'Test user'}
const join=(service,handle,code)=>service.authenticate({action:'join',handle,code,password})
test('one invite survives simultaneous acceptance only once, across two isolated offices',async t=>{
  const dir=mkdtempSync(joinPath(tmpdir(),'ccp-concurrent-'))
  const firms=['north','south'].map(n=>storage(joinPath(dir,n+'.sqlite'),{accounts:true}))
  t.after(()=>{for(const db of firms)db.close();rmSync(dir,{recursive:true,force:true})})
  const [a,b]=firms
  const [owner,other]=await Promise.all(firms.map(db=>join(db.auth,'owner',db.auth.bootstrap())))
  const office=()=>a.run(owner).workspace.office
  const issue=a.run(owner,{...invite,version:office().version}).result
  const prior=JSON.stringify(b.run(other).workspace.office.seats)
  await assert.rejects(join(b.auth,'foreign',issue.code),{status:400})
  // Exercise the transaction in two services, independent of each instance's busy flag.
  const otherConnection=storage(joinPath(dir,'north.sqlite'),{accounts:true})
  firms.push(otherConnection)
  const results=await Promise.allSettled([join(a.auth,'one',issue.code),join(otherConnection.auth,'two',issue.code)])
  const accepted=results.filter(x=>x.status==='fulfilled')
  assert.equal(accepted.length,1)
  assert.equal(results.find(x=>x.status==='rejected').reason.status,400)
  assert.equal(a.run(owner).workspace.people.length,2)
  assert.equal(office().audit.filter(entry=>entry.action==='Accepted invitation').length,1)
  const person=accepted[0].value
  const holder=a.run(person).workspace.user.id
  const seats=office().seats.filter(x=>x.holder===holder)
  assert.equal(seats.length,1)
  assert.throws(()=>b.run(person),{status:401})
  a.run(owner,{action:'release',id:seats[0].id,version:office().version})
  assert.throws(()=>a.run(person),{status:401})
  assert.equal(JSON.stringify(b.run(other).workspace.office.seats),prior)
})
test('seat reservation enforces capacity, expiry, administration and one acceptance',()=>{
  const f=sample(),s=demoSession()
  const edit=p=>command(f,s,{version:f.office.version,...p})
  assert.throws(()=>command(f,demoSession('jl'),{...invite,version:0}),{status:403})
  edit({action:'release',id:'seat-rd'})
  edit({action:'release',id:'seat-sk'})
  edit({action:'plan',plan:'essentials',cycle:'Monthly'})
  const {invitation:id}=edit(invite)
  const seat=f.office.seats.find(s=>s.invitation===id)
  assert.ok(seat)
  assert.equal(f.people.length,4)
  assert.throws(()=>edit({...invite,name:'Another'}),{status:409})
  assert.throws(()=>edit({action:'assign',person:'rd',id:seat.id}),{status:409})
  assert.throws(()=>edit({action:'removeSeat',id:seat.id}),{status:409})
  f.office.invitations[0].expires=Date.now()-1
  assert.equal(view(f,s).office.invitations[0].status,'Expired')
  assert.throws(()=>edit({action:'simulateAccept',id}),{status:409})
  const next=edit(invite)
  const {person}=edit({action:'simulateAccept',id:next.invitation})
  assert.equal(view(f,demoSession(person)).matters.length,0)
  assert.throws(()=>edit({action:'simulateAccept',id:next.invitation}),{status:409})
})
test('persistent logins, invitation cancellation, one-use codes, scoped access and session revocation',async t=>{
  const dir=mkdtempSync(joinPath(tmpdir(),'ccp-accounts-'))
  const path=joinPath(dir,'accounts.sqlite')
  let db=storage(path,{accounts:true})
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
  const setup=db.auth.bootstrap()
  assert.throws(()=>db.run(demoSession()),{status:401})
  const manager=await join(db.auth,'owner',setup)
  assert.equal(db.auth.bootstrap(),null)
  await assert.rejects(join(db.auth,'bad',setup),{status:400})
  const manage=p=>db.run(manager,{version:db.run(manager).workspace.office.version,...p}).result
  const cancelled=manage(invite)
  assert.throws(()=>manage({action:'simulateAccept',id:cancelled.invitation}),{status:403})
  manage({action:'cancelInvite',id:cancelled.invitation})
  await assert.rejects(join(db.auth,'nope',cancelled.code),{status:400})
  const fresh=manage(invite)
  assert.equal(JSON.stringify(db.run(manager)).includes(fresh.code),false)
  db.close()
  assert.throws(()=>storage(path),/unknown database/)
  db=storage(path,{accounts:true})
  assert.equal(db.auth.bootstrap(),null)
  await assert.rejects(join(db.auth,'owner',fresh.code),{status:409})
  const member=await join(db.auth,'paralegal',fresh.code)
  await assert.rejects(join(db.auth,'extra',fresh.code),{status:400})
  assert.equal(db.run(member).workspace.office,null)
  assert.throws(()=>db.run(member,{...invite,subject:'am'}),{status:403})
  const p=db.run(member).workspace.user
  const m=db.run(manager,{action:'new',title:'Fictional engagement',client:'Test client',opposing:'',reference:'',court:'',practice:'Other'}).result.id
  assert.equal(db.run(member).workspace.matters.length,0)
  db.run(manager,{action:'grant',matter:m,person:p.id,role:'Staff',version:1})
  assert.equal(db.run(member).workspace.matters.length,1)
  const seat=db.run(manager).workspace.office.seats.find(s=>s.holder===p.id)
  manage({action:'release',id:seat.id})
  assert.throws(()=>db.run(member),{status:401})
  const login={action:'login',handle:'paralegal',password}
  await assert.rejects(db.auth.authenticate(login),{status:403})
  manage({action:'assign',id:seat.id,person:p.id})
  assert.throws(()=>db.run(member),{status:401})
  const again=await db.auth.authenticate(login)
  assert.equal(db.run(again).workspace.matters.length,1)
  db.auth.logout(again)
  assert.throws(()=>db.run(again),{status:401})
  await assert.rejects(db.auth.authenticate({...login,password:password+'x'}),{status:401})
  const raw=new DatabaseSync(path)
  try {
    assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM codes').get().n,0)
    assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM sessions WHERE hash=?').get(manager).n,0)
    assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM logins').get().n,2)
  } finally {raw.close()}
})
test('HTTP boundary separates local accounts from preview, requires origin and session',async t=>{
  const db=storage(':memory:',{accounts:true})
  const server=localServer(db)
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(()=>{server.close();db.close()})
  const origin='http://127.0.0.1:'+server.address().port
  const index=await (await fetch(origin)).text()
  assert.ok(index.includes('account-entry.mjs'))
  const headers={origin,'Content-Type':'application/json','X-Demo-Session':index.match(/data-local="(.*?)"/)[1]}
  const url=origin+'/api/v1/account',app=origin+'/api/v1/workspace'
  assert.equal((await fetch(app,{headers})).status,401)
  const req={method:'POST',body:JSON.stringify({action:'join',code:db.auth.bootstrap(),handle:'localowner',password}),headers}
  assert.equal((await fetch(url,{...req,headers:{...headers,origin:'https://example.org'}})).status,403)
  const r=await fetch(url,req)
  assert.equal(r.status,200)
  const cookie=r.headers.get('set-cookie')
  assert.ok(cookie.includes('HttpOnly')&&cookie.includes('SameSite=Strict'))
  headers.cookie=cookie.split(';')[0]
  assert.equal((await fetch(app,{headers})).status,200)
  assert.equal((await fetch(app,{...req,headers:{...headers,'X-Active-Person':'someone-else'},body:JSON.stringify({...invite,version:0})})).status,401)
  assert.equal((await fetch(app,{...req,headers:{...headers,'X-Active-Person':'am'},body:JSON.stringify({...invite,version:0})})).status,200)
  assert.equal((await fetch(url,{...req,body:JSON.stringify({action:'logout'})})).status,200)
  assert.equal((await fetch(app,{headers})).status,401)
})
