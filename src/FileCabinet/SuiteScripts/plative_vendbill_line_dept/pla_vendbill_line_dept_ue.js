/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 *
 * Vendor Bill: block save when any Expense or Item line has no Department or Class.
 * Covers CSV import, SOAP/REST, scripts, and Bill from PO, where the client script does not run.
 */
define(['N/error'], (error) => {

    const SUBLISTS = ['expense', 'item'];
    const REQUIRED_FIELDS = [
        { id: 'department', label: 'Department' },
        { id: 'class', label: 'Class' }
    ];
    const SKIP_ITEM_TYPES = ['Description', 'Subtotal', 'EndGroup'];

    const beforeSubmit = (context) => {
        const { CREATE, EDIT, COPY } = context.UserEventType;
        if (![CREATE, EDIT, COPY].includes(context.type)) return;

        const rec = context.newRecord;
        const missing = [];

        SUBLISTS.forEach((sublistId) => {
            const count = rec.getLineCount({ sublistId });
            for (let line = 0; line < count; line++) {
                if (sublistId === 'item') {
                    const itemType = rec.getSublistValue({ sublistId, fieldId: 'itemtype', line });
                    if (SKIP_ITEM_TYPES.includes(itemType)) continue;
                }
                const lineMissing = REQUIRED_FIELDS
                    .filter((f) => !rec.getSublistValue({ sublistId, fieldId: f.id, line }))
                    .map((f) => f.label);
                if (lineMissing.length) {
                    missing.push(`${sublistId === 'expense' ? 'Expense' : 'Item'} line ${line + 1} (${lineMissing.join(', ')})`);
                }
            }
        });

        if (missing.length) {
            throw error.create({
                name: 'PLT_LINE_DEPT_CLASS_REQUIRED',
                message: `Department and Class are required on every Vendor Bill line. Missing on: ${missing.join('; ')}.`,
                notifyOff: true
            });
        }
    };

    return { beforeSubmit };
});
