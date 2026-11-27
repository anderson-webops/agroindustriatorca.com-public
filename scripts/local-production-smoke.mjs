#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import { extname, resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import {
	listenWithDefaultPortFallback,
	localUrl,
	readPortOption
} from "./lib/local-server-port.mjs";

const projectRoot = resolve(import.meta.dirname, "..");
const distRoot = resolve(projectRoot, "front-end/dist");
const distIndexPath = resolve(distRoot, "index.html");
const distNotFoundPath = resolve(distRoot, "404/index.html");
const defaultProductSeedsPath = resolve(
	projectRoot,
	"back-end/dist/data/defaultProducts.js"
);
const productionSmokePath = resolve(projectRoot, "scripts/production-smoke.mjs");
const frontendPort = readPortOption("LOCAL_PRODUCTION_SMOKE_PORT", 3347);
const options = parseArgs(process.argv.slice(2));
let baseUrl = localUrl(frontendPort.port);
let localProducts = [];
let localCsrfContext;
const localCsrfToken = "torca-local-smoke-csrf-token-at-least-32-characters";
const localSessionCookie = "torca-smoke-session=local-smoke";

function printHelp() {
	console.log(
		[
			"Usage: npm run smoke:local -- [options]",
			"",
			"Serves front-end/dist through a production-style local server with",
			"same-origin mock API responses, then runs smoke:production against it.",
			"",
			"Options:",
			"  --serve-only   Keep the local production-style server running for browser QA",
			"  -h, --help     Show this help"
		].join("\n")
	);
}

function parseArgs(args) {
	const parsed = {
		help: false,
		serveOnly: false
	};

	for (const arg of args) {
		if (arg === "--serve-only") {
			parsed.serveOnly = true;
			continue;
		}
		if (arg === "--help" || arg === "-h") {
			parsed.help = true;
			continue;
		}

		throw new Error(`Unknown local smoke option: ${arg}`);
	}

	return parsed;
}
const securityHeaders = {
	"Content-Security-Policy": [
		"default-src 'self'",
		"base-uri 'self'",
		"connect-src 'self'",
		"font-src 'self' data:",
		"form-action 'self'",
		"frame-ancestors 'none'",
		"img-src 'self' data: blob: https://agroindustriatorca.s3.amazonaws.com https://agroindustriatorca.s3.us-east-1.amazonaws.com",
		"manifest-src 'self'",
		"object-src 'none'",
		"script-src 'self'",
		"script-src-attr 'none'",
		"style-src 'self' 'unsafe-inline'",
		"worker-src 'self' blob:"
	].join("; "),
	"Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=()",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY"
};
const contentTypes = {
	".css": "text/css; charset=utf-8",
	".html": "text/html; charset=utf-8",
	".ico": "image/x-icon",
	".js": "text/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".map": "application/json; charset=utf-8",
	".png": "image/png",
	".svg": "image/svg+xml",
	".txt": "text/plain; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".xml": "application/xml; charset=utf-8"
};
const staticAssetExtensionPattern = /\.[a-z0-9]+$/i;
const immutableAssetPathPattern = /[/\\]assets[/\\]/;
const trailingSlashPattern = /\/$/;

function isFile(filePath) {
	return existsSync(filePath) && statSync(filePath).isFile();
}

function assertBuiltFrontend() {
	if (!isFile(distIndexPath)) {
		throw new Error(
			"Missing front-end/dist/index.html. Run `npm run build` before `npm run smoke:local`."
		);
	}
}

function assertBuiltBackendCatalog() {
	if (!isFile(defaultProductSeedsPath)) {
		throw new Error(
			"Missing back-end/dist/data/defaultProducts.js. Run `npm run build` before `npm run smoke:local`."
		);
	}
}

async function loadLocalProducts() {
	const { defaultProductSeeds } = await import(
		pathToFileURL(defaultProductSeedsPath).href
	);

	return defaultProductSeeds.map((product, index) => ({
		...product,
		id: product.slug,
		currency: "USD",
		featured: product.featured ?? index < 3,
		image: product.images?.[0],
		inStock: (product.inventoryQuantity ?? 0) > 0,
		inventoryQuantity: product.inventoryQuantity ?? 20,
		trackInventory: true
	}));
}

function readGitHead() {
	return execFileSync("git", ["rev-parse", "HEAD"], {
		cwd: projectRoot,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"]
	}).trim();
}

function hasPathPrefix(requestPath, prefix) {
	return requestPath === prefix || requestPath.startsWith(`${prefix}/`);
}

