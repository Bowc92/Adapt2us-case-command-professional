import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sample,demoSession} from '../web/sample.mjs'
import {command} from '../web/workflow.mjs'

const input={action:'calendarExport',matter:'sample-0',version:1,confirmed:true}
test('only authorized active matter attorneys can prepare a calendar',()=>{
  const f=sample(), before=structuredClone(f)
  for(const role of ['sk','rd']) assert.throws(()=>command(f,demoSession(role),input),{status:403})
  for(const session of [{revoked:true},{tenant:'elsewhere'},{subject:'outside'}]) {
    assert.throws(()=>command(f,{...demoSession(),...session},input),{status:403})
  }
  for(const change of [{confirmed:false},{matter:'sample-8'},{matter:'sample-9'}]) {
    assert.throws(()=>command(f,demoSession(),{...input,...change}),{status:403})
  }
  assert.throws(()=>command(f,demoSession(),{...input,version:0}),{status:409})
  assert.deepEqual(f,before)
})
test('one matter only, private labels by default, audited, open events only',()=>{
  const f=sample('2026-12-01')
  f.matters[0].events[1].done=true
  const {calendar}=command(f,demoSession(),input)
  assert.equal(calendar.match(/BEGIN:VEVENT/g).length,1)
  assert.match(calendar,/DTSTART:20261201T090000\r\nCLASS:PRIVATE\r\nSUMMARY:\[Sample\] Private appointment/)
  assert.doesNotMatch(calendar,/Motion|Hayes|Northline|Discovery|Hearing|Witness/)
  assert.equal(f.matters[0].audit[0].action,'Prepared calendar download')
  assert.equal(f.matters[0].version,2)
  assert.throws(()=>command(f,demoSession(),input),{status:409})
  f.matters[0].events[0].done=true
  assert.throws(()=>command(f,demoSession(),{...input,version:2}),{status:409})
})
test('optional titles fold UTF-8, escape reserved characters and cannot add events',()=>{
  const f=sample()
  f.matters[0].events[0].title='A;B,C\\D\rBEGIN:VEVENT\n'+ '🎯'.repeat(60)
  const {calendar}=command(f,demoSession('jl'),{...input,titles:true})
  assert.ok(calendar.split('\r\n').every(line=>Buffer.byteLength(line)<=75))
  const raw=calendar.replaceAll('\r\n ','')
  assert.ok(raw.includes('A\\;B\\,C\\\\D\\nBEGIN:VEVENT\\n'+'🎯'.repeat(60)))
  assert.equal(raw.split('\r\nBEGIN:VEVENT\r\n').length,3)
  assert.ok(raw.endsWith('END:VCALENDAR\r\n'))
})
