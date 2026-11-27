import type {
	RouterOptions,
	ViteSSGClientOptions,
	ViteSSGContext
} from "vite-ssg";
import type { Component } from "vue";
import type { SsgDocumentHeadContext } from "./ssgHead";
import { createApp, createSSRApp, defineComponent, onMounted, ref } from "vue";
import {
	createMemoryHistory,
	createRouter,
	createWebHistory
} from "vue-router";
import { installSsgHeadBridge } from "./ssgHead";

type TorcaSsgContext = ViteSSGContext<true> & SsgDocumentHeadContext;

function deserializeState(state: string | undefined): Record<string, any> {
	try {
		return JSON.parse(state || "{}") as Record<string, any>;
	} catch (error) {
		console.error("[SSG] On state deserialization -", error);
		return {};
	}
}

function decodeSingleQuotedJavaScriptString(value: string): string {
	let decoded = "";
	for (let index = 0; index < value.length; index += 1) {
		const character = value[index]!;
		if (character !== "\\") {
			decoded += character;
			continue;
		}

		const escape = value[++index];
		if (escape === undefined) {
			throw new Error("Invalid trailing escape in serialized state");
		}
		const simpleEscapes: Record<string, string> = {
			0: "\0",
			b: "\b",
			f: "\f",
			n: "\n",
			r: "\r",
			t: "\t",
			v: "\v",
			"\\": "\\",
			"'": "'"
		};
		if (escape in simpleEscapes) {
			decoded += simpleEscapes[escape];
			continue;
		}
		if (escape === "u") {
			const codePoint = value.slice(index + 1, index + 5);
			if (!/^[\da-f]{4}$/i.test(codePoint)) {
				throw new Error("Invalid Unicode escape in serialized state");
			}
			decoded += String.fromCharCode(Number.parseInt(codePoint, 16));
			index += 4;
			continue;
		}
		if (escape === "x") {
			const codePoint = value.slice(index + 1, index + 3);
			if (!/^[\da-f]{2}$/i.test(codePoint)) {
				throw new Error(
					"Invalid hexadecimal escape in serialized state"
				);
			}
			decoded += String.fromCharCode(Number.parseInt(codePoint, 16));
			index += 2;
			continue;
		}
		decoded += escape;
	}
	return decoded;
}

function readSerializedState(): string | undefined {
	const stateElement = document.querySelector<HTMLScriptElement>(
		"#torca-initial-state"
	);
	if (stateElement?.textContent) {
		return decodeSingleQuotedJavaScriptString(stateElement.textContent);
	}
	return undefined;
}

function documentReady<T>(passThrough?: T): Promise<T | undefined> {
	if (document.readyState === "loading") {
		return new Promise(resolve => {
			document.addEventListener(
				"DOMContentLoaded",
				() => resolve(passThrough),
				{ once: true }
			);
		});
	}

	return Promise.resolve(passThrough);
}

const ClientOnly = defineComponent({
	setup(_props, { slots }) {
		const mounted = ref(false);

		onMounted(() => {
			mounted.value = true;
		});

		return () => {
			if (!mounted.value) return slots.placeholder?.({});
			return slots.default?.({});
		};
	}
});

// Mirrors ViteSSG's app wrapper while using Vue Router's return-style guard.
export function createTorcaSsgApp(
	App: Component,
	routerOptions: RouterOptions,
	fn?: (context: ViteSSGContext<true>) => Promise<void> | void,
	options?: ViteSSGClientOptions
): (routePath?: string) => Promise<TorcaSsgContext> {
	const {
		transformState,
		registerComponents = true,
		useHead = true,
		rootContainer = "#app"
	} = options ?? {};

	async function createAppContext(
		routePath?: string
	): Promise<TorcaSsgContext> {
		const app =
			import.meta.env.SSR || options?.hydration
				? createSSRApp(App)
				: createApp(App);
		const router = createRouter({
			history: import.meta.env.SSR
				? createMemoryHistory(routerOptions.base)
				: createWebHistory(routerOptions.base),
			...routerOptions
		});
		const { routes } = routerOptions;

		if (registerComponents) app.component("ClientOnly", ClientOnly);

		const appRenderCallbacks: Array<() => void> = [];
		const onSSRAppRendered = import.meta.env.SSR
			? (cb: () => void) => {
					appRenderCallbacks.push(cb);
				}
			: () => {};
		const triggerOnSSRAppRendered = () =>
			Promise.all(appRenderCallbacks.map(cb => cb()));
		const context = {
			app,
			head: undefined,
			renderDocumentHead: (html: string) => html,
			isClient: !import.meta.env.SSR,
			router,
			routes,
			onSSRAppRendered,
			triggerOnSSRAppRendered,
			initialState: {},
			transformState,
			routePath
		} satisfies TorcaSsgContext;

		if (useHead) installSsgHeadBridge(context);

		if (!import.meta.env.SSR) {
			await documentReady();
			context.initialState =
				transformState?.(readSerializedState() || {}) ||
				deserializeState(readSerializedState());
		}

		await fn?.(context);
		app.use(router);

		let entryRoutePath: string | undefined;
		let isFirstRoute = true;

		router.beforeEach(to => {
			if (
				isFirstRoute ||
				(entryRoutePath && entryRoutePath === to.path)
			) {
				isFirstRoute = false;
				entryRoutePath = to.path;
				to.meta.state = context.initialState;
			}

			return true;
		});

		if (import.meta.env.SSR) {
			const route = context.routePath ?? "/";
			await router.push(route);
			await router.isReady();
			context.initialState = router.currentRoute.value.meta.state || {};
		}

		return {
			...context,
			initialState: context.initialState
		};
	}

	if (!import.meta.env.SSR) {
		void (async () => {
			const { app, router } = await createAppContext();
			await router.isReady();
			app.mount(rootContainer, true);
		})();
	}

	return createAppContext;
}
