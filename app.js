/* =====================================================
   صف‌یار اندیشا | app.js | نسخه ۷
   طراحی و توسعه: زهرا صفری‌پور
   zahra.safaripour
   ===================================================== */

const SUPABASE_URL = "https://gewejsaakoyrolsbssxz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EgWBSDHJ0vHddLfg9grR9g_cCFrXJ5e";

const SUPABASE_SCRIPT_URLS = [
  "./supabase.js",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js",
  "https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"
];

const $ = (id) => document.getElementById(id);

function on(id, event, handler) {
  const el = $(id);
  if (el) {
    el.addEventListener(event, handler);
  } else {
    console.warn("عنصر یافت نشد:", id);
  }
}

let supabase = null;
let activeTab = "login";
let selectedBusiness = null;
let businesses = [];
let services = [];
let bookings = [];
let currentUser = null;
let initializing = false;

/* ---------- بررسی تنظیمات ---------- */

const configured =
  SUPABASE_URL.startsWith("https://") &&
  (
    SUPABASE_ANON_KEY.startsWith("sb_publishable_") ||
    SUPABASE_ANON_KEY.startsWith("eyJ")
  ) &&
  SUPABASE_ANON_KEY.length > 30;

/* ---------- ابزارهای عمومی ---------- */

function toast(message) {
  const el = $("toast");
  if (!el) return;

  el.textContent = message;
  el.classList.add("show");

  setTimeout(() => el.classList.remove("show"), 3000);
}

function faNumber(value) {
  return new Intl.NumberFormat("fa-IR").format(Number(value) || 0);
}

function setMessage(message, good = false) {
  const el = $("authMessage");
  if (!el) return;

  el.textContent = message;
  el.style.color = good ? "#198754" : "#c34242";
}

function setConnection(message, state = "offline") {
  const el = $("connection");
  if (!el) return;

  el.textContent = message;
  el.classList.remove("online", "offline", "checking");
  el.classList.add(state);
}

function setSecurityBadge(connected) {
  const badge = $("securityBadge");
  if (!badge) return;

  if (connected) {
    badge.textContent = "● اتصال امن";
    badge.classList.remove("offline");
  } else {
    badge.textContent = "● نیازمند بررسی اتصال";
    badge.classList.add("offline");
  }
}

function showSetupNotice(message) {
  const notice = $("setupNotice");
  if (!notice) return;

  if (message) {
    const text = $("setupNoticeText");
    if (text) text.textContent = message;
  }

  notice.classList.remove("hidden");
}

function hideSetupNotice() {
  const notice = $("setupNotice");
  if (notice) notice.classList.add("hidden");
}

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function categoryName(value) {
  return {
    beauty: "سالن زیبایی",
    auto: "تعمیرگاه و خدمات خودرو",
    consulting: "مرکز مشاوره",
    services: "سایر خدمات"
  }[value] || "خدمات";
}

function friendlyError(error, fallback = "خطای نامشخص") {
  if (!error) return fallback;

  const code = String(error.code || "");
  const message = String(error.message || "");

  if (code === "23505") return "این مورد قبلاً ثبت شده است.";
  if (code === "23P01" || /overlap|conflict/i.test(message)) {
    return "این بازه زمانی با نوبت دیگری تداخل دارد.";
  }
  if (code === "42501" || /row-level security/i.test(message)) {
    return "دسترسی شما به این عملیات مجاز نیست.";
  }
  if (code === "PGRST301" || /JWT expired/i.test(message)) {
    return "نشست شما منقضی شده است؛ دوباره وارد شوید.";
  }

  if (/Invalid login credentials/i.test(message)) {
    return "ایمیل یا گذرواژه نادرست است.";
  }
  if (/Email not confirmed/i.test(message)) {
    return "ایمیل شما هنوز تأیید نشده است.";
  }
  if (/User already registered/i.test(message)) {
    return "این ایمیل قبلاً ثبت شده است.";
  }
  if (/Password should be at least/i.test(message)) {
    return "گذرواژه باید حداقل ۸ نویسه باشد.";
  }
  if (/Unable to validate email address/i.test(message)) {
    return "قالب ایمیل درست نیست.";
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return "اتصال شبکه برقرار نشد.";
  }

  return message || fallback;
}

