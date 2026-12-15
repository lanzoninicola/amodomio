import {config} from 'dotenv';
import {fileURLToPath} from 'node:url';
config({path:fileURLToPath(new URL(import.meta.url.includes('/server/src/')?'../../.env':'../.env',import.meta.url))});
import {z} from 'zod';
const schema=z.object({NODE_ENV:z.enum(['development','test','production']).default('development'),PORT:z.coerce.number().int().min(1).max(65535).default(7433),HOST:z.string().default('0.0.0.0'),DATABASE_URL:z.string().min(1),ADMIN_USERNAME:z.string().min(1).default('admin'),ADMIN_PASSWORD:z.string().min(12),ENCRYPTION_KEY:z.string().regex(/^[a-fA-F0-9]{64}$/),DEFAULT_TIMEZONE:z.string().default('America/Sao_Paulo'),EXECUTION_RETENTION_DAYS:z.coerce.number().int().min(1).max(365).default(30),PUBLIC_ORIGIN:z.string().url(),TRUST_PROXY:z.enum(['0','1']).default('0').transform(Number),ALLOW_PRIVATE_HOSTS:z.string().default('')});
export const env=schema.parse(process.env);
new Intl.DateTimeFormat('en',{timeZone:env.DEFAULT_TIMEZONE});

const origin=new URL(env.PUBLIC_ORIGIN);
if(origin.origin!==env.PUBLIC_ORIGIN||!['http:','https:'].includes(origin.protocol))throw new Error('PUBLIC_ORIGIN deve conter somente a origem HTTP(S), sem barra final.');
if(env.NODE_ENV==='production'&&origin.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(origin.hostname))throw new Error('PUBLIC_ORIGIN deve usar HTTPS em produção.');
if(env.NODE_ENV==='production'&&(/^(password|admin|changeme|123456|scheduler)/i.test(env.ADMIN_PASSWORD)||/^(.)\1+$/.test(env.ADMIN_PASSWORD)))throw new Error('Defina uma senha de administrador segura.');
