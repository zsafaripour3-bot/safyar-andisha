
/* =====================================================
   صف‌یار اندیشا | نسخه چندکاربره تشخیصی
   طراحی و توسعه: زهرا صفری‌پور
   zahra.safaripour

   کلید مجاز: sb_publishable_ یا anon
   هرگز service_role یا sb_secret استفاده نکنید.
===================================================== */

const SUPABASE_URL = "https://gewejsaakoyrolsbssxz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EgWBSDHJ0vHddLfg9grR9g_cCFrXJ5e";

alert("فایل app.js اجرا شد");
const $ = id => document.getElementById(id);

let supabase = null;
let activeTab = "login";
let selectedBusiness = null;
let businesses = [];
let services = [];
let bookings = [];
let initializing = false;

const configured =
  SUPABASE_URL.startsWith("https://") &&
  (
    SUPABASE_ANON_KEY.startsWith("sb_publishable_") ||
    SUPABASE_ANON_KEY.startsWith("eyJ")
  ) &&
  SUPABASE_ANON_KEY.length > 30;

// ---------- ابزارهای عمومی ----------

function toast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3000);
}

function faNumber(value) {
  return new Intl.NumberFormat("fa-IR").format(value || 0);
}

function setMessage(message, good = false) {
  const el = $("authMessage");
  if (!el) return;
  el.textContent = message;
  el.style.color = good ? "#198754" : "#c34242";
}

function setConnection(message, online = false) {
  const el = $("connection");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("online", online);
  el.classList.toggle("offline", !online);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function categoryName(value) {
  return ({
    beauty: "سالن زیبایی",
    auto: "تعمیرگاه و خدمات خودرو",
    consulting: "مرکز مشاوره",
    services: "سایر خدمات"
  })[value] || "خدمات";
}

function showError(error, prefix = "خطا") {
  console.error(prefix, error);
  toast(prefix + ": " + (error?.message || "خطای نامشخص"));
}

// ---------- تشخیص و آزمایش اتصال ----------

async function testConnection() {
  if (!configured) {
    setConnection("کلید عمومی نامعتبر است", false);
    setMessage("کلید عمومی در app.js را بررسی کنید.");
    return false;
  }

  if (!window.supabase?.createClient) {
    setConnection("کتابخانه Supabase بارگذاری نشد", false);
    setMessage("اینترنت یا بارگذاری کتابخانه Supabase را بررسی کنید.");
    return false;
  }

  try {
    supabase = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY
    );

    setConnection("در حال آزمایش اتصال...", false);

    // درخواست واقعی و فقط‌خواندنی به جدول
    const { error } = await supabase
      .from("businesses")
      .select("id")
      .limit(1);

    if (error) {
      console.error("Supabase test error:", error);

      if (error.code === "42P01" || error.code === "PGRST205") {
        setConnection("جدول businesses پیدا نشد", false);
        setMessage("جدول businesses یا دسترسی به آن را بررسی کنید.");
      } else if (error.code === "42501" || error.code === "PGRST301") {
        setConnection("خطای دسترسی پایگاه داده", false);
        setMessage("سیاست‌های RLS یا مجوزهای جدول businesses را بررسی کنید.");
      } else {
        setConnection("خطا در ارتباط با پایگاه داده", false);
        setMessage(error.message || "درخواست Supabase ناموفق بود.");
      }

      return false;
    }

    setConnection("اتصال به Supabase برقرار است", true);
    $("setupNotice").classList.add("hidden");
    return true;

  } catch (error) {
    console.error("Connection error:", error);
    setConnection("خطای شبکه یا راه‌اندازی", false);
    setMessage(error.message || "ارتباط با Supabase ناموفق بود.");
    return false;
  }
}

// ---------- ورود و ثبت‌نام ----------

function setTab(tab) {
  activeTab = tab;

  document.querySelectorAll(".tab").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });

  $("nameField")?.classList.toggle("hidden", tab !== "signup");

  $("authSubmit").textContent =
    tab === "signup" ? "ساخت حساب" : "ورود به حساب";

  $("password").autocomplete =
    tab === "signup" ? "new-password" : "current-password";

  setMessage("");
}

document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => setTab(button.dataset.tab));
});

function showApp(user) {
  $("authSection").classList.add("hidden");
  $("appSection").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");

  $("userEmail").textContent = user.email || "کاربر صف‌یار";

  const name = user.user_metadata?.full_name || "";
  $("welcomeTitle").textContent =
    "خوش آمدید" + (name ? "، " + name : "");
}

function showAuth() {
  $("authSection").classList.remove("hidden");
  $("appSection").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
  $("businessWorkspace").classList.add("hidden");
}

// ---------- راه‌اندازی ----------

