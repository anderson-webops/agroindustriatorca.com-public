<script lang="ts" setup>
import type { LocalizedString, VisitListItem } from "~/types";
import { faWhatsapp } from "@fortawesome/free-brands-svg-icons";
import {
	faArrowLeft,
	faLocationDot,
	faMinus,
	faPlus,
	faTrashCan
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useProductStore } from "~/stores/products";
import { useVisitListStore } from "~/stores/visitList";
import { buildWhatsAppInquiryUrl } from "~/utils/storeContact";

const { locale, t } = useI18n();
const productStore = useProductStore();
const visitListStore = useVisitListStore();

const items = computed(() => visitListStore.items);
const currentLocale = computed(() => locale.value);
const whatsappUrl = computed(() =>
	buildWhatsAppInquiryUrl(items.value, currentLocale.value)
);
const formattedSubtotal = computed(() =>
	new Intl.NumberFormat(currentLocale.value === "es" ? "es-EC" : "en-US", {
		style: "currency",
		currency: items.value[0]?.product.currency || "USD"
	}).format(visitListStore.referenceSubtotal)
);

function getLocalized(content: LocalizedString): string {
	return (
		content[currentLocale.value] ||
		content.es ||
		content.en ||
		Object.values(content)[0] ||
		""
	);
}

function formatItemPrice(item: VisitListItem): string {
	return new Intl.NumberFormat(
		currentLocale.value === "es" ? "es-EC" : "en-US",
		{
			style: "currency",
			currency: item.product.currency || "USD"
		}
	).format(item.product.price);
}

function changeQuantity(item: VisitListItem, difference: number): void {
	visitListStore.updateQuantity(item.productId, item.quantity + difference);
}

onMounted(async () => {
	visitListStore.hydrateFromStorage();
	await productStore.loadProducts();
	visitListStore.syncProducts(productStore.products);
});
</script>

