import {Badge} from '@/components/ui/badge';
import {employmentStatuses} from './employee-options';

export function InitialsAvatar({name,small=false}) {
  const words=(name||'').trim().split(/\s+/).filter(Boolean),initials=words.length?words[0][0]+(words.length>1?words.at(-1)[0]:''):'';
  return <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary/15 font-semibold uppercase text-primary ${small?'size-7 text-xs':'size-10 text-sm'}`}>{initials||'—'}</span>;
}
export function EmploymentBadge({status}){
  const [tone,icon]=({ACTIVE:['success','check'],PROBATION:['warning','clock'],NOTICE_PERIOD:['warning','clock'],SUSPENDED:['warning','suspended'],EXITED:['neutral','exited']})[status]||['neutral','neutral'];
  return <Badge variant="outline" tone={tone} icon={icon}>{employmentStatuses.find(([value])=>value===status)?.[1]||(status?String(status).toLowerCase().replaceAll('_',' ').replace(/^./,letter=>letter.toUpperCase()):'No employment')}</Badge>;
}
