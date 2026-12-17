export type Coordinate = [number, number]; // [longitude, latitude]

type WalkingPathFeature = {
  type: "Feature";
  properties: {
    "@id"?: string;
    highway?: string;
  };
  geometry: {
    type: "LineString";
    coordinates: Coordinate[];
  };
};

type WalkingPathData = {
  type: "FeatureCollection";
  features: WalkingPathFeature[];
};

type GraphNode = {
  coordinate: Coordinate;
  edges: Map<string, number>;
};

export type WalkingGraph = Map<string, GraphNode>;

export type WalkingRoute = {
  coordinates: Coordinate[];
  distanceMeters: number;
};

const EARTH_RADIUS_METERS = 6371000;
const SNAP_ENDPOINT_TOLERANCE = 0.05;

function coordinateKey(coordinate: Coordinate): string {
  return `${coordinate[0].toFixed(7)},${coordinate[1].toFixed(7)}`;
}

function calculateDistance(first: Coordinate, second: Coordinate): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

  const [lon1, lat1] = first;
  const [lon2, lat2] = second;

  const latitudeDifference = toRadians(lat2 - lat1);
  const longitudeDifference = toRadians(lon2 - lon1);

  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(longitudeDifference / 2) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildWalkingGraph(data: WalkingPathData): WalkingGraph {
  const graph: WalkingGraph = new Map();

  function addNode(coordinate: Coordinate): string {
    const key = coordinateKey(coordinate);

    if (!graph.has(key)) {
      graph.set(key, {
        coordinate,
        edges: new Map(),
      });
    }

    return key;
  }

  for (const feature of data.features) {
    const coordinates = feature.geometry.coordinates;

    for (let i = 0; i < coordinates.length - 1; i++) {
      const first = coordinates[i];
      const second = coordinates[i + 1];

      const firstKey = addNode(first);
      const secondKey = addNode(second);

      if (firstKey === secondKey) continue;

      const distance = calculateDistance(first, second);

      graph.get(firstKey)!.edges.set(secondKey, distance);
      graph.get(secondKey)!.edges.set(firstKey, distance);
    }
  }

  return graph;
}

function findNearestSegment(
  graph: WalkingGraph,
  coordinate: Coordinate,
): {
  firstKey: string;
  secondKey: string;
  snappedCoordinate: Coordinate;
  distanceMeters: number;
} | null {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const toDegrees = (radians: number) => (radians * 180) / Math.PI;

  const [longitude, latitude] = coordinate;
  const latitudeRadians = toRadians(latitude);
  const longitudeScale = Math.cos(latitudeRadians);

  let nearest: {
    firstKey: string;
    secondKey: string;
    snappedCoordinate: Coordinate;
    distanceMeters: number;
  } | null = null;

  let shortestDistance = Infinity;

  // Convert coordinates into a local metre-based plane.
  function project(point: Coordinate): [number, number] {
    return [
      EARTH_RADIUS_METERS * toRadians(point[0] - longitude) * longitudeScale,
      EARTH_RADIUS_METERS * toRadians(point[1] - latitude),
    ];
  }

  for (const [firstKey, firstNode] of graph) {
    for (const secondKey of firstNode.edges.keys()) {
      // Process each undirected edge only once.
      if (firstKey >= secondKey) continue;

      const first = project(firstNode.coordinate);
      const second = project(graph.get(secondKey)!.coordinate);

      const dx = second[0] - first[0];
      const dy = second[1] - first[1];

      const lengthSquared = dx * dx + dy * dy;

      if (lengthSquared === 0) continue;

      // Project the visitor/destination onto the segment.
      const t = Math.max(
        0,
        Math.min(1, -(first[0] * dx + first[1] * dy) / lengthSquared),
      );

      const projectedX = first[0] + t * dx;
      const projectedY = first[1] + t * dy;

      const distanceMeters = Math.hypot(projectedX, projectedY);

      if (distanceMeters >= shortestDistance) continue;

      const snappedCoordinate: Coordinate = [
        longitude +
          toDegrees(projectedX / (EARTH_RADIUS_METERS * longitudeScale)),
        latitude + toDegrees(projectedY / EARTH_RADIUS_METERS),
      ];

      shortestDistance = distanceMeters;

      nearest = {
        firstKey,
        secondKey,
        snappedCoordinate,
        distanceMeters,
      };
    }
  }

  return nearest;
}

