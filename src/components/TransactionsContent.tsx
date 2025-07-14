// src/components/TransactionsContent.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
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
import InfoModal from './common/InfoModal';
import SearchableSelect from './common/SearchableSelect';

const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
const SearchIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>;

interface Transaction { id: string; sequence: string; studentId: string; transactionDate: string; collectionMethod: string; collectorId: string; branchId: string; debit: number; credit: number; createdBy?: string; createdAt?: any; newRemainingBalance?: number; }
// Updated StudentFinancialInfo to include phone and nationalId for search
interface StudentFinancialInfo { id: string; fullName: string; remainingBalance: number; courseCost: number; branchId: string; createdBy: string; phone?: string; nationalId?: string; } 
interface CollectorInfo { id: string; collectorName: string; }
interface BranchInfo { id: string; branchName: string; }

const initialFormData: Omit<Transaction, 'id' | 'createdBy' | 'createdAt' | 'newRemainingBalance'> = {
    sequence: '', studentId: '', transactionDate: '', collectionMethod: 'Cash',
    collectorId: '', branchId: '', debit: 0, credit: 0,
};

const TransactionsContent: React.FC = () => {
    const { user, permissions } = useAuth();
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

    const canAdd = permissions?.transactions?.add || false;
    const canEdit = permissions?.transactions?.edit || false;
    const canDelete = permissions?.transactions?.delete || false;

    useEffect(() => {
        if (!user) return;
        const commonQuery = (col: string) => query(collection(db, col));
        
        // Fetch students with branchId and createdBy (collectorId)
        const unsubStudents = onSnapshot(commonQuery('students'), snap => setStudents(snap.docs.map(d => ({ 
            id: d.id, 
            fullName: d.data().fullName, 
            remainingBalance: d.data().remainingBalance, 
            courseCost: d.data().courseCost,
            branchId: d.data().branchId, 
            createdBy: d.data().createdBy,
            phone: d.data().phone,
            nationalId: d.data().nationalId,
        } as StudentFinancialInfo))));

        const unsubCollectors = onSnapshot(commonQuery('collectors'), snap => setCollectors(snap.docs.map(d => ({ id: d.id, collectorName: d.data().collectorName }))));
        const unsubBranches = onSnapshot(commonQuery('branches'), snap => setBranches(snap.docs.map(d => ({ id: d.id, branchName: d.data().branchName }))));
        const unsubTransactions = onSnapshot(query(collection(db, 'transactions'), where("createdBy", "==", user.uid)), snap => {
            setTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() } as Transaction)));
            setIsDataLoading(false);
        });
        return () => { unsubStudents(); unsubCollectors(); unsubBranches(); unsubTransactions(); };
    }, [user]);

    const enrichedTransactions = useMemo(() => {
        return transactions.map(t => {
            const student = students.find(s => s.id === t.studentId);
            const studentName = student?.fullName || 'N/A';
            const studentPhone = student?.phone || '';
            const studentNationalId = student?.nationalId || '';
            const collectorName = collectors.find(c => c.id === t.collectorId)?.collectorName || 'N/A';
            const branchName = branches.find(b => b.id === t.branchId)?.branchName || 'N/A';

            // Calculate paid amount based on the balance *after* this transaction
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
            await runTransaction(db, async (transaction) => {
                const studentDoc = await transaction.get(studentRef);
                if (!studentDoc.exists()) {
                    throw new Error("Student document not found!");
                }
                const currentStudentBalance = Number(studentDoc.data()?.remainingBalance || 0);

                if (editingTransaction) {
                    const transactionRef = doc(db, 'transactions', editingTransaction.id);
                    const originalCredit = editingTransaction.credit || 0;
                    const newCredit = dataToSave.credit;
                    const balanceAdjustment = originalCredit - newCredit;

                    transaction.update(studentRef, { remainingBalance: increment(balanceAdjustment) });
                    transaction.update(transactionRef, { ...dataToSave, lastModifiedAt: serverTimestamp() });
                } else {
                    const newTransactionRef = doc(collection(db, 'transactions'));
                    const newRemainingBalance = currentStudentBalance - dataToSave.credit; 
                    transaction.set(newTransactionRef, { 
                        ...dataToSave, 
                        createdBy: user.uid, 
                        createdAt: serverTimestamp(),
                        newRemainingBalance: newRemainingBalance
                    });
                }
            });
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
        
        let debitAmount = 0;
        try {
            const settingsDoc = await getDoc(doc(db, 'settings', 'system'));
            if (settingsDoc.exists() && settingsDoc.data().monthlyDebit) {
                debitAmount = settingsDoc.data().monthlyDebit;
            }
        } catch (error) {
            console.error("Could not fetch system settings for debit amount, using fallback.", error);
        }

        setFormData({ ...initialFormData, sequence: `TR-${Date.now().toString().slice(-6)}`, transactionDate: today, debit: debitAmount });
        setSelectedStudentBalance(null);
        setSelectedStudentPaid(null);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (transaction: Transaction) => {
        if (!canEdit) return;
        const student = students.find(s => s.id === transaction.studentId);
        if (student) {
            setSelectedStudentBalance(student.remainingBalance);
            setSelectedStudentPaid(student.courseCost - student.remainingBalance);
        } else {
            setSelectedStudentBalance(null);
            setSelectedStudentPaid(null);
        }
        setEditingTransaction(transaction);
        const { id, createdBy, createdAt, ...data } = transaction;
        setFormData(data);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: (name === 'debit' || name === 'credit') ? value.replace(/[^0-9]/g, '') : value }));
    };

    const handleSelectChange = (name: string, value: string) => {
        if (name === 'studentId') {
            const selectedStudent = students.find(s => s.id === value);
            if (selectedStudent) {
                setSelectedStudentBalance(selectedStudent.remainingBalance);
                setSelectedStudentPaid(selectedStudent.courseCost - selectedStudent.remainingBalance);
                // Automatically set branchId and collectorId based on selected student
                setFormData(prev => ({
                    ...prev,
                    studentId: value,
                    branchId: selectedStudent.branchId || '', // Populate branch ID
                    collectorId: selectedStudent.createdBy || '', // Populate collector ID (createdBy from student)
                }));
                return; // Exit to prevent overwriting by the generic setFormData below
            } else {
                setSelectedStudentBalance(null);
                setSelectedStudentPaid(null);
                setFormData(prev => ({ // Clear related fields if student not found
                    ...prev,
                    studentId: value,
                    branchId: '',
                    collectorId: '',
                }));
                return;
            }
        }
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? transactions.map(t => t.id) : []); };
    const isAllSelected = transactions.length > 0 && selectedIds.length === transactions.length;

    // Prepare options for SearchableSelect
    const studentOptions = useMemo(() => students.map(s => ({ value: s.id, label: `${s.fullName} (${s.nationalId || 'N/A'})` })), [students]);
    const branchOptions = useMemo(() => branches.map(b => ({ value: b.id, label: b.branchName })), [branches]);
    const collectorOptions = useMemo(() => collectors.map(c => ({ value: c.id, label: c.collectorName })), [collectors]);


    return (
        <div className="h-full" dir="rtl">
            <InfoModal isOpen={isInfoModalOpen} onClose={() => setIsInfoModalOpen(false)} title="عملية مرفوضة" message={infoModalMessage} />
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول التحصيلات</h2>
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
                                    {canDelete && <th className="px-2 text-center">إجراءات</th>}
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
                                        {canDelete && (
                                            <td className="px-2 text-center">
                                                <button onClick={(e) => { e.stopPropagation(); handleDelete([t.id]); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>

            {isFormOpen && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
                    <div className="p-4 rounded-xl shadow-2xl w-full max-w-xl border bg-white/95" dir="rtl">
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-3 border-b pb-2">{editingTransaction ? 'تعديل تحصيل' : 'إضافة تحصيل جديد'}</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-px">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-px">
                                <input name="sequence" placeholder="تسلسل" value={formData.sequence} className="w-full px-2 py-1 text-sm border bg-gray-100 cursor-not-allowed" required disabled />
                                <input type="date" name="transactionDate" value={formData.transactionDate} onChange={e => setFormData(prev => ({...prev, transactionDate: e.target.value}))} className="w-full px-2 py-1 text-sm border" />
                                <div className="md:col-span-2">
                                    <SearchableSelect 
                                        options={studentOptions} 
                                        value={formData.studentId} 
                                        onChange={value => handleSelectChange('studentId', value)} 
                                        disabled={!!editingTransaction} 
                                        placeholder="بحث أو اختيار طالب..." 
                                    />
                                </div>
                                {/* Branch and Collector now automatically filled but remain selectable if needed */}
                                <SearchableSelect 
                                    options={branchOptions} 
                                    value={formData.branchId} 
                                    onChange={value => handleSelectChange('branchId', value)} 
                                    placeholder="اختر الفرع" 
                                />
                                <SearchableSelect 
                                    options={collectorOptions} 
                                    value={formData.collectorId} 
                                    onChange={value => handleSelectChange('collectorId', value)} 
                                    placeholder="اختر المحصل" 
                                />
                                <div className="md:col-span-2"><select name="collectionMethod" value={formData.collectionMethod} onChange={e => handleSelectChange('collectionMethod', e.target.value)} className="w-full px-2 py-1 text-sm border bg-white" required><option value="Cash">نقداً</option><option value="Bank Transfer">تحويل بنكي</option><option value="Check">شيك</option></select></div>
                                
                                <fieldset className="md:col-span-2 border p-2 rounded-lg mt-2">
                                    <legend className="text-xs font-semibold px-2">الحركة المالية</legend>
                                    <div className="grid grid-cols-2 gap-px">
                                        <input type="text" name="debit" placeholder="مدين (المبلغ المستحق)" value={formData.debit || ''} onChange={handleInputChange} className="w-full px-2 py-1 text-sm border" />
                                        <input type="text" name="credit" placeholder="دائن (المبلغ المدفوع)" value={formData.credit || ''} onChange={handleInputChange} className="w-full px-2 py-1 text-sm border" />
                                    </div>
                                    {selectedStudentBalance !== null && (
                                        <div className="mt-2 grid grid-cols-2 gap-px bg-gray-200 border border-gray-200 rounded-md overflow-hidden">
                                            <div className="bg-white p-2 text-center">
                                                <span className="text-xs text-gray-500 block">المبلغ المسدد</span>
                                                <span className="font-bold text-blue-600">{selectedStudentPaid?.toLocaleString() || 0}</span>
                                            </div>
                                            <div className="bg-white p-2 text-center">
                                                <span className="text-xs text-gray-500 block">المبلغ المتبقي</span>
                                                <span className="font-bold text-green-600">{selectedStudentBalance.toLocaleString()}</span>
                                            </div>
                                        </div>
                                    )}
                                </fieldset>
                            </div>
                            {formError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md mt-2">{formError}</p>}
                            <div className="flex justify-end space-x-4 space-x-reverse pt-2 mt-2 border-t">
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