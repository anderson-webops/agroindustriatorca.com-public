import { env } from "node:process";
import { ConnectionString } from "mongodb-connection-string-url";
import { z } from "zod";

const rawEnvSchema = z.object({
	NODE_ENV: z.enum(["development", "test", "production"]).optional(),
	HOST: z.string().optional(),
	PORT: z.string().optional(),
	TRUST_PROXY_HOPS: z.string().optional(),
	SESSION_SECRET: z.string().optional(),
	SESSION_SECRETS: z.string().optional(),
	SESSION_MAX_AGE_HOURS: z.string().optional(),
	CROSS_SITE: z.string().optional(),
	MONGODB_URI: z.string().optional(),
	MONGODB_ALLOW_INSECURE_LOCALHOST: z.string().optional(),
	MONGODB_MAX_CONNECTING: z.string().optional(),
	MONGODB_MAX_POOL_SIZE: z.string().optional(),
	MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.string().optional(),
	MONGODB_SOCKET_TIMEOUT_MS: z.string().optional(),
	MONGODB_WAIT_QUEUE_TIMEOUT_MS: z.string().optional(),
	VAULT_ADDR: z.string().optional(),
	VAULT_ROLE_ID: z.string().optional(),
	VAULT_SECRET_ID: z.string().optional(),
	API_ALLOWED_ORIGINS: z.string().optional(),
	OUTBOUND_HTTP_TIMEOUT_MS: z.string().optional(),
	OUTBOUND_HTTP_MAX_BYTES: z.string().optional(),
	SMTP_HOST: z.string().optional(),
	SMTP_PORT: z.string().optional(),
	SMTP_SECURE: z.string().optional(),
	SMTP_USER: z.string().optional(),
	SMTP_PASS: z.string().optional(),
	SMTP_FROM: z.string().optional(),
	NOTIFICATION_EMAIL: z.string().optional(),
	CONTACT_AUTOREPLY_ENABLED: z.string().optional(),
	FRONTEND_DIST_DIR: z.string().optional(),
	SERVE_FRONTEND: z.string().optional(),
	FRONTEND_PUBLIC_URL: z.string().optional(),
	BACKEND_PUBLIC_URL: z.string().optional(),
	SEED_DEFAULT_PRODUCTS: z.string().optional(),
	ONLINE_ORDERING_ENABLED: z.string().optional(),
	STORE_CURRENCY: z.string().optional(),
	STORE_COUNTRY: z.string().optional(),
	LOCAL_DELIVERY_CITIES: z.string().optional(),
	LOCAL_DELIVERY_RATE: z.string().optional(),
	NATIONAL_DELIVERY_RATE: z.string().optional(),
	INTERNATIONAL_DELIVERY_RATE: z.string().optional(),
	FREE_SHIPPING_THRESHOLD: z.string().optional(),
	DEFAULT_TAX_RATE: z.string().optional(),
	TAX_SHIPPING: z.string().optional(),
	PAYMENT_PROVIDER: z.string().optional(),
	CHECKOUT_SUCCESS_PATH: z.string().optional(),
	CHECKOUT_CANCEL_PATH: z.string().optional(),
	STRIPE_SECRET_KEY: z.string().optional(),
	STRIPE_WEBHOOK_SECRET: z.string().optional(),
	STRIPE_AUTOMATIC_TAX: z.string().optional(),
	STRIPE_SUCCESS_PATH: z.string().optional(),
	STRIPE_CANCEL_PATH: z.string().optional(),
	STRIPE_ALLOWED_SHIPPING_COUNTRIES: z.string().optional(),
	PAYPHONE_TOKEN: z.string().optional(),
	PAYPHONE_STORE_ID: z.string().optional(),
	PAYPHONE_CHECKOUT_METHOD: z.string().optional(),
	TURNSTILE_ENABLED: z.string().optional(),
	TURNSTILE_SITE_KEY: z.string().optional(),
	TURNSTILE_SECRET_KEY: z.string().optional(),
	TURNSTILE_EXPECTED_HOSTNAME: z.string().optional(),
	ACCOUNT_EMAIL_VERIFICATION_ENFORCED: z.string().optional(),
	ACCOUNT_EMAIL_VERIFICATION_TOKEN_TTL_MINUTES: z.string().optional(),
	ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES: z.string().optional(),
	ACCOUNT_EMAIL_VERIFICATION_PATH: z.string().optional(),
	ACCOUNT_PASSWORD_RESET_PATH: z.string().optional(),
	AUTH_SOCIAL_SUCCESS_PATH: z.string().optional(),
	AUTH_SOCIAL_FAILURE_PATH: z.string().optional(),
	GOOGLE_OAUTH_CLIENT_ID: z.string().optional(),
	GOOGLE_OAUTH_CLIENT_SECRET: z.string().optional(),
	FACEBOOK_OAUTH_CLIENT_ID: z.string().optional(),
	FACEBOOK_OAUTH_CLIENT_SECRET: z.string().optional()
});

