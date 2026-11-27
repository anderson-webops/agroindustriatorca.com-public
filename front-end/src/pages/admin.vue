<script lang="ts" setup>
import type {
	AdminDashboardStats,
	AdminUser,
	ContactMessageRecord,
	OrderRecord,
	Product,
	ProductCollection
} from "~/types";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
	adminLogin,
	adminLogout,
	archiveAdminProduct,
	createAdminProduct,
	fetchAdminDashboard,
	fetchAdminMe,
	fetchAdminMessages,
	fetchAdminOrders,
	fetchAdminProducts,
	getApiErrorMessage,
	markAdminOrderPaid,
	recordAdminOrderInvoice,
	updateAdminOrder,
	updateAdminProduct
} from "~/api";

interface ProductFormState {
	adminId?: string;
	slug: string;
	sku: string;
	nameEs: string;
	nameEn: string;
	shortDescriptionEs: string;
	shortDescriptionEn: string;
	descriptionEs: string;
	descriptionEn: string;
	price: number;
	weight: string;
	image: string;
	collection: ProductCollection;
	origin: string;
	tastingNotes: string;
	badges: string;
	featured: boolean;
	status: "draft" | "active" | "archived";
	trackInventory: boolean;
	inventoryQuantity: number;
	allowBackorder: boolean;
	lowStockThreshold: number;
	sortOrder: number;
}

function emptyProductForm(): ProductFormState {
	return {
		slug: "",
		sku: "",
		nameEs: "",
		nameEn: "",
		shortDescriptionEs: "",
		shortDescriptionEn: "",
		descriptionEs: "",
		descriptionEn: "",
		price: 0,
		weight: "",
		image: "",
		collection: "bars",
		origin: "",
		tastingNotes: "",
		badges: "",
		featured: false,
		status: "active",
		trackInventory: true,
		inventoryQuantity: 0,
		allowBackorder: false,
		lowStockThreshold: 5,
		sortOrder: 0
	};
}

const email = ref("");
const password = ref("");
const loginError = ref("");
const loginStatus = ref<"idle" | "loading">("idle");

const currentAdmin = ref<AdminUser | null>(null);
const dashboard = ref<AdminDashboardStats | null>(null);
const products = ref<Product[]>([]);
const orders = ref<OrderRecord[]>([]);
const messages = ref<ContactMessageRecord[]>([]);
const invoiceDrafts = ref<
	Record<
		string,
		{
			invoiceAuthorization: string;
			invoiceNumber: string;
		}
	>
>({});
const pageError = ref("");
const isLoadingData = ref(false);
const isSavingProduct = ref(false);
const recordingInvoiceOrderId = ref("");
const form = ref<ProductFormState>(emptyProductForm());
const { t } = useI18n();

const isAuthenticated = computed(() => Boolean(currentAdmin.value));
const isEditingProduct = computed(() => Boolean(form.value.adminId));

function resetProductForm() {
	form.value = emptyProductForm();
}

function toCommaSeparated(values?: string[]): string {
	return (values || []).join(", ");
}

function editProduct(product: Product) {
	form.value = {
		adminId: product.adminId,
		slug: product.slug || product.id,
		sku: product.sku,
		nameEs: product.name.es,
		nameEn: product.name.en,
		shortDescriptionEs: product.shortDescription.es,
		shortDescriptionEn: product.shortDescription.en,
		descriptionEs: product.description.es,
		descriptionEn: product.description.en,
		price: product.price,
		weight: product.weight,
		image: product.images?.[0] || product.image,
		collection: product.collection || "bars",
		origin: product.origin || "",
		tastingNotes: toCommaSeparated(product.tastingNotes),
		badges: toCommaSeparated(product.badges),
		featured: Boolean(product.featured),
		status: product.status || "active",
		trackInventory: product.trackInventory ?? true,
		inventoryQuantity: product.inventoryQuantity ?? 0,
		allowBackorder: Boolean(product.allowBackorder),
		lowStockThreshold: product.lowStockThreshold ?? 5,
		sortOrder: product.sortOrder ?? 0
	};
}

