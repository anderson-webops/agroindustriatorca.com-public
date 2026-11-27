<script lang="ts" setup>
import { useI18n } from "vue-i18n";

const route = useRoute();
const { t } = useI18n();

const reference = computed(() => {
	const raw = route.query.reference;
	return typeof raw === "string" ? raw : "";
});
</script>

<template>
	<section
		class="mx-auto max-w-4xl min-h-[calc(100vh-17rem)] px-6 py-20 sm:px-10"
	>
		<div
			class="border border-neutral-200 rounded-3xl bg-white/90 p-10 text-center shadow-xl"
		>
			<h1
				class="mt-6 text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
			>
				{{ t("checkout.cancelTitle") }}
			</h1>
			<p
				v-if="reference"
				class="mt-4 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase"
			>
				{{ t("checkout.reference") }}: {{ reference }}
			</p>

			<div class="mt-8 flex flex-wrap justify-center gap-3">
				<RouterLink
					class="rounded-full bg-neutral-900 px-6 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black"
					to="/cart"
				>
					{{ t("checkout.returnToCart") }}
				</RouterLink>
				<RouterLink
					class="border border-neutral-900 rounded-full px-6 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					to="/products"
				>
					{{ t("checkout.browseProducts") }}
				</RouterLink>
			</div>
		</div>
	</section>
</template>
