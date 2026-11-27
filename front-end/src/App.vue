<script lang="ts" setup>
import type { Script } from "@unhead/vue";
import { useI18n } from "vue-i18n";

type SeoRouteKey =
	| "home"
	| "products"
	| "product"
	| "about"
	| "contact"
	| "privacy"
	| "shippingReturns"
	| "terms"
	| "visitList"
	| "cart"
	| "account"
	| "admin"
	| "checkout"
	| "notFound";

const brandName = "Agroindustria Torca";
const themeColor = "#f6ecdd";
const siteUrl = "https://agroindustriatorca.com";
const socialImageUrl =
	"https://agroindustriatorca.s3.us-east-1.amazonaws.com/images/chocolate.jpeg";
const route = useRoute();
const { locale, t } = useI18n();
const noindexMatchers = [
	/^\/account(?:\/|$)/,
	/^\/admin(?:\/|$)/,
	/^\/api(?:\/|$)/,
	/^\/cart(?:\/|$)/,
	/^\/checkout(?:\/|$)/,
	/^\/visit-list(?:\/|$)/
];
const canonicalUrl = computed(() =>
	new URL(route.path || "/", `${siteUrl}/`).toString()
);
const isNotFoundRoute = computed(() => route.name === "/[...all]");
const seoRouteKey = computed<SeoRouteKey>(() => {
	const routeName = String(route.name || "");

	if (routeName === "/products/[slug]") return "product";
	if (routeName === "/products") return "products";
	if (routeName === "/about") return "about";
	if (routeName === "/contact") return "contact";
	if (routeName === "/privacy") return "privacy";
	if (routeName === "/shipping-returns") return "shippingReturns";
	if (routeName === "/terms") return "terms";
	if (routeName === "/visit-list") return "visitList";
	if (routeName === "/cart") return "cart";
	if (routeName.startsWith("/account")) return "account";
	if (routeName === "/admin") return "admin";
	if (routeName.startsWith("/checkout")) return "checkout";
	if (routeName === "/[...all]") return "notFound";
	return "home";
});
const pageTitle = computed(() => t(`seo.${seoRouteKey.value}.title`));
const pageDescription = computed(() =>
	t(`seo.${seoRouteKey.value}.description`)
);
const documentTitle = computed(() =>
	pageTitle.value.includes(brandName)
		? pageTitle.value
		: `${pageTitle.value} | ${brandName}`
);
const siteDescription = computed(() => t("seo.site.description"));
const ogLocale = computed(() => (locale.value === "en" ? "en_US" : "es_EC"));
const robotsContent = computed(() => {
	if (isNotFoundRoute.value) return "noindex,follow";
	if (noindexMatchers.some(matcher => matcher.test(route.path))) {
		return "noindex,nofollow";
	}
	return "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1";
});
const structuredData = computed(() => [
	{
		"@context": "https://schema.org",
		"@type": "Organization",
		description: siteDescription.value,
		email: "agroindustria.torca.2018@gmail.com",
		name: brandName,
		telephone: "+593995564101",
		url: siteUrl
	},
	{
		"@context": "https://schema.org",
		"@id": `${siteUrl}/#store`,
		"@type": "Store",
		address: {
			"@type": "PostalAddress",
			addressCountry: "EC",
			addressLocality: "Quevedo",
			addressRegion: "Los Ríos",
			streetAddress: "Ciudadela Progreso, junto al Colegio América"
		},
		description: siteDescription.value,
		email: "agroindustria.torca.2018@gmail.com",
		name: brandName,
		openingHours: "Mo-Sa 09:00-18:00",
		telephone: "+593995564101",
		url: siteUrl
	},
	{
		"@context": "https://schema.org",
		"@type": "WebSite",
		description: siteDescription.value,
		name: brandName,
		url: siteUrl
	}
]);

useHead(() => {
	const analyticsScripts = (
		import.meta.env.PROD
			? [
					{
						defer: true,
						key: "umami-torca",
						src: "https://analytics.agroindustriatorca.com/script.js",
						"data-website-id":
							"1c84e933-1dec-4d97-913a-502469ec546e"
					},
					{
						defer: true,
						key: "umami-jacobdanderson",
						src: "https://analytics.jacobdanderson.net/script.js",
						"data-website-id":
							"09587052-df22-4665-9d72-357cb45a73c2"
					}
				]
			: []
	) satisfies Script[];
	const structuredDataScripts = structuredData.value.map((entry, index) => ({
		innerHTML: JSON.stringify(entry),
		key: `ld-json-${index}`,
		type: "application/ld+json" as const
	})) satisfies Script[];

	return {
		htmlAttrs: {
			lang: locale.value || "es"
		},
		title: documentTitle.value,
		meta: [
			{
				name: "description",
				content: pageDescription.value
			},
			{
				property: "og:title",
				content: documentTitle.value
			},
			{
				property: "og:description",
				content: pageDescription.value
			},
			{
				property: "og:type",
				content: "website"
			},
			{
				property: "og:url",
				content: canonicalUrl.value
			},
			{
				property: "og:site_name",
				content: brandName
			},
			{
				property: "og:locale",
				content: ogLocale.value
			},
			{
				property: "og:image",
				content: socialImageUrl
			},
			{
				name: "twitter:card",
				content: "summary_large_image"
			},
			{
				name: "twitter:title",
				content: documentTitle.value
			},
			{
				name: "twitter:description",
				content: pageDescription.value
			},
			{
				name: "twitter:image",
				content: socialImageUrl
			},
			{
				name: "robots",
				content: robotsContent.value
			},
			{
				name: "theme-color",
				content: themeColor
			}
		],
		link: [
			{
				rel: "canonical",
				href: canonicalUrl.value
			}
		],
		script: [...analyticsScripts, ...structuredDataScripts]
	};
});
</script>

<template>
	<RouterView class="min-h-screen" />
</template>
