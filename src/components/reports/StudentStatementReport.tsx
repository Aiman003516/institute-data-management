// src/components/reports/StudentStatementReport.tsx
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { db, functions } from '../../firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, query, getDocs, doc, getDoc, where, orderBy } from 'firebase/firestore';
import SearchableSelect from '../common/SearchableSelect';
import { useAuth } from '../../context/AuthContext';
import * as XLSX from 'xlsx';

// --- Interfaces ---
interface Student {
    id: string;
    fullName: string;
    enrollmentDate: string;
    courseCost: number;
    phone: string;
    nationalId?: string;
    batchId?: string;
    branchId?: string;
    status?: 'Active' | 'Inactive';
}
interface Transaction { id: string; transactionDate: string; description?: string; collectionMethod: string; debit: number; credit: number; }
interface ReportEntry {
    id: string; 
    date: string;
    description: string;
    debit: number;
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
    totalDebitInPeriod: number;
    finalBalance: number;
}

// --- Icons ---
const ReportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 ml-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const ExportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>;
const ExcelIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>;
const PdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>;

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
    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);
    const exportMenuRef = useRef<HTMLDivElement>(null);
    const [instituteLogoUrl, setInstituteLogoUrl] = useState<string | null>(null);

    useEffect(() => {
        const fetchLogo = async () => {
            const settingsRef = doc(db, 'settings', 'system');
            const settingsSnap = await getDoc(settingsRef);
            if (settingsSnap.exists()) {
                setInstituteLogoUrl(settingsSnap.data().instituteLogoUrl || null);
            }
        };
        fetchLogo();
    }, []);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => { if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) { setIsExportMenuOpen(false); } };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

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
        return [
            { value: '', label: '' }, 
            ...allStudents.map(s => ({
                value: s.id,
                label: `${s.fullName} - (الهوية: ${s.nationalId || 'N/A'}) - (الهاتف: ${s.phone || 'N/A'})`
            }))
        ];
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
        const batchData = batchDoc?.data();

        setStudentInfo({
            fullName: studentData.fullName,
            phone: studentData.phone,
            courseName: batchData?.sessionName || 'N/A',
            courseCost: studentData.courseCost,
            studentCode: studentData.id.substring(0, 8).toUpperCase(),
            monthlyInstallment: batchData?.monthlyInstallment || 0,
            batchSymbol: batchData?.batchSymbol || 'N/A',
            studentStatus: (studentData.status === 'Active' ? 'نشط' : 'متوقف')
        });

        const debitEntries: Omit<ReportEntry, 'balance'>[] = [];
        if (batchData) {
            const monthlyInstallment = batchData.monthlyInstallment || 0;
            const finalInstallment = batchData.finalInstallment || 0;
            const sessionDurationMonths = parseInt(batchData.sessionDuration || '0', 10);
            const enrollmentDate = new Date(studentData.enrollmentDate);

            if (!isNaN(enrollmentDate.getTime()) && monthlyInstallment > 0 && sessionDurationMonths > 0) {
                const settingsDoc = await getDoc(doc(db, 'settings', 'system'));
                const installmentPaymentDateSetting = settingsDoc.exists() ? (settingsDoc.data().installmentPaymentDate || 1) : 1;
                
                for (let i = 0; i < sessionDurationMonths - 1; i++) {
                    const installmentDate = new Date(enrollmentDate);
                    installmentDate.setMonth(enrollmentDate.getMonth() + i + 1);
                    installmentDate.setDate(installmentPaymentDateSetting);
                    const dateStr = installmentDate.toISOString().split('T')[0];
                    debitEntries.push({ id: `inst-${dateStr}`, date: dateStr, description: `قسط شهر ${installmentDate.toLocaleString('ar-EG', { month: 'long', year: 'numeric' })}`, debit: monthlyInstallment, credit: 0 });
                }
                if (finalInstallment > 0) {
                    const finalInstallmentDate = new Date(enrollmentDate);
                    finalInstallmentDate.setMonth(enrollmentDate.getMonth() + sessionDurationMonths);
                    finalInstallmentDate.setDate(installmentPaymentDateSetting);
                    const dateStr = finalInstallmentDate.toISOString().split('T')[0];
                    debitEntries.push({ id: `inst-final-${dateStr}`, date: dateStr, description: 'القسط الأخير', debit: finalInstallment, credit: 0 });
                }
            }
        }

        const transQuery = query(collection(db, 'transactions'), where('studentId', '==', selectedStudentId), orderBy('transactionDate', 'asc'));
        const transSnapshot = await getDocs(transQuery);
        const creditEntries: Omit<ReportEntry, 'balance'>[] = transSnapshot.docs.map(d => {
            const t = d.data() as Transaction;
            return { id: d.id, date: t.transactionDate, description: t.description || t.collectionMethod, credit: t.credit || 0, debit: 0 };
        });

        const allEntries = [...debitEntries, ...creditEntries].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        
        const effectiveStartDate = new Date(startDate || studentData.enrollmentDate);
        effectiveStartDate.setHours(0,0,0,0);
        
        const firstDebitEntry = allEntries.find(e => e.debit > 0);
        const firstDebitDate = firstDebitEntry ? new Date(firstDebitEntry.date) : null;

        const entriesBeforeStartDate = allEntries.filter(entry => new Date(entry.date) < effectiveStartDate);
        const debitsBefore = entriesBeforeStartDate.reduce((sum, e) => sum + e.debit, 0);
        const creditsBefore = entriesBeforeStartDate.reduce((sum, e) => sum + e.credit, 0);

        let openingBalance = 0;
        if (firstDebitDate && effectiveStartDate >= firstDebitDate) {
            openingBalance = debitsBefore - creditsBefore;
        } else {
            openingBalance = 0 - creditsBefore;
        }

        const transactionsInPeriod = allEntries.filter(t => {
            const tDate = new Date(t.date);
            if (endDate) {
                const eDate = new Date(endDate);
                eDate.setHours(23, 59, 59, 999);
                return tDate >= effectiveStartDate && tDate <= eDate;
            }
            return tDate >= effectiveStartDate;
        });

        let runningBalance = openingBalance;
        const finalReportData: ReportEntry[] = [];
        transactionsInPeriod.forEach(entry => {
            runningBalance += (entry.debit - entry.credit);
            finalReportData.push({ ...entry, balance: runningBalance });
        });
        
        const totalCreditInPeriod = transactionsInPeriod.reduce((sum, e) => sum + e.credit, 0);
        const totalDebitInPeriod = transactionsInPeriod.reduce((sum, e) => sum + e.debit, 0);
        
        setReportSummary({
            openingBalance: openingBalance,
            totalCreditInPeriod: totalCreditInPeriod,
            totalDebitInPeriod: totalDebitInPeriod,
            finalBalance: runningBalance,
        });

        setReportData(finalReportData);
        setIsLoadingReport(false);
        setIsModalOpen(true);
    };

    const getPdfBlob = async (): Promise<Blob | null> => {
        if (!selectedStudentId || !studentInfo) {
            alert("Please generate a report first.");
            return null;
        }
        try {
            const generatePdf = httpsCallable(functions, 'generateStudentStatementPdf');
            const result = await generatePdf({ 
                studentId: selectedStudentId, 
                startDate: startDate, 
                endDate: endDate 
            });
            const pdfData = (result.data as any).pdf;
            const byteCharacters = atob(pdfData);
            const byteNumbers = new Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            return new Blob([byteArray], { type: 'application/pdf' });
        } catch (error) {
            console.error("Error calling Cloud Function:", error);
            alert("Failed to generate PDF. Check the console for more details.");
            return null;
        }
    };

    const handleExportToPdf = async () => {
        setIsExportingPdf(true);
        setIsExportMenuOpen(false);
        const blob = await getPdfBlob();
        if (blob) {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `Statement-${studentInfo?.fullName}.pdf`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(link.href);
        }
        setIsExportingPdf(false);
    };

    const handlePrint = async () => {
        setIsPrinting(true);
        const blob = await getPdfBlob();
        if (blob) {
            const pdfUrl = URL.createObjectURL(blob);
            const iframe = document.createElement('iframe');
            iframe.style.display = 'none';
            iframe.src = pdfUrl;
            document.body.appendChild(iframe);
            iframe.onload = () => {
                setTimeout(() => {
                    iframe.contentWindow?.focus();
                    iframe.contentWindow?.print();
                }, 100);
            };
        }
        setIsPrinting(false);
    };

    const handleExportToExcel = () => {
        if (!reportData || !studentInfo || !reportSummary) return;
    
        const headerData = [
            ['كشف حساب طالب'],
            [],
            ['اسم الطالب:', studentInfo.fullName, '', 'كود الطالب:', studentInfo.studentCode],
            ['اسم الكورس:', studentInfo.courseName, '', 'الهاتف:', studentInfo.phone],
            ['تكلفة الكورس:', studentInfo.courseCost.toLocaleString(), '', 'حالة الطالب:', studentInfo.studentStatus],
            [],
            ['الرصيد الافتتاحي:', reportSummary.openingBalance.toLocaleString()],
            []
        ];
    
        const tableHeader = ['التاريخ', 'البيان', 'مدين', 'دائن', 'الرصيد التراكمي'];
        
        const tableRows = reportData.map(entry => [
            entry.date,
            entry.description,
            entry.debit > 0 ? entry.debit.toLocaleString() : '-',
            entry.credit > 0 ? entry.credit.toLocaleString() : '-',
            entry.balance.toLocaleString(),
        ]);
    
        const footerData = [
            [],
            ['', 'الإجماليات خلال الفترة:', reportSummary.totalDebitInPeriod.toLocaleString(), reportSummary.totalCreditInPeriod.toLocaleString(), ''],
            ['', 'الرصيد الختامي:', '', '', reportSummary.finalBalance.toLocaleString()]
        ];
    
        const ws = XLSX.utils.aoa_to_sheet([...headerData, tableHeader, ...tableRows, ...footerData]);
        ws['!view'] = { RTL: true };
        ws['!cols'] = [{ wch: 15 }, { wch: 35 }, { wch: 15 }, { wch: 15 }, { wch: 20 }];
        
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Student Statement");
        XLSX.writeFile(wb, `Statement-${studentInfo.fullName}.xlsx`);
        setIsExportMenuOpen(false);
    };


    return (
        <>
            <div className="bg-white p-6 rounded-xl shadow-lg border no-print">
                <h3 className="text-xl font-bold text-gray-700 mb-4 text-center">كشف حساب طالب</h3>
                <div className="max-w-2xl mx-auto flex flex-col gap-y-4">
                    <div>
                        <SearchableSelect
                            options={studentOptions}
                            value={selectedStudentId || ''}
                            onChange={handleStudentChange}
                            placeholder="ابحث عن طالب بالاسم، الهوية، أو الهاتف..."
                        />
                    </div>
                    {selectedStudentEnrollmentDate && (
                        <div className="text-center text-sm text-gray-600 bg-gray-50 p-2 rounded-lg">
                            تاريخ الالتحاق: <span className="font-bold font-mono">{selectedStudentEnrollmentDate}</span>
                        </div>
                    )}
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
                <div className="text-center mt-6">
                    <button onClick={handleGenerateReport} disabled={!selectedStudentId || isLoadingReport} className="w-full md:w-auto flex items-center justify-center mx-auto bg-gray-800 text-white font-bold py-2.5 px-8 rounded-lg hover:bg-gray-700 transition-colors shadow-lg disabled:bg-gray-400">
                        <ReportIcon />
                        {isLoadingReport ? 'جاري التوليد...' : 'عرض كشف الحساب'}
                    </button>
                </div>
            </div>

            {isModalOpen && studentInfo && reportSummary && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-start z-50 p-4 print:p-0 print:bg-white print:block" dir="rtl">
                    <div className="report-modal-content bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col print:shadow-none print:max-h-full print:rounded-none">
                        <div className="p-2 flex justify-between items-center border-b no-print">
                            <h2 className="text-lg font-bold text-theme-dark-primary">
                                كشف حساب من {startDate || 'البداية'} إلى {endDate || 'اليوم'}
                            </h2>
                            <div className="flex items-center gap-1">
                                <div className="relative" ref={exportMenuRef}>
                                    <button onClick={() => setIsExportMenuOpen(!isExportMenuOpen)} className="flex items-center gap-1 bg-theme-accent-green text-white font-semibold py-1 px-2 rounded-lg hover:bg-green-700 text-xs"><ExportIcon />تصدير</button>
                                    {isExportMenuOpen && (
                                        <div className="absolute top-full left-0 mt-1 w-32 bg-white rounded-md shadow-lg border z-10">
                                            <button onClick={handleExportToExcel} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"><ExcelIcon />تصدير Excel</button>
                                            <button onClick={handleExportToPdf} disabled={isExportingPdf} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50">
                                                {isExportingPdf ? 'جاري التصدير...' : <><PdfIcon />تصدير PDF</>}
                                            </button>
                                        </div>
                                    )}
                                </div>
                                <button onClick={handlePrint} disabled={isPrinting} className="flex items-center gap-1 bg-gray-600 text-white font-semibold py-1 px-2 rounded-lg hover:bg-gray-700 text-xs disabled:opacity-50">
                                    {isPrinting ? 'جاري الطباعة...' : <><PrintIcon />طباعة</>}
                                </button>
                                <button onClick={() => setIsModalOpen(false)} className="text-gray-500 hover:text-gray-800 text-xl px-1">&times;</button>
                            </div>
                        </div>

                        <div className="printable-area p-6 overflow-y-auto flex-1">
                             <div className="text-center mb-3">
                                <div className="mx-auto h-16 w-16 mb-2">
                                    <img 
                                        src={instituteLogoUrl || "/شعار الاكاديمية-03.jpg"}
                                        alt="Institute Logo" 
                                        className="w-full h-full object-contain"
                                    />
                                </div>
                                <h1 className="text-xl font-bold text-delft-blue">كشف حساب طالب</h1>
                                <h2 className="text-lg font-semibold text-theme-dark-primary mt-1">{studentInfo.fullName}</h2>
                            </div>
                            <div className="grid grid-cols-6 gap-x-4 gap-y-1 text-sm text-right border border-gray-300 p-3 rounded-lg mb-4">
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
                            <div className="mb-4 p-3 bg-gray-100 rounded-lg flex justify-between items-center">
                                <span className="text-base font-bold text-gray-700">الرصيد الافتتاحي:</span>
                                <span className="text-base font-bold text-gray-800 font-mono">{reportSummary.openingBalance.toLocaleString()}</span>
                            </div>
                            <table className="w-full text-sm text-right border-collapse">
                                <thead className="bg-gray-100">
                                    <tr>
                                        <th className="border p-2 w-[15%]">التاريخ</th>
                                        <th className="border p-2 w-[40%]">البيان</th>
                                        <th className="border p-2 w-[15%]">مدين</th>
                                        <th className="border p-2 w-[15%]">دائن</th>
                                        <th className="border p-2 w-[15%]">الرصيد التراكمي</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {reportData.length > 0 ? (
                                        reportData.map((entry) => (
                                            <tr key={entry.id} className="even:bg-gray-50">
                                                <td className="border p-2 text-center font-mono">{entry.date}</td>
                                                <td className="border p-2">{entry.description}</td>
                                                <td className="border p-2 text-orange-600 font-semibold font-mono">{entry.debit > 0 ? entry.debit.toLocaleString() : '-'}</td>
                                                <td className="border p-2 text-green-600 font-semibold font-mono">{entry.credit > 0 ? entry.credit.toLocaleString() : '-'}</td>
                                                <td className="border p-2 font-bold font-mono">{entry.balance.toLocaleString()}</td>
                                            </tr>
                                        ))
                                    ) : (
                                        <tr>
                                            <td colSpan={5} className="text-center p-4 border text-gray-500">لا توجد حركات خلال الفترة المحددة.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                            <div className="mt-6 flex justify-between items-start">
                                <div className="text-sm text-gray-600">
                                    <p><strong>عدد السجلات:</strong> {reportData.length}</p>
                                    <p className="mt-4"><strong>طبع بواسطة:</strong> {userProfile?.displayName || 'غير معروف'}</p>
                                </div>
                                <div className="w-1/3 text-sm">
                                    <div className="flex justify-between border-b p-1 bg-gray-50">
                                        <span className="font-semibold">إجمالي المدين خلال الفترة:</span>
                                        <span className="font-mono text-orange-600">{reportSummary.totalDebitInPeriod.toLocaleString()}</span>
                                    </div>
                                     <div className="flex justify-between border-b p-1 bg-gray-50">
                                        <span className="font-semibold">إجمالي الدائن خلال الفترة:</span>
                                        <span className="font-mono text-green-600">{reportSummary.totalCreditInPeriod.toLocaleString()}</span>
                                    </div>
                                    <div className="flex justify-between p-1 bg-gray-100">
                                        <span className="font-bold text-base">الرصيد الختامي:</span>
                                        <span className="font-bold text-base font-mono">{reportSummary.finalBalance.toLocaleString()}</span>
                                    </div>
                                </div>
                            </div>
                            
                            {/* Signature Area */}
                            {/* <div className="mt-16 signature-area">
                                <div className="flex justify-around items-end text-sm">
                                    <div className="text-center">
                                        <p className="font-semibold">توقيع المحاسب</p>
                                        <div className="mt-8 border-b-2 border-dotted border-gray-400 w-48"></div>
                                    </div>
                                    <div className="text-center">
                                        <p className="font-semibold">ختم المعهد</p>
                                        <div className="mt-8 border-b-2 border-dotted border-gray-400 w-48"></div>
                                    </div>
                                </div>
                            </div> */}

                            <p className="text-center text-xs text-gray-400 mt-8">
                                تم التوليد بتاريخ: {new Date().toLocaleString('ar-EG')}
                            </p>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default StudentStatementReport;