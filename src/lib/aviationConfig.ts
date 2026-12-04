export type SafetyLevel = "AMAN" | "WASPADA" | "SIAGA" | "AWAS";
export type SensorKey = "site04" | "middle" | "site22";
export type TrendInterval = 1 | 5 | 10 | 15 | 30 | 60;
export type WindShearLevel = "NORMAL" | "POTENSI" | "INDIKASI KUAT";
export type AircraftCategoryType =
  | "jet"
  | "military"
  | "turboprop"
  | "light"
  | "heli";

export const WALS_CONFIG = {
  icao: "WALS",
  station: "Stasiun Meteorologi Kelas II APT Pranoto",
  name: "Bandara APT Pranoto Samarinda",
  elevationFt: 73,
  rwy04Heading: 44.4,
  rwy22Heading: 224.4,
  rnpMinimaVisM: {
    rwy04: 2800,
    rwy22: 3900,
  },
} as const;

export const TREND_INTERVALS: { value: TrendInterval; label: string }[] = [
  { value: 1, label: "1 Mnt" },
  { value: 5, label: "5 Mnt" },
  { value: 10, label: "10 Mnt" },
  { value: 15, label: "15 Mnt" },
  { value: 30, label: "30 Mnt" },
  { value: 60, label: "1 Jam" },
];

export const STATUS_DESCRIPTIONS: Record<
  SafetyLevel,
  { impact: string; advisory: string }
> = {
  AMAN: {
    impact:
      "Parameter angin permukaan, visibilitas, dan kestabilan arah angin berada dalam batas operasi normal.",
    advisory:
      "Operasi take-off, landing, dan pergerakan di apron dapat berlangsung normal sesuai prosedur standar ATC.",
  },
  WASPADA: {
    impact:
      "Mulai terdapat peningkatan komponen angin (crosswind/tailwind/gust), penurunan jarak pandang, atau pergeseran arah angin permukaan.",
    advisory:
      "Pantau tren perubahan parameter tiap 5–10 menit dan siapkan pembaruan informasi cuaca bagi pilot serta ATC.",
  },
  SIAGA: {
    impact:
      "Cuaca signifikan terdeteksi (angin kencang/gusty, visibilitas rendah, aktivitas petir/TS, potensi wind shear, atau pergeseran arah angin ekstrem).",
    advisory:
      "Koordinasikan segera dengan ATC/unit operasional terkait kemungkinan perubahan RWY IN USE, holding, atau penundaan sementara.",
  },
  AWAS: {
    impact:
      "Risiko operasional tinggi akibat angin ekstrem, visibilitas di bawah batas aman, atau indikasi kuat surface wind shear di sepanjang landasan.",
    advisory:
      "Evaluasi penerbitan SPECI/Wind Shear Warning segera dan rekomendasikan penundaan take-off/landing hingga kondisi membaik.",
  },
};

export interface AwosRawRow {
  id?: number;
  received_at: string;
  [key: string]: unknown;
}

export interface SensorReading {
  wd: number | null;
  ws: number | null;
  wgs: number | null;
  temp: number | null;
  dewp: number | null;
  rh: number | null;
  qnh: number | null;
  da: number | null;
  vis: number | null;
  rvr: string | number | null;
  rain: number | null;
  pw: string;
  sky: string;
  ltx: string;
  solar: number | null;
}

export interface RunwayWindComponent {
  runway: "04" | "22";
  heading: number;
  windDir: number | null;
  windSpeed: number | null;
  gustSpeed: number | null;
  headwind: number; // positif = headwind, negatif = tailwind
  tailwind: number; // magnitudo positif jika tailwind, selain itu 0
  crosswind: number; // magnitudo positif
  crosswindSide: "Kiri" | "Kanan" | "Sejajar";
}