function buildProductPayload() {
	return {
		slug: form.value.slug,
		sku: form.value.sku,
		name: {
			es: form.value.nameEs,
			en: form.value.nameEn
		},
		shortDescription: {
			es: form.value.shortDescriptionEs,
			en: form.value.shortDescriptionEn
		},
		description: {
			es: form.value.descriptionEs,
			en: form.value.descriptionEn
		},
		price: Number(form.value.price),
		weight: form.value.weight,
		images: [form.value.image],
		collection: form.value.collection,
		origin: form.value.origin,
		tastingNotes: form.value.tastingNotes
			.split(",")
			.map(value => value.trim())
			.filter(Boolean),
		badges: form.value.badges
			.split(",")
			.map(value => value.trim())
			.filter(Boolean),
		featured: form.value.featured,
		status: form.value.status,
		trackInventory: form.value.trackInventory,
		inventoryQuantity: Number(form.value.inventoryQuantity),
		allowBackorder: form.value.allowBackorder,
		lowStockThreshold: Number(form.value.lowStockThreshold),
		sortOrder: Number(form.value.sortOrder)
	};
}

async function loadAdminData() {
	isLoadingData.value = true;
	pageError.value = "";

	try {
		const [
			dashboardResponse,
			productResponse,
			orderResponse,
			messageResponse
		] = await Promise.all([
			fetchAdminDashboard(),
			fetchAdminProducts(),
			fetchAdminOrders(),
			fetchAdminMessages()
		]);

		dashboard.value = dashboardResponse.stats;
		products.value = productResponse.products;
		orders.value = orderResponse.orders;
		invoiceDrafts.value = Object.fromEntries(
			orderResponse.orders.map(order => [
				order.id,
				{
					invoiceAuthorization: order.invoiceAuthorization || "",
					invoiceNumber: order.invoiceNumber || ""
				}
			])
		);
		messages.value = messageResponse.messages;
	} catch (error) {
		pageError.value = getApiErrorMessage(error, t("admin.errors.loadData"));
	} finally {
		isLoadingData.value = false;
	}
}

async function restoreAdminSession() {
	try {
		const response = await fetchAdminMe();
		currentAdmin.value = response.admin;
		await loadAdminData();
	} catch {
		currentAdmin.value = null;
	}
}

async function handleLogin() {
	loginStatus.value = "loading";
	loginError.value = "";

	try {
		const response = await adminLogin({
			email: email.value,
			password: password.value
		});
		currentAdmin.value = response.admin;
		password.value = "";
		await loadAdminData();
	} catch (error) {
		loginError.value = getApiErrorMessage(error, t("admin.errors.login"));
	} finally {
		loginStatus.value = "idle";
	}
}

async function handleLogout() {
	try {
		await adminLogout();
	} finally {
		currentAdmin.value = null;
		dashboard.value = null;
		products.value = [];
		orders.value = [];
		messages.value = [];
		resetProductForm();
	}
}

async function handleSaveProduct() {
	isSavingProduct.value = true;
	pageError.value = "";

	try {
		if (form.value.adminId) {
			await updateAdminProduct(form.value.adminId, buildProductPayload());
		} else {
			await createAdminProduct(buildProductPayload());
		}

		resetProductForm();
		await loadAdminData();
	} catch (error) {
		pageError.value = getApiErrorMessage(
			error,
			t("admin.errors.saveProduct")
		);
	} finally {
		isSavingProduct.value = false;
	}
}

async function handleArchiveProduct(adminId?: string) {
	if (!adminId) return;

	try {
		await archiveAdminProduct(adminId);
		await loadAdminData();
	} catch (error) {
		pageError.value = getApiErrorMessage(
			error,
			t("admin.errors.archiveProduct")
		);
	}
}

async function markOrderFulfilled(order: OrderRecord) {
	try {
		await updateAdminOrder(order.id, {
			status: "fulfilled",
			fulfillmentStatus: "fulfilled"
		});
		await loadAdminData();
	} catch (error) {
		pageError.value = getApiErrorMessage(
			error,
			t("admin.errors.updateOrder")
		);
	}
}

async function markOrderPaid(order: OrderRecord) {
	try {
		await markAdminOrderPaid(order.id);
		await loadAdminData();
	} catch (error) {
		pageError.value = getApiErrorMessage(
			error,
			t("admin.errors.updateOrder")
		);
	}
}

