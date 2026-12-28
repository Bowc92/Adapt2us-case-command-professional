// Only the loopback account server serves this module. No credentials on the public preview.
import {catalog,amount,price,planById,range,included} from './plans.mjs'
const token=document.body.dataset.local
const main=document.querySelector('main')
const publisher=document.querySelector('img#wordmark')?'<img class="publisher" src="/wordmark.webp" alt="ADAPT2US">':'<span class="publisher">ADAPT2US</span>'
const brand=`<div class="brand"><img src="/mark.svg" width="38" height="38" alt=""><div>Case Command<small>Professional</small></div>${publisher}</div>`
const nameRule=/^[\p{L}\p{M}\p{N} .&'’\u2010–-]+$/u
function focusHeading(container) {
  const heading=container.querySelector('h1,h2')
  heading.tabIndex=-1
  heading.focus({preventScroll:true})
  container.scrollTop=0
  if(container===main)window.scrollTo(0,0)
}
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
function practiceForm(container,practice,setup=false) {
  const min=setup?1:practice.reserved
  const batch=Number(document.body.dataset.batch)
  const max=(setup?0:practice.seats)+batch
  const opening=`<div class="dialogHead"><h2 id="dialog-title">Practice &amp; seats</h2>
    <button type="button" class="link" data-action="cancel">Close</button></div>`
  container.innerHTML=`${setup?'<section class="panel login onboarding">'+brand:opening}
    <form autocomplete="off" spellcheck="false" class="practice-form">
      ${setup?`<div><small class="step">Local sample · Step 1 of 2</small><h1>Set up your practice</h1>
        <p>Use fictional names. Your practice stays on this computer in an unencrypted file.</p></div>`:
        `<p>${min} ${min===1?'seat is':'seats are'} assigned or reserved. Only vacant seats can be removed. Existing matter permissions stay in place.</p>`}
      <label>Fictional firm name<input name="firm" minlength="2" maxlength="60" required></label>
      ${setup?'<label>Administrator display name<input name="administrator" minlength="2" maxlength="60" required></label>':''}
      <div class="seat-fields">
        <label>Sample plan<select name="plan">${catalog.plans.map(p=>
          `<option value="${p.id}" ${p.max&&min>p.max?'disabled':''}>${p.name} · ${range(p)}</option>`).join('')}</select></label>
        <label>Seats<input type="number" name="seats" inputmode="numeric" min="${min}" max="${max}" step="1" required></label>
      </div>
      <fieldset class="billing-cycle"><legend>Billing interval</legend>
        ${['Monthly','Annual'].map(s=>`<label><input type="radio" name="cycle" value="${s}" required><span>${s}</span></label>`).join('')}
      </fieldset>
      <div class="seat-quote" role="status" aria-atomic="true">
        <div><strong></strong><span></span></div><p></p><small></small>
      </div>
      ${setup?'':`<label class="check"><input type="checkbox" name="confirm" required>
        Apply these sample settings. Changing tiers can restrict document review and reports. Existing work is kept.</label>`}
      <p class="error" role="alert"></p>
      <button class="primary" type="submit">${setup?'Continue':'Save practice settings'}</button>
    </form>${setup?'</section>':''}`
  const form=container.querySelector('form')
  const {firm,administrator,plan,seats,cycle,confirm}=form.elements
  const error=form.querySelector('.error')
  const quote=selector=>form.querySelector('.seat-quote '+selector)
  firm.value=practice.firm
  if(setup)administrator.value=practice.administrator
  seats.value=practice.seats
  cycle.value=practice.cycle
  function update(){
    if(confirm)confirm.checked=false
    const count=seats.valueAsNumber
    const selected=catalog.plans.find(p=>count>=p.min&&(!p.max||count<=p.max))
    const valid=seats.validity.valid&&selected
    if(valid)plan.value=selected.id
    const annual=cycle.value==='Annual'
    quote('strong').textContent=valid?price(amount(selected,cycle.value)):'Check seats'
    quote('span').textContent=valid?'per firm / '+(annual?'year':'month'):''
    quote('p').textContent=valid?selected.name+' · '+count+(count===1?' seat':' seats')+' · '+
      (included(selected.id,'reports')?'Document review and firm reports':included(selected.id,'documents')?'Document review included':'Core matter tools'):
      'Choose a whole number from '+min+' to '+max+'. Add up to '+batch+' seats at a time.'
    quote('small').textContent=(valid&&annual?'Annual total is 12 times the monthly rate. ':'')+'Sample only. No payment is collected.'
  }
  plan.onchange=()=>{
    const selected=planById(plan.value)
    seats.value=Math.max(min,selected.min)
    update()
  }
  seats.oninput=update
  for(const radio of cycle)radio.onchange=update
  form.oninput=e=>{if(e.target!==confirm&&confirm)confirm.checked=false;error.textContent=''}
  update()
  form.onsubmit=async e=>{
    e.preventDefault()
    if(form.dataset.busy)return
    for(const input of setup?[firm,administrator]:[firm]){
      if(!nameRule.test(input.value)||(input.value.match(/[\p{L}\p{N}]/gu)||[]).length<2) {
        error.textContent='Use at least two letters or numbers. Leave out links and special symbols.'
        input.focus()
        return
      }
    }
    const state={firm:firm.value.trim(),seats:seats.valueAsNumber,cycle:cycle.value,plan:plan.value}
    if(setup)return entry(true,false,{...state,administrator:administrator.value.trim()})
    const body={...state,action:'updatePractice',context:initial.context,version:practice.version,confirmed:confirm.checked}
    form.dataset.busy='true'
    for(const input of form.elements)input.disabled=true
    try{
      await account(body)
      history.replaceState(null,'','/#team')
      location.reload()
    }catch(err){
      if(err.status===401)return reload()
      error.textContent=err.message
      confirm.checked=false
      if(err.status!==409)for(const input of form.elements)input.disabled=false
      delete form.dataset.busy
    }
  }
  focusHeading(container)
}
function startPractice(draft={firm:'Local practice',administrator:'Alex Morgan',plan:'professional',seats:4,cycle:'Monthly'}) {
  document.body.classList.add('signing')
  practiceForm(main,draft,true)
}
function entry(join=false,changed=false,setup) {
  document.body.classList.add('signing')
  main.innerHTML=`<section class="panel login">${brand}
    <form autocomplete="off">${setup?'<small class="step">Local sample · Step 2 of 2</small>':''}
      <h1>${setup?'Create administrator':join?'Join sample firm':'Local sign in'}</h1>
      ${setup?'<div class="seat-quote"><strong id="firm-name"></strong><p id="firm-plan"></p></div>':''}
      <div class="notice">${setup?'Copy the one-time code from the launch window. Keep your test passphrase for future sign-ins. There is no reset service.':'Local test accounts only. Use a fictional name and a unique test passphrase. Never enter client information.'}</div>
      ${changed?'<div role="status">Passphrase changed. All sessions ended. Sign in with the new test passphrase.</div>':''}
      ${join?`<label>${setup?'Administrator setup':'Invitation'} code<input required name="code" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="80"></label>`:''}
      <label>Local username<input name="handle" required autocapitalize="none" autocomplete="username" minlength="3" maxlength="40" spellcheck="false"></label>
      <label>Test passphrase<input type="password" name="password" autocomplete="${join?'new-password':'current-password'}" required minlength="15" maxlength="128"></label>
      <small>Use 15–128 characters.</small><p role="alert" class="error"></p>
      <button class="primary" type="submit">${join?'Create local account':'Sign in'}</button>
      <button class="link" type="button">${setup?'Back to practice details':join?'Back to sign in':'Use an invitation code'}</button>
    </form></section>`
  const form=main.querySelector('form')
  if(setup){
    const plan=planById(setup.plan)
    form.querySelector('#firm-name').textContent=setup.firm
    form.querySelector('#firm-plan').textContent=[plan.name,setup.seats+(setup.seats===1?' seat':' seats'),
      price(amount(plan,setup.cycle)),setup.cycle.toLowerCase(),'No charge'].join(' · ')
  }
  focusHeading(main)
  form.querySelector('.link').onclick=()=>setup?startPractice(setup):entry(!join)
  form.onsubmit=async e=>{
    e.preventDefault()
    const submit=form.querySelector('.primary')
    if(submit.disabled)return
    submit.disabled=form.querySelector('.link').disabled=true
    try {
      const body={...Object.fromEntries(new FormData(form)),action:join?'join':'login',setup}
      if(join)body.code=body.code.trim()
      await account(body)
      reload()
    } catch(err) {
      form.querySelector('.error').textContent=err.message
      submit.disabled=form.querySelector('.link').disabled=false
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
    if(initial.practice){
      const edit=document.createElement('button')
      edit.type='button'
      edit.id='local-practice'
      edit.className='secondary'
      edit.textContent='Practice & seats'
      button.before(edit)
      edit.onclick=async()=>{
        const form=edit.form
        edit.disabled=true
        try{
          const info=await account()
          if(info.context!==context||!info.practice)return reload()
          if(edit.isConnected&&modal.open)practiceForm(modal,info.practice)
        }catch(err){failure(err,form)}
        finally{edit.disabled=false}
      }
    }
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
  if(document.body.dataset.setup==='true')startPractice()
  else entry(false,changed)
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
