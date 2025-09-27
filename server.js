const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const GoFreshPayment = require('./payment');

const app = express();
const paymentService = new GoFreshPayment();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('.')); // Serve static files

// MongoDB Atlas connection
mongoose.connect('mongodb+srv://marume:Anikulapo0@infini.ywvovbm.mongodb.net/?retryWrites=true&w=majority&appName=INFINI', {
    useNewUrlParser: true,
    useUnifiedTopology: true,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
})
.then(() => console.log('Connecté à MongoDB Atlas avec succès'))
.catch(err => console.error('Erreur de connexion MongoDB Atlas:', err));

// User Schema
const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true }
});

const User = mongoose.model('User', userSchema);

// Register endpoint
app.post('/api/register', async (req, res) => {
    try {
        const { username, email, password } = req.body;
        const user = new User({ username, email, password });
        await user.save();
        res.status(201).json({ message: 'User registered successfully' });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// Delete all users endpoint
app.delete('/api/users/delete-all', async (req, res) => {
    try {
        const result = await User.deleteMany({});
        res.status(200).json({ 
            message: 'Tous les utilisateurs ont été supprimés avec succès',
            deletedCount: result.deletedCount 
        });
    } catch (error) {
        console.error('Erreur lors de la suppression des utilisateurs:', error);
        res.status(500).json({ 
            error: 'Une erreur est survenue lors de la suppression des utilisateurs' 
        });
    }
});

// Schéma de transaction
const transactionSchema = new mongoose.Schema({
    reference: { type: String, required: true, unique: true },
    amount: { type: Number, required: true },
    currency: { type: String, required: true },
    customerNumber: { type: String, required: true },
    method: { type: String, required: true },
    status: { type: String, default: 'PENDING' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

const Transaction = mongoose.model('Transaction', transactionSchema);

// Route pour initier un paiement
app.post('/api/payment/initiate', async (req, res) => {
    try {
        const { amount, currency, customerNumber, firstname, lastname, email, method } = req.body;
        
        // Validation des données
        if (!amount || !currency || !customerNumber || !method) {
            return res.status(400).json({ error: 'Veuillez fournir toutes les informations requises' });
        }
        
        // Vérifier que la méthode de paiement est valide
        const validMethods = ['AIRTEL', 'ORANGE', 'MPESA', 'AFRIMONEY'];
        if (!validMethods.includes(method)) {
            return res.status(400).json({ error: 'Méthode de paiement non valide' });
        }
        
        // URL de callback pour les notifications de paiement
        const callbackUrl = `${req.protocol}://${req.get('host')}/api/payment/callback`;
        
        // Initier le paiement
        const paymentResponse = await paymentService.initiatePayment({
            amount,
            currency,
            customerNumber,
            firstname,
            lastname,
            email,
            method,
            callbackUrl
        });
        
        // Enregistrer la transaction dans la base de données
        const transaction = new Transaction({
            reference: paymentResponse.reference || paymentService.generateReference(),
            amount,
            currency,
            customerNumber,
            method,
            status: paymentResponse.status || 'PENDING'
        });
        
        await transaction.save();
        
        res.status(200).json({
            success: true,
            message: 'Paiement initié avec succès',
            data: paymentResponse,
            transactionId: transaction._id
        });
    } catch (error) {
        console.error('Erreur lors de l\'initiation du paiement:', error);
        res.status(500).json({ error: 'Une erreur est survenue lors de l\'initiation du paiement' });
    }
});

// Route pour vérifier le statut d'une transaction
app.get('/api/payment/status/:reference', async (req, res) => {
    try {
        const { reference } = req.params;
        
        // Vérifier le statut dans la base de données
        const transaction = await Transaction.findOne({ reference });
        
        if (!transaction) {
            return res.status(404).json({ error: 'Transaction non trouvée' });
        }
        
        // Vérifier le statut auprès de GoFreshPay
        const statusResponse = await paymentService.checkTransactionStatus(reference);
        
        // Mettre à jour le statut dans la base de données si nécessaire
        if (statusResponse.status && statusResponse.status !== transaction.status) {
            transaction.status = statusResponse.status;
            transaction.updatedAt = Date.now();
            await transaction.save();
        }
        
        res.status(200).json({
            success: true,
            data: {
                reference: transaction.reference,
                amount: transaction.amount,
                currency: transaction.currency,
                method: transaction.method,
                status: transaction.status,
                createdAt: transaction.createdAt,
                updatedAt: transaction.updatedAt
            }
        });
    } catch (error) {
        console.error('Erreur lors de la vérification du statut:', error);
        res.status(500).json({ error: 'Une erreur est survenue lors de la vérification du statut' });
    }
});

// Route pour le callback de paiement
app.post('/api/payment/callback', async (req, res) => {
    try {
        const { reference, status } = req.body;
        
        // Mettre à jour le statut de la transaction
        const transaction = await Transaction.findOne({ reference });
        
        if (transaction) {
            transaction.status = status;
            transaction.updatedAt = Date.now();
            await transaction.save();
        }
        
        res.status(200).json({ success: true });
    } catch (error) {
        console.error('Erreur lors du traitement du callback:', error);
        res.status(500).json({ error: 'Une erreur est survenue lors du traitement du callback' });
    }
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});