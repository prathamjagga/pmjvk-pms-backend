const csv = require('csv-parser');
const fs = require('fs');
const pfmsService = require('../services/pfmsService');
const notificationService = require("../services/notificationService");
const { Parser } = require('json2csv');

class PfmsController {
    _getActorId = (req) => (req?.user ? (req.user.userId || req.user.Id) : null);

    _broadcastPfmsNotification = async (req, payload) => {
        try {
            const actorId = this._getActorId(req);
            await notificationService.notifyUsers({
                ...payload,
                userIds: [actorId],
                createdBy: actorId,
                updatedBy: actorId,
            });
        } catch (notificationError) {
            console.error("Failed to create PFMS notifications:", notificationError);
        }
    };

    uploadFiles = async (req, res) => {
        try {
            if (!req.files || req.files.length === 0) {
                return res.status(400).json({ status: 400, message: 'No files uploaded.' });
            }

            const resultsSummary = [];

            for (const file of req.files) {
                try {
                    const result = await this._processSingleFile(file, req.user);
                    resultsSummary.push({
                        fileName: file.originalname,
                        status: 'success',
                        message: result.message,
                        type: result.type,
                        count: result.count
                    });
                } catch (error) {
                    resultsSummary.push({
                        fileName: file.originalname,
                        status: 'error',
                        message: error.message
                    });
                } finally {
                    // Try to remove file
                    try { fs.unlinkSync(file.path); } catch (e) {}
                }
            }

            const overallSuccess = resultsSummary.every(r => r.status === 'success');
            if (resultsSummary.length > 0) {
                const successCount = resultsSummary.filter((r) => r.status === "success").length;
                const errorCount = resultsSummary.filter((r) => r.status === "error").length;
                await this._broadcastPfmsNotification(req, {
                    title: "PFMS File Upload Processed",
                    message: `PFMS upload completed. Success: ${successCount}, Failed: ${errorCount}.`,
                    type: "PFMS_UPLOAD_PROCESSED",
                    entityType: "PFMS",
                    meta: { successCount, errorCount, details: resultsSummary },
                });
            }
            res.status(overallSuccess ? 200 : 207).json({
                status: overallSuccess ? 200 : 207,
                message: overallSuccess ? 'All files processed successfully.' : 'Some files failed to process.',
                details: resultsSummary
            });

        } catch (error) {
            console.error('Error in uploadFiles:', error);
            res.status(500).json({ status: 500, message: 'Internal server error', error: error.message });
        }
    }

    _processSingleFile = async (file, user) => {
        return new Promise((resolve, reject) => {
            const rawRows = [];
            fs.createReadStream(file.path)
                .pipe(csv({ headers: false }))
                .on('data', (data) => {
                    rawRows.push(Object.values(data).map(val => val ? val.trim() : ''));
                })
                .on('end', async () => {
                    if (rawRows.length === 0) {
                        return reject(new Error('File is empty.'));
                    }

                    try {
                        // 1. Detect File Type
                        const rawHeader = rawRows[0].map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
                        
                        // Payment Standard Check
                        const expectedPaymentHeaders = [
                            'stateName', 'districtName', 'unique_txn_id', 'beneficiary_name', 
                            'account_no', 'ifsc_code', 'payment_file_name', 'bill_date_pfms', 
                            'gross_amount', 'net_amount', 'topup'
                        ];
                        const isPaymentStandard = expectedPaymentHeaders.every(eh => rawHeader.includes(eh));

                        // Summary Standard Check
                        const expectedSummaryHeaders = [
                            's_no', 'payment_file_name', 'bill_date_pfms', 'SanctionStatusText',
                            'CenterShareAmount', 'StateShareAmount', 'TotalGrossAmt', 'TotalNetAmt1',
                            'no_of_txn', 'remark'
                        ];
                        const isSummaryStandard = expectedSummaryHeaders.every(eh => rawHeader.includes(eh));

                        // SSRS Markers
                        const joinedSample = rawRows.slice(0, 100).map(r => r.join(',').toLowerCase()).join(' ');
                        
                        // Payment SSRS specifically has cnetamt2 in the data section
                        const isPaymentSSRS = joinedSample.includes('benfilename') && joinedSample.includes('cnetamt2');
                        // Summary SSRS specifically has benfilename1
                        const isSummarySSRS = joinedSample.includes('benfilename1') || (joinedSample.includes('reqdexecdt') && joinedSample.includes('nboftxs1'));

                        if (isPaymentStandard || isPaymentSSRS) {
                            const result = await this._processPaymentFile(rawRows, isPaymentSSRS, user);
                            resolve({ type: 'payment', count: result.count, message: 'Payment data processed.' });
                        } else if (isSummaryStandard || isSummarySSRS) {
                            const result = await this._processSummaryFile(rawRows, isSummarySSRS, user);
                            resolve({ type: 'summary', count: result.count, message: 'Summary data processed.' });
                        } else {
                            reject(new Error('Invalid CSV format. Could not detect Payment or Summary headers. Please check the file.'));
                        }
                    } catch (err) {
                        reject(err);
                    }
                })
                .on('error', (err) => reject(err));
        });
    }

