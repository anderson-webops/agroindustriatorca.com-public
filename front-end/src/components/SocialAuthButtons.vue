<script lang="ts" setup>
import type { AccountAuthProviderOption } from "~/types";
import { useI18n } from "vue-i18n";
import { resolveApiUrl } from "~/api";

const props = withDefaults(
	defineProps<{
		providers: AccountAuthProviderOption[];
		nextPath?: string;
		title?: string;
	}>(),
	{
		nextPath: "/account/"
	}
);

const { t } = useI18n();

function providerClasses(providerId: string): string {
	if (providerId === "facebook") {
		return "border border-[#1877F2] bg-[#1877F2] text-white hover:bg-[#1667d9]";
	}

	return "border border-neutral-300 bg-white text-neutral-900 hover:border-neutral-900";
}

function startSocialAuth(provider: AccountAuthProviderOption) {
	window.location.href = resolveApiUrl(
		`${provider.startPath}?next=${encodeURIComponent(props.nextPath)}`
	);
}
</script>

<template>
	<div v-if="providers.length" class="space-y-4">
		<div v-if="title" class="space-y-2">
			<h3
				class="text-xs text-neutral-500 font-semibold tracking-[0.3em] uppercase"
			>
				{{ title }}
			</h3>
		</div>

		<div class="grid gap-3">
			<button
				v-for="provider in providers"
				:key="provider.id"
				:class="providerClasses(provider.id)"
				class="rounded-full px-5 py-3 text-sm font-semibold tracking-[0.2em] uppercase transition"
				type="button"
				@click="startSocialAuth(provider)"
			>
				{{ t(`auth.continueWith.${provider.id}`) }}
			</button>
		</div>
	</div>
</template>
