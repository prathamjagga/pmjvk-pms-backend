'use strict';

const { genrateUUI } = require('../utils/generateUniqueId');

const USER_MANAGEMENT_MODULE_NAME = 'User Management';
const USER_MANAGEMENT_MODULE_SLUG = 'user-management';
const PERMISSION_DEFS = [
  { name: 'View Users', slug: 'view_users' },
  { name: 'Create User', slug: 'create_user' },
  { name: 'Edit User', slug: 'edit_user' },
];
const PERMISSION_SLUGS = PERMISSION_DEFS.map((permission) => permission.slug);

const ensureUserManagementModule = async (queryInterface) => {
  const [modules] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "appModules"
     WHERE name = :moduleName OR slug = :moduleSlug
     LIMIT 1`,
    {
      replacements: {
        moduleName: USER_MANAGEMENT_MODULE_NAME,
        moduleSlug: USER_MANAGEMENT_MODULE_SLUG,
      },
    }
  );

  if (modules.length) {
    return modules[0].Id;
  }

  const moduleId = genrateUUI();
  const now = new Date();

  await queryInterface.bulkInsert('appModules', [
    {
      Id: moduleId,
      name: USER_MANAGEMENT_MODULE_NAME,
      slug: USER_MANAGEMENT_MODULE_SLUG,
      icon: 'users',
      order: 10,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  return moduleId;
};

const ensureUserManagementPermissions = async (queryInterface, moduleId) => {
  const [permissions] = await queryInterface.sequelize.query(
    `SELECT "Id", slug
     FROM "appPermissions"
     WHERE "moduleId" = :moduleId
       AND slug IN (:slugs)`,
    { replacements: { moduleId, slugs: PERMISSION_SLUGS } }
  );

  const permissionBySlug = Object.fromEntries(
    permissions.map((permission) => [permission.slug, permission.Id])
  );

  const now = new Date();
  const missing = PERMISSION_DEFS.filter((permission) => !permissionBySlug[permission.slug]);

  if (missing.length) {
    const rows = missing.map((permission) => {
      const id = genrateUUI();
      permissionBySlug[permission.slug] = id;
      return {
        Id: id,
        moduleId,
        name: permission.name,
        slug: permission.slug,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
    });

    await queryInterface.bulkInsert('appPermissions', rows);
  }

  return permissionBySlug;
};

const MAPPINGS = [
  {
    actor: 'State Agency',
    createTargets: [
      'State Officer',
      'District Officer',
      'Field Officer'
    ],
    viewTargets: [
      'State Officer',
      'District Officer',
      'Field Officer'
    ],
    scopeType: 'same_state'
  },
  {
    actor: 'PMU Line Ministry',
    createTargets: [
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'Ministry Admin',
      'State Officer',
      
    ],
    viewTargets: [
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'Ministry Admin',
      'State Officer',
    ],
    scopeType: 'all'
  },
  {
    actor: 'Line Ministry',
    createTargets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'Ministry Admin',
      'State Officer',
    ],
    viewTargets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'Ministry Admin',
      'State Officer',
    ],
    scopeType: 'all'
  },
  {
    actor: 'PMU Ministry Agency',
    createTargets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'State Officer',
    ],
    viewTargets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'State Officer',
    ],
    scopeType: 'all'
  },
  {
    actor: 'Admin',
    createTargets: [
      'Ministry Admin',
      'Cubastion Admin',
      'State Agency',
      'District Agency',
      'Implementing Agency',
      'Admin',
      'Field Officer',
      'TEST',
      'CGO( Central Government Organization)',
      'Line Ministry',
      'District Officer',
      'Ministry Agency',
      'PMU Line Ministry',
      'PMU State Agency',
      'PMU Implementing Agency',
      'PMU District Agency',
      'PMU Ministry Agency',
      'State Officer'
    ],
    viewTargets: [
      'Ministry Admin',
      'Cubastion Admin',
      'State Agency',
      'District Agency',
      'Implementing Agency',
      'Admin',
      'Field Officer',
      'TEST',
      'CGO( Central Government Organization)',
      'Line Ministry',
      'District Officer',
      'Ministry Agency',
      'PMU Line Ministry',
      'PMU State Agency',
      'PMU Implementing Agency',
      'PMU District Agency',
      'PMU Ministry Agency',
      'State Officer'
    ],
    scopeType: 'all'
  },
  {
    actor: 'Ministry Admin',
    createTargets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'Ministry Admin',
    ],
    viewTargets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'Ministry Admin',
    ],
    scopeType: 'all'
  },
  {
    actor: 'District Officer',
    createTargets: ['Field Officer'],
    viewTargets: ['Field Officer'],
    scopeType: 'same_district'
  },
  {
    actor: 'Ministry Agency',
    createTargets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'Ministry Admin',
      'State Officer',
    ],
    viewTargets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
      'State Agency',
      'PMU State Agency',
      'PMU Ministry Agency',
      'Ministry Agency',
      'Ministry Admin',
      'State Officer',
    ],
    scopeType: 'all'
  },
  {
    actor: 'PMU State Agency',
    createTargets: ['District Officer', 'State Officer'],
    viewTargets: ['District Officer', 'State Officer'],
    scopeType: 'same_state'
  },
  {
    actor: 'State Officer',
    createTargets: ['District Officer', 'Field Officer'],
    viewTargets: ['District Officer', 'Field Officer'],
    scopeType: 'same_state'
  },
];

const collectRoleNames = () => {
  const names = new Set();

  for (const mapping of MAPPINGS) {
    names.add(mapping.actor);
    mapping.createTargets.forEach((target) => names.add(target));
    mapping.viewTargets.forEach((target) => names.add(target));
  }

  return [...names];
};

const buildRoleLookup = (roles, roleNames) => {
  const roleByDisplayName = {};

  for (const role of roles) {
    if (roleNames.includes(role.name)) {
      roleByDisplayName[role.name] = role.Id;
    }
    if (roleNames.includes(role.label)) {
      roleByDisplayName[role.label] = role.Id;
    }
  }

  return roleByDisplayName;
};

const buildRows = (permissionBySlug, roleByDisplayName, now) => {
  const rows = [];

  for (const mapping of MAPPINGS) {
    const actorRoleId = roleByDisplayName[mapping.actor];
    if (!actorRoleId) {
      continue;
    }

    const scopeType = mapping.scopeType;

    for (const targetName of mapping.viewTargets) {
      const targetRoleId = roleByDisplayName[targetName];
      if (!targetRoleId) {
        continue;
      }

      rows.push({
        Id: genrateUUI(),
        permissionId: permissionBySlug.view_users,
        actorRoleId,
        targetRoleId,
        scopeType,
        createdAt: now,
        updatedAt: now,
      });
    }

    for (const targetName of mapping.createTargets) {
      const targetRoleId = roleByDisplayName[targetName];
      if (!targetRoleId) {
        continue;
      }

      for (const slug of ['create_user', 'edit_user']) {
        rows.push({
          Id: genrateUUI(),
          permissionId: permissionBySlug[slug],
          actorRoleId,
          targetRoleId,
          scopeType,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  }

  return rows;
};

module.exports = {
  up: async (queryInterface) => {
    const now = new Date();
    const roleNames = collectRoleNames();

    const moduleId = await ensureUserManagementModule(queryInterface);
    const permissionBySlug = await ensureUserManagementPermissions(queryInterface, moduleId);

    const [roles] = await queryInterface.sequelize.query(
      `SELECT "Id", name, label
       FROM roles
       WHERE name IN (:roleNames) OR label IN (:roleNames)`,
      { replacements: { roleNames } }
    );

    const roleByDisplayName = buildRoleLookup(roles, roleNames);

    const permissionIds = PERMISSION_SLUGS.map((slug) => permissionBySlug[slug]);

    await queryInterface.sequelize.query(
      `DELETE FROM "permissionMappings" WHERE "permissionId" IN (:permissionIds)`,
      { replacements: { permissionIds } }
    );

    const rows = buildRows(permissionBySlug, roleByDisplayName, now);

    if (rows.length) {
      await queryInterface.bulkInsert('permissionMappings', rows);
    }
  },

  down: async (queryInterface) => {
    const [modules] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appModules" WHERE name = :moduleName LIMIT 1`,
      { replacements: { moduleName: USER_MANAGEMENT_MODULE_NAME } }
    );

    if (!modules.length) {
      return;
    }

    const moduleId = modules[0].Id;

    const [permissions] = await queryInterface.sequelize.query(
      `SELECT "Id"
       FROM "appPermissions"
       WHERE "moduleId" = :moduleId
         AND slug IN (:slugs)`,
      { replacements: { moduleId, slugs: PERMISSION_SLUGS } }
    );

    if (!permissions.length) {
      return;
    }

    const permissionIds = permissions.map((permission) => permission.Id);

    await queryInterface.sequelize.query(
      `DELETE FROM "permissionMappings" WHERE "permissionId" IN (:permissionIds)`,
      { replacements: { permissionIds } }
    );
  },
};
