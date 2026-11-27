import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

const supportedProviders = new Set(["none", "payphone", "stripe"]);
const approvalFlags = [
	["COMMERCE_ADMIN_ACCESS_APPROVED", "administrator access and recovery"],
	["COMMERCE_CATALOG_APPROVED", "catalog, inventory, shipping, and tax values"],
	["COMMERCE_INVOICING_APPROVED", "SRI invoicing procedure"],
	["COMMERCE_REFUNDS_APPROVED", "refund and dispute procedure"],
	["COMMERCE_FULFILLMENT_APPROVED", "pickup and delivery procedure"],
	["COMMERCE_BACKUP_APPROVED", "backup and restore test"],
	["COMMERCE_MONITORING_APPROVED", "monitoring and incident response"],
	["COMMERCE_TEST_PAYMENT_APPROVED", "provider test-payment reconciliation"]
];

function enabled(env, key) {
	return env[key]?.trim().toLowerCase() === "true";
}

function set(env, key) {
	return Boolean(env[key]?.trim());
}

function exactHttpsOrigin(value) {
	if (!value) return false;
	try {
		const url = new URL(value);
		return url.protocol === "https:"
			&& url.pathname === "/"
			&& !url.search
			&& !url.hash
			&& !url.username
			&& !url.password;
	}
	catch {
		return false;
	}
}

export function assessCommerceReadiness(env, options = {}) {
	const requireLive = Boolean(options.requireLive);
	const checks = [];
	const add = (id, status, message) => checks.push({ id, status, message });
	const ordering = enabled(env, "ONLINE_ORDERING_ENABLED");
	const provider = (env.PAYMENT_PROVIDER || "none").trim().toLowerCase();

	if (!supportedProviders.has(provider)) {
		add("provider", "fail", "PAYMENT_PROVIDER is unsupported.");
	}
	else if (!ordering && provider === "none") {
		add(
			"catalog-boundary",
			requireLive ? "fail" : "pass",
			requireLive
				? "Catalog-only mode is still active."
				: "Catalog-only boundary is active and no payment provider is exposed."
		);
	}
	else if (!ordering) {
		add(
			"catalog-boundary",
			"warn",
			"Ordering is off, but a dormant provider is selected. Prefer PAYMENT_PROVIDER=none until launch."
		);
	}
	else if (provider === "none") {
		add(
			"provider",
			"fail",
			"Ordering is enabled without a hosted payment provider."
		);
	}
	else {
		add("provider", "pass", `Ordering selects the ${provider} adapter.`);
	}

	if (provider === "payphone") {
		add(
			"provider-credentials",
			set(env, "PAYPHONE_TOKEN") && set(env, "PAYPHONE_STORE_ID")
				? "pass"
				: requireLive || ordering ? "fail" : "warn",
			"PayPhone requires a server-only token and Store ID."
		);
	}
	else if (provider === "stripe") {
		add(
			"provider-credentials",
			set(env, "STRIPE_SECRET_KEY") && set(env, "STRIPE_WEBHOOK_SECRET")
				? "pass"
				: requireLive || ordering ? "fail" : "warn",
			"Stripe requires its secret key and signed-webhook secret."
		);
	}

	if (requireLive) {
		if (provider === "none") {
			add(
				"provider",
				"fail",
				"A reviewed hosted payment provider must be selected."
			);
		}
		add(
			"ordering",
			ordering ? "pass" : "fail",
			"ONLINE_ORDERING_ENABLED must be true only for the final launch gate."
		);
		add(
			"public-origins",
			exactHttpsOrigin(env.FRONTEND_PUBLIC_URL)
				&& exactHttpsOrigin(env.BACKEND_PUBLIC_URL)
				? "pass"
				: "fail",
			"Frontend and backend public URLs must be exact HTTPS origins."
		);
		add(
			"database-session",
			(
				set(env, "MONGODB_URI")
				|| (set(env, "VAULT_ROLE_ID") && set(env, "VAULT_SECRET_ID"))
			)
			&& (set(env, "SESSION_SECRETS") || set(env, "SESSION_SECRET"))
				? "pass"
				: "fail",
			"Persistent database access and session secrets must be configured."
		);
		add(
			"notifications",
			[
				"SMTP_HOST",
				"SMTP_USER",
				"SMTP_PASS",
				"SMTP_FROM",
				"NOTIFICATION_EMAIL"
			].every(key => set(env, key))
				? "pass"
				: "fail",
			"A monitored SMTP mailbox is required for order notifications."
		);
		add(
			"account-recovery",
			enabled(env, "ACCOUNT_EMAIL_VERIFICATION_ENFORCED")
				? "pass"
				: "fail",
			"Email verification must be enforced before public accounts are exposed."
		);
		add(
			"turnstile",
			enabled(env, "TURNSTILE_ENABLED")
				&& set(env, "TURNSTILE_SITE_KEY")
				&& set(env, "TURNSTILE_SECRET_KEY")
				&& set(env, "TURNSTILE_EXPECTED_HOSTNAME")
				? "pass"
				: "fail",
			"Turnstile must protect the public contact form."
		);
		add(
			"business-values",
			[
				"STORE_COUNTRY",
				"STORE_CURRENCY",
				"LOCAL_DELIVERY_RATE",
				"NATIONAL_DELIVERY_RATE",
				"INTERNATIONAL_DELIVERY_RATE",
				"FREE_SHIPPING_THRESHOLD",
				"DEFAULT_TAX_RATE"
			].every(key => set(env, key))
				? "pass"
				: "fail",
			"Store, shipping, and tax values must be explicit."
		);

		for (const [key, label] of approvalFlags) {
			add(
				key.toLowerCase().replaceAll("_", "-"),
				enabled(env, key) ? "pass" : "fail",
				`Operator approval required: ${label}.`
			);
		}
	}
	else {
		add(
			"launch-gate",
			"warn",
			"Live commerce is not being asserted. Use --require-live only after every external approval is real."
		);
	}

	return {
		mode: requireLive ? "live-commerce" : "catalog-preparation",
		ready: checks.every(check => check.status !== "fail"),
		checks
	};
}

