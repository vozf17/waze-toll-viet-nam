import {money,number,price,cumulativeMatrix,fareOverrides,norm,code,newGate,parsePermalink,populateWmeSegments,parseCapture,gateIssues,groupIssues,exportWaze,normalizeProject,appendGate,deleteGate,mergeProject,STATION_FILE,projectFile,groupsForFile} from './core.js';
const $=id=>document.getElementById(id);const esc=s=>String(s??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));let seed,project,ref,mode='route',selected='',sub='prices',query='',onlyMissing=false,refKind='r',referenceId=0,refVehicle=1,refTicket='L';let toastTimer;let diagSym=true;
const getGroup=()=>project?.groups.find(g=>g.id===selected);const numText=x=>x==null?'':String(x);const displayName=g=>g.name||g.id;const safeFilename=s=>String(s||'waze').replace(/[^A-Za-z0-9_.-]+/g,'_');const sorted=a=>a;
function toast(s){$('toast').textContent=s;$('toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),3600)}
let revision=0, baseProject, dirty=false, busy=false, admin=false, conflict=false, saveDebounce, retryDelay=1200, liveData=null, liveName='waze', liveDraft=true;
function scheduleSave(delay=1200){
 clearTimeout(saveDebounce);
 saveDebounce=setTimeout(commit,delay);
}
function save(){
 dirty=true;$('commitBtn').disabled=busy||conflict;
 $('saveStatus').textContent=conflict?'Xung đột phiên bản · sao lưu rồi đối chiếu bản chung':'Đang chờ tự lưu…';
 if(!conflict)scheduleSave();
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
window.addEventListener('online',()=>{if(dirty)commit();else syncShared()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncShared()});
async function reconcile(){
 const response=await fetch('/api/project');
 if(!response.ok)return false;
 const next=await response.json();
 const remote=normalizeProject(next.project);
 const merged=mergeProject(baseProject,normalizeProject(project),remote);
 if(!merged)return false;
 project=merged;
 baseProject=remote;
 revision=next.revision;
 dirty=JSON.stringify(merged)!==JSON.stringify(remote);
 render();
 return true;
}
async function commit(){
 clearTimeout(saveDebounce);if(busy||!dirty||conflict)return;
 if($('dialog').open){scheduleSave();return}
 busy=true;$('commitBtn').disabled=true;const snapshot=JSON.stringify(project);$('saveStatus').textContent='Đang lưu chung…';
 try{
 const r=await fetch('/api/project',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,project:JSON.parse(snapshot)})});
 const result=await r.json().catch(()=>({}));
 if(r.status===409&&await reconcile()){
  $('saveStatus').textContent=dirty?'Đã hợp nhất · đang chờ tự lưu…':'Đã đồng bộ · bản '+revision;
  if(dirty)scheduleSave();
  return;
 }
 if(!r.ok){
  conflict=r.status===409;
  const error=new Error(result.error||'Không lưu được');
  error.retryable=r.status>=500||r.status===429;
  throw error;
 }
 baseProject=normalizeProject(JSON.parse(snapshot));
 retryDelay=1200;
 revision=result.revision;dirty=JSON.stringify(project)!==snapshot;$('saveStatus').textContent=dirty?'Đang chờ tự lưu…':'Đã tự lưu · bản '+revision;
 if(dirty)scheduleSave();
 }catch(e){
  if(e.retryable||e instanceof TypeError){
   retryDelay=Math.min(retryDelay*2,60000);
   $('saveStatus').textContent='Chưa kết nối · sẽ tự thử lưu lại';
   scheduleSave(retryDelay);
  }else{
   $('saveStatus').textContent=conflict?'Xung đột phiên bản · sao lưu rồi đối chiếu bản chung':'Chưa lưu · '+e.message;
   toast(conflict?'Một thành viên đã sửa cùng nhóm. Hãy sao lưu bản của bạn trước khi tải lại.':e.message);
  }
 }
 finally{busy=false;$('commitBtn').disabled=!dirty||conflict}
}
$('commitBtn').onclick=commit;
function changed(){save();renderMetrics();refreshLivePreview()}
const stationGroup=group=>group.rule==='pay_per_section';
const exportSelection=(group,scope)=>stationGroup(group)||scope==='file'
 ?groupsForFile(project.groups,projectFile(group)):[group];