async function cancelOrder(order: OrderRecord) {
	try {
		await updateAdminOrder(order.id, {
			status: "cancelled",
			fulfillmentStatus: "cancelled"
		});
		await loadAdminData();
	} catch (error) {
		pageError.value = getApiErrorMessage(
			error,
			t("admin.errors.updateOrder")
		);
	}
}

async function recordOrderInvoice(order: OrderRecord) {
	const draft = invoiceDrafts.value[order.id];
	if (!draft?.invoiceNumber.trim() || !draft.invoiceAuthorization.trim()) {
		pageError.value = t("admin.errors.invoiceRequired");
		return;
	}

	recordingInvoiceOrderId.value = order.id;
	pageError.value = "";
	try {
		await recordAdminOrderInvoice(order.id, {
			invoiceNumber: draft.invoiceNumber.trim(),
			invoiceAuthorization: draft.invoiceAuthorization.trim()
		});
		await loadAdminData();
	} catch (error) {
		pageError.value = getApiErrorMessage(
			error,
			t("admin.errors.recordInvoice")
		);
	} finally {
		recordingInvoiceOrderId.value = "";
	}
}

function statusLabel(status?: string): string {
	if (!status) return "";
	return t(`admin.status.${status}`);
}

onMounted(() => {
	restoreAdminSession();
});
</script>

