"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AIRCRAFT_THRESHOLDS,
  AircraftEvaluation,
  AwosRawRow,
  STATUS_DESCRIPTIONS,
  SafetyLevel,
  SensorKey,
  TREND_INTERVALS,
  TrendInterval,
  WALS_CONFIG,
  angleDiffDeg,
  buildStatusHistory30m,
  evaluateAllAircraft,
  evaluateWindShear,
  extractSensor,
  findHistoricalRow,
  getCompassLabel,
  getRunwayRecommendation,
  round1,
} from "../../lib/aviationConfig";
import { playStatusAlert, playTestBeep, unlockAudio } from "../../lib/sound";

const BASE_URL = process.env.NEXT_PUBLIC_AWOS_SUPABASE_URL;
const API_KEY = process.env.NEXT_PUBLIC_AWOS_SUPABASE_ANON_KEY;

const AWOS_HISTORY_URL = `${BASE_URL}/rest/v1/awos_data?select=*&order=id.desc&limit=420&apikey=${API_KEY}`;
const LATEST_METAR_URL = `${BASE_URL}/rest/v1/metar_speci?select=*&report_type=eq.METAR&order=log_timestamp.desc&limit=1&apikey=${API_KEY}`;
const LATEST_SPECI_URL = `${BASE_URL}/rest/v1/metar_speci?select=*&report_type=eq.SPECI&order=log_timestamp.desc&limit=1&apikey=${API_KEY}`;

const ALL_AIRCRAFT_IDS = AIRCRAFT_THRESHOLDS.map((a) => a.id);

const AIRCRAFT_GRID_CLASS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5",
};

interface MetarSpeciItem {
  rawMetar: string;
  logTimeWita: string;
  logTimeUtc: string;
  logTimestamp: string | null;
  isAvailable: boolean;
}

interface ToastAlert {
  id: string;
  aircraftName: string;
  from: SafetyLevel;
  to: SafetyLevel;
  reasons: string[];
  timeLabel: string;
}

type ChartMetric = "wind" | "temp" | "qnh" | "vis";

const LEVELS: SafetyLevel[] = ["AMAN", "WASPADA", "SIAGA", "AWAS"];

const LEVEL_PRIORITY: Record<SafetyLevel, number> = {
  AMAN: 0,
  WASPADA: 1,
  SIAGA: 2,
  AWAS: 3,
};

const LEVEL_META: Record<
  SafetyLevel,
  {
    label: string;
    shortDesc: string;
    cardGradient: string;
    bannerGradient: string;
    dotColor: string;
    lightPill: string;
    darkPill: string;
    lightText: string;
    darkText: string;
  }
> = {
  AMAN: {
    label: "AMAN",
    shortDesc: "Operasi Normal",
    cardGradient: "from-emerald-500 via-teal-500 to-cyan-600",
    bannerGradient: "from-emerald-600 to-teal-600",
    dotColor: "bg-emerald-500",
    lightPill:
      "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100",
    darkPill:
      "bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25",
    lightText: "text-emerald-600",
    darkText: "text-emerald-400",
  },
  WASPADA: {
    label: "WASPADA",
    shortDesc: "Pantau Tren Cuaca",
    cardGradient: "from-amber-400 via-amber-500 to-orange-500",
    bannerGradient: "from-amber-500 to-orange-500",
    dotColor: "bg-amber-500",
    lightPill: "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100",
    darkPill:
      "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25",
    lightText: "text-amber-600",
    darkText: "text-amber-400",
  },
  SIAGA: {
    label: "SIAGA",
    shortDesc: "Cuaca Signifikan",
    cardGradient: "from-orange-500 via-orange-600 to-rose-500",
    bannerGradient: "from-orange-600 to-rose-600",
    dotColor: "bg-orange-500",
    lightPill:
      "bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100",
    darkPill:
      "bg-orange-500/15 text-orange-300 border-orange-500/30 hover:bg-orange-500/25",
    lightText: "text-orange-600",
    darkText: "text-orange-400",
  },
  AWAS: {
    label: "AWAS",
    shortDesc: "Risiko Tinggi",
    cardGradient: "from-rose-600 via-red-600 to-pink-600",
    bannerGradient: "from-rose-600 to-red-700",
    dotColor: "bg-rose-600",
    lightPill: "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100",
    darkPill:
      "bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25",
    lightText: "text-rose-600",
    darkText: "text-rose-400",
  },
};

/** Ikon siluet top-down presisi untuk masing-masing tipe pesawat */
function AircraftSilhouette({
  type,
  className = "w-9 h-9",
}: {
  type: AircraftEvaluation["type"];
  className?: string;
}) {
  switch (type) {
    case "jet":
      return (
        <svg viewBox="0 0 64 64" className={className} fill="currentColor">
          <path d="M32 4c-1.8 0-3 3.2-3 7.5v13.8L8.5 36.2c-1.1.6-1.5 1.8-1.5 2.8v2.2l11.5-3.4v3.4h3v-4.3l7.5-2.2V49l-7.2 4.6V57l10.2-2.6L42.2 57v-3.4L35 49V34.7l7.5 2.2v4.3h3v-3.4L57 41.2V39c0-1-.4-2.2-1.5-2.8L35 25.3V11.5C35 7.2 33.8 4 32 4z" />
        </svg>
      );
    case "military":
      return (
        <svg viewBox="0 0 64 64" className={className} fill="currentColor">
          <path d="M32 5c-2.6 0-4.2 3.5-4.2 8v10.5H22v-3.5h-2.8v3.5h-5.8v-3h-2.8v3H5.5c-.8 0-1.5.7-1.5 1.5v3.2c0 .8.7 1.4 1.5 1.5l22.3 1.8V47l-8.8 3.6V54l13-1.8L45 54v-3.4L36.2 47V31.5l22.3-1.8c.8-.1 1.5-.7 1.5-1.5V25c0-.8-.7-1.5-1.5-1.5h-5.1v-3h-2.8v3h-5.8v-3.5H42v3.5h-5.8V13c0-4.5-1.6-8-4.2-8z" />
        </svg>
      );
    case "turboprop":
      return (
        <svg viewBox="0 0 64 64" className={className} fill="currentColor">
          <path d="M32 5c-1.6 0-2.7 3.2-2.7 7.5V24h-6.8v-4.2h-2.6V24H6.2c-.7 0-1.2.5-1.2 1.2v2.4c0 .7.5 1.2 1.2 1.3l23.1 1.6v20.2l-7.8 2.4v2.7L32 54.4l10.5 1.4v-2.7l-7.8-2.4V30.5l23.1-1.6c.7-.1 1.2-.6 1.2-1.3v-2.4c0-.7-.5-1.2-1.2-1.2H44.1v-4.2h-2.6V24h-6.8V12.5C34.7 8.2 33.6 5 32 5z" />
        </svg>
      );
    case "light":
      return (
        <svg viewBox="0 0 64 64" className={className} fill="currentColor">
          <path d="M26 7h12v2H26V7zm6 2.8c-1.8 0-3 2.4-3 5.5V23H9.5c-.8 0-1.5.7-1.5 1.5v4c0 .8.7 1.5 1.5 1.5H29v19.2l-7.5 2.5v2.8L32 53l10.5 1.5v-2.8L35 49.2V30h19.5c.8 0 1.5-.7 1.5-1.5v-4c0-.8-.7-1.5-1.5-1.5H35v-7.7c0-3.1-1.2-5.5-3-5.5z" />
        </svg>
      );
    case "heli":
      return (
        <svg viewBox="0 0 64 64" className={className} fill="currentColor">
          <path d="M32 12c-3.8 0-6.5 4.4-6.5 10.2 0 4.5 1.8 8.3 4.3 9.7l.7 19.6h-5.2v2.4h5.3l.2 3.1h2.4l.2-3.1h4.6v-2.4h-4.5l.7-19.6c2.5-1.4 4.3-5.2 4.3-9.7C38.5 16.4 35.8 12 32 12z" />
          <path
            d="M11 10l42 26M53 10L11 36"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="32" cy="23" r="3" />
        </svg>
      );
  }
}

/** Diagram Kompas Landasan WALS 04/22 dengan panah angin aktual */
function RunwayCompassDiagram({
  recommended,
  windDir,
  windSpeed,
  isDark,
}: {
  recommended: "04" | "22";
  windDir: number | null;
  windSpeed: number | null;
  isDark: boolean;
}) {
  const hasWind = windDir !== null && windSpeed !== null && windSpeed > 0;
  const ringStroke = isDark ? "#2a3446" : "#e2e8f0";
  const tickStroke = isDark ? "#475569" : "#94a3b8";
  const labelFill = isDark ? "#94a3b8" : "#64748b";
  const rwyFill = isDark ? "#1e293b" : "#334155";

  return (
    <div className="relative flex items-center justify-center shrink-0">
      <svg viewBox="0 0 180 180" className="w-44 h-44 sm:w-48 sm:h-48">
        <circle
          cx="90"
          cy="90"
          r="76"
          fill="none"
          stroke={ringStroke}
          strokeWidth="2"
        />
        <circle
          cx="90"
          cy="90"
          r="56"
          fill="none"
          stroke={ringStroke}
          strokeDasharray="3 3"
          strokeWidth="1.2"
        />

        {Array.from({ length: 12 }).map((_, i) => {
          const deg = i * 30;
          const isCardinal = deg % 90 === 0;
          return (
            <line
              key={deg}
              x1="90"
              y1={isCardinal ? "10" : "14"}
              x2="90"
              y2="20"
              stroke={tickStroke}
              strokeWidth={isCardinal ? "1.8" : "1"}
              transform={`rotate(${deg} 90 90)`}
            />
          );
        })}

        <text
          x="90"
          y="9"
          textAnchor="middle"
          fontSize="9"
          fontWeight="700"
          fill={labelFill}
        >
          N
        </text>
        <text
          x="172"
          y="93"
          textAnchor="middle"
          fontSize="9"
          fontWeight="700"
          fill={labelFill}
        >
          E
        </text>
        <text
          x="90"
          y="177"
          textAnchor="middle"
          fontSize="9"
          fontWeight="700"
          fill={labelFill}
        >
          S
        </text>
        <text
          x="8"
          y="93"
          textAnchor="middle"
          fontSize="9"
          fontWeight="700"
          fill={labelFill}
        >
          W
        </text>

        <g transform="rotate(44.4 90 90)">
          <rect
            x="81"
            y="34"
            width="18"
            height="112"
            rx="3.5"
            fill={rwyFill}
            stroke={isDark ? "#475569" : "#1e293b"}
            strokeWidth="1"
          />
          <line
            x1="90"
            y1="48"
            x2="90"
            y2="132"
            stroke="#e2e8f0"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />

          {recommended === "22" && (
            <rect
              x="79"
              y="32"
              width="22"
              height="24"
              rx="4"
              fill="none"
              stroke="#10b981"
              strokeWidth="2.4"
            />
          )}
          {recommended === "04" && (
            <rect
              x="79"
              y="124"
              width="22"
              height="24"
              rx="4"
              fill="none"
              stroke="#10b981"
              strokeWidth="2.4"
            />
          )}

          <text
            x="90"
            y="45"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="800"
            fill={recommended === "22" ? "#34d399" : "#cbd5e1"}
            transform="rotate(180 90 42)"
          >
            22
          </text>
          <text
            x="90"
            y="141"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="800"
            fill={recommended === "04" ? "#34d399" : "#cbd5e1"}
          >
            04
          </text>
        </g>

        {hasWind && (
          <g transform={`rotate(${windDir} 90 90)`}>
            <line
              x1="90"
              y1="20"
              x2="90"
              y2="52"
              stroke="#0ea5e9"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <polygon points="90,60 84.5,48 95.5,48" fill="#0ea5e9" />
            <circle cx="90" cy="20" r="3.2" fill="#0ea5e9" />
          </g>
        )}
      </svg>
    </div>
  );
}