const jsonFilename=(name,draft)=>safeFilename(name)+(draft&&name!==STATION_FILE?'-nhap':'')+'.json';
function refreshLivePreview(){
 const g=getGroup();$('livePreview').hidden=!g||mode==='reference';if(!g||mode==='reference')return;
 const stations=stationGroup(g);
 const scope=stations?'file':$('liveScope').value;
 $('liveScope').hidden=stations;
 $('liveScopeLabel').hidden=stations;
 const groups=exportSelection(g,scope);
 liveData=exportWaze(groups);liveName=scope==='file'?projectFile(g):g.id;
 const count=groups.reduce((n,g)=>n+groupIssues(g).length,0);liveDraft=count>0;
 $('liveHeading').textContent=stations?'Tất cả trạm lẻ · '+STATION_FILE+'.json':groups.length===1?g.name:projectFile(g);
 $('liveStatus').textContent=liveDraft?'JSON nháp · '+count+' nội dung cần hoàn thiện':'JSON đủ trường cơ bản · cập nhật ngay khi chỉnh sửa';
 $('liveCode').textContent=JSON.stringify(liveData,null,2);
 $('liveDownload').textContent=liveDraft?'Tải JSON nháp':'Tải JSON';
}
$('liveScope').onchange=refreshLivePreview;
$('liveCopy').onclick=async()=>{if(liveData)try{await navigator.clipboard.writeText(JSON.stringify(liveData,null,2));toast('Đã sao chép JSON trực tiếp')}catch{toast('Không sao chép được. Hãy tải JSON.')}};
$('liveDownload').onclick=()=>{if(liveData)download(liveData,jsonFilename(liveName,liveDraft))};
async function syncShared(){
 if(!project||dirty||busy||conflict||document.visibilityState!=='visible'||$('dialog').open||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
 try{const r=await fetch('/api/revision');if(!r.ok)return;const {revision:remote}=await r.json();if(remote===revision)return;
 const result=await fetch('/api/project');if(!result.ok||dirty||busy)return;
 const next=await result.json();if(dirty||busy||next.revision<=revision||$('dialog').open)return;
 project=normalizeProject(next.project);baseProject=structuredClone(project);revision=next.revision;
 $('saveStatus').textContent='Đã đồng bộ · bản '+revision;render();
 }catch{}
}
setInterval(syncShared,30000);

function renderMetrics(){if(!project)return;let rt=project.groups.filter(g=>g.rule==='entry_exit_price'),st=project.groups.filter(g=>g.rule==='pay_per_section');const gates=project.groups.flatMap(g=>g.gates.map(s=>[s,g.rule]));const mapped=gates.filter(([s,r])=>gateIssues(s,r).length===0).length;const ready=project.groups.filter(g=>!groupIssues(g).length).length;$('metrics').innerHTML=[['Nhóm cao tốc',rt.length,'ma trận vào / ra'],['Trạm lẻ',st.reduce((a,g)=>a+g.gates.length,0),'điểm thu phí'],['Thông tin WME đủ',mapped+' / '+gates.length,'điểm đã kiểm tra trường'],['Nhóm đủ dữ liệu',ready,'sẵn sàng xuất để kiểm thử']].map(([a,b,c])=>`<div class="metric"><span>${a}</span><strong>${b}</strong><small class="suffix">${c}</small></div>`).join('');$('routeCount').textContent=rt.length;$('stationCount').textContent=st.reduce((a,g)=>a+g.gates.length,0);$('effectiveDate').textContent='Giá tham chiếu '+project.effectiveDate.split('-').reverse().join('/')}
function render(){renderMetrics();document.querySelectorAll('[data-mode]').forEach(b=>{const a=b.dataset.mode===mode;b.classList.toggle('active',a);b.setAttribute('aria-selected',a)});$('newBtn').hidden=mode==='reference';$('filterBtn').hidden=mode==='reference';$('filterBtn').setAttribute('aria-pressed',onlyMissing);$('listLabel').textContent=mode==='reference'?'Danh mục VETC':mode==='route'?'Danh sách tuyến':'Nhóm trạm thu phí';renderList();renderPanel()}
function renderList(){const x=norm(query);if(mode==='reference') {const arr=ref[refKind];const hits=arr.map((r,i)=>[r,i]).filter(([r])=>norm(r.n+' '+(r.p||r.v||'')+' '+(r.a||'')).includes(x));if(!hits.some(([,i])=>i===referenceId))referenceId=hits[0]?.[1]??-1;$('items').innerHTML=`<div class="row-actions"><button class="btn ${refKind==='r'?'primary':'light'}" data-ref-kind="r">28 cao tốc</button><button class="btn ${refKind==='o'?'primary':'light'}" data-ref-kind="o">93 trạm</button></div>`+hits.map(([r,i])=>`<button class="item ${i===referenceId?'selected':''}" data-ref="${i}"><b>${esc(r.n)}</b><small>${esc(r.p||r.v||'')}</small></button>`).join('');return}let groups=project.groups.filter(g=>g.rule===(mode==='route'?'entry_exit_price':'pay_per_section'));groups=groups.filter(g=>norm([g.name,g.id,g.region,...g.gates.map(s=>s.name)].join(' ')).includes(x)&&(!onlyMissing||groupIssues(g).length));if(!groups.some(g=>g.id===selected))selected=groups[0]?.id||'';$('items').innerHTML=groups.map(g=>{let n=groupIssues(g).length;return `<button class="item ${g.id===selected?'selected':''}" data-id="${esc(g.id)}"><b>${esc(displayName(g))}</b><small>${esc(g.id)} · ${g.gates.length} điểm</small><span class="badge ${n?'warn':'ok'}">${n?'Cần rà soát':'Đủ trường'}</span></button>`}).join('')||'<p class="minor">Không tìm thấy mục phù hợp.</p>'}
function renderPanel(){if(mode==='reference'){renderReference();refreshLivePreview();return}const g=getGroup();if(!g){refreshLivePreview();$('panel').innerHTML='<div class="empty"><h2>Chưa có mục thu phí</h2><p>Hãy thêm mục mới hoặc đổi bộ lọc.</p></div>';return}const issues=groupIssues(g);$('panel').innerHTML=`<div class="panel-heading"><div><h2>${esc(g.name)}</h2><p class="subtext">${esc(g.id)} · File: ${esc(projectFile(g))} · ${g.gates.length} điểm thu phí</p></div><span class="badge ${issues.length?'warn':'ok'}">${issues.length?'Có '+issues.length+' nội dung cần rà soát':'Đủ trường Waze'}</span></div>${g.note?`<p class="note">${esc(g.note)}</p>`:''}<div class="detail-tabs" role="tablist"><button data-sub="prices" class="${sub==='prices'?'active':''}" role="tab" aria-selected="${sub==='prices'}">Giá phí</button><button data-sub="gates" class="${sub==='gates'?'active':''}" role="tab" aria-selected="${sub==='gates'}">Điểm thu phí & WME</button><button data-sub="json" class="${sub==='json'?'active':''}" role="tab" aria-selected="${sub==='json'}">JSON & Kiểm tra</button></div><div id="detail"></div>`;if(sub==='prices')renderPrices(g);else if(sub==='gates')renderGates(g);else renderJSON(g);refreshLivePreview()}
const pencilIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12Z"></path></svg>';
const trashIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v7m4-7v7"></path></svg>';
const saveIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"></path><path d="M7 3v6h10V3M7 21v-8h10v8"></path></svg>';
function gateActions(index,name){
 const edit=esc('Sửa '+name),remove=esc('Xóa '+name);
 return `<span class="gate-actions">
  <button class="btn light icon-btn" data-edit="${index}" aria-label="${edit}" title="${edit}">${pencilIcon}</button>
  <button class="btn danger icon-btn" data-remove-gate="${index}" aria-label="${remove}" title="${remove}">${trashIcon}</button>
 </span>`;
}
function removePoint(index,fromDialog=false){
 const group=getGroup(),gate=group?.gates[index];
 if(!gate||!confirm('Xóa điểm '+gate.name+' và các ô giá liên quan?'))return;
 gateTsvDrafts.delete(gateTsvKey(group,gate));
 deleteGate(group,index);
 if(fromDialog)$('dialog').close();
 changed();
 render();
}
function renderPrices(g){if(g.rule==='pay_per_section'){$('detail').innerHTML=`<div class="row-actions"><button class="btn outline" data-action="add-gate">+ Thêm trạm</button><span class="minor">Giá lượt xe loại 1, nhập số tiền VND.</span></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Trạm thu phí</th><th>Giá lượt (₫)</th><th>Thông tin WME</th><th></th></tr></thead><tbody>${g.gates.map((p,i)=>`<tr><td>${esc(p.name)}<small>${esc(p.id)}</small></td><td><input class="numeric" aria-label="Giá ${esc(p.name)}" data-station-price="${i}" type="number" min="0" step="1" value="${numText(p.price)}" placeholder="—"></td><td><span class="badge ${gateIssues(p,g.rule).length?'warn':'ok'}">${gateIssues(p,g.rule).length?'Cần rà soát':'Đủ'}</span></td><td>${gateActions(i,p.name)}</td></tr>`).join('')}</tbody></table></div>`;return}const cumulative=g.fareMode==='cumulative';
 const overrides=fareOverrides(g.gates,g.fareOverrides);
 const opts=g.gates.map((p,i)=>`<option value="${i}">${esc(p.name)}</option>`).join('');
 $('detail').innerHTML=`
  <p class="info">${cumulative
   ?'Nhập giá tích lũy từ điểm đầu tuyến vào cột đầu tiên. Các ô khác tự tính bằng chênh lệch giá giữa hai điểm.'
   :'Hàng là trạm đến, cột là trạm đi. Ô trống là chưa có giá. Đơn vị VND, xe loại 1.'}</p>
  ${cumulative&&overrides.size?`<p class="minor">${overrides.size} ô giữ giá đã có. Các ô này có dấu *.</p>`:''}
  <div class="controls">
   <div class="grow"><label for="from">Trạm vào</label><select id="from">${opts}</select></div>
   <div class="grow"><label for="to">Trạm ra</label><select id="to">${opts}</select></div>
   <button class="btn light" id="swap">Đổi chiều</button>
  </div>
  <div class="price-card"><span id="pairLabel">Phí dự kiến</span><strong id="pairValue">—</strong></div>
  <div class="row-actions">
   <label class="checks"><input type="checkbox" id="cumulativePrices" ${cumulative?'checked':''}> Tự tính từ cột đầu tiên</label>
   ${cumulative?'':`<label class="checks"><input type="checkbox" id="symmetric" ${diagSym?'checked':''}> Cập nhật đối xứng hai chiều</label>`}
   <button class="btn outline" data-action="add-gate">+ Thêm điểm</button>
  </div>
  <div class="matrix-wrap">
   <table class="matrix">
    <thead><tr><th>Đến / Đi</th>${g.gates.map((p,i)=>`<th class="${cumulative&&i===0?'cumulative-base':''}" title="${esc(p.id)}">${esc(p.name)}${cumulative&&i===0?'<small>Giá tích lũy</small>':''}</th>`).join('')}</tr></thead>
    <tbody>${g.gates.map((p,i)=>`<tr><th class="row-label" title="${esc(p.id)}">${esc(p.name)}</th>${g.gates.map((q,j)=>{
     if(i===j)return '<td class="diagonal">0</td>';
     const value=g.matrix[i]?.[j];
     const classes=value===null?'blank':'';
     const description=cumulative&&j===0?'Giá tích lũy đến '+p.name:q.name+' đến '+p.name;
     if(cumulative&&j!==0){
      const fixed=overrides.has(i+','+j);
      return `<td class="calculated-fare" ${fixed?'title="Giá đã có được giữ nguyên"':`data-calculated-price="${i},${j}"`}>${value===null?'—':esc(fareNumber.format(value))}${fixed?' *':''}</td>`;
     }
     return `<td class="${cumulative?'cumulative-base':''}"><input aria-label="${esc(description)}" type="number" min="0" step="1" data-matrix="${i},${j}" class="${classes}" placeholder="—" value="${numText(value)}"></td>`;
    }).join('')}</tr>`).join('')}</tbody>
   </table>
  </div>`;
 if(g.gates.length>1)$('to').selectedIndex=1;
 updatePair(g);
}
const fareNumber=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0});

