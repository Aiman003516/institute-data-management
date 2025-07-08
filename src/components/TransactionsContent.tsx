// src/components/TransactionsContent.tsx
import React, { useState, useEffect } from 'react';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, writeBatch } from 'firebase/firestore';

// --- Icon ---
const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;

// --- Interfaces ---
interface Transaction {
    id: string;
    sequence: string; // This field is still part of the data model, but not directly displayed as a separate column.
    studentId: string;
    transactionDate: string;
    collectionMethod: string;
    collectorId: string;
    branchId: string;
    debit: number;
    credit: number;
    createdBy?: string;
    createdAt?: any;
}
interface StudentInfo { id: string; fullName: string; }
interface CollectorInfo { id: string; collectorName: string; }
interface BranchInfo { id: string; branchName: string; }

const initialFormData: Omit<Transaction, 'id' | 'createdBy' | 'createdAt'> = {
    sequence: '', studentId: '', transactionDate: '', collectionMethod: 'Cash',
    collectorId: '', branchId: '', debit: 0, credit: 0,
};

// --- Main Component ---
const TransactionsContent: React.FC = () => {
    const { user } = useAuth();
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [students, setStudents] = useState<StudentInfo[]>([]);
    const [collectors, setCollectors] = useState<CollectorInfo[]>([]);
    const [branches, setBranches] = useState<BranchInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);

    // --- Data Fetching ---
    useEffect(() => {
        if (!user) return;
        const commonQuery = (col: string) => query(collection(db, col), where("createdBy", "==", user.uid));

        const unsubStudents = onSnapshot(commonQuery('students'), snap => setStudents(snap.docs.map(d => ({ id: d.id, fullName: d.data().fullName }))));
        const unsubCollectors = onSnapshot(commonQuery('collectors'), snap => setCollectors(snap.docs.map(d => ({ id: d.id, collectorName: d.data().collectorName }))));
        const unsubBranches = onSnapshot(commonQuery('branches'), snap => setBranches(snap.docs.map(d => ({ id: d.id, branchName: d.data().branchName }))));
        
        const unsubTransactions = onSnapshot(commonQuery('transactions'), snap => {
            setTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() } as Transaction)));
            setIsDataLoading(false);
        });

        return () => { unsubStudents(); unsubCollectors(); unsubBranches(); unsubTransactions(); };
    }, [user]);

    const transactionsWithNames = transactions.map(t => ({
        ...t,
        studentName: students.find(s => s.id === t.studentId)?.fullName || 'N/A',
        collectorName: collectors.find(c => c.id === t.collectorId)?.collectorName || 'N/A',
        branchName: branches.find(b => b.id === t.branchId)?.branchName || 'N/A',
    }));

    // --- CRUD Handlers ---
    const openAddNewModal = () => {
        setEditingTransaction(null);
        // Retain sequence generation for consistency and database.
        setFormData({ ...initialFormData, sequence: `TR-${Date.now().toString().slice(-6)}` });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (transaction: Transaction) => {
        setEditingTransaction(transaction);
        const { id, createdBy, createdAt, ...data } = transaction;
        setFormData(data);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDeleteSelected = async () => {
        if (selectedIds.length === 0 || !window.confirm(`هل أنت متأكد من حذف ${selectedIds.length} تحصيل؟`)) return;
        setIsLoading(true);
        try {
            const batch = writeBatch(db);
            selectedIds.forEach(id => batch.delete(doc(db, 'transactions', id)));
            await batch.commit();
            setSelectedIds([]);
        } catch (error) {
            console.error("Error deleting selected transactions:", error);
            setFormError("فشل حذف التحصيلات المحددة.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleDeleteRow = async (id: string) => {
        if (window.confirm(`هل أنت متأكد من حذف هذا التحصيل؟`)) {
            setIsLoading(true);
            try {
                await deleteDoc(doc(db, 'transactions', id));
            } catch (error) {
                console.error("Error deleting transaction:", error);
                setFormError("فشل حذف التحصيل.");
            } finally {
                setIsLoading(false);
            }
        }
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        setIsLoading(true); setFormError(null);

        const dataToSave = {
            ...formData,
            debit: Number(formData.debit) || 0,
            credit: Number(formData.credit) || 0,
        };

        try {
            if (editingTransaction) {
                await updateDoc(doc(db, 'transactions', editingTransaction.id), { ...dataToSave, lastModifiedAt: serverTimestamp() });
            } else {
                await addDoc(collection(db, 'transactions'), { ...dataToSave, createdBy: user.uid, createdAt: serverTimestamp() });
            }
            setIsFormOpen(false);
        } catch (error) {
            console.error("Error saving transaction:", error);
            setFormError("فشل الحفظ. تحقق من أذونات قاعدة البيانات.");
        }
        finally { setIsLoading(false); }
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? transactions.map(t => t.id) : []); };
    const isAllSelected = transactions.length > 0 && selectedIds.length === transactions.length;

    return (
        <div className="h-full" dir="rtl">
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول التحصيلات</h2>
                        {selectedIds.length > 0 && (
                            <button onClick={handleDeleteSelected} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>
                                {`حذف (${selectedIds.length})`}
                            </button>
                        )}
                    </div>
                    <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue">إضافة تحصيل</button>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (<div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="p-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="p-2 text-center w-12">#</th> {/* Column for row numbering */}
                                    <th className="p-2 text-right">كود التحصيل</th> {/* Changed from t.sequence to t.sequence to keep the actual sequence number from Firestore */}
                                    <th className="p-2 text-right">اسم الطالب</th>
                                    <th className="p-2 text-right">التاريخ</th>
                                    <th className="p-2 text-right">طريقة التحصيل</th>
                                    <th className="p-2 text-right">المحصل</th>
                                    <th className="p-2 text-right">الفرع</th>
                                    <th className="p-2 text-right">المدين</th>
                                    <th className="p-2 text-right">الدائن</th>
                                    <th className="p-2 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {transactionsWithNames.length === 0 ? (
                                    <tr><td colSpan={11} className="text-center py-8 text-gray-500">لم يتم إضافة أي تحصيلات بعد.</td></tr>
                                ) : (
                                    transactionsWithNames.map((t, index) => (
                                        <tr key={t.id} className={`border-b cursor-pointer ${selectedIds.includes(t.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} onClick={() => handleRowClick(t.id)} onDoubleClick={() => handleDoubleClickEdit(t)}>
                                            <td className="p-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, t.id)}><input type="checkbox" checked={selectedIds.includes(t.id)} readOnly /></td>
                                            <td className="p-2 text-center font-medium text-gray-600">{index + 1}</td> {/* Displaying the index as a professional row number */}
                                            <td className="p-2">{t.sequence}</td> {/* This is the actual sequence data */}
                                            <td className="p-2">{t.studentName}</td>
                                            <td className="p-2">{t.transactionDate}</td>
                                            <td className="p-2">{t.collectionMethod}</td>
                                            <td className="p-2">{t.collectorName}</td>
                                            <td className="p-2">{t.branchName}</td>
                                            <td className="p-2">{t.debit}</td>
                                            <td className="p-2">{t.credit}</td>
                                            <td className="p-2 text-center"><button onClick={(e) => { e.stopPropagation(); handleDeleteRow(t.id); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button></td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>

            {isFormOpen && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
                    <div className="p-4 rounded-xl shadow-2xl w-full max-w-lg border bg-white/95" dir="rtl">
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-4">{editingTransaction ? 'تعديل تحصيل' : 'إضافة تحصيل جديد'}</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-2">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <input name="sequence" placeholder="تسلسل" value={formData.sequence} onChange={handleInputChange} className="p-1.5 text-sm border rounded" required />
                                <input type="date" name="transactionDate" value={formData.transactionDate} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" />
                                <select name="studentId" value={formData.studentId} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white md:col-span-2" required>
                                    <option value="">اختر الطالب</option>
                                    {students.map(s => <option key={s.id} value={s.id}>{s.fullName}</option>)}
                                </select>
                                <select name="branchId" value={formData.branchId} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white" required>
                                    <option value="">اختر الفرع</option>
                                    {branches.map(b => <option key={b.id} value={b.id}>{b.branchName}</option>)}
                                </select>
                                <select name="collectorId" value={formData.collectorId} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white" required>
                                    <option value="">اختر المحصل</option>
                                    {collectors.map(c => <option key={c.id} value={c.id}>{c.collectorName}</option>)}
                                </select>
                                <select name="collectionMethod" value={formData.collectionMethod} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white md:col-span-2" required>
                                    <option value="Cash">نقداً</option>
                                    <option value="Bank Transfer">تحويل بنكي</option>
                                    <option value="Check">شيك</option>
                                </select>
                                <input type="number" name="debit" placeholder="المدين" value={formData.debit || ''} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                <input type="number" name="credit" placeholder="الدائن" value={formData.credit || ''} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                            </div>
                            {formError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md">{formError}</p>}
                            <div className="flex justify-end space-x-4 space-x-reverse pt-2">
                                <button type="button" onClick={() => setIsFormOpen(false)} className="m-1 px-5 py-1.5 text-sm border rounded-lg">إلغاء</button>
                                <button type="submit" className="m-1 px-5 py-1.5 text-sm bg-delft-blue text-white rounded-lg" disabled={isLoading}>{isLoading ? 'جاري...' : 'حفظ'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default TransactionsContent;