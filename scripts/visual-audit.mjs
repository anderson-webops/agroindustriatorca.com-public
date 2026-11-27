#!/usr/bin/env node
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";
import {
	appShellRoutes,
	notFoundRoute,
	publicProductRoutes,
	publicStaticRoutes
} from "../front-end/sitemap-routes.mjs";
import {
	listenWithDefaultPortFallback,
	localUrl,
	readPortOption
} from "./lib/local-server-port.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const distRoot = resolve(projectRoot, "front-end/dist");
const distIndexPath = resolve(distRoot, "index.html");
const distNotFoundPath = resolve(distRoot, "404/index.html");
const frontendPort = readPortOption("VISUAL_AUDIT_FRONTEND_PORT", 3346);
let baseUrl = localUrl(frontendPort.port);
const outputRoot = process.env.VISUAL_AUDIT_OUT_DIR || resolve(tmpdir(), `torca-visual-audit-${Date.now()}`);
const screenshotRoot = resolve(outputRoot, "screens");
const browserLaunchTimeoutMs = Number.parseInt(
	process.env.VISUAL_AUDIT_BROWSER_TIMEOUT_MS || "60000",
	10
) || 60000;
const collectionRoutes = ["/products?collection=bars", "/products?collection=pantry", "/products?collection=gifts"];
const checkoutStateRoutes = ["/checkout/success?session_id=visual_audit_session"];
const routes = [
	...new Set([
		...publicStaticRoutes,
		...collectionRoutes,
		...publicProductRoutes,
		...appShellRoutes,
		notFoundRoute,
		...checkoutStateRoutes,
		"/does-not-exist"
	])
];
const colorSchemes = (process.env.VISUAL_AUDIT_COLOR_SCHEMES || "light,dark")
	.split(",")
	.map(scheme => scheme.trim())
	.filter(Boolean);
const viewportProfiles = {
	desktop: { width: 1440, height: 1050, deviceScaleFactor: 1 },
	mobile: {
		width: 390,
		height: 844,
		deviceScaleFactor: 2,
		isMobile: true
	}
};
const viewports = (process.env.VISUAL_AUDIT_VIEWPORTS || "desktop,mobile")
	.split(",")
	.map(viewport => viewport.trim())
	.filter(Boolean)
	.map(name => {
		const profile = viewportProfiles[name];
		if (!profile) {
			throw new Error(
				`Unsupported VISUAL_AUDIT_VIEWPORTS entry "${name}". Use desktop, mobile, or a comma-separated combination.`
			);
		}
		return { name, profile };
	});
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
		throw new Error("Missing front-end/dist/index.html. Run `npm run build` before `npm run visual:audit`.");
	}
}

function loadDefaultProducts() {
	const sourcePath = resolve(projectRoot, "front-end/src/data/defaultProducts.ts");
	const source = readFileSync(sourcePath, "utf8")
		.replace(/^import[^\n]+\n\n/, "")
		.replace("export const defaultProducts: Product[] =", "const defaultProducts =");

	return Function(`${source}\nreturn defaultProducts;`)();
}

