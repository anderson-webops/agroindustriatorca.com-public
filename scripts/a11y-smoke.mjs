import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";
import {
	appShellRoutes,
	publicProductRoutes,
	publicStaticRoutes
} from "../front-end/sitemap-routes.mjs";
import {
	listenWithDefaultPortFallback,
	localUrl,
	readPortOption
} from "./lib/local-server-port.mjs";

const require = createRequire(import.meta.url);
const axeSourcePath = require.resolve("axe-core/axe.min.js");
const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const distRoot = resolve(projectRoot, "front-end/dist");
const distIndexPath = resolve(distRoot, "index.html");

const siteName = "Agroindustria Torca";
const frontendPort = readPortOption("A11Y_FRONTEND_PORT", 3345);
let baseUrl = localUrl(frontendPort.port);
const collectionRoutes = [
	"/products?collection=bars",
	"/products?collection=pantry",
	"/products?collection=gifts"
];
const representativeProductRoutes = publicProductRoutes.slice(0, 1);
const routes = [
	...new Set([
		...publicStaticRoutes,
		...collectionRoutes,
		...representativeProductRoutes,
		...appShellRoutes
	]),
	"/admin?audit_admin=1",
	"/does-not-exist"
];
const colorSchemes = (process.env.A11Y_COLOR_SCHEMES || "light,dark")
	.split(",")
	.map(scheme => scheme.trim())
	.filter(Boolean);
const viewportProfiles = {
	desktop: { width: 1280, height: 1000, deviceScaleFactor: 1 },
	mobile: {
		width: 390,
		height: 844,
		deviceScaleFactor: 2,
		isMobile: true
	}
};
const viewports = (process.env.A11Y_VIEWPORTS || "desktop,mobile")
	.split(",")
	.map(viewport => viewport.trim())
	.filter(Boolean)
	.map(name => {
		const profile = viewportProfiles[name];
		if (!profile) {
			throw new Error(
				`Unsupported A11Y_VIEWPORTS entry "${name}". Use desktop, mobile, or a comma-separated combination.`
			);
		}
		return { name, profile };
	});
const a11yConcurrency = Number.parseInt(process.env.A11Y_CONCURRENCY || "2", 10);
if (!Number.isFinite(a11yConcurrency) || a11yConcurrency < 1) {
	throw new Error("A11Y_CONCURRENCY must be a positive integer.");
}
const axeTimeoutMs = Number.parseInt(process.env.A11Y_AXE_TIMEOUT_MS || "20000", 10);
if (!Number.isFinite(axeTimeoutMs) || axeTimeoutMs < 1) {
	throw new Error("A11Y_AXE_TIMEOUT_MS must be a positive integer.");
}

const mockProducts = [
	{
		id: "barra-70",
		slug: "barra-70",
		sku: "TORCA-70",
		name: {
			es: "Barra de Chocolate 70% Cacao",
			en: "70% Cacao Chocolate Bar"
		},
		shortDescription: {
			es: "Perfil intenso con notas a frutos secos y caramelo oscuro.",
			en: "Intense profile with notes of roasted nuts and dark caramel."
		},
		description: {
			es: "Elaborada con cacao nacional fino de aroma, esta barra celebra la pureza del grano ecuatoriano.",
			en: "Crafted with Nacional cacao beans, this bar celebrates Ecuador's pure cacao character."
		},
		price: 5.5,
		currency: "USD",
		weight: "80 g",
		image: "https://agroindustriatorca.s3.us-east-1.amazonaws.com/images/chocolate.jpeg",
		images: [
			"https://agroindustriatorca.s3.us-east-1.amazonaws.com/images/chocolate.jpeg"
		],
		origin: "Intag, Imbabura",
		tastingNotes: ["Panela", "Avellana", "Flores silvestres"],
		badges: ["Vegano", "Sin gluten"],
		featured: true,
		inStock: true,
		inventoryQuantity: 30,
		trackInventory: true
	},
	{
		id: "cacao-nibs",
		slug: "cacao-nibs",
		sku: "TORCA-NIBS",
		name: {
			es: "Nib de Cacao Caramelizado",
			en: "Caramelized Cacao Nibs"
		},
		shortDescription: {
			es: "Textura crocante para postres, yogures o snacks.",
			en: "Crunchy texture for desserts, yogurts or mindful snacking."
		},
		description: {
			es: "Nib de cacao tostado con panela de pequeños productores de la sierra ecuatoriana.",
			en: "Toasted cacao nibs candied with panela from small Andean producers."
		},
		price: 4.25,
		currency: "USD",
		weight: "150 g",
		image: "https://agroindustriatorca.s3.us-east-1.amazonaws.com/images/chocolate.jpeg",
		images: [
			"https://agroindustriatorca.s3.us-east-1.amazonaws.com/images/chocolate.jpeg"
		],
		badges: ["Fuente de energía"],
		inStock: true,
		inventoryQuantity: 28,
		trackInventory: true
	}
];

