// src/components/reports/StudentStatementReport.tsx
import React, { useState, useMemo } from 'react';
import SearchableSelect from '../common/SearchableSelect';
import StudentReportModal from './StudentTransactionsModal';

// Define the necessary fields for a student in this context
interface Student {
    id: string;
    fullName: string;
    courseCost: number;
    remainingBalance: number;
}

interface StudentStatementReportProps {
    students: Student[];
}

const StudentStatementReport: React.FC<StudentStatementReportProps> = ({ students }) => {
    const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

    // Prepare the list of students for the dropdown menu
    const studentOptions = useMemo(() => {
        return [
            { value: '', label: 'اختر طالباً لعرض كشف الحساب' },
            ...students.map(s => ({ value: s.id, label: s.fullName }))
        ];
    }, [students]);

    // Find the full student object when an ID is selected
    const selectedStudent = useMemo(() => {
        if (!selectedStudentId) return null;
        return students.find(s => s.id === selectedStudentId) || null;
    }, [selectedStudentId, students]);

    // Function to close the modal by clearing the selection
    const handleCloseModal = () => {
        setSelectedStudentId(null);
    };

    return (
        <div className="border p-6 rounded-lg shadow-sm">
            <h3 className="text-xl font-semibold mb-4 text-theme-dark-primary">كشف حساب طالب</h3>
            <p className="text-gray-600 mb-6">
                اختر طالباً من القائمة أدناه لعرض كشف حسابه التفصيلي.
            </p>

            <div className="max-w-md">
                <label htmlFor="student-select" className="block text-sm font-medium text-gray-700 mb-1">
                    اختر الطالب:
                </label>
                <SearchableSelect
                    options={studentOptions}
                    value={selectedStudentId || ''}
                    onChange={(value) => setSelectedStudentId(value === '' ? null : value)}
                    placeholder="ابحث عن طالب بالاسم..."
                />
            </div>

            <StudentReportModal
                isOpen={!!selectedStudent}
                student={selectedStudent}
                onClose={handleCloseModal}
            />
        </div>
    );
};

export default StudentStatementReport;