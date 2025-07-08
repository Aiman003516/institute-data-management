import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';

// A simple user icon for the placeholder
const UserIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="w-12 h-12 text-gray-400" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
    </svg>
);


const SettingsPage: React.FC = () => {
    const { user, userProfile } = useAuth();
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const handlePasswordChange = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setSuccess(null);

        if (newPassword !== confirmPassword) {
            setError("The new passwords do not match.");
            return;
        }

        if (!user) {
            setError("You must be logged in to change your password.");
            return;
        }

        setIsLoading(true);
        const credential = EmailAuthProvider.credential(user.email!, currentPassword);

        try {
            await reauthenticateWithCredential(user, credential);
            await updatePassword(user, newPassword);

            setSuccess("Password updated successfully!");
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch (err: any) {
            if (err.code === 'auth/wrong-password') {
                setError("The current password you entered is incorrect.");
            } else if (err.code === 'auth/weak-password') {
                setError("The new password must be at least 6 characters long.");
            } else {
                setError("An error occurred. Please try again.");
                console.error(err);
            }
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="max-w-md mx-auto mt-4" dir="rtl">
            <div className="bg-white p-8 rounded-xl shadow-lg border">
                {/* Profile Info Section */}
                <div className="flex flex-col items-center mb-6">
                    <div className="w-24 h-24 bg-gray-200 rounded-full flex items-center justify-center mb-3">
                        <UserIcon />
                    </div>
                    <h2 className="text-xl font-bold text-theme-dark-primary">{userProfile?.nameAr || '...'}</h2>
                    <p className="text-sm text-gray-500">{user?.email || '...'}</p>
                </div>

                <hr className="my-6" />
                
                {/* Change Password Section */}
                <div>
                    <h3 className="text-lg font-semibold mb-4 text-center">تغيير كلمة المرور</h3>
                    <form onSubmit={handlePasswordChange} className="space-y-4">
                        <input
                            type="password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="كلمة المرور الحالية"
                            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-delft-blue"
                            required
                        />
                        <input
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="كلمة المرور الجديدة"
                            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-delft-blue"
                            required
                        />
                        <input
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="تأكيد كلمة المرور الجديدة"
                            className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-delft-blue"
                            required
                        />

                        {error && <p className="text-red-500 text-sm text-center bg-red-100 p-2 rounded-md">{error}</p>}
                        {success && <p className="text-green-600 text-sm text-center bg-green-100 p-2 rounded-md">{success}</p>}

                        <button
                            type="submit"
                            disabled={isLoading}
                            className="w-full px-4 py-2 font-bold text-white bg-delft-blue rounded-lg hover:bg-polynesian-blue focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-lapis-lazuli disabled:bg-gray-400"
                        >
                            {isLoading ? 'جاري التحديث...' : 'تحديث كلمة المرور'}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
};

export default SettingsPage;