const mockStoreConfig = {
	checkoutEnabled: false,
	currency: "USD",
	onlineOrderingEnabled: false,
	paymentProvider: "none",
	storeCountry: "EC",
	shippingCountries: ["EC", "US"],
	turnstile: { enabled: false, siteKey: null }
};

const mockQuote = {
	subtotal: 5.5,
	shippingAmount: 0,
	taxAmount: 0,
	totalAmount: 5.5,
	currency: "USD",
	shippingLabel: "Confirmar con Torca",
	taxLabel: "Incluido si aplica"
};

const mockOrder = {
	id: "a11y-order",
	reference: "A11Y-ORDER",
	customer: {
		name: "Cliente Torca",
		email: "cliente@example.com",
		phone: "+593995564101",
		city: "Quevedo",
		country: "EC",
		province: "Los Ríos",
		postalCode: "",
		address: "",
		deliveryMethod: "pickup"
	},
	items: [
		{
			productId: "barra-70",
			sku: "TORCA-70",
			name: "Barra de Chocolate 70% Cacao",
			quantity: 1,
			unitPrice: 5.5,
			lineTotal: 5.5,
			weight: "80 g"
		}
	],
	subtotal: 5.5,
	shippingAmount: 0,
	taxAmount: 0,
	totalAmount: 5.5,
	currency: "USD",
	locale: "es",
	status: "confirmed",
	paymentStatus: "paid",
	fulfillmentStatus: "pending",
	checkoutMode: "stripe",
	checkoutSessionId: "a11y_session",
	checkoutUrl: "",
	paymentProvider: "stripe",
	shippingLabel: "Retiro",
	taxLabel: "Incluido si aplica",
	invoiceStatus: "pending",
	notificationSent: false,
	createdAt: new Date().toISOString(),
	updatedAt: new Date().toISOString(),
	paidAt: new Date().toISOString()
};
const mockAdmin = {
	id: "a11y-admin",
	name: "Operador Torca",
	email: "operador@example.com",
	role: "owner"
};
const mockDashboard = {
	productCount: mockProducts.length,
	activeProductCount: mockProducts.length,
	orderCount: 1,
	paidOrderCount: 1,
	contactCount: 1
};
const mockMessages = [
	{
		_id: "a11y-message",
		reference: "A11Y-CONTACT",
		name: "Cliente Torca",
		email: "cliente@example.com",
		subject: "Disponibilidad",
		message: "Consulta de disponibilidad para una visita a la tienda.",
		locale: "es",
		status: "new",
		notificationSent: true,
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString()
	}
];

const chromeCandidates = [
	process.env.PUPPETEER_EXECUTABLE_PATH,
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/Applications/Chromium.app/Contents/MacOS/Chromium",
	"/usr/bin/google-chrome-stable",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium-browser",
	"/usr/bin/chromium"
].filter(Boolean);

const chromePath = chromeCandidates.find(candidate => existsSync(candidate));
if (chromePath) process.env.PUPPETEER_EXECUTABLE_PATH = chromePath;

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

function isFile(filePath) {
	return existsSync(filePath) && statSync(filePath).isFile();
}

function assertBuiltFrontend() {
	if (!isFile(distIndexPath)) {
		throw new Error(
			"Missing front-end/dist/index.html. Run `npm run build` before `npm run a11y` so accessibility is checked against the built storefront."
		);
	}
}

function sendJson(res, body, status = 200) {
	res.writeHead(status, {
		"content-type": "application/json",
		"access-control-allow-origin": baseUrl,
		"access-control-allow-credentials": "true",
		"access-control-allow-headers": "authorization,content-type",
		"access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS"
	});
	res.end(JSON.stringify(body));
}

