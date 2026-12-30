window.onGoogleCredential=async function(result){
 const status=document.getElementById('loginStatus');
 status.textContent='Đang xác minh tài khoản…';
 try{
  const response=await fetch('/api/google-login',{
   method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({credential:result.credential}),
  });
  if(!response.ok){
   const details=await response.json().catch(()=>({}));
   const reference=details.code||'HTTP '+response.status;
   status.textContent=(details.error||'Không đăng nhập được. Hãy thử lại.')+' ('+reference+')';
   return;
  }
  location.replace('/');
 }catch{
  status.textContent='Không kết nối được. Hãy tải lại trang và thử lại.';
 }
};
