'use strict';

const { genrateUUI } = require('../utils/generateUniqueId');
const db = require('../models');

const TPQC_MODULE = {
    name: 'TPQC',
    slug: 'tpqc',
};

const TPQC_PERMISSIONS = [
    {
        name: 'Create TPQC Questionnaire',
        slug: 'TPQC_QUESTIONNAIRE_CREATE',
    },
    {
        name: 'Publish TPQC Questionnaire',
        slug: 'TPQC_QUESTIONNAIRE_PUBLISH',
    },
    {
        name: 'Deactivate TPQC Questionnaire',
        slug: 'TPQC_QUESTIONNAIRE_DEACTIVATE',
    },
    {
        name: 'Manage TPQC Questionnaire',
        slug: 'TPQC_QUESTIONNAIRE_MANAGE',
    },
];

const ADMIN_ROLE_NAMES = [
    'admin',
    'administrator',
    'pmu',
    'pmu admin',
    'pmu officer',
    'ministry',
    'ministry officer',
];

module.exports = {
    async up(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();

        try {
            const [module] = await db.appModules.findOrCreate({
                where: { slug: TPQC_MODULE.slug },
                defaults: {
                    Id: genrateUUI(),
                    name: TPQC_MODULE.name,
                    slug: TPQC_MODULE.slug,
                    isActive: true,
                },
                transaction,
            });

            const permissions = [];

            for (const definition of TPQC_PERMISSIONS) {
                const [permission] = await db.appPermissions.findOrCreate({
                    where: { slug: definition.slug },
                    defaults: {
                        Id: genrateUUI(),
                        moduleId: module.Id,
                        name: definition.name,
                        slug: definition.slug,
                        isActive: true,
                    },
                    transaction,
                });

                if (permission.moduleId !== module.Id) {
                    await permission.update(
                        { moduleId: module.Id, isActive: true },
                        { transaction }
                    );
                }

                permissions.push(permission);
            }

            const roles = await db.roles.findAll({ transaction });

            for (const role of roles) {
                const roleName = String(role.name || '').trim().toLowerCase();
                const roleLabel = String(role.label || '').trim().toLowerCase();

                if (!ADMIN_ROLE_NAMES.includes(roleName) && !ADMIN_ROLE_NAMES.includes(roleLabel)) {
                    continue;
                }

                for (const permission of permissions) {
                    await db.rolePermissions.findOrCreate({
                        where: {
                            roleId: role.Id,
                            moduleId: module.Id,
                            permissionId: permission.Id,
                        },
                        defaults: {
                            Id: genrateUUI(),
                            roleId: role.Id,
                            moduleId: module.Id,
                            permissionId: permission.Id,
                        },
                        transaction,
                    });
                }
            }

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down(queryInterface) {
        const transaction = await queryInterface.sequelize.transaction();

        try {
            const module = await db.appModules.findOne({
                where: { slug: TPQC_MODULE.slug },
                transaction,
            });

            if (module) {
                await db.rolePermissions.destroy({
                    where: { moduleId: module.Id },
                    transaction,
                });
                await db.appPermissions.destroy({
                    where: { moduleId: module.Id },
                    transaction,
                });
                await db.appModules.destroy({
                    where: { Id: module.Id },
                    transaction,
                });
            }

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },
};
