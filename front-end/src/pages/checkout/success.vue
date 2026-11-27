<script lang="ts" setup>
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { fetchCheckoutSessionStatus, getApiErrorMessage } from "~/api";
import { useCartStore } from "~/stores/cart";

const route = useRoute();
const cartStore = useCartStore();
const { t } = useI18n();

const status = ref<"loading" | "success" | "error">("error");
const reference = ref("");
const paymentStatus = ref("");
const errorMessage = ref(t("checkout.missingSession"));

const sessionId = computed(() => {
	const raw = route.query.session_id;
	return typeof raw === "string" ? raw : "";
});
const statusTitle = computed(() => {
	if (status.value === "success") return t("checkout.successTitle");
	if (status.value === "loading") return t("checkout.loadingTitle");
	return t("checkout.errorTitle");
});

async function loadStatus() {
	if (!sessionId.value) {
		status.value = "error";
		errorMessage.value = t("checkout.missingSession");
		return;
	}

	status.value = "loading";
	errorMessage.value = "";

	try {
		const response = await fetchCheckoutSessionStatus(sessionId.value);
		reference.value = response.order.reference;
		paymentStatus.value = response.order.paymentStatus;
		if (response.order.paymentStatus === "paid") {
			cartStore.clearCart();
		}
		status.value = "success";
	} catch (error) {
		status.value = "error";
		errorMessage.value = getApiErrorMessage(
			error,
			t("checkout.verifyError")
		);
	}
}

onMounted(() => {
	loadStatus();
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
				{{ statusTitle }}
			</h1>

			<p
				v-if="status === 'loading'"
				class="mt-6 text-sm text-neutral-600"
			>
				{{ t("checkout.successLoading") }}
			</p>

			<div v-else-if="status === 'success'" class="mt-6 space-y-4">
				<p
					class="text-sm text-neutral-900 font-semibold tracking-[0.25em] uppercase"
				>
					{{ t("checkout.reference") }}: {{ reference }}
				</p>
				<p
					class="text-xs text-amber-700 font-semibold tracking-[0.3em] uppercase"
				>
					{{ t("checkout.paymentStatus") }}: {{ paymentStatus }}
				</p>
			</div>

			<p
				v-else
				class="mt-6 text-sm text-red-600 font-semibold tracking-[0.25em] uppercase"
			>
				{{ errorMessage }}
			</p>

			<div class="mt-8 flex flex-wrap justify-center gap-3">
				<RouterLink
					class="rounded-full bg-neutral-900 px-6 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black"
					to="/products"
				>
					{{ t("checkout.continueShopping") }}
				</RouterLink>
				<RouterLink
					class="border border-neutral-900 rounded-full px-6 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					to="/contact"
				>
					{{ t("checkout.contact") }}
				</RouterLink>
			</div>
		</div>
	</section>
</template>
