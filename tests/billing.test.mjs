import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fee,hourlyCents,unbilled,view,command} from '../web/workflow.mjs'
import {sample,demoSession} from '../web/sample.mjs'

const user=demoSession(),staff=demoSession('sk'),viewer=demoSession('rd')
const prep={action:'prepareStatement',entries:['work-0'],rate:'135.99'}
function send(f,p,s=user) {
  return command(f,s,{matter:f.matters[0].id,version:f.matters[0].version,...p})
}
test('hourly amounts use cents with per-line half-up rounding',()=>{
  assert.equal(hourlyCents('255.1'),25510)
  assert.equal(fee(30,13599),6800)
  assert.equal(fee(42,22500),15750)
  for(const rate of ['NaN','0','123456','-10','100.001','3e5',5]) assert.throws(()=>hourlyCents(rate))
})
test('statement entries must be billable, unique, unreserved and in this matter',()=>{
  const f=sample()
  f.matters[0].time.push({...f.matters[0].time[0],id:'second',billable:true})
  for(const entries of [[],['unknown'],['work-1'],['work-0','work-0']]) assert.throws(()=>send(f,{...prep,entries}))
  assert.throws(()=>send(f,{...prep,matter:'sample-5',entries:['work-5']}))
  assert.throws(()=>send(f,prep,viewer),{status:403})
  send(f,{...prep,cents:1,client:'Other'},staff)
  assert.equal(f.matters[0].statements[0].cents,23798)
  assert.throws(()=>send(f,prep))
  assert.equal(unbilled(f.matters[0]).length,1)
  assert.equal(view(f,viewer).matters[0].statements.length,0)
})
test('attorney approval, export and void preserve historical fees and release work',()=>{
  const f=sample()
  send(f,prep,staff)
  const {id}=f.matters[0].statements[0]
  const approve={action:'approveStatement',id,confirmed:true}
  const download={action:'exportStatement',id}
  assert.throws(()=>send(f,download),{status:403})
  assert.throws(()=>send(f,approve,staff),{status:403})
  assert.throws(()=>send(f,{...approve,confirmed:false}),{status:403})
  assert.throws(()=>send(f,{action:'close'}),/draft statements/)
  send(f,approve)
  assert.throws(()=>send(f,approve),{status:409})
  assert.throws(()=>send(f,download,staff),{status:403})
  const result=send(f,download)
  assert.equal(result.statement.cents,23798)
  assert.equal(result.statement.lines[0].minutes,105)
  assert.equal(unbilled(f.matters[0]).length,0)
  const cancel={action:'voidStatement',id,confirmed:true,reason:'Correction'}
  assert.throws(()=>send(f,cancel,staff),{status:403})
  send(f,cancel)
  assert.throws(()=>send(f,download),{status:403})
  assert.equal(unbilled(f.matters[0]).length,1)
  send(f,{...prep,rate:'200.00'})
  assert.equal(f.matters[0].statements[0].cents,35000)
  assert.equal(f.matters[0].statements[1].reason,'Correction')
})
