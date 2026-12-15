#include "CityGenerator.h"
#include <cassert>

namespace city {
namespace {
using Loop = std::vector<V>;
struct Rect {
    float l, r, b, t;
    V center() const { return {(l + r) * .5f, 0, (b + t) * .5f}; }
    Loop corners(float cut = 0, float plaza = 0) const {
        Loop p;
        V c = center();
        for (auto v : Loop{{l, 0, b}, {r, 0, b}, {r, 0, t}, {l, 0, t}}) {
            float bevel = std::max(cut, plaza - std::abs(v.x) - std::abs(v.z));
            if (bevel <= 0) {
                p.push_back(v);
                continue;
            }
            V x = X * (v.x < c.x ? bevel : -bevel), z = Z * (v.z < c.z ? bevel : -bevel);
            bool firstX = (v.x < c.x) != (v.z < c.z);
            p.push_back(v + (firstX ? x : z));
            p.push_back(v + (firstX ? z : x));
        }
        return p;
    }
};
class Builder {
    City &city;
    Random rng;
    // Ranges permit distance culling of the extrusions without losing a facade.
    std::array<std::vector<Vertex>, 3> layers;
    int level = 0;
    void flush(V center, float radius) {
        constexpr float limits[] = {2000, 105, 49};
        for (int i = 0; i < 3; ++i) {
            auto &part = layers[i];
            if (part.empty())
                continue;
            city.ranges.push_back(
                {float(city.vertices.size()), float(part.size()), center.x, center.z, radius, limits[i]});
            city.vertices.insert(city.vertices.end(), part.begin(), part.end());
            part.clear();
        }
        level = 0;
    }
    void quad(V a, V b, V c, V d, Mat m, float ao = 1, float top = -1, float w = 0, float h = 0,
              float offset = 0) {
        V n = unit(cross(b - a, d - a));
        if (top < 0)
            top = ao;
        if (!w)
            w = len(b - a);
        if (!h)
            h = len(d - a);
        float id = float(m);
        auto &out = layers[level];
        out.insert(out.end(), {{a, n, offset, 0, id, ao},
                               {b, n, w + offset, 0, id, ao},
                               {c, n, w + offset, h, id, top},
                               {d, n, offset, h, id, top}});
    }
    void cap(const Loop &loop, float y, Mat m, float ao = 1) {
        V c{};
        for (auto p : loop)
            c += p;
        c = c * (1.f / loop.size()) + up(y);
        for (size_t i = 0; i < loop.size(); ++i) {
            V a = loop[i] + up(y), b = loop[(i + 1) % loop.size()] + up(y);
            quad(c, b, b, a, m, ao);
        }
    }
    void wall(V a, V b, float y, float h, Mat m, float ao = 1, float top = -1) {
        quad(a + up(y), b + up(y), b + up(y + h), a + up(y + h), m, ao, top);
    }
    // Oriented box; t and n are unit horizontal tangent and outward normal.
    void box(V p, V t, float w, float h, float depth, Mat m, float ao = 1) {
        V x = t * (w * .5f), z = cross(t, Y) * (depth * .5f);
        V a = p - x - z, b = p + x - z, c = p + x + z, d = p - x + z;
        wall(b, a, 0, h, m, ao);
        wall(c, b, 0, h, m, ao);
        wall(d, c, 0, h, m, ao);
        wall(a, d, 0, h, m, ao);
        quad(a, b, c, d, m, ao * .8f);
        quad(d + up(h), c + up(h), b + up(h), a + up(h), m, ao);
    }
    void solid(const Loop &p, float height) {
        assert(p.size() <= 8);
        Footprint s{height, 0, float(p.size())};
        std::copy(p.begin(), p.end(), s.points);
        city.collision.shapes.push_back(s);
    }
    void circle(V p, float radius, float height = 2) {
        p.y = 0;
        city.collision.shapes.push_back({height, radius, 0, {p}});
    }
    void prop(Prop id, V p, float yaw = 0, float scale = 1) {
        float c = std::cos(yaw) * scale, s = std::sin(yaw) * scale;
        city.props[id].push_back({{c, 0, -s, 0, 0, scale, 0, 0, s, 0, c, 0, p.x, p.y, p.z, 1}});
        if (id == Tree || id == Lamp || id == Bollard || id == Signal)
            circle(p, id == Tree ? .24f : .12f);
        if (id == Bench || id == Shelter || id == Car) {
            V a = V{c, 0, -s} * (id == Bench ? 1.f : id == Car ? .96f : 2.4f);
            V b = cross(unit(a), Y) * (id == Bench ? .32f : id == Car ? 2.4f : .82f);
            p.y = 0;
            solid({p - a - b, p + a - b, p + a + b, p - a + b}, 2);
        }
    }
    // A facade's glazing is the back plane. All positive depths project into the street.
    void podium(V a, V b, int style, int sign) {
        V t = unit(b - a), n = cross(t, Y), c = (a + b) * .5f;
        float w = len(b - a);
        Mat trim = style % 2 ? Bronze : Aluminium, pier = style % 3 == 0 ? BlackSteel : Stone;
        int bays = std::max(1, int(std::round(w / 5.3f)));
        float pitch = w / bays;
        auto strip = [&](float y, float h, float d, Mat m, float ao = 1) {
            box(c + n * (d * .5f) + up(y), t, w, h, d, m, ao);
        };
        quad(a + up(.15f), b + up(.15f), b + up(5.6f), a + up(5.6f), Shop, .46f, .78f, float(bays), 1);
        quad(a + up(5.6f), b + up(5.6f), b + up(10), a + up(10), BlueGlass, .54f, .86f, float(bays * 2),
             1);
        strip(5.3f, .95f, .87f, BlackSteel, .76f);
        strip(9.4f, .6f, 1.04f, pier);
        level = 1;
        strip(.15f, .34f, .28f, BlackSteel, .65f);
        strip(4.22f, .17f, .48f, trim);
        strip(6.23f, .08f, .9f, trim);
        for (int i = 0; i <= bays; ++i) {
            V at = a + t * (i * pitch);
            box(at + n * .412f + up(.15f), t, .76f, 9.25f, .85f, pier, .87f);
            level = 2;
            box(at + n * .855f + up(.56f), t, .48f, 8.56f, .08f, trim);
            box(at + n * .906f + up(.64f), t, .28f, 8.38f, .04f, pier);
            box(at + n * .43f + up(.15f), t, .9f, .46f, .98f, BlackSteel);
            if (i < bays) {
                V mid = at + t * (pitch * .5f);
                for (int k = -1; k <= 1; k += 2) {
                    box(mid + t * (k * .65f) + up(.45f) + n * .05f, t, .065f, 4.95f, .16f, trim);
                    box(mid + t * (k * .11f) + up(1.04f) + n * .18f, t, .047f, .89f, .055f, Bronze);
                }
                box(mid + up(3.35f) + n * .08f, t, pitch, .09f, .15f, BlackSteel);
                box(mid + up(6.25f) + n * .1f, t, .13f, 3.15f, .24f, trim);
                V start = mid - t * ((pitch - .93f) * .5f) + n * .892f + up(5.36f);
                if (i % 2 == 0)
                    quad(start, start + t * (pitch - .93f), start + t * (pitch - .93f) + up(.82f),
                         start + up(.82f), Sign, 1, -1, 1, 1, float((sign + i / 2) % 12));
            }
            level = 1;
        }
        if (w > 8) {
            float size = std::min(w, 3 * pitch);
            box(c + n * 1.85f + up(4.03f), t, size, .32f, 3.66f, BlackSteel);
            box(c + n * 3.7f + up(4.08f), t, size, .13f, .06f, trim);
            box(c + n * 3.42f + up(3.99f), t, size - .25f, .045f, .105f, Light);
            level = 2;
            for (float j = -size * .5f + .42f; j < size * .5f; j += 1.24f)
                box(c + t * j + n * 2.1f + up(4), t, .17f, .043f, .17f, Light);
        }
        level = 0;
    }
    void brace(V a, V b, V n) {
        V u = unit(cross(b - a, n)) * .39f;
        V d = n * 1.16f;
        quad(a + d - u, a + d + u, b + d + u, b + d - u, Aluminium);
        quad(a - u, a + d - u, b + d - u, b - u, BlackSteel);
        quad(a + d + u, a + u, b + u, b + d + u, BlackSteel);
    }
    void tower(const Loop &loop, float y, float h, int style) {
        Mat glass = style % 3 == 0 ? Glass : style % 3 == 1 ? BlueGlass : GoldGlass;
        Mat trim = style % 3 == 2 ? Bronze : style == 3 ? BlackSteel : Aluminium;
        int floors = std::max(1, int(std::round(h / 3.9f)));
        for (size_t i = 0; i < loop.size(); ++i) {
            V a = loop[(i + 1) % loop.size()], b = loop[i], t = unit(b - a), n = cross(t, Y);
            float w = len(b - a);
            int bays = std::max(1, int(std::round(w / (style % 2 ? 2.35f : 1.82f))));
            quad(a + up(y), b + up(y), b + up(y + h), a + up(y + h), glass, .78f, 1, float(bays),
                 float(floors));
            // Corner blade stays in the skyline LOD.
            box(a + n * .12f + up(y), t, .32f, h, .42f, trim);
            if (style == 4 && w > 15) {
                // Alternating structural braces form a diagrid at the corners.
                int sections = std::max(1, int(std::round(h / 28)));
                for (int j = 0; j < sections; ++j) {
                    V l = a + up(y + h * j / sections), r = b + up(y + h * j / sections);
                    V mid = (l + r) * .5f;
                    V rise = up(h / sections);
                    if (j % 2) {
                        brace(l, mid + rise, n);
                        brace(r, mid + rise, n);
                    } else {
                        brace(mid, l + rise, n);
                        brace(mid, r + rise, n);
                    }
                }
            }
            if (style == 5 || style == 1) {
                box(a + n * .29f + up(y), t, .125f, h, .16f, Accent);
                if (w > 12) {
                    wall(a + n * .67f, b + n * .67f, y + h - .65f, .19f, Accent);
                }
            }
            level = 1;
            for (int j = 1; j < bays; ++j) {
                bool fin = (style == 1 || style == 5) && j % 3 == 0;
                V p = a + t * (w * j / bays) + up(y);
                V d = n * (fin ? .88f : .17f), u = t * (fin ? .224f : .048f);
                wall(p - u + d, p + u + d, 0, h, trim);
                wall(p - u, p - u + d, 0, h, trim, .62f);
                wall(p + u + d, p + u, 0, h, trim, .64f);
            }
            for (int j = 0; j < floors; ++j) {
                float z = y + h * j / floors;
                bool slab = (style == 0 || style == 3) && j % 5 == 0;
                float height = slab ? .92f : .55f;
                V d = n * (slab ? .62f : .093f);
                wall(a + d, b + d, z, height, slab ? trim : Band, .87f);
                quad(a + up(z), b + up(z), b + d + up(z), a + d + up(z), trim, .65f);
                quad(a + d + up(z + height), b + d + up(z + height), b + up(z + height),
                     a + up(z + height), trim);
                wall(a + d + n * .013f, b + d + n * .013f, z + height - .092f, .092f, trim);
            }
            level = 0;
        }
        cap(loop, y + h, Concrete);
    }
    void building(Rect rect, float height, int style, float plaza) {
        ++city.buildings;
        auto base = rect.corners(2.3f, plaza);
        solid(
            Rect{rect.l - .92f, rect.r + .92f, rect.b - .92f, rect.t + .92f}.corners(2.5f, plaza - 1.3f),
            10);
        for (size_t i = 0; i < base.size(); ++i)
            podium(base[(i + 1) % base.size()], base[i], style, rng.next() % 12);
        cap(base, 10, Concrete);
        V c = rect.center();
        float bevel = style % 2 ? 5.4f : 1.6f;
        auto footprint = [&](float factor) {
            auto p = rect.corners(bevel, plaza);
            for (auto &v : p)
                v = mix(c, v, factor);
            return p;
        };
        float factor = .86f + float(style % 3) * .042f;
        if (style == 2 || style == 3 || style == 4) {
            float first = std::floor((height - 10) * .7f / 3.9f) * 3.9f;
            tower(footprint(factor), 10, first, style);
            factor -= style == 2 ? .24f : .14f;
            tower(footprint(factor), 10 + first, height - 10 - first, style);
        } else
            tower(footprint(factor), 10, height - 10, style);
        auto roof = footprint(factor);
        for (size_t i = 0; i < roof.size(); ++i) {
            V a = roof[i], b = roof[(i + 1) % roof.size()];
            box((a + b) * .5f + up(height), unit(b - a), len(b - a), 1.2f, .24f, Aluminium);
            if (i % 2 == 0)
                box(a + up(height + 1.2f), X, .29f, .38f, .29f, Red);
        }
        V p = c + up(height);
        box(p, X, 12, 5.8f, 12, Concrete);
        box(p + up(5.8f), X, 12.4f, .25f, 12.4f, BlackSteel);
        for (int i = -1; i <= 1; ++i) {
            box(p + X * (i * 3.4f) + Z * 8, X, 2.9f, 1.9f, 2.8f, Aluminium);
            box(p + X * (i * 3.4f) + Z * 8 + up(1.91f), X, 2.4f, .15f, 2.4f, Band);
        }
        if (style == 1 || style == 5) {
            box(p + up(6), X, .28f, 12, .28f, Aluminium);
            box(p + up(18), X, .48f, .43f, .48f, Red);
        }
    }
    void plane(V p, V t, float w, float depth, Mat m) {
        V x = t * (w * .5f), z = cross(t, Y) * (depth * .5f);
        quad(p - x + z, p + x + z, p + x - z, p - x - z, m);
    }
    void sidewalk(Rect r, float plaza) {
        auto points = r.corners(1.45f, plaza);
        solid(points, .15f);
        cap(points, .15f, Granite);
        for (size_t i = 0; i < points.size(); ++i) {
            V a = points[(i + 1) % points.size()], b = points[i], t = unit(b - a), n = cross(t, Y);
            wall(a + n * .07f, b + n * .07f, 0, .095f, Curb, .54f, .8f);
            quad(a + n * .07f + up(.095f), b + n * .07f + up(.095f), b + up(.15f), a + up(.15f), Curb);
            float w = len(b - a);
            if (w < 3)
                continue;
            plane((a + b) * .5f - n * .12f + up(.153f), t, w, .24f, Curb);
            plane((a + b) * .5f - n * 1.87f + up(.154f), t, w - 1, .31f, Tactile);
            bool promenade = std::abs(a.x - 80) < 6 && t.x == 0;
            int count = std::max(1, int(w / (promenade ? 7.4f : 10.5f)));
            float yaw = std::atan2(n.x, n.z);
            for (int j = 0; j < count; ++j) {
                V p = a + t * (w * (j + .5f) / count) + up(.15f);
                if (std::abs(p.z + 160) < 10)
                    continue;
                bool lamp = j % 2 == 0;
                if (lamp)
                    prop(Lamp, p - n * .81f, yaw);
                if (!lamp || promenade) {
                    V tree = p - n * (promenade ? 3.3f : .89f);
                    prop(Tree, tree, rng.real() * pi * 2, (promenade ? 1.27f : .81f) + rng.real() * .21f);
                    level = 2;
                    plane(tree + up(.009f), t, 1.53f, 1.45f, Soil);
                    for (float side : {-1.f, 1.f}) {
                        box(tree + n * (side * .74f), t, 1.61f, .109f, .067f, BlackSteel);
                        box(tree + t * (side * .77f), t, .071f, .11f, 1.41f, BlackSteel);
                    }
                    for (int k = -2; k <= 2; ++k) {
                        prop(Shrub, tree + t * (k * .26f) + n * (k % 2 ? .32f : -.35f), rng.real() * pi,
                             .58f);
                    }
                    level = 0;
                }
                if (promenade && j % 2 == 0)
                    prop(Bench, p + t * 2.78f - n * 3.28f, yaw);
                if (!promenade && j == 2 && w > 46 && std::abs(t.z) > .99f && std::abs(a.x) < 11)
                    prop(Shelter, p - n * 3.68f, yaw);
            }
            if (w > 12) {
                for (int j = 0; j < 3; ++j)
                    prop(Bollard, a + t * (1 + j * 1.38f) - n * .43f + up(.15f));
                if (std::abs(t.x) < .1f || std::abs(t.z) < .1f)
                    prop(Signal, b - t * 1.8f - n * .48f + up(.15f), yaw);
            }
        }
    }
    static float curb(float c, bool vertical) { return c == 0 ? 10 : (vertical && c == 80 ? 4 : 6); }
    static float buildingLine(float c, bool vertical) {
        return c == 0 ? 18 : (vertical && c == 80 ? 16 : 11);
    }
    void street(float axis, float start, bool vertical) {
        V t = vertical ? X : Z, n = vertical ? Z : X;
        float w = curb(axis, vertical);
        float a = start + curb(start, !vertical), b = start + 80 - curb(start + 80, !vertical);
        auto stripe = [&](float x, float z, float dx, float dz) {
            plane(t * (axis + x) + n * z + up(.015f), t, dx, dz, Paint);
        };
        for (int side : {-1, 1}) {
            float sign = float(side);
            float left = a, right = b;
            // End the markings at the circular roadway around the fountain.
            if (axis == 0 && start == 0)
                left = 44;
            if (axis == 0 && start == -80)
                right = -44;
            float stop = side == 1 ? left : right;
            if (std::abs(stop) != 44) {
                for (float x = -w + .6f; x < w - .25f; x += .87f)
                    stripe(x, stop + sign * 2.45f, .44f, 3.7f);
                stripe(sign * (w * .49f), stop + sign * 5.54f, w - .62f, .43f);
            }
            stripe(sign * (w - .48f), (left + right) * .5f, .13f, right - left - 10);
            if (w > 8)
                for (float z = left + 8; z < right - 6; z += 6.4f)
                    stripe(sign * 4.62f, z, .16f, 3.28f);
            stripe(sign * .155f, (left + right) * .5f, .092f, right - left - 10.8f);
            if (w > 8 && right - left > 50) {
                V center = t * (sign * 2.3f) + n * (stop + sign * 12) + up(.015f);
                plane(center, t, .23f, 3.4f, Paint);
                for (float k : {-1.f, 1.f}) {
                    V v = center + t * (k * .32f) - n * (sign * 1.16f);
                    plane(v, unit(t + n * (k * sign * -.53f)), .22f, 1.44f, Paint);
                }
                if (vertical && std::abs(start) > 80 && start != -160)
                    prop(Car, t * (sign * 8.31f) + n * (stop + sign * 18), side == 1 ? pi : 0);
            }
        }
    }
    void ring(float r0, float r1, float y0, float y1, Mat mat, int segments = 80) {
        for (int i = 0; i < segments; ++i) {
            V a = polar(2 * pi * i / segments), b = polar(2 * pi * (i + 1) / segments);
            quad(b * r0 + up(y0), a * r0 + up(y0), a * r1 + up(y1), b * r1 + up(y1), mat);
        }
    }
    void plaza() {
        circle({}, 33, .15f);
        ring(33, 32.89f, 0, .15f, Curb);
        ring(32.89f, 0, .15f, .15f, Granite);
        for (float r : {7.5f, 8.f, 17.f, 24.f, 31.5f})
            ring(r, r - .19f, .157f, .157f, BlackSteel);
        for (float r : {33.6f, 42.4f})
            ring(r, r - .13f, .016f, .016f, Paint);
        for (int j = 0; j < 24; ++j) {
            float a = j * pi / 12;
            V p = polar(a);
            prop(Lamp, p * 30 + up(.15f), -a - pi * .5f);
            if (j % 6 == 0)
                continue;
            prop(Bench, p * 19.7f + up(.15f), -a - pi * .5f);
            prop(Tree, p * 23 + up(.15f), a, 1.21f);
            plane(p * 23 + up(.157f), cross(Y, p), 4.96f, 2.14f, Soil);
            for (int k = -3; k <= 3; ++k)
                prop(Shrub, p * 23 + cross(Y, p) * (k * .66f) + up(.15f), k, 1);
        }
        // Stepped stone basin, polished coping, two spill bowls and thin water curtains.
        circle({}, 6.5f);
        ring(6.5f, 6.5f, .15f, .37f, Stone);
        ring(6.5f, 6.18f, .37f, .37f, Stone);
        ring(6.18f, 6.18f, .37f, .91f, BlackSteel);
        ring(6.18f, 6.18f, .82f, .87f, Light);
        ring(6.24f, 6.24f, .91f, 1.02f, Stone);
        ring(6.24f, 5.7f, 1.02f, 1.02f, Stone);
        ring(5.7f, 5.7f, 1.02f, .86f, Stone);
        ring(5.7f, 0, .92f, .92f, Water);
        ring(1.35f, .76f, .9f, 2.25f, Bronze);
        ring(.76f, 3.26f, 2.25f, 3.1f, Stone);
        ring(3.26f, 3.38f, 3.1f, 3.21f, Bronze);
        ring(3.38f, 0, 3.21f, 3.21f, Water);
        ring(.74f, .43f, 3.21f, 4.22f, Bronze);
        ring(.43f, 1.77f, 4.22f, 4.76f, Stone);
        ring(1.77f, 0, 4.76f, 4.76f, Water);
        for (int j = 0; j < 40; ++j) {
            V p = polar(j * pi / 20);
            box(p * 4.42f + up(.923f), X, .14f, .031f, .14f, Light);
        }
    }
    void viaduct() {
        for (int i = -11; i <= 11; ++i) {
            V p{40.f * i, 0, -160};
            box(p + up(8.35f), X, 40, 1.37f, 15.7f, Concrete);
            for (float s : {-1.f, 1.f}) {
                box(p + Z * (s * 7.62f) + up(9.72f), X, 40, 1.08f, .4f, Concrete);
                box(p + Z * (s * 7.86f) + up(9.41f), X, 40, .11f, .1f, Bronze);
            }
            for (int j = -3; j <= 3; ++j) {
                box(p + Z * (2.24f * j) + up(7.47f), X, 40, .88f, .56f, BlackSteel);
                box(p + Z * (2.24f * j) + up(7.37f), X, 40, .14f, .91f, Aluminium);
            }
            if (i % 2) {
                for (float s : {-1.f, 1.f}) {
                    V q = p + Z * (s * 4.28f);
                    box(q, X, 2.5f, 6.57f, 1.92f, Concrete);
                    solid(Rect{q.x - 1.25f, q.x + 1.25f, q.z - .96f, q.z + .96f}.corners(), 7);
                    box(q + up(.39f), X, 2.52f, .68f, 1.94f, Stripe);
                    box(q + up(5.85f), X, 3.25f, .72f, 2.51f, Concrete);
                }
                box(p + up(6.52f), X, 4.6f, .85f, 14.8f, Concrete);
            }
            for (float x = -16; x < 20; x += 8)
                for (float z : {-3.36f, 3.36f}) {
                    box(p + X * x + Z * z + up(7.42f), X, 2.76f, .16f, .58f, BlackSteel);
                    box(p + X * x + Z * z + up(7.36f), X, 2.52f, .08f, .38f, Light);
                }
            flush(p, 23);
        }
    }

