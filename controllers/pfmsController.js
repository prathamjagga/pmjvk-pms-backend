const csv = require('csv-parser');
const fs = require('fs');
const pfmsService = require('../services/pfmsService');
const { Parser } = require('json2csv');

class PfmsController {
    async uploadCsv(req, res) {
        try {
            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded. Accepts .csv' });
            }

            const rawRows = [];
            
            // Read lines perfectly handling quotes
            fs.createReadStream(req.file.path)
                .pipe(csv({ headers: false }))
                .on('data', (data) => {
                    rawRows.push(Object.values(data).map(val => val ? val.trim() : ''));
                })
                .on('end', async () => {
                    if (rawRows.length === 0) {
                        try { fs.unlinkSync(req.file.path); } catch(e) {}
                        return res.status(400).json({ status: 400, message: 'Uploaded file is empty.' });
                    }



                    let results = [];
                    // Detect format: Check if any row in the first 5 contains BenFileName
                    const isRawPfms = rawRows.slice(0, 5).some(r => r.join('').toLowerCase().includes('benfilename'));

                    if (isRawPfms) {
                        // Extract global attributes from SSRS format
                        // Extract global attributes from SSRS format independently
                        let state_code = '';
                        let payment_file_name = '';
                        let bill_date_pfms = '';

                        // Scan first 10 rows to locate our global values reliably
                        for (let i = 0; i < Math.min(10, rawRows.length); i++) {
                            const row = rawRows[i];
                            
                            const idxBfn = row.findIndex(c => c.toLowerCase() === 'benfilename');
                            if (idxBfn !== -1 && rawRows[i + 1]) {
                                payment_file_name = rawRows[i + 1][idxBfn] || payment_file_name;
                            }

                            const idxTb = row.findIndex(c => c.toLowerCase() === 'textbox53');
                            if (idxTb !== -1 && rawRows[i + 1]) {
                                state_code = rawRows[i + 1][idxTb] || state_code;
                            }

                            const idxDate = row.findIndex(c => c.toLowerCase() === 'signdate');
                            if (idxDate !== -1 && rawRows[i + 1]) {
                                bill_date_pfms = rawRows[i + 1][idxDate] || bill_date_pfms;
                            }
                        }

                        // Extract Beneficiary Detail rows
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
                                // Once we hit a blank or summary row, we can skip or stop
                                if (row.length === 0 || row.join('').trim() === '') continue;

                                const getCol = (name) => {
                                    const cleanName = name.replace(/\s+/g, '').toLowerCase();
                                    const idx = benHeaders.findIndex(h => h && h.replace(/\s+/g, '').toLowerCase() === cleanName);
                                    return (idx !== -1 && row[idx]) ? row[idx].replace(/,/g, '').trim() : '';
                                };

                                const netAmt = getCol('CNetAmt') || getCol('CNetAmt2');
                                // Valid data row has a numeric net amount
                                if (netAmt && netAmt.toLowerCase() !== 'cnetamt' && netAmt.toLowerCase() !== 'cnetamt2' && netAmt.toLowerCase() !== 'total' && !isNaN(parseFloat(netAmt))) {
                                    
                                    // Strip leading number code from district using regex (e.g., "506 - GUNTUR" -> "GUNTUR")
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
                                        topup: getCol('CTopupAmt2') || '0',
                                        _debugHeaders: benHeaders.join('|')
                                    });
                                }
                            }
                        }

