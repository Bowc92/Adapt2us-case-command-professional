import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {command,view,chronology,indexRows,evidenceState,dateKey,shift} from '../web/workflow.mjs'
import {indexText} from '../web/evidence.mjs'
import {demoSession,sample} from '../web/sample.mjs'
import {storage} from '../server.mjs'

const law=demoSession(),staff=demoSession('sk'),otherLaw=demoSession('jl'),viewer=demoSession('rd')
const register={action:'registerEvidence',kind:'Record',title:'Calendar abstract',day:'2020-01-02',
  description:'Fictional entry',source:'Hidden custodian',notes:'Internal marker',fingerprint:'de'.repeat(32)}
const approve={action:'reviewEvidence',decision:'Approved',revision:1,confirmed:true,reason:'Attorney marker'}
const download={action:'exportEvidence',confirmed:true}
const submit=(f,p,session=law,n=3)=>command(f,session,{matter:f.matters[n].id,version:f.matters[n].version,...p})
const grant=(f,role)=>submit(f,{action:'grant',person:'sk',role},otherLaw)
function reject(f,p,s,status,n=3) {
  const before=structuredClone(f)
  assert.throws(()=>submit(f,p,s,n),{status})
  assert.deepEqual(f,before)
}

test('scope and role required for evidence, including confidential history and later membership changes',()=>{
  const f=sample()
  const {item}=submit(f,register,staff)
  for(const s of [viewer,{...law,tenant:'second'},{...law,product:'case-command-pro-se'},
    {...law,revoked:true},{...law,verified:false},{...law,expires:0}]) {
    for(const p of [register,{...approve,id:item},download]) reject(f,p,s,403)
  }
  reject(f,{...approve,id:item},staff,403)
  reject(f,download,staff,403)
  reject(f,{...approve,id:item},law,404,4)
  reject(f,register,law,403,8)
  reject(f,register,law,403,9)
  grant(f,'Viewer')
  const restricted=view(f,staff).matters.find(m=>m.id==='sample-3')
  assert.deepEqual(restricted.evidence,[])
  assert.doesNotMatch(JSON.stringify(restricted),/Hidden custodian|Internal marker|Registered evidence|E-001/)
  reject(f,register,staff,403)
  grant(f,'Remove')
  assert.equal(view(f,staff).matters.find(m=>m.id==='sample-3'),undefined)
  reject(f,register,staff,403)
  grant(f,'Staff')
  assert.equal(view(f,staff).matters.find(m=>m.id==='sample-3').evidence[0].id,item)
  command(f,law,{action:'release',id:'seat-sk',version:f.office.version})
  assert.throws(()=>view(f,staff),{status:403})
  reject(f,register,staff,403)
  command(f,law,{action:'assign',id:'seat-sk',person:'sk',version:f.office.version})
  assert.ok(view(f,staff).matters.find(m=>m.id==='sample-3'))
})

test('only current approvals appear, in date order with undated records last and internal data excluded',()=>{
  const f=sample()
  reject(f,download,law,409)
  for(const [i,day] of ['','2020-02-29','2019-01-01','2019-01-01','2017-02-01'].entries()) {
    const {item}=submit(f,{...register,title:'Record '+i,day,fingerprint:i?'':register.fingerprint},staff)
    if(i<3) submit(f,{...approve,id:item})
    if(i===3) submit(f,{...approve,id:item,decision:'Withheld'})
  }
  assert.deepEqual(chronology(f.matters[3]).map(e=>e.sequence),[5,3,4,2,1])
  reject(f,{...download,confirmed:false},law,403)
  const {index}=submit(f,{...download,entries:[{title:'Injected'}]})
  assert.equal(index.sample,true)
  assert.deepEqual(index.entries.map(r=>r.number),['E-003','E-002','E-001'])
  assert.equal(index.entries.at(-1).day,null)
  assert.deepEqual(index.entries,indexRows(f.matters[3]))
  assert.deepEqual(Object.keys(index.entries[0]).sort(),['day','description','kind','number','title'])
  for(const text of [JSON.stringify(index),indexText(index)]) {
    assert.doesNotMatch(text,/Record [34]|E-00[45]|Internal marker|Hidden custodian|Attorney marker|dededede|Injected|Cedar Park|Vale Properties/)
  }
  index.entries[0].title='Changed after download'
  assert.equal(indexRows(f.matters[3])[0].title,'Record 2')
  assert.equal(f.matters[3].audit[0].scope,'evidence')
  assert.equal(f.matters[3].audit[0].actor,'am')
})

test('corrections, withholding, review after handoff, and concurrent downloads preserve review history',()=>{
  const f=sample()
  const {item:id}=submit(f,register,staff)
  reject(f,{...approve,id,confirmed:false},law,403)
  reject(f,{...approve,id,revision:2},law,409)
  submit(f,{...approve,id})
  const previous=f.matters[3].version
  reject(f,{...approve,id},law,409)
  reject(f,{...register,id,revision:1,reason:'Replace'},staff,409)
  reject(f,{...approve,id,decision:'Withheld',reason:''},law,400)
  submit(f,{...approve,id,decision:'Withheld',reason:'Check source'})
  reject(f,{...download,version:previous},law,409)
  reject(f,download,law,409)
  reject(f,{...register,id,revision:1},staff,400)
  submit(f,{...register,id,revision:1,title:'New description',reason:'Updated label'},staff)
  const record=f.matters[3].evidence[0]
  assert.equal(record.versions.length,2)
  assert.equal(evidenceState(record),'Pending')
  assert.deepEqual(record.versions[0].reviews.map(r=>r.decision),['Approved','Withheld'])
  assert.equal(record.versions[0].title,register.title)
  reject(f,download,law,409)
  reject(f,{...approve,id},otherLaw,409)
  submit(f,{action:'transferLead',person:'am',moveOpen:true,confirmed:true},otherLaw)
  submit(f,{action:'grant',person:'jl',role:'Remove'})
  reject(f,{...approve,id,revision:2},otherLaw,403)
  submit(f,{...approve,id,revision:2})
  assert.equal(submit(f,download).index.entries[0].title,'New description')
})

