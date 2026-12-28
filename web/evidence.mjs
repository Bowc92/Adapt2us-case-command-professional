// Evidence is scoped to an open matter view. Never send a file or its filename.
import {chronology,evidenceKinds,evidenceState,indexRows,latest} from './workflow.mjs'

const maxBytes=8*1024*1024
async function fingerprint(file) {
  if(!file.size||file.size>maxBytes) throw Error('Use a nonempty sample file up to 8 MB.')
  const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}
const label=day=>day||'Undated'
export function indexText(data) {
  const rows=data.entries.map(e=>[e.number,label(e.day),e.kind,e.title,e.description].map(v=>v.replace(/\s+/gu,' ')).join(' · '))
  return ['CASE COMMAND PROFESSIONAL','SAMPLE EVIDENCE INDEX',data.matter,'Prepared '+data.exported,'',...rows,''].join('\n')
}
export function evidenceTools({esc,fmt,icon,person,btn,empty,panel,dialog,input,select,pair,area,checkbox,note,
  isLaw,writes,save,modal,today}) {
  const stateBadge=state=>`<span class="badge ${state.toLowerCase()}">${esc(state)}</span>`
  const dateLabel=day=>day?fmt(day,{year:'numeric',month:'short',day:'numeric'}):'Undated'
  const moment=iso=>new Date(iso).toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short'})
  const list=(m,q,status)=>chronology(m).filter(item=>{
    const v=latest(item)
    return (status==='All'||evidenceState(item)===status)&&
      [item.number,v.kind,v.title,v.source,v.day,v.description,v.fingerprint].some(x=>x.toLowerCase().includes(q))
  })
  function rows(items) {
    if(!items.length) return empty('No entries match. Try a different search or status.')
    return '<ol class="evidence-list">'+items.map(item=>{
      const v=latest(item)
      return `<li><button type="button" data-action="evidence-view" data-id="${esc(item.id)}">
        <span class="evidence-day">${dateLabel(v.day)}</span>
        <span class="evidence-desc"><small>${item.number} · ${esc(v.kind)}${v.fingerprint?' · File fingerprint':''}</small>
          <strong>${esc(v.title)}</strong><span>${esc(v.description)}</span></span>
        ${stateBadge(evidenceState(item))}${icon('right',17)}</button></li>`
    }).join('')+'</ol>'
  }
  let query='',status='All',scope=''
  function reset() {query='';status='All';scope=''}
  function refresh(m) {
    query=document.getElementById('evidence-search').value
    status=document.getElementById('evidence-status').value
    const matches=list(m,query.trim().toLowerCase(),status)
    document.getElementById('evidence-tally').textContent=matches.length+' of '+m.evidence.length+' shown'
    document.getElementById('evidence-rows').innerHTML=rows(matches)
  }
  function timeline(m) {
    if(scope!==m.id) {reset();scope=m.id}
    const items=m.evidence
    const edit=writes(m)
    const create=edit?btn('evidence-add','Add entry','plus','primary'):''
    const head='Evidence timeline'
    if(!items.length) return panel(head,empty(edit?'Start with a fictional source. An attorney reviews each entry before it can appear in the index.':'No evidence recorded.'),create,'evidence')
    const approved=indexRows(m).length
    const pending=items.filter(item=>evidenceState(item)==='Pending').length
    const matches=list(m,query.trim().toLowerCase(),status)
    const total=items.length
    const summary=`<div class="evidence-summary">
      <div><strong>${pending} pending</strong> · ${approved} approved · ${total-approved-pending} withheld
      <small>Ordered by event date. Open an entry to see its source and review history.</small></div>
      ${isLaw(m)&&approved?btn('evidence-index','Preview index','download','secondary'):''}
      </div>`
    const tools=`<div class="evidence-filters">
      <label>Search evidence<input type="search" id="evidence-search" placeholder="Title, source or number" value="${esc(query)}" autocomplete="off"></label>
      <label>Review status<select id="evidence-status">${['All','Pending','Approved','Withheld'].map(s=>'<option '+(status===s?'selected':'')+'>'+s+'</option>').join('')}</select></label>
      <small id="evidence-tally" role="status">${matches.length} of ${total} shown</small>
      </div>`
    return panel(head,summary+tools+'<div id="evidence-rows">'+rows(matches)+'</div>',create,'evidence')
  }
  function focusEntry(id) {
    const target=Array.from(document.querySelectorAll('#evidence-rows [data-action="evidence-view"]')).find(el=>el.dataset.id===id)
    // An active filter can hide a new or just-reviewed entry.
    ;(target||document.getElementById('evidence-search'))?.focus()
  }
  function edit(m,item) {
    const v=item?latest(item):{}
    const attachment=globalThis.crypto?.subtle?`<div class="fingerprint"><label>${v.fingerprint?'Replace fingerprint':'Fingerprint a fictional file'} <small>Optional</small>
      <input type="file" id="evidence-file"></label><small>Up to 8 MB. Only the SHA-256 fingerprint is recorded. The file and filename stay on this device.${v.fingerprint?' Leave blank to keep the current fingerprint.':''}</small></div>`:''
    dialog(item?'Correct '+item.number:'Add evidence',
      input('title','Entry title',v.title)+
      pair(select('kind','Type',evidenceKinds,v.kind),
        `<label>Event date <small>Optional</small><input type="date" name="day" min="1900-01-01" max="${today()}" value="${esc(v.day)}"></label>`)+
      area('description','Description for the index',v.description,600)+
      '<div class="evidence-private"><strong>Internal record</strong><small>Excluded from the index and matter summary.</small></div>'+
      input('source','Source or custodian',v.source,'text','maxlength="200"')+
      area('notes','Internal notes (optional)',v.notes,1000,false)+attachment+
      (item?area('reason','Reason for correction','',300)+note('The original stays in history. This correction needs attorney review.'):''),
      item?'Save correction':'Record entry',async (p,form)=>{
        const file=form.querySelector('#evidence-file')?.files[0]
        const digest=file?await fingerprint(file):v.fingerprint||''
        if(!form.isConnected||!modal.open) return
        const result=await save({...p,action:'registerEvidence',id:item?.id,revision:item?.versions.length,fingerprint:digest},m,'Entry saved for attorney review')
        focusEntry(result.item)
      })
  }
  function publicFields(v) {
    return `<div class="index-item"><small>${dateLabel(v.day)} · ${esc(v.kind)}</small>
      <strong>${esc(v.title)}</strong><p>${esc(v.description)}</p></div>`
  }
  function version(v,n) {
    return publicFields(v)+`<dl class="evidence-meta">
      <div><dt>Source or custodian</dt><dd>${esc(v.source)}</dd></div>
      <div><dt>Entered by</dt><dd>${esc(person(v.author).name)} · ${moment(v.at)}</dd></div>
      ${v.notes?'<div><dt>Internal notes</dt><dd>'+esc(v.notes)+'</dd></div>':''}
      ${v.fingerprint?'<div><dt>SHA-256</dt><dd><code>'+esc(v.fingerprint)+'</code></dd></div>':''}
      ${n>1?'<div><dt>Reason for correction</dt><dd>'+esc(v.reason)+'</dd></div>':''}
      </dl>`+
      v.reviews.slice().reverse().map(r=>`<div class="evidence-review">${stateBadge(r.decision)}
        ${esc(person(r.reviewer).name)} · ${moment(r.at)}${r.reason?'<p>'+esc(r.reason)+'</p>':''}</div>`).join('')
  }
  function show(m,item) {
    const v=latest(item),state=evidenceState(item)
    const canEdit=writes(m),law=canEdit&&isLaw(m)
    const prior=item.versions.slice(0,-1).map((entry,i)=>
      `<details><summary>Earlier entry · v${i+1}${icon('down',15)}</summary>${version(entry,i+1)}</details>`).reverse().join('')
    const controls=[
      law&&state!=='Approved'?btn('evidence-approve','Approve for index','check','primary',item.id):'',
      law&&state!=='Withheld'?btn('evidence-hold',state==='Approved'?'Withdraw approval':'Withhold','','secondary',item.id):'',
      canEdit&&state!=='Approved'?btn('evidence-edit','Correct entry','edit','secondary',item.id):''
    ].join('')
    const compare=v.fingerprint&&globalThis.crypto?.subtle?`<label>Compare a sample file on this device
      <input id="compare-file" type="file"></label><output id="comparison" role="status"></output>`:''
    dialog(item.number+' · Version '+item.versions.length,
      '<div class="actions">'+stateBadge(state)+'</div>'+version(v,item.versions.length)+
      (controls?'<div class="actions">'+controls+'</div>':'')+compare+prior)
    const field=modal.querySelector('#compare-file')
    if(field) field.onchange=async()=>{
      const file=field.files[0]
      const result=modal.querySelector('#comparison')
      result.textContent=file?'Comparing…':''
      if(!file) return
      try {
        const digest=await fingerprint(file)
        if(file===field.files[0]) result.textContent=digest===v.fingerprint?'Fingerprint matches.':'Fingerprint does not match.'
      } catch(err) {if(file===field.files[0]) result.textContent=err.message}
    }
  }
  function review(m,item,approve) {
    const withdrawing=evidenceState(item)==='Approved'
    const action=approve?'Approve for index':withdrawing?'Withdraw approval':'Withhold from index'
    dialog(action,'<strong>'+item.number+' · v'+item.versions.length+'</strong>'+publicFields(latest(item))+
      note(approve?'Only the number, date, type, title and description above appear in the index. Review all five before approving.':
        'This entry will stay in the internal history and be excluded from future indexes. Files already downloaded cannot be recalled.')+
      area('reason',approve?'Internal review note (optional)':'Internal reason','',500,!approve)+
      checkbox('confirmed','I reviewed this entry and confirm this decision.'),action,
      async p=>{
        await save({action:'reviewEvidence',id:item.id,revision:item.versions.length,decision:approve?'Approved':'Withheld',
          reason:p.reason,confirmed:!!p.confirmed},m,approve?'Approved for the evidence index':'Withheld from the evidence index')
        focusEntry(item.id)
      })
  }
  function download(m) {
    const entries=indexRows(m)
    dialog('Approved evidence index',
      note(esc(m.number)+' · All '+entries.length+' approved entries, regardless of filters. This unencrypted file omits internal notes, sources, file fingerprints and review history.')+
      '<div class="evidence-preview">'+entries.map(e=>'<strong>'+e.number+'</strong>'+publicFields(e)).join('')+'</div>'+
      select('format','Download format',[['txt','Text (.txt)'],['json','JSON (.json)']],'txt')+
      checkbox('confirmed','I authorize this sample index download.'),'Download index',async p=>{
        const {index}=await save({action:'exportEvidence',confirmed:!!p.confirmed},m,'Evidence index prepared')
        const json=p.format==='json',a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([json?JSON.stringify(index,null,2):indexText(index)],
          {type:json?'application/json':'text/plain;charset=utf-8'}))
        a.download=m.number+'-sample-index.'+(json?'json':'txt')
        a.click()
        document.querySelector('[data-action="evidence-index"]')?.focus({preventScroll:true})
        setTimeout(()=>URL.revokeObjectURL(a.href),5000)
      })
  }
  function action(key,id,m) {
    if(!m||m.role==='Viewer'||m.status==='Intake') return
    if(key==='evidence-add'&&writes(m)) return edit(m)
    if(key==='evidence-index'&&isLaw(m)) return download(m)
    const item=m.evidence.find(entry=>entry.id===id)
    if(!item) return
    if(key==='evidence-view') return show(m,item)
    if(!writes(m)) return
    if(key==='evidence-edit'&&evidenceState(item)!=='Approved') return edit(m,item)
    if(isLaw(m)&&['evidence-hold','evidence-approve'].includes(key)) return review(m,item,key==='evidence-approve')
  }
  return {timeline,action,reset,refresh}
}
