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
    deleteDoc,
    doc,
    serverTimestamp
} from 'firebase/firestore';

const DeleteIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
);

interface Batch {
    id: string;
    batchCode: string;
    sessionName: string;
    batchSymbol: string;
    startDate: string;
    description: string;
    courseCost: number;
    monthlyInstallment: number;
    finalInstallment: number;
    sessionDuration: string;
    branchId: string;
    createdBy?: string;
    createdAt?: any;
    lastModifiedBy?: string;
    lastModifiedAt?: any;
}

interface BranchInfo {
    id: string;
    branchName: string;
}

const initialFormData: Omit<Batch, 'id' | 'createdBy' | 'createdAt' | 'lastModifiedBy' | 'lastModifiedAt'> = {
    batchCode: '',
    sessionName: '',
    batchSymbol: '',
    startDate: '',
    description: '',
    courseCost: 0,
    monthlyInstallment: 0,
    finalInstallment: 0,
    sessionDuration: '',
    branchId: '',
};

const BatchesContent: React.FC = () => {
    const { user } = useAuth();
    const [batches, setBatches] = useState<Batch[]>([]);
    const [branches, setBranches] = useState<BranchInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);

    useEffect(() => {
        if (!user) {
            setBranches([]);
            setBatches([]);
            return;
        }

        const branchesQuery = query(collection(db, 'branches'), where("createdBy", "==", user.uid));
        const unsubscribeBranches = onSnapshot(branchesQuery, (snapshot) => {
            const branchesData = snapshot.docs.map(doc => ({ id: doc.id, branchName: doc.data().branchName }));
            setBranches(branchesData);
        });

        setIsDataLoading(true);
        const batchesQuery = query(collection(db, 'batches'), where("createdBy", "==", user.uid));
        const unsubscribeBatches = onSnapshot(batchesQuery, (snapshot) => {
            const batchesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Batch));
            setBatches(batchesData);
            setIsDataLoading(false);
        }, (error) => {
            console.error("Error fetching batches: ", error);
            setIsDataLoading(false);
        });

        return () => {
            unsubscribeBranches();
            unsubscribeBatches();
        };
    }, [user]);

    const batchesWithBranchNames = batches.map(batch => {
        const branch = branches.find(b => b.id === batch.branchId);
        return { ...batch, branchName: branch?.branchName || 'N/A' };
    });

    const openAddNewModal = () => {
        setEditingBatch(null);
        setFormData({ ...initialFormData, batchCode: `BCH-${Date.now().toString().slice(-6)}` });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (batch: Batch) => {
        setEditingBatch(batch);
        const { id, createdBy, createdAt, lastModifiedBy, lastModifiedAt, ...editableData } = batch;
        setFormData(editableData);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDeleteSelected = async () => {
        if (selectedIds.length === 0 || !window.confirm(`هل أنت متأكد من حذف ${selectedIds.length} دفعة؟`)) return;
        setIsLoading(true);
        try {
            for (const id of selectedIds) { await deleteDoc(doc(db, 'batches', id)); }
            setSelectedIds([]);
        } catch (error) { console.error("Error deleting batches: ", error); }
        finally { setIsLoading(false); }
    };

    const handleDeleteRow = async (batchId: string) => {
        if (!window.confirm(`هل أنت متأكد من حذف هذه الدفعة؟`)) return;
        try { await deleteDoc(doc(db, 'batches', batchId)); }
        catch (error) { console.error("Error deleting batch: ", error); }
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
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
                await updateDoc(doc(db, 'batches', editingBatch.id), {
                    ...dataToSave, lastModifiedBy: user.uid, lastModifiedAt: serverTimestamp(),
                });
            } else {
                await addDoc(collection(db, 'batches'), {
                    ...dataToSave, createdBy: user.uid, createdAt: serverTimestamp(),
                });
            }
            setIsFormOpen(false);
        } catch (error) { setFormError("فشل الحفظ. تحقق من أذونات قاعدة البيانات."); }
        finally { setIsLoading(false); }
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? batches.map(b => b.id) : []); };
    const isAllSelected = batches.length > 0 && selectedIds.length === batches.length;

    return (
        <div className="h-full" dir="rtl">
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول الدفعات</h2>
                        {selectedIds.length > 0 && (
                            <div className="relative">
                                <button onClick={handleDeleteSelected} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold">
                                    {`حذف (${selectedIds.length})`}
                                </button>
                            </div>
                        )}
                    </div>
                    <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue">إضافة دفعة</button>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (
                        <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>
                    ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="p-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="p-2 text-right">كود الدفعة</th>
                                    <th className="p-2 text-right">اسم الدورة</th>
                                    <th className="p-2 text-right">رمز الدفعة</th>
                                    <th className="p-2 text-right">تاريخ البداية</th>
                                    <th className="p-2 text-right">تكلفة الدورة</th>
                                    <th className="p-2 text-right">القسط الشهري</th>
                                    <th className="p-2 text-right">القسط الأخير</th>
                                    <th className="p-2 text-right">الفرع</th>
                                    <th className="p-2 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {batchesWithBranchNames.length === 0 ? (
                                    <tr><td colSpan={10} className="text-center py-8 text-gray-500">لم يتم إضافة أي دفعات بعد.</td></tr>
                                ) : (
                                    batchesWithBranchNames.map((batch) => (
                                        <tr key={batch.id} className={`border-b cursor-pointer ${selectedIds.includes(batch.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} onClick={() => handleRowClick(batch.id)} onDoubleClick={() => handleDoubleClickEdit(batch)}>
                                            <td className="p-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, batch.id)}><input type="checkbox" checked={selectedIds.includes(batch.id)} readOnly /></td>
                                            <td className="p-2">{batch.batchCode}</td>
                                            <td className="p-2">{batch.sessionName}</td>
                                            <td className="p-2">{batch.batchSymbol}</td>
                                            <td className="p-2">{batch.startDate}</td>
                                            <td className="p-2">{batch.courseCost}</td>
                                            <td className="p-2">{batch.monthlyInstallment}</td>
                                            <td className="p-2">{batch.finalInstallment}</td>
                                            <td className="p-2">{batch.branchName}</td>
                                            <td className="p-2 text-center">
                                                <button onClick={(e) => { e.stopPropagation(); handleDeleteRow(batch.id); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button>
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
                                    <input id="startDate" type="date" name="startDate" value={formData.startDate} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" />
                                </div>
                                <div>
                                    <label htmlFor="sessionDuration" className="text-xs text-gray-600">مدة الدورة</label>
                                    <input id="sessionDuration" name="sessionDuration" placeholder="مثال: 3 أشهر" value={formData.sessionDuration} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" />
                                </div>

                                <fieldset className="md:col-span-2 border p-2 rounded-lg">
                                    <legend className="text-xs font-semibold px-2">المعلومات المالية</legend>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                        <input type="number" name="courseCost" placeholder="تكلفة الدورة" value={formData.courseCost || ''} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                        <input type="number" name="monthlyInstallment" placeholder="القسط الشهري" value={formData.monthlyInstallment || ''} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                        <input type="number" name="finalInstallment" placeholder="القسط الأخير" value={formData.finalInstallment || ''} onChange={handleInputChange} className="p-1.5 text-sm border rounded" />
                                    </div>
                                </fieldset>
                                
                                <div className="md:col-span-2">
                                    <select name="branchId" value={formData.branchId} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white" required>
                                        <option value="">اختر الفرع</option>
                                        {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.branchName}</option>)}
                                    </select>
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