// src/pages/SettingsPage.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth, type AppPermissions, type UserProfile } from '../context/AuthContext';
import { type User, EmailAuthProvider, reauthenticateWithCredential, updatePassword, updateProfile } from 'firebase/auth';
import { db, storage } from '../firebase';
import { collection, doc, getDocs, setDoc, getDoc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import SearchableSelect from '../components/common/SearchableSelect';

// --- Interfaces ---
type RolePermissions = { id: string; permissions: AppPermissions; };
interface CollectorInfo { id: string; collectorName: string; email: string; role: string; }

// --- Helper Data & Components ---
const roleTranslations: { [key: string]: string } = {
    Admin: 'مدير',
    Collector: 'محصل',
    Viewer: 'مشاهد'
};

const defaultEmptyPermissions: AppPermissions = {
    branches: { view: false, add: false, edit: false, delete: false },
    collectors: { view: false, add: false, edit: false, delete: false },
    batches: { view: false, add: false, edit: false, delete: false },
    students: { view: false, add: false, edit: false, delete: false, bulkAdd: false, viewReport: false },
    transactions: { view: false, add: false, edit: false, delete: false },
    banks: { view: false, add: false, edit: false, delete: false, bulkAdd: false },
    reports: { view: false },
};

const ProfileIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>;
const LockIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>;
const SettingsIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06-.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>;
const UsersIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>;
const ShieldIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>;
const SaveIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>;

// UPDATED ProfileCard to always show the institute logo
const ProfileCard: React.FC<{ user: User | null; userProfile: UserProfile | null; instituteLogoUrl: string | null }> = ({ user, userProfile, instituteLogoUrl }) => (
    <div className="bg-white p-6 rounded-xl shadow-lg border text-center sticky top-24">
        {/* The container is no longer a circle */}
        <div className="w-32 h-32 bg-gray-200 flex items-center justify-center mb-4 mx-auto overflow-hidden rounded-xl">
            {/* It now shows the logo from props, or the hardcoded fallback */}
            <img src={instituteLogoUrl || "/شعار الاكاديمية-03.jpg"} alt="Institute Logo" className="w-full h-full object-contain" />
        </div>
        <h2 className="text-xl font-bold text-theme-dark-primary">{userProfile?.collectorName || '...'}</h2>
        <p className="text-sm text-gray-500">{user?.email || '...'}</p>
        <p className="text-sm font-bold text-polynesian-blue mt-1">{roleTranslations[userProfile?.role || ''] || userProfile?.role}</p>
    </div>
);


const ProfileUpdateCard: React.FC<{
    user: User | null;
    displayName: string; setDisplayName: (val: string) => void;
    handleProfileUpdate: (e: React.FormEvent) => void;
    handleImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    isLoading: boolean;
    isAdmin: boolean;
    profileMessage: { type: 'success' | 'error'; text: string } | null;
}> = ({ user, displayName, setDisplayName, handleProfileUpdate, handleImageUpload, isLoading, isAdmin, profileMessage }) => (
    <div className="bg-white p-6 rounded-xl shadow-lg border">
        <h3 className="text-lg font-semibold mb-4 text-center flex items-center justify-center gap-2"><ProfileIcon /> تحديث الملف الشخصي</h3>
        <form onSubmit={handleProfileUpdate} className="space-y-4 max-w-md mx-auto">
            {profileMessage && (
                <div className={`p-2 text-sm rounded-lg ${profileMessage.type === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                    {profileMessage.text}
                </div>
            )}
            <div>
                <label htmlFor="displayName" className="block text-sm font-medium text-gray-600">الاسم المعروض</label>
                <input id="displayName" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="mt-1 block w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-delft-blue focus:border-delft-blue sm:text-sm" required />
            </div>
            <div>
                <label htmlFor="email" className="block text-sm font-medium text-gray-600">البريد الإلكتروني</label>
                <input id="email" type="email" value={user?.email || ''} className="mt-1 block w-full px-3 py-2 bg-gray-100 border border-gray-300 rounded-md shadow-sm sm:text-sm" disabled />
            </div>
            {/* UPDATED: The image upload is now only available TO the admin */}
            {isAdmin && user && (
                <div>
                    <label htmlFor="profileImageUpload" className="block text-sm font-medium text-gray-600 mb-1">تغيير شعار المعهد</label>
                    <input
                        id="profileImageUpload"
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="block w-full text-sm text-gray-700
                                file:mr-4 file:py-2 file:px-4
                                file:rounded-md file:border-0
                                file:text-sm file:font-semibold
                                file:bg-delft-blue file:text-white
                                hover:file:bg-polynesian-blue cursor-pointer"
                        disabled={isLoading}
                    />
                    <p className="text-xs text-gray-500 mt-1">الحد الأقصى للحجم: 10 ميغابايت. صيغ الصور المدعومة.</p>
                </div>
            )}
            <div className="text-left">
                <button type="submit" disabled={isLoading} className="inline-flex justify-center py-2 px-4 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-delft-blue hover:bg-polynesian-blue disabled:bg-gray-400">
                    {isLoading ? 'جاري الحفظ...' : 'حفظ التغييرات'}
                </button>
            </div>
        </form>
    </div>
);

const ChangePasswordCard: React.FC<{
    pwdError: string | null; pwdSuccess: string | null;
    isPwdLoading: boolean; handlePasswordChange: (e: React.FormEvent) => void;
    currentPassword: string; setCurrentPassword: (val: string) => void;
    newPassword: string; setNewPassword: (val: string) => void;
    confirmPassword: string; setConfirmPassword: (val: string) => void;
}> = ({ pwdError, pwdSuccess, isPwdLoading, handlePasswordChange, currentPassword, setCurrentPassword, newPassword, setNewPassword, confirmPassword, setConfirmPassword }) => (
    <div className="bg-white p-6 rounded-xl shadow-lg border">
        <h3 className="text-lg font-semibold mb-4 text-center flex items-center justify-center gap-2"><LockIcon /> تغيير كلمة المرور</h3>
        <form onSubmit={handlePasswordChange} className="space-y-4 max-w-md mx-auto">
            <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="كلمة المرور الحالية" className="w-full px-4 py-2 border rounded-lg focus:ring-delft-blue focus:border-delft-blue" required />
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="كلمة المرور الجديدة" className="w-full px-4 py-2 border rounded-lg focus:ring-delft-blue focus:border-delft-blue" required />
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="تأكيد كلمة المرور الجديدة" className="w-full px-4 py-2 border rounded-lg focus:ring-delft-blue focus:border-delft-blue" required />
            {pwdError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md">{pwdError}</p>}
            {pwdSuccess && <p className="text-green-600 text-xs text-center bg-green-100 p-2 rounded-md">{pwdSuccess}</p>}
            <button type="submit" disabled={isPwdLoading} className="w-full px-4 py-2 font-bold text-white bg-delft-blue rounded-lg hover:bg-polynesian-blue disabled:bg-gray-400">
                {isPwdLoading ? 'جاري التحديث...' : 'تحديث كلمة المرور'}
            </button>
        </form>
    </div>
);

// This component remains unchanged
const AdminPanel: React.FC<{
    monthlyDebit: number; setMonthlyDebit: (val: number) => void;
    installmentPaymentDate: number; setInstallmentPaymentDate: (val: number) => void;
    sysSettingsError: string | null; sysSettingsSuccess: string | null;
    isSysSettingsLoading: boolean; handleSaveSystemSettings: () => void;
    collectors: CollectorInfo[]; selectedCollectorId: string;
    setSelectedCollectorId: (val: string) => void;
    selectedCollectorRole: string; setSelectedCollectorRole: (val: string) => void;
    availableRoles: string[]; roleAssignmentError: string | null;
    roleAssignmentSuccess: string | null; isRoleAssignmentLoading: boolean;
    handleAssignRole: () => void; permissionsData: RolePermissions[];
    selectedRole: string; setSelectedRole: (val: string) => void;
    isPermLoading: boolean; selectedRolePermissions: AppPermissions | undefined;
    handlePermissionChange: (module: keyof AppPermissions, key: string) => void;
    permError: string | null; permSuccess: string | null;
    handleSavePermissions: () => void;
}> = ({
    monthlyDebit, setMonthlyDebit, installmentPaymentDate, setInstallmentPaymentDate,
    sysSettingsError, sysSettingsSuccess, isSysSettingsLoading, handleSaveSystemSettings,
    collectors, selectedCollectorId, setSelectedCollectorId, selectedCollectorRole, setSelectedCollectorRole,
    availableRoles, roleAssignmentError, roleAssignmentSuccess, isRoleAssignmentLoading, handleAssignRole,
    permissionsData, selectedRole, setSelectedRole, isPermLoading, selectedRolePermissions, handlePermissionChange,
    permError, permSuccess, handleSavePermissions
}) => {
    return (
        <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="bg-white p-6 rounded-xl shadow-lg border">
                    <h3 className="text-lg font-semibold mb-4 text-center flex items-center justify-center gap-2"><SettingsIcon /> إعدادات النظام</h3>
                    <div className="space-y-4">
                        <div>
                            <label htmlFor="monthlyDebit" className="block text-sm font-medium text-gray-700 mb-1">القسط الشهري الافتراضي (مدين)</label>
                            <input type="number" id="monthlyDebit" value={monthlyDebit || ''} onChange={(e) => setMonthlyDebit(Number(e.target.value))} className="w-full px-4 py-2 border rounded-lg focus:ring-delft-blue focus:border-delft-blue" placeholder="مثال: 1000" />
                        </div>
                        <div>
                            <label htmlFor="installmentPaymentDate" className="block text-sm font-medium text-gray-700 mb-1">يوم استحقاق الأقساط الشهرية</label>
                            <input
                                type="number"
                                id="installmentPaymentDate"
                                value={installmentPaymentDate || ''}
                                onChange={(e) => {
                                    const value = Math.max(1, Math.min(31, Number(e.target.value)));
                                    setInstallmentPaymentDate(value);
                                }}
                                className="w-full px-4 py-2 border rounded-lg focus:ring-delft-blue focus:border-delft-blue"
                                placeholder="مثال: 5 (اليوم الخامس من كل شهر)"
                                min="1"
                                max="31"
                            />
                             <p className="text-xs text-gray-500 mt-1">القيمة يجب أن تكون بين 1 و 31 (مثال: 5 لليوم الخامس من كل شهر).</p>
                        </div>
                        {sysSettingsError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md">{sysSettingsError}</p>}
                        {sysSettingsSuccess && <p className="text-green-600 text-xs text-center bg-green-100 p-2 rounded-md">{sysSettingsSuccess}</p>}
                        <button onClick={handleSaveSystemSettings} disabled={isSysSettingsLoading} className="w-full flex items-center justify-center gap-2 px-4 py-3 font-bold text-white bg-theme-accent-green rounded-lg hover:bg-green-700 disabled:bg-gray-400">
                            <SaveIcon />
                            {isSysSettingsLoading ? 'جاري الحفظ...' : 'حفظ إعدادات النظام'}
                        </button>
                    </div>
                </div>

                <div className="bg-white p-6 rounded-xl shadow-lg border">
                    <h3 className="text-lg font-semibold mb-4 text-center flex items-center justify-center gap-2"><UsersIcon /> تعيين الأدوار للمستخدمين</h3>
                    <div className="space-y-4">
                        <div>
                            <label htmlFor="collector-select-assign" className="block text-sm font-medium text-gray-700 mb-1">اختر المستخدم:</label>
                            <SearchableSelect
                                options={collectors.map(c => ({ value: c.id, label: `${c.collectorName} (${c.email})` }))}
                                value={selectedCollectorId}
                                onChange={setSelectedCollectorId}
                                placeholder="ابحث أو اختر مستخدم لتعيين الدور له"
                            />
                        </div>
                        <div>
                            <label htmlFor="role-assign-select" className="block text-sm font-medium text-gray-700 mb-1">تعيين الدور:</label>
                            <select id="role-assign-select" value={selectedCollectorRole} onChange={(e) => setSelectedCollectorRole(e.target.value)} className="w-full p-2 border rounded-lg bg-white focus:ring-delft-blue focus:border-delft-blue">
                                <option value="">-- اختر دوراً --</option>
                                {availableRoles.map(role => (<option key={role} value={role}>{roleTranslations[role] || role}</option>))}
                            </select>
                        </div>
                        {roleAssignmentError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md">{roleAssignmentError}</p>}
                        {roleAssignmentSuccess && <p className="text-green-600 text-xs text-center bg-green-100 p-2 rounded-md">{roleAssignmentSuccess}</p>}
                        <button onClick={handleAssignRole} disabled={isRoleAssignmentLoading || !selectedCollectorId || !selectedCollectorRole} className="w-full flex items-center justify-center gap-2 px-4 py-3 font-bold text-white bg-delft-blue rounded-lg hover:bg-polynesian-blue disabled:bg-gray-400">
                            <SaveIcon />
                            {isRoleAssignmentLoading ? 'جاري التعيين...' : 'تعيين الدور'}
                        </button>
                    </div>
                </div>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-lg border mt-8">
                <h3 className="text-lg font-semibold mb-4 text-center flex items-center justify-center gap-2"><ShieldIcon /> إدارة الصلاحيات لكل دور</h3>
                <div className="flex items-center gap-4 mb-6 p-4 bg-gray-50 rounded-lg">
                    <label htmlFor="role-select" className="font-semibold text-gray-700 whitespace-nowrap">اختر دورًا لتعديل صلاحياته:</label>
                    <select id="role-select" value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)} className="p-2 border rounded-md bg-white flex-grow focus:ring-delft-blue focus:border-delft-blue">
                        <option value="">-- اختر دوراً --</option>
                        {permissionsData.map(role => (<option key={role.id} value={role.id}>{roleTranslations[role.id] || role.id}</option>))}
                    </select>
                </div>
                {isPermLoading && <div className="text-center py-4 text-gray-600">جاري تحميل الصلاحيات...</div>}
                {selectedRolePermissions && (
                    <div className="space-y-6">
                        {Object.keys(selectedRolePermissions).map((moduleKey) => {
                            const module = moduleKey as keyof AppPermissions;
                            const modulePerms = selectedRolePermissions[module];
                            const moduleLabels: { [key: string]: string } = { branches: 'الفروع', collectors: 'المستخدمين', batches: 'الدفعات', students: 'الطلاب', transactions: 'التحصيلات', banks: 'البنوك', reports: 'التقارير', };
                            const permissionLabels: { [key: string]: string } = { view: 'عرض', add: 'إضافة', edit: 'تعديل', delete: 'حذف', bulkAdd: 'إضافة جماعية', viewReport: 'عرض التقرير', };
                            return (
                                <fieldset key={module} className="border border-gray-200 p-4 rounded-lg shadow-sm">
                                    <legend className="text-md font-semibold px-2 text-theme-dark-primary">{moduleLabels[module] || module}</legend>
                                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-3 pt-3">
                                        {Object.keys(modulePerms).map(permKey => (
                                            <label key={permKey} className="flex items-center gap-3 cursor-pointer text-gray-700">
                                                <input
                                                    type="checkbox"
                                                    checked={(modulePerms as any)[permKey] || false}
                                                    onChange={() => handlePermissionChange(module, permKey)}
                                                    className="w-5 h-5 accent-delft-blue"
                                                    disabled={isPermLoading}
                                                />
                                                <span className="text-sm font-medium">{permissionLabels[permKey] || permKey}</span>
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                            );
                        })}
                    </div>
                )}
                {!selectedRolePermissions && !isPermLoading && (<p className="text-center py-8 text-gray-500">الرجاء اختيار دور لعرض صلاحياته.</p>)}
                <div className="mt-6">
                    {permError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md mb-4">{permError}</p>}
                    {permSuccess && <p className="text-green-600 text-xs text-center bg-green-100 p-2 rounded-md mb-4">{permSuccess}</p>}
                    <button
                        onClick={handleSavePermissions}
                        disabled={isPermLoading || !selectedRole}
                        className="w-full flex items-center justify-center gap-2 px-4 py-3 font-bold text-white bg-theme-accent-green rounded-lg hover:bg-green-700 disabled:bg-gray-400">
                        <SaveIcon />
                        {isPermLoading ? 'جاري الحفظ...' : `حفظ التغييرات لدور '${roleTranslations[selectedRole] || selectedRole}'`}
                    </button>
                </div>
            </div>
        </>
    );
};

// Main SettingsPage Component
const SettingsPage: React.FC = () => {
    const { user, userProfile, refreshUserProfile } = useAuth(); 
    
    // State for Profile Update Card
    const [displayName, setDisplayName] = useState(userProfile?.collectorName || '');
    const [isProfileLoading, setIsProfileLoading] = useState(false);
    const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    // NEW state for the institute logo URL
    const [instituteLogoUrl, setInstituteLogoUrl] = useState<string | null>(null);

    // State for Password Change Card
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [pwdError, setPwdError] = useState<string | null>(null);
    const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);
    const [isPwdLoading, setIsPwdLoading] = useState(false);
    
    // State for Admin Panel
    const [permissionsData, setPermissionsData] = useState<RolePermissions[]>([]);
    const [selectedRole, setSelectedRole] = useState<string>('');
    const [isPermLoading, setIsPermLoading] = useState(false);
    const [permError, setPermError] = useState<string | null>(null);
    const [permSuccess, setPermSuccess] = useState<string | null>(null);
    const [monthlyDebit, setMonthlyDebit] = useState<number>(0);
    const [installmentPaymentDate, setInstallmentPaymentDate] = useState<number>(1);
    const [isSysSettingsLoading, setIsSysSettingsLoading] = useState(false);
    const [sysSettingsSuccess, setSysSettingsSuccess] = useState<string | null>(null);
    const [sysSettingsError, setSysSettingsError] = useState<string | null>(null);
    const [collectors, setCollectors] = useState<CollectorInfo[]>([]);
    const [selectedCollectorId, setSelectedCollectorId] = useState<string>('');
    const [selectedCollectorRole, setSelectedCollectorRole] = useState<string>('');
    const [isRoleAssignmentLoading, setIsRoleAssignmentLoading] = useState(false);
    const [roleAssignmentError, setRoleAssignmentError] = useState<string | null>(null);
    const [roleAssignmentSuccess, setRoleAssignmentSuccess] = useState<string | null>(null);
    const availableRoles = useMemo(() => ['Admin', 'Collector', 'Viewer'], []);

    useEffect(() => {
        if (userProfile?.collectorName) {
            setDisplayName(userProfile.collectorName);
        }
    }, [userProfile]);

    const fetchPermissions = useCallback(async () => {
        if (userProfile?.role !== 'Admin') {
            setPermissionsData([]);
            setSelectedRole('');
            setPermError("You do not have permission to manage roles and permissions.");
            return;
        }
        setIsPermLoading(true);
        setPermError(null);
        try {
            const permissionsSnapshot = await getDocs(collection(db, 'permissions'));
            const fetchedPermissions: RolePermissions[] = permissionsSnapshot.docs.map(doc => ({ id: doc.id, permissions: doc.data() as AppPermissions }));
            
            const fetchedRolesMap = new Map(fetchedPermissions.map(p => [p.id, p]));
            const allRolesWithPermissions: RolePermissions[] = [];
            
            availableRoles.forEach(roleName => {
                if (fetchedRolesMap.has(roleName)) {
                    allRolesWithPermissions.push(fetchedRolesMap.get(roleName)!);
                } else {
                    allRolesWithPermissions.push({ id: roleName, permissions: { ...defaultEmptyPermissions } });
                }
            });
            setPermissionsData(allRolesWithPermissions);

            const defaultSelection = allRolesWithPermissions.find(p => p.id === 'Admin') || allRolesWithPermissions[0];
            if (defaultSelection) { setSelectedRole(defaultSelection.id); }
            
        } catch (error) { console.error("Error fetching permissions:", error); setPermError("Failed to load permissions data.");
        } finally { setIsPermLoading(false); }
    }, [userProfile?.role, availableRoles]);

    const fetchSystemSettings = useCallback(async () => {
        // This function now also fetches the logo URL
        if (userProfile?.role !== 'Admin') return;
        setIsSysSettingsLoading(true);
        try {
            const settingsRef = doc(db, 'settings', 'system');
            const settingsSnap = await getDoc(settingsRef);
            if (settingsSnap.exists()) {
                const settings = settingsSnap.data();
                setMonthlyDebit(settings.monthlyDebit || 0);
                setInstallmentPaymentDate(settings.installmentPaymentDate || 1);
                setInstituteLogoUrl(settings.instituteLogoUrl || null); // Fetch the logo URL
            }
        } catch (error) { console.error("Error fetching system settings:", error); setSysSettingsError("Failed to load system settings.");
        } finally { setIsSysSettingsLoading(false); }
    }, [userProfile?.role]);

    const fetchCollectorsForRoleAssignment = useCallback(async () => {
        if (userProfile?.role !== 'Admin') return;
        setIsRoleAssignmentLoading(true);
        try {
            const collectorsSnapshot = await getDocs(collection(db, 'collectors'));
            const allCollectors = collectorsSnapshot.docs.map(doc => ({ id: doc.id, collectorName: doc.data().collectorName, email: doc.data().email, role: doc.data().role, })) as CollectorInfo[];
            setCollectors(allCollectors);
        }  catch (error) { console.error("Error fetching collectors:", error); setRoleAssignmentError("Failed to load collectors for role assignment.");
        } finally { setIsRoleAssignmentLoading(false); }
    }, [userProfile?.role]);

    useEffect(() => {
        if (userProfile?.role === 'Admin') {
            fetchPermissions();
            fetchSystemSettings();
            fetchCollectorsForRoleAssignment();
        } else {
            // Non-admins also need to fetch system settings to see the logo
            const fetchLogo = async () => {
                const settingsRef = doc(db, 'settings', 'system');
                const settingsSnap = await getDoc(settingsRef);
                if (settingsSnap.exists()) {
                    setInstituteLogoUrl(settingsSnap.data().instituteLogoUrl || null);
                }
            };
            fetchLogo();
            setPermissionsData([]);
            setCollectors([]);
            setMonthlyDebit(0);
            setInstallmentPaymentDate(1);
            setSelectedRole('');
        }
    }, [userProfile?.role, fetchPermissions, fetchSystemSettings, fetchCollectorsForRoleAssignment]);

    useEffect(() => {
        const currentCollector = collectors.find(c => c.id === selectedCollectorId);
        setSelectedCollectorRole(currentCollector ? currentCollector.role : '');
    }, [selectedCollectorId, collectors]);

    const handleProfileUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        setProfileMessage(null);
        if (user && userProfile) {
            setIsProfileLoading(true);
            try {
                if (user.displayName !== displayName) { await updateProfile(user, { displayName }); }
                if (userProfile.collectorName !== displayName) {
                    const userDocRef = doc(db, 'collectors', userProfile.uid);
                    await updateDoc(userDocRef, { collectorName: displayName });
                }
                setProfileMessage({ type: 'success', text: 'تم تحديث الاسم بنجاح.' });
                 await refreshUserProfile();
            } catch (error: any) { setProfileMessage({ type: 'error', text: `فشل تحديث الملف الشخصي: ${error.message}` });
            } finally { setIsProfileLoading(false); }
        }
    };

    // UPDATED: This function now saves the logo URL to the central system settings
    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        setProfileMessage(null); 
        if (userProfile?.role !== 'Admin') { 
            setProfileMessage({ type: 'error', text: "ليس لديك صلاحية لتغيير الشعار." }); 
            return; 
        }
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) { setProfileMessage({ type: 'error', text: `حجم الصورة يتجاوز الحد المسموح به (10 ميغابايت).` }); return; }

        setIsProfileLoading(true);
        try {
            // Upload to a central, non-user-specific location
            const imageRef = ref(storage, `system/institute_logo.jpg`);
            await uploadBytes(imageRef, file);
            const photoURL = await getDownloadURL(imageRef);
            
            // Save the URL in the system settings document
            const settingsRef = doc(db, 'settings', 'system');
            await setDoc(settingsRef, { instituteLogoUrl: photoURL }, { merge: true });

            // Update the local state to show the new logo immediately
            setInstituteLogoUrl(photoURL);
            
            setProfileMessage({ type: 'success', text: 'تم تحديث شعار المعهد بنجاح!' });
        } catch (error: any) {
            console.error("Error uploading image:", error);
            setProfileMessage({ type: 'error', text: `فشل رفع الشعار: ${error.message}` });
        } finally {
            setIsProfileLoading(false);
            e.target.value = '';
        }
    };

    const handlePasswordChange = async (e: React.FormEvent) => {
        e.preventDefault();
        setPwdError(null);
        setPwdSuccess(null);
        if (newPassword !== confirmPassword) { setPwdError("كلمات المرور غير متطابقة."); return; }
        if (newPassword.length < 6) { setPwdError("يجب أن تكون كلمة المرور 6 أحرف على الأقل."); return; }
        if (!user || !user.email) { setPwdError("يجب أن تكون مسجلاً للدخول."); return; }

        setIsPwdLoading(true);
        const credential = EmailAuthProvider.credential(user.email, currentPassword);
        try {
            await reauthenticateWithCredential(user, credential);
            await updatePassword(user, newPassword);
            setPwdSuccess("تم تحديث كلمة المرور بنجاح.");
            setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
        } catch (err: any) {
            if (err.code === 'auth/wrong-password') { setPwdError("كلمة المرور الحالية التي أدخلتها غير صحيحة.");
            } else if (err.code === 'auth/requires-recent-login') { setPwdError('هذه العملية حساسة وتتطلب إعادة تسجيل دخول حديثة. الرجاء الخروج ثم الدخول مرة أخرى.');
            } else { setPwdError(`حدث خطأ: ${err.message}`); }
        } finally {
            setIsPwdLoading(false);
        }
    };

    const handlePermissionChange = (module: keyof AppPermissions, key: string) => {
        setPermissionsData(currentData =>
          currentData.map(rolePerm => {
            if (rolePerm.id === selectedRole) {
              const newPermissions = {
                ...rolePerm.permissions,
                [module]: {
                  ...rolePerm.permissions[module],
                  [key]: !(rolePerm.permissions[module] as any)[key],
                },
              };
              if (module === 'reports') {
                  newPermissions.reports = { view: !rolePerm.permissions.reports.view };
              }
              return { ...rolePerm, permissions: newPermissions };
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
            await setDoc(permDocRef, roleDataToSave.permissions, { merge: true });
            setPermSuccess(`تم تحديث صلاحيات دور '${roleTranslations[selectedRole] || selectedRole}' بنجاح!`);
            setTimeout(() => setPermSuccess(null), 3000);
        } catch (error) { console.error("Error saving permissions:", error); setPermError("Failed to save permissions.");
        } finally { setIsPermLoading(false); }
    };

    const handleSaveSystemSettings = async () => {
        if (userProfile?.role !== 'Admin') return;
        setIsSysSettingsLoading(true);
        setSysSettingsSuccess(null);
        setSysSettingsError(null);
        if (installmentPaymentDate < 1 || installmentPaymentDate > 31) {
            setSysSettingsError("يوم استحقاق الأقساط يجب أن يكون بين 1 و 31.");
            setIsSysSettingsLoading(false);
            return;
        }
        try {
            const settingsRef = doc(db, 'settings', 'system');
            await setDoc(settingsRef, {
                monthlyDebit: Number(monthlyDebit),
                installmentPaymentDate: Number(installmentPaymentDate)
            }, { merge: true });
            setSysSettingsSuccess("System settings saved successfully!");
            setTimeout(() => setSysSettingsSuccess(null), 3000);
        } catch (error: any) {
            console.error("Error saving system settings:", error);
            setSysSettingsError(`فشل في حفظ الإعدادات: ${error.message}`);
        } finally {
            setIsSysSettingsLoading(false);
        }
    };

    const handleAssignRole = async () => {
        if (!selectedCollectorId || !selectedCollectorRole) { 
            setRoleAssignmentError("Please select a collector and a role."); 
            return; 
        }
        setIsRoleAssignmentLoading(true);
        setRoleAssignmentError(null);
        setRoleAssignmentSuccess(null);
        try {
            const collectorRef = doc(db, 'collectors', selectedCollectorId);
            await updateDoc(collectorRef, { role: selectedCollectorRole });
            setRoleAssignmentSuccess(`تم تحديث دور المستخدم بنجاح!`);
            fetchCollectorsForRoleAssignment();
            setTimeout(() => setRoleAssignmentSuccess(null), 3000);
        } catch (error) { 
            console.error("Error assigning role:", error); 
            setRoleAssignmentError("Failed to assign role.");
        } finally { 
            setIsRoleAssignmentLoading(false); 
        }
    };
    
    const selectedRolePermissions = permissionsData.find(p => p.id === selectedRole)?.permissions;

    return (
        <div className="max-w-7xl mx-auto mt-4 p-4" dir="rtl">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-1">
                    {/* Pass the new instituteLogoUrl state to the ProfileCard */}
                    <ProfileCard user={user} userProfile={userProfile} instituteLogoUrl={instituteLogoUrl} />
                </div>
                <div className="lg:col-span-2 space-y-8">
                    <ProfileUpdateCard
                        user={user}
                        displayName={displayName}
                        setDisplayName={setDisplayName}
                        handleProfileUpdate={handleProfileUpdate}
                        handleImageUpload={handleImageUpload}
                        isLoading={isProfileLoading}
                        isAdmin={userProfile?.role === 'Admin'}
                        profileMessage={profileMessage}
                    />
                    <ChangePasswordCard
                        currentPassword={currentPassword} setCurrentPassword={setCurrentPassword}
                        newPassword={newPassword} setNewPassword={setNewPassword}
                        confirmPassword={confirmPassword} setConfirmPassword={setConfirmPassword}
                        pwdError={pwdError}
                        pwdSuccess={pwdSuccess}
                        isPwdLoading={isPwdLoading} handlePasswordChange={handlePasswordChange}
                    />
                    {userProfile?.role === 'Admin' && (
                        <AdminPanel
                            monthlyDebit={monthlyDebit} setMonthlyDebit={setMonthlyDebit}
                            installmentPaymentDate={installmentPaymentDate} setInstallmentPaymentDate={setInstallmentPaymentDate}
                            sysSettingsError={sysSettingsError} sysSettingsSuccess={sysSettingsSuccess}
                            isSysSettingsLoading={isSysSettingsLoading} handleSaveSystemSettings={handleSaveSystemSettings}
                            collectors={collectors} selectedCollectorId={selectedCollectorId} setSelectedCollectorId={setSelectedCollectorId}
                            selectedCollectorRole={selectedCollectorRole} setSelectedCollectorRole={setSelectedCollectorRole}
                            availableRoles={availableRoles} roleAssignmentError={roleAssignmentError}
                            roleAssignmentSuccess={roleAssignmentSuccess} isRoleAssignmentLoading={isRoleAssignmentLoading}
                            handleAssignRole={handleAssignRole}
                            permissionsData={permissionsData} selectedRole={selectedRole} setSelectedRole={setSelectedRole}
                            isPermLoading={isPermLoading} selectedRolePermissions={selectedRolePermissions}
                            handlePermissionChange={handlePermissionChange} permError={permError} permSuccess={permSuccess}
                            handleSavePermissions={handleSavePermissions}
                        />
                    )}
                </div>
            </div>
        </div>
    );
};

export default SettingsPage;