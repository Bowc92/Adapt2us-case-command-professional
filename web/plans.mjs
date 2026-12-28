// Display catalog only. This module cannot issue grants or start a checkout.
export const catalog={
  product:'case-command-professional',
  currency:'USD',
  checkout:false,
  plans:[
    {id:'essentials',name:'Essentials',cents:19999,min:1,max:3},
    {id:'professional',name:'Professional',cents:34999,min:4,max:10},
    {id:'enterprise',name:'Enterprise',cents:50000,min:11,max:null}
  ]
}
export const price=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:catalog.currency}).format(cents/100)
export const amount=(plan,cycle)=>plan.cents*(cycle==='Annual'?12:1)
export const planById=id=>catalog.plans.find(t=>t.id===id)
export const range=plan=>plan.max?plan.min+'–'+plan.max+' users':plan.min?plan.min+'+ users':'Contact us about seats'
export const features=[
  ['access','Users, seats and matter permissions'],
  ['conflicts','Intake and conflict review'],
  ['calendar','Calendar and deadlines'],
  ['evidence','Evidence timeline and approved index'],
  ['time','Billable and non-billable time'],
  ['history','Audit history and approved export'],
  ['documents','Versioned document review'],
  ['reports','Firm-wide reporting']
]
export function included(id,key) {
  if(!planById(id)||!features.some(([k])=>k===key)) return false
  if(key==='documents') return ['professional','enterprise'].includes(id)
  if(key==='reports') return id==='enterprise'
  return true
}
