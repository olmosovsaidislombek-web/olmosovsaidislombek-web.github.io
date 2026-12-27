// NT QUIZ authentication — Supabase browser client.
// Only the Project URL and publishable key belong here.
// NEVER put a service_role or secret key in browser code.
const SUPABASE_URL = "https://kuzdabpjjqortwwovmgq.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_M5a4uEAeDvgbd-sw47AnJw_QPYAS2Kw";
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_ANON_KEY.includes("_HERE");
const client = configured && window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const $ = id => document.getElementById(id);
let mode = "login";
function message(text, type="") { $("status").textContent=text; $("status").className="auth-status "+type; }
function setMode(next) {
 mode=next; $("tabLogin").classList.toggle("active",mode==="login"); $("tabSignup").classList.toggle("active",mode==="signup");
 $("nameField").classList.toggle("hidden",mode!=="signup"); $("submitBtn").textContent=mode==="login"?"Kirish":"Hisob yaratish";
 $("password").autocomplete=mode==="login"?"current-password":"new-password";
}
$("tabLogin").addEventListener("click",()=>setMode("login"));
$("tabSignup").addEventListener("click",()=>setMode("signup"));
$("authForm").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!client){message("Supabase bilan ulanish amalga oshmadi. Sahifani yangilang yoki sozlamalarni tekshiring.","error");return;}
 const email=$("email").value.trim(), password=$("password").value, name=$("displayName").value.trim();
 if(password.length<8){message("Parol kamida 8 ta belgidan iborat bo‘lsin.","error");return;}
 $("submitBtn").disabled=true; message("Tekshirilmoqda...");
 try {
  if(mode==="signup"){
   const {data,error}=await client.auth.signUp({email,password,options:{data:{display_name:name}}});
   if(error) throw error;
   message(data.session?"Hisob yaratildi! Endi profilingizga o‘tishingiz mumkin.":"Tasdiqlash xabari emailingizga yuborildi. Emailni tekshiring.","ok");
  } else {
   const {data,error}=await client.auth.signInWithPassword({email,password});
   if(error) throw error;
   message("Muvaffaqiyatli kirdingiz. Profilga yo‘naltirilmoqda...","ok");
   setTimeout(()=>location.href="profile.html",700);
  }
 } catch(err){message(err.message||"Xatolik yuz berdi. Qayta urinib ko‘ring.","error");}
 finally{$("submitBtn").disabled=false;}
});
$("forgotBtn").addEventListener("click",async()=>{
 if(!client){message("Supabase ulanishini tekshirish kerak.","error");return;}
 const email=$("email").value.trim();if(!email){message("Avval email manzilingizni kiriting.","error");return;}
 const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
 message(error?error.message:"Parolni tiklash havolasi emailingizga yuborildi.",error?"error":"ok");
});
if(!client) message("Supabase bilan ulanish amalga oshmadi. Sozlamalarni tekshiring.");
else message("Supabase ulandi. Hisob yaratish yoki tizimga kirishni tanlang.","ok");
setMode("login");