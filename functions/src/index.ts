// In functions/src/index.ts

import {setGlobalOptions} from "firebase-functions/v2";
import {onCall} from "firebase-functions/v2/https";
import * as admin from "firebase-admin";

// Initialize the Firebase Admin SDK
admin.initializeApp();
const db = admin.firestore();

// Set global options for the functions
setGlobalOptions({ maxInstances: 10 });

/**
 * Cloud Function to add multiple bank entries in a single batch.
 * This function uses the Admin SDK, which bypasses all security rules.
 */
export const bulkAddBanks = onCall(async (request) => {
  // 1. Ensure the user is authenticated before proceeding.
  if (!request.auth) {
    throw new Error("Authentication required: The function must be called by an authenticated user.");
  }

  const banks = request.data.banks;
  const createdBy = request.auth.uid; // Get the UID from the authenticated user

  // 2. Validate the incoming data.
  if (!Array.isArray(banks) || banks.length === 0) {
    throw new Error("Invalid argument: The function must be called with a non-empty 'banks' array.");
  }

  // 3. Create a Firestore batch write.
  const batch = db.batch();

  banks.forEach((bank: any) => {
    // Remove temporary validation fields from the client-side
    const { validationStatus, validationErrors, ...bankData } = bank;
    const docRef = db.collection("banks").doc(); // Auto-generate a new document ID

    // Add the bank data to the batch, ensuring 'createdBy' is set correctly.
    batch.set(docRef, {
      ...bankData,
      createdBy: createdBy,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });

  // 4. Commit the batch to the database.
  try {
    await batch.commit();
    return {
      status: "success",
      message: `Successfully added ${banks.length} bank entries.`,
    };
  } catch (error) {
    console.error("Error committing batch:", error);
    throw new Error("An internal error occurred while adding the bank entries.");
  }
});

// You can add your other functions (like bulkAddUsers) here as well.