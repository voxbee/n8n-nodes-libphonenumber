import {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeConnectionTypes,
	NodeOperationError,
} from 'n8n-workflow';

import { parsePhoneNumberFromString, getCountries } from 'libphonenumber-js';

export class LibPhoneNumber implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Phone Number',
		name: 'libPhoneNumber',
		icon: 'file:libphonenumber.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Parse, format, and validate phone numbers (libphonenumber-js)',
		defaults: {
			name: 'Phone Number',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Parse',
						value: 'parse',
						description: 'Extract national number, country, calling code',
						action: 'Parse a phone number',
					},
					{
						name: 'Format',
						value: 'format',
						description: 'Format a number in E.164, international, or national format',
						action: 'Format a phone number',
					},
					{
						name: 'Validate',
						value: 'validate',
						description: 'Check whether a phone number is valid',
						action: 'Validate a phone number',
					},
					{
						name: 'Get Country',
						value: 'getCountry',
						description: 'Get only the ISO country code for a phone number',
						action: 'Get country of a phone number',
					},
				],
				default: 'parse',
			},
			{
				displayName: 'Phone Number',
				name: 'phoneNumber',
				type: 'string',
				default: '',
				required: true,
				placeholder: '+40215700000',
				description:
					'Phone number to process. Include the international prefix (e.g. +40) or set a default country below.',
			},
			{
				displayName: 'Default Country',
				name: 'defaultCountry',
				type: 'options',
				default: '',
				description:
					'ISO 3166-1 alpha-2 country code used when the number has no international prefix. Leave empty if numbers always come with +XX.',
				options: [
					{ name: '— None —', value: '' },
					...getCountries()
						.sort()
						.map((c) => ({ name: c, value: c })),
				],
			},
			{
				displayName: 'Format',
				name: 'format',
				type: 'options',
				displayOptions: {
					show: {
						operation: ['format'],
					},
				},
				options: [
					{ name: 'E.164 (e.g. +40215700000)', value: 'E.164' },
					{ name: 'International (e.g. +40 21 570 0000)', value: 'INTERNATIONAL' },
					{ name: 'National (e.g. 021 570 0000)', value: 'NATIONAL' },
					{ name: 'RFC3966 (e.g. tel:+40-21-570-0000)', value: 'RFC3966' },
				],
				default: 'E.164',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				options: [
					{
						displayName: 'Continue On Invalid',
						name: 'continueOnInvalid',
						type: 'boolean',
						default: false,
						description:
							'Whether to return an item with isValid=false instead of throwing an error when the number cannot be parsed',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			const operation = this.getNodeParameter('operation', i) as string;
			const phoneNumber = this.getNodeParameter('phoneNumber', i) as string;
			const defaultCountry = this.getNodeParameter('defaultCountry', i, '') as string;
			const options = this.getNodeParameter('options', i, {}) as {
				continueOnInvalid?: boolean;
			};

			try {
				const parsed = defaultCountry
					? parsePhoneNumberFromString(phoneNumber, defaultCountry as never)
					: parsePhoneNumberFromString(phoneNumber);

				if (!parsed || !parsed.isValid()) {
					if (options.continueOnInvalid) {
						returnData.push({
							json: {
								input: phoneNumber,
								isValid: false,
								error: 'Could not parse phone number',
							},
							pairedItem: { item: i },
						});
						continue;
					}
					throw new NodeOperationError(
						this.getNode(),
						`Invalid phone number: "${phoneNumber}"`,
						{ itemIndex: i },
					);
				}

				let json: IDataObject;
				switch (operation) {
					case 'parse':
						json = {
							input: phoneNumber,
							isValid: true,
							e164: parsed.number,
							international: parsed.formatInternational(),
							national: parsed.formatNational(),
							nationalNumber: parsed.nationalNumber.toString(),
							country: parsed.country ?? null,
							countryCallingCode: '+' + parsed.countryCallingCode,
							type: parsed.getType() ?? null,
							possible: parsed.isPossible(),
						};
						break;
					case 'format': {
						const format = this.getNodeParameter('format', i) as
							| 'E.164'
							| 'INTERNATIONAL'
							| 'NATIONAL'
							| 'RFC3966';
						json = {
							input: phoneNumber,
							isValid: true,
							formatted: parsed.format(format),
							format,
						};
						break;
					}
					case 'validate':
						json = {
							input: phoneNumber,
							isValid: true,
							country: parsed.country ?? null,
							type: parsed.getType() ?? null,
						};
						break;
					case 'getCountry':
						json = {
							input: phoneNumber,
							country: parsed.country ?? null,
							countryCallingCode: '+' + parsed.countryCallingCode,
						};
						break;
					default:
						throw new NodeOperationError(
							this.getNode(),
							`Unknown operation: ${operation}`,
							{ itemIndex: i },
						);
				}

				returnData.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { input: phoneNumber, isValid: false, error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				throw error;
			}
		}

		return [returnData];
	}
}