function showError(error, prefix = "خطا") {
  console.error(prefix, error);
  toast(prefix + ": " + friendlyError(error));
}

/* ---------- بارگذاری پویای کتابخانه Supabase ---------- */

function loadScriptWithTimeout(url, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = url;
    script.async = true;

    let done = false;

    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      script.remove();
      reject(new Error("تایم‌اوت بارگذاری: " + url));
    }, timeout);

    script.onload = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);

      if (window.supabase?.createClient) {
        resolve(true);
      } else {
        reject(new Error("کتابخانه Supabase پس از بارگذاری تعریف نشد: " + url));
      }
    };

    script.onerror = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      script.remove();
      reject(new Error("خطا در بارگذاری: " + url));
    };

    document.head.appendChild(script);
  });
}

async function ensureSupabaseLibrary() {
  if (window.supabase?.createClient) return true;

  for (const url of SUPABASE_SCRIPT_URLS) {
    try {
      setConnection("در حال بارگذاری کتابخانه…", "checking");
      console.info("تلاش برای بارگذاری Supabase از:", url);
      await loadScriptWithTimeout(url, 8000);
      console.info("کتابخانه Supabase بارگذاری شد:", url);
      return true;
    } catch (error) {
      console.warn("بارگذاری از این آدرس ناموفق بود:", url, error.message);
    }
  }

  return false;
}

/* ---------- آزمایش اتصال واقعی ---------- */

async function fetchWithTimeout(url, options, timeout = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function testConnection() {
  if (!configured) {
    setConnection("کلید عمومی نامعتبر است", "offline");
    setSecurityBadge(false);
    setMessage("آدرس یا کلید عمومی Supabase درست تنظیم نشده است.");
    showSetupNotice("آدرس یا کلید عمومی Supabase در فایل app.js درست تنظیم نشده است.");
    const submit = $("authSubmit");
    if (submit) submit.disabled = true;
    return false;
  }

  setConnection("در حال بررسی اتصال…", "checking");
  setSecurityBadge(false);

  const libraryReady = await ensureSupabaseLibrary();

  if (!libraryReady) {
    setConnection("کتابخانه بارگذاری نشد", "offline");
    setSecurityBadge(false);
    setMessage("کتابخانه Supabase بارگذاری نشد. اتصال اینترنت را بررسی کنید.");
    showSetupNotice("کتابخانه Supabase بارگذاری نشد. ممکن است CDN در شبکه شما مسدود باشد.");
    const submit = $("authSubmit");
    if (submit) submit.disabled = true;
    return false;
  }

  try {
    setConnection("در حال بررسی اتصال…", "checking");

    const response = await fetchWithTimeout(
      `${SUPABASE_URL}/auth/v1/settings`,
      {
        headers: { apikey: SUPABASE_ANON_KEY },
        cache: "no-store"
      },
      10000
    );

    if (!response.ok) {
      throw new Error(`پاسخ نامعتبر از Supabase (${response.status})`);
    }

    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });

    const { error } = await supabase.auth.getSession();
    if (error) throw error;

    setConnection("اتصال به Supabase برقرار است", "online");
    setSecurityBadge(true);
    hideSetupNotice();
    const submit = $("authSubmit");
    if (submit) submit.disabled = false;
    return true;
  } catch (error) {
    setConnection("خطا در اتصال", "offline");
    setSecurityBadge(false);
    setMessage("اتصال برقرار نشد: " + friendlyError(error));
    showSetupNotice("اتصال به Supabase برقرار نشد. آدرس، کلید عمومی و اینترنت را بررسی کنید.");
    const submit = $("authSubmit");
    if (submit) submit.disabled = true;
    console.error("Supabase connection:", error);
    return false;
  }
}

/* ---------- تب ورود و ثبت‌نام ---------- */

function setTab(tab) {
  activeTab = tab;

  document.querySelectorAll(".tab").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });

  const nameField = $("nameField");
  if (nameField) nameField.classList.toggle("hidden", tab !== "signup");

  const submit = $("authSubmit");
  if (submit) submit.textContent = tab === "signup" ? "ساخت حساب" : "ورود به حساب";

  const password = $("password");
  if (password) password.autocomplete = tab === "signup" ? "new-password" : "current-password";

  setMessage("");
}