function formatDeltaText(
  current: number | null,
  previous: number | null,
  unit: string,
  decimals = 1,
): { text: string; direction: "up" | "down" | "flat" } {
  if (current === null || previous === null) {
    return { text: "Δ -", direction: "flat" };
  }
  const diff = Number((current - previous).toFixed(decimals));
  if (diff === 0) {
    return { text: `0${unit ? ` ${unit}` : ""}`, direction: "flat" };
  }
  const sign = diff > 0 ? "+" : "";
  return {
    text: `${sign}${diff}${unit ? ` ${unit}` : ""}`,
    direction: diff > 0 ? "up" : "down",
  };
}

function formatTimeWita(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Makassar",
  });
}

function formatTimeUtc(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

/** Hitung umur laporan relatif (mis. "10 mnt lalu") */
function formatRelativeAge(iso: string | null): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (diffMin < 1) return "Baru saja";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const hrs = Math.floor(diffMin / 60);
  const rem = diffMin % 60;
  return rem > 0 ? `${hrs}j ${rem}m lalu` : `${hrs} jam lalu`;
}

/** Ekstrak ringkasan cepat dari string METAR / SPECI */
function parseMetarQuick(
  raw: string,
): { label: string; value: string; tone?: "alert" | "normal" }[] {
  if (!raw || raw.startsWith("Memuat") || raw.startsWith("Belum")) return [];
  const clean = raw.replace(/=/g, "").trim();
  const tokens = clean.split(/\s+/);
  const chips: { label: string; value: string; tone?: "alert" | "normal" }[] =
    [];

  const wind = tokens.find((t) => /^(VRB|\d{3})\d{2,3}(G\d{2,3})?KT$/.test(t));
  const windVar = tokens.find((t) => /^\d{3}V\d{3}$/.test(t));
  if (wind) {
    chips.push({
      label: "Angin",
      value: windVar ? `${wind} (${windVar})` : wind,
      tone: wind.includes("G") ? "alert" : "normal",
    });
  }

  const vis = tokens.find((t) => /^(\d{4}|CAVOK)$/.test(t));
  if (vis) {
    const visNum = Number(vis);
    chips.push({
      label: "Vis",
      value:
        vis === "CAVOK" ? "CAVOK" : vis === "9999" ? "≥ 10 km" : `${vis} m`,
      tone: !Number.isNaN(visNum) && visNum < 4000 ? "alert" : "normal",
    });
  }

  const wx = tokens.filter((t) =>
    /^(\+|-|VC)?(TS|SH|RA|DZ|BR|FG|HZ|FU|SQ|GR|GS)+$/.test(t),
  );
  if (wx.length > 0) {
    chips.push({ label: "Cuaca", value: wx.join(" "), tone: "alert" });
  }

  const clouds = tokens.filter((t) =>
    /^(FEW|SCT|BKN|OVC|VV)\d{3}(CB|TCU)?$/.test(t),
  );
  if (clouds.length > 0) {
    const hasCb = clouds.some((c) => c.includes("CB") || c.includes("TCU"));
    chips.push({
      label: "Awan",
      value: clouds.join(" "),
      tone: hasCb ? "alert" : "normal",
    });
  }

  const tempDp = tokens.find((t) => /^M?\d{2}\/M?\d{2}$/.test(t));
  if (tempDp) {
    chips.push({ label: "T/DP", value: `${tempDp.replace(/M/g, "-")}°C` });
  }

  const qnh = tokens.find((t) => /^Q\d{4}$/.test(t));
  if (qnh) {
    chips.push({ label: "QNH", value: `${qnh.slice(1)} hPa` });
  }

  const trend = tokens.find((t) => /^(NOSIG|TEMPO|BECMG)$/.test(t));
  if (trend) {
    chips.push({
      label: "Trend",
      value: trend,
      tone: trend !== "NOSIG" ? "alert" : "normal",
    });
  }

  return chips;
}

