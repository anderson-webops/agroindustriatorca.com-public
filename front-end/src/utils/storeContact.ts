import type { VisitListItem } from "~/types";

export const storeWhatsAppNumber = "593995564101";

function localizedProductName(item: VisitListItem, locale: string): string {
	return (
		item.product.name[locale] ||
		item.product.name.es ||
		item.product.name.en ||
		item.product.sku
	);
}

export function buildWhatsAppInquiryMessage(
	items: VisitListItem[],
	locale: string
): string {
	const isSpanish = locale === "es";
	const intro = isSpanish
		? "Hola Torca. Quisiera consultar la disponibilidad de estos productos para comprarlos en la tienda de Quevedo:"
		: "Hello Torca. I would like to check the availability of these products to buy at the Quevedo store:";
	const lines = items
		.slice(0, 25)
		.map(
			item =>
				`- ${item.quantity} x ${localizedProductName(item, locale)} (${item.product.sku})`
		);
	const disclaimer = isSpanish
		? "Entiendo que esta consulta no es una reserva ni un pedido confirmado."
		: "I understand this inquiry is not a reservation or a confirmed order.";

	return [intro, "", ...lines, "", disclaimer].join("\n");
}

export function buildWhatsAppInquiryUrl(
	items: VisitListItem[],
	locale: string
): string {
	const url = new URL(`https://wa.me/${storeWhatsAppNumber}`);
	url.searchParams.set("text", buildWhatsAppInquiryMessage(items, locale));
	return url.toString();
}

export function buildGeneralWhatsAppUrl(locale: string): string {
	const isSpanish = locale === "es";
	const url = new URL(`https://wa.me/${storeWhatsAppNumber}`);
	url.searchParams.set(
		"text",
		isSpanish
			? "Hola Torca. Quisiera consultar la disponibilidad de productos antes de visitar la tienda de Quevedo."
			: "Hello Torca. I would like to check product availability before visiting the Quevedo store."
	);
	return url.toString();
}
