// functions/src/index.ts
import { setGlobalOptions } from "firebase-functions/v2";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import {
    onDocumentUpdated,
} from "firebase-functions/v2/firestore";
import * as admin from "firebase-admin";
import * as logger from "firebase-functions/logger";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import { AmiriFont } from "./AmiriFont"; // Import the local font data

// Initialize the Firebase Admin SDK
admin.initializeApp();
const db = admin.firestore();

// Set global options for the functions
setGlobalOptions({ region: "us-central1", maxInstances: 10 });

// --- Interfaces for Type Safety ---
interface DailyBankSummaryRow {
    date: string;
    dayOfWeek: string;
    totalCredit: number;
    transactionCount: number;
    percentage: string;
}

interface BankReportTotals {
    totalCredit: number;
    transactionCount: number;
}

interface StudentForList {
    id: string;
    fullName: string;
    status: 'Active' | 'Inactive';
    branchId: string;
    nationalId?: string;
    phone?: string;
    enrollmentDate?: string;
    branchName?: string;
    createdBy?: string;
}

// Define the daily report generation limit for heavy reports
const HEAVY_REPORT_DAILY_LIMIT = 100;

// --- Secure Cloud Function for Initial Admin Signup ---
export const createAdminUserWithInvite = onCall(async (request) => {
    const { email, password, nameAr, invitationCode } = request.data;

    const defaultAdminPermissions = {
        permissions: {
            branches: { view: true, add: true, edit: true, delete: true },
            collectors: { view: true, add: true, edit: true, delete: true },
            batches: { view: true, add: true, edit: true, delete: true },
            students: { view: true, add: true, edit: true, delete: true, bulkAdd: true, viewReport: true },
            transactions: { view: true, add: true, edit: true, delete: true },
            banks: { view: true, add: true, edit: true, delete: true, bulkAdd: true },
            reports: { view: true },
        }
    };

    if (!email || !password || !nameAr || !invitationCode) {
        throw new HttpsError("invalid-argument", "Missing required fields for signup.");
    }
    if (password.length < 6) {
        throw new HttpsError("invalid-argument", "Password should be at least 6 characters long.");
    }

    const inviteRef = db.collection('invitations').doc('initial-admin-invite');

    try {
        await db.runTransaction(async (transaction) => {
            const inviteDoc = await transaction.get(inviteRef);
            if (!inviteDoc.exists || inviteDoc.data()?.code !== invitationCode) {
                throw new HttpsError("not-found", "Invalid or expired invitation code.");
            }
            transaction.delete(inviteRef);
        });

        const userRecord = await admin.auth().createUser({
            email: email,
            password: password,
            displayName: nameAr,
        });

        await db.collection("collectors").doc(userRecord.uid).set({
            collectorName: nameAr,
            email: email,
            role: 'Admin',
            createdBy: userRecord.uid,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            branchId: 'main',
        });

        await admin.auth().setCustomUserClaims(userRecord.uid, { role: 'Admin' });
        
        const permDocRef = db.collection("permissions").doc("Admin");
        await permDocRef.set(defaultAdminPermissions.permissions);

        logger.info(`Successfully created initial admin user ${userRecord.uid} and ensured 'Admin' permissions document exists.`);
        return { success: true, message: "Account and Admin role created successfully!" };

    } catch (error: any) {
        if (error.code === 'auth/email-already-exists') {
            throw new HttpsError("already-exists", "This email is already in use by another account.");
        }
        if (error instanceof HttpsError) {
            throw error;
        }
        logger.error("Error creating initial admin user:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the account.");
    }
});


// --- COMMON HELPER: Base CSS with embedded Amiri Font ---
const getBaseCss = () => `
    <style>
        @font-face {
            font-family: 'Amiri';
            src: url(data:font/truetype;charset=utf-8;base64,${AmiriFont}) format('truetype');
            font-weight: normal;
            font-style: normal;
        }
        body { 
            font-family: 'Amiri', sans-serif; 
            font-size: 10px; 
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        @page { 
            size: A4;
            margin: 1cm; 
        }
        table { 
            width: 100%; 
            border-collapse: collapse; 
            font-size: 8px;
        }
        thead, tfoot { 
            display: table-header-group; 
        }
        tr { 
            page-break-inside: avoid; 
        }
        .header { 
            text-align: center; 
            margin-bottom: 1rem; 
        }
        .header h1 { 
            font-size: 1.25rem; 
            font-weight: bold; 
        }
        .header h2 { 
            font-size: 1.125rem; 
        }
        .info-section { 
            display: grid; 
            grid-template-columns: repeat(2, minmax(0, 1fr)); 
            gap: 0.25rem 1rem; 
            background-color: #f9fafb; 
            padding: 0.5rem; 
            border-radius: 0.5rem; 
            margin-bottom: 1rem; 
            border: 1px solid #e5e7eb; 
        }
        .table-header { 
            background-color: #dbeafe !important;
        }
        .cell { 
            border: 1px solid #93c5fd;
            padding: 0.25rem; 
            text-align: center; 
            white-space: nowrap;
        }
        .text-right {
             text-align: right; 
        }
        .text-center { 
            text-align: center; 
        }
        .font-semibold { 
            font-weight: 600; 
        }
        .font-bold {
            font-weight: 700;
        }
        .color-orange { 
            color: #ea580c; 
        }
        .color-green { 
            color: #16a34a; 
        }
        .even-row:nth-child(even) { 
            background-color: #eff6ff !important;
        }
        .opening-balance-section {
            margin-bottom: 1rem;
            padding: 0.75rem;
            background-color: #f3f4f6;
            border-radius: 0.5rem;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
    </style>
`;

// --- HELPER to fetch and embed the institute logo ---
const getLogoAsDataUri = async (): Promise<string | null> => {
  try {
    const settingsDoc = await db.collection('settings').doc('system').get();
    if (!settingsDoc.exists) {
      logger.warn("Settings document not found, no logo will be used.");
      return null;
    }

    const logoUrl = settingsDoc.data()!.instituteLogoUrl;
    if (!logoUrl) {
      logger.warn("instituteLogoUrl not set in settings, no logo will be used.");
      return null;
    }

    const response = await fetch(logoUrl);
    if (!response.ok) {
      logger.error("Failed to fetch logo image from URL:", response.statusText);
      return null;
    }

    const imageBuffer = await response.arrayBuffer();
    const base64 = Buffer.from(imageBuffer).toString('base64');
    const mimeType = response.headers.get('content-type') || 'image/jpeg';

    return `data:${mimeType};base64,${base64}`;

  } catch (error) {
    logger.error("Error converting logo to Data URI:", error);
    return null;
  }
};



