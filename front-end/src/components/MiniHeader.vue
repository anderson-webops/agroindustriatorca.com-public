<script lang="ts" setup>
import {
	faEnvelope,
	faLocationDot,
	faPhone
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";

const { t } = useI18n();

const supportPhone = computed(() => t("header.phone"));
const supportEmail = computed(() => `${t("header.emailUser")}@gmail.com`);
const supportPhoneSanitizer = /\s+/g;
const phoneHref = computed(
	() => `tel:${supportPhone.value.replace(supportPhoneSanitizer, "")}`
);
const emailHref = computed(() => `mailto:${supportEmail.value}`);
</script>

<template>
	<header
		class="w-full border-b border-amber-200/10 bg-neutral-950 text-xs text-amber-200"
	>
		<nav
			class="mx-auto max-w-7xl flex items-center justify-center gap-4 px-4 py-2.5 lg:justify-between lg:px-8"
		>
			<RouterLink
				class="flex items-center gap-2 text-center text-amber-50 font-semibold transition hover:text-white"
				data-test="catalog-store-notice"
				to="/contact"
			>
				<FontAwesomeIcon :icon="faLocationDot" class="text-amber-400" />
				<span>{{ t("header.catalogNotice") }}</span>
			</RouterLink>
			<div class="hidden flex-wrap items-center gap-x-5 gap-y-2 lg:flex">
				<a
					:href="phoneHref"
					class="flex items-center gap-2 text-amber-100/85 transition hover:text-white"
				>
					<FontAwesomeIcon :icon="faPhone" class="text-amber-400" />
					<span class="text-amber-50/95 font-medium">{{
						supportPhone
					}}</span>
				</a>
				<a
					:href="emailHref"
					class="flex items-center gap-2 text-amber-100/85 transition hover:text-white"
				>
					<FontAwesomeIcon
						:icon="faEnvelope"
						class="text-amber-400"
					/>
					<span class="break-all text-amber-50/90">{{
						supportEmail
					}}</span>
				</a>
			</div>
		</nav>
	</header>
</template>

<style scoped>
header {
	letter-spacing: 0.02em;
}
</style>
