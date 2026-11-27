#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
	existsSync,
	mkdtempSync,
	rmSync
} from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const projectRoot = path.resolve(
	process.env.TORCA_SECURITY_SMOKE_ARTIFACT_ROOT
	|| path.resolve(import.meta.dirname, "..")
);
const mongoose = createRequire(path.join(projectRoot, "package.json"))("mongoose");
const serverPath = path.resolve(projectRoot, "back-end/dist/server.js");
const publicOrigin = "https://security-smoke.agroindustriatorca.test";
const databaseName = `torca_security_smoke_${process.pid}_${Date.now()}`;
const childOutputLimit = 24000;
const children = [];
let temporaryMongoDirectory;
let databaseConnected = false;

async function importBackendModule(relativePath) {
	return import(pathToFileURL(path.resolve(projectRoot, "back-end/dist", relativePath)).href);
}

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

function delay(milliseconds) {
	return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function reservePort() {
	const server = net.createServer();
	await new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	const address = server.address();
	const port = typeof address === "object" && address ? address.port : 0;
	await new Promise((resolve, reject) => {
		server.close(error => (error ? reject(error) : resolve()));
	});
	assert(port > 0, "Unable to reserve a local test port");
	return port;
}

function databaseUri(baseUri) {
	const uri = new URL(baseUri);
	uri.pathname = `/${databaseName}`;
	return uri.toString();
}

function resolveMongodBinary() {
	const configured = process.env.MONGOD_BIN?.trim();
	if (configured) {
		assert(existsSync(configured), `MONGOD_BIN does not exist: ${configured}`);
		return configured;
	}

	try {
		return execFileSync("/usr/bin/which", ["mongod"], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"]
		}).trim();
	}
	catch {
		throw new Error(
			"mongod is required unless TORCA_SECURITY_SMOKE_MONGODB_URI is set"
		);
	}
}

function captureChild(child, label) {
	let output = "";
	const append = chunk => {
		output = `${output}${chunk.toString()}`.slice(-childOutputLimit);
	};
	child.stdout?.on("data", append);
	child.stderr?.on("data", append);
	child._torcaLabel = label;
	child._torcaOutput = () => output;
	children.push(child);
	return child;
}

async function waitForTcp(port, child, timeoutMs = 15000) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (child.exitCode !== null) {
			throw new Error(
				`${child._torcaLabel} exited early:\n${child._torcaOutput()}`
			);
		}

		const reachable = await new Promise(resolve => {
			const socket = net.connect(port, "127.0.0.1");
			socket.setTimeout(500);
			socket.once("connect", () => {
				socket.destroy();
				resolve(true);
			});
			socket.once("error", () => resolve(false));
			socket.once("timeout", () => {
				socket.destroy();
				resolve(false);
			});
		});
		if (reachable) return;
		await delay(100);
	}
	throw new Error(`Timed out waiting for ${child._torcaLabel}`);
}

async function startMongo() {
	const configuredUri
		= process.env.TORCA_SECURITY_SMOKE_MONGODB_URI?.trim();
	if (configuredUri) {
		return databaseUri(configuredUri);
	}

	const port = await reservePort();
	temporaryMongoDirectory = mkdtempSync(
		path.join(os.tmpdir(), "torca-security-mongo-")
	);
	const child = captureChild(
		spawn(
			resolveMongodBinary(),
			[
				"--bind_ip",
				"127.0.0.1",
				"--dbpath",
				temporaryMongoDirectory,
				"--nounixsocket",
				"--port",
				String(port),
				"--quiet"
			],
			{
				cwd: projectRoot,
				stdio: ["ignore", "pipe", "pipe"]
			}
		),
		"temporary MongoDB"
	);
	await waitForTcp(port, child);
	return `mongodb://127.0.0.1:${port}/${databaseName}`;
}

