
/* ====================================================
   صف‌یار اندیشا | app.js | نسخه ۹
   طراحی و توسعه: زهرا صفری‌پور
   zahra.safaripour
   ===================================================== */

const SUPABASE_URL = "https://gewejsaakoyrolsbssxz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EgWBSDHJ0vHddLfg9grR9g_cCFrXJ5e";

const SUPABASE_SCRIPT_URLS = [
  "./supabase.js",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",
  "https://unpkg.com/@supabase/supabase-js@2"
];

const $ = id => document.getElementById(id);

function on(id, event, handler) {
  const el = $(id);
  if (el) el.addEventListener(event, handler);
}

let supabaseClient = null;
let activeTab = "login";
let selectedBusiness = null;
let businesses = [];
let services = [];
let bookings = [];
let currentUser = null;
let initializing = false;
let bookingsRealtimeChannel = null;
let eitaaBackButtonHandler = null;
let eitaaBackButtonBound = false;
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
  badge.textContent = connected
    ? "● اتصال امن"
    : "● نیازمند بررسی اتصال";
  badge.classList.toggle("offline", !connected);
}

function showSetupNotice(message) {
  const notice = $("setupNotice");
  if (!notice) return;
  if (message && $("setupNoticeText")) {
    $("setupNoticeText").textContent = message;
  }
  notice.classList.remove("hidden");
}

function hideSetupNotice() {
  $("setupNotice")?.classList.add("hidden");
}

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    char => HTML_ESCAPES[char]
  );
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
  if (code === "23P01" || /overlap|conflict/i.test(message))
    return "این بازه زمانی با نوبت دیگری تداخل دارد.";
  if (code === "42501" || /row-level security/i.test(message))
    return "دسترسی شما به این عملیات مجاز نیست.";
  if (code === "PGRST301" || /JWT expired/i.test(message))
    return "نشست شما منقضی شده است؛ دوباره وارد شوید.";
  if (/Invalid login credentials/i.test(message))
    return "ایمیل یا گذرواژه نادرست است.";
  if (/Email not confirmed/i.test(message))
    return "ایمیل شما هنوز تأیید نشده است.";
  if (/User already registered/i.test(message))
    return "این ایمیل قبلاً ثبت شده است.";
  if (/Password should be at least/i.test(message))
    return "گذرواژه باید حداقل ۸ نویسه باشد.";
  if (/Unable to validate email address/i.test(message))
    return "قالب ایمیل درست نیست.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(message))
    return "اتصال شبکه برقرار نشد.";

  return message || fallback;
}

function showError(error, prefix = "خطا") {
  console.error(prefix, error);
  toast(prefix + ": " + friendlyError(error));
}

/* ---------- بارگذاری Supabase ---------- */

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
        reject(new Error("کتابخانه Supabase تعریف نشد."));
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
      await loadScriptWithTimeout(url);
      return true;
    } catch (error) {
      console.warn("بارگذاری ناموفق:", url, error.message);
    }
  }

  return false;
}

async function fetchWithTimeout(url, options = {}, timeout = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (error) {
    if (controller.signal.aborted) {
      const timeoutError = new Error("مهلت انتظار پاسخ سرور به پایان رسید.");
      timeoutError.name = "TimeoutError";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function testConnection() {
  if (!configured) {
    setConnection("کلید عمومی نامعتبر است", "offline");
    setSecurityBadge(false);
    setMessage("آدرس یا کلید عمومی Supabase درست تنظیم نشده است.");
    showSetupNotice("آدرس یا کلید عمومی Supabase در app.js درست تنظیم نشده است.");
    if ($("authSubmit")) $("authSubmit").disabled = true;
    return false;
  }

  setConnection("در حال بررسی اتصال…", "checking");
  setSecurityBadge(false);

  const libraryReady = await ensureSupabaseLibrary();

  if (!libraryReady) {
    setConnection("کتابخانه بارگذاری نشد", "offline");
    setSecurityBadge(false);
    setMessage("کتابخانه Supabase بارگذاری نشد. اینترنت را بررسی کنید.");
    showSetupNotice("کتابخانه Supabase بارگذاری نشد. اتصال اینترنت را بررسی کنید.");
    if ($("authSubmit")) $("authSubmit").disabled = true;
    return false;
  }

  try {
    const response = await fetchWithTimeout(
      `${SUPABASE_URL}/auth/v1/settings`,
      {
        headers: { apikey: SUPABASE_ANON_KEY },
        cache: "no-store"
      }
    );

    if (!response.ok) {
      throw new Error(`پاسخ نامعتبر از Supabase (${response.status})`);
    }

    supabaseClient = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );

    const { error } = await supabaseClient.auth.getSession();
    if (error) throw error;

    setConnection("اتصال به Supabase برقرار است", "online");
    setSecurityBadge(true);
    hideSetupNotice();

    if ($("authSubmit")) $("authSubmit").disabled = false;
    return true;

  } catch (error) {
    setConnection("خطا در اتصال", "offline");
    setSecurityBadge(false);
    setMessage("اتصال برقرار نشد: " + friendlyError(error));
    showSetupNotice("اتصال به Supabase برقرار نشد. آدرس، کلید عمومی و اینترنت را بررسی کنید.");
    if ($("authSubmit")) $("authSubmit").disabled = true;
    console.error("Supabase connection:", error);
    return false;
  }
}

/* ---------- تب ورود و ثبت‌نام ---------- */

function setTab(tab) {
  activeTab = tab;

  document.querySelectorAll(".tab").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });

  $("nameField")?.classList.toggle("hidden", tab !== "signup");

  if ($("authSubmit")) {
    $("authSubmit").textContent =
      tab === "signup" ? "ساخت حساب" : "ورود به حساب";
  }

  if ($("password")) {
    $("password").autocomplete =
      tab === "signup" ? "new-password" : "current-password";
  }

  setMessage("");
}

document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => setTab(button.dataset.tab));
});

/* ---------- نمایش پنل ---------- */

function showApp(user) {
  currentUser = user;

  $("authSection")?.classList.add("hidden");
  $("appSection")?.classList.remove("hidden");
  $("logoutBtn")?.classList.remove("hidden");

  if ($("userEmail")) {
    $("userEmail").textContent = user.email || "کاربر صف‌یار";
  }

  if ($("welcomeTitle")) {
    const name = user.user_metadata?.full_name || "";
    $("welcomeTitle").textContent =
      name ? "خوش آمدید، " + name : "خوش آمدید";
  }
}

