#include "Collision.h"

namespace city {
constexpr float body = .34f;
void Collision::index() {
    for (auto &c : cells)
        c.clear();
    for (size_t i = 0; i < shapes.size(); ++i) {
        const auto &s = shapes[i];
        V lo = s.points[0], hi = lo;
        for (int j = 1; j < s.count; ++j) {
            lo = vmin(lo, s.points[j]);
            hi = vmax(hi, s.points[j]);
        }
        float m = body + s.radius;
        for (int z = cell(lo.z - m); z <= cell(hi.z + m); ++z)
            for (int x = cell(lo.x - m); x <= cell(hi.x + m); ++x)
                cells[x + side * z].push_back(i);
    }
}
// The largest signed edge distance gives the minimum push out of a convex solid.
static float distance(V p, const Footprint &s, V &n) {
    if (!s.count) {
        V d = p - s.points[0];
        n = len(d) < 1.e-6f ? X : unit(d);
        return len(d) - s.radius;
    }
    float best = -1.e6f;
    for (int i = 0; i < s.count; ++i) {
        V a = s.points[i], b = s.points[(i + 1) % int(s.count)];
        V normal = unit(cross(Y, b - a));
        float d = dot(normal, p - a);
        if (d > best) {
            n = normal;
            best = d;
        }
    }
    return best;
}
float Collision::ground(V pos) const {
    V n;
    pos.y = 0;
    for (int i : candidates(pos))
        if (shapes[i].height < .3f && distance(pos, shapes[i], n) <= 0)
            return shapes[i].height;
    return 0;
}
void Collision::slide(V &p) const {
    for (int iter = 0; iter < 4; ++iter) {
        bool hit = false;
        for (int i : candidates(p)) {
            const auto &s = shapes[i];
            if (s.height < .3f)
                continue;
            V n;
            float d = distance(p, s, n);
            if (d < body) {
                p += n * (body - d + .0001f);
                hit = true;
            }
        }
        if (!hit)
            break;
    }
    p.x = std::clamp(p.x, -437.f, 437.f);
    p.z = std::clamp(p.z, -437.f, 437.f);
}
V Collision::move(V p, V delta) const {
    p.y = delta.y = 0;
    int steps = std::max(1, int(std::ceil(len(delta) / .2f)));
    delta = delta * (1.f / steps);
    while (steps--) {
        p += delta;
        slide(p);
    }
    p.y = ground(p);
    return p;
}
} // namespace city
