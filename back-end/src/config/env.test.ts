import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const managedEnvKeys = [
	"ACCOUNT_EMAIL_VERIFICATION_ENFORCED",
	"ACCOUNT_EMAIL_VERIFICATION_PATH",
	"ACCOUNT_EMAIL_VERIFICATION_TOKEN_TTL_MINUTES",
	"ACCOUNT_PASSWORD_RESET_PATH",
	"ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES",
	"API_ALLOWED_ORIGINS",
	"AUTH_SOCIAL_FAILURE_PATH",
	"AUTH_SOCIAL_SUCCESS_PATH",
	"BACKEND_PUBLIC_URL",
	"CHECKOUT_CANCEL_PATH",
	"CHECKOUT_SUCCESS_PATH",
	"CONTACT_AUTOREPLY_ENABLED",
	"CROSS_SITE",
	"DEFAULT_TAX_RATE",
	"FACEBOOK_OAUTH_CLIENT_ID",
	"FACEBOOK_OAUTH_CLIENT_SECRET",
	"FREE_SHIPPING_THRESHOLD",
	"FRONTEND_DIST_DIR",
	"FRONTEND_PUBLIC_URL",
	"GOOGLE_OAUTH_CLIENT_ID",
	"GOOGLE_OAUTH_CLIENT_SECRET",
	"HOST",
	"INTERNATIONAL_DELIVERY_RATE",
	"LOCAL_DELIVERY_CITIES",
	"LOCAL_DELIVERY_RATE",
	"MONGODB_ALLOW_INSECURE_LOCALHOST",
	"MONGODB_MAX_CONNECTING",
	"MONGODB_MAX_POOL_SIZE",
	"MONGODB_SERVER_SELECTION_TIMEOUT_MS",
	"MONGODB_SOCKET_TIMEOUT_MS",
	"MONGODB_URI",
	"MONGODB_WAIT_QUEUE_TIMEOUT_MS",
	"NATIONAL_DELIVERY_RATE",
	"NODE_ENV",
	"NOTIFICATION_EMAIL",
	"ONLINE_ORDERING_ENABLED",
	"OUTBOUND_HTTP_MAX_BYTES",
	"OUTBOUND_HTTP_TIMEOUT_MS",
	"PAYMENT_PROVIDER",
	"PAYPHONE_CHECKOUT_METHOD",
	"PAYPHONE_STORE_ID",
	"PAYPHONE_TOKEN",
	"PORT",
	"SEED_DEFAULT_PRODUCTS",
	"SERVE_FRONTEND",
	"SESSION_MAX_AGE_HOURS",
	"SESSION_SECRET",
	"SESSION_SECRETS",
	"SMTP_FROM",
	"SMTP_HOST",
	"SMTP_PASS",
	"SMTP_PORT",
	"SMTP_SECURE",
	"SMTP_USER",
	"STORE_COUNTRY",
	"STORE_CURRENCY",
	"STRIPE_ALLOWED_SHIPPING_COUNTRIES",
	"STRIPE_AUTOMATIC_TAX",
	"STRIPE_CANCEL_PATH",
	"STRIPE_SECRET_KEY",
	"STRIPE_SUCCESS_PATH",
	"STRIPE_WEBHOOK_SECRET",
	"TAX_SHIPPING",
	"TRUST_PROXY_HOPS",
	"TURNSTILE_ENABLED",
	"TURNSTILE_EXPECTED_HOSTNAME",
	"TURNSTILE_SECRET_KEY",
	"TURNSTILE_SITE_KEY",
	"VAULT_ADDR",
	"VAULT_ROLE_ID",
	"VAULT_SECRET_ID"
];

const originalEnvValues = new Map<string, string | undefined>();
const productionSecret = "production-session-secret-that-is-long-enough";

