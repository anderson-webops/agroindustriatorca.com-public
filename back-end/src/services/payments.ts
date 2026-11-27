import { appConfig } from "../config/env.js";
import {
	createPayPhoneCheckout,
	isPayPhoneConfigured
} from "./payphone.js";
import {
	createStripeCheckout,
	getStripeCheckoutStatus,
	isStripeConfigured
} from "./stripe.js";

export type PaymentProviderId = "none" | "stripe" | "payphone";

export interface PaymentCheckoutRequest {
	order: {
		id: string;
		reference: string;
		customer: {
			email: string;
			phone: string;
			deliveryMethod: "delivery" | "pickup";
		};
		items: Array<{
			productId: string;
			sku: string;
			name: string;
			quantity: number;
			unitPrice: number;
		}>;
	};
	quote: {
		subtotal: number;
		shippingAmount: number;
		taxAmount: number;
		totalAmount: number;
		currency: string;
		shippingLabel: string;
	};
	expiresAt: Date;
	successUrl: string;
	cancelUrl: string;
	responseUrl: string;
}

export interface PaymentCheckoutSession {
	provider: Exclude<PaymentProviderId, "none">;
	sessionId: string;
	checkoutUrl: string;
}

export function isCheckoutPaymentProviderConfigured(): boolean {
	if (appConfig.paymentProvider === "stripe") return isStripeConfigured();
	if (appConfig.paymentProvider === "payphone") return isPayPhoneConfigured();
	return false;
}

export function getCheckoutShippingCountries(): string[] {
	return appConfig.paymentProvider === "stripe"
		? appConfig.stripe.allowedShippingCountries
		: [appConfig.storeCountry];
}

export async function createPaymentCheckout(
	request: PaymentCheckoutRequest
): Promise<PaymentCheckoutSession> {
	if (appConfig.paymentProvider === "stripe") {
		return createStripeCheckout(request);
	}
	if (appConfig.paymentProvider === "payphone") {
		return createPayPhoneCheckout(request);
	}

	throw new Error("No hosted payment provider is selected");
}

export async function getPaymentProviderStatus(
	provider: string,
	sessionId: string
): Promise<string | null> {
	if (provider === "stripe") {
		return getStripeCheckoutStatus(sessionId);
	}

	return null;
}
