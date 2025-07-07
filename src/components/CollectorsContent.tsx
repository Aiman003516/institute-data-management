// src/components/CollectorsContent.tsx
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

interface Collector {
    id: string;
    collectorCode: string;
    collectorName: string;
    email: string;
    role: string;
    password?: string;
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

const initialFormData: Omit<Collector, 'id' | 'createdBy' | 'createdAt' | 'lastModifiedBy' | 'lastModifiedAt'> = {
    collectorCode: '',
    collectorName: '',
    email: '',
    role: '',
    password: '',
    branchId: '',
};

const CollectorsContent: React.FC = () => {
    const { user } = useAuth();
    const [collectors, setCollectors] = useState<Collector[]>([]);
    const [branches, setBranches] = useState<BranchInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingCollector, setEditingCollector] = useState<Collector | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);

    useEffect(() => {
        if (!user) return;
        const branchesQuery = query(collection(db, 'branches'), where("createdBy", "==", user.uid));
        const unsubscribe = onSnapshot(branchesQuery, (snapshot) => {
            const branchesData = snapshot.docs.map(doc => ({ id: doc.id, branchName: doc.data().branchName }));
            setBranches(branchesData);
        });
        return () => unsubscribe();
    }, [user]);

    useEffect(() => {
        if (!user) return;

        setIsDataLoading(true);
        const collectorsQuery = query(collection(db, 'collectors'), where("createdBy", "==", user.uid));
        const unsubscribe = onSnapshot(collectorsQuery, (snapshot) => {
            const collectorsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Collector));
            setCollectors(collectorsData);
            setIsDataLoading(false);
        }, (error) => {
            console.error("Error fetching collectors: ", error);
            setIsDataLoading(false);
        });

        return () => unsubscribe();
    }, [user]);

    const collectorsWithBranchNames = collectors.map(collector => {
        const branch = branches.find(b => b.id === collector.branchId);
        return { ...collector, branchName: branch?.branchName || 'N/A' };
    });

    const openAddNewModal = () => {
        setEditingCollector(null);
        setFormData({ ...initialFormData, collectorCode: `COL-${Date.now().toString().slice(-6)}` });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (collector: Collector) => {
        setEditingCollector(collector);
        const { id, createdBy, createdAt, lastModifiedBy, lastModifiedAt, password, ...editableData } = collector;
        setFormData({ ...editableData, password: '' });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDeleteSelected = async () => {
        if (selectedIds.length === 0 || !window.confirm(`هل أنت متأكد من حذف ${selectedIds.length} محصل؟`)) return;
        setIsLoading(true);
        try {
            for (const id of selectedIds) {
                await deleteDoc(doc(db, 'collectors', id));
            }
            setSelectedIds([]);
        } catch (error) { console.error("Error deleting collectors: ", error); }
        finally { setIsLoading(false); }
    };

    const handleDeleteRow = async (collectorId: string) => {
        if (!window.confirm(`هل أنت متأكد من حذف هذا المحصل؟`)) return;
        try {
            await deleteDoc(doc(db, 'collectors', collectorId));
        } catch (error) { console.error("Error deleting collector: ", error); }
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        setIsLoading(true);
        setFormError(null);

        try {
            let dataToSave: any = { ...formData };
            if (!formData.password) {
                delete dataToSave.password;
            }

            if (editingCollector) {
                await updateDoc(doc(db, 'collectors', editingCollector.id), {
                    ...dataToSave,
                    lastModifiedBy: user.uid,
                    lastModifiedAt: serverTimestamp(),
                });
            } else {
                await addDoc(collection(db, 'collectors'), {
                    ...dataToSave,
                    createdBy: user.uid,
                    createdAt: serverTimestamp(),
                });
            }
            setIsFormOpen(false);
        } catch (error) {
            setFormError("فشل الحفظ. تحقق من أذونات قاعدة البيانات.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? collectors.map(b => b.id) : []); };
    const isAllSelected = collectors.length > 0 && selectedIds.length === collectors.length;

    return (
        <div className="h-full" dir="rtl">
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول المحصلين</h2>
                        {selectedIds.length > 0 && (
                            <div className="relative">
                                <button onClick={handleDeleteSelected} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold">
                                    {`حذف (${selectedIds.length})`}
                                </button>
                            </div>
                        )}
                    </div>
                    <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue">إضافة محصل</button>
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (
                        <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>
                    ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="p-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="p-2 text-right">كود المحصل</th>
                                    <th className="p-2 text-right">اسم المحصل</th>
                                    <th className="p-2 text-right">البريد الإلكتروني</th>
                                    <th className="p-2 text-right">الدور</th>
                                    <th className="p-2 text-right">الفرع</th>
                                    <th className="p-2 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {collectorsWithBranchNames.length === 0 ? (
                                    <tr><td colSpan={7} className="text-center py-8 text-gray-500">لم يتم إضافة أي محصلين بعد.</td></tr>
                                ) : (
                                    collectorsWithBranchNames.map((collector) => (
                                        <tr key={collector.id} className={`border-b cursor-pointer ${selectedIds.includes(collector.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} onClick={() => handleRowClick(collector.id)} onDoubleClick={() => handleDoubleClickEdit(collector)}>
                                            <td className="p-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, collector.id)}><input type="checkbox" checked={selectedIds.includes(collector.id)} readOnly /></td>
                                            <td className="p-2">{collector.collectorCode}</td>
                                            <td className="p-2">{collector.collectorName}</td>
                                            <td className="p-2">{collector.email}</td>
                                            <td className="p-2">{collector.role}</td>
                                            <td className="p-2">{collector.branchName}</td>
                                            <td className="p-2 text-center">
                                                <button onClick={(e) => { e.stopPropagation(); handleDeleteRow(collector.id); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف"><DeleteIcon /></button>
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
                    <div className="p-4 rounded-xl shadow-2xl w-full max-w-lg border bg-white/95" dir="rtl">
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-4">{editingCollector ? 'تعديل محصل' : 'إضافة محصل جديد'}</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-2">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <input name="collectorCode" placeholder="كود المحصل" value={formData.collectorCode} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required />
                                <input name="collectorName" placeholder="اسم المحصل" value={formData.collectorName} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required />
                                <div className="md:col-span-2">
                                    <input name="email" type="email" placeholder="البريد الإلكتروني" value={formData.email} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required />
                                </div>
                                <input type="password" name="password" placeholder={editingCollector ? "كلمة المرور (اتركه فارغاً)" : "كلمة المرور"} value={formData.password || ''} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required={!editingCollector} />
                                <select name="role" value={formData.role} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white" required>
                                    <option value="">اختر الدور</option>
                                    <option value="Admin">مدير</option>
                                    <option value="Collector">محصل</option>
                                    <option value="Viewer">مشاهد</option>
                                </select>
                                <div className="md:col-span-2">
                                    <select name="branchId" value={formData.branchId} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white" required>
                                        <option value="">اختر الفرع</option>
                                        {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.branchName}</option>)}
                                    </select>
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

export default CollectorsContent;