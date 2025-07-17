// src/components/PaymentReceipt.tsx
import React, { useRef } from 'react';

// --- Interfaces for props ---
interface Transaction {
    id: string;
    sequence: string;
    transactionDate: string;
    credit: number;
    description?: string;
    studentName?: string;
    collectorName?: string;
}
interface Student {
    id: string;
    fullName: string;
    nationalId?: string;
    phone?: string;
}
interface Collector {
    id: string;
    collectorName: string;
}
interface PaymentReceiptModalProps {
    transaction: Transaction | null;
    student: Student | undefined;
    collector: Collector | undefined;
    instituteLogoUrl: string | null;
    onClose: () => void;
}

// --- Helper function to convert number to Arabic words ---
const numberToWords = (num: number): string => {
    if (num === 0) return 'صفر';

    const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
    const teens = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
    const tens = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
    const hundreds = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];
    const thousands = ['', 'ألف', 'ألفان', 'آلاف'];

    let words = '';
    let number = Math.floor(num);

    const toWords = (n: number): string => {
        if (n === 0) return '';
        let str = '';

        if (n >= 100) {
            str += hundreds[Math.floor(n / 100)] + ' ';
            n %= 100;
        }

        if (n > 0) {
            if (str !== '') str += 'و';
            if (n < 10) {
                str += ones[n];
            } else if (n < 20) {
                str += teens[n - 10];
            } else {
                str += tens[Math.floor(n / 10)];
                if (n % 10 > 0) {
                    str += ' و' + ones[n % 10];
                }
            }
        }
        return str.trim();
    };

    if (number >= 1000) {
        const thousandPart = Math.floor(number / 1000);
        if (thousandPart === 1) words += thousands[1];
        else if (thousandPart === 2) words += thousands[2];
        else if (thousandPart >= 3 && thousandPart <= 10) words += toWords(thousandPart) + ' ' + thousands[3];
        else words += toWords(thousandPart) + ' ' + thousands[1];
        
        number %= 1000;
        if (number > 0) words += ' و';
    }

    words += toWords(number);
    
    return words.trim();
};


// --- The Receipt Modal Component ---
export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({ transaction, student, collector, instituteLogoUrl, onClose }) => {
    const receiptRef = useRef<HTMLDivElement>(null);

    if (!transaction || !student) return null;

    const handlePrint = () => {
        window.print();
    };
    
    const amountInWords = numberToWords(transaction.credit);

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-center z-50 p-4" dir="rtl">
            {/* NEW: Component-specific print styles to override page size to A5 */}
            <style>
                {`
                    @media print {
                        html, body {
                            margin: 0;
                            padding: 0;
                        }
                        @page {
                            size: A5 landscape; /* Changed to landscape */
                            margin: 0.5cm; /* Reduced margin */
                        }
                        body {
                            -webkit-print-color-adjust: exact;
                            print-color-adjust: exact;
                            font-size: 8px; /* Slightly reduced base font size for print */
                        }
                        .printable-area {
                            padding: 0.5cm; /* Adjusted padding for print */
                        }
                        .text-sm {
                            font-size: 0.7rem; /* Adjusted specific text-sm elements */
                        }
                        .text-md {
                            font-size: 0.8rem; /* Adjusted specific text-md elements */
                        }
                        .text-lg {
                            font-size: 0.9rem; /* Adjusted specific text-lg elements */
                        }
                        .text-2xl {
                            font-size: 1.2rem; /* Adjusted specific text-2xl elements */
                        }
                        .h-16 {
                            height: 3rem; /* Reduced logo size */
                        }
                        .mt-12 {
                            margin-top: 1rem; /* Reduced margin-top for signature section */
                        }
                    }
                `}
            </style>
            <div className="report-modal-content bg-white rounded-xl shadow-2xl w-full max-w-xl flex flex-col">
                <div className="p-4 flex justify-between items-center border-b no-print">
                    <h2 className="text-xl font-bold text-theme-dark-primary">معاينة سند القبض</h2>
                    <div>
                        <button onClick={handlePrint} className="bg-delft-blue text-white font-semibold py-2 px-4 rounded-lg hover:bg-polynesian-blue text-sm ml-2">طباعة</button>
                        <button onClick={onClose} className="text-gray-500 hover:text-gray-800 text-2xl px-2">&times;</button>
                    </div>
                </div>

                <div ref={receiptRef} className="printable-area p-6 font-['Amiri']">
                    {/* Header Section */}
                    <div className="text-center border-b-2 border-black pb-2 mb-3">
                        <img src={instituteLogoUrl || "/شعار الاكاديمية-03.jpg"} alt="Institute Logo" className="h-16 mx-auto object-contain" />
                        <h1 className="text-2xl font-bold mt-2">سند قبض</h1>
                    </div>

                    {/* Details Section */}
                    <div className="space-y-3 text-sm">
                        <div className="flex justify-between">
                            <span className="font-semibold">رقم السند:</span>
                            <span>{transaction.sequence || transaction.id.slice(-6).toUpperCase()}</span>
                            <span className="font-semibold">التاريخ:</span>
                            <span>{transaction.transactionDate}</span>
                        </div>
                        
                        <div className="flex">
                            <span className="font-semibold w-28">استلمنا من السيد/ة:</span>
                            <span className="border-b flex-1 pr-2">{student.fullName}</span>
                        </div>

                        <div className="flex">
                            <span className="font-semibold w-28">مبلغاً وقدره:</span>
                            <span className="border-b flex-1 pr-2">{amountInWords} ريال فقط لا غير</span>
                        </div>

                        <div className="flex items-center">
                            <span className="font-semibold w-28">وذلك عن:</span>
                            <span className="border-b flex-1 pr-2">{transaction.description || `دفعة من حساب الطالب`}</span>
                        </div>
                        
                         <div className="flex items-center">
                            <span className="font-semibold w-28">المبلغ بالأرقام:</span>
                            <div className="border px-4 py-1 font-bold text-md">
                                {transaction.credit.toLocaleString()} ريال
                            </div>
                        </div>
                    </div>

                    {/* Signature Section */}
                    <div className="flex justify-around mt-12 pt-6">
                        <div className="text-center">
                            <p className="font-semibold">توقيع المستلم</p>
                            <p className="mt-2 text-sm">{collector?.collectorName || '.........................'}</p>
                        </div>
                        <div className="text-center">
                            <p className="font-semibold">توقيع الطالب</p>
                             <p className="mt-2 text-sm">.........................</p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};