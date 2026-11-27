<script lang="ts" setup>
import type { OrderCustomer } from "~/types";
import {
	faClock,
	faLocationDot,
	faStore
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import { useCartStore } from "~/stores/cart";
import { useStorefrontStore } from "~/stores/storefront";
import { useUserStore } from "~/stores/user";
import { getCountryOptions } from "~/utils/countries";

const cartStore = useCartStore();
const storefrontStore = useStorefrontStore();
const userStore = useUserStore();
const { t, locale } = useI18n();

const note = ref("");
const checkoutAvailability = computed(() => storefrontStore.config);

const customer = ref<OrderCustomer>({
	name: "",
	email: "",
	phone: "",
	city: "",
	country: "EC",
	province: "",
	postalCode: "",
	address: "",
	billingName: "",
	billingDocumentType: "cedula",
	billingDocumentNumber: "",
	deliveryMethod: "delivery"
});

const currentLocale = computed(() => locale.value);
const onlineOrderingEnabled = computed(
	() => storefrontStore.onlineOrderingEnabled
);
const isDelivery = computed(() => customer.value.deliveryMethod === "delivery");
const isQuoting = computed(() => cartStore.status === "quoting");
const isSaving = computed(() => cartStore.status === "saving");
const isRedirecting = computed(() => cartStore.status === "redirecting");
const isBusy = computed(
	() => isQuoting.value || isSaving.value || isRedirecting.value
);
const lastReference = computed(() => cartStore.lastReference);
const checkoutEnabled = computed(
	() => checkoutAvailability.value?.checkoutEnabled ?? false
);
const isAuthenticated = computed(() => userStore.isAuthenticated);
const countryOptions = computed(() =>
	getCountryOptions(locale.value, [
		customer.value.country,
		checkoutAvailability.value?.storeCountry || "EC",
		...(checkoutAvailability.value?.shippingCountries || [])
	])
);

const currencyFormatter = computed(
	() =>
		new Intl.NumberFormat(
			currentLocale.value === "es" ? "es-EC" : "en-US",
			{
				style: "currency",
				currency: checkoutAvailability.value?.currency || "USD"
			}
		)
);

const subtotal = computed(() =>
	currencyFormatter.value.format(cartStore.subtotal)
);
const shippingAmount = computed(() =>
	cartStore.quote
		? currencyFormatter.value.format(cartStore.quote.shippingAmount)
		: null
);
const taxAmount = computed(() =>
	cartStore.quote
		? currencyFormatter.value.format(cartStore.quote.taxAmount)
		: null
);
const totalAmount = computed(() =>
	cartStore.quote
		? currencyFormatter.value.format(cartStore.quote.totalAmount)
		: currencyFormatter.value.format(cartStore.subtotal)
);

const lastSavedDisplay = computed(() => {
	if (!cartStore.lastSavedAt) return null;
	const date = new Date(cartStore.lastSavedAt);
	return new Intl.DateTimeFormat(
		currentLocale.value === "es" ? "es-EC" : "en-US",
		{
			dateStyle: "medium",
			timeStyle: "short"
		}
	).format(date);
});

function normalizedCustomer(): OrderCustomer {
	return {
		...customer.value,
		email: customer.value.email.trim().toLowerCase(),
		city: customer.value.city.trim(),
		country: customer.value.country.trim().toUpperCase(),
		province: customer.value.province?.trim() || undefined,
		postalCode: customer.value.postalCode?.trim() || undefined,
		address: customer.value.address?.trim() || undefined,
		billingName: customer.value.billingName.trim(),
		billingDocumentNumber: customer.value.billingDocumentNumber
			.trim()
			.toUpperCase()
	};
}

function fillBillingName() {
	if (!customer.value.billingName.trim()) {
		customer.value.billingName = customer.value.name.trim();
	}
}

async function loadStoreConfig() {
	await storefrontStore.loadConfig();
	if (!customer.value.country) {
		customer.value.country = checkoutAvailability.value.storeCountry;
	}
}

function applyAccountDefaults(force = false) {
	if (!userStore.account) return;

	const account = userStore.account;
	const mappings: Array<[keyof OrderCustomer, string]> = [
		["name", account.name],
		["email", account.email],
		["phone", account.phone],
		["city", account.city],
		["country", account.country],
		["province", account.province],
		["postalCode", account.postalCode],
		["address", account.address]
	];

	for (const [field, value] of mappings) {
		if (force || !String(customer.value[field] || "").trim()) {
			(customer.value as any)[field] =
				value || (field === "country" ? "EC" : "");
		}
	}
	if (force || !customer.value.billingName.trim()) {
		customer.value.billingName = account.name;
	}
}

function updateQuantity(productId: string, quantity: number) {
	cartStore.updateQuantity(productId, quantity);
}

function removeItem(productId: string) {
	cartStore.removeItem(productId);
}

async function refreshQuote() {
	try {
		await cartStore.refreshQuote({
			note: note.value,
			customer: normalizedCustomer(),
			locale: currentLocale.value
		});
	} catch (error) {
		console.error(error);
	}
}

async function sendManualOrderRequest() {
	try {
		await cartStore.persistCart({
			note: note.value,
			customer: normalizedCustomer(),
			locale: currentLocale.value
		});
	} catch (error) {
		console.error(error);
	}
}

async function beginCheckout() {
	try {
		const response = await cartStore.startCheckout({
			note: note.value,
			customer: normalizedCustomer(),
			locale: currentLocale.value
		});
		window.location.href = response.checkoutUrl;
	} catch (error) {
		console.error(error);
	}
}

onMounted(async () => {
	await loadStoreConfig();
	if (!onlineOrderingEnabled.value) return;

	cartStore.hydrateFromStorage();
	await userStore.loadAccount();
	applyAccountDefaults();
});

watch(
	() => userStore.account,
	() => {
		applyAccountDefaults();
	},
	{ deep: true }
);
</script>

<template>
	<section
		v-if="onlineOrderingEnabled"
		class="mx-auto max-w-6xl min-h-[calc(100vh-17rem)] px-5 py-10 sm:px-10 sm:py-16"
		data-test="cart-page"
	>
		<div
			class="flex flex-col gap-5 border border-[rgba(73,46,28,0.1)] rounded-[1.75rem] bg-[rgba(255,251,245,0.74)] px-5 py-6 shadow-[0_24px_40px_rgba(70,45,30,0.08)] backdrop-blur md:flex-row md:items-end md:justify-between md:rounded-[2rem] md:px-8 md:py-8"
		>
			<div class="space-y-4">
				<h1
					class="text-2xl text-neutral-900 font-black tracking-[0.1em] uppercase sm:text-3xl sm:tracking-[0.15em]"
				>
					{{ t("cart.title") }}
				</h1>
			</div>
			<RouterLink
				class="inline-flex items-center gap-3 border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.3em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
				to="/products"
			>
				{{ t("cart.continue") }}
			</RouterLink>
		</div>

		<div
			v-if="!cartStore.hasItems"
			class="mt-8 border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.78)] p-8 text-center text-sm text-neutral-600 shadow-[0_24px_40px_rgba(70,45,30,0.08)] backdrop-blur sm:mt-12 sm:p-12"
		>
			{{ t("cart.empty") }}
		</div>

		<div
			v-else
			class="grid mt-8 gap-8 lg:grid-cols-[1.1fr_0.9fr] sm:mt-12 sm:gap-10"
		>
			<div class="space-y-6">
				<article
					v-for="item in cartStore.items"
					:key="item.productId"
					:data-test="`cart-item-${item.productId}`"
					class="flex flex-col gap-4 border border-[rgba(73,46,28,0.1)] rounded-[1.9rem] bg-[rgba(255,251,245,0.88)] p-6 shadow-[0_18px_32px_rgba(70,45,30,0.08)] md:flex-row"
				>
					<img
						:alt="
							item.product.name[currentLocale] ||
							item.product.name.es
						"
						:src="item.product.image"
						class="h-40 w-full rounded-[1.35rem] bg-[radial-gradient(circle_at_35%_20%,rgba(255,255,255,0.94),rgba(242,217,172,0.56)_42%,rgba(106,67,31,0.12))] object-contain p-3 shadow-inner md:h-36 md:w-44"
						height="1500"
						loading="lazy"
						width="1200"
					/>
					<div class="flex flex-1 flex-col justify-between">
						<div class="space-y-3">
							<h2
								class="text-lg text-neutral-900 font-semibold tracking-[0.2em] uppercase"
							>
								{{
									item.product.name[currentLocale] ||
									item.product.name.es
								}}
							</h2>
							<p class="text-sm text-neutral-600 leading-relaxed">
								{{
									item.product.shortDescription[
										currentLocale
									] || item.product.shortDescription.es
								}}
							</p>
							<div
								class="flex flex-wrap gap-3 text-xs text-neutral-500 tracking-[0.3em] uppercase"
							>
								<span>{{ item.product.weight }}</span>
								<span>{{
									currencyFormatter.format(item.product.price)
								}}</span>
								<span
									v-if="
										item.product.inventoryQuantity !==
										undefined
									"
								>
									{{ t("cart.stock") }}:
									{{ item.product.inventoryQuantity }}
								</span>
							</div>
						</div>
						<div class="mt-4 flex flex-wrap items-center gap-4">
							<label
								class="flex items-center gap-2 text-sm text-neutral-600 font-semibold"
							>
								{{ t("cart.table.quantity") }}
								<input
									:value="item.quantity"
									:name="`quantity-${item.productId}`"
									class="w-20 border border-neutral-300 rounded-full px-3 py-2 text-center text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									inputmode="numeric"
									min="1"
									type="number"
									@change="
										updateQuantity(
											item.productId,
											Number(
												(
													$event.target as HTMLInputElement
												).value
											)
										)
									"
								/>
							</label>
							<button
								class="border border-neutral-300 rounded-full px-4 py-2 text-xs text-neutral-600 font-semibold tracking-[0.3em] uppercase transition hover:border-neutral-900 hover:text-neutral-900"
								type="button"
								@click="removeItem(item.productId)"
							>
								{{ t("cart.remove") }}
							</button>
						</div>
					</div>
				</article>
				<button
					class="w-full border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.3em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					type="button"
					@click="cartStore.clearCart()"
				>
					{{ t("cart.clear") }}
				</button>
			</div>

			<aside
				class="border border-amber-200/70 rounded-[2rem] bg-[linear-gradient(180deg,rgba(255,250,244,0.96),rgba(247,235,214,0.82))] p-8 text-neutral-800 shadow-[0_24px_40px_rgba(70,45,30,0.08)]"
			>
				<form
					autocomplete="on"
					class="space-y-6"
					@submit.prevent="beginCheckout"
				>
					<div class="space-y-3">
						<h2
							class="text-base text-neutral-900 font-semibold tracking-[0.3em] uppercase"
						>
							{{ t("cart.summary") }}
						</h2>
						<div
							class="flex items-center justify-between text-sm text-neutral-900 font-semibold"
						>
							<span>{{ t("cart.subtotal") }}</span>
							<span>{{ subtotal }}</span>
						</div>
						<div
							v-if="shippingAmount"
							class="flex items-center justify-between text-sm text-neutral-900 font-semibold"
						>
							<span>{{ cartStore.quote?.shippingLabel }}</span>
							<span>{{ shippingAmount }}</span>
						</div>
						<div
							v-if="taxAmount"
							class="flex items-center justify-between text-sm text-neutral-900 font-semibold"
						>
							<span>{{ cartStore.quote?.taxLabel }}</span>
							<span>{{ taxAmount }}</span>
						</div>
						<div
							class="flex items-center justify-between border-t border-amber-400/50 pt-3 text-sm text-neutral-900 font-bold tracking-[0.2em] uppercase"
						>
							<span>{{ t("cart.total") }}</span>
							<span>{{ totalAmount }}</span>
						</div>
					</div>

					<div
						v-if="!checkoutEnabled"
						class="border border-amber-500/50 rounded-2xl bg-white/70 p-4 text-xs text-amber-700 font-semibold tracking-[0.2em] uppercase"
					>
						{{ t("cart.checkoutUnavailable") }}
					</div>

					<div class="space-y-4">
						<div class="space-y-2">
							<h3
								class="text-sm text-neutral-900 font-semibold tracking-[0.3em] uppercase"
							>
								{{ t("cart.details.title") }}
							</h3>
						</div>

						<div
							v-if="isAuthenticated"
							class="border border-neutral-900/10 rounded-2xl bg-white/70 p-4 text-left text-xs text-neutral-700"
						>
							<p
								class="text-neutral-900 font-semibold tracking-[0.2em] uppercase"
							>
								{{ t("cart.account.title") }}
							</p>
							<RouterLink
								class="mt-3 inline-flex border border-neutral-900 rounded-full px-4 py-2 text-neutral-900 font-semibold tracking-[0.2em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
								to="/account/"
							>
								{{ t("cart.account.cta") }}
							</RouterLink>
						</div>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("cart.details.name") }}
							<input
								v-model="customer.name"
								autocomplete="name"
								class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								data-test="cart-customer-name"
								name="name"
								required
								type="text"
								@blur="fillBillingName"
							/>
						</label>

						<fieldset
							class="grid gap-4 border-0 p-0 sm:grid-cols-2"
						>
							<legend
								class="mb-2 text-sm text-neutral-900 font-semibold tracking-[0.2em] uppercase sm:col-span-2"
							>
								{{ t("cart.details.billingTitle") }}
							</legend>
							<label
								class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold sm:col-span-2"
							>
								{{ t("cart.details.billingName") }}
								<input
									v-model="customer.billingName"
									autocomplete="organization"
									class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
									data-test="cart-billing-name"
									maxlength="160"
									name="billingName"
									required
									type="text"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
							>
								{{ t("cart.details.billingDocumentType") }}
								<select
									v-model="customer.billingDocumentType"
									class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
									data-test="cart-billing-document-type"
									name="billingDocumentType"
									required
								>
									<option value="cedula">
										{{ t("cart.details.cedula") }}
									</option>
									<option value="ruc">
										{{ t("cart.details.ruc") }}
									</option>
									<option value="passport">
										{{ t("cart.details.passport") }}
									</option>
								</select>
							</label>
							<label
								class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
							>
								{{ t("cart.details.billingDocumentNumber") }}
								<input
									v-model="customer.billingDocumentNumber"
									autocomplete="off"
									class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
									data-test="cart-billing-document-number"
									inputmode="text"
									maxlength="30"
									minlength="3"
									name="billingDocumentNumber"
									pattern="[A-Za-z0-9-]+"
									required
									type="text"
								/>
							</label>
						</fieldset>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("cart.details.email") }}
							<input
								v-model="customer.email"
								class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								data-test="cart-customer-email"
								autocomplete="email"
								inputmode="email"
								name="email"
								:readonly="isAuthenticated"
								required
								type="email"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("cart.details.phone") }}
							<input
								v-model="customer.phone"
								autocomplete="tel"
								class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								data-test="cart-customer-phone"
								inputmode="tel"
								name="phone"
								required
								type="tel"
							/>
						</label>

						<div class="grid gap-4 sm:grid-cols-2">
							<label
								class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
							>
								{{ t("cart.details.city") }}
								<input
									v-model="customer.city"
									autocomplete="address-level2"
									class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
									data-test="cart-customer-city"
									name="city"
									required
									type="text"
								/>
							</label>

							<label
								class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
							>
								{{ t("cart.details.country") }}
								<select
									v-model="customer.country"
									autocomplete="country"
									class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
									data-test="cart-customer-country"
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
						</div>

						<div class="grid gap-4 sm:grid-cols-2">
							<label
								class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
							>
								{{ t("cart.details.province") }}
								<input
									v-model="customer.province"
									autocomplete="address-level1"
									class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
									data-test="cart-customer-province"
									name="province"
									type="text"
								/>
							</label>

							<label
								class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
							>
								{{ t("cart.details.postalCode") }}
								<input
									v-model="customer.postalCode"
									autocomplete="postal-code"
									class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
									data-test="cart-customer-postal"
									inputmode="text"
									name="postalCode"
									type="text"
								/>
							</label>
						</div>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("cart.details.deliveryMethod") }}
							<select
								v-model="customer.deliveryMethod"
								autocomplete="off"
								class="border border-amber-400/60 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								data-test="cart-delivery-method"
								name="deliveryMethod"
							>
								<option value="delivery">
									{{ t("cart.details.delivery") }}
								</option>
								<option value="pickup">
									{{ t("cart.details.pickup") }}
								</option>
							</select>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("cart.details.address") }}
							<textarea
								v-model="customer.address"
								:required="isDelivery"
								autocomplete="street-address"
								class="h-24 border border-amber-400/60 rounded-2xl bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								data-test="cart-customer-address"
								name="address"
							/>
						</label>
					</div>

					<label
						class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
					>
						{{ t("cart.addNote") }}
						<textarea
							v-model="note"
							autocomplete="off"
							class="h-24 border border-amber-400/60 rounded-2xl bg-white px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
							data-test="cart-order-note"
							name="note"
						/>
					</label>

					<div class="grid gap-3">
						<button
							:disabled="isBusy"
							class="w-full border border-neutral-900 rounded-full px-6 py-3 text-sm text-neutral-900 font-semibold tracking-[0.3em] uppercase transition disabled:cursor-not-allowed hover:bg-neutral-900 hover:text-amber-200 disabled:opacity-70"
							data-test="cart-refresh-quote"
							type="button"
							@click="refreshQuote"
						>
							<span v-if="!isQuoting">{{
								t("cart.refreshQuote")
							}}</span>
							<span v-else>{{ t("cart.calculating") }}</span>
						</button>

						<button
							:disabled="isBusy || !checkoutEnabled"
							class="w-full rounded-full bg-neutral-900 px-6 py-3 text-sm text-amber-200 font-semibold tracking-[0.3em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
							data-test="cart-submit"
							type="submit"
						>
							<span v-if="!isRedirecting">{{
								t("cart.checkout")
							}}</span>
							<span v-else>{{ t("cart.redirecting") }}</span>
						</button>

						<button
							:disabled="isBusy"
							class="w-full border border-amber-700 rounded-full px-6 py-3 text-sm text-amber-800 font-semibold tracking-[0.3em] uppercase transition disabled:cursor-not-allowed hover:bg-amber-100 disabled:opacity-70"
							data-test="cart-manual-submit"
							type="button"
							@click="sendManualOrderRequest"
						>
							{{ t("cart.manualRequest") }}
						</button>
					</div>

					<p
						v-if="cartStore.status === 'saved' && lastReference"
						class="text-xs text-amber-600 font-semibold tracking-[0.3em] uppercase"
						data-test="cart-success"
					>
						{{ t("cart.saved") }}
						<span>
							· {{ t("cart.reference") }}: {{ lastReference }}
						</span>
						<span v-if="lastSavedDisplay">
							· {{ t("cart.lastSaved") }}:
							{{ lastSavedDisplay }}
						</span>
					</p>
					<p
						v-else-if="cartStore.status === 'error'"
						class="text-xs text-red-600 font-semibold tracking-[0.3em] uppercase"
						data-test="cart-error"
					>
						{{ cartStore.error || t("cart.error") }}
					</p>
				</form>
			</aside>
		</div>
	</section>

	<section
		v-else
		class="mx-auto max-w-6xl min-h-[calc(100vh-17rem)] px-5 py-10 sm:px-10 sm:py-16"
		data-test="cart-page"
	>
		<div
			class="mx-auto max-w-4xl overflow-hidden border border-emerald-900/15 rounded-[2rem] bg-white shadow-[0_24px_48px_rgba(6,78,59,0.12)]"
			data-test="cart-catalog-mode"
		>
			<div
				class="bg-emerald-950 px-6 py-10 text-center text-white sm:px-10"
			>
				<span
					class="mx-auto h-14 w-14 flex items-center justify-center rounded-full bg-amber-300 text-xl text-emerald-950"
				>
					<FontAwesomeIcon :icon="faStore" />
				</span>
				<h1
					class="mt-5 text-2xl font-black tracking-[0.1em] uppercase sm:text-3xl"
				>
					{{ t("cart.catalog.title") }}
				</h1>
				<p
					class="mx-auto mt-4 max-w-2xl text-sm text-emerald-50/85 leading-relaxed sm:text-base"
				>
					{{ t("cart.catalog.description") }}
				</p>
			</div>

			<div
				class="grid gap-6 px-6 py-8 text-left sm:grid-cols-2 sm:px-10 sm:py-10"
			>
				<div class="flex gap-4">
					<FontAwesomeIcon
						:icon="faLocationDot"
						class="mt-1 text-amber-700"
					/>
					<div>
						<h2
							class="text-sm text-neutral-900 font-bold tracking-[0.18em] uppercase"
						>
							{{ t("cart.catalog.locationTitle") }}
						</h2>
						<p
							class="mt-2 text-sm text-neutral-600 leading-relaxed"
						>
							{{ t("footer.address") }}
						</p>
					</div>
				</div>
				<div class="flex gap-4">
					<FontAwesomeIcon
						:icon="faClock"
						class="mt-1 text-amber-700"
					/>
					<div>
						<h2
							class="text-sm text-neutral-900 font-bold tracking-[0.18em] uppercase"
						>
							{{ t("contact.details.hours") }}
						</h2>
						<p
							class="mt-2 text-sm text-neutral-600 leading-relaxed"
						>
							{{ t("contact.details.hoursValue") }}
						</p>
					</div>
				</div>
			</div>

			<div
				class="flex flex-col gap-3 border-t border-neutral-200 px-6 py-6 sm:flex-row sm:justify-center sm:px-10"
			>
				<RouterLink
					class="inline-flex items-center justify-center rounded-full bg-neutral-950 px-6 py-3 text-xs text-amber-200 font-bold tracking-[0.2em] uppercase transition hover:bg-black"
					to="/products"
				>
					{{ t("cart.catalog.browseCta") }}
				</RouterLink>
				<RouterLink
					class="inline-flex items-center justify-center border border-neutral-900 rounded-full px-6 py-3 text-xs text-neutral-900 font-bold tracking-[0.2em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					to="/contact"
				>
					{{ t("cart.catalog.contactCta") }}
				</RouterLink>
			</div>
		</div>
	</section>
</template>
