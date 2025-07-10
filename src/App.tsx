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
import OverallReports from './components/reports/OverallReports'; // ADD THIS LINE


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
            <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
            
            <Route path="/" element={<ProtectedRoute><MainPage /></ProtectedRoute>}>
                <Route index element={<Dashboard />} />
                <Route path="branches" element={<BranchesContent />} />
                <Route path="collectors" element={<CollectorsContent />} />
                <Route path="batches" element={<BatchesContent />} />
                <Route path="students" element={<StudentsContent />} />
                <Route path="transactions" element={<TransactionsContent />} />
                <Route path="banks" element={<BanksContent />} /> 
                <Route path="reports" element={<OverallReports />} /> {/* ADD THIS ROUTE */}
                <Route path="settings" element={<SettingsPage />} /> 
            </Route>
            
            <Route path="*" element={<Navigate to="/" />} />
        </Routes>
    );
};

export default App;