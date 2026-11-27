import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	appShellRoutes,
	notFoundRoute,
	privateSitemapExcludes,
	publicProductRoutes,
	publicStaticRoutes,
	siteUrl
} from "../front-end/sitemap-routes.mjs";

const projectRoot = resolve(import.meta.dirname, "..");
const rootPackage = JSON.parse(
	readFileSync(resolve(projectRoot, "package.json"), "utf8")
);
const expectedReleaseTag = `v${rootPackage.version}`;
const frontendRoot = resolve(projectRoot, "front-end");
const distRoot = resolve(frontendRoot, "dist");
const sitemapPath = resolve(distRoot, "sitemap.xml");
const robotsPath = resolve(distRoot, "robots.txt");
const deploymentPath = resolve(distRoot, "deployment.json");
const backendReleasePath = resolve(
	projectRoot,
	"back-end/dist/release.json"
);
const securityPath = resolve(distRoot, ".well-known/security.txt");
const securityMirrorPath = resolve(distRoot, "security.txt");
const publicRobotsPath = resolve(frontendRoot, "public/robots.txt");
const publicSecurityPath = resolve(
	frontendRoot,
	"public/.well-known/security.txt"
);
const publicSecurityMirrorPath = resolve(frontendRoot, "public/security.txt");
const securityContact = "Contact: mailto:agroindustria.torca.2018@gmail.com";
const securityCanonical =
	"Canonical: https://agroindustriatorca.com/.well-known/security.txt";
const footerSocialLinks = [
	{
		label: "Instagram",
		url: "https://www.instagram.com/torca.chocolates/?hl=es"
	},
	{
		label: "Facebook",
		url: "https://www.facebook.com/chocolatetorca/?hl=es"
	},
	{
		label: "YouTube",
		url: "https://www.youtube.com/%40agroindustriatorca351/featured"
	}
];

function assert(condition, message) {
	if (!condition) {
		throw new Error(message);
	}
}

function readGitHead() {
	return execFileSync("git", ["rev-parse", "HEAD"], {
		cwd: projectRoot,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"]
	}).trim();
}

function absoluteUrl(route) {
	return new URL(route, `${siteUrl}/`).href;
}

function routeHtmlPath(route) {
	if (route === "/") return resolve(distRoot, "index.html");
	return resolve(distRoot, route.slice(1), "index.html");
}

assert(existsSync(sitemapPath), "Missing built sitemap.xml");
assert(existsSync(robotsPath), "Missing built robots.txt");
assert(existsSync(deploymentPath), "Missing built deployment.json");
assert(existsSync(backendReleasePath), "Missing built backend release.json");
assert(existsSync(securityPath), "Missing built .well-known/security.txt");
assert(existsSync(securityMirrorPath), "Missing built security.txt");

const sitemap = readFileSync(sitemapPath, "utf8");
const robots = readFileSync(robotsPath, "utf8");
const deployment = JSON.parse(readFileSync(deploymentPath, "utf8"));
const backendRelease = JSON.parse(readFileSync(backendReleasePath, "utf8"));
const securityTxt = readFileSync(securityPath, "utf8");
const securityMirrorTxt = readFileSync(securityMirrorPath, "utf8");
const publicRobots = readFileSync(publicRobotsPath, "utf8");
const publicSecurityTxt = readFileSync(publicSecurityPath, "utf8");
const publicSecurityMirrorTxt = readFileSync(publicSecurityMirrorPath, "utf8");
const locs = Array.from(
	sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g),
	match => match[1].trim()
);
const expectedRoutes = [...publicStaticRoutes, ...publicProductRoutes];
const renderedRoutes = [...expectedRoutes, ...appShellRoutes, notFoundRoute];
const expectedLocs = expectedRoutes.map(absoluteUrl);

function parseAttributes(tag) {
	return Object.fromEntries(
		Array.from(
			tag.matchAll(/\s([:\w-]+)="([^"]*)"/g),
			match => [match[1], match[2]]
		)
	);
}

function getTags(html, tagName) {
	const tagPattern = new RegExp(`<${tagName}\\b[^>]*>`, "g");
	return Array.from(html.matchAll(tagPattern), match => match[0]);
}

function getScriptElements(html) {
	return Array.from(
		html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi),
		match => ({
			attributes: parseAttributes(`<script${match[1]}>`),
			content: match[2]
		})
	);
}

