// Build an assets-only preview. No credentials, API handler or user data are included.
import config from './preview.json' with { type:'json' }
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',svg:'image/svg+xml',txt:'text/plain',webp:'image/webp'}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const files={},manifest={}
const logo=existsSync('local/wordmark.webp')
function add(name,bytes) {
  const sha=digest(bytes)
  const hash=sha.slice(0,32)
  const type=types[name.split('.').at(-1)]
  if(!type || !/^[a-z]+\.[a-z]+$/.test(name)) throw Error('Unexpected asset')
  manifest['/'+name]={hash,size:bytes.length}
  files[hash]={name,sha,type,data:bytes.toString('base64')}
}
if(logo) {
  const bytes=readFileSync('local/wordmark.webp')
  if(digest(bytes)!=='442eb0146c11401a2008a85d71180a805de060023d25b8b67f6ef9b39e535faf') throw Error('Unrecognized brand asset')
  add('wordmark.webp',bytes)
}
for(const name of config.files) {
  let bytes=readFileSync('web/'+name)
  if(name==='index.html') {
    if(bytes.includes('data-local')) throw Error('Refusing a persistent preview')
    if(logo) bytes=Buffer.from(bytes.toString().replace('<span id="wordmark">ADAPT2US</span>','<img id="wordmark" src="/wordmark.webp" alt="ADAPT2US">'))
  }
  add(name,bytes)
}
const headers='/*\n'+Object.entries(config.headers).map(([k,v])=>'  '+k+': '+v).join('\n')+'\n'
const build={host:config.host,manifest,files,settings:{_headers:headers,html_handling:'auto-trailing-slash',not_found_handling:'none'}}
mkdirSync('local',{recursive:true})
writeFileSync('local/preview.json',JSON.stringify(build))
console.log(config.host,Object.keys(manifest).length,'files',digest(JSON.stringify(build)))
