<script lang="ts" setup>
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { confirmEmailVerification, getApiErrorMessage } from "~/api";
import { useUserStore } from "~/stores/user";

const route = useRoute();
const userStore = useUserStore();
const { t } = useI18n();
const invalidLinkPattern = /no longer valid|invalid/i;

const status = ref<"loading" | "success" | "error">("loading");
const message = ref("");
const needsFreshVerificationLink = ref(false);

onMounted(async () => {
	const token =
		typeof route.query.token === "string" ? route.query.token : "";

	if (!token) {
		status.value = "error";
		message.value = t("verify.missingToken");
		needsFreshVerificationLink.value = true;
		return;
	}

	try {
		await confirmEmailVerification({ token });
		status.value = "success";
		message.value = t("verify.success");
		await userStore.loadAccount(true);
	} catch (error) {
		status.value = "error";
		message.value = getApiErrorMessage(error, t("verify.error"));
		needsFreshVerificationLink.value = invalidLinkPattern.test(
			message.value
		);
	}
});
</script>

<template>
	<section
		class="mx-auto max-w-4xl min-h-[calc(100vh-17rem)] px-6 py-16 sm:px-10"
	>
		<div
			class="border border-neutral-200 rounded-3xl bg-white/90 p-10 text-center shadow-xl"
		>
			<h1
				class="mt-6 text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
			>
				{{ t("verify.title") }}
			</h1>
			<p
				v-if="status === 'loading'"
				class="mx-auto mt-6 max-w-2xl text-sm text-neutral-600 leading-relaxed"
			>
				{{ t("verify.loading") }}
			</p>
			<p
				v-else
				:class="
					status === 'success' ? 'text-emerald-700' : 'text-red-600'
				"
				class="mx-auto mt-6 max-w-2xl text-sm font-semibold leading-relaxed"
			>
				{{ message }}
			</p>

			<p
				v-if="needsFreshVerificationLink"
				class="mx-auto mt-4 max-w-2xl text-sm text-neutral-600 leading-relaxed"
			>
				{{ t("verify.nextStepDescription") }}
			</p>

			<div class="mt-8 flex flex-wrap justify-center gap-3">
				<RouterLink
					class="rounded-full bg-neutral-900 px-6 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black"
					to="/account/"
				>
					{{ t("verify.accountCta") }}
				</RouterLink>
				<RouterLink
					class="border border-neutral-900 rounded-full px-6 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					to="/account/login"
				>
					{{ t("verify.loginCta") }}
				</RouterLink>
			</div>
		</div>
	</section>
</template>
