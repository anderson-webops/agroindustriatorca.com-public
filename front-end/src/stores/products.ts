import type { Product } from "~/types";
import { defineStore } from "pinia";
import { fetchProducts } from "~/api";
import { defaultProducts } from "~/data/defaultProducts";

interface ProductState {
	products: Product[];
	status: "idle" | "loading" | "loaded" | "error";
	error: string | null;
}

export const useProductStore = defineStore("product", {
	state: (): ProductState => ({
		products: defaultProducts,
		status: "idle",
		error: null
	}),
	getters: {
		featuredProducts: (state): Product[] =>
			state.products.filter(product => product.featured).slice(0, 3),
		getById:
			state =>
			(id: string): Product | undefined =>
				state.products.find(product => product.id === id),
		getBySlug:
			state =>
			(slug: string): Product | undefined =>
				state.products.find(
					product => product.slug === slug || product.id === slug
				)
	},
	actions: {
		async loadProducts(force = false): Promise<void> {
			if (this.status === "loading") return;
			if (!force && this.status === "loaded") return;

			this.status = "loading";
			this.error = null;

			if (import.meta.env.SSR) {
				this.status = "loaded";
				return;
			}

			try {
				this.products = await fetchProducts();
				this.status = "loaded";
			} catch (error) {
				// Keep the bundled catalog usable when a static preview has no API.
				this.error =
					error instanceof Error
						? error.message
						: "Unable to load products";
				this.status = "error";
			}
		}
	}
});
