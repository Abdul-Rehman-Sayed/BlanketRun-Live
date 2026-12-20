import { createHash, randomUUID } from "node:crypto";
import { DynamoDBClient, type AttributeValue } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand
} from "@aws-sdk/lib-dynamodb";
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { unmarshall } from "@aws-sdk/util-dynamodb";
import { config } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

if (!process.env.AWS_LAMBDA_FUNCTION_NAME) {
  const envRoot = existsSync(resolve(process.cwd(), ".env")) ? process.cwd() : resolve(process.cwd(), "..");
  config({ path: resolve(envRoot, ".env") });
}

const MAX_BODY_BYTES = 8 * 1024;
const MAX_CLAIM_QTY = 10;
const REQUESTS_PER_MINUTE = 60;
const HOLD_SECONDS = 30 * 60;
const ACTIVE_HOLDS_INDEX = "ActiveHolds";

const idSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{2,63}$/);
const versionSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const claimSchema = z.object({
  bundleId: idSchema,
  volunteerId: idSchema,
  quantity: z.number().int().min(1).max(MAX_CLAIM_QTY),
  expectedVersion: versionSchema
}).strict();
const urgencySchema = z.object({
  urgency: z.enum(["NORMAL", "HIGH", "CRITICAL"]),
  note: z.string().trim().min(8).max(500),
  expectedVersion: versionSchema
}).strict();
const emptyBodySchema = z.object({}).strict();

type DbItem = Record<string, unknown>;
type Urgency = "NORMAL" | "HIGH" | "CRITICAL";
type Bundle = DbItem & {
  PK: string;
  SK: string;
  entityType: "BUNDLE";
  id: string;
  name: string;
  availableQty: number;
  totalQty: number;
  version: number;
  status: "OPEN" | "RESERVED";
};
type Claim = DbItem & {
  PK: string;
  SK: "META";
  entityType: "CLAIM";
  id: string;
  bundleId: string;
  volunteerId: string;
  quantity: number;
  status: "RESERVED" | "COMPLETED" | "EXPIRED";
  expiresAt?: number;
};
type Shelter = DbItem & {
  PK: string;
  SK: string;
  entityType: "SHELTER";
  id: string;
  name: string;
  urgency: Urgency;
  urgencyNote: string;
  version: number;
};

interface FunctionUrlEvent {
  rawPath: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: {
    requestId?: string;
    http?: { method?: string; sourceIp?: string };
  };
}

interface StreamRecord {
  eventName?: string;
  userIdentity?: { type?: string; principalId?: string };
  dynamodb?: { OldImage?: Record<string, AttributeValue> };
}

interface DynamoStreamEvent {
  Records: StreamRecord[];
}

interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

class ApiError extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string) {
    super(message);
  }
}

const documentClient = DynamoDBDocumentClient.from(
  new DynamoDBClient({ endpoint: process.env.DYNAMODB_ENDPOINT }),
  { marshallOptions: { removeUndefinedValues: true } }
);
const snsClient = new SNSClient({});

function log(event: string, fields: Record<string, unknown> = {}): void {
  process.stdout.write(`${JSON.stringify({ timestamp: new Date().toISOString(), event, ...fields })}\n`);
}

function logConflict(requestId: string, bundleId: string, reason: string): void {
  process.stdout.write(`${JSON.stringify({
    timestamp: new Date().toISOString(),
    event: "claim_conflict",
    requestId,
    bundleId,
    reason,
    Service: "BlanketRunLive",
    DoubleClaimPrevented: 1,
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [{
        Namespace: "BlanketRunLive",
        Dimensions: [["Service"]],
        Metrics: [{ Name: "DoubleClaimPrevented", Unit: "Count" }]
      }]
    }
  })}\n`);
}

function tableName(): string {
  const value = process.env.TABLE_NAME;
  if (!value) throw new ApiError(500, "CONFIGURATION_ERROR", "The service is not configured.");
  return value;
}

function allowedOrigin(): string {
  const value = process.env.ALLOWED_ORIGIN;
  if (!value) throw new ApiError(500, "CONFIGURATION_ERROR", "The service is not configured.");
  return value;
}