function showAuth() {
  currentUser = null;
  $("authSection")?.classList.remove("hidden");
  $("appSection")?.classList.add("hidden");
  $("logoutBtn")?.classList.add("hidden");
}

function clearWorkspace() {
  $("businessWorkspace")?.classList.add("hidden");

  if ($("businessList")) $("businessList").innerHTML = "";
  if ($("serviceList")) $("serviceList").innerHTML = "";
  if ($("bookingList")) $("bookingList").innerHTML = "";

  if ($("bookingService")) {
    $("bookingService").innerHTML =
      '<option value="">ابتدا خدمت بسازید</option>';
  }

  ["statToday", "statWaiting", "statDone"].forEach(id => {
    if ($(id)) $(id).textContent = "۰";
  });
}

/* ---------- ورود و ثبت‌نام ---------- */

on("authForm", "submit", async event => {
  event.preventDefault();

  if (!supabaseClient) {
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

      const { data, error } = await supabaseClient.auth.signUp({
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
      const { data, error } =
        await supabaseClient.auth.signInWithPassword({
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
  if (!supabaseClient) return;

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    showError(error, "خروج ناموفق بود");
    return;
  }
stopBookingsRealtime();
  selectedBusiness = null;
  businesses = [];
  services = [];
  bookings = [];

  showAuth();
  clearWorkspace();
});

/* ---------- دریافت کسب‌وکارها ---------- */

async function loadBusinesses() {
  if (!supabaseClient) return;

  const { data: userData, error: userError } =
    await supabaseClient.auth.getUser();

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

  const { data, error } = await supabaseClient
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
      business => business.id === selectedBusiness.id
    );

    if (current) {
      await selectBusiness(current);
    } else {
      selectedBusiness = null;
      $("businessWorkspace")?.classList.add("hidden");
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

  host.innerHTML = businesses.map(business => `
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

  host.querySelectorAll(".business-card").forEach(element => {
    element.addEventListener("click", () => {
      const business = businesses.find(
        item => item.id === element.dataset.id
      );
      if (business) {
  selectBusiness(business);
  setupEitaaBackButton();
}
    });
  });
}

/* ---------- ساخت کسب‌وکار ---------- */

on("businessForm", "submit", async event => {
  event.preventDefault();
  if (!supabaseClient) return;

  try {
    const { data: userData, error: userError } =
      await supabaseClient.auth.getUser();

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

    const { data, error } = await supabaseClient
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

/* ---------- ساعت کاری ---------- */

const DEFAULT_WORKING_HOURS = {
  "1": { enabled: true, open: "09:00", close: "18:00", breaks: [] },
  "2": { enabled: true, open: "09:00", close: "18:00", breaks: [] },
  "3": { enabled: true, open: "09:00", close: "18:00", breaks: [] },
  "4": { enabled: true, open: "09:00", close: "18:00", breaks: [] },
  "5": { enabled: true, open: "09:00", close: "18:00", breaks: [] },
  "6": { enabled: true, open: "09:00", close: "14:00", breaks: [] },
  "7": { enabled: false, open: "09:00", close: "18:00", breaks: [] }
};

function setWorkingHoursMessage(message, good = false) {
  const el = $("workingHoursMessage");
  if (!el) return;
  el.textContent = message;
  el.style.color = good ? "#198754" : "#c34242";
}

function fillWorkingHoursForm(business) {
  if (!business) return;

  const saved = business.working_hours || DEFAULT_WORKING_HOURS;

  if ($("businessTimezone")) {
    const timezone = business.timezone || "Asia/Tehran";
    const timezoneSelect = $("businessTimezone");
    const optionExists = Array.from(timezoneSelect.options)
      .some(option => option.value === timezone);

    if (!optionExists) {
      const option = document.createElement("option");
      option.value = timezone;
      option.textContent = timezone;
      timezoneSelect.appendChild(option);
    }

    timezoneSelect.value = timezone;
  }

  for (let day = 1; day <= 7; day++) {
    const item = saved[String(day)] || DEFAULT_WORKING_HOURS[String(day)];
    const firstBreak = Array.isArray(item.breaks)
      ? item.breaks[0]
      : null;

    const enabled = $("wh" + day + "Enabled");
    const open = $("wh" + day + "Open");
    const close = $("wh" + day + "Close");
    const breakStart = $("wh" + day + "BreakStart");
    const breakEnd = $("wh" + day + "BreakEnd");

    if (enabled) enabled.checked = item.enabled !== false;
    if (open) open.value = item.open || "09:00";
    if (close) close.value = item.close || "18:00";
    if (breakStart) breakStart.value = firstBreak?.start || "";
    if (breakEnd) breakEnd.value = firstBreak?.end || "";
  }

  setWorkingHoursMessage("");
}

function collectWorkingHours() {
  const result = {};

  for (let day = 1; day <= 7; day++) {
    const enabled = $("wh" + day + "Enabled")?.checked || false;
    const open = $("wh" + day + "Open")?.value || "";
    const close = $("wh" + day + "Close")?.value || "";
    const breakStart = $("wh" + day + "BreakStart")?.value || "";
    const breakEnd = $("wh" + day + "BreakEnd")?.value || "";

    if (enabled) {
      if (!open || !close || open >= close) {
        throw new Error("ساعت شروع و پایان روز " + day + " را درست وارد کنید.");
      }
    }

    if (Boolean(breakStart) !== Boolean(breakEnd)) {
      throw new Error("برای استراحت روز " + day + " هر دو ساعت شروع و پایان را وارد کنید.");
    }

    const breaks = [];

    if (breakStart && breakEnd) {
      if (breakStart >= breakEnd) {
        throw new Error("بازه استراحت روز " + day + " معتبر نیست.");
      }

      if (enabled && (breakStart < open || breakEnd > close)) {
        throw new Error("زمان استراحت روز " + day + " باید داخل ساعت کاری باشد.");
      }

      breaks.push({
        start: breakStart,
        end: breakEnd
      });
    }

    result[String(day)] = {
      enabled,
      open: open || "09:00",
      close: close || "18:00",
      breaks
    };
  }

  return result;
}

on("workingHoursForm", "submit", async event => {
  event.preventDefault();

  if (!selectedBusiness || !supabaseClient || !currentUser) {
    setWorkingHoursMessage("ابتدا وارد حساب شوید و یک کسب‌وکار انتخاب کنید.");
    return;
  }

  const submitButton = $("workingHoursForm")?.querySelector(
    'button[type="submit"]'
  );

  if (submitButton) submitButton.disabled = true;
  setWorkingHoursMessage("در حال ذخیره ساعت کاری…", true);

  try {
    const workingHours = collectWorkingHours();
    const timezone = $("businessTimezone")?.value || "Asia/Tehran";

    const { data, error } = await supabaseClient
      .from("businesses")
      .update({
        working_hours: workingHours,
        timezone
      })
      .eq("id", selectedBusiness.id)
      .eq("owner_id", currentUser.id)
      .select("*")
      .single();

    if (error) throw error;

    selectedBusiness = data;
    businesses = businesses.map(item =>
      item.id === data.id ? data : item
    );

    renderBusinesses();
    fillWorkingHoursForm(data);

    setWorkingHoursMessage("ساعت کاری با موفقیت ذخیره شد.", true);
    toast("تنظیمات ساعت کاری ذخیره شد.");

  } catch (error) {
    console.error("Working hours save error:", error);
    setWorkingHoursMessage(
      friendlyError(error, "ذخیره ساعت کاری ناموفق بود.")
    );
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
});

/* ---------- انتخاب کسب‌وکار ---------- */

async function selectBusiness(business) {
  if (
    currentUser &&
    business.owner_id &&
    business.owner_id !== currentUser.id
  ) {
    toast("دسترسی به این کسب‌وکار مجاز نیست.");
    return;
  }

  selectedBusiness = business;

  $("businessWorkspace")?.classList.remove("hidden");

  if ($("selectedBusinessTitle")) {
    $("selectedBusinessTitle").textContent = business.name;
  }

  if ($("businessCategoryBadge")) {
    $("businessCategoryBadge").textContent =
      categoryName(business.category);
  }

  fillWorkingHoursForm(business);
   renderPublicBookingSetting(business);
  renderBusinesses();

  await Promise.all([
    loadServices(),
    loadBookings()
  ]);
   subscribeToBookingsRealtime();
}

/* ---------- خدمات ---------- */

async function loadServices() {
  if (!selectedBusiness || !supabaseClient) return;

  const { data, error } = await supabaseClient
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
    ? services.map(service => `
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
        services.map(service => `
          <option value="${service.id}">
            ${escapeHtml(service.name)}
            (${faNumber(service.duration_minutes)} دقیقه)
          </option>
        `).join("")
      : '<option value="">ابتدا خدمت بسازید</option>';
  }

  serviceList.querySelectorAll("[data-service]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("این خدمت حذف شود؟")) return;

      const { error } = await supabaseClient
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

on("serviceForm", "submit", async event => {
  event.preventDefault();

  if (!selectedBusiness || !supabaseClient) return;

  try {
    const payload = {
      business_id: selectedBusiness.id,
      name: $("serviceName")?.value.trim() || "",
      duration_minutes: Number($("serviceDuration")?.value || 0),
      price_toman: Number($("servicePrice")?.value || 0)
    };

    const { error } = await supabaseClient
      .from("services")
      .insert(payload);

    if (error) throw error;

    $("serviceForm")?.reset();
    if ($("serviceDuration")) $("serviceDuration").value = 30;
    if ($("servicePrice")) $("servicePrice").value = 0;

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

  return bookings.some(booking => {
    if (booking.status === "cancelled") return false;

    const bookingStart = new Date(booking.starts_at).getTime();
    const bookingEnd =
      bookingStart + Number(booking.duration_minutes || 0) * 60000;

    return startMs < bookingEnd && bookingStart < endMs;
  });
}

on("bookingForm", "submit", async event => {
  event.preventDefault();

  if (!selectedBusiness || !supabaseClient) return;

  try {
    const service = services.find(
      item => item.id === $("bookingService")?.value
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

    const { data: userData, error: userError } =
      await supabaseClient.auth.getUser();

    if (userError) throw userError;

    const user = userData.user;

    if (!user) {
      toast("ابتدا وارد حساب شوید.");
      return;
    }

    const { error } = await supabaseClient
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
/* ---------- به‌روزرسانی زنده صف ---------- */

function stopBookingsRealtime() {
  if (!bookingsRealtimeChannel || !supabaseClient) return;

  supabaseClient.removeChannel(bookingsRealtimeChannel);
  bookingsRealtimeChannel = null;
}

function subscribeToBookingsRealtime() {
  if (!supabaseClient || !selectedBusiness) return;

  stopBookingsRealtime();

  const businessId = selectedBusiness.id;

  bookingsRealtimeChannel = supabaseClient
    .channel(`bookings-live-${businessId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "bookings",
        filter: `business_id=eq.${businessId}`
      },
      async () => {
        if (selectedBusiness?.id === businessId) {
          await loadBookings();
        }
      }
    )
    .subscribe(status => {
      console.log("وضعیت اتصال زنده صف:", status);
    });
}

/* ---------- دریافت صف ---------- */

async function loadBookings() {
  if (!selectedBusiness || !supabaseClient) return;

  const { data, error } = await supabaseClient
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
    const timezone = selectedBusiness?.timezone || "Asia/Tehran";

  function dateKeyInTimezone(date) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(date);

    const part = type => parts.find(item => item.type === type)?.value;
    return `${part("year")}-${part("month")}-${part("day")}`;
  }

  const todayKey = dateKeyInTimezone(new Date());

  const todayItems = bookings.filter(booking => {
    return dateKeyInTimezone(new Date(booking.starts_at)) === todayKey;
  });

  if ($("statToday")) {
    $("statToday").textContent = faNumber(todayItems.length);
  }

  if ($("statWaiting")) {
    $("statWaiting").textContent = faNumber(
      bookings.filter(item => item.status === "waiting").length
    );
  }

  if ($("statDone")) {
    $("statDone").textContent = faNumber(
      bookings.filter(item => item.status === "done").length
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

  host.innerHTML = bookings.map(booking => `
    <article class="booking-card">
      <div>
                <b>
          ${booking.queue_number != null
            ? `نوبت ${faNumber(String(booking.queue_number).padStart(3, "0"))} · `
            : ""}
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

  host.querySelectorAll("[data-status]").forEach(button => {
    button.addEventListener("click", async () => {
      const { error } = await supabaseClient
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

/* ---------- موتور رزرو عمومی مشتریان ---------- */

let publicBusinesses = [];
let publicServices = [];
let publicSelectedBusiness = null;

function publicMessage(message, success = false) {
  const el = $("publicBookingMessage");
  if (!el) return;

  el.textContent = message;
  el.style.color = success ? "#198754" : "#c34242";
}
function normalizeIranPhone(value) {
  let phone = String(value || "")
    .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[^\d]/g, "");

  if (phone.startsWith("0098")) {
    phone = "0" + phone.slice(4);
  } else if (phone.startsWith("98")) {
    phone = "0" + phone.slice(2);
  }

  return phone;
}

function isValidIranPhone(phone) {
  return /^09\d{9}$/.test(phone) ||
         /^0[1-8]\d{9}$/.test(phone);
}
// دریافت شماره تماس از ایتا
let eitaaContactPhone = "";

function requestEitaaContact() {
  const webApp = window.Eitaa?.WebApp;

  if (!webApp || typeof webApp.requestContact !== "function") {
    publicMessage("دریافت شماره فقط داخل برنامک ایتا امکان‌پذیر است.");
    return;
  }

  publicMessage("منتظر اجازه شما برای دریافت شماره از ایتا هستیم...", true);

  try {
    webApp.requestContact((sent, event) => {
      if (!sent || event?.status !== "sent") {
        publicMessage("دریافت شماره انجام نشد یا درخواست لغو شد.");
        return;
      }

      const contactData = event.responseUnsafe || {};

const contact = contactData.contact;
let contactFields = [];

if (contact && typeof contact === "object") {
  contactFields = Object.keys(contact);
} else if (typeof contact === "string") {
  try {
    contactFields = Object.keys(JSON.parse(contact));
  } catch (error) {}
}

publicMessage(
  "فیلدهای داخل contact: " + contactFields.join("، "),
  true
);
console.log("Eitaa contact field names:", Object.keys(contactData));
return;

      eitaaContactPhone = phone;

      const phoneInput = $("publicCustomerPhone");
      if (phoneInput) {
        phoneInput.value = phone;
      }

      publicMessage("شماره از ایتا دریافت شد.", true);
    });
  } catch (error) {
    console.error("Eitaa contact error:", error);
    publicMessage("دریافت شماره از ایتا با خطا روبه‌رو شد.");
  }
}
function publicResetSelect(id, message) {
  const el = $(id);
  if (!el) return;

  el.innerHTML = "";
  const option = document.createElement("option");
  option.value = "";
  option.textContent = message;
  el.appendChild(option);
}

async function publicRequest(functionName, options = {}) {
  const isCatalogRequest =
    functionName === "public-catalog" &&
    String(options.method || "GET").toUpperCase() === "GET";

  const timeout = isCatalogRequest ? 30000 : 15000;
  const requestUrl = `${SUPABASE_URL}/functions/v1/${functionName}`;
  const requestOptions = {
    ...options,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  };

  // فقط دریافت فهرست عمومی (GET) یک بار در خطای شبکه/تایم‌اوت تکرار می‌شود.
  // درخواست ثبت نوبت (POST) هرگز به‌صورت خودکار تکرار نمی‌شود.
  const attempts = isCatalogRequest ? 2 : 1;
  let response;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      response = await fetchWithTimeout(requestUrl, requestOptions, timeout);
      break;
    } catch (error) {
      const isNetworkOrTimeout =
        error?.name === "TimeoutError" ||
        error?.name === "AbortError" ||
        /failed to fetch|network|load failed/i.test(String(error?.message || ""));

      if (!isCatalogRequest || attempt === attempts || !isNetworkOrTimeout) {
        if (error?.name === "TimeoutError") {
          throw new Error("دریافت فهرست کسب‌وکارها بیش از ۳۰ ثانیه طول کشید. اتصال اینترنت را بررسی و دوباره صفحه را باز کنید.");
        }
        throw error;
      }

      await new Promise(resolve => setTimeout(resolve, 900));
    }
  }

  const data = await response.json();

  if (!response.ok || data.success === false) {
    throw new Error(
      data.message || data.error || `خطای سرور: ${response.status}`
    );
  }

  return data;
}

function publicToday(timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const get = type =>
    parts.find(part => part.type === type)?.value || "";

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function publicToDate(dateText, timeText, timezone) {
  const [year, month, day] = dateText.split("-").map(Number);
  const [hour, minute] = timeText.split(":").map(Number);

  const target = Date.UTC(year, month - 1, day, hour, minute);
  let result = new Date(target);

  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(result);

    const get = type =>
      Number(parts.find(part => part.type === type)?.value || 0);

    const shown = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour"),
      get("minute")
    );

    result = new Date(result.getTime() + target - shown);
  }

  return result;
}

function publicDayNumber(dateText, timezone) {
  const date = publicToDate(dateText, "12:00", timezone);

  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long"
  }).format(date);

  const days = {
    Saturday: "1",
    Sunday: "2",
    Monday: "3",
    Tuesday: "4",
    Wednesday: "5",
    Thursday: "6",
    Friday: "7"
  };

  return days[weekday];
}

async function initPublicBooking() {
  const form = $("publicBookingForm");
  const businessSelect = $("publicBusiness");
  const serviceSelect = $("publicService");
  const dateInput = $("publicDate");
  const timeSelect = $("publicTime");
  const submitButton = $("publicBookingSubmit");

  if (!form || !businessSelect || !serviceSelect ||
      !dateInput || !timeSelect) return;

  publicResetSelect("publicBusiness", "در حال دریافت کسب‌وکارها...");
  publicResetSelect("publicService", "ابتدا کسب‌وکار را انتخاب کنید");
  publicResetSelect("publicTime", "ابتدا تاریخ را انتخاب کنید");

  serviceSelect.disabled = true;
  timeSelect.disabled = true;

  try {
    publicMessage("در حال دریافت فهرست کسب‌وکارها...", true);

    const data = await publicRequest("public-catalog");

    publicBusinesses = Array.isArray(data.businesses)
      ? data.businesses
      : [];

    // خدمات در پاسخ سرور داخل هر کسب‌وکار قرار دارند.
    publicServices = [];

    publicBusinesses.forEach(business => {
      if (Array.isArray(business.services)) {
        business.services.forEach(service => {
          publicServices.push(service);
        });
      }
    });

    publicResetSelect("publicBusiness", "انتخاب کسب‌وکار");

    publicBusinesses.forEach(business => {
      const option = document.createElement("option");
      option.value = business.id;
      option.textContent =
        business.name + (business.city ? " - " + business.city : "");

      businessSelect.appendChild(option);
    });

    if (publicBusinesses.length === 0) {
      publicResetSelect(
        "publicBusiness",
        "کسب‌وکار فعالی یافت نشد"
      );
      publicMessage("در حال حاضر کسب‌وکار فعالی برای رزرو وجود ندارد.");
    } else {
      publicMessage("کسب‌وکار موردنظر را انتخاب کنید.", true);
    }

  } catch (error) {
    console.error("Public catalog error:", error);

    publicResetSelect(
      "publicBusiness",
      "دریافت اطلاعات ناموفق بود"
    );

    publicMessage(
      "خطا در دریافت کسب‌وکارها: " + error.message
    );

    return;
  }

  businessSelect.addEventListener("change", () => {
    publicSelectedBusiness = publicBusinesses.find(
      business => business.id === businessSelect.value
    ) || null;

    publicResetSelect("publicService", "انتخاب خدمت");
    publicResetSelect("publicTime", "ابتدا تاریخ را انتخاب کنید");

    serviceSelect.disabled = true;
    timeSelect.disabled = true;

    if (!publicSelectedBusiness) return;

    const list = publicServices.filter(
      service =>
        service.business_id === publicSelectedBusiness.id
    );

    list.forEach(service => {
      const option = document.createElement("option");
      option.value = service.id;
      option.textContent =
        service.name + " - " +
        faNumber(service.duration_minutes) + " دقیقه";

      serviceSelect.appendChild(option);
    });

    serviceSelect.disabled = list.length === 0;

    const timezone =
      publicSelectedBusiness.timezone || "Asia/Tehran";

    dateInput.min = publicToday(timezone);

    publicMessage(
      list.length
        ? "خدمت موردنظر را انتخاب کنید."
        : "برای این کسب‌وکار خدمتی ثبت نشده است.",
      list.length > 0
    );
  });

  serviceSelect.addEventListener("change", buildPublicTimes);
  dateInput.addEventListener("change", buildPublicTimes);

  
  let publicTimesRequestId = 0;

  async function buildPublicTimes() {
    const requestId = ++publicTimesRequestId;

    publicResetSelect("publicTime", "در حال بررسی ساعت‌های آزاد...");
    timeSelect.disabled = true;

    if (
      !publicSelectedBusiness ||
      !serviceSelect.value ||
      !dateInput.value
    ) return;

    const business = publicSelectedBusiness;
    const timezone = business.timezone || "Asia/Tehran";

    const day = publicDayNumber(dateInput.value, timezone);
    const schedule =
      (business.working_hours || {})[String(day)];

    if (!schedule || schedule.enabled === false) {
      publicResetSelect("publicTime", "این روز تعطیل است");
      publicMessage("این کسب‌وکار در روز انتخاب‌شده تعطیل است.");
      return;
    }

    const service = publicServices.find(
      item => item.id === serviceSelect.value
    );

    if (!service) return;

    const duration = Number(service.duration_minutes || 30);

    const toMinutes = value => {
      const parts = String(value || "00:00").split(":");
      return Number(parts[0]) * 60 + Number(parts[1]);
    };

    let busySlots = [];

    try {
      const query =
        "public-catalog?business_id=" +
        encodeURIComponent(business.id) +
        "&date=" +
        encodeURIComponent(dateInput.value);

      const busyData = await publicRequest(query);

      if (requestId !== publicTimesRequestId) return;

      if (
        !busyData.success ||
        !Array.isArray(busyData.busy_slots)
      ) {
        throw new Error("پاسخ ساعت‌های اشغال‌شده معتبر نیست.");
      }

      busySlots = busyData.busy_slots;

    } catch (error) {
      if (requestId !== publicTimesRequestId) return;

      console.error("Busy slots error:", error);

      publicResetSelect(
        "publicTime",
        "دریافت ساعت‌ها ناموفق بود"
      );

      publicMessage(
        "ساعت‌های آزاد دریافت نشدند. لطفاً دوباره تاریخ را انتخاب کنید."
      );

      return;
    }

    if (requestId !== publicTimesRequestId) return;

    const open = toMinutes(schedule.open);
    const close = toMinutes(schedule.close);

    const breaks = Array.isArray(schedule.breaks)
      ? schedule.breaks
      : [];

    const today = publicToday(timezone);
    const now = new Date();
    let count = 0;

    for (
      let minute = open;
      minute + duration <= close;
      minute += 15
    ) {
      const end = minute + duration;

      const hasBreak = breaks.some(item =>
        minute < toMinutes(item.end) &&
        toMinutes(item.start) < end
      );

      if (hasBreak) continue;

      const hour = String(Math.floor(minute / 60))
        .padStart(2, "0");

      const min = String(minute % 60).padStart(2, "0");
      const time = hour + ":" + min;

      const slotDate = publicToDate(
        dateInput.value,
        time,
        timezone
      );

      if (dateInput.value === today && slotDate <= now) {
        continue;
      }

      const slotEnd = new Date(
        slotDate.getTime() + duration * 60000
      );

      const overlaps = busySlots.some(item => {
        const busyStart = new Date(item.starts_at);

        const busyEnd = new Date(
          busyStart.getTime() +
          Number(item.duration_minutes) * 60000
        );

        return (
          slotDate < busyEnd &&
          busyStart < slotEnd
        );
      });

      if (overlaps) continue;

      const option = document.createElement("option");
      option.value = time;
      option.textContent = time;

      timeSelect.appendChild(option);
      count++;
    }

    timeSelect.disabled = count === 0;

    if (!count) {
      publicResetSelect("publicTime", "ساعت آزادی یافت نشد");
      publicMessage("برای این تاریخ ساعت آزادی پیدا نشد.");
    } else {
      publicMessage(
        "ساعت‌های اشغال‌شده حذف شدند. ساعت دلخواه را انتخاب کنید.",
        true
      );
    }
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (!publicSelectedBusiness ||
        !serviceSelect.value ||
        !dateInput.value ||
        !timeSelect.value) {
      publicMessage("لطفاً همه گزینه‌های ضروری را انتخاب کنید.");
      return;
    }

    const name = $("publicCustomerName").value.trim();
const phoneInput = $("publicCustomerPhone");
const phone = normalizeIranPhone(phoneInput.value);

if (!isValidIranPhone(phone)) {
  publicMessage("شماره موبایل یا تلفن ثابت معتبر وارد کنید.");
  phoneInput.focus();
  return;
}

phoneInput.value = phone;

    if (name.length < 2) {
      publicMessage("نام مشتری باید حداقل دو نویسه باشد.");
      return;
    }

    const timezone =
      publicSelectedBusiness.timezone || "Asia/Tehran";

    const startsAt = publicToDate(
      dateInput.value,
      timeSelect.value,
      timezone
    );

    if (startsAt <= new Date()) {
      publicMessage("این ساعت گذشته است؛ ساعت دیگری انتخاب کنید.");
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "در حال ثبت نوبت...";

    publicMessage("در حال ارسال درخواست...", true);

    try {
      const result = await publicRequest("public-booking", {
        method: "POST",
        body: JSON.stringify({
          business_id: publicSelectedBusiness.id,
          service_id: serviceSelect.value,
          customer_name: name,
          customer_phone: phone,
          starts_at: startsAt.toISOString()
        })
      });

      publicMessage(
        result.message || "نوبت با موفقیت ثبت شد.",
        true
               );
// نمایش رسید دیجیتال نوبت
if (result && result.success && result.booking) {
  const booking = result.booking;
  const receiptDate = new Date(booking.starts_at || startsAt);

  const dateText = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: timezone,
    dateStyle: "full"
  }).format(receiptDate);

  const timeText = new Intl.DateTimeFormat("fa-IR", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit"
  }).format(receiptDate);

  const statusText = {
    waiting: "در انتظار",
     serving: "در حال ارائه خدمت",
    confirmed: "تأیید شده",
    done: "انجام شده",
    cancelled: "لغو شده"
  }[booking.status] || booking.status || "ثبت شده";

  const oldReceipt = document.getElementById("andishaReceipt");
  if (oldReceipt) oldReceipt.remove();

  const receipt = document.createElement("div");
  receipt.id = "andishaReceipt";
  receipt.dir = "rtl";

  receipt.innerHTML = `
    <div class="andisha-receipt-card">
      <div class="andisha-receipt-brand">صف‌یار اندیشا</div>
      <h2>رسید ثبت نوبت</h2>
      <div class="andisha-receipt-number">
        <small>شماره نوبت شما</small>
        <strong id="receiptQueue"></strong>
      </div>
      <div id="receiptDetails"></div>
      <p class="andisha-receipt-thanks">
        از انتخاب شما سپاسگزاریم
      </p>
      <div class="andisha-receipt-actions">
        <button type="button" id="receiptPrint">چاپ / ذخیره PDF</button>
        <button type="button" id="receiptClose">بستن رسید</button>
      </div>
    </div>
  `;

  Object.assign(receipt.style, {
    position: "fixed",
    inset: "0",
    zIndex: "99999",
    background: "rgba(10,25,50,.72)",
    display: "grid",
    placeItems: "center",
    padding: "16px",
    overflowY: "auto"
  });

  const card = receipt.querySelector(".andisha-receipt-card");

  Object.assign(card.style, {
    background: "#fff",
    color: "#17243a",
    width: "100%",
    maxWidth: "430px",
    padding: "24px",
    borderRadius: "20px",
    boxShadow: "0 15px 50px #0003",
    textAlign: "center",
    fontFamily: "Vazirmatn,Tahoma,sans-serif"
  });

  receipt.querySelector(".andisha-receipt-brand").style.cssText =
    "color:#2458a6;font-weight:900;font-size:20px";

  receipt.querySelector("h2").style.cssText =
    "margin:8px 0 18px;font-size:19px";

  const queue = receipt.querySelector("#receiptQueue");
  queue.textContent = result.queue_label ||
    faNumber(booking.queue_number || "");

  queue.parentElement.style.cssText =
    "background:#102a56;color:white;padding:16px;border-radius:14px;margin-bottom:18px";

  queue.style.cssText =
    "display:block;font-size:38px;color:#d8b66a;line-height:1.5";

  const details = receipt.querySelector("#receiptDetails");

  const addReceiptRow = (label, value) => {
    const row = document.createElement("div");
    row.style.cssText =
      "display:flex;justify-content:space-between;gap:12px;padding:9px 2px;border-bottom:1px solid #e6ebf2;text-align:right";

    const title = document.createElement("span");
    title.textContent = label;
    title.style.color = "#718096";

    const content = document.createElement("strong");
    content.textContent = String(value ?? "—");

    row.append(title, content);
    details.appendChild(row);
  };

  addReceiptRow("نام مشتری", name);
  addReceiptRow("کسب‌وکار", result.business_name || publicSelectedBusiness.name);
  addReceiptRow("خدمت", result.service_name || "—");
  addReceiptRow("تاریخ", dateText);
  addReceiptRow("ساعت", timeText);
  addReceiptRow("مدت خدمت", faNumber(booking.duration_minutes) + " دقیقه");
  addReceiptRow("وضعیت", statusText);

  receipt.querySelector(".andisha-receipt-thanks").style.cssText =
    "margin:18px 0;color:#718096;font-size:13px";

  const actions = receipt.querySelector(".andisha-receipt-actions");
  actions.style.cssText =
    "display:flex;gap:10px;margin-top:16px";

  const printButton = receipt.querySelector("#receiptPrint");
  printButton.textContent = "چاپ / ذخیره PDF";
  printButton.style.cssText =
    "flex:1;background:#2458a6;color:white;border:0;border-radius:10px;padding:12px;font-family:inherit";

  const closeButton = receipt.querySelector("#receiptClose");
  closeButton.style.cssText =
    "flex:1;background:#eef3fa;color:#102a56;border:0;border-radius:10px;padding:12px;font-family:inherit";

    let printStyle = document.getElementById("andishaReceiptPrintStyle");

  if (!printStyle) {
    printStyle = document.createElement("style");
    printStyle.id = "andishaReceiptPrintStyle";

    printStyle.textContent = `
      @page {
        size: A4;
        margin: 12mm;
      }

      @media print {
        html, body {
          height: auto !important;
          min-height: 0 !important;
          overflow: hidden !important;
          margin: 0 !important;
          padding: 0 !important;
        }

        body > *:not(#andishaReceipt) {
          display: none !important;
        }

        #andishaReceipt {
          position: static !important;
          display: block !important;
          width: 100% !important;
          height: auto !important;
          min-height: 0 !important;
          inset: auto !important;
          padding: 0 !important;
          margin: 0 !important;
          overflow: visible !important;
          background: white !important;
        }

        #andishaReceipt,
        #andishaReceipt * {
          visibility: visible !important;
        }

        #andishaReceipt .andisha-receipt-card {
          width: 100% !important;
          max-width: 100% !important;
          margin: 0 auto !important;
          padding: 18px !important;
          box-shadow: none !important;
          border: 1px solid #ddd !important;
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }

        #andishaReceipt .andisha-receipt-actions {
          display: none !important;
        }
      }
    `;

    document.head.appendChild(printStyle);
  }
  
  printButton.addEventListener("click", () => {
    window.print();
  });

  closeButton.addEventListener("click", () => {
    receipt.remove();
  });

  receipt.addEventListener("click", event => {
    if (event.target === receipt) receipt.remove();
  });

  document.body.appendChild(receipt);
}

      form.reset();
      publicSelectedBusiness = null;

      publicResetSelect(
        "publicService",
        "ابتدا کسب‌وکار را انتخاب کنید"
      );

      publicResetSelect(
        "publicTime",
        "ابتدا تاریخ را انتخاب کنید"
      );

      serviceSelect.disabled = true;
      timeSelect.disabled = true;

    } catch (error) {
      console.error("Public booking error:", error);

      publicMessage(
        "ثبت نوبت ناموفق بود: " + error.message
      );

    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "ثبت درخواست نوبت";
    }
  });
}

/* ---------- پایان موتور رزرو عمومی ---------- */

 
/* ---------- پیگیری عمومی نوبت مشتریان ---------- */

async function initPublicBookingLookup() {
  const form = $("publicLookupForm");
  const phoneInput = $("lookupCustomerPhone");
  const queueInput = $("lookupQueueNumber");
  const submitButton = $("publicLookupSubmit");
  const message = $("publicLookupMessage");
  const resultHost = $("publicLookupResult");

  if (!form || !phoneInput || !queueInput ||
      !submitButton || !message || !resultHost) return;

  form.addEventListener("submit", async event => {
      
    event.preventDefault();

    const phone = normalizeIranPhone(phoneInput.value);
    const queueNumber = queueInput.value.trim();

    if (!isValidIranPhone(phone)) {
      message.textContent =
        "شماره موبایل یا تلفن ثابت معتبر وارد کنید.";
      message.style.color = "#c34242";
      resultHost.classList.add("hidden");
      return;
    }

    phoneInput.value = phone;

    if (!queueNumber) {
      message.textContent = "شماره نوبت را وارد کنید.";
      message.style.color = "#c34242";
      resultHost.classList.add("hidden");
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "در حال بررسی...";
    message.textContent = "در حال دریافت اطلاعات نوبت...";
    message.style.color = "#2458a6";
    resultHost.classList.add("hidden");
    resultHost.replaceChildren();

    try {
      const data = await publicRequest("public-booking-lookup", {
        method: "POST",
        body: JSON.stringify({
          customer_phone: phone,
          queue_number: queueNumber
        })
      });

      if (!data.found || !Array.isArray(data.bookings) ||
          data.bookings.length === 0) {
        message.textContent =
          data.message || "نوبتی با این مشخصات پیدا نشد.";
        message.style.color = "#c34242";
        return;
      }

      const statusClass = {
        waiting: "waiting",
        serving: "serving",
        done: "done",
        cancelled: "cancelled"
      };

      resultHost.innerHTML = data.bookings.map(item => {
        let dateText = "—";

        if (item.starts_at) {
          const date = new Date(item.starts_at);

          if (!Number.isNaN(date.getTime())) {
            dateText = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
              dateStyle: "full",
              timeStyle: "short",
              timeZone: "Asia/Tehran"
            }).format(date);
          }
        }

        const queueText = faNumber(
          String(item.queue_number ?? queueNumber).padStart(3, "0")
        );

        return `
          <article class="booking-card">
            <div>
              <b>نوبت ${escapeHtml(queueText)}</b>
              <small>
                کسب‌وکار: ${escapeHtml(item.business_name || "—")}<br>
                خدمت: ${escapeHtml(item.service_name || "—")}<br>
                تاریخ و ساعت: ${escapeHtml(dateText)}
              </small>
            </div>
            <div class="booking-actions">
              <span class="status ${statusClass[item.status] || ""}">
                ${escapeHtml(item.status_label || "نامشخص")}
              </span>
            </div>
          </article>
        `;
      }).join("");

      resultHost.classList.remove("hidden");
      message.textContent = "اطلاعات نوبت شما پیدا شد.";
      message.style.color = "#198754";

    } catch (error) {
      console.error("Public booking lookup error:", error);
      message.textContent =
        "پیگیری انجام نشد: " + (error.message || "خطای نامشخص");
      message.style.color = "#c34242";

    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "پیگیری نوبت";
    }
  });
}

/* ---------- پایان پیگیری عمومی نوبت مشتریان ---------- */

/* ---------- ورود و اتصال حساب با ایتا ---------- */

async function initEitaaLogin(eitaaWebApp) {
  const button = $("eitaaLoginBtn");
  if (!button) return;
   
button.textContent = "ورود / اتصال حساب با ایتا";
  const initData = eitaaWebApp?.initData;

  if (!initData) {
  button.classList.remove("hidden");
  button.disabled = false;

  const version = eitaaWebApp?.version || "نامشخص";
  const platform = eitaaWebApp?.platform || "نامشخص";

  button.textContent = "بررسی اتصال ایتا";

  button.onclick = () => {
  toast(
    `داده ورود ایتا دریافت نشده است. نسخه: ${version} | محیط: ${platform} | initData: خالی`
  );
};

  return;
}
  button.classList.remove("hidden");

  const runEitaaLogin = async () => {
    button.disabled = true;
    setMessage("در حال اتصال امن به ایتا…", true);

    try {
      const { data: sessionData, error: sessionError } =
        await supabaseClient.auth.getSession();

      if (sessionError) throw sessionError;

      const accessToken = sessionData.session?.access_token;

      const headers = {
        "Content-Type": "application/json",
        "apikey": SUPABASE_ANON_KEY
      };

      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const response = await fetchWithTimeout(
        `${SUPABASE_URL}/functions/v1/eitaa-session`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ initData })
        },
        15000
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (
          response.status === 404 ||
          result.mode === "not_linked"
        ) {
          throw new Error(
            "ابتدا با ایمیل و گذرواژه وارد حساب قبلی شوید؛ سپس دوباره اتصال ایتا را بزنید."
          );
        }

        throw new Error(
          result.error || result.message || "اتصال به ایتا ناموفق بود."
        );
      }

      if (result.mode === "linked") {
        setMessage("حساب ایتای شما با حساب صف‌یار متصل شد.", true);
        toast("اتصال ایتا موفق بود.");
        return;
      }

      if (result.mode === "login") {
        if (!result.token_hash || !result.type) {
          throw new Error("اطلاعات ورود ایتا ناقص است.");
        }

        const { data, error } =
          await supabaseClient.auth.verifyOtp({
            token_hash: result.token_hash,
            type: result.type
          });

        if (error) throw error;

        if (!data.user) {
          throw new Error("ورود انجام نشد؛ دوباره تلاش کنید.");
        }

        showApp(data.user);
        await loadBusinesses();

        setMessage("ورود با حساب ایتا موفق بود.", true);
        toast("خوش آمدید.");
        return;
      }

      throw new Error("پاسخ سرور قابل شناسایی نیست.");

    } catch (error) {
      console.error("Eitaa login error:", error);
      toast(
  friendlyError(error, error.message || "ورود با ایتا ناموفق بود.")
);
    } finally {
      button.disabled = false;
    }
    };
   button.onclick = runEitaaLogin;
await runEitaaLogin();
}

/* ---------- پایان ورود و اتصال ایتا ---------- */


/* ---------- شروع برنامه ---------- */

async function init() {
  if (initializing) return;
  initializing = true;

  try {
    // اعلام آماده بودن برنامک به ایتا
    const eitaaWebApp =
  window.Eitaa?.WebApp ||
  window.EitaaWebApp ||
  window.Telegram?.WebApp;

console.log("Eitaa SDK check:", {
  Eitaa: !!window.Eitaa,
  EitaaWebApp: !!window.EitaaWebApp,
  Telegram: !!window.Telegram,
  WebApp: !!eitaaWebApp,
  initData: !!eitaaWebApp?.initData,
  initDataLength: eitaaWebApp?.initData?.length || 0
});

    if (
      eitaaWebApp &&
      typeof eitaaWebApp.ready === "function"
    ) {
      eitaaWebApp.ready();
    }

    await initPublicBooking();
    await initPublicBookingLookup();

    const connected = await testConnection();
    if (!connected) return;
    await initEitaaLogin(eitaaWebApp);
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;

    if (data.session) {
      showApp(data.session.user);
      await loadBusinesses();
    } else {
      stopBookingsRealtime();
      showAuth();
    }

    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;

      if (session) {
        showApp(session.user);
        setTimeout(() => loadBusinesses(), 0);
      } else {
         stopBookingsRealtime();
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

/* ---------- پایان راه‌اندازی برنامه ---------- */


/* ---------- تنظیم نمایش عمومی کسب‌وکار ---------- */

function renderPublicBookingSetting(business) {
  const workspace = $("businessWorkspace");
  if (!workspace || !business) return;

  let panel = $("publicBookingSettings");

  if (!panel) {
    panel = document.createElement("section");
    panel.id = "publicBookingSettings";
    panel.style.cssText =
      "padding:16px;margin:16px 0;border:1px solid #d8e2f0;border-radius:14px;background:#f7faff";

    const heading = workspace.querySelector(":scope > .section-heading");

    if (heading) {
      heading.insertAdjacentElement("afterend", panel);
    } else {
      workspace.prepend(panel);
    }
  }

  panel.innerHTML = `
    <h3>نمایش عمومی و رزرو آنلاین</h3>

    <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
      <input
        id="publicBookingEnabled"
        type="checkbox"
        style="width:20px;height:20px"
      >
      <strong>فعال‌سازی رزرو عمومی</strong>
    </label>

    <p id="publicBookingStatus" class="muted small">
      وضعیت رزرو عمومی
    </p>
  `;

  const checkbox = $("publicBookingEnabled");
  const status = $("publicBookingStatus");

  checkbox.checked = business.public_booking_enabled === true;

  status.textContent = checkbox.checked
    ? "رزرو عمومی فعال است."
    : "رزرو عمومی غیرفعال است.";

  checkbox.addEventListener("change", async () => {
    const enabled = checkbox.checked;
    checkbox.disabled = true;
    status.textContent = "در حال ذخیره...";

    try {
      if (!currentUser || !supabaseClient) {
        throw new Error("لطفاً دوباره وارد حساب کاربری شوید.");
      }

      const { data, error } = await supabaseClient
        .from("businesses")
        .update({ public_booking_enabled: enabled })
        .eq("id", business.id)
        .eq("owner_id", currentUser.id)
        .select("*")
        .single();

      if (error) throw error;

      selectedBusiness = data;

      businesses = businesses.map(item =>
        item.id === data.id ? data : item
      );

      status.textContent = enabled
        ? "رزرو عمومی فعال شد."
        : "رزرو عمومی غیرفعال شد.";

      renderBusinesses();
      toast("تنظیمات رزرو عمومی ذخیره شد.");

    } catch (error) {
      checkbox.checked = !enabled;
      status.textContent = "ذخیره انجام نشد؛ دوباره تلاش کنید.";
      showError(error, "ذخیره تنظیمات ناموفق بود");

    } finally {
      checkbox.disabled = false;
    }
  });
}

/* ---------- پایان تنظیم نمایش عمومی ---------- */
function hideEitaaBackButton() {
  const backButton = window.Eitaa?.WebApp?.BackButton;
  if (backButton && typeof backButton.hide === "function") {
    backButton.hide();
  }
}

function returnToBusinessList() {
  stopBookingsRealtime();
  selectedBusiness = null;
  services = [];
  bookings = [];

  $("businessWorkspace")?.classList.add("hidden");
  renderBusinesses();
  hideEitaaBackButton();
}

function setupEitaaBackButton() {
  const backButton = window.Eitaa?.WebApp?.BackButton;

  if (!backButton || typeof backButton.show !== "function") return;

  if (!eitaaBackButtonBound) {
    eitaaBackButtonHandler = () => {
      const workspace = $("businessWorkspace");

      if (workspace && !workspace.classList.contains("hidden")) {
        returnToBusinessList();
      }
    };

    backButton.onClick(eitaaBackButtonHandler);
    eitaaBackButtonBound = true;
  }

  if (!$("businessWorkspace")?.classList.contains("hidden")) {
    backButton.show();
  } else {
    backButton.hide();
  }
}
