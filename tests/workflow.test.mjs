import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {sample,demoSession} from '../web/sample.mjs'
import {dateKey,shift,monday,command,view} from '../web/workflow.mjs'
import {storage,localServer} from '../server.mjs'
import config from '../preview.json' with {type:'json'}

const owner=demoSession(),staff=demoSession('sk'),viewer=demoSession('rd')
const create={action:'new',title:'Test',client:'Jordan Hayes',opposing:'Northline Industries',practice:'Employment',court:'',reference:''}
function send(firm,m,params,user=owner) {
  return command(firm,user,{matter:m,version:firm.matters.find(c=>c.id===m)?.version,...params})
}
const deny=fn=>assert.throws(fn,{status:403})

test('scope, membership, entitlement and identity checked on every operation',()=>{
  const f=sample()
  for(const override of [{product:'case-command-pro-se'},{verified:false},{revoked:true},{starts:Date.now()+30000},{expires:Date.now()-1},{subject:'outsider'},{tenant:'other'},{grant:'trial'}]) {
    const s={...owner,...override}
    deny(()=>view(f,s))
    deny(()=>command(f,s,create))
  }
  for (const grant of ['internal','product','bundle']) assert.equal(view(f,{...owner,grant}).matters.length,10)
  f.people[0].active=false
  deny(()=>view(f,owner))
})
test('visible matters and role changes, including immediate revocation',()=>{
  const f=sample(),m='sample-0'
  assert.equal(view(f,viewer).matters.length,3)
  deny(()=>send(f,m,{action:'toggle',id:'event-0',subject:'am'},viewer))
  deny(()=>send(f,m,{action:'grant',person:'rd',role:'Staff'},staff))
  deny(()=>send(f,m,{action:'grant',person:'am',role:'Remove'}))
  deny(()=>send(f,m,{action:'grant',person:'sk',role:'Attorney'}))
  send(f,m,{action:'grant',person:'rd',role:'Staff'})
  send(f,m,{action:'toggle',id:'event-0'},viewer)
  send(f,m,{action:'grant',person:'rd',role:'Remove'})
  deny(()=>send(f,m,{action:'toggle',id:'event-0'},viewer))
  assert.equal(view(f,viewer).matters.length,2)
  assert.equal(f.matters[0].audit[0].actor,'am')
})
test('intake requires explicit attorney review, name scan redacts other matters',()=>{
  const f=sample()
  deny(()=>command(f,staff,create))
  const m=command(f,owner,create).id
  deny(()=>send(f,m,{action:'time'}))
  const scan=send(f,m,{action:'screen'})
  assert.equal(scan.matches.length,1)
  const decision={action:'open',matches:1,restricted:false,note:'Fictional review'}
  assert.throws(()=>send(f,m,decision),{status:409})
  send(f,m,{...decision,confirmed:true})
  assert.equal(f.matters[0].status,'Active')
  const hidden=command(f,demoSession('jl'),{action:'search',query:'JÓRDAN hAYEs'})
  assert.equal(hidden.restricted,true)
  assert.equal(hidden.matches.length,1)
  assert.ok(!JSON.stringify(hidden).includes(m))
  deny(()=>command(f,staff,{action:'search',query:'Jordan'}))
})
test('deadline validation, reassignment, completion, close and reopen',()=>{
  const f=sample(),m='sample-5'
  const item={action:'event',title:'Call',day:'2028-02-29',clock:'13:00',kind:'Deadline',assignee:'sk'}
  for(const bad of [{clock:'25:15'},{day:'2027-02-29'},{assignee:'rd'},{kind:'Invalid'}]) assert.throws(()=>send(f,m,{...item,...bad}))
  send(f,m,item,staff)
  assert.throws(()=>send(f,m,{action:'grant',person:'sk',role:'Remove'}),{status:409})
  const id=f.matters[5].events.at(-1).id
  send(f,m,{...item,id,assignee:'am'})
  send(f,m,{action:'grant',person:'sk',role:'Remove'})
  assert.throws(()=>send(f,m,{action:'close'}),{status:409})
  for(const e of f.matters[5].events.filter(e=>!e.done)) send(f,m,{action:'toggle',id:e.id})
  send(f,m,{action:'close'})
  deny(()=>send(f,m,item))
  send(f,m,{action:'reopen'})
  assert.equal(f.matters[5].status,'Active')
  assert.equal(shift('2028-02-29',1),'2028-03-01')
  assert.equal(monday('2026-12-20'),'2026-12-14')
})
test('revision history and approved-only exports',()=>{
  const f=sample(),m='sample-0'
  const review={action:'review',id:'doc-0',decision:'Approved',feedback:'',revision:1}
  const download={action:'export',confirmed:true}
  deny(()=>send(f,m,review,staff))
  deny(()=>send(f,m,download,staff))
  deny(()=>send(f,m,{...download,confirmed:false}))
  assert.equal(send(f,m,download).file.documents.length,0)
  send(f,m,{...review,decision:'Changes requested',feedback:'Revise'})
  const draft={action:'draft',id:'doc-0',title:'Motion',body:'Updated sample'}
  send(f,m,draft,staff)
  assert.throws(()=>send(f,m,review),{status:409})
  send(f,m,{...review,revision:2})
  const file=send(f,m,download).file
  assert.equal(file.documents[0].body,draft.body)
  assert.equal(file.documents[0].reviewer,'am')
  send(f,m,draft,staff)
  assert.equal(send(f,m,download).file.documents.length,0)
  assert.equal(f.matters[0].documents[0].versions.length,3)
})
test('time input, stale edits and cross-matter object references',()=>{
  const f=sample(),m='sample-0'
  const time={action:'time',day:dateKey(),billable:true,minutes:15,note:'Notes'}
  for(const minutes of [0,10.5,1441,'15']) assert.throws(()=>send(f,m,{...time,minutes}))
  assert.throws(()=>send(f,m,{...time,day:shift(dateKey(),1)}))
  send(f,m,time,staff)
  assert.equal(f.matters[0].time[0].actor,'sk')
  assert.throws(()=>send(f,m,{...time,version:1}),{status:409})
  assert.throws(()=>send(f,m,{action:'toggle',id:'event-1'}),{status:404})
})
test('database survives restart, preserves original tables, rejects audit edits and rolls back failures',t=>{
  const dir=mkdtempSync(join(tmpdir(),'ccp-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'test.sqlite')
  let db=storage(path)
  db.run(owner,create)
  db.close()
  db=storage(path)
  let row=db.run(owner).workspace.matters[0]
  assert.equal(row.title,'Test')
  const raw=new DatabaseSync(path)
  assert.throws(()=>raw.exec('DELETE FROM changes'),/Append only/)
  raw.exec("CREATE TRIGGER fail BEFORE UPDATE ON firms BEGIN SELECT RAISE(ABORT,'Simulated failure'); END;")
  assert.throws(()=>db.run(owner,create),/Simulated failure/)
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM changes').get().n,1)
  assert.equal(db.run(owner).workspace.matters.length,11)
  raw.close();db.close()
  const old=join(dir,'old.sqlite')
  const original=new DatabaseSync(old)
  original.exec('CREATE TABLE matters(id TEXT)')
  original.close()
  assert.throws(()=>storage(old),/unknown database/)
})
test('loopback API denies origin and principal overrides, public assets have no API',async t=>{
  for(const local of [true,false]) {
    const db=local?storage(':memory:'):null
    const server=localServer(db,viewer)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    t.after(()=>{server.close();db?.close()})
    const origin='http://127.0.0.1:'+server.address().port
    const html=await (await fetch(origin)).text()
    const token=html.match(/data-local="(.*?)"/)?.[1]
    const api=origin+'/api/v1/workspace'
    assert.equal((await fetch(api)).status,local?403:404)
    assert.equal((await fetch(origin+'/server.mjs')).status,404)
    if(!local) {
      assert.equal(token,undefined)
      for(const name of config.files) assert.equal((await fetch(origin+'/'+name)).status,200)
      continue
    }
    const headers={'X-Demo-Session':token,'Content-Type':'application/json',origin}
    const r=await fetch(api,{headers})
    assert.equal((await r.json()).workspace.user.id,'rd')
    const options={headers,method:'POST',body:JSON.stringify({...create,subject:'am'})}
    assert.equal((await fetch(api,options)).status,403)
    assert.equal((await fetch(api,{...options,headers:{...headers,origin:'https://example.org'}})).status,403)
  }
})
