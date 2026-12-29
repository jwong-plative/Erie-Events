/**
 * @NApiVersion 2.1
 * @NScriptType ClientScript
 * @NModuleScope SameAccount
 *
 * Vendor Bill: require Department and Class on every Expense and Item line.
 * Deploy to Vendor Bill. Pairs with plt_ue_vendbill_line_dept.js for server-side enforcement.
 */
define(['N/ui/dialog'], (dialog) => {

    const SUBLISTS = ['expense', 'item'];
    const REQUIRED_FIELDS = [
        { id: 'department', label: 'Department' },
        { id: 'class', label: 'Class' }
    ];
    // Item types that carry no GL impact and should not require a department
    const SKIP_ITEM_TYPES = ['Description', 'Subtotal', 'EndGroup'];

    const isExempt = (rec, sublistId) => {
        if (sublistId !== 'item') return false;
        const itemType = rec.getCurrentSublistValue({ sublistId, fieldId: 'itemtype' });
        return SKIP_ITEM_TYPES.includes(itemType);
    };

    const isExemptLine = (rec, sublistId, line) => {
        if (sublistId !== 'item') return false;
        const itemType = rec.getSublistValue({ sublistId, fieldId: 'itemtype', line });
        return SKIP_ITEM_TYPES.includes(itemType);
    };

    const label = (sublistId) => (sublistId === 'expense' ? 'Expense' : 'Item');

    const validateLine = (context) => {
        const { currentRecord: rec, sublistId } = context;
        if (!SUBLISTS.includes(sublistId)) return true;
        if (isExempt(rec, sublistId)) return true;

        const missing = REQUIRED_FIELDS
            .filter((f) => !rec.getCurrentSublistValue({ sublistId, fieldId: f.id }))
            .map((f) => f.label);
        if (missing.length) {
            dialog.alert({
                title: 'Department and Class Required',
                message: `Select ${missing.join(' and ')} on this ${label(sublistId)} line before adding it.`
            });
            return false;
        }
        return true;
    };

    // Catches lines added by copy, Make Copy, Bill from PO, or memorized transactions
    const saveRecord = (context) => {
        const rec = context.currentRecord;
        const missing = [];

        SUBLISTS.forEach((sublistId) => {
            const count = rec.getLineCount({ sublistId });
            for (let line = 0; line < count; line++) {
                if (isExemptLine(rec, sublistId, line)) continue;
                const lineMissing = REQUIRED_FIELDS
                    .filter((f) => !rec.getSublistValue({ sublistId, fieldId: f.id, line }))
                    .map((f) => f.label);
                if (lineMissing.length) {
                    missing.push(`${label(sublistId)} line ${line + 1} (${lineMissing.join(', ')})`);
                }
            }
        });

        if (missing.length) {
            dialog.alert({
                title: 'Department and Class Required',
                message: `Required fields are missing on: ${missing.join('; ')}.`
            });
            return false;
        }
        return true;
    };

    return { validateLine, saveRecord };
});
