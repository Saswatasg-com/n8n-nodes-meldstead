import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export type Context = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions;
export type Item = IDataObject & { id: string };
export type Page = { data: Item[]; has_more: boolean; next_cursor: string | null };

type Options = { body?: IDataObject; qs?: IDataObject; item?: number; allow?: number[] };
type Answer = { statusCode: number; body: IDataObject };

/** One request. Meldstead's own error sentence becomes n8n's, because it says what to change. */
async function request(
	self: Context,
	method: IHttpRequestMethods,
	path: string,
	{ body, qs, item, allow = [] }: Options = {},
): Promise<Answer> {
	const { baseUrl } = await self.getCredentials<{ baseUrl: string }>('meldsteadApi');
	const answer = (await self.helpers.httpRequestWithAuthentication.call(self, 'meldsteadApi', {
		method,
		url: `${baseUrl.replace(/\/$/, '')}/api/v1${path}`,
		qs,
		body,
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as Answer;
	if (answer.statusCode < 400 || allow.includes(answer.statusCode)) return answer;
	const error = (answer.body?.error ?? {}) as { message?: string; request_id?: string };
	throw new NodeApiError(self.getNode(), answer.body as JsonObject, {
		message: error.message ?? `Meldstead answered with an error (${answer.statusCode})`,
		description: error.request_id ? `Request ${error.request_id}` : undefined,
		httpCode: String(answer.statusCode),
		itemIndex: item,
	});
}

export async function call(
	self: Context,
	method: IHttpRequestMethods,
	path: string,
	options?: Options,
): Promise<Item> {
	return (await request(self, method, path, options)).body.data as Item;
}

/** The status alone, for asking whether something is still there. */
export async function find(self: Context, path: string): Promise<Item | null> {
	const { statusCode, body } = await request(self, 'GET', path, { allow: [404] });
	return statusCode === 404 ? null : (body.data as Item);
}

export async function remove(self: Context, path: string): Promise<void> {
	await request(self, 'DELETE', path, { allow: [404] });
}

export async function page(self: Context, path: string, qs: IDataObject): Promise<Page> {
	return (await request(self, 'GET', path, { qs })).body as unknown as Page;
}

/** Up to `limit` items, or every one of them. */
export async function list(
	self: Context,
	path: string,
	filters: IDataObject,
	limit = Infinity,
	item?: number,
): Promise<Item[]> {
	const items: Item[] = [];
	let cursor: string | null = null;
	do {
		const qs: IDataObject = { ...filters, limit: Math.min(100, limit - items.length) };
		if (cursor) qs.cursor = cursor;
		const answer = (await request(self, 'GET', path, { qs, item })).body as unknown as Page;
		items.push(...answer.data);
		cursor = answer.next_cursor;
	} while (cursor && items.length < limit);
	return items;
}

/** A date box gives a moment and an expression may give a date object. Meldstead keeps the day. */
export const dayOf = (value: unknown): string =>
	(value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/** Leaves out what wasn't filled in, so an empty box never wipes anything. */
export function filled(values: IDataObject): IDataObject {
	const out: IDataObject = {};
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined || value === null || value === '') continue;
		out[key] = ['due_date', 'start_date', 'deadline', 'day', 'due_from', 'due_to'].includes(key)
			? dayOf(value)
			: value;
	}
	return out;
}
