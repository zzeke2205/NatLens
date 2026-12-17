import { readFileSync } from "node:fs";
import {
    buildWalkingGraph,
    findShortestWalkingRoute,
} from "./src/walkingRoutes.ts";

const walkingPaths = JSON.parse(
  readFileSync("./src/data/lokKawiWalkingPaths.json", "utf-8"),
);

const graph = buildWalkingGraph(walkingPaths);

const locations = [
  {
    name: "Asian Elephant",
    coordinate: [116.0671087, 5.8450484],
  },
  {
    name: "Green Sea Turtle",
    coordinate: [116.0684965, 5.8491596],
  },
  {
    name: "Malayan Tapir",
    coordinate: [116.0671373, 5.8460188],
  },
  {
    name: "Malayan Tiger",
    coordinate: [116.0681785, 5.8481588],
  },
  {
    name: "Rhinoceros Hornbill",
    coordinate: [116.0682653, 5.8476868],
  },
];

console.log("=== NATLENS WALKING NETWORK TEST ===");
console.log("Graph nodes:", graph.size);

let edgeCount = 0;

for (const node of graph.values()) {
  edgeCount += node.edges.size;
}

console.log("Graph edges:", edgeCount / 2);
console.log("");

let passed = 0;
let failed = 0;

for (const start of locations) {
  for (const destination of locations) {
    if (start.name === destination.name) continue;

    const route = findShortestWalkingRoute(
      graph,
      start.coordinate,
      destination.coordinate,
    );

    if (route) {
      passed++;

      console.log(
        `PASS: ${start.name} -> ${destination.name}: ${Math.round(route.distanceMeters)} m`,
      );
    } else {
      failed++;

      console.log(`FAIL: ${start.name} -> ${destination.name}: No route`);
    }
  }
}

console.log("");
console.log("=== SUMMARY ===");
console.log("Successful routes:", passed);
console.log("Failed routes:", failed);
console.log("Total tests:", passed + failed);
