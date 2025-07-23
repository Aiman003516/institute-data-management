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

// Helper for translating role names for display
const roleTranslations: { [key: string]: string } = {
    Admin: 'مدير',
    Collector: 'محصل',
    Viewer: 'مشاهد',
};

const CollectorsContent: React.FC = () => {
    const { user, userProfile, permissions } = useAuth();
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

    const canAdd = permissions?.collectors?.add || false;
    const canEdit = permissions?.collectors?.edit || false;
    const canDelete = permissions?.collectors?.delete || false;

    useEffect(() => {
        if (!user) return;

        let branchesQuery;
        // Admins should see all branches to assign collectors to any branch
        if (userProfile?.role === 'Admin') {
            branchesQuery = query(collection(db, 'branches'));
        } else {
            // Non-admins can only assign collectors to their own branch(es)
            // This might need adjustment based on whether a user can belong to multiple branches
            branchesQuery = query(collection(db, 'branches'), where("createdBy", "==", user.uid));
        }

        const unsubscribeBranches = onSnapshot(branchesQuery, (snapshot) => {
            setBranches(snapshot.docs.map(doc => ({ id: doc.id, branchName: doc.data().branchName })));
        });

        const collectorsQuery = query(collection(db, 'collectors'));
        const unsubscribeCollectors = onSnapshot(collectorsQuery, (snapshot) => {
            setCollectors(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Collector)));
            setIsDataLoading(false);
        });

        return () => { unsubscribeBranches(); unsubscribeCollectors(); };
    }, [user, userProfile]);

    const collectorsWithBranchNames = collectors.map(collector => ({
        ...collector,
        branchName: branches.find(b => b.id === collector.branchId)?.branchName || 'N/A'
    }));

    const handleDelete = async (ids: string[]) => {
        if (!canDelete) {
            setFormError("You don't have permission to delete collectors.");
            return;
        }

        // ADDED: Prevent admin from deleting themselves
        if (user && ids.includes(user.uid)) {
            setInfoModalMessage("لا يمكن للمدير حذف حسابه الخاص من هذه الشاشة.");
            setIsInfoModalOpen(true);
            setIsLoading(false);
            return;
        }

        if (ids.length === 0) return;
        setIsLoading(true);
        const referenceChecks = [
            { collectionName: 'students', fieldName: 'createdBy', label: 'الطلاب' },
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
        if (!canAdd) return;
        setEditingCollector(null);
        setFormData({ ...initialFormData, collectorCode: `COL-${Date.now().toString().slice(-6)}` });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleDoubleClickEdit = (collector: Collector) => {
        if (!canEdit) return;
        setEditingCollector(collector);
        const { id, createdBy, createdAt, password, ...editableData } = collector;
        setFormData({ ...editableData, password: '' });
        setFormError(null);
        setIsFormOpen(true);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        let processedValue = value;

        if (name === 'collectorName') {
            processedValue = value.replace(/[0-9]/g, '');
        }

        setFormData(prev => ({ ...prev, [name]: processedValue }));
    };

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
                        <h2 className="text-lg font-semibold text-theme-dark-primary">شاشة المحصلين</h2>
                        {canDelete && selectedIds.length > 0 && (
                            <button onClick={() => handleDelete(selectedIds)} className="bg-theme-accent-red text-white py-1 px-3 rounded-md flex items-center text-sm font-semibold" disabled={isLoading}>
                                {`حذف (${selectedIds.length})`}
                            </button>
                        )}
                    </div>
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
                                    <th className="px-2 w-10 text-center"><input type="checkbox" checked={isAllSelected} onChange={handleSelectAll} /></th>
                                    <th className="px-2 text-right">اسم المحصل</th>
                                    <th className="px-2 text-right">البريد الإلكتروني</th>
                                    <th className="px-2 text-right">الدور</th>
                                    <th className="px-2 text-right">الفرع</th>
                                    {canDelete && <th className="px-2 text-center">إجراءات</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {collectorsWithBranchNames.length === 0 ? (
                                    <tr><td colSpan={canDelete ? 6 : 5} className="text-center py-8 text-gray-500">لم يتم إضافة أي محصلين بعد.</td></tr>
                                ) : (
                                    collectorsWithBranchNames.map((collector) => (
                                        <tr 
                                            key={collector.id} 
                                            className={`border-b cursor-pointer h-4 ${selectedIds.includes(collector.id) ? 'bg-blue-100' : 'hover:bg-gray-50'}`} 
                                            onClick={() => handleRowClick(collector.id)} 
                                            onDoubleClick={() => canEdit && handleDoubleClickEdit(collector)}
                                        >
                                            <td className="px-2 w-10 text-center" onClick={(e) => handleCheckboxClick(e, collector.id)}><input type="checkbox" checked={selectedIds.includes(collector.id)} readOnly /></td>
                                            <td className="px-2">{collector.collectorName}</td>
                                            <td className="px-2">{collector.email}</td>
                                            <td className="px-2">{roleTranslations[collector.role] || collector.role}</td>
                                            <td className="px-2">{collector.branchName}</td>
                                            {canDelete && (
                                                <td className="px-2 text-center">
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleDelete([collector.id]); }}
                                                        className="text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-100 disabled:text-gray-400 disabled:cursor-not-allowed"
                                                        title={collector.id === user?.uid ? "لا يمكن حذف حسابك" : "حذف"}
                                                        disabled={collector.id === user?.uid}
                                                    >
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
                    <div className="p-4 rounded-lg shadow-2xl w-full max-w-xl bg-white border" dir="rtl">
                        <h2 className="text-xl font-bold text-center text-slate-800 mb-4">
                            {editingCollector ? (
                                <>
                                    <span className="bg-blue-600 text-white px-2 py-1 rounded">تعديل بيانات</span>
                                    <span className="mr-2">: {editingCollector.collectorName}</span>
                                </>
                            ) : (
                                'إضافة محصل جديد'
                            )}
                        </h2>
                        <form onSubmit={handleFormSubmit}>
                            <div className="grid grid-cols-1 md:grid-cols-5 gap-x-4">
                                
                                <div className="md:col-span-3">
                                    <div className="flex flex-col gap-y-2">
                                        <div className="flex items-center gap-x-3">
                                            <label className="w-28 text-right font-semibold text-gray-700">كود المحصل:</label>
                                            <input name="collectorCode" value={formData.collectorCode} className="flex-1 px-3 py-1.5 text-sm border border-gray-300 bg-gray-100 rounded-md cursor-not-allowed" required disabled />
                                        </div>
                                        <div className="flex items-center gap-x-3">
                                            <label className="w-28 text-right font-semibold text-gray-700">اسم المحصل:</label>
                                            <input name="collectorName" value={formData.collectorName} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border border-gray-300 bg-gray-100 rounded-md" required />
                                        </div>
                                        <div className="flex items-center gap-x-3">
                                            <label className="w-28 text-right font-semibold text-gray-700">البريد الإلكتروني:</label>
                                            <input name="email" type="email" value={formData.email} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border border-blue-200 bg-blue-50 rounded-md" required disabled={!!editingCollector} />
                                        </div>
                                        <div className="flex items-center gap-x-3">
                                            <label className="w-28 text-right font-semibold text-gray-700">كلمة المرور:</label>
                                            <input type="password" name="password" value={formData.password || ''} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border border-blue-200 bg-blue-50 rounded-md" required={!editingCollector} disabled={!!editingCollector} />
                                        </div>
                                        <div className="flex items-center gap-x-3">
                                            <label className="w-28 text-right font-semibold text-gray-700">الدور:</label>
                                            <select name="role" value={formData.role} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border border-gray-300 bg-gray-100 rounded-md" required>
                                                <option value="">اختر الدور</option>
                                                <option value="Admin">مدير</option>
                                                <option value="Collector">محصل</option>
                                                <option value="Viewer">مشاهد</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>
                                
                                <div className="md:col-span-2 pt-0.5">
                                    <div className="flex items-center gap-x-2">
                                        <label className="font-semibold text-gray-700">الفرع:</label>
                                        <select name="branchId" value={formData.branchId} onChange={handleInputChange} className="flex-1 px-3 py-1.5 text-sm border border-gray-300 bg-gray-100 rounded-md" required>
                                            <option value="">اختر الفرع</option>
                                            {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.branchName}</option>)}
                                        </select>
                                    </div>
                                </div>
                            </div>

                            {formError && <p className="text-red-500 text-xs text-center bg-red-100 p-2 mt-4 mx-auto max-w-lg rounded-md">{formError}</p>}
                            
                            <div className="flex justify-end pt-3 mt-3 border-t border-gray-200">
                                <div className="flex gap-x-3">
                                    <button type="button" onClick={() => setIsFormOpen(false)} className="px-6 py-2 text-sm border border-gray-400 text-gray-700 bg-white rounded-md hover:bg-gray-100">
                                        إلغاء
                                    </button>
                                    <button type="submit" className="px-6 py-2 text-sm bg-slate-800 text-white rounded-md hover:bg-slate-700" disabled={isLoading}>
                                        {isLoading ? 'جاري الحفظ...' : 'حفظ'}
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CollectorsContent;