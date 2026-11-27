<script lang="ts" setup>
import type { AccountAuthProviderOption } from "~/types";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { fetchAccountAuthConfig, getApiErrorMessage } from "~/api";
import { useUserStore } from "~/stores/user";
import { getCountryOptions } from "~/utils/countries";

const router = useRouter();
const userStore = useUserStore();
const { t, locale } = useI18n();

const form = ref({
	name: "",
	email: "",
	password: "",
	confirmPassword: "",
	phone: "",
	city: "",
	country: "EC"
});

const status = ref<"idle" | "loading" | "error">("idle");
const errorMessage = ref("");
const socialProviders = ref<AccountAuthProviderOption[]>([]);

const passwordsMatch = computed(
	() => form.value.password === form.value.confirmPassword
);
const countryOptions = computed(() =>
	getCountryOptions(locale.value, [
		form.value.country,
		"EC",
		"US",
		"CO",
		"PE"
	])
);

async function handleSubmit() {
	if (!passwordsMatch.value) {
		status.value = "error";
		errorMessage.value = t("auth.passwordMismatch");
		return;
	}

	status.value = "loading";
	errorMessage.value = "";

	try {
		const response = await userStore.signup({
			name: form.value.name,
			email: form.value.email,
			password: form.value.password,
			phone: form.value.phone,
			city: form.value.city,
			country: form.value.country,
			locale: locale.value
		});
		const verificationState = response.verificationEmailSent
			? "sent"
			: response.deliveryAvailable
				? "pending"
				: "delivery-unavailable";
		await router.push(
			`/account?signup=success&verify=${verificationState}`
		);
	} catch (error) {
		status.value = "error";
		errorMessage.value = getApiErrorMessage(error, t("auth.signupError"));
		return;
	}

	status.value = "idle";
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
		<div class="grid gap-8 md:grid-cols-[0.95fr_1.05fr] md:items-center">
			<aside
				class="border border-amber-400/40 rounded-3xl bg-amber-50/85 p-8 shadow-xl"
			>
				<h1
					class="mt-4 text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
				>
					{{ t("auth.signupTitle") }}
				</h1>
				<RouterLink
					class="mt-6 inline-flex border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					to="/account/login"
				>
					{{ t("auth.goToLogin") }}
				</RouterLink>
			</aside>

			<div
				class="border border-neutral-200 rounded-3xl bg-white/85 p-8 shadow-xl"
			>
				<form autocomplete="on" @submit.prevent="handleSubmit">
					<div class="grid gap-5 sm:grid-cols-2">
						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold sm:col-span-2"
						>
							{{ t("auth.fields.name") }}
							<input
								v-model="form.name"
								autocomplete="name"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="name"
								required
								type="text"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold sm:col-span-2"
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
							{{ t("auth.fields.confirmPassword") }}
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

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("auth.fields.phone") }}
							<input
								v-model="form.phone"
								autocomplete="tel"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								inputmode="tel"
								name="phone"
								type="tel"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("auth.fields.city") }}
							<input
								v-model="form.city"
								autocomplete="address-level2"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="city"
								type="text"
							/>
						</label>

						<label
							class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
						>
							{{ t("auth.fields.country") }}
							<select
								v-model="form.country"
								autocomplete="country"
								class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
								name="country"
								required
							>
								<option
									v-for="country in countryOptions"
									:key="country.code"
									:value="country.code"
								>
									{{ country.label }}
								</option>
							</select>
						</label>
					</div>

					<button
						:disabled="status === 'loading'"
						class="mt-8 w-full rounded-full bg-neutral-900 px-6 py-3 text-sm text-amber-200 font-semibold tracking-[0.25em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
						type="submit"
					>
						{{
							status === "loading"
								? t("auth.creating")
								: t("auth.signupCta")
						}}
					</button>

					<p
						v-if="status === 'error'"
						class="mt-4 text-center text-xs text-red-600 font-semibold tracking-[0.25em] uppercase"
					>
						{{ errorMessage }}
					</p>
				</form>

				<div class="mt-8 border-t border-neutral-200 pt-8">
					<SocialAuthButtons :providers="socialProviders" />
				</div>
			</div>
		</div>
	</section>
</template>
