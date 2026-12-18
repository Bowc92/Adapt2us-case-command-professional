// Floating wall times match the manually entered calendar. Only open items are exported.
function fold(line) {
  const encoder=new TextEncoder()
  let result='', length=0
  for(const ch of line) {
    const n=encoder.encode(ch).length
    if(length+n>75) { result+='\r\n '; length=1 }
    result+=ch
    length+=n
  }
  return result
}

function escapeText(value) {
  return value.replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&')
}

export function calendarFile(events, timestamp, includeTitles=false) {
  const stamp=timestamp.replace(/[-:]/g,'').slice(0,15)+'Z'
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ADAPT2US//Case Command Professional//EN']
  for(const e of events) {
    if(e.done) continue
    if(!/^[a-zA-Z0-9_-]{1,100}$/.test(e.id) || !/^\d{4}-\d{2}-\d{2}$/.test(e.day) ||
       !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.clock) || !['Hearing','Deadline','Meeting','Task'].includes(e.kind)) {
      throw Error('Check the saved calendar item.')
    }
    const label=includeTitles ? e.kind+' - '+escapeText(e.title) : 'Private appointment'
    lines.push('BEGIN:VEVENT','UID:'+e.id+'@ccp.adapt2us.com','DTSTAMP:'+stamp,
      'DTSTART:'+e.day.replaceAll('-','')+'T'+e.clock.replace(':','')+'00',
      'CLASS:PRIVATE','SUMMARY:[Sample] '+label,'END:VEVENT')
  }
  lines.push('END:VCALENDAR','')
  return lines.map(fold).join('\r\n')
}
