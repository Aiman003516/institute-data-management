// src/components/reports/FullStudentReport.tsx
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { db } from '../../firebase';
import { collection, query, getDocs, doc, getDoc, where, orderBy } from 'firebase/firestore';
import SearchableSelect from '../common/SearchableSelect';
import * as XLSX from 'xlsx';
import { useAuth } from '../../context/AuthContext';

interface Student {
    id: string;
    fullName: string;
    status: 'Active' | 'Inactive';
    branchId: string;
    nationalId?: string;
    phone?: string;
    enrollmentDate: string;
    remainingBalance: number;
    createdBy: string;
    courseCost: number;
    monthlyInstallment: number;
    scholarshipAmount?: number;
    batchId: string;
}
interface Batch {
    id: string;
    sessionName: string;
    batchSymbol: string;
    courseCost: number;
    monthlyInstallment: number;
    sessionDuration: string;
}
interface Branch {
    id: string;
    branchName: string;
}
interface Transaction {
    id: string;
    studentId: string;
    transactionDate: string;
    credit: number;
    debit: number; // This typically means amount owed, but in your Excel acts like it reduces balance.
    collectionMethod: string;
    description?: string;
}

interface ReportEntry {
    type: 'installment' | 'transaction';
    date: string;
    description: string;
    debit: number; // Amount allocated/due for this installment period, reducing remaining balance
    credit: number; // Actual payment received, reducing remaining balance
    balance: number; // Running remaining balance after this entry
    originalId?: string; // ID of the transaction if applicable
}

const ReportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const ExportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>;
const ExcelIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>;
const PdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>;

interface FullStudentReportProps {
    students: Student[];
}

