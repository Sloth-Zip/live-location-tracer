/* Live Location Tracer: records your own position in this browser and draws the trail. Nothing is sent anywhere. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var G = window.Geo;
  var canvas = $("map"), ctx = canvas.getContext("2d");
  var el = {
    start: $("start"), stop: $("stop"), demo: $("demo"), reset: $("reset"), status: $("status"), empty: $("empty"), bar: $("barlabel"),
    dist: $("s-dist"), time: $("s-time"), now: $("s-now"), avg: $("s-avg"), max: $("s-max"), acc: $("s-acc"),
    coords: $("coords"), osm: $("osm"), trips: $("trips"), none: $("none")
  };

  var points = [], mode = "idle", watchId = null, demoTimer = null, tick = null, wake = null;
  var startedAt = 0, lastAcc = null, viewing = null, speedNow = 0;
  var KEY = "llt.trips", LIVE = "llt.live", lastKept = 0;

  /* ---------- helpers ---------- */
  function say(msg, warn) { el.status.textContent = msg; el.status.className = "status" + (warn ? " warn" : ""); }
  var colours = {}; // read once per theme, not on every frame
  function cssVar(n) { return colours[n] || (colours[n] = getComputedStyle(document.documentElement).getPropertyValue(n).trim()); }

  function loadTrips() { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } }
  function saveTrips(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }

  // The route being recorded is also kept on the device, so a reload or a closed tab does not lose it.
  function keepLive(force) {
    if (mode !== "tracing" || points.length < 2 || (!force && Date.now() - lastKept < 5000)) return;
    lastKept = Date.now();
    try { localStorage.setItem(LIVE, JSON.stringify(points)); } catch (e) {}
  }
  function dropLive() { try { localStorage.removeItem(LIVE); } catch (e) {} }
  function recover() {
    var kept;
    try { kept = JSON.parse(localStorage.getItem(LIVE) || "null"); } catch (e) {}
    if (!kept || kept.length < 2) return false;
    var s = G.summarize(kept), list = loadTrips();
    list.unshift({ id: String(Date.now()), name: "Recovered trip, " + new Date(kept[0].t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }), points: kept, distance: s.distance, duration: s.duration });
    if (!saveTrips(list)) return false;
    dropLive();
    return true;
  }
  addEventListener("pagehide", function () { keepLive(true); });
  document.addEventListener("visibilitychange", function () { if (document.hidden) keepLive(true); });

  /* ---------- drawing ---------- */
  function fit() {
    var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
    var w = Math.max(280, Math.round(r.width)), h = Math.round(w * 520 / 800);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h };
  }

  function draw() {
    var s = fit(), w = s.w, h = s.h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = cssVar("--canvas"); ctx.fillRect(0, 0, w, h);
    // grid
    ctx.strokeStyle = cssVar("--grid"); ctx.lineWidth = 1; ctx.beginPath();
    for (var x = 0; x <= w; x += 40) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); }
    for (var y = 0; y <= h; y += 40) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); }
    ctx.stroke();
    el.empty.hidden = points.length > 0;
    if (!points.length) return;

    var pr = G.project(points, w, h, 34), xy = pr.xy, n = xy.length;
    var ca = cssVar("--trail-a"), cb = cssVar("--trail-b");
    // trail, coloured from the start colour to the end colour
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = 5;
    if (n > 1) {
      var g = ctx.createLinearGradient(xy[0][0], xy[0][1], xy[n - 1][0], xy[n - 1][1]);
      g.addColorStop(0, ca); g.addColorStop(1, cb);
      ctx.strokeStyle = g; ctx.shadowColor = cb; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(xy[0][0], xy[0][1]);
      var px = xy[0][0], py = xy[0][1]; // skip points that fall on the same spot on screen
      for (var i = 1; i < n; i++) {
        if (i < n - 1 && Math.abs(xy[i][0] - px) + Math.abs(xy[i][1] - py) < 1.5) continue;
        px = xy[i][0]; py = xy[i][1]; ctx.lineTo(px, py);
      }
      ctx.stroke(); ctx.shadowBlur = 0;
    }
    // start marker
    dot(xy[0][0], xy[0][1], 7, ca, cssVar("--canvas"));
    label("start", xy[0][0], xy[0][1], -14);
    // current position, with a soft pulse while tracing
    var e = xy[n - 1];
    if (mode === "tracing" || mode === "demo") {
      var ph = (Date.now() % 1600) / 1600;
      ctx.beginPath(); ctx.arc(e[0], e[1], 8 + ph * 16, 0, 6.2832); ctx.fillStyle = hexA(cb, 0.28 * (1 - ph)); ctx.fill();
    }
    dot(e[0], e[1], 8, cb, cssVar("--canvas"));
    if (n > 1) label(mode === "tracing" || mode === "demo" ? "you" : "end", e[0], e[1], -14);
    // scale bar and north arrow
    var sc = G.niceScale(pr.metersPerPx, Math.min(120, w * 0.3));
    ctx.strokeStyle = cssVar("--ink"); ctx.fillStyle = cssVar("--ink"); ctx.lineWidth = 2;
    var bx = 16, by = h - 16;
    ctx.beginPath(); ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by); ctx.lineTo(bx + sc.px, by); ctx.lineTo(bx + sc.px, by - 5); ctx.stroke();
    ctx.font = "12px 'Share Tech Mono', monospace"; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
    ctx.fillText(G.fmtDistance(sc.meters), bx, by - 8);
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText("N", w - 22, 10);
    ctx.beginPath(); ctx.moveTo(w - 22, 38); ctx.lineTo(w - 22, 26); ctx.moveTo(w - 27, 31); ctx.lineTo(w - 22, 25); ctx.lineTo(w - 17, 31); ctx.stroke();
  }
  function dot(x, y, r, fill, ring) {
    ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 6.2832); ctx.fillStyle = ring; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = fill; ctx.fill();
  }
  function label(t, x, y, dy) {
    ctx.font = "12px 'Share Tech Mono', monospace"; ctx.fillStyle = cssVar("--ink"); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(t, Math.min(Math.max(x, 24), canvas.clientWidth - 24), Math.max(y + dy, 10));
  }
  function hexA(hex, a) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    return m ? "rgba(" + parseInt(m[1], 16) + "," + parseInt(m[2], 16) + "," + parseInt(m[3], 16) + "," + a + ")" : hex;
  }

  /* ---------- stats ---------- */
  function renderStats() {
    var s = G.summarize(points);
    var dur = (mode === "tracing" || mode === "demo") && points.length ? Math.max(s.duration, (elapsedNow() / 1000)) : s.duration;
    el.dist.textContent = G.fmtDistance(s.distance);
    el.time.textContent = G.fmtDuration(dur);
    el.now.textContent = G.fmtSpeed(speedNow);
    el.avg.textContent = G.fmtSpeed(dur > 0 ? s.distance / dur : 0);
    el.max.textContent = G.fmtSpeed(s.maxSpeed);
    el.acc.textContent = lastAcc == null ? "\u2013" : "\u00b1" + Math.round(lastAcc) + " m";
    var last = points[points.length - 1];
    if (last) {
      el.coords.textContent = last.lat.toFixed(5) + ", " + last.lon.toFixed(5);
      el.osm.href = "https://www.openstreetmap.org/?mlat=" + last.lat.toFixed(6) + "&mlon=" + last.lon.toFixed(6) + "#map=18/" + last.lat.toFixed(6) + "/" + last.lon.toFixed(6);
      el.osm.hidden = false;
    } else { el.coords.textContent = "no fix yet"; el.osm.hidden = true; }
  }
  function elapsedNow() { return Date.now() - startedAt; }
  function refresh() { renderStats(); draw(); }

  /* ---------- accepting a new fix ---------- */
  function accept(fix) {
    lastAcc = typeof fix.acc === "number" ? fix.acc : null;
    var prev = points[points.length - 1];
    if (!G.shouldAdd(prev, fix)) { renderStats(); return; }
    if (prev) {
      var dt = (fix.t - prev.t) / 1000, d = G.haversine(prev, fix);
      speedNow = dt > 0 && d / dt < 70 ? d / dt : speedNow;
    }
    points.push({ lat: fix.lat, lon: fix.lon, t: fix.t });
    if (points.length > 20000) points.splice(1, 1); // keep memory bounded on very long trips
    refresh(); keepLive(false);
  }

  /* ---------- tracing from the device ---------- */
  function setMode(m) {
    mode = m;
    var active = m === "tracing" || m === "demo";
    el.start.disabled = active; el.demo.disabled = active; el.stop.disabled = !active;
    el.stop.classList.toggle("live", active);
    el.bar.textContent = m === "tracing" ? "tracing \u25cf live" : m === "demo" ? "demo walk \u25cf" : viewing ? "viewing: " + viewing : "ready";
  }

  function beginTrace() {
    clearView();
    if (!("geolocation" in navigator)) { say("This browser cannot give a location. Try Demo walk instead.", true); return; }
    if (window.isSecureContext === false) { say("Location only works on a secure (https) page.", true); return; }
    points = []; speedNow = 0; lastAcc = null; startedAt = Date.now(); setMode("tracing");
    say("Asking for your location. Please allow it in the browser prompt.");
    watchId = navigator.geolocation.watchPosition(function (p) {
      say("Tracing. Keep this tab open while you move.");
      accept({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: p.timestamp || Date.now() });
    }, function (err) {
      if (err.code === 1) { // permission refused: stop, and keep whatever was already recorded
        var had = points.length > 1;
        endTrace(had);
        say("Location permission was denied. Allow it in your browser settings and press Start again.", true);
        return;
      }
      // A weak or lost signal is usually temporary (indoors, tunnels), so keep tracing.
      say(err.code === 2 ? "Signal lost for a moment. Still tracing. Check that location is on." : "Waiting for a GPS fix. Still tracing. Moving near a window or outside helps.", true);
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    startClock(); keepAwake();
  }

  function startClock() { stopClock(); tick = setInterval(function () { if (!document.hidden) renderStats(); }, 1000); }
  function stopClock() { if (tick) { clearInterval(tick); tick = null; } }
  function keepAwake() {
    try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then(function (l) { wake = l; }).catch(function () {}); } catch (e) {}
  }
  function release() { try { if (wake) { wake.release(); wake = null; } } catch (e) {} }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && (mode === "tracing" || mode === "demo")) keepAwake(); });

  /* ---------- demo walk (no GPS needed) ---------- */
  function beginDemo() {
    clearView();
    points = []; speedNow = 0; lastAcc = 5; startedAt = Date.now(); setMode("demo");
    say("Demo walk: a made-up route so you can see how it works. Press Stop & save to keep it.");
    var u = 0, t0 = Date.now(), c = { lat: 20.0, lon: 78.0 }, seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; }
    demoTimer = setInterval(function () {
      u += 0.012;
      var lat = c.lat + 0.0011 * Math.sin(u) + rnd() * 0.000006;
      var lon = c.lon + 0.0016 * Math.sin(2 * u + 0.6) * 0.8 + 0.0012 * Math.cos(u) - 0.0012 + rnd() * 0.000006;
      accept({ lat: lat, lon: lon, acc: 4 + Math.abs(rnd()) * 6, t: t0 + (Date.now() - t0) * 2.5 });
      if (u > 6.283) endTrace(true);
    }, 400);
    startClock();
  }

  function endTrace(save) {
    if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
    if (demoTimer) { clearInterval(demoTimer); demoTimer = null; }
    stopClock(); release();
    if (mode === "tracing" && !save) dropLive();
    var wasDemo = mode === "demo";
    setMode("idle"); speedNow = 0;
    if (save && points.length > 1) {
      var s = G.summarize(points);
      var trip = { id: String(Date.now()), name: (wasDemo ? "Demo walk, " : "Trip, ") + new Date().toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), points: points.slice(), distance: s.distance, duration: s.duration };
      var list = loadTrips(); list.unshift(trip);
      if (!wasDemo) { try { localStorage.setItem(LIVE, JSON.stringify(points)); } catch (e) {} }
      if (!saveTrips(list)) { list.pop(); say("Stopped. This browser has no room to save the trip. Delete an old trip to make space.", true); }
      else { if (!wasDemo) dropLive(); say("Saved. " + G.fmtDistance(s.distance) + " in " + G.fmtDuration(s.duration) + "."); }
      renderTrips();
    } else if (save) { say("Stopped. Not enough movement to save a trip."); }
    refresh();
  }

  /* ---------- saved trips ---------- */
  function renderTrips() {
    var list = loadTrips();
    el.trips.innerHTML = ""; el.none.hidden = list.length > 0;
    list.forEach(function (t) {
      var li = document.createElement("li");
      var main = document.createElement("div"); main.className = "t-main";
      var nm = document.createElement("div"); nm.className = "t-name"; nm.textContent = t.name;
      var meta = document.createElement("div"); meta.className = "t-meta"; meta.textContent = G.fmtDistance(t.distance) + " \u00b7 " + G.fmtDuration(t.duration) + " \u00b7 " + t.points.length + " points";
      main.appendChild(nm); main.appendChild(meta);
      var act = document.createElement("div"); act.className = "t-act";
      act.appendChild(btn("View", "View " + t.name, function () { view(t); }));
      act.appendChild(btn("GPX", "Download GPX for " + t.name, function () { download(t); }));
      act.appendChild(btn("Delete", "Delete " + t.name, function () { remove(t.id); }));
      li.appendChild(main); li.appendChild(act); el.trips.appendChild(li);
    });
  }
  function btn(text, aria, fn) { var b = document.createElement("button"); b.type = "button"; b.textContent = text; b.setAttribute("aria-label", aria); b.addEventListener("click", fn); return b; }
  function view(t) {
    if (mode !== "idle") return;
    points = t.points.slice(); viewing = t.name; lastAcc = null; speedNow = 0; setMode("idle");
    say("Viewing a saved trip. Press Clear to go back.");
    refresh(); $("map").scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function clearView() { viewing = null; }
  function remove(id) { saveTrips(loadTrips().filter(function (t) { return t.id !== id; })); renderTrips(); say("Trip deleted."); }
  function download(t) {
    var blob = new Blob([G.toGPX(t.points, t.name)], { type: "application/gpx+xml" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = "trip-" + new Date(t.points[0].t).toISOString().slice(0, 10) + ".gpx";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ---------- wiring ---------- */
  el.start.addEventListener("click", beginTrace);
  el.demo.addEventListener("click", beginDemo);
  el.stop.addEventListener("click", function () { endTrace(true); });
  el.reset.addEventListener("click", function () {
    if (mode !== "idle") endTrace(false);
    dropLive(); points = []; viewing = null; lastAcc = null; speedNow = 0; setMode("idle"); say("Cleared."); refresh();
  });
  var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(draw, 80); });
  var mapSeen = true;
  if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { mapSeen = e[0].isIntersecting; }).observe(canvas);
  setInterval(function () { if ((mode === "tracing" || mode === "demo") && mapSeen && !document.hidden) draw(); }, 100); // smooth pulse on the live dot

  /* ---------- theme and background ---------- */
  var tb = $("themebtn");
  function paintBtn() { var d = document.documentElement.dataset.theme === "dark"; tb.setAttribute("aria-label", d ? "Switch to light theme" : "Switch to dark theme"); tb.setAttribute("aria-pressed", String(d)); }
  paintBtn();
  tb.addEventListener("click", function () {
    var n = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.classList.add("tswitch");
    document.documentElement.dataset.theme = n;
    try { localStorage.setItem("theme", n); } catch (e) {}
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = n === "dark" ? "#07040d" : "#f5f1ff";
    paintBtn(); colours = {}; draw();
    setTimeout(function () { document.documentElement.classList.remove("tswitch"); }, 80);
  });
  (function () {
    var f = document.querySelector(".liquid .follow");
    if (!f || matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(pointer: fine)").matches) return;
    var tx = innerWidth / 2, ty = innerHeight / 2, x = tx, y = ty, r = f.offsetWidth / 2;
    addEventListener("pointermove", function (e) { tx = e.clientX; ty = e.clientY; }, { passive: true });
    (function loop() { x += (tx - x) * 0.06; y += (ty - y) * 0.06; f.style.transform = "translate3d(" + (x - r) + "px," + (y - r) + "px,0)"; requestAnimationFrame(loop); })();
  })();

  var back = recover();
  renderTrips(); setMode("idle"); refresh();
  if (back) say("Your last trace was interrupted. It is now in Saved trips.");
})();
