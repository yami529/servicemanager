/**
 * Statement PDF Generator
 * 
 * Generates account statement PDFs with transaction history
 */

import type { StatementTransaction } from '@/lib/services/core-banking';
import {
    BRAND_COLORS,
    createPDFDocument,
    drawBrandFooter,
    drawBrandHeader,
    FONT_BOLD,
    FONT_REGULAR,
} from './pdf-document';

export interface StatementPDFOptions {
    accountNumber: string;
    accountName: string;
    startDate: string;
    endDate: string;
    transactions: StatementTransaction[];
    openingBalance?: number;
    closingBalance?: number;
    currency: string;
    nib?: string;
    nuit?: string;
    nuib?: string;
    swiftCode?: string;
}

/**
 * Generate statement PDF
 *
 * Note: statements are sent unencrypted. An earlier version claimed to
 * password-protect the PDF, but the encryption step was a no-op (pdf-lib
 * has no encryption API), so the claim was removed rather than kept as a
 * false promise to the customer. If real encryption is added later, use a
 * library that supports it (e.g. muhammara/qpdf) and reinstate the
 * password messaging in emailService.sendStatementEmail together with it.
 */
export async function generateStatementPDF(
    options: StatementPDFOptions
): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        try {
            const doc = createPDFDocument({ size: 'A4', margin: 50 });
            const buffers: Buffer[] = [];

            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', () => {
                const pdfBuffer = Buffer.concat(buffers);
                resolve(pdfBuffer);
            });
            doc.on('error', reject);

            // Add content to PDF
            addHeader(doc, options);
            addAccountInfo(doc, options);
            addTransactionTable(doc, options);
            addFooter(doc, options);

            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}

/**
 * Add PDF header - FDH logo + title, matching the mobile app's PDFs
 */
function addHeader(doc: PDFKit.PDFDocument, options: StatementPDFOptions) {
    const generatedAt = new Date().toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
    const contentTop = drawBrandHeader(doc, 'ACCOUNT STATEMENT', generatedAt);
    doc.y = contentTop;
}

/**
 * Add account information - grey info box + balance summary boxes,
 * matching the mobile mini-statement layout
 */
function addAccountInfo(doc: PDFKit.PDFDocument, options: StatementPDFOptions) {
    const { left, right } = doc.page.margins;
    const contentWidth = doc.page.width - left - right;
    const boxTop = doc.y;
    const boxHeight = 54;

    // Account info box (grey100 like the mobile PDFs)
    doc
        .roundedRect(left, boxTop, contentWidth, boxHeight, 8)
        .fill(BRAND_COLORS.boxBg);

    doc
        .fontSize(9)
        .font(FONT_REGULAR)
        .fillColor(BRAND_COLORS.mutedText)
        .text('Account Holder', left + 12, boxTop + 10)
        .fontSize(12)
        .font(FONT_BOLD)
        .fillColor(BRAND_COLORS.text)
        .text(options.accountName, left + 12, boxTop + 22)
        .fontSize(9)
        .font(FONT_REGULAR)
        .fillColor(BRAND_COLORS.mutedText)
        .text(`Account Number: ${options.accountNumber}`, left + 12, boxTop + 39);

    doc
        .fontSize(9)
        .font(FONT_REGULAR)
        .fillColor(BRAND_COLORS.mutedText)
        .text('Statement Period', left + 12, boxTop + 10, {
            width: contentWidth - 24,
            align: 'right',
        })
        .fontSize(11)
        .font(FONT_BOLD)
        .fillColor(BRAND_COLORS.text)
        .text(`${options.startDate} to ${options.endDate}`, left + 12, boxTop + 23, {
            width: contentWidth - 24,
            align: 'right',
        });

    let y = boxTop + boxHeight + 12;

    // Opening / closing balance summary boxes (bordered, like the mobile
    // mini-statement's debit/credit boxes)
    if (options.openingBalance !== undefined || options.closingBalance !== undefined) {
        const summaryHeight = 40;
        const gap = 10;
        const summaryWidth = (contentWidth - gap) / 2;

        const drawSummaryBox = (
            x: number,
            label: string,
            amount: number,
            color: string
        ) => {
            doc
                .roundedRect(x, y, summaryWidth, summaryHeight, 4)
                .lineWidth(1)
                .stroke(color);
            doc
                .fontSize(9)
                .font(FONT_REGULAR)
                .fillColor(color)
                .text(label, x + 12, y + 7)
                .fontSize(11)
                .font(FONT_BOLD)
                .text(
                    `${options.currency} ${amount.toFixed(2)}`,
                    x + 12,
                    y + 20
                );
        };

        if (options.openingBalance !== undefined) {
            drawSummaryBox(left, 'Opening Balance', options.openingBalance, BRAND_COLORS.title);
        }
        if (options.closingBalance !== undefined) {
            drawSummaryBox(
                left + summaryWidth + gap,
                'Closing Balance',
                options.closingBalance,
                BRAND_COLORS.positive
            );
        }

        y += summaryHeight + 16;
    }

    doc.fillColor(BRAND_COLORS.text);
    doc.y = y;
}

