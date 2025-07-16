// src/pages/UnauthorizedPage.tsx
import React from 'react';
import { Link } from 'react-router-dom';

const UnauthorizedPage: React.FC = () => {
    return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-theme-light-secondary p-4 text-center" dir="rtl">
            <div className="text-9xl font-black text-red-200">
                403
            </div>
            <h1 className="text-3xl font-bold text-theme-dark-primary mt-4">غير مصرح لك بالوصول</h1>
            <p className="text-gray-600 mt-2 max-w-sm">
                عفواً، يبدو أن الدور الخاص بك لا يملك الصلاحيات اللازمة لعرض هذه الصفحة. يرجى التواصل مع المسؤول إذا كنت تعتقد أن هذا خطأ.
            </p>
            <Link
                to="/"
                className="mt-8 px-8 py-3 font-bold text-white bg-delft-blue rounded-lg hover:bg-polynesian-blue transition-colors focus:outline-none"
            >
                العودة إلى الصفحة الرئيسية
            </Link>
        </div>
    );
};

export default UnauthorizedPage;