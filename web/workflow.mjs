// Domain rules shared by the isolated browser demo and the loopback API.
// Only the server can establish the session in API mode.
import {planById,included} from './plans.mjs'
import {calendarFile} from './calendar.mjs'

export const product = 'case-command-professional'
export const practices = ['Civil litigation', 'Corporate', 'Employment', 'Estate planning', 'Family', 'Real estate', 'Other']
export const kinds = ['Hearing', 'Deadline', 'Meeting', 'Task']
export const roles = ['Attorney', 'Staff', 'Viewer']
export const evidenceKinds = ['Correspondence','Record','Photograph','Recording','Statement','Other']
export function dateKey(d = new Date()) {
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
}
export function shift(day, n) {
  const d = new Date(day+'T12:00:00')
  d.setDate(d.getDate()+n)
  return dateKey(d)
}
export function monday(day) {
  return shift(day, -((new Date(day+'T12:00:00').getDay()+6)%7))
}
export class RuleError extends Error {
  constructor(message, status=400) { super(message); this.status=status }
}
function check(condition, message='Access denied.', code=403) {
  if (!condition) throw new RuleError(message, code)
}
function field(value, max=120, optional=false) {
  check(typeof value==='string' && (optional || value.trim()) && value.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value), 'Check the required fields and text lengths.',400)
  return value.trim()
}
function choice(value, options) {
  check(options.includes(value),'Choose a listed option.',400)
  return value
}
function date(value) {
  check(typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value) && value>='1900-01-01' && shift(value,0)===value,'Enter a valid date.',400)
  return value
}
function member(firm,id) {
  const person=firm.people.find(p=>p.id===id && p.active)
  check(person)
  return person
}
function authorized(firm, session) {
  check(session && session.tenant===firm.id && session.product===product && session.verified===true
    && session.starts<=Date.now() && session.expires>Date.now() && session.revoked===false
    && ['product','bundle','internal'].includes(session.grant))
  check(seated(firm,session.subject))
  return member(firm,session.subject)
}
const seated=(firm,id)=>firm.office.seats.some(s=>s.holder===id)
export const jobTitles=['Associate attorney','Partner','Paralegal','Legal assistant','Office manager']
// Invitations reserve one seat. Expiry releases it even if no one visits the admin screen.
function refreshInvitations(office) {
  office.invitations??=[]
  for(const invite of office.invitations) {
    if(invite.status==='Pending' && invite.expires<=Date.now()) {
      invite.status='Expired'
      const seat=office.seats.find(s=>s.invitation===invite.id)
      if(seat) delete seat.invitation
    }
  }
}
function makePerson(name,position) {
  return {id:crypto.randomUUID(),name,position,attorney:['Associate attorney','Partner'].includes(position),active:true}
}
function availableName(firm,office,value) {
  const name=field(value,80)
  check(normal(name).length>=2 && !firm.people.some(u=>normal(u.name)===normal(name)) &&
    !office.invitations.some(i=>i.status==='Pending'&&normal(i.name)===normal(name)),'Use a distinct fictional display name.',400)
  return name
}
// The account server calls this only inside the transaction consuming the separate one-use code.
export function acceptInvitation(firm,id) {
  const office=structuredClone(firm.office)
  refreshInvitations(office)
  const invite=office.invitations.find(i=>i.id===id && i.status==='Pending')
  const seat=office.seats.find(s=>s.invitation===id && !s.holder)
  check(invite && seat,'This invitation is no longer valid.',409)
  const person=makePerson(invite.name,invite.position)
  invite.status='Accepted'
  invite.accepted=new Date().toISOString()
  delete seat.invitation
  seat.holder=person.id
  stamp(office,person,'Accepted invitation',person.name)
  firm.people.push(person)
  firm.office=office
  return {office:true,person:person.id}
}
function officeCommand(firm,actor,p) {
  check(firm.office.manager===actor.id)
  const office=structuredClone(firm.office)
  refreshInvitations(office)
  check(p.version===office.version,'The team changed. Refresh before continuing.',409)
  let action, detail, created
  const plan=planById(office.plan)
  const seats=office.seats
  let invitation
  if(p.action==='invite') {
    const name=availableName(firm,office,p.name)
    const position=choice(p.position,jobTitles)
    let seat=seats.find(s=>(!p.seat||s.id===p.seat)&&!s.holder&&!s.invitation)
    if(!seat) {
      check(!p.seat,'Choose a vacant seat.',409)
      check(!plan.max||seats.length<plan.max,'Release a seat or cancel an invitation first.',409)
      seat={id:crypto.randomUUID(),holder:null}
      seats.push(seat)
    }
    invitation=crypto.randomUUID()
    seat.invitation=invitation
    office.invitations.push({id:invitation,name,position,status:'Pending',expires:Date.now()+86400000})
    action='Reserved seat for invitation'
    detail=name
  } else if(p.action==='cancelInvite') {
    const invite=find(office.invitations,p.id)
    const seat=seats.find(s=>s.invitation===invite.id)
    check(invite.status==='Pending' && seat,'Invitation is no longer pending.',409)
    invite.status='Cancelled'
    delete seat.invitation
    action='Cancelled invitation'
    detail=invite.name
  } else if(p.action==='simulateAccept') {
    return acceptInvitation(firm,p.id)
  } else if(p.action==='plan') {
    const next=planById(p.plan)
    check(next,'Select an available tier.',400)
    check(!next.max||seats.filter(s=>s.holder||s.invitation).length<=next.max,'Release occupied seats or cancel invitations before changing tiers.',409)
    office.plan=next.id
    office.cycle=choice(p.cycle,['Monthly','Annual'])
    while(next.max && seats.length>next.max) seats.splice(seats.findIndex(s=>!s.holder&&!s.invitation),1)
    while(seats.length<(next.min||1)) seats.push({id:crypto.randomUUID(),holder:null})
    action='Changed sample plan'
    detail=next.name+' · '+office.cycle
  } else if(p.action==='person') {
    const name=availableName(firm,office,p.name)
    const position=choice(p.position,jobTitles)
    created=makePerson(name,position)
    action='Created sample user'
    detail=name
  } else if(p.action==='seat') {
    check(!plan.max || seats.length<plan.max,'This plan has no more seats available.',409)
    seats.push({id:crypto.randomUUID(),holder:null})
    action='Added vacant seat'
    detail=plan.name
  } else {
    const seat=find(seats,p.id)
    check(!seat.invitation,'This seat is reserved by an invitation.',409)
    if(p.action==='assign') {
      const user=member(firm,p.person)
      check(!seat.holder && !seated(firm,user.id),'That seat or user is already assigned.',409)
      seat.holder=user.id
      action='Assigned seat'
      detail=user.name
    } else if(p.action==='release') {
      check(seat.holder && seat.holder!==office.manager)
      detail=member(firm,seat.holder).name
      seat.holder=null
      action='Released seat'
    } else {
      check(p.action==='removeSeat' && !seat.holder && seats.length>(plan.min||1),'Only extra vacant seats can be removed.',409)
      seats.splice(seats.indexOf(seat),1)
      action='Removed vacant seat'
      detail=plan.name
    }
  }
  stamp(office,actor,action,detail)
  if(created) firm.people.push(created)
  firm.office=office
  return {office:true,invitation}
}
function role(m,id) {
  const level=m.team.find(t=>t.id===id)?.role
  if(level==='Owner') return m.lead===id?level:undefined
  return roles.includes(level)?level:undefined
}
export function view(firm,session) {
  const person=authorized(firm,session)
  const office=firm.office.manager===person.id?structuredClone(firm.office):null
  if(office) refreshInvitations(office)
  return structuredClone({
    name:firm.name, people:firm.people.filter(p=>p.active).map(p=>({...p,seated:seated(firm,p.id)})), user:person,
    office,plan:firm.office.plan,
    matters:firm.matters.filter(m=>role(m,person.id)).map(m=>{
      const level=role(m,person.id)
      const viewer=level==='Viewer'
      return {...m,role:level,statements:viewer?[]:m.statements||[],
        evidence:viewer?[]:m.evidence||[],
        audit:viewer?m.audit.filter(entry=>entry.scope!=='evidence'):m.audit}
    })
  })
}
const normal=s=>s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'')
export function conflicts(firm, session, terms, exclude='') {
  const actor=authorized(firm,session)
  check(actor.attorney)
  const names=terms.map(t=>normal(field(t,120,true))).filter(t=>t.length>=2)
  check(names.length,'Use at least two letters or numbers.',400)
  const matches=[]
  let restricted=false
  for(const m of firm.matters) {
    if(m.id===exclude) continue
    const hits=[m.client,m.opposing].filter(s=>normal(s).length>=2 && names.some(n=>normal(s).includes(n)||n.includes(normal(s))))
    if(!hits.length) continue
    if(role(m,actor.id)) matches.push({id:m.id,title:m.title,parties:hits})
    else restricted=true
  }
  return {matches,restricted}
}
function eventData(p,m,firm) {
  check(/^([01]\d|2[0-3]):[0-5]\d$/.test(field(p.clock,5)),'Enter a valid time.',400)
  check(['Owner','Attorney','Staff'].includes(role(m,member(firm,p.assignee).id)) && seated(firm,p.assignee))
  return {title:field(p.title),day:date(p.day),clock:p.clock,kind:choice(p.kind,kinds),assignee:p.assignee}
}
function find(list,id) {
  const item=list.find(i=>i.id===id)
  check(item,'Record missing. Refresh the workspace.',404)
  return item
}
function stamp(m,actor,action,detail='') {
  m.version++
  m.updated=new Date().toISOString()
  m.audit.unshift({version:m.version,actor:actor.id,action,detail,at:m.updated})
}
export function unbilled(m) {
  const used=new Set((m.statements||[]).filter(b=>b.state!=='Voided').flatMap(b=>b.lines.map(line=>line.id)))
  return m.time.filter(e=>e.billable&&!used.has(e.id))
}
export function hourlyCents(value) {
  check(typeof value==='string'&&/^\d{1,5}(\.\d{1,2})?$/.test(value),'Enter a positive hourly rate with up to two decimal places.',400)
  const [whole,fraction='']=value.split('.')
  const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'))
  check(cents>0,'The hourly rate must be positive.',400)
  return cents
}
export function fee(minutes,cents) {return Math.floor((minutes*cents+30)/60)}

