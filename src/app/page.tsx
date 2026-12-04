"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Scene3D from "../components/Scene3D";

const BASE_URL = process.env.NEXT_PUBLIC_AWOS_SUPABASE_URL;
const API_KEY = process.env.NEXT_PUBLIC_AWOS_SUPABASE_ANON_KEY;

const SUPABASE_URL = `${BASE_URL}/rest/v1/awos_data?select=*&order=id.desc&limit=1&apikey=${API_KEY}`;
const METAR_URL = `${BASE_URL}/rest/v1/metar_speci?select=*&order=log_timestamp.desc&limit=1&apikey=${API_KEY}`;

const INITIAL_RUNWAY_DATA = {
  wd: "-",
  ws: "-",
  wgd: "-",
  wgs: "-",
  temp: "-",
  dewp: "-",
  rh: "-",
  qnh: "-",
  da: "-",
  rain: "-",
  vis: "-",
  rvr: "-",
  sky: "-",
  pw: "-",
  ltx: "",
};

const INITIAL_MID_DATA = {
  wd: "-",
  ws: "-",
  wgd: "-",
  wgs: "-",
  temp: "-",
  dewp: "-",
  rh: "-",
  qnh: "-",
  da: "-",
  rain: "-",
  sol: "-",
  ltx: "",
};

type MetarState = {
  reportType: string;
  rawMetar: string;
  logTime: string;
  isLoaded: boolean;
};

type ActiveTab = "site04" | "mid" | "site22";