/**
 * Add transaction table - blue-900 header bar with white text and
 * alternating grey rows, matching the mobile mini-statement's table
 */
function addTransactionTable(doc: PDFKit.PDFDocument, options: StatementPDFOptions) {
    const { left } = doc.page.margins;
    const colWidths = {
        date: 70,
        description: 130,
        reference: 70,
        debit: 60,
        credit: 60,
        balance: 80,
    };
    const tableWidth = 480;
    const headerHeight = 20;
    const rowHeight = 20;

    const drawTableHeader = (y: number): number => {
        doc.rect(left, y, tableWidth, headerHeight).fill(BRAND_COLORS.tableHeaderBg);
        doc
            .fontSize(9)
            .font(FONT_BOLD)
            .fillColor(BRAND_COLORS.tableHeaderText)
            .text('Date', left + 4, y + 6, { width: colWidths.date })
            .text('Description', 130, y + 6, { width: colWidths.description })
            .text('Reference', 260, y + 6, { width: colWidths.reference })
            .text('Debit', 330, y + 6, { width: colWidths.debit, align: 'right' })
            .text('Credit', 390, y + 6, { width: colWidths.credit, align: 'right' })
            .text('Balance', 450, y + 6, { width: colWidths.balance, align: 'right' });
        doc.fillColor(BRAND_COLORS.text).font(FONT_REGULAR).fontSize(8);
        return y + headerHeight + 5;
    };

    let y = drawTableHeader(doc.y);
    let rowIndex = 0;

    for (const tx of options.transactions) {
        // Check if we need a new page (leave room for the footer)
        if (y > 700) {
            doc.addPage();
            y = drawTableHeader(50);
            rowIndex = 0;
        }

        // Alternating row background
        if (rowIndex % 2 === 0) {
            doc.rect(left, y - 4, tableWidth, rowHeight).fill(BRAND_COLORS.boxBg);
            doc.fillColor(BRAND_COLORS.text);
        }

        const date = tx.date || tx.valueDate;
        const description = truncate(tx.description, 30);
        const reference = tx.reference || '';
        const debit = tx.debit ? tx.debit.toFixed(2) : '';
        const credit = tx.credit ? tx.credit.toFixed(2) : '';
        const balance = tx.balance ? tx.balance.toFixed(2) : '';

        doc
            .text(date, left + 4, y, { width: colWidths.date })
            .text(description, 130, y, { width: colWidths.description })
            .text(reference, 260, y, { width: colWidths.reference })
            .text(debit, 330, y, { width: colWidths.debit, align: 'right' })
            .text(credit, 390, y, { width: colWidths.credit, align: 'right' })
            .text(balance, 450, y, { width: colWidths.balance, align: 'right' });

        y += rowHeight;
        rowIndex++;
    }

    // Bottom line under the table
    doc
        .strokeColor(BRAND_COLORS.divider)
        .lineWidth(1)
        .moveTo(left, y)
        .lineTo(left + tableWidth, y)
        .stroke();

    doc.moveDown(3);
}

/**
 * Add PDF footer - shared FDH footer, attributed to the mobile app since
 * statements are requested from it
 */
function addFooter(doc: PDFKit.PDFDocument, options: StatementPDFOptions) {
    drawBrandFooter(doc, 'Generated by FDH Mobile Banking');
}

/**
 * Truncate text to specified length
 */
function truncate(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
}
