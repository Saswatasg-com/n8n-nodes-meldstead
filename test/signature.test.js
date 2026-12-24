'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { isGenuine } = require('../dist/nodes/Meldstead/signature');

const secret = `whsec_${Buffer.from('a secret of some length, for tests').toString('base64')}`;
const now = 1_800_000_000_000;
const sign = (body, seconds = now / 1000, key = secret) => ({
	'webhook-id': 'msg_1',
	'webhook-timestamp': String(seconds),
	'webhook-signature': `v1,${createHmac('sha256', Buffer.from(key.slice(6), 'base64'))
		.update(`msg_1.${seconds}.${body}`)
		.digest('base64')}`,
});

test('only fresh messages signed with the secret get through', () => {
	const body = '{"event":"task.created"}';
	const ok = (headers, text = body) => isGenuine(secret, headers, Buffer.from(text), now);
	assert.equal(ok(sign(body)), true);
	const two = sign(body);
	two['webhook-signature'] = `v1,AAAA ${two['webhook-signature']}`;
	assert.equal(ok(two), true, 'any one of several signatures is enough');
	assert.equal(ok(sign(body), body + ' '), false, 'changed body');
	assert.equal(ok(sign(body, now / 1000 - 301)), false, 'too old');
	assert.equal(ok(sign(body, now / 1000 + 301)), false, 'from the future');
	assert.equal(ok(sign(body, undefined, 'whsec_b3RoZXI=')), false, 'other secret');
	assert.equal(ok({ ...sign(body), 'webhook-id': 'msg_2' }), false, 'other id');
	assert.equal(ok({}), false, 'nothing at all');
});
