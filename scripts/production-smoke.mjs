#!/usr/bin/env node
import process from "node:process";
import { resolve4, resolve6 } from "node:dns/promises";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { connect as tlsConnect } from "node:tls";
import {
	appShellRoutes,
	publicProductRoutes,
	publicStaticRoutes,
	siteUrl as productionSiteUrl
} from "../front-end/sitemap-routes.mjs";

const defaultBaseUrl = productionSiteUrl;
const projectRoot = resolve(import.meta.dirname, "..");
const rootPackage = JSON.parse(
	readFileSync(resolve(projectRoot, "package.json"), "utf8")
);
const expectedReleaseTag = `v${rootPackage.version}`;
const defaultTimeoutMs = 10000;
const networkFamilyTimeoutMs = 5000;
const requestAttempts = 3;
const requestRetryDelayMs = 250;
const csrfContexts = new Map();
const staticEdgeDropIn = "deploy/nginx-torca-static-edge.locations.conf";
const securityContact = "Contact: mailto:agroindustria.torca.2018@gmail.com";
const securityCanonical =
	"Canonical: https://agroindustriatorca.com/.well-known/security.txt";
const requiredSecurityHeaders = [
	{
		name: "x-content-type-options",
		expected: "nosniff"
	},
	{
		name: "x-frame-options",
		expected: "deny"
	},
	{
		name: "referrer-policy",
		expected: "strict-origin-when-cross-origin"
	},
	{
		name: "content-security-policy",
		expected: "default-src 'self'"
	},
	{
		name: "permissions-policy",
		expected: "camera=()"
	}
];

const routeExpectedText = {
	"/": "Chocolate artesanal ecuatoriano",
	"/about": "De proyecto familiar a taller de chocolate",
	"/products": "Catálogo de chocolates y cacao",
	"/products/": "Catálogo de chocolates y cacao",
	"/contact": "Contáctanos",
	"/privacy": "Política de privacidad",
	"/shipping-returns": "Compras en tienda y atención",
	"/terms": "Condiciones del sitio",
	"/products/barra-70": "Barra de Chocolate 70% Cacao",
	"/products/barra-85": "Barra de Chocolate 85% Cacao",
	"/products/barra-naranja": "Chocolate con Naranja Confitada",
	"/products/barra-almendra": "Chocolate con Almendras Caramelizadas",
	"/products/gift-box": "Caja Degustación Torca",
	"/products/cacao-nibs": "Nib de Cacao Caramelizado",
	"/products/hot-chocolate": "Mezcla para Chocolate Caliente",
	"/products/cacao-powder": "Cacao en Polvo Premium",
	"/account": "Tu cuenta Torca",
	"/account/forgot-password": "Restablece tu contraseña",
	"/account/login": "Ingresa a Torca",
	"/account/reset-password": "Crea una nueva contraseña",
	"/account/signup": "Crea una cuenta Torca",
	"/account/verify-email": "Verifica el correo de tu cuenta",
	"/admin": "Operaciones de tienda",
	"/cart": "Compra en la tienda Torca",
	"/checkout/cancel": "Pago cancelado",
	"/checkout/success": "No pudimos confirmar este pedido.",
	"/visit-list": "Lista para visitar Torca"
};
const pageRoutes = [
	...new Set([
		...publicStaticRoutes,
		"/products/",
		...publicProductRoutes,
		...appShellRoutes
	])
];
const pageChecks = pageRoutes.map(path => ({
	path,
	text: expectedTextForRoute(path)
}));
const notFoundCheck = {
	path: "/does-not-exist",
	text: "Página no encontrada"
};
const expectedPublicSitemapUrls = [
	...publicStaticRoutes,
	...publicProductRoutes
].map(path => new URL(path, productionSiteUrl).toString());
const forbiddenSitemapPaths = [
	"/api",
	"/account",
	"/admin",
	"/cart",
	"/checkout",
	"/visit-list"
];
const expectedProductSlugs = publicProductRoutes.map(path =>
	path.split("/").filter(Boolean).pop()
);
const expectedProductCollections = ["bars", "gifts", "pantry"];
const safeLaunchCustomer = {
	name: "Torca Launch Smoke",
	email: "launch-smoke@example.com",
	phone: "+593995564101",
	city: "Quevedo",
	country: "EC",
	province: "Los Rios",
	postalCode: "120501",
	address: "",
	billingName: "Torca Launch Smoke",
	billingDocumentType: "passport",
	billingDocumentNumber: "SMOKE-TEST-ONLY",
	deliveryMethod: "pickup"
};

