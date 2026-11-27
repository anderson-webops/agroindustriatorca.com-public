import type { NextFunction, Request, Response } from "express";
import type { Connection, HydratedDocument } from "mongoose";
import type Stripe from "stripe";
import type { ICustomer } from "./types/entities/ICustomer.js";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import process, { exit } from "node:process";
import { fileURLToPath } from "node:url";
import MongoStore, { createWebCryptoAdapter } from "connect-mongo";
import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import session from "express-session";
import helmet from "helmet";
import mongoose from "mongoose";
import { z } from "zod";

import { appConfig, assertSafeMongoUri } from "./config/env.js";
import { Admin } from "./models/schemas/Admin.js";
import { AdminAuditEvent } from "./models/schemas/AdminAuditEvent.js";
import { ContactMessage } from "./models/schemas/ContactMessage.js";
import { Customer } from "./models/schemas/Customer.js";
import { OrderRequest } from "./models/schemas/OrderRequest.js";
import { Product } from "./models/schemas/Product.js";
import { BoundedRateLimitStore } from "./services/boundedRateLimitStore.js";
import { ensureSeedProducts } from "./services/catalog.js";
import {
	isReservedServerPath,
	isStaticAssetRequestPath,
	resolveStaticHtmlRoute,
	sanitizeNextPath,
	setStaticCacheHeaders
} from "./services/http.js";
import {
	InventoryUnavailableError,
	markOrderPaidWithInventory,
	reconcileInventoryReservations,
	releaseInventoryForOrder,
	reserveInventoryForOrder
} from "./services/inventoryReservations.js";
import { logOperationalError } from "./services/logging.js";
import {
	sendAccountVerificationEmail,
	sendContactAutoReply,
	sendContactNotification,
	sendOrderNotification,
	sendPasswordResetEmail
} from "./services/mailer.js";
import { fetchJson } from "./services/outboundHttp.js";
import {
	PasswordWorkCapacityError,
	verifyPassword
} from "./services/passwordHashing.js";
import {
	createPaymentCheckout,
	getCheckoutShippingCountries,
	getPaymentProviderStatus,
	isCheckoutPaymentProviderConfigured
} from "./services/payments.js";
import {
	assertPayPhoneConfirmationMatches,
	confirmPayPhonePayment,
	isPayPhoneConfigured,
	isPayPhonePaymentApproved,
	isPayPhonePaymentCancelled
} from "./services/payphone.js";
import { createProbeRouter } from "./services/probes.js";
import { calculateQuote } from "./services/quote.js";
import {
	clearAdminSession,
	clearCustomerSession,
	constantTimeTokenMatch,
	createCorsMiddleware,
	createCsrfMiddleware,
	createStatelessCsrfToken,
	destroySession,
	establishAdminSession,
	establishCustomerSession,
	rateLimitAccountKey,
	saveSession,
	setCsrfResponseHeader
} from "./services/security.js";
import {
	getStripeClient,
	isCheckoutPaymentConfirmed
} from "./services/stripe.js";
import { verifyTurnstileToken } from "./services/turnstile.js";
import { readMongoSecret } from "./vaultClient.js";
import "dotenv/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const referenceTimestampSanitizer = /[-:.TZ]/g;
const trailingSlashPattern = /\/$/;
const slugUnsafeCharacters = /[^\w\s-]/g;
const slugWhitespace = /\s+/g;
const slugRepeatingDashes = /-+/g;
const permissionsPolicyHeader = "camera=(), geolocation=(), microphone=(), payment=()";
const dummyPasswordHash
	= "$argon2id$v=19$m=65536,p=4,t=3$uMNSE+J2aFlVIqzhF5UeQA$J5GLrkxFBXhoWj9WR6FWdv8tZwZqmAe8/bJSWnQn4zk";

const contactRequestSchema = z.object({
	name: z.string().trim().min(2).max(120),
	email: z.string().trim().email().max(160),
	subject: z.string().trim().max(160).optional().or(z.literal("")),
	message: z.string().trim().min(10).max(5000),
	locale: z.string().trim().min(2).max(10).default("es"),
	turnstileToken: z.string().trim().max(2048).optional().or(z.literal(""))
}).strict();

const localizedStringSchema = z.object({
	es: z.string().trim().min(1),
	en: z.string().trim().min(1)
}).strict();

const customerSchema = z.object({
	name: z.string().trim().min(2).max(120),
	email: z.string().trim().email().max(160),
	phone: z.string().trim().min(6).max(40),
	city: z.string().trim().min(2).max(120),
	country: z.string().trim().min(2).max(2).default(appConfig.storeCountry),
	province: z.string().trim().max(120).optional().or(z.literal("")),
	postalCode: z.string().trim().max(40).optional().or(z.literal("")),
	address: z.string().trim().max(240).optional().or(z.literal("")),
	billingName: z.string().trim().min(2).max(160),
	billingDocumentType: z.enum(["cedula", "ruc", "passport"]),
	billingDocumentNumber: z.string()
		.trim()
		.min(3)
		.max(30)
		.regex(/^[a-z0-9-]+$/i),
	deliveryMethod: z.enum(["delivery", "pickup"])
}).strict().superRefine((customer, ctx) => {
	if (customer.deliveryMethod === "delivery" && !customer.address?.trim()) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			path: ["address"],
			message: "Address is required for delivery"
		});
	}
});

const cartItemSchema = z.object({
	productId: z.string().trim().min(1).max(120),
	quantity: z.coerce.number().int().min(1).max(99)
}).strict();

const manualOrderSchema = z.object({
	customer: customerSchema,
	items: z.array(cartItemSchema).min(1).max(25),
	note: z.string().trim().max(500).optional().or(z.literal("")),
	locale: z.string().trim().min(2).max(10).default("es")
}).strict();

const checkoutSessionSchema = manualOrderSchema;

const checkoutStatusQuerySchema = z.object({
	session_id: z.string().trim().min(1).max(255).regex(/^[\w-]+$/)
}).strict();

const payPhoneReturnSchema = z.object({
	id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
	clientTransactionId: z.string()
		.trim()
		.regex(/^TORORDER-\d{14}-[A-F0-9]{10}$/)
}).strict();

const adminLoginSchema = z.object({
	email: z.string().trim().email(),
	password: z.string().min(1).max(160)
}).strict();

const accountLoginSchema = z.object({
	email: z.string().trim().email(),
	password: z.string().min(1).max(160)
}).strict();

const optionalProfileField = z.string().trim().max(240).optional().or(z.literal(""));

const accountSignupSchema = z.object({
	name: z.string().trim().min(2).max(120),
	email: z.string().trim().email().max(160),
	password: z.string().min(12).max(160),
	phone: z.string().trim().max(40).optional().or(z.literal("")),
	city: z.string().trim().max(120).optional().or(z.literal("")),
	country: z.string().trim().min(2).max(2).default(appConfig.storeCountry),
	province: z.string().trim().max(120).optional().or(z.literal("")),
	postalCode: z.string().trim().max(40).optional().or(z.literal("")),
	address: optionalProfileField,
	locale: z.string().trim().min(2).max(10).default("es")
}).strict();

const accountProfileSchema = z.object({
	name: z.string().trim().min(2).max(120),
	phone: z.string().trim().max(40).optional().or(z.literal("")),
	city: z.string().trim().max(120).optional().or(z.literal("")),
	country: z.string().trim().min(2).max(2).default(appConfig.storeCountry),
	province: z.string().trim().max(120).optional().or(z.literal("")),
	postalCode: z.string().trim().max(40).optional().or(z.literal("")),
	address: optionalProfileField,
	preferredLocale: z.string().trim().min(2).max(10).default("es")
}).strict();

const accountForgotPasswordSchema = z.object({
	email: z.string().trim().email().max(160)
}).strict();

const accountPasswordResetSchema = z.object({
	token: z.string().trim().min(20).max(256),
	password: z.string().min(12).max(160)
}).strict();

const accountEmailVerificationSchema = z.object({
	token: z.string().trim().min(20).max(256)
}).strict();

const accountEmailVerificationRequestSchema = z.object({
	email: z.string().trim().email().max(160).optional()
}).strict();

const adminProductSchema = z.object({
	slug: z.string().trim().min(1).max(120).optional(),
	sku: z.string().trim().min(1).max(120),
	name: localizedStringSchema,
	shortDescription: localizedStringSchema,
	description: localizedStringSchema,
	price: z.coerce.number().positive().max(1000),
	currency: z.string().trim().min(3).max(3).default(appConfig.storeCurrency),
	weight: z.string().trim().min(1).max(60),
	images: z.array(z.string().trim().url()).min(1).max(10),
	collection: z.enum(["bars", "pantry", "gifts"]).default("bars"),
	origin: z.string().trim().max(120).optional().or(z.literal("")),
	tastingNotes: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
	badges: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
	featured: z.boolean().default(false),
	status: z.enum(["draft", "active", "archived"]).default("active"),
	trackInventory: z.boolean().default(true),
	inventoryQuantity: z.coerce.number().int().min(0).default(0),
	allowBackorder: z.boolean().default(false),
	lowStockThreshold: z.coerce.number().int().min(0).default(5),
	taxCode: z.string().trim().max(80).optional().or(z.literal("")),
	sortOrder: z.coerce.number().int().default(0)
}).strict();

const adminOrderUpdateSchema = z.object({
	status: z.enum(["new", "checkout_started", "cancelled", "fulfilled", "archived"]).optional(),
	fulfillmentStatus: z.enum(["pending", "processing", "ready", "fulfilled", "cancelled"]).optional(),
	note: z.string().trim().max(500).optional().or(z.literal(""))
}).strict();

const adminInvoiceRecordSchema = z.object({
	invoiceNumber: z.string().trim().min(3).max(80),
	invoiceAuthorization: z.string().trim().min(3).max(120)
}).strict();

const googleTokenSchema = z.object({
	access_token: z.string().min(1)
});

const googleProfileSchema = z.object({
	sub: z.string().min(1),
	email: z.string().email().optional(),
	email_verified: z.boolean().optional(),
	name: z.string().min(1).max(200)
});

const facebookTokenSchema = z.object({
	access_token: z.string().min(1)
});

const facebookProfileSchema = z.object({
	id: z.string().min(1),
	name: z.string().min(1).max(200),
	email: z.string().email().optional()
});

type SocialProviderId = "google" | "facebook";

interface SocialProviderProfile {
	provider: SocialProviderId;
	providerUserId: string;
	email?: string;
	emailVerified: boolean;
	name: string;
}

function slugify(value: string): string {
	return value
		.normalize("NFD")
		.replace(slugUnsafeCharacters, "")
		.trim()
		.toLowerCase()
		.replace(slugWhitespace, "-")
		.replace(slugRepeatingDashes, "-");
}

function getClientIp(req: Request): string | undefined {
	return req.ip || req.socket.remoteAddress || undefined;
}

