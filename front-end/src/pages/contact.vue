<script lang="ts" setup>
import { faWhatsapp } from "@fortawesome/free-brands-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { getApiErrorMessage, sendContactMessage } from "~/api";
import TurnstileWidget from "~/components/TurnstileWidget.vue";
import { useStorefrontStore } from "~/stores/storefront";
import { buildGeneralWhatsAppUrl } from "~/utils/storeContact";

const { t, locale } = useI18n();
const storefrontStore = useStorefrontStore();

const form = ref({
	name: "",
	email: "",
	subject: "",
	message: ""
});

const isSubmitting = ref(false);
const submissionState = ref<"idle" | "success" | "error">("idle");
const errorMessage = ref("");
const reference = ref("");
const turnstileKey = ref(0);
const turnstileToken = ref("");
const currentLocale = computed(() => locale.value);
const turnstileEnabled = computed(
	() => storefrontStore.config.turnstile.enabled
);
const turnstileSiteKey = computed(
	() => storefrontStore.config.turnstile.siteKey
);
const whatsappUrl = computed(() =>
	buildGeneralWhatsAppUrl(currentLocale.value)
);

function resetForm() {
	form.value = {
		name: "",
		email: "",
		subject: "",
		message: ""
	};
}

async function submitForm() {
	if (turnstileEnabled.value && !turnstileToken.value) {
		submissionState.value = "error";
		errorMessage.value = t("contact.verificationRequired");
		return;
	}

	isSubmitting.value = true;
	submissionState.value = "idle";
	errorMessage.value = "";
	reference.value = "";
	try {
		const response = await sendContactMessage({
			...form.value,
			locale: currentLocale.value,
			turnstileToken: turnstileEnabled.value
				? turnstileToken.value
				: undefined
		});
		reference.value = response.reference;
		submissionState.value = "success";
		resetForm();
	} catch (error) {
		submissionState.value = "error";
		errorMessage.value = getApiErrorMessage(error, t("contact.error"));
	} finally {
		if (turnstileEnabled.value) {
			turnstileToken.value = "";
			turnstileKey.value += 1;
		}
		isSubmitting.value = false;
	}
}

function handleTurnstileToken(token: string) {
	turnstileToken.value = token;
	if (token && submissionState.value === "error") {
		submissionState.value = "idle";
		errorMessage.value = "";
	}
}

function handleTurnstileError() {
	submissionState.value = "error";
	errorMessage.value = t("contact.verificationUnavailable");
}

onMounted(() => {
	storefrontStore.loadConfig();
});
</script>