const mockProducts = loadDefaultProducts();
const mockStoreConfig = {
	checkoutEnabled: true,
	currency: "USD",
	onlineOrderingEnabled: true,
	paymentProvider: "stripe",
	storeCountry: "EC",
	shippingCountries: ["EC", "US", "CA", "MX", "CO", "PE"],
	turnstile: { enabled: false, siteKey: null }
};
const mockQuote = {
	subtotal: 17.25,
	shippingAmount: 3,
	taxAmount: 0,
	totalAmount: 20.25,
	currency: "USD",
	shippingLabel: "Entrega local",
	taxLabel: "Incluido si aplica"
};
const mockCustomer = {
	id: "visual-audit-customer",
	name: "Cliente Torca",
	email: "cliente@example.com",
	phone: "+593995564101",
	city: "Quevedo",
	country: "EC",
	province: "Los Ríos",
	postalCode: "",
	address: "Ruta del cacao",
	preferredLocale: "es",
	emailVerifiedAt: "",
	authProviders: [],
	role: "customer"
};
const mockOrder = {
	id: "visual-audit-order",
	reference: "VISUAL-AUDIT",
	customer: {
		...mockCustomer,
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
	checkoutSessionId: "visual_audit_session",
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
	id: "visual-audit-admin",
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
		_id: "visual-audit-message",
		reference: "VISUAL-CONTACT",
		name: "Cliente Visual",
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

function sendJson(res, body, status = 200) {
	res.writeHead(status, {
		"access-control-allow-credentials": "true",
		"access-control-allow-headers": "authorization,content-type",
		"access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
		"access-control-allow-origin": baseUrl,
		"content-type": "application/json"
	});
	res.end(JSON.stringify(body));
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
	if (pathname.endsWith("/checkout/session")) {
		return {
			ok: true,
			checkoutUrl: `${baseUrl}/checkout/success?session_id=visual_audit_session`,
			quote: mockQuote,
			reference: "VISUAL-AUDIT",
			sessionId: "visual_audit_session"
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
	if (pathname.endsWith("/account/session") || pathname.endsWith("/account/me")) {
		return { authenticated: false, user: null };
	}
	if (pathname.includes("/account/password/forgot")) {
		return { ok: true, deliveryAvailable: false };
	}
	if (pathname.includes("/account/password/reset")) {
		return { ok: false, message: "Token inválido o vencido." };
	}
	if (pathname.includes("/account/verify-email/request")) {
		return { ok: true, deliveryAvailable: false };
	}
	if (pathname.includes("/account/verify-email/confirm")) {
		return { ok: false, message: "Token inválido o vencido." };
	}
	if (pathname.includes("/account/signup")) {
		return {
			ok: true,
			customer: mockCustomer,
			deliveryAvailable: false,
			verificationEmailSent: false
		};
	}
	if (pathname.includes("/account/login")) {
		return { ok: false, message: "Please verify your email before signing in." };
	}
	if (pathname.includes("/admin/login")) {
		return { ok: false, message: "Use server credentials." };
	}
	if (pathname.includes("/contact")) {
		return { ok: true, notificationSent: false, reference: "VISUAL-CONTACT" };
	}
	if (pathname.includes("/cart") || pathname.includes("/orders")) {
		return { ok: true, notificationSent: false, reference: "VISUAL-ORDER" };
	}

	return { ok: true };
}

function resolveStaticFile(requestPath) {
	let decodedPath;
	try {
		decodedPath = decodeURIComponent(requestPath);
	} catch {
		return null;
	}

	if (decodedPath.includes("\0")) return null;

	const normalizedPath = decodedPath === "/" ? "/index.html" : decodedPath.replace(/\/$/, "");
	const candidates = [
		resolve(distRoot, `.${normalizedPath}`),
		resolve(distRoot, `.${normalizedPath}/index.html`),
		!extname(normalizedPath) ? resolve(distRoot, `.${normalizedPath}.html`) : ""
	].filter(Boolean);

	for (const candidatePath of candidates) {
		const relativePath = relative(distRoot, candidatePath);
		if (relativePath.startsWith("..") || relativePath.startsWith("/")) {
			return null;
		}
		if (isFile(candidatePath)) {
			return {
				filePath: candidatePath,
				statusCode: 200
			};
		}
	}

	if (isFile(distNotFoundPath)) {
		return {
			filePath: distNotFoundPath,
			statusCode: 404
		};
	}

	return {
		filePath: distIndexPath,
		statusCode: 404
	};
}

function sendStaticFile(req, res, filePath, statusCode = 200) {
	const contentType = contentTypes[extname(filePath).toLowerCase()] || "application/octet-stream";
	const cacheControl = extname(filePath).toLowerCase() === ".html"
		? "no-store"
		: "public, max-age=31536000, immutable";

	res.writeHead(statusCode, {
		"cache-control": cacheControl,
		"content-type": contentType
	});

	if (req.method === "HEAD") {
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

		const staticResponse = resolveStaticFile(url.pathname);
		if (!staticResponse) {
			res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
			res.end("Not found");
			return;
		}

		sendStaticFile(req, res, staticResponse.filePath, staticResponse.statusCode);
	});
}

function closeServer(server) {
	return new Promise(resolveClose => server.close(resolveClose));
}

async function waitForHttp(url, timeoutMs = 45_000) {
	const start = Date.now();
	let lastError;
	while (Date.now() - start < timeoutMs) {
		try {
			const response = await fetch(url);
			if (response.ok) return;
			lastError = new Error(`${url} returned ${response.status}`);
		} catch (error) {
			lastError = error;
		}
		await new Promise(resolveWait => setTimeout(resolveWait, 400));
	}
	throw lastError || new Error(`Timed out waiting for ${url}`);
}

function safeName(value) {
	const normalized = value
		.replace(/^\/$/, "home")
		.replace(/^\//, "")
		.replace(/[/?=&]+/g, "-")
		.replace(/-$/g, "")
		.replace(/\//g, "__");

	return normalized || "home";
}

function sameOrigin(requestUrl) {
	try {
		return new URL(requestUrl).origin === baseUrl;
	} catch {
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
	} catch {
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

function expectedStatusForRoute(route) {
	return route === "/does-not-exist" ? 404 : 200;
}

function isExpectedNotFoundConsoleError(message, expectedStatus) {
	return (
		expectedStatus === 404 &&
		message === "Failed to load resource: the server responded with a status of 404 (Not Found)"
	);
}

function consoleErrorForReport(message) {
	const text = message.text();
	const resourceFailure = text.startsWith("Failed to load resource:");
	if (!resourceFailure) return text;

	const locationUrl = message.location()?.url || "";
	if (locationUrl && !sameOrigin(locationUrl)) return "";

	return locationUrl ? `${text} (${locationUrl})` : text;
}

async function waitForAppReady(page, timeoutMs = 20_000) {
	await page.waitForFunction(
		() => {
			const title = document.title?.trim() || "";
			const mainText = document.querySelector("main")?.textContent?.trim() || "";
			const hasViteOverlay = Boolean(document.querySelector("vite-error-overlay, [data-vite-error-overlay]"));
			return title.length > 0 && mainText.length > 80 && !document.querySelector("#nprogress") && !hasViteOverlay;
		},
		{ timeout: timeoutMs }
	);
}

async function getVisualDiagnostics(page) {
	return await page.evaluate(() => {
		const documentElement = document.documentElement;
		const overflowPx = Math.max(0, documentElement.scrollWidth - documentElement.clientWidth);
		const hasViteOverlay = Boolean(document.querySelector("vite-error-overlay, [data-vite-error-overlay]"));
		const mainTextLength = document.querySelector("main")?.textContent?.trim().length || 0;
		const overlapPairs = [
			["story-description", "story-cta"],
			["store-visit-description", "store-visit-cta"]
		];
		const overlaps = overlapPairs.flatMap(([firstTestId, secondTestId]) => {
			const firstElement = document.querySelector(`[data-test="${firstTestId}"]`);
			const secondElement = document.querySelector(`[data-test="${secondTestId}"]`);
			if (!firstElement || !secondElement) return [];

			const firstRect = firstElement.getBoundingClientRect();
			const secondRect = secondElement.getBoundingClientRect();
			const intersects =
				firstRect.left < secondRect.right &&
				firstRect.right > secondRect.left &&
				firstRect.top < secondRect.bottom &&
				firstRect.bottom > secondRect.top;

			return intersects ? [`${firstTestId} overlaps ${secondTestId}`] : [];
		});

		const overflowers = [...document.querySelectorAll("body *")]
			.map(element => {
				const rect = element.getBoundingClientRect();
				const styles = window.getComputedStyle(element);
				return {
					className: String(element.getAttribute("class") || "")
						.replace(/\s+/g, " ")
						.slice(0, 140),
					display: styles.display,
					position: styles.position,
					right: Math.round(rect.right),
					tag: element.tagName.toLowerCase(),
					text: element.textContent?.trim().replace(/\s+/g, " ").slice(0, 80) || "",
					width: Math.round(rect.width)
				};
			})
			.filter(
				item =>
					item.display !== "none" &&
					item.position !== "fixed" &&
					item.right > documentElement.clientWidth + 2 &&
					item.width > 20
			)
			.slice(0, 6);

		return {
			hasViteOverlay,
			mainTextLength,
			overlaps,
			overflowPx,
			overflowers,
			title: document.title
		};
	});
}

function seededCartItems() {
	return [
		{
			product: mockProducts[0],
			productId: mockProducts[0].id,
			quantity: 2
		},
		{
			product: mockProducts[2],
			productId: mockProducts[2].id,
			quantity: 1
		}
	];
}

function seededVisitListItems() {
	return seededCartItems();
}

async function scrollToPageBottom(page) {
	await page.evaluate(() => {
		window.scrollTo(0, document.documentElement.scrollHeight);
	});
	await page
		.waitForFunction(
			() =>
				window.scrollY + window.innerHeight >=
				document.documentElement.scrollHeight - 4,
			{ timeout: 8_000 }
		)
		.catch(() => {});
}

async function addProductToCartAndOpenCart(page) {
	await page.locator('[data-test="product-add-to-cart"]').click();
	await page.waitForFunction(
		() => {
			const rawCart = window.localStorage.getItem("torca-cart-v1");
			if (!rawCart) return false;
			const items = JSON.parse(rawCart);
			return items.some(
				item => item.productId === "barra-70" && item.quantity === 1
			);
		},
		{ timeout: 8_000 }
	);
	await page.locator('[data-test="product-go-cart"]').click();
	await page.waitForFunction(
		() =>
			window.location.pathname === "/cart" &&
			document.body.textContent?.includes("Barra de Chocolate 70% Cacao") &&
			document.querySelector('[data-test="cart-item-barra-70"]'),
		{ timeout: 8_000 }
	);
}

async function typeIntoField(page, selector, value) {
	await page.waitForSelector(selector, { timeout: 8_000, visible: true });
	await page.click(selector, { clickCount: 3 });
	await page.type(selector, value);
}

async function submitManualOrderRequest(page) {
	await typeIntoField(
		page,
		'[data-test="cart-customer-name"]',
		"Cliente Visual Audit"
	);
	await typeIntoField(
		page,
		'[data-test="cart-customer-email"]',
		"cliente.visual@example.com"
	);
	await typeIntoField(
		page,
		'[data-test="cart-customer-phone"]',
		"+593995564101"
	);
	await typeIntoField(page, '[data-test="cart-customer-city"]', "Quevedo");
	await typeIntoField(
		page,
		'[data-test="cart-customer-province"]',
		"Los Rios"
	);
	await typeIntoField(page, '[data-test="cart-customer-postal"]', "120501");
	await typeIntoField(
		page,
		'[data-test="cart-customer-address"]',
		"Ruta del cacao, Quevedo"
	);
	await typeIntoField(
		page,
		'[data-test="cart-order-note"]',
		"Pedido local de auditoria visual."
	);
	await page.locator('[data-test="cart-manual-submit"]').click();
	await page.waitForFunction(
		() =>
			document
				.querySelector('[data-test="cart-success"]')
				?.textContent?.includes("VISUAL-ORDER"),
		{ timeout: 8_000 }
	);
}

async function scrollToInvoiceQueue(page) {
	await page.waitForSelector('[data-test="admin-invoice-form"]', {
		timeout: 8_000,
		visible: true
	});
	await page.$eval('[data-test="admin-invoice-form"]', element => {
		element.scrollIntoView({ block: "center" });
	});
}

async function preparePage(page, viewport, scheme, state) {
	page.setDefaultTimeout(30_000);
	await page.setExtraHTTPHeaders(
		state.adminAuthenticated ? { "x-torca-audit-admin": "1" } : {}
	);
	await page.setViewport(viewport.profile);
	if (scheme === "dark" || scheme === "light") {
		await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
	}
	await page.evaluateOnNewDocument(
		(selectedScheme, selectedState) => {
			window.localStorage.setItem("vueuse-color-scheme", selectedScheme);
			if (selectedState.cartItems) {
				window.localStorage.setItem("torca-cart-v1", JSON.stringify(selectedState.cartItems));
			} else {
				window.localStorage.removeItem("torca-cart-v1");
			}
			if (selectedState.visitListItems) {
				window.localStorage.setItem(
					"torca-visit-list-v1",
					JSON.stringify(selectedState.visitListItems)
				);
			} else {
				window.localStorage.removeItem("torca-visit-list-v1");
			}
		},
		scheme,
		state
	);
}

async function captureScenario(browser, scenario) {
	const page = await browser.newPage();
	const consoleErrors = [];
	const failedRequests = [];
	const pageErrors = [];
	const url = `${baseUrl}${scenario.route}`;

	try {
		await prepareAuditPage(page);
		await preparePage(page, scenario.viewport, scenario.scheme, scenario.state || {});
		page.on("console", message => {
			if (message.type() !== "error") return;
			if (isExpectedNotFoundConsoleError(message.text(), scenario.expectedStatus)) return;
			const consoleError = consoleErrorForReport(message);
			if (consoleError) consoleErrors.push(consoleError);
		});
		page.on("pageerror", error => {
			pageErrors.push(error?.message || String(error));
		});
		page.on("requestfailed", request => {
			if (!sameOrigin(request.url())) return;
			failedRequests.push(`${request.method()} ${request.url()} ${request.failure()?.errorText || ""}`.trim());
		});

		const navigationResponse = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
		const navigationStatus = navigationResponse?.status() || 0;
		await waitForAppReady(page);
		await page.waitForNetworkIdle({ idleTime: 500, timeout: 8_000 }).catch(() => {});
		if (scenario.action) await scenario.action(page);
		await waitForAppReady(page, 8_000);

		const screenshotPath = resolve(
			screenshotRoot,
			`${scenario.index.toString().padStart(3, "0")}-${scenario.viewport.name}-${scenario.scheme}-${safeName(scenario.name || scenario.route)}.png`
		);
		await page.screenshot({ fullPage: false, path: screenshotPath });
		const diagnostics = await getVisualDiagnostics(page);
		return {
			...scenario,
			consoleErrors,
			diagnostics,
			failedRequests,
			navigationStatus,
			pageErrors,
			screenshotPath,
			url
		};
	} finally {
		await page.close();
	}
}

function buildScenarios() {
	let index = 1;
	const scenarios = [];
	for (const route of routes) {
		for (const viewport of viewports) {
			for (const scheme of colorSchemes) {
				scenarios.push({
					expectedStatus: expectedStatusForRoute(route),
					index: index++,
					route,
					scheme,
					viewport
				});
			}
		}
	}

	const mobileViewport = viewports.find(viewport => viewport.name === "mobile");
	const desktopViewport = viewports.find(viewport => viewport.name === "desktop");
	for (const viewport of viewports) {
		for (const scheme of colorSchemes) {
			scenarios.push({
				action: scrollToPageBottom,
				expectedStatus: 200,
				index: index++,
				name: "state-footer",
				route: "/",
				scheme,
				viewport
			});
		}
	}
	for (const viewport of viewports) {
		scenarios.push({
			action: addProductToCartAndOpenCart,
			expectedStatus: 200,
			index: index++,
			name: "state-add-to-cart",
			route: "/products/barra-70",
			scheme: "light",
			state: { cartItems: [] },
			viewport
		});
	}
	for (const viewport of viewports) {
		scenarios.push({
			expectedStatus: 200,
			index: index++,
			name: "state-visit-list-filled",
			route: "/visit-list",
			scheme: "light",
			state: { visitListItems: seededVisitListItems() },
			viewport
		});
	}
	for (const viewport of viewports) {
		scenarios.push({
			action: submitManualOrderRequest,
			expectedStatus: 200,
			index: index++,
			name: "state-manual-order-submit",
			route: "/cart",
			scheme: "light",
			state: { cartItems: seededCartItems() },
			viewport
		});
	}
	for (const viewport of viewports) {
		scenarios.push({
			action: scrollToInvoiceQueue,
			expectedStatus: 200,
			index: index++,
			name: "state-admin-invoice-queue",
			route: "/admin?audit_admin=1",
			scheme: "light",
			state: { adminAuthenticated: true },
			viewport
		});
	}
	if (mobileViewport) {
		scenarios.push({
			action: async page => {
				await page.locator('button[aria-label*="menú" i], button[aria-label*="menu" i]').click();
				await page
					.waitForFunction(() => document.querySelector("nav")?.textContent?.includes("Colección"), {
						timeout: 8_000
					})
					.catch(() => {});
			},
			index: index++,
			expectedStatus: 200,
			name: "state-mobile-menu",
			route: "/",
			scheme: "light",
			viewport: mobileViewport
		});
		scenarios.push({
			expectedStatus: 200,
			index: index++,
			name: "state-cart-filled",
			route: "/cart",
			scheme: "light",
			state: { cartItems: seededCartItems() },
			viewport: mobileViewport
		});
	}
	if (desktopViewport) {
		scenarios.push({
			action: async page => {
				await page.locator('button[aria-label*="idioma" i], button[aria-label*="language" i]').click();
				await page
					.waitForFunction(() => document.body.textContent?.includes("English"), { timeout: 8_000 })
					.catch(() => {});
			},
			index: index++,
			expectedStatus: 200,
			name: "state-language-menu",
			route: "/",
			scheme: "light",
			viewport: desktopViewport
		});
	}

	return scenarios;
}

function writeGallery(results) {
	const rows = results.map(result => {
		const relativeScreenshot = relative(outputRoot, result.screenshotPath);
		return [
			"<article>",
			`<h2>${result.viewport.name} / ${result.scheme} / ${result.name || result.route}</h2>`,
			`<p><code>${result.url}</code></p>`,
			`<img alt="${result.viewport.name} ${result.scheme} ${result.name || result.route}" src="${relativeScreenshot}">`,
			"</article>"
		].join("\n");
	});

	writeFileSync(
		resolve(outputRoot, "index.html"),
		[
			"<!doctype html>",
			'<html lang="en">',
			"<head>",
			'<meta charset="utf-8">',
			'<meta name="viewport" content="width=device-width, initial-scale=1">',
			"<title>Torca Visual Audit</title>",
			"<style>",
			"body{margin:0;background:#f6ecdd;color:#1f130b;font-family:Arial,sans-serif}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:24px;padding:24px}article{background:#fffaf4;border:1px solid rgba(73,46,28,.14);border-radius:18px;padding:14px;box-shadow:0 18px 34px rgba(70,45,30,.12)}img{display:block;width:100%;height:auto;border-radius:10px}h1{padding:24px 24px 0;margin:0}h2{font-size:14px;margin:0 0 8px;text-transform:uppercase;letter-spacing:.12em}p{font-size:12px;overflow-wrap:anywhere}",
			"</style>",
			"</head>",
			"<body>",
			"<h1>Torca Visual Audit</h1>",
			"<main>",
			...rows,
			"</main>",
			"</body>",
			"</html>"
		].join("\n")
	);
}

function hasFailures(result) {
	const expectedStatus = result.expectedStatus || 200;

	return (
		result.navigationStatus !== expectedStatus ||
		result.consoleErrors.length > 0 ||
		result.failedRequests.length > 0 ||
		result.pageErrors.length > 0 ||
		result.diagnostics.hasViteOverlay ||
		result.diagnostics.mainTextLength < 80 ||
		result.diagnostics.overlaps.length > 0 ||
		result.diagnostics.overflowPx > 1
	);
}

function reportFailure(result) {
	console.error(`\nVisual audit issues for ${result.url} [${result.viewport.name}/${result.scheme}]`);
	if (result.navigationStatus !== (result.expectedStatus || 200)) {
		console.error(
			`- expected HTTP ${result.expectedStatus || 200}, received ${result.navigationStatus}`
		);
	}
	if (result.diagnostics.hasViteOverlay) console.error("- framework overlay detected");
	if (result.diagnostics.mainTextLength < 80) {
		console.error(
			`- page appears blank or under-rendered (${result.diagnostics.mainTextLength} main text characters)`
		);
	}
	for (const overlap of result.diagnostics.overlaps) {
		console.error(`- overlapping elements: ${overlap}`);
	}
	if (result.diagnostics.overflowPx > 1) {
		console.error(`- horizontal overflow: ${result.diagnostics.overflowPx}px`);
		for (const overflower of result.diagnostics.overflowers) {
			console.error(`  ${overflower.tag} right=${overflower.right} width=${overflower.width} ${overflower.text}`);
		}
	}
	for (const error of result.consoleErrors) {
		console.error(`- console-error: ${error}`);
	}
	for (const error of result.pageErrors) {
		console.error(`- page-error: ${error}`);
	}
	for (const request of result.failedRequests) {
		console.error(`- same-origin-request-failed: ${request}`);
	}
}

const frontendServer = createBuiltFrontendServer();
let browser;

try {
	mkdirSync(screenshotRoot, { recursive: true });
	const listener = await listenWithDefaultPortFallback(
		frontendServer,
		frontendPort,
		"visual audit"
	);
	baseUrl = listener.baseUrl;
	await waitForHttp(baseUrl);

	browser = await puppeteer.launch({
		args: ["--no-sandbox", "--disable-dev-shm-usage"],
		executablePath: chromePath,
		headless: "new",
		timeout: browserLaunchTimeoutMs
	});

	const results = [];
	const failures = [];
	for (const scenario of buildScenarios()) {
		const result = await captureScenario(browser, scenario);
		results.push(result);
		if (hasFailures(result)) {
			failures.push(result);
			continue;
		}
		console.log(`visual ok: ${result.url} [${result.viewport.name}/${result.scheme}]`);
	}

	const serializableResults = results.map(result => ({
		consoleErrors: result.consoleErrors,
		diagnostics: result.diagnostics,
		expectedStatus: result.expectedStatus || 200,
		failedRequests: result.failedRequests,
		name: result.name || result.route,
		navigationStatus: result.navigationStatus,
		pageErrors: result.pageErrors,
		route: result.route,
		scheme: result.scheme,
		screenshotPath: result.screenshotPath,
		url: result.url,
		viewport: result.viewport.name
	}));
	writeFileSync(resolve(outputRoot, "manifest.json"), `${JSON.stringify(serializableResults, null, 2)}\n`);
	writeGallery(results);

	if (failures.length) {
		for (const failure of failures) reportFailure(failure);
		console.error(`\nVisual audit screenshots: ${outputRoot}`);
		process.exitCode = 1;
	} else {
		console.log(`Visual audit passed for ${results.length} screenshots.`);
		console.log(`Visual audit screenshots: ${outputRoot}`);
	}
} finally {
	if (browser) await browser.close();
	await closeServer(frontendServer);
}
