// Only the loopback account server serves this module. No credentials on the public preview.
const token=document.body.dataset.local
const main=document.querySelector('main')
function reload(changed=false) {
  history.replaceState(changed?{passphraseChanged:true}:null,'','/')
  location.reload()
}
async function account(body) {
  const response=await fetch('/api/v1/account',{method:body?'POST':'GET',
    headers:{'X-Demo-Session':token,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,cache:'no-store'})
  const result=await response.json()
  if(!response.ok) throw Object.assign(new Error(result.error||'Sign in again.'),{status:response.status})
  return result
}
function entry(join=false,changed=false) {
  document.body.classList.add('signing')
  main.innerHTML=`<section class="panel login"><div class="brand"><img src="/mark.svg" width="38" height="38" alt=""><div>Case Command<small>Professional</small></div></div>
    <form autocomplete="off"><h1>${join?'Join sample firm':'Local sign in'}</h1>
      <div class="notice">Local test accounts only. Use a fictional name and a unique test passphrase. Never enter client information.</div>
      ${changed?'<div role="status">Passphrase changed. All sessions ended. Sign in with the new test passphrase.</div>':''}
      ${join?'<label>One-time setup or invitation code<input required name="code" autocomplete="off" spellcheck="false" maxlength="80"></label>':''}
      <label>Local username<input name="handle" required autocapitalize="none" autocomplete="username" minlength="3" maxlength="40" spellcheck="false"></label>
      <label>Test passphrase<input type="password" name="password" autocomplete="${join?'new-password':'current-password'}" required minlength="15" maxlength="128"></label>
      <small>Use 15–128 characters.</small><p role="alert" class="error"></p>
      <button class="primary" type="submit">${join?'Create local account':'Sign in'}</button>
      <button class="link" type="button">${join?'Back to sign in':'Use a setup or invitation code'}</button>
    </form></section>`
  const form=main.querySelector('form')
  form.querySelector('.link').onclick=()=>entry(!join)
  form.onsubmit=async e=>{
    e.preventDefault()
    const submit=form.querySelector('.primary')
    submit.disabled=true
    try {
      await account({...Object.fromEntries(new FormData(form)),action:join?'join':'login'})
      reload()
    } catch(err) {
      form.querySelector('.error').textContent=err.message
      submit.disabled=false
    }
  }
}
function localSettings(context) {
  const modal=document.querySelector('dialog')
  function failure(err,form) {
    if(err.status===401||err.status===409)return reload()
    if(form.isConnected)form.querySelector('.error').textContent=err.message
  }
  function show(info,screen='overview',message='') {
    if(!modal.open)return
    const rotate=screen==='change',revoke=screen==='others'
    const title=rotate?'Change test passphrase':revoke?'End other sessions':'Sign-in settings'
    const confirmation=rotate||revoke
    const field=(label,key,current=false)=>`<label>${label}<input type="password" name="${key}" autocomplete="${current?'current':'new'}-password" required minlength="15" maxlength="128"></label>`
    modal.innerHTML=`<div class="dialogHead"><h2 id="dialog-title">${title}</h2>
      <button type="button" class="link" data-action="cancel">Close</button></div>
      <form autocomplete="off" spellcheck="false">
        <div class="notice"><strong id="local-user"></strong><br>Local test account · This computer only</div>
        <div role="status" id="session-state"></div>
        ${confirmation?`
          ${rotate?field('Current test passphrase','password',true)+field('New test passphrase','nextPassword')+
            field('Repeat new test passphrase','repeat')+'<small>Use a unique test passphrase of 15–128 characters. Keep it for your next sign-in.</small>':''}
          <label class="check"><input type="checkbox" name="confirm" required>
            ${rotate?'Sign out everywhere, including this session.':'End my other sessions and keep this one open.'}</label>
        `:`<small id="session-expiry"></small>
          <button type="button" id="local-change" class="secondary">Change test passphrase</button>
          ${info.others?'<button type="button" id="local-revoke" class="secondary">End other sessions</button>':''}
          <details><summary>Recent account activity</summary><ol id="account-events"></ol></details>`}
        <p class="error" role="alert"></p>
        ${confirmation?`<div class="actions"><button type="button" id="local-back" class="secondary">Back</button>
          <button type="submit" class="primary">${rotate?'Change and sign out':'End other sessions'}</button></div>`:''}
      </form>`
    const form=modal.querySelector('form')
    const get=selector=>form.querySelector(selector)
    get('#local-user').textContent=info.username
    const summary=info.others===0?'No other sessions.':info.others===1?'1 other active session.':info.others+' other active sessions.'
    get('#session-state').textContent=message||summary
    if(!confirmation) {
      get('#session-expiry').textContent='This session expires '+new Date(info.expires).toLocaleString()+'.'
      for(const entry of info.events){
        const li=document.createElement('li')
        li.textContent=entry.action+' · '+new Date(entry.stamp).toLocaleString()
        get('#account-events').append(li)
      }
      get('#local-change').onclick=()=>show(info,'change')
      if(info.others)get('#local-revoke').onclick=()=>show(info,'others')
    }else get('#local-back').onclick=()=>show(info)
    form.onsubmit=async e=>{
      e.preventDefault()
      if(!confirmation||form.dataset.busy)return
      const body={context,action:rotate?'changePassword':'signOutOthers',confirmed:form.elements.confirm.checked}
      if(rotate){
        if(form.elements.nextPassword.value!==form.elements.repeat.value){
          get('.error').textContent='The new passphrases must match.'
          form.elements.repeat.focus()
          return
        }
        body.password=form.elements.password.value
        body.nextPassword=form.elements.nextPassword.value
      }
      form.dataset.busy='true'
      for(const el of form.elements)el.disabled=true
      try{
        const result=await account(body)
        if(rotate)reload(true)
        else if(form.isConnected)show(result,'overview','Other sessions ended. This session is still active.')
      }catch(err){
        if(rotate)form.elements.password.value=''
        failure(err,form)
      }finally{
        delete form.dataset.busy
        for(const el of form.elements)el.disabled=false
      }
    }
    modal.scrollTop=0
    form.querySelector('input,button')?.focus({preventScroll:true})
  }
  // The account entry module loads only in loopback mode. Keep local controls out of the static bundle.
  new MutationObserver(()=>{
    const logout=modal.querySelector('[data-action=logout]')
    if(!logout||modal.querySelector('#local-settings'))return
    const button=document.createElement('button')
    button.type='button'
    button.id='local-settings'
    button.className='secondary'
    button.textContent='Sign-in settings'
    logout.before(button)
    button.onclick=async()=>{
      const form=button.form
      button.disabled=true
      try{
        const info=await account()
        if(info.context!==context)return reload()
        if(button.isConnected)show(info)
      }catch(err){failure(err,form)}
      finally{button.disabled=false}
    }
  }).observe(modal,{childList:true})
}
let initial
try {initial=await account()} catch {
  const changed=history.state?.passphraseChanged===true
  if(changed)history.replaceState(null,'','/')
  entry(false,changed)
}
if(initial?.signedIn) {
  localSettings(initial.context)
  window.addEventListener('pageshow',e=>{if(e.persisted) location.reload()})
  document.addEventListener('click',async e=>{
    const button=e.target.closest('[data-action=logout]')
    if(!button) return
    button.disabled=true
    try {await account({action:'logout',context:initial.context});reload()}
    catch(err) {
      if([401,409].includes(err.status))return reload()
      button.textContent='Sign out failed. Retry'
      button.disabled=false
    }
  })
  await import('./app.mjs')
}
