import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  addDoc,
  updateDoc,
  collection,
  query,
  where,
  limit,
  getDocs,
  serverTimestamp
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

const VALID_SERVICES = new Set([
  'redaction-cv',
  'optimisation-cv',
  'lettre-motivation',
  'pack-essentiel',
  'pack-premium',
  'pack-express',
]);

const VALID_EXPERIENCE = new Set(['debutant', 'intermediaire', 'senior']);

function clampStr(val: unknown, max: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function sanitizeId(val: unknown, max = 80): string {
  const cleaned = clampStr(val, max).replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned;
}

async function ensureUserDocuments(user: User) {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;

  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Client', 120),
        role: 'client',
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  try {
    const privateRef = doc(db, 'users', user.uid, 'private', 'info');
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        uid: user.uid,
        email: clampStr(user.email || 'client@cvproboost.com', 254),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  await ensureUserDocuments(result.user);
  return result.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export function onAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    callback(user);
  });
}

export async function getUserPrivateInfo() {
  const user = auth.currentUser;
  if (!user) return null;
  const path = `users/${user.uid}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'private', 'info'));
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPhone(phone: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('Connexion requise.');
  const path = `users/${user.uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', user.uid, 'private', 'info'), {
      email: clampStr(user.email || '', 254),
      phone: clampStr(phone, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface CreateOrderInput {
  reference: string;
  serviceId: string;
  customerName: string;
  amount: number;
  currency: 'CDF' | 'USD';
  checkoutUrl?: string;
}

export async function createOrder(input: CreateOrderInput) {
  const user = auth.currentUser;
  if (!user) throw new Error('Veuillez vous connecter avec Google pour commander.');

  const safeRef = sanitizeId(input.reference, 80);
  if (safeRef.length < 3) throw new Error('Référence de commande invalide.');
  if (!VALID_SERVICES.has(input.serviceId)) throw new Error('Service invalide.');

  const orderPath = `orders/${safeRef}`;
  const docData: Record<string, unknown> = {
    userId: user.uid,
    reference: safeRef,
    serviceId: input.serviceId,
    customerName: clampStr(input.customerName || user.displayName || 'Client', 120),
    amount: Number(input.amount),
    currency: input.currency === 'USD' ? 'USD' : 'CDF',
    status: 'PENDING',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.checkoutUrl) {
    docData.checkoutUrl = clampStr(input.checkoutUrl, 500);
  }

  try {
    await setDoc(doc(db, 'orders', safeRef), docData);
    return safeRef;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, orderPath);
  }
}

export async function getOrder(reference: string) {
  const safeRef = sanitizeId(reference, 80);
  if (!safeRef) return null;
  const orderPath = `orders/${safeRef}`;
  try {
    const snap = await getDoc(doc(db, 'orders', safeRef));
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, orderPath);
  }
}

export async function updateOrderStatus(
  reference: string,
  status: 'CONFIRMED' | 'COMPLETED' | 'FAILED'
) {
  const user = auth.currentUser;
  if (!user) return;
  const safeRef = sanitizeId(reference, 80);
  if (!safeRef) return;
  const orderPath = `orders/${safeRef}`;
  try {
    const existing = await getDoc(doc(db, 'orders', safeRef));
    if (!existing.exists()) return;
    const current = existing.data();
    if (current.status === 'COMPLETED' || current.status === status) return;
    await updateDoc(doc(db, 'orders', safeRef), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderPath);
  }
}

export async function listMyOrders() {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'orders';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', user.uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface QuestionnaireInput {
  orderReference?: string;
  name: string;
  email: string;
  phone: string;
  serviceId: string;
  experience: string;
  secteur: string;
  objectifs: string;
  exigences?: string;
  parcours: string;
  formation: string;
  competences: string;
  interets?: string;
  commentaires?: string;
  cvFileName?: string;
  offreFileName?: string;
}

export async function submitQuestionnaire(input: QuestionnaireInput) {
  const user = auth.currentUser;
  if (!user) throw new Error('Veuillez vous connecter avec Google pour envoyer votre questionnaire.');

  const serviceId = VALID_SERVICES.has(input.serviceId) ? input.serviceId : 'optimisation-cv';
  const experience = VALID_EXPERIENCE.has(input.experience) ? input.experience : 'debutant';

  const payload: Record<string, unknown> = {
    userId: user.uid,
    name: clampStr(input.name, 120),
    email: clampStr(input.email, 254),
    phone: clampStr(input.phone, 40),
    serviceId,
    experience,
    secteur: clampStr(input.secteur, 150),
    objectifs: clampStr(input.objectifs, 3000),
    parcours: clampStr(input.parcours, 8000),
    formation: clampStr(input.formation, 4000),
    competences: clampStr(input.competences, 4000),
    createdAt: serverTimestamp(),
  };

  if (input.orderReference) payload.orderReference = clampStr(input.orderReference, 80);
  if (input.exigences) payload.exigences = clampStr(input.exigences, 3000);
  if (input.interets) payload.interets = clampStr(input.interets, 2000);
  if (input.commentaires) payload.commentaires = clampStr(input.commentaires, 3000);
  if (input.cvFileName) payload.cvFileName = clampStr(input.cvFileName, 255);
  if (input.offreFileName) payload.offreFileName = clampStr(input.offreFileName, 255);

  const path = 'questionnaires';
  try {
    const docRef = await addDoc(collection(db, path), payload);
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listMyQuestionnaires() {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'questionnaires';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', user.uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

declare global {
  interface Window {
    CVProFirebase: Record<string, unknown>;
  }
}

window.CVProFirebase = {
  auth,
  db,
  onAuthChange,
  signInWithGoogle,
  signOutUser,
  getCurrentUser: () => auth.currentUser,
  getUserPrivateInfo,
  saveUserPhone,
  createOrder,
  getOrder,
  updateOrderStatus,
  listMyOrders,
  submitQuestionnaire,
  listMyQuestionnaires,
};
