import type { PaymentCheckoutRequest } from "./payments.js";
import { describe, expect, it } from "vitest";
import {
	assertPayPhoneConfirmationMatches,
	createPayPhonePreparePayload,
	isPayPhonePaymentApproved,
	isPayPhonePaymentCancelled
} from "./payphone.js";

function checkoutRequest(
	overrides: Partial<PaymentCheckoutRequest["quote"]> = {}
): PaymentCheckoutRequest {
	return {
		order: {
			id: "order-id",
			reference: "TORORDER-20260813010203-ABC123",
			customer: {
				email: "customer@example.com",
				phone: "+593995564101",
				deliveryMethod: "pickup"
			},
			items: [
				{
					productId: "barra-70",
					sku: "TORCA-70",
					name: "Barra de Chocolate 70% Cacao",
					quantity: 2,
					unitPrice: 5.5
				}
			]
		},
		quote: {
			subtotal: 11,
			shippingAmount: 0,
			taxAmount: 0,
			totalAmount: 11,
			currency: "USD",
			shippingLabel: "Retiro",
			...overrides
		},
		expiresAt: new Date("2026-08-13T02:00:00Z"),
		successUrl: "https://agroindustriatorca.com/checkout/success",
		cancelUrl: "https://agroindustriatorca.com/checkout/cancel",
		responseUrl:
			"https://agroindustriatorca.com/api/checkout/payphone/return"
	};
}

describe("payPhone checkout", () => {
	it("prepares an untaxed USD amount in cents", () => {
		const payload = createPayPhonePreparePayload(
			checkoutRequest(),
			"store-id"
		);

		expect(payload).toEqual(
			expect.objectContaining({
				amount: 1100,
				amountWithoutTax: 1100,
				amountWithTax: 0,
				tax: 0,
				clientTransactionId: "TORORDER-20260813010203-ABC123",
				currency: "USD",
				storeId: "store-id"
			})
		);
	});

	it("keeps the tax breakdown equal to the charged total", () => {
		const payload = createPayPhonePreparePayload(
			checkoutRequest({
				subtotal: 10,
				shippingAmount: 2,
				taxAmount: 1.5,
				totalAmount: 13.5
			}),
			"store-id"
		);

		expect(payload.amountWithTax).toBe(1000);
		expect(payload.amountWithoutTax).toBe(200);
		expect(payload.tax).toBe(150);
		expect(
			payload.amountWithTax + payload.amountWithoutTax + payload.tax
		).toBe(payload.amount);
	});

	it("accepts only an approved, matching confirmation", () => {
		const confirmation = {
			amount: 1100,
			clientTransactionId: "TORORDER-20260813010203-ABC123",
			statusCode: 3,
			transactionStatus: "Approved",
			transactionId: 12345,
			currency: "USD"
		};

		expect(() =>
			assertPayPhoneConfirmationMatches(confirmation, {
				reference: "TORORDER-20260813010203-ABC123",
				amountCents: 1100,
				currency: "USD"
			})
		).not.toThrow();
		expect(isPayPhonePaymentApproved(confirmation)).toBe(true);
		expect(isPayPhonePaymentCancelled(confirmation)).toBe(false);
	});

	it("rejects mismatched amount, currency, or reference data", () => {
		const confirmation = {
			amount: 1099,
			clientTransactionId: "WRONG",
			statusCode: 3,
			transactionStatus: "Approved",
			transactionId: "12345",
			currency: "EUR"
		};

		expect(() =>
			assertPayPhoneConfirmationMatches(confirmation, {
				reference: "TORORDER-20260813010203-ABC123",
				amountCents: 1100,
				currency: "USD"
			})
		).toThrow("reference mismatch");
	});

	it("recognizes provider cancellation separately from approval", () => {
		const confirmation = {
			amount: 1100,
			clientTransactionId: "TORORDER-20260813010203-ABC123",
			statusCode: 2,
			transactionStatus: "Canceled",
			transactionId: 12345,
			currency: "USD"
		};

		expect(isPayPhonePaymentApproved(confirmation)).toBe(false);
		expect(isPayPhonePaymentCancelled(confirmation)).toBe(true);
	});
});