// --- HELPER for Quota Management ---
const checkAndIncrementQuota = async (userId: string, limit: number) => {
  // Get today's date in YYYY-MM-DD format for the document ID
  const today = new Date().toISOString().slice(0, 10);

  // Define the path to the user's daily usage document
  const usageDocRef = db.collection('usage').doc(userId).collection('dailyCounts').doc(today);

  try {
    await db.runTransaction(async (transaction) => {
      const usageDoc = await transaction.get(usageDocRef);

      if (!usageDoc.exists) {
        // If it's the first report of the day, create the document
        transaction.set(usageDocRef, { reportCount: 1 });
        return; // Quota check passes
      }

      const currentCount = usageDoc.data()?.reportCount || 0;
      if (currentCount >= limit) {
        // If the user has reached their limit, throw an error
        throw new HttpsError(
          'resource-exhausted', 
          `You have reached your daily limit of ${limit} reports.`
        );
      }

      // If the limit is not reached, increment the count
      transaction.update(usageDocRef, { reportCount: admin.firestore.FieldValue.increment(1) });
    });
  } catch (error) {
    // Re-throw the error so the calling function stops execution
    throw error;
  }
};

// --- HELPER for FullStudentReport ---
const generateHtmlForPdf = (studentInfo: any, reportData: any[]) => {
    const tableRows = reportData.map((entry, index) => `
        <tr class="even-row">
            <td class="cell text-center">${index + 1}</td>
            <td class="cell text-right">${entry.date}</td>
            <td class="cell text-right">${entry.description}</td>
            <td class="cell color-orange">${entry.debit > 0 ? entry.debit.toLocaleString() : '-'}</td>
            <td class="cell color-green">${entry.credit > 0 ? entry.credit.toLocaleString() : '-'}</td>
            <td class="cell font-semibold">${entry.runningBalance.toLocaleString()}</td>
        </tr>
    `).join('');
    
    const finalBalance = reportData.length > 0 ? reportData[reportData.length - 1].runningBalance : 0;
    const tableFooter = `
        <tfoot class="table-header">
            <tr>
                <td class="cell font-semibold text-center" colspan="3">الإجمالي</td>
                <td class="cell font-semibold color-orange">${(studentInfo.totalDebit || 0).toLocaleString()}</td>
                <td class="cell font-semibold color-green">${(studentInfo.totalCredit || 0).toLocaleString()}</td>
                <td class="cell font-semibold">${finalBalance.toLocaleString()}</td>
            </tr>
        </tfoot>
    `;

    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>Student Report</title>
            ${getBaseCss()}
            <style> @page { size: A4 portrait; } </style>
        </head>
        <body>
            <div class="header">
                <h1>تقرير الطالب الكامل</h1>
                <h2>${studentInfo.fullName}</h2>
            </div>
            <div class="info-section">
                <div><strong>الهوية:</strong> ${studentInfo.nationalId}</div>
                <div><strong>الهاتف:</strong> ${studentInfo.phone}</div>
                <div><strong>الفرع:</strong> ${studentInfo.branchName}</div>
                <div><strong>اسم الكورس:</strong> ${studentInfo.courseName}</div>
                <div><strong>تكلفة الكورس:</strong> ${(studentInfo.courseCost || 0).toLocaleString()}</div>
                <div><strong>تاريخ الإلتحاق:</strong> ${studentInfo.enrollmentDate}</div>
            </div>
            <table>
                <thead class="table-header">
                    <tr>
                        <th class="cell text-center">#</th>
                        <th class="cell text-right">التاريخ</th>
                        <th class="cell text-right">البيان</th>
                        <th class="cell text-right">مدين</th>
                        <th class="cell text-right">دائن</th>
                        <th class="cell text-right">الرصيد التراكمي</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRows}
                </tbody>
                ${tableFooter}
            </table>
            <div style="margin-top: 50px; padding-top: 20px; border-top: 1px solid #eaeaea; display: flex; justify-content: space-around; font-size: 11px; font-weight: bold; page-break-inside: avoid;">
                <div style="text-align: center;">
                    <p>توقيع المسؤول</p>
                  <div style="margin-top: 40px; border-bottom: 2px dotted #888; width: 200px;"></div>
                </div>
             <div style="text-align: center;">
                    <p>توقيع الطالب</p>
                    <div style="margin-top: 40px; border-bottom: 2px dotted #888; width: 200px;"></div>
             </div>
            </div>
        </body>
        </html>
    `;
};


// --- HELPER for StudentList Reports (All, ByBranch, ByCollector) ---
const generateHtmlForStudentList = (title: string, students: any[]) => {
    const tableRows = students.map((student, index) => `
        <tr class="even-row">
            <td class="cell text-center">${index + 1}</td>
            <td class="cell text-right">${student.fullName || ''}</td>
            <td class="cell text-center">${student.nationalId || '-'}</td>
            <td class="cell text-center">${student.phone || '-'}</td>
            <td class="cell text-right">${student.branchName || '-'}</td>
            <td class="cell text-center">${student.enrollmentDate || '-'}</td>
            <td class="cell text-center">${student.status === 'Active' ? 'نشط' : 'متوقف'}</td>
        </tr>
    `).join('');

    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>${title}</title>
            ${getBaseCss()}
             <style> @page { size: A4 portrait; } </style>
        </head>
        <body>
            <div class="header"><h1>${title}</h1></div>
            <table>
                <thead class="table-header">
                    <tr>
                        <th class="cell text-center">#</th>
                        <th class="cell text-right">اسم الطالب</th>
                        <th class="cell text-center">الهوية</th>
                        <th class="cell text-center">الهاتف</th>
                        <th class="cell text-right">الفرع</th>
                        <th class="cell text-center">تاريخ الإلتحاق</th>
                        <th class="cell text-center">الحالة</th>
                    </tr>
                </thead>
                <tbody>${tableRows}</tbody>
            </table>
        </body>
        </html>
    `;
};