document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => setTab(button.dataset.tab));
});

/* ---------- نمایش پنل ---------- */

function showApp(user) {
  currentUser = user;

  const authSection = $("authSection");
  if (authSection) authSection.classList.add("hidden");

  const appSection = $("appSection");
  if (appSection) appSection.classList.remove("hidden");

  const logoutBtn = $("logoutBtn");
  if (logoutBtn) logoutBtn.classList.remove("hidden");

  const userEmail = $("userEmail");
  if (userEmail) userEmail.textContent = user.email || "کاربر صف‌یار";

  const welcomeTitle = $("welcomeTitle");
  if (welcomeTitle) {
    const name = user.user_metadata?.full_name || "";
    welcomeTitle.textContent = name ? "خوش آمدید، " + name : "خوش آمدید";
  }
}

function showAuth() {
  currentUser = null;

  const authSection = $("authSection");
  if (authSection) authSection.classList.remove("hidden");

  const appSection = $("appSection");
  if (appSection) appSection.classList.add("hidden");

  const logoutBtn = $("logoutBtn");
  if (logoutBtn) logoutBtn.classList.add("hidden");
}

function clearWorkspace() {
  const workspace = $("businessWorkspace");
  if (workspace) workspace.classList.add("hidden");

  const businessList = $("businessList");
  if (businessList) businessList.innerHTML = "";

  const serviceList = $("serviceList");
  if (serviceList) serviceList.innerHTML = "";

  const bookingList = $("bookingList");
  if (bookingList) bookingList.innerHTML = "";

  const bookingService = $("bookingService");
  if (bookingService) {
    bookingService.innerHTML = '<option value="">ابتدا خدمت بسازید</option>';
  }

  ["statToday", "statWaiting", "statDone"].forEach((id) => {
    const el = $(id);
    if (el) el.textContent = "۰";
  });
}

/* ---------- ورود و ثبت‌نام ---------- */

on("authForm", "submit", async (event) => {
  event.preventDefault();

  if (!supabase) {
    setMessage("اتصال به سامانه برقرار نیست.");
    return;
  }

  const email = $("email")?.value.trim() || "";
  const password = $("password")?.value || "";

  const submit = $("authSubmit");
  if (submit) submit.disabled = true;

  setMessage("در حال بررسی اطلاعات…", true);

  try {
    if (activeTab === "signup") {
      const fullName = $("fullName")?.value.trim() || "";

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } }
      });

      if (error) throw error;

      if (data.session) {
        showApp(data.user);
        await loadBusinesses();
        setMessage("حساب شما ساخته شد.", true);
      } else {
        setMessage("حساب ایجاد شد؛ برای ورود، ایمیل خود را تأیید کنید.", true);
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      showApp(data.user);
      await loadBusinesses();
    }
  } catch (error) {
    setMessage(friendlyError(error, "ورود یا ثبت‌نام ناموفق بود."));
  } finally {
    if (submit) submit.disabled = false;
  }
});

/* ---------- خروج ---------- */

on("logoutBtn", "click", async () => {
  if (!supabase) return;

  const { error } = await supabase.auth.signOut();

  if (error) {
    showError(error, "خروج ناموفق بود");
    return;
  }

  selectedBusiness = null;
  businesses = [];
  services = [];
  bookings = [];

  showAuth();
  clearWorkspace();
});

/* ---------- دریافت کسب‌وکارها ---------- */

async function loadBusinesses() {
  if (!supabase) return;

  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError) {
    showError(userError, "دریافت کاربر ناموفق بود");
    return;
  }

  const user = userData.user;

  if (!user) {
    showAuth();
    return;
  }

  currentUser = user;

  const { data, error } = await supabase
    .from("businesses")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    showError(error, "دریافت کسب‌وکارها ناموفق بود");
    return;
  }

  businesses = data || [];
  renderBusinesses();

  if (selectedBusiness) {
    const current = businesses.find(
      (business) => business.id === selectedBusiness.id
    );

    if (current) {
      await selectBusiness(current);
    } else {
      selectedBusiness = null;
      const workspace = $("businessWorkspace");
      if (workspace) workspace.classList.add("hidden");
    }
  }
}

