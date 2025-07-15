// src/components/BatchesContent.tsx
import React, { useState, useEffect } from 'react';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import {
    collection,
    query,
    where,
    onSnapshot,
    addDoc,
    updateDoc,
    doc,
    serverTimestamp,
    writeBatch,
    getDocs,
    limit,
    getDoc // Added getDoc for fetching system settings
} from 'firebase/firestore';
import { findReference } from '../utils/firestoreHelpers';
import InfoModal from './common/InfoModal';
import SearchableSelect from './common/SearchableSelect';

const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
const SearchIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>;

interface Batch { id: string; batchCode: string; sessionName: string; batchSymbol: string; startDate: string; description: string; courseCost: number; monthlyInstallment: number; finalInstallment: number; sessionDuration: string; branchId: string; creatorCollectorId?: string; createdBy?: string; createdAt?: any; }
interface BranchInfo { id:string; branchName: string; }

const initialFormData: Omit<Batch, 'id' | 'createdBy' | 'createdAt' | 'creatorCollectorId'> = {
    batchCode: '', sessionName: '', batchSymbol: '', startDate: '', description: '',
    courseCost: 0, monthlyInstallment: 0, finalInstallment: 0, sessionDuration: '', branchId: '',
};

const BatchesContent: React.FC = () => {
    const { user, userProfile, permissions } = useAuth();
    const [batches, setBatches] = useState<Batch[]>([]);
    const [branches, setBranches] = useState<BranchInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [defaultMonthlyInstallment, setDefaultMonthlyInstallment] = useState<number>(0); // New state for default installment

    const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
    const [infoModalMessage, setInfoModalMessage] = useState('');

    const canAdd = permissions?.batches?.add || false;
    const canEdit = permissions?.batches?.edit || false;
    const canDelete = permissions?.batches?.delete || false;

    useEffect(() => {
        if (!user || !userProfile) return;
        
        const branchesQuery = query(collection(db, 'branches'));
        const unsubscribeBranches = onSnapshot(branchesQuery, (snapshot) => { setBranches(snapshot.docs.map(doc => ({ id: doc.id, branchName: doc.data().branchName }))); });

        let batchesQuery;
        if (userProfile.role === 'Admin') {
            batchesQuery = query(collection(db, 'batches'));
        } else {
            batchesQuery = query(collection(db, 'batches'), where("createdBy", "==", user.uid));
        }

        const unsubscribeBatches = onSnapshot(batchesQuery, (snapshot) => { 
            setBatches(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Batch))); 
            setIsDataLoading(false); 
        });

        // Fetch monthly installment from settings
        const fetchMonthlyInstallmentSetting = async () => {
            try {
                const settingsDoc = await getDoc(doc(db, 'settings', 'system'));
                if (settingsDoc.exists() && settingsDoc.data().monthlyDebit) {
                    setDefaultMonthlyInstallment(settingsDoc.data().monthlyDebit);
                } else {
                    setDefaultMonthlyInstallment(0); // Fallback if not found
                }
            } catch (error) {
                console.error("Error fetching monthly installment setting:", error);
                setDefaultMonthlyInstallment(0);
            }
        };

        fetchMonthlyInstallmentSetting();


        return () => { unsubscribeBranches(); unsubscribeBatches(); };
    }, [user, userProfile]);

    // Effect to calculate finalInstallment dynamically
    useEffect(() => {
        const calculateFinalInstallment = () => {
            const courseCost = Number(formData.courseCost) || 0;
            const monthlyInstallment = Number(formData.monthlyInstallment) || 0;
            const sessionDurationMonths = Number(formData.sessionDuration) || 0;

            if (courseCost > 0 && monthlyInstallment > 0 && sessionDurationMonths > 1) {
                const totalInstallmentsExcludingLast = monthlyInstallment * (sessionDurationMonths - 1);
                const calculatedFinalInstallment = courseCost - totalInstallmentsExcludingLast;
                setFormData(prev => ({ ...prev, finalInstallment: Math.max(0, calculatedFinalInstallment) }));
            } else if (sessionDurationMonths === 1) {
                setFormData(prev => ({ ...prev, finalInstallment: courseCost }));
            } else {
                setFormData(prev => ({ ...prev, finalInstallment: 0 }));
            }
        };

        // Only calculate if the form is open
        if (isFormOpen) {
            calculateFinalInstallment();
        }
    }, [formData.courseCost, formData.monthlyInstallment, formData.sessionDuration, isFormOpen]);


    const batchesWithBranchNames = batches.map(batch => ({ ...batch, branchName: branches.find(b => b.id === batch.branchId)?.branchName || 'N/A' }));

    const filteredBatches = batchesWithBranchNames.filter(b => 
        b.sessionName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        b.batchCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        b.batchSymbol.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const checkReferencesAndDelete = async (ids: string[]) => {
        if (!canDelete) {
            setFormError("You don't have permission to delete batches.");
            return;
        }
        setIsLoading(true);
        const referenceChecks = [{ collectionName: 'students', fieldName: 'batchId', label: 'الطلاب' }];

        for (const id of ids) {
            const referenceFoundIn = await findReference(referenceChecks, id);
            if (referenceFoundIn) {
                setInfoModalMessage(`لا يمكن حذف هذه الدفعة لأنها مرتبطة ببيانات في جدول ${referenceFoundIn}.`);
                setIsInfoModalOpen(true);
                setIsLoading(false);
                return;
            }
        }

        const confirmMessage = `هل أنت متأكد من حذف ${ids.length} دفعة (دفعات)؟`;
        if (window.confirm(confirmMessage)) {
            try {
                const batch = writeBatch(db);
                ids.forEach(id => batch.delete(doc(db, 'batches', id)));
                await batch.commit();
                setSelectedIds(prev => prev.filter(id => !ids.includes(id)));
            } catch (error) {
                console.error("Error deleting documents: ", error);
            }
        }
        setIsLoading(false);
    };
    
    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user?.email) return;
        
        if (editingBatch && !canEdit) {
            setFormError("You don't have permission to edit batches.");
            return;
        }
        if (!editingBatch && !canAdd) {
            setFormError("You don't have permission to add batches.");
            return;
        }
        
        setIsLoading(true);
        setFormError(null);
        
        const dataToSave = {
            ...formData,
            courseCost: Number(formData.courseCost) || 0,
            monthlyInstallment: Number(formData.monthlyInstallment) || 0,
            finalInstallment: Number(formData.finalInstallment) || 0, // Ensure it's a number
            sessionDuration: String(formData.sessionDuration) || '', // Ensure it's a string (months)
        };

        try {
            if (editingBatch) {
                await updateDoc(doc(db, 'batches', editingBatch.id), { ...dataToSave, lastModifiedAt: serverTimestamp() });
            } else {
                const collectorsQuery = query(collection(db, 'collectors'), where("email", "==", user.email), limit(1));
                const collectorSnapshot = await getDocs(collectorsQuery);
                
                let creatorCollectorId: string | undefined = undefined;
                if (!collectorSnapshot.empty) {
                    creatorCollectorId = collectorSnapshot.docs[0].id;
                }

                await addDoc(collection(db, 'batches'), { 
                    ...dataToSave, 
                    createdBy: user.uid, 
                    creatorCollectorId: creatorCollectorId,
                    createdAt: serverTimestamp() 
                });
            }
            setIsFormOpen(false);
        } catch (error) { 
            console.error("Error saving batch:", error);
            setFormError("فشل الحفظ. تحقق من أذونات قاعدة البيانات."); 
        }
        finally { setIsLoading(false); }
    };

    const openAddNewModal = () => {
        if (!canAdd) return;
        const today = new Date().toISOString().split('T')[0];
        setEditingBatch(null);
        // Set monthlyInstallment from defaultMonthlyInstallment here
        setFormData({ ...initialFormData, batchCode: `BCH-${Date.now().toString().slice(-6)}`, startDate: today, monthlyInstallment: defaultMonthlyInstallment });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (batch: Batch) => {
        if (!canEdit) return;
        setEditingBatch(batch);
        const { id, createdBy, createdAt, creatorCollectorId, ...editableData } = batch;
        setFormData(editableData);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        let processedValue = value;

        if (['courseCost', 'sessionDuration', 'monthlyInstallment', 'finalInstallment'].includes(name)) {
            processedValue = value.replace(/[^0-9.]/g, ''); 
        } else if (name === 'sessionName') {
            processedValue = value.replace(/[0-9]/g, '');
        }

        setFormData(prev => ({ ...prev, [name]: processedValue }));
    };
    
    const handleSelectChange = (name: string, value: string) => {
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? batches.map(b => b.id) : []); };
    const isAllSelected = batches.length > 0 && selectedIds.length === batches.length;

    return (
        <div className="h-full" dir="rtl">
            <InfoModal isOpen={isInfoModalOpen} onClose={() => setIsInfoModalOpen(false)} title="عملية مرفوضة" message={infoModalMessage} />
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">شاشة الدفعات</h2>
                        {canDelete && selectedIds.length > 0 && (
                            <button onClick={() => checkReferencesAndDelete(selectedIds)} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>
                                {`حذف (${selectedIds.length})`}
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-x-4">
                         <div className="relative">
                           <span className="absolute inset-y-0 left-0 flex items-center pl-3"><SearchIcon /></span>
                           <input type="text" placeholder="بحث بالاسم, الكود, الرمز..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full pl-10 pr-4 py-1.5 border rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-delft-blue" />
                        </div>
                        {canAdd && (
                            <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue whitespace-nowrap">إضافة دفعة</button>
                        )}
                    </div>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? ( <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div> ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="px-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="px-2 text-right">اسم الدورة</th>
                                    <th className="px-2 text-right">تاريخ البداية</th>
                                    <th className="px-2 text-right">تكلفة الدورة</th>
                                    <th className="px-2 text-right">القسط الشهري</th>
                                    <th className="px-2 text-right">القسط الأخير</th>
                                    <th className="px-2 text-right">المدة (بالأشهر)</th>
                                    <th className="px-2 text-right">الفرع</th>
                                    {canDelete && <th className="px-2 text-center">إجراءات</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {filteredBatches.map((batch) => (
                                    <tr 
                                        key={batch.id} 
                                        className={`border-b cursor-pointer h-4 ${selectedIds.includes(batch.id) ? 'bg-blue-100' : 'hover:bg-50'}`} 
                                        onClick={() => handleRowClick(batch.id)} 
                                        onDoubleClick={() => canEdit && handleDoubleClickEdit(batch)}
                                    >
                                        <td className="px-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, batch.id)}><input type="checkbox" checked={selectedIds.includes(batch.id)} readOnly /></td>
                                        <td className="px-2">{batch.sessionName}</td>
                                        <td className="px-2">{batch.startDate}</td>
                                        <td className="px-2">{batch.courseCost.toLocaleString()}</td>
                                        <td className="px-2">{batch.monthlyInstallment.toLocaleString()}</td>
                                        <td className="px-2">{batch.finalInstallment.toLocaleString()}</td>
                                        <td className="px-2">{batch.sessionDuration}</td>
                                        <td className="px-2">{batch.branchName}</td>
                                        {canDelete && (
                                            <td className="px-2 text-center space-x-1 space-x-reverse">
                                                <button onClick={(e) => { e.stopPropagation(); checkReferencesAndDelete([batch.id]); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف">
                                                    <DeleteIcon />
                                                </button>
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
                    <div className="p-4 rounded-lg shadow-2xl w-full max-w-4xl bg-white border" dir="rtl">
                        <h2 className="text-xl font-bold text-center text-slate-800 mb-3">
                            {editingBatch ? `تعديل دفعة: ${editingBatch.sessionName}`: 'إضافة دفعة جديدة'}
                        </h2>
                        <form onSubmit={handleFormSubmit}>
                            <div className="space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
                                    <div className="flex flex-col gap-y-2">
                                        <div className="flex items-center gap-x-3"><label className="w-32 text-right font-semibold text-gray-600">كود الدفعه:</label><input name="batchCode" value={formData.batchCode} className="flex-1 px-3 py-1.5 text-sm border bg-gray-200 rounded-md cursor-not-allowed" required disabled /></div>
                                        <div className="flex items-center gap-x-3"><label className="w-32 text-right font-semibold text-gray-600">اسم الدورة:</label><input name="sessionName" value={formData.sessionName} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" required /></div>
                                        <div className="flex items-center gap-x-3"><label className="w-32 text-right font-semibold text-gray-600">تاريخ بداية الدورة:</label><input type="date" name="startDate" value={formData.startDate} onChange={e => setFormData(prev => ({...prev, startDate: e.target.value}))} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" /></div>
                                    </div>
                                    <div className="flex flex-col gap-y-2">
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">رمز الدفعه:</label><input name="batchSymbol" value={formData.batchSymbol} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" /></div>
                                        <div className="flex items-center gap-x-3"><label className="w-24 text-right font-semibold text-gray-600">المدة بالاشهر:</label><input name="sessionDuration" value={formData.sessionDuration} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" /></div>
                                    </div>
                                    <div className="flex flex-col gap-y-2">
                                        <div className="flex items-center gap-x-3">
                                            <label className="w-32 text-right font-semibold text-gray-600">تكلفة الدورة:</label>
                                            <input type="text" name="courseCost" value={formData.courseCost === 0 ? '' : formData.courseCost} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border bg-gray-100 rounded-md" />
                                        </div>
                                        <div className="flex items-center gap-x-3">
                                            <label className="w-32 text-right font-semibold text-gray-600">القسط الشهري:</label>
                                            <input type="text" name="monthlyInstallment" value={formData.monthlyInstallment === 0 ? '' : formData.monthlyInstallment.toLocaleString()} className="flex-1 px-3 py-1.5 text-sm border bg-gray-200 rounded-md cursor-not-allowed font-semibold text-blue-700" readOnly />
                                        </div>
                                        <div className="flex items-center gap-x-3">
                                            <label className="w-32 text-right font-semibold text-gray-600">القسط الأخير:</label>
                                            <input type="text" name="finalInstallment" value={formData.finalInstallment === 0 ? '' : formData.finalInstallment.toLocaleString()} className="flex-1 px-3 py-1.5 text-sm border bg-gray-200 rounded-md cursor-not-allowed font-semibold text-green-700" readOnly />
                                        </div>
                                    </div>
                                    <div></div>
                                </div>
                                <div className="space-y-2 pt-2">
                                    <div className="flex items-center gap-x-3"><label className="w-32 text-right font-semibold text-gray-600">الفرع:</label><div className="flex-1"><SearchableSelect options={branches.map(b => ({ value: b.id, label: b.branchName }))} value={formData.branchId} onChange={value => handleSelectChange('branchId', value)} placeholder="اختر الفرع" /></div></div>
                                    <div className="flex items-center gap-x-3"><label className="w-32 text-right font-semibold text-gray-600">وصف الدورة:</label><textarea name="description" value={formData.description} onChange={handleInputChange} className="flex-1 px-3 py-1.5 border bg-gray-100 text-sm rounded-md" rows={2}></textarea></div>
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
export default BatchesContent;