<script lang="ts" setup></script>

<template>
	<section
		class="mx-auto max-w-4xl min-h-[calc(100vh-17rem)] px-6 py-16 sm:px-10"
	>
		<div
			class="border border-[rgba(73,46,28,0.1)] rounded-[2rem] bg-[rgba(255,251,245,0.86)] px-6 py-12 text-center shadow-[0_24px_40px_rgba(70,45,30,0.08)] backdrop-blur space-y-5 sm:px-10"
		>
			<h1
				class="text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase sm:text-4xl"
			>
				{{ $t("notFound.title") }}
			</h1>
			<p
				class="mx-auto max-w-2xl text-sm text-neutral-600 leading-relaxed"
			>
				{{ $t("notFound.description") }}
			</p>
			<div
				class="flex flex-col items-stretch justify-center gap-3 pt-2 sm:flex-row"
			>
				<RouterLink
					class="inline-flex items-center justify-center rounded-full bg-neutral-900 px-6 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black"
					to="/products"
				>
					{{ $t("notFound.primaryCta") }}
				</RouterLink>
				<RouterLink
					class="inline-flex items-center justify-center border border-neutral-900 rounded-full px-6 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
					to="/"
				>
					{{ $t("notFound.secondaryCta") }}
				</RouterLink>
			</div>
		</div>
	</section>
</template>
