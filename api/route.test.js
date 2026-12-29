const { afterEach, test } = require("node:test");
const assert = require("node:assert/strict");
const handler = require("./route");

const originalApiKey = process.env.GOOGLE_MAPS_API_KEY;
const originalFetch = global.fetch;

afterEach(() => {
  if (originalApiKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
  else process.env.GOOGLE_MAPS_API_KEY = originalApiKey;
  global.fetch = originalFetch;
});

test("rejects methods other than POST", async () => {
  const response = createResponse();
  await handler({ method: "GET" }, response);
  assert.equal(response.statusCode, 405);
  assert.equal(response.body.code, "METHOD_NOT_ALLOWED");
});

test("reports missing Google configuration without making an upstream request", async () => {
  delete process.env.GOOGLE_MAPS_API_KEY;
  let fetchCalled = false;
  global.fetch = async () => { fetchCalled = true; };

  const response = createResponse();
  await handler({ method: "POST", body: {} }, response);
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.code, "GOOGLE_MAPS_NOT_CONFIGURED");
  assert.equal(fetchCalled, false);
});

test("rejects out-of-range coordinates", async () => {
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  let fetchCalled = false;
  global.fetch = async () => { fetchCalled = true; };

  const response = createResponse();
  await handler({
    method: "POST",
    body: { origin: { lat: 91, lon: 0 }, destination: { lat: 1, lon: 2 } }
  }, response);
  assert.equal(response.statusCode, 400);
  assert.equal(response.body.code, "INVALID_COORDINATES");
  assert.equal(fetchCalled, false);
});

test("requests traffic-aware alternatives and returns the fastest decoded route", async () => {
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  let requestOptions;
  global.fetch = async (url, options) => {
    requestOptions = { url, ...options };
    return {
      ok: true,
      json: async () => ({
        routes: [
          { duration: "180s", distanceMeters: 1500, polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" } },
          { duration: "120s", distanceMeters: 1200, polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" } }
        ]
      })
    };
  };

  const response = createResponse();
  await handler({
    method: "POST",
    body: { origin: { lat: 38.5, lon: -120.2 }, destination: { lat: 43.252, lon: -126.453 } }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.provider, "google");
  assert.equal(response.body.trafficAware, true);
  assert.equal(response.body.closureAvoidanceGuaranteed, false);
  assert.equal(response.body.duration, 120);
  assert.equal(response.body.distance, 1200);
  assert.equal(response.body.routeOptions, 2);
  assert.deepEqual(response.body.geometry.coordinates[0], [-120.2, 38.5]);
  assert.deepEqual(response.body.geometry.coordinates.at(-1), [-126.453, 43.252]);
  assert.equal(requestOptions.headers["X-Goog-Api-Key"], "test-key");
  assert.equal(requestOptions.headers["X-Goog-FieldMask"], "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline");
  assert.equal(JSON.parse(requestOptions.body).routingPreference, "TRAFFIC_AWARE_OPTIMAL");
  assert.equal(JSON.parse(requestOptions.body).computeAlternativeRoutes, true);
});

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}
