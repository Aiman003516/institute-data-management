// src/components/reports/GenerateDailyReport.tsx
import React, { useState, useRef, useEffect } from 'react';
import { db, functions } from '../../firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, query, getDocs, doc, getDoc, where } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import * as XLSX from 'xlsx';

// --- Interfaces ---
interface Collector { id: string; collectorName: string; branchId: string; }
interface Student { id: string; createdBy: string; monthlyInstallment: number; remainingBalance: number; }
interface Branch { id: string; city: string; }
interface Transaction { studentId: string; credit: number; transactionDate: string; }

interface ReportRow {
    collectorName: string;
    studentCount: number;
    city: string;
    monthlyInstallmentTotal: number;
    overdueTotal: number;
    totalPortfolio: number;
    totalCollected: number;
    remainingDue: number;
    overduePercentage: string;
    monthlyCollectedPercentage: string;
    installmentsPaidCount: number;
    installmentProgressPercentage: string;
    paymentProgressPercentage: string;
}

// --- Icons ---
const ReportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const ExportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>;
const ExcelIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>;
const PdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>;

const GenerateDailyReport: React.FC = () => {
    useAuth();
    const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [reportData, setReportData] = useState<ReportRow[]>([]);
    const [reportTotals, setReportTotals] = useState<ReportRow | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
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

    const handleGenerateReport = async () => {
        if (!selectedDate) {
            alert("Please select a date.");
            return;
        }
        setIsLoading(true);

        const settingsDoc = await getDoc(doc(db, 'settings', 'system'));
        const cycleDay = settingsDoc.exists() ? settingsDoc.data().installmentPaymentDate : 25;
        const systemMonthlyInstallment = settingsDoc.exists() ? settingsDoc.data().monthlyDebit : 1;

        const collectorsSnapshot = await getDocs(collection(db, "collectors"));
        const studentsSnapshot = await getDocs(collection(db, "students"));
        const branchesSnapshot = await getDocs(collection(db, "branches"));
        
        const collectors: Collector[] = collectorsSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as Collector));
        const students: Student[] = studentsSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as Student));
        const branches: Branch[] = branchesSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as Branch));
        const branchMap = new Map(branches.map(b => [b.id, b.city]));

        const userDate = new Date(selectedDate);
        let reportStartDate = new Date(userDate);
        if (userDate.getDate() < cycleDay) {
            reportStartDate.setMonth(reportStartDate.getMonth() - 1);
        }
        reportStartDate.setDate(cycleDay);

        const transactionsQuery = query(collection(db, "transactions"), where("transactionDate", ">=", reportStartDate.toISOString().split('T')[0]), where("transactionDate", "<=", selectedDate));
        const transactionsSnapshot = await getDocs(transactionsQuery);
        const transactions: Transaction[] = transactionsSnapshot.docs.map(d => d.data() as Transaction);

        const data: ReportRow[] = collectors.map(collector => {
            const collectorStudents = students.filter(s => s.createdBy === collector.id);
            const studentCount = collectorStudents.length;
            const city = branchMap.get(collector.branchId) || 'N/A';
            const studentIds = new Set(collectorStudents.map(s => s.id));

            const overdueTotal = collectorStudents.reduce((sum, s) => sum + (s.remainingBalance || 0), 0);
            const totalCollected = transactions
                .filter(t => studentIds.has(t.studentId))
                .reduce((sum, t) => sum + t.credit, 0);
            
            const totalPortfolio = totalCollected + overdueTotal;
            const monthlyInstallmentTotal = totalPortfolio - overdueTotal;
            const remainingDue = totalPortfolio - totalCollected;
            
            const installmentsPaidCount = systemMonthlyInstallment > 0 ? (studentCount / systemMonthlyInstallment) : 0;
            
            const overduePercentage = totalPortfolio > 0 ? Math.round((remainingDue / totalPortfolio) * 100) + '%' : '0%';
            const monthlyCollectedPercentage = monthlyInstallmentTotal > 0 ? Math.round((totalCollected / monthlyInstallmentTotal) * 100) + '%' : '0%';
            const paymentProgressPercentage = totalPortfolio > 0 ? Math.round((totalCollected / totalPortfolio) * 100) + '%' : '0%';

            return {
                collectorName: collector.collectorName, studentCount, city, monthlyInstallmentTotal, overdueTotal,
                totalPortfolio, totalCollected, remainingDue, overduePercentage, monthlyCollectedPercentage,
                installmentsPaidCount, installmentProgressPercentage: 'N/A', paymentProgressPercentage
            };
        });
        
        const totals: ReportRow = data.reduce((acc, row) => {
            acc.studentCount += row.studentCount;
            acc.monthlyInstallmentTotal += row.monthlyInstallmentTotal;
            acc.overdueTotal += row.overdueTotal;
            acc.totalPortfolio += row.totalPortfolio;
            acc.totalCollected += row.totalCollected;
            acc.remainingDue += row.remainingDue;
            acc.installmentsPaidCount += row.installmentsPaidCount;
            return acc;
        }, {
            collectorName: 'الإجمالي', city: '', studentCount: 0, monthlyInstallmentTotal: 0, overdueTotal: 0,
            totalPortfolio: 0, totalCollected: 0, remainingDue: 0, overduePercentage: '', monthlyCollectedPercentage: '',
            installmentsPaidCount: 0, installmentProgressPercentage: '', paymentProgressPercentage: ''
        });

        totals.overduePercentage = totals.totalPortfolio > 0 ? Math.round((totals.remainingDue / totals.totalPortfolio) * 100) + '%' : '0%';
        totals.monthlyCollectedPercentage = totals.monthlyInstallmentTotal > 0 ? Math.round((totals.totalCollected / totals.monthlyInstallmentTotal) * 100) + '%' : '0%';
        totals.paymentProgressPercentage = totals.totalPortfolio > 0 ? Math.round((totals.totalCollected / totals.totalPortfolio) * 100) + '%' : '0%';

        setReportData(data);
        setReportTotals(totals);
        setIsModalOpen(true);
        setIsLoading(false);
    };
    
    const getPdfBlob = async (): Promise<Blob | null> => {
        if (!selectedDate) {
            alert("Please select a date first.");
            return null;
        }
        try {
            const generatePdf = httpsCallable(functions, 'generateDailyReportPdf');
            const result = await generatePdf({ selectedDate: selectedDate });
            const pdfData = (result.data as any).pdf;
            const byteCharacters = atob(pdfData);
            const byteNumbers = new Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            return new Blob([byteArray], { type: 'application/pdf' });
        } catch (error) {
            console.error("Error calling generateDailyReportPdf function:", error);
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
            link.download = `DailyReport-${selectedDate}.pdf`;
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
                    if (iframe.contentWindow) {
                       iframe.contentWindow.focus();
                       iframe.contentWindow.print();
                    }
                }, 100);
            };
        }
        setIsPrinting(false);
    };

    const handleExportToExcel = () => {
        if (!reportData || !reportTotals) return;

        const dataForExcel = [
            ...reportData.map((row, index) => ({
                'م': index + 1,
                'اسم المحصل': row.collectorName,
                'عدد الطلاب': row.studentCount,
                'المدينة': row.city,
                'القسط الشهري': row.monthlyInstallmentTotal,
                'المتأخرات': row.overdueTotal,
                'اجمالي المحفظة': row.totalPortfolio,
                'اجمالي محصل': row.totalCollected,
                'المتأخر': row.remainingDue,
                'م المتأخرات': row.overduePercentage,
                'م الشهري': row.monthlyCollectedPercentage,
                'عدد الأقساط': row.installmentsPaidCount.toFixed(2),
                'ن القسط': row.installmentProgressPercentage,
                'ن السداد': row.paymentProgressPercentage,
            })),
            {
                'م': '',
                'اسم المحصل': 'الإجمالي',
                'عدد الطلاب': reportTotals.studentCount,
                'المدينة': '',
                'القسط الشهري': reportTotals.monthlyInstallmentTotal,
                'المتأخرات': reportTotals.overdueTotal,
                'اجمالي المحفظة': reportTotals.totalPortfolio,
                'اجمالي محصل': reportTotals.totalCollected,
                'المتأخر': reportTotals.remainingDue,
                'م المتأخرات': reportTotals.overduePercentage,
                'م الشهري': reportTotals.monthlyCollectedPercentage,
                'عدد الأقساط': reportTotals.installmentsPaidCount.toFixed(2),
                'ن القسط': '',
                'ن السداد': reportTotals.paymentProgressPercentage,
            }
        ];
    
        const ws = XLSX.utils.json_to_sheet(dataForExcel);
        ws['!view'] = { RTL: true };
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Daily Report");
        XLSX.writeFile(wb, `DailyReport-${selectedDate}.xlsx`);
        setIsExportMenuOpen(false);
    };

    return (
        <>
            <div className="bg-white p-6 rounded-xl shadow-lg border no-print">
                <h3 className="text-xl font-bold text-gray-700 mb-4 text-center">التقرير اليومي للمحصلين</h3>
                 <p className="text-gray-600 mb-6 text-center">
                    يقوم هذا التقرير بحساب أداء المحصلين من تاريخ الدورة المالي المحدد في الإعدادات وحتى التاريخ الذي تختاره.
                </p>
                <div className="max-w-xs mx-auto flex flex-col gap-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">اختر تاريخ نهاية التقرير:</label>
                        <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} className="w-full p-2 text-sm border bg-white rounded-lg" />
                    </div>
                </div>
                <div className="text-center mt-6">
                    <button onClick={handleGenerateReport} disabled={!selectedDate || isLoading} className="w-full md:w-auto flex items-center justify-center mx-auto bg-gray-800 text-white font-bold py-2.5 px-8 rounded-lg hover:bg-gray-700 transition-colors shadow-lg disabled:bg-gray-400">
                        <ReportIcon />
                        {isLoading ? 'جاري التوليد...' : 'عرض التقرير اليومي'}
                    </button>
                </div>
            </div>

            {isModalOpen && reportData && reportTotals && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-start z-50 p-4 print:p-0 print:bg-white print:block" dir="rtl">
                    <div className="report-modal-content bg-white rounded-xl shadow-2xl w-full max-w-7xl max-h-[95vh] flex flex-col print:shadow-none print:max-h-full print:rounded-none">
                        <div className="p-2 flex justify-between items-center border-b no-print">
                            <h2 className="text-lg font-bold text-theme-dark-primary">التقرير اليومي للمحصلين</h2>
                            <div className="flex items-center gap-1">
                                <div className="relative" ref={exportMenuRef}>
                                    <button onClick={() => setIsExportMenuOpen(!isExportMenuOpen)} className="flex items-center gap-1 bg-theme-accent-green text-white font-semibold py-1 px-2 rounded-lg hover:bg-green-700 text-xs"><ExportIcon />تصدير</button>
                                    {isExportMenuOpen && (
                                        <div className="absolute top-full left-0 mt-1 w-32 bg-white rounded-md shadow-lg border z-10">
                                            <button onClick={handleExportToExcel} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"><ExcelIcon />Excel</button>
                                            <button onClick={handleExportToPdf} disabled={isExportingPdf} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50">{isExportingPdf ? 'جاري...' : <><PdfIcon />PDF</>}
                                            </button>
                                        </div>
                                    )}
                                </div>
                                <button onClick={handlePrint} disabled={isPrinting} className="flex items-center gap-1 bg-gray-600 text-white font-semibold py-1 px-2 rounded-lg hover:bg-gray-700 text-xs disabled:opacity-50">{isPrinting ? 'جاري...' : <><PrintIcon />طباعة</>}
                                </button>
                                <button onClick={() => setIsModalOpen(false)} className="text-gray-500 hover:text-gray-800 text-xl px-1">&times;</button>
                            </div>
                        </div>
                        <div className="printable-area p-6 overflow-y-auto flex-1 custom-scrollbar">
                            <div className="text-center mb-6">
                                <div className="mx-auto h-16 w-16 mb-2">
                                    <img 
                                        src={instituteLogoUrl || "/شعار الاكاديمية-03.jpg"} 
                                        alt="Institute Logo" 
                                        className="w-full h-full object-contain" 
                                    />
                                </div>
                                <h1 className="text-xl font-bold text-delft-blue">التقرير اليومي للمحصلين</h1>
                                <h2 className="text-md font-semibold text-theme-dark-primary mt-1">حتى تاريخ: {selectedDate}</h2>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm text-center border-collapse">
                                    <thead className="bg-blue-200">
                                        <tr>
                                            {['م', 'اسم المحصل', 'عدد الطلاب', 'المدينة', 'القسط الشهري', 'المتأخرات', 'اجمالي المحفظة', 'اجمالي محصل', 'المتأخر', 'م المتأخرات', 'م الشهري', 'عدد الأقساط', 'ن القسط', 'ن السداد'].map(header => (
                                                <th key={header} className="border border-blue-300 p-2 whitespace-nowrap">{header}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {reportData.map((row, index) => (
                                            <tr key={index} className="even:bg-blue-50">
                                                <td className="border border-blue-300 p-2">{index + 1}</td>
                                                <td className="border border-blue-300 p-2 whitespace-nowrap text-right">{row.collectorName}</td>
                                                <td className="border border-blue-300 p-2">{row.studentCount}</td>
                                                <td className="border border-blue-300 p-2">{row.city}</td>
                                                <td className="border border-blue-300 p-2">{row.monthlyInstallmentTotal.toLocaleString()}</td>
                                                <td className="border border-blue-300 p-2">{row.overdueTotal.toLocaleString()}</td>
                                                <td className="border border-blue-300 p-2">{row.totalPortfolio.toLocaleString()}</td>
                                                <td className="border border-blue-300 p-2">{row.totalCollected.toLocaleString()}</td>
                                                <td className="border border-blue-300 p-2">{row.remainingDue.toLocaleString()}</td>
                                                <td className="border border-blue-300 p-2">{row.overduePercentage}</td>
                                                <td className="border border-blue-300 p-2">{row.monthlyCollectedPercentage}</td>
                                                <td className="border border-blue-300 p-2">{row.installmentsPaidCount.toFixed(2)}</td>
                                                <td className="border border-blue-300 p-2">{row.installmentProgressPercentage}</td>
                                                <td className="border border-blue-300 p-2">{row.paymentProgressPercentage}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot className="font-bold bg-blue-200">
                                        <tr>
                                            <td colSpan={2} className="border border-blue-300 p-2">الإجمالي</td>
                                            <td className="border border-blue-300 p-2">{reportTotals.studentCount}</td>
                                            <td className="border border-blue-300 p-2"></td>
                                            <td className="border border-blue-300 p-2">{reportTotals.monthlyInstallmentTotal.toLocaleString()}</td>
                                            <td className="border border-blue-300 p-2">{reportTotals.overdueTotal.toLocaleString()}</td>
                                            <td className="border border-blue-300 p-2">{reportTotals.totalPortfolio.toLocaleString()}</td>
                                            <td className="border border-blue-300 p-2">{reportTotals.totalCollected.toLocaleString()}</td>
                                            <td className="border border-blue-300 p-2">{reportTotals.remainingDue.toLocaleString()}</td>
                                            <td className="border border-blue-300 p-2">{reportTotals.overduePercentage}</td>
                                            <td className="border border-blue-300 p-2">{reportTotals.monthlyCollectedPercentage}</td>
                                            <td className="border border-blue-300 p-2">{reportTotals.installmentsPaidCount.toFixed(2)}</td>
                                            <td className="border border-blue-300 p-2"></td>
                                            <td className="border border-blue-300 p-2">{reportTotals.paymentProgressPercentage}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                            
                            {/* Signature Area */}
                            <div className="mt-16 signature-area">
                                <div className="flex justify-around items-end text-sm">
                                    <div className="text-center">
                                        <p className="font-semibold">توقيع المسؤول</p>
                                        <div className="mt-8 border-b-2 border-dotted border-gray-400 w-48"></div>
                                    </div>
                                    <div className="text-center">
                                        <p className="font-semibold"> توقيع الطالب</p>
                                        <div className="mt-8 border-b-2 border-dotted border-gray-400 w-48"></div>
                                    </div>
                                </div>
                            </div>

                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default GenerateDailyReport;