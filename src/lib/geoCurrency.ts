import { CURRENCY_MAP, DEFAULT_FEATURED_CURRENCIES } from '../data/currencies';
import { ALL_COUNTRIES_LIST } from '../data/globalLocations';

export interface DetectedGeoCurrency {
  country: string;
  currencyCode: string;
  source: 'timezone' | 'locale' | 'gps' | 'default';
}

export const COUNTRY_TO_CURRENCY: Record<string, string> = {
  Afghanistan: 'AFN',
  Albania: 'ALL',
  Algeria: 'DZD',
  Andorra: 'EUR',
  Angola: 'AOA',
  'Antigua and Barbuda': 'XCD',
  Argentina: 'ARS',
  Armenia: 'AMD',
  Australia: 'AUD',
  Austria: 'EUR',
  Azerbaijan: 'AZN',
  Bahamas: 'BSD',
  Bahrain: 'BHD',
  Bangladesh: 'BDT',
  Barbados: 'BBD',
  Belarus: 'BYN',
  Belgium: 'EUR',
  Belize: 'BZD',
  Benin: 'XOF',
  Bhutan: 'BTN',
  Bolivia: 'BOB',
  'Bosnia and Herzegovina': 'BAM',
  Botswana: 'BWP',
  Brazil: 'BRL',
  Brunei: 'BND',
  Bulgaria: 'BGN',
  'Burkina Faso': 'XOF',
  Burundi: 'BIF',
  'Cabo Verde': 'CVE',
  Cambodia: 'KHR',
  Cameroon: 'XAF',
  Canada: 'CAD',
  'Central African Republic': 'XAF',
  Chad: 'XAF',
  Chile: 'CLP',
  China: 'CNY',
  Colombia: 'COP',
  Comoros: 'KMF',
  'Congo (DRC)': 'CDF',
  'Congo (Republic)': 'XAF',
  'Costa Rica': 'CRC',
  "Côte d'Ivoire": 'XOF',
  Croatia: 'EUR',
  Cuba: 'CUP',
  Cyprus: 'EUR',
  Czechia: 'CZK',
  Denmark: 'DKK',
  Djibouti: 'DJF',
  Dominica: 'XCD',
  'Dominican Republic': 'DOP',
  Ecuador: 'USD',
  Egypt: 'EGP',
  'El Salvador': 'USD',
  'Equatorial Guinea': 'XAF',
  Eritrea: 'ERN',
  Estonia: 'EUR',
  Eswatini: 'SZL',
  Ethiopia: 'ETB',
  Fiji: 'FJD',
  Finland: 'EUR',
  France: 'EUR',
  'French Polynesia': 'XPF',
  Gabon: 'XAF',
  Gambia: 'GMD',
  Georgia: 'GEL',
  Germany: 'EUR',
  Ghana: 'GHS',
  Greece: 'EUR',
  Greenland: 'DKK',
  Grenada: 'XCD',
  Guatemala: 'GTQ',
  Guinea: 'GNF',
  'Guinea-Bissau': 'XOF',
  Guyana: 'GYD',
  Haiti: 'HTG',
  Honduras: 'HNL',
  'Hong Kong': 'HKD',
  Hungary: 'HUF',
  Iceland: 'ISK',
  India: 'INR',
  Indonesia: 'IDR',
  Iran: 'IRR',
  Iraq: 'IQD',
  Ireland: 'EUR',
  Israel: 'ILS',
  Italy: 'EUR',
  Jamaica: 'JMD',
  Japan: 'JPY',
  Jordan: 'JOD',
  Kazakhstan: 'KZT',
  Kenya: 'KES',
  Kiribati: 'AUD',
  Kuwait: 'KWD',
  Kyrgyzstan: 'KGS',
  Laos: 'LAK',
  Latvia: 'EUR',
  Lebanon: 'LBP',
  Lesotho: 'LSL',
  Liberia: 'LRD',
  Libya: 'LYD',
  Liechtenstein: 'CHF',
  Lithuania: 'EUR',
  Luxembourg: 'EUR',
  Madagascar: 'MGA',
  Malawi: 'MWK',
  Malaysia: 'MYR',
  Maldives: 'MVR',
  Mali: 'XOF',
  Malta: 'EUR',
  'Marshall Islands': 'USD',
  Mauritania: 'MRU',
  Mauritius: 'MUR',
  Mexico: 'MXN',
  Micronesia: 'USD',
  Moldova: 'MDL',
  Monaco: 'EUR',
  Mongolia: 'MNT',
  Montenegro: 'EUR',
  Morocco: 'MAD',
  Mozambique: 'MZN',
  Myanmar: 'MMK',
  Namibia: 'NAD',
  Nauru: 'AUD',
  Nepal: 'NPR',
  Netherlands: 'EUR',
  'New Zealand': 'NZD',
  Nicaragua: 'NIO',
  Niger: 'XOF',
  Nigeria: 'NGN',
  'North Korea': 'KPW',
  'North Macedonia': 'MKD',
  Norway: 'NOK',
  Oman: 'OMR',
  Pakistan: 'PKR',
  Palau: 'USD',
  Palestine: 'ILS',
  Panama: 'PAB',
  'Papua New Guinea': 'PGK',
  Paraguay: 'PYG',
  Peru: 'PEN',
  Philippines: 'PHP',
  Poland: 'PLN',
  Portugal: 'EUR',
  'Puerto Rico': 'USD',
  Qatar: 'QAR',
  Romania: 'RON',
  Russia: 'RUB',
  Rwanda: 'RWF',
  'Saint Kitts and Nevis': 'XCD',
  'Saint Lucia': 'XCD',
  'Saint Vincent and the Grenadines': 'XCD',
  Samoa: 'WST',
  'San Marino': 'EUR',
  'Sao Tome and Principe': 'STN',
  'Saudi Arabia': 'SAR',
  Senegal: 'XOF',
  Serbia: 'RSD',
  Seychelles: 'SCR',
  'Sierra Leone': 'SLE',
  Singapore: 'SGD',
  Slovakia: 'EUR',
  Slovenia: 'EUR',
  'Solomon Islands': 'SBD',
  Somalia: 'SOS',
  'South Africa': 'ZAR',
  'South Korea': 'KRW',
  'South Sudan': 'SSP',
  Spain: 'EUR',
  'Sri Lanka': 'LKR',
  Sudan: 'SDG',
  Suriname: 'SRD',
  Sweden: 'SEK',
  Switzerland: 'CHF',
  Syria: 'SYP',
  Taiwan: 'TWD',
  Tajikistan: 'TJS',
  Tanzania: 'TZS',
  Thailand: 'THB',
  'Timor-Leste': 'USD',
  Togo: 'XOF',
  Tonga: 'TOP',
  'Trinidad and Tobago': 'TTD',
  Tunisia: 'TND',
  Turkey: 'TRY',
  Turkmenistan: 'TMT',
  Tuvalu: 'AUD',
  Uganda: 'UGX',
  Ukraine: 'UAH',
  'United Arab Emirates': 'AED',
  'United Kingdom': 'GBP',
  'United States': 'USD',
  Uruguay: 'UYU',
  Uzbekistan: 'UZS',
  Vanuatu: 'VUV',
  'Vatican City': 'EUR',
  Venezuela: 'VES',
  Vietnam: 'VND',
  Yemen: 'YER',
  Zambia: 'ZMW',
  Zimbabwe: 'ZWG',
};

