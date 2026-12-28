// Local synthetic development only. This file and the database never ship to the preview.
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync, mkdirSync, existsSync} from 'node:fs'
import {randomBytes,randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {sample,demoSession} from './web/sample.mjs'
import {command,view,RuleError} from './web/workflow.mjs'
import {accountService,sessionCookie,batch} from './accounts.mjs'
import config from './preview.json' with { type:'json' }

const types={html:'text/html',css:'text/css',mjs:'text/javascript',svg:'image/svg+xml',txt:'text/plain'}
export function storage(path,{accounts=false}={}) {
  const db=new DatabaseSync(path)
  const version=db.prepare('PRAGMA user_version').get().user_version
  const appId=db.prepare('PRAGMA application_id').get().application_id
  const mode=accounts?1128484929:0
  if(version>1 || (version>0 && mode!==appId) || (version===0 && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table'").get())) {
    db.close()
    throw new Error('Refusing to use an unknown database.')
  }
  db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS firms(tenant TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)));
    CREATE TABLE IF NOT EXISTS changes(seq INTEGER PRIMARY KEY, tenant TEXT, matter TEXT, revision INTEGER,
      actor TEXT, action TEXT, stamp TEXT, UNIQUE(tenant,matter,revision));
    CREATE TRIGGER IF NOT EXISTS frozen_update BEFORE UPDATE ON changes BEGIN SELECT RAISE(ABORT,'Append only'); END;
    CREATE TRIGGER IF NOT EXISTS frozen_delete BEFORE DELETE ON changes BEGIN SELECT RAISE(ABORT,'Append only'); END;
    PRAGMA user_version=1;
    PRAGMA application_id=${mode};
    COMMIT;`)
  const seed=sample()
  if(accounts) {
    seed.name='Local practice'
    seed.matters=[]
    seed.people=seed.people.filter(p=>p.id===seed.office.manager)
    for(const seat of seed.office.seats) if(seat.holder!==seed.office.manager) seat.holder=null
  }
  db.prepare('INSERT OR IGNORE INTO firms VALUES (?,?)').run(seed.id,JSON.stringify(seed))
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result=fn()
      db.exec('COMMIT')
      return result
    } catch(err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  function load(tenant=seed.id) {
    const row=db.prepare('SELECT data FROM firms WHERE tenant=?').get(tenant)
    if(!row) throw new RuleError('Access denied.',403)
    return JSON.parse(row.data)
  }
  function save(firm,result) {
    const entry=(result.office?firm.office:firm.matters.find(m=>m.id===result.id)).audit[0]
    db.prepare('INSERT INTO changes(tenant,matter,revision,actor,action,stamp) VALUES (?,?,?,?,?,?)')
      .run(firm.id,result.id||'@team',entry.version,entry.actor,entry.action,entry.at)
    db.prepare('UPDATE firms SET data=? WHERE tenant=?').run(JSON.stringify(firm),firm.id)
  }
  const auth=accounts?accountService(db,transaction,load,save):null
  function run(identity,body,expected) {
    return transaction(()=>{
      const session=auth?auth.identity(identity):identity
      const firm=load(session.tenant)
      // A second tab may sign back in as the same person after a release. Tie
      // open forms to the assignment they started with as well as the person.
      const assignment=auth?firm.office.seats.find(s=>s.holder===session.subject)?.assignment??'initial':null
      // Legacy tabs omit the header. They can only represent an original seat.
      if(auth && expected && (expected.person!==session.subject ||
        (expected.assignment??'initial')!==assignment)) {
        throw new RuleError('The active account or seat changed. Reload the workspace.',401)
      }
      if(auth && ['simulateAccept','person'].includes(body?.action)) throw new RuleError('Use an invitation to join this firm.',403)
      const released=body?.action==='release'?firm.office.seats.find(s=>s.id===body.id)?.holder:null
      const result=body===undefined?{}:command(firm,session,body)
      if(result.id||result.office) {
        if(auth) {
          if(body.action==='assign') firm.office.seats.find(s=>s.id===body.id).assignment=randomUUID()
          if(released) {
            delete firm.office.seats.find(s=>s.id===body.id).assignment
            result.released=released
          }
          auth.afterAction(firm,result,body)
        }
        save(firm,result)
      }
      const workspace=view(firm,session)
      if(auth) workspace.seatAssignment=assignment
      return {workspace,result}
    })
  }
  return {close:()=>db.close(),run,auth}
}
export function localServer(store,session) {
  const token=randomBytes(32).toString('hex')
  const localMark=new URL('./local/wordmark.webp',import.meta.url)
  const logo=existsSync(localMark)
  const server=createServer(async(req,res)=>{
    const origin='http://127.0.0.1:'+server.address().port
    const send=(code,data,type='application/json')=>{
      res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'})
      res.end(type==='application/json'?JSON.stringify(data):data)
    }
    for(const [key,value] of Object.entries(config.headers)) {
      res.setHeader(key,store?value.replace("connect-src 'none'","connect-src 'self'"):value)
    }
    try {
      if('http://'+req.headers.host!==origin || (req.headers.origin && req.headers.origin!==origin)
        || ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) return send(403,{error:'Local only.'})
      const name=req.url==='/'?'index.html':req.url.slice(1)
      if(store?.auth && ['account-entry.mjs','account.css'].includes(name) && req.method==='GET') {
        return send(200,readFileSync(new URL('./'+name,import.meta.url)),name==='account.css'?types.css:types.mjs)
      }
      if(req.method==='GET' && config.files.includes(name)) {
        let data=readFileSync(new URL('./web/'+name,import.meta.url),'utf8')
        if(name==='index.html') {
          if(store) data=data.replace('<body>','<body data-local="'+token+'">')
          if(store?.auth) data=data.replace('/app.mjs','/account-entry.mjs')
            .replace('</head>','  <link rel="stylesheet" href="/account.css">\n</head>')
            .replace('<body ','<body data-accounts="true" data-batch="'+batch+'" data-setup="'+store.auth.needsSetup()+'" ')
          if(logo) data=data.replace('<span id="wordmark">ADAPT2US</span>', '<img id="wordmark" src="/wordmark.webp" alt="ADAPT2US">')
        }
        return send(200,data,types[name.split('.').at(-1)])
      }
      if(logo && name==='wordmark.webp' && req.method==='GET') return send(200,readFileSync(localMark),'image/webp')
      const account=store?.auth && name==='api/v1/account'
      if(!store || (!account && name!=='api/v1/workspace')) return send(404,{error:'Unavailable.'})
      if(req.headers['x-demo-session']!==token) return send(403,{error:'Reload the local sample.'})
      // Browser cookies share a hostname across ports. Keep existing 4177 logins and
      // give the launcher and isolated test servers distinct names to avoid collisions.
      const port=server.address().port
      const cookieName=port===4177?sessionCookie:sessionCookie+'_'+port
      const identity=store.auth?req.headers.cookie?.split(/; */).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1):session
      if(req.method==='GET' && !account) return send(200,store.run(identity))
      if(req.method==='GET' && account) return send(200,store.auth.details(identity))
      if(req.method!=='POST' || req.headers.origin!==origin || req.headers['content-type']!=='application/json')
        return send(403,{error:'Invalid request.'})
      const bytes=[]
      let size=0
      for await(const b of req) {
        size+=b.length
        if(size>100000) return send(413,{error:'Request too large.'})
        bytes.push(b)
      }
      let body
      try {body=JSON.parse(Buffer.concat(bytes).toString())}
      catch {return send(400,{error:'Invalid JSON.'})}
      if(account) {
        let cookie=''
        if(body?.action==='signOutOthers') return send(200,store.auth.signOutOthers(identity,body))
        if(body?.action==='updatePractice') return send(200,store.auth.updatePractice(identity,body))
        if(body?.action==='changePassword') await store.auth.changePassword(identity,body)
        else if(body?.action==='logout') store.auth.logout(identity,body.context)
        else cookie=await store.auth.authenticate(body)
        res.setHeader('Set-Cookie',cookieName+'='+cookie+'; Path=/api/v1/; HttpOnly; SameSite=Strict; Max-Age='+(cookie?28800:0))
        return send(200,{signedIn:!!cookie})
      }
      send(200,store.run(identity,body,{
        person:req.headers['x-active-person'],assignment:req.headers['x-active-seat']
      }))
    } catch(err) {
      if(err instanceof RuleError) send(err.status,{error:err.message})
      else send(500,{error:'Could not save. Reload the local sample.'})
    }
  })
  return server
}
if(fileURLToPath(import.meta.url)===process.argv[1]) {
  mkdirSync('local',{recursive:true})
  const port=Number(process.env.PORT||4177)
  const accounts=process.argv.includes('--accounts')
  const store=accounts?storage('local/ccp-accounts.sqlite',{accounts:true}):process.argv.includes('--preview')?null:storage('local/ccp-demo.sqlite')
  const server=localServer(store,demoSession(process.env.DEMO_PERSON||'am'))
  server.listen(port,'127.0.0.1',()=>{
    console.log('Synthetic sample only at http://127.0.0.1:'+server.address().port)
    const setup=store?.auth?.bootstrap()
    if(setup) console.log('One-time administrator setup code (30 minutes):',setup)
  })
}