function expectedTextForRoute(path) {
	const text = routeExpectedText[path];
	if (!text) {
		throw new Error(`Missing production smoke expected text for route: ${path}`);
	}
	return text;
}

function usage() {
	return [
		"Usage: npm run smoke:production -- [options]",
		"",
		"Options:",
		"  --base-url <url>        Public site origin to check",
		"  --expect-commit <sha>   Require deployment.json commit to start with sha",
		"  --timeout-ms <ms>       Per-request timeout, default 10000",
		"  --skip-api              Check static deployment/page routes only",
		"  --skip-network-family-check",
		"                           Skip DNS A/AAAA HTTPS reachability precheck",
		"  --check-root-health     Also check /healthz and /readyz root mirrors",
		"  --help                  Show this help"
	].join("\n");
}

function parseArgs(argv) {
	const options = {
		baseUrl: process.env.TORCA_SMOKE_BASE_URL || defaultBaseUrl,
		expectCommit: process.env.TORCA_EXPECT_COMMIT || "",
		timeoutMs: Number(process.env.TORCA_SMOKE_TIMEOUT_MS || defaultTimeoutMs),
		skipApi: false,
		skipNetworkFamilyCheck: false,
		checkRootHealth: false
	};

	for (let index = 0; index < argv.length; index += 1) {
		const arg = argv[index];
		if (arg === "--help") {
			console.log(usage());
			process.exit(0);
		}
		if (arg === "--base-url") {
			options.baseUrl = argv[++index] || "";
			continue;
		}
		if (arg === "--expect-commit") {
			options.expectCommit = argv[++index] || "";
			continue;
		}
		if (arg === "--timeout-ms") {
			options.timeoutMs = Number(argv[++index] || defaultTimeoutMs);
			continue;
		}
		if (arg === "--skip-api") {
			options.skipApi = true;
			continue;
		}
		if (arg === "--skip-network-family-check") {
			options.skipNetworkFamilyCheck = true;
			continue;
		}
		if (arg === "--check-root-health") {
			options.checkRootHealth = true;
			continue;
		}

		throw new Error(`Unknown argument: ${arg}\n\n${usage()}`);
	}

	if (!options.baseUrl) throw new Error("Missing --base-url value");
	if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
		throw new Error("--timeout-ms must be a positive number");
	}

	return options;
}

function siteUrl(baseUrl, path) {
	return new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
}

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

function sleep(ms) {
	return new Promise(resolveSleep => setTimeout(resolveSleep, ms));
}

async function fetchWithRetry(url, initFactory) {
	let lastError;
	for (let attempt = 1; attempt <= requestAttempts; attempt += 1) {
		try {
			return await fetch(url, initFactory());
		} catch (error) {
			lastError = error;
			if (attempt === requestAttempts || error.name === "AbortError") throw error;
			await sleep(requestRetryDelayMs * attempt);
		}
	}

	throw lastError;
}

async function request(baseUrl, path, timeoutMs) {
	const response = await fetchWithRetry(siteUrl(baseUrl, path), () => ({
		headers: {
			"accept": "text/html,application/json;q=0.9,*/*;q=0.8",
			"user-agent": "torca-production-smoke/1.0"
		},
		redirect: "follow",
		signal: AbortSignal.timeout(timeoutMs)
	}));
	const body = await response.text();
	return { body, response };
}

