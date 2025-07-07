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
    deleteDoc,
    doc,
    serverTimestamp
} from 'firebase/firestore';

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
    lastModifiedBy?: string;
    lastModifiedAt?: any;
}

const initialFormData: Omit<Branch, 'id' | 'createdBy' | 'createdAt' | 'lastModifiedBy' | 'lastModifiedAt'> = {
    branchCode: '',
    branchName: '',
    city: '',
    address: '',
};

const BranchesContent: React.FC = () => {
    const { user } = useAuth();
    const [branches, setBranches] = useState<Branch[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    useEffect(() => {
        if (!user) return;

        setIsDataLoading(true);
        const branchesCollectionRef = collection(db, 'branches');
        const q = query(branchesCollectionRef, where("createdBy", "==", user.uid));

        const unsubscribe = onSnapshot(q, (querySnapshot) => {
            const branchesData: Branch[] = [];
            querySnapshot.forEach((doc) => {
                branchesData.push({ id: doc.id, ...doc.data() } as Branch);
            });
            setBranches(branchesData);
            setIsDataLoading(false);
        }, (error) => {
            console.error("Error fetching branches: ", error);
            setIsDataLoading(false);
        });

        return () => unsubscribe();
    }, [user]);

    const openAddNewModal = () => {
        setEditingBranch(null);
        setFormData({
            ...initialFormData,
            branchCode: `BR-${Date.now().toString().slice(-6)}`
        });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (branch: Branch) => {
        setEditingBranch(branch);
        const { id, createdBy, createdAt, lastModifiedBy, lastModifiedAt, ...editableData } = branch;
        setFormData(editableData);
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDeleteSelected = async () => {
        if (selectedIds.length === 0 || !window.confirm(`هل أنت متأكد من حذف ${selectedIds.length} فرع (فروع)؟`)) return;
        setIsLoading(true);
        try {
            for (const id of selectedIds) {
                await deleteDoc(doc(db, 'branches', id));
            }
            setSelectedIds([]);
        } catch (error) {
            console.error("Error deleting documents: ", error);
        } finally {
            setIsLoading(false);
        }
    };

    const handleDeleteRow = async (branchId: string) => {
        if (window.confirm(`هل أنت متأكد من حذف هذا الفرع؟`)) {
            try {
                await deleteDoc(doc(db, 'branches', branchId));
            } catch (error) {
                console.error("Error deleting document: ", error);
            }
        }
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        setIsLoading(true);
        setFormError(null);

        try {
            if (editingBranch) {
                const branchDocRef = doc(db, 'branches', editingBranch.id);
                await updateDoc(branchDocRef, {
                    ...formData,
                    lastModifiedBy: user.uid,
                    lastModifiedAt: serverTimestamp(),
                });
            } else {
                await addDoc(collection(db, 'branches'), {
                    ...formData,
                    createdBy: user.uid,
                    createdAt: serverTimestamp(),
                });
            }
            setIsFormOpen(false);
        } catch (error: any) {
            console.error("Error saving branch: ", error);
            setFormError("فشل الحفظ. قد تكون المشكلة في أذونات قاعدة البيانات.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? branches.map(b => b.id) : []); };
    const isAllSelected = branches.length > 0 && selectedIds.length === branches.length;

    return (
        <div className="h-full" dir="rtl">
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول الفروع</h2>
                        {selectedIds.length > 0 && (
                            <div className="relative">
                                <button onClick={handleDeleteSelected} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold">
                                    {`حذف (${selectedIds.length})`}
                                </button>
                            </div>
                        )}
                    </div>
                    <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue">إضافة فرع</button>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (
                        <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>
                    ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="p-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="p-2 text-right">كود الفرع</th>
                                    <th className="p-2 text-right">اسم الفرع</th>
                                    <th className="p-2 text-right">المدينة</th>
                                    <th className="p-2 text-right">العنوان</th>
                                    <th className="p-2 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {branches.length === 0 ? (
                                    <tr><td colSpan={6} className="text-center py-8 text-gray-500">لم يتم إضافة أي فروع بعد.</td></tr>
                                ) : (
                                    branches.map((branch) => (
                                        <tr key={branch.id} className={`border-b cursor-pointer ${selectedIds.includes(branch.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} onClick={() => handleRowClick(branch.id)} onDoubleClick={() => handleDoubleClickEdit(branch)}>
                                            <td className="p-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, branch.id)}><input type="checkbox" checked={selectedIds.includes(branch.id)} readOnly /></td>
                                            <td className="p-2">{branch.branchCode}</td>
                                            <td className="p-2">{branch.branchName}</td>
                                            <td className="p-2">{branch.city}</td>
                                            <td className="p-2">{branch.address}</td>
                                            <td className="p-2 text-center">
                                                <button onClick={(e) => { e.stopPropagation(); handleDeleteRow(branch.id); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button>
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
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-4">{editingBranch ? 'تعديل فرع' : 'إضافة فرع جديد'}</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-2">
                            <input name="branchCode" placeholder="كود الفرع" value={formData.branchCode} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required />
                            <input name="branchName" placeholder="اسم الفرع" value={formData.branchName} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required />
                            <input name="city" placeholder="المدينة" value={formData.city} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" />
                            <input name="address" placeholder="العنوان" value={formData.address} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" />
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
export default BranchesContent;