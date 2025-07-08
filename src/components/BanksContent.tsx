// src/components/BanksContent.tsx
import React, { useState, useEffect, useMemo, } from 'react';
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
    writeBatch
} from 'firebase/firestore';
import Papa, { type ParseResult } from 'papaparse';

// --- Icons ---
const DeleteIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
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
    transactionType: 'Deposit' | 'Withdrawal' | 'Transfer' | 'Other';
    debit: number;
    credit: number;
    customFields?: { [key: string]: string };
    createdBy?: string;
    createdAt?: any;
    lastModifiedBy?: string;
    lastModifiedAt?: any;
}
interface CsvRow { [key: string]: string; }
interface ProcessedBank extends Bank {
  validationStatus: 'صالح' | 'غير صالح';
  validationErrors: string;
}
const initialFormData: Omit<Bank, 'id' | 'createdBy' | 'createdAt' | 'lastModifiedBy' | 'lastModifiedAt' | 'customFields'> = {
    details: '',
    transactionType: 'Deposit',
    debit: 0,
    credit: 0,
};

// --- Main Component ---
const BanksContent: React.FC = () => {
    const { user, authLoading } = useAuth();
    const [banks, setBanks] = useState<Bank[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isBulkAddOpen, setIsBulkAddOpen] = useState(false);
    const [ , setEditingBank] = useState<Bank | null>(null);
    const [, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [, setFormError] = useState<string | null>(null);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            setIsDataLoading(false);
            setBanks([]);
            return;
        }
        setIsDataLoading(true);
        const banksQuery = query(collection(db, 'banks'), where("createdBy", "==", user.uid));
        const unsubscribe = onSnapshot(banksQuery, (snapshot) => {
            const banksData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Bank));
            setBanks(banksData);
            setIsDataLoading(false);
        }, (error) => {
            console.error("Error fetching banks: ", error);
            setFormError("Failed to load data. Check permissions.");
            setIsDataLoading(false);
        });
        return () => unsubscribe();
    }, [user, authLoading]);

    const handleBulkAdd = async (parsedBanks: any[]) => {
        if (!user || parsedBanks.length === 0) return;
        setIsLoading(true);
        setFormError(null);
        try {
            const batch = writeBatch(db);
            parsedBanks.forEach((bank) => {
                const { validationStatus, validationErrors, ...bankData } = bank;
                const bankRef = doc(collection(db, 'banks'));
                batch.set(bankRef, { ...bankData, createdBy: user.uid, createdAt: serverTimestamp() });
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

    // Other handlers (openAddNewModal, handleDoubleClickEdit, etc.) are unchanged
    const validBanks = useMemo(() => banks.filter(bank => bank && bank.id), [banks]);
    const openAddNewModal = () => {
        setEditingBank(null);
        setFormData(initialFormData);
        setFormError(null);
        setIsFormOpen(true);
    };
    const handleDoubleClickEdit = (bank: Bank) => {
        if (!bank || !bank.id) return;
        setEditingBank(bank);
        const { id, createdBy, createdAt, lastModifiedBy, lastModifiedAt, ...editableData } = bank;
        setFormData(editableData);
        setFormError(null);
        setIsFormOpen(true);
    };
    const handleDeleteSelected = async () => {
        if (!user) {
            alert("Error: You must be logged in to delete.");
            return;
        }
        if (selectedIds.length === 0 || !window.confirm(`هل أنت متأكد من حذف ${selectedIds.length} إدخال بنكي؟`)) return;
        setIsLoading(true);
        try {
            const batch = writeBatch(db);
            selectedIds.forEach(id => {
                if(id) {
                    batch.delete(doc(db, 'banks', id));
                }
            });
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
        if (!user) {
            alert("Error: You must be logged in to delete.");
            return;
        };
        if (!bankId) {
            alert("Error: Cannot delete item with missing ID.");
            return;
        }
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
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? validBanks.map(b => b.id) : []); };
    const isAllSelected = validBanks.length > 0 && selectedIds.length === validBanks.length;

    return (
        <div className="h-full" dir="rtl">
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                {/* Main component JSX is unchanged */}
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول الإدخالات البنكية</h2>
                        {selectedIds.length > 0 && (
                            <button onClick={handleDeleteSelected} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>
                                {`حذف (${selectedIds.length})`}
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-x-2">
                        <button onClick={() => setIsBulkAddOpen(true)} className="bg-theme-accent-green text-white py-1 px-3 rounded-md text-sm font-semibold">إضافة جماعية</button>
                        <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue">إضافة إدخال</button>
                    </div>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (
                        <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>
                    ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="p-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="p-2 text-center w-12">#</th>
                                    <th className="p-2 text-right">التفاصيل / البيان</th>
                                    <th className="p-2 text-right">نوع العملية</th>
                                    <th className="p-2 text-right">المدين</th>
                                    <th className="p-2 text-right">الدائن</th>
                                    <th className="p-2 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {validBanks.length === 0 ? (
                                    <tr><td colSpan={7} className="text-center py-8 text-gray-500">لم يتم إضافة أي إدخالات بنكية بعد.</td></tr>
                                ) : (
                                    validBanks.map((bank, index) => (
                                        <tr key={bank.id} className={`border-b cursor-pointer ${selectedIds.includes(bank.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} onClick={() => handleRowClick(bank.id)} onDoubleClick={() => handleDoubleClickEdit(bank)}>
                                            <td className="p-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, bank.id)}><input type="checkbox" checked={selectedIds.includes(bank.id)} readOnly /></td>
                                            <td className="p-2 text-center font-medium text-gray-600">{index + 1}</td>
                                            <td className="p-2">{bank.details}</td>
                                            <td className="p-2">{bank.transactionType === 'Deposit' ? 'إيداع' : bank.transactionType === 'Withdrawal' ? 'سحب' : bank.transactionType === 'Transfer' ? 'تحويل' : 'أخرى'}</td>
                                            <td className="p-2">{bank.debit}</td>
                                            <td className="p-2">{bank.credit}</td>
                                            <td className="p-2 text-center">
                                                <button onClick={(e) => { e.stopPropagation(); handleDeleteRow(bank.id); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button>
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
                    { /* Single add form JSX is unchanged */ }
                </div>
            )}

            {isBulkAddOpen && <BulkAddBanksModal onClose={() => setIsBulkAddOpen(false)} onBulkAdd={handleBulkAdd} isLoading={isLoading} />}
        </div>
    );
};

// --- Bulk Add Banks Modal ---
const BANK_SYSTEM_FIELDS = [
    { key: 'details', label: 'التفاصيل / البيان', required: true },
    { key: 'transactionType', label: 'نوع العملية', required: true, options: ['Deposit', 'Withdrawal', 'Transfer', 'Other'] },
    { key: 'debit', label: 'المدين', required: false, type: 'number' },
    { key: 'credit', label: 'الدائن', required: false, type: 'number' },
];

const getSuggestedBankMapping = (csvHeaders: string[]): { [key: string]: string } => {
    const newMapping: { [key: string]: string } = {};
    const matchingPatterns: { [key: string]: RegExp } = {
        details: /details|بيان|تفاصيل/i,
        transactionType: /type|نوع/i,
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
        if (file && file.type === 'text/csv') {
            setFileName(file.name);
            setError(null);
            setRawData([]);
            setCsvHeaders([]);
            setCurrentStep(1);

            Papa.parse(file, {
                header: true,
                skipEmptyLines: true,
                complete: (result: ParseResult<CsvRow>) => {
                    if (result.errors.length) {
                        setError('فشل في تحليل ملف CSV. يرجى التحقق من تنسيقه.');
                        setFileName('');
                        return;
                    }
                    const headers = result.meta.fields || [];
                    const parsedData = (result.data as CsvRow[]).filter(row =>
                        Object.values(row).some(value => value !== null && value !== '')
                    );
                    
                    if (parsedData.length === 0 || headers.length === 0) {
                        setError('الملف الذي تم رفعه فارغ أو لا يحتوي على رؤوس أعمدة صالحة.');
                        return;
                    }

                    setRawData(parsedData);
                    setCsvHeaders(headers);
                    setMapping(getSuggestedBankMapping(headers));
                    setCurrentStep(2);
                },
            });
        } else {
            setError('الرجاء رفع ملف CSV صالح.');
            setFileName('');
        }
    };
    
    // Other modal handlers (handleFileChange, handleDrop, etc.) are unchanged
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
        // This is the line that was fixed.
        return BANK_SYSTEM_FIELDS.filter(f => f.required).every(f => mappedSystemFields.includes(f.key));
    }, [mapping]);
    
    const processedBanks = useMemo((): ProcessedBank[] => {
        if (!isMappingValid) return [];
        return rawData.map(originalRow => {
            const newBank: any = { customFields: {} };
            let rowValidationErrors: string[] = [];

            BANK_SYSTEM_FIELDS.forEach(field => {
                const csvHeader = Object.keys(mapping).find(key => mapping[key] === field.key);
                let cellValue = csvHeader ? (originalRow[csvHeader] || '').trim() : '';

                if (field.required && !cellValue) {
                    rowValidationErrors.push(`"${field.label}" حقل إلزامي مفقود`);
                }

                if (field.key === 'transactionType') {
                    const normalizedValue = cellValue.toLowerCase();
                    const matchedType = field.options?.find(opt => opt.toLowerCase() === normalizedValue);
                    newBank[field.key] = matchedType || 'Other';
                     if (cellValue && !matchedType) {
                         rowValidationErrors.push(`قيمة "نوع العملية" غير صالحة: ${cellValue}`);
                    }
                } else if (field.type === 'number') {
                    newBank[field.key] = Number(cellValue) || 0;
                } else {
                    newBank[field.key] = cellValue;
                }
            });

            Object.keys(originalRow).forEach(csvHeader => {
                if (!mapping[csvHeader] || mapping[csvHeader] === '') {
                    const sanitizedKey = csvHeader.replace(/[.#$[\]]/g, '_');
                    if (originalRow[csvHeader]) {
                        newBank.customFields[sanitizedKey] = originalRow[csvHeader];
                    }
                }
            });

            newBank.debit = Number(newBank.debit) || 0;
            newBank.credit = Number(newBank.credit) || 0;

            const isValidRow = rowValidationErrors.length === 0;
            return { ...newBank, validationStatus: isValidRow ? 'صالح' : 'غير صالح', validationErrors: rowValidationErrors.join('; ') };
        });
    }, [rawData, mapping, isMappingValid]);

    const previewHeaders = useMemo(() => {
        if (processedBanks.length === 0) return [];
        const allKeys = new Set<string>();
        processedBanks.forEach(proc => {
            Object.keys(proc).forEach(key => allKeys.add(key));
            if (proc.customFields) {
                Object.keys(proc.customFields).forEach(key => allKeys.add(key));
            }
        });

        const requiredKeys = BANK_SYSTEM_FIELDS.filter(f => f.required).map(f => f.key);
        const otherKeys = Array.from(allKeys).filter(k => !requiredKeys.includes(k) && k !== 'validationStatus' && k !== 'validationErrors' && k !== 'customFields' && k !== 'id');
        return [...requiredKeys, ...otherKeys, 'validationStatus'];
    }, [processedBanks]);

    const handleSubmit = () => {
        setError(null);
        const banksToAdd = processedBanks
            .filter(b => b.validationStatus === 'صالح')
            .map(({ validationStatus, validationErrors, ...bank }) => bank);

        if (banksToAdd.length === 0) {
            setError('لا توجد بيانات صالحة للإضافة.');
            return;
        }
        
        onBulkAdd(banksToAdd);
    };

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
            <div className="p-6 rounded-xl shadow-2xl w-full max-w-4xl border bg-white/95" dir="rtl">
                {/* Modal JSX is unchanged */}
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-xl font-bold text-theme-dark-primary">إضافة إدخالات بنكية جماعية</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-800 text-2xl">&times;</button>
                </div>

                {currentStep === 1 && (
                     <div className="mb-6">
                        <h3 className="text-lg font-semibold text-theme-dark-primary border-b pb-2 mb-3">الخطوة ١: رفع الملف</h3>
                        <label 
                            htmlFor="csv-upload" 
                            className={`flex justify-center w-full h-40 px-4 transition bg-gray-50 border-2 border-gray-300 border-dashed rounded-md appearance-none cursor-pointer hover:border-delft-blue ${isDragging ? 'border-delft-blue' : ''}`}
                            onDragEnter={handleDragEnter} onDragLeave={handleDragLeave} onDragOver={handleDragEvents} onDrop={handleDrop}
                        >
                            <span className="flex flex-col items-center justify-center text-center space-y-2">
                                <UploadIcon />
                                <span className="font-medium text-gray-600">
                                   {fileName ? <span className="text-green-600">{fileName}</span> : "اسحب الملف إلى هنا أو اضغط للاختيار"}
                                </span>
                                 <span className="text-xs text-gray-500">يجب أن يكون الملف من نوع CSV</span>
                            </span>
                            <input id="csv-upload" type="file" accept=".csv" onChange={handleFileChange} className="hidden" />
                        </label>
                    </div>
                )}

                {currentStep === 2 && (
                     <div className="mb-6">
                        <h3 className="text-lg font-semibold text-theme-dark-primary border-b pb-2 mb-3">الخطوة ٢: مطابقة الأعمدة</h3>
                        <p className="text-sm text-gray-600 mb-4">طابق الأعمدة من ملفك مع حقول النظام. الحقول (* إلزامية).</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-60 overflow-y-auto p-2 border rounded-md">
                            {csvHeaders.map(header => (
                                <div key={header} className="flex items-center gap-2">
                                    <label className="w-1/2 font-medium text-gray-700 bg-gray-100 p-2 rounded-md text-center truncate">{header}</label>
                                    <select 
                                        value={mapping[header] || ''} 
                                        onChange={e => setMapping(prev => ({...prev, [header]: e.target.value}))}
                                        className="w-1/2 p-2 border border-gray-300 rounded-md bg-white text-sm"
                                    >
                                        <option value="">-- تجاهل --</option>
                                        {BANK_SYSTEM_FIELDS.map(field => (
                                            <option key={field.key} value={field.key}>
                                                {field.label} {field.required ? '*' : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            ))}
                        </div>
                        <div className="flex justify-end mt-4">
                            <button onClick={() => setCurrentStep(3)} disabled={!isMappingValid} className="px-6 py-2 bg-delft-blue text-white font-bold rounded-lg disabled:bg-gray-400">
                                {isMappingValid ? 'الانتقال إلى المعاينة' : 'يجب مطابقة الحقول الإلزامية'}
                            </button>
                        </div>
                     </div>
                )}

                {currentStep === 3 && (
                     <div className="mb-6">
                        <h3 className="text-lg font-semibold text-theme-dark-primary border-b pb-2 mb-3">الخطوة ٣: معاينة وتأكيد</h3>
                        {error && <p className="text-red-500 bg-red-100 p-3 rounded-md my-4 text-sm">{error}</p>}
                        <div className="overflow-x-auto max-h-60 border rounded-lg mb-4">
                            <table className="min-w-full bg-white text-xs">
                               <thead className="bg-gray-100 sticky top-0">
                                    <tr>
                                        {previewHeaders.map(headerKey => {
                                            const systemField = BANK_SYSTEM_FIELDS.find(f => f.key === headerKey);
                                            const customLabel = systemField ? systemField.label : headerKey;
                                            return <th key={headerKey} className="p-2 text-right font-semibold">{customLabel}</th>;
                                        })}
                                    </tr>
                               </thead>
                               <tbody>
                                    {processedBanks.map((bank, rowIndex) => (
                                        <tr key={rowIndex} className={`border-b ${bank.validationStatus === 'غير صالح' ? 'bg-red-50' : ''}`}>
                                            {previewHeaders.map(headerKey => {
                                                let displayValue = (bank as any)[headerKey];
                                                if (headerKey === 'customFields' || headerKey === 'validationErrors' || headerKey === 'id') return null;
                                                if (headerKey === 'validationStatus' && bank.validationStatus === 'غير صالح') {
                                                    displayValue = <span className="text-red-600" title={bank.validationErrors}>غير صالح</span>;
                                                } else if (headerKey === 'validationStatus') {
                                                    displayValue = <span className="text-green-600">صالح</span>
                                                }
                                                return <td key={headerKey} className="p-2 align-top">{displayValue ?? ''}</td>
                                            })}
                                        </tr>
                                    ))}
                               </tbody>
                            </table>
                        </div>
                         <button onClick={handleSubmit} className="w-full bg-theme-accent-green text-white font-bold py-3 rounded-lg hover:bg-green-700 disabled:bg-gray-400" disabled={isLoading}>
                            {isLoading ? 'جاري الإضافة...' : `تأكيد وإضافة ${processedBanks.filter(b=>b.validationStatus === 'صالح').length} إدخال`}
                        </button>
                     </div>
                )}
                
                 <div className="flex justify-between items-center pt-4 mt-4 border-t">
                    <div>
                        {currentStep > 1 && (
                            <button onClick={() => setCurrentStep(currentStep - 1)} className="px-5 py-1.5 text-sm border rounded-lg">
                                رجوع
                            </button>
                        )}
                    </div>
                    <div className="flex items-center space-x-2 space-x-reverse">
                        <button type="button" onClick={onClose} className="px-5 py-1.5 text-sm border rounded-lg">
                            إلغاء
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default BanksContent;