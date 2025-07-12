// src/components/reports/StudentTransactionsModal.tsx
import React, { useState, useEffect } from 'react';
import { db } from '../../firebase'; // Adjust path
import { collection, query, where, onSnapshot, orderBy } from 'firebase/firestore';

// Define interfaces locally or import them if they are shared
interface Student {
    id: string;
    fullName: string;
    courseCost: number;
    remainingBalance: number;
}

interface Transaction {
    id: string;
    transactionDate: string;
    debit: number;
    credit: number;
    collectionMethod: string;
}

interface StudentTransactionsModalProps {
    student: Student | null;
    isOpen: boolean;
    onClose: () => void;
}

const StudentTransactionsModal: React.FC<StudentTransactionsModalProps> = ({ student, isOpen, onClose }) => {
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        if (!student || !isOpen) return;

        setIsLoading(true);
        const q = query(
            collection(db, 'transactions'),
            where('studentId', '==', student.id),
            orderBy('transactionDate', 'asc')
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const transData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction));
            setTransactions(transData);
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching transactions for report:", error);
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [student, isOpen]);

    if (!isOpen || !student) return null;
    
    const totalPaid = (student.courseCost || 0) - (student.remainingBalance || 0);

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-start z-50 p-4 overflow-y-auto" dir="rtl">
            <div className="p-5 rounded-xl shadow-2xl w-full max-w-2xl border bg-white mt-8 mb-8">
                <div className="flex justify-between items-center border-b pb-3 mb-4">
                    <h2 className="text-xl font-bold text-theme-dark-primary">كشف حساب الطالب</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-800 text-2xl">&times;</button>
                </div>

                <div className="grid grid-cols-2 gap-4 text-sm bg-gray-50 p-4 rounded-lg mb-4">
                    <div><strong>اسم الطالب:</strong> {student.fullName}</div>
                    <div><strong>تكلفة الدورة الإجمالية:</strong> {(student.courseCost || 0).toLocaleString()}</div>
                    <div><strong>المبلغ المدفوع:</strong> {totalPaid.toLocaleString()}</div>
                    <div className="font-bold text-red-600"><strong>الرصيد المتبقي:</strong> {(student.remainingBalance || 0).toLocaleString()}</div>
                </div>

                <div className="overflow-y-auto max-h-96">
                     {isLoading ? (
                        <div className="text-center py-8 text-sm">جاري تحميل الحركات المالية...</div>
                    ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100 sticky top-0">
                                <tr>
                                    <th className="p-2 text-right">التاريخ</th>
                                    <th className="p-2 text-right">طريقة التحصيل</th>
                                    <th className="p-2 text-right">مدين (مستحق)</th>
                                    <th className="p-2 text-right">دائن (مدفوع)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {transactions.length === 0 ? (
                                    <tr><td colSpan={4} className="text-center py-8 text-gray-500">لا توجد حركات مالية لهذا الطالب.</td></tr>
                                ) : (
                                    transactions.map((t) => (
                                        <tr key={t.id} className="border-b hover:bg-gray-50">
                                            <td className="p-2">{t.transactionDate}</td>
                                            <td className="p-2">{t.collectionMethod}</td>
                                            <td className="p-2 text-orange-600">{t.debit > 0 ? t.debit.toLocaleString() : '-'}</td>
                                            <td className="p-2 text-green-600">{t.credit > 0 ? t.credit.toLocaleString() : '-'}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    )}
                </div>
                 <div className="flex justify-end pt-4 mt-4 border-t">
                     <button onClick={onClose} className="m-1 px-5 py-1.5 text-sm border rounded-lg hover:bg-gray-100">
                        إغلاق
                    </button>
                 </div>
            </div>
        </div>
    );
};

export default StudentTransactionsModal;