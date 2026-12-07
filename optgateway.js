const crypto = require('crypto');
const axios = require('axios');

/**
 * Adaptateur serveur compatible avec @enywork/optgateway
 * pour les sessions de paiement hébergées et la vérification de webhooks.
 */
class OPTGateway {
    constructor(apiKey, options = {}) {
        this.apiKey = apiKey || '';
        this.baseUrl = (options.baseUrl || 'https://pay.optgateway.com').replace(/\/+$/, '');

        this.checkout = {
            sessions: {
                create: async (params) => this.createCheckoutSession(params)
            }
        };
    }

    async createCheckoutSession({ amount, currency, reference, return_url }) {
        if (!amount || !currency || !reference || !return_url) {
            throw new Error('Paramètres de session OPTGateway incomplets.');
        }

        if (!this.apiKey) {
            return {
                id: `cs_demo_${reference}`,
                reference,
                amount: String(amount),
                currency,
                status: 'PENDING',
                simulated: true,
                url: return_url
            };
        }

        const response = await axios.post(
            `${this.baseUrl}/api/v1/checkout/sessions`,
            {
                amount: String(amount),
                currency,
                reference,
                return_url
            },
            {
                headers: {
                    'Authorization': `Bearer ${this.apiKey}`,
                    'Content-Type': 'application/json'
                },
                timeout: 10000
            }
        );

        const data = response.data || {};
        return {
            ...data,
            reference: data.reference || reference,
            url: data.url || data.checkout_url || return_url
        };
    }
}

OPTGateway.webhooks = {
    constructEvent(rawBody, signatureHeader, webhookSecret) {
        if (!webhookSecret) {
            throw new Error('OPTGATEWAY_WEBHOOK_SECRET manquant.');
        }
        if (!signatureHeader || typeof signatureHeader !== 'string') {
            throw new Error('En-tête OPTGateway-Signature manquant.');
        }

        const payloadBuffer = Buffer.isBuffer(rawBody)
            ? rawBody
            : Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}));

        let receivedSig = signatureHeader.trim();
        if (receivedSig.includes('v1=')) {
            const parts = Object.fromEntries(
                receivedSig.split(',').map(part => part.trim().split('='))
            );
            receivedSig = parts.v1 || '';
        } else if (receivedSig.startsWith('sha256=')) {
            receivedSig = receivedSig.slice(7);
        }

        const expectedSig = crypto
            .createHmac('sha256', webhookSecret)
            .update(payloadBuffer)
            .digest('hex');

        const sigBuf = Buffer.from(receivedSig, 'utf8');
        const expectedBuf = Buffer.from(expectedSig, 'utf8');

        if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
            throw new Error('Signature webhook OPTGateway invalide.');
        }

        return JSON.parse(payloadBuffer.toString('utf8'));
    }
};

module.exports = OPTGateway;