// --- HELPER for StudentCard Report ---
// --- HELPER for StudentCard Report (REVISED with Table Layout) ---
// --- HELPER for StudentCard Report (REVISED with local Amiri Font) ---
const generateHtmlForStudentCard = (studentData: any, userName: string, instituteLogoUrl: string | null) => {
    const cardCss = `
        <style>
            /* 1. Define the 'Amiri' font using the local, embedded file */
            @font-face {
                font-family: 'Amiri';
                src: url(data:font/truetype;charset=utf-8;base64,${AmiriFont}) format('truetype');
                font-weight: normal;
                font-style: normal;
            }

            body {
                background-color: #fff;
                /* 2. Apply the 'Amiri' font and force correct rendering */
                font-family: 'Amiri', sans-serif;
                direction: rtl;
                unicode-bidi: embed;
            }
            .print-container { display: flex; justify-content: center; align-items: flex-start; width: 100%; height: 100vh; padding-top: 2cm; }
            .card-container { border: 1px solid #e0e0e0; border-radius: 12px; padding: 20px; width: 160mm; box-shadow: 0 4px 12px rgba(0,0,0,0.1); font-size: 12px; }
            .card-header { display: flex; align-items: center; justify-content: center; border-bottom: 1px solid #f0f0f0; padding-bottom: 12px; margin-bottom: 12px; position: relative; }
            .card-header h1 { font-size: 22px; font-weight: 700; margin: 0; color: #002347; }
            .logo-img { height: 50px; width: 50px; object-fit: contain; position: absolute; left: 0; top: 0; }
            .info-table { width: 100%; border-collapse: collapse; font-size: 14px; }
            .info-table td { padding: 8px; border-bottom: 1px solid #f0f0f0; }
            .info-table .label { font-weight: 700; color: #333; width: 15%; }
            .info-table .value { text-align: right; width: 35%; }
            .footer { display: flex; justify-content: space-between; margin-top: 16px; font-size: 9px; color: #888; border-top: 1px solid #f0f0f0; padding-top: 8px; }
            .color-green { color: #16a34a; font-weight: 700; }
            .color-red { color: #DC3545; font-weight: 700; }
        </style>
    `;

    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>Student Card</title>
            ${getBaseCss()}
            ${cardCss}
            <style> @page { size: A4 portrait; margin: 0; } </style>
        </head>
        <body>
             <div class="print-container">
                <div class="card-container">
                    <div class="card-header">
                        ${instituteLogoUrl ? `<img src="${instituteLogoUrl}" alt="Logo" class="logo-img" />` : ''}
                        <h1>بطاقة طالب</h1>
                    </div>
                    <table class="info-table">
                        <tbody>
                            <tr>
                                <td class="label">اسم الطالب:</td>
                                <td class="value">${studentData.fullName || 'N/A'}</td>
                                <td class="label">كود الطالب:</td>
                                <td class="value">${studentData.id?.substring(0, 8).toUpperCase() || 'N/A'}</td>
                            </tr>
                            <tr>
                                <td class="label">الفرع:</td>
                                <td class="value">${studentData.branchName || 'N/A'}</td>
                                <td class="label">رقم الهاتف:</td>
                                <td class="value">${studentData.phone || '-'}</td>
                            </tr>
                            <tr>
                                <td class="label">اسم الكورس:</td>
                                <td class="value">${studentData.courseName || 'N/A'}</td>
                                <td class="label">تكلفة الكورس:</td>
                                <td class="value">${(studentData.courseCost || 0).toLocaleString()}</td>
                            </tr>
                            <tr>
                                <td class="label">حالة الطالب:</td>
                                <td class="value ${studentData.status === 'Active' ? 'color-green' : 'color-red'}">${studentData.status === 'Active' ? 'مستمر' : 'متوقف'}</td>
                                <td class="label">نسبة السداد:</td>
                                <td class="value color-green">${(studentData.paidPercentage || '0.00') + '%'}</td>
                            </tr>
                        </tbody>
                    </table>
                    <div class="footer">
                        <span>طبع بواسطة: ${userName || 'غير معروف'}</span>
                        <span>${new Date().toLocaleDateString('ar-EG')}</span>
                    </div>
                    <div style="margin-top: 30px; padding-top: 15px; border-top: 1px solid #f0f0f0; display: flex; justify-content: space-around; font-size: 12px; font-weight: bold; page-break-inside: avoid;">
                      <div style="text-align: center;">
                        <p>توقيع المسؤول</p>
                        <div style="margin-top: 40px; border-bottom: 1px dotted #555; width: 200px;"></div>
                      </div>
                      <div style="text-align: center;">
                        <p>توقيع الطالب</p>
                        <div style="margin-top: 40px; border-bottom: 1px dotted #555; width: 200px;"></div>
                      </div>
                    </div>
                </div>
            </div>
        </body>
        </html>
    `;
};

// --- HELPER for Receipt PDF ---
const generateHtmlForReceipt = (transaction: any, student: any, collectorName: string) => {
    const receiptCss = `
        <style>
            @font-face {
                font-family: 'Amiri';
                src: url(data:font/truetype;charset=utf-8;base64,${AmiriFont}) format('truetype');
                font-weight: normal;
                font-style: normal;
            }
            body {
                font-family: 'Amiri', sans-serif;
                direction: rtl;
                unicode-bidi: embed;
                font-size: 12px;
                background-color: #fff;
            }
            .print-container { display: flex; justify-content: center; align-items: flex-start; width: 100%; padding-top: 2cm; }
            .receipt-container { border: 2px solid #333; border-radius: 8px; padding: 20px; width: 150mm; }
            .receipt-header { text-align: center; border-bottom: 1px dashed #666; padding-bottom: 10px; margin-bottom: 15px; }
            .receipt-header h1 { font-size: 22px; font-weight: 700; margin: 0; }
            .receipt-body { font-size: 14px; }
            .receipt-item { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f0f0f0; }
            .receipt-item strong { color: #333; }
            .receipt-footer { text-align: center; margin-top: 25px; padding-top: 15px; border-top: 1px dashed #666; }
            .receipt-footer p { margin: 4px 0; font-size: 12px; }
        </style>
    `;
    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>Receipt</title>
            ${getBaseCss()}
            ${receiptCss}
            <style> @page { size: A4 portrait; margin: 0; } </style>
        </head>
        <body>
            <div class="print-container">
                <div class="receipt-container">
                    <div class="receipt-header"><h1>سند قبض</h1></div>
                    <div class="receipt-body">
                        <div class="receipt-item"><strong>رقم السند:</strong><span>${transaction.sequence || transaction.id.substring(0, 6).toUpperCase()}</span></div>
                        <div class="receipt-item"><strong>التاريخ:</strong><span>${transaction.transactionDate}</span></div>
                        <div class="receipt-item"><strong>استلمنا من السيد/ة:</strong><span>${student.fullName}</span></div>
                        <div class="receipt-item"><strong>مبلغ وقدره:</strong><span>${transaction.credit.toLocaleString()} ريال</span></div>
                        <div class="receipt-item"><strong>البيان:</strong><span>${transaction.description || 'دفعة من الرسوم الدراسية'}</span></div>
                        <div class="receipt-item"><strong>طريقة السداد:</strong><span>${transaction.collectionMethod}</span></div>
                        <div class="receipt-item"><strong>الرصيد المتبقي:</strong><span>${(transaction.newRemainingBalance ?? student.remainingBalance).toLocaleString()} ريال</span></div>
                    </div>
                    <div class="receipt-footer">
                       <p><strong>المستلم:</strong> ${collectorName}</p>
                       <div style="margin-top: 30px; border-bottom: 1px dotted #333; width: 60%; margin-left: auto; margin-right: auto;"></div>
                       <p style="font-size: 10px;">التوقيع</p>
                       <p style="margin-top: 10px;"></p>
                    </div>
                </div>
            </div>
        </body>
        </html>
    `;
};

// --- COMMON PDF Generation Logic ---
// --- COMMON PDF Generation Logic (REVISED FOR COMPATIBILITY) ---
const generatePdfFromHtml = async (htmlContent: string, options: { landscape?: boolean; width?: string; height?: string; format?: any; } = {}) => {
    let browser = null;
    try {
        browser = await puppeteer.launch({
            // Add these arguments for serverless environment compatibility
            args: [
                ...chromium.args,
                '--no-sandbox',
                '--disable-setuid-sandbox',
            ],
            executablePath: await chromium.executablePath(),
            headless: true,
        });

        const page = await browser.newPage();
        await page.setContent(htmlContent, { waitUntil: 'domcontentloaded' });
        await page.emulateMediaType('print');

        const pdfBuffer = await page.pdf({
            printBackground: true,
            landscape: options.landscape || false,
            format: options.format,
            width: options.width,
            height: options.height,
        });

        return Buffer.from(pdfBuffer).toString('base64');
            } catch (error: any) { // Use 'any' to access all error properties
                // This will log the detailed, original error from Puppeteer to your Firebase logs
                logger.error("DETAILED PDF GENERATION FAILED:", {
                    message: error.message,
                    stack: error.stack,
                    name: error.name,
                });

                // This will send a more informative error back to your browser's console
                throw new HttpsError("internal", `PDF Generation Failed: ${error.message}`);
            }
};

// --- Full Student Report PDF Function ---
export const generateStudentReportPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "You must be logged in.");
    }
    const studentId = request.data.studentId;
    if (!studentId) {
        throw new HttpsError("invalid-argument", "The function must be called with a `studentId`.");
    }

    try {
        const studentDoc = await db.collection('students').doc(studentId).get();
        if (!studentDoc.exists) throw new HttpsError("not-found", "Student not found.");
        const student = studentDoc.data()!;

        const batchDoc = student.batchId ? await db.collection('batches').doc(student.batchId).get() : null;
        const branchDoc = student.branchId ? await db.collection('branches').doc(student.branchId).get() : null;
        
        const installmentEntries: any[] = [];
        const batchData = batchDoc?.data();
        if (batchData) {
            const monthlyInstallment = batchData.monthlyInstallment || 0;
            const finalInstallment = batchData.finalInstallment || 0;
            const sessionDurationMonths = parseInt(batchData.sessionDuration || '0', 10);
            const enrollmentDate = new Date(student.enrollmentDate);

            if (!isNaN(enrollmentDate.getTime()) && monthlyInstallment > 0 && sessionDurationMonths > 0) {
                 const settingsDoc = await db.collection('settings').doc('system').get();
                 const installmentPaymentDateSetting = settingsDoc.exists ? (settingsDoc.data()!.installmentPaymentDate || 1) : 1;

                for (let i = 0; i < sessionDurationMonths - 1; i++) {
                    const installmentDate = new Date(enrollmentDate);
                    installmentDate.setMonth(enrollmentDate.getMonth() + i + 1);
                    installmentDate.setDate(installmentPaymentDateSetting);
                    installmentEntries.push({ type: 'debit', date: installmentDate.toISOString().split('T')[0], description: `قسط شهر ${installmentDate.toLocaleString('ar-EG', { month: 'long', year: 'numeric' })}`, debit: monthlyInstallment, credit: 0 });
                }
                if (finalInstallment > 0) {
                    const finalInstallmentDate = new Date(enrollmentDate);
                    finalInstallmentDate.setMonth(enrollmentDate.getMonth() + sessionDurationMonths);
                    finalInstallmentDate.setDate(installmentPaymentDateSetting);
                    installmentEntries.push({ type: 'debit', date: finalInstallmentDate.toISOString().split('T')[0], description: 'القسط الأخير', debit: finalInstallment, credit: 0 });
                }
            }
        }

        const transactionsSnapshot = await db.collection('transactions').where('studentId', '==', studentId).orderBy('transactionDate', 'asc').get();
        const paymentEntries = transactionsSnapshot.docs.map(docSnap => {
            const t = docSnap.data();
            return { type: 'credit', date: t.transactionDate, description: t.description || t.collectionMethod, debit: 0, credit: t.credit || 0 };
        });

        const allEntries = [...installmentEntries, ...paymentEntries].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
            
        let runningBalance = 0;
        const reportData = allEntries.map(entry => { 
            runningBalance += (entry.debit - entry.credit); 
            return { ...entry, runningBalance }; 
        });

        const totalDebit = reportData.reduce((sum, entry) => sum + entry.debit, 0);
        const totalCredit = reportData.reduce((sum, entry) => sum + entry.credit, 0);

        const studentInfo = {
            fullName: student.fullName || 'N/A',
            nationalId: student.nationalId || '-',
            phone: student.phone || '-',
            branchName: branchDoc?.exists ? branchDoc.data()!.branchName : 'N/A',
            courseName: batchDoc?.exists ? batchDoc.data()!.sessionName : 'N/A',
            enrollmentDate: student.enrollmentDate || '-',
            courseCost: student.courseCost || 0,
            totalDebit: totalDebit,
            totalCredit: totalCredit,
        };
        
        const html = generateHtmlForPdf(studentInfo, reportData);
        const base64Pdf = await generatePdfFromHtml(html, { format: 'A4' });
        return { pdf: base64Pdf };

    } catch (error) {
        logger.error("Error in generateStudentReportPdf:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the full student report PDF.");
    }
});


