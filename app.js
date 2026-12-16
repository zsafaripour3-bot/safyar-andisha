/* صف‌یار اندیشا | نسخه آغازین چندکاربره
   1) مقادیر Supabase را از Project Settings > API وارد کنید.
   2) هرگز service_role key را در این فایل قرار ندهید؛ فقط anon/publishable key.
*/
const const SUPABASE_URL = "https://gewejsaakoyrolsbssxz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EgWBSDHJ0vHddLfg9grR9g_cCFrXJ5e";

const $ = (id) => document.getElementById(id);
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("YOUR_") && !SUPABASE_ANON_KEY.includes("YOUR_");
let supabase = null, activeTab = "login", selectedBusiness = null, businesses = [], services = [], bookings = [];

function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function faNumber(value){return new Intl.NumberFormat("fa-IR").format(value||0)}
function setMessage(message, good=false){$("authMessage").textContent=message;$("authMessage").style.color=good?"#198754":"#c34242"}
function categoryName(v){return ({beauty:"سالن زیبایی",auto:"تعمیرگاه و خدمات خودرو",consulting:"مرکز مشاوره",services:"سایر خدمات"})[v]||"خدمات"}
function setTab(tab){activeTab=tab;document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));$("nameField").classList.toggle("hidden",tab!=="signup");$("authSubmit").textContent=tab==="signup"?"ساخت حساب":"ورود به حساب";$("password").autocomplete=tab==="signup"?"new-password":"current-password";setMessage("")}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));

function showApp(user){$("authSection").classList.add("hidden");$("appSection").classList.remove("hidden");$("logoutBtn").classList.remove("hidden");$("userEmail").textContent=user.email||"کاربر صف‌یار";$("welcomeTitle").textContent="خوش آمدید"+(user.user_metadata?.full_name?"، "+user.user_metadata.full_name:"");}
function showAuth(){$("authSection").classList.remove("hidden");$("appSection").classList.add("hidden");$("logoutBtn").classList.add("hidden");}
async function init(){
 if(!configured){$("connection").textContent="نیازمند تنظیم اتصال";$("connection").classList.add("offline");$("setupNotice").classList.remove("hidden");$("authSubmit").disabled=true;setMessage("ابتدا آدرس و کلید عمومی Supabase را در app.js وارد کنید.");return;}
 supabase=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 $("connection").textContent="آماده اتصال";$("connection").classList.add("online");$("setupNotice").classList.add("hidden");
 const {data:{session}}=await supabase.auth.getSession();
 if(session){showApp(session.user);await loadBusinesses();}
 supabase.auth.onAuthStateChange(async(_event,session)=>{if(session){showApp(session.user);await loadBusinesses()}else{showAuth()}});
}
$("authForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!supabase)return;
 const email=$("email").value.trim(),password=$("password").value;
 $("authSubmit").disabled=true;setMessage("در حال بررسی اطلاعات…",true);
 try{
  if(activeTab==="signup"){
   const fullName=$("fullName").value.trim();
   const {data,error}=await supabase.auth.signUp({email,password,options:{data:{full_name:fullName}}});
   if(error)throw error;
   if(data.session){showApp(data.user);await loadBusinesses();setMessage("حساب ساخته شد.",true)}
   else setMessage("حساب ایجاد شد؛ ایمیل خود را برای تأیید بررسی کنید.",true);
  }else{
   const {data,error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;showApp(data.user);await loadBusinesses();
  }
 }catch(err){setMessage(err.message||"خطا در ورود یا ثبت‌نام")}
 finally{$("authSubmit").disabled=false}
});
$("logoutBtn").addEventListener("click",async()=>{if(supabase)await supabase.auth.signOut();selectedBusiness=null;showAuth()});

