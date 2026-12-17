declare module "*.geojson" {
  const value: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      properties: {
        "@id"?: string;
        highway?: string;
      };
      geometry: {
        type: "LineString";
        coordinates: [number, number][];
      };
    }[];
  };

  export default value;
}
