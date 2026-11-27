import type {
	AccountLoginPayload,
	AccountProfilePayload,
	AccountSignupPayload,
	AccountSignupResponse,
	CustomerAccount,
	OrderRecord
} from "~/types";
import { acceptHMRUpdate, defineStore } from "pinia";
import {
	fetchAccountMe,
	fetchAccountOrders,
	getApiErrorMessage,
	loginAccount,
	logoutAccount,
	signupAccount,
	updateAccountProfile
} from "~/api";

export const useUserStore = defineStore("user", () => {
	const account = ref<CustomerAccount | null>(null);
	const orders = ref<OrderRecord[]>([]);
	const initialized = ref(false);
	const status = ref<"idle" | "loading" | "ready" | "error">("idle");
	const ordersStatus = ref<"idle" | "loading" | "ready" | "error">("idle");
	const error = ref<string | null>(null);

	const isAuthenticated = computed(() => Boolean(account.value));

	async function loadAccount(force = false): Promise<void> {
		if (status.value === "loading") return;
		if (!force && initialized.value) return;

		status.value = "loading";
		error.value = null;

		try {
			const response = await fetchAccountMe();
			account.value = response.customer;
			status.value = "ready";
		} catch (err: any) {
			if (
				err?.response?.status === 401 ||
				err?.response?.data?.code === "EMAIL_VERIFICATION_REQUIRED"
			) {
				account.value = null;
				status.value = "ready";
			} else {
				account.value = null;
				error.value = getApiErrorMessage(
					err,
					"Unable to load your account."
				);
				status.value = "error";
			}
		} finally {
			initialized.value = true;
		}
	}

	async function signup(
		payload: AccountSignupPayload
	): Promise<AccountSignupResponse> {
		const response = await signupAccount(payload);
		account.value = response.authenticated ? response.customer : null;
		orders.value = [];
		initialized.value = true;
		status.value = "ready";
		error.value = null;
		return response;
	}

	async function login(
		payload: AccountLoginPayload
	): Promise<CustomerAccount> {
		const response = await loginAccount(payload);
		account.value = response.customer;
		orders.value = [];
		initialized.value = true;
		status.value = "ready";
		error.value = null;
		return response.customer;
	}

	async function logout(): Promise<void> {
		try {
			await logoutAccount();
		} finally {
			account.value = null;
			orders.value = [];
			initialized.value = true;
			status.value = "ready";
			error.value = null;
		}
	}

	async function saveProfile(
		payload: AccountProfilePayload
	): Promise<CustomerAccount> {
		const response = await updateAccountProfile(payload);
		account.value = response.customer;
		status.value = "ready";
		error.value = null;
		return response.customer;
	}

	async function loadOrders(force = false): Promise<void> {
		if (!account.value) {
			orders.value = [];
			ordersStatus.value = "idle";
			return;
		}

		if (ordersStatus.value === "loading") return;
		if (!force && ordersStatus.value === "ready") return;

		ordersStatus.value = "loading";

		try {
			const response = await fetchAccountOrders();
			orders.value = response.orders;
			ordersStatus.value = "ready";
		} catch (err) {
			ordersStatus.value = "error";
			error.value = getApiErrorMessage(
				err,
				"Unable to load your orders."
			);
		}
	}

	return {
		account,
		error,
		initialized,
		isAuthenticated,
		loadAccount,
		loadOrders,
		login,
		logout,
		orders,
		ordersStatus,
		saveProfile,
		signup,
		status
	};
});

if (import.meta.hot) {
	import.meta.hot.accept(
		acceptHMRUpdate(useUserStore as any, import.meta.hot)
	);
}
