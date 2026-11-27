<script lang="ts" setup>
import type {
	AccountAuthProviderOption,
	AccountProfilePayload,
	CustomerAccount
} from "~/types";
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import {
	fetchAccountAuthConfig,
	getApiErrorMessage,
	requestEmailVerification
} from "~/api";
import { useUserStore } from "~/stores/user";
import { getCountryOptions } from "~/utils/countries";

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const { t, locale } = useI18n();

const form = ref<AccountProfilePayload>({
	name: "",
	phone: "",
	city: "",
	country: "EC",
	province: "",
	postalCode: "",
	address: "",
	preferredLocale: "es"
});

const authProviders = ref<AccountAuthProviderOption[]>([]);
const saveStatus = ref<"idle" | "saving" | "saved" | "error">("idle");
const saveError = ref("");
const verificationStatus = ref<"idle" | "sending" | "sent" | "error">("idle");
const verificationMessage = ref("");

const isAuthenticated = computed(() => userStore.isAuthenticated);
const isLoading = computed(
	() => userStore.status === "loading" || !userStore.initialized
);
const isSaving = computed(() => saveStatus.value === "saving");
const isVerified = computed(() => Boolean(userStore.account?.emailVerifiedAt));
const connectedProviders = computed(
	() => userStore.account?.authProviders || []
);
const connectedProviderIds = computed(
	() => new Set(connectedProviders.value.map(provider => provider.provider))
);
const availableProviders = computed(() =>
	authProviders.value.filter(provider => provider.enabled)
);
const connectableProviders = computed(() =>
	availableProviders.value.filter(
		provider => !connectedProviderIds.value.has(provider.id)
	)
);
const countryOptions = computed(() =>
	getCountryOptions(locale.value, [
		form.value.country,
		"EC",
		"US",
		"CO",
		"PE"
	])
);
const statusMessage = computed(() => {
	if (route.query.signup === "success") {
		const verificationState = route.query.verify;
		if (verificationState === "sent") {
			return {
				tone: "success" as const,
				text: t("account.status.signupVerificationSent")
			};
		}

		if (verificationState === "delivery-unavailable") {
			return {
				tone: "warning" as const,
				text: t("account.status.signupVerificationUnavailable")
			};
		}

		return {
			tone: "warning" as const,
			text: t("account.status.signupVerificationPending")
		};
	}

	if (route.query.reset === "success") {
		return {
			tone: "success" as const,
			text: t("auth.status.resetSuccess")
		};
	}

	if (route.query.auth_status === "oauth_success") {
		return {
			tone: "success" as const,
			text: t("auth.status.oauthSuccess")
		};
	}

	return null;
});

function populateForm(account: CustomerAccount | null) {
	if (!account) return;

	form.value = {
		name: account.name,
		phone: account.phone,
		city: account.city,
		country: account.country || "EC",
		province: account.province,
		postalCode: account.postalCode,
		address: account.address,
		preferredLocale: account.preferredLocale || locale.value
	};
}

const currencyFormatter = computed(
	() =>
		new Intl.NumberFormat(locale.value === "es" ? "es-EC" : "en-US", {
			style: "currency",
			currency: "USD"
		})
);

const dateFormatter = computed(
	() =>
		new Intl.DateTimeFormat(locale.value === "es" ? "es-EC" : "en-US", {
			dateStyle: "medium"
		})
);

async function handleSave() {
	saveStatus.value = "saving";
	saveError.value = "";

	try {
		await userStore.saveProfile(form.value);
		saveStatus.value = "saved";
	} catch (error) {
		saveStatus.value = "error";
		saveError.value = getApiErrorMessage(error, t("account.saveError"));
	}
}

async function handleSendVerification() {
	verificationStatus.value = "sending";
	verificationMessage.value = "";

	try {
		const response = await requestEmailVerification();
		verificationStatus.value = "sent";
		verificationMessage.value = response.alreadyVerified
			? t("account.verification.alreadyVerified")
			: response.deliveryAvailable
				? t("account.verification.sent")
				: t("account.verification.deliveryUnavailable");
		await userStore.loadAccount(true);
	} catch (error) {
		verificationStatus.value = "error";
		verificationMessage.value = getApiErrorMessage(
			error,
			t("account.verification.error")
		);
	}
}

