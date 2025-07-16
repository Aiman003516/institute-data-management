// src/App.tsx
import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';

// Page and Component Imports
import LoginPage from './pages/LoginPage';
import MainPage from './pages/MainPage';
import SettingsPage from './pages/SettingsPage';
import BranchesContent from './components/BranchesContent';
import CollectorsContent from './components/CollectorsContent';
import BatchesContent from './components/BatchesContent';
import StudentsContent from './components/StudentsContent';
import TransactionsContent from './components/TransactionsContent';
import BanksContent from './components/BanksContent';
import OverallReports from './components/reports/OverallReports';
import UnauthorizedPage from './pages/UnauthorizedPage'; // <-- IMPORTED
import PermissionRoute from './components/PermissionRoute'; // <-- IMPORTED


const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { user, authLoading } = useAuth();
    if (authLoading) {
        return <div className="flex justify-center items-center h-screen bg-theme-light-secondary">Loading...</div>;
    }
    return user ? <>{children}</> : <Navigate to="/login" />;
};

const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { user, authLoading } = useAuth();
    if (authLoading) {
        return <div className="flex justify-center items-center h-screen bg-theme-light-secondary">Loading...</div>;
    }
    return user ? <Navigate to="/" /> : <>{children}</>;
};

const Dashboard: React.FC = () => {
    return (
        <div className="text-center pt-8">
            <h1 className="text-4xl font-bold text-delft-blue mb-4">
                مرحباً بك في لوحة التحكم
            </h1>
            <p className="text-lg text-polynesian-blue">
                يمكنك التنقل بين الأقسام المختلفة باستخدام القائمة في الأعلى.
            </p>
        </div>
    );
};

const App: React.FC = () => {
    return (
        <Routes>
            {/* Public and Unauthorized Routes */}
            <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
            
            {/* Main Application Protected Routes */}
            <Route path="/" element={<ProtectedRoute><MainPage /></ProtectedRoute>}>
                {/* Dashboard is available to all logged-in users */}
                <Route index element={<Dashboard />} />
                
                {/* --- Routes Protected by Specific Permissions --- */}
                {/* A user must have 'branches.view' permission set to true to access this route */}
                <Route element={<PermissionRoute requiredPermission="branches.view" />}>
                    <Route path="branches" element={<BranchesContent />} />
                </Route>
                
                {/* A user must have 'collectors.view' permission */}
                <Route element={<PermissionRoute requiredPermission="collectors.view" />}>
                    <Route path="collectors" element={<CollectorsContent />} />
                </Route>
                
                {/* A user must have 'batches.view' permission */}
                <Route element={<PermissionRoute requiredPermission="batches.view" />}>
                    <Route path="batches" element={<BatchesContent />} />
                </Route>
                
                {/* A user must have 'students.view' permission */}
                <Route element={<PermissionRoute requiredPermission="students.view" />}>
                    <Route path="students" element={<StudentsContent />} />
                </Route>
                
                {/* A user must have 'transactions.view' permission */}
                <Route element={<PermissionRoute requiredPermission="transactions.view" />}>
                    <Route path="transactions" element={<TransactionsContent />} />
                </Route>
                
                {/* A user must have 'banks.view' permission */}
                <Route element={<PermissionRoute requiredPermission="banks.view" />}>
                    <Route path="banks" element={<BanksContent />} /> 
                </Route>
                
                {/* A user must have 'reports.view' permission */}
                <Route element={<PermissionRoute requiredPermission="reports.view" />}>
                    <Route path="reports" element={<OverallReports />} />
                </Route>
                
                {/* The Settings page is available to all logged-in users.
                    The component itself has logic to hide admin-only sections. */}
                <Route path="settings" element={<SettingsPage />} /> 
            </Route>
            
            {/* Fallback route to redirect any unknown paths to the homepage */}
            <Route path="*" element={<Navigate to="/" />} />
        </Routes>
    );
};

export default App;