<script lang="ts" setup>
import type { Product } from "~/types";
import { faWhatsapp } from "@fortawesome/free-brands-svg-icons";
import { faListCheck, faLocationDot } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { fetchProductBySlug, getApiErrorMessage } from "~/api";
import { useCartStore } from "~/stores/cart";
import { useProductStore } from "~/stores/products";
import { useStorefrontStore } from "~/stores/storefront";
import { useVisitListStore } from "~/stores/visitList";
import { getProductVisualClass } from "~/utils/productVisuals";
import { buildWhatsAppInquiryUrl } from "~/utils/storeContact";

const { t, locale } = useI18n();
const route = useRoute("/products/[slug]");
const cartStore = useCartStore();
const productStore = useProductStore();
const storefrontStore = useStorefrontStore();
const visitListStore = useVisitListStore();

const brandName = "Agroindustria Torca";
const siteUrl = "https://agroindustriatorca.com";
const fallbackProductImage =
	"https://agroindustriatorca.s3.us-east-1.amazonaws.com/images/chocolate.jpeg";

const product = ref<Product | null>(null);
const status = ref<"loading" | "ready" | "error">("loading");
const errorMessage = ref("");
const addedToCart = ref(false);
const addedToVisitList = ref(false);

const slug = computed(() =>
	typeof route.params.slug === "string" ? route.params.slug : ""
);

const currentLocale = computed(() => locale.value);
const onlineOrderingEnabled = computed(
	() => storefrontStore.onlineOrderingEnabled
);
const productImages = computed(() => {
	if (!product.value) return [];

	if (product.value.images?.length) return product.value.images;
	if (product.value.image) return [product.value.image];
	return [];
});

const isSoldOut = computed(() => product.value?.inStock === false);
const detailTitle = computed(() =>
	product.value
		? getLocalized(product.value.name)
		: t("products.detail.title")
);
const productUrl = computed(() =>
	new URL(`/products/${slug.value || ""}`, `${siteUrl}/`).toString()
);
const productDescription = computed(() =>
	product.value
		? getLocalized(product.value.shortDescription)
		: t("seo.product.description")
);
const productImage = computed(
	() => productImages.value[0] || fallbackProductImage
);
const productVisualClass = computed(() => {
	const key = product.value?.slug || product.value?.id || slug.value;

	return getProductVisualClass(key);
});
const productInquiryUrl = computed(() =>
	product.value
		? buildWhatsAppInquiryUrl(
				[
					{
						productId: product.value.id,
						quantity: 1,
						product: product.value
					}
				],
				currentLocale.value
			)
		: ""
);
const productCurrency = computed(() => product.value?.currency || "USD");
const schemaAvailability = computed(() =>
	isSoldOut.value
		? "https://schema.org/OutOfStock"
		: "https://schema.org/InStock"
);
const openGraphAvailability = computed(() =>
	isSoldOut.value ? "oos" : "instock"
);
const productStructuredData = computed(() => {
	if (!product.value) return null;

	const structuredProduct: Record<string, unknown> = {
		"@context": "https://schema.org",
		"@type": "Product",
		brand: {
			"@type": "Brand",
			name: brandName
		},
		description: productDescription.value,
		image: productImages.value.length
			? productImages.value
			: [productImage.value],
		name: detailTitle.value,
		sku: product.value.sku,
		url: productUrl.value
	};

	if (onlineOrderingEnabled.value) {
		structuredProduct.offers = {
			"@type": "Offer",
			availability: schemaAvailability.value,
			itemCondition: "https://schema.org/NewCondition",
			price: product.value.price.toFixed(2),
			priceCurrency: productCurrency.value,
			url: productUrl.value
		};
	}

	return structuredProduct;
});

const formattedPrice = computed(() => {
	if (!product.value) return "";

	return new Intl.NumberFormat(
		currentLocale.value === "es" ? "es-EC" : "en-US",
		{
			style: "currency",
			currency: product.value.currency || "USD"
		}
	).format(product.value.price);
});

function getLocalized(content?: Record<string, string>): string {
	if (!content) return "";

	return (
		content[currentLocale.value] ||
		content.es ||
		content.en ||
		Object.values(content)[0] ||
		""
	);
}

