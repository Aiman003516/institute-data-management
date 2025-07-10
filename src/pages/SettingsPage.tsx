// src/pages/SettingsPage.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { useAuth, type AppPermissions } from '../context/AuthContext';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { db } from '../firebase';
import { collection, doc, getDocs, setDoc, getDoc } from 'firebase/firestore';

// --- Interfaces ---
type RolePermissions = {
    id: string;
    permissions: AppPermissions;
};

// --- Icons ---
const UserIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="w-12 h-12 text-gray-400" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" /></svg>;
const SaveIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>;

const SettingsPage: React.FC = () => {
    // --- State for Password Change ---
    const { user, userProfile } = useAuth();
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [pwdError, setPwdError] = useState<string | null>(null);
    const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);
    const [isPwdLoading, setIsPwdLoading] = useState(false);

    // --- State for Permissions Management ---
    const [permissionsData, setPermissionsData] = useState<RolePermissions[]>([]);
    const [selectedRole, setSelectedRole] = useState<string>('');
    const [isPermLoading, setIsPermLoading] = useState(false);
    const [permError, setPermError] = useState<string | null>(null);
    const [permSuccess, setPermSuccess] = useState<string | null>(null);

    // --- State for System Settings ---
    const [monthlyDebit, setMonthlyDebit] = useState<number>(0);
    const [isSysSettingsLoading, setIsSysSettingsLoading] = useState(false);
    const [sysSettingsSuccess, setSysSettingsSuccess] = useState<string | null>(null);
    const [sysSettingsError, setSysSettingsError] = useState<string | null>(null);

    const fetchPermissions = useCallback(async () => {
        if (userProfile?.role !== 'Admin') return;
        setIsPermLoading(true);
        try {
            const permissionsSnapshot = await getDocs(collection(db, 'permissions'));
            const allPermissions = permissionsSnapshot.docs.map(doc => ({
                id: doc.id,
                permissions: doc.data() as AppPermissions
            }));
            setPermissionsData(allPermissions);
            const defaultRole = allPermissions.find(p => p.id !== 'Admin');
            if (defaultRole) {
                setSelectedRole(defaultRole.id);
            }
        } catch (error) {
            console.error("Error fetching permissions:", error);
            setPermError("Failed to load permissions data.");
        } finally {
            // FIXED: Ensure loading is always set to false
            setIsPermLoading(false);
        }
    }, [userProfile?.role]);

    const fetchSystemSettings = useCallback(async () => {
        if (userProfile?.role !== 'Admin') return;
        setIsSysSettingsLoading(true);
        try {
            const settingsRef = doc(db, 'settings', 'system');
            const settingsSnap = await getDoc(settingsRef);
            if (settingsSnap.exists()) {
                setMonthlyDebit(settingsSnap.data().monthlyDebit || 0);
            }
        } catch (error) {
            console.error("Error fetching system settings:", error);
            setSysSettingsError("Failed to load system settings.");
        } finally {
            // FIXED: Ensure loading is always set to false
            setIsSysSettingsLoading(false);
        }
    }, [userProfile?.role]);

    useEffect(() => {
        if (userProfile?.role === 'Admin') {
            fetchPermissions();
            fetchSystemSettings();
        }
    }, [userProfile?.role, fetchPermissions, fetchSystemSettings]);

    const handlePasswordChange = async (e: React.FormEvent) => {
        e.preventDefault();
        setPwdError(null);
        setPwdSuccess(null);
        if (newPassword !== confirmPassword) {
            setPwdError("The new passwords do not match.");
            return;
        }
        if (!user || !user.email) {
            setPwdError("You must be logged in to change your password.");
            return;
        }
        setIsPwdLoading(true);
        const credential = EmailAuthProvider.credential(user.email, currentPassword);
        try {
            await reauthenticateWithCredential(user, credential);
            await updatePassword(user, newPassword);
            setPwdSuccess("Password updated successfully!");
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch (err: any) {
            if (err.code === 'auth/wrong-password') {
                setPwdError("The current password you entered is incorrect.");
            } else {
                setPwdError("An error occurred. Please try again.");
            }
        } finally {
            setIsPwdLoading(false);
        }
    };

    const handlePermissionChange = (module: keyof AppPermissions, key: string) => {
        setPermissionsData(currentData =>
            currentData.map(rolePerm => {
                if (rolePerm.id === selectedRole) {
                    const updatedPermissions = { ...rolePerm.permissions };
                    (updatedPermissions[module] as any)[key] = !(updatedPermissions[module] as any)[key];
                    return { ...rolePerm, permissions: updatedPermissions };
                }
                return rolePerm;
            })
        );
    };
    
    const handleSavePermissions = async () => {
        if (!selectedRole) { setPermError("No role selected."); return; }
        const roleDataToSave = permissionsData.find(p => p.id === selectedRole);
        if (!roleDataToSave) { setPermError("Could not find data for the selected role."); return; }

        setIsPermLoading(true);
        setPermError(null);
        setPermSuccess(null);
        try {
            const permDocRef = doc(db, 'permissions', selectedRole);
            await setDoc(permDocRef, roleDataToSave.permissions);
            setPermSuccess(`Permissions for '${selectedRole}' updated successfully!`);
            setTimeout(() => setPermSuccess(null), 3000);
        } catch (error) {
            console.error("Error saving permissions:", error);
            setPermError("Failed to save permissions.");
        } finally {
            setIsPermLoading(false);
        }
    };

    const handleSaveSystemSettings = async () => {
        if (userProfile?.role !== 'Admin') return;
        setIsSysSettingsLoading(true);
        setSysSettingsSuccess(null);
        setSysSettingsError(null);
        try {
            const settingsRef = doc(db, 'settings', 'system');
            await setDoc(settingsRef, { monthlyDebit: Number(monthlyDebit) }, { merge: true });
            setSysSettingsSuccess("System settings saved successfully!");
            setTimeout(() => setSysSettingsSuccess(null), 3000);
        } catch (error) {
            console.error("Error saving system settings:", error);
            setSysSettingsError("Failed to save settings.");
        } finally {
            setIsSysSettingsLoading(false);
        }
    };
    
    const selectedRolePermissions = permissionsData.find(p => p.id === selectedRole)?.permissions;

    return (
        <div className="max-w-4xl mx-auto mt-4 space-y-8" dir="rtl">
            <div className="bg-white p-8 rounded-xl shadow-lg border max-w-md mx-auto">
                <div className="flex flex-col items-center mb-6">
                    <div className="w-24 h-24 bg-gray-200 rounded-full flex items-center justify-center mb-3"><UserIcon /></div>
                    <h2 className="text-xl font-bold text-theme-dark-primary">{userProfile?.collectorName || '...'}</h2>
                    <p className="text-sm text-gray-500">{user?.email || '...'}</p>
                    <p className="text-sm font-bold text-polynesian-blue mt-1">{userProfile?.role || '...'}</p>
                </div>
                <hr className="my-6" />
                <div>
                    <h3 className="text-lg font-semibold mb-4 text-center">تغيير كلمة المرور</h3>
                    <form onSubmit={handlePasswordChange} className="space-y-4">
                        <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="كلمة المرور الحالية" className="w-full px-4 py-2 border rounded-lg" required />
                        <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="كلمة المرور الجديدة" className="w-full px-4 py-2 border rounded-lg" required />
                        <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="تأكيد كلمة المرور الجديدة" className="w-full px-4 py-2 border rounded-lg" required />
                        {pwdError && <p className="text-red-500 text-sm text-center bg-red-100 p-2 rounded-md">{pwdError}</p>}
                        {pwdSuccess && <p className="text-green-600 text-sm text-center bg-green-100 p-2 rounded-md">{pwdSuccess}</p>}
                        <button type="submit" disabled={isPwdLoading} className="w-full px-4 py-2 font-bold text-white bg-delft-blue rounded-lg hover:bg-polynesian-blue disabled:bg-gray-400">{isPwdLoading ? 'جاري التحديث...' : 'تحديث كلمة المرور'}</button>
                    </form>
                </div>
            </div>

            {userProfile?.role === 'Admin' && (
                <>
                    <div className="bg-white p-8 rounded-xl shadow-lg border">
                        <h3 className="text-xl font-bold mb-6 text-center text-theme-dark-primary">إعدادات النظام</h3>
                        <div className="space-y-4">
                            <div>
                                <label htmlFor="monthlyDebit" className="block text-sm font-medium text-gray-700 mb-1">القسط الشهري الافتراضي (مدين)</label>
                                <input type="number" id="monthlyDebit" value={monthlyDebit || ''} onChange={(e) => setMonthlyDebit(Number(e.target.value))} className="w-full px-4 py-2 border rounded-lg" placeholder="e.g., 1000" />
                            </div>
                            {sysSettingsError && <p className="text-red-500 text-sm text-center bg-red-100 p-2 rounded-md">{sysSettingsError}</p>}
                            {sysSettingsSuccess && <p className="text-green-600 text-sm text-center bg-green-100 p-2 rounded-md">{sysSettingsSuccess}</p>}
                            <button onClick={handleSaveSystemSettings} disabled={isSysSettingsLoading} className="w-full flex items-center justify-center gap-2 px-4 py-3 font-bold text-white bg-theme-accent-green rounded-lg hover:bg-green-700 disabled:bg-gray-400">
                                <SaveIcon />
                                {isSysSettingsLoading ? 'جاري الحفظ...' : 'حفظ إعدادات النظام'}
                            </button>
                        </div>
                    </div>

                    <div className="bg-white p-8 rounded-xl shadow-lg border">
                        <h3 className="text-xl font-bold mb-4 text-center text-theme-dark-primary">إدارة الصلاحيات</h3>
                        <div className="flex items-center gap-4 mb-6 p-4 bg-gray-50 rounded-lg">
                            <label htmlFor="role-select" className="font-semibold">اختر دورًا لتحريره:</label>
                            <select id="role-select" value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)} className="p-2 border rounded-md bg-white flex-grow">
                                {permissionsData.filter(p => p.id !== 'Admin').map(role => (<option key={role.id} value={role.id}>{role.id}</option>))}
                            </select>
                        </div>
                        {isPermLoading && <div className="text-center">جاري تحميل الصلاحيات...</div>}
                        {selectedRolePermissions && (
                            <div className="space-y-4">
                                {Object.keys(selectedRolePermissions).map((module) => (
                                    <fieldset key={module} className="border p-4 rounded-lg">
                                        <legend className="text-lg font-semibold px-2 capitalize">{module}</legend>
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
                                            {Object.keys(selectedRolePermissions[module as keyof AppPermissions]).map(key => (
                                                <label key={key} className="flex items-center gap-2 cursor-pointer">
                                                    <input type="checkbox" checked={selectedRolePermissions[module as keyof AppPermissions][key]} onChange={() => handlePermissionChange(module as keyof AppPermissions, key)} className="w-5 h-5" />
                                                    <span className="capitalize">{key}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </fieldset>
                                ))}
                            </div>
                        )}
                        <div className="mt-6">
                            {permError && <p className="text-red-500 text-sm text-center bg-red-100 p-2 rounded-md mb-4">{permError}</p>}
                            {permSuccess && <p className="text-green-600 text-sm text-center bg-green-100 p-2 rounded-md mb-4">{permSuccess}</p>}
                            <button onClick={handleSavePermissions} disabled={isPermLoading || !selectedRole} className="w-full flex items-center justify-center gap-2 px-4 py-3 font-bold text-white bg-theme-accent-green rounded-lg hover:bg-green-700 disabled:bg-gray-400">
                                <SaveIcon />
                                {isPermLoading ? 'جاري الحفظ...' : `حفظ التغييرات لدور '${selectedRole}'`}
                            </button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default SettingsPage;