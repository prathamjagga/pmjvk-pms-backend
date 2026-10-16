const db = require("../models");

class ContractorService {
  async assertStateExists(stateId) {
    const state = await db.states.findByPk(stateId, { attributes: ["Id"] });
    if (!state) throw Object.assign(new Error("State not found"), { status: 400 });
  }

  async createContractor(data) {
    await this.assertStateExists(data.stateId);
    return await db.contractors.create(data);
  }

  async getAllContractors({ page = 1, limit = 50, search, stateId } = {}) {
    const offset = (page - 1) * limit;
    const where = {};
    // A contractor belongs to one State and is offered only for projects of that State
    if (stateId) where.stateId = stateId;
    if (search) {
      where[db.Sequelize.Op.or] = [
        { contractorName: { [db.Sequelize.Op.iLike]: `%${search}%` } },
        { accountNumber: { [db.Sequelize.Op.iLike]: `%${search}%` } },
        { ifscCode: { [db.Sequelize.Op.iLike]: `%${search}%` } },
      ];
    }
    const { count, rows } = await db.contractors.findAndCountAll({
      where,
      order: [["contractorName", "ASC"]],
      limit: parseInt(limit),
      offset: parseInt(offset),
    });
    return { data: rows, total: count, page: parseInt(page) };
  }

  async getContractorById(id) {
    const contractor = await db.contractors.findByPk(id);
    if (!contractor) throw new Error("Contractor not found");
    return contractor;
  }

  async updateContractor(id, data) {
    const contractor = await db.contractors.findByPk(id);
    if (!contractor) throw new Error("Contractor not found");
    if (data.stateId) await this.assertStateExists(data.stateId);
    await contractor.update(data);
    return contractor;
  }

  async deleteContractor(id) {
    const contractor = await db.contractors.findByPk(id);
    if (!contractor) throw new Error("Contractor not found");
    await contractor.update({ status: "Inactive" });
    return contractor;
  }
}

module.exports = new ContractorService();
