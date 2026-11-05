"use strict";

/** Fresh Nigrani photo must be newer than this many calendar months. */
const NIGRANI_PHOTO_MAX_AGE_MONTHS = 2;

const NIGRANI_ATTACHMENT_ENTITY_TYPES = [
  "PROJECT_UNIT",
  "PROJECT_UNIT_IMAGE",
  "PROJECT_UNIT_VIDEO",
];

const IMAGE_PATH_RE = /\.(jpg|jpeg|png|gif|bmp|webp)$/i;
const VIDEO_PATH_RE = /\.(mp4|mov|avi|mkv|webm|m4v)$/i;
const FIELD_OFFICER_TYPES = ["DISTRICT_OFFICER", "FIELD_OFFICER"];

const MSG = {
  msdpSkip: "This is an MSDP project; Nigrani App verification is not applicable.",
  nonInfraSkip:
    "Nigrani App verification is not applicable, as this project is categorized as Non-Infrastructure.",
  freshPhotoOk: `Latest geo-tagged photo (within ${NIGRANI_PHOTO_MAX_AGE_MONTHS} months) is available from Nigrani App.`,
  videoOk: "Video evidence is available for this completed project.",
  stalePhotoNoVideo: `No photo upload from Nigrani App within ${NIGRANI_PHOTO_MAX_AGE_MONTHS} months is available, and no video is available. Please upload a latest ${NIGRANI_PHOTO_MAX_AGE_MONTHS} months photo or a video.`,
  noMediaCompleted: `No recent photo and no video is available for this completed project. Please upload a latest ${NIGRANI_PHOTO_MAX_AGE_MONTHS} months photo or a video.`,
  stalePhoto: `No photo upload from Nigrani App within ${NIGRANI_PHOTO_MAX_AGE_MONTHS} months is available. Please upload a latest ${NIGRANI_PHOTO_MAX_AGE_MONTHS} months photo.`,
  noPhoto: "No photo upload from Nigrani App is available. Please upload a latest photo.",
  officerWaivedByPhoto: "Latest photo is uploaded, field officer assignment is not required.",
  officerWaivedByVideo: "Video evidence is available, field officer assignment is not required.",
  officerAssigned: "Field officer is assigned to the project units.",
  officerMissing: "No field officer is assigned. Please assign a field officer.",
};

function monthsAgo(months) {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d;
}

function isImageAttachment(att) {
  if (!att) return false;
  const type = String(att.attachmentType || "");
  const entity = String(att.entityType || "");
  const path = String(att.path || "");
  if (/^video/i.test(type) || /video/i.test(entity)) return false;
  return (
    type.toLowerCase() === "image" ||
    /^photo/i.test(type) ||
    entity === "PROJECT_UNIT_IMAGE" ||
    IMAGE_PATH_RE.test(path)
  );
}

function isVideoAttachment(att) {
  if (!att) return false;
  const type = String(att.attachmentType || "");
  const entity = String(att.entityType || "");
  const path = String(att.path || "");
  return (
    type.toLowerCase() === "video" ||
    /^video/i.test(type) ||
    entity === "PROJECT_UNIT_VIDEO" ||
    /video/i.test(entity) ||
    VIDEO_PATH_RE.test(path)
  );
}

function unitCompletedCount(unit) {
  return (
    Number(unit?.noOfUnitsCompleted || 0) +
    Number(unit?.noOfUnitsCompletedNotFunctional || 0) +
    Number(unit?.noOfUnitsFunctional || 0)
  );
}

function unitHasFieldOfficer(unit) {
  const hasPuo =
    Array.isArray(unit?.officers) &&
    unit.officers.some(
      (off) => off.isActive && FIELD_OFFICER_TYPES.includes(off.officerType)
    );
  if (hasPuo) return true;
  return (
    Array.isArray(unit?.userProjects) &&
    unit.userProjects.some(
      (up) => up.status === "ASSIGNED" || up.status === "In Progress"
    )
  );
}

function emptyValidationStatus() {
  return {
    hasFreshPhoto: false,
    hasAnyPhoto: false,
    hasVideo: false,
    hasOfficer: false,
    completedUnits: 0,
    droppedUnits: 0,
  };
}

