const e=(tag,text)=>{let n=document.createElement(tag);n.textContent=text;return n};
async function load(){const root=document.querySelector('#members');root.replaceChildren();try{const r=await fetch('/api/members');if(!r.ok)throw Error('Không có quyền');const {members}=await r.json();if(!members.length)root.append(e('p','Chưa có yêu cầu đăng ký.'));for(const m of members){let row=e('div','');row.className='row-actions';row.append(e('strong',m.email),e('span',({pending:'Chờ duyệt',editor:'Được sửa',revoked:'Đã thu hồi'})[m.status]));for(const [status,label] of [['editor','Duyệt'],['revoked','Thu hồi']])if(m.status!==status){const b=e('button',label);b.className='btn outline';b.onclick=async()=>{if(!confirm(label+' '+m.email+'?'))return;b.disabled=true;const q=await fetch('/api/members',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:m.id,status})});if(q.ok)load();else{alert('Không cập nhật được');b.disabled=false}};row.append(b)}root.append(row)}}catch(x){root.textContent=x.message}}
function priceHistoryTable(groups,target){
 const count=groups.reduce((total,group)=>total+group.edits.length,0);
 const wrap=e('div','');
 wrap.className='tbl-wrap';
 const table=e('table','');
 table.className='tbl';
 const header=e('thead','');
 const labels=e('tr','');
 for(const label of ['Tuyến / trạm','Từ','Đến','Giá cũ','Giá mới']){
  const cell=e('th',label);
  cell.scope='col';
  labels.append(cell);
 }
 header.append(labels);
 const body=e('tbody','');
 table.append(header,body);
 wrap.append(table);
 const formatter=new Intl.NumberFormat('vi-VN');
 const fare=value=>value===null?'—':formatter.format(value)+' ₫';
 const edits=groups.flatMap(group=>group.edits.map(edit=>[group,edit]));
 const more=e('button','');
 more.className='btn outline';
 let shown=0;
 const addPage=()=>{
  const rows=edits.slice(shown,shown+100).map(([group,[from,to,before,after]])=>{
   const line=e('tr','');
   for(const label of [group.name,from===null?'—':group.gates[from],group.gates[to],fare(before),fare(after)]){
    line.append(e('td',label));
   }
   return line;
  });
  body.append(...rows);
  shown+=rows.length;
  more.hidden=shown>=count;
  more.textContent='Xem thêm ô giá ('+shown+'/'+count+')';
 };
 more.onclick=addPage;
 const removed=groups.flatMap(group=>(group.removed??[]).map(name=>group.name+' · '+name));
 target.replaceChildren();
 if(removed.length){
  target.append(e('p','Điểm thu phí đã xóa'));
  const list=e('ul','');
  list.append(...removed.map(name=>e('li',name)));
  target.append(list);
 }
 if(count){
  target.append(e('p',count+' ô giá đã đổi'),wrap,more);
  addPage();
 }
}

async function loadHistory(){
 const root=document.querySelector('#history');
 try{
  const response=await fetch('/api/history');
  if(!response.ok)throw Error('Không tải được lịch sử.');
  const rows=await response.json();
  root.replaceChildren();
  if(!rows.length)root.append(e('p','Chưa có lần lưu nào.'));
  for(const row of rows){
   const label='Bản '+row.revision+' · '+row.actor+' · '+row.changed_at+' UTC';
   if(!row.has_price_history){
    root.append(e('p',label));
    continue;
   }
   const details=e('details','');
   const summary=e('summary',label+' · Xem chi tiết');
   const content=e('div','');
   content.className='price-history-content';
   details.append(summary,content);
   let loaded=false,loading=false;
   details.ontoggle=async()=>{
    if(!details.open||loaded||loading)return;
    loading=true;
    content.textContent='Đang tải các ô giá…';
    try{
     const response=await fetch('/api/history/'+row.revision);
     if(!response.ok)throw Error('Không tải được chi tiết ô giá.');
     priceHistoryTable(await response.json(),content);
     loaded=true;
    }catch(error){content.textContent=error.message}
    finally{loading=false}
   };
   root.append(details);
  }
 }catch(error){root.textContent=error.message}
}
load();
loadHistory();
