// Only the loopback account server serves this module. No credentials on the public preview.
const token=document.body.dataset.local
const main=document.querySelector('main')
async function account(body) {
  const response=await fetch('/api/v1/account',{method:body?'POST':'GET',
    headers:{'X-Demo-Session':token,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,cache:'no-store'})
  const result=await response.json()
  if(!response.ok) throw new Error(result.error||'Sign in again.')
  return result
}
function entry(join=false) {
  document.body.classList.add('signing')
  main.innerHTML=`<section class="panel login"><div class="brand"><img src="/mark.svg" width="38" height="38" alt=""><div>Case Command<small>Professional</small></div></div>
    <form autocomplete="off"><h1>${join?'Join sample firm':'Local sign in'}</h1>
      <div class="notice">Local test accounts only. Use a fictional name and a unique test passphrase. Never enter client information.</div>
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
      location.replace('/')
    } catch(err) {
      form.querySelector('.error').textContent=err.message
      submit.disabled=false
    }
  }
}
let signedIn=false
try {signedIn=(await account()).signedIn} catch {entry()}
if(signedIn) {
  window.addEventListener('pageshow',e=>{if(e.persisted) location.reload()})
  document.addEventListener('click',async e=>{
    const button=e.target.closest('[data-action=logout]')
    if(!button) return
    button.disabled=true
    try {await account({action:'logout'});location.replace('/')}
    catch {button.textContent='Sign out failed. Retry';button.disabled=false}
  })
  await import('./app.mjs')
}