function createReference(prefix: "TORCONTACT" | "TORORDER"): string {
	const timestamp = new Date()
		.toISOString()
		.replace(referenceTimestampSanitizer, "")
		.slice(0, 14);
	const suffix = randomBytes(5).toString("hex").toUpperCase();
	return `${prefix}-${timestamp}-${suffix}`;
}

function rejectDisabledOnlineOrdering(res: Response): boolean {
	if (appConfig.onlineOrderingEnabled) return false;

	res.status(503).json({
		code: "ONLINE_ORDERING_DISABLED",
		error:
			"Online ordering is not available. Visit the Torca store in Quevedo to purchase."
	});
	return true;
}

function formatValidationError(error: z.ZodError): string {
	return error.issues.map((issue) => {
		const field = issue.path.join(".") || "request";
		return `${field}: ${issue.message}`;
	}).join("; ");
}

function rejectPasswordWorkOverload(
	error: unknown,
	res: Response
): boolean {
	if (!(error instanceof PasswordWorkCapacityError)) return false;
	res
		.status(503)
		.set("Cache-Control", "no-store")
		.set("Retry-After", "1")
		.json({
			code: "AUTH_CAPACITY_REACHED",
			error: "Authentication is temporarily busy. Please retry shortly."
		});
	return true;
}

function normalizeOptionalString(value?: string): string | undefined {
	const trimmed = value?.trim();
	return trimmed || undefined;
}

function getLocalizedProductName(
	names: Record<string, string>,
	locale: string
): string {
	return (
		names[locale]
		|| names.es
		|| names.en
		|| Object.values(names)[0]
		|| "Product"
	);
}

function normalizeStringArray(input?: string[]): string[] {
	return (input || []).map(value => value.trim()).filter(Boolean);
}

function isMongoDuplicateKeyError(error: unknown): boolean {
	return Boolean(
		error
		&& typeof error === "object"
		&& "code" in error
		&& (error as { code?: unknown }).code === 11000
	);
}

function createSecureToken(): string {
	return randomBytes(32).toString("hex");
}

function hashSecureToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

function createGeneratedPassword(): string {
	return randomBytes(24).toString("hex");
}

function getFrontendBaseUrl(): string {
	return appConfig.frontendPublicUrl.replace(trailingSlashPattern, "");
}

function getBackendBaseUrl(): string {
	return appConfig.backendPublicUrl.replace(trailingSlashPattern, "");
}

function buildFrontendUrl(pathname: string, params?: URLSearchParams) {
	const url = new URL(pathname, `${getFrontendBaseUrl()}/`);
	if (params) {
		for (const [key, value] of params.entries()) {
			url.searchParams.set(key, value);
		}
	}
	return url.toString();
}

function getSocialProviderConfig(provider: SocialProviderId) {
	if (provider === "google") {
		const { clientId, clientSecret } = appConfig.oauth.google;
		return {
			id: "google" as const,
			clientId,
			clientSecret,
			authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
			tokenUrl: "https://oauth2.googleapis.com/token"
		};
	}

	const { clientId, clientSecret } = appConfig.oauth.facebook;
	return {
		id: "facebook" as const,
		clientId,
		clientSecret,
		authUrl: "https://www.facebook.com/v19.0/dialog/oauth",
		tokenUrl: "https://graph.facebook.com/v19.0/oauth/access_token"
	};
}

function isSocialProviderEnabled(provider: SocialProviderId): boolean {
	const config = getSocialProviderConfig(provider);
	return Boolean(config.clientId && config.clientSecret);
}

function getEmailVerificationExpiry(): Date {
	return new Date(
		Date.now()
		+ appConfig.account.emailVerificationTokenTtlMinutes * 60 * 1000
	);
}

function getPasswordResetExpiry(): Date {
	return new Date(
		Date.now()
		+ appConfig.account.passwordResetTokenTtlMinutes * 60 * 1000
	);
}

function isDirectEmailDeliveryAvailable(): boolean {
	return Boolean(appConfig.smtp.host && appConfig.smtp.from);
}

function serializeProduct(product: any) {
	return {
		id: product.slug,
		adminId: product.id,
		slug: product.slug,
		sku: product.sku,
		name: product.name,
		shortDescription: product.shortDescription,
		description: product.description,
		price: product.price,
		currency: product.currency,
		weight: product.weight,
		image: product.images?.[0] || "",
		images: product.images || [],
		collection: product.collectionKey || "bars",
		origin: product.origin,
		tastingNotes: product.tastingNotes || [],
		badges: product.badges || [],
		featured: Boolean(product.featured),
		status: product.status,
		trackInventory: Boolean(product.trackInventory),
		inventoryQuantity: Number(product.inventoryQuantity || 0),
		allowBackorder: Boolean(product.allowBackorder),
		lowStockThreshold: Number(product.lowStockThreshold || 0),
		inStock: !product.trackInventory || product.allowBackorder || Number(product.inventoryQuantity || 0) > 0,
		sortOrder: Number(product.sortOrder || 0),
		updatedAt: product.updatedAt
	};
}

function serializeOrder(order: any) {
	return {
		id: order.id,
		reference: order.reference,
		accountId: order.accountId?.toString?.() || undefined,
		customer: order.customer,
		items: order.items,
		subtotal: order.subtotal,
		shippingAmount: order.shippingAmount,
		taxAmount: order.taxAmount,
		totalAmount: order.totalAmount,
		currency: order.currency,
		note: order.note,
		locale: order.locale,
		status: order.status,
		paymentStatus: order.paymentStatus,
		fulfillmentStatus: order.fulfillmentStatus,
		checkoutMode: order.checkoutMode,
		checkoutSessionId: order.checkoutSessionId,
		checkoutUrl: order.checkoutUrl,
		paymentProvider: order.paymentProvider,
		shippingLabel: order.shippingLabel,
		taxLabel: order.taxLabel,
		notificationSent: Boolean(order.notificationSent),
		invoiceStatus: order.invoiceStatus
			|| (order.paymentStatus === "paid" ? "pending" : "not_required"),
		invoiceProvider: order.invoiceProvider,
		invoiceNumber: order.invoiceNumber,
		invoiceAuthorization: order.invoiceAuthorization,
		invoiceIssuedAt: order.invoiceIssuedAt,
		createdAt: order.createdAt,
		updatedAt: order.updatedAt,
		paidAt: order.paidAt
	};
}

function serializeCustomerOrder(order: any) {
	return {
		id: order.id,
		reference: order.reference,
		customer: order.customer,
		items: order.items,
		subtotal: order.subtotal,
		shippingAmount: order.shippingAmount,
		taxAmount: order.taxAmount,
		totalAmount: order.totalAmount,
		currency: order.currency,
		locale: order.locale,
		status: order.status,
		paymentStatus: order.paymentStatus,
		fulfillmentStatus: order.fulfillmentStatus,
		checkoutMode: order.checkoutMode,
		paymentProvider: order.paymentProvider,
		shippingLabel: order.shippingLabel,
		taxLabel: order.taxLabel,
		invoiceStatus: order.invoiceStatus
			|| (order.paymentStatus === "paid" ? "pending" : "not_required"),
		invoiceNumber: order.invoiceNumber,
		invoiceIssuedAt: order.invoiceIssuedAt,
		createdAt: order.createdAt,
		updatedAt: order.updatedAt,
		paidAt: order.paidAt
	};
}

function serializeCheckoutStatus(order: any) {
	return {
		reference: order.reference,
		paymentStatus: order.paymentStatus,
		fulfillmentStatus: order.fulfillmentStatus
	};
}

function serializeCustomer(customer: any) {
	return {
		id: customer.id,
		name: customer.name,
		email: customer.email,
		phone: customer.phone || "",
		city: customer.city || "",
		country: customer.country || appConfig.storeCountry,
		province: customer.province || "",
		postalCode: customer.postalCode || "",
		address: customer.address || "",
		preferredLocale: customer.preferredLocale || "es",
		emailVerifiedAt: customer.emailVerifiedAt,
		authProviders: (customer.socialAccounts || []).map((account: any) => ({
			provider: account.provider,
			connectedAt: account.connectedAt
		})),
		role: customer.role || "customer",
		createdAt: customer.createdAt,
		updatedAt: customer.updatedAt,
		lastLoginAt: customer.lastLoginAt
	};
}

function serializeAdmin(admin: any) {
	return {
		id: admin.id,
		name: admin.name,
		email: admin.email,
		role: "admin"
	};
}

function buildCustomerProfile(input: {
	name: string;
	phone?: string;
	city?: string;
	country: string;
	province?: string;
	postalCode?: string;
	address?: string;
	preferredLocale: string;
}) {
	return {
		name: input.name,
		phone: normalizeOptionalString(input.phone),
		city: normalizeOptionalString(input.city),
		country: input.country.trim().toUpperCase(),
		province: normalizeOptionalString(input.province),
		postalCode: normalizeOptionalString(input.postalCode),
		address: normalizeOptionalString(input.address),
		preferredLocale: input.preferredLocale
	};
}

function clearEmailVerificationState(customer: any): void {
	customer.emailVerificationTokenHash = undefined;
	customer.emailVerificationExpiresAt = undefined;
}

function clearPasswordResetState(customer: any): void {
	customer.passwordResetTokenHash = undefined;
	customer.passwordResetExpiresAt = undefined;
}

async function createEmailVerificationTokenForCustomer(customer: any) {
	const token = createSecureToken();
	customer.emailVerificationTokenHash = hashSecureToken(token);
	customer.emailVerificationExpiresAt = getEmailVerificationExpiry();
	customer.emailVerificationSentAt = new Date();
	await customer.save();
	return token;
}

async function createPasswordResetTokenForCustomer(customer: any) {
	const token = createSecureToken();
	customer.passwordResetTokenHash = hashSecureToken(token);
	customer.passwordResetExpiresAt = getPasswordResetExpiry();
	customer.passwordResetSentAt = new Date();
	await customer.save();
	return token;
}

function getSocialProviderCallbackPath(provider: SocialProviderId): string {
	return `/api/account/oauth/${provider}/callback`;
}

function buildSocialAuthSuccessUrl(
	provider: SocialProviderId,
	nextPath?: string
): string {
	const params = new URLSearchParams({
		auth_status: "oauth_success",
		provider
	});

	return buildFrontendUrl(
		nextPath || appConfig.account.socialSuccessPath,
		params
	);
}

function buildSocialAuthFailureUrl(
	provider: SocialProviderId,
	reason: string
): string {
	const params = new URLSearchParams({
		auth_status: "oauth_error",
		provider,
		reason
	});

	return buildFrontendUrl(appConfig.account.socialFailurePath, params);
}

async function findCustomerBySocialAccount(
	provider: SocialProviderId,
	providerUserId: string
) {
	return Customer.findOne({
		active: true,
		socialAccounts: {
			$elemMatch: {
				provider,
				providerUserId
			}
		}
	});
}

