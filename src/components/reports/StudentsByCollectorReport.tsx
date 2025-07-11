// src/components/reports/StudentsByCollectorReport.tsx
import React, { useState, useMemo } from 'react';
import SearchableSelect from '../common/SearchableSelect'; // Assuming this path is correct

interface Student {
    id: string;
    fullName: string;
    status: 'Active' | 'Inactive';
    createdBy: string; // Assuming student has a createdBy field for collector ID
    nationalId?: string;
    phone?: string;
    address?: string;
    enrollmentDate?: string;
}

interface Collector {
    id: string;
    collectorName: string;
}

interface StudentsByCollectorReportProps {
    students: Student[];
    collectors: Collector[];
}

const StudentsByCollectorReport: React.FC<StudentsByCollectorReportProps> = ({ students, collectors }) => {
    const [selectedCollectorId, setSelectedCollectorId] = useState<string>('');

    const collectorOptions = useMemo(() => {
        return [{ value: '', label: 'جميع المحصلين' }, ...collectors.map(c => ({ value: c.id, label: c.collectorName }))];
    }, [collectors]);

    const filteredStudents = useMemo(() => {
        return students.filter(student => {
            return selectedCollectorId ? student.createdBy === selectedCollectorId : true;
        });
    }, [students, selectedCollectorId]);

    return (
        <div className="border p-6 rounded-lg shadow-sm">
            <div className="flex flex-wrap gap-4 mb-6 items-center">
                <div className="w-full md:w-1/3">
                    <label htmlFor="collector-select" className="block text-sm font-medium text-gray-700 mb-1">اختر المحصل:</label>
                    <SearchableSelect
                        options={collectorOptions}
                        value={selectedCollectorId}
                        onChange={setSelectedCollectorId}
                        placeholder="اختر المحصل"
                    />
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

export default StudentsByCollectorReport;