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
    reports: { view: false },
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


export const onTransactionCreate = onDocumentCreated("transactions/{transactionId}", async (event) => {
    const snap = event.data;
    if (!snap) { return null; }
    const transaction = snap.data();
    const studentId = transaction.studentId;
    // Get the calculated new remaining balance from the transaction document
    const newRemainingBalance = transaction.newRemainingBalance; 

    // Ensure newRemainingBalance is a valid number
    if (typeof newRemainingBalance !== 'number' || isNaN(newRemainingBalance)) {
        logger.warn(`Transaction ${snap.id} created without a valid newRemainingBalance. Student balance not updated by Cloud Function.`);
        return null;
    }

    const studentRef = db.collection("students").doc(studentId);

    try {
        await db.runTransaction(async (t) => {
            const studentDoc = await t.get(studentRef);
            if (!studentDoc.exists) {
                logger.error(`Student document ${studentId} not found for transaction ${snap.id}. Cannot update balance.`);
                throw new Error("Student not found.");
            }
            // Directly set the remainingBalance of the student to the value calculated on the frontend
            t.update(studentRef, { remainingBalance: newRemainingBalance });
        });
        logger.info(`Student ${studentId} balance updated to ${newRemainingBalance} from new transaction ${snap.id}.`);
    } catch (error) {
        logger.error(`Failed to update student balance for transaction ${snap.id}:`, error);
    }
    return null;
});

export const onTransactionUpdate = onDocumentUpdated("transactions/{transactionId}", async (event) => {
    // Assert that event.data is not undefined after the check
    if (!event.data) { 
        logger.info(`No data in event for transaction update. Skipping.`);
        return null; 
    }
    // Now TypeScript knows event.data is defined.
    // We can also use a non-null assertion like `event.data!.before.data()` but the below is cleaner after the guard.
    const before = event.data.before.data();
    const after = event.data.after.data();

    // If studentId changes, it's a complex case. For simplicity, we ignore cross-student updates.
    // In a production app, you might revert the old balance for the old student and apply for the new.
    if (before.studentId !== after.studentId) { 
        logger.warn(`Student ID changed for transaction ${event.data.after.id}. Balance updates might be inconsistent.`);
        return null; 
    }

    // When a transaction is updated, calculate the net change in credit
    const oldCredit = Number(before.credit || 0);
    const newCredit = Number(after.credit || 0);
    const studentId = after.studentId;
    // If newCredit is higher, balanceAdjustment will be negative (e.g., old 1000, new 1500 -> adj -500)
    // If newCredit is lower, balanceAdjustment will be positive (e.g., old 1000, new 500 -> adj 500)
    const balanceAdjustment = oldCredit - newCredit; 

    // Only update if there's an actual change in credit
    if (balanceAdjustment === 0) {
        logger.info(`No change in credit for transaction ${event.data.after.id}. No student balance update needed.`);
        return null;
    }

    const studentRef = db.collection("students").doc(studentId);

    try {
        await db.runTransaction(async (t) => {
            const studentDoc = await t.get(studentRef);
            if (!studentDoc.exists) {
                logger.error(`Student document ${studentId} not found for transaction update ${event.data?.before.id}. Cannot update balance.`);
                throw new Error("Student not found.");
            }
            // Use increment to apply the calculated adjustment to the student's remaining balance
            t.update(studentRef, { remainingBalance: admin.firestore.FieldValue.increment(balanceAdjustment) });
        });
        logger.info(`Student ${studentId} balance adjusted by ${balanceAdjustment} due to transaction update ${event.data.after.id}.`);
    } catch (error) {
        logger.error(`Failed to update student balance for transaction update ${event.data.after.id}:`, error);
    }
    return null;
});


export const onTransactionDelete = onDocumentDeleted("transactions/{transactionId}", (event) => {
    const snap = event.data;
    if (!snap) { return null; }
    const deletedTransaction = snap.data();
    const studentId = deletedTransaction.studentId;
    // When a transaction is deleted, the 'credit' amount needs to be added back to the student's balance
    const creditToRestore = Number(deletedTransaction.credit || 0); 

    // Only restore if there was a credit amount
    if (creditToRestore === 0) {
        logger.info(`Deleted transaction ${snap.id} had no credit. No student balance restore needed.`);
        return null;
    }

    const studentRef = db.collection("students").doc(studentId);
    return db.runTransaction(async (transaction) => {
        const studentDoc = await transaction.get(studentRef);
        if (!studentDoc.exists) {
            logger.error(`Student document ${studentId} not found for deleted transaction ${snap.id}. Cannot restore balance.`);
            throw new Error("Student not found.");
        }
        // Add back the credit amount using increment
        transaction.update(studentRef, { remainingBalance: admin.firestore.FieldValue.increment(creditToRestore) });
    });
});