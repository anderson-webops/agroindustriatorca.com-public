import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const projectRoot = process.cwd();

function readProjectFile(path: string): string {
	return readFileSync(resolve(projectRoot, path), "utf8");
}

describe("production readiness guardrails", () => {
	it("keeps maintenance scripts lockfile-safe", () => {
		const packageJson = JSON.parse(readProjectFile("../package.json")) as {
			scripts?: Record<string, string>;
		};
		const cleanScript = packageJson.scripts?.clean || "";
		const gitignore = readProjectFile("../.gitignore");
		const readme = readProjectFile("../README.md");

		expect(cleanScript).toContain("rm -rf node_modules");
		expect(cleanScript).not.toContain("sudo");
		expect(cleanScript).not.toContain("package-lock");
		expect(cleanScript).not.toContain("pnpm-lock");
		expect(existsSync(resolve(projectRoot, "../package-lock.json"))).toBe(true);
		expect(existsSync(resolve(projectRoot, "../front-end/package-lock.json"))).toBe(
			false
		);
		expect(existsSync(resolve(projectRoot, "../back-end/package-lock.json"))).toBe(
			false
		);
		expect(gitignore).toContain("front-end/package-lock.json");
		expect(gitignore).toContain("back-end/package-lock.json");
		expect(readme).toContain("root `package-lock.json` is the only committed lockfile");
	});

	it("keeps Spanish storefront copy fully localized", () => {
		const spanishLocale = readProjectFile("locales/es.yml");
		const frontendProducts = readProjectFile("src/data/defaultProducts.ts");
		const backendProducts = readProjectFile("../back-end/src/data/defaultProducts.ts");
		const backendCatalog = readProjectFile("../back-end/src/services/catalog.ts");

		expect(spanishLocale).not.toContain("bean-to-bar");
		expect(spanishLocale).not.toContain("Country code");
		expect(spanishLocale).not.toContain("Codigo de pais");
		expect(spanishLocale).toContain('country: "Pa\u00eds"');
		expect(frontendProducts).not.toContain("Confít");
		expect(backendProducts).not.toContain("Confít");
		expect(frontendProducts).toContain("Chocolate con Naranja Confitada");
		expect(backendProducts).toContain("Chocolate con Naranja Confitada");
		expect(backendCatalog).toContain("legacyProductCopyPatches");
		expect(backendCatalog).toContain("repairLegacyProductData");
		expect(backendCatalog).toContain('slug: "barra-naranja"');
		expect(backendCatalog).toContain('field: "name.es"');
		expect(backendCatalog).toContain("Chocolate con Naranja Confít");
		expect(backendCatalog).toContain("Chocolate con Naranja Confitada");
		expect(backendCatalog).toContain("[patch.field]: patch.from");
		expect(backendCatalog).toContain("[patch.field]: patch.to");
		expect(backendCatalog).toContain("Product.updateOne");
		expect(backendCatalog).toContain("await repairLegacyProductData();");
	});

	it("keeps catalog collections explicit across seeds, API, filters, admin, and product visuals", () => {
		const frontendProducts = readProjectFile("src/data/defaultProducts.ts");
		const backendProducts = readProjectFile("../back-end/src/data/defaultProducts.ts");
		const productTypes = readProjectFile("src/types.ts");
		const productSchema = readProjectFile(
			"../back-end/src/models/schemas/Product.ts"
		);
		const server = readProjectFile("../back-end/src/server.ts");
		const backendCatalog = readProjectFile("../back-end/src/services/catalog.ts");
		const productsPage = readProjectFile("src/pages/products.vue");
		const adminPage = readProjectFile("src/pages/admin.vue");
		const productCard = readProjectFile("src/components/ProductCard.vue");
		const productDetail = readProjectFile("src/pages/products/[slug].vue");
		const productVisuals = readProjectFile("src/utils/productVisuals.ts");

		for (const collection of ["bars", "pantry", "gifts"]) {
			expect(frontendProducts).toContain(`collection: "${collection}"`);
			expect(backendProducts).toContain(`collection: "${collection}"`);
		}

		expect(productTypes).toContain(
			'export type ProductCollection = "bars" | "pantry" | "gifts";'
		);
		expect(productTypes).toContain("collection?: ProductCollection");
		expect(productSchema).toContain('enum: ["bars", "pantry", "gifts"]');
		expect(productSchema).toContain("collectionKey");
		expect(productSchema).not.toContain("\n\t\tcollection: {");
		expect(productSchema).toContain("default: \"bars\"");
		expect(productSchema).toContain("index: true");
		expect(server).toContain(
			'collection: z.enum(["bars", "pantry", "gifts"]).default("bars")'
		);
		expect(server).toContain('collection: product.collectionKey || "bars"');
		expect(server).toContain("collectionKey: collection");
		expect(server).toContain("product.collectionKey = payload.collection;");
		expect(backendCatalog).toContain("defaultCollectionBySlug");
		expect(backendCatalog).toContain("{ collectionKey: { $exists: false } }");
		expect(backendCatalog).toContain("{ collectionKey: null }");
		expect(backendCatalog).toContain('{ collectionKey: "" }');
		expect(backendCatalog).toContain("collectionKey: collection");
		expect(productsPage).toContain("type CollectionKey = \"all\" | ProductCollection");
		expect(productsPage).toContain("if (product.collection");
		expect(adminPage).toContain("collection: ProductCollection");
		expect(adminPage).toContain('collection: "bars"');
		expect(adminPage).toContain("collection: product.collection || \"bars\"");
		expect(adminPage).toContain("collection: form.value.collection");
		expect(adminPage).toContain('name="collection"');
		expect(productVisuals).toContain("productVisualClassBySlug");
		expect(productVisuals).toContain("getProductVisualClass");
		expect(productVisuals).toContain('"cacao-powder"');
		expect(productVisuals).toContain('"gift-box"');
		expect(productCard).toContain("getProductVisualClass");
		expect(productCard).toContain(":class=\"productVisualClass\"");
		expect(productDetail).toContain("getProductVisualClass");
		expect(productDetail).toContain(":class=\"productVisualClass\"");
	});

	it("keeps catalog-only mode as the fail-closed public default", () => {
		const storefrontStore = readProjectFile("src/stores/storefront.ts");
		const productCard = readProjectFile("src/components/ProductCard.vue");
		const productDetail = readProjectFile("src/pages/products/[slug].vue");
		const productsPage = readProjectFile("src/pages/products.vue");
		const cartPage = readProjectFile("src/pages/cart.vue");
		const header = readProjectFile("src/components/TheHeader.vue");
		const footer = readProjectFile("src/components/TheFooter.vue");
		const server = readProjectFile("../back-end/src/server.ts");
		const backendConfig = readProjectFile("../back-end/src/config/env.ts");
		const spanishLocale = readProjectFile("locales/es.yml");
		const englishLocale = readProjectFile("locales/en.yml");

		expect(storefrontStore).toContain("function catalogOnlyConfig()");
		expect(storefrontStore).toContain("onlineOrderingEnabled: false");
		expect(storefrontStore).toContain("this.config = catalogOnlyConfig()");
		expect(productCard).toContain('v-if="onlineOrderingEnabled"');
		expect(productCard).toContain("add-to-visit-list-");
		expect(productCard).toContain("useVisitListStore");
		expect(productDetail).toContain(
			'data-test="product-store-purchase-notice"'
		);
		expect(productsPage).toContain(
			'data-test="catalog-purchase-notice"'
		);
		expect(productsPage).toContain('to="/visit-list"');
		expect(cartPage).toContain('data-test="cart-catalog-mode"');
		expect(header).toContain('v-if="onlineOrderingEnabled"');
		expect(header).toContain('data-test="nav-visit-list"');
		expect(footer).toContain("storefrontStore.onlineOrderingEnabled");
		expect(backendConfig).toContain(
			'onlineOrderingEnabled: rawEnv.ONLINE_ORDERING_ENABLED === "true"'
		);
		expect(server).toContain("function rejectDisabledOnlineOrdering");
		expect(server).toContain('code: "ONLINE_ORDERING_DISABLED"');
		for (const route of [
			'app.post("/api/cart"',
			'app.post("/api/checkout/quote"',
			'app.post("/api/checkout/session"'
		]) {
			expect(server.indexOf(route)).toBeGreaterThan(-1);
			expect(
				server.indexOf("rejectDisabledOnlineOrdering", server.indexOf(route))
			).toBeLessThan(server.indexOf("try {", server.indexOf(route)));
		}
		expect(spanishLocale).toContain(
			'catalogNotice: "Catálogo en línea · Compra en nuestra tienda de Quevedo"'
		);
		expect(englishLocale).toContain(
			'catalogNotice: "Online catalog · Buy at our Quevedo store"'
		);
	});

	it("does not ship unused starter-template locale files", () => {
		const localesModule = readProjectFile("src/modules/i18n.ts");

		expect(localesModule).toContain('import.meta.glob("../../locales/*.yml"');
		expect(existsSync(resolve(projectRoot, "otherLocales"))).toBe(false);
	});

	it("does not keep unused starter dependencies in the frontend manifest", () => {
		const frontendPackage = JSON.parse(readProjectFile("package.json")) as {
			dependencies?: Record<string, string>;
			devDependencies?: Record<string, string>;
			optionalDependencies?: Record<string, string>;
		};
		const directDependencies = new Set([
			...Object.keys(frontendPackage.dependencies || {}),
			...Object.keys(frontendPackage.devDependencies || {}),
			...Object.keys(frontendPackage.optionalDependencies || {})
		]);

		for (const unusedPackage of [
			"@iconify-json/carbon",
			"@types/bootstrap",
			"@types/leaflet",
			"bootstrap",
			"cross-env",
			"dompurify",
			"follow-redirects",
			"leaflet",
			"vite-plugin-pages",
			"@oxc-parser/binding-linux-arm64-gnu",
			"@oxc-resolver/binding-linux-arm64-gnu",
			"@rolldown/binding-linux-arm64-gnu"
		]) {
			expect(directDependencies.has(unusedPackage)).toBe(false);
		}
	});

	it("does not keep unused starter dependencies in the backend manifest", () => {
		const backendPackage = JSON.parse(
			readProjectFile("../back-end/package.json")
		) as {
			dependencies?: Record<string, string>;
			devDependencies?: Record<string, string>;
		};
		const directDependencies = new Set([
			...Object.keys(backendPackage.dependencies || {}),
			...Object.keys(backendPackage.devDependencies || {})
		]);

		for (const unusedPackage of [
			"@types/body-parser",
			"body-parser",
			"esbuild",
			"express-validator",
			"marked",
			"moment",
			"multer",
			"nodemon"
		]) {
			expect(directDependencies.has(unusedPackage)).toBe(false);
		}

		expect(
			existsSync(resolve(projectRoot, "../back-end/src/types/session/CustomSession.ts"))
		).toBe(false);
		expect(
			existsSync(
				resolve(projectRoot, "../back-end/src/types/session/express-session.d.ts")
			)
		).toBe(false);
		const expressTypes = readProjectFile(
			"../back-end/src/types/session/express.d.ts"
		);
		expect(expressTypes).toContain("adminAuthVersion?: number");
		expect(expressTypes).toContain("customerAuthVersion?: number");
		expect(expressTypes).toContain("currentAdmin?: Record<string, unknown>");
		expect(expressTypes).toContain("currentAdminDocument?: IAdmin");
		expect(expressTypes).toContain("currentCustomerDocument?: ICustomer");
	});

	it("keeps frontend README files specific to this storefront", () => {
		const modulesReadme = readProjectFile("src/modules/README.md");
		const layoutsReadme = readProjectFile("src/layouts/README.md");
		const localesReadme = readProjectFile("locales/README.md");

		expect(modulesReadme).toContain("Startup modules for the Torca Vue app");
		expect(layoutsReadme).toContain("production shell");
		expect(localesReadme).toContain("production locale files");
		expect(modulesReadme).not.toContain("A custom user module system");
		expect(layoutsReadme).not.toContain("layout: home");
		expect(localesReadme).not.toContain("If you are using VS Code");
	});

	it("keeps selected mobile navigation readable on dark active pills", () => {
		const header = readProjectFile("src/components/TheHeader.vue");

		expect(header).toContain('active-class="bg-neutral-950 !text-amber-100"');
	});

	it("keeps production forms friendly to autofill and mobile keyboards", () => {
		const contact = readProjectFile("src/pages/contact.vue");
		const cart = readProjectFile("src/pages/cart.vue");
		const login = readProjectFile("src/pages/account/login.vue");
		const signup = readProjectFile("src/pages/account/signup.vue");
		const forgot = readProjectFile("src/pages/account/forgot-password.vue");
		const reset = readProjectFile("src/pages/account/reset-password.vue");
		const account = readProjectFile("src/pages/account/index.vue");
		const admin = readProjectFile("src/pages/admin.vue");

		for (const file of [contact, cart, login, signup, forgot, reset, account]) {
			expect(file).toContain('autocomplete="on"');
		}

		for (const file of [contact, cart, login, signup, forgot]) {
			expect(file).toContain('autocomplete="email"');
			expect(file).toContain('inputmode="email"');
			expect(file).toContain('name="email"');
		}

		for (const file of [signup, reset]) {
			expect(file).toContain('autocomplete="new-password"');
			expect(file).toContain('name="confirmPassword"');
		}

		for (const file of [cart, signup, account]) {
			expect(file).toContain('autocomplete="tel"');
			expect(file).toContain('inputmode="tel"');
			expect(file).toContain('autocomplete="country"');
			expect(file).toContain('name="country"');
		}

		expect(cart).toContain('autocomplete="street-address"');
		expect(cart).toContain('inputmode="numeric"');
		expect(account).toContain('autocomplete="street-address"');
		expect(admin).toContain('autocomplete="current-password"');
		expect(admin).toContain('autocomplete="off"');
		expect(admin).toContain('inputmode="decimal"');
		expect(admin).toContain('inputmode="numeric"');
	});

	it("keeps repository text and binary normalization explicit", () => {
		const attributes = readProjectFile("../.gitattributes");

		expect(attributes).toContain("* text=auto eol=lf");
		expect(attributes).toContain("*.woff2 binary");
		expect(attributes).toContain("*.png binary");
		expect(attributes).toContain("*.ico binary");
	});

	it("ships a standard security contact file for vulnerability reports", () => {
		const canonicalSecurityTxt = readProjectFile(
			"public/.well-known/security.txt"
		);
		const mirrorSecurityTxt = readProjectFile("public/security.txt");
		const verifyArtifacts = readProjectFile(
			"../scripts/verify-production-artifacts.mjs"
		);

		expect(canonicalSecurityTxt).toBe(mirrorSecurityTxt);
		expect(canonicalSecurityTxt).toContain(
			"Contact: mailto:agroindustria.torca.2018@gmail.com"
		);
		expect(canonicalSecurityTxt).toContain(
			"Contact: https://agroindustriatorca.com/contact"
		);
		expect(canonicalSecurityTxt).toContain(
			"Canonical: https://agroindustriatorca.com/.well-known/security.txt"
		);
		expect(canonicalSecurityTxt).toContain("Preferred-Languages: es, en");
		expect(canonicalSecurityTxt).toContain("Expires: ");
		expect(verifyArtifacts).toContain(".well-known/security.txt");
		expect(verifyArtifacts).toContain("security.txt mirror must match");
	});

	it("keeps desktop header actions from wrapping into uneven pills", () => {
		const header = readProjectFile("src/components/TheHeader.vue");

		expect(header).toContain("whitespace-nowrap rounded-full");
		expect(header).toContain("shrink-0 items-center gap-2 whitespace-nowrap");
	});

	it("ships public policy pages for storefront trust and compliance", () => {
		const footer = readProjectFile("src/components/TheFooter.vue");
		const sitemapRoutes = readProjectFile("sitemap-routes.mjs");
		const app = readProjectFile("src/App.vue");
		const productDetail = readProjectFile("src/pages/products/[slug].vue");
		const a11ySmoke = readProjectFile("../scripts/a11y-smoke.mjs");
		const visualAudit = readProjectFile("../scripts/visual-audit.mjs");

		for (const route of ["/privacy", "/shipping-returns", "/terms"]) {
			expect(sitemapRoutes).toContain(`"${route}"`);
			expect(footer).toContain(`to: "${route}"`);
		}

		for (const pagePath of [
			"src/pages/privacy.vue",
			"src/pages/shipping-returns.vue",
			"src/pages/terms.vue"
		]) {
			expect(existsSync(resolve(projectRoot, pagePath))).toBe(true);
		}

		expect(app).toContain('routeName === "/privacy"');
		expect(app).toContain('routeName === "/shipping-returns"');
		expect(app).toContain('routeName === "/terms"');
		expect(footer).toContain("policyLinks");
		expect(footer).toContain("footer.policyTitle");
		expect(footer).toContain("socialLinks");
		expect(footer).toContain("iconPath");
		expect(footer).toContain("iconViewBox");
		expect(footer).toContain('aria-label="link.label"');
		expect(footer).toContain('class="sr-only"');
		expect(footer).not.toContain("<FontAwesomeIcon");
		expect(a11ySmoke).toContain("publicStaticRoutes");
		expect(a11ySmoke).toContain("appShellRoutes");
		expect(a11ySmoke).toContain("publicProductRoutes");
		expect(visualAudit).toContain("publicStaticRoutes");
		expect(visualAudit).toContain("appShellRoutes");
		expect(visualAudit).toContain("publicProductRoutes");
		expect(visualAudit).toContain("notFoundRoute");
		expect(visualAudit).toContain("checkoutStateRoutes");
		expect(visualAudit).toContain("distNotFoundPath");
		expect(visualAudit).toContain("expectedStatusForRoute");
		expect(visualAudit).toContain('route === "/does-not-exist" ? 404 : 200');
		expect(visualAudit).toContain("navigationStatus");
		expect(visualAudit).toContain("state-footer");
		expect(visualAudit).toContain("addProductToCartAndOpenCart");
		expect(visualAudit).toContain("state-add-to-cart");
		expect(visualAudit).toContain("submitManualOrderRequest");
		expect(visualAudit).toContain("state-manual-order-submit");
		expect(visualAudit).toContain("state-admin-invoice-queue");
		expect(visualAudit).toContain('[data-test="admin-invoice-form"]');
		expect(visualAudit).toContain('[data-test="cart-manual-submit"]');
		expect(visualAudit).toContain("VISUAL-ORDER");
		expect(visualAudit).toContain('[data-test="product-add-to-cart"]');
		expect(visualAudit).toContain('[data-test="product-go-cart"]');
		expect(productDetail).toContain('data-test="product-add-to-cart"');
		expect(productDetail).toContain('data-test="product-go-cart"');
		expect(visualAudit).toContain("scrollToPageBottom");
		expect(visualAudit).toContain("window.scrollTo");
		expect(visualAudit).toContain(
			'"/checkout/success?session_id=visual_audit_session"'
		);
	});

	it("keeps checkout success copy aligned with the actual payment state", () => {
		const successPage = readProjectFile("src/pages/checkout/success.vue");
		const esLocale = readProjectFile("locales/es.yml");
		const enLocale = readProjectFile("locales/en.yml");

		expect(successPage).toContain("const statusTitle = computed");
		expect(successPage).toContain(
			'const status = ref<"loading" | "success" | "error">("error")'
		);
		expect(successPage).toContain(
			'const errorMessage = ref(t("checkout.missingSession"))'
		);
		expect(successPage).toContain('status.value === "success"');
		expect(successPage).toContain('status.value === "loading"');
		expect(successPage).toContain('status.value = "loading"');
		expect(successPage).toContain('t("checkout.successTitle")');
		expect(successPage).toContain('t("checkout.loadingTitle")');
		expect(successPage).toContain('t("checkout.errorTitle")');
		expect(esLocale).toContain('loadingTitle: "Verificando tu pedido"');
		expect(esLocale).toContain(
			'errorTitle: "No pudimos confirmar este pedido."'
		);
		expect(enLocale).toContain('loadingTitle: "Checking your order"');
		expect(enLocale).toContain(
			'errorTitle: "We couldn\'t confirm this order."'
		);
	});

	it("keeps CI aligned with the root deploy-readiness gates", () => {
		const ciWorkflow = readProjectFile("../.github/workflows/ci.yml");

	expect(ciWorkflow).toContain("NPM_VERSION: 12.2.3");
	expect(ciWorkflow).toContain("NODE_VERSION: 26.13.1");
		expect(ciWorkflow).toContain("workflow_dispatch:");
		expect(ciWorkflow).toMatch(
			/uses: actions\/checkout@[0-9a-f]{40} # v7/
		);
		expect(ciWorkflow).toMatch(
			/uses: actions\/setup-node@[0-9a-f]{40} # v7/
		);
		expect(ciWorkflow).toContain("run: npm ci");
		expect(ciWorkflow).toContain("run: npm run runtime:smoke");
		expect(ciWorkflow).toContain("run: npm run deps:check");
		expect(ciWorkflow).toContain("run: npm audit");
		expect(ciWorkflow).toContain("run: npm run lint");
		expect(ciWorkflow).toContain("run: npm run typecheck");
		expect(ciWorkflow).toContain("run: npm test");
		expect(ciWorkflow).toContain("run: npm run a11y");
		expect(ciWorkflow).toContain("run: npm run build");
		expect(ciWorkflow).toContain("run: npm run verify:artifacts");
		expect(ciWorkflow).toContain("runs-on: ubuntu-24.04-arm");
		expect(ciWorkflow).toContain("Linux ARM64 direct runtime build");
		expect(ciWorkflow).toContain("Verify direct production runtime");
		expect(ciWorkflow).toContain("npm prune --omit=dev");
		expect(ciWorkflow).not.toContain("docker build");
		expect(ciWorkflow).toContain(
			"run: npm run deploy:preflight -- --skip-live --nginx-config deploy/nginx-agroindustriatorca.conf.example"
		);
		expect(ciWorkflow).toContain(
			"run: npm run deploy:preflight -- --skip-live --nginx-config deploy/nginx-torca-static-edge.locations.conf"
		);
		expect(ciWorkflow).toContain("run: npm run smoke:local");
		expect(ciWorkflow).toContain("run: npm run deploy:bundle");
		expect(ciWorkflow.indexOf("run: npm ci")).toBeLessThan(
			ciWorkflow.indexOf("run: npm run runtime:smoke")
		);
		expect(ciWorkflow.indexOf("run: npm run runtime:smoke")).toBeLessThan(
			ciWorkflow.indexOf("run: npm run deps:check")
		);
		expect(ciWorkflow.indexOf("run: npm run deps:check")).toBeLessThan(
			ciWorkflow.indexOf("run: npm audit")
		);
		expect(ciWorkflow.indexOf("run: npm run build")).toBeLessThan(
			ciWorkflow.indexOf("run: npm run a11y")
		);
		expect(ciWorkflow.indexOf("run: npm run build")).toBeLessThan(
			ciWorkflow.indexOf("deploy/nginx-agroindustriatorca.conf.example")
		);
		expect(ciWorkflow.indexOf("run: npm run build")).toBeLessThan(
			ciWorkflow.indexOf("deploy/nginx-torca-static-edge.locations.conf")
		);
		expect(ciWorkflow.indexOf("deploy/nginx-agroindustriatorca.conf.example")).toBeLessThan(
			ciWorkflow.indexOf("deploy/nginx-torca-static-edge.locations.conf")
		);
		expect(ciWorkflow.indexOf("run: npm run build")).toBeLessThan(
			ciWorkflow.indexOf("run: npm run smoke:local")
		);
		expect(ciWorkflow.indexOf("run: npm run build")).toBeLessThan(
			ciWorkflow.indexOf("run: npm run deploy:bundle")
		);
		expect(ciWorkflow).not.toContain("run: npm install\n");
		expect(ciWorkflow).not.toContain("run: npm i\n");
		expect(ciWorkflow).not.toContain("cypress-io/github-action");
	});

	it("ships a production smoke command for post-deploy verification", () => {
		const packageJson = JSON.parse(readProjectFile("../package.json")) as {
			scripts?: Record<string, string>;
		};
		const smokeScript = readProjectFile("../scripts/production-smoke.mjs");

		expect(packageJson.scripts?.["smoke:production"]).toBe(
			"node scripts/production-smoke.mjs"
		);
		expect(packageJson.scripts?.["smoke:local"]).toBe(
			"node scripts/local-production-smoke.mjs"
		);
		expect(packageJson.scripts?.["smoke:local:serve"]).toBe(
			"node scripts/local-production-smoke.mjs --serve-only"
		);
		expect(smokeScript).toContain("/deployment.json");
		expect(smokeScript).toContain("/robots.txt");
		expect(smokeScript).toContain("/.well-known/security.txt");
		expect(smokeScript).toContain("/security.txt");
		expect(smokeScript).toContain("/sitemap.xml");
		expect(smokeScript).toContain("/api/healthz");
		expect(smokeScript).toContain("/api/readyz");
		expect(smokeScript).toContain("/api/store/config");
		expect(smokeScript).toContain("/api/checkout/quote");
		expect(smokeScript).toContain("/api/checkout/session");
		expect(smokeScript).toContain("/api/account/me");
		expect(smokeScript).toContain("/api/admin/me");
		expect(smokeScript).toContain("/api/admin/products");
		expect(smokeScript).toContain("expectNetworkFamilyReachability");
		expect(smokeScript).toContain("--skip-network-family-check");
		expect(smokeScript).toContain("Fix or remove unreachable public DNS records");
		expect(smokeScript).toContain("expectLaunchInstrumentation");
		expect(smokeScript).toContain("analytics.agroindustriatorca.com/script.js");
		expect(smokeScript).toContain("analytics.jacobdanderson.net/script.js");
		expect(smokeScript).toContain("expectedProductCollections");
		expect(smokeScript).toContain("buildSafeLaunchOrderPayload");
		expect(smokeScript).toContain("onlineOrderingEnabled");
		expect(smokeScript).toContain("ONLINE_ORDERING_DISABLED");
		expect(smokeScript).toContain("catalog-only boundary");
		expect(smokeScript).toContain("checkout enabled; avoiding production order/session creation");
		expect(smokeScript).toContain("--expect-commit");
		expect(smokeScript).toContain("--skip-api");
		expect(smokeScript).toContain("publicStaticRoutes");
		expect(smokeScript).toContain("publicProductRoutes");
		expect(smokeScript).toContain("appShellRoutes");
		expect(smokeScript).toContain("expectedPublicSitemapUrls");
		expect(smokeScript).toContain("routeExpectedText");
		expect(smokeScript).toContain("expectedTextForRoute");
		expect(smokeScript).toContain("/privacy");
		expect(smokeScript).toContain("/shipping-returns");
		expect(smokeScript).toContain("/terms");
		expect(smokeScript).toContain("/products/cacao-powder");
		expect(smokeScript).toContain("/account/signup");
		expect(smokeScript).toContain("/checkout/success");
		expect(smokeScript).toContain(
			'"/checkout/success": "No pudimos confirmar este pedido."'
		);
		expect(smokeScript).not.toContain(
			'"/checkout/success": "Gracias. Tu pedido quedó confirmado."'
		);
		expect(smokeScript).toContain("forbiddenSitemapPaths");
		expect(smokeScript).toContain("expectSecurityHeaders");
		expect(smokeScript).toContain("content-security-policy");
		expect(smokeScript).toContain("strict-transport-security");
		expect(smokeScript).toContain("permissions-policy");
		expect(smokeScript).toContain("expectCacheControl");
		expect(smokeScript).toContain("deploymentFailures");
		expect(smokeScript).toContain("collectFailure(deploymentFailures");
		expect(smokeScript).toContain("max-age=3600");
		expect(smokeScript).toContain("no-store");
		expect(smokeScript).toContain("expectNotFoundPage");
		expect(smokeScript).toContain('path: "/does-not-exist"');
		expect(smokeScript).toContain("expected 404");
		expect(smokeScript).toContain("Likely deployment fixes");
		expect(smokeScript).toContain("commitMatchesExpected");
		expect(smokeScript).toContain("hasLikelyStaticEdgeFailure");
		expect(smokeScript).toContain(
			"/deployment.json already reports ${liveCommit}; focus on edge config"
		);
		expect(smokeScript).toContain(
			"deploy/nginx-torca-static-edge.locations.conf"
		);
		expect(smokeScript).toContain("Deploy the complete front-end/dist directory");
		expect(smokeScript).toContain("try_files $uri $uri/index.html $uri.html =404");
		expect(smokeScript).toContain("error_page 404 /404/index.html");
	});

	it("ships a local production smoke gate for pre-deploy route and header checks", () => {
		const localSmokeScript = readProjectFile(
			"../scripts/local-production-smoke.mjs"
		);
		const readme = readProjectFile("../README.md");

		expect(localSmokeScript).toContain("front-end/dist");
		expect(localSmokeScript).toContain("scripts/production-smoke.mjs");
		expect(localSmokeScript).toContain("--check-root-health");
		expect(localSmokeScript).toContain("defaultProductSeedsPath");
		expect(localSmokeScript).toContain("loadLocalProducts");
		expect(localSmokeScript).toContain("defaultProductSeeds.map");
		expect(localSmokeScript).toContain("isValidLocalOrderPayload");
		expect(localSmokeScript).toContain("localQuoteForPayload");
		expect(localSmokeScript).toContain('pathname === "/api/checkout/quote"');
		expect(localSmokeScript).toContain('pathname === "/api/checkout/session"');
		expect(localSmokeScript).toContain('pathname === "/api/account/me"');
		expect(localSmokeScript).toContain('pathname === "/api/admin/me"');
		expect(localSmokeScript).toContain('pathname === "/api/admin/products"');
		expect(localSmokeScript).toContain("runCatalogModeOrderSmoke");
		expect(localSmokeScript).toContain("ok catalog-only ordering boundary");
		expect(localSmokeScript).toContain('pathname === "/api/cart"');
		expect(localSmokeScript).toContain('code: "ONLINE_ORDERING_DISABLED"');
		expect(localSmokeScript).toContain("--serve-only");
		expect(localSmokeScript).toContain("Local production smoke server running at");
		expect(localSmokeScript).toContain("/api/healthz");
		expect(localSmokeScript).toContain("/api/store/config");
		expect(localSmokeScript).toContain("public, max-age=31536000, immutable");
		expect(localSmokeScript).toContain("public, max-age=3600");
		expect(localSmokeScript).toContain("resolveStaticHtmlRoute(pathname)");
		expect(localSmokeScript).toContain("deployment.json");
		expect(readme).toContain("npm run smoke:local");
		expect(readme).toContain("npm run smoke:local:serve");
		expect(readme).toContain("built default catalog");
		expect(readme).toContain("production-style HTTP server");
		expect(readme).toContain("DNS A/AAAA HTTPS reachability");
		expect(readme).toContain("catalog-only ordering boundary");
	});

	it("ships a complete deploy bundle command for static-edge releases", () => {
		const packageJson = JSON.parse(readProjectFile("../package.json")) as {
			scripts?: Record<string, string>;
		};
		const bundleScript = readProjectFile("../scripts/create-deploy-bundle.mjs");
		const readme = readProjectFile("../README.md");
		const gitignore = readProjectFile("../.gitignore");

		expect(packageJson.scripts?.["deploy:bundle"]).toBe(
			"node scripts/create-deploy-bundle.mjs"
		);
		expect(bundleScript).toContain("front-end/dist");
		expect(bundleScript).toContain("verify-production-artifacts.mjs");
		expect(bundleScript).toContain("deploy-preflight.mjs");
		expect(bundleScript).toContain("torca-deploy-${shortCommit}.tar.gz");
		expect(bundleScript).toContain("front-end/dist/deployment.json");
		expect(bundleScript).toContain("front-end/dist/404/index.html");
		expect(bundleScript).toContain("front-end/dist/account/login/index.html");
		expect(bundleScript).toContain("front-end/dist/.well-known/security.txt");
		expect(bundleScript).toContain("nginx-agroindustriatorca.conf.example");
		expect(bundleScript).toContain("nginx-torca-static-edge.locations.conf");
		expect(bundleScript).not.toContain('"docs/production-operations-runbook.md"');
		expect(bundleScript).toContain("assertPublicBundleMembers(listing)");
		expect(existsSync(resolve(projectRoot, "../docs/production-operations-runbook.md"))).toBe(false);
		expect(bundleScript).toContain("requiredNotFoundFallback");
		expect(bundleScript).toContain("error_page 404 /404/index.html");
		expect(bundleScript).toContain("verifyAfterDeploy");
		expect(readme).toContain("npm run deploy:bundle");
		expect(readme).toContain("torca-deploy-<commit>.tar.gz");
		expect(gitignore).toContain("deploy/artifacts/");
	});

	it("ships a deploy preflight that checks artifacts, route fallback, and live freshness", () => {
		const packageJson = JSON.parse(readProjectFile("../package.json")) as {
			scripts?: Record<string, string>;
		};
		const preflightScript = readProjectFile("../scripts/deploy-preflight.mjs");

		expect(packageJson.scripts?.["deploy:preflight"]).toBe(
			"node scripts/deploy-preflight.mjs"
		);
		expect(preflightScript).toContain("publicStaticRoutes");
		expect(preflightScript).toContain("publicProductRoutes");
		expect(preflightScript).toContain("appShellRoutes");
		expect(preflightScript).toContain("deployment.json");
		expect(preflightScript).toContain(".well-known/security.txt");
		expect(preflightScript).toContain("security.txt");
		expect(preflightScript).toContain("--nginx-config");
		expect(preflightScript).toContain("location = /deployment.json");
		expect(preflightScript).toContain("location = /release.json");
		expect(preflightScript).toContain("location = /.well-known/security.txt");
		expect(preflightScript).toContain("requiredSecurityHeaderDirectives");
		expect(preflightScript).toContain("Content-Security-Policy");
		expect(preflightScript).toContain("Strict-Transport-Security");
		expect(preflightScript).toContain("Permissions-Policy");
		expect(preflightScript).toContain("requiredCacheHeaderDirectives");
		expect(preflightScript).toContain("public, max-age=31536000, immutable");
		expect(preflightScript).toContain("public, max-age=3600");
		expect(preflightScript).toContain(
			"try_files $uri $uri/index.html $uri.html =404"
		);
		expect(preflightScript).toContain("error_page 404 /404/index.html");
		expect(preflightScript).toContain(
			"must not return 200 for unknown clean URLs"
		);
		expect(preflightScript).toContain("production-smoke.mjs");
		expect(preflightScript).toContain("--expect-commit");
		expect(preflightScript).toContain(
			"include ${staticEdgeDropIn} inside the HTTPS server block"
		);
		expect(preflightScript).toContain(
			"after root/index and before any broader location /"
		);
	});

	it("keeps operator prompts out of tracked bundles", () => {
		const packageJson = JSON.parse(readProjectFile("../package.json")) as {
			scripts?: Record<string, string>;
		};
		const bundleScript = readProjectFile("../scripts/create-deploy-bundle.mjs");

		expect(packageJson.scripts?.["server:prompt:live-deploy"]).toBeUndefined();
		expect(bundleScript).not.toContain("SERVER_AGENT_PROMPT.md");
	});
	it("documents a nested-route-safe Nginx static deployment", () => {
		const readme = readProjectFile("../README.md");
		const healthChecks = readProjectFile("../HEALTHCHECKS.md");
		const nginxExample = readProjectFile(
			"../deploy/nginx-agroindustriatorca.conf.example"
		);
		const nginxStaticEdgeInclude = readProjectFile(
			"../deploy/nginx-torca-static-edge.locations.conf"
		);

		for (const doc of [readme, healthChecks]) {
			expect(doc).toContain("deploy/nginx-agroindustriatorca.conf.example");
			expect(doc).toContain("deploy/nginx-torca-static-edge.locations.conf");
			expect(doc).toContain("npm run deploy:bundle");
			expect(doc).toContain("torca-deploy-<commit>.tar.gz");
		}
		expect(healthChecks).toContain("package:runtime");
		expect(healthChecks).toContain("immutable Linux ARM64 artifact");

		expect(nginxExample).toContain("server_name agroindustriatorca.com");
		expect(nginxExample).toContain("proxy_pass http://torca_node");
		expect(nginxExample).toContain("location = /deployment.json");
		expect(nginxExample).toContain("location = /sitemap.xml");
		expect(nginxExample).toContain("location = /robots.txt");
		expect(nginxExample).toContain("location = /.well-known/security.txt");
		expect(nginxExample).toContain("location = /security.txt");
		expect(nginxExample).toContain("Content-Security-Policy");
		expect(nginxExample).toContain(
			"frame-src https://challenges.cloudflare.com"
		);
		expect(nginxExample).toContain("Strict-Transport-Security");
		expect(nginxExample).toContain("Permissions-Policy");
		expect(nginxExample).toContain('Cache-Control "no-store"');
		expect(nginxExample).toContain("public, max-age=3600");
		expect(nginxExample).toContain("public, max-age=31536000, immutable");
		expect(nginxExample).toContain(
			"try_files $uri $uri/index.html $uri.html =404"
		);
		expect(nginxExample).toContain("error_page 404 /404/index.html");
		expect(nginxExample).not.toContain("try_files $uri $uri/ =404");
		expect(nginxExample).not.toContain(
			"try_files $uri $uri/index.html $uri.html /index.html"
		);
		expect(nginxStaticEdgeInclude).toContain("location = /deployment.json");
		for (const config of [nginxExample, nginxStaticEdgeInclude]) {
			const releaseAlias = config.match(/location = \/release\.json\s*\{([^}]*)\}/)?.[1];
			expect(releaseAlias).toContain("return 307 /deployment.json;");
			expect(releaseAlias).toContain('add_header Cache-Control "no-store" always;');
			expect(releaseAlias).toContain("add_header Content-Security-Policy");
		}
		expect(nginxStaticEdgeInclude).toContain("location = /robots.txt");
		expect(nginxStaticEdgeInclude).toContain("location = /sitemap.xml");
		expect(nginxStaticEdgeInclude).toContain(
			"location = /.well-known/security.txt"
		);
		expect(nginxStaticEdgeInclude).toContain("location = /security.txt");
		expect(nginxStaticEdgeInclude).toContain('Cache-Control "no-store"');
		expect(nginxStaticEdgeInclude).toContain(
			"frame-src https://challenges.cloudflare.com"
		);
		expect(nginxStaticEdgeInclude).toContain("public, max-age=3600");
		expect(nginxStaticEdgeInclude).toContain(
			"public, max-age=31536000, immutable"
		);
		expect(nginxStaticEdgeInclude).toContain(
			"try_files $uri $uri/index.html $uri.html =404"
		);
		expect(nginxStaticEdgeInclude).toContain(
			"error_page 404 /404/index.html"
		);
	});

	it("keeps accessibility smoke coverage on active filter and mobile states", () => {
		const packageJson = JSON.parse(readProjectFile("../package.json")) as {
			scripts?: Record<string, string>;
		};
		const a11ySmoke = readProjectFile("../scripts/a11y-smoke.mjs");

		expect(packageJson.scripts?.a11y).toBe("node scripts/a11y-smoke.mjs");
		expect(a11ySmoke).toContain('"/products?collection=bars"');
		expect(a11ySmoke).toContain('"/products?collection=pantry"');
		expect(a11ySmoke).toContain('"/products?collection=gifts"');
		expect(a11ySmoke).toContain('"/admin?audit_admin=1"');
		expect(a11ySmoke).toContain("A11Y_VIEWPORTS");
		expect(a11ySmoke).toContain("desktop,mobile");
		expect(a11ySmoke).toContain("viewportProfiles");
		expect(a11ySmoke).toContain("width: 390");
		expect(a11ySmoke).toContain("deviceScaleFactor: 2");
		expect(a11ySmoke).toContain("horizontal-overflow");
		expect(a11ySmoke).toContain("console-error");
		expect(a11ySmoke).toContain("same-origin-request-failed");
	});

	it("keeps local QA smoke servers resilient to default port collisions", () => {
		const portHelper = readProjectFile("../scripts/lib/local-server-port.mjs");
		const a11ySmoke = readProjectFile("../scripts/a11y-smoke.mjs");
		const visualAudit = readProjectFile("../scripts/visual-audit.mjs");
		const localProductionSmoke = readProjectFile(
			"../scripts/local-production-smoke.mjs"
		);
		const readme = readProjectFile("../README.md");

		expect(portHelper).toContain("listenWithDefaultPortFallback");
		expect(portHelper).toContain("EADDRINUSE");
		expect(portHelper).toContain("portOption.explicit");

		for (const script of [a11ySmoke, visualAudit, localProductionSmoke]) {
			expect(script).toContain("readPortOption");
			expect(script).toContain("listenWithDefaultPortFallback");
			expect(script).toContain("localUrl");
		}

		expect(a11ySmoke).toContain("A11Y_FRONTEND_PORT");
		expect(visualAudit).toContain("VISUAL_AUDIT_FRONTEND_PORT");
		expect(localProductionSmoke).toContain("LOCAL_PRODUCTION_SMOKE_PORT");
		expect(readme).toContain("If the default local QA port is already in use");
	});

	it("keeps public source docs portable outside the local workspace", () => {
		const docs = [
			readProjectFile("../README.md"),
			readProjectFile("../STORE_SETUP_README.md"),
			readProjectFile("../ACCOUNT_AUTH_SETUP_README.md"),
			readProjectFile("../HEALTHCHECKS.md"),
			readProjectFile("../docs/accessibility-qa.md"),
			readProjectFile("../docs/dependency-maintenance.md")
		];

		for (const doc of docs) {
			expect(doc).not.toContain("/Users/jacobanderson/Sites/agroindustriatorca.com");
			expect(doc).not.toContain("file://");
		}
	});

	it("documents current major-version holds", () => {
		const dependencyMaintenance = readProjectFile(
			"../docs/dependency-maintenance.md"
		);
		const appService = readProjectFile("../deploy/systemd/torca-app.service");
		const ciWorkflow = readProjectFile("../.github/workflows/ci.yml");
		const dependencyFreshness = readProjectFile(
			"../scripts/check-dependency-freshness.mjs"
		);
		const readme = readProjectFile("../README.md");
		const rootPackage = JSON.parse(readProjectFile("../package.json")) as {
			scripts?: Record<string, string>;
		};
		const frontendPackage = JSON.parse(readProjectFile("package.json")) as {
			devDependencies?: Record<string, string>;
		};
		const backendPackage = JSON.parse(readProjectFile("../back-end/package.json")) as {
			devDependencies?: Record<string, string>;
		};

		expect(frontendPackage.devDependencies?.["@types/node"]).toContain("^26.");
		expect(backendPackage.devDependencies?.["@types/node"]).toContain("^26.");
		expect(rootPackage.scripts?.["deps:check"]).toBe(
			"node scripts/check-dependency-freshness.mjs"
		);
	expect(ciWorkflow).toContain("NODE_VERSION: 26.13.1");
		expect(ciWorkflow).toContain("npm run deps:check");
		expect(appService).toContain("ExecStart=/usr/bin/node back-end/dist/server.js");
		expect(appService).toContain("User=torca");
		expect(appService).toContain("Environment=HOST=127.0.0.1");
		expect(appService).toContain("NoNewPrivileges=true");
		expect(appService).toContain("ProtectSystem=strict");
		expect(existsSync(resolve(projectRoot, "../Dockerfile"))).toBe(false);
		expect(existsSync(resolve(projectRoot, "../.dockerignore"))).toBe(false);
		expect(dependencyFreshness).toContain("documentedMajorHolds");
		expect(dependencyFreshness).not.toContain("@types/node");
		expect(dependencyFreshness).not.toContain("@unhead/vue");
		expect(dependencyFreshness).toContain("typescript");
		expect(dependencyFreshness).toContain('"outdated"');
		expect(dependencyMaintenance).toContain("@types/node");
		expect(dependencyMaintenance).toContain("Node 24");
	expect(dependencyMaintenance).toContain("Node 26.13.1/npm 12.2.3");
		expect(dependencyMaintenance).toContain("deploy/runtime-artifact-node24.json");
		expect(dependencyMaintenance).toContain("npm run deps:check");
		expect(dependencyMaintenance).toContain("@unhead/vue");
		expect(dependencyMaintenance).toContain("vite-ssg@28.3.0");
		expect(dependencyMaintenance).toContain("Unhead 2");
		expect(dependencyMaintenance).toContain("Unhead 3");
		expect(dependencyMaintenance).toContain("typescript-eslint@8.x");
		expect(dependencyMaintenance).toContain("TypeScript 7");
		expect(dependencyMaintenance).toContain("npm run typecheck");
		expect(dependencyMaintenance).toContain("npm run visual:audit");
		expect(readme).toContain("npm run deps:check");
	});

	it("keeps install-script approvals and runtime dependency smoke coverage", () => {
		const packageJson = JSON.parse(readProjectFile("../package.json")) as {
			allowScripts?: Record<string, boolean>;
			devDependencies?: Record<string, string>;
			scripts?: Record<string, string>;
		};
		const runtimeSmoke = readProjectFile(
			"../scripts/runtime-dependency-smoke.mjs"
		);
		const dependencyMaintenance = readProjectFile(
			"../docs/dependency-maintenance.md"
		);

		expect(packageJson.scripts?.["runtime:smoke"]).toBe(
			"node scripts/runtime-dependency-smoke.mjs"
		);

		for (const approvedScript of [
			"argon2@0.45.2",
			"esbuild@0.28.2",
			"fsevents@2.3.3",
			`puppeteer@${packageJson.devDependencies?.puppeteer}`,
			"vue-demi@0.14.10"
		]) {
			expect(packageJson.allowScripts?.[approvedScript]).toBe(true);
		}

		expect(runtimeSmoke).toContain("argon2.hash");
		expect(runtimeSmoke).toContain("argon2.verify");
		expect(runtimeSmoke).toContain('hash.startsWith("$argon2")');
		expect(dependencyMaintenance).toContain(
			"npm install-scripts ls"
		);
		expect(dependencyMaintenance).toContain("npm run runtime:smoke");
	});

	it("keeps sitemap generation aligned with public, indexable routes", () => {
		const viteConfig = readProjectFile("vite.config.mts");
		const backendReleaseWriter = readProjectFile(
			"../scripts/write-backend-release.mjs"
		);
		const sitemapRoutes = readProjectFile("sitemap-routes.mjs");
		const defaultProducts = readProjectFile("src/data/defaultProducts.ts");
		const verifyArtifacts = readProjectFile(
			"../scripts/verify-production-artifacts.mjs"
		);

		expect(viteConfig).toContain("hostname: siteUrl");
		expect(viteConfig).toContain("includedRoutes(paths)");
		expect(viteConfig).toContain('dirStyle: "nested"');
		expect(viteConfig).toContain("writeDeploymentArtifact");
		expect(viteConfig).toContain("deployment.json");
		expect(viteConfig).toContain("const releaseTag = `v${rootPackage.version}`");
		expect(viteConfig).toContain("], releaseTag)");
		expect(backendReleaseWriter).toContain("|| releaseTag");
		expect(backendReleaseWriter).toContain("tag !== releaseTag");
		expect(viteConfig).toContain("notFoundRoute");
		expect(viteConfig).toContain("appShellRoutes.includes(route)");
		expect(viteConfig).toContain("exclude: privateSitemapExcludes");
		expect(viteConfig).toContain("generateRobotsTxt: false");
		expect(viteConfig).not.toContain("dynamicRoutes:");
		expect(sitemapRoutes).toContain(
			'export const siteUrl = "https://agroindustriatorca.com"'
		);
		expect(sitemapRoutes).toContain("export const appShellRoutes");
		expect(sitemapRoutes).toContain('export const notFoundRoute = "/404"');
		expect(sitemapRoutes).not.toContain("localhost");
		expect(verifyArtifacts).toContain("appShellRoutes");
		expect(verifyArtifacts).toContain("notFoundRoute");
		expect(verifyArtifacts).toContain(
			'if (route === notFoundRoute) return "noindex,follow"'
		);
		expect(verifyArtifacts).toContain("Not-found route was not statically rendered");
		expect(verifyArtifacts).toContain("Página no encontrada");
		expect(verifyArtifacts).toContain("Footer social link");
		expect(verifyArtifacts).toContain("must render a visible SVG icon");
		expect(verifyArtifacts).toContain("deploymentPath");
		expect(verifyArtifacts).toContain("deployment.json must include a commit id");
		expect(verifyArtifacts).toContain("deployment.tag === expectedReleaseTag");
		expect(verifyArtifacts).toContain("backendRelease.tag === expectedReleaseTag");
		expect(verifyArtifacts).toContain('git", ["rev-parse", "HEAD"]');
		expect(verifyArtifacts).toContain("does not match current git HEAD");
		expect(verifyArtifacts).toContain(
			"App shell route was not statically rendered"
		);

		for (const privateRoute of [
			"/account",
			"/account/login",
			"/account/signup",
			"/admin",
			"/cart",
			"/checkout",
			"/checkout/success"
		]) {
			expect(sitemapRoutes).toContain(`"${privateRoute}"`);
		}

		const slugs = Array.from(
			defaultProducts.matchAll(/slug: "([^"]+)"/g),
			match => match[1]
		);
		expect(slugs.length).toBeGreaterThan(0);
		for (const slug of slugs) {
			expect(sitemapRoutes).toContain(`"/products/${slug}"`);
		}
	});

	it("keeps direct release builds tied to deployment identity", () => {
		const installAppUnit = readProjectFile(
			"../deploy/systemd/install-app-unit.sh"
		);
		const prepareRelease = readProjectFile("../deploy/systemd/prepare-release.sh");
		const promoteRelease = readProjectFile("../deploy/systemd/promote-release.sh");
		const packageRuntime = readProjectFile("../scripts/package-runtime.sh");
		const runtimeContract = readProjectFile("../deploy/runtime-artifact.json");
		const viteConfig = readProjectFile("vite.config.mts");
		const readme = readProjectFile("../README.md");

		expect(prepareRelease).toContain("scripts/package-runtime.sh");
		expect(installAppUnit).toContain("/usr/bin/node --version");
	expect(installAppUnit).toContain("Node 26.13.1 at /usr/bin/node");
		expect(packageRuntime).toContain("SOURCE_COMMIT");
		expect(packageRuntime).toContain("SOURCE_BUILT_AT");
		expect(packageRuntime).toContain("npm ci --include=optional");
		expect(packageRuntime).toContain("copy-production-dependencies.py");
		expect(packageRuntime).toContain("test-unpacked-artifact.sh");
		expect(runtimeContract).toContain("argon2.armv8.glibc.node");
		expect(runtimeContract).toContain("writableState");
		expect(promoteRelease).toContain("mv -Tf");
		expect(promoteRelease).toContain("previous_target");
		expect(promoteRelease).toContain("/readyz");
		expect(promoteRelease).toContain("ROLLBACK_ARCHIVE");
		expect(promoteRelease).toContain("runtime-artifact.py");
		expect(viteConfig).toContain("SOURCE_COMMIT");
		expect(viteConfig).toContain("GITHUB_SHA");
		expect(viteConfig).toContain("NETLIFY_COMMIT_REF");
		expect(readme).toContain("npm run package:runtime");
		expect(installAppUnit).toContain("EXPECTED_CONTROL_SHA256");
	});

	it("keeps same-origin backend static serving cache and policy headers explicit", () => {
		const server = readProjectFile("../back-end/src/server.ts");
		const httpHelpers = readProjectFile("../back-end/src/services/http.ts");

		expect(server).toContain("setStaticCacheHeaders");
		expect(httpHelpers).toContain("public, max-age=31536000, immutable");
		expect(httpHelpers).toContain("deployment.json");
		expect(httpHelpers).toContain('Cache-Control", "no-store');
		expect(server).toContain("Permissions-Policy");
		expect(server).toContain("camera=(), geolocation=(), microphone=(), payment=()");
		expect(server).toContain("setStaticCacheHeaders(res, responseHtmlPath)");
		expect(server).toContain("res.status(404)");
		expect(server).toContain('path.join(staticDir, "404", "index.html")');
		expect(server).toContain(
			"express.static(staticDir, { setHeaders: setStaticCacheHeaders })"
		);
	});

	it("ships product-specific social and structured metadata", () => {
		const productPage = readProjectFile("src/pages/products/[slug].vue");
		const verifyArtifacts = readProjectFile(
			"../scripts/verify-production-artifacts.mjs"
		);

		expect(productPage).toContain('"@type": "Product"');
		expect(productPage).toContain('"@type": "Offer"');
		expect(productPage).toContain('property: "og:type"');
		expect(productPage).toContain('content: product.value ? "product" : "website"');
		expect(productPage).toContain('property: "product:price:amount"');
		expect(productPage).toContain('property: "product:price:currency"');
		expect(productPage).toContain('property: "product:availability"');
		expect(productPage).toContain('name: "twitter:image"');
		expect(productPage).toContain("ld-json-product");
		expect(verifyArtifacts).toContain('"@type":"Product"');
		expect(verifyArtifacts).toContain(
			'!productHtml.includes(\'"@type":"Offer"\')'
		);
		expect(verifyArtifacts).toContain("renderedRoutes");
		expect(verifyArtifacts).toContain("expectedRobotsContent(route)");
		expect(verifyArtifacts).toContain("getCanonicalHref(html) === canonical");
		expect(verifyArtifacts).toContain(
			'getMetaContent(html, "property", "og:url") === canonical'
		);
		expect(verifyArtifacts).toContain(
			'getMetaContent(productHtml, "property", "og:type") === "product"'
		);
		expect(verifyArtifacts).toContain(
			'!getMetaContent(productHtml, "property", "product:price:amount")'
		);
		expect(verifyArtifacts).toContain(
			'!getMetaContent(productHtml, "property", "product:availability")'
		);
	});

	it("keys production analytics scripts so hydration does not duplicate them", () => {
		const app = readProjectFile("src/App.vue");

		expect(app).toContain('key: "umami-torca"');
		expect(app).toContain('key: "umami-jacobdanderson"');
		expect(app).toContain("analytics.agroindustriatorca.com/script.js");
		expect(app).toContain("analytics.jacobdanderson.net/script.js");
	});

	it("does not call the browser-relative products API during SSG", () => {
		const productStore = readProjectFile("src/stores/products.ts");

		expect(productStore).toContain("if (import.meta.env.SSR)");
		expect(productStore).toContain('this.status = "loaded"');
		expect(productStore).not.toContain(
			'console.error("Unable to load products"'
		);
	});

	it("uses a modern return-style SSG router guard", () => {
		const main = readProjectFile("src/main.ts");
		const ssgHelper = readProjectFile("src/utils/createTorcaSsgApp.ts");

		expect(main).toContain("createTorcaSsgApp(");
		expect(main).not.toContain("ViteSSG(");
		expect(ssgHelper).toContain("router.beforeEach(to =>");
		expect(ssgHelper).toContain("return true;");
		expect(ssgHelper).not.toContain("next();");
		expect(ssgHelper).not.toContain("(to, from, next)");
		expect(ssgHelper).not.toContain("window.__INITIAL_STATE__");
	});

	it("hydrates persisted cart contents after SSG page hydration", () => {
		const cartStore = readProjectFile("src/stores/cart.ts");
		const cartPage = readProjectFile("src/pages/cart.vue");
		const header = readProjectFile("src/components/TheHeader.vue");

		expect(cartStore).toContain("hydrateFromStorage()");
		expect(cartStore).toContain("readCartFromStorage()");
		expect(cartPage).toContain("cartStore.hydrateFromStorage()");
		expect(header).toContain("cartStore.hydrateFromStorage()");
	});

	it("serves generated SSG HTML before falling back to the app shell", () => {
		const server = readProjectFile("../back-end/src/server.ts");
		const httpHelpers = readProjectFile("../back-end/src/services/http.ts");

		expect(httpHelpers).toContain("function resolveStaticHtmlRoute");
		expect(httpHelpers).toContain("staticAssetExtensionPattern");
		expect(httpHelpers).toContain('"index.html"');
		expect(httpHelpers).toContain('`${routePath.slice(1)}.html`');
		expect(server).toContain("resolveStaticHtmlRoute(staticDir, req.path)");
		expect(server).toContain('path.join(staticDir, "index.html")');
		expect(server).not.toContain('req.path.startsWith("/account")');
	});

	it("keeps backend content security policy enabled for production hosting", () => {
		const server = readProjectFile("../back-end/src/server.ts");

		expect(server).toContain("contentSecurityPolicy");
		expect(server).not.toContain("contentSecurityPolicy: false");
		expect(server).toContain("\"script-src\"");
		expect(server).toContain("\"style-src\"");
		expect(server).toContain("\"img-src\"");
		expect(server).toContain("https://analytics.agroindustriatorca.com");
		expect(server).toContain("https://analytics.jacobdanderson.net");
		expect(server).toContain("https://agroindustriatorca.s3.amazonaws.com");
		expect(server).toContain("https://agroindustriatorca.s3.us-east-1.amazonaws.com");
		expect(server).toContain("\"upgrade-insecure-requests\"");
	});

	it("does not ship stale Cypress scaffolding without an installed runner", () => {
		const rootPackage = JSON.parse(readProjectFile("../package.json")) as {
			dependencies?: Record<string, string>;
			devDependencies?: Record<string, string>;
		};
		const frontendPackage = JSON.parse(readProjectFile("package.json")) as {
			dependencies?: Record<string, string>;
			devDependencies?: Record<string, string>;
		};
		const dependencyMaps = [
			rootPackage.dependencies,
			rootPackage.devDependencies,
			frontendPackage.dependencies,
			frontendPackage.devDependencies
		];

		for (const dependencyMap of dependencyMaps) {
			expect(dependencyMap?.cypress).toBeUndefined();
		}
		expect(existsSync(resolve(projectRoot, "cypress.config.ts"))).toBe(false);
		expect(existsSync(resolve(projectRoot, "cypress/tsconfig.json"))).toBe(false);
		expect(
			existsSync(resolve(projectRoot, "cypress/e2e/basic.spec.ts"))
		).toBe(false);
	});

	it("does not ship broken no-op frontend git hook config", () => {
		const packageJson = JSON.parse(readProjectFile("package.json")) as {
			devDependencies?: Record<string, string>;
			scripts?: Record<string, string>;
			"lint-staged"?: unknown;
			"simple-git-hooks"?: unknown;
		};

		expect(packageJson.scripts?.postinstall).toBeUndefined();
		expect(packageJson["lint-staged"]).toBeUndefined();
		expect(packageJson["simple-git-hooks"]).toBeUndefined();
		expect(packageJson.devDependencies?.["lint-staged"]).toBeUndefined();
		expect(packageJson.devDependencies?.["simple-git-hooks"]).toBeUndefined();
	});
});
