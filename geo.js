/* Pure helpers for the Live Location Tracer. No DOM access, so they run in the browser and in Node (see tests.js). */
(function (root) {
  "use strict";
  var R = 6371008.8; // mean Earth radius in metres

  function rad(d) { return d * Math.PI / 180; }

  // Great-circle distance in metres between two {lat, lon} points.
  function haversine(a, b) {
    var dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  // Decide whether a new GPS fix should be added to the trail.
  // Rejects very inaccurate fixes and small movements that are just GPS jitter while standing still.
  function shouldAdd(prev, next, opts) {
    opts = opts || {};
    var maxAcc = opts.maxAccuracy || 60;
    if (typeof next.acc === "number" && next.acc > maxAcc) return false;
    if (!prev) return true;
    var d = haversine(prev, next);
    var jitter = Math.max(opts.minStep || 3, (typeof next.acc === "number" ? next.acc : 0) * 0.5);
    return d >= jitter;
  }

  // Totals for a list of points {lat, lon, t} (t in milliseconds).
  function summarize(points) {
    var dist = 0, maxSpeed = 0, moving = 0;
    for (var i = 1; i < points.length; i++) {
      var d = haversine(points[i - 1], points[i]);
      var dt = (points[i].t - points[i - 1].t) / 1000;
      dist += d;
      if (dt > 0) {
        var v = d / dt;
        if (v < 70 && v > maxSpeed) maxSpeed = v; // ignore impossible spikes (over 250 km/h)
        if (v > 0.3) moving += dt;
      }
    }
    var duration = points.length > 1 ? (points[points.length - 1].t - points[0].t) / 1000 : 0;
    return {
      distance: dist,
      duration: duration,
      movingTime: moving,
      avgSpeed: duration > 0 ? dist / duration : 0,
      maxSpeed: maxSpeed,
      count: points.length
    };
  }

  // Fit points into a w x h box (equirectangular projection, north up). Returns pixel coordinates and the scale.
  function project(points, w, h, pad) {
    pad = pad == null ? 28 : pad;
    if (!points.length) return { xy: [], metersPerPx: 1 };
    var minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity, i;
    for (i = 0; i < points.length; i++) {
      var p = points[i];
      if (p.lat < minLat) minLat = p.lat; if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon; if (p.lon > maxLon) maxLon = p.lon;
    }
    var midLat = (minLat + maxLat) / 2, k = Math.cos(rad(midLat));
    var spanX = Math.max((maxLon - minLon) * k, 1e-6), spanY = Math.max(maxLat - minLat, 1e-6);
    // Give a lone point or a very short trail a sensible minimum view (about 40 m wide).
    var minSpan = 40 / 111320;
    spanX = Math.max(spanX, minSpan); spanY = Math.max(spanY, minSpan);
    var scale = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
    var cx = (minLon + maxLon) / 2 * k, cy = (minLat + maxLat) / 2;
    var xy = points.map(function (q) {
      return [w / 2 + (q.lon * k - cx) * scale, h / 2 - (q.lat - cy) * scale];
    });
    return { xy: xy, metersPerPx: 111320 / scale };
  }

  // A round number of metres for the scale bar, no wider than maxPx pixels.
  function niceScale(metersPerPx, maxPx) {
    var target = metersPerPx * maxPx, steps = [1, 2, 5], pow = Math.pow(10, Math.floor(Math.log10(target))), best = pow;
    for (var e = -1; e <= 1; e++) {
      for (var i = 0; i < steps.length; i++) {
        var v = steps[i] * pow * Math.pow(10, e);
        if (v <= target && v > best) best = v;
      }
    }
    return { meters: best, px: best / metersPerPx };
  }

  function fmtDistance(m) {
    if (m < 1000) return Math.round(m) + " m";
    return (m / 1000).toFixed(m < 10000 ? 2 : 1) + " km";
  }
  function fmtDuration(s) {
    s = Math.max(0, Math.round(s));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    function z(n) { return n < 10 ? "0" + n : "" + n; }
    return h > 0 ? h + ":" + z(m) + ":" + z(x) : m + ":" + z(x);
  }
  function fmtSpeed(ms) { return (ms * 3.6).toFixed(1) + " km/h"; }

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  // GPX 1.1 export so a trip opens in any maps or fitness app.
  function toGPX(points, name) {
    var out = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="Live Location Tracer" xmlns="http://www.topografix.com/GPX/1/1">',
      "<trk><name>" + esc(name || "Trip") + "</name><trkseg>"];
    points.forEach(function (p) {
      out.push('<trkpt lat="' + p.lat.toFixed(7) + '" lon="' + p.lon.toFixed(7) + '"><time>' + new Date(p.t).toISOString() + "</time></trkpt>");
    });
    out.push("</trkseg></trk></gpx>");
    return out.join("\n");
  }

  var api = { haversine: haversine, shouldAdd: shouldAdd, summarize: summarize, project: project, niceScale: niceScale,
    fmtDistance: fmtDistance, fmtDuration: fmtDuration, fmtSpeed: fmtSpeed, toGPX: toGPX };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Geo = api;
})(typeof window !== "undefined" ? window : globalThis);
