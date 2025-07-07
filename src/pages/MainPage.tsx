// src/pages/MainPage.tsx
import React from 'react';
import { Link, NavLink as RouterNavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { auth } from '../firebase';
import { signOut } from 'firebase/auth';

const NotificationIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>;
const LogoutIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>;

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
    const { userProfile } = useAuth();

    const handleSignOut = async () => {
        try {
            await signOut(auth);
            navigate('/login');
        } catch (error) {
            console.error("Failed to sign out:", error);
        }
    };

    return (
        <div className="flex flex-col min-h-screen bg-theme-light-secondary" dir="rtl">
            <header className="bg-white shadow-md sticky top-0 z-30">
                <div className="container mx-auto px-4">
                    <div className="flex items-center justify-between h-14">
                        <div className="flex items-center gap-8">
                            <Link to="/" className="text-xl font-bold text-delft-blue">
                                النظام الإداري
                            </Link>
                            <nav className="hidden md:flex items-center gap-4">
                                <NavLink to="/">الرئيسية</NavLink>
                                <NavLink to="/branches">الفروع</NavLink>
                                <NavLink to="/collectors">المحصلين</NavLink>
                                <NavLink to="/batches">الدفعات</NavLink>
                                <NavLink to="/students">الطلاب</NavLink>
                                {/* --- New Link for Transactions --- */}
                                <NavLink to="/transactions">التحصيلات</NavLink>
                            </nav>
                        </div>
                        <div className="flex items-center gap-4">
                            <span className="text-gray-700">
                                أهلاً بك، <span className="font-semibold">{userProfile?.nameAr || 'مستخدم'}</span>
                            </span>
                            <button className="text-theme-accent-gray hover:text-delft-blue">
                                <NotificationIcon />
                            </button>
                            <button onClick={handleSignOut} className="flex items-center gap-2 text-red-500 hover:text-red-700 font-semibold">
                                <LogoutIcon />
                                <span className="hidden sm:inline">تسجيل الخروج</span>
                            </button>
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