function connectToNearestSegment(
  graph: WalkingGraph,
  coordinate: Coordinate,
  maxSnapDistanceMeters: number,
): { key: string; distanceMeters: number } | null {
  const nearest = findNearestSegment(graph, coordinate);

  if (!nearest) return null;

  if (nearest.distanceMeters > maxSnapDistanceMeters) {
    return null;
  }

  const { firstKey, secondKey, snappedCoordinate } = nearest;

  const firstCoordinate = graph.get(firstKey)!.coordinate;
  const secondCoordinate = graph.get(secondKey)!.coordinate;

  const distanceToFirst = calculateDistance(snappedCoordinate, firstCoordinate);

  const distanceToSecond = calculateDistance(
    snappedCoordinate,
    secondCoordinate,
  );

  // Reuse an existing vertex if the snap is practically on it.
  if (distanceToFirst <= SNAP_ENDPOINT_TOLERANCE) {
    return {
      key: firstKey,
      distanceMeters: calculateDistance(coordinate, firstCoordinate),
    };
  }

  if (distanceToSecond <= SNAP_ENDPOINT_TOLERANCE) {
    return {
      key: secondKey,
      distanceMeters: calculateDistance(coordinate, secondCoordinate),
    };
  }

  const firstEdgeDistance = graph.get(firstKey)!.edges.get(secondKey);

  if (firstEdgeDistance === undefined) return null;

  // Split the original edge at the nearest point.
  graph.get(firstKey)!.edges.delete(secondKey);
  graph.get(secondKey)!.edges.delete(firstKey);

  let snappedKey = coordinateKey(snappedCoordinate);
  let suffix = 1;

  while (graph.has(snappedKey)) {
    snappedKey = `${coordinateKey(snappedCoordinate)}_${suffix++}`;
  }

  graph.set(snappedKey, {
    coordinate: snappedCoordinate,
    edges: new Map(),
  });

  const firstDistance = calculateDistance(firstCoordinate, snappedCoordinate);

  const secondDistance = calculateDistance(snappedCoordinate, secondCoordinate);

  graph.get(firstKey)!.edges.set(snappedKey, firstDistance);
  graph.get(snappedKey)!.edges.set(firstKey, firstDistance);

  graph.get(secondKey)!.edges.set(snappedKey, secondDistance);
  graph.get(snappedKey)!.edges.set(secondKey, secondDistance);

  return {
    key: snappedKey,
    distanceMeters: nearest.distanceMeters,
  };
}

function findShortestPath(
  graph: WalkingGraph,
  startKey: string,
  destinationKey: string,
): WalkingRoute | null {
  const distances = new Map<string, number>();
  const previous = new Map<string, string | null>();
  const unvisited = new Set<string>();

  for (const key of graph.keys()) {
    distances.set(key, Infinity);
    previous.set(key, null);
    unvisited.add(key);
  }

  distances.set(startKey, 0);

  while (unvisited.size > 0) {
    let current: string | null = null;
    let shortestDistance = Infinity;

    for (const key of unvisited) {
      const distance = distances.get(key)!;

      if (distance < shortestDistance) {
        shortestDistance = distance;
        current = key;
      }
    }

    if (current === null || shortestDistance === Infinity) {
      break;
    }

    if (current === destinationKey) break;

    unvisited.delete(current);

    const currentNode = graph.get(current)!;

    for (const [neighbor, edgeDistance] of currentNode.edges) {
      if (!unvisited.has(neighbor)) continue;

      const alternativeDistance = shortestDistance + edgeDistance;

      if (alternativeDistance < distances.get(neighbor)!) {
        distances.set(neighbor, alternativeDistance);
        previous.set(neighbor, current);
      }
    }
  }

  const totalDistance = distances.get(destinationKey)!;

  if (!Number.isFinite(totalDistance)) return null;

  const routeKeys: string[] = [];
  let current: string | null = destinationKey;

  while (current !== null) {
    routeKeys.unshift(current);
    current = previous.get(current) ?? null;
  }

  return {
    coordinates: routeKeys.map((key) => graph.get(key)!.coordinate),
    distanceMeters: totalDistance,
  };
}

export function findShortestWalkingRoute(
  originalGraph: WalkingGraph,
  start: Coordinate,
  destination: Coordinate,
  maxSnapDistanceMeters = 50,
): WalkingRoute | null {
  // Clone the graph because snapping modifies its edges.
  const graph: WalkingGraph = new Map();

  for (const [key, node] of originalGraph) {
    graph.set(key, {
      coordinate: node.coordinate,
      edges: new Map(node.edges),
    });
  }

  const startConnection = connectToNearestSegment(
    graph,
    start,
    maxSnapDistanceMeters,
  );

  if (!startConnection) return null;

  const destinationConnection = connectToNearestSegment(
    graph,
    destination,
    maxSnapDistanceMeters,
  );

  if (!destinationConnection) return null;

  const startKey = "__route_start__";
  const destinationKey = "__route_destination__";

  graph.set(startKey, {
    coordinate: start,
    edges: new Map([[startConnection.key, startConnection.distanceMeters]]),
  });

  graph
    .get(startConnection.key)!
    .edges.set(startKey, startConnection.distanceMeters);

  graph.set(destinationKey, {
    coordinate: destination,
    edges: new Map([
      [destinationConnection.key, destinationConnection.distanceMeters],
    ]),
  });

  graph
    .get(destinationConnection.key)!
    .edges.set(destinationKey, destinationConnection.distanceMeters);

  return findShortestPath(graph, startKey, destinationKey);
}
