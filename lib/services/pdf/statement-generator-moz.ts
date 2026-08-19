/**
 * Mozambique-style statement PDF generator
 *
 * Second statement layout with a two-column header block, three balance
 * summary boxes, and a Date | Value Date | Reference | Description | Debit |
 * Credit | Balance transaction table. Uses the same FDH brand kit as the
 * existing statement generator.
 */

import type { StatementPDFOptions } from './statement-generator';
import {
    BRAND_COLORS,
    createPDFDocument,
    drawBrandFooter,
    drawBrandHeader,
    FONT_BOLD,
    FONT_REGULAR,
} from './pdf-document';

export async function generateMozStatementPDF(
    options: StatementPDFOptions
): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        try {
            const doc = createPDFDocument({ size: 'A4', margin: 30 });
            const buffers: Buffer[] = [];

            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', () => {
                const pdfBuffer = Buffer.concat(buffers);
                resolve(pdfBuffer);
            });
            doc.on('error', reject);

            addHeader(doc, options);
            addAccountInfo(doc, options);
            addBalanceSummary(doc, options);
            addTransactionTable(doc, options);
            addFooter(doc, options);

            doc.end();
        } catch (error) {
            reject(error);
        }
    });
}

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

function addAccountInfo(doc: PDFKit.PDFDocument, options: StatementPDFOptions) {
    const { left, right } = doc.page.margins;
    const contentWidth = doc.page.width - left - right;
    const columnWidth = (contentWidth - 20) / 2;
    const boxTop = doc.y;
    const rowHeight = 34;
    const extras: { label: string; value: string }[] = [
        { label: 'NIB', value: options.nib ?? '' },
        { label: 'NUIT', value: options.nuit ?? '' },
        { label: 'NUIB', value: options.nuib ?? '' },
        { label: 'SWIFT Code', value: options.swiftCode ?? '' },
    ];
    const extraRows = extras.length;
    const boxHeight = 72 + extraRows * rowHeight;

    doc.roundedRect(left, boxTop, contentWidth, boxHeight, 8).fill(BRAND_COLORS.boxBg);

    const drawLabel = (x: number, y: number, text: string) => {
        doc
            .fontSize(9)
            .font(FONT_REGULAR)
            .fillColor(BRAND_COLORS.mutedText)
            .text(text, x, y);
    };

    const drawValue = (x: number, y: number, text: string, width?: number) => {
        doc
            .fontSize(11)
            .font(FONT_BOLD)
            .fillColor(BRAND_COLORS.text)
            .text(text, x, y, width ? { width } : undefined);
    };

    drawLabel(left + 12, boxTop + 10, 'Account Holder');
    drawValue(left + 12, boxTop + 24, options.accountName, columnWidth - 12);

    drawLabel(left + 12, boxTop + 44, 'Statement Period');
    drawValue(left + 12, boxTop + 58, `${options.startDate} to ${options.endDate}`, columnWidth - 12);

    const rightX = left + columnWidth + 20;
    drawLabel(rightX, boxTop + 10, 'Account Number');
    drawValue(rightX, boxTop + 24, options.accountNumber);

    drawLabel(rightX, boxTop + 44, 'Currency');
    drawValue(rightX, boxTop + 58, options.currency);

    if (extraRows > 0) {
        const extrasY = boxTop + 76;
        doc
            .strokeColor(BRAND_COLORS.divider)
            .lineWidth(1)
            .moveTo(left + 12, extrasY)
            .lineTo(left + contentWidth - 12, extrasY)
            .stroke();
        extras.forEach((ext, i) => {
            const y = extrasY + 6 + i * rowHeight;
            drawLabel(left + 12, y, ext.label);
            drawValue(left + 12, y + 14, ext.value, contentWidth - 24);
        });
    }

    doc.fillColor(BRAND_COLORS.text);
    doc.y = boxTop + boxHeight + 16;
}

function addBalanceSummary(doc: PDFKit.PDFDocument, options: StatementPDFOptions) {
    const { left, right } = doc.page.margins;
    const contentWidth = doc.page.width - left - right;
    const gap = 10;
    const summaryHeight = 44;
    const y = doc.y;

    const balances: Array<{ label: string; amount: number; color: string }> = [];

    if (options.openingBalance !== undefined) {
        balances.push({ label: 'Opening Balance', amount: options.openingBalance, color: BRAND_COLORS.title });
    }
    if (options.closingBalance !== undefined) {
        balances.push({ label: 'Closing Balance', amount: options.closingBalance, color: BRAND_COLORS.positive });
    }

    if (balances.length === 0) {
        return;
    }

    const summaryWidth = (contentWidth - gap * (balances.length - 1)) / balances.length;
    let x = left;

    for (const item of balances) {
        doc
            .roundedRect(x, y, summaryWidth, summaryHeight, 4)
            .lineWidth(1)
            .stroke(item.color);

        doc
            .fontSize(9)
            .font(FONT_REGULAR)
            .fillColor(item.color)
            .text(item.label, x + 10, y + 7)
            .fontSize(11)
            .font(FONT_BOLD)
            .text(
                `${options.currency} ${item.amount.toFixed(2)}`,
                x + 10,
                y + 22
            );

        x += summaryWidth + gap;
    }

    doc.fillColor(BRAND_COLORS.text);
    doc.y = y + summaryHeight + 16;
}

