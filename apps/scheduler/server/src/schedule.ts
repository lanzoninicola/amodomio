import {CronExpressionParser} from 'cron-parser';
import {z} from 'zod';
export const scheduleSchema=z.discriminatedUnion('type',[
 z.object({type:z.literal('interval'),minutes:z.number().int().min(1).max(525600)}),
 z.object({type:z.literal('cron'),expression:z.string().min(1).max(120)}),
 z.object({type:z.literal('once'),at:z.string().datetime({offset:true})})
]);
export type Schedule=z.infer<typeof scheduleSchema>;
export function nextRun(schedule:Schedule, timezone:string, after:Date):Date|null {
 new Intl.DateTimeFormat('en',{timeZone:timezone});
 if(schedule.type==='interval') return new Date(after.getTime()+schedule.minutes*60000);
 if(schedule.type==='once'){const at=new Date(schedule.at);return at>after?at:null;}
 if(schedule.expression.trim().split(/\s+/).length!==5) throw new Error('Use uma expressão cron de cinco campos.');
 return CronExpressionParser.parse(schedule.expression,{currentDate:after,tz:timezone}).next().toDate();
}
export function upcoming(schedule:Schedule,timezone:string,now=new Date(),count=5){const dates:Date[]=[];let cursor=now;for(let i=0;i<count;i++){const next=nextRun(schedule,timezone,cursor);if(!next)break;dates.push(next);cursor=next;}return dates;}
