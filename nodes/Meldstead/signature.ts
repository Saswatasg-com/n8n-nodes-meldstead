import { createHmac, timingSafeEqual } from 'crypto';

/** Whether Meldstead really sent this (Standard Webhooks), in the last five minutes. */
export function isGenuine(
	secret: string,
	headers: Record<string, unknown>,
	body: Buffer | string,
	now = Date.now(),
): boolean {
	const id = String(headers['webhook-id'] ?? '');
	const sent = Number(headers['webhook-timestamp']);
	if (!id || !Number.isFinite(sent) || Math.abs(now / 1000 - sent) > 300) return false;
	const expected = createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64'))
		.update(`${id}.${sent}.`)
		.update(body)
		.digest();
	return String(headers['webhook-signature'] ?? '')
		.split(' ')
		.some((s) => {
			const given = Buffer.from(s.replace(/^v1,/, ''), 'base64');
			return given.length === expected.length && timingSafeEqual(given, expected);
		});
}
