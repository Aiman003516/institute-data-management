// src/pages/MainPage.tsx
import React, { useState, useEffect, useRef } from 'react';
import { Link, NavLink as RouterNavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { auth } from '../firebase';
import { signOut } from 'firebase/auth';

// --- (Icons components remain the same) ---
const NotificationIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>;
const LogoutIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>;
const SettingsIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 0 2.4l-.15.08a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1 0-2.4l.15.08a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>;
const ChevronDownIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>

// New Profile Picture Placeholder/Icon
const ProfilePicturePlaceholder = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-gray-400" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" /></svg>
);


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
    const { userProfile, permissions } = useAuth(); // Destructure userProfile
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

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
            {/* Added the "no-print" class here */}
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
                            <button className="text-theme-accent-gray hover:text-delft-blue">
                                <NotificationIcon />
                            </button>
                            
                            <div className="relative" ref={dropdownRef}>
                                <button
                                    onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                    className="flex items-center gap-2 cursor-pointer p-1 rounded-md hover:bg-gray-100"
                                >
                                    {userProfile?.photoURL ? (
                                        <img src={userProfile.photoURL} alt="User Profile" className="h-8 w-8 rounded-full object-cover" />
                                    ) : (
                                        <ProfilePicturePlaceholder /> // Fallback placeholder
                                    )}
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