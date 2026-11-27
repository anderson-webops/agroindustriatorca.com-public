<script lang="ts" setup>
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import ProductCard from "~/components/ProductCard.vue";
import { useProductStore } from "~/stores/products";
import { useStorefrontStore } from "~/stores/storefront";

const { t } = useI18n();
const productStore = useProductStore();
const storefrontStore = useStorefrontStore();

const featuredProducts = computed(() => productStore.featuredProducts);

const journeyHighlights = computed(() => [
	{
		title: t("home.story.cards.craft.title"),
		description: t("home.story.cards.craft.description")
	},
	{
		title: t("home.story.cards.family.title"),
		description: t("home.story.cards.family.description")
	},
	{
		title: t("home.story.cards.origin.title"),
		description: t("home.story.cards.origin.description")
	}
]);

onMounted(() => {
	productStore.loadProducts();
	storefrontStore.loadConfig();
});
</script>

<template>
	<div class="pb-20 space-y-20 sm:pb-24 sm:space-y-24">
		<section
			class="relative isolate overflow-hidden rounded-b-[2.5rem] bg-neutral-950 text-amber-100 shadow-[0_40px_80px_rgba(32,23,18,0.2)]"
			data-test="hero-section"
		>
			<img
				alt="Torca dark chocolate and cacao"
				class="absolute inset-0 h-full w-full object-cover opacity-35"
				fetchpriority="high"
				height="1200"
				src="https://agroindustriatorca.s3.amazonaws.com/images/imagen_de_fondo.jpg"
				width="1800"
			/>
			<div
				class="absolute inset-0 from-black/85 via-neutral-950/72 to-amber-950/25 bg-gradient-to-br"
			></div>
			<div
				class="relative mx-auto max-w-7xl px-5 py-20 lg:px-10 lg:py-28 sm:px-8 sm:py-24"
			>
				<div
					class="grid auto-rows-max grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-12"
				>
					<div
						class="col-span-1 mx-auto max-w-3xl text-center lg:col-span-12 space-y-7"
					>
						<span
							class="inline-flex items-center gap-3 border border-amber-300/55 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold tracking-[0.25em] uppercase backdrop-blur sm:tracking-[0.4em]"
						>
							<span
								class="h-2 w-2 rounded-full bg-amber-300"
							></span>
							{{ t("home.hero.badge") }}
						</span>

						<h1
							class="text-3xl text-white font-black leading-tight uppercase lg:text-5xl sm:text-4xl lg:tracking-[0.14em] sm:tracking-[0.12em]"
						>
							{{ t("home.hero.title") }}
						</h1>

						<div
							class="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-4"
						>
							<RouterLink
								class="rounded-full bg-[linear-gradient(135deg,#f6cf80_0%,#d39a31_100%)] px-6 py-3 text-sm text-neutral-950 font-semibold tracking-[0.2em] uppercase shadow-[0_18px_30px_rgba(184,129,40,0.26)] transition sm:min-w-[12rem] hover:translate-y-[-1px] hover:brightness-105"
								data-test="hero-catalog-cta"
								to="/products"
							>
								{{ t("home.hero.primaryCta") }}
							</RouterLink>
							<RouterLink
								class="border border-amber-200/45 rounded-full bg-white/6 px-6 py-3 text-sm text-amber-50 font-semibold tracking-[0.2em] uppercase transition sm:min-w-[12rem] hover:border-amber-100 hover:bg-white/10 hover:text-white"
								data-test="hero-story-cta"
								to="/about"
							>
								{{ t("home.hero.secondaryCta") }}
							</RouterLink>
						</div>
					</div>
				</div>
			</div>
		</section>

		<section class="mx-auto max-w-7xl px-5 lg:px-10 sm:px-8">
			<div
				class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.72)] px-6 py-8 shadow-[0_20px_40px_rgba(70,45,30,0.08)] backdrop-blur md:px-8"
			>
				<div
					class="flex flex-col items-center gap-5 text-center md:flex-row md:items-end md:justify-between md:gap-6 md:text-left"
				>
					<div>
						<h2
							class="text-2xl text-neutral-900 font-black tracking-[0.18em] uppercase"
						>
							{{ t("home.featured.title") }}
						</h2>
					</div>
					<RouterLink
						class="hidden border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.2em] uppercase transition md:inline-flex hover:bg-neutral-900 hover:text-amber-200"
						to="/products"
					>
						{{ t("home.featured.viewAll") }}
					</RouterLink>
				</div>
			</div>
			<div class="grid mt-10 gap-8 md:grid-cols-3">
				<ProductCard
					v-for="product in featuredProducts"
					:key="product.id"
					:product="product"
					variant="compact"
				/>
			</div>
			<div class="mt-6 text-center md:hidden">
				<RouterLink
					class="border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.2em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					to="/products"
				>
					{{ t("home.featured.viewAll") }}
				</RouterLink>
			</div>
		</section>

		<section class="mx-auto max-w-7xl px-5 lg:px-10 sm:px-8">
			<div
				class="grid gap-10 border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.8)] p-6 shadow-[0_24px_40px_rgba(70,45,30,0.08)] backdrop-blur md:grid-cols-2 sm:p-8"
			>
				<div class="text-center space-y-4 md:text-left">
					<h2
						class="text-2xl text-neutral-900 font-black tracking-[0.18em] uppercase"
					>
						{{ t("home.story.title") }}
					</h2>
					<p
						class="text-sm text-neutral-600 leading-relaxed"
						data-test="story-description"
					>
						{{ t("home.story.description") }}
					</p>
					<RouterLink
						class="mx-auto inline-flex items-center justify-center rounded-full bg-neutral-900 px-6 py-3 text-center text-xs text-amber-200 font-semibold tracking-[0.2em] uppercase transition md:mx-0 hover:bg-black"
						data-test="story-cta"
						to="/about"
					>
						{{ t("home.story.cta") }}
					</RouterLink>
				</div>
				<div class="grid gap-4">
					<article
						v-for="item in journeyHighlights"
						:key="item.title"
						class="border border-amber-200/60 rounded-2xl bg-[linear-gradient(180deg,rgba(255,250,244,0.95),rgba(247,235,214,0.75))] p-5 text-center text-neutral-800 shadow-sm sm:text-left"
					>
						<h3
							class="text-sm text-neutral-900 font-semibold tracking-[0.15em] uppercase"
						>
							{{ item.title }}
						</h3>
						<p
							class="mt-2 text-sm text-neutral-700 leading-relaxed"
						>
							{{ item.description }}
						</p>
					</article>
				</div>
			</div>
		</section>

		<section class="mx-auto max-w-6xl px-5 lg:px-10 sm:px-8">
			<div
				class="overflow-hidden border border-amber-300/30 rounded-[2rem] bg-[linear-gradient(135deg,rgba(255,247,234,0.86),rgba(234,218,195,0.86))] p-10 text-center shadow-[0_24px_48px_rgba(70,45,30,0.1)]"
			>
				<div
					class="mx-auto mb-4 h-1 w-20 rounded-full bg-[linear-gradient(90deg,#d6a244,#f3d089)]"
				></div>
				<h2
					class="text-2xl text-neutral-900 font-black tracking-[0.18em] uppercase sm:tracking-[0.22em]"
				>
					{{ t("home.cta.title") }}
				</h2>
				<p
					class="mt-4 text-sm text-neutral-700 leading-relaxed"
					data-test="store-visit-description"
				>
					{{ t("home.cta.subtitle") }}
				</p>
				<RouterLink
					class="mt-6 inline-flex items-center justify-center rounded-full bg-neutral-900 px-6 py-3 text-center text-xs text-amber-200 font-semibold tracking-[0.2em] uppercase transition hover:bg-black"
					data-test="store-visit-cta"
					to="/contact"
				>
					{{ t("home.cta.button") }}
				</RouterLink>
			</div>
		</section>
	</div>
</template>
