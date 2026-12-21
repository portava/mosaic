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
  const pending=test?null:(await db.rpc('pending_habits',{device:row.id,lease:row.leased_until}).throwOnError()).data
  if(!test&&(!pending?.count||pending.ttl<1))return 204
  const url=new URL(endpoint)
  if(url.protocol!=='https:'||url.port||url.username||url.password||! /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname))return 400
  if(!/^[\w-]{87}$/.test(keys.p256dh)||!/^[\w-]{22}$/.test(keys.auth))return 400
  if(!test&&Date.now()-Date.parse(row.next_at)>1800000)return 408
  const req=await buildPushHTTPRequest({privateJWK,subscription:{endpoint,keys},message:{
   adminContact:'https://portava.github.io/mosaic/',options:{ttl:pending?.ttl??120,urgency:'normal'},
   payload:{test,day:pending?.day,slot:pending?.slot,count:pending?.count}
  }})
  const res=await fetch(req.endpoint,{method:'POST',headers:req.headers,body:req.body,redirect:'error',signal:AbortSignal.timeout(6000)})
  await res.body?.cancel()
  return res.status
 }catch{return 503}
}
Deno.serve(async req=>{
 const deny=()=>new Response('Forbidden',{status:403})
 if(req.method!=='POST')return deny()
 const input=await req.json().catch(()=>null)
 if(typeof input?.ticket!=='string'||! /^[0-9a-f-]{36}$/.test(input.ticket))return deny()
 const {data:permit}=await db.from('push_runs').delete().eq('ticket',input.ticket)
  .gt('created_at',new Date(Date.now()-120000).toISOString()).select('ticket').maybeSingle()
 if(!permit)return deny()
 const key=await signingKey()
 const {data:rows}=await db.rpc('take_reminders').throwOnError()
 let sent=0,failed=0,skipped=0
 for(let i=0;i<rows.length;i+=8){
  await Promise.all(rows.slice(i,i+8).map(async(row:any)=>{
   const status=await deliver(row,key)
   if(status===204)skipped++
   else if(status>=200&&status<300)sent++
   else failed++
   const match=(q:any)=>q.eq('id',row.id).eq('leased_until',row.leased_until)
   if(status===404||status===410){
    await match(db.from('reminders').delete()).throwOnError()
   }else{
    const retry=(status===429||status>=500)&&row.attempt<3
    await match(db.from('reminders').update(retry?{status}:{test:false,status})).throwOnError()
   }
  }))
 }
 return Response.json({sent,failed,skipped})
})
