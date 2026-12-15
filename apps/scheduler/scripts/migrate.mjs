import {config} from 'dotenv';
import {mkdir,open} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
config({path:resolve(root,'.env')});
const databaseUrl=process.env.DATABASE_URL;
if(!databaseUrl?.startsWith('file:')||databaseUrl.includes('?')||databaseUrl==='file::memory:')throw new Error('DATABASE_URL deve apontar para um arquivo SQLite persistente.');
const path=resolve(root,'prisma',databaseUrl.slice(5));
await mkdir(dirname(path),{recursive:true,mode:0o700});
// Prisma's SQLite existence check can fail without a useful error for a missing file.
const file=await open(path,'a',0o600);await file.close();
const child=spawn(process.execPath,[resolve(root,'node_modules/prisma/build/index.js'),'migrate','deploy','--schema',resolve(root,'prisma/schema.prisma')],{stdio:'inherit',env:{...process.env,DATABASE_URL:'file:'+path}});
child.on('error',()=>process.exit(1));
child.on('exit',code=>process.exit(code??1));
