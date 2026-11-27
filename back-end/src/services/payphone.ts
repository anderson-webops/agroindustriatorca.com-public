import type { PaymentCheckoutRequest, PaymentCheckoutSession } from "./payments.js";
import { z } from "zod";
import { appConfig } from "../config/env.js";
import { fetchJson } from "./outboundHttp.js";

const payPhonePrepareUrl
	= "https://pay.payphonetodoesposible.com/api/button/Prepare";
const payPhoneConfirmUrl
	= "https://pay.payphonetodoesposible.com/api/button/V2/Confirm";
const payPhoneHostedPaymentHost = "pay.payphonetodoesposible.com";

const prepareResponseSchema = z.object({
	paymentId: z.union([
		z.string().trim().min(1).max(255),
		z.number().int().positive()
	]),
	payWithPayPhone: z.string().url().optional(),
	payWithCard: z.string().url().optional()
});

const confirmationResponseSchema = z.object({
	amount: z.number().int().nonnegative(),
	clientTransactionId: z.string().trim().min(1).max(255),
	statusCode: z.number().int(),
	transactionStatus: z.string().trim().min(1).max(80),
	transactionId: z.union([
		z.string().trim().min(1).max(255),
		z.number().int().positive()
	]),
	currency: z.string().trim().length(3),
	reference: z.string().optional()
});

export type PayPhoneConfirmation = z.infer<typeof confirmationResponseSchema>;

export interface PayPhonePreparePayload {
	amount: number;
	amountWithoutTax: number;
	amountWithTax: number;
	tax: number;
	service: number;
	tip: number;
	clientTransactionId: string;
	reference: string;
	storeId: string;
	currency: string;
	responseUrl: string;
	cancellationUrl: string;
	timeZone: number;
}

function toCents(value: number): number {
	if (!Number.isFinite(value) || value < 0) {
		throw new Error("Payment amounts must be finite non-negative numbers");
	}
	return Math.round(value * 100);
}

function validateHostedPaymentUrl(value: string): string {
	const url = new URL(value);
	if (
		url.protocol !== "https:"
		|| url.hostname !== payPhoneHostedPaymentHost
		|| url.username
		|| url.password
	) {
		throw new Error("PayPhone returned an unexpected checkout URL");
	}
	return url.toString();
}

export function createPayPhonePreparePayload(
	request: PaymentCheckoutRequest,
	storeId: string
): PayPhonePreparePayload {
	const amount = toCents(request.quote.totalAmount);
	const tax = toCents(request.quote.taxAmount);
	const subtotal = toCents(request.quote.subtotal);
	const shipping = toCents(request.quote.shippingAmount);

	let amountWithTax = 0;
	let amountWithoutTax = amount;
	if (tax > 0) {
		amountWithTax = subtotal + (appConfig.taxShipping ? shipping : 0);
		amountWithoutTax = appConfig.taxShipping ? 0 : shipping;
		const roundingDelta = amount - (amountWithTax + amountWithoutTax + tax);
		amountWithoutTax += roundingDelta;
	}

	if (amountWithoutTax < 0 || amountWithTax < 0) {
		throw new Error("PayPhone tax components do not match the order total");
	}

	return {
		amount,
		amountWithoutTax,
		amountWithTax,
		tax,
		service: 0,
		tip: 0,
		clientTransactionId: request.order.reference,
		reference: `Torca ${request.order.reference}`,
		storeId,
		currency: request.quote.currency.toUpperCase(),
		responseUrl: request.responseUrl,
		cancellationUrl: request.cancelUrl,
		timeZone: -5
	};
}

export function isPayPhoneConfigured(): boolean {
	return Boolean(appConfig.payPhone.token && appConfig.payPhone.storeId);
}

export async function createPayPhoneCheckout(
	request: PaymentCheckoutRequest
): Promise<PaymentCheckoutSession> {
	const { token, storeId, checkoutMethod } = appConfig.payPhone;
	if (!token || !storeId) {
		throw new Error("PayPhone is not configured");
	}

	const response = await fetchJson(
		payPhonePrepareUrl,
		prepareResponseSchema,
		{
			method: "POST",
			headers: {
				"Authorization": `Bearer ${token}`,
				"Content-Type": "application/json"
			},
			body: JSON.stringify(createPayPhonePreparePayload(request, storeId))
		}
	);
	const checkoutUrl = checkoutMethod === "payphone"
		? response.payWithPayPhone
		: response.payWithCard;
	if (!checkoutUrl) {
		throw new Error(
			`PayPhone did not return the configured ${checkoutMethod} checkout URL`
		);
	}

	return {
		provider: "payphone",
		sessionId: String(response.paymentId),
		checkoutUrl: validateHostedPaymentUrl(checkoutUrl)
	};
}

export async function confirmPayPhonePayment(
	id: number,
	clientTransactionId: string
): Promise<PayPhoneConfirmation> {
	const token = appConfig.payPhone.token;
	if (!token) throw new Error("PayPhone is not configured");

	return fetchJson(payPhoneConfirmUrl, confirmationResponseSchema, {
		method: "POST",
		headers: {
			"Authorization": `Bearer ${token}`,
			"Content-Type": "application/json"
		},
		body: JSON.stringify({
			id,
			clientTxId: clientTransactionId
		})
	});
}

export function assertPayPhoneConfirmationMatches(
	confirmation: PayPhoneConfirmation,
	expected: {
		reference: string;
		amountCents: number;
		currency: string;
	}
): void {
	if (confirmation.clientTransactionId !== expected.reference) {
		throw new Error("PayPhone confirmation reference mismatch");
	}
	if (confirmation.amount !== expected.amountCents) {
		throw new Error("PayPhone confirmation amount mismatch");
	}
	if (confirmation.currency.toUpperCase() !== expected.currency.toUpperCase()) {
		throw new Error("PayPhone confirmation currency mismatch");
	}
}

export function isPayPhonePaymentApproved(
	confirmation: PayPhoneConfirmation
): boolean {
	return confirmation.statusCode === 3
		&& confirmation.transactionStatus.toLowerCase() === "approved";
}

export function isPayPhonePaymentCancelled(
	confirmation: PayPhoneConfirmation
): boolean {
	return confirmation.statusCode === 2
		|| confirmation.transactionStatus.toLowerCase() === "cancelled"
		|| confirmation.transactionStatus.toLowerCase() === "canceled";
}