async function loadProduct() {
	if (!slug.value) {
		status.value = "error";
		errorMessage.value = t("products.detail.noProduct");
		return;
	}

	status.value = "loading";
	errorMessage.value = "";

	await productStore.loadProducts();
	const storeProduct = productStore.getBySlug(slug.value);

	if (storeProduct) {
		product.value = storeProduct;
		status.value = "ready";
		return;
	}

	try {
		product.value = await fetchProductBySlug(slug.value);
		status.value = "ready";
	} catch (error) {
		status.value = "error";
		errorMessage.value = getApiErrorMessage(
			error,
			t("products.detail.noProduct")
		);
	}
}

function handleAddToCart() {
	if (!product.value || isSoldOut.value) return;

	cartStore.addItem(product.value);
	addedToCart.value = true;

	window.setTimeout(() => {
		addedToCart.value = false;
	}, 2200);
}

function handleAddToVisitList() {
	if (!product.value) return;

	visitListStore.addItem(product.value);
	addedToVisitList.value = true;

	window.setTimeout(() => {
		addedToVisitList.value = false;
	}, 2200);
}

useHead(() => {
	const title = product.value
		? `${detailTitle.value} | ${brandName}`
		: `${t("seo.product.title")} | ${brandName}`;
	const productMeta =
		product.value && onlineOrderingEnabled.value
			? [
					{
						property: "product:price:amount",
						content: product.value.price.toFixed(2)
					},
					{
						property: "product:price:currency",
						content: productCurrency.value
					},
					{
						property: "product:availability",
						content: openGraphAvailability.value
					}
				]
			: [];

	return {
		title,
		meta: [
			{
				name: "description",
				content: productDescription.value
			},
			{
				property: "og:title",
				content: title
			},
			{
				property: "og:description",
				content: productDescription.value
			},
			{
				property: "og:type",
				content: product.value ? "product" : "website"
			},
			{
				property: "og:image",
				content: productImage.value
			},
			...productMeta,
			{
				name: "twitter:title",
				content: title
			},
			{
				name: "twitter:description",
				content: productDescription.value
			},
			{
				name: "twitter:image",
				content: productImage.value
			}
		],
		script: productStructuredData.value
			? [
					{
						innerHTML: JSON.stringify(productStructuredData.value),
						key: "ld-json-product",
						type: "application/ld+json"
					}
				]
			: []
	};
});

watch(
	slug,
	() => {
		loadProduct();
	},
	{ immediate: true }
);

onMounted(() => {
	storefrontStore.loadConfig();
});
</script>

