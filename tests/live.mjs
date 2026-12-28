// Read-only verification. Run node bundle.mjs first with the same brand input.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import config from '../preview.json' with {type:'json'}
const build=JSON.parse(readFileSync('local/preview.json','utf8'))
const base='https://ccp.adapt2us.com/'
assert.equal(new URL(base).hostname,config.host)
async function get(path) {
  return fetch(base+path,{redirect:'manual',signal:AbortSignal.timeout(25000)})
}
const landing=await get('')
const gated=landing.status===302
function checkGate(r,path) {
  const redirect=new URL(r.headers.get('location'))
  assert.equal(redirect.origin,'https://adapt2us.com')
  assert.equal(redirect.pathname,'/ccp/')
  assert.equal(redirect.searchParams.get('gate'),'ccp')
  assert.equal(redirect.searchParams.get('status'),'401')
  assert.equal(redirect.searchParams.get('next'),base+path)
}
if(gated) {
  checkGate(landing,'')
  console.log('GATED anonymous entry. Authenticated HTML and hosted navigation require separate release checks.')
}else assert.equal(landing.status,200)
for(const f of Object.values(build.files)) {
  // A separate hosted layer owns the entrance and injects navigation into the script and CSS.
  if(gated&&['index.html','style.css','app.mjs'].includes(f.name))continue
  const r=f.name==='index.html'?landing:await get(f.name)
  assert.equal(r.status,200,f.name)
  const data=Buffer.from(await r.arrayBuffer())
  const hash=createHash('sha256').update(data).digest('hex')
  assert.equal(hash,f.sha,f.name+' hash mismatch')
  assert.equal(r.headers.get('content-type').split(';')[0],f.type.split(';')[0])
  if(f.name==='index.html') {
    for(const [key,value] of Object.entries(config.headers)) {
      if(key==='Cache-Control') assert.match(r.headers.get(key),/no-transform/)
      else assert.equal(r.headers.get(key),value,key)
    }
    assert.ok(!data.includes('data-local'))
  }
  console.log('MATCH',f.name,hash.slice(0,12))
}
for(const name of ['api/v1/workspace','api/v1/account','local/ccp-demo.sqlite','local/ccp-accounts.sqlite','server.mjs','account-entry.mjs','account.css','accounts.mjs','practice.mjs','practice.sqlite','preview.json']) {
  const r=await get(name)
  if(gated&&r.status===302)checkGate(r,name)
  else assert.equal(r.status,404,name)
  console.log('UNAVAILABLE',name)
}
