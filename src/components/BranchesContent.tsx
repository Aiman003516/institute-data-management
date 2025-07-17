// src/components/BranchesContent.tsx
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
    writeBatch
} from 'firebase/firestore';
import { findReference } from '../utils/firestoreHelpers';
import InfoModal from './common/InfoModal';

const DeleteIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
);

interface Branch {
    id: string;
    branchCode: string;
    branchName: string;
    city: string;
    address: string;
    createdBy?: string;
    createdAt?: any;
}

const initialFormData: Omit<Branch, 'id' | 'createdBy' | 'createdAt'> = {
    branchCode: '',
    branchName: '',
    city: '',
    address: '',
};

const BranchesContent: React.FC = () => {
    const { user, userProfile, permissions } = useAuth();
    const [branches, setBranches] = useState<Branch[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    
    const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
    const [infoModalMessage, setInfoModalMessage] = useState('');

    const canAdd = permissions?.branches?.add || false;
    const canEdit = permissions?.branches?.edit || false;
    const canDelete = permissions?.branches?.delete || false;

    useEffect(() => {
        if (!user || !userProfile) return;
        setIsDataLoading(true);

        let branchesQuery;
        if (userProfile.role === 'Admin') {
            branchesQuery = query(collection(db, 'branches'));
        } else {
            branchesQuery = query(collection(db, 'branches'), where("createdBy", "==", user.uid));
        }

        const unsubscribe = onSnapshot(branchesQuery, (querySnapshot) => {
            const branchesData = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Branch));
            setBranches(branchesData);
            setIsDataLoading(false);
        }, (error) => {
            console.error("Error fetching branches: ", error);
            setIsDataLoading(false);
        });
        return () => unsubscribe();
    }, [user, userProfile]);

    const checkReferencesAndDelete = async (ids: string[]) => {
        if (!canDelete) {
            setFormError("You don't have permission to delete branches.");
            return;
        }

        setIsLoading(true);
        const referenceChecks = [
            { collectionName: 'students', fieldName: 'branchId', label: 'الطلاب' },
            { collectionName: 'collectors', fieldName: 'branchId', label: 'المحصلين' },
            { collectionName: 'batches', fieldName: 'branchId', label: 'الدفعات' }
        ];

        for (const id of ids) {
            const referenceFoundIn = await findReference(referenceChecks, id);
            if (referenceFoundIn) {
                setInfoModalMessage(`لا يمكن حذف هذا الفرع لأنه مرتبط ببيانات في جدول ${referenceFoundIn}.`);
                setIsInfoModalOpen(true);
                setIsLoading(false);
                return; 
            }
        }

        const confirmMessage = `هل أنت متأكد من حذف ${ids.length} فرع (فروع)؟`;
        if (window.confirm(confirmMessage)) {
            try {
                const batch = writeBatch(db);
                ids.forEach(id => batch.delete(doc(db, 'branches', id)));
                await batch.commit();
                setSelectedIds(prev => prev.filter(id => !ids.includes(id)));
            } catch (error) {
                console.error("Error deleting documents: ", error);
                setFormError("فشل حذف الفروع.");
            }
        }
        setIsLoading(false);
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        if (editingBranch && !canEdit) {
            setFormError("You don't have permission to edit branches.");
            return;
        }
        if (!editingBranch && !canAdd) {
             setFormError("You don't have permission to add branches.");
            return;
        }

        setIsLoading(true);
        setFormError(null);
        try {
            if (editingBranch) {
                await updateDoc(doc(db, 'branches', editingBranch.id), { ...formData, lastModifiedAt: serverTimestamp() });
            } else {
                await addDoc(collection(db, 'branches'), { ...formData, createdBy: user.uid, createdAt: serverTimestamp() });
            }
            setIsFormOpen(false);
        } catch (error) {
            setFormError("فشل الحفظ. تحقق من أذونات قاعدة البيانات.");
        } finally {
            setIsLoading(false);
        }
    };

    const openAddNewModal = () => {
        if (!canAdd) return;

        setEditingBranch(null);
        setFormData({ ...initialFormData, branchCode: `BR-${Date.now().toString().slice(-6)}` });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (branch: Branch) => {
        if (!canEdit) return;

        setEditingBranch(branch);
        const { id, createdBy, createdAt, ...editableData } = branch;
        setFormData(editableData);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        let processedValue = value;

        if (name === 'branchName' || name === 'city') {
            processedValue = value.replace(/[0-9]/g, '');
        }

        setFormData(prev => ({ ...prev, [name]: processedValue }));
    };
    
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? branches.map(b => b.id) : []); };
    const isAllSelected = branches.length > 0 && selectedIds.length === branches.length;

    return (
        <div className="h-full" dir="rtl">
            <InfoModal isOpen={isInfoModalOpen} onClose={() => setIsInfoModalOpen(false)} title="عملية مرفوضة" message={infoModalMessage} />
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول الفروع</h2>
                        {canDelete && selectedIds.length > 0 && (
                            <button onClick={() => checkReferencesAndDelete(selectedIds)} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>
                                {`حذف (${selectedIds.length})`}
                            </button>
                        )}
                    </div>
                    {canAdd && (
                        <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue">إضافة فرع</button>
                    )}
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (
                        <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>
                    ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="px-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="px-2 text-right">كود الفرع</th>
                                    <th className="px-2 text-right">اسم الفرع</th>
                                    <th className="px-2 text-right">المدينة</th>
                                    <th className="px-2 text-right">العنوان</th>
                                    {canDelete && <th className="px-2 text-center">إجراءات</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {branches.length === 0 ? (
                                    <tr><td colSpan={canDelete ? 6 : 5} className="text-center py-8 text-gray-500">لم يتم إضافة أي فروع بعد.</td></tr>
                                ) : (
                                    branches.map((branch) => (
                                        <tr 
                                            key={branch.id} 
                                            className={`border-b cursor-pointer h-4 ${selectedIds.includes(branch.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} 
                                            onClick={() => handleRowClick(branch.id)} 
                                            onDoubleClick={() => canEdit && handleDoubleClickEdit(branch)}
                                        >
                                            <td className="px-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, branch.id)}><input type="checkbox" checked={selectedIds.includes(branch.id)} readOnly /></td>
                                            <td className="px-2">{branch.branchCode}</td>
                                            <td className="px-2">{branch.branchName}</td>
                                            <td className="px-2">{branch.city}</td>
                                            <td className="px-2">{branch.address}</td>
                                            {canDelete && (
                                                <td className="px-2 text-center">
                                                    <button onClick={(e) => { e.stopPropagation(); checkReferencesAndDelete([branch.id]); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف">
                                                        <DeleteIcon />
                                                    </button>
                                                </td>
                                            )}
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
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-3">{editingBranch ? 'تعديل فرع' : 'إضافة فرع جديد'}</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-px">
                            <div className="grid grid-cols-2 gap-x-4 gap-y-2 items-center">
                                <label htmlFor="branchCode" className="text-sm font-medium text-gray-700 text-right">كود الفرع:</label>
                                <input id="branchCode" name="branchCode" value={formData.branchCode} className="w-full px-2 py-1 text-sm border rounded-md bg-gray-100 cursor-not-allowed" required disabled />

                                <label htmlFor="branchName" className="text-sm font-medium text-gray-700 text-right">اسم الفرع:</label>
                                <input id="branchName" name="branchName" value={formData.branchName} onChange={handleInputChange} className="w-full px-2 py-1 text-sm border rounded-md" required />

                                <label htmlFor="city" className="text-sm font-medium text-gray-700 text-right">المدينة:</label>
                                <input id="city" name="city" value={formData.city} onChange={handleInputChange} className="w-full px-2 py-1 text-sm border rounded-md" />

                                <label htmlFor="address" className="text-sm font-medium text-gray-700 text-right">العنوان:</label>
                                <input id="address" name="address" value={formData.address} onChange={handleInputChange} className="w-full px-2 py-1 text-sm border rounded-md" />
                            </div>
                            {formError && <p className="col-span-2 text-red-500 text-xs text-center bg-red-100 p-2 rounded-md">{formError}</p>}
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
export default BranchesContent;