function response(statusCode: number, payload?: unknown): HttpResponse {
  const body = statusCode === 204 ? "" : JSON.stringify(payload ?? {});
  return {
    statusCode,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    },
    body
  };
}

function errorResponse(error: unknown, requestId: string): HttpResponse {
  if (error instanceof ApiError) {
    return response(error.statusCode, { error: error.code, message: error.message, requestId });
  }
  const errorType = error instanceof Error ? error.name : "UnknownError";
  log("request_failed", { requestId, errorType });
  return response(500, {
    error: "INTERNAL_ERROR",
    message: "The request could not be completed.",
    requestId
  });
}

function header(event: FunctionUrlEvent, key: string): string | undefined {
  const wanted = key.toLowerCase();
  const entry = Object.entries(event.headers ?? {}).find(([name]) => name.toLowerCase() === wanted);
  return entry?.[1];
}

function readBody(event: FunctionUrlEvent, allowEmpty = false): { value?: unknown; error?: HttpResponse } {
  const body = event.body ?? "";
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
    return { error: response(413, { error: "PAYLOAD_TOO_LARGE", message: "Request body exceeds 8 KB." }) };
  }
  if (event.isBase64Encoded) {
    return { error: response(400, { error: "INVALID_REQUEST", message: "Base64 request bodies are not supported." }) };
  }
  if (body.length === 0 && allowEmpty) return { value: {} };
  if (body.length === 0) {
    return { error: response(400, { error: "INVALID_REQUEST", message: "A JSON request body is required." }) };
  }
  const contentType = (header(event, "content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return { error: response(415, { error: "UNSUPPORTED_MEDIA_TYPE", message: "Use application/json." }) };
  }
  try {
    return { value: JSON.parse(body) as unknown };
  } catch {
    return { error: response(400, { error: "INVALID_JSON", message: "Request body must be valid JSON." }) };
  }
}

function isTransactionCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === "TransactionCanceledException";
}

function isConditionalFailure(error: unknown): boolean {
  return error instanceof Error && error.name === "ConditionalCheckFailedException";
}

function requestPathId(value: string): string {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, "INVALID_ID", "The requested ID is invalid.");
  return parsed.data;
}

function publicRecord<T extends DbItem>(item: T): Omit<T, "PK" | "SK" | "GSI1PK" | "GSI1SK"> {
  const { PK: _pk, SK: _sk, GSI1PK: _gsi1pk, GSI1SK: _gsi1sk, ...visible } = item;
  return visible as Omit<T, "PK" | "SK" | "GSI1PK" | "GSI1SK">;
}

async function getItem<T extends DbItem>(PK: string, SK: string): Promise<T | undefined> {
  const result = await documentClient.send(new GetCommand({
    TableName: tableName(),
    Key: { PK, SK },
    ConsistentRead: true
  }));
  return result.Item as T | undefined;
}

async function getBundle(bundleId: string): Promise<Bundle | undefined> {
  return getItem<Bundle>("BOARD#BUNDLES", `BUNDLE#${bundleId}`);
}

async function getClaim(claimId: string): Promise<Claim | undefined> {
  return getItem<Claim>(`CLAIM#${claimId}`, "META");
}

async function queryPartition(PK: string): Promise<DbItem[]> {
  const items: DbItem[] = [];
  let cursor: Record<string, unknown> | undefined;
  do {
    const result = await documentClient.send(new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: "PK = :pk",
      ExpressionAttributeValues: { ":pk": PK },
      ConsistentRead: true,
      ExclusiveStartKey: cursor
    }));
    items.push(...((result.Items ?? []) as DbItem[]));
    cursor = result.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (cursor);
  return items;
}

function expiryIndexKey(expiresAt: number, claimId: string): string {
  return `EXPIRES#${String(expiresAt).padStart(10, "0")}#${claimId}`;
}