const rawEnv = rawEnvSchema.parse(env);
const isProduction = rawEnv.NODE_ENV === "production";
const loopbackHostnames = new Set(["127.0.0.1", "::1", "localhost"]);

function parsePositiveNumber(
	name: string,
	value: string | undefined,
	fallback: number,
	maximum = Number.MAX_SAFE_INTEGER
): number {
	const parsed = Number(value ?? fallback);
	if (!Number.isFinite(parsed) || parsed <= 0 || parsed > maximum) {
		throw new Error(
			`${name} must be a positive number no greater than ${maximum}`
		);
	}
	return parsed;
}

function parseBoundedNumber(
	name: string,
	value: string | undefined,
	fallback: number,
	minimum: number,
	maximum: number
): number {
	const parsed = Number(value ?? fallback);
	if (
		!Number.isFinite(parsed)
		|| parsed < minimum
		|| parsed > maximum
	) {
		throw new Error(
			`${name} must be a number between ${minimum} and ${maximum}`
		);
	}
	return parsed;
}

function parseInteger(
	name: string,
	value: string | undefined,
	fallback: number,
	minimum: number,
	maximum: number
): number {
	const parsed = Number(value ?? fallback);
	if (
		!Number.isInteger(parsed)
		|| parsed < minimum
		|| parsed > maximum
	) {
		throw new Error(
			`${name} must be an integer between ${minimum} and ${maximum}`
		);
	}
	return parsed;
}

function parseOrigin(
	name: string,
	value: string | undefined,
	fallback?: string,
	options: { allowHttpLoopback?: boolean } = {}
): string | undefined {
	const candidate = value?.trim() || fallback;
	if (!candidate) return undefined;

	let url: URL;
	try {
		url = new URL(candidate);
	}
	catch {
		throw new Error(`${name} must be a valid absolute URL origin`);
	}

	if (
		url.username
		|| url.password
		|| url.pathname !== "/"
		|| url.search
		|| url.hash
	) {
		throw new Error(`${name} must contain only an origin`);
	}

	if (!["http:", "https:"].includes(url.protocol)) {
		throw new Error(`${name} must use http or https`);
	}

	if (
		isProduction
		&& url.protocol !== "https:"
		&& !(
			options.allowHttpLoopback
			&& loopbackHostnames.has(url.hostname)
		)
	) {
		throw new Error(`${name} must use https in production`);
	}

	return url.origin;
}

function parseCommaSeparated(value: string | undefined): string[] {
	return (value || "")
		.split(",")
		.map(item => item.trim())
		.filter(Boolean);
}

function parseCode(
	name: string,
	value: string | undefined,
	fallback: string,
	length: number
): string {
	const code = (value || fallback).trim().toUpperCase();
	if (!new RegExp(`^[A-Z]{${length}}$`).test(code)) {
		throw new Error(`${name} must be a ${length}-letter code`);
	}
	return code;
}