function isStaticAssetRequestPath(requestPath) {
	return staticAssetExtensionPattern.test(requestPath);
}

function isReservedServerPath(requestPath) {
	return (
		hasPathPrefix(requestPath, "/api")
		|| hasPathPrefix(requestPath, "/accounts")
		|| hasPathPrefix(requestPath, "/healthz")
		|| hasPathPrefix(requestPath, "/readyz")
		|| hasPathPrefix(requestPath, "/_dbinfo")
	);
}

function resolveSafeFile(requestPath) {
	if (requestPath.split("/").includes("..")) return null;
	const filePath = resolve(distRoot, `.${requestPath}`);
	const relativePath = filePath.slice(distRoot.length + 1);
	if (relativePath.startsWith("..") || relativePath.startsWith("/")) return null;
	return isFile(filePath) ? filePath : null;
}

function resolveStaticHtmlRoute(requestPath) {
	if (isStaticAssetRequestPath(requestPath)) return null;
	if (requestPath.split("/").includes("..")) return null;

	const normalizedPath = new URL(`http://local${requestPath}`).pathname;
	const routePath
		= normalizedPath === "/"
			? "/index"
			: normalizedPath.replace(trailingSlashPattern, "");
	const candidatePaths = [
		resolve(distRoot, routePath.slice(1), "index.html"),
		resolve(distRoot, `${routePath.slice(1)}.html`)
	];

	for (const htmlPath of candidatePaths) {
		const relativePath = htmlPath.slice(distRoot.length + 1);
		if (relativePath.startsWith("..") || relativePath.startsWith("/")) {
			continue;
		}
		if (isFile(htmlPath)) return htmlPath;
	}

	return null;
}

function cacheControlForFile(filePath) {
	const normalizedPath = filePath.split("\\").join("/");
	const fileName = normalizedPath.split("/").at(-1);

	if (immutableAssetPathPattern.test(normalizedPath)) {
		return "public, max-age=31536000, immutable";
	}
	if (fileName === "deployment.json" || fileName === "index.html") {
		return "no-store";
	}
	if (
		fileName === "robots.txt"
		|| fileName === "sitemap.xml"
		|| normalizedPath.endsWith("/security.txt")
	) {
		return "public, max-age=3600";
	}
	return "no-store";
}

function writeCommonHeaders(res, cacheControl = "no-store") {
	for (const [name, value] of Object.entries(securityHeaders)) {
		res.setHeader(name, value);
	}
	res.setHeader("Cache-Control", cacheControl);
}

function sendJson(res, body, statusCode = res.statusCode || 200) {
	res.statusCode = statusCode;
	writeCommonHeaders(res);
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.end(`${JSON.stringify(body)}\n`);
}

function sendFile(res, filePath) {
	writeCommonHeaders(res, cacheControlForFile(filePath));
	res.setHeader(
		"Content-Type",
		contentTypes[extname(filePath)] || "application/octet-stream"
	);
	createReadStream(filePath).pipe(res);
}

function isValidLocalOrderPayload(payload) {
	return (
		payload.customer?.email
		&& Array.isArray(payload.items)
		&& payload.items.length > 0
		&& payload.items.every(
			item =>
				typeof item.productId === "string"
				&& item.productId.trim()
				&& Number.isInteger(Number(item.quantity))
				&& Number(item.quantity) > 0
		)
	);
}

function localQuoteForPayload(payload) {
	const subtotal = payload.items.reduce((total, item) => {
		const product = localProducts.find(
			localProduct =>
				localProduct.id === item.productId || localProduct.slug === item.productId
		);
		return total + Number(product?.price || 0) * Number(item.quantity || 0);
	}, 0);
	const deliveryMethod = payload.customer?.deliveryMethod || "delivery";
	const shippingAmount =
		deliveryMethod === "pickup" || subtotal >= 50 || subtotal === 0 ? 0 : 5;
	const totalAmount = Number((subtotal + shippingAmount).toFixed(2));

	return {
		subtotal: Number(subtotal.toFixed(2)),
		shippingAmount,
		taxAmount: 0,
		totalAmount,
		currency: "USD",
		shippingLabel: deliveryMethod === "pickup" ? "Pickup" : "Local delivery",
		taxLabel: "Estimated tax"
	};
}

