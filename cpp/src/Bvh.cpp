#include "Bvh.h"

namespace city {
// The detail stream is already spatially coherent (block, facade, then
// extrusion). Keep neighbouring faces of each extrusion together. Linear
// bottom-up bounds construction avoids sorting half a million small quads.
int Bvh::detail(int first, int end) {
    int idx = int(nodes.size());
    nodes.push_back({{}, first, end - first});
    if (end - first <= 8) {
        for (int i = first; i < end; ++i)
            nodes[idx].box.include(items[i].box);
    } else {
        int mid = (first + end) / 2;
        int a = detail(first, mid);
        int b = detail(mid, end);
        nodes[idx] = {nodes[a].box, b, 0};
        nodes[idx].box.include(nodes[b].box);
    }
    return idx;
}

// Binned surface-area heuristic for the frequently traversed structural mesh.
int Bvh::split(int first, int end, int depth) {
    Bounds box;
    for (int i = first; i < end; ++i)
        box.include(items[i].box);
    int idx = int(nodes.size());
    nodes.push_back({box, first, end - first});
    if (end - first <= 5 || depth >= 44)
        return idx;
    constexpr int bins = 8;
    auto area = [](const Bounds &b) {
        V s = b.hi - b.lo;
        return s.x * s.y + s.x * s.z + s.y * s.z;
    };
    float best = 1.e25f, cut = 0;
    int bestAxis = -1;
    for (int axis = 0; axis < 3; ++axis) {
        float width = box.hi[axis] - box.lo[axis];
        if (width < .0001f)
            continue;
        Bounds bin[bins];
        int sizes[bins] = {};
        float start = 2 * box.lo[axis], scale = bins * .5f / width;
        for (int i = first; i < end; ++i) {
            const auto &b = items[i].box;
            int k = std::clamp(int((b.lo[axis] + b.hi[axis] - start) * scale), 0, bins - 1);
            bin[k].include(b);
            ++sizes[k];
        }
        Bounds right;
        int n = 0;
        float costs[bins] = {};
        for (int k = bins - 1; k > 0; --k) {
            if (!sizes[k]) {
                costs[k] = n * area(right);
                continue;
            }
            right.include(bin[k]);
            n += sizes[k];
            costs[k] = n * area(right);
        }
        Bounds left;
        n = 0;
        for (int k = 0; k < bins - 1; ++k) {
            if (!sizes[k])
                continue;
            left.include(bin[k]);
            n += sizes[k];
            float cost = n * area(left) + costs[k + 1];
            if (cost < best && n < end - first) {
                best = cost;
                bestAxis = axis;
                cut = start + (k + 1) / scale;
            }
        }
    }
    int mid = first;
    if (bestAxis >= 0) {
        auto it = std::partition(items.begin() + first, items.begin() + end, [=](const Item &item) {
            return item.box.lo[bestAxis] + item.box.hi[bestAxis] < cut;
        });
        mid = int(it - items.begin());
    }
    if (mid == first || mid == end)
        mid = (first + end) / 2;
    split(first, mid, depth + 1);
    int right = split(mid, end, depth + 1);
    nodes[idx].index = right;
    nodes[idx].count = 0;
    return idx;
}
void Bvh::build(const City &city) {
    mesh = city.vertices.data();
    nodes.clear();
    items.clear();
    int count = int(city.vertices.size() / 4);
    items.resize(count);
    int coarse = 0, tail = count;
    // Partition by geometric LOD. Thin mullions cast hard shadows but should
    // not swallow a whole hemisphere sample from a 12 m diffuse patch.
    for (const auto &r : city.ranges) {
        for (int i = int(r.start); i < r.start + r.count; i += 4) {
            Bounds b;
            for (int j = 0; j < 4; ++j)
                b.include(mesh[i + j].p);
            int slot = r.limit > 500 ? coarse++ : --tail;
            items[slot] = {b, i / 4};
        }
    }
    nodes.reserve(count / 2 + 1);
    split(0, coarse);
    fineRoot = coarse == count ? -1 : detail(coarse, count);
}
static bool inside(const Vertex *v, V p) {
    for (int i = 0; i < 4; ++i) {
        V a = v[i].p, b = v[(i + 1) % 4].p;
        if (dot(cross(b - a, p - a), v->n) < -.001f)
            return false;
    }
    return true;
}
bool Bvh::trace(int root, V o, V d, Hit &hit, bool any) const {
    auto inv = [](float f) { return 1.f / (std::abs(f) < 1.e-9f ? 1.e-9f : f); };
    V inverse{inv(d.x), inv(d.y), inv(d.z)};
    auto entry = [&](const Bounds &b) {
        V a = (b.lo - o) * inverse, e = (b.hi - o) * inverse;
        V lo = vmin(a, e), hi = vmax(a, e);
        float t = std::max(lo.x, std::max(lo.y, lo.z));
        return std::min(hi.x, std::min(hi.y, hi.z)) >= std::max(0.f, t) ? t : 1.e9f;
    };
    int stack[48], count = 0;
    float nearT[48]{};
    stack[count++] = root;
    while (count) {
        int k = stack[--count];
        const auto &node = nodes[k];
        if (nearT[count] >= hit.distance)
            continue;
        if (!node.count) {
            int a = k + 1, b = node.index;
            float da = entry(nodes[a].box), db = entry(nodes[b].box);
            if (da > db) {
                std::swap(a, b);
                std::swap(da, db);
            }
            if (db < hit.distance) {
                nearT[count] = db;
                stack[count++] = b;
            }
            if (da < hit.distance) {
                nearT[count] = da;
                stack[count++] = a;
            }
            continue;
        }
        for (int j = node.index; j < node.index + node.count; ++j) {
            const auto &item = items[j];
            if (entry(item.box) >= hit.distance)
                continue;
            const Vertex *v = mesh + 4 * item.face;
            float denom = dot(v->n, d);
            if (std::abs(denom) < 1e-7f)
                continue;
            float t = dot(v->n, v->p - o) / denom;
            if (t > .003f && t < hit.distance && inside(v, o + d * t)) {
                hit = {t, item.face};
                if (any)
                    return true;
            }
        }
    }
    return hit.face >= 0;
}
Hit Bvh::nearest(V o, V d, float limit, bool fine) const {
    Hit hit{limit};
    trace(0, o, d, hit, false);
    if (fine && fineRoot >= 0)
        trace(fineRoot, o, d, hit, false);
    return hit;
}
bool Bvh::shadow(V o, V d, float limit) const {
    Hit h{limit};
    return trace(0, o, d, h, true) || (fineRoot >= 0 && trace(fineRoot, o, d, h, true));
}
} // namespace city
