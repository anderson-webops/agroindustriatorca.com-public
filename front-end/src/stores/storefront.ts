import type { StoreConfig } from "~/types";
import { defineStore } from "pinia";
import { fetchStoreConfig } from "~/api";

interface StorefrontState {
	config: StoreConfig;
	status: "idle" | "loading" | "loaded" | "error";
	error: string | null;
}

let configRequest: Promise<StoreConfig> | null = null;

function catalogOnlyConfig(): StoreConfig {
	return {
		checkoutEnabled: false,
		currency: "USD",
		onlineOrderingEnabled: false,
		paymentProvider: "none",
		storeCountry: "EC",
		shippingCountries: ["EC"],
		turnstile: {
			enabled: false,
			siteKey: null
		}
	};
}

export const useStorefrontStore = defineStore("storefront", {
	state: (): StorefrontState => ({
		config: catalogOnlyConfig(),
		status: "idle",
		error: null
	}),
	getters: {
		onlineOrderingEnabled: state => state.config.onlineOrderingEnabled
	},
	actions: {
		async loadConfig(force = false): Promise<void> {
			if (this.status === "loading") {
				await configRequest;
				return;
			}
			if (!force && this.status === "loaded") return;

			this.status = "loading";
			this.error = null;

			if (import.meta.env.SSR) {
				this.status = "loaded";
				return;
			}

			try {
				configRequest = fetchStoreConfig();
				const config = await configRequest;
				const onlineOrderingEnabled =
					config.onlineOrderingEnabled === true;

				this.config = {
					...config,
					checkoutEnabled:
						onlineOrderingEnabled &&
						config.checkoutEnabled === true,
					onlineOrderingEnabled,
					paymentProvider: ["payphone", "stripe"].includes(
						config.paymentProvider
					)
						? config.paymentProvider
						: "none",
					turnstile: {
						enabled:
							config.turnstile?.enabled === true &&
							typeof config.turnstile.siteKey === "string",
						siteKey:
							typeof config.turnstile?.siteKey === "string"
								? config.turnstile.siteKey
								: null
					}
				};
				this.status = "loaded";
			} catch (error) {
				this.config = catalogOnlyConfig();
				this.error =
					error instanceof Error
						? error.message
						: "Unable to load store configuration";
				this.status = "error";
			} finally {
				configRequest = null;
			}
		}
	}
});
