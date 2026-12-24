import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class MeldsteadApi implements ICredentialType {
	name = 'meldsteadApi';

	displayName = 'Meldstead API';

	icon: Icon = { light: 'file:../icons/meldstead.svg', dark: 'file:../icons/meldstead.dark.svg' };

	documentationUrl = 'https://meldstead.com/developers';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'meldstead_key_…',
			description:
				'Make one in Meldstead under Settings → Connections → API keys. It can be view-only, or limited to some projects.',
		},
		{
			displayName: 'Address',
			name: 'baseUrl',
			type: 'hidden',
			default: 'https://meldstead.com',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.baseUrl}}', url: '/api/v1/me' },
	};
}
