export const siteUrl = "https://agroindustriatorca.com";

export const publicStaticRoutes = [
	"/",
	"/about",
	"/products",
	"/contact",
	"/privacy",
	"/shipping-returns",
	"/terms"
];

export const publicProductRoutes = [
	"/products/barra-70",
	"/products/barra-85",
	"/products/barra-naranja",
	"/products/barra-almendra",
	"/products/gift-box",
	"/products/cacao-nibs",
	"/products/hot-chocolate",
	"/products/cacao-powder"
];

export const appShellRoutes = [
	"/account",
	"/account/forgot-password",
	"/account/login",
	"/account/reset-password",
	"/account/signup",
	"/account/verify-email",
	"/admin",
	"/cart",
	"/checkout/cancel",
	"/checkout/success",
	"/visit-list"
];

export const notFoundRoute = "/404";

export const privateSitemapExcludes = [
	...appShellRoutes,
	notFoundRoute,
	"/checkout"
];