const DataItem = ({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) => (
  <div className="flex flex-col min-w-0">
    <span className="text-[8px] sm:text-[9px] text-gray-400 uppercase tracking-wider truncate">
      {label}
    </span>
    <span className="font-mono text-xs sm:text-sm truncate">{value}</span>
  </div>
);

export default function Home() {
  const [droneMode, setDroneMode] = useState(false);
  const [resetCamera, setResetCamera] = useState(0);
  const [isMinimized, setIsMinimized] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("site04");

  const [awosData, setAwosData] = useState<any>({
    site04: INITIAL_RUNWAY_DATA,
    mid: INITIAL_MID_DATA,
    site22: INITIAL_RUNWAY_DATA,
    lastUpdate: "Menghubungkan...",
    isLoaded: false,
    hour: 12,
  });

  const [metarData, setMetarData] = useState<MetarState>({
    reportType: "METAR",
    rawMetar: "Menunggu data METAR / SPECI...",
    logTime: "-",
    isLoaded: false,
  });

  const fetchData = async () => {
    const [awosRes, metarRes] = await Promise.allSettled([
      fetch(SUPABASE_URL, { cache: "no-store" }),
      fetch(METAR_URL, { cache: "no-store" }),
    ]);

    if (awosRes.status === "fulfilled") {
      try {
        if (!awosRes.value.ok) {
          throw new Error(`HTTP error AWOS! status: ${awosRes.value.status}`);
        }
        const data = await awosRes.value.json();

        if (data && data.length > 0) {
          const latest = data[0];
          const dateObj = new Date(latest.received_at);

          const witaHour = Number(
            new Intl.DateTimeFormat("en-US", {
              hour: "numeric",
              hourCycle: "h23",
              timeZone: "Asia/Makassar",
            }).format(dateObj),
          );

          setAwosData({
            site04: {
              wd: latest.site04_wd ?? "-",
              ws: latest.site04_ws ?? "-",
              wgd: latest.site04_wgd ?? "-",
              wgs: latest.site04_wgs ?? "-",
              temp: latest.site04_temp ?? "-",
              dewp: latest.site04_dewp ?? "-",
              rh: latest.site04_rh ?? "-",
              qnh: latest.site04_qnh ?? "-",
              da: latest.site04_da ?? "-",
              rain: latest.site04_rain ?? "-",
              vis: latest.site04_vis ?? "-",
              rvr: latest.site04_rvr ?? "-",
              sky: latest.site04_sky || "-",
              pw: latest.site04_pw || "-",
              ltx: latest.site04_ltx || "",
            },
            mid: {
              wd: latest.middle_wd ?? "-",
              ws: latest.middle_ws ?? "-",
              wgd: latest.middle_wgd ?? "-",
              wgs: latest.middle_wgs ?? "-",
              temp: latest.middle_temp ?? "-",
              dewp: latest.middle_dewp ?? "-",
              rh: latest.middle_rh ?? "-",
              qnh: latest.middle_qnh ?? "-",
              da: latest.middle_da ?? "-",
              rain: latest.middle_rain ?? "-",
              sol: latest.middle_sol ?? "-",
              ltx: latest.middle_ltx || "",
            },
            site22: {
              wd: latest.site22_wd ?? "-",
              ws: latest.site22_ws ?? "-",
              wgd: latest.site22_wgd ?? "-",
              wgs: latest.site22_wgs ?? "-",
              temp: latest.site22_temp ?? "-",
              dewp: latest.site22_dewp ?? "-",
              rh: latest.site22_rh ?? "-",
              qnh: latest.site22_qnh ?? "-",
              da: latest.site22_da ?? "-",
              rain: latest.site22_rain ?? "-",
              vis: latest.site22_vis ?? "-",
              rvr: latest.site22_rvr ?? "-",
              sky: latest.site22_sky || "-",
              pw: latest.site22_pw || "-",
              ltx: latest.site22_ltx || "",
            },
            lastUpdate: dateObj.toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              timeZone: "Asia/Makassar",
            }),
            isLoaded: true,
            hour: Number.isNaN(witaHour) ? dateObj.getHours() : witaHour,
          });
        }
      } catch (error) {
        console.error("Gagal mengambil data AWOS:", error);
      }
    }

    if (metarRes.status === "fulfilled") {
      try {
        if (!metarRes.value.ok) {
          throw new Error(`HTTP error METAR! status: ${metarRes.value.status}`);
        }
        const metarRows = await metarRes.value.json();

        if (metarRows && metarRows.length > 0) {
          const latestMetar = metarRows[0];
          const logDate = new Date(latestMetar.log_timestamp);

          setMetarData({
            reportType: (latestMetar.report_type || "METAR").toUpperCase(),
            rawMetar: latestMetar.raw_metar || "-",
            logTime: Number.isNaN(logDate.getTime())
              ? "-"
              : `${logDate.toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: "Asia/Makassar",
                })} WITA`,
            isLoaded: true,
          });
        }
      } catch (error) {
        console.error("Gagal mengambil data METAR/SPECI:", error);
      }
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 10000);
    return () => clearInterval(interval);
  }, []);

  const activeLtx = [
    awosData.site04?.ltx,
    awosData.mid?.ltx,
    awosData.site22?.ltx,
  ].filter((val) => typeof val === "string" && val.includes("LTG"));

  const hasLightning = activeLtx.length > 0;
  const combinedLtx = activeLtx.join(" | ");
  const isSpeci = metarData.reportType === "SPECI";

  return (
    <main className="relative w-screen h-dvh overflow-hidden overscroll-none bg-black">
      <Scene3D
        awosData={awosData}
        resetCameraTrigger={resetCamera}
        hour={awosData.hour}
        droneMode={droneMode}
        metarString={metarData.isLoaded ? metarData.rawMetar : ""}
      />

      {/* UI OVERLAY */}
      <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 gap-2">
        {/* TOP SECTION */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap justify-between items-start gap-2 pointer-events-auto">
            {/* KIRI: JUDUL, KOMPAS, LEGENDA */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="bg-black/65 backdrop-blur-md border border-white/10 px-3 py-2 sm:px-5 sm:py-3 rounded-xl sm:rounded-2xl shadow-xl text-white">
                <h1 className="text-sm sm:text-xl lg:text-2xl font-bold tracking-widest text-green-400 leading-tight">
                  AWOS DASHBOARD
                </h1>
                <div className="flex items-center gap-2 sm:gap-3 text-[10px] sm:text-xs text-gray-300 font-mono mt-0.5 sm:mt-1">
                  <p>
                    {awosData.lastUpdate}
                    {awosData.isLoaded ? " WITA" : ""}
                  </p>

                  <div className="flex items-center gap-1 px-1.5 py-0.5 bg-blue-500/10 border border-blue-500/30 rounded-full">
                    <div className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-blue-500"></span>
                    </div>
                    <span className="text-[9px] sm:text-[10px] font-bold text-blue-400 tracking-widest">
                      LIVE
                    </span>
                  </div>
                </div>
              </div>

              <div
                id="compass-hud"
                className="bg-black/80 backdrop-blur-md border border-white/20 text-[#00ffcc] px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-xl font-mono text-xs sm:text-base lg:text-lg font-bold shadow-lg flex justify-center items-center"
              >
                Arah: 0°
              </div>

              {/* LEGENDA ANGIN */}
              <div className="hidden xl:flex bg-black/60 backdrop-blur-md border border-white/10 p-2.5 rounded-2xl items-center gap-3">
                <p className="text-[10px] text-gray-300 font-semibold">
                  WIND (kt)
                </p>
                <div className="flex text-[10px] font-bold">
                  <div className="bg-[#74b9ff] px-2 py-1 text-black rounded-l-md">
                    &lt; 5
                  </div>
                  <div className="bg-[#55efc4] px-2 py-1 text-black">
                    5 - 10
                  </div>
                  <div className="bg-[#ffeaa7] px-2 py-1 text-black">
                    11 - 15
                  </div>
                  <div className="bg-[#ff9f43] px-2 py-1 text-black">
                    16 - 20
                  </div>
                  <div className="bg-[#ff5252] px-2 py-1 text-white">
                    21 - 25
                  </div>
                  <div className="bg-[#d946ef] px-2 py-1 text-white rounded-r-md">
                    &gt; 25
                  </div>
                </div>
              </div>
            </div>

            {/* KANAN: TOMBOL KONTROL */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link
                href="/monitoring"
                className="px-2.5 py-2 sm:px-4 sm:py-2 bg-emerald-600/85 hover:bg-emerald-500 backdrop-blur-md border border-emerald-400/50 rounded-xl text-white font-bold text-[10px] sm:text-xs transition shadow-lg flex items-center gap-1.5"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-200 animate-pulse" />
                <span>CUACA OPS</span>
              </Link>

              <button
                onClick={() => setIsMinimized(!isMinimized)}
                className="px-2.5 py-2 sm:px-4 sm:py-2 bg-gray-900/80 backdrop-blur-md border border-gray-600 rounded-xl text-white font-bold text-[10px] sm:text-xs hover:bg-gray-700 transition"
              >
                {isMinimized ? "SHOW" : "HIDE"}
              </button>
              <button
                onClick={() => setResetCamera((prev) => prev + 1)}
                aria-label="Reset camera ke Utara"
                className="w-9 h-9 sm:w-11 sm:h-11 bg-gray-900/80 border border-gray-500 rounded-full text-red-500 font-black text-xs sm:text-base hover:scale-105 shadow-lg flex items-center justify-center"
              >
                N
              </button>
              {/* Drone mode hanya di layar laptop/desktop */}
              <button
                onClick={() => setDroneMode(!droneMode)}
                className={`hidden lg:inline-flex px-3 py-2 sm:px-4 border rounded-xl font-bold text-xs transition ${
                  droneMode
                    ? "bg-red-600 text-white border-red-500 hover:bg-red-700"
                    : "bg-blue-600/80 text-white border-blue-500 hover:bg-blue-700"
                }`}
              >
                {droneMode ? "EXIT DRONE" : "DRONE MODE"}
              </button>
            </div>
          </div>

          {/* LIGHTNING WARNING BANNER */}
          {hasLightning && (
            <div className="self-center bg-red-600/90 backdrop-blur-md border border-red-400 text-white px-3.5 py-1 sm:px-5 sm:py-1.5 rounded-full animate-pulse shadow-[0_0_10px_rgba(255,0,0,0.6)] font-bold flex items-center gap-1.5 pointer-events-auto max-w-full">
              <span className="text-sm sm:text-lg">⚡</span>
              <span className="tracking-wider text-[11px] sm:text-sm truncate">
                WARNING: {combinedLtx}
              </span>
            </div>
          )}
        </div>

        {/* BOTTOM CONTAINER (TAB MOBILE + AWOS + METAR/SPECI) */}
        <div
          className={`flex flex-col gap-2 sm:gap-3 pointer-events-auto transition-transform duration-500 ${
            isMinimized ? "translate-y-[125%]" : "translate-y-0"
          }`}
        >
          {/* TAB SWITCHER KHUSUS HP & TABLET (< lg) */}
          <div className="grid grid-cols-3 gap-1.5 lg:hidden bg-black/75 backdrop-blur-md p-1 rounded-xl border border-white/15">
            <button
              onClick={() => setActiveTab("site04")}
              className={`py-1.5 rounded-lg text-xs font-bold transition ${
                activeTab === "site04"
                  ? "bg-blue-600 text-white shadow"
                  : "text-gray-300 hover:bg-white/10"
              }`}
            >
              RWY 04
            </button>
            <button
              onClick={() => setActiveTab("mid")}
              className={`py-1.5 rounded-lg text-xs font-bold transition ${
                activeTab === "mid"
                  ? "bg-yellow-500 text-black shadow"
                  : "text-gray-300 hover:bg-white/10"
              }`}
            >
              MIDDLE
            </button>
            <button
              onClick={() => setActiveTab("site22")}
              className={`py-1.5 rounded-lg text-xs font-bold transition ${
                activeTab === "site22"
                  ? "bg-purple-600 text-white shadow"
                  : "text-gray-300 hover:bg-white/10"
              }`}
            >
              RWY 22
            </button>
          </div>

          {/* AWOS 3 PANELS */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 lg:gap-4">
            {/* RWY 04 */}
            <div
              className={`${
                activeTab === "site04" ? "block" : "hidden"
              } lg:block bg-black/80 backdrop-blur-md border-t-4 border-blue-500 p-3 sm:p-4 rounded-xl text-white shadow-2xl`}
            >
              <h2 className="hidden lg:block text-lg font-bold text-blue-400 border-b border-white/20 pb-1 mb-2">
                RWY 04
              </h2>
              <div className="grid grid-cols-3 gap-y-2 sm:gap-y-3 gap-x-2">
                <DataItem
                  label="WIND"
                  value={`${awosData.site04.wd}° / ${awosData.site04.ws}kt`}
                />
                <DataItem
                  label="GUST"
                  value={`${awosData.site04.wgd}° / ${awosData.site04.wgs}kt`}
                />
                <DataItem
                  label="VIS / RVR"
                  value={`${awosData.site04.vis} / ${awosData.site04.rvr}`}
                />
                <DataItem
                  label="TEMP / DEWP"
                  value={`${awosData.site04.temp}° / ${awosData.site04.dewp}°`}
                />
                <DataItem label="RH" value={`${awosData.site04.rh}%`} />
                <DataItem label="RAIN" value={`${awosData.site04.rain} mm`} />
                <DataItem label="QNH" value={`${awosData.site04.qnh} hPa`} />
                <DataItem label="D. ALT" value={`${awosData.site04.da} ft`} />
                <DataItem label="PW" value={awosData.site04.pw} />
                <div className="col-span-3">
                  <DataItem label="SKY COND" value={awosData.site04.sky} />
                </div>
              </div>
            </div>

            {/* MIDDLE */}
            <div
              className={`${
                activeTab === "mid" ? "block" : "hidden"
              } lg:block bg-black/80 backdrop-blur-md border-t-4 border-yellow-500 p-3 sm:p-4 rounded-xl text-white shadow-2xl lg:scale-[0.97]`}
            >
              <h2 className="hidden lg:block text-lg font-bold text-yellow-400 border-b border-white/20 pb-1 mb-2">
                MIDDLE
              </h2>
              <div className="grid grid-cols-3 gap-y-2 sm:gap-y-3 gap-x-2">
                <DataItem
                  label="WIND"
                  value={`${awosData.mid.wd}° / ${awosData.mid.ws}kt`}
                />
                <DataItem
                  label="GUST"
                  value={`${awosData.mid.wgd}° / ${awosData.mid.wgs}kt`}
                />
                <DataItem label="SOLAR" value={`${awosData.mid.sol}`} />
                <DataItem
                  label="TEMP / DEWP"
                  value={`${awosData.mid.temp}° / ${awosData.mid.dewp}°`}
                />
                <DataItem label="RH" value={`${awosData.mid.rh}%`} />
                <DataItem label="RAIN" value={`${awosData.mid.rain} mm`} />
                <DataItem label="QNH" value={`${awosData.mid.qnh} hPa`} />
                <DataItem label="D. ALT" value={`${awosData.mid.da} ft`} />
                <div className="col-span-3">
                  <DataItem label="LIGHTNING" value={awosData.mid.ltx || "-"} />
                </div>
              </div>
            </div>

            {/* RWY 22 */}
            <div
              className={`${
                activeTab === "site22" ? "block" : "hidden"
              } lg:block bg-black/80 backdrop-blur-md border-t-4 border-purple-500 p-3 sm:p-4 rounded-xl text-white shadow-2xl`}
            >
              <h2 className="hidden lg:block text-lg font-bold text-purple-400 border-b border-white/20 pb-1 mb-2">
                RWY 22
              </h2>
              <div className="grid grid-cols-3 gap-y-2 sm:gap-y-3 gap-x-2">
                <DataItem
                  label="WIND"
                  value={`${awosData.site22.wd}° / ${awosData.site22.ws}kt`}
                />
                <DataItem
                  label="GUST"
                  value={`${awosData.site22.wgd}° / ${awosData.site22.wgs}kt`}
                />
                <DataItem
                  label="VIS / RVR"
                  value={`${awosData.site22.vis} / ${awosData.site22.rvr}`}
                />
                <DataItem
                  label="TEMP / DEWP"
                  value={`${awosData.site22.temp}° / ${awosData.site22.dewp}°`}
                />
                <DataItem label="RH" value={`${awosData.site22.rh}%`} />
                <DataItem label="RAIN" value={`${awosData.site22.rain} mm`} />
                <DataItem label="QNH" value={`${awosData.site22.qnh} hPa`} />
                <DataItem label="D. ALT" value={`${awosData.site22.da} ft`} />
                <DataItem label="PW" value={awosData.site22.pw} />
                <div className="col-span-3">
                  <DataItem label="SKY COND" value={awosData.site22.sky} />
                </div>
              </div>
            </div>
          </div>

          {/* METAR / SPECI BAR */}
          <div
            className={`bg-black/85 backdrop-blur-md border-l-4 ${
              isSpeci
                ? "border-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.25)]"
                : "border-emerald-400"
            } border-y border-r border-white/10 px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl text-white shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4`}
          >
            <div className="flex items-start sm:items-center gap-2 sm:gap-3 min-w-0">
              <span
                className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-xs font-extrabold tracking-widest shrink-0 ${
                  isSpeci
                    ? "bg-amber-500 text-black animate-pulse"
                    : "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                }`}
              >
                {metarData.reportType}
              </span>
              <p className="font-mono text-[11px] sm:text-sm md:text-base text-gray-100 tracking-wide break-words leading-snug">
                {metarData.rawMetar}
              </p>
            </div>

            {metarData.isLoaded && (
              <span className="text-[10px] sm:text-[11px] font-mono text-gray-400 shrink-0 self-end sm:self-auto">
                LOG: {metarData.logTime}
              </span>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
