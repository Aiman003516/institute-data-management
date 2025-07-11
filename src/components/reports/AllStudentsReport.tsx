// src/components/reports/AllStudentsReport.tsx
import React from 'react';

// HOW-TO: Update the component's expected data structure.
interface Student {
    id: string;
    fullName: string;
    status: 'Active' | 'Inactive';
    nationalId?: string;
    phone?: string;
    enrollmentDate?: string; // Keep enrollmentDate
    branchName?: string;      // Add branchName
}

interface AllStudentsReportProps {
    students: Student[];
}

const AllStudentsReport: React.FC<AllStudentsReportProps> = ({ students }) => {
    return (
        <div className="border p-6 rounded-lg shadow-sm">
            <div className="overflow-x-auto max-h-[70vh] custom-scrollbar">
                {students.length === 0 ? (
                    <p className="text-center py-8 text-gray-500">لا توجد بيانات طلاب لعرضها.</p>
                ) : (
                    <table className="min-w-full bg-white text-sm">
                        <thead className="bg-gray-100 sticky top-0">
                            <tr>
                                <th className="p-2 text-right">اسم الطالب</th>
                                <th className="p-2 text-right">الهوية</th>
                                <th className="p-2 text-right">الهاتف</th>
                                {/* HOW-TO: Replace the "Address" header with "Branch" */}
                                <th className="p-2 text-right">الفرع</th>
                                <th className="p-2 text-right">تاريخ الإلتحاق</th>
                                <th className="p-2 text-right">الحالة</th>
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((student) => (
                                <tr key={student.id} className="border-b hover:bg-gray-50">
                                    <td className="p-2">{student.fullName}</td>
                                    <td className="p-2">{student.nationalId || '-'}</td>
                                    <td className="p-2">{student.phone || '-'}</td>
                                    {/* HOW-TO: Replace the student.address cell with student.branchName */}
                                    <td className="p-2">{student.branchName || '-'}</td>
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

export default AllStudentsReport;