async function handleLogout() {
	await userStore.logout();
	await router.push("/account/login");
}

onMounted(async () => {
	await Promise.allSettled([
		userStore.loadAccount(true),
		fetchAccountAuthConfig().then(config => {
			authProviders.value = config.providers;
		})
	]);

	if (userStore.isAuthenticated) {
		await userStore.loadOrders(true);
	}
});

watch(
	() => userStore.account,
	account => {
		populateForm(account);
	},
	{ immediate: true }
);
</script>

<template>
	<section
		class="mx-auto max-w-7xl min-h-[calc(100vh-17rem)] px-6 py-16 sm:px-10"
	>
		<div class="text-center space-y-4">
			<h1
				class="text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
			>
				{{ t("account.title") }}
			</h1>
		</div>

		<div
			v-if="statusMessage"
			class="mx-auto mt-8 max-w-3xl border rounded-2xl px-5 py-4 text-sm font-semibold"
			:class="
				statusMessage.tone === 'warning'
					? 'border-amber-300 bg-amber-50 text-amber-700'
					: 'border-emerald-300 bg-emerald-50 text-emerald-700'
			"
		>
			{{ statusMessage.text }}
		</div>

		<div
			v-if="isLoading"
			class="mt-12 border border-neutral-200 rounded-3xl bg-white/80 p-10 text-center text-sm text-neutral-600 shadow-lg"
		>
			{{ t("account.loading") }}
		</div>

		<div
			v-else-if="!isAuthenticated"
			class="grid mt-12 gap-6 md:grid-cols-2"
		>
			<article
				class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-lg"
			>
				<h2
					class="text-xl text-neutral-900 font-black tracking-[0.15em] uppercase"
				>
					{{ t("account.empty.loginTitle") }}
				</h2>
				<RouterLink
					class="mt-6 inline-flex rounded-full bg-neutral-900 px-6 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black"
					to="/account/login"
				>
					{{ t("account.empty.loginCta") }}
				</RouterLink>
			</article>

			<article
				class="border border-amber-400/40 rounded-3xl bg-amber-50/80 p-8 shadow-lg"
			>
				<h2
					class="text-xl text-neutral-900 font-black tracking-[0.15em] uppercase"
				>
					{{ t("account.empty.signupTitle") }}
				</h2>
				<RouterLink
					class="mt-6 inline-flex border border-neutral-900 rounded-full px-6 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					to="/account/signup"
				>
					{{ t("account.empty.signupCta") }}
				</RouterLink>
			</article>
		</div>

		<div v-else class="grid mt-12 gap-8 lg:grid-cols-[0.95fr_1.05fr]">
			<aside class="space-y-6">
				<div
					class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-lg"
				>
					<p
						class="text-xs text-neutral-500 font-semibold tracking-[0.3em] uppercase"
					>
						{{ t("account.profile.summary") }}
					</p>
					<h2
						class="mt-3 text-2xl text-neutral-900 font-black tracking-[0.12em] uppercase"
					>
						{{ userStore.account?.name }}
					</h2>
					<p class="mt-3 break-all text-sm text-neutral-600">
						{{ userStore.account?.email }}
					</p>
					<p class="mt-2 text-sm text-neutral-600">
						{{
							userStore.account?.city ||
							t("account.profile.noCity")
						}}
					</p>
					<div class="mt-4 flex flex-wrap gap-2">
						<span
							:class="
								isVerified
									? 'bg-emerald-100 text-emerald-700'
									: 'bg-amber-100 text-amber-700'
							"
							class="rounded-full px-3 py-2 text-xs font-semibold tracking-[0.2em] uppercase"
						>
							{{
								isVerified
									? t("account.profile.verified")
									: t("account.profile.unverified")
							}}
						</span>
						<span
							v-for="provider in connectedProviders"
							:key="provider.provider"
							class="rounded-full bg-neutral-100 px-3 py-2 text-xs text-neutral-700 font-semibold tracking-[0.2em] uppercase"
						>
							{{ t(`auth.providers.${provider.provider}`) }}
						</span>
					</div>
					<button
						class="mt-6 border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
						type="button"
						@click="handleLogout"
					>
						{{ t("account.logout") }}
					</button>
				</div>

				<div
					v-if="!isVerified"
					class="border border-amber-300 rounded-3xl bg-amber-50/85 p-8 shadow-lg"
				>
					<h2
						class="text-sm text-neutral-900 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("account.verification.title") }}
					</h2>
					<button
						:disabled="verificationStatus === 'sending'"
						class="mt-5 border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition disabled:cursor-not-allowed hover:bg-neutral-900 hover:text-amber-200 disabled:opacity-70"
						type="button"
						@click="handleSendVerification"
					>
						{{
							verificationStatus === "sending"
								? t("account.verification.sending")
								: t("account.verification.cta")
						}}
					</button>
					<p
						v-if="verificationMessage"
						:class="
							verificationStatus === 'error'
								? 'text-red-600'
								: 'text-amber-700'
						"
						class="mt-4 text-xs font-semibold tracking-[0.2em] uppercase"
					>
						{{ verificationMessage }}
					</p>
				</div>

				<div
					class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-lg"
				>
					<h2
						class="text-sm text-neutral-900 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("account.providers.title") }}
					</h2>
					<p
						v-if="connectedProviders.length === 0"
						class="mt-4 text-sm text-neutral-600"
					>
						{{ t("account.providers.none") }}
					</p>
					<div v-else class="mt-4 flex flex-wrap gap-2">
						<span
							v-for="provider in connectedProviders"
							:key="provider.provider"
							class="rounded-full bg-neutral-100 px-3 py-2 text-xs text-neutral-700 font-semibold tracking-[0.2em] uppercase"
						>
							{{ t(`auth.providers.${provider.provider}`) }}
						</span>
					</div>
					<div
						v-if="connectableProviders.length"
						class="mt-6 border-t border-neutral-200 pt-6"
					>
						<SocialAuthButtons
							:providers="connectableProviders"
							:title="t('account.providers.connectTitle')"
						/>
					</div>
				</div>
			</aside>

			<div class="space-y-8">
				<form
					autocomplete="on"
					class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-lg"
					@submit.prevent="handleSave"
				>
					<div
						class="flex flex-col gap-3 md:flex-row md:items-end md:justify-between"
					>
						<div>
							<h2
								class="text-xl text-neutral-900 font-black tracking-[0.15em] uppercase"
							>
								{{ t("account.profile.title") }}
							</h2>
						</div>
						<p
							class="text-xs text-neutral-500 font-semibold tracking-[0.25em] uppercase"
						>
							{{ t("account.profile.emailLocked") }}:
							{{ userStore.account?.email }}
						</p>
					</div>

					<div class="grid mt-8 gap-4 sm:grid-cols-2">
						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold sm:col-span-2"
						>
							{{ t("account.fields.name") }}
							<input
								v-model="form.name"
								autocomplete="name"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="name"
								required
								type="text"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("account.fields.phone") }}
							<input
								v-model="form.phone"
								autocomplete="tel"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								inputmode="tel"
								name="phone"
								type="tel"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("account.fields.city") }}
							<input
								v-model="form.city"
								autocomplete="address-level2"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="city"
								type="text"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("account.fields.country") }}
							<select
								v-model="form.country"
								autocomplete="country"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="country"
								required
							>
								<option
									v-for="country in countryOptions"
									:key="country.code"
									:value="country.code"
								>
									{{ country.label }}
								</option>
							</select>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("account.fields.province") }}
							<input
								v-model="form.province"
								autocomplete="address-level1"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="province"
								type="text"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("account.fields.postalCode") }}
							<input
								v-model="form.postalCode"
								autocomplete="postal-code"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								inputmode="text"
								name="postalCode"
								type="text"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("account.fields.language") }}
							<select
								v-model="form.preferredLocale"
								autocomplete="off"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="preferredLocale"
							>
								<option value="es">Español</option>
								<option value="en">English</option>
							</select>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold sm:col-span-2"
						>
							{{ t("account.fields.address") }}
							<textarea
								v-model="form.address"
								autocomplete="street-address"
								class="h-28 border border-neutral-300 rounded-3xl px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="address"
							/>
						</label>
					</div>

					<div class="mt-6 flex flex-wrap items-center gap-3">
						<button
							:disabled="isSaving"
							class="rounded-full bg-neutral-900 px-6 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
							type="submit"
						>
							{{
								isSaving
									? t("account.saving")
									: t("account.save")
							}}
						</button>
						<p
							v-if="saveStatus === 'saved'"
							class="text-xs text-amber-700 font-semibold tracking-[0.25em] uppercase"
						>
							{{ t("account.saved") }}
						</p>
						<p
							v-else-if="saveStatus === 'error'"
							class="text-xs text-red-600 font-semibold tracking-[0.25em] uppercase"
						>
							{{ saveError }}
						</p>
					</div>
				</form>

				<section
					class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-lg"
				>
					<div
						class="flex flex-col gap-3 md:flex-row md:items-end md:justify-between"
					>
						<div>
							<h2
								class="text-xl text-neutral-900 font-black tracking-[0.15em] uppercase"
							>
								{{ t("account.orders.title") }}
							</h2>
						</div>
						<RouterLink
							class="inline-flex border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
							to="/products"
						>
							{{ t("account.orders.shopCta") }}
						</RouterLink>
					</div>

					<div
						v-if="userStore.ordersStatus === 'loading'"
						class="mt-8 text-sm text-neutral-600"
					>
						{{ t("account.orders.loading") }}
					</div>

					<div
						v-else-if="userStore.orders.length === 0"
						class="mt-8 border border-neutral-200 rounded-3xl bg-neutral-50 p-8 text-sm text-neutral-600"
					>
						{{ t("account.orders.empty") }}
					</div>

					<div v-else class="mt-8 space-y-4">
						<article
							v-for="order in userStore.orders"
							:key="order.id"
							class="border border-neutral-200 rounded-3xl bg-neutral-50 p-6"
						>
							<div
								class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between"
							>
								<div>
									<p
										class="text-xs text-neutral-500 font-semibold tracking-[0.25em] uppercase"
									>
										{{ t("account.orders.reference") }}
									</p>
									<h3
										class="mt-2 text-sm text-neutral-900 font-bold tracking-[0.2em] uppercase"
									>
										{{ order.reference }}
									</h3>
								</div>
								<div class="text-left md:text-right">
									<p
										class="text-xs text-neutral-500 font-semibold tracking-[0.25em] uppercase"
									>
										{{
											dateFormatter.format(
												new Date(order.createdAt)
											)
										}}
									</p>
									<p
										class="mt-2 text-sm text-neutral-900 font-semibold"
									>
										{{
											currencyFormatter.format(
												order.totalAmount
											)
										}}
									</p>
								</div>
							</div>

							<div class="mt-4 flex flex-wrap gap-2">
								<span
									class="rounded-full bg-white px-3 py-2 text-xs text-neutral-700 font-semibold tracking-[0.2em] uppercase"
								>
									{{ t("account.orders.status") }}:
									{{ order.status }}
								</span>
								<span
									class="rounded-full bg-white px-3 py-2 text-xs text-neutral-700 font-semibold tracking-[0.2em] uppercase"
								>
									{{ t("account.orders.paymentStatus") }}:
									{{ order.paymentStatus }}
								</span>
								<span
									class="rounded-full bg-white px-3 py-2 text-xs text-neutral-700 font-semibold tracking-[0.2em] uppercase"
								>
									{{ t("account.orders.fulfillmentStatus") }}:
									{{ order.fulfillmentStatus }}
								</span>
							</div>
						</article>
					</div>
				</section>
			</div>
		</div>
	</section>
</template>
