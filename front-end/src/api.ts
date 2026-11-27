import type {
	AxiosError,
	AxiosResponseHeaders,
	InternalAxiosRequestConfig,
	RawAxiosResponseHeaders
} from "axios";
import type {
	AccountAuthConfig,
	AccountLoginPayload,
	AccountProfilePayload,
	AccountSignupPayload,
	AccountSignupResponse,
	AdminDashboardStats,
	AdminUser,
	CheckoutSessionResponse,
	ContactMessageRecord,
	ContactRequestPayload,
	ContactResponse,
	CustomerAccount,
	EmailVerificationPayload,
	EmailVerificationRequestPayload,
	OrderRecord,
	OrderRequestPayload,
	OrderResponse,
	PasswordResetPayload,
	PasswordResetRequestPayload,
	Product,
	QuoteResponse,
	StoreConfig
} from "~/types";
import axios, { AxiosHeaders } from "axios";

const trailingSlashPattern = /\/$/;
const unsafeMethods = new Set(["delete", "patch", "post", "put"]);

const API_BASE_URL =
	import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "/api";

export const api = axios.create({
	baseURL: API_BASE_URL,
	withCredentials: true,
	headers: {
		"Content-Type": "application/json"
	}
});

interface CsrfRequestConfig extends InternalAxiosRequestConfig {
	_torcaCsrfRetried?: boolean;
}

let csrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;

const csrfClient = axios.create({
	baseURL: API_BASE_URL,
	withCredentials: true,
	headers: {
		Accept: "application/json"
	}
});

function captureCsrfToken(
	headers: AxiosResponseHeaders | RawAxiosResponseHeaders
): void {
	const nextToken =
		headers instanceof AxiosHeaders
			? headers.get("x-csrf-token")
			: headers["x-csrf-token"];
	if (typeof nextToken === "string" && nextToken) {
		csrfToken = nextToken;
	}
}

async function refreshCsrfToken(): Promise<string> {
	if (!csrfRequest) {
		csrfRequest = csrfClient
			.get<{ ok: true; csrfToken: string }>("/security/csrf")
			.then(response => {
				captureCsrfToken(response.headers);
				csrfToken = response.data.csrfToken;
				return response.data.csrfToken;
			})
			.finally(() => {
				csrfRequest = null;
			});
	}
	return csrfRequest;
}

api.interceptors.request.use(async config => {
	if (unsafeMethods.has(String(config.method || "get").toLowerCase())) {
		const token = csrfToken || (await refreshCsrfToken());
		config.headers = AxiosHeaders.from(config.headers);
		config.headers.set("X-CSRF-Token", token);
	}
	return config;
});

api.interceptors.response.use(
	response => {
		captureCsrfToken(response.headers);
		return response;
	},
	async (error: AxiosError<{ code?: string }>) => {
		const config = error.config as CsrfRequestConfig | undefined;
		if (
			config &&
			!config._torcaCsrfRetried &&
			error.response?.status === 403 &&
			error.response.data?.code === "CSRF_TOKEN_INVALID"
		) {
			config._torcaCsrfRetried = true;
			csrfToken = null;
			const token = await refreshCsrfToken();
			config.headers = AxiosHeaders.from(config.headers);
			config.headers.set("X-CSRF-Token", token);
			return api.request(config);
		}
		return Promise.reject(error);
	}
);

export function resolveApiUrl(path: string): string {
	const base = String(api.defaults.baseURL || "/api").replace(
		trailingSlashPattern,
		""
	);
	const suffix = path.startsWith("/") ? path : `/${path}`;
	return `${base}${suffix}`;
}

export async function fetchStoreConfig(): Promise<StoreConfig> {
	const { data } = await api.get<StoreConfig>("/store/config");
	return data;
}

export async function fetchProducts(): Promise<Product[]> {
	const { data } = await api.get<Product[]>("/products");
	return data;
}

export async function fetchProductBySlug(slug: string): Promise<Product> {
	const { data } = await api.get<Product>(`/products/${slug}`);
	return data;
}

export async function saveOrderRequest(
	payload: OrderRequestPayload
): Promise<OrderResponse> {
	const { data } = await api.post<OrderResponse>("/cart", payload);
	return data;
}

export async function fetchCheckoutQuote(
	payload: OrderRequestPayload
): Promise<QuoteResponse> {
	const { data } = await api.post<QuoteResponse>("/checkout/quote", payload);
	return data;
}

export async function createCheckoutSession(
	payload: OrderRequestPayload
): Promise<CheckoutSessionResponse> {
	const { data } = await api.post<CheckoutSessionResponse>(
		"/checkout/session",
		payload
	);
	return data;
}

export async function fetchCheckoutSessionStatus(sessionId: string): Promise<{
	ok: true;
	order: Pick<
		OrderRecord,
		"reference" | "paymentStatus" | "fulfillmentStatus"
	>;
	paymentProvider: "manual" | "payphone" | "stripe";
	providerStatus: string | null;
	stripeStatus: string | null;
}> {
	const { data } = await api.get("/checkout/session-status", {
		params: {
			session_id: sessionId
		}
	});
	return data;
}

export async function sendContactMessage(
	payload: ContactRequestPayload
): Promise<ContactResponse> {
	const { data } = await api.post<ContactResponse>("/contact", payload);
	return data;
}

export async function signupAccount(
	payload: AccountSignupPayload
): Promise<AccountSignupResponse> {
	const { data } = await api.post<AccountSignupResponse>(
		"/account/signup",
		payload
	);
	return data;
}