const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'America/New_York': 'United States',
  'America/Chicago': 'United States',
  'America/Denver': 'United States',
  'America/Los_Angeles': 'United States',
  'America/Phoenix': 'United States',
  'America/Anchorage': 'United States',
  'Pacific/Honolulu': 'United States',
  'America/Puerto_Rico': 'Puerto Rico',
  'America/Toronto': 'Canada',
  'America/Vancouver': 'Canada',
  'America/Edmonton': 'Canada',
  'America/Winnipeg': 'Canada',
  'America/Halifax': 'Canada',
  'America/Mexico_City': 'Mexico',
  'America/Cancun': 'Mexico',
  'America/Sao_Paulo': 'Brazil',
  'America/Argentina/Buenos_Aires': 'Argentina',
  'America/Buenos_Aires': 'Argentina',
  'America/Santiago': 'Chile',
  'America/Bogota': 'Colombia',
  'America/Lima': 'Peru',
  'America/Caracas': 'Venezuela',
  'America/Panama': 'Panama',
  'America/Costa_Rica': 'Costa Rica',
  'America/Jamaica': 'Jamaica',
  'America/Santo_Domingo': 'Dominican Republic',
  'America/Guatemala': 'Guatemala',
  'Europe/London': 'United Kingdom',
  'Europe/Dublin': 'Ireland',
  'Europe/Paris': 'France',
  'Europe/Berlin': 'Germany',
  'Europe/Madrid': 'Spain',
  'Europe/Rome': 'Italy',
  'Europe/Lisbon': 'Portugal',
  'Europe/Amsterdam': 'Netherlands',
  'Europe/Brussels': 'Belgium',
  'Europe/Vienna': 'Austria',
  'Europe/Zurich': 'Switzerland',
  'Europe/Stockholm': 'Sweden',
  'Europe/Oslo': 'Norway',
  'Europe/Copenhagen': 'Denmark',
  'Europe/Helsinki': 'Finland',
  'Europe/Warsaw': 'Poland',
  'Europe/Prague': 'Czechia',
  'Europe/Athens': 'Greece',
  'Europe/Budapest': 'Hungary',
  'Europe/Bucharest': 'Romania',
  'Europe/Sofia': 'Bulgaria',
  'Europe/Zagreb': 'Croatia',
  'Europe/Belgrade': 'Serbia',
  'Europe/Kyiv': 'Ukraine',
  'Europe/Kiev': 'Ukraine',
  'Europe/Moscow': 'Russia',
  'Europe/Istanbul': 'Turkey',
  'Atlantic/Reykjavik': 'Iceland',
  'Asia/Kolkata': 'India',
  'Asia/Calcutta': 'India',
  'Asia/Karachi': 'Pakistan',
  'Asia/Dhaka': 'Bangladesh',
  'Asia/Kathmandu': 'Nepal',
  'Asia/Colombo': 'Sri Lanka',
  'Asia/Dubai': 'United Arab Emirates',
  'Asia/Riyadh': 'Saudi Arabia',
  'Asia/Qatar': 'Qatar',
  'Asia/Kuwait': 'Kuwait',
  'Asia/Bahrain': 'Bahrain',
  'Asia/Muscat': 'Oman',
  'Asia/Jerusalem': 'Israel',
  'Asia/Amman': 'Jordan',
  'Asia/Beirut': 'Lebanon',
  'Asia/Baghdad': 'Iraq',
  'Asia/Tehran': 'Iran',
  'Asia/Kabul': 'Afghanistan',
  'Asia/Tashkent': 'Uzbekistan',
  'Asia/Almaty': 'Kazakhstan',
  'Asia/Singapore': 'Singapore',
  'Asia/Kuala_Lumpur': 'Malaysia',
  'Asia/Jakarta': 'Indonesia',
  'Asia/Makassar': 'Indonesia',
  'Asia/Bangkok': 'Thailand',
  'Asia/Ho_Chi_Minh': 'Vietnam',
  'Asia/Saigon': 'Vietnam',
  'Asia/Manila': 'Philippines',
  'Asia/Yangon': 'Myanmar',
  'Asia/Phnom_Penh': 'Cambodia',
  'Asia/Hong_Kong': 'Hong Kong',
  'Asia/Taipei': 'Taiwan',
  'Asia/Shanghai': 'China',
  'Asia/Tokyo': 'Japan',
  'Asia/Seoul': 'South Korea',
  'Asia/Ulaanbaatar': 'Mongolia',
  'Africa/Lagos': 'Nigeria',
  'Africa/Accra': 'Ghana',
  'Africa/Nairobi': 'Kenya',
  'Africa/Kampala': 'Uganda',
  'Africa/Dar_es_Salaam': 'Tanzania',
  'Africa/Kigali': 'Rwanda',
  'Africa/Addis_Ababa': 'Ethiopia',
  'Africa/Cairo': 'Egypt',
  'Africa/Casablanca': 'Morocco',
  'Africa/Algiers': 'Algeria',
  'Africa/Tunis': 'Tunisia',
  'Africa/Johannesburg': 'South Africa',
  'Africa/Lusaka': 'Zambia',
  'Africa/Harare': 'Zimbabwe',
  'Africa/Dakar': 'Senegal',
  'Africa/Abidjan': "Côte d'Ivoire",
  'Australia/Sydney': 'Australia',
  'Australia/Melbourne': 'Australia',
  'Australia/Brisbane': 'Australia',
  'Australia/Perth': 'Australia',
  'Australia/Adelaide': 'Australia',
  'Pacific/Auckland': 'New Zealand',
  'Pacific/Fiji': 'Fiji',
  'Pacific/Tahiti': 'French Polynesia',
};

