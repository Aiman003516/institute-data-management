// src/components/StudentsContent.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import Papa, {type ParseResult } from 'papaparse';

// --- Icons ---
const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
const UploadIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="w-10 h-10 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1"><path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>;

// --- Interfaces ---
interface Student {
    id: string;
    nationalId: string;
    phone: string;
    firstName: string;
    secondName: string;
    familyName: string;
    fullName: string;
    address: string;
    enrollmentDate: string;
    batchId: string;
    bankAccounts: string;
    status: 'Active' | 'Inactive';
    customFields?: { [key: string]: string };
    createdBy?: string;
    createdAt?: any;
}

interface BatchInfo { id: string; sessionName: string; }
interface CsvRow { [key: string]: string; }

const initialFormData: Omit<Student, 'id' | 'createdBy' | 'createdAt' | 'fullName'> = {
    nationalId: '', phone: '', firstName: '', secondName: '', familyName: '', address: '',
    enrollmentDate: '', batchId: '', bankAccounts: '', status: 'Active',
};

// --- Main Component ---
const StudentsContent: React.FC = () => {
    const { user } = useAuth();
    const [students, setStudents] = useState<Student[]>([]);
    const [batches, setBatches] = useState<BatchInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isBulkAddOpen, setIsBulkAddOpen] = useState(false);
    const [editingStudent, setEditingStudent] = useState<Student | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);

    useEffect(() => {
        if (!user) return;
        const batchesQuery = query(collection(db, 'batches'), where("createdBy", "==", user.uid));
        const unsubscribeBatches = onSnapshot(batchesQuery, (snapshot) => {
            setBatches(snapshot.docs.map(doc => ({ id: doc.id, sessionName: doc.data().sessionName })));
        });
        const studentsQuery = query(collection(db, 'students'), where("createdBy", "==", user.uid));
        const unsubscribeStudents = onSnapshot(studentsQuery, (snapshot) => {
            setStudents(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Student)));
            setIsDataLoading(false);
        });
        return () => { unsubscribeBatches(); unsubscribeStudents(); };
    }, [user]);

    const studentsWithBatchNames = students.map(student => ({
        ...student,
        batchName: batches.find(b => b.id === student.batchId)?.sessionName || 'N/A'
    }));

    const openAddNewModal = () => { setIsFormOpen(true); setEditingStudent(null); setFormData(initialFormData); setFormError(null); };
    const handleDoubleClickEdit = (student: Student) => { setIsFormOpen(true); setEditingStudent(student); const { id, createdBy, createdAt, ...data } = student; setFormData(data); setFormError(null); };
    
    const handleDeleteSelected = async () => {
        if (selectedIds.length === 0 || !window.confirm(`هل أنت متأكد من حذف ${selectedIds.length} طالب؟`)) return;
        const batch = writeBatch(db);
        selectedIds.forEach(id => batch.delete(doc(db, 'students', id)));
        await batch.commit();
        setSelectedIds([]);
    };

    const handleDeleteRow = async (studentId: string) => { if (window.confirm(`هل أنت متأكد من حذف هذا الطالب؟`)) await deleteDoc(doc(db, 'students', studentId)); };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        setIsLoading(true); setFormError(null);
        const dataToSave = { ...formData, fullName: `${formData.firstName} ${formData.secondName} ${formData.familyName}`.trim() };
        try {
            if (editingStudent) {
                await updateDoc(doc(db, 'students', editingStudent.id), { ...dataToSave, lastModifiedAt: serverTimestamp() });
            } else {
                await addDoc(collection(db, 'students'), { ...dataToSave, createdBy: user.uid, createdAt: serverTimestamp() });
            }
            setIsFormOpen(false);
        } catch (error) { setFormError("فشل الحفظ. تحقق من أذونات قاعدة البيانات."); }
        finally { setIsLoading(false); }
    };

    const handleBulkAdd = async (parsedStudents: any[]) => {
        if (!user || parsedStudents.length === 0) return;
        setIsLoading(true); setFormError(null);
        try {
            const batch = writeBatch(db);
            parsedStudents.forEach(student => {
                const { validationStatus, ...studentData } = student;
                const studentDocRef = doc(collection(db, 'students'));
                batch.set(studentDocRef, { ...studentData, createdBy: user.uid, createdAt: serverTimestamp() });
            });
            await batch.commit();
            setIsBulkAddOpen(false);
        } catch (error) { setFormError("فشل إضافة الطلاب. تحقق من الملف والأذونات."); }
        finally { setIsLoading(false); }
    };
    
    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? students.map(s => s.id) : []); };
    const isAllSelected = students.length > 0 && selectedIds.length === students.length;

    return (
        <div className="h-full" dir="rtl">
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول الطلاب</h2>
                        {selectedIds.length > 0 && (
                            <button onClick={handleDeleteSelected} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold">
                                {`حذف (${selectedIds.length})`}
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-x-2">
                        <button onClick={() => setIsBulkAddOpen(true)} className="bg-theme-accent-green text-white py-1 px-3 rounded-md text-sm font-semibold">إضافة جماعية</button>
                        <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue">إضافة طالب</button>
                    </div>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (<div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="p-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="p-2 text-right">الاسم الكامل</th><th className="p-2 text-right">الهوية</th><th className="p-2 text-right">الهاتف</th>
                                    <th className="p-2 text-right">الدفعة</th><th className="p-2 text-right">الحالة</th><th className="p-2 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {studentsWithBatchNames.length === 0 ? (
                                    <tr><td colSpan={7} className="text-center py-8 text-gray-500">لم يتم إضافة أي طلاب بعد.</td></tr>
                                ) : (
                                    studentsWithBatchNames.map((student) => (
                                        <tr key={student.id} className={`border-b cursor-pointer ${selectedIds.includes(student.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} onClick={() => handleRowClick(student.id)} onDoubleClick={() => handleDoubleClickEdit(student)}>
                                            <td className="p-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, student.id)}><input type="checkbox" checked={selectedIds.includes(student.id)} readOnly /></td>
                                            <td className="p-2">{student.fullName}</td><td className="p-2">{student.nationalId}</td><td className="p-2">{student.phone}</td><td className="p-2">{student.batchName}</td>
                                            <td className="p-2"><span className={`px-2 py-1 text-xs rounded-full ${student.status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{student.status === 'Active' ? 'نشط' : 'موقف'}</span></td>
                                            <td className="p-2 text-center"><button onClick={(e) => { e.stopPropagation(); handleDeleteRow(student.id); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button></td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>

            {isFormOpen && ( /* Single Add/Edit Form */
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
                    <div className="p-4 rounded-xl shadow-2xl w-full max-w-2xl border bg-white/95" dir="rtl">
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-4">{editingStudent ? 'تعديل طالب' : 'إضافة طالب جديد'}</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-3 gap-y-2">
                                <input name="firstName" placeholder="الاسم الأول" value={formData.firstName} onChange={handleInputChange} className="p-1.5 text-sm border rounded" required />
                                <input name="secondName" placeholder="الاسم الثاني" value={formData.secondName} onChange={handleInputChange} className="p-1.5 text-sm border rounded" required />
                                <input name="familyName" placeholder="العائلة" value={formData.familyName} onChange={handleInputChange} className="p-1.5 text-sm border rounded" required />
                                <input name="nationalId" placeholder="الهوية" value={formData.nationalId} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                <input name="phone" placeholder="الهاتف" value={formData.phone} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                <input name="address" placeholder="العنوان" value={formData.address} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                <div>
                                    <label htmlFor="enrollmentDate" className="text-xs text-gray-600">تاريخ الإلتحاق</label>
                                    <input id="enrollmentDate" type="date" name="enrollmentDate" value={formData.enrollmentDate} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" />
                                </div>
                                <select name="batchId" value={formData.batchId} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white" required>
                                    <option value="">اختر الدفعة</option>
                                    {batches.map(batch => <option key={batch.id} value={batch.id}>{batch.sessionName}</option>)}
                                </select>
                                <select name="status" value={formData.status} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white" required>
                                    <option value="Active">نشط</option>
                                    <option value="Inactive">موقف</option>
                                </select>
                                <div className="md:col-span-3">
                                    <textarea name="bankAccounts" placeholder="الحسابات البنكية (افصل بينها بفاصلة)" value={formData.bankAccounts} onChange={handleInputChange} className="w-full p-1.5 border rounded text-sm" rows={2}></textarea>
                                </div>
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

            {isBulkAddOpen && <BulkAddModal batches={batches} onClose={() => setIsBulkAddOpen(false)} onBulkAdd={handleBulkAdd} />}
        </div>
    );
};


// --- The New Bulk Add Modal Component with Multiple Steps ---
const STUDENT_SYSTEM_FIELDS = [
    { key: 'firstName', label: 'الاسم الأول', required: true }, { key: 'secondName', label: 'الاسم الثاني', required: true },
    { key: 'familyName', label: 'العائلة', required: true }, { key: 'batchId', label: 'الدفعة', required: true },
    { key: 'nationalId', label: 'الهوية' }, { key: 'phone', label: 'الهاتف' }, { key: 'address', label: 'العنوان' },
    { key: 'enrollmentDate', label: 'تاريخ الإلتحاق' }, { key: 'bankAccounts', label: 'الحسابات البنكية' }, { key: 'status', label: 'الحالة' },
];

const BulkAddModal: React.FC<{ batches: BatchInfo[], onClose: () => void, onBulkAdd: (students: any[]) => void }> = ({ batches, onClose, onBulkAdd }) => {
    const [currentStep, setCurrentStep] = useState(1);
    const [csvData, setCsvData] = useState<CsvRow[]>([]);
    const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
    const [mapping, setMapping] = useState<{ [key: string]: string }>({});
    const [error, setError] = useState('');
    const [fileName, setFileName] = useState('');

    const handleFileParse = (file: File) => {
        if (!file || file.type !== 'text/csv') { setError('الرجاء رفع ملف CSV صالح.'); return; }
        setFileName(file.name); setError('');
        Papa.parse(file, {
            header: true, skipEmptyLines: true,
            complete: (result: ParseResult<CsvRow>) => {
                setCsvData(result.data);
                setCsvHeaders(result.meta.fields || []);
                const suggestedMapping: { [key: string]: string } = {};
                (result.meta.fields || []).forEach(header => {
                    const matchedField = STUDENT_SYSTEM_FIELDS.find(field => new RegExp(field.label, 'i').test(header));
                    if (matchedField) suggestedMapping[header] = matchedField.key;
                });
                setMapping(suggestedMapping);
                setCurrentStep(2);
            }
        });
    };

    const isMappingValid = useMemo(() => {
        const mappedSystemFields = Object.values(mapping);
        return STUDENT_SYSTEM_FIELDS.filter(f => f.required).every(f => mappedSystemFields.includes(f.key));
    }, [mapping]);

    const processedStudents = useMemo(() => {
        return csvData.map(row => {
            const student: any = { status: 'Active', customFields: {} };
            
            Object.keys(row).forEach(csvHeader => {
                const systemKey = mapping[csvHeader];
                const cellValue = row[csvHeader] || '';
                if (systemKey) {
                    if (systemKey === 'batchId') {
                        const batch = batches.find(b => b.sessionName?.toLowerCase() === cellValue.toLowerCase());
                        student[systemKey] = batch ? batch.id : '';
                    } else if (systemKey === 'status') {
                        student[systemKey] = cellValue.trim().toLowerCase() === 'نشط' ? 'Active' : 'Inactive';
                    } else {
                        student[systemKey] = cellValue;
                    }
                } else {
                    const sanitizedKey = csvHeader.replace(/[.#$[\]]/g, '_');
                    if (cellValue) student.customFields[sanitizedKey] = cellValue;
                }
            });

            student.fullName = `${student.firstName || ''} ${student.secondName || ''} ${student.familyName || ''}`.trim();
            const validationStatus = (student.fullName && student.batchId) ? 'صالح' : 'بيانات ناقصة';
            return { ...student, validationStatus };
        });
    }, [csvData, mapping, batches]);

    const handleSubmit = () => {
        const studentsToAdd = processedStudents.map(({ validationStatus, ...student }) => student);
        if (studentsToAdd.length === 0) { setError('الملف فارغ أو لا يمكن قراءته.'); return; }
        onBulkAdd(studentsToAdd);
    };
    
    const previewHeaders = useMemo(() => {
        const mappedKeys = Object.values(mapping).filter(key => key);
        return STUDENT_SYSTEM_FIELDS.filter(field => mappedKeys.includes(field.key));
    }, [mapping]);


    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50 p-4">
            <div className="p-4 rounded-xl shadow-2xl w-full max-w-4xl border bg-white/95" dir="rtl">
                <h2 className="text-lg font-bold text-theme-dark-primary mb-4">إضافة طلاب جماعية</h2>
                
                {currentStep === 1 && (
                    <div>
                        <p className="text-sm text-gray-600 mb-2">الخطوة ١: ارفع ملف CSV.</p>
                        <p className="text-xs text-gray-500 mb-3">
                            تأكد من أن الملف يحتوي على أعمدة للحقول الإلزامية وأن أسماء الدفعات تطابق تمامًا ما هو مسجل في النظام.
                        </p>
                        <label htmlFor="csv-upload" className="flex justify-center w-full h-32 px-4 transition bg-gray-50 border-2 border-gray-300 border-dashed rounded-md appearance-none cursor-pointer hover:border-delft-blue">
                            <span className="flex flex-col items-center justify-center text-center space-y-1">
                                <UploadIcon />
                                <span className="font-medium text-gray-600 text-sm">{fileName || 'اسحب الملف إلى هنا أو اضغط للاختيار'}</span>
                            </span>
                            <input id="csv-upload" type="file" accept=".csv" onChange={(e) => e.target.files && handleFileParse(e.target.files[0])} className="hidden" />
                        </label>
                    </div>
                )}

                {currentStep === 2 && (
                    <div>
                        <p className="text-sm text-gray-600 mb-3">الخطوة ٢: قم بمطابقة أعمدة الملف مع حقول النظام.</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 max-h-60 overflow-y-auto p-1 border rounded-md">
                            {csvHeaders.map(header => (
                                <div key={header} className="flex items-center gap-2">
                                    <label className="w-1/2 font-semibold text-gray-700 text-xs text-center truncate bg-gray-100 p-2 rounded">{header}</label>
                                    <select value={mapping[header] || ''} onChange={e => setMapping(prev => ({...prev, [header]: e.target.value}))} className="w-1/2 p-1.5 text-xs border rounded bg-white">
                                        <option value="">-- تجاهل (حقل مخصص) --</option>
                                        {STUDENT_SYSTEM_FIELDS.map(field => <option key={field.key} value={field.key}>{field.label}{field.required ? '*' : ''}</option>)}
                                    </select>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                
                {currentStep === 3 && (
                    <div>
                         <p className="text-sm text-gray-600 mb-3">الخطوة ٣: معاينة البيانات. سيتم إضافة جميع الصفوف من الملف.</p>
                         <div className="overflow-auto max-h-80 border rounded-lg">
                            <table className="min-w-full bg-white text-xs">
                                <thead className="bg-gray-100 sticky top-0">
                                    <tr>
                                        {previewHeaders.map(header => (
                                            <th key={header.key} className="p-1.5 text-right font-semibold">{header.label}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {processedStudents.map((student, index) => (
                                        <tr key={index} className="border-b">
                                            {previewHeaders.map(header => (
                                                <td key={header.key} className="p-1.5 align-top">
                                                    {header.key === 'batchId'
                                                        ? batches.find(b => b.id === student.batchId)?.sessionName || <span className="text-red-500">غير موجود</span>
                                                        : header.key === 'status'
                                                        ? student.status === 'Active' ? 'نشط' : 'موقف'
                                                        : student[header.key as keyof typeof student] || <span className="text-gray-400">--</span>
                                                    }
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                         </div>
                    </div>
                )}

                {error && <p className="text-red-500 text-xs text-center bg-red-100 p-2 rounded-md mt-3">{error}</p>}

                <div className="flex justify-between items-center pt-4 mt-4 border-t">
                    <div>
                        {currentStep > 1 && <button onClick={() => setCurrentStep(currentStep - 1)} className="px-5 py-1.5 text-sm border rounded-lg">رجوع</button>}
                    </div>
                    <div className="flex items-center space-x-2 space-x-reverse">
                         <button type="button" onClick={onClose} className="px-5 py-1.5 text-sm border rounded-lg">إلغاء</button>
                         {currentStep === 2 && <button onClick={() => setCurrentStep(3)} disabled={!isMappingValid} className="px-5 py-1.5 text-sm bg-delft-blue text-white rounded-lg disabled:bg-gray-400">{isMappingValid ? 'التالي' : 'الحقول الإلزامية (*)'}</button>}
                         {currentStep === 3 && <button onClick={handleSubmit} className="px-5 py-1.5 text-sm bg-theme-accent-green text-white rounded-lg" disabled={processedStudents.length === 0}>تأكيد وإضافة الكل</button>}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default StudentsContent;