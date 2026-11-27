<script lang="ts" setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const { t } = useI18n();

const pillars = computed(() => [
	{
		title: t("about.pillars.craft.title"),
		description: t("about.pillars.craft.description")
	},
	{
		title: t("about.pillars.origin.title"),
		description: t("about.pillars.origin.description")
	},
	{
		title: t("about.pillars.community.title"),
		description: t("about.pillars.community.description")
	}
]);

const milestones = computed(() => [
	{
		label: t("about.milestones.workshopLabel"),
		description: t("about.milestones.early")
	},
	{
		label: t("about.milestones.fairsLabel"),
		description: t("about.milestones.expansion")
	},
	{
		label: t("about.milestones.registrationLabel"),
		description: t("about.milestones.awards")
	}
]);
</script>

<template>
	<section
		class="mx-auto max-w-6xl px-6 py-16 sm:px-10"
		data-test="about-page"
	>
		<div
			class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.74)] px-6 py-10 text-center shadow-[0_24px_40px_rgba(70,45,30,0.08)] backdrop-blur space-y-6 sm:px-10"
		>
			<h1
				class="text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
			>
				{{ t("about.title") }}
			</h1>
			<p
				class="mx-auto max-w-3xl text-sm text-neutral-600 leading-relaxed"
			>
				{{ t("about.description") }}
			</p>
		</div>

		<div
			class="grid mt-12 gap-8 border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.82)] p-8 shadow-[0_20px_40px_rgba(70,45,30,0.08)] backdrop-blur md:grid-cols-2"
		>
			<div class="space-y-4">
				<h2
					class="text-2xl text-neutral-900 font-black tracking-[0.2em] uppercase"
				>
					{{ t("about.mission.title") }}
				</h2>
				<p class="text-sm text-neutral-600 leading-relaxed">
					{{ t("about.mission.description") }}
				</p>
			</div>
			<div class="space-y-4">
				<h2
					class="text-2xl text-neutral-900 font-black tracking-[0.2em] uppercase"
				>
					{{ t("about.vision.title") }}
				</h2>
				<p class="text-sm text-neutral-600 leading-relaxed">
					{{ t("about.vision.description") }}
				</p>
			</div>
		</div>

		<div class="grid mt-12 gap-6 md:grid-cols-3">
			<article
				v-for="pillar in pillars"
				:key="pillar.title"
				class="border border-amber-200/65 rounded-3xl bg-[linear-gradient(180deg,rgba(255,250,244,0.95),rgba(247,235,214,0.8))] p-6 text-neutral-800 shadow-[0_16px_28px_rgba(70,45,30,0.06)]"
			>
				<h3
					class="text-base text-neutral-900 font-semibold tracking-[0.2em] uppercase"
				>
					{{ pillar.title }}
				</h3>
				<p class="mt-3 text-sm text-neutral-700 leading-relaxed">
					{{ pillar.description }}
				</p>
			</article>
		</div>

		<div
			class="mt-16 border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.82)] p-8 shadow-[0_20px_40px_rgba(70,45,30,0.08)] backdrop-blur"
		>
			<h2
				class="text-2xl text-neutral-900 font-black tracking-[0.18em] uppercase"
			>
				{{ t("about.milestones.title") }}
			</h2>
			<ul class="grid mt-8 gap-6 md:grid-cols-3">
				<li
					v-for="milestone in milestones"
					:key="milestone.label"
					class="flex flex-col gap-3 border border-[rgba(73,46,28,0.08)] rounded-3xl bg-white/85 p-6 text-left"
				>
					<span
						class="text-sm text-amber-800 font-semibold tracking-[0.3em] uppercase"
					>
						{{ milestone.label }}
					</span>
					<p class="text-sm text-neutral-600 leading-relaxed">
						{{ milestone.description }}
					</p>
				</li>
			</ul>
		</div>
	</section>
</template>
