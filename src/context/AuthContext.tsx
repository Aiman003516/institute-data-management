// src/context/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect, type ReactNode, useCallback } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

export interface UserProfile {
    collectorName: string;
    role: 'Admin' | 'Collector' | 'Viewer' | string;
    photoURL?: string; // Added photoURL to the UserProfile interface
}

export interface ModulePermissions {
    view: boolean;
    add: boolean;
    edit: boolean;
    delete: boolean;
    bulkAdd?: boolean; // Added for Banks and Students
    viewReport?: boolean; // Added for Students
    [key: string]: boolean | undefined; // Allow for optional keys
}

export interface AppPermissions {
    branches: ModulePermissions;
    collectors: ModulePermissions;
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
    refreshUserProfile: () => Promise<void>; // Added refreshUserProfile function
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [permissions, setPermissions] = useState<AppPermissions | null>(null);
    const [authLoading, setAuthLoading] = useState(true);

    // Function to fetch and set user profile
    const fetchUserProfile = useCallback(async (firebaseUser: User) => {
        const userDocRef = doc(db, 'collectors', firebaseUser.uid);
        const userDocSnap = await getDoc(userDocRef);

        if (userDocSnap.exists()) {
            const profile = userDocSnap.data() as UserProfile;
            setUserProfile(profile);
            console.log("AuthContext: UserProfile loaded:", profile.role, profile);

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

    // Function to refresh user profile explicitly
    const refreshUserProfile = useCallback(async () => {
        if (auth.currentUser) {
            // Force a refresh of the user's ID token to ensure latest claims are picked up
            await auth.currentUser.reload();
            const refreshedUser = auth.currentUser;
            if (refreshedUser) {
                // If using custom claims, this will also refresh them in the token
                // For Firestore data, we need to explicitly refetch the document
                await fetchUserProfile(refreshedUser);
            }
        }
    }, [fetchUserProfile]);


    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            try {
                if (user) {
                    setUser(user);
                    // Use the centralized fetchUserProfile function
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
    }, [fetchUserProfile]); // Depend on fetchUserProfile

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