function renderBusinesses() {
  const host = $("businessList");
  if (!host) return;

  if (!businesses.length) {
    host.innerHTML =
      '<p class="muted">هنوز کسب‌وکاری نساخته‌اید. از گزینه ثبت کسب‌وکار جدید شروع کنید.</p>';
    return;
  }

  host.innerHTML = businesses.map((business) => `
    <div class="business-card ${
      selectedBusiness?.id === business.id ? "selected" : ""
    }" data-id="${business.id}">
      <div>
        <b>${escapeHtml(business.name)}</b>
        <small>
          ${categoryName(business.category)}
          · ${escapeHtml(business.city || "شهر ثبت نشده")}
        </small>
      </div>
      <button class="btn btn-ghost" type="button">مدیریت</button>
    </div>
  `).join("");

  host.querySelectorAll(".business-card").forEach((element) => {
    element.addEventListener("click", () => {
      const business = businesses.find(
        (item) => item.id === element.dataset.id
      );

      if (business) selectBusiness(business);
    });
  });
}

/* ---------- ساخت کسب‌وکار ---------- */

on("businessForm", "submit", async (event) => {
  event.preventDefault();

  if (!supabase) return;

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError) throw userError;

    const user = userData.user;

    if (!user) {
      toast("ابتدا وارد حساب شوید.");
      return;
    }

    const name = $("businessName")?.value.trim() || "";
    const category = $("businessCategory")?.value || "services";

    const slug =
      (name.toLowerCase()
        .replace(/[\s‌]+/g, "-")
        .replace(/[^\u0600-\u06FFa-z0-9-]/g, "")
        .slice(0, 55) || "business") +
      "-" + Math.random().toString(36).slice(2, 7);

    const { data, error } = await supabase
      .from("businesses")
      .insert({
        owner_id: user.id,
        name,
        category,
        city: $("businessCity")?.value.trim() || "",
        description: $("businessDescription")?.value.trim() || "",
        slug
      })
      .select()
      .single();

    if (error) throw error;

    $("businessForm")?.reset();

    toast("صفحه کسب‌وکار ساخته شد.");

    await loadBusinesses();
    await selectBusiness(data);
  } catch (error) {
    showError(error, "ثبت کسب‌وکار ناموفق بود");
  }
});

/* ---------- انتخاب کسب‌وکار ---------- */

async function selectBusiness(business) {
  if (currentUser && business.owner_id && business.owner_id !== currentUser.id) {
    toast("دسترسی به این کسب‌وکار مجاز نیست.");
    return;
  }

  selectedBusiness = business;

  const workspace = $("businessWorkspace");
  if (workspace) workspace.classList.remove("hidden");

  const title = $("selectedBusinessTitle");
  if (title) title.textContent = business.name;

  const badge = $("businessCategoryBadge");
  if (badge) badge.textContent = categoryName(business.category);

  renderBusinesses();

  await Promise.all([
    loadServices(),
    loadBookings()
  ]);
}

/* ---------- خدمات ---------- */

async function loadServices() {
  if (!selectedBusiness || !supabase) return;

  const { data, error } = await supabase
    .from("services")
    .select("*")
    .eq("business_id", selectedBusiness.id)
    .order("created_at");

  if (error) {
    showError(error, "دریافت خدمات ناموفق بود");
    return;
  }

  services = data || [];
  renderServices();
}

