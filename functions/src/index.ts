// functions/src/index.ts
import { setGlobalOptions } from "firebase-functions/v2";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import {
    onDocumentCreated,
    onDocumentUpdated,
    onDocumentDeleted,
} from "firebase-functions/v2/firestore";
import * as admin from "firebase-admin";
import * as logger from "firebase-functions/logger";

// Initialize the Firebase Admin SDK
admin.initializeApp();
const db = admin.firestore();

// Set global options for the functions
setGlobalOptions({ region: "us-central1", maxInstances: 10 });

// --- NEW: Define a default, locked-down set of permissions for any new user. ---
const defaultPermissions = {
    branches: { view: false, add: false, edit: false, delete: false },
    collectors: { view: false, add: false, edit: false, delete: false },
    batches: { view: false, add: false, edit: false, delete: false },
    students: { view: false, add: false, edit: false, delete: false, bulkAdd: false, viewReport: false },
    transactions: { view: false, add: false, edit: false, delete: false },
    banks: { view: false, add: false, edit: false, delete: false, bulkAdd: false },
};

/**
 * Creates a new user in Firebase Auth and a corresponding profile in Firestore.
 * This function can only be called by an authenticated user with the 'Admin' role.
 */
export const createCollectorUser = onCall(async (request) => {
    // 1. Check if the user making the request is authenticated.
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "You must be logged in to perform this action.");
    }

    // 2. Verify the calling user is an Admin by checking their role in Firestore.
    const callerUid = request.auth.uid;
    const callerDocRef = db.collection("collectors").doc(callerUid);
    
    try {
        const callerDoc = await callerDocRef.get();
        if (!callerDoc.exists || callerDoc.data()?.role !== "Admin") {
            throw new HttpsError(
                "permission-denied",
                "You do not have permission to create new users."
            );
        }
    } catch (error) {
        logger.error("Admin check failed", error);
        throw new HttpsError("internal", "Failed to verify your user role.");
    }
    
    // 3. Get the data for the new user.
    const { email, password, collectorName, role, branchId, collectorCode } = request.data;
    if (!(email && password && collectorName && role && branchId && collectorCode)) {
         throw new HttpsError("invalid-argument", "Missing required fields for the new user.");
    }

    // 4. Create the new user in Firebase Authentication.
    try {
        const userRecord = await admin.auth().createUser({
            email: email,
            password: password,
            displayName: collectorName,
        });

        // 5. Create the new user's profile document in the 'collectors' collection.
        // MODIFIED: The user is created with default (disabled) permissions.
        // An admin must enable their permissions from the Settings page.
        await db.collection("collectors").doc(userRecord.uid).set({
            collectorName, 
            collectorCode, 
            email, 
            branchId,
            role, // Set the role for the new user (e.g., 'Collector', 'Viewer')
            permissions: defaultPermissions, // Assign default, disabled permissions
            createdBy: callerUid,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        return { success: true, message: "User created successfully! Please set their permissions.", uid: userRecord.uid };

    } catch (error: any) {
        if (error.code === 'auth/email-already-exists') {
             throw new HttpsError("already-exists", "This email is already in use by another account.");
        }
        logger.error("Error creating user:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the user.");
    }
});


// --- BULK DATA & FINANCIAL FUNCTIONS ---
// (The functions below are unchanged)

export const bulkAddBanks = onCall(async (request) => {
  if (!request.auth) { throw new HttpsError("unauthenticated", "Authentication required."); }
  const banks = request.data.banks;
  const createdBy = request.auth.uid;
  if (!Array.isArray(banks) || banks.length === 0) { throw new HttpsError("invalid-argument", "'banks' must be a non-empty array.");}
  const batch = db.batch();
  banks.forEach((bank: any) => {
    const { validationStatus, validationErrors, ...bankData } = bank;
    const docRef = db.collection("banks").doc();
    batch.set(docRef, { ...bankData, createdBy: createdBy, createdAt: admin.firestore.FieldValue.serverTimestamp() });
  });
  try {
    await batch.commit();
    return { status: "success", message: `Successfully added ${banks.length} bank entries.` };
  } catch (error) {
    logger.error("Error committing batch:", error);
    throw new HttpsError("internal", "Internal error while adding bank entries.");
  }
});

const updateStudentBalance = (studentId: string, amount: number) => {
    if (!studentId || isNaN(amount)) { logger.log("Balance update skipped", { studentId, amount }); return null; }
    const studentRef = db.collection("students").doc(studentId);
    return db.runTransaction(async (transaction) => {
        const studentDoc = await transaction.get(studentRef);
        if (!studentDoc.exists) { throw new Error(`Student document ${studentId} not found.`); }
        const currentBalance = Number(studentDoc.data()?.remainingBalance || 0);
        const newBalance = currentBalance + amount;
        transaction.update(studentRef, { remainingBalance: newBalance });
    });
};

export const onTransactionCreate = onDocumentCreated("transactions/{transactionId}", (event) => {
    const snap = event.data;
    if (!snap) { return null; }
    const transaction = snap.data();
    const amountToUpdate = Number(transaction.debit || 0) - Number(transaction.credit || 0);
    return updateStudentBalance(transaction.studentId, amountToUpdate);
});

export const onTransactionUpdate = onDocumentUpdated("transactions/{transactionId}", (event) => {
    if (!event.data) { return null; }
    const before = event.data.before.data();
    const after = event.data.after.data();
    if (before.studentId !== after.studentId) { return null; }
    const oldImpact = Number(before.debit || 0) - Number(before.credit || 0);
    const newImpact = Number(after.debit || 0) - Number(after.credit || 0);
    const amountToUpdate = newImpact - oldImpact;
    return updateStudentBalance(after.studentId, amountToUpdate);
});

export const onTransactionDelete = onDocumentDeleted("transactions/{transactionId}", (event) => {
    const snap = event.data;
    if (!snap) { return null; }
    const deletedTransaction = snap.data();
    const amountToUpdate = Number(deletedTransaction.credit || 0) - Number(deletedTransaction.debit || 0);
    return updateStudentBalance(deletedTransaction.studentId, amountToUpdate);
});