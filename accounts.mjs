// Loopback test accounts only. No hosted identity, email delivery or paid entitlement.
import {randomBytes,createHash,createHmac,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {acceptInvitation,RuleError,view} from './web/workflow.mjs'
import {demoSession} from './web/sample.mjs'

const key=()=>randomBytes(32).toString('base64url')
const digest=value=>createHash('sha256').update(value).digest('hex')
const scryptAsync=promisify(scrypt)
const derive=(value,salt)=>scryptAsync(value,salt,64,{N:131072,r:8,p:1,maxmem:192*1024*1024})
function passphrase(value) {
  requireValue(typeof value==='string'&&value.length>=15&&value.length<=128,'Use 15–128 characters for the local passphrase.',400)
}
const sessionMs=8*3600000
function requireValue(ok,message='Sign in again.',status=401) {
  if(!ok) throw new RuleError(message,status)
}
function token(value) {
  return typeof value==='string' && /^[A-Za-z0-9_-]{43}$/.test(value)?digest(value):''
}
export const sessionCookie='ccp_local'
export function accountService(db,transaction,load,save) {
  db.exec(`CREATE TABLE IF NOT EXISTS logins(
    handle TEXT PRIMARY KEY,person TEXT NOT NULL UNIQUE,salt TEXT NOT NULL,verifier BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS codes(
    invite TEXT PRIMARY KEY,hash TEXT NOT NULL UNIQUE,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(
    hash TEXT PRIMARY KEY,person TEXT NOT NULL REFERENCES logins(person),expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS session_owner ON sessions(person);
    CREATE TABLE IF NOT EXISTS account_events(
      seq INTEGER PRIMARY KEY,person TEXT NOT NULL REFERENCES logins(person),action TEXT NOT NULL,stamp TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS account_history ON account_events(person,seq);
    CREATE TRIGGER IF NOT EXISTS keep_account_event BEFORE UPDATE ON account_events BEGIN SELECT RAISE(ABORT,'Append only'); END;
    CREATE TRIGGER IF NOT EXISTS keep_account_event_delete BEFORE DELETE ON account_events BEGIN SELECT RAISE(ABORT,'Append only'); END;`)
  const findLogin=db.prepare('SELECT * FROM logins WHERE handle=?')
  const byPerson=db.prepare('SELECT * FROM logins WHERE person=?')
  const recent=db.prepare('SELECT action,stamp FROM account_events WHERE person=? ORDER BY seq DESC LIMIT 5')
  const append=db.prepare('INSERT INTO account_events(person,action,stamp) VALUES (?,?,?)')
  const log=(person,action)=>append.run(person,action,new Date().toISOString())
  // A page from a previous login must not change settings for the browser's new session.
  // The public page tag is not a credential. Always require the live HttpOnly cookie.
  const instance=key()
  const context=secret=>createHmac('sha256',instance).update(token(secret)).digest('base64url')
  const findCode=db.prepare('SELECT invite FROM codes WHERE hash=? AND expires>?')
  const findSession=db.prepare('SELECT person,expires FROM sessions WHERE hash=? AND expires>?')
  const active=new Map()
  let busy=false
  function issue(id,expires) {
    const value=key()
    db.prepare('INSERT OR REPLACE INTO codes(invite,hash,expires) VALUES(?,?,?)').run(id,digest(value),expires)
    return value
  }
  function bootstrap() {
    return transaction(()=>{
      const firm=load()
      if(db.prepare('SELECT 1 FROM logins WHERE person=?').get(firm.office.manager)) return null
      return issue('setup',Date.now()+30*60000)
    })
  }
  function afterAction(firm,result,p) {
    if(result.invitation) {
      const item=firm.office.invitations.find(i=>i.id===result.invitation)
      result.code=issue(item.id,item.expires)
    }
    if(p.action==='cancelInvite') db.prepare('DELETE FROM codes WHERE invite=?').run(p.id)
    if(p.action==='release') {
      db.prepare('DELETE FROM sessions WHERE person=?').run(result.released)
      if(byPerson.get(result.released)) log(result.released,'Access ended with seat release')
      delete result.released
    }
    db.prepare('DELETE FROM codes WHERE expires<=?').run(Date.now())
  }
  function identity(secret) {
    const record=findSession.get(token(secret),Date.now())
    requireValue(record)
    return {...demoSession(record.person),expires:record.expires}
  }
  function begin(person) {
    const session=demoSession(person)
    view(load(),session)
    const secret=key()
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(secret),person,Date.now()+sessionMs)
    log(person,'Signed in')
    return secret
  }
  function logout(secret,expected) {
    transaction(()=>{
      if(expected!==undefined) requireValue(context(secret)===expected,'Sign-in changed. Reload this page.',409)
      const session=findSession.get(token(secret),Date.now())
      db.prepare('DELETE FROM sessions WHERE hash=?').run(token(secret))
      if(session) log(session.person,'Signed out')
    })
  }
  function attempt(handle) {
    requireValue(!busy,'Please wait and try again.',429)
    const now=Date.now()
    for(const [k,v] of active) if(v.until<=now) active.delete(k)
    const bucket=active.get(handle)||{until:now+60000,count:0}
    requireValue(++bucket.count<=6&&active.size<100,'Wait a minute and try again.',429)
    active.set(handle,bucket)
  }
  function self(secret,expected) {
    const session=identity(secret)
    requireValue(expected===context(secret),'Sign-in changed. Reload this page.',409)
    view(load(),session)
    return session
  }
  function details(secret) {
    const tag=context(secret),session=self(secret,tag)
    const others=db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE person=? AND hash<>? AND expires>?')
      .get(session.subject,token(secret),Date.now()).n
    return {signedIn:true,username:byPerson.get(session.subject).handle,context:tag,expires:session.expires,
      others,events:recent.all(session.subject)}
  }
  function signOutOthers(secret,p) {
    return transaction(()=>{
      const {subject}=self(secret,p.context)
      requireValue(p.confirmed===true,'Confirm before ending other sessions.',400)
      const change=db.prepare('DELETE FROM sessions WHERE person=? AND hash<>?').run(subject,token(secret))
      if(change.changes) log(subject,'Signed out other sessions')
      return details(secret)
    })
  }
  async function changePassword(secret,p) {
    const {subject}=self(secret,p.context)
    const record=byPerson.get(subject)
    requireValue(p.confirmed===true,'Confirm to sign out everywhere.',400)
    passphrase(p.password)
    passphrase(p.nextPassword)
    requireValue(p.nextPassword!==p.password,'Choose a different test passphrase.',400)
    attempt(record.handle)
    busy=true
    try {
      const current=await derive(p.password,record.salt)
      requireValue(timingSafeEqual(current,record.verifier),'Check the current test passphrase.',400)
      const salt=key()
      const verifier=await derive(p.nextPassword,salt)
      transaction(()=>{
        // Recheck the session, seat and credential after both asynchronous derivations.
        requireValue(self(secret,p.context).subject===subject)
        const update=db.prepare('UPDATE logins SET salt=?,verifier=? WHERE person=? AND salt=?')
          .run(salt,verifier,subject,record.salt)
        requireValue(update.changes===1)
        db.prepare('DELETE FROM sessions WHERE person=?').run(subject)
        log(subject,'Changed test passphrase and signed out everywhere')
      })
      active.delete(record.handle)
    } finally {busy=false}
  }
  async function authenticate(p) {
    requireValue(['join','login'].includes(p?.action),'Invalid account request.',400)
    const join=p.action==='join'
    const handle=typeof p.handle==='string'?p.handle.trim().toLowerCase():''
    requireValue(/^[a-z0-9][a-z0-9._-]{2,39}$/.test(handle),'Use a 3–40 character local username.',400)
    passphrase(p.password)
    attempt(handle)
    const hash=token(p.code)
    const invalid='This invitation is invalid or expired.'
    if(join) requireValue(findCode.get(hash,Date.now()),invalid,400)
    const record=findLogin.get(handle)
    const salt=join?key():record?.salt||key()
    busy=true
    try {
      const verifier=await derive(p.password,salt)
      const secret=transaction(()=>{
        if(!join) {
          const fresh=findLogin.get(handle)
          requireValue(record && fresh && record.person===fresh.person && fresh.salt===salt
            && timingSafeEqual(verifier,fresh.verifier),'Check your username and passphrase.')
          return begin(record.person)
        }
        const code=findCode.get(hash,Date.now())
        requireValue(code,invalid,400)
        requireValue(!findLogin.get(handle),'Choose another local username.',409)
        const firm=load()
        let person=firm.office.manager
        if(code.invite!=='setup') {
          const result=acceptInvitation(firm,code.invite)
          person=result.person
          save(firm,result)
        }
        db.prepare('INSERT INTO logins VALUES(?,?,?,?)').run(handle,person,salt,verifier)
        db.prepare('DELETE FROM codes WHERE hash=?').run(hash)
        return begin(person)
      })
      active.delete(handle)
      return secret
    } finally {busy=false}
  }
  return {identity,authenticate,logout,afterAction,bootstrap,details,signOutOthers,changePassword}
}
