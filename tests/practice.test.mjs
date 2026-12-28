import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {once} from 'node:events'
import {connect} from 'node:net'
import {openPractice} from '../practice.mjs'

async function stop(practice) {
  const {hostname,port}=new URL(practice.url)
  const socket=connect({host:hostname,port:Number(port)})
  await once(socket,'connect')
  const closed=once(socket,'close')
  practice.stop()
  await closed
}
test('launcher uses loopback, keeps local files private and preserves setup and seats across restarts',async t=>{
  const root=mkdtempSync(join(tmpdir(),'professional-launcher-'))
  let service
  t.after(()=>{service?.stop();rmSync(root,{recursive:true,force:true})})
  service=await openPractice(root,0)
  const {origin,hostname,port}=new URL(service.url)
  assert.equal(hostname,'127.0.0.1')
  assert.ok(service.code?.length===43)
  await assert.rejects(openPractice(root),{code:'CCP_RUNNING'})
  const other=join(root,'other')
  await assert.rejects(openPractice(other,Number(port)),{code:'EADDRINUSE'})
  const parallel=await openPractice(other)
  assert.notEqual(service.url,parallel.url)
  await stop(parallel)
  const html=await (await fetch(service.url)).text()
  assert.ok(!html.includes(service.code))
  for(const path of ['practice.mjs','practice.sqlite','accounts.mjs','server.mjs','preview.json','local/practice.sqlite']){
    assert.equal((await fetch(service.url+path)).status,404,path)
  }
  const handle='practice-owner',password=randomBytes(24).toString('hex')
  async function api(body,url='api/v1/account',extra={}) {
    const current=new URL(service.url).origin
    const home=await(await fetch(current)).text()
    const token=home.match(/data-local="(.*?)"/)[1]
    const headers={origin:current,'X-Demo-Session':token,'Content-Type':'application/json',...extra}
    const r=await fetch(service.url+url,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined})
    const data=await r.json()
    assert.equal(r.status,200)
    return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]}
  }
  assert.equal(service.url,origin+'/')
  const first=await api({action:'join',code:service.code,handle,password})
  assert.equal(first.cookie.split('=')[0],'ccp_local_'+port)
  const {workspace}= (await api(null,'api/v1/workspace',{cookie:first.cookie})).data
  assert.equal(workspace.matters.length,0)
  assert.equal(workspace.people.length,1)
  const firstSeats=workspace.office.seats.length
  await api({action:'seat',version:workspace.office.version},'api/v1/workspace',
    {cookie:first.cookie,'X-Active-Person':workspace.user.id,'X-Active-Seat':workspace.seatAssignment})
  await stop(service)
  service=await openPractice(root,0)
  assert.equal(service.code,null)
  const later=await api({action:'login',handle,password})
  const saved=(await api(null,'api/v1/workspace',{cookie:later.cookie})).data.workspace
  assert.equal(saved.office.seats.length,firstSeats+1)
  assert.equal(saved.office.audit[0].action,'Added vacant seat')
  await stop(service)
})