  public:
    Builder(City &c, uint32_t seed) : city(c), rng{seed ? seed : 1} {}
    void run() {
        city.vertices.reserve(2400000);
        for (int i = -5; i < 5; ++i)
            for (int j = -5; j < 5; ++j) {
                float x = i * 80, z = j * 80;
                bool central = (i == -1 || i == 0) && (j == -1 || j == 0);
                Rect walk{x + curb(x, true), x + 80 - curb(x + 80, true), z + curb(z, false),
                          z + 80 - curb(z + 80, false)};
                Rect build{x + buildingLine(x, true), x + 80 - buildingLine(x + 80, true),
                           z + buildingLine(z, false), z + 80 - buildingLine(z + 80, false)};
                sidewalk(walk, central ? 62.f : 0.f);
                int style = rng.next() % 6;
                float h = 80 + 3.9f * (rng.next() % 36);
                if (i == -1 && j == 0) {
                    style = 5;
                    h = 151;
                }
                if (i == 0 && j == 0) {
                    style = 4;
                    h = 177;
                }
                if (i == 0 && j == 1) {
                    style = 2;
                    h = 174;
                }
                if (i == -1 && j == 1) {
                    style = 1;
                    h = 201;
                }
                building(build, h, style, central ? 66.f : 0.f);
                flush(walk.center(), 49);
            }
        for (int i = -5; i <= 5; ++i) {
            for (int j = -5; j <= 5; ++j) {
                V p{80.f * i, 0, 80.f * j};
                plane(p, X, 80, 80, Road);
                if (j != 5)
                    street(p.x, p.z, true);
                if (i != 5)
                    street(p.z, p.x, false);
            }
        }
        // Parked cars stop short of crossings and the circular carriageway.
        prop(Car, {8.13f, 0, 102.3f}, 0);
        prop(Car, {8.13f, 0, 111.5f}, 0);
        prop(Car, {-8.13f, 0, 67.f}, pi);
        prop(Car, {51.f, 0, -155.54f}, -pi * .5f);
        prop(Car, {-27.f, 0, -164.44f}, pi * .5f);
        flush({}, 650);
        plaza();
        flush({}, 44);
        viaduct();
        city.collision.index();
    }
};
} // namespace
void City::generate(uint32_t seed) {
    vertices.clear();
    ranges.clear();
    for (auto &v : props)
        v.clear();
    collision.shapes.clear();
    buildings = 0;
    Builder(*this, seed).run();
}
} // namespace city