// --- Generic Student List PDF Function (Refactored) ---
// --- Generic Student List PDF Function (REVISED with Detailed Logging) ---
// --- Generic Student List PDF Function (REVISED with Memory Increase & Quota) ---
export const generateStudentListPdf = onCall(
  { 
    timeoutSeconds: 300, 
    memory: "2GiB" // Increased memory to handle large data sets
  }, 
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError("unauthenticated", "You must be logged in.");

    const { title, filters } = request.data;
    if (!title || !filters) throw new HttpsError("invalid-argument", "Missing title or filters.");

    try {
        // 1. Enforce the daily quota before doing any work
        await checkAndIncrementQuota(request.auth.uid, HEAVY_REPORT_DAILY_LIMIT);

        // 2. Proceed with existing logic if quota check passes
        let studentsQuery: admin.firestore.Query = db.collection('students');

        if (filters.type === 'branch' && filters.branchId) {
            studentsQuery = studentsQuery.where('branchId', '==', filters.branchId);
        } else if (filters.type === 'collector' && filters.collectorId) {
            studentsQuery = studentsQuery.where('createdBy', '==', filters.collectorId);
        }

        if (filters.status) {
            studentsQuery = studentsQuery.where('status', '==', filters.status);
        }

        const studentsSnapshot = await studentsQuery.orderBy('fullName').get();
        const studentsData = studentsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as StudentForList));

        const branchesSnapshot = await db.collection('branches').get();
        const branchMap = new Map(branchesSnapshot.docs.map(doc => [doc.id, doc.data().branchName]));

        const enrichedStudents = studentsData.map(student => ({
            ...student,
            branchName: branchMap.get(student.branchId) || '-'
        }));

        const html = generateHtmlForStudentList(title, enrichedStudents);
        const pdf = await generatePdfFromHtml(html, { format: 'A4' });
        return { pdf };

    } catch (error: any) { 
        // If the quota was exceeded, its specific error will be caught here and sent to the client
        if (error instanceof HttpsError) {
          throw error;
        }
        logger.error("DETAILED STUDENT LIST PDF FAILED:", {
            message: error.message,
            stack: error.stack,
            name: error.name,
        });
        throw new HttpsError("internal", `Student List PDF Failed: ${error.message}`);
    }
});