async function resolveAddresses(resolveFn, hostname) {
	try {
		return await resolveFn(hostname);
	} catch (error) {
		if (["ENODATA", "ENOTFOUND", "ENOTIMP"].includes(error.code)) return [];
		throw error;
	}
}

function expectTlsReachable(hostname, address, port, family, label) {
	return new Promise((resolveConnection, rejectConnection) => {
		let settled = false;
		const socket = tlsConnect({
			host: hostname,
			lookup: (_lookupHostname, options, callback) => {
				if (options?.all) {
					callback(null, [{ address, family }]);
					return;
				}
				callback(null, address, family);
			},
			port,
			servername: hostname,
			timeout: networkFamilyTimeoutMs
		});

		function finish(error) {
			if (settled) return;
			settled = true;
			socket.destroy();
			if (error) rejectConnection(error);
			else resolveConnection();
		}

		socket.once("secureConnect", () => finish());
		socket.once("timeout", () =>
			finish(new Error(`${label} ${address} timed out on HTTPS port ${port}`))
		);
		socket.once("error", error =>
			finish(
				new Error(
					`${label} ${address} failed on HTTPS port ${port}: ${error.message}`
				)
			)
		);
	});
}

async function expectNetworkFamilyReachability(baseUrl) {
	const url = new URL(baseUrl);
	if (url.protocol !== "https:") return;

	const hostname = url.hostname;
	if (
		hostname === "localhost"
		|| hostname === "127.0.0.1"
		|| hostname === "::1"
	) return;

	const port = Number(url.port || 443);
	const [ipv4Addresses, ipv6Addresses] = await Promise.all([
		resolveAddresses(resolve4, hostname),
		resolveAddresses(resolve6, hostname)
	]);
	const checks = [
		...ipv4Addresses.map(address => ({
			address,
			family: 4,
			label: "A"
		})),
		...ipv6Addresses.map(address => ({
			address,
			family: 6,
			label: "AAAA"
		}))
	];

	if (checks.length === 0) return;

	const results = await Promise.allSettled(
		checks.map(check =>
			expectTlsReachable(
				hostname,
				check.address,
				port,
				check.family,
				check.label
			)
		)
	);
	const failures = results
		.map((result, index) =>
			result.status === "rejected"
				? `${checks[index].label} ${checks[index].address}: ${result.reason.message}`
				: ""
		)
		.filter(Boolean);

	assert(
		failures.length === 0,
		[
			"DNS A/AAAA HTTPS reachability failed.",
			...failures,
			"Fix or remove unreachable public DNS records before launch."
		].join(" ")
	);
}

async function expectJson(baseUrl, path, timeoutMs) {
	const { body, response } = await request(baseUrl, path, timeoutMs);

	assert(
		response.ok,
		`${path} returned ${response.status} ${response.statusText}`
	);

	const contentType = response.headers.get("content-type") || "";
	assert(
		contentType.includes("application/json"),
		`${path} returned non-JSON content-type: ${contentType || "none"}`
	);

	try {
		return { data: JSON.parse(body), response };
	} catch (error) {
		throw new Error(`${path} returned invalid JSON: ${error.message}`);
	}
}

async function expectPostJson(baseUrl, path, payload, timeoutMs, options = {}) {
	const csrfContext = await getCsrfContext(baseUrl, timeoutMs);
	const headers = {
		"accept": "application/json",
		"content-type": "application/json",
		"origin": new URL(baseUrl).origin,
		"x-csrf-token": csrfContext.token,
		"user-agent": "torca-production-smoke/1.0"
	};
	if (csrfContext.cookie) headers.cookie = csrfContext.cookie;
	const response = await fetchWithRetry(siteUrl(baseUrl, path), () => ({
		body: JSON.stringify(payload),
		headers,
		method: "POST",
		signal: AbortSignal.timeout(timeoutMs)
	}));
	const body = await response.text();
	const expectedStatus = options.expectedStatus || 200;

	assert(
		response.status === expectedStatus,
		`${path} returned ${response.status} ${response.statusText}, expected ${expectedStatus}: ${body}`
	);

	const contentType = response.headers.get("content-type") || "";
	assert(
		contentType.includes("application/json"),
		`${path} returned non-JSON content-type: ${contentType || "none"}`
	);

	try {
		return { data: JSON.parse(body), response };
	} catch (error) {
		throw new Error(`${path} returned invalid JSON: ${error.message}`);
	}
}

