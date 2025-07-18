// functions/src/index.ts
import { setGlobalOptions } from "firebase-functions/v2";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import {
    onDocumentCreated,
    onDocumentUpdated,
    onDocumentDeleted,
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

// --- Interfaces for Reports ---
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

// --- [NEW] Secure Cloud Function for Initial Admin Signup ---
export const createAdminUserWithInvite = onCall(async (request) => {
    const { email, password, nameAr, invitationCode } = request.data;

    // --- 1. Define the default permissions for a new Admin role ---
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

    // --- 2. Basic Validation ---
    if (!email || !password || !nameAr || !invitationCode) {
        throw new HttpsError("invalid-argument", "Missing required fields for signup.");
    }
    if (password.length < 6) {
        throw new HttpsError("invalid-argument", "Password should be at least 6 characters long.");
    }

    const inviteRef = db.collection('invitations').doc('initial-admin-invite');

    try {
        // --- 3. Atomic Transaction to Verify and Consume the Invite Code ---
        await db.runTransaction(async (transaction) => {
            const inviteDoc = await transaction.get(inviteRef);
            if (!inviteDoc.exists || inviteDoc.data()?.code !== invitationCode) {
                throw new HttpsError("not-found", "Invalid or expired invitation code.");
            }
            transaction.delete(inviteRef);
        });

        // --- 4. If Transaction Succeeds, Create the User ---
        const userRecord = await admin.auth().createUser({
            email: email,
            password: password,
            displayName: nameAr,
        });

        // --- 5. Create the User's Profile in Firestore ---
        await db.collection("collectors").doc(userRecord.uid).set({
            collectorName: nameAr,
            email: email,
            role: 'Admin',
            createdBy: userRecord.uid,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            branchId: 'main',
        });

        // --- 6. Set Custom Claim for Admin Role ---
        await admin.auth().setCustomUserClaims(userRecord.uid, { role: 'Admin' });
        
        // --- 7. (FIXED) Create the Admin permissions document in the 'permissions' collection ---
        const permDocRef = db.collection("permissions").doc("Admin");
        // Save only the inner permissions object to match the frontend's expected structure
        await permDocRef.set(defaultAdminPermissions.permissions);

        logger.info(`Successfully created initial admin user ${userRecord.uid} and ensured 'Admin' permissions document exists.`);
        return { success: true, message: "Account and Admin role created successfully!" };

    } catch (error: any) {
        // Handle specific errors
        if (error.code === 'auth/email-already-exists') {
            throw new HttpsError("already-exists", "This email is already in use by another account.");
        }
        if (error instanceof HttpsError) {
            throw error; // Re-throw HttpsError
        }
        // Generic error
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
            size: A4 landscape;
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
const generateHtmlForStudentCard = (studentData: any, userName: string, userPhotoURL: string | null) => {
    const cardCss = `
        <style>
             body { background-color: #fff; }
            .card-container {
                border: 1px solid #ccc;
                border-radius: 8px;
                padding: 12px;
                width: 280px;
                font-size: 9px;
            }
            .card-header { text-align: center; margin-bottom: 8px; }
            .card-header h1 { font-size: 11px; font-weight: bold; }
            .profile-img { margin: 0 auto; height: 40px; width: 40px; border-radius: 9999px; object-fit: cover; margin-bottom: 4px; }
            .card-grid {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 0px 4px;
                font-size: 8px;
                border: 1px solid #e5e7eb;
            }
            .grid-item {
                display: flex;
                justify-content: space-between;
                align-items: center;
                background-color: #f9fafb;
                padding: 2px;
                border: 1px solid #e5e7eb;
            }
            .grid-item strong { color: #333; }
            .footer {
                display: flex;
                justify-content: space-between;
                margin-top: 8px;
                font-size: 7px;
                color: #6b7280;
                border-top: 1px solid #eee;
                padding-top: 4px;
            }
            .color-green { color: #16a34a; }
            .color-red { color: #DC3545; }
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
             <style> @page { size: A4 portrait; margin: 0.5cm; } </style>
        </head>
        <body>
            <div class="card-container">
                <div class="card-header">
                    ${userPhotoURL ? `<img src="${userPhotoURL}" alt="Profile" class="profile-img" />` : ''}
                    <h1>بطاقة طالب</h1>
                </div>
                <div class="card-grid">
                    <div class="grid-item"><strong>كود الطالب:</strong><span>${studentData.id?.substring(0, 8).toUpperCase() || 'N/A'}</span></div>
                    <div class="grid-item"><strong>اسم الطالب:</strong><span>${studentData.fullName || 'N/A'}</span></div>
                    <div class="grid-item"><strong>رقم الهاتف:</strong><span>${studentData.phone || '-'}</span></div>
                    <div class="grid-item"><strong>تصنيف الطالب:</strong><span>${studentData.status === 'Active' ? 'مستمر' : 'متوقف'}</span></div>
                    <div class="grid-item"><strong>الفرع:</strong><span>${studentData.branchName || 'N/A'}</span></div>
                    <div class="grid-item"><strong>اسم الكورس:</strong><span>${studentData.courseName || 'N/A'}</span></div>
                    <div class="grid-item"><strong>رمز الدفعة:</strong><span>${studentData.batchSymbol || 'N/A'}</span></div>
                    <div class="grid-item"><strong>مدة الكورس:</strong><span>${studentData.courseDuration || '-'} أشهر</span></div>
                    <div class="grid-item"><strong>تكلفة الكورس:</strong><span>${(studentData.courseCost || 0).toLocaleString()}</span></div>
                    <div class="grid-item"><strong>الأقساط المسددة:</strong><span class="color-green">${(studentData.paidAmount || 0).toLocaleString()}</span></div>
                    <div class="grid-item"><strong>عدد الأقساط المسددة:</strong><span>${studentData.paidInstallmentsCount || 0}</span></div>
                    <div class="grid-item"><strong>عدد الأقساط المتأخرة:</strong><span class="color-red">${studentData.overdueInstallmentsCount || 0}</span></div>
                    <div class="grid-item"><strong>نسبة السداد:</strong><span class="color-green">${(studentData.paidPercentage || '0.00') + '%'}</span></div>
                    <div class="grid-item"><strong>نسبة التأخير:</strong><span class="color-red">${(studentData.overduePercentage || '0.00') + '%'}</span></div>
                </div>
                <div class="footer">
                    <span>طبع بواسطة: ${userName || 'غير معروف'}</span>
                    <span>${new Date().toLocaleDateString('ar-EG')} - ${new Date().toLocaleTimeString('ar-EG')}</span>
                </div>
            </div>
        </body>
        </html>
    `;
};


// --- COMMON PDF Generation Logic ---
const generatePdfFromHtml = async (htmlContent: string, landscape = false) => {
    let browser = null;
    try {
        browser = await puppeteer.launch({
            args: chromium.args,
            executablePath: await chromium.executablePath(),
            headless: true,
        });

        const page = await browser.newPage();
        await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
        await page.emulateMediaType('print');

        const pdfBuffer = await page.pdf({
            format: 'A4',
            printBackground: true,
            landscape: landscape,
        });

        await browser.close();
        return Buffer.from(pdfBuffer).toString('base64');
    } catch (error) {
        logger.error("Error generating PDF:", error);
        if (browser) await browser.close();
        throw new HttpsError("internal", "An unexpected error occurred while creating the PDF.");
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
        const base64Pdf = await generatePdfFromHtml(html);
        return { pdf: base64Pdf };

    } catch (error) {
        logger.error("Error in generateStudentReportPdf:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the full student report PDF.");
    }
});


// --- Generic Student List PDF Function ---
export const generateStudentListPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
    const { title, students } = request.data;
    if (!title || !Array.isArray(students)) throw new HttpsError("invalid-argument", "Missing title or students array.");

    const html = generateHtmlForStudentList(title, students);
    const pdf = await generatePdfFromHtml(html);
    return { pdf };
});

// --- Student Card PDF Function ---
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

        const effectiveMonthlyInstallment = (student.monthlyInstallment > 0 ? student.monthlyInstallment : 1);
        const effectiveCourseCost = (student.courseCost > 0 ? student.courseCost : 1);

        const reportStudentData = {
            ...student,
            id: studentDoc.id,
            batchName: batchDoc?.exists ? batchDoc.data()!.sessionName : 'N/A',
            batchSymbol: batchDoc?.exists ? batchDoc.data()!.batchSymbol : 'N/A',
            branchName: branchDoc?.exists ? branchDoc.data()!.branchName : 'N/A',
            courseName: batchDoc?.exists ? batchDoc.data()!.sessionName : 'N/A',
            courseDuration: batchDoc?.exists ? batchDoc.data()!.sessionDuration : 'N/A',
            paidAmount: totalCredit,
            paidInstallmentsCount: Math.floor(totalCredit / effectiveMonthlyInstallment),
            overdueInstallmentsCount: Math.ceil(student.remainingBalance / effectiveMonthlyInstallment),
            paidPercentage: ((totalCredit / effectiveCourseCost) * 100).toFixed(2),
            overduePercentage: ((student.remainingBalance / effectiveCourseCost) * 100).toFixed(2),
        };
        
        const callerDoc = await db.collection('collectors').doc(request.auth.uid).get();
        const callerName = callerDoc.exists ? callerDoc.data()!.collectorName : "غير معروف";
        const callerPhotoURL = callerDoc.exists ? callerDoc.data()!.photoURL : null;

        const html = generateHtmlForStudentCard(reportStudentData, callerName, callerPhotoURL);
        const pdf = await generatePdfFromHtml(html, true); 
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
        const creditEntries = transSnapshot.docs.map(d => ({ date: d.data().transactionDate, description: d.data().description || d.data().collectionMethod, credit: d.data().credit || 0, debit: 0 }));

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
        const pdf = await generatePdfFromHtml(html);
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
            <td class="cell">${row.monthlyCollectedPercentage.toLocaleString()}</td>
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
                <td class="cell">${totals.monthlyCollectedPercentage.toLocaleString()}</td>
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
             <div style="margin-top: 2rem; font-size: 9px;">
                <span>طبع بواسطة: ${callerName}</span>
            </div>
        </body>
        </html>
    `;
};


// --- Daily Collectors Report PDF Function ---
interface DailyReportStudent { id: string; createdBy?: string; monthlyInstallment?: number; remainingBalance?: number; }
interface DailyReportCollector { id: string; collectorName?: string; branchId?: string; }
interface DailyReportBranch { id: string; city?: string; }
interface DailyReportTransaction { studentId?: string; credit?: number; }

export const generateDailyReportPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
    
    const { selectedDate } = request.data;
    if (!selectedDate) throw new HttpsError("invalid-argument", "A `selectedDate` must be provided.");

    try {
        const settingsDoc = await db.collection('settings').doc('system').get();
        const cycleDay = settingsDoc.exists && settingsDoc.data()?.installmentPaymentDate ? settingsDoc.data()!.installmentPaymentDate : 25;
        const systemMonthlyInstallment = settingsDoc.exists && settingsDoc.data()?.monthlyDebit ? settingsDoc.data()!.monthlyDebit : 1;

        const collectorsSnapshot = await db.collection("collectors").get();
        const studentsSnapshot = await db.collection("students").get();
        const branchesSnapshot = await db.collection("branches").get();
        
        const collectors: DailyReportCollector[] = collectorsSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as DailyReportCollector));
        const students: DailyReportStudent[] = studentsSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as DailyReportStudent));
        const branches: DailyReportBranch[] = branchesSnapshot.docs.map(d => ({ id: d.id, ...d.data() } as DailyReportBranch));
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
        const transactions: DailyReportTransaction[] = transactionsSnapshot.docs.map(d => d.data() as DailyReportTransaction);

        const reportData = collectors.map(collector => {
            const collectorStudents = students.filter(s => s.createdBy === collector.id);
            const studentCount = collectorStudents.length;
            const overdueTotal = collectorStudents.reduce((sum, s) => sum + (s.remainingBalance || 0), 0);
            
            const studentIds = new Set(collectorStudents.map(s => s.id));
            const totalCollected = transactions.filter(t => t.studentId && studentIds.has(t.studentId)).reduce((sum, t) => sum + (t.credit || 0), 0);
            
            const totalPortfolio = totalCollected + overdueTotal;
            const monthlyInstallmentTotal = totalPortfolio - overdueTotal;
            const remainingDue = totalPortfolio - totalCollected;
            const installmentsPaidCount = systemMonthlyInstallment > 0 ? (studentCount / systemMonthlyInstallment) : 0;
            const monthlyCollectedPercentage = systemMonthlyInstallment * installmentsPaidCount;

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
                monthlyCollectedPercentage: monthlyCollectedPercentage,
                installmentsPaidCount: installmentsPaidCount,
                installmentProgressPercentage: 'N/A',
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
        }, { studentCount: 0, monthlyInstallmentTotal: 0, overdueTotal: 0, totalPortfolio: 0, totalCollected: 0, remainingDue: 0, installmentsPaidCount: 0, monthlyCollectedPercentage: 0 });
        
        totals.monthlyCollectedPercentage = systemMonthlyInstallment * totals.installmentsPaidCount;
        
        const finalTotals = {
            ...totals,
            overduePercentage: totals.totalPortfolio > 0 ? `${Math.round((totals.remainingDue / totals.totalPortfolio) * 100)}%` : '0%',
            // This field is now a number, not a percentage, so the name is misleading but follows the formula
            monthlyCollectedPercentage_display: totals.monthlyInstallmentTotal > 0 ? `${Math.round((totals.totalCollected / totals.monthlyInstallmentTotal) * 100)}%` : '0%',
            paymentProgressPercentage: totals.totalPortfolio > 0 ? `${Math.round((totals.totalCollected / totals.totalPortfolio) * 100)}%` : '0%',
        };

        const callerDoc = await db.collection('collectors').doc(request.auth.uid).get();
        const callerName = callerDoc.exists ? callerDoc.data()!.collectorName : "غير معروف";

        const html = generateHtmlForDailyReport(reportData, finalTotals, selectedDate, callerName);
        const pdf = await generatePdfFromHtml(html, true); // landscape = true
        return { pdf };

    } catch (error) {
        logger.error("Error generating daily report PDF:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the daily report PDF.");
    }
});

// --- HELPER for Bank Summary Report (Corrected) ---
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

// --- Bank Transactions Report PDF Function (Corrected) ---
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
        const pdf = await generatePdfFromHtml(html, false); // Portrait mode
        return { pdf };

    } catch (error) {
        logger.error("Error generating bank summary report PDF:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the bank summary report PDF.");
    }
});


// --- [EXISTING FUNCTIONS] ---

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

export const onTransactionCreate = onDocumentCreated("transactions/{transactionId}", async (event) => {
    const snap = event.data;
    if (!snap) { return null; }
    const transaction = snap.data();
    const studentId = transaction.studentId;
    const newRemainingBalance = transaction.newRemainingBalance; 

    if (typeof newRemainingBalance !== 'number' || isNaN(newRemainingBalance)) {
        logger.warn(`Transaction ${snap.id} created without a valid newRemainingBalance. Student balance not updated by Cloud Function.`);
        return null;
    }
    const studentRef = db.collection("students").doc(studentId);
    try {
        await db.runTransaction(async (t) => {
            const studentDoc = await t.get(studentRef);
            if (!studentDoc.exists) {
                logger.error(`Student document ${studentId} not found for transaction ${snap.id}. Cannot update balance.`);
                throw new Error("Student not found.");
            }
            t.update(studentRef, { remainingBalance: newRemainingBalance });
        });
        logger.info(`Student ${studentId} balance updated to ${newRemainingBalance} from new transaction ${snap.id}.`);
    } catch (error) {
        logger.error(`Failed to update student balance for transaction ${snap.id}:`, error);
    }
    return null;
});

export const onTransactionUpdate = onDocumentUpdated("transactions/{transactionId}", async (event) => {
    if (!event.data) { 
        logger.info(`No data in event for transaction update. Skipping.`);
        return null; 
    }
    const before = event.data.before.data();
    const after = event.data.after.data();

    if (before.studentId !== after.studentId) { 
        logger.warn(`Student ID changed for transaction ${event.data.after.id}. Balance updates might be inconsistent.`);
        return null; 
    }
    const oldCredit = Number(before.credit || 0);
    const newCredit = Number(after.credit || 0);
    const studentId = after.studentId;
    const balanceAdjustment = oldCredit - newCredit; 

    if (balanceAdjustment === 0) {
        logger.info(`No change in credit for transaction ${event.data.after.id}. No student balance update needed.`);
        return null;
    }
    const studentRef = db.collection("students").doc(studentId);
    try {
        await db.runTransaction(async (t) => {
            const studentDoc = await t.get(studentRef);
            if (!studentDoc.exists) {
                logger.error(`Student document ${studentId} not found for transaction update ${event.data?.before.id}. Cannot update balance.`);
                throw new Error("Student not found.");
            }
            t.update(studentRef, { remainingBalance: admin.firestore.FieldValue.increment(balanceAdjustment) });
        });
        logger.info(`Student ${studentId} balance adjusted by ${balanceAdjustment} due to transaction update ${event.data.after.id}.`);
    } catch (error) {
        logger.error(`Failed to update student balance for transaction update ${event.data.after.id}:`, error);
    }
    return null;
});

export const onTransactionDelete = onDocumentDeleted("transactions/{transactionId}", (event) => {
    const snap = event.data;
    if (!snap) { return null; }
    const deletedTransaction = snap.data();
    const studentId = deletedTransaction.studentId;
    const creditToRestore = Number(deletedTransaction.credit || 0); 

    if (creditToRestore === 0) {
        logger.info(`Deleted transaction ${snap.id} had no credit. No student balance restore needed.`);
        return null;
    }
    const studentRef = db.collection("students").doc(studentId);
    return db.runTransaction(async (transaction) => {
        const studentDoc = await transaction.get(studentRef);
        if (!studentDoc.exists) {
            logger.error(`Student document ${studentId} not found for deleted transaction ${snap.id}. Cannot restore balance.`);
            throw new Error("Student not found.");
        }
        transaction.update(studentRef, { remainingBalance: admin.firestore.FieldValue.increment(creditToRestore) });
    });
});