<template>
	<section
		class="mx-auto max-w-6xl px-5 py-10 text-left sm:px-10 sm:py-16"
		data-test="visit-list-page"
	>
		<div class="flex flex-wrap items-center justify-between gap-4">
			<RouterLink
				class="inline-flex items-center gap-2 border border-neutral-300 rounded-full bg-white/80 px-4 py-2 text-xs text-neutral-700 font-semibold tracking-[0.2em] uppercase transition hover:border-neutral-900 hover:text-neutral-900"
				to="/products"
			>
				<FontAwesomeIcon :icon="faArrowLeft" />
				{{ t("visitList.back") }}
			</RouterLink>
			<button
				v-if="items.length"
				class="inline-flex items-center gap-2 px-2 py-2 text-xs text-red-700 font-semibold tracking-[0.16em] uppercase transition hover:text-red-900"
				type="button"
				@click="visitListStore.clear"
			>
				<FontAwesomeIcon :icon="faTrashCan" />
				{{ t("visitList.clear") }}
			</button>
		</div>

		<header class="mt-8 border-b border-neutral-200 pb-8">
			<h1
				class="text-3xl text-neutral-950 font-black tracking-[0.12em] uppercase"
			>
				{{ t("visitList.title") }}
			</h1>
		</header>

		<div
			v-if="!items.length"
			class="py-16 text-center"
			data-test="visit-list-empty"
		>
			<h2
				class="text-xl text-neutral-900 font-bold tracking-[0.12em] uppercase"
			>
				{{ t("visitList.emptyTitle") }}
			</h2>
			<RouterLink
				class="mt-6 inline-flex rounded-full bg-neutral-950 px-6 py-3 text-xs text-amber-100 font-bold tracking-[0.2em] uppercase transition hover:bg-black"
				to="/products"
			>
				{{ t("visitList.browse") }}
			</RouterLink>
		</div>

		<div v-else class="grid mt-10 gap-10 lg:grid-cols-[1fr_21rem]">
			<div
				class="border-y border-neutral-200 divide-y divide-neutral-200"
			>
				<article
					v-for="item in items"
					:key="item.productId"
					class="grid gap-5 py-6 sm:grid-cols-[8rem_1fr_auto] sm:items-center"
				>
					<RouterLink
						:to="`/products/${item.product.slug || item.product.id}`"
						class="h-32 w-32 overflow-hidden rounded-lg bg-amber-50 p-2"
					>
						<img
							:alt="getLocalized(item.product.name)"
							:src="item.product.image"
							class="h-full w-full object-contain"
							height="1500"
							loading="lazy"
							width="1200"
						/>
					</RouterLink>
					<div class="min-w-0">
						<RouterLink
							:to="`/products/${item.product.slug || item.product.id}`"
							class="text-base text-neutral-950 font-bold tracking-[0.1em] uppercase transition hover:text-amber-700"
						>
							{{ getLocalized(item.product.name) }}
						</RouterLink>
						<p class="mt-2 text-sm text-neutral-600">
							{{ item.product.weight }} · {{ item.product.sku }}
						</p>
						<p class="mt-2 text-sm text-neutral-900 font-semibold">
							{{ t("visitList.referencePrice") }}:
							{{ formatItemPrice(item) }}
						</p>
					</div>
					<div
						class="flex items-center justify-between gap-3 sm:flex-col sm:items-end"
					>
						<div
							class="grid grid-cols-[2.75rem_3.25rem_2.75rem] h-11 overflow-hidden border border-neutral-300 rounded-full bg-white"
						>
							<button
								:aria-label="
									t('visitList.decrease', {
										product: getLocalized(item.product.name)
									})
								"
								class="flex items-center justify-center text-neutral-700 transition disabled:cursor-not-allowed hover:bg-neutral-100 disabled:opacity-40"
								:disabled="item.quantity <= 1"
								type="button"
								@click="changeQuantity(item, -1)"
							>
								<FontAwesomeIcon :icon="faMinus" />
							</button>
							<input
								:aria-label="
									t('visitList.quantity', {
										product: getLocalized(item.product.name)
									})
								"
								class="w-full border-x border-neutral-200 bg-white text-center text-sm text-neutral-950 font-bold focus:outline-none"
								:max="99"
								:min="1"
								:value="item.quantity"
								inputmode="numeric"
								type="number"
								@change="
									visitListStore.updateQuantity(
										item.productId,
										Number(
											($event.target as HTMLInputElement)
												.value
										)
									)
								"
							/>
							<button
								:aria-label="
									t('visitList.increase', {
										product: getLocalized(item.product.name)
									})
								"
								class="flex items-center justify-center text-neutral-700 transition disabled:cursor-not-allowed hover:bg-neutral-100 disabled:opacity-40"
								:disabled="item.quantity >= 99"
								type="button"
								@click="changeQuantity(item, 1)"
							>
								<FontAwesomeIcon :icon="faPlus" />
							</button>
						</div>
						<button
							:aria-label="
								t('visitList.remove', {
									product: getLocalized(item.product.name)
								})
							"
							class="inline-flex items-center gap-2 text-xs text-red-700 font-semibold tracking-[0.16em] uppercase transition hover:text-red-900"
							type="button"
							@click="visitListStore.removeItem(item.productId)"
						>
							<FontAwesomeIcon :icon="faTrashCan" />
							{{ t("visitList.removeLabel") }}
						</button>
					</div>
				</article>
			</div>

			<aside
				class="h-fit border border-emerald-900/15 rounded-lg bg-emerald-950 p-6 text-white shadow-lg"
			>
				<h2 class="text-base font-bold tracking-[0.14em] uppercase">
					{{ t("visitList.nextTitle") }}
				</h2>
				<div class="mt-5 border-y border-white/15 py-4">
					<div class="flex items-center justify-between gap-4">
						<span
							class="text-xs text-emerald-50/75 font-semibold tracking-[0.14em] uppercase"
						>
							{{ t("visitList.referenceSubtotal") }}
						</span>
						<strong class="text-xl text-amber-200">{{
							formattedSubtotal
						}}</strong>
					</div>
					<p class="mt-2 text-xs text-emerald-50/70 leading-relaxed">
						{{ t("visitList.priceDisclaimer") }}
					</p>
				</div>
				<a
					:href="whatsappUrl"
					class="mt-5 w-full flex items-center justify-center gap-2 rounded-full bg-[#25d366] px-5 py-3 text-xs text-neutral-950 font-black tracking-[0.16em] uppercase transition hover:bg-[#5be786]"
					data-test="visit-list-whatsapp"
					rel="noopener"
					target="_blank"
				>
					<FontAwesomeIcon :icon="faWhatsapp" class="h-5 w-5" />
					{{ t("visitList.whatsapp") }}
				</a>
				<RouterLink
					class="mt-3 w-full flex items-center justify-center gap-2 border border-white/35 rounded-full px-5 py-3 text-xs text-white font-semibold tracking-[0.16em] uppercase transition hover:border-white hover:bg-white/10"
					to="/contact"
				>
					<FontAwesomeIcon :icon="faLocationDot" />
					{{ t("visitList.location") }}
				</RouterLink>
				<p class="mt-5 text-xs text-emerald-50/70 leading-relaxed">
					{{ t("visitList.notOrder") }}
				</p>
			</aside>
		</div>
	</section>
</template>
