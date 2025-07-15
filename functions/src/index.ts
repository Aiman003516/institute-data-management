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

// --- [NEW] Secure Cloud Function for Initial Admin Signup ---
export const createAdminUserWithInvite = onCall(async (request) => {
    const { email, password, nameAr, invitationCode } = request.data;

    // --- 1. Basic Validation ---
    if (!email || !password || !nameAr || !invitationCode) {
        throw new HttpsError("invalid-argument", "Missing required fields for signup.");
    }
    if (password.length < 6) {
        throw new HttpsError("invalid-argument", "Password should be at least 6 characters long.");
    }

    const inviteRef = db.collection('invitations').doc('initial-admin-invite');

    try {
        // --- 2. Atomic Transaction to Verify and Consume the Invite Code ---
        await db.runTransaction(async (transaction) => {
            const inviteDoc = await transaction.get(inviteRef);

            if (!inviteDoc.exists || inviteDoc.data()?.code !== invitationCode) {
                throw new HttpsError("not-found", "Invalid or expired invitation code.");
            }
            
            // If code is valid, delete it within the transaction to prevent reuse
            transaction.delete(inviteRef);
        });

        // --- 3. If Transaction Succeeds, Create the User ---
        const userRecord = await admin.auth().createUser({
            email: email,
            password: password,
            displayName: nameAr,
        });

        // --- 4. Create the User's Profile in Firestore ---
        await db.collection("collectors").doc(userRecord.uid).set({
            collectorName: nameAr,
            email: email,
            role: 'Admin', // First user is always an Admin
            createdBy: userRecord.uid, // The user created themselves
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            branchId: 'main', // Default branch ID for the initial admin
        });

        // --- 5. Set Custom Claim for Admin Role ---
        await admin.auth().setCustomUserClaims(userRecord.uid, { admin: true });

        logger.info(`Successfully created initial admin user ${userRecord.uid} with email ${email}.`);
        return { success: true, message: "Account created successfully!" };

    } catch (error: any) {
        // Handle specific errors
        if (error.code === 'auth/email-already-exists') {
            throw new HttpsError("already-exists", "This email is already in use by another account.");
        }
        if (error instanceof HttpsError) {
            throw error; // Re-throw HttpsError from the transaction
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
            size: A4; 
            margin: 1.5cm; 
        }
        table { 
            width: 100%; 
            border-collapse: collapse; 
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
            background-color: #e5e7eb !important; 
        }
        .cell { 
            border: 1px solid #d1d5db; 
            padding: 0.25rem; 
            text-align: right; 
        }
        .text-center { 
            text-align: center; 
        }
        .font-semibold { 
            font-weight: 600; 
        }
        .color-orange { 
            color: #ea580c; 
        }
        .color-green { 
            color: #16a34a; 
        }
        .even-row:nth-child(even) { 
            background-color: #f9fafb !important; 
        }
    </style>
`;


// --- HELPER for FullStudentReport ---
const generateHtmlForPdf = (studentInfo: any, reportData: any[]) => {
    const tableRows = reportData.map((entry, index) => `
        <tr class="even-row">
            <td class="cell text-center">${index + 1}</td>
            <td class="cell">${entry.date}</td>
            <td class="cell">${entry.description}</td>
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
                        <th class="cell">التاريخ</th>
                        <th class="cell">البيان</th>
                        <th class="cell">مدين</th>
                        <th class="cell">دائن</th>
                        <th class="cell">الرصيد التراكمي</th>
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
            <td class="cell">${student.fullName || ''}</td>
            <td class="cell">${student.nationalId || '-'}</td>
            <td class="cell">${student.phone || '-'}</td>
            <td class="cell">${student.branchName || '-'}</td>
            <td class="cell">${student.enrollmentDate || '-'}</td>
            <td class="cell">${student.status === 'Active' ? 'نشط' : 'متوقف'}</td>
        </tr>
    `).join('');

    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>${title}</title>
            ${getBaseCss()}
        </head>
        <body>
            <div class="header"><h1>${title}</h1></div>
            <table>
                <thead class="table-header">
                    <tr>
                        <th class="cell text-center">#</th>
                        <th class="cell">اسم الطالب</th>
                        <th class="cell">الهوية</th>
                        <th class="cell">الهاتف</th>
                        <th class="cell">الفرع</th>
                        <th class="cell">تاريخ الإلتحاق</th>
                        <th class="cell">الحالة</th>
                    </tr>
                </thead>
                <tbody>${tableRows}</tbody>
            </table>
        </body>
        </html>
    `;
};


// --- [UPDATED] HELPER for StudentCard Report ---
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
        
        // 1. Generate Debit entries (Installments) from Batch info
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

        // 2. Get Credit entries (Payments) from Transactions
        const transactionsSnapshot = await db.collection('transactions').where('studentId', '==', studentId).orderBy('transactionDate', 'asc').get();
        const paymentEntries = transactionsSnapshot.docs.map(docSnap => {
            const t = docSnap.data();
            return { type: 'credit', date: t.transactionDate, description: t.description || t.collectionMethod, debit: 0, credit: t.credit || 0 };
        });

        // 3. Combine, sort, and calculate running balance
        const allEntries = [...installmentEntries, ...paymentEntries].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
            
        let runningBalance = 0;
        const reportData = allEntries.map(entry => { 
            runningBalance += (entry.debit - entry.credit); 
            return { ...entry, runningBalance }; 
        });

        // 4. Prepare header and summary info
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


// --- [NEW] Generic Student List PDF Function ---
export const generateStudentListPdf = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
    const { title, students } = request.data;
    if (!title || !Array.isArray(students)) throw new HttpsError("invalid-argument", "Missing title or students array.");

    const html = generateHtmlForStudentList(title, students);
    const pdf = await generatePdfFromHtml(html);
    return { pdf };
});

// --- [UPDATED] Student Card PDF Function ---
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
        const pdf = await generatePdfFromHtml(html, true); // true for landscape to fit card layout
        return { pdf };
    } catch (error) {
        logger.error("Error in generateStudentCardPdf:", error);
        throw new HttpsError("internal", "An unexpected error occurred while creating the student card PDF.");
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
        await admin.auth().setCustomUserClaims(userRecord.uid, { admin: role === 'Admin' });
        logger.info(`Custom claim 'admin' set to ${role === 'Admin'} for user ${userRecord.uid}`);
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
    const isAdmin = newRole === 'Admin';
    try {
        await admin.auth().setCustomUserClaims(collectorId, { admin: isAdmin });
        logger.info(`Custom claim 'admin' set to ${isAdmin} for collector ${collectorId}.`);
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