async function waitForApi(baseUrl, child, timeoutMs = 20000) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (child.exitCode !== null) {
			throw new Error(
				`Backend exited early:\n${child._torcaOutput()}`
			);
		}
		try {
			const response = await fetch(`${baseUrl}/api/healthz`, {
				headers: { "x-forwarded-proto": "https" },
				signal: AbortSignal.timeout(1000)
			});
			if (response.ok) return;
		}
		catch {
			// The process is still starting.
		}
		await delay(100);
	}
	throw new Error(`Timed out waiting for backend:\n${child._torcaOutput()}`);
}

function createJar() {
	return {
		cookie: "",
		csrfToken: "",
		lastSetCookies: []
	};
}

function updateJar(response, jar) {
	if (!jar) return;
	const setCookies
		= response.headers.getSetCookie?.()
			|| (response.headers.get("set-cookie")
				? [response.headers.get("set-cookie")]
				: []);
	jar.lastSetCookies = setCookies.filter(Boolean);
	for (const setCookie of jar.lastSetCookies) {
		const cookie = setCookie.split(";")[0];
		if (cookie.includes("=")) jar.cookie = cookie;
	}
	const csrfToken = response.headers.get("x-csrf-token");
	if (csrfToken) jar.csrfToken = csrfToken;
}

async function apiRequest(
	baseUrl,
	requestPath,
	{
		body,
		jar,
		method = "GET",
		security = "automatic"
	} = {}
) {
	const headers = new Headers({
		accept: "application/json",
		"user-agent": "torca-backend-security-smoke/1.0",
		"x-forwarded-proto": "https"
	});
	if (jar?.cookie) headers.set("cookie", jar.cookie);
	if (body !== undefined) headers.set("content-type", "application/json");

	const unsafe = !["GET", "HEAD", "OPTIONS"].includes(method);
	if (unsafe && security === "automatic") {
		headers.set("origin", publicOrigin);
		headers.set("x-csrf-token", jar?.csrfToken || "");
	}
	else if (security === "hostile") {
		headers.set("origin", "https://attacker.example");
		headers.set("x-csrf-token", jar?.csrfToken || "");
	}

	const response = await fetch(`${baseUrl}${requestPath}`, {
		body: body === undefined ? undefined : JSON.stringify(body),
		headers,
		method,
		redirect: "manual",
		signal: AbortSignal.timeout(10000)
	});
	updateJar(response, jar);
	const text = await response.text();
	let data;
	try {
		data = text ? JSON.parse(text) : undefined;
	}
	catch {
		data = undefined;
	}
	return { data, response, text };
}

function expectStatus(result, status, label) {
	assert(
		result.response.status === status,
		`${label} returned ${result.response.status}, expected ${status}: ${result.text}`
	);
}

async function loadCsrf(baseUrl, jar) {
	const result = await apiRequest(baseUrl, "/api/security/csrf", { jar });
	expectStatus(result, 200, "CSRF bootstrap");
	assert(jar.csrfToken.length >= 32, "CSRF token was not returned");
	assert(!jar.cookie, "Anonymous CSRF bootstrap must not persist a session");
}

async function terminateChild(child) {
	if (child.exitCode !== null || child.signalCode) return;
	child.kill("SIGTERM");
	await Promise.race([
		once(child, "exit"),
		delay(5000)
	]);
	if (child.exitCode === null && !child.signalCode) {
		child.kill("SIGKILL");
		await once(child, "exit");
	}
}

async function cleanup() {
	for (const child of children.filter(
		child => child._torcaLabel === "backend"
	)) {
		await terminateChild(child);
	}

	if (databaseConnected) {
		try {
			await mongoose.connection.dropDatabase();
		}
		finally {
			await mongoose.disconnect();
			databaseConnected = false;
		}
	}

	for (const child of [...children].reverse().filter(
		child => child._torcaLabel !== "backend"
	)) {
		await terminateChild(child);
	}

	if (
		temporaryMongoDirectory
		&& temporaryMongoDirectory.startsWith(os.tmpdir())
		&& path.basename(temporaryMongoDirectory).startsWith(
			"torca-security-mongo-"
		)
	) {
		rmSync(temporaryMongoDirectory, { force: true, recursive: true });
	}
}

