// src/context/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

interface UserProfile {
    nameAr: string;
}

interface AuthContextType {
    user: User | null;
    userProfile: UserProfile | null;
    authLoading: boolean; // This is the important state
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [authLoading, setAuthLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            if (user) {
                setUser(user);
                const userDocRef = doc(db, 'users', user.uid);
                const userDocSnap = await getDoc(userDocRef);

                if (userDocSnap.exists()) {
                    const profile = userDocSnap.data() as UserProfile;
                    setUserProfile(profile);
                } else {
                    console.warn("User profile not yet found in Firestore.");
                    setUserProfile(null);
                }
            } else {
                setUser(null);
                setUserProfile(null);
            }
            // This tells the app that the initial auth check is complete
            setAuthLoading(false);
        });

        return () => unsubscribe();
    }, []);

    const value = { user, userProfile, authLoading };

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
