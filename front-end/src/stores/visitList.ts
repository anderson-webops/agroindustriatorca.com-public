import type { Product, VisitListItem } from "~/types";
import { defineStore } from "pinia";

export const VISIT_LIST_STORAGE_KEY = "torca-visit-list-v1";

interface VisitListState {
	items: VisitListItem[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isLocalizedString(value: unknown): boolean {
	return (
		isRecord(value) &&
		typeof value.es === "string" &&
		typeof value.en === "string"
	);
}

function isProductSnapshot(value: unknown): value is Product {
	if (!isRecord(value)) return false;

	return (
		typeof value.id === "string" &&
		typeof value.sku === "string" &&
		isLocalizedString(value.name) &&
		isLocalizedString(value.shortDescription) &&
		isLocalizedString(value.description) &&
		typeof value.price === "number" &&
		Number.isFinite(value.price) &&
		value.price >= 0 &&
		typeof value.weight === "string" &&
		typeof value.image === "string"
	);
}

export function sanitizeVisitList(value: unknown): VisitListItem[] {
	if (!Array.isArray(value)) return [];

	const items = new Map<string, VisitListItem>();
	for (const candidate of value) {
		if (!isRecord(candidate)) continue;
		if (typeof candidate.productId !== "string") continue;
		if (!isProductSnapshot(candidate.product)) continue;

		const productId = candidate.productId.trim();
		if (!productId || productId !== candidate.product.id) continue;

		const rawQuantity = Number(candidate.quantity);
		const quantity = Number.isFinite(rawQuantity)
			? Math.min(99, Math.max(1, Math.trunc(rawQuantity)))
			: 1;
		const existing = items.get(productId);
		if (existing) {
			existing.quantity = Math.min(99, existing.quantity + quantity);
		} else {
			items.set(productId, {
				productId,
				quantity,
				product: candidate.product
			});
		}
	}

	return [...items.values()];
}

function readVisitListFromStorage(): VisitListItem[] {
	if (typeof window === "undefined") return [];

	try {
		const raw = window.localStorage.getItem(VISIT_LIST_STORAGE_KEY);
		return raw ? sanitizeVisitList(JSON.parse(raw)) : [];
	} catch (error) {
		console.warn("Could not read the store visit list", error);
		return [];
	}
}

function writeVisitListToStorage(items: VisitListItem[]): void {
	if (typeof window === "undefined") return;

	try {
		window.localStorage.setItem(
			VISIT_LIST_STORAGE_KEY,
			JSON.stringify(items)
		);
	} catch (error) {
		console.warn("Could not save the store visit list", error);
	}
}

export const useVisitListStore = defineStore("visit-list", {
	state: (): VisitListState => ({
		items: readVisitListFromStorage()
	}),
	getters: {
		totalItems: state =>
			state.items.reduce((total, item) => total + item.quantity, 0),
		referenceSubtotal: state =>
			state.items.reduce(
				(total, item) => total + item.quantity * item.product.price,
				0
			),
		hasItems: state => state.items.length > 0
	},
	actions: {
		addItem(product: Product): void {
			const existing = this.items.find(
				item => item.productId === product.id
			);
			if (existing) {
				existing.quantity = Math.min(99, existing.quantity + 1);
				existing.product = product;
			} else {
				this.items.push({
					productId: product.id,
					quantity: 1,
					product
				});
			}
			writeVisitListToStorage(this.items);
		},
		hydrateFromStorage(): void {
			this.items = readVisitListFromStorage();
		},
		removeItem(productId: string): void {
			this.items = this.items.filter(
				item => item.productId !== productId
			);
			writeVisitListToStorage(this.items);
		},
		updateQuantity(productId: string, quantity: number): void {
			const item = this.items.find(
				entry => entry.productId === productId
			);
			if (!item) return;

			const nextQuantity = Math.trunc(Number(quantity));
			if (!Number.isFinite(nextQuantity) || nextQuantity < 1) {
				this.removeItem(productId);
				return;
			}
			item.quantity = Math.min(99, nextQuantity);
			writeVisitListToStorage(this.items);
		},
		syncProducts(products: Product[]): void {
			const productsById = new Map<string, Product>();
			for (const product of products) {
				productsById.set(product.id, product);
				if (product.slug) productsById.set(product.slug, product);
			}

			this.items = this.items.flatMap(item => {
				const currentProduct = productsById.get(item.productId);
				return currentProduct
					? [{ ...item, product: currentProduct }]
					: [];
			});
			writeVisitListToStorage(this.items);
		},
		clear(): void {
			this.items = [];
			writeVisitListToStorage(this.items);
		}
	}
});