<template>
	<section
		class="mx-auto max-w-6xl px-6 py-16 sm:px-10"
		data-test="contact-page"
	>
		<div
			class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.74)] px-6 py-10 text-center shadow-[0_24px_40px_rgba(70,45,30,0.08)] backdrop-blur space-y-4 sm:px-10"
		>
			<h1
				class="text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
			>
				{{ t("contact.title") }}
			</h1>
			<p
				class="mx-auto max-w-3xl text-sm text-neutral-600 leading-relaxed"
			>
				{{ t("contact.description") }}
			</p>
		</div>

		<div class="grid mt-12 gap-10 md:grid-cols-[1.1fr_0.9fr]">
			<form
				autocomplete="on"
				class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.84)] p-8 shadow-[0_20px_40px_rgba(70,45,30,0.08)] backdrop-blur space-y-5"
				@submit.prevent="submitForm"
			>
				<label
					class="flex flex-col text-left text-sm text-neutral-700 font-semibold"
				>
					{{ t("contact.name") }}
					<input
						v-model="form.name"
						autocomplete="name"
						class="mt-2 border border-neutral-200 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 shadow-inner focus:border-amber-500 focus:outline-none"
						data-test="contact-name"
						name="name"
						required
						type="text"
					/>
				</label>
				<label
					class="flex flex-col text-left text-sm text-neutral-700 font-semibold"
				>
					{{ t("contact.email") }}
					<input
						v-model="form.email"
						autocomplete="email"
						class="mt-2 border border-neutral-200 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 shadow-inner focus:border-amber-500 focus:outline-none"
						data-test="contact-email"
						inputmode="email"
						name="email"
						required
						type="email"
					/>
				</label>
				<label
					class="flex flex-col text-left text-sm text-neutral-700 font-semibold"
				>
					{{ t("contact.subject") }}
					<input
						v-model="form.subject"
						autocomplete="off"
						class="mt-2 border border-neutral-200 rounded-full bg-white px-4 py-3 text-sm text-neutral-900 shadow-inner focus:border-amber-500 focus:outline-none"
						data-test="contact-subject"
						name="subject"
						type="text"
					/>
				</label>
				<label
					class="flex flex-col text-left text-sm text-neutral-700 font-semibold"
				>
					{{ t("contact.message") }}
					<textarea
						v-model="form.message"
						autocomplete="off"
						class="mt-2 h-36 border border-neutral-200 rounded-3xl bg-white px-4 py-3 text-sm text-neutral-900 shadow-inner focus:border-amber-500 focus:outline-none"
						data-test="contact-message"
						name="message"
						required
					/>
				</label>
				<TurnstileWidget
					v-if="turnstileEnabled && turnstileSiteKey"
					:key="`${turnstileKey}:${currentLocale}`"
					:language="currentLocale"
					:model-value="turnstileToken"
					:site-key="turnstileSiteKey"
					@error="handleTurnstileError"
					@update:model-value="handleTurnstileToken"
				/>
				<button
					:disabled="
						isSubmitting || (turnstileEnabled && !turnstileToken)
					"
					class="w-full rounded-full bg-neutral-900 px-6 py-3 text-sm text-amber-200 font-semibold tracking-[0.3em] uppercase transition disabled:cursor-not-allowed hover:bg-black disabled:opacity-70"
					data-test="contact-submit"
					type="submit"
				>
					<span v-if="!isSubmitting" class="text-amber-200">{{
						t("contact.send")
					}}</span>
					<span v-else class="text-amber-200">{{
						t("contact.sending")
					}}</span>
				</button>
				<p
					v-if="submissionState === 'success'"
					class="text-center text-xs text-amber-600 font-semibold tracking-[0.3em] uppercase"
					data-test="contact-success"
				>
					{{ t("contact.success") }}
					<span v-if="reference" data-test="contact-reference">
						· {{ t("contact.reference") }}: {{ reference }}
					</span>
				</p>
				<p
					v-else-if="submissionState === 'error'"
					class="text-center text-xs text-red-600 font-semibold tracking-[0.3em] uppercase"
					data-test="contact-error"
				>
					{{ errorMessage }}
				</p>
			</form>

			<aside
				class="border border-amber-200/70 rounded-[2rem] bg-[linear-gradient(180deg,rgba(255,250,244,0.95),rgba(247,235,214,0.82))] p-8 text-neutral-800 shadow-[0_20px_40px_rgba(70,45,30,0.08)] space-y-6"
			>
				<h2
					class="text-base text-neutral-900 font-semibold tracking-[0.3em] uppercase"
				>
					{{ t("contact.details.title") }}
				</h2>
				<dl class="text-sm text-neutral-700 space-y-3">
					<div>
						<dt
							class="text-neutral-900 font-semibold tracking-[0.3em] uppercase"
						>
							{{ t("contact.details.phone") }}
						</dt>
						<dd class="mt-1">{{ t("header.phone") }}</dd>
					</div>
					<div>
						<dt
							class="text-neutral-900 font-semibold tracking-[0.3em] uppercase"
						>
							{{ t("contact.details.email") }}
						</dt>
						<dd class="mt-1">
							{{ `${t("header.emailUser")}@gmail.com` }}
						</dd>
					</div>
					<div>
						<dt
							class="text-neutral-900 font-semibold tracking-[0.3em] uppercase"
						>
							{{ t("contact.details.hours") }}
						</dt>
						<dd class="mt-1">
							{{ t("contact.details.hoursValue") }}
						</dd>
					</div>
				</dl>
				<div
					class="border border-amber-400/45 rounded-2xl bg-white/70 p-6 text-sm shadow-sm"
				>
					<h3
						class="text-sm text-neutral-900 font-semibold tracking-[0.3em] uppercase"
					>
						{{ t("contact.details.visitUs") }}
					</h3>
					<p class="mt-2 text-neutral-600">
						{{ t("footer.address") }}
					</p>
					<a
						:href="whatsappUrl"
						class="mt-5 inline-flex items-center gap-2 rounded-full bg-[#25d366] px-5 py-3 text-xs text-neutral-950 font-black tracking-[0.16em] uppercase transition hover:bg-[#5be786]"
						rel="noopener"
						target="_blank"
					>
						<FontAwesomeIcon :icon="faWhatsapp" class="h-5 w-5" />
						{{ t("contact.details.whatsapp") }}
					</a>
				</div>
			</aside>
		</div>
	</section>
</template>