function findTagByAttribute(html, tagName, attribute, value) {
	return getTags(html, tagName)
		.map(parseAttributes)
		.find(attrs => attrs[attribute] === value);
}

function escapeRegExp(value) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getMetaContent(html, attribute, value) {
	return findTagByAttribute(html, "meta", attribute, value)?.content || "";
}

function getCanonicalHref(html) {
	return findTagByAttribute(html, "link", "rel", "canonical")?.href || "";
}

function getTitle(html) {
	return html.match(/<title>([^<]+)<\/title>/)?.[1]?.trim() || "";
}

function expectedRobotsContent(route) {
	if (route === notFoundRoute) return "noindex,follow";
	if (appShellRoutes.includes(route)) return "noindex,nofollow";
	return "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1";
}

function assertFooterSocialLinks(html) {
	for (const link of footerSocialLinks) {
		const linkPattern = new RegExp(
			`<a\\b(?=[^>]*href="${escapeRegExp(link.url)}")[^>]*>([\\s\\S]*?)<\\/a>`
		);
		const linkHtml = html.match(linkPattern)?.[1] || "";

		assert(
			linkHtml.includes("<svg"),
			`Footer social link ${link.label} must render a visible SVG icon in SSG HTML`
		);
		assert(
			linkHtml.includes(`>${link.label}</span>`),
			`Footer social link ${link.label} must include an accessible label`
		);
	}
}

assert(locs.length > 0, "Sitemap must contain public URL entries");
assert(
	new Set(locs).size === locs.length,
	"Sitemap must not contain duplicate URL entries"
);
assert(
	locs.every(loc => !loc.includes("localhost")),
	"Sitemap must not contain localhost URLs"
);
assert(
	locs.every(loc => !loc.startsWith("http://")),
	"Sitemap URL entries must use HTTPS production URLs"
);
assert(
	robots.trim() === publicRobots.trim(),
	"Built robots.txt must match front-end/public/robots.txt"
);
assert(
	securityTxt.trim() === publicSecurityTxt.trim(),
	[
		"Built .well-known/security.txt must match",
		"front-end/public/.well-known/security.txt"
	].join(" ")
);
assert(
	securityMirrorTxt.trim() === publicSecurityMirrorTxt.trim(),
	"Built security.txt must match front-end/public/security.txt"
);
assert(
	securityTxt.trim() === securityMirrorTxt.trim(),
	"security.txt mirror must match .well-known/security.txt"
);
assert(
	securityTxt.includes(securityContact),
	"security.txt must include the Torca security contact email"
);
assert(
	securityTxt.includes(securityCanonical),
	"security.txt must include the canonical production URL"
);
assert(
	securityTxt.includes("Expires: "),
	"security.txt must include an Expires field"
);
assert(deployment.ok === true, "deployment.json must report ok=true");
assert(deployment.site === siteUrl, `deployment.json must use ${siteUrl}`);
assert(
	typeof deployment.commit === "string" && deployment.commit.length >= 7,
	"deployment.json must include a commit id"
);
assert(
	deployment.commit.startsWith(readGitHead()),
	`deployment.json commit ${deployment.commit} does not match current git HEAD`
);
assert(
	typeof deployment.builtAt === "string" && deployment.builtAt.length > 0,
	"deployment.json must include builtAt"
);
assert(
	!Number.isNaN(Date.parse(deployment.builtAt)),
	"deployment.json builtAt must be an ISO timestamp"
);
assert(
	typeof backendRelease.commit === "string"
		&& backendRelease.commit === readGitHead(),
	"Backend release identity must match current git HEAD"
);
assert(
	deployment.tag === expectedReleaseTag,
	`Frontend release identity must use ${expectedReleaseTag}`
);
assert(
	backendRelease.tag === expectedReleaseTag,
	`Backend release identity must use ${expectedReleaseTag}`
);
assert(
	typeof backendRelease.builtAt === "string"
		&& !Number.isNaN(Date.parse(backendRelease.builtAt)),
	"Backend release identity builtAt must be an ISO timestamp"
);
assert(
	deployment.commit === backendRelease.commit,
	"Frontend and backend release identities must use the same source commit"
);

for (const expectedLoc of expectedLocs) {
	assert(locs.includes(expectedLoc), `Sitemap is missing ${expectedLoc}`);
}

