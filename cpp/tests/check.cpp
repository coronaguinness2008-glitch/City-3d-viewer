#include "LightTransport.h"
#include <cassert>
#include <cstdio>
#include <cstring>
#include <numeric>

static uint32_t digest(const std::vector<city::Vertex> &v) {
    auto bytes = reinterpret_cast<const unsigned char *>(v.data());
    uint32_t s = 2166136261U;
    for (size_t i = 0; i < v.size() * sizeof(city::Vertex); ++i)
        s = (s ^ bytes[i]) * 16777619U;
    return s;
}

using namespace city;
int main() {
    City c;
    c.generate(2026);
    assert(c.buildings == 100 && c.vertices.size() > 1000000);
    for (const auto &v : c.vertices) {
        assert(std::abs(len(v.n) - 1) < .001f);
        assert(v.ao >= 0 && v.ao <= 1 && v.p.y >= 0);
    }
    for (auto &p : c.props)
        assert(!p.empty());
    size_t start = 0;
    for (const auto &r : c.ranges) {
        assert(r.start == start && int(r.count) % 4 == 0);
        start += r.count;
    }
    assert(start == c.vertices.size());
    auto &world = c.collision;
    assert(world.ground({0, 0, 100}) == 0);
    assert(world.ground({13, 0, 100}) == .15f);
    assert(world.ground({12, 0, 0}) == .15f);
    assert(world.move({0, 0, 10}, {0, 0, -10}).z > 6.8f);
    V pos = world.move({15, 0, 115}, {10, 0, 5});
    assert(pos.x < 17 && pos.z > 119);
    assert(world.move({40, 0, -160}, {0, 0, 6}).z < -157);
    assert(world.move({0, 0, 123}, {0, 0, 550}).z == 437);
    {
        Bvh tree;
        tree.build(c);
        V street{0, 1.65f, 115};
        Hit pavement = tree.nearest(street, -Y);
        assert(pavement.face >= 0 && std::abs(pavement.distance - 1.65f) < .02f);
        assert(!tree.shadow(street, Y));
        assert(tree.shadow(street, X));
        assert(tree.shadow({0, 1.65f, -160}, Y));
        assert(!tree.shadow({0, 1.65f, -160}, Y, 5));
        assert(tree.nearest(street, X, 200, true).distance <= tree.nearest(street, X).distance);
    }
    LightTransport gi;
    gi.prepare(c);
    printf("Buildings %d, vertices %zu, BVH %.0f nodes, %.0f patches, prepare %.2f ms\n", c.buildings,
           c.vertices.size(), gi.stats.nodes, gi.stats.patches, gi.stats.buildMs);
    for (float angle : {11.f, 54.f, -12.f}) {
        gi.solve({unit({.1f, std::tan(angle * pi / 180), -1}), {5, 2.4f, 1}, {.55f, .65f, .88f}, .75f});
        const auto &s = gi.stats;
        printf("Sun %.1f, solve %.2f ms, mean %.6f, energy", angle, s.solveMs, s.mean);
        for (float e : s.energy) {
            printf(" %.6f", e);
            assert(e > 0);
        }
        puts("");
        for (float x : gi.probes)
            assert(std::isfinite(x));
        assert(s.mean > 0 && gi.probes.size() == 48 * 16 * 48 * 28);
    }
    gi.solve({Y, {}, {}, 0});
    assert(gi.stats.mean == 0);
    for (float e : gi.stats.energy)
        assert(e == 0);
    gi.solve({-Y, {}, {}, 1});
    assert(gi.stats.mean > 0);
    for (float e : gi.stats.energy)
        assert(e > 0);
    auto hash = digest(c.vertices);
    auto n = c.vertices.size();
    auto last = c.vertices.back();
    c.generate(2026);
    assert(digest(c.vertices) == hash);
    assert(n == c.vertices.size() && !std::memcmp(&last, &c.vertices.back(), sizeof(Vertex)));
    c.generate(7);
    assert(digest(c.vertices) != hash);
}