export interface RunwayRecommendation {
  recommended: "04" | "22";
  isCalm: boolean;
  decisionFactor:
    | "PREFERENTIAL"
    | "WIND"
    | "VISIBILITY_OVERRIDE"
    | "BELOW_MINIMA";
  reason: string;
  note?: string;
  warnings: string[];
  rwy04: RunwayWindComponent;
  rwy22: RunwayWindComponent;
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

export interface ThresholdTier {
  xw: number;
  tw: number;
  gust: number;
  vis: number;
}

export interface AircraftThresholdConfig {
  id: string;
  type: AircraftCategoryType;
  name: string;
  subtitle: string;
  waspada: ThresholdTier;
  siaga: ThresholdTier;
  awas: ThresholdTier;
  heliDirShift5m?: {
    waspadaDeg: number;
    siagaDeg: number;
    minWindKt: number;
    strongWindKt: number;
  };
}

export interface AircraftEvaluation {
  id: string;
  type: AircraftCategoryType;
  name: string;
  subtitle: string;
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
  reason: string;
  timeLabel: string;
}

export const AIRCRAFT_THRESHOLDS: AircraftThresholdConfig[] = [
  {
    id: "airbus-boeing",
    type: "jet",
    name: "Airbus / Boeing",
    subtitle: "Jet Komersial (A320 / B737)",
    waspada: { xw: 15, tw: 6, gust: 20, vis: 4000 },
    siaga: { xw: 20, tw: 8, gust: 28, vis: 2800 },
    awas: { xw: 25, tw: 10, gust: 35, vis: 1500 },
  },
  {
    id: "hercules",
    type: "military",
    name: "Hercules",
    subtitle: "Militer Turboprop (C-130)",
    waspada: { xw: 15, tw: 6, gust: 22, vis: 4000 },
    siaga: { xw: 22, tw: 8, gust: 30, vis: 2500 },
    awas: { xw: 28, tw: 10, gust: 38, vis: 1500 },
  },
  {
    id: "atr",
    type: "turboprop",
    name: "ATR",
    subtitle: "Regional Turboprop (ATR 72)",
    waspada: { xw: 12, tw: 5, gust: 18, vis: 4000 },
    siaga: { xw: 18, tw: 8, gust: 25, vis: 2800 },
    awas: { xw: 22, tw: 10, gust: 32, vis: 1500 },
  },
  {
    id: "cessna",
    type: "light",
    name: "Cessna",
    subtitle: "Light Prop (C208B / C172)",
    waspada: { xw: 8, tw: 4, gust: 14, vis: 5000 },
    siaga: { xw: 12, tw: 6, gust: 20, vis: 3000 },
    awas: { xw: 15, tw: 8, gust: 25, vis: 1500 },
  },
  {
    id: "helikopter",
    type: "heli",
    name: "Helikopter",
    subtitle: "Rotorcraft (AW139 / Bell)",
    waspada: { xw: 999, tw: 999, gust: 15, vis: 3000 },
    siaga: { xw: 999, tw: 999, gust: 22, vis: 1500 },
    awas: { xw: 999, tw: 999, gust: 30, vis: 800 },
    heliDirShift5m: {
      waspadaDeg: 45,
      siagaDeg: 90,
      minWindKt: 5,
      strongWindKt: 10,
    },
  },
];

const LEVEL_RANK: Record<SafetyLevel, number> = {
  AMAN: 0,
  WASPADA: 1,
  SIAGA: 2,
  AWAS: 3,
};

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(((a - b + 540) % 360) - 180);
  return Math.round(diff);
}

export function getCompassLabel(deg: number | null): string {
  if (deg === null || Number.isNaN(deg)) return "-";
  const dirs = [
    "Utara",
    "Utara Timur Laut",
    "Timur Laut",
    "Timur Timur Laut",
    "Timur",
    "Timur Tenggara",
    "Tenggara",
    "Selatan Tenggara",
    "Selatan",
    "Selatan Barat Daya",
    "Barat Daya",
    "Barat Barat Daya",
    "Barat",
    "Barat Barat Laut",
    "Barat Laut",
    "Utara Barat Laut",
  ];
  const idx = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return dirs[idx];
}

