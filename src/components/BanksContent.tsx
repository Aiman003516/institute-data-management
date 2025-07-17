// src/components/BanksContent.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import {
    collection,
    query,
    where,
    onSnapshot,
    deleteDoc,
    doc,
    serverTimestamp,
    writeBatch,
    updateDoc,
    runTransaction,
    increment
} from 'firebase/firestore';
import Papa, { type ParseResult } from 'papaparse';
import * as XLSX from 'xlsx';
import SearchableSelect from './common/SearchableSelect';

// --- Icons ---
const DeleteIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
);
const LinkIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.72"></path>
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.72-1.72"></path>
    </svg>
);
const UploadIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="w-10 h-10 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1">
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
    </svg>
);

// --- Interfaces ---
interface Bank {
    id: string;
    details: string;
    transactionType: string;
    transactionDate: string;
    debit: number;
    credit: number;
    linkedStudentId?: string;
    customFields?: { [key: string]: string };
    createdBy?: string;
    createdAt?: any;
    lastModifiedBy?: string;
    lastModifiedAt?: any;
}
interface StudentInfo { id: string; fullName: string; nationalId?: string; phone?: string; }
interface CsvRow { [key: string]: string; }
interface ProcessedBank extends Bank {
  validationStatus: 'صالح' | 'غير صالح';
  validationErrors: string;
  processedRowForDisplay?: { [key: string]: any }; 
}
const initialFormData: Omit<Bank, 'id' | 'createdBy' | 'createdAt' | 'lastModifiedBy' | 'lastModifiedAt' | 'customFields' | 'linkedStudentId'> = {
    details: '',
    transactionType: 'Deposit',
    transactionDate: new Date().toISOString().split('T')[0],
    debit: 0,
    credit: 0,
};

