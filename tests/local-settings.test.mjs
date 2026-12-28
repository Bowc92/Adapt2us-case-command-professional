import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {storage,localServer} from '../server.mjs'
const value=()=>randomBytes(24).toString('hex')
const pass=value(),next=value()
const login=(db,handle='owner',password=pass)=>db.auth.authenticate({action:'login',handle,password})
const add=(db,code,handle='owner')=>db.auth.authenticate({action:'join',handle,password:pass,code})
const change=(db,secret)=>({password:pass,nextPassword:next,context:db.auth.details(secret).context,confirmed:true})
const denied=(fn,status=401)=>assert.throws(fn,{status})
async function setup(t) {
  const dir=mkdtempSync(join(tmpdir(),'ccp-settings-'))
  const file=join(dir,'practice.sqlite')
  const db=storage(file,{accounts:true})
  const raw=new DatabaseSync(file)
  const connections=[db,raw]
  t.after(()=>{for(const c of connections)c.close();rmSync(dir,{recursive:true,force:true})})
  const admin=await add(db,db.auth.bootstrap())
  const issue=db.run(admin,{action:'invite',name:'Sample member',position:'Paralegal',version:db.run(admin).workspace.office.version}).result
  const member=await add(db,issue.code,'helper')
  return {db,raw,admin,member,file,connections}
}
test('local account settings are personal, session-bound and never return stored credentials',async t=>{
  const {db,raw,admin,member}=await setup(t)
  const second=await login(db)
  const guard=change(db,admin)
  assert.equal(db.auth.details(admin).others,1)
  denied(()=>db.auth.signOutOthers(second,guard),409)
  denied(()=>db.auth.signOutOthers(member,guard),409)
  denied(()=>db.auth.signOutOthers(admin,{...guard,confirmed:false}),400)
  denied(()=>db.auth.logout(member,guard.context),409)
  const after=db.auth.signOutOthers(admin,{...guard,person:db.run(member).workspace.user.id})
  assert.equal(after.others,0)
  assert.equal(after.events[0].action,'Signed out other sessions')
  assert.equal(db.auth.details(member).username,'helper')
  assert.equal(db.auth.details(member).events.length,1)
  denied(()=>db.auth.details(second))
  denied(()=>db.run(second))
  denied(()=>db.auth.details(after.context))
  const bytes=JSON.stringify(after)
  for(const s of [pass,next,admin,member,second,'verifier','salt','hash','helper'])assert.ok(!bytes.includes(s))
  assert.throws(()=>raw.exec("UPDATE account_events SET action='changed'"),/Append only/)
  assert.throws(()=>raw.exec('DELETE FROM account_events'),/Append only/)
})
test('test passphrase changes are atomic, survive a restart and end all sessions for just that user',async t=>{
  const {db,raw,admin,member,file,connections}=await setup(t)
  const other=await login(db)
  const body=change(db,admin)
  const rejected=(changes,status)=>assert.rejects(db.auth.changePassword(admin,{...body,...changes}),{status})
  await rejected({confirmed:false},400)
  await rejected({password:value()},400)
  await rejected({nextPassword:pass},400)
  await rejected({nextPassword:'short'},400)
  await rejected({context:db.auth.details(member).context},409)
  raw.exec("CREATE TRIGGER interrupt_rotation BEFORE INSERT ON account_events WHEN NEW.action LIKE 'Changed%' BEGIN SELECT RAISE(ABORT,'interrupt'); END;")
  await assert.rejects(db.auth.changePassword(admin,body),/interrupt/)
  raw.exec('DROP TRIGGER interrupt_rotation')
  assert.equal(db.auth.details(other).others,1)
  const third=await login(db)
  await db.auth.changePassword(admin,body)
  for(const secret of [admin,other,third])denied(()=>db.run(secret))
  assert.ok(db.run(member).workspace.user)
  const restarted=storage(file,{accounts:true})
  connections.push(restarted)
  await assert.rejects(login(restarted),{status:401})
  const fresh=await login(restarted,'owner',next)
  const info=restarted.auth.details(fresh)
  assert.equal(info.others,0)
  assert.equal(info.events.length,5)
  assert.equal(info.events[1].action,'Changed test passphrase and signed out everywhere')
  assert.equal(restarted.run(fresh).workspace.people.length,2)
  assert.equal(restarted.auth.details(member).events.length,1)
})
test('a concurrent seat withdrawal cancels a passphrase change and leaves the old passphrase intact',async t=>{
  const {db,admin,member,file,connections}=await setup(t)
  const other=storage(file,{accounts:true})
  connections.push(other)
  const office=()=>other.run(admin).workspace.office
  const person=db.run(member).workspace.user.id
  const seat=office().seats.find(s=>s.holder===person)
  const pending=db.auth.changePassword(member,change(db,member))
  other.run(admin,{action:'release',id:seat.id,version:office().version})
  await assert.rejects(pending,{status:401})
  other.run(admin,{action:'assign',person,id:seat.id,version:office().version})
  await assert.rejects(login(other,'helper',next),{status:401})
  const fresh=await login(other,'helper')
  assert.equal(other.auth.details(fresh).events[1].action,'Access ended with seat release')
  denied(()=>db.run(member))
})
test('settings endpoints require the correct origin, current login and form context',async t=>{
  const {db}=await setup(t)
  const server=localServer(db)
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(()=>server.close())
  const origin='http://127.0.0.1:'+server.address().port
  const index=await (await fetch(origin)).text()
  const headers={origin,'Content-Type':'application/json','X-Demo-Session':index.match(/data-local="(.*?)"/)[1]}
  const api=origin+'/api/v1/account'
  const send=(body,extra={})=>fetch(api,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)})
  const attempt=await send({action:'login',handle:'owner',password:pass})
  headers.cookie=attempt.headers.get('set-cookie').split(';')[0]
  const {context}=await (await fetch(api,{headers})).json()
  const body={action:'changePassword',context,password:pass,nextPassword:next,confirmed:true}
  assert.equal((await send(body,{origin:'https://example.org'})).status,403)
  assert.equal((await send(body,{cookie:''})).status,401)
  assert.equal((await send(body,{'X-Demo-Session':'invalid'})).status,403)
  assert.equal((await send({...body,context:undefined})).status,409)
  const r=await send(body)
  assert.equal(r.status,200)
  assert.ok(r.headers.get('set-cookie').includes('Max-Age=0'))
  assert.deepEqual(await r.json(),{signedIn:false})
  assert.equal((await fetch(api,{headers})).status,401)
})