function addTransactionTable(doc: PDFKit.PDFDocument, options: StatementPDFOptions) {
    const { left } = doc.page.margins;
    const colWidths = {
        date: 55,
        valueDate: 55,
        reference: 85,
        description: 105,
        debit: 55,
        credit: 55,
        balance: 75,
    };
    const tableWidth = 485;
    const headerHeight = 20;
    const rowHeight = 20;

    const colX = {
        date: left + 4,
        valueDate: left + 4 + colWidths.date,
        reference: left + 4 + colWidths.date + colWidths.valueDate,
        description: left + 4 + colWidths.date + colWidths.valueDate + colWidths.reference,
        debit: left + 4 + colWidths.date + colWidths.valueDate + colWidths.reference + colWidths.description,
        credit: left + 4 + colWidths.date + colWidths.valueDate + colWidths.reference + colWidths.description + colWidths.debit,
        balance: left + 4 + colWidths.date + colWidths.valueDate + colWidths.reference + colWidths.description + colWidths.debit + colWidths.credit,
    };

    const drawTableHeader = (y: number): number => {
        doc.rect(left, y, tableWidth, headerHeight).fill(BRAND_COLORS.tableHeaderBg);
        doc
            .fontSize(9)
            .font(FONT_BOLD)
            .fillColor(BRAND_COLORS.tableHeaderText)
            .text('Date', colX.date, y + 6, { width: colWidths.date })
            .text('Value Date', colX.valueDate, y + 6, { width: colWidths.valueDate })
            .text('Reference', colX.reference, y + 6, { width: colWidths.reference })
            .text('Description', colX.description, y + 6, { width: colWidths.description })
            .text('Debit', colX.debit, y + 6, { width: colWidths.debit, align: 'right' })
            .text('Credit', colX.credit, y + 6, { width: colWidths.credit, align: 'right' })
            .text('Balance', colX.balance, y + 6, { width: colWidths.balance, align: 'right' });
        doc.fillColor(BRAND_COLORS.text).font(FONT_REGULAR).fontSize(8);
        return y + headerHeight + 5;
    };

    let y = drawTableHeader(doc.y);
    let rowIndex = 0;

    for (const tx of options.transactions) {
        if (y > 700) {
            doc.addPage();
            y = drawTableHeader(50);
            rowIndex = 0;
        }

        if (rowIndex % 2 === 0) {
            doc.rect(left, y - 4, tableWidth, rowHeight).fill(BRAND_COLORS.boxBg);
            doc.fillColor(BRAND_COLORS.text);
        }

        const date = tx.date || '';
        const valueDate = tx.valueDate || '';
        const reference = tx.reference || '';
        const description = truncate(tx.description, 22);
        const debit = tx.debit ? tx.debit.toFixed(2) : '';
        const credit = tx.credit ? tx.credit.toFixed(2) : '';
        const balance = tx.balance ? tx.balance.toFixed(2) : '';

        doc
            .text(date, colX.date, y, { width: colWidths.date })
            .text(valueDate, colX.valueDate, y, { width: colWidths.valueDate })
            .text(reference, colX.reference, y, { width: colWidths.reference })
            .text(description, colX.description, y, { width: colWidths.description })
            .text(debit, colX.debit, y, { width: colWidths.debit, align: 'right' })
            .text(credit, colX.credit, y, { width: colWidths.credit, align: 'right' })
            .text(balance, colX.balance, y, { width: colWidths.balance, align: 'right' });

        y += rowHeight;
        rowIndex++;
    }

    doc
        .strokeColor(BRAND_COLORS.divider)
        .lineWidth(1)
        .moveTo(left, y)
        .lineTo(left + tableWidth, y)
        .stroke();

    doc.moveDown(3);
}

function addFooter(doc: PDFKit.PDFDocument, options: StatementPDFOptions) {
    drawBrandFooter(doc, 'Generated by FDH Mobile Banking');
}

function truncate(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
}
