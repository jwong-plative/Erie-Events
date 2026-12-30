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
define(['N/record', 'N/search', 'N/log', './lib/glHandlers'], (record, search, log, handlers) => {
    // Diagnostic only. When true, vendor bills post a 1.00 reclass pair on the first
    // expense line's account (not AP) so we can tell whether NetSuite drops AP lines
    // specifically or all custom lines. Leave false for normal use.
    const DIAG_MODE = false;
    // NetSuite rejects an entity on AP-account custom lines for book-specific transactions
    // ("Setting entity on GL line with account of type AcctPay is not allowed"). Keep false.
    const SET_AP_ENTITY = false;
    // Internal ID of the "000 Undesignated" location. Required when Locations are
    // mandatory on GL lines: the offset side of each reclass pair posts here.
    // Find it in Lists > Accounting > Locations (enable the Internal ID column).
    const OFFSET_LOCATION_ID = 13;
    // Only locations with this Location checkbox ticked are reclassed. No ticked
    // locations means no reclass. Loaded fresh on every execution so a toggle
    // takes effect on the next posting. Existing postings change only when re-saved.
    const RECLASS_FLAG_FIELD_ID = 'custrecord_pla_gl_reclass';
    const LINE_SUBLISTS = ['expense', 'item'];

    /** Internal IDs of active locations with the reclass checkbox ticked. One search per execution. */
    function loadAllowedLocationIds() {
        const ids = [];
        search
            .create({
                type: search.Type.LOCATION,
                filters: [[RECLASS_FLAG_FIELD_ID, 'is', 'T'], 'AND', ['isinactive', 'is', 'F']],
                columns: ['internalid'],
            })
            .run()
            .each((result) => {
                ids.push(String(result.id));
                return true;
            });
        return ids;
    }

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

    /**
     * Sets a value on a custom GL line. Supports setter methods (setAccountId)
     * and plain properties (accountId), since the line object shape varies by release.
     * If neither exists, logs the members the object does have and throws.
     */
    function setField(line, field, value) {
        const setter = 'set' + field.charAt(0).toUpperCase() + field.slice(1);
        if (typeof line[setter] === 'function') {
            line[setter](value);
        } else if (field in line) {
            line[field] = value;
        } else {
            const proto = Object.getPrototypeOf(line) || {};
            log.error({
                title: 'Unsupported custom line field: ' + field,
                details: JSON.stringify({ own: Object.getOwnPropertyNames(line), proto: Object.getOwnPropertyNames(proto) }),
            });
            throw new Error('Custom GL line does not support ' + field);
        }
    }

    function addLines(customLines, lines, memo, apAccountId, entityId) {
        lines.forEach((l) => {
            const line = customLines.addNewLine();
            setField(line, 'accountId', Number(l.accountId));
            if (l.locationId) setField(line, 'locationId', Number(l.locationId));
            if (l.debit) setField(line, 'debitAmount', l.debit);
            if (l.credit) setField(line, 'creditAmount', l.credit);
            // Lines that post to Accounts Payable need the vendor as entity.
            if (SET_AP_ENTITY && entityId && String(l.accountId) === String(apAccountId)) setField(line, 'entityId', Number(entityId));
            setField(line, 'memo', memo);
        });
        const count = typeof customLines.count === 'function' ? customLines.count() : customLines.count;
        const first = count ? customLines.getLine({ index: 0 }) || customLines.getLine(0) : null;
        log.audit({
            title: 'Reclass readback',
            details: JSON.stringify({ count, firstLineMembers: members(first), first: first && { accountId: first.accountId, debitAmount: first.debitAmount, creditAmount: first.creditAmount, locationId: first.locationId, entityId: first.entityId, isBookSpecific: first.isBookSpecific } }),
        });
    }

    function handleBill(rec, type, allowedLocationIds) {
        return handlers.buildBillLines({
            recordType: type,
            apAccountId: rec.getValue({ fieldId: 'account' }),
            total: Number(rec.getValue({ fieldId: 'usertotal' })) || 0,
            lineMix: readLineMix(rec),
            offsetLocationId: OFFSET_LOCATION_ID,
            allowedLocationIds,
        });
    }

    function handlePayment(rec, allowedLocationIds) {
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
            offsetLocationId: OFFSET_LOCATION_ID,
            allowedLocationIds,
        });
    }

    function members(obj) {
        if (!obj) return [];
        const proto = Object.getPrototypeOf(obj);
        return Object.getOwnPropertyNames(obj).concat(proto ? Object.getOwnPropertyNames(proto) : []);
    }

    function customizeGlImpact(context) {
        try {
            const rec = context.transactionRecord;
            const type = rec.type;
            log.audit({ title: 'Reclass start', details: JSON.stringify({ type, context: members(context), customLines: members(context.customLines) }) });
            let lines = [];
            let apAccountId = null;
            const isReclassType = type === 'vendorbill' || type === 'vendorcredit' || type === 'vendorpayment';
            const allowedLocationIds = isReclassType ? loadAllowedLocationIds() : [];
            if (isReclassType) log.audit({ title: 'Reclass flagged locations', details: JSON.stringify(allowedLocationIds) });
            if (type === 'vendorbill' || type === 'vendorcredit') {
                lines = handleBill(rec, type, allowedLocationIds);
                apAccountId = rec.getValue({ fieldId: 'account' });
            } else if (type === 'vendorpayment') {
                lines = handlePayment(rec, allowedLocationIds);
                apAccountId = rec.getValue({ fieldId: 'apacct' });
            }
            const entityId = rec.getValue({ fieldId: 'entity' });
            if (DIAG_MODE && type === 'vendorbill') {
                const expAcct = rec.getSublistValue({ sublistId: 'expense', fieldId: 'account', line: 0 });
                const expLoc = rec.getSublistValue({ sublistId: 'expense', fieldId: 'location', line: 0 });
                lines = [
                    { accountId: expAcct, locationId: expLoc, debit: 1, credit: 0 },
                    { accountId: expAcct, locationId: null, debit: 0, credit: 1 },
                ];
                apAccountId = null;
                log.audit({ title: 'DIAG_MODE lines', details: JSON.stringify(lines) });
            }
            log.audit({ title: 'Reclass lines computed', details: JSON.stringify(lines) });
            if (lines.length) {
                addLines(context.customLines, lines, 'Location reclass', apAccountId, entityId);
                log.audit({ title: 'Reclass lines added', details: String(lines.length) });
            }
        } catch (e) {
            log.error({ title: 'Location reclass plug-in failed', details: e && e.stack ? e.stack : e });
            throw e;
        }
    }

    return { customizeGlImpact };
});