function emptyCollection() {
	return {
		items: [],
		results: [],
		data: [],
		records: [],
		total: 0
	};
}

function isAuthenticatedAdminAudit(req) {
	return req.headers["x-torca-audit-admin"] === "1";
}

function responseFor(url, req) {
	const pathname = url.pathname.replace(/\/+/g, "/");
	if (pathname.endsWith("/store/config")) return mockStoreConfig;
	if (pathname.endsWith("/account/auth/options")) {
		return {
			ok: true,
			emailVerificationEnforced: true,
			passwordResetEnabled: true,
			providers: [
				{ id: "google", enabled: false, startPath: "/account/auth/google" },
				{ id: "facebook", enabled: false, startPath: "/account/auth/facebook" }
			]
		};
	}
	if (pathname.endsWith("/checkout/session-status")) {
		return {
			ok: true,
			order: mockOrder,
			paymentProvider: "stripe",
			providerStatus: "paid",
			stripeStatus: "paid"
		};
	}
	if (pathname.endsWith("/checkout/quote")) {
		return {
			ok: true,
			quote: mockQuote
		};
	}
	if (pathname.endsWith("/admin/products")) {
		return { ok: true, products: mockProducts };
	}
	if (pathname.endsWith("/products")) return mockProducts;
	if (pathname.includes("/products/")) {
		const slug = pathname.split("/").filter(Boolean).at(-1);
		return mockProducts.find(product => product.slug === slug) || mockProducts[0];
	}
	if (pathname.endsWith("/pageview")) return { pageview: 0, startAt: Date.now() };
	if (pathname.endsWith("/admin/me")) {
		return isAuthenticatedAdminAudit(req)
			? { ok: true, admin: mockAdmin }
			: { authenticated: false, admin: null };
	}
	if (pathname.endsWith("/admin/dashboard")) {
		return { ok: true, stats: mockDashboard };
	}
	if (pathname.endsWith("/admin/orders")) {
		return { ok: true, orders: [mockOrder] };
	}
	if (pathname.endsWith("/admin/messages")) {
		return { ok: true, messages: mockMessages };
	}
	if (pathname.includes("/session")) return { authenticated: false, user: null, admin: null };
	if (pathname.includes("/auth") || pathname.includes("/login")) return { authenticated: false, user: null, token: "" };
	if (pathname.includes("/me") || pathname.includes("/account")) return { user: null, authenticated: false };
	if (pathname.includes("/quotes")) return [];
	if (pathname.includes("/availability")) {
		const start = new Date(Date.now() + 24 * 60 * 60_000);
		start.setMinutes(0, 0, 0);
		const end = new Date(start.getTime() + 60 * 60_000);
		return [{ id: "a11y-slot", title: "Available", start: start.toISOString(), end: end.toISOString() }];
	}
	if (pathname.includes("/topics")) return { topics: [], claims: [], ...emptyCollection() };
	if (pathname.includes("/claims")) return { claims: [], ...emptyCollection() };
	if (pathname.includes("/search")) return { query: url.searchParams.get("q") || "", ...emptyCollection() };
	if (pathname.includes("/submissions") || pathname.includes("/board") || pathname.includes("/items")) return emptyCollection();
	if (pathname.includes("/service-directory")) return { services: [], categories: [], ...emptyCollection() };
	if (pathname.includes("/elections")) return { elections: [], ...emptyCollection() };
	if (pathname.includes("/jurisdictions") || pathname.includes("/locations") || pathname.includes("/districts")) return { jurisdictions: [], locations: [], districts: [], ...emptyCollection() };
	if (pathname.includes("/representatives") || pathname.includes("/candidate")) return { representatives: [], candidates: [], ...emptyCollection() };
	if (pathname.includes("/sources")) return { sources: [], ...emptyCollection() };
	if (pathname.includes("/contact")) {
		return { ok: true, reference: "A11Y-CONTACT", notificationSent: false };
	}
	if (pathname.includes("/cart") || pathname.includes("/orders")) {
		return {
			ok: true,
			reference: "A11Y-ORDER",
			notificationSent: false,
			orders: []
		};
	}
	return { ok: true, ...emptyCollection() };
}

