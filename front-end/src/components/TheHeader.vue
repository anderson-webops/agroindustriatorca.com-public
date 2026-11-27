<script lang="ts" setup>
import type { Ref } from "vue";
import {
	faBars,
	faCaretDown,
	faCaretUp,
	faCheck,
	faCircleUser,
	faGlobe,
	faListCheck,
	faShoppingBag,
	faXmark
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import { availableLocales, loadLanguageAsync } from "~/modules/i18n";
import { useCartStore } from "~/stores/cart";
import { useStorefrontStore } from "~/stores/storefront";
import { useUserStore } from "~/stores/user";
import { useVisitListStore } from "~/stores/visitList";

const { locale, t } = useI18n();
const cartStore = useCartStore();
const storefrontStore = useStorefrontStore();
const userStore = useUserStore();
const visitListStore = useVisitListStore();
let orderingFeaturesInitialized = false;
const isExpanded = ref(false);
const isLocaleExpanded = ref(false);
const localeMenuRef: Ref<HTMLElement | null> = ref(null);

const links = [
	{ nameKey: "pages.home", path: "/" },
	{ nameKey: "pages.products", path: "/products" },
	{ nameKey: "pages.about", path: "/about" },
	{ nameKey: "pages.contact", path: "/contact" }
];

const localeLabels: Record<string, string> = {
	en: "English",
	es: "Español"
};

const locales = computed(() => availableLocales);
const onlineOrderingEnabled = computed(
	() => storefrontStore.onlineOrderingEnabled
);
const totalItems = computed(() => cartStore.totalItems);
const visitListTotalItems = computed(() => visitListStore.totalItems);
const accountPath = computed(() =>
	userStore.isAuthenticated ? "/account/" : "/account/login"
);
const accountLabel = computed(() =>
	userStore.isAuthenticated ? t("header.account") : t("header.signIn")
);
const currentLocaleLabel = computed(
	() => localeLabels[locale.value] || locale.value
);
const cartAriaLabel = computed(() =>
	totalItems.value > 0
		? `${t("header.cart")} (${totalItems.value})`
		: t("header.cart")
);
const visitListAriaLabel = computed(() =>
	visitListTotalItems.value > 0
		? `${t("header.visitList")} (${visitListTotalItems.value})`
		: t("header.visitList")
);

function toggleMenu() {
	isExpanded.value = !isExpanded.value;
}

function closeMenu() {
	isExpanded.value = false;
	isLocaleExpanded.value = false;
}

function toggleLocaleMenu() {
	isLocaleExpanded.value = !isLocaleExpanded.value;
}

async function selectLanguage(newLocale: string) {
	isLocaleExpanded.value = false;
	await loadLanguageAsync(newLocale);
	locale.value = newLocale;
}

function handleDocumentClick(event: MouseEvent) {
	if (!localeMenuRef.value) return;
	if (!(event.target instanceof Node)) return;
	if (!localeMenuRef.value.contains(event.target)) {
		isLocaleExpanded.value = false;
	}
}

function initializeOrderingFeatures() {
	if (!onlineOrderingEnabled.value || orderingFeaturesInitialized) return;
	orderingFeaturesInitialized = true;
	cartStore.hydrateFromStorage();
	userStore.loadAccount();
}

onMounted(async () => {
	document.addEventListener("click", handleDocumentClick);
	visitListStore.hydrateFromStorage();
	await storefrontStore.loadConfig();
	initializeOrderingFeatures();
});

watch(onlineOrderingEnabled, enabled => {
	if (enabled) initializeOrderingFeatures();
});

onBeforeUnmount(() => {
	document.removeEventListener("click", handleDocumentClick);
});
</script>

<template>
	<header
		class="sticky top-0 z-40 border-b border-stone-200/70 bg-[#fffaf4]/82 text-neutral-900 shadow-[0_10px_30px_rgba(46,25,14,0.05)] backdrop-blur-xl"
	>
		<div class="mx-auto max-w-7xl px-4 lg:px-8 sm:px-6">
			<div class="flex items-center justify-between gap-4 py-3">
				<RouterLink
					class="flex shrink-0 items-center gap-3 text-left transition hover:opacity-90"
					data-test="brand-link"
					to="/"
					@click="closeMenu"
				>
					<span
						class="h-12 w-12 flex items-center justify-center border border-amber-200 rounded-full bg-[linear-gradient(135deg,#f4cc7a_0%,#d89d30_100%)] text-lg text-neutral-950 font-black uppercase shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_10px_24px_rgba(130,84,25,0.18)]"
					>
						T
					</span>
					<span class="flex flex-col">
						<span
							class="text-xl text-neutral-900 font-bold tracking-[0.3em] uppercase"
						>
							Torca
						</span>
						<span
							class="hidden text-[10px] text-amber-700 font-semibold tracking-[0.2em] uppercase sm:block"
						>
							{{ t("header.brandSubtitle") }}
						</span>
					</span>
				</RouterLink>

				<div class="flex items-center gap-3">
					<div ref="localeMenuRef" class="relative">
						<button
							:aria-expanded="isLocaleExpanded"
							:aria-label="t('header.languageLabel')"
							class="flex items-center gap-2 border border-stone-300 rounded-full bg-white/80 px-3 py-2 text-sm text-neutral-900 font-semibold transition hover:border-amber-400 hover:bg-white hover:text-amber-700"
							type="button"
							@click.stop="toggleLocaleMenu"
						>
							<FontAwesomeIcon :icon="faGlobe" class="h-4 w-4" />
							<span class="hidden sm:inline">{{
								currentLocaleLabel
							}}</span>
							<FontAwesomeIcon
								:icon="
									isLocaleExpanded ? faCaretUp : faCaretDown
								"
								class="h-3 w-3"
							/>
						</button>
						<div
							v-if="isLocaleExpanded"
							class="absolute right-0 top-full mt-2 min-w-[10rem] overflow-hidden border border-stone-200 rounded-2xl bg-white/95 p-1 text-sm shadow-2xl backdrop-blur"
						>
							<button
								v-for="availableLocale in locales"
								:key="availableLocale"
								class="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left text-neutral-800 transition hover:bg-amber-50 hover:text-neutral-950"
								type="button"
								@click="selectLanguage(availableLocale)"
							>
								<FontAwesomeIcon
									:icon="faCheck"
									class="h-3 w-3 text-amber-600"
									:class="
										locale.toString() === availableLocale
											? 'opacity-100'
											: 'opacity-0'
									"
								/>
								<span>{{
									localeLabels[availableLocale] ||
									availableLocale
								}}</span>
							</button>
						</div>
					</div>

					<nav
						class="hidden items-center gap-1 text-sm font-semibold tracking-[0.14em] uppercase lg:flex xl:gap-2 xl:tracking-[0.18em]"
					>
						<RouterLink
							v-for="link in links"
							:key="link.path"
							:to="link.path"
							:data-test="`nav-link-${link.nameKey.replace('pages.', '')}`"
							active-class="bg-neutral-950 text-amber-100 shadow-[0_12px_22px_rgba(38,22,14,0.12)]"
							class="whitespace-nowrap rounded-full px-3 py-2 transition hover:bg-white/90 xl:px-4 hover:text-neutral-950"
						>
							{{ t(link.nameKey) }}
						</RouterLink>
					</nav>

					<RouterLink
						v-if="onlineOrderingEnabled"
						:to="accountPath"
						class="hidden shrink-0 items-center gap-2 whitespace-nowrap border border-stone-300 rounded-full bg-white/80 px-3 py-2 text-sm text-neutral-900 font-semibold tracking-[0.14em] uppercase transition md:inline-flex hover:border-amber-400 hover:bg-white xl:px-4 hover:text-amber-700 xl:tracking-[0.18em]"
						@click="closeMenu"
					>
						<FontAwesomeIcon :icon="faCircleUser" class="h-4 w-4" />
						<span>{{ accountLabel }}</span>
					</RouterLink>

					<RouterLink
						v-else
						:aria-label="visitListAriaLabel"
						class="relative flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-neutral-950 px-3 py-2 text-sm text-amber-100 font-semibold tracking-[0.14em] uppercase shadow-[0_14px_24px_rgba(38,22,14,0.16)] transition hover:bg-black xl:px-4 xl:tracking-[0.18em]"
						data-test="nav-visit-list"
						to="/visit-list"
						@click="closeMenu"
					>
						<FontAwesomeIcon :icon="faListCheck" class="h-4 w-4" />
						<span class="hidden text-amber-200 md:inline">{{
							t("header.visitList")
						}}</span>
						<span
							v-if="visitListTotalItems > 0"
							class="absolute right-1 h-5 w-5 flex items-center justify-center rounded-full bg-amber-500 text-xs text-neutral-900 font-bold -top-2"
							data-test="visit-list-count"
						>
							{{ visitListTotalItems }}
						</span>
					</RouterLink>

					<RouterLink
						v-if="onlineOrderingEnabled"
						:aria-label="cartAriaLabel"
						class="relative flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-neutral-950 px-3 py-2 text-sm text-amber-100 font-semibold tracking-[0.14em] uppercase shadow-[0_14px_24px_rgba(38,22,14,0.16)] transition hover:bg-black xl:px-4 xl:tracking-[0.18em]"
						data-test="nav-cart"
						to="/cart"
						@click="closeMenu"
					>
						<FontAwesomeIcon
							:icon="faShoppingBag"
							class="h-4 w-4"
						/>
						<span class="hidden text-amber-200 md:inline">{{
							t("header.cart")
						}}</span>
						<span
							v-if="totalItems > 0"
							class="absolute right-1 h-5 w-5 flex items-center justify-center rounded-full bg-amber-500 text-xs text-neutral-900 font-bold -top-2"
							data-test="cart-count"
						>
							{{ totalItems }}
						</span>
					</RouterLink>

					<button
						:aria-expanded="isExpanded"
						:aria-label="
							isExpanded
								? 'Close navigation menu'
								: 'Open navigation menu'
						"
						class="h-11 w-11 flex items-center justify-center border border-stone-300 rounded-full bg-white/80 text-neutral-900 transition lg:hidden hover:border-amber-400 hover:bg-white hover:text-amber-600"
						type="button"
						@click="toggleMenu"
					>
						<FontAwesomeIcon
							v-if="!isExpanded"
							:icon="faBars"
							class="h-5 w-5"
						/>
						<FontAwesomeIcon
							v-else
							:icon="faXmark"
							class="h-5 w-5"
						/>
					</button>
				</div>
			</div>
		</div>

		<transition name="fade">
			<div
				v-if="isExpanded"
				class="border-t border-stone-200/80 bg-[#fff7ef]/95 px-4 pb-6 pt-3 shadow-inner backdrop-blur lg:hidden"
			>
				<nav
					class="flex flex-col gap-3 text-sm font-semibold tracking-[0.18em] uppercase"
				>
					<RouterLink
						v-for="link in links"
						:key="link.path"
						:to="link.path"
						:data-test="`nav-link-${link.nameKey.replace('pages.', '')}`"
						active-class="bg-neutral-950 !text-amber-100"
						class="rounded-full px-4 py-3 text-neutral-900 transition hover:bg-white hover:text-amber-700"
						@click="closeMenu"
					>
						{{ t(link.nameKey) }}
					</RouterLink>
					<RouterLink
						v-if="onlineOrderingEnabled"
						:to="accountPath"
						class="flex items-center gap-3 border border-neutral-900 rounded-full px-4 py-3 text-neutral-900 transition hover:bg-neutral-900 hover:text-amber-200"
						@click="closeMenu"
					>
						<FontAwesomeIcon :icon="faCircleUser" class="h-4 w-4" />
						<span>{{ accountLabel }}</span>
					</RouterLink>
					<RouterLink
						v-if="onlineOrderingEnabled"
						class="flex items-center gap-3 border border-neutral-900 rounded-full px-4 py-3 text-neutral-900 transition hover:bg-neutral-900 hover:text-amber-200"
						to="/cart"
						@click="closeMenu"
					>
						<FontAwesomeIcon
							:icon="faShoppingBag"
							class="h-4 w-4"
						/>
						<span>{{ t("header.cart") }}</span>
						<span
							v-if="totalItems > 0"
							class="ml-auto h-6 w-6 flex items-center justify-center rounded-full bg-amber-500 text-xs text-neutral-900 font-bold"
							data-test="cart-count"
						>
							{{ totalItems }}
						</span>
					</RouterLink>
					<RouterLink
						v-else
						class="flex items-center gap-3 border border-neutral-900 rounded-full px-4 py-3 text-neutral-900 transition hover:bg-neutral-900 hover:text-amber-200"
						to="/visit-list"
						@click="closeMenu"
					>
						<FontAwesomeIcon :icon="faListCheck" class="h-4 w-4" />
						<span>{{ t("header.visitList") }}</span>
						<span
							v-if="visitListTotalItems > 0"
							class="ml-auto h-6 w-6 flex items-center justify-center rounded-full bg-amber-500 text-xs text-neutral-900 font-bold"
							data-test="visit-list-count"
						>
							{{ visitListTotalItems }}
						</span>
					</RouterLink>
				</nav>
			</div>
		</transition>
	</header>
</template>

<style scoped>
/*noinspection ALL*/
.fade-enter-active,
.fade-leave-active {
	transition: opacity 0.2s ease;
}

/*noinspection ALL*/
.fade-enter-from,
.fade-leave-to {
	opacity: 0;
}
</style>
