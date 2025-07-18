// src/components/StudentsContent.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { collection, query, where, onSnapshot, addDoc, updateDoc, doc, serverTimestamp, writeBatch, getDoc, getDocs, limit, orderBy } from 'firebase/firestore';
import Papa, { type ParseResult } from 'papaparse';
import * as XLSX from 'xlsx';
import InfoModal from './common/InfoModal';
import { findReference } from '../utils/firestoreHelpers';
import SearchableSelect from './common/SearchableSelect';

const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
const RemoveIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="8" y1="12" x2="16" y2="12"></line></svg>;
const UploadIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="w-10 h-10 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1"><path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>;
const SearchIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>;

interface Student { id: string; nationalId: string; phone: string; firstName: string; secondName: string; familyName: string; fullName: string; address: string; enrollmentDate: string; batchId: string; branchId: string; bankAccounts: string[]; status: 'Active' | 'Inactive'; courseCost: number; remainingBalance: number; monthlyInstallment?: number; scholarshipAmount?: number; paymentOrigin?: string; academicStatus?: string; customFields?: { [key: string]: string }; createdBy?: string; createdAt?: any; }
interface BatchInfo { id: string; sessionName: string; courseCost: number; }
interface BranchInfo { id: string; branchName: string; }
interface CsvRow { [key: string]: any; }

const initialFormData: Omit<Student, 'id' | 'createdBy' | 'createdAt' | 'fullName' | 'courseCost' | 'remainingBalance'> = {
    nationalId: '', phone: '', firstName: '', secondName: '', familyName: '', address: '',
    enrollmentDate: new Date().toISOString().split('T')[0],
    batchId: '', branchId: '', bankAccounts: [''], status: 'Active',
    monthlyInstallment: 0, scholarshipAmount: 0, paymentOrigin: '', academicStatus: '',
};

interface CompletedStudent {
    id: string;
    fullName: string;
    nationalId?: string;
    phone?: string;
    batchName: string;
    lastPaymentDate: string;
}

const CompletedStudentsModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    students: CompletedStudent[];
    isLoading: boolean;
}> = ({ isOpen, onClose, students, isLoading }) => {
    const [searchTerm, setSearchTerm] = useState('');

    const filteredStudents = useMemo(() => {
        if (!searchTerm) {
            return students;
        }
        const lowercasedTerm = searchTerm.toLowerCase();
        return students.filter(student =>
            student.fullName.toLowerCase().includes(lowercasedTerm) ||
            (student.nationalId && student.nationalId.includes(lowercasedTerm)) ||
            (student.phone && student.phone.includes(lowercasedTerm))
        );
    }, [students, searchTerm]);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
            <div className="p-4 rounded-lg shadow-2xl w-full max-w-3xl bg-white border" dir="rtl">
                <div className="flex justify-between items-center border-b pb-2 mb-4">
                    <div className="flex items-center gap-x-4">
                        <h2 className="text-xl font-bold text-slate-800">قائمة الطلاب المكتملين</h2>
                        <div className="relative">
                            <span className="absolute inset-y-0 left-0 flex items-center pl-3">
                                <SearchIcon />
                            </span>
                            <input
                                type="text"
                                placeholder="بحث..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-10 pr-4 py-1.5 border rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-delft-blue"
                            />
                        </div>
                    </div>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-800 text-2xl">&times;</button>
                </div>
                
                {isLoading ? (
                    <div className="text-center py-10">جاري تحميل البيانات...</div>
                ) : (
                    <div className="max-h-[60vh] overflow-y-auto custom-scrollbar">
                        {filteredStudents.length > 0 ? (
                            <table className="min-w-full bg-white text-sm">
                                <thead className="bg-gray-100 sticky top-0">
                                    <tr>
                                        <th className="px-2 py-2 text-right">اسم الطالب</th>
                                        <th className="px-2 py-2 text-right">الهوية</th>
                                        <th className="px-2 py-2 text-right">الهاتف</th>
                                        <th className="px-2 py-2 text-right">الدفعة</th>
                                        <th className="px-2 py-2 text-right">تاريخ آخر تحصيل</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredStudents.map((student) => (
                                        <tr key={student.id} className="border-b hover:bg-gray-50">
                                            <td className="px-2 py-2">{student.fullName}</td>
                                            <td className="px-2 py-2">{student.nationalId || '-'}</td>
                                            <td className="px-2 py-2">{student.phone || '-'}</td>
                                            <td className="px-2 py-2">{student.batchName}</td>
                                            <td className="px-2 py-2">{student.lastPaymentDate}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        ) : (
                            <div className="text-center py-10 text-gray-500">لا يوجد طلاب يطابقون البحث.</div>
                        )}
                    </div>
                )}
                <div className="flex justify-end pt-3 mt-3 border-t">
                    <button onClick={onClose} className="px-6 py-2 text-sm border border-gray-400 bg-white rounded-md hover:bg-gray-100">إغلاق</button>
                </div>
            </div>
        </div>
    );
};


const StudentsContent: React.FC = () => {
    const { user, userProfile, permissions } = useAuth();
    const [students, setStudents] = useState<Student[]>([]);
    const [batches, setBatches] = useState<BatchInfo[]>([]);
    const [branches, setBranches] = useState<BranchInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isBulkAddOpen, setIsBulkAddOpen] = useState(false);
    const [editingStudent, setEditingStudent] = useState<Student | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
    const [infoModalMessage, setInfoModalMessage] = useState('');
    const [isCompletedModalOpen, setIsCompletedModalOpen] = useState(false);
    const [completedStudentsList, setCompletedStudentsList] = useState<CompletedStudent[]>([]);
    const [isLoadingCompleted, setIsLoadingCompleted] = useState(false);

    const canAdd = permissions?.students?.add || false;
    const canEdit = permissions?.students?.edit || false;
    const canDelete = permissions?.students?.delete || false;
    const canBulkAdd = permissions?.students?.bulkAdd || false;

    useEffect(() => {
        if (!user || !userProfile) return;
        
        const batchesQuery = query(collection(db, 'batches'));
        const unsubscribeBatches = onSnapshot(batchesQuery, (snapshot) => { setBatches(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as BatchInfo))); });

        const branchesQuery = query(collection(db, 'branches'));
        const unsubscribeBranches = onSnapshot(branchesQuery, (snapshot) => { setBranches(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as BranchInfo))); });

        let studentsQuery;
        if (userProfile.role === 'Admin') {
            studentsQuery = query(collection(db, 'students'));
        } else {
            studentsQuery = query(collection(db, 'students'), where('createdBy', '==', user.uid));
        }

        const unsubscribeStudents = onSnapshot(studentsQuery, (snapshot) => { 
            setStudents(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as Student))); 
            setIsDataLoading(false); 
        });

        return () => { unsubscribeBatches(); unsubscribeStudents(); unsubscribeBranches(); };
    }, [user, userProfile]);

    const enrichedStudents = useMemo(() => {
        const batchMap = new Map(batches.map(b => [b.id, b.sessionName]));
        const branchMap = new Map(branches.map(b => [b.id, b.branchName]));
        return students.map(student => ({
            ...student,
            batchName: batchMap.get(student.batchId) || 'N/A',
            branchName: branchMap.get(student.branchId) || 'N/A'
        }));
    }, [students, batches, branches]);

    const filteredStudents = enrichedStudents.filter(s =>
        s.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.nationalId.includes(searchTerm) ||
        s.phone.includes(searchTerm)
    );

    const handleShowCompletedStudents = async () => {
        setIsLoadingCompleted(true);
        setIsCompletedModalOpen(true);
        setFormError(null);
        try {
            const completedStudentsData = students.filter(s => {
                if (s.remainingBalance == null) return false;
                const balance = Number(s.remainingBalance);
                return !isNaN(balance) && balance <= 0;
            });

            const batchMap = new Map(batches.map(b => [b.id, b.sessionName]));

            const studentPromises = completedStudentsData.map(async (student) => {
                const transactionsQuery = query(
                    collection(db, 'transactions'),
                    where('studentId', '==', student.id),
                    orderBy('transactionDate', 'desc'),
                    limit(1)
                );
                const transactionSnapshot = await getDocs(transactionsQuery);
                const lastPaymentDate = !transactionSnapshot.empty
                    ? transactionSnapshot.docs[0].data().transactionDate
                    : 'لا توجد دفعات';
                
                return {
                    id: student.id,
                    fullName: student.fullName,
                    nationalId: student.nationalId,
                    phone: student.phone,
                    batchName: batchMap.get(student.batchId) || 'N/A',
                    lastPaymentDate: lastPaymentDate
                };
            });

            const detailedCompletedStudents = await Promise.all(studentPromises);
            setCompletedStudentsList(detailedCompletedStudents);

        } catch (error) {
            console.error("Error fetching completed students:", error);
            setFormError("فشل في جلب بيانات الطلاب المكتملين.");
        } finally {
            setIsLoadingCompleted(false);
        }
    };

    const checkReferencesAndDelete = async (ids: string[]) => {
        if (!canDelete) {
            setFormError("You don't have permission to delete students.");
            return;
        }

        setIsLoading(true);
        const referenceChecks = [{ collectionName: 'transactions', fieldName: 'studentId', label: 'التحصيلات' }];

        for (const id of ids) {
            const referenceFoundIn = await findReference(referenceChecks, id);
            if (referenceFoundIn) {
                setInfoModalMessage(`لا يمكن حذف هذا الطالب لأنه مرتبط ببيانات في جدول ${referenceFoundIn}.`);
                setIsInfoModalOpen(true);
                setIsLoading(false);
                return;
            }
        }

        const confirmMessage = `هل أنت متأكد من حذف ${ids.length} طالب؟`;
        if (window.confirm(confirmMessage)) {
            try {
                const batch = writeBatch(db);
                ids.forEach(id => batch.delete(doc(db, 'students', id)));
                await batch.commit();
                setSelectedIds(prev => prev.filter(id => !ids.includes(id)));
            } catch (error) {
                console.error("Error deleting students:", error);
                setFormError("فشل حذف الطلاب.");
            }
        }
        setIsLoading(false);
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        setFormError(null);

        if (editingStudent && !canEdit) {
            setFormError("You don't have permission to edit students.");
            return;
        }
        if (!editingStudent && !canAdd) {
            setFormError("You don't have permission to add students.");
            return;
        }
        
        if (!formData.batchId && !editingStudent) {
            setFormError("الرجاء اختيار الدفعة.");
            return;
        }
        if (formData.phone) {
            if (formData.phone.length !== 10) {
                setFormError("رقم الهاتف يجب أن يتكون من 10 أرقام.");
                return;
            }
            if (!formData.phone.startsWith('0')) {
                setFormError("رقم الهاتف يجب أن يبدأ بالرقم 0.");
                return;
            }
        }
        if (formData.nationalId && formData.nationalId.length !== 10) {
            setFormError("رقم الهوية يجب أن يتكون من 10 أرقام.");
            return;
        }
        
        setIsLoading(true);
        try {
            const finalBankAccounts = formData.bankAccounts.filter(acc => acc.trim() !== '');

            if (editingStudent) {
                const dataToUpdate = {
                    ...formData,
                    bankAccounts: finalBankAccounts,
                    fullName: `${formData.firstName} ${formData.secondName || ''} ${formData.familyName}`.trim().replace(/\s\s+/g, ' '),
                };
                await updateDoc(doc(db, 'students', editingStudent.id), { ...dataToUpdate, lastModifiedAt: serverTimestamp() });
            } else {
                const batchRef = doc(db, 'batches', formData.batchId);
                const batchSnap = await getDoc(batchRef);
                if (!batchSnap.exists()) {
                    setFormError("الدفعة المختارة غير موجودة.");
                    setIsLoading(false);
                    return;
                }
                const cost = batchSnap.data().courseCost || 0;
                const dataToSave = {
                    ...formData,
                    bankAccounts: finalBankAccounts,
                    fullName: `${formData.firstName} ${formData.secondName || ''} ${formData.familyName}`.trim().replace(/\s\s+/g, ' '),
                    courseCost: cost,
                    remainingBalance: cost,
                    createdBy: user.uid,
                    createdAt: serverTimestamp(),
                };
                await addDoc(collection(db, 'students'), dataToSave);
            }
            setIsFormOpen(false);
        } catch (error) {
            console.error('Error saving student:', error);
            setFormError('فشل الحفظ. تحقق من أذونات قاعدة البيانات.');
        } finally {
            setIsLoading(false);
        }
    };
    
    const handleBulkAdd = async (parsedStudents: any[]) => {
        if (!canBulkAdd) {
            setFormError("You don't have permission to add students in bulk.");
            return;
        }
        if (!user || parsedStudents.length === 0) return;
        setIsLoading(true);
        setFormError(null);
        try {
            const batch = writeBatch(db);
            for (const student of parsedStudents) { 
                const { validationStatus, validationErrors, ...studentData } = student;
                
                let cost = 0;
                if (studentData.batchId) {
                    const batchRef = doc(db, 'batches', studentData.batchId);
                    const batchSnap = await getDoc(batchRef);
                    if (batchSnap.exists()) {
                        cost = batchSnap.data().courseCost || 0;
                    } else {
                        console.warn(`Batch ID ${studentData.batchId} not found for student ${studentData.fullName}. Course cost defaulted to 0.`);
                    }
                }

                const finalStudentData = {
                    ...studentData,
                    courseCost: cost,
                    remainingBalance: cost,
                    createdBy: user.uid,
                    createdAt: serverTimestamp()
                };

                const studentRef = doc(collection(db, 'students'));
                batch.set(studentRef, finalStudentData);
            }
            await batch.commit();
            setIsBulkAddOpen(false);
        } catch (error) {
            console.error('Error adding students in bulk:', error);
            setFormError('فشل إضافة الطلاب. تحقق من الملف والأذونات.');
        } finally {
            setIsLoading(false);
        }
    };

    const openAddNewModal = () => {
        if (!canAdd) return;
        setFormData({ ...initialFormData, enrollmentDate: new Date().toISOString().split('T')[0], bankAccounts: [''] });
        setIsFormOpen(true);
        setEditingStudent(null);
        setFormError(null);
    };

    const handleDoubleClickEdit = (student: Student) => {
        if (!canEdit) return;
        setIsFormOpen(true);
        setEditingStudent(student);
        const { id, createdBy, createdAt, fullName, courseCost, remainingBalance, ...data } = student;
        const studentBankAccounts = Array.isArray(data.bankAccounts) && data.bankAccounts.length > 0 
            ? data.bankAccounts 
            : [''];
        setFormData({ ...data, bankAccounts: studentBankAccounts });
        setFormError(null);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        let processedValue = value;

        if (name === 'firstName' || name === 'secondName' || name === 'familyName') {
            processedValue = value.replace(/[^a-zA-Z\u0600-\u06FF\s]/g, '');
        } else if (name === 'phone' || name === 'nationalId') {
            processedValue = value.replace(/[^0-9]/g, '');
        }
        setFormData((prev) => ({ ...prev, [name]: processedValue }));
    };
    
    const handleSelectChange = (name: string, value: string) => {
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleBankAccountChange = (index: number, event: React.ChangeEvent<HTMLInputElement>) => {
        const updatedAccounts = [...formData.bankAccounts];
        const processedValue = event.target.value.replace(/[^0-9]/g, '');
        updatedAccounts[index] = processedValue;
        setFormData(prev => ({ ...prev, bankAccounts: updatedAccounts }));
    };

    const addBankAccount = () => {
        setFormData(prev => ({
            ...prev,
            bankAccounts: [...prev.bankAccounts, '']
        }));
    };

    const removeBankAccount = (index: number) => {
        if (formData.bankAccounts.length <= 1) return;
        const updatedAccounts = formData.bankAccounts.filter((_, i) => i !== index);
        setFormData(prev => ({ ...prev, bankAccounts: updatedAccounts }));
    };

    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds((prev) => (prev.includes(id) ? prev.filter((pId) => pId !== id) : [...prev, id])); };
    const handleRowClick = (id: string) => { setSelectedIds((prev) => (prev.includes(id) ? prev.filter((pId) => pId !== id) : [...prev, id])); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? students.map((s) => s.id) : []); };
    const isAllSelected = students.length > 0 && selectedIds.length === students.length;
    
    const currentFullName = useMemo(() => {
        return `${formData.firstName} ${formData.secondName || ''} ${formData.familyName}`.trim().replace(/\s\s+/g, ' ');
    }, [formData.firstName, formData.secondName, formData.familyName]);

    return (
        <div className="h-full" dir="rtl">
            <InfoModal isOpen={isInfoModalOpen} onClose={() => setIsInfoModalOpen(false)} title="عملية مرفوضة" message={infoModalMessage} />
            
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">شاشة الطلاب</h2>
                        {canDelete && selectedIds.length > 0 && (
                            <button onClick={() => checkReferencesAndDelete(selectedIds)} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>
                                {`حذف (${selectedIds.length})`}
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-x-4">
                         <div className="relative">
                           <span className="absolute inset-y-0 left-0 flex items-center pl-3"><SearchIcon /></span>
                           <input type="text" placeholder="بحث بالاسم, الهوية, الهاتف..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full pl-10 pr-4 py-1.5 border rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-delft-blue" />
                        </div>
                        <button onClick={handleShowCompletedStudents} className="bg-theme-accent-gray text-white py-1 px-3 rounded-md text-sm font-semibold whitespace-nowrap">الطلاب المكتملين</button>
                        {canBulkAdd && (
                            <button onClick={() => setIsBulkAddOpen(true)} className="bg-theme-accent-green text-white py-1 px-3 rounded-md text-sm font-semibold whitespace-nowrap">إضافة جماعية</button>
                        )}
                        {canAdd && (
                            <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue whitespace-nowrap">إضافة طالب</button>
                        )}
                    </div>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? ( <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div> ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="px-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="px-2 text-right">الاسم الكامل</th>
                                    <th className="px-2 text-right">تاريخ التسجيل</th>
                                    <th className="px-2 text-right">الفرع</th>
                                    <th className="px-2 text-right">الدفعة</th>
                                    <th className="px-2 text-right">الرصيد المتبقي</th>
                                    <th className="px-2 text-right">الحالة</th>
                                    {canDelete && <th className="px-2 text-center">إجراءات</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {filteredStudents.map((student) => (
                                    <tr 
                                        key={student.id} 
                                        className={`border-b cursor-pointer h-4 ${selectedIds.includes(student.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} 
                                        onClick={() => handleRowClick(student.id)} 
                                        onDoubleClick={() => canEdit && handleDoubleClickEdit(student as Student)}
                                    >
                                        <td className="px-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, student.id)}><input type="checkbox" checked={selectedIds.includes(student.id)} readOnly /></td>
                                        <td className="px-2">{student.fullName}</td>
                                        <td className="px-2">{student.enrollmentDate}</td>
                                        <td className="px-2">{student.branchName}</td>
                                        <td className="px-2">{student.batchName}</td>
                                        <td className="px-2 font-semibold text-red-600">{(student.remainingBalance || 0).toLocaleString()}</td>
                                        <td className="px-2"><span className={`px-2 py-0.5 text-xs rounded-full ${student.status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{student.status === 'Active' ? 'نشط' : 'متوقف'}</span></td>
                                        {canDelete && (
                                            <td className="px-2 text-center space-x-1 space-x-reverse">
                                                <button onClick={(e) => { e.stopPropagation(); checkReferencesAndDelete([student.id]); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button>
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
                    <div className="p-4 rounded-lg shadow-2xl w-full max-w-5xl bg-white border" dir="rtl">
                        <h2 className="text-xl font-bold text-center text-slate-800 mb-4">
                            {editingStudent ? `تعديل الطالب: ${editingStudent.fullName}` : 'إضافة طالب جديد'}
                        </h2>
                        <form onSubmit={handleFormSubmit}>
                            <div className="space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                                    <div className="flex flex-col gap-y-2">
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">الإسم الأول:</label><input name="firstName" value={formData.firstName} onChange={handleInputChange} className="flex-1 px-3 py-1 text-sm border bg-gray-100 rounded-md" required /></div>
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">الإسم الثاني:</label><input name="secondName" value={formData.secondName} onChange={handleInputChange} className="flex-1 px-3 py-1 text-sm border bg-gray-100 rounded-md" /></div>
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">الإسم العائلة:</label><input name="familyName" value={formData.familyName} onChange={handleInputChange} className="flex-1 px-3 py-1 text-sm border bg-gray-100 rounded-md" required /></div>
                                    </div>
                                    <div className="flex items-center">
                                        <label className="w-24 text-right font-semibold text-gray-600">الإسم الكامل:</label><input value={currentFullName} className="flex-1 px-3 py-1 text-sm border bg-gray-200 rounded-md cursor-not-allowed" readOnly />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 border-t pt-3">
                                    <div className="md:col-span-2 flex flex-col gap-y-2">
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">رقم الهوية:</label><input name="nationalId" value={formData.nationalId} onChange={handleInputChange} className="flex-1 px-3 py-1 text-sm border bg-gray-100 rounded-md" maxLength={10} /></div>
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">العنوان:</label><input name="address" value={formData.address} onChange={handleInputChange} className="flex-1 px-3 py-1 text-sm border bg-gray-100 rounded-md" /></div>
                                    </div>
                                    <div className="flex flex-col gap-y-2">
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">رقم الهاتف:</label><input name="phone" value={formData.phone} onChange={handleInputChange} className="flex-1 px-3 py-1 text-sm border bg-gray-100 rounded-md" maxLength={10} /></div>
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">حالة الطالب:</label>
                                            <select name="status" value={formData.status} onChange={e => handleSelectChange('status', e.target.value)} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" required>
                                                <option value="Active">نشط</option>
                                                <option value="Inactive">متوقف</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 border-t pt-3">
                                    <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">الفرع:</label><div className="flex-1"><SearchableSelect options={branches.map(b => ({ value: b.id, label: b.branchName }))} value={formData.branchId} onChange={value => handleSelectChange('branchId', value)} placeholder="اختر الفرع" /></div></div>
                                    <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">الدفعة:</label><div className="flex-1"><SearchableSelect options={batches.map(b => ({ value: b.id, label: b.sessionName }))} value={formData.batchId} onChange={value => handleSelectChange('batchId', value)} disabled={!!editingStudent} placeholder="اختر الدفعة" /></div></div>
                                    <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">تاريخ التسجيل:</label><input type="date" name="enrollmentDate" value={formData.enrollmentDate} onChange={e => setFormData(prev => ({...prev, enrollmentDate: e.target.value}))} className="flex-1 px-3 py-1 text-sm border bg-gray-100 rounded-md" /></div>
                                </div>
                                <div className="border-t pt-3">
                                    <label className="text-sm font-semibold mb-2 block">الحسابات البنكية</label>
                                    <div className="space-y-2">
                                        {formData.bankAccounts.map((account, index) => (
                                            <div key={index} className="flex items-center gap-2">
                                                <input name="accountNumber" placeholder="رقم الحساب" value={account} onChange={(e) => handleBankAccountChange(index, e)} className="flex-grow px-2 py-1 text-sm border bg-gray-100 rounded-md" />
                                                <button type="button" onClick={() => removeBankAccount(index)} className="p-1 text-red-500 hover:text-red-700 disabled:text-gray-400" disabled={formData.bankAccounts.length <= 1}><RemoveIcon /></button>
                                            </div>
                                        ))}
                                    </div>
                                    <button type="button" onClick={addBankAccount} className="mt-2 text-sm text-delft-blue font-semibold hover:underline">+ إضافة حساب آخر</button>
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
            
            {isBulkAddOpen && <BulkAddModal branches={branches} batches={batches} onClose={() => setIsBulkAddOpen(false)} onBulkAdd={handleBulkAdd} />}

            <CompletedStudentsModal
                isOpen={isCompletedModalOpen}
                onClose={() => setIsCompletedModalOpen(false)}
                students={completedStudentsList}
                isLoading={isLoadingCompleted}
            />
        </div>
    );
};

// --- BulkAddModal Component and its helper functions ---
const STUDENT_SYSTEM_FIELDS = [
    { key: 'firstName', label: 'الاسم الأول', required: true, type: 'string' },
    { key: 'secondName', label: 'الاسم الثاني', required: false, type: 'string' },
    { key: 'familyName', label: 'العائلة', required: true, type: 'string' },
    { key: 'nationalId', label: 'الهوية الوطنية', required: false, type: 'string' },
    { key: 'phone', label: 'رقم الهاتف', required: false, type: 'string' },
    { key: 'address', label: 'العنوان', required: false, type: 'string' },
    { key: 'enrollmentDate', label: 'تاريخ الإلتحاق', required: false, type: 'date' },
    { key: 'batchId', label: 'الدفعة', required: true, type: 'string' },
    { key: 'branchId', label: 'الفرع', required: false, type: 'string' },
    { key: 'bankAccounts', label: 'الحسابات البنكية', required: false, type: 'array' },
    { key: 'status', label: 'الحالة', required: false, type: 'string', options: ['Active', 'Inactive', 'نشط', 'متوقف'] },
    { key: 'monthlyInstallment', label: 'القسط الشهري', required: false, type: 'number' },
    { key: 'scholarshipAmount', label: 'مبلغ المنحة', required: false, type: 'number' },
    { key: 'paymentOrigin', label: 'أصل السداد', required: false, type: 'string' },
    { key: 'academicStatus', label: 'الحالة الأكاديمية', required: false, type: 'string' },
];

const getSuggestedStudentMapping = (csvHeaders: string[]): { [key: string]: string } => {
    const newMapping: { [key: string]: string } = {};
    const matchingPatterns: { [key: string]: RegExp } = {
        firstName: /first ?name|الاسم ?الأول/i,
        secondName: /second ?name|الاسم ?الثاني/i,
        familyName: /family ?name|العائلة|القبيلة/i,
        nationalId: /national ?id|الهوية ?الوطنية?|رقم ?الهوية/i,
        phone: /phone|رقم ?الهاتف|الجوال/i,
        address: /address|العنوان/i,
        enrollmentDate: /enrollment ?date|تاريخ ?الإلتحاق/i,
        batchId: /batch|دفعة|اسم ?الدورة?|اسم ?الدبلوم/i,
        branchId: /branch|الفرع/i,
        bankAccounts: /bank ?accounts|الحسابات ?البنكية|رقم ?الحساب/i,
        status: /status|حالة ?الطالب/i,
        monthlyInstallment: /monthly ?installment|القسط ?الشهري/i,
        scholarshipAmount: /scholarship|المنحة/i,
        paymentOrigin: /payment ?origin|أصل ?السداد/i,
        academicStatus: /academic ?status|الحالة ?الأكاديمية/i,
    };
    const alreadyMappedSystemFields = new Set<string>();

    csvHeaders.forEach(header => {
        const headerKey = header.trim();
        const matchedField = STUDENT_SYSTEM_FIELDS.find(field =>
            !alreadyMappedSystemFields.has(field.key) && matchingPatterns[field.key]?.test(headerKey)
        );
        if (matchedField) {
            newMapping[header] = matchedField.key;
            alreadyMappedSystemFields.add(matchedField.key);
        }
    });
    return newMapping;
};

const BulkAddModal: React.FC<{ branches: BranchInfo[]; batches: BatchInfo[]; onClose: () => void; onBulkAdd: (students: any[]) => void }> = ({ branches, batches, onClose, onBulkAdd, }) => {
    const [currentStep, setCurrentStep] = useState(1);
    const [rawData, setRawData] = useState<CsvRow[]>([]);
    const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
    const [mapping, setMapping] = useState<{ [key: string]: string }>({});
    const [error, setError] = useState('');
    const [fileName, setFileName] = useState('');
    const [isDragging, setIsDragging] = useState(false);

    const handleFileParse = (file: File) => {
        if (!file) return;

        const resetState = () => {
            setFileName('');
            setRawData([]);
            setCsvHeaders([]);
            setMapping({});
        };

        setFileName(file.name);
        setError('');
        const fileExtension = file.name.split('.').pop()?.toLowerCase();

        const processJsonData = (jsonData: CsvRow[]) => {
            if (jsonData.length === 0) {
                setError('الملف الذي تم رفعه فارغ أو لا يحتوي على بيانات صالحة.');
                resetState();
                return;
            }
            const headers = Object.keys(jsonData[0]);
            setRawData(jsonData);
            setCsvHeaders(headers);
            setMapping(getSuggestedStudentMapping(headers));
            setCurrentStep(2);
        };

        if (fileExtension === 'csv') {
            Papa.parse(file, {
                header: true,
                skipEmptyLines: true,
                complete: (result: ParseResult<CsvRow>) => {
                    if (result.errors.length) {
                        setError('فشل في قراءة ملف CSV. يرجى التحقق من التنسيق أو وجود أحرف غير متوقعة.');
                        resetState();
                        return;
                    }
                    processJsonData(result.data);
                },
                error: (err) => {
                    setError(`خطأ أثناء تحليل الملف: ${err.message}`);
                    resetState();
                },
            });
        } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = e.target?.result;
                    const workbook = XLSX.read(data, { type: 'array' });
                    const sheetName = workbook.SheetNames[0];
                    const worksheet = workbook.Sheets[sheetName];
                    const jsonData = XLSX.utils.sheet_to_json<CsvRow>(worksheet);
                    processJsonData(jsonData);
                } catch (err) {
                    setError('فشل في قراءة ملف الإكسل. يرجى التحقق من التنسيق.');
                    resetState();
                }
            };
            reader.onerror = () => {
                setError('فشل في قراءة الملف.');
                resetState();
            };
            reader.readAsArrayBuffer(file);
        } else {
            setError('الرجاء رفع ملف CSV أو Excel صالح.');
        }
    };

    const isMappingValid = useMemo(() => {
        const mappedSystemFields = Object.values(mapping);
        return STUDENT_SYSTEM_FIELDS.filter((f) => f.required).every((f) => mappedSystemFields.includes(f.key));
    }, [mapping]);

    const processedStudents = useMemo(() => {
        if (rawData.length === 0) return [];

        return rawData.map((originalRow) => {
            const student: any = { status: 'Active', customFields: {} };
            let rowValidationErrors: string[] = [];
            const processedRowForDisplay: { [key: string]: any } = {};

            STUDENT_SYSTEM_FIELDS.forEach((field) => {
                const csvHeader = Object.keys(mapping).find((key) => mapping[key] === field.key);
                let cellValue = '';

                if (csvHeader) {
                    cellValue = String(originalRow[csvHeader] || '').trim();
                }

                if (field.required && !cellValue) {
                    rowValidationErrors.push(`"${field.label}" حقل إلزامي مفقود`);
                }

                switch (field.key) {
                    case 'batchId':
                        const batch = batches.find((b) => b.sessionName?.toLowerCase() === cellValue.toLowerCase());
                        student[field.key] = batch ? batch.id : '';
                        processedRowForDisplay[field.key] = batch ? batch.sessionName : <span className="text-red-500">غير موجود: {cellValue}</span>;
                        if (field.required && !batch) {
                            rowValidationErrors.push(`"الدفعة" غير موجودة أو غير مطابقة: ${cellValue}`);
                        }
                        break;
                    case 'branchId':
                        const branch = branches.find((b) => b.branchName?.toLowerCase() === cellValue.toLowerCase());
                        student[field.key] = branch ? branch.id : '';
                        processedRowForDisplay[field.key] = branch ? branch.branchName : <span className="text-red-500">غير موجود: {cellValue}</span>;
                        if (field.required && !branch) {
                            rowValidationErrors.push(`"الفرع" غير موجود أو غير مطابق: ${cellValue}`);
                        }
                        break;
                    case 'monthlyInstallment':
                    case 'scholarshipAmount':
                        student[field.key] = parseFloat(cellValue) || 0;
                        processedRowForDisplay[field.key] = student[field.key];
                        break;
                    case 'status':
                        const normalizedStatus = cellValue.toLowerCase();
                        if (['نشط', 'active'].includes(normalizedStatus)) {
                            student[field.key] = 'Active';
                        } else if (['متوقف', 'inactive'].includes(normalizedStatus)) {
                            student[field.key] = 'Inactive';
                        } else {
                            student[field.key] = 'Active'; 
                            if (cellValue) rowValidationErrors.push(`"${field.label}" غير صالحة: ${cellValue}. (تم تعيينها إلى 'نشط')`);
                        }
                        processedRowForDisplay[field.key] = student[field.key] === 'Active' ? 'نشط' : 'متوقف';
                        break;
                    case 'bankAccounts':
                        student[field.key] = cellValue ? cellValue.split(',').map(acc => acc.trim()).filter(acc => acc !== '') : [];
                        processedRowForDisplay[field.key] = student[field.key].join(', ');
                        break;
                    case 'enrollmentDate':
                        const date = new Date(cellValue);
                        if (!isNaN(date.getTime())) {
                            student[field.key] = date.toISOString().split('T')[0];
                        } else {
                            student[field.key] = cellValue;
                            if (cellValue) rowValidationErrors.push(`"${field.label}" غير صالح: ${cellValue}. (التنسيق المقبول: YYYY-MM-DD)`);
                        }
                        processedRowForDisplay[field.key] = student[field.key];
                        break;
                    case 'nationalId':
                        const cleanedNationalId = cellValue.replace(/[^0-9]/g, '');
                        if (cleanedNationalId.length !== 10 && cellValue !== '') {
                            rowValidationErrors.push(`"الهوية الوطنية" يجب أن تكون 10 أرقام.`);
                        }
                        student[field.key] = cleanedNationalId;
                        processedRowForDisplay[field.key] = cleanedNationalId;
                        break;
                    case 'phone':
                        const cleanedPhone = cellValue.replace(/[^0-9]/g, '');
                        if (cleanedPhone.length !== 10 && cellValue !== '') {
                            rowValidationErrors.push(`"رقم الهاتف" يجب أن يكون 10 أرقام.`);
                        } else if (cleanedPhone.length === 10 && !cleanedPhone.startsWith('0')) {
                             rowValidationErrors.push(`"رقم الهاتف" يجب أن يبدأ بالرقم 0.`);
                        }
                        student[field.key] = cleanedPhone;
                        processedRowForDisplay[field.key] = cleanedPhone;
                        break;
                    default:
                        student[field.key] = cellValue;
                        processedRowForDisplay[field.key] = cellValue;
                        break;
                }
            });

            Object.keys(originalRow).forEach((csvHeader) => {
                const mappedToSystemField = Object.keys(mapping).some(key => key === csvHeader && mapping[key] !== '');
                if (!mappedToSystemField) {
                    const sanitizedKey = csvHeader.replace(/[.#$[\]/]/g, '_').replace(/\s/g, '');
                    if (originalRow[csvHeader] !== null && originalRow[csvHeader] !== undefined && String(originalRow[csvHeader]).trim() !== '') {
                         student.customFields[sanitizedKey] = String(originalRow[csvHeader]).trim();
                    }
                    processedRowForDisplay[csvHeader] = originalRow[csvHeader]; 
                }
            });

            student.fullName = `${student.firstName || ''} ${student.secondName || ''} ${student.familyName || ''}`.trim().replace(/\s\s+/g, ' ');
            if (!student.fullName) {
                rowValidationErrors.push('الاسم الكامل (الأول، الثاني، العائلة) مفقود.');
            }

            return {
                ...student,
                validationStatus: rowValidationErrors.length === 0 ? 'صالح' : 'غير صالح',
                validationErrors: rowValidationErrors.join('; '),
                processedRowForDisplay: processedRowForDisplay,
            };
        });
    }, [rawData, mapping, batches, branches]);

    const handleSubmit = () => {
        const studentsToAdd = processedStudents
            .filter((s) => s.validationStatus === 'صالح')
            .map(({ validationStatus, validationErrors, processedRowForDisplay, ...student }) => student);

        if (studentsToAdd.length === 0) {
            setError('لا توجد بيانات طلاب صالحة للإضافة. يرجى التحقق من مطابقة الحقول الإلزامية ومعالجة الأخطاء.');
            return;
        }
        onBulkAdd(studentsToAdd);
    };

    const previewHeaders = useMemo(() => {
        const headersSet = new Set<string>();
        STUDENT_SYSTEM_FIELDS.forEach(field => {
            if (Object.values(mapping).includes(field.key)) {
                headersSet.add(field.key);
            }
        });
        csvHeaders.forEach(csvHeader => {
            if (!Object.values(mapping).includes(mapping[csvHeader])) {
                headersSet.add(csvHeader);
            }
        });
        headersSet.add('validationStatus');

        const finalHeaders: { key: string; label: string }[] = [];
        const orderedKeys = ['fullName', 'firstName', 'secondName', 'familyName', 'nationalId', 'phone', 'batchId', 'branchId', 'status'];

        orderedKeys.forEach(key => {
            if (headersSet.has(key)) {
                const field = STUDENT_SYSTEM_FIELDS.find(f => f.key === key);
                if (field) {
                    finalHeaders.push({ key: field.key, label: field.label });
                    headersSet.delete(key); 
                } else if (key === 'fullName') {
                    finalHeaders.push({ key: 'fullName', label: 'الاسم الكامل' });
                    headersSet.delete(key);
                }
            }
        });

        STUDENT_SYSTEM_FIELDS.forEach(field => {
            if (headersSet.has(field.key)) {
                finalHeaders.push({ key: field.key, label: field.label });
                headersSet.delete(field.key);
            }
        });

        headersSet.forEach(key => {
            const originalCsvHeader = csvHeaders.find(h => h.replace(/[.#$[\]/]/g, '_').replace(/\s/g, '') === key || key === h);
            finalHeaders.push({ key: key, label: originalCsvHeader || key }); 
        });
        
        finalHeaders.push({ key: 'validationStatus', label: 'حالة التحقق' });

        return finalHeaders;
    }, [mapping, csvHeaders]);


    const handleDragEvents = useCallback((e: React.DragEvent<HTMLLabelElement>) => { e.preventDefault(); e.stopPropagation(); }, []);
    const handleDragEnter = useCallback((e: React.DragEvent<HTMLLabelElement>) => { handleDragEvents(e); setIsDragging(true); }, [handleDragEvents]);
    const handleDragLeave = useCallback((e: React.DragEvent<HTMLLabelElement>) => { handleDragEvents(e); setIsDragging(false); }, [handleDragEvents]);
    const handleDrop = useCallback((e: React.DragEvent<HTMLLabelElement>) => { handleDragEvents(e); setIsDragging(false); if (e.dataTransfer.files && e.dataTransfer.files[0]) { handleFileParse(e.dataTransfer.files[0]); } }, [handleDragEvents]);

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
            <div className="p-4 rounded-xl shadow-2xl w-full max-w-4xl border bg-white/95" dir="rtl">
                <h2 className="text-lg font-bold text-theme-dark-primary mb-4">إضافة طلاب جماعية</h2>
                {currentStep === 1 && (
                    <div>
                        <p className="text-sm text-gray-600 mb-2">الخطوة ١: ارفع ملف CSV أو Excel.</p>
                        <label htmlFor="csv-upload" className={`flex justify-center w-full h-32 px-4 transition bg-gray-50 border-2 border-gray-300 border-dashed rounded-md appearance-none cursor-pointer hover:border-delft-blue ${isDragging ? 'border-delft-blue' : ''}`} onDragEnter={handleDragEnter} onDragLeave={handleDragLeave} onDragOver={handleDragEvents} onDrop={handleDrop}>
                            <span className="flex flex-col items-center justify-center text-center space-y-1">
                                <UploadIcon />
                                <span className="font-medium text-gray-600 text-sm">{fileName || 'اسحب الملف إلى هنا أو اضغط للاختيار'}</span>
                            </span>
                            <input id="csv-upload" type="file" accept=".csv, .xlsx, .xls" onChange={(e) => e.target.files && handleFileParse(e.target.files[0])} className="hidden" />
                        </label>
                    </div>
                )}
                {currentStep === 2 && ( <div> <p className="text-sm text-gray-600 mb-3">الخطوة ٢: قم بمطابقة أعمدة الملف مع حقول النظام.</p> <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 max-h-60 overflow-y-auto p-1 border rounded-md custom-scrollbar"> {csvHeaders.map((header) => ( <div key={header} className="flex items-center gap-2"> <label className="w-1/2 font-semibold text-gray-700 text-xs text-center truncate bg-gray-100 p-2 rounded">{header}</label> <select value={mapping[header] || ''} onChange={(e) => setMapping((prev) => ({ ...prev, [header]: e.target.value }))} className="w-1/2 p-1.5 text-xs border rounded bg-white"> <option value="">-- تجاهل (حقل مخصص) --</option> {STUDENT_SYSTEM_FIELDS.map((field) => <option key={field.key} value={field.key}>{field.label}{field.required ? '*' : ''}</option>)} </select> </div> ))} </div> </div> )}
                {currentStep === 3 && ( <div> <p className="text-sm text-gray-600 mb-3">الخطوة ٣: معاينة البيانات. <span className="font-bold text-red-600">(الصفوف الحمراء غير صالحة ولن يتم إضافتها)</span></p> <div className="overflow-auto max-h-80 border rounded-lg custom-scrollbar"> <table className="min-w-full bg-white text-xs"> <thead className="bg-gray-100 sticky top-0"><tr>{previewHeaders.map((h) => <th key={h.key} className="p-1.5 text-right font-semibold whitespace-nowrap">{h.label}</th>)}</tr></thead> <tbody> {processedStudents.map((student, index) => ( <tr key={index} className={`border-b ${student.validationStatus === 'غير صالح' ? 'bg-red-50 text-red-700' : ''}`}> {previewHeaders.map((header) => { let displayValue: React.ReactNode = (student.processedRowForDisplay as any)[header.key] || student.customFields?.[header.key] || '-'; if (header.key === 'validationStatus') displayValue = student.validationStatus; return <td key={header.key} className="p-1.5 align-top" title={header.key === 'validationStatus' && student.validationStatus === 'غير صالح' ? student.validationErrors : ''}>{displayValue}</td>; })} </tr> ))} </tbody> </table> </div> </div> )}
                {error && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md mt-3">{error}</p>}
                <div className="flex justify-between items-center pt-4 mt-4 border-t">
                    <div>{currentStep > 1 && <button onClick={() => setCurrentStep(currentStep - 1)} className="px-5 py-1.5 text-sm border rounded-lg">رجوع</button>}</div>
                    <div className="flex items-center space-x-2 space-x-reverse">
                        <button type="button" onClick={onClose} className="px-5 py-1.5 text-sm border rounded-lg">إلغاء</button>
                        {currentStep === 2 && <button onClick={() => setCurrentStep(3)} disabled={!isMappingValid} className="px-5 py-1.5 text-sm bg-delft-blue text-white rounded-lg disabled:bg-gray-400">{isMappingValid ? 'التالي' : 'مطابقة الحقول الإلزامية (*)'}</button>}
                        {currentStep === 3 && <button onClick={handleSubmit} className="px-5 py-1.5 text-sm bg-theme-accent-green text-white rounded-lg" disabled={processedStudents.filter((s) => s.validationStatus === 'صالح').length === 0}>تأكيد وإضافة الكل ({processedStudents.filter((s) => s.validationStatus === 'صالح').length})</button>}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default StudentsContent;