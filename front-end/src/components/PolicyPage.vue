<script lang="ts" setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{
	namespace: string;
	sectionKeys: string[];
}>();

const { t } = useI18n();

const sections = computed(() =>
	props.sectionKeys.map(key => ({
		title: t(`${props.namespace}.sections.${key}.title`),
		body: t(`${props.namespace}.sections.${key}.body`)
	}))
);
</script>

<template>
	<section class="mx-auto max-w-5xl px-6 py-16 sm:px-10">
		<div
			class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.78)] px-6 py-10 text-center shadow-[0_24px_40px_rgba(70,45,30,0.08)] backdrop-blur space-y-5 sm:px-10"
		>
			<h1
				class="text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
			>
				{{ t(`${namespace}.title`) }}
			</h1>
			<p
				class="text-xs text-neutral-500 font-semibold tracking-[0.2em] uppercase"
			>
				{{ t("policies.lastUpdatedLabel") }}:
				{{ t("policies.lastUpdatedValue") }}
			</p>
		</div>

		<div class="grid mt-10 gap-5">
			<article
				v-for="section in sections"
				:key="section.title"
				class="border border-[rgba(73,46,28,0.1)] rounded-[1.5rem] bg-[rgba(255,251,245,0.86)] p-6 shadow-[0_16px_28px_rgba(70,45,30,0.06)]"
			>
				<h2
					class="text-base text-neutral-900 font-semibold tracking-[0.22em] uppercase"
				>
					{{ section.title }}
				</h2>
				<p class="mt-3 text-sm text-neutral-700 leading-relaxed">
					{{ section.body }}
				</p>
			</article>
		</div>
	</section>
</template>
