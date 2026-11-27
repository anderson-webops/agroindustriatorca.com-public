import type { CartItem, OrderCustomer, Product, Quote } from "~/types";
import { defineStore } from "pinia";
import {
	createCheckoutSession,
	fetchCheckoutQuote,
	getApiErrorMessage,
	saveOrderRequest
} from "~/api";

const STORAGE_KEY = "torca-cart-v1";

interface CartState {
	items: CartItem[];
	status: "idle" | "quoting" | "saving" | "redirecting" | "saved" | "error";
	error: string | null;
	lastSavedAt: string | null;
	lastReference: string | null;
	quote: Quote | null;
	lastCheckoutUrl: string | null;
	lastSessionId: string | null;
}

function readCartFromStorage(): CartItem[] {
	if (typeof window === "undefined") return [];
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw) as CartItem[];
		if (!Array.isArray(parsed)) return [];
		return parsed.map(item => ({
			...item,
			quantity: Number(item.quantity) || 1
		}));
	} catch (error) {
		console.warn("Could not parse cart from storage", error);
		return [];
	}
}

function writeCartToStorage(items: CartItem[]): void {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export const useCartStore = defineStore("cart", {
	state: (): CartState => ({
		items: readCartFromStorage(),
		status: "idle",
		error: null,
		lastSavedAt: null,
		lastReference: null,
		quote: null,
		lastCheckoutUrl: null,
		lastSessionId: null
	}),
	getters: {
		totalItems: (state): number =>
			state.items.reduce((acc, item) => acc + item.quantity, 0),
		subtotal: (state): number =>
			state.items.reduce(
				(acc, item) => acc + item.quantity * item.product.price,
				0
			),
		hasItems(): boolean {
			return this.items.length > 0;
		}
	},
	actions: {
		addItem(product: Product): void {
			const existing = this.items.find(
				item => item.productId === product.id
			);
			if (existing) {
				existing.quantity += 1;
			} else {
				this.items.push({
					productId: product.id,
					quantity: 1,
					product
				});
			}
			this.quote = null;
			writeCartToStorage(this.items);
		},
		hydrateFromStorage(): void {
			const storedItems = readCartFromStorage();
			if (storedItems.length > 0 || this.items.length === 0) {
				this.items = storedItems;
			}
		},
		removeItem(productId: string): void {
			this.items = this.items.filter(
				item => item.productId !== productId
			);
			this.quote = null;
			writeCartToStorage(this.items);
		},
		updateQuantity(productId: string, quantity: number): void {
			const item = this.items.find(
				cartItem => cartItem.productId === productId
			);
			if (!item) return;
			const sanitizedQuantity = Number(quantity);
			if (Number.isNaN(sanitizedQuantity) || sanitizedQuantity < 1) {
				this.removeItem(productId);
				return;
			}
			item.quantity = Math.min(99, sanitizedQuantity);
			this.quote = null;
			writeCartToStorage(this.items);
		},
		clearCart(): void {
			this.items = [];
			this.quote = null;
			this.lastCheckoutUrl = null;
			this.lastSessionId = null;
			writeCartToStorage(this.items);
		},
		async refreshQuote(payload: {
			customer: OrderCustomer;
			locale: string;
			note?: string;
		}): Promise<Quote> {
			if (!this.hasItems) {
				throw new Error("Your cart is empty.");
			}

			this.status = "quoting";
			this.error = null;

			try {
				const response = await fetchCheckoutQuote({
					customer: payload.customer,
					items: this.items.map(item => ({
						productId: item.productId,
						quantity: item.quantity
					})),
					note: payload.note,
					locale: payload.locale
				});

				this.quote = response.quote;
				this.status = "idle";
				return response.quote;
			} catch (error) {
				this.status = "error";
				this.error = getApiErrorMessage(
					error,
					"Unable to calculate a quote right now."
				);
				throw error;
			}
		},
		async persistCart(payload: {
			note?: string;
			customer: OrderCustomer;
			locale: string;
		}): Promise<void> {
			if (!this.hasItems) return;
			this.status = "saving";
			this.error = null;

			try {
				const response = await saveOrderRequest({
					customer: payload.customer,
					items: this.items.map(item => ({
						productId: item.productId,
						quantity: item.quantity
					})),
					note: payload.note,
					locale: payload.locale
				});

				this.status = "saved";
				this.lastSavedAt = new Date().toISOString();
				this.lastReference = response.reference;
			} catch (error) {
				console.error("Error persisting cart", error);
				this.status = "error";
				this.error = getApiErrorMessage(
					error,
					"Unable to save your order right now."
				);
				throw error;
			}
		},
		async startCheckout(payload: {
			note?: string;
			customer: OrderCustomer;
			locale: string;
		}): Promise<{
			reference: string;
			checkoutUrl: string;
			sessionId: string;
		}> {
			if (!this.hasItems) {
				throw new Error("Your cart is empty.");
			}

			this.status = "redirecting";
			this.error = null;

			try {
				const response = await createCheckoutSession({
					customer: payload.customer,
					items: this.items.map(item => ({
						productId: item.productId,
						quantity: item.quantity
					})),
					note: payload.note,
					locale: payload.locale
				});

				this.quote = response.quote;
				this.lastReference = response.reference;
				this.lastCheckoutUrl = response.checkoutUrl;
				this.lastSessionId = response.sessionId;
				this.status = "saved";

				return {
					reference: response.reference,
					checkoutUrl: response.checkoutUrl,
					sessionId: response.sessionId
				};
			} catch (error) {
				this.status = "error";
				this.error = getApiErrorMessage(
					error,
					"Unable to start checkout right now."
				);
				throw error;
			}
		}
	}
});
