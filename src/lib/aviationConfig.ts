// lib/aviationConfig.ts

export type SensorKey = "site04" | "middle" | "site22";
export type TrendInterval = 1 | 5 | 10 | 30 | 60;
export type SafetyLevel = "AMAN" | "WASPADA" | "SIAGA" | "AWAS";
export type WindShearLevel = "NORMAL" | "POTENSI" | "INDIKASI KUAT";
export type RunwayDecisionFactor =
  | "PREFERENTIAL"
  | "WIND"
  | "VISIBILITY_OVERRIDE"
  | "BELOW_MINIMA";

export interface AwosRawRow {
  id: number;
  received_at: string;
  site04_wd?: number | string | null;
  site04_ws?: number | string | null;
  site04_wgd?: number | string | null;
  site04_wgs?: number | string | null;
  site04_temp?: number | string | null;
  site04_dewp?: number | string | null;
  site04_rh?: number | string | null;
  site04_qnh?: number | string | null;
  site04_da?: number | string | null;
  site04_rain?: number | string | null;
  site04_vis?: number | string | null;
  site04_rvr?: number | string | null;
  site04_sky?: string | null;
  site04_pw?: string | null;
  site04_ltx?: string | null;

  middle_wd?: number | string | null;
  middle_ws?: number | string | null;
  middle_wgd?: number | string | null;
  middle_wgs?: number | string | null;
  middle_temp?: number | string | null;
  middle_dewp?: number | string | null;
  middle_rh?: number | string | null;
  middle_qnh?: number | string | null;
  middle_da?: number | string | null;
  middle_rain?: number | string | null;
  middle_sol?: number | string | null;
  middle_ltx?: string | null;

  site22_wd?: number | string | null;
  site22_ws?: number | string | null;
  site22_wgd?: number | string | null;
  site22_wgs?: number | string | null;
  site22_temp?: number | string | null;
  site22_dewp?: number | string | null;
  site22_rh?: number | string | null;
  site22_qnh?: number | string | null;
  site22_da?: number | string | null;
  site22_rain?: number | string | null;
  site22_vis?: number | string | null;
  site22_rvr?: number | string | null;
  site22_sky?: string | null;
  site22_pw?: string | null;
  site22_ltx?: string | null;
}

export interface SensorReading {
  wd: number | null;
  ws: number | null;
  wgd: number | null;
  wgs: number | null;
  temp: number | null;
  dewp: number | null;
  rh: number | null;
  qnh: number | null;
  da: number | null;
  rain: number | null;
  vis: number | null;
  rvr: number | null;
  sky: string;
  pw: string;
  ltx: string;
}

export interface RunwayWindResult {
  runway: "04" | "22";
  heading: number;
  windDir: number | null;
  windSpeed: number | null;
  gustSpeed: number | null;
  headwind: number; // positif = headwind, negatif = tailwind
  tailwind: number; // >= 0
  crosswind: number; // magnitudo >= 0
  crosswindSide: "Kanan" | "Kiri" | "Lurus";
  gustCrosswind: number;
}

export interface RunwayRecommendation {
  recommended: "04" | "22";
  isCalm: boolean;
  decisionFactor: RunwayDecisionFactor;
  reason: string;
  note?: string;
  warnings: string[];
  windShift10m: number;
  isWindUnstable: boolean;
  minVisibility: number | null;
  rwy04: RunwayWindResult;
  rwy22: RunwayWindResult;
}

export interface WindShearResult {
  level: WindShearLevel;
  maxVectorDiff: number;
  headwindDiff: number;
  maxGustSpread: number;
  maxDirDiff: number | null;
  pairLabel: string;
  summary: string;
  sensors: {
    rwy04: { wd: number | null; ws: number | null };
    mid: { wd: number | null; ws: number | null };
    rwy22: { wd: number | null; ws: number | null };
  };
}

export interface AircraftThreshold {
  id: string;
  name: string;
  subtitle: string;
  type: "jet" | "military" | "turboprop" | "light" | "heli";
  waspada: {
    xw: number;
    tw: number;
    gust: number;
    vis: number;
    dirShift5m?: number;
  };
  siaga: { xw: number; tw: number; gust: number; vis: number };
  awas: { xw: number; tw: number; gust: number; vis: number };
}

export interface AircraftEvaluation {
  id: string;
  name: string;
  subtitle: string;
  type: AircraftThreshold["type"];
  status: SafetyLevel;
  reasons: string[];
  impact: string;
  advisory: string;
}

export interface StatusHistoryItem {
  id: string;
  aircraftId: string;
  aircraftName: string;
  from: SafetyLevel;
  to: SafetyLevel;
  timestamp: string;
  timeLabel: string;
  reason: string;
}