// --- Main Component ---
const BanksContent: React.FC = () => {
    const { user, authLoading, permissions } = useAuth();
    const [banks, setBanks] = useState<Bank[]>([]);
    const [students, setStudents] = useState<StudentInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isBulkAddOpen, setIsBulkAddOpen] = useState(false);
    const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
    const [editingBank, setEditingBank] = useState<Bank | null>(null);
    const [linkingBank, setLinkingBank] = useState<Bank | null>(null);
    const [selectedStudentForLink, setSelectedStudentForLink] = useState('');
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);

    const canEdit = permissions?.banks?.edit || false;
    const canDelete = permissions?.banks?.delete || false;
    const canBulkAdd = permissions?.banks?.bulkAdd || false;

    useEffect(() => {
        if (authLoading || !user) {
            setIsDataLoading(false);
            setBanks([]);
            return;
        }
        setIsDataLoading(true);
        const banksQuery = query(collection(db, 'banks'), where("createdBy", "==", user.uid));
        const unsubscribeBanks = onSnapshot(banksQuery, (snapshot) => {
            setBanks(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Bank)));
            setIsDataLoading(false);
        }, (error) => {
            console.error("Error fetching banks: ", error);
            setFormError("Failed to load data.");
            setIsDataLoading(false);
        });

        const studentsQuery = query(collection(db, 'students'));
        const unsubscribeStudents = onSnapshot(studentsQuery, (snapshot) => {
            setStudents(snapshot.docs.map(doc => ({ 
                id: doc.id, 
                fullName: doc.data().fullName,
                nationalId: doc.data().nationalId,
                phone: doc.data().phone,
            })));
        });

        return () => {
            unsubscribeBanks();
            unsubscribeStudents();
        };
    }, [user, authLoading]);

    const handleBulkAdd = async (parsedBanks: any[]) => {
        if (!canBulkAdd) { setFormError("You don't have permission to perform this action."); return; }
        if (!user || parsedBanks.length === 0) return;
        setIsLoading(true);
        setFormError(null);
        try {
            const batch = writeBatch(db);
            parsedBanks.forEach((bank: any) => {
                const { validationStatus, validationErrors, processedRowForDisplay, ...bankData } = bank;
                const docRef = doc(collection(db, 'banks'));
                batch.set(docRef, { ...bankData, createdBy: user.uid, createdAt: serverTimestamp() });
            });
            await batch.commit();
            setIsBulkAddOpen(false);
        } catch (error) {
            console.error('Error adding banks in bulk:', error);
            setFormError('فشل إضافة الإدخالات. تحقق من الملف والأذونات.');
        } finally {
            setIsLoading(false);
        }
    };
    
    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || !editingBank) return;

        if (!canEdit) {
            setFormError("You don't have permission to edit bank entries.");
            return;
        }
        
        setIsLoading(true);
        setFormError(null);

        const dataToSave = { ...formData, debit: Number(formData.debit) || 0, credit: Number(formData.credit) || 0 };

        try {
            await updateDoc(doc(db, 'banks', editingBank.id), { ...dataToSave, lastModifiedBy: user.uid, lastModifiedAt: serverTimestamp() });
            setIsFormOpen(false);
        } catch (error: any) {
            console.error("Error saving bank entry:", error);
            setFormError(`فشل الحفظ: ${error.message}`);
        } finally {
            setIsLoading(false);
        }
    };
    
    const handleLinkStudentSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!linkingBank || !selectedStudentForLink || !user) {
            setFormError("الرجاء اختيار طالب.");
            return;
        }
        setIsLoading(true);
        setFormError(null);
        
        try {
            await runTransaction(db, async (transaction) => {
                const bankRef = doc(db, "banks", linkingBank.id);
                const studentRef = doc(db, "students", selectedStudentForLink);
    
                const studentDoc = await transaction.get(studentRef);
                if (!studentDoc.exists()) {
                    throw new Error("Student not found");
                }
    
                transaction.update(bankRef, { linkedStudentId: selectedStudentForLink });
    
                const newTransactionRef = doc(collection(db, "transactions"));
                const studentData = studentDoc.data();
                const newRemainingBalance = (studentData.remainingBalance || 0) - (linkingBank.credit || 0);

                transaction.set(newTransactionRef, {
                    studentId: selectedStudentForLink,
                    branchId: studentData.branchId || '',
                    collectorId: studentData.createdBy || '',
                    transactionDate: linkingBank.transactionDate || new Date().toISOString().split('T')[0],
                    collectionMethod: 'Bank Transfer',
                    credit: linkingBank.credit || 0,
                    debit: linkingBank.debit || 0,
                    description: `ربط من حركة بنكية: ${linkingBank.details}`,
                    sequence: `TR-LNK-${Date.now().toString().slice(-6)}`,
                    createdBy: user.uid,
                    createdAt: serverTimestamp(),
                    newRemainingBalance: newRemainingBalance,
                });
    
                transaction.update(studentRef, { remainingBalance: increment(-(linkingBank.credit || 0)) });
            });
    
            setIsLinkModalOpen(false);
            setLinkingBank(null);
        } catch (error) {
            console.error("Error linking student and creating transaction:", error);
            setFormError("فشل ربط الطالب وإنشاء الحركة.");
        } finally {
            setIsLoading(false);
        }
    };
    
    const openLinkModal = (bank: Bank) => {
        setLinkingBank(bank);
        setSelectedStudentForLink(bank.linkedStudentId || '');
        setFormError(null);
        setIsLinkModalOpen(true);
    };

    const validBanks = useMemo(() => {
        const studentMap = new Map(students.map(s => [s.id, s.fullName]));
        return banks.filter(bank => bank && bank.id).map(bank => ({
            ...bank,
            linkedStudentName: bank.linkedStudentId ? studentMap.get(bank.linkedStudentId) || 'غير معروف' : '-',
        }));
    }, [banks, students]);
    
    const handleDoubleClickEdit = (bank: Bank) => {
        if (!canEdit || !bank || !bank.id) return;
        setEditingBank(bank);
        setFormData({ 
            details: bank.details, 
            transactionType: bank.transactionType, 
            debit: bank.debit, 
            credit: bank.credit,
            transactionDate: bank.transactionDate || new Date().toISOString().split('T')[0],
        });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDeleteSelected = async () => {
        if (!canDelete) { alert("You don't have permission to delete bank entries."); return; }
        if (!user) { alert("Error: You must be logged in to delete."); return; }
        if (selectedIds.length === 0 || !window.confirm(`هل أنت متأكد من حذف ${selectedIds.length} إدخال بنكي؟`)) return;
        setIsLoading(true);
        try {
            const batch = writeBatch(db);
            selectedIds.forEach(id => { if(id) { batch.delete(doc(db, 'banks', id)); }});
            await batch.commit();
            setSelectedIds([]);
        } catch (error: any) {
            console.error("Error deleting selected banks: ", error);
            alert(`Deletion failed: ${error.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    const handleDeleteRow = async (bankId: string) => {
        if (!canDelete) { alert("You don't have permission to delete bank entries."); return; }
        if (!user) { alert("Error: You must be logged in to delete."); return; };
        if (!bankId) { alert("Error: Cannot delete item with missing ID."); return; }
        if (!window.confirm(`هل أنت متأكد من حذف هذا الإدخال البنكي؟`)) return;
        setIsLoading(true);
        try {
            await deleteDoc(doc(db, 'banks', bankId));
        } catch (error: any) {
            console.error("Error deleting bank: ", error);
            alert(`Deletion failed: ${error.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    const studentOptions = useMemo(() => students.map(s => ({ 
        value: s.id, 
        label: `${s.fullName} (الهوية: ${s.nationalId || 'N/A'}) (الهاتف: ${s.phone || 'N/A'})`
    })), [students]);
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? validBanks.map(b => b.id) : []); };
    const isAllSelected = validBanks.length > 0 && selectedIds.length === validBanks.length;

    return (
        <div className="h-full" dir="rtl">
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">شاشة الإدخالات البنكية</h2>
                        {canDelete && selectedIds.length > 0 && (
                            <button onClick={handleDeleteSelected} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>{`حذف (${selectedIds.length})`}</button>
                        )}
                    </div>
                    <div className="flex items-center gap-x-2">
                        {canBulkAdd && <button onClick={() => setIsBulkAddOpen(true)} className="bg-theme-accent-green text-white py-1 px-3 rounded-md text-sm font-semibold">إضافة جماعية</button>}
                    </div>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? ( <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div> ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100 px-1 py-1">
                                <tr>
                                    <th className="px-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="px-2 text-center w-12">#</th>
                                    <th className="px-2 text-right">التفاصيل / البيان</th>
                                    <th className="px-2 text-right">نوع العملية</th>
                                    <th className="px-2 text-right">المدين</th>
                                    <th className="px-2 text-right">الدائن</th>
                                    <th className="px-2 text-right">الطالب المرتبط</th>
                                    <th className="px-2 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {validBanks.length === 0 ? ( <tr><td colSpan={8} className="text-center py-8 text-gray-500">لم يتم إضافة أي إدخالات بنكية بعد.</td></tr> ) : (
                                    validBanks.map((bank, index) => (
                                        <tr key={bank.id} className={`border-b cursor-pointer ${selectedIds.includes(bank.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} onClick={() => handleRowClick(bank.id)} onDoubleClick={() => canEdit && handleDoubleClickEdit(bank)}>
                                            <td className="px-2  w-10 text-center" onClick={(e) => handleCheckboxClick(e, bank.id)}><input type="checkbox" checked={selectedIds.includes(bank.id)} readOnly /></td>
                                            <td className="px-2  text-center font-medium text-gray-600">{index + 1}</td>
                                            <td className="px-2">{bank.details}</td>
                                            <td className="px-2">{bank.transactionType}</td>
                                            <td className="px-2">{bank.debit}</td>
                                            <td className="px-2">{bank.credit}</td>
                                            <td className="px-2 font-semibold text-slate-600">{bank.linkedStudentName}</td>
                                            <td className="px-2 text-center flex justify-center items-center gap-x-2">
                                                <button onClick={(e) => { e.stopPropagation(); openLinkModal(bank); }} className="text-blue-500 hover:text-blue-700 p-1 rounded-full hover:bg-blue-100" title="ربط الطالب"><LinkIcon /></button>
                                                {canDelete && <button onClick={(e) => { e.stopPropagation(); handleDeleteRow(bank.id); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button>}
                                            </td>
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
                    <div className="p-4 rounded-xl shadow-2xl w-full max-w-md border bg-white/95" dir="rtl">
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-3">تعديل إدخال بنكي</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-2">
                            <input name="details" placeholder="التفاصيل / البيان" value={formData.details} onChange={(e) => setFormData(prev => ({ ...prev, details: e.target.value }))} className="w-full px-2 py-1 text-sm border" required />
                            <input type="date" name="transactionDate" value={formData.transactionDate} onChange={(e) => setFormData(prev => ({...prev, transactionDate: e.target.value}))} className="w-full px-2 py-1 text-sm border" required />
                            <select name="transactionType" value={formData.transactionType} onChange={(e) => setFormData(prev => ({ ...prev, transactionType: e.target.value }))} className="w-full px-2 py-1 text-sm border bg-white" required >
                                <option value="Deposit">إيداع</option>
                                <option value="Withdrawal">سحب</option>
                                <option value="Transfer">تحويل</option>
                                <option value="Other">أخرى</option>
                            </select>
                            <input type="number" name="debit" placeholder="مدين" value={formData.debit === 0 ? '' : formData.debit} onChange={(e) => setFormData(prev => ({ ...prev, debit: Number(e.target.value) }))} className="w-full px-2 py-1 text-sm border" />
                            <input type="number" name="credit" placeholder="دائن" value={formData.credit === 0 ? '' : formData.credit} onChange={(e) => setFormData(prev => ({ ...prev, credit: Number(e.target.value) }))} className="w-full px-2 py-1 text-sm border" />
                            {formError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md mt-2">{formError}</p>}
                            <div className="flex justify-end space-x-4 space-x-reverse pt-2 mt-2 border-t">
                                <button type="button" onClick={() => setIsFormOpen(false)} className="m-1 px-5 py-1.5 text-sm border rounded-lg">إلغاء</button>
                                <button type="submit" className="m-1 px-5 py-1.5 text-sm bg-delft-blue text-white rounded-lg" disabled={isLoading}>{isLoading ? 'جاري...' : 'حفظ'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            
            {isLinkModalOpen && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
                    <div className="p-4 rounded-xl shadow-2xl w-full max-w-md border bg-white/95" dir="rtl">
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-3">ربط الطالب بالعملية</h2>
                        <p className="text-sm text-gray-600 mb-3 border-b pb-2">العملية: <span className="font-semibold">{linkingBank?.details}</span></p>
                        <form onSubmit={handleLinkStudentSubmit}>
                            <SearchableSelect
                                options={studentOptions}
                                value={selectedStudentForLink}
                                onChange={value => setSelectedStudentForLink(value)}
                                placeholder="بحث أو اختيار طالب..."
                            />
                            {formError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md mt-2">{formError}</p>}
                            <div className="flex justify-end space-x-4 space-x-reverse pt-2 mt-2 border-t">
                                <button type="button" onClick={() => setIsLinkModalOpen(false)} className="m-1 px-5 py-1.5 text-sm border rounded-lg">إلغاء</button>
                                <button type="submit" className="m-1 px-5 py-1.5 text-sm bg-delft-blue text-white rounded-lg" disabled={isLoading}>{isLoading ? 'جاري...' : 'حفظ الربط'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {isBulkAddOpen && <BulkAddBanksModal onClose={() => setIsBulkAddOpen(false)} onBulkAdd={handleBulkAdd} isLoading={isLoading} />}
        </div>
    );
};

// --- Helper function for flexible date parsing ---
const parseFlexibleDate = (dateString: string | number): Date | null => {
    if (!dateString) return null;

    if (typeof dateString === 'number' || /^\d+(\.\d+)?$/.test(String(dateString))) {
        const serial = Number(dateString);
        if (serial > 25569 && serial < 2958465) {
            return new Date(Math.round((serial - 25569) * 86400 * 1000));
        }
    }

    if(typeof dateString !== 'string') return null;
    const trimmedDateString = dateString.trim();

    const isoMatch = trimmedDateString.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (isoMatch) {
        const year = parseInt(isoMatch[1], 10);
        const month = parseInt(isoMatch[2], 10) - 1;
        const day = parseInt(isoMatch[3], 10);
        const date = new Date(Date.UTC(year, month, day));
        if (date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day) return date;
    }
    
    const dmyMatch = trimmedDateString.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmyMatch) {
        const day = parseInt(dmyMatch[1], 10);
        const month = parseInt(dmyMatch[2], 10) - 1;
        const year = parseInt(dmyMatch[3], 10);
        const date = new Date(Date.UTC(year, month, day));
        if (date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day) return date;
    }

    const directDate = new Date(trimmedDateString);
    if (!isNaN(directDate.getTime())) return directDate;
    
    return null;
};

// --- Bulk Add Banks Modal ---
const BANK_SYSTEM_FIELDS = [
    { key: 'transactionDate', label: 'تاريخ العملية', required: true, type: 'date' },
    { key: 'details', label: 'بيان العملية', required: true, type: 'string' },
    { key: 'transactionType', label: 'نوع العملية', required: true, type: 'string' },
    { key: 'debit', label: 'مدين', required: false, type: 'number' },
    { key: 'credit', label: 'دائن', required: false, type: 'number' },
];

const getSuggestedBankMapping = (csvHeaders: string[]): { [key: string]: string } => {
    const newMapping: { [key: string]: string } = {};
    const matchingPatterns: { [key: string]: RegExp } = {
        transactionDate: /date|تاريخ|تاريخ العملية/i,
        details: /details|بيان|تفاصيل|بيان العملية/i,
        transactionType: /type|نوع|نوع العملية/i,
        debit: /debit|مدين/i,
        credit: /credit|دائن/i,
    };
    const alreadyMappedSystemFields = new Set<string>();

    csvHeaders.forEach(header => {
        const headerKey = header.trim();
        const matchedField = BANK_SYSTEM_FIELDS.find(field =>
            !alreadyMappedSystemFields.has(field.key) && matchingPatterns[field.key]?.test(headerKey)
        );
        if (matchedField) {
            newMapping[header] = matchedField.key;
            alreadyMappedSystemFields.add(matchedField.key);
        }
    });
    return newMapping;
};

const BulkAddBanksModal: React.FC<{ onClose: () => void; onBulkAdd: (banks: any[]) => void; isLoading: boolean; }> = ({ onClose, onBulkAdd, isLoading }) => {
    const [currentStep, setCurrentStep] = useState(1);
    const [rawData, setRawData] = useState<CsvRow[]>([]);
    const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
    const [mapping, setMapping] = useState<{ [key: string]: string }>({});
    const [error, setError] = useState<string | null>(null);
    const [fileName, setFileName] = useState('');
    const [isDragging, setIsDragging] = useState(false);

    const processFile = (file: File) => {
        if (!file) return;

        const resetState = () => {
            setFileName('');
            setRawData([]);
            setCsvHeaders([]);
            setMapping({});
            setError(null);
        };

        setFileName(file.name);
        setError(null);
        const fileExtension = file.name.split('.').pop()?.toLowerCase();

        const parseOptions = {
            header: true,
            skipEmptyLines: true,
            complete: (result: ParseResult<CsvRow>) => {
                if (result.errors.length) {
                    setError('فشل في تحليل الملف. يرجى التحقق من التنسيق.');
                    resetState();
                    return;
                }
                const headers = result.meta.fields || [];
                const parsedData = (result.data as CsvRow[]).filter(row =>
                    Object.values(row).some(value => value && String(value).trim() !== '')
                );
                setRawData(parsedData);
                setCsvHeaders(headers);
                setMapping(getSuggestedBankMapping(headers));
                setCurrentStep(2);
            },
            error: (err: any) => {
                setError(`خطأ أثناء تحليل الملف: ${err.message}`);
                resetState();
            },
        };

        if (fileExtension === 'csv') {
            Papa.parse(file, parseOptions);
        } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = e.target?.result;
                    const workbook = XLSX.read(data, { type: 'array' });
                    const sheetData: any[][] = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });

                    if (sheetData.length === 0) {
                        setError('ملف الإكسل فارغ أو لا يحتوي على بيانات.');
                        resetState();
                        return;
                    }

                    const headers: string[] = sheetData[0].map(h => String(h).trim());
                    const parsedData: CsvRow[] = sheetData.slice(1).map(row => {
                        const obj: CsvRow = {};
                        headers.forEach((header, index) => {
                            obj[header] = String(row[index] || '').trim();
                        });
                        return obj;
                    }).filter(row => Object.values(row).some(value => value && String(value).trim() !== ''));
                    
                    setRawData(parsedData);
                    setCsvHeaders(headers);
                    setMapping(getSuggestedBankMapping(headers));
                    setCurrentStep(2);

                } catch (err) {
                    setError('فشل في قراءة ملف الإكسل. يرجى التحقق من تنسيقه.');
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
    
    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => { if (e.target.files) processFile(e.target.files[0]); };
    const handleDragEvents = (e: React.DragEvent<HTMLLabelElement>) => { e.preventDefault(); e.stopPropagation(); };
    const handleDragEnter = (e: React.DragEvent<HTMLLabelElement>) => { handleDragEvents(e); setIsDragging(true); };
    const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => { handleDragEvents(e); setIsDragging(false); };
    const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
        handleDragEvents(e);
        setIsDragging(false);
        if (e.dataTransfer.files) processFile(e.dataTransfer.files[0]);
    };

    const isMappingValid = useMemo(() => {
        const mappedSystemFields = Object.values(mapping);
        return BANK_SYSTEM_FIELDS.filter(f => f.required).every(f => mappedSystemFields.includes(f.key));
    }, [mapping]);
    
    const processedBanks = useMemo((): ProcessedBank[] => {
        if (!isMappingValid || rawData.length === 0) return [];
        return rawData.map((originalRow) => {
            const newBank: any = { customFields: {} };
            let rowValidationErrors: string[] = [];
            const processedRowForDisplay: { [key: string]: any } = {};

            BANK_SYSTEM_FIELDS.forEach(field => {
                const csvHeader = Object.keys(mapping).find(key => mapping[key] === field.key);
                let cellValue = csvHeader ? (originalRow[csvHeader] || '') : '';

                if (field.required && !cellValue) {
                    rowValidationErrors.push(`"${field.label}" حقل إلزامي مفقود`);
                }

                switch (field.key) {
                    case 'transactionDate':
                        const parsedDate = parseFlexibleDate(cellValue);
                        if (parsedDate) {
                            newBank[field.key] = parsedDate.toISOString().split('T')[0];
                        } else {
                            newBank[field.key] = cellValue;
                            if (cellValue && field.required) {
                                rowValidationErrors.push(`"${field.label}" غير صالح: ${cellValue}.`);
                            }
                        }
                        processedRowForDisplay[field.key] = newBank[field.key];
                        break;
                    case 'transactionType':
                        newBank[field.key] = cellValue;
                        processedRowForDisplay[field.key] = cellValue;
                        if (!cellValue && field.required) {
                            rowValidationErrors.push(`"${field.label}" حقل إلزامي مفقود.`);
                        }
                        break;
                    case 'debit':
                    case 'credit':
                        newBank[field.key] = parseFloat(String(cellValue)) || 0;
                        processedRowForDisplay[field.key] = newBank[field.key];
                        break;
                    default:
                        newBank[field.key] = cellValue;
                        processedRowForDisplay[field.key] = cellValue;
                        break;
                }
            });

            Object.keys(originalRow).forEach((csvHeader) => {
                const isMappedToSystemField = Object.values(mapping).includes(mapping[csvHeader]);
                if (!isMappedToSystemField && !BANK_SYSTEM_FIELDS.some(field => field.key === mapping[csvHeader])) {
                    const sanitizedKey = csvHeader.replace(/[.#$[\]/]/g, '_').replace(/\s/g, '');
                    if (originalRow[csvHeader] !== null && originalRow[csvHeader] !== undefined && String(originalRow[csvHeader]).trim() !== '') {
                        newBank.customFields[sanitizedKey] = String(originalRow[csvHeader]).trim();
                    }
                    processedRowForDisplay[csvHeader] = originalRow[csvHeader];
                }
            });

            return {
                ...newBank,
                validationStatus: rowValidationErrors.length === 0 ? 'صالح' : 'غير صالح',
                validationErrors: rowValidationErrors.join('; '),
                processedRowForDisplay: processedRowForDisplay,
            };
        });
    }, [rawData, mapping, isMappingValid]);

    const previewHeaders = useMemo(() => {
        const headersSet = new Set<string>();
        
        BANK_SYSTEM_FIELDS.forEach(field => {
            if (Object.values(mapping).includes(field.key)) {
                headersSet.add(field.key);
            }
        });
        
        csvHeaders.forEach(csvHeader => {
            const isMapped = Object.keys(mapping).some(key => key === csvHeader && mapping[key] !== '');
            if (!isMapped) {
                headersSet.add(csvHeader);
            }
        });
        
        const finalHeaders: { key: string; label: string }[] = [];
        const orderedKeys = ['transactionDate', 'details', 'transactionType', 'debit', 'credit'];

        orderedKeys.forEach(key => {
            if (headersSet.has(key)) {
                const field = BANK_SYSTEM_FIELDS.find(f => f.key === key);
                if (field) {
                    finalHeaders.push({ key: field.key, label: field.label });
                    headersSet.delete(key);
                }
            }
        });

        BANK_SYSTEM_FIELDS.forEach(field => {
            if (headersSet.has(field.key)) {
                finalHeaders.push({ key: field.key, label: field.label });
                headersSet.delete(field.key);
            }
        });

        headersSet.forEach(key => {
            const sanitizedKey = key.replace(/[.#$[\]/]/g, '_').replace(/\s/g, '');
            const originalCsvHeader = csvHeaders.find(h => h === key);
            finalHeaders.push({ key: sanitizedKey, label: originalCsvHeader || key });
        });

        finalHeaders.push({ key: 'validationStatus', label: 'حالة التحقق' });

        return finalHeaders;
    }, [mapping, csvHeaders]);


    const handleSubmit = () => {
        setError(null);
        const banksToAdd = processedBanks
            .filter(b => b.validationStatus === 'صالح')
            .map(({ validationStatus, validationErrors, processedRowForDisplay, ...bank }) => bank);
        if (banksToAdd.length === 0) {
            setError('لا توجد بيانات صالحة للإضافة. يرجى التحقق من مطابقة الحقول الإلزامية ومعالجة الأخطاء.');
            return;
        }
        onBulkAdd(banksToAdd);
    };

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
            <div className="p-4 rounded-xl shadow-2xl w-full max-w-4xl border bg-white/95" dir="rtl">
                 <div className="flex justify-between items-center mb-4">
                    <h2 className="text-xl font-bold text-theme-dark-primary">إضافة إدخالات بنكية جماعية</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-800 text-2xl">&times;</button>
                </div>

                {currentStep === 1 && (
                     <div className="mb-6">
                        <h3 className="text-lg font-semibold text-theme-dark-primary border-b pb-2 mb-3">الخطوة ١: رفع الملف</h3>
                        <label htmlFor="csv-upload" className={`flex justify-center w-full h-40 px-4 transition bg-gray-50 border-2 border-gray-300 border-dashed rounded-md cursor-pointer hover:border-delft-blue ${isDragging ? 'border-delft-blue' : ''}`} onDragEnter={handleDragEnter} onDragLeave={handleDragLeave} onDragOver={handleDragEvents} onDrop={handleDrop}>
                            <span className="flex flex-col items-center justify-center text-center space-y-2">
                                <UploadIcon />
                                <span className="font-medium text-gray-600">{fileName ? <span className="text-green-600">{fileName}</span> : "اسحب الملف إلى هنا أو اضغط للاختيار"}</span>
                                <span className="text-xs text-gray-500">يجب أن يكون الملف من نوع CSV أو Excel</span>
                            </span>
                            <input id="csv-upload" type="file" accept=".csv, .xlsx, .xls" onChange={handleFileChange} className="hidden" />
                        </label>
                    </div>
                )}

                {currentStep === 2 && (
                     <div className="mb-6">
                        <h3 className="text-lg font-semibold text-theme-dark-primary border-b pb-2 mb-3">الخطوة ٢: مطابقة الأعمدة</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-60 overflow-y-auto p-2 border rounded-md custom-scrollbar">
                            {csvHeaders.map(header => (
                                <div key={header} className="flex items-center gap-2">
                                    <label className="w-1/2 font-semibold text-gray-700 text-xs text-center truncate bg-gray-100 p-2 rounded">{header}</label>
                                    <select value={mapping[header] || ''} onChange={e => setMapping(prev => ({...prev, [header]: e.target.value}))} className="w-1/2 p-2 border rounded-md">
                                        <option value="">-- تجاهل (حقل مخصص) --</option>
                                        {BANK_SYSTEM_FIELDS.map(field => <option key={field.key} value={field.key}>{field.label}{field.required ? '*' : ''}</option>)}
                                    </select>
                                </div>
                            ))}
                        </div>
                     </div>
                )}

                {currentStep === 3 && (
                     <div className="mb-6">
                        <h3 className="text-lg font-semibold text-theme-dark-primary border-b pb-2 mb-3">الخطوة ٣: معاينة وتأكيد <span className="font-bold text-red-600">(الصفوف الحمراء غير صالحة ولن يتم إضافتها)</span></h3>
                        <div className="overflow-auto max-h-80 border rounded-lg custom-scrollbar">
                            <table className="min-w-full bg-white text-xs">
                               <thead className="bg-gray-100 sticky top-0"><tr>{previewHeaders.map(h => <th key={h.key} className="p-1.5 text-right font-semibold whitespace-nowrap">{h.label}</th>)}</tr></thead>
                               <tbody>
                                    {processedBanks.map((bank, rowIndex) => (
                                        <tr key={rowIndex} className={`border-b ${bank.validationStatus === 'غير صالح' ? 'bg-red-50 text-red-700' : ''}`}>
                                            {previewHeaders.map(header => {
                                                let displayValue: React.ReactNode = (bank.processedRowForDisplay as any)?.[header.key];
                                                if (displayValue === undefined && bank.customFields) {
                                                    displayValue = bank.customFields[header.key] || '-';
                                                } else if (displayValue === undefined) {
                                                    displayValue = '-';
                                                }

                                                if (header.key === 'validationStatus') {
                                                    displayValue = bank.validationStatus;
                                                }
                                                return <td key={header.key} className="p-1.5 align-top" title={header.key === 'validationStatus' && bank.validationStatus === 'غير صالح' ? bank.validationErrors : ''}>{displayValue}</td>;
                                            })}
                                        </tr>
                                    ))}
                               </tbody>
                            </table>
                        </div>
                     </div>
                )}
                
                {error && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md mt-3">{error}</p>}
                 
                 <div className="flex justify-between items-center pt-4 mt-4 border-t">
                    <div>{currentStep > 1 && <button onClick={() => setCurrentStep(currentStep - 1)} className="px-5 py-1.5 text-sm border rounded-lg">رجوع</button>}</div>
                    <div className="flex items-center space-x-2 space-x-reverse">
                        <button type="button" onClick={onClose} className="px-5 py-1.5 text-sm border rounded-lg">إلغاء</button>
                        {currentStep === 2 && <button onClick={() => setCurrentStep(3)} disabled={!isMappingValid} className="px-6 py-2 bg-delft-blue text-white font-bold rounded-lg disabled:bg-gray-400">التالي</button>}
                        {currentStep === 3 && <button onClick={handleSubmit} className="w-full bg-theme-accent-green text-white font-bold py-3 rounded-lg" disabled={isLoading}>{isLoading ? 'جاري الإضافة...' : `تأكيد وإضافة (${processedBanks.filter(b => b.validationStatus === 'صالح').length})`}</button>}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default BanksContent;