function toNum(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function toStr(val: unknown, fallback = "-"): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  return s.length > 0 ? s : fallback;
}

export function extractSensor(
  row: AwosRawRow | undefined,
  sensor: SensorKey,
): SensorReading {
  if (!row) {
    return {
      wd: null,
      ws: null,
      wgs: null,
      temp: null,
      dewp: null,
      rh: null,
      qnh: null,
      da: null,
      vis: null,
      rvr: null,
      rain: null,
      pw: "-",
      sky: "-",
      ltx: "-",
      solar: null,
    };
  }

  const p = sensor; // "site04" | "middle" | "site22"
  return {
    wd: toNum(row[`${p}_wd`]),
    ws: toNum(row[`${p}_ws`]),
    wgs: toNum(row[`${p}_wgs`]),
    temp: toNum(row[`${p}_temp`]),
    dewp: toNum(row[`${p}_dewp`]),
    rh: toNum(row[`${p}_rh`]),
    qnh: toNum(row[`${p}_qnh`]),
    da: toNum(row[`${p}_da`]),
    vis: toNum(row[`${p}_vis`]),
    rvr:
      row[`${p}_rvr`] !== undefined && row[`${p}_rvr`] !== null
        ? (row[`${p}_rvr`] as string | number)
        : null,
    rain: toNum(row[`${p}_rain`]),
    pw: sensor === "middle" ? "-" : toStr(row[`${p}_pw`], "-"),
    sky: sensor === "middle" ? "-" : toStr(row[`${p}_sky`], "-"),
    ltx: sensor === "middle" ? toStr(row["middle_ltx"], "-") : "-",
    solar:
      sensor === "middle"
        ? toNum(
            row["middle_sol"] ??
              row["middle_solar"] ??
              row["middle_sr"] ??
              row["middle_srad"],
          )
        : null,
  };
}

export function findHistoricalRow(
  rows: AwosRawRow[],
  minutesAgo: number,
): AwosRawRow | undefined {
  if (!rows || rows.length < 2) return undefined;
  const latestMs = new Date(rows[0].received_at).getTime();
  if (Number.isNaN(latestMs)) return undefined;

  const targetMs = latestMs - minutesAgo * 60 * 1000;
  let closest: AwosRawRow | undefined;
  let minDiff = Infinity;

  // Mulai dari index 1 agar tidak membandingkan rows[0] dengan dirinya sendiri
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const ms = new Date(r.received_at).getTime();
    if (Number.isNaN(ms)) continue;
    const diff = Math.abs(ms - targetMs);
    if (diff < minDiff) {
      minDiff = diff;
      closest = r;
    }
  }

  const maxToleranceMin =
    minutesAgo === 1 ? 1.5 : Math.max(3, minutesAgo * 0.4);
  return minDiff <= maxToleranceMin * 60 * 1000 ? closest : undefined;
}
export function calculateRunwayWind(
  runway: "04" | "22",
  windDir: number | null,
  windSpeed: number | null,
  gustSpeed: number | null,
): RunwayWindComponent {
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
      crosswindSide: "Sejajar",
    };
  }

  const relDeg = ((windDir - heading + 540) % 360) - 180;
  const relRad = (relDeg * Math.PI) / 180;

  const hwRaw = windSpeed * Math.cos(relRad);
  const xwRaw = windSpeed * Math.sin(relRad);

  const headwind = round1(hwRaw);
  const tailwind = headwind < 0 ? round1(Math.abs(headwind)) : 0;
  const crosswind = round1(Math.abs(xwRaw));

  let crosswindSide: "Kiri" | "Kanan" | "Sejajar" = "Sejajar";
  if (crosswind >= 0.5) {
    crosswindSide = xwRaw > 0 ? "Kanan" : "Kiri";
  }

  return {
    runway,
    heading,
    windDir,
    windSpeed,
    gustSpeed,
    headwind,
    tailwind,
    crosswind,
    crosswindSide,
  };
}

