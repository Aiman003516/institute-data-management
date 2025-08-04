// src/components/reports/StudentCardReport.tsx
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { db, functions } from '../../firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, query, getDocs, doc, getDoc, where, orderBy } from 'firebase/firestore';
import SearchableSelect from '../common/SearchableSelect';
import * as XLSX from 'xlsx';
import { useAuth } from '../../context/AuthContext';

interface Student {
    id: string;
    fullName: string;
    nationalId?: string;
    phone?: string;
    enrollmentDate: string;
    branchId: string;
    batchId: string;
    status: 'Active' | 'Inactive';
    courseCost: number;
    remainingBalance: number;
    monthlyInstallment: number;
    scholarshipAmount?: number;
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
    debit: number;
}

const ReportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const ExportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>;
const ExcelIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>;
const PdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>;

interface StudentCardReportProps {
    students: Student[];
}

const StudentCardReport: React.FC<StudentCardReportProps> = ({ students: allStudents }) => {
    const { userProfile } = useAuth();
    const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
    const [reportStudentData, setReportStudentData] = useState<any>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [generationTimestamp, setGenerationTimestamp] = useState<Date | null>(null);
    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
    const exportMenuRef = useRef<HTMLDivElement>(null);
    const [isLoadingReport, setIsLoadingReport] = useState(false);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);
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

    const studentOptions = useMemo(() => {
        return [
            { value: '', label: '' },
            ...allStudents.map(s => ({
                value: s.id,
                label: `${s.fullName} - (الهوية: ${s.nationalId || 'N/A'}) - (الهاتف: ${s.phone || 'N/A'})`
            }))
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

    const fetchStudentReportData = async (studentId: string) => {
        try {
            const studentDoc = await getDoc(doc(db, 'students', studentId));
            if (!studentDoc.exists()) {
                console.error("Student not found!");
                return null;
            }
            const studentData = studentDoc.data() as Student;

            let batch: Batch | null = null;
            if (studentData.batchId && typeof studentData.batchId === 'string' && studentData.batchId.trim() !== '') {
                const batchDoc = await getDoc(doc(db, 'batches', studentData.batchId));
                batch = batchDoc.exists() ? batchDoc.data() as Batch : null;
            } else {
                console.warn(`Student ${studentId} has invalid batchId: ${studentData.batchId}`);
            }

            let branch: Branch | null = null;
            if (studentData.branchId && typeof studentData.branchId === 'string' && studentData.branchId.trim() !== '') {
                const branchDoc = await getDoc(doc(db, 'branches', studentData.branchId));
                branch = branchDoc.exists() ? branchDoc.data() as Branch : null;
            } else {
                console.warn(`Student ${studentId} has invalid branchId: ${studentData.branchId}`);
            }

            const transactionsQuery = query(
                collection(db, 'transactions'),
                where('studentId', '==', studentId),
                orderBy('transactionDate', 'asc')
            );
            const transactionsSnapshot = await getDocs(transactionsQuery);
            const transactions = transactionsSnapshot.docs.map(doc => doc.data() as Transaction);

            let totalCredit = 0;
            transactions.forEach(t => {
                totalCredit += t.credit || 0;
            });

            const studentMonthlyInstallment = studentData.monthlyInstallment > 0 ? studentData.monthlyInstallment : (batch?.monthlyInstallment || 0);
            const effectiveMonthlyInstallment = studentMonthlyInstallment > 0 ? studentMonthlyInstallment : 1;
            const effectiveCourseCost = studentData.courseCost > 0 ? studentData.courseCost : 1;
            
            const remainingInstallments = studentData.remainingBalance / effectiveMonthlyInstallment;
            const paidPercentage = (totalCredit / effectiveCourseCost) * 100;
            const overduePercentage = (studentData.remainingBalance / effectiveCourseCost) * 100;

            return {
                ...studentData,
                id: studentDoc.id,
                batchName: batch?.sessionName || 'N/A',
                batchSymbol: batch?.batchSymbol || 'N/A',
                branchName: branch?.branchName || 'N/A',
                courseName: batch?.sessionName || 'N/A',
                courseDuration: batch?.sessionDuration || 'N/A',
                paidAmount: totalCredit,
                paidInstallmentsCount: Math.floor(totalCredit / effectiveMonthlyInstallment),
                overdueInstallmentsCount: Math.ceil(remainingInstallments),
                paidPercentage: paidPercentage.toFixed(2),
                overduePercentage: overduePercentage.toFixed(2),
            };
        } catch (error) {
            console.error("Error fetching student report data:", error);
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
        const data = await fetchStudentReportData(selectedStudentId);
        setReportStudentData(data);
        if (data) {
            setIsModalOpen(true);
        } else {
            alert("فشل في توليد البطاقة. يرجى التأكد من توفر بيانات الطالب والدفعة والفرع. (تحقق من سجل الأخطاء للمزيد).");
        }
        setIsLoadingReport(false);
    };

    const handleCloseModal = () => setIsModalOpen(false);

    // This function now calls the server to generate the PDF
    const getPdfBlob = async (): Promise<Blob | null> => {
        if (!selectedStudentId) {
            alert("Please select a student first.");
            return null;
        }
        try {
            const generatePdf = httpsCallable(functions, 'generateStudentCardPdf');
            // We only send the studentId, the server does the rest
            const result = await generatePdf({ studentId: selectedStudentId });
            const pdfData = (result.data as any).pdf;
            const byteCharacters = atob(pdfData);
            const byteNumbers = new Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            return new Blob([byteArray], { type: 'application/pdf' });
        } catch (error) {
            console.error("Error calling generateStudentCardPdf Cloud Function:", error);
            alert("Failed to generate PDF. Check the console for more details.");
            return null;
        }
    };
    
    const handleExportToPdf = async () => {
        setIsExportingPdf(true);
        setIsExportMenuOpen(false); // Close menu immediately
        const blob = await getPdfBlob();
        if (blob) {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `Student-Card-${reportStudentData.fullName}.pdf`;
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
        if (!reportStudentData) return;

        const dataForExcel = [
            ['تقرير بطاقة الطالب'],
            [],
            ['كود الطالب:', reportStudentData.id?.substring(0, 8).toUpperCase() || 'N/A'],
            ['اسم الطالب:', reportStudentData.fullName || 'N/A'],
            ['رقم الهاتف:', reportStudentData.phone || '-'],
            ['تصنيف الطالب:', reportStudentData.status === 'Active' ? 'مستمر' : 'متوقف'],
            ['الفرع:', reportStudentData.branchName || 'N/A'],
            ['اسم الكورس:', reportStudentData.courseName || 'N/A'],
            ['رمز الدفعة:', reportStudentData.batchSymbol || 'N/A'],
            ['مدة الكورس بالأشهر:', reportStudentData.courseDuration || '-'],
            ['تكلفة الكورس:', (reportStudentData.courseCost || 0).toLocaleString()],
            [' إجمالي المبلغ المسدد:', (reportStudentData.paidAmount || 0).toLocaleString()],
            ['عدد الأقساط المسددة:', reportStudentData.paidInstallmentsCount || 0],
            ['عدد الأقساط المتأخرة:', reportStudentData.overdueInstallmentsCount || 0],
            ['نسبة السداد:', (reportStudentData.paidPercentage || '0.00') + '%'],
            ['نسبة التأخير:', (reportStudentData.overduePercentage || '0.00') + '%'],
        ];

        const ws = XLSX.utils.aoa_to_sheet(dataForExcel);
        ws['!view'] = { RTL: true };
        ws['!cols'] = [{ wch: 20 }, { wch: 30 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Student Card Report");
        XLSX.writeFile(wb, "StudentCardReport.xlsx");
        setIsExportMenuOpen(false);
    };

    return (
        <>
            <div className="bg-white p-6 rounded-xl shadow-lg border">
                <h3 className="text-xl font-bold text-theme-dark-primary mb-4 text-center">تقرير بطاقة الطالب</h3>
                <p className="text-gray-600 mb-6 text-center">
                    اختر طالباً من القائمة أدناه لإنشاء بطاقته التفصيلية.
                </p>
                <div className="max-w-md mx-auto mb-6">
                    <SearchableSelect
                        options={studentOptions}
                        value={selectedStudentId || ''}
                        onChange={(value) => setSelectedStudentId(value === '' ? null : value)}
                        placeholder="ابحث عن طالب بالاسم، الهوية، أو الهاتف..."
                    />
                </div>
                <div className="text-center">
                    <button
                        onClick={handleGenerateReport}
                        disabled={!selectedStudentId || isLoadingReport}
                        className="flex items-center mx-auto bg-delft-blue text-white font-bold py-2.5 px-6 rounded-lg hover:bg-polynesian-blue transition-colors shadow-lg disabled:bg-gray-400"
                    >
                        {isLoadingReport ? 'جاري التوليد...' : <><ReportIcon />توليد البطاقة</>}
                    </button>
                </div>
            </div>
            {isModalOpen && reportStudentData && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-center z-50 p-4" dir="rtl">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md h-auto flex flex-col">
                        <div className="p-2 flex justify-between items-center border-b no-print">
                            <h2 className="text-lg font-bold text-theme-dark-primary">معاينة البطاقة</h2>
                            <div className="flex items-center gap-1">
                                <div className="relative" ref={exportMenuRef}>
                                    <button onClick={() => setIsExportMenuOpen(!isExportMenuOpen)} className="flex items-center gap-1 bg-theme-accent-green text-white font-semibold py-1 px-2 rounded-lg hover:bg-green-700 text-xs"><ExportIcon />تصدير</button>
                                    {isExportMenuOpen && (
                                        <div className="absolute top-full left-0 mt-1 w-32 bg-white rounded-md shadow-lg border z-10">
                                            <button onClick={handleExportToExcel} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"><ExcelIcon />تصدير Excel</button>
                                            <button onClick={handleExportToPdf} disabled={isExportingPdf} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50">{isExportingPdf ? 'جاري التصدير...' : <><PdfIcon />تصدير PDF</>}</button>
                                        </div>
                                    )}
                                </div>
                                <button onClick={handlePrint} disabled={isPrinting} className="flex items-center gap-1 bg-gray-600 text-white font-semibold py-1 px-2 rounded-lg hover:bg-gray-700 text-xs disabled:opacity-50">{isPrinting ? 'جاري الطباعة...' : <><PrintIcon />طباعة</>}
                                </button>
                                <button onClick={handleCloseModal} className="text-gray-500 hover:text-gray-800 text-xl px-1">&times;</button>
                            </div>
                        </div>
                        <div className="printable-area p-4 overflow-y-auto flex-1">
                            <div className="text-center mb-1">
                                <div className="mx-auto h-12 w-12 mb-1">
                                    <img 
                                        src={instituteLogoUrl || "/شعار الاكاديمية-03.jpg"} 
                                        alt="Institute Logo" 
                                        className="w-full h-full object-contain" 
                                    />
                                </div>
                                <h1 className="text-base font-bold text-delft-blue">بطاقة طالب</h1>
                            </div>
                            <div className="grid grid-cols-2 gap-x-0 gap-y-0 text-xs mb-1">
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">كود الطالب:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.id?.substring(0, 8).toUpperCase() || 'N/A'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">اسم الطالب:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.fullName || 'N/A'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">رقم الهاتف:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.phone || '-'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">تصنيف الطالب:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.status === 'Active' ? 'مستمر' : 'متوقف'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">الفرع:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.branchName || 'N/A'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">اسم الكورس:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.courseName || 'N/A'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">رمز الدفعة:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.batchSymbol || 'N/A'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">مدة الكورس بالأشهر:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.courseDuration || '-'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">تكلفة الكورس:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{(reportStudentData.courseCost || 0).toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">الأقساط المسددة:</span>
                                    <span className="font-semibold text-theme-accent-green text-[0.65rem]">{(reportStudentData.paidAmount || 0).toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">عدد الأقساط المسددة:</span>
                                    <span className="font-semibold text-gray-800 text-[0.65rem]">{reportStudentData.paidInstallmentsCount || 0}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">عدد الأقساط المتأخرة:</span>
                                    <span className="font-semibold text-red-600 text-[0.65rem]">{reportStudentData.overdueInstallmentsCount || 0}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">نسبة السداد:</span>
                                    <span className="font-semibold text-theme-accent-green text-[0.65rem]">{(reportStudentData.paidPercentage || '0.00') + '%'}</span>
                                </div>
                                <div className="flex justify-between items-center bg-gray-50 px-1 py-[0.1rem] border">
                                    <span className="text-gray-600 text-[0.65rem]">نسبة التأخير:</span>
                                    <span className="font-semibold text-red-600 text-[0.65rem]">{(reportStudentData.overduePercentage || '0.00') + '%'}</span>
                                </div>
                            </div>
                            
                            {/* Signature Area */}
                            <div className="mt-12 pt-2 text-xs signature-area">
                                <div className="flex justify-around items-end">
                                    <div className="text-center">
                                        <p className="font-semibold">توقيع المحاسب</p>
                                        <div className="mt-8 border-b-2 border-dotted border-gray-400 w-40"></div>
                                    </div>
                                    <div className="text-center">
                                        <p className="font-semibold">توقيع الطالب</p>
                                        <div className="mt-8 border-b-2 border-dotted border-gray-400 w-40"></div>
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-between items-center mt-4 text-[0.55rem] text-gray-500 border-t pt-1">
                                <span>طبع بواسطة: {userProfile?.collectorName || 'غير معروف'}</span>
                                {generationTimestamp && <span>{generationTimestamp.toLocaleDateString('ar-EG')} - {generationTimestamp.toLocaleTimeString('ar-EG')}</span>}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default StudentCardReport;