const REGION_CODE_TO_COUNTRY: Record<string, string> = {
  US: 'United States',
  GB: 'United Kingdom',
  UK: 'United Kingdom',
  IN: 'India',
  CA: 'Canada',
  AU: 'Australia',
  NZ: 'New Zealand',
  DE: 'Germany',
  FR: 'France',
  ES: 'Spain',
  IT: 'Italy',
  NL: 'Netherlands',
  BE: 'Belgium',
  AT: 'Austria',
  PT: 'Portugal',
  IE: 'Ireland',
  FI: 'Finland',
  GR: 'Greece',
  CH: 'Switzerland',
  SE: 'Sweden',
  NO: 'Norway',
  DK: 'Denmark',
  PL: 'Poland',
  CZ: 'Czechia',
  HU: 'Hungary',
  RO: 'Romania',
  TR: 'Turkey',
  RU: 'Russia',
  UA: 'Ukraine',
  JP: 'Japan',
  KR: 'South Korea',
  CN: 'China',
  HK: 'Hong Kong',
  TW: 'Taiwan',
  SG: 'Singapore',
  MY: 'Malaysia',
  ID: 'Indonesia',
  TH: 'Thailand',
  VN: 'Vietnam',
  PH: 'Philippines',
  PK: 'Pakistan',
  BD: 'Bangladesh',
  LK: 'Sri Lanka',
  NP: 'Nepal',
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  QA: 'Qatar',
  KW: 'Kuwait',
  EG: 'Egypt',
  NG: 'Nigeria',
  KE: 'Kenya',
  ZA: 'South Africa',
  GH: 'Ghana',
  MA: 'Morocco',
  BR: 'Brazil',
  MX: 'Mexico',
  AR: 'Argentina',
  CO: 'Colombia',
  CL: 'Chile',
  PE: 'Peru',
};

