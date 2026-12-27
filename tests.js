// Run with: node tests.js
const G = require("./geo.js");
let pass = 0, fail = 0;
function check(name, ok, extra) { if (ok) { pass++; console.log("ok   " + name); } else { fail++; console.log("FAIL " + name + (extra ? " " + extra : "")); } }
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// Distances
check("same point is 0 m", G.haversine({ lat: 10, lon: 20 }, { lat: 10, lon: 20 }) === 0);
const oneDegLat = G.haversine({ lat: 0, lon: 0 }, { lat: 1, lon: 0 });
check("1 degree of latitude is about 111.2 km", near(oneDegLat, 111195, 100), oneDegLat);
const london_paris = G.haversine({ lat: 51.5074, lon: -0.1278 }, { lat: 48.8566, lon: 2.3522 });
check("London to Paris is about 344 km", near(london_paris, 343550, 1500), london_paris);
check("distance is symmetric", near(G.haversine({ lat: 1, lon: 2 }, { lat: 3, lon: 4 }), G.haversine({ lat: 3, lon: 4 }, { lat: 1, lon: 2 }), 1e-6));
check("longitude shrinks with latitude", G.haversine({ lat: 60, lon: 0 }, { lat: 60, lon: 1 }) < G.haversine({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }) * 0.52);

// Filtering GPS jitter
const a = { lat: 10, lon: 10 };
check("first fix is accepted", G.shouldAdd(null, { lat: 10, lon: 10, acc: 10 }));
check("very inaccurate fix is rejected", !G.shouldAdd(a, { lat: 10.001, lon: 10, acc: 200 }));
check("tiny jitter is ignored", !G.shouldAdd(a, { lat: 10.00001, lon: 10, acc: 5 })); // about 1.1 m
check("real movement is accepted", G.shouldAdd(a, { lat: 10.0005, lon: 10, acc: 5 })); // about 55 m
check("jitter limit grows with poor accuracy", !G.shouldAdd(a, { lat: 10.0002, lon: 10, acc: 50 })); // 22 m < 25 m

// Summary: walk 0.001 degrees of latitude (about 111 m) in 100 s, then stand still for 50 s
const pts = [{ lat: 0, lon: 0, t: 0 }, { lat: 0.0005, lon: 0, t: 50000 }, { lat: 0.001, lon: 0, t: 100000 }, { lat: 0.001, lon: 0, t: 150000 }];
const s = G.summarize(pts);
check("summary distance", near(s.distance, 111.2, 0.5), s.distance);
check("summary duration", s.duration === 150);
check("summary average speed", near(s.avgSpeed, 111.2 / 150, 0.01), s.avgSpeed);
check("summary max speed", near(s.maxSpeed, 111.2 / 100, 0.02), s.maxSpeed);
check("moving time excludes standing still", s.movingTime === 100, s.movingTime);
check("empty trail summary", G.summarize([]).distance === 0 && G.summarize([{ lat: 1, lon: 1, t: 0 }]).duration === 0);
const spike = G.summarize([{ lat: 0, lon: 0, t: 0 }, { lat: 1, lon: 0, t: 1000 }]);
check("impossible speed spike is not reported as max speed", spike.maxSpeed === 0, spike.maxSpeed);

// Projection
const sq = [{ lat: 0, lon: 0 }, { lat: 0.001, lon: 0 }, { lat: 0.001, lon: 0.001 }, { lat: 0, lon: 0.001 }];
const pr = G.project(sq, 400, 300, 20);
check("north is up", pr.xy[1][1] < pr.xy[0][1]);
check("east is right", pr.xy[3][0] > pr.xy[0][0]);
check("all points inside the box", pr.xy.every(p => p[0] >= 19 && p[0] <= 381 && p[1] >= 19 && p[1] <= 281));
check("single point is centred", (() => { const q = G.project([{ lat: 5, lon: 5 }], 400, 300, 20).xy[0]; return near(q[0], 200, 0.01) && near(q[1], 150, 0.01); })());
check("projection is roughly to scale", (() => { const d = Math.hypot(pr.xy[1][0] - pr.xy[0][0], pr.xy[1][1] - pr.xy[0][1]) * pr.metersPerPx; return near(d, G.haversine(sq[0], sq[1]), 2); })());
const ns = G.niceScale(0.5, 120);
check("scale bar uses a round number that fits", [1, 2, 5, 10, 20, 50, 100].includes(ns.meters) && ns.px <= 120 && ns.meters === 50, JSON.stringify(ns));

// Formatting
check("format distance", G.fmtDistance(850) === "850 m" && G.fmtDistance(1234) === "1.23 km" && G.fmtDistance(15600) === "15.6 km");
check("format duration", G.fmtDuration(65) === "1:05" && G.fmtDuration(3725) === "1:02:05" && G.fmtDuration(0) === "0:00");
check("format speed", G.fmtSpeed(1.5) === "5.4 km/h");

// GPX
const gpx = G.toGPX([{ lat: 12.3456789, lon: 98.7654321, t: Date.UTC(2026, 0, 2, 3, 4, 5) }], 'A <b> "trip"');
check("GPX has the track point and ISO time", gpx.includes('lat="12.3456789" lon="98.7654321"') && gpx.includes("<time>2026-01-02T03:04:05.000Z</time>"));
check("GPX escapes the name", gpx.includes("A &lt;b&gt; &quot;trip&quot;") && !gpx.includes("<b>"));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
