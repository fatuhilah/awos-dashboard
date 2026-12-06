import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "wals_session";

async function verifySessionCookie(
  cookieVal: string | undefined,
  secret: string,
): Promise<boolean> {
  if (!cookieVal) return false;
  const parts = cookieVal.split(".");
  if (parts.length !== 2) return false;

  const [expiresAtStr, signature] = parts;
  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
    return false;
  }

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(expiresAtStr),
  );
  const expectedSig = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return signature === expectedSig;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const sessionSecret =
    process.env.AWOS_SESSION_SECRET || "wals-apt-pranoto-secret-key-96607";
  const cookieVal = req.cookies.get(SESSION_COOKIE)?.value;

  const isValid = await verifySessionCookie(cookieVal, sessionSecret);

  // Jika sudah login lalu membuka /login, langsung arahkan ke dashboard 3D
  if (pathname === "/login") {
    if (isValid) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  // Jika belum login atau masa 6 jam sudah habis, arahkan ke /login
  if (!isValid) {
    const loginUrl = new URL("/login", req.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\.(?:jpg|jpeg|png|gif|svg|webp|ico|glb|gltf|mp3|wav|ogg)$).*)",
  ],
};
