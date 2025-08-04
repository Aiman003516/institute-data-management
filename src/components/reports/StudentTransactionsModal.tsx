// src/components/reports/StudentTransactionsModal.tsx
import React, { useState, useEffect } from 'react';
import { db, functions } from '../../firebase'; // Adjust path
import { collection, query, where, onSnapshot, orderBy } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

// --- Interfaces ---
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

// --- Icon Component ---
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const SpinnerIcon = () => (
    <svg className="animate-spin h-5 w-5 text-gray-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
    </svg>
);


const StudentTransactionsModal: React.FC<StudentTransactionsModalProps> = ({ student, isOpen, onClose }) => {
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isPrintingReceiptId, setIsPrintingReceiptId] = useState<string | null>(null);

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

    const handlePrintReceipt = async (transactionId: string) => {
        if (!transactionId) return;
        setIsPrintingReceiptId(transactionId);
        try {
            const generatePdf = httpsCallable(functions, 'generateReceiptPdf');
            const result = await generatePdf({ transactionId });
            const pdfData = (result.data as any).pdf;

            const byteCharacters = atob(pdfData);
            const byteNumbers = new Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            const blob = new Blob([byteArray], { type: 'application/pdf' });
            
            const pdfUrl = URL.createObjectURL(blob);
            const iframe = document.createElement('iframe');
            iframe.style.display = 'none';
            iframe.src = pdfUrl;
            document.body.appendChild(iframe);
            iframe.onload = () => {
                setTimeout(() => {
                    iframe.contentWindow?.focus();
                    iframe.contentWindow?.print();
                }, 100);
            };

        } catch (error) {
            console.error("Error generating receipt PDF:", error);
            alert("Failed to generate receipt. Please check the console for details.");
        } finally {
            setIsPrintingReceiptId(null);
        }
    };

    if (!isOpen || !student) return null;
    
    const totalPaid = (student.courseCost || 0) - (student.remainingBalance || 0);

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-start z-50 p-4 overflow-y-auto" dir="rtl">
            <div className="p-5 rounded-xl shadow-2xl w-full max-w-3xl border bg-white mt-8 mb-8">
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
                                    <th className="p-2 text-center">إجراء</th>
                                </tr>
                            </thead>
                            <tbody>
                                {transactions.length === 0 ? (
                                    <tr><td colSpan={5} className="text-center py-8 text-gray-500">لا توجد حركات مالية لهذا الطالب.</td></tr>
                                ) : (
                                    transactions.map((t) => (
                                        <tr key={t.id} className="border-b hover:bg-gray-50">
                                            <td className="p-2">{t.transactionDate}</td>
                                            <td className="p-2">{t.collectionMethod}</td>
                                            <td className="p-2 text-orange-600">{t.debit > 0 ? t.debit.toLocaleString() : '-'}</td>
                                            <td className="p-2 text-green-600">{t.credit > 0 ? t.credit.toLocaleString() : '-'}</td>
                                            <td className="p-2 text-center">
                                                {t.credit > 0 && ( // Only show print icon for payments (credit)
                                                    <button
                                                        onClick={() => handlePrintReceipt(t.id)}
                                                        disabled={isPrintingReceiptId === t.id}
                                                        className="p-1 text-gray-500 hover:text-blue-600 disabled:opacity-50 disabled:cursor-wait"
                                                        title="طباعة إيصال"
                                                    >
                                                        {isPrintingReceiptId === t.id ? <SpinnerIcon /> : <PrintIcon />}
                                                    </button>
                                                )}
                                            </td>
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