async function queryExpiredHolds(bundleId: string, nowSeconds: number): Promise<Claim[]> {
  const expired: Claim[] = [];
  let cursor: Record<string, unknown> | undefined;
  const cutoff = `EXPIRES#${String(nowSeconds).padStart(10, "0")}#~`;
  do {
    const result = await documentClient.send(new QueryCommand({
      TableName: tableName(),
      IndexName: ACTIVE_HOLDS_INDEX,
      KeyConditionExpression: "GSI1PK = :pk AND GSI1SK <= :cutoff",
      ExpressionAttributeValues: { ":pk": `HOLD#${bundleId}`, ":cutoff": cutoff },
      ExclusiveStartKey: cursor
    }));
    expired.push(...((result.Items ?? []) as Claim[]));
    cursor = result.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (cursor);
  return expired;
}

async function releaseExpiredClaim(claim: Claim, nowSeconds: number): Promise<boolean> {
  if (claim.status !== "RESERVED" || typeof claim.expiresAt !== "number" || claim.expiresAt > nowSeconds) return false;
  const bundle = await getBundle(claim.bundleId);
  if (!bundle) throw new Error("Bundle missing for expired reservation.");
  const maximumAvailableBeforeRelease = bundle.totalQty - claim.quantity;
  if (maximumAvailableBeforeRelease < 0) throw new Error("Expired reservation quantity exceeds bundle capacity.");
  try {
    await documentClient.send(new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: tableName(),
            Key: { PK: "BOARD#BUNDLES", SK: `BUNDLE#${claim.bundleId}` },
            UpdateExpression: "SET #availableQty = #availableQty + :qty, #version = #version + :one, #updatedAt = :now",
            ConditionExpression: "#availableQty <= :maxAvailable",
            ExpressionAttributeNames: {
              "#availableQty": "availableQty",
              "#version": "version",
              "#updatedAt": "updatedAt"
            },
            ExpressionAttributeValues: {
              ":qty": claim.quantity,
              ":maxAvailable": maximumAvailableBeforeRelease,
              ":one": 1,
              ":now": new Date().toISOString()
            }
          }
        },
        {
          Update: {
            TableName: tableName(),
            Key: { PK: claim.PK, SK: claim.SK },
            UpdateExpression: "SET #status = :expired REMOVE GSI1PK, GSI1SK",
            ConditionExpression: "#status = :reserved AND expiresAt <= :now",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: { ":expired": "EXPIRED", ":reserved": "RESERVED", ":now": nowSeconds }
          }
        }
      ]
    }));
    log("reservation_expired", { claimId: claim.id, bundleId: claim.bundleId, quantity: claim.quantity });
    return true;
  } catch (error) {
    if (!isTransactionCancelled(error)) throw error;
    const fresh = await getClaim(claim.id);
    if (!fresh || fresh.status !== "RESERVED" || (fresh.expiresAt ?? 0) > nowSeconds) return false;
    throw error;
  }
}

async function releaseExpiredHolds(bundleId: string): Promise<void> {
  const dueClaims = await queryExpiredHolds(bundleId, Math.floor(Date.now() / 1000));
  const nowSeconds = Math.floor(Date.now() / 1000);
  for (const claim of dueClaims) await releaseExpiredClaim(claim, nowSeconds);
}

function publicBundle(bundle: Bundle): DbItem {
  return {
    ...publicRecord(bundle),
    status: bundle.availableQty > 0 ? "OPEN" : "RESERVED"
  };
}

async function getAlternatives(excludeBundleId: string): Promise<DbItem[]> {
  const rows = await queryPartition("BOARD#BUNDLES");
  return rows
    .filter((item): item is Bundle => item.entityType === "BUNDLE"
      && typeof item.id === "string"
      && item.id !== excludeBundleId
      && item.status === "OPEN"
      && typeof item.availableQty === "number"
      && typeof item.totalQty === "number"
      && typeof item.version === "number")
    .filter((item) => item.availableQty > 0)
    .sort((a, b) => b.availableQty - a.availableQty || a.id.localeCompare(b.id))
    .slice(0, 2)
    .map(publicBundle);
}

async function conflictResponse(requestId: string, bundleId: string, reason: string): Promise<HttpResponse> {
  logConflict(requestId, bundleId, reason);
  const current = await getBundle(bundleId);
  if (!current) return response(404, { error: "BUNDLE_NOT_FOUND", message: "This pickup bundle is no longer available.", requestId });
  const alternatives = await getAlternatives(bundleId);
  return response(409, {
    error: "CONFLICT",
    message: "Another inventory update won this claim. Review the remaining stock or choose an alternative.",
    remainingQty: current.availableQty,
    version: current.version,
    alternatives,
    requestId
  });
}