async function loadCsrfContext(baseUrl, timeoutMs) {
	const response = await fetchWithRetry(
		siteUrl(baseUrl, "/api/security/csrf"),
		() => ({
			headers: {
				"accept": "application/json",
				"user-agent": "torca-production-smoke/1.0"
			},
			signal: AbortSignal.timeout(timeoutMs)
		})
	);
	const body = await response.text();
	assert(
		response.ok,
		`/api/security/csrf returned ${response.status}: ${body}`
	);
	const payload = JSON.parse(body);
	const setCookie
		= response.headers.getSetCookie?.()[0]
			|| response.headers.get("set-cookie")
			|| "";
	const cookie = setCookie.split(";")[0];
	const token
		= response.headers.get("x-csrf-token")
			|| payload.csrfToken;
	assert(
		typeof token === "string" && token.length >= 32,
		"/api/security/csrf did not return a valid token"
	);
	return { cookie, token };
}

function getCsrfContext(baseUrl, timeoutMs) {
	const key = new URL(baseUrl).origin;
	if (!csrfContexts.has(key)) {
		csrfContexts.set(key, loadCsrfContext(baseUrl, timeoutMs));
	}
	return csrfContexts.get(key);
}

async function expectUnauthorizedJson(baseUrl, path, expectedError, timeoutMs) {
	const { body, response } = await request(baseUrl, path, timeoutMs);

	assert(
		response.status === 401,
		`${path} returned ${response.status} ${response.statusText}, expected 401`
	);

	const contentType = response.headers.get("content-type") || "";
	assert(
		contentType.includes("application/json"),
		`${path} returned non-JSON content-type: ${contentType || "none"}`
	);

	let data;
	try {
		data = JSON.parse(body);
	} catch (error) {
		throw new Error(`${path} returned invalid JSON: ${error.message}`);
	}

	assert(
		data.error === expectedError,
		`${path} returned unexpected error: ${data.error || "none"}`
	);
}

function expectCacheControl(response, path, expected) {
	const value = response.headers.get("cache-control") || "";
	assert(
		value.toLowerCase().includes(expected),
		`${path} is missing cache-control: ${expected}`
	);
}

function expectSecurityHeaders(response, path, baseUrl) {
	for (const header of requiredSecurityHeaders) {
		const value = response.headers.get(header.name);
		assert(
			value?.toLowerCase().includes(header.expected),
			`${path} is missing ${header.name}: ${header.expected}`
		);
	}

	if (baseUrl.startsWith("https://")) {
		const hsts = response.headers.get("strict-transport-security");
		assert(
			hsts?.toLowerCase().includes("max-age="),
			`${path} is missing strict-transport-security`
		);
	}
}

function collectFailure(failures, fn) {
	try {
		fn();
	} catch (error) {
		failures.push(error.message);
	}
}

async function expectPage(baseUrl, check, timeoutMs) {
	const { body, response } = await request(baseUrl, check.path, timeoutMs);

	assert(
		response.ok,
		`${check.path} returned ${response.status} ${response.statusText}`
	);
	assert(
		body.includes(check.text),
		`${check.path} did not include expected text: ${check.text}`
	);
	expectSecurityHeaders(response, check.path, baseUrl);
	expectCacheControl(response, check.path, "no-store");
}

async function expectNotFoundPage(baseUrl, check, timeoutMs) {
	const { body, response } = await request(baseUrl, check.path, timeoutMs);

	assert(
		response.status === 404,
		`${check.path} returned ${response.status} ${response.statusText}, expected 404`
	);
	assert(
		body.includes(check.text),
		`${check.path} did not include expected not-found text: ${check.text}`
	);
	expectSecurityHeaders(response, check.path, baseUrl);
	expectCacheControl(response, check.path, "no-store");
}

