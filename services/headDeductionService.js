const db = require("../models");

class HeadDeductionService {
  async createHeadDeduction(data) {
    return await db.headDeductions.create(data);
  }

  async getAllHeadDeductions({ page = 1, limit = 100, search } = {}) {
    const offset = (page - 1) * limit;
    const where = {};
    if (search) {
      where.name = { [db.Sequelize.Op.iLike]: `%${search}%` };
    }
    const { count, rows } = await db.headDeductions.findAndCountAll({
      where,
      order: [["name", "ASC"]],
      limit: parseInt(limit),
      offset: parseInt(offset),
    });
    return { data: rows, total: count, page: parseInt(page) };
  }

  async getHeadDeductionById(id) {
    const hd = await db.headDeductions.findByPk(id);
    if (!hd) throw new Error("Head Deduction not found");
    return hd;
  }

  async updateHeadDeduction(id, data) {
    const hd = await db.headDeductions.findByPk(id);
    if (!hd) throw new Error("Head Deduction not found");
    await hd.update(data);
    return hd;
  }

  async deleteHeadDeduction(id) {
    const hd = await db.headDeductions.findByPk(id);
    if (!hd) throw new Error("Head Deduction not found");
    await hd.update({ isActive: false });
    return hd;
  }
}

module.exports = new HeadDeductionService();
