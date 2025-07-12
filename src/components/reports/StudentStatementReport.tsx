// src/components/reports/StudentStatementReport.tsx
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { db, functions } from '../../firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, query, getDocs, doc, getDoc, where, orderBy } from 'firebase/firestore';
import SearchableSelect from '../common/SearchableSelect';
import { useAuth } from '../../context/AuthContext';

// --- Interfaces ---
interface Student {
    id: string;
    fullName: string;
    enrollmentDate: string;
    courseCost: number;
    phone: string;
    batchId?: string;
    branchId?: string;
    status?: 'Active' | 'Inactive';
}
interface Batch { id: string; sessionName: string; monthlyInstallment: number, batchSymbol: string; sessionDuration: string; }
interface Branch { id: string; branchName: string; }
interface Transaction { id: string; transactionDate: string; description?: string; collectionMethod: string; debit: number; credit: number; }
interface ReportEntry {
    id: string;
    collectionDate: string;
    transferDate: string;
    description: string;
    credit: number;
    balance: number;
}
interface StudentInfo {
    fullName: string;
    phone: string;
    courseName: string;
    courseCost: number;
    studentCode: string;
    monthlyInstallment: number;
    batchSymbol: string;
    studentStatus: string;
}
interface ReportSummary {
    openingBalance: number;
    totalCreditInPeriod: number;
    finalBalance: number;
}

// --- Icons ---
const ReportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 ml-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 ml-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const PdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>;


