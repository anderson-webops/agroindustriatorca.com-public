<script lang="ts" setup>
import type { Product } from "~/types";
import { faListCheck } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import { useCartStore } from "~/stores/cart";
import { useStorefrontStore } from "~/stores/storefront";
import { useVisitListStore } from "~/stores/visitList";
import { getProductVisualClass } from "~/utils/productVisuals";

const props = defineProps<{
	product: Product;
	variant?: "default" | "compact";
}>();

const { locale, t } = useI18n();
const cartStore = useCartStore();
const storefrontStore = useStorefrontStore();
const visitListStore = useVisitListStore();

const cardClasses = computed(() =>
	props.variant === "compact"
		? "group rounded-[1.75rem] border border-[rgba(73,46,28,0.1)] bg-[rgba(255,251,245,0.8)] backdrop-blur shadow-[0_18px_32px_rgba(70,45,30,0.08)] transition hover:-translate-y-1 hover:shadow-xl"
		: "group rounded-[1.9rem] border border-[rgba(73,46,28,0.1)] bg-[rgba(255,251,245,0.95)] shadow-[0_22px_38px_rgba(70,45,30,0.08)] transition hover:-translate-y-2 hover:shadow-2xl"
);

const paddingClass = computed(() =>
	props.variant === "compact" ? "p-6" : "p-8"
);

const productVisualClass = computed(() =>
	getProductVisualClass(props.product.slug || props.product.id)
);

const currentLocale = computed(() => locale.value);
const onlineOrderingEnabled = computed(
	() => storefrontStore.onlineOrderingEnabled
);
const isSoldOut = computed(() => props.product.inStock === false);
const addedToCart = ref(false);
const addedToVisitList = ref(false);
const detailPath = computed(
	() => `/products/${props.product.slug || props.product.id}`
);
const productTestId = computed(() => props.product.slug || props.product.id);

const formattedPrice = computed(() => {
	const formatter = new Intl.NumberFormat(
		currentLocale.value === "es" ? "es-EC" : "en-US",
		{
			style: "currency",
			currency: props.product.currency || "USD"
		}
	);
	return formatter.format(props.product.price);
});

function getLocalized(content: Record<string, string>): string {
	return (
		content[currentLocale.value] ||
		content.es ||
		content.en ||
		Object.values(content)[0] ||
		""
	);
}

function handleAddToCart(): void {
	if (isSoldOut.value) return;
	cartStore.addItem(props.product);
	addedToCart.value = true;
	window.setTimeout(() => {
		addedToCart.value = false;
	}, 2200);
}

function handleAddToVisitList(): void {
	visitListStore.addItem(props.product);
	addedToVisitList.value = true;
	window.setTimeout(() => {
		addedToVisitList.value = false;
	}, 2200);
}
</script>

<template>
	<article
		:class="[cardClasses, paddingClass]"
		:data-test="`product-card-${productTestId}`"
	>
		<RouterLink
			:to="detailPath"
			:class="productVisualClass"
			class="group/image relative block aspect-[4/3] overflow-hidden rounded-[1.5rem] p-3 shadow-inner"
		>
			<img
				:alt="getLocalized(product.name)"
				:src="product.image"
				class="h-full w-full rounded-[1.15rem] object-contain drop-shadow-[0_18px_22px_rgba(55,35,18,0.16)] transition duration-700 group-hover/image:scale-[1.03]"
				height="1500"
				loading="lazy"
				width="1200"
			/>
			<div
				class="pointer-events-none absolute inset-x-0 bottom-0 h-24 from-black/35 to-transparent bg-gradient-to-t"
			></div>
			<div
				v-if="product.badges?.length"
				class="absolute left-3 top-3 flex flex-wrap gap-2"
			>
				<span
					v-for="badge in product.badges"
					:key="badge"
					class="rounded-full bg-amber-500/90 px-3 py-1 text-xs text-neutral-900 font-semibold tracking-[0.2em] uppercase"
				>
					{{ badge }}
				</span>
			</div>
		</RouterLink>

		<div class="mt-5 space-y-3">
			<div>
				<RouterLink
					:to="detailPath"
					class="text-lg text-neutral-900 font-semibold tracking-[0.18em] uppercase transition hover:text-amber-700"
				>
					{{ getLocalized(product.name) }}
				</RouterLink>
				<p class="mt-2 text-sm text-neutral-600 leading-relaxed">
					{{ getLocalized(product.shortDescription) }}
				</p>
				<p
					v-if="product.origin"
					class="mt-3 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
				>
					{{ t("products.meta.origin") }}: {{ product.origin }}
				</p>
				<ul
					v-if="product.tastingNotes?.length"
					class="mt-3 flex flex-wrap gap-2 text-xs text-neutral-600 tracking-[0.22em] uppercase"
				>
					<li
						v-for="note in product.tastingNotes.slice(0, 3)"
						:key="note"
						class="rounded-full bg-amber-50 px-3 py-1 text-amber-800"
					>
						{{ note }}
					</li>
				</ul>
			</div>
			<div
				class="flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(73,46,28,0.08)] pt-3 text-sm text-neutral-900 font-semibold"
			>
				<span class="text-left">
					<span
						class="block text-[10px] text-neutral-500 font-semibold tracking-[0.18em] uppercase"
					>
						{{ t("products.priceLabel") }}
					</span>
					<span class="mt-1 block text-lg text-neutral-950">{{
						formattedPrice
					}}</span>
				</span>
				<span class="text-neutral-600">{{ product.weight }}</span>
			</div>
			<div class="grid gap-3 sm:grid-cols-2">
				<RouterLink
					:to="detailPath"
					class="flex items-center justify-center border border-neutral-900 rounded-full px-5 py-3 text-sm text-neutral-900 font-semibold tracking-[0.2em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
				>
					{{ t("products.grid.details") }}
				</RouterLink>
				<button
					v-if="onlineOrderingEnabled"
					:disabled="isSoldOut"
					:data-test="`add-to-cart-${productTestId}`"
					class="w-full flex items-center justify-center gap-2 rounded-full bg-neutral-900 px-5 py-3 text-sm text-amber-200 font-semibold tracking-[0.2em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
					type="button"
					@click="handleAddToCart"
				>
					{{
						isSoldOut
							? t("products.grid.outOfStock")
							: t("products.grid.cta")
					}}
				</button>
				<button
					v-else
					class="w-full flex items-center justify-center gap-2 rounded-full bg-neutral-900 px-5 py-3 text-sm text-amber-200 font-semibold tracking-[0.2em] uppercase transition hover:bg-black"
					:data-test="`add-to-visit-list-${productTestId}`"
					type="button"
					@click="handleAddToVisitList"
				>
					<FontAwesomeIcon :icon="faListCheck" class="h-4 w-4" />
					{{ t("products.grid.addToVisitList") }}
				</button>
			</div>
			<p
				v-if="onlineOrderingEnabled && addedToCart"
				:data-test="`product-added-${productTestId}`"
				class="text-center text-xs text-amber-800 font-semibold tracking-[0.25em] uppercase"
			>
				{{ t("products.addedNotification") }}
			</p>
			<p
				v-if="!onlineOrderingEnabled && addedToVisitList"
				:data-test="`visit-list-added-${productTestId}`"
				class="text-center text-xs text-amber-800 font-semibold tracking-[0.25em] uppercase"
			>
				{{ t("products.addedToVisitList") }}
			</p>
		</div>
	</article>
</template>
