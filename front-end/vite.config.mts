// vite.config.ts
import { execSync } from "node:child_process";
import {
	readFileSync,
	readdirSync,
	writeFileSync
} from "node:fs";
import path from "node:path";

import { unheadVueComposablesImports } from "@unhead/vue";
import Vue from "@vitejs/plugin-vue";

import Unocss from "unocss/vite";
import AutoImport from "unplugin-auto-import/vite";
import Components from "unplugin-vue-components/vite";
import { defineConfig } from "vite";
import Layouts from "vite-plugin-vue-layouts-next";
import generateSitemap from "vite-ssg-sitemap";
import { VueRouterAutoImports } from "vue-router/unplugin";
import VueRouter from "vue-router/vite";
import {
	appShellRoutes,
	notFoundRoute,
	privateSitemapExcludes,
	publicProductRoutes,
	publicStaticRoutes,
	siteUrl
} from "./sitemap-routes.mjs";
import { renderSsgDocumentHead } from "./src/utils/ssgHead.ts";

const deploymentArtifactPath = path.resolve(import.meta.dirname, "dist/deployment.json");
const rootPackage = JSON.parse(
	readFileSync(path.resolve(import.meta.dirname, "../package.json"), "utf8")
) as { version: string };
const releaseTag = `v${rootPackage.version}`;
const initialStateScriptPattern
	= /<script>window\.__INITIAL_STATE__='((?:\\.|[^'])*)'<\/script>/g;

function rewriteInitialStateScripts(directory: string): void {
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			rewriteInitialStateScripts(entryPath);
			continue;
		}
		if (!entry.isFile() || !entry.name.endsWith(".html")) continue;

		const html = readFileSync(entryPath, "utf8");
		const rewritten = html.replace(
			initialStateScriptPattern,
			(_match, serializedState: string) =>
				`<script id="torca-initial-state" type="application/json">${
					serializedState.replaceAll("<", "\\u003c")
				}</script>`
		);
		if (rewritten === html) {
			throw new Error(`Missing generated initial-state script in ${entryPath}`);
		}
		writeFileSync(entryPath, rewritten);
	}
}

function readBuildValue(
	command: string,
	envNames: string[],
	fallback = "unknown"
): string {
	for (const envName of envNames) {
		const value = process.env[envName]?.trim();
		if (value) return value;
	}

	try {
		return execSync(command, {
			cwd: path.resolve(import.meta.dirname, ".."),
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"]
		}).trim();
	} catch {
		return fallback;
	}
}

function writeDeploymentArtifact() {
	writeFileSync(
		deploymentArtifactPath,
		`${JSON.stringify(
			{
				ok: true,
				site: siteUrl,
				commit: readBuildValue("git rev-parse HEAD", [
					"SOURCE_COMMIT",
					"GITHUB_SHA",
					"VERCEL_GIT_COMMIT_SHA",
					"CF_PAGES_COMMIT_SHA",
					"NETLIFY_COMMIT_REF"
				]),
				branch: readBuildValue("git rev-parse --abbrev-ref HEAD", [
					"SOURCE_BRANCH",
					"GITHUB_REF_NAME",
					"VERCEL_GIT_COMMIT_REF",
					"CF_PAGES_BRANCH",
					"BRANCH"
				]),
				tag: readBuildValue("git describe --tags --exact-match", [
					"SOURCE_TAG"
				], releaseTag),
				builtAt:
					process.env.SOURCE_BUILT_AT?.trim()
					|| new Date().toISOString()
			},
			null,
			2
		)}\n`
	);
}

export default defineConfig(({ command }) => ({
	resolve: {
		alias: {
			"~": `${path.resolve(import.meta.dirname, "src")}/`,
			"@": `${path.resolve(import.meta.dirname, "src")}/`
		}
	},

	plugins: [
		// Vue Router must run before layouts so generated routes are ready.
		VueRouter({
			extensions: [".vue"],
			dts: "src/route-map.d.ts",
			watch: command === "serve" && !process.env.VITEST
		}),

		Vue(),
		Layouts(),
		AutoImport({
			include: [/\.[jt]sx?$/, /\.vue$/, /\.vue\?vue/, /\.md$/],
			imports: [
				"vue",
				"vue-i18n",
				"@vueuse/core",
				unheadVueComposablesImports,
				VueRouterAutoImports,
				{ "vue-router/auto": ["useLink"] }
			],
			eslintrc: {
				enabled: true,
				filepath: ".eslintrc-auto-import.json",
				globalsPropValue: true
			},
			dts: "src/auto-imports.d.ts",
			dirs: ["src/composables", "src/stores"],
			vueTemplate: true
		}),

		Components({
			extensions: ["vue"],
			include: [/\.vue$/, /\.vue\?vue/, /\.md$/],
			dts: "src/components.d.ts"
		}),

		Unocss(),
	],

	test: {
		include: ["test/**/*.test.ts"],
		environment: "jsdom"
	},

	ssgOptions: {
		script: "async",
		formatting: "minify",
		dirStyle: "nested",
		includedRoutes(paths) {
			const publicStaticPaths = paths.filter(route =>
				publicStaticRoutes.includes(route)
			);
			const appShellPaths = paths.filter(route =>
				appShellRoutes.includes(route)
			);

			return [
				...publicStaticPaths,
				...publicProductRoutes,
				...appShellPaths,
				notFoundRoute
			];
		},
		beastiesOptions: {
			reduceInlineStyles: false
		},
		onPageRendered(_route, html, context) {
			return renderSsgDocumentHead(html, context);
		},
		onFinished() {
			rewriteInitialStateScripts(path.resolve(import.meta.dirname, "dist"));
			generateSitemap({
				hostname: siteUrl,
				exclude: privateSitemapExcludes,
				generateRobotsTxt: false,
				priority: {
					"*": 0.7,
					"/": 1,
					"/products": 0.9
				},
				readable: true
			});
			writeDeploymentArtifact();
		}
	},

	ssr: {
		noExternal: [/vue-i18n/]
	},

	server: {
		proxy: {
			"/api": {
				target: "http://localhost:3005",
				changeOrigin: true
			}
		}
	}
}));
