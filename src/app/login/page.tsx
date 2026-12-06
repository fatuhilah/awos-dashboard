"use client";

import {
  FormEvent,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Script from "next/script";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "light" | "dark" | "auto";
          size?: "normal" | "compact" | "flexible";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "1x00000000000000000000AA";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next") || "/";

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const widgetContainerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const renderTurnstile = useCallback(() => {
    if (
      !widgetContainerRef.current ||
      !window.turnstile ||
      widgetIdRef.current
    ) {
      return;
    }

    widgetIdRef.current = window.turnstile.render(widgetContainerRef.current, {
      sitekey: SITE_KEY,
      theme: "dark",
      size: "flexible",
      callback: (token: string) => {
        setTurnstileToken(token);
        setErrorMsg("");
      },
      "expired-callback": () => setTurnstileToken(""),
      "error-callback": () =>
        setErrorMsg("Gagal memuat verifikasi Cloudflare Turnstile."),
    });
  }, []);

  useEffect(() => {
    if (window.turnstile) {
      renderTurnstile();
    }
    return () => {
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [renderTurnstile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!password) {
      setErrorMsg("Masukkan password terlebih dahulu.");
      return;
    }

    if (!turnstileToken) {
      setErrorMsg(
        "Selesaikan verifikasi keamanan (Turnstile) terlebih dahulu.",
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, turnstileToken }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || "Gagal masuk.");
        // Token Turnstile hanya berlaku 1x pakai, wajib reset saat gagal
        setTurnstileToken("");
        if (widgetIdRef.current && window.turnstile) {
          window.turnstile.reset(widgetIdRef.current);
        }
        setIsSubmitting(false);
        return;
      }

      router.replace(nextUrl);
      router.refresh();
    } catch {
      setErrorMsg("Gagal terhubung ke server.");
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={renderTurnstile}
      />

      <div
        className="relative min-h-dvh w-screen bg-cover bg-center bg-no-repeat flex items-center justify-center p-4 select-none"
        style={{ backgroundImage: "url('/login.jpg')" }}
      >
        {/* Overlay tipis agar teks putih & efek kaca selalu tajam di atas foto */}
        <div className="absolute inset-0 bg-black/30" />

        {/* GLASSMORPHISM CARD */}
        <div className="relative z-10 w-full max-w-[400px] rounded-[28px] bg-white/[0.06] backdrop-blur-md border border-white/25 shadow-[inset_0_1px_1px_rgba(255,255,255,0.25),0_20px_50px_rgba(0,0,0,0.35)] px-7 py-10 sm:px-9 sm:py-11 text-white">
          <div className="text-center mb-8">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight drop-shadow-xs">
              Login
            </h1>
            <p className="text-xs sm:text-sm text-white/85 mt-2 font-medium">
              Masukkan kode akses sistem AWOS WALS
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* INPUT PASSWORD SAJA */}
            <div className="flex items-center gap-3 rounded-2xl border border-white/45 bg-black/15 focus-within:bg-black/25 focus-within:border-white/85 px-4 py-3.5 transition">
              {/* Ikon Gembok */}
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 text-white/85 shrink-0"
                fill="currentColor"
              >
                <path d="M17 9h-1V7a4 4 0 0 0-8 0v2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2zm-6 6.73V17a1 1 0 0 0 2 0v-1.27a2 2 0 1 0-2 0zM10 9V7a2 2 0 0 1 4 0v2h-4z" />
              </svg>

              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                className="w-full bg-transparent text-sm sm:text-base text-white placeholder:text-white/75 focus:outline-none"
              />

              {/* Tombol Show / Hide Password */}
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="text-white/80 hover:text-white transition cursor-pointer shrink-0"
                aria-label={
                  showPassword ? "Sembunyikan password" : "Lihat password"
                }
              >
                {showPassword ? (
                  <svg
                    viewBox="0 0 24 24"
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
            </div>

            {/* WIDGET CLOUDFLARE TURNSTILE */}
            <div className="w-full overflow-hidden rounded-xl flex justify-center min-h-[65px]">
              <div ref={widgetContainerRef} className="w-full" />
            </div>

            {/* PESAN ERROR */}
            {errorMsg && (
              <div className="rounded-xl bg-rose-500/25 border border-rose-300/40 px-3.5 py-2.5 text-xs text-white text-center font-medium">
                {errorMsg}
              </div>
            )}

            {/* TOMBOL LOGIN HIJAU GRADASI */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 rounded-2xl font-bold text-base text-white bg-gradient-to-b from-[#58b947] to-[#8fd858] hover:from-[#4ea83e] hover:to-[#7fca48] disabled:opacity-60 shadow-[0_8px_20px_rgba(88,185,71,0.38)] transition cursor-pointer"
            >
              {isSubmitting ? "Memverifikasi..." : "Login"}
            </button>
          </form>
          {/* COPYRIGHT */}
          <p className="mt-6 text-center text-xs text-white/75 font-medium tracking-wide">
            Ⓒ 2026 Fatuh Hidayatullah
          </p>
        </div>
      </div>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh w-screen bg-black" />}>
      <LoginForm />
    </Suspense>
  );
}
