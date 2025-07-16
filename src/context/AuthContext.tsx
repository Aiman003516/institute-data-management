// src/context/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect, type ReactNode, useCallback } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

/**
 * UPDATED: Enriched UserProfile to include more standard user data.
 * This makes the userProfile object more useful across the application.
 */
export interface UserProfile {
    uid: string;
    email: string;
    collectorName: string; // Kept for consistency with your Firestore documents
    displayName?: string; // Standard Firebase Auth display name
    role: 'Admin' | 'Collector' | 'Viewer' | string;
    photoURL?: string;
}

export interface ModulePermissions {
    view: boolean;
    add: boolean;
    edit: boolean;
    delete: boolean;
    bulkAdd?: boolean;
    viewReport?: boolean;
    [key: string]: boolean | undefined;
}

/**
 * FIXED: Corrected a typo in the `collectors` property.
 * It was "ModuleModulePermissions", now it is "ModulePermissions".
 */
export interface AppPermissions {
    branches: ModulePermissions;
    collectors: ModulePermissions; // Fix applied here
    batches: ModulePermissions;
    students: ModulePermissions;
    transactions: ModulePermissions;
    banks: ModulePermissions;
    reports: { view: boolean; };
}

interface AuthContextType {
    user: User | null;
    userProfile: UserProfile | null;
    permissions: AppPermissions | null;
    authLoading: boolean;
    refreshUserProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [permissions, setPermissions] = useState<AppPermissions | null>(null);
    const [authLoading, setAuthLoading] = useState(true);

    const fetchUserProfile = useCallback(async (firebaseUser: User) => {
        const userDocRef = doc(db, 'collectors', firebaseUser.uid);
        const userDocSnap = await getDoc(userDocRef);

        if (userDocSnap.exists()) {
            const firestoreProfile = userDocSnap.data();
            
            // Combine data from Auth and Firestore for a complete profile
            const profile: UserProfile = {
                uid: firebaseUser.uid,
                email: firebaseUser.email || '',
                displayName: firebaseUser.displayName || firestoreProfile.collectorName,
                collectorName: firestoreProfile.collectorName,
                role: firestoreProfile.role,
                photoURL: firestoreProfile.photoURL || firebaseUser.photoURL,
            };
            setUserProfile(profile);

            if (profile.role) {
                const permDocRef = doc(db, 'permissions', profile.role);
                const permDocSnap = await getDoc(permDocRef);
                if (permDocSnap.exists()) {
                    setPermissions(permDocSnap.data() as AppPermissions);
                } else {
                    console.warn(`Permissions document for role '${profile.role}' not found.`);
                    setPermissions(null);
                }
            }
        } else {
            console.warn("User profile not found in Firestore 'collectors' collection.");
            setUserProfile(null);
            setPermissions(null);
        }
    }, []);

    const refreshUserProfile = useCallback(async () => {
        const currentUser = auth.currentUser;
        if (currentUser) {
            await currentUser.reload();
            await fetchUserProfile(currentUser);
        }
    }, [fetchUserProfile]);


    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            try {
                if (user) {
                    setUser(user);
                    await fetchUserProfile(user);
                } else {
                    setUser(null);
                    setUserProfile(null);
                    setPermissions(null);
                }
            } catch (error: any) {
                console.error("AuthContext Error: Failed to fetch user data or permissions.", error);
                setUser(null);
                setUserProfile(null);
                setPermissions(null);
            } finally {
                setAuthLoading(false);
            }
        });

        return () => unsubscribe();
    }, [fetchUserProfile]);

    const value = { user, userProfile, permissions, authLoading, refreshUserProfile };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};