test('unknown roles fail closed, read-only members cannot take open work, approved summary excludes private feedback',()=>{
  const f=sample()
  const m=f.matters[0]
  const e={action:'event',kind:'Task',title:'Check print copy',day:dateKey(),clock:'09:00'}
  reject(f,{...e,assignee:'rd'},law,403,0)
  reject(f,{action:'grant',person:'sk',role:'Viewer'},law,409,0)
  const invalid=m.team.find(t=>t.id==='rd')
  for(const role of ['Legacy','Owner']) {
    invalid.role=role
    assert.ok(!view(f,viewer).matters.some(r=>r.id===m.id))
    reject(f,{action:'toggle',id:'event-0'},viewer,403,0)
  }
  m.events[0].internal='Secret'
  m.time[0].internal='Secret'
  submit(f,{action:'review',id:'doc-0',decision:'Approved',feedback:'Internal marker',revision:1},law,0)
  const {file}=submit(f,{action:'export',confirmed:true},law,0)
  assert.equal(file.documents[0].reviewer,'am')
  assert.doesNotMatch(JSON.stringify(file),/feedback|Internal marker|Secret|exhibit-0|Shift roster/)
  file.documents[0].body=file.events[0].title=file.time[0].note='tampered'
  assert.doesNotMatch(JSON.stringify(f),/tampered/)
})

test('malformed evidence and duplicate fingerprints do not alter state on any tier',()=>{
  for(const plan of ['essentials','professional','enterprise']) {
    const f=sample()
    if(plan==='essentials') command(f,law,{action:'release',id:'seat-rd',version:0})
    command(f,law,{action:'plan',plan,cycle:'Monthly',version:f.office.version})
    for(const bad of [{day:'2023-02-29'},{day:shift(dateKey(),1)},{description:' '},{source:'\u0002'},
      {kind:'Document URL'},{notes:'A'.repeat(1001)},{title:'title\nspoof'},{fingerprint:'00'}]) reject(f,{...register,...bad},staff,400)
    const {item:id}=submit(f,{...register,file:'ignore',filename:'hidden.ext',reviews:[{decision:'Approved'}]},staff)
    assert.doesNotMatch(JSON.stringify(f.matters[3].evidence),/ignore|hidden.ext|Approved/)
    reject(f,{...register,fingerprint:register.fingerprint.toUpperCase()},staff,409)
    reject(f,download,law,409)
    submit(f,{...approve,id})
    assert.equal(submit(f,download).index.entries.length,1)
  }
})

test('pending evidence requires a decision before closure and is read-only until reopened',()=>{
  const f=sample()
  const {item:id}=submit(f,register)
  for(const e of f.matters[3].events) if(!e.done)submit(f,{action:'toggle',id:e.id})
  reject(f,{action:'close'},law,409)
  submit(f,{...approve,id})
  submit(f,{action:'close'})
  reject(f,{...approve,id,decision:'Withheld'},law,403)
  reject(f,{...register,fingerprint:''},staff,403)
  assert.equal(submit(f,download).index.entries.length,1)
  submit(f,{action:'reopen'})
  submit(f,{...approve,id,decision:'Withheld'})
  reject(f,download,law,409)
})

test('existing SQLite matter upgrades on write, rolled-back review leaves no approval, restart restores only committed state',t=>{
  const dir=mkdtempSync(join(tmpdir(),'ccp-evidence-'))
  const path=join(dir,'fixture.sqlite')
  let db=storage(path)
  const raw=new DatabaseSync(path)
  t.after(()=>{raw.close();db.close();rmSync(dir,{recursive:true,force:true})})
  const body=JSON.parse(raw.prepare('SELECT data FROM firms').get().data)
  assert.equal(body.matters[3].evidence,undefined)
  const current=()=>db.run(law).workspace.matters[3]
  const send=p=>db.run(law,{...p,matter:current().id,version:current().version}).result
  assert.deepEqual(current().evidence,[])
  const {item:id}=send(register)
  const count=()=>raw.prepare('SELECT COUNT(*) AS n FROM changes').get().n
  raw.exec("CREATE TRIGGER fail BEFORE UPDATE ON firms BEGIN SELECT RAISE(ABORT,'Interrupted'); END;")
  assert.throws(()=>send({...approve,id}),/Interrupted/)
  assert.equal(count(),1)
  assert.equal(evidenceState(current().evidence[0]),'Pending')
  raw.exec('DROP TRIGGER fail')
  send({...approve,id})
  db.close()
  db=storage(path)
  assert.equal(count(),2)
  assert.equal(evidenceState(current().evidence[0]),'Approved')
  assert.equal(send(download).index.entries[0].number,'E-001')
  assert.equal(count(),3)
  assert.deepEqual(db.run(law).workspace.matters[0].evidence,body.matters[0].evidence)
})
