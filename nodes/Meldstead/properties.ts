import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';

const show = (resource: string, ...operation: string[]) => ({
	show: { resource: [resource], ...(operation.length ? { operation } : {}) },
});

/** Pick from a list, or give an ID. */
export const picker = (
	name: 'project' | 'task' | 'doc' | 'client',
	more: Partial<INodeProperties> = {},
): INodeProperties => {
	const title = name[0].toUpperCase() + name.slice(1);
	return {
		displayName: title,
		name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		description: `The ${name} to use`,
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: `search${title}s`, searchable: true },
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. 6f1c2b9e-0000-4000-8000-000000000001',
			},
		],
		...more,
	};
};

const operations = (
	resource: string,
	options: INodePropertyOptions[],
	fallback: string,
): INodeProperties => ({
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: show(resource),
	options,
	default: fallback,
});

const op = (name: string, value: string, action: string, description?: string) => ({
	name,
	value,
	action,
	description: description ?? action,
});

const text = (
	displayName: string,
	name: string,
	more: Partial<INodeProperties> = {},
): INodeProperties => ({ displayName, name, type: 'string', default: '', ...more });

const long = (displayName: string, name: string, more: Partial<INodeProperties> = {}) =>
	text(displayName, name, { typeOptions: { rows: 4 }, ...more });

const day = (displayName: string, name: string, description: string): INodeProperties => ({
	displayName,
	name,
	type: 'dateTime',
	default: '',
	description,
});

const loaded = (displayName: string, name: string, loadOptionsMethod: string): INodeProperties => ({
	displayName: `${displayName} Name or ID`,
	name,
	type: 'options',
	typeOptions: { loadOptionsMethod },
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
});

const flag = (displayName: string, name: string, description: string): INodeProperties => ({
	displayName,
	name,
	type: 'boolean',
	default: false,
	description,
});

const byName = (a: INodeProperties, b: INodeProperties) =>
	a.displayName.localeCompare(b.displayName, 'en');

const collection = (
	displayName: string,
	name: string,
	resource: string,
	operation: string,
	options: INodeProperties[],
): INodeProperties => ({
	displayName,
	name,
	type: 'collection',
	placeholder: name === 'filters' ? 'Add Filter' : 'Add Field',
	default: {},
	displayOptions: show(resource, operation),
	options: [...options].sort(byName),
});

/** Every "Get Many" has these two. */
const howMany = (resource: string): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: show(resource, 'getAll'),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: [resource], operation: ['getAll'], returnAll: [false] } },
	},
];

const inProject = picker('project', { required: false, description: 'Only from this project' });
const forClient = picker('client', { required: false, description: 'Only for this client' });
const SEARCH = text('Search', 'search', { description: 'Words the name has to contain' });

const taskFields: INodeProperties[] = [
	loaded('Assignee', 'assignee', 'getPeople'),
	flag('Billable', 'billable', 'Whether its time can be billed'),
	{
		displayName: 'Custom Columns',
		name: 'columns',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Column',
		default: {},
		options: [
			{
				displayName: 'Column',
				name: 'column',
				values: [
					loaded('Column', 'name', 'getColumns'),
					text('Value', 'value', {
						description:
							'As you would type it in Meldstead. Put | between several choices or people. Durations are in minutes.',
					}),
				],
			},
		],
	},
	long('Description', 'description'),
	day('Due Date', 'due_date', 'Only the day is used'),
	text('Due Time', 'due_time', {
		placeholder: 'e.g. 16:00',
		description: '24-hour. Needs a due date.',
	}),
	{
		displayName: 'Estimate in Hours',
		name: 'estimate_hours',
		type: 'number',
		typeOptions: { minValue: 0, numberPrecision: 2 },
		default: 0,
	},
	flag('Finished', 'done', 'Whether the task is finished. Use this or Status, not both.'),
	flag('Milestone', 'milestone', 'Whether it marks one date in the project'),
	loaded('Priority', 'priority', 'getPriorities'),
	loaded('Section', 'section', 'getSections'),
	day('Start Date', 'start_date', 'Only the day is used'),
	loaded('Status', 'status', 'getStatuses'),
	{
		displayName: 'What Clients See',
		name: 'client_visibility',
		type: 'options',
		default: 'hidden',
		description: "Whether the task shows on the project's client page",
		options: [
			{ name: 'Can See It', value: 'shown' },
			{ name: 'Hidden', value: 'hidden' },
			{ name: 'Waiting on Them', value: 'waiting' },
		],
	},
];

