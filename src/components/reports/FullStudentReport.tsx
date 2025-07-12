// src/components/reports/FullStudentReport.tsx
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { db, functions } from '../../firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, query, getDocs, doc, getDoc, where, orderBy } from 'firebase/firestore';
import SearchableSelect from '../common/SearchableSelect';
import * as XLSX from 'xlsx';
import { useAuth } from '../../context/AuthContext';

// --- [UPDATED] Interfaces ---
interface Student { id: string; fullName: string; status: 'Active' | 'Inactive'; branchId: string; nationalId?: string; phone?: string; enrollmentDate: string; remainingBalance: number; createdBy: string; courseCost: number; monthlyInstallment: number; scholarshipAmount?: number; batchId: string; }
interface Batch { id:string; sessionName:string; batchSymbol:string; courseCost:number; monthlyInstallment:number; sessionDuration:string; }
interface Branch { id:string; branchName:string; }
interface Transaction { id:string; studentId:string; transactionDate:string; credit:number; debit:number; collectionMethod:string; description?:string; }
interface ReportEntry { type:'installment'|'transaction'; date:string; description:string; debit:number; credit:number; runningBalance:number; originalId?:string; }

// --- Icons (remain the same) ---
const ReportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const ExportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>;
const ExcelIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>;
const PdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>;
const ProfilePicturePlaceholder = () => ( <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 text-gray-400" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" /></svg>);


