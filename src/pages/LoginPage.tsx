// src/pages/LoginPage.tsx
import React, { useState } from 'react';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { useNavigate } from 'react-router-dom';

const LoginPage: React.FC = () => {
    const [isLogin, setIsLogin] = useState(true);
    const [nameAr, setNameAr] = useState(''); // State for the user's name
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const navigate = useNavigate();

    const handleAuthAction = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError('');

        try {
            if (isLogin) {
                await signInWithEmailAndPassword(auth, email, password);
                navigate('/');
            } else {
                // --- Signup Logic ---
                if (password !== confirmPassword) {
                    setError("Passwords do not match.");
                    setIsLoading(false);
                    return;
                }
                if (!nameAr) {
                    setError("Please enter your name.");
                    setIsLoading(false);
                    return;
                }

                const userCredential = await createUserWithEmailAndPassword(auth, email, password);
                const user = userCredential.user;

                // Save the user's provided name to the database
                await setDoc(doc(db, 'users', user.uid), {
                    uid: user.uid,
                    email: user.email,
                    nameAr: nameAr, // Use the name from the input field
                    createdAt: new Date()
                });
                navigate('/');
            }
        } catch (err: any) {
            if (err.code === 'auth/email-already-in-use') {
                setError('This email address is already in use.');
            } else if (err.code === 'auth/weak-password') {
                setError('Password should be at least 6 characters long.');
            } else if (err.code === 'auth/invalid-credential') {
                 setError('Invalid credentials. Please check your email and password.');
            } else {
                setError('Failed to authenticate. Please try again.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="flex items-center justify-center min-h-screen bg-theme-light-secondary p-4" dir="rtl">
            <div className="w-full max-w-md p-8 space-y-6 bg-white rounded-lg shadow-lg">
                <h1 className="text-3xl font-bold text-center text-delft-blue">
                    {isLogin ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}
                </h1>
                <form onSubmit={handleAuthAction} className="space-y-4">
                    {/* Name field is now shown only on the signup form */}
                    {!isLogin && (
                        <input
                            type="text"
                            value={nameAr}
                            onChange={(e) => setNameAr(e.target.value)}
                            placeholder="الاسم الكامل"
                            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-lapis-lazuli"
                            required
                        />
                    )}
                    <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="البريد الإلكتروني"
                        className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-lapis-lazuli"
                        required
                    />
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="كلمة المرور"
                        className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-lapis-lazuli"
                        required
                    />
                    {!isLogin && (
                         <input
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="تأكيد كلمة المرور"
                            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-lapis-lazuli"
                            required
                        />
                    )}
                    {error && <p className="text-red-500 text-sm">{error}</p>}
                    <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full px-4 py-2 font-bold text-white bg-delft-blue rounded-lg hover:bg-polynesian-blue focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-lapis-lazuli disabled:bg-gray-400"
                    >
                        {isLoading ? 'جاري...' : (isLogin ? 'دخول' : 'إنشاء حساب')}
                    </button>
                </form>
                <button
                    onClick={() => {
                        setIsLogin(!isLogin);
                        setError('');
                    }}
                    className="w-full text-sm text-center text-polynesian-blue hover:underline"
                >
                    {isLogin ? 'ليس لديك حساب؟ إنشاء حساب جديد' : 'لديك حساب بالفعل؟ تسجيل الدخول'}
                </button>
            </div>
        </div>
    );
};

export default LoginPage;