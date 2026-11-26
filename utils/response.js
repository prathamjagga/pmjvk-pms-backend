let resNotFound = (res, errMsg) => {
  return res
    .status(203)
    .send({ statusCode: "203", statusMessage: "Not Found!!", error: errMsg });
};
// Case IX: never expose raw error objects, stack traces, or Sequelize internals to clients.
let resServerError = (res, error) => {
  console.error(error);

  // Sequelize unique constraint — return generic duplicate message, not the column name
  if (error?.errors?.[0]?.validatorKey === "not_unique") {
    return res.status(409).send({
      statusCode: "409",
      statusMessage: "A record with this information already exists.",
      error: [],
    });
  }

  // MySQL data too long
  if (error?.parent?.code === "ER_DATA_TOO_LONG") {
    return res.status(400).send({
      statusCode: "400",
      statusMessage: "Invalid input. Please check the values provided.",
      error: [],
    });
  }

  // PostgreSQL invalid input format (e.g. invalid UUID sent as a primary key)
  if (
    error?.parent?.code === "22P02" ||
    error?.parent?.code === "22003" ||
    error?.original?.code === "22P02"
  ) {
    return res.status(400).send({
      statusCode: "400",
      statusMessage: "Invalid input format.",
      error: [],
    });
  }

  // Generic 500 — no internal detail leaked to client
  return res.status(500).send({
    statusCode: "500",
    statusMessage: "An internal server error occurred. Please try again later.",
    error: [],
  });
};
let resDocCreated = (res, doc) => {
  return res.status(200).send({
    statusCode: "200",
    statusMessage: "Document created successfully",
    data: doc,
  });
};

let resDocCreatedCustom = (res, message, doc) => {
  return res
    .status(200)
    .send({ statusCode: "200", statusMessage: message, data: doc });
};
let resErrorOccuredCustom = (res, message, doc) => {
  return res
    .status(203)
    .send({ statusCode: "203", statusMessage: message, data: doc });
};

let resDocUpdated = (res, doc) => {
  return res.status(200).send({
    statusCode: "200",
    statusMessage: "Document updated successfully",
    data: doc,
  });
};
let resReqProcessed = (res, inMessage, doc) => {
  let msg =
    inMessage !== null && inMessage !== undefined && inMessage !== ""
      ? inMessage
      : "Request Processed Successfully";
  return res
    .status(200)
    .send({ statusCode: "200", statusMessage: msg, data: doc });
};
let resErrorOccured = (res, err) => {
  let er =
    err !== null && err !== undefined && err !== "" ? err : "Error Occured";
  return res
    .status(203)
    .send({ statusCode: "203", statusMessage: er, error: er });
};
let resReqError = (res, err, errors) => {
  let er =
    err !== null && err !== undefined && err !== "" ? err : "Error Occured";
  return res
    .status(400)
    .send({ statusCode: "400", statusMessage: er, error: errors || er });
};
let resAlreadyExists = (res, doc) => {
  return res.status(203).send({
    statusCode: "203",
    statusMessage: "Document already exists",
    data: doc,
  });
};
let resNotAuthorised = (res, err) => {
  let er =
    err !== null && err !== undefined && err !== "" ? err : "Error Occured";
  return res.status(203).send({
    statusCode: "401",
    statusMessage: er,
    data: er,
  });
};

let unauthenticatedResponse = (res, err, errors) => {
  let er =
    err !== null && err !== undefined && err !== "" ? err : "Error Occured";
  return res
    .status(401)
    .send({ statusCode: "401", statusMessage: er, error: errors || er });
};

let resFound = (res, doc) => {
  return res
    .status(200)
    .send({ statusCode: "200", statusMessage: "Document Found", data: doc });
};

let resDocDeleted = (res, doc) => {
  return res.status(200).send({
    statusCode: "200",
    statusMessage: "Document successfully deleted ",
    data: doc,
  });
};

let resDocCancelled = (res, doc) => {
  return res.status(200).send({
    statusCode: "200",
    statusMessage: "Document Cancelled successfully ",
    data: doc,
  });
};

let resPaginationDoc = (res, doc, paginate, meta) => {
  const body = {
    statusCode: "200",
    statusMessage: "Document Found",
    data: doc,
  };
  if (meta !== undefined) body.meta = meta;
  body.paginate = paginate;
  return res.status(200).send(body);
};

module.exports = {
  resNotFound,
  resServerError,
  resDocCreated,
  resDocUpdated,
  resAlreadyExists,
  resErrorOccured,
  resErrorOccuredCustom,
  resFound,
  resDocDeleted,
  resDocCancelled,
  resPaginationDoc,
  resReqProcessed,
  resDocCreatedCustom,
  resNotAuthorised,
  resReqError,
  unauthenticatedResponse
};
