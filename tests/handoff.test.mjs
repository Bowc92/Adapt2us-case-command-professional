import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {command,view} from '../web/workflow.mjs'
import {demoSession,sample} from '../web/sample.mjs'
import {storage} from '../server.mjs'

const lead=demoSession('am'), next=demoSession('jl')
const transfer={action:'transferLead',matter:'sample-0',version:1,person:'jl',confirmed:true,moveOpen:true}
test('lead handoff changes one matter and only open assignments held by the outgoing lead',()=>{
  const f=sample()
  f.matters[0].events.push({...f.matters[0].events[0],id:'completed',done:true})
  const before=structuredClone(f)
  command(f,lead,transfer)
  const m=f.matters[0]
  assert.equal(m.lead,'jl')
  assert.equal(view(f,next).matters[0].role,'Owner')
  assert.equal(view(f,lead).matters[0].role,'Attorney')
  assert.deepEqual(m.events.map(e=>e.assignee),['jl','sk','am'])
  assert.equal(m.audit[0].actor,'am')
  assert.match(m.audit[0].detail,/Alex Morgan → Jamie Lee.*1 open/)
  assert.deepEqual(f.matters.slice(1),before.matters.slice(1))
  assert.deepEqual(f.office,before.office)
  assert.throws(()=>command(f,lead,transfer),{status:409})
  const revoke={action:'grant',matter:m.id,version:2,person:'am',role:'Remove'}
  assert.throws(()=>command(f,lead,revoke),{status:403})
  command(f,next,revoke)
  assert.ok(!view(f,lead).matters.some(row=>row.id===m.id))
  assert.throws(()=>command(f,lead,{...transfer,version:3}),{status:403})
})
test('only the current owner can confirm an eligible successor on an active matter',()=>{
  for(const [actor,change,setup] of [
    [next,{}],[demoSession('sk'),{}],[demoSession('rd'),{}],[{...lead,revoked:true},{}],
    [{...lead,tenant:'other'},{}],[{...lead,product:'personal'},{}],[lead,{confirmed:false}],
    [lead,{person:'am'}],[lead,{person:'sk'}],[lead,{person:'rd'}],[lead,{person:'unknown'}],
    [lead,{matter:'sample-9'}],[lead,{matter:'sample-8'}],
    [lead,{},f=>f.office.seats.find(s=>s.holder==='jl').holder=null],
    [lead,{},f=>f.people.find(p=>p.id==='jl').active=false],
    [lead,{},f=>f.matters[0].team.find(t=>t.id==='jl').role='Viewer'],
    [lead,{},f=>f.matters[0].team=f.matters[0].team.filter(t=>t.id!=='jl')]
  ]) {
    const f=sample()
    setup?.(f)
    const snapshot=structuredClone(f)
    assert.throws(()=>command(f,actor,{...transfer,...change}),{status:403})
    assert.deepEqual(f,snapshot)
  }
})
test('failed save rolls back both lead and audit, retry survives restart and can be reversed',t=>{
  const dir=mkdtempSync(join(tmpdir(),'ccp-handoff-'))
  const path=join(dir,'test.sqlite')
  let db=storage(path)
  const raw=new DatabaseSync(path)
  t.after(()=>{raw.close();db.close();rmSync(dir,{recursive:true,force:true})})
  raw.exec("CREATE TRIGGER fail BEFORE UPDATE ON firms BEGIN SELECT RAISE(ABORT,'Interrupted'); END;")
  assert.throws(()=>db.run(lead,transfer),/Interrupted/)
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM changes').get().n,0)
  assert.equal(db.run(lead).workspace.matters[0].lead,'am')
  raw.exec('DROP TRIGGER fail')
  db.run(lead,{...transfer,moveOpen:false})
  db.close()
  db=storage(path)
  const m=db.run(next).workspace.matters[0]
  assert.equal(m.role,'Owner')
  assert.equal(m.events[0].assignee,'am')
  db.run(next,{...transfer,version:2,person:'am'})
  assert.equal(db.run(lead).workspace.matters[0].role,'Owner')
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM changes').get().n,2)
})
