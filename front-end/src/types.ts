import type { ViteSSGContext } from "vite-ssg";

export type UserModule = (ctx: ViteSSGContext) => void;

export interface LocalizedString {
	es: string;
	en: string;

	[key: string]: string;
}

export type ProductCollection = "bars" | "pantry" | "gifts";

export interface Product {
	id: string;
	adminId?: string;
	slug?: string;
	sku: string;
	name: LocalizedString;
	shortDescription: LocalizedString;
	description: LocalizedString;
	price: number;
	currency?: string;
	weight: string;
	image: string;
	images?: string[];
	collection?: ProductCollection;
	origin?: string;
	tastingNotes?: string[];
	badges?: string[];
	featured?: boolean;
	status?: "draft" | "active" | "archived";
	trackInventory?: boolean;
	inventoryQuantity?: number;
	allowBackorder?: boolean;
	lowStockThreshold?: number;
	inStock?: boolean;
	sortOrder?: number;
	updatedAt?: string;
}

export interface CartItem {
	productId: string;
	quantity: number;
	product: Product;
}

export interface VisitListItem {
	productId: string;
	quantity: number;
	product: Product;
}

export interface OrderCustomer {
	name: string;
	email: string;
	phone: string;
	city: string;
	country: string;
	province?: string;
	postalCode?: string;
	address?: string;
	billingName: string;
	billingDocumentType: "cedula" | "ruc" | "passport";
	billingDocumentNumber: string;
	deliveryMethod: "delivery" | "pickup";
}

export interface OrderRequestPayload {
	customer: OrderCustomer;
	items: Array<{
		productId: string;
		quantity: number;
	}>;
	note?: string;
	locale: string;
}

export interface OrderResponse {
	ok: true;
	reference: string;
	notificationSent: boolean;
}

export interface Quote {
	subtotal: number;
	shippingAmount: number;
	taxAmount: number;
	totalAmount: number;
	currency: string;
	shippingLabel: string;
	taxLabel: string;
}

export interface QuoteResponse {
	ok: true;
	quote: Quote;
}

export interface CheckoutSessionResponse {
	ok: true;
	reference: string;
	checkoutUrl: string;
	sessionId: string;
	quote: Quote;
}

export interface StoreConfig {
	checkoutEnabled: boolean;
	currency: string;
	onlineOrderingEnabled: boolean;
	paymentProvider: "none" | "payphone" | "stripe";
	storeCountry: string;
	shippingCountries: string[];
	turnstile: {
		enabled: boolean;
		siteKey: string | null;
	};
}

export interface CustomerAuthProviderLink {
	provider: string;
	connectedAt?: string;
}

export interface CustomerAccount {
	id: string;
	name: string;
	email: string;
	phone: string;
	city: string;
	country: string;
	province: string;
	postalCode: string;
	address: string;
	preferredLocale: string;
	emailVerifiedAt?: string;
	authProviders: CustomerAuthProviderLink[];
	role: string;
	createdAt?: string;
	updatedAt?: string;
	lastLoginAt?: string;
}

export interface ContactRequestPayload {
	name: string;
	email: string;
	subject?: string;
	message: string;
	locale: string;
	turnstileToken?: string;
}

export interface ContactResponse {
	ok: true;
	reference: string;
	notificationSent: boolean;
}

export interface AccountSignupPayload {
	name: string;
	email: string;
	password: string;
	phone?: string;
	city?: string;
	country: string;
	province?: string;
	postalCode?: string;
	address?: string;
	locale: string;
}

export interface AccountLoginPayload {
	email: string;
	password: string;
}

export interface AccountSignupResponse {
	ok: true;
	authenticated: boolean;
	customer: CustomerAccount;
	deliveryAvailable: boolean;
	verificationEmailSent: boolean;
}

export interface AccountProfilePayload {
	name: string;
	phone?: string;
	city?: string;
	country: string;
	province?: string;
	postalCode?: string;
	address?: string;
	preferredLocale: string;
}

export interface AccountAuthProviderOption {
	id: string;
	enabled: boolean;
	startPath: string;
}

export interface AccountAuthConfig {
	ok: true;
	emailVerificationEnforced: boolean;
	passwordResetEnabled: boolean;
	providers: AccountAuthProviderOption[];
}

export interface PasswordResetRequestPayload {
	email: string;
}

export interface PasswordResetPayload {
	token: string;
	password: string;
}

export interface EmailVerificationPayload {
	token: string;
}

export interface EmailVerificationRequestPayload {
	email?: string;
}

export interface AdminUser {
	_id?: string;
	id?: string;
	name: string;
	email: string;
	role: string;
}

export interface AdminDashboardStats {
	productCount: number;
	activeProductCount: number;
	orderCount: number;
	paidOrderCount: number;
	contactCount: number;
}

export interface OrderRecord {
	id: string;
	reference: string;
	accountId?: string;
	customer: OrderCustomer;
	items: Array<{
		productId: string;
		sku: string;
		name: string;
		quantity: number;
		unitPrice: number;
		lineTotal: number;
		weight?: string;
	}>;
	subtotal: number;
	shippingAmount: number;
	taxAmount: number;
	totalAmount: number;
	currency: string;
	note?: string;
	locale: string;
	status: string;
	paymentStatus: string;
	fulfillmentStatus: string;
	checkoutMode: string;
	checkoutSessionId?: string;
	checkoutUrl?: string;
	paymentProvider: string;
	shippingLabel?: string;
	taxLabel?: string;
	notificationSent: boolean;
	createdAt: string;
	updatedAt: string;
	paidAt?: string;
	invoiceStatus: "not_required" | "pending" | "issued" | "failed";
	invoiceProvider?: string;
	invoiceNumber?: string;
	invoiceAuthorization?: string;
	invoiceIssuedAt?: string;
}

export interface ContactMessageRecord {
	_id: string;
	reference: string;
	name: string;
	email: string;
	subject: string;
	message: string;
	locale: string;
	status: string;
	notificationSent: boolean;
	createdAt: string;
	updatedAt: string;
}