// --- Student Card PDF Function ---
// --- Student Card PDF Function (REVISED with Data URI) ---
export const generateStudentCardPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
    const { studentId } = request.data;
    if (!studentId) throw new HttpsError("invalid-argument", "Missing studentId.");

    try {
        const studentDoc = await db.collection('students').doc(studentId).get();
        if (!studentDoc.exists) throw new HttpsError("not-found", "Student not found.");
        const student = studentDoc.data() as any;

        const batchDoc = student.batchId ? await db.collection('batches').doc(student.batchId).get() : null;
        const branchDoc = student.branchId ? await db.collection('branches').doc(student.branchId).get() : null;

        const transactionsSnapshot = await db.collection('transactions').where('studentId', '==', studentId).get();
        const totalCredit = transactionsSnapshot.docs.reduce((sum, doc) => sum + (doc.data().credit || 0), 0);

        const studentMonthlyInstallment = student.monthlyInstallment || batchDoc?.data()?.monthlyInstallment || 0;
        const effectiveMonthlyInstallment = (studentMonthlyInstallment > 0 ? studentMonthlyInstallment : 1);
        const effectiveCourseCost = (student.courseCost > 0 ? student.courseCost : 1);

        const reportStudentData = {
            ...student,
            id: studentDoc.id,
            branchName: branchDoc?.exists ? branchDoc.data()!.branchName : 'N/A',
            courseName: batchDoc?.exists ? batchDoc.data()!.sessionName : 'N/A',
            batchSymbol: batchDoc?.exists ? batchDoc.data()!.batchSymbol : 'N/A',
            courseDuration: batchDoc?.exists ? batchDoc.data()!.sessionDuration : 'N/A',
            paidAmount: totalCredit,
            paidInstallmentsCount: Math.floor(totalCredit / effectiveMonthlyInstallment),
            overdueInstallmentsCount: Math.ceil(student.remainingBalance / effectiveMonthlyInstallment),
            paidPercentage: ((totalCredit / effectiveCourseCost) * 100).toFixed(2),
            overduePercentage: ((student.remainingBalance / effectiveCourseCost) * 100).toFixed(2),
        };

        const callerDoc = await db.collection('collectors').doc(request.auth.uid).get();
        const callerName = callerDoc.exists ? callerDoc.data()!.collectorName : "غير معروف";

        // Use the new helper function to get the logo
        const embeddedLogo = await getLogoAsDataUri();

        const html = generateHtmlForStudentCard(reportStudentData, callerName, embeddedLogo);
        const pdf = await generatePdfFromHtml(html, { format: 'A4' }); 
        return { pdf };

    } catch (error) {
        logger.error("Error in generateStudentCardPdf:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the student card PDF.");
    }
});


