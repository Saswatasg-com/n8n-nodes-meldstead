import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { call, find, remove } from './api';
import { listSearch, loadOptions } from './lists';
import { picker } from './properties';
import { isGenuine } from './signature';

type Saved = { webhookId?: string; secret?: string };
type Message = { event: string; test?: boolean; changed?: string[]; data: IDataObject };

/** What the trigger asks for, in the API's words. */
function wanted(self: IHookFunctions) {
	const events = self.getNodeParameter('events') as string[];
	const project = self.getNodeParameter('project', '', { extractValue: true }) as string;
	const form = events.includes('form.answered')
		? (self.getNodeParameter('options.form', '') as string)
		: '';
	return {
		url: self.getNodeWebhookUrl('default') as string,
		events,
		project_id: project || null,
		form_id: form || null,
	};
}

export class MeldsteadTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Meldstead Trigger',
		name: 'meldsteadTrigger',
		icon: { light: 'file:../../icons/meldstead.svg', dark: 'file:../../icons/meldstead.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when something happens in Meldstead',
		defaults: { name: 'Meldstead Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'meldsteadApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['task.created'],
				options: [
					{ name: 'Client Answers a Sign-Off', value: 'signoff.answered' },
					{ name: 'Comment Created', value: 'comment.created' },
					{ name: 'Form Answered', value: 'form.answered' },
					{ name: 'Invoice Finished', value: 'invoice.finalised' },
					{ name: 'Invoice Paid', value: 'invoice.paid' },
					{ name: 'Project Created', value: 'project.created' },
					{ name: 'Task Changed', value: 'task.updated' },
					{ name: 'Task Created', value: 'task.created' },
					{ name: 'Task Finished', value: 'task.completed' },
				],
			},
			picker('project', {
				required: false,
				description:
					'Only this project. Leave empty for every project the key can reach. New projects and invoices need it empty.',
			}),
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Form Name or ID',
						name: 'form',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getForms' },
						default: '',
						displayOptions: { show: { '/events': ['form.answered'] } },
						description:
							'Only this form. Leave empty for every form. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Details to Watch',
						name: 'watch',
						type: 'multiOptions',
						default: [],
						displayOptions: { show: { '/events': ['task.updated'] } },
						description:
							"Only start when one of these changed. Leave empty for any change. If this workflow also changes tasks, don't watch what it changes.",
						options: [
							{ name: 'Assignee', value: 'assignee' },
							{ name: 'Custom Columns', value: 'fields' },
							{ name: 'Description', value: 'description' },
							{ name: 'Due Date', value: 'due_date' },
							{ name: 'Due Time', value: 'due_time' },
							{ name: 'Estimate', value: 'estimate_hours' },
							{ name: 'Milestone', value: 'milestone' },
							{ name: 'Parent Task', value: 'parent_task' },
							{ name: 'Priority', value: 'priority' },
							{ name: 'Project', value: 'project' },
							{ name: 'Section', value: 'section' },
							{ name: 'Start Date', value: 'start_date' },
							{ name: 'Status', value: 'status' },
							{ name: 'Title', value: 'title' },
							{ name: 'What Clients See', value: 'client_visibility' },
						],
					},
				],
			},
		],
	};

	methods = { listSearch, loadOptions };

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const saved = this.getWorkflowStaticData('node') as Saved;
				if (!saved.webhookId || !saved.secret) return false;
				const hook = await find(this, `/webhooks/${saved.webhookId}`);
				if (!hook) return false;
				const want = wanted(this);
				const same =
					hook.active === true &&
					hook.url === want.url &&
					hook.project_id === want.project_id &&
					hook.form_id === want.form_id &&
					[...(hook.events as string[])].sort().join() === [...want.events].sort().join();
				// Made for other settings, or switched off after going unanswered: start afresh.
				if (!same) await remove(this, `/webhooks/${saved.webhookId}`);
				return same;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const { project_id, form_id, ...rest } = wanted(this);
				const hook = await call(this, 'POST', '/webhooks', {
					body: { ...rest, ...(project_id ? { project_id } : {}), ...(form_id ? { form_id } : {}) },
				});
				const saved = this.getWorkflowStaticData('node') as Saved;
				saved.webhookId = hook.id;
				saved.secret = hook.secret as string;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const saved = this.getWorkflowStaticData('node') as Saved;
				if (saved.webhookId) await remove(this, `/webhooks/${saved.webhookId}`);
				delete saved.webhookId;
				delete saved.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const { secret } = this.getWorkflowStaticData('node') as Saved;
		const request = this.getRequestObject();
		if (!secret || !isGenuine(secret, this.getHeaderData(), request.rawBody)) {
			this.getResponseObject().status(401).json({ message: 'The signature is not right' });
			return { noWebhookResponse: true };
		}
		const { event, changed, data } = this.getBodyData() as unknown as Message;
		const watch = this.getNodeParameter('options.watch', []) as string[];
		if (event === 'task.updated' && watch.length && !changed?.some((c) => watch.includes(c)))
			return {};
		return {
			workflowData: [
				this.helpers.returnJsonArray([{ event, ...(changed ? { changed } : {}), ...data }]),
			],
		};
	}
}
