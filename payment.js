const axios = require('axios');

/**
 * Module de paiement GoFreshPay pour intégrer Airtel Money, Orange Money, M-Pesa et Afri-Money
 */
class GoFreshPayment {
    constructor() {
        this.apiUrl = 'https://api.gofreshpay.com/api/v1/gateway';
        this.merchantId = '92244036-10bd-456f-923b-5108b4a5fdf0';
        this.merchantSecret = 'joVBotfqORZFBsYX09ZRq9tk2qtq1AFjNdGvkqpKFn4';
        this.paymentMethods = {
            AIRTEL: 'AIRTEL',
            ORANGE: 'ORANGE',
            MPESA: 'MPESA',
            AFRIMONEY: 'AFRIMONEY',
            GOFRESH: 'GOFRESH'
        };
    }

    /**
     * Génère une référence unique pour la transaction
     * @returns {string} Référence de transaction unique
     */
    generateReference() {
        const timestamp = new Date().getTime();
        const random = Math.floor(Math.random() * 1000000);
        return `INF-${timestamp}-${random}`;
    }

    /**
     * Initie une demande de paiement
     * @param {Object} paymentData - Les données de paiement
     * @param {number} paymentData.amount - Montant à payer
     * @param {string} paymentData.currency - Devise (CDF, USD)
     * @param {string} paymentData.customerNumber - Numéro de téléphone du client
     * @param {string} paymentData.firstname - Prénom du client
     * @param {string} paymentData.lastname - Nom du client
     * @param {string} paymentData.email - Email du client
     * @param {string} paymentData.method - Méthode de paiement (AIRTEL, ORANGE, MPESA, AFRIMONEY)
     * @param {string} paymentData.callbackUrl - URL de callback pour la notification de paiement
     * @returns {Promise<Object>} Réponse de l'API de paiement
     */
    async initiatePayment(paymentData) {
        try {
            const reference = this.generateReference();
            
            const requestBody = {
                merchant_id: this.merchantId,
                merchant_secrete: this.merchantSecret,
                amount: paymentData.amount.toString(),
                currency: paymentData.currency,
                action: 'PAYMENT',
                customer_number: paymentData.customerNumber,
                firstname: paymentData.firstname || 'Client',
                lastname: paymentData.lastname || 'Infini',
                email: paymentData.email || 'client@infinitrans.com',
                reference: reference,
                method: paymentData.method,
                callback_url: paymentData.callbackUrl
            };

            const response = await axios.post(this.apiUrl, requestBody);
            return response.data;
        } catch (error) {
            console.error('Erreur lors de l\'initiation du paiement:', error.response?.data || error.message);
            throw new Error('Échec de l\'initiation du paiement');
        }
    }

    /**
     * Vérifie le statut d'une transaction
     * @param {string} reference - Référence de la transaction
     * @returns {Promise<Object>} Statut de la transaction
     */
    async checkTransactionStatus(reference) {
        try {
            const requestBody = {
                merchant_id: this.merchantId,
                merchant_secrete: this.merchantSecret,
                action: 'CHECK',
                reference: reference
            };

            const response = await axios.post(this.apiUrl, requestBody);
            return response.data;
        } catch (error) {
            console.error('Erreur lors de la vérification du statut:', error.response?.data || error.message);
            throw new Error('Échec de la vérification du statut de la transaction');
        }
    }
}

module.exports = GoFreshPayment;