function refreshCalculatedPrices(group){
 group.matrix=cumulativeMatrix(group.matrix,fareOverrides(group.gates,group.fareOverrides));
 for(const cell of $('detail').querySelectorAll('[data-calculated-price]')){
  const [row,col]=cell.dataset.calculatedPrice.split(',').map(Number);
  const value=group.matrix[row][col];
  cell.textContent=value===null?'—':fareNumber.format(value);
 }
}

function changeFareMode(group,enabled){
 if(enabled){
  const next=cumulativeMatrix(group.matrix);
  const changedFares=group.matrix.reduce((sum,row,i)=>sum+row.filter((value,j)=>
   i!==j&&value!==null&&value!==next[i][j]).length,0);
  if(changedFares&&!confirm('Tính từ cột đầu sẽ thay đổi '+changedFares+' ô giá đã nhập. Bật tính tự động?')){
   $('cumulativePrices').checked=false;
   return;
  }
  group.fareMode='cumulative';
  group.matrix=next;
 }else{
  delete group.fareMode;
  delete group.fareOverrides;
 }
 const from=$('from').value,to=$('to').value;
 renderPrices(group);
 $('from').value=from;
 $('to').value=to;
 updatePair(group);
 changed();
}
function updatePair(g){if(!$('from')||!$('to'))return;let a=Number($('from').value),b=Number($('to').value);$('pairLabel').textContent=g.gates[a]&&g.gates[b]?g.gates[a].name+' · '+g.gates[b].name:'Phí dự kiến';$('pairValue').textContent=money(g.matrix[b]?.[a])}
const gateTsvDrafts=new Map();
const gateTsvKey=(group,gate)=>JSON.stringify([group.id,gate.id]);
function renderGates(g){
 $('detail').innerHTML=`
  <p class="info">Dán TSV ngay tại điểm thu phí tương ứng, mỗi đoạn một dòng, rồi bấm Lưu TSV.</p>
  <div class="row-actions">
   <button class="btn primary" data-action="add-gate">+ Thêm điểm thu phí</button>
   <button class="btn light" data-action="group-edit">Sửa tên/mã nhóm</button>
  </div>
  <div class="tbl-wrap">
   <table class="tbl gates-table">
    <thead><tr><th>Điểm thu phí</th><th>Segment</th><th class="gate-status">Trạng thái</th><th>TSV WME</th><th>Thao tác</th></tr></thead>
    <tbody>${g.gates.map((gate,i)=>{
     const issues=gateIssues(gate,g.rule);
     return `<tr>
      <td>${esc(gate.name)}<small>${esc(gate.id)}</small></td>
      <td>${gate.segments.length} đoạn<small>${gate.lon===null?'Chưa có vị trí':esc(gate.lon+', '+gate.lat)}</small></td>
      <td class="gate-status"><span class="badge ${issues.length?'warn':'ok'}">${issues.length?'Cần điền':'Đủ'}</span>
       ${issues.length?`<small>${esc(issues.join(' · '))}</small>`:''}
      </td>
      <td class="gate-tsv">
       <label class="visually-hidden" for="gate-tsv-${i}">TSV của ${esc(gate.name)}</label>
       <div class="gate-tsv-editor">
        <textarea id="gate-tsv-${i}" data-gate-tsv="${i}" rows="2" wrap="off" spellcheck="false"
         autocapitalize="off" placeholder="Dán TSV WME" aria-describedby="gate-tsv-error-${i}">${esc(gateTsvDrafts.get(gateTsvKey(g,gate))||'')}</textarea>
        <button class="btn primary icon-btn save-tsv-btn" data-save-tsv="${i}" aria-label="Lưu TSV của ${esc(gate.name)}" title="Lưu TSV">${saveIcon}</button>
       </div>
       <p id="gate-tsv-error-${i}" class="gate-tsv-error" role="alert" hidden></p>
      </td>
      <td class="gate-tools">${gateActions(i,gate.name)}</td>
     </tr>`;
    }).join('')}</tbody>
   </table>
  </div>`;
}
function renderJSON(group){
 const groups=exportSelection(group,'group');
 const stationFile=stationGroup(group);
 const issues=groups.flatMap(item=>groupIssues(item).map(issue=>stationFile?item.name+': '+issue:issue));
 $('detail').innerHTML=`
  ${stationFile?'<p class="info">Tất cả trạm lẻ · tram-le.json</p>':''}
  ${issues.length?`<div class="note"><b>Chưa sẵn sàng để nhập Waze.</b><ul class="errorlist">${issues.map(issue=>`<li>${esc(issue)}</li>`).join('')}</ul></div>`:
   '<p class="info">Kiểm tra trường cơ bản đã đạt. Hãy thử file trên Waze Toll Tool / Playground trước khi đưa vào dùng.</p>'}
  <div class="row-actions">
   <button class="btn primary" data-action="export">Xuất JSON</button>
   <button class="btn light" data-action="copy-json">Sao chép JSON</button>
  </div>
  <pre class="code">${esc(JSON.stringify(exportWaze(groups),null,2))}</pre>`;
}
function renderReference(){const arr=ref[refKind];const r=arr[referenceId];if(!r){$('panel').innerHTML='<div class="empty"><h2>Không tìm thấy dữ liệu</h2></div>';return}const vehicle=['Xe loại 1'];const tix={L:'Vé lượt'};$('panel').innerHTML=`<div class="panel-heading"><div><h2>${esc(r.n)}</h2><p class="subtext">${esc(r.p||r.v||'')} · Tham chiếu VETC · 01/01/2027</p></div><span class="badge">Chỉ đọc</span></div><p class="info">Đây là dữ liệu nguồn, không ghi đè dự án Waze đang chỉnh.</p><div class="controls"><span class="badge ok">Xe loại 1 · Vé lượt</span><button class="btn outline" id="refDownload">Tải dữ liệu nguồn JSON</button></div>${refKind==='r'?`<div class="matrix-wrap"><table class="matrix"><thead><tr><th>Đến \ Đi</th>${r.s.map(s=>`<th>${esc(s)}</th>`).join('')}</tr></thead><tbody>${r.s.map((s,i)=>`<tr><th class="row-label">${esc(s)}</th>${r.s.map((t,j)=>{let v=i===j?0:r.p[`${Math.min(i,j)}-${Math.max(i,j)}`]?.[refTicket]?.[refVehicle-1];return `<td ${i===j?'class="diagonal"':''}>${esc(refMoney(v))}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>`:`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Biểu giá</th><th>${tix[refTicket]} · ${vehicle[refVehicle-1]}</th></tr></thead><tbody>${r.t.map(([name,t])=>`<tr><td>${esc(name||'Thông thường')}</td><td>${esc(refMoney(t[refTicket]?.[refVehicle-1]))}</td></tr>`).join('')}</tbody></table></div>`}<p class="minor">Nguồn: <a href="https://tracuuphi-vetc.github.io/" target="_blank" rel="noopener">tracuuphi-vetc.github.io</a>. Giá thực tế theo mức niêm yết tại trạm.</p>`}
function refMoney(v){return v===-1?'Không áp dụng':v===-2?'—':v===-3?'Không được đi':v==null?'Chưa cập nhật':money(v)}
function openModal(title,body,foot=''){if($('dialog').open)$('dialog').close();$('dialogBody').innerHTML=`<div class="modal-head"><h2>${esc(title)}</h2><button class="close" data-close aria-label="Đóng">×</button></div><div class="modal-body">${body}</div>${foot?`<div class="modal-foot">${foot}</div>`:''}`;$('dialog').showModal()}
const field=(id,label,val='',type='text',placeholder='')=>`<div class="field"><label for="${id}">${esc(label)}</label><input id="${id}" type="${type}" value="${esc(val??'')}" placeholder="${esc(placeholder)}" ${type==='number'?'step="any"':''}></div>`;
let draftGate,gateIndex;
function editGate(i){
 const group=getGroup();
 gateIndex=i;
 if(i>=0){
  draftGate=structuredClone(group.gates[i]);
 }else{
  let sequence=group.gates.length+1,id;
  do{id=group.id+'_'+String(sequence++).padStart(2,'0')}
  while(group.gates.some(gate=>gate.id===id));
  draftGate=newGate(id,'');
 }
 gateModal();
}
function syncGate(){if(!$('gId'))return;draftGate.id=$('gId').value.trim();draftGate.name=$('gName').value.trim();draftGate.road=$('gRoad').value.trim();draftGate.lon=number($('gLon').value);draftGate.lat=number($('gLat').value);if($('gPrice'))draftGate.price=price($('gPrice').value);draftGate.segments=draftGate.segments.map((s,i)=>{let q=k=>document.querySelector(`[data-seg="${i}:${k}"]`)?.value;let d=q('forwards');return {id:number(q('id')),fromNode:number(q('fromNode')),toNode:number(q('toNode')),forwards:d==='true'?true:d==='false'?false:null,permalink:q('permalink')||''}})}
function gateModal(capture='',link=''){
 const g=getGroup(),s=draftGate;
 openModal(gateIndex<0?'Thêm điểm thu phí':'Điểm thu phí & WME',`
  <div class="field">
   <label for="gCapture">Dán TSV từ WME Toll Info Capture</label>
   <p class="minor" id="captureHelp">Mỗi dòng là một đoạn đường. Các cột cách nhau bằng Tab. Dán toàn bộ rồi bấm Lưu điểm thu phí.</p>
   <textarea id="gCapture" rows="5" wrap="off" spellcheck="false" autocapitalize="off" aria-describedby="captureHelp" placeholder="Name&#9;Lon&#9;Lat&#9;SegmentID&#9;FromNode&#9;ToNode&#9;Forward&#9;Permalink">${esc(capture)}</textarea>
  </div>
  <div class="grid2">
   ${field('gId','SectionID',s.id)}
   ${field('gName','Tên trạm / nút giao',s.name)}
   ${field('gRoad','Tên đường trên Waze',s.road)}
   ${g.rule==='pay_per_section'?field('gPrice','Giá lượt (VND)',s.price,'number'):''}
   ${field('gLon','Kinh độ (lon)',s.lon,'number')}
   ${field('gLat','Vĩ độ (lat)',s.lat,'number')}
  </div>
  ${field('gLink','Dán permalink WME',link,'text','https://www.waze.com/vi/editor?…&segments=…')}
  <button class="btn light" id="parseLink">Populate</button>
  <p class="minor">Node và chiều đi được điền khi đã có dữ liệu về segment. Với đoạn mới, hãy dán TSV từ WME.</p>
  <h3>Đoạn đường</h3>
  ${s.segments.map((x,i)=>`
   <div class="seg">
    <div class="row-actions"><b>Đoạn ${i+1}</b><button class="text-btn" data-remove-seg="${i}">Xóa đoạn</button></div>
    <div class="grid2">
     ${segField(i,'id','SegmentID',x.id)}
     ${segField(i,'fromNode','FromNode',x.fromNode)}
     ${segField(i,'toNode','ToNode',x.toNode)}
     <div class="field">
      <label for="forward-${i}">Chiều (Forward)</label>
      <select id="forward-${i}" data-seg="${i}:forwards">
       <option value="" ${x.forwards==null?'selected':''}>Chưa xác định</option>
       <option value="true" ${x.forwards===true?'selected':''}>Tiến / true</option>
       <option value="false" ${x.forwards===false?'selected':''}>Ngược / false</option>
      </select>
     </div>
    </div>
    ${segField(i,'permalink','Permalink',x.permalink,'text')}
   </div>`).join('')}
  <button class="btn outline" id="addSegment">+ Thêm đoạn</button>
  <div id="gateError" class="minor" role="alert"></div>`,
  `${gateIndex>=0?`<button class="btn danger icon-btn" id="removeGate" aria-label="Xóa điểm" title="Xóa điểm">${trashIcon}</button>`:''}
   <button class="btn light" data-close>Hủy</button>
   <button class="btn primary" id="saveGate">Lưu điểm thu phí</button>`);
}
function segField(i,k,label,value,type='number'){return `<div class="field"><label>${label}</label><input type="${type}" data-seg="${i}:${k}" value="${esc(value??'')}"></div>`}
function addSegs(gate,segments){
 for(const segment of segments){
  const matching=gate.segments.filter(current=>current.id===segment.id);
  if(segment.fromNode===null&&matching.length){
   for(const current of matching)current.permalink||=segment.permalink;
   continue;
  }
  const sameDirection=matching.find(current=>current.fromNode===segment.fromNode&&
   current.toNode===segment.toNode&&(current.forwards===segment.forwards||current.forwards===null));
  const existing=sameDirection||matching.find(current=>current.fromNode===null&&current.toNode===null);
  if(existing){
   Object.assign(existing,{...segment,permalink:segment.permalink||existing.permalink});
  }else{
   gate.segments.push(segment);
  }
 }
}
function applyGateCapture(gate,capture){
 const rows=parseCapture(capture);
 const first=rows[0];
 gate.name||=first.name;
 gate.lon=first.lon;
 gate.lat=first.lat;
 addSegs(gate,rows.map(row=>row.segment));
}
function validateGateSegments(gate){
 if(gate.segments.length>300)throw Error('Mỗi điểm thu phí lưu được tối đa 300 đoạn đường.');
}
function saveInlineTsv(group,index){
 const current=group.gates[index],gate=structuredClone(current);
 const field=$('gate-tsv-'+index),error=$('gate-tsv-error-'+index);
 try{
  applyGateCapture(gate,field.value);
  validateGateSegments(gate);
 }catch(err){
  error.textContent=err.message;
  error.hidden=false;
  field.focus();
  return;
 }
 const table=$('detail').querySelector('.tbl-wrap');
 const top=table.scrollTop,left=table.scrollLeft;
 gateTsvDrafts.delete(gateTsvKey(group,current));
 group.gates[index]=gate;
 changed();
 render();
 const updatedTable=$('detail')?.querySelector('.tbl-wrap');
 if(updatedTable){
  updatedTable.scrollTop=top;
  updatedTable.scrollLeft=left;
 }
 toast('Đã cập nhật TSV cho '+gate.name);
}
function saveGateDraft(){
 syncGate();
 const group=getGroup(),gate=structuredClone(draftGate);
 const capture=$('gCapture').value;
 if(capture.trim())applyGateCapture(gate,capture);
 if(!gate.name||!gate.id)throw Error('Cần tên và mã SectionID.');
 if(group.gates.some((item,i)=>i!==gateIndex&&item.id===gate.id))throw Error('SectionID bị trùng.');
 validateGateSegments(gate);
 if(gateIndex<0)appendGate(group,gate);
 else{
  const previousId=group.gates[gateIndex].id;
  if(group.fareOverrides&&previousId!==gate.id){
   group.fareOverrides=group.fareOverrides.map(([from,to,amount])=>
    [from===previousId?gate.id:from,to===previousId?gate.id:to,amount]);
  }
  group.gates[gateIndex]=gate;
 }
 $('dialog').close();
 changed();
 render();
 toast('Đã lưu điểm thu phí');
}
function newGroup(edit=false){const g=edit?getGroup():{id:'',name:'',file:'',region:'',rule:mode==='station'?'pay_per_section':'entry_exit_price',polyline:''};openModal(edit?'Sửa thông tin nhóm':'Thêm nhóm thu phí',`<div class="grid2">${field('ngName','Tên tuyến / trạm',g.name,'text','Ví dụ: Cao tốc Hà Nội - Hải Phòng')}${field('ngId','TollID',g.id,'text','CT_HN_HP')}${edit&&stationGroup(g)?'':field('ngFile','Tên file Waze',g.file,'text','Mặc định bằng TollID')}${field('ngRegion','Khu vực',g.region)}</div><div class="field"><label for="ngRule">Kiểu tính phí</label><select id="ngRule" ${edit?'disabled':''}><option value="entry_exit_price" ${g.rule==='entry_exit_price'?'selected':''}>Ma trận vào / ra</option><option value="pay_per_section" ${g.rule==='pay_per_section'?'selected':''}>Trạm lẻ / phí cố định</option></select></div><div class="field"><label for="ngPoly">Polyline (không bắt buộc)</label><textarea id="ngPoly">${esc(g.polyline)}</textarea></div><div id="groupError" role="alert" class="minor"></div>`, `<button class="btn light" data-close>Hủy</button><button class="btn primary" id="saveGroup" data-is-edit="${edit}">${edit?'Lưu':'Tạo nhóm'}</button>`)}
function download(data,name){const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
let exportGroups=[],exportName='';function exportModal(scope='group'){const current=getGroup();if(!current){toast('Chọn nhóm thu phí trước.');return}const stations=stationGroup(current);if(stations)scope='file';exportGroups=exportSelection(current,scope);exportName=scope==='file'?projectFile(current):current.id;const problems=exportGroups.flatMap(g=>groupIssues(g).map(x=>g.name+': '+x));openModal('Xuất JSON Waze',`${stations?'<p class="info">Tất cả trạm lẻ · tram-le.json</p>':`<div class="field"><label for="exportScope">Phạm vi xuất</label><select id="exportScope"><option value="group" ${scope==='group'?'selected':''}>Nhóm đang chọn: ${esc(current.name)}</option><option value="file" ${scope==='file'?'selected':''}>Tất cả nhóm trong file: ${esc(projectFile(current))}</option></select></div>`}${problems.length?`<p class="note">Còn ${problems.length} nội dung thiếu. Bạn có thể tải JSON nháp nhưng không nên đưa lên Waze khi chưa hoàn tất.</p><ul class="errorlist">${problems.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>`:'<p class="info">Đủ trường cơ bản; hãy nhập trên Waze Tool để kiểm thử. Web không tự gửi hoặc phát hành giá.</p>'}<pre class="code">${esc(JSON.stringify(exportWaze(exportGroups),null,2).slice(0,15000))}</pre>`,`<button class="btn light" data-close>Đóng</button><button class="btn ${problems.length?'outline':'primary'}" id="downloadWaze" data-draft="${problems.length>0}">${problems.length?'Tải JSON nháp':'Tải JSON Waze'}</button>`)}
$('items').addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.refKind){refKind=b.dataset.refKind;referenceId=0;render();return}if(b.dataset.ref!==undefined){referenceId=Number(b.dataset.ref);renderList();renderReference();return}if(b.dataset.id){selected=b.dataset.id;sub='prices';renderList();renderPanel()}});document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;query='';$('search').value='';onlyMissing=false;selected='';sub='prices';render()});$('search').oninput=e=>{query=e.target.value;renderList();renderPanel()};$('filterBtn').onclick=()=>{onlyMissing=!onlyMissing;render()};$('newBtn').onclick=()=>newGroup();$('backupBtn').onclick=()=>{download(project,'waze-toll-vn-project.json');toast('Đã tải bản sao dự án')};$('importBtn').onclick=()=>$('importFile').click();$('importFile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;let imported=normalizeProject(JSON.parse(await file.text()));if(!confirm(`Nạp ${imported.groups.length} nhóm và thay dữ liệu đang mở? Hãy sao lưu trước nếu cần.`))return;if(!admin)throw Error('Chỉ quản trị viên được nhập toàn bộ dự án.');project=imported;mode='route';selected='';sub='prices';changed();render();toast('Đã nhập dự án')}catch(err){toast(err.message)}finally{e.target.value=''}};$('exportBtn').onclick=()=>exportModal();$('resetBtn').onclick=()=>{if(!admin)return;if(!confirm('Khôi phục dữ liệu mẫu? Khi lưu chung sẽ thay thế dữ liệu của nhóm.'))return;project=structuredClone(seed);selected='';mode='route';sub='prices';changed();render();toast('Đã khôi phục mẫu')};
$('panel').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const g=getGroup();if(b.dataset.saveTsv!==undefined){saveInlineTsv(g,Number(b.dataset.saveTsv));return}if(b.dataset.sub){sub=b.dataset.sub;renderPanel();return}if(b.dataset.edit!==undefined){editGate(Number(b.dataset.edit));return}if(b.dataset.removeGate!==undefined){removePoint(Number(b.dataset.removeGate));return}if(b.id==='swap'){const a=$('from').value;$('from').value=$('to').value;$('to').value=a;updatePair(g);return}if(b.id==='refDownload'){download(ref,'vetc-reference-2027.json');return}switch(b.dataset.action){case 'add-gate':editGate(-1);break;case 'group-edit':newGroup(true);break;case 'export':exportModal();break;case 'copy-json':try{await navigator.clipboard.writeText(JSON.stringify(exportWaze(exportSelection(g,'group')),null,2));toast('Đã sao chép JSON nháp')}catch{toast('Không sao chép được; hãy tải JSON.')}break}});
$('panel').addEventListener('input',e=>{const t=e.target,g=getGroup();if(!g)return;
 if(t.dataset.gateTsv!==undefined){
  const key=gateTsvKey(g,g.gates[Number(t.dataset.gateTsv)]);
  if(t.value)gateTsvDrafts.set(key,t.value);
  else gateTsvDrafts.delete(key);
  $('gate-tsv-error-'+t.dataset.gateTsv).hidden=true;
  return;
 }
 if(t.dataset.matrix!==undefined){const [i,j]=t.dataset.matrix.split(',').map(Number);const n=price(t.value);if(t.validity.badInput||(t.value!==''&&n===null))return;
 g.matrix[i][j]=n;t.classList.toggle('blank',n===null);if(g.fareMode==='cumulative'){refreshCalculatedPrices(g)}else if(diagSym){g.matrix[j][i]=n;const other=$('detail').querySelector(`[data-matrix="${j},${i}"]`);if(other&&other!==t){other.value=numText(n);other.classList.toggle('blank',n===null)}}changed();updatePair(g);
 }else if(t.dataset.stationPrice!==undefined){const n=price(t.value);if(t.validity.badInput||(t.value!==''&&n===null))return;g.gates[Number(t.dataset.stationPrice)].price=n;changed()}
});
$('panel').addEventListener('change',e=>{
 const t=e.target,g=getGroup();
 if(!g)return;
 if(t.id==='from'||t.id==='to'){updatePair(g);return}
 if(t.id==='symmetric'){diagSym=t.checked;return}
 if(t.id==='cumulativePrices'){changeFareMode(g,t.checked);return}
 if(!t.validity?.badInput&&(t.value===''||price(t.value)!==null))return;
 if(t.dataset.matrix!==undefined){
  const [row,col]=t.dataset.matrix.split(',').map(Number);
  t.value=numText(g.matrix[row][col]);
 }else if(t.dataset.stationPrice!==undefined){
  t.value=numText(g.gates[Number(t.dataset.stationPrice)].price);
 }else return;
 toast('Giá phải là số nguyên không âm.');
});
$('dialog').addEventListener('change',e=>{if(e.target.id==='exportScope')exportModal(e.target.value)});$('dialog').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-close')){$('dialog').close();return}try{if(b.id==='saveGroup'){let editing=b.dataset.isEdit==='true';let name=$('ngName').value.trim(),id=$('ngId').value.trim()||code(name),rule=$('ngRule').value;let file=projectFile({rule,file:$('ngFile')?.value.trim(),id});if(rule==='entry_exit_price'&&file===STATION_FILE)throw Error('Tên file tram-le dành cho trạm lẻ.');if(!name||!id)throw Error('Vui lòng điền tên và mã TollID.');if(project.groups.some(g=>g.id===id&&(!editing||g!==getGroup())))throw Error('Mã TollID đã tồn tại.');let g=editing?getGroup():{gates:[],matrix:[],note:''};Object.assign(g,{name,id,file,rule,region:$('ngRegion').value.trim(),polyline:$('ngPoly').value});if(!editing)project.groups.push(g);selected=id;mode=rule==='entry_exit_price'?'route':'station';sub='gates';query='';$('search').value='';$('dialog').close();changed();render();return}if(b.id==='addSegment'){syncGate();draftGate.segments.push({id:null,fromNode:null,toNode:null,forwards:null,permalink:''});gateModal($('gCapture').value,$('gLink').value);return}if(b.dataset.removeSeg!==undefined){syncGate();draftGate.segments.splice(Number(b.dataset.removeSeg),1);gateModal($('gCapture').value,$('gLink').value);return}if(b.id==='parseLink'){const x=parsePermalink($('gLink').value);syncGate();if(x.lon!==null&&x.lat!==null){draftGate.lon=x.lon;draftGate.lat=x.lat}const segments=populateWmeSegments(project.groups,x.segments);addSegs(draftGate,segments);gateModal($('gCapture').value);toast(segments.some(s=>s.fromNode!==null)?'Đã điền node và chiều đi từ dữ liệu chung.':'Đã lấy mã đoạn từ link. Dán TSV để bổ sung node và chiều đi.');return}if(b.id==='saveGate'){saveGateDraft();return}if(b.id==='removeGate'){removePoint(gateIndex,true);return}if(b.id==='downloadWaze'){const draft=b.dataset.draft==='true';download(exportWaze(exportGroups),jsonFilename(exportName,draft));toast(draft?'Đã tải JSON nháp':'Đã tải JSON để kiểm thử');return}}catch(err){const errEl=$('gateError')||$('groupError');if(errEl){errEl.textContent=err.message;errEl.style.color='#a52f2f'}else toast(err.message)}});
try{const [s,r,p]=await Promise.all([fetch('/seed.json'),fetch('/vetc.json'),fetch('/api/project')]);if(!s.ok||!r.ok||!p.ok)throw Error('Không tải được dữ liệu; hãy kiểm tra quyền truy cập.');seed=normalizeProject(await s.json());ref=await r.json();const data=await p.json();project=normalizeProject(data.project);baseProject=structuredClone(project);revision=data.revision;admin=data.role==='admin';$('membersLink').hidden=!admin;$('importBtn').hidden=!admin;$('resetBtn').hidden=!admin;$('saveStatus').textContent='Đã đồng bộ · bản '+revision+' · '+(admin?'Quản trị viên':'Biên tập viên');render()}catch(e){$('saveStatus').textContent='Không tải được';$('panel').innerHTML=`<div class="empty"><h2>Không mở được dữ liệu</h2><p>${esc(e.message)}</p></div>`}
