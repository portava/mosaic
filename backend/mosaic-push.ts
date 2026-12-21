import {createClient} from 'npm:@supabase/supabase-js@2.121.0'
import {buildPushHTTPRequest} from 'npm:@pushforge/builder@2.0.5'

const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
async function signingKey(){
 const {data,error}=await db.from('push_signing').select('signing_key').maybeSingle()
 if(error)throw error
 if(data)return data.signing_key
 const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
 const signing_key=await crypto.subtle.exportKey('jwk',pair.privateKey)
 const bytes=await crypto.subtle.exportKey('raw',pair.publicKey)
 const application_key=btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
 await db.from('push_signing').insert({application_key,signing_key}).throwOnError()
 return signing_key
}
async function deliver(row:any,privateJWK:any){
 const {endpoint,keys,test}=row
 try{
  // Read the current plan at delivery time, including on every retry.
  const pending=test?null:(await db.rpc('issue_choices',{p_device:row.id,p_lease:row.leased_until,p_repeat:row.snooze??null}).throwOnError()).data
  if(!test&&(!pending?.items?.length||pending.ttl<1))return 204
  const url=new URL(endpoint)
  if(url.protocol!=='https:'||url.port||url.username||url.password||! /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname))return 400
  if(!/^[\w-]{87}$/.test(keys.p256dh)||!/^[\w-]{22}$/.test(keys.auth))return 400
  if(!test&&Date.now()-Date.parse(row.next_at)>1800000)return 408
  const items=pending?.items??[]
  // Keep encrypted packets small even with many simultaneous reminders.
  for(let i=0;i<Math.max(1,items.length);i+=10){
   const req=await buildPushHTTPRequest({privateJWK,subscription:{endpoint,keys},message:{
    adminContact:'https://portava.github.io/mosaic/',options:{ttl:pending?.ttl??120,urgency:'normal'},
    payload:{test,day:pending?.day,slot:pending?.slot,count:items.length,items:items.slice(i,i+10)}
   }})
   const res=await fetch(req.endpoint,{method:'POST',headers:req.headers,body:req.body,redirect:'error',signal:AbortSignal.timeout(6000)})
   await res.body?.cancel()
   if(!res.ok)return res.status
  }
  return 201
 }catch{return 503}
}
const cors={'Access-Control-Allow-Origin':'https://portava.github.io','Access-Control-Allow-Headers':'apikey, authorization, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
 const deny=()=>new Response('Forbidden',{status:403})
 if(req.method!=='POST')return deny()
 const input=await req.json().catch(()=>null)
 if(input?.choice==='done'||input?.choice==='snooze'){
  if(!/^[0-9a-f-]{36}$/.test(input.key)||typeof input.endpoint!=='string'||input.endpoint.length>1800)return deny()
  const {data,error}=await db.rpc('apply_choice',{p_nonce:input.key,p_action:input.choice,p_endpoint:input.endpoint})
  return Response.json({result:error?'retry':data},{status:error?503:200,headers:cors})
 }
 if(typeof input?.ticket!=='string'||! /^[0-9a-f-]{36}$/.test(input.ticket))return deny()
 const {data:permit}=await db.from('push_runs').delete().eq('ticket',input.ticket)
  .gt('created_at',new Date(Date.now()-120000).toISOString()).select('ticket').maybeSingle()
 if(!permit)return deny()
 const key=await signingKey()
 const {data:rows}=await db.rpc('take_reminders').throwOnError()
 const {data:repeats}=await db.rpc('take_snoozes').throwOnError()
 rows.push(...repeats)
 let sent=0,failed=0,skipped=0
 for(let i=0;i<rows.length;i+=8){
  await Promise.all(rows.slice(i,i+8).map(async(row:any)=>{
   const status=await deliver(row,key)
   if(status===204)skipped++
   else if(status>=200&&status<300)sent++
   else failed++
   const match=(q:any)=>q.eq('id',row.id).eq('leased_until',row.leased_until)
   if(row.snooze){
    if(status===404||status===410)await db.from('reminders').delete().eq('id',row.id).throwOnError()
    else if(!((status===429||status>=500)&&row.attempt<3)){
     await db.from('push_choices').update({wake_at:null}).eq('nonce',row.snooze).eq('lease',row.leased_until).throwOnError()
    }
   }else if(status===404||status===410){
    await match(db.from('reminders').delete()).throwOnError()
   }else{
    const retry=(status===429||status>=500)&&row.attempt<3
    await match(db.from('reminders').update(retry?{status}:{test:false,status})).throwOnError()
   }
  }))
 }
 return Response.json({sent,failed,skipped})
})
