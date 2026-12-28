// On-device launcher for separate fictional practice logins. Never exposed by the web server.
import {mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {isAbsolute,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {localServer,storage} from './server.mjs'

export function practiceDirectory() {
  const root=process.platform==='win32'?process.env.LOCALAPPDATA:join(homedir(),'.local','share')
  if(!root||!isAbsolute(root))throw Error('Local profile directory unavailable.')
  return join(root,'ADAPT2US','Case Command Professional','Practice')
}
export async function openPractice(directory,port=0) {
  mkdirSync(directory,{recursive:true,mode:0o700})
  // The OS chooses a free loopback port. Hold a separate, empty SQLite file
  // exclusively so the lock is per practice and vanishes even after a crash.
  const lock=new DatabaseSync(join(directory,'launcher-lock.sqlite'))
  let db,server
  try{
    try{lock.exec('BEGIN EXCLUSIVE')}
    catch(err){
      if(err.errcode===5)throw Object.assign(Error('Practice already open.'),{code:'CCP_RUNNING'})
      throw err
    }
    db=storage(join(directory,'practice.sqlite'),{accounts:true})
    server=localServer(db)
    await new Promise((resolve,reject)=>{
      server.once('error',reject)
      server.listen(port,'127.0.0.1',()=>{
        server.off('error',reject)
        resolve()
      })
    })
    // A second launch must never rotate a setup code for an already running practice.
    const code=db.auth.bootstrap()
    const url='http://127.0.0.1:'+server.address().port+'/'
    let stopping=false
    return {url,code,stop(){
      if(stopping)return
      stopping=true
      server.close(()=>{db.close();lock.close()})
      server.closeAllConnections()
    }}
  }catch(err){
    if(server?.listening)server.close()
    db?.close()
    lock.close()
    throw err
  }
}

function openBrowser(url) {
  if(process.platform!=='win32'||process.env.CCP_NO_OPEN==='1')return
  const windows=process.env.SystemRoot
  if(!windows||!isAbsolute(windows))return
  const child=spawn(join(windows,'explorer.exe'),[url],{stdio:'ignore',windowsHide:true,detached:true})
  child.on('error',()=>console.log('Open the local address above in your browser.'))
  child.unref()
}
if(fileURLToPath(import.meta.url)===process.argv[1]){
  try{
    const directory=practiceDirectory()
    const practice=await openPractice(directory)
    console.log('\n  ADAPT2US  |  Case Command Professional')
    console.log('  LOCAL PRACTICE  -  Fictional information only\n')
    console.log('  Open '+practice.url+' on this computer.')
    console.log('  This sample saves to an unencrypted local database.')
    console.log('  Do not use client information or a real account password.\n')
    if(practice.code){
      console.log('  First sign-in')
      console.log('  Choose a fictional firm, seat count and sample plan. Select Continue.')
      console.log('  Copy this one-time administrator code. It expires in 30 minutes.\n')
      console.log('  '+practice.code+'\n')
      console.log('  Create your own test username and a test passphrase of 15-128 characters.')
      console.log('  To get a fresh setup code before registration, stop and reopen the practice.\n')
    }else console.log('  Sign in with your existing local test account.\n')
    console.log('  Keep this window open while working. Press Ctrl+C to stop the practice.')
    console.log('  Local files: '+directory+'\n')
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>practice.stop())
    openBrowser(practice.url)
  }catch(err){
    console.error(err.code==='CCP_RUNNING'
      ?'This practice is already running. Use the local address in the first practice window.'
      :'The practice could not start. Verify the local profile folder, permissions and database. Keep your existing files.')
    process.exitCode=1
  }
}