function renderServices() {
  const serviceList = $("serviceList");
  if (!serviceList) return;

  serviceList.innerHTML = services.length
    ? services.map((service) => `
      <div class="list-item">
        <div>
          <b>${escapeHtml(service.name)}</b>
          <small>
            ${faNumber(service.duration_minutes)} دقیقه
            · ${faNumber(service.price_toman)} تومان
          </small>
        </div>
        <button class="btn btn-ghost"
          data-service="${service.id}" type="button">حذف</button>
      </div>
    `).join("")
    : '<p class="muted">هنوز خدمتی ثبت نشده است.</p>';

  const bookingService = $("bookingService");
  if (bookingService) {
    bookingService.innerHTML = services.length
      ? '<option value="">انتخاب خدمت</option>' +
        services.map((service) => `
          <option value="${service.id}">
            ${escapeHtml(service.name)}
            (${faNumber(service.duration_minutes)} دقیقه)
          </option>
        `).join("")
      : '<option value="">ابتدا خدمت بسازید</option>';
  }

  serviceList.querySelectorAll("[data-service]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!confirm("این خدمت حذف شود؟")) return;

      const { error } = await supabase
        .from("services")
        .delete()
        .eq("id", button.dataset.service);

      if (error) {
        showError(error, "حذف خدمت ناموفق بود");
      } else {
        toast("خدمت حذف شد.");
        await loadServices();
      }
    });
  });
}

on("serviceForm", "submit", async (event) => {
  event.preventDefault();

  if (!selectedBusiness || !supabase) return;

  try {
    const payload = {
      business_id: selectedBusiness.id,
      name: $("serviceName")?.value.trim() || "",
      duration_minutes: Number($("serviceDuration")?.value || 0),
      price_toman: Number($("servicePrice")?.value || 0)
    };

    const { error } = await supabase
      .from("services")
      .insert(payload);

    if (error) throw error;

    $("serviceForm")?.reset();

    const duration = $("serviceDuration");
    if (duration) duration.value = 30;

    const price = $("servicePrice");
    if (price) price.value = 0;

    toast("خدمت ثبت شد.");
    await loadServices();
  } catch (error) {
    showError(error, "ثبت خدمت ناموفق بود");
  }
});

/* ---------- ثبت نوبت ---------- */

function hasOverlap(start, durationMinutes) {
  const startMs = start.getTime();
  const endMs = startMs + Number(durationMinutes) * 60000;

  return bookings.some((booking) => {
    if (booking.status === "cancelled") return false;

    const bookingStart = new Date(booking.starts_at).getTime();
    const bookingEnd = bookingStart + Number(booking.duration_minutes || 0) * 60000;

    return startMs < bookingEnd && bookingStart < endMs;
  });
}

on("bookingForm", "submit", async (event) => {
  event.preventDefault();

  if (!selectedBusiness || !supabase) return;

  try {
    const service = services.find(
      (item) => item.id === $("bookingService")?.value
    );

    if (!service) {
      toast("ابتدا یک خدمت انتخاب کنید.");
      return;
    }

    const startsAt = new Date($("bookingTime")?.value || "");

    if (Number.isNaN(startsAt.getTime()) || startsAt <= new Date()) {
      toast("تاریخ و ساعت معتبر و آینده انتخاب کنید.");
      return;
    }

    if (hasOverlap(startsAt, service.duration_minutes)) {
      toast("این بازه زمانی با نوبت دیگری تداخل دارد.");
      return;
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError) throw userError;

    const user = userData.user;

    if (!user) {
      toast("ابتدا وارد حساب شوید.");
      return;
    }

    const { error } = await supabase
      .from("bookings")
      .insert({
        business_id: selectedBusiness.id,
        service_id: service.id,
        customer_id: user.id,
        customer_name: $("customerName")?.value.trim() || "",
        customer_phone: $("customerPhone")?.value.trim() || null,
        starts_at: startsAt.toISOString(),
        duration_minutes: service.duration_minutes,
        status: "waiting"
      });

    if (error) throw error;

    $("bookingForm")?.reset();

    toast("نوبت ثبت شد.");
    await loadBookings();
  } catch (error) {
    showError(error, "ثبت نوبت ناموفق بود");
  }
});

/* ---------- دریافت صف ---------- */

async function loadBookings() {
  if (!selectedBusiness || !supabase) return;

  const { data, error } = await supabase
    .from("bookings")
    .select("*, services(name)")
    .eq("business_id", selectedBusiness.id)
    .order("starts_at", { ascending: true });

  if (error) {
    showError(error, "دریافت صف ناموفق بود");
    return;
  }

  bookings = data || [];
  renderBookings();
}

/* ---------- نمایش صف و آمار ---------- */

function serviceNameOf(booking) {
  if (Array.isArray(booking.services)) {
    return booking.services[0]?.name || "خدمت";
  }

  return booking.services?.name || "خدمت";
}

