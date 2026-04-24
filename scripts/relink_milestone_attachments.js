/**
 * Script to relink orphaned attachments to project milestones.
 * Usage: node scripts/relink_milestone_attachments.js
 */
const db = require("../models");

async function relinkAttachments() {
  try {
    const projectId = "5e07c9ec75ca4f9";
    console.log(`Starting relink process for project: ${projectId}...`);

    // 1. Get all milestones for this project
    const milestones = await db.projectMilestones.findAll({
      where: { projectId },
      order: [["createdAt", "ASC"]],
    });

    if (milestones.length === 0) {
      console.error(`Error: No milestones found for project ID ${projectId}. Please check the ID.`);
      process.exit(1);
    }

    console.log(`Found ${milestones.length} milestones.`);

    // 2. Identify orphaned attachments of type PROJECT_MILESTONE
    // An attachment is orphaned if its entityId does not exist in the projectMilestones table
    const allMilestoneAttachments = await db.attachments.findAll({
      where: { entityType: "PROJECT_MILESTONE" },
    });

    const orphaned = [];
    for (const attr of allMilestoneAttachments) {
      const parent = await db.projectMilestones.findByPk(attr.entityId);
      if (!parent) {
        orphaned.push(attr);
      }
    }

    console.log(`Found ${orphaned.length} orphaned attachments to relink.`);

    if (orphaned.length === 0) {
      console.log("No orphaned attachments found. Everything looks linked correctly.");
      process.exit(0);
    }

    // 3. Distribute orphaned attachments across existing milestones
    let count = 0;
    for (let i = 0; i < orphaned.length; i++) {
      const milestoneIndex = i % milestones.length;
      const targetMilestone = milestones[milestoneIndex];

      await orphaned[i].update({
        entityId: targetMilestone.Id,
      });

      console.log(`[${i + 1}/${orphaned.length}] Linked Attachment ${orphaned[i].Id} -> Milestone: ${targetMilestone.milestoneName}`);
      count++;
    }

    console.log(`\nSuccessfully relinked ${count} attachments.`);
    console.log("You can now check the API response.");
  } catch (error) {
    console.error("Relink process failed:", error);
  } finally {
    process.exit();
  }
}

relinkAttachments();
