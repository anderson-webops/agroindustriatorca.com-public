import type { VisitListItem } from "../src/types";
import { describe, expect, it } from "vitest";
import {
	buildGeneralWhatsAppUrl,
	buildWhatsAppInquiryMessage,
	buildWhatsAppInquiryUrl,
	storeWhatsAppNumber
} from "../src/utils/storeContact";

const item: VisitListItem = {
	productId: "barra-70",
	quantity: 2,
	product: {
		id: "barra-70",
		slug: "barra-70",
		sku: "TOR-B70",
		name: {
			es: "Barra de Chocolate 70% Cacao",
			en: "70% Cacao Chocolate Bar"
		},
		shortDescription: { es: "Chocolate", en: "Chocolate" },
		description: { es: "Chocolate", en: "Chocolate" },
		price: 4.5,
		currency: "USD",
		weight: "60 g",
		image: "/chocolate.jpg"
	}
};

describe("store WhatsApp inquiries", () => {
	it("builds a Spanish availability inquiry without implying an order", () => {
		const message = buildWhatsAppInquiryMessage([item], "es");

		expect(message).toContain("consultar la disponibilidad");
		expect(message).toContain("2 x Barra de Chocolate 70% Cacao (TOR-B70)");
		expect(message).toContain("no es una reserva ni un pedido confirmado");
	});

	it("builds an English inquiry and encodes it for the official wa.me host", () => {
		const url = new URL(buildWhatsAppInquiryUrl([item], "en"));

		expect(url.origin).toBe("https://wa.me");
		expect(url.pathname).toBe(`/${storeWhatsAppNumber}`);
		expect(url.searchParams.get("text")).toContain(
			"not a reservation or a confirmed order"
		);
	});

	it("builds a general pre-visit inquiry", () => {
		const url = new URL(buildGeneralWhatsAppUrl("es"));

		expect(url.searchParams.get("text")).toContain("antes de visitar");
	});
});