// --- HELPER for StudentStatementReport ---
const generateHtmlForStudentStatement = (studentInfo: any, reportData: any[], summary: any) => {
    const infoRows = `
        <div style="display: grid; grid-template-columns: 1fr 2fr 1fr 2fr; gap: 4px;">
            <strong style="grid-column: 1 / 2;">كود الطالب:</strong>
            <span style="grid-column: 2 / 3;">${studentInfo.studentCode}</span>
            <strong style="grid-column: 3 / 4;">اسم الطالب:</strong>
            <span style="grid-column: 4 / 5;">${studentInfo.fullName}</span>
            <strong style="grid-column: 1 / 2;">اسم الكورس:</strong>
            <span style="grid-column: 2 / 3;">${studentInfo.courseName}</span>
            <strong style="grid-column: 3 / 4;">رقم الهاتف:</strong>
            <span style="grid-column: 4 / 5;">${studentInfo.phone}</span>
            <strong style="grid-column: 1 / 2;">رمز الدفعة:</strong>
            <span style="grid-column: 2 / 3;">${studentInfo.batchSymbol}</span>
            <strong style="grid-column: 3 / 4;">تكلفة الكورس:</strong>
            <span style="grid-column: 4 / 5;">${studentInfo.courseCost.toLocaleString()}</span>
            <strong style="grid-column: 1 / 2;">حالة الطالب:</strong>
            <span style="grid-column: 2 / 3;">${studentInfo.studentStatus}</span>
            <strong style="grid-column: 3 / 4;">الدفعة الشهرية:</strong>
            <span style="grid-column: 4 / 5;">${studentInfo.monthlyInstallment.toLocaleString()}</span>
        </div>
    `;

    const tableRows = reportData.map(entry => `
        <tr class="even-row">
            <td class="cell text-center">${entry.date}</td>
            <td class="cell text-right">${entry.description}</td>
            <td class="cell color-orange font-semibold">${entry.debit > 0 ? entry.debit.toLocaleString() : '-'}</td>
            <td class="cell color-green font-semibold">${entry.credit > 0 ? entry.credit.toLocaleString() : '-'}</td>
            <td class="cell font-bold">${entry.balance.toLocaleString()}</td>
        </tr>
    `).join('');

    const summaryRows = `
        <div style="width: 33%; margin-right: auto; text-align: right; font-size: 9px;">
            <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #eee; padding: 4px; background-color: #f9fafb;">
                <strong>إجمالي المدين خلال الفترة:</strong>
                <span class="color-orange">${summary.totalDebitInPeriod.toLocaleString()}</span>
            </div>
            <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #eee; padding: 4px; background-color: #f9fafb;">
                <strong>إجمالي الدائن خلال الفترة:</strong>
                <span class="color-green">${summary.totalCreditInPeriod.toLocaleString()}</span>
            </div>
            <div style="display: flex; justify-content: space-between; padding: 4px; background-color: #f3f4f6;">
                <strong style="font-size: 11px;">الرصيد الختامي:</strong>
                <span style="font-size: 11px;" class="font-bold">${summary.finalBalance.toLocaleString()}</span>
            </div>
        </div>
    `;

    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>Student Statement</title>
            ${getBaseCss()}
            <style> @page { size: A4 portrait; } </style>
        </head>
        <body>
            <div class="header"><h1>كشف حساب طالب</h1></div>
            <div class="info-section">${infoRows}</div>
            <div class="opening-balance-section">
                <span class="font-bold">الرصيد الافتتاحي:</span>
                <span class="font-bold">${summary.openingBalance.toLocaleString()}</span>
            </div>
            <table>
                <thead class="table-header">
                    <tr>
                        <th class="cell text-center" style="width: 15%;">التاريخ</th>
                        <th class="cell text-right" style="width: 40%;">البيان</th>
                        <th class="cell text-right" style="width: 15%;">مدين</th>
                        <th class="cell text-right" style="width: 15%;">دائن</th>
                        <th class="cell text-right" style="width: 15%;">الرصيد التراكمي</th>
                    </tr>
                </thead>
                <tbody>${tableRows}</tbody>
            </table>
            <div style="margin-top: 1rem;">${summaryRows}</div>
            <div style="margin-top: 50px; padding-top: 20px; border-top: 1px solid #eaeaea; display: flex; justify-content: space-around; font-size: 11px; font-weight: bold; page-break-inside: avoid;">
                <div style="text-align: center;">
                    <p>توقيع المسؤول</p>
                  <div style="margin-top: 40px; border-bottom: 2px dotted #888; width: 200px;"></div>
                </div>
             <div style="text-align: center;">
                    <p>توقيع الطالب</p>
                    <div style="margin-top: 40px; border-bottom: 2px dotted #888; width: 200px;"></div>
             </div>
            </div>            
        </body>
        </html>
    `;
};


// --- Student Statement PDF Function ---
export const generateStudentStatementPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");

    const { studentId, startDate, endDate } = request.data;
    if (!studentId) throw new HttpsError("invalid-argument", "studentId is required.");

    try {
        const studentDoc = await db.collection('students').doc(studentId).get();
        if (!studentDoc.exists) throw new HttpsError("not-found", "Student not found.");
        const studentData: any = studentDoc.data();

        const batchDoc = studentData.batchId ? await db.collection('batches').doc(studentData.batchId).get() : null;
        const batchData = batchDoc?.data();

        const debitEntries: any[] = [];
        if (batchData) {
            const monthlyInstallment = batchData.monthlyInstallment || 0;
            const finalInstallment = batchData.finalInstallment || 0;
            const sessionDurationMonths = parseInt(batchData.sessionDuration || '0', 10);
            const enrollmentDate = new Date(studentData.enrollmentDate);

            if (!isNaN(enrollmentDate.getTime()) && monthlyInstallment > 0 && sessionDurationMonths > 0) {
                 const settingsDoc = await db.collection('settings').doc('system').get();
                 const installmentPaymentDateSetting = settingsDoc.exists ? (settingsDoc.data()!.installmentPaymentDate || 1) : 1;

                for (let i = 0; i < sessionDurationMonths - 1; i++) {
                    const installmentDate = new Date(enrollmentDate);
                    installmentDate.setMonth(enrollmentDate.getMonth() + i + 1);
                    installmentDate.setDate(installmentPaymentDateSetting);
                    debitEntries.push({ date: installmentDate.toISOString().split('T')[0], description: `قسط شهر ${installmentDate.toLocaleString('ar-EG', { month: 'long', year: 'numeric' })}`, debit: monthlyInstallment, credit: 0 });
                }
                if (finalInstallment > 0) {
                     const finalInstallmentDate = new Date(enrollmentDate);
                     finalInstallmentDate.setMonth(enrollmentDate.getMonth() + sessionDurationMonths);
                     finalInstallmentDate.setDate(installmentPaymentDateSetting);
                     debitEntries.push({ date: finalInstallmentDate.toISOString().split('T')[0], description: 'القسط الأخير', debit: finalInstallment, credit: 0 });
                }
            }
        }
        
        const transSnapshot = await db.collection('transactions').where('studentId', '==', studentId).orderBy('transactionDate', 'asc').get();
        const creditEntries = transSnapshot.docs.map(d => ({ id: d.id, date: d.data().transactionDate, description: d.data().description || d.data().collectionMethod, credit: d.data().credit || 0, debit: 0 }));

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
        const reportData = transactionsInPeriod.map(entry => {
            runningBalance += (entry.debit - entry.credit);
            return { ...entry, balance: runningBalance };
        });

        const studentInfo = {
            fullName: studentData.fullName,
            phone: studentData.phone,
            courseName: batchData?.sessionName || 'N/A',
            courseCost: studentData.courseCost,
            studentCode: studentDoc.id.substring(0, 8).toUpperCase(),
            monthlyInstallment: batchData?.monthlyInstallment || 0,
            batchSymbol: batchData?.batchSymbol || 'N/A',
            studentStatus: (studentData.status === 'Active' ? 'نشط' : 'متوقف'),
        };
        const summary = {
            openingBalance: openingBalance,
            totalCreditInPeriod: transactionsInPeriod.reduce((sum, e) => sum + e.credit, 0),
            totalDebitInPeriod: transactionsInPeriod.reduce((sum, e) => sum + e.debit, 0),
            finalBalance: runningBalance,
        };

        const html = generateHtmlForStudentStatement(studentInfo, reportData, summary);
        const pdf = await generatePdfFromHtml(html, { format: 'A4' });
        return { pdf };

    } catch (error) {
        logger.error("Error generating student statement PDF:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the statement PDF.");
    }
});


// --- Daily Collectors Report PDF Helper ---
const generateHtmlForDailyReport = (reportData: any[], totals: any, selectedDate: string, callerName: string) => {
    const tableHeader = `
        <thead class="table-header">
            <tr>
                ${['م', 'اسم المحصل', 'عدد الطلاب', 'المدينة', 'القسط الشهري', 'المتأخرات', 'اجمالي المحفظة', 'اجمالي محصل', 'المتأخر', 'م المتأخرات', 'م الشهري', 'عدد الأقساط', 'ن القسط', 'ن السداد'].map(header => `<th class="cell">${header}</th>`).join('')}
            </tr>
        </thead>
    `;

    const tableRows = reportData.map((row, index) => `
        <tr class="even-row">
            <td class="cell">${index + 1}</td>
            <td class="cell text-right">${row.collectorName}</td>
            <td class="cell">${row.studentCount}</td>
            <td class="cell">${row.city}</td>
            <td class="cell">${row.monthlyInstallmentTotal.toLocaleString()}</td>
            <td class="cell">${row.overdueTotal.toLocaleString()}</td>
            <td class="cell">${row.totalPortfolio.toLocaleString()}</td>
            <td class="cell color-green font-semibold">${row.totalCollected.toLocaleString()}</td>
            <td class="cell color-orange font-semibold">${row.remainingDue.toLocaleString()}</td>
            <td class="cell">${row.overduePercentage}</td>
            <td class="cell">${row.monthlyCollectedPercentage}</td>
            <td class="cell">${row.installmentsPaidCount.toFixed(2)}</td>
            <td class="cell">${row.installmentProgressPercentage}</td>
            <td class="cell">${row.paymentProgressPercentage}</td>
        </tr>
    `).join('');

    const tableFooter = `
        <tfoot class="table-header font-bold">
            <tr>
                <td class="cell" colspan="2">الإجمالي</td>
                <td class="cell">${totals.studentCount}</td>
                <td class="cell"></td>
                <td class="cell">${totals.monthlyInstallmentTotal.toLocaleString()}</td>
                <td class="cell">${totals.overdueTotal.toLocaleString()}</td>
                <td class="cell">${totals.totalPortfolio.toLocaleString()}</td>
                <td class="cell">${totals.totalCollected.toLocaleString()}</td>
                <td class="cell">${totals.remainingDue.toLocaleString()}</td>
                <td class="cell">${totals.overduePercentage}</td>
                <td class="cell">${totals.monthlyCollectedPercentage}</td>
                <td class="cell">${totals.installmentsPaidCount.toFixed(2)}</td>
                <td class="cell"></td>
                <td class="cell">${totals.paymentProgressPercentage}</td>
            </tr>
        </tfoot>
    `;

    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>Daily Collectors Report</title>
            ${getBaseCss()}
            <style> @page { size: A4 landscape; } </style>
        </head>
        <body>
            <div class="header">
                <h1>التقرير اليومي للمحصلين</h1>
                <h2>حتى تاريخ: ${selectedDate}</h2>
            </div>
            <table>
                ${tableHeader}
                <tbody>${tableRows}</tbody>
                ${tableFooter}
            </table>
                <div style="margin-top: 50px; padding-top: 20px; border-top: 1px solid #eaeaea; display: flex; justify-content: space-around; font-size: 11px; font-weight: bold; page-break-inside: avoid;">
                <div style="text-align: center;">
                    <p>توقيع المسؤول</p>
                    <div style="margin-top: 40px; border-bottom: 2px dotted #888; width: 200px;"></div>
                </div>
                <div style="text-align: center;">
                    <p>توقيع الطالب</p>
                    <div style="margin-top: 40px; border-bottom: 2px dotted #888; width: 200px;"></div>
                </div>
                </div>
             <div style="margin-top: 2rem; font-size: 9px;">
                <span>طبع بواسطة: ${callerName}</span>
            </div>
        </body>
        </html>
    `;
};


