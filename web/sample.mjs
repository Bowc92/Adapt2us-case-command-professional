import {dateKey,shift,monday,product} from './workflow.mjs'

export function demoSession(subject='am',tenant='westbridge') {
  return {product,subject,tenant,verified:true,grant:'internal',starts:Date.now()-1000,
    expires:Date.now()+8*3600000,revoked:false}
}
export function sample(day=dateKey()) {
  const people=[
    ['am','Alex Morgan','Managing partner',true],
    ['jl','Jamie Lee','Associate attorney',true],
    ['sk','Sam Kim','Paralegal',false],
    ['rd','Robin Diaz','Legal assistant',false]
  ].map(([id,name,position,attorney])=>({id,name,position,attorney,active:true}))
  const data=[
    ['Hayes v. Northline','Jordan Hayes','Northline Industries','Employment','am'],
    ['Meridian acquisition','Meridian Group','Pinecrest Holdings','Corporate','jl'],
    ['Ellis estate plan','Morgan Ellis','','Estate planning','am'],
    ['Cedar Park lease','Cedar Park Studio','Vale Properties','Real estate','jl'],
    ['Bennett v. Crestwood','Riley Bennett','Crestwood LLC','Civil litigation','am'],
    ['Reed custody agreement','Taylor Reed','Casey Reed','Family','am'],
    ['Beacon operating agreement','Beacon & Co.','','Corporate','jl'],
    ['Stonebridge easement','Stonebridge Partners','Elm Street Trust','Real estate','am'],
    ['Brooks v. Harbor','Quinn Brooks','Harbor Design','Employment','am'],
    ['Oakwell succession plan','Oakwell Labs','','Corporate','am']
  ]
  function stamp(days,hour=9) {return new Date(shift(day,-days)+'T'+String(hour).padStart(2,'0')+':00:00').toISOString()}
  const matters=data.map(([title,client,opposing,practice,lead],i)=>{
    const status=i===8?'Intake':i===9?'Closed':'Active'
    const created=stamp(15+i*3)
    const team=[{id:lead,role:'Owner'},{id:lead==='am'?'jl':'am',role:'Attorney'},{id:'sk',role:'Staff'}]
    if(i<3) team.push({id:'rd',role:'Viewer'})
    return {id:'sample-'+i,number:'CC-'+(1010-i),title,client,opposing,practice,lead,status,team,
      created,updated:stamp(i,8),version:1,reference:i===0?'26-CV-0142':'',court:i===0?'Westbridge District Court':'',
      events:[],time:[],documents:[],audit:[{version:1,actor:lead,at:created,action:'Imported sample matter',detail:status}]}
  })
  // Fictional source descriptions only. No file contents or external references.
  matters[0].evidence=[
    [38,'Record','Shift roster','Schedule for the week of the shift change.','Sample scheduling records','Approved'],
    [31,'Correspondence','Schedule change email','Message confirming the revised start time.','Fictional client correspondence','Pending'],
    [28,'Statement','Interview notes','Notes from the follow-up meeting.','Sample intake notebook','Withheld']
  ].map(([offset,kind,title,description,source,decision],i)=>({
    id:'exhibit-'+i,sequence:i+1,number:'E-00'+(i+1),
    versions:[{day:shift(day,-offset),title,kind,description,source,notes:'',reason:'',fingerprint:'',
      author:'sk',at:stamp(7-i),reviews:decision==='Pending'?[]:[{decision,at:stamp(3-i,10),reviewer:'am',
        reason:decision==='Withheld'?'Keep these notes internal pending further review.':''}]}]
  }))
  const events=[
    [0,0,'09:00','Hearing','Motion hearing','am'],
    [1,0,'11:30','Meeting','Due diligence call','jl'],
    [4,0,'14:00','Deadline','Discovery responses due','sk'],
    [2,0,'16:30','Task','Review trust amendments','am'],
    [3,1,'10:00','Meeting','Lease negotiations','jl'],
    [5,1,'15:30','Deadline','Parenting plan revisions','am'],
    [0,2,'11:00','Deadline','Witness list due','sk'],
    [6,3,'14:00','Task','Review voting provisions','jl'],
    [7,4,'13:00','Deadline','Submit survey notes','am'],
    [4,6,'09:30','Deadline','Exhibit index due','sk'],
    [1,9,'12:30','Deadline','Closing checklist due','jl'],
    [5,-1,'15:00','Meeting','Client conference','am']
  ]
  events.forEach(([i,offset,clock,kind,title,assignee],n)=>matters[i].events.push({
    id:'event-'+n,day:shift(day,offset),clock,kind,title,assignee,done:offset<0
  }))
  ;[
    [0,'Motion in limine','Requested review of proposed exhibit exclusions.\n\nThe team has identified two exhibits with incomplete source notes. Confirm the original record and check the exhibit numbers before finalizing the draft.','sk'],
    [1,'Purchase agreement','Working notes for section 4.\n\nConfirm the inventory schedule and the closing date with both teams. Add the agreed schedule after review.','jl'],
    [2,'Trust amendment','Working copy for discussion.\n\nThe proposed amendment updates the successor contact list. Check spelling and confirm instructions with the client.','sk']
  ].forEach(([i,title,body,author])=>{
    matters[i].documents.push({id:'doc-'+i,versions:[{title,body,author,state:'Pending',at:stamp(i+1,14)}]})
  })
  ;[[0,105,'Hearing preparation'],[1,90,'Purchase agreement review'],[4,150,'Discovery index'],[3,45,'Lease review'],[2,60,'Client call'],[5,30,'Team meeting']].forEach(([i,minutes,note],n)=>{
    matters[i].time.push({id:'work-'+n,day:n%2?monday(day):day,minutes,note,actor:n===1?'jl':'am',billable:n!==5})
  })
  return {id:'westbridge',name:'Westbridge Law',people,matters,
    office:{manager:'am',version:0,plan:'professional',cycle:'Monthly',audit:[],
      seats:people.map(p=>({id:'seat-'+p.id,holder:p.id}))}}
}