function runSelfTest() {
	assert.equal(
		assessCommerceReadiness({
			ONLINE_ORDERING_ENABLED: "false",
			PAYMENT_PROVIDER: "none"
		}).ready,
		true
	);
	assert.equal(
		assessCommerceReadiness(
			{ ONLINE_ORDERING_ENABLED: "true", PAYMENT_PROVIDER: "none" },
			{ requireLive: true }
		).ready,
		false
	);
	const liveFixture = {
		ACCOUNT_EMAIL_VERIFICATION_ENFORCED: "true",
		BACKEND_PUBLIC_URL: "https://agroindustriatorca.com",
		DEFAULT_TAX_RATE: "0",
		FREE_SHIPPING_THRESHOLD: "50",
		FRONTEND_PUBLIC_URL: "https://agroindustriatorca.com",
		INTERNATIONAL_DELIVERY_RATE: "25",
		LOCAL_DELIVERY_RATE: "3.5",
		MONGODB_URI: "configured",
		NATIONAL_DELIVERY_RATE: "6.5",
		NOTIFICATION_EMAIL: "configured",
		ONLINE_ORDERING_ENABLED: "true",
		PAYMENT_PROVIDER: "payphone",
		PAYPHONE_STORE_ID: "configured",
		PAYPHONE_TOKEN: "configured",
		SESSION_SECRETS: "configured",
		SMTP_FROM: "configured",
		SMTP_HOST: "configured",
		SMTP_PASS: "configured",
		SMTP_USER: "configured",
		STORE_COUNTRY: "EC",
		STORE_CURRENCY: "USD",
		TURNSTILE_ENABLED: "true",
		TURNSTILE_EXPECTED_HOSTNAME: "agroindustriatorca.com",
		TURNSTILE_SECRET_KEY: "configured",
		TURNSTILE_SITE_KEY: "configured",
		...Object.fromEntries(approvalFlags.map(([key]) => [key, "true"]))
	};
	assert.equal(
		assessCommerceReadiness(liveFixture, { requireLive: true }).ready,
		true
	);
	console.log("Commerce readiness self-test passed.");
}

function printReport(report, json) {
	if (json) {
		console.log(JSON.stringify(report, null, 2));
		return;
	}

	console.log(`Commerce readiness: ${report.mode}`);
	for (const check of report.checks) {
		console.log(`${check.status.toUpperCase().padEnd(4)} ${check.message}`);
	}
	console.log(report.ready ? "Result: ready for this mode." : "Result: blocked.");
}

const args = process.argv.slice(2);
if (args.includes("--self-test")) {
	runSelfTest();
}
else {
	const envFileIndex = args.indexOf("--env-file");
	if (envFileIndex >= 0) {
		const file = args[envFileIndex + 1];
		if (!file) throw new Error("--env-file requires a path");
		const absolutePath = resolve(file);
		if (!existsSync(absolutePath)) throw new Error(`Env file not found: ${file}`);
		process.loadEnvFile(absolutePath);
	}
	const allowedArgs = new Set([
		"--env-file",
		"--json",
		"--require-live"
	]);
	for (let index = 0; index < args.length; index += 1) {
		const arg = args[index];
		if (arg === "--env-file") {
			index += 1;
			continue;
		}
		if (!allowedArgs.has(arg)) throw new Error(`Unknown argument: ${arg}`);
	}

	const report = assessCommerceReadiness(process.env, {
		requireLive: args.includes("--require-live")
	});
	printReport(report, args.includes("--json"));
	if (!report.ready) process.exitCode = 1;
}