const StudentStatementReport: React.FC = () => {
    const { userProfile } = useAuth();
    const [allStudents, setAllStudents] = useState<Student[]>([]);
    const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
    const [selectedStudentEnrollmentDate, setSelectedStudentEnrollmentDate] = useState<string | null>(null);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [reportData, setReportData] = useState<ReportEntry[]>([]);
    const [studentInfo, setStudentInfo] = useState<StudentInfo | null>(null);
    const [reportSummary, setReportSummary] = useState<ReportSummary | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isLoadingReport, setIsLoadingReport] = useState(false);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);
    const printRef = useRef(null);

    useEffect(() => {
        const fetchStudents = async () => {
            const studentsQuery = query(collection(db, 'students'), orderBy('fullName'));
            const studentsSnapshot = await getDocs(studentsQuery);
            const studentsList = studentsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Student));
            setAllStudents(studentsList);
        };
        fetchStudents();
    }, []);

    const studentOptions = useMemo(() => {
        return [{ value: '', label: 'اختر طالباً...' }, ...allStudents.map(s => ({ value: s.id, label: s.fullName }))];
    }, [allStudents]);

    const handleStudentChange = (studentId: string) => {
        setSelectedStudentId(studentId);
        if (studentId) {
            const student = allStudents.find(s => s.id === studentId);
            setSelectedStudentEnrollmentDate(student?.enrollmentDate || null);
        } else {
            setSelectedStudentEnrollmentDate(null);
        }
    };

    const handleGenerateReport = async () => {
        if (!selectedStudentId) {
            alert("الرجاء اختيار طالب أولاً.");
            return;
        }
        setIsLoadingReport(true);

        const studentDocRef = doc(db, 'students', selectedStudentId);
        const studentDocSnap = await getDoc(studentDocRef);
        if (!studentDocSnap.exists()) {
            alert("الطالب غير موجود.");
            setIsLoadingReport(false);
            return;
        }
        const studentData = { id: studentDocSnap.id, ...studentDocSnap.data() } as Student;

        const batchDoc = studentData.batchId ? await getDoc(doc(db, 'batches', studentData.batchId)) : null;
        const branchDoc = studentData.branchId ? await getDoc(doc(db, 'branches', studentData.branchId)) : null;

        setStudentInfo({
            fullName: studentData.fullName,
            phone: studentData.phone,
            courseName: batchDoc?.data()?.sessionName || 'N/A',
            courseCost: studentData.courseCost,
            studentCode: studentData.id.substring(0, 8).toUpperCase(),
            monthlyInstallment: batchDoc?.data()?.monthlyInstallment || 0,
            batchSymbol: batchDoc?.data()?.batchSymbol || 'N/A',
            studentStatus: (studentData.status === 'Active' ? 'مستمر' : 'متوقف')
        });

        const transQuery = query(collection(db, 'transactions'), where('studentId', '==', selectedStudentId), orderBy('transactionDate', 'asc'));
        const transSnapshot = await getDocs(transQuery);
        const allTransactions = transSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as Transaction));

        const courseCost = studentData.courseCost || 0;
        const effectiveStartDate = startDate || studentData.enrollmentDate;

        let openingBalance = courseCost;
        allTransactions
            .filter(t => new Date(t.transactionDate) < new Date(effectiveStartDate))
            .forEach(t => {
                openingBalance -= (t.credit || 0);
            });

        const transactionsInPeriod = allTransactions.filter(t => {
            const tDate = new Date(t.transactionDate);
            const sDate = new Date(effectiveStartDate);
            sDate.setHours(0, 0, 0, 0);
            if (endDate) {
                const eDate = new Date(endDate);
                eDate.setHours(23, 59, 59, 999);
                return tDate >= sDate && tDate <= eDate;
            }
            return tDate >= sDate;
        });

        let runningBalance = openingBalance;
        let totalCreditInPeriod = 0;
        const finalReportData: ReportEntry[] = [];

        transactionsInPeriod.forEach(t => {
            runningBalance -= (t.credit || 0);
            totalCreditInPeriod += (t.credit || 0);
            finalReportData.push({
                id: t.id,
                collectionDate: t.transactionDate,
                transferDate: t.transactionDate,
                description: t.description || t.collectionMethod,
                credit: t.credit || 0,
                balance: runningBalance
            });
        });

        setReportSummary({
            openingBalance: openingBalance,
            totalCreditInPeriod: totalCreditInPeriod,
            finalBalance: runningBalance,
        });

        setReportData(finalReportData);
        setIsLoadingReport(false);
        setIsModalOpen(true);
    };

    const getPdfBlob = async (): Promise<Blob | null> => {
        alert("PDF generation function is not yet implemented in the backend.");
        return null;
    };

    const handlePrint = () => {
        window.print();
    };


    return (
        <>
            <div className="bg-white p-6 rounded-xl shadow-lg border no-print">
                <h3 className="text-xl font-bold text-gray-700 mb-4 text-center">كشف حساب طالب</h3>
                <div className="max-w-2xl mx-auto flex flex-col gap-y-4">
                    {/* Student Selector */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">الطالب:</label>
                        <SearchableSelect options={studentOptions} value={selectedStudentId || ''} onChange={handleStudentChange} placeholder="ابحث عن طالب..." />
                    </div>

                    {/* Enrollment Date Display */}
                    {selectedStudentEnrollmentDate && (
                        <div className="text-center text-sm text-gray-600 bg-gray-50 p-2 rounded-lg">
                            تاريخ الالتحاق: <span className="font-bold font-mono">{selectedStudentEnrollmentDate}</span>
                        </div>
                    )}

                    {/* Date Filters */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">من تاريخ:</label>
                            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full p-2 text-sm border bg-white rounded-lg" />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">إلى تاريخ:</label>
                            <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full p-2 text-sm border bg-white rounded-lg" />
                        </div>
                    </div>
                </div>

                {/* Generate Button */}
                <div className="text-center mt-6">
                    <button onClick={handleGenerateReport} disabled={!selectedStudentId || isLoadingReport} className="w-full md:w-auto flex items-center justify-center mx-auto bg-gray-800 text-white font-bold py-2.5 px-8 rounded-lg hover:bg-gray-700 transition-colors shadow-lg disabled:bg-gray-400">
                        <ReportIcon />
                        {isLoadingReport ? 'جاري التوليد...' : 'عرض كشف الحساب'}
                    </button>
                </div>
            </div>


            {isModalOpen && studentInfo && reportSummary && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-start z-50 p-4 print:p-0 print:bg-white print:block" dir="rtl">
                    <div ref={printRef} className="report-modal-content bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col print:shadow-none print:max-h-full print:rounded-none">

                        <div className="p-4 border-b no-print">
                            <h2 className="text-lg font-bold text-gray-800 text-center">كشف حساب من تاريخ: {startDate || 'البداية'} حتى: {endDate || 'اليوم'}</h2>
                        </div>

                        <div className="printable-area p-6 overflow-y-auto flex-1">
                            {/* Header Info */}
                            <div className="grid grid-cols-6 gap-x-4 gap-y-1 text-sm text-right border border-gray-300 p-3 rounded-lg mb-6">
                                <p className="col-span-1 font-semibold text-gray-600">كود الطالب:</p>
                                <p className="col-span-2 text-gray-800 font-mono">{studentInfo.studentCode}</p>
                                <p className="col-span-1 font-semibold text-gray-600">اسم الطالب:</p>
                                <p className="col-span-2 text-gray-800">{studentInfo.fullName}</p>

                                <p className="col-span-1 font-semibold text-gray-600">اسم الكورس:</p>
                                <p className="col-span-2 text-gray-800">{studentInfo.courseName}</p>
                                <p className="col-span-1 font-semibold text-gray-600">رقم الهاتف:</p>
                                <p className="col-span-2 text-gray-800 font-mono">{studentInfo.phone}</p>

                                <p className="col-span-1 font-semibold text-gray-600">رمز الدفعة:</p>
                                <p className="col-span-2 text-gray-800 font-mono">{studentInfo.batchSymbol}</p>
                                <p className="col-span-1 font-semibold text-gray-600">تكلفة الكورس:</p>
                                <p className="col-span-2 text-gray-800 font-mono">{studentInfo.courseCost.toLocaleString()}</p>

                                <p className="col-span-1 font-semibold text-gray-600">حالة الطالب:</p>
                                <p className="col-span-2 text-gray-800">{studentInfo.studentStatus}</p>
                                <p className="col-span-1 font-semibold text-gray-600">الدفعة الشهرية:</p>
                                <p className="col-span-2 text-gray-800 font-mono">{studentInfo.monthlyInstallment.toLocaleString()}</p>
                            </div>

                            {/* Transactions Table */}
                            <table className="w-full text-sm text-right border-collapse">
                                <thead className="bg-gray-100">
                                    <tr>
                                        <th className="border p-2 w-[15%]">رقم التحصيل</th>
                                        <th className="border p-2 w-[15%]">تاريخ التحويل</th>
                                        <th className="border p-2 w-[15%]">تاريخ التحصيل</th>
                                        <th className="border p-2 w-[25%]">البيان</th>
                                        <th className="border p-2 w-[15%]">مبلغ التحصيل</th>
                                        <th className="border p-2 w-[15%]">الرصيد التراكمي</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {reportData.map((entry) => (
                                        <tr key={entry.id} className="even:bg-gray-50">
                                            <td className="border p-2 text-center font-mono">{entry.id.substring(0, 6)}</td>
                                            <td className="border p-2 text-center font-mono">{entry.transferDate}</td>
                                            <td className="border p-2 text-center font-mono">{entry.collectionDate}</td>
                                            <td className="border p-2">{entry.description}</td>
                                            <td className="border p-2 text-green-600 font-semibold font-mono">{entry.credit > 0 ? entry.credit.toLocaleString() : '-'}</td>
                                            <td className="border p-2 font-bold font-mono">{entry.balance.toLocaleString()}</td>
                                        </tr>
                                    ))}
                                    {reportData.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className="text-center p-4 border text-gray-500">لا توجد حركات خلال الفترة المحددة.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                            {/* Footer Summary */}
                            <div className="mt-6 flex justify-between items-start">
                                <div className="text-sm text-gray-600">
                                    <p><strong>عدد السجلات:</strong> {reportData.length}</p>
                                    <p className="mt-4"><strong>طبع بواسطة:</strong> {userProfile?.displayName || 'غير معروف'}</p>
                                </div>
                                <div className="w-1/3 text-sm">
                                    <div className="flex justify-between border-b p-1 bg-gray-50">
                                        <span className="font-semibold">إجمالي خلال الفترة:</span>
                                        <span className="font-mono">{reportSummary.totalCreditInPeriod.toLocaleString()}</span>
                                    </div>
                                    <div className="flex justify-between border-b p-1">
                                        <span className="font-semibold">الرصيد الافتتاحي:</span>
                                        <span className="font-mono">{reportSummary.openingBalance.toLocaleString()}</span>
                                    </div>
                                    <div className="flex justify-between p-1 bg-gray-100">
                                        <span className="font-bold text-base">الرصيد الإجمالي:</span>
                                        <span className="font-bold text-base font-mono">{reportSummary.finalBalance.toLocaleString()}</span>
                                    </div>
                                </div>
                            </div>
                            <p className="text-center text-xs text-gray-400 mt-4">
                                {new Date().toLocaleString('ar-EG')}
                            </p>
                        </div>

                        <div className="p-3 border-t flex justify-end items-center gap-2 no-print">
                            <button onClick={() => setIsModalOpen(false)} className="py-2 px-4 text-sm font-semibold rounded-lg border">خروج</button>
                            <button onClick={handlePrint} disabled={isPrinting} className="flex items-center bg-gray-600 text-white py-2 px-4 text-sm font-semibold rounded-lg hover:bg-gray-700 disabled:opacity-50">{isPrinting ? 'جاري...' : 'طباعة'}<PrintIcon /></button>
                            <button onClick={getPdfBlob} disabled={isExportingPdf} className="flex items-center bg-red-600 text-white py-2 px-4 text-sm font-semibold rounded-lg hover:bg-red-700 disabled:opacity-50">{isExportingPdf ? 'جاري...' : 'PDF'}<PdfIcon /></button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default StudentStatementReport;