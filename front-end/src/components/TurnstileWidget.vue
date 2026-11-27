<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from "vue";

interface TurnstileApi {
	render: (
		container: HTMLElement,
		options: {
			action: string;
			callback: (token: string) => void;
			"error-callback": () => void;
			"expired-callback": () => void;
			language: string;
			sitekey: string;
			theme: "auto";
		}
	) => string;
	remove: (widgetId: string) => void;
}

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}

const props = defineProps<{
	language: string;
	modelValue: string;
	siteKey: string;
}>();

const emit = defineEmits<{
	error: [];
	"update:modelValue": [token: string];
}>();

const container = ref<HTMLElement | null>(null);
let widgetId: string | null = null;
let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
	if (window.turnstile) return Promise.resolve(window.turnstile);
	if (scriptPromise) return scriptPromise;

	scriptPromise = new Promise((resolve, reject) => {
		const existing = document.querySelector<HTMLScriptElement>(
			"script[data-torca-turnstile]"
		);
		const script = existing || document.createElement("script");
		const handleLoad = () => {
			if (window.turnstile) resolve(window.turnstile);
			else reject(new Error("Turnstile API did not initialize"));
		};
		const handleError = () => reject(new Error("Turnstile failed to load"));

		script.addEventListener("load", handleLoad, { once: true });
		script.addEventListener("error", handleError, { once: true });
		if (!existing) {
			script.async = true;
			script.defer = true;
			script.dataset.torcaTurnstile = "true";
			script.src =
				"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
			document.head.appendChild(script);
		}
	});

	return scriptPromise;
}

onMounted(async () => {
	try {
		const turnstile = await loadTurnstile();
		if (!container.value) return;
		widgetId = turnstile.render(container.value, {
			action: "contact",
			callback: token => emit("update:modelValue", token),
			"error-callback": () => {
				emit("update:modelValue", "");
				emit("error");
			},
			"expired-callback": () => emit("update:modelValue", ""),
			language: props.language,
			sitekey: props.siteKey,
			theme: "auto"
		});
	} catch {
		emit("update:modelValue", "");
		emit("error");
	}
});

onBeforeUnmount(() => {
	if (widgetId && window.turnstile) {
		window.turnstile.remove(widgetId);
	}
});
</script>

<template>
	<div
		ref="container"
		class="min-h-[65px] flex justify-center"
		data-test="turnstile-widget"
	/>
</template>
