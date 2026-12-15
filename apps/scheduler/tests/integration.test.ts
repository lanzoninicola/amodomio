import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn,execFile} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {PrismaClient} from '@prisma/client';
import {unseal} from '../server/src/crypto.js';
const exec=promisify(execFile);
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function until<T>(read:()=>Promise<T>,check:(v:T)=>boolean,ms=10000):Promise<T>{const end=Date.now()+ms;let result:T;do{result=await read();if(check(result))return result;await sleep(100);}while(Date.now()<end);throw new Error('Condição não atingida: '+JSON.stringify(result!));}

test('API e scheduler com SQLite persistente e endpoint local', {timeout:90000}, async t=>{
  const directory=await mkdtemp(join(tmpdir(),'scheduler-test-'));
  const databaseUrl='file:'+join(directory,'scheduler.db');
  const key='ab'.repeat(32);
  const baseEnv={...process.env,NODE_ENV:'test',DATABASE_URL:databaseUrl,ADMIN_USERNAME:'admin',ADMIN_PASSWORD:'review-only-password',ENCRYPTION_KEY:key,DEFAULT_TIMEZONE:'America/Sao_Paulo',EXECUTION_RETENTION_DAYS:'1',ALLOW_PRIVATE_HOSTS:'127.0.0.1',HOST:'127.0.0.1',TRUST_PROXY:'0'};
  let count=0;
  const target=createServer((req,res)=>{
    if(req.url==='/retry'){count++;res.writeHead(count===1?503:200);res.end('retry');}
    else if(req.url==='/slow'){setTimeout(()=>res.end('slow'),2000);}
    else if(req.url==='/redirect'){res.writeHead(302,{Location:'http://169.254.169.254/latest/meta-data/'});res.end();}
    else if(req.url==='/same-origin'){res.writeHead(302,{Location:'/ok'});res.end();}
    else if(req.url==='/large'){res.end('x'.repeat(20000));}
    else res.end(JSON.stringify({authorization:req.headers.authorization,token:'unknown-response-token',url:req.url}));
  });
  t.after(()=>{target.closeAllConnections();target.close();});
  target.listen(0,'127.0.0.1');await once(target,'listening');
  const endpoint=`http://127.0.0.1:${(target.address() as {port:number}).port}`;
  const reserve=createServer();reserve.listen(0,'127.0.0.1');await once(reserve,'listening');
  const port=(reserve.address() as {port:number}).port;await new Promise<void>(r=>reserve.close(()=>r()));
  const origin=`http://127.0.0.1:${port}`;
  await exec(process.execPath,['scripts/migrate.mjs'],{env:baseEnv});
  const db=new PrismaClient({datasourceUrl:databaseUrl});
  let child:ReturnType<typeof spawn>|undefined;let logs='';let cookie='';
  async function start(){child=spawn(process.execPath,['--import','tsx','server/src/index.ts'],{env:{...baseEnv,PORT:String(port),PUBLIC_ORIGIN:origin},stdio:['ignore','pipe','pipe']});child.stdout?.on('data',d=>logs+=d.toString());child.stderr?.on('data',d=>logs+=d.toString());await until(async()=>{try{return (await fetch(origin+'/ready')).status;}catch{return 0;}},s=>s===200,15000);}
  async function stop(signal:NodeJS.Signals='SIGTERM'){if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill(signal);await exited;}}
  async function request(path:string,method='GET',body?:unknown,extra:Record<string,string>={}){const res=await fetch(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json'}),...extra},body:body===undefined?undefined:JSON.stringify(body)});return {res,data:await res.json()};}
  async function login(password=baseEnv.ADMIN_PASSWORD){const result=await request('/login','POST',{username:'admin',password});if(result.res.ok)cookie=result.res.headers.get('set-cookie')!.split(';')[0];return result;}
  const config=(path='/ok',overrides:Record<string,unknown>={})=>({name:'Review',url:endpoint+path,method:'GET',enabled:false,schedule:{type:'interval',minutes:5},timezone:'America/Sao_Paulo',...overrides});
  async function create(path='/ok',overrides:Record<string,unknown>={}){const result=await request('/jobs','POST',config(path,overrides));assert.equal(result.res.status,201,JSON.stringify(result.data));return result.data;}
  async function completed(id:string,status?:string){return until(async()=>(await request('/history?jobId='+id)).data as any[],rows=>rows.some(x=>status?x.status===status:!['running','skipped'].includes(x.status)));}
  try {
    await start();
    await t.test('autenticação, cookie, proteção de rotas e CSRF',async()=>{
      assert.equal((await request('/jobs')).res.status,401);
      assert.equal((await login('incorrect')).res.status,401);
      const result=await login();assert.equal(result.res.status,200);assert.match(result.res.headers.get('set-cookie')!,/HttpOnly/);assert.match(result.res.headers.get('set-cookie')!,/SameSite=Strict/);
      assert.equal((await request('/jobs','POST',config(),{Origin:'https://evil.example'})).res.status,403);
      assert.equal((await fetch(origin+'/health')).status,200);
      assert.equal((await request('/jobs','POST',{...config(),headers:[{key:'Host',value:'evil'}]})).res.status,400);
      assert.equal((await fetch(origin+'/api/jobs',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:'{'})).status,400);
    });
    const job=await create('/ok?access_token=url-secret',{headers:[{key:'Authorization',value:'Bearer header-secret'}],query:[{key:'key',value:'query-secret'}]});
    await t.test('mascaramento, edição, duplicação e criptografia persistida',async()=>{
      const list=(await request('/jobs')).data;assert.ok(!JSON.stringify(list).includes('header-secret'));assert.ok(!JSON.stringify(list).includes('url-secret'));assert.ok(!JSON.stringify(list).includes('query-secret'));
      const edited=await request('/jobs/'+job.id,'PUT',{...job,name:'Edited'});assert.equal(edited.res.status,200);
      const stored=await db.job.findUniqueOrThrow({where:{id:job.id}});assert.ok(!stored.config.includes('header-secret'));assert.equal(unseal<any>(stored.config,key).headers[0].value,'Bearer header-secret');
      assert.equal((await request('/jobs/'+job.id+'/duplicate','POST')).res.status,201);
    });
    await t.test('execução manual, histórico por detalhe e resposta mascarada',async()=>{
      assert.equal((await request('/jobs/'+job.id+'/run','POST')).res.status,202);
      const rows=await completed(job.id,'success');assert.equal(rows[0].responseBody,null);assert.equal(rows[0].trigger,'manual');
      const detail=(await request('/history/'+rows[0].id)).data;assert.ok(!detail.responseBody.includes('header-secret'));assert.ok(!detail.responseBody.includes('url-secret'));assert.ok(!detail.responseBody.includes('unknown-response-token'));assert.equal(detail.job.config,undefined);
    });
    await t.test('execução automática e pausa após execução única',async()=>{
      const onceJob=await create('/ok',{enabled:true,schedule:{type:'once',at:new Date(Date.now()+1800).toISOString()}});await completed(onceJob.id,'success');
      assert.equal((await db.job.findUniqueOrThrow({where:{id:onceJob.id}})).enabled,false);
      assert.equal((await request('/jobs','POST',config('/ok',{enabled:true,schedule:{type:'once',at:'2020-01-01T00:00:00Z'}}))).res.status,400);
    });
    await t.test('retry registra falha HTTP e sucesso',async()=>{
      count=0;const retry=await create('/retry',{retries:1,retryDelaySeconds:1});await request('/jobs/'+retry.id+'/run','POST');const rows=await completed(retry.id,'success');assert.equal(rows.length,2);assert.equal(rows[0].attempt,2);assert.equal(rows[1].status,'http_error');
    });
    await t.test('timeout e bloqueio de concorrência',async()=>{
      const slow=await create('/slow',{timeoutSeconds:1});await request('/jobs/'+slow.id+'/run','POST');assert.equal((await request('/jobs/'+slow.id+'/run','POST')).res.status,409);await completed(slow.id,'timeout');
    });
    await t.test('concorrência agendada registra execução ignorada',async()=>{
      const slow=await create('/slow');await request('/jobs/'+slow.id+'/run','POST');await until(async()=>(await request('/history?jobId='+slow.id)).data as any[],rows=>rows.some(x=>x.status==='running'));
      await db.job.update({where:{id:slow.id},data:{enabled:true,nextRunAt:new Date(Date.now()-100)}});await completed(slow.id,'skipped');await completed(slow.id,'success');await db.job.update({where:{id:slow.id},data:{enabled:false,nextRunAt:null}});
    });
    await t.test('SSRF, redirecionamentos e limite de resposta',async()=>{
      const blocked=await create('/redirect',{followRedirects:true});await request('/jobs/'+blocked.id+'/run','POST');await completed(blocked.id,'connection_error');
      const metadata=await create('/ok',{url:'http://169.254.169.254/latest/meta-data/'});await request('/jobs/'+metadata.id+'/run','POST');await completed(metadata.id,'connection_error');
      const redirect=await create('/same-origin',{followRedirects:true});await request('/jobs/'+redirect.id+'/run','POST');await completed(redirect.id,'success');
      const large=await create('/large');await request('/jobs/'+large.id+'/run','POST');const rows=await completed(large.id,'success');assert.equal((await request('/history/'+rows[0].id)).data.responseBody.length,16384);
    });
    await t.test('reinício abrupto preserva sessão/jobs, interrompe histórico e descarta execução perdida',async()=>{
      const slow=await create('/slow');await request('/jobs/'+slow.id+'/run','POST');await until(async()=>(await request('/history?jobId='+slow.id)).data as any[],r=>r.some(x=>x.status==='running'));
      await stop('SIGKILL');
      await db.job.update({where:{id:job.id},data:{enabled:true,nextRunAt:new Date(Date.now()-60000)}});
      const before=await db.jobExecution.count({where:{jobId:job.id}});
      await db.jobExecution.create({data:{jobId:job.id,trigger:'manual',status:'success',startedAt:new Date(Date.now()-3*86400000),finishedAt:new Date(Date.now()-3*86400000)}});
      await start();assert.equal((await request('/me')).res.status,200);await completed(slow.id,'interrupted');
      assert.equal(await db.jobExecution.count({where:{jobId:job.id}}),before);assert.ok((await db.job.findUniqueOrThrow({where:{id:job.id}})).nextRunAt!>new Date());
    });
    await t.test('pausa, logout e invalidação de sessões na troca de senha',async()=>{
      const current=(await request('/jobs')).data.find((x:any)=>x.id===job.id);
      assert.equal((await request('/jobs/'+job.id,'PUT',{...current,enabled:false})).res.status,200);assert.equal((await db.job.findUniqueOrThrow({where:{id:job.id}})).nextRunAt,null);
      assert.equal((await request('/password','POST',{current:baseEnv.ADMIN_PASSWORD,password:'changed-review-password'})).res.status,200);assert.equal((await request('/jobs')).res.status,401);
      assert.equal((await login('changed-review-password')).res.status,200);await request('/logout','POST');assert.equal((await request('/jobs')).res.status,401);
    });
    await t.test('rate limiting no login',async()=>{
      assert.equal((await login('changed-review-password')).res.status,200);
      let status=0;for(let i=0;i<5;i++)status=(await login('incorrect')).res.status;assert.equal(status,429);
    });
    await t.test('encerramento gracioso interrompe requisição em andamento',async()=>{
      const slow=await create('/slow');await request('/jobs/'+slow.id+'/run','POST');await until(()=>db.jobExecution.findMany({where:{jobId:slow.id}}),rows=>rows.some(x=>x.status==='running'));await stop();assert.equal((await db.jobExecution.findFirstOrThrow({where:{jobId:slow.id}})).status,'interrupted');
    });
    assert.ok(!logs.includes('header-secret'));assert.ok(!logs.includes('query-secret'));
  } finally {await stop();await db.$disconnect();target.closeAllConnections();await new Promise<void>(r=>target.close(()=>r()));await rm(directory,{recursive:true,force:true});}
});
