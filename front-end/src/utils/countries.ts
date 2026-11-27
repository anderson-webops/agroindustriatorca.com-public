export interface CountryOption {
	code: string;
	label: string;
}

const COUNTRY_CODES = [
	"AD",
	"AE",
	"AF",
	"AG",
	"AI",
	"AL",
	"AM",
	"AO",
	"AR",
	"AT",
	"AU",
	"AW",
	"AZ",
	"BA",
	"BB",
	"BD",
	"BE",
	"BF",
	"BG",
	"BH",
	"BI",
	"BJ",
	"BN",
	"BO",
	"BR",
	"BS",
	"BT",
	"BW",
	"BY",
	"BZ",
	"CA",
	"CD",
	"CF",
	"CG",
	"CH",
	"CI",
	"CL",
	"CM",
	"CN",
	"CO",
	"CR",
	"CU",
	"CV",
	"CY",
	"CZ",
	"DE",
	"DJ",
	"DK",
	"DM",
	"DO",
	"DZ",
	"EC",
	"EE",
	"EG",
	"ER",
	"ES",
	"ET",
	"FI",
	"FJ",
	"FM",
	"FR",
	"GA",
	"GB",
	"GD",
	"GE",
	"GH",
	"GM",
	"GN",
	"GQ",
	"GR",
	"GT",
	"GW",
	"GY",
	"HK",
	"HN",
	"HR",
	"HT",
	"HU",
	"ID",
	"IE",
	"IL",
	"IN",
	"IQ",
	"IR",
	"IS",
	"IT",
	"JM",
	"JO",
	"JP",
	"KE",
	"KG",
	"KH",
	"KI",
	"KM",
	"KN",
	"KP",
	"KR",
	"KW",
	"KZ",
	"LA",
	"LB",
	"LC",
	"LI",
	"LK",
	"LR",
	"LS",
	"LT",
	"LU",
	"LV",
	"LY",
	"MA",
	"MC",
	"MD",
	"ME",
	"MG",
	"MH",
	"MK",
	"ML",
	"MM",
	"MN",
	"MR",
	"MT",
	"MU",
	"MV",
	"MW",
	"MX",
	"MY",
	"MZ",
	"NA",
	"NE",
	"NG",
	"NI",
	"NL",
	"NO",
	"NP",
	"NR",
	"NZ",
	"OM",
	"PA",
	"PE",
	"PG",
	"PH",
	"PK",
	"PL",
	"PT",
	"PW",
	"PY",
	"QA",
	"RO",
	"RS",
	"RU",
	"RW",
	"SA",
	"SB",
	"SC",
	"SD",
	"SE",
	"SG",
	"SI",
	"SK",
	"SL",
	"SM",
	"SN",
	"SO",
	"SR",
	"SS",
	"ST",
	"SV",
	"SY",
	"SZ",
	"TD",
	"TG",
	"TH",
	"TJ",
	"TL",
	"TM",
	"TN",
	"TO",
	"TR",
	"TT",
	"TV",
	"TW",
	"TZ",
	"UA",
	"UG",
	"US",
	"UY",
	"UZ",
	"VA",
	"VC",
	"VE",
	"VN",
	"VU",
	"WS",
	"YE",
	"ZA",
	"ZM",
	"ZW"
] as const;

const DEFAULT_PRIORITY_CODES = ["EC", "US", "CO", "PE", "MX", "ES"];
const FALLBACK_LOCALE = "en";

function normalizeCountryCode(value: string | null | undefined): string | null {
	if (!value) return null;

	const normalized = value.trim().toUpperCase();
	return normalized.length === 2 ? normalized : null;
}

function normalizeDisplayLocale(value: string | null | undefined): string {
	const normalized = value?.trim();
	if (!normalized) return FALLBACK_LOCALE;

	try {
		return Intl.getCanonicalLocales(normalized)[0] || FALLBACK_LOCALE;
	} catch {
		return FALLBACK_LOCALE;
	}
}

function getDisplayNames(locale: string): Intl.DisplayNames | null {
	const displayLocale = normalizeDisplayLocale(locale);

	try {
		return new Intl.DisplayNames([displayLocale], { type: "region" });
	} catch {
		try {
			return new Intl.DisplayNames([FALLBACK_LOCALE], { type: "region" });
		} catch {
			return null;
		}
	}
}

export function getCountryOptions(
	locale: string,
	priorityCodes: string[] = DEFAULT_PRIORITY_CODES
): CountryOption[] {
	const displayLocale = normalizeDisplayLocale(locale);
	const displayNames = getDisplayNames(locale);
	const normalizedPriorityCodes = priorityCodes
		.map(normalizeCountryCode)
		.filter((code): code is string => Boolean(code));
	const priorityRank = new Map(
		normalizedPriorityCodes.map((code, index) => [code, index])
	);
	const countryCodes = Array.from(
		new Set([...normalizedPriorityCodes, ...COUNTRY_CODES])
	);

	return countryCodes
		.map(code => ({
			code,
			label: displayNames?.of(code) || code
		}))
		.sort((left, right) => {
			const leftRank = priorityRank.get(left.code);
			const rightRank = priorityRank.get(right.code);

			if (leftRank !== undefined && rightRank !== undefined) {
				return leftRank - rightRank;
			}

			if (leftRank !== undefined) return -1;
			if (rightRank !== undefined) return 1;

			return left.label.localeCompare(right.label, displayLocale);
		});
}