<template>
	<section class="mx-auto max-w-7xl px-5 py-10 sm:px-10 sm:py-16">
		<div class="mb-8">
			<RouterLink
				class="inline-flex items-center gap-2 border border-neutral-300 rounded-full bg-white/80 px-4 py-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase transition hover:border-neutral-900 hover:text-neutral-900"
				to="/products"
			>
				{{ t("products.detail.back") }}
			</RouterLink>
		</div>

		<div
			v-if="status === 'loading'"
			class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.8)] p-10 text-center text-sm text-neutral-600 shadow-[0_20px_40px_rgba(70,45,30,0.08)]"
		>
			{{ t("products.detail.loading") }}
		</div>

		<div
			v-else-if="status === 'error'"
			class="border border-red-200 rounded-[2rem] bg-[rgba(255,251,245,0.8)] p-10 text-center shadow-[0_20px_40px_rgba(70,45,30,0.08)]"
		>
			<h1
				class="text-2xl text-neutral-900 font-black tracking-[0.15em] uppercase"
			>
				{{ t("products.detail.noProductTitle") }}
			</h1>
			<p class="mt-4 text-sm text-neutral-600 leading-relaxed">
				{{ errorMessage }}
			</p>
			<RouterLink
				class="mt-6 inline-flex rounded-full bg-neutral-900 px-6 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black"
				to="/products"
			>
				{{ t("products.detail.backToProducts") }}
			</RouterLink>
		</div>

		<div v-else-if="product" class="grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
			<div class="space-y-6">
				<div
					:class="productVisualClass"
					class="overflow-hidden border border-[rgba(73,46,28,0.1)] rounded-[2rem] p-4 shadow-[0_22px_40px_rgba(70,45,30,0.08)] sm:p-6"
				>
					<img
						:alt="detailTitle"
						:src="productImages[0]"
						class="mx-auto h-[15rem] w-full rounded-[1.5rem] object-contain drop-shadow-[0_22px_28px_rgba(55,35,18,0.16)] sm:h-[32rem]"
						height="1500"
						loading="lazy"
						width="1200"
					/>
				</div>

				<div
					v-if="productImages.length > 1"
					class="grid gap-4 sm:grid-cols-2"
				>
					<div
						v-for="image in productImages.slice(1)"
						:key="image"
						class="overflow-hidden border border-[rgba(73,46,28,0.1)] rounded-3xl bg-[rgba(255,251,245,0.9)] shadow-md"
					>
						<img
							:alt="detailTitle"
							:src="image"
							class="h-56 w-full object-contain p-3"
							height="1500"
							loading="lazy"
							width="1200"
						/>
					</div>
				</div>
			</div>

			<div class="space-y-6">
				<div
					class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.92)] p-8 shadow-[0_22px_40px_rgba(70,45,30,0.08)] space-y-4"
				>
					<h1
						class="text-3xl text-neutral-900 font-black tracking-[0.12em] uppercase"
					>
						{{ detailTitle }}
					</h1>
					<p class="text-sm text-neutral-600 leading-relaxed">
						{{ getLocalized(product.description) }}
					</p>

					<div
						class="flex flex-wrap items-center gap-3 text-sm text-neutral-900 font-semibold"
					>
						<span class="text-left">
							<span
								class="block text-[10px] text-neutral-500 tracking-[0.18em] uppercase"
							>
								{{ t("products.priceLabel") }}
							</span>
							<span class="mt-1 block text-2xl">{{
								formattedPrice
							}}</span>
						</span>
						<span
							class="rounded-full bg-neutral-100 px-4 py-2 text-xs text-neutral-600 tracking-[0.2em] uppercase"
						>
							{{ product.weight }}
						</span>
						<span
							v-if="product.origin"
							class="rounded-full bg-amber-50 px-4 py-2 text-xs text-amber-700 tracking-[0.2em] uppercase"
						>
							{{ t("products.meta.origin") }}:
							{{ product.origin }}
						</span>
					</div>
					<div
						v-if="product.badges?.length"
						class="flex flex-wrap gap-2"
					>
						<span
							v-for="badge in product.badges"
							:key="badge"
							class="rounded-full bg-neutral-900 px-3 py-2 text-xs text-amber-200 font-semibold tracking-[0.2em] uppercase"
						>
							{{ badge }}
						</span>
					</div>

					<div
						v-if="onlineOrderingEnabled"
						class="grid gap-3 sm:grid-cols-2"
					>
						<button
							:disabled="isSoldOut"
							class="rounded-full bg-neutral-900 px-6 py-3 text-sm text-amber-200 font-semibold tracking-[0.25em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
							data-test="product-add-to-cart"
							type="button"
							@click="handleAddToCart"
						>
							{{
								isSoldOut
									? t("products.grid.outOfStock")
									: t("products.detail.addToCart")
							}}
						</button>
						<RouterLink
							class="border border-neutral-900 rounded-full px-6 py-3 text-center text-sm text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
							data-test="product-go-cart"
							to="/cart"
						>
							{{ t("products.detail.goToCart") }}
						</RouterLink>
					</div>

					<div
						v-else
						class="border border-emerald-800/20 rounded-2xl bg-emerald-950 p-5 text-left text-white"
						data-test="product-store-purchase-notice"
					>
						<h2
							class="flex items-center gap-2 text-sm font-bold tracking-[0.18em] uppercase"
						>
							<FontAwesomeIcon
								:icon="faLocationDot"
								class="text-amber-300"
							/>
							{{ t("products.detail.visitTitle") }}
						</h2>
						<div class="grid mt-5 gap-3 sm:grid-cols-2">
							<button
								class="flex items-center justify-center gap-2 rounded-full bg-amber-300 px-5 py-3 text-xs text-emerald-950 font-black tracking-[0.18em] uppercase transition hover:bg-amber-200"
								type="button"
								@click="handleAddToVisitList"
							>
								<FontAwesomeIcon :icon="faListCheck" />
								{{ t("products.detail.addToVisitList") }}
							</button>
							<a
								class="flex items-center justify-center gap-2 border border-white/35 rounded-full px-5 py-3 text-xs text-white font-semibold tracking-[0.18em] uppercase transition hover:border-white hover:bg-white/10"
								:href="productInquiryUrl"
								rel="noopener"
								target="_blank"
							>
								<FontAwesomeIcon :icon="faWhatsapp" />
								{{ t("products.detail.whatsappCta") }}
							</a>
						</div>
						<p
							v-if="addedToVisitList"
							class="mt-4 text-xs text-amber-200 font-semibold tracking-[0.18em] uppercase"
							data-test="product-added-to-visit-list"
						>
							{{ t("products.addedToVisitList") }}
						</p>
					</div>

					<p
						v-if="onlineOrderingEnabled && addedToCart"
						class="text-xs text-amber-700 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("products.addedNotification") }}
					</p>
				</div>

				<div class="grid gap-5 md:grid-cols-2">
					<article
						class="border border-[rgba(73,46,28,0.1)] rounded-3xl bg-[rgba(255,251,245,0.84)] p-6 shadow-md"
					>
						<h2
							class="text-sm text-neutral-900 font-semibold tracking-[0.25em] uppercase"
						>
							{{ t("products.detail.productInfo") }}
						</h2>
						<dl class="mt-4 text-sm text-neutral-700 space-y-3">
							<div
								class="flex items-center justify-between gap-4"
							>
								<dt
									class="text-neutral-500 font-semibold tracking-[0.2em] uppercase"
								>
									{{ t("products.detail.sku") }}
								</dt>
								<dd>{{ product.sku }}</dd>
							</div>
							<div
								class="flex items-center justify-between gap-4"
							>
								<dt
									class="text-neutral-500 font-semibold tracking-[0.2em] uppercase"
								>
									{{ t("products.detail.availability") }}
								</dt>
								<dd>
									{{
										onlineOrderingEnabled
											? isSoldOut
												? t("products.detail.soldOut")
												: t("products.detail.inStock")
											: t("products.detail.checkInStore")
									}}
								</dd>
							</div>
							<div
								v-if="
									onlineOrderingEnabled &&
									product.inventoryQuantity !== undefined
								"
								class="flex items-center justify-between gap-4"
							>
								<dt
									class="text-neutral-500 font-semibold tracking-[0.2em] uppercase"
								>
									{{ t("products.detail.inventory") }}
								</dt>
								<dd>{{ product.inventoryQuantity }}</dd>
							</div>
						</dl>
					</article>

					<article
						class="border border-[rgba(73,46,28,0.1)] rounded-3xl bg-[rgba(255,251,245,0.84)] p-6 shadow-md"
					>
						<h2
							v-if="!onlineOrderingEnabled"
							class="text-sm text-neutral-900 font-semibold tracking-[0.25em] uppercase"
						>
							{{ t("products.detail.purchaseLocationTitle") }}
						</h2>
						<p
							v-if="!onlineOrderingEnabled"
							class="mt-4 text-sm text-neutral-700 leading-relaxed"
						>
							{{
								t("products.detail.purchaseLocationDescription")
							}}
						</p>
						<RouterLink
							class="mt-5 inline-flex border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
							to="/contact"
						>
							{{ t("products.detail.contactCta") }}
						</RouterLink>
					</article>
				</div>

				<article
					v-if="product.tastingNotes?.length"
					class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.84)] p-8 shadow-md"
				>
					<h2
						class="text-sm text-neutral-900 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("products.detail.tastingNotes") }}
					</h2>
					<ul class="mt-4 flex flex-wrap gap-3">
						<li
							v-for="note in product.tastingNotes"
							:key="note"
							class="rounded-full bg-amber-50 px-4 py-2 text-xs text-amber-700 font-semibold tracking-[0.2em] uppercase"
						>
							{{ note }}
						</li>
					</ul>
				</article>
			</div>
		</div>
	</section>
</template>
