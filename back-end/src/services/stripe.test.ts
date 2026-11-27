import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createStripeCheckout,
	getStripeCheckoutStatus,
	getStripeClient,
	isCheckoutPaymentConfirmed
} from "./stripe.js";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));

vi.mock("../config/env.js", () => ({
	appConfig: {
		stripe: {
			secretKey: "stripe-fixture-key",
			webhookSecret: "fixture-webhook-secret",
			allowedShippingCountries: ["EC"],
			automaticTax: true
		},
		outboundHttp: { timeoutMs: 4000 }
	}
}));

vi.mock("stripe", async (importOriginal) => {
	const { default: Stripe } = await importOriginal<typeof import("stripe")>();
	return {
		default: class extends Stripe {
			constructor(key: string, config: ConstructorParameters<typeof Stripe>[1]) {
				super(key, {
					...config,
					httpClient: Stripe.createFetchHttpClient(fetchMock)
				});
			}
		}
	};
});

function checkoutRequest(deliveryMethod: "pickup" | "delivery") {
	return {
		order: {
			id: "order-fixture",
			reference: "TORCA-FIXTURE",
			customer: {
				email: "buyer@example.test",
				phone: "0990000000",
				deliveryMethod
			},
			items: [{
				productId: "product-fixture",
				sku: "BAR-70",
				name: "Chocolate 70%",
				quantity: 2,
				unitPrice: 3.5
			}]
		},
		quote: {
			subtotal: 7,
			shippingAmount: 2,
			taxAmount: 0,
			totalAmount: 9,
			currency: "USD",
			shippingLabel: "Entrega"
		},
		expiresAt: new Date(Date.now() + 3600000),
		successUrl: "https://example.test/checkout/success",
		cancelUrl: "https://example.test/checkout/cancel",
		responseUrl: "https://example.test/api/checkout/return"
	};
}

function respond(body: object) {
	fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" }
	}));
}

describe("stripe SDK checkout and webhook compatibility", () => {
	beforeEach(() => fetchMock.mockReset());

	it.each(["pickup", "delivery"] as const)("serializes %s checkout using the pinned API", async (deliveryMethod) => {
		respond({ id: "cs_fixture", url: "https://checkout.stripe.com/fixture" });
		expect(await createStripeCheckout(checkoutRequest(deliveryMethod))).toEqual({
			provider: "stripe",
			sessionId: "cs_fixture",
			checkoutUrl: "https://checkout.stripe.com/fixture"
		});
		const [url, options] = fetchMock.mock.calls[0];
		expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
		expect(options.method).toBe("POST");
		expect(new Headers(options.headers).get("stripe-version")).toBe("2026-11-18.endive");
		const body = new URLSearchParams(options.body);
		expect(body.get("mode")).toBe("payment");
		expect(body.get("client_reference_id")).toBe("TORCA-FIXTURE");
		expect(body.get("line_items[0][quantity]")).toBe("2");
		expect(body.get("line_items[0][price_data][unit_amount]")).toBe("350");
		expect(body.get("automatic_tax[enabled]")).toBe("true");
		expect(body.get("shipping_address_collection[allowed_countries][0]")).toBe(
			deliveryMethod === "delivery" ? "EC" : null
		);
		expect(body.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]")).toBe(
			deliveryMethod === "delivery" ? "200" : null
		);
	});

	it("retrieves payment status and rejects a checkout without a hosted URL", async () => {
		respond({ id: "cs_fixture", payment_status: "paid" });
		expect(await getStripeCheckoutStatus("cs_fixture")).toBe("paid");
		expect(fetchMock.mock.calls[0][0]).toBe("https://api.stripe.com/v1/checkout/sessions/cs_fixture");
		respond({ id: "cs_fixture", url: null });
		await expect(createStripeCheckout(checkoutRequest("pickup"))).rejects.toThrow("Stripe did not return a checkout URL");
	});

	it("accepts a signed webhook and rejects tampered or expired signatures", () => {
		const stripe = getStripeClient()!;
		const secret = "fixture-webhook-secret";
		const payload = JSON.stringify({
			id: "evt_fixture",
			object: "event",
			type: "checkout.session.completed",
			data: { object: { id: "cs_fixture", payment_status: "paid" } }
		});
		const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
		expect(stripe.webhooks.constructEvent(payload, header, secret).type).toBe("checkout.session.completed");
		expect(() => stripe.webhooks.constructEvent(payload.replace("paid", "unpaid"), header, secret)).toThrow();
		const expired = stripe.webhooks.generateTestHeaderString({
			payload,
			secret,
			timestamp: Math.floor(Date.now() / 1000) - 3600
		});
		expect(() => stripe.webhooks.constructEvent(payload, expired, secret)).toThrow("Timestamp outside the tolerance zone");
	});
});

describe("stripe payment confirmation", () => {
	it("confirms completed checkout only when Stripe reports payment", () => {
		expect(
			isCheckoutPaymentConfirmed("checkout.session.completed", "paid")
		).toBe(true);
		expect(
			isCheckoutPaymentConfirmed(
				"checkout.session.completed",
				"no_payment_required"
			)
		).toBe(true);
		expect(
			isCheckoutPaymentConfirmed("checkout.session.completed", "unpaid")
		).toBe(false);
	});

	it("accepts signed asynchronous success but not failure or expiry", () => {
		expect(
			isCheckoutPaymentConfirmed(
				"checkout.session.async_payment_succeeded",
				"paid"
			)
		).toBe(true);
		expect(
			isCheckoutPaymentConfirmed(
				"checkout.session.async_payment_failed",
				"unpaid"
			)
		).toBe(false);
		expect(
			isCheckoutPaymentConfirmed("checkout.session.expired", "unpaid")
		).toBe(false);
	});
});