/** Fold one unit into a per-project validation accumulator. */
function accumulateUnitValidation(status, unit, photoCutoff) {
  status.completedUnits += unitCompletedCount(unit);
  status.droppedUnits += Number(unit.droppedUnit || 0);

  if (!status.hasOfficer && unitHasFieldOfficer(unit)) {
    status.hasOfficer = true;
  }

  for (const att of unit.attachments || []) {
    if (isVideoAttachment(att)) {
      status.hasVideo = true;
      continue;
    }
    if (!isImageAttachment(att)) continue;
    status.hasAnyPhoto = true;
    if (
      !status.hasFreshPhoto &&
      att.createdAt &&
      new Date(att.createdAt) >= photoCutoff
    ) {
      status.hasFreshPhoto = true;
    }
  }
}

/**
 * Build SPARSH/Nigrani validationDetails for Allocate / project list UI.
 * Completed PMJVK infra: fresh photo OR any video.
 * Non-completed: existing fresh-photo / officer rules.
 */
function buildNigraniValidationDetails(project, validationStatus = {}, opts = {}) {
  const isInfra = String(project?.infrastructureType || "").toLowerCase() === "infra";
  const approvalStartYear = parseInt(project?.approvalFinancialYear?.value, 10);
  const isPreMsdp2018 =
    project?.isPmjvk === 0 &&
    Number.isFinite(approvalStartYear) &&
    approvalStartYear < 2018;

  if (!isInfra || isPreMsdp2018) {
    return {
      isNigraniCheckRequired: {
        status: true,
        message: isPreMsdp2018 ? MSG.msdpSkip : MSG.nonInfraSkip,
      },
    };
  }

  const hasFreshPhoto = !!(
    validationStatus.hasFreshPhoto ?? validationStatus.hasPhotoWithin3Months
  );
  const hasAnyPhoto = !!validationStatus.hasAnyPhoto;
  const hasVideo = !!validationStatus.hasVideo;
  const hasOfficer = !!validationStatus.hasOfficer;

  const totalCompletedUnits =
    opts.totalCompletedUnits != null
      ? Number(opts.totalCompletedUnits)
      : Number(validationStatus.completedUnits || 0);
  const totalEffectiveUnits =
    opts.totalEffectiveUnits != null
      ? Number(opts.totalEffectiveUnits)
      : Math.max(
          0,
          (Number(project?.nUnits) || 0) - Number(validationStatus.droppedUnits || 0)
        );
  const isCompleted =
    totalEffectiveUnits > 0 && totalCompletedUnits >= totalEffectiveUnits;

  let nigraniStatus = false;
  let nigraniMessage = MSG.noPhoto;

  if (isCompleted) {
    if (hasFreshPhoto) {
      nigraniStatus = true;
      nigraniMessage = MSG.freshPhotoOk;
    } else if (hasVideo) {
      nigraniStatus = true;
      nigraniMessage = MSG.videoOk;
    } else {
      nigraniMessage = hasAnyPhoto ? MSG.stalePhotoNoVideo : MSG.noMediaCompleted;
    }
  } else if (hasFreshPhoto) {
    nigraniStatus = true;
    nigraniMessage = MSG.freshPhotoOk;
  } else if (hasAnyPhoto) {
    nigraniMessage = MSG.stalePhoto;
  }

  return {
    isNigraniPhotoUploaded: {
      status: nigraniStatus,
      message: nigraniMessage,
    },
    isFieldOfficerAssigned: {
      status: hasOfficer || nigraniStatus,
      message:
        nigraniStatus && !hasOfficer
          ? hasFreshPhoto
            ? MSG.officerWaivedByPhoto
            : MSG.officerWaivedByVideo
          : hasOfficer
            ? MSG.officerAssigned
            : MSG.officerMissing,
    },
  };
}

module.exports = {
  NIGRANI_PHOTO_MAX_AGE_MONTHS,
  NIGRANI_ATTACHMENT_ENTITY_TYPES,
  monthsAgo,
  emptyValidationStatus,
  accumulateUnitValidation,
  buildNigraniValidationDetails,
  isImageAttachment,
  isVideoAttachment,
};