function resolveStaticFile(requestPath) {
	let decodedPath;
	try {
		decodedPath = decodeURIComponent(requestPath);
	}
	catch {
		return null;
	}

	if (decodedPath.includes("\0")) return null;

	const normalizedPath = decodedPath === "/"
		? "/index.html"
		: decodedPath.replace(/\/$/, "");
	const candidatePath = resolve(distRoot, `.${normalizedPath}`);
	const relativePath = relative(distRoot, candidatePath);

	if (relativePath.startsWith("..") || relativePath.startsWith("/")) {
		return null;
	}

	if (isFile(candidatePath)) return candidatePath;

	if (!extname(normalizedPath)) {
		const htmlPath = resolve(distRoot, `.${normalizedPath}.html`);
		const htmlRelativePath = relative(distRoot, htmlPath);
		if (
			!htmlRelativePath.startsWith("..")
			&& !htmlRelativePath.startsWith("/")
			&& isFile(htmlPath)
		) {
			return htmlPath;
		}
	}

	return isFile(distIndexPath) ? distIndexPath : null;
}

function sendStaticFile(req, res, filePath) {
	const method = req.method || "GET";
	const contentType =
		contentTypes[extname(filePath).toLowerCase()] || "application/octet-stream";

	res.writeHead(200, {
		"cache-control": filePath === distIndexPath
			? "no-store"
			: "public, max-age=31536000, immutable",
		"content-type": contentType
	});

	if (method === "HEAD") {
		res.end();
		return;
	}

	createReadStream(filePath).pipe(res);
}

function createBuiltFrontendServer() {
	assertBuiltFrontend();

	return http.createServer((req, res) => {
		const url = new URL(req.url || "/", baseUrl);
		if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
			if (req.method === "OPTIONS") {
				sendJson(res, {}, 204);
				return;
			}
			sendJson(res, responseFor(url, req));
			return;
		}

		if (req.method !== "GET" && req.method !== "HEAD") {
			res.writeHead(405, { "content-type": "text/plain; charset=utf-8" });
			res.end("Method not allowed");
			return;
		}

		const staticFile = resolveStaticFile(url.pathname);
		if (!staticFile) {
			res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
			res.end("Not found");
			return;
		}

		sendStaticFile(req, res, staticFile);
	});
}

async function waitForHttp(url, timeoutMs = 45_000) {
	const start = Date.now();
	let lastError;
	while (Date.now() - start < timeoutMs) {
		try {
			const response = await fetch(url);
			if (response.ok) return;
			lastError = new Error(`${url} returned ${response.status}`);
		}
		catch (error) {
			lastError = error;
		}
		await new Promise(resolveWait => setTimeout(resolveWait, 400));
	}
	throw lastError || new Error(`Timed out waiting for ${url}`);
}

async function waitForAppReady(page, timeoutMs = 20_000) {
	await page.waitForFunction(
		() => {
			const title = document.title?.trim() || "";
			const mainText = document.querySelector("main")?.textContent?.trim() || "";
			const hasViteOverlay = Boolean(
				document.querySelector("vite-error-overlay, [data-vite-error-overlay]")
			);
			return (
				title.length > 0
				&& mainText.length > 80
				&& !document.querySelector("#nprogress")
				&& !hasViteOverlay
			);
		},
		{ timeout: timeoutMs }
	);
}

function closeServer(server) {
	return new Promise(resolveClose => server.close(resolveClose));
}

function shouldReportRequestFailure(requestUrl) {
	try {
		return new URL(requestUrl).origin === baseUrl;
	}
	catch {
		return false;
	}
}

function shouldAbortLocalAuditRequest(requestUrl) {
	try {
		const url = new URL(requestUrl);
		return (
			url.pathname === "/script.js"
			&& (
				url.hostname === "analytics.agroindustriatorca.com"
				|| url.hostname === "analytics.jacobdanderson.net"
			)
		);
	}
	catch {
		return false;
	}
}

async function prepareAuditPage(page) {
	await page.setRequestInterception(true);
	page.on("request", request => {
		if (shouldAbortLocalAuditRequest(request.url())) {
			request.abort();
			return;
		}
		request.continue();
	});
}

