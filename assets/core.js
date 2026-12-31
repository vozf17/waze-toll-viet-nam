export const VEHICLES=['PRIVATE','TAXI','EV'];
export const STATION_FILE='tram-le';
export const projectFile=group=>group.rule==='pay_per_section'?STATION_FILE:group.file||group.id;
export const groupsForFile=(groups,file)=>groups.filter(group=>
 file===STATION_FILE?group.rule==='pay_per_section':
 group.rule!=='pay_per_section'&&projectFile(group)===file);
export const money=n=>n===null||n===undefined||n===''?'Chưa có giá':new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0}).format(n)+' ₫';
export function number(v){if(typeof v==='string'&&v.trim()==='')return null;if(v===null||v===undefined)return null;const n=Number(v);return Number.isFinite(n)?n:null}
export function price(v){const n=number(v);return n!==null&&n>=0&&Number.isSafeInteger(n)?n:null}
export function fareOverrides(gates,entries){
 const index=new Map(gates.map((gate,i)=>[gate.id,i]));
 const values=new Map();
 if(!Array.isArray(entries))return values;
 for(const entry of entries){
  if(!Array.isArray(entry))continue;
  const [from,to,amount]=entry;
  const row=index.get(to),col=index.get(from);
  if(!row||!col||row===col||price(amount)===null)continue;
  values.set(row+','+col,[from,to,price(amount)]);
 }
 return values;
}
export function cumulativeMatrix(matrix,overrides=new Map()){
 const totals=matrix.map((row,index)=>index===0?0:price(row[0]));
 const result=totals.map((to,i)=>totals.map((from,j)=>
  i===j?0:to===null||from===null?null:Math.abs(to-from)));
 for(const [index,[,,amount]] of overrides){
  const [row,col]=index.split(',').map(Number);
  result[row][col]=amount;
 }
 return result;
}
export const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
export const code=s=>norm(s).replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').toUpperCase();
export const newGate=(id='',name='')=>({id,name,road:'',lon:null,lat:null,price:null,segments:[],note:''});
export function wmeUrl(value){
 let url;
 try{url=new URL(value.trim())}catch{throw Error('Liên kết WME không hợp lệ.')}
 if(url.protocol!=='https:'||!/(^|\.)waze\.com$/i.test(url.hostname)||url.username||url.password){
  throw Error('Chỉ chấp nhận liên kết Waze HTTPS.');
 }
 return url;
}
export function parsePermalink(input){const u=wmeUrl(input);const p=u.searchParams;const lon=number(p.get('lon')),lat=number(p.get('lat'));const ids=(p.get('segments')||'').split(',').map(x=>Number(x)).filter(x=>Number.isSafeInteger(x)&&x>0);if(!ids.length)throw Error('Link chưa có tham số segments. Hãy lấy permalink của đoạn đường trong WME.');return {lon,lat,segments:[...new Set(ids)].map(id=>({id,permalink:u.href,fromNode:null,toNode:null,forwards:null}))};}

export function populateWmeSegments(groups,segments){
 const environment=url=>wmeUrl(url).searchParams.get('env')||'row';
 const requested=new Map(segments.map(segment=>[segment.id,{
  environment:environment(segment.permalink),
  directions:new Map(),
 }]));
 for(const group of groups)for(const gate of group.gates)for(const known of gate.segments){
  const match=requested.get(known.id);
  if(!match||!known.permalink||typeof known.forwards!=='boolean'||
     ![known.fromNode,known.toNode].every(id=>Number.isSafeInteger(id)&&id>0)||
     known.fromNode===known.toNode)continue;
  try{if(environment(known.permalink)!==match.environment)continue}
  catch{continue}
  const direction=known.forwards;
  const existing=match.directions.get(direction);
  if(!match.directions.has(direction)){
   match.directions.set(direction,{fromNode:known.fromNode,toNode:known.toNode,forwards:direction});
  }else if(existing&&(existing.fromNode!==known.fromNode||existing.toNode!==known.toNode)){
   match.directions.set(direction,null);
  }
 }
 return segments.flatMap(segment=>{
  const directions=[...requested.get(segment.id).directions.values()].filter(Boolean);
  return directions.length?directions.map(direction=>({...segment,...direction})):[segment];
 });
}