async function expectRobots(baseUrl, timeoutMs) {
	const { body, response } = await request(baseUrl, "/robots.txt", timeoutMs);

	assert(
		response.ok,
		`/robots.txt returned ${response.status} ${response.statusText}`
	);
	assert(
		body.includes("User-agent: *"),
		"/robots.txt is missing the default user-agent rule"
	);
	assert(
		body.includes("Disallow: /api"),
		"/robots.txt must disallow API crawling"
	);
	assert(
		body.includes("Disallow: /account"),
		"/robots.txt must disallow account crawling"
	);
	assert(
		body.includes("Disallow: /admin"),
		"/robots.txt must disallow admin crawling"
	);
	assert(
		body.includes("Sitemap: https://agroindustriatorca.com/sitemap.xml"),
		"/robots.txt is missing the production sitemap URL"
	);
	expectSecurityHeaders(response, "/robots.txt", baseUrl);
	expectCacheControl(response, "/robots.txt", "max-age=3600");
}

async function expectSecurityTxt(baseUrl, path, timeoutMs) {
	const { body, response } = await request(baseUrl, path, timeoutMs);

	assert(
		response.ok,
		`${path} returned ${response.status} ${response.statusText}`
	);
	assert(
		body.includes(securityContact),
		`${path} is missing the Torca security contact email`
	);
	assert(
		body.includes(securityCanonical),
		`${path} is missing the canonical security.txt URL`
	);
	assert(body.includes("Expires: "), `${path} is missing an Expires field`);
	expectSecurityHeaders(response, path, baseUrl);
	expectCacheControl(response, path, "max-age=3600");
}

async function expectSitemap(baseUrl, timeoutMs) {
	const { body, response } = await request(baseUrl, "/sitemap.xml", timeoutMs);

	assert(
		response.ok,
		`/sitemap.xml returned ${response.status} ${response.statusText}`
	);
	expectSecurityHeaders(response, "/sitemap.xml", baseUrl);
	expectCacheControl(response, "/sitemap.xml", "max-age=3600");
	assert(body.includes("<urlset"), "/sitemap.xml is missing <urlset>");

	const locs = Array.from(
		body.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g),
		match => match[1].trim()
	);
	assert(locs.length > 0, "/sitemap.xml must contain URL entries");
	assert(
		new Set(locs).size === locs.length,
		"/sitemap.xml must not contain duplicate URL entries"
	);
	assert(
		locs.every(loc => loc.startsWith("https://agroindustriatorca.com/")),
		"/sitemap.xml must use production HTTPS URLs"
	);

	for (const expectedUrl of expectedPublicSitemapUrls) {
		assert(locs.includes(expectedUrl), `/sitemap.xml is missing ${expectedUrl}`);
	}

	for (const loc of locs) {
		const { pathname } = new URL(loc);
		assert(
			!forbiddenSitemapPaths.some(path => pathname.startsWith(path)),
			`/sitemap.xml includes a private URL: ${loc}`
		);
	}
}

async function expectLaunchInstrumentation(baseUrl, timeoutMs) {
	const { body: homeBody } = await request(baseUrl, "/", timeoutMs);
	assert(
		homeBody.includes("https://analytics.agroindustriatorca.com/script.js"),
		"/ is missing the Torca analytics script"
	);
	assert(
		homeBody.includes("https://analytics.jacobdanderson.net/script.js"),
		"/ is missing the fallback analytics script"
	);
	assert(
		homeBody.includes("data-website-id="),
		"/ is missing analytics website ids"
	);
	assert(homeBody.includes('rel="canonical"'), "/ is missing a canonical URL");
	assert(homeBody.includes('property="og:url"'), "/ is missing og:url");
	assert(
		homeBody.includes('type="application/ld+json"'),
		"/ is missing structured data"
	);

	const { body: productBody } = await request(
		baseUrl,
		"/products/hot-chocolate",
		timeoutMs
	);
	assert(
		productBody.includes('property="og:type" content="product"'),
		"/products/hot-chocolate is missing product Open Graph metadata"
	);
	assert(
		productBody.includes('type="application/ld+json"'),
		"/products/hot-chocolate is missing product structured data"
	);
}