const FullStudentReport: React.FC<{ students: Student[] }> = ({ students: allStudents }) => {
    const { userProfile } = useAuth();
    const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
    const [reportData, setReportData] = useState<ReportEntry[]>([]);
    const [studentInfo, setStudentInfo] = useState<any>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [generationTimestamp, setGenerationTimestamp] = useState<Date | null>(null);
    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
    const exportMenuRef = useRef<HTMLDivElement>(null);
    const [isLoadingReport, setIsLoadingReport] = useState(false);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);

    const studentOptions = useMemo(() => {
        return [ { value: '', label: 'اختر طالباً لعرض التقرير الكامل' }, ...allStudents.map(s => ({ value: s.id, label: `${s.fullName} (${s.nationalId || 'N/A'})` })) ];
    }, [allStudents]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => { if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) { setIsExportMenuOpen(false); } };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const fetchFullStudentReportData = async (studentId: string) => {
         try {
            const studentDoc = await getDoc(doc(db, 'students', studentId));
            if (!studentDoc.exists()) { console.error("Student not found!"); return null; }
            const student = studentDoc.data() as Student;
            let batch: Batch | null = null;
            if (student.batchId && typeof student.batchId === 'string' && student.batchId.trim() !== '') { const batchDoc = await getDoc(doc(db, 'batches', student.batchId)); batch = batchDoc.exists() ? batchDoc.data() as Batch : null; }
            let branch: Branch | null = null;
            if (student.branchId && typeof student.branchId === 'string' && student.branchId.trim() !== '') { const branchDoc = await getDoc(doc(db, 'branches', student.branchId)); branch = branchDoc.exists() ? branchDoc.data() as Branch : null; }
            const transactionsQuery = query(collection(db, 'transactions'), where('studentId', '==', studentId), orderBy('transactionDate', 'asc'));
            const transactionsSnapshot = await getDocs(transactionsQuery);
            const rawTransactions = transactionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction));
            const settingsDoc = await getDoc(doc(db, 'settings', 'system'));
            const monthlyDebitSetting = settingsDoc.exists() ? (settingsDoc.data().monthlyDebit || 0) : 0;
            const installmentPaymentDateSetting = settingsDoc.exists() ? (settingsDoc.data().installmentPaymentDate || 1) : 1;
            const courseCost = student.courseCost || 0;
            const sessionDurationMonths = parseInt(batch?.sessionDuration || '0', 10);
            
            const installmentSchedule: Omit<ReportEntry, 'runningBalance'>[] = [];
            if (sessionDurationMonths > 0 && courseCost > 0) {
                const enrollmentDate = new Date(student.enrollmentDate);
                if (!isNaN(enrollmentDate.getTime())) {
                    for (let i = 0; i < sessionDurationMonths; i++) {
                        const installmentDate = new Date(enrollmentDate);
                        installmentDate.setDate(installmentPaymentDateSetting);
                        installmentDate.setMonth(enrollmentDate.getMonth() + i + 1);
                        let installmentAmount = monthlyDebitSetting;
                        if (i === sessionDurationMonths - 1) {
                            const prevInstallmentsTotal = monthlyDebitSetting * (sessionDurationMonths - 1);
                            installmentAmount = Math.max(0, courseCost - prevInstallmentsTotal);
                        }
                        installmentSchedule.push({ type: 'installment', date: installmentDate.toISOString().split('T')[0], description: `قسط شهر ${installmentDate.toLocaleString('ar-EG', { month: 'long', year: 'numeric' })}`, debit: installmentAmount, credit: 0 });
                    }
                }
            }

            const allEntries: Omit<ReportEntry, 'runningBalance'>[] = [ 
                ...installmentSchedule, 
                ...rawTransactions.map(t => ({ 
                    type: 'transaction' as 'transaction', 
                    date: t.transactionDate, 
                    description: t.description || t.collectionMethod, 
                    debit: t.debit || 0, 
                    credit: t.credit || 0, 
                    originalId: t.id, 
                })), 
            ].sort((a, b) => { 
                const dateComparison = new Date(a.date).getTime() - new Date(b.date).getTime(); 
                if (dateComparison === 0) { return (a.debit > 0 && b.credit > 0) ? -1 : (a.credit > 0 && b.debit > 0) ? 1 : 0; } 
                return dateComparison; 
            });

            let runningBalance = 0;
            const finalReportEntries = allEntries.map(entry => { 
                runningBalance += (entry.debit - entry.credit); 
                return { ...entry, runningBalance }; 
            });

            const totalCredit = finalReportEntries.reduce((sum, entry) => sum + entry.credit, 0);

            const studentReportHeader = { 
                fullName: student.fullName, 
                nationalId: student.nationalId || '-', 
                phone: student.phone || '-', 
                branchName: branch?.branchName || 'N/A', 
                courseName: batch?.sessionName || 'N/A', 
                courseCost: courseCost, 
                enrollmentDate: student.enrollmentDate,
                totalCredit: totalCredit,
            };

            return { studentInfo: studentReportHeader, reportEntries: finalReportEntries };
        } catch (error) { 
            console.error("Error fetching full student report data:", error); 
            return null; 
        }
    };

    const handleGenerateReport = async () => {
        if (!selectedStudentId) { alert("الرجاء اختيار طالب أولاً."); return; }
        setIsLoadingReport(true);
        setGenerationTimestamp(new Date());
        const data = await fetchFullStudentReportData(selectedStudentId);
        if (data) {
            setStudentInfo(data.studentInfo);
            setReportData(data.reportEntries);
            setIsModalOpen(true);
        } else { alert("فشل في توليد التقرير. يرجى التأكد من توفر بيانات الطالب والدفعة والفرع."); }
        setIsLoadingReport(false);
    };

    const handleCloseModal = () => setIsModalOpen(false);

    const getPdfBlob = async (): Promise<Blob | null> => {
        if (!selectedStudentId) {
            alert("Please select a student first.");
            return null;
        }
        try {
            const generatePdf = httpsCallable(functions, 'generateStudentReportPdf');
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
            link.download = `Student-Report-${studentInfo.fullName}.pdf`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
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
                }, 1);
            };
        }
        setIsPrinting(false);
    };

    const handleExportToExcel = () => {
         if (!reportData || !studentInfo) return;
         const dataForExcel: any[][] = [['تقرير الطالب الكامل'], [], ['اسم الطالب:', studentInfo.fullName], ['الهوية الوطنية:', studentInfo.nationalId], [], ['#', 'التاريخ', 'البيان', 'مدين', 'دائن', 'الرصيد التراكمي']];
         reportData.forEach((entry, index) => { dataForExcel.push([ index + 1, entry.date, entry.description, entry.debit > 0 ? entry.debit : '-', entry.credit > 0 ? entry.credit : '-', entry.runningBalance, ]); });
         const ws = XLSX.utils.aoa_to_sheet(dataForExcel);
         ws['!view'] = { RTL: true };
         const wb = XLSX.utils.book_new();
         XLSX.utils.book_append_sheet(wb, ws, "Full Student Report");
         XLSX.writeFile(wb, `Student-Report-${studentInfo.fullName}.xlsx`);
         setIsExportMenuOpen(false);
    };

    return (
        <>
            <div className="bg-white p-6 rounded-xl shadow-lg border">
                <h3 className="text-xl font-bold text-theme-dark-primary mb-4 text-center">تقرير الطالب الكامل</h3>
                <p className="text-gray-600 mb-6 text-center">اختر طالباً من القائمة أدناه لعرض تقريره الكامل.</p>
                <div className="max-w-md mx-auto mb-6">
                    <label htmlFor="student-select" className="block text-sm font-medium text-gray-700 mb-1">اختر الطالب:</label>
                    <SearchableSelect options={studentOptions} value={selectedStudentId || ''} onChange={(value) => setSelectedStudentId(value === '' ? null : value)} placeholder="ابحث عن طالب بالاسم أو الهوية..." />
                </div>
                <div className="text-center">
                    <button onClick={handleGenerateReport} disabled={!selectedStudentId || isLoadingReport} className="flex items-center mx-auto bg-delft-blue text-white font-bold py-2.5 px-6 rounded-lg hover:bg-polynesian-blue transition-colors shadow-lg disabled:bg-gray-400">
                        {isLoadingReport ? 'جاري التوليد...' : <><ReportIcon />توليد التقرير</>}
                    </button>
                </div>
            </div>
    
            {isModalOpen && studentInfo && reportData && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-center z-50 p-4" dir="rtl">
                    <div className="report-modal-content bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col">
                        <div className="p-2 flex justify-between items-center border-b no-print">
                            <h2 className="text-lg font-bold text-theme-dark-primary">معاينة التقرير</h2>
                            <div className="flex items-center gap-1">
                                <div className="relative" ref={exportMenuRef}>
                                    <button onClick={() => setIsExportMenuOpen(!isExportMenuOpen)} className="flex items-center gap-1 bg-theme-accent-green text-white font-semibold py-1 px-2 rounded-lg hover:bg-green-700 text-xs"><ExportIcon />تصدير</button>
                                    {isExportMenuOpen && (
                                        <div className="absolute top-full left-0 mt-1 w-32 bg-white rounded-md shadow-lg border z-10">
                                            <button onClick={handleExportToExcel} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"><ExcelIcon />تصدير Excel</button>
                                            <button onClick={handleExportToPdf} disabled={isExportingPdf} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50">
                                                {isExportingPdf ? 'جاري...' : <><PdfIcon />تصدير PDF</>}
                                            </button>
                                        </div>
                                    )}
                                </div>
                                <button onClick={handlePrint} disabled={isPrinting} className="flex items-center gap-1 bg-gray-600 text-white font-semibold py-1 px-2 rounded-lg hover:bg-gray-700 text-xs disabled:opacity-50">
                                    {isPrinting ? 'جاري...' : <><PrintIcon />طباعة</>}
                                </button>
                                <button onClick={handleCloseModal} className="text-gray-500 hover:text-gray-800 text-xl px-1">&times;</button>
                            </div>
                        </div>
    
                        <div className="printable-area p-4 overflow-y-auto flex-1 custom-scrollbar">
                            <div className="text-center mb-3">
                                {userProfile?.photoURL ? <img src={userProfile.photoURL} alt="Admin Profile" className="mx-auto h-12 w-12 rounded-full object-cover mb-1" /> : <ProfilePicturePlaceholder />}
                                <h1 className="text-base font-bold text-delft-blue">تقرير الطالب الكامل</h1>
                                <h2 className="text-sm font-semibold text-theme-dark-primary mt-1"> {studentInfo.fullName}</h2>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-2 gap-y-1 text-xs bg-gray-50 p-2 rounded-lg mb-4">
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>الهوية:</strong> {studentInfo.nationalId}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>الهاتف:</strong> {studentInfo.phone}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>الفرع:</strong> {studentInfo.branchName}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>اسم الكورس:</strong> {studentInfo.courseName}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>تكلفة الكورس:</strong> {(studentInfo.courseCost || 0).toLocaleString()}</div>
                                <div className="flex justify-between items-center px-1 py-[0.1rem]"><strong>تاريخ الإلتحاق:</strong> {studentInfo.enrollmentDate}</div>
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
                                            <th className="border border-gray-300 p-1 w-[15%]">الرصيد التراكمي</th>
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
                                                <td className="border border-gray-300 p-1 font-semibold">{entry.runningBalance.toLocaleString()}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot className="bg-gray-200 font-bold text-gray-800">
                                        <tr>
                                            <td colSpan={3} className="border border-gray-300 p-1 text-center">الإجمالي</td>
                                            <td className="border border-gray-300 p-1 text-orange-600">{(studentInfo.courseCost || 0).toLocaleString()}</td>
                                            <td className="border border-gray-300 p-1 text-green-600">{(studentInfo.totalCredit || 0).toLocaleString()}</td>
                                            <td className="border border-gray-300 p-1">
                                                {reportData.length > 0 ? reportData[reportData.length - 1].runningBalance.toLocaleString() : '0'}
                                            </td>
                                        </tr>
                                    </tfoot>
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