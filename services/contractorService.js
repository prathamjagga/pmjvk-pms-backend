const db = require("../models");

class ContractorService {
  async createContractor(data) {
    return await db.contractors.create(data);
  }

  async getAllContractors({ page = 1, limit = 50, search } = {}) {
    const offset = (page - 1) * limit;
    const where = {};
    if (search) {
      where[db.Sequelize.Op.or] = [
        { name: { [db.Sequelize.Op.iLike]: `%${search}%` } },
        { accountNumber: { [db.Sequelize.Op.iLike]: `%${search}%` } },
        { ifscCode: { [db.Sequelize.Op.iLike]: `%${search}%` } },
      ];
    }
    const { count, rows } = await db.contractors.findAndCountAll({
      where,
      order: [["createdAt", "DESC"]],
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
    await contractor.update(data);
    return contractor;
  }

  async deleteContractor(id) {
    const contractor = await db.contractors.findByPk(id);
    if (!contractor) throw new Error("Contractor not found");
    await contractor.update({ isActive: false });
    return contractor;
  }
}

module.exports = new ContractorService();