function parseLocalPath(
	name: string,
	value: string | undefined,
	fallback: string
): string {
	const candidate = value?.trim() || fallback;
	if (
		!candidate.startsWith("/")
		|| candidate.startsWith("//")
		|| candidate.includes("?")
		|| candidate.includes("#")
	) {
		throw new Error(`${name} must be an absolute local path without a query or hash`);
	}
	return candidate;
}

function parseExactHostname(
	name: string,
	value: string | undefined,
	fallback: string
): string {
	const candidate = (value?.trim() || fallback).toLowerCase();
	const hostnamePattern
		= /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
	if (!hostnamePattern.test(candidate)) {
		throw new Error(`${name} must be an exact hostname`);
	}
	return candidate;
}

const sessionSecrets = parseCommaSeparated(
	rawEnv.SESSION_SECRETS || rawEnv.SESSION_SECRET
);
if (!sessionSecrets.length && !isProduction) {
	sessionSecrets.push("dev-session-secret-change-me-at-least-32-characters");
}
if (!sessionSecrets.length) {
	throw new Error("Missing SESSION_SECRETS (or legacy SESSION_SECRET)");
}
if (isProduction && sessionSecrets.some(secret => secret.length < 32)) {
	throw new Error("Each production session secret must be at least 32 characters");
}

const frontendPublicUrl = parseOrigin(
	"FRONTEND_PUBLIC_URL",
	rawEnv.FRONTEND_PUBLIC_URL,
	isProduction ? undefined : "http://localhost:3333"
);
if (!frontendPublicUrl) {
	throw new Error("FRONTEND_PUBLIC_URL is required in production");
}
const backendPublicUrl = parseOrigin(
	"BACKEND_PUBLIC_URL",
	rawEnv.BACKEND_PUBLIC_URL,
	isProduction ? frontendPublicUrl : "http://localhost:3005"
);
if (!backendPublicUrl) {
	throw new Error("BACKEND_PUBLIC_URL is required in production");
}

const configuredApiOrigins = parseCommaSeparated(rawEnv.API_ALLOWED_ORIGINS);
if (configuredApiOrigins.includes("*")) {
	throw new Error("API_ALLOWED_ORIGINS must not contain a wildcard");
}
const apiAllowedOrigins = [
	...new Set([
		frontendPublicUrl,
		backendPublicUrl,
		...configuredApiOrigins.map((origin) => {
			const parsed = parseOrigin("API_ALLOWED_ORIGINS", origin);
			if (!parsed) throw new Error("API_ALLOWED_ORIGINS contains an empty origin");
			return parsed;
		})
	])
];

const vaultRoleId = rawEnv.VAULT_ROLE_ID?.trim() || undefined;
const vaultSecretId = rawEnv.VAULT_SECRET_ID?.trim() || undefined;
if (Boolean(vaultRoleId) !== Boolean(vaultSecretId)) {
	throw new Error("VAULT_ROLE_ID and VAULT_SECRET_ID must be configured together");
}
const vaultEnabled = Boolean(vaultRoleId && vaultSecretId);
const vaultAddr = parseOrigin(
	"VAULT_ADDR",
	rawEnv.VAULT_ADDR,
	"http://127.0.0.1:8200",
	{ allowHttpLoopback: true }
)!;
const vaultHostname = new URL(vaultAddr).hostname;
if (
	isProduction
	&& vaultEnabled
	&& new URL(vaultAddr).protocol !== "https:"
	&& !loopbackHostnames.has(vaultHostname)
) {
	throw new Error("VAULT_ADDR must use https unless Vault is on loopback");
}

