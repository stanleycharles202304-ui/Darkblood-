// Combines two sets of changes to the same chats, from two devices or two windows, without losing either.
export const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function merge(base,local,remote){
  const asMap=arr=>new Map(arr.map(c=>[c.id,c]));
  const [old,own,other]=[base,local,remote].map(s=>asMap(s.chats));
  const list=[];
  for(const id of new Set([...own.keys(),...other.keys()])){
    const a=old.get(id),b=own.get(id),c=other.get(id);
    if(!a){if(b||c)list.push(b||c);continue;}
    if(!b||!c){
      const changed=b||c;
      if(changed&&!equal(changed,a))list.push({...changed,id:crypto.randomUUID(),title:"Recovered · "+changed.title.slice(0,50)});
      continue;
    }
    if(equal(a,b)){list.push(c);continue;}
    if(!equal(a,c)&&!equal(c,b))list.push({...c,id:crypto.randomUUID(),title:"Other device · "+c.title.slice(0,50)});
    list.push(b);
  }
  const prefs={...remote.settings};
  for(const k of Object.keys(local.settings))if(!equal(local.settings[k],base.settings[k]))prefs[k]=local.settings[k];
  return {chats:list.sort((a,b)=>b.updated-a.updated),settings:prefs};
}
