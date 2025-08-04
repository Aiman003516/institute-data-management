// src/components/TransactionsContent.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db, functions } from '../firebase';
import { useAuth } from '../context/AuthContext';
import {
    collection,
    query,
    where,
    onSnapshot,
    doc,
    serverTimestamp,
    getDoc,
    runTransaction,
    increment
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import InfoModal from './common/InfoModal';
import SearchableSelect from './common/SearchableSelect';

// --- Icons ---
const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
const SearchIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>;
const ReceiptIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const SpinnerIcon = () => (
    <svg className="animate-spin h-4 w-4 text-gray-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
    </svg>
);


// --- Interfaces ---
interface Transaction { id: string; sequence: string; studentId: string; transactionDate: string; collectionMethod: string; collectorId: string; branchId: string; debit: number; credit: number; description?: string; createdBy?: string; createdAt?: any; newRemainingBalance?: number; }
interface StudentFinancialInfo { id: string; fullName: string; remainingBalance: number; courseCost: number; branchId: string; createdBy: string; phone?: string; nationalId?: string; monthlyInstallment?: number; } 
interface CollectorInfo { id: string; collectorName: string; }
interface BranchInfo { id: string; branchName: string; }

const initialFormData: Omit<Transaction, 'id' | 'createdBy' | 'createdAt' | 'newRemainingBalance'> = {
    sequence: '', studentId: '', transactionDate: '', collectionMethod: 'Bank Transfer',
    collectorId: '', branchId: '', debit: 0, credit: 0, description: ''
};

const TransactionsContent: React.FC = () => {
    const { user, userProfile, permissions } = useAuth();
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [students, setStudents] = useState<StudentFinancialInfo[]>([]);
    const [collectors, setCollectors] = useState<CollectorInfo[]>([]);
    const [branches, setBranches] = useState<BranchInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
    const [infoModalMessage] = useState('');
    const [selectedStudentBalance, setSelectedStudentBalance] = useState<number | null>(null);
    const [selectedStudentPaid, setSelectedStudentPaid] = useState<number | null>(null);
    const [systemMonthlyInstallment, setSystemMonthlyInstallment] = useState<number>(0);
    const [selectedStudentMonthlyInstallment, setSelectedStudentMonthlyInstallment] = useState<number | null>(null);
    const [isPrintingReceiptId, setIsPrintingReceiptId] = useState<string | null>(null);

    const canAdd = permissions?.transactions?.add || false;
    const canEdit = permissions?.transactions?.edit || false;
    const canDelete = permissions?.transactions?.delete || false;

    useEffect(() => {
        if (!user) return;
        const commonQuery = (col: string) => query(collection(db, col));
        
        const unsubStudents = onSnapshot(commonQuery('students'), snap => setStudents(snap.docs.map(d => ({ 
            id: d.id, 
            fullName: d.data().fullName, 
            remainingBalance: d.data().remainingBalance, 
            courseCost: d.data().courseCost,
            branchId: d.data().branchId, 
            createdBy: d.data().createdBy,
            phone: d.data().phone,
            nationalId: d.data().nationalId,
            monthlyInstallment: d.data().monthlyInstallment,
        } as StudentFinancialInfo))));

        const unsubCollectors = onSnapshot(commonQuery('collectors'), snap => setCollectors(snap.docs.map(d => ({ id: d.id, collectorName: d.data().collectorName }))));
        const unsubBranches = onSnapshot(commonQuery('branches'), snap => setBranches(snap.docs.map(d => ({ id: d.id, branchName: d.data().branchName }))));
        
        const fetchSystemSettings = async () => {
            try {
                const settingsDoc = await getDoc(doc(db, 'settings', 'system'));
                if (settingsDoc.exists()) {
                    const settingsData = settingsDoc.data();
                    setSystemMonthlyInstallment(settingsData.monthlyDebit || 0);
                }
            } catch (error) {
                console.error("Error fetching system settings:", error);
            }
        };
        fetchSystemSettings();

        let transactionsQuery;
        if (userProfile?.role === 'Admin') {
            transactionsQuery = query(collection(db, 'transactions'));
        } else {
            transactionsQuery = query(collection(db, 'transactions'), where("createdBy", "==", user.uid));
        }

        const unsubTransactions = onSnapshot(transactionsQuery, snap => {
            setTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() } as Transaction)));
            setIsDataLoading(false);
        });

        return () => { unsubStudents(); unsubCollectors(); unsubBranches(); unsubTransactions(); };
    }, [user, userProfile]);

    const enrichedTransactions = useMemo(() => {
        return transactions.map(t => {
            const student = students.find(s => s.id === t.studentId);
            const studentName = student?.fullName || 'N/A';
            const studentPhone = student?.phone || '';
            const studentNationalId = student?.nationalId || '';
            const collectorName = collectors.find(c => c.id === t.collectorId)?.collectorName || 'N/A';
            const branchName = branches.find(b => b.id === t.branchId)?.branchName || 'N/A';

            const balanceAfter = t.newRemainingBalance;
            const totalPaid = student && typeof balanceAfter === 'number'
                ? student.courseCost - balanceAfter
                : null;

            return { ...t, studentName, studentPhone, studentNationalId, collectorName, branchName, totalPaid, balanceAfter };
        });
    }, [transactions, students, collectors, branches]);

    const filteredTransactions = enrichedTransactions.filter(t =>
        t.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.studentNationalId.includes(searchTerm) ||
        t.studentPhone.includes(searchTerm)
    );

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || !formData.studentId) { setFormError("يجب اختيار طالب."); return; }
        if (editingTransaction && !canEdit) { setFormError("You don't have permission to edit transactions."); return; }
        if (!editingTransaction && !canAdd) { setFormError("You don't have permission to add transactions."); return; }

        setIsLoading(true);
        setFormError(null);

        const dataToSave = { ...formData, debit: Number(formData.debit) || 0, credit: Number(formData.credit) || 0 };
        const studentRef = doc(db, 'students', dataToSave.studentId);

        try {
            const newRemainingBalance = await runTransaction(db, async (transaction) => {
                const studentDoc = await transaction.get(studentRef);
                if (!studentDoc.exists()) throw new Error("Student document not found!");
                
                const currentStudentBalance = Number(studentDoc.data()?.remainingBalance || 0);
                let finalBalance;

                if (editingTransaction) {
                    const transactionRef = doc(db, 'transactions', editingTransaction.id);
                    const originalCredit = editingTransaction.credit || 0;
                    const newCredit = dataToSave.credit;
                    const balanceAdjustment = originalCredit - newCredit;
                    finalBalance = currentStudentBalance + balanceAdjustment;
                    
                    const dataWithNoSequence = { ...dataToSave };
                    delete (dataWithNoSequence as any).sequence;

                    transaction.update(studentRef, { remainingBalance: increment(balanceAdjustment) });
                    transaction.update(transactionRef, { ...dataWithNoSequence, lastModifiedAt: serverTimestamp(), newRemainingBalance: finalBalance });
                } else {
                    const newTransactionRef = doc(collection(db, 'transactions'));
                    const newSequence = `TR-${newTransactionRef.id.slice(0, 6).toUpperCase()}`;
                    
                    finalBalance = currentStudentBalance - dataToSave.credit;
                    transaction.update(studentRef, { remainingBalance: increment(-dataToSave.credit) });
                    transaction.set(newTransactionRef, { 
                        ...dataToSave,
                        sequence: newSequence,
                        createdBy: user.uid, 
                        createdAt: serverTimestamp(),
                        newRemainingBalance: finalBalance
                    });
                }
                return finalBalance;
            });

            setStudents(prevStudents => prevStudents.map(s => s.id === dataToSave.studentId ? { ...s, remainingBalance: newRemainingBalance } : s));
            setIsFormOpen(false);
        } catch (error) {
            console.error("Transaction failed: ", error);
            setFormError("فشل حفظ التحصيل. قد تكون بيانات الطالب غير متوفرة.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleDelete = async (ids: string[]) => {
        if (!canDelete) { setFormError("You don't have permission to delete transactions."); return; }
        if (ids.length === 0) return;
        if (!window.confirm(`هل أنت متأكد من حذف ${ids.length} تحصيل؟`)) return;

        setIsLoading(true);
        setFormError(null);

        for (const transactionId of ids) {
            const transactionRef = doc(db, 'transactions', transactionId);
            try {
                await runTransaction(db, async (dbTransaction) => {
                    const transactionDoc = await dbTransaction.get(transactionRef);
                    if (!transactionDoc.exists()) { throw new Error(`Transaction with ID ${transactionId} not found.`); }
                    const transactionData = transactionDoc.data();
                    const studentRef = doc(db, 'students', transactionData.studentId);
                    const creditToRestore = transactionData.credit || 0;

                    dbTransaction.update(studentRef, { remainingBalance: increment(creditToRestore) });
                    dbTransaction.delete(transactionRef);
                });
            } catch (error) {
                console.error(`Failed to delete transaction ${transactionId}:`, error);
                setFormError(`فشل حذف التحصيل ${transactionId}.`);
                break;
            }
        }

        setSelectedIds(prev => prev.filter(id => !ids.includes(id)));
        setIsLoading(false);
    };

    const openAddNewModal = async () => {
        if (!canAdd) return;
        const today = new Date().toISOString().split('T')[0];
        setEditingTransaction(null);
        setFormData({ ...initialFormData, sequence: 'سيتم إنشاؤه بعد الحفظ', transactionDate: today });
        setSelectedStudentBalance(null);
        setSelectedStudentPaid(null);
        setSelectedStudentMonthlyInstallment(null);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (transaction: Transaction) => {
        if (!canEdit) return;
        const student = students.find(s => s.id === transaction.studentId);
        if (student) {
            setSelectedStudentBalance(student.remainingBalance + (transaction.credit || 0));
            setSelectedStudentPaid(student.courseCost - (student.remainingBalance + (transaction.credit || 0) ));
            setSelectedStudentMonthlyInstallment(systemMonthlyInstallment);
        } else {
            setSelectedStudentBalance(null);
            setSelectedStudentPaid(null);
            setSelectedStudentMonthlyInstallment(null);
        }
        setEditingTransaction(transaction);
        const { id, createdBy, createdAt, ...data } = transaction;
        setFormData(data);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: (name === 'credit') ? value.replace(/[^0-9]/g, '') : value }));
    };

    const handleSelectChange = async (name: string, value: string) => {
        setFormData(prev => ({ ...prev, [name]: value }));
        if (name === 'studentId') {
            const selectedStudent = students.find(s => s.id === value);
            if (selectedStudent) {
                setSelectedStudentBalance(selectedStudent.remainingBalance);
                setSelectedStudentPaid(selectedStudent.courseCost - selectedStudent.remainingBalance);
                setSelectedStudentMonthlyInstallment(systemMonthlyInstallment);
                setFormData(prev => ({ ...prev, studentId: value, branchId: selectedStudent.branchId || '', collectorId: selectedStudent.createdBy || '' }));
            } else {
                setSelectedStudentBalance(null);
                setSelectedStudentPaid(null);
                setSelectedStudentMonthlyInstallment(null);
            }
        }
    };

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

    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? transactions.map(t => t.id) : []); };
    const isAllSelected = transactions.length > 0 && selectedIds.length === transactions.length;

    const studentOptions = useMemo(() => students.map(s => ({ value: s.id, label: `${s.fullName} (${s.nationalId || 'N/A'})` })), [students]);
    const branchOptions = useMemo(() => branches.map(b => ({ value: b.id, label: b.branchName })), [branches]);
    const collectorOptions = useMemo(() => collectors.map(c => ({ value: c.id, label: c.collectorName })), [collectors]);

    return (
        <div className="h-full" dir="rtl">
            <InfoModal isOpen={isInfoModalOpen} onClose={() => setIsInfoModalOpen(false)} title="عملية مرفوضة" message={infoModalMessage} />
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">شاشة التحصيلات</h2>
                        {canDelete && selectedIds.length > 0 && (
                            <button onClick={() => handleDelete(selectedIds)} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>{`حذف (${selectedIds.length})`}</button>
                        )}
                    </div>
                    <div className="flex items-center gap-x-4">
                        <div className="relative"><span className="absolute inset-y-0 left-0 flex items-center pl-3"><SearchIcon /></span><input type="text" placeholder="بحث باسم الطالب, الهوية, أو الهاتف..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full pl-10 pr-4 py-1.5 border rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-delft-blue" /></div>
                        {canAdd && (
                           <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue whitespace-nowrap">إضافة تحصيل</button>
                        )}
                    </div>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (<div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="px-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="px-2 text-right">اسم الطالب</th>
                                    <th className="px-2 text-right">التاريخ</th>
                                    <th className="px-2 text-right">مدين</th>
                                    <th className="px-2 text-right">دائن</th>
                                    <th className="px-2 text-right">المبلغ المسدد</th>
                                    <th className="px-2 text-right">المبلغ المتبقي</th>
                                    <th className="px-2 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredTransactions.map((t) => (
                                    <tr key={t.id} className={`border-b cursor-pointer h-4 ${selectedIds.includes(t.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} onClick={() => handleRowClick(t.id)} onDoubleClick={() => handleDoubleClickEdit(t)}>
                                        <td className="px-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, t.id)}><input type="checkbox" checked={selectedIds.includes(t.id)} readOnly /></td>
                                        <td className="px-2">{t.studentName}</td>
                                        <td className="px-2">{t.transactionDate}</td>
                                        <td className="px-2 text-orange-600">{t.debit > 0 ? t.debit.toLocaleString() : '-'}</td>
                                        <td className="px-2 text-green-600">{t.credit > 0 ? t.credit.toLocaleString() : '-'}</td>
                                        <td className="px-2 text-blue-600">{t.totalPaid !== null ? t.totalPaid.toLocaleString() : '-'}</td>
                                        <td className="px-2 text-red-600">{t.balanceAfter !== null ? t.balanceAfter?.toLocaleString() : '-'}</td>
                                        <td className="px-2 text-center flex justify-center items-center gap-x-2">
                                            <button onClick={(e) => { e.stopPropagation(); handlePrintReceipt(t.id); }} className="text-blue-500 hover:text-blue-700 p-1 rounded-full hover:bg-blue-100 disabled:opacity-50 disabled:cursor-wait" title="طباعة سند قبض" disabled={isPrintingReceiptId === t.id}>
                                                {isPrintingReceiptId === t.id ? <SpinnerIcon /> : <ReceiptIcon />}
                                            </button>
                                            {canDelete && (
                                                <button onClick={(e) => { e.stopPropagation(); handleDelete([t.id]); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>

            {isFormOpen && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
                    <div className="p-4 rounded-lg shadow-2xl w-full max-w-4xl bg-white border" dir="rtl">
                        <h2 className="text-xl font-bold text-center text-slate-800 mb-4">{editingTransaction ? 'تعديل تحصيل' : 'إضافة تحصيل جديد'}</h2>
                        <form onSubmit={handleFormSubmit}>
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-x-3"><label className="font-semibold text-gray-600">كود التحصيل:</label><input name="sequence" value={formData.sequence} className="flex-1 px-3 py-1.5 text-sm border bg-gray-200 rounded-md cursor-not-allowed" required disabled /></div>
                                        <div className="flex items-center gap-x-3"><label className="font-semibold text-gray-600">تاريخ التحصيل:</label><input type="date" name="transactionDate" value={formData.transactionDate} onChange={e => setFormData(prev => ({...prev, transactionDate: e.target.value}))} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" /></div>
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-x-3"><label className="font-semibold text-gray-600">طريقة السداد:</label>
                                            <select name="collectionMethod" value={formData.collectionMethod} onChange={e => handleSelectChange('collectionMethod', e.target.value)} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" required>
                                                <option value="Bank Transfer">تحويل بنكي</option><option value="Cash">نقداً</option><option value="Check">شيك</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 border-t pt-3">
                                    <div className="flex items-center gap-x-2"><label className="font-semibold text-gray-600">اسم الطالب:</label><div className="flex-1"><SearchableSelect options={studentOptions} value={formData.studentId} onChange={value => handleSelectChange('studentId', value)} disabled={!!editingTransaction} placeholder="بحث أو اختيار طالب..." /></div></div>
                                    <div className="flex items-center gap-x-2"><label className="font-semibold text-gray-600">الفرع:</label><div className="flex-1"><SearchableSelect options={branchOptions} value={formData.branchId} onChange={value => handleSelectChange('branchId', value)} placeholder="اختر الفرع" /></div></div>
                                    <div className="flex items-center gap-x-2"><label className="font-semibold text-gray-600">المحصل:</label><div className="flex-1"><SearchableSelect options={collectorOptions} value={formData.collectorId} onChange={value => handleSelectChange('collectorId', value)} placeholder="اختر المحصل" /></div></div>
                                </div>
                                <div className="border-t pt-3">
                                    <h3 className="font-semibold mb-2">الحركة المالية:</h3>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6">
                                        <div className="md:col-span-1 flex items-center gap-x-3"><label className="font-semibold text-gray-600">المبلغ المسدد:</label><input type="text" name="credit" value={formData.credit || ''} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" /></div>
                                        <div className="md:col-span-2 flex items-center gap-x-3"><label className="font-semibold text-gray-600">البيان:</label><textarea name="description" value={formData.description || ''} onChange={handleInputChange} className="flex-1 px-3 py-1.5 border bg-gray-100 text-sm rounded-md" rows={1}></textarea></div>
                                    </div>
                                </div>
                            </div>
                            <div className="grid grid-cols-3 gap-4 mt-4">
                                <div className="p-2 border rounded-md text-center bg-gray-50">
                                    <span className="text-sm text-gray-500 block">القسط الشهري</span>
                                    <span className="font-bold text-lg">{selectedStudentMonthlyInstallment?.toLocaleString() || '---'}</span>
                                </div>
                                <div className="p-2 border rounded-md text-center bg-green-50">
                                    <span className="text-sm text-gray-500 block">اجمالي المحصل</span>
                                    <span className="font-bold text-lg text-green-600">{selectedStudentPaid?.toLocaleString() || '---'}</span>
                                </div>
                                <div className="p-2 border rounded-md text-center bg-red-50">
                                    <span className="text-sm text-gray-500 block">اجمالي المتبقي</span>
                                    <span className="font-bold text-lg text-red-600">{selectedStudentBalance?.toLocaleString() || '---'}</span>
                                </div>
                            </div>
                            {formError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 mt-3 mx-auto max-w-lg rounded-md">{formError}</p>}
                            <div className="flex justify-end pt-3 mt-3 border-t border-gray-200">
                                <button type="button" onClick={() => setIsFormOpen(false)} className="px-6 py-2 text-sm border border-gray-400 text-gray-700 bg-white rounded-md hover:bg-gray-100">إلغاء</button>
                                <button type="submit" className="px-6 py-2 ml-3 text-sm bg-slate-800 text-white rounded-md hover:bg-slate-700" disabled={isLoading}>{isLoading ? 'جاري...' : 'حفظ'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default TransactionsContent;