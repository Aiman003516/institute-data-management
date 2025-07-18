// src/components/reports/OverallReports.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../../firebase';
import { collection, getDocs } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';

import AllStudentsReport from './AllStudentsReport';
import StudentsByBranchReport from './StudentsByBranchReport';
import StudentsByCollectorReport from './StudentsByCollectorReport';
import StudentStatementReport from './StudentStatementReport';
import StudentCardReport from './StudentCardReport';
import FullStudentReport from './FullStudentReport';
import GenerateDailyReport from './GenerateDailyReport';
import BankTransactionsReport from './BankTransactionsReport';

// Consistent Student Interface across all components
interface Student {
    id: string;
    fullName: string;
    status: 'Active' | 'Inactive';
    branchId: string;
    nationalId?: string;
    phone?: string;
    enrollmentDate: string; // Must be string, not string | undefined
    remainingBalance: number;
    createdBy: string;
    courseCost: number;
    monthlyInstallment: number;
    scholarshipAmount?: number;
    batchId: string;
}
interface Branch {
    id: string;
    branchName: string;
}
interface Collector {
    id: string;
    collectorName: string;
}
interface Batch {
    id: string;
    sessionName: string;
    courseCost: number;
    monthlyInstallment: number;
    finalInstallment: number;
    batchSymbol: string;
    sessionDuration: string;
}

const OverallReports: React.FC = () => {
    const { permissions } = useAuth();
    const [students, setStudents] = useState<Student[]>([]);
    const [collectors, setCollectors] = useState<Collector[]>([]);
    const [, setBatches] = useState<Batch[]>([]);
    const [branches, setBranches] = useState<Branch[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [selectedReport, setSelectedReport] = useState<string>('allStudents');

    const canViewReports = permissions?.reports?.view || false;

    useEffect(() => {
        if (!canViewReports) {
            setError("You don't have permission to view reports.");
            setIsLoading(false);
            return;
        }

        const fetchData = async () => {
            setIsLoading(true);
            setError(null);
            try {
                const studentsSnapshot = await getDocs(collection(db, 'students'));
                setStudents(studentsSnapshot.docs.map(doc => {
                    const data = doc.data();
                    return {
                        id: doc.id,
                        fullName: data.fullName || 'N/A',
                        status: data.status || 'Inactive',
                        branchId: data.branchId || '',
                        nationalId: data.nationalId,
                        phone: data.phone,
                        enrollmentDate: data.enrollmentDate || '',
                        remainingBalance: data.remainingBalance || 0,
                        createdBy: data.createdBy || '',
                        courseCost: data.courseCost || 0,
                        monthlyInstallment: data.monthlyInstallment || 0,
                        scholarshipAmount: data.scholarshipAmount,
                        batchId: data.batchId || '',
                    } as Student;
                }));

                const collectorsSnapshot = await getDocs(collection(db, 'collectors'));
                setCollectors(collectorsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Collector)));

                const batchesSnapshot = await getDocs(collection(db, 'batches'));
                setBatches(batchesSnapshot.docs.map(doc => ({
                    id: doc.id,
                    sessionName: doc.data().sessionName || 'N/A',
                    courseCost: doc.data().courseCost || 0,
                    monthlyInstallment: doc.data().monthlyInstallment || 0,
                    finalInstallment: doc.data().finalInstallment || 0,
                    batchSymbol: doc.data().batchSymbol || '',
                    sessionDuration: doc.data().sessionDuration || '',
                } as Batch)));

                const branchesSnapshot = await getDocs(collection(db, 'branches'));
                setBranches(branchesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Branch)));

            } catch (err) {
                console.error("Error fetching reports data:", err);
                setError("Failed to load reports data. Please check your permissions.");
            } finally {
                setIsLoading(false);
            }
        };

        fetchData();
    }, [canViewReports]);

    const enrichedStudents = useMemo(() => {
        const branchMap = new Map(branches.map(b => [b.id, b.branchName]));
        return students.map(student => ({
            ...student,
            branchName: branchMap.get(student.branchId) || '-',
        }));
    }, [students, branches]);

    if (isLoading) {
        return <div className="text-center py-8">جاري تحميل بيانات التقارير...</div>;
    }

    if (error) {
        return <div className="text-center py-8 text-red-600">خطأ: {error}</div>;
    }


    const renderSelectedReport = () => {
        switch (selectedReport) {
            case 'dailyReport':
                 return <GenerateDailyReport />;
            case 'allStudents':
                return <AllStudentsReport students={enrichedStudents} />;
            case 'studentsByBranch':
                return <StudentsByBranchReport students={students} branches={branches} />;
            case 'studentsByCollector':
                return <StudentsByCollectorReport students={students} collectors={collectors} branches={branches} />;
            case 'studentCard':
                return <StudentCardReport students={students} />;
            case 'fullStudentReport':
                return <FullStudentReport students={students} />;
            case 'studentAccountStatement':
                 return <StudentStatementReport />;
            case 'bankTransactions':
                 return <BankTransactionsReport />;
            default:
                return <p className="text-center py-8 text-gray-500">الرجاء اختيار تقرير لعرضه.</p>;
        }
    };

    const NavButton: React.FC<{ reportKey: string; children: React.ReactNode }> = ({ reportKey, children }) => (
        <button
            onClick={() => setSelectedReport(reportKey)}
            className={`w-full text-right px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors ${selectedReport === reportKey ? 'bg-delft-blue text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
        >
            {children}
        </button>
    );

    return (
        <div className="max-w-7xl mx-auto mt-4" dir="rtl">
            <div className="flex flex-row-reverse gap-6">
                <main className="flex-grow">
                    {renderSelectedReport()}
                </main>
                <aside className="w-64 flex-shrink-0 no-print">
                    <div className="bg-white p-4 rounded-lg shadow-sm sticky top-20">
                         <h3 className="text-lg font-bold text-theme-dark-primary mb-4 border-b pb-2">قائمة التقارير</h3>
                         <nav className="flex flex-col gap-2">
                            <NavButton reportKey="allStudents">تقرير أسماء الطلاب</NavButton>
                            <NavButton reportKey="studentsByBranch">تقرير الطلاب مستوى الفرع</NavButton>
                            <NavButton reportKey="studentsByCollector">تقرير الطلاب على مستوى المحصلين</NavButton>
                            <NavButton reportKey="studentCard">تقرير بطاقة الطالب</NavButton>
                            <NavButton reportKey="fullStudentReport">تقرير الطالب الكامل</NavButton>
                            <NavButton reportKey="studentAccountStatement">كشف حساب طالب</NavButton>
                            <NavButton reportKey="dailyReport">التقرير اليومي</NavButton>
                            <NavButton reportKey="bankTransactions">تقرير حركات البنك</NavButton>
                         </nav>
                    </div>
                </aside>
            </div>
        </div>
    );
};

export default OverallReports;