// --- Daily Collectors Report PDF Function (Corrected Logic) ---
interface DailyReportStudent { id: string; createdBy?: string; remainingBalance?: number; }
interface DailyReportCollector { id: string; collectorName?: string; branchId?: string; }
interface DailyReportBranch { id: string; city?: string; }
interface DailyReportTransaction { studentId?: string; credit?: number; }

export const generateDailyReportPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
    
    const { selectedDate } = request.data;
    if (!selectedDate) throw new HttpsError("invalid-argument", "A `selectedDate` must be provided.");

    try {
        const settingsDoc = await db.collection('settings').doc('system').get();
        const cycleDay = settingsDoc.exists ? settingsDoc.data()!.installmentPaymentDate : 25;
        const systemMonthlyInstallment = settingsDoc.exists ? settingsDoc.data()!.monthlyDebit : 1;

        const collectorsSnapshot = await db.collection("collectors").get();
        const studentsSnapshot = await db.collection("students").get();
        const branchesSnapshot = await db.collection("branches").get();
        
        const collectors: DailyReportCollector[] = collectorsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        const students: DailyReportStudent[] = studentsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        const branches: DailyReportBranch[] = branchesSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        const branchMap = new Map(branches.map(b => [b.id, b.city]));

        const userDate = new Date(selectedDate);
        let reportStartDate = new Date(userDate);
        if (userDate.getDate() < cycleDay) {
            reportStartDate.setMonth(reportStartDate.getMonth() - 1);
        }
        reportStartDate.setDate(cycleDay);

        const transactionsSnapshot = await db.collection("transactions")
            .where("transactionDate", ">=", reportStartDate.toISOString().split('T')[0])
            .where("transactionDate", "<=", selectedDate)
            .get();
        const transactions: DailyReportTransaction[] = transactionsSnapshot.docs.map(d => d.data());

        const reportData = collectors.map(collector => {
            const collectorStudents = students.filter(s => s.createdBy === collector.id);
            const studentCount = collectorStudents.length;
            const studentIds = new Set(collectorStudents.map(s => s.id));
            
            const overdueTotal = collectorStudents.reduce((sum, s) => sum + (s.remainingBalance || 0), 0);
            const totalCollected = transactions.filter(t => t.studentId && studentIds.has(t.studentId)).reduce((sum, t) => sum + (t.credit || 0), 0);
            
            const totalPortfolio = totalCollected + overdueTotal;
            const monthlyInstallmentTotal = totalPortfolio - overdueTotal; // This logic seems incorrect but matches the client
            const remainingDue = totalPortfolio - totalCollected;
            const installmentsPaidCount = systemMonthlyInstallment > 0 ? (studentCount / systemMonthlyInstallment) : 0;

            return {
                collectorName: collector.collectorName || 'N/A',
                studentCount: studentCount,
                city: branchMap.get(collector.branchId || '') || 'N/A',
                monthlyInstallmentTotal: monthlyInstallmentTotal,
                overdueTotal: overdueTotal,
                totalPortfolio: totalPortfolio,
                totalCollected: totalCollected,
                remainingDue: remainingDue,
                overduePercentage: totalPortfolio > 0 ? `${Math.round((remainingDue / totalPortfolio) * 100)}%` : '0%',
                monthlyCollectedPercentage: monthlyInstallmentTotal > 0 ? `${Math.round((totalCollected / monthlyInstallmentTotal) * 100)}%` : '0%',
                installmentsPaidCount: installmentsPaidCount,
                installmentProgressPercentage: 'N/A', // As per client code
                paymentProgressPercentage: totalPortfolio > 0 ? `${Math.round((totalCollected / totalPortfolio) * 100)}%` : '0%',
            };
        });

        const totals = reportData.reduce((acc, row) => {
            acc.studentCount += row.studentCount;
            acc.monthlyInstallmentTotal += row.monthlyInstallmentTotal;
            acc.overdueTotal += row.overdueTotal;
            acc.totalPortfolio += row.totalPortfolio;
            acc.totalCollected += row.totalCollected;
            acc.remainingDue += row.remainingDue;
            acc.installmentsPaidCount += row.installmentsPaidCount;
            return acc;
        }, { studentCount: 0, monthlyInstallmentTotal: 0, overdueTotal: 0, totalPortfolio: 0, totalCollected: 0, remainingDue: 0, installmentsPaidCount: 0 });
        
        const finalTotals = {
            ...totals,
            overduePercentage: totals.totalPortfolio > 0 ? `${Math.round((totals.remainingDue / totals.totalPortfolio) * 100)}%` : '0%',
            monthlyCollectedPercentage: totals.monthlyInstallmentTotal > 0 ? `${Math.round((totals.totalCollected / totals.monthlyInstallmentTotal) * 100)}%` : '0%',
            paymentProgressPercentage: totals.totalPortfolio > 0 ? `${Math.round((totals.totalCollected / totals.totalPortfolio) * 100)}%` : '0%',
        };

        const callerDoc = await db.collection('collectors').doc(request.auth.uid).get();
        const callerName = callerDoc.exists ? callerDoc.data()!.collectorName : "غير معروف";

        const html = generateHtmlForDailyReport(reportData, finalTotals, selectedDate, callerName);
        const pdf = await generatePdfFromHtml(html, { landscape: true });
        return { pdf };

    } catch (error) {
        logger.error("Error generating daily report PDF:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the daily report PDF.");
    }
});


