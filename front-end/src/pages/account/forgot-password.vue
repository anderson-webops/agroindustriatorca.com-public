<script lang="ts" setup>
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { getApiErrorMessage, requestPasswordReset } from "~/api";
import { useUserStore } from "~/stores/user";

const router = useRouter();
const userStore = useUserStore();
const { t } = useI18n();

const email = ref("");
const status = ref<"idle" | "loading" | "success" | "error">("idle");
const message = ref("");
const successTone = ref<"success" | "warning">("success");

async function handleSubmit() {
	status.value = "loading";
	message.value = "";

	try {
		const response = await requestPasswordReset({ email: email.value });
		status.value = "success";
		successTone.value = response.deliveryAvailable ? "success" : "warning";
		message.value = response.deliveryAvailable
			? t("forgot.success")
			: t("forgot.deliveryUnavailable");
	} catch (error) {
		status.value = "error";
		message.value = getApiErrorMessage(error, t("forgot.error"));
	}
}

onMounted(async () => {
	await userStore.loadAccount();
	if (userStore.isAuthenticated) {
		await router.replace("/account/");
	}
});
</script>

<template>
	<section
		class="mx-auto max-w-4xl min-h-[calc(100vh-17rem)] px-6 py-16 sm:px-10"
	>
		<div class="grid gap-8 md:grid-cols-[0.9fr_1.1fr]">
			<aside
				class="border border-amber-300/35 rounded-3xl bg-neutral-950 p-8 text-amber-50 shadow-xl"
			>
				<h1
					class="mt-4 text-3xl text-white font-black tracking-[0.15em] uppercase"
				>
					{{ t("forgot.title") }}
				</h1>
				<RouterLink
					class="mt-6 inline-flex border border-amber-300/70 rounded-full px-5 py-3 text-xs text-amber-50 font-semibold tracking-[0.25em] uppercase transition hover:border-amber-200 hover:bg-white/8 hover:text-white"
					to="/account/login"
				>
					{{ t("forgot.backToLogin") }}
				</RouterLink>
			</aside>

			<form
				autocomplete="on"
				class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-xl"
				@submit.prevent="handleSubmit"
			>
				<label
					class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
				>
					{{ t("forgot.email") }}
					<input
						v-model="email"
						autocomplete="email"
						class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
						inputmode="email"
						name="email"
						required
						type="email"
					/>
				</label>

				<button
					:disabled="status === 'loading'"
					class="mt-8 w-full rounded-full bg-neutral-900 px-6 py-3 text-sm text-amber-200 font-semibold tracking-[0.25em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
					type="submit"
				>
					{{
						status === "loading"
							? t("forgot.sending")
							: t("forgot.cta")
					}}
				</button>

				<p
					v-if="status === 'success' || status === 'error'"
					:class="
						status === 'success'
							? successTone === 'success'
								? 'border-emerald-300 bg-emerald-50 text-emerald-700'
								: 'border-amber-300 bg-amber-50 text-amber-700'
							: 'border-red-300 bg-red-50 text-red-600'
					"
					class="mt-4 border rounded-2xl px-4 py-4 text-sm font-semibold"
				>
					{{ message }}
				</p>
			</form>
		</div>
	</section>
</template>