function formatExpiry(expiresAt: number, claimId: string): string {
  return expiryIndexKey(expiresAt, claimId);
}

async function publishCoordinatorAlert(subject: string, message: string, requestId: string): Promise<boolean> {
  const topicArn = process.env.SNS_TOPIC_ARN;
  if (!topicArn) {
    log("alert_not_configured", { requestId });
    return false;
  }
  try {
    await snsClient.send(new PublishCommand({ TopicArn: topicArn, Subject: subject.slice(0, 100), Message: message }));
    return true;
  } catch (error) {
    log("alert_publish_failed", { requestId, errorType: error instanceof Error ? error.name : "UnknownError" });
    return false;
  }
}

async function createClaim(
  input: z.infer<typeof claimSchema>,
  requestId: string
): Promise<HttpResponse> {
  await releaseExpiredHolds(input.bundleId);
  const bundle = await getBundle(input.bundleId);
  if (!bundle) throw new ApiError(404, "BUNDLE_NOT_FOUND", "This pickup bundle is not available.");
  if (bundle.status !== "OPEN" || bundle.availableQty < input.quantity || bundle.version !== input.expectedVersion) {
    return conflictResponse(requestId, bundle.id, "stale_or_insufficient_inventory");
  }

  const claimId = `claim-${randomUUID()}`;
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + HOLD_SECONDS;
  const claim: Claim = {
    PK: `CLAIM#${claimId}`,
    SK: "META",
    entityType: "CLAIM",
    id: claimId,
    bundleId: bundle.id,
    volunteerId: input.volunteerId,
    quantity: input.quantity,
    status: "RESERVED",
    createdAt: new Date().toISOString(),
    expiresAt,
    GSI1PK: `HOLD#${bundle.id}`,
    GSI1SK: formatExpiry(expiresAt, claimId)
  };

  try {
    await documentClient.send(new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: tableName(),
            Key: { PK: "BOARD#BUNDLES", SK: `BUNDLE#${bundle.id}` },
            UpdateExpression: "SET #availableQty = #availableQty - :qty, #version = #version + :one, #updatedAt = :now",
            ConditionExpression: "#availableQty >= :qty AND #version = :expectedVersion AND #status = :open",
            ExpressionAttributeNames: { "#availableQty": "availableQty", "#version": "version", "#updatedAt": "updatedAt", "#status": "status" },
            ExpressionAttributeValues: {
              ":qty": input.quantity,
              ":one": 1,
              ":now": new Date().toISOString(),
              ":expectedVersion": input.expectedVersion,
              ":open": "OPEN"
            }
          }
        },
        {
          Put: {
            TableName: tableName(),
            Item: claim,
            ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)"
          }
        }
      ]
    }));
  } catch (error) {
    if (isTransactionCancelled(error)) return conflictResponse(requestId, bundle.id, "transaction_condition_failed");
    throw error;
  }

  const remaining = await getBundle(bundle.id);
  let alertPublished: boolean | null = null;
  if (input.quantity >= 8) {
    alertPublished = await publishCoordinatorAlert(
      "Large BlanketRun pickup claim",
      JSON.stringify({ type: "LARGE_CLAIM", claimId, bundleId: bundle.id, bundleName: bundle.name, quantity: input.quantity, volunteerId: input.volunteerId }),
      requestId
    );
  }
  log("claim_reserved", { requestId, claimId, bundleId: bundle.id, quantity: input.quantity, remainingQty: remaining?.availableQty });
  return response(200, {
    claim: publicRecord(claim),
    remainingQty: remaining?.availableQty ?? Math.max(0, bundle.availableQty - input.quantity),
    version: remaining?.version ?? bundle.version + 1,
    alertPublished
  });
}