async function handleApi(req, pathname, res) {
	const method = req.method || "GET";

	if (pathname === "/api/security/csrf") {
		if (method !== "GET" && method !== "HEAD") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		res.setHeader(
			"Set-Cookie",
			`${localSessionCookie}; HttpOnly; Path=/; SameSite=Lax`
		);
		res.setHeader("X-CSRF-Token", localCsrfToken);
		sendJson(res, { ok: true, csrfToken: localCsrfToken });
		return true;
	}

	if (
		!["GET", "HEAD", "OPTIONS"].includes(method)
		&& pathname.startsWith("/api/")
		&& (
			req.headers.origin !== new URL(baseUrl).origin
			|| req.headers["x-csrf-token"] !== localCsrfToken
			|| !String(req.headers.cookie || "").includes(localSessionCookie)
		)
	) {
		sendJson(
			res,
			{ error: "invalid_csrf", code: "CSRF_TOKEN_INVALID" },
			403
		);
		return true;
	}

	if (pathname === "/api/healthz" || pathname === "/healthz") {
		if (method !== "GET" && method !== "HEAD") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		sendJson(res, { ok: true });
		return true;
	}
	if (pathname === "/api/readyz" || pathname === "/readyz") {
		if (method !== "GET" && method !== "HEAD") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		sendJson(res, { ok: true });
		return true;
	}
	if (pathname === "/api/store/config") {
		if (method !== "GET" && method !== "HEAD") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		sendJson(res, {
			checkoutEnabled: false,
			currency: "USD",
			onlineOrderingEnabled: false,
			paymentProvider: "none",
			storeCountry: "EC",
			shippingCountries: ["EC", "US"],
			turnstile: { enabled: false, siteKey: null }
		});
		return true;
	}
	if (pathname === "/api/products") {
		if (method !== "GET" && method !== "HEAD") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		sendJson(res, localProducts);
		return true;
	}
	if (
		pathname === "/api/account/me"
		|| pathname === "/api/admin/me"
		|| pathname === "/api/admin/products"
	) {
		if (method !== "GET" && method !== "HEAD") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		sendJson(
			res,
			{
				error: pathname.startsWith("/api/admin")
					? "Admin authentication required"
					: "Customer authentication required"
			},
			401
		);
		return true;
	}
	if (pathname === "/api/checkout/quote") {
		if (method !== "POST") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		sendJson(
			res,
			{
				code: "ONLINE_ORDERING_DISABLED",
				error: "Online ordering is not available. Visit the Torca store in Quevedo to purchase."
			},
			503
		);
		return true;
	}
	if (pathname === "/api/checkout/session") {
		if (method !== "POST") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		sendJson(
			res,
				{
					code: "ONLINE_ORDERING_DISABLED",
					error: "Online ordering is not available. Visit the Torca store in Quevedo to purchase."
				},
			503
		);
		return true;
	}
	if (pathname === "/api/cart") {
		if (method !== "POST") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return true;
		}
		sendJson(
			res,
			{
				code: "ONLINE_ORDERING_DISABLED",
				error: "Online ordering is not available. Visit the Torca store in Quevedo to purchase."
			},
			503
		);
		return true;
	}
	return false;
}

function createLocalSmokeServer() {
	return http.createServer(async (req, res) => {
		const requestUrl = new URL(req.url || "/", baseUrl);
		const pathname = decodeURIComponent(requestUrl.pathname);

		if (await handleApi(req, pathname, res)) return;

		if (req.method !== "GET") {
			sendJson(res, { error: "method_not_allowed" }, 405);
			return;
		}

		if (isReservedServerPath(pathname)) {
			sendJson(res, { error: "not_found" }, 404);
			return;
		}

		const directFile = resolveSafeFile(pathname);
		if (directFile) {
			sendFile(res, directFile);
			return;
		}

		const htmlPath = resolveStaticHtmlRoute(pathname);
		const responseHtmlPath = htmlPath
			|| (isFile(distNotFoundPath) ? distNotFoundPath : distIndexPath);
		if (!htmlPath) {
			res.statusCode = 404;
		}
		sendFile(res, responseHtmlPath);
	});
}

async function close(server) {
	await new Promise(resolveClose => server.close(resolveClose));
}

function runProductionSmoke() {
	return new Promise((resolveRun, rejectRun) => {
		const child = spawn(
			process.execPath,
			[
				productionSmokePath,
				"--base-url",
				baseUrl,
				"--expect-commit",
				readGitHead(),
				"--check-root-health"
			],
			{
				cwd: projectRoot,
				stdio: "inherit"
			}
		);

		child.once("error", rejectRun);
		child.once("exit", (code, signal) => {
			if (signal) {
				rejectRun(new Error(`production smoke exited from signal ${signal}`));
				return;
			}
			resolveRun(code || 0);
		});
	});
}