// A register of descriptions and provenance. Files never enter the workspace.
export const latest=item=>item.versions.at(-1)
export const evidenceState=item=>latest(item).reviews.at(-1)?.decision||'Pending'
export function chronology(m) {
  return [...(m.evidence||[])].sort((a,b)=>
    (latest(a).day||'9999-99-99').localeCompare(latest(b).day||'9999-99-99') || a.sequence-b.sequence)
}
export function indexRows(m) {
  return chronology(m).filter(item=>evidenceState(item)==='Approved').map(item=>{
    const {day,title,kind,description}=latest(item)
    return {number:item.number,day:day||null,kind,title,description}
  })
}
function evidenceStamp(m,actor,action,detail) {
  stamp(m,actor,action,detail)
  m.audit[0].scope='evidence'
}
function registerItem(m,actor,p,id,now) {
  m.evidence??=[]
  const sequence=m.evidence.length+1
  const item=p.id?find(m.evidence,p.id):{id,sequence,number:'E-'+String(sequence).padStart(3,'0'),versions:[]}
  if(p.id) {
    check(p.revision===item.versions.length,'Review the latest evidence entry before correcting it.',409)
    check(evidenceState(item)!=='Approved','An attorney must withdraw approval before a correction.',409)
  }
  const day=p.day===''?'':date(p.day)
  check(!day||day<=dateKey(),'Choose today, a past date or leave the date blank.',400)
  const fingerprint=field(p.fingerprint??'',64,true).toLowerCase()
  check(!fingerprint||/^[a-f0-9]{64}$/.test(fingerprint),'Check the file fingerprint.',400)
  check(!fingerprint||!m.evidence.some(e=>e!==item&&latest(e).fingerprint===fingerprint),
    'This file fingerprint already appears in this matter. Check the existing entry.',409)
  const title=field(p.title)
  check(!/[\r\n\t]/.test(title),'Use one line for the title.',400)
  item.versions.push({title,day,kind:choice(p.kind,evidenceKinds),description:field(p.description,600),
    source:field(p.source,200),notes:field(p.notes??'',1000,true),fingerprint,
    reason:p.id?field(p.reason,300):'',author:actor.id,at:now,reviews:[]})
  if(!p.id) m.evidence.push(item)
  evidenceStamp(m,actor,p.id?'Corrected evidence entry':'Registered evidence',item.number+' · v'+item.versions.length)
  return item.id
}