async function init() {
  if (initializing) return;
  initializing = true;

  try {
    const connected = await testConnection();

    if (!connected) {
      $("authSubmit").disabled = true;
      $("setupNotice").classList.remove("hidden");
      return;
    }

    $("authSubmit").disabled = false;

    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;

    if (data.session) {
      showApp(data.session.user);
      await loadBusinesses();
    } else {
      showAuth();
    }

    supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        showApp(session.user);
        loadBusinesses().catch(error =>
          showError(error, "دریافت اطلاعات ناموفق بود")
        );
      } else {
        showAuth();
      }
    });

  } catch (error) {
    console.error(error);
    setConnection("خطا در راه‌اندازی برنامه", false);
    setMessage(error.message || "راه‌اندازی برنامه ناموفق بود.");
  } finally {
    initializing = false;
  }
}

// ---------- فرم ورود ----------

$("authForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!supabase) {
    setMessage("اتصال Supabase برقرار نیست.");
    return;
  }

  const email = $("email").value.trim();
  const password = $("password").value;

  $("authSubmit").disabled = true;
  setMessage("در حال بررسی اطلاعات...", true);

  try {
    if (activeTab === "signup") {
      const fullName = $("fullName").value.trim();

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName }
        }
      });

      if (error) throw error;

      if (data.session && data.user) {
        showApp(data.user);
        await loadBusinesses();
        setMessage("حساب شما با موفقیت ساخته شد.", true);
      } else {
        setMessage(
          "حساب ایجاد شد؛ ایمیل خود را برای تأیید بررسی کنید.",
          true
        );
      }

    } else {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email,
          password
        });

      if (error) throw error;

      showApp(data.user);
      await loadBusinesses();
      setMessage("ورود موفقیت‌آمیز بود.", true);
    }

  } catch (error) {
    setMessage(error.message || "ورود یا ثبت‌نام ناموفق بود.");
    console.error(error);
  } finally {
    $("authSubmit").disabled = false;
  }
});

// ---------- خروج ----------

$("logoutBtn").addEventListener("click", async () => {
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
  toast("از حساب خارج شدید.");
});

// ---------- کسب‌وکارها ----------

async function loadBusinesses() {
  if (!supabase) return;

  const { data, error } = await supabase
    .from("businesses")
    .select("*")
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
      $("businessWorkspace").classList.add("hidden");
    }
  }
}