async function main() {
	assert(existsSync(serverPath), "Missing built backend; run npm run build first");
	const mongoUri = await startMongo();
	const port = await reservePort();
	const baseUrl = `http://127.0.0.1:${port}`;
	const backend = captureChild(
		spawn(process.execPath, [serverPath], {
			cwd: projectRoot,
			env: {
				...process.env,
				ACCOUNT_EMAIL_VERIFICATION_ENFORCED: "true",
				API_ALLOWED_ORIGINS: publicOrigin,
				BACKEND_PUBLIC_URL: publicOrigin,
				CROSS_SITE: "false",
				FRONTEND_PUBLIC_URL: publicOrigin,
				HOST: "127.0.0.1",
				MONGODB_ALLOW_INSECURE_LOCALHOST: "true",
				MONGODB_URI: mongoUri,
				NODE_ENV: "production",
				ONLINE_ORDERING_ENABLED: "true",
				PORT: String(port),
				SEED_DEFAULT_PRODUCTS: "true",
				SERVE_FRONTEND: "false",
				SESSION_SECRETS:
					"torca-security-smoke-current-session-secret-2026,"
					+ "torca-security-smoke-previous-session-secret-2025",
				TRUST_PROXY_HOPS: "1"
			},
			stdio: ["ignore", "pipe", "pipe"]
		}),
		"backend"
	);
	await waitForApi(baseUrl, backend);

	const guestJar = createJar();
	await loadCsrf(baseUrl, guestJar);
	const productsResult = await apiRequest(baseUrl, "/api/products");
	expectStatus(productsResult, 200, "product catalog");
	assert(
		Array.isArray(productsResult.data) && productsResult.data.length > 0,
		"Seeded product catalog is empty"
	);
	const product = productsResult.data[0];
	const victimEmail = "security-smoke-victim@example.test";
	const orderPayload = {
		customer: {
			name: "Security Smoke Guest",
			email: victimEmail,
			phone: "+1 404 555 0100",
			city: "Quevedo",
			country: "EC",
			billingName: "Security Smoke Victim",
			billingDocumentType: "passport",
			billingDocumentNumber: "SECURITY-SMOKE-ONLY",
			deliveryMethod: "pickup"
		},
		items: [
			{
				productId: product.slug || product.id,
				quantity: 1
			}
		],
		locale: "en",
		note: "Backend security integration check"
	};
	const guestOrder = await apiRequest(baseUrl, "/api/cart", {
		body: orderPayload,
		jar: guestJar,
		method: "POST"
	});
	expectStatus(guestOrder, 201, "guest order");

	const customerJar = createJar();
	await loadCsrf(baseUrl, customerJar);
	const signupPayload = {
		name: "Security Smoke Customer",
		email: victimEmail,
		password: "SecuritySmokePassphrase!2026",
		country: "EC",
		locale: "en"
	};
	const missingCsrf = await apiRequest(baseUrl, "/api/account/signup", {
		body: {
			...signupPayload,
			email: "missing-csrf@example.test"
		},
		jar: customerJar,
		method: "POST",
		security: "none"
	});
	expectStatus(missingCsrf, 403, "signup without CSRF");
	assert(
		missingCsrf.data?.code === "CSRF_ORIGIN_INVALID",
		"Missing-origin mutation was not rejected as CSRF"
	);
	const hostileOrigin = await apiRequest(baseUrl, "/api/account/signup", {
		body: {
			...signupPayload,
			email: "hostile-origin@example.test"
		},
		jar: customerJar,
		method: "POST",
		security: "hostile"
	});
	expectStatus(hostileOrigin, 403, "signup from hostile origin");
	assert(
		hostileOrigin.data?.code === "ORIGIN_NOT_ALLOWED",
		"Hostile origin was not rejected by CORS"
	);

	const preSignupCookie = customerJar.cookie;
	const signup = await apiRequest(baseUrl, "/api/account/signup", {
		body: signupPayload,
		jar: customerJar,
		method: "POST"
	});
	expectStatus(signup, 201, "customer signup");
	assert(
		signup.data?.authenticated === false,
		"Unverified signup must not receive an authorized customer session"
	);
	assert(
		customerJar.cookie !== preSignupCookie,
		"Signup must rotate the anonymous session identifier"
	);
	assert(
		customerJar.cookie.startsWith("__Host-torca.sid="),
		"Production session cookie must use __Host-"
	);
	const signupCookieAttributes
		= customerJar.lastSetCookies.join(";").toLowerCase();
	assert(signupCookieAttributes.includes("httponly"), "Session cookie must be HttpOnly");
	assert(signupCookieAttributes.includes("secure"), "Session cookie must be Secure");
	assert(
		signupCookieAttributes.includes("samesite=lax"),
		"Session cookie must default to SameSite=Lax"
	);
	assert(
		!customerJar.cookie.includes(victimEmail),
		"Session cookie must not contain account data"
	);

	const unverifiedOrders = await apiRequest(
		baseUrl,
		"/api/account/orders",
		{ jar: customerJar }
	);
	expectStatus(unverifiedOrders, 403, "unverified account orders");
	assert(
		unverifiedOrders.data?.code === "EMAIL_VERIFICATION_REQUIRED",
		"Unverified account access must use the bounded verification error"
	);

	await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
	databaseConnected = true;
	const { Customer } = await importBackendModule(
		"models/schemas/Customer.js"
	);
	const { OrderRequest } = await importBackendModule(
		"models/schemas/OrderRequest.js"
	);
	const { Product } = await importBackendModule(
		"models/schemas/Product.js"
	);
	const { InventoryAdjustment } = await importBackendModule(
		"models/schemas/InventoryAdjustment.js"
	);
	const {
		markOrderPaidWithInventory,
		releaseInventoryForOrder,
		reserveInventoryForOrder
	} = await importBackendModule(
		"services/inventoryReservations.js"
	);
	const {
		createAdmin,
		resetAdminPassword,
		setAdminActive
	} = await importBackendModule("services/adminManagement.js");
	const { AdminAuditEvent } = await importBackendModule(
		"models/schemas/AdminAuditEvent.js"
	);

	const inventoryProduct = await Product.create({
		slug: `security-inventory-${process.pid}`,
		sku: `SECURITY-INVENTORY-${process.pid}`,
		name: { es: "Inventario de prueba", en: "Security inventory" },
		shortDescription: { es: "Prueba", en: "Test" },
		description: { es: "Prueba de concurrencia", en: "Concurrency test" },
		price: 1,
		currency: "USD",
		weight: "1 g",
		collectionKey: "bars",
		status: "active",
		trackInventory: true,
		inventoryQuantity: 1,
		allowBackorder: false
	});
	const createInventoryOrder = async suffix => OrderRequest.create({
		reference: `TOR-SECURITY-INVENTORY-${process.pid}-${suffix}`,
		customer: {
			name: "Inventory Security Test",
			email: `inventory-${suffix}@example.test`,
			phone: "+1 404 555 0100",
			city: "Quevedo",
			country: "EC",
			deliveryMethod: "pickup"
		},
		items: [{
			productId: inventoryProduct.slug,
			sku: inventoryProduct.sku,
			name: "Security inventory",
			quantity: 1,
			unitPrice: 1,
			lineTotal: 1,
			weight: "1 g"
		}],
		subtotal: 1,
		shippingAmount: 0,
		taxAmount: 0,
		totalAmount: 1,
		currency: "USD",
		locale: "en",
		status: "new",
		paymentStatus: "pending_review",
		fulfillmentStatus: "pending",
		checkoutMode: "manual",
		paymentProvider: "manual"
	});
	const competingOrders = await Promise.all([
		createInventoryOrder("a"),
		createInventoryOrder("b")
	]);
	const competingReservations = await Promise.allSettled(
		competingOrders.map(orderRecord => reserveInventoryForOrder(orderRecord))
	);
	assert(
		competingReservations.filter(result => result.status === "fulfilled").length === 1,
		"Concurrent checkout reservations must have exactly one winner"
	);
	const reservedProduct = await Product.findById(inventoryProduct._id)
		.select("+inventoryReservations");
	assert(
		reservedProduct?.inventoryQuantity === 0
		&& reservedProduct.inventoryReservations.length === 1,
		"Concurrent reservations oversold or duplicated product inventory"
	);
	const winningIndex = competingReservations.findIndex(
		result => result.status === "fulfilled"
	);
	await releaseInventoryForOrder(competingOrders[winningIndex]);
	const releasedProduct = await Product.findById(inventoryProduct._id)
		.select("+inventoryReservations");
	assert(
		releasedProduct?.inventoryQuantity === 1
		&& releasedProduct.inventoryReservations.length === 0,
		"Reservation release did not restore inventory exactly once"
	);
	const paidInventoryOrder = await createInventoryOrder("paid");
	await OrderRequest.collection.updateOne(
		{ _id: paidInventoryOrder._id },
		{ $unset: { inventoryReservationStatus: "" } }
	);
	await markOrderPaidWithInventory(paidInventoryOrder);
	await markOrderPaidWithInventory(paidInventoryOrder);
	const committedProduct = await Product.findById(inventoryProduct._id)
		.select("+inventoryReservations");
	assert(
		committedProduct?.inventoryQuantity === 0
		&& committedProduct.inventoryReservations.length === 0,
		"Paid-order retry changed committed inventory more than once"
	);
	assert(
		await InventoryAdjustment.countDocuments({
			orderId: paidInventoryOrder._id,
			productId: inventoryProduct._id,
			status: "committed"
		}) === 1,
		"Committed inventory did not produce one durable ledger record"
	);

	const customer = await Customer.findOne({ email: victimEmail });
	assert(customer, "Signed-up customer was not persisted");
	const verificationToken = "security-smoke-email-verification-token";
	customer.emailVerificationTokenHash = createHash("sha256")
		.update(verificationToken)
		.digest("hex");
	customer.emailVerificationExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
	await customer.save();
	const confirmVerification = await apiRequest(
		baseUrl,
		"/api/account/verify-email/confirm",
		{
			body: { token: verificationToken },
			jar: customerJar,
			method: "POST"
		}
	);
	expectStatus(confirmVerification, 200, "customer email verification");

	const verifiedOrders = await apiRequest(
		baseUrl,
		"/api/account/orders",
		{ jar: customerJar }
	);
	expectStatus(verifiedOrders, 200, "verified account orders");
	assert(
		verifiedOrders.data.orders.length === 1,
		"Verified owner did not claim the matching guest order"
	);

	const profileEscalation = await apiRequest(baseUrl, "/api/account/me", {
		body: {
			name: "Security Smoke Customer",
			country: "EC",
			preferredLocale: "en",
			role: "admin"
		},
		jar: customerJar,
		method: "PATCH"
	});
	expectStatus(profileEscalation, 400, "customer role escalation");

	const customerAdminAttempt = await apiRequest(
		baseUrl,
		"/api/admin/products",
		{ jar: customerJar }
	);
	expectStatus(customerAdminAttempt, 401, "customer admin access");

	const order = await OrderRequest.findOne({
		reference: guestOrder.data.reference
	});
	assert(order, "Guest order was not persisted");
	order.checkoutSessionId = "cs_test_torca_security_smoke_2026";
	order.checkoutStatusToken = "a".repeat(48);
	order.checkoutUrl = "https://checkout.example/sensitive";
	order.paymentIntentId = "pi_sensitive_security_smoke";
	await order.save();

	const checkoutStatus = await apiRequest(
		baseUrl,
		`/api/checkout/session-status?session_id=${"a".repeat(48)}`
	);
	expectStatus(checkoutStatus, 200, "checkout status");
	assert(
		Object.keys(checkoutStatus.data.order).sort().join(",")
			=== "fulfillmentStatus,paymentStatus,reference",
		"Checkout status exposed fields beyond the bounded public contract"
	);
	assert(
		!checkoutStatus.text.includes(victimEmail)
			&& !checkoutStatus.text.includes("checkoutUrl")
			&& !checkoutStatus.text.includes("paymentIntentId"),
		"Checkout status exposed customer or provider secrets"
	);

	await Customer.updateOne(
		{ _id: customer._id },
		{ $inc: { authVersion: 1 } }
	);
	const revokedCustomer = await apiRequest(baseUrl, "/api/account/me", {
		jar: customerJar
	});
	expectStatus(revokedCustomer, 401, "revoked customer session");

	const preLoginCookie = customerJar.cookie;
	const relogin = await apiRequest(baseUrl, "/api/account/login", {
		body: {
			email: victimEmail,
			password: signupPayload.password
		},
		jar: customerJar,
		method: "POST"
	});
	expectStatus(relogin, 200, "customer relogin");
	assert(
		customerJar.cookie !== preLoginCookie,
		"Login must rotate the previous session identifier"
	);

	const primaryAdminEmail = "primary-admin@example.test";
	const backupAdminEmail = "backup-admin@example.test";
	const primaryPassword = "PrimaryAdminSecurity!2026";
	await createAdmin({
		name: "Primary Security Admin",
		email: primaryAdminEmail,
		password: primaryPassword
	});
	let finalAdminGuarded = false;
	try {
		await setAdminActive(primaryAdminEmail, false);
	}
	catch (error) {
		finalAdminGuarded = String(error).includes("final active admin");
	}
	assert(finalAdminGuarded, "The final active admin could be disabled");
	await createAdmin({
		name: "Backup Security Admin",
		email: backupAdminEmail,
		password: "BackupAdminSecurity!2026"
	});

	const adminJar = createJar();
	await loadCsrf(baseUrl, adminJar);
	const preAdminCookie = adminJar.cookie;
	const adminLogin = await apiRequest(baseUrl, "/api/admin/login", {
		body: {
			email: primaryAdminEmail,
			password: primaryPassword
		},
		jar: adminJar,
		method: "POST"
	});
	expectStatus(adminLogin, 200, "admin login");
	assert(
		adminJar.cookie !== preAdminCookie,
		"Admin login must rotate the anonymous session identifier"
	);

	const forbiddenPaymentMutation = await apiRequest(
		baseUrl,
		`/api/admin/orders/${order.id}`,
		{
			body: { paymentStatus: "paid" },
			jar: adminJar,
			method: "PATCH"
		}
	);
	expectStatus(
		forbiddenPaymentMutation,
		400,
		"direct payment-status mutation"
	);

	const unpaidFulfillment = await apiRequest(
		baseUrl,
		`/api/admin/orders/${order.id}`,
		{
			body: {
				fulfillmentStatus: "fulfilled",
				status: "fulfilled"
			},
			jar: adminJar,
			method: "PATCH"
		}
	);
	expectStatus(unpaidFulfillment, 409, "unpaid fulfillment");

	const unpaidInvoice = await apiRequest(
		baseUrl,
		`/api/admin/orders/${order.id}/invoice`,
		{
			body: {
				invoiceAuthorization: "1234567890123456789012345678901234567890123456789",
				invoiceNumber: "001-001-000000001"
			},
			jar: adminJar,
			method: "POST"
		}
	);
	expectStatus(unpaidInvoice, 409, "unpaid invoice recording");

	const markPaid = await apiRequest(
		baseUrl,
		`/api/admin/orders/${order.id}/mark-paid`,
		{
			body: {},
			jar: adminJar,
			method: "POST"
		}
	);
	expectStatus(markPaid, 200, "manual payment confirmation");
	assert(
		markPaid.data.order.paymentStatus === "paid",
		"Manual payment confirmation did not persist"
	);
	assert(
		markPaid.data.order.invoiceStatus === "pending",
		"Paid order did not enter the invoice queue"
	);

	const recordInvoice = await apiRequest(
		baseUrl,
		`/api/admin/orders/${order.id}/invoice`,
		{
			body: {
				invoiceAuthorization: "1234567890123456789012345678901234567890123456789",
				invoiceNumber: "001-001-000000001"
			},
			jar: adminJar,
			method: "POST"
		}
	);
	expectStatus(recordInvoice, 200, "invoice recording");
	assert(
		recordInvoice.data.order.invoiceStatus === "issued",
		"Issued invoice state did not persist"
	);
	const retryInvoice = await apiRequest(
		baseUrl,
		`/api/admin/orders/${order.id}/invoice`,
		{
			body: {
				invoiceAuthorization: "1234567890123456789012345678901234567890123456789",
				invoiceNumber: "001-001-000000001"
			},
			jar: adminJar,
			method: "POST"
		}
	);
	expectStatus(retryInvoice, 200, "idempotent invoice retry");
	const replaceInvoice = await apiRequest(
		baseUrl,
		`/api/admin/orders/${order.id}/invoice`,
		{
			body: {
				invoiceAuthorization: "1234567890123456789012345678901234567890123456789",
				invoiceNumber: "001-001-000000002"
			},
			jar: adminJar,
			method: "POST"
		}
	);
	expectStatus(replaceInvoice, 409, "issued invoice replacement");

	const fulfillPaid = await apiRequest(
		baseUrl,
		`/api/admin/orders/${order.id}`,
		{
			body: {
				fulfillmentStatus: "fulfilled",
				status: "fulfilled"
			},
			jar: adminJar,
			method: "PATCH"
		}
	);
	expectStatus(fulfillPaid, 200, "paid fulfillment");

	assert(
		await AdminAuditEvent.countDocuments({
			action: {
				$in: [
					"admin.login",
					"order.invoice-recorded",
					"order.mark-paid",
					"order.update",
					"operator.create"
				]
			}
		}) >= 5,
		"Admin and operator actions were not audit logged"
	);

	await setAdminActive(primaryAdminEmail, false);
	const revokedAdmin = await apiRequest(baseUrl, "/api/admin/me", {
		jar: adminJar
	});
	expectStatus(revokedAdmin, 401, "disabled admin session");

	await setAdminActive(primaryAdminEmail, true);
	const replacementPassword = "ReplacementAdminSecurity!2026";
	await resetAdminPassword(primaryAdminEmail, replacementPassword);
	const oldPassword = await apiRequest(baseUrl, "/api/admin/login", {
		body: {
			email: primaryAdminEmail,
			password: primaryPassword
		},
		jar: adminJar,
		method: "POST"
	});
	expectStatus(oldPassword, 401, "old admin password");
	const newPassword = await apiRequest(baseUrl, "/api/admin/login", {
		body: {
			email: primaryAdminEmail,
			password: replacementPassword
		},
		jar: adminJar,
		method: "POST"
	});
	expectStatus(newPassword, 200, "reset admin password");

	const rawSession = await mongoose.connection
		.collection("sessions")
		.findOne({});
	assert(rawSession, "Server-side session was not persisted");
	const rawSessionText = JSON.stringify(rawSession);
	assert(
		!rawSessionText.includes(victimEmail)
			&& !rawSessionText.includes(primaryAdminEmail)
			&& !rawSessionText.includes("csrfToken"),
		"Server-side session data is not encrypted at rest"
	);

	console.log(
		"Backend security smoke passed: stateless CSRF bootstrap, session rotation "
		+ "and revocation, verified guest-order ownership, atomic inventory, "
		+ "bounded checkout status, role isolation, "
		+ "operator safeguards, payment and invoice workflows, and audit logging."
	);
}

try {
	await main();
}
catch (error) {
	console.error(error instanceof Error ? error.message : error);
	for (const child of children) {
		const output = child._torcaOutput?.();
		if (output) {
			console.error(`\n${child._torcaLabel} output:\n${output}`);
		}
	}
	process.exitCode = 1;
}
finally {
	await cleanup();
}