async function completeClaim(claimId: string, requestId: string): Promise<HttpResponse> {
  const claim = await getClaim(claimId);
  if (!claim) throw new ApiError(404, "CLAIM_NOT_FOUND", "This reservation was not found or has expired.");
  if (claim.status !== "RESERVED") {
    throw new ApiError(409, "INVALID_STATE", "Only a reserved claim can be completed.");
  }
  const now = Math.floor(Date.now() / 1000);
  if ((claim.expiresAt ?? 0) <= now) {
    await releaseExpiredClaim(claim, now);
    throw new ApiError(409, "RESERVATION_EXPIRED", "This reservation expired and its stock has been released.");
  }
  try {
    const result = await documentClient.send(new UpdateCommand({
      TableName: tableName(),
      Key: { PK: claim.PK, SK: claim.SK },
      UpdateExpression: "SET #status = :completed, completedAt = :completedAt REMOVE expiresAt, GSI1PK, GSI1SK",
      ConditionExpression: "#status = :reserved AND expiresAt > :now",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: { ":completed": "COMPLETED", ":reserved": "RESERVED", ":now": now, ":completedAt": new Date().toISOString() },
      ReturnValues: "ALL_NEW"
    }));
    log("claim_completed", { requestId, claimId, bundleId: claim.bundleId });
    return response(200, { claim: publicRecord((result.Attributes ?? claim) as Claim) });
  } catch (error) {
    if (!isConditionalFailure(error)) throw error;
    const current = await getClaim(claimId);
    if (current?.status === "RESERVED" && (current.expiresAt ?? 0) <= Math.floor(Date.now() / 1000)) {
      await releaseExpiredClaim(current, Math.floor(Date.now() / 1000));
      throw new ApiError(409, "RESERVATION_EXPIRED", "This reservation expired and its stock has been released.");
    }
    throw new ApiError(409, "INVALID_STATE", "Only a reserved claim can be completed.");
  }
}

const urgencyRank: Record<Urgency, number> = { NORMAL: 0, HIGH: 1, CRITICAL: 2 };

async function updateShelterUrgency(
  shelterId: string,
  input: z.infer<typeof urgencySchema>,
  requestId: string
): Promise<HttpResponse> {
  const shelter = await getItem<Shelter>("BOARD#SHELTERS", `SHELTER#${shelterId}`);
  if (!shelter) throw new ApiError(404, "SHELTER_NOT_FOUND", "This shelter was not found.");
  if (shelter.version !== input.expectedVersion) {
    return response(409, {
      error: "CONFLICT",
      message: "Shelter needs changed while this update was being prepared.",
      shelter: publicRecord(shelter),
      requestId
    });
  }
  let updated: Shelter;
  try {
    const result = await documentClient.send(new UpdateCommand({
      TableName: tableName(),
      Key: { PK: shelter.PK, SK: shelter.SK },
      UpdateExpression: "SET #urgency = :urgency, urgencyNote = :note, #version = #version + :one, updatedAt = :now",
      ConditionExpression: "#version = :expectedVersion",
      ExpressionAttributeNames: { "#urgency": "urgency", "#version": "version" },
      ExpressionAttributeValues: {
        ":urgency": input.urgency,
        ":note": input.note,
        ":one": 1,
        ":now": new Date().toISOString(),
        ":expectedVersion": input.expectedVersion
      },
      ReturnValues: "ALL_NEW"
    }));
    updated = result.Attributes as Shelter;
  } catch (error) {
    if (!isConditionalFailure(error)) throw error;
    const current = await getItem<Shelter>("BOARD#SHELTERS", `SHELTER#${shelterId}`);
    return response(409, {
      error: "CONFLICT",
      message: "Shelter needs changed while this update was being prepared.",
      shelter: current ? publicRecord(current) : undefined,
      requestId
    });
  }

  const escalatedToUrgent = input.urgency !== shelter.urgency
    && urgencyRank[input.urgency] > urgencyRank[shelter.urgency]
    && urgencyRank[input.urgency] >= urgencyRank.HIGH;
  const alertPublished = escalatedToUrgent
    ? await publishCoordinatorAlert(
      "Urgent BlanketRun shelter need changed",
      JSON.stringify({ type: "SHELTER_URGENCY_ESCALATED", shelterId, shelterName: shelter.name, previousUrgency: shelter.urgency, urgency: updated.urgency, urgencyNote: updated.urgencyNote }),
      requestId
    )
    : null;
  log("shelter_urgency_updated", { requestId, shelterId, previousUrgency: shelter.urgency, urgency: updated.urgency, alertPublished });
  return response(200, { shelter: publicRecord(updated), alertPublished });
}

