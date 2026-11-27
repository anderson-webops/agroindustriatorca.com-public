<script lang="ts" setup>
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
	faFacebook,
	faInstagram,
	faYoutube
} from "@fortawesome/free-brands-svg-icons";
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import { useStorefrontStore } from "~/stores/storefront";

const { t } = useI18n();
const storefrontStore = useStorefrontStore();
const currentYear = new Date().getFullYear();

const navLinks = computed(() => {
	const links = [
		{ label: t("pages.home"), to: "/" },
		{ label: t("pages.products"), to: "/products" },
		{ label: t("pages.about"), to: "/about" },
		{ label: t("pages.contact"), to: "/contact" }
	];

	if (storefrontStore.onlineOrderingEnabled) {
		links.push(
			{ label: t("pages.cart"), to: "/cart" },
			{ label: t("pages.account"), to: "/account/" }
		);
	} else {
		links.push({ label: t("pages.visitList"), to: "/visit-list" });
	}

	return links;
});

const policyLinks = computed(() => [
	{ label: t("pages.privacy"), to: "/privacy" },
	{ label: t("pages.shippingReturns"), to: "/shipping-returns" },
	{ label: t("pages.terms"), to: "/terms" }
]);

const socialLinks = computed(() => [
	{ href: t("footer.instagram"), icon: faInstagram, label: "Instagram" },
	{ href: t("footer.facebook"), icon: faFacebook, label: "Facebook" },
	{ href: t("footer.youtube"), icon: faYoutube, label: "YouTube" }
]);

function iconPath(icon: IconDefinition): string {
	const path = icon.icon[4];
	return Array.isArray(path) ? path[0] || "" : path;
}

function iconViewBox(icon: IconDefinition): string {
	const [width, height] = icon.icon;
	return `0 0 ${width} ${height}`;
}

onMounted(() => {
	storefrontStore.loadConfig();
});
</script>

<template>
	<footer class="mt-20 bg-neutral-950 text-amber-100">
		<div
			class="grid mx-auto max-w-7xl gap-12 px-6 py-12 lg:grid-cols-[1.2fr_0.8fr_0.9fr] lg:px-10 sm:px-8"
		>
			<div class="min-w-0 space-y-4">
				<RouterLink class="inline-flex items-center gap-3" to="/">
					<span
						class="h-12 w-12 flex items-center justify-center rounded-full bg-amber-500 text-lg text-neutral-900 font-black uppercase shadow-inner"
					>
						T
					</span>
					<span class="text-left">
						<span
							class="block text-xl font-semibold tracking-[0.3em] uppercase"
							>Torca</span
						>
					</span>
				</RouterLink>
			</div>

			<div class="min-w-0">
				<h3
					class="text-sm text-amber-400 font-semibold tracking-[0.35em] uppercase"
				>
					{{ t("footer.navigationTitle") }}
				</h3>
				<nav
					class="grid grid-cols-2 mt-4 gap-3 text-sm text-amber-100/80 tracking-[0.2em] uppercase"
				>
					<RouterLink
						v-for="link in navLinks"
						:key="link.to"
						:to="link.to"
						class="transition hover:text-white"
					>
						{{ link.label }}
					</RouterLink>
				</nav>
				<h3
					class="mt-8 text-sm text-amber-400 font-semibold tracking-[0.35em] uppercase"
				>
					{{ t("footer.policyTitle") }}
				</h3>
				<nav
					class="grid mt-4 gap-3 text-sm text-amber-100/80 tracking-[0.16em] uppercase"
				>
					<RouterLink
						v-for="link in policyLinks"
						:key="link.to"
						:to="link.to"
						class="transition hover:text-white"
					>
						{{ link.label }}
					</RouterLink>
				</nav>
			</div>

			<div class="min-w-0 space-y-5">
				<div>
					<h3
						class="text-sm text-amber-400 font-semibold tracking-[0.35em] uppercase"
					>
						{{ t("footer.contactTitle") }}
					</h3>
					<ul class="mt-4 text-sm space-y-2">
						<li class="text-amber-100/80">
							{{ t("footer.address") }}
						</li>
						<li class="text-amber-100/80">
							{{ t("footer.phoneLabel") }}:
							<a
								class="transition hover:text-white"
								:href="`tel:${t('header.phone').replace(/\s+/g, '')}`"
							>
								{{ t("header.phone") }}
							</a>
						</li>
						<li class="break-all text-amber-100/80">
							{{ t("footer.emailLabel") }}:
							<a
								class="transition hover:text-white"
								:href="`mailto:${t('header.emailUser')}@gmail.com`"
							>
								{{ `${t("header.emailUser")}@gmail.com` }}
							</a>
						</li>
					</ul>
				</div>
				<div>
					<h3
						class="text-sm text-amber-400 font-semibold tracking-[0.35em] uppercase"
					>
						{{ t("footer.followUs") }}
					</h3>
					<nav class="mt-3 flex items-center gap-4 text-xl">
						<a
							v-for="link in socialLinks"
							:key="link.label"
							:aria-label="link.label"
							:href="link.href"
							class="h-11 w-11 inline-flex items-center justify-center border border-amber-200/10 rounded-full bg-white/4 text-amber-100/80 transition hover:border-amber-300/30 hover:bg-white/8 hover:text-white"
							rel="noopener"
							target="_blank"
							:title="link.label"
						>
							<svg
								aria-hidden="true"
								class="h-5 w-5"
								:viewBox="iconViewBox(link.icon)"
							>
								<path
									:d="iconPath(link.icon)"
									fill="currentColor"
								/>
							</svg>
							<span class="sr-only">{{ link.label }}</span>
						</a>
					</nav>
				</div>
			</div>
		</div>

		<div
			class="border-t border-neutral-800 px-4 py-4 text-center text-xs text-amber-200/80"
		>
			{{ t("footer.copyright", { year: currentYear }) }}
		</div>
	</footer>
</template>

<style scoped></style>