const localDeliveryCities = parseCommaSeparated(
	rawEnv.LOCAL_DELIVERY_CITIES || "quevedo"
).map(city => city.toLowerCase());
const storeCountry = parseCode("STORE_COUNTRY", rawEnv.STORE_COUNTRY, "EC", 2);
const storeCurrency = parseCode("STORE_CURRENCY", rawEnv.STORE_CURRENCY, "USD", 3);
const paymentProvider = z.enum(["none", "stripe", "payphone"]).parse(
	(rawEnv.PAYMENT_PROVIDER || "none").trim().toLowerCase()
);
const payPhoneCheckoutMethod = z.enum(["card", "payphone"]).parse(
	(rawEnv.PAYPHONE_CHECKOUT_METHOD || "card").trim().toLowerCase()
);
const turnstileEnabled = rawEnv.TURNSTILE_ENABLED === "true";
const turnstileSiteKey = rawEnv.TURNSTILE_SITE_KEY?.trim() || undefined;
const turnstileSecretKey = rawEnv.TURNSTILE_SECRET_KEY?.trim() || undefined;
const turnstileExpectedHostname = parseExactHostname(
	"TURNSTILE_EXPECTED_HOSTNAME",
	rawEnv.TURNSTILE_EXPECTED_HOSTNAME,
	new URL(frontendPublicUrl).hostname
);
if (turnstileEnabled && (!turnstileSiteKey || !turnstileSecretKey)) {
	throw new Error(
		"TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are required when Turnstile is enabled"
	);
}
const checkoutSuccessPath = parseLocalPath(
	"CHECKOUT_SUCCESS_PATH",
	rawEnv.CHECKOUT_SUCCESS_PATH || rawEnv.STRIPE_SUCCESS_PATH,
	"/checkout/success"
);
const checkoutCancelPath = parseLocalPath(
	"CHECKOUT_CANCEL_PATH",
	rawEnv.CHECKOUT_CANCEL_PATH || rawEnv.STRIPE_CANCEL_PATH,
	"/checkout/cancel"
);
const stripeAllowedShippingCountries = parseCommaSeparated(
	rawEnv.STRIPE_ALLOWED_SHIPPING_COUNTRIES
	|| storeCountry
).map((country, index) =>
	parseCode(
		`STRIPE_ALLOWED_SHIPPING_COUNTRIES[${index}]`,
		country,
		storeCountry,
		2
	));

const parsedPort = parseInteger("PORT", rawEnv.PORT, 3005, 1, 65535);
const parsedSmtpPort = parseInteger(
	"SMTP_PORT",
	rawEnv.SMTP_PORT,
	587,
	1,
	65535
);
const trustProxyHops = parseInteger(
	"TRUST_PROXY_HOPS",
	rawEnv.TRUST_PROXY_HOPS,
	isProduction ? 1 : 0,
	0,
	5
);

