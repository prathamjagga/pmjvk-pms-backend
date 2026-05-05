const db = require('../models');
const { Sequelize } = require('sequelize');
const { decryptStringWithPrivateKey } = require("../utils/crypto");

class PfmsService {
    async processCsvData(rows, userId) {
        // Fetch all states for mapping
        const states = await db.states.findAll();
        const stateMap = {};
        states.forEach(s => {
            stateMap[s.name.toLowerCase().trim()] = s.Id;
        });

        // Prepare bulk insert data
        const dataToInsert = rows.map(row => {
            const rawStateName = row.stateName ? row.stateName.trim() : '';
            const matchedStateId = stateMap[rawStateName.toLowerCase()] || null;

            return {
                stateName: rawStateName,
                stateId: matchedStateId,
                districtName: row.districtName,
                unique_txn_id: row.unique_txn_id,
                beneficiary_name: row.beneficiary_name,
                account_no: row.account_no,
                ifsc_code: row.ifsc_code,
                payment_file_name: row.payment_file_name,
                bill_date_pfms: this.formatDate(row.bill_date_pfms),
                gross_amount: parseFloat(row.gross_amount && row.gross_amount.replace ? row.gross_amount.replace(/,/g, '') : row.gross_amount) || 0,
                net_amount: parseFloat(row.net_amount && row.net_amount.replace ? row.net_amount.replace(/,/g, '') : row.net_amount) || 0,
                topup: parseFloat(row.topup && row.topup.replace ? row.topup.replace(/,/g, '') : row.topup) || 0,
                uploadedBy: userId,
                _debugHeaders: row._debugHeaders
            };
        });

        // Validate and Deduplicate batch
        const uniqueSet = new Map();
        for (const item of dataToInsert) {
            if (!item.unique_txn_id || item.unique_txn_id.trim() === '') {
                throw new Error(`Missing Transaction ID (PmtInfId) for beneficiary: ${item.beneficiary_name || 'UNKNOWN'}. Expected data in PmtInfId column. Available Headers in File: [${item._debugHeaders}]`);
            }
            // Strip debug artifact before DB insertion
            delete item._debugHeaders;
            
            // Keep the latest instance if duplicates exist in the same file.
            uniqueSet.set(item.unique_txn_id, item);
        }

        const pristineInsertData = Array.from(uniqueSet.values());

        // Bulk insert or update 
        return await db.pfmsData.bulkCreate(pristineInsertData, {
            updateOnDuplicate: [
                'stateName', 'stateId', 'districtName', 'beneficiary_name', 'account_no', 
                'ifsc_code', 'payment_file_name', 'bill_date_pfms', 
                'gross_amount', 'net_amount', 'topup', 'uploadedBy'
            ]
        });
    }

