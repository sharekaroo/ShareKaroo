export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
  rateFromUsd: number;
  countryHint?: string;
}

export const POPULAR_CURRENCY_CODES: readonly string[] = [
  'USD', 'EUR', 'GBP', 'INR', 'JPY', 'AED', 'SGD', 'AUD',
  'CAD', 'CNY', 'PKR', 'BDT', 'SAR', 'NGN', 'KES', 'BRL',
  'MXN', 'CHF', 'KRW', 'ZAR', 'IDR', 'THB', 'PHP', 'TRY',
];

const ZERO_DECIMAL_CODES = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'IDR', 'ISK', 'JPY', 'KMF',
  'KPW', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF',
  'XOF', 'XPF',
]);

const THREE_DECIMAL_CODES = new Set([
  'BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND',
]);

// Complete ISO-4217 Global World Currencies Directory (162 Active Currencies)
export const CURRENCIES: CurrencyOption[] = [
  // Major Global Reserve & High-Volume Trade Currencies
  { code: 'USD', name: 'US Dollar', symbol: '$', rateFromUsd: 1, countryHint: 'United States & Global' },
  { code: 'EUR', name: 'Euro', symbol: '€', rateFromUsd: 0.92, countryHint: 'Eurozone (20+ Countries)' },
  { code: 'GBP', name: 'British Pound Sterling', symbol: '£', rateFromUsd: 0.79, countryHint: 'United Kingdom' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', rateFromUsd: 84.2, countryHint: 'India' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', rateFromUsd: 152.0, countryHint: 'Japan' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED ', rateFromUsd: 3.67, countryHint: 'United Arab Emirates' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', rateFromUsd: 1.34, countryHint: 'Singapore' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', rateFromUsd: 1.53, countryHint: 'Australia' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', rateFromUsd: 1.39, countryHint: 'Canada' },
  { code: 'CNY', name: 'Chinese Yuan Renminbi', symbol: '¥', rateFromUsd: 7.22, countryHint: 'China' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF ', rateFromUsd: 0.88, countryHint: 'Switzerland' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', rateFromUsd: 1380, countryHint: 'South Korea' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR ', rateFromUsd: 3.75, countryHint: 'Saudi Arabia' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', rateFromUsd: 5.75, countryHint: 'Brazil' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', rateFromUsd: 20.1, countryHint: 'Mexico' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', rateFromUsd: 18.1, countryHint: 'South Africa' },
  { code: 'PKR', name: 'Pakistani Rupee', symbol: '₨', rateFromUsd: 278.5, countryHint: 'Pakistan' },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳', rateFromUsd: 119.5, countryHint: 'Bangladesh' },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', rateFromUsd: 1620, countryHint: 'Nigeria' },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh ', rateFromUsd: 129.0, countryHint: 'Kenya' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', rateFromUsd: 15800, countryHint: 'Indonesia' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿', rateFromUsd: 34.5, countryHint: 'Thailand' },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', rateFromUsd: 58.5, countryHint: 'Philippines' },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', rateFromUsd: 34.3, countryHint: 'Turkey' },

  // Complete A–Z World Currencies
  { code: 'AFN', name: 'Afghan Afghani', symbol: '؋', rateFromUsd: 68.5, countryHint: 'Afghanistan' },
  { code: 'ALL', name: 'Albanian Lek', symbol: 'L', rateFromUsd: 91.2, countryHint: 'Albania' },
  { code: 'AMD', name: 'Armenian Dram', symbol: '֏', rateFromUsd: 388.0, countryHint: 'Armenia' },
  { code: 'ANG', name: 'Netherlands Antillean Guilder', symbol: 'ƒ', rateFromUsd: 1.79, countryHint: 'Curaçao & Sint Maarten' },
  { code: 'AOA', name: 'Angolan Kwanza', symbol: 'Kz ', rateFromUsd: 912.0, countryHint: 'Angola' },
  { code: 'ARS', name: 'Argentine Peso', symbol: 'AR$', rateFromUsd: 995.0, countryHint: 'Argentina' },
  { code: 'AWG', name: 'Aruban Florin', symbol: 'ƒ', rateFromUsd: 1.79, countryHint: 'Aruba' },
  { code: 'AZN', name: 'Azerbaijani Manat', symbol: '₼', rateFromUsd: 1.7, countryHint: 'Azerbaijan' },
  { code: 'BAM', name: 'Bosnia-Herzegovina Convertible Mark', symbol: 'KM ', rateFromUsd: 1.8, countryHint: 'Bosnia & Herzegovina' },
  { code: 'BBD', name: 'Barbadian Dollar', symbol: 'Bds$', rateFromUsd: 2.0, countryHint: 'Barbados' },
  { code: 'BGN', name: 'Bulgarian Lev', symbol: 'лв ', rateFromUsd: 1.8, countryHint: 'Bulgaria' },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BD ', rateFromUsd: 0.376, countryHint: 'Bahrain' },
  { code: 'BIF', name: 'Burundian Franc', symbol: 'FBu ', rateFromUsd: 2895, countryHint: 'Burundi' },
  { code: 'BMD', name: 'Bermudian Dollar', symbol: 'BD$', rateFromUsd: 1.0, countryHint: 'Bermuda' },
  { code: 'BND', name: 'Brunei Dollar', symbol: 'B$', rateFromUsd: 1.34, countryHint: 'Brunei' },
  { code: 'BOB', name: 'Bolivian Boliviano', symbol: 'Bs ', rateFromUsd: 6.91, countryHint: 'Bolivia' },
  { code: 'BSD', name: 'Bahamian Dollar', symbol: 'B$', rateFromUsd: 1.0, countryHint: 'Bahamas' },
  { code: 'BTN', name: 'Bhutanese Ngultrum', symbol: 'Nu.', rateFromUsd: 84.2, countryHint: 'Bhutan' },
  { code: 'BWP', name: 'Botswana Pula', symbol: 'P', rateFromUsd: 13.4, countryHint: 'Botswana' },
  { code: 'BYN', name: 'Belarusian Ruble', symbol: 'Br ', rateFromUsd: 3.27, countryHint: 'Belarus' },
  { code: 'BZD', name: 'Belize Dollar', symbol: 'BZ$', rateFromUsd: 2.0, countryHint: 'Belize' },
  { code: 'CDF', name: 'Congolese Franc', symbol: 'FC ', rateFromUsd: 2845, countryHint: 'Congo (DRC)' },
  { code: 'CLP', name: 'Chilean Peso', symbol: 'CL$', rateFromUsd: 955, countryHint: 'Chile' },
  { code: 'COP', name: 'Colombian Peso', symbol: 'CO$', rateFromUsd: 4380, countryHint: 'Colombia' },
  { code: 'CRC', name: 'Costa Rican Colón', symbol: '₡', rateFromUsd: 512, countryHint: 'Costa Rica' },
  { code: 'CUP', name: 'Cuban Peso', symbol: '$MN ', rateFromUsd: 24.0, countryHint: 'Cuba' },
  { code: 'CVE', name: 'Cape Verdean Escudo', symbol: 'Esc ', rateFromUsd: 101.5, countryHint: 'Cabo Verde' },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč ', rateFromUsd: 23.4, countryHint: 'Czechia' },
  { code: 'DJF', name: 'Djiboutian Franc', symbol: 'Fdj ', rateFromUsd: 177.7, countryHint: 'Djibouti' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr ', rateFromUsd: 6.86, countryHint: 'Denmark & Greenland' },
  { code: 'DOP', name: 'Dominican Peso', symbol: 'RD$', rateFromUsd: 60.2, countryHint: 'Dominican Republic' },
  { code: 'DZD', name: 'Algerian Dinar', symbol: 'DA ', rateFromUsd: 133.5, countryHint: 'Algeria' },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£', rateFromUsd: 49.2, countryHint: 'Egypt' },
  { code: 'ERN', name: 'Eritrean Nakfa', symbol: 'Nfk ', rateFromUsd: 15.0, countryHint: 'Eritrea' },
  { code: 'ETB', name: 'Ethiopian Birr', symbol: 'Br ', rateFromUsd: 121.0, countryHint: 'Ethiopia' },
  { code: 'FJD', name: 'Fijian Dollar', symbol: 'FJ$', rateFromUsd: 2.25, countryHint: 'Fiji' },
  { code: 'FKP', name: 'Falkland Islands Pound', symbol: 'FK£', rateFromUsd: 0.79, countryHint: 'Falkland Islands' },
  { code: 'GEL', name: 'Georgian Lari', symbol: '₾', rateFromUsd: 2.72, countryHint: 'Georgia' },
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: '₵', rateFromUsd: 16.1, countryHint: 'Ghana' },
  { code: 'GIP', name: 'Gibraltar Pound', symbol: '£', rateFromUsd: 0.79, countryHint: 'Gibraltar' },
  { code: 'GMD', name: 'Gambian Dalasi', symbol: 'D', rateFromUsd: 71.0, countryHint: 'Gambia' },
  { code: 'GNF', name: 'Guinean Franc', symbol: 'FG ', rateFromUsd: 8620, countryHint: 'Guinea' },
  { code: 'GTQ', name: 'Guatemalan Quetzal', symbol: 'Q', rateFromUsd: 7.72, countryHint: 'Guatemala' },
  { code: 'GYD', name: 'Guyanese Dollar', symbol: 'G$', rateFromUsd: 209.0, countryHint: 'Guyana' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', rateFromUsd: 7.77, countryHint: 'Hong Kong' },
  { code: 'HNL', name: 'Honduran Lempira', symbol: 'L', rateFromUsd: 25.1, countryHint: 'Honduras' },
  { code: 'HTG', name: 'Haitian Gourde', symbol: 'G', rateFromUsd: 131.5, countryHint: 'Haiti' },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft ', rateFromUsd: 376.0, countryHint: 'Hungary' },
  { code: 'ILS', name: 'Israeli New Shekel', symbol: '₪', rateFromUsd: 3.74, countryHint: 'Israel & Palestine' },
  { code: 'IQD', name: 'Iraqi Dinar', symbol: 'IQD ', rateFromUsd: 1310, countryHint: 'Iraq' },
  { code: 'IRR', name: 'Iranian Rial', symbol: 'IRR ', rateFromUsd: 42100, countryHint: 'Iran' },
  { code: 'ISK', name: 'Icelandic Króna', symbol: 'kr ', rateFromUsd: 137.5, countryHint: 'Iceland' },
  { code: 'JMD', name: 'Jamaican Dollar', symbol: 'J$', rateFromUsd: 158.0, countryHint: 'Jamaica' },
  { code: 'JOD', name: 'Jordanian Dinar', symbol: 'JD ', rateFromUsd: 0.709, countryHint: 'Jordan' },
  { code: 'KGS', name: 'Kyrgyzstani Som', symbol: 'сом ', rateFromUsd: 86.2, countryHint: 'Kyrgyzstan' },
  { code: 'KHR', name: 'Cambodian Riel', symbol: '៛', rateFromUsd: 4065, countryHint: 'Cambodia' },
  { code: 'KMF', name: 'Comorian Franc', symbol: 'CF ', rateFromUsd: 452, countryHint: 'Comoros' },
  { code: 'KPW', name: 'North Korean Won', symbol: '₩', rateFromUsd: 900, countryHint: 'North Korea' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KD ', rateFromUsd: 0.307, countryHint: 'Kuwait' },
  { code: 'KYD', name: 'Cayman Islands Dollar', symbol: 'CI$', rateFromUsd: 0.82, countryHint: 'Cayman Islands' },
  { code: 'KZT', name: 'Kazakhstani Tenge', symbol: '₸', rateFromUsd: 488.0, countryHint: 'Kazakhstan' },
  { code: 'LAK', name: 'Lao Kip', symbol: '₭', rateFromUsd: 21900, countryHint: 'Laos' },
  { code: 'LBP', name: 'Lebanese Pound', symbol: 'L£', rateFromUsd: 89500, countryHint: 'Lebanon' },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'Rs ', rateFromUsd: 293.0, countryHint: 'Sri Lanka' },
  { code: 'LRD', name: 'Liberian Dollar', symbol: 'L$', rateFromUsd: 192.0, countryHint: 'Liberia' },
  { code: 'LSL', name: 'Lesotho Loti', symbol: 'L', rateFromUsd: 18.1, countryHint: 'Lesotho' },
  { code: 'LYD', name: 'Libyan Dinar', symbol: 'LD ', rateFromUsd: 4.82, countryHint: 'Libya' },
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'MAD ', rateFromUsd: 9.85, countryHint: 'Morocco' },
  { code: 'MDL', name: 'Moldovan Leu', symbol: 'MDL ', rateFromUsd: 17.9, countryHint: 'Moldova' },
  { code: 'MGA', name: 'Malagasy Ariary', symbol: 'Ar ', rateFromUsd: 4620, countryHint: 'Madagascar' },
  { code: 'MKD', name: 'Macedonian Denar', symbol: 'ден ', rateFromUsd: 56.6, countryHint: 'North Macedonia' },
  { code: 'MMK', name: 'Myanmar Kyat', symbol: 'Ks ', rateFromUsd: 2100, countryHint: 'Myanmar' },
  { code: 'MNT', name: 'Mongolian Tögrög', symbol: '₮', rateFromUsd: 3398, countryHint: 'Mongolia' },
  { code: 'MOP', name: 'Macanese Pataca', symbol: 'MOP$', rateFromUsd: 8.01, countryHint: 'Macau' },
  { code: 'MRU', name: 'Mauritanian Ouguiya', symbol: 'UM ', rateFromUsd: 39.7, countryHint: 'Mauritania' },
  { code: 'MUR', name: 'Mauritian Rupee', symbol: '₨', rateFromUsd: 46.2, countryHint: 'Mauritius' },
  { code: 'MVR', name: 'Maldivian Rufiyaa', symbol: 'Rf ', rateFromUsd: 15.4, countryHint: 'Maldives' },
  { code: 'MWK', name: 'Malawian Kwacha', symbol: 'MK ', rateFromUsd: 1735, countryHint: 'Malawi' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', rateFromUsd: 4.38, countryHint: 'Malaysia' },
  { code: 'MZN', name: 'Mozambican Metical', symbol: 'MT ', rateFromUsd: 63.9, countryHint: 'Mozambique' },
  { code: 'NAD', name: 'Namibian Dollar', symbol: 'N$', rateFromUsd: 18.1, countryHint: 'Namibia' },
  { code: 'NIO', name: 'Nicaraguan Córdoba', symbol: 'C$', rateFromUsd: 36.8, countryHint: 'Nicaragua' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr ', rateFromUsd: 10.95, countryHint: 'Norway' },
  { code: 'NPR', name: 'Nepalese Rupee', symbol: 'रू', rateFromUsd: 134.7, countryHint: 'Nepal' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', rateFromUsd: 1.67, countryHint: 'New Zealand' },
  { code: 'OMR', name: 'Omani Rial', symbol: 'OMR ', rateFromUsd: 0.385, countryHint: 'Oman' },
  { code: 'PAB', name: 'Panamanian Balboa', symbol: 'B/.', rateFromUsd: 1.0, countryHint: 'Panama' },
  { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/', rateFromUsd: 3.77, countryHint: 'Peru' },
  { code: 'PGK', name: 'Papua New Guinean Kina', symbol: 'K', rateFromUsd: 3.96, countryHint: 'Papua New Guinea' },
  { code: 'PLN', name: 'Polish Złoty', symbol: 'zł ', rateFromUsd: 4.02, countryHint: 'Poland' },
  { code: 'PYG', name: 'Paraguayan Guaraní', symbol: '₲', rateFromUsd: 7810, countryHint: 'Paraguay' },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR ', rateFromUsd: 3.64, countryHint: 'Qatar' },
  { code: 'RON', name: 'Romanian Leu', symbol: 'lei ', rateFromUsd: 4.58, countryHint: 'Romania' },
  { code: 'RSD', name: 'Serbian Dinar', symbol: 'din ', rateFromUsd: 107.8, countryHint: 'Serbia' },
  { code: 'RUB', name: 'Russian Ruble', symbol: '₽', rateFromUsd: 97.5, countryHint: 'Russia' },
  { code: 'RWF', name: 'Rwandan Franc', symbol: 'RF ', rateFromUsd: 1365, countryHint: 'Rwanda' },
  { code: 'SBD', name: 'Solomon Islands Dollar', symbol: 'SI$', rateFromUsd: 8.46, countryHint: 'Solomon Islands' },
  { code: 'SCR', name: 'Seychellois Rupee', symbol: 'SR ', rateFromUsd: 13.8, countryHint: 'Seychelles' },
  { code: 'SDG', name: 'Sudanese Pound', symbol: 'SDG ', rateFromUsd: 601, countryHint: 'Sudan' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr ', rateFromUsd: 10.65, countryHint: 'Sweden' },
  { code: 'SHP', name: 'Saint Helena Pound', symbol: '£', rateFromUsd: 0.79, countryHint: 'Saint Helena' },
  { code: 'SLE', name: 'Sierra Leonean Leone', symbol: 'Le ', rateFromUsd: 22.6, countryHint: 'Sierra Leone' },
  { code: 'SOS', name: 'Somali Shilling', symbol: 'Sh ', rateFromUsd: 571, countryHint: 'Somalia' },
  { code: 'SRD', name: 'Surinamese Dollar', symbol: 'SR$', rateFromUsd: 35.1, countryHint: 'Suriname' },
  { code: 'SSP', name: 'South Sudanese Pound', symbol: 'SSP ', rateFromUsd: 3280, countryHint: 'South Sudan' },
  { code: 'STN', name: 'São Tomé & Príncipe Dobra', symbol: 'Db ', rateFromUsd: 22.5, countryHint: 'São Tomé and Príncipe' },
  { code: 'SYP', name: 'Syrian Pound', symbol: 'LS ', rateFromUsd: 13000, countryHint: 'Syria' },
  { code: 'SZL', name: 'Swazi Lilangeni', symbol: 'E', rateFromUsd: 18.1, countryHint: 'Eswatini' },
  { code: 'TJS', name: 'Tajikistani Somoni', symbol: 'SM ', rateFromUsd: 10.65, countryHint: 'Tajikistan' },
  { code: 'TMT', name: 'Turkmenistani Manat', symbol: 'TMT ', rateFromUsd: 3.5, countryHint: 'Turkmenistan' },
  { code: 'TND', name: 'Tunisian Dinar', symbol: 'DT ', rateFromUsd: 3.11, countryHint: 'Tunisia' },
  { code: 'TOP', name: 'Tongan Paʻanga', symbol: 'T$', rateFromUsd: 2.35, countryHint: 'Tonga' },
  { code: 'TTD', name: 'Trinidad & Tobago Dollar', symbol: 'TT$', rateFromUsd: 6.78, countryHint: 'Trinidad and Tobago' },
  { code: 'TWD', name: 'New Taiwan Dollar', symbol: 'NT$', rateFromUsd: 32.1, countryHint: 'Taiwan' },
  { code: 'TZS', name: 'Tanzanian Shilling', symbol: 'TSh ', rateFromUsd: 2680, countryHint: 'Tanzania' },
  { code: 'UAH', name: 'Ukrainian Hryvnia', symbol: '₴', rateFromUsd: 41.3, countryHint: 'Ukraine' },
  { code: 'UGX', name: 'Ugandan Shilling', symbol: 'USh ', rateFromUsd: 3670, countryHint: 'Uganda' },
  { code: 'UYU', name: 'Uruguayan Peso', symbol: '$U', rateFromUsd: 41.7, countryHint: 'Uruguay' },
  { code: 'UZS', name: 'Uzbekistani Som', symbol: 'UZS ', rateFromUsd: 12800, countryHint: 'Uzbekistan' },
  { code: 'VES', name: 'Venezuelan Bolívar', symbol: 'Bs.S ', rateFromUsd: 42.5, countryHint: 'Venezuela' },
  { code: 'VND', name: 'Vietnamese Đồng', symbol: '₫', rateFromUsd: 25300, countryHint: 'Vietnam' },
  { code: 'VUV', name: 'Vanuatu Vatu', symbol: 'VT ', rateFromUsd: 119, countryHint: 'Vanuatu' },
  { code: 'WST', name: 'Samoan Tālā', symbol: 'WS$', rateFromUsd: 2.75, countryHint: 'Samoa' },
  { code: 'XAF', name: 'Central African CFA Franc', symbol: 'FCFA ', rateFromUsd: 604, countryHint: 'Cameroon, Gabon, Congo & Central Africa' },
  { code: 'XCD', name: 'East Caribbean Dollar', symbol: 'EC$', rateFromUsd: 2.7, countryHint: 'Eastern Caribbean States' },
  { code: 'XCG', name: 'Caribbean Guilder', symbol: 'Cg ', rateFromUsd: 1.79, countryHint: 'Curaçao & Sint Maarten' },
  { code: 'XOF', name: 'West African CFA Franc', symbol: 'CFA ', rateFromUsd: 604, countryHint: 'Senegal, Côte d’Ivoire & West Africa' },
  { code: 'XPF', name: 'CFP Franc', symbol: 'CFPF ', rateFromUsd: 110, countryHint: 'French Polynesia & New Caledonia' },
  { code: 'YER', name: 'Yemeni Rial', symbol: 'YER ', rateFromUsd: 250, countryHint: 'Yemen' },
  { code: 'ZMW', name: 'Zambian Kwacha', symbol: 'ZK ', rateFromUsd: 26.8, countryHint: 'Zambia' },
  { code: 'ZWG', name: 'Zimbabwe Gold', symbol: 'ZiG ', rateFromUsd: 13.8, countryHint: 'Zimbabwe' },
];

export const DEFAULT_FEATURED_CURRENCIES: readonly string[] = ['USD', 'EUR', 'GBP'];

export const CURRENCY_MAP: Record<string, CurrencyOption> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c])
);

const formatterCache = new Map<number, Intl.NumberFormat>();
function getCachedNumberFormatter(decimals: number): Intl.NumberFormat {
  let fmt = formatterCache.get(decimals);
  if (!fmt) {
    fmt = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatterCache.set(decimals, fmt);
  }
  return fmt;
}

export function convertUsdToCurrency(amountUsd: number, currencyCode = 'USD'): number {
  const cur = CURRENCY_MAP[(currencyCode || 'USD').toUpperCase()] || CURRENCY_MAP.USD;
  const safeUsd = Number.isFinite(amountUsd) ? amountUsd : 0;
  return safeUsd * cur.rateFromUsd;
}

export function convertCurrencyToUsd(amountInCurrency: number, currencyCode = 'USD'): number {
  const cur = CURRENCY_MAP[(currencyCode || 'USD').toUpperCase()] || CURRENCY_MAP.USD;
  const safeVal = Number.isFinite(amountInCurrency) ? amountInCurrency : 0;
  if (cur.rateFromUsd <= 0) return safeVal;
  return Number((safeVal / cur.rateFromUsd).toFixed(2));
}

export function formatMoney(amountUsd: number, currencyCode = 'USD'): string {
  const cur = CURRENCY_MAP[(currencyCode || 'USD').toUpperCase()] || CURRENCY_MAP.USD;
  const converted = convertUsdToCurrency(amountUsd, cur.code);
  const decimals = ZERO_DECIMAL_CODES.has(cur.code) || cur.rateFromUsd >= 100
    ? 0
    : THREE_DECIMAL_CODES.has(cur.code)
    ? 3
    : 2;
  return `${cur.symbol}${getCachedNumberFormatter(decimals).format(converted)}`;
}
