"""Argus as the interpretation layer on top of fielded RF gear.

It listens to the Cursor-on-Target (CoT) that the squad's sensors already
publish to ATAK (wearable detectors, EW backpacks, handheld direction
finders) and, for one soldier (the local operator):

  1. Groups everything heard about the same drone link into one threat.
  2. Picks the best location available, in this order:
       decoded by an EW backpack  > bearings crossed from several soldiers
       > one bearing plus signal strength  > presence only (no direction).
  3. Works out distance band, whether it is getting closer, and numbered
     actions (guidance.py rules; the language model never decides these).
  4. Publishes its own fused marker back as CoT, so any ATAK phone shows it,
     and serves the picture to the assistant and the console.
"""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import numpy as np

from . import assistant, cot
from .emitters import guess_profile
from .fielded import DEVICE
from .guidance import BAND_TEXT, compass, make_guidance, nice, trend
from .world import range_from_path_loss, unit, wrap180

FIX_FRESH_S = 3.0      # a decoded position older than this is out of date
SAME_THREAT_GAP_S = 30.0
STEP_FRESH_S = 1.5     # only use a bearing reading that arrived this update
LOST_S = 5.0           # not heard for this long: off the picture


def ellipse(cov, k=2.0):
    vals, vecs = np.linalg.eigh(cov)
    vals = np.maximum(vals, 0)
    return float(k * np.sqrt(vals[1])), float(k * np.sqrt(vals[0])), float(np.arctan2(vecs[1, 1], vecs[0, 1]))


class Threat:
    def __init__(self, tid, band, protocol):
        self.id, self.band, self.protocol = tid, band, protocol
        self.lobs = []       # (t, sensor, position, bearing deg, sigma deg, rssi dBm)
        self.fixes = []      # (t, sensor, position, ce)
        self.pilot = None    # (t, position, ce)
        self.presence = {}   # sensor -> (t, position, rssi dBm)
        self.freq_mhz, self.bw_mhz = None, None
        self.last_t = 0.0
        # Closer/away trend (guidance.py). Decoded positions are precise; otherwise
        # one sensor's signal strength, which needs a bigger change to count.
        self.hist_pos, self.hist_rssi, self.hist = [], [], []
        self.trend_sensor = None
        self.trend_threshold_db = 2.0
        self.walk = None