const DETECTED_GEO_STORAGE_KEY = 'sharekaroo_detected_geo_v1';

export function getCurrencyForCountry(countryName?: string | null): string {
  if (!countryName) return 'USD';
  const trimmed = countryName.trim();
  if (COUNTRY_TO_CURRENCY[trimmed]) {
    const code = COUNTRY_TO_CURRENCY[trimmed];
    return CURRENCY_MAP[code] ? code : 'USD';
  }
  const matchedCountry = ALL_COUNTRIES_LIST.find(
    (c) => c.toLowerCase() === trimmed.toLowerCase()
  );
  if (matchedCountry && COUNTRY_TO_CURRENCY[matchedCountry]) {
    const code = COUNTRY_TO_CURRENCY[matchedCountry];
    return CURRENCY_MAP[code] ? code : 'USD';
  }
  return 'USD';
}

export function matchKnownCountry(rawCountry?: string | null): string | null {
  if (!rawCountry) return null;
  const clean = rawCountry.trim().toLowerCase();
  if (!clean) return null;
  const direct = ALL_COUNTRIES_LIST.find((c) => c.toLowerCase() === clean);
  if (direct) return direct;
  if (clean === 'usa' || clean === 'united states of america' || clean === 'u.s.a.') {
    return 'United States';
  }
  if (clean === 'uk' || clean === 'great britain' || clean === 'england' || clean === 'britain') {
    return 'United Kingdom';
  }
  if (clean === 'uae') return 'United Arab Emirates';
  if (clean === 'russia' || clean === 'russian federation') return 'Russia';
  if (clean === 'south korea' || clean === 'republic of korea') return 'South Korea';
  if (clean === 'czech republic') return 'Czechia';
  if (clean === 'ivory coast') return "Côte d'Ivoire";
  return null;
}

export function detectUserCountryAndCurrency(): DetectedGeoCurrency {
  try {
    if (typeof Intl !== 'undefined') {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && TIMEZONE_TO_COUNTRY[tz]) {
        const country = TIMEZONE_TO_COUNTRY[tz];
        const currencyCode = getCurrencyForCountry(country);
        const result: DetectedGeoCurrency = { country, currencyCode, source: 'timezone' };
        try {
          localStorage.setItem(DETECTED_GEO_STORAGE_KEY, JSON.stringify(result));
        } catch {
          // ignore storage quota errors
        }
        return result;
      }
    }
  } catch {
    // ignore Intl fallback
  }

  try {
    if (typeof navigator !== 'undefined') {
      const locales = [...(navigator.languages || []), navigator.language].filter(Boolean);
      for (const loc of locales) {
        const parts = loc.split(/[-_]/);
        const region = parts.length > 1 ? parts[parts.length - 1].toUpperCase() : '';
        if (region && REGION_CODE_TO_COUNTRY[region]) {
          const country = REGION_CODE_TO_COUNTRY[region];
          const currencyCode = getCurrencyForCountry(country);
          const result: DetectedGeoCurrency = { country, currencyCode, source: 'locale' };
          try {
            localStorage.setItem(DETECTED_GEO_STORAGE_KEY, JSON.stringify(result));
          } catch {
            // ignore
          }
          return result;
        }
      }
    }
  } catch {
    // ignore navigator fallback
  }

  return {
    country: 'United States',
    currencyCode: 'USD',
    source: 'default',
  };
}

export function getCachedDetectedGeo(): DetectedGeoCurrency {
  try {
    const raw = localStorage.getItem(DETECTED_GEO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DetectedGeoCurrency>;
      if (parsed.country && parsed.currencyCode && CURRENCY_MAP[parsed.currencyCode]) {
        return {
          country: parsed.country,
          currencyCode: parsed.currencyCode,
          source: parsed.source || 'timezone',
        };
      }
    }
  } catch {
    // ignore
  }
  return detectUserCountryAndCurrency();
}

export function resolveQuickCurrencies(detectedCurrencyCode?: string): string[] {
  const list = [...DEFAULT_FEATURED_CURRENCIES];
  const cleanDetected = (detectedCurrencyCode || '').toUpperCase();
  if (cleanDetected && CURRENCY_MAP[cleanDetected] && !list.includes(cleanDetected)) {
    list.push(cleanDetected);
  }
  return list;
}