function linkSocialAccountToCustomer(
	customer: any,
	profile: SocialProviderProfile
): void {
	const socialAccounts = Array.isArray(customer.socialAccounts)
		? customer.socialAccounts
		: [];
	const existingIndex = socialAccounts.findIndex(
		(account: any) => account.provider === profile.provider
	);

	const nextAccount = {
		provider: profile.provider,
		providerUserId: profile.providerUserId,
		email: profile.email?.toLowerCase(),
		connectedAt: new Date()
	};

	if (existingIndex >= 0) {
		socialAccounts.splice(existingIndex, 1, nextAccount);
	}
	else {
		socialAccounts.push(nextAccount);
	}

	customer.socialAccounts = socialAccounts;
}

async function fetchGoogleProfile(
	code: string,
	redirectUri: string
): Promise<SocialProviderProfile> {
	const { clientId, clientSecret, tokenUrl } = getSocialProviderConfig("google");
	const tokenPayload = await fetchJson(tokenUrl, googleTokenSchema, {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded"
		},
		body: new URLSearchParams({
			code,
			client_id: clientId || "",
			client_secret: clientSecret || "",
			redirect_uri: redirectUri,
			grant_type: "authorization_code"
		})
	});
	const profilePayload = await fetchJson(
		"https://openidconnect.googleapis.com/v1/userinfo",
		googleProfileSchema,
		{
			headers: {
				Authorization: `Bearer ${tokenPayload.access_token}`
			}
		}
	);

	return {
		provider: "google",
		providerUserId: profilePayload.sub,
		email: profilePayload.email?.toLowerCase(),
		emailVerified: Boolean(profilePayload.email_verified),
		name: profilePayload.name
	};
}

async function fetchFacebookProfile(
	code: string,
	redirectUri: string
): Promise<SocialProviderProfile> {
	const { clientId, clientSecret, tokenUrl } = getSocialProviderConfig("facebook");
	const tokenPayload = await fetchJson(
		tokenUrl,
		facebookTokenSchema,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/x-www-form-urlencoded"
			},
			body: new URLSearchParams({
				client_id: clientId || "",
				client_secret: clientSecret || "",
				redirect_uri: redirectUri,
				code
			})
		}
	);
	const profilePayload = await fetchJson(
		`https://graph.facebook.com/me?${new URLSearchParams({
			fields: "id,name,email"
		}).toString()}`,
		facebookProfileSchema,
		{
			headers: {
				Authorization: `Bearer ${tokenPayload.access_token}`
			}
		}
	);

	return {
		provider: "facebook",
		providerUserId: profilePayload.id,
		email: profilePayload.email?.toLowerCase(),
		emailVerified: false,
		name: profilePayload.name
	};
}

async function requireCustomer(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	const customerID = req.session.customerID;
	if (!customerID) {
		res.status(401).json({ error: "Customer authentication required" });
		return;
	}

	const customer = await Customer.findOne({ _id: customerID, active: true });
	if (
		!customer
		|| (customer.authVersion || 0) !== req.session.customerAuthVersion
	) {
		clearCustomerSession(req);
		res.status(401).json({ error: "Customer session is no longer valid" });
		return;
	}
	if (
		appConfig.account.emailVerificationEnforced
		&& (
			!customer.emailVerifiedAt
			|| req.session.customerVerificationPending
		)
	) {
		res.status(403).set("Cache-Control", "no-store").json({
			error: "Verify your email before accessing your account.",
			code: "EMAIL_VERIFICATION_REQUIRED"
		});
		return;
	}

	req.currentCustomer = serializeCustomer(customer);
	req.currentCustomerDocument = customer;
	next();
}

async function syncAuthenticatedCustomerFromOrder(
	req: Request,
	customerInput: z.infer<typeof customerSchema>,
	locale: string
): Promise<any | null> {
	const customerID = req.session.customerID;
	if (!customerID) return null;

	const customer = await Customer.findOne({ _id: customerID, active: true });
	if (
		!customer
		|| (customer.authVersion || 0) !== req.session.customerAuthVersion
	) {
		clearCustomerSession(req);
		return null;
	}
	if (
		appConfig.account.emailVerificationEnforced
		&& (
			!customer.emailVerifiedAt
			|| req.session.customerVerificationPending
		)
	) {
		return null;
	}

	customer.name = customerInput.name;
	customer.phone = normalizeOptionalString(customerInput.phone);
	customer.city = normalizeOptionalString(customerInput.city);
	customer.country = customerInput.country.trim().toUpperCase();
	customer.province = normalizeOptionalString(customerInput.province);
	customer.postalCode = normalizeOptionalString(customerInput.postalCode);
	customer.address = normalizeOptionalString(customerInput.address);
	customer.preferredLocale = locale;
	await customer.save();

	return customer;
}

async function requireAdmin(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	const adminID = req.session.adminID;
	if (!adminID) {
		res.status(401).json({ error: "Admin authentication required" });
		return;
	}

	const admin = await Admin.findOne({ _id: adminID, active: true });
	if (
		!admin
		|| (admin.authVersion || 0) !== req.session.adminAuthVersion
	) {
		clearAdminSession(req);
		res.status(401).json({ error: "Admin session is no longer valid" });
		return;
	}

	req.currentAdmin = serializeAdmin(admin);
	req.currentAdminDocument = admin;
	next();
}

async function getProductsForCartItems(
	items: Array<{ productId: string; quantity: number }>,
	locale: string,
	includeInactive = false
) {
	const requestedIds = [...new Set(items.map(item => item.productId))];
	const query: Record<string, unknown> = { slug: { $in: requestedIds } };
	if (!includeInactive) query.status = "active";

	const products = await Product.find(query).sort({ sortOrder: 1, createdAt: 1 });
	const productMap = new Map(products.map(product => [product.slug, product]));

	const lineItems = items.map((item) => {
		const product = productMap.get(item.productId);
		if (!product) {
			throw new Error(`Product ${item.productId} is not available`);
		}

		return {
			productId: product.slug,
			sku: product.sku,
			name: getLocalizedProductName(product.name, locale),
			quantity: item.quantity,
			unitPrice: product.price,
			lineTotal: Number((product.price * item.quantity).toFixed(2)),
			weight: product.weight,
			trackInventory: product.trackInventory,
			inventoryQuantity: product.inventoryQuantity,
			allowBackorder: product.allowBackorder
		};
	});

	return { products, lineItems };
}

async function markOrderPaid(order: any): Promise<void> {
	const paidOrder = await markOrderPaidWithInventory(order);

	const notificationClaim = await OrderRequest.findOneAndUpdate(
		{
			_id: order._id,
			notificationSent: { $ne: true },
			notificationClaimedAt: { $exists: false }
		},
		{ $set: { notificationClaimedAt: new Date() } },
		{ returnDocument: "after" }
	);

	if (notificationClaim) {
		try {
			const notificationSent = await sendOrderNotification({
				reference: paidOrder.reference,
				customer: {
					name: paidOrder.customer.name,
					email: paidOrder.customer.email,
					phone: paidOrder.customer.phone,
					city: paidOrder.customer.city,
					address: paidOrder.customer.address || undefined,
					deliveryMethod: paidOrder.customer.deliveryMethod
				},
				items: paidOrder.items.map((item: any) => ({
					name: item.name,
					quantity: item.quantity,
					unitPrice: item.unitPrice,
					lineTotal: item.lineTotal
				})),
				subtotal: paidOrder.subtotal,
				note: paidOrder.note || undefined
			});
			await OrderRequest.updateOne(
				{ _id: order._id },
				{
					$set: { notificationSent },
					$unset: { notificationClaimedAt: 1 }
				}
			);
		}
		catch (emailError) {
			logOperationalError(
				"Failed to send paid order notification",
				emailError
			);
			await OrderRequest.updateOne(
				{ _id: order._id },
				{ $unset: { notificationClaimedAt: 1 } }
			);
		}
	}
}

async function claimGuestOrdersForVerifiedCustomer(customer: any): Promise<void> {
	if (!customer.emailVerifiedAt) return;
	await OrderRequest.updateMany(
		{
			"accountId": { $exists: false },
			"customer.email": customer.email.toLowerCase()
		},
		{ $set: { accountId: customer._id } }
	);
}

async function recordAdminAudit(
	req: Request,
	action: string,
	targetType: string,
	targetId?: string,
	metadata?: Record<string, unknown>
): Promise<void> {
	try {
		await AdminAuditEvent.create({
			actorAdminId: req.currentAdminDocument?._id,
			action,
			targetType,
			targetId,
			ipAddress: getClientIp(req),
			userAgent: req.get("user-agent"),
			metadata
		});
	}
	catch (error) {
		logOperationalError("Failed to persist admin audit event", error);
	}
}

function isValidDocumentId(value: string): boolean {
	return mongoose.isObjectIdOrHexString(value);
}

function singleRouteParam(value: string | string[]): string | undefined {
	return Array.isArray(value) ? undefined : value;
}

