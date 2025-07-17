// src/pages/MainPage.tsx
import React, { useState, useEffect, useRef } from 'react';
import { Link, NavLink as RouterNavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { auth, db } from '../firebase';
import { doc, getDoc } from 'firebase/firestore';
import { signOut } from 'firebase/auth';

// --- (Icons components) ---
// REMOVED: NotificationIcon component definition

const LogoutIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>;
const SettingsIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 0 2.4l-.15.08a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1 0-2.4l.15.08a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>;
const ChevronDownIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>

const NavLink: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => {
    return (
        <RouterNavLink
            to={to}
            className={({ isActive }) =>
                `px-3 py-2 rounded-md text-sm font-semibold transition-colors ${
                    isActive
                        ? 'bg-delft-blue text-white'
                        : 'text-theme-accent-gray hover:bg-theme-light-secondary'
                }`
            }
        >
            {children}
        </RouterNavLink>
    );
};

const MainPage: React.FC = () => {
    const navigate = useNavigate();
    const { userProfile, permissions } = useAuth();
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const [instituteLogoUrl, setInstituteLogoUrl] = useState<string | null>(null);

    useEffect(() => {
        const fetchLogo = async () => {
            const settingsRef = doc(db, 'settings', 'system');
            const settingsSnap = await getDoc(settingsRef);
            if (settingsSnap.exists()) {
                setInstituteLogoUrl(settingsSnap.data().instituteLogoUrl || null);
            }
        };
        fetchLogo();
    }, []);

    const handleSignOut = async () => {
        try {
            await signOut(auth);
            navigate('/login');
        } catch (error) {
            console.error("Failed to sign out:", error);
        }
    };

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, []);


    return (
        <div className="flex flex-col min-h-screen bg-theme-light-secondary" dir="rtl">
            <header className="bg-white shadow-md sticky top-0 z-30 no-print">
                <div className="container mx-auto px-4">
                    <div className="flex items-center justify-between h-14">
                        <div className="flex items-center gap-8">
                            <Link to="/" className="text-xl font-bold text-delft-blue">
                                النظام الإداري
                            </Link>
                            <nav className="hidden md:flex items-center gap-4">
                                <NavLink to="/">الرئيسية</NavLink>
                                {permissions?.branches?.view && <NavLink to="/branches">الفروع</NavLink>}
                                {permissions?.collectors?.view && <NavLink to="/collectors">المحصلين</NavLink>}
                                {permissions?.batches?.view && <NavLink to="/batches">الدفعات</NavLink>}
                                {permissions?.students?.view && <NavLink to="/students">الطلاب</NavLink>}
                                {permissions?.transactions?.view && <NavLink to="/transactions">التحصيلات</NavLink>}
                                {permissions?.banks?.view && <NavLink to="/banks">البنوك</NavLink>}
                                {permissions?.reports?.view && <NavLink to="/reports">التقارير</NavLink>}
                            </nav>
                        </div>
                        <div className="flex items-center gap-4">
                            {/* REMOVED: Notification button */}
                            
                            <div className="relative" ref={dropdownRef}>
                                <button
                                    onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                    className="flex items-center gap-2 cursor-pointer p-1 rounded-md hover:bg-gray-100"
                                >
                                    <img 
                                        src={instituteLogoUrl || "/شعار الاكاديمية-03.jpg"}
                                        alt="Logo" 
                                        className="h-8 w-8 object-contain"
                                    />
                                    <span className="text-gray-700">
                                        أهلاً بك، <span className="font-semibold">{userProfile?.collectorName || 'مستخدم'}</span>
                                    </span>
                                    <ChevronDownIcon/>
                                </button>
                                
                                {isDropdownOpen && (
                                    <div className="absolute left-0 mt-2 w-56 bg-white rounded-lg shadow-xl py-2 border z-50">
                                        <Link
                                            to="/settings"
                                            onClick={() => setIsDropdownOpen(false)}
                                            className="flex items-center gap-3 w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                                        >
                                            <SettingsIcon/>
                                            الإعدادات
                                        </Link>
                                        <hr className="my-1"/>
                                        <button
                                            onClick={() => {
                                                handleSignOut();
                                                setIsDropdownOpen(false);
                                            }}
                                            className="flex items-center gap-3 w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                                        >
                                            <LogoutIcon/>
                                            تسجيل الخروج
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </header>
            <main className="flex-1 container mx-auto p-3">
                <Outlet />
            </main>
        </div>
    );
};

export default MainPage;