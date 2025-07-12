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
import { AmiriFont } from "./AmiriFont"; // <-- NEW: Import the local font data

// Initialize the Firebase Admin SDK
admin.initializeApp();
const db = admin.firestore();

// Set global options for the functions
setGlobalOptions({ region: "us-central1", maxInstances: 10 });


// --- UPDATED: Helper function to generate self-contained HTML for the PDF ---
const generateHtmlForPdf = (studentInfo: any, reportData: any[]) => {
    const tableRows = reportData.map((entry, index) => `
        <tr class="even-row">
            <td class="cell text-center">${index + 1}</td>
            <td class="cell">${entry.date}</td>
            <td class="cell">${entry.description}</td>
            <td class="cell color-orange">${entry.debit > 0 ? entry.debit.toLocaleString() : '-'}</td>
            <td class="cell color-green">${entry.credit > 0 ? entry.credit.toLocaleString() : '-'}</td>
            <td class="cell font-semibold">${entry.cumulativePaidBalance.toLocaleString()}</td>
        </tr>
    `).join('');

    // --- This CSS block now embeds the Amiri font directly using a Base64 string ---
    const css = `
        <style>
            @font-face {
                font-family: 'Amiri';
                src: url(data:font/truetype;charset=utf-8;base64,${AmiriFont}) format('truetype');
                font-weight: normal;
                font-style: normal;
            }
            body { font-family: 'Amiri', sans-serif; font-size: 10px; }
            @page { size: A4; margin: 1.5cm; }
            table { width: 100%; border-collapse: collapse; }
            thead { display: table-header-group; }
            tr { page-break-inside: avoid; }
            .header { text-align: center; margin-bottom: 1rem; }
            .header h1 { font-size: 1.25rem; font-weight: bold; }
            .header h2 { font-size: 1.125rem; }
            .info-section { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.25rem 1rem; background-color: #f9fafb; padding: 0.5rem; border-radius: 0.5rem; margin-bottom: 1rem; border: 1px solid #e5e7eb; }
            .table-header { background-color: #e5e7eb; }
            .cell { border: 1px solid #d1d5db; padding: 0.25rem; text-align: right; }
            .text-center { text-align: center; }
            .font-semibold { font-weight: 600; }
            .color-orange { color: #ea580c; }
            .color-green { color: #16a34a; }
            .even-row { background-color: #f9fafb; }
        </style>
    `;

    return `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>Student Report</title>
            ${css}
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
            </table>
        </body>
        </html>
    `;
};


// --- PDF GENERATION FUNCTION ---
export const generateStudentReportPdf = onCall(
    { timeoutSeconds: 300, memory: "1GiB" },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "You must be logged in.");
        }

        const studentId = request.data.studentId;
        if (!studentId) {
            throw new HttpsError("invalid-argument", "The function must be called with a `studentId`.");
        }

        let browser = null; 

        try {
            const studentDoc = await db.collection('students').doc(studentId).get();
            if (!studentDoc.exists) throw new HttpsError("not-found", "Student not found.");
            const student = studentDoc.data()!;

            const batchDoc = student.batchId ? await db.collection('batches').doc(student.batchId).get() : null;
            const branchDoc = student.branchId ? await db.collection('branches').doc(student.branchId).get() : null;

            const transactionsSnapshot = await db.collection('transactions').where('studentId', '==', studentId).orderBy('transactionDate', 'asc').get();
            const rawTransactions = transactionsSnapshot.docs.map(doc => doc.data());
            
            const settingsDoc = await db.collection('settings').doc('system').get();
            const monthlyDebitSetting = settingsDoc.exists ? (settingsDoc.data()!.monthlyDebit || 0) : 0;
            const installmentPaymentDateSetting = settingsDoc.exists ? (settingsDoc.data()!.installmentPaymentDate || 1) : 1;
            
            const courseCost = student.courseCost || 0;
            const sessionDurationMonths = batchDoc?.exists ? parseInt(batchDoc.data()!.sessionDuration || '0', 10) : 0;

            const installmentSchedule: any[] = [];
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
                        installmentSchedule.push({
                            date: installmentDate.toISOString().split('T')[0],
                            description: `قسط شهر ${installmentDate.toLocaleString('ar-EG', { month: 'long', year: 'numeric' })}`,
                            debit: installmentAmount,
                            credit: 0,
                        });
                    }
                }
            }

            const allEntries = [...installmentSchedule, ...rawTransactions].sort((a, b) => {
                const dateA = new Date(a.transactionDate || a.date).getTime();
                const dateB = new Date(b.transactionDate || b.date).getTime();
                return dateA - dateB;
            });

            let cumulativePaidBalance = 0;
            const reportData = allEntries.map(entry => {
                cumulativePaidBalance += (entry.credit || 0);
                return {
                    date: entry.transactionDate || entry.date,
                    description: entry.description || entry.collectionMethod || 'N/A',
                    debit: entry.debit || 0,
                    credit: entry.credit || 0,
                    cumulativePaidBalance
                };
            });

            const studentInfo = {
                fullName: student.fullName || 'N/A',
                nationalId: student.nationalId || '-',
                phone: student.phone || '-',
                branchName: branchDoc?.exists ? branchDoc.data()!.branchName : 'N/A',
                courseName: batchDoc?.exists ? batchDoc.data()!.sessionName : 'N/A',
                courseCost: student.courseCost || 0,
                enrollmentDate: student.enrollmentDate || '-',
            };
            
            const html = generateHtmlForPdf(studentInfo, reportData);
            
            browser = await puppeteer.launch({
                args: chromium.args,
                executablePath: await chromium.executablePath(),
                headless: true,
            });

            const page = await browser.newPage();
            
            await page.setContent(html, { waitUntil: 'networkidle0' });
            
            await page.emulateMediaType('print');
            const pdfBuffer = await page.pdf(); 
            
            await browser.close();

            const base64Pdf = Buffer.from(pdfBuffer).toString('base64');
            return { pdf: base64Pdf };

        } catch (error) {
            logger.error("Error generating PDF:", error);
            if (browser) {
                await browser.close();
            }
            throw new HttpsError("internal", "An unexpected error occurred while creating the PDF.");
        }
    }
);


// --- YOUR EXISTING FUNCTIONS ---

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