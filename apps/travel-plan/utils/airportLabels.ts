/** Common IATA → Traditional Chinese airport name (TW / JP focused). */
const AIRPORT_NAME_ZH: Record<string, string> = {
  TPE: '桃園國際機場',
  TSA: '台北松山機場',
  KHH: '高雄國際機場',
  RMQ: '台中清泉崗機場',
  HUN: '花蓮機場',
  KIX: '關西國際機場',
  ITM: '大阪伊丹機場',
  UKB: '神戶機場',
  NRT: '成田國際機場',
  HND: '羽田機場',
  NGO: '中部國際機場（名古屋）',
  FUK: '福岡機場',
  HSG: '佐賀機場',
  CTS: '新千歲機場',
  OKA: '那霸機場',
  KMJ: '熊本機場',
  KOJ: '鹿兒島機場',
  OIT: '大分機場',
  NGS: '長崎機場',
  KMI: '宮崎機場',
  HIJ: '廣島機場',
  UBJ: '山口宇部機場',
  OKJ: '岡山機場',
  TKS: '德島機場',
  SDJ: '仙台機場',
  FSZ: '靜岡機場',
  TAK: '高松機場',
  MYJ: '松山機場（愛媛）',
  KCZ: '高知機場',
  KKJ: '北九州機場',
  TOY: '富山機場',
  KMQ: '小松機場',
  AOJ: '青森機場',
  AXT: '秋田機場',
  SYO: '庄內機場',
  SHB: '中標津機場',
  MMB: '女滿別機場',
  AKJ: '旭川機場',
  OBO: '帶廣機場',
  KUH: '釧路機場',
  WKJ: '稚內機場',
  ICN: '仁川國際機場',
  GMP: '金浦機場',
  HKG: '香港國際機場',
  MFM: '澳門國際機場',
  SIN: '新加坡樟宜機場',
  BKK: '曼谷蘇凡納布機場',
  DMK: '曼谷廊曼機場',
  LAX: '洛杉磯國際機場',
  SFO: '舊金山國際機場',
  SEA: '西雅圖機場',
  YVR: '溫哥華機場',
  FRA: '法蘭克福機場',
  AMS: '阿姆斯特丹史基浦機場',
  LHR: '倫敦希斯洛機場',
  CDG: '巴黎戴高樂機場',
};

const TIMEZONE_LABEL_ZH: Record<string, string> = {
  'Asia/Taipei': '台北時間',
  'Asia/Tokyo': '日本時間',
  'Asia/Seoul': '韓國時間',
  'Asia/Hong_Kong': '香港時間',
  'Asia/Macau': '澳門時間',
  'Asia/Singapore': '新加坡時間',
  'Asia/Bangkok': '曼谷時間',
  'Asia/Shanghai': '中國時間',
  'America/Los_Angeles': '美西時間',
  'America/Vancouver': '溫哥華時間',
  'America/New_York': '美東時間',
  'Europe/London': '倫敦時間',
  'Europe/Paris': '巴黎時間',
  'Europe/Amsterdam': '阿姆斯特丹時間',
  'Europe/Berlin': '柏林時間',
  UTC: '世界協調時間',
};

export function airportNameZh(iataOrIcao: string | null | undefined): string | null {
  const code = (iataOrIcao || '').trim().toUpperCase();
  if (!code) return null;
  return AIRPORT_NAME_ZH[code] ?? null;
}

export function timeZoneLabelZh(timeZone: string | null | undefined): string | null {
  const zone = (timeZone || '').trim();
  if (!zone) return null;
  return TIMEZONE_LABEL_ZH[zone] ?? null;
}

/**
 * Build display label: `TPE 桃園國際機場` (prefer Chinese; fall back to English short/name).
 */
export function formatAirportLabel(options: {
  iata?: string | null;
  icao?: string | null;
  englishName?: string | null;
  shortName?: string | null;
}): string {
  const code = (options.iata || options.icao || '').trim().toUpperCase();
  const zh = airportNameZh(code);
  const english = (options.shortName || options.englishName || '').trim();
  if (code && zh) return `${code} ${zh}`;
  if (code && english) return `${code} ${english}`;
  return zh || english || code;
}
