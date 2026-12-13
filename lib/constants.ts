export interface CityInfo {
  name: string;
  province: string;
  defaultDisco: DiscoCode;
  peakSunHours: number;
  lat: number;
  lon: number;
}

export const DISCO_OPTIONS = [
  { code: "LESCO", name: "LESCO — Lahore Electric Supply Company" },
  { code: "IESCO", name: "IESCO — Islamabad Electric Supply Company" },
  { code: "FESCO", name: "FESCO — Faisalabad Electric Supply Company" },
  { code: "MEPCO", name: "MEPCO — Multan Electric Power Company" },
  { code: "GEPCO", name: "GEPCO — Gujranwala Electric Power Company" },
  { code: "PESCO", name: "PESCO — Peshawar Electric Supply Company" },
  { code: "K-Electric", name: "K-Electric — Karachi Electric" },
  { code: "QESCO", name: "QESCO — Quetta Electric Supply Company" },
  { code: "HESCO", name: "HESCO — Hyderabad Electric Supply Company" },
  { code: "SEPCO", name: "SEPCO — Sukkur Electric Power Company" },
] as const;

export type DiscoCode = (typeof DISCO_OPTIONS)[number]["code"];

export const PAKISTAN_CITIES: CityInfo[] = [
  {
    name: "Lahore",
    province: "Punjab",
    defaultDisco: "LESCO",
    peakSunHours: 5.3,
    lat: 31.5204,
    lon: 74.3587,
  },
  {
    name: "Islamabad",
    province: "ICT",
    defaultDisco: "IESCO",
    peakSunHours: 5.2,
    lat: 33.6844,
    lon: 73.0479,
  },
  {
    name: "Rawalpindi",
    province: "Punjab",
    defaultDisco: "IESCO",
    peakSunHours: 5.2,
    lat: 33.5651,
    lon: 73.0169,
  },
  {
    name: "Faisalabad",
    province: "Punjab",
    defaultDisco: "FESCO",
    peakSunHours: 5.4,
    lat: 31.4504,
    lon: 73.135,
  },
  {
    name: "Multan",
    province: "Punjab",
    defaultDisco: "MEPCO",
    peakSunHours: 5.7,
    lat: 30.1575,
    lon: 71.5249,
  },
  {
    name: "Gujranwala",
    province: "Punjab",
    defaultDisco: "GEPCO",
    peakSunHours: 5.3,
    lat: 32.1877,
    lon: 74.1945,
  },
  {
    name: "Sialkot",
    province: "Punjab",
    defaultDisco: "GEPCO",
    peakSunHours: 5.2,
    lat: 32.4945,
    lon: 74.5229,
  },
  {
    name: "Peshawar",
    province: "Khyber Pakhtunkhwa",
    defaultDisco: "PESCO",
    peakSunHours: 5.3,
    lat: 34.0151,
    lon: 71.5249,
  },
  {
    name: "Karachi",
    province: "Sindh",
    defaultDisco: "K-Electric",
    peakSunHours: 5.6,
    lat: 24.8607,
    lon: 67.0011,
  },
  {
    name: "Quetta",
    province: "Balochistan",
    defaultDisco: "QESCO",
    peakSunHours: 6.1,
    lat: 30.1798,
    lon: 66.975,
  },
];

export const TARIFF_CATEGORIES = [
  {
    value: "A-1a_protected",
    label: "A-1a Residential (Protected)",
    description:
      "Single-phase connection keeping monthly usage at or below 200 units for the past 6 consecutive months.",
  },
  {
    value: "A-1a_unprotected",
    label: "A-1a Residential (Unprotected — Standard Slabs)",
    description:
      "Standard domestic progressive slab tariff when 6-month history exceeds 200 units in any month.",
  },
  {
    value: "A-1b_tou",
    label: "A-1b Residential Time-of-Use (ToU Peak / Off-Peak)",
    description:
      "Three-phase / 5 kW+ sanctioned load meters billed separately for Peak and Off-Peak hours (required for Net Metering).",
  },
] as const;

export type TariffCategoryCode = (typeof TARIFF_CATEGORIES)[number]["value"];

export const PROPERTY_SIZE_PRESETS = [
  { label: "3 Marla", defaultRoofSqFt: 280 },
  { label: "5 Marla", defaultRoofSqFt: 550 },
  { label: "7 Marla", defaultRoofSqFt: 750 },
  { label: "10 Marla", defaultRoofSqFt: 1050 },
  { label: "1 Kanal", defaultRoofSqFt: 1800 },
  { label: "Apartment / Shared Roof", defaultRoofSqFt: 150 },
  { label: "Custom", defaultRoofSqFt: 600 },
] as const;

export const DAILY_AI_REQUEST_LIMIT = 20;

export function getCityInfo(cityName: string): CityInfo {
  return (
    PAKISTAN_CITIES.find(
      (c) => c.name.toLowerCase() === cityName.toLowerCase()
    ) ?? PAKISTAN_CITIES[0]
  );
}