export const appConfig = {
	nodeEnv: rawEnv.NODE_ENV || "development",
	isProduction,
	host: rawEnv.HOST?.trim() || "127.0.0.1",
	port: parsedPort,
	trustProxyHops,
	sessionSecrets,
	sessionMaxAgeMs:
		parseBoundedNumber(
			"SESSION_MAX_AGE_HOURS",
			rawEnv.SESSION_MAX_AGE_HOURS,
			24,
			0.25,
			24 * 365
		) * 60 * 60 * 1000,
	crossSite:
		rawEnv.CROSS_SITE === "true"
		|| rawEnv.CROSS_SITE === "1",
	mongoUri: rawEnv.MONGODB_URI?.trim() || undefined,
	mongoAllowInsecureLocalhost:
		rawEnv.MONGODB_ALLOW_INSECURE_LOCALHOST === "true",
	mongoPool: {
		maxConnecting: parseInteger(
			"MONGODB_MAX_CONNECTING",
			rawEnv.MONGODB_MAX_CONNECTING,
			2,
			1,
			8
		),
		maxPoolSize: parseInteger(
			"MONGODB_MAX_POOL_SIZE",
			rawEnv.MONGODB_MAX_POOL_SIZE,
			8,
			1,
			50
		),
		serverSelectionTimeoutMs: parseInteger(
			"MONGODB_SERVER_SELECTION_TIMEOUT_MS",
			rawEnv.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
			8000,
			1000,
			60_000
		),
		socketTimeoutMs: parseInteger(
			"MONGODB_SOCKET_TIMEOUT_MS",
			rawEnv.MONGODB_SOCKET_TIMEOUT_MS,
			15_000,
			1000,
			120_000
		),
		waitQueueTimeoutMs: parseInteger(
			"MONGODB_WAIT_QUEUE_TIMEOUT_MS",
			rawEnv.MONGODB_WAIT_QUEUE_TIMEOUT_MS,
			5000,
			500,
			60_000
		)
	},
	vault: {
		enabled: vaultEnabled,
		addr: vaultAddr,
		roleId: vaultRoleId,
		secretId: vaultSecretId
	},
	apiAllowedOrigins,
	outboundHttp: {
		timeoutMs: parsePositiveNumber(
			"OUTBOUND_HTTP_TIMEOUT_MS",
			rawEnv.OUTBOUND_HTTP_TIMEOUT_MS,
			8000,
			60_000
		),
		maxBytes: parsePositiveNumber(
			"OUTBOUND_HTTP_MAX_BYTES",
			rawEnv.OUTBOUND_HTTP_MAX_BYTES,
			256 * 1024,
			10 * 1024 * 1024
		)
	},
	contactAutoReplyEnabled: rawEnv.CONTACT_AUTOREPLY_ENABLED === "true",
	serveFrontend: rawEnv.SERVE_FRONTEND !== "false",
	frontendDistDir: rawEnv.FRONTEND_DIST_DIR,
	frontendPublicUrl,
	backendPublicUrl,
	seedDefaultProducts: rawEnv.SEED_DEFAULT_PRODUCTS !== "false",
	onlineOrderingEnabled: rawEnv.ONLINE_ORDERING_ENABLED === "true",
	storeCurrency,
	storeCountry,
	localDeliveryCities,
	localDeliveryRate: parseBoundedNumber(
		"LOCAL_DELIVERY_RATE",
		rawEnv.LOCAL_DELIVERY_RATE,
		3.5,
		0,
		10_000
	),
	nationalDeliveryRate: parseBoundedNumber(
		"NATIONAL_DELIVERY_RATE",
		rawEnv.NATIONAL_DELIVERY_RATE,
		6.5,
		0,
		10_000
	),
	internationalDeliveryRate: parseBoundedNumber(
		"INTERNATIONAL_DELIVERY_RATE",
		rawEnv.INTERNATIONAL_DELIVERY_RATE,
		25,
		0,
		10_000
	),
	freeShippingThreshold: parseBoundedNumber(
		"FREE_SHIPPING_THRESHOLD",
		rawEnv.FREE_SHIPPING_THRESHOLD,
		50,
		0,
		1_000_000
	),
	defaultTaxRate: parseBoundedNumber(
		"DEFAULT_TAX_RATE",
		rawEnv.DEFAULT_TAX_RATE,
		0,
		0,
		1
	),
	taxShipping: rawEnv.TAX_SHIPPING === "true",
	paymentProvider,
	checkout: {
		successPath: checkoutSuccessPath,
		cancelPath: checkoutCancelPath
	},
	smtp: {
		host: rawEnv.SMTP_HOST,
		port: parsedSmtpPort,
		secure:
			rawEnv.SMTP_SECURE === "true"
			|| rawEnv.SMTP_PORT === "465",
		user: rawEnv.SMTP_USER,
		pass: rawEnv.SMTP_PASS,
		from: rawEnv.SMTP_FROM,
		notificationEmail: rawEnv.NOTIFICATION_EMAIL
	},
	account: {
		emailVerificationEnforced:
			rawEnv.ACCOUNT_EMAIL_VERIFICATION_ENFORCED === "true",
		emailVerificationTokenTtlMinutes: parseInteger(
			"ACCOUNT_EMAIL_VERIFICATION_TOKEN_TTL_MINUTES",
			rawEnv.ACCOUNT_EMAIL_VERIFICATION_TOKEN_TTL_MINUTES,
			24 * 60,
			1,
			365 * 24 * 60
		),
		passwordResetTokenTtlMinutes: parseInteger(
			"ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES",
			rawEnv.ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES,
			60,
			1,
			365 * 24 * 60
		),
		emailVerificationPath:
			rawEnv.ACCOUNT_EMAIL_VERIFICATION_PATH || "/account/verify-email",
		passwordResetPath:
			rawEnv.ACCOUNT_PASSWORD_RESET_PATH || "/account/reset-password",
		socialSuccessPath: rawEnv.AUTH_SOCIAL_SUCCESS_PATH || "/account",
		socialFailurePath:
			rawEnv.AUTH_SOCIAL_FAILURE_PATH || "/account/login"
	},
	oauth: {
		google: {
			clientId: rawEnv.GOOGLE_OAUTH_CLIENT_ID,
			clientSecret: rawEnv.GOOGLE_OAUTH_CLIENT_SECRET
		},
		facebook: {
			clientId: rawEnv.FACEBOOK_OAUTH_CLIENT_ID,
			clientSecret: rawEnv.FACEBOOK_OAUTH_CLIENT_SECRET
		}
	},
	stripe: {
		secretKey: rawEnv.STRIPE_SECRET_KEY,
		webhookSecret: rawEnv.STRIPE_WEBHOOK_SECRET,
		automaticTax: rawEnv.STRIPE_AUTOMATIC_TAX === "true",
		successPath: checkoutSuccessPath,
		cancelPath: checkoutCancelPath,
		allowedShippingCountries: stripeAllowedShippingCountries
	},
	payPhone: {
		token: rawEnv.PAYPHONE_TOKEN?.trim() || undefined,
		storeId: rawEnv.PAYPHONE_STORE_ID?.trim() || undefined,
		checkoutMethod: payPhoneCheckoutMethod,
		responsePath: "/api/checkout/payphone/return"
	},
	turnstile: {
		enabled: turnstileEnabled,
		expectedAction: "contact",
		expectedHostname: turnstileExpectedHostname,
		secretKey: turnstileSecretKey,
		siteKey: turnstileSiteKey
	}
};

