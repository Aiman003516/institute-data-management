// src/components/reports/AllStudentsReport.tsx
import React, { useState, useRef, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { httpsCallable } from 'firebase/functions';
import { functions, db } from '../../firebase'; // Import db
import { doc, getDoc } from 'firebase/firestore'; // Import doc and getDoc

interface Student {
    id: string;
    fullName: string;
    status: 'Active' | 'Inactive';
    nationalId?: string;
    phone?: string;
    enrollmentDate?: string;
    branchName?: string;
}

interface AllStudentsReportProps {
    students: Student[];
}

// --- ICONS ---
const ReportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>;
const PrintIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>;
const ExportIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>;
const ExcelIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>;
const PdfIcon = () => <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>;


const AllStudentsReport: React.FC<AllStudentsReportProps> = ({ students }) => {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [generationTimestamp, setGenerationTimestamp] = useState<Date | null>(null);
    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
    const exportMenuRef = useRef<HTMLDivElement>(null);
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

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
                setIsExportMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleGenerateReport = () => {
        setGenerationTimestamp(new Date());
        setIsModalOpen(true);
    };

    const handleCloseModal = () => setIsModalOpen(false);
    
    const getPdfBlob = async (): Promise<Blob | null> => {
        if (students.length === 0) return null;
        try {
            const generatePdf = httpsCallable(functions, 'generateStudentListPdf');
            // The server will fetch the students. We just provide the title and filter context.
            const result = await generatePdf({ 
                title: 'تقرير جميع الطلاب',
                filters: { type: 'all' } // Added a filter context for the server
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
            console.error("Error calling generateStudentListPdf function:", error);
            alert("Failed to generate PDF.");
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
            link.download = "AllStudentsReport.pdf";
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
        const dataForExcel = students.map((student, index) => ({
            '#': index + 1,
            'اسم الطالب': student.fullName,
            'الهوية': student.nationalId || '-',
            'الهاتف': student.phone || '-',
            'الفرع': student.branchName || '-',
            'تاريخ الإلتحاق': student.enrollmentDate || '-',
            'الحالة': student.status === 'Active' ? 'نشط' : 'متوقف'
        }));
        const ws = XLSX.utils.json_to_sheet(dataForExcel);
        ws['!view'] = { RTL: true };
        ws['!cols'] = [ { wch: 5 }, { wch: 30 }, { wch: 15 }, { wch: 15 }, { wch: 20 }, { wch: 15 }, { wch: 10 } ];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Students Report");
        XLSX.writeFile(wb, "AllStudentsReport.xlsx");
        setIsExportMenuOpen(false);
    };

    return (
        <>
            <div className="bg-white p-6 rounded-xl shadow-lg border text-center">
                <h3 className="text-lg font-semibold text-gray-700">تقرير جميع الطلاب</h3>
                <p className="text-gray-500 my-4 max-w-md mx-auto">انقر على الزر أدناه لعرض التقرير في نافذة معاينة منفصلة.</p>
                <button onClick={handleGenerateReport} className="flex items-center mx-auto bg-delft-blue text-white font-bold py-2.5 px-6 rounded-lg hover:bg-polynesian-blue transition-colors shadow-lg"><ReportIcon />عرض التقرير</button>
            </div>

            {isModalOpen && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-start z-50 p-4" dir="rtl">
                    <div className="report-modal-content bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col">
                        <div className="p-4 flex justify-between items-center border-b no-print">
                            <h2 className="text-xl font-bold text-theme-dark-primary">معاينة تقرير الطلاب</h2>
                            <div className="flex items-center gap-2">
                                <div className="relative" ref={exportMenuRef}>
                                    <button onClick={() => setIsExportMenuOpen(!isExportMenuOpen)} className="flex items-center gap-2 bg-theme-accent-green text-white font-semibold py-2 px-4 rounded-lg hover:bg-green-700 transition-colors text-sm"><ExportIcon />تصدير</button>
                                    {isExportMenuOpen && (
                                        <div className="absolute top-full left-0 mt-2 w-48 bg-white rounded-md shadow-lg border z-10">
                                            <button onClick={handleExportToExcel} className="flex items-center gap-3 w-full text-right px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"><ExcelIcon />Excel</button>
                                            <button onClick={handleExportToPdf} disabled={isExportingPdf} className="flex items-center gap-3 w-full text-right px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50">{isExportingPdf ? 'جاري التصدير...' : <><PdfIcon />PDF</>}</button>
                                        </div>
                                    )}
                                </div>
                                <button onClick={handlePrint} disabled={isPrinting} className="flex items-center gap-2 bg-gray-600 text-white font-semibold py-2 px-4 rounded-lg hover:bg-gray-700 transition-colors text-sm disabled:opacity-50">{isPrinting ? 'جاري الطباعة...' : <><PrintIcon />طباعة</>}</button>
                                <button onClick={handleCloseModal} className="text-gray-500 hover:text-gray-800 text-2xl px-2">&times;</button>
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
                                <h1 className="text-2xl font-bold text-center">تقرير جميع الطلاب</h1>
                            </div>
                            <table className="w-full text-sm text-right border-collapse border border-gray-300">
                                <thead className="bg-gray-200 text-gray-700">
                                    <tr>
                                        <th className="border border-gray-300 p-2 w-[5%]">#</th>
                                        <th className="border border-gray-300 p-2 w-[25%]">اسم الطالب</th>
                                        <th className="border border-gray-300 p-2 w-[15%]">الهوية</th>
                                        <th className="border border-gray-300 p-2 w-[15%]">الهاتف</th>
                                        <th className="border border-gray-300 p-2 w-[15%]">الفرع</th>
                                        <th className="border border-gray-300 p-2 w-[15%]">تاريخ الإلتحاق</th>
                                        <th className="border border-gray-300 p-2 w-[10%]">الحالة</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {students.map((student, index) => (
                                        <tr key={student.id} className="even:bg-gray-50">
                                            <td className="border border-gray-300 p-2 text-center">{index + 1}</td>
                                            <td className="border border-gray-300 p-2 font-medium text-gray-800">{student.fullName}</td>
                                            <td className="border border-gray-300 p-2">{student.nationalId || '-'}</td>
                                            <td className="border border-gray-300 p-2">{student.phone || '-'}</td>
                                            <td className="border border-gray-300 p-2">{student.branchName || '-'}</td>
                                            <td className="border border-gray-300 p-2">{student.enrollmentDate || '-'}</td>
                                            <td className="border border-gray-300 p-2 text-center">
                                                <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${student.status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{student.status === 'Active' ? 'نشط' : 'متوقف'}</span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>

                            {/* Signature Area */}
                            {/* <div className="mt-16 signature-area">
                                <div className="flex justify-around items-end text-sm">
                                    <div className="text-center">
                                        <p className="font-semibold">توقيع المسؤول</p>
                                        <div className="mt-8 border-b-2 border-dotted border-gray-400 w-48"></div>
                                    </div>
                                    <div className="text-center">
                                        <p className="font-semibold">ختم المعهد</p>
                                        <div className="mt-8 border-b-2 border-dotted border-gray-400 w-48"></div>
                                    </div>
                                </div>
                            </div> */}
                        </div>

                        <div className="p-4 flex justify-between items-center border-t text-xs text-gray-500 no-print">
                            <span>الإجمالي: {students.length} طالب</span>
                            {generationTimestamp && <span>تم التوليد في: {generationTimestamp.toLocaleDateString('ar-EG')} - {generationTimestamp.toLocaleTimeString('ar-EG')}</span>}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default AllStudentsReport;