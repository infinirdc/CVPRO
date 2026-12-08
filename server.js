const express = require('express');
const cors = require('cors');
const path = require('path');
const OPTGateway = require('./optgateway');

const app = express();

const optg = new OPTGateway(process.env.OPTGATEWAY_KEY, {
    baseUrl: process.env.OPTGATEWAY_BASE_URL || 'https://pay.optgateway.com'
});

// Catalogue autoritaire côté serveur (empêche la manipulation des prix côté client)
const SERVICES_CATALOG = {
    'redaction-cv': { name: 'Rédaction Complète de CV', cdf: 25000, usd: 10 },
    'optimisation-cv': { name: 'Optimisation de CV', cdf: 15000, usd: 6 },
    'lettre-motivation': { name: 'Lettre de Motivation', cdf: 12000, usd: 5 },
    'pack-essentiel': { name: 'Pack Essentiel', cdf: 30000, usd: 12 },
    'pack-premium': { name: 'Pack Premium', cdf: 45000, usd: 18 },
    'pack-express': { name: 'Pack Express', cdf: 40000, usd: 16 }
};

// Suivi serveur des transactions & webhooks OPTGateway (avec déduplication)
const paymentEvents = new Map();

function markOrderPaid(reference, eventData = {}) {
    if (!reference) return;
    const existing = paymentEvents.get(reference) || { reference };
    paymentEvents.set(reference, {
        ...existing,
        reference,
        status: 'COMPLETED',
        paidAt: existing.paidAt || new Date().toISOString(),
        webhookEventId: eventData.id || existing.webhookEventId || null,
        updatedAt: new Date().toISOString()
    });
}

// IMPORTANT : Webhook OPTGateway (corps brut obligatoire AVANT express.json())
app.post('/webhooks/optgateway', express.raw({ type: 'application/json' }), (req, res) => {
    let event;
    try {
        event = OPTGateway.webhooks.constructEvent(
            req.body,
            req.get('OPTGateway-Signature'),
            process.env.OPTGATEWAY_WEBHOOK_SECRET
        );
    } catch (e) {
        console.warn('Signature webhook OPTGateway rejetée:', e.message);
        return res.sendStatus(400);
    }

    if (event.type === 'checkout.session.completed' && event.data?.reference) {
        markOrderPaid(event.data.reference, event.data);
    } else if (event.type === 'checkout.session.failed' && event.data?.reference) {
        const existing = paymentEvents.get(event.data.reference) || { reference: event.data.reference };
        paymentEvents.set(event.data.reference, {
            ...existing,
            status: 'FAILED',
            updatedAt: new Date().toISOString()
        });
    }

    res.sendStatus(200);
});

// Middleware standards après le webhook raw
app.use(cors());
app.use(express.json());

// Bloquer l'accès statique aux fichiers internes / sensibles du serveur
const BLOCKED_PREFIXES = [
    '/.env',
    '/server.js',
    '/optgateway.js',
    '/package',
    '/src/',
    '/firestore.rules',
    '/firebase-blueprint.json',
    '/firebase-applet-config.json',
    '/security_spec.md',
    '/eslint.config'
];
app.use((req, res, next) => {
    const reqPath = req.path.toLowerCase();
    if (BLOCKED_PREFIXES.some(prefix => reqPath.startsWith(prefix))) {
        return res.status(404).end();
    }
    next();
});

// Page d'accueil
app.get(['/', '/index.html'], (req, res) => {
    res.sendFile(path.join(__dirname, 'index-cvproboost.html'));
});

app.use(express.static('.'));

// Création d'une session de paiement hébergée OPTGateway
app.post('/api/payment/initiate', async (req, res) => {
    try {
        const { serviceId, currency, reference, customerName } = req.body || {};
        const serviceInfo = SERVICES_CATALOG[serviceId];

        if (!serviceInfo) {
            return res.status(400).json({ error: 'Service sélectionné invalide.' });
        }

        const safeCurrency = currency === 'USD' ? 'USD' : 'CDF';
        const authoritativeAmount = safeCurrency === 'USD' ? serviceInfo.usd : serviceInfo.cdf;
        const safeReference = (typeof reference === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(reference))
            ? reference
            : `CVP-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

        const host = req.get('x-forwarded-host') || req.get('host');
        const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
        const origin = `${proto}://${host}`;
        const returnUrl = `${origin}/confirmation.html?reference=${encodeURIComponent(safeReference)}&service=${encodeURIComponent(serviceId)}`;

        const session = await optg.checkout.sessions.create({
            amount: String(authoritativeAmount),
            currency: safeCurrency,
            reference: safeReference,
            return_url: returnUrl,
            description: `CVProBoost — ${serviceInfo.name}`,
            methods: ['illicocash', 'mobile_money', 'card']
        });

        paymentEvents.set(safeReference, {
            reference: safeReference,
            serviceId,
            serviceName: serviceInfo.name,
            customerName: typeof customerName === 'string' ? customerName.slice(0, 120) : '',
            amount: authoritativeAmount,
            currency: safeCurrency,
            status: session.simulated ? 'CONFIRMED' : (session.status || 'PENDING'),
            simulated: Boolean(session.simulated),
            checkoutUrl: session.url,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        });

        return res.status(200).json({
            success: true,
            reference: safeReference,
            amount: authoritativeAmount,
            currency: safeCurrency,
            checkoutUrl: session.url,
            simulated: Boolean(session.simulated)
        });
    } catch (error) {
        const apiError = error.response?.data?.error?.message || error.response?.data?.message || error.message;
        console.error('Erreur initiation OPTGateway:', {
            url: error.config?.url || optg.baseUrl,
            status: error.response?.status,
            data: error.response?.data,
            message: error.message
        });
        return res.status(500).json({ error: `Impossible d'initier la session de paiement OPTGateway (${apiError}).` });
    }
});

// Vérification du statut d'une transaction (alimenté par le webhook OPTGateway)
app.get('/api/payment/status/:reference', (req, res) => {
    const { reference } = req.params;
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(reference)) {
        return res.status(400).json({ error: 'Référence invalide.' });
    }

    const tx = paymentEvents.get(reference);
    if (!tx) {
        return res.status(404).json({ error: 'Transaction non trouvée.' });
    }

    return res.status(200).json({
        success: true,
        data: tx
    });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
});