function extractMongoHostname(host: string): string {
	if (host.startsWith("[")) {
		const closingBracket = host.indexOf("]");
		return closingBracket > 0
			? host.slice(1, closingBracket).toLowerCase()
			: "";
	}

	return host.split(":")[0]!.toLowerCase();
}

export function assertSafeMongoUri(mongoUri: string): void {
	let parsed: ConnectionString;
	try {
		parsed = new ConnectionString(mongoUri);
	}
	catch {
		throw new Error("MongoDB URI is invalid");
	}

	if (!["mongodb:", "mongodb+srv:"].includes(parsed.protocol)) {
		throw new Error("MongoDB URI must use mongodb or mongodb+srv");
	}
	if (!isProduction) return;

	const hosts = parsed.hosts.map(extractMongoHostname);
	const allHostsAreLoopback
		= hosts.length > 0
			&& hosts.every(
				host => Boolean(host) && loopbackHostnames.has(host)
			);
	const hasAuthentication = Boolean(parsed.username && parsed.password);
	const usesTls
		= parsed.isSRV
			|| ["true", "1"].includes(
				parsed.searchParams.get("tls")
				|| parsed.searchParams.get("ssl")
				|| ""
			);

	if (allHostsAreLoopback) {
		if (hasAuthentication || appConfig.mongoAllowInsecureLocalhost) return;
		throw new Error(
			"Production loopback MongoDB requires authentication or "
			+ "MONGODB_ALLOW_INSECURE_LOCALHOST=true"
		);
	}

	if (!hasAuthentication) {
		throw new Error("Production non-loopback MongoDB requires authentication");
	}
	if (!usesTls) {
		throw new Error("Production non-loopback MongoDB requires TLS");
	}
}