export async function loginAccount(payload: AccountLoginPayload): Promise<{
	ok: true;
	customer: CustomerAccount;
}> {
	const { data } = await api.post("/account/login", payload);
	return data;
}

export async function logoutAccount(): Promise<void> {
	await api.post("/account/logout");
	csrfToken = null;
}

export async function fetchAccountMe(): Promise<{
	ok: true;
	customer: CustomerAccount;
}> {
	const { data } = await api.get("/account/me");
	return data;
}

export async function updateAccountProfile(
	payload: AccountProfilePayload
): Promise<{
	ok: true;
	customer: CustomerAccount;
}> {
	const { data } = await api.patch("/account/me", payload);
	return data;
}

export async function fetchAccountOrders(): Promise<{
	ok: true;
	orders: OrderRecord[];
}> {
	const { data } = await api.get("/account/orders");
	return data;
}

export async function fetchAccountAuthConfig(): Promise<AccountAuthConfig> {
	const { data } = await api.get<AccountAuthConfig>("/account/auth/options");
	return data;
}

export async function requestPasswordReset(
	payload: PasswordResetRequestPayload
): Promise<{
	ok: true;
	deliveryAvailable: boolean;
}> {
	const { data } = await api.post("/account/password/forgot", payload);
	return data;
}

export async function confirmPasswordReset(
	payload: PasswordResetPayload
): Promise<{
	ok: true;
	customer: CustomerAccount;
}> {
	const { data } = await api.post("/account/password/reset", payload);
	return data;
}

export function requestEmailVerification(): Promise<{
	ok: true;
	alreadyVerified: boolean;
	deliveryAvailable: boolean;
}>;

export function requestEmailVerification(
	payload: EmailVerificationRequestPayload
): Promise<{
	ok: true;
	alreadyVerified: boolean;
	deliveryAvailable: boolean;
}>;

export async function requestEmailVerification(
	payload: EmailVerificationRequestPayload = {}
): Promise<{
	ok: true;
	alreadyVerified: boolean;
	deliveryAvailable: boolean;
}> {
	const { data } = await api.post("/account/verify-email/request", payload);
	return data;
}

export async function confirmEmailVerification(
	payload: EmailVerificationPayload
): Promise<{
	ok: true;
}> {
	const { data } = await api.post("/account/verify-email/confirm", payload);
	return data;
}

export async function adminLogin(payload: {
	email: string;
	password: string;
}): Promise<{
	ok: true;
	admin: AdminUser;
}> {
	const { data } = await api.post("/admin/login", payload);
	return data;
}

export async function adminLogout(): Promise<void> {
	await api.post("/admin/logout");
	csrfToken = null;
}

export async function fetchAdminMe(): Promise<{
	ok: true;
	admin: AdminUser;
}> {
	const { data } = await api.get("/admin/me");
	return data;
}

export async function fetchAdminDashboard(): Promise<{
	ok: true;
	stats: AdminDashboardStats;
}> {
	const { data } = await api.get("/admin/dashboard");
	return data;
}

export async function fetchAdminProducts(): Promise<{
	ok: true;
	products: Product[];
}> {
	const { data } = await api.get("/admin/products");
	return data;
}

export async function createAdminProduct(payload: Partial<Product>): Promise<{
	ok: true;
	product: Product;
}> {
	const { data } = await api.post("/admin/products", payload);
	return data;
}

export async function updateAdminProduct(
	id: string,
	payload: Partial<Product>
): Promise<{
	ok: true;
	product: Product;
}> {
	const { data } = await api.put(`/admin/products/${id}`, payload);
	return data;
}

export async function archiveAdminProduct(id: string): Promise<void> {
	await api.delete(`/admin/products/${id}`);
}

export async function fetchAdminOrders(): Promise<{
	ok: true;
	orders: OrderRecord[];
}> {
	const { data } = await api.get("/admin/orders");
	return data;
}

export async function markAdminOrderPaid(id: string): Promise<{
	ok: true;
	order: OrderRecord;
}> {
	const { data } = await api.post(`/admin/orders/${id}/mark-paid`);
	return data;
}

export async function recordAdminOrderInvoice(
	id: string,
	payload: { invoiceNumber: string; invoiceAuthorization: string }
): Promise<{
	ok: true;
	order: OrderRecord;
}> {
	const { data } = await api.post(`/admin/orders/${id}/invoice`, payload);
	return data;
}

export async function updateAdminOrder(
	id: string,
	payload: Partial<OrderRecord>
): Promise<{
	ok: true;
	order: OrderRecord;
}> {
	const { data } = await api.patch(`/admin/orders/${id}`, payload);
	return data;
}

export async function fetchAdminMessages(): Promise<{
	ok: true;
	messages: ContactMessageRecord[];
}> {
	const { data } = await api.get("/admin/messages");
	return data;
}

export function getApiErrorMessage(
	error: unknown,
	fallbackMessage: string
): string {
	if (axios.isAxiosError(error)) {
		const responseData = error.response?.data;

		if (!responseData || typeof responseData !== "object") {
			if (typeof responseData === "string" && responseData.trim()) {
				return responseData;
			}
			if (error.message) return error.message;
			return fallbackMessage;
		}

		if ("error" in responseData && typeof responseData.error === "string") {
			return responseData.error;
		}

		if (error.message) return error.message;
	}

	if (error instanceof Error && error.message) {
		return error.message;
	}

	return fallbackMessage;
}
