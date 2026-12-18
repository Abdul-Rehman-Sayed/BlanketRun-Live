import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { config } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") });

type SeedItem = Record<string, string | number | string[] | boolean | Record<string, number | string>>;

const tableName = process.env.TABLE_NAME;
if (!tableName) {
  throw new Error("TABLE_NAME is required. Copy .env.example and set the deployed table name.");
}

const now = new Date().toISOString();

const shelters: SeedItem[] = [
  {
    PK: "BOARD#SHELTERS",
    SK: "SHELTER#shelter-majestic-transit",
    entityType: "SHELTER",
    id: "shelter-majestic-transit",
    name: "Majestic Transit Night Shelter",
    area: "Gandhi Nagar",
    address: "Seshadri Road, Gandhi Nagar, Bengaluru",
    urgency: "CRITICAL",
    urgencyNote: "Cold-weather bedding needed for tonight's arrivals.",
    capacity: 80,
    peoplePresent: 73,
    version: 1,
    updatedAt: now,
    demonstrationData: true
  },
  {
    PK: "BOARD#SHELTERS",
    SK: "SHELTER#shelter-koramangala-community",
    entityType: "SHELTER",
    id: "shelter-koramangala-community",
    name: "Koramangala Community Relief Shelter",
    area: "Koramangala",
    address: "6th Block, Koramangala, Bengaluru",
    urgency: "HIGH",
    urgencyNote: "Blankets and warm socks are running low.",
    capacity: 55,
    peoplePresent: 48,
    version: 1,
    updatedAt: now,
    demonstrationData: true
  },
  {
    PK: "BOARD#SHELTERS",
    SK: "SHELTER#shelter-shivajinagar-womens",
    entityType: "SHELTER",
    id: "shelter-shivajinagar-womens",
    name: "Shivajinagar Women's Support Shelter",
    area: "Shivajinagar",
    address: "Cleveland Road, Shivajinagar, Bengaluru",
    urgency: "HIGH",
    urgencyNote: "Extra quilts requested for families with children.",
    capacity: 42,
    peoplePresent: 37,
    version: 1,
    updatedAt: now,
    demonstrationData: true
  },
  {
    PK: "BOARD#SHELTERS",
    SK: "SHELTER#shelter-whitefield-community",
    entityType: "SHELTER",
    id: "shelter-whitefield-community",
    name: "Whitefield Community Night Shelter",
    area: "Whitefield",
    address: "Hope Farm Junction, Whitefield, Bengaluru",
    urgency: "NORMAL",
    urgencyNote: "Planning for the evening intake; current stock is adequate.",
    capacity: 64,
    peoplePresent: 39,
    version: 1,
    updatedAt: now,
    demonstrationData: true
  }
];

const bundles: SeedItem[] = [
  {
    PK: "BOARD#BUNDLES",
    SK: "BUNDLE#blr-koramangala-fleece-blankets",
    entityType: "BUNDLE",
    id: "blr-koramangala-fleece-blankets",
    name: "Fleece blanket bundle",
    description: "Folded fleece blankets packed for a quick handoff.",
    category: "BLANKETS",
    unit: "blankets",
    totalQty: 28,
    availableQty: 28,
    version: 1,
    status: "OPEN",
    pickupLocation: { area: "Koramangala 5th Block", address: "Community Hall, 80 Feet Road, Bengaluru", landmark: "Near Jyoti Nivas College" },
    destinationShelterId: "shelter-koramangala-community",
    pickupWindow: "18:00-22:00",
    updatedAt: now,
    demonstrationData: true
  },
  {
    PK: "BOARD#BUNDLES",
    SK: "BUNDLE#blr-indiranagar-winter-kits",
    entityType: "BUNDLE",
    id: "blr-indiranagar-winter-kits",
    name: "Family winter kit boxes",
    description: "Each kit has a blanket, wool cap, and warm socks.",
    category: "WINTER_KITS",
    unit: "kits",
    totalQty: 20,
    availableQty: 20,
    version: 1,
    status: "OPEN",
    pickupLocation: { area: "Indiranagar", address: "12th Main Community Desk, Bengaluru", landmark: "Near Indiranagar Metro Station" },
    destinationShelterId: "shelter-shivajinagar-womens",
    pickupWindow: "17:30-21:30",
    updatedAt: now,
    demonstrationData: true
  },
  {
    PK: "BOARD#BUNDLES",
    SK: "BUNDLE#blr-majestic-thermal-layers",
    entityType: "BUNDLE",
    id: "blr-majestic-thermal-layers",
    name: "Thermal layer packs",
    description: "Adult thermal tops and bottoms, sorted by size.",
    category: "THERMAL_WEAR",
    unit: "packs",
    totalQty: 35,
    availableQty: 35,
    version: 1,
    status: "OPEN",
    pickupLocation: { area: "Majestic", address: "Cottonpet Relief Hub, Bengaluru", landmark: "Short walk from Kempegowda Bus Station" },
    destinationShelterId: "shelter-majestic-transit",
    pickupWindow: "16:00-23:00",
    updatedAt: now,
    demonstrationData: true
  },
  {
    PK: "BOARD#BUNDLES",
    SK: "BUNDLE#blr-whitefield-quilts",
    entityType: "BUNDLE",
    id: "blr-whitefield-quilts",
    name: "Lightweight quilt bundle",
    description: "Machine-washable quilts sealed in ten-piece bags.",
    category: "QUILTS",
    unit: "quilts",
    totalQty: 18,
    availableQty: 18,
    version: 1,
    status: "OPEN",
    pickupLocation: { area: "Whitefield", address: "Hope Farm Community Centre, Bengaluru", landmark: "Opposite Hope Farm Junction" },
    destinationShelterId: "shelter-whitefield-community",
    pickupWindow: "17:00-21:00",
    updatedAt: now,
    demonstrationData: true
  },
  {
    PK: "BOARD#BUNDLES",
    SK: "BUNDLE#blr-jayanagar-sleeping-mats",
    entityType: "BUNDLE",
    id: "blr-jayanagar-sleeping-mats",
    name: "Insulated sleeping mats",
    description: "Foam mats with reflective liners for overnight floor sleeping.",
    category: "SLEEPING_MATS",
    unit: "mats",
    totalQty: 12,
    availableQty: 12,
    version: 1,
    status: "OPEN",
    pickupLocation: { area: "Jayanagar 4th Block", address: "South End Community Store, Bengaluru", landmark: "Near Jayanagar Shopping Complex" },
    destinationShelterId: "shelter-koramangala-community",
    pickupWindow: "18:30-22:30",
    updatedAt: now,
    demonstrationData: true
  }
];

const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

async function main(): Promise<void> {
  const items = [...shelters, ...bundles];
  for (const Item of items) {
    await documentClient.send(new PutCommand({ TableName: tableName, Item }));
  }
  console.log(JSON.stringify({ event: "seed_completed", tableName, shelters: shelters.length, bundles: bundles.length }));
}

main().catch(() => {
  console.error(JSON.stringify({ event: "seed_failed", message: "Unable to write seed records. Check AWS credentials, region, and TABLE_NAME." }));
  process.exitCode = 1;
});
