import type { PaymentCheckoutRequest, PaymentCheckoutSession } from "./payments.js";
import Stripe from "stripe";
import { appConfig } from "../config/env.js";

let stripeClient: Stripe | null | undefined;

export function isStripeConfigured(): boolean {
	return Boolean(
		appConfig.stripe.secretKey
		&& appConfig.stripe.webhookSecret
	);
}

export function isCheckoutPaymentConfirmed(
	eventType: string,
	paymentStatus: string | null | undefined
): boolean {
	if (eventType === "checkout.session.async_payment_succeeded") {
		return true;
	}

	return eventType === "checkout.session.completed"
		&& (
			paymentStatus === "paid"
			|| paymentStatus === "no_payment_required"
		);
}

export function getStripeClient(): Stripe | null {
	if (!appConfig.stripe.secretKey) return null;
	if (stripeClient !== undefined) return stripeClient;

	stripeClient = new Stripe(appConfig.stripe.secretKey, {
		apiVersion: "2026-11-18.endive",
		maxNetworkRetries: 0,
		timeout: appConfig.outboundHttp.timeoutMs
	});

	return stripeClient;
}

export async function createStripeCheckout(
	request: PaymentCheckoutRequest
): Promise<PaymentCheckoutSession> {
	const stripe = getStripeClient();
	if (!stripe) throw new Error("Stripe is not configured");

	const { order, quote } = request;
	const checkoutSession = await stripe.checkout.sessions.create({
		mode: "payment",
		expires_at: Math.floor(request.expiresAt.getTime() / 1000),
		success_url: request.successUrl,
		cancel_url: request.cancelUrl,
		customer_email: order.customer.email,
		client_reference_id: order.reference,
		payment_intent_data: {
			metadata: {
				orderReference: order.reference
			}
		},
		metadata: {
			orderId: order.id,
			orderReference: order.reference,
			deliveryMethod: order.customer.deliveryMethod
		},
		line_items: order.items.map(item => ({
			quantity: item.quantity,
			price_data: {
				currency: quote.currency.toLowerCase(),
				unit_amount: Math.round(item.unitPrice * 100),
				product_data: {
					name: item.name,
					metadata: {
						productId: item.productId,
						sku: item.sku
					}
				}
			}
		})),
		shipping_address_collection:
			order.customer.deliveryMethod === "delivery"
				? {
						allowed_countries:
							appConfig.stripe.allowedShippingCountries as any
					}
				: undefined,
		phone_number_collection: {
			enabled: true
		},
		shipping_options:
			order.customer.deliveryMethod === "delivery"
				? [
						{
							shipping_rate_data: {
								type: "fixed_amount",
								fixed_amount: {
									amount: Math.round(quote.shippingAmount * 100),
									currency: quote.currency.toLowerCase()
								},
								display_name: quote.shippingLabel
							}
						}
					]
				: undefined,
		automatic_tax: appConfig.stripe.automaticTax
			? { enabled: true }
			: undefined
	});

	if (!checkoutSession.url) {
		throw new Error("Stripe did not return a checkout URL");
	}

	return {
		provider: "stripe",
		sessionId: checkoutSession.id,
		checkoutUrl: checkoutSession.url
	};
}

export async function getStripeCheckoutStatus(
	sessionId: string
): Promise<string | null> {
	const stripe = getStripeClient();
	if (!stripe) return null;

	const session = await stripe.checkout.sessions.retrieve(sessionId);
	return session.payment_status;
}