// === KONFIGURASI RESMI AIP WALS (AIRAC AMDT 170) ===
export const WALS_CONFIG = {
  icao: "WALS",
  name: "Bandar Udara APT Pranoto Samarinda",
  station: "Stasiun Meteorologi Kelas II APT Pranoto",
  elevationFt: 73,
  runwayDimension: "2.250 × 45 m (Asphalt)",
  rwy04Heading: 44.4,
  rwy22Heading: 224.4,
  lightWindThresholdKt: 5,
  preferentialRunway: "04" as const,
  windShiftAlertDeg: 60,
  rnpMinimaVis: {
    rwy04LnavVnav: 2800,
    rwy04Lnav: 3500,
    rwy22Lnav: 3900,
    circlingAB: 4400,
    circlingCD: 5000,
  },
};

export const TREND_INTERVALS: { value: TrendInterval; label: string }[] = [
  { value: 1, label: "1 Menit" },
  { value: 5, label: "5 Menit" },
  { value: 10, label: "10 Menit" },
  { value: 30, label: "30 Menit" },
  { value: 60, label: "1 Jam" },
];

// === AMBANG BATAS 5 KATEGORI PESAWAT (BISA DISESUAIKAN DENGAN SOP LOKAL) ===
export const AIRCRAFT_THRESHOLDS: AircraftThreshold[] = [
  {
    id: "airbus-boeing",
    name: "Airbus / Boeing",
    subtitle: "Jet Komersial (A320 / B737)",
    type: "jet",
    waspada: { xw: 15, tw: 5, gust: 20, vis: 4000 },
    siaga: { xw: 22, tw: 8, gust: 28, vis: 3000 },
    awas: { xw: 30, tw: 10, gust: 35, vis: 2000 },
  },
  {
    id: "hercules",
    name: "Hercules",
    subtitle: "Militer Turboprop (C-130)",
    type: "military",
    waspada: { xw: 15, tw: 5, gust: 20, vis: 4000 },
    siaga: { xw: 20, tw: 8, gust: 25, vis: 3000 },
    awas: { xw: 28, tw: 10, gust: 32, vis: 2000 },
  },
  {
    id: "atr",
    name: "ATR",
    subtitle: "Regional Turboprop (ATR 72)",
    type: "turboprop",
    waspada: { xw: 12, tw: 5, gust: 18, vis: 4000 },
    siaga: { xw: 18, tw: 8, gust: 25, vis: 3000 },
    awas: { xw: 25, tw: 10, gust: 30, vis: 2000 },
  },
  {
    id: "cessna",
    name: "Cessna",
    subtitle: "Light Prop (C208B / C172)",
    type: "light",
    waspada: { xw: 8, tw: 4, gust: 14, vis: 5000 },
    siaga: { xw: 12, tw: 7, gust: 18, vis: 3500 },
    awas: { xw: 15, tw: 10, gust: 22, vis: 2800 },
  },
  {
    id: "helikopter",
    name: "Helikopter",
    subtitle: "Rotorcraft (AW139 / Bell)",
    type: "heli",
    waspada: { xw: 15, tw: 15, gust: 15, vis: 5000, dirShift5m: 45 },
    siaga: { xw: 22, tw: 22, gust: 22, vis: 3500 },
    awas: { xw: 30, tw: 30, gust: 30, vis: 2500 },
  },
];

export const STATUS_DESCRIPTIONS: Record<
  SafetyLevel,
  { impact: string; advisory: string }
> = {
  AMAN: {
    impact:
      "Kondisi cuaca permukaan stabil dan berada di bawah ambang batas operasional pesawat.",
    advisory:
      "Operasi take-off dan landing dapat berlangsung normal sesuai prosedur standar ATC.",
  },
  WASPADA: {
    impact:
      "Mulai terdeteksi peningkatan angin/crosswind, perubahan arah angin, atau penurunan jarak pandang.",
    advisory:
      "Pilot dan ATC meningkatkan kewaspadaan. Forecaster memantau tren AWOS secara berkala.",
  },
  SIAGA: {
    impact:
      "Perubahan cuaca signifikan berpotensi memengaruhi stabilitas pendekatan (approach) dan fase take-off/landing.",
    advisory:
      "Pertimbangkan penyesuaian RWY IN USE, lakukan stabilised approach monitoring, dan siapkan penerbitan SPECI.",
  },
  AWAS: {
    impact:
      "Cuaca permukaan berpotensi membahayakan keselamatan penerbangan (crosswind/tailwind tinggi, visibilitas di bawah minima, atau indikasi wind shear kuat).",
    advisory:
      "Pertimbangkan penundaan take-off/landing atau holding sementara. ATC menyampaikan pembaruan cuaca secara real-time kepada pilot.",
  },
};

