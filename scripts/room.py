"""Models the fridge, the sofa and the room around them, with baked ambient occlusion, into scene/fridge.bin and scene/room.bin.
Run: blender -b --factory-startup -P scripts/room.py
Units match scene/fridge.ts (x right, y up, z towards the viewer). The fridge door face is z = 0.
Scale: 1 unit is about 9.2 cm, taken from a 92 cm wide, 1.7 m tall fridge. Everything else is sized from that."""
import bpy, bmesh, math, random, os, json, zlib
import numpy as np
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; C = bpy.context.collection
TOP, SEAM, BOT, FLOOR, WALL = 2.7, -2.35, -14.4, -15.3, -8.6
OUT = []  # (name, material, verts, normals, uvs, tris)
TO3 = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))  # Blender z-up to y-up

def emit(me, mat, M=Matrix(), sharp=None):
    """Append a mesh, splitting vertices only where the normal breaks."""
    if sharp is not None: me.set_sharp_from_angle(angle=math.radians(sharp))
    me.calc_loop_triangles(); N = M.to_3x3().inverted().transposed(); uv = me.uv_layers.active
    flip = M.determinant() < 0; seen, vs, ns, uvs, tris = {}, [], [], [], []
    cn = [tuple(round(c, 3) for c in n.vector) for n in me.corner_normals]
    for t in me.loop_triangles:
        tri = []
        for l in t.loops:
            v = me.loops[l].vertex_index; k = (v, cn[l])
            if k not in seen:
                seen[k] = len(vs); vs.append(M @ me.vertices[v].co); ns.append((N @ Vector(cn[l])).normalized()); uvs.append(tuple(uv.data[l].uv) if uv else (0, 0))
            tri.append(seen[k])
        tris.append(tri[::-1] if flip else tri)
    OUT.append([mat, np.array(vs, 'f'), np.array(ns, 'f'), np.array(uvs, 'f'), np.array(tris, 'u4')])

def split_long(bm, step):
    for _ in range(7):
        e = [e for e in bm.edges if e.calc_length() > step]
        if not e: break
        bmesh.ops.subdivide_edges(bm, edges=e, cuts=1, use_grid_fill=True)

