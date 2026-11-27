import { appConfig } from "../config/env.js";

export interface QuoteProductInput {
	id: string;
	name: string;
	price: number;
	quantity: number;
	trackInventory: boolean;
	inventoryQuantity: number;
	allowBackorder: boolean;
}

export interface QuoteCustomerInput {
	city: string;
	country: string;
	province?: string;
	postalCode?: string;
	deliveryMethod: "delivery" | "pickup";
}

export interface CalculatedQuote {
	subtotal: number;
	shippingAmount: number;
	taxAmount: number;
	totalAmount: number;
	currency: string;
	shippingLabel: string;
	taxLabel: string;
}

function roundCurrency(value: number): number {
	return Number(value.toFixed(2));
}

function getShippingAmount(customer: QuoteCustomerInput, subtotal: number): number {
	if (customer.deliveryMethod === "pickup") return 0;

	if (
		appConfig.freeShippingThreshold > 0
		&& subtotal >= appConfig.freeShippingThreshold
	) {
		return 0;
	}

	const normalizedCity = customer.city.trim().toLowerCase();
	const isLocalCity = appConfig.localDeliveryCities.includes(normalizedCity);
	const isDomestic
		= customer.country.trim().toUpperCase() === appConfig.storeCountry;

	if (!isDomestic) return appConfig.internationalDeliveryRate;
	if (isLocalCity) return appConfig.localDeliveryRate;
	return appConfig.nationalDeliveryRate;
}

export function calculateQuote(
	products: QuoteProductInput[],
	customer: QuoteCustomerInput
): CalculatedQuote {
	let subtotal = 0;

	for (const product of products) {
		if (
			product.trackInventory
			&& !product.allowBackorder
			&& product.quantity > product.inventoryQuantity
		) {
			throw new Error(`Insufficient inventory for ${product.name}`);
		}

		subtotal += product.price * product.quantity;
	}

	const roundedSubtotal = roundCurrency(subtotal);
	const shippingAmount = roundCurrency(
		getShippingAmount(customer, roundedSubtotal)
	);
	const taxableBase = appConfig.taxShipping
		? roundedSubtotal + shippingAmount
		: roundedSubtotal;
	const taxAmount = roundCurrency(taxableBase * appConfig.defaultTaxRate);

	return {
		subtotal: roundedSubtotal,
		shippingAmount,
		taxAmount,
		totalAmount: roundCurrency(roundedSubtotal + shippingAmount + taxAmount),
		currency: appConfig.storeCurrency,
		shippingLabel:
			customer.deliveryMethod === "pickup"
				? "Pickup"
				: shippingAmount === 0
					? "Free shipping"
					: "Shipping",
		taxLabel: "Estimated tax"
	};
}
