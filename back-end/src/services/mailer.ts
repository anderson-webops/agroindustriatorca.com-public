import nodemailer from "nodemailer";
import { appConfig } from "../config/env.js";

interface ContactNotificationInput {
	reference: string;
	name: string;
	email: string;
	subject: string;
	message: string;
}

interface OrderNotificationInput {
	reference: string;
	customer: {
		name: string;
		email: string;
		phone: string;
		city: string;
		address?: string;
		deliveryMethod: "delivery" | "pickup";
	};
	items: Array<{
		name: string;
		quantity: number;
		unitPrice: number;
		lineTotal: number;
	}>;
	subtotal: number;
	note?: string;
}

function createTransport() {
	const { host, port, secure, user, pass } = appConfig.smtp;
	if (!host) return null;
	const timeoutMs = appConfig.outboundHttp.timeoutMs;

	return nodemailer.createTransport({
		host,
		port,
		secure,
		auth: user && pass ? { user, pass } : undefined,
		connectionTimeout: timeoutMs,
		greetingTimeout: timeoutMs,
		socketTimeout: Math.min(timeoutMs * 2, 60_000)
	});
}

async function sendMail(options: {
	subject: string;
	text: string;
	replyTo?: string;
	to?: string;
}): Promise<boolean> {
	const transport = createTransport();
	const from = appConfig.smtp.from;
	const to = options.to || appConfig.smtp.notificationEmail;

	if (!transport || !from || !to) {
		return false;
	}

	await transport.sendMail({
		from,
		to,
		replyTo: options.replyTo,
		subject: options.subject,
		text: options.text
	});

	return true;
}

export async function sendContactNotification(
	input: ContactNotificationInput
): Promise<boolean> {
	return sendMail({
		subject: `[Torca] New contact message ${input.reference}`,
		replyTo: input.email,
		text: [
			`Reference: ${input.reference}`,
			`Name: ${input.name}`,
			`Email: ${input.email}`,
			`Subject: ${input.subject || "Website contact"}`,
			"",
			input.message
		].join("\n")
	});
}

export async function sendContactAutoReply(input: {
	reference: string;
	name: string;
	email: string;
}): Promise<boolean> {
	if (!appConfig.contactAutoReplyEnabled) {
		return false;
	}

	return sendMail({
		to: input.email,
		subject: `We received your Torca message (${input.reference})`,
		text: [
			`Hello ${input.name},`,
			"",
			"Thank you for contacting Agroindustria Torca.",
			`Your message reference is ${input.reference}.`,
			"We'll get back to you as soon as possible."
		].join("\n")
	});
}

export async function sendOrderNotification(
	input: OrderNotificationInput
): Promise<boolean> {
	const itemLines = input.items.map(item =>
		`- ${item.name}: ${item.quantity} x $${item.unitPrice.toFixed(2)} = $${item.lineTotal.toFixed(2)}`
	);

	return sendMail({
		subject: `[Torca] New order request ${input.reference}`,
		replyTo: input.customer.email,
		text: [
			`Reference: ${input.reference}`,
			`Customer: ${input.customer.name}`,
			`Email: ${input.customer.email}`,
			`Phone: ${input.customer.phone}`,
			`City: ${input.customer.city}`,
			`Fulfillment: ${input.customer.deliveryMethod}`,
			`Address: ${input.customer.address || "Not provided"}`,
			"",
			"Items:",
			...itemLines,
			"",
			`Subtotal: $${input.subtotal.toFixed(2)}`,
			`Note: ${input.note || "None"}`
		].join("\n")
	});
}

export async function sendAccountVerificationEmail(input: {
	name: string;
	email: string;
	verificationUrl: string;
}): Promise<boolean> {
	return sendMail({
		to: input.email,
		subject: "Verify your Torca account email",
		text: [
			`Hello ${input.name},`,
			"",
			"Please verify your Torca account email address by opening this link:",
			input.verificationUrl,
			"",
			"If you did not create this account, you can ignore this message."
		].join("\n")
	});
}

export async function sendPasswordResetEmail(input: {
	name: string;
	email: string;
	resetUrl: string;
}): Promise<boolean> {
	return sendMail({
		to: input.email,
		subject: "Reset your Torca account password",
		text: [
			`Hello ${input.name},`,
			"",
			"Use the link below to reset your Torca account password:",
			input.resetUrl,
			"",
			"If you did not request a password reset, you can ignore this message."
		].join("\n")
	});
}