function consoleErrorForReport(message) {
	const text = message.text();
	const resourceFailure = text.startsWith("Failed to load resource:");
	if (!resourceFailure) return text;

	const locationUrl = message.location()?.url || "";
	if (locationUrl && !shouldReportRequestFailure(locationUrl)) return "";

	return locationUrl ? `${text} (${locationUrl})` : text;
}

function isTransientFrameDetach(error) {
	return String(error?.message || error).includes("detached Frame");
}

function isTransientAppReadyTimeout(error) {
	return String(error?.message || error).includes(
		"Waiting failed: 20000ms exceeded"
	);
}

function withTimeout(promise, timeoutMs, label) {
	let timeout;
	const timeoutPromise = new Promise((_, reject) => {
		timeout = setTimeout(() => {
			reject(new Error(`${label} timed out after ${timeoutMs}ms`));
		}, timeoutMs);
	});

	return Promise.race([promise, timeoutPromise]).finally(() => {
		clearTimeout(timeout);
	});
}

async function getLayoutIssues(page) {
	return await page.evaluate(() => {
		const documentElement = document.documentElement;
		const scrollWidth = documentElement.scrollWidth;
		const clientWidth = documentElement.clientWidth;
		if (scrollWidth <= clientWidth + 1) return [];

		const overflowingElements = [...document.querySelectorAll("body *")]
			.map(element => {
				const rect = element.getBoundingClientRect();
				const styles = window.getComputedStyle(element);
				return {
					tag: element.tagName.toLowerCase(),
					className: String(element.getAttribute("class") || "")
						.replace(/\s+/g, " ")
						.slice(0, 140),
					text: element.textContent?.trim().replace(/\s+/g, " ").slice(0, 80) || "",
					left: Math.round(rect.left),
					right: Math.round(rect.right),
					width: Math.round(rect.width),
					display: styles.display,
					position: styles.position
				};
			})
			.filter(item =>
				item.display !== "none"
				&& item.position !== "fixed"
				&& item.width > clientWidth + 1
				&& item.right > clientWidth + 1
			)
			.slice(0, 6);

		return [
			{
				id: "horizontal-overflow",
				help: `Document width ${scrollWidth}px exceeds viewport width ${clientWidth}px.`,
				nodes: overflowingElements.map(item => ({
					target: [
						`${item.tag}${item.className ? `.${item.className.split(" ").join(".")}` : ""}`
					],
					html: item.text
						? `${item.text} [left=${item.left}, right=${item.right}, width=${item.width}]`
						: `[left=${item.left}, right=${item.right}, width=${item.width}]`
				}))
			}
		];
	});
}

async function analyzePage(browser, route, scheme, viewport) {
	const url = `${baseUrl}${route}`;
	const page = await browser.newPage();
	const consoleErrors = [];
	const failedRequests = [];
	const pageErrors = [];
	try {
		await prepareAuditPage(page);
		page.setDefaultTimeout(30_000);
		if (route.includes("audit_admin=1")) {
			await page.setExtraHTTPHeaders({ "x-torca-audit-admin": "1" });
		}
		await page.setViewport(viewport.profile);
		if (scheme === "dark" || scheme === "light") {
			await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
		}
		page.on("console", message => {
			if (message.type() !== "error") return;
			const consoleError = consoleErrorForReport(message);
			if (consoleError) consoleErrors.push(consoleError);
		});
		page.on("pageerror", error => {
			pageErrors.push(error?.message || String(error));
		});
		page.on("requestfailed", request => {
			if (!shouldReportRequestFailure(request.url())) return;
			failedRequests.push(
				`${request.method()} ${request.url()} ${request.failure()?.errorText || ""}`.trim()
			);
		});
		await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
		await waitForAppReady(page);
		await page.waitForNetworkIdle({ idleTime: 500, timeout: 8_000 }).catch(() => {});
		await waitForAppReady(page, 8_000);
		const layoutIssues = await getLayoutIssues(page);
		await page.addScriptTag({ path: axeSourcePath });
		const result = await withTimeout(
			page.evaluate(async () => {
				return await globalThis.axe.run(document, {
					resultTypes: ["violations"],
					runOnly: {
						type: "tag",
						values: ["wcag2a", "wcag2aa"]
					}
				});
			}),
			axeTimeoutMs,
			`axe check for ${url} [${viewport.name}/${scheme}]`
		);
		return {
			url,
			scheme,
			viewport: viewport.name,
			violations: result.violations.filter(violation => violation.id !== "frame-tested"),
			layoutIssues,
			consoleErrors,
			pageErrors,
			failedRequests
		};
	}
	finally {
		await page.close().catch(() => {});
	}
}

