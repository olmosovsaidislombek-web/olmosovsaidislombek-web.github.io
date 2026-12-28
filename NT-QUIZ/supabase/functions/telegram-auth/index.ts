// Supabase Edge Function: telegram-auth
// Verifies Telegram Mini App initData, then upserts the verified user.
// Required Edge Function secrets:
//   TELEGRAM_BOT_TOKEN
//   SUPABASE_SERVICE_ROLE_KEY
// SUPABASE_URL is provided by Supabase automatically.
// Deploy with JWT verification disabled; this function validates Telegram HMAC itself.

const encoder = new TextEncoder();
const ALLOWED_ORIGINS = new Set([
  "https://olmosovsaidislombek-web.github.io",
  "https://ntquiz.uz"
]);

function corsHeaders(origin: string | null) {
  const allowedOrigin = origin && ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://olmosovsaidislombek-web.github.io";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}

async function hmacSha256(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
  return new Uint8Array(signature);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyTelegramInitData(initData: string, botToken: string) {
  if (!initData || initData.length > 10000) throw new Error("Telegram tasdiqlash ma’lumoti mavjud emas.");

  const params = new URLSearchParams(initData);
  const suppliedHash = params.get("hash");
  if (!suppliedHash || !/^[a-f0-9]{64}$/i.test(suppliedHash)) {
    throw new Error("Telegram imzosi topilmadi yoki noto‘g‘ri.");
  }

  const entries = Array.from(params.entries());
  const uniqueKeys = new Set<string>();
  for (const [key] of entries) {
    if (uniqueKeys.has(key)) throw new Error("Telegram ma’lumotida takrorlangan maydon bor.");
    uniqueKeys.add(key);
  }

  const dataCheckString = entries
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  // Telegram's bot-token validation: HMAC key "WebAppData", message is the bot token.
  const secretKey = await hmacSha256(encoder.encode(botToken), "WebAppData");
  const calculatedHash = toHex(await hmacSha256(secretKey, dataCheckString));
  if (!safeEqualHex(calculatedHash.toLowerCase(), suppliedHash.toLowerCase())) {
    throw new Error("Telegram imzosi tasdiqlanmadi. Bot tokeni va Mini App sozlamasini tekshiring.");
  }

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate <= 0 || authDate > now + 60 || now - authDate > 86400) {
    throw new Error("Telegram tasdiqlash ma’lumoti eskirgan. Mini App’ni yopib, botdan qayta oching.");
  }

  const userValue = params.get("user");
  if (!userValue) throw new Error("Telegram foydalanuvchi ma’lumoti kelmadi.");

  let user: Record<string, unknown>;
  try {
    user = JSON.parse(userValue);
  } catch {
    throw new Error("Telegram foydalanuvchi ma’lumoti noto‘g‘ri formatda.");
  }

  if (
    typeof user.id !== "number" ||
    !Number.isSafeInteger(user.id) ||
    user.id <= 0 ||
    typeof user.first_name !== "string" ||
    user.first_name.trim().length === 0
  ) {
    throw new Error("Telegram foydalanuvchi ma’lumoti to‘liq emas.");
  }

  return {
    telegram_id: user.id,
    first_name: user.first_name.slice(0, 128),
    last_name: typeof user.last_name === "string" ? user.last_name.slice(0, 128) : null,
    username: typeof user.username === "string" ? user.username.slice(0, 64) : null,
    language_code: typeof user.language_code === "string" ? user.language_code.slice(0, 16) : null,
    is_premium: user.is_premium === true,
    last_seen_at: new Date().toISOString()
  };
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  const cors = corsHeaders(origin);

  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return new Response(JSON.stringify({ ok: false, error: "Bu manzildan so‘rovga ruxsat berilmagan." }), {
      status: 403,
      headers: { ...cors, "Content-Type": "application/json" }
    });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Faqat POST so‘rovi qabul qilinadi." }), {
      status: 405,
      headers: { ...cors, "Content-Type": "application/json" }
    });
  }

  try {
    const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    let serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    // Prefer the current Supabase secret-key environment map; fall back to the legacy service-role variable.
    if (secretKeysRaw) {
      const secretKeys = JSON.parse(secretKeysRaw);
      serviceRoleKey = secretKeys.default || serviceRoleKey;
    }

    if (!botToken || !supabaseUrl || !serviceRoleKey) {
      throw new Error("Server sozlamalari to‘liq emas: TELEGRAM_BOT_TOKEN yoki SUPABASE_SERVICE_ROLE_KEY secretini tekshiring.");
    }

    const body = await request.json();
    const initData = typeof body?.initData === "string" ? body.initData : "";
    const user = await verifyTelegramInitData(initData, botToken);

    const dbHeaders: Record<string, string> = {
      "apikey": serviceRoleKey,
      "Content-Type": "application/json",
      "Prefer": "resolution=merge-duplicates,return=representation"
    };
    // Legacy service_role values are JWTs and need Authorization.
    // Modern sb_secret_* keys must be sent only as apikey, not as Bearer JWTs.
    if (!serviceRoleKey.startsWith("sb_secret_")) {
      dbHeaders["Authorization"] = `Bearer ${serviceRoleKey}`;
    }

    const dbResponse = await fetch(`${supabaseUrl}/rest/v1/telegram_users?on_conflict=telegram_id`, {
      method: "POST",
      headers: dbHeaders,
      body: JSON.stringify([{
        ...user,
        updated_at: new Date().toISOString()
      }])
    });

    if (!dbResponse.ok) {
      console.error("Telegram user database upsert failed with status:", dbResponse.status);
      throw new Error("Foydalanuvchini bazaga saqlash amalga oshmadi. SQL jadvalini tekshiring.");
    }

    return new Response(JSON.stringify({
      ok: true,
      user: {
        id: user.telegram_id,
        first_name: user.first_name,
        last_name: user.last_name,
        username: user.username,
        language_code: user.language_code,
        is_premium: user.is_premium
      }
    }), {
      status: 200,
      headers: { ...cors, "Content-Type": "application/json" }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Noma’lum server xatoligi.";
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 400,
      headers: { ...cors, "Content-Type": "application/json" }
    });
  }
});