async function consumeRateLimit(sourceIp: string): Promise<boolean> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const minute = Math.floor(nowSeconds / 60);
  const ipHash = createHash("sha256").update(sourceIp).digest("hex").slice(0, 24);
  try {
    await documentClient.send(new UpdateCommand({
      TableName: tableName(),
      Key: { PK: `RATE#${ipHash}`, SK: `WINDOW#${minute}` },
      UpdateExpression: "SET expiresAt = if_not_exists(expiresAt, :expiresAt) ADD requestCount :one",
      ConditionExpression: "attribute_not_exists(requestCount) OR requestCount < :limit",
      ExpressionAttributeValues: { ":expiresAt": (minute + 2) * 60, ":one": 1, ":limit": REQUESTS_PER_MINUTE }
    }));
    return true;
  } catch (error) {
    if (isConditionalFailure(error)) return false;
    throw error;
  }
}

async function handleHttp(event: FunctionUrlEvent): Promise<HttpResponse> {
  const requestId = event.requestContext?.requestId ?? randomUUID();
  const method = (event.requestContext?.http?.method ?? "").toUpperCase();
  const path = event.rawPath ?? "/";
  const origin = header(event, "origin");

  try {
    const allowed = allowedOrigin();
    if (origin && origin !== allowed) throw new ApiError(403, "ORIGIN_NOT_ALLOWED", "This origin is not allowed.");
    if (method === "OPTIONS") return response(204);
    if (Buffer.byteLength(event.body ?? "", "utf8") > MAX_BODY_BYTES) {
      return response(413, { error: "PAYLOAD_TOO_LARGE", message: "Request body exceeds 8 KB.", requestId });
    }
    if (method === "GET" && (event.body ?? "").length > 0) {
      throw new ApiError(400, "INVALID_REQUEST", "GET requests must not contain a body.");
    }
    if ((event.rawQueryString ?? "") !== "") throw new ApiError(400, "INVALID_QUERY", "Query parameters are not supported.");

    const sourceIp = event.requestContext?.http?.sourceIp ?? "local";
    if (!(await consumeRateLimit(sourceIp))) {
      return response(429, { error: "RATE_LIMITED", message: "Too many requests. Try again shortly.", requestId });
    }

    if (method === "GET" && path === "/board") {
      const initialBundles = await queryPartition("BOARD#BUNDLES");
      const bundleIds = initialBundles
        .filter((item) => item.entityType === "BUNDLE" && typeof item.id === "string")
        .map((item) => item.id as string);
      await Promise.all(bundleIds.map((bundleId) => releaseExpiredHolds(bundleId)));
      const [bundleRows, shelterRows] = await Promise.all([
        queryPartition("BOARD#BUNDLES"),
        queryPartition("BOARD#SHELTERS")
      ]);
      const bundles = bundleRows
        .filter((item): item is Bundle => item.entityType === "BUNDLE")
        .map(publicBundle);
      const shelters = shelterRows
        .filter((item) => item.entityType === "SHELTER")
        .map((item) => publicRecord(item));
      log("board_read", { requestId, bundleCount: bundles.length, shelterCount: shelters.length });
      return response(200, { bundles, shelters, generatedAt: new Date().toISOString() });
    }

    if (method === "POST" && path === "/claims") {
      const body = readBody(event);
      if (body.error) return body.error;
      const parsed = claimSchema.safeParse(body.value);
      if (!parsed.success) throw new ApiError(400, "INVALID_REQUEST", "Claim fields are invalid or contain unexpected values.");
      return await createClaim(parsed.data, requestId);
    }

    const completeMatch = path.match(/^\/claims\/([^/]+)\/complete$/);
    if (completeMatch && method === "POST") {
      const id = requestPathId(completeMatch[1]);
      const body = readBody(event, true);
      if (body.error) return body.error;
      if (!emptyBodySchema.safeParse(body.value).success) throw new ApiError(400, "INVALID_REQUEST", "Completion body must be empty.");
      return await completeClaim(id, requestId);
    }

    const urgencyMatch = path.match(/^\/shelters\/([^/]+)\/urgency$/);
    if (urgencyMatch && method === "PATCH") {
      const id = requestPathId(urgencyMatch[1]);
      const body = readBody(event);
      if (body.error) return body.error;
      const parsed = urgencySchema.safeParse(body.value);
      if (!parsed.success) throw new ApiError(400, "INVALID_REQUEST", "Urgency fields are invalid or contain unexpected values.");
      return await updateShelterUrgency(id, parsed.data, requestId);
    }

    if (path === "/board" || path === "/claims" || /^\/claims\/[^/]+\/complete$/.test(path) || /^\/shelters\/[^/]+\/urgency$/.test(path)) {
      throw new ApiError(405, "METHOD_NOT_ALLOWED", "This method is not supported for the route.");
    }
    throw new ApiError(404, "NOT_FOUND", "This route was not found.");
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function handleTtlDeletion(record: StreamRecord): Promise<void> {
  if (record.eventName !== "REMOVE" || record.userIdentity?.type !== "Service" || !record.dynamodb?.OldImage) return;
  const oldImage = unmarshall(record.dynamodb.OldImage) as DbItem;
  if (oldImage.entityType !== "CLAIM" || oldImage.status !== "RESERVED") return;
  if (typeof oldImage.id !== "string" || typeof oldImage.bundleId !== "string" || typeof oldImage.quantity !== "number") return;

  const nowSeconds = Math.floor(Date.now() / 1000);
  const claimId = oldImage.id;
  const bundleId = oldImage.bundleId;
  const existingMarker = await getItem<DbItem>(`RELEASE#${claimId}`, "META");
  if (existingMarker) {
    log("ttl_reservation_release_duplicate", { claimId, bundleId });
    return;
  }
  const bundle = await getBundle(bundleId);
  if (!bundle) throw new Error("Bundle missing for expired reservation stream event.");
  const maximumAvailableBeforeRelease = bundle.totalQty - oldImage.quantity;
  if (maximumAvailableBeforeRelease < 0) throw new Error("Expired reservation quantity exceeds bundle capacity.");
  const marker = {
    PK: `RELEASE#${claimId}`,
    SK: "META",
    entityType: "RELEASE_MARKER",
    claimId,
    bundleId,
    createdAt: new Date().toISOString(),
    expiresAt: nowSeconds + 7 * 24 * 60 * 60
  };
  try {
    await documentClient.send(new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: tableName(),
            Key: { PK: "BOARD#BUNDLES", SK: `BUNDLE#${bundleId}` },
            UpdateExpression: "SET #availableQty = #availableQty + :qty, #version = #version + :one, #updatedAt = :now",
            ConditionExpression: "#availableQty <= :maxAvailable",
            ExpressionAttributeNames: { "#availableQty": "availableQty", "#version": "version", "#updatedAt": "updatedAt" },
            ExpressionAttributeValues: {
              ":qty": oldImage.quantity,
              ":maxAvailable": maximumAvailableBeforeRelease,
              ":one": 1,
              ":now": new Date().toISOString()
            }
          }
        },
        {
          Put: {
            TableName: tableName(),
            Item: marker,
            ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)"
          }
        }
      ]
    }));
    log("ttl_reservation_released", { claimId, bundleId, quantity: oldImage.quantity });
  } catch (error) {
    if (!isTransactionCancelled(error)) throw error;
    const existingMarker = await getItem<DbItem>(marker.PK, marker.SK);
    if (existingMarker) {
      log("ttl_reservation_release_duplicate", { claimId, bundleId });
      return;
    }
    throw error;
  }
}

async function handleStreamEvent(event: DynamoStreamEvent): Promise<void> {
  for (const record of event.Records) await handleTtlDeletion(record);
}

function isDynamoStreamEvent(event: unknown): event is DynamoStreamEvent {
  return typeof event === "object" && event !== null && "Records" in event && Array.isArray((event as { Records?: unknown }).Records);
}

export async function handler(event: unknown): Promise<unknown> {
  if (isDynamoStreamEvent(event)) {
    await handleStreamEvent(event);
    return;
  }
  return handleHttp(event as FunctionUrlEvent);
}