async function analyzePageWithRetry(browser, route, scheme, viewport) {
	const attempts = 2;
	for (let attempt = 1; attempt <= attempts; attempt += 1) {
		try {
			return await analyzePage(browser, route, scheme, viewport);
		}
		catch (error) {
			if (
				(!isTransientFrameDetach(error) && !isTransientAppReadyTimeout(error))
				|| attempt === attempts
			) {
				throw error;
			}
			console.warn(
				`a11y retry: ${baseUrl}${route} [${viewport.name}/${scheme}] after transient page readiness error`
			);
		}
	}
}

async function warmFrontend(browser) {
	const page = await browser.newPage();
	try {
		await prepareAuditPage(page);
		page.setDefaultTimeout(30_000);
		await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
		await waitForAppReady(page);
		await page.waitForNetworkIdle({ idleTime: 500, timeout: 15_000 }).catch(() => {});
		await waitForAppReady(page, 8_000);
	}
	finally {
		await page.close();
	}
}

const frontendServer = createBuiltFrontendServer();
let browser;

try {
	const listener = await listenWithDefaultPortFallback(
		frontendServer,
		frontendPort,
		"a11y smoke"
	);
	baseUrl = listener.baseUrl;
	await waitForHttp(baseUrl);

	browser = await puppeteer.launch({
		executablePath: chromePath,
		headless: "new",
		args: ["--no-sandbox", "--disable-dev-shm-usage"]
	});
	await warmFrontend(browser);

	const failures = [];
	const scenarios = routes.flatMap(route =>
		viewports.flatMap(viewport =>
			colorSchemes.map(scheme => ({ route, scheme, viewport }))
		)
	);
	let nextScenarioIndex = 0;

	async function runScenarios() {
		while (nextScenarioIndex < scenarios.length) {
			const scenario = scenarios[nextScenarioIndex];
			nextScenarioIndex += 1;
			console.log(
				`a11y check: ${baseUrl}${scenario.route} [${scenario.viewport.name}/${scenario.scheme}]`
			);
			const result = await analyzePageWithRetry(
				browser,
				scenario.route,
				scenario.scheme,
				scenario.viewport
			);
			if (
				result.violations.length
				|| result.layoutIssues.length
				|| result.consoleErrors.length
				|| result.pageErrors.length
				|| result.failedRequests.length
			) {
				failures.push(result);
				continue;
			}
			console.log(
				`a11y ok: ${result.url} [${scenario.viewport.name}/${scenario.scheme}]`
			);
		}
	}

	await Promise.all(
		Array.from(
			{ length: Math.min(a11yConcurrency, scenarios.length) },
			() => runScenarios()
		)
	);

	if (failures.length) {
		for (const failure of failures) {
			console.error(`\nAccessibility issues for ${siteName} at ${failure.url} [${failure.viewport}/${failure.scheme}]`);
			for (const violation of failure.violations) {
				console.error(`- [${violation.impact ?? "unknown"}] ${violation.id}: ${violation.help}`);
				console.error(`  ${violation.helpUrl}`);
				for (const node of violation.nodes) {
					console.error(`  ${node.target.join(", ")}`);
				}
			}
			for (const issue of failure.layoutIssues) {
				console.error(`- [serious] ${issue.id}: ${issue.help}`);
				for (const node of issue.nodes) {
					console.error(`  ${node.target.join(", ")} ${node.html}`);
				}
			}
			for (const error of failure.consoleErrors) {
				console.error(`- [serious] console-error: ${error}`);
			}
			for (const error of failure.pageErrors) {
				console.error(`- [serious] page-error: ${error}`);
			}
			for (const request of failure.failedRequests) {
				console.error(`- [serious] same-origin-request-failed: ${request}`);
			}
		}
		process.exitCode = 1;
	}
}
finally {
	if (browser) await browser.close();
	await closeServer(frontendServer);
}
