<script lang="ts" setup>
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { confirmPasswordReset, getApiErrorMessage } from "~/api";
import { useUserStore } from "~/stores/user";

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const { t } = useI18n();
const invalidLinkPattern = /no longer valid|invalid/i;

const form = ref({
	password: "",
	confirmPassword: ""
});
const status = ref<"idle" | "loading" | "error">("idle");
const message = ref("");

const token = computed(() =>
	typeof route.query.token === "string" ? route.query.token : ""
);
const passwordsMatch = computed(
	() => form.value.password === form.value.confirmPassword
);
const needsFreshResetLink = computed(
	() => !token.value || invalidLinkPattern.test(message.value)
);

async function handleSubmit() {
	if (!token.value) {
		status.value = "error";
		message.value = t("reset.missingToken");
		return;
	}

	if (!passwordsMatch.value) {
		status.value = "error";
		message.value = t("auth.passwordMismatch");
		return;
	}

	status.value = "loading";
	message.value = "";

	try {
		await confirmPasswordReset({
			token: token.value,
			password: form.value.password
		});
		await userStore.loadAccount(true);
		await router.push("/account?reset=success");
	} catch (error) {
		status.value = "error";
		message.value = getApiErrorMessage(error, t("reset.error"));
	}
}
</script>

<template>
	<section
		class="mx-auto max-w-4xl min-h-[calc(100vh-17rem)] px-6 py-16 sm:px-10"
	>
		<div class="grid gap-8 md:grid-cols-[0.9fr_1.1fr]">
			<aside
				class="border border-amber-400/40 rounded-3xl bg-amber-50/85 p-8 shadow-xl"
			>
				<h1
					class="mt-4 text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
				>
					{{ t("reset.title") }}
				</h1>
			</aside>

			<form
				autocomplete="on"
				class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-xl"
				@submit.prevent="handleSubmit"
			>
				<p
					v-if="!token"
					class="border border-red-400 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 font-semibold"
				>
					{{ t("reset.missingToken") }}
				</p>

				<div v-else class="space-y-5">
					<label
						class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
					>
						{{ t("reset.password") }}
						<input
							v-model="form.password"
							autocomplete="new-password"
							class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
							minlength="12"
							name="password"
							required
							type="password"
						/>
					</label>

					<label
						class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
					>
						{{ t("reset.confirmPassword") }}
						<input
							v-model="form.confirmPassword"
							autocomplete="new-password"
							class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
							minlength="12"
							name="confirmPassword"
							required
							type="password"
						/>
					</label>

					<button
						:disabled="status === 'loading'"
						class="mt-8 w-full rounded-full bg-neutral-900 px-6 py-3 text-sm text-amber-200 font-semibold tracking-[0.25em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
						type="submit"
					>
						{{
							status === "loading"
								? t("reset.saving")
								: t("reset.cta")
						}}
					</button>
				</div>

				<p
					v-if="status === 'error'"
					class="mt-4 text-sm text-red-800 font-semibold"
				>
					{{ message }}
				</p>

				<div
					v-if="needsFreshResetLink"
					class="mt-6 border border-amber-300 rounded-2xl bg-amber-50 px-4 py-4"
				>
					<p
						class="text-xs text-amber-700 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("reset.nextStepTitle") }}
					</p>
					<p class="mt-3 text-sm text-amber-900 leading-relaxed">
						{{ t("reset.nextStepDescription") }}
					</p>
					<RouterLink
						class="mt-4 inline-flex border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
						to="/account/forgot-password"
					>
						{{ t("reset.requestNewLink") }}
					</RouterLink>
				</div>
			</form>
		</div>
	</section>
</template>
