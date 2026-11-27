<script lang="ts" setup>
import type { AccountAuthProviderOption } from "~/types";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import {
	fetchAccountAuthConfig,
	getApiErrorMessage,
	requestEmailVerification
} from "~/api";
import { useUserStore } from "~/stores/user";

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const { t } = useI18n();

const form = ref({
	email: "",
	password: ""
});

const status = ref<"idle" | "loading" | "error">("idle");
const errorMessage = ref("");
const socialProviders = ref<AccountAuthProviderOption[]>([]);
const resendVerificationStatus = ref<"idle" | "sending" | "sent" | "error">(
	"idle"
);
const resendVerificationMessage = ref("");
const resendVerificationTone = ref<"success" | "warning" | "error">("success");
const unverifiedErrorPattern = /verify your email/i;

const isUnverifiedError = computed(() =>
	unverifiedErrorPattern.test(errorMessage.value)
);

const displayedErrorMessage = computed(() =>
	isUnverifiedError.value
		? t("auth.unverified.loginError")
		: errorMessage.value
);

const statusMessage = computed(() => {
	const authStatus = route.query.auth_status;
	const resetStatus = route.query.reset;

	if (resetStatus === "success") {
		return {
			tone: "success" as const,
			text: t("auth.status.resetSuccess")
		};
	}

	if (authStatus === "oauth_error") {
		return {
			tone: "error" as const,
			text: t("auth.status.oauthError")
		};
	}

	if (authStatus === "oauth_success") {
		return {
			tone: "success" as const,
			text: t("auth.status.oauthSuccess")
		};
	}

	return null;
});

async function handleSubmit() {
	status.value = "loading";
	errorMessage.value = "";
	resendVerificationStatus.value = "idle";
	resendVerificationMessage.value = "";

	try {
		await userStore.login(form.value);
		await userStore.loadOrders(true);
		await router.push("/account/");
	} catch (error) {
		status.value = "error";
		errorMessage.value = getApiErrorMessage(error, t("auth.loginError"));
		return;
	}

	status.value = "idle";
}

async function handleResendVerification() {
	const email = form.value.email.trim().toLowerCase();

	if (!email) {
		resendVerificationStatus.value = "error";
		resendVerificationTone.value = "error";
		resendVerificationMessage.value = t("auth.unverified.emailRequired");
		return;
	}

	resendVerificationStatus.value = "sending";
	resendVerificationMessage.value = "";

	try {
		const response = await requestEmailVerification({ email });
		resendVerificationStatus.value = "sent";

		if (response.alreadyVerified) {
			resendVerificationTone.value = "success";
			resendVerificationMessage.value = t(
				"auth.unverified.alreadyVerified"
			);
			return;
		}

		resendVerificationTone.value = response.deliveryAvailable
			? "success"
			: "warning";
		resendVerificationMessage.value = response.deliveryAvailable
			? t("auth.unverified.resendSent")
			: t("auth.unverified.resendUnavailable");
	} catch (error) {
		resendVerificationStatus.value = "error";
		resendVerificationTone.value = "error";
		resendVerificationMessage.value = getApiErrorMessage(
			error,
			t("auth.unverified.resendError")
		);
	}
}

onMounted(async () => {
	await Promise.allSettled([
		userStore.loadAccount(),
		fetchAccountAuthConfig().then(config => {
			socialProviders.value = config.providers.filter(
				provider => provider.enabled
			);
		})
	]);

	if (userStore.isAuthenticated) {
		await router.replace("/account/");
	}
});
</script>