async function loadBusinesses(){
 const {data,error}=await supabase.from("businesses").select("*").order("created_at",{ascending:false});
 if(error){toast("دریافت کسب‌وکارها ناموفق بود: "+error.message);return}
 businesses=data||[];renderBusinesses();
 if(selectedBusiness){const still=businesses.find(b=>b.id===selectedBusiness.id);if(still)await selectBusiness(still);else{$("businessWorkspace").classList.add("hidden");selectedBusiness=null}}
}
function renderBusinesses(){
 const host=$("businessList");
 if(!businesses.length){host.innerHTML='<p class="muted">هنوز کسب‌وکاری نساخته‌اید. از گزینه «ثبت کسب‌وکار جدید» شروع کنید.</p>';return}
 host.innerHTML=businesses.map(b=>`<div class="business-card ${selectedBusiness?.id===b.id?"selected":""}" data-id="${b.id}"><div><b>${escapeHtml(b.name)}</b><small>${categoryName(b.category)} · ${escapeHtml(b.city||"شهر ثبت نشده")}</small></div><button class="btn btn-ghost" type="button">مدیریت</button></div>`).join("");
 host.querySelectorAll(".business-card").forEach(el=>el.addEventListener("click",()=>{const b=businesses.find(x=>x.id===el.dataset.id);selectBusiness(b)}));
}
function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
$("businessForm").addEventListener("submit",async e=>{
 e.preventDefault();const user=(await supabase.auth.getUser()).data.user;if(!user)return;
 const name=$("businessName").value.trim(),category=$("businessCategory").value;
 const slug=(name.toLowerCase().replace(/[\s‌]+/g,"-").replace(/[^\u0600-\u06FFa-z0-9-]/g,"").slice(0,55)||"business")+"-"+Math.random().toString(36).slice(2,7);
 const {data,error}=await supabase.from("businesses").insert({owner_id:user.id,name,category,city:$("businessCity").value.trim(),description:$("businessDescription").value.trim(),slug}).select().single();
 if(error){toast("ثبت کسب‌وکار ناموفق بود: "+error.message);return}
 $("businessForm").reset();toast("صفحه کسب‌وکار ساخته شد");await loadBusinesses();await selectBusiness(data);
});
async function selectBusiness(b){
 selectedBusiness=b;$("businessWorkspace").classList.remove("hidden");$("selectedBusinessTitle").textContent=b.name;$("businessCategoryBadge").textContent=categoryName(b.category);renderBusinesses();
 await Promise.all([loadServices(),loadBookings()]);
}
async function loadServices(){
 const {data,error}=await supabase.from("services").select("*").eq("business_id",selectedBusiness.id).order("created_at");
 if(error){toast("خطا در دریافت خدمات");return}services=data||[];renderServices();
}
function renderServices(){
 $("serviceList").innerHTML=services.length?services.map(s=>`<div class="list-item"><div><b>${escapeHtml(s.name)}</b><small>${faNumber(s.duration_minutes)} دقیقه · ${faNumber(s.price_toman)} تومان</small></div><button class="btn btn-ghost" data-service="${s.id}">حذف</button></div>`).join(""):'<p class="muted">هنوز خدمتی ثبت نشده است.</p>';
 $("bookingService").innerHTML=services.length?'<option value="">انتخاب خدمت</option>'+services.map(s=>`<option value="${s.id}">${escapeHtml(s.name)} (${faNumber(s.duration_minutes)} دقیقه)</option>`).join(""):'<option value="">ابتدا خدمت بسازید</option>';
 $("serviceList").querySelectorAll("[data-service]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("این خدمت حذف شود؟"))return;const {error}=await supabase.from("services").delete().eq("id",btn.dataset.service);if(error)toast(error.message);else{toast("خدمت حذف شد");await loadServices()}}));
}
$("serviceForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!selectedBusiness)return;
 const payload={business_id:selectedBusiness.id,name:$("serviceName").value.trim(),duration_minutes:Number($("serviceDuration").value),price_toman:Number($("servicePrice").value||0)};
 const {error}=await supabase.from("services").insert(payload);if(error){toast("ثبت خدمت ناموفق بود: "+error.message);return}
 $("serviceForm").reset();$("serviceDuration").value=30;$("servicePrice").value=0;toast("خدمت ثبت شد");await loadServices();
});
$("bookingForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!selectedBusiness)return;
 const service=services.find(s=>s.id===$("bookingService").value);if(!service){toast("ابتدا یک خدمت انتخاب کنید");return}
 const startsAt=new Date($("bookingTime").value);
 if(Number.isNaN(startsAt.getTime())||startsAt<=new Date()){toast("تاریخ و ساعت معتبر و آینده انتخاب کنید");return}
 const user=(await supabase.auth.getUser()).data.user;
 const {error}=await supabase.from("bookings").insert({business_id:selectedBusiness.id,service_id:service.id,customer_id:user.id,customer_name:$("customerName").value.trim(),customer_phone:$("customerPhone").value.trim()||null,starts_at:startsAt.toISOString(),duration_minutes:service.duration_minutes,status:"waiting"});
 if(error){toast("ثبت نوبت ناموفق بود: "+error.message);return}
 $("bookingForm").reset();toast("نوبت ثبت شد");await loadBookings();
});
async function loadBookings(){
 const {data,error}=await supabase.from("bookings").select("*, services(name)").eq("business_id",selectedBusiness.id).order("starts_at",{ascending:true});
 if(error){toast("دریافت صف ناموفق بود: "+error.message);return}bookings=data||[];renderBookings();
}
function renderBookings(){
 const today=new Date();const start=new Date(today.getFullYear(),today.getMonth(),today.getDate());const end=new Date(start);end.setDate(end.getDate()+1);
 const todayItems=bookings.filter(b=>new Date(b.starts_at)>=start&&new Date(b.starts_at)<end);
 $("statToday").textContent=faNumber(todayItems.length);$("statWaiting").textContent=faNumber(bookings.filter(b=>b.status==="waiting").length);$("statDone").textContent=faNumber(bookings.filter(b=>b.status==="done").length);
 const host=$("bookingList");
 if(!bookings.length){host.innerHTML='<p class="muted">هنوز نوبتی ثبت نشده است.</p>';return}
 const statusLabel={waiting:"در انتظار",serving:"در حال ارائه خدمت",done:"انجام‌شده",cancelled:"لغوشده"};
 host.innerHTML=bookings.map(b=>`<article class="booking-card"><div><b>${escapeHtml(b.customer_name)} · ${escapeHtml(b.services?.name||"خدمت")}</b><small>${new Date(b.starts_at).toLocaleString("fa-IR",{dateStyle:"medium",timeStyle:"short"})} · ${escapeHtml(b.customer_phone||"بدون شماره تماس")}</small></div><div class="booking-actions"><span class="status ${b.status}">${statusLabel[b.status]||b.status}</span>${b.status==="waiting"?`<button class="btn btn-ghost" data-status="serving" data-id="${b.id}">فراخوانی</button>`:""}${b.status==="serving"?`<button class="btn btn-primary" data-status="done" data-id="${b.id}">پایان خدمت</button>`:""}${!["done","cancelled"].includes(b.status)?`<button class="btn btn-ghost" data-status="cancelled" data-id="${b.id}">لغو</button>`:""}</div></article>`).join("");
 host.querySelectorAll("[data-status]").forEach(btn=>btn.addEventListener("click",async()=>{const {error}=await supabase.from("bookings").update({status:btn.dataset.status}).eq("id",btn.dataset.id);if(error)toast("تغییر وضعیت ناموفق بود: "+error.message);else{toast("وضعیت نوبت به‌روزرسانی شد");await loadBookings()}}));
}
$("refreshBtn").addEventListener("click",()=>{if(selectedBusiness){loadBookings();loadServices()}});
init();