    _processPaymentFile = async (rawRows, isSSRS, user) => {
        let results = [];
        const expectedHeaders = [
            'stateName', 'districtName', 'unique_txn_id', 'beneficiary_name', 
            'account_no', 'ifsc_code', 'payment_file_name', 'bill_date_pfms', 
            'gross_amount', 'net_amount', 'topup'
        ];

        if (isSSRS) {
            let state_code = '';
            let payment_file_name = '';
            let bill_date_pfms = '';

            for (let i = 0; i < Math.min(10, rawRows.length); i++) {
                const row = rawRows[i];
                const idxBfn = row.findIndex(c => c.toLowerCase() === 'benfilename');
                if (idxBfn !== -1 && rawRows[i + 1]) payment_file_name = rawRows[i + 1][idxBfn] || payment_file_name;
                const idxTb = row.findIndex(c => c.toLowerCase() === 'textbox53');
                if (idxTb !== -1 && rawRows[i + 1]) state_code = rawRows[i + 1][idxTb] || state_code;
                const idxDate = row.findIndex(c => c.toLowerCase() === 'signdate');
                if (idxDate !== -1 && rawRows[i + 1]) bill_date_pfms = rawRows[i + 1][idxDate] || bill_date_pfms;
            }

            let inDataSection = false;
            let benHeaders = [];

            for (let i = 0; i < rawRows.length; i++) {
                const row = rawRows[i];
                const headerLine = row.join(',').toLowerCase();

                if (headerLine.includes('cnetamt2') && headerLine.includes('ctopupamt2')) {
                    inDataSection = true;
                    benHeaders = row;
                    continue;
                }

                if (inDataSection) {
                    if (row.length === 0 || row.join('').trim() === '') continue;
                    const getCol = (name) => {
                        const cleanName = name.replace(/\s+/g, '').toLowerCase();
                        const idx = benHeaders.findIndex(h => h && h.replace(/\s+/g, '').toLowerCase() === cleanName);
                        return (idx !== -1 && row[idx]) ? row[idx].replace(/,/g, '').trim() : '';
                    };
                    const netAmt = getCol('CNetAmt') || getCol('CNetAmt2');
                    if (netAmt && netAmt.toLowerCase() !== 'cnetamt' && netAmt.toLowerCase() !== 'cnetamt2' && netAmt.toLowerCase() !== 'total' && !isNaN(parseFloat(netAmt))) {
                        let rawDistrict = getCol('cdDistrict') || getCol('CDistrict');
                        let cleanDistrict = rawDistrict.replace(/^\d+\s*-\s*/, '').trim();
                        results.push({
                            stateName: state_code,
                            districtName: cleanDistrict,
                            unique_txn_id: getCol('PmtInfId') || getCol('CEndToEndId') || getCol('CBndTrtstId') || getCol('PrnRefId'),
                            beneficiary_name: getCol('cdtrNM2') || getCol('CdorNm2'),
                            account_no: getCol('cdtracctId') || getCol('CdorAcctID'),
                            ifsc_code: getCol('cdtrMmbId') || getCol('CdorMbId'),
                            payment_file_name: payment_file_name,
                            bill_date_pfms: bill_date_pfms,
                            gross_amount: getCol('CGrossAmt') || getCol('CGrossAmt2') || netAmt,
                            net_amount: netAmt,
                            topup: getCol('CTopupAmt2') || '0'
                        });
                    }
                }
            }
        } else {
            const rawHeader = rawRows[0].map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
            for (let i = 1; i < rawRows.length; i++) {
                const row = rawRows[i];
                if (row.length === 0 || row.join('').trim() === '') continue;
                let dataObj = {};
                expectedHeaders.forEach(eh => {
                    const idx = rawHeader.indexOf(eh);
                    dataObj[eh] = row[idx] || '';
                });
                results.push(dataObj);
            }
        }

        if (results.length === 0) throw new Error('Could not extract any beneficiary records from the Payment CSV.');
        
        // Duplicate Check
        const fileNameToCheck = results[0].payment_file_name;
        if (fileNameToCheck) {
            const alreadyUploaded = await pfmsService.isFileAlreadyUploaded(fileNameToCheck, 'payment');
            if (alreadyUploaded) {
                throw new Error(`File "${fileNameToCheck}" already exists.`);
            }
        }

        const userId = user ? (user.userId || user.Id) : null;
        await pfmsService.processCsvData(results, userId);
        return { count: results.length };
    }