def box(mat, x0, x1, y0, y1, z0, z1, r=.1, seg=5, step=.8, groove=None):
    """Rounded box in viewer axes. groove = (face normal, inset, width, depth): a pressed line round that face."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = ((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0))
    bm.normal_update(); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=.5, affect='EDGES', clamp_overlap=True); bm.normal_update()
    if groove:
        n, inset, w, d = groove
        for depth, th in ((0, inset), (0, .001), (-d, w), (0, w * .8), (d, w)):
            f = max((f for f in bm.faces if f.normal.dot(Vector(n)) > .99), key=lambda f: f.calc_area())
            bmesh.ops.inset_individual(bm, faces=[f], thickness=th, depth=depth); bm.normal_update()
    split_long(bm, step); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    me = bpy.data.meshes.new('b'); bm.to_mesh(me); bm.free(); me.shade_smooth(); emit(me, mat, sharp=35)

def tube(mat, pts, rx, ry=None, closed=False, sides=10, up=Vector((1, 0, 0)), M=Matrix(), caps=True):
    ry = ry or rx; pts = [Vector(p) for p in pts]; n = len(pts); vs, fs = [], []
    for i, p in enumerate(pts):
        a, b = pts[(i - 1) % n if closed else max(0, i - 1)], pts[(i + 1) % n if closed else min(n - 1, i + 1)]
        t = (b - a).normalized(); s = (up - t * up.dot(t)).normalized(); q = t.cross(s)
        vs += [p + s * math.cos(k * math.tau / sides) * rx + q * math.sin(k * math.tau / sides) * ry for k in range(sides)]
    for i in range(n if closed else n - 1):
        for k in range(sides): a, b = i * sides, (i + 1) % n * sides; fs.append((a + k, a + (k + 1) % sides, b + (k + 1) % sides, b + k))
    if not closed and caps: fs += [tuple(range(sides))[::-1], tuple(range((n - 1) * sides, n * sides))]
    me = bpy.data.meshes.new('t'); me.from_pydata(vs, [], fs); me.shade_smooth(); emit(me, mat, M, sharp=50)

def lathe(mat, prof, cx, cy, cz, seg=40, front=False, rib=(0, 0)):
    """Spin a (radius, height) profile about y, or about z when it should face the room."""
    vs, fs = [], []; ring = list(prof) + [(0, prof[-1][1]), (0, prof[0][1])]
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) < 0: prof = prof[::-1]  # face outwards
    for r, y in prof:
        for k in range(seg):
            a = k * math.tau / seg; q = r * (1 + rib[0] * math.cos(a * rib[1])); vs.append((cx + q * math.cos(a), cy - q * math.sin(a), cz + y) if front else (cx + q * math.cos(a), cy + y, cz + q * math.sin(a)))
    for i in range(len(prof) - 1):
        for k in range(seg): a, b = i * seg, (i + 1) * seg; fs.append((a + k, b + k, b + (k + 1) % seg, a + (k + 1) % seg))
    me = bpy.data.meshes.new('l'); me.from_pydata(vs, [], fs); me.shade_smooth(); emit(me, mat, sharp=40)

# ---------- fridge ----------
FR = (0, 0, 1)
box('door', -5, 5, SEAM + .06, TOP, -1.05, 0, .32, 8, .5, (FR, .1, .035, .035))
box('door', -5, 5, BOT, SEAM - .06, -1.05, 0, .32, 8, .5, (FR, .1, .035, .035))
for a, b in ((SEAM + .22, TOP - .16), (BOT + .16, SEAM - .22)):  # magnetic gasket, ribbed
    box('rubber', -4.8, 4.8, a, b, -1.16, -1.0, .03, 2); box('rubber', -4.72, 4.72, a + .06, b - .06, -1.3, -1.14, .03, 2)
box('shell', -4.94, 4.94, -14.55, TOP + .06, -8.2, -1.28, .2, 5, .6, ((1, 0, 0), .42, .06, .06))
box('shell', -5.04, 5.04, TOP + .05, TOP + .36, -8.25, -.12, .13, 5, .6)
for y0, l in ((-.1, 3.5), (-6.2, 6.0)):  # pull handles: a bowed bar on two feet
    h = l / 2; P = [(4.5, y0 + t * h, .1 + .52 * (1 - abs(t) ** 5)) for t in np.linspace(-1, 1, 41)]
    tube('chrome', P, .15, .075, sides=16)
    for s in (-1, 1): box('chrome', 4.29, 4.71, y0 + s * h - .3, y0 + s * h + .3, -.01, .12, .055, 4, 9); box('chrome', 4.38, 4.62, y0 + s * h - .17, y0 + s * h + .17, .1, .2, .05, 4, 9)
for y in (SEAM, TOP + .02, BOT - .06):  # hinges, on the side away from the handles
    box('chrome', -4.95, -4.2, y - .055, y + .055, -.85, -.2, .03, 3, 9)
box('chrome', -.95, .95, -14.02, -13.7, -.01, .07, .05, 4, 9)
for i, m in enumerate(('orange', 'butter', 'pink')): box(m, -.72 + i * .5, -.3 + i * .5, -13.93, -13.79, .05, .1, .03, 3, 9)
box('dark', -4.7, 4.7, -15.12, -14.5, -7.8, -1.0, .05, 2, .8)
for i in range(5): box('shell', -4.55, 4.55, -15.06 + i * .115, -14.99 + i * .115, -1.02, -.84, .02, 2, .8)
for x in (-4.72, 4.72): box('shell', x - .16, x + .16, -15.12, -14.46, -1.1, -.8, .04, 3, .8)
for x in (-4.1, 4.1):
    for z in (-1.5, -7.4): lathe('dark', [(0, .3), (.2, .3), (.2, .1), (.34, .08), (.36, 0), (0, 0)], x, FLOOR, z, 24)

# on top of it: a bread bin and a trailing plant
Y = TOP + .36
box('butter', -3.6, -.2, Y + .06, Y + 1.72, -4.4, -2.0, .5, 8, .5); box('chrome', -3.45, -.35, Y, Y + .1, -4.3, -2.1, .04, 2, 9)
box('butter', -3.45, -.35, Y + .5, Y + .56, -2.03, -1.95, .02, 2, 9); tube('chrome', [(-1.9 + .42 * t, Y + 1.02, -2.02 + .2 * (1 - t ** 4)) for t in np.linspace(-1, 1, 17)], .05, .05, up=Vector((0, 1, 0)))
lathe('pink', [(0, 0), (.62, 0), (.68, .05), (.86, 1.02), (.98, 1.04), (1.0, 1.3), (.9, 1.32), (.86, 1.12), (0, 1.1)], 2.7, Y, -2.5, 48)
def leaf(base, d, size, up=Vector((0, 1, 0))):
    """A heart-shaped pothos leaf, folded along its rib and drooping at the tip."""
    d = d.normalized(); s = d.cross(up).normalized(); n = s.cross(d); vs, fs = [], []; R = 9
    for i in range(R):
        t = i / (R - 1); w = .62 * math.sin(math.pi * min(1, t * .94 + .06) ** .62) * (1 - t * .15)
        for j in range(-2, 3): vs.append(base + (d * (t - (.12 * abs(j) / 2 if i == 0 else 0)) + s * w * j / 2 + n * (abs(j) * .06 - t * t * .32)) * size)
    for i in range(R - 1):
        for j in range(4): a = i * 5 + j; fs.append((a, a + 1, a + 6, a + 5))
    me = bpy.data.meshes.new('f'); me.from_pydata(vs, [], fs); me.shade_smooth(); emit(me, 'leaf')
R = random.Random(11); pot = Vector((2.7, Y + 1.2, -2.5))
for i in range(26):
    a = i * 2.4; el = .15 + 1.15 * (i / 26); d = Vector((math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el))); b = pot + Vector((d.x * .5, 0, d.z * .5)); e = b + d * R.uniform(.45, .95)
    tube('leaf', [b, b.lerp(e, .5) + Vector((0, .08, 0)), e], .022, sides=5, up=Vector((.3, .1, .9))); leaf(e, d + Vector((0, -.35, 0)), R.uniform(.62, .95))
def vine(pts, k):
    c = [Vector(p) for p in pts]; P = []
    for i in range(len(c) - 1):
        p0, p1, p2, p3 = c[max(0, i - 1)], c[i], c[i + 1], c[min(len(c) - 1, i + 2)]
        for t in np.linspace(0, 1, 8, endpoint=False): P.append(.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    P.append(c[-1]); tube('leaf', P, .028, sides=5, up=Vector((.3, .1, .9)))
    for i in range(6, len(P), 3): s = 1 if i % 2 else -1; leaf(P[i], Vector((.55, -.75, .5 * s)), R.uniform(.5, .74) * (1 - .3 * i / len(P)), Vector((1, .3, .2)))
vine([(3.3, Y + 1.25, -2.5), (4.3, Y + 1.3, -2.4), (5.2, Y + .5, -2.4), (5.25, Y - 1, -2.6), (5.18, Y - 2.6, -2.3), (5.2, Y - 4.4, -2.7), (5.16, Y - 5.8, -2.5)], 0)
vine([(3.2, Y + 1.25, -3), (4.4, Y + 1.2, -3.6), (5.25, Y + .3, -3.8), (5.2, Y - 1.2, -4.1), (5.16, Y - 2.9, -3.8)], 1)

# ---------- sofa: every cushion is a pressurised cloth ----------
def puff(sx, sy, sz, seed, pressure, tufts=(), axis=2, step=.036, frames=32, rim=None, uva=0):
    dims = (sx, sy, sz); n = [max(2, round(s / step)) for s in dims]; idx, verts, faces = {}, [], []
    def V(*p):
        if p not in idx: idx[p] = len(verts); verts.append([dims[a] * (p[a] / n[a] - .5) for a in range(3)])
        return idx[p]
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for i in range(n[b]):
            for j in range(n[c]):
                for side in (0, n[a]):
                    q = []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)): p = [0, 0, 0]; p[a], p[b], p[c] = side, i + di, j + dj; q.append(V(*p))
                    faces.append(q if side else q[::-1])
    me = bpy.data.meshes.new('p'); me.from_pydata(verts, [], faces); uv = me.uv_layers.new(name='UVMap')
    for f in me.polygons:  # ribs run across `uva`, except on the ends, where that would leave them blank
        end = abs(f.normal[uva]) > .9; u = (0 if uva else 1) if end else uva
        for l in f.loop_indices: v = me.vertices[me.loops[l].vertex_index].co; uv.data[l].uv = (v[u], v[(u + 1) % 3] + v[(u + 2) % 3])
    ring = []
    if rim:  # vertices along the seam, for the piping
        a, side = rim; b, c = [k for k in range(3) if k != a]; w = n[a] if side else 0
        def at(i, j): p = [0, 0, 0]; p[a], p[b], p[c] = w, i, j; return idx[tuple(p)]
        ring = [at(i, 0) for i in range(n[b])] + [at(n[b], j) for j in range(n[c])] + [at(i, n[c]) for i in range(n[b], 0, -1)] + [at(0, j) for j in range(n[c], 0, -1)]
    o = bpy.data.objects.new('p', me); C.objects.link(o); off = Vector((seed * 7.3, seed * 3.1, 0))
    for v in me.vertices: v.co += noise.noise_vector(v.co * 5 + off) * .012
    if tufts:
        vg = o.vertex_groups.new(name='pin'); others = [k for k in range(3) if k != axis]
        for t in tufts:
            for side in (1, -1):
                near = sorted((v for v in me.vertices if v.co[axis] * side > dims[axis] * .4), key=lambda v: (v.co[others[0]] - t[0]) ** 2 + (v.co[others[1]] - t[1]) ** 2)[:4]
                for v in near: v.co[axis] *= .5; vg.add([v.index], 1, 'REPLACE')
    cm = o.modifiers.new('c', 'CLOTH'); st = cm.settings; st.quality = 8; st.mass = .3; st.tension_stiffness = st.compression_stiffness = 18; st.shear_stiffness = 6; st.bending_stiffness = .25; st.air_damping = 4
    st.use_pressure = True; st.uniform_pressure_force = pressure; st.effector_weights.gravity = 0
    if tufts: st.vertex_group_mass = 'pin'
    cm.point_cache.frame_start = 1; cm.point_cache.frame_end = frames
    for f in range(1, frames + 1): S.frame_set(f); o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    dg = bpy.context.evaluated_depsgraph_get(); raw = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    cord = [raw.vertices[i].co.copy() for i in ring]; m = len(cord)
    cord = [(cord[i - 1] + cord[i] * 2 + cord[(i + 1) % m]) / 4 * 1.004 for i in range(m)]
    bpy.data.objects.remove(o); o = bpy.data.objects.new('q', raw); C.objects.link(o); o.modifiers.new('s', 'SUBSURF').levels = 0
    dg = bpy.context.evaluated_depsgraph_get(); out = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); bpy.data.objects.remove(o); out.shade_smooth()
    print('cushion', seed, len(out.vertices), [round(max(v.co[k] for v in out.vertices) - min(v.co[k] for v in out.vertices), 2) for k in range(3)]); return out, cord
K = 10.9; MOD = .95; X = 7.3; ARM = .34
def pose(x, y, z, rx=0, ry=0, rz=0, fx=1): return Matrix.Translation((X, FLOOR, WALL + .6)) @ Matrix.Scale(K, 4) @ TO3 @ Matrix.Translation((x, y, z - .08)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Diagonal((fx, 1, 1, 1))
def lay(p, mat, M, up=(0, 0, 1), cord=.0085):
    me, ring = p; emit(me, mat, M)
    if ring: tube(mat + 'Trim', ring, cord, closed=True, sides=7, up=Vector((.13, .21, .97)), M=M)
seats = [puff(.93, .88, .27, i + 1, 6, [(-.2, .06), (.2, .06)], 2, rim=(2, 1)) for i in range(2)]
backs = [puff(.93, .27, .66, i + 11, 6, [(-.2, .03), (.2, .03)], 1, rim=(1, 0)) for i in range(2)]
arm = puff(ARM, 1.2, .5, 31, 6, [], 0, rim=(1, 0), uva=1); pil = [puff(.44, .44, .05, i + 41, 26, step=.024) for i in range(2)]
sit = seats[1][0]
for me_pts in (sit.vertices,):  # the dent he is sitting in
    for v in me_pts:
        if v.co.z > 0: v.co.z -= .06 * math.exp(-((v.co.x - .02) ** 2 + (v.co.y + .2) ** 2) / .045)
sit.update()
for i in range(3):
    x = ARM + MOD * (i + .5)
    lay(seats[(i + 1) % 2], 'cloth', pose(x, -.66, .345, fx=-1 if i == 2 else 1)); lay(backs[i % 2], 'cloth', pose(x, -.13, .72, rx=math.radians(-9), fx=-1 if i > 1 else 1))
L = MOD * 3 + ARM * 2
lay(arm, 'cloth', pose(ARM / 2 - .01, -.56, .40)); lay(arm, 'cloth', pose(L - ARM / 2 + .01, -.56, .40))
Q = lambda x0, x1, y0, y1, z0, z1, m, r: box(m, X + x0 * K, X + x1 * K, FLOOR + z0 * K, FLOOR + z1 * K, WALL + .6 - y1 * K, WALL + .6 - y0 * K, r * K, 4, .9)
Q(.02, L - .02, -1.07, -.02, .045, .125, 'base', .03); Q(.05, L - .05, -.12, .0, .07, .42, 'base', .03); Q(ARM + .03, L - ARM - .03, -.12, .0, .3, .76, 'base', .03)
for x in (.12, ARM + MOD, ARM + 2 * MOD, L - .12):
    for y in (-.98, -.12): lathe('wood', [(0, .55), (.42, .55), (.3, 0), (0, 0)], X + x * K, FLOOR, WALL + .6 - y * K, 24)
lay(pil[0], 'sage', pose(ARM + .16, -.40, .69, rx=math.radians(66), rz=math.radians(14))); lay(pil[1], 'butterCloth', pose(ARM + MOD * 1.1, -.40, .68, rx=math.radians(64), ry=math.radians(4), rz=math.radians(-12))); lay(pil[0], 'pinkCloth', pose(ARM + MOD * 2.82, -.4, .69, rx=math.radians(66), rz=math.radians(-14)))

# ---------- the rest of the furniture ----------
F = FLOOR
def about(k, at, fn, *a):
    """Build something at a handy size, then scale it about a point."""
    n = len(OUT); out = fn(*a); at = np.array(at, 'f')
    for o in OUT[n:]: o[1] = (o[1] - at) * k + at
    return out
def shift(n, dx):
    for o in OUT[n:]: o[1] = o[1] + np.array((dx, 0, 0), 'f')
def legs(mat, xs, zs, h, r0=.16, r1=.3):
    for x in xs:
        for z in zs: lathe(mat, [(0, h), (r1, h), (r0, 0), (0, 0)], x, F, z, 20)
MUSIC = len(OUT)
# record console, with two decks and a mixer on it
x0, x1, y0, y1, z0, z1 = -23, -9.4, F + 1.7, F + 6.7, -8.2, -2.9; mid = -16.6
box('oak', x0, x1, y1 - .3, y1, z0, z1, .08, 3); box('oak', x0, x1, y0, y0 + .3, z0, z1, .08, 3); box('oak', x0, x0 + .3, y0 + .1, y1 - .1, z0, z1, .06, 2); box('oak', x1 - .3, x1, y0 + .1, y1 - .1, z0, z1, .06, 2)
box('oak', mid - .13, mid + .13, y0 + .1, y1 - .1, z0, z1 - .1, .04, 2); box('oakDark', x0 + .1, x1 - .1, y0 + .1, y1 - .1, z0, z0 + .2, .02, 1)
n = 17; w = (mid - .13 - x0 - .3) / n
for i in range(n): tube('oak', [(x0 + .3 + w * (i + .5), y0 + .32, z1 - .32), (x0 + .3 + w * (i + .5), y1 - .32, z1 - .32)], w * .5, .16, sides=10)
lathe('chrome', [(0, .16), (.2, .14), (.2, .04), (.1, 0), (.1, -.1)], mid - .75, (y0 + y1) / 2, z1 - .14, 20, front=True)
x = mid + .3; rr = random.Random(4); cs = ['orange', 'butter', 'pink', 'sky', 'lilac', 'cream', 'sageHard', 'dark']; last = None
while x < x1 - 1.9:
    w = rr.uniform(.13, .2); c = rr.choice([k for k in cs if k != last]); last = c; h = 3.42 + rr.uniform(-.06, .06); box(c, x, x + w * .9, y0 + .3, y0 + .3 + h, z0 + .7, z1 - .55 - rr.uniform(0, .22), .02, 1, 9); x += w
box('orange', x1 - 1.72, x1 - .42, y0 + .3, y0 + 1.75, z1 - 2.6, z1 - .8, .1, 3)
legs('wood', (x0 + .8, x1 - .8), (z0 + .7, z1 - .7), 1.75)
def deck(cx, lab):
    z = -5.4; y = y1; box('cream', cx - 2.05, cx + 2.05, y + .12, y + .62, z - 1.75, z + 1.75, .1, 4)
    for a in (-1.6, 1.6):
        for b in (-1.3, 1.3): lathe('dark', [(0, .16), (.2, .16), (.24, 0), (0, 0)], cx + a, y, z + b, 16)
    lathe('chrome', [(0, .74), (1.5, .74), (1.52, .7), (1.52, .6), (0, .6)], cx - .35, y, z, 72, rib=(.004, 36)); lathe('dark', [(.45, .8), (1.42, .79), (1.45, .76), (1.44, .73)], cx - .35, y, z, 72); lathe(lab, [(0, .815), (.46, .81), (.47, .78)], cx - .35, y, z, 32); lathe('chrome', [(0, .92), (.04, .92), (.05, .8)], cx - .35, y, z, 10)
    lathe('chrome', [(0, .98), (.17, .96), (.2, .62), (.32, .6)], cx + 1.55, y, z - 1.05, 24); tube('chrome', [(cx + 1.55, y + .95, z - 1.45), (cx + 1.55, y + .98, z - .8), (cx + 1.5, y + .95, z + .2), (cx + 1.1, y + .87, z + .8), (cx + .85, y + .84, z + 1.0)], .05, up=Vector((0, 1, 0))); box('dark', cx + .66, cx + .92, y + .8, y + .92, z + .86, z + 1.2, .03, 2)
    box('dark', cx + 1.4, cx + 1.68, y + .6, y + .7, z + .3, z + 1.4, .02, 1); box('chrome', cx + 1.36, cx + 1.72, y + .64, y + .76, z + .75, z + .95, .03, 2)
about(1.17, (-20.3, y1, -5.4), deck, -20.3, 'orange'); about(1.17, (-12.3, y1, -5.4), deck, -12.3, 'pink')
box('dark', -17.65, -14.95, y1 + .05, y1 + .78, -7.05, -3.7, .08, 3)
for i in range(3):
    for j in range(4): lathe(('orange', 'butter', 'cream', 'sageHard')[j], [(0, .2), (.12, .19), (.15, 0)], -17.05 + i * .75, y1 + .76, -6.6 + j * .5, 14)
    box('chrome', -17.1 + i * .75, -16.99 + i * .75, y1 + .76, y1 + .8, -4.75, -3.95, .01, 1); box('cream', -17.2 + i * .75, -16.9 + i * .75, y1 + .78, y1 + .93, -4.5 + i * .16, -4.3 + i * .16, .03, 2)
# a shelf above it: speakers, books, a small plant
sy = 1.1; box('oak', -22.6, -9.8, sy - .35, sy, WALL, -5.1, .08, 3)
for a in (-21.4, -11): box('chrome', a - .1, a + .1, sy - 1.5, sy - .3, WALL, WALL + .12, .03, 2); tube('chrome', [(a, sy - 1.4, WALL + .1), (a, sy - .4, -5.9)], .08)
for cx in (-20.7, -11.7):
    box('cream', cx - 1.4, cx + 1.4, sy, sy + 4.6, -8.3, -5.4, .16, 4)
    lathe('dark', [(1.13, -.4), (1.13, .06), (1.02, .1), (.95, .04), (.62, -.16), (.4, -.12), (0, .02)], cx, sy + 1.55, -5.4, 48, front=True); lathe('chrome', [(1.2, -.02), (1.2, .04), (1.1, .05)], cx, sy + 1.55, -5.4, 48, front=True)
    lathe('dark', [(.52, -.4), (.52, .06), (.42, .04), (.2, .1), (0, .12)], cx, sy + 3.6, -5.4, 32, front=True)
x = -18.7
for c, w, h in (('orange', .5, 2.9), ('cream', .36, 2.6), ('sageHard', .62, 3.1), ('butter', .4, 2.7), ('lilac', .5, 2.95), ('pink', .34, 2.5), ('sky', .56, 2.85)): box(c, x, x + w, sy, sy + h, -7.9, -5.9, .05, 2, 9); box('paper', x + .05, x + w - .05, sy + .06, sy + h - .05, -7.95, -5.97, .01, 1, 9); x += w + .02
lathe('orange', [(0, 0), (.5, 0), (.72, 1.0), (.66, 1.02), (.62, .85), (0, .85)], -14.2, sy, -6.6, 36); R = random.Random(5); pot = Vector((-14.2, sy + .85, -6.6))
for i in range(15): a = i * 2.4; el = .35 + .9 * i / 15; d = Vector((math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el))); e = pot + d * R.uniform(.5, .95); tube('leaf', [pot, e], .025, sides=5, up=Vector((.3, .1, .9))); leaf(e, d + Vector((0, -.2, 0)), R.uniform(.55, .8))
shift(MUSIC, 86)
# floor lamp
lx, lz = 49.6, -5.4; lathe('chrome', [(0, .3), (.3, .28), (1.35, .2), (1.42, .1), (1.42, 0), (0, 0)], lx, F, lz, 48); tube('chrome', [(lx, F + .2, lz), (lx, F + 14.4, lz)], .1, sides=12); lathe('shade', [(1.25, 15.4), (2.12, 12.6), (2.08, 12.55), (1.21, 15.35)], lx, F, lz, 144, rib=(.02, 36)); lathe('chrome', [(0, 15.75), (.14, 15.7), (.14, 15.5), (0, 15.45)], lx, F, lz, 14)
# rug
box('rug', 10.5, 44, F, F + .16, -1.5, 16.5, .07, 2, 1.4)
for i in range(60):
    for a, b in ((10.55, -1), (43.95, 1)): zz = -1.3 + i * .298; tube('cream', [(a, F + .1, zz), (a + b * .7, F + .05, zz + .05)], .06, .04, sides=5, up=Vector((0, 1, 0)))
TABLE = len(OUT)
# coffee table: a cat-height slab with a shelf
ty = F + 4.3; box('oak', 25.4, 39.6, ty - .45, ty, 8.4, 14.6, .2, 4); box('oak', 26.3, 38.7, F + 1.5, F + 1.75, 9.2, 13.8, .08, 2); legs('wood', (26.6, 38.4), (9.5, 13.5), 3.9, .2, .34)
y = ty
for c, w, d, h, a in (('sageHard', 3.3, 2.5, .34, 0), ('orange', 3.0, 2.3, .28, .16), ('cream', 2.6, 2.05, .4, -.12)): box(c, 28.6 - w / 2 + a, 28.6 + w / 2 + a, y, y + h, 11.4 - d / 2, 11.4 + d / 2, .05, 2, 9); y += h
# his camera, on the books
def camera(cy): box('dark', 27.55, 29.65, cy, cy + 1.2, 10.95, 11.75, .12, 4); box('chrome', 27.6, 29.6, cy + 1.08, cy + 1.36, 11.0, 11.7, .08, 3); box('chrome', 28.3, 28.95, cy + 1.3, cy + 1.62, 11.0, 11.68, .08, 3); lathe('dark', [(.56, 0), (.56, .55), (.5, .6), (.42, .52), (.3, .4)], 28.62, cy + .6, 11.7, 32, front=True); lathe('sky', [(.36, .4), (.2, .47), (0, .5)], 28.62, cy + .6, 11.7, 24, front=True); lathe('chrome', [(0, .16), (.16, .15), (.17, 0)], 29.25, cy + 1.35, 11.35, 16); lathe('orange', [(0, .12), (.09, .11), (.1, 0)], 27.95, cy + 1.35, 11.35, 12)
about(.72, (28.6, y, 11.35), camera, y)
def mug(mat, x, z, y): lathe(mat, [(0, 0), (.5, 0), (.58, .1), (.6, 1.1), (.55, 1.14), (.5, 1.08), (.48, .85), (0, .85)], x, y, z, 36); tube(mat, [(x + .56 + .42 * math.sin(t), y + .6 + .34 * math.cos(t), z) for t in np.linspace(.1, math.pi - .1, 12)], .09, sides=8, up=Vector((0, 0, 1)))
about(.75, (33.4, ty, 12.6), mug, 'pink', 33.4, 12.6, ty)
def fruit():
    lathe('butter', [(0, 0), (1.5, 0), (1.62, .1), (1.95, .5), (1.88, .54), (1.5, .2), (0, .16)], 36.3, ty, 11.2, 48)
    for i, (a, b) in enumerate(((-.6, .2), (.55, .45), (0, -.6), (.1, .15))): bpy_y = .75 if i < 3 else 1.5; lathe('orangeHard', [(.62 * math.sin(t), -.62 * math.cos(t)) for t in np.linspace(0, math.pi, 14)], 36.3 + a, ty + bpy_y, 11.2 + b, 24)
about(.74, (36.3, ty, 11.2), fruit)
for i, c in enumerate(('lilac', 'cream', 'orange')): box(c, 30.4 + i * .1, 34.4 - i * .15, F + 1.75 + i * .2, F + 1.94 + i * .2, 10.2, 13.2 - i * .1, .03, 2, 9)
shift(TABLE, 3.4)
# pouf
lathe('pouf', [(0, 0), (2.9, 0), (3.3, .35), (3.55, 1.6), (3.35, 2.9), (2.7, 3.45), (1.2, 3.5), (.35, 3.36), (0, 3.3)], 48.6, F + .1, 7.6, 168, rib=(.022, 28)); lathe('orange', [(0, .16), (.24, .1), (.3, 0)], 48.6, F + 3.42, 7.6, 20)
# picture frames over the sofa; main.js hangs the photos in them
for cx, m in ((16.5, 'sageHard'), (26.5, 'butter'), (36.5, 'pink')):
    for a, b, c, d in ((-3.55, 3.55, 4.35, 4.7), (-3.55, 3.55, -4.7, -4.35), (-3.55, -3.2, -4.6, 4.6), (3.2, 3.55, -4.6, 4.6)): box(m, cx + a, cx + b, 5.2 + c, 5.2 + d, WALL, WALL + .42, .05, 2)
    box('cream', cx - 3.3, cx + 3.3, .75, 9.65, WALL, WALL + .14, .02, 1)

# kitchen counter, left of the fridge: 1.3 m wide, 90 cm high
kx0, kx1, ky = -19.6, -5.7, F + 9.8
box('cream', kx0, kx1, F + 1.0, ky - .4, -8.3, -1.6, .08, 3); box('dark', kx0 + .1, kx1 - .1, F, F + 1.05, -8.2, -2.2, .04, 1); box('oak', kx0 - .12, kx1 + .12, ky - .42, ky, -8.5, -1.25, .1, 4)
kw = (kx1 - kx0) / 3
for i in range(3):
    a, b = kx0 + kw * i + .1, kx0 + kw * (i + 1) - .1
    rows = ((F + 1.15, F + 6.6), (F + 6.8, ky - .6)) if i != 1 else ((F + 1.15, F + 3.7), (F + 3.9, F + 6.6), (F + 6.8, ky - .6))
    for c, d in rows:
        box('sageHard', a, b, c, d, -1.66, -1.4, .07, 3, .8, (FR, .38, .05, .05)); h = d - .75 if d - c > 5 else (c + d) / 2
        tube('chrome', [((a + b) / 2 + .55 * t, h, -1.42 + .24 * (1 - t ** 6)) for t in np.linspace(-1, 1, 15)], .06, up=Vector((0, 1, 0)))
lathe('orange', [(0, 0), (.95, 0), (1.0, .1), (.92, 1.2), (.6, 1.75), (.5, 1.8), (0, 1.84)], -9.2, ky, -4.6, 48); lathe('dark', [(0, .3), (.14, .26), (.16, .1), (.1, 0)], -9.2, ky + 1.82, -4.6, 16)  # kettle
tube('orange', [(-10.0, ky + .7, -4.6), (-10.5, ky + 1.0, -4.6), (-10.75, ky + 1.5, -4.6)], .16, sides=10, up=Vector((0, 0, 1))); tube('dark', [(-9.2 + .85 * math.cos(t), ky + 1.4 + 1.15 * math.sin(t), -4.6) for t in np.linspace(.25, math.pi - .25, 16)], .09, sides=8, up=Vector((0, 0, 1)))
box('pink', -14.6, -11.6, ky + .1, ky + 2.0, -5.6, -3.7, .35, 6); box('dark', -14.2, -12.0, ky + 1.96, ky + 2.03, -5.15, -4.85, .02, 1); box('dark', -14.2, -12.0, ky + 1.96, ky + 2.03, -4.45, -4.15, .02, 1); box('chrome', -14.75, -14.5, ky + 1.1, ky + 1.35, -4.9, -4.4, .05, 2)  # toaster
lathe('butter', [(0, 0), (.62, 0), (.7, 1.5), (.62, 1.5), (.56, .2), (0, .2)], -17.6, ky, -5.6, 32)
for i, (a, h, m) in enumerate(((.18, 2.9, 'oak'), (2.1, 3.1, 'orange'), (3.9, 2.8, 'oak'), (5.2, 3.2, 'sageHard'))): d = Vector((math.cos(a) * .4, h, math.sin(a) * .4)); o = Vector((-17.6, ky + .3, -5.6)); tube(m, [o, o + d], .07, sides=8); lathe(m, [(0, .42), (.2, .3), (.24, 0), (.1, -.3), (0, -.3)], *(o + d), 14)
box('oak', -19.2, -7.0, 1.1 - .32, 1.1, WALL, -5.9, .08, 3)
for a in (-17.8, -8.4): box('chrome', a - .1, a + .1, -.3, .8, WALL, WALL + .12, .03, 2); tube('chrome', [(a, -.2, WALL + .1), (a, .75, -6.5)], .07)
for i, c in enumerate(('orange', 'butter', 'sky', 'pink')): about(.78, (-18.2 + i * 1.45, 1.1, -7), mug, c, -18.2 + i * 1.45, -7, 1.1)
for i in range(5): lathe('cream' if i % 2 else 'pink', [(0, 0), (.7, 0), (1.25, .16), (1.22, .2), (.7, .08), (0, .08)], -11.2, 1.1 + i * .15, -7.1, 40)
for i, (c, h) in enumerate((('butter', 1.9), ('sageHard', 1.5), ('orange', 1.15))): lathe(c, [(0, 0), (.5, 0), (.54, .06), (.54, h - .06), (.5, h), (0, h)], -9.2 + i * 1.15 - .1, 1.1, -7.1, 32); lathe('oak', [(0, .26), (.44, .24), (.46, 0)], -9.2 + i * 1.15 - .1, 1.1 + h, -7.1, 24)

# Charlie's things: two bowls by the fridge, a tree to climb, yarn, a mouse
box('sky', -11.6, -6.2, F + .02, F + .1, .2, 3.0, .03, 2, 9)
for x, c, m in ((-10.2, 'orange', 'oakDark'), (-7.6, 'pink', 'sky')): lathe(c, [(0, 0), (.95, 0), (.98, .05), (.78, .62), (.68, .62), (.6, .42), (0, .4)], x, F + .1, 1.6, 40); lathe(m, [(0, .5), (.62, .47), (.63, .4)], x, F + .1, 1.6, 32)
def post(x, z, y0, y1, r=.42): n = int((y1 - y0) / .09); lathe('rope', [(r * (1 + .07 * math.sin(i * math.pi / 2)), y0 - F + (y1 - y0) * i / n) for i in range(n + 1)], x, F, z, 20)
T = 56.4; Z = -4.2
box('plush', T - 3.3, T + 3.3, F, F + .5, Z - 2.7, Z + 2.7, .18, 4)
post(T - 2.2, Z - 1.4, F + .5, F + 13.6); post(T + 2.2, Z - 1.4, F + .5, F + 9.4); post(T + 2.2, Z + 1.5, F + .5, F + 4.6)
for a, b, c, d, y in ((-.2, 3.2, -2.4, 2.4, 4.5), (-.4, 3.2, -2.6, 1.0, 9.3)): box('plush', T + a, T + b, F + y, F + y + .45, Z + c, Z + d, .18, 4)
box('plush', T - 3.2, T - .5, F + 5.6, F + 9.0, Z - 2.5, Z + 1.4, .3, 5); lathe('dark', [(0, .02), (.92, .02), (.92, -.05)], T - 1.85, F + 7.2, Z + 1.42, 40, front=True); tube('plushTrim', [(T - 1.85 + .95 * math.cos(t), F + 7.2 + .95 * math.sin(t), Z + 1.43) for t in np.linspace(0, math.tau, 40, endpoint=False)], .13, closed=True, sides=10, up=Vector((0, 0, 1)))
lathe('plush', [(0, 0), (1.6, 0), (2.0, .25), (2.15, .75), (2.0, 1.0), (1.8, .8), (1.5, .45), (0, .4)], T - 1.9, F + 13.4, Z - 1.1, 48)  # the crow's nest
tube('cream', [(T + 1.2, F + 9.3, Z + .7), (T + 1.2, F + 7.4, Z + .7)], .035, sides=5); lathe('orange', [(.42 * math.sin(t), -.42 * math.cos(t)) for t in np.linspace(0, math.pi, 14)], T + 1.2, F + 7.0, Z + .7, 24)
def yarn(mat, x, z, r):
    lathe(mat, [(r * .95 * math.sin(t), -r * .95 * math.cos(t)) for t in np.linspace(0, math.pi, 14)], x, F + .16 + r, z, 24); q = random.Random(3)
    for i in range(16):
        n = Vector((q.gauss(0, 1), q.gauss(0, 1), q.gauss(0, 1))).normalized(); u = n.orthogonal().normalized(); w = n.cross(u); o = q.uniform(-.35, .35); c = Vector((x, F + .16 + r, z)) + n * r * o; rr2 = r * math.sqrt(1 - o * o); tube(mat, [c + (u * math.cos(t) + w * math.sin(t)) * rr2 for t in np.linspace(0, math.tau, 28, endpoint=False)], .055, closed=True, sides=5, up=n)
yarn('pink', 24.4, 11.2, .75); tube('pink', [(24.9, F + .22, 11.6), (25.8, F + .2, 12.6), (24.4, F + .2, 13.6), (22.6, F + .2, 13.0), (21.4, F + .2, 14.0)], .055, sides=6, up=Vector((0, 1, 0)))
def mouse(x, z): lathe('lilac', [(0, 0), (.3, .08), (.42, .4), (.34, .9), (.1, 1.25), (0, 1.28)], x, F + .4, z, 20, front=True); [lathe('pink', [(0, .05), (.17, .03), (.18, -.03), (0, -.05)], x + s * .24, F + .8, z + .8, 14, front=True) for s in (-1, 1)]; tube('pink', [(x, F + .35, z), (x + .3, F + .2, z - .5), (x + .1, F + .1, z - 1.1)], .05, sides=6)
mouse(60.4, .6)

# a big floor plant at the far end
lathe('orange', [(0, 0), (1.5, 0), (1.6, .1), (2.0, 3.0), (2.15, 3.05), (2.15, 3.5), (1.95, 3.5), (1.85, 3.0), (0, 2.95)], 81.2, F, -4.6, 48); R = random.Random(8); o = Vector((81.2, F + 2.9, -4.6))
for i in range(15): a = i * 2.4; h = R.uniform(4.5, 10.5); s = R.uniform(1.4, 3.4); e = o + Vector((math.cos(a) * s, h, math.sin(a) * s * .7)); tube('leaf', [o + (e - o) * t + Vector((0, 1.2 * math.sin(t * math.pi) * .6, 0)) for t in np.linspace(0, 1, 8)], .09, sides=6, up=Vector((.3, .1, .9))); leaf(e, Vector((math.cos(a), -.25, math.sin(a) * .7 + .35)), R.uniform(2.3, 3.3))

# ---------- the room itself, to catch contact shadow ----------
def sheet(mat, f, a, b, na, nb):
    vs = [f(a[0] + (a[1] - a[0]) * i / na, b[0] + (b[1] - b[0]) * j / nb) for j in range(nb + 1) for i in range(na + 1)]
    fs = [(j * (na + 1) + i, j * (na + 1) + i + 1, (j + 1) * (na + 1) + i + 1, (j + 1) * (na + 1) + i) for j in range(nb) for i in range(na)]
    me = bpy.data.meshes.new('s'); me.from_pydata(vs, [], fs); me.shade_smooth(); emit(me, mat)
sheet('floor', lambda x, z: (x, F, -z), (-36, 100), (-24, -WALL), 226, 54); sheet('wall', lambda x, y: (x, y, WALL), (-36, 100), (F, 20), 226, 58)
box('skirt', -90, 110, F, F + 1.15, WALL, WALL + .22, .07, 3, 1.2)

# ---------- ambient occlusion ----------
allv, allt, n = [], [], 0
for m, v, _, _, t in OUT: allv.append(v); allt.append(t + n); n += len(v)
tree = BVHTree.FromPolygons([tuple(map(float, v)) for v in np.concatenate(allv)], [tuple(map(int, t)) for t in np.concatenate(allt)], all_triangles=True)
rays = 48; REACH = 5.0; dirs = []
for i in range(rays): u = (i + .5) / rays; r = math.sqrt(u); a = i * 2.399963; dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
D = np.array(dirs, 'f'); groups = {}
print('vertices', n, 'triangles', sum(len(t) for *_, t in OUT))
for m, v, nn, uv, t in OUT:
    ao = np.empty(len(v), 'f')
    for i in range(len(v)):
        N = nn[i]; h = np.array((0, 1, 0) if abs(N[1]) < .9 else (1, 0, 0), 'f'); T = np.cross(h, N); T /= np.linalg.norm(T); B = np.cross(N, T); W = D @ np.array((T, B, N)); o = Vector(v[i] + N * .02); s = 0.
        for w in W.tolist():
            d = tree.ray_cast(o, w, REACH)[3]
            if d is not None: s += (1 - d / REACH) ** 1.3
        ao[i] = 1 - s / rays
    g = groups.setdefault(m, [[], [], [], [], [], 0]); g[0].append(v); g[1].append(nn); g[2].append(uv); g[3].append(ao); g[4].append(t + g[5]); g[5] += len(v)
# Two files. The site opens with fridge.bin, and room.bin follows. Each material is cut into pieces along the room, so
# the site only draws the pieces in view.
def pack(name, pieces):
    head, blob = [], bytearray()
    def push(a):
        at = len(blob); blob.extend(a.tobytes()); blob.extend(b'\0' * (-len(blob) % 4)); return at
    for m, mapped, v, nn, uv, ao, t in pieces:
        k = len(v); lo, hi = v.min(0), v.max(0); ul, uh = uv.min(0), uv.max(0); q = lambda a, l, h: np.round((a - l) / np.maximum(h - l, 1e-6) * 65535).astype('u2')
        n4 = np.zeros((k, 4), 'i1'); n4[:, :3] = np.round(nn * 127); p4 = np.zeros((k, 4), 'u2'); p4[:, :3] = q(v, lo, hi)
        head.append(dict(look=m, n=k, i=int(t.size), wide=bool(k > 65535), lo=lo.tolist(), hi=hi.tolist(), ul=ul.tolist(), uh=uh.tolist(), p=push(p4), nm=push(n4), uv=push(q(uv, ul, uh)) if mapped else -1, ao=push(np.round(np.clip(ao, 0, 1) * 255).astype('u1')), ix=push(t.ravel().astype('u4' if k > 65535 else 'u2'))))
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 4); raw = zlib.compress(len(h).to_bytes(4, 'little') + h + blob, 9)
    open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scene', name), 'wb').write(raw); print(name, len(pieces), 'pieces', len(raw), 'bytes')
fridge, room = [], []
for m, (v, nn, uv, ao, t, k) in groups.items():
    v, nn, uv, ao, t = map(np.concatenate, (v, nn, uv, ao, t)); x = v[t][:, :, 0].mean(1); cell = np.floor(x / 16).astype(int)
    if m not in ('wall', 'floor', 'skirt', 'leaf'): cell[np.abs(x) < 5.3] = 999
    for c in np.unique(cell):
        used, index = np.unique(t[cell == c], return_inverse=True); (fridge if c == 999 else room).append((m, bool(np.ptp(uv)), v[used], nn[used], uv[used], ao[used], index.reshape(-1)))
pack('fridge.bin', fridge); pack('room.bin', room)
