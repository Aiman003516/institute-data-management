// src/components/reports/StudentsByBranchReport.tsx
import React, { useState, useMemo } from 'react';
import SearchableSelect from '../common/SearchableSelect'; // Assuming this path is correct

interface Student {
    id: string;
    fullName: string;
    status: 'Active' | 'Inactive';
    branchId: string;
    nationalId?: string;
    phone?: string;
    address?: string;
    enrollmentDate?: string;
}

interface Branch {
    id: string;
    branchName: string;
}

interface StudentsByBranchReportProps {
    students: Student[];
    branches: Branch[];
}

const StudentsByBranchReport: React.FC<StudentsByBranchReportProps> = ({ students, branches }) => {
    const [selectedBranchId, setSelectedBranchId] = useState<string>('');
    const [selectedStatus, setSelectedStatus] = useState<'' | 'Active' | 'Inactive'>('');

    const branchOptions = useMemo(() => {
        return [{ value: '', label: 'جميع الفروع' }, ...branches.map(b => ({ value: b.id, label: b.branchName }))];
    }, [branches]);

    const filteredStudents = useMemo(() => {
        return students.filter(student => {
            const matchesBranch = selectedBranchId ? student.branchId === selectedBranchId : true;
            const matchesStatus = selectedStatus ? student.status === selectedStatus : true;
            return matchesBranch && matchesStatus;
        });
    }, [students, selectedBranchId, selectedStatus]);

    return (
        <div className="border p-6 rounded-lg shadow-sm">
            <div className="flex flex-wrap gap-4 mb-6 items-center">
                <div className="w-full md:w-1/3">
                    <label htmlFor="branch-select" className="block text-sm font-medium text-gray-700 mb-1">اختر الفرع:</label>
                    <SearchableSelect
                        options={branchOptions}
                        value={selectedBranchId}
                        onChange={setSelectedBranchId}
                        placeholder="اختر الفرع"
                    />
                </div>
                <div className="w-full md:w-1/3">
                    <label htmlFor="status-select" className="block text-sm font-medium text-gray-700 mb-1">اختر الحالة:</label>
                    <select
                        id="status-select"
                        value={selectedStatus}
                        onChange={(e) => setSelectedStatus(e.target.value as '' | 'Active' | 'Inactive')}
                        className="w-full p-1.5 text-sm border rounded bg-white"
                    >
                        <option value="">جميع الحالات</option>
                        <option value="Active">نشط</option>
                        <option value="Inactive">موقف</option>
                    </select>
                </div>
            </div>

            <div className="overflow-x-auto max-h-96 custom-scrollbar">
                {filteredStudents.length === 0 ? (
                    <p className="text-center py-8 text-gray-500">لا توجد بيانات طلاب مطابقة للمعايير المختارة.</p>
                ) : (
                    <table className="min-w-full bg-white text-sm">
                        <thead className="bg-gray-100 sticky top-0">
                            <tr>
                                <th className="p-2 text-right">الاسم الكامل</th>
                                <th className="p-2 text-right">الهوية الوطنية</th>
                                <th className="p-2 text-right">الهاتف</th>
                                <th className="p-2 text-right">العنوان</th>
                                <th className="p-2 text-right">تاريخ الإلتحاق</th>
                                <th className="p-2 text-right">الحالة</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredStudents.map((student) => (
                                <tr key={student.id} className="border-b hover:bg-gray-50">
                                    <td className="p-2">{student.fullName}</td>
                                    <td className="p-2">{student.nationalId || '-'}</td>
                                    <td className="p-2">{student.phone || '-'}</td>
                                    <td className="p-2">{student.address || '-'}</td>
                                    <td className="p-2">{student.enrollmentDate || '-'}</td>
                                    <td className="p-2">
                                        <span className={`px-2 py-1 text-xs rounded-full ${student.status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                            {student.status === 'Active' ? 'نشط' : 'موقف'}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
};

export default StudentsByBranchReport;