const FullStudentReport: React.FC<FullStudentReportProps> = ({ students: allStudents }) => {
    const { userProfile } = useAuth();
    const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
    const [reportData, setReportData] = useState<ReportEntry[]>([]);
    const [studentInfo, setStudentInfo] = useState<any>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [generationTimestamp, setGenerationTimestamp] = useState<Date | null>(null);
    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
    const exportMenuRef = useRef<HTMLDivElement>(null);
    const [isLoadingReport, setIsLoadingReport] = useState(false);

    const studentOptions = useMemo(() => {
        return [
            { value: '', label: 'اختر طالباً لعرض التقرير الكامل' },
            ...allStudents.map(s => ({ value: s.id, label: `${s.fullName} (${s.nationalId || 'N/A'})` }))
        ];
    }, [allStudents]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
                setIsExportMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const fetchFullStudentReportData = async (studentId: string) => {
        try {
            const studentDoc = await getDoc(doc(db, 'students', studentId));
            if (!studentDoc.exists()) {
                console.error("Student not found!");
                return null;
            }
            const student = studentDoc.data() as Student;

            let batch: Batch | null = null;
            if (student.batchId && typeof student.batchId === 'string' && student.batchId.trim() !== '') {
                const batchDoc = await getDoc(doc(db, 'batches', student.batchId));
                batch = batchDoc.exists() ? batchDoc.data() as Batch : null;
            } else {
                 console.warn(`Student ${studentId} has invalid batchId: ${student.batchId}`);
            }

            let branch: Branch | null = null;
            if (student.branchId && typeof student.branchId === 'string' && student.branchId.trim() !== '') {
                const branchDoc = await getDoc(doc(db, 'branches', student.branchId));
                branch = branchDoc.exists() ? branchDoc.data() as Branch : null;
            } else {
                 console.warn(`Student ${studentId} has invalid branchId: ${student.branchId}`);
            }

            const transactionsQuery = query(
                collection(db, 'transactions'),
                where('studentId', '==', studentId),
                orderBy('transactionDate', 'asc') // This query requires an index
            );
            const transactionsSnapshot = await getDocs(transactionsQuery);
            const rawTransactions = transactionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction));

            // --- Dynamic Calculation for Installment Summary ---
            const courseCost = student.courseCost || 0;
            const monthlyInstallment = student.monthlyInstallment || 0;

            let numberOfFullInstallments = 0;
            let finalInstallmentAmount = 0;
            let totalInstallmentPeriods = 0; // The total count of installment entries

            if (monthlyInstallment > 0) {
                // Calculate total installment periods needed
                totalInstallmentPeriods = Math.ceil(courseCost / monthlyInstallment);

                // Calculate number of full installments and the last (possibly partial) one
                numberOfFullInstallments = Math.floor(courseCost / monthlyInstallment);
                finalInstallmentAmount = courseCost % monthlyInstallment;
                
                if (finalInstallmentAmount === 0 && courseCost > 0) {
                    // If course cost is exactly divisible, the last 'installment' is a full one
                    // This means all installments are `monthlyInstallment`
                    // totalInstallmentPeriods will be correct.
                    // For display, we can say 'X monthly installments' or 'X full installments + Y remaining'
                    if (numberOfFullInstallments > 0) { // Only if there are actual installments
                         finalInstallmentAmount = monthlyInstallment; // The last installment is also a full one
                         // And totalInstallmentPeriods is simply numberOfFullInstallments
                    }
                }
            }

            const studentReportHeader = {
                fullName: student.fullName,
                nationalId: student.nationalId || '-',
                phone: student.phone || '-',
                branchName: branch?.branchName || 'N/A',
                courseName: batch?.sessionName || 'N/A',
                courseCost: courseCost,
                monthlyInstallment: monthlyInstallment,
                enrollmentDate: student.enrollmentDate,
                initialRemainingBalance: student.courseCost,
                // New dynamic calculation fields for summary
                totalInstallmentsSummary: `${numberOfFullInstallments > 0 ? `${numberOfFullInstallments} قسط شهري` : ''} ${finalInstallmentAmount > 0 ? `+ ${finalInstallmentAmount.toLocaleString()} ريال متبقي` : ''}`.trim()
            };

            // Generate installment schedule
            const installmentSchedule: ReportEntry[] = [];
            if (batch && student.monthlyInstallment > 0 && student.enrollmentDate) {
                const enrollmentDate = new Date(student.enrollmentDate);
                if (!isNaN(enrollmentDate.getTime())) {
                    let currentInstallmentAllocation = student.courseCost; // The amount of course cost not yet covered by an installment entry
                    let installmentCounter = 0;

                    // Generate installments until the total course cost is allocated
                    while (currentInstallmentAllocation > 0.01 && installmentCounter < 100) { // Max 100 installments to prevent infinite loops
                        const installmentMonth = new Date(enrollmentDate);
                        installmentMonth.setMonth(enrollmentDate.getMonth() + installmentCounter);

                        let amountForThisInstallment = monthlyInstallment;
                        if (currentInstallmentAllocation < monthlyInstallment) {
                            amountForThisInstallment = currentInstallmentAllocation; // The final partial installment
                        }
                        
                        installmentSchedule.push({
                            type: 'installment',
                            date: installmentMonth.toISOString().split('T')[0],
                            description: `قسط شهر ${installmentMonth.getMonth() + 1}`,
                            debit: amountForThisInstallment, // This is the amount *allocated* for this period
                            credit: 0,
                            balance: 0,
                        });
                        currentInstallmentAllocation -= amountForThisInstallment;
                        installmentCounter++;
                    }
                } else {
                    console.warn("Invalid enrollmentDate format for student:", student.id, student.enrollmentDate);
                }
            }


            // --- Balance Calculation Logic Refined ---
            let currentRunningBalance = student.courseCost; // Start with the total course cost as the initial balance due.
            const mergedTimeline: ReportEntry[] = [];

            // Combine installments (which represent amounts that become 'due' or 'allocated' from the total course cost)
            // and actual payments (credits from transactions).
            const allEntries = [
                ...installmentSchedule.map(i => ({...i, originalDebit: i.debit, debit: 0})), // Temporarily set debit to 0 for combining
                ...rawTransactions.map(t => ({
                    type: 'transaction' as 'transaction',
                    date: t.transactionDate,
                    description: t.description || t.collectionMethod,
                    debit: t.debit, // Actual transaction debit (e.g., chargeback)
                    credit: t.credit, // Actual transaction credit (payment)
                    balance: 0,
                    originalId: t.id,
                })),
            ].sort((a, b) => {
                const dateComparison = new Date(a.date).getTime() - new Date(b.date).getTime();
                if (dateComparison === 0) {
                    // If dates are the same, prioritize installments (debits) before payments (credits)
                    // This often reflects that the installment is due *before* a payment is made on that day.
                    if (a.type === 'installment' && b.type === 'transaction') return -1;
                    if (a.type === 'transaction' && b.type === 'installment') return 1;
                }
                return dateComparison;
            });


            allEntries.forEach(entry => {
                // Apply the "مدين" (debit from installment allocation)
                // This reduces the conceptual "course cost remaining to be debited"
                // But for the running balance (الرصيد), it effectively subtracts the amount that has become 'due' from the total cost.
                if (entry.type === 'installment') {
                    currentRunningBalance -= (entry as any).originalDebit; // Use original debit from installment
                    mergedTimeline.push({
                        ...entry,
                        debit: (entry as any).originalDebit, // Restore actual debit for display
                        balance: currentRunningBalance,
                    });
                } else if (entry.type === 'transaction') {
                    // Apply credit (payment)
                    currentRunningBalance -= entry.credit;
                    // Apply debit (e.g., refund, adjustment, if present in transaction)
                    currentRunningBalance += entry.debit; // Add transaction debits (e.g., if it's a new charge or an increase in debt)

                    mergedTimeline.push({
                        ...entry,
                        balance: currentRunningBalance,
                    });
                }
            });

            return { studentInfo: studentReportHeader, reportEntries: mergedTimeline };

        } catch (error) {
            console.error("Error fetching full student report data:", error);
            return null;
        }
    };

    const handleGenerateReport = async () => {
        if (!selectedStudentId) {
            alert("الرجاء اختيار طالب أولاً.");
            return;
        }
        setIsLoadingReport(true);
        setGenerationTimestamp(new Date());
        const data = await fetchFullStudentReportData(selectedStudentId);
        if (data) {
            setStudentInfo(data.studentInfo);
            setReportData(data.reportEntries);
            setIsModalOpen(true);
        } else {
            alert("فشل في توليد التقرير. يرجى التأكد من توفر بيانات الطالب والدفعة والفرع. (تحقق من سجل الأخطاء للمزيد).");
        }
        setIsLoadingReport(false);
    };

    const handleCloseModal = () => setIsModalOpen(false);
    const handlePrint = () => window.print();

    const handleExportToExcel = () => {
        if (!reportData || !studentInfo) return;

        const dataForExcel: any[][] = [];

        dataForExcel.push(['تقرير الطالب الكامل']);
        dataForExcel.push([]);
        dataForExcel.push(['اسم الطالب:', studentInfo.fullName || 'N/A']);
        dataForExcel.push(['الهوية الوطنية:', studentInfo.nationalId || '-']);
        dataForExcel.push(['رقم الهاتف:', studentInfo.phone || '-']);
        dataForExcel.push(['الفرع:', studentInfo.branchName || 'N/A']);
        dataForExcel.push(['اسم الكورس:', studentInfo.courseName || 'N/A']);
        dataForExcel.push(['تكلفة الكورس الإجمالية:', studentInfo.courseCost || 0]);
        dataForExcel.push(['القسط الشهري الافتراضي:', studentInfo.monthlyInstallment || 0]);
        dataForExcel.push(['تاريخ الإلتحاق:', studentInfo.enrollmentDate || '-']);
        dataForExcel.push(['الرصيد الابتدائي:', studentInfo.initialRemainingBalance || 0]);
        dataForExcel.push(['تفاصيل الأقساط:', studentInfo.totalInstallmentsSummary || '']);
        dataForExcel.push([]);
        dataForExcel.push(['#', 'التاريخ', 'البيان', 'مدين', 'دائن', 'الرصيد']);

        reportData.forEach((entry, index) => {
            dataForExcel.push([
                index + 1,
                entry.date,
                entry.description,
                entry.debit > 0 ? entry.debit : '-',
                entry.credit > 0 ? entry.credit : '-',
                entry.balance,
            ]);
        });

        const ws = XLSX.utils.aoa_to_sheet(dataForExcel);
        ws['!view'] = { RTL: true };
        ws['!cols'] = [
            { wch: 5 },
            { wch: 15 },
            { wch: 30 },
            { wch: 10 },
            { wch: 10 },
            { wch: 12 }
        ];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Full Student Report");
        XLSX.writeFile(wb, "FullStudentReport.xlsx");
        setIsExportMenuOpen(false);
    };

    return (
        <>
            <div className="bg-white p-6 rounded-xl shadow-lg border">
                <h3 className="text-xl font-bold text-theme-dark-primary mb-4 text-center">تقرير الطالب الكامل</h3>
                <p className="text-gray-600 mb-6 text-center">
                    اختر طالباً من القائمة أدناه لعرض تقريره الكامل متضمناً جدول الأقساط والمدفوعات.
                </p>

                <div className="max-w-md mx-auto mb-6">
                    <label htmlFor="student-select" className="block text-sm font-medium text-gray-700 mb-1">
                        اختر الطالب:
                    </label>
                    <SearchableSelect
                        options={studentOptions}
                        value={selectedStudentId || ''}
                        onChange={(value) => setSelectedStudentId(value === '' ? null : value)}
                        placeholder="ابحث عن طالب بالاسم أو الهوية..."
                    />
                </div>

                <div className="text-center">
                    <button
                        onClick={handleGenerateReport}
                        disabled={!selectedStudentId || isLoadingReport}
                        className="flex items-center mx-auto bg-delft-blue text-white font-bold py-2.5 px-6 rounded-lg hover:bg-polynesian-blue transition-colors shadow-lg disabled:bg-gray-400"
                    >
                        {isLoadingReport ? 'جاري التوليد...' : <><ReportIcon />توليد التقرير</>}
                    </button>
                </div>
            </div>

            {isModalOpen && studentInfo && reportData && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-center z-50 p-4" dir="rtl">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl h-[95vh] flex flex-col">
                        <div className="p-2 flex justify-between items-center border-b no-print">
                            <h2 className="text-lg font-bold text-theme-dark-primary">معاينة التقرير</h2>
                            <div className="flex items-center gap-1">
                                <div className="relative" ref={exportMenuRef}>
                                    <button onClick={() => setIsExportMenuOpen(!isExportMenuOpen)} className="flex items-center gap-1 bg-theme-accent-green text-white font-semibold py-1 px-2 rounded-lg hover:bg-green-700 text-xs"><ExportIcon />تصدير</button>
                                    {isExportMenuOpen && (
                                        <div className="absolute top-full left-0 mt-1 w-32 bg-white rounded-md shadow-lg border z-10">
                                            <button onClick={handleExportToExcel} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"><ExcelIcon />تصدير Excel</button>
                                            <button onClick={handlePrint} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"><PdfIcon />تصدير PDF</button>
                                        </div>
                                    )}
                                </div>
                                <button onClick={handlePrint} className="flex items-center gap-1 bg-gray-600 text-white font-semibold py-1 px-2 rounded-lg hover:bg-gray-700 text-xs"><PrintIcon />طباعة</button>
                                <button onClick={handleCloseModal} className="text-gray-500 hover:text-gray-800 text-xl px-1">&times;</button>
                            </div>
                        </div>

                        <div className="printable-area p-4 overflow-y-auto flex-1 custom-scrollbar">
                            <div className="text-center mb-3">
                                <img src="http://googleusercontent.com/file_content/0" alt="Company Logo" className="mx-auto h-12 mb-1" />
                                <h1 className="text-base font-bold text-delft-blue">تقرير الطالب الكامل</h1>
                                <h2 className="text-sm font-semibold text-theme-dark-primary mt-1"> {studentInfo.fullName}</h2>
                            </div>

                            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-2 gap-y-1 text-xs bg-gray-50 p-2 rounded-lg mb-4">
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>الهوية:</strong> {studentInfo.nationalId}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>الهاتف:</strong> {studentInfo.phone}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>الفرع:</strong> {studentInfo.branchName}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>اسم الكورس:</strong> {studentInfo.courseName}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>تكلفة الكورس:</strong> {(studentInfo.courseCost || 0).toLocaleString()}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>القسط الشهري:</strong> {(studentInfo.monthlyInstallment || 0).toLocaleString()}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>تاريخ الإلتحاق:</strong> {studentInfo.enrollmentDate}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>الرصيد الابتدائي:</strong> {(studentInfo.initialRemainingBalance || 0).toLocaleString()}</div>
                                <div className="col-span-2 md:col-span-3 flex justify-between items-center px-1 py-[0.1rem] text-sm font-bold text-polynesian-blue">
                                    <span>تفاصيل الأقساط:</span> <span>{studentInfo.totalInstallmentsSummary || 'غير متوفر'}</span>
                                </div>
                            </div>

                            {reportData.length > 0 ? (
                                <table className="w-full text-[0.65rem] text-right border-collapse border border-gray-300">
                                    <thead className="bg-gray-200 text-gray-700">
                                        <tr>
                                            <th className="border border-gray-300 p-1 w-[5%]">#</th>
                                            <th className="border border-gray-300 p-1 w-[15%]">التاريخ</th>
                                            <th className="border border-gray-300 p-1 w-[35%]">البيان</th>
                                            <th className="border border-gray-300 p-1 w-[15%]">مدين</th>
                                            <th className="border border-gray-300 p-1 w-[15%]">دائن</th>
                                            <th className="border border-gray-300 p-1 w-[15%]">الرصيد</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {reportData.map((entry, index) => (
                                            <tr key={entry.originalId || `${entry.type}-${entry.date}-${index}-${entry.debit}-${entry.credit}`} className="even:bg-gray-50">
                                                <td className="border border-gray-300 p-1 text-center">{index + 1}</td>
                                                <td className="border border-gray-300 p-1">{entry.date}</td>
                                                <td className="border border-gray-300 p-1">{entry.description}</td>
                                                <td className="border border-gray-300 p-1 text-orange-600">{entry.debit > 0 ? entry.debit.toLocaleString() : '-'}</td>
                                                <td className="border border-gray-300 p-1 text-green-600">{entry.credit > 0 ? entry.credit.toLocaleString() : '-'}</td>
                                                <td className="border border-gray-300 p-1 font-semibold">{entry.balance.toLocaleString()}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <div className="text-center py-6 text-gray-500">
                                    <h3 className="text-sm font-semibold">لا توجد حركات مالية أو أقساط لهذا الطالب.</h3>
                                    <p className="text-xs">الرجاء التأكد من تسجيل الأقساط أو التحصيلات لهذا الطالب.</p>
                                </div>
                            )}
                            <div className="p-2 flex justify-between items-center border-t text-[0.6rem] text-gray-500 mt-4">
                                <span>الإجمالي: {reportData.length} حركة</span>
                                <span>تم التوليد في: {generationTimestamp?.toLocaleDateString('ar-EG')} - {generationTimestamp?.toLocaleTimeString('ar-EG')}</span>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default FullStudentReport;