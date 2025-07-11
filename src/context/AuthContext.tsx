// src/context/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

export interface UserProfile {
    collectorName: string;
    role: 'Admin' | 'Collector' | 'Viewer' | string;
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
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [permissions, setPermissions] = useState<AppPermissions | null>(null);
    const [authLoading, setAuthLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            try {
                if (user) {
                    setUser(user);
                    const userDocRef = doc(db, 'collectors', user.uid);
                    const userDocSnap = await getDoc(userDocRef);

                    if (userDocSnap.exists()) {
                        const profile = userDocSnap.data() as UserProfile;
                        setUserProfile(profile);

                        // Fetch permissions based on the user's role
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
    }, []);

    const value = { user, userProfile, permissions, authLoading };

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