function buildSafeLaunchOrderPayload(product) {
	return {
		customer: safeLaunchCustomer,
		items: [
			{
				productId: product.id || product.slug,
				quantity: 1
			}
		],
		locale: "es",
		note: "Non-persistent launch smoke quote."
	};
}

function logPass(label) {
	console.log(`ok ${label}`);
}

function commitMatchesExpected(actualCommit, expectedCommit) {
	if (!actualCommit || !expectedCommit) return false;
	return (
		actualCommit.startsWith(expectedCommit) ||
		expectedCommit.startsWith(actualCommit)
	);
}

function hasLikelyStaticEdgeFailure(failures) {
	return failures.some(failure =>
		[
			"cache-control",
			"expected not-found text",
			"expected 404"
		].some(fragment => failure.toLowerCase().includes(fragment))
	);
}

function printFailureGuidance({ expectedCommit, failures, liveCommit }) {
	const currentBundleWithEdgeFailure =
		commitMatchesExpected(liveCommit, expectedCommit) &&
		hasLikelyStaticEdgeFailure(failures);

	console.error("");
	console.error("Likely deployment fixes:");
	if (currentBundleWithEdgeFailure) {
		console.error(
			`- /deployment.json already reports ${liveCommit}; focus on edge config, not another bundle upload.`
		);
		console.error(
			`- Include ${staticEdgeDropIn} inside the HTTPS server block after root/index and before any broader location /.`
		);
	} else {
		console.error("- Deploy the complete front-end/dist directory from the current commit.");
		console.error(
			"- If /deployment.json reports an old commit, point the edge root at the new extracted bundle and reload the edge server."
		);
	}
	console.error("- Serve /deployment.json, /robots.txt, /sitemap.xml, /.well-known/security.txt, and /security.txt.");
	console.error("- Ensure nested SSG routes use try_files $uri $uri/index.html $uri.html =404 plus error_page 404 /404/index.html.");
	console.error("- Set no-store cache headers on HTML/app-shell responses and max-age=3600 on robots/sitemap/security.txt.");
	console.error("- If Nginx serves static files directly, run deploy preflight with --nginx-config pointing at the deployed site config.");
}