function renderBusinesses() {
  const host = $("businessList");

  if (!businesses.length) {
    host.innerHTML =
      '<p class="muted">هنوز کسب‌وکاری نساخته‌اید. از گزینه ثبت کسب‌وکار جدید شروع کنید.</p>';
    return;
  }

  host.innerHTML = businesses.map(business => `
    <div class="business-card ${
      selectedBusiness?.id === business.id ? "selected" : ""
    }" data-id="${escapeHtml(business.id)}">
      <div>
        <b>${escapeHtml(business.name)}</b>
        <small>
          ${categoryName(business.category)} ·
          ${escapeHtml(business.city || "شهر ثبت نشده")}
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

      if (business) selectBusiness(business);
    });
  });
}

$("businessForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!supabase) return;

  try {
    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError) throw userError;
    if (!userData.user) throw new Error("ابتدا وارد حساب شوید.");

    const name = $("businessName").value.trim();
    const category = $("businessCategory").value;

    const slug =
      (name.toLowerCase()
        .replace(/[\s‌]+/g, "-")
        .replace(/[^\u0600-\u06FFa-z0-9-]/g, "")
        .slice(0, 55) || "business") +
      "-" +
      Math.random().toString(36).slice(2, 7);

    const { data, error } = await supabase
      .from("businesses")
      .insert({
        owner_id: userData.user.id,
        name,
        category,
        city: $("businessCity").value.trim(),
        description: $("businessDescription").value.trim(),
        slug
      })
      .select()
      .single();

    if (error) throw error;

    $("businessForm").reset();
    toast("صفحه کسب‌وکار ساخته شد.");

    await loadBusinesses();
    await selectBusiness(data);

  } catch (error) {
    showError(error, "ثبت کسب‌وکار ناموفق بود");
  }
});

// ---------- انتخاب کسب‌وکار ----------

async function selectBusiness(business) {
  if (!business) return;

  selectedBusiness = business;

  $("businessWorkspace").classList.remove("hidden");
  $("selectedBusinessTitle").textContent = business.name;
  $("businessCategoryBadge").textContent =
    categoryName(business.category);

  renderBusinesses();

  await Promise.all([
    loadServices(),
    loadBookings()
  ]);
}

// ---------- خدمات ----------

async function loadServices() {
  if (!selectedBusiness) return;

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
  $("serviceList").innerHTML = services.length
    ? services.map(service => `
      <div class="list-item">
        <div>
          <b>${escapeHtml(service.name)}</b>
          <small>
            ${faNumber(service.duration_minutes)} دقیقه ·
            ${faNumber(service.price_toman)} تومان
          </small>
        </div>
        <button class="btn btn-ghost"
          data-service="${escapeHtml(service.id)}">حذف</button>
      </div>
    `).join("")
    : '<p class="muted">هنوز خدمتی ثبت نشده است.</p>';

  $("bookingService").innerHTML = services.length
    ? '<option value="">انتخاب خدمت</option>' +
      services.map(service => `
        <option value="${escapeHtml(service.id)}">
          ${escapeHtml(service.name)}
          (${faNumber(service.duration_minutes)} دقیقه)
        </option>
      `).join("")
    : '<option value="">ابتدا خدمت بسازید</option>';

  $("serviceList").querySelectorAll("[data-service]").forEach(button => {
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

$("serviceForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!selectedBusiness) return;

  try {
    const payload = {
      business_id: selectedBusiness.id,
      name: $("serviceName").value.trim(),
      duration_minutes: Number($("serviceDuration").value),
      price_toman: Number($("servicePrice").value || 0)
    };

    const { error } = await supabase
      .from("services")
      .insert(payload);

    if (error) throw error;

    $("serviceForm").reset();
    $("serviceDuration").value = 30;
    $("servicePrice").value = 0;

    toast("خدمت ثبت شد.");
    await loadServices();

  } catch (error) {
    showError(error, "ثبت خدمت ناموفق بود");
  }
});

// ---------- نوبت‌ها ----------

$("bookingForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!selectedBusiness) return;

  try {
    const service = services.find(
      item => item.id === $("bookingService").value
    );

    if (!service) {
      toast("ابتدا یک خدمت انتخاب کنید.");
      return;
    }

    const startsAt = new Date($("bookingTime").value);

    if (
      Number.isNaN(startsAt.getTime()) ||
      startsAt <= new Date()
    ) {
      toast("تاریخ و ساعت معتبر و آینده انتخاب کنید.");
      return;
    }

    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError) throw userError;
    if (!userData.user) throw new Error("ابتدا وارد حساب شوید.");

    const { error } = await supabase
      .from("bookings")
      .insert({
        business_id: selectedBusiness.id,
        service_id: service.id,
        customer_id: userData.user.id,
        customer_name: $("customerName").value.trim(),
        customer_phone:
          $("customerPhone").value.trim() || null,
        starts_at: startsAt.toISOString(),
        duration_minutes: service.duration_minutes,
        status: "waiting"
      });

    if (error) throw error;

    $("bookingForm").reset();

    toast("نوبت ثبت شد.");
    await loadBookings();

  } catch (error) {
    showError(error, "ثبت نوبت ناموفق بود");
  }
});

async function loadBookings() {
  if (!selectedBusiness) return;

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

function renderBookings() {
  const today = new Date();
  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const todayItems = bookings.filter(booking => {
    const date = new Date(booking.starts_at);
    return date >= start && date < end;
  });

  $("statToday").textContent = faNumber(todayItems.length);

  $("statWaiting").textContent = faNumber(
    bookings.filter(b => b.status === "waiting").length
  );

  $("statDone").textContent = faNumber(
    bookings.filter(b => b.status === "done").length
  );

  const host = $("bookingList");

  if (!bookings.length) {
    host.innerHTML =
      '<p class="muted">هنوز نوبتی ثبت نشده است.</p>';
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
          ${escapeHtml(booking.customer_name)} ·
          ${escapeHtml(booking.services?.name || "خدمت")}
        </b>
        <small>
          ${new Date(booking.starts_at).toLocaleString("fa-IR", {
            dateStyle: "medium",
            timeStyle: "short"
          })}
          ·
          ${escapeHtml(booking.customer_phone || "بدون شماره تماس")}
        </small>
      </div>

      <div class="booking-actions">
        <span class="status ${escapeHtml(booking.status)}">
          ${statusLabel[booking.status] || "نامشخص"}
        </span>

        ${
          booking.status === "waiting"
          ? `<button class="btn btn-ghost"
              data-status="serving"
              data-id="${escapeHtml(booking.id)}">فراخوانی</button>`
          : ""
        }

        ${
          booking.status === "serving"
          ? `<button class="btn btn-primary"
              data-status="done"
              data-id="${escapeHtml(booking.id)}">پایان خدمت</button>`
          : ""
        }

        ${
          !["done", "cancelled"].includes(booking.status)
          ? `<button class="btn btn-ghost"
              data-status="cancelled"
              data-id="${escapeHtml(booking.id)}">لغو</button>`
          : ""
        }
      </div>
    </article>
  `).join("");

  host.querySelectorAll("[data-status]").forEach(button => {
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

// ---------- تازه‌سازی ----------

$("refreshBtn").addEventListener("click", async () => {
  if (!selectedBusiness) return;

  await Promise.all([
    loadBookings(),
    loadServices()
  ]);

  toast("اطلاعات به‌روزرسانی شد.");
});

// ---------- شروع برنامه ----------

init();
