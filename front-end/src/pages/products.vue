<script lang="ts" setup>
import type { ComputedRef } from "vue";
import type { Product, ProductCollection } from "~/types";
import { faLocationDot } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink, RouterView, useRoute } from "vue-router";
import ProductCard from "~/components/ProductCard.vue";
import { useProductStore } from "~/stores/products";
import { useStorefrontStore } from "~/stores/storefront";

type CollectionKey = "all" | ProductCollection;

const { t } = useI18n();
const route = useRoute();
const productStore = useProductStore();
const storefrontStore = useStorefrontStore();

const products = computed(() => productStore.products);
const hasLoadError = computed(() => productStore.error);
const onlineOrderingEnabled = computed(
	() => storefrontStore.onlineOrderingEnabled
);
const collectionKeys: CollectionKey[] = ["all", "bars", "pantry", "gifts"];
const isProductDetailRoute = computed(() => {
	const { params } = route;
	return "slug" in params && typeof params.slug === "string";
});

const activeCollection: ComputedRef<CollectionKey> = computed(() => {
	const value =
		typeof route.query.collection === "string"
			? route.query.collection
			: "all";

	return collectionKeys.includes(value as CollectionKey)
		? (value as CollectionKey)
		: "all";
});

function getProductCollection(product: Product): Exclude<CollectionKey, "all"> {
	if (product.collection && collectionKeys.includes(product.collection)) {
		return product.collection;
	}

	const haystack = [
		product.slug,
		product.id,
		product.sku,
		product.name.en,
		product.name.es
	]
		.filter(Boolean)
		.join(" ")
		.toLowerCase();

	if (
		haystack.includes("gift") ||
		haystack.includes("caja") ||
		haystack.includes("box")
	) {
		return "gifts";
	}

	if (
		haystack.includes("nib") ||
		haystack.includes("powder") ||
		haystack.includes("polvo") ||
		haystack.includes("hot") ||
		haystack.includes("caliente") ||
		haystack.includes("drinking")
	) {
		return "pantry";
	}

	return "bars";
}

const collectionTabs = computed(() => {
	return collectionKeys.map(key => ({
		key,
		label: t(`products.filters.${key}`),
		to:
			key === "all"
				? { path: "/products" }
				: { path: "/products", query: { collection: key } },
		count:
			key === "all"
				? products.value.length
				: products.value.filter(
						product => getProductCollection(product) === key
					).length
	}));
});

const filteredProducts = computed(() => {
	if (activeCollection.value === "all") return products.value;

	return products.value.filter(
		product => getProductCollection(product) === activeCollection.value
	);
});
const resultsCountLabel = computed(() =>
	t(
		filteredProducts.value.length === 1
			? "products.resultsCountOne"
			: "products.resultsCountMany",
		{
			count: filteredProducts.value.length
		}
	)
);

onMounted(() => {
	productStore.loadProducts();
	storefrontStore.loadConfig();
});
</script>

<template>
	<RouterView v-if="isProductDetailRoute" />
	<section
		v-else
		class="mx-auto max-w-7xl px-6 py-16 sm:px-10"
		data-test="products-page"
	>
		<div
			class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.74)] px-6 py-8 shadow-[0_24px_40px_rgba(70,45,30,0.08)] backdrop-blur md:px-8"
		>
			<div
				class="flex flex-col gap-6 md:flex-row md:items-end md:justify-between"
			>
				<div class="mx-auto md:mx-0">
					<h1
						class="text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
					>
						{{ t("products.title") }}
					</h1>
				</div>
				<p
					class="text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
				>
					{{ resultsCountLabel }}
				</p>
			</div>
		</div>

		<div
			v-if="!onlineOrderingEnabled"
			class="mt-8 flex flex-col items-center gap-5 border border-emerald-800/20 rounded-3xl bg-emerald-950 px-6 py-6 text-center text-white shadow-[0_18px_34px_rgba(6,78,59,0.16)] md:flex-row md:justify-between md:text-left"
			data-test="catalog-purchase-notice"
		>
			<div class="flex items-start gap-4">
				<span
					class="h-11 w-11 flex shrink-0 items-center justify-center rounded-full bg-amber-300 text-emerald-950"
				>
					<FontAwesomeIcon :icon="faLocationDot" />
				</span>
				<div>
					<h2 class="text-base font-bold tracking-[0.16em] uppercase">
						{{ t("products.catalogNotice.title") }}
					</h2>
					<p
						class="mt-2 max-w-3xl text-sm text-emerald-50/85 leading-relaxed"
					>
						{{ t("products.catalogNotice.description") }}
					</p>
				</div>
			</div>
			<RouterLink
				class="inline-flex shrink-0 items-center justify-center rounded-full bg-amber-300 px-5 py-3 text-xs text-emerald-950 font-black tracking-[0.2em] uppercase transition hover:bg-amber-200"
				to="/visit-list"
			>
				{{ t("products.catalogNotice.cta") }}
			</RouterLink>
		</div>

		<div
			class="mt-10 border border-[rgba(73,46,28,0.08)] rounded-[1.75rem] bg-white/55 p-4 shadow-sm backdrop-blur"
		>
			<div class="flex flex-wrap gap-3">
				<RouterLink
					v-for="tab in collectionTabs"
					:key="tab.key"
					:to="tab.to"
					:class="
						activeCollection === tab.key
							? 'border-neutral-950 bg-neutral-950 text-white shadow-lg shadow-neutral-950/15'
							: 'border-neutral-300 bg-white/90 text-neutral-800 hover:border-neutral-900 hover:bg-neutral-900 hover:text-amber-50'
					"
					class="group inline-flex items-center gap-3 border rounded-full px-4 py-2 text-xs font-semibold tracking-[0.25em] uppercase transition"
				>
					<span
						:class="
							activeCollection === tab.key
								? 'text-amber-50'
								: 'text-neutral-800 group-hover:text-amber-50'
						"
					>
						{{ tab.label }}
					</span>
					<span
						:class="
							activeCollection === tab.key
								? 'border border-amber-100/50 bg-amber-200 text-neutral-950'
								: 'bg-neutral-100 text-neutral-700'
						"
						class="rounded-full px-2 py-1 text-[10px] tracking-[0.15em]"
					>
						{{ tab.count }}
					</span>
				</RouterLink>
			</div>
		</div>

		<div class="grid mt-12 gap-8 lg:grid-cols-3 md:grid-cols-2">
			<ProductCard
				v-for="product in filteredProducts"
				:key="product.id"
				:product="product"
				:data-test="`product-card-${product.id}`"
			/>
		</div>

		<p
			v-if="filteredProducts.length === 0"
			class="mt-6 border border-[rgba(73,46,28,0.08)] rounded-3xl bg-white/60 px-6 py-8 text-center text-sm text-neutral-600"
		>
			{{ t("products.emptyFiltered") }}
		</p>

		<p
			v-if="hasLoadError"
			class="mt-6 text-center text-xs text-amber-700 font-semibold tracking-[0.3em] uppercase"
		>
			{{ t("products.fallbackNotice") }}
		</p>
	</section>
</template>
