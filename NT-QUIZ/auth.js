// NT QUIZ — Telegram Mini App registration.
// The Telegram initData is verified on the Supabase Edge Function.
// Never trust initDataUnsafe for authentication and never expose bot/service keys here.
const SUPABASE_URL = "https://kuzdabpjjqortwwovmgq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_M5a4uEAeDvgbd-sw47AnJw_QPYAS2Kw";
const TELEGRAM_AUTH_FUNCTION = "telegram-auth";

const statusEl = document.getElementById("status");
const loginButton = document.getElementById("telegramLoginBtn");
const telegramApp = window.Telegram?.WebApp;

function showStatus(text, type = "") {
  statusEl.textContent = text;
  statusEl.className = "auth-status " + type;
}

if (telegramApp) {
  telegramApp.ready();
  telegramApp.expand();
}

if (!telegramApp || !telegramApp.initData) {
  loginButton.disabled = true;
  showStatus("Bu sahifa Telegram Mini App ichida ochilmagan. @NTQuizProBot botiga qayting va Menu → NT QUIZ tugmasi orqali oching.", "error");
} else {
  showStatus("Telegram akkauntingizni tasdiqlashga tayyor. Davom etish tugmasini bosing.");
}

loginButton.addEventListener("click", async () => {
  const initData = telegramApp?.initData;
  if (!initData) {
    showStatus("Telegram tasdiqlash ma’lumoti topilmadi. Mini App’ni bot menyusidan qayta oching.", "error");
    return;
  }

  loginButton.disabled = true;
  showStatus("Telegram akkauntingiz tekshirilmoqda…");

  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/${TELEGRAM_AUTH_FUNCTION}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_PUBLISHABLE_KEY
      },
      body: JSON.stringify({ initData })
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok || !result.user) {
      throw new Error(result.error || "Telegram orqali ro‘yxatdan o‘tish amalga oshmadi. Server sozlamalarini tekshiring.");
    }

    // This is a display cache only. Server-side actions must verify fresh Telegram initData again.
    sessionStorage.setItem("ntQuizTelegramUser", JSON.stringify(result.user));
    showStatus("Muvaffaqiyatli ro‘yxatdan o‘tdingiz! Profil ochilmoqda…", "ok");

    if (telegramApp.HapticFeedback) telegramApp.HapticFeedback.notificationOccurred("success");
    window.location.assign("profile.html");
  } catch (error) {
    console.error("Telegram registration error:", error);
    showStatus(error.message || "Ulanishda xatolik yuz berdi. Keyinroq qayta urinib ko‘ring.", "error");
    loginButton.disabled = false;
  }
});