for (const loc of locs) {
	assert(
		expectedLocs.includes(loc),
		`Sitemap contains unexpected non-public URL: ${loc}`
	);
	assert(
		loc.startsWith(`${siteUrl}/`),
		`Sitemap URL must use ${siteUrl}: ${loc}`
	);
}

for (const privateRoute of privateSitemapExcludes) {
	const privateLoc = absoluteUrl(privateRoute);
	assert(!locs.includes(privateLoc), `Sitemap must exclude ${privateLoc}`);
}

for (const expectedRoute of expectedRoutes) {
	assert(
		existsSync(routeHtmlPath(expectedRoute)),
		`Public route was not statically rendered: ${expectedRoute}`
	);
}

for (const appShellRoute of appShellRoutes) {
	assert(
		existsSync(routeHtmlPath(appShellRoute)),
		`App shell route was not statically rendered: ${appShellRoute}`
	);
}

assert(
	existsSync(routeHtmlPath(notFoundRoute)),
	`Not-found route was not statically rendered: ${notFoundRoute}`
);

for (const route of renderedRoutes) {
	const html = readFileSync(routeHtmlPath(route), "utf8");
	const canonical = absoluteUrl(route);
	const title = getTitle(html);
	const description = getMetaContent(html, "name", "description");
	const robotsContent = getMetaContent(html, "name", "robots");

	assert(title.length >= 10, `${route} must include a useful title`);
	assert(
		description.length >= 35,
		`${route} must include a useful meta description`
	);
	assert(
		getCanonicalHref(html) === canonical,
		`${route} must expose canonical URL ${canonical}`
	);
	assert(
		getMetaContent(html, "property", "og:url") === canonical,
		`${route} must expose matching og:url ${canonical}`
	);
	assert(
		robotsContent === expectedRobotsContent(route),
		`${route} robots policy ${robotsContent || "(missing)"} is not expected`
	);
	assert(
		Boolean(
			findTagByAttribute(html, "script", "src", "/color-mode.js")
		),
		`${route} must load the external color-mode bootstrap`
	);

	const stateScript = getScriptElements(html).find(
		script => script.attributes.id === "torca-initial-state"
	);
	assert(
		stateScript?.attributes.type === "application/json"
			&& Boolean(stateScript.content.trim()),
		`${route} must contain a non-executable serialized state block`
	);
	assert(
		!html.includes("window.__INITIAL_STATE__="),
		`${route} must not contain ViteSSG's executable inline state script`
	);

	for (const script of getScriptElements(html)) {
		const type = (script.attributes.type || "").toLowerCase();
		const isExecutable =
			!type
			|| type === "module"
			|| type === "text/javascript"
			|| type === "application/javascript";
		assert(
			Boolean(script.attributes.src)
				|| !isExecutable
				|| !script.content.trim(),
			`${route} must not contain executable inline JavaScript`
		);
	}
}

const notFoundHtml = readFileSync(routeHtmlPath(notFoundRoute), "utf8");
assert(
	notFoundHtml.includes("Página no encontrada"),
	`${notFoundRoute} must include the Torca not-found message`
);
assertFooterSocialLinks(readFileSync(routeHtmlPath("/"), "utf8"));

for (const productRoute of publicProductRoutes) {
	const productHtml = readFileSync(routeHtmlPath(productRoute), "utf8");

	assert(
		productHtml.includes('"@type":"Product"'),
		`${productRoute} must include Product structured data`
	);
	assert(
		!productHtml.includes('"@type":"Offer"'),
		`${productRoute} must not advertise an online Offer in catalog mode`
	);
	assert(
		getMetaContent(productHtml, "property", "og:type") === "product",
		`${productRoute} must expose product Open Graph type`
	);
	assert(
		!getMetaContent(productHtml, "property", "product:price:amount"),
		`${productRoute} must not expose online-offer price metadata in catalog mode`
	);
	assert(
		!getMetaContent(productHtml, "property", "product:price:currency"),
		`${productRoute} must not expose online-offer currency metadata in catalog mode`
	);
	assert(
		!getMetaContent(productHtml, "property", "product:availability"),
		`${productRoute} must not expose online availability metadata in catalog mode`
	);
}

console.log(
	`Production artifact verification passed for ${locs.length} sitemap URLs and ${renderedRoutes.length} rendered routes.`
);
