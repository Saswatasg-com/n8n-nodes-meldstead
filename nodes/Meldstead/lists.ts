import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodePropertyOptions,
} from 'n8n-workflow';
import { call, page, type Item } from './api';

/** A list you can search and scroll, for picking one project, task, doc, client or form. */
const search = (path: string, name: 'name' | 'title', extra: IDataObject = {}) =>
	async function (
		this: ILoadOptionsFunctions,
		filter?: string,
		paginationToken?: string,
	): Promise<INodeListSearchResult> {
		const qs: IDataObject = { ...extra, limit: 100 };
		if (filter) qs.search = filter;
		if (paginationToken) qs.cursor = paginationToken;
		const answer = await page(this, path, qs);
		return {
			results: answer.data.map((x) => ({
				name:
					name === 'title' && x.project_name
						? `${x[name] as string} (${x.project_name as string})`
						: (x[name] as string),
				value: x.id,
				url: x.url as string | undefined,
			})),
			paginationToken: answer.next_cursor ?? undefined,
		};
	};

export const listSearch = {
	searchProjects: search('/projects', 'name'),
	searchTasks: search('/tasks', 'title'),
	searchDocs: search('/docs', 'title'),
	searchClients: search('/clients', 'name'),
};

type Details = Item & {
	statuses: { name: string; value: string }[];
	priorities: { name: string; value: string }[];
	sections: { id: string; name: string }[];
	people: { id: string; name: string; email: string | null }[];
	fields: { name: string; type: string; read_only: boolean }[];
};

/** The project in question: the one picked, or the picked task's own. */
async function details(self: ILoadOptionsFunctions): Promise<Details | null> {
	const picked = (name: string) => {
		try {
			return self.getCurrentNodeParameter(name, { extractValue: true }) as string | undefined;
		} catch {
			return undefined;
		}
	};
	let project = self.getCurrentNodeParameter('operation') === 'create' ? picked('project') : '';
	if (!project) {
		const task = picked('task');
		if (task)
			project = (await call(self, 'GET', `/tasks/${encodeURIComponent(task)}`))
				.project_id as string;
	}
	return project
		? ((await call(self, 'GET', `/projects/${encodeURIComponent(project)}`)) as Details)
		: null;
}

const options = (pick: (d: Details) => INodePropertyOptions[]) =>
	async function (this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		const d = await details(this);
		return d ? pick(d) : [];
	};

export const loadOptions = {
	getStatuses: options((d) => d.statuses.map(({ name, value }) => ({ name, value }))),
	getPriorities: options((d) => d.priorities.map(({ name, value }) => ({ name, value }))),
	getSections: options((d) => d.sections.map(({ name, id }) => ({ name, value: id }))),
	getPeople: options((d) =>
		d.people.map(({ id, name, email }) => ({
			name: email ? `${name} (${email})` : name,
			value: id,
		})),
	),
	getColumns: options((d) =>
		d.fields.filter((f) => !f.read_only).map(({ name }) => ({ name, value: name })),
	),
	async getForms(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		const { data } = await page(this, '/forms', { limit: 100 });
		return data.map((f) => ({ name: f.title as string, value: f.id }));
	},
};