function productionEnv(
	overrides: Record<string, string | undefined> = {}
): Record<string, string | undefined> {
	return {
		FRONTEND_PUBLIC_URL: "https://agroindustriatorca.com",
		NODE_ENV: "production",
		SESSION_SECRETS: productionSecret,
		...overrides
	};
}

async function importConfig(overrides: Record<string, string | undefined> = {}) {
	vi.resetModules();
	for (const key of managedEnvKeys) {
		delete process.env[key];
	}
	for (const [key, value] of Object.entries(overrides)) {
		if (value === undefined) {
			delete process.env[key];
		}
		else {
			process.env[key] = value;
		}
	}

	return await import("./env.js");
}

beforeEach(() => {
	originalEnvValues.clear();
	for (const key of managedEnvKeys) {
		originalEnvValues.set(key, process.env[key]);
	}
});

afterEach(() => {
	for (const key of managedEnvKeys) {
		const originalValue = originalEnvValues.get(key);
		if (originalValue === undefined) {
			delete process.env[key];
		}
		else {
			process.env[key] = originalValue;
		}
	}
	vi.resetModules();
});

describe("appConfig", () => {
	it("requires a strong explicit session secret in production", async () => {
		await expect(
			importConfig({
				FRONTEND_PUBLIC_URL: "https://agroindustriatorca.com",
				NODE_ENV: "production"
			})
		).rejects.toThrow("Missing SESSION_SECRETS");

		await expect(
			importConfig(productionEnv({ SESSION_SECRETS: "too-short" }))
		).rejects.toThrow("at least 32 characters");
	});

	it("uses safe local defaults outside production", async () => {
		const { appConfig } = await importConfig({
			NODE_ENV: "development"
		});

		expect(appConfig).toEqual(
			expect.objectContaining({
				crossSite: false,
				host: "127.0.0.1",
				isProduction: false,
				nodeEnv: "development",
				port: 3005,
				onlineOrderingEnabled: false,
				paymentProvider: "none",
				seedDefaultProducts: true,
				serveFrontend: true,
				sessionMaxAgeMs: 24 * 60 * 60 * 1000,
				sessionSecrets: [
					"dev-session-secret-change-me-at-least-32-characters"
				],
				storeCountry: "EC",
				storeCurrency: "USD",
				trustProxyHops: 0
			})
		);
		expect(appConfig.localDeliveryCities).toEqual(["quevedo"]);
		expect(appConfig.mongoPool).toEqual({
			maxConnecting: 2,
			maxPoolSize: 8,
			serverSelectionTimeoutMs: 8000,
			socketTimeoutMs: 15_000,
			waitQueueTimeoutMs: 5000
		});
		expect(appConfig.payPhone.checkoutMethod).toBe("card");
		expect(appConfig.stripe.allowedShippingCountries).toEqual(["EC"]);
		expect(appConfig.turnstile).toEqual(
			expect.objectContaining({
				enabled: false,
				expectedAction: "contact",
				expectedHostname: "localhost"
			})
		);
	});

	it("parses production booleans, lists, numeric values, and service config", async () => {
		const { appConfig } = await importConfig(
			productionEnv({
				ACCOUNT_EMAIL_VERIFICATION_ENFORCED: "true",
				ACCOUNT_EMAIL_VERIFICATION_PATH: "/verify",
				ACCOUNT_EMAIL_VERIFICATION_TOKEN_TTL_MINUTES: "30",
				ACCOUNT_PASSWORD_RESET_PATH: "/reset",
				ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES: "45",
				API_ALLOWED_ORIGINS: "https://admin.example.com",
				AUTH_SOCIAL_FAILURE_PATH: "/login?auth_status=oauth_error",
				AUTH_SOCIAL_SUCCESS_PATH: "/account",
				BACKEND_PUBLIC_URL: "https://api.agroindustriatorca.com",
				CHECKOUT_CANCEL_PATH: "/checkout/cancelled",
				CHECKOUT_SUCCESS_PATH: "/checkout/done",
				CONTACT_AUTOREPLY_ENABLED: "true",
				CROSS_SITE: "1",
				DEFAULT_TAX_RATE: "0.12",
				FREE_SHIPPING_THRESHOLD: "75",
				HOST: "0.0.0.0",
				LOCAL_DELIVERY_CITIES: "Quevedo, Valencia",
				LOCAL_DELIVERY_RATE: "4.5",
				MONGODB_MAX_CONNECTING: "3",
				MONGODB_MAX_POOL_SIZE: "12",
				MONGODB_SERVER_SELECTION_TIMEOUT_MS: "4000",
				MONGODB_SOCKET_TIMEOUT_MS: "20000",
				MONGODB_WAIT_QUEUE_TIMEOUT_MS: "2500",
				NATIONAL_DELIVERY_RATE: "8",
				ONLINE_ORDERING_ENABLED: "true",
				OUTBOUND_HTTP_MAX_BYTES: "65536",
				OUTBOUND_HTTP_TIMEOUT_MS: "3000",
				PAYMENT_PROVIDER: "payphone",
				PAYPHONE_CHECKOUT_METHOD: "payphone",
				PAYPHONE_STORE_ID: "torca-store",
				PAYPHONE_TOKEN: "payphone-token",
				PORT: "8080",
				SEED_DEFAULT_PRODUCTS: "false",
				SERVE_FRONTEND: "false",
				SESSION_MAX_AGE_HOURS: "12",
				SESSION_SECRETS:
					`${productionSecret},previous-production-session-secret-12345`,
				SMTP_FROM: "Torca <noreply@example.com>",
				SMTP_HOST: "smtp.example.com",
				SMTP_PASS: "smtp-pass",
				SMTP_PORT: "465",
				SMTP_USER: "smtp-user",
				STORE_COUNTRY: "ec",
				STORE_CURRENCY: "usd",
				STRIPE_ALLOWED_SHIPPING_COUNTRIES: "ec, us, ca",
				STRIPE_AUTOMATIC_TAX: "true",
				STRIPE_SECRET_KEY: "sk_test_123",
				STRIPE_WEBHOOK_SECRET: "whsec_123",
				TAX_SHIPPING: "true",
				TRUST_PROXY_HOPS: "2",
				TURNSTILE_ENABLED: "true",
				TURNSTILE_EXPECTED_HOSTNAME: "agroindustriatorca.com",
				TURNSTILE_SECRET_KEY: "turnstile-secret",
				TURNSTILE_SITE_KEY: "turnstile-site-key"
			})
		);

		expect(appConfig).toEqual(
			expect.objectContaining({
				apiAllowedOrigins: [
					"https://agroindustriatorca.com",
					"https://api.agroindustriatorca.com",
					"https://admin.example.com"
				],
				contactAutoReplyEnabled: true,
				crossSite: true,
				defaultTaxRate: 0.12,
				freeShippingThreshold: 75,
				host: "0.0.0.0",
				isProduction: true,
				localDeliveryCities: ["quevedo", "valencia"],
				localDeliveryRate: 4.5,
				nationalDeliveryRate: 8,
				nodeEnv: "production",
				onlineOrderingEnabled: true,
				paymentProvider: "payphone",
				port: 8080,
				seedDefaultProducts: false,
				serveFrontend: false,
				sessionMaxAgeMs: 12 * 60 * 60 * 1000,
				sessionSecrets: [
					productionSecret,
					"previous-production-session-secret-12345"
				],
				storeCountry: "EC",
				storeCurrency: "USD",
				taxShipping: true,
				trustProxyHops: 2
			})
		);
		expect(appConfig.outboundHttp).toEqual({
			maxBytes: 65536,
			timeoutMs: 3000
		});
		expect(appConfig.mongoPool).toEqual({
			maxConnecting: 3,
			maxPoolSize: 12,
			serverSelectionTimeoutMs: 4000,
			socketTimeoutMs: 20_000,
			waitQueueTimeoutMs: 2500
		});
		expect(appConfig.smtp).toEqual(
			expect.objectContaining({
				from: "Torca <noreply@example.com>",
				host: "smtp.example.com",
				pass: "smtp-pass",
				port: 465,
				secure: true,
				user: "smtp-user"
			})
		);
		expect(appConfig.account).toEqual(
			expect.objectContaining({
				emailVerificationEnforced: true,
				emailVerificationPath: "/verify",
				emailVerificationTokenTtlMinutes: 30,
				passwordResetPath: "/reset",
				passwordResetTokenTtlMinutes: 45,
				socialFailurePath: "/login?auth_status=oauth_error",
				socialSuccessPath: "/account"
			})
		);
		expect(appConfig.stripe).toEqual(
			expect.objectContaining({
				allowedShippingCountries: ["EC", "US", "CA"],
				automaticTax: true,
				cancelPath: "/checkout/cancelled",
				secretKey: "sk_test_123",
				successPath: "/checkout/done",
				webhookSecret: "whsec_123"
			})
		);
		expect(appConfig.payPhone).toEqual(
			expect.objectContaining({
				checkoutMethod: "payphone",
				storeId: "torca-store",
				token: "payphone-token"
			})
		);
		expect(appConfig.turnstile).toEqual({
			enabled: true,
			expectedAction: "contact",
			expectedHostname: "agroindustriatorca.com",
			secretKey: "turnstile-secret",
			siteKey: "turnstile-site-key"
		});
	});

	it("rejects unsupported payment providers and unsafe checkout paths", async () => {
		await expect(
			importConfig(productionEnv({ PAYMENT_PROVIDER: "bank-transfer" }))
		).rejects.toThrow();

		await expect(
			importConfig(
				productionEnv({ PAYPHONE_CHECKOUT_METHOD: "embedded" })
			)
		).rejects.toThrow();

		await expect(
			importConfig(
				productionEnv({ CHECKOUT_SUCCESS_PATH: "https://evil.example" })
			)
		).rejects.toThrow("CHECKOUT_SUCCESS_PATH");

		await expect(
			importConfig(
				productionEnv({ CHECKOUT_CANCEL_PATH: "//evil.example/cancel" })
			)
		).rejects.toThrow("CHECKOUT_CANCEL_PATH");
	});

	it("requires complete and exact Turnstile configuration when enabled", async () => {
		await expect(
			importConfig(
				productionEnv({
					TURNSTILE_ENABLED: "true",
					TURNSTILE_SITE_KEY: "site-key"
				})
			)
		).rejects.toThrow("TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY");

		await expect(
			importConfig(
				productionEnv({
					TURNSTILE_EXPECTED_HOSTNAME: "bad hostname"
				})
			)
		).rejects.toThrow("exact hostname");
	});

	it("rejects invalid or unsafe business numeric settings", async () => {
		await expect(
			importConfig({
				DEFAULT_TAX_RATE: "not-a-number",
				NODE_ENV: "test",
				SESSION_SECRET: "test-secret"
			})
		).rejects.toThrow("DEFAULT_TAX_RATE must be a number");

		await expect(
			importConfig({
				LOCAL_DELIVERY_RATE: "-1",
				NODE_ENV: "test",
				SESSION_SECRET: "test-secret"
			})
		).rejects.toThrow("LOCAL_DELIVERY_RATE must be a number");

		await expect(
			importConfig({
				ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES: "0",
				NODE_ENV: "test",
				SESSION_SECRET: "test-secret"
			})
		).rejects.toThrow("ACCOUNT_PASSWORD_RESET_TOKEN_TTL_MINUTES");
	});

	it("rejects invalid required numeric settings", async () => {
		await expect(
			importConfig(productionEnv({ PORT: "0" }))
		).rejects.toThrow("PORT must be an integer");

		await expect(
			importConfig(productionEnv({ SMTP_PORT: "not-a-number" }))
		).rejects.toThrow("SMTP_PORT must be an integer");

		await expect(
			importConfig(productionEnv({ TRUST_PROXY_HOPS: "6" }))
		).rejects.toThrow("TRUST_PROXY_HOPS must be an integer");

		await expect(
			importConfig(
				productionEnv({ OUTBOUND_HTTP_MAX_BYTES: "10485761" })
			)
		).rejects.toThrow("OUTBOUND_HTTP_MAX_BYTES");
	});

	it("requires well-formed store and shipping codes", async () => {
		await expect(
			importConfig(productionEnv({ STORE_CURRENCY: "US" }))
		).rejects.toThrow("STORE_CURRENCY must be a 3-letter code");

		await expect(
			importConfig(
				productionEnv({
					STRIPE_ALLOWED_SHIPPING_COUNTRIES: "EC,USA"
				})
			)
		).rejects.toThrow("STRIPE_ALLOWED_SHIPPING_COUNTRIES[1]");
	});

	it("requires exact HTTPS production origins without wildcards", async () => {
		await expect(
			importConfig(productionEnv({ API_ALLOWED_ORIGINS: "*" }))
		).rejects.toThrow("must not contain a wildcard");

		await expect(
			importConfig(
				productionEnv({
					API_ALLOWED_ORIGINS: "https://admin.example.com/path"
				})
			)
		).rejects.toThrow("must contain only an origin");

		await expect(
			importConfig(
				productionEnv({
					FRONTEND_PUBLIC_URL: "http://agroindustriatorca.com"
				})
			)
		).rejects.toThrow("must use https in production");
	});

	it("requires complete, encrypted remote Vault configuration", async () => {
		await expect(
			importConfig(
				productionEnv({
					VAULT_ROLE_ID: "role-only"
				})
			)
		).rejects.toThrow("must be configured together");

		await expect(
			importConfig(
				productionEnv({
					VAULT_ADDR: "http://vault.example.com",
					VAULT_ROLE_ID: "role",
					VAULT_SECRET_ID: "secret"
				})
			)
		).rejects.toThrow("must use https");
	});

	it("enforces authentication and TLS for production MongoDB", async () => {
		const locked = await importConfig(productionEnv());
		expect(() =>
			locked.assertSafeMongoUri("mongodb://127.0.0.1:27017/torca")
		).toThrow("requires authentication");
		expect(() =>
			locked.assertSafeMongoUri("mongodb://db.example.com:27017/torca")
		).toThrow("requires authentication");
		expect(() =>
			locked.assertSafeMongoUri(
				"mongodb://user:pass@db.example.com:27017/torca"
			)
		).toThrow("requires TLS");
		expect(() =>
			locked.assertSafeMongoUri(
				"mongodb://user:pass@db.example.com:27017/torca?tls=true"
			)
		).not.toThrow();
		expect(() =>
			locked.assertSafeMongoUri(
				"mongodb://user:pass@db1.example.com:27017,"
				+ "db2.example.com:27017/torca?replicaSet=prod&tls=true"
			)
		).not.toThrow();
		expect(() =>
			locked.assertSafeMongoUri(
				"mongodb://user:pass@[2001:db8::1]:27017,"
				+ "[2001:db8::2]:27017/torca?tls=true"
			)
		).not.toThrow();
		expect(() =>
			locked.assertSafeMongoUri(
				"mongodb+srv://user:pass@cluster.example.com/torca"
			)
		).not.toThrow();

		const localOptIn = await importConfig(
			productionEnv({
				MONGODB_ALLOW_INSECURE_LOCALHOST: "true"
			})
		);
		expect(() =>
			localOptIn.assertSafeMongoUri("mongodb://127.0.0.1:27017/torca")
		).not.toThrow();
	});
});
