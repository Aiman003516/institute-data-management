// src/components/reports/BankTransactionsReport.tsx
import React, { useState, useRef, useEffect } from 'react';
import { db, functions } from '../../firebase';
import { collection, query, getDocs, orderBy, where, doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import * as XLSX from 'xlsx';

// --- Interfaces ---
interface BankTransaction {
    id: string;
    transactionDate: string;
    details: string;
    debit: number;
    credit: number;
}

interface ReportRow {
    date: string;
    dayOfWeek: string;
    totalCredit: number;
    transactionCount: number;
    percentage: string;
}

interface ReportTotals {
    totalCredit: number;
    transactionCount: number;
}

// --- Icons ---
const ReportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 ml-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const ExportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>;
const ExcelIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>;
const PdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>;

const BankTransactionsReport: React.FC = () => {
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [reportData, setReportData] = useState<ReportRow[]>([]);
    const [reportTotals, setReportTotals] = useState<ReportTotals | null>(null);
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
        const handleClickOutside = (event: MouseEvent) => {
            if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
                setIsExportMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);
    
    const handleGenerateReport = async () => {
        if (!startDate || !endDate) {
            alert("الرجاء تحديد تاريخ البداية والنهاية.");
            return;
        }
        setIsLoadingReport(true);
    
        const banksQuery = query(
            collection(db, 'banks'),
            where('transactionDate', '>=', startDate),
            where('transactionDate', '<=', endDate),
            orderBy('transactionDate', 'asc')
        );
        const querySnapshot = await getDocs(banksQuery);
        const transactions = querySnapshot.docs.map(doc => doc.data() as BankTransaction);
        
        const incomingTransfers = transactions.filter(t => (t.credit || 0) > 0);
        
        const grandTotalCredit = incomingTransfers.reduce((sum, t) => sum + t.credit, 0);

        const dailySummary = new Map<string, { totalCredit: number; transactionCount: number }>();

        incomingTransfers.forEach(t => {
            const date = t.transactionDate;
            const currentDay = dailySummary.get(date) || { totalCredit: 0, transactionCount: 0 };
            currentDay.totalCredit += t.credit;
            currentDay.transactionCount += 1;
            dailySummary.set(date, currentDay);
        });

        const finalReportData: ReportRow[] = Array.from(dailySummary.entries()).map(([date, data]) => {
             const dayOfWeek = new Date(date).toLocaleDateString('ar-EG', { weekday: 'long' });
             const percentage = grandTotalCredit > 0 ? ((data.totalCredit / grandTotalCredit) * 100).toFixed(2) + '%' : '0.00%';
             return {
                date,
                dayOfWeek,
                totalCredit: data.totalCredit,
                transactionCount: data.transactionCount,
                percentage
             };
        });

        const totals: ReportTotals = {
            totalCredit: grandTotalCredit,
            transactionCount: incomingTransfers.length
        };
        
        setReportData(finalReportData);
        setReportTotals(totals);
        setIsModalOpen(true);
        setIsLoadingReport(false);
    };

    const getPdfBlob = async (): Promise<Blob | null> => {
        if (!startDate || !endDate) {
            alert("Please select a date range first.");
            return null;
        }
        try {
            const generatePdf = httpsCallable(functions, 'generateBankReportPdf');
            const result = await generatePdf({ startDate, endDate });
            const pdfData = (result.data as any).pdf;
    
            if (!pdfData) {
                throw new Error("PDF data not found in function response.");
            }
    
            const byteCharacters = atob(pdfData);
            const byteNumbers = new Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            return new Blob([byteArray], { type: 'application/pdf' });
    
        } catch (error) {
            console.error("PDF generation failed:", error);
            alert("Failed to generate PDF. Please check the console for more details.");
            return null;
        }
    };

    const handleExportToExcel = () => {
        if (!reportData || !reportTotals) return;
    
        const tableHeader = ['التاريخ', 'اليوم', 'مجموع التحويلات الواردة للبنك', 'عدد التحويلات الواردة للبنك', 'نسبة من إجمالي التحويلات'];
        
        const tableRows = reportData.map(entry => [
            entry.date,
            entry.dayOfWeek,
            entry.totalCredit,
            entry.transactionCount,
            entry.percentage
        ]);
    
        const footer = [
            'المجموع',
            '',
            reportTotals.totalCredit,
            reportTotals.transactionCount,
            '100.00%'
        ];

        const ws = XLSX.utils.aoa_to_sheet([tableHeader, ...tableRows, footer]);
        ws['!view'] = { RTL: true };
        ws['!cols'] = [{ wch: 15 }, { wch: 15 }, { wch: 30 }, { wch: 30 }, { wch: 30 }];
        
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Daily Bank Summary");
        XLSX.writeFile(wb, `Bank-Summary-${startDate}-to-${endDate}.xlsx`);
        setIsExportMenuOpen(false);
    };

    const handleExportToPdf = async () => {
        setIsExportingPdf(true);
        setIsExportMenuOpen(false);
        const blob = await getPdfBlob();
        if (blob) {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `Bank-Summary-Report-${startDate}-to-${endDate}.pdf`;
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

    return (
        <>
            <div className="bg-white p-6 rounded-xl shadow-lg border no-print">
                <h3 className="text-xl font-bold text-gray-700 mb-4 text-center">تقرير ملخص التحويلات البنكية اليومي</h3>
                <div className="max-w-2xl mx-auto flex flex-col gap-y-4">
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
                    <button onClick={handleGenerateReport} disabled={isLoadingReport} className="w-full md:w-auto flex items-center justify-center mx-auto bg-gray-800 text-white font-bold py-2.5 px-8 rounded-lg hover:bg-gray-700 transition-colors shadow-lg disabled:bg-gray-400">
                        <ReportIcon />
                        {isLoadingReport ? 'جاري التوليد...' : 'عرض التقرير'}
                    </button>
                </div>
            </div>

            {isModalOpen && reportTotals && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-start z-50 p-4 print:p-0 print:bg-white print:block" dir="rtl">
                    <div className="report-modal-content bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col print:shadow-none print:max-h-full print:rounded-none">
                        <div className="p-2 flex justify-between items-center border-b no-print">
                             <h2 className="text-lg font-bold text-theme-dark-primary">
                                ملخص التحويلات من {startDate} إلى {endDate}
                            </h2>
                            <div className="flex items-center gap-1">
                                <div className="relative" ref={exportMenuRef}>
                                    <button onClick={() => setIsExportMenuOpen(!isExportMenuOpen)} className="flex items-center gap-1 bg-theme-accent-green text-white font-semibold py-1 px-2 rounded-lg hover:bg-green-700 text-xs"><ExportIcon />تصدير</button>
                                    {isExportMenuOpen && (
                                        <div className="absolute top-full left-0 mt-1 w-32 bg-white rounded-md shadow-lg border z-10">
                                            <button onClick={handleExportToExcel} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"><ExcelIcon />Excel</button>
                                            <button onClick={handleExportToPdf} disabled={isExportingPdf} className="flex items-center gap-2 w-full text-right px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50">
                                                {isExportingPdf ? 'جاري التصدير...' : <><PdfIcon />PDF</>}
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
                             <div className="text-center mb-6">
                                {instituteLogoUrl && (
                                    <div className="mx-auto h-16 w-16 mb-2">
                                        <img src={instituteLogoUrl} alt="Institute Logo" className="w-full h-full object-contain" />
                                    </div>
                                )}
                                <h1 className="text-xl font-bold text-delft-blue">ملخص التحويلات البنكية اليومي</h1>
                                <h2 className="text-md font-semibold text-theme-dark-primary mt-1">للفترة من {startDate} إلى {endDate}</h2>
                            </div>
                            
                            <table className="w-full text-sm text-right border-collapse">
                                <thead className="bg-gray-100">
                                    <tr>
                                        <th className="border p-2 text-right">التاريخ</th>
                                        <th className="border p-2 text-right">اليوم</th>
                                        <th className="border p-2 text-right">مجموع التحويلات الواردة للبنك</th>
                                        <th className="border p-2 text-center">عدد التحويلات الواردة للبنك</th>
                                        <th className="border p-2 text-right">نسبة من إجمالي التحويلات</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {reportData.length > 0 ? (
                                        reportData.map((entry, index) => (
                                            <tr key={index} className="even:bg-gray-50">
                                                <td className="border p-2 font-mono">{entry.date}</td>
                                                <td className="border p-2">{entry.dayOfWeek}</td>
                                                <td className="border p-2 font-semibold text-green-600">{entry.totalCredit.toLocaleString()}</td>
                                                <td className="border p-2 text-center">{entry.transactionCount}</td>
                                                <td className="border p-2 font-mono">{entry.percentage}</td>
                                            </tr>
                                        ))
                                    ) : (
                                        <tr>
                                            <td colSpan={5} className="text-center p-4 border text-gray-500">لا توجد تحويلات واردة خلال الفترة المحددة.</td>
                                        </tr>
                                    )}
                                </tbody>
                                <tfoot className="bg-gray-200 font-bold">
                                    <tr>
                                        <td className="border p-2" colSpan={2}>المجموع</td>
                                        <td className="border p-2">{reportTotals.totalCredit.toLocaleString()}</td>
                                        <td className="border p-2 text-center">{reportTotals.transactionCount}</td>
                                        <td className="border p-2">100.00%</td>
                                    </tr>
                                </tfoot>
                            </table>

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
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default BankTransactionsReport;