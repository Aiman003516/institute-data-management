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
    limit
} from 'firebase/firestore';
import { findReference } from '../utils/firestoreHelpers';
import InfoModal from './common/InfoModal';
import SearchableSelect from './common/SearchableSelect';

const DeleteIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
const SearchIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>;
const AddInstallmentsIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>;


interface Batch { id: string; batchCode: string; sessionName: string; batchSymbol: string; startDate: string; description: string; courseCost: number; monthlyInstallment: number; finalInstallment: number; sessionDuration: string; branchId: string; creatorCollectorId?: string; createdBy?: string; createdAt?: any; }
interface BranchInfo { id:string; branchName: string; }

const initialFormData: Omit<Batch, 'id' | 'createdBy' | 'createdAt' | 'creatorCollectorId'> = {
    batchCode: '', sessionName: '', batchSymbol: '', startDate: '', description: '',
    courseCost: 0, monthlyInstallment: 0, finalInstallment: 0, sessionDuration: '', branchId: '',
};

const BatchesContent: React.FC = () => {
    // NEW: Get permissions from useAuth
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

    const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
    const [infoModalMessage, setInfoModalMessage] = useState('');

    // --- NEW: Create permission flags for easier access ---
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

        return () => { unsubscribeBranches(); unsubscribeBatches(); };
    }, [user, userProfile]);

    const batchesWithBranchNames = batches.map(batch => ({ ...batch, branchName: branches.find(b => b.id === batch.branchId)?.branchName || 'N/A' }));

    const filteredBatches = batchesWithBranchNames.filter(b => 
        b.sessionName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        b.batchCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        b.batchSymbol.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const checkReferencesAndDelete = async (ids: string[]) => {
        // NEW: Permission check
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

    const generateInstallmentsForBatch = async (batchId: string) => {
        // NEW: Permission check
        if (!canEdit) {
            setInfoModalMessage("You don't have permission to perform this action.");
            setIsInfoModalOpen(true);
            return;
        }
        // Placeholder for the actual logic
        alert(`Logic to generate installments for batch ${batchId} would run here.`);
    };
    
    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user?.email) return;
        
        // NEW: Permission checks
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
            finalInstallment: Number(formData.finalInstallment) || 0,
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
        // NEW: Permission check
        if (!canAdd) return;
        const today = new Date().toISOString().split('T')[0];
        setEditingBatch(null);
        setFormData({ ...initialFormData, batchCode: `BCH-${Date.now().toString().slice(-6)}`, startDate: today });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (batch: Batch) => {
        // NEW: Permission check
        if (!canEdit) return;
        setEditingBatch(batch);
        const { id, createdBy, createdAt, creatorCollectorId, ...editableData } = batch;
        setFormData(editableData);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        const processedValue = (name === 'courseCost' || name === 'monthlyInstallment' || name === 'finalInstallment') 
            ? value.replace(/[^0-9]/g, '') 
            : value;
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
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول الدفعات</h2>
                        {/* NEW: Conditional rendering for delete button */}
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
                        {/* NEW: Conditional rendering for add button */}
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
                                    <th className="p-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="p-2 text-right">اسم الدورة</th>
                                    <th className="p-2 text-right">تاريخ البداية</th>
                                    <th className="p-2 text-right">تكلفة الدورة</th>
                                    <th className="p-2 text-right">القسط الشهري</th>
                                    <th className="p-2 text-right">الفرع</th>
                                    {/* NEW: Conditionally render actions header */}
                                    {(canEdit || canDelete) && <th className="p-2 text-center">إجراءات</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {filteredBatches.map((batch) => (
                                    <tr 
                                        key={batch.id} 
                                        className={`border-b cursor-pointer ${selectedIds.includes(batch.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} 
                                        onClick={() => handleRowClick(batch.id)} 
                                        onDoubleClick={() => canEdit && handleDoubleClickEdit(batch)}
                                    >
                                        <td className="p-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, batch.id)}><input type="checkbox" checked={selectedIds.includes(batch.id)} readOnly /></td>
                                        <td className="p-2">{batch.sessionName}</td>
                                        <td className="p-2">{batch.startDate}</td>
                                        <td className="p-2">{batch.courseCost.toLocaleString()}</td>
                                        <td className="p-2">{batch.monthlyInstallment.toLocaleString()}</td>
                                        <td className="p-2">{batch.branchName}</td>
                                        {/* NEW: Conditionally render actions cell */}
                                        {(canEdit || canDelete) && (
                                            <td className="p-2 text-center space-x-1 space-x-reverse">
                                                {canEdit && (
                                                    <button onClick={(e) => { e.stopPropagation(); generateInstallmentsForBatch(batch.id); }} className="text-blue-500 hover:text-blue-700 p-1 rounded-full hover:bg-blue-100" title="إنشاء أقساط شهرية">
                                                        <AddInstallmentsIcon />
                                                    </button>
                                                )}
                                                {canDelete && (
                                                    <button onClick={(e) => { e.stopPropagation(); checkReferencesAndDelete([batch.id]); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف">
                                                        <DeleteIcon />
                                                    </button>
                                                )}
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
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-4">{editingBatch ? 'تعديل دفعة' : 'إضافة دفعة جديدة'}</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-2">
                                <input name="batchCode" placeholder="كود الدفعه" value={formData.batchCode} onChange={handleInputChange} className="p-1.5 text-sm border rounded" required />
                                <input name="batchSymbol" placeholder="رمز الدفعه" value={formData.batchSymbol} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                <div className="md:col-span-2">
                                    <input name="sessionName" placeholder="اسم الدورة" value={formData.sessionName} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required />
                                </div>
                                <div>
                                    <label htmlFor="startDate" className="text-xs text-gray-600">تاريخ بداية الدفعة</label>
                                    <input id="startDate" type="date" name="startDate" value={formData.startDate} onChange={e => setFormData(prev => ({...prev, startDate: e.target.value}))} className="w-full p-1.5 text-sm border rounded" />
                                </div>
                                <div>
                                    <label htmlFor="sessionDuration" className="text-xs text-gray-600">مدة الدورة</label>
                                    <input id="sessionDuration" name="sessionDuration" placeholder="مثال: 3 أشهر" value={formData.sessionDuration} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" />
                                </div>
                                <fieldset className="md:col-span-2 border p-2 rounded-lg">
                                    <legend className="text-xs font-semibold px-2">المعلومات المالية</legend>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                        <input type="text" name="courseCost" placeholder="تكلفة الدورة" value={formData.courseCost || ''} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                        <input type="text" name="monthlyInstallment" placeholder="القسط الشهري" value={formData.monthlyInstallment || ''} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                        <input type="text" name="finalInstallment" placeholder="القسط الأخير" value={formData.finalInstallment || ''} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                    </div>
                                </fieldset>
                                <div className="md:col-span-2">
                                    <SearchableSelect options={branches.map(b => ({ value: b.id, label: b.branchName }))} value={formData.branchId} onChange={value => handleSelectChange('branchId', value)} placeholder="اختر الفرع" />
                                </div>
                                <div className="md:col-span-2">
                                    <textarea name="description" placeholder="وصف الدفعه" value={formData.description} onChange={handleInputChange} className="w-full p-1.5 border rounded text-sm" rows={2}></textarea>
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
        </div>
    );
};
export default BatchesContent;