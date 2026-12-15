// Local synthetic development only. This file and the database never ship to the preview.
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync, mkdirSync, existsSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {sample,demoSession} from './web/sample.mjs'
import {command,view,RuleError} from './web/workflow.mjs'
import config from './preview.json' with { type:'json' }

const types={html:'text/html',css:'text/css',mjs:'text/javascript',svg:'image/svg+xml',txt:'text/plain'}
export function storage(path) {
  const db=new DatabaseSync(path)
  const version=db.prepare('PRAGMA user_version').get().user_version
  if(version>1 || (version===0 && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table'").get())) {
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
    COMMIT;`)
  const seed=sample()
  db.prepare('INSERT OR IGNORE INTO firms VALUES (?,?)').run(seed.id,JSON.stringify(seed))
  return {
    close:()=>db.close(),
    run(session,body) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const row=db.prepare('SELECT data FROM firms WHERE tenant=?').get(session.tenant)
        if(!row) throw new RuleError('Access denied.',403)
        const firm=JSON.parse(row.data)
        const result=body===undefined?{}:command(firm,session,body)
        if(result.id || result.office) {
          const entry=(result.office?firm.office:firm.matters.find(m=>m.id===result.id)).audit[0]
          db.prepare('INSERT INTO changes(tenant,matter,revision,actor,action,stamp) VALUES (?,?,?,?,?,?)')
            .run(firm.id,result.id||'@team',entry.version,entry.actor,entry.action,entry.at)
          db.prepare('UPDATE firms SET data=? WHERE tenant=?').run(JSON.stringify(firm),firm.id)
        }
        const workspace=view(firm,session)
        db.exec('COMMIT')
        return {workspace,result}
      } catch(err) {
        db.exec('ROLLBACK')
        throw err
      }
    }
  }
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
      if(req.method==='GET' && config.files.includes(name)) {
        let data=readFileSync(new URL('./web/'+name,import.meta.url),'utf8')
        if(name==='index.html') {
          if(store) data=data.replace('<body>','<body data-local="'+token+'">')
          if(logo) data=data.replace('<span id="wordmark">ADAPT2US</span>', '<img id="wordmark" src="/wordmark.webp" alt="ADAPT2US">')
        }
        return send(200,data,types[name.split('.').at(-1)])
      }
      if(logo && name==='wordmark.webp' && req.method==='GET') return send(200,readFileSync(localMark),'image/webp')
      if(!store || name!=='api/v1/workspace') return send(404,{error:'Unavailable.'})
      if(req.headers['x-demo-session']!==token) return send(403,{error:'Reload the local sample.'})
      if(req.method==='GET') return send(200,store.run(session))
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
      send(200,store.run(session,body))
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
  const store=process.argv.includes('--preview')?null:storage('local/ccp-demo.sqlite')
  const server=localServer(store,demoSession(process.env.DEMO_PERSON||'am'))
  server.listen(port,'127.0.0.1',()=>console.log('Synthetic sample only at http://127.0.0.1:'+server.address().port))
}