async function run() {
	const options = parseArgs(process.argv.slice(2));
	const baseUrl = new URL(options.baseUrl).origin;
	const failures = [];
	let liveDeploymentCommit = "";
	let liveProducts = [];
	let storeConfig = null;

	async function check(label, fn) {
		try {
			await fn();
			logPass(label);
		} catch (error) {
			failures.push(`${label}: ${error.message}`);
		}
	}

	if (!options.skipNetworkFamilyCheck) {
		await check("network family reachability", () =>
			expectNetworkFamilyReachability(baseUrl)
		);
		if (failures.length > 0) {
			console.error(`\nProduction smoke failed for ${baseUrl}`);
			for (const failure of failures) console.error(`- ${failure}`);
			console.error("\nLikely network fixes:");
			console.error("- Preserve every A and AAAA record; repair the public IPv6 listener, certificate, routing, or firewall for each existing AAAA endpoint.");
			console.error("- Keep the A record reachable over HTTPS.");
			console.error("- Re-run smoke:production without --skip-network-family-check before launch.");
			process.exit(1);
		}
	}

	await check("deployment.json", async () => {
		const { data: deployment, response } = await expectJson(
			baseUrl,
			"/deployment.json",
			options.timeoutMs
		);
		liveDeploymentCommit =
			typeof deployment.commit === "string" ? deployment.commit : "";
		const deploymentFailures = [];

		collectFailure(deploymentFailures, () =>
			expectSecurityHeaders(response, "/deployment.json", baseUrl)
		);
		collectFailure(deploymentFailures, () =>
			expectCacheControl(response, "/deployment.json", "no-store")
		);
		collectFailure(deploymentFailures, () =>
			assert(deployment.ok === true, "deployment ok must be true")
		);
		collectFailure(deploymentFailures, () =>
			assert(
				typeof deployment.commit === "string" && deployment.commit.length >= 7,
				"deployment commit is missing"
			)
		);
		collectFailure(deploymentFailures, () =>
			assert(
				deployment.tag === expectedReleaseTag,
				`deployment tag must be ${expectedReleaseTag}`
			)
		);
		collectFailure(deploymentFailures, () =>
			assert(
				typeof deployment.builtAt === "string" && deployment.builtAt.length > 0,
				"deployment builtAt is missing"
			)
		);
		if (options.expectCommit) {
			collectFailure(deploymentFailures, () =>
				assert(
					deployment.commit.startsWith(options.expectCommit),
					`deployment commit ${deployment.commit} does not match ${options.expectCommit}`
				)
			);
		}

		assert(
			deploymentFailures.length === 0,
			deploymentFailures.join("; ")
		);
	});

	for (const pageCheck of pageChecks) {
		await check(pageCheck.path, () =>
			expectPage(baseUrl, pageCheck, options.timeoutMs)
		);
	}
	await check(notFoundCheck.path, () =>
		expectNotFoundPage(baseUrl, notFoundCheck, options.timeoutMs)
	);

	await check("/robots.txt", () => expectRobots(baseUrl, options.timeoutMs));
	await check("/.well-known/security.txt", () =>
		expectSecurityTxt(baseUrl, "/.well-known/security.txt", options.timeoutMs)
	);
	await check("/security.txt", () =>
		expectSecurityTxt(baseUrl, "/security.txt", options.timeoutMs)
	);
	await check("/sitemap.xml", () => expectSitemap(baseUrl, options.timeoutMs));
	await check("analytics/search metadata", () =>
		expectLaunchInstrumentation(baseUrl, options.timeoutMs)
	);

	if (!options.skipApi) {
		await check("/api/healthz", async () => {
			const { data: health } = await expectJson(
				baseUrl,
				"/api/healthz",
				options.timeoutMs
			);
			assert(JSON.stringify(health) === "{\"ok\":true}", "api health payload must be minimal");
		});
		await check("/api/readyz", async () => {
			const { data: readiness } = await expectJson(
				baseUrl,
				"/api/readyz",
				options.timeoutMs
			);
			assert(JSON.stringify(readiness) === "{\"ok\":true}", "api readiness payload must be minimal");
		});
		await check("/api/store/config", async () => {
			const { data: config } = await expectJson(
				baseUrl,
				"/api/store/config",
				options.timeoutMs
			);
			storeConfig = config;
			assert(
				typeof config.checkoutEnabled === "boolean",
				"store config checkoutEnabled must be boolean"
			);
			assert(
				typeof config.onlineOrderingEnabled === "boolean",
				"store config onlineOrderingEnabled must be boolean"
			);
			assert(
				["none", "payphone", "stripe"].includes(config.paymentProvider),
				"store config paymentProvider must be a supported public provider"
			);
			assert(
				typeof config.turnstile?.enabled === "boolean"
					&& (
						config.turnstile.siteKey === null
						|| typeof config.turnstile.siteKey === "string"
					),
				"store config turnstile must expose only enabled and the public site key"
			);
			assert(typeof config.currency === "string", "store config currency missing");
			assert(
				Array.isArray(config.shippingCountries)
					&& config.shippingCountries.includes("EC"),
				"store config must include EC shipping"
			);
		});
		await check("/api/products", async () => {
			const { data: products } = await expectJson(
				baseUrl,
				"/api/products",
				options.timeoutMs
			);
			assert(Array.isArray(products), "products response must be an array");
			assert(products.length > 0, "products response must not be empty");
			liveProducts = products;

			const slugs = new Set(products.map(product => product.slug || product.id));
			for (const expectedSlug of expectedProductSlugs) {
				assert(
					slugs.has(expectedSlug),
					`products response is missing ${expectedSlug}`
				);
			}

			const collections = new Set(
				products.map(product => product.collection).filter(Boolean)
			);
			for (const expectedCollection of expectedProductCollections) {
				assert(
					collections.has(expectedCollection),
					`products response is missing ${expectedCollection} collection`
				);
			}
		});
		await check("/api/account/me unauthenticated", () =>
			expectUnauthorizedJson(
				baseUrl,
				"/api/account/me",
				"Customer authentication required",
				options.timeoutMs
			)
		);
		await check("/api/admin/me unauthenticated", () =>
			expectUnauthorizedJson(
				baseUrl,
				"/api/admin/me",
				"Admin authentication required",
				options.timeoutMs
			)
		);
		await check("/api/admin/products unauthenticated", () =>
			expectUnauthorizedJson(
				baseUrl,
				"/api/admin/products",
				"Admin authentication required",
				options.timeoutMs
			)
		);
		const product =
			liveProducts.find(item => (item.slug || item.id) === "hot-chocolate")
			|| liveProducts[0];
		assert(product, "products response must include an ordering-boundary product");
		const safePayload = buildSafeLaunchOrderPayload(product);

		if (storeConfig?.onlineOrderingEnabled === false) {
			for (const path of [
				"/api/cart",
				"/api/checkout/quote",
				"/api/checkout/session"
			]) {
				await check(`${path} catalog-only boundary`, async () => {
					const { data } = await expectPostJson(
						baseUrl,
						path,
						safePayload,
						options.timeoutMs,
						{ expectedStatus: 503 }
					);
					assert(
						data.code === "ONLINE_ORDERING_DISABLED",
						`${path} must enforce catalog-only mode`
					);
				});
			}
		} else {
			await check("/api/checkout/quote", async () => {
				const { data } = await expectPostJson(
					baseUrl,
					"/api/checkout/quote",
					safePayload,
					options.timeoutMs
				);

				assert(data.ok === true, "quote ok must be true");
				assert(data.quote?.currency === storeConfig.currency, "quote currency drift");
				assert(
					Number(data.quote?.totalAmount) >= Number(product.price),
					"quote total must cover the selected product"
				);
			});
		}

		if (
			storeConfig?.onlineOrderingEnabled === true
			&& storeConfig?.checkoutEnabled === false
		) {
			await check("/api/checkout/session disabled fallback", async () => {
				const { data } = await expectPostJson(
					baseUrl,
					"/api/checkout/session",
					safePayload,
					options.timeoutMs,
					{ expectedStatus: 503 }
				);

					assert(
						typeof data.error === "string"
							&& data.error.includes("temporarily unavailable"),
						"disabled checkout must return the manual-order fallback error"
				);
			});
		} else if (storeConfig?.checkoutEnabled === true) {
			console.log(
				"skip /api/checkout/session disabled fallback (checkout enabled; avoiding production order/session creation)"
			);
		}
	}

	if (options.checkRootHealth) {
		await check("/healthz", async () => {
			const { data: health } = await expectJson(
				baseUrl,
				"/healthz",
				options.timeoutMs
			);
			assert(JSON.stringify(health) === "{\"ok\":true}", "root health payload must be minimal");
		});
		await check("/readyz", async () => {
			const { data: readiness } = await expectJson(
				baseUrl,
				"/readyz",
				options.timeoutMs
			);
			assert(JSON.stringify(readiness) === "{\"ok\":true}", "root readiness payload must be minimal");
		});
	}

	if (failures.length > 0) {
		console.error(`\nProduction smoke failed for ${baseUrl}`);
		for (const failure of failures) console.error(`- ${failure}`);
		printFailureGuidance({
			expectedCommit: options.expectCommit,
			failures,
			liveCommit: liveDeploymentCommit
		});
		process.exit(1);
	}

	console.log(`Production smoke passed for ${baseUrl}`);
}

run().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