                        if (results.length === 0) {
                            setTimeout(() => { try { fs.unlinkSync(req.file.path); } catch(e) {} }, 1000);
                            return res.status(400).json({ status: 400, message: 'Could not extract any beneficiary records from the raw PFMS report.' });
                        }

                    } else {
                        // STANDARD TEMPLATE parsing fallback
                        const expectedHeaders = [
                            'stateName', 'districtName', 'unique_txn_id', 'beneficiary_name', 
                            'account_no', 'ifsc_code', 'payment_file_name', 'bill_date_pfms', 
                            'gross_amount', 'net_amount', 'topup'
                        ];

                        const rawHeader = rawRows[0].map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
                        const missing = expectedHeaders.filter(eh => !rawHeader.includes(eh));

                        if (missing.length > 0) {
                            setTimeout(() => { try { fs.unlinkSync(req.file.path); } catch(e) {} }, 1000);
                            return res.status(400).json({ status: 400, message: `Invalid CSV format. Missing headers: ${missing.join(', ')}` });
                        }

                        // Map standard rows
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

                    // Perform DB Insert
                    try {
                        const userId = req.user ? (req.user.userId || req.user.Id) : null;
                        await pfmsService.processCsvData(results, userId);
                        setTimeout(() => { try { fs.unlinkSync(req.file.path); } catch(e) {} }, 1000);
                        res.status(200).json({
                            status: 200,
                            message: 'CSV raw PFMS data parsed and inserted successfully.',
                            insertedCount: results.length
                        });
                    } catch (error) {
                        console.error('Error inserting raw CSV data:', error);
                        setTimeout(() => { try { fs.unlinkSync(req.file.path); } catch(e) {} }, 1000);
                        res.status(500).json({ status: 500, message: 'Data conflict or error. ' + error.message });
                    }
                })
                .on('error', (err) => {
                    console.error('Error parsing File:', err);
                    setTimeout(() => { try { fs.unlinkSync(req.file.path); } catch(e) {} }, 1000);
                    res.status(500).json({ status: 500, message: 'Error parsing the file' });
                });

        } catch (error) {
            console.error('Error in uploadCsv:', error);
            setTimeout(() => { try { if (req.file && req.file.path) fs.unlinkSync(req.file.path); } catch(e) {} }, 1000);
            res.status(500).json({ status: 500, message: 'Internal server error', error: error.message });
        }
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

    async uploadSummaryCsv(req, res) {
        try {
            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded. Accepts .csv' });
            }

            const rawRows = [];
            
            fs.createReadStream(req.file.path)
                .pipe(csv({ headers: false }))
                .on('data', (data) => {
                    rawRows.push(Object.values(data).map(val => val ? val.trim() : ''));
                })
                .on('end', async () => {
                    if (rawRows.length === 0) {
                        try { fs.unlinkSync(req.file.path); } catch(e) {}
                        return res.status(400).json({ status: 400, message: 'Uploaded file is empty.' });
                    }



                    let results = [];
                    let globalRemark = '';

                    // 1. Find Textbox8 containing row (Global remark)
                    for (let i = 0; i < Math.min(10, rawRows.length); i++) {
                        const row = rawRows[i];
                        const idxTb8 = row.indexOf('Textbox8');
                        if (idxTb8 !== -1) {
                            // Data usually on row below header
                            globalRemark = (rawRows[i + 1] && rawRows[i + 1][idxTb8]) ? rawRows[i + 1][idxTb8] : globalRemark;
                            break;
                        }
                    }

                    // 2. Find internal headers row
                    let inDataSection = false;
                    let summaryHeaders = [];

                    for (let i = 0; i < rawRows.length; i++) {
                        const row = rawRows[i];
                        const headerLine = row.join(',').toLowerCase();

                        // Header detection based on common SSRS textboxes or names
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

                            // Valid data row check (ignore header or total rows)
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

                    setTimeout(() => { try { fs.unlinkSync(req.file.path); } catch(e) {} }, 1000);

                    if (results.length === 0) {
                        return res.status(400).json({ status: 400, message: 'Could not extract any summary records from the raw CSV.' });
                    }

                    // Perform DB Insert for summary
                    try {
                        const userId = req.user ? (req.user.userId || req.user.Id) : null;
                        await pfmsService.processSummaryCsvData(results, userId);
                        
                        return res.status(200).json({
                            status: 200,
                            message: `File uploaded successfully and ${results.length} rows inserted.`,
                            insertedCount: results.length,
                            data: results
                        });
                    } catch (error) {
                        console.error('Error inserting CSV summary data:', error);
                        return res.status(500).json({ status: 500, message: 'Internal server error while inserting CSV summary', error: error.message });
                    }
                })
                .on('error', (err) => {
                    console.error('Error parsing File:', err);
                    try { fs.unlinkSync(req.file.path); } catch(e) {}
                    return res.status(500).json({ status: 500, message: 'Error parsing the file' });
                });

        } catch (error) {
            console.error('Error in uploadSummaryCsv:', error);
            try { 
                if (req.file && req.file.path) fs.unlinkSync(req.file.path);
            } catch(e) {}
            return res.status(500).json({ status: 500, message: 'Internal server error', error: error.message });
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
    async updateProjectId(req, res) {
        try {
            const id = req.query.id;
            const projectUniqueId = req.body.projectUniqueId || req.body.projectId;

            if (!id || !projectUniqueId) {
                return res.status(400).json({ status: 400, message: 'Row ID and Project identifier (projectId) are required' });
            }

            const updated = await pfmsService.updateProjectId(id, projectUniqueId);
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

    async saveFinancialDetails(req, res) {
        try {
            const { rowId, data } = req.body;
            if (!rowId || !Array.isArray(data) || data.length === 0) {
                return res.status(400).json({ status: 400, message: 'Valid rowId and an array of data {projectId, amount} are required' });
            }

            const userId = req.user ? (req.user.userId || req.user.Id) : null;
            const savedResult = await pfmsService.saveFinancialDetails(rowId, data, userId);

            res.status(200).json({
                status: 200,
                message: 'Financial details saved successfully',
                data: savedResult.records,
                totalAmount: savedResult.totalAmount
            });
        } catch (error) {
            console.error('Error saving financial details:', error);
            res.status(500).json({ status: 500, message: error.message || 'Internal server error' });
        }
    }
}

module.exports = new PfmsController();