const projectFields = [
	long('Brief', 'description'),
	picker('client', { required: false, description: 'Who the project is for' }),
	day('Deadline', 'deadline', 'Only the day is used'),
];

const clientFields = [
	text('Currency', 'currency', {
		placeholder: 'e.g. USD',
		description: 'A three-letter code',
	}),
	long('Notes', 'notes'),
];

const contactFields = [
	text('Company', 'company'),
	text('Email', 'email', { placeholder: 'e.g. nathan@example.com' }),
	text('Phone', 'phone'),
	text('Role', 'role'),
];

export const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Client', value: 'client' },
			{ name: 'Comment', value: 'comment' },
			{ name: 'Doc', value: 'doc' },
			{ name: 'Form Answer', value: 'formAnswer' },
			{ name: 'Invoice', value: 'invoice' },
			{ name: 'Project', value: 'project' },
			{ name: 'Sign-Off', value: 'signoff' },
			{ name: 'Task', value: 'task' },
		],
		default: 'task',
	},

	// ---------- tasks ----------
	operations(
		'task',
		[
			op('Create', 'create', 'Create a task'),
			op('Get', 'get', 'Get a task'),
			op('Get Many', 'getAll', 'Get many tasks'),
			op('Log Time', 'logTime', 'Log time on a task', 'Add time already spent on a task'),
			op('Update', 'update', 'Update a task'),
		],
		'create',
	),
	picker('project', { displayOptions: show('task', 'create') }),
	picker('task', { displayOptions: show('task', 'get', 'logTime', 'update') }),
	text('Title', 'title', { required: true, displayOptions: show('task', 'create') }),
	{
		displayName: 'Minutes',
		name: 'minutes',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 1440 },
		required: true,
		default: 30,
		displayOptions: show('task', 'logTime'),
	},
	collection('Additional Fields', 'additionalFields', 'task', 'logTime', [
		day('Day', 'day', 'The day it was spent. Leave empty for today.'),
	]),
	collection('Additional Fields', 'additionalFields', 'task', 'create', [
		...taskFields,
		text('Parent Task ID', 'parent_task_id', { description: 'Makes this a subtask of that one' }),
	]),
	collection('Update Fields', 'updateFields', 'task', 'update', [
		...taskFields,
		text('Title', 'title'),
	]),
	...howMany('task'),
	collection('Filters', 'filters', 'task', 'getAll', [
		text('Assignee', 'assignee', { description: 'A name, an email, an ID, "me" or "none"' }),
		day('Due From', 'due_from', 'Due on this day or later'),
		day('Due To', 'due_to', 'Due on this day or earlier'),
		flag('Finished', 'done', 'Whether to get finished tasks, or open ones'),
		inProject,
		SEARCH,
		{
			displayName: 'Sort By',
			name: 'sort',
			type: 'options',
			default: 'created_at',
			description: 'Newest first',
			options: [
				{ name: 'Changed', value: 'updated_at' },
				{ name: 'Created', value: 'created_at' },
				{ name: 'Finished', value: 'completed_at' },
			],
		},
		text('Status', 'status', { description: "A status's name" }),
	]),

	// ---------- projects ----------
	operations(
		'project',
		[
			op('Create', 'create', 'Create a project'),
			op(
				'Get',
				'get',
				'Get a project',
				'Get a project with its statuses, sections, people and columns',
			),
			op('Get Many', 'getAll', 'Get many projects'),
			op('Update', 'update', 'Update a project'),
		],
		'getAll',
	),
	picker('project', { displayOptions: show('project', 'get', 'update') }),
	text('Name', 'name', { required: true, displayOptions: show('project', 'create') }),
	collection('Additional Fields', 'additionalFields', 'project', 'create', projectFields),
	collection('Update Fields', 'updateFields', 'project', 'update', [
		...projectFields,
		flag('Archived', 'archived', 'Whether the project is archived'),
		text('Name', 'name'),
	]),
	...howMany('project'),
	collection('Filters', 'filters', 'project', 'getAll', [
		flag('Archived', 'archived', 'Whether to get archived projects, or current ones'),
		forClient,
		SEARCH,
	]),

	// ---------- comments ----------
	operations(
		'comment',
		[
			op('Create', 'create', 'Create a comment', 'Add a comment to a task'),
			op('Get Many', 'getAll', 'Get many comments'),
		],
		'create',
	),
	picker('task', { displayOptions: show('comment', 'create') }),
	long('Comment', 'text', {
		required: true,
		description: 'Write @Name to mention someone on the project',
		displayOptions: show('comment', 'create'),
	}),
	collection('Additional Fields', 'additionalFields', 'comment', 'create', [
		flag('Hide From Clients', 'team_only', 'Whether only the team sees it'),
		text('Reply To ID', 'reply_to', { description: 'The comment this one answers' }),
	]),
	...howMany('comment'),
	collection('Filters', 'filters', 'comment', 'getAll', [
		inProject,
		picker('task', { required: false, description: 'Only on this task' }),
	]),

	// ---------- docs ----------
	operations(
		'doc',
		[
			op('Create', 'create', 'Create a doc'),
			op('Get', 'get', 'Get a doc', 'Get a doc with its text'),
			op('Get Many', 'getAll', 'Get many docs'),
			op('Update', 'update', 'Update a doc', 'Add to a doc, or replace its text'),
		],
		'create',
	),
	picker('project', { displayOptions: show('doc', 'create') }),
	picker('doc', { displayOptions: show('doc', 'get', 'update') }),
	text('Title', 'title', { required: true, displayOptions: show('doc', 'create') }),
	{
		displayName: 'What to Do With the Text',
		name: 'mode',
		type: 'options',
		default: 'append',
		displayOptions: show('doc', 'update'),
		options: [
			{ name: 'Add to the End', value: 'append' },
			{ name: 'Replace Everything', value: 'replace' },
			{ name: 'Replace One Section', value: 'replace_section' },
		],
	},
	text('Section Heading', 'section', {
		required: true,
		description: 'The heading of the section to replace',
		displayOptions: {
			show: { resource: ['doc'], operation: ['update'], mode: ['replace_section'] },
		},
	}),
	long('Text', 'markdown', {
		description: 'Markdown works: # for a heading, - for a list',
		displayOptions: show('doc', 'create', 'update'),
	}),
	...howMany('doc'),
	collection('Filters', 'filters', 'doc', 'getAll', [inProject, SEARCH]),

	// ---------- clients ----------
	operations(
		'client',
		[
			op('Add Contact', 'addContact', 'Add a contact to a client'),
			op('Create', 'create', 'Create a client'),
			op('Get', 'get', 'Get a client'),
			op('Get Many', 'getAll', 'Get many clients'),
			op('Update', 'update', 'Update a client'),
		],
		'create',
	),
	picker('client', { displayOptions: show('client', 'addContact', 'get', 'update') }),
	text('Name', 'name', { required: true, displayOptions: show('client', 'create', 'addContact') }),
	collection('Additional Fields', 'additionalFields', 'client', 'create', clientFields),
	collection('Additional Fields', 'additionalFields', 'client', 'addContact', contactFields),
	collection('Update Fields', 'updateFields', 'client', 'update', [
		...clientFields,
		flag('Archived', 'archived', 'Whether the client is archived'),
		text('Name', 'name'),
	]),
	...howMany('client'),
	collection('Filters', 'filters', 'client', 'getAll', [
		flag('Archived', 'archived', 'Whether to get archived clients, or current ones'),
		text('Contact Email', 'email', { placeholder: 'e.g. nathan@example.com' }),
		SEARCH,
	]),

	// ---------- things to read ----------
	operations('formAnswer', [op('Get Many', 'getAll', 'Get many form answers')], 'getAll'),
	...howMany('formAnswer'),
	collection('Filters', 'filters', 'formAnswer', 'getAll', [
		loaded('Form', 'form_id', 'getForms'),
		inProject,
	]),

	operations('signoff', [op('Get Many', 'getAll', 'Get many sign-offs')], 'getAll'),
	...howMany('signoff'),
	collection('Filters', 'filters', 'signoff', 'getAll', [inProject]),

	operations(
		'invoice',
		[
			op('Get', 'get', 'Get an invoice'),
			op('Get Many', 'getAll', 'Get many invoices', 'Get many invoices. They can only be read.'),
		],
		'getAll',
	),
	text('Invoice ID', 'invoiceId', { required: true, displayOptions: show('invoice', 'get') }),
	...howMany('invoice'),
	collection('Filters', 'filters', 'invoice', 'getAll', [
		forClient,
		{
			displayName: 'Status',
			name: 'status',
			type: 'options',
			default: 'issued',
			options: [
				{ name: 'Cancelled', value: 'cancelled' },
				{ name: 'Draft', value: 'draft' },
				{ name: 'Issued', value: 'issued' },
				{ name: 'Paid', value: 'paid' },
			],
		},
	]),
];
