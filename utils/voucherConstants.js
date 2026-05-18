const VOUCHER_STATUS = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PENDING: 'Pending',
  QUERY_RAISED: 'Query Raised',
  WAITING: 'Waiting',
  COMPLETED: 'Completed',
  NA: 'NA',
};

const APPROVAL_LEVELS = {
  L1: 'L1',
  L2: 'L2',
  L3: 'L3',
};

const ROLES = {
  STATE: ['State', 'Test Admin', 'SA', 'State Agency'],
  DISTRICT: ['District', 'DA', 'District Agency'],
  IA: ['IA', 'Implementing Agency'],
  MINISTRY: ['Ministry', 'MA', 'Ministry Agency', 'Ministry Admin'],
};

module.exports = { VOUCHER_STATUS, APPROVAL_LEVELS, ROLES };
