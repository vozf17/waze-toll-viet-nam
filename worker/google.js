const SESSION='__Host-waze_session', NONCE='__Host-waze_nonce';
function readCookie(req,key){return (req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(key+'='))?.slice(key.length+1)||''}
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async(s)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const cookie=(name,value,age)=>name+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';
const b64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
class GoogleLoginError extends Error {
 constructor(code){super(code);this.code=code}
}
let keyCache=null,keyExpires=0;
async function googleKeys(refresh=false){
 if(!refresh&&keyCache&&Date.now()<keyExpires)return keyCache;
 let res;
 try{
  res=await fetch('https://www.googleapis.com/oauth2/v3/certs',{headers:{Accept:'application/json'},redirect:'manual'});
 }catch{throw new GoogleLoginError('google-keys-connection')}
 if(!res.ok)throw new GoogleLoginError('google-keys-http-'+res.status);
 const data=await res.json().catch(()=>null);
 if(!Array.isArray(data?.keys)||!data.keys.length)throw new GoogleLoginError('google-keys-response');
 const maxAge=Number(/\bmax-age=(\d+)/i.exec(res.headers.get('cache-control')||'')?.[1]??300);
 keyCache=data.keys;
 keyExpires=Date.now()+Math.min(maxAge,300)*1000;
 return keyCache;
}
async function verifyGoogle(token,clientId,nonce){
 if(!/^[0-9a-f]{64}$/.test(nonce))throw new GoogleLoginError('missing-login-cookie');
 if(typeof token!=='string'||token.length>16000||!clientId)throw new GoogleLoginError('missing-credential');
 const parts=token.split('.');if(parts.length!==3)throw new GoogleLoginError('malformed-credential');
 let h,p;
 try{
  h=JSON.parse(new TextDecoder().decode(b64(parts[0])));
  p=JSON.parse(new TextDecoder().decode(b64(parts[1])));
  if(!h||!p||typeof h!=='object'||typeof p!=='object')throw new Error();
 }catch{throw new GoogleLoginError('malformed-credential')}
 const now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||typeof h.kid!=='string'||!['accounts.google.com','https://accounts.google.com'].includes(p.iss))throw new GoogleLoginError('unexpected-issuer');
 if(p.aud!==clientId||p.azp&&p.azp!==clientId)throw new GoogleLoginError('unexpected-audience');
 if(!Number.isFinite(p.exp)||p.exp<=now||!Number.isFinite(p.iat)||p.iat>now+60||p.iat<now-3600)throw new GoogleLoginError('credential-time');
 if(p.nonce!==nonce)throw new GoogleLoginError(p.nonce?'nonce-mismatch':'credential-without-nonce');
 if(![true,'true'].includes(p.email_verified)||typeof p.sub!=='string'||!p.sub||typeof p.email!=='string'||!p.email)throw new GoogleLoginError('unverified-account');
 const matches=k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig');
 const cached=keyCache&&Date.now()<keyExpires;
 let jwk=(await googleKeys()).find(matches);
 if(!jwk&&cached&&keyExpires-Date.now()<270000)jwk=(await googleKeys(true)).find(matches);
 if(!jwk)throw new GoogleLoginError('google-key-unavailable');
 const publicKey={kty:'RSA',alg:'RS256',n:jwk.n,e:jwk.e};
 let key;
 try{
  key=await crypto.subtle.importKey('jwk',publicKey,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 }catch{throw new GoogleLoginError('google-key-import')}
 let valid;
 try{
  valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
 }catch{throw new GoogleLoginError('signature-format')}
 if(!valid)throw new GoogleLoginError('invalid-signature');
 return {id:'google:'+p.sub,email:p.email.toLowerCase(),name:typeof p.name==='string'?p.name.slice(0,200):p.email,expires:p.exp};
}
async function googleLogin(req,env){
 if(!sameOrigin(req)||!env.GOOGLE_CLIENT_ID)return denied();const {credential}=await body(req,18000);
 const nonce=readCookie(req,NONCE);
 let u;
 try{u=await verifyGoogle(credential,env.GOOGLE_CLIENT_ID,nonce)}
 catch(e){
  const code=e instanceof GoogleLoginError?e.code:'verification-unavailable';
  const expired=['missing-login-cookie','nonce-mismatch','credential-time'].includes(code);
  console.warn('Google Sign-In rejected',code);
  return json({error:expired?'Phiên đăng nhập đã hết hạn. Hãy tải lại trang và đăng nhập lại.':'Không xác minh được tài khoản Google. Hãy thử lại.',code},400);
 }
 const token=random(),now=Math.floor(Date.now()/1000),expires=now+7*86400;
 const consumed=await env.DB.prepare('INSERT OR IGNORE INTO google_nonce(nonce_hash,expires) VALUES(?,?)').bind(await hash(nonce),u.expires).run();
 if(!consumed.meta.changes)return json({error:'Phiên đăng nhập đã được sử dụng. Tải lại trang và thử lại.'},400);
 const previous=readCookie(req,SESSION);
 if(previous)await env.DB.prepare('DELETE FROM google_session WHERE token_hash=?').bind(await hash(previous)).run();
 await env.DB.prepare('DELETE FROM google_session WHERE expires<=?').bind(now).run();
 await env.DB.prepare('DELETE FROM google_nonce WHERE expires<=?').bind(now).run();
 await env.DB.prepare('INSERT INTO google_session(token_hash,user_id,email,name,expires) VALUES(?,?,?,?,?)').bind(await hash(token),u.id,u.email,u.name,expires).run();
 const headers2=new Headers(headers);headers2.set('Content-Type','application/json');headers2.append('Set-Cookie',cookie(SESSION,token,7*86400));headers2.append('Set-Cookie',cookie(NONCE,'',0));
 return new Response(JSON.stringify({ok:true}),{headers:headers2});
}
async function googleLogout(req,env){
 if(!sameOrigin(req))return denied();const token=readCookie(req,SESSION);
 if(token)await env.DB.prepare('DELETE FROM google_session WHERE token_hash=?').bind(await hash(token)).run();
 const h=new Headers(headers);h.set('Content-Type','application/json');h.append('Set-Cookie',cookie(SESSION,'',0));return new Response('{"ok":true}',{headers:h});
}
async function getGoogleIdentity(req,env){
 const token=readCookie(req,SESSION);if(!env.GOOGLE_CLIENT_ID||!token||!/^[0-9a-f]{64}$/.test(token))return null;
 const row=await env.DB.prepare('SELECT user_id,email,name FROM google_session WHERE token_hash=? AND expires>?').bind(await hash(token),Math.floor(Date.now()/1000)).first();
 return row?{id:row.user_id,email:row.email,name:row.name}:null;
}
function signinScreen(env){
 if(!env.GOOGLE_CLIENT_ID)return page('Đang cấu hình đăng nhập','<h1>Tham gia nhóm cập nhật phí Waze Việt Nam</h1><p>Đăng nhập Google đang được cấu hình. Vui lòng quay lại khi quản trị viên thông báo.</p>');
 const nonce=random();
 const r=page('Đăng ký thành viên','<h1>Tham gia nhóm cập nhật phí Waze Việt Nam</h1><p>Đăng ký để cộng tác chỉnh giá xe loại 1, thông tin trạm và liên kết WME. Chỉ thành viên được quản trị viên duyệt mới có quyền truy cập dữ liệu chung.</p><div id="g_id_onload" data-client_id="'+esc(env.GOOGLE_CLIENT_ID)+'" data-callback="onGoogleCredential" data-nonce="'+nonce+'" data-auto_prompt="false" data-use_fedcm_for_button="true"></div><div class="g_id_signin" data-type="standard" data-size="large" data-text="signin_with" data-theme="outline"></div><p id="loginStatus" role="status"></p><p class="minor">Trang chỉ nhận tên, email và mã định danh Google để đăng nhập; không đọc Gmail hoặc Drive.</p><script src="/google-login.js"></script><script src="https://accounts.google.com/gsi/client" async defer></script>');
 r.headers.append('Set-Cookie',cookie(NONCE,nonce,600));return r;
}
