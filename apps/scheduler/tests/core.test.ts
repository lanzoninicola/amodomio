import {test} from 'node:test';import assert from 'node:assert/strict';import {nextRun} from '../server/src/schedule.js';import {seal,unseal,hashPassword,verifyPassword} from '../server/src/crypto.js';import {allowedAddress} from '../server/src/http.js';import {jobSchema} from '../server/src/job.js';
test('intervalo',()=>assert.equal(nextRun({type:'interval',minutes:5},'UTC',new Date('2026-12-14T00:00:00Z'))?.toISOString(),'2026-12-14T00:05:00.000Z'));
test('cron São Paulo',()=>assert.equal(nextRun({type:'cron',expression:'0 8 * * *'},'America/Sao_Paulo',new Date('2026-12-14T00:00:00Z'))?.toISOString(),'2026-12-14T11:00:00.000Z'));
test('execução única expirada',()=>assert.equal(nextRun({type:'once',at:'2026-12-14T08:00:00Z'},'UTC',new Date('2026-12-14T09:00:00Z')),null));
test('criptografia e senha',()=>{const key='ab'.repeat(32);assert.deepEqual(unseal(seal({token:'secret'},key),key),{token:'secret'});assert.equal(verifyPassword('senha',hashPassword('senha')),true);});
test('SSRF',()=>{assert.equal(allowedAddress('127.0.0.1'),false);assert.equal(allowedAddress('169.254.169.254',true),false);assert.equal(allowedAddress('::ffff:127.0.0.1'),false);assert.equal(allowedAddress('8.8.8.8'),true);});
test('validação HTTP',()=>{const base={name:'teste',url:'https://example.com',method:'GET',schedule:{type:'interval',minutes:5},timezone:'UTC'};assert.equal(jobSchema.safeParse(base).success,true);assert.equal(jobSchema.safeParse({...base,url:'file:///etc/passwd'}).success,false);assert.equal(jobSchema.safeParse({...base,headers:[{key:'Host',value:'evil'}]}).success,false)});

import {upcoming} from '../server/src/schedule.js';
import {maskConfig,restoreConfig,redactResponse,MASK} from '../server/src/redaction.js';
test('cinco próximas execuções e mudança de fuso no horário de verão',()=>{
 const dates=upcoming({type:'cron',expression:'0 8 * * *'},'America/New_York',new Date('2026-03-07T00:00:00Z'));
 assert.equal(dates.length,5);assert.equal(dates[0].toISOString(),'2026-03-07T13:00:00.000Z');assert.equal(dates[1].toISOString(),'2026-03-08T12:00:00.000Z');
 assert.throws(()=>nextRun({type:'cron',expression:'0 0 8 * * *'},'UTC',new Date()));assert.throws(()=>nextRun({type:'interval',minutes:1},'Invalid/Timezone',new Date()));
});
test('data única com offset representa instante absoluto',()=>assert.equal(nextRun({type:'once',at:'2027-01-01T08:30:00-03:00'},'Asia/Tokyo',new Date('2026-12-31'))?.toISOString(),'2027-01-01T11:30:00.000Z'));
test('credenciais protegidas são preservadas, inclusive body JSON e query repetida',()=>{
 const cfg=jobSchema.parse({name:'Secret',url:'https://example.com/path?key=first&key=second',method:'POST',headers:[{key:'X-Token',value:'secret-header'}],query:[{key:'key',value:'secret-query'}],bodyType:'json',body:'{"password":"secret-body"}',schedule:{type:'interval',minutes:5},timezone:'UTC'});
 const masked=maskConfig(cfg);assert.equal(masked.body,MASK);assert.ok(!JSON.stringify(masked).includes('secret-header'));assert.deepEqual(restoreConfig(masked,cfg),cfg);assert.throws(()=>restoreConfig(masked));
 assert.ok(!redactResponse('Bearer secret-header secret-query secret-body {"token":"other-secret"}',cfg).includes('secret'));
});
test('SSRF bloqueia metadados IPv4, IPv6 e endereços reservados mesmo com allowlist',()=>{
 for(const ip of ['168.63.129.16','169.254.169.254','100.100.100.200','fd00:ec2::254','::ffff:169.254.169.254','0.0.0.0','224.0.0.1'])assert.equal(allowedAddress(ip,true),false,ip);
 assert.equal(allowedAddress('127.0.0.1',true),true);assert.equal(allowedAddress('10.0.0.1',true),true);
});
test('JSON inválido, header injetado, URL com senha e faixa HTTP inválida são rejeitados',()=>{
 const base={name:'test',url:'https://example.com',method:'POST',schedule:{type:'interval',minutes:1},timezone:'UTC'};
 for(const bad of [{bodyType:'json',body:'{'},{headers:[{key:'X-Test',value:'a\r\nb'}]},{url:'https://admin:password@example.com'},{successMin:299,successMax:200}])assert.equal(jobSchema.safeParse({...base,...bad}).success,false);
 assert.throws(()=>unseal(seal('value','ab'.repeat(32)),'cd'.repeat(32)));
});