export function command(firm,session,p) {
  const actor=authorized(firm,session)
  check(p && typeof p==='object' && !Array.isArray(p),'Invalid command.',400)
  if(['person','seat','assign','release','removeSeat','plan','invite','cancelInvite','simulateAccept'].includes(p.action)) return officeCommand(firm,actor,p)
  if(['draft','review'].includes(p.action)) check(included(firm.office.plan,'documents'),'Document review requires Professional or Enterprise.')
  if(p.action==='report') {
    check(actor.id===firm.office.manager && included(firm.office.plan,'reports'))
    // Aggregate firm activity without transmitting client identities or matter records.
    const summary={Active:0,Intake:0,Closed:0,minutes:0,billable:0,deadlines:0,pending:0}
    for(const m of firm.matters) {
      summary[m.status]++
      summary.deadlines+=m.events.filter(e=>e.kind==='Deadline'&&!e.done).length
      summary.pending+=m.documents.filter(d=>d.versions.at(-1).state==='Pending').length
      for(const entry of m.time) {
        summary.minutes+=entry.minutes
        if(entry.billable) summary.billable+=entry.minutes
      }
    }
    return summary
  }
  const id=crypto.randomUUID()
  const now=new Date().toISOString()
  if(p.action==='new') {
    check(actor.attorney)
    const client=field(p.client), opposing=field(p.opposing,120,true)
    check(normal(client).length>=2 && (!opposing || normal(opposing).length>=2),'Enter at least two letters or numbers per party.',400)
    const m={id,number:'CC-'+String(1001+firm.matters.length),title:field(p.title),client,opposing,
      practice:choice(p.practice,practices),court:field(p.court,120,true),reference:field(p.reference,80,true),
      status:'Intake',lead:actor.id,created:now,team:[{id:actor.id,role:'Owner'}],version:0,
      audit:[],events:[],documents:[],time:[]}
    stamp(m,actor,'Created intake')
    firm.matters.unshift(m)
    return {id}
  }
  if(p.action==='search') return conflicts(firm,session,[p.query])
  const index=firm.matters.findIndex(m=>m.id===p.matter)
  check(index>=0 && role(firm.matters[index],actor.id))
  const m=structuredClone(firm.matters[index])
  const access=role(m,actor.id)
  const attorney=actor.attorney && ['Owner','Attorney'].includes(access)
  if(p.action==='screen') {
    check(attorney)
    return conflicts(firm,session,[m.client,m.opposing],m.id)
  }
  check(m.version===p.version,'This matter changed. Refresh before continuing.',409)
  check(access!=='Viewer')
  const active=m.status==='Active'
  let result={id:m.id}
  switch(p.action) {
    case 'open': {
      check(attorney && m.status==='Intake')
      const scan=conflicts(firm,session,[m.client,m.opposing],m.id)
      check(p.confirmed===true && p.matches===scan.matches.length && p.restricted===scan.restricted,'Review the current name matches before opening.',409)
      m.status='Active'
      stamp(m,actor,'Recorded conflict review and opened matter',field(p.note,500))
      break
    }
    case 'close':
      check(attorney && active)
      check(!m.statements?.some(b=>b.state==='Draft'),'Approve or void draft statements first.',409)
      check(!m.evidence?.some(item=>evidenceState(item)==='Pending'),'Review pending evidence in the Evidence tab first.',409)
      check(m.events.every(e=>e.done) && m.documents.every(d=>d.versions.at(-1).state==='Approved'),'Complete open calendar items and document reviews first.',409)
      m.status='Closed'
      stamp(m,actor,'Closed matter')
      break
    case 'reopen':
      check(attorney && m.status==='Closed')
      m.status='Active'
      stamp(m,actor,'Reopened matter')
      break
    case 'transferLead': {
      check(active && attorney && access==='Owner' && actor.id===m.lead && p.confirmed===true)
      const successor=member(firm,p.person)
      check(successor.attorney && seated(firm,successor.id) && role(m,successor.id)==='Attorney')
      m.team.find(t=>t.id===actor.id).role='Attorney'
      m.team.find(t=>t.id===successor.id).role='Owner'
      m.lead=successor.id
      let moved=0
      if(p.moveOpen===true) {
        for(const item of m.events) {
          if(!item.done && item.assignee===actor.id) {
            item.assignee=successor.id
            moved++
          }
        }
      }
      stamp(m,actor,'Transferred matter lead',actor.name+' → '+successor.name+' · '+moved+' open items reassigned')
      break
    }
    case 'grant': {
      check(access==='Owner' && actor.attorney && p.person!==m.lead)
      const person=member(firm,p.person)
      const level=choice(p.role,[...roles,'Remove'])
      check(level==='Remove'||seated(firm,p.person),'Assign a seat before granting access.',409)
      check(level!=='Attorney'||person.attorney)
      if(['Remove','Viewer'].includes(level)) check(!m.events.some(e=>!e.done && e.assignee===p.person),'Reassign open calendar items first.',409)
      m.team=m.team.filter(t=>t.id!==person.id)
      if(level!=='Remove') m.team.push({id:person.id,role:level})
      stamp(m,actor,'Updated matter access',person.name+' · '+level)
      break
    }
    case 'event': {
      check(active)
      const data=eventData(p,m,firm)
      if(p.id) {
        const e=find(m.events,p.id)
        const before=e.day+' '+e.clock
        Object.assign(e,data)
        stamp(m,actor,'Updated '+data.kind.toLowerCase(),data.title+' · '+before+' → '+data.day+' '+data.clock)
      } else {
        m.events.push({...data,id,done:false})
        stamp(m,actor,'Added '+data.kind.toLowerCase(),data.title+' · '+data.day+' '+data.clock)
      }
      break
    }
    case 'toggle': {
      check(active)
      const e=find(m.events,p.id)
      if(e.done) check(seated(firm,e.assignee)&&['Owner','Attorney','Staff'].includes(role(m,e.assignee)),
        'Assign this item to an active team member before reopening.',409)
      e.done=!e.done
      stamp(m,actor,e.done?'Completed item':'Reopened item',e.title)
      break
    }
    case 'time': {
      check(active)
      check(Number.isInteger(p.minutes) && p.minutes>0 && p.minutes<=1440 && typeof p.billable==='boolean','Use 1–1,440 whole minutes.',400)
      const day=date(p.day)
      check(day<=dateKey(),'Choose today or a past work date.',400)
      m.time.unshift({id,day,minutes:p.minutes,actor:actor.id,note:field(p.note,500),billable:p.billable})
      stamp(m,actor,'Logged '+p.minutes+' minutes',day)
      break
    }
    case 'prepareStatement': {
      check(active)
      const rate=hourlyCents(p.rate)
      const available=unbilled(m)
      check(Array.isArray(p.entries)&&p.entries.length>0&&p.entries.length<=available.length,'Choose available billable entries.',400)
      const ids=new Set(p.entries)
      const lines=available.filter(entry=>ids.has(entry.id)).map(entry=>({
        id:entry.id,day:entry.day,minutes:entry.minutes,note:entry.note,
        worker:firm.people.find(u=>u.id===entry.actor)?.name||'Former member',cents:fee(entry.minutes,rate)
      }))
      check(lines.length===p.entries.length,'Some time is unavailable or duplicated.',409)
      const cents=lines.reduce((n,line)=>n+line.cents,0)
      check(Number.isSafeInteger(cents)&&cents>0,'Check the total amount.',400)
      m.statements??=[]
      const number=m.number+'-S'+String(m.statements.length+1).padStart(3,'0')
      m.statements.unshift({id,number,rate,cents,lines,state:'Draft',created:now,author:actor.id})
      stamp(m,actor,'Prepared fee statement',number)
      break
    }
    case 'approveStatement':
    case 'voidStatement': {
      check(attorney&&active&&p.confirmed===true)
      const bill=find(m.statements||[],p.id)
      const voiding=p.action==='voidStatement'
      check(bill.state==='Draft'||(voiding&&bill.state==='Approved'),'This statement has already been reviewed.',409)
      if(voiding) Object.assign(bill,{state:'Voided',reason:field(p.reason,500),voided:now,voidedBy:actor.id})
      else Object.assign(bill,{state:'Approved',reviewed:now,reviewer:actor.id})
      stamp(m,actor,bill.state+' fee statement',bill.number)
      break
    }
    case 'exportStatement': {
      check(attorney)
      const bill=find(m.statements||[],p.id)
      check(bill.state==='Approved')
      result.statement={number:bill.number,client:m.client,title:m.title,rate:bill.rate,cents:bill.cents,
        lines:structuredClone(bill.lines),firm:firm.name,approved:bill.reviewed}
      stamp(m,actor,'Exported sample fee statement',bill.number)
      break
    }
    case 'draft': {
      check(active)
      const entry={title:field(p.title),body:field(p.body,16000),author:actor.id,at:now,state:'Pending'}
      const doc=p.id?find(m.documents,p.id):{id,versions:[]}
      doc.versions.push(entry)
      if(!p.id) m.documents.unshift(doc)
      stamp(m,actor,'Submitted document v'+doc.versions.length,entry.title)
      break
    }
    case 'review': {
      check(active && attorney)
      const doc=find(m.documents,p.id)
      const v=doc.versions.at(-1)
      check(v.state==='Pending' && p.revision===doc.versions.length,'That revision is no longer awaiting review.',409)
      const decision=choice(p.decision,['Approved','Changes requested'])
      Object.assign(v,{state:decision,reviewer:actor.id,reviewed:now,feedback:field(p.feedback,500,decision==='Approved')})
      stamp(m,actor,decision+' · v'+doc.versions.length,v.title)
      break
    }
    case 'registerEvidence': {
      check(active&&included(firm.office.plan,'evidence'))
      result.item=registerItem(m,actor,p,id,now)
      break
    }
    case 'reviewEvidence': {
      check(active&&attorney&&p.confirmed===true&&included(firm.office.plan,'evidence'))
      const item=find(m.evidence||[],p.id)
      const decision=choice(p.decision,['Approved','Withheld'])
      check(p.revision===item.versions.length&&evidenceState(item)!==decision,'Review the current entry and decision.',409)
      const reason=field(p.reason??'',500,decision==='Approved')
      latest(item).reviews.push({reviewer:actor.id,at:now,decision,reason})
      evidenceStamp(m,actor,decision==='Approved'?'Approved evidence for index':'Withheld evidence from index',item.number+' · v'+p.revision)
      break
    }
    case 'exportEvidence': {
      check(attorney&&p.confirmed===true&&['Active','Closed'].includes(m.status)&&included(firm.office.plan,'evidence'))
      const entries=indexRows(m)
      check(entries.length>0,'Approve an entry before downloading the index.',409)
      result.index={format:'ccp.evidence.v1',sample:true,matter:m.number,entries,exported:now}
      evidenceStamp(m,actor,'Prepared approved evidence index',entries.length+' entries')
      break
    }
    case 'calendarExport': {
      check(attorney && active && p.confirmed===true)
      const open=m.events.filter(e=>!e.done)
      check(open.length>0,'There are no open dates to export.',409)
      const titles=p.titles===true
      result.calendar=calendarFile(open,now,titles)
      stamp(m,actor,'Prepared calendar download',open.length+' open items · '+(titles?'with titles':'private labels'))
      break
    }
    case 'export':
      check(attorney && p.confirmed===true && m.status!=='Intake')
      stamp(m,actor,'Exported matter summary and approved documents')
      result.file={format:'ccp.summary.v1',number:m.number,title:m.title,client:m.client,opposing:m.opposing,
        practice:m.practice,reference:m.reference,court:m.court,status:m.status,
        events:m.events.map(({id,title,day,clock,kind,assignee,done})=>({id,title,day,clock,kind,assignee,done})),
        time:m.time.map(({id,day,minutes,actor,note,billable})=>({id,day,minutes,actor,note,billable})),
        documents:m.documents.map(d=>d.versions.at(-1)).filter(v=>v.state==='Approved')
          .map(({title,body,state,reviewer,reviewed})=>({title,body,state,reviewer,reviewed})),exported:now}
      break
    default: throw new RuleError('Unknown command.')
  }
  firm.matters[index]=m
  return result
}
