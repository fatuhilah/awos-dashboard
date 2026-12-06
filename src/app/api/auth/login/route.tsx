import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "wals_session";
const SESSION_DURATION_SEC = 24 * 60 * 60; // 86.400 detik (24 jam)

async function signPayload(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function POST(req: NextRequest) {
  try {
    const { password, turnstileToken } = await req.json();

    if (!turnstileToken) {
      return NextResponse.json(
        { error: "Silakan selesaikan verifikasi anti-bot terlebih dahulu." },
        { status: 400 },
      );
    }

    // 1. Verifikasi token Turnstile ke server Cloudflare
    const turnstileSecret =
      process.env.TURNSTILE_SECRET_KEY || "1x0000000000000000000000000000000AA";

    const ip =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "";

    const formData = new URLSearchParams();
    formData.append("secret", turnstileSecret);
    formData.append("response", turnstileToken);
    if (ip) formData.append("remoteip", ip);

    const cfRes = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      },
    );

    const cfData = await cfRes.json();
    if (!cfData.success) {
      return NextResponse.json(
        { error: "Verifikasi bot gagal atau kedaluwarsa. Silakan ulangi." },
        { status: 403 },
      );
    }

    // 2. Cek Password Operasional
    const expectedPassword = process.env.AWOS_ACCESS_PASSWORD || "AWOS@96607";
    if (password !== expectedPassword) {
      return NextResponse.json(
        { error: "Password salah. Akses ditolak." },
        { status: 401 },
      );
    }

    // 3. Buat cookie sesi bertanda tangan (berlaku 24 jam)
    const sessionSecret =
      process.env.AWOS_SESSION_SECRET || "wals-apt-pranoto-secret-key-96607";
    const expiresAt = String(Date.now() + SESSION_DURATION_SEC * 1000);
    const signature = await signPayload(expiresAt, sessionSecret);

    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, `${expiresAt}.${signature}`, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DURATION_SEC,
    });

    return res;
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan pada server." },
      { status: 500 },
    );
  }
}
