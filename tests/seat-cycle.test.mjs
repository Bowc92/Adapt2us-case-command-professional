import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {localServer,storage} from '../server.mjs'

test('account mode checks the current seat, plan and matter before each write, including a reopened tab',async t=>{
  const store=storage(':memory:',{accounts:true})
  const server=localServer(store)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>{server.close();store.close()})
  const origin='http://127.0.0.1:'+server.address().port
  const index=await (await fetch(origin)).text()
  const headers={origin,'Content-Type':'application/json','X-Demo-Session':index.match(/data-local="(.*?)"/)[1]}
  const password=randomBytes(24).toString('hex')
  async function login(handle,code,status=200) {
    const body=JSON.stringify({action:code?'join':'login',handle,password,code})
    const r=await fetch(origin+'/api/v1/account',{method:'POST',headers,body})
    assert.equal(r.status,status)
    if(r.ok) return r.headers.get('set-cookie').split(';')[0]
  }
  async function request(cookie,p,user,status=200) {
    const auth=user?{'X-Active-Person':user.user.id}:{}
    if(user?.seatAssignment) auth['X-Active-Seat']=user.seatAssignment
    const r=await fetch(origin+'/api/v1/workspace',{
      headers:{...headers,cookie,...auth},method:p?'POST':'GET',body:JSON.stringify(p)
    })
    assert.equal(r.status,status,p?.action||'workspace')
    const data=await r.json()
    if(!r.ok) assert.deepEqual(Object.keys(data),['error'])
    return data
  }
  const owner=await login('owner',store.auth.bootstrap())
  const manager=async (p,status=200)=>{
    const {workspace}=await request(owner)
    return request(owner,{version:workspace.office.version,...p},workspace,status)
  }
  const plan=plan=>({action:'plan',plan,cycle:'Monthly'})
  await manager(plan('essentials'))
  const invite=name=>({action:'invite',position:'Paralegal',name})
  const {result}=await manager(invite('Synthetic assistant'))
  const staff=await login('assistant',result.code)
  const second=await login('assistant')
  const held=await manager(invite('Synthetic reservation'))
  await manager(invite('Over capacity'),409)
  await manager({action:'cancelInvite',id:held.result.invitation})
  const {workspace:initial}=await request(staff)
  const person=initial.user.id
  const seat=(await request(owner)).workspace.office.seats.find(s=>s.holder===person).id
  const intake=(title)=>manager({action:'new',title,client:title,practice:'Other',reference:'',court:'',opposing:''})
  await intake('Other file')
  const matter=(await intake('Allowed file')).result.id
  await manager({action:'open',matter,version:1,confirmed:true,matches:0,restricted:false,note:'Synthetic review'})
  const grant=(role,version)=>manager({action:'grant',matter,person,role,version})
  assert.deepEqual((await request(staff)).workspace.matters,[])
  await grant('Staff',2)
  const draft={action:'draft',matter,version:3,title:'Example',body:'Synthetic review draft'}
  await request(staff,draft,initial,403)
  await request(staff,plan('professional'),initial,403)
  await manager(plan('professional'))
  const legacy={user:initial.user}
  const {workspace:working}=await request(staff,draft,legacy)
  assert.deepEqual(working.matters.map(m=>m.title),['Allowed file'])
  const pending={...draft,version:4,title:'Pending before release'}
  await manager({action:'release',id:seat})
  await request(staff,pending,working,401)
  await request(second,undefined,null,401)
  await login('assistant',undefined,403)
  await manager({action:'assign',person,id:seat})
  await request(staff,pending,working,401)
  const fresh=await login('assistant')
  // A second tab has signed in again. The original tab still has the old form.
  await request(fresh,pending,working,401)
  await request(fresh,pending,legacy,401)
  const {workspace:restored}=await request(fresh)
  assert.notEqual(restored.seatAssignment,working.seatAssignment)
  assert.equal(restored.matters[0].version,4)
  assert.equal(restored.matters[0].documents.length,1)
  await request(fresh,{...pending,title:'Fresh review'},restored)
  await grant('Remove',5)
  await request(fresh,{...pending,version:6},restored,403)
  assert.deepEqual((await request(fresh)).workspace.matters,[])
  await grant('Viewer',6)
  await request(fresh,{...pending,version:7},restored,403)
  const {workspace:final}=await request(owner)
  assert.deepEqual(final.matters[0].documents.map(d=>d.versions[0].title),['Fresh review','Example'])
  assert.deepEqual(final.office.audit.slice(0,2).map(e=>e.action),['Assigned seat','Released seat'])
})
