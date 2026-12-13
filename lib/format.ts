const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatBillingMonth(yyyyMm: string): string {
  const [yearStr, monthStr] = yyyyMm.split("-");
  const monthIdx = Number(monthStr) - 1;
  if (!yearStr || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return yyyyMm;
  }
  return `${MONTH_NAMES[monthIdx]} ${yearStr}`;
}

export function formatBillingMonthShort(yyyyMm: string): string {
  const [yearStr, monthStr] = yyyyMm.split("-");
  const monthIdx = Number(monthStr) - 1;
  if (!yearStr || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return yyyyMm;
  }
  return `${MONTH_SHORT[monthIdx]} '${yearStr.slice(-2)}`;
}

export function formatPkr(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString("en-PK")}`;
}

export function formatPkrCompact(amount: number): string {
  if (Math.abs(amount) >= 1000) {
    const k = Math.round((amount / 1000) * 10) / 10;
    return `Rs. ${k}k`;
  }
  return `Rs. ${Math.round(amount)}`;
}
