/* Assets and schema normalization appended at build time. */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Cross-Origin-Opener-Policy':'same-origin-allow-popups','Content-Security-Policy':"default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: https://*.googleusercontent.com; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"};
function response(body,status=200,contentType='text/html;charset=UTF-8'){return new Response(body,{status,headers:{...headers,'Content-Type':contentType}})}
const json=(obj,status=200)=>response(JSON.stringify(obj),status,'application/json;charset=UTF-8');
function page(title,body){return response('<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | Waze Toll Việt Nam</title><link rel="stylesheet" href="/style.css"></head><body><main class="wrap" style="max-width:900px;margin:60px auto;padding:20px"><p class="eyebrow">WAZE TOLL VIỆT NAM · CỘNG ĐỒNG</p><section class="panel" style="padding:32px">'+body+'</section><p class="minor">Công cụ cộng đồng độc lập, không phải sản phẩm chính thức của Waze hoặc VETC. <a href="/privacy">Quyền riêng tư</a></p></main></body></html>')}
const signout='<button class="btn light" data-logout>Đăng xuất</button><script src="/logout.js" defer></script>';
async function identity(req,env){
 const user=await getGoogleIdentity(req,env);
 if(!user)return {role:'guest'};
 const {id,email}=user;
 const adminSubject=env.ADMIN_GOOGLE_SUB?.trim();
 if(adminSubject ? id==='google:'+adminSubject : email.endsWith('@gmail.com')&&email===env.ADMIN_EMAIL?.trim().toLowerCase())return {...user,role:'admin'};
 const member=await env.DB.prepare('SELECT status FROM member WHERE id=?').bind(id).first();
 return {...user,role:member?.status||'unregistered'};
}
const allowed=u=>u.role==='admin'||u.role==='editor';
class RequestError extends Error {
 constructor(message,status=400){super(message);this.status=status}
}
async function body(req,limit=900000){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json')throw new RequestError('Yêu cầu JSON.');
 const tooLarge=()=>new RequestError('Dữ liệu vượt giới hạn dung lượng.',413);
 if(Number(req.headers.get('content-length'))>limit)throw tooLarge();
 const reader=req.body?.getReader();
 if(!reader)throw new RequestError('Yêu cầu thiếu nội dung.');
 const decoder=new TextDecoder();
 let length=0,text='';
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  length+=value.byteLength;
  if(length>limit){await reader.cancel();throw tooLarge()}
  text+=decoder.decode(value,{stream:true});
 }
 try{
  const value=JSON.parse(text+decoder.decode());
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();
  return value;
 }catch{throw new RequestError('Nội dung JSON không hợp lệ.')}
}
function sameOrigin(req){return req.headers.get('origin')===new URL(req.url).origin;}
const denied=()=>json({error:'Bạn không có quyền thực hiện thao tác này.'},403);
function checkProject(p){
 const n=normalizeProject(p);
 for(const g of n.groups){
  if(g.rule==='entry_exit_price'&&g.file===STATION_FILE)throw Error('Tên file tram-le dành cho trạm lẻ.');
  if(g.gates.some(s=>!s.id||!s.name))throw Error('Thiếu mã hoặc tên trạm');
  if(new Set(g.gates.map(s=>s.id)).size!==g.gates.length)throw Error('Mã trạm bị trùng');
  for(const s of g.gates)for(const seg of s.segments)if(seg.permalink)wmeUrl(seg.permalink);
 }
 return n;
}
async function handle(req,env){
 const path=new URL(req.url).pathname,method=req.method;
 if(method==='GET'&&['/style.css','/app.js','/core.js','/members.js','/register.js','/google-login.js','/logout.js'].includes(path)){
  const type=path.endsWith('.css')?'text/css':'text/javascript';
  return response(ASSETS[path],200,type+';charset=UTF-8');
 }
 if(path==='/api/google-login'&&method==='POST')return googleLogin(req,env);
 if(path==='/api/logout'&&method==='POST')return googleLogout(req,env);
 if(path==='/privacy'&&method==='GET'){
  return page('Quyền riêng tư','<h1>Quyền riêng tư</h1><p>Waze Toll Việt Nam dùng tên, địa chỉ email đã xác minh và mã tài khoản Google để đăng nhập, xử lý yêu cầu tham gia và quản lý quyền chỉnh sửa.</p><p>Phiên đăng nhập sử dụng cookie có thời hạn 7 ngày. Cloudflare D1 lưu thông tin thành viên, dữ liệu dự án và lịch sử lưu. Quản trị viên xem được danh sách thành viên và lịch sử. Chỉ quản trị viên và thành viên được duyệt xem được dữ liệu chỉnh sửa và liên kết WME.</p><p>Ứng dụng chỉ yêu cầu thông tin hồ sơ đăng nhập Google. Bạn có thể đăng xuất trên trang chính hoặc liên hệ quản trị viên đã gửi link tham gia để yêu cầu xử lý thông tin tài khoản.</p><a href="/register">Đăng ký thành viên</a>');
 }
 const u=await identity(req,env);
 if(path==='/api/register'&&method==='POST'){
  if(!sameOrigin(req)||u.role==='guest')return denied();await body(req);
  if(u.role==='unregistered')await env.DB.prepare("INSERT OR IGNORE INTO member(id,email,name,status) VALUES(?,?,?,'pending')").bind(u.id,u.email,u.name).run();
  return json({ok:true});
 }
 if(path==='/api/members'&&method==='GET'){
  if(u.role!=='admin')return denied();
  const {results}=await env.DB.prepare('SELECT id,email,name,status,joined_at FROM member ORDER BY joined_at DESC LIMIT 500').all();
  return json({members:results});
 }
 if(path==='/api/members'&&method==='POST'){
  if(u.role!=='admin'||!sameOrigin(req))return denied();
  const {id,status}=await body(req,2048);
  if(typeof id!=='string'||!['editor','revoked','pending'].includes(status))return json({error:'Thông tin quyền không hợp lệ'},400);
  const update=await env.DB.prepare('UPDATE member SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(status,id).run();
  if(!update.meta.changes)return json({error:'Không tìm thấy thành viên.'},404);
  return json({ok:true});
 }
 if(path==='/api/revision'&&method==='GET'){if(!allowed(u))return denied();const row=await env.DB.prepare('SELECT revision FROM project WHERE id=1').first();return json({revision:row?.revision??0});}
 if(path==='/api/project'&&method==='GET'){
  if(!allowed(u))return denied();
  const row=await env.DB.prepare('SELECT data,revision,updated_at FROM project WHERE id=1').first();
  return json({project:row?JSON.parse(row.data):JSON.parse(ASSETS['/seed.json']),revision:row?.revision??0,role:u.role,updated_at:row?.updated_at??null});
 }
 if(method==='GET'&&path.startsWith('/live/')&&path.endsWith('.json')){
  if(!allowed(u))return denied();
  const row=await env.DB.prepare('SELECT data,revision FROM project WHERE id=1').first();
  const project=row?JSON.parse(row.data):JSON.parse(ASSETS['/seed.json']);const key=decodeURIComponent(path.slice(6,-5));
  const groups=key==='all'?project.groups:groupsForFile(project.groups,key);
  if(!groups.length)return json({error:'Không tìm thấy file JSON'},404);
  const data=JSON.stringify(exportWaze(groups));const draft=groups.some(g=>groupIssues(g).length);
  const h=new Headers(headers);h.set('Content-Type','application/json;charset=UTF-8');h.set('X-Waze-Draft',String(draft));h.set('ETag','"rev-'+(row?.revision??0)+'"');h.set('Cache-Control','private, no-cache');
  if(req.headers.get('if-none-match')===h.get('ETag'))return new Response(null,{status:304,headers:h});
  return new Response(data,{headers:h});
 }
 if(path==='/api/project'&&method==='PUT'){
  if(!allowed(u)||!sameOrigin(req))return denied();
  const input=await body(req);
  if(!Number.isSafeInteger(input.revision)||input.revision<0)return json({error:'Phiên bản không hợp lệ'},400);
  let next;
  try{next=checkProject(input.project)}catch(e){return json({error:e.message},400)}
  const data=JSON.stringify(next);
  if(new TextEncoder().encode(data).length>900000)return json({error:'Dữ liệu vượt 900 KB'},413);
  const admin=u.role==='admin'?1:0;
  let current=await env.DB.prepare('SELECT data,revision FROM project WHERE id=1').first();
  if((current?.revision??0)!==input.revision)return json({error:'Bản chung đã thay đổi.'},409);
  if(!current){
   await env.DB.prepare("INSERT OR IGNORE INTO project(id,data,revision) SELECT 1,?,0 WHERE ?=1 OR EXISTS(SELECT 1 FROM member WHERE id=? AND status='editor')").bind(ASSETS['/seed.json'],admin,u.id).run();
   current={data:ASSETS['/seed.json'],revision:0};
  }
  const previous=normalizeProject(JSON.parse(current.data));
  const canSave="id=1 AND revision=? AND (?=1 OR EXISTS(SELECT 1 FROM member WHERE id=? AND status='editor'))";
  const saveArgs=[input.revision,admin,u.id];
  const append=env.DB.prepare("INSERT INTO price_history(revision,part,details) SELECT revision+1,?,? FROM project WHERE "+canSave);
  const statements=priceHistoryParts(previous,next).map((details,part)=>append.bind(part,details,...saveArgs));
  statements.push(env.DB.prepare("UPDATE project SET data=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE "+canSave).bind(data,u.email,...saveArgs));
  const change=(await env.DB.batch(statements)).at(-1);
  if(!change.meta.changes){
   if(!allowed(await identity(req,env)))return denied();
   return json({error:'Bản chung đã thay đổi.'},409);
  }
  return json({revision:input.revision+1});
 }
 if(path==='/api/history'&&method==='GET'){
  if(u.role!=='admin')return denied();
  return json((await env.DB.prepare('SELECT revision,actor,changed_at,EXISTS(SELECT 1 FROM price_history WHERE revision=change_log.revision) AS has_price_history FROM change_log ORDER BY revision DESC LIMIT 50').all()).results);
 }
 const historyMatch=method==='GET'&&/^\/api\/history\/(\d+)$/.exec(path);
 if(historyMatch){
  if(u.role!=='admin')return denied();
  const revision=Number(historyMatch[1]);
  if(!Number.isSafeInteger(revision)||revision<1)return json({error:'Phiên bản không hợp lệ'},400);
  const {results}=await env.DB.prepare('SELECT details FROM price_history WHERE revision=? ORDER BY part').bind(revision).all();
  if(!results.length)return json({error:'Phiên bản này chưa có chi tiết ô giá.'},404);
  return response(results.map(part=>part.details).join(''),200,'application/json;charset=UTF-8');
 }
 if(path==='/members'&&method==='GET'){
  if(u.role!=='admin')return page('Không có quyền','<h1>Không có quyền quản trị</h1><a href="/">Về trang chủ</a>');
  return page('Quản lý thành viên','<h1>Quản lý thành viên</h1><p>Duyệt người xin quyền sửa hoặc thu hồi quyền bất cứ lúc nào.</p><p class="row-actions"><a class="btn light" href="/">Về dữ liệu chung</a> <a class="btn outline" href="/register">Link đăng ký</a> '+signout+'</p><div id="members" aria-live="polite">Đang tải…</div><h2>Lịch sử lưu chung</h2><div id="history">Đang tải…</div><script src="/members.js" defer></script>');
 }
 if(method==='GET'&&(path==='/seed.json'||path==='/vetc.json')){
  if(!allowed(u))return denied();return response(ASSETS[path],200,'application/json');
 }
 if(method==='GET'&&(path==='/'||path==='/register'||path==='/index.html')){
  if(allowed(u)&&path!=='/register')return response(ASSETS['/index.html']);
  if(allowed(u))return page('Đã được duyệt','<h1>Bạn đã có quyền sửa</h1><p><a class="btn primary" href="/">Mở dữ liệu chung</a> '+signout+'</p>');
  if(u.role==='guest')return signinScreen(env);
  if(u.role==='unregistered')return page('Xin quyền chỉnh sửa','<h1>Gửi yêu cầu tham gia</h1><p>Tài khoản: <b>'+esc(u.email)+'</b></p><p>Quản trị viên sẽ xem yêu cầu và cấp quyền chỉnh sửa.</p><button class="btn primary" id="register">Gửi yêu cầu</button> '+signout+'<p id="status" role="status"></p><script src="/register.js" defer></script>');
  return page('Trạng thái đăng ký','<h1>'+(u.role==='pending'?'Đang chờ duyệt':'Quyền truy cập đã bị thu hồi')+'</h1><p>'+esc(u.email)+'</p><p>Chỉ quản trị viên có thể cấp lại quyền. Tải lại trang sau khi được duyệt.</p><a class="btn light" href="/">Kiểm tra lại</a> '+signout);
 }
 return json({error:'Không tìm thấy'},404);
}
export default {async fetch(req,env){
 try{return await handle(req,env)}
 catch(e){
  if(e instanceof RequestError)return json({error:e.message},e.status);
  console.error('Worker request failed',e.name);
  return json({error:'Hệ thống tạm thời không xử lý được yêu cầu.'},500);
 }
}};