    _processSummaryFile = async (rawRows, isSSRS, user) => {
        let results = [];
        const expectedHeaders = [
            's_no', 'payment_file_name', 'bill_date_pfms', 'SanctionStatusText',
            'CenterShareAmount', 'StateShareAmount', 'TotalGrossAmt', 'TotalNetAmt1',
            'no_of_txn', 'remark'
        ];

        if (isSSRS) {
            let globalRemark = '';
            for (let i = 0; i < Math.min(10, rawRows.length); i++) {
                const row = rawRows[i];
                const idxTb8 = row.indexOf('Textbox8');
                if (idxTb8 !== -1) {
                    globalRemark = (rawRows[i + 1] && rawRows[i + 1][idxTb8]) ? rawRows[i + 1][idxTb8] : globalRemark;
                    break;
                }
            }

            let inDataSection = false;
            let summaryHeaders = [];

            for (let i = 0; i < rawRows.length; i++) {
                const row = rawRows[i];
                const headerLine = row.join(',').toLowerCase();
                if (headerLine.includes('benfilename1') || headerLine.includes('textbox76')) {
                    inDataSection = true;
                    summaryHeaders = row;
                    continue;
                }

                if (inDataSection) {
                    if (row.length === 0 || row.join('').trim() === '') continue;
                    const getCol = (name) => {
                        const cleanName = name.replace(/\s+/g, '').toLowerCase();
                        const idx = summaryHeaders.findIndex(h => h && h.replace(/\s+/g, '').toLowerCase() === cleanName);
                        return (idx !== -1 && row[idx]) ? row[idx].replace(/,/g, '').trim() : '';
                    };
                    const paymentFileName = getCol('BenFileName1');
                    const netAmt = getCol('CNetAmt') || getCol('TotalNetAmt1');
                    const grossAmt = getCol('CGrossAmt') || getCol('TotalGrossAmt');
                    if (paymentFileName && paymentFileName.toLowerCase() !== 'benfilename1' && !isNaN(parseFloat(netAmt))) {
                        results.push({
                            s_no: getCol('Textbox76'),
                            payment_file_name: paymentFileName || '',
                            bill_date_pfms: getCol('ReqdExecDt') || '',
                            SanctionStatusText: getCol('SanctionStatus') || '',
                            CenterShareAmount: getCol('CenterShareAmount') || '0',
                            StateShareAmount: getCol('StateShareAmount') || '0',
                            TotalGrossAmt: grossAmt || '0',
                            TotalNetAmt1: netAmt || '0',
                            no_of_txn: getCol('NbofTxs1') || '0',
                            remark: globalRemark
                        });
                    }
                }
            }
        } else {
            const rawHeader = rawRows[0].map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
            for (let i = 1; i < rawRows.length; i++) {
                const row = rawRows[i];
                if (row.length === 0 || row.join('').trim() === '') continue;
                let dataObj = {};
                expectedHeaders.forEach(eh => {
                    const idx = rawHeader.indexOf(eh);
                    dataObj[eh] = row[idx] || '';
                });
                results.push(dataObj);
            }
        }

        if (results.length === 0) throw new Error('Could not extract any summary records from the Summary CSV.');

        // Duplicate Check
        const fileNameToCheck = results[0].payment_file_name;
        if (fileNameToCheck) {
            const alreadyUploaded = await pfmsService.isFileAlreadyUploaded(fileNameToCheck, 'summary');
            if (alreadyUploaded) {
                throw new Error(`File "${fileNameToCheck}" already exists.`);
            }
        }

        const userId = user ? (user.userId || user.Id) : null;
        await pfmsService.processSummaryCsvData(results, userId);
        return { count: results.length };
    }


