import {icon} from './icons.mjs'
import {evidenceTools} from './evidence.mjs'
import {evidenceState} from './workflow.mjs'
import {catalog,amount,price,planById,range,features,included} from './plans.mjs'
import {jobTitles,fee,hourlyCents,unbilled} from './workflow.mjs'
import {sample,demoSession} from './sample.mjs'
import {dateKey,shift,monday,view,command,practices,kinds,roles} from './workflow.mjs'

const $=q=>document.querySelector(q)
const main=$('main'), modal=$('dialog'), token=document.body.dataset.local
const accounts=!!token&&document.body.dataset.accounts==='true'
const firm=token?null:sample()
let session=demoSession(), w, selected='', page='overview', tab='Summary', filter='All', query='', day=dateKey()
let docs=[], events=[], time=[], timer
const today=()=>dateKey()
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=(day,opts={month:'short',day:'numeric'})=>new Date(day+'T12:00:00').toLocaleDateString('en-US',opts)
const full=day=>fmt(day,{weekday:'long',month:'long',day:'numeric',year:'numeric'})
const clock=s=>new Date('2000-01-01T'+s).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})
const hours=n=>Math.floor(n/60)+'h '+String(n%60).padStart(2,'0')+'m'
const sum=list=>list.reduce((a,t)=>a+t.minutes,0)
const person=id=>w.people.find(p=>p.id===id) || {name:'Former member'}
const byId=id=>w.matters.find(m=>m.id===id)
const current=()=>byId(selected)
const isLaw=m=>w.user.attorney && ['Attorney','Owner'].includes(m.role)
const writes=m=>m.role!=='Viewer' && m.status==='Active'
const avatar=id=>`<span class="avatar avatar-${id}">${esc(person(id).name.split(' ').map(s=>s[0]).join(''))}</span>`
const badge=s=>`<span class="badge ${s.toLowerCase().split(' ')[0]}">${esc(s)}</span>`
const btn=(action,label,ic='',cls='',id='')=>`<button data-action="${action}" data-id="${id}" class="${cls}">${ic?icon(ic,17):''}${label}</button>`
const ib=(action,label,ic,id='')=>`<button data-action="${action}" data-id="${id}" class="icon" aria-label="${esc(label)}" title="${esc(label)}">${icon(ic)}</button>`
const link=(action,label,id='')=>`<button data-action="${action}" data-id="${id}" class="link">${label}${icon('arrow',15)}</button>`
const empty=msg=>`<p class="empty">${msg}</p>`
const navItems={overview:'Overview',matters:'Matters',clients:'Clients',calendar:'Calendar',documents:'Documents',time:'Time entries',billing:'Client billing',conflict:'Conflict search',activity:'Activity',team:'Users & seats',reports:'Reports',plans:'Plans & pricing'}
function toast(message) {
  clearTimeout(timer)
  $('#toast').textContent=message
  timer=setTimeout(()=>$('#toast').textContent='',3500)
}
async function request(p) {
  if(token) {
    const headers={'Content-Type':'application/json','X-Demo-Session':token}
    if(accounts&&w) {
      headers['X-Active-Person']=w.user.id
      if(w.seatAssignment) headers['X-Active-Seat']=w.seatAssignment
    }
    const r=await fetch('/api/v1/workspace',{method:p?'POST':'GET',headers,body:p?JSON.stringify(p):undefined})
    const data=await r.json()
    if(accounts&&(r.status===401||r.ok&&w&&changedAccount(w,data.workspace))) {
      location.replace('/')
      throw new Error('Session changed.')
    }
    if(!r.ok) throw new Error(data.error)
    w=data.workspace
    return data.result
  }
  const result=p?command(firm,session,p):{}
  w=view(firm,session)
  return result
}
function changedAccount(before,next) {
  return before.user.id!==next.user.id||before.seatAssignment!==next.seatAssignment
}
function lists() {
  const flat=key=>w.matters.flatMap(m=>m[key].map(e=>({...e,m})))
  events=flat('events').sort((a,b)=>(a.day+a.clock).localeCompare(b.day+b.clock))
  docs=flat('documents').map(d=>({...d,...d.versions.at(-1)})).sort((a,b)=>b.at.localeCompare(a.at))
  time=flat('time').sort((a,b)=>b.day.localeCompare(a.day))
}
function linkedPage() {
  if(location.hash==='#team'&&w?.office) return 'team'
  if(location.hash==='#billing'&&w?.matters.some(m=>m.role!=='Viewer')) return 'billing'
  return location.hash==='#plans'?'plans':'overview'
}
function navigate(target,id='',mode='All',updateUrl=true) {
  evidence.reset()
  const hash=['plans','team','billing'].includes(target)?'#'+target:''
  if(updateUrl&&location.hash!==hash) history.pushState(null,'',location.pathname+hash)
  modal.close()
  document.body.classList.remove('menu')
  page=target; selected=id; tab='Summary'; filter=mode; query=''; day=today()
  render()
  window.scrollTo(0,0)
  main.focus({preventScroll:true})
}
function frame() {
  const pending=included(w.plan,'documents')?docs.filter(d=>d.state==='Pending').length:0
  const pendingEvidence=evidenceQueue().length>0
  $('#nav').innerHTML=`<div class="firm">${icon('building',20)}${esc(w.name)}</div>
  <div class="navTitle">Workspace</div>`+Object.entries(navItems).map(([key,label])=>{
    if(key==='conflict' && !w.user.attorney) return ''
    if(key==='billing'&&!w.matters.some(item=>item.role!=='Viewer')) return ''
    if((key==='team'||key==='reports')&&!w.office) return ''
    return (key==='conflict'?'<div class="navTitle">Firm tools</div>':'')+
      `<button data-action="nav" data-id="${key}" ${key===(page==='matter'?'matters':page)?'aria-current="page"':''}>${icon(key)}${label}${key==='documents'&&pending?'<b>'+pending+'</b>':''}</button>`
  }).join('')
  $('#help').innerHTML=icon('help',17)+' About this preview'
  $('#bar').innerHTML=`${ib('menu','Toggle navigation','menu')}
    <button class="mobileBrand" data-action="nav" data-id="overview">Case Command<small>Professional</small></button>
    <button class="search" aria-label="Search workspace" data-action="search">${icon('search')}<span>Search matters, clients, documents…</span><kbd>Ctrl K</kbd></button>
    <div class="spacer"></div>
    <button class="preview" data-action="help">${token?'Local sample':'Sample only'}<span> · ${token?'Saved locally':'Resets on reload'}</span></button>
    <button class="icon alerts" data-action="alerts" aria-label="Notifications">${icon('bell',21)}${pending||pendingEvidence||events.some(e=>!e.done&&e.day<=today())?'<i></i>':''}</button>
    <button class="profile" data-action="profile" aria-label="Preview profile">${avatar(w.user.id)}<span>${esc(w.user.name)}<small>${esc(w.user.position)}</small></span>${icon('down',15)}</button>`
}
function top(title,sub,actions='') {
  return `<div class="top"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div><div class="actions">${actions}</div></div>`
}
const add=(action,name)=>btn(action,name,'plus','primary')
const newMatter=()=>w.user.attorney?add('new','New matter'):''
const canWrite=()=>w.matters.some(writes)
const panel=(title,body,extra='',cls='')=>`<section class="panel ${cls}"><div class="panelTop"><h2>${title}</h2>${extra}</div>${body}</section>`
const weekTime=()=>time.filter(e=>e.day>=monday(today())&&e.day<=today())
function stat(action,title,amount,caption,ic,tone) {
  return `<button class="stat ${tone}" data-action="${action}"><span class="tile">${icon(ic,21)}</span><span>${title}<strong>${amount}</strong><small>${caption}</small></span></button>`
}
function evidenceQueue() {
  return w.matters.filter(m=>isLaw(m)&&m.status==='Active').map(m=>({
    m,count:m.evidence.filter(item=>evidenceState(item)==='Pending').length
  })).filter(row=>row.count)
}
function evidenceLinks() {
  return evidenceQueue().map(({m,count})=>
    `<button class="row" data-action="openRegister" data-id="${m.id}"><span class="fileIcon">${icon('folder',21)}</span><span class="rowMain"><strong>${esc(m.title)}</strong><small>${count} pending evidence ${count===1?'entry':'entries'}</small></span>${icon('right',16)}</button>`).join('')
}
function overview() {
  const open=w.matters.filter(m=>m.status==='Active')
  const intake=w.matters.filter(m=>m.status==='Intake').length
  const due=events.filter(e=>!e.done&&e.kind==='Deadline'&&e.day>=today()&&e.day<=shift(today(),6))
  const overdue=events.filter(e=>!e.done&&e.day<today())
  const pending=included(w.plan,'documents')?docs.filter(d=>d.state==='Pending'):[]
  const week=weekTime()
  return top('Firm overview',full(today()),(canWrite()?btn('log','Log time','timer','secondary'):'')+newMatter())+
    `<div class="stats">
      ${stat('active','Active matters',open.length,intake+' in intake','matters','blue')}
      ${stat('due','Deadlines',due.length,'Next 7 days','calendar','orange')}
      ${included(w.plan,'documents')?stat('pending','Pending review',pending.length,'Documents','review','violet'):stat('navPlans','Document review','Upgrade','Professional or above','review','violet')}
      ${stat('week','Time this week',hours(sum(week)),hours(sum(week.filter(e=>e.billable)))+' billable','time','green')}
    </div>
    ${overdue.length?btn('overdue',overdue.length+' overdue calendar items · Review now','bell','warning'):''}
    <div class="split">
      ${panel('Agenda',weekBar()+eventList(events.filter(e=>e.day===day)),link('nav','View calendar','calendar'),'agenda')}
      ${panel('Review queue',evidenceLinks()+(included(w.plan,'documents')?docList(pending.slice(0,4),true):reviewNotice()),included(w.plan,'documents')?link('pending','Documents'):'','queue')}
    </div>`+
    panel('Recent matters',matterTable([...w.matters].sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,5)),link('nav','All matters','matters'))
}
function weekBar() {
  const start=monday(day)
  return `<div class="week">${ib('prev','Previous week','left')}${Array.from({length:7},(_,i)=>{
    const key=shift(start,i)
    return `<button data-action="day" data-id="${key}" class="${day===key?'chosen':''} ${key===today()?'today':''}" aria-label="${full(key)}" aria-pressed="${key===day}"><small>${fmt(key,{weekday:'short'})}</small>${Number(key.slice(-2))}<i class="${events.some(e=>!e.done&&e.day===key)?'scheduled':''}"></i></button>`
  }).join('')}${ib('next','Next week','right')}</div>`+
    (day!==today()?`<div class="chosenDay">${full(day)}${btn('today','Today','','link')}</div>`:'')
}
function eventList(items,showDate=false) {
  return items.map(e=>`<div class="row event ${e.done?'done':''}">
    <div class="clock">${showDate?'<small>'+fmt(e.day)+'</small>':''}${clock(e.clock)}</div>
    <button class="rowMain ${e.kind}" data-action="event" data-kind="${e.done?'Done':e.kind}" data-id="${e.id}"><strong>${esc(e.title)}</strong><small>${esc(e.m.title)}</small></button>
    ${badge(e.done?'Done':e.kind)}${writes(e.m)?ib('toggle',e.done?'Reopen '+e.title:'Complete '+e.title,e.done?'check':'dot',e.id):avatar(e.assignee)}
  </div>`).join('') || empty('No calendar items here.')
}
function docList(list,compact=false) {
  return list.map(d=>`<button class="row doc" data-action="document" data-id="${d.id}">
    <span class="fileIcon">${icon('documents',21)}</span><span class="rowMain"><strong>${esc(d.title)}</strong>
    <small>${esc(d.m.title)}</small><small class="author">${esc(person(d.author).name)} · v${d.versions.length} · ${fmt(dateKey(new Date(d.at)))}</small></span>
    ${compact?'':badge(d.state)}${icon('right',16)}</button>`).join('') || empty('No documents in this view.')
}
function matterTable(rows) {
  if(!rows.length) return empty('No matching matters.')
  return `<div class="matterGrid labels"><span>Matter</span><span>Client</span><span>Lead attorney</span><span>Next deadline</span><span>Status</span><span></span></div>`+rows.map(m=>{
    const due=events.find(e=>e.m===m&&!e.done&&e.kind==='Deadline')
    return `<button class="matterGrid record" data-action="matter" data-id="${m.id}">
      <span class="matterTitle">${icon('folder',20)}<span><strong>${esc(m.title)}</strong><small>${m.number} · ${esc(m.practice)}</small></span></span>
      <span>${esc(m.client)}</span><span class="lead">${avatar(m.lead)}${esc(person(m.lead).name)}</span>
      <span class="${due&&due.day<today()?'late':''}">${due?fmt(due.day,{month:'short',day:'numeric',year:'numeric'}):'—'}</span>
      ${badge(m.status)}${icon('right',16)}</button>`
  }).join('')
}
function toolbar(options,prompt='Filter results') {
  return `<div class="toolbar"><label>${icon('search',17)}<input aria-label="${prompt}" id="query" type="search" autocomplete="off" placeholder="${prompt}" value="${esc(query)}"></label><select id="filter" aria-label="Filter by type">${opts(options,filter)}</select></div>`
}
const opts=(items,value)=>items.map(i=>{
  const [v,label]=Array.isArray(i)?i:[i,i]
  return `<option value="${esc(v)}" ${v===value?'selected':''}>${esc(label)}</option>`
}).join('')
const matches=(...strings)=>strings.join(' ').toLowerCase().includes(query.toLowerCase().trim())
const matchMatter=m=>matches(m.title,m.client,m.opposing,m.practice,m.number,m.reference,person(m.lead).name)
function activity(mats) {
  return mats.flatMap(m=>m.audit.map(a=>({...a,m}))).sort((a,b)=>b.at.localeCompare(a.at)).map(a=>`<button class="row" data-action="matter" data-id="${a.m.id}">${avatar(a.actor)}<span class="rowMain"><strong>${esc(a.action)}</strong><small>${esc(a.m.title)} · ${esc(person(a.actor).name)} · ${new Date(a.at).toLocaleString()}</small>${a.detail?'<small>'+esc(a.detail)+'</small>':''}</span></button>`).join('')||empty('No activity yet.')
}
function timeList(items) {
  return `<div class="totals">${hours(sum(items))} total · ${hours(sum(items.filter(e=>e.billable)))} billable</div>`+
    (items.map(e=>`<button class="row" data-action="matter" data-id="${e.m.id}">${avatar(e.actor)}<span class="rowMain"><strong>${esc(e.note)}</strong><small>${esc(e.m.title)} · ${esc(person(e.actor).name)} · ${esc(e.day)}</small></span><span>${hours(e.minutes)}<small>${e.billable?'Billable':'Non-billable'}</small></span></button>`).join('')||empty('No time recorded.'))
}
function results() {
  if(page==='matters') return matterTable(w.matters.filter(m=>(filter==='All'||m.status===filter)&&matchMatter(m)))
  if(page==='clients') {
    const names=[...new Set(w.matters.map(m=>m.client))].sort()
    return names.filter(n=>matches(n)).map(n=>`<details><summary>${esc(n)} <small>${w.matters.filter(m=>m.client===n).length} matter(s)</small></summary>${matterTable(w.matters.filter(m=>m.client===n))}</details>`).join('')||empty('No matching clients.')
  }
  if(page==='documents') return docList(docs.filter(d=>(filter==='All'||d.state===filter)&&(matches(d.title)||matchMatter(d.m))))
  if(page==='calendar') {
    const list=events.filter(e=>(matches(e.title,person(e.assignee).name)||matchMatter(e.m))&&(
      filter==='All'||(filter==='Selected day'&&e.day===day)||(filter==='Upcoming'&&e.day>=today()&&!e.done)||
      (filter==='Overdue'&&e.day<today()&&!e.done)||(filter==='Deadlines'&&e.kind==='Deadline'&&e.day>=today()&&e.day<=shift(today(),6)&&!e.done)||
      (filter==='Completed'&&e.done)))
    return (filter==='Selected day'?weekBar():'')+eventList(list,true)
  }
  if(page==='time') return timeList((filter==='This week'?weekTime():time).filter(t=>(filter!=='Billable'||t.billable)&&(matches(t.note,person(t.actor).name)||matchMatter(t.m))))
}
function statements(m) {
  const scope=(m?[m]:w.matters).filter(item=>item.role!=='Viewer')
  const ready=scope.filter(item=>writes(item)&&unbilled(item).length)
  const bills=scope.flatMap(item=>item.statements.map(bill=>({...bill,matter:item}))).sort((a,b)=>b.created.localeCompare(a.created))
  const queue=ready.map(item=>`<div class="row billItem">${icon('time')}<span class="rowMain">
      <strong>${esc(item.title)}</strong><small>${esc(item.client)} · ${hours(sum(unbilled(item)))} billable</small></span>
      ${btn('prepareStatement','Prepare draft','plus','secondary',item.id)}</div>`).join('')
  const ledger=bills.map(b=>`<button class="row billItem" data-action="bill" data-id="${b.id}">
      <span class="rowMain"><strong>${esc(b.matter.title)}</strong><small>${b.number} · ${fmt(dateKey(new Date(b.created)))}</small></span>
      <strong>${price(b.cents)}</strong>${badge(b.state)}${icon('right',16)}</button>`).join('')
  return panel('Unbilled work',queue||empty('No unbilled entries on active matters.'),(!m&&canWrite())?btn('log','Log time','timer','secondary'):'')+
    panel('Fee statements',ledger||empty('Prepare a draft from billable time above.'))
}
function prepareStatement(m) {
  const items=unbilled(m)
  dialog('Prepare fee statement',note(esc(m.title)+' · '+esc(m.client))+
    input('rate','Hourly rate in USD','','number','min="0.01" max="99999.99" step="0.01"')+
    '<fieldset class="billLines"><legend>Billable entries</legend>'+
    items.map(e=>`<label class="check"><input type="checkbox" name="work" value="${e.id}" checked>
      <span>${esc(e.note)}<small>${e.day} · ${esc(person(e.actor).name)} · ${hours(e.minutes)}</small></span></label>`).join('')+
    '</fieldset><output id="estimate" class="totals" aria-live="polite"></output>'+
    '<small>Each line rounds to the nearest cent. Drafts reserve the selected time until voided. No payment or message will be sent.</small>',
    'Prepare draft',(data,form)=>save({action:'prepareStatement',rate:data.rate,entries:new FormData(form).getAll('work')},m,'Draft ready for review'))
  const form=modal.querySelector('form')
  const estimate=()=>{
    const data=new FormData(form)
    const selected=new Set(data.getAll('work'))
    const list=items.filter(e=>selected.has(e.id))
    const output=form.querySelector('output')
    try {
      const rate=hourlyCents(data.get('rate'))
      output.textContent=hours(sum(list))+' · '+price(list.reduce((n,e)=>n+fee(e.minutes,rate),0))
    } catch {output.textContent=hours(sum(list))+' selected · Enter a rate'}
  }
  form.addEventListener('input',estimate)
  estimate()
}
function billDetail(id) {
  const m=w.matters.find(c=>c.statements.some(b=>b.id===id))
  const bill=m.statements.find(b=>b.id===id)
  const edit=isLaw(m)&&m.status==='Active'
  const rows=bill.lines.map(e=>`<div class="row"><span class="rowMain"><strong>${esc(e.note)}</strong><small>${e.day} · ${esc(e.worker)} · ${hours(e.minutes)}</small></span>${price(e.cents)}</div>`).join('')
  const status=bill.state==='Voided'?'Voided by '+person(bill.voidedBy).name+' · '+bill.reason:bill.reviewer?'Approved by '+person(bill.reviewer).name:'Awaiting attorney review'
  dialog(bill.number,note('Sample only · No payment is due.')+link('matter',esc(m.title),m.id)+
    `<strong>${esc(m.client)} · ${price(bill.rate)} per hour</strong><div class="billDetail">${rows}</div>
    <div class="totals">${hours(sum(bill.lines))} · ${price(bill.cents)}</div>
    <p>${esc(status)}</p><div class="actions">
    ${edit&&bill.state==='Draft'?btn('approveStatement','Approve','check','primary',id):''}
    ${isLaw(m)&&bill.state==='Approved'?btn('exportStatement','Download statement','download','primary',id):''}
    ${edit&&bill.state!=='Voided'?btn('voidStatement','Void','','secondary',id):''}</div>`)
}
async function statementAction(action,id) {
  const m=w.matters.find(c=>c.statements.some(b=>b.id===id))
  const bill=m.statements.find(b=>b.id===id)
  if(action==='exportStatement') {
    const {statement:s}=await save({action,id},m,'Sample statement downloaded')
    const content=['SAMPLE ONLY · NO PAYMENT DUE',s.firm,s.number,s.title,'Client: '+s.client,
      'Approved: '+s.approved,'Hourly rate: '+price(s.rate),'',
      ...s.lines.map(e=>[e.day,e.worker,hours(e.minutes),price(e.cents),e.note].join(' | ')),
      '','Total: '+price(s.cents)+' USD'].join('\n')
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}))
    a.download=s.number+'-sample.txt'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
    return
  }
  const voiding=action==='voidStatement'
  dialog(voiding?'Void statement':'Approve statement',note(bill.number+' · '+price(bill.cents))+
    (voiding?area('reason','Reason for voiding'):'')+
    checkbox('confirmed',voiding?'Release the time entries and keep the voided statement in history.':'I reviewed the entries and approve this sample statement.'),
    voiding?'Void statement':'Record approval',data=>save({...data,action,id,confirmed:!!data.confirmed},m,'Statement updated'))
}
function details(m) {
  const canSeeEvidence=m.role!=='Viewer'&&m.status!=='Intake'&&included(w.plan,'evidence')
  const tabs=['Summary','Calendar',...(canSeeEvidence?['Evidence']:[]),'Documents','Time',...(m.role==='Viewer'?[]:['Billing']),'Team','Activity']
  const ev=events.filter(e=>e.m===m), ds=docs.filter(d=>d.m===m)
  const write=writes(m),law=isLaw(m),active=m.status==='Active'
  const editDocs=write&&included(w.plan,'documents')
  const actions=(law&&m.status!=='Intake'?btn('export','Export','download','secondary'):'')+
    (law&&m.status==='Intake'?btn('screen','Review intake','conflict','primary'):'')+
    (write?btn('log','Log time','timer','primary'):'')
  let body=''
  if(tab==='Summary') {
    const records=[['Client',m.client],['Opposing party',m.opposing],['Practice area',m.practice],['Lead attorney',person(m.lead).name],['Court',m.court],['Court reference',m.reference]]
    body=panel('Matter details',`<dl>${records.map(([title,v])=>'<div><dt>'+title+'</dt><dd>'+esc(v||'—')+'</dd></div>').join('')}</dl>`+
      (law && m.status!=='Intake'?`<div class="inset">${btn(active?'closeCase':'reopen',active?'Close matter':'Reopen matter','','secondary')}</div>`:''),badge(m.status))+
      (active?`<div class="split">${panel('Open calendar items',eventList(ev.filter(e=>!e.done),true),write?btn('addEvent','Add item','plus','link'):'')}${panel('Documents',docList(ds,true),editDocs?btn('draft','New draft','plus','link'):'')}</div>`:
        panel('Matter status',empty(m.status==='Intake'?'An attorney must review potential conflicts before work begins.':'Closed matters are read-only. A matter attorney can reopen this record.')))
  }
  if(tab==='Calendar') {
    const download=law&&active&&ev.some(e=>!e.done)
      ? '<div class="inset">'+btn('calendarExport','Download calendar','download','secondary')+'</div>' : ''
    body=panel('Calendar',download+eventList(ev,true),write?add('addEvent','Add item'):'')
  }
  if(tab==='Documents') body=panel('Documents',reviewNotice()+docList(ds),editDocs?add('draft','New draft'):'')
  if(tab==='Summary'&&canSeeEvidence) {
    const pending=m.evidence.filter(item=>evidenceState(item)==='Pending').length
    body+=`<button class="evidence-shortcut" data-action="tab" data-id="Evidence">
      ${icon('folder',21)}<span>Evidence timeline<small>${m.evidence.length} recorded · ${pending} awaiting review</small></span>${icon('right',18)}</button>`
  }
  if(tab==='Evidence'&&canSeeEvidence) body=evidence.timeline(m)
  if(tab==='Time') body=panel('Time entries',timeList(time.filter(e=>e.m===m)))
  if(tab==='Billing') body=statements(m)
  if(tab==='Activity') body=panel('Matter history',activity([m]))
  if(tab==='Team') body=panel('Matter access',m.team.map(t=>`<div class="row">${avatar(t.id)}<span class="rowMain"><strong>${esc(person(t.id).name)}</strong><small>${esc(person(t.id).position)}</small></span>${esc(t.role)}</div>`).join(''),m.role==='Owner'?btn('grant','Manage access','clients','secondary'):'')
  if(tab==='Team' && m.role==='Owner' && m.status==='Active') {
    body+=panel('Lead attorney','<div class="inset">'+(successors(m).length?
      btn('transferLead','Transfer lead','team','secondary'):
      'To transfer the lead, give another seated attorney the Attorney role in Manage access.')+'</div>')
  }
  return btn('back','Matters','left','link')+top(m.title,m.number+' · '+m.practice+' · Your role is '+m.role,actions)+
    `<div class="tabs" role="group" aria-label="Matter sections">${tabs.map(t=>
      '<button data-action="tab" data-id="'+t+'" aria-pressed="'+(t===tab)+'" class="'+(t===tab?'on':'')+'">'+t+'</button>').join('')}</div>`+body
}
function conflictResults(result) {
  return `<div class="notice">Name matches are a starting point. Review aliases, relationships and restricted records separately.</div>
  ${result.restricted?'<p class="late">Potential match on a restricted matter. Contact the firm administrator.</p>':''}
  ${result.matches.map(hit=>`<div class="row"><span class="rowMain"><strong>${esc(hit.title)}</strong><small>${esc(hit.parties.join(', '))}</small></span></div>`).join('')||empty('No visible name matches. This does not clear a conflict.')}`
}
let cycle='Monthly'
function reviewNotice() {
  return included(w.plan,'documents')?'':`<div class="inset">Previous drafts remain readable. New revisions and attorney decisions require Professional or Enterprise.<br>${link('nav','Compare plans','plans')}</div>`
}
function reports() {
  const heading=top('Firm reports','All matters · Firm administrator only')
  if(!included(w.plan,'reports')) return heading+panel('Enterprise feature',`<div class="inset">Compare firm-wide caseload, outstanding work and time across your practice.<br>${link('nav','Compare plans','plans')}</div>`)
  request({action:'report'}).then(result=>{
    const area=$('#report')
    if(!area || page!=='reports') return
    const rows=[['Active matters',result.Active],['In intake',result.Intake],['Closed matters',result.Closed],['Open deadlines',result.deadlines],['Awaiting attorney review',result.pending],['All recorded time',hours(result.minutes)],['Billable time',hours(result.billable)],['Non-billable time',hours(result.minutes-result.billable)]]
    area.innerHTML=panel('All-time totals',rows.map(([label,n])=>`<div class="row"><span class="rowMain">${label}</span><strong>${n}</strong></div>`).join(''))
  }).catch(e=>toast(e.message))
  return heading+'<div id="report" role="status">Loading firm totals…</div>'
}
function pricing() {
  const tiers=catalog.plans
  const activePlan=planById(w.plan)
  const toggle=`<div class="cycles" role="group" aria-label="Billing period">${['Monthly','Annual'].map(c=>`<button aria-pressed="${cycle===c}" data-action="cycle" data-id="${c}">${c}</button>`).join('')}</div>`
  return top('Plans & pricing','Case Command Professional for attorneys and law firms',toggle)+
    `<section class="pricing">${tiers.map(plan=>{
      const active=plan===activePlan
      return `<article class="panel tier ${active?'selected':''}"><div class="tierTitle"><h2>${plan.name}</h2>${active?'<span>Sample plan</span>':''}</div>
        <p>${range(plan)}</p>
        <div class="price">${price(amount(plan,cycle))}</div>
        <small>USD per ${cycle==='Annual'?'year':'month'}</small>
        ${w.office?btn('choosePlan',active&&w.office.cycle===cycle?'Manage seats':'Try in sample',active&&w.office.cycle===cycle?'team':'plans',active?'primary':'secondary',plan.id):''}</article>`
    }).join('')}</section>
    <p class="terms">Annual totals use 12 times the monthly price. The preview does not accept payments or activate subscriptions.</p>
    ${panel('Compare features',`<div class="compare"><div class="compareRow"><strong>Feature</strong>${tiers.map(p=>'<strong>'+p.name+'</strong>').join('')}</div>
    ${features.map(([key,name])=>`<div class="compareRow"><span>${name}</span>${tiers.map(plan=>included(plan.id,key)?`<span class="yes" aria-label="Included">${icon('check',19)}</span>`:'<span aria-label="Unavailable">—</span>').join('')}</div>`).join('')}</div>`)}
    <div class="contact"><div><strong>Questions about a plan?</strong><small>Share business contact details only. Keep client and case information private.</small></div><a class="secondary" href="https://adapt2us.com/contact/" rel="noopener noreferrer" target="_blank">Contact ADAPT2US ↗</a></div>`
}
function responsibilities(id) {
  // Firm administration alone does not grant access to a restricted matter.
  const active=w.matters.filter(m=>m.status==='Active')
  const leads=active.filter(m=>m.lead===id).length
  const open=active.reduce((n,m)=>n+m.events.filter(e=>!e.done&&e.assignee===id).length,0)
  if(!leads&&!open) return ''
  return `In matters you can see, this person leads ${leads} active ${leads===1?'matter':'matters'} and has ${open} open calendar ${open===1?'item':'items'}.`
}
function team() {
  const office=w.office, seats=office.seats, plan=planById(office.plan)
  const free=seats.filter(s=>!s.holder&&!s.invitation)
  const pending=office.invitations.filter(i=>i.status==='Pending')
  const canInvite=free.length||!plan.max||seats.length<plan.max
  const waiting=w.people.filter(p=>!p.seated)
  return top('Users & seats','Only the sample firm administrator can manage seats.',
    ((!plan.max||seats.length<plan.max)?btn('seat','Add seat','plus','secondary'):'')+(!accounts?btn('person','Create user','team','secondary'):'')+
    (canInvite?btn('invite','Invite teammate','team','primary'):''))+
    panel(plan.name+' · '+office.cycle,`<div class="seatSummary">
      <div><strong>${seats.filter(s=>s.holder).length}</strong>Assigned</div>
      <div><strong>${pending.length}</strong>Invited</div>
      <div><strong>${free.length}</strong>Vacant</div>
      <div><strong>${plan.max||'11+'}</strong>${plan.max?'Plan limit':'Enterprise seats'}</div></div>
      <div class="inset">${canInvite?'A seat gives firm access.':'All seats are taken. Release a seat or cancel a pending invitation to invite someone else.'} Open a matter’s Team tab to grant access to that matter.</div>`,link('nav','Plans & pricing','plans'))+
    (pending.length?panel('Pending invitations',pending.map(i=>`<div class="row inviteRow">${icon('team')}<span class="rowMain"><strong>${esc(i.name)}</strong><small>${esc(i.position)} · Expires ${new Date(i.expires).toLocaleString()}</small></span>
      <div class="actions">${accounts?'':btn('simulateAccept','Try acceptance','','secondary',i.id)}${btn('cancelInvite','Cancel invitation','','link',i.id)}</div></div>`).join('')):'')+
    panel('Seats',seats.map((s,i)=>{
      const p=s.holder?person(s.holder):null
      if(s.invitation) return `<div class="row seat">${icon('team')}<span class="rowMain"><strong>${esc(pending.find(inv=>inv.id===s.invitation).name)}</strong><small>Seat ${i+1} · Reserved</small></span>${badge('Pending')}</div>`
      return `<div class="row seat">${p?avatar(p.id):icon('team')}<span class="rowMain"><strong>${esc(p?.name||'Vacant seat')}</strong>
       <small>Seat ${i+1} · ${p?esc(p.position):'Available'}${s.holder===office.manager?' · Administrator':''}</small></span>
       ${p?(p.id!==office.manager?btn('release','Release','','link',s.id):''):`<div class="actions">${waiting.length?btn('assign','Assign','','link',s.id):btn('invite','Invite','','link',s.id)}${seats.length>(plan.min||1)?ib('removeSeat','Remove vacant seat','close',s.id):''}</div>`}</div>`
    }).join(''))+
    (waiting.length?panel('Users without seats',waiting.map(p=>`<div class="row seat">${avatar(p.id)}<span class="rowMain"><strong>${esc(p.name)}</strong><small>${esc(p.position)} · No access</small><small class="responsibility">${responsibilities(p.id)}</small></span>
    ${free.length?btn('assignUser','Assign seat','','link',p.id):''}</div>`).join('')):'')+
    panel('Seat history',office.audit.map(a=>`<div class="row"><span class="rowMain"><strong>${esc(a.action)} · ${esc(a.detail)}</strong><small>${esc(person(a.actor).name)} · ${new Date(a.at).toLocaleString()}</small></span></div>`).join('')||empty('No seat changes yet.'))
}
function manageTeam(key,id) {
  const o=w.office, plan=planById(id)
  const update=async(data,msg)=>{
    await save({...data,version:o.version},o,msg)
    if(key==='choosePlan') navigate('team')
  }
  if(key==='choosePlan') {
    if(o.plan===id && o.cycle===cycle) {navigate('team');return}
    const excess=plan.max?o.seats.filter(s=>s.holder||s.invitation).length-plan.max:0
    if(excess>0) {
      dialog('Release seats first',note('This sample has '+(excess+plan.max)+' occupied or reserved seats. '+plan.name+' supports up to '+plan.max+'.')+
        '<p>Free '+excess+' seat'+(excess>1?'s':'')+' by releasing users or cancelling invitations, then return to Plans & pricing. No users or drafts will be deleted.</p>'+
        btn('nav','Manage seats','team','primary','team'))
      return
    }
    dialog('Try '+plan.name,note(range(plan)+' · '+price(amount(plan,cycle))+' · '+cycle)+
      '<p>This change only affects the sample. Vacant seats adjust to fit the plan. Occupied seats are preserved.</p>'+
      (plan.id==='essentials'?'<p>Document history stays readable. Finish outstanding document reviews before switching. Matters with unresolved drafts cannot close until review is available again.</p>':''),'Apply to sample',
      ()=>update({action:'plan',plan:id,cycle},'Sample plan changed'))
  } else if(key==='invite') {
    const vacant=o.seats.some(s=>!s.holder&&!s.invitation)
    dialog('Invite teammate',input('name','Fictional display name','','text','maxlength="80"')+select('position','Position',jobTitles,'Paralegal')+
      note((vacant?'Reserves a vacant seat':'Adds and reserves one seat')+' for 24 hours. No matter access is granted. '+
        (accounts?'You will receive a single-use local invitation code.':'Use Try acceptance to simulate joining. No email will be sent.')),'Create invitation',async p=>{
      const result=await save({...p,action:'invite',seat:id},o,'Invitation created')
      if(result.code) dialog('Local invitation code',note('Shown once. Enter it on the local sign-in page in a separate browser profile within 24 hours. No email was sent.')+
        '<label>Single-use code<input id="inviteCode" readonly value="'+esc(result.code)+'"></label>'+btn('cancel','Done','','primary'))
    })
  } else if(key==='simulateAccept'||key==='cancelInvite') {
    const invite=o.invitations.find(i=>i.id===id)
    const cancel=key==='cancelInvite'
    dialog(cancel?'Cancel invitation':'Try acceptance',note(esc(invite.name)+' · '+esc(invite.position))+
      (cancel?'<p>This releases the reserved seat and invalidates the invitation.</p>':'<p>The sample teammate joins with no matters. Use the profile menu to try their view, or grant access in a matter’s Team tab.</p>'),
      cancel?'Release reservation':'Accept invitation',()=>update({action:key,id},cancel?'Invitation cancelled':'Teammate joined'))
  } else if(key==='person') {
    dialog('Create sample user',input('name','Fictional display name','','text','maxlength="80"')+select('position','Position',jobTitles,'Paralegal')+
      note('The new user starts without a seat or matter access. No invitation is sent.'),'Create user',p=>update({...p,action:'person'},'User created without a seat'))
  } else if(key==='assign'||key==='assignUser') {
    const vacant=o.seats.find(s=>!s.holder&&!s.invitation)
    const options=w.people.filter(p=>!p.seated).map(p=>[p.id,p.name])
    dialog('Assign seat',select('person','User',options,key==='assignUser'?id:'')+note('Existing matter permissions will become available again. New users need separate grants.'),
      'Assign seat',p=>update({...p,action:'assign',id:key==='assign'?id:vacant.id},'Seat assigned'))
  } else {
    const [title,hint]={
      seat:['Add seat','Create one vacant sample seat. No payment will be taken.'],
      release:['Release seat','This immediately blocks firm access. Review any lead roles and open assignments. These stay with this person until transferred. Restoring a seat also restores retained grants.'],
      removeSeat:['Remove seat','Remove one vacant seat. Users and matter records are preserved.']
    }[key]
    const member=key==='release'?person(o.seats.find(s=>s.id===id).holder):null
    const label=member?'<strong>'+esc(member.name)+'</strong> · '+esc(member.position):''
    const impact=member&&responsibilities(member.id)
    dialog(title,label+(impact?'<p class="warning">'+impact+'</p>':'')+note(hint),title,()=>update({action:key,id},'Seats updated'))
  }
}
function render() {
  lists()
  frame()
  if(page==='overview') main.innerHTML=overview()
  else if(page==='billing') main.innerHTML=top('Client billing','Sample fee statements for your matters. Nothing is sent or charged.')+statements()
  else if(page==='plans') main.innerHTML=pricing()
  else if(page==='team'&&w.office) main.innerHTML=team()
  else if(page==='reports'&&w.office) main.innerHTML=reports()
  else if(page==='matter') main.innerHTML=details(current())
  else if(page==='activity') main.innerHTML=top('Activity','Changes across matters you can access')+panel('Matter history',activity(w.matters))
  else if(page==='conflict') main.innerHTML=top('Conflict search','Search client and opposing party names across this sample firm.')+
    panel('Name lookup',`<form class="inset" id="lookup" autocomplete="off">${input('query','Fictional person or business')}<button type="submit" class="primary">Search names</button><div id="hits" aria-live="polite"></div></form>`)
  else {
    const [sub,action,options]={
      matters:['All matters you can access',newMatter(),['All','Active','Intake','Closed']],
      clients:['Clients grouped by name across visible matters',newMatter(),[]],
      calendar:['Dates and times are entered manually in local time.',canWrite()?add('addEvent','Add item'):'',['All','Selected day','Upcoming','Deadlines','Overdue','Completed']],
      documents:['Drafts, revisions and attorney decisions',canWrite()&&included(w.plan,'documents')?add('draft','New draft'):'',['All','Pending','Approved','Changes requested']],
      time:['Recorded work by matter and team member',canWrite()?add('log','Log time'):'',['All','This week','Billable']]
    }[page]
    main.innerHTML=top(navItems[page],sub,action)+`<section class="panel">${page==='documents'?reviewNotice():''}${toolbar(options,'Search '+navItems[page].toLowerCase())}<div id="results">${results()}</div></section>`
    if(!options.length) $('#filter').remove()
  }
}
const input=(name,label,value='',type='text',attr='maxlength="120"')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attr} required></label>`
const optional=(name,label,value='',max=120)=>`<label>${label} <small>Optional</small><input name="${name}" maxlength="${max}" value="${esc(value)}"></label>`
const select=(name,label,items,value='')=>`<label>${label}<select name="${name}" required>${opts(items,value)}</select></label>`
const area=(name,label,value='',limit=500,required=true)=>`<label>${label}<textarea name="${name}" maxlength="${limit}" rows="${limit>500?7:3}" ${required?'required':''}>${esc(value)}</textarea></label>`
const pair=(a,b)=>`<div class="pair">${a}${b}</div>`
const checkbox=(name,label,req=true)=>`<label class="check"><input type="checkbox" name="${name}" ${req?'required':'checked'}>${label}</label>`
const note=html=>`<div class="notice">${html}</div>`
const sampleWarning=()=>note('Fictional information only. '+(token?'Saved to the local sample database.':'Changes stay in this tab and reset on reload.'))
function dialog(title,content,submit='',callback) {
  modal.innerHTML=`<div class="dialogHead"><h2 id="dialog-title">${esc(title)}</h2>${ib('cancel','Close dialog','close')}</div>
    <form autocomplete="off" spellcheck="false">${submit?sampleWarning():''}${content}<p class="error" role="alert"></p>
    ${submit?`<div class="actions">${btn('cancel','Cancel','','secondary')}<button type="submit" class="primary">${submit}</button></div>`:''}</form>`
  const form=modal.querySelector('form')
  form.querySelectorAll('button[data-action]').forEach(b=>b.type='button')
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!callback) return
    const submitter=e.submitter
    if(submitter) submitter.disabled=true
    try {
      const data=Object.fromEntries(new FormData(form))
      await callback(data,form)
    } catch(err) {if(modal.open&&form.isConnected) form.querySelector('.error').textContent=err.message}
    finally {if(submitter) submitter.disabled=false}
  }
  if(!modal.open) modal.showModal()
  modal.scrollTop=0
  const target=modal.querySelector('input:not([type=file]),textarea,select')||modal.querySelector('.dialogHead button')
  target?.focus({preventScroll:true})
}
async function save(data,m,message='Saved to sample',openMatter=false) {
  const result=await request({...data,matter:m?.id,version:m?.version})
  modal.close()
  if(openMatter) navigate('matter',result.id)
  else render()
  toast(message)
  return result
}
function intake() {
  dialog('New matter',input('title','Matter name')+pair(input('client','Client'),optional('opposing','Opposing party'))+
    select('practice','Practice area',practices)+pair(optional('court','Court'),optional('reference','Court reference','',80))+
    note('The matter will stay in intake until an attorney records a conflict review.'),'Create intake',
    d=>save({...d,action:'new'},null,'Intake created',true))
}
async function screen(m) {
  const scan=await request({action:'screen',matter:m.id})
  dialog('Review intake',`<strong>${esc(m.client)}${m.opposing?' · '+esc(m.opposing):''}</strong>`+conflictResults(scan)+
    area('note','Review notes and basis for proceeding')+checkbox('confirmed','I have reviewed potential conflicts and authorize opening this sample matter.'),'Open matter',
    d=>save({action:'open',confirmed:!!d.confirmed,note:d.note,matches:scan.matches.length,restricted:scan.restricted},m,'Matter opened'))
}
function chooser(m) {
  return m?note(esc(m.title)):select('target','Matter',w.matters.filter(writes).map(c=>[c.id,c.title]))
}
function logTime(m) {
  dialog('Log time',chooser(m)+pair(input('day','Work date',today(),'date','max="'+today()+'"'),input('minutes','Minutes',30,'number','min="1" max="1440"'))+
    area('note','Work description')+checkbox('billable','Billable time',false),'Save time',
    d=>save({...d,minutes:Number(d.minutes),billable:!!d.billable,action:'time'},m||byId(d.target),'Time logged'))
}
function assignees(m) {return m.team.filter(t=>t.role!=='Viewer'&&person(t.id).seated).map(t=>[t.id,person(t.id).name])}
function calendarForm(m,e) {
  if(e&&!writes(m)) {
    dialog(e.title,`<p>${esc(m.title)} · ${e.kind}</p><strong>${full(e.day)} · ${clock(e.clock)}</strong><p>${esc(person(e.assignee).name)}</p>`+link('matter','View matter',m.id))
    return
  }
  const initial=m||w.matters.find(writes)
  const people=assignees(initial)
  if(e&&!people.some(([id])=>e.assignee===id))people.unshift(['','Reassign to an active member'])
  dialog(e?'Calendar item':'Add calendar item',chooser(m)+input('title','Title',e?.title)+
    pair(select('kind','Type',kinds,e?.kind),select('assignee','Assigned to',people,e?.assignee||w.user.id))+
    pair(input('day','Date',e?.day||day,'date',''),input('clock','Local time',e?.clock||'09:00','time',''))+
    (e?link('matter','View matter',m.id):''),'Save item',d=>save({...d,action:'event',id:e?.id},m||byId(d.target),'Calendar updated'))
  if(!m) modal.querySelector('[name=target]').onchange=ev=>{
    modal.querySelector('[name=assignee]').innerHTML=opts(assignees(byId(ev.target.value)),w.user.id)
  }
}
function draft(m,d) {
  dialog(d?'New revision':'New document',chooser(m)+input('title','Document title',d?.title)+area('body','Draft text',d?.body,16000)+
    note('Each revision needs attorney review. Nothing is filed or sent.'),'Submit for review',
    data=>save({...data,action:'draft',id:d?.id},m||byId(data.target),'Submitted for review'))
}
function documentView(d) {
  const m=d.m
  const editable=writes(m)&&included(w.plan,'documents')
  const review=editable&&isLaw(m)&&d.state==='Pending'
  const versions=d.versions.map((v,i)=>`<details ${i===d.versions.length-1?'open':''}><summary>v${i+1} · ${esc(v.title)} · ${v.state}</summary>
    <small>${esc(person(v.author).name)} · ${new Date(v.at).toLocaleString()}</small>
    <p class="prose">${esc(v.body)}</p>${v.reviewer?`<small>${v.state} by ${esc(person(v.reviewer).name)} · ${new Date(v.reviewed).toLocaleString()}</small><p>${esc(v.feedback)}</p>`:''}</details>`).reverse().join('')
  dialog('Document history',link('matter',esc(m.title),m.id)+reviewNotice()+versions+(editable?btn('revise','New revision','edit','secondary',d.id):'')+
    (review?select('decision','Attorney decision',[['','Choose a decision'],'Approved','Changes requested'])+area('feedback','Review notes', '',500,false):''),
    review?'Record decision':'',data=>save({...data,action:'review',id:d.id,revision:d.versions.length},m,'Review recorded'))
}
function successors(m) {
  return m.team.filter(t=>t.role==='Attorney' && person(t.id).attorney && person(t.id).seated)
    .map(t=>[t.id,person(t.id).name])
}
function transferLead(m) {
  const open=m.events.filter(e=>!e.done && e.assignee===w.user.id)
  dialog('Transfer lead',note(esc(m.number)+' · '+esc(m.title))+
    select('person','New lead attorney',[['','Choose an attorney'],...successors(m)])+
    '<p>The new lead will manage access to this matter. You will remain on the team as an attorney.</p>'+
    (open.length?'<label class="check"><input type="checkbox" name="moveOpen">Reassign my open calendar items ('+open.length+') to the new lead.</label>':'')+
    checkbox('confirmed','I authorize this change of matter ownership.'),'Transfer lead',
    d=>save({action:'transferLead',person:d.person,moveOpen:!!d.moveOpen,confirmed:!!d.confirmed},m,'Lead transferred'))
}
function manage(m) {
  const people=w.people.filter(p=>p.id!==m.lead&&(p.seated||m.team.some(t=>t.id===p.id)))
  if(!people.length) {dialog('Matter access',note('A firm administrator must assign another user a seat first.'));return}
  dialog('Manage access',select('person','Firm member',people.map(p=>[p.id,p.name]))+
    select('role','Matter role',[])+note('Viewers have read-only access without the evidence register or fee statements. Staff can record work and evidence. Matter attorneys can review and export. Only the owner manages access.'),'Save access',
    d=>save({...d,action:'grant'},m,'Access updated'))
  const who=modal.querySelector('[name=person]')
  function update() {
    const existing=m.team.find(t=>t.id===who.value)
    const choices=roles.filter(r=>person(who.value).seated&&(r!=='Attorney'||person(who.value).attorney))
    if(existing) choices.push('Remove')
    modal.querySelector('[name=role]').innerHTML=opts(choices,existing?.role||'Viewer')
  }
  who.onchange=update
  update()
}
function search() {
  dialog('Search workspace',input('term','Matter, client, court reference or document')+'<div id="found"></div>')
  const term=modal.querySelector('input')
  const show=()=>{
    const q=term.value.trim().toLowerCase()
    const mats=w.matters.filter(m=>[m.title,m.client,m.opposing,m.number,m.reference].some(s=>s.toLowerCase().includes(q)))
    const files=docs.filter(d=>d.title.toLowerCase().includes(q))
    $('#found').innerHTML=mats.map(m=>btn('matter',esc(m.title)+' · '+esc(m.client),'folder','result',m.id)).join('')+
      files.map(d=>btn('document',esc(d.title),'documents','result',d.id)).join('')||empty('No results.')
  }
  term.oninput=show
  show()
}
function exportDates(m) {
  const count=m.events.filter(e=>!e.done).length
  dialog('Download calendar',note(count+' open items in this matter. Dates use the importing calendar’s local time. Check each time against the original. Changes will not sync.')+
    note('The file is unencrypted. It uses “Private appointment” unless you include titles. A calendar service may upload imported items.')+
    '<label class="check"><input type="checkbox" name="titles">Include item types and titles</label>'+
    checkbox('confirmed','I authorize this sample calendar export.'),'Download .ics',async d=>{
      const result=await save({action:'calendarExport',titles:!!d.titles,confirmed:!!d.confirmed},m,'Calendar file prepared')
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([result.calendar],{type:'text/calendar;charset=utf-8'}))
      a.download='sample-dates.ics'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),5000)
    })
}
function exportSummary(m) {
  dialog('Export summary',note('This JSON includes party names, calendar items, time notes, team identifiers and the latest approved document text. It excludes review comments, evidence and older drafts.')+
    checkbox('confirmed','I authorize this sample export.'),'Download JSON',async d=>{
      const result=await save({action:'export',confirmed:!!d.confirmed},m,'Sample exported')
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([JSON.stringify(result.file,null,2)],{type:'application/json'}))
      a.download=m.number+'-sample.json'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),5000)
    })
}
const evidence=evidenceTools({esc,fmt,icon,person,btn,empty,panel,dialog,input,select,pair,area,checkbox,note,
  isLaw,writes,save,modal,today})
async function action(key,id) {
  const m=current()
  if(key.startsWith('evidence-')) return evidence.action(key,id,m)
  switch(key) {
    case 'prepareStatement':prepareStatement(byId(id));break
    case 'bill':billDetail(id);break
    case 'approveStatement':case 'voidStatement':case 'exportStatement':await statementAction(key,id);break
    case 'navPlans':navigate('plans');break
    case 'cycle':cycle=id;render();break
    case 'invite':case 'cancelInvite':case 'simulateAccept':
    case 'choosePlan':case 'person':case 'seat':case 'release':case 'assign':case 'assignUser':case 'removeSeat':
      manageTeam(key,id);break
    case 'menu': document.body.classList.toggle('menu');break
    case 'cancel': modal.close();break
    case 'nav': navigate(id);break
    case 'matter': navigate('matter',id);break
    case 'back': navigate('matters');break
    case 'tab':
      tab=id
      evidence.reset()
      render()
      main.querySelector('.tabs .on')?.focus({preventScroll:true})
      break
    case 'help':
      dialog('About this preview',sampleWarning()+`<p>Case Command Professional by ADAPT2US is a workspace for attorneys and law firms. This sample does not connect to live accounts, clients or courts.</p><p>Start a matter, review the intake, then add a deadline or submit a draft. Select your profile to explore permissions.</p><p>All times are local. Verify dates independently. No reminders are sent.</p>`);break
    case 'profile':
      if(accounts) {
        dialog('Local test account',note(esc(w.user.name)+' · '+esc(w.user.position))+btn('logout','Sign out','','primary'))
        break
      }
      dialog('Sample team',sampleWarning()+w.people.filter(p=>p.seated).map(p=>`<button type="button" class="row" data-action="persona" data-id="${p.id}" ${token?'disabled':''}>${avatar(p.id)}<span class="rowMain"><strong>${esc(p.name)}</strong><small>${esc(p.position)}</small></span>${w.user.id===p.id?icon('check'):''}</button>`).join('')+note(token?'The local server fixes the sample identity at startup.':'Switch fictional team members to try different matter permissions.'))
      break
    case 'persona':
      if(!token) {session=demoSession(id);await request();navigate('overview')}
      break
    case 'openRegister':
      navigate('matter',id)
      tab='Evidence'
      render()
      main.querySelector('.tabs .on')?.focus({preventScroll:true})
      break
    case 'alerts': {
      const checks=evidenceLinks()
      dialog('Notifications','<h3>Open today or overdue</h3>'+eventList(events.filter(e=>!e.done&&e.day<=today()),true)+
        (checks?'<h3>Evidence awaiting review</h3>'+checks:'')+
        '<h3>Documents awaiting review</h3>'+docList(docs.filter(d=>d.state==='Pending'),true))
      break
    }
    case 'search': search();break
    case 'active': navigate('matters','','Active');break
    case 'pending': navigate('documents','','Pending');break
    case 'due': navigate('calendar','','Deadlines');break
    case 'overdue': navigate('calendar','','Overdue');break
    case 'week': navigate('time','','This week');break
    case 'today': day=today();render();break
    case 'prev':case 'next':day=shift(day,key==='next'?7:-7);render();break
    case 'day':day=id;render();break
    case 'addEvent':calendarForm(m);break
    case 'event': {const e=events.find(x=>x.id===id);calendarForm(e.m,e);break}
    case 'toggle': {
      const e=events.find(x=>x.id===id)
      await save({action:'toggle',id},e.m,e.done?'Item reopened':'Item completed')
      break
    }
    case 'new':intake();break
    case 'screen':await screen(m);break
    case 'log':logTime(m);break
    case 'draft':draft(m);break
    case 'document':documentView(docs.find(d=>d.id===id));break
    case 'revise':{const doc=docs.find(d=>d.id===id);draft(doc.m,doc);break}
    case 'grant':manage(m);break
    case 'transferLead':transferLead(m);break
    case 'calendarExport':exportDates(m);break
    case 'export':exportSummary(m);break
    case 'closeCase':case 'reopen':
      dialog(key==='reopen'?'Reopen matter':'Close matter',note(esc(m.title))+'<p>Closing keeps the record and history. Only a matter attorney can reopen it.</p>',
        key==='reopen'?'Reopen':'Close matter',()=>save({action:key==='reopen'?'reopen':'close'},m,'Status updated'));break
  }
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-action]')
  if(!b||b.disabled) return
  e.preventDefault()
  try {await action(b.dataset.action,b.dataset.id)}
  catch(err) {
    if(modal.open) modal.querySelector('.error').textContent=err.message
    else toast(err.message)
  }
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape') document.body.classList.remove('menu')
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!modal.open) {e.preventDefault();search()}
})
main.addEventListener('input',e=>{
  if(e.target.id==='evidence-search') evidence.refresh(current())
  if(e.target.id==='query') {query=e.target.value;$('#results').innerHTML=results()}
})
main.addEventListener('change',e=>{
  if(e.target.id==='evidence-status') evidence.refresh(current())
  if(e.target.id==='filter') {filter=e.target.value;$('#results').innerHTML=results()}
})
main.addEventListener('submit',async e=>{
  e.preventDefault()
  if(e.target.id==='lookup') {
    try {$('#hits').innerHTML=conflictResults(await request({action:'search',query:e.target.query.value}))}
    catch(err) {$('#hits').textContent=err.message}
  }
})
window.addEventListener('popstate',()=>{if(w) navigate(linkedPage(),'','All',false)})
modal.addEventListener('close',()=>{if(!modal.open) modal.replaceChildren()})
if(accounts) {
  let checking=false
  async function refresh() {
    if(checking||!w) return
    checking=true
    const before=w
    try {
      const r=await fetch('/api/v1/workspace',{headers:{'X-Demo-Session':token},cache:'no-store'})
      if(!r.ok) {
        if([401,403].includes(r.status)) location.replace('/')
        return
      }
      const {workspace:next}=await r.json()
      if(w!==before) return
      if(changedAccount(before,next)) return location.replace('/')
      if(JSON.stringify(next)===JSON.stringify(before)) return
      const revoked=before.matters.some(m=>!next.matters.some(n=>n.id===m.id&&n.role===m.role))
      if(!revoked&&(modal.open||main.querySelector('input:focus,textarea:focus,select:focus'))) return
      if(revoked) modal.close()
      w=next
      if(page==='matter'&&!current()) navigate('overview')
      else {
        if(revoked) tab='Summary'
        render()
      }
      toast(revoked?'Your access changed.':'Workspace updated')
    } catch {toast('Local connection interrupted. Retrying…')}
    finally {checking=false}
  }
  setInterval(refresh,5000)
  window.addEventListener('focus',refresh)
}
try {await request();page=linkedPage();render()} catch {
  main.innerHTML=empty('Could not open this sample workspace. Refresh the page to try again.')
}