<template>
	<section
		class="mx-auto max-w-7xl min-h-[calc(100vh-17rem)] px-6 py-16 sm:px-10"
	>
		<div class="text-center space-y-4">
			<h1
				class="text-3xl text-neutral-900 font-black tracking-[0.15em] uppercase"
			>
				{{ t("admin.title") }}
			</h1>
		</div>

		<div
			v-if="!isAuthenticated"
			class="mx-auto mt-12 max-w-xl border border-neutral-200 rounded-3xl bg-white/90 p-8 shadow-xl"
		>
			<form
				autocomplete="on"
				class="space-y-5"
				@submit.prevent="handleLogin"
			>
				<label
					class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
				>
					{{ t("admin.login.email") }}
					<input
						v-model="email"
						autocomplete="username"
						class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
						inputmode="email"
						name="email"
						required
						type="email"
					/>
				</label>
				<label
					class="flex flex-col gap-2 text-sm text-neutral-700 font-semibold"
				>
					{{ t("admin.login.password") }}
					<input
						v-model="password"
						autocomplete="current-password"
						class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
						name="password"
						required
						type="password"
					/>
				</label>
				<button
					:disabled="loginStatus === 'loading'"
					class="w-full rounded-full bg-neutral-900 px-6 py-3 text-sm text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black disabled:opacity-70"
					type="submit"
				>
					<span v-if="loginStatus !== 'loading'">
						{{ t("admin.login.submit") }}
					</span>
					<span v-else>{{ t("admin.loading") }}</span>
				</button>
				<p
					v-if="loginError"
					class="text-center text-xs text-red-600 font-semibold tracking-[0.25em] uppercase"
				>
					{{ loginError }}
				</p>
			</form>
		</div>

		<div v-else class="mt-12 space-y-10">
			<div
				class="flex flex-col gap-4 border border-neutral-200 rounded-3xl bg-white/90 p-6 shadow-lg md:flex-row md:items-center md:justify-between"
			>
				<div>
					<p
						class="text-sm text-neutral-500 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("admin.session.signedIn") }}
					</p>
					<h2
						class="mt-2 text-xl text-neutral-900 font-black tracking-[0.12em] uppercase"
					>
						{{ currentAdmin?.name }}
					</h2>
					<p class="text-sm text-neutral-600">
						{{ currentAdmin?.email }}
					</p>
				</div>
				<div class="flex flex-wrap gap-3">
					<button
						class="border border-neutral-900 rounded-full px-5 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
						type="button"
						@click="loadAdminData"
					>
						{{ t("admin.session.refresh") }}
					</button>
					<button
						class="rounded-full bg-neutral-900 px-5 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black"
						type="button"
						@click="handleLogout"
					>
						{{ t("admin.session.logout") }}
					</button>
				</div>
			</div>

			<p
				v-if="pageError"
				class="text-center text-xs text-red-600 font-semibold tracking-[0.25em] uppercase"
			>
				{{ pageError }}
			</p>

			<div v-if="dashboard" class="grid gap-4 md:grid-cols-5">
				<article
					class="border border-neutral-200 rounded-3xl bg-white/90 p-5 shadow-md"
				>
					<p
						class="text-xs text-neutral-500 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("admin.dashboard.products") }}
					</p>
					<p class="mt-3 text-2xl text-neutral-900 font-black">
						{{ dashboard.productCount }}
					</p>
				</article>
				<article
					class="border border-neutral-200 rounded-3xl bg-white/90 p-5 shadow-md"
				>
					<p
						class="text-xs text-neutral-500 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("admin.dashboard.active") }}
					</p>
					<p class="mt-3 text-2xl text-neutral-900 font-black">
						{{ dashboard.activeProductCount }}
					</p>
				</article>
				<article
					class="border border-neutral-200 rounded-3xl bg-white/90 p-5 shadow-md"
				>
					<p
						class="text-xs text-neutral-500 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("admin.dashboard.orders") }}
					</p>
					<p class="mt-3 text-2xl text-neutral-900 font-black">
						{{ dashboard.orderCount }}
					</p>
				</article>
				<article
					class="border border-neutral-200 rounded-3xl bg-white/90 p-5 shadow-md"
				>
					<p
						class="text-xs text-neutral-500 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("admin.dashboard.paid") }}
					</p>
					<p class="mt-3 text-2xl text-neutral-900 font-black">
						{{ dashboard.paidOrderCount }}
					</p>
				</article>
				<article
					class="border border-neutral-200 rounded-3xl bg-white/90 p-5 shadow-md"
				>
					<p
						class="text-xs text-neutral-500 font-semibold tracking-[0.25em] uppercase"
					>
						{{ t("admin.dashboard.messages") }}
					</p>
					<p class="mt-3 text-2xl text-neutral-900 font-black">
						{{ dashboard.contactCount }}
					</p>
				</article>
			</div>

			<div class="grid gap-10 xl:grid-cols-[0.95fr_1.05fr]">
				<section
					class="border border-neutral-200 rounded-3xl bg-white/90 p-8 shadow-xl"
				>
					<div class="flex items-center justify-between gap-3">
						<h2
							class="text-xl text-neutral-900 font-black tracking-[0.12em] uppercase"
						>
							{{ t("admin.products.editorTitle") }}
						</h2>
						<button
							class="border border-neutral-300 rounded-full px-4 py-2 text-xs text-neutral-700 font-semibold tracking-[0.2em] uppercase transition hover:border-neutral-900 hover:text-neutral-900"
							type="button"
							@click="resetProductForm"
						>
							{{ t("admin.products.newProduct") }}
						</button>
					</div>

					<form
						autocomplete="off"
						class="mt-6 space-y-4"
						@submit.prevent="handleSaveProduct"
					>
						<div class="grid gap-4 md:grid-cols-2">
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.sku") }}
								<input
									v-model="form.sku"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="sku"
									required
									type="text"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.slug") }}
								<input
									v-model="form.slug"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="slug"
									type="text"
								/>
							</label>
						</div>

						<div class="grid gap-4 md:grid-cols-2">
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.nameEs") }}
								<input
									v-model="form.nameEs"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="nameEs"
									required
									type="text"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.nameEn") }}
								<input
									v-model="form.nameEn"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="nameEn"
									required
									type="text"
								/>
							</label>
						</div>

						<div class="grid gap-4 md:grid-cols-2">
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.shortDescriptionEs") }}
								<textarea
									v-model="form.shortDescriptionEs"
									autocomplete="off"
									class="h-24 border border-neutral-300 rounded-2xl px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="shortDescriptionEs"
									required
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.shortDescriptionEn") }}
								<textarea
									v-model="form.shortDescriptionEn"
									autocomplete="off"
									class="h-24 border border-neutral-300 rounded-2xl px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="shortDescriptionEn"
									required
								/>
							</label>
						</div>

						<div class="grid gap-4 md:grid-cols-2">
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.descriptionEs") }}
								<textarea
									v-model="form.descriptionEs"
									autocomplete="off"
									class="h-28 border border-neutral-300 rounded-2xl px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="descriptionEs"
									required
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.descriptionEn") }}
								<textarea
									v-model="form.descriptionEn"
									autocomplete="off"
									class="h-28 border border-neutral-300 rounded-2xl px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="descriptionEn"
									required
								/>
							</label>
						</div>

						<div class="grid gap-4 md:grid-cols-4">
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.price") }}
								<input
									v-model.number="form.price"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									inputmode="decimal"
									min="0"
									name="price"
									required
									step="0.01"
									type="number"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.weight") }}
								<input
									v-model="form.weight"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="weight"
									required
									type="text"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.imageUrl") }}
								<input
									v-model="form.image"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									inputmode="url"
									name="image"
									required
									type="url"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.collection") }}
								<select
									v-model="form.collection"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="collection"
								>
									<option value="bars">
										{{ t("products.filters.bars") }}
									</option>
									<option value="pantry">
										{{ t("products.filters.pantry") }}
									</option>
									<option value="gifts">
										{{ t("products.filters.gifts") }}
									</option>
								</select>
							</label>
						</div>

						<div class="grid gap-4 md:grid-cols-2">
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.origin") }}
								<input
									v-model="form.origin"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="origin"
									type="text"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.status") }}
								<select
									v-model="form.status"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="status"
								>
									<option value="draft">
										{{ t("admin.status.draft") }}
									</option>
									<option value="active">
										{{ t("admin.status.active") }}
									</option>
									<option value="archived">
										{{ t("admin.status.archived") }}
									</option>
								</select>
							</label>
						</div>

						<div class="grid gap-4 md:grid-cols-2">
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.tastingNotes") }}
								<input
									v-model="form.tastingNotes"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="tastingNotes"
									type="text"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.badges") }}
								<input
									v-model="form.badges"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									name="badges"
									type="text"
								/>
							</label>
						</div>

						<div class="grid gap-4 md:grid-cols-3">
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.inventory") }}
								<input
									v-model.number="form.inventoryQuantity"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									inputmode="numeric"
									min="0"
									name="inventoryQuantity"
									type="number"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.lowStockThreshold") }}
								<input
									v-model.number="form.lowStockThreshold"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									inputmode="numeric"
									min="0"
									name="lowStockThreshold"
									type="number"
								/>
							</label>
							<label
								class="flex flex-col gap-2 text-xs text-neutral-600 font-semibold tracking-[0.25em] uppercase"
							>
								{{ t("admin.fields.sortOrder") }}
								<input
									v-model.number="form.sortOrder"
									autocomplete="off"
									class="border border-neutral-300 rounded-full px-4 py-3 text-sm text-neutral-900 focus:border-amber-500 focus:outline-none"
									inputmode="numeric"
									name="sortOrder"
									type="number"
								/>
							</label>
						</div>

						<div class="flex flex-wrap gap-4">
							<label
								class="flex items-center gap-2 text-xs text-neutral-700 font-semibold tracking-[0.25em] uppercase"
							>
								<input
									v-model="form.featured"
									name="featured"
									type="checkbox"
								/>
								{{ t("admin.fields.featured") }}
							</label>
							<label
								class="flex items-center gap-2 text-xs text-neutral-700 font-semibold tracking-[0.25em] uppercase"
							>
								<input
									v-model="form.trackInventory"
									name="trackInventory"
									type="checkbox"
								/>
								{{ t("admin.fields.trackInventory") }}
							</label>
							<label
								class="flex items-center gap-2 text-xs text-neutral-700 font-semibold tracking-[0.25em] uppercase"
							>
								<input
									v-model="form.allowBackorder"
									name="allowBackorder"
									type="checkbox"
								/>
								{{ t("admin.fields.allowBackorder") }}
							</label>
						</div>

						<div class="flex flex-wrap gap-3">
							<button
								:disabled="isSavingProduct"
								class="rounded-full bg-neutral-900 px-6 py-3 text-xs text-amber-200 font-semibold tracking-[0.25em] uppercase transition hover:bg-black disabled:opacity-70"
								type="submit"
							>
								<span v-if="!isSavingProduct">
									{{
										isEditingProduct
											? t("admin.products.update")
											: t("admin.products.create")
									}}
								</span>
								<span v-else>{{
									t("admin.products.saving")
								}}</span>
							</button>
							<button
								class="border border-neutral-900 rounded-full px-6 py-3 text-xs text-neutral-900 font-semibold tracking-[0.25em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
								type="button"
								@click="resetProductForm"
							>
								{{ t("admin.products.reset") }}
							</button>
						</div>
					</form>
				</section>

				<section class="space-y-10">
					<div
						class="border border-neutral-200 rounded-3xl bg-white/90 p-8 shadow-xl"
					>
						<h2
							class="text-xl text-neutral-900 font-black tracking-[0.12em] uppercase"
						>
							{{ t("admin.products.listTitle") }}
						</h2>
						<div
							v-if="isLoadingData"
							class="mt-4 text-sm text-neutral-600"
						>
							{{ t("admin.loadingData") }}
						</div>
						<div v-else class="mt-6 space-y-4">
							<p
								v-if="products.length === 0"
								class="text-sm text-neutral-600"
							>
								{{ t("admin.products.empty") }}
							</p>
							<article
								v-for="product in products"
								:key="product.adminId"
								class="border border-neutral-200 rounded-2xl bg-neutral-50/80 p-5"
							>
								<div
									class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"
								>
									<div class="space-y-2">
										<h3
											class="text-base text-neutral-900 font-semibold tracking-[0.15em] uppercase"
										>
											{{ product.name.en }}
										</h3>
										<p
											class="text-xs text-neutral-500 tracking-[0.25em] uppercase"
										>
											{{ product.sku }} ·
											{{ statusLabel(product.status) }} ·
											{{ t("admin.fields.inventory") }}
											{{ product.inventoryQuantity ?? 0 }}
										</p>
									</div>
									<div class="flex flex-wrap gap-2">
										<button
											class="border border-neutral-900 rounded-full px-4 py-2 text-xs text-neutral-900 font-semibold tracking-[0.2em] uppercase transition hover:bg-neutral-900 hover:text-amber-200"
											type="button"
											@click="editProduct(product)"
										>
											{{ t("admin.products.edit") }}
										</button>
										<button
											class="border border-red-300 rounded-full px-4 py-2 text-xs text-red-600 font-semibold tracking-[0.2em] uppercase transition hover:border-red-500"
											type="button"
											@click="
												handleArchiveProduct(
													product.adminId
												)
											"
										>
											{{ t("admin.products.archive") }}
										</button>
									</div>
								</div>
							</article>
						</div>
					</div>

					<div
						class="border border-neutral-200 rounded-3xl bg-white/90 p-8 shadow-xl"
					>
						<h2
							class="text-xl text-neutral-900 font-black tracking-[0.12em] uppercase"
						>
							{{ t("admin.orders.title") }}
						</h2>
						<div class="mt-6 space-y-4">
							<p
								v-if="orders.length === 0"
								class="text-sm text-neutral-600"
							>
								{{ t("admin.orders.empty") }}
							</p>
							<article
								v-for="order in orders"
								:key="order.id"
								class="border border-neutral-200 rounded-2xl bg-neutral-50/80 p-5"
							>
								<div
									class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"
								>
									<div class="space-y-2">
										<h3
											class="text-base text-neutral-900 font-semibold tracking-[0.15em] uppercase"
										>
											{{ order.reference }}
										</h3>
										<p class="text-sm text-neutral-700">
											{{ order.customer.name }} ·
											{{ order.customer.email }}
										</p>
										<p
											class="text-xs text-neutral-500 tracking-[0.25em] uppercase"
										>
											{{ statusLabel(order.status) }} ·
											{{
												statusLabel(order.paymentStatus)
											}}
											·
											{{
												statusLabel(
													order.fulfillmentStatus
												)
											}}
										</p>
										<p
											class="text-xs text-neutral-600 font-semibold tracking-[0.16em] uppercase"
										>
											{{ t("admin.orders.invoice") }}:
											{{
												statusLabel(order.invoiceStatus)
											}}
										</p>
										<div
											v-if="
												order.invoiceStatus === 'issued'
											"
											class="text-xs text-neutral-600 leading-relaxed"
										>
											<p>
												{{
													t(
														"admin.orders.invoiceNumber"
													)
												}}:
												{{ order.invoiceNumber }}
											</p>
											<p class="break-all">
												{{
													t(
														"admin.orders.invoiceAuthorization"
													)
												}}:
												{{ order.invoiceAuthorization }}
											</p>
										</div>
									</div>
									<div class="flex flex-wrap gap-2">
										<button
											v-if="
												order.checkoutMode ===
													'manual' &&
												order.paymentStatus !== 'paid'
											"
											class="border border-emerald-700 rounded-full px-4 py-2 text-xs text-emerald-800 font-semibold tracking-[0.2em] uppercase transition hover:bg-emerald-800 hover:text-white"
											type="button"
											@click="markOrderPaid(order)"
										>
											{{ t("admin.orders.markPaid") }}
										</button>
										<button
											class="border border-neutral-900 rounded-full px-4 py-2 text-xs text-neutral-900 font-semibold tracking-[0.2em] uppercase transition disabled:cursor-not-allowed hover:bg-neutral-900 hover:text-amber-200 disabled:opacity-40"
											:disabled="
												order.paymentStatus !== 'paid'
											"
											type="button"
											@click="markOrderFulfilled(order)"
										>
											{{ t("admin.orders.fulfill") }}
										</button>
										<button
											class="border border-red-300 rounded-full px-4 py-2 text-xs text-red-600 font-semibold tracking-[0.2em] uppercase transition hover:border-red-500"
											type="button"
											@click="cancelOrder(order)"
										>
											{{ t("admin.orders.cancel") }}
										</button>
									</div>
								</div>
								<form
									v-if="
										order.paymentStatus === 'paid' &&
										order.invoiceStatus !== 'issued' &&
										invoiceDrafts[order.id]
									"
									class="grid mt-5 gap-3 border-t border-neutral-200 pt-5 md:grid-cols-[1fr_1.5fr_auto] md:items-end"
									data-test="admin-invoice-form"
									@submit.prevent="recordOrderInvoice(order)"
								>
									<label
										class="text-xs text-neutral-700 font-semibold"
									>
										{{ t("admin.orders.invoiceNumber") }}
										<input
											v-model="
												invoiceDrafts[order.id]
													.invoiceNumber
											"
											class="mt-2 w-full border border-neutral-300 rounded-md bg-white px-3 py-2 text-sm text-neutral-900"
											maxlength="80"
											minlength="3"
											required
											type="text"
										/>
									</label>
									<label
										class="text-xs text-neutral-700 font-semibold"
									>
										{{
											t(
												"admin.orders.invoiceAuthorization"
											)
										}}
										<input
											v-model="
												invoiceDrafts[order.id]
													.invoiceAuthorization
											"
											class="mt-2 w-full border border-neutral-300 rounded-md bg-white px-3 py-2 text-sm text-neutral-900"
											maxlength="120"
											minlength="3"
											required
											type="text"
										/>
									</label>
									<button
										:disabled="
											recordingInvoiceOrderId === order.id
										"
										class="h-10 rounded-md bg-neutral-900 px-4 text-xs text-amber-200 font-semibold uppercase disabled:opacity-50"
										type="submit"
									>
										{{
											recordingInvoiceOrderId === order.id
												? t(
														"admin.orders.recordingInvoice"
													)
												: t(
														"admin.orders.recordInvoice"
													)
										}}
									</button>
								</form>
							</article>
						</div>
					</div>

					<div
						class="border border-neutral-200 rounded-3xl bg-white/90 p-8 shadow-xl"
					>
						<h2
							class="text-xl text-neutral-900 font-black tracking-[0.12em] uppercase"
						>
							{{ t("admin.messages.title") }}
						</h2>
						<div class="mt-6 space-y-4">
							<p
								v-if="messages.length === 0"
								class="text-sm text-neutral-600"
							>
								{{ t("admin.messages.empty") }}
							</p>
							<article
								v-for="message in messages"
								:key="message._id"
								class="border border-neutral-200 rounded-2xl bg-neutral-50/80 p-5"
							>
								<h3
									class="text-base text-neutral-900 font-semibold tracking-[0.15em] uppercase"
								>
									{{ message.reference }}
								</h3>
								<p class="mt-2 text-sm text-neutral-700">
									{{ message.name }} · {{ message.email }}
								</p>
								<p
									class="mt-3 text-sm text-neutral-600 leading-relaxed"
								>
									{{ message.message }}
								</p>
							</article>
						</div>
					</div>
				</section>
			</div>
		</div>
	</section>
</template>