    async getList(req, res) {
        try {
            const data = await pfmsService.getList(req.query);
            res.status(200).json({ status: 200, message: 'Success', ...data });
        } catch (error) {
            console.error('Error fetching PFMS list:', error);
            res.status(500).json({ status: 500, message: 'Internal server error', error: error.message });
        }
    }

    async getListGroupedByStatePaymentFile(req, res) {
        try {
            const data = await pfmsService.getListGroupedByStatePaymentFile();
            res.status(200).json({ status: 200, message: 'Success', ...data });
        } catch (error) {
            console.error('Error fetching grouped PFMS list:', error);
            res.status(500).json({ status: 500, message: 'Internal server error', error: error.message });
        }
    }


    async getSummaryList(req, res) {
        try {
            const data = await pfmsService.getSummaryList(req.query);
            res.status(200).json({ status: 200, message: 'Success', ...data });
        } catch (error) {
            console.error('Error fetching PFMS summary list:', error);
            res.status(500).json({ status: 500, message: 'Internal server error', error: error.message });
        }
    }

    async downloadSummaryCsv(req, res) {
        try {
            const data = await pfmsService.getSummaryExport(req.query);
            
            if (!data || data.length === 0) {
                return res.status(404).json({ status: 404, message: 'No records found for export' });
            }

            const formattedData = data.map((item, index) => {
                let statusText = item.status || 'PENDING';

                const sanctionStatusStr = item.SanctionStatus || '';

                return {
                    'S.No.': item.s_no || index + 1,
                    'Payment File Name': item.payment_file_name || '',
                    'PFMS Date': item.bill_date_pfms || '',
                    'Centre Share': item.CenterShareAmount || '0.00',
                    'State Share': item.StateShareAmount || '0.00',
                    'Total Gross': item.TotalGrossAmt || '0.00',
                    'Total Net': item.TotalNetAmt1 || '0.00',
                    'No of TRN': item.no_of_txn || 0,
                    'Status': statusText,
                    'Sanction Status': item.SanctionStatusText || sanctionStatusStr,
                    'Remark': item.remark || '',
                    'Uploaded At': item.createdAt ? item.createdAt.toISOString().replace('T', ' ').substring(0, 19) : '',
                    'Uploaded By': item.uploader ? item.uploader.name : ''
                };
            });

            const fields = [
                'S.No.', 'Payment File Name', 'PFMS Date', 'Centre Share', 'State Share', 
                'Total Gross', 'Total Net', 'No of TRN', 'Status', 'Sanction Status', 
                'Remark', 'Uploaded At', 'Uploaded By'
            ];
            
            const json2csvParser = new Parser({ fields });
            const csvData = json2csvParser.parse(formattedData);

            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', 'attachment; filename=pfms_summary_export.csv');
            res.status(200).end(csvData);
        } catch (error) {
            console.error('Error exporting PFMS summary CSV:', error);
            res.status(500).json({ status: 500, message: 'Internal server error', error: error.message });
        }
    }
    updateProjectId = async (req, res) => {
        try {
            const id = req.query.id;
            const projectUniqueId = req.body.projectUniqueId || req.body.projectId;

            if (!id || !projectUniqueId) {
                return res.status(400).json({ status: 400, message: 'Row ID and Project identifier (projectId) are required' });
            }

            const updated = await pfmsService.updateProjectId(id, projectUniqueId);
            await this._broadcastPfmsNotification(req, {
                title: "PFMS Project Linked",
                message: `PFMS row ${id} linked to project ${projectUniqueId}.`,
                type: "PFMS_PROJECT_LINKED",
                entityType: "PFMS",
                entityId: String(id),
                meta: { projectUniqueId },
            });
            res.status(200).json({
                status: 200,
                message: 'Project ID updated successfully for PFMS row',
                data: updated
            });
        } catch (error) {
            console.error('Error updating project ID for PFMS raw data:', error);
            res.status(500).json({ status: 500, message: error.message || 'Internal server error' });
        }
    }