async function main() {
	const app = express();
	let isShuttingDown = false;
	const staticDir
		= appConfig.frontendDistDir
			|| path.resolve(__dirname, "../../front-end/dist");

	const mongoUri = appConfig.vault.enabled
		? (await readMongoSecret()).uri
		: appConfig.mongoUri;
	if (!mongoUri) {
		throw new Error("No MongoDB URI available (Vault and MONGODB_URI missing)");
	}
	assertSafeMongoUri(mongoUri);

	await mongoose.connect(mongoUri, {
		maxConnecting: appConfig.mongoPool.maxConnecting,
		maxPoolSize: appConfig.mongoPool.maxPoolSize,
		minPoolSize: 0,
		serverSelectionTimeoutMS:
			appConfig.mongoPool.serverSelectionTimeoutMs,
		socketTimeoutMS: appConfig.mongoPool.socketTimeoutMs,
		waitQueueTimeoutMS: appConfig.mongoPool.waitQueueTimeoutMs
	});
	await ensureSeedProducts();
	await reconcileInventoryReservations();
	const inventoryReconciliationTimer = setInterval(() => {
		void reconcileInventoryReservations().catch((error) => {
			logOperationalError("Inventory reservation reconciliation failed", error);
		});
	}, 60_000);
	inventoryReconciliationTimer.unref();
	const connection: Connection = mongoose.connection;
	console.log("Connected to MongoDB");

	const apiLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 300,
		standardHeaders: true,
		legacyHeaders: false,
		store: new BoundedRateLimitStore(2048)
	});

	const contactLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 10,
		standardHeaders: true,
		legacyHeaders: false,
		store: new BoundedRateLimitStore(512)
	});

	const orderLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 20,
		standardHeaders: true,
		legacyHeaders: false,
		store: new BoundedRateLimitStore(512)
	});

	const webhookLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 300,
		standardHeaders: true,
		legacyHeaders: false,
		store: new BoundedRateLimitStore(1024)
	});

	const adminLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 12,
		standardHeaders: true,
		legacyHeaders: false,
		store: new BoundedRateLimitStore(512),
		keyGenerator: req =>
			rateLimitAccountKey(
				ipKeyGenerator(req.ip || req.socket.remoteAddress || "unknown"),
				req.body?.email
			)
	});

	const accountLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 20,
		standardHeaders: true,
		legacyHeaders: false,
		store: new BoundedRateLimitStore(1024),
		keyGenerator: req =>
			rateLimitAccountKey(
				ipKeyGenerator(req.ip || req.socket.remoteAddress || "unknown"),
				req.body?.email
			)
	});

	const expensiveAuthLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 30,
		standardHeaders: true,
		legacyHeaders: false,
		store: new BoundedRateLimitStore(1024),
		keyGenerator: req =>
			ipKeyGenerator(req.ip || req.socket.remoteAddress || "unknown")
	});

	app.set(
		"trust proxy",
		appConfig.trustProxyHops === 0 ? false : appConfig.trustProxyHops
	);
	app.use(
		helmet({
			frameguard: { action: "deny" },
			contentSecurityPolicy: {
				useDefaults: true,
				directives: {
					"default-src": ["'self'"],
					"base-uri": ["'self'"],
					"connect-src": [
						"'self'",
						"https://analytics.agroindustriatorca.com",
						"https://analytics.jacobdanderson.net",
						...(appConfig.turnstile.enabled
							? ["https://challenges.cloudflare.com"]
							: [])
					],
					"font-src": ["'self'", "data:"],
					"form-action": ["'self'"],
					"frame-ancestors": ["'none'"],
					"frame-src": appConfig.turnstile.enabled
						? ["https://challenges.cloudflare.com"]
						: ["'none'"],
					"img-src": [
						"'self'",
						"data:",
						"blob:",
						"https://agroindustriatorca.s3.amazonaws.com",
						"https://agroindustriatorca.s3.us-east-1.amazonaws.com"
					],
					"manifest-src": ["'self'"],
					"object-src": ["'none'"],
					"script-src": [
						"'self'",
						"https://analytics.agroindustriatorca.com",
						"https://analytics.jacobdanderson.net",
						...(appConfig.turnstile.enabled
							? ["https://challenges.cloudflare.com"]
							: [])
					],
					"script-src-attr": ["'none'"],
					"style-src": ["'self'", "'unsafe-inline'"],
					"worker-src": ["'self'", "blob:"],
					"upgrade-insecure-requests": appConfig.isProduction
						? []
						: null
				}
			}
		})
	);
	app.use((_req, res, next) => {
		res.setHeader("Permissions-Policy", permissionsPolicyHeader);
		next();
	});
	app.use(
		createProbeRouter(async () => {
			if (isShuttingDown || connection.readyState !== 1 || !connection.db) {
				return false;
			}
			await connection.db.admin().ping({ timeoutMS: 1000 });
			return true;
		})
	);
	app.use(createCorsMiddleware(appConfig.apiAllowedOrigins));

	app.post(
		"/api/webhooks/stripe",
		webhookLimiter,
		express.raw({ type: "application/json", limit: "256kb" }),
		async (req, res) => {
			const stripe = getStripeClient();
			if (!stripe || !appConfig.stripe.webhookSecret) {
				res.status(503).json({ error: "Stripe webhook is not configured" });
				return;
			}

			const signature = req.get("stripe-signature");
			if (!signature) {
				res.status(400).send("Missing stripe-signature header");
				return;
			}

			let event: Stripe.Event;
			try {
				event = stripe.webhooks.constructEvent(
					req.body,
					signature,
					appConfig.stripe.webhookSecret
				);
			}
			catch (error) {
				logOperationalError(
					"Stripe webhook signature verification failed",
					error
				);
				res.status(400).send("Webhook signature verification failed");
				return;
			}

			try {
				if (event.type.startsWith("checkout.session.")) {
					const checkoutSession
						= event.data.object as Stripe.Checkout.Session;
					const order = await OrderRequest.findOne({
						$or: [
							{ checkoutSessionId: checkoutSession.id },
							...(typeof checkoutSession.metadata?.orderId === "string"
								&& isValidDocumentId(checkoutSession.metadata.orderId)
								? [{ _id: checkoutSession.metadata.orderId }]
								: [])
						],
						paymentProvider: "stripe",
						webhookEvents: { $ne: event.id }
					});

					if (order) {
						if (
							isCheckoutPaymentConfirmed(
								event.type,
								checkoutSession.payment_status
							)
						) {
							await markOrderPaid(order);
							await OrderRequest.updateOne(
								{ _id: order._id },
								{
									$set: {
										checkoutUrl:
											checkoutSession.url
											|| order.checkoutUrl,
										paymentIntentId:
											typeof checkoutSession.payment_intent === "string"
												? checkoutSession.payment_intent
												: order.paymentIntentId
									},
									$addToSet: { webhookEvents: event.id }
								}
							);
						}
						else if (
							event.type === "checkout.session.expired"
							|| event.type === "checkout.session.async_payment_failed"
						) {
							await releaseInventoryForOrder(order);
							await OrderRequest.updateOne(
								{
									_id: order._id,
									paymentStatus: { $ne: "paid" }
								},
								{
									$set: {
										status: "cancelled",
										paymentStatus: "failed",
										fulfillmentStatus: "cancelled"
									},
									$addToSet: { webhookEvents: event.id }
								}
							);
						}
						else {
							await OrderRequest.updateOne(
								{ _id: order._id },
								{ $addToSet: { webhookEvents: event.id } }
							);
						}
					}
				}

				res.json({ received: true });
			}
			catch (error) {
				logOperationalError("Stripe webhook processing failed", error);
				res.status(500).json({ error: "Webhook processing failed" });
			}
		}
	);

	app.use(express.urlencoded({ extended: false, limit: "256kb" }));
	app.use(express.json({ limit: "512kb" }));
	app.use(
		session({
			name: appConfig.isProduction ? "__Host-torca.sid" : "torca.sid",
			secret: appConfig.sessionSecrets,
			resave: false,
			rolling: true,
			saveUninitialized: false,
			proxy: appConfig.trustProxyHops > 0,
			store: MongoStore.create({
				client: connection.getClient(),
				collectionName: "sessions",
				cryptoAdapter: createWebCryptoAdapter({
					secret: appConfig.sessionSecrets[0]!
				}),
				ttl: Math.ceil(appConfig.sessionMaxAgeMs / 1000),
				timestamps: true,
				touchAfter: 300
			}),
			cookie: {
				httpOnly: true,
				maxAge: appConfig.sessionMaxAgeMs,
				path: "/",
				sameSite: appConfig.crossSite ? "none" : "lax",
				secure: appConfig.isProduction
			}
		})
	);

	app.use((req, res, next) => {
		if (
			req.path.startsWith("/api/admin")
			|| req.path.startsWith("/api/account")
			|| req.path.startsWith("/api/security")
		) {
			res.setHeader("Cache-Control", "no-store");
		}
		next();
	});

	app.use("/api", apiLimiter);
	app.get("/api/security/csrf", (req, res) => {
		const csrfToken
			= req.session.csrfToken
				|| createStatelessCsrfToken(appConfig.sessionSecrets[0]!);
		res.setHeader("X-CSRF-Token", csrfToken);
		res.append("Access-Control-Expose-Headers", "X-CSRF-Token");
		res.set("Cache-Control", "no-store").json({
			ok: true,
			csrfToken
		});
	});
	app.use(
		createCsrfMiddleware(
			appConfig.apiAllowedOrigins,
			appConfig.sessionSecrets
		)
	);

	app.get("/api/account/auth/options", (_req, res) => {
		res.json({
			ok: true,
			emailVerificationEnforced: appConfig.account.emailVerificationEnforced,
			passwordResetEnabled: true,
			providers: (["google", "facebook"] as SocialProviderId[]).map(
				provider => ({
					id: provider,
					enabled: isSocialProviderEnabled(provider),
					startPath: `/account/oauth/${provider}/start`
				})
			)
		});
	});

	app.post("/api/account/password/forgot", accountLimiter, async (req, res) => {
		try {
			const payload = accountForgotPasswordSchema.parse(req.body);
			const customer = await Customer.findOne({
				email: payload.email.toLowerCase(),
				active: true
			});
			const deliveryAvailable = isDirectEmailDeliveryAvailable();

			if (customer) {
				const token = await createPasswordResetTokenForCustomer(customer);
				const resetUrl = buildFrontendUrl(
					appConfig.account.passwordResetPath,
					new URLSearchParams({ token })
				);

				try {
					await sendPasswordResetEmail({
						name: customer.name,
						email: customer.email,
						resetUrl
					});
				}
				catch (emailError) {
					logOperationalError(
						"Failed to send password reset email",
						emailError
					);
				}
			}

			res.json({
				ok: true,
				deliveryAvailable
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}

			res.status(500).json({
				error: "Unable to start password reset right now."
			});
		}
	});

	app.post(
		"/api/account/password/reset",
		expensiveAuthLimiter,
		accountLimiter,
		async (req, res) => {
			try {
				const payload = accountPasswordResetSchema.parse(req.body);
				const customer = await Customer.findOne({
					passwordResetTokenHash: hashSecureToken(payload.token),
					active: true
				});

				if (
					!customer
					|| !customer.passwordResetExpiresAt
					|| customer.passwordResetExpiresAt.getTime() < Date.now()
				) {
					res.status(400).json({ error: "This password reset link is no longer valid" });
					return;
				}

				customer.password = payload.password;
				customer.emailVerifiedAt = customer.emailVerifiedAt || new Date();
				customer.lastLoginAt = new Date();
				customer.authVersion = (customer.authVersion || 0) + 1;
				clearPasswordResetState(customer);
				await customer.save();

				await establishCustomerSession(req, customer);
				setCsrfResponseHeader(req, res);

				res.json({
					ok: true,
					customer: serializeCustomer(customer)
				});
			}
			catch (error) {
				if (rejectPasswordWorkOverload(error, res)) return;
				if (error instanceof z.ZodError) {
					res.status(400).json({ error: formatValidationError(error) });
					return;
				}

				res.status(500).json({
					error: "Unable to reset your password right now."
				});
			}
		}
	);

	app.post(
		"/api/account/verify-email/request",
		accountLimiter,
		async (req, res) => {
			try {
				const payload = accountEmailVerificationRequestSchema.parse(
					req.body ?? {}
				);
				const deliveryAvailable = isDirectEmailDeliveryAvailable();
				const sessionCustomerID = req.session.customerID;
				let customer: HydratedDocument<ICustomer> | null = null;
				let hasAuthenticatedCustomer = false;

				if (sessionCustomerID) {
					customer = await Customer.findOne({
						_id: sessionCustomerID,
						active: true
					});
					if (
						customer
						&& (customer.authVersion || 0)
						=== req.session.customerAuthVersion
					) {
						hasAuthenticatedCustomer = true;
					}
					else {
						clearCustomerSession(req);
						customer = null;
					}
				}

				if (!customer && payload.email) {
					customer = await Customer.findOne({
						email: payload.email.toLowerCase(),
						active: true
					});
				}

				if (!customer) {
					res.json({
						ok: true,
						alreadyVerified: false,
						deliveryAvailable
					});
					return;
				}

				if (customer.emailVerifiedAt) {
					res.json({
						ok: true,
						alreadyVerified: hasAuthenticatedCustomer,
						deliveryAvailable
					});
					return;
				}

				const token = await createEmailVerificationTokenForCustomer(customer);
				const verificationUrl = buildFrontendUrl(
					appConfig.account.emailVerificationPath,
					new URLSearchParams({ token })
				);

				try {
					await sendAccountVerificationEmail({
						name: customer.name,
						email: customer.email,
						verificationUrl
					});
				}
				catch (emailError) {
					logOperationalError(
						"Failed to send email verification",
						emailError
					);
				}

				res.json({
					ok: true,
					alreadyVerified: false,
					deliveryAvailable
				});
			}
			catch (error) {
				if (error instanceof z.ZodError) {
					res.status(400).json({ error: formatValidationError(error) });
					return;
				}

				res.status(500).json({
					error: "Unable to send verification email right now."
				});
			}
		}
	);

	app.post(
		"/api/account/verify-email/confirm",
		accountLimiter,
		async (req, res) => {
			try {
				const payload = accountEmailVerificationSchema.parse(req.body);
				const customer = await Customer.findOne({
					emailVerificationTokenHash: hashSecureToken(payload.token),
					active: true
				});

				if (
					!customer
					|| !customer.emailVerificationExpiresAt
					|| customer.emailVerificationExpiresAt.getTime() < Date.now()
				) {
					res.status(400).json({
						error: "This email verification link is no longer valid"
					});
					return;
				}

				customer.emailVerifiedAt = new Date();
				clearEmailVerificationState(customer);
				await customer.save();
				await claimGuestOrdersForVerifiedCustomer(customer);
				await establishCustomerSession(req, customer);
				setCsrfResponseHeader(req, res);

				res.json({ ok: true });
			}
			catch (error) {
				if (error instanceof z.ZodError) {
					res.status(400).json({ error: formatValidationError(error) });
					return;
				}

				res.status(500).json({
					error: "Unable to verify your email right now."
				});
			}
		}
	);

	app.get(
		"/api/account/oauth/:provider/start",
		accountLimiter,
		async (req, res) => {
			const provider = req.params.provider as SocialProviderId;
			if (provider !== "google" && provider !== "facebook") {
				res.status(404).json({ error: "Unknown social login provider" });
				return;
			}

			if (!isSocialProviderEnabled(provider)) {
				res.redirect(buildSocialAuthFailureUrl(provider, "provider_disabled"));
				return;
			}

			const state = createSecureToken();
			const nextPath
				= sanitizeNextPath(req.query.next)
					|| appConfig.account.socialSuccessPath;
			const callbackUrl
				= `${getBackendBaseUrl()}${getSocialProviderCallbackPath(provider)}`;
			const providerConfig = getSocialProviderConfig(provider);

			req.session.oauthState = state;
			req.session.oauthProvider = provider;
			req.session.oauthNext = nextPath;
			await saveSession(req);

			const params = new URLSearchParams({
				client_id: providerConfig.clientId || "",
				redirect_uri: callbackUrl,
				state,
				response_type: "code"
			});

			if (provider === "google") {
				params.set("scope", "openid email profile");
				params.set("prompt", "select_account");
			}
			else {
				params.set("scope", "email,public_profile");
			}

			res.redirect(`${providerConfig.authUrl}?${params.toString()}`);
		}
	);

	app.get(
		"/api/account/oauth/:provider/callback",
		expensiveAuthLimiter,
		accountLimiter,
		async (req, res) => {
			const provider = req.params.provider as SocialProviderId;
			if (provider !== "google" && provider !== "facebook") {
				res.status(404).json({ error: "Unknown social login provider" });
				return;
			}

			const expectedState = req.session.oauthState;
			const expectedProvider = req.session.oauthProvider;
			const nextPath
				= sanitizeNextPath(req.session.oauthNext)
					|| appConfig.account.socialSuccessPath;
			const sessionCustomerID = req.session.customerID;
			const sessionCustomerAuthVersion
				= req.session.customerAuthVersion;
			delete req.session.oauthState;
			delete req.session.oauthProvider;
			delete req.session.oauthNext;
			await saveSession(req);

			const fail = (reason: string) => {
				res.redirect(buildSocialAuthFailureUrl(provider, reason));
			};

			if (
				!isSocialProviderEnabled(provider)
				|| expectedProvider !== provider
			) {
				fail("provider_disabled");
				return;
			}

			if (typeof req.query.error === "string") {
				fail("provider_error");
				return;
			}

			const state = typeof req.query.state === "string" ? req.query.state : "";
			const code = typeof req.query.code === "string" ? req.query.code : "";
			if (
				!code
				|| !constantTimeTokenMatch(expectedState, state)
			) {
				fail("state_mismatch");
				return;
			}

			try {
				const callbackUrl
					= `${getBackendBaseUrl()}${getSocialProviderCallbackPath(provider)}`;
				const profile
					= provider === "google"
						? await fetchGoogleProfile(code, callbackUrl)
						: await fetchFacebookProfile(code, callbackUrl);
				let customer = sessionCustomerID
					? await Customer.findOne({
							_id: sessionCustomerID,
							active: true
						})
					: null;

				if (
					customer
					&& (customer.authVersion || 0) !== sessionCustomerAuthVersion
				) {
					customer = null;
				}

				const linkedCustomer = await findCustomerBySocialAccount(
					provider,
					profile.providerUserId
				);

				if (
					customer
					&& linkedCustomer
					&& linkedCustomer.id !== customer.id
				) {
					fail("already_linked");
					return;
				}

				if (!customer && linkedCustomer) {
					customer = linkedCustomer;
				}

				if (!customer && profile.email) {
					const matchingEmailCustomer = await Customer.findOne({
						email: profile.email.toLowerCase(),
						active: true
					});
					if (matchingEmailCustomer && !profile.emailVerified) {
						fail("email_link_requires_login");
						return;
					}
					if (matchingEmailCustomer && profile.emailVerified) {
						customer = matchingEmailCustomer;
					}
				}

				if (!customer) {
					if (!profile.email) {
						fail("missing_email");
						return;
					}

					customer = await Customer.create({
						...buildCustomerProfile({
							name: profile.name,
							country: appConfig.storeCountry,
							preferredLocale: "es"
						}),
						email: profile.email.toLowerCase(),
						password: createGeneratedPassword(),
						emailVerifiedAt: profile.emailVerified ? new Date() : undefined,
						lastLoginAt: new Date()
					});
				}

				linkSocialAccountToCustomer(customer, profile);
				customer.lastLoginAt = new Date();

				if (
					profile.email
					&& profile.emailVerified
					&& customer.email.toLowerCase() === profile.email.toLowerCase()
				) {
					customer.emailVerifiedAt = customer.emailVerifiedAt || new Date();
					clearEmailVerificationState(customer);
				}

				if (!customer.name?.trim()) {
					customer.name = profile.name;
				}

				await customer.save();
				if (
					appConfig.account.emailVerificationEnforced
					&& !customer.emailVerifiedAt
				) {
					try {
						const token = await createEmailVerificationTokenForCustomer(customer);
						const verificationUrl = buildFrontendUrl(
							appConfig.account.emailVerificationPath,
							new URLSearchParams({ token })
						);
						await sendAccountVerificationEmail({
							name: customer.name,
							email: customer.email,
							verificationUrl
						});
					}
					catch (emailError) {
						logOperationalError(
							"Failed to send social account verification email",
							emailError
						);
					}

					await establishCustomerSession(req, customer, true);
					fail("email_verification_required");
					return;
				}
				await claimGuestOrdersForVerifiedCustomer(customer);
				await establishCustomerSession(req, customer);
				res.redirect(buildSocialAuthSuccessUrl(provider, nextPath));
			}
			catch (error) {
				if (rejectPasswordWorkOverload(error, res)) return;
				logOperationalError("Social auth callback failed", error);
				fail(
					isMongoDuplicateKeyError(error)
						? "already_linked"
						: "callback_failed"
				);
			}
		}
	);

	app.post(
		"/api/account/signup",
		expensiveAuthLimiter,
		accountLimiter,
		async (req, res) => {
			try {
				const payload = accountSignupSchema.parse(req.body);
				const existingCustomer = await Customer.findOne({
					email: payload.email.toLowerCase()
				});

				if (existingCustomer) {
					res.status(409).json({ error: "An account already exists for this email" });
					return;
				}

				const customer = await Customer.create({
					...buildCustomerProfile({
						name: payload.name,
						phone: payload.phone,
						city: payload.city,
						country: payload.country,
						province: payload.province,
						postalCode: payload.postalCode,
						address: payload.address,
						preferredLocale: payload.locale
					}),
					email: payload.email.toLowerCase(),
					password: payload.password,
					lastLoginAt: new Date()
				});
				const deliveryAvailable = isDirectEmailDeliveryAvailable();
				let verificationEmailSent = false;

				try {
					const token = await createEmailVerificationTokenForCustomer(customer);
					const verificationUrl = buildFrontendUrl(
						appConfig.account.emailVerificationPath,
						new URLSearchParams({ token })
					);

					verificationEmailSent = await sendAccountVerificationEmail({
						name: customer.name,
						email: customer.email,
						verificationUrl
					});
				}
				catch (emailError) {
					logOperationalError(
						"Failed to send signup verification email",
						emailError
					);
				}

				const verificationPending = Boolean(
					appConfig.account.emailVerificationEnforced
					&& !customer.emailVerifiedAt
				);
				await establishCustomerSession(req, customer, verificationPending);
				setCsrfResponseHeader(req, res);

				res.status(201).json({
					ok: true,
					authenticated: !verificationPending,
					customer: serializeCustomer(customer),
					deliveryAvailable,
					verificationEmailSent
				});
			}
			catch (error) {
				if (rejectPasswordWorkOverload(error, res)) return;
				if (error instanceof z.ZodError) {
					res.status(400).json({ error: formatValidationError(error) });
					return;
				}

				if (isMongoDuplicateKeyError(error)) {
					res.status(409).json({ error: "An account already exists for this email" });
					return;
				}

				logOperationalError("Failed to create customer account", error);
				res.status(500).json({
					error: "Unable to create your account right now."
				});
			}
		}
	);

	app.post(
		"/api/account/login",
		expensiveAuthLimiter,
		accountLimiter,
		async (req, res) => {
			try {
				const payload = accountLoginSchema.parse(req.body);
				const customer = await Customer.findOne({
					email: payload.email.toLowerCase(),
					active: true
				}).select("+password");

				if (!customer) {
					await verifyPassword(dummyPasswordHash, payload.password);
					res.status(401).json({ error: "Invalid email or password" });
					return;
				}

				const isValidPassword = await (customer as any).comparePassword(
					payload.password
				);

				if (!isValidPassword) {
					res.status(401).json({ error: "Invalid email or password" });
					return;
				}

				if (
					appConfig.account.emailVerificationEnforced
					&& !customer.emailVerifiedAt
				) {
					res.status(403).json({
						error: "Verify your email before signing in."
					});
					return;
				}

				customer.lastLoginAt = new Date();
				await customer.save();

				await establishCustomerSession(req, customer);
				setCsrfResponseHeader(req, res);

				res.json({
					ok: true,
					customer: serializeCustomer(customer)
				});
			}
			catch (error) {
				if (rejectPasswordWorkOverload(error, res)) return;
				if (error instanceof z.ZodError) {
					res.status(400).json({ error: formatValidationError(error) });
					return;
				}

				res.status(500).json({
					error: "Unable to log in right now."
				});
			}
		}
	);

	app.post("/api/account/logout", async (req, res) => {
		await destroySession(req);
		res.clearCookie(
			appConfig.isProduction ? "__Host-torca.sid" : "torca.sid",
			{
				httpOnly: true,
				path: "/",
				sameSite: appConfig.crossSite ? "none" : "lax",
				secure: appConfig.isProduction
			}
		);
		res.json({ ok: true });
	});

	app.get("/api/account/me", requireCustomer, async (req, res) => {
		res.json({
			ok: true,
			customer: req.currentCustomer
		});
	});

	app.patch("/api/account/me", requireCustomer, async (req, res) => {
		try {
			const payload = accountProfileSchema.parse(req.body);
			const customer = req.currentCustomerDocument!;

			customer.name = payload.name;
			customer.phone = normalizeOptionalString(payload.phone);
			customer.city = normalizeOptionalString(payload.city);
			customer.country = payload.country.trim().toUpperCase();
			customer.province = normalizeOptionalString(payload.province);
			customer.postalCode = normalizeOptionalString(payload.postalCode);
			customer.address = normalizeOptionalString(payload.address);
			customer.preferredLocale = payload.preferredLocale;
			await customer.save();

			res.json({
				ok: true,
				customer: serializeCustomer(customer)
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}

			res.status(500).json({
				error: "Unable to update your profile right now."
			});
		}
	});

	app.get("/api/account/orders", requireCustomer, async (req, res) => {
		const customer = req.currentCustomerDocument!;
		await claimGuestOrdersForVerifiedCustomer(customer);
		const orders = await OrderRequest.find({ accountId: customer._id })
			.sort({ createdAt: -1 })
			.limit(100);

		res.json({
			ok: true,
			orders: orders.map(order => serializeCustomerOrder(order))
		});
	});

	app.get("/api/store/config", (_req, res) => {
		const checkoutEnabled = appConfig.onlineOrderingEnabled
			&& isCheckoutPaymentProviderConfigured();
		res.json({
			checkoutEnabled,
			currency: appConfig.storeCurrency,
			onlineOrderingEnabled: appConfig.onlineOrderingEnabled,
			paymentProvider: checkoutEnabled
				? appConfig.paymentProvider
				: "none",
			storeCountry: appConfig.storeCountry,
			shippingCountries: checkoutEnabled
				? getCheckoutShippingCountries()
				: [appConfig.storeCountry],
			turnstile: {
				enabled: appConfig.turnstile.enabled,
				siteKey: appConfig.turnstile.enabled
					? appConfig.turnstile.siteKey
					: null
			}
		});
	});

	app.get("/api/products", async (_req, res) => {
		const products = await Product.find({ status: "active" }).sort({
			sortOrder: 1,
			featured: -1,
			createdAt: 1
		});
		res.json(products.map(product => serializeProduct(product)));
	});

	app.get("/api/products/:slug", async (req, res) => {
		const product = await Product.findOne({
			slug: req.params.slug,
			status: "active"
		});

		if (!product) {
			res.status(404).json({ error: "Product not found" });
			return;
		}

		res.json(serializeProduct(product));
	});

	app.post("/api/contact", contactLimiter, async (req, res) => {
		try {
			const payload = contactRequestSchema.parse(req.body);
			if (appConfig.turnstile.enabled) {
				let accepted = false;
				try {
					accepted = Boolean(payload.turnstileToken)
						&& await verifyTurnstileToken(
							payload.turnstileToken!,
							getClientIp(req)
						);
				}
				catch (verificationError) {
					logOperationalError(
						"Turnstile verification failed",
						verificationError
					);
					res.status(503).json({
						code: "VERIFICATION_UNAVAILABLE",
						error: "Verification is temporarily unavailable. Please try again."
					});
					return;
				}

				if (!accepted) {
					res.status(400).json({
						code: "VERIFICATION_FAILED",
						error: "Please complete verification and try again."
					});
					return;
				}
			}
			const reference = createReference("TORCONTACT");
			const contactMessage = await ContactMessage.create({
				reference,
				name: payload.name,
				email: payload.email,
				subject: payload.subject || "Website contact",
				message: payload.message,
				locale: payload.locale,
				ipAddress: getClientIp(req),
				userAgent: req.get("user-agent")
			});

			let notificationSent = false;

			try {
				notificationSent = await sendContactNotification({
					reference,
					name: payload.name,
					email: payload.email,
					subject: payload.subject || "Website contact",
					message: payload.message
				});

				if (notificationSent) {
					await sendContactAutoReply({
						reference,
						name: payload.name,
						email: payload.email
					});
					contactMessage.notificationSent = true;
					await contactMessage.save();
				}
			}
			catch (emailError) {
				logOperationalError(
					"Failed to send contact notification",
					emailError
				);
			}

			res.status(201).json({
				ok: true,
				reference,
				notificationSent
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}

			logOperationalError("Failed to save contact message", error);
			res.status(500).json({
				error: "Unable to send your message right now. Please try again."
			});
		}
	});

	app.post("/api/cart", orderLimiter, async (req, res) => {
		if (rejectDisabledOnlineOrdering(res)) return;

		try {
			const payload = manualOrderSchema.parse(req.body);
			const authenticatedCustomer = await syncAuthenticatedCustomerFromOrder(
				req,
				payload.customer,
				payload.locale
			);
			const orderCustomer = {
				...payload.customer,
				email:
					authenticatedCustomer?.email
					|| payload.customer.email.trim().toLowerCase(),
				address: payload.customer.address || undefined,
				province: payload.customer.province || undefined,
				postalCode: payload.customer.postalCode || undefined,
				billingDocumentNumber:
					payload.customer.billingDocumentNumber.toUpperCase()
			};
			const reference = createReference("TORORDER");
			const { lineItems } = await getProductsForCartItems(
				payload.items,
				payload.locale
			);
			const quote = calculateQuote(
				lineItems.map(item => ({
					id: item.productId,
					name: item.name,
					price: item.unitPrice,
					quantity: item.quantity,
					trackInventory: item.trackInventory,
					inventoryQuantity: item.inventoryQuantity,
					allowBackorder: item.allowBackorder
				})),
				{
					city: payload.customer.city,
					country: payload.customer.country,
					province: payload.customer.province || undefined,
					postalCode: payload.customer.postalCode || undefined,
					deliveryMethod: payload.customer.deliveryMethod
				}
			);

			const order = await OrderRequest.create({
				reference,
				accountId: authenticatedCustomer?._id,
				customer: orderCustomer,
				items: lineItems,
				subtotal: quote.subtotal,
				shippingAmount: quote.shippingAmount,
				taxAmount: quote.taxAmount,
				totalAmount: quote.totalAmount,
				currency: quote.currency,
				note: payload.note || undefined,
				locale: payload.locale,
				status: "new",
				paymentStatus: "pending_review",
				fulfillmentStatus: "pending",
				checkoutMode: "manual",
				paymentProvider: "manual",
				shippingLabel: quote.shippingLabel,
				taxLabel: quote.taxLabel,
				ipAddress: getClientIp(req),
				userAgent: req.get("user-agent")
			});
			await reserveInventoryForOrder(order);

			let notificationSent = false;

			try {
				notificationSent = await sendOrderNotification({
					reference,
					customer: {
						name: orderCustomer.name,
						email: orderCustomer.email,
						phone: orderCustomer.phone,
						city: orderCustomer.city,
						address: orderCustomer.address || undefined,
						deliveryMethod: orderCustomer.deliveryMethod
					},
					items: lineItems.map(item => ({
						name: item.name,
						quantity: item.quantity,
						unitPrice: item.unitPrice,
						lineTotal: item.lineTotal
					})),
					subtotal: quote.subtotal,
					note: payload.note || undefined
				});

				if (notificationSent) {
					order.notificationSent = true;
					await order.save();
				}
			}
			catch (emailError) {
				logOperationalError(
					"Failed to send order notification",
					emailError
				);
			}

			res.status(201).json({
				ok: true,
				reference,
				notificationSent
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}
			if (error instanceof InventoryUnavailableError) {
				res.status(409).json({ error: error.message });
				return;
			}

			logOperationalError("Failed to save order request", error);
			res.status(500).json({
				error: "Unable to save your order right now. Please try again."
			});
		}
	});

	app.post("/api/checkout/quote", orderLimiter, async (req, res) => {
		if (rejectDisabledOnlineOrdering(res)) return;

		try {
			const payload = checkoutSessionSchema.parse(req.body);
			const { lineItems } = await getProductsForCartItems(
				payload.items,
				payload.locale
			);
			const quote = calculateQuote(
				lineItems.map(item => ({
					id: item.productId,
					name: item.name,
					price: item.unitPrice,
					quantity: item.quantity,
					trackInventory: item.trackInventory,
					inventoryQuantity: item.inventoryQuantity,
					allowBackorder: item.allowBackorder
				})),
				{
					city: payload.customer.city,
					country: payload.customer.country,
					province: payload.customer.province || undefined,
					postalCode: payload.customer.postalCode || undefined,
					deliveryMethod: payload.customer.deliveryMethod
				}
			);

			res.json({
				ok: true,
				quote
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}

			res.status(400).json({
				error: "Unable to calculate a quote right now."
			});
		}
	});

	app.post("/api/checkout/session", orderLimiter, async (req, res) => {
		if (rejectDisabledOnlineOrdering(res)) return;

		try {
			if (!isCheckoutPaymentProviderConfigured()) {
				res.status(503).json({
					error: "Checkout is temporarily unavailable."
				});
				return;
			}

			const payload = checkoutSessionSchema.parse(req.body);
			const authenticatedCustomer = await syncAuthenticatedCustomerFromOrder(
				req,
				payload.customer,
				payload.locale
			);
			const orderCustomer = {
				...payload.customer,
				email:
					authenticatedCustomer?.email
					|| payload.customer.email.trim().toLowerCase(),
				address: payload.customer.address || undefined,
				province: payload.customer.province || undefined,
				postalCode: payload.customer.postalCode || undefined,
				billingDocumentNumber:
					payload.customer.billingDocumentNumber.toUpperCase()
			};
			const reference = createReference("TORORDER");
			const checkoutStatusToken = randomBytes(24).toString("hex");
			const { lineItems } = await getProductsForCartItems(
				payload.items,
				payload.locale
			);
			const quote = calculateQuote(
				lineItems.map(item => ({
					id: item.productId,
					name: item.name,
					price: item.unitPrice,
					quantity: item.quantity,
					trackInventory: item.trackInventory,
					inventoryQuantity: item.inventoryQuantity,
					allowBackorder: item.allowBackorder
				})),
				{
					city: payload.customer.city,
					country: payload.customer.country,
					province: payload.customer.province || undefined,
					postalCode: payload.customer.postalCode || undefined,
					deliveryMethod: payload.customer.deliveryMethod
				}
			);

			const order = await OrderRequest.create({
				reference,
				accountId: authenticatedCustomer?._id,
				customer: orderCustomer,
				items: lineItems,
				subtotal: quote.subtotal,
				shippingAmount: quote.shippingAmount,
				taxAmount: quote.taxAmount,
				totalAmount: quote.totalAmount,
				currency: quote.currency,
				note: payload.note || undefined,
				locale: payload.locale,
				status: "checkout_started",
				paymentStatus: "pending",
				fulfillmentStatus: "pending",
				checkoutMode: appConfig.paymentProvider,
				checkoutStatusToken,
				paymentProvider: appConfig.paymentProvider,
				shippingLabel: quote.shippingLabel,
				taxLabel: quote.taxLabel,
				ipAddress: getClientIp(req),
				userAgent: req.get("user-agent")
			});
			const reservationExpiresAt = await reserveInventoryForOrder(order);

			const successUrl = buildFrontendUrl(
				appConfig.checkout.successPath,
				new URLSearchParams({ session_id: checkoutStatusToken })
			);
			const cancelUrl = buildFrontendUrl(
				appConfig.checkout.cancelPath,
				new URLSearchParams({ reference })
			);
			const responseUrl = new URL(
				appConfig.payPhone.responsePath,
				`${getBackendBaseUrl()}/`
			).toString();

			let checkoutSession;
			try {
				checkoutSession = await createPaymentCheckout({
					order: {
						id: order.id,
						reference,
						customer: {
							email: orderCustomer.email,
							phone: orderCustomer.phone,
							deliveryMethod: orderCustomer.deliveryMethod
						},
						items: lineItems.map(item => ({
							productId: item.productId,
							sku: item.sku,
							name: item.name,
							quantity: item.quantity,
							unitPrice: item.unitPrice
						}))
					},
					quote,
					expiresAt: reservationExpiresAt,
					successUrl,
					cancelUrl,
					responseUrl
				});
			}
			catch (error) {
				await releaseInventoryForOrder(order);
				await OrderRequest.updateOne(
					{ _id: order._id, paymentStatus: { $ne: "paid" } },
					{
						$set: {
							fulfillmentStatus: "cancelled",
							paymentStatus: "failed",
							status: "cancelled"
						}
					}
				);
				throw error;
			}

			order.checkoutMode = checkoutSession.provider;
			order.paymentProvider = checkoutSession.provider;
			order.checkoutSessionId = checkoutSession.sessionId;
			order.checkoutUrl = checkoutSession.checkoutUrl;
			await order.save();

			res.status(201).json({
				ok: true,
				reference,
				checkoutUrl: checkoutSession.checkoutUrl,
				sessionId: checkoutStatusToken,
				quote
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}
			if (error instanceof InventoryUnavailableError) {
				res.status(409).json({ error: error.message });
				return;
			}

			logOperationalError("Failed to create checkout session", error);
			res.status(500).json({
				error: "Unable to start checkout right now."
			});
		}
	});

	app.get("/api/checkout/payphone/return", orderLimiter, async (req, res) => {
		if (
			appConfig.paymentProvider !== "payphone"
			|| !isPayPhoneConfigured()
		) {
			res.status(503).json({ error: "PayPhone checkout is not configured" });
			return;
		}

		try {
			const payload = payPhoneReturnSchema.parse({
				id: req.query.id,
				clientTransactionId:
					req.query.clientTransactionId || req.query.clientTxId
			});
			const order = await OrderRequest.findOne({
				reference: payload.clientTransactionId,
				paymentProvider: "payphone"
			});
			if (!order) {
				res.status(404).json({ error: "Order not found" });
				return;
			}

			const successParams = new URLSearchParams({
				session_id: order.checkoutStatusToken || order.reference
			});
			if (order.paymentStatus === "paid") {
				res.redirect(
					303,
					buildFrontendUrl(appConfig.checkout.successPath, successParams)
				);
				return;
			}

			const confirmation = await confirmPayPhonePayment(
				payload.id,
				payload.clientTransactionId
			);
			assertPayPhoneConfirmationMatches(confirmation, {
				reference: order.reference,
				amountCents: Math.round(order.totalAmount * 100),
				currency: order.currency
			});
			const eventId = `payphone:${confirmation.transactionId}`;

			if (isPayPhonePaymentApproved(confirmation)) {
				await markOrderPaid(order);
				await OrderRequest.updateOne(
					{ _id: order._id },
					{
						$set: {
							paymentIntentId: String(confirmation.transactionId)
						},
						$addToSet: { webhookEvents: eventId }
					}
				);
				res.redirect(
					303,
					buildFrontendUrl(appConfig.checkout.successPath, successParams)
				);
				return;
			}

			if (isPayPhonePaymentCancelled(confirmation)) {
				await releaseInventoryForOrder(order);
				await OrderRequest.updateOne(
					{ _id: order._id, paymentStatus: { $ne: "paid" } },
					{
						$set: {
							status: "cancelled",
							paymentStatus: "failed",
							fulfillmentStatus: "cancelled",
							paymentIntentId: String(confirmation.transactionId)
						},
						$addToSet: { webhookEvents: eventId }
					}
				);
			}

			res.redirect(
				303,
				buildFrontendUrl(
					appConfig.checkout.cancelPath,
					new URLSearchParams({
						reference: order.reference,
						payment_status: isPayPhonePaymentCancelled(confirmation)
							? "cancelled"
							: "unconfirmed"
					})
				)
			);
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}

			logOperationalError("PayPhone confirmation failed", error);
			const reference = typeof req.query.clientTransactionId === "string"
				&& /^TORORDER-\d{14}-[A-F0-9]{10}$/.test(
					req.query.clientTransactionId
				)
				? req.query.clientTransactionId
				: "unavailable";
			res.redirect(
				303,
				buildFrontendUrl(
					appConfig.checkout.cancelPath,
					new URLSearchParams({
						reference,
						payment_status: "verification_error"
					})
				)
			);
		}
	});

	app.get("/api/checkout/session-status", orderLimiter, async (req, res) => {
		let sessionID: string;
		try {
			sessionID = checkoutStatusQuerySchema.parse(req.query).session_id;
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: "session_id is required" });
				return;
			}
			res.status(400).json({ error: "session_id is required" });
			return;
		}

		let order = await OrderRequest.findOne({ checkoutStatusToken: sessionID });
		if (!order && sessionID.startsWith("cs_")) {
			order = await OrderRequest.findOne({
				checkoutSessionId: sessionID,
				paymentProvider: "stripe"
			});
		}
		if (!order) {
			res.status(404).json({ error: "Order not found" });
			return;
		}

		let providerStatus: string | null
			= order.paymentProvider === "payphone" ? order.paymentStatus : null;

		try {
			providerStatus = await getPaymentProviderStatus(
				order.paymentProvider,
				order.checkoutSessionId || ""
			) || providerStatus;
		}
		catch (error) {
			logOperationalError(
				"Failed to read checkout session status",
				error
			);
		}

		res.json({
			ok: true,
			order: serializeCheckoutStatus(order),
			paymentProvider: order.paymentProvider,
			providerStatus,
			stripeStatus:
				order.paymentProvider === "stripe" ? providerStatus : null
		});
	});

	app.post(
		"/api/admin/login",
		expensiveAuthLimiter,
		adminLimiter,
		async (req, res) => {
			try {
				const payload = adminLoginSchema.parse(req.body);
				const admin = await Admin.findOne({
					email: payload.email.toLowerCase(),
					active: true
				}).select("+password");

				if (!admin) {
					await verifyPassword(dummyPasswordHash, payload.password);
					res.status(401).json({ error: "Invalid email or password" });
					return;
				}

				const isValidPassword = await (admin as any).comparePassword(
					payload.password
				);

				if (!isValidPassword) {
					res.status(401).json({ error: "Invalid email or password" });
					return;
				}

				await establishAdminSession(req, admin);
				req.currentAdminDocument = admin;
				await recordAdminAudit(req, "admin.login", "admin", admin.id);
				setCsrfResponseHeader(req, res);

				res.json({
					ok: true,
					admin: serializeAdmin(admin)
				});
			}
			catch (error) {
				if (rejectPasswordWorkOverload(error, res)) return;
				if (error instanceof z.ZodError) {
					res.status(400).json({ error: formatValidationError(error) });
					return;
				}

				res.status(500).json({ error: "Unable to log in right now." });
			}
		}
	);

	app.post("/api/admin/logout", requireAdmin, async (req, res) => {
		await recordAdminAudit(
			req,
			"admin.logout",
			"admin",
			req.currentAdminDocument!._id.toString()
		);
		await destroySession(req);
		res.clearCookie(
			appConfig.isProduction ? "__Host-torca.sid" : "torca.sid",
			{
				httpOnly: true,
				path: "/",
				sameSite: appConfig.crossSite ? "none" : "lax",
				secure: appConfig.isProduction
			}
		);
		res.json({ ok: true });
	});

	app.get("/api/admin/me", requireAdmin, async (req, res) => {
		res.json({
			ok: true,
			admin: req.currentAdmin
		});
	});

	app.get("/api/admin/dashboard", requireAdmin, async (_req, res) => {
		const [productCount, activeProductCount, orderCount, paidOrderCount, contactCount]
			= await Promise.all([
				Product.countDocuments(),
				Product.countDocuments({ status: "active" }),
				OrderRequest.countDocuments(),
				OrderRequest.countDocuments({ paymentStatus: "paid" }),
				ContactMessage.countDocuments()
			]);

		res.json({
			ok: true,
			stats: {
				productCount,
				activeProductCount,
				orderCount,
				paidOrderCount,
				contactCount
			}
		});
	});

	app.get("/api/admin/products", requireAdmin, async (_req, res) => {
		const products = await Product.find().sort({
			sortOrder: 1,
			status: 1,
			createdAt: 1
		});
		res.json({
			ok: true,
			products: products.map(product => serializeProduct(product))
		});
	});

	app.post("/api/admin/products", requireAdmin, async (req, res) => {
		try {
			const payload = adminProductSchema.parse(req.body);
			const { collection, ...productPayload } = payload;
			const product = await Product.create({
				...productPayload,
				collectionKey: collection,
				slug: payload.slug?.trim() || slugify(payload.name.en),
				origin: payload.origin || undefined,
				tastingNotes: normalizeStringArray(payload.tastingNotes),
				badges: normalizeStringArray(payload.badges),
				taxCode: payload.taxCode || undefined
			});
			await recordAdminAudit(
				req,
				"product.create",
				"product",
				product.id,
				{ sku: product.sku, slug: product.slug }
			);

			res.status(201).json({
				ok: true,
				product: serializeProduct(product)
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}
			if (isMongoDuplicateKeyError(error)) {
				res.status(409).json({ error: "Product slug or SKU already exists" });
				return;
			}

			res.status(500).json({ error: "Unable to create product right now." });
		}
	});

	app.put("/api/admin/products/:id", requireAdmin, async (req, res) => {
		try {
			const productId = singleRouteParam(req.params.id);
			if (!productId || !isValidDocumentId(productId)) {
				res.status(400).json({ error: "Invalid product id" });
				return;
			}
			const payload = adminProductSchema.parse(req.body);
			const product = await Product.findById(productId);

			if (!product) {
				res.status(404).json({ error: "Product not found" });
				return;
			}

			product.slug = payload.slug?.trim() || slugify(payload.name.en);
			product.sku = payload.sku;
			product.name = payload.name;
			product.shortDescription = payload.shortDescription;
			product.description = payload.description;
			product.price = payload.price;
			product.currency = payload.currency;
			product.weight = payload.weight;
			product.images = payload.images;
			product.collectionKey = payload.collection;
			product.origin = payload.origin || undefined;
			product.tastingNotes = normalizeStringArray(payload.tastingNotes);
			product.badges = normalizeStringArray(payload.badges);
			product.featured = payload.featured;
			product.status = payload.status;
			product.trackInventory = payload.trackInventory;
			product.inventoryQuantity = payload.inventoryQuantity;
			product.allowBackorder = payload.allowBackorder;
			product.lowStockThreshold = payload.lowStockThreshold;
			product.taxCode = payload.taxCode || undefined;
			product.sortOrder = payload.sortOrder;
			await product.save();
			await recordAdminAudit(
				req,
				"product.update",
				"product",
				product.id,
				{ sku: product.sku, slug: product.slug, status: product.status }
			);

			res.json({
				ok: true,
				product: serializeProduct(product)
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}
			if (isMongoDuplicateKeyError(error)) {
				res.status(409).json({ error: "Product slug or SKU already exists" });
				return;
			}

			res.status(500).json({ error: "Unable to update product right now." });
		}
	});

	app.delete("/api/admin/products/:id", requireAdmin, async (req, res) => {
		const productId = singleRouteParam(req.params.id);
		if (!productId || !isValidDocumentId(productId)) {
			res.status(400).json({ error: "Invalid product id" });
			return;
		}
		const product = await Product.findById(productId);
		if (!product) {
			res.status(404).json({ error: "Product not found" });
			return;
		}

		product.status = "archived";
		await product.save();
		await recordAdminAudit(
			req,
			"product.archive",
			"product",
			product.id,
			{ sku: product.sku, slug: product.slug }
		);

		res.json({ ok: true });
	});

	app.get("/api/admin/orders", requireAdmin, async (_req, res) => {
		const orders = await OrderRequest.find().sort({ createdAt: -1 }).limit(100);
		res.json({
			ok: true,
			orders: orders.map(order => serializeOrder(order))
		});
	});

	app.post("/api/admin/orders/:id/mark-paid", requireAdmin, async (req, res) => {
		try {
			const orderId = singleRouteParam(req.params.id);
			if (!orderId || !isValidDocumentId(orderId)) {
				res.status(400).json({ error: "Invalid order id" });
				return;
			}
			const order = await OrderRequest.findById(orderId);
			if (!order) {
				res.status(404).json({ error: "Order not found" });
				return;
			}
			if (order.checkoutMode !== "manual") {
				res.status(409).json({
					error: "Hosted payments must be confirmed by their provider"
				});
				return;
			}

			if (order.paymentStatus !== "paid") {
				await markOrderPaid(order);
			}
			const paidOrder = await OrderRequest.findById(orderId);
			if (!paidOrder) {
				res.status(404).json({ error: "Order not found" });
				return;
			}
			await recordAdminAudit(
				req,
				"order.mark-paid",
				"order",
				paidOrder.id,
				{
					checkoutMode: paidOrder.checkoutMode,
					paymentStatus: paidOrder.paymentStatus
				}
			);

			res.json({
				ok: true,
				order: serializeOrder(paidOrder)
			});
		}
		catch (error) {
			if (error instanceof InventoryUnavailableError) {
				res.status(409).json({ error: error.message });
				return;
			}
			logOperationalError("Failed to mark manual order paid", error);
			res.status(500).json({ error: "Unable to mark order paid right now." });
		}
	});

	app.post("/api/admin/orders/:id/invoice", requireAdmin, async (req, res) => {
		try {
			const orderId = singleRouteParam(req.params.id);
			if (!orderId || !isValidDocumentId(orderId)) {
				res.status(400).json({ error: "Invalid order id" });
				return;
			}
			const payload = adminInvoiceRecordSchema.parse(req.body);
			const order = await OrderRequest.findById(orderId);
			if (!order) {
				res.status(404).json({ error: "Order not found" });
				return;
			}
			if (order.paymentStatus !== "paid") {
				res.status(409).json({
					error: "Payment must be confirmed before recording an invoice"
				});
				return;
			}
			if (order.invoiceStatus === "issued") {
				if (
					order.invoiceNumber === payload.invoiceNumber
					&& order.invoiceAuthorization === payload.invoiceAuthorization
				) {
					res.json({ ok: true, order: serializeOrder(order) });
					return;
				}
				res.status(409).json({
					error: "Issued invoice records cannot be replaced; follow the credit-note procedure"
				});
				return;
			}

			order.invoiceStatus = "issued";
			order.invoiceProvider = "manual_sri";
			order.invoiceNumber = payload.invoiceNumber;
			order.invoiceAuthorization = payload.invoiceAuthorization;
			order.invoiceIssuedAt = new Date();
			await order.save();
			await recordAdminAudit(
				req,
				"order.invoice-recorded",
				"order",
				order.id,
				{
					invoiceNumber: order.invoiceNumber,
					invoiceProvider: order.invoiceProvider,
					invoiceStatus: order.invoiceStatus
				}
			);

			res.json({ ok: true, order: serializeOrder(order) });
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}
			logOperationalError("Failed to record order invoice", error);
			res.status(500).json({ error: "Unable to record the invoice right now." });
		}
	});

	app.patch("/api/admin/orders/:id", requireAdmin, async (req, res) => {
		try {
			const orderId = singleRouteParam(req.params.id);
			if (!orderId || !isValidDocumentId(orderId)) {
				res.status(400).json({ error: "Invalid order id" });
				return;
			}
			const payload = adminOrderUpdateSchema.parse(req.body);
			const order = await OrderRequest.findById(orderId);

			if (!order) {
				res.status(404).json({ error: "Order not found" });
				return;
			}
			if (
				(
					payload.status === "fulfilled"
					|| ["ready", "fulfilled"].includes(
						payload.fulfillmentStatus || ""
					)
				)
				&& order.paymentStatus !== "paid"
			) {
				res.status(409).json({
					error: "Payment must be confirmed before fulfillment"
				});
				return;
			}

			if (payload.status) order.status = payload.status;
			if (payload.fulfillmentStatus) {
				order.fulfillmentStatus = payload.fulfillmentStatus;
			}
			if (payload.note !== undefined) order.note = payload.note || undefined;
			if (
				payload.status === "cancelled"
				&& order.paymentStatus !== "paid"
			) {
				order.paymentStatus = "failed";
				await releaseInventoryForOrder(order);
			}

			await order.save();
			await recordAdminAudit(
				req,
				"order.update",
				"order",
				order.id,
				{
					status: order.status,
					paymentStatus: order.paymentStatus,
					fulfillmentStatus: order.fulfillmentStatus
				}
			);

			res.json({
				ok: true,
				order: serializeOrder(order)
			});
		}
		catch (error) {
			if (error instanceof z.ZodError) {
				res.status(400).json({ error: formatValidationError(error) });
				return;
			}

			res.status(500).json({ error: "Unable to update order right now." });
		}
	});

	app.get("/api/admin/messages", requireAdmin, async (_req, res) => {
		const messages = await ContactMessage.find().sort({ createdAt: -1 }).limit(100);
		res.json({
			ok: true,
			messages
		});
	});

	if (appConfig.serveFrontend && existsSync(staticDir)) {
		app.use(express.static(staticDir, { setHeaders: setStaticCacheHeaders }));

		app.use((req, res, next) => {
			if (req.method !== "GET") {
				next();
				return;
			}

			if (isReservedServerPath(req.path)) {
				next();
				return;
			}

			if (isStaticAssetRequestPath(req.path)) {
				next();
				return;
			}

			const htmlPath = resolveStaticHtmlRoute(staticDir, req.path);
			const notFoundHtmlPath = path.join(staticDir, "404", "index.html");
			const responseHtmlPath = htmlPath
				|| (existsSync(notFoundHtmlPath)
					? notFoundHtmlPath
					: path.join(staticDir, "index.html"));
			if (!htmlPath) {
				res.status(404);
			}
			setStaticCacheHeaders(res, responseHtmlPath);
			res.sendFile(responseHtmlPath);
		});
	}

	const server = app.listen(appConfig.port, appConfig.host, () => {
		console.log(
			`Server listening on ${appConfig.host}:${appConfig.port}!`
		);
	});
	server.requestTimeout = 30_000;
	server.headersTimeout = 15_000;
	server.keepAliveTimeout = 5000;
	server.maxHeadersCount = 100;
	server.maxRequestsPerSocket = 1000;

	const shutdown = async (signal: NodeJS.Signals) => {
		if (isShuttingDown) {
			return;
		}

		isShuttingDown = true;
		console.log(`${signal} received, shutting down gracefully...`);
		clearInterval(inventoryReconciliationTimer);
		const forceConnectionsClosed = setTimeout(() => {
			server.closeAllConnections();
		}, 20_000);
		forceConnectionsClosed.unref();
		const hardStop = setTimeout(() => {
			logOperationalError(
				"Graceful shutdown exceeded its 25 second deadline",
				new Error("shutdown deadline exceeded")
			);
			exit(1);
		}, 25_000);
		hardStop.unref();

		try {
			if (server.listening) {
				server.closeIdleConnections();
				await new Promise<void>((resolve, reject) => {
					server.close((error) => {
						if (error) {
							reject(error);
							return;
						}

						resolve();
					});
				});
			}

			if (mongoose.connection.readyState !== 0) {
				await mongoose.disconnect();
			}

			console.log("Graceful shutdown complete.");
			clearTimeout(forceConnectionsClosed);
			clearTimeout(hardStop);
			exit(0);
		}
		catch (error) {
			clearTimeout(forceConnectionsClosed);
			clearTimeout(hardStop);
			logOperationalError("Graceful shutdown failed", error);
			exit(1);
		}
	};

	process.once("SIGINT", () => {
		void shutdown("SIGINT");
	});
	process.once("SIGTERM", () => {
		void shutdown("SIGTERM");
	});
}

main().catch((error) => {
	logOperationalError("Server startup failed", error);
	exit(1);
});