export default function MonitoringPage() {
  const [isDark, setIsDark] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isWindLegendOpen, setIsWindLegendOpen] = useState(false);
  const [isShearFormulaOpen, setIsShearFormulaOpen] = useState(false);

  const [visibleAircraftIds, setVisibleAircraftIds] =
    useState<string[]>(ALL_AIRCRAFT_IDS);
  const [isAircraftFilterOpen, setIsAircraftFilterOpen] = useState(false);
  const aircraftFilterRef = useRef<HTMLDivElement | null>(null);

  const [rows, setRows] = useState<AwosRawRow[]>([]);
  const [selectedSensor, setSelectedSensor] = useState<SensorKey>("site04");
  const [trendInterval, setTrendInterval] = useState<TrendInterval>(5);
  const [chartWindowMin, setChartWindowMin] = useState<30 | 60 | 180 | 360>(30);
  const [activeMetrics, setActiveMetrics] = useState<
    Record<ChartMetric, boolean>
  >({
    wind: true,
    temp: true,
    qnh: false,
    vis: false,
  });

  const [metar, setMetar] = useState<MetarSpeciItem>({
    rawMetar: "Memuat laporan METAR terbaru...",
    logTimeWita: "-",
    logTimeUtc: "-",
    logTimestamp: null,
    isAvailable: false,
  });
  const [speci, setSpeci] = useState<MetarSpeciItem>({
    rawMetar: "Belum ada laporan SPECI tercatat.",
    logTimeWita: "-",
    logTimeUtc: "-",
    logTimestamp: null,
    isAvailable: false,
  });
  const [copiedReport, setCopiedReport] = useState<"METAR" | "SPECI" | null>(
    null,
  );

  const [isOnline, setIsOnline] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [nowClock, setNowClock] = useState({
    date: "-",
    wita: "--:--:--",
    utc: "--:--",
  });

  // Modal states
  const [selectedAircraft, setSelectedAircraft] =
    useState<AircraftEvaluation | null>(null);
  const [legendModalLevel, setLegendModalLevel] = useState<SafetyLevel | null>(
    null,
  );
  const [toasts, setToasts] = useState<ToastAlert[]>([]);
  const prevStatusRef = useRef<Record<string, SafetyLevel>>({});

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("wals_monitoring_theme");
      if (savedTheme === "dark") setIsDark(true);
    } catch {
      // ignore
    }
  }, []);

  // Muat pilihan pesawat aktif terakhir dari localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("wals_visible_aircraft");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const validIds = parsed.filter(
            (id): id is string =>
              typeof id === "string" && ALL_AIRCRAFT_IDS.includes(id),
          );
          if (validIds.length > 0) {
            setVisibleAircraftIds(validIds);
          }
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Tutup dropdown filter pesawat saat klik di luar area dropdown
  useEffect(() => {
    if (!isAircraftFilterOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        aircraftFilterRef.current &&
        !aircraftFilterRef.current.contains(event.target as Node)
      ) {
        setIsAircraftFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isAircraftFilterOpen]);

  const toggleAircraftVisibility = (id: string) => {
    setVisibleAircraftIds((prev) => {
      const isSelected = prev.includes(id);
      if (isSelected && prev.length === 1) return prev;
      const next = isSelected
        ? prev.filter((item) => item !== id)
        : [...prev, id];
      try {
        localStorage.setItem("wals_visible_aircraft", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const selectAllAircraft = () => {
    setVisibleAircraftIds(ALL_AIRCRAFT_IDS);
    try {
      localStorage.setItem(
        "wals_visible_aircraft",
        JSON.stringify(ALL_AIRCRAFT_IDS),
      );
    } catch {
      // ignore
    }
  };

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("wals_monitoring_theme", next ? "dark" : "light");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        unlockAudio();
        playTestBeep();
      }
      return next;
    });
  };

  const handleCopyReport = (type: "METAR" | "SPECI", text: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedReport(type);
        setTimeout(() => setCopiedReport(null), 2000);
      })
      .catch(() => {});
  };

  // Jam real-time WITA & UTC
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setNowClock({
        date: now.toLocaleDateString("id-ID", {
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Asia/Makassar",
        }),
        wita: now.toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZone: "Asia/Makassar",
        }),
        utc: now.toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "UTC",
        }),
      });
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, []);

  // Auto-polling paralel setiap 15 detik
  const fetchAllData = useCallback(async () => {
    const [awosRes, metarRes, speciRes] = await Promise.allSettled([
      fetch(AWOS_HISTORY_URL, { cache: "no-store" }),
      fetch(LATEST_METAR_URL, { cache: "no-store" }),
      fetch(LATEST_SPECI_URL, { cache: "no-store" }),
    ]);

    if (awosRes.status === "fulfilled" && awosRes.value.ok) {
      try {
        const data: AwosRawRow[] = await awosRes.value.json();
        if (Array.isArray(data) && data.length > 0) {
          setRows(data);
          setIsOnline(true);
        }
      } catch (err) {
        console.error("Parse error AWOS:", err);
        setIsOnline(false);
      }
    } else {
      setIsOnline(false);
    }

    if (metarRes.status === "fulfilled" && metarRes.value.ok) {
      try {
        const data = await metarRes.value.json();
        if (Array.isArray(data) && data.length > 0) {
          const item = data[0];
          setMetar({
            rawMetar: item.raw_metar || "-",
            logTimeWita: `${formatTimeWita(item.log_timestamp)} WITA`,
            logTimeUtc: `${formatTimeUtc(item.log_timestamp)} UTC`,
            logTimestamp: item.log_timestamp || null,
            isAvailable: true,
          });
        }
      } catch (err) {
        console.error("Parse error METAR:", err);
      }
    }

    if (speciRes.status === "fulfilled" && speciRes.value.ok) {
      try {
        const data = await speciRes.value.json();
        if (Array.isArray(data) && data.length > 0) {
          const item = data[0];
          setSpeci({
            rawMetar: item.raw_metar || "-",
            logTimeWita: `${formatTimeWita(item.log_timestamp)} WITA`,
            logTimeUtc: `${formatTimeUtc(item.log_timestamp)} UTC`,
            logTimestamp: item.log_timestamp || null,
            isAvailable: true,
          });
        }
      } catch (err) {
        console.error("Parse error SPECI:", err);
      }
    }

    setIsLoading(false);
  }, []);

  useEffect(() => {
    fetchAllData();
    const interval = setInterval(fetchAllData, 15000);
    return () => clearInterval(interval);
  }, [fetchAllData]);

  const latestRow = rows[0];
  const prevTrendRow = useMemo(
    () => findHistoricalRow(rows, trendInterval),
    [rows, trendInterval],
  );
  const row5mAgo = useMemo(() => findHistoricalRow(rows, 5), [rows]);

  const currentReading = useMemo(
    () => extractSensor(latestRow, selectedSensor),
    [latestRow, selectedSensor],
  );
  const prevReading = useMemo(
    () => extractSensor(prevTrendRow, selectedSensor),
    [prevTrendRow, selectedSensor],
  );

  // Gunakan seluruh riwayat `rows` untuk stabilitas arah angin 10 mnt & visibility minima RNP
  const rwyRec = useMemo(() => getRunwayRecommendation(rows), [rows]);
  const windShear = useMemo(() => evaluateWindShear(latestRow), [latestRow]);
  const aircraftEvals = useMemo(
    () => evaluateAllAircraft(latestRow, row5mAgo, rows),
    [latestRow, row5mAgo, rows],
  );
  const visibleAircraftEvals = useMemo(
    () => aircraftEvals.filter((ac) => visibleAircraftIds.includes(ac.id)),
    [aircraftEvals, visibleAircraftIds],
  );
  const statusHistory = useMemo(() => buildStatusHistory30m(rows), [rows]);
  const visibleStatusHistory = useMemo(
    () =>
      statusHistory.filter((item) =>
        visibleAircraftIds.includes(item.aircraftId),
      ),
    [statusHistory, visibleAircraftIds],
  );

  // Peta transisi terbaru per pesawat dalam 30 menit terakhir
  const latestTransitionByAircraft = useMemo(() => {
    const map: Record<string, (typeof statusHistory)[number]> = {};
    for (const item of statusHistory) {
      if (!map[item.aircraftId]) {
        map[item.aircraftId] = item;
      }
    }
    return map;
  }, [statusHistory]);

  // Toast + Sound Alert saat status berubah (khusus pesawat aktif yang dicentang)
  useEffect(() => {
    if (aircraftEvals.length === 0 || !latestRow) return;
    const prevMap = prevStatusRef.current;
    const isInitial = Object.keys(prevMap).length === 0;
    const newAlerts: ToastAlert[] = [];
    let highestChangedLevel: SafetyLevel | null = null;

    const eventTime = `${formatTimeWita(latestRow.received_at)} WITA`;

    aircraftEvals.forEach((ev) => {
      const prev = prevMap[ev.id];
      const isVisible = visibleAircraftIds.includes(ev.id);

      if (!isInitial && isVisible && prev && prev !== ev.status) {
        const isRecoveringToAman = ev.status === "AMAN";
        newAlerts.push({
          id: `${Date.now()}-${ev.id}`,
          aircraftName: ev.name,
          from: prev,
          to: ev.status,
          reasons: isRecoveringToAman
            ? ["Seluruh parameter cuaca kembali di bawah ambang batas."]
            : ev.reasons.length > 0
              ? ev.reasons
              : ["Perubahan parameter cuaca permukaan"],
          timeLabel: eventTime,
        });

        if (
          !highestChangedLevel ||
          LEVEL_PRIORITY[ev.status] > LEVEL_PRIORITY[highestChangedLevel]
        ) {
          highestChangedLevel = ev.status;
        }
      }
      prevMap[ev.id] = ev.status;
    });

    if (newAlerts.length > 0) {
      setToasts((curr) => [...newAlerts, ...curr].slice(0, 4));
      if (soundEnabled && highestChangedLevel) {
        playStatusAlert(highestChangedLevel);
      }
    }
  }, [aircraftEvals, latestRow, soundEnabled, visibleAircraftIds]);

  const chartData = useMemo(() => {
    if (rows.length === 0) return [];
    const latestMs = new Date(rows[0].received_at).getTime();
    const cutoffMs = latestMs - chartWindowMin * 60 * 1000;

    const filtered = rows
      .filter((r) => new Date(r.received_at).getTime() >= cutoffMs)
      .reverse();

    // 30m & 1j: per 1 menit | 3j: per 3 menit | 6j: per 5 menit (titik terakhir selalu masuk)
    const step = chartWindowMin === 360 ? 5 : chartWindowMin === 180 ? 3 : 1;
    const sampled =
      step === 1
        ? filtered
        : filtered.filter(
            (_, idx) => idx % step === 0 || idx === filtered.length - 1,
          );

    return sampled.map((r) => {
      const s = extractSensor(r, selectedSensor);
      return {
        time: formatTimeWita(r.received_at),
        ws: s.ws,
        wgs: s.wgs,
        temp: s.temp,
        qnh: s.qnh,
        visKm: s.vis !== null ? round1(s.vis / 1000) : null,
      };
    });
  }, [rows, chartWindowMin, selectedSensor]);

  const windDirDelta =
    currentReading.wd !== null && prevReading.wd !== null
      ? `Δ ${angleDiffDeg(prevReading.wd, currentReading.wd)}°`
      : "Δ -";
  const wsDelta = formatDeltaText(currentReading.ws, prevReading.ws, "kt", 1);
  const tempDelta = formatDeltaText(
    currentReading.temp,
    prevReading.temp,
    "°C",
    1,
  );
  const qnhDelta = formatDeltaText(
    currentReading.qnh,
    prevReading.qnh,
    "hPa",
    1,
  );
  const visDelta = formatDeltaText(currentReading.vis, prevReading.vis, "m", 0);
  const rainDelta = formatDeltaText(
    currentReading.rain,
    prevReading.rain,
    "mm",
    1,
  );

  const toggleMetric = (key: ChartMetric) => {
    setActiveMetrics((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!Object.values(next).some(Boolean)) return prev;
      return next;
    });
  };

  const activeRwy = rwyRec.recommended === "04" ? rwyRec.rwy04 : rwyRec.rwy22;

  const selectedAircraftCfg = selectedAircraft
    ? AIRCRAFT_THRESHOLDS.find((t) => t.id === selectedAircraft.id)
    : undefined;
  const selectedAircraftLastChange = selectedAircraft
    ? latestTransitionByAircraft[selectedAircraft.id]
    : undefined;

  // Token warna bersih (Light & Dark Mode)
  const pageBg = isDark
    ? "bg-[#0d1117] text-slate-100"
    : "bg-[#f4f6fa] text-slate-800";
  const card = isDark
    ? "bg-[#151b26] border border-[#232c3d] shadow-[0_4px_20px_rgba(0,0,0,0.28)]"
    : "bg-white border border-slate-100 shadow-[0_4px_24px_rgba(15,23,42,0.04)]";
  const subCard = isDark
    ? "bg-[#0f141d] border border-[#222c3c]"
    : "bg-[#f8fafc] border border-slate-100";
  const textMain = isDark ? "text-slate-100" : "text-slate-800";
  const textSub = isDark ? "text-slate-400" : "text-slate-500";
  const divider = isDark ? "border-[#222c3c]" : "border-slate-100";

  const getDeltaColor = (dir: "up" | "down" | "flat") => {
    if (dir === "up") return isDark ? "text-amber-400" : "text-amber-600";
    if (dir === "down") return isDark ? "text-sky-400" : "text-sky-600";
    return textSub;
  };

  const hasCurrentGust =
    currentReading.wgs !== null &&
    currentReading.ws !== null &&
    currentReading.wgs - currentReading.ws >= 10;

  const hasActiveRwyGust =
    activeRwy.gustSpeed !== null &&
    activeRwy.windSpeed !== null &&
    activeRwy.gustSpeed - activeRwy.windSpeed >= 10;

  const hasChartGust = useMemo(
    () =>
      chartData.some(
        (d) => d.wgs !== null && d.ws !== null && d.wgs - d.ws >= 10,
      ),
    [chartData],
  );

  const activeMetricList = (
    ["wind", "temp", "qnh", "vis"] as ChartMetric[]
  ).filter((k) => activeMetrics[k]);
  const leftAxisMetric = activeMetricList[0];
  const rightAxisMetric = activeMetricList[1];

  return (
    <div
      className={`fixed inset-0 z-20 overflow-y-auto overflow-x-hidden transition-colors duration-200 ${pageBg}`}
    >
      {/* TOAST NOTIFIKASI PERUBAHAN STATUS (LENGKAP DENGAN PENYEBAB) */}
      {toasts.length > 0 && (
        <div className="fixed top-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm sm:max-w-md w-[calc(100vw-2rem)]">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`group relative overflow-hidden rounded-2xl p-4 shadow-2xl border-l-4 flex items-start justify-between gap-3 ${card} ${
                toast.to === "AWAS"
                  ? "border-l-rose-600"
                  : toast.to === "SIAGA"
                    ? "border-l-orange-500"
                    : toast.to === "WASPADA"
                      ? "border-l-amber-500"
                      : "border-l-emerald-500"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      <span
                        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${LEVEL_META[toast.to].dotColor}`}
                      />
                      <span
                        className={`relative inline-flex h-2.5 w-2.5 rounded-full ${LEVEL_META[toast.to].dotColor}`}
                      />
                    </span>
                    <p
                      className={`text-xs font-extrabold uppercase tracking-wide truncate ${textMain}`}
                    >
                      {toast.aircraftName}
                    </p>
                  </div>
                  <span className={`font-mono text-[10px] shrink-0 ${textSub}`}>
                    {toast.timeLabel}
                  </span>
                </div>

                <p className={`text-xs ${textSub}`}>
                  Status berubah:{" "}
                  <span className="font-bold">{toast.from}</span> →{" "}
                  <span
                    className={`font-extrabold ${
                      isDark
                        ? LEVEL_META[toast.to].darkText
                        : LEVEL_META[toast.to].lightText
                    }`}
                  >
                    {toast.to}
                  </span>
                </p>

                <div
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] leading-snug ${subCard}`}
                >
                  <span className={`font-bold ${textMain}`}>Penyebab: </span>
                  <span className={textSub}>{toast.reasons.join(" • ")}</span>
                </div>
              </div>

              <button
                onClick={() =>
                  setToasts((curr) => curr.filter((t) => t.id !== toast.id))
                }
                className={`text-xs font-bold px-1 shrink-0 cursor-pointer ${textSub} hover:text-rose-500`}
                aria-label="Tutup"
              >
                ✕
              </button>

              {/* Progress bar hitung mundur 10 detik */}
              <div
                className={`absolute inset-x-0 bottom-0 h-1 ${
                  isDark ? "bg-slate-800" : "bg-slate-100"
                }`}
              >
                <div
                  onAnimationEnd={(e) => {
                    if (e.animationName === "toastCountdown") {
                      setToasts((curr) =>
                        curr.filter((t) => t.id !== toast.id),
                      );
                    }
                  }}
                  style={{ animation: "toastCountdown 10s linear forwards" }}
                  className={`h-full group-hover:[animation-play-state:paused] ${LEVEL_META[toast.to].dotColor}`}
                />
              </div>
            </div>
          ))}

          <style>{`
            @keyframes toastCountdown {
              from { width: 100%; }
              to { width: 0%; }
            }
          `}</style>
        </div>
      )}

      {/* TOP HEADER */}
      <header
        className={`sticky top-0 z-30 backdrop-blur-md border-b ${
          isDark
            ? "bg-[#0d1117]/90 border-[#1f2937]"
            : "bg-white/90 border-slate-200/70"
        }`}
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white font-mono font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm">
                WALS
              </div>
              <div className="min-w-0">
                <h1
                  className={`text-sm sm:text-base font-bold tracking-tight truncate ${textMain}`}
                >
                  {WALS_CONFIG.station}
                </h1>
                <p className={`text-[11px] sm:text-xs truncate ${textSub}`}>
                  {WALS_CONFIG.name} • Elev {WALS_CONFIG.elevationFt} ft • RWY
                  04/22
                </p>
              </div>
            </div>

            <Link
              href="/"
              className="lg:hidden shrink-0 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition"
            >
              ← 3D AWOS
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 sm:gap-2.5">
            <div
              className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs ${subCard}`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                  }`}
                />
                <span
                  className={
                    isOnline
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-500"
                  }
                >
                  {isOnline ? "LIVE" : "OFFLINE"}
                </span>
              </span>
              <span
                className={`h-3.5 w-px ${isDark ? "bg-slate-700" : "bg-slate-200"}`}
              />
              <span className={`font-mono font-bold tabular-nums ${textMain}`}>
                {nowClock.wita}{" "}
                <span className={`text-[10px] font-medium ${textSub}`}>
                  WITA
                </span>
              </span>
              <span
                className={`hidden sm:inline font-mono tabular-nums ${textSub}`}
              >
                ({nowClock.utc} UTC)
              </span>
              <span className={`hidden xl:inline text-[11px] pl-1 ${textSub}`}>
                • {nowClock.date}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={toggleSound}
                title={
                  soundEnabled
                    ? "Matikan suara notifikasi"
                    : "Aktifkan suara notifikasi"
                }
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  soundEnabled
                    ? isDark
                      ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                      : "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : `${subCard} ${textSub}`
                }`}
              >
                {soundEnabled ? (
                  <svg
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
                <span className="hidden sm:inline">
                  {soundEnabled ? "Sound On" : "Muted"}
                </span>
              </button>

              <button
                onClick={toggleTheme}
                title={isDark ? "Ubah ke Mode Terang" : "Ubah ke Mode Gelap"}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${subCard} ${textMain}`}
              >
                {isDark ? (
                  <svg
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5 text-amber-400"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="4" />
                    <path
                      d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5 text-indigo-600"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
                <span className="hidden sm:inline">
                  {isDark ? "Light" : "Dark"}
                </span>
              </button>

              <Link
                href="/"
                className="hidden lg:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition"
              >
                ← Dashboard 3D
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* ROW 1: HERO ANALYTICS CARD (8 KOLOM) + RUNWAY COMPASS CARD (4 KOLOM) */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* KIRI (8/12): CUACA AKTUAL + GRAFIK TREN + 4 KPI STRIP */}
          <div
            className={`xl:col-span-8 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 ${card}`}
          >
            {/* HEADER CARD: JUDUL + TAB INTERVAL TANPA SCROLLBAR */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className={`text-base sm:text-lg font-bold ${textMain}`}>
                  Kondisi Cuaca Aktual &amp; Grafik Tren
                </h2>
                <p className={`text-xs sm:text-sm ${textSub}`}>
                  Log terakhir:{" "}
                  <span className="font-mono font-semibold">
                    {latestRow
                      ? `${formatTimeWita(latestRow.received_at)} WITA`
                      : "-"}
                  </span>{" "}
                  • Sensor{" "}
                  <span className={`font-semibold ${textMain}`}>
                    {selectedSensor === "site04"
                      ? "RWY 04"
                      : selectedSensor === "middle"
                        ? "MIDDLE"
                        : "RWY 22"}
                  </span>
                </p>
              </div>

              {/* TAB INTERVAL TREN (1 BARIS RAPI DI HP, UNDERLINE DI DESKTOP) */}
              {/* TAB INTERVAL TREN */}
              <div
                className={`grid grid-cols-6 gap-1 p-1 rounded-xl md:p-0 md:rounded-none md:bg-transparent md:border-0 md:flex md:items-center md:gap-4 md:border-b ${subCard} ${divider}`}
              >
                {TREND_INTERVALS.map((iv) => {
                  const active = trendInterval === iv.value;
                  const shortLabel = iv.value === 60 ? "1j" : `${iv.value}m`;
                  return (
                    <button
                      key={iv.value}
                      onClick={() => setTrendInterval(iv.value)}
                      className={`py-1.5 md:py-0 md:pb-2 rounded-lg md:rounded-none text-[11px] sm:text-sm font-bold whitespace-nowrap transition cursor-pointer text-center md:border-b-2 ${
                        active
                          ? "bg-pink-500 text-white md:bg-transparent md:border-pink-500 md:text-pink-600 dark:md:text-pink-400 shadow-xs md:shadow-none"
                          : `md:border-transparent ${textSub} hover:text-indigo-500`
                      }`}
                    >
                      <span className="md:hidden">{shortLabel}</span>
                      <span className="hidden md:inline">Δ {iv.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* BODY HERO: RINGKASAN ANGIN KIRI + AREA CHART KANAN */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              {/* KOLOM SUMMARY KIRI (4/12) */}
              <div className="lg:col-span-4 flex flex-col justify-between gap-4">
                <div>
                  <p
                    className={`text-xs font-bold uppercase tracking-wider ${textSub}`}
                  >
                    Angin Permukaan
                  </p>
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 mt-1">
                    <span
                      className={`font-mono text-4xl sm:text-5xl font-extrabold tabular-nums leading-none ${textMain}`}
                    >
                      {currentReading.wd ?? "-"}°
                    </span>
                    <span
                      className={`text-sm sm:text-base font-extrabold tracking-wide ${textSub}`}
                    >
                      {getCompassLabel(currentReading.wd)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 mt-2">
                    <span className="font-mono text-2xl sm:text-3xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums leading-none">
                      {currentReading.ws ?? "-"} kt
                    </span>
                    {hasCurrentGust && (
                      <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                        Gust {currentReading.wgs} kt
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 mt-2 text-xs sm:text-sm font-mono font-semibold">
                    <span className={getDeltaColor(wsDelta.direction)}>
                      Δ {wsDelta.text}
                    </span>
                    <span className={textSub}>{windDirDelta}</span>
                  </div>
                </div>

                {/* RWY 04/22: CUACA & AWAN | MID: SOLAR & LIGHTNING */}
                <div className={`rounded-xl p-3.5 space-y-2 ${subCard}`}>
                  {selectedSensor !== "middle" ? (
                    <>
                      <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                        <span className={textSub}>Cuaca</span>
                        <span className={`font-bold text-right ${textMain}`}>
                          {currentReading.pw !== "-"
                            ? currentReading.pw
                            : "NSW / Cerah"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                        <span className={textSub}>Awan</span>
                        <span
                          className={`font-mono font-bold text-right truncate ${textMain}`}
                        >
                          {currentReading.sky || "-"}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                        <span className={textSub}>Solar</span>
                        <span
                          className={`font-mono font-bold text-right ${textMain}`}
                        >
                          {currentReading.solar !== null
                            ? `${currentReading.solar} W/m²`
                            : "-"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                        <span className={textSub}>Lightning (LTX)</span>
                        <span
                          className={`font-mono font-bold text-right ${
                            currentReading.ltx.includes("LTG")
                              ? "text-rose-500"
                              : textSub
                          }`}
                        >
                          {currentReading.ltx || "Nihil"}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {/* PILIH SENSOR */}
                <div className={`grid grid-cols-3 p-1 rounded-xl ${subCard}`}>
                  {(
                    [
                      { key: "site04", label: "RWY 04" },
                      { key: "middle", label: "MID" },
                      { key: "site22", label: "RWY 22" },
                    ] as { key: SensorKey; label: string }[]
                  ).map((s) => (
                    <button
                      key={s.key}
                      onClick={() => setSelectedSensor(s.key)}
                      className={`py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                        selectedSensor === s.key
                          ? "bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm"
                          : textSub
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* KOLOM GRAFIK KANAN (8/12) */}
              <div className="lg:col-span-8 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        {
                          key: "wind",
                          label: "Angin (kt)",
                          dot: "bg-indigo-500",
                        },
                        {
                          key: "temp",
                          label: "Suhu (°C)",
                          dot: "bg-amber-500",
                        },
                        { key: "qnh", label: "QNH", dot: "bg-emerald-500" },
                        { key: "vis", label: "Vis (km)", dot: "bg-sky-500" },
                      ] as { key: ChartMetric; label: string; dot: string }[]
                    ).map((m) => (
                      <button
                        key={m.key}
                        onClick={() => toggleMetric(m.key)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 transition border cursor-pointer ${
                          activeMetrics[m.key]
                            ? isDark
                              ? "bg-slate-800 border-slate-600 text-white"
                              : "bg-slate-900 border-slate-900 text-white"
                            : `${subCard} ${textSub}`
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${m.dot}`} />
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className={`inline-flex p-0.5 rounded-lg ${subCard}`}>
                    {(
                      [
                        { min: 30, label: "30 Mnt" },
                        { min: 60, label: "1 Jam" },
                        { min: 180, label: "3 Jam" },
                        { min: 360, label: "6 Jam" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.min}
                        onClick={() => setChartWindowMin(opt.min)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition ${
                          chartWindowMin === opt.min
                            ? isDark
                              ? "bg-slate-700 text-white"
                              : "bg-white text-slate-900 shadow-xs"
                            : textSub
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="h-60 sm:h-68 w-full">
                  {isLoading || chartData.length === 0 ? (
                    <div
                      className={`h-full flex items-center justify-center text-sm font-mono ${textSub}`}
                    >
                      {isLoading
                        ? "Memuat data grafik AWOS..."
                        : "Belum ada cukup data untuk grafik."}
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={chartData}
                        margin={{ top: 10, right: 6, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="refWind"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#8b5cf6"
                              stopOpacity={0.28}
                            />
                            <stop
                              offset="95%"
                              stopColor="#ec4899"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                          <linearGradient
                            id="refTemp"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#f59e0b"
                              stopOpacity={0.24}
                            />
                            <stop
                              offset="95%"
                              stopColor="#f59e0b"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                          <linearGradient
                            id="refQnh"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#10b981"
                              stopOpacity={0.22}
                            />
                            <stop
                              offset="95%"
                              stopColor="#10b981"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                          <linearGradient
                            id="refVis"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#0ea5e9"
                              stopOpacity={0.22}
                            />
                            <stop
                              offset="95%"
                              stopColor="#0ea5e9"
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                        </defs>

                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke={isDark ? "#1f2937" : "#f1f5f9"}
                        />
                        <XAxis
                          dataKey="time"
                          stroke={isDark ? "#64748b" : "#94a3b8"}
                          tick={{
                            fontSize: 11,
                            fill: isDark ? "#94a3b8" : "#64748b",
                          }}
                          axisLine={false}
                          tickLine={false}
                          minTickGap={24}
                        />

                        {/* SUMBU Y INDEPENDEN PER METRIK */}
                        <YAxis
                          yAxisId="wind"
                          orientation={
                            rightAxisMetric === "wind" ? "right" : "left"
                          }
                          hide={
                            leftAxisMetric !== "wind" &&
                            rightAxisMetric !== "wind"
                          }
                          width={38}
                          tick={{ fontSize: 11, fill: "#8b5cf6" }}
                          axisLine={false}
                          tickLine={false}
                          domain={[
                            0,
                            (max: number) => Math.max(10, Math.ceil(max + 2)),
                          ]}
                        />
                        <YAxis
                          yAxisId="temp"
                          orientation={
                            rightAxisMetric === "temp" ? "right" : "left"
                          }
                          hide={
                            leftAxisMetric !== "temp" &&
                            rightAxisMetric !== "temp"
                          }
                          width={40}
                          tick={{ fontSize: 11, fill: "#f59e0b" }}
                          axisLine={false}
                          tickLine={false}
                          domain={[
                            (min: number) => Math.floor(min - 1),
                            (max: number) => Math.ceil(max + 1),
                          ]}
                        />
                        <YAxis
                          yAxisId="qnh"
                          orientation={
                            rightAxisMetric === "qnh" ? "right" : "left"
                          }
                          hide={
                            leftAxisMetric !== "qnh" &&
                            rightAxisMetric !== "qnh"
                          }
                          width={52}
                          tick={{ fontSize: 11, fill: "#10b981" }}
                          axisLine={false}
                          tickLine={false}
                          domain={[
                            (min: number) => Number((min - 0.3).toFixed(1)),
                            (max: number) => Number((max + 0.3).toFixed(1)),
                          ]}
                        />
                        <YAxis
                          yAxisId="vis"
                          orientation={
                            rightAxisMetric === "vis" ? "right" : "left"
                          }
                          hide={
                            leftAxisMetric !== "vis" &&
                            rightAxisMetric !== "vis"
                          }
                          width={42}
                          tick={{ fontSize: 11, fill: "#0ea5e9" }}
                          axisLine={false}
                          tickLine={false}
                          domain={[
                            (min: number) => Math.max(0, Math.floor(min - 2)),
                            (max: number) => Math.ceil(max + 2),
                          ]}
                        />

                        <Tooltip
                          contentStyle={{
                            backgroundColor: isDark ? "#151b26" : "#ffffff",
                            borderColor: isDark ? "#334155" : "#e2e8f0",
                            borderRadius: "12px",
                            boxShadow: "0 10px 25px rgba(15,23,42,0.1)",
                            fontSize: "13px",
                            color: isDark ? "#f1f5f9" : "#0f172a",
                          }}
                        />

                        {activeMetrics.wind && (
                          <Area
                            yAxisId="wind"
                            type="monotone"
                            dataKey="ws"
                            name="Angin (kt)"
                            stroke="#8b5cf6"
                            strokeWidth={2.5}
                            fill="url(#refWind)"
                            connectNulls
                          />
                        )}
                        {activeMetrics.wind && hasChartGust && (
                          <Area
                            yAxisId="wind"
                            type="monotone"
                            dataKey="wgs"
                            name="Gust (kt)"
                            stroke="#ec4899"
                            strokeDasharray="4 4"
                            strokeWidth={1.8}
                            fill="none"
                            connectNulls
                          />
                        )}
                        {activeMetrics.temp && (
                          <Area
                            yAxisId="temp"
                            type="monotone"
                            dataKey="temp"
                            name="Suhu (°C)"
                            stroke="#f59e0b"
                            strokeWidth={2.5}
                            fill="url(#refTemp)"
                            connectNulls
                          />
                        )}
                        {activeMetrics.qnh && (
                          <Area
                            yAxisId="qnh"
                            type="monotone"
                            dataKey="qnh"
                            name="QNH (hPa)"
                            stroke="#10b981"
                            strokeWidth={2.5}
                            fill="url(#refQnh)"
                            connectNulls
                          />
                        )}
                        {activeMetrics.vis && (
                          <Area
                            yAxisId="vis"
                            type="monotone"
                            dataKey="visKm"
                            name="Visibilitas (km)"
                            stroke="#0ea5e9"
                            strokeWidth={2.5}
                            fill="url(#refVis)"
                            connectNulls
                          />
                        )}
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>

            {/* FOOTER STRIP HERO: 4 METRIK RESPONSIF (ANTI TERPOTONG DI HP) */}
            <div
              className={`grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 pt-4 border-t ${divider}`}
            >
              {/* SUHU */}
              <div
                className={`rounded-xl p-3 lg:p-0 lg:bg-transparent lg:border-0 flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3.5 ${subCard}`}
              >
                <div className="flex items-center gap-2 lg:block">
                  <div className="h-7 w-7 lg:h-12 lg:w-12 rounded-full bg-gradient-to-br from-pink-500 to-rose-500 text-white flex items-center justify-center font-bold text-[10px] lg:text-sm shrink-0 shadow-sm">
                    °C
                  </div>
                  <p className={`text-xs font-semibold lg:hidden ${textSub}`}>
                    Suhu Udara
                  </p>
                </div>
                <div className="min-w-0">
                  <p
                    className={`hidden lg:block text-sm font-semibold ${textSub}`}
                  >
                    Suhu Udara
                  </p>
                  <p
                    className={`font-mono text-lg sm:text-xl lg:text-2xl font-extrabold tabular-nums leading-tight whitespace-nowrap ${textMain}`}
                  >
                    {currentReading.temp ?? "-"}°C
                  </p>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[11px] sm:text-xs font-mono font-medium">
                    <span className={getDeltaColor(tempDelta.direction)}>
                      Δ {tempDelta.text}
                    </span>
                    <span className={textSub}>
                      • DP {currentReading.dewp ?? "-"}° • RH{" "}
                      {currentReading.rh ?? "-"}%
                    </span>
                  </div>
                </div>
              </div>

              {/* QNH */}
              <div
                className={`rounded-xl p-3 lg:p-0 lg:bg-transparent lg:border-0 flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3.5 ${subCard}`}
              >
                <div className="flex items-center gap-2 lg:block">
                  <div className="h-7 w-7 lg:h-12 lg:w-12 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-white flex items-center justify-center font-bold text-[9px] lg:text-xs shrink-0 shadow-sm">
                    hPa
                  </div>
                  <p className={`text-xs font-semibold lg:hidden ${textSub}`}>
                    QNH Tekanan
                  </p>
                </div>
                <div className="min-w-0">
                  <p
                    className={`hidden lg:block text-sm font-semibold ${textSub}`}
                  >
                    QNH Tekanan
                  </p>
                  <p
                    className={`font-mono text-lg sm:text-xl lg:text-2xl font-extrabold tabular-nums leading-tight whitespace-nowrap ${textMain}`}
                  >
                    {currentReading.qnh ?? "-"}
                    <span className="text-[11px] sm:text-sm font-semibold ml-1">
                      hPa
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[11px] sm:text-xs font-mono font-medium">
                    <span className={getDeltaColor(qnhDelta.direction)}>
                      Δ {qnhDelta.text}
                    </span>
                    <span className={textSub}>
                      • DA {currentReading.da ?? "-"} ft
                    </span>
                  </div>
                </div>
              </div>

              {/* VISIBILITY */}
              <div
                className={`rounded-xl p-3 lg:p-0 lg:bg-transparent lg:border-0 flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3.5 ${subCard}`}
              >
                <div className="flex items-center gap-2 lg:block">
                  <div className="h-7 w-7 lg:h-12 lg:w-12 rounded-full bg-gradient-to-br from-sky-400 to-cyan-500 text-white flex items-center justify-center font-bold text-[9px] lg:text-xs shrink-0 shadow-sm">
                    VIS
                  </div>
                  <p className={`text-xs font-semibold lg:hidden ${textSub}`}>
                    Visibility
                  </p>
                </div>
                <div className="min-w-0">
                  <p
                    className={`hidden lg:block text-sm font-semibold ${textSub}`}
                  >
                    Visibility
                  </p>
                  <p
                    className={`font-mono text-lg sm:text-xl lg:text-2xl font-extrabold tabular-nums leading-tight whitespace-nowrap ${textMain}`}
                  >
                    {currentReading.vis ?? "-"}
                    <span className="text-[11px] sm:text-sm font-semibold ml-1">
                      m
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[11px] sm:text-xs font-mono font-medium">
                    <span className={getDeltaColor(visDelta.direction)}>
                      Δ {visDelta.text}
                    </span>
                    <span className={textSub}>
                      • RVR {currentReading.rvr ?? "-"}
                    </span>
                  </div>
                </div>
              </div>

              {/* CURAH HUJAN */}
              <div
                className={`rounded-xl p-3 lg:p-0 lg:bg-transparent lg:border-0 flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3.5 ${subCard}`}
              >
                <div className="flex items-center gap-2 lg:block">
                  <div className="h-7 w-7 lg:h-12 lg:w-12 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center font-bold text-[9px] lg:text-xs shrink-0 shadow-sm">
                    mm
                  </div>
                  <p className={`text-xs font-semibold lg:hidden ${textSub}`}>
                    Curah Hujan
                  </p>
                </div>
                <div className="min-w-0">
                  <p
                    className={`hidden lg:block text-sm font-semibold ${textSub}`}
                  >
                    Curah Hujan
                  </p>
                  <p
                    className={`font-mono text-lg sm:text-xl lg:text-2xl font-extrabold tabular-nums leading-tight whitespace-nowrap ${textMain}`}
                  >
                    {currentReading.rain ?? 0}
                    <span className="text-[11px] sm:text-sm font-semibold ml-1">
                      mm
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[11px] sm:text-xs font-mono font-medium">
                    <span
                      className={
                        (currentReading.rain ?? 0) > 0
                          ? "text-sky-500 font-semibold"
                          : textSub
                      }
                    >
                      {(currentReading.rain ?? 0) > 0
                        ? "Terdeteksi Hujan"
                        : "Kering / Nihil"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* KANAN (4/12): REKOMENDASI RWY IN USE (KOMPAS LANDASAN + VIS MINIMA + STABILITAS 10 MNT) */}
          <div
            className={`xl:col-span-4 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 ${card}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className={`text-base sm:text-lg font-bold ${textMain}`}>
                  Rekomendasi RWY IN USE
                </h2>
                <p className={`text-xs ${textSub}`}>
                  AIP WALS • 44.4° / 224.4°
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs sm:text-sm font-extrabold font-mono text-white shadow-sm shrink-0 ${
                  rwyRec.decisionFactor === "BELOW_MINIMA"
                    ? "bg-rose-600 animate-pulse"
                    : rwyRec.decisionFactor === "VISIBILITY_OVERRIDE"
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                }`}
              >
                RWY {rwyRec.recommended}
                {rwyRec.decisionFactor === "PREFERENTIAL"
                  ? " • PREF"
                  : rwyRec.decisionFactor === "VISIBILITY_OVERRIDE"
                    ? " • VIS"
                    : rwyRec.decisionFactor === "BELOW_MINIMA"
                      ? " • MINIMA"
                      : ""}
              </span>
            </div>

            {/* DIAGRAM KOMPAS LANDASAN + LEGENDA MINI */}
            <div className="flex flex-col items-center justify-center gap-2 py-1">
              <RunwayCompassDiagram
                recommended={rwyRec.recommended}
                windDir={activeRwy.windDir}
                windSpeed={activeRwy.windSpeed}
                isDark={isDark}
              />

              {/* INFO ANGIN RWY AKTIF (GUST HANYA MUNCUL JIKA GUSTY) */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs sm:text-sm font-mono">
                <span className={textSub}>Angin RWY {activeRwy.runway}:</span>
                <strong className={textMain}>
                  {activeRwy.windDir ?? "-"}° (
                  {getCompassLabel(activeRwy.windDir)}) /{" "}
                  {activeRwy.windSpeed ?? "-"} kt
                </strong>
                {hasActiveRwyGust && (
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                    Gust {activeRwy.gustSpeed} kt
                  </span>
                )}
              </div>

              {/* LEGENDA KOMPAS */}
              <div
                className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] ${textSub}`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3 h-0.5 bg-sky-500 rounded-full" />
                  Arah Angin Datang
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-xs border-2 border-emerald-500" />
                  Threshold Aktif
                </span>
              </div>
            </div>

            {/* KOMPARASI LANGSUNG RWY 04 VS RWY 22 */}
            <div
              className={`grid grid-cols-2 gap-2.5 pt-3 border-t ${divider}`}
            >
              {[rwyRec.rwy04, rwyRec.rwy22].map((rwy) => {
                const isRec = rwy.runway === rwyRec.recommended;
                const isHeadwind = rwy.headwind >= 0;
                return (
                  <div
                    key={rwy.runway}
                    className={`rounded-xl p-3 border transition ${
                      isRec
                        ? isDark
                          ? "bg-emerald-500/10 border-emerald-500/40"
                          : "bg-emerald-50/70 border-emerald-300"
                        : subCard
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-2">
                      <span
                        className={`font-mono text-xs font-extrabold px-2 py-0.5 rounded-md ${
                          isRec
                            ? "bg-emerald-600 text-white"
                            : isDark
                              ? "bg-slate-800 text-slate-300"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        RWY {rwy.runway}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase ${
                          isRec
                            ? "text-emerald-600 dark:text-emerald-400"
                            : textSub
                        }`}
                      >
                        {isRec ? "Utama" : "Alternatif"}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div>
                        <p className={`text-[11px] font-medium ${textSub}`}>
                          {isHeadwind ? "Headwind" : "Tailwind"}
                        </p>
                        <p
                          className={`font-mono text-base sm:text-lg font-extrabold tabular-nums leading-tight ${
                            isHeadwind
                              ? "text-emerald-600 dark:text-emerald-400"
                              : rwy.tailwind >= 8
                                ? "text-rose-500"
                                : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {isHeadwind ? `+${rwy.headwind}` : `-${rwy.tailwind}`}{" "}
                          <span className="text-xs font-semibold">kt</span>
                        </p>
                      </div>

                      <div className={`pt-1.5 border-t ${divider}`}>
                        <p className={`text-[11px] font-medium ${textSub}`}>
                          Crosswind
                        </p>
                        <p
                          className={`font-mono text-sm font-bold tabular-nums ${textMain}`}
                        >
                          {rwy.crosswind} kt{" "}
                          <span
                            className={`font-sans text-[11px] font-normal ${textSub}`}
                          >
                            ({rwy.crosswindSide})
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-snug ${subCard} ${textSub}`}
              >
                <strong className={textMain}>Take Off / Landing:</strong>{" "}
                {rwyRec.reason}{" "}
                {rwyRec.note && (
                  <strong className={`font-bold ${textMain}`}>
                    {rwyRec.note}
                  </strong>
                )}
              </div>

              {/* KETERANGAN KONVENSI HEADWIND / TAILWIND / CROSSWIND (MINIMIZED BY DEFAULT) */}
              <div className={`rounded-xl overflow-hidden ${subCard}`}>
                <button
                  type="button"
                  onClick={() => setIsWindLegendOpen((prev) => !prev)}
                  className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-[11px] font-semibold transition hover:opacity-85 cursor-pointer"
                >
                  <span className={`flex items-center gap-1.5 ${textSub}`}>
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                      ?
                    </span>
                    Keterangan Headwind / Tailwind / Crosswind
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${textSub} ${
                      isWindLegendOpen ? "rotate-180" : ""
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M6 9l6 6 6-6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {isWindLegendOpen && (
                  <div
                    className={`px-3.5 pb-3 pt-2 border-t text-[11px] leading-relaxed space-y-1.5 ${divider} ${textSub}`}
                  >
                    <div className="flex items-start gap-2">
                      <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400 shrink-0">
                        + (Positif):
                      </span>
                      <span>
                        <strong className={textMain}>Headwind</strong> — angin
                        datang dari depan, menguntungkan daya angkat saat{" "}
                        <em>take-off</em> dan <em>landing</em>.
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="font-mono font-extrabold text-amber-600 dark:text-amber-400 shrink-0">
                        - (Negatif):
                      </span>
                      <span>
                        <strong className={textMain}>Tailwind</strong> — angin
                        mendorong dari belakang, memperpanjang jarak{" "}
                        <em>take-off roll</em> dan <em>landing roll</em>.
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="font-mono font-extrabold text-sky-600 dark:text-sky-400 shrink-0">
                        Crosswind:
                      </span>
                      <span>
                        <strong className={textMain}>
                          Angin Samping (Kiri/Kanan)
                        </strong>{" "}
                        — bertiup tegak lurus sumbu landasan, mendorong pesawat
                        keluar dari <em>centerline</em>.
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {rwyRec.warnings.length > 0 && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs space-y-1 border ${
                    rwyRec.decisionFactor === "BELOW_MINIMA"
                      ? isDark
                        ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                        : "bg-rose-50 border-rose-200 text-rose-700"
                      : isDark
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                        : "bg-amber-50 border-amber-200 text-amber-800"
                  }`}
                >
                  {rwyRec.warnings.map((w, idx) => (
                    <p key={idx} className="leading-snug font-medium">
                      ⚠ {w}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ROW 2: KARTU STATUS PESAWAT BERGRADASI + FILTER CHECKLIST + LEGENDA AMAN-AWAS INTERAKTIF */}
        <section className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div>
              <h2 className={`text-sm sm:text-base font-bold ${textMain}`}>
                Status Keamanan Operasional Pesawat
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* DROPDOWN CHECKLIST PESAWAT AKTIF */}
              <div className="relative" ref={aircraftFilterRef}>
                <button
                  type="button"
                  onClick={() => setIsAircraftFilterOpen((prev) => !prev)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border flex items-center gap-1.5 transition cursor-pointer ${subCard} ${textMain} hover:opacity-85`}
                >
                  <span>
                    Pesawat Aktif ({visibleAircraftIds.length}/
                    {ALL_AIRCRAFT_IDS.length})
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    className={`w-3.5 h-3.5 transition-transform ${textSub} ${
                      isAircraftFilterOpen ? "rotate-180" : ""
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M6 9l6 6 6-6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {isAircraftFilterOpen && (
                  <div
                    className={`absolute left-0 md:left-auto md:right-0 mt-2 w-64 rounded-2xl p-3 shadow-xl z-30 space-y-2 ${card}`}
                  >
                    <div
                      className={`flex items-center justify-between pb-2 border-b ${divider}`}
                    >
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider ${textSub}`}
                      >
                        Tampilkan Pesawat
                      </span>
                      <button
                        type="button"
                        onClick={selectAllAircraft}
                        className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        Pilih Semua
                      </button>
                    </div>

                    <div className="space-y-1">
                      {AIRCRAFT_THRESHOLDS.map((cfg) => {
                        const checked = visibleAircraftIds.includes(cfg.id);
                        const isLastChecked =
                          checked && visibleAircraftIds.length === 1;
                        return (
                          <label
                            key={cfg.id}
                            className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-xs transition ${
                              isLastChecked
                                ? "opacity-60 cursor-not-allowed"
                                : isDark
                                  ? "hover:bg-slate-800/80 cursor-pointer"
                                  : "hover:bg-slate-100 cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isLastChecked}
                              onChange={() => toggleAircraftVisibility(cfg.id)}
                              className="w-4 h-4 rounded accent-emerald-600 cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                              <div
                                className={`font-semibold truncate ${textMain}`}
                              >
                                {cfg.name}
                              </div>
                              <div
                                className={`text-[10px] truncate ${textSub}`}
                              >
                                {cfg.subtitle}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* LEGENDA AMAN - AWAS YANG BISA DIKLIK */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`text-[11px] font-medium mr-1 ${textSub}`}>
                  Panduan Status:
                </span>
                {LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => setLegendModalLevel(lvl)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border flex items-center gap-1.5 transition cursor-pointer ${
                      isDark
                        ? LEVEL_META[lvl].darkPill
                        : LEVEL_META[lvl].lightPill
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${LEVEL_META[lvl].dotColor}`}
                    />
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* KARTU GRADASI MODERN (GRID OTOMATIS MENYESUAIKAN JUMLAH PESAWAT AKTIF) */}
          <div
            className={`grid gap-4 ${
              AIRCRAFT_GRID_CLASS[visibleAircraftEvals.length] ??
              "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
            }`}
          >
            {visibleAircraftEvals.map((ac) => {
              const meta = LEVEL_META[ac.status];
              const lastChange = latestTransitionByAircraft[ac.id];
              const isAlert = ac.status !== "AMAN";

              return (
                <button
                  key={ac.id}
                  onClick={() => setSelectedAircraft(ac)}
                  className={`relative overflow-hidden text-left rounded-2xl p-4 text-white bg-gradient-to-br ${meta.cardGradient} shadow-[0_8px_24px_rgba(15,23,42,0.12)] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,23,42,0.18)] transition-all duration-200 flex flex-col justify-between gap-3.5 min-h-[164px] group cursor-pointer`}
                >
                  {/* Ornamen gelombang tipis di latar bawah kartu */}
                  <svg
                    viewBox="0 0 200 70"
                    className="absolute bottom-0 right-0 w-36 h-16 opacity-15 pointer-events-none"
                    preserveAspectRatio="none"
                  >
                    <path
                      d="M0 55 Q 35 20, 75 40 T 150 25 T 200 35 L 200 70 L 0 70 Z"
                      fill="white"
                    />
                  </svg>

                  {/* Top Row: Nama Pesawat + Siluet */}
                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold tracking-tight text-white truncate">
                        {ac.name}
                      </h3>
                      <p className="text-[11px] text-white/85 truncate">
                        {ac.subtitle}
                      </p>
                    </div>
                    <div className="h-10 w-10 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                      <AircraftSilhouette
                        type={ac.type}
                        className="w-7 h-7 text-white"
                      />
                    </div>
                  </div>

                  {/* Bottom Row: Status Besar + Badge Transisi + Penyebab */}
                  <div className="relative z-10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-lg font-black tracking-wide leading-none ${
                            ac.status === "AWAS" ? "animate-pulse" : ""
                          }`}
                        >
                          {ac.status}
                        </span>
                        {lastChange && (
                          <span className="text-[10px] font-bold bg-black/25 px-1.5 py-0.5 rounded-md">
                            {lastChange.from} → {lastChange.to}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full shrink-0">
                        Detail →
                      </span>
                    </div>

                    {isAlert ? (
                      <div className="rounded-lg bg-black/20 px-2.5 py-1.5 text-[11px] text-white/95 leading-snug">
                        <span className="font-bold">Penyebab: </span>
                        <span>{ac.reasons.join(" • ")}</span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-white/90 leading-snug">
                        {ac.reasons.join(" • ")}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* ROW 3: INDIKASI SFC WIND SHEAR (4 KOLOM) + METAR & SPECI (8 KOLOM) */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* SFC WIND SHEAR */}
          <div
            className={`xl:col-span-4 rounded-2xl p-5 flex flex-col justify-between gap-4 ${card}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className={`text-sm sm:text-base font-bold ${textMain}`}>
                  Indikasi SFC Wind Shear
                </h2>
                <p className={`text-xs ${textSub}`}>
                  Horizontal Permukaan • 3 Sensor AWOS
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                  windShear.level === "INDIKASI KUAT"
                    ? "bg-rose-600 text-white animate-pulse"
                    : windShear.level === "POTENSI"
                      ? "bg-amber-500 text-white"
                      : "bg-emerald-500 text-white"
                }`}
              >
                {windShear.level}
              </span>
            </div>

            {/* 3 METRIK UTAMA WIND SHEAR */}
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className={`rounded-xl p-2.5 ${subCard}`}>
                <p className={`text-[11px] font-semibold ${textSub}`}>
                  Δ Vektor
                </p>
                <p
                  className={`font-mono text-lg sm:text-xl font-extrabold mt-0.5 tabular-nums ${textMain}`}
                >
                  {windShear.maxVectorDiff}
                  <span className="text-[11px] font-normal ml-0.5">kt</span>
                </p>
                <p className="text-[10px] font-mono text-indigo-500 dark:text-indigo-400 truncate">
                  {windShear.pairLabel}
                </p>
              </div>

              <div className={`rounded-xl p-2.5 ${subCard}`}>
                <p className={`text-[11px] font-semibold ${textSub}`}>
                  Δ Headwind
                </p>
                <p
                  className={`font-mono text-lg sm:text-xl font-extrabold mt-0.5 tabular-nums ${textMain}`}
                >
                  {windShear.headwindDiff}
                  <span className="text-[11px] font-normal ml-0.5">kt</span>
                </p>
                <p className={`text-[10px] ${textSub}`}>RWY 04 ↔ 22</p>
              </div>

              <div className={`rounded-xl p-2.5 ${subCard}`}>
                <p className={`text-[11px] font-semibold ${textSub}`}>
                  Gust Spread
                </p>
                <p
                  className={`font-mono text-lg sm:text-xl font-extrabold mt-0.5 tabular-nums ${textMain}`}
                >
                  {windShear.maxGustSpread}
                  <span className="text-[11px] font-normal ml-0.5">kt</span>
                </p>
                <p className={`text-[10px] ${textSub}`}>Max WGS–WS</p>
              </div>
            </div>

            {/* STRIP PEMBACAAN 3 SENSOR ANGIN */}
            <div
              className={`grid grid-cols-3 divide-x rounded-xl py-2 text-center ${subCard} ${
                isDark ? "divide-[#222c3c]" : "divide-slate-200/80"
              }`}
            >
              {(
                [
                  { label: "RWY 04", data: windShear.sensors.rwy04 },
                  { label: "MID", data: windShear.sensors.mid },
                  { label: "RWY 22", data: windShear.sensors.rwy22 },
                ] as const
              ).map((s) => (
                <div key={s.label} className="px-1.5">
                  <p className={`text-[10px] font-bold ${textSub}`}>
                    {s.label}
                  </p>
                  <p
                    className={`font-mono text-xs font-bold tabular-nums mt-0.5 ${textMain}`}
                  >
                    {s.data.wd ?? "-"}°/{s.data.ws ?? "-"}kt
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className={`text-xs leading-relaxed ${textSub}`}>
                {windShear.summary}
              </p>

              {/* Kotak Rumus Vektor & Headwind */}
              {/* Kotak Rumus Vektor & Headwind (Minimized by default) */}
              <div className={`rounded-xl overflow-hidden ${subCard}`}>
                <button
                  type="button"
                  onClick={() => setIsShearFormulaOpen((prev) => !prev)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11px] font-semibold transition hover:opacity-85 cursor-pointer"
                >
                  <span className={`flex items-center gap-1.5 ${textSub}`}>
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                      ƒ
                    </span>
                    Rumus Perhitungan ΔVektor &amp; ΔHeadwind
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${textSub} ${
                      isShearFormulaOpen ? "rotate-180" : ""
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path
                      d="M6 9l6 6 6-6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {isShearFormulaOpen && (
                  <div
                    className={`px-3 pb-2.5 pt-2 border-t space-y-1.5 font-mono text-[11px] ${divider} ${textSub}`}
                  >
                    {/* Rumus Δ Vektor */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div
                        className={`inline-flex items-center font-semibold ${textMain}`}
                      >
                        <span className="mr-1.5">ΔV =</span>
                        <span className="inline-flex items-stretch">
                          <svg
                            viewBox="0 0 12 18"
                            className="h-[1.2em] w-[0.75em] shrink-0"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M1 10.5 L4.5 16.5 L11.5 0.75" />
                          </svg>
                          <span className="border-t-[1.5px] border-current pl-0.5 pt-[1px] leading-tight">
                            V₁² + V₂² − 2·V₁·V₂·cos Δθ
                          </span>
                        </span>
                      </div>
                      <span className="text-[10px] opacity-75">
                        V: kt • Δθ: selisih arah (°)
                      </span>
                    </div>

                    {/* Rumus Δ Headwind */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-1.5 border-t pt-1.5 ${divider}`}
                    >
                      <div className={`font-semibold ${textMain}`}>
                        ΔHW = |V₁·cos(θ₁ − 44.4°) − V₂·cos(θ₂ − 44.4°)|
                      </div>
                      <span className="text-[10px] opacity-75">
                        44.4°: heading RWY 04
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div
                className={`flex flex-wrap items-center justify-between gap-1 pt-2 border-t text-[11px] font-mono ${divider} ${textSub}`}
              >
                <span>Potensi ≥15 kt • Kuat ≥20 kt</span>
                {windShear.maxDirDiff !== null && (
                  <span>ΔArah: {windShear.maxDirDiff}°</span>
                )}
              </div>
            </div>
          </div>

          {/* METAR & SPECI TERPISAH DENGAN AUTO-DECODE + COPY */}
          <div className="xl:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* METAR TERBARU */}
            {(() => {
              const metarChips = metar.isAvailable
                ? parseMetarQuick(metar.rawMetar)
                : [];
              const metarAge = formatRelativeAge(metar.logTimestamp);
              return (
                <div
                  className={`rounded-2xl p-5 flex flex-col justify-between gap-3.5 border-t-4 border-t-emerald-500 ${card}`}
                >
                  {/* Header METAR */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-extrabold tracking-wider bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          METAR
                        </span>
                        <h2
                          className={`text-sm sm:text-base font-bold ${textMain}`}
                        >
                          Laporan Rutin
                        </h2>
                      </div>
                      {metar.isAvailable && (
                        <p className={`text-xs font-mono mt-1 ${textSub}`}>
                          {metar.logTimeWita} ({metar.logTimeUtc})
                          {metarAge && (
                            <span className="ml-1.5 font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                              • {metarAge}
                            </span>
                          )}
                        </p>
                      )}
                    </div>

                    {metar.isAvailable && (
                      <button
                        onClick={() =>
                          handleCopyReport("METAR", metar.rawMetar)
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                          copiedReport === "METAR"
                            ? "bg-emerald-500 text-white border-emerald-500"
                            : `${subCard} ${textSub} hover:text-indigo-500`
                        }`}
                      >
                        {copiedReport === "METAR" ? "Tersalin ✓" : "Salin"}
                      </button>
                    )}
                  </div>

                  {/* Kode Mentah METAR */}
                  <div
                    className={`rounded-xl p-3.5 font-mono text-xs sm:text-sm font-semibold leading-relaxed break-words select-all ${subCard} ${textMain}`}
                  >
                    {metar.rawMetar}
                  </div>

                  {/* Ringkasan Decode Cepat */}
                  {metarChips.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {metarChips.map((chip) => (
                        <span
                          key={chip.label}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border ${
                            chip.tone === "alert"
                              ? isDark
                                ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                                : "bg-amber-50 border-amber-200 text-amber-800"
                              : `${subCard} ${textSub}`
                          }`}
                        >
                          <span className="font-semibold opacity-75">
                            {chip.label}:
                          </span>
                          <strong
                            className={`font-mono ${
                              chip.tone === "alert" ? "" : textMain
                            }`}
                          >
                            {chip.value}
                          </strong>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className={`text-xs ${textSub}`}>
                      Stasiun {WALS_CONFIG.icao} • Update berkala 30 menit
                    </p>
                  )}
                </div>
              );
            })()}

            {/* SPECI TERBARU */}
            {(() => {
              const speciChips = speci.isAvailable
                ? parseMetarQuick(speci.rawMetar)
                : [];
              const speciAge = formatRelativeAge(speci.logTimestamp);
              return (
                <div
                  className={`rounded-2xl p-5 flex flex-col justify-between gap-3.5 border-t-4 ${
                    speci.isAvailable
                      ? "border-t-amber-500"
                      : isDark
                        ? "border-t-slate-700"
                        : "border-t-slate-300"
                  } ${card}`}
                >
                  {/* Header SPECI */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold tracking-wider ${
                            speci.isAvailable
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                              : isDark
                                ? "bg-slate-800 text-slate-400"
                                : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          SPECI
                        </span>
                        <h2
                          className={`text-sm sm:text-base font-bold ${textMain}`}
                        >
                          Laporan Khusus
                        </h2>
                      </div>
                      {speci.isAvailable ? (
                        <p className={`text-xs font-mono mt-1 ${textSub}`}>
                          {speci.logTimeWita} ({speci.logTimeUtc})
                          {speciAge && (
                            <span className="ml-1.5 font-sans font-semibold text-amber-600 dark:text-amber-400">
                              • {speciAge}
                            </span>
                          )}
                        </p>
                      ) : (
                        <p className={`text-xs mt-1 ${textSub}`}>
                          Perubahan cuaca signifikan • {WALS_CONFIG.icao}
                        </p>
                      )}
                    </div>

                    {speci.isAvailable && (
                      <button
                        onClick={() =>
                          handleCopyReport("SPECI", speci.rawMetar)
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                          copiedReport === "SPECI"
                            ? "bg-amber-500 text-white border-amber-500"
                            : `${subCard} ${textSub} hover:text-indigo-500`
                        }`}
                      >
                        {copiedReport === "SPECI" ? "Tersalin ✓" : "Salin"}
                      </button>
                    )}
                  </div>

                  {/* Isi SPECI atau Empty State Bersih */}
                  {speci.isAvailable ? (
                    <>
                      <div
                        className={`rounded-xl p-3.5 font-mono text-xs sm:text-sm font-semibold leading-relaxed break-words select-all ${subCard} ${textMain}`}
                      >
                        {speci.rawMetar}
                      </div>

                      {speciChips.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {speciChips.map((chip) => (
                            <span
                              key={chip.label}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border ${
                                chip.tone === "alert"
                                  ? isDark
                                    ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                                    : "bg-amber-50 border-amber-200 text-amber-800"
                                  : `${subCard} ${textSub}`
                              }`}
                            >
                              <span className="font-semibold opacity-75">
                                {chip.label}:
                              </span>
                              <strong
                                className={`font-mono ${
                                  chip.tone === "alert" ? "" : textMain
                                }`}
                              >
                                {chip.value}
                              </strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div
                      className={`flex-1 rounded-xl p-4 flex flex-col items-center justify-center text-center gap-1.5 ${subCard}`}
                    >
                      <span className="h-8 w-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-sm font-bold">
                        ✓
                      </span>
                      <p className={`text-xs sm:text-sm font-bold ${textMain}`}>
                        Belum Ada SPECI Tercatat
                      </p>
                      <p className={`text-xs max-w-xs ${textSub}`}>
                        Tidak ada perubahan cuaca signifikan yang memicu
                        penerbitan laporan khusus.
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </section>

        {/* ROW 4: HISTORI PERUBAHAN STATUS 30 MENIT (DEFAULT MINIMIZED) */}
        <section className={`rounded-2xl overflow-hidden mb-6 ${card}`}>
          <button
            onClick={() => setIsHistoryOpen((prev) => !prev)}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left transition hover:opacity-90 cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className={`text-sm font-bold ${textMain}`}>
                Histori Perubahan Status (30 Menit Terakhir)
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                {visibleStatusHistory.length} event
              </span>
              {!isHistoryOpen && visibleStatusHistory.length > 0 && (
                <span className={`hidden md:inline text-xs ${textSub}`}>
                  Terakhir: {visibleStatusHistory[0].aircraftName} (
                  {visibleStatusHistory[0].from} →{" "}
                  <strong
                    className={
                      isDark
                        ? LEVEL_META[visibleStatusHistory[0].to].darkText
                        : LEVEL_META[visibleStatusHistory[0].to].lightText
                    }
                  >
                    {visibleStatusHistory[0].to}
                  </strong>
                  : {visibleStatusHistory[0].reason}) •{" "}
                  {visibleStatusHistory[0].timeLabel}
                </span>
              )}
            </div>

            <span
              className={`text-xs font-semibold flex items-center gap-1 shrink-0 ${textSub}`}
            >
              {isHistoryOpen ? "Sembunyikan" : "Tampilkan"}
              <svg
                viewBox="0 0 24 24"
                className={`w-4 h-4 transition-transform ${isHistoryOpen ? "rotate-180" : ""}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  d="M6 9l6 6 6-6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>

          {isHistoryOpen && (
            <div className={`px-5 pb-5 pt-3 border-t ${divider}`}>
              {visibleStatusHistory.length === 0 ? (
                <p className={`text-xs py-6 text-center ${textSub}`}>
                  Tidak ada perubahan status dalam 30 menit terakhir. Seluruh
                  kategori pesawat aktif stabil.
                </p>
              ) : (
                <div className="space-y-3">
                  {visibleStatusHistory.map((item) => (
                    <div
                      key={item.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl px-4 py-3 ${subCard}`}
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <span
                          className={`h-8 w-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 ${LEVEL_META[item.to].dotColor}`}
                        >
                          {item.to[0]}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`text-xs font-bold ${textMain}`}>
                              {item.aircraftName}
                            </span>
                            <span
                              className={`text-[11px] font-semibold ${textSub}`}
                            >
                              {item.from} →{" "}
                              <strong
                                className={
                                  isDark
                                    ? LEVEL_META[item.to].darkText
                                    : LEVEL_META[item.to].lightText
                                }
                              >
                                {item.to}
                              </strong>
                            </span>
                          </div>
                          <p
                            className={`text-xs mt-0.5 leading-snug ${textSub}`}
                          >
                            <strong className={textMain}>Penyebab: </strong>
                            {item.to === "AMAN"
                              ? "Parameter cuaca kembali di bawah ambang batas."
                              : item.reason}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`font-mono text-[11px] shrink-0 self-end sm:self-auto ${textSub}`}
                      >
                        {item.timeLabel}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* =====================================================================
          MODAL 1: PANDUAN LEGENDA AMAN - AWAS INTERAKTIF (SAAT LEGENDA DIKLIK)
          ===================================================================== */}
      {legendModalLevel && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={() => setLegendModalLevel(null)}
        >
          <div
            className={`rounded-2xl max-w-3xl w-full max-h-[90dvh] overflow-y-auto shadow-2xl ${card}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* BANNER GRADASI SESUAI LEVEL YANG DIPILIH */}
            <div
              className={`bg-gradient-to-r ${LEVEL_META[legendModalLevel].bannerGradient} px-6 py-5 text-white flex items-start justify-between gap-4`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-white/80">
                  Panduan Status Operasional • {WALS_CONFIG.icao}
                </p>
                <div className="flex items-center gap-2.5 mt-1">
                  <h3 className="text-2xl font-black tracking-wide">
                    STATUS {legendModalLevel}
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/20">
                    {LEVEL_META[legendModalLevel].shortDesc}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setLegendModalLevel(null)}
                className="h-8 w-8 rounded-full bg-white/20 hover:bg-white/30 text-white font-bold flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Tutup"
              >
                ✕
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* TAB PINDAH ANTAR LEVEL AMAN - AWAS */}
              <div className="grid grid-cols-4 gap-2">
                {LEVELS.map((lvl) => {
                  const active = legendModalLevel === lvl;
                  return (
                    <button
                      key={lvl}
                      onClick={() => setLegendModalLevel(lvl)}
                      className={`py-2 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 border ${
                        active
                          ? `bg-gradient-to-r ${LEVEL_META[lvl].bannerGradient} text-white border-transparent shadow-sm`
                          : `${subCard} ${textSub} hover:opacity-80`
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          active ? "bg-white" : LEVEL_META[lvl].dotColor
                        }`}
                      />
                      {lvl}
                    </button>
                  );
                })}
              </div>

              {/* DAMPAK & IMBAUAN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className={`rounded-xl p-4 ${subCard}`}>
                  <h4
                    className={`text-xs font-bold uppercase tracking-wider ${textMain}`}
                  >
                    Dampak Operasional
                  </h4>
                  <p className={`text-xs mt-1.5 leading-relaxed ${textSub}`}>
                    {STATUS_DESCRIPTIONS[legendModalLevel].impact}
                  </p>
                </div>

                <div className={`rounded-xl p-4 ${subCard}`}>
                  <h4
                    className={`text-xs font-bold uppercase tracking-wider ${textMain}`}
                  >
                    Imbauan Operasional
                  </h4>
                  <p className={`text-xs mt-1.5 leading-relaxed ${textSub}`}>
                    {STATUS_DESCRIPTIONS[legendModalLevel].advisory}
                  </p>
                </div>
              </div>

              {/* TABEL AMBANG BATAS 5 PESAWAT UNTUK LEVEL YANG DIPILIH */}
              <div>
                <h4
                  className={`text-xs font-bold uppercase tracking-wider mb-2.5 ${textMain}`}
                >
                  Kriteria Ambang Batas ({legendModalLevel}) per Kategori
                  Pesawat
                </h4>

                {legendModalLevel === "AMAN" ? (
                  <div
                    className={`rounded-xl p-4 text-xs leading-relaxed ${subCard} ${textSub}`}
                  >
                    Status{" "}
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      AMAN
                    </strong>{" "}
                    berlaku apabila seluruh parameter angin (Crosswind,
                    Tailwind, Gust), visibilitas, dan vektor Wind Shear berada
                    di bawah ambang batas <strong>WASPADA</strong> serta tidak
                    terdeteksi aktivitas petir/badai guntur (
                    <code className="font-mono">LTG / TS</code>).
                  </div>
                ) : (
                  <div
                    className={`overflow-x-auto rounded-xl border ${divider}`}
                  >
                    <table className="w-full text-left text-xs">
                      <thead
                        className={`${subCard} text-[10px] uppercase ${textSub}`}
                      >
                        <tr>
                          <th className="px-3.5 py-2.5">Pesawat</th>
                          <th className="px-3.5 py-2.5">Crosswind</th>
                          <th className="px-3.5 py-2.5">Tailwind</th>
                          <th className="px-3.5 py-2.5">Gust / Angin</th>
                          <th className="px-3.5 py-2.5">Visibility</th>
                        </tr>
                      </thead>
                      <tbody
                        className={`divide-y ${isDark ? "divide-[#222c3c]" : "divide-slate-100"}`}
                      >
                        {AIRCRAFT_THRESHOLDS.map((cfg) => {
                          const t =
                            legendModalLevel === "WASPADA"
                              ? cfg.waspada
                              : legendModalLevel === "SIAGA"
                                ? cfg.siaga
                                : cfg.awas;
                          return (
                            <tr key={cfg.id}>
                              <td
                                className={`px-3.5 py-2.5 font-bold whitespace-nowrap ${textMain}`}
                              >
                                {cfg.name}
                              </td>
                              <td
                                className={`px-3.5 py-2.5 font-mono ${textSub}`}
                              >
                                {cfg.type === "heli" ? "-" : `≥ ${t.xw} kt`}
                              </td>
                              <td
                                className={`px-3.5 py-2.5 font-mono ${textSub}`}
                              >
                                {cfg.type === "heli" ? "-" : `≥ ${t.tw} kt`}
                              </td>
                              <td
                                className={`px-3.5 py-2.5 font-mono ${textSub}`}
                              >
                                ≥ {t.gust} kt
                              </td>
                              <td
                                className={`px-3.5 py-2.5 font-mono ${textSub}`}
                              >
                                &lt; {t.vis} m
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {legendModalLevel === "WASPADA" && (
                  <p className={`text-[11px] mt-2 ${textSub}`}>
                    * Status <strong>WASPADA</strong> juga aktif otomatis saat
                    terdeteksi aktivitas Lightning (
                    <code className="font-mono">LTG</code>) di sensor MID.
                  </p>
                )}
                {legendModalLevel === "SIAGA" && (
                  <p className={`text-[11px] mt-2 ${textSub}`}>
                    * Status <strong>SIAGA</strong> juga aktif otomatis saat
                    terdeteksi Thunderstorm (
                    <code className="font-mono">TS</code>) di RWY 04/22 atau
                    Potensi SFC Wind Shear (10–14 kt).
                  </p>
                )}
                {legendModalLevel === "AWAS" && (
                  <p className={`text-[11px] mt-2 ${textSub}`}>
                    * Status <strong>AWAS</strong> juga aktif otomatis saat
                    terdeteksi Indikasi Kuat SFC Wind Shear (Δvektor / Δheadwind
                    ≥ 15 kt).
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: DETAIL INFO OPERASIONAL PESAWAT (SAAT KARTU PESAWAT DIKLIK)
          ===================================================================== */}
      {selectedAircraft && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={() => setSelectedAircraft(null)}
        >
          <div
            className={`rounded-2xl max-w-2xl w-full max-h-[90dvh] overflow-y-auto shadow-2xl ${card}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* HEADER GRADASI PESAWAT */}
            <div
              className={`bg-gradient-to-r ${LEVEL_META[selectedAircraft.status].bannerGradient} px-6 py-5 text-white flex items-center justify-between gap-4`}
            >
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                  <AircraftSilhouette
                    type={selectedAircraft.type}
                    className="w-8 h-8 text-white"
                  />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/80">
                    Info Operasional • RWY {rwyRec.recommended} (
                    {WALS_CONFIG.icao})
                  </p>
                  <h3 className="text-xl font-extrabold leading-tight">
                    {selectedAircraft.name}
                  </h3>
                  <p className="text-xs text-white/85">
                    {selectedAircraft.subtitle}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedAircraft(null)}
                className="h-8 w-8 rounded-full bg-white/20 hover:bg-white/30 text-white font-bold flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Tutup"
              >
                ✕
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* STEPPER 4 LEVEL STATUS */}
              <div className="grid grid-cols-4 gap-2">
                {LEVELS.map((lvl) => {
                  const isCurrent = selectedAircraft.status === lvl;
                  return (
                    <div
                      key={lvl}
                      className={`rounded-xl py-2 px-2 text-center border text-xs font-extrabold ${
                        isCurrent
                          ? `bg-gradient-to-r ${LEVEL_META[lvl].bannerGradient} text-white border-transparent shadow-sm`
                          : `${subCard} ${textSub} opacity-60`
                      }`}
                    >
                      {lvl}
                    </div>
                  );
                })}
              </div>

              {/* PENYEBAB STATUS SAAT INI & PERUBAHAN TERAKHIR */}
              <div className={`rounded-xl p-4 space-y-2.5 ${subCard}`}>
                <div>
                  <p
                    className={`text-xs font-bold uppercase tracking-wider ${textMain}`}
                  >
                    Penyebab Status {selectedAircraft.status}
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {selectedAircraft.reasons.map((r, i) => (
                      <li
                        key={i}
                        className={`text-xs flex items-start gap-2 ${textSub}`}
                      >
                        <span
                          className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${LEVEL_META[selectedAircraft.status].dotColor}`}
                        />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {selectedAircraftLastChange && (
                  <div className={`pt-2.5 border-t text-xs ${divider}`}>
                    <span className={`font-bold ${textMain}`}>
                      Perubahan Terakhir (30 mnt):{" "}
                    </span>
                    <span className={textSub}>
                      {selectedAircraftLastChange.from} →{" "}
                      <strong
                        className={
                          isDark
                            ? LEVEL_META[selectedAircraftLastChange.to].darkText
                            : LEVEL_META[selectedAircraftLastChange.to]
                                .lightText
                        }
                      >
                        {selectedAircraftLastChange.to}
                      </strong>{" "}
                      pukul {selectedAircraftLastChange.timeLabel} (
                      {selectedAircraftLastChange.to === "AMAN"
                        ? "Parameter cuaca kembali normal"
                        : selectedAircraftLastChange.reason}
                      )
                    </span>
                  </div>
                )}
              </div>

              {/* DAMPAK & IMBAUAN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className={`rounded-xl p-4 ${subCard}`}>
                  <h4
                    className={`text-xs font-bold uppercase tracking-wider ${textMain}`}
                  >
                    Dampak Operasional
                  </h4>
                  <p className={`text-xs mt-1.5 leading-relaxed ${textSub}`}>
                    {selectedAircraft.impact}
                  </p>
                </div>

                <div className={`rounded-xl p-4 ${subCard}`}>
                  <h4
                    className={`text-xs font-bold uppercase tracking-wider ${textMain}`}
                  >
                    Imbauan Operasional
                  </h4>
                  <p className={`text-xs mt-1.5 leading-relaxed ${textSub}`}>
                    {selectedAircraft.advisory}
                  </p>
                </div>
              </div>

              {/* AMBANG BATAS KHUSUS PESAWAT INI */}
              {selectedAircraftCfg && (
                <div>
                  <h4
                    className={`text-xs font-bold uppercase tracking-wider mb-2 ${textMain}`}
                  >
                    Ambang Batas {selectedAircraft.name}
                  </h4>
                  <div
                    className={`overflow-x-auto rounded-xl border ${divider}`}
                  >
                    <table className="w-full text-left text-xs">
                      <thead
                        className={`${subCard} text-[10px] uppercase ${textSub}`}
                      >
                        <tr>
                          <th className="px-3.5 py-2.5">Level</th>
                          <th className="px-3.5 py-2.5">Crosswind</th>
                          <th className="px-3.5 py-2.5">Tailwind</th>
                          <th className="px-3.5 py-2.5">Gust</th>
                          <th className="px-3.5 py-2.5">Visibility</th>
                        </tr>
                      </thead>
                      <tbody
                        className={`divide-y ${isDark ? "divide-[#222c3c]" : "divide-slate-100"}`}
                      >
                        {(["WASPADA", "SIAGA", "AWAS"] as const).map((lvl) => {
                          const t =
                            lvl === "WASPADA"
                              ? selectedAircraftCfg.waspada
                              : lvl === "SIAGA"
                                ? selectedAircraftCfg.siaga
                                : selectedAircraftCfg.awas;
                          return (
                            <tr
                              key={lvl}
                              className={
                                selectedAircraft.status === lvl
                                  ? isDark
                                    ? "bg-slate-800/50"
                                    : "bg-slate-50"
                                  : ""
                              }
                            >
                              <td className="px-3.5 py-2.5 font-extrabold">
                                <span
                                  className={
                                    isDark
                                      ? LEVEL_META[lvl].darkText
                                      : LEVEL_META[lvl].lightText
                                  }
                                >
                                  {lvl}
                                </span>
                              </td>
                              <td
                                className={`px-3.5 py-2.5 font-mono ${textSub}`}
                              >
                                {selectedAircraftCfg.type === "heli"
                                  ? "-"
                                  : `≥ ${t.xw} kt`}
                              </td>
                              <td
                                className={`px-3.5 py-2.5 font-mono ${textSub}`}
                              >
                                {selectedAircraftCfg.type === "heli"
                                  ? "-"
                                  : `≥ ${t.tw} kt`}
                              </td>
                              <td
                                className={`px-3.5 py-2.5 font-mono ${textSub}`}
                              >
                                ≥ {t.gust} kt
                              </td>
                              <td
                                className={`px-3.5 py-2.5 font-mono ${textSub}`}
                              >
                                &lt; {t.vis} m
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
