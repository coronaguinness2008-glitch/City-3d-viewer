#pragma once
#include "Bvh.h"

namespace city {
struct Stats {
    float mean = 0, energy[4]{}, buildMs = 0, solveMs = 0, patches = 0, nodes = 0;
};
struct Lighting {
    V sun, direct, sky;
    float electric;
};
class LightTransport {
    static constexpr int rays = 6;
    struct Patch {
        V p, n, albedo, emission;
        float area, specular, sky = 0;
        std::array<int, rays> links{};
    };
    struct Grid {
        int first = -1, u = 1, v = 1;
    };
    Bvh bvh;
    const City *city = nullptr;
    std::vector<Patch> patches;
    std::vector<Grid> grids;
    std::vector<V> total, previous, next;
    int find(V p, V direction, float distance = 350) const;
    void extract();
    void link();
    void project();

  public:
    static constexpr int nx = 48, ny = 16, nz = 48, planes = 7;
    Stats stats;
    std::vector<float> probes;
    void prepare(const City &city);
    void solve(Lighting light);
};
} // namespace city