export function parseCapture(text){
 const rows=text.split(/\r\n|[\r\n]/);
 const output=[];
 const direction=value=>/^(1|true)$/i.test(value)?true:/^(0|false)$/i.test(value)?false:null;
 const validId=id=>Number.isSafeInteger(id)&&id>0;
 for(const [index,line] of rows.entries()){
  if(!line.trim())continue;
  let cells=line.split('\t').map(value=>value.trim());
  if(cells[0].toLowerCase()==='tollid'&&cells[1]?.toLowerCase()==='sectionid')continue;
  if(cells[0].toLowerCase()==='name'&&cells[3]?.toLowerCase()==='segmentid')continue;
  if(cells.length>=11&&number(cells[4])!==null&&number(cells[5])!==null&&direction(cells[9])!==null){
   cells=cells.slice(3);
  }
  const [name,lng,latitude,segmentId,from,to,forward,link='']=cells;
  const lineNumber=index+1;
  if(cells.length<7)throw Error(`Dòng ${lineNumber}: cần các cột TSV được ngăn bằng Tab.`);
  const lon=number(lng),lat=number(latitude);
  const id=number(segmentId),fromNode=number(from),toNode=number(to),forwards=direction(forward);
  if(lon===null||Math.abs(lon)>180||lat===null||Math.abs(lat)>90||
     !validId(id)||!validId(fromNode)||!validId(toNode)||fromNode===toNode||forwards===null){
   throw Error(`Dòng ${lineNumber}: kiểm tra tọa độ, SegmentID, FromNode, ToNode và chiều đi.`);
  }
  if(link){
   try{wmeUrl(link)}
   catch{throw Error(`Dòng ${lineNumber}: liên kết WME không hợp lệ.`)}
  }
  output.push({name,lon,lat,segment:{id,fromNode,toNode,forwards,permalink:link}});
 }
 if(!output.length)throw Error('Chưa có dòng dữ liệu WME.');
 return output;
}
export function gateIssues(g,rule){const issue=[];if(!g.id?.trim())issue.push('thiếu SectionID');if(!g.name?.trim())issue.push('thiếu tên điểm');if(g.lon===null||g.lat===null||!Number.isFinite(g.lon)||!Number.isFinite(g.lat)||Math.abs(g.lon)>180||Math.abs(g.lat)>90)issue.push('thiếu tọa độ hợp lệ');if(!g.segments?.length)issue.push('chưa gán segment WME');else{const unresolved=g.segments.filter(s=>!Number.isInteger(s.id)||s.id<=0||!Number.isInteger(s.fromNode)||s.fromNode<=0||!Number.isInteger(s.toNode)||s.toNode<=0||s.fromNode===s.toNode||typeof s.forwards!=='boolean');if(unresolved.length)issue.push(`${unresolved.length} segment thiếu ID/node/chiều`);}if(rule==='pay_per_section'&&price(g.price)===null)issue.push('chưa có giá lượt');return issue;}
export function groupIssues(g){const issues=[];if(!g.id?.trim()||!g.name?.trim())issues.push('Thiếu tên hoặc mã TollID');if(!g.gates.length)issues.push('Chưa có điểm thu phí');const seen=new Set();for(const s of g.gates){if(seen.has(s.id))issues.push(`${s.name}: trùng SectionID ${s.id}`);seen.add(s.id);const err=gateIssues(s,g.rule);if(err.length)issues.push(`${s.name}: ${err.join(', ')}`);}if(g.rule==='entry_exit_price'){let miss=0;const n=g.gates.length;for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(i!==j&&price(g.matrix[i]?.[j])===null)miss++;if(miss)issues.push(`Ma trận thiếu ${miss} ô giá đi/đến. Không tự coi ô trống là 0.`);}return issues;}
const segmentOut=s=>({id:number(s.id),forwards:typeof s.forwards==='boolean'?s.forwards:null,fromNode:number(s.fromNode),toNode:number(s.toNode),...(s.permalink?{permalink:s.permalink}:{})});
export function exportWaze(groups){return {tolls:groups.map(g=>{const t={toll_id:g.id,road_local_name:g.name,currency:'₫',currency_code:'VND',type:'static',rules:[g.rule],...(g.polyline?{polyline:g.polyline}:{}),sections:g.gates.map(s=>({section_id:s.id,road_local_name:s.road||g.name,section_local_name:s.name,location:[number(s.lon),number(s.lat)],segments:s.segments.map(segmentOut),...(g.rule==='pay_per_section'?{prices:[{permit_id:'',limit_to_vehicles:VEHICLES,price:price(s.price)}]}:{})}))};if(g.rule==='entry_exit_price')t.entry_exit_matrix=[{friendly_name:'Xe loại 1',permit_id:'',limit_to_vehicles:VEHICLES,matrix_prices:g.gates.map((_,from)=>g.gates.map((_,to)=>from===to?0:price(g.matrix[to]?.[from])))}];return t})};}
export function normalizeProject(input){if(!input||input.version!==1||!Array.isArray(input.groups)||!input.groups.length)throw Error('Tệp không phải bản sao dự án Waze Toll Việt Nam phiên bản 1.');if(input.groups.length>2000)throw Error('Tệp quá nhiều nhóm.');const string=(v,limit=500)=>{if(typeof v!=='string')return '';return v.slice(0,limit)};const ids=new Set();const groups=input.groups.map(g=>{if(!g||typeof g.id!=='string'||!g.id.trim()||ids.has(g.id))throw Error('TollID trống hoặc bị trùng trong tệp.');ids.add(g.id);if(!['entry_exit_price','pay_per_section'].includes(g.rule)||!Array.isArray(g.gates)||g.gates.length>300)throw Error('Quy tắc hoặc danh sách điểm thu phí không hợp lệ.');const gates=g.gates.map(s=>({id:string(s.id),name:string(s.name),road:string(s.road),lon:number(s.lon),lat:number(s.lat),price:price(s.price),note:string(s.note),segments:Array.isArray(s.segments)?s.segments.slice(0,300).map(x=>({id:number(x.id),fromNode:number(x.fromNode),toNode:number(x.toNode),forwards:typeof x.forwards==='boolean'?x.forwards:null,permalink:string(x.permalink,2000)})):[]}));const matrix=g.rule==='entry_exit_price'?gates.map((_,i)=>gates.map((_,j)=>i===j?0:price(g.matrix?.[i]?.[j]))):[];const cumulative=g.rule==='entry_exit_price'&&g.fareMode==='cumulative';const overrides=cumulative?fareOverrides(gates,g.fareOverrides):null;return {id:string(g.id),file:projectFile({rule:g.rule,file:string(g.file),id:string(g.id)}),name:string(g.name)||string(g.id),rule:g.rule,region:string(g.region),polyline:string(g.polyline,200000),note:string(g.note,3000),gates,matrix:cumulative?cumulativeMatrix(matrix,overrides):matrix,...(cumulative?{fareMode:'cumulative'}:{}),...(overrides?.size?{fareOverrides:[...overrides.values()]}:{})};});return {version:1,title:string(input.title)||'Waze Toll Việt Nam',effectiveDate:string(input.effectiveDate,30)||'2027-01-01',source:string(input.source,3000),groups};}
export function appendGate(g,s){const n=g.gates.length;g.gates.push(s);if(g.rule==='entry_exit_price'){for(const row of g.matrix)row.push(null);g.matrix.push(Array(n).fill(null).concat(0));}}
export function deleteGate(g,i){
 g.gates.splice(i,1);
 if(g.rule==='entry_exit_price'){
  g.matrix.splice(i,1);
  for(const row of g.matrix)row.splice(i,1);
  if(g.fareMode==='cumulative'){
   const overrides=fareOverrides(g.gates,g.fareOverrides);
   g.matrix=cumulativeMatrix(g.matrix,overrides);
   if(overrides.size)g.fareOverrides=[...overrides.values()];
   else delete g.fareOverrides;
  }
 }
}

export function mergeProject(base, local, remote) {
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const conflict=Symbol();
 const choose=(before,mine,theirs)=>{
  if(equal(mine,before))return theirs;
  if(equal(theirs,before)||equal(mine,theirs))return mine;
  return conflict;
 };
 const {groups:baseGroups,...baseFields}=base;
 const {groups:localGroups,...localFields}=local;
 const {groups:remoteGroups,...remoteFields}=remote;
 const fields=choose(baseFields,localFields,remoteFields);
 if(fields===conflict)return null;
 const [previous,edited,shared]=[baseGroups,localGroups,remoteGroups].map(groups=>new Map(groups.map(g=>[g.id,g])));
 const groups=[];
 for(const id of new Set([...shared.keys(),...edited.keys(),...previous.keys()])){
  const group=choose(previous.get(id),edited.get(id),shared.get(id));
  if(group===conflict)return null;
  if(group)groups.push(group);
 }
 return groups.length?{...fields,groups}:null;
}