class ArgusLayer:
    def __init__(self, local_idx=2, publish=None):
        self.local_idx = local_idx
        self.members = {}    # idx -> {pos, heading, kit, callsign, t}
        self.heard = {}      # callsign -> (t, rssi dBm) of its latest drone report (for the sensor list)
        self.threats = []
        self.next_id = 1
        self.publish = publish  # e.g. cot.Multicast(): Argus's own markers go back to ATAK
        self.picture = {"threats": []}
        self.lock = threading.Lock()

    # ---- ingest ----------------------------------------------------------
    def ingest(self, xml):
        ev = cot.parse(xml)
        pos = np.array([ev["east"], ev["north"]])
        if ev["type"] == cot.T_FRIEND and ev["uid"].startswith("SQUAD-"):
            idx = int(ev["uid"].split("-")[1])
            self.members[idx] = {"pos": pos, "heading": float(ev["argus"].get("heading", 0)),
                                 "kit": ev["argus"].get("kit", "?"), "callsign": ev["callsign"], "t": ev["time"]}
            return
        rf = ev["rf"]
        if not rf:
            return
        th = self._threat_for(rf.get("band"), rf.get("protocol"), ev["time"])
        th.freq_mhz, th.bw_mhz = float(rf.get("freq_mhz", 0)), float(rf.get("bandwidth_mhz", 1))
        sensor, kind, rssi = rf.get("sensor"), rf.get("kind"), float(rf.get("rssi_dbm", -200))
        self.heard[sensor] = (ev["time"], rssi)
        if kind == "presence":
            th.presence[sensor] = (ev["time"], pos, rssi)
        elif kind == "lob":
            start = np.array(ev["links"][0]) if ev["links"] else pos
            th.lobs.append((ev["time"], sensor, start, float(rf["bearing_deg"]), float(rf["sigma_deg"]), rssi))
            th.lobs = th.lobs[-600:]
        elif kind == "decoded":
            th.fixes.append((ev["time"], sensor, pos, ev["ce"]))
            th.fixes = th.fixes[-50:]
        elif kind == "pilot":
            th.pilot = (ev["time"], pos, ev["ce"])

    def _threat_for(self, band, protocol, t):
        for th in self.threats:
            if th.band == band and th.protocol == protocol and t - th.last_t < SAME_THREAT_GAP_S:
                th.last_t = t
                return th
        th = Threat(self.next_id, band, protocol)
        self.next_id += 1
        th.last_t = t
        self.threats.append(th)
        return th

    # ---- fuse ---------------------------------------------------------------
    def _estimate(self, th, now, moving):
        """Best position for this threat, or None if nobody has a direction."""
        fresh = [f for f in th.fixes if now - f[0] <= FIX_FRESH_S]
        if fresh:
            t, s, p, ce = fresh[-1]
            return p, np.eye(2) * ce ** 2, "decoded", [s]
        # Drones move: bearings older than ~15 s point at where it used to be.
        lobs = [l for l in th.lobs if now - l[0] <= 15]
        if not lobs:
            return None
        prof = guess_profile(th.freq_mhz * 1e6, th.bw_mhz * 1e6)
        eirp = max(prof.eirp_max_dbm.values()) - prof.eirp_spread_db / 2
        # Signal-strength range along each sensor's latest bearing, as priors.
        latest = {}
        for l in lobs:
            latest[l[1]] = l
        A, b = np.zeros((2, 2)), np.zeros(2)
        rssi_fix = {}
        for t, s, p, az, sd, rssi in latest.values():
            r = range_from_path_loss(eirp - rssi, th.freq_mhz * 1e6, 2.1)
            f = 10 ** (5.0 / 21.0)  # ~5 dB of unknowns in signal strength
            u = unit(az)
            v = np.array([-u[1], u[0]])
            C = (r * (f - 1)) ** 2 * np.outer(u, u) + (r * np.radians(sd)) ** 2 * np.outer(v, v)
            Ci = np.linalg.inv(C) / len(latest)  # same drone, shared unknowns: count once
            A += Ci
            b += Ci @ (p + u * r)
            rssi_fix[s] = (p + u * r, C, r, p, u)
        x = np.linalg.solve(A, b)
        counts = {}
        for l in lobs:
            counts[l[1]] = counts.get(l[1], 0) + 1
        for _ in range(2):  # cross the bearing lines (half of each sensor's error is shared bias)
            A2, b2 = A.copy(), b.copy()
            for t, s, p, az, sd, rssi in lobs:
                u = unit(az)
                r = max(np.linalg.norm(x - p), 20.0)
                sig = np.radians(sd)
                M = (np.eye(2) - np.outer(u, u)) / (r ** 2 * (0.75 * sig ** 2 + counts[s] * 0.25 * sig ** 2))
                A2 += M
                b2 += M @ p
            cov = np.linalg.inv(A2)
            x = cov @ b2
        method = "crossed" if len(latest) >= 2 else "one_bearing"
        # Sanity: crossing nearly parallel lines can land far off, or behind someone.
        # If it disagrees with signal strength by more than ~3x, trust signal strength.
        best = max(rssi_fix.values(), key=lambda v: -v[2])  # nearest sensor's estimate
        r_x = float(np.linalg.norm(x - best[3]))
        if not best[2] / 2.2 <= r_x <= best[2] * 2.2 or any(np.dot(x - v[3], v[4]) <= 0 for v in rssi_fix.values()):
            x, cov = best[0], best[1]
            method = "one_bearing" if len(latest) < 2 else "crossed"
        return x, cov, method, sorted(latest)

    # ---- one update for the local operator ---------------------------------
    def update(self, now):
        me = self.members.get(self.local_idx)
        if me is None:
            return self.picture
        lp, heading = me["pos"], me["heading"]
        out = []
        self.threats = [th for th in self.threats if now - th.last_t < SAME_THREAT_GAP_S]
        for th in self.threats:
            if now - th.last_t > LOST_S:
                continue  # nothing heard lately: keep it for re-association, but don't show it
            moving = trend(th.hist)[2]
            est = self._estimate(th, now, moving)
            heard_by = {s: v for s, v in th.presence.items() if now - v[0] <= 5}
            sources = self._sources(th, now, est)
            if est is None:
                if not heard_by:
                    continue
                mine = [v for s, v in heard_by.items() if s == me["callsign"]]
                if mine:
                    th.hist_rssi = (th.hist_rssi + [(now, mine[0][2], 0.0)])[-120:]
                    th.hist, th.trend_threshold_db = th.hist_rssi, 3.0
                entry = self._presence_only(th, now, me, heard_by, sources)
                entry["bearings"] = self._lines_of_bearing(th, now, lp)  # added for the Argus map
                out.append(entry)
                continue
            x, cov, method, used = est
            rel = x - lp
            r = float(np.linalg.norm(rel))
            az = float(np.degrees(np.arctan2(rel[0], rel[1])) % 360)
            a, b2, ang = ellipse(cov)
            if method == "decoded":
                th.hist_pos = (th.hist_pos + [(now, -21 * np.log10(max(r, 10)), az)])[-120:]
            # Signal strength of one sensor (switching sensors would mix their antennas' gains).
            mine = [l for l in th.lobs if now - l[0] <= 5 and l[1] == th.trend_sensor]
            if not mine:
                recent = [l for l in th.lobs if now - l[0] <= 2]
                if recent:
                    th.trend_sensor = max(recent, key=lambda l: l[5])[1]
                    th.hist_rssi = []
                    mine = [l for l in recent if l[1] == th.trend_sensor]
            if mine and mine[-1][0] > now - STEP_FRESH_S:
                th.hist_rssi = (th.hist_rssi + [(now, mine[-1][5], az)])[-120:]
            if sum(1 for h in th.hist_pos if h[0] > now - 30) >= 20:
                th.hist, th.trend_threshold_db = th.hist_pos, 2.0
            else:
                th.hist, th.trend_threshold_db = th.hist_rssi, 3.0
            g = make_guidance(th, lp, heading, az, r, a)
            how = {"decoded": "the EW backpack decoding the drone's own radio link",
                   "crossed": f"bearings from {len(used)} soldiers' gear crossing",
                   "one_bearing": "one bearing plus signal strength"}[method]
            note = {"decoded": "That's accurate: it's the drone's own position.",
                    "crossed": "Bearings from different spots cross here, so it's fairly tight.",
                    "one_bearing": "With only one bearing the distance is rough; a second soldier's "
                                   "bearing would pin it down."}[method]
            item = {
                "id": f"argus-{th.id}", "band": th.band, "protocol": th.protocol,
                "position": {"east_m": float(rel[0]), "north_m": float(rel[1])},
                "direction": compass(az), "bearing_deg": round(az), "distance_m": round(r),
                "distance_band": g["distance_band"], "distance_text": g["distance_text"],
                "trend": g["trend"], "trend_text": {"closer": "getting closer", "away": "moving away",
                                                    "steady": "holding about the same distance",
                                                    "unknown": "still checking whether it's moving"}[g["trend"]],
                "uncertainty_m": nice(a), "how_located": how, "method": method,
                "precision_note": note, "sources": sources, "actions": g["actions"],
                "ellipse": {"a": a, "b": b2, "rot": -ang},
                # Added for the Argus map: each soldier's latest line of bearing (east/north metres from you).
                "bearings": self._lines_of_bearing(th, now, lp),
            }
            if th.pilot and now - th.pilot[0] <= FIX_FRESH_S:
                pr = th.pilot[1] - lp
                item["pilot"] = {"east_m": float(pr[0]), "north_m": float(pr[1]),
                                 "distance_text": f"about {nice(np.linalg.norm(pr))} m",
                                 "direction": compass(np.degrees(np.arctan2(pr[0], pr[1])) % 360)}
            out.append(item)
            if self.publish:
                steps = " ".join(f"{i + 1}. {s['text']}" for i, s in enumerate(g["actions"]))
                self.publish.send(cot.event(f"ARGUS-T{th.id}", cot.T_UNKNOWN_UAV, x[0], x[1], now,
                                            ce=a / 2, callsign=f"Argus: drone ({th.band})", how="h-e",
                                            remarks=f"Located from {how}. {steps}"))
        out.sort(key=lambda d: (d["trend"] != "closer", d.get("distance_m", 1e9)))
        pic = {"you": {"callsign": me["callsign"], "kit": DEVICE.get(me["kit"], {}).get("label", me["kit"]),
                       **self._place(me, lp)},
               "squad": [{"callsign": m["callsign"], "kit": DEVICE.get(m["kit"], {}).get("label", m["kit"]),
                          **self._place(m, lp)}
                         for i, m in sorted(self.members.items()) if i != self.local_idx],
               "threats": out, "sensors": self._sensors(now)}
        with self.lock:
            self.picture = pic
        return pic

    # Added for the Argus map (east/north metres from the local operator, bearings in degrees).
    @staticmethod
    def _place(member, lp):
        rel = member["pos"] - lp
        return {"east_m": round(float(rel[0]), 1), "north_m": round(float(rel[1]), 1),
                "heading_deg": round(float(member["heading"]) % 360)}

    PROVIDES = {"backpack": "decoded drone and pilot", "handheld": "bearing", "wearable": "presence only"}

    def _sensors(self, now):
        """One row per squad sensor: kit, what it gives, and when it was last heard (position or drone report)."""
        rows = []
        for i, m in sorted(self.members.items()):
            seen = max(m["t"], self.heard.get(m["callsign"], (m["t"], None))[0])
            ago = max(0.0, now - seen)
            last = self.heard.get(m["callsign"])
            rows.append({"callsign": m["callsign"], "kit": m["kit"],
                         "kit_label": DEVICE.get(m["kit"], {}).get("label", m["kit"]),
                         "provides": self.PROVIDES.get(m["kit"], "presence only"), "you": i == self.local_idx,
                         "status": "connected" if ago <= 3 else "stale" if ago <= 30 else "offline",
                         "last_heard_s": round(ago, 1),
                         "drone_rssi_dbm": round(last[1], 1) if last and now - last[0] <= 10 else None,
                         "battery_pct": None, "emulated": True})
        return rows

    def _lines_of_bearing(self, th, now, lp):
        latest = {}
        for t, sensor, start, az, sd, rssi in th.lobs:
            if now - t <= 10:
                latest[sensor] = (start, az, sd)
        return [{"callsign": sensor, "from": {"east_m": round(float(start[0] - lp[0]), 1),
                                             "north_m": round(float(start[1] - lp[1]), 1)},
                 "bearing_deg": round(az % 360, 1), "sigma_deg": round(sd, 1)}
                for sensor, (start, az, sd) in sorted(latest.items())]

    def _sources(self, th, now, est):
        out = []
        for i, m in sorted(self.members.items()):
            cs, label = m["callsign"], DEVICE.get(m["kit"], {}).get("label", m["kit"])
            who = f"{cs} ({label}{', you' if i == self.local_idx else ''})"
            fix = [f for f in th.fixes if f[1] == cs and now - f[0] <= FIX_FRESH_S]
            lob = [l for l in th.lobs if l[1] == cs and now - l[0] <= 10]
            pres = th.presence.get(cs)
            if fix:
                out.append(f"{who}: decoded the drone's position")
            elif lob:
                out.append(f"{who}: bearing {lob[-1][3]:.0f}°")
            elif pres and now - pres[0] <= 5:
                out.append(f"{who}: detected it, no direction")
        return out

    def _presence_only(self, th, now, me, heard_by, sources):
        mine = me["callsign"] in heard_by
        tr = trend(th.hist)[0] if mine else "unknown"
        acts = [{"kind": "alert", "text": "Get under cover.",
                 "detail": f"{('An ' if th.protocol[:1] in 'aeiou' else 'A ')}{th.protocol} on {th.band} is within range"
                           f"{' of your detector' if mine else ' of your squad'}, and nobody has a direction yet."},
                {"kind": "report", "text": f"Tell your team lead: drone link on {th.band}, direction unknown."},
                {"kind": "info", "text": "Keep Argus running. It will show a direction as soon as the "
                                        "squad's direction-finding gear gets a bearing."}]
        return {"id": f"argus-{th.id}", "band": th.band, "protocol": th.protocol, "position": None,
                "direction": "unknown", "distance_band": "unknown",
                "distance_text": "unknown (detection only)", "trend": tr,
                "trend_text": {"closer": "its signal is getting stronger", "away": "its signal is fading",
                               "steady": "its signal is steady"}.get(tr, "still checking"),
                "uncertainty_m": None, "how_located": "detection only, no direction",
                "method": "presence", "precision_note": "Wearable detectors only say a drone is near.",
                "sources": sources, "actions": acts}

    # ---- outputs ----------------------------------------------------------------
    def detections(self):
        """The field console's Detection shape (+y is south on its map)."""
        with self.lock:
            pic = self.picture
        dets = []
        for th in pic["threats"]:
            if th["position"] is None:
                continue
            e = th["ellipse"]
            dets.append({"id": th["id"], "kind": "drone", "status": "hostile", "title": "Possible drone",
                         "sub": th["protocol"], "bandLabel": th["band"], "conf": None,
                         "x": th["position"]["east_m"], "y": -th["position"]["north_m"],
                         "a": e["a"], "b": e["b"], "rot": e["rot"], "vx": 0, "vy": 0,
                         "reasons": [f"Located from {th['how_located']}.", th["precision_note"]]
                                    + [f"Heard by {s}." for s in th["sources"]],
                         "distanceBand": th["distance_band"], "distanceText": th["distance_text"],
                         "trend": th["trend"], "actions": th["actions"], "walk": None})
        return {"detections": dets, "presence_only": [t for t in pic["threats"] if t["position"] is None]}


def serve_http(layer: ArgusLayer, port: int):
    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            u = urlparse(self.path)
            if u.path == "/picture":
                with layer.lock:
                    body = layer.picture
            elif u.path == "/detections":
                body = layer.detections()
            elif u.path == "/ask":
                q = parse_qs(u.query).get("q", ["What should I do now?"])[0]
                with layer.lock:
                    pic = layer.picture
                body = assistant.answer(q, pic)
            else:
                self.send_response(404)
                self.end_headers()
                return
            out = json.dumps(body, indent=2, default=str).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        def log_message(self, *a):
            pass

    ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