<template>
	<section
		class="mx-auto max-w-5xl min-h-[calc(100vh-17rem)] px-6 py-16 sm:px-10"
	>
		<div class="grid gap-8 md:grid-cols-[0.9fr_1.1fr] md:items-center">
			<aside
				class="border border-amber-300/35 rounded-3xl bg-neutral-950 p-8 text-amber-50 shadow-xl"
			>
				<h1
					class="mt-4 text-3xl text-white font-black tracking-[0.15em] uppercase"
				>
					{{ t("auth.loginTitle") }}
				</h1>
				<RouterLink
					class="mt-6 inline-flex border border-amber-300/70 rounded-full px-5 py-3 text-xs text-amber-50 font-semibold tracking-[0.25em] uppercase transition hover:border-amber-200 hover:bg-white/8 hover:text-white"
					to="/account/signup"
				>
					{{ t("auth.goToSignup") }}
				</RouterLink>
			</aside>

			<div
				class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-xl"
			>
				<div
					v-if="statusMessage"
					:class="
						statusMessage.tone === 'success'
							? 'border-emerald-300 bg-emerald-50 text-emerald-700'
							: 'border-red-300 bg-red-50 text-red-700'
					"
					class="mb-6 border rounded-2xl px-4 py-3 text-sm font-semibold"
				>
					{{ statusMessage.text }}
				</div>

				<form autocomplete="on" @submit.prevent="handleSubmit">
					<div class="space-y-5">
						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("auth.fields.email") }}
							<input
								v-model="form.email"
								autocomplete="email"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								inputmode="email"
								name="email"
								required
								type="email"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("auth.fields.password") }}
							<input
								v-model="form.password"
								autocomplete="current-password"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="password"
								required
								type="password"
							/>
						</label>
					</div>

					<div class="mt-4 flex items-center justify-between gap-3">
						<RouterLink
							class="text-sm text-neutral-600 font-semibold transition hover:text-neutral-900"
							to="/account/forgot-password"
						>
							{{ t("auth.forgotPassword") }}
						</RouterLink>
					</div>

					<button
						:disabled="status === 'loading'"
						class="mt-8 w-full rounded-full bg-neutral-900 px-6 py-3 text-sm text-amber-200 font-semibold tracking-[0.25em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
						type="submit"
					>
						{{
							status === "loading"
								? t("auth.loggingIn")
								: t("auth.loginCta")
						}}
					</button>

					<p
						v-if="status === 'error'"
						class="mt-4 text-center text-xs text-red-600 font-semibold tracking-[0.25em] uppercase"
					>
						{{ displayedErrorMessage }}
					</p>

					<div
						v-if="isUnverifiedError"
						class="mt-6 border border-amber-300 rounded-2xl bg-amber-50 px-4 py-4 text-left"
					>
						<p
							class="text-xs text-amber-700 font-semibold tracking-[0.25em] uppercase"
						>
							{{ t("auth.unverified.title") }}
						</p>
						<div class="mt-4 flex flex-wrap gap-3">
							<button
								:disabled="
									resendVerificationStatus === 'sending'
								"
								class="rounded-full bg-neutral-900 px-5 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black"
								type="button"
								@click="handleResendVerification"
							>
								{{
									resendVerificationStatus === "sending"
										? t("auth.unverified.resending")
										: t("auth.unverified.resendCta")
								}}
							</button>
							<RouterLink
								class="border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
								to="/contact"
							>
								{{ t("auth.unverified.contactCta") }}
							</RouterLink>
						</div>
						<p
							v-if="resendVerificationMessage"
							:class="
								resendVerificationTone === 'error'
									? 'border-red-300 bg-red-50 text-red-700'
									: resendVerificationTone === 'warning'
										? 'border-amber-300 bg-amber-100 text-amber-800'
										: 'border-emerald-300 bg-emerald-50 text-emerald-700'
							"
							class="mt-4 border rounded-2xl px-4 py-3 text-sm font-semibold"
						>
							{{ resendVerificationMessage }}
						</p>
					</div>
				</form>

				<div class="mt-8 border-t border-neutral-200 pt-8">
					<SocialAuthButtons :providers="socialProviders" />
				</div>
			</div>
		</div>
	</section>
</template>
