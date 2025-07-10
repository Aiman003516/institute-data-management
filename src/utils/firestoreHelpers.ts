// src/utils/firestoreHelpers.ts
import { db } from '../firebase'; // Make sure this path is correct
import { collection, query, where, getDocs, limit } from 'firebase/firestore';

/**
 * Checks if a document ID is referenced in other collections.
 * @param references An array of objects, each specifying a collection to check.
 * @param id The ID to look for.
 * @returns The user-friendly label of the first collection where a reference is found, or null if no reference is found.
 */
export const findReference = async (
    references: { collectionName: string; fieldName: string; label: string }[],
    id: string
): Promise<string | null> => {
    for (const ref of references) {
        const q = query(
            collection(db, ref.collectionName),
            where(ref.fieldName, "==", id),
            limit(1) // We only need to know if at least one exists
        );
        const snapshot = await getDocs(q);
        if (!snapshot.empty) {
            return ref.label; // Return the user-friendly label
        }
    }
    return null;
};