const LEVEL_RANK: Record<SafetyLevel, number> = {
  AMAN: 0,
  WASPADA: 1,
  SIAGA: 2,
  AWAS: 3,
};

// === HELPERS NUMERIK & SUDUT ===
export function toNum(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === "" || val === "-")
    return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(((((b - a) % 360) + 540) % 360) - 180);
  return round1(diff);
}

export function getCompassLabel(deg: number | null): string {
  if (deg === null) return "-";
  const dirs = [
    "UTARA",
    "TIMUR LAUT",
    "TIMUR",
    "TENGGARA",
    "SELATAN",
    "BARAT DAYA",
    "BARAT",
    "BARAT LAUT",
  ];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

export function extractSensor(
  row: AwosRawRow | undefined,
  sensor: SensorKey,
): SensorReading {
  if (!row) {
    return {
      wd: null,
      ws: null,
      wgd: null,
      wgs: null,
      temp: null,
      dewp: null,
      rh: null,
      qnh: null,
      da: null,
      rain: null,
      vis: null,
      rvr: null,
      sky: "-",
      pw: "-",
      ltx: "",
    };
  }

  if (sensor === "site04") {
    return {
      wd: toNum(row.site04_wd),
      ws: toNum(row.site04_ws),
      wgd: toNum(row.site04_wgd),
      wgs: toNum(row.site04_wgs),
      temp: toNum(row.site04_temp),
      dewp: toNum(row.site04_dewp),
      rh: toNum(row.site04_rh),
      qnh: toNum(row.site04_qnh),
      da: toNum(row.site04_da),
      rain: toNum(row.site04_rain),
      vis: toNum(row.site04_vis),
      rvr: toNum(row.site04_rvr),
      sky: row.site04_sky || "-",
      pw: row.site04_pw || "-",
      ltx: row.site04_ltx || "",
    };
  }

  if (sensor === "site22") {
    return {
      wd: toNum(row.site22_wd),
      ws: toNum(row.site22_ws),
      wgd: toNum(row.site22_wgd),
      wgs: toNum(row.site22_wgs),
      temp: toNum(row.site22_temp),
      dewp: toNum(row.site22_dewp),
      rh: toNum(row.site22_rh),
      qnh: toNum(row.site22_qnh),
      da: toNum(row.site22_da),
      rain: toNum(row.site22_rain),
      vis: toNum(row.site22_vis),
      rvr: toNum(row.site22_rvr),
      sky: row.site22_sky || "-",
      pw: row.site22_pw || "-",
      ltx: row.site22_ltx || "",
    };
  }

  // middle tidak punya vis/rvr/sky/pw, fallback ke site04/site22 untuk tampilan cuaca
  return {
    wd: toNum(row.middle_wd),
    ws: toNum(row.middle_ws),
    wgd: toNum(row.middle_wgd),
    wgs: toNum(row.middle_wgs),
    temp: toNum(row.middle_temp),
    dewp: toNum(row.middle_dewp),
    rh: toNum(row.middle_rh),
    qnh: toNum(row.middle_qnh),
    da: toNum(row.middle_da),
    rain: toNum(row.middle_rain),
    vis: toNum(row.site04_vis) ?? toNum(row.site22_vis),
    rvr: toNum(row.site04_rvr) ?? toNum(row.site22_rvr),
    sky: row.site04_sky || row.site22_sky || "-",
    pw: row.site04_pw || row.site22_pw || "-",
    ltx: row.middle_ltx || row.site04_ltx || row.site22_ltx || "",
  };
}

// === PERHITUNGAN RWY IN USE (ANGIN + STABILITAS 10 MNT + VISIBILITY MINIMA) ===
export function calculateRunwayWind(
  runway: "04" | "22",
  windDir: number | null,
  windSpeed: number | null,
  gustSpeed: number | null,
): RunwayWindResult {
  const heading =
    runway === "04" ? WALS_CONFIG.rwy04Heading : WALS_CONFIG.rwy22Heading;

  if (windDir === null || windSpeed === null) {
    return {
      runway,
      heading,
      windDir,
      windSpeed,
      gustSpeed,
      headwind: 0,
      tailwind: 0,
      crosswind: 0,
      crosswindSide: "Lurus",
      gustCrosswind: 0,
    };
  }

  const rad = ((windDir - heading) * Math.PI) / 180;
  const hw = windSpeed * Math.cos(rad);
  const xwSigned = windSpeed * Math.sin(rad);
  const gSpeed = gustSpeed ?? windSpeed;
  const gXw = Math.abs(gSpeed * Math.sin(rad));

  let crosswindSide: "Kanan" | "Kiri" | "Lurus" = "Lurus";
  if (xwSigned > 0.2) crosswindSide = "Kanan";
  else if (xwSigned < -0.2) crosswindSide = "Kiri";

  return {
    runway,
    heading,
    windDir,
    windSpeed,
    gustSpeed,
    headwind: round1(hw),
    tailwind: hw < 0 ? round1(Math.abs(hw)) : 0,
    crosswind: round1(Math.abs(xwSigned)),
    crosswindSide,
    gustCrosswind: round1(gXw),
  };
}

/** Rata-rata vektor angin (u, v) untuk mencegah flip-flop rekomendasi RWY */
function averageVectorWind(
  samples: Array<{ wd: number | null; ws: number | null }>,
): { wd: number | null; ws: number | null } {
  let sumU = 0;
  let sumV = 0;
  let count = 0;

  for (const s of samples) {
    if (s.wd === null || s.ws === null) continue;
    const rad = (s.wd * Math.PI) / 180;
    sumU += s.ws * Math.sin(rad);
    sumV += s.ws * Math.cos(rad);
    count++;
  }

  if (count === 0) return { wd: null, ws: null };

  const meanU = sumU / count;
  const meanV = sumV / count;
  const meanWs = Math.sqrt(meanU * meanU + meanV * meanV);
  const meanWd = ((Math.atan2(meanU, meanV) * 180) / Math.PI + 360) % 360;

  return { wd: round1(meanWd), ws: round1(meanWs) };
}

/**
 * Menerima 1 baris terbaru (AwosRawRow) atau array historis descending (AwosRawRow[]).
 * Jika diberikan array `rows`, sistem otomatis menghitung stabilitas arah angin 10 menit
 * untuk mencegah flip-flop serta menerapkan override visibility minima RNP WALS.
 */
export function getRunwayRecommendation(
  input?: AwosRawRow | AwosRawRow[],
): RunwayRecommendation {
  const rowsDesc = Array.isArray(input) ? input : input ? [input] : [];
  const latestRow = rowsDesc[0];

  const s04 = extractSensor(latestRow, "site04");
  const sMid = extractSensor(latestRow, "middle");
  const s22 = extractSensor(latestRow, "site22");

  // Komponen angin aktual (untuk ditampilkan di kartu RWY 04 & RWY 22)
  const rwy04 = calculateRunwayWind(
    "04",
    s04.wd ?? sMid.wd,
    s04.ws ?? sMid.ws,
    s04.wgs ?? sMid.wgs,
  );
  const rwy22 = calculateRunwayWind(
    "22",
    s22.wd ?? sMid.wd,
    s22.ws ?? sMid.ws,
    s22.wgs ?? sMid.wgs,
  );

  // Ambil jendela data 10 menit terakhir untuk stabilitas arah angin
  const window10m = (() => {
    if (!latestRow || rowsDesc.length <= 1) return rowsDesc;
    const latestMs = new Date(latestRow.received_at).getTime();
    if (Number.isNaN(latestMs)) return rowsDesc.slice(0, 10);
    const cutoffMs = latestMs - 10 * 60 * 1000;
    const filtered = rowsDesc.filter(
      (r) => new Date(r.received_at).getTime() >= cutoffMs,
    );
    return filtered.length > 0 ? filtered : [latestRow];
  })();

  // Hitung rata-rata vektor 10 menit pada masing-masing ujung landasan
  const avg04Vec = averageVectorWind(
    window10m.map((r) => {
      const a = extractSensor(r, "site04");
      const m = extractSensor(r, "middle");
      return { wd: a.wd ?? m.wd, ws: a.ws ?? m.ws };
    }),
  );
  const avg22Vec = averageVectorWind(
    window10m.map((r) => {
      const b = extractSensor(r, "site22");
      const m = extractSensor(r, "middle");
      return { wd: b.wd ?? m.wd, ws: b.ws ?? m.ws };
    }),
  );

  const avgRwy04 = calculateRunwayWind("04", avg04Vec.wd, avg04Vec.ws, null);
  const avgRwy22 = calculateRunwayWind("22", avg22Vec.wd, avg22Vec.ws, null);

  // Deteksi pergeseran arah angin signifikan dalam 10 menit terakhir (saat kecepatan >= 5 kt)
  let windShift10m = 0;
  const refWd = sMid.wd ?? s04.wd ?? s22.wd;
  const refWs = Math.max(sMid.ws ?? 0, s04.ws ?? 0, s22.ws ?? 0);
  if (refWd !== null && refWs >= WALS_CONFIG.lightWindThresholdKt) {
    for (let i = 1; i < window10m.length; i++) {
      const prevMid = extractSensor(window10m[i], "middle");
      const prev04 = extractSensor(window10m[i], "site04");
      const prev22 = extractSensor(window10m[i], "site22");
      const prevWd = prevMid.wd ?? prev04.wd ?? prev22.wd;
      const prevWs = Math.max(prevMid.ws ?? 0, prev04.ws ?? 0, prev22.ws ?? 0);
      if (prevWd !== null && prevWs >= WALS_CONFIG.lightWindThresholdKt) {
        const diff = angleDiffDeg(prevWd, refWd);
        if (diff > windShift10m) windShift10m = diff;
      }
    }
  }
  const isWindUnstable = windShift10m >= WALS_CONFIG.windShiftAlertDeg;

  const warnings: string[] = [];
  if (isWindUnstable) {
    warnings.push(
      `Arah angin bergeser cepat (Δ${windShift10m}° dalam 10 mnt terakhir); tahan pergantian RWY hingga arah stabil.`,
    );
  }

  // Evaluasi visibilitas kedua ujung terhadap minima RNP WALS
  const visValues = [s04.vis, s22.vis].filter((v): v is number => v !== null);
  const minVisibility = visValues.length > 0 ? Math.min(...visValues) : null;

  if (
    s04.vis !== null &&
    s22.vis !== null &&
    Math.abs(s04.vis - s22.vis) >= 1500 &&
    minVisibility !== null &&
    minVisibility < WALS_CONFIG.rnpMinimaVis.rwy22Lnav
  ) {
    warnings.push(
      `Visibilitas antar ujung timpang (RWY 04: ${s04.vis} m, RWY 22: ${s22.vis} m).`,
    );
  }

  // Keputusan dasar dari angin rata-rata 10 menit (deadband 1 kt memihak RWY 04 agar anti flip-flop)
  const maxSpeed = Math.max(rwy04.windSpeed ?? 0, rwy22.windSpeed ?? 0);
  const isCalm = maxSpeed <= WALS_CONFIG.lightWindThresholdKt;

  const hwDiff04vs22 = avgRwy04.headwind - avgRwy22.headwind;
  const windOptimalRunway: "04" | "22" = hwDiff04vs22 >= -1.0 ? "04" : "22";

  let recommended: "04" | "22" = isCalm
    ? WALS_CONFIG.preferentialRunway
    : windOptimalRunway;
  let decisionFactor: RunwayDecisionFactor = isCalm ? "PREFERENTIAL" : "WIND";

  // Layer Override Visibility Minima RNP WALS
  const { rwy04LnavVnav, rwy22Lnav } = WALS_CONFIG.rnpMinimaVis;
  if (minVisibility !== null && minVisibility < rwy04LnavVnav) {
    decisionFactor = "BELOW_MINIMA";
    warnings.push(
      `Visibilitas ${minVisibility} m di bawah minima RNP RWY 04 (${rwy04LnavVnav} m) & RWY 22 (${rwy22Lnav} m).`,
    );
    if (rwy04.tailwind <= WALS_CONFIG.lightWindThresholdKt) {
      recommended = "04";
    }
  } else if (minVisibility !== null && minVisibility < rwy22Lnav) {
    // Visibilitas 2800 - 3899 m: RWY 22 di bawah minima, RWY 04 masih memenuhi LNAV/VNAV
    if (rwy04.tailwind <= WALS_CONFIG.lightWindThresholdKt) {
      recommended = "04";
      decisionFactor = "VISIBILITY_OVERRIDE";
    } else {
      warnings.push(
        `Visibilitas ${minVisibility} m di bawah minima RNP RWY 22 (${rwy22Lnav} m), namun RWY 04 memiliki tailwind ${rwy04.tailwind} kt.`,
      );
    }
  }

  const active = recommended === "04" ? rwy04 : rwy22;
  const usedPersistence = window10m.length >= 3;

  let reason = "";
  if (decisionFactor === "BELOW_MINIMA") {
    reason = `Visibilitas ${minVisibility} m di bawah minima RNP kedua landasan; RWY ${recommended} ditampilkan sebagai acuan angin permukaan`;
  } else if (decisionFactor === "VISIBILITY_OVERRIDE") {
    reason = `Visibilitas ${minVisibility} m di bawah minima RNP RWY 22 (${rwy22Lnav} m); prioritas RWY 04 (minima ${rwy04LnavVnav} m, ${
      rwy04.headwind >= 0
        ? `headwind +${rwy04.headwind} kt`
        : `tailwind ${rwy04.tailwind} kt`
    })`;
  } else if (isCalm) {
    reason = `Angin ringan (≤ ${WALS_CONFIG.lightWindThresholdKt} kt), prioritas RWY ${WALS_CONFIG.preferentialRunway}`;
  } else if (active.headwind >= 0) {
    reason = `Headwind optimal (+${active.headwind} kt${
      usedPersistence ? ", stabil 10 mnt" : ""
    }) dengan crosswind ${active.crosswind} kt dari ${active.crosswindSide}`;
  } else {
    reason = `Tailwind paling minimal (${active.tailwind} kt${
      usedPersistence ? ", rata-rata 10 mnt" : ""
    }) dibanding ujung landasan sebaliknya`;
  }

  const note = "(Penetapan akhir RWY IN USE oleh ATC).";

  return {
    recommended,
    isCalm,
    decisionFactor,
    reason,
    note,
    warnings,
    windShift10m,
    isWindUnstable,
    minVisibility,
    rwy04,
    rwy22,
  };
}

// === INDIKASI SURFACE HORIZONTAL WIND SHEAR (3 SENSOR AWOS) ===
function vectorDiffKt(
  wd1: number | null,
  ws1: number | null,
  wd2: number | null,
  ws2: number | null,
): number {
  if (wd1 === null || ws1 === null || wd2 === null || ws2 === null) return 0;
  const r1 = (wd1 * Math.PI) / 180;
  const r2 = (wd2 * Math.PI) / 180;
  const du = ws1 * Math.sin(r1) - ws2 * Math.sin(r2);
  const dv = ws1 * Math.cos(r1) - ws2 * Math.cos(r2);
  return round1(Math.sqrt(du * du + dv * dv));
}

export function evaluateWindShear(row?: AwosRawRow): WindShearResult {
  const s04 = extractSensor(row, "site04");
  const sMid = extractSensor(row, "middle");
  const s22 = extractSensor(row, "site22");

  const pairs = [
    {
      label: "RWY 04 ↔ MID",
      diff: vectorDiffKt(s04.wd, s04.ws, sMid.wd, sMid.ws),
      dirDiff:
        s04.wd !== null &&
        sMid.wd !== null &&
        (s04.ws ?? 0) >= 10 &&
        (sMid.ws ?? 0) >= 10
          ? angleDiffDeg(s04.wd, sMid.wd)
          : null,
    },
    {
      label: "MID ↔ RWY 22",
      diff: vectorDiffKt(sMid.wd, sMid.ws, s22.wd, s22.ws),
      dirDiff:
        sMid.wd !== null &&
        s22.wd !== null &&
        (sMid.ws ?? 0) >= 10 &&
        (s22.ws ?? 0) >= 10
          ? angleDiffDeg(sMid.wd, s22.wd)
          : null,
    },
    {
      label: "RWY 04 ↔ RWY 22",
      diff: vectorDiffKt(s04.wd, s04.ws, s22.wd, s22.ws),
      dirDiff:
        s04.wd !== null &&
        s22.wd !== null &&
        (s04.ws ?? 0) >= 10 &&
        (s22.ws ?? 0) >= 10
          ? angleDiffDeg(s04.wd, s22.wd)
          : null,
    },
  ];

  let topPair = pairs[0];
  let maxDirDiff: number | null = null;
  for (const p of pairs) {
    if (p.diff > topPair.diff) topPair = p;
    if (p.dirDiff !== null && (maxDirDiff === null || p.dirDiff > maxDirDiff)) {
      maxDirDiff = p.dirDiff;
    }
  }

  const hw04 = calculateRunwayWind("04", s04.wd, s04.ws, s04.wgs).headwind;
  const hw22On04Axis = calculateRunwayWind(
    "04",
    s22.wd,
    s22.ws,
    s22.wgs,
  ).headwind;
  const headwindDiff = round1(Math.abs(hw04 - hw22On04Axis));

  const gustSpreads = [s04, sMid, s22].map((s) =>
    s.wgs !== null && s.ws !== null ? Math.max(0, s.wgs - s.ws) : 0,
  );
  const maxGustSpread = round1(Math.max(...gustSpreads));

  let level: WindShearLevel = "NORMAL";
  let summary =
    "Distribusi vektor angin sepanjang RWY 04–MID–22 seragam, tidak ada indikasi wind shear permukaan.";

  // INDIKASI KUAT dipicu perbedaan spasial antar sensor (acuan umum LLWAS ≥ 15 kt)
  if (topPair.diff >= 15 || headwindDiff >= 15) {
    level = "INDIKASI KUAT";
    summary = `Perbedaan angin spasial signifikan (${topPair.label}: Δvektor ${topPair.diff} kt, Δheadwind ${headwindDiff} kt). Evaluasi penerbitan Wind Shear Alert.`;
  } else if (
    topPair.diff >= 10 ||
    headwindDiff >= 10 ||
    maxGustSpread >= 10 ||
    (maxDirDiff !== null && maxDirDiff >= 60)
  ) {
    level = "POTENSI";
    summary = `Terdeteksi variasi angin permukaan (${topPair.label}: Δvektor ${topPair.diff} kt${
      maxGustSpread >= 10 ? `, gust spread ${maxGustSpread} kt` : ""
    }${
      maxDirDiff !== null && maxDirDiff >= 60 ? `, Δarah ${maxDirDiff}°` : ""
    }). Pantau ketat pergerakan sel konvektif.`;
  }

  return {
    level,
    maxVectorDiff: topPair.diff,
    headwindDiff,
    maxGustSpread,
    maxDirDiff,
    pairLabel: topPair.label,
    summary,
    sensors: {
      rwy04: { wd: s04.wd, ws: s04.ws },
      mid: { wd: sMid.wd, ws: sMid.ws },
      rwy22: { wd: s22.wd, ws: s22.ws },
    },
  };
}

// === CARI DATA HISTORIS SESUAI INTERVAL MENIT ===
export function findHistoricalRow(
  rowsDesc: AwosRawRow[],
  minutesAgo: number,
): AwosRawRow | undefined {
  if (rowsDesc.length < 2) return undefined;
  const latestMs = new Date(rowsDesc[0].received_at).getTime();
  const targetMs = latestMs - minutesAgo * 60 * 1000;

  let closest: AwosRawRow | undefined;
  let minDiff = Infinity;

  for (let i = 1; i < rowsDesc.length; i++) {
    const ms = new Date(rowsDesc[i].received_at).getTime();
    const diff = Math.abs(ms - targetMs);
    if (diff < minDiff) {
      minDiff = diff;
      closest = rowsDesc[i];
    }
  }

  return closest;
}

// === EVALUASI 5 KATEGORI PESAWAT ===
export function evaluateAllAircraft(
  latestRow: AwosRawRow | undefined,
  row5mAgo?: AwosRawRow,
  rowsDesc?: AwosRawRow[],
): AircraftEvaluation[] {
  const rwyRec = getRunwayRecommendation(
    rowsDesc && rowsDesc.length > 0 ? rowsDesc : latestRow,
  );
  const activeRwy = rwyRec.recommended === "04" ? rwyRec.rwy04 : rwyRec.rwy22;
  const shear = evaluateWindShear(latestRow);

  const s04 = extractSensor(latestRow, "site04");
  const sMid = extractSensor(latestRow, "middle");
  const s22 = extractSensor(latestRow, "site22");

  const visValues = [s04.vis, s22.vis].filter((v): v is number => v !== null);
  const minVis = visValues.length > 0 ? Math.min(...visValues) : null;

  const gustMax = Math.max(
    activeRwy.gustSpeed ?? 0,
    activeRwy.windSpeed ?? 0,
    sMid.wgs ?? 0,
    sMid.ws ?? 0,
  );

  const hasLightningOrTS = [s04.ltx, sMid.ltx, s22.ltx, s04.pw, s22.pw].some(
    (val) => {
      const u = (val || "").toUpperCase();
      return u.includes("LTG") || u.includes("TS");
    },
  );

  // Perubahan arah angin 5 menit (khusus sensitivitas helikopter)
  const prevMid = extractSensor(row5mAgo, "middle");
  const dirShift5m =
    sMid.wd !== null && prevMid.wd !== null && (sMid.ws ?? 0) >= 5
      ? angleDiffDeg(prevMid.wd, sMid.wd)
      : 0;

  return AIRCRAFT_THRESHOLDS.map((cfg) => {
    let status: SafetyLevel = "AMAN";
    const reasons: string[] = [];

    const elevate = (next: SafetyLevel, reason: string) => {
      if (LEVEL_RANK[next] > LEVEL_RANK[status]) {
        status = next;
      }
      reasons.push(reason);
    };

    const xw = activeRwy.crosswind;
    const tw = activeRwy.tailwind;

    // 1. Cek Wind Shear Kuat -> langsung AWAS
    if (shear.level === "INDIKASI KUAT") {
      elevate("AWAS", `Indikasi SFC Wind Shear (${shear.maxVectorDiff} kt)`);
    } else if (shear.level === "POTENSI") {
      elevate("SIAGA", `Potensi SFC Wind Shear (${shear.maxVectorDiff} kt)`);
    }

    // 2. Cek Petir / Thunderstorm
    if (hasLightningOrTS) {
      elevate("SIAGA", "Aktivitas Petir / TS di sekitar bandara");
    }

    // 3. Evaluasi Angin (Helikopter berbasis total wind/gust, Fixed-wing berbasis XW/TW/Gust)
    if (cfg.type === "heli") {
      if (gustMax >= cfg.awas.gust) {
        elevate("AWAS", `Angin/Gust ${round1(gustMax)} kt`);
      } else if (gustMax >= cfg.siaga.gust) {
        elevate("SIAGA", `Angin/Gust ${round1(gustMax)} kt`);
      } else if (gustMax >= cfg.waspada.gust) {
        elevate("WASPADA", `Angin/Gust ${round1(gustMax)} kt`);
      }

      if (cfg.waspada.dirShift5m && dirShift5m >= cfg.waspada.dirShift5m) {
        elevate("WASPADA", `Pergeseran arah angin Δ${dirShift5m}° (5 mnt)`);
      }
    } else {
      // Crosswind
      if (xw >= cfg.awas.xw) {
        elevate("AWAS", `Crosswind ${xw} kt (RWY ${activeRwy.runway})`);
      } else if (xw >= cfg.siaga.xw) {
        elevate("SIAGA", `Crosswind ${xw} kt (RWY ${activeRwy.runway})`);
      } else if (xw >= cfg.waspada.xw) {
        elevate("WASPADA", `Crosswind ${xw} kt (RWY ${activeRwy.runway})`);
      }

      // Tailwind
      if (tw >= cfg.awas.tw) {
        elevate("AWAS", `Tailwind ${tw} kt`);
      } else if (tw >= cfg.siaga.tw) {
        elevate("SIAGA", `Tailwind ${tw} kt`);
      } else if (tw >= cfg.waspada.tw) {
        elevate("WASPADA", `Tailwind ${tw} kt`);
      }

      // Gust
      if (gustMax >= cfg.awas.gust) {
        elevate("AWAS", `Gust ${round1(gustMax)} kt`);
      } else if (gustMax >= cfg.siaga.gust) {
        elevate("SIAGA", `Gust ${round1(gustMax)} kt`);
      } else if (gustMax >= cfg.waspada.gust) {
        elevate("WASPADA", `Gust ${round1(gustMax)} kt`);
      }
    }

    // 4. Visibilitas
    if (minVis !== null) {
      if (minVis < cfg.awas.vis) {
        elevate("AWAS", `Visibilitas ${minVis} m`);
      } else if (minVis < cfg.siaga.vis) {
        elevate("SIAGA", `Visibilitas ${minVis} m`);
      } else if (minVis < cfg.waspada.vis) {
        elevate("WASPADA", `Visibilitas ${minVis} m`);
      }
    }

    const desc = STATUS_DESCRIPTIONS[status];
    return {
      id: cfg.id,
      name: cfg.name,
      subtitle: cfg.subtitle,
      type: cfg.type,
      status,
      reasons: reasons.length > 0 ? reasons : ["Kondisi cuaca stabil"],
      impact: desc.impact,
      advisory: desc.advisory,
    };
  });
}

// === HISTORI PERUBAHAN STATUS (30 MENIT TERAKHIR DARI LOG AWOS) ===
export function buildStatusHistory30m(
  rowsDesc: AwosRawRow[],
): StatusHistoryItem[] {
  if (rowsDesc.length < 2) return [];

  const latestMs = new Date(rowsDesc[0].received_at).getTime();
  const cutoffMs = latestMs - 30 * 60 * 1000;

  // Filter 30 menit terakhir dan urutkan dari lama ke baru
  const windowAsc = rowsDesc
    .filter((r) => new Date(r.received_at).getTime() >= cutoffMs)
    .reverse();

  if (windowAsc.length < 2) return [];

  const history: StatusHistoryItem[] = [];
  let prevMap: Record<string, SafetyLevel> = {};

  windowAsc.forEach((row, idx) => {
    const row5m = idx >= 5 ? windowAsc[idx - 5] : windowAsc[0];
    const evals = evaluateAllAircraft(row, row5m);

    if (idx === 0) {
      evals.forEach((ev) => {
        prevMap[ev.id] = ev.status;
      });
      return;
    }

    const timeLabel = new Date(row.received_at).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "Asia/Makassar",
    });

    evals.forEach((ev) => {
      const prevStatus = prevMap[ev.id];
      if (prevStatus && prevStatus !== ev.status) {
        history.push({
          id: `${row.id}-${ev.id}`,
          aircraftId: ev.id,
          aircraftName: ev.name,
          from: prevStatus,
          to: ev.status,
          timestamp: row.received_at,
          timeLabel: `${timeLabel} WITA`,
          reason: ev.reasons[0] || "-",
        });
      }
      prevMap[ev.id] = ev.status;
    });
  });

  // Kembalikan dari perubahan paling baru ke paling lama
  return history.reverse();
}