function vectorAverageWind(
  samples: { wd: number | null; ws: number | null }[],
): { wd: number | null; ws: number | null } {
  let uSum = 0;
  let vSum = 0;
  let count = 0;

  for (const s of samples) {
    if (s.wd === null || s.ws === null) continue;
    const rad = (s.wd * Math.PI) / 180;
    uSum += s.ws * Math.sin(rad);
    vSum += s.ws * Math.cos(rad);
    count++;
  }

  if (count === 0) return { wd: null, ws: null };

  const uAvg = uSum / count;
  const vAvg = vSum / count;
  const ws = round1(Math.hypot(uAvg, vAvg));
  let wd = Math.round((Math.atan2(uAvg, vAvg) * 180) / Math.PI);
  if (wd < 0) wd += 360;
  if (wd === 0 && ws > 0) wd = 360;

  return { wd, ws };
}

export function getRunwayRecommendation(
  rowsOrRow?: AwosRawRow[] | AwosRawRow,
): RunwayRecommendation {
  const rows = Array.isArray(rowsOrRow)
    ? rowsOrRow
    : rowsOrRow
      ? [rowsOrRow]
      : [];
  const latestRow = rows[0];

  const s04 = extractSensor(latestRow, "site04");
  const sMid = extractSensor(latestRow, "middle");
  const s22 = extractSensor(latestRow, "site22");

  // Fallback angin ke MID jika sensor ujung landasan kosong
  const wd04 = s04.wd ?? sMid.wd ?? s22.wd;
  const ws04 = s04.ws ?? sMid.ws ?? s22.ws;
  const wgs04 = s04.wgs ?? sMid.wgs ?? s22.wgs;

  const wd22 = s22.wd ?? sMid.wd ?? s04.wd;
  const ws22 = s22.ws ?? sMid.ws ?? s04.ws;
  const wgs22 = s22.wgs ?? sMid.wgs ?? s04.wgs;

  const rwy04 = calculateRunwayWind("04", wd04, ws04, wgs04);
  const rwy22 = calculateRunwayWind("22", wd22, ws22, wgs22);

  // Rata-rata vektor angin 10 menit untuk mencegah flip-flop RWY IN USE
  let avg04 = { wd: wd04, ws: ws04 };
  let avg22 = { wd: wd22, ws: ws22 };

  if (rows.length > 1 && latestRow) {
    const latestMs = new Date(latestRow.received_at).getTime();
    const windowRows = rows.filter((r) => {
      const ms = new Date(r.received_at).getTime();
      return !Number.isNaN(ms) && latestMs - ms <= 10 * 60 * 1000;
    });

    if (windowRows.length >= 2) {
      avg04 = vectorAverageWind(
        windowRows.map((r) => {
          const a = extractSensor(r, "site04");
          const m = extractSensor(r, "middle");
          return { wd: a.wd ?? m.wd, ws: a.ws ?? m.ws };
        }),
      );
      avg22 = vectorAverageWind(
        windowRows.map((r) => {
          const b = extractSensor(r, "site22");
          const m = extractSensor(r, "middle");
          return { wd: b.wd ?? m.wd, ws: b.ws ?? m.ws };
        }),
      );
    }
  }

  const rwy04Avg = calculateRunwayWind("04", avg04.wd, avg04.ws, null);
  const rwy22Avg = calculateRunwayWind("22", avg22.wd, avg22.ws, null);

  const maxAvgSpeed = Math.max(avg04.ws ?? 0, avg22.ws ?? 0);
  const isCalm = maxAvgSpeed <= 5;

  let recommended: "04" | "22" = "04";
  let decisionFactor: RunwayRecommendation["decisionFactor"] = "PREFERENTIAL";
  let reason =
    "Angin permukaan tenang/ringan (≤ 5 kt), mengutamakan preferential RWY 04.";
  const warnings: string[] = [];

  if (!isCalm) {
    // Deadband 1 kt agar tidak mudah bolak-balik saat angin tegak lurus (crosswind murni)
    if (rwy22Avg.headwind - rwy04Avg.headwind > 1) {
      recommended = "22";
      decisionFactor = "WIND";
      reason = `Komponen headwind rata-rata 10 mnt lebih menguntungkan pada RWY 22 (+${rwy22Avg.headwind} kt).`;
    } else {
      recommended = "04";
      decisionFactor = "WIND";
      reason = `Komponen headwind rata-rata 10 mnt lebih menguntungkan pada RWY 04 (+${rwy04Avg.headwind} kt).`;
    }
  }

  // Evaluasi Visibility Minima RNP WALS (RWY 04: 2800 m | RWY 22: 3900 m)
  const visCandidates = [s04.vis, s22.vis].filter(
    (v): v is number => v !== null,
  );
  const minVis = visCandidates.length > 0 ? Math.min(...visCandidates) : null;

  if (minVis !== null) {
    if (minVis < WALS_CONFIG.rnpMinimaVisM.rwy04) {
      decisionFactor = "BELOW_MINIMA";
      warnings.push(
        `Visibility ${minVis} m berada di bawah minima RNP RWY 04 (${WALS_CONFIG.rnpMinimaVisM.rwy04} m) maupun RWY 22 (${WALS_CONFIG.rnpMinimaVisM.rwy22} m).`,
      );
    } else if (
      recommended === "22" &&
      minVis < WALS_CONFIG.rnpMinimaVisM.rwy22
    ) {
      if (rwy04.tailwind <= 5) {
        recommended = "04";
        decisionFactor = "VISIBILITY_OVERRIDE";
        reason = `Override ke RWY 04 karena visibility ${minVis} m di bawah minima RNP RWY 22 (${WALS_CONFIG.rnpMinimaVisM.rwy22} m), dengan tailwind RWY 04 masih aman (${rwy04.tailwind} kt ≤ 5 kt).`;
        warnings.push(
          `Visibility ${minVis} m < minima RNP RWY 22 (${WALS_CONFIG.rnpMinimaVisM.rwy22} m); RWY 04 direkomendasikan.`,
        );
      } else {
        warnings.push(
          `Visibility ${minVis} m < minima RNP RWY 22 (${WALS_CONFIG.rnpMinimaVisM.rwy22} m), namun tailwind RWY 04 mencapai ${rwy04.tailwind} kt (> 5 kt).`,
        );
      }
    }
  }

  const active = recommended === "04" ? rwy04 : rwy22;
  if (active.crosswind >= 15) {
    warnings.push(
      `Crosswind signifikan ${active.crosswind} kt (${active.crosswindSide}) pada RWY ${recommended}.`,
    );
  }
  if (active.tailwind >= 5) {
    warnings.push(
      `Komponen tailwind ${active.tailwind} kt terdeteksi pada RWY ${recommended}.`,
    );
  }

  return {
    recommended,
    isCalm,
    decisionFactor,
    reason,
    note: "Penetapan akhir RWY IN USE tetap menjadi kewenangan ATC.",
    warnings,
    rwy04,
    rwy22,
  };
}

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
  return round1(Math.hypot(du, dv));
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

  // INDIKASI KUAT dipicu perbedaan spasial signifikan (≥ 20 kt)
  if (topPair.diff >= 20 || headwindDiff >= 20) {
    level = "INDIKASI KUAT";
    summary = `Perbedaan angin spasial signifikan (${topPair.label}: Δvektor ${topPair.diff} kt, Δheadwind ${headwindDiff} kt). Evaluasi penerbitan Wind Shear Alert.`;
  } else if (
    // POTENSI mengacu pada ambang minimum LLWAS / ICAO Doc 9817 (≥ 15 kt)
    topPair.diff >= 15 ||
    headwindDiff >= 15 ||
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

export function evaluateAllAircraft(
  latestRow?: AwosRawRow,
  row5mAgo?: AwosRawRow,
  historyRows?: AwosRawRow[],
): AircraftEvaluation[] {
  const rwyRec = getRunwayRecommendation(
    historyRows && historyRows.length > 0 ? historyRows : latestRow,
  );
  const activeRwy = rwyRec.recommended === "04" ? rwyRec.rwy04 : rwyRec.rwy22;

  const s04 = extractSensor(latestRow, "site04");
  const sMid = extractSensor(latestRow, "middle");
  const s22 = extractSensor(latestRow, "site22");
  const windShear = evaluateWindShear(latestRow);

  // Visibilitas konservatif (ambil yang terendah antara RWY 04 & RWY 22)
  const visList = [s04.vis, s22.vis].filter((v): v is number => v !== null);
  const minVis = visList.length > 0 ? Math.min(...visList) : null;

  // Kecepatan angin / gust puncak (RWY aktif vs MID)
  const windCandidates = [
    activeRwy.windSpeed,
    activeRwy.gustSpeed,
    sMid.ws,
    sMid.wgs,
  ].filter((v): v is number => v !== null);
  const peakWind = windCandidates.length > 0 ? Math.max(...windCandidates) : 0;

  // Cek apakah benar-benar gusty (WGS - WS >= 10 kt) untuk pelabelan alasan
  const isTrueGust =
    (activeRwy.gustSpeed !== null &&
      activeRwy.windSpeed !== null &&
      activeRwy.gustSpeed - activeRwy.windSpeed >= 10) ||
    (sMid.wgs !== null && sMid.ws !== null && sMid.wgs - sMid.ws >= 10);

  // Cuaca (PW) hanya dari RWY 04 & RWY 22; Lightning (LTX) hanya dari MID
  const tsLocations: string[] = [];
  if (s04.pw.toUpperCase().includes("TS")) tsLocations.push("RWY 04");
  if (s22.pw.toUpperCase().includes("TS")) tsLocations.push("RWY 22");

  const hasTs = tsLocations.length > 0;
  const hasLightning = sMid.ltx.toUpperCase().includes("LTG");

  // Evaluasi pergeseran arah angin 5 menit pada ketiga sensor (RWY 04, MID, RWY 22)
  const dirShiftChecks: { key: SensorKey; label: string }[] = [
    { key: "site04", label: "RWY 04" },
    { key: "middle", label: "MID" },
    { key: "site22", label: "RWY 22" },
  ];

  const dirShiftBySensor = dirShiftChecks.map(({ key, label }) => {
    const curr = extractSensor(latestRow, key);
    const prev = extractSensor(row5mAgo, key);
    const maxWs = Math.max(curr.ws ?? 0, prev.ws ?? 0);
    const hasDir = curr.wd !== null && prev.wd !== null;

    return {
      key,
      label,
      shift: hasDir ? angleDiffDeg(prev.wd!, curr.wd!) : 0,
      maxWs,
      valid: hasDir,
    };
  });

  return AIRCRAFT_THRESHOLDS.map((cfg) => {
    let status: SafetyLevel = "AMAN";
    const reasons: string[] = [];

    const elevate = (lvl: SafetyLevel, reason: string) => {
      if (LEVEL_RANK[lvl] > LEVEL_RANK[status]) {
        status = lvl;
      }
      if (!reasons.includes(reason)) {
        reasons.push(reason);
      }
    };

    // 1. Evaluasi Global: Wind Shear, Thunderstorm (TS -> SIAGA), & Lightning (LTG -> WASPADA)
    if (windShear.level === "INDIKASI KUAT") {
      elevate(
        "AWAS",
        `Indikasi Kuat SFC Wind Shear (${windShear.pairLabel}: Δ${windShear.maxVectorDiff} kt)`,
      );
    } else if (windShear.level === "POTENSI") {
      elevate(
        "SIAGA",
        `Potensi SFC Wind Shear (${windShear.pairLabel}: Δ${windShear.maxVectorDiff} kt)`,
      );
    }

    if (hasTs) {
      elevate(
        "SIAGA",
        `Thunderstorm (TS) terdeteksi di ${tsLocations.join(" & ")}`,
      );
    } else if (hasLightning) {
      elevate(
        "WASPADA",
        `Aktivitas Lightning (${sMid.ltx}) terdeteksi di sensor MID`,
      );
    }

    // 2. Evaluasi Visibility
    if (minVis !== null) {
      if (minVis < cfg.awas.vis) {
        elevate("AWAS", `Visibility rendah ${minVis} m (< ${cfg.awas.vis} m)`);
      } else if (minVis < cfg.siaga.vis) {
        elevate(
          "SIAGA",
          `Visibility menurun ${minVis} m (< ${cfg.siaga.vis} m)`,
        );
      } else if (minVis < cfg.waspada.vis) {
        elevate("WASPADA", `Visibility ${minVis} m (< ${cfg.waspada.vis} m)`);
      }
    }

    // 3. Evaluasi Kecepatan Angin / Gust
    const windLabel = isTrueGust ? "Gust" : "Angin";
    if (peakWind >= cfg.awas.gust) {
      elevate("AWAS", `${windLabel} ${peakWind} kt (≥ ${cfg.awas.gust} kt)`);
    } else if (peakWind >= cfg.siaga.gust) {
      elevate("SIAGA", `${windLabel} ${peakWind} kt (≥ ${cfg.siaga.gust} kt)`);
    } else if (peakWind >= cfg.waspada.gust) {
      elevate(
        "WASPADA",
        `${windLabel} ${peakWind} kt (≥ ${cfg.waspada.gust} kt)`,
      );
    }

    // 4. Evaluasi Khusus Helikopter vs Fixed-Wing
    if (cfg.type === "heli") {
      const heliCfg = cfg.heliDirShift5m ?? {
        waspadaDeg: 45,
        siagaDeg: 90,
        minWindKt: 5,
        strongWindKt: 10,
      };

      const activeShifts = dirShiftBySensor.filter(
        (s) => s.valid && s.maxWs >= heliCfg.minWindKt,
      );

      // Sensor dengan pergeseran ekstrem (>= 90°)
      const extremeShifts = activeShifts.filter(
        (s) => s.shift >= heliCfg.siagaDeg,
      );

      // Syarat naik ke SIAGA:
      // - Pergeseran ekstrem (>= 90°) pada angin >= 10 kt di sensor mana pun, ATAU
      // - Pergeseran ekstrem (>= 90°) di area MID, ATAU
      // - Pergeseran ekstrem (>= 90°) serentak di >= 2 sensor
      const hasStrongExtreme = extremeShifts.some(
        (s) => s.maxWs >= heliCfg.strongWindKt,
      );
      const hasMidExtreme = extremeShifts.some((s) => s.key === "middle");
      const isSiagaShift =
        hasStrongExtreme || hasMidExtreme || extremeShifts.length >= 2;

      if (isSiagaShift) {
        const detailLokasi = extremeShifts
          .map((s) => `${s.label} (Δ${s.shift}° / ${s.maxWs} kt)`)
          .join(", ");
        elevate(
          "SIAGA",
          `Pergeseran arah angin ekstrem 5 mnt di ${detailLokasi}`,
        );
      } else {
        const waspadaShifts = activeShifts.filter(
          (s) => s.shift >= heliCfg.waspadaDeg,
        );
        if (waspadaShifts.length > 0) {
          const detailLokasi = waspadaShifts
            .map((s) => `${s.label} (Δ${s.shift}°)`)
            .join(", ");
          elevate("WASPADA", `Pergeseran arah angin 5 mnt di ${detailLokasi}`);
        }
      }
    } else {
      // Crosswind pada RWY aktif
      if (activeRwy.crosswind >= cfg.awas.xw) {
        elevate(
          "AWAS",
          `Crosswind RWY ${activeRwy.runway} ${activeRwy.crosswind} kt (${activeRwy.crosswindSide})`,
        );
      } else if (activeRwy.crosswind >= cfg.siaga.xw) {
        elevate(
          "SIAGA",
          `Crosswind RWY ${activeRwy.runway} ${activeRwy.crosswind} kt (${activeRwy.crosswindSide})`,
        );
      } else if (activeRwy.crosswind >= cfg.waspada.xw) {
        elevate(
          "WASPADA",
          `Crosswind RWY ${activeRwy.runway} ${activeRwy.crosswind} kt (${activeRwy.crosswindSide})`,
        );
      }

      // Tailwind pada RWY aktif
      if (activeRwy.tailwind >= cfg.awas.tw) {
        elevate(
          "AWAS",
          `Tailwind RWY ${activeRwy.runway} ${activeRwy.tailwind} kt`,
        );
      } else if (activeRwy.tailwind >= cfg.siaga.tw) {
        elevate(
          "SIAGA",
          `Tailwind RWY ${activeRwy.runway} ${activeRwy.tailwind} kt`,
        );
      } else if (activeRwy.tailwind >= cfg.waspada.tw) {
        elevate(
          "WASPADA",
          `Tailwind RWY ${activeRwy.runway} ${activeRwy.tailwind} kt`,
        );
      }
    }

    if (reasons.length === 0) {
      reasons.push("Kondisi cuaca stabil");
    }

    return {
      id: cfg.id,
      type: cfg.type,
      name: cfg.name,
      subtitle: cfg.subtitle,
      status,
      reasons,
      impact: STATUS_DESCRIPTIONS[status].impact,
      advisory: STATUS_DESCRIPTIONS[status].advisory,
    };
  });
}

export function buildStatusHistory30m(rows: AwosRawRow[]): StatusHistoryItem[] {
  if (!rows || rows.length < 2) return [];

  const latestMs = new Date(rows[0].received_at).getTime();
  if (Number.isNaN(latestMs)) return [];

  const cutoffMs = latestMs - 30 * 60 * 1000;
  // Urutkan kronologis dari terlama ke terbaru dalam jendela 30 menit
  const chronological = rows
    .filter((r) => {
      const ms = new Date(r.received_at).getTime();
      return !Number.isNaN(ms) && ms >= cutoffMs;
    })
    .slice()
    .reverse();

  if (chronological.length < 2) return [];

  const events: StatusHistoryItem[] = [];
  const prevStatusByAircraft: Record<string, SafetyLevel> = {};

  for (let i = 0; i < chronological.length; i++) {
    const row = chronological[i];
    const rowMs = new Date(row.received_at).getTime();

    // Cari baris sekitar 5 menit sebelum `row`
    let row5m: AwosRawRow | undefined;
    let bestDiff = Infinity;
    for (const candidate of rows) {
      const cMs = new Date(candidate.received_at).getTime();
      if (Number.isNaN(cMs) || cMs >= rowMs) continue;
      const diff = Math.abs(rowMs - cMs - 5 * 60 * 1000);
      if (diff < bestDiff && diff <= 3 * 60 * 1000) {
        bestDiff = diff;
        row5m = candidate;
      }
    }

    const evals = evaluateAllAircraft(row, row5m);
    const timeLabel =
      new Date(row.received_at).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Makassar",
      }) + " WITA";

    for (const ev of evals) {
      const prev = prevStatusByAircraft[ev.id];
      if (prev && prev !== ev.status) {
        events.push({
          id: `${row.received_at}-${ev.id}`,
          aircraftId: ev.id,
          aircraftName: ev.name,
          from: prev,
          to: ev.status,
          reason: ev.reasons.join(" • "),
          timeLabel,
        });
      }
      prevStatusByAircraft[ev.id] = ev.status;
    }
  }

  // Kembalikan dari event terbaru ke terlama
  return events.reverse();
}