    saveFinancialDetails = async (req, res) => {
        try {
            const { rowId, data, projectId, amount } = req.body;
            
            // Flexible input: handle {rowId, data: [{projectId, amount}]} or {rowId, projectId, amount}
            const linkData = data || { projectId, amount };

            if (!rowId || !linkData) {
                return res.status(400).json({ status: 400, message: 'Valid rowId and project information are required' });
            }

            const userId = req.user ? (req.user.userId || req.user.Id) : null;
            const savedResult = await pfmsService.saveFinancialDetails(rowId, linkData, userId);
            await this._broadcastPfmsNotification(req, {
                title: "PFMS Financial Details Saved",
                message: `PFMS financial details saved for row ${rowId}.`,
                type: "PFMS_FINANCIAL_DETAILS_SAVED",
                entityType: "PFMS",
                entityId: String(rowId),
                meta: { projectId: linkData?.projectId || null, amount: linkData?.amount || null },
            });

            res.status(200).json({
                status: 200,
                message: 'Financial details saved successfully',
                data: savedResult.record,
                totalAmount: savedResult.totalAmount
            });
        } catch (error) {
            console.error('Error saving financial details:', error);
            res.status(500).json({ status: 500, message: error.message || 'Internal server error' });
        }
    }

    updateStatus = async (req, res) => {
        try {
            const { id, ids, paymentFileName, status, remarks } = req.body;
            if (!id && !paymentFileName && (!ids || !Array.isArray(ids) || ids.length === 0)) {
                return res.status(400).json({ status: 400, message: 'Either Row ID, IDs array, or paymentFileName is required' });
            }
            if (!status) {
                return res.status(400).json({ status: 400, message: 'Status (Approve/Reject) is required' });
            }

            if (ids && Array.isArray(ids) && ids.length > 0) {
                const results = await pfmsService.bulkUpdateStatusByIds(ids, status, remarks);
                await this._broadcastPfmsNotification(req, {
                    title: "PFMS Bulk Status Updated",
                    message: `Bulk update for selected records marked as ${status}. Success: ${results.updated}, Failed: ${results.failed}.`,
                    type: "PFMS_BULK_STATUS_UPDATED",
                    entityType: "PFMS",
                    meta: { ids, status, results },
                });
                return res.status(200).json({
                    status: 200,
                    message: `Bulk update completed for selected records`,
                    data: results
                });
            } else if (paymentFileName) {
                const results = await pfmsService.bulkUpdateStatusByFile(paymentFileName, status, remarks);
                await this._broadcastPfmsNotification(req, {
                    title: "PFMS Bulk Status Updated",
                    message: `Bulk update for file ${paymentFileName} marked as ${status}. Success: ${results.updated}, Failed: ${results.failed}.`,
                    type: "PFMS_BULK_STATUS_UPDATED",
                    entityType: "PFMS",
                    meta: { paymentFileName, status, results },
                });
                return res.status(200).json({
                    status: 200,
                    message: `Bulk update completed for file ${paymentFileName}`,
                    data: results
                });
            } else {
                const updated = await pfmsService.updateStatus(id, status, remarks);
                await this._broadcastPfmsNotification(req, {
                    title: "PFMS Status Updated",
                    message: `PFMS row ${id} marked as ${updated?.billStatus || status}.`,
                    type: "PFMS_STATUS_UPDATED",
                    entityType: "PFMS",
                    entityId: String(id),
                    meta: { status: updated?.billStatus || status, remarks: remarks || null },
                });
                res.status(200).json({
                    status: 200,
                    message: `Record ${status} successfully`,
                    data: updated
                });
            }
        } catch (error) {
            console.error('Error updating PFMS status:', error);
            res.status(500).json({ status: 500, message: error.message || 'Internal server error' });
        }
    }

    updateFinancialDetailByRowId = async (req, res) => {
        try {
            const { rowId, data, projectId, amount } = req.body;
            const linkData = data || { projectId, amount };

            if (!rowId || !linkData) {
                return res.status(400).json({ status: 400, message: 'Valid rowId and project information are required' });
            }

            const userId = req.user ? (req.user.userId || req.user.Id) : null;
            const savedResult = await pfmsService.saveFinancialDetails(rowId, linkData, userId);
            await this._broadcastPfmsNotification(req, {
                title: "PFMS Financial Details Updated",
                message: `PFMS financial details updated for row ${rowId}.`,
                type: "PFMS_FINANCIAL_DETAILS_UPDATED",
                entityType: "PFMS",
                entityId: String(rowId),
                meta: { projectId: linkData?.projectId || null, amount: linkData?.amount || null },
            });

            res.status(200).json({
                status: 200,
                message: 'Financial details saved successfully',
                data: savedResult.record,
                totalAmount: savedResult.totalAmount
            });
        } catch (error) {
            console.error('Error editing financial details:', error);
            res.status(500).json({ status: 500, message: error.message || 'Internal server error' });
        }
    }
}

module.exports = new PfmsController();
