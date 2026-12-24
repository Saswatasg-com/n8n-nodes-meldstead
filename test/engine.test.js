'use strict';
// Every operation inside n8n's own engine, against a running Meldstead. It makes things, so use a
// test account: npm install --no-save n8n-core, then BASE_URL=… MELDSTEAD_TOKEN=… npm test.
// HOOK_URL (a public address) and HOOK_LOG (a file it writes each request to) test the trigger too.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { BASE_URL, MELDSTEAD_TOKEN: token, HOOK_URL, HOOK_LOG, N8N_CORE = 'n8n-core' } = process.env;
process.env.N8N_USER_FOLDER ??= fs.mkdtempSync(path.join(os.tmpdir(), 'n8n-'));

test('inside n8n', { skip: !token }, async (t) => {
	const core = require(N8N_CORE);
	const ofCore = (name) =>
		require(require.resolve(name, { paths: [path.dirname(require.resolve(N8N_CORE)), __dirname] }));
	const { Workflow, Expression, createRunExecutionData, NodeHelpers } = ofCore('n8n-workflow');
	Expression.registerLegacyEvaluator(ofCore('@n8n/tournament').Tournament);
	const { Meldstead } = require('../dist/nodes/Meldstead/Meldstead.node');
	const { MeldsteadTrigger } = require('../dist/nodes/Meldstead/MeldsteadTrigger.node');
	const types = { act: new Meldstead(), hook: new MeldsteadTrigger() };
	let key = token;
	const credentialsHelper = {
		getDecrypted: async () => ({ apiKey: key, baseUrl: BASE_URL }),
		getParentTypes: () => [],
		isCredentialUsableByNode: () => true,
		preAuthentication: async () => undefined,
		authenticate: async (c, _t, r) => ({
			...r,
			headers: { ...r.headers, Authorization: `Bearer ${c.apiKey}` },
		}),
	};
	const statics = {};
	const setup = (type, parameters, more = {}) => {
		const properties = types[type].description.properties;
		const node = {
			id: '1',
			name: type,
			type,
			typeVersion: 1,
			position: [0, 0],
			credentials: { meldsteadApi: { id: '1', name: 'x' } },
			parameters,
			...more,
		};
		// What n8n does when a node is saved: defaults filled in, hidden fields dropped.
		node.parameters = NodeHelpers.getNodeParameters(
			properties,
			parameters,
			true,
			false,
			node,
			types[type].description,
		);
		const workflow = new Workflow({
			id: 'w',
			nodes: [node],
			connections: {},
			active: false,
			staticData: statics,
			nodeTypes: { getByNameAndVersion: () => types[type], getByName: () => types[type] },
		});
		const additional = {
			credentialsHelper,
			restApiUrl: '',
			instanceBaseUrl: '',
			webhookBaseUrl: 'https://n8n.example/webhook',
			webhookWaitingBaseUrl: 'https://n8n.example/waiting',
			formWaitingBaseUrl: 'https://n8n.example/form',
			webhookTestBaseUrl: '',
			variables: {},
		};
		return { node, workflow, additional };
	};
	const act = async (
		resource,
		operation,
		parameters = {},
		{ items = [{ json: {} }], ...more } = {},
	) => {
		const { node, workflow, additional } = setup(
			'act',
			{ resource, operation, ...parameters },
			more,
		);
		const data = { main: [items] };
		const self = new core.ExecuteContext(
			workflow,
			node,
			additional,
			'manual',
			createRunExecutionData(),
			0,
			items,
			data,
			{ data, node, source: null },
			[],
		);
		return (await types.act.execute.call(self))[0];
	};
	const one = async (...args) => (await act(...args))[0].json;
	const loader = (parameters) => {
		const { node, workflow, additional } = setup('act', parameters);
		additional.currentNodeParameters = node.parameters;
		return new core.LoadOptionsContext(workflow, node, additional, '');
	};
	const pick = (value) => ({ __rl: true, mode: 'list', value });
	const stamp = Date.now();
	const made = {};

	await t.test('clients and projects', async () => {
		made.client = await one('client', 'create', {
			name: `n8n client ${stamp}`,
			additionalFields: { currency: 'GBP', notes: '' },
		});
		assert.equal(made.client.currency, 'GBP');
		const more = await one('client', 'addContact', {
			client: pick(made.client.id),
			name: 'Sam Reed',
			additionalFields: { email: `n8n${stamp}@example.com` },
		});
		assert.equal(more.contacts.length, 1);
		assert.equal(
			(
				await one('client', 'update', {
					client: { __rl: true, mode: 'id', value: ` ${made.client.id} ` },
					updateFields: { notes: 'Seen' },
				})
			).notes,
			'Seen',
		);
		assert.equal(
			(await one('client', 'get', { client: pick(made.client.id) })).name,
			made.client.name,
		);
		assert.equal(
			(await one('client', 'getAll', { filters: { email: `n8n${stamp}@example.com` } })).id,
			made.client.id,
		);
		made.project = await one('project', 'create', {
			name: `n8n project ${stamp}`,
			additionalFields: { client: pick(made.client.id), deadline: '2027-03-12T00:00:00' },
		});
		assert.equal(made.project.client_id, made.client.id);
		assert.equal(made.project.deadline, '2027-03-12');
		assert.equal(
			(
				await one('project', 'update', {
					project: pick(made.project.id),
					updateFields: { description: 'From n8n' },
				})
			).description,
			'From n8n',
		);
		assert.ok((await one('project', 'get', { project: pick(made.project.id) })).statuses.length);
		assert.equal(
			(await act('project', 'getAll', { filters: { client: pick(made.client.id) } })).length,
			1,
		);
	});

	await t.test('tasks', async () => {
		made.task = await one(
			'task',
			'create',
			{
				project: pick(made.project.id),
				title: '={{ $json.name }}',
				additionalFields: {
					due_date: '={{ DateTime.fromISO("2027-01-15T23:00:00") }}',
					due_time: '16:00',
					assignee: 'me',
					done: false,
				},
			},
			{ items: [{ json: { name: `n8n task ${stamp}` } }] },
		);
		assert.equal(made.task.title, `n8n task ${stamp}`);
		assert.equal(made.task.due_date, '2027-01-15');
		const both = await act(
			'task',
			'create',
			{ project: pick(made.project.id), title: '={{ $json.name }}' },
			{ items: [{ json: { name: 'A' } }, { json: { name: 'B' } }] },
		);
		assert.deepEqual(
			both.map((x) => [x.json.title, x.pairedItem.item]),
			[
				['A', 0],
				['B', 1],
			],
		);
		assert.equal(
			(await one('task', 'update', { task: pick(made.task.id), updateFields: { done: true } }))
				.done,
			true,
		);
		assert.equal(
			(await one('task', 'logTime', { task: pick(made.task.id), minutes: 45 })).tracked_minutes,
			45,
		);
		assert.equal((await one('task', 'get', { task: pick(made.task.id) })).id, made.task.id);
		assert.equal(
			(await act('task', 'getAll', { filters: { project: pick(made.project.id), done: false } }))
				.length,
			2,
		);
		assert.equal(
			(await act('task', 'getAll', { filters: { project: pick(made.project.id) }, limit: 1 }))
				.length,
			1,
		);
		assert.equal(
			(
				await act('task', 'getAll', {
					filters: { project: pick(made.project.id) },
					returnAll: true,
				})
			).length,
			3,
		);
	});

	await t.test('comments and docs', async () => {
		const c = await one('comment', 'create', {
			task: pick(made.task.id),
			text: 'Hello from n8n',
			additionalFields: { team_only: true },
		});
		assert.equal(c.text, 'Hello from n8n');
		assert.equal(
			(await act('comment', 'getAll', { filters: { task: pick(made.task.id) } })).length,
			1,
		);
		const doc = await one('doc', 'create', {
			project: pick(made.project.id),
			title: `n8n doc ${stamp}`,
			markdown: '# One\n\nFirst',
		});
		const edit = (p) => one('doc', 'update', { doc: pick(doc.id), ...p });
		assert.match((await edit({ markdown: 'Second' })).markdown, /First[\s\S]*Second/);
		assert.match(
			(await edit({ mode: 'replace_section', section: 'One', markdown: 'Third' })).markdown,
			/Third/,
		);
		assert.equal((await edit({ mode: 'replace', markdown: 'Only' })).markdown.trim(), 'Only');
		assert.ok((await one('doc', 'get', { doc: pick(doc.id) })).markdown);
		assert.equal(
			(await act('doc', 'getAll', { filters: { project: pick(made.project.id) } })).length,
			1,
		);
	});

	await t.test('things to read', async () => {
		for (const r of ['formAnswer', 'signoff', 'invoice'])
			assert.ok(Array.isArray(await act(r, 'getAll')), r);
		const [invoice] = await act('invoice', 'getAll');
		if (invoice)
			assert.equal(
				(await one('invoice', 'get', { invoiceId: invoice.json.id })).id,
				invoice.json.id,
			);
	});

	await t.test('lists to choose from', async () => {
		const { listSearch, loadOptions } = types.act.methods;
		const found = await listSearch.searchProjects.call(
			loader({ resource: 'task', operation: 'create' }),
			`n8n project ${stamp}`,
		);
		assert.deepEqual(
			found.results.map((r) => r.value),
			[made.project.id],
		);
		for (const k of ['searchTasks', 'searchDocs', 'searchClients']) {
			const { results } = await listSearch[k].call(loader({ resource: 'task', operation: 'get' }));
			assert.ok(results.length && results.every((r) => r.name && r.value), k);
		}
		const creating = { resource: 'task', operation: 'create', project: pick(made.project.id) };
		const updating = { resource: 'task', operation: 'update', task: pick(made.task.id) };
		for (const parameters of [creating, updating])
			for (const k of ['getStatuses', 'getPriorities', 'getPeople']) {
				const list = await loadOptions[k].call(loader(parameters));
				assert.ok(list.length && list.every((o) => o.name && o.value), k);
			}
		for (const k of ['getSections', 'getColumns', 'getForms'])
			assert.ok(Array.isArray(await loadOptions[k].call(loader(creating))));
		assert.deepEqual(
			await loadOptions.getStatuses.call(loader({ resource: 'task', operation: 'create' })),
			[],
		);
	});

	await t.test('mistakes', async () => {
		const bad = {
			project: pick(made.project.id),
			title: 'x',
			additionalFields: { due_time: 'late' },
		};
		await assert.rejects(
			act('task', 'create', bad),
			(e) => e.name === 'NodeApiError' && /due_time/.test(e.message),
		);
		const [kept] = await act('task', 'create', bad, {
			onError: 'continueRegularOutput',
			continueOnFail: true,
		});
		assert.match(kept.json.error, /due_time/);
		key = 'wrong';
		await assert.rejects(act('project', 'getAll'), (e) => e.httpCode === '401');
		key = token;
	});

	await t.test('the trigger', { skip: !HOOK_URL }, async () => {
		const hooks = types.hook.webhookMethods.default;
		const run = (method, parameters) => {
			const { node, workflow, additional } = setup('hook', parameters);
			const self = new core.HookContext(workflow, node, additional, 'trigger', 'activate', {});
			self.getNodeWebhookUrl = () => HOOK_URL;
			return hooks[method].call(self);
		};
		const receive = (parameters, sent) => {
			const { node, workflow, additional } = setup('hook', parameters);
			const answer = {};
			additional.httpRequest = {
				headers: sent.headers,
				body: JSON.parse(sent.body),
				rawBody: Buffer.from(sent.body),
			};
			additional.httpResponse = {
				status(s) {
					answer.status = s;
					return this;
				},
				json() {},
			};
			const self = new core.WebhookContext(workflow, node, additional, 'trigger', {}, [], null);
			return types.hook.webhook.call(self).then((r) => ({ ...r, ...answer }));
		};
		const p = { events: ['task.created', 'task.updated'], project: pick(made.project.id) };
		assert.equal(await run('checkExists', p), false);
		assert.equal(await run('create', p), true);
		assert.equal(await run('checkExists', p), true);
		assert.equal(
			await run('checkExists', { ...p, events: ['task.created'] }),
			false,
			'other settings start afresh',
		);
		await run('create', p);

		const before = fs.readFileSync(HOOK_LOG, 'utf8').length;
		const next = async (event) => {
			for (let i = 0; i < 60; i++) {
				const lines = fs
					.readFileSync(HOOK_LOG, 'utf8')
					.slice(before)
					.split('\n')
					.filter(Boolean)
					.map((l) => JSON.parse(l));
				const hit = lines.find((l) => l.body && JSON.parse(l.body).event === event);
				if (hit) return hit;
				await new Promise((r) => setTimeout(r, 500));
			}
			throw new Error(`${event} never came`);
		};
		const task = await one('task', 'create', { project: pick(made.project.id), title: 'Heard' });
		const sent = await next('task.created');
		const [[item]] = (await receive(p, sent)).workflowData;
		assert.equal(item.json.event, 'task.created');
		assert.equal(item.json.id, task.id);
		const forged = await receive(p, { ...sent, body: sent.body.replace('Heard', 'Forged') });
		assert.deepEqual(
			[forged.status, forged.noWebhookResponse, forged.workflowData],
			[401, true, undefined],
		);

		await one('task', 'update', { task: pick(task.id), updateFields: { title: 'Heard twice' } });
		const change = await next('task.updated');
		assert.equal(
			(await receive({ ...p, options: { watch: ['status'] } }, change)).workflowData,
			undefined,
		);
		assert.deepEqual(
			(await receive({ ...p, options: { watch: ['title'] } }, change)).workflowData[0][0].json
				.changed,
			['title'],
		);

		assert.equal(await run('delete', p), true);
		assert.equal(await run('delete', p), true, 'twice is fine');
		assert.equal(await run('checkExists', p), false);
	});
});