// --- HELPER for Bank Summary Report ---
const generateHtmlForBankSummaryReport = (reportData: DailyBankSummaryRow[], totals: BankReportTotals, startDate: string, endDate: string) => {
    const tableHeader = `
        <thead class="table-header">
            <tr>
                <th class="cell text-right" style="width: 20%;">التاريخ</th>
                <th class="cell text-right" style="width: 15%;">اليوم</th>
                <th class="cell text-right" style="width: 25%;">مجموع التحويلات الواردة للبنك</th>
                <th class="cell text-center" style="width: 20%;">عدد التحويلات الواردة للبنك</th>
                <th class="cell text-right" style="width: 20%;">نسبة من إجمالي التحويلات</th>
            </tr>
        </thead>`;

    const tableRows = reportData.map(entry => `
        <tr class="even-row">
            <td class="cell text-right">${entry.date}</td>
            <td class="cell text-right">${entry.dayOfWeek}</td>
            <td class="cell text-right font-semibold color-green">${(entry.totalCredit || 0).toLocaleString()}</td>
            <td class="cell text-center">${entry.transactionCount}</td>
            <td class="cell text-right">${entry.percentage}</td>
        </tr>
    `).join('');

    const tableFooter = `
        <tfoot class="table-header font-bold">
            <tr>
                <td class="cell text-center" colspan="2">المجموع</td>
                <td class="cell text-right">${(totals.totalCredit || 0).toLocaleString()}</td>
                <td class="cell text-center">${totals.transactionCount}</td>
                <td class="cell text-right">100.00%</td>
            </tr>
        </tfoot>`;

    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>Daily Bank Summary Report</title>
            ${getBaseCss()}
            <style>@page { size: A4 portrait; }</style>
        </head>
        <body>
            <div class="header">
                <h1>ملخص التحويلات البنكية اليومي</h1>
                <h2>للفترة من ${startDate} إلى ${endDate}</h2>
            </div>
            <table>
                ${tableHeader}
                <tbody>${tableRows}</tbody>
                ${tableFooter}
            </table>
        </body>
        </html>
    `;
};

// --- Bank Transactions Report PDF Function ---
export const generateBankReportPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
    
    const { startDate, endDate } = request.data;
    if (!startDate || !endDate) throw new HttpsError("invalid-argument", "A `startDate` and `endDate` must be provided.");

    try {
        const banksQuery = db.collection('banks')
            .where('transactionDate', '>=', startDate)
            .where('transactionDate', '<=', endDate)
            .orderBy('transactionDate', 'asc');
            
        const querySnapshot = await banksQuery.get();
        const transactions = querySnapshot.docs.map(doc => doc.data());
        
        const incomingTransfers = transactions.filter(t => (t.credit || 0) > 0);
        
        const grandTotalCredit = incomingTransfers.reduce((sum, t) => sum + (t.credit || 0), 0);

        const dailySummary = new Map<string, { totalCredit: number; transactionCount: number }>();

        incomingTransfers.forEach(t => {
            const date = t.transactionDate;
            const currentDay = dailySummary.get(date) || { totalCredit: 0, transactionCount: 0 };
            currentDay.totalCredit += (t.credit || 0);
            currentDay.transactionCount += 1;
            dailySummary.set(date, currentDay);
        });

        const reportData: DailyBankSummaryRow[] = Array.from(dailySummary.entries()).map(([date, data]) => {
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

        const totals: BankReportTotals = {
            totalCredit: grandTotalCredit,
            transactionCount: incomingTransfers.length
        };
        
        const html = generateHtmlForBankSummaryReport(reportData, totals, startDate, endDate);
        const pdf = await generatePdfFromHtml(html, { format: 'A4' });
        return { pdf };

    } catch (error) {
        logger.error("Error generating bank summary report PDF:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the bank summary report PDF.");
    }
});


// --- Receipt PDF Function ---
export const generateReceiptPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
    const { transactionId } = request.data;
    if (!transactionId) throw new HttpsError("invalid-argument", "Missing transactionId.");

    try {
        const transactionDoc = await db.collection('transactions').doc(transactionId).get();
        if (!transactionDoc.exists) throw new HttpsError("not-found", "Transaction not found.");
        const transactionData = transactionDoc.data()!;

        const studentDoc = await db.collection('students').doc(transactionData.studentId).get();
        if (!studentDoc.exists) throw new HttpsError("not-found", "Associated student not found.");
        const studentData = studentDoc.data()!;

        const collectorDoc = await db.collection('collectors').doc(transactionData.collectorId).get();
        const collectorName = collectorDoc.exists ? collectorDoc.data()!.collectorName : 'غير معروف';

        const html = generateHtmlForReceipt(transactionData, studentData, collectorName);
        const pdf = await generatePdfFromHtml(html, { format: 'A4' });
        return { pdf };

    } catch (error) {
        logger.error("Error generating receipt PDF:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the receipt PDF.");
    }
});

export const createCollectorUser = onCall(async (request) => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "You must be logged in to perform this action.");
    }
    const callerUid = request.auth.uid;
    const callerDocRef = db.collection("collectors").doc(callerUid);
    
    try {
        const callerDoc = await callerDocRef.get();
        if (!callerDoc.exists || callerDoc.data()?.role !== "Admin") {
            throw new HttpsError("permission-denied", "You do not have permission to create new users.");
        }
    } catch (error) {
        logger.error("Admin check failed", error);
        throw new HttpsError("internal", "Failed to verify your user role.");
    }
    
    const { email, password, collectorName, role, branchId, collectorCode } = request.data;
    if (!(email && password && collectorName && role && branchId && collectorCode)) {
         throw new HttpsError("invalid-argument", "Missing required fields for the new user.");
    }
    try {
        const userRecord = await admin.auth().createUser({
            email: email,
            password: password,
            displayName: collectorName,
        });
        await db.collection("collectors").doc(userRecord.uid).set({
            collectorName, 
            collectorCode, 
            email, 
            branchId,
            role,
            createdBy: callerUid,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        await admin.auth().setCustomUserClaims(userRecord.uid, { role: role });
        logger.info(`Custom claim 'role' set to '${role}' for user ${userRecord.uid}`);
        return { success: true, message: "User created successfully! Please set their permissions.", uid: userRecord.uid };
    } catch (error: any) {
        if (error.code === 'auth/email-already-exists') {
             throw new HttpsError("already-exists", "This email is already in use by another account.");
        }
        logger.error("Error creating user:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the user.");
    }
});

export const onCollectorRoleChange = onDocumentUpdated("collectors/{collectorId}", async (event) => {
    if (!event.data) {
        logger.info("No data in event for collector update. Skipping custom claim update.");
        return null;
    }
    const collectorId = event.params.collectorId;
    const beforeData = event.data.before.data();
    const afterData = event.data.after.data();

    if (beforeData.role === afterData.role) {
        logger.info(`Collector ${collectorId} role did not change. Skipping custom claim update.`);
        return null;
    }
    const newRole = afterData.role;
    try {
        await admin.auth().setCustomUserClaims(collectorId, { role: newRole });
        logger.info(`Custom claim 'role' set to '${newRole}' for collector ${collectorId}.`);
        await admin.auth().revokeRefreshTokens(collectorId);
        logger.info(`Refresh tokens revoked for collector ${collectorId} to force claim propagation.`);
    } catch (error) {
        logger.error(`Failed to set custom claims or revoke refresh tokens for collector ${collectorId}:`, error);
    }
    return null;
});

export const bulkAddBanks = onCall(async (request) => {
  if (!request.auth) { throw new HttpsError("unauthenticated", "Authentication required."); }
  const banks = request.data.banks;
  const createdBy = request.auth.uid;
  if (!Array.isArray(banks) || banks.length === 0) { throw new HttpsError("invalid-argument", "'banks' must be a non-empty array.");}
  const batch = db.batch();
  banks.forEach((bank: any) => {
    const { validationStatus, validationErrors, ...bankData } = bank;
    const docRef = db.collection("banks").doc();
    batch.set(docRef, { ...bankData, createdBy: createdBy, createdAt: admin.firestore.FieldValue.serverTimestamp() });
  });
  try {
    await batch.commit();
    return { status: "success", message: `Successfully added ${banks.length} bank entries.` };
  } catch (error) {
    logger.error("Error committing batch:", error);
    throw new HttpsError("internal", "Internal error while adding bank entries.");
  }
});