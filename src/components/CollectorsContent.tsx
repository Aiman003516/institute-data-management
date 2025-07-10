// src/components/CollectorsContent.tsx
import React, { useState, useEffect } from 'react';
import { db, functions } from '../firebase'; // Make sure 'functions' is exported from your firebase.ts
import { httpsCallable } from 'firebase/functions';
import { useAuth } from '../context/AuthContext';
import {
    collection,
    query,
    where,
    onSnapshot,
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
}

interface BranchInfo {
    id: string;
    branchName: string;
}

const initialFormData: Omit<Collector, 'id' | 'createdBy' | 'createdAt'> = {
    collectorCode: '',
    collectorName: '',
    email: '',
    role: '',
    password: '',
    branchId: '',
};

const CollectorsContent: React.FC = () => {
    // NEW: Get permissions from useAuth
    const { user, permissions } = useAuth();
    const [collectors, setCollectors] = useState<Collector[]>([]);
    const [branches, setBranches] = useState<BranchInfo[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingCollector, setEditingCollector] = useState<Collector | null>(null);
    const [formData, setFormData] = useState(initialFormData);
    const [isLoading, setIsLoading] = useState(false);
    const [isDataLoading, setIsDataLoading] = useState(true);
    const [formError, setFormError] = useState<string | null>(null);

    const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
    const [infoModalMessage, setInfoModalMessage] = useState('');

    // --- NEW: Create permission flags for easier access ---
    const canAdd = permissions?.collectors?.add || false;
    const canEdit = permissions?.collectors?.edit || false;
    const canDelete = permissions?.collectors?.delete || false;

    useEffect(() => {
        if (!user) return;
        // Fetch branches created by the user to populate the dropdown
        const branchesQuery = query(collection(db, 'branches'), where("createdBy", "==", user.uid));
        const unsubscribeBranches = onSnapshot(branchesQuery, (snapshot) => {
            setBranches(snapshot.docs.map(doc => ({ id: doc.id, branchName: doc.data().branchName })));
        });

        // Fetch collectors created by the user
        const collectorsQuery = query(collection(db, 'collectors'), where("createdBy", "==", user.uid));
        const unsubscribeCollectors = onSnapshot(collectorsQuery, (snapshot) => {
            setCollectors(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Collector)));
            setIsDataLoading(false);
        });

        return () => { unsubscribeBranches(); unsubscribeCollectors(); };
    }, [user]);

    const collectorsWithBranchNames = collectors.map(collector => ({
        ...collector,
        branchName: branches.find(b => b.id === collector.branchId)?.branchName || 'N/A'
    }));

    const handleDelete = async (ids: string[]) => {
        // NEW: Permission check
        if (!canDelete) {
            setFormError("You don't have permission to delete collectors.");
            return;
        }

        if (ids.length === 0) return;
        setIsLoading(true);
        const referenceChecks = [
            { collectionName: 'transactions', fieldName: 'collectorId', label: 'التحصيلات' },
            { collectionName: 'batches', fieldName: 'creatorCollectorId', label: 'الدفعات التي أنشأها' }
        ];

        for (const id of ids) {
            const referenceFoundIn = await findReference(referenceChecks, id);
            if (referenceFoundIn) {
                setInfoModalMessage(`لا يمكن حذف هذا المحصل لأنه مرتبط ببيانات في جدول ${referenceFoundIn}.`);
                setIsInfoModalOpen(true);
                setIsLoading(false);
                return;
            }
        }

        const confirmMessage = `هل أنت متأكد من حذف ${ids.length} محصل؟`;
        if (window.confirm(confirmMessage)) {
            try {
                const batch = writeBatch(db);
                ids.forEach(id => batch.delete(doc(db, 'collectors', id)));
                await batch.commit();
                setSelectedIds(prev => prev.filter(id => !ids.includes(id)));
            } catch (error) {
                console.error("Error deleting documents: ", error);
                setFormError("فشل حذف المحصلين.");
            }
        }
        setIsLoading(false);
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        
        setIsLoading(true);
        setFormError(null);

        if (editingCollector) {
            // NEW: Permission check for editing
            if (!canEdit) {
                setFormError("You don't have permission to edit collectors.");
                setIsLoading(false);
                return;
            }
            try {
                const dataToUpdate: any = { ...formData };
                delete dataToUpdate.password;
                await updateDoc(doc(db, 'collectors', editingCollector.id), { ...dataToUpdate, lastModifiedAt: serverTimestamp() });
                setIsFormOpen(false);
            } catch (error) {
                setFormError("Failed to update collector details.");
            } finally {
                setIsLoading(false);
            }
            return;
        }

        // NEW: Permission check for adding
        if (!canAdd) {
            setFormError("You don't have permission to add collectors.");
            setIsLoading(false);
            return;
        }
        try {
            const createCollector = httpsCallable(functions, 'createCollectorUser');
            await createCollector(formData);
            setIsFormOpen(false);
        } catch (error: any) {
            console.error("Error creating user:", error);
            setFormError(error.message || "Failed to create user. Check permissions and data.");
        } finally {
            setIsLoading(false);
        }
    };

    const openAddNewModal = () => {
        // NEW: Permission check
        if (!canAdd) return;
        setEditingCollector(null);
        setFormData({ ...initialFormData, collectorCode: `COL-${Date.now().toString().slice(-6)}` });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (collector: Collector) => {
        // NEW: Permission check
        if (!canEdit) return;
        setEditingCollector(collector);
        const { id, createdBy, createdAt, password, ...editableData } = collector;
        setFormData({ ...editableData, password: '' });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    const handleCheckboxClick = (e: React.MouseEvent, id: string) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleRowClick = (id: string) => { setSelectedIds(prev => prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]); };
    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => { setSelectedIds(e.target.checked ? collectors.map(b => b.id) : []); };
    const isAllSelected = collectors.length > 0 && selectedIds.length === collectors.length;

    return (
        <div className="h-full" dir="rtl">
            <InfoModal isOpen={isInfoModalOpen} onClose={() => setIsInfoModalOpen(false)} title="عملية مرفوضة" message={infoModalMessage} />
            <div className="bg-white rounded-lg shadow-lg p-4 border">
                <div className="flex justify-between items-center mb-3 min-h-[36px]">
                    <div className="flex items-center gap-x-3">
                        <h2 className="text-lg font-semibold text-theme-dark-primary">جدول المحصلين</h2>
                        {/* NEW: Conditionally render based on delete permission */}
                        {canDelete && selectedIds.length > 0 && (
                            <button onClick={() => handleDelete(selectedIds)} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>
                                {`حذف (${selectedIds.length})`}
                            </button>
                        )}
                    </div>
                    {/* NEW: Conditionally render based on add permission */}
                    {canAdd && (
                        <button onClick={openAddNewModal} className="bg-delft-blue text-white py-1 px-3 rounded-md text-sm font-semibold hover:bg-polynesian-blue">إضافة محصل</button>
                    )}
                </div>
                <div className="overflow-x-auto">
                    {isDataLoading ? (
                        <div className="text-center py-8 text-sm">جاري تحميل البيانات...</div>
                    ) : (
                        <table className="min-w-full bg-white text-sm">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="p-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="p-2 text-right">اسم المحصل</th>
                                    <th className="p-2 text-right">البريد الإلكتروني</th>
                                    <th className="p-2 text-right">الدور</th>
                                    <th className="p-2 text-right">الفرع</th>
                                    {/* NEW: Conditionally render actions header */}
                                    {canDelete && <th className="p-2 text-center">إجراءات</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {collectorsWithBranchNames.length === 0 ? (
                                    <tr><td colSpan={canDelete ? 6 : 5} className="text-center py-8 text-gray-500">لم يتم إضافة أي محصلين بعد.</td></tr>
                                ) : (
                                    collectorsWithBranchNames.map((collector) => (
                                        <tr 
                                            key={collector.id} 
                                            className={`border-b cursor-pointer ${selectedIds.includes(collector.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} 
                                            onClick={() => handleRowClick(collector.id)} 
                                            // NEW: Conditionally attach double-click if user can edit
                                            onDoubleClick={() => canEdit && handleDoubleClickEdit(collector)}
                                        >
                                            <td className="p-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, collector.id)}><input type="checkbox" checked={selectedIds.includes(collector.id)} readOnly /></td>
                                            <td className="p-2">{collector.collectorName}</td>
                                            <td className="p-2">{collector.email}</td>
                                            <td className="p-2">{collector.role}</td>
                                            <td className="p-2">{collector.branchName}</td>
                                            {/* NEW: Conditionally render action cell */}
                                            {canDelete && (
                                                <td className="p-2 text-center">
                                                    <button onClick={(e) => { e.stopPropagation(); handleDelete([collector.id]); }} className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100" title="حذف">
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
                    <div className="p-4 rounded-xl shadow-2xl w-full max-w-lg border bg-white/95" dir="rtl">
                        <h2 className="text-lg font-bold text-theme-dark-primary mb-4">{editingCollector ? 'تعديل محصل' : 'إضافة محصل جديد'}</h2>
                        <form onSubmit={handleFormSubmit} className="space-y-2">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <input name="collectorCode" placeholder="كود المحصل" value={formData.collectorCode} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required />
                                <input name="collectorName" placeholder="اسم المحصل" value={formData.collectorName} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required />
                                <div className="md:col-span-2">
                                    <input name="email" type="email" placeholder="البريد الإلكتروني" value={formData.email} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required disabled={!!editingCollector} />
                                </div>
                                <input type="password" name="password" placeholder={editingCollector ? "لا يمكن تعديل كلمة المرور هنا" : "كلمة المرور"} value={formData.password || ''} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded" required={!editingCollector} disabled={!!editingCollector} />
                                <select name="role" value={formData.role} onChange={handleInputChange} className="w-full p-1.5 text-sm border rounded bg-white" required>
                                    <option value="">اختر الدور</option>
                                    <option value="Admin">Admin</option>
                                    <option value="Collector">Collector</option>
                                    <option value="Viewer">Viewer</option>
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