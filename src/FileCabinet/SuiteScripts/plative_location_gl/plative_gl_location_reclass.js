/**
 * @NApiVersion 2.1
 * @NScriptType customglplugin
 *
 * Reclasses Accounts Payable and Bank GL lines to the line-level locations on
 * Vendor Bills, Vendor Credits and Bill Payments, so a Balance Sheet filtered
 * by location balances. The header Location is never read or required.
 *
 * Verify the NScriptType tag and the context API in a sandbox before production.
 */
define(['N/record', 'N/log', './lib/glHandlers'], (record, log, handlers) => {
    const LINE_SUBLISTS = ['expense', 'item'];

    /** Location mix from the expense and item sublists of a bill or credit. */
    function readLineMix(rec) {
        const mix = [];
        LINE_SUBLISTS.forEach((sublistId) => {
            const count = rec.getLineCount({ sublistId });
            for (let i = 0; i < count; i++) {
                mix.push({
                    locationId: rec.getSublistValue({ sublistId, fieldId: 'location', line: i }) || null,
                    amount: Number(rec.getSublistValue({ sublistId, fieldId: 'amount', line: i })) || 0,
                });
            }
        });
        return mix;
    }

    function addLines(customLines, lines, memo) {
        lines.forEach((l) => {
            const line = customLines.addNewLine();
            line.setAccountId(Number(l.accountId));
            if (l.locationId) line.setLocationId(Number(l.locationId));
            if (l.debit) line.setDebitAmount(l.debit);
            if (l.credit) line.setCreditAmount(l.credit);
            line.setMemo(memo);
        });
    }

    function handleBill(rec, type) {
        return handlers.buildBillLines({
            recordType: type,
            apAccountId: rec.getValue({ fieldId: 'account' }),
            total: Number(rec.getValue({ fieldId: 'usertotal' })) || 0,
            lineMix: readLineMix(rec),
        });
    }

    function handlePayment(rec) {
        const applied = [];
        const count = rec.getLineCount({ sublistId: 'apply' });
        for (let i = 0; i < count; i++) {
            const isApplied = rec.getSublistValue({ sublistId: 'apply', fieldId: 'apply', line: i });
            const amount = Number(rec.getSublistValue({ sublistId: 'apply', fieldId: 'amount', line: i })) || 0;
            if (!isApplied || amount === 0) continue;
            const billId = rec.getSublistValue({ sublistId: 'apply', fieldId: 'internalid', line: i });
            const billType = rec.getSublistValue({ sublistId: 'apply', fieldId: 'trantype', line: i });
            if (String(billType).toLowerCase() !== 'vendbill') continue;
            const bill = record.load({ type: record.Type.VENDOR_BILL, id: billId });
            applied.push({ amount, mix: readLineMix(bill) });
        }
        return handlers.buildPaymentLines({
            apAccountId: rec.getValue({ fieldId: 'apacct' }),
            bankAccountId: rec.getValue({ fieldId: 'account' }),
            applied,
        });
    }

    function customizeGlImpact(context) {
        try {
            const rec = context.transactionRecord;
            const type = rec.type;
            let lines = [];
            if (type === 'vendorbill' || type === 'vendorcredit') lines = handleBill(rec, type);
            else if (type === 'vendorpayment') lines = handlePayment(rec);
            if (lines.length) addLines(context.customLines, lines, 'Location reclass');
        } catch (e) {
            log.error({ title: 'Location reclass plug-in failed', details: e });
            throw e;
        }
    }

    return { customizeGlImpact };
});