function renderBookings() {
  const today = new Date();

  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const todayItems = bookings.filter((booking) => {
    const date = new Date(booking.starts_at);
    return date >= start && date < end;
  });

  const statToday = $("statToday");
  if (statToday) statToday.textContent = faNumber(todayItems.length);

  const statWaiting = $("statWaiting");
  if (statWaiting) {
    statWaiting.textContent = faNumber(
      bookings.filter((item) => item.status === "waiting").length
    );
  }

  const statDone = $("statDone");
  if (statDone) {
    statDone.textContent = faNumber(
      bookings.filter((item) => item.status === "done").length
    );
  }

  const host = $("bookingList");
  if (!host) return;

  if (!bookings.length) {
    host.innerHTML = '<p class="muted">هنوز نوبتی ثبت نشده است.</p>';
    return;
  }

  const statusLabel = {
    waiting: "در انتظار",
    serving: "در حال ارائه خدمت",
    done: "انجام‌شده",
    cancelled: "لغوشده"
  };

  host.innerHTML = bookings.map((booking) => `
    <article class="booking-card">
      <div>
        <b>
          ${escapeHtml(booking.customer_name)}
          · ${escapeHtml(serviceNameOf(booking))}
        </b>
        <small>
          ${new Date(booking.starts_at).toLocaleString("fa-IR", {
            dateStyle: "medium",
            timeStyle: "short"
          })}
          · ${escapeHtml(booking.customer_phone || "بدون شماره تماس")}
        </small>
      </div>

      <div class="booking-actions">
        <span class="status ${booking.status}">
          ${statusLabel[booking.status] || booking.status}
        </span>

        ${
          booking.status === "waiting"
          ? `<button class="btn btn-ghost"
              data-status="serving" data-id="${booking.id}" type="button">
              فراخوانی
            </button>`
          : ""
        }

        ${
          booking.status === "serving"
          ? `<button class="btn btn-primary"
              data-status="done" data-id="${booking.id}" type="button">
              پایان خدمت
            </button>`
          : ""
        }

        ${
          !["done", "cancelled"].includes(booking.status)
          ? `<button class="btn btn-ghost"
              data-status="cancelled" data-id="${booking.id}" type="button">
              لغو
            </button>`
          : ""
        }
      </div>
    </article>
  `).join("");

  host.querySelectorAll("[data-status]").forEach((button) => {
    button.addEventListener("click", async () => {
      const { error } = await supabase
        .from("bookings")
        .update({ status: button.dataset.status })
        .eq("id", button.dataset.id);

      if (error) {
        showError(error, "تغییر وضعیت ناموفق بود");
      } else {
        toast("وضعیت نوبت به‌روزرسانی شد.");
        await loadBookings();
      }
    });
  });
}

/* ---------- به‌روزرسانی ---------- */

on("refreshBtn", "click", async () => {
  if (!selectedBusiness) return;

  await Promise.all([
    loadBookings(),
    loadServices()
  ]);

  toast("اطلاعات به‌روزرسانی شد.");
});

/* ---------- شروع برنامه ---------- */

async function init() {
  if (initializing) return;
  initializing = true;

  try {
    const connected = await testConnection();

    if (!connected) return;

    const { data, error } = await supabase.auth.getSession();

    if (error) throw error;

    if (data.session) {
      showApp(data.session.user);
      await loadBusinesses();
    } else {
      showAuth();
    }

    supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;

      if (session) {
        showApp(session.user);
        setTimeout(() => loadBusinesses(), 0);
      } else {
        selectedBusiness = null;
        businesses = [];
        services = [];
        bookings = [];
        showAuth();
        clearWorkspace();
      }
    });
  } catch (error) {
    setConnection("خطا در راه‌اندازی", "offline");
    setSecurityBadge(false);
    setMessage(friendlyError(error, "راه‌اندازی برنامه ناموفق بود."));
    showSetupNotice("راه‌اندازی برنامه ناموفق بود. جزئیات را در کنسول مرورگر بررسی کنید.");
    console.error("Initialization error:", error);
  } finally {
    initializing = false;
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
