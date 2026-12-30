export function priceChanges(previous,next){
 const oldGroups=new Map(previous.groups.map(group=>[group.id,group]));
 const newGroups=new Map(next.groups.map(group=>[group.id,group]));
 const result=[];
 for(const id of new Set([...oldGroups.keys(),...newGroups.keys()])){
  const oldGroup=oldGroups.get(id),newGroup=newGroups.get(id);
  const name=newGroup?.name??oldGroup.name;
  const fixed=(newGroup??oldGroup).rule==='pay_per_section';
  const oldGates=new Map((oldGroup?.gates??[]).map((gate,index)=>[gate.id,{gate,index}]));
  const newGates=new Map((newGroup?.gates??[]).map((gate,index)=>[gate.id,{gate,index}]));
  const removed=[...oldGates].filter(([id])=>!newGates.has(id)).map(([,entry])=>entry.gate.name);
  const ids=[...new Set([...newGates.keys(),...oldGates.keys()])];
  const gates=ids.map(id=>(newGates.get(id)??oldGates.get(id)).gate.name);
  const entries=ids.map(id=>[oldGates.get(id),newGates.get(id)]);
  const edits=[];
  for(const [to,[oldTo,newTo]] of entries.entries()){
   if(fixed){
    const before=oldTo?.gate.price??null,after=newTo?.gate.price??null;
    if(before!==after)edits.push([null,to,before,after]);
    continue;
   }
   for(const [from,[oldFrom,newFrom]] of entries.entries()){
    if(from===to)continue;
    const before=oldGroup?.matrix[oldTo?.index]?.[oldFrom?.index]??null;
    const after=newGroup?.matrix[newTo?.index]?.[newFrom?.index]??null;
    if(before!==after)edits.push([from,to,before,after]);
   }
  }
  if(edits.length||removed.length)result.push({name,gates,edits,removed});
 }
 return result;
}

export function priceHistoryParts(previous,next){
 const edits=priceChanges(previous,next);
 return edits.length?JSON.stringify(edits).match(/.{1,120000}/gsu):[];
}
