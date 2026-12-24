# n8n-nodes-meldstead

Work with [Meldstead](https://meldstead.com) in your n8n workflows: projects, tasks, comments, docs and clients, and start a workflow when something happens in them.

## Installation

Follow n8n's [guide to community nodes](https://docs.n8n.io/integrations/community-nodes/installation/) and install `n8n-nodes-meldstead`.

## Credentials

You need a Meldstead plan that includes the API: Pro, Team Pro or Enterprise.

1. In Meldstead, open Settings → Connections → API keys and choose New key.
2. Pick what it may do. A view-only key can read and start workflows. To create or change things, choose the other option. You can also limit it to some projects.
3. Copy the key. It's shown once.
4. In n8n, add a Meldstead API credential and paste it.

The key never sees more than you can, and you can switch it off at any time in the same place.

## The Meldstead node

| Resource | Operations |
| --- | --- |
| Task | Create, get, get many, update, log time |
| Project | Create, get, get many, update |
| Comment | Create, get many |
| Doc | Create, get, get many, update |
| Client | Create, get, get many, update, add contact |
| Form answer, sign-off | Get many |
| Invoice | Get, get many |

Nothing here deletes anything, invites anyone or changes money. Invoices can only be read. AI agents in n8n can use the node as a tool.

## The Meldstead Trigger

Starts a workflow the moment a task is created, changed or finished, someone comments, a client answers a sign-off, a form is answered, a project is created, or an invoice is finished or paid.

- Your n8n needs a public HTTPS address, so Meldstead can reach it.
- Every message is signed, and the node refuses any that isn't genuine.
- Turning the workflow off removes the webhook from Meldstead.

## Dates

Meldstead keeps days, not moments. The node uses the day exactly as written in the value, so convert it to your own time zone first if it comes from elsewhere.

## Compatibility

Built with n8n's node API version 1 and tested inside `n8n-core` 3.7.4.

## Help

- [Everything the API can do](https://meldstead.com/developers)
- hello@meldstead.com

## Development

```bash
npm install && npm run build && npm test
```

`test/engine.test.js` runs every operation inside n8n's own engine when you give it a test account. Its first lines say how.

[MIT](LICENSE.md)
