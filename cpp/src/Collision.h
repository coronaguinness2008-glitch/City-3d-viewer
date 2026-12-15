#pragma once
#include "Math.h"

namespace city {
// Convex clockwise (in x,z screen coordinates) footprints. count=0 is a circle.
struct Footprint {
    float height, radius, count;
    V points[8]{};
};
class Collision {
    static constexpr int side = 60;
    std::array<std::vector<int>, side * side> cells;
    static int cell(float x) { return std::clamp(int((x + 450) / 15), 0, side - 1); }
    const std::vector<int> &candidates(V p) const { return cells[cell(p.x) + side * cell(p.z)]; }
    void slide(V &p) const;

  public:
    std::vector<Footprint> shapes;
    void index();
    float ground(V pos) const;
    V move(V pos, V delta) const;
};
} // namespace city
