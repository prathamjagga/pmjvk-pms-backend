"use strict";

/**
 * A unit may be assigned to many users.
 * The same user cannot be assigned to that unit more than once.
 */
module.exports = {
  async up(queryInterface) {
    const indexes = await queryInterface.showIndex("nirdprUnitAssignments");
    const names = new Set(indexes.map((index) => index.name));

    if (names.has("uq_nirdpr_unit_assignments_unit")) {
      await queryInterface.removeIndex(
        "nirdprUnitAssignments",
        "uq_nirdpr_unit_assignments_unit"
      );
    }

    if (!names.has("idx_nirdpr_unit_assignments_unit")) {
      await queryInterface.addIndex("nirdprUnitAssignments", ["projectUnitId"], {
        name: "idx_nirdpr_unit_assignments_unit",
      });
    }

    if (!names.has("uq_nirdpr_unit_assignments_user_unit")) {
      await queryInterface.addIndex(
        "nirdprUnitAssignments",
        ["userId", "projectUnitId"],
        {
          unique: true,
          name: "uq_nirdpr_unit_assignments_user_unit",
        }
      );
    }
  },

  async down(queryInterface) {
    const indexes = await queryInterface.showIndex("nirdprUnitAssignments");
    const names = new Set(indexes.map((index) => index.name));

    if (names.has("uq_nirdpr_unit_assignments_user_unit")) {
      await queryInterface.removeIndex(
        "nirdprUnitAssignments",
        "uq_nirdpr_unit_assignments_user_unit"
      );
    }

    if (names.has("idx_nirdpr_unit_assignments_unit")) {
      await queryInterface.removeIndex(
        "nirdprUnitAssignments",
        "idx_nirdpr_unit_assignments_unit"
      );
    }

    await queryInterface.addIndex("nirdprUnitAssignments", ["projectUnitId"], {
      unique: true,
      name: "uq_nirdpr_unit_assignments_unit",
    });
  },
};