async function expectLocalJson(path, options = {}) {
	const method = options.method || "GET";
	let csrfHeaders = {};
	if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
		localCsrfContext ||= fetch(new URL("/api/security/csrf", baseUrl), {
			headers: {
				"accept": "application/json",
				"user-agent": "torca-local-production-smoke/1.0"
			},
			signal: AbortSignal.timeout(10_000)
		}).then(async (response) => {
			const payload = await response.json();
			return {
				cookie: (response.headers.get("set-cookie") || "").split(";")[0],
				token: payload.csrfToken
			};
		});
		const context = await localCsrfContext;
		csrfHeaders = {
			"cookie": context.cookie,
			"origin": new URL(baseUrl).origin,
			"x-csrf-token": context.token
		};
	}
	const response = await fetch(new URL(path, baseUrl), {
		body: options.body ? JSON.stringify(options.body) : undefined,
		headers: {
			"accept": "application/json",
			"content-type": "application/json",
			...csrfHeaders,
			"user-agent": "torca-local-production-smoke/1.0"
		},
		method,
		signal: AbortSignal.timeout(10_000)
	});
	const text = await response.text();
	let data;

	try {
		data = text ? JSON.parse(text) : {};
	} catch (error) {
		throw new Error(`${path} returned invalid JSON: ${error.message}`);
	}

	const expectedStatus = options.expectedStatus || 200;
	if (response.status !== expectedStatus) {
		throw new Error(
			`${path} returned ${response.status} ${response.statusText}, expected ${expectedStatus}: ${text}`
		);
	}

	return data;
}

async function runCatalogModeOrderSmoke() {
	const product = localProducts[0];
	if (!product) throw new Error("Missing local product seed for manual order smoke");

	const payload = {
		customer: {
			name: "Cliente Local Smoke",
			email: "cliente.local.smoke@example.com",
			phone: "+593995564101",
			city: "Quevedo",
			country: "EC",
			province: "Los Rios",
			postalCode: "120501",
			address: "Ruta del cacao, Quevedo",
			billingName: "Prueba Local Torca",
			billingDocumentType: "passport",
			billingDocumentNumber: "LOCAL-SMOKE-ONLY",
			deliveryMethod: "delivery"
		},
		items: [
			{
				productId: product.id,
				quantity: 1
			}
		],
		note: "Pedido local de humo para validar orden manual.",
		locale: "es"
	};
	if (!isValidLocalOrderPayload(payload)) {
		throw new Error("Local catalog-mode fixture is not a valid dormant order payload");
	}
	if (localQuoteForPayload(payload).currency !== "USD") {
		throw new Error("Dormant quote capability returned an unexpected currency");
	}

	for (const path of ["/api/cart", "/api/checkout/quote", "/api/checkout/session"]) {
		const disabled = await expectLocalJson(path, {
			body: payload,
			expectedStatus: 503,
			method: "POST"
		});
		if (disabled.code !== "ONLINE_ORDERING_DISABLED") {
			throw new Error(`${path} did not enforce catalog-only mode`);
		}
	}

	console.log("ok catalog-only ordering boundary");
}

function waitForShutdown() {
	return new Promise(resolveShutdown => {
		const signals = ["SIGINT", "SIGTERM"];
		const cleanup = () => {
			for (const signal of signals) {
				process.off(signal, onSignal);
			}
		};
		const onSignal = () => {
			cleanup();
			resolveShutdown();
		};

		for (const signal of signals) {
			process.once(signal, onSignal);
		}
	});
}

if (options.help) {
	printHelp();
	process.exit(0);
}

assertBuiltFrontend();
assertBuiltBackendCatalog();
localProducts = await loadLocalProducts();

const server = createLocalSmokeServer();

try {
	const listener = await listenWithDefaultPortFallback(
		server,
		frontendPort,
		"local production smoke"
	);
	baseUrl = listener.baseUrl;
	if (options.serveOnly) {
		console.log(`Local production smoke server running at ${baseUrl}`);
		console.log("Press Ctrl+C to stop.");
		await waitForShutdown();
	}
	else {
		await runCatalogModeOrderSmoke();
		const status = await runProductionSmoke();
		if (status !== 0) process.exitCode = status;
	}
}
finally {
	await close(server);
}