    formatDate(dateStr) {
        if (!dateStr) return null;
        const trimmed = dateStr.trim();
        const datePart = trimmed.split(' ')[0];
        const parts = datePart.includes('-') ? datePart.split('-') : datePart.split('/');
        
        if (parts.length === 3) {
            let [d, m, y] = parts;
            // Handle YYYY-MM-DD
            if (d.length === 4) return datePart;
            
            // Handle DD-MMM-YYYY (e.g. 19-Mar-2026)
            const months = {
                jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
                jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
            };
            if (isNaN(parseInt(m))) {
                const mKey = m.toLowerCase().substring(0, 3);
                m = months[mKey] || '01';
            }
            
            return `${y}-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
        }
        return datePart;
    }

    async getList(query) {
        const { limit = 20, page = 1, search } = query;
        const offset = (page - 1) * limit;

        const whereClause = {};
        if (search) {
            whereClause[Sequelize.Op.or] = [
                { unique_txn_id: { [Sequelize.Op.like]: `%${search}%` } },
                { payment_file_name: { [Sequelize.Op.like]: `%${search}%` } },
                { beneficiary_name: { [Sequelize.Op.like]: `%${search}%` } }
            ];
        }

        const { count, rows } = await db.pfmsData.findAndCountAll({
            where: whereClause,
            include: [
                {
                    model: db.users,
                    as: 'uploader',
                    attributes: ['Id', 'name']
                },
                {
                    model: db.projects,
                    as: 'project',
                    attributes: ['Id', 'projectUniqueId', 'stateId'],
                    include: [
                        { model: db.states, as: 'state', attributes: ['name'] },
                        { model: db.districts, as: 'district', attributes: ['name'] },
                        { model: db.blocks, as: 'block', attributes: ['name'] }
                    ]
                }
            ],
            limit: parseInt(limit, 10),
            offset: parseInt(offset, 10),
            order: [['createdAt', 'DESC'], ['Id', 'ASC']]
        });

        // We need to fetch related Project Id, State, District from vouchers
        const uniqueTxnIds = rows.map(r => r.unique_txn_id);
        const vouchersData = await db.vouchers.findAll({
            where: { pfmsId: { [Sequelize.Op.in]: uniqueTxnIds } },
            include: [
                {
                    model: db.projects,
                    as: 'project',
                    attributes: ['Id', 'projectUniqueId'],
                    include: [
                        { model: db.states, as: 'state', attributes: ['name'] },
                        { model: db.districts, as: 'district', attributes: ['name'] }
                    ]
                }
            ]
        });

        // Map vouchers data by pfmsId
        const voucherMap = {};
        vouchersData.forEach(v => {
            if (v.pfmsId && v.project) {
                voucherMap[v.pfmsId] = {
                    projectId: v.project.projectUniqueId,
                    stateName: v.project.state ? v.project.state.name : '',
                    districtName: v.project.district ? v.project.district.name : '',
                    blockName: v.project.block ? v.project.block.name : ''
                };
            }
        });

        // Merge the data
        console.log(`PFMS List Trace: Found ${rows.length} rows, and ${vouchersData.length} voucher overlaps.`);
        
        const finalRows = rows.map(r => {
            const mapped = voucherMap[r.unique_txn_id] || {};
            const rowJson = r.toJSON();
            
            const hasDirectLink = !!rowJson.project;
            const projId = hasDirectLink ? rowJson.project.projectUniqueId : (mapped.projectId || '');
            
            try {
                const { projectId, ...rest } = rowJson;
                return {
                    ...rest,
                    projectId: projId,
                    projectUniqueId: projId,
                    linkedProjectStateName: hasDirectLink ? rowJson.project.state?.name : (mapped.stateName || ''),
                    linkedProjectDistrictName: hasDirectLink ? rowJson.project.district?.name : (mapped.districtName || ''),
                    linkedProjectBlockName: hasDirectLink ? rowJson.project.block?.name : (mapped.blockName || '')
                };
            } catch (e) {
                console.error(`Error processing row ${r.unique_txn_id}:`, e);
                return null;
            }
        }).filter(Boolean);

        const decryptedFinalRows = await Promise.all(
            finalRows.map(async (row) => {
                if (row?.uploader?.name) {
                    try {
                        row.uploader.name = await decryptStringWithPrivateKey(
                            String(row.uploader.name),
                            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
                        );
                    } catch (error) {}
                }
                return row;
            })
        );

        console.log(`PFMS List Trace: Successfully mapped ${finalRows.length} rows.`);
        return {
            total: count,
            page: parseInt(page, 10),
            data: decryptedFinalRows
        };
    }

    async getListGroupedByStatePaymentFile() {
        const rows = await db.pfmsData.findAll({
            include: [
                {
                    model: db.users,
                    as: 'uploader',
                    attributes: ['Id', 'name']
                },
                {
                    model: db.pfmsSummary,
                    as: 'summaryFile',
                    required: false,
                    attributes: ['SanctionStatus']
                },
                {
                    model: db.projects,
                    as: 'project',
                    attributes: ['Id', 'projectUniqueId', 'projectName'],
                    include: [
                        { model: db.states, as: 'state', attributes: ['Id', 'name'] },
                        { model: db.districts, as: 'district', attributes: ['name'] },
                        { model: db.blocks, as: 'block', attributes: ['name'] },
                        {
                            model: db.projectFinancialDetails,
                            as: 'financialDetails',
                            attributes: ['totalProjectCost', 'centralSupport', 'totalCentralUcReceived', 'total_billed_amount', 'maxEligibleAmt']
                        }
                    ]
                }
            ],
            order: [['createdAt', 'DESC'], ['Id', 'ASC']]
        });

        const uniqueTxnIds = rows.map(r => r.unique_txn_id).filter(Boolean);
        const vouchersData = await db.vouchers.findAll({
            where: { pfmsId: { [Sequelize.Op.in]: uniqueTxnIds } },
            include: [
                {
                    model: db.projects,
                    as: 'project',
                    attributes: ['Id', 'projectUniqueId', 'projectName'],
                    include: [
                        { model: db.states, as: 'state', attributes: ['Id', 'name'] },
                        { model: db.districts, as: 'district', attributes: ['name'] },
                        { model: db.blocks, as: 'block', attributes: ['name'] },
                        {
                            model: db.projectFinancialDetails,
                            as: 'financialDetails',
                            attributes: ['totalProjectCost', 'centralSupport', 'totalCentralUcReceived', 'total_billed_amount', 'maxEligibleAmt']
                        }
                    ]
                }
            ]
        });

        const voucherMap = {};
        vouchersData.forEach(v => {
            if (v.pfmsId) {
                voucherMap[v.pfmsId] = {
                    projectId: v.project?.projectUniqueId || '',
                    projectName: v.project?.projectName || '',
                    stateName: v.project?.state?.name || '',
                    stateId: v.project?.state?.Id || '',
                    districtName: v.project?.district?.name || '',
                    blockName: v.project?.block?.name || '',
                    totalProjectCost: v.project?.financialDetails?.totalProjectCost ?? null,
                    centralShare: v.project?.financialDetails?.centralSupport ?? null,
                    totalCentralUcReceived: v.project?.financialDetails?.totalCentralUcReceived ?? null,
                    totalBilledAmount: v.project?.financialDetails?.total_billed_amount ?? null,
                    maxEligibleAmt: v.project?.financialDetails?.maxEligibleAmt ?? null
                };
            }
        });

        const finalRows = rows.map(r => {
            const mapped = voucherMap[r.unique_txn_id] || {};
            const rowJson = r.toJSON();
            
            // Prioritize direct link if available, fallback to voucher mapping
            const hasDirectLink = !!rowJson.project;
            const projectId = hasDirectLink ? rowJson.project.projectUniqueId : (mapped.projectId || '');
            const centralShare = hasDirectLink ? (rowJson.project.financialDetails?.centralSupport ?? null) : mapped.centralShare;
            const totalCentralUcReceived = hasDirectLink
                ? (rowJson.project.financialDetails?.totalCentralUcReceived ?? null)
                : mapped.totalCentralUcReceived;
            const totalBilledAmount = hasDirectLink
                ? (rowJson.project.financialDetails?.total_billed_amount ?? null)
                : mapped.totalBilledAmount;
            const netAmount = rowJson.net_amount != null ? Number(rowJson.net_amount) : null;

            // Override DB maxEligibleAmt with computed value:
            // centralSupport - (totalCentralUcReceived + total_billed_amount)
            const hasAllInputs =
                centralShare != null &&
                totalCentralUcReceived != null &&
                totalBilledAmount != null &&
                !Number.isNaN(Number(centralShare)) &&
                !Number.isNaN(Number(totalCentralUcReceived)) &&
                !Number.isNaN(Number(totalBilledAmount));

            const computedMaxEligibleAmt = hasAllInputs
                ? (Number(centralShare)) - ((Number(totalCentralUcReceived)) + Number(totalBilledAmount))
                : null;

            const isApproved =
                !!projectId &&
                computedMaxEligibleAmt != null &&
                netAmount != null &&
                netAmount <= computedMaxEligibleAmt;

            const overriddenProject = rowJson.project
                ? {
                    ...rowJson.project,
                    financialDetails: rowJson.project.financialDetails
                        ? {
                            ...rowJson.project.financialDetails,
                            maxEligibleAmt: computedMaxEligibleAmt
                        }
                        : rowJson.project.financialDetails
                }
                : rowJson.project;

            const isEligible =
                !!projectId &&
                computedMaxEligibleAmt != null &&
                netAmount != null &&
                netAmount <= computedMaxEligibleAmt;

            const isClosedFromSummary =
                rowJson.summaryFile?.SanctionStatus === 'Closed';
            const finalStatus = rowJson.billStatus
                ? rowJson.billStatus
                : (isClosedFromSummary ? 'Closed' : 'Pending');

            return {
                ...rowJson,
                project: overriddenProject,
                projectId,
                linkedProjectName: hasDirectLink ? rowJson.project.projectName : (mapped.projectName || ''),
                linkedProjectStateName: hasDirectLink ? (rowJson.project.state?.name || '') : (mapped.stateName || ''),
                linkedProjectDistrictName: hasDirectLink ? (rowJson.project.district?.name || '') : (mapped.districtName || ''),
                linkedProjectBlockName: hasDirectLink ? (rowJson.project.block?.name || '') : (mapped.blockName || ''),
                totalProjectCost: hasDirectLink ? (rowJson.project.financialDetails?.totalProjectCost ?? null) : mapped.totalProjectCost,
                centralShare,
                totalCentralUcReceived,
                maxEligibleAmt: computedMaxEligibleAmt,
                status: finalStatus,
                isEligible: isEligible
            };
        });

        const decryptedFinalRows = await Promise.all(
            finalRows.map(async (row) => {
                if (row?.uploader?.name) {
                    try {
                        row.uploader.name = await decryptStringWithPrivateKey(
                            String(row.uploader.name),
                            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
                        );
                    } catch (error) {}
                }
                return row;
            })
        );

        const groupedMap = new Map();

        decryptedFinalRows.forEach(row => {
            const stateName = row.stateName || 'Unknown';
            const paymentFileName = row.payment_file_name || 'Unknown';

            if (!groupedMap.has(stateName)) {
                groupedMap.set(stateName, {
                    stateName,
                    totalPaymentFiles: 0,
                    _paymentFileSet: new Set(),
                    paymentFiles: new Map()
                });
            }

            const stateGroup = groupedMap.get(stateName);
            stateGroup._paymentFileSet.add(paymentFileName);

            if (!stateGroup.paymentFiles.has(paymentFileName)) {
                stateGroup.paymentFiles.set(paymentFileName, {
                    paymentFileName,
                    records: []
                });
            }

            stateGroup.paymentFiles.get(paymentFileName).records.push(row);
        });

        const data = Array.from(groupedMap.values()).map(stateGroup => ({
            stateName: stateGroup.stateName,
            totalPaymentFiles: stateGroup._paymentFileSet.size,
            paymentFiles: Array.from(stateGroup.paymentFiles.values())
        }));

        return {
            data
        };
    }

    async processSummaryCsvData(rows, userId) {
        const dataToInsert = rows.map(row => {
            let status = 'PENDING'; // Default to PENDING
            if (row.remark) {
                const remarkLower = row.remark.toLowerCase();
                if (remarkLower.includes('accepted')) {
                    status = 'ACCEPTED';
                } else if (remarkLower.includes('rejected')) {
                    status = 'REJECTED';
                } else if (remarkLower.includes('pending')) {
                    status = 'PENDING';
                }
            }

            const sanctionStatus = row.SanctionStatusText || null;

            return {
                s_no: row.s_no,
                payment_file_name: row.payment_file_name,
                bill_date_pfms: this.formatDate(row.bill_date_pfms),
                SanctionStatusText: row.SanctionStatusText,
                SanctionStatus: sanctionStatus,
                CenterShareAmount: parseFloat(row.CenterShareAmount) || 0,
                StateShareAmount: parseFloat(row.StateShareAmount) || 0,
                TotalGrossAmt: parseFloat(row.TotalGrossAmt) || 0,
                TotalNetAmt1: parseFloat(row.TotalNetAmt1) || 0,
                no_of_txn: parseInt(row.no_of_txn, 10) || 0,
                remark: row.remark,
                status: status,
                uploadedBy: userId
            };
        });

        return await db.pfmsSummary.bulkCreate(dataToInsert, {
            updateOnDuplicate: [
                's_no', 'bill_date_pfms', 'SanctionStatusText', 'SanctionStatus',
                'CenterShareAmount', 'StateShareAmount', 'TotalGrossAmt',
                'TotalNetAmt1', 'no_of_txn', 'remark', 'status', 'uploadedBy'
            ]
        });
    }

    async getSummaryList(query) {
        const { limit = 20, page = 1, search } = query;
        const offset = (page - 1) * limit;

        const whereClause = {};
        if (search) {
            whereClause[Sequelize.Op.or] = [
                { payment_file_name: { [Sequelize.Op.like]: `%${search}%` } },
                { SanctionStatusText: { [Sequelize.Op.like]: `%${search}%` } },
                { remark: { [Sequelize.Op.like]: `%${search}%` } }
            ];
        }

        const { count, rows } = await db.pfmsSummary.findAndCountAll({
            where: whereClause,
            include: [
                {
                    model: db.users,
                    as: 'uploader',
                    attributes: ['Id', 'name']
                }
            ],
            limit: parseInt(limit, 10),
            offset: parseInt(offset, 10),
            order: [['createdAt', 'DESC'], ['Id', 'ASC']]
        });

        const decryptedRows = await Promise.all(
            rows.map(async (row) => {
                const rowJson = row.toJSON();
                if (rowJson?.uploader?.name) {
                    try {
                        rowJson.uploader.name = await decryptStringWithPrivateKey(
                            String(rowJson.uploader.name),
                            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
                        );
                    } catch (error) {}
                }
                return rowJson;
            })
        );

        return {
            total: count,
            page: parseInt(page, 10),
            data: decryptedRows
        };
    }

    async getSummaryExport(query) {
        const { search } = query;

        const whereClause = {};
        if (search) {
            whereClause[Sequelize.Op.or] = [
                { payment_file_name: { [Sequelize.Op.like]: `%${search}%` } },
                { SanctionStatusText: { [Sequelize.Op.like]: `%${search}%` } },
                { remark: { [Sequelize.Op.like]: `%${search}%` } }
            ];
        }

        const rows = await db.pfmsSummary.findAll({
            where: whereClause,
            include: [
                {
                    model: db.users,
                    as: 'uploader',
                    attributes: ['Id', 'name']
                }
            ],
            order: [['createdAt', 'DESC'], ['Id', 'ASC']]
        });

        return Promise.all(
            rows.map(async (row) => {
                const rowJson = row.toJSON();
                if (rowJson?.uploader?.name) {
                    try {
                        rowJson.uploader.name = await decryptStringWithPrivateKey(
                            String(rowJson.uploader.name),
                            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
                        );
                    } catch (error) {}
                }
                return rowJson;
            })
        );
    }
    async updateProjectId(id, identifier) {
        const record = await db.pfmsData.findByPk(id);
        if (!record) {
            throw new Error(`PFMS Record with ID ${id} not found`);
        }

        // Smart lookup: check Id, projectUniqueId, or projectName
        let project = await db.projects.findByPk(identifier);
        
        if (!project) {
            project = await db.projects.findOne({ where: { projectUniqueId: identifier } });
        }

        if (!project) {
            project = await db.projects.findOne({ where: { projectName: identifier } });
        }

        if (!project) {
            throw new Error(`Project matching "${identifier}" not found`);
        }

        record.projectId = project.projectUniqueId;
        const saved = await record.save();
        
        const rowJson = saved.toJSON();
        return {
            ...rowJson,
            projectUniqueId: project.projectUniqueId
        };
    }

    async saveFinancialDetails(rowId, data, userId) {
        const transaction = await db.sequelize.transaction();
        try {
            const pfmsRow = await db.pfmsData.findByPk(rowId, { transaction });
            if (!pfmsRow) {
                throw new Error(`PFMS Record with ID ${rowId} not found`);
            }

            // Extract single project linkage (handle both array and object)
            const inputData = Array.isArray(data) ? data[0] : data;
            if (!inputData || !inputData.projectId) {
                throw new Error('Valid projectId is required.');
            }

            const projectId = inputData.projectId;
            const amount = parseFloat(inputData.amount) || 0;
            const grossAmount = parseFloat(pfmsRow.gross_amount) || 0;

            // Validate projectId existence and resolve to internal Id
            const projectExists = await db.projects.findOne({
                where: { projectUniqueId: projectId },
                transaction
            });
            if (!projectExists) {
                throw new Error(`Project with ID "${projectId}" not found. Please provide a valid projectUniqueId.`);
            }

            if (amount > grossAmount) {
                throw new Error(`Requested amount (${amount}) exceeds the gross amount (${grossAmount}) of the PFMS record.`);
            }

            // Synchronize projectUniqueId to pfmsData (it uses projectUniqueId as FK)
            pfmsRow.projectId = projectId;
            await pfmsRow.save({ transaction });

            // Remove existing financial details for this rowId (Enforce 1:1)
            await db.pfmsFinancialDetails.destroy({
                where: { rowId },
                transaction
            });

            // Insert new data (pfmsFinancialDetails uses the internal projects.Id as FK)
            const createdRecord = await db.pfmsFinancialDetails.create({
                rowId,
                projectId: projectExists.Id,
                amount: amount,
                createdBy: userId,
                updatedBy: userId
            }, { transaction });

            await transaction.commit();
            return {
                record: createdRecord,
                totalAmount: amount
            };
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    }

    async updateStatus(id, status, remarks) {
        if(status === 'Approve') status = 'Approved';
        if(status === 'Reject') status = 'Rejected';
        if(!["Approved", "Rejected"].includes(status)) {
            throw new Error("Status must be either 'Approve', 'Reject', 'Approved' or 'Rejected'");
        }
        const record = await db.pfmsData.findByPk(id, {
            include: [
                {
                    model: db.projects,
                    as: 'project',
                    required: false,
                    include: [
                        {
                            model: db.projectFinancialDetails,
                            as: 'financialDetails',
                            required: false
                        }
                    ]
                }
            ]
        });
        if (!record) {
            throw new Error(`PFMS Record with ID ${id} not found`);
        }

        if (status === 'Rejected' && (!remarks || remarks.trim() === '')) {
            throw new Error('Remarks are required when rejecting a record');
        }

        if (status === 'Approved') {
            if (!record.project) {
                throw new Error('Cannot approve record: project is not linked');
            }

            const centralSupport = record.project?.financialDetails?.centralSupport;
            const totalCentralUcReceived = record.project?.financialDetails?.totalCentralUcReceived;
            const totalBilledAmount = record.project?.financialDetails?.total_billed_amount;
            const netAmount = record.net_amount;

            const hasAllInputs =
                centralSupport !== null &&
                centralSupport !== undefined &&
                totalCentralUcReceived !== null &&
                totalCentralUcReceived !== undefined &&
                totalBilledAmount !== null &&
                totalBilledAmount !== undefined &&
                !Number.isNaN(Number(centralSupport)) &&
                !Number.isNaN(Number(totalCentralUcReceived)) &&
                !Number.isNaN(Number(totalBilledAmount));

            const maxEligibleAmt = hasAllInputs
                ? (Number(centralSupport)) -
                  ((Number(totalCentralUcReceived)) + Number(totalBilledAmount))
                : null;

            if (
                maxEligibleAmt === null ||
                maxEligibleAmt === undefined ||
                netAmount === null ||
                netAmount === undefined ||
                Number.isNaN(Number(maxEligibleAmt)) ||
                Number.isNaN(Number(netAmount)) ||
                Number(maxEligibleAmt) < Number(netAmount)
            ) {
                throw new Error('Maximum Eligible Amount for the project must be greater than or equal to Net Amount in Payment File');
            }
        }

        record.billStatus = status;
        if (remarks !== undefined) {
            record.remarks = remarks;
        }

        await record.save();
        return record;
    }

    async bulkUpdateStatusByFile(paymentFileName, status, remarks) {
        if(status === 'Approve') status = 'Approved';
        if(status === 'Reject') status = 'Rejected';
        if(!["Approved", "Rejected"].includes(status)) {
            throw new Error("Status must be either 'Approve', 'Reject', 'Approved' or 'Rejected'");
        }

        const records = await db.pfmsData.findAll({
            where: { payment_file_name: paymentFileName },
            include: [
                {
                    model: db.projects,
                    as: 'project',
                    required: false,
                    include: [
                        {
                            model: db.projectFinancialDetails,
                            as: 'financialDetails',
                            required: false
                        }
                    ]
                }
            ]
        });

        if (records.length === 0) {
            throw new Error(`No records found for Payment File: ${paymentFileName}`);
        }

        return await this._processBulkStatusUpdate(records, status, remarks);
    }

    async bulkUpdateStatusByIds(ids, status, remarks) {
        if(status === 'Approve') status = 'Approved';
        if(status === 'Reject') status = 'Rejected';
        if(!["Approved", "Rejected"].includes(status)) {
            throw new Error("Status must be either 'Approve', 'Reject', 'Approved' or 'Rejected'");
        }

        const records = await db.pfmsData.findAll({
            where: { Id: { [Sequelize.Op.in]: ids } },
            include: [
                {
                    model: db.projects,
                    as: 'project',
                    required: false,
                    include: [
                        {
                            model: db.projectFinancialDetails,
                            as: 'financialDetails',
                            required: false
                        }
                    ]
                }
            ]
        });

        if (records.length === 0) {
            throw new Error(`No records found for the provided IDs`);
        }

        return await this._processBulkStatusUpdate(records, status, remarks);
    }

    async _processBulkStatusUpdate(records, status, remarks) {
        if (status === 'Rejected' && (!remarks || remarks.trim() === '')) {
            throw new Error('Remarks are required when rejecting records');
        }

        const results = {
            total: records.length,
            updated: 0,
            failed: 0,
            errors: []
        };

        const transaction = await db.sequelize.transaction();
        try {
            for (const record of records) {
                try {
                    if (status === 'Approved') {
                        // Check eligibility
                        if (!record.project) {
                            throw new Error('Project is not linked');
                        }

                        const centralSupport = record.project?.financialDetails?.centralSupport;
                        const totalCentralUcReceived = record.project?.financialDetails?.totalCentralUcReceived;
                        const totalBilledAmount = record.project?.financialDetails?.total_billed_amount;
                        const netAmount = record.net_amount;

                        const hasAllInputs =
                            centralSupport !== null &&
                            centralSupport !== undefined &&
                            totalCentralUcReceived !== null &&
                            totalCentralUcReceived !== undefined &&
                            totalBilledAmount !== null &&
                            totalBilledAmount !== undefined &&
                            !Number.isNaN(Number(centralSupport)) &&
                            !Number.isNaN(Number(totalCentralUcReceived)) &&
                            !Number.isNaN(Number(totalBilledAmount));

                        const maxEligibleAmt = hasAllInputs
                            ? (Number(centralSupport)) -
                              ((Number(totalCentralUcReceived)) + Number(totalBilledAmount))
                            : null;

                        if (
                            maxEligibleAmt === null ||
                            maxEligibleAmt === undefined ||
                            netAmount === null ||
                            netAmount === undefined ||
                            Number.isNaN(Number(maxEligibleAmt)) ||
                            Number.isNaN(Number(netAmount)) ||
                            Number(maxEligibleAmt) < Number(netAmount)
                        ) {
                            throw new Error('Maximum Eligible Amount for the project must be greater than or equal to Net Amount');
                        }
                    }

                    record.billStatus = status;
                    if (remarks !== undefined) {
                        record.remarks = remarks;
                    }

                    await record.save({ transaction });
                    results.updated++;
                } catch (err) {
                    results.failed++;
                    results.errors.push({ id: record.Id, error: err.message });
                }
            }
            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }

        return results;
    }


    async isFileAlreadyUploaded(paymentFileName, type) {
        if (!paymentFileName) return false;
        
        if (type === 'payment') {
            const exists = await db.pfmsData.findOne({
                where: { payment_file_name: paymentFileName }
            });
            return !!exists;
        } else if (type === 'summary') {
            const exists = await db.pfmsSummary.findOne({
                where: { payment_file_name: paymentFileName }
            });
            return !!exists;
        }
        return false;
    }
}

module.exports = new PfmsService();
