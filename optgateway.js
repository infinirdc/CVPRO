const crypto = require('crypto');
const axios = require('axios');

/**
 * Adaptateur serveur compatible avec @enywork/optgateway (v1.2.0)
 * pour les sessions de paiement hébergées et la vérification de webhooks.
 */
class OPTGateway {
    constructor(apiKey, options = {}) {
        this.apiKey = (apiKey || '').trim();
        this.baseUrl = OPTGateway.normalizeBaseUrl(options.baseUrl);

        this.checkout = {
            sessions: {
                create: async (params) => this.createCheckoutSession(params),
                retrieve: async (id) => this.retrieveCheckoutSession(id)
            }
        };
    }

    static normalizeBaseUrl(rawUrl) {
        const fallback = 'https://pay.optgateway.com';
        if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
            return fallback;
        }
        const trimmed = rawUrl.trim();
        const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
        try {
            const parsed = new URL(withProto);
            if (
                parsed.hostname.endsWith('.ai.studio') ||
                parsed.hostname.endsWith('.run.app') ||
                parsed.hostname === 'localhost' ||
                parsed.hostname === '127.0.0.1'
            ) {
                console.warn(`OPTGATEWAY_BASE_URL (${parsed.origin}) pointe vers l'application au lieu de pay.optgateway.com — utilisation de ${fallback}`);
                return fallback;
            }
            return parsed.origin;
        } catch (_) {
            return fallback;
        }
    }

    async createCheckoutSession({ amount, currency, reference, return_url, description, methods, customer }) {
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

        const payload = {
            amount: String(amount),
            currency,
            reference,
            return_url,
            methods: Array.isArray(methods) && methods.length > 0
                ? methods
                : ['illicocash', 'mobile_money', 'card']
        };
        if (description) payload.description = String(description);
        if (customer) payload.customer = customer;

        const targetUrl = `${this.baseUrl}/v1/checkout/sessions`;
        const response = await axios.post(targetUrl, payload, {
            headers: {
                'Authorization': `Bearer ${this.apiKey}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'User-Agent': 'optgateway-node/1.2.0'
            },
            timeout: 15000
        });

        const data = response.data || {};
        const sessionObj = data.data || data.session || data;
        return {
            ...sessionObj,
            reference: sessionObj.reference || data.reference || reference,
            url: sessionObj.url || sessionObj.checkout_url || data.url || data.checkout_url || return_url
        };
    }

    async retrieveCheckoutSession(id) {
        if (!this.apiKey) {
            return { id, status: 'CONFIRMED', simulated: true };
        }
        const response = await axios.get(`${this.baseUrl}/v1/checkout/sessions/${encodeURIComponent(id)}`, {
            headers: {
                'Authorization': `Bearer ${this.apiKey}`,
                'Accept': 'application/json',
                'User-Agent': 'optgateway-node/1.2.0'
            },
            timeout: 15000
        });
        return response.data;
    }
}

OPTGateway.webhooks = {
    constructEvent(payload, header, secret, tolerance = 300) {
        if (payload && typeof payload === 'object' && !Buffer.isBuffer(payload)) {
            throw new Error('Passez le corps brut (Buffer ou chaîne), pas un objet JSON déjà parsé.');
        }
        const body = Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload || '');
        if (!secret) {
            throw new Error('OPTGATEWAY_WEBHOOK_SECRET manquant.');
        }
        if (!header || typeof header !== 'string') {
            throw new Error('En-tête OPTGateway-Signature manquant.');
        }

        const parts = {};
        for (const p of header.split(',')) {
            const idx = p.indexOf('=');
            if (idx > 0) {
                parts[p.slice(0, idx).trim()] = p.slice(idx + 1).trim();
            }
        }

        const timestamp = Number(parts.t);
        if (timestamp && parts.v1) {
            if (Math.abs(Date.now() / 1000 - timestamp) > tolerance) {
                throw new Error('Horodatage webhook hors tolérance.');
            }
            const expectedHex = crypto
                .createHmac('sha256', secret)
                .update(`${timestamp}.${body}`)
                .digest('hex');
            const expectedBuf = Buffer.from(expectedHex, 'utf8');
            const givenBuf = Buffer.from(parts.v1, 'utf8');
            if (expectedBuf.length !== givenBuf.length || !crypto.timingSafeEqual(expectedBuf, givenBuf)) {
                throw new Error('Signature webhook OPTGateway invalide.');
            }
            return JSON.parse(body);
        }

        const rawSig = header.trim().startsWith('sha256=') ? header.trim().slice(7) : header.trim();
        const expectedFallback = crypto.createHmac('sha256', secret).update(body).digest('hex');
        const expectedBuf = Buffer.from(expectedFallback, 'utf8');
        const givenBuf = Buffer.from(rawSig, 'utf8');
        if (expectedBuf.length !== givenBuf.length || !crypto.timingSafeEqual(expectedBuf, givenBuf)) {
            throw new Error('Signature webhook OPTGateway invalide.');
        }
        return JSON.parse(body);
    }
};

module.exports = OPTGateway;
