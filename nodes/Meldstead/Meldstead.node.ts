import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes } from 'n8n-workflow';
import { call, filled, list, type Item } from './api';
import { listSearch, loadOptions } from './lists';
import { properties } from './properties';

const PATHS: Record<string, string> = {
	client: '/clients',
	comment: '/comments',
	doc: '/docs',
	formAnswer: '/form-answers',
	invoice: '/invoices',
	project: '/projects',
	signoff: '/signoffs',
	task: '/tasks',
};

/** A picker inside "Filters" or "Additional Fields" arrives whole; the API wants its ID. */
function fields(self: IExecuteFunctions, name: string, i: number): IDataObject {
	const values = { ...(self.getNodeParameter(name, i, {}) as IDataObject) };
	for (const key of ['project', 'task', 'client']) {
		if (!(key in values)) continue;
		values[`${key}_id`] = self.getNodeParameter(`${name}.${key}`, i, '', {
			extractValue: true,
		}) as string;
		delete values[key];
	}
	const columns = (values.columns as { column?: { name: string; value: string }[] } | undefined)
		?.column;
	delete values.columns;
	const out = filled(values);
	if (columns?.length)
		out.fields = Object.fromEntries(columns.filter((c) => c.name).map((c) => [c.name, c.value]));
	return out;
}

async function run(self: IExecuteFunctions, i: number): Promise<Item | Item[]> {
	const resource = self.getNodeParameter('resource', i) as string;
	const operation = self.getNodeParameter('operation', i) as string;
	const base = PATHS[resource];
	const value = (name: string) => self.getNodeParameter(name, i) as string;
	const id = (name: string) =>
		encodeURIComponent(
			(self.getNodeParameter(name, i, '', { extractValue: true }) as string).trim(),
		);

	if (operation === 'getAll') {
		const limit = self.getNodeParameter('returnAll', i)
			? Infinity
			: (self.getNodeParameter('limit', i) as number);
		return await list(self, base, fields(self, 'filters', i), limit, i);
	}
	if (operation === 'get')
		return await call(
			self,
			'GET',
			`${base}/${id(resource === 'invoice' ? 'invoiceId' : resource)}`,
			{
				item: i,
			},
		);

	const more = fields(self, operation === 'update' ? 'updateFields' : 'additionalFields', i);
	const send = async (method: 'POST' | 'PATCH', path: string, body: IDataObject) =>
		await call(self, method, path, { body: { ...more, ...body }, item: i });

	switch (`${resource}.${operation}`) {
		case 'task.create':
			return await send('POST', base, { project_id: id('project'), title: value('title') });
		case 'task.logTime':
			return await send('POST', `${base}/${id('task')}/time`, {
				minutes: self.getNodeParameter('minutes', i) as number,
			});
		case 'comment.create':
			return await send('POST', `/tasks/${id('task')}/comments`, { text: value('text') });
		case 'doc.create':
			return await send(
				'POST',
				base,
				filled({ project_id: id('project'), title: value('title'), markdown: value('markdown') }),
			);
		case 'doc.update': {
			const mode = value('mode');
			return await send('PATCH', `${base}/${id('doc')}`, {
				mode,
				markdown: value('markdown'),
				...(mode === 'replace_section' ? { section: value('section') } : {}),
			});
		}
		case 'project.create':
		case 'client.create':
			return await send('POST', base, { name: value('name') });
		case 'client.addContact':
			return await send('POST', `${base}/${id('client')}/contacts`, { name: value('name') });
		default:
			return await send('PATCH', `${base}/${id(resource)}`, {});
	}
}

export class Meldstead implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Meldstead',
		name: 'meldstead',
		icon: { light: 'file:../../icons/meldstead.svg', dark: 'file:../../icons/meldstead.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Work with projects, tasks, comments, docs and clients in Meldstead',
		defaults: { name: 'Meldstead' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'meldsteadApi', required: true }],
		properties,
	};

	methods = { listSearch, loadOptions };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < this.getInputData().length; i++) {
			try {
				const answer = await run(this, i);
				for (const json of Array.isArray(answer) ? answer : [answer])
					out.push({ json, pairedItem: { item: i } });
			} catch (error) {
				// An error from Meldstead passes through this unchanged.
				if (!this.continueOnFail())
					throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
				out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
			}
		}
		return [out];
	}
}
